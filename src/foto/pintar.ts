import type { Letra, Medidor, Plan } from "./medir";
import { dibujarPersona } from "./persona";

/**
 * Pinta en un lienzo una foto ya armada (`resultado.ts`, `campana.ts`). Acá no se decide nada: ni qué dice, ni con qué letra, ni
 * dónde. Los textos se miden con el mismo lienzo con que después se pintan.
 */

type Ctx = CanvasRenderingContext2D;

const FAMILIA = {
  sans: '"Segoe UI", system-ui, -apple-system, Roboto, sans-serif',
  mono: '"Cascadia Mono", ui-monospace, Consolas, monospace',
} as const;

/** El tamaño con que se mide: grande, para que el redondeo no pese. */
const DE_MEDIR = 100;

/**
 * Pone la letra en el lienzo. El aire entre letras no lo saben todos los navegadores: donde falta, la letra va con su aire de
 * siempre, y como se mide igual que se pinta, el texto entra lo mismo.
 */
function ponerLetra(c: Ctx, l: Letra, tam: number): void {
  c.font = `${l.peso} ${tam}px ${FAMILIA[l.familia]}`;
  if ("letterSpacing" in c) c.letterSpacing = `${l.espacio * tam}px`;
}

/** Mide en un lienzo, y recuerda lo que ya midió: para elegir una letra se pregunta muchas veces lo mismo. */
export function medidorDe(c: Ctx): Medidor {
  const vistos = new Map<string, number>();
  return (texto, letra) => {
    const clave = `${letra.peso}${letra.familia}${letra.espacio}|${texto}`;
    const antes = vistos.get(clave);
    if (antes !== undefined) return antes;
    ponerLetra(c, letra, DE_MEDIR);
    const ancho = c.measureText(texto).width / DE_MEDIR;
    vistos.set(clave, ancho);
    return ancho;
  };
}

/** El ícono de ubicación: una gota con su agujero, en un cuadro de 16 por 21. */
function dibujarLugar(c: Ctx, x: number, y: number, alto: number, color: string): void {
  const e = alto / 21;
  c.save();
  c.translate(x, y);
  c.scale(e, e);
  c.fillStyle = color;
  c.beginPath();
  c.moveTo(8, 21);
  c.bezierCurveTo(8, 21, 15.5, 14, 15.5, 8.5);
  c.arc(8, 8.5, 7.5, 0, Math.PI, true);
  c.bezierCurveTo(0.5, 14, 8, 21, 8, 21);
  c.closePath();
  c.moveTo(11, 8.5);
  c.arc(8, 8.5, 3, 0, 2 * Math.PI);
  c.fill("evenodd");
  c.restore();
}

/** Lo que trae quien pide la foto, ya listo para pegar. Lo que el plan pide y acá falta, no se pinta. */
export interface Imagenes {
  logo?: CanvasImageSource | null;
  /** El QR con su margen blanco, y cuánto mide. */
  qr?: { lienzo: CanvasImageSource; lado: number } | null;
}

/** Pinta el plan entero en el lienzo, pieza por pieza y en orden. */
export function pintarPlan(c: Ctx, plan: Plan, imagenes: Imagenes = {}): void {
  c.textBaseline = "alphabetic";
  c.textAlign = "left";
  for (const p of plan.piezas) {
    switch (p.tipo) {
      case "caja":
        c.fillStyle = p.color;
        c.fillRect(p.x, p.y, p.w, p.h);
        break;
      case "muesca":
        c.fillStyle = p.color;
        c.fillRect(p.x + p.diente, p.y, p.w - 2 * p.diente, p.h);
        c.fillRect(p.x, p.y + p.diente, p.w, p.h - 2 * p.diente);
        break;
      case "texto":
        ponerLetra(c, p.letra, p.tam);
        c.fillStyle = p.color;
        c.fillText(p.texto, p.x, p.y);
        break;
      case "persona":
        dibujarPersona(c, p.x, p.y, p.alto, p.color);
        break;
      case "lugar":
        dibujarLugar(c, p.x, p.y, p.alto, p.color);
        break;
      case "logo":
        if (!imagenes.logo) break;
        c.imageSmoothingQuality = "high";
        c.drawImage(imagenes.logo, p.x, p.y, p.w, p.h);
        break;
      case "qr": {
        if (!imagenes.qr) break;
        // Del tamaño con que se armó, sin estirarlo: cada cuadrito queda en píxeles enteros.
        const { lienzo, lado } = imagenes.qr;
        c.drawImage(lienzo, Math.round(p.x + (p.lado - lado) / 2), Math.round(p.y + (p.lado - lado) / 2), lado, lado);
        break;
      }
    }
  }
}

/** Un lienzo con la foto que arma `planDe`. Lanza si el navegador no puede dibujar. */
export function lienzoDe(planDe: (medir: Medidor) => Plan, imagenes: Imagenes = {}): HTMLCanvasElement {
  const lienzo = document.createElement("canvas");
  const c = lienzo.getContext("2d");
  if (!c) throw new Error("sin lienzo 2d");
  const plan = planDe(medidorDe(c));
  // Cambiar el tamaño limpia el lienzo: se pinta recién después.
  lienzo.width = plan.w;
  lienzo.height = plan.h;
  pintarPlan(c, plan, imagenes);
  return lienzo;
}

/** La foto como PNG, o null si no salió. */
export async function pngDe(armar: () => Promise<HTMLCanvasElement>): Promise<Blob | null> {
  try {
    const lienzo = await armar();
    return await new Promise<Blob | null>((r) => lienzo.toBlob(r, "image/png"));
  } catch {
    return null;
  }
}
