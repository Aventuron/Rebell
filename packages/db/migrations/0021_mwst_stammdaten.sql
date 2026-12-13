-- Sprint 11 «Mehrwertsteuer» (Entscheide Reto vom 13.12.2026)
-- MWST-Codes werden Stammdaten, die der Inhaber pflegt (Stammdaten › Mehrwertsteuer):
--   * Der Satz steht fest am Code (bisher: Satzart, Satz nach Datum aus rebell.mwst_satz).
--   * Typ: umsatzsteuer, vorsteuer, bezugsteuer, andere (bisher neun Arten).
--   * Betragsart: inklusive (erfasster Betrag enthält die Steuer), exklusive (Steuer kommt dazu),
--     steuerbetrag (der Betrag ist die Steuer), ohne (beim Buchen wird keine Steuer gerechnet: Saldosteuersatz
--     und die bisherigen Codes).
--   * Ziffer 1 und Ziffer 2 des Abrechnungsformulars, Gültig von und Gültig bis.
--   * Zwei Hauptbuchkonten je Code (Reto, 13.12.2026): Umsatzsteuerkonto und Vorsteuerkonto. Umsatzsteuer-Codes haben
--     nur das erste, Vorsteuer-Codes nur das zweite, «andere» eines von beiden.
--   * Typ bezugsteuer: geschuldete Steuer auf dem Umsatzsteuerkonto (Ziffer 1), Gegenseite als Vorsteuer auf dem
--     Vorsteuerkonto (Ziffer 2) oder, ohne Vorsteuerkonto, auf dem Konto der Zeile.
-- Die bisherigen Codes werden ersetzt: Alle Unternehmen erhalten die neue Vorgabe; alte Codes ohne Buchungszeile
-- werden gelöscht, alte mit Buchungszeile bleiben gesperrt. Bestehende Buchungen bleiben unverändert.
-- Beim Buchen rechnet die Anwendung die Steuer aus dem Code; die Buchungszeile merkt sich den erfassten Betrag und
-- den gerechneten Steuerbetrag (der gebuchte darf abweichen).

alter table rebell.mwst_code
  add column satz numeric(5, 2),
  add column typ text,
  add column betragsart text,
  add column ziffer_1 text,
  add column ziffer_2 text,
  add column gueltig_von date,
  add column gueltig_bis date,
  add column vorsteuer_konto_id uuid;
alter table rebell.mwst_code rename column konto_id to umsatzsteuer_konto_id;

alter table rebell.buchungszeile
  add column mwst_eingabe numeric(19, 2),
  add column mwst_gerechnet numeric(19, 2);

