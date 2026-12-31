import type { Matrix4, Object3D } from "three";
import { clave, type Clave } from "../../personajes/clave";
import { clavesDeLasLineas } from "../../quien-es-quien";
import { CAMINA, type Datos, type Estancia } from "../pixi/bolillas-plan";
import { golpesDePremios } from "../pixi/kit/golpes";
import { SE_AGACHA, SE_PARA, enElPasto as piernasEnElPasto, enLaRaya as tirando, noLoPuedeCreer } from "./bolillas-3d-dedo";
import { BANCO, atrasEnElPasto, enPantalla, entre, esParada, lugarDe, puestoDeGanar, saltoDeGanar, suave, type Hora, type P3, type Pant, type Puesto, type Toma } from "./bolillas-3d-mira";
import { ALTO, ASIENTO, crearGente, posar, type ComoPosa, type Distancia, type Gente, type Pose } from "./gente/gente";
import type { Postura } from "./gente/poses";
import { hash } from "./ids";

/**
 * La gente de Bolillas: cada muñeco es alguien de la lista y nunca se separa de su bolilla. Espera en el banco con ella en la mano, baja a
 * la raya, apoya una rodilla y la tira con el dedo. Si entra, corre a pararse al lado del hoyo. Si no, se sienta en el pasto con la suya
 * brillando al lado, y alienta. Hasta el golpe nadie hace nada que los demás no hagan.
 */

const VECINOS = ["Ana", "Beto", "Nora", "Iván", "Lucía", "Tomás", "Rosa", "Hugo", "Elena", "Pablo", "Carla", "Diego"];
/** Con más gente que nombres, quien repite el nombre lleva su número: es otra persona, y no sale igual. */
const vecino = (i: number): string => (i < VECINOS.length ? VECINOS[i] as string : `${VECINOS[i % VECINOS.length]} ${Math.floor(i / VECINOS.length) + 1}`);
/** La clave de cada persona. Sin lista, gente de muestra. */
export const clavesDeLaRonda = (nombres: readonly string[], n: number): Clave[] =>
  clavesDeLasLineas(Array.from({ length: n }, (_, i) => nombres[i] ?? vecino(i))).map((k, i) => k ?? (clave(`Persona ${i + 1}`) as Clave));

export interface Postura3D {
  /** Dónde pisa, hacia dónde mira y cuánto mide. */
  en: Puesto;
  pose: Pose;
  como: ComoPosa;
  oro: boolean;
}

/** Sentado: lo que pisaría si no hubiera asiento. */
const sentada = (q: Puesto, asiento: number): Puesto => ({ ...q, y: q.y + asiento - (ASIENTO / ALTO) * q.alto });
const EN_EL_PASTO = 0.03;
/** Quien va ganando mira la suya, y quien ya tiró, el hoyo: así se les ve la cara, y no la nuca de mirar a quien tira. */
const AL_HOYO: P3 = [0, 0.05, 0.12];
const piernasEnElBanco = (p: Postura): void => {
  p.piernas = [[[0.12, -0.12, 1], [0, -1, 0.12]], [[0.12, -0.12, 1], [0, -1, 0.05]]];
  p.y = 0;
};

/** Por dónde camina de un lugar a otro: quien viene de la punta de adelante de la raya pasa por adelante del hoyo, y quien viene de la otra, por atrás. */
function rodeo(a: Estancia, b: Estancia, pa: Puesto, pb: Puesto): { x: number; z: number } {
  if (a.donde === "raya" && (b.donde === "hoyo" || b.donde === "pasto")) return pa.z > -0.55 ? { x: -0.1, z: 1.25 } : { x: 0.1, z: -1 };
  // Derecho, salvo que el hoyo quede en el camino: ahí lo rodea por el lado que le queda más cerca.
  const mx = (pa.x + pb.x) / 2, mz = (pa.z + pb.z) / 2, dx = pb.x - pa.x, dz = pb.z - pa.z, l = Math.hypot(dx, dz) || 1, k = Math.min(1, Math.max(0, -(pa.x * dx + pa.z * dz) / (l * l))), x = pa.x + dx * k, z = pa.z + dz * k, pasa = Math.hypot(x, z);
  if (pasa > 0.42) return { x: mx, z: mz };
  const lado = x * dz - z * dx < 0 ? -1 : 1, falta = 2 * (0.5 - pasa);
  return { x: mx + ((lado * dz) / l) * falta, z: mz - ((lado * dx) / l) * falta };
}
/** Lo que tarda en ir de un puesto a otro, en segundos de verdad. */
const tarda = (a: Puesto, b: Puesto): number => Math.min(1.05, Math.max(0.42, 0.42 * Math.hypot(a.x - b.x, a.z - b.z)));

