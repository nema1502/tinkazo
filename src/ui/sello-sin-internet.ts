import { t } from "../i18n";
import { comoEstaInternet } from "../stellar/como-esta-internet";

/**
 * Internet se corta con el sello en camino.
 *
 * Los pedidos del sello tienen sus propios plazos y juntos pasaban de los cuarenta segundos: mientras tanto la tecla decía que estaba
 * guardando, y quien organiza no se enteraba de que se había quedado sin internet. Acá se mira aparte, y se dice en la línea de la tecla,
 * que es donde está mirando. Cuando vuelve, la línea se va sola.
 */

/** Cada cuánto se mira. */
export const CADA_MIRADA_MS = 1_000;
/** Cuánto puede pasar sin que el sello avance antes de preguntarle al propio sitio: un wifi sin internet figura conectado. */
export const QUIETO_MS = 3_000;

export const ID_DE_LA_LINEA = "sello-sin-internet";

export interface Vigia {
  /** El sello avanzó un paso: hay internet, y vuelve a contar. */
  paso(): void;
  /** Se cortó en algún momento de este intento, o está cortado ahora. */
  seCorto(): Promise<boolean>;
  /** Cuándo vuelve. Si no está cortado, enseguida. */
  cuandoVuelva(): Promise<void>;
  soltar(): void;
}

/** `sigueSolo`: cuando vuelva no hace falta otro toque, y la línea lo dice. */
export function vigilarInternet(sigueSolo: boolean, mirar: typeof comoEstaInternet = comoEstaInternet): Vigia {
  let sin = false, corto = false, mirando: Promise<void> | null = null, ultimo = Date.now(), suelta = false;
  const esperan = new Set<() => void>();
  const linea = (): void => {
    const ya = document.getElementById(ID_DE_LA_LINEA);
    if (!sin) return ya?.remove();
    if (ya) return;
    const p = document.createElement("p");
    p.id = ID_DE_LA_LINEA;
    p.className = "txstatus bad";
    p.setAttribute("role", "alert");
    p.dataset.i = sigueSolo ? "selloSinInternetSolo" : "selloSinInternet";
    p.textContent = t(p.dataset.i);
    document.getElementById("seal-status")?.after(p);
  };
  const preguntar = (): Promise<void> =>
    (mirando ??= mirar()
      .catch(() => "bien" as const)
      .then((como) => {
        mirando = null;
        if (suelta) return;
        sin = como === "sin";
        corto ||= sin;
        linea();
        if (sin) return;
        ultimo = Date.now();
        for (const f of esperan) f();
        esperan.clear();
      }));
  const reloj = setInterval(() => {
    if (sin || navigator.onLine === false || Date.now() - ultimo >= QUIETO_MS) void preguntar();
  }, CADA_MIRADA_MS);
  const cambio = (): void => void preguntar();
  addEventListener("online", cambio);
  addEventListener("offline", cambio);
  return {
    paso: () => void (ultimo = Date.now()),
    async seCorto() {
      if (!corto) await preguntar();
      return corto;
    },
    async cuandoVuelva() {
      await preguntar();
      if (sin && !suelta) await new Promise<void>((r) => esperan.add(r));
    },
    soltar() {
      suelta = true;
      sin = false;
      clearInterval(reloj);
      removeEventListener("online", cambio);
      removeEventListener("offline", cambio);
      linea();
      for (const f of esperan) f();
      esperan.clear();
    },
  };
}
