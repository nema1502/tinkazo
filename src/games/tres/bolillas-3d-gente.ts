import type { Matrix4, Object3D } from "three";
import { clave, type Clave } from "../../personajes/clave";
import { clavesDeLasLineas } from "../../quien-es-quien";
import { MANO_LARGA, RODAR_ENTRA, type Datos } from "../pixi/bolillas-plan";
import { golpesDePremios } from "../pixi/kit/golpes";
import { A_TODAS, bajanConElGolpe, dePie, enPantalla, entre, esParada, puestoDeGanar, saltoDeGanar, suave, type Hora, type P3, type Pant, type Puesto, type Toma } from "./bolillas-3d-mira";
import { BAJAN, BAJAR_DURA, VUELVE, altoDelBloque, lugarDe, type Coreografia } from "./bolillas-3d-vuelos";
import { ALTO, ASIENTO, crearGente, posar, type ComoPosa, type Distancia, type Gente, type Pose } from "./gente/gente";

/**
 * La gente de Bolillas: cada muñeco es alguien de la lista. Tira su canica, se sienta en su bloque de sal mientras juega, se para a
 * tirar cuando le toca y, cuando la suya vuelve, la ataja y la levanta. Quien gana entra de un salto y hace lo mismo que todos, en
 * grande y de oro. Hasta el golpe nadie hace nada que los demás no hagan.
 */

const VECINOS = ["Ana", "Beto", "Nora", "Iván", "Lucía", "Tomás", "Rosa", "Hugo", "Elena", "Pablo", "Carla", "Diego"];
/** Con más gente que nombres, quien repite el nombre lleva su número: es otra persona, y no sale igual. */
const vecino = (i: number): string => (i < VECINOS.length ? VECINOS[i] as string : `${VECINOS[i % VECINOS.length]} ${Math.floor(i / VECINOS.length) + 1}`);

/** La clave de cada persona. Sin lista, gente de muestra. */
export const clavesDelSalar = (nombres: readonly string[], n: number): Clave[] =>
  clavesDeLasLineas(Array.from({ length: n }, (_, i) => nombres[i] ?? vecino(i))).map((k, i) => k ?? (clave(`Persona ${i + 1}`) as Clave));

/** Lo que dura el gesto de tirar: la mano se abre a la mitad. */
const GESTO = 1;

export interface Postura3D {
  /** Dónde pisa, hacia dónde mira y cuánto mide. */
  en: Puesto;
  pose: Pose;
  como: ComoPosa;
  oro: boolean;
}

/** Sentado en su bloque: lo que pisaría si no hubiera asiento. */
const sentada = (q: Puesto): Puesto => ({ ...q, y: q.y + altoDelBloque(q) - (ASIENTO / ALTO) * q.alto });

