'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { toast } from 'sonner';
import { createPlatformTenantSchema, type TenantPlan } from '@tano/shared';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Field, PIN_ERROR, PIN_HINT, PIN_MISMATCH, digitsOnly, slugify } from '@/components/platform/platform-ui';
import { createPlatformTenant, platformErrorInfo } from '@/core/api/platform';
import { cn } from '@/lib/utils';

const DEFAULT_REGISTERS: Record<TenantPlan, number> = { standard: 2, premium: 6 };

type FieldName =
  | 'businessName'
  | 'email'
  | 'password'
  | 'slug'
  | 'whatsappNumber'
  | 'plan'
  | 'maxCashRegisters'
  | 'adminName'
  | 'adminPin'
  | 'adminPinConfirm';
type Errors = Partial<Record<FieldName, string>>;

/** Spanish text for each field; the shared schema (English) only decides which fields fail. */
const FIELD_MESSAGES: Record<Exclude<FieldName, 'adminPinConfirm'>, string> = {
  businessName: 'Ingresa el nombre del bar (máx. 120 caracteres)',
  email: 'Ingresa un email válido',
  password: 'La contraseña debe tener entre 8 y 100 caracteres',
  slug: 'De 3 a 60 caracteres: minúsculas, números y guiones simples',
  whatsappNumber: 'Solo dígitos, de 8 a 15, sin "+" (ej. 5493815551234)',
  plan: 'Elige un plan',
  maxCashRegisters: 'Debe ser un número entre 1 y 20',
  adminName: 'Ingresa el nombre del administrador (máx. 80 caracteres)',
  adminPin: PIN_ERROR,
};

