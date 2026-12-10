# Intent F11: Registrieren mit Genehmigung

- Kernablauf: Zugang (Grundlage für alle Kernabläufe)
- Zuständiger Agent: keiner
- Priorität: Muss (R1)
- Status: von Reto bestätigt (10.12.2026)
- Geprüfte Fachstände: DSG (Datenminimierung, Löschung); Feinkonzept 06 Admin-Panel (Zwei-Faktor, Protokoll)
- Sprint: 3 «Anmelden / Registrieren»

## Absicht
Reto will, dass sich neue Kunden selbst bei Rebell registrieren können. Solange Rebell im Aufbau ist, soll ein Super-Admin (vorerst Reto) jede Registrierung genehmigen, bevor das Konto benutzt werden kann.

## Ergebnis
- Auf der Anmeldeseite gibt es neu «Registrieren». Die Person gibt ein: Vorname, Name, E-Mail-Adresse, Passwort, Unternehmen, Rechtsform (Einzelfirma, GmbH, AG, Andere), Strasse, Strasse Nr., PLZ, Ort, Land.
- Die Person bekommt eine E-Mail mit einem Link und bestätigt damit ihre E-Mail-Adresse.
- Danach erscheint die Registrierung auf der neuen Super-Admin-Seite. Der Super-Admin genehmigt sie oder lehnt sie ab.
- Mit der Genehmigung entstehen der Mandant und das Unternehmen mit der angegebenen Adresse. Die Person ist dort Inhaberin und kann sich anmelden.
- Die bisherige Anmeldung (Passwort, Zwei-Faktor) bleibt, wie sie ist. Der Hinweis «Eingeladen, aber noch kein Konto?» ist von den Anmeldeseiten entfernt (Reto, 10.12.2026); Einladungen in ein bestehendes Unternehmen bekommen ihre Oberfläche in einem späteren Sprint.

## Akzeptanzkriterien
1. Alle elf Felder sind Pflicht. Das Passwort hat mindestens 12 Zeichen. Land ist eine Auswahlliste, vorbelegt mit «Schweiz». Bei Land Schweiz hat die PLZ vier Ziffern.
2. Nach dem Absenden geht innert einer Minute eine Bestätigungsmail an die Adresse. Der Link gilt 24 Stunden und nur einmal. Die Mail lässt sich neu anfordern.
3. Anmelden ist erst möglich, wenn beides erfüllt ist: E-Mail bestätigt und vom Super-Admin genehmigt. Vorher sagt die Anmeldeseite klar, was noch fehlt («E-Mail noch nicht bestätigt» oder «Wartet auf Genehmigung»).
4. Die Super-Admin-Seite zeigt nur Registrierungen mit bestätigter E-Mail, mit allen Angaben und dem Datum, die älteste zuoberst. Es gibt die Knöpfe «Genehmigen» und «Ablehnen» (Begründung freiwillig).
5. Nach «Genehmigen» bestehen Mandant, Unternehmen und Inhaber-Rolle, und die Person erhält eine Mail «Dein Konto ist freigeschaltet». Nach «Ablehnen» erhält sie eine Absage, und es entsteht nichts.
6. Bei jeder neuen, bestätigten Registrierung bekommt der Super-Admin eine Hinweis-Mail.
7. Die Super-Admin-Seite sehen nur Super-Admins, und nur mit eingeschaltetem Zwei-Faktor. Alle anderen erhalten «kein Zugriff». Dafür gibt es einen automatischen Test.
8. Jede Genehmigung und Ablehnung wird unveränderbar protokolliert (wer, wann, welche Registrierung, Begründung).
9. Eine bereits verwendete E-Mail-Adresse führt nicht zu einem zweiten Konto. Die Seite verrät dabei nicht, ob die Adresse schon registriert ist.
10. Genehmigen und Ablehnen sind auch über die API möglich (nur für Super-Admins), nicht über MCP.

## Grenzen
- Die Super-Admin-Seite kann in diesem Sprint nur genehmigen und ablehnen. Mandantenliste, Sperren und Weiteres kommen in späteren Sprints.
- Keine Passkeys, kein neues Aussehen der bestehenden Anmeldemaske.
- Keine Prüfung des Unternehmens gegen das Handelsregister (UID).
- Keine Abo-Wahl und keine Zahlung bei der Registrierung.
- Super-Admins werden nicht über die Oberfläche ernannt, sondern direkt auf dem Server eingetragen.
- Ein Super-Admin sieht keine Buchhaltungsdaten der Kunden.

## Fachregeln
- Datenschutz (DSG): Es werden nur die Angaben erhoben, die für die Eröffnung nötig sind. Abgelehnte und nie bestätigte Registrierungen werden nach 30 Tagen gelöscht.
- Vorgabe aus dem Feinkonzept (Admin-Panel): Betreiber-Funktionen nur mit Zwei-Faktor, jede Handlung protokolliert.