/** Qué hace cada persona en cada segundo. Pura: la misma hora, la misma postura. */
export function crearActos(d: Datos, c: Coreografia, parada: boolean): (persona: number, h: Hora, mira: P3) => Postura3D {
  const golpes = golpesDePremios(d.ganadores.length, d.n).en, ultimo = d.tiros.at(-1);
  const suyos = new Map(d.canicas.map((quien, slot) => [quien, { slot, sale: d.tiros.find((x) => x.slot === slot), tira: d.tiros.filter((x) => x.tirador === quien && x !== ultimo) }]));
  // En una pantalla parada se mira desde más arriba: con la cabeza bajada hacia el círculo, de la gente se vería el sombrero.
  const atiende = parada ? 0.35 : 1;
  const oleada = new Map(d.oleadas.flatMap((o) => o.gente.map((i) => [i, o.t] as const)));
  return (persona, h, mira) => {
    const { t, tr } = h, suya = suyos.get(persona), hayGolpe = t >= d.duracion && d.ganadores.length > 0;
    if (!suya) {
      const suya = c.gradas[persona] as Puesto, en = c.enGradas(persona, t, undefined, hayGolpe ? tr : 0), o = oleada.get(persona) ?? Infinity;
      // La ola: cada uno levanta la suya un poco después que el de al lado, y la baja. Con el golpe la levantan todos.
      const desde = o + 0.18 * (1 + Math.sin(suya.x * 1.3));
      const alza = Math.max(suave((t - desde) / 0.35) * (1 - suave((t - desde - 2) / 0.5)), hayGolpe ? suave((tr - 0.25 - 0.05 * Math.abs(en.x)) / 0.4) : 0);
      if (!alza) return { en, oro: false, pose: "sostiene", como: { mira, atento: 0.7 } };
      return { en, oro: false, pose: "alienta", como: { desde: "sostiene", k: alza, mira, atento: 0.7 * (1 - alza) } };
    }
    const { slot, sale, tira } = suya, sitio = lugarDe(d, persona) < 0 && hayGolpe ? c.enRondaAbierta(c.enLaRonda.indexOf(persona), tr) : null, q = sitio ?? c.puestoDe(slot), pie = dePie(q), lugar = lugarDe(d, persona), tEntra = d.entradas[slot]?.t ?? -9;
    // Quien gana.
    if (hayGolpe && lugar >= 0 && tr >= (golpes[lugar] as number)) {
      const pasa = tr - (golpes[lugar] as number);
      return {
        en: saltoDeGanar(q, lugar, d.ganadores.length, parada, pasa),
        oro: true, pose: "alienta", como: { desde: "festeja", k: suave((pasa - 0.15) / 0.35), animo: "fiesta" },
      };
    }
    // En las gradas, hasta que bajan los que juegan.
    if (d.oleadas.length) {
      const baja = d.tGrilla + BAJAN + 0.012 * c.enLaRonda.indexOf(persona), u = (t - baja) / BAJAR_DURA;
      if (u < 1) return { en: entre(c.gradas[persona] as Puesto, pie, suave(u), 0.75), oro: false, pose: "sostiene", como: { mira, atento: 0.6 } };
    }
    // Cuando la suya vuelve, se para, la ataja y la levanta: queda en alto un rato, y después contra el pecho hasta el golpe.
    if (sale && t >= sale.t) {
      const llega = sale.t + sale.salida.vuelo + VUELVE, sube = suave((t - llega + 0.42) / 0.34);
      const baja = suave((t - llega - 2.1) / 0.5) * (hayGolpe ? 1 - suave((tr - 0.2) / 0.35) : 1);
      const en = entre(sentada(q), pie, suave((t - sale.t) / 0.3));
      if (baja > 0) return { en, oro: false, pose: "sostiene", como: { desde: "alienta", k: baja, mira, atento: 0.7 * baja } };
      return { en, oro: false, pose: "alienta", como: { desde: "sostiene", k: sube, mira, atento: 1 - sube } };
    }
    // La tira al círculo.
    if (t < tEntra + 0.45) {
      const avance = (t - tEntra + 0.5 * GESTO) / GESTO;
      if (avance <= 0) return { en: pie, oro: false, pose: "sostiene", como: { mira, atento: 0.6 } };
      return { en: pie, oro: false, pose: "tira", como: { avance, mira, atento: 0.4 } };
    }
    // Se para a tirar en su turno. En el último amagan todos los que quedan, y uno suelta.
    let parado = 1 - suave((t - tEntra - RODAR_ENTRA) / 0.45), gesto: number | null = null;
    for (const x of tira) {
      const larga = x.tMano - MANO_LARGA;
      parado = Math.max(parado, suave((t - larga + 0.75) / 0.3) * (1 - suave((t - larga - 1.1) / 0.4)));
      if (t > larga - 0.5 * GESTO && t < larga + 0.55 * GESTO) gesto = 0.5 + (t - larga) / GESTO;
    }
    const larga = ultimo ? ultimo.tMano - MANO_LARGA : Infinity;
    if (t >= larga - 1) {
      // Hacen todos lo mismo, hasta el instante en que uno suelta la suya: los demás vuelven la mano atrás.
      parado = Math.max(parado, suave((t - larga + 1) / 0.3));
      const amaga = 0.27 * suave((t - larga + 0.72) / 0.3) + 0.03 * Math.sin((t - larga + 0.42) * 9) * suave((t - larga + 0.45) / 0.1);
      const antes = t < larga - 0.2 ? amaga : 0.5 - (0.5 - amaga) * (1 - suave((t - larga + 0.2) / 0.2));
      gesto = t < larga ? antes : ultimo?.tirador === persona ? 0.5 + (t - larga) / GESTO : 0.5 * (1 - suave((t - larga) / 0.45));
      if (gesto > 1 || gesto <= 0.002) gesto = null;
    }
    const en = entre(sentada(q), pie, parado);
    if (gesto !== null) return { en, oro: false, pose: "tira", como: { avance: Math.min(1, gesto), mira, atento: 0.5 } };
    return { en, oro: false, pose: "sentado", como: { desde: "quieto", k: 1 - parado, mira, atento: atiende } };
  };
}

