---
art: seite
kennung: buchung
titel: Einzelne Buchung (Entwurf oder Beleg)
adresse: /u/$u/buchungen/$b
bausteine: [rahmen, maske, belegauswahl]
stand: Sprint 14
---

# Einzelne Buchung

Die Seite zeigt eine Buchung in der Maske «Buchung erfassen erweitert», darunter ihre Belege und das Änderungsprotokoll. Sie öffnet sich mit einem Klick auf den Text im Journal. Was du tun kannst, hängt vom Status ab:

- **Entwurf:** in der Maske ändern, um Zeilen ergänzen, freigeben oder löschen.
- **Gebucht:** nur noch ansehen und stornieren; die Felder der Maske sind gesperrt. Gebuchtes wird nie geändert; so verlangt es die ordnungsgemässe Buchführung.
- **Storniert:** ansehen. Ein Link führt zur Gegenbuchung.

## buchung.stornieren

**Stornieren** (Schaltfläche)

Hebt eine gebuchte Buchung auf. Rebell erstellt dazu eine Gegenbuchung mit eigener Belegnummer; die ursprüngliche Buchung bleibt sichtbar und gilt als storniert. Ist nur ein Detail falsch, stornierst du und erfasst die Buchung neu.

## buchung.storno-datum

**Datum des Stornos** (Feld)

Das Buchungsdatum der Gegenbuchung. Vorgeschlagen ist heute. Soll das Storno in derselben Periode wirken wie die ursprüngliche Buchung, gibst du deren Datum an.

## buchung.belege

**Belege** (Bereich)

Die Belege zu dieser Buchung, z. B. die Rechnung als PDF. Ein Klick auf den Dateinamen öffnet den Beleg. Daneben stehen die Grösse und das Datum, bis zu dem der Beleg gesperrt ist: Bis dann lässt er sich weder ändern noch löschen (Aufbewahrungspflicht von 10 Jahren).

## buchung.beleg-hinzufuegen

**Beleg hochladen (PDF, JPEG, PNG)** (Feld)

Wähle eine Datei, höchstens 20 MB. Sie wird sofort archiviert und mit dieser Buchung verknüpft. Lädst du denselben Beleg ein zweites Mal hoch, legt Rebell kein zweites Exemplar an. Ein Beleg kann zu mehreren Buchungen gehören.

## buchung.beleg-verknuepfen

**Bestehenden Beleg verknüpfen** (Schaltfläche)

Öffnet das Auswahlfenster mit allen Belegen des Unternehmens, Belege ohne Buchung zuoberst. So verknüpfst du einen Beleg, der schon im Archiv liegt, ohne ihn nochmals hochzuladen.

## buchung.beleg-loesen

**Lösen** (Schaltfläche)

Hebt die Verknüpfung zwischen Beleg und Buchung auf, z. B. wenn du den falschen Beleg gewählt hast. Rebell fragt zuerst nach und nennt den Dateinamen; erst «Lösen» in der Rückfrage löst, «Abbrechen» ändert nichts. Der Beleg selbst bleibt im Archiv.

## buchung.protokoll

**Änderungsprotokoll** (Bereich)

Zeigt lückenlos, wer die Buchung wann erfasst, geändert, freigegeben oder storniert hat. «Weg» sagt, worüber es geschah: über die Oberfläche oder API, über Claude (MCP) oder durch das System. Das Protokoll lässt sich nicht ändern.
