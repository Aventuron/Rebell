-- Rebell, Migration 0013: Profil des Benutzers (Sprint 5, Vorgabe Reto 12.12.2026)
-- Vorname und Name aus der Registrierung gehören zur Person, nicht zum Unternehmen. Sie stehen neu getrennt
-- beim Benutzer und lassen sich auf der Seite «Profil» ändern. «name» bleibt der Anzeigename (Vorname Name),
-- den Protokoll und Kopfzeile verwenden. Die E-Mail-Adresse ist hier nicht änderbar.

alter table rebell.benutzer
  add column vorname text check (vorname is null or length(trim(vorname)) between 1 and 100),
  add column nachname text check (nachname is null or length(trim(nachname)) between 1 and 100);

-- Bestehende Konten aus genehmigten Registrierungen erhalten Vorname und Name von dort; ältere Konten
-- (eingeladen oder als Testmandant angelegt) haben nur den Anzeigenamen, bis die Person das Profil speichert.
do $$
begin
  perform set_config('rebell.absender_typ', 'system', true);
  perform set_config('rebell.absender_id', 'migration', true);
  perform set_config('rebell.weg', 'system', true);
  update rebell.benutzer b set vorname = r.vorname, nachname = r.name
    from rebell.registrierung r
    where r.status = 'genehmigt' and lower(r.email) = lower(b.email) and b.name = r.vorname || ' ' || r.name;
  perform rebell.kontext_leeren();
end $$;

-- Die angemeldete Person ändert ihren eigenen Vornamen und Namen. Der Anzeigename folgt, auch im Konto der
-- Anmeldung (Better Auth). Nur für Benutzer, nicht für API-Schlüssel; die Änderung steht im Änderungsprotokoll.
create function rebell.profil_aendern(p_vorname text, p_name text) returns void
language plpgsql security definer set search_path = rebell, pg_temp as $$
declare
  v_id uuid;
  v_vorname text := trim(coalesce(p_vorname, ''));
  v_name text := trim(coalesce(p_name, ''));
  v_auth text;
begin
  if coalesce(current_setting('rebell.absender_typ', true), '') <> 'benutzer' then
    perform rebell.fehler('keine_berechtigung', 'Ein Profil gibt es nur für angemeldete Benutzer');
  end if;
  v_id := current_setting('rebell.absender_id', true)::uuid;
  if length(v_vorname) not between 1 and 100 or length(v_name) not between 1 and 100 then
    perform rebell.fehler('ungueltige_eingabe', 'Vorname und Name: je 1 bis 100 Zeichen');
  end if;
  update rebell.benutzer set vorname = v_vorname, nachname = v_name, name = v_vorname || ' ' || v_name
    where id = v_id and aktiv
      and (vorname is distinct from v_vorname or nachname is distinct from v_name)
    returning auth_id into v_auth;
  if v_auth is not null then
    update auth."user" set name = v_vorname || ' ' || v_name, "updatedAt" = now() where id::text = v_auth;
  end if;
end $$;

grant execute on function rebell.profil_aendern(text, text) to rebell_app;

-- Genehmigen: wie in 0010, der Benutzer erhält zusätzlich Vorname und Name getrennt
create or replace function rebell.registrierung_genehmigen(p_admin uuid, p_id uuid)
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
  insert into rebell.unternehmen (mandant_id, name, rechtsform, eingerichtet, strasse, strasse_nr, plz, ort, land)
    values (mandant_id, r.unternehmen, r.rechtsform, false, r.strasse, r.strasse_nr, r.plz, r.ort, r.land)
    returning id into unternehmen_id;
  insert into auth."user" (name, email, "emailVerified") values (v_anzeige, r.email, true) returning id into v_auth;
  insert into auth.account ("accountId", "providerId", "userId", password, "updatedAt")
    values (v_auth::text, 'credential', v_auth, r.passwort_hash, now());
  insert into rebell.benutzer (mandant_id, name, vorname, nachname, email, auth_id)
    values (mandant_id, v_anzeige, r.vorname, r.name, r.email, v_auth::text)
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

-- ---------------------------------------------------------------------------
-- E-Mail-Adresse ändern (Vorgabe Reto 12.12.2026): Die neue Adresse muss in Rebell einzigartig sein und wird
-- erneut bestätigt. Bis zur Bestätigung (Link an die neue Adresse, 24 Stunden, einmal verwendbar) gilt die alte
-- Adresse weiter, auch für die Anmeldung. Pro Benutzer gibt es höchstens einen offenen Wechsel.
-- ---------------------------------------------------------------------------
create table rebell.email_wechsel (
  benutzer_id uuid primary key references rebell.benutzer (id) on delete cascade,
  neue_email text not null check (neue_email = lower(trim(neue_email)) and length(neue_email) between 3 and 254),
  token_hash text not null unique,
  gueltig_bis timestamptz not null,
  erstellt_am timestamptz not null default now()
);

alter table rebell.email_wechsel enable row level security;
alter table rebell.email_wechsel force row level security;
-- Nur die Person selbst sieht ihren offenen Wechsel; geschrieben wird nur über die Funktionen unten.
create policy email_wechsel_lesen on rebell.email_wechsel for select using (rebell.eigener_benutzer(benutzer_id));
grant select (benutzer_id, neue_email, gueltig_bis, erstellt_am) on rebell.email_wechsel to rebell_app;

