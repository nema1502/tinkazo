import { CanvasTexture, ClampToEdgeWrapping, RepeatWrapping, SRGBColorSpace } from "three";
import { hash } from "./ids";
import type { Nivel3D } from "./calidad";
import type { Basura } from "./motor";
import { lienzo, ruido, type Tema } from "./sapo-3d-luz";
import { pintura } from "./sapo-3d-moldes";

/**
 * Las texturas del patio del sapo, pintadas al armar la escena: el adobe con su revoque gastado, el piso de ladrillo, la madera con
 * vetas y nudos y el tejido del aguayo. Van en tonos claros porque la luz del lugar las multiplica. Ninguna baja de ningún lado, y
 * lo que parece azar sale de `hash`: el mismo patio en todas las pantallas.
 */

export const hex = (n: number): string => `#${n.toString(16).padStart(6, "0")}`;

export function cerrarTextura(b: Basura, cx: CanvasRenderingContext2D, repite: boolean, aniso: number): CanvasTexture {
  const t = b.add(new CanvasTexture(cx.canvas));
  t.colorSpace = SRGBColorSpace;
  t.wrapS = t.wrapT = repite ? RepeatWrapping : ClampToEdgeWrapping;
  t.anisotropy = aniso;
  return t;
}

/**
 * De qué tamaño se pinta cada cosa según la calidad: la tapa de la mesa, lo que se repite (el adobe y el piso) y la bola de los brillos,
 * y cuántas muestras toma la placa al mirarlas de costado. Solo la calidad alta paga las grandes: un aparato mediano entra con la media,
 * y a su resolución no se nota.
 */
export interface Tamanos {
  readonly tapa: number;
  readonly repetida: number;
  readonly bola: number;
  readonly aniso: number;
}
export const TAMANOS: Record<Nivel3D, Tamanos> = {
  alta: { tapa: 1024, repetida: 512, bola: 128, aniso: 8 },
  media: { tapa: 512, repetida: 256, bola: 64, aniso: 4 },
  baja: { tapa: 512, repetida: 256, bola: 64, aniso: 2 },
  minima: { tapa: 512, repetida: 256, bola: 64, aniso: 1 },
};

/** Las motas se calculan una sola vez por visita, en dos baldosas chicas: lo que aclara y lo que oscurece. El navegador las repite, y ninguna textura se recorre punto por punto. */
type Motas = readonly [aclara: HTMLCanvasElement, oscurece: HTMLCanvasElement];
const hechas = new Map<string, Motas | null>();
/** Hasta dónde llega una mota en la baldosa, de 255: baja, para que restar nunca se pase de negro. */
const TOPE = 48;
function motas(clave: string, L: number, valor: (i: number, j: number) => number): Motas | null {
  const ya = hechas.get(clave);
  if (ya !== undefined) return ya;
  const a = lienzo(L, L), b = lienzo(L, L);
  let r: Motas | null = null;
  if (a && b) {
    const ia = a.createImageData(L, L), ib = b.createImageData(L, L);
    for (let j = 0; j < L; j++) for (let i = 0; i < L; i++) {
      const v = Math.min(1, Math.max(-1, valor(i, j))) * TOPE, k = (j * L + i) * 4;
      for (const [im, x] of [[ia, v], [ib, -v]] as const) {
        im.data[k] = im.data[k + 1] = Math.max(0, x);
        im.data[k + 2] = Math.max(0, x) * 0.9;
        im.data[k + 3] = 255;
      }
    }
    a.putImageData(ia, 0, 0);
    b.putImageData(ib, 0, 0);
    r = [a.canvas, b.canvas];
  }
  hechas.set(clave, r);
  return r;
}

/** Suma una mota a cada punto: lo que separa un material de un color liso. `fuerza` y `manchas`, en niveles de 0 a 255. */
export function grano(cx: CanvasRenderingContext2D, L: number, H: number, fuerza: number, manchas: number, semilla: number): void {
  const F = 128, R = 48, celdas = 6;
  const fina = motas("fina", F, (i, j) => hash(j * F + i + 1, 611) * 2 - 1);
  // La mancha grande se repite sin costura a lo ancho: es una grilla chica, estirada.
  const grande = motas(`grande ${semilla}`, R, (i, j) => {
    const a = i / R, u = a * celdas, v = (j / R) * celdas;
    return (ruido(u, v, semilla) * (1 - a) + ruido(u - celdas, v, semilla) * a) * 2 - 1;
  });
  if (!fina || !grande) return;
  const x0 = -Math.floor(hash(semilla, 612) * F), y0 = -Math.floor(hash(semilla, 613) * F);
  cx.save();
  cx.imageSmoothingEnabled = true;
  // Sumar y restar de verdad, y no pintar encima: el color de abajo queda, apenas más claro o más oscuro.
  for (const [k, modo] of [[0, "lighter"], [1, "difference"]] as const) {
    cx.globalCompositeOperation = modo;
    cx.globalAlpha = manchas / 2 / TOPE;
    cx.drawImage(grande[k], 0, 0, L, H);
    cx.globalAlpha = fuerza / 2 / TOPE;
    for (let y = y0; y < H; y += F) for (let x = x0; x < L; x += F) cx.drawImage(fina[k], x, y);
  }
  cx.restore();
}

