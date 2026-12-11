/**
 * Spanish message for an authentication failure (business login, operator PIN or supervisor PIN), chosen by
 * HTTP status. Returns null for any other error, so the caller keeps its own message.
 */
export function authErrorMessage(err: unknown, kind: 'business' | 'pin'): string | null {
  const status = (err as { response?: { status?: number } })?.response?.status;

  if (status === 429) {
    // The PIN limit counts per device; the business login limit counts per network (IP).
    return kind === 'pin'
      ? 'Demasiados intentos fallidos desde este dispositivo. Se podrá volver a intentar en unos minutos.'
      : 'Demasiados intentos fallidos desde esta red. Se podrá volver a intentar en unos minutos.';
  }
  if (status === 423) {
    return 'Este perfil está bloqueado por demasiados PIN incorrectos. Se desbloquea en unos minutos, o un administrador de Tano puede blanquear el PIN.';
  }
  if (status === 401) return kind === 'pin' ? 'PIN incorrecto. Intenta nuevamente.' : 'Email o contraseña incorrectos.';
  return null;
}
