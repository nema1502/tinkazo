/**
 * El evento entero que cuenta como un solo sorteo oficial, visto desde el sitio: cuántos eventos le quedan a la persona y si lo que
 * está armando entra en el de hoy. La cuenta la lleva el servicio (`workers/patrocinio/src/eventos.ts`), y el sitio no repite su
 * regla: el servicio manda cuánto gasta cada cantidad de premios y acá se busca la fila.
 *
 * Un servicio de antes, o con la regla apagada, no manda nada de esto: entonces cada sello gasta lo suyo (uno hasta 50 premios, dos
 * de 51 a 300) y el sitio dice lo de siempre. No hay ninguna bandera del sitio que se pueda desfasar.
 *
 * Puro y sin importar nada: lo usan la tecla (`ingreso/momento.ts`), la compuerta de antes de la firma (`stellar/acceso-oficial.ts`)
 * y lo que se dice junto a la tecla. Para la página, la función es `eventoDeHoy` (`ui/evento-de-hoy.ts`).
 */

/** Lo que dijo el servicio del evento de hoy, con las horas ya puestas en el reloj de este aparato. */
export interface EventoDeHoy {
  /**
   * El servicio cuenta eventos. En falso, la regla se apagó y solo queda por terminar el evento que ya estaba abierto: lo que entra en
   * él sigue sin gastar, y todo lo demás se cuenta y se dice en sorteos, igual que en Precios.
   */
  prendida: boolean;
  /** La regla de un evento nuevo: cuántas horas dura, cuántas tandas entran y cuántos premios. */
  horas: number;
  tandas: number;
  premios: number;
  /** El evento abierto: hasta cuándo (ms de este aparato), cuántas tandas lleva y cuántas más entran. */
  abierto: { termina: number; lleva: number; quedan: number } | null;
  /** Cuánto gasta el sello que sigue según sus premios: vale la primera fila cuyo `hasta` alcanza. */
  usa: ReadonlyArray<{ hasta: number; usa: number }>;
  /** Cuántas tandas más pasan sin gastar si no quedan eventos que alcancen. */
  cortesia: number;
  /** Cuántos sellos más deja el tope de la persona, cuántos son y, sin ninguno, cuándo vuelve (ms de este aparato). */
  tope: { quedan: number; max: number; vuelve: number | null };
}

/** Hasta cuántos premios un evento cuenta uno. De ahí al tope, dos: lo mismo que cuenta el servicio. */
const PREMIOS_POR_EVENTO = 50;
/** Lo más que sortea un sello. */
const PREMIOS_MAXIMO = 300;
/**
 * Lo que le falta al evento para darlo por terminado antes de tiempo: entre que se arma el sorteo y el sello llega al servicio pasa un
 * rato. Así, en los últimos minutos se dice que abre otro, y nunca al revés.
 */
export const MARGEN_DEL_CIERRE_MS = 3 * 60_000;

/** Lo que va a hacer el sello que se está armando. */
export type QueHace =
  /** Entra en el evento de hoy: no gasta nada. */
  | "entra"
  /** Gasta `usa`: abre un evento (o, con la regla de antes, es su sorteo). */
  | "gasta"
  /** No quedan eventos que alcancen, y pasa igual sin gastar. */
  | "cortesia"
  /** No quedan eventos que alcancen. */
  | "no-alcanza"
  /** La persona llegó a su tope de sellos: vuelve en `EventoDeHoy.tope.vuelve`. */
  | "tope";

let porEvento = false;

/** Si la página cuenta eventos y no sorteos, porque así cuenta el servicio. Lo pone `hablarDeEventos` (`evento-textos.ts`). */
export const hablaDeEventos = (): boolean => porEvento;

/** Solo para `hablarDeEventos`, que además cambia las palabras del diccionario. */
export function ponerPorEvento(si: boolean): void {
  porEvento = si;
}

const esNumero = (x: unknown, max = 1_000_000): x is number => typeof x === "number" && Number.isInteger(x) && x >= 0 && x <= max;
const DOS_MESES_MS = 62 * 86_400_000;

