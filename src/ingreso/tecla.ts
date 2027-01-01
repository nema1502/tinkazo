/**
 * La tecla de sellar con el ingreso propio (#557): lo que dice antes del toque y lo que hace su toque (`momento.ts`).
 *
 * Archivo chico, que la herramienta importa sin esperar nada: con la bandera apagada el armado borra cada uso (todos van detrás del
 * literal de `import.meta.env.VITE_INGRESO_PROPIO`) y este archivo no viaja. Lo que necesita saber con la página quieta (el aparato,
 * los sorteos que quedan, si eligió Ahora no) lo anota el ingreso (`entrada.ts`) al abrir la herramienta y al entrar. Las acciones
 * de cada tecla también las pone el ingreso: hasta que bajó, la tecla no ofrece nada que no pueda hacer.
 */
import type { EventoDeHoy } from "../evento-cuenta";
import { ingresoPropioALaVista } from "./bandera";
import { redDeLaLlave } from "../llave/bandera";
import { teclaAntesDelToque, toqueDe, type AparatoDelMomento, type EstadoDelMomento, type TeclaDelMomento, type ToqueDelMomento } from "./momento";
import { esClavePropia } from "./sesion-propia";
import { ahoraNoVigente } from "../llave/sin-resolver";
import { textoDelIngreso, type ClaveDelIngreso } from "./textos";

/** La etiqueta de la sesión del ingreso propio en la página (`wallet-ui.ts`). */
export const ETIQUETA_PROPIA = "Tinkazo";

/**
 * Lo que se sabe con la página quieta. Lo anota el ingreso. `quedan`, `delMes` y `ahoraNo` son de una persona (`de`, la clave de su
 * sesión): con otra persona adentro no valen, y la tecla no usa lo de nadie más. `fallo` es la persona cuya última lectura volvió
 * sin una respuesta firme. El aparato y la red son de la página.
 */
const lecturas: { aparato: AparatoDelMomento; tipo: TipoDelAparato | null; quedan: number | null; evento: EventoDeHoy | null; delMes: boolean; ahoraNo: boolean; redCaida: boolean; leida: boolean; sinAntes: boolean; de: string | null; fallo: string | null } = {
  aparato: "sin-mirar",
  tipo: null,
  quedan: null,
  evento: null,
  delMes: false,
  ahoraNo: false,
  redCaida: false,
  leida: false,
  // Este aparato no tiene ninguna cuenta de sellar guardada: no hay llave de una cuenta de antes que reconocer, y preparar no espera la
  // lectura del estado (`entrada.ts`).
  sinAntes: false,
  de: null,
  fallo: null,
};

/** Si es un celular o una compu: lo dice la mirada del aparato (`revisarAparato`), la misma que elige el texto de la pantalla de preparar. */
export type TipoDelAparato = "celular" | "compu";

/**
 * El tipo de este aparato: el que se miró, o hasta entonces el que sugiere el navegador. Así la tecla dice lo mismo que la pantalla
 * que abre (Preparar este celular, Preparar esta compu), y no una palabra distinta.
 */
export function tipoDelAparato(): TipoDelAparato {
  if (lecturas.tipo) return lecturas.tipo;
  if (typeof navigator === "undefined") return "compu";
  // Un iPad con iPadOS se presenta como una Mac, pero con pantalla táctil: lo mismo que mira `tipoDeAparato` de `dispositivo.ts`.
  return /Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || (/\bMacintosh\b/.test(navigator.userAgent) && navigator.maxTouchPoints > 1) ? "celular" : "compu";
}

/** El aviso de que se supo algo más de quien está adentro: Tu cuenta, si está abierta, suma lo que faltaba (`cuenta.ts`, #737). */
export const AVISO_LEIDO = "tinkazo:leido";

/** Anota lo que se supo. Lo de una persona va con `de`. */
export function anotarDelMomento(parcial: Partial<typeof lecturas>): void {
  Object.assign(lecturas, parcial);
  if (typeof document !== "undefined") document.dispatchEvent(new Event(AVISO_LEIDO));
}

/** Los sorteos oficiales que le quedan a esa persona, como se leyeron con la página quieta, o null si no se sabe o son de otra. */
export const loQueLeQueda = (persona: string): number | null => (lecturas.de === persona ? lecturas.quedan : null);