export interface GenteDelSalar {
  /** Lo que se agrega a la escena: la ronda y las gradas, de a grupos. */
  readonly mallas: readonly Object3D[];
  cuadro(h: Hora, mira: P3): void;
  /** Si esa persona tiene su muñeco: la ronda siempre, y en las gradas, las que entran en `cuantas`. */
  seVe(persona: number): boolean;
  /** La pantalla se giró: la misma gente, a los puestos de la otra coreografía. No se vuelve a moldear a nadie. */
  mudar(c: Coreografia, parada: boolean): void;
  /** Otro detalle para la ronda, porque la pantalla cambió. Todos van igual. */
  detallar(d: Distancia): void;
  /** Al aparato no le alcanza: la misma gente, más simple y con las gradas que se mueven la mitad de veces. No saca a nadie. */
  aliviar(): void;
  /** Dónde está una persona a esa hora. */
  donde(persona: number, h: Hora): Puesto;
  /** Deja de dibujar a alguien: desde el golpe, a quien ganó lo lleva la fiesta. */
  sacar(persona: number): void;
  /** Desde el golpe, a la hora `tr`, quienes quedarían detrás de quien ganó caminan a otro lugar de lado a lado (`fiesta/costados.ts`). */
  apartar(van: ReadonlyMap<number, number>, tr: number): void;
  /** Dónde tiene la canica una persona, o el medio de su cabeza, con la postura de este cuadro. */
  mano(persona: number, cual: "manos" | "habil" | "otra" | "cabeza", m: Matrix4): Matrix4;
  destruir(): void;
}

/** De a cuántas personas van las gradas: hasta sesenta en la lista, un solo grupo. */
export const GRUPO = 48;
/** Cuántas personas de las gradas dibuja cada nivel. Con hasta sesenta en la lista se ven todas, también en el aparato más justo. */
export const gradasQueSeVen = (nivel: string): number => (nivel === "minima" ? GRUPO : nivel === "baja" ? 2 * GRUPO : Infinity);

/**
 * La gente en la escena. La ronda se mueve en cada cuadro. Las gradas, unas pocas veces por segundo y de a grupos: cada grupo es una sala
 * aparte, con su hora corrida de la de los otros, así ningún cuadro mueve a todos y lo que no se movió no vuelve a subir a la placa.
 * La hora de cada grupo sale de la del juego: el mismo segundo se ve siempre igual.
 */
