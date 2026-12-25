/**
 * El evento de empresa que alguien ya pagó, visto desde el sitio: cuántas veces más se puede cerrar su lista, qué le falta al servicio
 * para esa noche, y hasta dónde se cierra con la red cara. Lo dice el portero en `/cupo` (`EventoDeHoy.empresa`), y solo si aparta lo de
 * quien pagó: si no lo dice, nada de esto existe.
 *
 * Archivo aparte, que baja solo cuando hace falta: con una noche cara (`ui/red.ts` y `ui/anchor.ts`) y con el panel de una campaña.
 */
import { type Diagnostico, nivelDelCosto, nivelYCaso, rojoDelPatrocinio } from "./chequeo-red";
import { type EstadoDelPatrocinio, estadoDelPatrocinio, ultimoEstado } from "./patrocinador";

export interface EventoDeEmpresa {
  /** Cuántas veces más se puede cerrar la lista. */
  cierres: number;
  /** Qué falta de nuestro lado, si falta algo. */
  falta?: "creditos" | "red";
}

/** El evento pagado de esta cuenta, en curso o sin usar, o null si no tiene, si no paga el portero o si no se entiende lo que dijo. */
export function eventoDeEmpresa(e: EstadoDelPatrocinio | null): EventoDeEmpresa | null {
  const x = e?.rige === "portero" ? (e.oficial?.evento?.empresa as { cierres?: unknown; falta?: unknown } | null | undefined) : null;
  if (!x || typeof x !== "object" || typeof x.cierres !== "number" || !Number.isInteger(x.cierres) || x.cierres < 0) return null;
  return { cierres: x.cierres, ...(x.falta === "creditos" || x.falta === "red" ? { falta: x.falta } : {}) };
}

/**
 * Si esta cuenta cierra su lista también con la red cara: tiene un evento pagado y hoy entra otro sello suyo (`lugar`). `falta: "red"` no la
 * frena: es el aviso, con tiempo, de que con la red en lo más caro no entraría.
 */
export function cierraConLaRedCara(e: EstadoDelPatrocinio | null): boolean {
  return eventoDeEmpresa(e) !== null && e?.rige === "portero" && e.oficial?.evento?.lugar === true;
}

/** Si el rojo es solo por el costo, y con un evento de empresa pagado no lo sería: recién ahí hace falta saber si lo es. */
export const loSalvaUnEventoPagado = (d: Diagnostico): boolean =>
  d.nivel === "rojo" && d.caso === "costo-alto" && !d.restaurar && d.pagador === "patrocinado" && d.costoXlm !== null && nivelDelCosto(d.costoXlm, "patrocinado", d.red, true, true) !== "rojo";

/** El diagnóstico de un sello de un evento de empresa pagado, con el portero: el costo alto avisa y no frena. Sin eso, el mismo. */
export function conElEventoPagado(d: Diagnostico, pagado: boolean): Diagnostico {
  if (!pagado || !loSalvaUnEventoPagado(d) || d.costoXlm === null) return d;
  const delCosto = nivelDelCosto(d.costoXlm, "patrocinado", d.red, true, true);
  const casos = d.casos.map((c) => (c.caso === "costo-alto" ? { ...c, nivel: delCosto } : c));
  return { ...d, ...nivelYCaso(casos), casos, rojoXlm: rojoDelPatrocinio(d.red, true, true) };
}

/** Cuánto se espera, como mucho, para saber de una cuenta de la que todavía no se sabe nada. */
export const ESPERA_SI_PAGO_MS = 2_000;

/**
 * El diagnóstico de una noche cara, después de saber si esa cuenta tiene un evento de empresa pagado. Mira solo si eso cambiaría algo, y con
 * lo último que se supo, sin esperar: la caja de la red cara no se demora por una pregunta. Si no se sabe nada se pregunta con un tope
 * corto, y pasado el tope vale lo medido. `alSaberse` va solo con la página quieta: se pone al día de fondo, y avisa si después de
 * contestar resulta que lo pagó, así la caja se corrige sola.
 */
export async function siLoPago(d: Diagnostico, cuenta: string, alSaberse?: () => void): Promise<Diagnostico> {
  if (!loSalvaUnEventoPagado(d)) return d;
  const sabido = ultimoEstado(cuenta);
  if (sabido) {
    const pagado = cierraConLaRedCara(sabido);
    if (alSaberse) void estadoDelPatrocinio(cuenta).then((e) => !pagado && cierraConLaRedCara(e) && alSaberse(), () => undefined);
    return conElEventoPagado(d, pagado);
  }
  let reloj: ReturnType<typeof setTimeout> | undefined;
  const tope = new Promise<null>((listo) => (reloj = setTimeout(() => listo(null), ESPERA_SI_PAGO_MS)));
  const pregunta = estadoDelPatrocinio(cuenta).catch(() => null);
  const estado = await Promise.race([pregunta, tope]);
  clearTimeout(reloj);
  if (!estado && alSaberse) void pregunta.then((e) => cierraConLaRedCara(e) && alSaberse());
  return conElEventoPagado(d, cierraConLaRedCara(estado));
}

/**
 * Si el sello que se está por firmar es de un evento de empresa pagado y lo paga el portero. `rigeElPortero` es la pregunta de siempre de
 * `ui/anchor.ts` (`pagaElPortero`): con lo que se sabe de la cuenta, dice si el portero paga este sello. Es después del toque: vale lo
 * último que se supo antes, sin esperar otra respuesta, y se pregunta solo si no se sabe nada.
 */
export async function pagaUnEventoDeEmpresa(rigeElPortero: (saber: (cuenta: string) => Promise<EstadoDelPatrocinio>) => Promise<boolean>): Promise<boolean> {
  let pagado = false;
  const rige = await rigeElPortero(async (cuenta) => {
    const estado = ultimoEstado(cuenta) ?? (await estadoDelPatrocinio(cuenta));
    pagado = cierraConLaRedCara(estado);
    return estado;
  });
  return rige && pagado;
}
