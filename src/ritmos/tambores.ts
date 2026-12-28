import type { TimbreDePercusion } from "../sonidos/carrera";

/**
 * Cómo suena cada golpe de percusión, calculado muestra por muestra y sin tocar el audio del navegador: acá solo hay números, y por
 * eso las pruebas miden el sonido sin parlante.
 *
 * Ningún tambor es un golpe solo. Cada uno tiene varias variantes, que son la mano cayendo en otro lugar del parche, y el redoblante
 * tiene además tres capas: el golpe fantasma, el de siempre y el acento al borde. Cuál toca lo dice la partitura (`queSuena`), así que
 * la misma ronda suena igual en cualquier aparato.
 */

/** La próxima muestra de algo que suena. */
type Voz = () => number;

export interface Timbre {
  /** Cuánto dura, en segundos, cuánto suena un golpe entero y cuánto va a la sala. */
  readonly dura: number;
  readonly suena: number;
  readonly sala: number;
  /** Cuántas veces distintas está calculado cada golpe, y cuántas capas de fuerza tiene. */
  readonly variantes: number;
  readonly capas?: number;
  /** Hasta dónde llega el brillo de un golpe flojo y el de uno entero, en Hz: pegar más fuerte abre el sonido. */
  readonly abre: readonly [number, number];
  /** Cuánto cambia el volumen con la fuerza: 2 es el cuadrado. */
  readonly curva?: number;
  /** A cuántas muestras por segundo se calcula. Lo grave no necesita más, y cuesta la mitad. */
  readonly sr?: number;
  readonly voz: (sr: number, azar: Voz, capa: number) => Voz;
}

const DOS_PI = 2 * Math.PI;

/** Ruido blanco sembrado, de -1 a 1. */
export function ruido(semilla: number): Voz {
  let s = Math.imul(semilla, 0x9e3779b1) | 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return s / 2147483648;
  };
}

/** Un modo de un parche o de una madera: un seno que se apaga en `tau` segundos y empieza en `desde`. Cuesta dos multiplicaciones. */
function modo(sr: number, f: number, tau: number, v = 1, desde = 0): Voz {
  const r = Math.exp(-1 / sr / tau), w = (DOS_PI * f) / sr, a = 2 * r * Math.cos(w), b = r * r;
  let falta = Math.round(desde * sr), y1 = 0, y2 = (-v * Math.sin(w)) / r;
  return () => {
    if (falta-- > 0) return 0;
    const y = y1;
    const sigue = a * y1 - b * y2;
    y2 = y1;
    y1 = sigue;
    return y;
  };
}

/** Un seno que baja de `f0` a `f1`, con la caída que dice `tau`: el parche se afloja después del golpe. */
function cae(sr: number, f0: number, f1: number, tau: number): Voz {
  const k = Math.exp(-1 / sr / tau);
  let fase = 0, resto = f0 - f1;
  return () => {
    fase += (DOS_PI * (f1 + resto)) / sr;
    resto *= k;
    return Math.sin(fase);
  };
}

/** Algo que se apaga en `tau` segundos. */
function apaga(sr: number, tau: number, v = 1): Voz {
  const k = Math.exp(-1 / sr / tau);
  let y = v / k;
  return () => (y *= k);
}

/** Un filtro que deja pasar lo que está cerca de `f`. */
function banda(sr: number, f: number, q: number): (x: number) => number {
  const w = (DOS_PI * f) / sr, a = Math.sin(w) / (2 * q), n = 1 + a, g = a / n, c = (-2 * Math.cos(w)) / n, d = (1 - a) / n;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  return (x) => {
    const y = g * (x - x2) - c * y1 - d * y2;
    x2 = x1;
    x1 = x;
    y2 = y1;
    y1 = y;
    return y;
  };
}

/** Un filtro que deja pasar lo que está por debajo de `f`. */
function bajo(sr: number, f: number): (x: number) => number {
  const k = 1 - Math.exp((-DOS_PI * f) / sr);
  let y = 0;
  return (x) => (y += k * (x - y));
}

/** Uno que deja pasar lo que está por encima. */
function alto(sr: number, f: number): (x: number) => number {
  const b = bajo(sr, f);
  return (x) => x - b(x);
}

const juntas = (voces: readonly Voz[]): Voz => () => {
  let s = 0;
  for (const v of voces) s += v();
  return s;
};

