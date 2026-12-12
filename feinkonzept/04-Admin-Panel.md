# Super-Admin (Betreiber)

Stand 12.12.2026 · Beschreibt den gebauten Stand auf `main`. Wird mit jedem Sprint nachgeführt, der an den Betreiber-Funktionen etwas ändert.

Der Super-Admin-Bereich ist eine Seite der Weboberfläche (oben rechts, nur für Super-Admins sichtbar). Er nutzt dieselbe API unter `/v1/admin/...` und hat keinen Zugang zu Buchhaltungsdaten der Kunden.

## Wer ist Super-Admin

Super-Admins stehen in der Tabelle `super_admin`. Eingetragen wird ein Super-Admin nur über ein Kommandozeilen-Werkzeug auf dem Server (`superadmin-cli`), nicht über die Oberfläche. Heute ist das Reto.

## Funktionen

| Funktion | Was genau |
| --- | --- |
| Registrierungen ansehen | Liste der Registrierungen, deren E-Mail-Adresse bestätigt ist und die auf einen Entscheid warten |
| Registrierung genehmigen | Legt Mandant, Unternehmen und Benutzer an; der Benutzer richtet das Unternehmen beim ersten Anmelden ein (Rechtsform, Kontenplan, MWST-Methode, erstes Geschäftsjahr) |
| Registrierung ablehnen | Mit Begründung |
| Benachrichtigung | Bei jeder bestätigten Registrierung geht eine E-Mail an die Super-Admins |
| Protokoll | Jede Genehmigung, jede Ablehnung und jeder Eintrag eines Super-Admins steht unveränderbar im Betreiber-Protokoll (wer, was, wann, Grund) |
