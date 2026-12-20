import { QUICKNET } from "../protocol/quicknet";
import { RELAY_QUE_RETIENE, desfaseDeLaRonda, relojComprobado } from "../reloj-de-la-ronda";
import { desfaseDe, rondaDe } from "../ui/espectador-reloj";

/**
 * La hora de la red, para elegir la ronda con ella y no con un reloj mal puesto.
 *
 * El contrato compara la hora de la ronda con la hora de cierre del ledger. Con el reloj del aparato atrasado unos
 * minutos, la ronda elegida ya había pasado para la red: los tres intentos del sello fallaban igual y la persona leía que
 * el sello había tardado. El chequeo de antes de sellar (`chequeo-red.ts`) ya lee la hora del último ledger: acá se
 * guarda su diferencia con el reloj del aparato.
 *
 * - **Solo se corrige un reloj corrido de verdad** (`CORRIDO_DESDE_S`). Con la hora bien, o corrida unos segundos, todo
 *   sigue con el reloj del aparato: el mismo margen y la misma espera de siempre.
 * - **Atrasado se sabe con el ledger solo**: un ledger que cerró en el futuro del aparato quiere decir que el aparato
 *   atrasa. **Adelantado, no**: un ledger viejo también puede ser un servicio que se quedó atrás, y corregir un reloj sano
 *   le quitaría margen al sello. Ahí se le pregunta la hora al número público más nuevo (`espectador-reloj.ts`), y sin su
 *   respuesta no se corrige. Ese pedido sale únicamente con un reloj que parece corrido.
 * - **La cuenta regresiva mide mejor** (`reloj-de-la-ronda.ts`, unas centésimas): cuando termina, queda esa medida.
 * - **Si el reloj salta después de medir** (se corrigió solo, o la compu durmió), la medida no vale más y se vuelve a la
 *   hora del aparato hasta medir de nuevo.
 *
 * No decide nada del sorteo: el contrato sigue exigiendo lo mismo entre el sello y la ronda.
 */

/** Desde cuántos segundos de diferencia se corrige el reloj del aparato. */
export const CORRIDO_DESDE_S = 15;
/** Lo que suele hacer que cerró el último ledger cuando llega su respuesta: cierra uno cada cinco o seis segundos. */
const EDAD_DEL_LEDGER_S = 3;
/** Cuánto pueden diferir el reloj de pared y el monótono desde que se midió: más que esto, el reloj saltó. */
const SALTO_S = 5;
/** Lo que se espera la hora del número público, con un reloj que parece corrido. */
const PLAZO_DEL_NUMERO_MS = 4_000;
/** Lo mismo cuando no hay ledger que leer (`conocerLaHora`): la espera del sorteo ya está corriendo. */
const PLAZO_SIN_LEDGER_MS = 2_500;

/** De dónde sale cada hora. Entra por acá en las pruebas. */
export interface RelojesDelAparato {
  /** El reloj de pared del aparato, en segundos. */
  pared?: () => number;
  /** El reloj monótono, en milisegundos. */
  monotono?: () => number;
  /** Cuántos segundos hay que sumarle al reloj del aparato según el número público más nuevo. Cero si está bien o no contestó. */
  numero?: () => Promise<number>;
}

interface Medida {
  /** Lo que hay que sumarle al reloj del aparato (segundos) para tener la hora de la red. */
  desfase: number;
  pared: number;
  monotono: number;
  /** El ledger no coincide con el reloj del aparato y nadie dijo cuál de los dos está bien: se sigue sin corregir. */
  dudosa?: boolean;
}

let medida: Medida | null = null;
/**
 * El número público dijo que el reloj del aparato está bien (`conocerLaHora`): no se le vuelve a preguntar en cada toque mientras
 * el reloj no salte. No cuenta como hora medida (`seSabeLaHora` sigue en falso): solo evita la espera de la pregunta (#576).
 */
let sanoPorElNumero: { pared: number; monotono: number } | null = null;

const paredDeVerdad = (): number => Date.now() / 1000;
const monotonoDeVerdad = (): number => (typeof performance !== "undefined" && typeof performance.now === "function" ? performance.now() : Date.now());

