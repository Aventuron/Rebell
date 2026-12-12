-- Sprint 7 «Kontenplan»
-- Regeln zum Kontenplan, von der Datenbank erzwungen (Entscheide Reto, 12.12.2026):
--   * MWST je Konto hat drei Werte: ja (MWST-Code Pflicht), nein (MWST-Code nicht erlaubt), optional.
--     Ersetzt die Spalte mwst_pflicht: bisher Pflicht wird «ja», alles andere «optional».
--   * Bebucht ist ein Konto, sobald eine Buchungszeile es nennt (auch Entwurf oder storniert).
--     Bebucht: Nummer und Art fest, nicht löschbar.
--   * Gesperrt: keine Änderung ausser Aktivieren, kein Löschen, keine neuen Buchungszeilen.
--   * Systemkonten (Sammelkonten Debitoren/Kreditoren, Konten hinter aktiven MWST-Codes): weder sperren noch löschen.

-- ---------------------------------------------------------------------------
-- MWST: ja, nein, optional
-- ---------------------------------------------------------------------------
alter table rebell.konto add column mwst text not null default 'optional' check (mwst in ('ja', 'nein', 'optional'));

do $$
begin
  perform set_config('rebell.absender_typ', 'system', true);
  perform set_config('rebell.absender_id', 'migration', true);
  perform set_config('rebell.weg', 'system', true);
  update rebell.konto set mwst = 'ja' where mwst_pflicht;
end $$;

alter table rebell.konto drop column mwst_pflicht;
-- Ein Konto ohne MWST hat auch keinen vorgeschlagenen MWST-Code
alter table rebell.konto add constraint konto_mwst_nein_ohne_code check (mwst <> 'nein' or mwst_code_id is null);

-- Beim Buchen: «ja» verlangt auf jeder Zeile des Kontos einen MWST-Code, «nein» lehnt ihn ab. Nur bei Unternehmen,
-- die mit MWST abrechnen. Ein Storno übernimmt die Codes der Originalbuchung und ist ausgenommen; ebenso die
-- Steuerzeile selbst (mwst_bezug_zeile), die den Code der Bezugszeile trägt.
create or replace function rebell.buchung_mwst_pflicht() returns trigger
language plpgsql security definer set search_path = rebell, pg_temp as $$
declare
  konto text;
begin
  if old.status = 'entwurf' and new.status = 'gebucht' and new.storno_von is null
     and exists (select 1 from rebell.unternehmen u where u.id = new.unternehmen_id and u.mwst_methode <> 'keine') then
    select k.nummer into konto
      from rebell.buchungszeile z join rebell.konto k on k.id = z.konto_id
      where z.buchung_id = new.id and k.mwst = 'ja' and z.mwst_code_id is null
      order by z.zeile limit 1;
    if konto is not null then
      perform rebell.fehler('mwst_code_fehlt', 'Konto ' || konto);
    end if;
    select k.nummer into konto
      from rebell.buchungszeile z join rebell.konto k on k.id = z.konto_id
      where z.buchung_id = new.id and k.mwst = 'nein' and z.mwst_code_id is not null and z.mwst_bezug_zeile is null
      order by z.zeile limit 1;
    if konto is not null then
      perform rebell.fehler('mwst_code_nicht_erlaubt', 'Konto ' || konto);
    end if;
  end if;
  return new;
end $$;

-- ---------------------------------------------------------------------------
-- Konto: bebucht, Systemkonto
-- ---------------------------------------------------------------------------
create function rebell.konto_bebucht(k_id uuid) returns boolean
language sql stable security definer set search_path = rebell, pg_temp as $$
  select exists (select 1 from rebell.buchungszeile where konto_id = k_id)
$$;

-- Sammelkonto oder Konto, auf das ein MWST-Code bucht. nur_aktive: gesperrte MWST-Codes zählen nicht.
create function rebell.konto_systemkonto(k_id uuid, nur_aktive boolean default true) returns boolean
language sql stable security definer set search_path = rebell, pg_temp as $$
  select exists (select 1 from rebell.konto where id = k_id and sammelkonto is not null)
      or exists (select 1 from rebell.mwst_code where konto_id = k_id and (not nur_aktive or not gesperrt))
$$;

create or replace function rebell.konto_regeln() returns trigger
language plpgsql security definer set search_path = rebell, pg_temp as $$
begin
  if tg_op = 'DELETE' then
    -- Mit dem ganzen Unternehmen (z. B. abgelehnte Registrierung) gehen auch die Konten
    if not exists (select 1 from rebell.unternehmen where id = old.unternehmen_id) then
      return old;
    end if;
    if old.gesperrt then
      perform rebell.fehler('konto_gesperrt', old.nummer);
    end if;
    if rebell.konto_systemkonto(old.id, false) then
      perform rebell.fehler('konto_systemkonto', old.nummer);
    end if;
    if rebell.konto_bebucht(old.id) then
      perform rebell.fehler('konto_bebucht', old.nummer);
    end if;
    return old;
  end if;

  if old.gesperrt then
    -- Gesperrt: nur aktivieren, sonst nichts
    if new.gesperrt or (to_jsonb(new) - 'gesperrt') is distinct from (to_jsonb(old) - 'gesperrt') then
      perform rebell.fehler('konto_gesperrt', old.nummer);
    end if;
    return new;
  end if;
  if new.gesperrt and rebell.konto_systemkonto(old.id) then
    perform rebell.fehler('konto_systemkonto', old.nummer);
  end if;
  if (new.nummer <> old.nummer or new.art <> old.art) and rebell.konto_bebucht(old.id) then
    perform rebell.fehler('konto_bebucht', old.nummer);
  end if;
  if new.unternehmen_id <> old.unternehmen_id or new.mandant_id <> old.mandant_id
     or new.sammelkonto is distinct from old.sammelkonto or new.waehrung <> old.waehrung then
    perform rebell.fehler('stammdaten_unveraenderbar', 'Konto ' || old.nummer);
  end if;
  return new;
end $$;

drop trigger konto_regeln on rebell.konto;
create trigger konto_regeln before update or delete on rebell.konto
  for each row execute function rebell.konto_regeln();

-- ---------------------------------------------------------------------------
-- Buchungszeile: kein gesperrtes Konto, auch nicht im Entwurf
-- ---------------------------------------------------------------------------
create function rebell.buchungszeile_konto_gesperrt() returns trigger
language plpgsql security definer set search_path = rebell, pg_temp as $$
declare
  nr text;
begin
  select nummer into nr from rebell.konto where id = new.konto_id and gesperrt;
  if nr is not null then
    perform rebell.fehler('konto_gesperrt', nr);
  end if;
  return new;
end $$;

create trigger buchungszeile_konto_gesperrt before insert or update of konto_id on rebell.buchungszeile
  for each row execute function rebell.buchungszeile_konto_gesperrt();
