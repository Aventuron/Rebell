-- Rebell, Migration 0009: Registrieren mit Genehmigung (Intent F11)
-- Neue Kunden registrieren sich selbst; das Konto wird erst aktiv, wenn die E-Mail-Adresse bestätigt ist
-- und ein Super-Admin (Betreiber) genehmigt hat. Mit der Genehmigung entstehen Mandant, Unternehmen und Inhaber.

-- ---------------------------------------------------------------------------
-- Unternehmen: Adresse; die Rechtsform wird erst bei der Einrichtung (erstes Anmelden) gewählt
-- ---------------------------------------------------------------------------
alter table rebell.unternehmen
  add column strasse text,
  add column strasse_nr text,
  add column plz text,
  add column ort text,
  add column land char(2) check (land ~ '^[A-Z]{2}$');
alter table rebell.unternehmen alter column rechtsform drop not null;

-- ---------------------------------------------------------------------------
-- Registrierungen (noch ohne Mandant, darum ohne Zugriff für die App-Rolle: nur über die Funktionen unten)
-- ---------------------------------------------------------------------------
create table rebell.registrierung (
  id uuid primary key default gen_random_uuid(),
  vorname text not null check (length(trim(vorname)) between 1 and 100),
  name text not null check (length(trim(name)) between 1 and 100),
  email text not null check (email = lower(email) and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' and length(email) <= 254),
  -- Passwort nur als Hash (scrypt, wie Better Auth); nach dem Entscheid gelöscht
  passwort_hash text,
  unternehmen text not null check (length(trim(unternehmen)) between 1 and 200),
  strasse text not null check (length(trim(strasse)) between 1 and 200),
  strasse_nr text not null check (length(trim(strasse_nr)) between 1 and 20),
  plz text not null check (length(trim(plz)) between 1 and 12),
  ort text not null check (length(trim(ort)) between 1 and 100),
  land char(2) not null check (land ~ '^[A-Z]{2}$'),
  status text not null default 'unbestaetigt' check (status in ('unbestaetigt', 'bestaetigt', 'genehmigt', 'abgelehnt')),
  -- Link in der Bestätigungsmail: nur der Hash des Tokens, 24 Stunden gültig, einmal verwendbar
  token_hash text unique,
  token_gueltig_bis timestamptz,
  erstellt_am timestamptz not null default now(),
  bestaetigt_am timestamptz,
  entschieden_am timestamptz,
  entschieden_von uuid references rebell.benutzer (id),
  begruendung text check (length(begruendung) <= 1000),
  mandant_id uuid references rebell.mandant (id),
  constraint registrierung_plz_schweiz check (land <> 'CH' or plz ~ '^\d{4}$')
);
-- pro E-Mail-Adresse höchstens eine Registrierung, die auf die Genehmigung wartet
create unique index registrierung_wartend_eindeutig on rebell.registrierung (email) where status = 'bestaetigt';
create index registrierung_email on rebell.registrierung (email);
alter table rebell.registrierung enable row level security;
revoke all on rebell.registrierung from public, rebell_app;

-- ---------------------------------------------------------------------------
-- Super-Admins (Betreiber) und ihr Protokoll
-- ---------------------------------------------------------------------------
create table rebell.super_admin (
  benutzer_id uuid primary key references rebell.benutzer (id),
  erstellt_am timestamptz not null default now()
);
alter table rebell.super_admin enable row level security;
revoke all on rebell.super_admin from public, rebell_app;

create table rebell.betreiber_protokoll (
  id bigint generated always as identity primary key,
  zeitpunkt timestamptz not null default clock_timestamp(),
  -- null: direkt auf dem Server (Betreiber)
  benutzer_id uuid,
  benutzer_name text,
  handlung text not null check (handlung in ('registrierung_genehmigt', 'registrierung_abgelehnt', 'super_admin_eingetragen')),
  registrierung_id uuid,
  mandant_id uuid,
  grund text
);
alter table rebell.betreiber_protokoll enable row level security;
revoke all on rebell.betreiber_protokoll from public, rebell_app;
create trigger betreiber_protokoll_unveraenderbar before update or delete on rebell.betreiber_protokoll
  for each row execute function rebell.unveraenderbar('protokoll_unveraenderbar');
create trigger betreiber_protokoll_nicht_leeren before truncate on rebell.betreiber_protokoll
  for each statement execute function rebell.unveraenderbar('protokoll_unveraenderbar');

-- Super-Admin eintragen: nur direkt auf dem Server (Eigentümer der Datenbank), nie über die App
create function rebell.super_admin_eintragen(p_email text) returns uuid
language plpgsql security definer set search_path = rebell, pg_temp as $$
declare
  v_id uuid;
begin
  select id into v_id from rebell.benutzer where lower(email) = lower(trim(p_email)) and aktiv;
  if not found then
    perform rebell.fehler('nicht_gefunden', 'Benutzer');
  end if;
  insert into rebell.super_admin (benutzer_id) values (v_id) on conflict do nothing;
  if found then
    insert into rebell.betreiber_protokoll (handlung, grund) values ('super_admin_eingetragen', v_id::text);
  end if;
  return v_id;
end $$;
revoke execute on function rebell.super_admin_eintragen(text) from public, rebell_app;

-- Stand für die Oberfläche: ist der Benutzer Super-Admin, und hat er Zwei-Faktor eingeschaltet?
create function rebell.super_admin_stand(p_benutzer uuid) returns table (super_admin boolean, zwei_faktor boolean)
language sql stable security definer set search_path = rebell, pg_temp as $$
  select
    exists (select 1 from rebell.super_admin s join rebell.benutzer b on b.id = s.benutzer_id where s.benutzer_id = p_benutzer and b.aktiv),
    exists (select 1 from rebell.benutzer b join auth."user" u on u.id::text = b.auth_id
            where b.id = p_benutzer and coalesce(u."twoFactorEnabled", false))
$$;

-- Betreiber-Funktionen nur für Super-Admins mit Zwei-Faktor (Feinkonzept Admin-Panel)
create function rebell.super_admin_pruefen(p_benutzer uuid) returns void
language plpgsql stable security definer set search_path = rebell, pg_temp as $$
declare
  s record;
begin
  select * into s from rebell.super_admin_stand(p_benutzer);
  if not s.super_admin then
    perform rebell.fehler('keine_berechtigung', 'nur Super-Admin');
  end if;
  if not s.zwei_faktor then
    perform rebell.fehler('zwei_faktor_noetig');
  end if;
end $$;

create function rebell.super_admin_emails() returns setof text
language sql stable security definer set search_path = rebell, pg_temp as $$
  select b.email from rebell.super_admin s join rebell.benutzer b on b.id = s.benutzer_id where b.aktiv
$$;

-- ---------------------------------------------------------------------------
-- Registrieren, E-Mail bestätigen
-- ---------------------------------------------------------------------------
-- Ergebnis: 'angelegt', 'vorhanden' (es gibt schon ein Konto oder eine wartende Registrierung) oder 'zu_viele'
create function rebell.registrierung_anlegen(
  p_vorname text, p_name text, p_email text, p_passwort_hash text, p_unternehmen text,
  p_strasse text, p_strasse_nr text, p_plz text, p_ort text, p_land text, p_token_hash text
) returns text
language plpgsql security definer set search_path = rebell, pg_temp as $$
declare
  v_email text := lower(trim(p_email));
begin
  -- gleichzeitige Registrierungen derselben Adresse nacheinander
  perform pg_advisory_xact_lock(hashtext('registrierung:' || v_email));
  if exists (select 1 from rebell.benutzer where lower(email) = v_email)
     or exists (select 1 from rebell.registrierung where email = v_email and status = 'bestaetigt') then
    return 'vorhanden';
  end if;
  if (select count(*) from rebell.registrierung
      where email = v_email and status = 'unbestaetigt' and erstellt_am > now() - interval '24 hours') >= 3 then
    return 'zu_viele';
  end if;
  insert into rebell.registrierung (vorname, name, email, passwort_hash, unternehmen, strasse, strasse_nr, plz, ort, land,
                                    token_hash, token_gueltig_bis)
  values (trim(p_vorname), trim(p_name), v_email, p_passwort_hash, trim(p_unternehmen), trim(p_strasse), trim(p_strasse_nr),
          trim(p_plz), trim(p_ort), upper(p_land), p_token_hash, now() + interval '24 hours');
  return 'angelegt';
end $$;

-- Ergebnis: 'bestaetigt', 'ungueltig' (unbekannt oder schon verwendet), 'abgelaufen' oder 'vorhanden'
create function rebell.registrierung_bestaetigen(p_token_hash text)
returns table (ergebnis text, id uuid, vorname text, unternehmen text, ort text)
language plpgsql security definer set search_path = rebell, pg_temp as $$
#variable_conflict use_column
declare
  r rebell.registrierung;
begin
  select * into r from rebell.registrierung where token_hash = p_token_hash and status = 'unbestaetigt' for update;
  if not found then
    return query select 'ungueltig'::text, null::uuid, null::text, null::text, null::text;
    return;
  end if;
  if r.token_gueltig_bis < now() then
    return query select 'abgelaufen'::text, null::uuid, null::text, null::text, null::text;
    return;
  end if;
  perform pg_advisory_xact_lock(hashtext('registrierung:' || r.email));
  if exists (select 1 from rebell.benutzer where lower(email) = r.email)
     or exists (select 1 from rebell.registrierung where email = r.email and status = 'bestaetigt') then
    return query select 'vorhanden'::text, null::uuid, null::text, null::text, null::text;
    return;
  end if;
  update rebell.registrierung set status = 'bestaetigt', bestaetigt_am = now(), token_hash = null, token_gueltig_bis = null
    where id = r.id;
  -- andere, nie bestätigte Versuche mit derselben Adresse entfallen
  delete from rebell.registrierung where email = r.email and status = 'unbestaetigt';
  return query select 'bestaetigt'::text, r.id, r.vorname, r.unternehmen, r.ort;
end $$;

-- Bestätigungsmail neu anfordern: neuer Link für die jüngste unbestätigte Registrierung dieser Adresse
create function rebell.registrierung_token_erneuern(p_email text, p_token_hash text)
returns table (id uuid, vorname text, unternehmen text)
language plpgsql security definer set search_path = rebell, pg_temp as $$
#variable_conflict use_column
declare
  v_id uuid;
begin
  select id into v_id from rebell.registrierung
    where email = lower(trim(p_email)) and status = 'unbestaetigt' order by erstellt_am desc limit 1 for update;
  if not found then
    return;
  end if;
  return query update rebell.registrierung set token_hash = p_token_hash, token_gueltig_bis = now() + interval '24 hours'
    where id = v_id returning id, vorname, unternehmen;
end $$;

-- Für die Anmeldeseite: Stand offener Registrierungen einer Adresse. Die API zeigt ihn nur mit dem richtigen Passwort.
create function rebell.registrierung_stand(p_email text) returns table (status text, passwort_hash text)
language sql stable security definer set search_path = rebell, pg_temp as $$
  select status, passwort_hash from rebell.registrierung
  where email = lower(trim(p_email)) and status in ('unbestaetigt', 'bestaetigt') and passwort_hash is not null
  order by (status = 'bestaetigt') desc, erstellt_am desc
$$;

-- ---------------------------------------------------------------------------
-- Genehmigen und ablehnen (Super-Admin)
-- ---------------------------------------------------------------------------
create function rebell.registrierungen_offen(p_admin uuid)
returns table (id uuid, vorname text, name text, email text, unternehmen text, strasse text, strasse_nr text,
               plz text, ort text, land text, erstellt_am timestamptz, bestaetigt_am timestamptz)
language plpgsql stable security definer set search_path = rebell, pg_temp as $$
begin
  perform rebell.super_admin_pruefen(p_admin);
  return query select r.id, r.vorname, r.name, r.email, r.unternehmen, r.strasse, r.strasse_nr, r.plz, r.ort, r.land::text,
                      r.erstellt_am, r.bestaetigt_am
    from rebell.registrierung r where r.status = 'bestaetigt' order by r.bestaetigt_am, r.erstellt_am;
end $$;

-- Genehmigen: Mandant, Unternehmen (mit Adresse, noch ohne Kontenplan), Inhaber und das Konto für die Anmeldung
-- entstehen in einer Transaktion. Das Konto in Better Auth (auth."user", auth.account) erhält den gespeicherten
-- Passwort-Hash; die E-Mail-Adresse gilt als bestätigt.
create function rebell.registrierung_genehmigen(p_admin uuid, p_id uuid)
returns table (mandant_id uuid, unternehmen_id uuid, benutzer_id uuid, email text, vorname text, unternehmen text)
language plpgsql security definer set search_path = rebell, pg_temp as $$
#variable_conflict use_variable
declare
  r rebell.registrierung;
  v_auth uuid;
  v_anzeige text;
begin
  perform rebell.super_admin_pruefen(p_admin);
  select * into r from rebell.registrierung g where g.id = p_id for update;
  if not found then
    perform rebell.fehler('nicht_gefunden', 'Registrierung');
  end if;
  if r.status <> 'bestaetigt' then
    perform rebell.fehler('konflikt', 'Registrierung ist nicht mehr offen');
  end if;
  if r.passwort_hash is null or exists (select 1 from rebell.benutzer b where lower(b.email) = r.email) then
    perform rebell.fehler('doppelt', 'Für diese E-Mail-Adresse gibt es schon ein Konto');
  end if;
  v_anzeige := r.vorname || ' ' || r.name;

  perform rebell.kontext_leeren();
  perform set_config('rebell.absender_typ', 'system', true);
  perform set_config('rebell.absender_id', 'betreiber', true);
  perform set_config('rebell.weg', 'system', true);
  insert into rebell.mandant (name) values (r.unternehmen) returning id into mandant_id;
  insert into rebell.unternehmen (mandant_id, name, strasse, strasse_nr, plz, ort, land)
    values (mandant_id, r.unternehmen, r.strasse, r.strasse_nr, r.plz, r.ort, r.land) returning id into unternehmen_id;
  insert into auth."user" (name, email, "emailVerified") values (v_anzeige, r.email, true) returning id into v_auth;
  insert into auth.account ("accountId", "providerId", "userId", password, "updatedAt")
    values (v_auth::text, 'credential', v_auth, r.passwort_hash, now());
  insert into rebell.benutzer (mandant_id, name, email, auth_id) values (mandant_id, v_anzeige, r.email, v_auth::text)
    returning id into benutzer_id;
  insert into rebell.berechtigung (mandant_id, benutzer_id, unternehmen_id, rolle)
    values (mandant_id, benutzer_id, unternehmen_id, 'inhaber');

  update rebell.registrierung g set status = 'genehmigt', entschieden_am = now(), entschieden_von = p_admin,
    mandant_id = mandant_id, passwort_hash = null where g.id = p_id;
  insert into rebell.betreiber_protokoll (benutzer_id, benutzer_name, handlung, registrierung_id, mandant_id)
    values (p_admin, (select b.name from rebell.benutzer b where b.id = p_admin), 'registrierung_genehmigt', p_id, mandant_id);
  email := r.email;
  vorname := r.vorname;
  unternehmen := r.unternehmen;
  return next;
end $$;

create function rebell.registrierung_ablehnen(p_admin uuid, p_id uuid, p_grund text)
returns table (email text, vorname text, unternehmen text)
language plpgsql security definer set search_path = rebell, pg_temp as $$
#variable_conflict use_variable
declare
  r rebell.registrierung;
  v_grund text := nullif(trim(coalesce(p_grund, '')), '');
begin
  perform rebell.super_admin_pruefen(p_admin);
  select * into r from rebell.registrierung g where g.id = p_id for update;
  if not found then
    perform rebell.fehler('nicht_gefunden', 'Registrierung');
  end if;
  if r.status <> 'bestaetigt' then
    perform rebell.fehler('konflikt', 'Registrierung ist nicht mehr offen');
  end if;
  update rebell.registrierung g set status = 'abgelehnt', entschieden_am = now(), entschieden_von = p_admin,
    begruendung = v_grund, passwort_hash = null where g.id = p_id;
  insert into rebell.betreiber_protokoll (benutzer_id, benutzer_name, handlung, registrierung_id, grund)
    values (p_admin, (select b.name from rebell.benutzer b where b.id = p_admin), 'registrierung_abgelehnt', p_id, v_grund);
  email := r.email;
  vorname := r.vorname;
  unternehmen := r.unternehmen;
  return next;
end $$;

-- Datenschutz: abgelehnte und nie bestätigte Registrierungen nach 30 Tagen löschen
create function rebell.registrierungen_aufraeumen() returns integer
language plpgsql security definer set search_path = rebell, pg_temp as $$
declare
  n integer;
begin
  delete from rebell.registrierung
    where (status = 'abgelehnt' and entschieden_am < now() - interval '30 days')
       or (status = 'unbestaetigt' and erstellt_am < now() - interval '30 days');
  get diagnostics n = row_count;
  return n;
end $$;

grant execute on function
  rebell.super_admin_stand(uuid), rebell.super_admin_pruefen(uuid), rebell.super_admin_emails(),
  rebell.registrierung_anlegen(text, text, text, text, text, text, text, text, text, text, text),
  rebell.registrierung_bestaetigen(text), rebell.registrierung_token_erneuern(text, text),
  rebell.registrierung_stand(text), rebell.registrierungen_offen(uuid),
  rebell.registrierung_genehmigen(uuid, uuid), rebell.registrierung_ablehnen(uuid, uuid, text),
  rebell.registrierungen_aufraeumen()
  to rebell_app;
