/** Las letras grandes: con cuerpo, y con peso. Llegan de muy cerca, pegan, se aplastan y se asientan. */

import { grafemas } from "../games/nombres";
import { RENGLON, type Acomodado } from "./letra";
import { COLOR, entre01, FUENTE_DE, medidor } from "./lienzo";
import type { Pincel } from "./tipos";

export interface Letrero {
  readonly color?: string;
  /** El costado de las letras. */
  readonly canto?: string;
  readonly al?: "left" | "center";
  /** Cuánto se inclina, en radianes. */
  readonly giro?: number;
}

/** Cuánto mide algo que pega en el segundo 0: viene grande, se pasa un poco y vuelve. */
export function pega(t: number): number {
  if (t < 0) return 0;
  const llega = 0.1;
  if (t < llega) return 1 + 1.5 * (1 - t / llega) ** 2;
  const k = t - llega;
  return 1 - 0.13 * Math.exp(-13 * k) * Math.cos(k * 34);
}

/** Un renglón con cuerpo, apoyado en `y`. Sin borde claro ni sombra borrosa: el costado son letras corridas. */
export function conCuerpo(c: Pincel, texto: string, x: number, y: number, px: number, { color = COLOR.crema, canto = COLOR.moradoOscuro, al = "center" }: Letrero = {}): void {
  c.font = FUENTE_DE(px);
  c.textAlign = al;
  c.textBaseline = "alphabetic";
  c.lineJoin = "round";
  const grosor = Math.max(3, Math.round(px * 0.085));
  c.strokeStyle = c.fillStyle = COLOR.noche;
  c.lineWidth = px * 0.17;
  c.strokeText(texto, x, y);
  c.strokeText(texto, x, y + grosor);
  c.fillStyle = canto;
  for (let i = grosor; i > 0; i -= 2) c.fillText(texto, x, y + i);
  c.fillStyle = color;
  c.fillText(texto, x, y);
}

/** Un renglón que pega en el segundo 0 de `t`. Antes no se ve. */
export function golpeDeLetra(c: Pincel, texto: string, x: number, y: number, px: number, t: number, como: Letrero = {}): void {
  const e = pega(t);
  if (e <= 0) return;
  c.save();
  c.translate(x, y - px * 0.34);
  c.rotate(como.giro ?? 0);
  c.scale(e, e);
  c.globalAlpha = entre01(0.3 + t / 0.06);
  conCuerpo(c, texto, 0, px * 0.34, px, como);
  c.restore();
}

/** Solo el contorno, quieto: lo que todavía no pegó. */
export function contorno(c: Pincel, texto: string, x: number, y: number, px: number, alfa: number, giro = 0): void {
  c.save();
  c.translate(x, y - px * 0.34);
  c.rotate(giro);
  c.globalAlpha = alfa;
  c.font = FUENTE_DE(px);
  c.textAlign = "center";
  c.textBaseline = "alphabetic";
  c.lineJoin = "round";
  c.fillStyle = "rgba(23,17,38,.45)";
  c.fillText(texto, 0, px * 0.34);
  c.strokeStyle = COLOR.crema;
  c.lineWidth = Math.max(3, px * 0.03);
  c.strokeText(texto, 0, px * 0.34);
  c.restore();
}

/** Los alfabetos donde una letra cambia según la de al lado: esos renglones caen enteros. */
const SE_UNEN = /[\u0590-\u109f\u1780-\u17ff]/;
const piezasDe = (linea: string): readonly string[] => (SE_UNEN.test(linea) ? [linea] : grafemas(linea));

/**
 * Un nombre que cae letra por letra desde arriba, cada una con su peso. Las del segundo renglón suben: así no cruzan el primero. La última termina de caer en `hasta`. `y` es el borde de
 * arriba del primer renglón y `x`, el medio.
 */
export function nombreQueCae(c: Pincel, { px, lineas }: Acomodado, x: number, y: number, t: number, hasta: number, como: Letrero = {}): void {
  const letras = lineas.reduce((n, l) => n + piezasDe(l).length, 0), CAIDA = 0.17, cada = letras > 1 ? Math.min(0.05, (hasta - CAIDA) / (letras - 1)) : 0, empieza = hasta - CAIDA - cada * (letras - 1), mide = medidor(c);
  let i = 0;
  lineas.forEach((linea, j) => {
    const base = y + (j + 0.8) * px * RENGLON, x0 = x - (mide(linea) * px) / 2, piezas = piezasDe(linea);
    // Ya asentadas van en un solo renglón: así se dibuja una vez y no cambia de lugar ni un punto.
    if (t > hasta + 0.6) {
      conCuerpo(c, linea, x, base, px, como);
      i += piezas.length;
      return;
    }
    piezas.forEach((letra, n) => {
      const suyo = t - empieza - cada * i++, desde = mide(piezas.slice(0, n).join("")) * px, w = mide(letra) * px;
      if (suyo < 0 || !letra.trim()) return;
      const k = entre01(suyo / CAIDA), cae = suyo < CAIDA ? (1 - k * k) * px * (j ? 2.2 : -5) : 0, d = suyo - CAIDA, aplasta = d >= 0 ? 0.32 * Math.exp(-11 * d) * Math.cos(d * 30) : -0.3 * (1 - k);
      c.save();
      c.translate(x0 + desde + w / 2, base + cae);
      c.scale(1 + aplasta * 0.6, 1 - aplasta);
      conCuerpo(c, letra, 0, 0, px, como);
      c.restore();
    });
  });
}

/** Lo alta que es una etiqueta con esos renglones. */
export const altoDeEtiqueta = (renglones: number, px: number): number => px * (1.62 + (renglones - 1) * RENGLON);

/** Una etiqueta de esquinas redondas con algo escrito, en uno o más renglones, que pega en el segundo 0 de `t`. Mide lo que mide su texto. `x` e `y` son su medio. */
export function etiqueta(c: Pincel, texto: string | readonly string[], x: number, y: number, px: number, t: number, { color, tinta, giro = 0 }: { readonly color: string; readonly tinta: string; readonly giro?: number }): void {
  const e = pega(t);
  if (e <= 0) return;
  const lineas = typeof texto === "string" ? [texto] : texto, ancho = Math.max(0, ...lineas.map(medidor(c))) * px + px * 1.1, alto = altoDeEtiqueta(lineas.length, px), radio = px * 1.62;
  c.save();
  c.translate(x, y);
  c.rotate(giro);
  c.scale(e, e);
  c.fillStyle = COLOR.noche;
  c.beginPath();
  c.roundRect(-ancho / 2 - 5, -alto / 2 - 5, ancho + 10, alto + 16, radio * 0.34);
  c.fill();
  c.fillStyle = color;
  c.beginPath();
  c.roundRect(-ancho / 2, -alto / 2, ancho, alto, radio * 0.28);
  c.fill();
  c.font = FUENTE_DE(px);
  c.textAlign = "center";
  c.textBaseline = "alphabetic";
  c.fillStyle = tinta;
  lineas.forEach((linea, i) => c.fillText(linea, 0, px * 0.35 + (i - (lineas.length - 1) / 2) * px * RENGLON));
  c.restore();
}
