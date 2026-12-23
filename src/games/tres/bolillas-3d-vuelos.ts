import { MANO_LARGA, RODAR_ENTRA, contactoDe, type Datos, type Tiro } from "../pixi/bolillas-plan";
import { golpesDePremios } from "../pixi/kit/golpes";
import { RADIO_MANO, RADIO_VIDRIO, dibujoDe } from "../pixi/bolillas-arte";
import { VUELVE } from "../pixi/bolillas-sonido";
import { A_TODAS, BLOQUE, bajanConElGolpe, enRonda, gradasDelGolpe, mirandoAbiertos, puestoDeGanar, puestosEnGradas, puestosEnRonda, puestosQueMiran, rondaAbierta, SALTO, entre, suave, type Hora, type P3, type Puesto } from "./bolillas-3d-mira";

/**
 * Por dónde va cada canica cuando no rueda por la sal: de la mano de su dueño al círculo, de la tiza de vuelta a su mano, y la de
 * quien gana, a las suyas. El plan (`pixi/bolillas-plan.ts`) ya dijo qué pasa y a qué hora: acá solo se elige el arco, y se elige uno
 * que no atraviese a nadie. Puro, sin three.js: se prueba en Node, y la vista lo dibuja tal cual.
 */

/** Desde este número, `pantallaDe` dice dónde están los pies del dueño de la canica de ese asiento. */
export const PIES_DE = 2000;
/** Y desde este, dónde está la cabeza de esa persona de la lista. */
export const CABEZA_DE = 3000;
/** Cuánto antes de tocar a la otra pica en la sal la canica que tiran. */
const PICA = 0.12;
/** Lo que tarda en volver a la mano la canica con que se tiró. */
const REGRESA = 0.5;
/** Desde cuándo se la ve en la mano de quien va a tirar. */
const ASOMA = 0.85;

export const enAlto = (q: Puesto): P3 => [q.x, q.y + q.alto * 1.12, q.z + 0.05];
/** Entre las dos manos, adelante del pecho. `sube` es lo que lo levanta el bloque donde está sentado. */
export const enElPecho = (q: Puesto, sube = 0): P3 => [q.x + 0.24 * q.alto * Math.sin(q.giro), q.y + (0.34 + sube) * q.alto, q.z + 0.24 * q.alto * Math.cos(q.giro)];
/**
 * La canica que sube de adelante del pecho al puño, por el costado de la mano que la lleva: a la altura de la cara nunca va por delante de
 * ella. `cabeza` es el medio de la cabeza, `mano` la que la levanta, `alto` lo que mide la persona y `r` el radio de la canica.
 */
export function porElCostado(p: P3, cabeza: P3, mano: P3, alto: number, r: number): P3 {
  const lado = mano[0] < cabeza[0] ? -1 : 1, falta = 0.25 * alto + r - (p[0] - cabeza[0]) * lado;
  return falta <= 0 ? p : [p[0] + lado * falta * suave(1.6 * Math.max(0, 1 - Math.abs(p[1] - cabeza[1]) / (0.5 * alto))), p[1], p[2]];
}
const enElTiro = (q: Puesto): P3 => [q.x + 0.28 * q.alto * Math.sin(q.giro), q.y + 0.66 * q.alto, q.z + 0.3 * q.alto * Math.cos(q.giro)];

const lejos = (a: P3, b: P3): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** Un arco: de `a` a `b`, con lo que sube en el medio y lo que se abre a un costado. */
interface Arco {
  a: P3;
  b: P3;
  sube: number;
  abre: number;
  /** Sale derecho para arriba y recién después avanza: la que rebota no se lleva por delante a la que acaba de tocar. */
  rebota?: boolean;
}
function enArco({ a, b, sube, abre, rebota }: Arco, u: number): P3 {
  const k = 4 * u * (1 - u), v = rebota ? u * u * u : u, dx = b[0] - a[0], dz = b[2] - a[2], l = Math.hypot(dx, dz) || 1;
  return [a[0] + dx * v - (dz / l) * abre * k * (rebota ? u : 1), a[1] + (b[1] - a[1]) * u + sube * k, a[2] + dz * v + (dx / l) * abre * k * (rebota ? u : 1)];
}