/** El evento de hoy de esa persona, si el servicio cuenta el evento entero como uno, o null si no lo hace, no se sabe o es de otra. */
export const eventoLeido = (persona: string): EventoDeHoy | null => (lecturas.de === persona ? lecturas.evento : null);

/** Olvida lo que se supo de quien estaba adentro (Salir, o entra otra persona). Lo de la página queda. */
export function olvidarLecturas(): void {
  Object.assign(lecturas, { quedan: null, evento: null, delMes: false, ahoraNo: false, leida: false, sinAntes: false, de: null, fallo: null });
}

/** Hay un sello en curso: desde el toque de Sellar hasta que termina, bien o mal. Lo anota `freeze.ts`. */
let selloEnCurso = false;

/**
 * El aviso de que un sello terminó: si no salió, la página ya está quieta sin que se arme otra lista, y lo que esperaba a la página
 * quieta mira otra vez (`entrada.ts`).
 */
export const AVISO_QUIETA = "tinkazo:quieta";

/** El aviso de que empezó el momento del sorteo: un toque de Sellar que sella o que espera para seguir solo. */
export const AVISO_MOMENTO = "tinkazo:momento";

function avisarMomento(): void {
  if (typeof document !== "undefined") document.dispatchEvent(new Event(AVISO_MOMENTO));
}

export function anotarSelloEnCurso(v: boolean): void {
  const termino = selloEnCurso && !v;
  selloEnCurso = v;
  if (v) avisarMomento();
  // El toque que esperaba ya está sellando: desde acá lo cubre el sello en curso.
  if (v) soltarElToque();
  // Si el toque sigue esperando (a la llave, al aparato o a otro gesto), la persona ya tocó Sellar: todavía no está quieta.
  if (termino && !toqueQueEspera()) avisarQuieta();
}

/**
 * Un toque de Sellar que todavía espera para seguir solo (lo de la llave que baja, el aparato que se mira, `esperarElToque` de
 * `llave-sello.ts`), y hasta cuándo. Mientras espera sigue siendo el momento del sorteo: la persona ya tocó Sellar, nada nuevo aparece
 * y la tecla no cambia lo que hará ese toque. Lo anotan `freeze.ts` y `llave-sello.ts`. Pasado su tope, se suelta solo.
 */
let toqueHasta = 0;
let relojDelToque: ReturnType<typeof setTimeout> | undefined;

const toqueQueEspera = (): boolean => toqueHasta > Date.now();

function avisarQuieta(): void {
  if (typeof document !== "undefined") document.dispatchEvent(new Event(AVISO_QUIETA));
}

function soltarElToque(): void {
  toqueHasta = 0;
  clearTimeout(relojDelToque);
  relojDelToque = undefined;
}

/** Anota que un toque de Sellar espera hasta `hasta`, o con null que ya no espera (si no hay un sello en curso, la página quedó quieta). */
export function anotarToqueQueEspera(hasta: number | null): void {
  // Lo que se anotó, aunque su tope ya haya pasado: el reloj del tope llega acá recién después.
  const esperaba = toqueHasta !== 0;
  soltarElToque();
  if (hasta !== null && hasta > Date.now()) {
    toqueHasta = hasta;
    relojDelToque = setTimeout(() => anotarToqueQueEspera(null), hasta - Date.now() + 1);
    avisarMomento();
    return;
  }
  if (esperaba && !selloEnCurso) avisarQuieta();
}

/**
 * Si hay una lista sellada en la página (la espera, el show o el resultado): lo pone el ingreso al bajar (`entrada.ts`), que lee el
 * estado de la página. Este archivo no lo importa: lo importa la herramienta sin la bandera, y el armado tiene que poder sacarlo.
 */
let hayListaSellada: () => boolean = () => false;

export function mirarLaListaCon(f: () => boolean): void {
  hayListaSellada = f;
}

/**
 * El momento del sorteo: desde el toque de Sellar (también mientras ese toque espera para seguir solo), con el sello, la espera, el
 * show y el resultado, hasta que se arma la lista siguiente. Ahí no aparece nada nuevo (docs/ux.md, principio 9): lo que el ingreso tenga que ofrecer o cambiar espera.
 */
