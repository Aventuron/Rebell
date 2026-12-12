-- Sprint 9 «Kontoplan anpassen», Rückmeldung Reto vom 12.12.2026
-- Kostenstelle je Konto hat drei Werte, gleich wie MWST:
--   * pflicht:       jede Buchungszeile auf dem Konto braucht eine Kostenstelle (wie bisher kostenstelle_pflicht)
--   * nicht_erlaubt: eine Kostenstelle auf dem Konto wird beim Buchen abgelehnt
--   * optional:      beides geht
-- Ersetzt die Spalte kostenstelle_pflicht.
-- Vorgabe (Reto, 12.12.2026): Bilanzkonten (Aktiv, Passiv) «nicht_erlaubt», Konten der Erfolgsrechnung (Aufwand,
-- Ertrag) «pflicht». Sie gilt für neue Konten ohne Angabe und für die bestehenden Konten; bisher Pflicht bleibt Pflicht.
-- Geprüft wird beim Buchen nur, wenn das Unternehmen die Kostenstellen aktiviert hat (unternehmen.kostenstellen_aktiv,
-- Einstellungen › Unternehmen; Entscheid Reto, 12.12.2026). Neue Unternehmen starten ohne. Bestehende Unternehmen
-- mit einer aktiven Kostenstelle werden aktiviert, damit bisherige Pflicht-Kostenstellen weiter gelten.

alter table rebell.unternehmen add column kostenstellen_aktiv boolean not null default false;

alter table rebell.konto add column kostenstelle text check (kostenstelle in ('pflicht', 'nicht_erlaubt', 'optional'));

do $$
begin
  perform set_config('rebell.absender_typ', 'system', true);
  perform set_config('rebell.absender_id', 'migration', true);
  perform set_config('rebell.weg', 'system', true);
  update rebell.unternehmen u set kostenstellen_aktiv = true
    where exists (select 1 from rebell.kostenstelle ks where ks.unternehmen_id = u.id and ks.aktiv);
  update rebell.konto set kostenstelle = case when kostenstelle_pflicht or art in ('aufwand', 'ertrag') then 'pflicht' else 'nicht_erlaubt' end;
end $$;

alter table rebell.konto drop column kostenstelle_pflicht;
alter table rebell.konto alter column kostenstelle set not null;

-- Vorgabe für neue Konten ohne Angabe, nach der Art
create function rebell.konto_kostenstelle_vorgabe() returns trigger
language plpgsql as $$
begin
  if new.kostenstelle is null then
    new.kostenstelle := case when new.art in ('aufwand', 'ertrag') then 'pflicht' else 'nicht_erlaubt' end;
  end if;
  return new;
end $$;
create trigger konto_kostenstelle_vorgabe before insert on rebell.konto
  for each row execute function rebell.konto_kostenstelle_vorgabe();

-- Beim Buchen: «pflicht» verlangt auf jeder Zeile des Kontos eine Kostenstelle, «nicht_erlaubt» lehnt sie ab.
-- Beides nur, wenn das Unternehmen die Kostenstellen aktiviert hat.
-- Die Kostenstelle muss aktiv sein. Ein Storno übernimmt die Kostenstellen der Originalbuchung: Es darf eine
-- inzwischen inaktive verwenden und ist von «nicht_erlaubt» ausgenommen (wie bei MWST), damit sich eine frühere
-- Buchung nach einer geänderten Einstellung noch stornieren lässt.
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
      select k.nummer into konto
        from rebell.buchungszeile z join rebell.konto k on k.id = z.konto_id
        where z.buchung_id = new.id and k.kostenstelle = 'nicht_erlaubt' and z.kostenstelle_id is not null
        order by z.zeile limit 1;
      if fuehrt and konto is not null then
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
