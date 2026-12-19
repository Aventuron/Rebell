-- Sprint 16 «Kreditoren & Agents»: Lieferantenrechnungen erfassen (Kreditoren › Buchung erfassen).
-- Entscheide Reto, 19.12.2026:
--   * PDF hochladen, Atomic-Agents lesen je Feld einen Wert mit Confidence und Fundstelle; alle gelesenen Werte bleiben gespeichert.
--   * Speichern erzeugt die Rechnung und einen Buchungsentwurf; Offene Posten folgen später.
--   * Auslesen über die Anthropic API nur, wenn der Inhaber es je Unternehmen einschaltet (Standard aus).
--   * Gleiche Rechnungsnummer beim gleichen Lieferanten wird abgelehnt.
--   * Eingangsliste mit Status; nur CHF wird gebucht.

-- ---------------------------------------------------------------------------
-- 1. Schalter je Unternehmen
-- ---------------------------------------------------------------------------
alter table rebell.unternehmen add column ki_auslesen_aktiv boolean not null default false;

-- ---------------------------------------------------------------------------
-- 2. Lieferantenrechnung: Eintrag der Eingangsliste, Werte der Maske, Verweis auf die Buchung
-- ---------------------------------------------------------------------------
create table rebell.lieferantenrechnung (
  id uuid primary key default gen_random_uuid(),
  mandant_id uuid not null,
  unternehmen_id uuid not null,
  -- leer: von Hand erfasst, ohne PDF
  beleg_id uuid,
  status text not null default 'bereit' check (status in ('wird_gelesen', 'bereit', 'erfasst', 'verworfen', 'fehler')),
  -- Grund bei Status «fehler»
  fehler text check (fehler is null or length(fehler) between 1 and 500),
  -- Nummer des letzten Leselaufs («Nochmals lesen» beginnt einen neuen)
  lauf integer not null default 0,
  lieferant_id uuid,
  typ text not null default 'rechnung' check (typ in ('rechnung', 'gutschrift')),
  rechnungsnummer text check (rechnungsnummer is null or length(trim(rechnungsnummer)) between 1 and 100),
  rechnungsreferenz text check (rechnungsreferenz is null or length(trim(rechnungsreferenz)) between 1 and 200),
  rechnungsdatum date,
  buchungsdatum date,
  waehrung text check (waehrung is null or waehrung ~ '^[A-Z]{3}$'),
  netto numeric(17, 2),
  brutto numeric(17, 2),
  zahlungsbedingung_id uuid,
  faellig_am date,
  iban text check (iban is null or rebell.iban_gueltig(iban)),
  zahlungsreferenz text check (zahlungsreferenz is null or length(trim(zahlungsreferenz)) between 1 and 100),
  kopftext text check (kopftext is null or length(kopftext) <= 200),
  -- Kontierungszeilen der Maske, solange die Rechnung nicht erfasst ist (danach gilt die Buchung)
  zeilen jsonb not null default '[]'::jsonb check (jsonb_typeof(zeilen) = 'array'),
  -- Inhalt des QR-Codes und Ergebnis des Abgleichs mit den Stammdaten beim Lesen
  qr jsonb,
  buchung_id uuid,
  hochgeladen_von text not null default coalesce(nullif(current_setting('rebell.absender_id', true), ''), '?'),
  hochgeladen_von_name text default nullif(current_setting('rebell.absender_name', true), ''),
  hochgeladen_am timestamptz not null default now(),
  lesen_seit timestamptz,
  erfasst_von text,
  erfasst_am timestamptz,
  unique (unternehmen_id, id),
  foreign key (mandant_id, unternehmen_id) references rebell.unternehmen (mandant_id, id),
  constraint lieferantenrechnung_beleg foreign key (unternehmen_id, beleg_id) references rebell.beleg (unternehmen_id, id),
  constraint lieferantenrechnung_lieferant foreign key (mandant_id, lieferant_id) references rebell.geschaeftspartner (mandant_id, id),
  constraint lieferantenrechnung_zahlungsbedingung foreign key (unternehmen_id, zahlungsbedingung_id) references rebell.zahlungsbedingung (unternehmen_id, id),
  constraint lieferantenrechnung_buchung foreign key (unternehmen_id, buchung_id) references rebell.buchung (unternehmen_id, id),
  constraint lieferantenrechnung_erfasst check (
    status <> 'erfasst'
    or (lieferant_id is not null and rechnungsnummer is not null and rechnungsdatum is not null and buchungsdatum is not null
        and buchung_id is not null and waehrung = 'CHF')
  )
);
create index lieferantenrechnung_liste on rebell.lieferantenrechnung (unternehmen_id, hochgeladen_am desc);
-- Gleiche Rechnungsnummer beim gleichen Lieferanten: nur einmal erfasst (Gross- und Kleinschreibung, Leerzeichen zählen nicht)
create unique index lieferantenrechnung_nummer_eindeutig
  on rebell.lieferantenrechnung (unternehmen_id, lieferant_id, (lower(regexp_replace(rechnungsnummer, '\s', '', 'g'))))
  where status = 'erfasst';