export const enElMomento = (): boolean => selloEnCurso || toqueQueEspera() || hayListaSellada();

/** La persona tocó Sellar: hay un sello en curso o un toque que espera para seguir solo. Sin la lista sellada que queda después. */
export const tocoSellar = (): boolean => selloEnCurso || toqueQueEspera();

/** Lo que dice la lista ahora: para saber después si la persona la tocó (`seTocoLaListaDesde`). */
export function fotoDeLaLista(): string {
  if (typeof document === "undefined") return "";
  return (document.getElementById("ta") as HTMLTextAreaElement | null)?.value ?? "";
}

/**
 * Desde `foto`, la persona cambió la lista o está escribiendo en un campo. Al entrar, lo de una sola vez se ofrece enseguida, también
 * a quien pegó la lista antes de entrar (es el mismo camino). Pero si mientras se leía su cuenta se puso a escribir, una pantalla
 * encima le robaría el foco: la tecla ya dice lo que falta.
 */
export function seTocoLaListaDesde(foto: string): boolean {
  if (typeof document === "undefined") return false;
  if (fotoDeLaLista() !== foto) return true;
  const foco = document.activeElement;
  return foco instanceof HTMLElement && (foco.isContentEditable || foco.matches("input, textarea, select"));
}

/**
 * La persona está armando la lista: tiene nombres, o escribe en un campo. Lo que se ofrece al abrir la herramienta (renovar la
 * sesión, preparar el aparato) no la tapa: la tecla ya dice lo que falta antes del toque.
 */
export function seEstaArmandoLaLista(): boolean {
  if (typeof document === "undefined") return false;
  const lista = document.getElementById("ta") as HTMLTextAreaElement | null;
  if (lista && lista.value.trim() !== "") return true;
  return escribeEnUnCampo();
}

/** El foco está en un campo: la persona puede estar escribiendo ahora. */
function escribeEnUnCampo(): boolean {
  const foco = document.activeElement;
  return foco instanceof HTMLElement && (foco.isContentEditable || foco.matches("input, textarea, select"));
}

/** Si eligió Ahora no en este aparato: lo anota la parte del aparato en el navegador (`anotarAhoraNo`), y se lee en cada pintada. */
function ahoraNoEnElAparato(red: string, persona: string): boolean {
  try {
    return ahoraNoVigente(red, Date.now(), persona, localStorage);
  } catch {
    return false;
  }
}

/**
 * Lo que hacen los toques que no sellan. Las pone el ingreso cuando bajó. `abrir-de-siempre` no es de la tecla: abre la cuenta de siempre
 * de quien ya tenía cuenta con todas sus formas (Google o el correo), desde Mis sorteos y Tu cuenta. `ofrecer-proveedor` es el toque de
 * Elegir tu cuenta para sellar (#694): la ventana de la otra forma de sellar, que dice antes con qué cuenta se sigue. `ofrecer-campana`
 * es la misma ventana para la lista de una campaña, sin preparar este aparato: la llave no sella esas listas. `ofrecer-otra-forma` es
 * Sellar de otra forma, después de un sello que no salió (#792): la misma ventana, sin preparar lo que ya está preparado.
 * `abrir-cupon` es Tengo un cupón de la ventana Oficial o Prueba (`src/ui/momentos/ventana-modo.ts`): la caja del cupón, a nombre de
 * quien entró. `preparar-empresa` es preparar este aparato para cerrar la lista de una empresa con su cuenta de Tinkazo: lo mismo, sin
 * ofrecer la cuenta del proveedor.
 */
type AccionDeLaPagina = Exclude<ToqueDelMomento, "sellar" | "nada"> | "abrir-de-siempre" | "ofrecer-proveedor" | "ofrecer-campana" | "ofrecer-otra-forma" | "abrir-cupon" | "preparar-empresa";
const acciones: Partial<Record<AccionDeLaPagina, () => void>> = {};

export function ponerAcciones(a: typeof acciones): void {
  Object.assign(acciones, a);
}

/** Hace una de esas acciones fuera de la tecla. */
export function hacerDeLaTecla(toque: AccionDeLaPagina): void {
  acciones[toque]?.();
}