/** Cuánto mide de lado cada textura que se repite, en unidades de la mesa. */
export const LADO_ADOBE = 3.4;
export const LADO_PISO = 1.8;

/** El adobe encalado: la cal con sus brochazos y sus grietas y, donde el revoque se cayó, los adobes de barro con su paja. */
export function texturaAdobe(b: Basura, { repetida: L, aniso }: Tamanos): CanvasTexture | null {
  const cx = pintura(`adobe ${L}`, () => pintarAdobe(L));
  return cx && cerrarTextura(b, cx, true, aniso);
}

function pintarAdobe(L: number): CanvasRenderingContext2D | null {
  const cx = lienzo(L, L);
  if (!cx) return null;
  const e = L / 512;
  cx.fillStyle = "#f3e3c8";
  cx.fillRect(0, 0, L, L);
  // Las manos de cal: brochazos anchos, un poco más claros y más oscuros.
  for (let i = 0; i < 90; i++) {
    const x = hash(i, 101) * L, y = hash(i, 102) * L, w = (60 + 120 * hash(i, 103)) * e, h = (10 + 16 * hash(i, 104)) * e;
    cx.fillStyle = hash(i, 105) > 0.5 ? "rgba(255,248,232,0.16)" : "rgba(170,128,84,0.09)";
    cx.beginPath();
    cx.ellipse(x, y, w / 2, h / 2, (hash(i, 106) - 0.5) * 0.5, 0, 6.3);
    cx.fill();
  }
  // Los huecos del revoque: adentro se ven los adobes.
  for (const [hx, hy, hr, sem] of [[0.27, 0.62, 0.1, 1], [0.79, 0.3, 0.085, 2], [0.6, 0.44, 0.05, 3]] as const) {
    const borde = (r: number): void => {
      cx.beginPath();
      for (let k = 0; k <= 26; k++) {
        const a = (k / 26) * Math.PI * 2, q = r * (0.7 + 0.55 * ruido(Math.cos(a) * 2 + 9, Math.sin(a) * 2 + 9, sem));
        const px = (hx + Math.cos(a) * q * 1.35) * L, py = (hy + Math.sin(a) * q) * L;
        if (k) cx.lineTo(px, py);
        else cx.moveTo(px, py);
      }
      cx.closePath();
    };
    cx.save();
    borde(hr * 1.06);
    cx.fillStyle = "#c9a878";
    cx.fill();
    borde(hr);
    cx.clip();
    cx.fillStyle = "#8a5f3c";
    cx.fillRect(0, 0, L, L);
    const ah = 30 * e, aw = 72 * e;
    for (let f = 0; f * ah < L; f++) {
      for (let c = -1; c * aw < L; c++) {
        const t = hash(f * 31 + c, 111);
        cx.fillStyle = `rgb(${168 + t * 30},${118 + t * 24},${76 + t * 20})`;
        cx.fillRect(c * aw + (f % 2) * aw * 0.5 + 2 * e, f * ah + 2 * e, aw - 4 * e, ah - 5 * e);
        cx.strokeStyle = "rgba(240,205,140,0.5)";
        cx.lineWidth = e;
        for (let p = 0; p < 5; p++) {
          const sx = c * aw + hash(f * 9 + p, c + 61) * aw, sy = f * ah + hash(f * 9 + p, c + 62) * ah;
          cx.beginPath();
          cx.moveTo(sx, sy);
          cx.lineTo(sx + (hash(p, f + 63) - 0.5) * 14 * e, sy + (hash(p, f + 64) - 0.5) * 6 * e);
          cx.stroke();
        }
      }
    }
    // El canto del revoque le hace sombra al hueco.
    borde(hr);
    cx.strokeStyle = "rgba(60,34,18,0.55)";
    cx.lineWidth = 7 * e;
    cx.stroke();
    cx.restore();
  }
  // Las grietas.
  cx.strokeStyle = "rgba(110,76,48,0.45)";
  for (let g = 0; g < 7; g++) {
    let x = hash(g, 121) * L, y = hash(g, 122) * L;
    cx.lineWidth = (0.8 + hash(g, 123)) * e;
    cx.beginPath();
    cx.moveTo(x, y);
    for (let k = 0; k < 7; k++) {
      x += (hash(g * 8 + k, 124) - 0.5) * 34 * e;
      y += (10 + 20 * hash(g * 8 + k, 125)) * e;
      cx.lineTo(x, y);
    }
    cx.stroke();
  }
  grano(cx, L, L, 13, 26, 5);
  return cx;
}

