# Sprint 5: Einstellung-Unternehmen

Stand 12.12.2026 · Inhalt von Reto bestimmt (12.12.2026) · Abnahme durch Reto offen

| | |
| --- | --- |
| Sprint-Ziel | Alle Felder, die bei der Registrierung zur Verfügung standen, sind danach sichtbar und änderbar: die Unternehmensfelder unter «Einstellungen › Unternehmen», die persönlichen Felder auf der neuen Seite «Profil». |
| Ablauf | Reto sagt, was gemacht wird; Vorschlag; Runden mit Verbesserungen; erst Retos Ok schliesst den Sprint ab. |
| Daten | Nur Testdaten |

## Umfang

| Feld der Registrierung | Wo | Änderbar |
| --- | --- | --- |
| Unternehmen, Rechtsform, Strasse, Strasse Nr., PLZ, Ort, Land | Einstellungen › Unternehmen (neben UID, MWST-Nummer, MWST-Methode) | Ja, vom Inhaber |
| Vorname, Name | Profil (oben rechts unter dem Namen) | Ja, von der Person selbst |
| E-Mail-Adresse | Profil | Ja, mit Passwort und Bestätigung über einen Link an die neue Adresse |
| Passwort | Anmeldeseite, «Passwort vergessen?» (Sprint 3) | unverändert |

Gebaut nach dem Grundsatz API-MCP-First:

- **REST:** `PATCH /v1/unternehmen/{id}` nimmt neu Rechtsform und Adresse an. Neu `GET` und `PUT /v1/profil`, `POST /v1/profil/email`, `POST /v1/profil/email/bestaetigen`.
- **GraphQL (lesend):** `unternehmen` liefert Adresse, UID und MWST-Nummer; neu `profil`.
- **MCP:** neu `unternehmen_aendern`, `profil_abrufen`, `profil_aendern`.
- **Oberfläche:** Seite «Einstellungen › Unternehmen» erweitert; neue Seiten «Profil» und «Neue E-Mail-Adresse bestätigt»; Menupunkt «Profil» unter dem Benutzernamen.
- **Datenbank:** Migration `0013_profil.sql` (Vorname und Name beim Benutzer, Tabelle `email_wechsel`, Funktionen für Profil und E-Mail-Wechsel).

## Entscheide

Von Reto (12.12.2026):

1. Vorname, Name und E-Mail-Adresse kommen auf eine eigene Seite «Profil», nicht auf die Seite des Unternehmens.
2. Die Rechtsform ist änderbar, ohne Sperre, auch nach Buchungen.
3. Die E-Mail-Adresse ist änderbar; sie muss in Rebell einzigartig sein und wird erneut verifiziert.
4. Der Hinweistext zur MWST-Methode und zum Inhaber steht nicht mehr auf der Seite, sondern in der Dokumentation (`dokumentation/05-API-und-MCP.md`, Abschnitt «Regeln zu Unternehmen und Profil»; dazu In-App-Hilfe und Kundendokumentation).

Festlegungen von Claude, von Reto bei der Abnahme zu bestätigen:

1. **Rechtsform und Kontenplan.** Beim Wechsel der Rechtsform bleibt der Kontenplan bestehen. Konten der neuen Rechtsform aus dem schlanken Kontenplan, die noch fehlen, werden ergänzt. Nichts wird gelöscht oder umbenannt (Konto 2800 behält seine Bezeichnung). Die Bilanz richtet sich nach der neuen Rechtsform.
2. **Passwort für den E-Mail-Wechsel.** Die Änderung der E-Mail-Adresse verlangt das aktuelle Passwort, höchstens fünf Versuche in zehn Minuten, und geht nur in der Oberfläche (nicht über MCP oder API-Schlüssel). Grund: Wer die Adresse ändern kann, kann über «Passwort vergessen» das Konto übernehmen.
3. **Bis zur Bestätigung gilt die alte Adresse.** Der Link geht an die neue Adresse, gilt 24 Stunden und nur einmal; ein neuer Auftrag ersetzt den alten. Die Sitzung bleibt bestehen. An die bisherige Adresse geht nach dem Wechsel ein Hinweis.
4. **Vergebene Adresse.** Die Seite antwortet gleich wie bei einer freien Adresse (wie bei der Registrierung), damit niemand herausfinden kann, wer ein Konto hat. Die Inhaberin der Adresse erhält einen Hinweis; gewechselt wird nicht.
5. **Bestehende Konten ohne Registrierung** (z. B. Testmandant) haben nur einen Anzeigenamen. Das Profil schlägt Vorname und Name daraus vor; getrennt gespeichert werden sie beim ersten Speichern.
6. **Adresse wird Pflicht beim Speichern.** Unternehmen ohne Adresse (vor Sprint 3 angelegt) müssen sie beim nächsten Speichern der Seite erfassen.