/** Si el ingreso propio vale en esta página: con la bandera (y la marca del piloto) y en la red de la llave. */
export const ingresoPropioEn = (red: string): boolean => redDeLaLlave() === red && ingresoPropioALaVista();

/** Lo que la página sabe de quien está adentro, para decidir la tecla. */
export interface DatosDeLaTecla {
  red: string;
  /** La sesión de la página, o null. */
  sesion: { label: string; address: string } | null;
  retomando: boolean;
  /** Este aparato tiene la llave de quien está adentro. */
  llave: boolean;
  ganadores: number;
  /** La demo, el ensayo o el stand (`sinGrabar`): no graban nada, y la tecla es la de siempre. */
  sinGrabar?: boolean;
  /** La lista es la de una campaña de empresa, que la llave no sella. */
  campana?: boolean;
  /** La lista es la de una campaña que se cierra con la cuenta de Tinkazo de quien está adentro. */
  deEmpresa?: boolean;
}

/** Si la sesión de la página es la del ingreso propio. */
export const esSesionPropia = (s: { label: string; address: string } | null | undefined): boolean => !!s && s.label === ETIQUETA_PROPIA && esClavePropia(s.address);

/** El estado del momento con lo que dice la página y lo que se leyó. */
export function estadoDe(d: DatosDeLaTecla): EstadoDelMomento {
  const persona = d.sesion?.address ?? null;
  const suyas = persona !== null && lecturas.de === persona;
  return {
    oficial: ingresoPropioEn(d.red),
    sesion: d.sesion ? (esSesionPropia(d.sesion) ? "propia" : "proveedor") : d.retomando ? "retomando" : "ninguna",
    llave: d.llave,
    aparato: lecturas.aparato,
    quedan: suyas ? lecturas.quedan : null,
    evento: suyas ? lecturas.evento : null,
    delMes: suyas && lecturas.delMes,
    ahoraNo: (suyas && lecturas.ahoraNo) || (persona !== null && ahoraNoEnElAparato(d.red, persona)),
    redCaida: lecturas.redCaida,
    leida: suyas && (lecturas.leida || lecturas.sinAntes),
    fallo: persona !== null && lecturas.fallo === persona,
    ganadores: d.ganadores,
    ...(d.sinGrabar ? { sinGrabar: true } : {}),
    ...(d.campana ? { campana: true } : {}),
    ...(d.deEmpresa ? { deEmpresa: true } : {}),
  };
}

/** La tecla de ahora, o null si no cambia nada (fuera del ingreso propio, o la tecla de siempre). */
export function teclaDe(d: DatosDeLaTecla): TeclaDelMomento | null {
  const t = teclaAntesDelToque(estadoDe(d));
  return t === "sellar" ? null : t;
}

const TEXTO: Readonly<Partial<Record<TeclaDelMomento, ClaveDelIngreso>>> = {
  preparar: "inTeclaCelular",
  proveedor: "inTeclaPreparar",
  campana: "inTeclaCampana",
  navegador: "inTeclaNavegador",
  "recibir-del-mes": "inTeclaRecibir",
  sumar: "inTeclaSumar",
  "en-prueba": "inTeclaPrueba",
  retomando: "inTeclaRetomando",
  reintentar: "inProbar",
};

/**
 * Escribe la tecla. Entrar la escribe la página (Entrar para sellar, con su `aria-disabled`): acá solo las demás. Devuelve si la
 * escribió. `conCuantos` es lo que dice la de pedir los del mes con su número (Dame mis 5 eventos), y lo pasa quien pinta
 * (`freeze.ts`): este archivo no importa esos textos, porque la herramienta sin la bandera también lo importa y el armado tiene que
 * poder sacarlo.
 */
