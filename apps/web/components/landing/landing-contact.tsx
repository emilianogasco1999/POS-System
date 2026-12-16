'use client';

import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { isAxiosError } from 'axios';
import { Clock, DollarSign, Users } from 'lucide-react';
import { contactRequestSchema, type ContactRequestFormInput, type ContactRequestInput } from '@tano/shared';
import { apiClient } from '@/core/api/api.client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';

const highlights = [
  {
    icon: Clock,
    title: 'Respuesta en menos de 24 horas',
    desc: 'Te contactamos por WhatsApp o email para coordinar la demo.',
  },
  {
    icon: DollarSign,
    title: 'Período de prueba sin costo',
    desc: 'Probás el sistema real con tus productos y tu equipo, sin tarjeta de crédito.',
  },
  {
    icon: Users,
    title: 'Configuración incluida',
    desc: 'Te ayudamos a cargar el catálogo, configurar los roles y conectar Mercado Pago.',
  },
];

const REQUEST_TYPES = [
  { value: 'demo', label: 'Quiero una demo', sub: 'Gratuita' },
  { value: 'contratar', label: 'Quiero contratar', sub: 'Con prueba incluida' },
] as const;

function FieldError({ children }: { children: React.ReactNode }) {
  return (
    <p role="alert" className="text-xs text-destructive">
      {children}
    </p>
  );
}

const FIELD_ERRORS = {
  firstName: 'Ingresá tu nombre',
  businessName: 'Ingresá el nombre de tu bar o restaurante',
  email: 'Ingresá un email válido',
  whatsapp: 'Usá solo números, espacios, + y -',
} as const;

function submitErrorMessage(error: unknown): string {
  if (isAxiosError(error)) {
    if (error.response?.status === 429) return 'Hiciste muchos intentos. Probá de nuevo en un rato.';
    if (error.response?.status === 503) return 'El envío de solicitudes no está disponible por ahora. Escribinos por WhatsApp.';
  }
  return 'No pudimos enviar tu solicitud. Probá de nuevo en unos minutos.';
}

