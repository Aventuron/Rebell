-- Rebell, Migration 0001: Fundament (Sprint 1, Intents F1 bis F4)
--
-- Regeln, die die Datenbank selbst durchsetzt (feinkonzept/04-Datenmodell.md):
--   * Row-Level Security: jede Zeile gehört einem Mandanten; zusätzlich Lesen und Schreiben pro Unternehmen.
--   * Soll gleich Haben beim Buchen.
--   * Gebuchtes ist unveränderbar; Korrektur nur per Storno.
--   * Belegnummern lückenlos pro Unternehmen, vergeben beim Buchen.
--   * Jede schreibende Handlung steht mit Absender im Änderungsprotokoll; das Protokoll ist unveränderbar.
--
-- Rollen: rebell_app (ohne Anmeldung) trägt die Rechte der Anwendung; die Anmelde-Rolle der API
-- (rebell_api) ist Mitglied davon. Die Eigentümer-Rolle führt nur Migrationen aus.

create extension if not exists pgcrypto;

create schema rebell;

do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'rebell_app') then
    create role rebell_app nologin nobypassrls;
  end if;
end $$;

grant usage on schema rebell to rebell_app;

-- ---------------------------------------------------------------------------
-- Fehler: fachlicher Code als Meldung, Einzelheiten als DETAIL
-- ---------------------------------------------------------------------------
create function rebell.fehler(code text, detail text default null) returns void
language plpgsql as $$
begin
  raise exception using errcode = 'P0001', message = code, detail = coalesce(detail, ''), hint = 'rebell';
end $$;

-- ---------------------------------------------------------------------------
-- Kontext der Sitzung (pro Transaktion gesetzt, siehe kontext_* unten)
-- ---------------------------------------------------------------------------
create function rebell.aktueller_mandant() returns uuid
language sql stable as $$ select nullif(current_setting('rebell.mandant_id', true), '')::uuid $$;

create function rebell.darf_lesen(unternehmen uuid) returns boolean
language sql stable as $$
  select unternehmen = any (coalesce(nullif(current_setting('rebell.lesen', true), '')::uuid[], '{}'))
$$;

create function rebell.darf_schreiben(unternehmen uuid) returns boolean
language sql stable as $$
  select unternehmen = any (coalesce(nullif(current_setting('rebell.schreiben', true), '')::uuid[], '{}'))
$$;

create function rebell.ist_mandant_inhaber() returns boolean
language sql stable as $$ select coalesce(current_setting('rebell.mandant_inhaber', true), '') = 'true' $$;

-- ---------------------------------------------------------------------------
-- Mandant und Zugang (F1)
-- ---------------------------------------------------------------------------
create table rebell.mandant (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) > 0),
  status text not null default 'test' check (status in ('test', 'aktiv', 'gesperrt', 'gekuendigt')),
  partner_fuehrung text not null default 'dezentral' check (partner_fuehrung in ('zentral', 'dezentral')),
  erstellt_am timestamptz not null default now()
);

create table rebell.unternehmen (
  id uuid primary key default gen_random_uuid(),
  mandant_id uuid not null references rebell.mandant (id),
  name text not null check (length(trim(name)) > 0),
  rechtsform text not null check (rechtsform in ('einzelfirma', 'gmbh', 'ag')),
  uid text check (uid ~ '^CHE-\d{3}\.\d{3}\.\d{3}$'),
  mwst_nummer text,
  waehrung char(3) not null default 'CHF',
  gj_beginn_monat smallint not null default 1 check (gj_beginn_monat between 1 and 12),
  mwst_methode text not null default 'keine' check (mwst_methode in ('keine', 'effektiv', 'saldo')),
  mwst_abrechnungsart text not null default 'vereinbart' check (mwst_abrechnungsart in ('vereinbart', 'vereinnahmt')),
  mwst_periodizitaet text not null default 'quartal' check (mwst_periodizitaet in ('quartal', 'semester', 'jahr')),
  erstellt_am timestamptz not null default now(),
  unique (mandant_id, id)
);

create table rebell.benutzer (
  id uuid primary key default gen_random_uuid(),
  mandant_id uuid not null references rebell.mandant (id),
  name text not null,
  email text not null,
  typ text not null default 'mitarbeiter' check (typ in ('mitarbeiter', 'treuhaender', 'revisor')),
  zwei_faktor boolean not null default false,
  auth_id text unique,
  aktiv boolean not null default true,
  erstellt_am timestamptz not null default now(),
  unique (mandant_id, id)
);
create unique index benutzer_email_eindeutig on rebell.benutzer (lower(email));

