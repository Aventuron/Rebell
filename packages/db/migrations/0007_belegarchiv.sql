-- F9 Belegarchiv mit Prüfwert-Kette (Sprint 2)
-- GeBüV (Integrität, Nachvollziehbarkeit), OR Art. 958f (10 Jahre ab Ende des Geschäftsjahres).
--
-- * Beleg: Metadaten unveränderbar; der Inhalt liegt im Objektspeicher mit Objektsperre (Compliance).
-- * Verknüpfung Beleg–Buchung: nur Ereignisse (verknüpfen, lösen), nie überschrieben.
-- * Prüfwert-Kette pro Mandant: jedes Ereignis (Eingang, Zugriff, Verknüpfung, Lösung, Siegel) ist ein Glied;
--   pruefwert = SHA-256(vorher | nr | art | inhalt). Die Glieder entstehen nur in der Datenbank (Trigger und
--   Funktionen), die Anwendung kann sie nicht direkt schreiben.
-- * Siegel: täglich signiert der Server den Kopf der Kette (Ed25519, interner Schlüssel; qualifizierter Zeitstempel später).

create table rebell.archiv_kopf (
  mandant_id uuid primary key references rebell.mandant (id),
  nr bigint not null,
  pruefwert text not null
);

create table rebell.archiv_kette (
  mandant_id uuid not null references rebell.mandant (id),
  nr bigint not null check (nr > 0),
  art text not null check (art in ('beleg', 'zugriff', 'verknuepfen', 'loesen', 'siegel')),
  unternehmen_id uuid,
  beleg_id uuid,
  bezug_id uuid,
  -- JSON genau so, wie es in den Prüfwert eingeht
  inhalt text not null,
  vorher text not null check (vorher ~ '^[0-9a-f]{64}$'),
  pruefwert text not null check (pruefwert ~ '^[0-9a-f]{64}$'),
  zeitpunkt timestamptz not null default clock_timestamp(),
  primary key (mandant_id, nr)
);
create index archiv_kette_beleg on rebell.archiv_kette (beleg_id) where beleg_id is not null;
create index archiv_kette_siegel on rebell.archiv_kette (mandant_id, nr desc) where art = 'siegel';

create function rebell.archiv_pruefwert(vorher text, nr bigint, art text, inhalt text) returns text
language sql immutable as $$
  select encode(sha256(convert_to(vorher || '|' || nr::text || '|' || art || '|' || inhalt, 'UTF8')), 'hex')
$$;

/** Hängt ein Glied an die Kette des Mandanten an (serialisiert über archiv_kopf). Nur für Trigger und Funktionen. */
create function rebell.kette_anhaengen(mandant uuid, art text, unternehmen uuid, beleg uuid, bezug uuid, daten jsonb)
returns bigint
language plpgsql security definer set search_path = rebell, pg_temp as $$
declare
  k record;
  n bigint;
  txt text;
  pw text;
