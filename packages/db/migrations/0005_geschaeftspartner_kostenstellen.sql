-- F7 Geschäftspartner und Kostenstellen (Sprint 2)
-- Geschäftspartner analog SAP (Entscheid Reto, 6.12.2026): pro Mandant zentral (globaler Teil ohne Unternehmen)
-- oder dezentral (globaler Teil gehört einem Unternehmen); die Rolle (Kunde, Lieferant) ist immer pro Unternehmen.

-- ---------------------------------------------------------------------------
-- Prüfungen (dieselben Regeln wie @rebell/domain, stammdaten.ts)
-- ---------------------------------------------------------------------------
create function rebell.uid_gueltig(uid text) returns boolean
language plpgsql immutable as $$
declare
  z text := replace(replace(substr(uid, 5), '.', ''), '-', '');
  s int := 0;
  g int[] := array[5, 4, 3, 2, 7, 6, 5, 4];
  p int;
begin
  if uid is null then return true; end if;
  if uid !~ '^CHE-\d{3}\.\d{3}\.\d{3}$' then
    perform rebell.fehler('uid_ungueltig', uid);
  end if;
  for i in 1..8 loop
    s := s + g[i] * substr(z, i, 1)::int;
  end loop;
  p := 11 - (s % 11);
  if p = 11 then p := 0; end if;
  if p = 10 or p <> substr(z, 9, 1)::int then
    perform rebell.fehler('uid_ungueltig', uid || ': Prüfziffer');
  end if;
  return true;
end $$;

create function rebell.iban_gueltig(iban text) returns boolean
language plpgsql immutable as $$
declare
  u text;
  rest int := 0;
  c text;
  n text;
begin
  if iban !~ '^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$' or (left(iban, 2) in ('CH', 'LI') and length(iban) <> 21) then
    perform rebell.fehler('iban_ungueltig', iban);
  end if;
  u := substr(iban, 5) || left(iban, 4);
  for i in 1..length(u) loop
    c := substr(u, i, 1);
    n := case when c ~ '[A-Z]' then (ascii(c) - 55)::text else c end;
    for j in 1..length(n) loop
      rest := (rest * 10 + substr(n, j, 1)::int) % 97;
    end loop;
  end loop;
  if rest <> 1 then
    perform rebell.fehler('iban_ungueltig', iban || ': Prüfziffer');
  end if;
  return true;
end $$;

-- Die UID des eigenen Unternehmens wird ebenfalls mit Prüfziffer geprüft
alter table rebell.unternehmen add constraint unternehmen_uid_pruefziffer check (rebell.uid_gueltig(uid));

-- ---------------------------------------------------------------------------
-- Kostenstellen (pro Unternehmen)
-- ---------------------------------------------------------------------------
create table rebell.kostenstelle (
  id uuid primary key default gen_random_uuid(),
  mandant_id uuid not null,
  unternehmen_id uuid not null,
  nummer text not null check (nummer ~ '^[A-Za-z0-9._-]{1,20}$'),
  bezeichnung text not null check (length(trim(bezeichnung)) between 1 and 200),
  aktiv boolean not null default true,
  erstellt_am timestamptz not null default now(),
  constraint kostenstelle_nummer_eindeutig unique (unternehmen_id, nummer),
  unique (unternehmen_id, id),
  foreign key (mandant_id, unternehmen_id) references rebell.unternehmen (mandant_id, id)
);

-- ---------------------------------------------------------------------------
-- Geschäftspartner: globaler Teil, Rolle pro Unternehmen, Bankverbindungen
-- ---------------------------------------------------------------------------
create table rebell.geschaeftspartner (
  id uuid primary key default gen_random_uuid(),
  mandant_id uuid not null references rebell.mandant (id),
  -- null: zentral geführt (für alle Unternehmen des Mandanten); sonst dezentral, gehört diesem Unternehmen
  unternehmen_id uuid,
  name text not null check (length(trim(name)) between 1 and 200),
  zusatz text,
  strasse text,
  plz text,
  ort text,
  land char(2) not null default 'CH' check (land ~ '^[A-Z]{2}$'),
  uid text check (rebell.uid_gueltig(uid)),
  mwst_nummer text,
  sprache char(2) not null default 'de' check (sprache in ('de', 'fr', 'it', 'en')),
  erstellt_am timestamptz not null default now(),
  unique (mandant_id, id),
  foreign key (mandant_id, unternehmen_id) references rebell.unternehmen (mandant_id, id)
);
create index geschaeftspartner_name on rebell.geschaeftspartner (mandant_id, lower(name));

