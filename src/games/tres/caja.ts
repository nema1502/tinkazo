import { WebGLRenderer, type Material, type Object3D, type Scene, type Texture } from "three";
import { ajustes3D, type Ajustes3D } from "./calidad";
import { sinAzarDeTres } from "./ids";

/**
 * El 3D adentro de una caja de la página (la vitrina de juegos, #626), y no en la pantalla del show: un lienzo y un contexto
 * de WebGL propios, del tamaño de la caja, que se reusan al pasar de un juego a otro. Quien monta un juego con una `Caja3D`
 * (`OpcionesMotor.caja`, `OpcionesFabrica3D.caja`) dibuja en este lienzo: no toca `#tres-canvas`, no mide el aparato y al
 * destruirse deja el contexto vivo para el juego que sigue. El show nunca pasa una caja y no cambia en nada.
 *
 * Este archivo importa three.js: se carga solo con `import()`.
 */
export interface Caja3D {
  readonly renderer: WebGLRenderer;
  readonly canvas: HTMLCanvasElement;
  /** Lo que se gasta dibujando: sin mapa de sombras y con un cuarto de las partículas. */
  readonly ajustes: Ajustes3D;
  /** Se dibuja una vez y queda así, en un celular: lo de la placa va de a poco antes de ese cuadro (`armado.ts`). */
  readonly quieta: boolean;
  /** La placa todavía está armando lo de esa escena: no se dibujó nada. */
  armando: boolean;
  /** Suelta de la placa todo lo que cuelga de una escena que ya no se dibuja, sin soltar el contexto. */
  limpiar(escena: Scene): void;
  /** Suelta el lienzo y le devuelve el contexto al navegador. Después no sirve más. */
  soltar(): void;
}

/**
 * Con qué se dibuja en la caja: lo del nivel medio (la sombra de óvalo y los bordes suaves, que en una carta chica se notan)
 * con un cuarto de las partículas. Es una carta de unos 360 por 250: ocho veces menos píxeles que una pantalla.
 * `quieta`: la que se dibuja una vez y queda así, en un celular, va con todos los puntos de su pantalla.
 */
export function ajustesDeLaCaja(dpr: number, quieta = false): Ajustes3D {
  return { ...ajustes3D("media", { celular: false, dpr, compartir: false }), pixelRatio: Math.min(quieta ? 3 : 2, Math.max(1, dpr || 1)), particulas: 0.25 };
}

/**
 * Los píxeles que se dibujan, como mucho. Una carta queda muy por debajo, con la densidad de su aparato. Cuando la caja es la
 * pantalla entera (el fondo de `../../ui/mundo/escenario.ts`), un monitor denso pedía más de cinco millones por cuadro.
 */
export const PIXELES_DE_LA_CAJA = 1_500_000;
/** Y la quieta, que paga un solo cuadro: el fondo de un celular de 412 por 785 y casi 3 de densidad entra entero. */
export const PIXELES_DE_LA_QUIETA = 2_000_000;

/** Crea la caja, o devuelve null si el navegador no da un contexto. */
export function crearCaja3D(dpr: number, quieta = false): Caja3D | null {
  let renderer: WebGLRenderer;
  const ajustes = ajustesDeLaCaja(dpr, quieta), tope = quieta ? PIXELES_DE_LA_QUIETA : PIXELES_DE_LA_CAJA;
  try {
    renderer = sinAzarDeTres(() => new WebGLRenderer({ antialias: ajustes.antialias, alpha: false, powerPreference: "low-power" }));
  } catch (err) {
    console.warn("[vitrina] no arrancó el 3D, queda la imagen", err);
    return null;
  }
  // Cada juego pide su tamaño y su densidad por estas dos puertas (`motor.ts`, `../llamas/carrera-3d.ts`), y `setPixelRatio` pasa
  // por `setSize`: el tope se cuida en una sola.
  renderer.setSize = (w, h) => renderer.setDrawingBufferSize(w, h, Math.min(ajustes.pixelRatio, Math.sqrt(tope / Math.max(1, w * h))));
  renderer.setPixelRatio(ajustes.pixelRatio);
  return {
    renderer,
    canvas: renderer.domElement,
    ajustes,
    quieta,
    armando: false,
    limpiar(escena) {
      escena.traverse(soltarDeLaPlaca);
      escena.clear();
      renderer.renderLists.dispose();
      // El color de fondo que dejó un juego no pasa al que sigue.
      renderer.setClearColor(0x000000, 1);
    },
    soltar() {
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
    },
  };
}

/** La geometría, los materiales y las texturas de una cosa de la escena. Soltar dos veces lo mismo no hace nada. */
function soltarDeLaPlaca(o: Object3D): void {
  const cosa = o as Object3D & { geometry?: { dispose(): void }; material?: Material | Material[]; isInstancedMesh?: boolean; dispose?: () => void };
  cosa.geometry?.dispose();
  for (const m of Array.isArray(cosa.material) ? cosa.material : cosa.material ? [cosa.material] : []) {
    (m as Material & { map?: Texture | null }).map?.dispose();
    m.dispose();
  }
  if (cosa.isInstancedMesh) cosa.dispose?.();
}