/**
 * El `evento` de una respuesta del servicio, o null si no vino o no se entiende: entonces vale la regla de antes, que nunca promete
 * de más. `ahora` es la hora de este aparato al leerla: el servicio manda cuánto falta y no una hora, así un reloj corrido no cambia nada.
 */
export function leerEvento(x: unknown, ahora: number = Date.now()): EventoDeHoy | null {
  if (!x || typeof x !== "object") return null;
  const o = x as Record<string, unknown>;
  const a = o.abierto as Record<string, unknown> | null | undefined;
  const t = o.tope as Record<string, unknown> | null | undefined;
  if (!esNumero(o.horas, 48) || !esNumero(o.tandas, 1000) || !esNumero(o.premios) || !esNumero(o.cortesia, 1000) || !Array.isArray(o.usa) || !o.usa.length) return null;
  if (!t || typeof t !== "object" || !esNumero(t.quedan) || !esNumero(t.max) || !(t.faltaMs === null || esNumero(t.faltaMs, DOS_MESES_MS))) return null;
  if (a !== null && (!a || typeof a !== "object" || !esNumero(a.faltaMs, DOS_MESES_MS) || !esNumero(a.lleva, 1000) || !esNumero(a.quedan, 1000))) return null;
  const usa: Array<{ hasta: number; usa: number }> = [];
  for (const f of o.usa as Array<Record<string, unknown> | null>) {
    if (!f || !esNumero(f.hasta) || !esNumero(f.usa, 10) || f.hasta <= (usa[usa.length - 1]?.hasta ?? 0)) return null;
    usa.push({ hasta: f.hasta, usa: f.usa });
  }
  return {
    prendida: o.prendida !== false,
    horas: o.horas,
    tandas: o.tandas,
    premios: o.premios,
    abierto: a ? { termina: ahora + (a.faltaMs as number), lleva: a.lleva as number, quedan: a.quedan as number } : null,
    usa,
    cortesia: o.cortesia,
    tope: { quedan: t.quedan, max: t.max, vuelve: t.faltaMs === null ? null : ahora + t.faltaMs },
  };
}

/** Lo que gasta un sello con estos premios si no hay un evento abierto donde entre. Lo que no se pueda leer cuenta como lo más caro. */
export const loQueGastaSolo = (premios: number): number => (Number.isInteger(premios) && premios >= 1 && premios <= PREMIOS_POR_EVENTO ? 1 : 2);

/** Los números de la regla, como los manda el servicio en `/v1/alta/precios` (`evento`), o null si no vino o no se entiende. */
export function leerNumerosDelEvento(x: unknown): { horas: number; tandas: number; tandasSinLlave: number; premios: number } | null {
  const e = (x && typeof x === "object" ? x : {}) as Record<string, unknown>;
  const entre = (v: unknown, max: number): v is number => esNumero(v, max) && v >= 1;
  if (!entre(e.horas, 48) || !entre(e.tandas, 100) || !entre(e.tandasSinLlave, 100) || !entre(e.premios, PREMIOS_MAXIMO)) return null;
  return { horas: e.horas, tandas: e.tandas, tandasSinLlave: e.tandasSinLlave, premios: e.premios };
}

/** El evento abierto que todavía sirve, o null si no hay, si ya terminó o si le falta menos que `margen` para terminar. */
export const abiertoAhora = (e: EventoDeHoy | null, ahora: number = Date.now(), margen: number = MARGEN_DEL_CIERRE_MS): EventoDeHoy["abierto"] =>
  e?.abierto && ahora < e.abierto.termina - margen ? e.abierto : null;

/**
 * Qué hace el sello que se está armando, con `premios` ganadores (los suplentes cuentan) y `quedan` eventos: si entra en el de hoy,
 * cuánto gasta si no, y si alcanza. Sin `evento`, la regla de antes. `margen` es para lo que se dice antes del toque: la compuerta del
 * toque (`stellar/acceso-oficial.ts`) pasa 0, así no frena un sello que el servicio todavía deja pasar.
 */
