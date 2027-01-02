import { ACORDES, enLaEscala, semitonosDeGrado, type AcordeId, type Golpe, type MusicaDeLaRonda, type PasoDeLaBanda, type PerfilMusica } from "../sonidos/carrera";
import type { RitmoId } from "./elegidos";
import { mesaDelRitmo, tocarPercusion } from "./instrumentos";
import { respira } from "./tambores";

/**
 * De una tabla a lo que toca la banda.
 *
 * Un ritmo es una tabla (`tablas.ts`): filas de texto, una por instrumento, donde cada carácter es un golpe y su fuerza. Este
 * archivo tiene la única función que las convierte en el arreglo que el secuenciador de `src/music.ts` sabe tocar
 * (`perfilDeRitmo`). Es puro: la misma ronda toca lo mismo en cualquier aparato, y nada mira quién gana.
 *
 * El largo de una fila es su división del compás. En un compás de seis por ocho una fila de seis celdas va en corcheas y una de
 * ocho va en dos por cuatro encima, que es justo lo que hace el caporal.
 */

/** Los instrumentos que puede llevar una fila. `rasgueo` y `rasgueo-sube` son la mano que baja y la que sube. */
export type Voz =
  | "bombo" | "redoble" | "platillo" | "matraca" | "cascabel" | "guira" | "guira-larga" | "cajon-grave" | "cajon-agudo" | "aro" | "tambor"
  | "palmas" | "bajo" | "tuba" | "rasgueo" | "rasgueo-sube";

export interface Fila {
  readonly voz: Voz;
  /** Desde qué tensión entra, siempre al empezar un compás. Sin decirlo, suena desde el principio. */
  readonly desde?: number;
  /** Un compás por renglón, y se repiten en orden. `.` es silencio, de `1` a `9` la fuerza en décimos y `*` el golpe entero. */
  readonly compases: readonly string[];
  /** Lo que toca en el último compás de cada ocho, para cerrar la frase. */
  readonly cierre?: string;
  /** Qué nota del acorde toca el bajo o la tuba en cada celda: `r` la raíz, `q` la quinta, `o` la octava. Sin decirlo, la raíz. */
  readonly notas?: readonly string[];
  /** Es un adorno: en un equipo al que le cuesta no suena. */
  readonly adorno?: true;
}

/** Quién canta la melodía. */
export type VozDeMelodia = "cana" | "metal" | "punteo" | "canto";

export interface Melodia {
  readonly voz: VozDeMelodia;
  readonly desde: number;
  /**
   * Los compases de ritmo entre los que elige la ronda, el que empieza la frase y el que le contesta: `x` empieza una nota, `.` la
   * sostiene, `-` calla. Un compás que empieza con `.` sigue la última nota del anterior.
   */
  readonly empieza: readonly string[];
  readonly contesta: readonly string[];
  /** El compás que deja la frase abierta y el que la cierra. */
  readonly abre: string;
  readonly cierra: string;
  /** Entre qué grados de la escala se mueve. */
  readonly registro: readonly [number, number];
  /** Una segunda voz, a tantos grados, desde esta tensión. */
  readonly segunda?: { readonly desde: number; readonly voz: VozDeMelodia; readonly grados: number };
}

export interface Ritmo {
  readonly id: RitmoId;
  readonly compas: "2/4" | "6/8";
  /** Pulsos por minuto: la negra en dos por cuatro, la negra con puntillo en seis por ocho. No cambia en todo el juego. */
  readonly pulso: number;
  readonly filas: readonly Fila[];
  readonly melodia: Melodia;
  /** Las vueltas de ocho acordes entre las que elige la ronda. */
  readonly vueltas: readonly (readonly AcordeId[])[];
  /** Cuánto se sube la banda para quedar en -18 LUFS, que es como suena en la página de escucha: sale de medirla con `scripts/audit-ritmos.mjs`. */
  readonly trim: number;
}

/** Las semicorcheas de un compás y de un pulso. */
export const COMPASES = { "2/4": { compas: 8, pulso: 4 }, "6/8": { compas: 12, pulso: 6 } } as const;

/** Cada cuántos compases cierra una frase. */
export const FRASE = 8;

/* ------------------------------------------------------- lo que elige la ronda */

/** Un azar propio de cada ritmo, sembrado con la ronda. No es el de la sesión de música, que gasta números según el aparato. */
export function azarDeLaRonda(semilla: number, ritmo: string): () => number {
  let s = semilla | 0;
  for (let i = 0; i < ritmo.length; i++) s = Math.imul(s ^ ritmo.charCodeAt(i), 0x01000193);
  return (): number => {
    s = (s + 0x6d2b79f5) | 0;
    let q = Math.imul(s ^ (s >>> 15), 1 | s);
    q = (q + Math.imul(q ^ (q >>> 7), 61 | q)) ^ q;
    return ((q ^ (q >>> 14)) >>> 0) / 4294967296;
  };
}