/** Lo que se dibuja de una canica en un segundo. */
export interface Vuelo {
  p: P3;
  /** `suelo`: la mueve el plan, sobre la sal. `aire`: va por un arco. `mano`: la tiene su dueño, y `sobre` dice de dónde la agarra. */
  donde: "suelo" | "aire" | "mano";
  /** Desde cuándo está en esa mano (para `mano`), en segundos del juego o reales. */
  hace: number;
}

interface TiroEnElAire {
  sale: Arco;
  pica: P3;
  toca: P3;
  vuelve: Arco;
}

/** La canica con que se tira, en la mano de alguien o volando: su tamaño crece al asomar y se achica al guardarse. */
export interface DeMano {
  p: P3;
  crece: number;
  quien: number;
  vuela: boolean;
}

/** Lo que tarda la canica que salió en volver de la tiza a la mano de su dueño. */
export { VUELVE };

export interface Coreografia {
  readonly ronda: readonly Puesto[];
  /** Con más de doce, el lugar de cada persona de la lista en las gradas. Con doce o menos, ninguno. */
  readonly gradas: readonly Puesto[];
  /** Quién ocupa cada lugar de la ronda, por su puesto en la lista. */
  readonly enLaRonda: readonly number[];
  /**
   * Dónde está a esa hora alguien que mira desde las gradas: cuando las doce bajan a jugar, quienes quedan se juntan de un saltito. Y a los
   * `tr` segundos del golpe de un solo premio se corren a los costados, como la ronda. Con más de sesenta y varios premios, van a las
   * gradas más bajas (`gradasDelGolpe`).
   */
  enGradas(persona: number, t: number, salta?: number, tr?: number): Puesto;
  /** Cuánto bajaron las doce, de 0 a 1: los bloques que dejan se hunden en la sal, y los de la ronda salen. */
  bajaron(t: number): number;
  /** El puesto de la persona de un asiento del círculo. */
  puestoDe(slot: number): Puesto;
  /** Cuánto se abrió la ronda, de 0 a 1, a los `tr` segundos reales: con el golpe, los del medio se corren y quien gana no les tapa la cara. */
  seAbrio(tr: number): number;
  /** El puesto `i` de la ronda a esa hora, con su bloque. */
  enRondaAbierta(i: number, tr: number): Puesto;
  canica(slot: number, h: Hora): Vuelo;
  /**
   * Las canicas con que se tira que están a la vista. En el último turno las sacan todos los que quedan, y recién al soltarla se
   * sabe quién tira: con una sola a la vista, un segundo antes ya se sabía quién se queda.
   */
  deMano(t: number): DeMano[];
}

/** Cuándo bajan de las gradas quienes van a jugar en el círculo, contado desde que se va la lista, y lo que tardan. */
export const BAJAN = -0.62, BAJAR_DURA = 0.5;

/** El lugar en el premio de una persona, o -1. */
export const lugarDe = (d: Pick<Datos, "ganadores">, persona: number): number => d.ganadores.indexOf(persona);

