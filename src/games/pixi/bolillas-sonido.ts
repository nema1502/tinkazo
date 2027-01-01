import type { Datos } from "./bolillas-plan";
import type { Categoria, Timbre } from "./kit/sonido";

/**
 * Bolillas: el sonido de los tiros, puro.
 *
 * La escena pregunta, en cada cuadro, qué toca sonar a esta hora del plan. Cada tiro tiene el ¡tink! del dedo y lo que pasa después: el
 * clic fuerte de vidrio contra vidrio si saca a la otra, el roce si apenas la toca, el golpe seco en la tierra si entra al hoyo o si queda
 * afuera. Quien se va recoge la suya y suena una nota, cada una un escalón más arriba, y con el golpe suenan todas juntas. En el final las
 * dos ruedan por el borde, cada vez más despacio, y hay silencio antes de que una caiga. Nada de esto dice quién gana.
 *
 * Todo es cosmético y pasa por la voz del kit (`k.sonido`), que nace muda cuando el estadio está en silencio. Sin audio y sin DOM: se prueba
 * en Node (`bolillas-sonido.test.ts`). Cada evento lleva su clave única y sale con los grados y volúmenes de la casa (`problemasDeTono`).
 */

/** Cuánto vive un evento, en segundos del juego: la escena lo suena una sola vez, la primera vez que lo ve. */
export const VENTANA = 0.25;

/** Un sonido que la escena pasa a la voz del estadio. */
export interface EventoSonoro {
  clave: string;
  grado: number;
  cat: Categoria;
  timbre?: Timbre;
  vol?: number;
  dur?: number;
  /** Cuánto esperarlo, en milisegundos reales: el eco del cristal llega apenas después. */
  retrasoMs?: number;
}

/** El dedo que resbala sobre el pulgar y larga la bolilla. */
const TINK = { grado: 17, cat: "evento" as const, timbre: "triangle" as const, vol: 0.06, dur: 0.05 };
/** El clic de vidrio contra vidrio: agudo, corto, y se oye de verdad en un teléfono. */
const CLINK = { grado: 18, cat: "climax" as const, timbre: "square" as const, vol: 0.12, dur: 0.06 };
/** El brillo de la chispa, apenas después del clic, y su eco, más bajo: suena a lugar abierto y no a reloj. */
const BRILLO = { grado: 20, cat: "climax" as const, timbre: "sawtooth" as const, vol: 0.12, dur: 0.045, retrasoMs: 22 };
const ECO = { grado: 13, cat: "evento" as const, timbre: "square" as const, vol: 0.05, dur: 0.05, retrasoMs: 55 };
/** El golpe grave del choque: lo que hace sentir el peso. */
const GOLPE = { grado: 2, cat: "climax" as const, timbre: "sine" as const, vol: 0.12, dur: 0.14 };
/** El golpe seco en la tierra. */
const TIERRA = { grado: 2, cat: "fondo" as const, timbre: "sine" as const, vol: 0.03, dur: 0.09 };

/** La nota de quien se va, la del número `k`. Con el golpe suenan todas juntas, en escalera. */
export const gradoDe = (k: number): number => Math.min(20, 6 + k);
const notaDe = (k: number) => ({ grado: gradoDe(k), cat: "evento" as const, timbre: "sine" as const, vol: 0.045, dur: 0.5 });

/** Cuántos golpecitos da el rodar por el borde, y lo que se calla antes de que una caiga, en segundos de verdad. */
const VUELTAS = 9;
export const SILENCIO = 0.3;
/** En una tanda tiran muchos a la vez: suenan estos, uno atrás del otro. */
const EN_TANDA = 5;

/** Todos los sonidos de la ronda, con la hora de cada uno. El mismo plan da siempre la misma lista. */
export function sonidosDe(d: Pick<Datos, "tiros" | "tandas" | "final" | "E">): { t: number; ev: EventoSonoro }[] {
  const out: { t: number; ev: EventoSonoro }[] = [], suena = (t: number, clave: string, como: Omit<EventoSonoro, "clave">): void => void out.push({ t, ev: { clave, ...como } });
  let seFueron = 0;
  d.tandas.forEach((y, k) => {
    const son = Math.min(EN_TANDA, y.gente.length);
    for (let i = 0; i < son; i++) {
      suena(y.tTira + 0.05 * i * d.E, `tanda:${k}:${i}`, { ...TINK, grado: 15 + i });
      suena(y.t - 0.04 * (son - i) * d.E, `caen:${k}:${i}`, TIERRA);
    }
    suena(y.t + 0.3 * d.E, `nota:${seFueron}`, notaDe(seFueron));
    seFueron++;
  });
  d.tiros.forEach((x, i) => {
    suena(x.tTira, `tink:${i}`, TINK);
    if (x.como === "saca" || x.como === "vueltas") {
      suena(x.t, `choque:${i}`, CLINK);
      suena(x.t, `golpe:${i}`, GOLPE);
      suena(x.t, `brillo:${i}`, BRILLO);
      suena(x.t, `eco:${i}`, ECO);
    } else {
      if (x.como === "refilon") suena(x.t, `roce:${i}`, { ...TINK, grado: 19 });
      if (x.como === "pica") suena(x.t - 0.06 * d.E, `piedra:${i}`, { ...TINK, grado: 12 });
      suena(x.t, `tierra:${i}`, TIERRA);
    }
    if (x.seVa >= 0) {
      suena(x.t + 0.5 * d.E, `nota:${seFueron}`, notaDe(seFueron));
      seFueron++;
    }
  });
  // Las que dan vueltas: un toque por vuelta, cada vez más espaciados y más bajos.
  const { t, tCae } = d.final, desde = t + 0.45 * d.E, hasta = tCae - SILENCIO * d.E - 0.05 * d.E;
  for (let j = 0; j < VUELTAS; j++) suena(desde + (hasta - desde) * (1 - (1 - j / VUELTAS) ** 0.6), `borde:${j}`, { grado: 15 - j, cat: "evento", timbre: "triangle", vol: 0.045, dur: 0.04 });
  suena(tCae + 0.36 * d.E, "cae", GOLPE);
  return out.sort((a, b) => a.t - b.t);
}

/** Cuántos se fueron en la ronda, para la escalera del golpe. */
export const cuantasNotas = (d: Pick<Datos, "tiros" | "tandas">): number => d.tandas.length + d.tiros.filter((x) => x.seVa >= 0).length;

const listas = new WeakMap<object, ReturnType<typeof sonidosDe>>();
/** Lo que toca sonar en el segundo `t`. Con el estadio mudo, nada. */
export function eventosDe(d: Datos, t: number, suena: boolean): EventoSonoro[] {
  if (!suena) return [];
  let xs = listas.get(d);
  if (!xs) listas.set(d, (xs = sonidosDe(d)));
  return xs.filter((x) => t >= x.t && t < x.t + VENTANA).map((x) => x.ev);
}
