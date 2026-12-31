import { listHash } from "../protocol/canonical";
import { bytesToHex } from "../protocol/quicknet";
import { laCuentaEstaTapada } from "./cuenta-tapada";
import { ponerEtiquetas } from "../equipos/etiquetas";
import { type Apartada, conSusNombres, escribir as ponerLasQueEsperan, estaApartada, leer as lasQueEsperan, loQueVaConElla, reponerLoQueVaConElla } from "./apartadas";
import { laOtraDe } from "./misma-persona";
import { AVISO_BORRAR_LO_SUYO } from "./noche-guardada";
import { esDeUnaCampana } from "./pagina-de-campana";

/**
 * La lista armada y sin sortear sobrevive a cerrar la pestaña (#744): además del borrador de la pestaña (`participants.ts`), queda en este
 * aparato por un día desde que se escribió, solo con la cuenta adentro y para esa cuenta. Vuelve sola como al recargar. Se borra al sellar, al vaciar y al
 * salir, que también la saca del cuadro: en una compu compartida no le queda a la vista a quien viene después. Salir lo pregunta antes
 * (`salir-con-lista.ts`). Cambiar de cuenta no es salir: la espera, también si el cambio fue en otra pestaña, hasta que alguien salga.
 * Sin cuenta, dura lo que la pestaña. No sale del navegador.
 *
 * Una lista que esta pestaña ya guardó y nadie cambió se vuelve a escribir solo si sigue siendo la guardada de esta cuenta. Si se selló en
 * otra pestaña, si se guardó otra después o si quien la armó salió, lo que quedó en el cuadro no vuelve a guardarse hasta que se cambie.
 *
 * Las que esperan apartadas (`lista-apartada.ts`) van guardadas con ella, y al sellarla o vaciarla la última toma su lugar: ninguna se pierde.
 */
const CLAVE = "tinkazo.lista-un-dia";
export const DURA_MS = 24 * 3_600_000;
/** En la pestaña: la huella de la última lista que guardó o repuso. Sus nombres no. */
const ULTIMA = "tinkazo.lista-un-dia-huella";

interface Guardada {
  cuenta: string;
  t: number;
  borrador: string;
  con: Record<string, string>;
  /** Los nombres de una lista de equipos, que lleva cuentas: sin ellos volvería con 56 letras por renglón. */
  nombres?: Apartada["nombres"];
  esperan?: Apartada[];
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

function laUltima(): string | null {
  try {
    return sessionStorage.getItem(ULTIMA);
  } catch {
    return null;
  }
}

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
    if (hace >= 0 && hace < DURA_MS) return { cuenta: g.cuenta, t: g.t, borrador: g.borrador, con: g.con ?? {}, ...(Array.isArray(g.nombres) ? { nombres: g.nombres } : {}), ...(Array.isArray(g.esperan) ? { esperan: g.esperan } : {}) };
    borrarLaGuardada();
  } catch {
    /* sin almacenamiento, o rota: no hay nada que devolver */
  }
  return null;
}

const escribir = (g: Guardada): void => localStorage.setItem(CLAVE, JSON.stringify(g));

/**
 * Se selló o se vació la de esta pestaña: no se devuelve más, y la próxima lista se guarda aunque sea la misma. Si la guardada se
 * armó en otra pestaña, o es una que espera apartada (`lista-apartada.ts`), lo que se selló o se vació es otra: sigue guardada.
 */
export function olvidarLaDeUnDia(): void {
  const g = leer();
  try {
    if (g && huellaDe(g.borrador) === laUltima() && !estaApartada(textoDe(g.borrador))) {
      const esperan = lasQueEsperan(), sigue = esperan.pop();
      if (sigue?.borrador) escribir({ cuenta: g.cuenta, t: g.t, borrador: sigue.borrador, con: sigue.con ?? {}, ...(sigue.nombres.length ? { nombres: sigue.nombres } : {}), esperan });
      else borrarLaGuardada();
    }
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

/**
 * Lo que hay en el cuadro es la gente que dejó un sorteo: se da por ya guardada en esta pestaña, así hasta que alguien la cambie no queda en
 * el aparato, no ocupa el lugar de la que se estaba armando y Salir no pregunta por ella.
 */
export function laDejoUnSorteo(texto: string): void {
  try {
    if (texto.trim()) sessionStorage.setItem(ULTIMA, bytesToHex(listHash([texto])));
    else sessionStorage.removeItem(ULTIMA);
  } catch {
    /* sin almacenamiento no hay nada guardado que cuidar */
  }
}

/** Si salir de esa cuenta borra una lista guardada en este aparato, aunque se haya armado en otra pestaña. */
export function hayUnaGuardadaDe(de: string | null): boolean {
  const g = leer();
  return g !== null && suya(g, de);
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
    const { nombres } = conSusNombres(textoDe(borrador)), esperan = lasQueEsperan();
    escribir({ cuenta, t: laMisma?.t ?? Date.now(), borrador, con: loQueVaConElla(), ...(nombres.length ? { nombres } : {}), ...(esperan.length ? { esperan } : {}) });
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

/** Oye quién entra y quién sale. La lista de una cuenta no se le muestra a otra. `adentro`: quien ya había entrado cuando esto llegó. */
export function guardarLaListaUnDia(lista: LaLista, adentro: string | null): void {
  cuadro = lista.cuadro;
  // Al abrir, aunque no entre nadie: los nombres no quedan más de un día en una compu compartida.
  leer();
  const conLaCuenta = (quien: string | null): void => {
    cuenta = quien;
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
      reponerLoQueVaConElla(g.con);
      if (g.esperan && !lasQueEsperan().length) ponerLasQueEsperan(g.esperan);
    } catch {
      /* sin almacenamiento, la lista vuelve sola */
    }
    if (g.nombres) ponerEtiquetas(new Map(g.nombres), "equipos");
    lista.reponer(g.borrador);
  };
  document.addEventListener("tinkazo:sesion", (e) => conLaCuenta((e as CustomEvent<string | null>).detail));
  if (adentro !== null) conLaCuenta(adentro);
  document.addEventListener(AVISO_BORRAR_LO_SUYO, (e) => {
    const cuentas = (e as CustomEvent<string[]>).detail, g = leer();
    // También la que esta pestaña guardó o repuso con otra cuenta, antes de cambiar.
    if (g && ([...cuentas, cuenta].some((de) => suya(g, de)) || huellaDe(g.borrador) === laUltima())) borrarLaGuardada();
    const habia = cuentas.length > 0 || cuenta !== null;
    cuenta = null;
    // La de una campaña se pregunta aparte (`salir-campana.ts`), y la de un sorteo en pantalla espera a su cuenta (`noche-guardada.ts`).
    if (habia && cuadro?.isConnected && !esDeUnaCampana()) lista.vaciar();
  });
}