/** Le pregunta el número más nuevo a un servicio, y dice cuánto hay que sumarle al reloj del aparato. Lanza si no contesta bien. */
async function preguntarElNumero(servicio: string, fetchFn: typeof fetch): Promise<number> {
  const antes = paredDeVerdad();
  const res = await fetchFn(`${servicio}/${QUICKNET.chainHash}/public/latest`, { cache: "no-store" });
  const ronda = res.ok ? rondaDe(await res.json()) : null;
  if (ronda === null) throw new Error("sin el número más nuevo");
  return desfaseDe(ronda, antes, paredDeVerdad());
}

/**
 * La hora del número público más nuevo, de los dos servicios a la vez: vale el primero que contesta. De a uno, como la
 * vista de espectador (`desfaseDelReloj`), uno lento se comía el plazo entero.
 */
export const desfaseDelNumero = (fetchFn: typeof fetch = fetch): Promise<number> =>
  Promise.any([RELAY_QUE_RETIENE, QUICKNET.relays[0]].map((s) => preguntarElNumero(s, fetchFn)));

/** En las pruebas nadie sale a la red sin pedirlo. */
const numeroDeVerdad = (): Promise<number> => (import.meta.env?.MODE === "test" ? Promise.resolve(0) : desfaseDelNumero());

function conPlazo(p: Promise<number>, ms: number): Promise<number> {
  return new Promise((listo) => {
    const reloj = setTimeout(() => listo(0), ms);
    const terminar = (d: number): void => {
      clearTimeout(reloj);
      listo(Number.isFinite(d) ? d : 0);
    };
    p.then(terminar, () => terminar(0));
  });
}

const corrido = (d: number): boolean => Math.abs(d) > CORRIDO_DESDE_S;

/**
 * Anota la hora de cierre del último ledger (segundos), recién llegada. Termina enseguida, salvo con un reloj que parece
 * corrido: ahí espera la segunda opinión. Con algo que no es una hora, no anota nada.
 */
export async function anotarLaHora(cierre: number, r: RelojesDelAparato = {}): Promise<void> {
  if (!Number.isFinite(cierre) || cierre <= 0) return;
  const pared = r.pared ?? paredDeVerdad;
  const monotono = r.monotono ?? monotonoDeVerdad;
  const m = { pared: pared(), monotono: monotono() };
  const porElLedger = cierre + EDAD_DEL_LEDGER_S - m.pared;
  if (!corrido(porElLedger)) {
    medida = { ...m, desfase: 0 };
    return;
  }
  const porElNumero = await conPlazo((r.numero ?? numeroDeVerdad)(), PLAZO_DEL_NUMERO_MS);
  // Atrasado: la hora de verdad es por lo menos la del ledger. Adelantado: solo lo que confirma el número.
  const desfase = porElLedger > 0 ? Math.max(porElLedger, porElNumero) : porElNumero;
  medida = corrido(desfase) ? { ...m, desfase } : { ...m, desfase: 0, dudosa: true };
}

/** La cuenta regresiva terminó de medir el reloj (`medirElReloj`): es la medida más fina, y reemplaza a la del ledger. */
export function anotarLaHoraDeLaRonda(r: RelojesDelAparato = {}): void {
  if (!relojComprobado()) return;
  const d = desfaseDeLaRonda();
  medida = { desfase: corrido(d) ? d : 0, pared: (r.pared ?? paredDeVerdad)(), monotono: (r.monotono ?? monotonoDeVerdad)() };
}

/**
 * Para los sorteos que no pasan por la red (el ejemplo, el ensayo, sin cuenta): si todavía no se sabe la hora, se le
 * pregunta al número público más nuevo. Quien llama toma la hora del aparato antes, así que un reloj sano no espera de más.
 */
export async function conocerLaHora(r: RelojesDelAparato = {}): Promise<void> {
  if (laHoraEstaAlDia(r)) return;
  // Un cero por no contestar a tiempo no es lo mismo que un cero del número: solo el segundo deja de preguntar.
  let contesto = false;
  const pregunta = (r.numero ?? numeroDeVerdad)().then((d) => {
    contesto = Number.isFinite(d);
    return d;
  });
  const desfase = await conPlazo(pregunta, PLAZO_SIN_LEDGER_MS);
  const ahora = { pared: (r.pared ?? paredDeVerdad)(), monotono: (r.monotono ?? monotonoDeVerdad)() };
  if (corrido(desfase)) medida = { desfase, ...ahora };
  else if (contesto) sanoPorElNumero = ahora;
}