create table rebell.berechtigung (
  mandant_id uuid not null,
  benutzer_id uuid not null,
  unternehmen_id uuid not null,
  rolle text not null check (rolle in ('inhaber', 'buchhalter', 'lesend')),
  erstellt_am timestamptz not null default now(),
  primary key (benutzer_id, unternehmen_id),
  foreign key (mandant_id, benutzer_id) references rebell.benutzer (mandant_id, id),
  foreign key (mandant_id, unternehmen_id) references rebell.unternehmen (mandant_id, id)
);

create table rebell.api_schluessel (
  id uuid primary key default gen_random_uuid(),
  mandant_id uuid not null references rebell.mandant (id),
  bezeichnung text not null,
  praefix text not null,
  hash text not null unique,
  direkt_buchen boolean not null default false,
  agent_name text,
  erstellt_von uuid,
  erstellt_am timestamptz not null default now(),
  widerrufen_am timestamptz,
  unique (mandant_id, id)
);

create table rebell.api_schluessel_berechtigung (
  mandant_id uuid not null,
  api_schluessel_id uuid not null,
  unternehmen_id uuid not null,
  rolle text not null check (rolle in ('buchhalter', 'lesend')),
  primary key (api_schluessel_id, unternehmen_id),
  foreign key (mandant_id, api_schluessel_id) references rebell.api_schluessel (mandant_id, id),
  foreign key (mandant_id, unternehmen_id) references rebell.unternehmen (mandant_id, id)
);

-- ---------------------------------------------------------------------------
-- Stammdaten (F2)
-- ---------------------------------------------------------------------------

-- MWST-Sätze der ESTV: für alle gleich, ohne Mandant; nie überschrieben, nur ergänzt.
create table rebell.mwst_satz (
  satzart text not null check (satzart in ('normal', 'reduziert', 'beherbergung')),
  gueltig_ab date not null,
  prozent numeric(5, 2) not null check (prozent >= 0),
  quelle text not null,
  primary key (satzart, gueltig_ab)
);

create function rebell.mwst_satz_am(art text, datum date) returns numeric
language sql stable as $$
  select prozent from rebell.mwst_satz where satzart = art and gueltig_ab <= datum order by gueltig_ab desc limit 1
$$;

create table rebell.konto (
  id uuid primary key default gen_random_uuid(),
  mandant_id uuid not null,
  unternehmen_id uuid not null,
  nummer text not null check (nummer ~ '^\d{3,6}$'),
  bezeichnung jsonb not null check (bezeichnung ? 'de'),
  art text not null check (art in ('aktiv', 'passiv', 'aufwand', 'ertrag')),
  gruppe text,
  waehrung char(3) not null default 'CHF',
  mwst_code_id uuid,
  sammelkonto text check (sammelkonto in ('debitoren', 'kreditoren')),
  kostenstelle_pflicht boolean not null default false,
  gesperrt boolean not null default false,
  erstellt_am timestamptz not null default now(),
  unique (unternehmen_id, nummer),
  unique (unternehmen_id, id),
  foreign key (mandant_id, unternehmen_id) references rebell.unternehmen (mandant_id, id)
);

create table rebell.mwst_code (
  id uuid primary key default gen_random_uuid(),
  mandant_id uuid not null,
  unternehmen_id uuid not null,
  kuerzel text not null,
  bezeichnung jsonb not null check (bezeichnung ? 'de'),
  art text not null check (art in ('umsatzsteuer', 'vorsteuer_material_dl', 'vorsteuer_investitionen', 'bezugsteuer',
                                    'privatanteil', 'eigenverbrauch', 'steuerbefreit', 'ausgenommen', 'saldosteuer')),
  satzart text check (satzart in ('normal', 'reduziert', 'beherbergung')),
  -- Saldosteuersatz: Satz kommt aus den Saldosteuersätzen des Unternehmens (ab Sprint 6), hier Nummer 1 oder 2
  saldo_satz_nr smallint check (saldo_satz_nr in (1, 2)),
  ziffer text,
  konto_id uuid,
  inklusive boolean not null default true,
  gesperrt boolean not null default false,
  unique (unternehmen_id, kuerzel),
  unique (unternehmen_id, id),
  foreign key (mandant_id, unternehmen_id) references rebell.unternehmen (mandant_id, id),
  foreign key (unternehmen_id, konto_id) references rebell.konto (unternehmen_id, id)
);