/** El peine sobre el metal rayado: ruido agudo que sube y baja con cada raya. */
function raspa(sr: number, azar: Voz, dura: number, rayas: number): Voz {
  const arriba = banda(sr, 5200, 0.7), medio = banda(sr, 2900, 1.2), de = rayas * (1 + 0.05 * azar());
  let i = 0;
  return () => {
    const t = i++ / sr, c = 0.5 + 0.5 * Math.cos(DOS_PI * de * t), sube = Math.min(1, t / (dura * 0.25)), x = azar();
    return (arriba(x) + 0.6 * medio(x)) * (0.25 + 0.75 * c * c) * sube * Math.min(1, (dura - t) / (dura * 0.4));
  };
}

/** Los modos de un parche redondo, contra el más grave. No son múltiplos: por eso un tambor no canta una nota. */
const PARCHE = [1, 1.59, 2.14, 2.3, 2.65] as const;

/**
 * El bombo, en tres capas. El grave baja de 110 a 50 Hz en 40 ms y queda sonando. El cuerpo del parche se apaga antes. El mazo es un
 * golpe de fieltro y un chasquido cortito. Después se aprieta: eso le suma armónicos entre 120 y 300 Hz, y en un celular, donde el
 * grave no sale, el bombo se siente igual.
 */
function bombo(sr: number, azar: Voz): Voz {
  const tono = 1 + 0.012 * azar(), grave = cae(sr, 112 * tono, 50 * tono, 0.014), cola = apaga(sr, 0.105), arranque = apaga(sr, 0.01, 0.7);
  const cuerpo = juntas(PARCHE.map((m, k) => modo(sr, 96 * tono * m, [0.085, 0.07, 0.058, 0.05, 0.04][k]!, [0.26, 0.62, 0.46, 0.4, 0.32][k]! * (1 + 0.35 * azar()))));
  const fieltro = banda(sr, 390 * (1 + 0.12 * azar()), 0.9), golpe = apaga(sr, 0.0065, 2.2), chasquido = banda(sr, 2300, 0.7), seco = apaga(sr, 0.0018, 1.5);
  const derecho = bajo(sr, 24), CORRE = 0.22, cero = Math.tanh(CORRE);
  let i = 0;
  return () => {
    const x = azar(), t = i++ / sr, sube = Math.min(1, t / 0.0012), mazo = Math.min(1, t / 0.0005);
    const y = Math.tanh(1.75 * (sube * 0.72 * grave() * cola() * (1 + arranque()) + cuerpo() + mazo * (fieltro(x) * golpe() + chasquido(x) * seco())) + CORRE) - cero;
    return y - derecho(y);
  };
}

/**
 * El redoblante. El parche tiene dos modos que caen de tono, y las bordonas son ruido ancho desde 1,5 kHz que arranca de golpe y queda
 * temblando contra el parche. Capa 0: el golpe fantasma, oscuro y corto. 1: el de siempre. 2: el acento, con el borde. 3: el redoble,
 * que es un golpe y los rebotes de la baqueta, cada vez más juntos y más flojos.
 */
function redoblante(sr: number, azar: Voz, capa: number): Voz {
  const flojo = capa === 0, tono = 1 + 0.015 * azar();
  const rebotes = capa === 3 ? [[0, 1], [0.043, 0.62], [0.08, 0.5], [0.111, 0.4], [0.137, 0.3]] as const : [[0, 1]] as const;
  let parche = 0, bordona = 0;
  const golpes = rebotes.map(([en, fuerza], k) => {
    const abajo = cae(sr, 238 * tono, 185 * tono, 0.011), arriba = cae(sr, 405 * tono, 330 * tono, 0.009);
    const cuerpo = apaga(sr, flojo ? 0.026 : 0.045, 0.5), aire = apaga(sr, flojo ? 0.02 : 0.03, 0.34);
    const pega = apaga(sr, flojo ? 0.011 : capa === 3 ? 0.013 : 0.018, 0.68), queda = apaga(sr, flojo ? 0.024 : capa === 3 ? 0.034 : 0.047, 0.34);
    const v = fuerza * (k ? 1 + 0.15 * azar() : 1), llega = 1 / (0.0008 * sr);
    let falta = Math.round(en * (1 + (k ? 0.04 * azar() : 0)) * sr), sube = 0;
    return (): void => {
      if (falta-- > 0) return;
      const p = abajo();
      parche += v * sube * (p * cuerpo() + arriba() * aire());
      bordona += v * sube * (pega() + queda()) * (0.72 + 0.28 * Math.abs(p));
      sube = Math.min(1, sube + llega);
    };
  });
  const a1 = alto(sr, 1500), a2 = alto(sr, 1300), techo = bajo(sr, flojo ? 3600 : capa === 2 ? 13000 : 8500), nariz = banda(sr, 4300, 0.6);
  const borde = capa === 2 ? juntas([modo(sr, 960 * tono, 0.014, 0.34), modo(sr, 1630 * tono, 0.01, 0.26), modo(sr, 2780, 0.007, 0.2)]) : null;
  const cuantas = flojo ? 1.7 : capa === 2 ? 2 : 2.3;
  return () => {
    parche = bordona = 0;
    for (const suma of golpes) suma();
    const r = techo(a2(a1(azar())));
    return Math.tanh(1.3 * (parche + cuantas * bordona * (r + 0.5 * nariz(r)) + (borde ? borde() : 0)));
  };
}