/**
 * Si no hace falta volver a preguntar la hora: se midió, o el número dijo que el reloj está bien, y el reloj no saltó después. Una
 * pregunta que no contestó a tiempo no la deja al día (#576).
 */
export function laHoraEstaAlDia(r: RelojesDelAparato = {}): boolean {
  return desfaseConocido(r) !== null || (sanoPorElNumero !== null && !saltoDesde(sanoPorElNumero, r));
}

/** Si el reloj de pared se movió distinto del monótono desde esa marca: el reloj saltó. */
function saltoDesde(m: { pared: number; monotono: number }, r: RelojesDelAparato = {}): boolean {
  const pasoEnPared = (r.pared ?? paredDeVerdad)() - m.pared;
  const pasoDeVerdad = ((r.monotono ?? monotonoDeVerdad)() - m.monotono) / 1000;
  return Math.abs(pasoEnPared - pasoDeVerdad) > SALTO_S;
}

/** La diferencia medida con la red (cero si el reloj está bien), o `null` si no se midió o el reloj saltó después. */
export function desfaseConocido(r: RelojesDelAparato = {}): number | null {
  if (!medida) return null;
  return saltoDesde(medida, r) ? null : medida.desfase;
}

/** El reloj del aparato saltó desde que se midió: hay que medir de nuevo antes de elegir una ronda. */
export const elRelojSalto = (): boolean => medida !== null && desfaseConocido() === null;

/** Si se sabe qué hora es en la red. Si no, una ronda que quedó cerca puede ser culpa del reloj, y hay que decirlo. */
export const seSabeLaHora = (): boolean => desfaseConocido() !== null;

/** Lo que hay que sumarle al reloj del aparato, en segundos. Cero con un reloj sano, o si no se sabe. */
export const correccionDelReloj = (): number => desfaseConocido() ?? 0;

/** La hora de la red en segundos, con decimales. Con un reloj sano, es la del aparato. */
export const ahoraEnLaRed = (): number => paredDeVerdad() + correccionDelReloj();

/** Para las pruebas: la hora sin medir. */
export function olvidarLaHora(): void {
  medida = null;
  sanoPorElNumero = null;
}

/** El contrato rechazó la ronda del sello de muestra por su hora: muy cercana (#5) o a más de treinta días (#6). */
const RONDA_FUERA_DE_HORA = /Error\(Contract,\s*#[56]\)/;

/**
 * Simula el sello de muestra del chequeo (`chequeo-red-sdk.ts`) sin que un reloj mal puesto pase por una red que no deja
 * sellar. La muestra lleva una ronda a cinco minutos del reloj del aparato, así que con uno corrido el contrato la rechaza.
 * Entonces se espera la hora que ya se estaba leyendo (`horaLeida`) y se arma otra con la hora de la red. Si la hora no se
 * pudo saber, la muestra no dice nada de la red: se sigue, y el sello de verdad cuenta lo suyo.
 */
export async function simularConLaHora<M extends { error?: string }>(
  muestra: string,
  p: { armar: (ahoraS: number) => Promise<string>; simular: (muestra: string) => Promise<M>; horaLeida: Promise<unknown> },
): Promise<M> {
  const primera = await p.simular(muestra);
  if (!primera.error || !RONDA_FUERA_DE_HORA.test(primera.error)) return primera;
  await p.horaLeida;
  if (correccionDelReloj() === 0) await conocerLaHora();
  const segunda = correccionDelReloj() === 0 ? primera : await p.simular(await p.armar(Math.floor(ahoraEnLaRed())));
  if (!segunda.error || !RONDA_FUERA_DE_HORA.test(segunda.error)) return segunda;
  // Con la hora sabida y la ronda igual rechazada, el problema no es el reloj: es la red, y se dice.
  if (seSabeLaHora() && !medida?.dudosa) return segunda;
  const { error: _, ...sinElError } = segunda;
  return sinElError as M;
}
