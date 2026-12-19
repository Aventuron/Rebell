import { useEffect, useRef, useState } from "react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { fundstelleSuchen, type Textstueck } from "../rechnung.js";

/**
 * PDF neben der Maske (Sprint 16) mit PDF.js. Die Fundstelle eines Feldes wird über die Textlage des PDF gesucht und
 * markiert. Hat das PDF keine Textlage (Scan) oder steht der Wortlaut dort nicht, bleibt es bei Seite und Wortlaut.
 * PDF.js wird erst hier geladen, damit die übrige Oberfläche klein bleibt.
 */
export interface Fundstelle {
  seite: number | null;
  wortlaut: string | null;
}

let pdfjs: Promise<typeof import("pdfjs-dist")> | undefined;
function laden() {
  pdfjs ??= import("pdfjs-dist").then((m) => {
    m.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).href;
    return m;
  });
  return pdfjs;
}

export function PdfAnsicht({ quelle, dateiname, fundstelle, onGefunden }: { quelle: string; dateiname: string; fundstelle: Fundstelle | null; onGefunden?: (gefunden: boolean) => void }) {
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null);
  const [fehler, setFehler] = useState("");
  const [seite, setSeite] = useState(1);
  const [zoom, setZoom] = useState(1);
  const [marken, setMarken] = useState<{ x: number; y: number; breite: number; hoehe: number }[]>([]);
  const [masse, setMasse] = useState({ breite: 0, hoehe: 0 });
  const flaeche = useRef<HTMLCanvasElement>(null);
  const rahmen = useRef<HTMLDivElement>(null);
  const stuecke = useRef<Textstueck[]>([]);

  useEffect(() => {
    let weg = false;
    let geladen: PDFDocumentProxy | null = null;
    setDoc(null);
    setFehler("");
    void (async () => {
      try {
        const m = await laden();
        // Schriften als Pfade zeichnen und ohne WebAssembly: beides verlangt keine Lockerung der Content-Security-Policy
        const d = await m.getDocument({ url: quelle, withCredentials: true, disableFontFace: true, useWasm: false, verbosity: 0 }).promise;
        if (weg) return void d.loadingTask.destroy();
        geladen = d;
        setDoc(d);
      } catch {
        if (!weg) setFehler("Das PDF lässt sich nicht anzeigen.");
      }
    })();
    return () => {
      weg = true;
      void geladen?.loadingTask.destroy();
    };
  }, [quelle]);

  // Zur Seite der Fundstelle springen
  useEffect(() => {
    if (fundstelle?.seite && doc && fundstelle.seite <= doc.numPages) setSeite(fundstelle.seite);
  }, [fundstelle, doc]);

  // Seite zeichnen und ihre Textlage merken
  const [gezeichnet, setGezeichnet] = useState(0);
  useEffect(() => {
    if (!doc || !flaeche.current || !rahmen.current) return;
    let weg = false;
    let auftrag: { cancel(): void } | undefined;
    void (async () => {
      const m = await laden();
      const s = await doc.getPage(seite);
      if (weg) return;
      const breite = rahmen.current!.clientWidth || 600;
      const massstab = (breite / s.getViewport({ scale: 1 }).width) * zoom;
      const sicht = s.getViewport({ scale: massstab });
      const dichte = Math.min(window.devicePixelRatio || 1, 2);
      const c = flaeche.current!;
      c.width = Math.floor(sicht.width * dichte);
      c.height = Math.floor(sicht.height * dichte);
      c.style.width = `${sicht.width}px`;
      c.style.height = `${sicht.height}px`;
      const lauf = s.render({ canvas: c, viewport: sicht, transform: dichte === 1 ? undefined : [dichte, 0, 0, dichte, 0, 0] });
      auftrag = lauf;
      try {
        await lauf.promise;
      } catch {
        return;
      }
      const text = await s.getTextContent();
      if (weg) return;
      stuecke.current = text.items.flatMap((i) => {
        if (!("str" in i) || !i.str.trim()) return [];
        const t = m.Util.transform(sicht.transform, i.transform);
        const hoehe = Math.hypot(t[2]!, t[3]!);
        return [{ text: i.str, x: t[4]!, y: t[5]! - hoehe, breite: i.width * massstab, hoehe: hoehe * 1.15 }];
      });
      setMasse({ breite: sicht.width, hoehe: sicht.height });
      setGezeichnet((n) => n + 1);
    })();
    return () => {
      weg = true;
      auftrag?.cancel();
    };
  }, [doc, seite, zoom]);

  // Fundstelle markieren
  useEffect(() => {
    const aufSeite = fundstelle?.wortlaut && (fundstelle.seite ?? seite) === seite ? fundstelleSuchen(stuecke.current, fundstelle.wortlaut) : [];
    setMarken(aufSeite);
    if (fundstelle) onGefunden?.(aufSeite.length > 0);
    if (aufSeite[0] && rahmen.current) {
      const r = rahmen.current;
      const y = aufSeite[0].y;
      if (y < r.scrollTop || y > r.scrollTop + r.clientHeight - 40) r.scrollTo({ top: Math.max(0, y - 80) });
    }
    // onGefunden ist bewusst keine Abhängigkeit: nur Fundstelle und Seite lösen die Suche aus
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fundstelle, gezeichnet, seite]);

  return (
    <section aria-label="Rechnung" className="pdfansicht">
      <div className="pdfkopf">
        <strong>{dateiname}</strong>
        {doc && (
          <>
            <span className="hinweis">
              Seite {seite} von {doc.numPages}
            </span>
            {doc.numPages > 1 && (
              <>
                <button type="button" className="zweit" onClick={() => setSeite((s) => Math.max(1, s - 1))} disabled={seite <= 1} aria-label="Vorherige Seite">
                  ‹
                </button>
                <button type="button" className="zweit" onClick={() => setSeite((s) => Math.min(doc.numPages, s + 1))} disabled={seite >= doc.numPages} aria-label="Nächste Seite">
                  ›
                </button>
              </>
            )}
            <button type="button" className="zweit" onClick={() => setZoom((z) => Math.max(0.5, z - 0.25))} disabled={zoom <= 0.5} aria-label="Verkleinern">
              −
            </button>
            <button type="button" className="zweit" onClick={() => setZoom((z) => Math.min(3, z + 0.25))} disabled={zoom >= 3} aria-label="Vergrössern">
              +
            </button>
          </>
        )}
      </div>
      {fehler ? (
        <p className="fehler" role="alert">
          {fehler}
        </p>
      ) : (
        <div className="blattrahmen" ref={rahmen} tabIndex={0} role="group" aria-label={`Seite ${seite} der Rechnung`}>
          <div className="blatt" style={{ width: masse.breite || undefined, height: masse.hoehe || undefined }}>
            <canvas ref={flaeche} />
            {marken.map((m, i) => (
              <span key={i} className="fundstelle" data-fundstelle style={{ left: m.x - 2, top: m.y - 2, width: m.breite + 4, height: m.hoehe + 4 }} />
            ))}
          </div>
          {!doc && <p className="hinweis">PDF wird geladen …</p>}
        </div>
      )}
    </section>
  );
}
