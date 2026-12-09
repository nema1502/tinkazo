/**
 * Las pantallas de después del sorteo en la página del celular: Ganaste con lo que hace falta para recibir el premio (el código y
 * dónde se entrega en una campaña de personas, Recibir mi premio en una de cuentas), el resultado de quien no ganó, la salida de la
 * lista y la campaña terminada con el resultado que recuerda el celular. Ninguna es de la primera pintura (la vista previa,
 * anotarse y la espera): bajan en su propio trozo, que la página pide sola cuando quedó pintada (`celular.ts`), así la entrada
 * que baja cada celular antes de mostrar algo no las trae. Pintan con los textos del HTML de la página, que el armado suma desde
 * `partes-del-celular.ts`.
 */

import type { Lang } from "../idioma";
import type { NetworkName } from "../stellar/config";
import {
  boton,
  parrafo,
  pintarResultado,
  pintarTerminoSinResultado,
  premioDeQuienGano,
  premioEnIdioma,
  seccion,
  titulo,
} from "./adentro";
import type { DepsDelCelular, MotivoDeSalida } from "./celular";
import { SIN_CUENTA, type MemoriaDeCampana } from "./memoria";
import { caja, conDestacado, marcaDeTilde, pintarAviso } from "./piezas";
import type { VarianteDeGanaste } from "./premio";
import { destinoDeRecibir } from "./recibir";
import { sustituir } from "./sustituir";

const CLAVES_DE_SALIDA: Record<MotivoDeSalida, string> = {
  repetida: "cpMotivoRepetida",
  evento: "cpMotivoEvento",
  pidio: "cpMotivoPidio",
  otro: "cpMotivoOtro",
};

/**
 * Lo más que Recibir espera a la comparación de la sesión con la cuenta. La comparación corta sola a los 2,5 segundos y espera
 * hasta 12 una renovación del token en vuelo (`sesion-confirmar.ts`): esto solo destraba el botón si algo colgara antes.
 */
export const TOPE_DE_RECIBIR_MS = 15_000;

function enlaceComprobante(raiz: HTMLElement, deps: DepsDelCelular, url: string): void {
  const enlace = document.createElement("a");
  enlace.className = "cmp-suave";
  enlace.href = url;
  enlace.textContent = deps.tx("cpComoSeEligio");
  raiz.append(enlace);
}

/**
 * El resultado favorable y el camino para recibir el primer premio. La línea de siempre pide dejar la cuenta lista. Con la
 * variante de `premio.ts` (cuando la cuenta de este navegador es de las que cambian algo) dice lo que de verdad corresponde, y
 * con una cuenta que se usó en otro navegador la principal pasa a llevar el enlace allá y Recibir queda de texto.
 */
export function pintarGano(
  raizPrincipal: HTMLElement,
  deps: DepsDelCelular,
  datos: {
    avisado: boolean;
    comprobante: string | null;
    variante?: VarianteDeGanaste | null;
    codigo?: string | null;
    /** Solo personas: la sala ya no existe. En lugar de dónde se entrega el premio va la línea de que el sorteo terminó. */
    termino?: boolean;
  },
): void {
  const raiz = seccion(raizPrincipal, "#cmp-estado", "cmp-estado cmp-gano cmp-dos");
  if (!raiz) return;
  const izq = caja("cmp-izq cmp-hero");
  izq.append(marcaDeTilde());
  titulo(izq, deps.tx("cpGanaste"));
  parrafo(izq, premioDeQuienGano(deps), "cmp-premio-resultado");
  // En una campaña de personas no hay nada que recibir desde el celular: la misma pantalla trae el código y, mientras no llegó,
  // dice dónde se entrega el premio. Con la sala ya terminada, con código o sin él, dice que hable con quien organiza.
  if (deps.persona && (!lineaDelCodigo(izq, deps, datos.codigo) || datos.termino)) {
    parrafo(izq, deps.tx(datos.termino ? "cpTerminoGanaste" : "cpEntregaL"), "cmp-apoyo");
  }
  // El enlace para ver cómo se eligió va al pie del bloque, y el cartel del stand arriba del bloque.
  if (datos.comprobante) enlaceComprobante(izq, deps, datos.comprobante);
  if (datos.avisado) {
    const der = caja("cmp-der");
    parrafo(der, deps.tx("cpTeEsperan"), "cmp-cartel");
    raiz.append(der);
  }
  raiz.append(izq);
  // Sin botón de recibir ni línea que lo pida: quien ganó se lo muestra a quien organiza.
  if (deps.persona) return;
  const accion = caja("cmp-accion");
  raiz.append(accion);
  parrafo(accion, datos.variante?.linea ?? deps.tx("cpParaRecibir"), "cmp-apoyo");
  const llevar = datos.variante?.llevar;
  if (!llevar) {
    boton(accion, deps.tx("cpRecibir"), "primary", deps.recibir);
    return;
  }
  boton(accion, llevar.texto, "primary", () => llevar.alHacer(accion));
  boton(accion, deps.tx("cpRecibir"), "cmp-de-texto", deps.recibir);
}

