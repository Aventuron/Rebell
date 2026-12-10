-- MWST-Sätze der ESTV (F2). Stand geprüft am 6.12.2026 auf https://www.estv.admin.ch/de/mwst-steuersaetze-schweiz
-- (Seite aktualisiert am 27.11.2026): seit 1.1.2024 8,1 / 2,6 / 3,8 %, keine spätere Änderung angekündigt.
-- Neue Sätze nur als neue Zeile mit "gültig ab" ergänzen, nie überschreiben.
insert into rebell.mwst_satz (satzart, gueltig_ab, prozent, quelle) values
  ('normal',       '2018-01-01', 7.7, 'ESTV, Sätze 2018 bis 2023'),
  ('reduziert',    '2018-01-01', 2.5, 'ESTV, Sätze 2018 bis 2023'),
  ('beherbergung', '2018-01-01', 3.7, 'ESTV, Sätze 2018 bis 2023'),
  ('normal',       '2024-01-01', 8.1, 'ESTV, Sätze ab 1.1.2024'),
  ('reduziert',    '2024-01-01', 2.6, 'ESTV, Sätze ab 1.1.2024'),
  ('beherbergung', '2024-01-01', 3.8, 'ESTV, Sätze ab 1.1.2024');