export function loDeEstaTanda(evento: EventoDeHoy | null, quedan: number, premios: number, ahora: number = Date.now(), margen: number = MARGEN_DEL_CIERRE_MS): { que: QueHace; usa: number } {
  const abierto = abiertoAhora(evento, ahora, margen);
  const usa = (abierto && evento?.usa.find((f) => premios <= f.hasta)?.usa) ?? loQueGastaSolo(premios);
  if (evento && evento.tope.quedan <= 0 && (evento.tope.vuelve === null || ahora < evento.tope.vuelve)) return { que: "tope", usa };
  if (usa === 0) return { que: "entra", usa };
  if (usa <= quedan) return { que: "gasta", usa };
  return abierto && evento && evento.cortesia > 0 ? { que: "cortesia", usa: 0 } : { que: "no-alcanza", usa };
}

/** Si ese sello puede salir. */
export const puedeSellar = (que: QueHace): boolean => que !== "no-alcanza" && que !== "tope";

/**
 * Cambió lo que puede hacer el sorteo sin que nadie tocara la tecla: llegó esa hora (`proximoCambio`), o cambió cuántos ganan. La tecla se
 * vuelve a escribir. Lo manda solo `ui/cupo-patrocinio.ts`.
 */
export const AVISO_CAMBIO_SOLO = "tinkazo:evento-cambio";

/**
 * Cuándo cambia solo, sin que nadie toque nada, lo que se dice de este sorteo: al cerrarse el evento de hoy o al volver el tope. null si
 * no hay nada que esperar. La página se vuelve a pintar ahí, así la tecla nunca dice una cosa y su toque hace otra.
 */
export function proximoCambio(l: { que: QueHace; abierto: EventoDeHoy["abierto"]; tope: EventoDeHoy["tope"] | null } | null, ahora: number = Date.now()): number | null {
  const momentos = [l?.abierto ? l.abierto.termina - MARGEN_DEL_CIERRE_MS : 0, l?.que === "tope" ? (l.tope?.vuelve ?? 0) : 0].filter((ms) => ms > ahora);
  return momentos.length ? Math.min(...momentos) : null;
}

/**
 * Cómo queda lo leído después de un sello de `premios` ganadores que acaba de salir, hasta la lectura siguiente: entró una tanda más, y
 * si abrió un evento, ese queda abierto con lo que le sobra.
 */
export function despuesDeSellar(evento: EventoDeHoy, premios: number, ahora: number = Date.now()): EventoDeHoy {
  const abierto = abiertoAhora(evento, ahora);
  const primera = evento.usa[0];
  const entro = abierto !== null && primera !== undefined && primera.usa === 0 && premios <= primera.hasta;
  const tope = { ...evento.tope, quedan: Math.max(0, evento.tope.quedan - 1) };
  // Con la regla apagada, el que no entra en el de hoy va suelto: no abre ninguno.
  if (!entro && !evento.prendida) return { ...evento, tope };
  const libres = (entro ? primera.hasta : loQueGastaSolo(premios) === 1 ? PREMIOS_POR_EVENTO : PREMIOS_MAXIMO) - premios;
  const siguen = Math.max(0, (entro ? abierto.quedan : evento.tandas) - 1);
  const filas = [...(siguen > 0 && libres > 0 ? [{ hasta: libres, usa: 0 }] : []), { hasta: PREMIOS_POR_EVENTO, usa: 1 }, { hasta: PREMIOS_MAXIMO, usa: 2 }];
  return {
    ...evento,
    abierto: { termina: entro ? abierto.termina : ahora + evento.horas * 3_600_000, lleva: entro ? abierto.lleva + 1 : 1, quedan: siguen },
    usa: filas.filter((f, i) => i === 0 || f.hasta > (filas[0]?.hasta ?? 0)),
    tope,
  };
}