Technologie-Stack unverändert: keine neue Bibliothek, kein neuer Dienst. Die E-Mails gehen über den bestehenden Versand (nodemailer, Brevo).

## Nachweis

- Datenbank: `packages/db/src/profil.test.ts` (4 Tests, Mandantentrennung und Rechte direkt gegen PostgreSQL).
- API: `packages/api/src/api.test.ts` (4 neue Tests: Unternehmen ändern, Rechte, Rechtsform nach Buchungen, Profil über REST und GraphQL), `packages/api/src/profil.test.ts` (6 Tests zum E-Mail-Wechsel), `packages/api/src/mcp.test.ts` (neue Werkzeuge).
- Oberfläche: `packages/web/e2e/sprint5.spec.ts` (5 Abläufe im Browser gegen die echte API), `f6.spec.ts` angepasst.
- Bildschirmfotos: Projektdateien `phase3/sprint-05/`.

## Für das Ausrollen

1. Keine neuen Werte in der SOPS-Datei. Der E-Mail-Wechsel nutzt den bestehenden Versand (`SMTP_*`, Absender wie bei der Registrierung).
2. Die Migration `0013_profil.sql` wendet der Container `api-test` beim Start selbst an.

## Checkliste vor Abschluss

- [ ] Technologie-Stack: unverändert (geprüft; `dokumentation/01-Technologie-Stack.md` nur im Wortlaut der Zeile «E-Mail» ergänzt)
- [ ] `dokumentation/`: `03-Datenmodell.md` (Unternehmen mit Adresse, Benutzer mit Vorname und Name, neue Tabelle `email_wechsel`), `05-API-und-MCP.md` (Endpunkte, GraphQL, MCP-Werkzeuge, neuer Abschnitt «Regeln zu Unternehmen und Profil»), `02-Infrastruktur.md` und `01-Technologie-Stack.md` (E-Mail-Versand nennt den Wechsel der E-Mail-Adresse); `00-Grundlegendes.md`, `04-Admin-Panel.md`, `README.md` geprüft, keine Änderung nötig
- [ ] `docs/`: `docs/kunden/erste-schritte.md` (Abschnitt «Angaben zum Unternehmen und zu dir ändern»), `docs/support/wissensbasis.md` (Abschnitt «Unternehmen, Profil und E-Mail-Adresse»), `docs/InApp/einstellungen-unternehmen.md` (neu geschrieben), `docs/InApp/profil.md` und `docs/InApp/profil-email-bestaetigen.md` (neu), `docs/InApp/rahmen.md` und `docs/InApp/README.md` (Menupunkt «Profil»)
- [ ] `sprints/`: dieses Dokument

## Offenes

- Auf der Testumgebung ausrollen und von Reto prüfen lassen; echte Zustellung der Bestätigungsmail über Brevo ist erst dort nachweisbar.
- Die Seite «Unternehmen einrichten» (erstes Anmelden) fragt die Rechtsform weiterhin ab; sie liesse sich dort jetzt weglassen, weil sie in den Einstellungen änderbar ist.
- Die In-App-Hilfe ist geschrieben, aber noch nicht in die Oberfläche eingebunden (wie bisher).