/** Una nota de la melodía: en qué paso empieza (contado desde el principio de la forma), cuántos dura y qué grado es. */
export interface NotaDeMelodia {
  readonly en: number;
  readonly dura: number;
  readonly grado: number;
}

/** Los grados de la escala (de 0 a 4) que son notas de cada acorde. */
const DEL_ACORDE: Readonly<Record<AcordeId, readonly number[]>> = { AM: [0, 1, 3], C: [1, 3, 4], G: [4, 2], EM: [3, 4] };

const mod = (n: number, m: number): number => ((n % m) + m) % m;

/** La nota del acorde más cercana a un grado, sin salirse del registro. */
function alAcorde(grado: number, acorde: AcordeId, [bajo, alto]: readonly [number, number]): number {
  let mejor = grado, lejos = 99;
  for (let g = bajo; g <= alto; g++) {
    const d = Math.abs(g - grado);
    if (DEL_ACORDE[acorde].includes(mod(g, 5)) && d < lejos) {
      mejor = g;
      lejos = d;
    }
  }
  return mejor;
}

/** La tónica más cercana a un grado, sin salirse del registro. */
function laTonica(grado: number, [bajo, alto]: readonly [number, number]): number {
  const cuales = Array.from({ length: alto - bajo + 1 }, (_, i) => bajo + i).filter((g) => mod(g, 5) === 0);
  return cuales.reduce((a, b) => (Math.abs(b - grado) < Math.abs(a - grado) ? b : a), cuales[0] ?? 0);
}

/**
 * Los acordes y la melodía de una ronda: dos partes de ocho compases. Cada parte dice una frase, la deja abierta, la repite y la
 * cierra en la tónica, que es lo que hace que se pueda tararear. En los pulsos cae una nota del acorde y entre medio se camina.
 */
export function componer(r: Ritmo, semilla: number): { vuelta: AcordeId[]; notas: NotaDeMelodia[] } {
  const azar = azarDeLaRonda(semilla, r.id), { compas: P, pulso } = COMPASES[r.compas], m = r.melodia, [bajo, alto] = m.registro;
  const elige = <T>(de: readonly T[]): T => de[Math.floor(azar() * de.length)] as T;
  const vuelta: AcordeId[] = [], notas: NotaDeMelodia[] = [];
  let grado = Math.round((bajo + alto) / 2);
  for (let parte = 0; parte < 2; parte++) {
    const acordes = elige(r.vueltas);
    const una = elige(m.empieza), otra = elige(m.contesta);
    // Cuánto sube o baja cada nota de los dos primeros compases: la repetición camina igual, y por eso se reconoce.
    const camina = Array.from({ length: 32 }, () => (azar() < 0.72 ? 1 : 2) * (azar() < 0.5 ? -1 : 1));
    const arranca = Math.max(bajo, Math.min(alto, grado + parte));
    [una, otra, una, m.abre, una, otra, una, m.cierra].forEach((celda, c) => {
      const acorde = acordes[c] as AcordeId, paso = P / celda.length, desde = (parte * FRASE + c) * P;
      if (c === 0 || c === 4) grado = arranca;
      let n = c % 2 ? 16 : 0;
      const ligada = celda.search(/[^.]/), ultima = notas.at(-1);
      if (ligada > 0 && ultima) notas[notas.length - 1] = { ...ultima, dura: ultima.dura + ligada * paso };
      for (let i = 0; i < celda.length; i++) {
        if (celda[i] !== "x") continue;
        const donde = i * paso, sigue = celda.slice(i + 1).search(/[x-]/), largo = (sigue < 0 ? celda.length - i : sigue + 1) * paso;
        const mueve = camina[n++ % camina.length] as number;
        if (n % 16 !== 1) grado = grado + mueve > alto || grado + mueve < bajo ? grado - mueve : grado + mueve;
        if (donde % pulso === 0) grado = alAcorde(grado, acorde, m.registro);
        // La última nota de la parte es la tónica.
        if (c === FRASE - 1 && !celda.slice(i + 1).includes("x")) grado = laTonica(grado, m.registro);
        notas.push({ en: desde + donde, dura: largo, grado });
      }
    });
    vuelta.push(...acordes);
  }
  return { vuelta, notas };
}

/* ------------------------------------------------------------- lo que toca la banda */

/** La fuerza de un carácter de una fila, de 0 (silencio) a 1. */
export const fuerza = (c: string | undefined): number => (c === "*" ? 1 : c && c >= "1" && c <= "9" ? Number(c) / 10 : 0);