export interface Andar {
  en: Puesto & { sentada: boolean };
  /** Cuánto llegó, de 0 a 1, y hace cuántos segundos de verdad que salió. */
  u: number;
  sale: number;
  ahora: Estancia;
  antes: Estancia | null;
}
/** Dónde está cada persona en cada segundo. Pura: la misma hora, el mismo lugar. */
export function crearAndares(d: Datos, parada: boolean): (quien: number, t: number) => Andar {
  const lugares = d.estancias.map((xs, i) => xs.map((x) => lugarDe(d, i, x, parada)));
  const en = (quien: number, k: number, t: number): { q: Puesto & { sentada: boolean }; u: number } => {
    const b = (lugares[quien] as (Puesto & { sentada: boolean })[])[k] as Puesto & { sentada: boolean };
    if (k === 0) return { q: b, u: 1 };
    const xs = d.estancias[quien] as Estancia[], x = xs[k] as Estancia, ya = (lugares[quien] as Puesto[])[k - 1] as Puesto;
    const dura = Math.min(tarda(ya, b), x.donde === "raya" ? CAMINA : 9) * d.E, u = Math.min(1, Math.max(0, (t - x.desde) / dura));
    if (u >= 1) return { q: b, u: 1 };
    const a = en(quien, k - 1, x.desde).q, c = rodeo(xs[k - 1] as Estancia, x, a, b), v = u * u * (3 - 2 * u) * 0.5 + u * 0.5, w = 1 - v;
    const dx = 2 * w * (c.x - a.x) + 2 * v * (b.x - c.x), dz = 2 * w * (c.z - a.z) + 2 * v * (b.z - c.z), rumbo = Math.atan2(dx, dz);
    // Sale mirando adonde va, y al llegar se acomoda para el lado de su lugar.
    let gira = b.giro - rumbo;
    gira -= 2 * Math.PI * Math.round(gira / (2 * Math.PI));
    return { q: { x: w * w * a.x + 2 * w * v * c.x + v * v * b.x, y: a.y + (b.y - a.y) * v, z: w * w * a.z + 2 * w * v * c.z + v * v * b.z, giro: rumbo + gira * suave((u - 0.72) / 0.28), alto: a.alto + (b.alto - a.alto) * v, sentada: false }, u };
  };
  return (quien, t) => {
    const xs = d.estancias[quien] as Estancia[];
    let k = 0;
    while (k + 1 < xs.length && (xs[k + 1] as Estancia).desde <= t) k++;
    const { q, u } = en(quien, k, t), ahora = xs[k] as Estancia;
    return { en: q, u, sale: k ? (t - ahora.desde) / d.E : 99, ahora, antes: k ? (xs[k - 1] as Estancia) : null };
  };
}

