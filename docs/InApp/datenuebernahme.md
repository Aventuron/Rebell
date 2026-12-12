---
art: seite
kennung: datenuebernahme
titel: Datenübernahme aus Banana
adresse: /u/$u/uebernahme
menu: Einstellungen › Datenübernahme
bausteine: [rahmen]
stand: Sprint 4
---

# Datenübernahme aus Banana

Wechselst du von Banana Buchhaltung zu Rebell, übernimmst du hier den Kontenplan und die Eröffnungssalden. Die Salden werden als Saldovortrag am ersten Tag des Geschäftsjahres gebucht. Einzelne Buchungen werden nicht übernommen.

So gehst du vor:

1. Exportiere in Banana die Buchhaltung als Excel-Datei oder als Text. Die Banana-Datei selbst (.ac2) kann Rebell nicht lesen.
2. Wähle die Datei und den Beginn des Geschäftsjahres. Rebell zeigt eine Vorschau; es ist noch nichts übernommen.
3. Entscheide die Rückfragen in der Tabelle.
4. Klicke auf «Übernehmen». Danach zeigt die Abstimmung für jedes Konto, dass Rebell und Banana übereinstimmen.

## datenuebernahme.datei

**Banana-Export (Excel oder Text)** (Feld)

Die Datei, die du aus Banana exportiert hast. Mit dem Wählen liest Rebell die Datei und zeigt die Vorschau.

## datenuebernahme.geschaeftsjahr-beginn

**Geschäftsjahr beginnt am** (Feld)

Der erste Tag des Geschäftsjahres, ab dem du in Rebell buchst. Auf dieses Datum wird der Saldovortrag gebucht. Vorgeschlagen ist der 1. Januar des Vorjahres.

## datenuebernahme.zusammenfassung

**Zusammenfassung der Vorschau** (Anzeige)

Zeigt, wie viele Konten gelesen wurden, wie viele neu angelegt werden, wie viele Rückfragen offen sind und die Summen des Vortrags in Soll und Haben. Eine «Differenz» bedeutet, dass die Eröffnung schon in Banana nicht aufgeht; bereinige sie dort und exportiere neu.

## datenuebernahme.alle-konten

**Alle Konten zeigen** (Kästchen)

Ohne Häkchen zeigt die Tabelle nur Konten mit Rückfrage, mit Eröffnungssaldo oder solche, die neu angelegt werden. Mit Häkchen siehst du auch die Konten, die ohne Saldo unverändert übernommen werden.

## datenuebernahme.uebernehmen

**Übernehmen** (Schaltfläche)

Legt die Konten an und bucht den Saldovortrag. Die Schaltfläche ist erst aktiv, wenn keine Rückfrage mehr offen ist und der Vortrag aufgeht (Soll gleich Haben).

## datenuebernahme.geschaeftsjahr-eroeffnen

**Geschäftsjahr ab … eröffnen** (Schaltfläche)

Erscheint, wenn es für das gewählte Datum in Rebell noch kein Geschäftsjahr gibt. Ein Klick eröffnet es; danach klickst du nochmals auf «Übernehmen».

## datenuebernahme.banana

**Banana, Bezeichnung** (Spalte)

Nummer und Name des Kontos in Banana.

## datenuebernahme.eroeffnung

**Eröffnung** (Spalte)

Der Eröffnungssaldo des Kontos aus Banana. Leer heisst: kein Saldo.

## datenuebernahme.rebell

**Rebell** (Spalte)

Das Konto in Rebell, auf das Rebell das Banana-Konto übernehmen will, und wie: gleiches Konto, neu anlegen (mit der Kontengruppe), auf ein Sammelkonto, zuordnen oder weglassen. Eine rote Rückfrage heisst, dass Rebell nicht selbst entscheiden kann und du in der Spalte «Entscheid» wählen musst.

## datenuebernahme.entscheid

**Entscheid** (Auswahl)

Dein Entscheid für dieses Konto:

- **Vorschlag:** Rebell entscheidet wie in der Spalte «Rebell» gezeigt.
- **anlegen in …:** Das Konto wird in Rebell neu angelegt, in der gewählten Kontengruppe.
- **weglassen:** Das Konto wird nicht übernommen. Nur sinnvoll bei Konten ohne Saldo.

## datenuebernahme.zuordnen-konto

**Konto** (Feld)

Die Nummer eines Kontos in Rebell (3 bis 6 Ziffern), auf das der Saldo des Banana-Kontos gebucht werden soll. Brauche das, wenn es in Rebell schon ein passendes Konto mit einer anderen Nummer gibt.

## datenuebernahme.zuordnen

**Zuordnen** (Schaltfläche)

Ordnet das Banana-Konto dem Konto zu, dessen Nummer du daneben eingegeben hast. Die Taste Enter im Feld macht dasselbe.

## datenuebernahme.abstimmung

**Abstimmung** (Bereich)

Erscheint nach der Übernahme. Für jedes Konto stehen der Saldo aus Banana, der Saldo in Rebell und die Differenz. Überall 0.00 heisst: Die Übernahme stimmt. «aus Banana» nennt die Banana-Konten, die in das Konto eingeflossen sind.
