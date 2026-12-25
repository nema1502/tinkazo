import { montaje } from "../tres/guajojo-3d";
import { entradaVacia } from "../tres/guajojo-3d-mapa";
import { cuantas, type ArmarLargada } from "./tipos";

/** La largada del Guajojó: la noche recién empieza en el curichi. Cada quien está en su hoja con la vela prendida, y el ave mira. */

export const TOPE_GUAJOJO = 12;

/** Quiénes esperan cuando la lista está vacía. */
const DE_MUESTRA: readonly string[] = ["Ana", "Beto", "Nora", "Iván", "Lucía", "Tomás", "Rosa", "Hugo", "Elena", "Pablo", "Carla", "Diego"];

/** Dónde espera la persona `i` de `n`, de lado a lado (de -1 a 1): en el orden de la lista. */
export const lugarEnElAgua = (i: number, n: number): number => (n < 2 ? 0 : -0.84 + (1.68 * i) / (n - 1));

/** Lo que puede subir una cabeza cuando la persona respira o su hoja se mece, contra su alto: el nombre se apoya arriba de eso. */
export const RESPIRA = 0.04;

/** Cuánto se espera, en segundos, desde la última letra hasta cambiar a la persona. */
export const DEJA_DE_ESCRIBIR = 0.5;

/** Cuánto abre los ojos el ave: abiertos, con un parpadeo lento cada cuatro segundos. */
export function ojosDelAve(t: number): number {
  const u = t % 4.3;
  return u < 0.34 ? 0.95 * (1 - Math.sin((Math.PI * u) / 0.34)) : 0.95;
}

export const largada: ArmarLargada = (o) => {
  const n = cuantas(o.personas, TOPE_GUAJOJO);
  const vista = montaje(o.caja.canvas, { tema: o.tema, auditar: false, caja: o.caja });
  if (!vista) return null;
  const deQuienes = (nombres: readonly string[] | undefined): readonly string[] => (o.personas < 2 ? DE_MUESTRA : (nombres ?? DE_MUESTRA));
  const e = entradaVacia(n, Array.from({ length: n }, (_, i) => o.colores[i % o.colores.length] ?? 0xe93d9c), deQuienes(o.nombres));
  e.llegada = e.gente.map((_, i) => lugarEnElAgua(i, n));
  e.gente.forEach((p, i) => (p.x = lugarEnElAgua(i, n)));
  // Los nombres que llegan esperan a que se deje de escribir: cada letra es otra persona, y su muñeco se moldea.
  let cambian: readonly string[] | null = null, desde: number | null = null;
  return {
    figuras: n,
    cuadro(t, w, h, zona) {
      if (cambian && t - (desde ??= t) >= DEJA_DE_ESCRIBIR) {
        e.nombres = cambian;
        cambian = null;
      }
      e.ojos = ojosDelAve(t);
      // La mirada pasea de lado a lado sin quedarse en nadie.
      e.pupila = 0.7 * Math.sin(t * 0.8);
      e.zona = { ...zona };
      // La cámara no se mueve: la hora del momento es fija, y lo demás respira con `t`.
      Object.assign(e, { t: t + 10, w, h });
      vista.frame(e);
    },
    cabeza: (i) => {
      const p = vista.pantallaDe(i);
      return p && { ...p, y: p.y - p.alto * RESPIRA };
    },
    lugar: (i) => vista.pantallaDe(i),
    gente: (nombres) => {
      cambian = deQuienes(nombres);
      desde = null;
      // En la escena quieta de un celular la hora puede no correr. Ahí ya se esperó a que se deje de escribir (`en-vivo.ts`).
      if (o.caja.quieta) {
        e.nombres = cambian;
        cambian = null;
      }
    },
    falta: () => e.falta,
    enCalma: (t) => ojosDelAve(t) >= 0.95,
    soltar: () => vista.destruir(),
  };
};
