import type { Mailer } from '../application/mailer.js';
import { env } from '../config/env.js';
import { createResendMailer } from './mail/resend-mailer.js';

let override: Mailer | null = null;
let real: Mailer | null = null;

/** The mailer routes must use. Tests replace it with `setMailerForTests`. */
export function getMailer(): Mailer {
  if (override) return override;
  real ??= createResendMailer({
    apiKey: env.RESEND_API_KEY,
    from: env.MAIL_FROM,
    baseUrl: env.RESEND_API_BASE_URL,
  });
  return real;
}

/** Swaps in a fake (or restores the real one with null). Tests only. */
export function setMailerForTests(mailer: Mailer | null): void {
  override = mailer;
}
