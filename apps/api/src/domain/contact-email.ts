import type { ContactRequestInput } from '@tano/shared';

const PLAN_LABELS = { estandar: 'Estándar', premium: 'Premium' } as const;
const REQUEST_TYPE_LABELS = { demo: 'Quiero una demo', contratar: 'Quiero contratar' } as const;

/** Collapses line breaks and repeated spaces: a header must never carry user-controlled newlines. */
function singleLine(value: string): string {
  return value.replace(/\s+/g, ' ').trim();
}

export function planLabel(plan: ContactRequestInput['plan']): string {
  return plan ? PLAN_LABELS[plan] : 'Plan sin definir';
}

/** "[TANO] Solicitud de <business> + <plan>" */
export function buildContactSubject(input: ContactRequestInput): string {
  return `[TANO] Solicitud de ${singleLine(input.businessName)} + ${planLabel(input.plan)}`;
}

export function buildContactBody(input: ContactRequestInput): string {
  const fullName = singleLine(`${input.firstName} ${input.lastName}`);
  const lines = [
    `Tipo de solicitud: ${REQUEST_TYPE_LABELS[input.requestType]}`,
    `Bar o restaurante: ${singleLine(input.businessName)}`,
    `Plan de interés: ${planLabel(input.plan)}`,
    '',
    `Nombre: ${fullName}`,
    `Email: ${input.email}`,
    `WhatsApp: ${input.whatsapp || '—'}`,
    '',
    'Mensaje:',
    input.message || '—',
  ];
  return lines.join('\n');
}
