/**
 * La línea que dice cómo quedó guardado el sorteo, en la escena de una sola persona (#773): va en su renglón, entre el nombre y lo que
 * haya sobre los botones, y la escena le deja ese alto. Con todos juntos ya es un renglón más de la lista (`show.css`).
 */

/** Lo que usa de la escena, como `que-sigue.ts`: su hueco sobre los botones, qué deja ese hueco y volver a acomodarla. */
interface EscenaConHueco {
  readonly raiz: HTMLElement;
  hueco: number;
  pieCon: (hueco: number) => number;
  /** Cuánto alto le queda a quien ganó si la escena deja ese hueco. */
  tarimaCon: (hueco: number) => number;
  medir: () => void;
}

/** El aire entre la línea y los botones. El mismo número está en su regla de `show.css`. */
export const AIRE_DEL_RENGLON = 10;

/** Guardando y Guardado son solo para el lector: no ocupan lugar. */
const NO_SE_VE: ReadonlySet<string> = new Set(["guardando", "guardado"]);
/** Lo que quien organiza tiene que ver también con la tira de juegos abierta. Lo demás espera a que se cierre. Los mismos están en `show.css`. */
const NO_ESPERA: ReadonlySet<string> = new Set(["no-coincide", "en-la-pagina"]);
/** Lo menos que le queda a quien ganó, si hay de dónde, y lo que se le guarda siempre a la línea: dos renglones y algo. */
export const PISO_DE_QUIEN_GANA = 96;
const DOS_RENGLONES = 78, UN_RENGLON = 44;

/** Con todos juntos la línea es un renglón más, arriba de los botones: lo que ocupa con su aire. Cero si no se ve. */
export function altoDelRenglon(raiz: HTMLElement): number {
  const linea = raiz.querySelector<HTMLElement>(".sg-grab");
  if (!linea || linea.hidden || NO_SE_VE.has(linea.dataset.grabacion ?? "")) return 0;
  const { marginTop, marginBottom } = getComputedStyle(linea);
  return linea.offsetHeight + (parseFloat(marginTop) || 0) + (parseFloat(marginBottom) || 0) + separacion(raiz);
}
/** Lo que la columna de todos juntos deja entre un renglón y el otro. */
export const separacion = (raiz: HTMLElement): number => parseFloat(getComputedStyle(raiz).rowGap) || 0;

/** Le guarda su renglón a la línea. Devuelve qué hacer cuando cambia lo que dice (`seguirLaGrabacion`). */
export function guardarElRenglon(c: EscenaConHueco, linea: HTMLElement): () => void {
  if (!c.raiz.classList.contains("sg-gano")) {
    let ocupaba = 0;
    return () => {
      const ocupa = altoDelRenglon(c.raiz);
      // Con lo guardado en duda se fue el QR: se acomoda aunque el renglón mida lo mismo.
      if (ocupa === ocupaba && linea.dataset.grabacion !== "no-coincide") return;
      ocupaba = ocupa;
      c.medir();
    };
  }
  /** Cuánto lugar pide con la escena ya corrida `hueco`. En una pantalla muy baja no se lo da todo: el texto se corre con el dedo. */
  const alto = (hueco: number): number => {
    const estado = linea.dataset.grabacion ?? "";
    linea.style.removeProperty("max-height");
    linea.style.removeProperty("clip-path");
    if (linea.hidden || NO_SE_VE.has(estado) || (c.raiz.classList.contains("sg-con-tira") && !NO_ESPERA.has(estado))) return 0;
    const pide = linea.offsetHeight + AIRE_DEL_RENGLON, queda = c.tarimaCon(hueco), piso = Math.max(0, Math.min(PISO_DE_QUIEN_GANA, queda - DOS_RENGLONES));
    let da = pide;
    while (da > 0 && c.tarimaCon(hueco + da) < piso) da -= 4;
    if (da === pide) return pide;
    if (da < UN_RENGLON) {
      // No entra ni un renglón: espera a que se cierre la tira.
      linea.style.setProperty("clip-path", "inset(50%)");
      return 0;
    }
    linea.style.maxHeight = `${da - AIRE_DEL_RENGLON}px`;
    return da;
  };
  const medir = c.medir;
  let guardado = 0, midiendo = false;
  c.medir = () => {
    if (midiendo) return medir();
    midiendo = true;
    const { hueco } = c;
    try {
      // El ancho de la línea lo pone la escena: con otro tamaño de pantalla puede ocupar otros renglones, y se mide otra vez.
      for (let vez = 0; vez < 3; vez++) {
        guardado = alto(hueco);
        c.hueco = hueco + guardado;
        medir();
        if (alto(hueco) === guardado) break;
      }
      // Quien abre algo sobre los botones cuenta con que la línea va encima de eso.
      const { pieCon } = c, suyo = guardado;
      if (suyo) c.pieCon = (h) => pieCon(h + suyo) + suyo;
    } finally {
      c.hueco = hueco;
      midiendo = false;
    }
  };
  return () => {
    if (alto(c.hueco) !== guardado) c.medir();
  };
}