-- Dasselbe PDF steht nur einmal in der Eingangsliste (Verworfenes zählt nicht)
create unique index lieferantenrechnung_beleg_eindeutig
  on rebell.lieferantenrechnung (unternehmen_id, beleg_id) where beleg_id is not null and status <> 'verworfen';

create function rebell.lieferantenrechnung_regeln() returns trigger
language plpgsql security definer set search_path = rebell, pg_temp as $$
declare
  p record;
  wird_erfasst boolean;
begin
  if tg_op = 'UPDATE' then
    if new.unternehmen_id <> old.unternehmen_id or new.mandant_id <> old.mandant_id or new.beleg_id is distinct from old.beleg_id then
      perform rebell.fehler('stammdaten_unveraenderbar', 'Zuordnung der Rechnung');
    end if;
    -- Verworfen bleibt verworfen. Erfasst: nur der gelöschte Buchungsentwurf gibt die Rechnung wieder frei (Trigger unten).
    if old.status = 'verworfen' and to_jsonb(new) is distinct from to_jsonb(old) then
      perform rebell.fehler('rechnung_abgeschlossen', 'verworfen');
    end if;
    if old.status = 'erfasst' and pg_trigger_depth() = 1 and to_jsonb(new) is distinct from to_jsonb(old) then
      perform rebell.fehler('rechnung_abgeschlossen', 'erfasst');
    end if;
  end if;
  wird_erfasst := new.status = 'erfasst' and (tg_op = 'INSERT' or old.status <> 'erfasst');
  if new.status = 'wird_gelesen' and (tg_op = 'INSERT' or old.status <> 'wird_gelesen') then
    new.lesen_seit := now();
  end if;
  if new.lieferant_id is not null and (wird_erfasst or tg_op = 'INSERT' or new.lieferant_id is distinct from old.lieferant_id) then
    select g.unternehmen_id, g.nummer, r.lieferant, r.aktiv into p
      from rebell.geschaeftspartner g left join rebell.geschaeftspartner_rolle r on r.partner_id = g.id
      where g.id = new.lieferant_id;
    if p.unternehmen_id is distinct from new.unternehmen_id then
      perform rebell.fehler('bezug_fremd', 'Lieferant gehört einem anderen Unternehmen');
    end if;
    if wird_erfasst then
      if not coalesce(p.lieferant, false) then
        perform rebell.fehler('ungueltige_eingabe', 'Geschäftspartner ' || p.nummer || ' ist kein Lieferant');
      end if;
      if not coalesce(p.aktiv, false) then
        perform rebell.fehler('partner_gesperrt', p.nummer::text);
      end if;
    end if;
  end if;
  if wird_erfasst then
    new.erfasst_von := coalesce(nullif(current_setting('rebell.absender_id', true), ''), '?');
    new.erfasst_am := now();
  end if;
  return new;
