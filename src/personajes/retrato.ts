/**
 * El retrato de cada persona: su muñeco de los juegos (`src/games/tres/gente/`), hecho una imagen para donde no hay un juego en 3D. La
 * lista, el público, el micro, los rótulos, la foto y el video usan el mismo.
 *
 *   retratoListo(clave)                          el retrato, si ya está hecho
 *   const [suyo] = await pedirRetratos([clave])  lo hace, y si acá no se puede da `null`
 *
 * **Nadie espera.** Quien dibuja pone primero la figura en color, o a nadie, y cuando el retrato llega lo muestra. Donde no hay 3D
 * `pedirRetratos` termina sin nada. Si dibujarlos va lento se dejan los de la lista, y los que se piden ya se hacen igual: son pocos.
 *
 * Se hacen de a pocos, con la página quieta y nunca durante un sorteo (`cuandoSePuede`), en un solo contexto de WebGL que se suelta
 * al terminar. Se piden los de toda la lista, en su orden, así que no dicen nada de quién gana. El dorado se pide aparte, con el
 * resultado a la vista.
 *
 * Es el único archivo de esta carpeta que usa el reloj y que baja algo: el 3D, aparte y recién con el primer pedido.
 */
import { cargaOpcional } from "../carga-opcional";
import { crearPaciencia } from "../con-paciencia";
import type { Pose } from "../games/tres/gente/gente";
import type { Estudio } from "../games/tres/gente/estudio";
import type { Clave } from "./clave";
import { crearMemoria } from "./memoria";

/** La cabeza y los hombros, o de pies a cabeza. */
export type Vista = "cara" | "entero";

export interface OpcionesDeRetrato {
  readonly vista?: Vista;
  readonly pose?: Pose;
  /** La hora de la pose, en segundos: la misma da siempre el mismo dibujo. */
  readonly hora?: number;
  /** En dorado. Solo de quien ganó, y con el resultado a la vista. */
  readonly oro?: boolean;
  /** El lado del cuadrado, en píxeles. */
  readonly lado?: number;
  /**
   * Sin esperar turno ni a que la página esté quieta: lo pide lo que ya está a la vista, el final y la foto, con el juego terminado. Si
   * otro sorteo ya corre, no se dibuja: contesta `null`.
   */
  readonly ya?: boolean;
  /**
   * Con el prendedor de su cuenta en el pecho. Es solo para mostrarle su personaje a esa persona, nunca en un juego: no es parte de ella, y
   * se guarda aparte del de siempre. `alReves`, si la imagen se va a mostrar dada vuelta. Si no se puede dibujar, contesta `null`.
   */
  readonly prendedor?: boolean | "alReves";
}

/** El lado con que se guardan los de la lista: nítido en un renglón, en el micro y en el rótulo de un juego. */
export const LADO = 128;
/** Lo guardado, en bytes: unos doscientos cincuenta de la lista. Más no entra en un celular barato, y nadie ve tantos a la vez. */
export const RETRATOS = /* @__PURE__ */ crearMemoria<HTMLCanvasElement | null>(16 * 1024 * 1024);
/** Hasta cuántas personas se preparan antes de un sorteo: las que entran en lo guardado, con lugar para alguna más. */
export const TODOS = 250;
/** Con más gente que esa van todos en chico, con una memoria aparte: en un juego con cientos cada cara mide menos que eso, y los de la lista no los sacan. */
export const LADO_CHICO = 64;
const CHICOS = /* @__PURE__ */ crearMemoria<HTMLCanvasElement | null>(8 * 1024 * 1024);
/** Los mismos, nítidos y comprimidos: abiertos no entran cientos, y a quien gana se lo ve en grande (`abrirNitidos`). */
const NITIDOS = /* @__PURE__ */ crearMemoria<Blob | null>(12 * 1024 * 1024);
/** Los que se abrieron para este show. */
let abiertos = new Map<Clave, HTMLCanvasElement>();
/** Hasta cuántos entran en chico. Con una lista más larga que esto, los nombres del juego van con la figura de todos. */
export const MUCHOS = 500;