alter table rebell.konto
  add foreign key (unternehmen_id, mwst_code_id) references rebell.mwst_code (unternehmen_id, id) deferrable initially deferred;

-- ---------------------------------------------------------------------------
-- Perioden
-- ---------------------------------------------------------------------------
create table rebell.geschaeftsjahr (
  id uuid primary key default gen_random_uuid(),
  mandant_id uuid not null,
  unternehmen_id uuid not null,
  beginn date not null,
  ende date not null check (ende > beginn),
  status text not null default 'offen' check (status in ('offen', 'abgeschlossen')),
  unique (unternehmen_id, beginn),
  unique (unternehmen_id, id),
  foreign key (mandant_id, unternehmen_id) references rebell.unternehmen (mandant_id, id)
);

create table rebell.periode (
  id uuid primary key default gen_random_uuid(),
  mandant_id uuid not null,
  unternehmen_id uuid not null,
  geschaeftsjahr_id uuid not null,
  beginn date not null,
  ende date not null check (ende >= beginn),
  status text not null default 'offen' check (status in ('offen', 'abgeschlossen')),
  abgeschlossen_am timestamptz,
  unique (unternehmen_id, beginn),
  foreign key (mandant_id, unternehmen_id) references rebell.unternehmen (mandant_id, id),
  foreign key (unternehmen_id, geschaeftsjahr_id) references rebell.geschaeftsjahr (unternehmen_id, id)
);

-- ---------------------------------------------------------------------------
-- Journal (F3)
-- ---------------------------------------------------------------------------
create table rebell.belegnummer_zaehler (
  mandant_id uuid not null,
  unternehmen_id uuid primary key,
  letzte bigint not null default 0,
  foreign key (mandant_id, unternehmen_id) references rebell.unternehmen (mandant_id, id)
);

create table rebell.buchung (
  id uuid primary key default gen_random_uuid(),
  mandant_id uuid not null,
  unternehmen_id uuid not null,
  datum date not null,
  belegnummer bigint,
  text text not null default '',
  status text not null default 'entwurf' check (status in ('entwurf', 'gebucht', 'storniert')),
  storno_von uuid unique references rebell.buchung (id),
  storniert_durch uuid references rebell.buchung (id),
  idempotenz_schluessel text,
  idempotenz_pruefwert text,
  quelle text not null default 'api' check (quelle in ('oberflaeche', 'api', 'mcp', 'agent', 'import')),
  erfasst_von text not null,
  erfasst_am timestamptz not null default now(),
  gebucht_von text,
  gebucht_am timestamptz,
  unique (unternehmen_id, belegnummer),
  unique (unternehmen_id, idempotenz_schluessel),
  unique (unternehmen_id, id),
  foreign key (mandant_id, unternehmen_id) references rebell.unternehmen (mandant_id, id),
  check ((status = 'entwurf') = (belegnummer is null))
);

create table rebell.buchungszeile (
  id uuid primary key default gen_random_uuid(),
  mandant_id uuid not null,
  unternehmen_id uuid not null,
  buchung_id uuid not null,
  zeile smallint not null check (zeile > 0),
  konto_id uuid not null,
  seite char(1) not null check (seite in ('S', 'H')),
  betrag numeric(19, 2) not null check (betrag > 0),
  mwst_code_id uuid,
  mwst_betrag numeric(19, 2),
  mwst_bezug_zeile smallint,
  text text,
  unique (buchung_id, zeile),
  foreign key (unternehmen_id, buchung_id) references rebell.buchung (unternehmen_id, id) on delete cascade,
  -- Konto mit Bewegungen ist nicht löschbar (on delete restrict ist der Standard)
  foreign key (unternehmen_id, konto_id) references rebell.konto (unternehmen_id, id),
  foreign key (unternehmen_id, mwst_code_id) references rebell.mwst_code (unternehmen_id, id)
);
create index buchungszeile_konto on rebell.buchungszeile (konto_id);

