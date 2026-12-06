# Intent F2: Kontenplan und MWST-Codes

- Fundament (Sprint 1, Release R0)
- Status: Entwurf, zur Bestätigung durch Reto
- Quelle: feinkonzept/02-Roadmap.md (Sprint 1), sprints/sprint-01.md

**Absicht.** Ein neues Unternehmen kann sofort buchen, ohne einen Kontenplan von Hand anzulegen.

**Ergebnis.** Jedes neue Unternehmen erhält einen Kontenplan nach dem Schweizer KMU-Kontenrahmen und die MWST-Codes für seine Methode (effektiv oder Saldosteuersatz). MWST-Sätze kommen aus einer Satztabelle mit "gültig ab".

**Akzeptanzkriterien**
1. Kontenplan und MWST-Codes stehen in unter 5 Sekunden nach dem Anlegen bereit.
2. Für jedes Datum ab 1.1.2018 liefert die Satztabelle den richtigen Satz (Prüffälle 7.7/2.5/3.7 % bis 2023, 8.1/2.6/3.8 % ab 2024).
3. Ein Konto mit Bewegungen lässt sich nicht löschen, nur sperren.

**Grenzen.** Keine Banana-Vorlagen. Sätze werden nie überschrieben, nur mit neuem "gültig ab" ergänzt (eine allfällige Erhöhung ab 2028 ist politisch noch offen).

**Fachregeln.** KMU-Kontenrahmen; MWST-Sätze laut ESTV, Stand vor Umsetzung geprüft und im Intent vermerkt.

**Priorität.** Muss (R0).
