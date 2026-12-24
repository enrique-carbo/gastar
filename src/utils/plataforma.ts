/**
 * Detecta si la app corre en Android a partir del user agent del WebView.
 * Se usa para avisos de plataforma sin sumar plugins nativos.
 */
export function esAndroid(userAgent: string = navigator.userAgent): boolean {
  return /\bAndroid\b/i.test(userAgent);
}
