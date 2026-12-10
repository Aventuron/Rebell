-- Rebell, Migration 0008: Ergänzungen aus Retos früherem Schema Buha (Intent F10, bestätigt von Reto am 10.12.2026)
--
--   * Buchung: Belegdatum und Steuerdatum neben dem Buchungsdatum; beide standardmässig gleich dem Buchungsdatum.
--     Die Periode richtet sich weiter nach dem Buchungsdatum. Nach dem Buchen unveränderbar (wie die übrige Buchung).
--   * Zahlungsbedingungen pro Unternehmen: Tage netto, bis zu zwei Skontostufen, Vorauszahlung, Raten (Summe 100 %).
--   * Geschäftspartner-Rolle: Zahlungsbedingung als Kunde und als Lieferant, Mahnsperre.
--   * Konto: MWST-Pflicht; beim Buchen von der Datenbank erzwungen (nur bei Unternehmen mit MWST).

-- ---------------------------------------------------------------------------
-- Buchung: Belegdatum und Steuerdatum
-- ---------------------------------------------------------------------------
alter table rebell.buchung
  add column belegdatum date,
  add column steuerdatum date;

-- Bestehende Buchungen: beide gleich dem Buchungsdatum. Die Regeln für gebuchte Buchungen gelten auch für die
-- Migration; sie werden dafür kurz ausgesetzt (nur hier, in der Transaktion der Migration).
alter table rebell.buchung disable trigger user;
update rebell.buchung set belegdatum = datum, steuerdatum = datum;
alter table rebell.buchung enable trigger user;

alter table rebell.buchung
  alter column belegdatum set not null,
  alter column steuerdatum set not null;

-- Standard: gleich dem Buchungsdatum. Läuft vor buchung_regeln (Reihenfolge nach Name).
create function rebell.buchung_daten() returns trigger
language plpgsql as $$
begin
  new.belegdatum := coalesce(new.belegdatum, new.datum);
  new.steuerdatum := coalesce(new.steuerdatum, new.datum);
  return new;
end $$;
create trigger buchung_daten before insert on rebell.buchung
  for each row execute function rebell.buchung_daten();

create index buchung_steuerdatum on rebell.buchung (unternehmen_id, steuerdatum);

-- ---------------------------------------------------------------------------
-- Zahlungsbedingungen
-- ---------------------------------------------------------------------------
create table rebell.zahlungsbedingung (
  id uuid primary key default gen_random_uuid(),
  mandant_id uuid not null,
  unternehmen_id uuid not null,
  kuerzel text not null check (kuerzel ~ '^[A-Za-z0-9._-]{1,20}$'),
  bezeichnung text not null check (length(trim(bezeichnung)) between 1 and 200),
  tage_netto smallint not null check (tage_netto between 0 and 365),
  skonto1_tage smallint check (skonto1_tage >= 0),
  skonto1_prozent numeric(5, 2) check (skonto1_prozent > 0 and skonto1_prozent < 100),
  skonto2_tage smallint,
  skonto2_prozent numeric(5, 2) check (skonto2_prozent > 0 and skonto2_prozent < 100),
  vorauszahlung boolean not null default false,
  aktiv boolean not null default true,
  erstellt_am timestamptz not null default now(),
  constraint zahlungsbedingung_kuerzel_eindeutig unique (unternehmen_id, kuerzel),
  unique (unternehmen_id, id),
  foreign key (mandant_id, unternehmen_id) references rebell.unternehmen (mandant_id, id),
  -- Tage und Prozent einer Stufe nur zusammen
  constraint zahlungsbedingung_skonto1 check ((skonto1_tage is null) = (skonto1_prozent is null)),
  constraint zahlungsbedingung_skonto2 check ((skonto2_tage is null) = (skonto2_prozent is null)),
  -- Stufe 2 nur mit Stufe 1, später und mit kleinerem Satz; Skonto innerhalb der Zahlungsfrist
  constraint zahlungsbedingung_skonto_stufen check (
    skonto2_tage is null or (skonto1_tage is not null and skonto2_tage > skonto1_tage and skonto2_prozent < skonto1_prozent)),
  constraint zahlungsbedingung_skonto_frist check (coalesce(skonto2_tage, skonto1_tage, 0) <= tage_netto),
  -- Vorauszahlung: fällig sofort, ohne Skonto
  constraint zahlungsbedingung_vorauszahlung check (not vorauszahlung or (tage_netto = 0 and skonto1_tage is null))
);

create table rebell.zahlungsbedingung_rate (
  id uuid primary key default gen_random_uuid(),
  mandant_id uuid not null,
  unternehmen_id uuid not null,
  zahlungsbedingung_id uuid not null,
  nr smallint not null check (nr between 1 and 12),
  prozent numeric(5, 2) not null check (prozent > 0 and prozent <= 100),
  tage smallint not null check (tage between 0 and 3650),
  unique (zahlungsbedingung_id, nr),
  foreign key (unternehmen_id, zahlungsbedingung_id) references rebell.zahlungsbedingung (unternehmen_id, id) on delete cascade
);

