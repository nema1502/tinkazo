import { PISA, TAM3D, ZC } from "./carrera-3d-mapa";
import { ECHADA_VISIBLE, enTanda, type Caminata } from "./carrera-caminata";
import { ECHADA_DUR, type Forma } from "./carrera-forma";
import { CARRIL_DURA } from "./carrera-marcha";
import type { Datos } from "./carrera-show";
import { medioAncho3D } from "./carrera-subfilas";
import type { Tanda } from "./carrera-tandas";
import type { Trayectorias } from "./carrera-trayectorias";

/**
 * El picnic de quienes se quedan en el camino, sin Pixi ni three: dónde tiende cada uno su aguayo, a qué hora, y dónde está cada persona de la
 * lista en cualquier momento. Todos van a la misma fiesta. Quien se queda saluda, baja, desenrolla el aguayo del lomo de su llama y se sienta a
 * comer, y cuando la carrera llega al pueblo ya está al costado de la meta con los demás.
 *
 * Nada de esto mira quién gana. El lugar y la hora salen de por dónde pasan las demás: el aguayo se tiende cuando pasó la última que lo pisaría.
 */

/** Lo que tarda en bajar del lomo, en desenrollar el aguayo y en sentarse, en segundos. */
export const BAJA = 0.35;
export const DESENROLLA = 0.6;
export const SE_SIENTA = 0.35;
/** Cuánto saluda desde el lomo, como mínimo, contado desde que se echa. */
const SALUDA = 0.6;
/** Cuánto espera después de que pasó la última. */
const AIRE_HORA = 0.12;
/** Cuando se cierra el portón los aguayos se tienden en una ola: cuándo empieza el primero y cuánto después el último. */
const OLA = { desde: 0.05, dura: 0.4 } as const;
/** El aguayo del camino mide una llama y media. En unidades del dibujo de la llama, con lo que ella ocupa echada hacia adelante. */
const LARGO_LLAMA = 74;
const AGUAYO = { ancho: 1.5 * LARGO_LLAMA, hondo: 58, chico: LARGO_LLAMA, chicoHondo: 40, desde: 15 } as const;
/** Cuánto se corre para un lado o para el otro si de frente no entra, en las mismas unidades. */
const CORRE: readonly number[] = [0, 16, -16, 32, -32, 48, -48];
const TAMANOS: readonly number[] = [1, 0.85, 0.7];
/** En qué parte de la recta se los ve por última vez en el camino: desde ahí están al costado de la meta. La cámara no llega a ver ninguno de los dos lugares. */
export const Q_FIESTA = 0.4;

/** Un aguayo tendido, en píxeles del mundo 2D. */
export interface Manta {
  persona: number;
  /** El centro, el ancho y el fondo. Se desenrolla desde su borde de arriba, donde está la llama, hacia quien mira. */
  x: number;
  y: number;
  ancho: number;
  hondo: number;
  /** Lo que mide su llama. */
  esc: number;
  /** Cuándo baja del lomo. Desde ahí todo va seguido. */
  baja: number;
  /** Hasta cuándo está en ese lugar. */
  hasta: number;
}

/** Con tandas, cuándo le toca a cada uno: antes mira desde el costado y, si no pasa, ahí vuelve cuando entra la que sigue. */
export interface Turno {
  persona: number;
  entra: number;
  /** Cuándo vuelve al costado, o `Infinity` si no vuelve. */
  vuelve: number;
}

export interface Picnic {
  mantas: readonly Manta[];
  turnos: readonly Turno[];
  /** Desde cuándo están todos al costado de la meta. */
  tFiesta: number;
}

interface Rect { x0: number; x1: number; y0: number; y1: number }
const seTocan = (a: Rect, b: Rect): boolean => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;
/** La huella de una llama en el piso. La que corre estira el cuello y las patas, y ocupa más que la que está quieta. */
export function huella(x: number, y: number, esc: number, corre = false): Rect {
  const m = medioAncho3D(esc), L = esc * TAM3D;
  return { x0: x - (corre ? PISA.atras : 36) * L, x1: x + (corre ? PISA.adelante : 38) * L, y0: y - m, y1: y + m };
}
export const rectDe = (m: Pick<Manta, "x" | "y" | "ancho" | "hondo">): Rect => ({ x0: m.x - m.ancho / 2, x1: m.x + m.ancho / 2, y0: m.y - m.hondo / 2, y1: m.y + m.hondo / 2 });