-- Passwort-Hash der angemeldeten Person: die API verlangt für den Wechsel das aktuelle Passwort und prüft es damit.
create function rebell.email_wechsel_passwort_hash() returns text
language plpgsql stable security definer set search_path = rebell, pg_temp as $$
declare
  v_hash text;
begin
  if coalesce(current_setting('rebell.absender_typ', true), '') <> 'benutzer' then
    perform rebell.fehler('keine_berechtigung', 'Die E-Mail-Adresse ändert nur die angemeldete Person selbst');
  end if;
  select a.password into v_hash
    from rebell.benutzer b join auth.account a on a."userId"::text = b.auth_id and a."providerId" = 'credential'
    where b.id = current_setting('rebell.absender_id', true)::uuid and b.aktiv;
  return v_hash;
end $$;

-- Ergebnis: 'angelegt' (Link versenden), 'gleich' (ist schon die eigene Adresse) oder 'vorhanden' (Adresse vergeben)
create function rebell.email_wechsel_anfordern(p_neue_email text, p_token_hash text) returns text
language plpgsql security definer set search_path = rebell, pg_temp as $$
declare
  v_id uuid;
  v_neu text := lower(trim(coalesce(p_neue_email, '')));
begin
  if coalesce(current_setting('rebell.absender_typ', true), '') <> 'benutzer' then
    perform rebell.fehler('keine_berechtigung', 'Die E-Mail-Adresse ändert nur die angemeldete Person selbst');
  end if;
  v_id := current_setting('rebell.absender_id', true)::uuid;
  if v_neu !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or length(v_neu) > 254 then
    perform rebell.fehler('ungueltige_eingabe', 'E-Mail-Adresse');
  end if;
  if exists (select 1 from rebell.benutzer where id = v_id and lower(email) = v_neu) then
    delete from rebell.email_wechsel where benutzer_id = v_id;
    return 'gleich';
  end if;
  perform pg_advisory_xact_lock(hashtext('registrierung:' || v_neu));
  if exists (select 1 from rebell.benutzer where lower(email) = v_neu)
     or exists (select 1 from auth."user" where lower(email) = v_neu)
     or exists (select 1 from rebell.registrierung where email = v_neu and status = 'bestaetigt') then
    return 'vorhanden';
  end if;
  insert into rebell.email_wechsel (benutzer_id, neue_email, token_hash, gueltig_bis)
    values (v_id, v_neu, p_token_hash, now() + interval '24 hours')
    on conflict (benutzer_id) do update
      set neue_email = excluded.neue_email, token_hash = excluded.token_hash, gueltig_bis = excluded.gueltig_bis, erstellt_am = now();
  return 'angelegt';
end $$;

-- Bestätigen mit dem Token aus der E-Mail (ohne Anmeldung, der Link ist der Nachweis).
-- Ergebnis: 'bestaetigt', 'ungueltig' (unbekannt oder schon verwendet), 'abgelaufen' oder 'vorhanden'
create function rebell.email_wechsel_bestaetigen(p_token_hash text)
returns table (ergebnis text, alte_email text, neue_email text, anzeige text)
language plpgsql security definer set search_path = rebell, pg_temp as $$
#variable_conflict use_variable
declare
  w rebell.email_wechsel;
  b rebell.benutzer;
begin
  select * into w from rebell.email_wechsel e where e.token_hash = p_token_hash for update;
  if not found then
    return query select 'ungueltig'::text, null::text, null::text, null::text;
    return;
  end if;
  if w.gueltig_bis < now() then
    delete from rebell.email_wechsel e where e.benutzer_id = w.benutzer_id;
    return query select 'abgelaufen'::text, null::text, null::text, null::text;
    return;
  end if;
  select * into b from rebell.benutzer x where x.id = w.benutzer_id and x.aktiv for update;
  perform pg_advisory_xact_lock(hashtext('registrierung:' || w.neue_email));
  if b.id is null
     or exists (select 1 from rebell.benutzer x where lower(x.email) = w.neue_email)
     or exists (select 1 from auth."user" u where lower(u.email) = w.neue_email)
     or exists (select 1 from rebell.registrierung r where r.email = w.neue_email and r.status = 'bestaetigt') then
    delete from rebell.email_wechsel e where e.benutzer_id = w.benutzer_id;
    return query select 'vorhanden'::text, null::text, null::text, null::text;
    return;
  end if;
  -- Die Änderung steht im Änderungsprotokoll, mit der Person selbst als Absender
  perform rebell.kontext_leeren();
  perform set_config('rebell.absender_typ', 'benutzer', true);
  perform set_config('rebell.absender_id', b.id::text, true);
  perform set_config('rebell.absender_name', b.name, true);
  perform set_config('rebell.weg', 'api', true);
  update rebell.benutzer x set email = w.neue_email where x.id = b.id;
  update auth."user" u set email = w.neue_email, "emailVerified" = true, "updatedAt" = now() where u.id::text = b.auth_id;
  delete from rebell.email_wechsel e where e.benutzer_id = b.id;
  -- nie bestätigte Registrierungen mit der neuen Adresse entfallen
  delete from rebell.registrierung r where r.email = w.neue_email and r.status = 'unbestaetigt';
  perform rebell.kontext_leeren();
  return query select 'bestaetigt'::text, b.email, w.neue_email, b.name;
end $$;

grant execute on function rebell.email_wechsel_passwort_hash(), rebell.email_wechsel_anfordern(text, text),
  rebell.email_wechsel_bestaetigen(text) to rebell_app;
