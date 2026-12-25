/**
 * Qué se hace con la fuente de una tarjeta de historia que no contestó bien (`scripts/check-lore.mjs`).
 *
 * Lo que se mide es que la cita no esté rota, y una cita rota es un 404, un 410 o un dominio que ya no existe. Un sitio ajeno que está
 * caído por un rato no dice nada de la cita: el 25 de diciembre de 2026 una fuente contestó 503 durante unos segundos en cuatro de sus
 * páginas y frenó un cambio que no tenía nada que ver. A eso se le vuelve a preguntar, y si sigue igual, se avisa.
 */

/**
 * El sitio contesta, pero no deja pasar a un robot: 401, 403 o 429. Le pasa a algunos diarios con los servidores de la integración
 * (El Deber, 2 de noviembre de 2026: 200 desde una casa, 403 desde la integración). La página existe.
 */
export const NO_DEJA_PASAR = new Set([401, 403, 429]);

/**
 * Los estados que vuelven solos: el sitio está sobrecargado o en mantenimiento (502, 503 y 504, y los que pone Cloudflare delante de uno que
 * tarda: 520, 522 y 524). Un 500 o un 501 fijos, un certificado vencido (526) o un servidor que ya no está (521, 523, 530) no se arreglan
 * esperando: se vuelve a preguntar por si acaso, y si siguen igual frenan como un 404.
 */
export const VUELVEN_SOLOS = new Set([502, 503, 504, 520, 522, 524]);

/** Vale la pena volver a preguntar: contestó 500 o más, o no llegó a contestar. Un nombre que no existe no es de un rato. */
export const esDeUnRato = ({ estado, codigo }) => (estado === undefined ? codigo !== "ENOTFOUND" : estado >= 500);

const dormir = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Pregunta por la página, y si parece caída por un rato vuelve a preguntar después de cada espera. Devuelve la última respuesta:
 * `{ ok, estado, codigo, motivo }`. `estado` falta si no contestó. Nunca lanza.
 */
export async function preguntar(url, { pedir = fetch, esperas = [5_000, 20_000], esperar = dormir, tope = 15_000 } = {}) {
  let ultima;
  for (let vez = 0; vez <= esperas.length; vez++) {
    if (vez > 0) await esperar(esperas[vez - 1]);
    try {
      const r = await pedir(url, { redirect: "follow", headers: { "user-agent": "tinkazo-check-lore" }, signal: AbortSignal.timeout(tope) });
      ultima = { ok: r.ok, estado: r.status, motivo: `respondió ${r.status}` };
    } catch (e) {
      const codigo = e?.cause?.code;
      ultima = { ok: false, codigo, motivo: `no respondió (${codigo ?? (e instanceof Error ? e.message : e)})` };
    }
    if (ultima.ok || !esDeUnRato(ultima)) return ultima;
  }
  return ultima;
}

/**
 * El que pregunta por todas. Recuerda lo que contestó cada página, para no preguntar dos veces por la misma, y qué sitios ya no contestaron
 * después de insistir: a las demás páginas de ese sitio les pregunta una sola vez. Así un sitio colgado no se lleva media hora.
 */
export function preguntador(opciones = {}) {
  const dichas = new Map(), agotados = new Set();
  return async (url) => {
    if (dichas.has(url)) return dichas.get(url);
    const sitio = new URL(url).host;
    const r = await preguntar(url, agotados.has(sitio) ? { ...opciones, esperas: [] } : opciones);
    if (!r.ok && esDeUnRato(r)) agotados.add(sitio);
    dichas.set(url, r);
    return r;
  };
}

/**
 * Con la última respuesta en la mano: `{ falla }` si la cita está rota, o `{ aviso }` si no hay que frenar nada (con `sinComprobar` si
 * esta vez no se pudo saber si sigue viva). `copia` es la que haya en
 * un archivo de la web, y `seVe` si el juego de la tarjeta está en el selector.
 */
export function quePasa({ url, estado, motivo, copia = null, juego = "", seVe = true }) {
  if (copia) return { aviso: `${url} ${motivo}; hay copia en ${copia}` };
  if (NO_DEJA_PASAR.has(estado)) return { aviso: `${url} ${motivo}: el sitio contesta pero no deja pasar robots; se mira a mano` };
  if (VUELVEN_SOLOS.has(estado)) return { aviso: `${url} ${motivo} cada vez: el sitio está caído por ahora; se mira a mano`, sinComprobar: true };
  if (!seVe) return { aviso: `${url} ${motivo}, sin copia; es de ${juego}, fuera del selector` };
  return { falla: `${url} ${motivo}` };
}