export interface EntradaPicnic {
  d: Datos;
  tr: Trayectorias;
  arena: Pick<Forma, "slot" | "yPie" | "esc" | "filas" | "altoFila"> | null;
  arenaX: number;
  caminata: Caminata | null;
  /** Lo que hay en el piso: rocas, matas y piedritas. */
  rocas: readonly { x: number; y: number; a: number; b: number }[];
}

const PASO = 1 / 15;

/** Cuántas huellas seguidas se miran de una vez: si la caja que las junta no toca un lugar, ninguna lo toca. */
const JUNTAS = 16;
/** Las huellas de alguien, una por paso, y la caja de cada grupo de `JUNTAS`. */
export interface Paso { huellas: readonly (Rect | null)[]; cajas: readonly Rect[] }
export function pasoDe(huellas: readonly (Rect | null)[]): Paso {
  const cajas: Rect[] = [];
  for (let i = 0; i < huellas.length; i += JUNTAS) {
    const c = { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity };
    for (const h of huellas.slice(i, i + JUNTAS)) if (h) {
      c.x0 = Math.min(c.x0, h.x0);
      c.x1 = Math.max(c.x1, h.x1);
      c.y0 = Math.min(c.y0, h.y0);
      c.y1 = Math.max(c.y1, h.y1);
    }
    cajas.push(c);
  }
  return { huellas, cajas };
}
/** El último paso, después del `desde`, en que pisa ese lugar. -1 si no lo pisa. */
export function ultimoQuePisa(p: Paso, r: Rect, desde = -1): number {
  for (let i = p.huellas.length - 1; i > desde; ) {
    const k = Math.floor(i / JUNTAS);
    if (!seTocan(r, p.cajas[k] as Rect)) {
      i = k * JUNTAS - 1;
      continue;
    }
    const h = p.huellas[i];
    if (h && seTocan(r, h)) return i;
    i--;
  }
  return -1;
}
/** Desde dónde se tiende en el apthapi, en medios cuerpos desde el medio de su llama. */
const PEGADO = 0.8;

