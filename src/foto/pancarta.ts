import type { Logo } from "../logo";
import { laOscuraDe, telaDeLaMarca } from "../ui/show/tela-de-la-marca";
import { AGUAYO } from "../ui/show/tela-de-la-pancarta";
import type { TelaDeLaFoto } from "./pintar";
import type { PiezaTela } from "./tela";

/**
 * Pinta la pancarta de quien pone los premios en la foto (#749): la misma tela de la pantalla (`telaDeLaMarca`), con sus dos palos de madera, su
 * travesaño y sus cintas. Baja recién con un logo.
 */

type Ctx = CanvasRenderingContext2D;
/** En cuántas tiras se copia la tela para que ondee. */
const TIRAS = 60;

/** Una madera redonda, parada o acostada. */
function madera(c: Ctx, x: number, y: number, w: number, h: number): void {
  const parada = h > w, g = parada ? c.createLinearGradient(x, 0, x + w, 0) : c.createLinearGradient(0, y, 0, y + h);
  for (const [k, color] of [[0, "#7c4726"], [0.3, "#d69a66"], [0.62, "#a9693a"], [1, "#5f3419"]] as const) g.addColorStop(k, color);
  c.fillStyle = g;
  c.fillRect(x, y, w, h);
}
function bolita(c: Ctx, x: number, y: number, r: number, color: string): void {
  c.fillStyle = color;
  c.beginPath();
  c.arc(x, y, r, 0, 2 * Math.PI);
  c.fill();
  const g = c.createRadialGradient(x - r * 0.35, y - r * 0.4, 0, x, y, r * 1.1);
  g.addColorStop(0, "rgba(255, 255, 255, .75)");
  g.addColorStop(0.35, "rgba(255, 255, 255, .1)");
  g.addColorStop(1, "rgba(40, 10, 40, .35)");
  c.fillStyle = g;
  c.fill();
}
/** Una cinta que cae para afuera. `lado`, 1 a la derecha. */
function cinta(c: Ctx, x: number, y: number, lado: number, abre: number, largo: number, grosor: number, color: string): void {
  c.beginPath();
  c.moveTo(x, y);
  c.bezierCurveTo(x + lado * abre * 1.1, y + largo * 0.12, x + lado * abre * 1.15, y + largo * 0.55, x + lado * abre * 0.7, y + largo);
  c.lineCap = "round";
  c.strokeStyle = color;
  c.lineWidth = grosor;
  c.stroke();
  c.strokeStyle = "rgba(255, 255, 255, .28)";
  c.lineWidth = grosor * 0.3;
  c.stroke();
}

function pintar(c: Ctx, tela: HTMLCanvasElement, { x, y, w, h, piso }: PiezaTela): void {
  // Lo que mide una unidad de la de la pantalla.
  const u = h / 26, palo = 3.4 * u, punta = y - 3.2 * u, lados = [[x - 3 * u, -1], [x + w + 3 * u, 1]] as const;
  c.save();
  c.imageSmoothingQuality = "high";
  for (const [px] of lados) madera(c, px - palo / 2, punta, palo, piso - punta);
  madera(c, x - 3 * u, y - 1.6 * u, w + 6 * u, 2.4 * u);
  // Una sombra suave detrás, y la tela ondeando apenas del medio para abajo.
  c.fillStyle = "rgba(10, 5, 24, .3)";
  c.fillRect(x + 0.6 * u, y + 1.2 * u, w, h);
  for (let i = 0; i < TIRAS; i++) {
    const k = (i + 0.5) / TIRAS, baja = Math.sin(Math.PI * k) * Math.sin(k * 9 + 0.8) * 0.02 * h, sx = (i * tela.width) / TIRAS;
    c.drawImage(tela, sx, 0, Math.min(tela.width / TIRAS + 1, tela.width - sx), tela.height, x + (i * w) / TIRAS, y, w / TIRAS + (i < TIRAS - 1 ? 1 : 0), h + baja);
  }
  for (const [px, lado] of lados) {
    // Los lazos que la atan.
    c.fillStyle = AGUAYO[2];
    for (const k of [0.06, 0.5, 0.94]) c.fillRect(Math.min(px, px - lado * 4.4 * u) - 0.4 * u, y + k * h - 0.7 * u, 5.2 * u, 1.4 * u);
    cinta(c, px, punta, lado, 3.4 * u, 24 * u, 2.4 * u, AGUAYO[3]);
    cinta(c, px, punta, lado, 6 * u, 19 * u, 2.6 * u, AGUAYO[1]);
    cinta(c, px, punta, lado, 1.6 * u, 16 * u, 2.2 * u, AGUAYO[0]);
    bolita(c, px, punta - 0.6 * u, 2.7 * u, AGUAYO[lado < 0 ? 0 : 1]);
  }
  c.restore();
}

/**
 * La tela de un logo ya abierto. `null` si en ninguna se lee: también si no trae nada que se vea, como el lugar vacío de la muestra. `de`, el logo de
 * ese lienzo: si esa marca hizo otro para lo oscuro y es el que va en la pantalla, acá también.
 */
export async function telaDeLaFoto(abierto: HTMLCanvasElement, de?: Logo): Promise<TelaDeLaFoto | null> {
  const suya = await telaDeLaMarca(abierto, de ? laOscuraDe(de) : null);
  if (!suya) return null;
  const { lienzo, h, logo, recorte } = suya.tela;
  // Lo que mediría en su lugar de siempre, donde va el que se abrió: por eso su alto, y no el del otro.
  return { ancho: lienzo.width / Math.max(1, lienzo.height), logo: logo.h / h, tinta: (recorte[3] - recorte[1]) * abierto.height, pintar: (c, p) => pintar(c, lienzo, p) };
}
