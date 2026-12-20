/**
 * La fiesta de la piñata (#626), Acolman, donde la piñata se hizo popular: va en el paseo y es la llegada de la piñata.
 * Tres fachadas bajas de patio, la guirnalda de papel picado arriba y la piñata de siete picos colgada de su soga, que
 * se mece como un péndulo. En la llegada la soga se tensa, la piñata sube y baja con rebote, y queda quieta.
 *
 * INAH: la piñata "originalmente [era] una olla de barro [...] provista de siete picos". Ni palo, ni golpes, ni caramelos
 * que caen, ni la piñata rota: son el juego y su final. Nada cuenta los picos ni los nombra.
 */

import "./fiesta.css";
import { AROS, P, R, capa, caja, figura, svg, type Capa, type Trazo } from "../dibujo";
import { icono, type Escena } from "./kit";

const fondo = (): string =>
  capa("v-fondo", 48, 0.6, (dx) => {
    const fachada = (x: number, w: number, tono: string): Capa[] => [
      [tono, [R(dx + x, 9, w, 15)]],
      ["madera", [R(dx + x, 8.4, w, 0.7), R(dx + x + w / 2 - 1.6, 13.4, 3.2, 7.6), R(dx + x + 1.4, 11.4, 2, 2), R(dx + x + w - 3.4, 11.4, 2, 2)]],
    ];
    return figura([...fachada(0, 16, "fachada-a"), ...fachada(16, 16, "fachada-b"), ...fachada(32, 16, "fachada-c")]);
  });

/** Un banderín de papel picado: un rectángulo con calados geométricos (rombos y cuadraditos), que van al revés y quedan huecos. */
function banderin(x: number, y: number): Trazo {
  const hueco = (cx: number, cy: number, r: number): string => `M${cx} ${cy - r}L${cx - r} ${cy}L${cx} ${cy + r}L${cx + r} ${cy}z`;
  const cuadro = (cx: number, cy: number, r: number): string => `M${cx - r} ${cy - r}L${cx - r} ${cy + r}L${cx + r} ${cy + r}L${cx + r} ${cy - r}z`;
  return R(x, y, 2.4, 3) + P(x, y + 3, x + 0.6, y + 3.5, x + 1.2, y + 3, x + 1.8, y + 3.5, x + 2.4, y + 3) + hueco(x + 1.2, y + 1.2, 0.55) + cuadro(x + 0.55, y + 2.4, 0.2) + cuadro(x + 1.85, y + 2.4, 0.2);
}

/** La guirnalda de papel picado, de borde a borde: un hilo y banderines de los cinco colores. */
const arriba = (): string =>
  capa("v-medio v-f-guirnalda", 24, 2, (dx) => {
    const tonos = ["magenta", "yellow", "teal", "orange", "purple"];
    const capas: Capa[] = tonos.map((t, k) => [t, [banderin(dx + k * 2.9 + 0.3, 1.2), banderin(dx + (k + 5) * 2.9 + 0.3, 1.2)].filter((_, j) => k + j * 5 < 8)]);
    return figura([["ink", [R(dx, 1, 24, 0.22)]], ...capas], { borde: true });
  });

/** Las baldosas del patio. */
const piso = (): string =>
  capa(
    "v-piso",
    12,
    6,
    (dx) =>
      figura([
        ["adobe", [R(dx, 21, 12, 3)]],
        ["madera", [R(dx, 22.45, 12, 0.18), R(dx + 2.9, 21, 0.18, 1.45), R(dx + 8.9, 21, 0.18, 1.45), R(dx + 5.9, 22.45, 0.18, 1.55), R(dx + 11.9, 22.45, 0.18, 1.55)]],
      ]) + `<path class="v-linea" d="M${dx} 21H${dx + 12}"/>`,
    false,
  );

/** La piñata: la esfera en escalones, en magenta con dos franjas de papel, y siete conos de los cinco colores. */
function pinata(): Capa[] {
  const cx = 15;
  const cy = 11.4;
  const esfera = [R(cx - 2.2, cy - 3, 4.4, 6), R(cx - 3, cy - 2.2, 6, 4.4), R(cx - 2.7, cy - 2.7, 5.4, 5.4)];
  const cono = (a: number, largo: number): Trazo => {
    const c = Math.cos(a);
    const s = Math.sin(a);
    const r = 2.6;
    const w = 0.95;
    return P(cx + c * r - s * w, cy + s * r + c * w, cx + c * (r + largo), cy + s * (r + largo), cx + c * r + s * w, cy + s * r - c * w);
  };
  // Cada pico: su ángulo, su largo y su color.
  const picos: [number, number, string][] = [[-90, 3.4, "yellow"], [-38, 3, "teal"], [14, 3.6, "orange"], [66, 3, "purple"], [118, 3.4, "yellow"], [170, 3, "teal"], [222, 3.6, "orange"]];
  const conos: Capa[] = picos.map(([g, largo, tono]) => [tono, [cono((g * Math.PI) / 180, largo)]]);
  return [...conos, ["magenta", esfera], ["luz", [R(cx - 3, cy - 0.9, 6, 0.6), R(cx - 2.7, cy + 1, 5.4, 0.6)]]];
}

const prota = (): string =>
  `<span class="v-p v-f-pendulo" style="--x:5;--y:-1;--w:20;--h:21;--ox:10;--oy:1">` +
  caja("v-f-soga", 0, 0, 20, 21, svg(5, -1, 20, 21, `<path class="v-soga" d="M15 -1V8.2"/>`)) +
  `<span class="v-p v-f-cuerpo" style="--x:0;--y:0;--w:20;--h:21;--ox:10;--oy:1">${svg(5, -1, 20, 21, figura(pinata(), { frente: true }))}</span>` +
  `</span>`;

/** En la llegada, un aro magenta late detrás de la piñata y una franja de luz plana cruza la guirnalda. */
const llegada = (): string => caja("v-f-aro", 8, 4.4, 14, 14, AROS);
const ancho = (): string => `<span class="v-f-luz"></span>`;

/** Las cuatro estrellitas de cuatro puntas del cielo de noche. */
const cielo = (): string =>
  [
    [12, 5],
    [38, 3.4],
    [72, 4.6],
    [90, 2.6],
  ]
    .map(([x, y], i) => `<span class="v-f-estrella v-de-noche" style="left:${x}%;top:calc(${y} * var(--f));--k:${i * 0.6}s">${svg(-1, -1, 2, 2, `<path class="f-luz" d="M0 -1L.25 -.25L1 0L.25 .25L0 1L-.25 .25L-1 0L-.25 -.25z"/>`)}</span>`)
    .join("");

/** El ícono: la piñata que se mece, en tinta y magenta. En Ya casi baja con rebote. */
const iconoFiesta = (): string => {
  const capas = pinata().map(([c, t]): Capa => [c === "magenta" ? "magenta" : "ink", t]);
  return icono("v-ico-pinata", [8.5, 2, 13, 13], `<path class="v-soga" d="M15 2V5"/>` + figura(capas, { borde: true }));
};

/** La guirnalda va en el lugar del medio: arriba, de borde a borde. */
export const FIESTA: Escena = { ancla: 64, cielo, fondo, medio: arriba, prota, llegada, ancho, piso, icono: iconoFiesta };