/** Los del grupo: uno por uno, en el orden en que se echan. */
function delCamino({ d, tr, rocas }: EntradaPicnic): Manta[] {
  const echadas = [...d.tiempos.echadas].sort((a, b) => a.t - b.t);
  if (!echadas.length) return [];
  // Antes de que se eche la primera no hace falta saber por dónde andan.
  const desde = d.tSalida + PASO * Math.max(0, Math.floor(((echadas[0] as (typeof echadas)[number]).t - d.tSalida) / PASO)), muestras = tr.muestras(desde, d.tCarriles + CARRIL_DURA + 3, PASO), quietas = new Map(echadas.map((e) => [e.quien, tr.posicion(e.quien, e.t + 10)] as const));
  const pasos = [...muestras].map(([p, m]) => [p, pasoDe(Array.from({ length: m.length / 4 }, (_, i) => huella(m[i * 4] as number, m[i * 4 + 1] as number, m[i * 4 + 3] as number, true)))] as const);
  /** La última hora en que alguna pisa ese lugar, o `Infinity` si una se queda ahí. */
  const pasaLaUltima = (r: Rect, suya: number, t0: number): number => {
    let ultima = 0;
    for (const [p, paso] of pasos) {
      if (p === suya) continue;
      const i = ultimoQuePisa(paso, r, Math.floor((Math.max(ultima, t0) - desde) / PASO + 1e-6));
      if (i < 0) continue;
      if (i === paso.huellas.length - 1) return Infinity;
      ultima = desde + (i + 1) * PASO;
    }
    return ultima;
  };
  const mantas: Manta[] = [];
  for (const e of echadas) {
    const q = quietas.get(e.quien);
    if (!q) continue;
    const L = q.esc * TAM3D, pronto = e.t + Math.max(SALUDA, tr.frenadoDe(e.quien));
    const candidatos: [ancho: number, hondo: number, corre: number][] = [...TAMANOS.flatMap((k) => CORRE.map((c) => [AGUAYO.ancho * k, AGUAYO.hondo * k, c] as [number, number, number])), ...CORRE.map((c) => [AGUAYO.chico, AGUAYO.chicoHondo, c] as [number, number, number])];
    let mejor: Manta | null = null;
    for (const [ancho, hondo, corre] of candidatos) {
      const m: Manta = { persona: e.quien, x: q.x + (corre + 1) * L, y: q.y + ((AGUAYO.desde + hondo / 2) * L) / ZC, ancho: ancho * L, hondo: (hondo * L) / ZC, esc: q.esc, baja: 0, hasta: Infinity }, r = rectDe(m);
      if (rocas.some((o) => seTocan(r, { x0: o.x - o.a, x1: o.x + o.a, y0: o.y - o.b, y1: o.y + o.b })) || mantas.some((o) => seTocan(r, rectDe(o)))) continue;
      if ([...quietas].some(([p, o]) => p !== e.quien && seTocan(r, huella(o.x, o.y, o.esc)))) continue;
      const ultima = pasaLaUltima(r, e.quien, e.t);
      if (ultima === Infinity) continue;
      m.baja = Math.max(pronto, ultima + AIRE_HORA);
      mejor = m;
      break;
    }
    // Sin lugar en ningún lado, lo tiende debajo de su llama: ahí no pasa nadie.
    const y = q.y + (4 * L) / ZC;
    mantas.push(mejor ?? { persona: e.quien, x: q.x + L, y, ancho: AGUAYO.chico * L, hondo: 2 * medioAncho3D(q.esc), esc: q.esc, baja: Math.max(pronto, pasaLaUltima(rectDe({ x: q.x, y, ancho: AGUAYO.chico * L, hondo: 2 * medioAncho3D(q.esc) }), e.quien, e.t) + AIRE_HORA), hasta: Infinity });
  }
  // Con una llama parada ahí para siempre no espera a nadie, pero sí a que frene la suya.
  return mantas.map((m) => (Number.isFinite(m.baja) ? m : { ...m, baja: (d.tiempos.cae.get(m.persona) ?? 0) + Math.max(SALUDA, tr.frenadoDe(m.persona)) }));
}

/** El apthapi de una tanda: los aguayos de quienes no pasaron, uno pegado al otro, en una ola que arranca en el portón. */
function delApthapi(o: EntradaPicnic, h: Tanda, previa: Tanda | undefined, ultima: boolean): Manta[] {
  const { arena, arenaX, caminata } = o;
  if (!arena) return [];
  const L = arena.esc * TAM3D, dxs = [...new Set(h.miembros.map((_, i) => Math.round(arena.slot(i).dx * 100) / 100))];
  // Lo que hay de una llama a la que tiene atrás en su fila.
  const paso = h.miembros.length > arena.filas ? Math.abs(arena.slot(arena.filas).dx - arena.slot(0).dx) : LARGO_LLAMA * L;
  const de = h.noPasan.map((persona) => ({ persona, e: enTanda(h, persona, h.tCierra + ECHADA_DUR, arena, arenaX, caminata, previa, ultima) }));
  const lejos = Math.max(1, Math.max(...dxs) + (arena.filas - 1) * arena.altoFila);
  // Por dónde van las que pasan, camino al portón: es lo mismo para todos los aguayos de la tanda.
  const pasos = h.pasan.map((p) => pasoDe(Array.from({ length: Math.ceil(4 / PASO) }, (_, i) => {
    const q = enTanda(h, p, h.tCierra + (i + 1) * PASO, arena, arenaX, caminata, previa, true);
    return q.que === "oculta" ? null : huella(q.x, q.y, q.esc);
  })));
  /** La última hora en que alguna de las que pasan pisa ese lugar. */
  const pasaLaUltima = (r: Rect): number => {
    const i = Math.max(-1, ...pasos.map((p) => ultimoQuePisa(p, r)));
    return i < 0 ? 0 : h.tCierra + (i + 2) * PASO;
  };
  return de.flatMap(({ persona, e }) => {
    if (e.que === "oculta") return [];
    const atras = (arenaX - e.x + (arena.filas - 1) * arena.altoFila - (e.y - arena.yPie(0))) / lejos, medio = medioAncho3D(arena.esc), hondo = Math.max(medio, arena.altoFila - (PEGADO + 0.92) * medio);
    // Cada uno llega justo hasta el de al lado y hasta la llama de adelante: juntos son uno solo.
    const x = e.x + L, y = e.y + PEGADO * medio + hondo / 2, ola = h.tCierra + OLA.desde + OLA.dura * Math.max(0, Math.min(1, atras));
    return [{ persona, x, y, ancho: paso, hondo, esc: arena.esc, baja: Math.max(ola, pasaLaUltima(rectDe({ x, y, ancho: paso, hondo })) + AIRE_HORA - BAJA), hasta: ultima ? Infinity : h.tFin + ECHADA_VISIBLE }];
  });
}

