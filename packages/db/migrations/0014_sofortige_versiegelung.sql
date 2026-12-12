-- Sprint 6: Sofortige Versiegelung des Belegarchivs
-- GeBüV Art. 3 und 9 (Integrität, Zeitpunkt der Speicherung, Protokolle), OR Art. 958f.
--
-- * Jedes Glied der Prüfwert-Kette wird beim Eintrag versiegelt: die Anwendung signiert es (Ed25519) und legt es
--   als Objekt im Speicher mit Objektsperre ab. Der Nachweis dazu ist der Anker (archiv_anker).
-- * Ganz oder gar nicht: Eine Transaktion, die ein Glied ohne Anker hinterlassen würde, kann nicht abschliessen.
-- * Das tägliche Siegel entfällt. Bestehende Siegel bleiben Glieder der Kette und werden weiter geprüft.
-- * Glieder aus der Zeit davor trägt der Dienst einmalig nach (nachgetragen = true).

create table rebell.archiv_anker (
  mandant_id uuid not null,
  nr bigint not null,
  schluessel text not null references rebell.siegel_schluessel (id),
  signatur text not null check (length(signatur) between 80 and 100),
  -- Ablageort des Glieds im Objektspeicher
  objekt text not null unique,
  gesperrt_bis date not null,
  -- Zeitpunkt der Versiegelung, wie er in die Signatur eingeht (ISO 8601, UTC)
  versiegelt_am text not null check (versiegelt_am ~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$'),
  nachgetragen boolean not null default false,
  primary key (mandant_id, nr),
  foreign key (mandant_id, nr) references rebell.archiv_kette (mandant_id, nr)
);

create trigger archiv_anker_unveraenderbar before update or delete on rebell.archiv_anker
  for each row execute function rebell.unveraenderbar('archiv_unveraenderbar');
create trigger archiv_anker_nicht_leeren before truncate on rebell.archiv_anker
  for each statement execute function rebell.unveraenderbar('archiv_unveraenderbar');

alter table rebell.archiv_anker enable row level security;
alter table rebell.archiv_anker force row level security;
-- Sichtbar wie das Glied selbst (Glieder eines Unternehmens nur mit Leserecht)
create policy archiv_anker_lesen on rebell.archiv_anker for select
  using (mandant_id = rebell.aktueller_mandant()
         and exists (select 1 from rebell.archiv_kette k where k.mandant_id = archiv_anker.mandant_id and k.nr = archiv_anker.nr));
grant select on rebell.archiv_anker to rebell_app;

-- ---------------------------------------------------------------------------
-- Die Kette merkt sich die Glieder der laufenden Transaktion
-- ---------------------------------------------------------------------------
create or replace function rebell.kette_anhaengen(mandant uuid, art text, unternehmen uuid, beleg uuid, bezug uuid, daten jsonb)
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
  perform set_config('rebell.neue_glieder',
    coalesce(nullif(current_setting('rebell.neue_glieder', true), '') || ',', '') || mandant::text || ':' || n::text, true);
  return n;
end $$;
revoke execute on function rebell.kette_anhaengen(uuid, text, uuid, uuid, uuid, jsonb) from public, rebell_app;

/** Glieder der laufenden Transaktion, die noch keinen Anker haben (für die Anwendung, zum Versiegeln). */
create function rebell.archiv_neue_glieder()
returns table (nr bigint, art text, unternehmen_id uuid, inhalt text, vorher text, pruefwert text)
language sql stable security definer set search_path = rebell, pg_temp as $$
  select k.nr, k.art, k.unternehmen_id, k.inhalt, k.vorher, k.pruefwert
    from unnest(string_to_array(nullif(current_setting('rebell.neue_glieder', true), ''), ',')) e
    join rebell.archiv_kette k on k.mandant_id = split_part(e, ':', 1)::uuid and k.nr = split_part(e, ':', 2)::bigint
   where k.mandant_id = rebell.aktueller_mandant()
     and not exists (select 1 from rebell.archiv_anker a where a.mandant_id = k.mandant_id and a.nr = k.nr)
   order by k.nr
$$;

/** Anker zu einem Glied der laufenden Transaktion eintragen. Fremde oder ältere Glieder lehnt die Datenbank ab. */
create function rebell.archiv_anker_eintragen(glied bigint, schluessel text, oeffentlich text, signatur text, objekt text, gesperrt_bis date, versiegelt_am text)
returns void
language plpgsql security definer set search_path = rebell, pg_temp as $$
declare
  m uuid := rebell.aktueller_mandant();
begin
  if m is null
     or not (m::text || ':' || glied::text) = any (string_to_array(coalesce(current_setting('rebell.neue_glieder', true), ''), ',')) then
    perform rebell.fehler('keine_berechtigung', 'archiv_anker');
  end if;
  insert into rebell.siegel_schluessel (id, oeffentlich) values (schluessel, oeffentlich) on conflict (id) do nothing;
  insert into rebell.archiv_anker (mandant_id, nr, schluessel, signatur, objekt, gesperrt_bis, versiegelt_am)
  values (m, glied, schluessel, signatur, objekt, gesperrt_bis, versiegelt_am);
end $$;

/** Einmaliges Nachtragen für Glieder aus der Zeit vor der sofortigen Versiegelung. Nur der Dienst (Eigentümer-Rolle). */
create function rebell.archiv_anker_nachtragen(mandant uuid, glied bigint, schluessel text, oeffentlich text, signatur text, objekt text, gesperrt_bis date, versiegelt_am text)
returns void
language plpgsql security definer set search_path = rebell, pg_temp as $$
begin
  insert into rebell.siegel_schluessel (id, oeffentlich) values (schluessel, oeffentlich) on conflict (id) do nothing;
  insert into rebell.archiv_anker (mandant_id, nr, schluessel, signatur, objekt, gesperrt_bis, versiegelt_am, nachgetragen)
  values (mandant, glied, schluessel, signatur, objekt, gesperrt_bis, versiegelt_am, true);
end $$;

revoke execute on function rebell.archiv_neue_glieder() from public;
revoke execute on function rebell.archiv_anker_eintragen(bigint, text, text, text, text, date, text) from public;
revoke execute on function rebell.archiv_anker_nachtragen(uuid, bigint, text, text, text, text, date, text) from public, rebell_app;
grant execute on function rebell.archiv_neue_glieder(), rebell.archiv_anker_eintragen(bigint, text, text, text, text, date, text) to rebell_app;

-- ---------------------------------------------------------------------------
-- Ganz oder gar nicht: beim Abschluss der Transaktion muss jedes neue Glied seinen Anker haben
-- ---------------------------------------------------------------------------
create function rebell.archiv_anker_pflicht() returns trigger
language plpgsql security definer set search_path = rebell, pg_temp as $$
begin
  if not exists (select 1 from rebell.archiv_anker a where a.mandant_id = new.mandant_id and a.nr = new.nr) then
    perform rebell.fehler('versiegelung_fehler', 'Glied ' || new.nr || ' ohne Siegel');
  end if;
  return null;
end $$;
create constraint trigger archiv_anker_pflicht after insert on rebell.archiv_kette
  deferrable initially deferred for each row execute function rebell.archiv_anker_pflicht();

-- Das tägliche Siegel entfällt: es entstehen keine neuen Siegel-Glieder mehr
drop function rebell.archiv_siegel_eintragen(uuid, bigint, text, date, text, text);