export function pintarLaTecla(btn: HTMLElement, tecla: TeclaDelMomento | null, idioma: "es" | "en", conCuantos: string | null = null): boolean {
  const clave = tecla === "preparar" && tipoDelAparato() === "compu" ? "inTeclaCompu" : tecla ? TEXTO[tecla] : undefined;
  // Retomando tu cuenta espera: lo sabe también quien no ve la tecla. Sin `aria-disabled`, que la página usa para Entrar para sellar.
  if (tecla === "retomando") btn.setAttribute("aria-busy", "true");
  else btn.removeAttribute("aria-busy");
  if (!clave || !tecla) {
    delete btn.dataset.momento;
    return false;
  }
  const antes = btn.dataset.momento;
  btn.dataset.momento = tecla;
  btn.textContent = (tecla === "recibir-del-mes" ? conCuantos : null) ?? textoDelIngreso(clave, idioma);
  // Quien no ve la tecla también se entera de que dejó de sellar y por qué: se dice una vez, al cambiar.
  if (antes !== tecla && tecla === "reintentar") anunciar(textoDelIngreso("inNoLeimos", idioma));
  return true;
}

/**
 * Si la tecla que se ve lleva a sellar con la cuenta del proveedor (Elegir tu cuenta para sellar): lo que se leyó de quien está adentro
 * con la llave no dice cuántos sorteos entran por ese camino.
 */
export function sellaConOtraCuenta(): boolean {
  const momento = typeof document === "undefined" ? undefined : document.getElementById("btn-freeze")?.dataset.momento;
  return momento === "proveedor" || momento === "campana";
}

/** Lo que se tarda en escribir el anuncio: una región viva que cambia junto con otro cambio de la página se pierde. */
const PAUSA_DEL_ANUNCIO_MS = 150;
let relojDelAnuncio: ReturnType<typeof setTimeout> | undefined;

/**
 * Lo anuncia a un lector de pantalla en la región viva que la página ya tiene (`#cuenta-aviso`, en index.html): se vacía y se
 * escribe un instante después, que es lo que los lectores oyen. Una región creada en el mismo momento que su texto suele no oírse.
 */
export function anunciar(texto: string): void {
  programarAnuncio(texto);
}

function programarAnuncio(texto: string, perdida?: HTMLElement): void {
  const vivo = typeof document === "undefined" ? null : document.getElementById("cuenta-aviso");
  if (!vivo) return;
  vivo.textContent = "";
  clearTimeout(relojDelAnuncio);
  const lista = fotoDeLaLista();
  const foco = document.activeElement;
  relojDelAnuncio = setTimeout(() => {
    // Durante la pausa pudo empezar la edición, o la llave pudo recuperarse. La línea queda a la vista, y la tecla la lee con ella.
    const escribe = fotoDeLaLista() !== lista || (document.activeElement !== foco && escribeEnUnCampo());
    if (perdida && (!perdida.isConnected || perdida.textContent !== texto || escribe)) return;
    vivo.textContent = texto;
  }, PAUSA_DEL_ANUNCIO_MS);
}

/** Suma (o saca) la línea junto a la tecla a lo que la describe: con el foco en la tecla, el lector la lee con ella. */
export function describirLaTeclaCon(boton: HTMLElement, id: string, si: boolean): void {
  const ids = (boton.getAttribute("aria-describedby") ?? "").split(/\s+/).filter((x) => x && x !== id);
  if (si) ids.push(id);
  if (ids.length) boton.setAttribute("aria-describedby", ids.join(" "));
  else boton.removeAttribute("aria-describedby");
}

/**
 * Una línea debajo de la tecla, en el mismo lugar que la de la espera de la llave (`src/llave/espera.ts`), o ninguna con null. El toque
 * siguiente de la tecla la saca.
 */
export function decirJuntoALaTecla(clave: ClaveDelIngreso | null, idioma: "es" | "en"): void {
  let linea = document.getElementById("llave-espera");
  const boton = document.getElementById("btn-freeze");
  if (clave === null) {
    linea?.remove();
    if (boton) describirLaTeclaCon(boton, "llave-espera", false);
    return;
  }
  if (!boton) return;
  // Se oye una sola vez: si la línea ya es una región viva (la de la espera de la llave, `src/llave/espera.ts`), la dice ella. Si no, la
  // dice la región viva de la página, y la línea queda sin serlo: las dos juntas se oían dos veces.
  const laDiceElla = linea?.getAttribute("role") === "status";
  if (!linea) {
    linea = document.createElement("p");
    linea.id = "llave-espera";
    linea.className = "txstatus";
    linea.style.display = "block";
    (boton.closest(".sellar-acciones") ?? boton).after(linea);
  }
  linea.textContent = textoDelIngreso(clave, idioma);
  describirLaTeclaCon(boton, "llave-espera", true);
  if (!laDiceElla) programarAnuncio(linea.textContent, LINEAS_DE_LA_PERDIDA.includes(clave) ? linea : undefined);
}

