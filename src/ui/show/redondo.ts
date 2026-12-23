/**
 * Suma al trazo un cuadro de esquinas redondeadas, también donde el navegador no trae `roundRect` (Safari anterior al 16, Chrome
 * anterior al 99). Va aparte del de `src/logo-motor.ts`: ese archivo baja recién al abrir la ventana del logo.
 */
export function redondo(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, radio: number): void {
  if (typeof c.roundRect === "function") {
    c.roundRect(x, y, w, h, radio);
    return;
  }
  const r = Math.max(0, Math.min(radio, w / 2, h / 2));
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r);
  c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
}
