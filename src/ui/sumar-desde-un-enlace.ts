/**
 * Sumar eventos de la página de precios: `/?sumar=1#sortear` abre la ventana de sumar que ya existe. Lo baja `main.ts` con `import()`,
 * solo con `VITE_PRECIO_EMPRESA` y solo si la dirección trae el parámetro.
 *
 * - **Se usa una vez.** El parámetro sale de la dirección antes de abrir nada: recargar, volver atrás o pasar el enlace no la abre de nuevo.
 * - **Nunca en el momento del sorteo** (docs/ux.md, principio 9). Se mira antes de cada paso y otra vez cuando bajó la ventana. Si el
 *   sorteo empezó, el pedido se olvida: tampoco sale después. En la demo, el ensayo y el stand, que no gastan eventos, tampoco se abre.
 * - **Tampoco encima de la lista.** Quien la cambia ya está armando su sorteo, quizá con público: el pedido se olvida.
 * - **Sin cuenta, primero se entra,** y al entrar la ventana se abre sola. Quien cierra la ventana de entrar sin entrar cambió de idea: si
 *   entra más tarde, es para otra cosa. Donde entrar es un botón de la página y no una ventana, el pedido vale un par de minutos. Una sesión
 *   guardada que está volviendo se espera, y con otra ventana abierta se espera a que cierre, también si se abrió mientras bajaba la de sumar.
 * - **Primero lo que va al entrar o al abrir la herramienta.** Se ofrece antes lo de siempre (el cupón del enlace, renovar la sesión,
 *   preparar el aparato). La ventana de sumar espera a que eso termine y a que la página quede un rato sin ventanas.
 * - **Nadie queda sin nada que hacer.** En el modo Prueba abre Oficial o Prueba, dice que los eventos se suman en Oficial, y al pasar a
 *   Oficial el pedido va con la persona. Con la cuenta de Tinkazo, la ventana de sumar de esa cuenta, que hoy ofrece solo el cupón: por
 *   eso la página de precios no muestra el botón donde se entra así (`sePuedeComprar`, en `sitio/precios-nueva-textos.ts`). Con una
 *   billetera propia, que no usa eventos, se dice.
 */
import { sinGrabar } from "../ensayo-modo";
import { getLang } from "../idioma";
import { esSesionPropia, hacerDeLaTecla } from "../ingreso/tecla";
import { cargarLlave } from "../llave/carga";
import { network } from "../stellar/config";
import { avisarQueNoCargo } from "./aviso-no-cargo";
import { colgarElAviso } from "./donde-avisar";
import { TAPA_LA_SALA } from "./tapa-la-sala";
import { currentSession, estadoDeLaCuenta, pedirEntrar, trasLaRetoma } from "./wallet-ui";
import { yaSeOfrecio } from "./ya-se-ofrecio";

export const PARAMETRO_DE_SUMAR = "sumar";
/** Cuánto se espera a que entre, o a que cierre otra ventana. Pasado eso ya está en otra cosa. */
export const ESPERA_MS = 10 * 60_000;
/** Cuánto tarda en saberse que cerró la ventana de entrar sin entrar: al entrar, la ventana se va un momento antes de que haya cuenta. */
export const CAMBIO_DE_IDEA_MS = 3_000;
/** Cuánto vale el pedido donde entrar es un botón de la página: ahí no hay una ventana que cerrar, y pasado eso entra para otra cosa. */
export const ESPERA_SIN_VENTANA_MS = 2 * 60_000;
/** Cuánto tiene que estar la página sin ventanas, con la cuenta adentro, para que no quede nada por ofrecer. */
export const QUIETA_MS = 1_500;
/** Lo más que se espera a que el ingreso diga que ya ofreció lo suyo: con la red muy lenta, la ventana que se pidió sale igual. */
export const TOPE_DE_LO_QUE_SE_OFRECE_MS = 20_000;
const VENTANAS = ".modal-back, .cuenta-lista, .in-ventana";
/** Las ventanas de entrar: la de Tinkazo y la de siempre. */
const DE_ENTRAR = ".in-ventana, .modal-card.login";

const EN_OFICIAL = { es: "Los eventos se suman en Oficial.", en: "You add events in Live." };

const SIN_EVENTOS = {
  es: "Con tu billetera no hace falta sumar eventos. Ya podés sortear.",
  en: "With your wallet you do not need to add events. You can draw now.",
};

