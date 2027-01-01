import { COLOR, type Figura, type Letra, type Medidor, type Pieza, type Plan } from "./medir";
import { MARCO } from "./escena";
import { dibujarLlama } from "./llama";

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
  /** La pancarta con el logo (`pancarta.ts`), si bajó. */
  tela?: TelaDeLaFoto | null;
  /** El QR con su margen blanco, y cuánto mide. */
  qr?: { lienzo: CanvasImageSource; lado: number } | null;
  /** Quien dibuja a las personas y sus premios (`figurantes.ts`). Si no bajó, en lugar de quien ganó va la llama. */
  figurantes?: Figurantes | null;
}

export interface TelaDeLaFoto {
  /** Lo que mide de ancho por cada alto, y qué parte de ese alto es el logo. */
  readonly ancho: number;
  readonly logo: number;
  /** Lo que mide de alto el logo en su archivo, en puntos: sin su aire. */
  readonly tinta: number;
  pintar(c: Ctx, p: Extract<Pieza, { tipo: "tela" }>): void;
}

export interface Figurantes {
  figura: (c: Ctx, g: Figura) => void;
  premio: (c: Ctx, p: Extract<Pieza, { tipo: "premio" }>) => void;
  /** Hace antes los muñecos de quienes salen en este plan. Sin esperarlo, o si acá no van, salen con su figura. */
  preparar?: (plan: Plan) => Promise<void>;
  /** Trae las imágenes de estos premios. Sin esperarla, o si no llegan, sale la silueta de cada uno. */
  premios?: (nombres: readonly string[]) => Promise<void>;
  /** Los premios que salieron en silueta: cuándo llega la imagen de cada uno, mientras `lugar` siga en la página. */
  tarde?: (lugar: Node) => Promise<void>[];
}

/** Un rectángulo con las esquinas redondeadas. Con arcos: los navegadores de hace unos años no traen `roundRect`. */
function redondeado(c: Ctx, x: number, y: number, w: number, h: number, r: number): void {
  c.beginPath();
  c.moveTo(x + r, y);
  c.arc(x + w - r, y + r, r, -Math.PI / 2, 0);
  c.arc(x + w - r, y + h - r, r, 0, Math.PI / 2);
  c.arc(x + r, y + h - r, r, Math.PI / 2, Math.PI);
  c.arc(x + r, y + r, r, Math.PI, 1.5 * Math.PI);
  c.closePath();
  c.fill();
}

/** Los rayos: catorce, del medio hacia afuera, apenas más claros que la noche. */
const RAYOS = 14;
function dibujarRayos(c: Ctx, x: number, y: number, color: string): void {
  const largo = 2_400;
  c.save();
  c.fillStyle = color;
  c.globalAlpha = 0.13;
  for (let i = 0; i < RAYOS; i++) {
    const a = (i / RAYOS) * 2 * Math.PI + 0.1, b = a + 0.21;
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(x + Math.cos(a) * largo, y + Math.sin(a) * largo);
    c.lineTo(x + Math.cos(b) * largo, y + Math.sin(b) * largo);
    c.closePath();
    c.fill();
  }
  c.restore();
}

/** El resplandor: el color entero en el medio y nada en el borde. */
function dibujarResplandor(c: Ctx, x: number, y: number, radio: number, color: string): void {
  const luz = c.createRadialGradient(x, y, 0, x, y, radio);
  for (const [donde, alfa] of [[0, "80"], [0.5, "26"], [1, "00"]] as const) luz.addColorStop(donde, color + alfa);
  c.save();
  c.fillStyle = luz;
  c.fillRect(x - radio, y - radio, 2 * radio, 2 * radio);
  c.restore();
}

/** La llama en lugar de una persona, del alto de su figura. Las del público no se reemplazan: sería una manada. */
function llamaEnSuLugar(c: Ctx, g: Figura): void {
  if (g.tono === "publico" || g.tono === "fondo") return;
  const alto = Math.round((g.premio ? MARCO[g.nivel].gana.alto * 0.72 : MARCO[g.nivel].quieta.alto) * g.celda);
  dibujarLlama(c, g.x - alto * 0.42, g.y - alto, alto, g.tono === "gana" ? COLOR.oro : COLOR.crema);
}

/** Pinta el plan entero en el lienzo, pieza por pieza y en orden. */
export function pintarPlan(c: Ctx, plan: Plan, imagenes: Imagenes = {}): void {
  c.textBaseline = "alphabetic";
  c.textAlign = "left";
  for (const p of plan.piezas) {
    switch (p.tipo) {
      case "caja":
        c.fillStyle = p.color;
        if (p.radio) redondeado(c, p.x, p.y, p.w, p.h, p.radio);
        else c.fillRect(p.x, p.y, p.w, p.h);
        break;
      case "rayos":
        dibujarRayos(c, p.x, p.y, p.color);
        break;
      case "resplandor":
        dibujarResplandor(c, p.x, p.y, p.radio, p.color);
        break;
      case "papel":
        c.save();
        c.translate(p.x, p.y);
        c.rotate((p.giro * Math.PI) / 180);
        c.fillStyle = p.color;
        c.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        c.restore();
        break;
      case "estrella":
        c.save();
        c.translate(p.x, p.y);
        c.fillStyle = p.color;
        c.beginPath();
        c.moveTo(0, -p.radio);
        for (let i = 0; i < 4; i++) {
          // Cada punta se une con la que sigue por una curva que pasa cerca del centro.
          c.quadraticCurveTo(0.175 * p.radio, -0.175 * p.radio, p.radio, 0);
          c.rotate(Math.PI / 2);
        }
        c.fill();
        c.restore();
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
      case "figura":
        if (imagenes.figurantes) imagenes.figurantes.figura(c, p);
        else llamaEnSuLugar(c, p);
        break;
      case "premio":
        imagenes.figurantes?.premio(c, p);
        break;
      case "llama": {
        c.fillStyle = COLOR.oro;
        redondeado(c, p.x, p.y, p.lado, p.lado, p.lado * 0.24);
        const alto = Math.round(p.lado * 0.66);
        dibujarLlama(c, p.x + (p.lado - alto * 0.85) / 2, p.y + (p.lado - alto) / 2, alto, COLOR.tinta);
        break;
      }
      case "lugar":
        dibujarLugar(c, p.x, p.y, p.alto, p.color);
        break;
      case "logo":
        if (!imagenes.logo) break;
        c.imageSmoothingQuality = "high";
        c.drawImage(imagenes.logo, p.x, p.y, p.w, p.h);
        break;
      case "tela":
        imagenes.tela?.pintar(c, p);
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
export async function lienzoDe(planDe: (medir: Medidor) => Plan, imagenes: Imagenes = {}): Promise<HTMLCanvasElement> {
  const lienzo = document.createElement("canvas");
  const c = lienzo.getContext("2d");
  if (!c) throw new Error("sin lienzo 2d");
  const plan = planDe(medidorDe(c));
  await imagenes.figurantes?.preparar?.(plan);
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
    try {
      return await new Promise<Blob | null>((r) => lienzo.toBlob(r, "image/png"));
    } finally {
      // Safari tarda en recuperar estos píxeles. Liberarlos solo cuando toBlob haya terminado.
      lienzo.width = lienzo.height = 0;
    }
  } catch {
    return null;
  }
}
