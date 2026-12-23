import { quieto } from "../mundo/piezas";

/**
 * La pantalla se cierra y se abre en cuadritos (#773), como al pasar de nivel. Lo que cambia, cambia con la pantalla cerrada
 * (`alCubrir`). No frena nada: el toque ya hizo lo suyo y esto va por encima. Con menos movimiento, el cambio es en el acto.
 */

export const CIERRA_MS = 300;
export const ABRE_MS = 380;
const COLOR = "#171126";

/** Cuánto tapa un cuadrito, de 0 a 1. `lejos` es su distancia al centro, de 0 a 1, y `p`, cuánto pasó. Puro. */
export function cuantoTapa(p: number, lejos: number, abre: boolean): number {
  const q = abre ? (p * 1.35 - lejos) / 0.35 : 1 - (p * 1.35 - (1 - lejos)) / 0.35;
  return 1 - Math.max(0, Math.min(1, q));
}

let vivo: { terminar: () => void } | null = null;

export function pasarEnCuadritos(alCubrir: () => void): Promise<void> {
  // Uno a la vez: el que estaba en camino hace lo suyo ya.
  vivo?.terminar();
  const lienzo = document.createElement("canvas"), c = quieto() ? null : lienzo.getContext("2d");
  if (!c) {
    alCubrir();
    return Promise.resolve();
  }
  const W = innerWidth, H = innerHeight, lado = Math.max(34, Math.round(Math.max(W, H) / 26));
  lienzo.className = "sg-cuadritos";
  lienzo.setAttribute("aria-hidden", "true");
  lienzo.width = W;
  lienzo.height = H;
  document.body.append(lienzo);
  const cols = Math.ceil(W / lado), filas = Math.ceil(H / lado), cx = cols / 2, cy = filas * 0.6;
  const mayor = Math.hypot(Math.max(cx, cols - cx), Math.max(cy, filas - cy));
  const pintar = (p: number, abre: boolean): void => {
    c.clearRect(0, 0, W, H);
    c.fillStyle = COLOR;
    for (let y = 0; y < filas; y++) for (let x = 0; x < cols; x++) {
      const k = cuantoTapa(p, Math.hypot(x + 0.5 - cx, y + 0.5 - cy) / mayor, abre), l = Math.ceil(lado * k) + (k > 0.98 ? 1 : 0);
      if (l > 0) c.fillRect(x * lado + (lado - l) / 2, y * lado + (lado - l) / 2, l, l);
    }
  };
  return new Promise<void>((listo) => {
    const desde = performance.now();
    let cubierto = false, cuadro = 0;
    const cubrir = (): void => {
      if (cubierto) return;
      cubierto = true;
      alCubrir();
    };
    const terminar = (): void => {
      cancelAnimationFrame(cuadro);
      clearTimeout(seguro);
      cubrir();
      lienzo.remove();
      if (vivo === esta) vivo = null;
      listo();
    };
    // Con la pestaña escondida no hay cuadros: el cambio pasa igual.
    const seguro = window.setTimeout(terminar, CIERRA_MS + ABRE_MS + 400);
    const esta = { terminar };
    vivo = esta;
    const paso = (ahora: number): void => {
      const ms = ahora - desde;
      if (ms < CIERRA_MS) pintar(Math.max(0, ms) / CIERRA_MS, false);
      else {
        pintar(cubierto ? (ms - CIERRA_MS) / ABRE_MS : 0, true);
        cubrir();
        if (ms >= CIERRA_MS + ABRE_MS) return terminar();
      }
      cuadro = requestAnimationFrame(paso);
    };
    cuadro = requestAnimationFrame(paso);
  });
}