/** Cuatro cifras, y nada más: lo que la sala da a quien ganó. Cualquier otra cosa no se muestra. */
const ES_CODIGO = /^[0-9]{4}$/u;

/** El código de entrega de quien ganó, con la línea que dice que se lo muestre a quien organiza. Sin código válido no pone nada y dice false. */
function lineaDelCodigo(destino: HTMLElement, deps: DepsDelCelular, codigo: string | null | undefined): boolean {
  if (!codigo || !ES_CODIGO.test(codigo)) return false;
  conDestacado(parrafo(destino, "", "cmp-apoyo cmp-codigo-linea"), deps.tx("cpTuCodigo"), "codigo", codigo, "cmp-hora cmp-codigo");
  return true;
}

/** El resultado cuando la cuenta de este celular no fue elegida. */
export function pintarOtra(
  raizPrincipal: HTMLElement,
  deps: DepsDelCelular,
  datos: { comprobante: string | null },
): void {
  pintarResultado(
    raizPrincipal,
    "cmp-estado cmp-otra",
    { titulo: deps.tx("cpOtraPersona"), apoyo: [deps.tx("cpGracias")] },
    datos.comprobante ? { texto: deps.tx("cpComoSeEligio"), enlace: datos.comprobante } : null,
  );
}

/** La salida de la lista siempre explica el motivo que informó la sala. */
export function pintarSalio(raizPrincipal: HTMLElement, deps: DepsDelCelular, motivo: MotivoDeSalida): void {
  pintarResultado(raizPrincipal, "cmp-estado cmp-salio", {
    titulo: deps.tx("cpSaliste"),
    apoyo: [
      sustituir(deps.tx("cpTeSacaron"), { motivo: deps.tx(deps.persona && motivo === "repetida" ? "cpMotivoRepetidaPersona" : CLAVES_DE_SALIDA[motivo]) }),
      deps.tx("cpSiFueError"),
    ],
    problema: true,
  }, null);
}

/**
 * El cierre conserva lo que este celular llegó a saber del resultado. Quien ganó sigue viendo que ganó y puede
 * recibir su premio: la campaña terminó, pero el premio se recibe aunque ya no esté en el stand.
 * `ganaba`, solo en una campaña de personas: la sala terminó con Ganaste a la vista. La pantalla sigue siendo Ganaste, con el
 * código que la página ya tenía y la línea de que el sorteo terminó. Sin resultado que recordar es el aviso público de la entrada.
 */
export function pintarTermino(
  raizPrincipal: HTMLElement,
  deps: DepsDelCelular,
  memoria: MemoriaDeCampana | null,
  ganaba: { codigo: string | null; comprobante: string | null } | null = null,
): void {
  const gano = memoria?.resultado === "gano";
  if (ganaba) {
    pintarGano(raizPrincipal, deps, { avisado: false, ...ganaba, termino: true });
    return;
  }
  if (gano && !deps.persona) {
    pintarGano(raizPrincipal, deps, { avisado: false, comprobante: memoria?.comprobante ?? null });
    return;
  }
  if (!memoria?.resultado) {
    pintarTerminoSinResultado(raizPrincipal, deps);
    return;
  }
  // En una campaña de personas la sala ya no existe: desde el celular no se puede recibir nada. Quien ganó sigue sabiéndolo, y
  // se le dice con quién hablar.
  const apoyo = gano ? [premioDeQuienGano(deps), deps.tx("cpTerminoGanaste")] : [deps.tx("cpOtraPersona"), deps.tx("cpGracias")];
  pintarResultado(
    raizPrincipal,
    "cmp-estado cmp-termino",
    {
      titulo: deps.tx(gano ? "cpGanaste" : "cpTermino"),
      rotulos: [sustituir(deps.tx("cpTitulo"), { empresa: deps.campana.empresa.nombre })],
      apoyo,
    },
    memoria.comprobante ? { texto: deps.tx("cpComoSeEligio"), enlace: memoria.comprobante } : null,
  );
}

