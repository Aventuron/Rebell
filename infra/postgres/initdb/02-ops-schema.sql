-- Betriebs-Schema: Kennzeichen fuer den Wiederherstellungstest und Rolle fuers Monitoring.
CREATE EXTENSION IF NOT EXISTS pg_stat_statements;

CREATE SCHEMA IF NOT EXISTS ops;

-- Vor jeder Sicherung schreibt backup.sh eine Zeile; der Wiederherstellungstest
-- prueft, dass die juengste Zeile in der wiederhergestellten Datenbank steht.
CREATE TABLE IF NOT EXISTS ops.restore_marker (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  token       text        NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);

-- Lesende Rolle fuer postgres_exporter (Passwort setzt init-monitoring.sh aus der Umgebung)
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'monitoring') THEN
    CREATE ROLE monitoring LOGIN;
  END IF;
END $$;
GRANT pg_monitor TO monitoring;
