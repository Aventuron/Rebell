-- Sprint 9 «Kontoplan anpassen» (Entscheide Reto, 12.12.2026)
--   * Ein Konto lässt sich als Sammelkonto Debitoren (Aktivkonto) oder Kreditoren (Passivkonto) kennzeichnen,
--     solange es unbebucht ist. Mehrere Sammelkonten je Art sind möglich.
--   * Je Art gibt es genau ein Standard-Sammelkonto, sobald es ein Sammelkonto der Art gibt. Ein neuer Standard
--     löst den bisherigen ab. Der Standard lässt sich weder sperren noch löschen.
--   * Jeder Kunde und Lieferant (Rolle im Unternehmen) hat sein Sammelkonto hinterlegt; ohne Angabe gilt der Standard.
--   * Ein Sammelkonto lässt sich nur sperren, wenn kein aktiver Kunde oder Lieferant darauf verweist; löschen und
--     zurücksetzen nur, wenn gar keiner darauf verweist.
--   * Sammelkonten gelten nicht mehr als Systemkonto; geschützt sind sie über Standard und Verweise.

-- ---------------------------------------------------------------------------
-- Konto: Standard-Sammelkonto
-- ---------------------------------------------------------------------------
alter table rebell.konto add column sammelkonto_standard boolean not null default false;

do $$
begin
  perform set_config('rebell.absender_typ', 'system', true);
  perform set_config('rebell.absender_id', 'migration', true);
  perform set_config('rebell.weg', 'system', true);
  -- Bisher gab es je Art ein Sammelkonto aus dem KMU-Kontenrahmen (1100, 2000): es wird der Standard
  update rebell.konto set sammelkonto_standard = true
    where id in (select distinct on (unternehmen_id, sammelkonto) id from rebell.konto
                 where sammelkonto is not null order by unternehmen_id, sammelkonto, gesperrt, nummer);
end $$;

alter table rebell.konto
  add constraint konto_standard_nur_sammelkonto check (not sammelkonto_standard or sammelkonto is not null),
  add constraint konto_sammelkonto_art check (
    sammelkonto is null or (sammelkonto = 'debitoren' and art = 'aktiv') or (sammelkonto = 'kreditoren' and art = 'passiv'));
create unique index konto_sammelkonto_standard on rebell.konto (unternehmen_id, sammelkonto) where sammelkonto_standard;

-- ---------------------------------------------------------------------------
-- Kunde und Lieferant: hinterlegtes Sammelkonto
-- ---------------------------------------------------------------------------
alter table rebell.geschaeftspartner_rolle
  add column sammelkonto_kunde_id uuid,
  add column sammelkonto_lieferant_id uuid,
  add constraint geschaeftspartner_rolle_sk_kunde foreign key (unternehmen_id, sammelkonto_kunde_id)
    references rebell.konto (unternehmen_id, id),
  add constraint geschaeftspartner_rolle_sk_lieferant foreign key (unternehmen_id, sammelkonto_lieferant_id)
    references rebell.konto (unternehmen_id, id);
create index geschaeftspartner_rolle_sk_kunde on rebell.geschaeftspartner_rolle (sammelkonto_kunde_id) where sammelkonto_kunde_id is not null;
create index geschaeftspartner_rolle_sk_lieferant on rebell.geschaeftspartner_rolle (sammelkonto_lieferant_id) where sammelkonto_lieferant_id is not null;

do $$
begin
  perform set_config('rebell.absender_typ', 'system', true);
  perform set_config('rebell.absender_id', 'migration', true);
  perform set_config('rebell.weg', 'system', true);
  update rebell.geschaeftspartner_rolle r
    set sammelkonto_kunde_id = (select k.id from rebell.konto k
                                where k.unternehmen_id = r.unternehmen_id and k.sammelkonto = 'debitoren' and k.sammelkonto_standard)
    where r.kunde;
  update rebell.geschaeftspartner_rolle r
    set sammelkonto_lieferant_id = (select k.id from rebell.konto k
                                    where k.unternehmen_id = r.unternehmen_id and k.sammelkonto = 'kreditoren' and k.sammelkonto_standard)
    where r.lieferant;