/** Qué hace cada persona en cada segundo. Pura: la misma hora, la misma postura. */
export function crearActos(d: Datos, parada: boolean): (persona: number, h: Hora, mira: P3) => Postura3D {
  const golpes = golpesDePremios(d.ganadores.length, d.n).en, andar = crearAndares(d, parada), E = d.E;
  const tiros = d.estancias.map((_, i) => [...d.tiros.filter((x) => x.quien === i).map((x) => x.tTira), ...d.tandas.filter((x) => x.gente.includes(i)).map((x) => x.tTira)].sort((a, b) => a - b));
  const hechos = [...d.tandas.map((x) => x.t), ...d.tiros.map((x) => x.t)].sort((a, b) => a - b), seParan = (d.tiros.find((x) => x.como === "vueltas")?.tTira ?? d.final.t) - 1.3 * E;
  return (persona, h, mira) => {
    const { t, tr } = h, a = andar(persona, t), hayGolpe = t >= d.duracion && d.ganadores.length > 0, lugar = d.ganadores.indexOf(persona), suyo = hash(persona, 77);
    // Quien gana.
    if (hayGolpe && lugar >= 0 && tr >= (golpes[lugar] as number)) {
      const pasa = tr - (golpes[lugar] as number);
      return { en: saltoDeGanar(a.en, lugar, d.ganadores.length, parada, pasa), oro: true, pose: "alienta", como: { desde: "festeja", k: suave((pasa - 0.15) / 0.35), animo: "fiesta" } };
    }
    // Hace cuánto que tiró, o cuánto le falta.
    const suTiro = tiros[persona]?.reduce((mejor, x) => (Math.abs(t - x) < Math.abs(t - mejor) ? x : mejor), Infinity) ?? Infinity, u = (t - suTiro) / E;
    if (a.ahora.donde === "raya" && a.u >= 1) {
      const k = suave((u + SE_AGACHA + 0.2) / SE_AGACHA);
      return { en: a.en, oro: false, pose: k < 0.5 ? "sostiene" : "senala", como: { desde: "sostiene", k, mira, atento: 0, arregla: (p) => tirando(p, k, u, t) } };
    }
    if (a.u < 1) {
      // Recién se levanta de la raya.
      const k = a.antes?.donde === "raya" ? 1 - suave(a.sale / SE_PARA) : 0;
      return { en: a.en, oro: false, pose: "corre", como: { mira, atento: 0.35 * a.u, ...(k > 0 ? { arregla: (p: Postura) => tirando(p, k, u, t) } : {}) } };
    }
    if (a.ahora.donde === "hoyo") {
      const nervios = suave((t - d.final.t - 0.1 * E) / (0.35 * E)), llega = a.sale - 0.9;
      if (hayGolpe && lugar < 0) return { en: a.en, oro: false, pose: "aplaude", como: { desde: "lamenta", k: suave((tr - 0.2) / 0.4), mira } };
      if (nervios > 0 && d.final.quienes.includes(persona)) return { en: a.en, oro: false, pose: "lamenta", como: { desde: "quieto", k: nervios, mira, atento: 0.8, arregla: noLoPuedeCreer } };
      // Llega contento y se queda mirando a quien tira.
      return { en: a.en, oro: false, pose: "alienta", como: { desde: "quieto", k: 1 - suave((llega - 0.5) / 0.5), mira: AL_HOYO, atento: 0.55, animo: "contento" } };
    }
    const enPasto = a.ahora.donde === "pasto", sienta = a.en.sentada ? 1 - (enPasto ? suave((t - seParan - 0.25 * suyo * E) / (0.45 * E)) : 0) : 0, llega = suave((a.sale - 0.9) / 0.3);
    const asiento = enPasto ? EN_EL_PASTO : BANCO.alto, k = sienta * llega, piso = sentada(a.en, asiento), enPie = { ...a.en, y: a.en.y + (piso.y - a.en.y) * k }, en = enPasto && hayGolpe && parada ? entre(enPie, atrasEnElPasto(a.ahora.cual, d.n - d.ganadores.length, enPie.alto, d.ganadores.length), suave((tr - 0.05) / 0.5)) : enPie;
    const piernas = enPasto ? piernasEnElPasto : piernasEnElBanco, arregla = k > 0.5 ? piernas : undefined, con = arregla ? { arregla } : {};
    if (enPasto) {
      // Alienta: no todos a la vez, y cada uno con lo que acaba de pasar.
      const ultimo = hechos.filter((x) => x <= t).at(-1) ?? -99, hace = (t - ultimo) / E - 0.25 * suyo, grita = t < d.final.t && (suyo * 7 + hechos.indexOf(ultimo)) % 2 < 1 ? suave(hace / 0.2) * (1 - suave((hace - 0.8) / 0.3)) : 0;
      if (hayGolpe) return { en, oro: false, pose: "aplaude", como: { desde: "quieto", k: suave((tr - 0.15 - 0.2 * suyo) / 0.3), mira, atento: 0.6, ...con } };
      return { en, oro: false, pose: "alienta", como: { desde: "quieto", k: grita, mira: AL_HOYO, atento: 0.45, animo: "contento", ...con } };
    }
    // En el banco, con la suya. Al empezar la levantan todos, así cada quien se busca.
    const alza = suave((t / E - 0.2 - 0.3 * suyo) / 0.3) * (1 - suave((t / E - 1.9 - 0.3 * suyo) / 0.4));
    return { en, oro: false, pose: alza > 0 ? "alienta" : "sostiene", como: { desde: "sostiene", k: alza > 0 ? alza : 1, mira, atento: alza > 0 ? 0.2 : 0.75, ...con } };
  };
}

