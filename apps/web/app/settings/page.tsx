'use client';

import { useEffect, useState } from 'react';
import { Copy, Download } from 'lucide-react';
import QRCode from 'qrcode';
import { toast } from 'sonner';
import { linkMercadoPagoSchema, updateBusinessSettingsSchema, type MercadoPagoLinkStatus } from '@tano/shared';
import { PosShell } from '@/components/layout/pos-shell';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { apiClient } from '@/core/api/api.client';

interface BusinessSettings {
  slug: string;
  whatsappNumber: string | null;
  businessName: string;
}

function errorMessage(err: unknown, fallback: string): string {
  const data = (err as { response?: { data?: { code?: string; error?: string } } })?.response?.data;
  if (data?.code === 'MP_INVALID_TOKEN') return 'Mercado Pago no aceptó el access token. Revisá que sea el de producción.';
  if (data?.code === 'MP_NOT_CONFIGURED') return 'Mercado Pago no está configurado en el servidor.';
  if (data?.code === 'MP_UNAVAILABLE') return 'Mercado Pago no responde. Probá de nuevo en unos minutos.';
  return data?.error ?? fallback;
}

function MercadoPagoSection() {
  const [link, setLink] = useState<MercadoPagoLinkStatus | null>(null);
  const [accessToken, setAccessToken] = useState('');
  const [webhookSecret, setWebhookSecret] = useState('');
  const [city, setCity] = useState('San Miguel de Tucumán');
  const [state, setState] = useState('Tucumán');
  const [latitude, setLatitude] = useState('-26.8241');
  const [longitude, setLongitude] = useState('-65.2226');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    apiClient
      .get<{ data: MercadoPagoLinkStatus }>('/api/payment-settings/mercadopago')
      .then((res) => setLink(res.data.data))
      .catch(() => toast.error('No se pudo cargar Mercado Pago'));
  }, []);

  const handleLink = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = linkMercadoPagoSchema.safeParse({
      accessToken,
      webhookSecret: webhookSecret.trim() === '' ? undefined : webhookSecret,
      store: { city, state, latitude: Number(latitude), longitude: Number(longitude) },
    });
    if (!parsed.success) {
      toast.error(parsed.error.issues[0]?.message ?? 'Datos inválidos');
      return;
    }
    setSaving(true);
    try {
      const res = await apiClient.put<{ data: MercadoPagoLinkStatus }>('/api/payment-settings/mercadopago', parsed.data);
      setLink(res.data.data);
      // Never keep the token in the page after saving.
      setAccessToken('');
      setWebhookSecret('');
      toast.success('Mercado Pago vinculado');
    } catch (err: unknown) {
      toast.error(errorMessage(err, 'No se pudo vincular Mercado Pago'));
    } finally {
      setSaving(false);
    }
  };

  const handleUnlink = async () => {
    if (!window.confirm('¿Desvincular Mercado Pago? Dejarás de poder cobrar con QR hasta volver a vincularlo.')) return;
    try {
      const res = await apiClient.delete<{ data: MercadoPagoLinkStatus }>('/api/payment-settings/mercadopago');
      setLink(res.data.data);
      toast.success('Mercado Pago desvinculado');
    } catch (err: unknown) {
      toast.error(errorMessage(err, 'No se pudo desvincular'));
    }
  };

  const copyWebhook = async () => {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link.webhookUrl);
      toast.success('Dirección copiada');
    } catch {
      toast.error('No se pudo copiar');
    }
  };

  return (
    <section className="space-y-4 rounded-2xl border border-border bg-card p-5 lg:col-span-2">
      <div>
        <h2 className="text-base font-bold">Mercado Pago</h2>
        <p className="text-sm text-muted-foreground">Cobrá con QR por el monto exacto de cada venta.</p>
      </div>

      {link?.linked ? (
        <div className="space-y-4">
          <div className="grid gap-1 text-sm">
            <p className="font-semibold text-emerald-600">Vinculado · token terminado en ••••{link.tokenLast4}</p>
            <p className="text-muted-foreground">Usuario de Mercado Pago: {link.userId}</p>
            {link.linkedAt && (
              <p className="text-muted-foreground">Vinculado el {new Date(link.linkedAt).toLocaleString('es-AR')}</p>
            )}
            <p className="text-muted-foreground">
              {link.webhookSecretSet ? 'Clave secreta del webhook guardada.' : 'Sin clave secreta del webhook (las notificaciones no se validan).'}
            </p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="mp-webhook-url">Dirección de notificaciones (webhook)</Label>
            <div className="flex gap-2">
              <Input id="mp-webhook-url" value={link.webhookUrl} readOnly />
              <Button type="button" variant="outline" onClick={copyWebhook}>
                <Copy className="mr-2 h-4 w-4" />
                Copiar
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              Pegala en Mercado Pago &gt; Tus integraciones &gt; Webhooks, con el evento &quot;Order&quot;.
            </p>
          </div>
          <Button type="button" variant="outline" onClick={handleUnlink}>
            Desvincular
          </Button>
        </div>
      ) : (
        <form onSubmit={handleLink} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="mp-token">Access token</Label>
            <Input
              id="mp-token"
              type="password"
              value={accessToken}
              onChange={(e) => setAccessToken(e.target.value)}
              placeholder="APP_USR-…"
              autoComplete="off"
            />
            <p className="text-xs text-muted-foreground">
              Lo encontrás en Mercado Pago &gt; Tus integraciones &gt; Credenciales de producción. Se guarda cifrado y no se vuelve a mostrar.
            </p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="mp-secret">Clave secreta del webhook (opcional)</Label>
            <Input
              id="mp-secret"
              type="password"
              value={webhookSecret}
              onChange={(e) => setWebhookSecret(e.target.value)}
              autoComplete="off"
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="mp-city">Ciudad del local</Label>
              <Input id="mp-city" value={city} onChange={(e) => setCity(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="mp-state">Provincia</Label>
              <Input id="mp-state" value={state} onChange={(e) => setState(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="mp-lat">Latitud</Label>
              <Input id="mp-lat" value={latitude} onChange={(e) => setLatitude(e.target.value)} inputMode="decimal" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="mp-lng">Longitud</Label>
              <Input id="mp-lng" value={longitude} onChange={(e) => setLongitude(e.target.value)} inputMode="decimal" />
            </div>
          </div>
          <Button type="submit" disabled={saving || !link} className="w-full sm:w-auto">
            {saving ? 'Vinculando…' : 'Vincular Mercado Pago'}
          </Button>
        </form>
      )}
    </section>
  );
}

export default function SettingsPage() {
  const [settings, setSettings] = useState<BusinessSettings | null>(null);
  const [slug, setSlug] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [saving, setSaving] = useState(false);
  const [qr, setQr] = useState<string | null>(null);

  useEffect(() => {
    apiClient
      .get<{ data: BusinessSettings }>('/api/tenants/settings')
      .then((res) => {
        setSettings(res.data.data);
        setSlug(res.data.data.slug);
        setWhatsapp(res.data.data.whatsappNumber ?? '');
      })
      .catch(() => toast.error('No se pudo cargar la configuración'));
  }, []);

  const publicUrl = settings && typeof window !== 'undefined' ? `${window.location.origin}/m/${settings.slug}` : '';

  useEffect(() => {
    if (!publicUrl) return;
    let ignore = false;
    QRCode.toDataURL(publicUrl, { width: 512, margin: 2 })
      .then((url) => {
        if (!ignore) setQr(url);
      })
      .catch(() => undefined);
    return () => {
      ignore = true;
    };
  }, [publicUrl]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const payload = { slug: slug.trim(), whatsappNumber: whatsapp.trim() === '' ? null : whatsapp.trim() };
    const parsed = updateBusinessSettingsSchema.safeParse(payload);
    if (!parsed.success) {
      toast.error(parsed.error.issues[0]?.message ?? 'Datos inválidos');
      return;
    }
    setSaving(true);
    try {
      const res = await apiClient.patch<{ data: BusinessSettings }>('/api/tenants/settings', parsed.data);
      setSettings(res.data.data);
      setSlug(res.data.data.slug);
      setWhatsapp(res.data.data.whatsappNumber ?? '');
      toast.success('Configuración guardada');
    } catch (err: unknown) {
      const status = (err as { response?: { status?: number } })?.response?.status;
      toast.error(status === 409 ? 'Esa dirección ya está en uso' : 'No se pudo guardar la configuración');
    } finally {
      setSaving(false);
    }
  };

  const handleDownload = () => {
    if (!qr || !settings) return;
    const link = document.createElement('a');
    link.href = qr;
    link.download = `carta-${settings.slug}.png`;
    link.click();
  };

  return (
    <PosShell title="Configuración">
      <div className="mx-auto grid max-w-4xl gap-6 p-4 lg:grid-cols-2 lg:p-6">
        <form onSubmit={handleSave} className="space-y-5 rounded-2xl border border-border bg-card p-5">
          <div>
            <h2 className="text-base font-bold">Carta pública</h2>
            <p className="text-sm text-muted-foreground">Administrá la dirección de tu carta y el WhatsApp de pedidos.</p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="slug">Dirección de la carta</Label>
            <Input
              id="slug"
              value={slug}
              onChange={(e) => setSlug(e.target.value.toLowerCase())}
              placeholder="mi-bar"
              maxLength={60}
              autoComplete="off"
            />
            <p className="text-xs text-muted-foreground">Minúsculas, números y guiones. Entre 3 y 60 caracteres.</p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="whatsapp">WhatsApp para pedidos</Label>
            <Input
              id="whatsapp"
              value={whatsapp}
              onChange={(e) => setWhatsapp(e.target.value.replace(/\D/g, ''))}
              placeholder="5493815551234"
              inputMode="numeric"
              maxLength={15}
              autoComplete="off"
            />
            <p className="text-xs text-muted-foreground">
              Solo números, con código de país y sin &quot;+&quot; (ej: 5493815551234).
            </p>
            {settings && settings.whatsappNumber === null && (
              <p className="text-xs font-medium text-amber-600">
                Sin WhatsApp la carta se ve pero no recibe pedidos.
              </p>
            )}
          </div>
          <Button type="submit" disabled={saving || !settings} className="w-full">
            {saving ? 'Guardando…' : 'Guardar cambios'}
          </Button>
        </form>

        <section className="space-y-4 rounded-2xl border border-border bg-card p-5">
          <div>
            <h2 className="text-base font-bold">Código QR</h2>
            <p className="text-sm text-muted-foreground">Imprimilo y pegalo en las mesas o la barra.</p>
          </div>
          {settings && (
            <a
              href={publicUrl}
              target="_blank"
              rel="noreferrer"
              className="block break-all text-sm font-medium text-primary underline"
            >
              {publicUrl}
            </a>
          )}
          <div className="flex justify-center">
            {qr ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={qr} alt="Código QR de la carta" className="h-56 w-56 rounded-xl border border-border bg-white" />
            ) : (
              <div className="h-56 w-56 animate-pulse rounded-xl bg-secondary" />
            )}
          </div>
          <Button type="button" variant="outline" onClick={handleDownload} disabled={!qr} className="w-full">
            <Download className="mr-2 h-4 w-4" />
            Descargar QR
          </Button>
        </section>

        <MercadoPagoSection />
      </div>
    </PosShell>
  );
}