-- Raten: Summe genau 100 %, Nummern 1..n ohne Lücke, Fälligkeiten aufsteigend. Geprüft am Ende der Transaktion,
-- damit sich Raten als Ganzes ersetzen lassen.
create function rebell.raten_pruefen() returns trigger
language plpgsql security definer set search_path = rebell, pg_temp as $$
declare
  zb uuid := case when tg_op = 'DELETE' then old.zahlungsbedingung_id else new.zahlungsbedingung_id end;
  r record;
begin
  select count(*) as anzahl, coalesce(sum(prozent), 0) as summe, coalesce(max(nr), 0) as hoechste,
         bool_and(tage_ok) as aufsteigend
    into r
    from (select nr, prozent, tage > coalesce(lag(tage) over (order by nr), -1) as tage_ok
          from rebell.zahlungsbedingung_rate where zahlungsbedingung_id = zb) x;
  if r.anzahl = 0 then
    return null;
  end if;
  if r.summe <> 100 then
    perform rebell.fehler('zahlungsbedingung_ungueltig', format('Raten ergeben %s %% statt 100 %%', r.summe));
  end if;
  if r.hoechste <> r.anzahl then
    perform rebell.fehler('zahlungsbedingung_ungueltig', 'Raten lückenlos ab 1 nummerieren');
  end if;
  if not r.aufsteigend then
    perform rebell.fehler('zahlungsbedingung_ungueltig', 'Fälligkeiten der Raten aufsteigend');
  end if;
  return null;
end $$;
create constraint trigger zahlungsbedingung_raten after insert or update or delete on rebell.zahlungsbedingung_rate
  deferrable initially deferred for each row execute function rebell.raten_pruefen();

-- ---------------------------------------------------------------------------
-- Geschäftspartner-Rolle: Zahlungsbedingungen und Mahnsperre
-- ---------------------------------------------------------------------------
alter table rebell.geschaeftspartner_rolle
  add column zahlungsbedingung_kunde_id uuid,
  add column zahlungsbedingung_lieferant_id uuid,
  add column mahnsperre boolean not null default false,
  add constraint geschaeftspartner_rolle_zb_kunde foreign key (unternehmen_id, zahlungsbedingung_kunde_id)
    references rebell.zahlungsbedingung (unternehmen_id, id),
  add constraint geschaeftspartner_rolle_zb_lieferant foreign key (unternehmen_id, zahlungsbedingung_lieferant_id)
    references rebell.zahlungsbedingung (unternehmen_id, id);

-- ---------------------------------------------------------------------------
-- Konto: MWST-Pflicht
-- ---------------------------------------------------------------------------
alter table rebell.konto add column mwst_pflicht boolean not null default false;

-- Beim Buchen: jede Zeile auf einem Konto mit MWST-Pflicht braucht einen MWST-Code, sofern das Unternehmen
-- mit MWST abrechnet. Ein Storno übernimmt die Codes der Originalbuchung und ist ausgenommen.
create function rebell.buchung_mwst_pflicht() returns trigger
language plpgsql security definer set search_path = rebell, pg_temp as $$
declare
  konto text;
begin
  if old.status = 'entwurf' and new.status = 'gebucht' and new.storno_von is null
     and exists (select 1 from rebell.unternehmen u where u.id = new.unternehmen_id and u.mwst_methode <> 'keine') then
    select k.nummer into konto
      from rebell.buchungszeile z join rebell.konto k on k.id = z.konto_id
      where z.buchung_id = new.id and k.mwst_pflicht and z.mwst_code_id is null
      order by z.zeile limit 1;
    if konto is not null then
      perform rebell.fehler('mwst_code_fehlt', 'Konto ' || konto);
    end if;
  end if;
  return new;
end $$;
create trigger buchung_regeln_mwst_pflicht before update on rebell.buchung
  for each row execute function rebell.buchung_mwst_pflicht();

-- ---------------------------------------------------------------------------
-- Protokoll (F4) und Rechte (F1)
-- ---------------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array['zahlungsbedingung', 'zahlungsbedingung_rate'] loop
    execute format('create trigger %I after insert or update or delete on rebell.%I
                    for each row execute function rebell.protokollieren()', t || '_protokoll', t);
    execute format('alter table rebell.%I enable row level security', t);
    execute format('alter table rebell.%I force row level security', t);
    execute format('create policy %I on rebell.%I for select
                    using (mandant_id = rebell.aktueller_mandant() and rebell.darf_lesen(unternehmen_id))', t || '_lesen', t);
    execute format('create policy %I on rebell.%I for insert
                    with check (mandant_id = rebell.aktueller_mandant() and rebell.darf_schreiben(unternehmen_id))', t || '_anlegen', t);
    execute format('create policy %I on rebell.%I for update
                    using (mandant_id = rebell.aktueller_mandant() and rebell.darf_schreiben(unternehmen_id))
                    with check (mandant_id = rebell.aktueller_mandant() and rebell.darf_schreiben(unternehmen_id))', t || '_aendern', t);
  end loop;
end $$;
-- Raten werden als Ganzes ersetzt; Zahlungsbedingungen selbst nur deaktiviert, nie gelöscht.
create policy zahlungsbedingung_rate_loeschen on rebell.zahlungsbedingung_rate for delete
  using (mandant_id = rebell.aktueller_mandant() and rebell.darf_schreiben(unternehmen_id));

grant select, insert, update on rebell.zahlungsbedingung to rebell_app;
grant select, insert, update, delete on rebell.zahlungsbedingung_rate to rebell_app;