-- ---------------------------------------------------------------------------
-- Änderungsprotokoll (F4)
-- ---------------------------------------------------------------------------
create table rebell.aenderung (
  id bigint generated always as identity primary key,
  mandant_id uuid,
  unternehmen_id uuid,
  tabelle text not null,
  datensatz_id text not null,
  bezug_id uuid,
  aktion text not null check (aktion in ('anlegen', 'aendern', 'loeschen')),
  vorher jsonb,
  nachher jsonb,
  absender_typ text not null check (absender_typ in ('benutzer', 'agent', 'api_schluessel', 'system')),
  absender_id text not null,
  absender_name text,
  weg text not null check (weg in ('oberflaeche', 'api', 'mcp', 'agent', 'import', 'system')),
  zeitpunkt timestamptz not null default clock_timestamp()
);
create index aenderung_bezug on rebell.aenderung (bezug_id);
create index aenderung_datensatz on rebell.aenderung (tabelle, datensatz_id);

create function rebell.protokollieren() returns trigger
language plpgsql security definer set search_path = rebell, pg_temp as $$
declare
  alt jsonb := case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end;
  neu jsonb := case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end;
  zeile jsonb := coalesce(neu, alt);
  typ text := nullif(current_setting('rebell.absender_typ', true), '');
begin
  if typ is null then
    perform rebell.fehler('absender_fehlt', tg_table_name);
  end if;
  -- Geheimnisse nie ins Protokoll
  alt := alt - 'hash';
  neu := neu - 'hash';
  insert into rebell.aenderung (mandant_id, unternehmen_id, tabelle, datensatz_id, bezug_id, aktion, vorher, nachher,
                                absender_typ, absender_id, absender_name, weg)
  values (
    coalesce((zeile ->> 'mandant_id')::uuid, case when tg_table_name = 'mandant' then (zeile ->> 'id')::uuid end),
    coalesce((zeile ->> 'unternehmen_id')::uuid, case when tg_table_name = 'unternehmen' then (zeile ->> 'id')::uuid end),
    tg_table_name,
    coalesce(zeile ->> 'id', zeile ->> 'benutzer_id' || '/' || (zeile ->> 'unternehmen_id'),
             zeile ->> 'api_schluessel_id' || '/' || (zeile ->> 'unternehmen_id'), zeile ->> 'unternehmen_id'),
    coalesce((zeile ->> 'buchung_id')::uuid, case when tg_table_name = 'buchung' then (zeile ->> 'id')::uuid end),
    case tg_op when 'INSERT' then 'anlegen' when 'UPDATE' then 'aendern' else 'loeschen' end,
    alt, neu, typ,
    coalesce(nullif(current_setting('rebell.absender_id', true), ''), '?'),
    nullif(current_setting('rebell.absender_name', true), ''),
    coalesce(nullif(current_setting('rebell.weg', true), ''), 'system')
  );
  return null;
end $$;

create function rebell.unveraenderbar() returns trigger
language plpgsql as $$
begin
  perform rebell.fehler(tg_argv[0], tg_table_name);
  return null;
end $$;

create trigger aenderung_unveraenderbar before update or delete on rebell.aenderung
  for each row execute function rebell.unveraenderbar('protokoll_unveraenderbar');
create trigger aenderung_nicht_leeren before truncate on rebell.aenderung
  for each statement execute function rebell.unveraenderbar('protokoll_unveraenderbar');

create trigger mwst_satz_unveraenderbar before update or delete on rebell.mwst_satz
  for each row execute function rebell.unveraenderbar('stammdaten_unveraenderbar');

-- ---------------------------------------------------------------------------
-- Regeln für Buchungen (F3)
-- ---------------------------------------------------------------------------
create function rebell.periode_pruefen(unternehmen uuid, datum date) returns void
language plpgsql as $$
declare
  p record;
begin
  select pe.status as pstatus, gj.status as gstatus into p
  from rebell.periode pe join rebell.geschaeftsjahr gj on gj.id = pe.geschaeftsjahr_id
  where pe.unternehmen_id = unternehmen and datum between pe.beginn and pe.ende;
  if not found then
    perform rebell.fehler('keine_periode', datum::text);
  end if;
  if p.pstatus <> 'offen' or p.gstatus <> 'offen' then
    perform rebell.fehler('periode_abgeschlossen', datum::text);
  end if;
end $$;

