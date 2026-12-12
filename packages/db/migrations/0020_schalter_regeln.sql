-- Sprint 9 «Kontoplan anpassen», Rückmeldung Reto vom 12.12.2026 (nach dem zweiten Ausrollen)
-- Die drei Schalter des Unternehmens wirken auch beim Buchen und beim Aktivieren:
--   * Kostenstellen nicht aktiv: eine Buchung mit Kostenstelle wird abgelehnt (kostenstellen_nicht_aktiv).
--   * Debitoren bzw. Kreditoren nicht aktiv: eine Buchung auf ein Sammelkonto der Art wird abgelehnt
--     (nebenbuch_nicht_aktiv).
--   * Ein Nebenbuch lässt sich nur aktivieren, wenn mindestens ein Sammelkonto der Art definiert ist
--     (sammelkonto_fehlt). Solange es aktiv ist, gibt das letzte Sammelkonto der Art sein Kennzeichen nicht ab.
-- Ein Storno ist ausgenommen, damit sich eine frühere Buchung nach dem Deaktivieren noch stornieren lässt.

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
    end if;
  end if;
  return new;
end $$;

-- Beim Buchen: ein Sammelkonto nur, wenn das Nebenbuch seiner Art aktiviert ist
create function rebell.buchung_nebenbuch() returns trigger
language plpgsql security definer set search_path = rebell, pg_temp as $$
declare
  k record;
begin
  if old.status = 'entwurf' and new.status = 'gebucht' and new.storno_von is null then
    select kt.nummer, kt.sammelkonto into k
      from rebell.buchungszeile z join rebell.konto kt on kt.id = z.konto_id
      where z.buchung_id = new.id and kt.sammelkonto is not null
        and not rebell.nebenbuch_aktiv(new.unternehmen_id, kt.sammelkonto)
      order by z.zeile limit 1;
    if found then
      perform rebell.fehler('nebenbuch_nicht_aktiv', initcap(k.sammelkonto) || ': Konto ' || k.nummer);
    end if;
  end if;
  return new;
end $$;
create trigger buchung_regeln_nebenbuch before update on rebell.buchung
  for each row execute function rebell.buchung_nebenbuch();

-- Aktivieren nur mit mindestens einem Sammelkonto der Art
create function rebell.unternehmen_nebenbuch_pruefen() returns trigger
language plpgsql security definer set search_path = rebell, pg_temp as $$
begin
  if new.debitoren_aktiv and not old.debitoren_aktiv
     and not exists (select 1 from rebell.konto where unternehmen_id = new.id and sammelkonto = 'debitoren') then
    perform rebell.fehler('sammelkonto_fehlt', 'Debitoren');
  end if;
  if new.kreditoren_aktiv and not old.kreditoren_aktiv
     and not exists (select 1 from rebell.konto where unternehmen_id = new.id and sammelkonto = 'kreditoren') then
    perform rebell.fehler('sammelkonto_fehlt', 'Kreditoren');
  end if;
  return new;
end $$;
create trigger unternehmen_nebenbuch_pruefen before update on rebell.unternehmen
  for each row execute function rebell.unternehmen_nebenbuch_pruefen();

-- Solange das Nebenbuch aktiv ist, gibt das letzte Sammelkonto der Art sein Kennzeichen nicht ab
create function rebell.konto_nebenbuch_sammelkonto() returns trigger
language plpgsql security definer set search_path = rebell, pg_temp as $$
begin
  if old.sammelkonto is not null and new.sammelkonto is distinct from old.sammelkonto
     and rebell.nebenbuch_aktiv(old.unternehmen_id, old.sammelkonto)
     and not exists (select 1 from rebell.konto where unternehmen_id = old.unternehmen_id and sammelkonto = old.sammelkonto and id <> old.id) then
    perform rebell.fehler('sammelkonto_fehlt', initcap(old.sammelkonto));
  end if;
  return new;
end $$;
create trigger konto_nebenbuch_sammelkonto before update on rebell.konto
  for each row execute function rebell.konto_nebenbuch_sammelkonto();

-- Werden die Kostenstellen aktiviert, stehen alle Konten der Erfolgsrechnung (Aufwand, Ertrag) auf «pflicht» und
-- alle Bilanzkonten (Aktiv, Passiv) auf «nicht_erlaubt» (Entscheide Reto, 12.12.2026). Gesperrte Konten bleiben,
-- wie sie sind: sie lassen sich nicht ändern.
create function rebell.unternehmen_kostenstellen_aktivieren() returns trigger
language plpgsql security definer set search_path = rebell, pg_temp as $$
begin
  if new.kostenstellen_aktiv and not old.kostenstellen_aktiv then
    update rebell.konto set kostenstelle = 'pflicht'
      where unternehmen_id = new.id and art in ('aufwand', 'ertrag') and kostenstelle <> 'pflicht' and not gesperrt;
    update rebell.konto set kostenstelle = 'nicht_erlaubt'
      where unternehmen_id = new.id and art in ('aktiv', 'passiv') and kostenstelle <> 'nicht_erlaubt' and not gesperrt;
  end if;
  return null;
end $$;
create trigger unternehmen_kostenstellen_aktivieren after update on rebell.unternehmen
  for each row execute function rebell.unternehmen_kostenstellen_aktivieren();
