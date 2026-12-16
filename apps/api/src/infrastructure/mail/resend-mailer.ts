import { MailerError, type Mailer, type OutgoingEmail } from '../../application/mailer.js';

const TIMEOUT_MS = 10_000;

export interface ResendMailerConfig {
  /** Undefined when RESEND_API_KEY is not set: every send answers NOT_CONFIGURED. */
  apiKey: string | undefined;
  from: string;
  baseUrl: string;
}

/** Resend through its REST API (one POST), so there is no SDK dependency to keep up to date. */
export function createResendMailer(config: ResendMailerConfig): Mailer {
  return {
    async send(email: OutgoingEmail): Promise<void> {
      if (!config.apiKey) throw new MailerError('NOT_CONFIGURED', 'Email delivery is not configured');

      let res: Response;
      try {
        res = await fetch(`${config.baseUrl}/emails`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${config.apiKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            from: config.from,
            to: [email.to],
            subject: email.subject,
            text: email.text,
            ...(email.replyTo ? { reply_to: email.replyTo } : {}),
          }),
          signal: AbortSignal.timeout(TIMEOUT_MS),
        });
      } catch {
        throw new MailerError('UNAVAILABLE', 'Resend did not respond');
      }

      if (res.ok) return;
      const retryable = res.status === 429 || res.status >= 500;
      throw new MailerError(retryable ? 'UNAVAILABLE' : 'REJECTED', `Resend answered ${res.status}`);
    },
  };
}