create function rebell.buchung_regeln() returns trigger
language plpgsql security definer set search_path = rebell, pg_temp as $$
declare
  soll numeric;
  haben numeric;
  anzahl int;
  nummer bigint;
begin
  if tg_op = 'INSERT' then
    if new.status <> 'entwurf' or new.belegnummer is not null or new.storniert_durch is not null then
      perform rebell.fehler('buchung_unveraenderbar', 'neue Buchungen beginnen als Entwurf');
    end if;
    return new;
  end if;

  if tg_op = 'DELETE' then
    if old.status <> 'entwurf' then
      perform rebell.fehler('buchung_unveraenderbar', old.id::text);
    end if;
    return old;
  end if;

  -- UPDATE
  if new.id <> old.id or new.mandant_id <> old.mandant_id or new.unternehmen_id <> old.unternehmen_id then
    perform rebell.fehler('buchung_unveraenderbar', 'Zuordnung');
  end if;

  if old.status = 'entwurf' and new.status = 'entwurf' then
    if new.belegnummer is not null then
      perform rebell.fehler('buchung_unveraenderbar', 'Belegnummer erst beim Buchen');
    end if;
    return new;
  end if;

  if old.status = 'entwurf' and new.status = 'gebucht' then
    perform rebell.periode_pruefen(new.unternehmen_id, new.datum);
    select count(*), coalesce(sum(betrag) filter (where seite = 'S'), 0), coalesce(sum(betrag) filter (where seite = 'H'), 0)
      into anzahl, soll, haben
      from rebell.buchungszeile where buchung_id = new.id;
    if anzahl < 2 then
      perform rebell.fehler('zu_wenig_zeilen', anzahl::text);
    end if;
    if soll <> haben then
      perform rebell.fehler('soll_ungleich_haben', format('Soll %s, Haben %s', soll, haben));
    end if;
    if exists (select 1 from rebell.buchungszeile z join rebell.konto k on k.id = z.konto_id
               where z.buchung_id = new.id and k.gesperrt) then
      perform rebell.fehler('konto_gesperrt');
    end if;
    -- Lückenlose Nummer: Zähler pro Unternehmen; die Zeilensperre reiht gleichzeitige Buchungen hintereinander,
    -- ein Abbruch setzt den Zähler mit zurück.
    insert into rebell.belegnummer_zaehler (mandant_id, unternehmen_id) values (new.mandant_id, new.unternehmen_id)
      on conflict (unternehmen_id) do nothing;
    update rebell.belegnummer_zaehler set letzte = letzte + 1 where unternehmen_id = new.unternehmen_id
      returning letzte into nummer;
    new.belegnummer := nummer;
    new.gebucht_am := now();
    new.gebucht_von := coalesce(new.gebucht_von, nullif(current_setting('rebell.absender_id', true), ''), '?');
    return new;
  end if;

  if old.status = 'gebucht' and new.status = 'storniert' and old.storniert_durch is null
     and new.storniert_durch is not null and old.storno_von is null
     and (to_jsonb(new) - 'status' - 'storniert_durch') = (to_jsonb(old) - 'status' - 'storniert_durch') then
    return new;
  end if;

  perform rebell.fehler('buchung_unveraenderbar', old.id::text);
  return null;
end $$;

create trigger buchung_regeln before insert or update or delete on rebell.buchung
  for each row execute function rebell.buchung_regeln();

create function rebell.buchungszeile_regeln() returns trigger
language plpgsql security definer set search_path = rebell, pg_temp as $$
declare
  st text;
begin
  -- Löschen über die Buchung (Entwurf) ist erlaubt; sonst nur Zeilen von Entwürfen
  select status into st from rebell.buchung
    where id = case when tg_op = 'DELETE' then old.buchung_id else new.buchung_id end;
  if st is null and tg_op = 'DELETE' then
    return old;
  end if;
  if st <> 'entwurf' then
    perform rebell.fehler('buchung_unveraenderbar', 'Zeilen gebuchter Buchungen');
  end if;
  if tg_op = 'UPDATE' and new.buchung_id <> old.buchung_id then
    perform rebell.fehler('buchung_unveraenderbar', 'Zeile umhängen');
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;

create trigger buchungszeile_regeln before insert or update or delete on rebell.buchungszeile
  for each row execute function rebell.buchungszeile_regeln();