create table rebell.geschaeftspartner_rolle (
  id uuid primary key default gen_random_uuid(),
  mandant_id uuid not null,
  unternehmen_id uuid not null,
  partner_id uuid not null,
  kunde boolean not null default false,
  lieferant boolean not null default false,
  aktiv boolean not null default true,
  erstellt_am timestamptz not null default now(),
  check (kunde or lieferant),
  unique (unternehmen_id, partner_id),
  constraint geschaeftspartner_rolle_partner foreign key (mandant_id, partner_id) references rebell.geschaeftspartner (mandant_id, id),
  constraint geschaeftspartner_rolle_unternehmen foreign key (mandant_id, unternehmen_id) references rebell.unternehmen (mandant_id, id)
);

-- Dezentral geführte Partner haben ihre Rolle nur im eigenen Unternehmen
create function rebell.partner_rolle_regeln() returns trigger
language plpgsql security definer set search_path = rebell, pg_temp as $$
declare
  eigen uuid;
begin
  select unternehmen_id into eigen from rebell.geschaeftspartner where id = new.partner_id;
  if eigen is not null and eigen <> new.unternehmen_id then
    perform rebell.fehler('bezug_fremd', 'Partner gehört einem anderen Unternehmen');
  end if;
  if tg_op = 'UPDATE' and (new.partner_id <> old.partner_id or new.unternehmen_id <> old.unternehmen_id) then
    perform rebell.fehler('stammdaten_unveraenderbar', 'Zuordnung');
  end if;
  return new;
end $$;
create trigger partner_rolle_regeln before insert or update on rebell.geschaeftspartner_rolle
  for each row execute function rebell.partner_rolle_regeln();

-- Zentral oder dezentral wird beim Anlegen festgelegt und danach nicht mehr umgehängt
create function rebell.partner_regeln() returns trigger
language plpgsql as $$
begin
  if new.unternehmen_id is distinct from old.unternehmen_id or new.mandant_id <> old.mandant_id then
    perform rebell.fehler('stammdaten_unveraenderbar', 'Zuordnung');
  end if;
  return new;
end $$;
create trigger partner_regeln before update on rebell.geschaeftspartner
  for each row execute function rebell.partner_regeln();

-- Bankverbindung: nie überschrieben; eine neue IBAN ist ein neuer Eintrag mit «gültig ab».
-- Stufe C (Datenmodell): nur ein Mensch über API oder Oberfläche, nie ein Agent, ein API-Schlüssel oder MCP.
create table rebell.bankverbindung (
  id uuid primary key default gen_random_uuid(),
  mandant_id uuid not null,
  unternehmen_id uuid,
  partner_id uuid not null,
  iban text not null check (rebell.iban_gueltig(iban)),
  gueltig_ab date not null default current_date,
  erstellt_am timestamptz not null default now(),
  constraint bankverbindung_partner foreign key (mandant_id, partner_id) references rebell.geschaeftspartner (mandant_id, id)
);
create index bankverbindung_partner_idx on rebell.bankverbindung (partner_id, gueltig_ab desc);

create function rebell.bankverbindung_regeln() returns trigger
language plpgsql security definer set search_path = rebell, pg_temp as $$
begin
  if coalesce(current_setting('rebell.absender_typ', true), '') <> 'benutzer'
     or coalesce(current_setting('rebell.weg', true), '') not in ('api', 'oberflaeche') then
    perform rebell.fehler('nur_mensch', 'IBAN');
  end if;
  -- gleiche Zuordnung wie der Partner (für die Rechte)
  select unternehmen_id into new.unternehmen_id from rebell.geschaeftspartner where id = new.partner_id;
  return new;
end $$;
create trigger bankverbindung_regeln before insert on rebell.bankverbindung
  for each row execute function rebell.bankverbindung_regeln();
create trigger bankverbindung_unveraenderbar before update or delete on rebell.bankverbindung
  for each row execute function rebell.unveraenderbar('stammdaten_unveraenderbar');

-- ---------------------------------------------------------------------------
-- Buchungszeile: Kostenstelle und Geschäftspartner
-- ---------------------------------------------------------------------------
alter table rebell.buchungszeile
  add column kostenstelle_id uuid,
  add column geschaeftspartner_id uuid,
  add constraint buchungszeile_kostenstelle_fremd foreign key (unternehmen_id, kostenstelle_id) references rebell.kostenstelle (unternehmen_id, id),
  add constraint buchungszeile_partner_fremd foreign key (unternehmen_id, geschaeftspartner_id) references rebell.geschaeftspartner_rolle (unternehmen_id, partner_id);
