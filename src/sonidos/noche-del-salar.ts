import { IDENTIDADES, perfilDeIdentidad, type IdentidadDelJuego } from "../music";
import { semitonosDeGrado, type Golpe, type PasoDeLaBanda, type PerfilMusica } from "./carrera";
import { registrarMusica } from "./carrera-eleccion";

/**
 * La música de la carrera de noche en el Salar: un charango punteado con la yema, la zampoña que contesta desde lejos y un bombo que se oye del otro
 * lado del agua y llega en la recta.
 *
 * Son los mismos instrumentos y la misma tensión que en la carrera de siempre: la largada, los adelantamientos, el silencio de antes, el golpe y el
 * festejo caen en el mismo momento, porque los manda el show. Acá está solo qué toca la banda en cada semicorchea. Es puro, y con notas de la
 * pentatónica de la menor, que nunca choca con los efectos.
 *
 * Baja con la edición (`games/llamas/carrera-salar-edicion.ts`) y se registra sola: los demás juegos no la conocen.
 */

const c01 = (v: number): number => Math.max(0, Math.min(1, v));
/** Dónde cambia de la largada al grupo y del grupo a la recta: los mismos dos escalones en que apura el pulso. */
const [GRUPO, RECTA] = (IDENTIDADES["salar"] as IdentidadDelJuego).umbrales;
/** Lo que dura una frase de zampoña a la mitad de velocidad, y cuándo entra la primera, en compases: la noche empieza con el charango solo. */
const FRASE = 4, ENTRA = 2;

/** De qué tan lejos llega el bombo: del otro lado del agua en la largada, al lado en la recta. */
export const lejosDelBombo = (nivel: number): number => 1 - 0.95 * c01((nivel - 0.25) / 0.6);

/** Cuántos pasos dura una nota del motivo: hasta la que sigue, y cuatro como mucho. */
function largoEn(motivo: readonly number[], i: number): number {
  let n = 1;
  while (n < 4 && (motivo[(i + n) % motivo.length] as number) < 0) n++;
  return n;
}

export function pasoDeNoche({ nivel, paso, dura, raiz, cuerdas, motivo, gracia }: PasoDeLaBanda): Golpe[] {
  const sale: Golpe[] = [], en = paso % 8, compas = Math.floor(paso / 8), recta = nivel >= RECTA, grupo = nivel >= GRUPO;
  const cuerda = (cual: number, v: number, t = 0): void => void sale.push({ k: "cuerda", t, semis: cuerdas[cual % cuerdas.length] as number, v });

  // El charango: tres notas sueltas por compás, después un arpegio que no para, y en la recta el rasgueo del huayño, siempre con la yema.
  if (recta) {
    const v = [0.62, 0, 0.4, 0.32][en % 4] as number;
    if (v) cuerdas.forEach((_, i) => cuerda(en % 4 === 3 ? cuerdas.length - 1 - i : i, v, i * 0.012));
    else if (gracia < 0.5) cuerda(3 + (en >> 2), 0.5);
  } else if (grupo) {
    if (en % 2 === 0) cuerda(([[0, 2, 3, 1], [0, 3, 4, 2]][compas % 2] as number[])[en >> 1] as number, en === 0 ? 1 : 0.78);
  } else {
    const cual = [0, 3, 6].indexOf(en);
    if (cual >= 0) cuerda(([[0, 2, 4], [1, 3, 2]][compas % 2] as number[])[cual] as number, cual === 0 ? 1 : 0.8);
  }

  // Un aire que sostiene el acorde, muy abajo: la nota de la raíz, dos octavas arriba del bajo.
  if (en === 0 && gracia < 0.75) sale.push({ k: "zampona", t: 0, grado: gradoDe(raiz + 24), dur: 7.6 * dura, pan: 0, v: grupo ? 0.2 : 0.26 });

  // La zampoña: el motivo de la ronda a la mitad de velocidad y una octava abajo, repartido entre dos cañas. En la largada canta una frase y deja
  // pasar otra. En la recta va a su velocidad y sube.
  if (recta) {
    const i = paso % motivo.length, d = motivo[i] as number;
    if (d >= 0) {
      const dur = largoEn(motivo, i) * dura, pan = (paso >> 1) % 2 ? 0.45 : -0.45;
      sale.push({ k: "zampona", t: 0, grado: d, dur, pan, v: 0.85 });
      if (gracia < 0.5) sale.push({ k: "zampona", t: 0, grado: d - 5, dur, pan: -pan, v: 0.4 });
    }
  } else {
    const va = compas - ENTRA, i = (((va % FRASE) * 8 + en) >> 1) % motivo.length, d = motivo[i] as number;
    if (va >= 0 && en % 2 === 0 && d >= 0 && (grupo || Math.floor(va / FRASE) % 2 === 0)) {
      sale.push({ k: "zampona", t: 0, grado: d - 5, dur: 2 * largoEn(motivo, i) * dura, pan: i % 4 < 2 ? -0.5 : 0.5, v: grupo ? 0.72 : 0.6 });
    }
  }

  // El bombo: un golpe cada dos compases, uno por compás y, en la recta, el huayño entero.
  const lejos = lejosDelBombo(nivel), crece = c01((nivel - RECTA) / (1 - RECTA));
  if (en === 0 && (grupo || compas % 2 === 0)) sale.push({ k: "bombo", t: 0, v: (recta ? 0.8 : 0.72) + 0.4 * crece, lejos });
  if (en === 6 && grupo) sale.push({ k: "bombo", t: 0, v: recta ? 0.55 : 0.4, lejos });
  if (en === 4 && recta) sale.push({ k: "bombo", t: 0, v: 0.45 + 0.25 * crece, lejos });
  if (nivel > 0.22 && (en === 0 || (recta && en === 6))) sale.push({ k: "bajo", t: 0, semis: raiz, v: recta ? 0.75 : 0.5 });
  // Cerca de la meta, la gente.
  if (nivel > 0.75 && en === 4 && gracia < 0.5) sale.push({ k: "palmas", t: 0, v: 0.35 });
  return sale;
}

/** El grado de la escala (`semitonosDeGrado`) que da esa nota. Las raíces de los cuatro acordes son todas de la escala. */
function gradoDe(semis: number): number {
  let g = -12;
  while (g < 12 && semitonosDeGrado(g) < semis) g++;
  return g;
}

/** `trim`: el volumen con el que suena tan fuerte como la carrera de siempre, medido con las mismas rondas. */
export const MUSICA_DEL_SALAR: PerfilMusica = { ...perfilDeIdentidad(IDENTIDADES["salar"] as IdentidadDelJuego), trim: 0.85, paso: pasoDeNoche };

registrarMusica("salar", MUSICA_DEL_SALAR);
