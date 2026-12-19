# In-App-Hilfe

Hier liegen die Hilfetexte, die Rebell später direkt in der Oberfläche zeigt: zu jeder Seite und zu jedem Feld, jeder Auswahl, Schaltfläche und Spalte. Die Texte richten sich an Kunden (KMU, Treuhänder). Die Einbindung in die App ist noch nicht gebaut; das Format ist so gewählt, dass die App die Texte ohne Handarbeit laden kann.

## Regeln

1. **Eine Datei pro Seite.** Der Dateiname ist die Kennung der Seite, z. B. `journal.md`. Hat die Seite einen Punkt im Unternehmens-Menu, ist die Kennung gleich dem Schlüssel dieses Menupunkts (`id` in `packages/web/src/seiten/Menu.tsx`).
2. **Bausteine.** Teile, die auf mehreren Seiten vorkommen (z. B. die Erfassungszeile), haben eine eigene Datei mit `art: baustein`. Die Seite nennt sie im Kopf unter `bausteine`. So steht jeder Text nur einmal.
3. **Feste Kennungen.** Jedes Element hat eine Kennung `seite.element`, z. B. `journal.anzeigen`. Erlaubt sind Kleinbuchstaben, Ziffern und Bindestrich, getrennt durch Punkte; Umlaute werden ausgeschrieben (`ae`, `oe`, `ue`). Eine Kennung wird nie geändert und nie für etwas anderes wiederverwendet, auch wenn die Beschriftung in der Oberfläche wechselt. Fällt ein Element weg, fällt sein Abschnitt weg.
4. **Im selben Sprint.** Wer eine Seite baut oder ändert, schreibt oder ändert die Hilfe im selben Sprint (Definition of Done in `sprints/README.md`). Beschrieben wird nur, was gebaut ist. Platzhalter-Seiten haben keine Hilfe.

## Aufbau einer Datei

```markdown
---
art: seite
kennung: journal
titel: Journal
adresse: /u/$u/journal
menu: Hauptbuch › Journal
bausteine: [rahmen, erfassung]
stand: Sprint 4
---

# Journal

Hilfe zur ganzen Seite: wozu sie dient und wie man sie braucht.

## journal.anzeigen

**Anzeigen** (Auswahl)

Hilfe zu diesem Element.
```

| Teil | Bedeutung |
| --- | --- |
| `art` | `seite` oder `baustein` |
| `kennung` | Kennung der Seite, gleich dem Dateinamen ohne `.md` |
| `titel` | Titel, wie er in der Oberfläche steht |
| `adresse` | Adresse der Seite in der App (nur bei Seiten) |
| `menu` | Weg im Menu, falls es einen Menupunkt gibt |
| `bausteine` | Bausteine, die auf der Seite vorkommen |
| `stand` | Sprint, in dem die Hilfe zuletzt nachgeführt wurde |
| Text nach `#` | Hilfe zur ganzen Seite, bis zum ersten `##` |
| `## kennung` | Ein Element der Seite. Die Überschrift ist nur die Kennung. |
| erste Zeile danach | Beschriftung in der Oberfläche, fett, und die Art in Klammern |
| restlicher Text | Hilfetext des Elements |

Arten von Elementen: Feld, Auswahl, Kästchen, Schaltfläche, Link, Spalte, Anzeige, Bereich.

## Schreibweise

- Deutsch in Schweizer Schreibweise (kein ß), Anrede «du» wie in der Oberfläche.
- Kurz und konkret: zuerst, was man eingibt oder was passiert, dann die Regel dahinter. Wo es hilft, ein Beispiel.
- Fachbegriffe der Buchhaltung so verwenden, wie sie in der Oberfläche stehen, und beim ersten Vorkommen kurz erklären.
- Nur einfaches Markdown im Hilfetext (Absätze, Listen, fett). Keine Überschriften, Tabellen oder Bilder.
- Bezeichnungen aus der Oberfläche in «Guillemets».

## Dateien

| Datei | Seite oder Baustein |
| --- | --- |
| `rahmen.md` | Baustein: Kopfzeile, Unternehmens-Menu, Favoriten, Kunden-Menu, Ansicht und Dichte, Kurzbefehle |
| `erfassung.md` | Baustein: Erfassungszeile für Buchungen («Buchung erfassen einfach») |
| `maske.md` | Baustein: Maske «Buchung erfassen erweitert» (neue Buchung, Entwurf, Gebuchtes nur lesbar) |
| `belegauswahl.md` | Baustein: Belege beim Erfassen und Auswahlfenster «Bestehenden Beleg verknüpfen» |
| `anmelden.md` | Anmelden |
| `registrieren.md` | Registrieren |
| `email-bestaetigen.md` | E-Mail-Adresse bestätigen |
| `passwort-vergessen.md` | Passwort vergessen |
| `passwort-neu.md` | Neues Passwort setzen |
| `einrichten.md` | Unternehmen einrichten |
| `unternehmen-waehlen.md` | Unternehmen wählen |
| `profil.md` | Profil (Vorname, Name, E-Mail-Adresse, Ansicht und Dichte) |
| `profil-email-bestaetigen.md` | Neue E-Mail-Adresse bestätigen |
| `sicherheit.md` | Sicherheit (Zwei-Faktor-Anmeldung) |
| `journal.md` | Journal |
| `buchung-erfassen.md` | Buchung erfassen einfach (die Kennung bleibt nach Regel 3) |
| `buchung-erfassen-erweitert.md` | Buchung erfassen erweitert |
| `buchung.md` | Einzelne Buchung |
| `bilanz.md` | Bilanz |
| `erfolgsrechnung.md` | Erfolgsrechnung |
| `saldenliste.md` | Saldenliste |
| `kontoauszug.md` | Kontoauszug |
| `kreditoren-buchung.md` | Kreditoren › Buchung erfassen: Eingangsliste der Lieferantenrechnungen |
| `kreditoren-rechnung.md` | Rechnung prüfen (Maske einer Lieferantenrechnung mit PDF) |
| `hauptbuchbelege.md` | Belegarchiv |
| `einstellungen-unternehmen.md` | Einstellungen des Unternehmens |
| `einstellungen-kontenplan.md` | Kontenplan (im Menu seit Sprint 10 unter «Stammdaten»; die Kennung bleibt nach Regel 3) |
| `stammdaten-mwst.md` | Mehrwertsteuer: MWST-Codes (Stammdaten) |
| `stammdaten-geschaeftspartner.md` | Geschäftspartner: Kunden und Lieferanten (Stammdaten) |
| `stammdaten-kostenstellen.md` | Kostenstellen (Stammdaten) |
| `datenuebernahme.md` | Datenübernahme aus Banana |
| `super-admin.md` | Super-Admin (nur Betreiber) |

Noch ohne Hilfe, weil erst Platzhalter: Home, Debitoren, Kreditoren › Offene Posten, Bank & Kasse, Mehrwertsteuer (Abrechnung), Jahresrechnung, Debitoren-, Kreditoren- und Bankbelege, Abo, Zahlungsmethoden.