export function picnicDe(o: EntradaPicnic): Picnic {
  const { d, caminata } = o, tFiesta = d.tDeQ(Q_FIESTA), mantas: Manta[] = [], turnos: Turno[] = [];
  d.tandas.forEach((h, i) => {
    const previa = d.tandas[i - 1], ultima = i === d.tandas.length - 1, noPasan = new Set(h.noPasan);
    mantas.push(...delApthapi(o, h, previa, ultima));
    const entra = caminata && o.arena ? caminata.aparece(h, previa) : h.t0;
    for (const persona of h.miembros) turnos.push({ persona, entra: i ? entra : -Infinity, vuelve: noPasan.has(persona) && !ultima ? h.tFin + ECHADA_VISIBLE : Infinity });
  });
  mantas.push(...delCamino(o));
  return { mantas: mantas.map((m) => ({ ...m, hasta: Math.min(m.hasta, tFiesta) })), turnos, tFiesta };
}

/** Qué hace alguien en una hora. `k` va de 0 a 1 mientras baja, desenrolla o se sienta. */
export type Haciendo =
  | { que: "corre" }
  /** Echada su llama, saluda desde el lomo. */
  | { que: "saluda" }
  | { que: "baja" | "desenrolla" | "se sienta" | "come"; k: number }
  /** Al costado: mira de pie antes de su turno, y sentado en su aguayo después. */
  | { que: "mira" | "costado" }
  /** Al costado de la meta, con todos. */
  | { que: "fiesta" };

/** Dónde está cada persona de la lista a la hora `t`. Todos están siempre en algún lado, y en uno solo. */
export function haciendo(p: { manta?: Manta | undefined; turno?: Turno | undefined; tFiesta: number }, t: number): Haciendo {
  const { manta: m, turno } = p;
  if (turno && t < turno.entra) return { que: "mira" };
  if (!m) return { que: "corre" };
  if (t >= p.tFiesta) return { que: "fiesta" };
  if (turno && t >= turno.vuelve) return { que: "costado" };
  let s = t - m.baja;
  if (s < 0) return { que: "corre" };
  if (s < BAJA) return { que: "baja", k: s / BAJA };
  if ((s -= BAJA) < DESENROLLA) return { que: "desenrolla", k: s / DESENROLLA };
  if ((s -= DESENROLLA) < SE_SIENTA) return { que: "se sienta", k: s / SE_SIENTA };
  return { que: "come", k: 1 };
}
/** Cuánto del aguayo está desenrollado, de 0 a 1. */
export const tendido = (m: Pick<Manta, "baja">, t: number): number => Math.max(0, Math.min(1, (t - m.baja - BAJA) / DESENROLLA));