end $$;
create trigger lieferantenrechnung_regeln before insert or update on rebell.lieferantenrechnung
  for each row execute function rebell.lieferantenrechnung_regeln();
create trigger lieferantenrechnung_protokoll after insert or update on rebell.lieferantenrechnung
  for each row execute function rebell.protokollieren();

-- Wird der Buchungsentwurf gelöscht, ist die Rechnung wieder «bereit zur Prüfung»
create function rebell.buchung_rechnung_freigeben() returns trigger
language plpgsql security definer set search_path = rebell, pg_temp as $$
begin
  update rebell.lieferantenrechnung
    set status = 'bereit', buchung_id = null, erfasst_von = null, erfasst_am = null
    where buchung_id = old.id;
  return old;
end $$;
create trigger buchung_rechnung_freigeben before delete on rebell.buchung
  for each row execute function rebell.buchung_rechnung_freigeben();

-- Das PDF der Rechnung wird mit dem Freigeben ein Beleg der Buchung (Glied der Prüfwert-Kette). Solange die Buchung
-- ein Entwurf ist, gehört es über die Rechnung dazu: so bleibt der Entwurf löschbar (eine Verknüpfung in der Kette
-- lässt sich nie mehr entfernen).
create function rebell.buchung_rechnung_beleg() returns trigger
language plpgsql security definer set search_path = rebell, pg_temp as $$
begin
  if old.status = 'entwurf' and new.status = 'gebucht' then
    insert into rebell.beleg_verknuepfung (mandant_id, unternehmen_id, beleg_id, buchung_id, aktion)
      select r.mandant_id, r.unternehmen_id, r.beleg_id, new.id, 'verknuepfen'
        from rebell.lieferantenrechnung r
        where r.buchung_id = new.id and r.beleg_id is not null
          and not exists (select 1 from rebell.beleg_buchung v where v.beleg_id = r.beleg_id and v.buchung_id = new.id);
  end if;
  return null;
end $$;
create trigger buchung_rechnung_beleg after update on rebell.buchung
  for each row execute function rebell.buchung_rechnung_beleg();

-- ---------------------------------------------------------------------------
-- 3. Lesungen: jeder gelesene Wert, nur anfügen
-- ---------------------------------------------------------------------------
drop function rebell.modell_aufruf_erfassen(jsonb);
create function rebell.modell_aufruf_erfassen(p jsonb) returns bigint
language plpgsql security definer set search_path = rebell, pg_temp as $$
declare
  neu bigint;
begin
  insert into rebell.modell_aufruf (mandant_id, unternehmen_id, agent, zweck, modell, anweisungen_version, eingabe_tokens,
                                    ausgabe_tokens, cache_tokens, kosten_usd, dauer_ms, ergebnis, fehler)
  values ((p ->> 'mandant_id')::uuid, (p ->> 'unternehmen_id')::uuid, p ->> 'agent', p ->> 'zweck', p ->> 'modell',
          p ->> 'anweisungen_version', coalesce((p ->> 'eingabe_tokens')::int, 0), coalesce((p ->> 'ausgabe_tokens')::int, 0),
          coalesce((p ->> 'cache_tokens')::int, 0), coalesce((p ->> 'kosten_usd')::numeric, 0),
          coalesce((p ->> 'dauer_ms')::int, 0), p ->> 'ergebnis', p ->> 'fehler')
  returning id into neu;
  return neu;
end $$;
grant execute on function rebell.modell_aufruf_erfassen(jsonb) to rebell_app;