-- Periode: abgeschlossen bleibt abgeschlossen (Wiedereröffnen erst mit eigenem Intent)
create function rebell.periode_regeln() returns trigger
language plpgsql as $$
begin
  if old.status = 'abgeschlossen' then
    perform rebell.fehler('periode_abgeschlossen', old.beginn::text);
  end if;
  if new.beginn <> old.beginn or new.ende <> old.ende or new.unternehmen_id <> old.unternehmen_id then
    perform rebell.fehler('stammdaten_unveraenderbar', 'Periodengrenzen');
  end if;
  if new.status = 'abgeschlossen' then
    new.abgeschlossen_am := now();
  end if;
  return new;
end $$;

create trigger periode_regeln before update on rebell.periode
  for each row execute function rebell.periode_regeln();
create trigger periode_nicht_loeschen before delete on rebell.periode
  for each row execute function rebell.unveraenderbar('stammdaten_unveraenderbar');

-- Konto: Nummer nicht änderbar, sobald Bewegungen bestehen
create function rebell.konto_regeln() returns trigger
language plpgsql security definer set search_path = rebell, pg_temp as $$
begin
  if new.nummer <> old.nummer and exists (select 1 from rebell.buchungszeile where konto_id = old.id) then
    perform rebell.fehler('konto_hat_bewegungen', old.nummer);
  end if;
  return new;
end $$;

create trigger konto_regeln before update on rebell.konto
  for each row execute function rebell.konto_regeln();