/** Las líneas de la llave perdida (#608): la que ofrece prepararlo otra vez y la que solo dice que este aparato ya no sella. */
const LINEAS_DE_LA_PERDIDA: readonly ClaveDelIngreso[] = ["inPerdidaCelular", "inPerdidaCompu", "inPerdidaCelularSola", "inPerdidaCompuSola"];

/**
 * La línea de la llave perdida que va con la tecla tal como está pintada (#608): ofrece prepararlo otra vez solo si la tecla dice
 * Preparar. Si ofrece otra cosa (Ahora no, un aparato sin bloqueo, un sello en duda que pregunta primero), solo que ya no sella. Apagada
 * porque faltan nombres todavía no dice qué va a ofrecer: con `persona` vale lo que va a decir apenas los haya.
 */
export function lineaDeLaPerdida(btn: HTMLElement | null, persona: string | null = null): ClaveDelIngreso {
  const compu = tipoDelAparato() === "compu";
  const red = redDeLaLlave();
  const apagada = persona !== null && red !== null && (btn as HTMLButtonElement | null)?.disabled === true;
  const ofrece = apagada ? teclaDe({ red, sesion: { label: ETIQUETA_PROPIA, address: persona }, retomando: false, llave: false, ganadores: 1 }) : btn?.dataset.momento;
  if (ofrece === "preparar") return compu ? "inPerdidaCompu" : "inPerdidaCelular";
  return compu ? "inPerdidaCompuSola" : "inPerdidaCelularSola";
}

/** A quiénes ya se les dijo en esta página que este aparato perdió su llave: se dice una vez por pérdida, y no en cada lectura. */
const perdidaDicha = new Set<string>();
export const seDijoLaPerdida = (persona: string): boolean => perdidaDicha.has(persona);
export const darPorDichaLaPerdida = (persona: string): void => void perdidaDicha.add(persona);
/** Este aparato volvió a tener su llave, o la perdió otra vez: la pérdida que siga se vuelve a decir. */
export const olvidarQueSeDijoLaPerdida = (persona: string): void => void perdidaDicha.delete(persona);

/** Lo que se espera sin que la persona escriba nada para mostrarle la línea de la llave perdida. */
export const PAUSA_AL_ESCRIBIR_MS = 1_500;
/** Al salir del campo la pausa es corta. Nunca en el acto: si salió para tocar la tecla, nada se mueve bajo el dedo. */
const PAUSA_AL_SALIR_MS = 400;
/** La línea que espera a que la persona deje de escribir: una sola, con lo último que se pidió. */
let perdidaPorDecir: { persona: string; sePuede: () => boolean; idioma: () => "es" | "en" } | null = null;

/**
 * Dice junto a la tecla por qué este aparato ya no sella (#608), con lo que la tecla pintada ofrece. Una vez por pérdida y en un solo
 * lugar: si la línea del sello rechazado ya lo dice arriba de la tecla, no lo repite. A quien está escribiendo no lo interrumpe: espera
 * una pausa, o a que salga del campo (#663). `sePuede` se mira al pedirla y otra vez al mostrarla.
 */
export function decirLaPerdida(persona: string, sePuede: () => boolean, idioma: () => "es" | "en"): void {
  if (typeof document === "undefined" || perdidaDicha.has(persona) || !sePuede()) return;
  if (escribeEnUnCampo()) return decirlaAlDejarDeEscribir(persona, sePuede, idioma);
  mostrarLaPerdida(persona, sePuede, idioma);
}

function mostrarLaPerdida(persona: string, sePuede: () => boolean, idioma: () => "es" | "en"): void {
  const btn = document.getElementById("btn-freeze");
  if (!btn || perdidaDicha.has(persona) || !sePuede()) return;
  if (!document.querySelector("#seal-status-motivo[data-perdida]")) decirJuntoALaTecla(lineaDeLaPerdida(btn, persona), idioma());
  perdidaDicha.add(persona);
}

