import { hash } from "./ids";

/** Lo que se pinta una vez en un lienzo al armar el patio: el papel picado, el resplandor de un foco y las nubes. Sin imágenes. */

/** El papel picado: cuatro dibujos calados, uno al lado del otro. Se pinta en grises: el color se lo pone cada banderita. */
export function pintarPicado(cx: CanvasRenderingContext2D, W: number, H: number): void {
  const w = W / 4;
  for (let d = 0; d < 4; d++) {
    cx.save();
    cx.translate(d * w, 0);
    const g = cx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, "#c9c9c9");
    g.addColorStop(0.16, "#efefef");
    g.addColorStop(1, "#ffffff");
    cx.fillStyle = g;
    // El borde de abajo, en ondas.
    cx.beginPath();
    cx.moveTo(3, 0);
    cx.lineTo(w - 3, 0);
    cx.lineTo(w - 3, H - 20);
    for (let k = 0; k < 5; k++) cx.arc(w - 3 - (k + 0.5) * ((w - 6) / 5), H - 20, (w - 6) / 10, 0, Math.PI);
    cx.closePath();
    cx.fill();
    // Los dobleces del papel de seda.
    cx.fillStyle = "rgba(0,0,0,0.08)";
    for (const x of [0.25, 0.5, 0.75]) cx.fillRect(w * x, 0, 2, H);
    cx.fillRect(0, H * 0.5, w, 2);
    cx.globalCompositeOperation = "destination-out";
    cx.fillStyle = "#000";
    const redondo = (x: number, y: number, r: number): void => {
      cx.beginPath();
      cx.arc(x, y, r, 0, Math.PI * 2);
      cx.fill();
    };
    const petalo = (x: number, y: number, a: number, largo: number, ancho: number): void => {
      cx.beginPath();
      cx.ellipse(x + Math.cos(a) * largo * 0.62, y + Math.sin(a) * largo * 0.62, largo * 0.42, ancho, a, 0, Math.PI * 2);
      cx.fill();
    };
    const punta = (...p: number[]): void => {
      cx.beginPath();
      cx.moveTo(p[0]!, p[1]!);
      for (let i = 2; i < p.length; i += 2) cx.lineTo(p[i]!, p[i + 1]!);
      cx.fill();
    };
    const mx = w / 2, my = H * 0.46;
    if (d === 0) for (let k = 0; k < 8; k++) petalo(mx, my, (k / 8) * 6.2832, 34, 7);
    else if (d === 1) {
      // Un sol con sus rayos.
      for (let k = 0; k < 12; k++) petalo(mx, my, (k / 12) * 6.2832, 38, 3.6);
      redondo(mx, my, 11);
    } else if (d === 2) {
      // Un picaflor, en trazos simples: el cuerpo, la cabeza con su pico, un ala y la cola.
      cx.beginPath();
      cx.ellipse(mx - 2, my + 2, 17, 8, -0.5, 0, Math.PI * 2);
      cx.fill();
      redondo(mx + 15, my - 12, 7);
      punta(mx + 20, my - 15, mx + 42, my - 25, mx + 21, my - 9);
      punta(mx - 4, my - 5, mx - 27, my - 36, mx + 9, my - 12);
      punta(mx - 14, my + 8, mx - 38, my + 27, mx - 25, my + 6);
    } else {
      for (let k = 0; k < 4; k++) petalo(mx, my, (k / 4) * 6.2832 + 0.785, 40, 11);
      redondo(mx, my, 6);
    }
    // La guarda: puntos arriba, abajo y a los costados.
    for (let k = 0; k < 6; k++) {
      const x = (k + 0.5) * (w / 6);
      redondo(x, H * 0.12, 4);
      redondo(x, H * 0.8, k % 2 ? 6.5 : 4);
    }
    for (const x of [0.14, 0.86]) for (const y of [0.3, 0.62]) redondo(w * x, H * y, 5);
    cx.restore();
  }
}

/** Un resplandor redondo y blando, de 128 de lado. */
export function pintarBrillo(cx: CanvasRenderingContext2D): void {
  const g = cx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.12, "rgba(255,255,255,0.62)");
  g.addColorStop(0.35, "rgba(255,255,255,0.2)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  cx.fillStyle = g;
  cx.fillRect(0, 0, 128, 128);
}

/** Una sombra blanda, de 64 de lado. */
export function pintarSombra(cx: CanvasRenderingContext2D): void {
  const g = cx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.45, "rgba(255,255,255,0.72)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  cx.fillStyle = g;
  cx.fillRect(0, 0, 64, 64);
}

const css = (n: number, a: number): string => `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;

/** Una nube larga, deshilachada, con la luz de un color y la panza de otro. */
export function pintarNube(cx: CanvasRenderingContext2D, W: number, H: number, abajo: number, arriba: number): void {
  for (let i = 0; i < 90; i++) {
    const u = hash(i, 201), x = W * (0.12 + 0.76 * u), alto = Math.sin(u * Math.PI) ** 0.6;
    const y = H * (0.6 - 0.3 * alto * hash(i, 202)), r = H * (0.07 + 0.12 * alto * hash(i, 203)), n = i % 3 ? arriba : abajo;
    cx.save();
    cx.translate(x, y);
    cx.scale(2.4, 0.8);
    const g = cx.createRadialGradient(0, 0, 0, 0, 0, r * 2.4);
    g.addColorStop(0, css(n, 0.2));
    g.addColorStop(1, css(n, 0));
    cx.fillStyle = g;
    cx.fillRect(-r * 3, -r * 3, r * 6, r * 6);
    cx.restore();
  }
}

/** El haz de luz que cae sobre quien ganó: angosto arriba, ancho abajo y sin bordes. 128 por 256. */
export function pintarRayo(cx: CanvasRenderingContext2D): void {
  const W = 128, H = 256;
  for (let y = 0; y < H; y += 2) {
    const k = y / H, medio = W * (0.13 + 0.34 * k), a = 0.72 * k ** 0.8;
    const g = cx.createLinearGradient(W / 2 - medio, 0, W / 2 + medio, 0);
    g.addColorStop(0, "rgba(255,255,255,0)");
    g.addColorStop(0.5, `rgba(255,255,255,${a.toFixed(3)})`);
    g.addColorStop(1, "rgba(255,255,255,0)");
    cx.fillStyle = g;
    cx.fillRect(W / 2 - medio, y, 2 * medio, 2);
  }
}