export interface GenteDelJuego {
  /** Lo que se agrega a la escena, de a grupos. */
  readonly mallas: readonly Object3D[];
  cuadro(h: Hora, mira: P3): void;
  /** Si esa persona tiene su muñeco. Quienes tiran de a uno, siempre. */
  seVe(persona: number): boolean;
  /** La pantalla se giró: la misma gente, a los lugares de la otra. No se vuelve a moldear a nadie. */
  mudar(parada: boolean): void;
  /** Otro detalle para quienes se ven de cerca, porque la pantalla cambió. Todos van igual. */
  detallar(d: Distancia): void;
  /** Al aparato no le alcanza: la misma gente, más simple y con los demás que se mueven la mitad de veces. No saca a nadie. */
  aliviar(): void;
  donde(persona: number, h: Hora): Puesto;
  /** Deja de dibujar a alguien: desde el golpe, a quien ganó lo lleva la fiesta. */
  sacar(persona: number): void;
  /** Desde el golpe, a la hora `tr`, quienes quedarían detrás de quien ganó caminan a otro lugar de lado a lado (`fiesta/costados.ts`). */
  apartar(van: ReadonlyMap<number, number>, tr: number): void;
  /** Dónde tiene la bolilla una persona, o el medio de su cabeza, con la postura de este cuadro. */
  mano(persona: number, cual: "manos" | "habil" | "otra" | "cabeza", m: Matrix4): Matrix4;
  destruir(): void;
}

/** De a cuántas personas van las demás. */
export const GRUPO = 48;
/** Cuántas personas más dibuja cada nivel. Con hasta sesenta en la lista se ven todas, también en el aparato más justo. */
export const cuantasSeVen = (nivel: string): number => (nivel === "minima" ? GRUPO : nivel === "baja" ? 2 * GRUPO : Infinity);

/**
 * La gente en la escena. Quienes tiran de a uno se mueven en cada cuadro. Los demás, de a grupos: si alguien del grupo camina o tira, en
 * cada cuadro también, y si están todos quietos, unas pocas veces por segundo y cada grupo a su hora.
 */