export function armarGente(d: Datos, c: Coreografia, claves: readonly Clave[], parada: boolean, o: { ronda: Distancia; gradas: Distancia; cambia?: boolean; cuantas?: number }): GenteDelSalar {
  let acto = crearActos(d, c, parada);
  const enLaRonda = new Set(c.enLaRonda), oro = new Set<number>(), sacadas = new Set<number>(), escala = 1 / ALTO;
  const deGradas = c.gradas.length ? claves.map((_, i) => i).filter((i) => !enLaRonda.has(i)).slice(0, o.cuantas ?? Infinity) : [];
  const sala = (quienes: readonly number[], distancia: Distancia, cambia = false): { gente: Gente; quienes: readonly number[]; ultima: string } =>
    ({ gente: crearGente(quienes.map((i) => claves[i] as Clave), { distancia, cambia }), quienes, ultima: "" });
  // Con `cambia` (un aparato que puede) la ronda guarda todos sus detalles: con otra pantalla, o si al aparato no le alcanza, pasa de uno a otro sin volver a moldear a nadie.
  const ronda = sala(c.enLaRonda, o.ronda, o.cambia);
  const grupos = Array.from({ length: Math.ceil(deGradas.length / GRUPO) }, (_, k) => sala(deGradas.slice(k * GRUPO, (k + 1) * GRUPO), o.gradas));
  const lugar = new Map([ronda, ...grupos].flatMap(({ gente, quienes }) => quienes.map((persona, i) => [persona, { gente, i }] as const)));
  let aparte: ReadonlyMap<number, number> = new Map(), seCorren = 0;
  const actoDe = (persona: number, h: Hora, mira: P3): Postura3D => {
    const a = acto(persona, h, mira), x = aparte.get(persona);
    return x === undefined ? a : { ...a, en: { ...a.en, x: a.en.x + (x - a.en.x) * suave((h.tr - seCorren) / 0.7) } };
  };
  const llevar = ({ gente, i }: { gente: Gente; i: number }, en: Puesto): void => gente.poner(i, en.x, en.y, en.z, en.giro, en.alto * escala);
  const poner = (persona: number, h: Hora, mira: P3): void => {
    const suyo = lugar.get(persona);
    if (!suyo || sacadas.has(persona)) return;
    const { gente, i } = suyo, a = actoDe(persona, h, mira);
    llevar(suyo, a.en);
    posar(gente, a.pose, h.t, i, a.como);
    if (a.oro !== oro.has(persona)) {
      gente.ganar(i, a.oro);
      if (a.oro) oro.add(persona);
      else oro.delete(persona);
    }
  };
  let cada = (d.n > 60 ? 10 : 20) / (o.cambia ? 1 : 2);
  /** Mientras quienes miran se juntan, o se corren con el golpe, van en cada cuadro, como sus bloques. */
  const seJuntan = ({ t, tr }: Hora): boolean => d.oleadas.length > 0 && d.n <= A_TODAS && ((t > d.tGrilla + BAJAN && t < d.tGrilla + BAJAN + BAJAR_DURA + 0.1) || (d.ganadores.length === 1 && tr > 0 && tr < 0.65));
  /** Y mientras las gradas de más de sesenta bajan, van en cada cuadro solo de lugar: la postura de todas juntas no entra en un cuadro de celular. */
  const bajan = ({ t, tr }: Hora): boolean => bajanConElGolpe(d) && t >= d.duracion && tr > 0 && tr < 0.65;
  const detallar = (distancia: Distancia): void => ronda.quienes.forEach((_, i) => ronda.gente.acercar(i, distancia));
  return {
    mallas: [ronda, ...grupos].map((x) => x.gente.malla),
    cuadro(h, mira) {
      for (const persona of ronda.quienes) poner(persona, h, mira);
      ronda.gente.fin();
      grupos.forEach((x, k) => {
        const corre = k / grupos.length, a = (t: number): number => (seJuntan(h) ? t : Math.max(0, Math.floor(t * cada + corre) - corre) / cada), t = a(h.t), tr = h.tr > 0 ? a(h.tr) : 0, esta = `${t} ${tr}`;
        if (esta === x.ultima && !bajan(h)) return;
        if (esta !== x.ultima) for (const persona of x.quienes) poner(persona, { t, tr }, mira);
        if (bajan(h)) for (const persona of x.quienes) if (!sacadas.has(persona)) llevar(lugar.get(persona) as { gente: Gente; i: number }, actoDe(persona, h, mira).en);
        x.ultima = esta;
        x.gente.fin();
      });
    },
    seVe: (persona) => lugar.has(persona),
    mudar(otra, girada) {
      acto = crearActos(d, otra, girada);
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

/** Con cuánto detalle se moldea a la ronda en esta pantalla: por lo que mide quien gana con la cámara cerca. Todos van igual. */
export function detalleDeLaRonda(nivel: string, p: Pant, final: Toma): Distancia {
  if (nivel === "baja" || nivel === "minima") return "lejos";
  const q = puestoDeGanar(0, 1, esParada(p)), arriba = enPantalla(final, p, [q.x, q.alto, q.z]), abajo = enPantalla(final, p, [q.x, 0, q.z]);
  return abajo.y - arriba.y > 110 ? "cerca" : "lejos";
}
