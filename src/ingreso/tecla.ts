/**
 * La tecla de sellar con el ingreso propio (#557): lo que dice antes del toque y lo que hace su toque (`momento.ts`).
 *
 * Archivo chico, que la herramienta importa sin esperar nada: con la bandera apagada el armado borra cada uso (todos van detrás del
 * literal de `import.meta.env.VITE_INGRESO_PROPIO`) y este archivo no viaja. Lo que necesita saber con la página quieta (el aparato,
 * los sorteos que quedan, si eligió Ahora no) lo anota el ingreso (`entrada.ts`) al abrir la herramienta y al entrar. Las acciones
 * de cada tecla también las pone el ingreso: hasta que bajó, la tecla no ofrece nada que no pueda hacer.
 */
import { ingresoPropioALaVista } from "./bandera";
import { redDeLaLlave } from "../llave/bandera";
import { teclaAntesDelToque, toqueDe, type AparatoDelMomento, type EstadoDelMomento, type TeclaDelMomento, type ToqueDelMomento } from "./momento";
import { esClavePropia } from "./sesion-propia";
import { ahoraNoVigente } from "../llave/sin-resolver";
import { textoDelIngreso, type ClaveDelIngreso } from "./textos";
import { ahoraNoDeHoy, pilotoDeLaCuenta } from "./piloto-cuenta";
import type { ClaveDeLaCuenta } from "./textos-cuenta";

/**
 * Las palabras del piloto de la cuenta (#662) para la tecla y la línea junto a ella. Bajan aparte, solo con la marca: las pone el
 * ingreso al bajar (`entrada.ts`, con `palabrasParaLaTecla` de `piloto-bajado.ts`), como pone las acciones. Así este archivo, que va en
 * la entrada de la herramienta, no trae nada del piloto. Sin ellas, las de siempre.
 */
export interface PalabrasDelPiloto {
  /** El texto de una clave de siempre: con la marca y lo del piloto ya bajado, el del piloto. */
  texto(clave: ClaveDelIngreso, idioma: "es" | "en"): string;
  /** El texto de una clave del piloto, o null si todavía no bajó. */
  deLaCuenta(clave: ClaveDeLaCuenta, idioma: "es" | "en"): string | null;
  /** Si lo del piloto ya bajó. */
  listas(): boolean;
  /** Lo pide, y `f` corre cuando llega (una vez). */
  cuandoLleguen(f: () => void): void;
}
let palabras: PalabrasDelPiloto | null = null;

export function ponerPalabrasDelPiloto(p: PalabrasDelPiloto): void {
  palabras = p;
}

/**
 * El texto de una clave de siempre, con las palabras del piloto si el ingreso las puso: lo usan también el pago del resultado, que no
 * puede importar lo del piloto (sin la bandera, el armado lo borra entero).
 */
export const textoConPiloto = (clave: ClaveDelIngreso, idioma: "es" | "en"): string =>
  palabras ? palabras.texto(clave, idioma) : textoDelIngreso(clave, idioma);

/**
 * Lo que se escribió con `textoConPiloto` antes de que lleguen las palabras del piloto: con la marca, `f` lo vuelve a escribir cuando
 * llegan (una vez). Sin la marca, o con las palabras ya puestas, no hace nada. Para quien no puede importar lo del piloto (el pago).
 */
export function reescribirCuandoLleguen(f: () => void): void {
  if (palabras && pilotoDeLaCuenta() && !palabras.listas()) palabras.cuandoLleguen(f);
}

/** La etiqueta de la sesión del ingreso propio en la página (`wallet-ui.ts`). */
export const ETIQUETA_PROPIA = "Tinkazo";

/**
 * Lo que se sabe con la página quieta. Lo anota el ingreso. `quedan`, `delMes` y `ahoraNo` son de una persona (`de`, la clave de su
 * sesión): con otra persona adentro no valen, y la tecla no usa lo de nadie más. `fallo` es la persona cuya última lectura volvió
 * sin una respuesta firme. El aparato y la red son de la página.
 */
const lecturas: { aparato: AparatoDelMomento; tipo: TipoDelAparato | null; quedan: number | null; delMes: boolean; ahoraNo: boolean; redCaida: boolean; leida: boolean; sinAntes: boolean; de: string | null; fallo: string | null } = {
  aparato: "sin-mirar",
  tipo: null,
  quedan: null,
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
  return typeof navigator !== "undefined" && /Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent) ? "celular" : "compu";
}