/** El piso de ladrillo gastado, trenzado de a dos, con la junta de tierra. */
export function texturaPiso(b: Basura, { repetida: L, aniso }: Tamanos): CanvasTexture | null {
  const cx = pintura(`piso ${L}`, () => pintarPiso(L));
  return cx && cerrarTextura(b, cx, true, aniso);
}

function pintarPiso(L: number): CanvasRenderingContext2D | null {
  const cx = lienzo(L, L);
  if (!cx) return null;
  const N = 8, q = L / N, e = L / 512;
  cx.fillStyle = "#6e4a36";
  cx.fillRect(0, 0, L, L);
  const ladrillo = (x: number, y: number, w: number, h: number, s: number): void => {
    const t = hash(s, 131), v = hash(s, 132);
    const px = x * q + 2.2 * e, py = y * q + 2.2 * e, pw = w * q - 4.4 * e, ph = h * q - 4.4 * e;
    cx.fillStyle = `rgb(${196 + t * 42},${122 + t * 26 + v * 12},${84 + v * 26})`;
    cx.fillRect(px, py, pw, ph);
    // Cada ladrillo, gastado en el medio y con el canto de abajo en sombra.
    cx.fillStyle = "rgba(255,226,190,0.13)";
    cx.fillRect(px + pw * 0.12, py + ph * 0.12, pw * 0.7, ph * 0.5);
    cx.fillStyle = "rgba(60,26,16,0.2)";
    cx.fillRect(px + 2 * e, py + ph - 5 * e, pw - 4 * e, 4 * e);
  };
  for (let j = 0; j < N; j += 2) {
    for (let i = 0; i < N; i += 2) {
      const s = j * N + i;
      if (((i + j) / 2) % 2 === 0) {
        ladrillo(i, j, 2, 1, s);
        ladrillo(i, j + 1, 2, 1, s + 1);
      } else {
        ladrillo(i, j, 1, 2, s);
        ladrillo(i + 1, j, 1, 2, s + 1);
      }
    }
  }
  grano(cx, L, L, 20, 34, 8);
  return cx;
}

/** Las vetas de la madera: líneas largas que esquivan los nudos. Pinta el rectángulo dado, con la veta a lo ancho. */
export function vetas(cx: CanvasRenderingContext2D, x0: number, y0: number, w: number, h: number, semilla: number, tinta: string, cuantas: number, nudos: number): void {
  cx.save();
  cx.beginPath();
  cx.rect(x0, y0, w, h);
  cx.clip();
  const N = Array.from({ length: nudos }, (_, i) => ({ x: x0 + w * hash(semilla * 5 + i, 141), y: y0 + h * (0.25 + 0.5 * hash(semilla * 5 + i, 142)), r: h * (0.09 + 0.08 * hash(semilla * 5 + i, 143)) }));
  cx.strokeStyle = tinta;
  const paso = Math.max(6, w / 48);
  for (let i = 0; i < cuantas; i++) {
    const y = y0 + (h * (i + 0.5)) / cuantas, fase = hash(i, semilla + 144) * 6.28;
    cx.globalAlpha = 0.16 + 0.5 * hash(i, semilla + 145) ** 2;
    cx.lineWidth = 0.6 + 1.6 * hash(i, semilla + 146) ** 2;
    cx.beginPath();
    for (let x = x0 - 4; x <= x0 + w + paso; x += paso) {
      let q = y + Math.sin((x - x0) / (w * 0.16) + fase * 0.25) * h * 0.022 + (ruido(x / 60, i * 0.5, semilla) - 0.5) * 3;
      for (const n of N) {
        const dx = (x - n.x) / (n.r * 3.4), dy = q - n.y;
        q += (dy >= 0 ? 1 : -1) * n.r * 1.25 * Math.exp(-dx * dx) * Math.exp(-Math.abs(dy) / (n.r * 2.4));
      }
      if (x < x0) cx.moveTo(x, q);
      else cx.lineTo(x, q);
    }
    cx.stroke();
  }
  cx.globalAlpha = 1;
  for (const n of N) {
    for (let k = 3; k >= 1; k--) {
      cx.fillStyle = k === 1 ? "rgba(38,18,8,0.75)" : "rgba(70,36,16,0.32)";
      cx.beginPath();
      cx.ellipse(n.x, n.y, n.r * 0.5 * k, n.r * 0.3 * k, 0, 0, 6.3);
      cx.fill();
    }
  }
  cx.restore();
}

/** Una madera sin color propio, para los cantos, las patas y la puerta: el color lo pone cada pieza. */
export function texturaVeta(b: Basura, { aniso }: Tamanos): CanvasTexture | null {
  const cx = pintura("veta", () => pintarVeta());
  return cx && cerrarTextura(b, cx, true, aniso);
}

