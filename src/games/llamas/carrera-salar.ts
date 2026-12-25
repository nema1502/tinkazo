import { hash } from "../tres/ids";
import type { LuzCarrera } from "./carrera-luz";

/**
 * La carrera de noche en el Salar de Uyuni, en lo que no necesita three.js ni PixiJS: sus colores y dónde va cada cosa que se mueve. Hay una capa
 * fina de agua que refleja el cielo entero, cada llama lleva su farolito y la meta es un arco de luces.
 *
 * Es decoración: no lee el plan ni toca los tiempos. Lo que parece azar sale de un número y de la hora del juego, y se repite cuadro por cuadro.
 */

/** De noche en los dos temas de la página. Azul profundo, y todo lo cálido sale de una llama o de una vela. */
export const LUZ_SALAR: LuzCarrera = {
  tema: "oscuro",
  franjas: [0x070b2b, 0x0b1440, 0x122058, 0x1b3172, 0x28498c, 0x3a679f],
  horizonte: 0x2b4f94,
  sol: { color: 0xf2f4ff, alfa: 1, x: 0.8, y: 0.16, halo: false },
  cerros: [0x15204f, 0x101840],
  nieve: false,
  terreno: { corral: 0x24326c, cuesta: 0x2b3a75, barro: 0x182455, piedras: 0x2f407c, viento: 0x22336f, recta: 0x1c2a66 },
  acento: { corral: 0x7f93d6, cuesta: 0x9fb2ea, barro: 0x4a62b4, piedras: 0xb9c7f0, viento: 0x8fb4ff, recta: 0xffc27a },
  charco: 0x16225a,
  agua: 0x4466b4,
  // La luna viene de atrás y de la izquierda: le hace un filo de luz a cada una y las despega del agua.
  hemi: { cielo: 0xb4c3ff, suelo: 0x6274bc, fuerza: 1.3 },
  luzSol: { color: 0xe4eaff, fuerza: 2, desde: [-40, 56, 34] },
  tribuna: [0xb9c6ea, 0xa3b2de],
  fichaAlfa: 0.9,
  fichaEchadaAlfa: 0.95,
};

/** Lo que el relator dice distinto. El Salar es llano: ahí no hay cuesta, hay sal dura, y el lodo es sal mojada. */
export const TEXTOS_SALAR = { es: { carCuesta: "la sal dura", carBarro: "la sal mojada" }, en: { carCuesta: "the hard salt", carBarro: "the wet salt" } } as const;

/** Las luces que cuelgan y las del arco: ámbar, oro y blanco tibio, como las de una fiesta de pueblo. Nunca una tira de colores. */
export const LUCES_DE_NOCHE = [0xffb65c, 0xffd08a, 0xffe7bd] as const;
export const luzDeNoche = (i: number): number => LUCES_DE_NOCHE[((i % 3) + 3) % 3] as number;

const tope = (v: number): number => Math.max(0, Math.min(1, v));
const suave = (v: number): number => tope(v) * tope(v) * (3 - 2 * tope(v));

/** Cuántas ondas lleva cada llama que corre, y cuántas veces por ciclo de paso toca el agua. */
export const ONDAS_POR_LLAMA = 5;
const TOQUES = 2;

export interface Onda {
  /** Cuánto quedó atrás de la llama, en ciclos de paso, y su edad de 0 a 1. */
  atras: number;
  edad: number;
  fuerza: number;
  /** De qué lado del cuerpo pisó. */
  lado: 1 | -1;
}

/**
 * Las ondas que una llama dejó en el agua. Cada una se queda donde pisó, y crece y se apaga mientras ella sigue de largo: sale de por dónde va en su
 * paso y de nada más. Parada, de a una y suaves, donde está. `cuantas` son
 * las que quedan a la vista detrás de cada una: en un aparato justo, menos.
 */
export function ondasDe(fase: number, velocidad: number, t: number, persona: number, cuantas = ONDAS_POR_LLAMA): Onda[] {
  const corre = suave((velocidad - 0.15) / 0.5), lista: Onda[] = [];
  for (let k = 0; k < cuantas; k++) {
    const toque = Math.floor(fase * TOQUES) - k, atras = fase - toque / TOQUES, edad = atras / (cuantas / TOQUES);
    if (edad >= 0 && edad < 1 && corre > 0.01) lista.push({ atras, edad, fuerza: corre * (1 - edad) * suave(edad * 9), lado: toque % 2 ? 1 : -1 });
  }
  if (corre < 0.99) {
    const vuelta = t / 3.4 + hash(persona, 401), edad = vuelta - Math.floor(vuelta);
    lista.push({ atras: 0, edad, fuerza: 0.4 * (1 - corre) * (1 - edad) * suave(edad * 5), lado: 1 });
  }
  return lista;
}

/** Cada cuánto cruza una estrella fugaz y cuánto tarda, en segundos. */
const CADA_FUGAZ = 11, TARDA_FUGAZ = 0.9;
/** La estrella fugaz de este momento, si hay una: de dónde sale, en medias pantallas desde el horizonte, hacia qué lado va y cuánto lleva, de 0 a 1. */
export function fugazEn(t: number): { x: number; y: number; lado: 1 | -1; va: number } | null {
  const cual = Math.floor(t / CADA_FUGAZ), va = (t - cual * CADA_FUGAZ) / TARDA_FUGAZ;
  return va < 1 ? { x: (hash(cual, 471) - 0.5) * 2.4, y: 0.55 + 0.7 * hash(cual, 472), lado: hash(cual, 473) > 0.5 ? 1 : -1, va } : null;
}

export interface FarolDePapel { x: number; y: number; z: number; gira: number; tam: number; brilla: number }
/** Cuánto tarda un farol en subir hasta perderse, en segundos, y en cuánto tiempo se sueltan todos. */
export const SUBE_UN_FAROL = 26, SE_SUELTAN = 7;

/**
 * Los faroles de papel de la fiesta, `tau` segundos después del golpe y en altos de persona desde donde está quien ganó. Salen del agua a los costados y
 * atrás, nunca entre la cámara y la gente, y suben despacio. Cuando uno se pierde arriba, sale otro.
 * `aspecto` es cuánto más ancha que alta es la pantalla: en un celular parado salen más juntos, que si no quedaban casi todos afuera.
 */
export function farolDePapel(i: number, tau: number, aspecto = 16 / 9): FarolDePapel | null {
  const sale = 0.25 + SE_SUELTAN * hash(i, 411) ** 1.4, vive = tau - sale;
  if (vive < 0) return null;
  const k = (vive % SUBE_UN_FAROL) / SUBE_UN_FAROL, lado = i % 2 ? 1 : -1, cerca = hash(i, 412);
  // Los de más adelante van más al costado: así nadie queda detrás de uno.
  const z = -5 - 17 * cerca, x = lado * (1.2 + (7 + 11 * cerca) * hash(i, 413)) * (0.8 + 0.5 * cerca) * Math.max(0.36, Math.min(1, aspecto / 1.5));
  return {
    x: x + 0.5 * Math.sin(vive * 0.35 + i), z: z + 0.35 * Math.sin(vive * 0.27 + i * 2),
    y: 0.25 + 13 * k ** 1.15, gira: vive * 0.25 + i,
    tam: 0.42 * (0.75 + 0.5 * hash(i, 414)) * suave(vive * 1.2),
    brilla: (0.86 + 0.14 * Math.sin(vive * 2.1 + i * 1.7)) * (1 - suave((k - 0.82) / 0.18)),
  };
}