create index buchungszeile_kostenstelle on rebell.buchungszeile (kostenstelle_id) where kostenstelle_id is not null;
create index buchungszeile_partner on rebell.buchungszeile (geschaeftspartner_id) where geschaeftspartner_id is not null;

-- Pflicht-Kostenstelle (F7 AK2): beim Buchen von der Datenbank erzwungen; Kostenstelle muss aktiv sein.
-- Ein Storno übernimmt die Kostenstelle der Originalzeile und darf auch eine inzwischen inaktive verwenden.
create function rebell.buchung_kostenstelle() returns trigger
language plpgsql security definer set search_path = rebell, pg_temp as $$
declare
  konto text;
begin
  if tg_op = 'UPDATE' and old.status = 'entwurf' and new.status = 'gebucht' then
    select k.nummer into konto
      from rebell.buchungszeile z join rebell.konto k on k.id = z.konto_id
      where z.buchung_id = new.id and k.kostenstelle_pflicht and z.kostenstelle_id is null
      order by z.zeile limit 1;
    if konto is not null then
      perform rebell.fehler('kostenstelle_fehlt', 'Konto ' || konto);
    end if;
    if new.storno_von is null then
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
create trigger buchung_regeln_kostenstelle before update on rebell.buchung
  for each row execute function rebell.buchung_kostenstelle();

-- ---------------------------------------------------------------------------
-- Protokoll (F4) und Rechte (F1)
-- ---------------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array['kostenstelle', 'geschaeftspartner', 'geschaeftspartner_rolle', 'bankverbindung'] loop
    execute format('create trigger %I after insert or update or delete on rebell.%I
                    for each row execute function rebell.protokollieren()', t || '_protokoll', t);
    execute format('alter table rebell.%I enable row level security', t);
    execute format('alter table rebell.%I force row level security', t);
  end loop;
end $$;

-- Schreibrecht für irgendein Unternehmen des Mandanten (für zentral geführte Partner)
create function rebell.darf_irgendwo_schreiben() returns boolean
language sql stable as $$
  select cardinality(coalesce(nullif(current_setting('rebell.schreiben', true), '')::uuid[], '{}')) > 0
$$;

-- Kostenstelle und Rolle: wie die übrigen Buchhaltungsdaten
do $$
declare
  t text;
begin
  foreach t in array array['kostenstelle', 'geschaeftspartner_rolle'] loop
    execute format('create policy %I on rebell.%I for select
                    using (mandant_id = rebell.aktueller_mandant() and rebell.darf_lesen(unternehmen_id))', t || '_lesen', t);
    execute format('create policy %I on rebell.%I for insert
                    with check (mandant_id = rebell.aktueller_mandant() and rebell.darf_schreiben(unternehmen_id))', t || '_anlegen', t);
    execute format('create policy %I on rebell.%I for update
                    using (mandant_id = rebell.aktueller_mandant() and rebell.darf_schreiben(unternehmen_id))
                    with check (mandant_id = rebell.aktueller_mandant() and rebell.darf_schreiben(unternehmen_id))', t || '_aendern', t);
  end loop;
end $$;

-- Partner und Bankverbindung: zentral geführte sieht der ganze Mandant, dezentrale nur mit Recht auf das Unternehmen
do $$
declare
  t text;
begin
  foreach t in array array['geschaeftspartner', 'bankverbindung'] loop
    execute format('create policy %I on rebell.%I for select
                    using (mandant_id = rebell.aktueller_mandant() and (unternehmen_id is null or rebell.darf_lesen(unternehmen_id)))', t || '_lesen', t);
    execute format('create policy %I on rebell.%I for insert
                    with check (mandant_id = rebell.aktueller_mandant()
                                and (case when unternehmen_id is null then rebell.darf_irgendwo_schreiben() else rebell.darf_schreiben(unternehmen_id) end))', t || '_anlegen', t);
  end loop;
end $$;
create policy geschaeftspartner_aendern on rebell.geschaeftspartner for update
  using (mandant_id = rebell.aktueller_mandant()
         and (case when unternehmen_id is null then rebell.darf_irgendwo_schreiben() else rebell.darf_schreiben(unternehmen_id) end))
  with check (mandant_id = rebell.aktueller_mandant()
         and (case when unternehmen_id is null then rebell.darf_irgendwo_schreiben() else rebell.darf_schreiben(unternehmen_id) end));

grant select, insert, update on rebell.kostenstelle, rebell.geschaeftspartner, rebell.geschaeftspartner_rolle to rebell_app;
grant select, insert on rebell.bankverbindung to rebell_app;