function pintarVeta(): CanvasRenderingContext2D | null {
  const cx = lienzo(256, 256);
  if (!cx) return null;
  cx.fillStyle = "#f1e6da";
  cx.fillRect(0, 0, 256, 256);
  vetas(cx, 0, 0, 256, 256, 3, "#4a2a14", 46, 0);
  grano(cx, 256, 256, 16, 20, 11);
  return cx;
}

/** Una mancha redonda y blanda, blanca sobre transparente: sombras, halos y polvo. Con `hueco`, el medio vacío: la sombra de una argolla. */
export function texturaBlanda(b: Basura, hueco = false): CanvasTexture | null {
  const cx = lienzo(64, 64);
  if (!cx) return null;
  const im = cx.createImageData(64, 64);
  for (let j = 0; j < 64; j++) {
    for (let i = 0; i < 64; i++) {
      const r = Math.hypot(i - 31.5, j - 31.5) / 31.5, k = (j * 64 + i) * 4;
      const v = hueco ? Math.exp(-(((r - 0.62) / 0.19) ** 2)) : Math.max(0, 1 - r) ** 1.6;
      im.data[k] = im.data[k + 1] = im.data[k + 2] = 255;
      im.data[k + 3] = 255 * v * Math.min(1, Math.max(0, (1 - r) * 8));
    }
  }
  cx.putImageData(im, 0, 0);
  return cerrarTextura(b, cx, false, 1);
}

/** El fondo de un agujero: negro, con la luz que entra por el borde de atrás y se pierde. */
export function texturaHoyo(b: Basura, tema: Tema): CanvasTexture | null {
  const cx = lienzo(64, 64);
  if (!cx) return null;
  const g = cx.createLinearGradient(0, 0, 0, 34);
  g.addColorStop(0, tema === "oscuro" ? "#8a4a1e" : "#a8703a");
  g.addColorStop(0.55, tema === "oscuro" ? "#3a1c0c" : "#4a2a14");
  g.addColorStop(1, "#0a0605");
  cx.fillStyle = "#0a0605";
  cx.fillRect(0, 0, 64, 64);
  // La boca de adelante recorta la luz en media luna.
  cx.fillStyle = g;
  cx.fillRect(0, 0, 64, 34);
  cx.fillStyle = "#0a0605";
  cx.beginPath();
  cx.ellipse(32, 42, 31, 30, 0, 0, 6.3);
  cx.fill();
  return cerrarTextura(b, cx, false, 1);
}

/** El tejido del aguayo: franjas finas y anchas de los acentos y, en las anchas, la hilera de rombos. Las franjas corren a lo alto. */
export function pintarAguayo(cx: CanvasRenderingContext2D, W: number, H: number, col: readonly number[], fondo: string): void {
  cx.fillStyle = fondo;
  cx.fillRect(0, 0, W, H);
  const total = 34, u = W / total;
  // Cada franja: dónde empieza, cuánto mide y qué acento lleva. Simétrica, como la tela doblada.
  const mitad: readonly (readonly [number, number, number])[] = [[0.4, 1, 0], [1.7, 0.5, 3], [2.5, 3.4, 4], [6.2, 0.5, 2], [7, 1.2, 1], [8.5, 0.5, 3], [9.3, 1, 2], [10.6, 0.4, 0]];
  for (const [x, w, c] of mitad) {
    cx.fillStyle = hex(col[c] as number);
    cx.fillRect(x * u, 0, w * u + 0.5, H);
    cx.fillRect((total - x - w) * u, 0, w * u + 0.5, H);
  }
  const rombos = (x: number, w: number, c1: number, c2: number): void => {
    const paso = w * u, n = Math.max(1, Math.round(H / paso)), p = H / n;
    for (let k = 0; k < n; k++) {
      for (const [r, c] of [[0.46, c1], [0.27, c2], [0.12, c1]] as const) {
        cx.fillStyle = hex(col[c] as number);
        const mx = (x + w / 2) * u, my = (k + 0.5) * p;
        cx.beginPath();
        cx.moveTo(mx, my - p * r);
        cx.lineTo(mx + w * u * r, my);
        cx.lineTo(mx, my + p * r);
        cx.lineTo(mx - w * u * r, my);
        cx.fill();
      }
    }
  };
  rombos(2.5, 3.4, 3, 0);
  rombos(total - 5.9, 3.4, 3, 0);
  rombos(12.2, 9.6, 1, 3);
  // La trama: una raya fina en cada pasada del hilo.
  cx.fillStyle = "rgba(20,8,20,0.13)";
  for (let y = 0; y < H; y += 3) cx.fillRect(0, y, W, 1);
}
