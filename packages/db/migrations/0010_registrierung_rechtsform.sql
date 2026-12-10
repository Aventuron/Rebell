-- Rebell, Migration 0010: Rechtsform schon bei der Registrierung (F11, Ergänzung Reto 10.12.2026)
-- Die Rechtsform ist ein Pflichtfeld der Registrierung und steht mit der Genehmigung am Unternehmen.
-- Ob ein Unternehmen noch einzurichten ist (Kontenplan, MWST, Geschäftsjahr), sagt neu das Feld "eingerichtet".

alter table rebell.registrierung
  add column rechtsform text check (rechtsform in ('einzelfirma', 'gmbh', 'ag'));

alter table rebell.unternehmen add column eingerichtet boolean not null default true;
do $$
begin
  perform set_config('rebell.absender_typ', 'system', true);
  perform set_config('rebell.absender_id', 'migration', true);
  perform set_config('rebell.weg', 'system', true);
  update rebell.unternehmen set eingerichtet = false where rechtsform is null;
  perform rebell.kontext_leeren();
end $$;

drop function rebell.registrierung_anlegen(text, text, text, text, text, text, text, text, text, text, text);
create function rebell.registrierung_anlegen(
  p_vorname text, p_name text, p_email text, p_passwort_hash text, p_unternehmen text, p_rechtsform text,
  p_strasse text, p_strasse_nr text, p_plz text, p_ort text, p_land text, p_token_hash text
) returns text
language plpgsql security definer set search_path = rebell, pg_temp as $$
declare
  v_email text := lower(trim(p_email));
begin
  if p_rechtsform is null then
    perform rebell.fehler('ungueltige_eingabe', 'Rechtsform fehlt');
  end if;
  perform pg_advisory_xact_lock(hashtext('registrierung:' || v_email));
  if exists (select 1 from rebell.benutzer where lower(email) = v_email)
     or exists (select 1 from rebell.registrierung where email = v_email and status = 'bestaetigt') then
    return 'vorhanden';
  end if;
  if (select count(*) from rebell.registrierung
      where email = v_email and status = 'unbestaetigt' and erstellt_am > now() - interval '24 hours') >= 3 then
    return 'zu_viele';
  end if;
  insert into rebell.registrierung (vorname, name, email, passwort_hash, unternehmen, rechtsform, strasse, strasse_nr, plz, ort,
                                    land, token_hash, token_gueltig_bis)
  values (trim(p_vorname), trim(p_name), v_email, p_passwort_hash, trim(p_unternehmen), p_rechtsform, trim(p_strasse),
          trim(p_strasse_nr), trim(p_plz), trim(p_ort), upper(p_land), p_token_hash, now() + interval '24 hours');
  return 'angelegt';
end $$;

drop function rebell.registrierungen_offen(uuid);
create function rebell.registrierungen_offen(p_admin uuid)
returns table (id uuid, vorname text, name text, email text, unternehmen text, rechtsform text, strasse text, strasse_nr text,
               plz text, ort text, land text, erstellt_am timestamptz, bestaetigt_am timestamptz)
language plpgsql stable security definer set search_path = rebell, pg_temp as $$
begin
  perform rebell.super_admin_pruefen(p_admin);
  return query select r.id, r.vorname, r.name, r.email, r.unternehmen, r.rechtsform, r.strasse, r.strasse_nr, r.plz, r.ort,
                      r.land::text, r.erstellt_am, r.bestaetigt_am
    from rebell.registrierung r where r.status = 'bestaetigt' order by r.bestaetigt_am, r.erstellt_am;
end $$;

-- Genehmigen: wie in 0009, das Unternehmen erhält zusätzlich die Rechtsform und gilt als noch nicht eingerichtet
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

grant execute on function
  rebell.registrierung_anlegen(text, text, text, text, text, text, text, text, text, text, text, text),
  rebell.registrierungen_offen(uuid)
  to rebell_app;