/** El acorde que tiene esa raíz. */
const acordeDeRaiz = (raiz: number): AcordeId => (Object.keys(ACORDES) as AcordeId[]).find((a) => ACORDES[a].raiz === raiz) ?? "AM";

/** La quinta del acorde, o la octava si la quinta no es de la escala de los efectos (la de mi menor). */
const NOTA: Readonly<Record<string, (raiz: number) => number>> = {
  r: (raiz) => raiz,
  o: (raiz) => raiz + 12,
  q: (raiz) => (enLaEscala(raiz + 7) ? raiz + 7 : raiz + 12),
};

/** Cuánto se sube o se baja un instrumento de la banda de siempre para que en un ritmo se oiga en su lugar. Sale de medir cada uno solo. */
const MEZCLA = { rasgueo: 1.8, palmas: 3, cana: 0.74 } as const;

/** Los golpes de una celda de una fila. `lugar` es cuántos lleva esa fila desde el principio, y `rebota`, si es parte de un redoble. */
function golpesDe(voz: Voz, en: number, v: number, raiz: number, dura: number, lugar: number, rebota: boolean): Golpe[] {
  const t = en + respira(voz, lugar);
  switch (voz) {
    case "palmas": return [{ k: "palmas", t, v: v * MEZCLA.palmas }];
    case "bajo": return [{ k: "bajo", t, semis: raiz, v }];
    // Una octava arriba del bajo: la tuba se tiene que oír en el parlante de un proyector.
    case "tuba": return [{ k: "metal", t, semis: raiz + 12, dur: dura, pan: 0, v }];
    case "rasgueo": return [{ k: "charango", t, acorde: acordeDeRaiz(raiz), abajo: true, v: v * MEZCLA.rasgueo }];
    case "rasgueo-sube": return [{ k: "charango", t, acorde: acordeDeRaiz(raiz), abajo: false, v: v * MEZCLA.rasgueo }];
    default: return [{ k: "percusion", t, de: voz, v, lugar, ...(rebota ? { rebota } : {}) }];
  }
}

const cantar = (voz: VozDeMelodia, t: number, grado: number, dur: number, pan: number, v: number): Golpe =>
  voz === "cana" ? { k: "zampona", t, grado, dur, pan, v: v * MEZCLA.cana } : voz === "punteo" ? { k: "cuerda", t, semis: semitonosDeGrado(grado), v } : { k: voz, t, semis: semitonosDeGrado(grado), dur, pan, v };

/** Qué toca una fila en un compás: el del renglón que le toca, o el del cierre de la frase. */
const celdasDe = (f: Pick<Fila, "compases" | "cierre">, compas: number): string => (compas % FRASE === FRASE - 1 && f.cierre ? f.cierre : (f.compases[compas % f.compases.length] as string));

/**
 * Cuántos golpes lleva una fila antes de cada celda, desde el principio del juego. Sale solo de la tabla: no cambia si el instrumento entró
 * tarde ni si hubo un silencio, y por eso en todos los aparatos suena la misma variante.
 */
export function lugaresDe(f: Pick<Fila, "compases" | "cierre">): (compas: number, celda: number) => number {
  const vuelta = FRASE * f.compases.length, antes = [0];
  const cuantos = (c: string): number => [...c].filter((x) => fuerza(x) > 0).length;
  for (let c = 0; c < vuelta; c++) antes.push((antes[c] as number) + cuantos(celdasDe(f, c)));
  return (compas, celda) => Math.floor(compas / vuelta) * (antes[vuelta] as number) + (antes[compas % vuelta] as number) + cuantos(celdasDe(f, compas).slice(0, celda));
}

/** Un redoble: tres golpes o más, uno detrás de otro, en el cierre de una frase. */
export const esRedoble = (f: Pick<Fila, "cierre"> & { voz: string }, fila: string, i: number): boolean => f.voz === "redoble" && fila === f.cierre && [i - 2, i - 1, i].some((a) => a >= 0 && [0, 1, 2].every((k) => fuerza(fila[a + k]) > 0));

/**
 * El pulso que no para nunca, debajo de todo: semillas, o los mismos cascabeles si el ritmo ya los lleva. Con la tensión se llena de golpes
 * más chicos en vez de sonar más fuerte. Y la cama, que entra un poco después de la melodía, salvo donde se canta solo con tambores.
 */
export const PULSO = { "2/4": { suelto: "5.4.5.4.", lleno: "53435343" }, "6/8": { suelto: "5.4.4.5.4.4.", lleno: "534343534343" } } as const;
export const SE_LLENA = 0.6;
const LA_CAMA = 0.3;