/** Lo que se supo del aparato (`revisarAparato`, anotado por el ingreso): si guarda la llave, o "sin-mirar" hasta que se mire. */
export const aparatoDelMomento = (): AparatoDelMomento => lecturas.aparato;

/** Anota lo que se supo. Lo de una persona va con `de`. */
export function anotarDelMomento(parcial: Partial<typeof lecturas>): void {
  Object.assign(lecturas, parcial);
}

/** Olvida lo que se supo de quien estaba adentro (Salir, o entra otra persona). Lo de la página queda. */
export function olvidarLecturas(): void {
  Object.assign(lecturas, { quedan: null, delMes: false, ahoraNo: false, leida: false, sinAntes: false, de: null, fallo: null });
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
 * Con el piloto de la cuenta (#662): si dijo Ahora no a la llave hoy, en este aparato (`anotarAhoraNoDeHoy`). La tecla lo lleva al
 * camino de siempre, sin llave, y la oferta vuelve mañana al abrir la herramienta.
 */
function ahoraNoDeHoyEnElAparato(red: string, persona: string): boolean {
  try {
    return ahoraNoDeHoy(red, persona, Date.now(), localStorage);
  } catch {
    return false;
  }
}

/**
 * Lo que hacen los toques que no sellan. Las pone el ingreso cuando bajó. `abrir-de-siempre` no es de la tecla: abre la cuenta de siempre
 * de quien ya tenía cuenta con todas sus formas (Google o el correo), desde Mis sorteos y Tu cuenta. `ofrecer-proveedor` es el toque de
 * Elegir tu cuenta para sellar (#694): la ventana de la otra forma de sellar, que dice antes con qué cuenta se sigue. `ofrecer-campana`
 * es la misma ventana para la lista de una campaña, sin preparar este aparato: la llave no sella esas listas.
 */
type AccionDeLaPagina = Exclude<ToqueDelMomento, "sellar" | "nada"> | "abrir-de-siempre" | "ofrecer-proveedor" | "ofrecer-campana";
/**
 * De dónde viene el toque: la tecla (o lo que la página ofrece sola), o la fila Crear llave de acceso de Tu cuenta. Con el piloto de la
 * cuenta (#662), Ahora no en la oferta que abrió Tu cuenta solo cierra: la persona fue a crear su llave, no a sellar de otra forma.
 */
export type DesdeDondeSeToca = "tecla" | "tu-cuenta";
const acciones: Partial<Record<AccionDeLaPagina, (desde?: DesdeDondeSeToca) => void>> = {};

export function ponerAcciones(a: typeof acciones): void {
  Object.assign(acciones, a);
}

/** Hace una de esas acciones fuera de la tecla: Sellar de otra forma lleva a la cuenta del proveedor (`abrir-proveedor`). */
export function hacerDeLaTecla(toque: AccionDeLaPagina, desde: DesdeDondeSeToca = "tecla"): void {
  acciones[toque]?.(desde);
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
    delMes: suyas && lecturas.delMes,
    // Con el piloto de la cuenta (#662), vale el Ahora no de hoy y no el de los 30 días de antes: quien dijo Ahora no sigue sellando
    // sin llave (Seguir sin llave), y mañana la tecla vuelve a Crear llave de acceso.
    ahoraNo: pilotoDeLaCuenta()
      ? persona !== null && ahoraNoDeHoyEnElAparato(d.red, persona)
      : (suyas && lecturas.ahoraNo) || (persona !== null && ahoraNoEnElAparato(d.red, persona)),
    redCaida: lecturas.redCaida,
    leida: suyas && (lecturas.leida || lecturas.sinAntes),
    fallo: persona !== null && lecturas.fallo === persona,
    ganadores: d.ganadores,
    ...(d.sinGrabar ? { sinGrabar: true } : {}),
    ...(d.campana ? { campana: true } : {}),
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
  retomando: "inTeclaRetomando",
  reintentar: "inProbar",
};

/** Con el piloto y sus palabras todavía bajando: cómo reescribir cada tecla cuando lleguen, con lo último que se pintó en ella. */
const alLlegarLasPalabras = new WeakMap<HTMLElement, () => void>();

/**
 * Escribe la tecla. Entrar la escribe la página (Entrar para sellar, con su `aria-disabled`): acá solo las demás. Devuelve si la
 * escribió.
 */
export function pintarLaTecla(btn: HTMLElement, tecla: TeclaDelMomento | null, idioma: "es" | "en"): boolean {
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
  // Con el piloto de la cuenta (#662), sus palabras: Crear llave de acceso, Seguir sin llave (donde no se puede guardar una o si hoy
  // dijo Ahora no), Entrando a tu cuenta… y las demás sin aparato, preparar, retomar ni elegir tu cuenta.
  // Sus palabras bajan aparte, solo con la marca (`piloto-bajado.ts`): hasta que llegan, las de siempre, y al llegar se reescribe.
  btn.textContent = textoConPiloto(clave, idioma);
  if (palabras && pilotoDeLaCuenta() && !palabras.listas()) {
    // Un solo aviso por tecla, aunque se repinte muchas veces mientras bajan: al llegar escribe lo último que se pintó.
    const yaEspera = alLlegarLasPalabras.has(btn);
    alLlegarLasPalabras.set(btn, () => {
      if (btn.dataset.momento === tecla) btn.textContent = textoConPiloto(clave, idioma);
    });
    if (!yaEspera) {
      palabras.cuandoLleguen(() => {
        const reescribir = alLlegarLasPalabras.get(btn);
        alLlegarLasPalabras.delete(btn);
        reescribir?.();
      });
    }
  }
  // Quien no ve la tecla también se entera de que dejó de sellar y por qué: se dice una vez, al cambiar.
  if (antes !== tecla && tecla === "reintentar") anunciar(textoConPiloto("inNoLeimos", idioma));
  return true;
}

/** Lo que se tarda en escribir el anuncio: una región viva que cambia junto con otro cambio de la página se pierde. */
const PAUSA_DEL_ANUNCIO_MS = 150;
let relojDelAnuncio: ReturnType<typeof setTimeout> | undefined;

/**
 * Lo anuncia a un lector de pantalla en la región viva que la página ya tiene (`#cuenta-aviso`, en index.html): se vacía y se
 * escribe un instante después, que es lo que los lectores oyen. Una región creada en el mismo momento que su texto suele no oírse.
 */
function anunciar(texto: string): void {
  const vivo = typeof document === "undefined" ? null : document.getElementById("cuenta-aviso");
  if (!vivo) return;
  vivo.textContent = "";
  clearTimeout(relojDelAnuncio);
  relojDelAnuncio = setTimeout(() => {
    vivo.textContent = texto;
  }, PAUSA_DEL_ANUNCIO_MS);
}

/** Suma (o saca) la línea junto a la tecla a lo que la describe: con el foco en la tecla, el lector la lee con ella. */
function describirLaTeclaCon(boton: HTMLElement, id: string, si: boolean): void {
  const ids = (boton.getAttribute("aria-describedby") ?? "").split(/\s+/).filter((x) => x && x !== id);
  if (si) ids.push(id);
  if (ids.length) boton.setAttribute("aria-describedby", ids.join(" "));
  else boton.removeAttribute("aria-describedby");
}

/** Las claves del piloto de la cuenta (`textos-cuenta.ts`) empiezan con `cu`, y las del ingreso de siempre con `in`. */
const esDelPiloto = (clave: ClaveDelIngreso | ClaveDeLaCuenta): clave is ClaveDeLaCuenta => clave.startsWith("cu");

/**
 * Lo que dice la línea junto a la tecla con una clave: con el piloto de la cuenta (#662), sus palabras. Una clave del piloto sin lo del
 * piloto bajado todavía no tiene texto (null): la línea espera a que llegue.
 */
export function textoJuntoALaTecla(clave: ClaveDelIngreso | ClaveDeLaCuenta, idioma: "es" | "en"): string | null {
  if (!esDelPiloto(clave)) return textoConPiloto(clave, idioma);
  return palabras?.deLaCuenta(clave, idioma) ?? null;
}

/** Cuántas veces se escribió (o se sacó) la línea junto a la tecla: la que esperaba lo del piloto no pisa una más nueva. */
let vecesDeLaLinea = 0;

/**
 * Una línea debajo de la tecla, en el mismo lugar que la de la espera de la llave (`src/llave/espera.ts`), o ninguna con null. El toque
 * siguiente de la tecla la saca.
 */
export function decirJuntoALaTecla(clave: ClaveDelIngreso | ClaveDeLaCuenta | null, idioma: "es" | "en"): void {
  const vez = ++vecesDeLaLinea;
  const texto = clave === null ? null : textoJuntoALaTecla(clave, idioma);
  // Una clave del piloto antes de que bajen sus palabras: se escribe cuando llegan, si nadie escribió otra cosa mientras tanto.
  if (clave !== null && texto === null) {
    palabras?.cuandoLleguen(() => {
      if (vez === vecesDeLaLinea) decirJuntoALaTecla(clave, idioma);
    });
    return;
  }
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
  linea.textContent = texto;
  linea.dataset.clave = clave;
  describirLaTeclaCon(boton, "llave-espera", true);
  if (!laDiceElla) anunciar(linea.textContent);
  // Con el piloto y sus palabras todavía bajando, dijo lo de siempre: al llegar se vuelve a escribir, sin anunciarla otra vez, si sigue ahí.
  if (!esDelPiloto(clave)) {
    reescribirCuandoLleguen(() => {
      const l = document.getElementById("llave-espera");
      const suya = l?.dataset.clave as ClaveDelIngreso | undefined;
      if (l && suya && vez === vecesDeLaLinea) l.textContent = textoConPiloto(suya, idioma);
    });
  }
}

/** Saca la línea de junto a la tecla si todavía dice eso. Mira su clave y no su texto: las palabras cambian con el piloto y el idioma. */
export function sacarDeJuntoALaTecla(clave: ClaveDelIngreso, idioma: "es" | "en"): void {
  const linea = typeof document === "undefined" ? null : document.getElementById("llave-espera");
  if (linea?.dataset.clave === clave) decirJuntoALaTecla(null, idioma);
}

/** Las líneas de la llave perdida (#608): la que ofrece prepararlo otra vez y la que solo dice que este aparato ya no sella. */
const LINEAS_DE_LA_PERDIDA: readonly ClaveDelIngreso[] = ["inPerdidaCelular", "inPerdidaCompu", "inPerdidaCelularSola", "inPerdidaCompuSola"];

/**
 * La línea de la llave perdida que va con la tecla tal como está pintada (#608): ofrece prepararlo otra vez solo si la tecla dice
 * Preparar. Si ofrece otra cosa (Ahora no, un aparato sin bloqueo, un sello en duda que pregunta primero), solo que ya no sella.
 */
export function lineaDeLaPerdida(btn: HTMLElement | null): ClaveDelIngreso {
  const compu = tipoDelAparato() === "compu";
  if (btn?.dataset.momento === "preparar") return compu ? "inPerdidaCompu" : "inPerdidaCelular";
  return compu ? "inPerdidaCompuSola" : "inPerdidaCelularSola";
}

/**
 * Con la línea de la llave perdida a la vista, la deja de acuerdo con la tecla recién pintada (#608): si este aparato volvió a tener la
 * llave de quien está adentro (preparado acá, en otra pestaña o desde Tu cuenta), la saca. Si la tecla dejó de ofrecer preparar, o
 * volvió a ofrecerlo, cambia el texto sin anunciarlo otra vez. Nunca una línea que ofrece algo que la tecla no hace. Otra línea no la toca.
 */
export function ajustarLaLineaDePerdida(llave: boolean, idioma: "es" | "en"): void {
  const linea = typeof document === "undefined" ? null : document.getElementById("llave-espera");
  if (!linea || !LINEAS_DE_LA_PERDIDA.some((k) => linea.dataset.clave === k)) return;
  if (llave) return decirJuntoALaTecla(null, idioma);
  const clave = lineaDeLaPerdida(document.getElementById("btn-freeze"));
  const debe = textoConPiloto(clave, idioma);
  linea.dataset.clave = clave;
  if (linea.textContent !== debe) linea.textContent = debe;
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
  const ofrecer = tecla === "proveedor" ? acciones["ofrecer-proveedor"] : tecla === "campana" ? acciones["ofrecer-campana"] : undefined;
  if (ofrecer) ofrecer();
  else if (toque !== "nada") acciones[toque]?.();
  // Retomando tu cuenta: el toque también vuelve a leer, por si la lectura quedó sin contestar.
  else if (tecla === "retomando") acciones.releer?.();
  return true;
}