export const TIMBRES: Readonly<Record<TimbreDePercusion, Timbre>> = {
  bombo: { dura: 0.5, suena: 0.41, sala: 0.1, variantes: 4, abre: [750, 6500], curva: 1.3, sr: 22050, voz: bombo },
  redoble: { dura: 0.26, suena: 0.4, sala: 0.22, variantes: 4, capas: 4, abre: [5000, 16000], curva: 1.7, voz: redoblante },
  // Lengüeta de madera contra una rueda con dientes: siete golpecitos secos cada vez más juntos.
  matraca: {
    dura: 0.17, suena: 0.42, sala: 0.16, variantes: 3, abre: [3500, 12000],
    voz: (sr, azar) => {
      const dientes = juntas([0, 0.021, 0.041, 0.06, 0.078, 0.095, 0.111].flatMap((t) => {
        const v = 0.7 + 0.3 * Math.abs(azar()), en = t * (1 + 0.03 * azar());
        return [modo(sr, 1050, 0.0065, v, en), modo(sr, 1720, 0.0065, 0.8 * v, en), modo(sr, 2650, 0.0065, 0.55 * v, en)];
      })), aire = apaga(sr, 0.05, 0.12);
      return () => dientes() + azar() * aire();
    },
  },
  // Un puñado de bolitas: muchos golpecitos agudos que no caen juntos.
  cascabel: {
    dura: 0.24, suena: 0.26, sala: 0.2, variantes: 3, abre: [5000, 16000],
    voz: (sr, azar) => {
      const tonos = [3350, 4180, 4930, 5870, 6640, 7450];
      return juntas(Array.from({ length: 14 }, (_, k) => modo(sr, tonos[k % tonos.length]! * (1 + 0.02 * azar()), 0.032, (0.5 + 0.5 * Math.abs(azar())) * (k < 5 ? 1 : 0.6), 0.004 * k + 0.004 * Math.abs(azar()))));
    },
  },
  guira: { dura: 0.085, suena: 0.5, sala: 0.08, variantes: 4, abre: [4000, 14000], voz: (sr, azar) => raspa(sr, azar, 0.085, 230) },
  "guira-larga": { dura: 0.2, suena: 0.4, sala: 0.08, variantes: 4, abre: [4000, 14000], voz: (sr, azar) => raspa(sr, azar, 0.2, 190) },
  // Las semillas que no paran nunca: un puñado que se sacude, casi sin ataque.
  semillas: {
    dura: 0.075, suena: 0.4, sala: 0.12, variantes: 4, abre: [4500, 12000], curva: 1.2,
    voz: (sr, azar) => {
      const aire = banda(sr, 5600 * (1 + 0.06 * azar()), 0.9), madera = banda(sr, 2600, 1.4), cola = apaga(sr, 0.016);
      let i = 0, grano = 0;
      return () => {
        const x = azar(), t = i++ / sr;
        // Las semillas no caen todas juntas: cada tanto pega una más grande.
        grano = Math.max(grano * 0.985, Math.abs(azar()) > 0.985 ? 1 : 0);
        return (aire(x) + 0.35 * madera(x)) * (0.55 + 0.45 * grano) * Math.min(1, t / 0.009) * (t < 0.009 ? 1 : cola() * 1.75);
      };
    },
  },
  "cajon-grave": {
    dura: 0.32, suena: 0.4, sala: 0.14, variantes: 4, abre: [900, 7000], curva: 1.7,
    voz: (sr, azar) => {
      const tono = 1 + 0.015 * azar(), sordo = bajo(sr, 480), grave = cae(sr, 126 * tono, 74 * tono, 0.03), cuerpo = cae(sr, 240 * tono, 172 * tono, 0.03), caja = modo(sr, 305 * tono, 0.034, 0.5);
      const a = apaga(sr, 0.075, 0.85), b = apaga(sr, 0.05, 0.85), c = apaga(sr, 0.02, 1.8);
      return () => Math.tanh(1.4 * (grave() * a() + cuerpo() * b() + caja() + sordo(azar()) * c()));
    },
  },
  "cajon-agudo": {
    dura: 0.18, suena: 0.6, sala: 0.18, variantes: 4, abre: [3500, 14000], curva: 1.7,
    voz: (sr, azar) => {
      const tono = 1 + 0.02 * azar(), bordona = banda(sr, 2600, 0.6), brillo = alto(sr, 4200), tapa = cae(sr, 440 * tono, 330 * tono, 0.02), madera = modo(sr, 720 * tono, 0.014, 0.35);
      const a = apaga(sr, 0.024, 0.65), b = apaga(sr, 0.016, 1.6), c = apaga(sr, 0.05, 0.55);
      return () => {
        const x = azar(), f = b() + c();
        return tapa() * a() + madera() + (bordona(x) + 0.12 * brillo(x)) * f;
      };
    },
  },
  // Dos platillos de banda que se chocan y se apagan contra el pecho.
  platillo: {
    dura: 0.75, suena: 0.3, sala: 0.15, variantes: 3, abre: [6000, 18000],
    voz: (sr, azar) => {
      const aire = banda(sr, 7200, 0.7), tonos = juntas([2140, 2870, 3410, 4260, 5130, 5980, 6720, 7810].map((f) => modo(sr, f * (1 + 0.01 * azar()), 0.17, 0.22 * (0.5 + 0.5 * Math.abs(azar())))));
      const a = apaga(sr, 0.06, 0.9), b = apaga(sr, 0.22, 0.6);
      let i = 0;
      return () => Math.min(1, i++ / sr / 0.002) * (tonos() + aire(azar()) * (a() + b()));
    },
  },
  aro: {
    dura: 0.07, suena: 0.75, sala: 0.2, variantes: 3, abre: [3000, 12000],
    voz: (sr, azar) => {
      const tono = 1 + 0.02 * azar(), palo = juntas([modo(sr, 1240 * tono, 0.011), modo(sr, 1980 * tono, 0.011, 0.7 * (1 + 0.2 * azar())), modo(sr, 3260 * tono, 0.011, 0.4 * (1 + 0.3 * azar())), modo(sr, 410 * tono, 0.012, 0.3)]);
      return palo;
    },
  },
  // Un tambor de mano, entre el bombo y el redoblante: el que contesta en la saya y el llamador de la cumbia.
  tambor: {
    dura: 0.26, suena: 0.34, sala: 0.18, variantes: 4, abre: [1300, 9000], curva: 1.7,
    voz: (sr, azar) => {
      const tono = 1 + 0.015 * azar(), palma = banda(sr, 1500, 0.8), parche = cae(sr, 325 * tono, 250 * tono, 0.02), hondo = juntas([modo(sr, 250 * 1.59 * tono, 0.034, 0.35 * (1 + 0.3 * azar())), modo(sr, 250 * 2.14 * tono, 0.024, 0.22 * (1 + 0.3 * azar())), modo(sr, 128 * tono, 0.05, 0.3)]);
      const a = apaga(sr, 0.066), b = apaga(sr, 0.01, 1.7);
      return () => Math.tanh(1.25 * (parche() * a() + hondo() + palma(azar()) * b()));
    },
  },
};