/** Lo que mira y abre, para poder probarlo. */
export interface LoQueAbre {
  /** Si el sorteo está en marcha: desde el toque de Sellar hasta la lista siguiente. */
  enElMomento: () => boolean;
  /** La demo, el ensayo o el stand. */
  sinGrabar: () => boolean;
  oficial: () => boolean;
  sesion: () => { label: string; address: string } | null;
  /** Si quien está adentro entró con su cuenta de Tinkazo. */
  esPropia: () => boolean;
  trasLaRetoma: () => Promise<void>;
  entrar: () => void;
  /** Si la cuenta se está abriendo ahora, sin ninguna ventana de esta página. */
  entrando: () => boolean;
  /** Si el ingreso de Tinkazo ya ofreció lo suyo. */
  seOfrecio: () => boolean;
  /** La ventana de sumar, con la cuenta de Google o de correo. */
  sumar: (sigue: () => boolean) => Promise<unknown>;
  /** La ventana de sumar de la cuenta de Tinkazo. */
  sumarConLaPropia: (sigue: () => boolean) => Promise<unknown>;
  elegirElModo: () => Promise<unknown>;
  noCargo: () => void;
}

const deLaPagina = (enElMomento: () => boolean): LoQueAbre => ({
  enElMomento,
  sinGrabar,
  oficial: () => network.name === "mainnet",
  sesion: currentSession,
  // Detrás del literal de la bandera: sin el ingreso propio no hay cuenta de Tinkazo, y el armado no lleva nada de ella.
  esPropia: () => (import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") && esSesionPropia(currentSession()),
  trasLaRetoma,
  entrar: pedirEntrar,
  entrando: () => ["conectando", "retomando"].includes(estadoDeLaCuenta().estado),
  seOfrecio: yaSeOfrecio,
  sumar: async (sigue) => {
    const m = await import("./cuenta-lista-flujo");
    if (!sigue()) return;
    if (!m.aplica()) return decirQueNoHaceFalta();
    return m.abrirSumarSorteos({ desde: "cuenta", sigue });
  },
  sumarConLaPropia: async (sigue) => {
    if (!(import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto")) return;
    // Lo que abre la acción ya está bajado cuando se la llama: entre mirar que no hay un sorteo y la ventana no pasa nada.
    await Promise.all([import("./llave-sello"), cargarLlave(), import.meta.env.VITE_COMPRA_CON_DOLARES === "1" ? import("./comprar-flujo").catch(() => null) : null]);
    // Un pack (#486) se pregunta acá, que sabe si en el medio cambió la lista o se abrió otra ventana. Si no corresponde, lo de siempre.
    if (import.meta.env.VITE_PACKS_QR === "1" || import.meta.env.VITE_PACKS_QR === "piloto") {
      const packs = await import("../packs/arranque").catch(() => null);
      if (packs && (await packs.comprarUnPack(undefined, sigue)) !== null) return;
      packs?.yaSePregunto();
    }
    if (sigue()) hacerDeLaTecla("abrir-sumar");
  },
  elegirElModo: () => import("./modo-ui").then((m) => {
    m.abrirHojaDeModo();
    conElPedido(document.querySelector<HTMLElement>(".modo-back"));
  }),
  noCargo: avisarQueNoCargo,
});

function decirQueNoHaceFalta(): void {
  const el = document.createElement("div");
  el.className = "wallet-notice";
  el.setAttribute("role", "status");
  el.textContent = SIN_EVENTOS[getLang() === "en" ? "en" : "es"];
  colgarElAviso(el);
}

/**
 * La hoja Oficial o Prueba abierta por este enlace: dice por qué salió, y al pasar a Oficial (que vuelve a cargar la página) el pedido
 * vuelve a la dirección, así la ventana de sumar se abre allá. Tengo un cupón y cerrar la hoja son otra cosa, y lo olvidan.
 */
export function conElPedido(hoja: HTMLElement | null): void {
  const pasar = hoja?.querySelector(".modo-cambiar"), titulo = hoja?.querySelector("h3");
  if (!hoja || !pasar || !titulo) return;
  const linea = document.createElement("p");
  linea.className = "modo-cuenta";
  linea.textContent = EN_OFICIAL[getLang() === "en" ? "en" : "es"];
  titulo.after(linea);
  // Antes que el toque del botón, que lee la dirección.
  hoja.addEventListener("click", (e) => {
    if (!(e.target instanceof Node) || !pasar.contains(e.target) || (pasar as HTMLButtonElement).disabled) return;
    const consulta = new URLSearchParams(location.search);
    consulta.set(PARAMETRO_DE_SUMAR, "1");
    ponerLaConsulta(consulta);
  }, true);
}

/** Cambia lo que va después del signo de pregunta, sin cargar la página ni sumar un paso al historial. */
function ponerLaConsulta(consulta: URLSearchParams): void {
  const resto = consulta.toString();
  try {
    history.replaceState(history.state, "", `${location.pathname}${resto ? `?${resto}` : ""}${location.hash}`);
  } catch {
    /* sin historial, la dirección queda como está */
  }
}

/** Saca el parámetro de la dirección, con lo demás tal cual. Devuelve si lo pedía. */
export function tomarElPedido(): boolean {
  const consulta = new URLSearchParams(location.search), pide = consulta.get(PARAMETRO_DE_SUMAR);
  if (pide === null) return false;
  consulta.delete(PARAMETRO_DE_SUMAR);
  ponerLaConsulta(consulta);
  return pide === "1";
}

/** Espera a que se cumpla algo de la página. `false` si antes hay que cortar (`corta`) o llegó la hora de dejarlo (`hasta`). */
function esperar(listo: () => boolean, corta: () => boolean, hasta: number): Promise<boolean> {
  return new Promise((resolver) => {
    const mirar = (): void => {
      const seCorta = corta() || Date.now() >= hasta;
      if (!seCorta && !listo()) return;
      clearInterval(reloj);
      document.removeEventListener("tinkazo:sesion", mirar);
      resolver(!seCorta);
    };
    const reloj = setInterval(mirar, 300);
    document.addEventListener("tinkazo:sesion", mirar);
    mirar();
  });
}

/** Lo que dice la lista. No se le pide al ingreso (`fotoDeLaLista`): sin el ingreso propio, nada de él viaja en el armado. */
const laLista = (): string => document.querySelector<HTMLTextAreaElement>("#ta")?.value ?? "";
const sinVentanas = (): boolean => document.querySelector(VENTANAS) === null;
/** La ventana de entrar ya está abierta: al pasar de Prueba a Oficial la abre la página. */
const yaPideEntrar = (): boolean => document.querySelector(DE_ENTRAR) !== null;

/**
 * Si no queda nada por ofrecer: la cuenta de Tinkazo dice cuándo terminó, y con cualquier cuenta la página tiene que quedar un rato sin
 * ventanas. Se pregunta cada vez que se mira la página, desde que hay cuenta.
 */
function nadaPorOfrecer(abre: LoQueAbre): () => boolean {
  let desde: number | null = null, quieta: number | null = null;
  return () => {
    const ahora = Date.now();
    desde ??= ahora;
    quieta = sinVentanas() ? (quieta ?? ahora) : null;
    return quieta !== null && ahora - quieta >= QUIETA_MS && (!abre.esPropia() || abre.seOfrecio() || ahora - desde >= TOPE_DE_LO_QUE_SE_OFRECE_MS);
  };
}

/** Si abrió la ventana de entrar y la cerró sin entrar, o si nunca hubo una y no entró enseguida. Se pregunta cada vez que se mira la página. */
function cambioDeIdea(abre: LoQueAbre): () => boolean {
  const pedido = Date.now();
  let vista = false, cerrada: number | null = null;
  return () => {
    if (abre.sesion() !== null || abre.entrando()) cerrada = null;
    else if (!sinVentanas()) {
      vista = true;
      cerrada = null;
    } else if (vista) cerrada ??= Date.now();
    else return Date.now() - pedido >= ESPERA_SIN_VENTANA_MS;
    return cerrada !== null && Date.now() - cerrada >= CAMBIO_DE_IDEA_MS;
  };
}

/** Lo pedido en la dirección. Devuelve si llegó a abrir la ventana de sumar. Nunca lanza. */
export async function sumarDesdeUnEnlace(enElMomento: () => boolean, abre: LoQueAbre = deLaPagina(enElMomento)): Promise<boolean> {
  if (!tomarElPedido() || abre.sinGrabar()) return false;
  const hasta = Date.now() + ESPERA_MS, lista = laLista();
  const enMarcha = (): boolean => abre.enElMomento() || document.querySelector(TAPA_LA_SALA) !== null;
  const yaNoVa = (): boolean => enMarcha() || laLista() !== lista;
  try {
    if (enMarcha()) return false;
    if (!abre.oficial()) {
      if (await esperar(sinVentanas, yaNoVa, hasta)) await abre.elegirElModo();
      return false;
    }
    await abre.trasLaRetoma();
    if (yaNoVa()) return false;
    if (abre.sesion() === null) {
      if (!(await esperar(() => sinVentanas() || yaPideEntrar(), yaNoVa, hasta))) return false;
      if (!abre.sesion() && !yaPideEntrar()) abre.entrar();
    }
    const seFue = cambioDeIdea(abre), ofrecido = nadaPorOfrecer(abre);
    for (;;) {
      if (!(await esperar(() => abre.sesion() !== null && ofrecido(), () => yaNoVa() || seFue(), hasta))) return false;
      let otraVentana = false, abrio = true;
      const sigue = (): boolean => {
        otraVentana = !sinVentanas();
        return (abrio = !yaNoVa() && !otraVentana);
      };
      await (abre.esPropia() ? abre.sumarConLaPropia(sigue) : abre.sumar(sigue));
      // Mientras bajaba se abrió otra, como preparar el aparato: cuando cierre, se prueba de nuevo.
      if (!otraVentana) return abrio;
    }
  } catch {
    if (!yaNoVa()) abre.noCargo();
    return false;
  }
}
