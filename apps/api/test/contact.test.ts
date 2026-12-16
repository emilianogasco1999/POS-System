import express from 'express';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { MailerError } from '../src/application/mailer.js';
import { setMailerForTests } from '../src/infrastructure/mailer-registry.js';
import { createContactLimiter } from '../src/presentation/middlewares/rate-limiter.js';
import { FakeMailer } from './fakes/fake-mailer.js';

const app = createApp();
let mailer: FakeMailer;

const valid = {
  firstName: 'Carlos',
  lastName: 'Jiménez',
  businessName: 'Bar La Esquina',
  email: 'carlos@bar.com',
  whatsapp: '+54 11 1234 5678',
  plan: 'premium',
  requestType: 'demo',
  message: 'Tenemos 2 barras',
};

beforeEach(() => {
  mailer = new FakeMailer();
  setMailerForTests(mailer);
});

afterEach(() => {
  setMailerForTests(null);
});

describe('landing contact form', () => {
  it('emails the Tano inbox with the business and plan in the subject', async () => {
    const res = await request(app).post('/api/public/contact').send(valid);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ data: { sent: true } });
    expect(mailer.sent).toHaveLength(1);
    const mail = mailer.sent[0]!;
    expect(mail.to).toBe('powerlinktechnology.app@gmail.com');
    expect(mail.subject).toBe('[TANO] Solicitud de Bar La Esquina + Premium');
    expect(mail.replyTo).toBe('carlos@bar.com');
    expect(mail.text).toContain('Tenemos 2 barras');
    expect(mail.text).toContain('+54 11 1234 5678');
  });

  it('says the plan is undefined when none was chosen', async () => {
    const { plan: _plan, ...noPlan } = valid;
    const res = await request(app).post('/api/public/contact').send(noPlan);
    expect(res.status).toBe(200);
    expect(mailer.sent[0]!.subject).toBe('[TANO] Solicitud de Bar La Esquina + Plan sin definir');
  });

  it('keeps line breaks out of the subject', async () => {
    await request(app)
      .post('/api/public/contact')
      .send({ ...valid, businessName: 'Bar\r\nBcc: x@y.com' });
    expect(mailer.sent[0]!.subject).not.toMatch(/[\r\n]/);
  });

  it('rejects an invalid payload without sending', async () => {
    const res = await request(app).post('/api/public/contact').send({ ...valid, email: 'nope' });
    expect(res.status).toBe(400);
    expect(mailer.sent).toHaveLength(0);
  });

  it('pretends success but sends nothing when the honeypot is filled', async () => {
    const res = await request(app).post('/api/public/contact').send({ ...valid, website: 'http://spam.test' });
    expect(res.status).toBe(200);
    expect(mailer.sent).toHaveLength(0);
  });

  it('answers 503 when email delivery is not configured', async () => {
    mailer.failNext = new MailerError('NOT_CONFIGURED', 'off');
    const res = await request(app).post('/api/public/contact').send(valid);
    expect(res.status).toBe(503);
    expect(res.body.code).toBe('CONTACT_UNAVAILABLE');
  });

  it('answers 502 when the provider fails', async () => {
    mailer.failNext = new MailerError('UNAVAILABLE', 'down');
    const res = await request(app).post('/api/public/contact').send(valid);
    expect(res.status).toBe(502);
    expect(res.body.code).toBe('CONTACT_SEND_FAILED');
  });

  it('rate-limits with the RATE_LIMITED code once the cap is exceeded', async () => {
    const limited = express();
    limited.post('/contact', createContactLimiter(1), (_req, res) => {
      res.json({});
    });
    expect((await request(limited).post('/contact')).status).toBe(200);
    const blocked = await request(limited).post('/contact');
    expect(blocked.status).toBe(429);
    expect(blocked.body.code).toBe('RATE_LIMITED');
  });
});