/** El orden de los timbres: de ahí sale la semilla de cada uno. */
const NOMBRES = Object.keys(TIMBRES) as TimbreDePercusion[];

/** Un golpe calculado, con su punto más alto en 1. */
export function onda(de: TimbreDePercusion, srDelAparato: number, capa = 0, variante = 0): { sr: number; muestras: Float32Array } {
  const T = TIMBRES[de], sr = T.sr ?? srDelAparato, n = Math.ceil(T.dura * sr), muestras = new Float32Array(n), cola = Math.ceil(0.012 * sr);
  const azar = ruido(1 + NOMBRES.indexOf(de) + 32 * (variante + 8 * capa));
  // El primer número de un ruido recién sembrado se parece a su semilla.
  for (let i = 0; i < 8; i++) azar();
  const suena = T.voz(sr, azar, capa);
  let pico = 1e-6;
  for (let i = 0; i < n; i++) pico = Math.max(pico, Math.abs((muestras[i] = suena() * Math.min(1, (n - 1 - i) / cola))));
  for (let i = 0; i < n; i++) muestras[i]! /= pico;
  return { sr, muestras };
}

/** Un número de 0 a 1 que sale de un lugar de la partitura. */
const mezcla = (n: number): number => {
  let x = Math.imul((n | 0) + 0x3c6ef372, 0x9e3779b1);
  x = Math.imul(x ^ (x >>> 15), 0x85ebca6b);
  return ((x ^ (x >>> 13)) >>> 0) / 4294967296;
};

