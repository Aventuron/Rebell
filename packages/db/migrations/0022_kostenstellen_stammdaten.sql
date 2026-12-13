-- Sprint 12 «Kostenstellenstammdaten»: Kostenstellen werden Stammdaten, die der Inhaber pflegt
-- (Stammdaten › Kostenstellen), analog Kontenplan:
--   * Gültig von / Gültig bis je Kostenstelle (beide freiwillig, leer = unbefristet). Massgebend ist das Buchungsdatum.
--   * Bebucht (eine Buchungszeile nennt sie, auch im Entwurf und storniert): Nummer bleibt fest, Löschen geht nicht.
--   * Gesperrt (aktiv = false): nur aktivieren, sonst nichts; auch nicht löschen.
--   * Unbebuchte, aktive Kostenstellen lassen sich löschen.
-- Ein Storno ist beim Buchen ausgenommen, damit sich eine frühere Buchung immer stornieren lässt.

alter table rebell.kostenstelle
  add column gueltig_von date,
  add column gueltig_bis date,
  add constraint kostenstelle_gueltigkeit check (gueltig_von is null or gueltig_bis is null or gueltig_von <= gueltig_bis);

create function rebell.kostenstelle_bebucht(ks_id uuid) returns boolean
language sql stable security definer set search_path = rebell, pg_temp as $$
  select exists (select 1 from rebell.buchungszeile where kostenstelle_id = ks_id)
$$;

create function rebell.kostenstelle_regeln() returns trigger
language plpgsql security definer set search_path = rebell, pg_temp as $$
begin
  if tg_op = 'DELETE' then
    -- Mit dem ganzen Unternehmen (z. B. abgelehnte Registrierung) gehen auch die Kostenstellen
    if not exists (select 1 from rebell.unternehmen where id = old.unternehmen_id) then
      return old;
    end if;
    if not old.aktiv then
      perform rebell.fehler('kostenstelle_gesperrt', old.nummer);
    end if;
    if rebell.kostenstelle_bebucht(old.id) then
      perform rebell.fehler('kostenstelle_bebucht', old.nummer);
    end if;
    return old;
  end if;

  if new.unternehmen_id <> old.unternehmen_id or new.mandant_id <> old.mandant_id then
    perform rebell.fehler('stammdaten_unveraenderbar', 'Kostenstelle ' || old.nummer);
  end if;
  if not old.aktiv then
    -- Gesperrt: nur aktivieren, sonst nichts
    if not new.aktiv or (to_jsonb(new) - 'aktiv') is distinct from (to_jsonb(old) - 'aktiv') then
      perform rebell.fehler('kostenstelle_gesperrt', old.nummer);
    end if;
    return new;
  end if;
  if new.nummer <> old.nummer and rebell.kostenstelle_bebucht(old.id) then
    perform rebell.fehler('kostenstelle_bebucht', old.nummer);
  end if;
  return new;
end $$;

create trigger kostenstelle_regeln before update or delete on rebell.kostenstelle
  for each row execute function rebell.kostenstelle_regeln();

create policy kostenstelle_loeschen on rebell.kostenstelle for delete
  using (mandant_id = rebell.aktueller_mandant() and rebell.darf_schreiben(unternehmen_id));
grant delete on rebell.kostenstelle to rebell_app;

-- Beim Buchen: wie bisher (0020), dazu die Gültigkeit der Kostenstelle am Buchungsdatum
create or replace function rebell.buchung_kostenstelle() returns trigger
language plpgsql security definer set search_path = rebell, pg_temp as $$
declare
  konto text;
  fuehrt boolean;
begin
  if tg_op = 'UPDATE' and old.status = 'entwurf' and new.status = 'gebucht' then
    fuehrt := exists (select 1 from rebell.unternehmen u where u.id = new.unternehmen_id and u.kostenstellen_aktiv);
    if fuehrt then
      select k.nummer into konto
        from rebell.buchungszeile z join rebell.konto k on k.id = z.konto_id
        where z.buchung_id = new.id and k.kostenstelle = 'pflicht' and z.kostenstelle_id is null
        order by z.zeile limit 1;
      if konto is not null then
        perform rebell.fehler('kostenstelle_fehlt', 'Konto ' || konto);
      end if;
    end if;
    if new.storno_von is null then
      if not fuehrt and exists (select 1 from rebell.buchungszeile z where z.buchung_id = new.id and z.kostenstelle_id is not null) then
        perform rebell.fehler('kostenstellen_nicht_aktiv', null);
      end if;
      select k.nummer into konto
        from rebell.buchungszeile z join rebell.konto k on k.id = z.konto_id
        where z.buchung_id = new.id and k.kostenstelle = 'nicht_erlaubt' and z.kostenstelle_id is not null
        order by z.zeile limit 1;
      if konto is not null then
        perform rebell.fehler('kostenstelle_nicht_erlaubt', 'Konto ' || konto);
      end if;
      select ks.nummer into konto
        from rebell.buchungszeile z join rebell.kostenstelle ks on ks.id = z.kostenstelle_id
        where z.buchung_id = new.id and not ks.aktiv limit 1;
      if konto is not null then
        perform rebell.fehler('kostenstelle_inaktiv', konto);
      end if;
      select ks.nummer into konto
        from rebell.buchungszeile z join rebell.kostenstelle ks on ks.id = z.kostenstelle_id
        where z.buchung_id = new.id
          and ((ks.gueltig_von is not null and new.datum < ks.gueltig_von) or (ks.gueltig_bis is not null and new.datum > ks.gueltig_bis))
        order by z.zeile limit 1;
      if konto is not null then
        perform rebell.fehler('kostenstelle_nicht_gueltig', konto || ' am ' || to_char(new.datum, 'DD.MM.YYYY'));
      end if;
    end if;
  end if;
  return new;
end $$;