/** Con cuántos se empieza, hasta cuántos van juntos, y entre qué tiempos se queda cada pasada, en ms: si va rápido se hacen más. */
const DE_A = 4, JUNTOS = 8, RAPIDA = 24, LARGA = 60;
/** Si dos veces moldear a alguien tarda más que lo primero, los que siguen van con menos detalle. Y si en la prueba cada uno lleva más que lo segundo, los de la lista no van. Un aparato flojo tiene el doble: va con menos detalle desde el principio, y de a uno y con la página quieta no traba a quien escribe. */
const JUSTO_AL_MOLDEAR = 110, LENTO_POR_CABEZA = 160;
/** Si dejaron de ir porque la placa falló o el 3D no bajó, cuándo se vuelve a probar, en ms: casi siempre es de un momento, así que las primeras veces es pronto. */
const OTRA_VEZ_MS = [4_000, 12_000, 60_000] as const;
/** Hasta cuánto se puede seguir sin soltar la página, en ms. */
const CORTO = 6;
/** Cuánto se guarda el contexto sin nada que hacer. */
const SOLTAR_MS = 4000;
/** Cada cuánto se vuelve a mirar si ya se puede. */
const ESPERAR_MS = 700;

interface Turno {
  readonly llave: string;
  readonly clave: Clave;
  readonly op: Required<OpcionesDeRetrato>;
  /** Quienes esperan este retrato. */
  readonly avisar: ((r: HTMLCanvasElement | null) => void)[];
}

const cola = new Map<string, Turno>();
let estudio: Estudio | null = null, noVan = false, de = DE_A, justos = 0, pasadas = 0, fallas = 0, dejadas = 0, aperturas = 0, lentas = 0;
/** Los de la primera pasada, hasta saber si el aparato llega: nadie ve media lista con retrato y media sin él. */
let retenidos: ((van: boolean) => void)[] = [];
/** Hay una pasada pedida o en curso. */
let andando = false;
let reloj: ReturnType<typeof setTimeout> | undefined;
/** El 3D no bajó, y se espera para pedirlo de nuevo. */
let sinBajar = false;
const paciencia = /* @__PURE__ */ crearPaciencia();
/** Ya se sabe que el aparato llega. */
let medido = false;
let sePuede = (): boolean => true, vanAca = (): boolean => true, seJuega = (): boolean => false, enLoJusto = (): boolean => false, alIrse = (): void => undefined;

const completas = (o: OpcionesDeRetrato): Required<OpcionesDeRetrato> => {
  const c = { vista: "cara", pose: "quieto", hora: 0.4, oro: false, lado: LADO, ya: false, prendedor: false, ...o } as const;
  // En dorado y en los chicos no va: el dorado es de quien ganó, y los chicos son los de los juegos.
  return c.prendedor && (c.oro || c.lado === LADO_CHICO) ? { ...c, prendedor: false } : c;
};
const llaveDe = (clave: Clave, o: Required<OpcionesDeRetrato>): string => [o.vista, o.pose, o.hora, +o.oro, o.lado, o.prendedor, clave].join("|");

const guardado = (clave: Clave, o: Required<OpcionesDeRetrato>): HTMLCanvasElement | null => (o.lado === LADO_CHICO ? CHICOS : RETRATOS).pedir(llaveDe(clave, o), () => null, () => Infinity);

/**
 * El retrato de alguien, si ya está hecho: sin decir el lado, el de la lista o, si no está, el chico. Es de todos: se copia en otro
 * lienzo, no se cuelga de la página ni se pinta encima.
 */
export const retratoListo = (clave: Clave | null, op: OpcionesDeRetrato = {}): HTMLCanvasElement | null =>
  clave === null ? null : guardado(clave, completas(op)) ?? (op.lado === undefined && !op.prendedor ? guardado(clave, completas({ ...op, lado: LADO_CHICO })) : null);

/**
 * Abre en nítido los retratos de quienes ganan, que se van a ver en grande, si la lista era tan larga que iban en chico. No dibuja
 * ninguno ni usa la placa: ya se habían dibujado con los de todos. Los da `retratoNitido` y nadie más: en el juego quien gana va igual
 * que todos, porque una cara más nítida que las otras lo adelantaría.
 */
export async function abrirNitidos(claves: readonly (Clave | null)[]): Promise<void> {
  const o = completas({}), van = (abiertos = new Map());
  await Promise.all(claves.map(async (clave) => {
    const b = clave === null || guardado(clave, o) ? null : NITIDOS.pedir(clave, () => null, () => Infinity);
    if (!clave || !b) return;
    const img = await createImageBitmap(b), c = document.createElement("canvas");
    c.width = c.height = LADO;
    c.getContext("2d")?.drawImage(img, 0, 0);
    img.close();
    van.set(clave, c);
  })).catch(() => undefined);
}

/** El retrato de quien ganó, para verlo en grande con el resultado a la vista: el que se abrió, o el de siempre. */
export const retratoNitido = (clave: Clave | null): HTMLCanvasElement | null => (clave !== null && abiertos.get(clave)) || retratoListo(clave);