-- Vorgabe effektive Methode: Retos Tabelle vom 13.12.2026
create temp table mwst_vorgabe (
  methode text, kuerzel text, bezeichnung text, satz numeric, typ text, betragsart text, ust_konto text, vst_konto text,
  ziffer_1 text, ziffer_2 text, gesperrt boolean
) on commit drop;
insert into mwst_vorgabe values
  ('effektiv', 'V0', 'Von der Steuer befreite Leistungen, u.a. Exporte (220)', 0, 'umsatzsteuer', 'exklusive', '2200', null, '200', '220', false),
  ('effektiv', 'V0-E', 'Leistungen im Ausland (221)', 0, 'umsatzsteuer', 'exklusive', '2200', null, '200', '221', false),
  ('effektiv', 'V0-N', 'Nicht steuerbare Leistungen (230)', 0, 'umsatzsteuer', 'exklusive', '2200', null, '200', '230', false),
  ('effektiv', 'V81', 'Verkauf und Dienstleistungen 8.1%', 8.1, 'umsatzsteuer', 'inklusive', '2200', null, '200', '303', false),
  ('effektiv', 'V26', 'Verkauf und Dienstleistungen 2.6%', 2.6, 'umsatzsteuer', 'inklusive', '2200', null, '200', '313', false),
  ('effektiv', 'V38', 'Verkauf und Dienstleistungen 3.8%', 3.8, 'umsatzsteuer', 'inklusive', '2200', null, '200', '343', false),
  ('effektiv', 'VS81', 'Skonto Verkauf und Dienstleistungen 8.1%', 8.1, 'umsatzsteuer', 'inklusive', '2200', null, '235', '303', false),
  ('effektiv', 'VS26', 'Skonto Verkauf und Dienstleistungen 2.6%', 2.6, 'umsatzsteuer', 'inklusive', '2200', null, '235', '313', false),
  ('effektiv', 'VS38', 'Skonto Verkauf und Dienstleistungen 3.8%', 3.8, 'umsatzsteuer', 'inklusive', '2200', null, '235', '343', false),
  ('effektiv', 'B81', 'Bezugsteuer 8.1%', 8.1, 'bezugsteuer', 'exklusive', '2200', '1171', '383', '405', false),
  ('effektiv', 'MD0', 'Befreite Material- und Dienstleistungsaufwand', 0, 'vorsteuer', 'exklusive', null, '1170', null, null, false),
  ('effektiv', 'I0', 'Befreite Investition und Betriebsaufwand', 0, 'vorsteuer', 'exklusive', null, '1170', null, null, false),
  ('effektiv', 'MD81', 'Material- und Dienstleistungsaufwand 8.1%', 8.1, 'vorsteuer', 'inklusive', null, '1170', '400', null, false),
  ('effektiv', 'MD26', 'Material- und Dienstleistungsaufwand 2.6%', 2.6, 'vorsteuer', 'inklusive', null, '1170', '400', null, false),
  ('effektiv', 'MD38', 'Material- und Dienstleistungsaufwand 3.8%', 3.8, 'vorsteuer', 'inklusive', null, '1170', '400', null, false),
  ('effektiv', 'IB81', 'Investition und Betriebsaufwand 8.1%', 8.1, 'vorsteuer', 'inklusive', null, '1171', '405', null, false),
  ('effektiv', 'IB26', 'Investition und Betriebsaufwand 2.6%', 2.6, 'vorsteuer', 'inklusive', null, '1171', '405', null, false),
  ('effektiv', 'IB38', 'Investition und Betriebsaufwand 3.8%', 3.8, 'vorsteuer', 'inklusive', null, '1171', '405', null, false),
  ('effektiv', 'K81-A', 'Einlageentsteuerung 8.1% (410)', 8.1, 'vorsteuer', 'inklusive', null, '1171', '410', null, false),
  ('effektiv', 'K81-B', 'Vorsteuerkorrekturen 8.1% (415)', 8.1, 'vorsteuer', 'inklusive', null, '1171', '415', null, false),
  ('effektiv', 'K81-C', 'Vorsteuerkürzungen 8.1% (420)', 8.1, 'vorsteuer', 'inklusive', null, '1171', '420', null, false),
  ('effektiv', 'F1050', 'Steueranrechnung gemäss Formular Nr. 1050', 100, 'andere', 'steuerbetrag', null, '1171', '470', null, false),
  ('effektiv', 'F1055', 'Steueranrechnung gemäss Formular Nr. 1055', 100, 'andere', 'steuerbetrag', null, '1171', '471', null, false),
  ('effektiv', 'Z0-A', 'Subventionen, Tourismusabgaben, Entsorgungs- und Wasserwerkbeiträge (Bst. a-c)', 0, 'andere', 'exklusive', null, '1171', '900', null, false),
  ('effektiv', 'Z0', 'Spenden, Dividenden, Schadenersatz usw.', 0, 'andere', 'exklusive', null, '1171', '910', null, false),
  -- Saldosteuersatz: S1 und S2 bestehen schon und werden unten umgestellt; hier nur die übrigen
  ('saldo', 'B81', 'Bezugsteuer 8.1%', 8.1, 'bezugsteuer', 'exklusive', '2200', null, '383', null, false),
  ('saldo', 'V0', 'Von der Steuer befreite Leistungen, u.a. Exporte (220)', 0, 'umsatzsteuer', 'exklusive', '2200', null, '200', '220', false),
  ('saldo', 'V0-E', 'Leistungen im Ausland (221)', 0, 'umsatzsteuer', 'exklusive', '2200', null, '200', '221', false),
  ('saldo', 'V0-N', 'Nicht steuerbare Leistungen (230)', 0, 'umsatzsteuer', 'exklusive', '2200', null, '200', '230', false);

create temp table mwst_umschluesselung (alt text, neu text) on commit drop;
insert into mwst_umschluesselung values
  ('UN', 'V81'), ('UR', 'V26'), ('UB', 'V38'), ('VN', 'MD81'), ('VR', 'MD26'), ('VB', 'MD38'), ('IN', 'IB81'), ('IR', 'IB26'),
  ('BZ', 'B81'), ('PA', 'K81-B'), ('EV', 'K81-B'), ('EX', 'V0'), ('AU', 'V0-N');

-- Die Überführung ändert auch gesperrte Konten (Vorschlagscode); die Regeln des Kontenplans gelten für Benutzer, nicht hier.
alter table rebell.konto disable trigger konto_regeln;