/**
 * El premio de un recuerdo en el idioma pedido, armado con sus datos. Un recuerdo de antes, o con datos que no sirven, trae solo
 * el texto ya escrito, y vuelve tal cual.
 */
export const premioRecordadoEnIdioma = (m: MemoriaDeCampana, tx: (clave: string) => string, idioma: Lang): string =>
  m.premioDatos ? premioEnIdioma(m.premioDatos, tx, idioma) : m.premio ?? "";

/**
 * La sala ya no está (se borra a las 24 horas) pero este celular recuerda la campaña: quien ganó ve de nuevo Recibir mi premio y
 * quien no, el comprobante. Sin esto, la ganadora que vuelve al otro día vería que el QR no es del stand. En una campaña de
 * personas no hay cuenta con que recibir: quien ganó ve Ganaste, el premio que recuerda este celular y que hable con quien
 * organiza, como en el cierre de la página abierta. La pinta `participar.ts` antes de montar el celular, en su sección de avisos.
 */
export function pintarSalaTerminada(
  avisos: HTMLElement,
  recuerdo: MemoriaDeCampana,
  tx: (clave: string) => string,
  idioma: Lang,
  red: NetworkName,
): void {
  const comoSeEligio = recuerdo.comprobante ? { texto: tx("cpComoSeEligio"), enlace: recuerdo.comprobante } : null;
  if (recuerdo.resultado !== "gano") pintarAviso(avisos, tx("cpTermino"), comoSeEligio);
  else if (recuerdo.cuenta !== SIN_CUENTA) {
    pintarAviso(avisos, tx("cpTermino"), { texto: tx("cpRecibir"), alHacer: () => location.assign(destinoDeRecibir(red)) });
  } else {
    const apoyo = [tx("cpTerminoGanaste")];
    if (recuerdo.premio) apoyo.unshift(premioRecordadoEnIdioma(recuerdo, tx, idioma));
    pintarResultado(avisos, "cmp-estado cmp-termino", { titulo: tx("cpGanaste"), apoyo }, comoSeEligio);
  }
}

/**
 * Antes de ir a recibir, si la sesión de este navegador es de otra cuenta que la recordada. Quien recargó ya anotada vive de lo
 * que recordaba este navegador, sin haber retomado la sesión del proveedor: en un celular compartido la sesión de ahora puede ser
 * la de otra persona, y esa no recibe el premio de esta cuenta. Se compara acá, que es cuando hace falta (son pedidos al servicio
 * de cuentas). El botón queda ocupado desde el toque. La comparación tiene su tope y no sigue con una renovación del token a medias
 * (`sesion-confirmar.ts`), y este tope solo destraba Recibir si algo colgara antes, como bajar lo que hace falta. Sin respuesta, o
 * con una falla, dice que no: Recibir sigue y el sitio lo resuelve con la cuenta que tenga.
 */
export async function laSesionEsDeOtraAlRecibir(deps: DepsDelCelular, cuenta: string, toque?: Event): Promise<boolean> {
  const boton = toque?.currentTarget instanceof HTMLButtonElement ? toque.currentTarget : null;
  boton?.setAttribute("aria-busy", "true");
  if (boton) boton.disabled = true;
  let reloj = 0;
  try {
    // La comparación se baja con lo de Ganaste: solo la necesita quien recargó y toca Recibir.
    return await Promise.race([
      import("./premio").then((m) => m.laSesionEsDeOtra(deps, cuenta), () => false),
      new Promise<false>((resolver) => {
        reloj = window.setTimeout(() => resolver(false), TOPE_DE_RECIBIR_MS);
      }),
    ]);
  } finally {
    window.clearTimeout(reloj);
    boton?.removeAttribute("aria-busy");
    if (boton) boton.disabled = false;
  }
}