/** El chico de un retrato nítido. El nítido queda comprimido. */
function achicar(r: HTMLCanvasElement, clave: Clave): HTMLCanvasElement {
  const c = document.createElement("canvas"), p = c.getContext("2d");
  c.width = c.height = LADO_CHICO;
  if (p) p.imageSmoothingQuality = "high";
  p?.drawImage(r, 0, 0, LADO_CHICO, LADO_CHICO);
  r.toBlob((b) => {
    if (b) NITIDOS.pedir(clave, () => b, () => b.size);
    // Son cientos: su memoria se devuelve ya.
    r.width = r.height = 0;
  }, "image/webp", 0.9);
  return c;
}

/** Una copia para colgar de la página en el lugar de la figura, si el retrato ya está hecho. */
export function copiaDelRetrato(clave: Clave | null, r = retratoListo(clave)): HTMLCanvasElement | null {
  const c = r && document.createElement("canvas");
  if (!c) return null;
  c.className = "fig";
  c.width = c.height = r.width;
  c.getContext("2d")?.drawImage(r, 0, 0);
  return c;
}

/** El de la lista. Si el aparato resultó lento no lo tiene nadie: los que se hicieron para el final son de esa pantalla. */
export const retratoDeLaLista = (clave: Clave | null): HTMLCanvasElement | null => (lentas > 1 ? null : retratoListo(clave));

/** ¿Van en este aparato los de la lista? */
export const hayRetratos = (): boolean => !noVan && vanAca();

/** El aparato resultó lento y se dejaron del todo. Si no, lo que ahora no va puede llegar después. */
export const seDejaron = (): boolean => lentas > 1;

/**
 * Cuándo se puede dibujar: nunca desde el toque de Sortear hasta que se cierra el resultado, porque ahí los cuadros son del juego. Y
 * `van`, si este aparato puede. `corre`, si hay un sorteo entre el toque y el golpe: ahí no se dibuja ni lo que alguien espera. `justo`,
 * si el aparato es de los más flojos. Lo dice la página una vez (`src/ui/mundo/retratos.ts`).
 */
export function cuandoSePuede(cuando: () => boolean, van: () => boolean, corre: () => boolean = () => false, justo: () => boolean = () => false): void {
  enLoJusto = justo;
  sePuede = cuando;
  vanAca = van;
  seJuega = corre;
}

/** Qué hacer si el aparato va lento y se dejan: quien ya mostraba alguno vuelve a su figura. */
export const alDejarlos = (f: () => void): void => void (alIrse = f);

/** Pide los retratos de varios y los da en su orden, con `null` para quien no tiene. Donde no van, contesta enseguida. */
export function pedirRetratos(claves: readonly (Clave | null)[], op: OpcionesDeRetrato = {}): Promise<(HTMLCanvasElement | null)[]> {
  const o = completas(op), van = o.ya ? vanAca() && !seJuega() && !sinBajar : hayRetratos(), antes = [...cola];
  // Lo que alguien está esperando va adelante de lo que se prepara, y en el orden en que se pidió: quien ganó, antes que los demás.
  if (o.ya && van) for (const [k, t] of antes) if (!t.op.ya) cola.delete(k);
  const suyos = claves.map((clave) => {
    const hecho = clave === null ? null : guardado(clave, o);
    if (hecho || clave === null || !van) return hecho;
    const llave = llaveDe(clave, o), habia = cola.get(llave) ?? antes.find(([k]) => k === llave)?.[1];
    const turno = { llave, clave, op: o, avisar: habia?.avisar ?? [] };
    cola.set(llave, turno);
    return new Promise<HTMLCanvasElement | null>((listo) => turno.avisar.push(listo));
  });
  for (const [k, t] of antes) if (!cola.has(k)) cola.set(k, t);
  if (cola.size) seguir();
  return Promise.all(suyos);
}

/**
 * Prepara los de una lista, en su orden, para cuando hagan falta. Nadie los espera: van detrás de los que se ven, y otra lista los
 * reemplaza. Devuelve con qué saber si ya están todos, o si no van a estar.
 */
export function prepararRetratosDe(claves: readonly (Clave | null)[]): () => boolean {
  for (const [k, t] of [...cola]) if (!t.avisar.length) cola.delete(k);
  if (!hayRetratos()) return () => true;
  const chicos = claves.length > TODOS && claves.length <= MUCHOS, van = chicos ? claves : claves.slice(0, TODOS), op = completas(chicos ? { lado: LADO_CHICO } : {});
  for (const clave of van) {
    if (clave === null || guardado(clave, op)) continue;
    const llave = llaveDe(clave, op);
    if (!cola.has(llave)) cola.set(llave, { llave, clave, op, avisar: [] });
  }
  seguir();
  return () => !hayRetratos() || sinBajar || van.length < claves.length || van.every((k) => k === null || retratoListo(k) !== null);
}