do $$
begin
  perform set_config('rebell.absender_typ', 'system', true);
  perform set_config('rebell.absender_id', 'migration', true);
  perform set_config('rebell.weg', 'system', true);

  -- 1. Bisherige Codes in die neuen Spalten überführen (sie rechneten nie Steuer: Betragsart «ohne»)
  update rebell.mwst_code c set
    vorsteuer_konto_id = case when c.art in ('vorsteuer_material_dl', 'vorsteuer_investitionen', 'privatanteil', 'eigenverbrauch') then c.umsatzsteuer_konto_id end,
    umsatzsteuer_konto_id = case when c.art in ('vorsteuer_material_dl', 'vorsteuer_investitionen', 'privatanteil', 'eigenverbrauch') then null else c.umsatzsteuer_konto_id end,
    satz = coalesce(rebell.mwst_satz_am(c.satzart, current_date), 0),
    typ = case when c.art in ('vorsteuer_material_dl', 'vorsteuer_investitionen', 'privatanteil', 'eigenverbrauch') then 'vorsteuer' else 'umsatzsteuer' end,
    betragsart = 'ohne',
    ziffer_1 = c.ziffer;

  -- 2. Saldosteuersatz: S1 und S2 bleiben, gesperrt, bis der Inhaber den Satz einträgt
  update rebell.mwst_code c set ziffer_1 = '200', ziffer_2 = c.ziffer, gesperrt = true
    where c.art = 'saldosteuer';

  -- 3. Neue Vorgabe für jedes Unternehmen mit MWST (Konten nach Nummer; fehlt ein Hauptbuchkonto, entfällt der Code)
  insert into rebell.mwst_code (mandant_id, unternehmen_id, kuerzel, bezeichnung, art, satz, typ, betragsart, umsatzsteuer_konto_id, vorsteuer_konto_id,
                                ziffer_1, ziffer_2, gueltig_von, gesperrt)
    select u.mandant_id, u.id, v.kuerzel, jsonb_build_object('de', v.bezeichnung), 'umsatzsteuer', v.satz, v.typ, v.betragsart, k.id, g.id,
           v.ziffer_1, v.ziffer_2, date '2024-01-01', v.gesperrt
      from rebell.unternehmen u
      join mwst_vorgabe v on v.methode = u.mwst_methode
      left join rebell.konto k on k.unternehmen_id = u.id and k.nummer = v.ust_konto
      left join rebell.konto g on g.unternehmen_id = u.id and g.nummer = v.vst_konto
     where (v.ust_konto is null) = (k.id is null) and (v.vst_konto is null) = (g.id is null)
       and not exists (select 1 from rebell.mwst_code c where c.unternehmen_id = u.id and c.kuerzel = v.kuerzel);

  -- 4. Vorschlagscodes der Konten auf den entsprechenden neuen Code umstellen
  update rebell.konto k set mwst_code_id = n.id
    from rebell.mwst_code a
    join mwst_umschluesselung m on m.alt = a.kuerzel
    join rebell.mwst_code n on n.unternehmen_id = a.unternehmen_id and n.kuerzel = m.neu
   where k.mwst_code_id = a.id and a.art <> 'saldosteuer' and a.gueltig_von is null;
  update rebell.konto k set mwst_code_id = null
    from rebell.mwst_code a
   where k.mwst_code_id = a.id and a.gueltig_von is null and a.art <> 'saldosteuer';

  -- 5. Bisherige Codes: ohne Buchungszeile löschen, mit Buchungszeile sperren (neu angelegte haben gueltig_von)
  delete from rebell.mwst_code c
   where c.gueltig_von is null and c.art <> 'saldosteuer'
     and not exists (select 1 from rebell.buchungszeile z where z.mwst_code_id = c.id);
  update rebell.mwst_code c set gesperrt = true
   where c.gueltig_von is null and c.art <> 'saldosteuer';
end $$;

set constraints all immediate;
alter table rebell.konto enable trigger konto_regeln;

alter table rebell.mwst_code
  drop column art, drop column satzart, drop column saldo_satz_nr, drop column ziffer, drop column inklusive,
  alter column satz set not null,
  alter column typ set not null,
  alter column betragsart set not null,
  add constraint mwst_code_kuerzel_form check (kuerzel ~ '^[A-Z0-9][A-Z0-9-]{0,9}$'),
  add constraint mwst_code_satz check (satz >= 0 and satz <= 100),
  add constraint mwst_code_typ check (typ in ('umsatzsteuer', 'vorsteuer', 'bezugsteuer', 'andere')),
  add constraint mwst_code_betragsart check (betragsart in ('inklusive', 'exklusive', 'steuerbetrag', 'ohne')),
  add constraint mwst_code_ziffern check ((ziffer_1 is null or ziffer_1 ~ '^\d{3}$') and (ziffer_2 is null or ziffer_2 ~ '^\d{3}$')
),
  add constraint mwst_code_gueltigkeit check (gueltig_von is null or gueltig_bis is null or gueltig_von <= gueltig_bis),
  add constraint mwst_code_bezugsteuer check (typ <> 'bezugsteuer' or betragsart = 'exklusive'),
  -- Konten je Typ; bei den bisherigen Codes (Betragsart «ohne») darf das Konto fehlen
  add constraint mwst_code_konten check (
    (typ = 'umsatzsteuer' and vorsteuer_konto_id is null and (umsatzsteuer_konto_id is not null or betragsart = 'ohne'))
    or (typ = 'vorsteuer' and umsatzsteuer_konto_id is null and (vorsteuer_konto_id is not null or betragsart = 'ohne'))
    or (typ = 'bezugsteuer' and umsatzsteuer_konto_id is not null)
    or (typ = 'andere' and (umsatzsteuer_konto_id is null) <> (vorsteuer_konto_id is null))),
  add constraint mwst_code_vorsteuer_konto_fremd foreign key (unternehmen_id, vorsteuer_konto_id) references rebell.konto (unternehmen_id, id);