export function armarCoreografia(d: Datos, parada: boolean): Coreografia {
  const enLaRonda = enRonda(d), ronda = puestosEnRonda(enLaRonda.length, parada);
  const gradas = d.oleadas.length ? puestosEnGradas(d.n, parada) : [];
  // Quienes miran, en el orden de la lista: que se junten no dice nada de quienes juegan.
  const miran = d.oleadas.length && d.n <= A_TODAS ? Array.from({ length: d.n }, (_, i) => i).filter((i) => !enLaRonda.includes(i)) : [], juntos = puestosQueMiran(miran.length, parada), despues = new Map(miran.map((i, j) => [i, juntos[j] as Puesto]));
  // En una pantalla parada se mira de más arriba, y por encima de quien ganó se los ve a todos.
  const aLosLados = d.ganadores.length === 1 && !parada ? mirandoAbiertos(juntos) : juntos, corridos = new Map(miran.map((i, j) => [i, aLosLados[j] as Puesto]));
  const bajaron = (t: number): number => (d.oleadas.length ? suave((t - d.tGrilla - BAJAN) / BAJAR_DURA) : 1);
  const puestoDe = (slot: number): Puesto => ronda[enLaRonda.indexOf(d.canicas[slot] as number)] as Puesto;
  const golpes = golpesDePremios(d.ganadores.length, d.n).en;
  const abierta = d.ganadores.length === 1 ? rondaAbierta(ronda, enLaRonda.indexOf(d.ganadores[0] as number), parada) : ronda;
  // Con más de sesenta y varios premios, las gradas bajan y se abren: el cartel de varios nombres les tapaba la cara a las de atrás.
  const bajas = bajanConElGolpe(d) ? gradasDelGolpe(d.n, parada) : null;
  const seAbrio = (tr: number): number => (abierta === ronda && !bajas ? 0 : suave((tr - 0.05) / 0.5));
  const cruza = (x: Tiro): number => x.t + x.salida.vuelo;
  const tiroDe = d.canicas.map((_, s) => d.tiros.find((x) => x.slot === s));

  /** Dónde está una canica apoyada en la sal, o null si a esa hora no está. */
  const enLaSal = (slot: number, t: number): P3 | null => {
    const en = d.entradas[slot], suya = tiroDe[slot];
    if ((en && t < en.t + RODAR_ENTRA) || (suya && t >= cruza(suya))) return null;
    const dib = dibujoDe(d, slot, t);
    return dib && [dib.p.x, RADIO_VIDRIO, dib.p.y];
  };
  /** Lo más cerca que pasa `mia`, de radio `r`, de lo que hay a esa hora: en partes de la suma de los radios (1: se tocan). */
  const aire = (mia: (t: number) => P3, desde: number, hasta: number, r: number, sin: number, otros: readonly { en: (t: number) => P3 | null; r: number }[]): number => {
    let menos = 9;
    for (let i = 0; i <= 40; i++) {
      const t = desde + ((hasta - desde) * i) / 40, p = mia(t);
      for (let s = 0; s < d.canicas.length; s++) {
        const q = s === sin ? null : enLaSal(s, t);
        if (q) menos = Math.min(menos, lejos(p, q) / (r + RADIO_VIDRIO));
      }
      for (const o of otros) {
        const q = o.en(t);
        if (q) menos = Math.min(menos, lejos(p, q) / (r + o.r));
      }
    }
    return menos;
  };
  /** El primero que pasa con lugar, o el que más lugar deja. */
  const elegir = <T,>(opciones: readonly T[], mide: (x: T) => number, alcanza = 1.06): T => {
    let mejor = opciones[0] as T, nota = -1;
    for (const x of opciones) {
      const v = mide(x);
      if (v >= alcanza) return x;
      if (v > nota) [mejor, nota] = [x, v];
    }
    return mejor;
  };

  /* -------- la entrada: de la mano al lugar, por arriba de las que ya están */
  const entra: Arco[] = [];
  /** Las que entraron antes y siguen en el aire. */
  const entrando = (hasta: number) => entra.slice(0, hasta).map((x, i) => ({
    en: (t: number): P3 | null => {
      const u = (t - (d.entradas[i]?.t ?? 0)) / RODAR_ENTRA;
      return u < 0 || u > 1 ? null : enArco(x, u);
    },
    r: RADIO_VIDRIO,
  }));
  d.canicas.forEach((_, s) => {
    const p = d.posiciones[s] ?? { x: 0, y: 0 }, t0 = d.entradas[s]?.t ?? 0, a = enElTiro(puestoDe(s)), b: P3 = [p.x, RADIO_VIDRIO, p.y], largo = lejos(a, b);
    const opciones = [0.32, 0.5, 0.7, 0.95, 1.25].flatMap((sube) => [0, 0.2, -0.2, 0.45, -0.45].map((abre) => ({ a, b, sube: sube + 0.08 * largo, abre })));
    entra.push(elegir(opciones, (x) => aire((t) => enArco(x, (t - t0) / RODAR_ENTRA), t0, t0 + RODAR_ENTRA * 0.97, RADIO_VIDRIO, s, entrando(s))));
  });

  /* -------- cada tiro: la que tiran y la que sale, una después de la otra */
  const salidas = new Map<number, Arco>(), tirados: TiroEnElAire[] = [];
  const deLaSalida = (x: Tiro | undefined, arco: Arco | undefined) => (t: number): P3 | null => {
    if (!x || !arco) return null;
    const u = (t - cruza(x)) / VUELVE;
    return u < 0 || u > 1 ? null : enArco(arco, u);
  };
  const deLoTirado = (x: Tiro, a: TiroEnElAire, t: number): P3 | null => {
    const larga = x.tMano - MANO_LARGA, pica = x.tMano - PICA;
    if (t < larga || t > x.tMano + REGRESA) return null;
    if (t <= pica) return enArco(a.sale, (t - larga) / (pica - larga));
    if (t <= x.tMano) {
      const u = (t - pica) / PICA;
      return [a.pica[0] + (a.toca[0] - a.pica[0]) * u, RADIO_MANO + 0.035 * 4 * u * (1 - u), a.pica[2] + (a.toca[2] - a.pica[2]) * u];
    }
    return enArco(a.vuelve, (t - x.tMano) / REGRESA);
  };
  d.tiros.forEach((x, k) => {
    const de = puestoDe(x.mio), mano = enElTiro(de), dir = { x: x.choque.x - x.desde.x, y: x.choque.y - x.desde.y }, l = Math.hypot(dir.x, dir.y) || 1;
    const c = contactoDe(x.desde, x.choque), toca: P3 = [c.x, RADIO_MANO, c.y], larga = x.tMano - MANO_LARGA;
    const previas = [1, 2].map((j) => ({ en: deLaSalida(d.tiros[k - j], salidas.get(k - j)), r: RADIO_VIDRIO }));
    const ida = [0.24, 0.34, 0.17, 0.46].flatMap((atras) =>
      [0.45, 0.7, 1, 0.3].flatMap((sube) =>
        [0, 0.25, -0.25, 0.55, -0.55].map((abre) => {
          const pica: P3 = [c.x - (dir.x / l) * atras, RADIO_MANO, c.y - (dir.y / l) * atras];
          return { sale: { a: mano, b: pica, sube, abre }, pica, toca, vuelve: { a: toca, b: mano, sube: 1, abre: 0, rebota: true } };
        })));
    const tira = elegir(ida, (a) => aire((t) => deLoTirado(x, a, t) as P3, larga, x.tMano, RADIO_MANO, -1, previas), 0.995);
    const vuelta = [0.7, 1, 1.35, 0.45].flatMap((sube) => [0, 0.3, -0.3, 0.7, -0.7].map((abre): TiroEnElAire => ({ ...tira, vuelve: { ...tira.vuelve, sube, abre } })));
    tirados.push(elegir(vuelta, (a) => aire((t) => deLoTirado(x, a, t) as P3, x.tMano, x.tMano + REGRESA * 0.96, RADIO_MANO, -1, previas), 0.995));

    const b = enAlto(puestoDe(x.slot)), a: P3 = [x.salida.tiza.x, RADIO_VIDRIO, x.salida.tiza.y];
    const mia = { en: (t: number) => deLoTirado(x, tirados[k] as TiroEnElAire, t), r: RADIO_MANO };
    const arcos = [0.4, 0.65, 0.95, 1.3].flatMap((sube) => [0, 0.22, -0.22, 0.45, -0.45, 0.8, -0.8].map((abre): Arco => ({ a, b, sube, abre })));
    salidas.set(k, elegir(arcos, (y) => aire((t) => enArco(y, (t - cruza(x)) / VUELVE), cruza(x), cruza(x) + VUELVE, RADIO_VIDRIO, x.slot, [mia, ...previas])));
  });

  const enSalida = new Map(d.tiros.map((x, k) => [x.slot, { x, arco: salidas.get(k) as Arco }]));
  return {
    ronda, gradas, enLaRonda, puestoDe, bajaron, seAbrio,
    enRondaAbierta(i, tr) {
      const k = seAbrio(tr), q = ronda[i] as Puesto;
      return k > 0 ? entre(q, abierta[i] as Puesto, k) : q;
    },
    enGradas(persona, t, salta = 0.16, tr = 0) {
      const antes = gradas[persona] as Puesto, luego = despues.get(persona), k = luego ? bajaron(t) : 0, abre = luego || bajas ? seAbrio(tr) : 0;
      if (abre > 0 && bajas) return entre(antes, bajas[persona] as Puesto, abre);
      if (abre > 0) return entre(luego as Puesto, corridos.get(persona) as Puesto, abre);
      return luego && k > 0 ? entre(antes, luego, k, salta) : antes;
    },
    canica(slot, { t, tr }) {
      const q = puestoDe(slot), en = d.entradas[slot], sale = enSalida.get(slot);
      if (en && t < en.t) return { p: enElPecho(q), donde: "mano", hace: 9 };
      if (en && t < en.t + RODAR_ENTRA) return { p: enArco(entra[slot] as Arco, (t - en.t) / RODAR_ENTRA), donde: "aire", hace: 0 };
      if (sale && t >= cruza(sale.x)) {
        const pasa = t - cruza(sale.x);
        return pasa < VUELVE ? { p: enArco(sale.arco, pasa / VUELVE), donde: "aire", hace: 0 } : { p: enAlto(q), donde: "mano", hace: pasa - VUELVE };
      }
      const suelo = enLaSal(slot, t) ?? [0, RADIO_VIDRIO, 0], lugar = lugarDe(d, d.canicas[slot] as number);
      if (lugar < 0 || t < d.duracion || tr < (golpes[lugar] as number)) return { p: suelo, donde: "suelo", hace: 0 };
      const pasa = tr - (golpes[lugar] as number), b = enAlto(puestoDeGanar(lugar, d.ganadores.length, parada));
      return pasa < SALTO ? { p: enArco({ a: suelo, b, sube: 0.22, abre: 0 }, pasa / SALTO), donde: "aire", hace: 0 } : { p: b, donde: "mano", hace: pasa - SALTO };
    },
    deMano(t) {
      const out: DeMano[] = [];
      d.tiros.forEach((x, k) => {
        const larga = x.tMano - MANO_LARGA, asoma = x.tMano - ASOMA;
        if (t < asoma || t > x.tMano + REGRESA + 0.15) return;
        const p = deLoTirado(x, tirados[k] as TiroEnElAire, t), mano = (slot: number): P3 => enElTiro(puestoDe(slot)), crece = suave((t - asoma) / 0.2);
        if (p) out.push({ p, crece: 1, quien: x.tirador, vuela: true });
        else out.push({ p: mano(x.mio), crece: t < larga ? crece : 1 - suave((t - x.tMano - REGRESA) / 0.15), quien: x.tirador, vuela: false });
        if (k < d.tiros.length - 1 || t > x.tMano + 0.2) return;
        d.canicas.forEach((quien, s) => {
          if (quien !== x.tirador && (quien === x.diana || d.ganadores.includes(quien))) out.push({ p: mano(s), crece: crece * (1 - suave((t - larga - 0.1) / 0.3)), quien, vuela: false });
        });
      });
      return out;
    },
  };
}

/** Lo sentado que está alguien del círculo mientras su canica juega, y el alto de su bloque. */
export const altoDelBloque = (q: Puesto): number => BLOQUE * q.alto;
