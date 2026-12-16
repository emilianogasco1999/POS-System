/**
 * Port to the transactional email provider (Resend today).
 * Routes obtain an implementation through `getMailer()`; tests swap in a fake.
 */

export interface OutgoingEmail {
  to: string;
  subject: string;
  text: string;
  /** Lets "Reply" in the inbox answer the person who filled the form. */
  replyTo?: string;
}

export interface Mailer {
  send(email: OutgoingEmail): Promise<void>;
}

export type MailerErrorCode =
  /** No API key configured: the feature is switched off. */
  | 'NOT_CONFIGURED'
  /** The provider refused the request (bad sender, unverified domain, invalid data). */
  | 'REJECTED'
  /** Timeout, network failure, 429 or 5xx. */
  | 'UNAVAILABLE';

export class MailerError extends Error {
  constructor(
    public readonly code: MailerErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'MailerError';
  }
}
