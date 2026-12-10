-- F8 Berichte: Buchungen eines Unternehmens nach Datum (Saldenliste, Bilanz, Erfolgsrechnung zu Stichtag oder Zeitraum)
create index buchung_unternehmen_datum on rebell.buchung (unternehmen_id, datum) where status <> 'entwurf';
