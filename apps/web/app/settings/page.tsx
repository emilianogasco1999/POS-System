'use client';

import { useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import QRCode from 'qrcode';
import { toast } from 'sonner';
import { updateBusinessSettingsSchema } from '@tano/shared';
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
      </div>
    </PosShell>
  );
}
