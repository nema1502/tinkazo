/** Lo que esos dos celulares esperan a la sala. Al vencer dicen lo mismo que sin señal, y se puede probar otra vez. */
export const PLAZO_DE_LA_SALA_MS = 8_000;

/**
 * Corre `hacer` con un tiempo límite: al vencer, corta el pedido y falla, aunque quien contesta (en las pruebas, un `fetch` falso) no
 * escuche la señal. Lo que se lee adentro de `hacer`, como el cuerpo de la respuesta, tiene el mismo límite: con mala señal también eso
 * puede quedar a medias.
 *
 * Vive aparte para que el celular de quien participa (`src/sala/participante.ts`) y el del encargado de un equipo (`src/sala/equipos.ts`)
 * lo usen sin bajar lo de los enlaces cortos.
 */
export async function conEspera<T>(ms: number, hacer: (senal: AbortSignal) => Promise<T>): Promise<T> {
  const ctl = new AbortController();
  const vence = new Promise<never>((_, rechazar) => {
    ctl.signal.addEventListener("abort", () => rechazar(new Error("corto-espera")), { once: true });
  });
  const t = setTimeout(() => ctl.abort(), ms);
  try {
    return await Promise.race([hacer(ctl.signal), vence]);
  } finally {
    clearTimeout(t);
  }
}
