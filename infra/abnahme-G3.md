# Abnahme Phase 2 (Gate G3)

Stand 6.12.2026 · Server `rebell-dev` (Hetzner CPX32, Helsinki, 5.222.74.235)

| Kriterium (Projektplan) | Ergebnis |
| --- | --- |
| Entwicklungs- und Testumgebung läuft | Erfüllt. Test und Beta in getrennten Containern, Netzen und Datenbanken; https://test.rebell.alpaca-consulting.ch und https://beta.rebell.alpaca-consulting.ch mit gültigem Let's-Encrypt-Zertifikat |
| Datenbank, Object Storage, Backups | Erfüllt. PostgreSQL 18; pgBackRest verschlüsselt (AES-256) nach Falkenstein, WAL laufend; Objektsperre Compliance 14 Tage (nachgewiesen am Objekt `backup.manifest`, gesperrt bis 20.12.2026); Hetzner Backups täglich |
| Wiederherstellung aus Backup erfolgreich getestet | Erfüllt. 6.12.2026, Skript `restore-test.sh`: test aus Vollsicherung 20261206-123008F in 38 s, beta aus Differenzsicherung 20261206-123015F_20261206-123024D in 37 s; Kennzeichen und Testtabelle `g3_probe` vorhanden. Wöchentlich automatisch (sonntags 05:00) |
| Monitoring meldet | Teilweise. Prometheus erfasst Server, Container, beide Datenbanken, Sicherungen und Wiederherstellungstests; 9 Alarmregeln aktiv. Versand an eine Person fehlt (Entscheid Reto 6.12.: vorerst keine Alarme) |
| Build-Pipeline mit Lizenzprüfung | Erfüllt. GitHub Actions: Shellcheck, Compose, Image-Build, SBOM mit Sperre für AGPL/GPL/SSPL; Dependabot |
| Zugang zur Anthropic-API | Offen. Schlüssel noch nicht hinterlegt (`ANTHROPIC_API_KEY` leer), nötig ab Sprint 1 |
| Sicherheit | SSH nur mit Schlüssel (claude-rebell, Retos Schlüssel), Hetzner Firewall und ufw, fail2ban, automatische Sicherheits-Updates, interne Oberflächen nur über SSH-Tunnel, Geheimnisse mit SOPS/age |

Zeitplan: Sicherung täglich 02:00 (sonntags voll), Wiederherstellungstest sonntags 05:00, je für test und beta.

Kosten (Schätzung, exkl. MWST): CPX32 mit Backups und IPv4 rund USD 43, Object Storage rund EUR 5 pro Monat.