end $$;

-- Verweist ein Kunde oder Lieferant auf das Konto? nur_aktive: inaktive zählen nicht.
create function rebell.sammelkonto_verwendet(k_id uuid, nur_aktive boolean) returns boolean
language sql stable security definer set search_path = rebell, pg_temp as $$
  select exists (select 1 from rebell.geschaeftspartner_rolle
                 where (sammelkonto_kunde_id = k_id or sammelkonto_lieferant_id = k_id) and (not nur_aktive or aktiv))
$$;

-- Systemkonto ist neu nur noch das Konto, auf das ein MWST-Code bucht. nur_aktive: gesperrte MWST-Codes zählen nicht.
create or replace function rebell.konto_systemkonto(k_id uuid, nur_aktive boolean default true) returns boolean
language sql stable security definer set search_path = rebell, pg_temp as $$
  select exists (select 1 from rebell.mwst_code where konto_id = k_id and (not nur_aktive or not gesperrt))
$$;

-- Der bisherige Standard der Art gibt das Kennzeichen ab (nur von konto_regeln aufgerufen)
create function rebell.sammelkonto_standard_abloesen(u_id uuid, p_art text, ausser uuid) returns void
language plpgsql security definer set search_path = rebell, pg_temp as $$
begin
  perform set_config('rebell.standard_wechsel', '1', true);
  update rebell.konto set sammelkonto_standard = false
    where unternehmen_id = u_id and sammelkonto = p_art and sammelkonto_standard and id <> ausser;
  perform set_config('rebell.standard_wechsel', '', true);
end $$;
revoke all on function rebell.sammelkonto_standard_abloesen(uuid, text, uuid) from public;

create or replace function rebell.konto_regeln() returns trigger
language plpgsql security definer set search_path = rebell, pg_temp as $$
declare
  weitere boolean;
