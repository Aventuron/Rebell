-- Sprint 13 «Geschäftspartner»: Geschäftspartner werden Stammdaten mit eigener Seite (Stammdaten › Geschäftspartner).
-- Entscheide Reto, 19.12.2026:
--   * Nur noch je Unternehmen geführt; die zentrale Führung über alle Unternehmen eines Mandanten entfällt
--     (ersetzt den Entscheid vom 6.12.2026, Migration 0005).
--   * Partnernummer: von Rebell vergeben, fortlaufend und lückenlos je Unternehmen (ab 1001), nie änderbar.
--   * Kein Löschen, nur Sperren. Gesperrt: nur aktivieren, sonst nichts; nicht neu bebuchbar (Storno ausgenommen).
--   * Neue Angaben: Art (Firma, Privatperson) mit Anrede und Vorname, Hausnummer, E-Mail, Telefon, Website, Bemerkung.
--   * Kontaktpersonen je Partner.
--   * UID je Unternehmen eindeutig.
--   * Bankverbindung: zeigt, wer sie erfasst hat.

-- ---------------------------------------------------------------------------
-- 1. Zentrale Führung auflösen: jeder Partner gehört genau einem Unternehmen
-- ---------------------------------------------------------------------------
alter table rebell.geschaeftspartner disable trigger user;
alter table rebell.geschaeftspartner_rolle disable trigger user;
alter table rebell.bankverbindung disable trigger user;
alter table rebell.buchungszeile disable trigger user;

do $$
declare
  p record;
  r record;
  erste boolean;
  neu_id uuid;
begin
  for p in select * from rebell.geschaeftspartner where unternehmen_id is null loop
    erste := true;
    for r in select * from rebell.geschaeftspartner_rolle where partner_id = p.id order by erstellt_am, id loop
      if erste then
        -- Das erste Unternehmen behält den Partner
        update rebell.geschaeftspartner set unternehmen_id = r.unternehmen_id where id = p.id;
        update rebell.bankverbindung set unternehmen_id = r.unternehmen_id where partner_id = p.id;
        erste := false;
      else
        -- Jedes weitere Unternehmen erhält eine eigene Kopie mit Rolle, Bankverbindungen und seinen Buchungszeilen
        insert into rebell.geschaeftspartner (mandant_id, unternehmen_id, name, zusatz, strasse, plz, ort, land, uid, mwst_nummer, sprache, erstellt_am)
          values (p.mandant_id, r.unternehmen_id, p.name, p.zusatz, p.strasse, p.plz, p.ort, p.land, p.uid, p.mwst_nummer, p.sprache, p.erstellt_am)
          returning id into neu_id;
        insert into rebell.bankverbindung (mandant_id, unternehmen_id, partner_id, iban, gueltig_ab, erstellt_am)
          select mandant_id, r.unternehmen_id, neu_id, iban, gueltig_ab, erstellt_am from rebell.bankverbindung where partner_id = p.id;
        insert into rebell.geschaeftspartner_rolle (mandant_id, unternehmen_id, partner_id, kunde, lieferant, aktiv, erstellt_am,
                                                    zahlungsbedingung_kunde_id, zahlungsbedingung_lieferant_id, mahnsperre,
                                                    sammelkonto_kunde_id, sammelkonto_lieferant_id)
          values (r.mandant_id, r.unternehmen_id, neu_id, r.kunde, r.lieferant, r.aktiv, r.erstellt_am,
                  r.zahlungsbedingung_kunde_id, r.zahlungsbedingung_lieferant_id, r.mahnsperre,
                  r.sammelkonto_kunde_id, r.sammelkonto_lieferant_id);
        update rebell.buchungszeile set geschaeftspartner_id = neu_id
          where unternehmen_id = r.unternehmen_id and geschaeftspartner_id = p.id;
        delete from rebell.geschaeftspartner_rolle where id = r.id;
      end if;
    end loop;
    if erste then
      -- Zentral angelegt, aber in keinem Unternehmen verwendet: war nirgends sichtbar
      delete from rebell.bankverbindung where partner_id = p.id;
      delete from rebell.geschaeftspartner where id = p.id;
    end if;
  end loop;