export interface LoQueSuena {
  readonly capa: number;
  readonly variante: number;
  /** Cuánto se corre la afinación, y con qué volumen y hasta qué brillo suena. */
  readonly afina: number;
  readonly vol: number;
  readonly brillo: number;
}

/**
 * Qué golpe suena de un timbre: sale de su fuerza y de su lugar, que es cuántos golpes lleva ese instrumento. Dos seguidos nunca son
 * la misma variante, y además cambian apenas la afinación y el volumen.
 */
export function queSuena(de: TimbreDePercusion, v: number, lugar = 0, rebota = false): LoQueSuena {
  const T = TIMBRES[de], cuantas = T.variantes, a = mezcla(lugar), b = mezcla(lugar + 7919), f = Math.min(1, v);
  const capa = !T.capas ? 0 : rebota ? 3 : f < 0.5 ? 0 : f < 0.85 ? 1 : 2;
  return {
    capa,
    // Una vuelta por todas, y la próxima empieza corrida: no se arma un dibujo que se repita en cada compás.
    variante: (lugar + Math.floor(lugar / cuantas)) % cuantas,
    afina: 1 + 0.016 * (a - 0.5),
    // Un redoble junta varios golpes en uno: cada uno va más bajo.
    vol: T.suena * (capa === 3 ? 0.42 : 1) * Math.pow(v, T.curva ?? 2) * (1 + 0.1 * (b - 0.5)),
    brillo: T.abre[0] * Math.pow(T.abre[1] / T.abre[0], f),
  };
}

/** Cuántos milisegundos cae cada instrumento después de su hora. El mazo del bombo es la referencia: el que tiene menos empuja y el que tiene más se recuesta. */
const RESPIRA: Readonly<Record<string, number>> = {
  bombo: 6, bajo: 8, tuba: 8, platillo: 5, aro: 5, matraca: 4, guira: 3, "guira-larga": 3, semillas: 3, cascabel: 8,
  "cajon-grave": 6, "cajon-agudo": 8, tambor: 10, redoble: 10, palmas: 12, rasgueo: 5, "rasgueo-sube": 9, canto: 6, cama: 6,
};

/** Lo que tarda un golpe en caer, en segundos: el lugar de su instrumento y un poquito que cambia de golpe a golpe. Siempre lo mismo en todos los aparatos. */
export const respira = (voz: string, lugar: number): number => ((RESPIRA[voz] ?? 6) + 2.4 * (mezcla(lugar + 104729) - 0.5)) / 1000;

/** La sala de la percusión: una pieza chica, con sus primeros rebotes y una cola que se apaga en un cuarto de segundo. Un canal. */
export function salaDeTambores(sr: number, canal: 0 | 1): Float32Array {
  const n = Math.max(1, Math.ceil(0.26 * sr)), sale = new Float32Array(n), azar = ruido(900 + canal), suave = bajo(sr, 4200), hueca = alto(sr, 180), cola = apaga(sr, 0.05);
  for (let i = 0; i < n; i++) sale[i] = i < 0.006 * sr ? 0 : hueca(suave(azar())) * cola() * Math.min(1, (n - i) / (0.03 * sr));
  for (const [ms, v] of [[7.1, 0.5], [11.3, -0.42], [16.9, 0.34], [23.7, -0.26], [31.1, 0.2]] as const) {
    const i = Math.round(((ms * (canal ? 1.13 : 1)) / 1000) * sr);
    if (i < n) sale[i]! += v;
  }
  let e = 0;
  for (let i = 0; i < n; i++) e += sale[i]! * sale[i]!;
  for (let i = 0; i < n; i++) sale[i]! /= Math.sqrt(e) || 1;
  return sale;
}
