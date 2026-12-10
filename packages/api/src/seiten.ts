import type { FastifyInstance } from "fastify";

/**
 * Minimale Seiten für die OAuth-Anmeldung von MCP-Clients (z. B. Claude Desktop):
 * /anmelden (Passwort, danach Zwei-Faktor-Code, falls eingeschaltet) und /zustimmen (Zugriff erlauben).
 * Better Auth leitet mit einer signierten Abfrage (oauth_query) hierher; die Seiten schicken sie unverändert zurück.
 * Die richtige Oberfläche folgt mit der Web-App; diese Seiten bleiben bewusst schlicht.
 */

const STIL = `
  body { font-family: system-ui, sans-serif; background: #f5f5f4; color: #1c1917; display: grid; place-items: center; min-height: 100vh; margin: 0; }
  main { background: #fff; padding: 2rem; border-radius: 12px; box-shadow: 0 1px 3px rgb(0 0 0 / .1); width: min(26rem, 90vw); }
  h1 { font-size: 1.25rem; margin: 0 0 1rem; }
  label { display: block; margin: .75rem 0 .25rem; font-size: .9rem; }
  input { width: 100%; box-sizing: border-box; padding: .6rem; border: 1px solid #d6d3d1; border-radius: 8px; font-size: 1rem; }
  button { margin-top: 1rem; padding: .6rem 1rem; border: 0; border-radius: 8px; font-size: 1rem; cursor: pointer; background: #1c1917; color: #fff; }
  button.zweit { background: #e7e5e4; color: #1c1917; margin-left: .5rem; }
  ul { padding-left: 1.2rem; } .fehler { color: #b91c1c; min-height: 1.2rem; margin-top: .75rem; }
  [hidden] { display: none; }
`;

function seite(titel: string, inhalt: string, skript: string): string {
  return `<!DOCTYPE html>
<html lang="de-CH"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${titel} · Rebell</title><style>${STIL}</style></head>
<body><main>${inhalt}<p class="fehler" id="fehler" role="alert"></p></main>
<script>
const oauthQuery = location.search.slice(1);
const fehler = (t) => { document.getElementById("fehler").textContent = t; };
async function senden(pfad, daten) {
  const r = await fetch("/v1/auth" + pfad, { method: "POST", headers: { "content-type": "application/json", accept: "application/json" }, credentials: "same-origin", body: JSON.stringify({ ...daten, oauth_query: oauthQuery }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.message || j.error_description || "Anmeldung fehlgeschlagen");
  return j;
}
function weiter(j) { if (j.url) location.href = j.url; }
${skript}
</script></body></html>`;
}

