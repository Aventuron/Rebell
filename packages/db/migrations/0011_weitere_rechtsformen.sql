-- Rebell, Migration 0011: Rechtsform «Andere» (Ergänzung Reto 10.12.2026)
-- «Andere» wird überall wie eine GmbH behandelt (Kontenplan und Bilanzgliederung der Kapitalgesellschaft).
-- Nur die Einzelfirma weicht ab.

alter table rebell.unternehmen drop constraint unternehmen_rechtsform_check;
alter table rebell.unternehmen add constraint unternehmen_rechtsform_check check (rechtsform in
  ('einzelfirma', 'gmbh', 'ag', 'andere'));

alter table rebell.registrierung drop constraint registrierung_rechtsform_check;
alter table rebell.registrierung add constraint registrierung_rechtsform_check check (rechtsform in
  ('einzelfirma', 'gmbh', 'ag', 'andere'));
