/**
 * Fachliche Fehlercodes. Die API gibt sie als Problem Details (RFC 9457) aus;
 * die Datenbank meldet dieselben Codes als Text der Ausnahme.
 */
export const FEHLER = {
  soll_ungleich_haben: { status: 422, titel: "Soll und Haben sind nicht gleich" },
  zu_wenig_zeilen: { status: 422, titel: "Eine Buchung braucht mindestens zwei Zeilen" },
  betrag_ungueltig: { status: 422, titel: "Betrag ungültig (Zeichenkette mit zwei Nachkommastellen, grösser als null)" },
  periode_abgeschlossen: { status: 409, titel: "Die Periode ist abgeschlossen" },
  keine_periode: { status: 422, titel: "Für dieses Datum gibt es keine Periode" },
  buchung_unveraenderbar: { status: 409, titel: "Gebuchte Buchungen sind unveränderbar; Korrektur nur per Storno" },
  buchung_nicht_stornierbar: { status: 409, titel: "Diese Buchung kann nicht storniert werden" },
  konto_gesperrt: { status: 422, titel: "Das Konto ist gesperrt: weder buchen noch ändern, nur wieder aktivieren" },
  kostenstelle_fehlt: { status: 422, titel: "Dieses Konto verlangt eine Kostenstelle" },
  kostenstelle_nicht_erlaubt: { status: 422, titel: "Auf diesem Konto ist keine Kostenstelle erlaubt" },
  kostenstellen_nicht_aktiv: { status: 422, titel: "Die Kostenstellen sind für dieses Unternehmen nicht aktiviert; eine Buchung mit Kostenstelle ist nicht erlaubt" },
  nebenbuch_nicht_aktiv: { status: 422, titel: "Das Nebenbuch ist für dieses Unternehmen nicht aktiviert; eine Buchung auf sein Sammelkonto ist nicht erlaubt" },
  sammelkonto_fehlt: { status: 409, titel: "Ein aktiviertes Nebenbuch braucht mindestens ein Sammelkonto der Art" },
  mwst_code_fehlt: { status: 422, titel: "Dieses Konto verlangt einen MWST-Code" },
  mwst_code_nicht_erlaubt: { status: 422, titel: "Auf diesem Konto ist kein MWST-Code erlaubt (MWST: nein)" },
  mwst_code_gesperrt: { status: 422, titel: "Der MWST-Code ist gesperrt" },
  mwst_code_nicht_gueltig: { status: 422, titel: "Der MWST-Code ist an diesem Datum nicht gültig (Gültig von, Gültig bis)" },
  mwst_code_verwendet: { status: 409, titel: "Der MWST-Code ist verwendet: Code, Satz, Typ und Betragsart bleiben fest, Löschen ist nicht möglich" },
  mwst_code_vergeben: { status: 409, titel: "Diesen MWST-Code gibt es im Unternehmen bereits" },
  mwst_konto_falsch: { status: 422, titel: "Bei der Betragsart «Steuerbetrag» lautet die Zeile auf das Steuerkonto des MWST-Codes" },
  konto_bebucht: { status: 409, titel: "Das Konto ist bebucht: Nummer und Art bleiben fest, Löschen ist nicht möglich" },
  konto_systemkonto: { status: 409, titel: "Konten hinter MWST-Codes lassen sich weder sperren noch löschen" },
  sammelkonto_standard: { status: 409, titel: "Das Standard-Sammelkonto lässt sich weder sperren noch löschen; zuerst ein anderes Sammelkonto der Art zum Standard machen" },
  sammelkonto_verwendet: { status: 409, titel: "Kunden oder Lieferanten verweisen auf dieses Sammelkonto" },
  unveraendert: { status: 409, titel: "Nichts zu ändern: bereits in diesem Zustand" },
  konto_nummer_vergeben: { status: 409, titel: "Diese Kontonummer gibt es im Unternehmen bereits" },
  zahlungsbedingung_ungueltig: { status: 422, titel: "Zahlungsbedingung ungültig (Skonto, Raten oder Vorauszahlung)" },
  kostenstelle_inaktiv: { status: 422, titel: "Die Kostenstelle ist nicht mehr aktiv" },
  kostenstelle_nicht_gueltig: { status: 422, titel: "Die Kostenstelle ist an diesem Datum nicht gültig (Gültig von, Gültig bis)" },
  kostenstelle_bebucht: { status: 409, titel: "Die Kostenstelle ist bebucht: die Nummer bleibt fest, Löschen ist nicht möglich" },
  kostenstelle_gesperrt: { status: 409, titel: "Die Kostenstelle ist gesperrt: zuerst aktivieren" },
  partner_gesperrt: { status: 409, titel: "Der Geschäftspartner ist gesperrt: weder ändern noch neu bebuchen, nur wieder aktivieren" },
  partner_bebucht: { status: 409, titel: "Der Geschäftspartner ist bebucht: die Rolle Kunde oder Lieferant lässt sich nicht mehr wegnehmen" },
  partner_dublette: { status: 409, titel: "Mit gleichem Namen und Ort gibt es schon einen Geschäftspartner; mit dublettenBestaetigt trotzdem speichern" },
  uid_vergeben: { status: 409, titel: "Diese UID trägt im Unternehmen bereits ein anderer Geschäftspartner" },
  bezug_fremd: { status: 422, titel: "Kostenstelle oder Geschäftspartner gehört nicht zu diesem Unternehmen" },
  uid_ungueltig: { status: 422, titel: "UID ungültig (Format CHE-123.456.789, Prüfziffer)" },
  iban_ungueltig: { status: 422, titel: "IBAN ungültig (Prüfziffer nach ISO 13616)" },
  rechnung_doppelt: { status: 409, titel: "Diese Rechnungsnummer ist bei diesem Lieferanten bereits erfasst" },
  rechnung_abgeschlossen: { status: 409, titel: "Die Rechnung ist erfasst oder verworfen und lässt sich hier nicht mehr ändern" },
  rechnung_unvollstaendig: { status: 422, titel: "Die Rechnung ist unvollständig und lässt sich so nicht erfassen" },
  rechnung_fremdwaehrung: { status: 422, titel: "Rechnungen in Fremdwährung lassen sich noch nicht buchen (nur CHF)" },
  rechnung_wird_gelesen: { status: 409, titel: "Die Rechnung wird gerade gelesen" },
  ki_auslesen_aus: { status: 409, titel: "Das Auslesen durch KI ist für dieses Unternehmen nicht eingeschaltet (Einstellungen › Unternehmen)" },
  beleg_kein_pdf: { status: 422, titel: "Rechnungen bitte als PDF hochladen (höchstens 10 MB und 20 Seiten)" },
  doppelt: { status: 409, titel: "Gibt es bereits (z. B. Nummer oder Verknüpfung)" },
  nur_mensch: { status: 403, titel: "Nur ein Mensch darf das ändern (z. B. die IBAN), nicht ein Agent oder API-Schlüssel" },
  beleg_gesperrt: { status: 409, titel: "Belege sind während der Aufbewahrungsfrist gesperrt: weder ändern noch löschen" },
  archiv_unveraenderbar: { status: 409, titel: "Archiv und Prüfwert-Kette sind unveränderbar" },
  beleg_ungueltig: { status: 422, titel: "Beleg ungültig (erlaubt: PDF, JPEG, PNG)" },
  beleg_zu_gross: { status: 413, titel: "Beleg zu gross (höchstens 20 MB)" },
  konflikt: { status: 409, titel: "Gleichzeitige Änderung; bitte wiederholen" },
  speicher_fehler: { status: 503, titel: "Der Belegspeicher ist nicht erreichbar" },
  versiegelung_fehler: { status: 503, titel: "Das Belegarchiv ist im Moment nicht verfügbar (Versiegelung nicht möglich); bitte später nochmals versuchen" },
  export_ungueltig: { status: 422, titel: "Datei nicht lesbar (erwartet: Banana-Export als Excel oder Text)" },
  uebernahme_rueckfrage: { status: 422, titel: "Unklare Kontozuordnungen: bitte je Konto entscheiden" },
  uebernahme_differenz: { status: 422, titel: "Salden stimmen nach der Übernahme nicht mit der Quelle überein; nichts übernommen" },
  uebernahme_nicht_leer: { status: 409, titel: "Das Geschäftsjahr hat schon Buchungen; Saldovorträge nur in ein leeres Geschäftsjahr" },
  konto_fremd: { status: 422, titel: "Das Konto gehört zu einem anderen Unternehmen" },
  konto_hat_bewegungen: { status: 409, titel: "Konto mit Bewegungen kann nicht gelöscht werden, nur gesperrt" },
  mwst_code_fremd: { status: 422, titel: "Der MWST-Code gehört zu einem anderen Unternehmen" },
  stammdaten_unveraenderbar: { status: 409, titel: "Diese Angaben werden nie überschrieben" },
  protokoll_unveraenderbar: { status: 409, titel: "Das Änderungsprotokoll ist unveränderbar" },
  absender_fehlt: { status: 500, titel: "Schreibender Zugriff ohne Absender" },
  idempotenz_konflikt: { status: 409, titel: "Idempotenz-Schlüssel wurde mit anderem Inhalt verwendet" },
  keine_berechtigung: { status: 403, titel: "Keine Berechtigung für dieses Unternehmen oder diese Handlung" },
  zwei_faktor_noetig: { status: 403, titel: "Diese Seite verlangt Zwei-Faktor: bitte unter «Sicherheit» einschalten" },
  nicht_eingerichtet: { status: 409, titel: "Das Unternehmen ist noch nicht eingerichtet (Rechtsform und Kontenplan wählen)" },
  bereits_eingerichtet: { status: 409, titel: "Das Unternehmen ist bereits eingerichtet" },
  email_vergeben: { status: 409, titel: "Diese E-Mail-Adresse ist bei Rebell bereits vergeben" },
  passwort_falsch: { status: 403, titel: "Das Passwort stimmt nicht" },
  link_ungueltig: { status: 410, titel: "Der Link ist ungültig, abgelaufen oder wurde schon verwendet" },
  zu_viele_anfragen: { status: 429, titel: "Zu viele Anfragen; bitte später nochmals versuchen" },
  post_fehler: { status: 503, titel: "Der E-Mail-Versand ist nicht erreichbar; bitte später nochmals versuchen" },
  nicht_angemeldet: { status: 401, titel: "Nicht angemeldet" },
  fremde_herkunft: { status: 403, titel: "Schreibender Aufruf mit Sitzung nur von der eigenen Oberfläche" },
  nicht_gefunden: { status: 404, titel: "Nicht gefunden" },
  ungueltige_eingabe: { status: 400, titel: "Ungültige Eingabe" },
  idempotenz_schluessel_fehlt: { status: 400, titel: "Kopf Idempotency-Key fehlt" },
} as const;

export type FehlerCode = keyof typeof FEHLER;

export function istFehlerCode(code: string): code is FehlerCode {
  return Object.hasOwn(FEHLER, code);
}

export class FachFehler extends Error {
  constructor(
    readonly code: FehlerCode,
    readonly detail?: string,
    /** Zusätzliche Angaben zum Fehler, z. B. die Treffer bei «partner_dublette» */
    readonly daten?: unknown,
  ) {
    super(detail ? `${code}: ${detail}` : code);
    this.name = "FachFehler";
  }
}