-- ---------------------------------------------------------------------------
-- Regeln zum MWST-Code
-- ---------------------------------------------------------------------------
-- Verwendet: eine Buchungszeile nennt den Code (auch im Entwurf und storniert), wie «bebucht» beim Konto
create function rebell.mwst_code_verwendet(c_id uuid) returns boolean
language sql stable security definer set search_path = rebell, pg_temp as $$
  select exists (select 1 from rebell.buchungszeile where mwst_code_id = c_id)
$$;

create function rebell.mwst_code_regeln() returns trigger
language plpgsql security definer set search_path = rebell, pg_temp as $$
declare
  nr text;
begin
  if tg_op = 'DELETE' then
    if not exists (select 1 from rebell.unternehmen where id = old.unternehmen_id) then
      return old;
    end if;
    if rebell.mwst_code_verwendet(old.id) then
      perform rebell.fehler('mwst_code_verwendet', old.kuerzel);
    end if;
    select nummer into nr from rebell.konto where mwst_code_id = old.id order by nummer limit 1;
    if nr is not null then
      perform rebell.fehler('mwst_code_verwendet', old.kuerzel || ': Vorschlag auf Konto ' || nr);
    end if;
    return old;
  end if;
  if new.unternehmen_id <> old.unternehmen_id or new.mandant_id <> old.mandant_id then
    perform rebell.fehler('stammdaten_unveraenderbar', 'MWST-Code ' || old.kuerzel);
  end if;
  if (new.kuerzel <> old.kuerzel or new.satz <> old.satz or new.typ <> old.typ or new.betragsart <> old.betragsart) and rebell.mwst_code_verwendet(old.id) then
    perform rebell.fehler('mwst_code_verwendet', old.kuerzel);
  end if;
  return new;
end $$;

create trigger mwst_code_regeln before update or delete on rebell.mwst_code
  for each row execute function rebell.mwst_code_regeln();

-- Systemkonto: Konto, auf das ein MWST-Code bucht (Umsatzsteuerkonto oder Vorsteuerkonto)
create or replace function rebell.konto_systemkonto(k_id uuid, nur_aktive boolean default true) returns boolean
language sql stable security definer set search_path = rebell, pg_temp as $$
  select exists (select 1 from rebell.mwst_code where (umsatzsteuer_konto_id = k_id or vorsteuer_konto_id = k_id) and (not nur_aktive or not gesperrt))
$$;

-- Beim Buchen: kein gesperrter Code und keiner ausserhalb seiner Gültigkeit (massgebend ist das Steuerdatum, ohne
-- eigene Angabe gleich dem Buchungsdatum). Ein Storno übernimmt die Codes der Originalbuchung und ist ausgenommen.
create function rebell.buchung_mwst_code() returns trigger
language plpgsql security definer set search_path = rebell, pg_temp as $$
declare
  code text;
begin
  if old.status = 'entwurf' and new.status = 'gebucht' and new.storno_von is null then
    select c.kuerzel into code
      from rebell.buchungszeile z join rebell.mwst_code c on c.id = z.mwst_code_id
      where z.buchung_id = new.id and c.gesperrt
      order by z.zeile limit 1;
    if code is not null then
      perform rebell.fehler('mwst_code_gesperrt', code);
    end if;
    select c.kuerzel into code
      from rebell.buchungszeile z join rebell.mwst_code c on c.id = z.mwst_code_id
      where z.buchung_id = new.id
        and ((c.gueltig_von is not null and new.steuerdatum < c.gueltig_von) or (c.gueltig_bis is not null and new.steuerdatum > c.gueltig_bis))
      order by z.zeile limit 1;
    if code is not null then
      perform rebell.fehler('mwst_code_nicht_gueltig', code || ' am ' || to_char(new.steuerdatum, 'DD.MM.YYYY'));
    end if;
  end if;
  return new;
end $$;

create trigger buchung_regeln_mwst_code before update on rebell.buchung
  for each row execute function rebell.buchung_mwst_code();