-- ---------------------------------------------------------------------------
-- Protokoll-Auslöser für alle schreibbaren Tabellen
-- ---------------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array['mandant', 'unternehmen', 'benutzer', 'berechtigung', 'api_schluessel',
                           'api_schluessel_berechtigung', 'konto', 'mwst_code', 'geschaeftsjahr', 'periode',
                           'buchung', 'buchungszeile'] loop
    execute format('create trigger %I after insert or update or delete on rebell.%I
                    for each row execute function rebell.protokollieren()', t || '_protokoll', t);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- Row-Level Security
-- ---------------------------------------------------------------------------
alter table rebell.mandant enable row level security;
alter table rebell.mandant force row level security;
create policy mandant_lesen on rebell.mandant for select using (id = rebell.aktueller_mandant());
create policy mandant_aendern on rebell.mandant for update
  using (id = rebell.aktueller_mandant() and rebell.ist_mandant_inhaber());

alter table rebell.unternehmen enable row level security;
alter table rebell.unternehmen force row level security;
create policy unternehmen_lesen on rebell.unternehmen for select
  using (mandant_id = rebell.aktueller_mandant() and (rebell.darf_lesen(id) or rebell.ist_mandant_inhaber()));
create policy unternehmen_anlegen on rebell.unternehmen for insert
  with check (mandant_id = rebell.aktueller_mandant() and rebell.ist_mandant_inhaber());
create policy unternehmen_aendern on rebell.unternehmen for update
  using (mandant_id = rebell.aktueller_mandant() and rebell.darf_schreiben(id));

-- Benutzer, Berechtigungen, API-Schlüssel: lesen im eigenen Mandanten, verwalten nur als Inhaber
do $$
declare
  t text;
begin
  foreach t in array array['benutzer', 'berechtigung', 'api_schluessel', 'api_schluessel_berechtigung'] loop
    execute format('alter table rebell.%I enable row level security', t);
    execute format('alter table rebell.%I force row level security', t);
    execute format('create policy %I on rebell.%I for select using (mandant_id = rebell.aktueller_mandant())', t || '_lesen', t);
    execute format('create policy %I on rebell.%I for all using (mandant_id = rebell.aktueller_mandant() and rebell.ist_mandant_inhaber())
                    with check (mandant_id = rebell.aktueller_mandant() and rebell.ist_mandant_inhaber())', t || '_verwalten', t);
  end loop;
end $$;

-- Buchhaltungsdaten: Mandant plus Recht pro Unternehmen (lesen bzw. schreiben)
do $$
declare
  t text;
begin
  foreach t in array array['konto', 'mwst_code', 'geschaeftsjahr', 'periode', 'belegnummer_zaehler', 'buchung', 'buchungszeile'] loop
    execute format('alter table rebell.%I enable row level security', t);
    execute format('alter table rebell.%I force row level security', t);
    execute format('create policy %I on rebell.%I for select
                    using (mandant_id = rebell.aktueller_mandant() and rebell.darf_lesen(unternehmen_id))', t || '_lesen', t);
    execute format('create policy %I on rebell.%I for insert
                    with check (mandant_id = rebell.aktueller_mandant() and rebell.darf_schreiben(unternehmen_id))', t || '_anlegen', t);
    execute format('create policy %I on rebell.%I for update
                    using (mandant_id = rebell.aktueller_mandant() and rebell.darf_schreiben(unternehmen_id))
                    with check (mandant_id = rebell.aktueller_mandant() and rebell.darf_schreiben(unternehmen_id))', t || '_aendern', t);
    execute format('create policy %I on rebell.%I for delete
                    using (mandant_id = rebell.aktueller_mandant() and rebell.darf_schreiben(unternehmen_id))', t || '_loeschen', t);
  end loop;
end $$;

alter table rebell.aenderung enable row level security;
alter table rebell.aenderung force row level security;
create policy aenderung_lesen on rebell.aenderung for select
  using (mandant_id = rebell.aktueller_mandant() and (unternehmen_id is null or rebell.darf_lesen(unternehmen_id)));

-- ---------------------------------------------------------------------------
-- Rechte der Anwendung
-- ---------------------------------------------------------------------------
grant select on rebell.mwst_satz to rebell_app;
grant select on rebell.mandant to rebell_app;
grant update (name, partner_fuehrung) on rebell.mandant to rebell_app;
grant select, insert, update on rebell.unternehmen to rebell_app;
grant select, insert, update, delete on rebell.benutzer, rebell.berechtigung, rebell.api_schluessel,
  rebell.api_schluessel_berechtigung to rebell_app;
grant select, insert, update on rebell.konto, rebell.mwst_code, rebell.geschaeftsjahr, rebell.periode to rebell_app;
grant delete on rebell.konto, rebell.mwst_code to rebell_app;
grant select, insert, update, delete on rebell.buchung, rebell.buchungszeile to rebell_app;
grant select on rebell.belegnummer_zaehler to rebell_app;
grant select on rebell.aenderung to rebell_app;
grant execute on all functions in schema rebell to rebell_app;

-- ---------------------------------------------------------------------------
-- Kontext setzen: die Anwendung nennt nur den Absender, die Rechte liest die Datenbank selbst
-- ---------------------------------------------------------------------------
create function rebell.kontext_leeren() returns void
language plpgsql as $$
begin
  perform set_config('rebell.mandant_id', '', true);
  perform set_config('rebell.lesen', '', true);
  perform set_config('rebell.schreiben', '', true);
  perform set_config('rebell.mandant_inhaber', '', true);
  perform set_config('rebell.absender_typ', '', true);
  perform set_config('rebell.absender_id', '', true);
  perform set_config('rebell.absender_name', '', true);
  perform set_config('rebell.weg', '', true);
  perform set_config('rebell.direkt_buchen', '', true);
end $$;

create function rebell.kontext_benutzer(p_benutzer uuid, p_weg text) returns table (
  mandant_id uuid, lesen uuid[], schreiben uuid[], inhaber uuid[])
language plpgsql security definer set search_path = rebell, pg_temp as $$
#variable_conflict use_column
declare
  b record;
begin
  perform rebell.kontext_leeren();
  select * into b from rebell.benutzer where id = p_benutzer and aktiv;
  if not found then
    perform rebell.fehler('nicht_angemeldet');
  end if;
  select b.mandant_id,
         coalesce(array_agg(unternehmen_id), '{}'),
         coalesce(array_agg(unternehmen_id) filter (where rolle in ('inhaber', 'buchhalter')), '{}'),
         coalesce(array_agg(unternehmen_id) filter (where rolle = 'inhaber'), '{}')
    into mandant_id, lesen, schreiben, inhaber
    from rebell.berechtigung where benutzer_id = b.id;
  perform set_config('rebell.mandant_id', b.mandant_id::text, true);
  perform set_config('rebell.lesen', lesen::text, true);
  perform set_config('rebell.schreiben', schreiben::text, true);
  perform set_config('rebell.mandant_inhaber', (cardinality(inhaber) > 0)::text, true);
  perform set_config('rebell.absender_typ', 'benutzer', true);
  perform set_config('rebell.absender_id', b.id::text, true);
  perform set_config('rebell.absender_name', b.name, true);
  perform set_config('rebell.weg', p_weg, true);
  -- Menschen buchen direkt; der Schalter gilt für API-Schlüssel und Agenten
  perform set_config('rebell.direkt_buchen', 'true', true);
  return next;
end $$;

create function rebell.kontext_api_schluessel(p_hash text, p_weg text) returns table (
  mandant_id uuid, api_schluessel_id uuid, lesen uuid[], schreiben uuid[], direkt_buchen boolean)
language plpgsql security definer set search_path = rebell, pg_temp as $$
#variable_conflict use_column
declare
  s record;
begin
  perform rebell.kontext_leeren();
  select * into s from rebell.api_schluessel a where a.hash = p_hash and a.widerrufen_am is null;
  if not found then
    perform rebell.fehler('nicht_angemeldet');
  end if;
  select s.mandant_id, s.id,
         coalesce(array_agg(unternehmen_id), '{}'),
         coalesce(array_agg(unternehmen_id) filter (where rolle = 'buchhalter'), '{}'),
         s.direkt_buchen
    into mandant_id, api_schluessel_id, lesen, schreiben, direkt_buchen
    from rebell.api_schluessel_berechtigung where api_schluessel_id = s.id;
  perform set_config('rebell.mandant_id', s.mandant_id::text, true);
  perform set_config('rebell.lesen', lesen::text, true);
  perform set_config('rebell.schreiben', schreiben::text, true);
  perform set_config('rebell.mandant_inhaber', 'false', true);
  perform set_config('rebell.absender_typ', 'api_schluessel', true);
  perform set_config('rebell.absender_id', s.id::text, true);
  perform set_config('rebell.absender_name', coalesce(s.agent_name, s.bezeichnung), true);
  perform set_config('rebell.weg', p_weg, true);
  perform set_config('rebell.direkt_buchen', s.direkt_buchen::text, true);
  return next;
end $$;

-- Mandant eröffnen (Betreiber, später Admin-Panel): Mandant, erstes Unternehmen, Inhaber
create function rebell.mandant_eroeffnen(mandant_name text, unternehmen_name text, rechtsform text,
                                         inhaber_name text, inhaber_email text)
returns table (mandant_id uuid, unternehmen_id uuid, benutzer_id uuid)
language plpgsql security definer set search_path = rebell, pg_temp as $$
#variable_conflict use_variable
begin
  perform rebell.kontext_leeren();
  perform set_config('rebell.absender_typ', 'system', true);
  perform set_config('rebell.absender_id', 'betreiber', true);
  perform set_config('rebell.weg', 'system', true);
  insert into rebell.mandant (name) values (mandant_name) returning id into mandant_id;
  insert into rebell.unternehmen (mandant_id, name, rechtsform) values (mandant_id, unternehmen_name, rechtsform)
    returning id into unternehmen_id;
  insert into rebell.benutzer (mandant_id, name, email) values (mandant_id, inhaber_name, inhaber_email)
    returning id into benutzer_id;
  insert into rebell.berechtigung (mandant_id, benutzer_id, unternehmen_id, rolle)
    values (mandant_id, benutzer_id, unternehmen_id, 'inhaber');
  return next;
end $$;
revoke execute on function rebell.mandant_eroeffnen(text, text, text, text, text) from public, rebell_app;

-- Neues Unternehmen: der anlegende Inhaber erhält sofort die Rolle Inhaber und Schreibrecht
create function rebell.unternehmen_anlegen_berechtigung() returns trigger
language plpgsql security definer set search_path = rebell, pg_temp as $$
begin
  if current_setting('rebell.absender_typ', true) = 'benutzer' then
    insert into rebell.berechtigung (mandant_id, benutzer_id, unternehmen_id, rolle)
      values (new.mandant_id, current_setting('rebell.absender_id')::uuid, new.id, 'inhaber');
    perform set_config('rebell.lesen', (coalesce(nullif(current_setting('rebell.lesen', true), '')::uuid[], '{}') || new.id)::text, true);
    perform set_config('rebell.schreiben', (coalesce(nullif(current_setting('rebell.schreiben', true), '')::uuid[], '{}') || new.id)::text, true);
  end if;
  return null;
end $$;

create trigger unternehmen_anlegen_berechtigung after insert on rebell.unternehmen
  for each row execute function rebell.unternehmen_anlegen_berechtigung();