begin
  insert into rebell.archiv_kopf (mandant_id, nr, pruefwert) values (mandant, 0, repeat('0', 64)) on conflict do nothing;
  select nr, pruefwert into k from rebell.archiv_kopf where mandant_id = mandant for update;
  n := k.nr + 1;
  txt := (daten || jsonb_build_object(
    'zeit', to_char(clock_timestamp() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
    'absender', jsonb_build_object(
      'typ', coalesce(nullif(current_setting('rebell.absender_typ', true), ''), 'system'),
      'id', nullif(current_setting('rebell.absender_id', true), ''),
      'name', nullif(current_setting('rebell.absender_name', true), '')),
    'weg', coalesce(nullif(current_setting('rebell.weg', true), ''), 'system')))::text;
  pw := rebell.archiv_pruefwert(k.pruefwert, n, art, txt);
  insert into rebell.archiv_kette (mandant_id, nr, art, unternehmen_id, beleg_id, bezug_id, inhalt, vorher, pruefwert)
  values (mandant, n, art, unternehmen, beleg, bezug, txt, k.pruefwert, pw);
  update rebell.archiv_kopf set nr = n, pruefwert = pw where mandant_id = mandant;
  return n;
end $$;

create trigger archiv_kette_unveraenderbar before update or delete on rebell.archiv_kette
  for each row execute function rebell.unveraenderbar('archiv_unveraenderbar');
create trigger archiv_kette_nicht_leeren before truncate on rebell.archiv_kette
  for each statement execute function rebell.unveraenderbar('archiv_unveraenderbar');

-- ---------------------------------------------------------------------------
-- Beleg
-- ---------------------------------------------------------------------------
create table rebell.beleg (
  id uuid primary key default gen_random_uuid(),
  mandant_id uuid not null,
  unternehmen_id uuid not null,
  dateiname text not null check (length(dateiname) between 1 and 255),
  medientyp text not null check (medientyp in ('application/pdf', 'image/jpeg', 'image/png')),
  groesse bigint not null check (groesse > 0),
  sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  speicher_schluessel text not null unique,
  gesperrt_bis date not null,
  kanal text not null default coalesce(nullif(current_setting('rebell.weg', true), ''), 'system'),
  idempotenz_schluessel text,
  absender_typ text not null default coalesce(nullif(current_setting('rebell.absender_typ', true), ''), 'system'),
  absender_id text not null default coalesce(nullif(current_setting('rebell.absender_id', true), ''), '?'),
  eingegangen_am timestamptz not null default now(),
  constraint beleg_doppelt unique (unternehmen_id, sha256),
  constraint beleg_idempotenz unique (unternehmen_id, idempotenz_schluessel),
  unique (unternehmen_id, id),
  foreign key (mandant_id, unternehmen_id) references rebell.unternehmen (mandant_id, id)
);

create function rebell.beleg_eingang() returns trigger
language plpgsql security definer set search_path = rebell, pg_temp as $$
begin
  if nullif(current_setting('rebell.absender_typ', true), '') is null then
    perform rebell.fehler('absender_fehlt', 'beleg');
  end if;
  perform rebell.kette_anhaengen(new.mandant_id, 'beleg', new.unternehmen_id, new.id, null, jsonb_build_object(
    'beleg', new.id, 'unternehmen', new.unternehmen_id, 'dateiname', new.dateiname, 'medientyp', new.medientyp,
    'groesse', new.groesse, 'sha256', new.sha256, 'speicher', new.speicher_schluessel, 'gesperrtBis', new.gesperrt_bis));
  return null;
end $$;
create trigger beleg_eingang after insert on rebell.beleg for each row execute function rebell.beleg_eingang();
-- Während der Sperrfrist (und danach in der Anwendung ohnehin) weder ändern noch löschen
create trigger beleg_unveraenderbar before update or delete on rebell.beleg
  for each row execute function rebell.unveraenderbar('beleg_gesperrt');
create trigger beleg_nicht_leeren before truncate on rebell.beleg
  for each statement execute function rebell.unveraenderbar('beleg_gesperrt');

-- ---------------------------------------------------------------------------
-- Verknüpfung Beleg–Buchung (Ereignisse)
-- ---------------------------------------------------------------------------
create table rebell.beleg_verknuepfung (
  id uuid primary key default gen_random_uuid(),
  mandant_id uuid not null,
  unternehmen_id uuid not null,
  beleg_id uuid not null,
  buchung_id uuid not null,
  aktion text not null check (aktion in ('verknuepfen', 'loesen')),
  zeitpunkt timestamptz not null default clock_timestamp(),
  constraint beleg_verknuepfung_beleg foreign key (unternehmen_id, beleg_id) references rebell.beleg (unternehmen_id, id),
  constraint beleg_verknuepfung_buchung foreign key (unternehmen_id, buchung_id) references rebell.buchung (unternehmen_id, id),
  foreign key (mandant_id, unternehmen_id) references rebell.unternehmen (mandant_id, id)
);
create index beleg_verknuepfung_beleg on rebell.beleg_verknuepfung (beleg_id, zeitpunkt);
create index beleg_verknuepfung_buchung on rebell.beleg_verknuepfung (buchung_id, zeitpunkt);

-- Aktuell verknüpft: letztes Ereignis pro Paar ist «verknuepfen»
create view rebell.beleg_buchung with (security_invoker = true) as
  select mandant_id, unternehmen_id, beleg_id, buchung_id, zeitpunkt from (
    select distinct on (beleg_id, buchung_id) mandant_id, unternehmen_id, beleg_id, buchung_id, zeitpunkt, aktion
      from rebell.beleg_verknuepfung
     order by beleg_id, buchung_id, zeitpunkt desc, id desc) letzte
   where aktion = 'verknuepfen';

create function rebell.beleg_verknuepfung_regeln() returns trigger
language plpgsql security definer set search_path = rebell, pg_temp as $$
declare
  zuletzt text;
begin
  if nullif(current_setting('rebell.absender_typ', true), '') is null then
    perform rebell.fehler('absender_fehlt', 'beleg_verknuepfung');
  end if;
  perform pg_advisory_xact_lock(hashtextextended(new.beleg_id::text || new.buchung_id::text, 0));
  select aktion into zuletzt from rebell.beleg_verknuepfung
   where beleg_id = new.beleg_id and buchung_id = new.buchung_id order by zeitpunkt desc, id desc limit 1;
  if new.aktion = 'verknuepfen' and zuletzt = 'verknuepfen' then
    perform rebell.fehler('doppelt', 'Beleg ist bereits mit der Buchung verknüpft');
  end if;
  if new.aktion = 'loesen' and coalesce(zuletzt, '') <> 'verknuepfen' then
    perform rebell.fehler('nicht_gefunden', 'Verknüpfung');
  end if;
  new.zeitpunkt := clock_timestamp();
  return new;
end $$;
create trigger beleg_verknuepfung_regeln before insert on rebell.beleg_verknuepfung
  for each row execute function rebell.beleg_verknuepfung_regeln();

create function rebell.beleg_verknuepfung_kette() returns trigger
language plpgsql security definer set search_path = rebell, pg_temp as $$
begin
  perform rebell.kette_anhaengen(new.mandant_id, new.aktion, new.unternehmen_id, new.beleg_id, new.buchung_id,
    jsonb_build_object('verknuepfung', new.id, 'beleg', new.beleg_id, 'buchung', new.buchung_id, 'unternehmen', new.unternehmen_id));
  return null;
end $$;
create trigger beleg_verknuepfung_kette after insert on rebell.beleg_verknuepfung
  for each row execute function rebell.beleg_verknuepfung_kette();
create trigger beleg_verknuepfung_unveraenderbar before update or delete on rebell.beleg_verknuepfung
  for each row execute function rebell.unveraenderbar('archiv_unveraenderbar');

-- ---------------------------------------------------------------------------
-- Zugriff: jeder Abruf eines Belegs (Inhalt oder Angaben) wird ein Glied der Kette
-- ---------------------------------------------------------------------------
create function rebell.beleg_zugriff(beleg uuid, zweck text) returns void
language plpgsql security definer set search_path = rebell, pg_temp as $$
#variable_conflict use_variable
declare
  b record;
begin
  select x.mandant_id, x.unternehmen_id into b from rebell.beleg x where x.id = beleg;
  if not found or b.mandant_id is distinct from rebell.aktueller_mandant() or not rebell.darf_lesen(b.unternehmen_id) then
    perform rebell.fehler('nicht_gefunden', 'Beleg');
  end if;
  if zweck not in ('inhalt', 'angaben') then
    perform rebell.fehler('ungueltige_eingabe', zweck);
  end if;
  perform rebell.kette_anhaengen(b.mandant_id, 'zugriff', b.unternehmen_id, beleg, null,
    jsonb_build_object('beleg', beleg, 'zweck', zweck));
end $$;

-- ---------------------------------------------------------------------------
-- Prüfung (AK1): rechnet die ganze Kette des aktuellen Mandanten nach und gleicht sie mit Belegen und
-- Verknüpfungen ab. Liefert nur Befunde (Nummer und Art), keine Inhalte fremder Unternehmen.
-- ---------------------------------------------------------------------------
create function rebell.archiv_pruefen()
returns table (nr bigint, befund text)
language plpgsql security definer set search_path = rebell, pg_temp as $$
#variable_conflict use_column
declare
  m uuid := rebell.aktueller_mandant();
  g record;
  vorher text := repeat('0', 64);
  erwartet bigint := 1;
  kopf record;
begin
  if m is null then
    perform rebell.fehler('keine_berechtigung', 'archiv');
  end if;
  for g in select * from rebell.archiv_kette where mandant_id = m order by nr loop
    if g.nr <> erwartet then
      nr := erwartet; befund := 'Glied fehlt'; return next;
      erwartet := g.nr;
    end if;
    if g.vorher <> vorher then
      nr := g.nr; befund := 'Verweis auf das vorherige Glied stimmt nicht'; return next;
    end if;
    if rebell.archiv_pruefwert(g.vorher, g.nr, g.art, g.inhalt) <> g.pruefwert then
      nr := g.nr; befund := 'Prüfwert stimmt nicht (Glied verändert)'; return next;
    end if;
    vorher := g.pruefwert;
    erwartet := g.nr + 1;
  end loop;
  select * into kopf from rebell.archiv_kopf where mandant_id = m;
  if found and (kopf.nr <> erwartet - 1 or kopf.pruefwert <> vorher) then
    nr := kopf.nr; befund := 'Kopf der Kette stimmt nicht mit dem letzten Glied überein'; return next;
  end if;
  -- Jedes Siegel verweist auf ein vorhandenes Glied mit genau diesem Prüfwert
  for g in
    select s.nr as snr, s.inhalt::jsonb as j, z.pruefwert as zpw
      from rebell.archiv_kette s
      left join rebell.archiv_kette z on z.mandant_id = s.mandant_id and z.nr = (s.inhalt::jsonb ->> 'bisNr')::bigint
     where s.mandant_id = m and s.art = 'siegel'
  loop
    if g.zpw is distinct from g.j ->> 'bisPruefwert' then
      nr := g.snr; befund := 'Siegel passt nicht zur Kette'; return next;
    end if;
  end loop;
  -- Jeder Beleg hat genau sein Eingangsglied mit denselben Angaben
  for g in
    select b.id, b.sha256, b.groesse, b.speicher_schluessel, k.nr as knr, k.inhalt::jsonb as j
      from rebell.beleg b left join rebell.archiv_kette k on k.mandant_id = b.mandant_id and k.art = 'beleg' and k.beleg_id = b.id
     where b.mandant_id = m
  loop
    if g.knr is null then
      nr := null; befund := 'Beleg ' || g.id || ' ohne Eingang in der Kette'; return next;
    elsif g.j ->> 'sha256' <> g.sha256 or (g.j ->> 'groesse')::bigint <> g.groesse or g.j ->> 'speicher' <> g.speicher_schluessel then
      nr := g.knr; befund := 'Beleg ' || g.id || ': Angaben weichen von der Kette ab'; return next;
    end if;
  end loop;
  for g in
    select k.nr as knr, k.beleg_id from rebell.archiv_kette k
     where k.mandant_id = m and k.art = 'beleg' and not exists (select 1 from rebell.beleg b where b.id = k.beleg_id)
  loop
    nr := g.knr; befund := 'Beleg ' || g.beleg_id || ' fehlt'; return next;
  end loop;
  -- Jede Verknüpfung entspricht einem Glied und umgekehrt
  for g in
    select v.id, v.aktion, v.beleg_id, v.buchung_id, k.nr as knr, k.art
      from rebell.beleg_verknuepfung v
      left join rebell.archiv_kette k on k.mandant_id = v.mandant_id and k.art in ('verknuepfen', 'loesen') and (k.inhalt::jsonb ->> 'verknuepfung')::uuid = v.id
     where v.mandant_id = m
  loop
    if g.knr is null then
      nr := null; befund := 'Verknüpfung ' || g.id || ' ohne Glied in der Kette'; return next;
    elsif g.art <> g.aktion then
      nr := g.knr; befund := 'Verknüpfung ' || g.id || ': Aktion weicht von der Kette ab'; return next;
    end if;
  end loop;
  for g in
    select k.nr as knr from rebell.archiv_kette k
     where k.mandant_id = m and k.art in ('verknuepfen', 'loesen')
       and not exists (select 1 from rebell.beleg_verknuepfung v where v.id = (k.inhalt::jsonb ->> 'verknuepfung')::uuid
                        and v.beleg_id = k.beleg_id and v.buchung_id = k.bezug_id)
  loop
    nr := g.knr; befund := 'Verknüpfung aus der Kette fehlt oder wurde verändert'; return next;
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- Siegel (AK4): nur der Versiegelungsdienst (Eigentümer-Rolle), nicht die Anwendung
-- ---------------------------------------------------------------------------
create table rebell.siegel_schluessel (
  id text primary key,
  oeffentlich text not null,
  algorithmus text not null default 'ed25519',
  erstellt_am timestamptz not null default now()
);
create trigger siegel_schluessel_unveraenderbar before update or delete on rebell.siegel_schluessel
  for each row execute function rebell.unveraenderbar('archiv_unveraenderbar');

/** Siegel eintragen: der Kopf (nr, pruefwert) muss noch der aktuelle sein, sonst wird nicht gesiegelt. */
create function rebell.archiv_siegel_eintragen(mandant uuid, bis_nr bigint, bis_pruefwert text, datum date, schluessel text, signatur text)
returns bigint
language plpgsql security definer set search_path = rebell, pg_temp as $$
declare
  k record;
begin
  select nr, pruefwert into k from rebell.archiv_kopf where mandant_id = mandant for update;
  if not found or k.nr <> bis_nr or k.pruefwert <> bis_pruefwert then
    perform rebell.fehler('konflikt', 'Kette hat sich seit dem Signieren verändert');
  end if;
  perform set_config('rebell.absender_typ', 'system', true);
  perform set_config('rebell.absender_id', 'versiegelung', true);
  perform set_config('rebell.weg', 'system', true);
  return rebell.kette_anhaengen(mandant, 'siegel', null, null, null, jsonb_build_object(
    'bisNr', bis_nr, 'bisPruefwert', bis_pruefwert, 'datum', datum, 'schluessel', schluessel, 'signatur', signatur));
end $$;

-- Zusätzlich im Änderungsprotokoll (F4), wie alle schreibenden Handlungen
create trigger beleg_protokoll after insert on rebell.beleg
  for each row execute function rebell.protokollieren();
create trigger beleg_verknuepfung_protokoll after insert on rebell.beleg_verknuepfung
  for each row execute function rebell.protokollieren();

-- ---------------------------------------------------------------------------
-- Rechte
-- ---------------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array['beleg', 'beleg_verknuepfung', 'archiv_kette', 'archiv_kopf'] loop
    execute format('alter table rebell.%I enable row level security', t);
    execute format('alter table rebell.%I force row level security', t);
  end loop;
end $$;
create policy beleg_lesen on rebell.beleg for select
  using (mandant_id = rebell.aktueller_mandant() and rebell.darf_lesen(unternehmen_id));
create policy beleg_anlegen on rebell.beleg for insert
  with check (mandant_id = rebell.aktueller_mandant() and rebell.darf_schreiben(unternehmen_id));
create policy beleg_verknuepfung_lesen on rebell.beleg_verknuepfung for select
  using (mandant_id = rebell.aktueller_mandant() and rebell.darf_lesen(unternehmen_id));
create policy beleg_verknuepfung_anlegen on rebell.beleg_verknuepfung for insert
  with check (mandant_id = rebell.aktueller_mandant() and rebell.darf_schreiben(unternehmen_id));
-- Kette: Glieder eines Unternehmens nur mit Leserecht; Siegel (ohne Unternehmen) sieht der ganze Mandant
create policy archiv_kette_lesen on rebell.archiv_kette for select
  using (mandant_id = rebell.aktueller_mandant() and (unternehmen_id is null or rebell.darf_lesen(unternehmen_id)));
create policy archiv_kopf_lesen on rebell.archiv_kopf for select using (mandant_id = rebell.aktueller_mandant());

grant select, insert on rebell.beleg, rebell.beleg_verknuepfung to rebell_app;
grant select on rebell.beleg_buchung, rebell.archiv_kette, rebell.archiv_kopf, rebell.siegel_schluessel to rebell_app;
revoke execute on function rebell.kette_anhaengen(uuid, text, uuid, uuid, uuid, jsonb) from public, rebell_app;
revoke execute on function rebell.archiv_siegel_eintragen(uuid, bigint, text, date, text, text) from public, rebell_app;
grant execute on function rebell.beleg_zugriff(uuid, text), rebell.archiv_pruefen(), rebell.archiv_pruefwert(text, bigint, text, text) to rebell_app;