const ANMELDEN = seite(
  "Anmelden",
  `<h1>Bei Rebell anmelden</h1>
  <form id="passwort">
    <label for="email">E-Mail</label><input id="email" type="email" autocomplete="username" required>
    <label for="pw">Passwort</label><input id="pw" type="password" autocomplete="current-password" required>
    <button>Anmelden</button>
    <p><a href="/registrieren">Noch kein Konto? Registrieren</a></p>
    <p><a href="#" id="neu">Eingeladen, aber noch kein Konto? Konto anlegen</a></p>
  </form>
  <form id="konto" hidden>
    <label for="k-name">Name</label><input id="k-name" autocomplete="name" required>
    <label for="k-email">E-Mail (wie in der Einladung)</label><input id="k-email" type="email" autocomplete="username" required>
    <label for="k-pw">Passwort (mindestens 12 Zeichen)</label><input id="k-pw" type="password" autocomplete="new-password" minlength="12" required>
    <button>Konto anlegen</button>
  </form>
  <p id="fertig" hidden>Konto angelegt. Du kannst dieses Fenster schliessen oder dich in deiner Anwendung neu verbinden.</p>
  <form id="code" hidden>
    <label for="totp">Code aus der Authenticator-App</label><input id="totp" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" required>
    <button>Bestätigen</button>
  </form>`,
  `
document.getElementById("passwort").addEventListener("submit", async (e) => {
  e.preventDefault(); fehler("");
  try {
    const j = await senden("/sign-in/email", { email: document.getElementById("email").value, password: document.getElementById("pw").value });
    if (j.twoFactorRedirect) { document.getElementById("passwort").hidden = true; document.getElementById("code").hidden = false; document.getElementById("totp").focus(); return; }
    weiter(j);
  } catch (err) { fehler(err.message); }
});
document.getElementById("neu").addEventListener("click", (e) => {
  e.preventDefault(); document.getElementById("passwort").hidden = true; document.getElementById("konto").hidden = false; document.getElementById("k-name").focus();
});
document.getElementById("konto").addEventListener("submit", async (e) => {
  e.preventDefault(); fehler("");
  try {
    const j = await senden("/sign-up/email", { name: document.getElementById("k-name").value, email: document.getElementById("k-email").value, password: document.getElementById("k-pw").value });
    if (j.url) return weiter(j);
    document.getElementById("konto").hidden = true; document.getElementById("fertig").hidden = false;
  } catch (err) { fehler(err.message === "Anmeldung fehlgeschlagen" ? "Konto konnte nicht angelegt werden. Nur eingeladene E-Mail-Adressen sind möglich." : err.message); }
});
document.getElementById("code").addEventListener("submit", async (e) => {
  e.preventDefault(); fehler("");
  try { weiter(await senden("/two-factor/verify-totp", { code: document.getElementById("totp").value })); } catch (err) { fehler(err.message); }
});`,
);

const BEREICHE: Record<string, string> = {
  "rebell:lesen": "Unternehmen, Konten und Buchungen lesen",
  "rebell:schreiben": "Buchungen als Entwurf erfassen und stornieren",
  offline_access: "Angemeldet bleiben, ohne jedes Mal neu anzumelden",
  openid: "Deine Anmeldung bestätigen",
  profile: "Deinen Namen sehen",
  email: "Deine E-Mail-Adresse sehen",
};

const ZUSTIMMEN = seite(
  "Zugriff erlauben",
  `<h1>Zugriff erlauben</h1>
  <p><strong id="client">Eine Anwendung</strong> möchte mit deinen Rechten auf Rebell zugreifen:</p>
  <ul id="bereiche"></ul>
  <p>Buchungen entstehen als Entwurf; gebucht wird erst, wenn ein Mensch sie freigibt.</p>
  <button id="ja">Erlauben</button><button id="nein" class="zweit">Ablehnen</button>`,
  `
const BEREICHE = ${JSON.stringify(BEREICHE)};
const q = new URLSearchParams(oauthQuery);
for (const s of (q.get("scope") || "").split(" ").filter(Boolean)) {
  const li = document.createElement("li"); li.textContent = BEREICHE[s] || s; document.getElementById("bereiche").append(li);
}
fetch("/v1/auth/oauth2/public-client?client_id=" + encodeURIComponent(q.get("client_id") || ""), { credentials: "same-origin" })
  .then((r) => r.ok ? r.json() : null).then((c) => { if (c && c.client_name) document.getElementById("client").textContent = c.client_name; }).catch(() => {});
async function antwort(accept) { fehler(""); try { weiter(await senden("/oauth2/consent", { accept })); } catch (err) { fehler(err.message); } }
document.getElementById("ja").addEventListener("click", () => antwort(true));
document.getElementById("nein").addEventListener("click", () => antwort(false));`,
);

export function seitenAnbinden(app: FastifyInstance): void {
  const kopf = {
    "content-type": "text/html; charset=utf-8",
    "cache-control": "no-store",
    "x-frame-options": "DENY",
    "referrer-policy": "no-referrer",
    "content-security-policy": "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
  };
  app.get("/anmelden", { schema: { hide: true } }, async (_req, reply) => reply.headers(kopf).send(ANMELDEN));
  app.get("/zustimmen", { schema: { hide: true } }, async (_req, reply) => reply.headers(kopf).send(ZUSTIMMEN));
}