function decirlaAlDejarDeEscribir(persona: string, sePuede: () => boolean, idioma: () => "es" | "en"): void {
  const esperaba = perdidaPorDecir !== null;
  perdidaPorDecir = { persona, sePuede, idioma };
  if (esperaba) return;
  let reloj: ReturnType<typeof setTimeout> | undefined;
  const en = (ms: number, hacer: () => void): void => {
    clearTimeout(reloj);
    reloj = setTimeout(hacer, ms);
  };
  const terminar = (): void => {
    document.removeEventListener("input", otraPausa, true);
    document.removeEventListener("focusout", alSalir, true);
    const p = perdidaPorDecir;
    perdidaPorDecir = null;
    if (p) mostrarLaPerdida(p.persona, p.sePuede, p.idioma);
  };
  const otraPausa = (): void => en(PAUSA_AL_ESCRIBIR_MS, terminar);
  // El foco puede pasar de un campo a otro: ahí sigue escribiendo.
  const alSalir = (): void => en(PAUSA_AL_SALIR_MS, () => (escribeEnUnCampo() ? otraPausa() : terminar()));
  document.addEventListener("input", otraPausa, true);
  document.addEventListener("focusout", alSalir, true);
  otraPausa();
}

/**
 * Con la línea de la llave perdida a la vista, la deja de acuerdo con la tecla recién pintada (#608): si este aparato volvió a tener la
 * llave de quien está adentro (preparado acá, en otra pestaña o desde Tu cuenta), la saca. Si la tecla dejó de ofrecer preparar, o
 * volvió a ofrecerlo, cambia el texto sin anunciarlo otra vez. Nunca una línea que ofrece algo que la tecla no hace. Otra línea no la toca.
 */
export function ajustarLaLineaDePerdida(llave: boolean, idioma: "es" | "en"): void {
  const linea = typeof document === "undefined" ? null : document.getElementById("llave-espera");
  const texto = linea?.textContent ?? "";
  if (!linea || !LINEAS_DE_LA_PERDIDA.some((k) => texto === textoDelIngreso(k, "es") || texto === textoDelIngreso(k, "en"))) return;
  if (llave) return decirJuntoALaTecla(null, idioma);
  const debe = textoDelIngreso(lineaDeLaPerdida(document.getElementById("btn-freeze")), idioma);
  if (texto !== debe) linea.textContent = debe;
}

/**
 * El toque de la tecla, antes de sellar: si la tecla dice otra cosa, hace eso y devuelve true (no se sella). Con Sellar, o fuera del
 * ingreso propio, false: sigue el sello.
 */
export function tocarLaTecla(d: DatosDeLaTecla, idioma: "es" | "en" = "es"): boolean {
  // Un toque de Sellar que esperaba y ahora sigue solo: la persona leyó Sellar, y eso es lo que hace, aunque la tecla haya cambiado.
  if (toqueQueEspera()) return false;
  const tecla = teclaDe(d);
  if (tecla === null || tecla === "entrar") return false;
  const toque = toqueDe(tecla);
  if (toque === "sellar") return false;
  // Nunca un toque mudo: la tecla que no sella dice por qué junto a ella.
  if (toque === "nada" || toque === "releer") decirJuntoALaTecla("inRetomandoLinea", idioma);
  // Elegir tu cuenta para sellar (también la de una lista de campaña) abre su ventana, que dice antes con qué cuenta se sigue (#694). Si
  // otra cosa a la vista no la deja abrir, el toque abre esa cuenta como antes: nunca queda mudo.
  const ofrecer = d.deEmpresa && tecla === "preparar" ? acciones["preparar-empresa"] : tecla === "proveedor" ? acciones["ofrecer-proveedor"] : tecla === "campana" ? acciones["ofrecer-campana"] : undefined;
  if (ofrecer) ofrecer();
  else if (toque !== "nada") acciones[toque]?.();
  // Retomando tu cuenta: el toque también vuelve a leer, por si la lectura quedó sin contestar.
  else if (tecla === "retomando") acciones.releer?.();
  return true;
}