export function LandingContact() {
  const [submitted, setSubmitted] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ContactRequestFormInput, unknown, ContactRequestInput>({
    resolver: zodResolver(contactRequestSchema),
    defaultValues: { requestType: 'demo', plan: undefined },
  });

  async function onSubmit(values: ContactRequestInput) {
    setSubmitError(null);
    try {
      await apiClient.post('/api/public/contact', values);
      setSubmitted(true);
    } catch (error) {
      setSubmitError(submitErrorMessage(error));
    }
  }

  return (
    <section
      id="contacto"
      aria-labelledby="contacto-heading"
      className="py-16 md:py-24 px-5 md:px-8"
    >
      <div className="max-w-[1100px] mx-auto">
        <div className="grid grid-cols-1 md:grid-cols-[1fr_480px] gap-12 md:gap-20 items-start">

          {/* Info */}
          <div>
            <p className="text-xs font-medium text-primary uppercase tracking-widest mb-4">
              Demo y contratación
            </p>
            <h2
              id="contacto-heading"
              className="text-3xl md:text-4xl font-medium tracking-tight text-foreground mb-4"
            >
              Probalo en tu bar sin costo
            </h2>
            <p className="text-muted-foreground leading-relaxed mb-8">
              Completá el formulario y te contactamos para configurar tu cuenta de prueba y hacer una demo personalizada.
            </p>

            <ul className="flex flex-col gap-4" role="list">
              {highlights.map(({ icon: Icon, title, desc }) => (
                <li key={title} className="flex gap-3">
                  <div className="w-8 h-8 rounded-lg bg-primary/10 flex items-center justify-center shrink-0 mt-0.5">
                    <Icon className="w-4 h-4 text-primary" strokeWidth={1.8} aria-hidden />
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-foreground mb-0.5">{title}</p>
                    <p className="text-sm text-muted-foreground leading-relaxed">{desc}</p>
                  </div>
                </li>
              ))}
            </ul>
          </div>

          {/* Form */}
          <div className="bg-card border border-border rounded-2xl p-7 md:p-8">
            <h3 className="text-lg font-semibold text-foreground mb-1">Solicitá tu demo</h3>
            <p className="text-sm text-muted-foreground mb-6">
              O completá el formulario para contratar directamente.
            </p>

            {submitted ? (
              <div className="py-8 text-center">
                <div className="w-10 h-10 rounded-full bg-emerald-500/10 flex items-center justify-center mx-auto mb-3">
                  <svg className="w-5 h-5 text-emerald-500" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden>
                    <polyline points="20 6 9 17 4 12" />
                  </svg>
                </div>
                <p className="text-sm font-semibold text-foreground mb-1">Solicitud enviada</p>
                <p className="text-sm text-muted-foreground">Te contactamos en menos de 24 horas.</p>
              </div>
            ) : (
              <form onSubmit={handleSubmit(onSubmit)} noValidate className="relative flex flex-col gap-4">
                {/* Honeypot: hidden from people, bots fill it in. */}
                <input
                  type="text"
                  tabIndex={-1}
                  autoComplete="off"
                  aria-hidden
                  className="absolute -left-[9999px] h-0 w-0 opacity-0"
                  {...register('website')}
                />

                <div className="grid grid-cols-2 gap-3">
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="nombre">Nombre</Label>
                    <Input id="nombre" type="text" placeholder="Carlos" autoComplete="given-name" aria-invalid={!!errors.firstName} {...register('firstName')} />
                    {errors.firstName && <FieldError>{FIELD_ERRORS.firstName}</FieldError>}
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="apellido">Apellido</Label>
                    <Input id="apellido" type="text" placeholder="Jiménez" autoComplete="family-name" {...register('lastName')} />
                  </div>
                </div>

                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="negocio">Nombre del bar o restaurante</Label>
                  <Input id="negocio" type="text" placeholder="Bar La Esquina" aria-invalid={!!errors.businessName} {...register('businessName')} />
                  {errors.businessName && <FieldError>{FIELD_ERRORS.businessName}</FieldError>}
                </div>

                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="email">Email</Label>
                  <Input id="email" type="email" placeholder="carlos@bar.com" autoComplete="email" aria-invalid={!!errors.email} {...register('email')} />
                  {errors.email && <FieldError>{FIELD_ERRORS.email}</FieldError>}
                </div>

                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="whatsapp">WhatsApp</Label>
                  <Input id="whatsapp" type="tel" placeholder="+54 11 1234 5678" autoComplete="tel" aria-invalid={!!errors.whatsapp} {...register('whatsapp')} />
                  {errors.whatsapp && <FieldError>{FIELD_ERRORS.whatsapp}</FieldError>}
                </div>

                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="plan">Plan de interés</Label>
                  <select
                    id="plan"
                    {...register('plan', { setValueAs: (v: string) => (v === '' ? undefined : v) })}
                    className="flex h-9 w-full rounded-lg border border-input bg-input/50 px-3 py-2 text-sm text-foreground transition-colors focus:outline-none focus:ring-2 focus:ring-ring"
                  >
                    <option value="">Todavía no sé</option>
                    <option value="estandar">Estándar — $50.000/mes</option>
                    <option value="premium">Premium — $70.000/mes</option>
                  </select>
                </div>

                <fieldset className="flex flex-col gap-2">
                  <legend className="text-sm font-medium text-foreground mb-2">Tipo de solicitud</legend>
                  <div className="grid grid-cols-2 gap-2">
                    {REQUEST_TYPES.map(({ value, label, sub }) => (
                      <label
                        key={value}
                        className="flex flex-col gap-0.5 p-3 border border-border rounded-lg cursor-pointer has-[:checked]:border-primary has-[:checked]:bg-primary/5 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring transition-colors"
                      >
                        <input type="radio" value={value} className="sr-only" {...register('requestType')} />
                        <span className="text-sm font-medium text-foreground">{label}</span>
                        <span className="text-xs text-muted-foreground">{sub}</span>
                      </label>
                    ))}
                  </div>
                </fieldset>

                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="mensaje">Contanos tu bar (opcional)</Label>
                  <Textarea
                    id="mensaje"
                    {...register('message')}
                    placeholder="Cuántas barras tienen, si tienen cocina, cuántos turnos por semana…"
                  />
                </div>

                {submitError && (
                  <p role="alert" className="text-sm text-destructive">
                    {submitError}
                  </p>
                )}

                <Button type="submit" className="w-full mt-1" size="lg" disabled={isSubmitting}>
                  {isSubmitting ? 'Enviando…' : 'Enviar solicitud'}
                </Button>

                <p className="text-xs text-muted-foreground/70 text-center">
                  Tu información no se comparte con terceros.
                </p>
              </form>
            )}
          </div>

        </div>
      </div>
    </section>
  );
}