## Festlegungen (von Reto bestätigt, 10.12.2026)
1. Reihenfolge: zuerst E-Mail bestätigen, erst dann erscheint die Registrierung zur Genehmigung.
2. Mit der Genehmigung entsteht sofort ein eigener Mandant mit dem Unternehmen; der Kontenplan (vollständig oder schlank) wird beim ersten Anmelden gewählt.
6. Ergänzung Reto 10.12.2026: Die Rechtsform wird schon bei der Registrierung abgefragt (Pflichtfeld) und steht auf der Super-Admin-Seite.
7. Entscheid Reto 10.12.2026: Der Schritt «Einrichten» beim ersten Anmelden bleibt (Kontenplan, MWST, Geschäftsjahr). Die Frage erscheint auf jeder Seite ausser «Sicherheit», bis das Unternehmen eingerichtet ist.
8. Ergänzung Reto 10.12.2026: «Passwort vergessen». Die Person gibt ihre E-Mail-Adresse an und erhält einen Link (eine Stunde gültig, einmal verwendbar), über den sie ein neues Passwort setzt. Die Seite verrät nicht, ob es zur Adresse ein Konto gibt. Bisherige Sitzungen enden, Zwei-Faktor bleibt eingeschaltet.
9. Ergänzung Reto 10.12.2026: Rechtsform «Andere» zur Auswahl; sie wird überall wie eine GmbH behandelt (Migration 0011).
3. Reto ist der erste Super-Admin, mit seinem bestehenden Konto. Er schaltet dafür Zwei-Faktor ein.
4. Die Mails gehen über das bestehende Brevo-Konto, Absender z. B. noreply@alpaca-consulting.ch.
5. Löschfrist 30 Tage für abgelehnte und unbestätigte Registrierungen.

## Spezifikation (abgeleitet)

**Datenmodell (Migrationen 0009 und 0010).**
- `registrierung`: Angaben der Person und des Unternehmens, Passwort nur als Hash (scrypt wie Better Auth), Token der Bestätigungsmail nur als Hash, Status `unbestaetigt`, `bestaetigt`, `genehmigt`, `abgelehnt`. Keine Rechte für die App-Rolle; Zugriff nur über Funktionen der Datenbank.
- `super_admin` und `betreiber_protokoll` (unveränderbar: wer, wann, welche Registrierung, Begründung).
- `unternehmen`: Strasse, Strasse Nr., PLZ, Ort, Land. Die Rechtsform kommt aus der Registrierung (Migration 0010); `eingerichtet` ist falsch, bis die Inhaberin Kontenplan, MWST-Methode und Geschäftsjahr gewählt hat.
- Genehmigen legt in einer Transaktion Mandant, Unternehmen, Benutzer (Inhaber) und das Konto für die Anmeldung an und löscht den Passwort-Hash der Registrierung.
- Mehrere unbestätigte Versuche mit derselben Adresse bleiben getrennt: Jeder Link bestätigt nur seine eigenen Angaben, die anderen verfallen. Höchstens drei Versuche pro Adresse und Tag.

**REST, öffentlich.** `POST /v1/registrierungen`, `POST /v1/registrierungen/bestaetigen`, `POST /v1/registrierungen/bestaetigung-neu`, `POST /v1/registrierungen/stand` (Stand nur mit dem richtigen Passwort). Bremse pro Absenderadresse. Fehlercodes `link_ungueltig`, `zu_viele_anfragen`, `post_fehler`.

**REST, Betreiber.** `GET /v1/admin/ich`, `GET /v1/admin/registrierungen`, `POST /v1/admin/registrierungen/{id}/genehmigen`, `POST …/ablehnen`. Nur mit Sitzung eines Super-Admins mit Zwei-Faktor (`keine_berechtigung`, `zwei_faktor_noetig`); nicht mit API-Schlüssel, nicht über MCP, nicht in GraphQL.

**Einrichten.** `POST /v1/unternehmen/{id}/einrichten` (nur Inhaber, einmal): Rechtsform, Kontenplan vollständig oder schlank, MWST-Methode, erstes Geschäftsjahr. Fehlercodes `nicht_eingerichtet`, `bereits_eingerichtet`.

**Oberfläche.** `/registrieren`, `/registrieren/bestaetigen` (Token im Fragment, damit es in keinem Serverprotokoll steht), `/admin`, Einrichten auf der Startseite.

**E-Mail.** SMTP mit STARTTLS (Brevo). Nachrichten: Bestätigungslink, Hinweis an Super-Admins, «freigeschaltet», Absage, «Konto gibt es schon».

**Betrieb.** Super-Admin eintragen: `node node_modules/@rebell/db/dist/superadmin-cli.js <email>` im Container der API. Löschung nach 30 Tagen: beim Start der API und danach täglich.

**Nicht in diesem Intent.** Siehe Grenzen.
