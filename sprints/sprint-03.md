# Sprint 3: Anmelden / Registrieren

Stand 10.12.2026 · Inhalt von Reto bestimmt (10.12.2026)

| | |
| --- | --- |
| Sprint-Ziel | Neue Kunden registrieren sich selbst. Das Konto wird aktiv, wenn die E-Mail-Adresse bestätigt ist und ein Super-Admin (vorerst Reto) genehmigt hat. |
| Intent | [F11 Registrieren mit Genehmigung](../intents/F11-registrieren-mit-genehmigung.md), von Reto bestätigt am 10.12.2026 |
| Ablauf | Reto sagt, was gemacht wird; Vorschlag; Runden mit Verbesserungen; erst Retos Ok schliesst den Sprint ab. |
| Daten | Nur Testdaten |

## Nachweis

- Automatische Tests: `packages/api/src/registrierung.test.ts` (14 Tests, je Akzeptanzkriterium).
- Oberflächentests: `packages/web/e2e/f11.spec.ts` (8 Abläufe im Browser gegen die echte API).

## Für das Ausrollen

1. In der SOPS-Datei genügen die bestehenden Werte `SMTP_HOST`, `SMTP_USER`, `SMTP_PASSWORD`. Absender ist `MAIL_ABSENDER_TEST`, sonst `ALERT_FROM`.
2. Nach dem Ausrollen Reto als Super-Admin eintragen (siehe infra/README.md) und Zwei-Faktor einschalten.
