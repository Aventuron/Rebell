#!/bin/bash
# Bindet die Rebell-Einstellungen in die von initdb erzeugte postgresql.conf ein.
set -euo pipefail
echo "include '/etc/postgresql/postgresql.rebell.conf'" >> "$PGDATA/postgresql.conf"