/** Devuelve el contexto. Lo ya hecho queda, y lo que falta se hace después. */
export function soltarElEstudio(): void {
  estudio?.soltar();
  estudio = null;
}

const primero = (): Turno | undefined => cola.values().next().value;

/** Empezó otro sorteo: lo que se pidió ya (la foto del de antes) no le saca cuadros. Quien lo espera sigue con la figura. */
function soltarLoPedido(): void {
  if (seJuega()) contestarLoPedido();
}

/** Lo que alguien está esperando a la vista no espera más: va con la figura. */
function contestarLoPedido(): void {
  for (const [llave, t] of [...cola]) {
    if (!t.op.ya) continue;
    cola.delete(llave);
    for (const f of t.avisar) f(null);
  }
}

function seguir(): void {
  if (andando || sinBajar) return;
  clearTimeout(reloj);
  soltarLoPedido();
  const t = primero();
  if (!t) {
    entregar();
    if (estudio) reloj = setTimeout(soltarElEstudio, SOLTAR_MS);
  } else if (!t.op.ya && !sePuede()) {
    // Se está sorteando: el contexto se devuelve, y se vuelve a mirar cada tanto.
    soltarElEstudio();
    reloj = setTimeout(seguir, ESPERAR_MS);
  } else {
    andando = true;
    void quieta(t.op.ya).then(pasada).catch(dejar).finally(() => {
      andando = false;
      seguir();
    });
  }
}

/** Suelta la página, y vuelve cuando está quieta: `sin` es la espera donde el navegador no lo dice. Para lo que alguien está esperando, enseguida. */
const quieta = (ya: boolean, sin = 30): Promise<void> => new Promise((listo) => {
  if (ya || typeof requestIdleCallback !== "function") setTimeout(listo, ya ? 0 : sin);
  else requestIdleCallback(() => listo(), { timeout: 1500 });
});

/** Los de la lista no van más, o por un rato: quienes esperaban siguen como estaban. */
function dejar(vuelven = true): void {
  noVan = true;
  if (vuelven) setTimeout(() => (noVan = false), OTRA_VEZ_MS[Math.min(dejadas++, OTRA_VEZ_MS.length - 1)]);
  const quedan = [...cola.values()];
  cola.clear();
  soltarElEstudio();
  entregar(false);
  for (const t of quedan) for (const f of t.avisar) f(null);
}

/**
 * El 3D no bajó: se cortó internet, o falló un pedido. Se prueba de nuevo al rato y apenas vuelve internet, y mientras tanto nadie espera.
 * Los de la lista siguen en la cola y llegan cuando baje.
 */
function esperarQueBaje(): void {
  contestarLoPedido();
  sinBajar = paciencia.otraVez(() => {
    sinBajar = false;
    seguir();
  });
  if (sinBajar) return;
  // Acá ya se esperó más de un minuto entre una y otra: la próxima, con el aire más largo.
  dejadas = OTRA_VEZ_MS.length;
  dejar();
}

/** El aparato va lento: nadie sigue con su retrato, tampoco quien ya lo tenía. Media lista de cada uno se vería rota. */
function noLlega(): void {
  lentas = 2;
  RETRATOS.vaciar();
  CHICOS.vaciar();
  NITIDOS.vaciar();
  abiertos.clear();
  dejar(false);
  alIrse();
}

/** Algo no salió. Puede ser de un momento (la placa ocupada, la pestaña que se escondió): se prueba una vez más con otro contexto. */
function fallo(): void {
  soltarElEstudio();
  if (++fallas > 1) dejar();
}

