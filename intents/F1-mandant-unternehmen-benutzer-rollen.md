# Intent F1: Mandant, Unternehmen, Benutzer und Rollen

- Fundament (Sprint 1, Release R0)
- Status: von Reto bestätigt (6.12.2026); abgenommen am 6.12.2026 (Sprint 1)
- Quelle: feinkonzept/02-Roadmap.md (Sprint 1), sprints/sprint-01.md

**Absicht.** Sandra und Leo führen mehrere Firmen in einem Zugang und bestimmen, wer was sehen und tun darf.

**Ergebnis.** Ein Mandant hat mehrere Unternehmen (Einzelfirma, GmbH, AG). Benutzer erhalten pro Unternehmen eine Rolle (Inhaber, Buchhalter, Lesend). Anmeldung mit Passwort und Zwei-Faktor (TOTP), API-Schlüssel pro Mandant mit Schalter "nur Entwürfe" oder "direkt buchen".

**Akzeptanzkriterien**
1. Ein Benutzer sieht über API, GraphQL und MCP in 100 % der Prüffälle nur Unternehmen, für die er eine Rolle hat.
2. Ein Zugriff auf einen fremden Mandanten scheitert auch dann, wenn der Programmcode die Prüfung vergisst (Test direkt gegen die Datenbank mit Row-Level Security).
3. Die Rolle "Lesend" kann in 100 % der Prüffälle nichts schreiben.
4. Ein neuer API-Schlüssel erzeugt standardmässig nur Entwürfe.

**Grenzen.** Kein Benutzer gehört zu zwei Mandanten. Treuhänder- und Revisorenzugang folgt in einem späteren Sprint (Roadmap-Paket 7). Zwei-Faktor ist ab Beta 2 Pflicht, in Sprint 1 einschaltbar.

**Fachregeln.** Keine buchhalterischen; Datenschutz: Passwörter nur als Hash, Schlüssel nie im Klartext gespeichert.

**Priorität.** Muss (R0).
