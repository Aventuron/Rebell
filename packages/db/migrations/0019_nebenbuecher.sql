-- Sprint 9 «Kontoplan anpassen», Rückmeldung Reto vom 12.12.2026
-- Die Nebenbücher Debitoren und Kreditoren lassen sich je Unternehmen aktivieren (Einstellungen › Unternehmen),
-- gleich wie die Kostenstellen:
--   * unternehmen.debitoren_aktiv / kreditoren_aktiv
--   * Ohne Haken blendet die Oberfläche die Menugruppe aus, und ein Kunde bzw. Lieferant erhält kein Sammelkonto
--     von selbst. Mit Haken gelten die Regeln aus 0017: ohne Angabe erhält er das Standard-Sammelkonto.
--   * Wird ein Nebenbuch aktiviert, erhalten die Kunden bzw. Lieferanten ohne Sammelkonto den Standard.
-- Neue Unternehmen starten ohne. Bestehende Unternehmen werden aktiviert, damit sich für sie nichts ändert.

alter table rebell.unternehmen
  add column debitoren_aktiv boolean not null default false,
  add column kreditoren_aktiv boolean not null default false;

do $$
begin
  perform set_config('rebell.absender_typ', 'system', true);
  perform set_config('rebell.absender_id', 'migration', true);
  perform set_config('rebell.weg', 'system', true);
  update rebell.unternehmen set debitoren_aktiv = true, kreditoren_aktiv = true;
end $$;

create function rebell.nebenbuch_aktiv(u_id uuid, p_art text) returns boolean
language sql stable security definer set search_path = rebell, pg_temp as $$
  select coalesce((select case p_art when 'debitoren' then debitoren_aktiv else kreditoren_aktiv end
                   from rebell.unternehmen where id = u_id), false)
$$;
revoke all on function rebell.nebenbuch_aktiv(uuid, text) from public;

-- Wird ein Konto Standard, erhalten Kunden und Lieferanten ohne Sammelkonto diesen Standard, sofern das Nebenbuch aktiv ist
create or replace function rebell.konto_sammelkonto_nachtragen() returns trigger
language plpgsql security definer set search_path = rebell, pg_temp as $$
begin
  if new.sammelkonto_standard and (tg_op = 'INSERT' or not old.sammelkonto_standard)
     and rebell.nebenbuch_aktiv(new.unternehmen_id, new.sammelkonto) then
    if new.sammelkonto = 'debitoren' then
      update rebell.geschaeftspartner_rolle set sammelkonto_kunde_id = new.id
        where unternehmen_id = new.unternehmen_id and kunde and sammelkonto_kunde_id is null;
    else
      update rebell.geschaeftspartner_rolle set sammelkonto_lieferant_id = new.id
        where unternehmen_id = new.unternehmen_id and lieferant and sammelkonto_lieferant_id is null;
    end if;
  end if;
  return null;
end $$;

-- Wird ein Nebenbuch aktiviert, erhalten Kunden bzw. Lieferanten ohne Sammelkonto den Standard
create function rebell.unternehmen_nebenbuch_nachtragen() returns trigger
language plpgsql security definer set search_path = rebell, pg_temp as $$
begin
  if new.debitoren_aktiv and not old.debitoren_aktiv then
    update rebell.geschaeftspartner_rolle r
      set sammelkonto_kunde_id = (select k.id from rebell.konto k
                                  where k.unternehmen_id = r.unternehmen_id and k.sammelkonto = 'debitoren' and k.sammelkonto_standard)
      where r.unternehmen_id = new.id and r.kunde and r.sammelkonto_kunde_id is null;
  end if;
  if new.kreditoren_aktiv and not old.kreditoren_aktiv then
    update rebell.geschaeftspartner_rolle r
      set sammelkonto_lieferant_id = (select k.id from rebell.konto k
                                      where k.unternehmen_id = r.unternehmen_id and k.sammelkonto = 'kreditoren' and k.sammelkonto_standard)
      where r.unternehmen_id = new.id and r.lieferant and r.sammelkonto_lieferant_id is null;
  end if;
  return null;
end $$;
create trigger unternehmen_nebenbuch_nachtragen after update on rebell.unternehmen
  for each row execute function rebell.unternehmen_nebenbuch_nachtragen();

-- Rolle im Unternehmen: ohne Angabe gilt das Standard-Sammelkonto, sofern das Nebenbuch aktiv ist.
-- Ein angegebenes Sammelkonto wird immer geprüft.
create or replace function rebell.partner_rolle_sammelkonto() returns trigger
language plpgsql security definer set search_path = rebell, pg_temp as $$
declare
  k record;
  rolle record;
  k_id uuid;
  alt_id uuid;
begin
  for rolle in select * from (values ('debitoren', new.kunde, new.sammelkonto_kunde_id), ('kreditoren', new.lieferant, new.sammelkonto_lieferant_id)) as r(art, hat, konto_id) loop
    k_id := rolle.konto_id;
    if not rolle.hat then
      k_id := null;
    else
      if k_id is null and rebell.nebenbuch_aktiv(new.unternehmen_id, rolle.art) then
        select id into k_id from rebell.konto
          where unternehmen_id = new.unternehmen_id and sammelkonto = rolle.art and sammelkonto_standard;
      end if;
      if k_id is not null then
        select nummer, sammelkonto, gesperrt into k from rebell.konto where id = k_id and unternehmen_id = new.unternehmen_id;
        if not found then
          perform rebell.fehler('bezug_fremd', 'Sammelkonto gehört nicht zu diesem Unternehmen');
        end if;
        if k.sammelkonto is distinct from rolle.art then
          perform rebell.fehler('ungueltige_eingabe', 'Konto ' || k.nummer || ' ist kein Sammelkonto ' || initcap(rolle.art));
        end if;
        if tg_op = 'UPDATE' then
          alt_id := case rolle.art when 'debitoren' then old.sammelkonto_kunde_id else old.sammelkonto_lieferant_id end;
        else
          alt_id := null;
        end if;
        -- Ein gesperrtes Sammelkonto nimmt keinen aktiven Kunden oder Lieferanten neu auf
        if k.gesperrt and new.aktiv and (tg_op = 'INSERT' or alt_id is distinct from k_id or not old.aktiv) then
          perform rebell.fehler('konto_gesperrt', k.nummer);
        end if;
      end if;
    end if;
    if rolle.art = 'debitoren' then
      new.sammelkonto_kunde_id := k_id;
    else
      new.sammelkonto_lieferant_id := k_id;
    end if;
  end loop;
  return new;
end $$;
