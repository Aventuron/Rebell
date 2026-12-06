# PostgreSQL 18 mit pgBackRest fuer fortlaufende Sicherung in den Object Storage.
# Version vor dem Ausrollen pruefen und hier fixieren.
FROM postgres:18-bookworm

RUN apt-get update \
 && apt-get install -y --no-install-recommends pgbackrest ca-certificates \
 && rm -rf /var/lib/apt/lists/* \
 && mkdir -p /var/log/pgbackrest /var/lib/pgbackrest /var/spool/pgbackrest \
 && chown -R postgres:postgres /var/log/pgbackrest /var/lib/pgbackrest /var/spool/pgbackrest

COPY pgbackrest.conf /etc/pgbackrest/pgbackrest.conf
COPY postgresql.rebell.conf /etc/postgresql/postgresql.rebell.conf
COPY initdb/ /docker-entrypoint-initdb.d/
