/**
 * La línea que dice cómo quedó guardado el sorteo, en la escena de una sola persona (#773): va en su renglón, entre el nombre y los
 * botones, y la escena le deja ese alto. Con todos juntos ya es un renglón más de la lista (`show.css`).
 */

/** Lo que usa de la escena, como `que-sigue.ts`: su hueco sobre los botones y volver a acomodarla. */
interface EscenaConHueco {
  readonly raiz: HTMLElement;
  hueco: number;
  medir: () => void;
}

/** El aire entre la línea y los botones. El mismo número está en su regla de `show.css`. */
export const AIRE_DEL_RENGLON = 10;

/** Guardando y Guardado son solo para el lector: no ocupan lugar. */
const NO_SE_VE: ReadonlySet<string> = new Set(["guardando", "guardado"]);

/** Le guarda su renglón a la línea. Devuelve qué hacer cuando cambia lo que dice (`seguirLaGrabacion`). */
export function guardarElRenglon(c: EscenaConHueco, linea: HTMLElement): () => void {
  if (!c.raiz.classList.contains("sg-gano")) return () => undefined;
  // Con la tira de juegos abierta, la línea espera debajo: la tira ya le pidió a la escena ese lugar.
  const alto = (): number => (linea.hidden || NO_SE_VE.has(linea.dataset.grabacion ?? "") || c.raiz.classList.contains("sg-con-tira") ? 0 : linea.offsetHeight + AIRE_DEL_RENGLON);
  const medir = c.medir;
  let guardado = 0, midiendo = false;
  c.medir = () => {
    if (midiendo) return medir();
    midiendo = true;
    const { hueco } = c;
    try {
      // El ancho de la línea lo pone la escena: con otro tamaño de pantalla puede ocupar otros renglones, y se mide otra vez.
      for (let vez = 0; vez < 2; vez++) {
        guardado = alto();
        c.hueco = hueco + guardado;
        medir();
        if (alto() === guardado) break;
      }
    } finally {
      c.hueco = hueco;
      midiendo = false;
    }
  };
  return () => {
    if (alto() !== guardado) c.medir();
  };
}