/** Lo que toca un ritmo en una ronda: sus acordes y, para cada semicorchea, los golpes de la banda. */
export function deLaRonda(r: Ritmo, semilla: number): MusicaDeLaRonda {
  const { vuelta, notas } = componer(r, semilla), P = COMPASES[r.compas].compas, forma = vuelta.length * P, m = r.melodia;
  const { pulso } = COMPASES[r.compas], filas = r.filas.map((f) => ({ f, lugar: lugaresDe(f) }));
  const deFondo = r.filas.some((f) => f.voz === "cascabel") ? "cascabel" : "semillas";
  const porPaso = new Map<number, NotaDeMelodia[]>();
  for (const n of notas) porPaso.set(Math.floor(n.en), [...(porPaso.get(Math.floor(n.en)) ?? []), n]);

  const paso = ({ nivel, paso: van, dura, raiz, gracia }: PasoDeLaBanda): Golpe[] => {
    const sale: Golpe[] = [], en = van % P, compas = Math.floor(van / P);
    for (const { f, lugar } of filas) {
      if (nivel < (f.desde ?? 0) || (f.adorno && gracia >= 0.5)) continue;
      const cual = compas % f.compases.length, fila = celdasDe(f, compas), celda = P / fila.length;
      for (let i = Math.ceil(en / celda - 1e-9); i * celda < en + 1 - 1e-9; i++) {
        const v = fuerza(fila[i]);
        if (!v) continue;
        const calla = fila.slice(i + 1).search(/[^.]/), largo = (calla < 0 ? fila.length - i : calla + 1) * celda * dura * 0.86;
        const nota = NOTA[f.notas?.[cual % f.notas.length]?.[i] ?? "r"] ?? NOTA["r"]!;
        sale.push(...golpesDe(f.voz, (i * celda - en) * dura, v, nota(raiz), largo, lugar(compas, i), esRedoble(f, fila, i)));
      }
    }
    const llena = nivel >= SE_LLENA && gracia < 0.5, fondo = fuerza(PULSO[r.compas][llena ? "lleno" : "suelto"][en]), van2 = llena ? van : van / 2;
    if (fondo) sale.push({ k: "percusion", t: respira(deFondo, van2), de: deFondo, v: fondo, lugar: van2 });
    if (nivel >= LA_CAMA && gracia < 0.5 && en % pulso === 0 && m.voz !== "canto") sale.push({ k: "cama", t: respira("cama", van), dur: pulso * dura * 0.94, v: 1 });
    if (nivel >= m.desde) for (const n of porPaso.get(van % forma) ?? []) {
      const t = (n.en - (van % forma)) * dura + respira("canto", n.en), dur = n.dura * dura * 0.92, lado = compas % 2 ? 0.35 : -0.35;
      sale.push(cantar(m.voz, t, n.grado, dur, lado, 0.9));
      if (m.segunda && nivel >= m.segunda.desde && gracia < 0.5) sale.push(cantar(m.segunda.voz, t, n.grado + m.segunda.grados, dur, -lado, 0.5));
    }
    return sale;
  };
  return { vuelta, paso };
}

/** Cuánto baja un ritmo dentro de un juego para quedar a la altura de la música de hoy y no tapar los efectos ni el relato. Lo mide `scripts/audit-ritmos.mjs`. */
export const EN_UN_JUEGO = 0.26;

/** El arreglo de un ritmo para el secuenciador (`PerfilMusica`). El pulso es uno solo: lo que crece con la tensión son las capas. */
export function perfilDeRitmo(r: Ritmo): PerfilMusica {
  const { compas, pulso } = COMPASES[r.compas];
  return {
    bpm: [r.pulso, r.pulso, r.pulso],
    umbrales: [0.3, 0.62],
    capas: { bombo: 0, bajo: 0, charango: 0, zampona: 0, caja: 0, palmas: 0 },
    charango: "huayno",
    zamponaDesde: 1,
    trim: r.trim * EN_UN_JUEGO,
    vueltas: [],
    pasosPorCompas: compas,
    pasosPorPulso: pulso,
    deLaRonda: (semilla) => deLaRonda(r, semilla),
    percusion: tocarPercusion,
    mesa: mesaDelRitmo,
  };
}

/** Los golpes de unos compases, en orden y con su paso: la partitura que miran las pruebas y el auditor. */
export function partituraDe(r: Ritmo, semilla: number, compases: number, nivel: (compas: number) => number): { paso: number; golpe: Golpe }[] {
  const { vuelta, paso } = deLaRonda(r, semilla), { compas: P, pulso } = COMPASES[r.compas], dura = 60 / r.pulso / pulso;
  return Array.from({ length: compases * P }, (_, n) => {
    const c = Math.floor(n / P), a = ACORDES[vuelta[c % vuelta.length] as AcordeId];
    return paso({ nivel: nivel(c), paso: n, dura, raiz: a.raiz, cuerdas: a.cuerdas, motivo: [], gracia: 0 }).map((golpe) => ({ paso: n, golpe }));
  }).flat();
}
