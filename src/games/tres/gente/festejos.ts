/**
 * Cómo festeja quien gana, si eligió su festejo: siempre con el premio en alto, y además salta, baila o zapatea. Cambia solo las piernas y
 * el cuerpo entero: los brazos y la cabeza quedan como en la pose, así el premio no se cae ni le pasa por la cara.
 */
import type { Postura } from "./poses";
import { suave } from "./malla";

type Pierna = Postura["piernas"][number];
/** Una pierna que sube la rodilla: `k`, de 0 a 1, cuánto. */
const rodilla = (k: number, afuera: number): Pierna => [[afuera + 0.12 * k, -1, 0.05 + 0.75 * k], [0.12, -1, -0.62 * k]];
/** Un pie y después el otro: cada uno sube cuando `w` va para su lado. */
const pasos = (p: Postura, w: number, alto: number, blando: number): void => {
  const pie = (l: number): Pierna => { const k = Math.max(0, l * w) ** blando; return rodilla(alto * k, 0.15 + 0.3 * k); };
  p.piernas = [pie(1), pie(-1)];
};
const FESTEJOS: Readonly<Record<string, (p: Postura, t: number) => void>> = {
  saltos(p, t) {
    // Junta impulso, salta con las piernas recogidas y cae blando.
    const fase = (t * 1.25) % 1, aire = fase < 0.58 ? Math.sin((fase / 0.58) * Math.PI) : 0, pisa = suave(0.58, 0.72, fase) * suave(1, 0.82, fase);
    p.y += 7 * aire;
    p.estira += 0.04 * aire - 0.07 * pisa;
    p.piernas = [rodilla(0.55 * aire, 0.2), rodilla(0.3 * aire, 0.2)];
  },
  baile(p, t) {
    // De un lado al otro, con un pasito en cada tiempo.
    const w = Math.sin(t * 4.4);
    p.cuerpo = [p.cuerpo[0], p.cuerpo[1] + 0.3 * Math.sin(t * 2.2), p.cuerpo[2] - 0.09 * w];
    p.y += 1.1 * Math.abs(w);
    pasos(p, w, 0.6, 1.4);
  },
  zapateo(p, t) {
    // Los pies golpean rápido, uno y otro, casi en el lugar.
    const w = Math.sin(t * 13);
    p.cuerpo = [p.cuerpo[0], p.cuerpo[1] + 0.16 * Math.sin(t * 1.6), p.cuerpo[2]];
    p.y += 0.7 * Math.abs(w);
    pasos(p, w, 1, 1);
  },
};
/** Suma el festejo elegido a la postura de quien gana. El que es solo el premio en alto no suma nada. */
export const festejar = (p: Postura, cual: string | undefined, t: number): void => FESTEJOS[cual ?? ""]?.(p, t);
