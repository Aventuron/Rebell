import { createTransport, type Transporter } from "nodemailer";

/** E-Mail-Versand (F11): Bestätigungslink, Entscheid über die Registrierung, Hinweis an die Super-Admins. */
export interface Nachricht {
  an: string;
  betreff: string;
  text: string;
}

export interface Post {
  senden(n: Nachricht): Promise<void>;
}

/** Versand über SMTP mit STARTTLS (im Betrieb Brevo, Port 587). */
export class SmtpPost implements Post {
  private readonly transport: Transporter;

  constructor(
    e: { host: string; port: number; benutzer: string; passwort: string },
    private readonly absender: string,
  ) {
    this.transport = createTransport({
      host: e.host,
      port: e.port,
      secure: e.port === 465,
      requireTLS: e.port !== 465,
      auth: { user: e.benutzer, pass: e.passwort },
      connectionTimeout: 10_000,
      socketTimeout: 20_000,
    });
  }

  async senden(n: Nachricht): Promise<void> {
    await this.transport.sendMail({ from: this.absender, to: n.an, subject: n.betreff, text: n.text });
  }
}

/** Für Tests: sammelt die Nachrichten, statt sie zu versenden. */
export class TestPost implements Post {
  readonly gesendet: Nachricht[] = [];
  /** true: der Versand schlägt fehl (Ausfall des Anbieters) */
  ausfall = false;

  async senden(n: Nachricht): Promise<void> {
    if (this.ausfall) throw new Error("Versand ausgefallen (Test)");
    this.gesendet.push(n);
  }
}

/** SMTP_HOST, SMTP_PORT (Standard 587), SMTP_USER, SMTP_PASSWORD, MAIL_ABSENDER; ohne diese Angaben kein Versand. */
export function postAusUmgebung(env: NodeJS.ProcessEnv = process.env): Post | null {
  const { SMTP_HOST: host, SMTP_USER: benutzer, SMTP_PASSWORD: passwort, MAIL_ABSENDER: absender } = env;
  if (!host || !benutzer || !passwort || !absender) return null;
  return new SmtpPost({ host, port: Number(env.SMTP_PORT ?? 587), benutzer, passwort }, `Rebell <${absender}>`);
}