create table rebell.rechnung_lesung (
  id bigint generated always as identity primary key,
  mandant_id uuid not null,
  unternehmen_id uuid not null,
  rechnung_id uuid not null,
  lauf integer not null,
  feld text not null check (length(feld) between 1 and 40),
  -- 1 bis n bei Positionsfeldern, sonst leer
  position integer check (position is null or position >= 1),
  -- laufende Nummer bei Mehrfachwerten (IBAN, MWST-Sätze)
  nr integer not null default 0 check (nr >= 0),
  -- leer: «nicht vorhanden»
  wert text check (wert is null or length(wert) <= 4000),
  wortlaut text check (wortlaut is null or length(wortlaut) <= 4000),
  seite integer check (seite is null or seite >= 1),
  quelle text not null check (quelle in ('agent', 'qr', 'gerechnet')),
  agent text,
  anweisungen_version text,
  confidence_agent text check (confidence_agent in ('tief', 'mittel', 'hoch', 'sehr_hoch')),
  confidence text check (confidence in ('tief', 'mittel', 'hoch', 'sehr_hoch')),
  grund text check (grund is null or length(grund) <= 1000),
  -- true: der Agent ist ausgefallen, das Feld wurde nicht gelesen (nichts wird erfunden)
  nicht_gelesen boolean not null default false,
  modell_aufruf_id bigint references rebell.modell_aufruf (id),
  erstellt_am timestamptz not null default now(),
  constraint rechnung_lesung_rechnung foreign key (unternehmen_id, rechnung_id) references rebell.lieferantenrechnung (unternehmen_id, id),
  foreign key (mandant_id, unternehmen_id) references rebell.unternehmen (mandant_id, id)
);
create index rechnung_lesung_rechnung_idx on rebell.rechnung_lesung (rechnung_id, lauf);
create trigger rechnung_lesung_unveraenderbar before update or delete on rebell.rechnung_lesung
  for each row execute function rebell.unveraenderbar('protokoll_unveraenderbar');

-- ---------------------------------------------------------------------------
-- 4. Rechte: wie die übrigen Buchhaltungsdaten, immer über das Unternehmen. Kein Löschen.
-- ---------------------------------------------------------------------------
alter table rebell.lieferantenrechnung enable row level security;
alter table rebell.lieferantenrechnung force row level security;
alter table rebell.rechnung_lesung enable row level security;
alter table rebell.rechnung_lesung force row level security;
do $$
declare
  t text;
begin
  foreach t in array array['lieferantenrechnung', 'rechnung_lesung'] loop
    execute format('create policy %I on rebell.%I for select
                    using (mandant_id = rebell.aktueller_mandant() and rebell.darf_lesen(unternehmen_id))', t || '_lesen', t);
    execute format('create policy %I on rebell.%I for insert
                    with check (mandant_id = rebell.aktueller_mandant() and rebell.darf_schreiben(unternehmen_id))', t || '_anlegen', t);
  end loop;
end $$;
create policy lieferantenrechnung_aendern on rebell.lieferantenrechnung for update
  using (mandant_id = rebell.aktueller_mandant() and rebell.darf_schreiben(unternehmen_id))
  with check (mandant_id = rebell.aktueller_mandant() and rebell.darf_schreiben(unternehmen_id));
grant select, insert, update on rebell.lieferantenrechnung to rebell_app;
grant select, insert on rebell.rechnung_lesung to rebell_app;

-- Nach einem Neustart des Dienstes: Rechnungen, deren Lesen unterbrochen wurde, als Fehler kennzeichnen («Nochmals lesen»)
create function rebell.rechnungen_lesen_abgebrochen(p_aelter_als interval default interval '0') returns integer
language plpgsql security definer set search_path = rebell, pg_temp as $$
declare
  anzahl integer;
begin
  perform set_config('rebell.absender_typ', 'system', true);
  perform set_config('rebell.absender_id', 'neustart', true);
  perform set_config('rebell.weg', 'system', true);
  update rebell.lieferantenrechnung
    set status = 'fehler', fehler = 'Das Lesen wurde unterbrochen. Bitte «Nochmals lesen».'
    where status = 'wird_gelesen' and coalesce(lesen_seit, hochgeladen_am) <= now() - p_aelter_als;
  get diagnostics anzahl = row_count;
  return anzahl;
end $$;
grant execute on function rebell.rechnungen_lesen_abgebrochen(interval) to rebell_app;
