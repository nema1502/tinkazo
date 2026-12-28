/**
 * Que la música se oiga también con el iPhone en silencio. Ahí el navegador calla el sonido de una página salvo que ella diga que lo suyo
 * es para escuchar. Se pide solo donde alguien tocó para oír un ritmo: en los sorteos, un celular en silencio sigue callado.
 * Lo entiende Safari desde iOS 17. En los demás no existe y no hace falta.
 */
export function sonarAunEnSilencio(): void {
  try {
    const sesion = (navigator as unknown as { audioSession?: { type: string } }).audioSession;
    if (sesion) sesion.type = "playback";
  } catch {
    /* si no lo deja, suena igual con el silencio sacado */
  }
}