begin
  if tg_op = 'DELETE' then
    -- Mit dem ganzen Unternehmen (z. B. abgelehnte Registrierung) gehen auch die Konten
    if not exists (select 1 from rebell.unternehmen where id = old.unternehmen_id) then
      return old;
    end if;
    if old.gesperrt then
      perform rebell.fehler('konto_gesperrt', old.nummer);
    end if;
    if rebell.konto_systemkonto(old.id, false) then
      perform rebell.fehler('konto_systemkonto', old.nummer);
    end if;
    if old.sammelkonto_standard then
      perform rebell.fehler('sammelkonto_standard', old.nummer);
    end if;
    if rebell.sammelkonto_verwendet(old.id, false) then
      perform rebell.fehler('sammelkonto_verwendet', old.nummer);
    end if;
    if rebell.konto_bebucht(old.id) then
      perform rebell.fehler('konto_bebucht', old.nummer);
    end if;
    return old;
  end if;

  if tg_op = 'INSERT' then
    if new.sammelkonto is not null then
      select exists (select 1 from rebell.konto where unternehmen_id = new.unternehmen_id and sammelkonto = new.sammelkonto) into weitere;
      if not weitere then
        -- Das erste Sammelkonto einer Art ist von selbst der Standard
        new.sammelkonto_standard := true;
      elsif new.sammelkonto_standard then
        perform rebell.sammelkonto_standard_abloesen(new.unternehmen_id, new.sammelkonto, new.id);
      end if;
      if new.gesperrt and new.sammelkonto_standard then
        perform rebell.fehler('sammelkonto_standard', new.nummer);
      end if;
    end if;
    return new;
  end if;

  if old.gesperrt then
    -- Gesperrt: nur aktivieren, sonst nichts
    if new.gesperrt or (to_jsonb(new) - 'gesperrt') is distinct from (to_jsonb(old) - 'gesperrt') then
      perform rebell.fehler('konto_gesperrt', old.nummer);
    end if;
    return new;
  end if;
  if new.gesperrt and rebell.konto_systemkonto(old.id) then
    perform rebell.fehler('konto_systemkonto', old.nummer);
  end if;
  if new.gesperrt and old.sammelkonto_standard and new.sammelkonto_standard then
    perform rebell.fehler('sammelkonto_standard', old.nummer);
  end if;
  if new.gesperrt and rebell.sammelkonto_verwendet(old.id, true) then
    perform rebell.fehler('sammelkonto_verwendet', old.nummer);
  end if;
  if (new.nummer <> old.nummer or new.art <> old.art) and rebell.konto_bebucht(old.id) then
    perform rebell.fehler('konto_bebucht', old.nummer);
  end if;
  if new.unternehmen_id <> old.unternehmen_id or new.mandant_id <> old.mandant_id or new.waehrung <> old.waehrung then
    perform rebell.fehler('stammdaten_unveraenderbar', 'Konto ' || old.nummer);
  end if;

  if new.sammelkonto is distinct from old.sammelkonto then
    -- Kennzeichen Sammelkonto: nur am unbebuchten Konto, und nur wenn niemand darauf verweist
    if rebell.konto_bebucht(old.id) then
      perform rebell.fehler('konto_bebucht', old.nummer);
    end if;
    if old.sammelkonto is not null then
      if rebell.sammelkonto_verwendet(old.id, false) then
        perform rebell.fehler('sammelkonto_verwendet', old.nummer);
      end if;
      select exists (select 1 from rebell.konto where unternehmen_id = old.unternehmen_id and sammelkonto = old.sammelkonto and id <> old.id) into weitere;
      if old.sammelkonto_standard and weitere then
        perform rebell.fehler('sammelkonto_standard', old.nummer);
      end if;
    end if;
    if new.sammelkonto is null then
      new.sammelkonto_standard := false;
    else
      select exists (select 1 from rebell.konto where unternehmen_id = old.unternehmen_id and sammelkonto = new.sammelkonto and id <> old.id) into weitere;
      if not weitere then
        new.sammelkonto_standard := true;
      elsif old.sammelkonto is not null then
        -- Wechsel der Art: der Standard der neuen Art bleibt, wie er ist
        new.sammelkonto_standard := false;
      elsif new.sammelkonto_standard then
        perform rebell.sammelkonto_standard_abloesen(old.unternehmen_id, new.sammelkonto, old.id);
      end if;
    end if;
  elsif new.sammelkonto_standard and not old.sammelkonto_standard then
    perform rebell.sammelkonto_standard_abloesen(old.unternehmen_id, new.sammelkonto, old.id);
  elsif old.sammelkonto_standard and not new.sammelkonto_standard
        and coalesce(current_setting('rebell.standard_wechsel', true), '') <> '1' then
    -- Den Standard gibt ein Konto nur ab, indem ein anderes Sammelkonto der Art zum Standard wird
    perform rebell.fehler('sammelkonto_standard', old.nummer);
  end if;
  if new.gesperrt and new.sammelkonto_standard then
    perform rebell.fehler('sammelkonto_standard', old.nummer);
  end if;
  return new;
end $$;

drop trigger konto_regeln on rebell.konto;
create trigger konto_regeln before insert or update or delete on rebell.konto
  for each row execute function rebell.konto_regeln();

-- Wird ein Konto Standard, erhalten Kunden und Lieferanten ohne Sammelkonto diesen Standard
-- (z. B. wenn das Unternehmen sein erstes Sammelkonto der Art erst nach den Partnern anlegt).
create function rebell.konto_sammelkonto_nachtragen() returns trigger
language plpgsql security definer set search_path = rebell, pg_temp as $$
begin
  if new.sammelkonto_standard and (tg_op = 'INSERT' or not old.sammelkonto_standard) then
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
create trigger konto_sammelkonto_nachtragen after insert or update on rebell.konto
  for each row execute function rebell.konto_sammelkonto_nachtragen();

-- Rolle im Unternehmen: Kunde braucht ein Sammelkonto Debitoren, Lieferant eines Kreditoren. Ohne Angabe der Standard.
create function rebell.partner_rolle_sammelkonto() returns trigger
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
      if k_id is null then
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
create trigger partner_rolle_sammelkonto before insert or update on rebell.geschaeftspartner_rolle
  for each row execute function rebell.partner_rolle_sammelkonto();