end $$;

-- Dezentrale Partner ohne Rolle (dürfte es nicht geben) waren nirgends sichtbar
delete from rebell.bankverbindung b
  where not exists (select 1 from rebell.geschaeftspartner_rolle r where r.partner_id = b.partner_id);
delete from rebell.geschaeftspartner p
  where not exists (select 1 from rebell.geschaeftspartner_rolle r where r.partner_id = p.id);

-- ---------------------------------------------------------------------------
-- 2. Neue Angaben
-- ---------------------------------------------------------------------------
alter table rebell.geschaeftspartner
  alter column unternehmen_id set not null,
  add column nummer integer,
  add column art text not null default 'firma' check (art in ('firma', 'privatperson')),
  add column anrede text check (anrede in ('frau', 'herr')),
  add column vorname text check (vorname is null or length(trim(vorname)) between 1 and 100),
  add column hausnummer text check (hausnummer is null or length(trim(hausnummer)) between 1 and 20),
  add column email text check (email is null or (length(email) <= 254 and email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$')),
  add column telefon text check (telefon is null or length(trim(telefon)) between 1 and 50),
  add column website text check (website is null or length(trim(website)) between 1 and 200),
  add column bemerkung text check (bemerkung is null or length(bemerkung) between 1 and 2000),
  add constraint geschaeftspartner_firma_ohne_person check (art = 'privatperson' or (anrede is null and vorname is null));
alter table rebell.bankverbindung
  alter column unternehmen_id set not null,
  add column erfasst_von text;

-- Schweizer und Liechtensteiner Postleitzahlen: vier Ziffern (bestehende Zeilen bleiben, wie sie sind)
alter table rebell.geschaeftspartner
  add constraint geschaeftspartner_plz check (land not in ('CH', 'LI') or plz is null or plz ~ '^[0-9]{4}$') not valid;

-- Hausnummer abtrennen, wo sie eindeutig am Ende der Strasse steht
update rebell.geschaeftspartner
  set hausnummer = substring(strasse from '[[:space:]]([0-9]{1,5}[[:space:]]?[A-Za-z]?)$'),
      strasse = trim(regexp_replace(strasse, '[[:space:]]+[0-9]{1,5}[[:space:]]?[A-Za-z]?$', ''))
  where strasse ~ '^.*[^0-9[:space:]].*[[:space:]][0-9]{1,5}[[:space:]]?[A-Za-z]?$';

-- UID je Unternehmen eindeutig: bei bestehenden Doppeln behält der älteste Partner die UID, bei den übrigen steht sie neu in der Bemerkung
with doppelt as (
  select id, uid, row_number() over (partition by unternehmen_id, uid order by erstellt_am, id) as nr
    from rebell.geschaeftspartner where uid is not null
)
update rebell.geschaeftspartner p
  set uid = null, bemerkung = 'UID ' || d.uid || ' (doppelt erfasst, bei der Umstellung vom 19.12.2026 hierher verschoben)'
  from doppelt d where d.id = p.id and d.nr > 1;
create unique index geschaeftspartner_uid_eindeutig on rebell.geschaeftspartner (unternehmen_id, uid) where uid is not null;

-- ---------------------------------------------------------------------------
-- 3. Partnernummer: fortlaufend und lückenlos je Unternehmen, ab 1001
-- ---------------------------------------------------------------------------
create table rebell.partner_nummer_zaehler (
  mandant_id uuid not null,
  unternehmen_id uuid primary key,
  letzte integer not null default 1000,
  foreign key (mandant_id, unternehmen_id) references rebell.unternehmen (mandant_id, id)
);
alter table rebell.partner_nummer_zaehler enable row level security;
alter table rebell.partner_nummer_zaehler force row level security;
-- keine Rechte für die Anwendung: nur die Funktion unten zählt

with nummeriert as (
  select id, 1000 + row_number() over (partition by unternehmen_id order by erstellt_am, id) as nr from rebell.geschaeftspartner
)
update rebell.geschaeftspartner p set nummer = n.nr from nummeriert n where n.id = p.id;
insert into rebell.partner_nummer_zaehler (mandant_id, unternehmen_id, letzte)
  select mandant_id, unternehmen_id, max(nummer) from rebell.geschaeftspartner group by mandant_id, unternehmen_id;
alter table rebell.geschaeftspartner
  alter column nummer set not null,
  add constraint geschaeftspartner_nummer_eindeutig unique (unternehmen_id, nummer);

alter table rebell.geschaeftspartner_rolle add constraint geschaeftspartner_rolle_ein_unternehmen unique (partner_id);

alter table rebell.buchungszeile enable trigger user;
alter table rebell.bankverbindung enable trigger user;
alter table rebell.geschaeftspartner_rolle enable trigger user;
alter table rebell.geschaeftspartner enable trigger user;

-- ---------------------------------------------------------------------------
-- 4. Regeln
-- ---------------------------------------------------------------------------
create function rebell.partner_bebucht(p_id uuid) returns boolean
language sql stable security definer set search_path = rebell, pg_temp as $$
  select exists (select 1 from rebell.buchungszeile where geschaeftspartner_id = p_id)
$$;

create function rebell.partner_gesperrt(p_id uuid) returns boolean
language sql stable security definer set search_path = rebell, pg_temp as $$
  select exists (select 1 from rebell.geschaeftspartner_rolle where partner_id = p_id and not aktiv)
$$;

create or replace function rebell.partner_regeln() returns trigger
language plpgsql security definer set search_path = rebell, pg_temp as $$
declare
  nr integer;
begin
  if tg_op = 'INSERT' then
    -- Lückenlose Nummer: Zähler pro Unternehmen; die Zeilensperre reiht gleichzeitiges Anlegen hintereinander,
    -- ein Abbruch setzt den Zähler mit zurück. Eine mitgegebene Nummer zählt nicht.
    insert into rebell.partner_nummer_zaehler (mandant_id, unternehmen_id) values (new.mandant_id, new.unternehmen_id)
      on conflict (unternehmen_id) do nothing;
    update rebell.partner_nummer_zaehler set letzte = letzte + 1 where unternehmen_id = new.unternehmen_id
      returning letzte into nr;
    new.nummer := nr;
  else
    if new.unternehmen_id <> old.unternehmen_id or new.mandant_id <> old.mandant_id or new.nummer <> old.nummer then
      perform rebell.fehler('stammdaten_unveraenderbar', 'Geschäftspartner ' || old.nummer);
    end if;
    -- Gesperrt: nur aktivieren (an der Rolle), sonst nichts
    if pg_trigger_depth() = 1 and rebell.partner_gesperrt(old.id) and to_jsonb(new) is distinct from to_jsonb(old) then
      perform rebell.fehler('partner_gesperrt', old.nummer::text);
    end if;
  end if;
  if new.uid is not null and (tg_op = 'INSERT' or new.uid is distinct from old.uid) then
    select nummer into nr from rebell.geschaeftspartner
      where unternehmen_id = new.unternehmen_id and uid = new.uid and id <> new.id limit 1;
    if nr is not null then
      perform rebell.fehler('uid_vergeben', 'Geschäftspartner ' || nr);
    end if;
  end if;
  return new;
end $$;
drop trigger partner_regeln on rebell.geschaeftspartner;
create trigger partner_regeln before insert or update on rebell.geschaeftspartner
  for each row execute function rebell.partner_regeln();

create or replace function rebell.partner_rolle_regeln() returns trigger
language plpgsql security definer set search_path = rebell, pg_temp as $$
declare
  p record;
begin
  select unternehmen_id, nummer into p from rebell.geschaeftspartner where id = new.partner_id;
  if p.unternehmen_id is distinct from new.unternehmen_id then
    perform rebell.fehler('bezug_fremd', 'Partner gehört einem anderen Unternehmen');
  end if;
  if tg_op = 'UPDATE' then
    if new.partner_id <> old.partner_id or new.unternehmen_id <> old.unternehmen_id then
      perform rebell.fehler('stammdaten_unveraenderbar', 'Zuordnung');
    end if;
    -- Gesperrt: nur aktivieren, sonst nichts. Nachträge der Datenbank selbst (Standard-Sammelkonto) sind ausgenommen.
    if pg_trigger_depth() = 1 and not old.aktiv and (to_jsonb(new) - 'aktiv') is distinct from (to_jsonb(old) - 'aktiv') then
      perform rebell.fehler('partner_gesperrt', p.nummer::text);
    end if;
    -- Eine Rolle lässt sich nur wegnehmen, solange der Partner nicht bebucht ist
    if ((old.kunde and not new.kunde) or (old.lieferant and not new.lieferant)) and rebell.partner_bebucht(old.partner_id) then
      perform rebell.fehler('partner_bebucht', p.nummer::text);
    end if;
  end if;
  return new;
end $$;

-- Bankverbindung: wie bisher nur durch einen Menschen und nie überschrieben; neu steht dabei, wer sie erfasst hat
create or replace function rebell.bankverbindung_regeln() returns trigger
language plpgsql security definer set search_path = rebell, pg_temp as $$
declare
  p record;
begin
  if coalesce(current_setting('rebell.absender_typ', true), '') <> 'benutzer'
     or coalesce(current_setting('rebell.weg', true), '') not in ('api', 'oberflaeche') then
    perform rebell.fehler('nur_mensch', 'IBAN');
  end if;
  select unternehmen_id, nummer into p from rebell.geschaeftspartner where id = new.partner_id;
  if rebell.partner_gesperrt(new.partner_id) then
    perform rebell.fehler('partner_gesperrt', p.nummer::text);
  end if;
  -- gleiche Zuordnung wie der Partner (für die Rechte)
  new.unternehmen_id := p.unternehmen_id;
  new.erfasst_von := nullif(current_setting('rebell.absender_name', true), '');
  return new;
end $$;

-- Beim Buchen: ein gesperrter Partner lässt sich nicht neu bebuchen (Storno ausgenommen)
create function rebell.buchung_partner() returns trigger
language plpgsql security definer set search_path = rebell, pg_temp as $$
declare
  nr integer;
begin
  if old.status = 'entwurf' and new.status = 'gebucht' and new.storno_von is null then
    select p.nummer into nr
      from rebell.buchungszeile z
      join rebell.geschaeftspartner_rolle r on r.partner_id = z.geschaeftspartner_id
      join rebell.geschaeftspartner p on p.id = r.partner_id
      where z.buchung_id = new.id and not r.aktiv
      order by z.zeile limit 1;
    if nr is not null then
      perform rebell.fehler('partner_gesperrt', nr::text);
    end if;
  end if;
  return new;
end $$;
create trigger buchung_regeln_partner before update on rebell.buchung
  for each row execute function rebell.buchung_partner();

-- ---------------------------------------------------------------------------
-- 5. Kontaktpersonen
-- ---------------------------------------------------------------------------
create table rebell.kontaktperson (
  id uuid primary key default gen_random_uuid(),
  mandant_id uuid not null,
  unternehmen_id uuid not null,
  partner_id uuid not null,
  anrede text check (anrede in ('frau', 'herr')),
  vorname text check (vorname is null or length(trim(vorname)) between 1 and 100),
  name text not null check (length(trim(name)) between 1 and 100),
  funktion text check (funktion is null or length(trim(funktion)) between 1 and 100),
  email text check (email is null or (length(email) <= 254 and email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$')),
  telefon text check (telefon is null or length(trim(telefon)) between 1 and 50),
  erstellt_am timestamptz not null default now(),
  constraint kontaktperson_partner foreign key (mandant_id, partner_id) references rebell.geschaeftspartner (mandant_id, id),
  foreign key (mandant_id, unternehmen_id) references rebell.unternehmen (mandant_id, id)
);
create index kontaktperson_partner_idx on rebell.kontaktperson (partner_id);

create function rebell.kontaktperson_regeln() returns trigger
language plpgsql security definer set search_path = rebell, pg_temp as $$
declare
  p record;
  p_id uuid := case when tg_op = 'DELETE' then old.partner_id else new.partner_id end;
begin
  select unternehmen_id, nummer into p from rebell.geschaeftspartner where id = p_id;
  if tg_op = 'UPDATE' and (new.partner_id <> old.partner_id or new.mandant_id <> old.mandant_id) then
    perform rebell.fehler('stammdaten_unveraenderbar', 'Zuordnung');
  end if;
  if rebell.partner_gesperrt(p_id) then
    perform rebell.fehler('partner_gesperrt', p.nummer::text);
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  -- gleiche Zuordnung wie der Partner (für die Rechte)
  new.unternehmen_id := p.unternehmen_id;
  return new;
end $$;
create trigger kontaktperson_regeln before insert or update or delete on rebell.kontaktperson
  for each row execute function rebell.kontaktperson_regeln();
create trigger kontaktperson_protokoll after insert or update or delete on rebell.kontaktperson
  for each row execute function rebell.protokollieren();

-- ---------------------------------------------------------------------------
-- 6. Rechte: wie die übrigen Buchhaltungsdaten, immer über das Unternehmen
-- ---------------------------------------------------------------------------
drop policy geschaeftspartner_lesen on rebell.geschaeftspartner;
drop policy geschaeftspartner_anlegen on rebell.geschaeftspartner;
drop policy geschaeftspartner_aendern on rebell.geschaeftspartner;
drop policy bankverbindung_lesen on rebell.bankverbindung;
drop policy bankverbindung_anlegen on rebell.bankverbindung;
drop function rebell.darf_irgendwo_schreiben();

alter table rebell.kontaktperson enable row level security;
alter table rebell.kontaktperson force row level security;
do $$
declare
  t text;
begin
  foreach t in array array['geschaeftspartner', 'bankverbindung', 'kontaktperson'] loop
    execute format('create policy %I on rebell.%I for select
                    using (mandant_id = rebell.aktueller_mandant() and rebell.darf_lesen(unternehmen_id))', t || '_lesen', t);
    execute format('create policy %I on rebell.%I for insert
                    with check (mandant_id = rebell.aktueller_mandant() and rebell.darf_schreiben(unternehmen_id))', t || '_anlegen', t);
  end loop;
  foreach t in array array['geschaeftspartner', 'kontaktperson'] loop
    execute format('create policy %I on rebell.%I for update
                    using (mandant_id = rebell.aktueller_mandant() and rebell.darf_schreiben(unternehmen_id))
                    with check (mandant_id = rebell.aktueller_mandant() and rebell.darf_schreiben(unternehmen_id))', t || '_aendern', t);
  end loop;
end $$;
create policy kontaktperson_loeschen on rebell.kontaktperson for delete
  using (mandant_id = rebell.aktueller_mandant() and rebell.darf_schreiben(unternehmen_id));
grant select, insert, update, delete on rebell.kontaktperson to rebell_app;
-- Geschäftspartner, Rollen und Bankverbindungen bleiben ohne Löschrecht: kein Löschen, nur Sperren

alter table rebell.mandant drop column partner_fuehrung;
