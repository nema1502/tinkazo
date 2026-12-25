import { listHash } from "../protocol/canonical";
import { bytesToHex } from "../protocol/quicknet";
import { laCuentaEstaTapada } from "./cuenta-tapada";
import { laOtraDe } from "./misma-persona";
import { AVISO_SE_FUE } from "./noche-guardada";
import { esDeUnaCampana } from "./pagina-de-campana";

/**
 * La lista armada y sin sortear sobrevive a cerrar la pestaña (#744): además del borrador de la pestaña (`participants.ts`), queda en este
 * aparato por un día desde que se escribió, solo con la cuenta adentro y para esa cuenta. Vuelve sola como al recargar. Se borra al sellar, al vaciar y al
 * salir, que también la saca del cuadro: en una compu compartida no le queda a la vista a quien viene después. Cambiar de cuenta no es salir.
 * Sin cuenta, dura lo que la pestaña. No sale del navegador.
 *
 * Una lista que esta pestaña ya guardó y nadie cambió se vuelve a escribir solo si sigue siendo la guardada de esta cuenta. Si se selló en
 * otra pestaña, si se guardó otra después o si quien la armó salió, lo que quedó en el cuadro no vuelve a guardarse hasta que se cambie.
 */
const CLAVE = "tinkazo.lista-un-dia";
export const DURA_MS = 24 * 3_600_000;
/** En la pestaña: la huella de la última lista que guardó o repuso. Sus nombres no. */
const ULTIMA = "tinkazo.lista-un-dia-huella";
/** Lo que la pestaña guarda aparte de esa lista: el juego de cada premio y cómo salen. */
const CON_ELLA = ["tinkazo.juego-por-premio", "tinkazo.como-salen"];

interface Guardada {
  cuenta: string;
  t: number;
  borrador: string;
  con: Record<string, string>;
}

let cuenta: string | null = null;
/** El cuadro de la lista. Si ya no está en la página, lo que quedó en camino no guarda ni repone nada. */
let cuadro: HTMLElement | null = null;

const suya = (g: Guardada, de: string | null): boolean => de !== null && (g.cuenta === de || g.cuenta === laOtraDe(de));

/** Los nombres de un borrador, tal como están escritos. */
function textoDe(borrador: string): string {
  try {
    const { texto } = JSON.parse(borrador) as { texto?: unknown };
    return typeof texto === "string" ? texto : "";
  } catch {
    return "";
  }
}
const huellaDe = (borrador: string): string => bytesToHex(listHash([textoDe(borrador)]));

function borrarLaGuardada(): void {
  try {
    localStorage.removeItem(CLAVE);
  } catch {
    /* sin almacenamiento no había nada */
  }
}

/** Lo guardado. Lo que ya pasó su día, o es de cuando el reloj del aparato estaba adelantado, se borra acá, sea de la cuenta que sea. */
function leer(): Guardada | null {
  try {
    const g = JSON.parse(localStorage.getItem(CLAVE) ?? "null") as Partial<Guardada> | null;
    if (!g || typeof g.cuenta !== "string" || typeof g.t !== "number" || typeof g.borrador !== "string") return null;
    const hace = Date.now() - g.t;
    if (hace >= 0 && hace < DURA_MS) return { cuenta: g.cuenta, t: g.t, borrador: g.borrador, con: g.con ?? {} };
    borrarLaGuardada();
  } catch {
    /* sin almacenamiento, o rota: no hay nada que devolver */
  }
  return null;
}

/** Se selló o se vació: no queda nada que devolver, y la próxima lista se guarda aunque sea la misma. */
export function olvidarLaDeUnDia(): void {
  borrarLaGuardada();
  try {
    sessionStorage.removeItem(ULTIMA);
  } catch {
    /* ídem */
  }
}