export default function NewTenantPage() {
  const router = useRouter();
  const [businessName, setBusinessName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [slug, setSlug] = useState('');
  const [slugEdited, setSlugEdited] = useState(false);
  const [whatsapp, setWhatsapp] = useState('');
  const [plan, setPlan] = useState<TenantPlan>('standard');
  const [registers, setRegisters] = useState(String(DEFAULT_REGISTERS.standard));
  const [registersEdited, setRegistersEdited] = useState(false);
  const [adminName, setAdminName] = useState('');
  const [adminPin, setAdminPin] = useState('');
  const [adminPinConfirm, setAdminPinConfirm] = useState('');
  const [errors, setErrors] = useState<Errors>({});
  const [saving, setSaving] = useState(false);

  const clearError = (field: FieldName) => setErrors((prev) => ({ ...prev, [field]: undefined }));

  const changeName = (value: string) => {
    setBusinessName(value);
    if (!slugEdited) setSlug(slugify(value));
    clearError('businessName');
    if (!slugEdited) clearError('slug');
  };

  const changePlan = (next: TenantPlan) => {
    setPlan(next);
    if (!registersEdited) setRegisters(String(DEFAULT_REGISTERS[next]));
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const maxCashRegisters = registers.trim() === '' ? Number.NaN : Number(registers);
    const parsed = createPlatformTenantSchema.safeParse({
      businessName,
      email,
      password,
      slug,
      whatsappNumber: whatsapp.trim() === '' ? null : whatsapp,
      plan,
      maxCashRegisters,
      adminName,
      adminPin,
    });

    const next: Errors = {};
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        const field = issue.path[0] as keyof typeof FIELD_MESSAGES;
        if (field in FIELD_MESSAGES) next[field] = FIELD_MESSAGES[field];
      }
    }
    if (adminPin !== adminPinConfirm) next.adminPinConfirm = PIN_MISMATCH;
    setErrors(next);
    if (!parsed.success || Object.keys(next).length > 0) return;

    setSaving(true);
    try {
      const created = await createPlatformTenant(parsed.data);
      toast.success(`Bar "${created.tenant.businessName}" creado`);
      router.push(`/platform/tenants/${created.tenant.id}`);
    } catch (err) {
      const { status, message, details } = platformErrorInfo(err);
      if (status === 409 && message === 'Email already in use') {
        setErrors({ email: 'Ese email ya está en uso' });
      } else if (status === 409 && message === 'Slug already in use') {
        setErrors({ slug: 'Ese slug ya está en uso' });
      } else if (status === 400 && details) {
        const fromServer: Errors = {};
        for (const key of Object.keys(details)) {
          if (key in FIELD_MESSAGES) fromServer[key as keyof typeof FIELD_MESSAGES] = FIELD_MESSAGES[key as keyof typeof FIELD_MESSAGES];
        }
        setErrors(fromServer);
        toast.error('Revisa los campos marcados');
      } else if (status === 429) {
        toast.error('Demasiados intentos. Espera un momento.');
      } else {
        toast.error('No se pudo crear el bar');
      }
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <div>
        <Link href="/platform" className="mb-2 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft className="size-4" />
          Bares
        </Link>
        <h1 className="text-xl font-bold tracking-tight">Nuevo bar</h1>
      </div>

      <form onSubmit={submit} noValidate className="space-y-6 rounded-2xl bg-card p-4 ring-1 ring-border sm:p-6">
        <section className="space-y-4">
          <h2 className="text-sm font-semibold">Datos del bar</h2>
          <Field id="businessName" label="Nombre del bar" value={businessName} onChange={(e) => changeName(e.target.value)} error={errors.businessName} autoComplete="off" />
          <Field
            id="slug"
            label="Slug de la carta"
            value={slug}
            onChange={(e) => {
              setSlug(e.target.value);
              setSlugEdited(true);
              clearError('slug');
            }}
            error={errors.slug}
            hint={slug ? `Carta pública: /m/${slug}` : 'Se sugiere a partir del nombre'}
            autoComplete="off"
          />
          <Field
            id="whatsapp"
            label="WhatsApp (opcional)"
            inputMode="numeric"
            value={whatsapp}
            onChange={(e) => {
              setWhatsapp(e.target.value);
              clearError('whatsappNumber');
            }}
            error={errors.whatsappNumber}
            hint="Con código de país, sin +"
            autoComplete="off"
          />
        </section>

        <section className="space-y-4">
          <h2 className="text-sm font-semibold">Acceso del bar</h2>
          <Field id="email" label="Email de acceso" type="email" value={email} onChange={(e) => { setEmail(e.target.value); clearError('email'); }} error={errors.email} autoComplete="off" />
          <Field id="password" label="Contraseña" type="password" value={password} onChange={(e) => { setPassword(e.target.value); clearError('password'); }} error={errors.password} hint="Mínimo 8 caracteres" autoComplete="new-password" />
        </section>

        <section className="space-y-4">
          <h2 className="text-sm font-semibold">Plan</h2>
          <div className="space-y-1.5">
            <Label>Plan</Label>
            <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Plan">
              {(['standard', 'premium'] as const).map((p) => (
                <button
                  key={p}
                  type="button"
                  role="radio"
                  aria-checked={plan === p}
                  onClick={() => changePlan(p)}
                  className={cn(
                    'rounded-2xl border px-3 py-2 text-sm font-medium transition-colors',
                    plan === p ? 'border-primary bg-accent text-foreground' : 'border-border bg-background text-muted-foreground hover:bg-muted',
                  )}
                >
                  {p === 'premium' ? 'Premium' : 'Estándar'}
                </button>
              ))}
            </div>
          </div>
          <Field
            id="maxCashRegisters"
            label="Tope de cajas"
            type="number"
            inputMode="numeric"
            min={1}
            max={20}
            value={registers}
            onChange={(e) => {
              setRegisters(e.target.value);
              setRegistersEdited(true);
              clearError('maxCashRegisters');
            }}
            error={errors.maxCashRegisters}
            hint={`Por defecto ${DEFAULT_REGISTERS[plan]} para este plan`}
          />
        </section>

        <section className="space-y-4">
          <h2 className="text-sm font-semibold">Primer administrador</h2>
          <Field id="adminName" label="Nombre del administrador" value={adminName} onChange={(e) => { setAdminName(e.target.value); clearError('adminName'); }} error={errors.adminName} autoComplete="off" />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              id="adminPin"
              label="PIN del administrador"
              type="password"
              inputMode="numeric"
              autoComplete="new-password"
              value={adminPin}
              onChange={(e) => { setAdminPin(digitsOnly(e.target.value)); clearError('adminPin'); }}
              error={errors.adminPin}
              hint={PIN_HINT}
            />
            <Field
              id="adminPinConfirm"
              label="Confirmar PIN"
              type="password"
              inputMode="numeric"
              autoComplete="new-password"
              value={adminPinConfirm}
              onChange={(e) => { setAdminPinConfirm(digitsOnly(e.target.value)); clearError('adminPinConfirm'); }}
              error={errors.adminPinConfirm}
            />
          </div>
        </section>

        <div className="flex justify-end gap-2">
          <Link href="/platform" className="inline-flex h-9 items-center rounded-2xl border border-border px-4 text-sm font-medium hover:bg-muted">
            Cancelar
          </Link>
          <Button type="submit" size="lg" disabled={saving}>
            {saving ? 'Creando…' : 'Crear bar'}
          </Button>
        </div>
      </form>
    </div>
  );
}