async function pasada(): Promise<void> {
  soltarLoPedido();
  const t = primero();
  if (!t || (!t.op.ya && !sePuede())) return;
  if (!estudio) {
    // Es una mejora: si no baja, nadie avisa de nada y sigue la figura mientras se prueba de nuevo.
    const m = await cargaOpcional(import("../games/tres/gente/estudio"));
    if (!m) return esperarQueBaje();
    paciencia.bajo();
    const nuevo = m.abrirEstudio();
    if (!nuevo) return fallo();
    await nuevo.calentar();
    estudio = nuevo;
    pasadas = 0;
    aperturas++;
    return;
  }
  // Van juntos los de la misma vista y el mismo tamaño.
  // Los chicos se dibujan nítidos y se achican: así hay con qué mostrar en grande a quien gana.
  const { vista, lado, ya } = t.op, dibuja = lado === LADO_CHICO ? LADO : lado, cuantos = Math.min(estudio.caben(dibuja), ya ? 12 : de);
  // Los que llevan prendedor van aparte: cuestan más, y mezclados dirían que el aparato va lento con los de siempre.
  const van = [...cola.values()].filter(({ op }) => op.vista === vista && op.lado === lado && op.ya === ya && !op.prendedor === !t.op.prendedor).slice(0, cuantos);
  // Primero se moldea a cada uno, soltando la página en el medio. Mientras tanto se pudo empezar a sortear, o alguien pudo pedir algo ya.
  const mio = estudio;
  // En un aparato flojo van con menos detalle, menos los de cuerpo entero: son pocos y se ven grandes.
  const fino = (): boolean => justos < 2 && (vista === "entero" || !enLoJusto());
  await mio.traer(van.map((t) => t.clave));
  if (van.some((t) => t.op.prendedor) && !(await mio.traerPrendedor())) {
    // No bajó: quien lo pidió sigue como estaba, y nadie recibe un retrato sin él creyendo que lo tiene.
    for (const { llave, op, avisar } of van) if (op.prendedor && cola.delete(llave)) for (const f of avisar) f(null);
    return;
  }
  if (estudio !== mio || (!ya && !sePuede())) return;
  let moldear = 0;
  for (const { clave } of van) {
    const antes = performance.now();
    mio.moldear(clave, fino());
    const tardo = performance.now() - antes;
    moldear += tardo;
    if (tardo > JUSTO_AL_MOLDEAR) justos++;
    // Lo que ya estaba moldeado no cuesta nada, y con doscientos no se espera por cada uno.
    if (tardo < CORTO) continue;
    await quieta(ya, 0);
    if (estudio !== mio || (ya ? seJuega() : !sePuede() || primero()?.op.ya)) return;
  }
  const antes = performance.now(), hechos = mio.retratar(van.map(({ clave, op }) => ({ clave, vista, pose: op.pose, hora: op.hora, oro: op.oro, prendedor: op.prendedor })), dibuja, fino()), tardo = performance.now() - antes;
  if (hechos.some((h) => !h)) return fallo();
  fallas = dejadas = 0;
  van.forEach(({ llave, clave, op, avisar: suyos }, i) => {
    // Mientras se moldeaba, otro lo pudo pedir de nuevo.
    const r = hechos[i] ?? null, h = r && dibuja !== lado ? achicar(r, clave) : r, avisar = cola.get(llave)?.avisar ?? suyos;
    cola.delete(llave);
    retenidos.push((si) => {
      // Los de otro tamaño y los dorados son de quien los pidió: guardados acá sacarían a los de la lista.
      if (h && si && (lado === LADO || lado === LADO_CHICO) && !op.oro) (lado === LADO ? RETRATOS : CHICOS).pedir(llave, () => h, () => lado * lado * 4);
      for (const f of avisar) f(si ? h : null);
    });
  });
  // La primera termina de armar lo que falta y no dice cómo va el aparato: lo dice la que sigue.
  // Lo que se pide ya no cuenta: es lo del final, son pocos, y ahí se los hace aunque tarden.
  // Tampoco el del prendedor: es uno solo, con más trabajo encima, y por él no se quedan sin retrato todos los demás.
  const primera = pasadas++ === 0, porCabeza = (moldear + tardo) / van.length, cuenta = !ya && !t.op.prendedor, tope = enLoJusto() ? LENTO_POR_CABEZA * 2 : LENTO_POR_CABEZA;
  if (primera && !medido && cuenta && cola.size) return;
  // Con nombres que llegan de a uno todas son la primera. Desde la segunda vez que se abre ya está todo bajado: dos lentas alcanzan.
  if (primera && !medido && cuenta && aperturas > 1) {
    medido = porCabeza <= tope;
    if (!medido && lentas++) return noLlega();
  }
  if (!primera && !medido && cuenta) {
    if (porCabeza > tope) return noLlega();
    medido = true;
  }
  entregar();
  if (!cuenta || primera) return;
  if (tardo > LARGA) de = Math.max(1, de >> 1);
  else if (tardo < RAPIDA) de = Math.min(JUNTOS, de * 2);
}

function entregar(si = true): void {
  const van = retenidos;
  retenidos = [];
  for (const f of van) f(si);
}