/** Un sorteo que se retoma ocupa el cuadro (`seguir-el-sorteo.ts`): la que se estaba armando no se selló, y sigue guardada. */
export function sinOlvidarLaDeUnDia(hacer: () => void): void {
  try {
    const guardada = localStorage.getItem(CLAVE), ultima = sessionStorage.getItem(ULTIMA);
    hacer();
    if (guardada !== null) localStorage.setItem(CLAVE, guardada);
    if (ultima !== null) sessionStorage.setItem(ULTIMA, ultima);
  } catch {
    /* sin almacenamiento no había nada */
  }
}

/** Junto con el borrador de la pestaña. `null`: no hay nada escrito. */
export function guardarUnDia(borrador: string | null): void {
  if (!cuenta || !cuadro?.isConnected || laCuentaEstaTapada() || esDeUnaCampana()) return;
  try {
    const g = leer(), ultima = sessionStorage.getItem(ULTIMA);
    if (borrador === null) {
      // Una pestaña que nunca la tuvo no la borra por estar vacía, y nadie borra la de otra cuenta.
      if (ultima !== null && (!g || suya(g, cuenta))) olvidarLaDeUnDia();
      return;
    }
    const huella = huellaDe(borrador), laMisma = g && suya(g, cuenta) && huellaDe(g.borrador) === huella ? g : null;
    if (ultima === huella && !laMisma) return;
    const con = Object.fromEntries(CON_ELLA.flatMap((k): [string, string][] => {
      const v = sessionStorage.getItem(k);
      return v === null ? [] : [[k, v]];
    }));
    localStorage.setItem(CLAVE, JSON.stringify({ cuenta, t: laMisma?.t ?? Date.now(), borrador, con } satisfies Guardada));
    sessionStorage.setItem(ULTIMA, huella);
  } catch {
    /* sin lugar, dura lo que la pestaña */
  }
}

/** Lo que hace la lista (`participants.ts`): si hay algo que no se puede pisar, el borrador de la pestaña, y reponer el que se le pasa. */
interface LaLista {
  cuadro: HTMLElement;
  ocupada: () => boolean;
  borrador: () => string | null;
  reponer: (borrador: string) => void;
  vaciar: () => void;
}

/** Oye quién entra y quién sale. La lista de una cuenta no se le muestra a otra. */
export function guardarLaListaUnDia(lista: LaLista): void {
  cuadro = lista.cuadro;
  // Al abrir, aunque no entre nadie: los nombres no quedan más de un día en una compu compartida.
  leer();
  document.addEventListener("tinkazo:sesion", (e) => {
    cuenta = (e as CustomEvent<string | null>).detail;
    const g = leer();
    if (!cuenta || !cuadro?.isConnected || laCuentaEstaTapada()) return;
    if (lista.ocupada()) {
      // Se armó antes de entrar, o se recargó: desde acá también queda en el aparato. Con solo el premio escrito no hay lista que guardar.
      const b = lista.borrador();
      if (b !== null && textoDe(b).trim()) guardarUnDia(b);
      return;
    }
    if (!g || !suya(g, cuenta) || esDeUnaCampana()) return;
    try {
      sessionStorage.setItem(ULTIMA, huellaDe(g.borrador));
      // Lo que ya se eligió en esta pestaña mientras la cuenta entraba queda.
      for (const k of CON_ELLA) if (typeof g.con[k] === "string" && sessionStorage.getItem(k) === null) sessionStorage.setItem(k, g.con[k]);
    } catch {
      /* sin almacenamiento, la lista vuelve sola */
    }
    lista.reponer(g.borrador);
  });
  document.addEventListener(AVISO_SE_FUE, (e) => {
    const de = (e as CustomEvent<string | null>).detail, g = leer();
    if (g && (suya(g, de) || suya(g, cuenta))) borrarLaGuardada();
    const habia = de !== null || cuenta !== null;
    cuenta = null;
    // La de una campaña se pregunta aparte (`salir-campana.ts`), y la de un sorteo en pantalla espera a su cuenta (`noche-guardada.ts`).
    if (habia && cuadro?.isConnected && !esDeUnaCampana()) lista.vaciar();
  });
}
