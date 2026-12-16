import { MailerError, type Mailer, type OutgoingEmail } from '../../src/application/mailer.js';

/** In-memory Mailer: tests never touch the network. */
export class FakeMailer implements Mailer {
  sent: OutgoingEmail[] = [];
  /** When set, the next send rejects with this error. */
  failNext: MailerError | null = null;

  async send(email: OutgoingEmail): Promise<void> {
    if (this.failNext) {
      const err = this.failNext;
      this.failNext = null;
      throw err;
    }
    this.sent.push(email);
  }
}