export function armarGente(d: Datos, claves: readonly Clave[], parada: boolean, o: { cerca: Distancia; lejos: Distancia; cambia?: boolean; cuantas?: number }): GenteDelJuego {
  let acto = crearActos(d, parada);
  const principales = [...d.finalistas], oro = new Set<number>(), sacadas = new Set<number>(), escala = 1 / ALTO;
  const otros = claves.map((_, i) => i).filter((i) => !principales.includes(i)).slice(0, o.cuantas ?? Infinity);
  const sala = (quienes: readonly number[], distancia: Distancia, cambia = false): { gente: Gente; quienes: readonly number[]; ultima: string } =>
    ({ gente: crearGente(quienes.map((i) => claves[i] as Clave), { distancia, cambia }), quienes, ultima: "" });
  const ronda = sala(principales, o.cerca, o.cambia), grupos = Array.from({ length: Math.ceil(otros.length / GRUPO) }, (_, k) => sala(otros.slice(k * GRUPO, (k + 1) * GRUPO), o.lejos));
  const lugar = new Map([ronda, ...grupos].flatMap(({ gente, quienes }) => quienes.map((persona, i) => [persona, { gente, i }] as const)));
  let aparte: ReadonlyMap<number, number> = new Map(), seCorren = 0;
  const actoDe = (persona: number, h: Hora, mira: P3): Postura3D => {
    const a = acto(persona, h, mira), x = aparte.get(persona);
    return x === undefined ? a : { ...a, en: { ...a.en, x: a.en.x + (x - a.en.x) * suave((h.tr - seCorren) / 0.7) } };
  };
  const poner = (persona: number, h: Hora, mira: P3): void => {
    const suyo = lugar.get(persona);
    if (!suyo || sacadas.has(persona)) return;
    const { gente, i } = suyo, a = actoDe(persona, h, mira);
    gente.poner(i, a.en.x, a.en.y, a.en.z, a.en.giro, a.en.alto * escala);
    posar(gente, a.pose, h.t, i, a.como);
    if (a.oro !== oro.has(persona)) {
      gente.ganar(i, a.oro);
      if (a.oro) oro.add(persona);
      else oro.delete(persona);
    }
  };
  let cada = (d.n > 60 ? 10 : 20) / (o.cambia ? 1 : 2);
  /** Si en ese grupo alguien camina o tira. */
  const seMueven = (quienes: readonly number[], t: number): boolean => d.tandas.some((x) => t > x.baja && t < x.t + 1.9 * d.E && quienes.some((i) => x.gente.includes(i))) || (t < 2.6 * d.E);
  const detallar = (distancia: Distancia): void => ronda.quienes.forEach((_, i) => ronda.gente.acercar(i, distancia));
  return {
    mallas: [ronda, ...grupos].map((x) => x.gente.malla),
    cuadro(h, mira) {
      for (const persona of ronda.quienes) poner(persona, h, mira);
      ronda.gente.fin();
      grupos.forEach((x, k) => {
        const mucho = seMueven(x.quienes, h.t), veces = mucho ? (d.n > 60 ? 30 : 60) : cada, corre = k / grupos.length, a = (t: number): number => Math.max(0, Math.floor(t * veces + corre) - corre) / veces, t = a(h.t), tr = h.tr > 0 ? a(h.tr) : 0, esta = `${t} ${tr}`;
        if (esta === x.ultima) return;
        for (const persona of x.quienes) poner(persona, { t, tr }, mira);
        x.ultima = esta;
        x.gente.fin();
      });
    },
    seVe: (persona) => lugar.has(persona),
    mudar(girada) {
      acto = crearActos(d, girada);
      for (const x of grupos) x.ultima = "";
    },
    detallar,
    aliviar() {
      detallar("lejos");
      if (o.cambia) cada = (d.n > 60 ? 10 : 20) / 2;
    },
    donde: (persona, h) => actoDe(persona, h, [0, 0, 0]).en,
    apartar(van, tr) {
      aparte = van;
      seCorren = tr;
    },
    sacar(persona) {
      const suyo = lugar.get(persona);
      sacadas.add(persona);
      suyo?.gente.poner(suyo.i, 0, -90, 0, 0, 0.0001);
    },
    mano(persona, cual, m) {
      const suyo = lugar.get(persona);
      return suyo ? suyo.gente.agarre(suyo.i, cual, m) : m.makeTranslation(0, -90, 0);
    },
    destruir() {
      for (const x of [ronda, ...grupos]) x.gente.destruir();
    },
  };
}

/** Con cuánto detalle se moldea a quienes se ven de cerca: por lo que mide quien gana al final. Todos van igual. */
export function detalleDeLaRonda(nivel: string, p: Pant, final: Toma): Distancia {
  if (nivel === "baja" || nivel === "minima") return "lejos";
  const q = puestoDeGanar(0, 1, esParada(p)), arriba = enPantalla(final, p, [q.x, q.alto, q.z]), abajo = enPantalla(final, p, [q.x, 0, q.z]);
  return abajo.y - arriba.y > 110 ? "cerca" : "lejos";
}
