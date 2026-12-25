import { onLangChange, t } from "../../i18n";
import { modesVisible } from "../../modos/bandera";
import { contar } from "../../participaciones";
import { canonicalList } from "../../protocol/canonical";
import { app } from "../../state";
import { textoDeLaTecla } from "../boton-de-sellar";
import { dibujoDeLaHoja, vestirCaras } from "../cara-de-persona";
import { lugarDelNombre } from "../columnas";
import { CUENTA_TAPADA } from "../cuenta-tapada";
import { diceLoDeAntes } from "../tecla-cerrada";
import { escribir, latir } from "../movimiento";
import { cerrarAlTocarElFondo, fueraDelPanel } from "../fondo";
import { seCuentaComoSalen } from "../orden-de-premios";
import { FICHA_MOMENTOS } from "./bandera";
import { publicarAltoDeLaAccion } from "./alto-de-la-accion";
import { montarCabecera } from "./cabecera";
import { soltarLaVuelta } from "./foco-de-vuelta";
import { renglonDeMenu, type RenglonDeMenu } from "./menu-centrado";
import { vigilarLaTecla } from "./mov-tecla";
import { ajustarLaLinea, atarLoDeAntesDelToque, ICONO_DE_LO_QUE_DESTRABA, loQueDiceLaLinea, queDestraba } from "./antes-del-toque";
import { armarFichas, modoALaVista, type FichasDeLaMesa } from "./fichas";
import { armarJuegoYModo, type JuegoYModo, quitarDeLaDescripcion } from "./juego-y-modo";
import { atarGuardaDelSalto } from "./guarda-del-salto";
import { armarLasFilas, type FilasDePremios } from "./premios-filas";
import { anuncioDe, hayMesa, momentoDe, personas, saltaSoloALaMesa, TITULO_DE, type EstadoDeMomentos, type Momento } from "./regla";
import { ponerCargaQueSuma } from "./sumar-lista";
import { crearVentanaDeQr, type VentanaDeQr } from "./ventana-qr";
import { armarVentanaDeVarias } from "./ventana-varias";
import { armarVitrinaDeLaMesa, type VitrinaDeLaMesa } from "./vitrina-mesa";

/**
 * La mesa por momentos (#626, parte 1): con la bandera prendida (`bandera.ts`), la ficha es la hoja (tu gente, en renglones
 * numerados con el dibujo de cada persona) y la mesa (Tu sorteo: los premios con su contador y la tecla de sellar).
 *
 * - En la compu es una sola pantalla: la hoja a la izquierda, siempre a la vista, y la mesa a la derecha, que aparece con dos
 *   nombres. No hay Seguir: pegar lleva el foco al premio, salvo que haya un aviso, que se lleva el foco.
 * - En el celular son dos pantallas con la tecla siempre abajo, en el mismo lugar: Pegar lista con la lista vacía o con un
 *   nombre, Seguir con 12 personas con la lista escrita a mano o con un aviso, y Sellar en la mesa. Al pegar una lista limpia se
 *   salta solo a la mesa (la variante A, `regla.ts`), que trae arriba los tres primeros renglones de la hoja con Cambiar.
 * - Las pestañas Premios, Turnos y Amigo secreto quedan arriba de la hoja desde la lista vacía, y ya no vuelven a la ficha de
 *   siempre. En la mesa del celular el modo es el título de los premios.
 *
 * Se arma **moviendo los nodos que ya existen**, como `../plegable.ts`: cada pieza pasa entera, con su id y sus manejadores, a la
 * sección de su momento, y en su lugar queda una marca (un comentario) para devolverla. Nada de lo que la usa se entera, y los
 * auditores la siguen encontrando por su id.
 *
 * La vitrina con el juego que va a poner el sello va arriba de la mesa (`vitrina-mesa.ts`), las fichas Oficial, Logo y Bases junto a
 * la tecla (`fichas.ts`), y la tecla dice antes del toque lo que destraba (`antes-del-toque.ts`). Traer más junta de dónde sale la
 * gente, y Con QR, las formas en que se suma sola (`ventana-qr.ts`).
 *
 * El modo stand, el panel de una campaña y el registro de equipos a la vista dejan la ficha como la de siempre. Sin la bandera
 * no se arma nada y la página queda exactamente como siempre. Nada de esto decide quién gana.
 */

const MOMENTOS: readonly Momento[] = ["lista", "mesa"];

/** Donde la hoja y la mesa van juntas: la compu, el celular acostado y la página al 200 % (src/ficha.css, las dos columnas). */
export const UNA_PANTALLA = "(min-width: 900px), (min-width: 640px) and (max-height: 480px)";

/** La parte de la dirección de cada momento, para el historial. */
export const HASH_DE: Readonly<Record<Momento, string>> = { lista: "#lista", mesa: "#mesa" };

/** El momento que nombra la dirección (`#mesa`), o `null`. Las de antes (`#premios`, `#listo`) son la mesa. */
export function momentoDelHash(hash: string): Momento | null {
  if (hash === "#premios" || hash === "#listo") return "mesa";
  return MOMENTOS.find((m) => HASH_DE[m] === hash) ?? null;
}

interface EntradaDeMomento {
  momento: Momento;
  desde: Momento | null;
}

const deLaHistoria = (estado: unknown, campo: "momento" | "desde"): Momento | null => {
  if (typeof estado !== "object" || estado === null || !(campo in estado)) return null;
  const m = (estado as Record<string, unknown>)[campo];
  return m === "premios" || m === "listo" ? "mesa" : (MOMENTOS.find((x) => x === m) ?? null);
};

/** Las piezas de la ficha que van a cada momento, en su orden. Se buscan dentro de la hoja (`.ficha-hoja`). */
const PIEZAS: Readonly<Record<Momento, readonly string[]>> = {
  lista: [".ficha-lista"],
  mesa: ["#premio-campo", "#ganadores-control", "#ya-entraste", "#mas-opciones", "#tecla"],
};

/** Lo que el esqueleto necesita leer de la página. `nombres` son personas; `lineas`, los renglones de la lista. */
export type LecturaDeMomentos = Pick<EstadoDeMomentos, "nombres" | "sellada" | "revelado"> & { lineas?: number; premios?: number };

/** Lo que dice la página: las personas de la lista, como cuenta la tecla, los renglones y si la lista está sellada. */
function leerDeLaPagina(): LecturaDeMomentos {
  const lineas = document.getElementById("names")?.childElementCount ?? 0;
  const ta = document.getElementById("ta");
  const nombres = lineas > 0 && ta instanceof HTMLTextAreaElement ? contar(canonicalList(ta.value), modesVisible()).personas : lineas;
  return { nombres, lineas, sellada: app.frozen !== null, revelado: app.drawn !== null };
}

/** Los nombres de la lista, como los muestra la hoja: sin repetidos y en el orden en que se escribieron. */
function nombresDeLaLista(): string[] {
  const ta = document.getElementById("ta");
  return ta instanceof HTMLTextAreaElement ? canonicalList(ta.value) : [];
}

interface PiezasDeLaLista {
  pegar: HTMLButtonElement;
  /** Con la lista vacía: Luma o archivo. */
  subir: HTMLButtonElement;
  /** Con nombres: Traer más. */
  agregar: HTMLButtonElement;
  /** Con la lista vacía: Con QR. Con nombres es un renglón de Traer más. */
  conQr: HTMLButtonElement;
  menuQr: RenglonDeMenu;
  menuVarias: RenglonDeMenu;
  ventanaQr: VentanaDeQr;
  menu: HTMLDialogElement;
  menuTitulo: HTMLElement;
  menuPegar: RenglonDeMenu;
  /** Se abrió: el segundo clic del mismo doble clic no lo cierra. */
  seAbrio(): void;
  /** El botón que abrió el menú: su título es el del menú y ahí vuelve el foco. */
  desde: HTMLButtonElement | null;
}

/** La hoja plegada de la mesa del celular: cuántas personas, Cambiar, Mostrar y los tres primeros renglones. */
interface Plegada {
  caja: HTMLElement;
  titulo: HTMLElement;
  nombres: HTMLOListElement;
}

interface Armado {
  hoja: HTMLElement;
  secciones: Record<Momento, HTMLElement>;
  titulos: Record<Momento, HTMLElement>;
  /** El número del título de la hoja (12 personas), que late cuando cambia. */
  cuenta: HTMLElement;
  /** Mostrar, junto al título de la hoja: la lista en grande. */
  mostrar: HTMLButtonElement;
  /** Seguir con 12 personas (solo en el celular). */
  seguir: HTMLButtonElement;
  accionLista: HTMLElement;
  plegada: Plegada;
  /** El título de los premios en la mesa del celular: el modo (Premios, Turnos o Amigo secreto). */
  modoTitulo: HTMLElement;
  /** Lo que no deja sellar en los premios, junto a la tecla y antes del toque. */
  freno: HTMLElement;
  lugares: Array<[Comment, HTMLElement]>;
  lista: PiezasDeLaLista;
  premios: FilasDePremios;
  fichas: FichasDeLaMesa;
  vitrina: VitrinaDeLaMesa;
  /** El juego y el modo, en la descripción de la tecla. */
  juegoYModo: JuegoYModo;
  /** Marca el salto solo a la mesa: la tecla no responde un momento (`guarda-del-salto.ts`). */
  marcarElSalto: () => void;
  deshacer: Array<() => void>;
}

/** Lo que se pidió traer (pegar o un archivo) y cuántas personas había: al llegar los nombres, se dice cuántos entraron. */
let cargaPendiente: { antes: number; archivo: boolean } | null = null;

let leer: () => LecturaDeMomentos = leerDeLaPagina;
let armado: Armado | null = null;
/** El momento al que se fue con Seguir, Cambiar o el atrás (en el celular). */
let en: Momento | undefined;
/** El momento a la vista. */
let actual: Momento | null = null;
let estabaSellada = false;
/** Cuántas personas había la última vez: el número del título late hacia donde cambió. */
let personasAntes = 0;
let quitar: Array<() => void> = [];
let conIdioma = false;

const conBandera = (): boolean => document.body.dataset.ficha === FICHA_MOMENTOS;
const enElStand = (): boolean => document.body.dataset.stand === "1";
/** El stand con la cara de siempre no usa la mesa. En la pantalla del mundo (#773) sí: es el mismo lugar (`../mundo/stand.ts`). */
const standSinMesa = (): boolean => enElStand() && document.body.dataset.mundo !== "1";
/** ¿La hoja y la mesa van juntas? En la pantalla del mundo (#773), siempre. Sin `matchMedia` (las pruebas), como en el celular. */
const unaPantalla = (): boolean => document.body.dataset.mundo === "1" || (typeof matchMedia === "function" && matchMedia(UNA_PANTALLA).matches);
const modoDelSorteo = (): string => document.getElementById("modo-botones")?.dataset.modo ?? "sorteo";

/** Lo que todavía no es de un momento: el panel de una campaña o el registro de equipos a la vista. Ahí la ficha es la de siempre. */
function hayAlgoAparte(): boolean {
  if (document.getElementById("cpo-panel")) return true;
  return document.getElementById("equipos-panel")?.hidden === false;
}

/** Con el registro de equipos a la vista, el foco va a su título (`../equipos-sala.ts`). Devuelve si lo llevó. */
function enfocarElRegistro(): boolean {
  const panel = document.getElementById("equipos-panel");
  if (!panel || panel.hidden) return false;
  const titulo = panel.querySelector<HTMLElement>("h2, h3");
  if (!titulo) return false;
  if (!titulo.hasAttribute("tabindex")) titulo.tabIndex = -1;
  titulo.focus({ preventScroll: true });
  return true;
}

/** ¿Está abierto el panel de Veces por persona? Ocupa el lugar de la lista (`participants.ts`). */
const vecesAbierto = (): boolean => document.getElementById("sec-participants")?.classList.contains("viendo-veces") === true;

/** ¿Quedó un aviso junto a la hoja? Un aviso frena el salto solo a la mesa y, en la compu, se lleva el foco. */
function avisoDeLaLista(): HTMLElement | null {
  const visible = (id: string): HTMLElement | null => {
    const el = document.getElementById(id);
    if (!el || el.hidden || el.style.display === "none" || el.closest("[hidden]") !== null) return null;
    return el;
  };
  const deAbajo = visible("lista-cuidado") ?? visible("participaciones-aviso") ?? visible("ya-ganaron");
  if (deAbajo) return deAbajo;
  // El de arriba de la hoja dice lo que pasó con lo pegado (dos que parecen la misma persona, la numeración que se quitó).
  const deArriba = visible("csv-aviso");
  if (!deArriba?.textContent) return null;
  deArriba.tabIndex = -1;
  return deArriba;
}

function boton(clase: string, id: string, clave: string, ico?: string): HTMLButtonElement {
  const b = document.createElement("button");
  b.type = "button";
  b.className = clase;
  b.id = id;
  b.dataset.i = clave;
  b.textContent = t(clave);
  if (ico) b.dataset.ico = ico;
  return b;
}

/** Arma la hoja y la mesa y les pasa las piezas. Devuelve si quedó armado: sin alguna pieza no se toca nada. */
function armar(): boolean {
  if (armado) return true;
  const hoja = document.querySelector<HTMLElement>("#sec-participants .ficha-hoja");
  if (!hoja) return false;
  const pegar = hoja.querySelector<HTMLButtonElement>("#btn-pegar");
  if (!pegar) return false;
  const piezas = {} as Record<Momento, HTMLElement[]>;
  for (const m of MOMENTOS) {
    const encontradas = PIEZAS[m].map((s) => hoja.querySelector<HTMLElement>(s));
    if (encontradas.some((p) => p === null)) return false;
    piezas[m] = encontradas as HTMLElement[];
  }
  const lugares: Array<[Comment, HTMLElement]> = [];
  const deshacer: Array<() => void> = [];
  const mover = (pieza: HTMLElement, poner: (p: HTMLElement) => void): void => {
    const lugar = document.createComment("momento");
    pieza.before(lugar);
    lugares.push([lugar, pieza]);
    poner(pieza);
  };
  const secciones = {} as Record<Momento, HTMLElement>;
  const titulos = {} as Record<Momento, HTMLElement>;
  for (const m of MOMENTOS) {
    const sec = document.createElement("section");
    sec.className = "momento";
    sec.id = `momento-${m}`;
    sec.dataset.momento = m;
    sec.setAttribute("aria-labelledby", `momento-${m}-t`);
    const h2 = document.createElement("h2");
    h2.className = "momento-titulo";
    h2.id = `momento-${m}-t`;
    h2.tabIndex = -1;
    sec.append(h2);
    secciones[m] = sec;
    titulos[m] = h2;
  }
  // La hoja: su título (¿Quiénes participan?, o 12 personas con nombres) con Mostrar al lado, la lista y la acción pegada abajo.
  const cabLista = document.createElement("div");
  cabLista.className = "momento-cab";
  titulos.lista.before(cabLista);
  cabLista.append(titulos.lista);
  const cuenta = document.createElement("span");
  cuenta.className = "momento-cuenta-n";
  const mostrar = boton("ghost mini momento-mostrar", "momento-mostrar", "momMostrar", "sala");
  mostrar.dataset.iAria = "momMostrarAria";
  mostrar.setAttribute("aria-label", t("momMostrarAria"));
  mostrar.addEventListener("click", () => document.getElementById("btn-sala")?.click());
  cabLista.append(mostrar);
  for (const pieza of piezas.lista) mover(pieza, (p) => secciones.lista.append(p));
  const accionLista = document.createElement("div");
  accionLista.className = "momento-accion";
  const seguir = boton("primary", "momento-lista-seguir", "momSeguirCon", "derecha");
  seguir.dataset.tecla = "seguir";
  seguir.addEventListener("click", () => irAlMomento("mesa"));
  mover(pegar, (p) => accionLista.append(p));
  accionLista.append(seguir);
  secciones.lista.append(accionLista);

  // La mesa: el título para el lector y el foco, la hoja plegada (celular), el lugar de la vitrina, el modo, los premios, el
  // lugar de las fichas y la tecla.
  titulos.mesa.classList.add("momento-titulo-lector");
  titulos.mesa.dataset.i = TITULO_DE.mesa;
  titulos.mesa.textContent = t(TITULO_DE.mesa);
  const plegada = armarLaPlegada();
  const vitrina = document.createElement("div");
  vitrina.className = "mesa-vitrina";
  vitrina.id = "mesa-vitrina";
  const modoTitulo = document.createElement("h3");
  modoTitulo.className = "mesa-modo";
  modoTitulo.id = "mesa-modo";
  const fichas = document.createElement("div");
  fichas.className = "mesa-fichas";
  fichas.id = "mesa-fichas";
  secciones.mesa.append(plegada.caja, vitrina, modoTitulo);
  const [campoPremio, ganadores, yaEntraste, masOpciones, tecla] = piezas.mesa as [HTMLElement, HTMLElement, HTMLElement, HTMLElement, HTMLElement];
  // Lo que el Amigo secreto no protege (Privacidad, plegado como siempre), debajo del modo.
  const privacidad = secciones.lista.querySelector<HTMLElement>("#amigo-privacidad-fila");
  if (privacidad) mover(privacidad, (p) => secciones.mesa.append(p));
  mover(campoPremio, (p) => secciones.mesa.append(p));
  mover(ganadores, (p) => secciones.mesa.append(p));
  secciones.mesa.append(fichas);
  mover(masOpciones, (p) => fichas.append(p));
  mover(yaEntraste, (p) => secciones.mesa.append(p));
  // Lo que frena en los premios (más ganadores que personas, un premio que no entra, un renglón vacío) se dice acá, junto a la
  // tecla y antes del toque. La región está siempre, vacía cuando nada frena: así el lector la anuncia cuando dice algo.
  const freno = document.createElement("p");
  freno.className = "note momento-freno";
  freno.id = "momento-premios-freno";
  freno.dataset.ico = "info";
  freno.setAttribute("role", "status");
  secciones.mesa.append(freno);
  mover(tecla, (p) => secciones.mesa.append(p));

  hoja.prepend(secciones.lista, secciones.mesa);
  const lista = armarLaLista(hoja, secciones.lista, pegar, lugares, deshacer);
  const premios = armarLasFilas(campoPremio, deshacer);
  const lasFichas = armarFichas(secciones.mesa, fichas, masOpciones, deshacer);
  const laVitrina = armarVitrinaDeLaMesa(vitrina, { hoja, lista: secciones.lista, mesa: secciones.mesa, plegada: plegada.caja }, deshacer);
  ponerElModoEnLasPestanas(deshacer);
  // La barra pegada de la acción publica su alto: lo que recibe el foco no queda debajo de ella.
  deshacer.push(publicarAltoDeLaAccion([accionLista]));
  // Pegar lista, Seguir y Sellar se turnan en el mismo lugar: con peso.
  const btnFreeze = tecla.querySelector<HTMLElement>("#btn-freeze");
  deshacer.push(vigilarLaTecla([pegar, seguir, ...(btnFreeze ? [btnFreeze] : [])]));
  if (btnFreeze) atarElFreno(btnFreeze, secciones.mesa, freno, deshacer);
  // En el celular el salto solo deja Sellar bajo el dedo que tocó Pegar lista: un momento sin responder.
  const marcarElSalto = btnFreeze ? atarGuardaDelSalto(btnFreeze, secciones.mesa, deshacer) : (): void => undefined;
  // Lo que falta para poder sellar lo dice la tecla antes del toque, y su toque lo resuelve.
  if (btnFreeze) atarLoDeAntesDelToque(secciones.mesa, pintarLaTecla, deshacer);
  // Después del freno: al desarmar, cada uno saca de la descripción de la tecla solo lo suyo.
  const juegoYModo = armarJuegoYModo(freno, btnFreeze, deshacer);
  // El texto gris de la hoja: el corto mientras la mesa está armada, y los tres ejemplos de siempre al desarmarla (el puesto con QR, el
  // registro de equipos, una campaña). Con otro idioma lo escribe `../participants.ts`.
  const ta = hoja.querySelector<HTMLTextAreaElement>("#ta");
  if (ta) {
    ta.placeholder = t("momOpArchivoL");
    deshacer.push(() => {
      ta.placeholder = t("placeholder");
    });
  }
  armado = { hoja, secciones, titulos, cuenta, mostrar, seguir, accionLista, plegada, modoTitulo, freno, lugares, lista, premios, fichas: lasFichas, vitrina: laVitrina, juegoYModo, marcarElSalto, deshacer };
  return true;
}

/**
 * Con algo que frena en los premios la tecla queda apagada para el toque (`aria-disabled`) y lo dice: la línea del freno va junto
 * a ella y el lector la oye como su descripción. Un toque igual no sella: lleva el foco al renglón que frena. Lo de siempre que
 * escribe la tecla (`disabled`, el texto) no se toca.
 */
function atarElFreno(tecla: HTMLElement, mesa: HTMLElement, freno: HTMLElement, deshacer: Array<() => void>): void {
  tecla.setAttribute("aria-describedby", [tecla.getAttribute("aria-describedby"), freno.id].filter(Boolean).join(" "));
  const alTocar = (e: Event): void => {
    if (tecla.dataset.frenoMesa !== "1" || diceLoDeAntes(tecla) || !(e.target instanceof Element) || !tecla.contains(e.target)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    const n = Number(freno.dataset.renglon) || 1;
    document.getElementById(`momento-premio-${n}`)?.focus({ preventScroll: true });
  };
  mesa.addEventListener("click", alTocar, true);
  deshacer.push(() => {
    mesa.removeEventListener("click", alTocar, true);
    // Solo lo suyo: lo que otro código sumó a la descripción mientras la mesa estaba armada se queda.
    quitarDeLaDescripcion(tecla, freno.id);
    if (tecla.dataset.frenoAria === "1") tecla.removeAttribute("aria-disabled");
    delete tecla.dataset.frenoMesa;
    delete tecla.dataset.frenoAria;
  });
}

/** Escribe lo que frena en los premios, o nada. Solo en el sorteo de premios y sin sellar. */
function pintarElFreno(l: LecturaDeMomentos): void {
  if (!armado) return;
  const tecla = document.getElementById("btn-freeze");
  // En el stand no hay premios: nada frena por ellos.
  const razon = !enElStand() && modoDelSorteo() === "sorteo" && !l.sellada && !l.revelado && hayMesa(l) ? armado.premios.freno(l.nombres) : null;
  const texto = razon ? `${razon}.` : "";
  if (armado.freno.textContent !== texto) armado.freno.textContent = texto;
  // El renglón que frena, para llevar el foco ahí si igual se toca la tecla.
  armado.freno.dataset.renglon = String(razon ? (armado.premios.renglonDelFreno(l.nombres) ?? 1) : 1);
  if (!tecla) return;
  // `aria-disabled` también lo usa la tecla sin cuenta (su toque abre la ventana de entrar): se pone solo si no estaba, y se saca
  // solo si lo puso el freno. Cuando la tecla guarda el sorteo de antes de quien ya salió (#718), los premios de esta lista no la frenan.
  const frena = razon !== null && !diceLoDeAntes(tecla);
  if (frena && tecla.dataset.frenoMesa !== "1") {
    tecla.dataset.frenoMesa = "1";
    if (!tecla.hasAttribute("aria-disabled")) {
      tecla.setAttribute("aria-disabled", "true");
      tecla.dataset.frenoAria = "1";
    }
  } else if (!frena && tecla.dataset.frenoMesa === "1") {
    delete tecla.dataset.frenoMesa;
    if (tecla.dataset.frenoAria === "1") tecla.removeAttribute("aria-disabled");
    delete tecla.dataset.frenoAria;
  }
}

/** La hoja plegada de la mesa del celular: 12 personas con Cambiar y Mostrar, y los tres primeros renglones de verdad. */
function armarLaPlegada(): Plegada {
  const caja = document.createElement("div");
  caja.className = "mesa-plegada";
  caja.id = "mesa-plegada";
  const cab = document.createElement("div");
  cab.className = "mesa-plegada-cab";
  const titulo = document.createElement("p");
  titulo.className = "mesa-plegada-t";
  titulo.id = "mesa-plegada-t";
  const cambiar = boton("ghost mini", "mesa-plegada-cambiar", "momCambiar", "lapiz");
  cambiar.dataset.iAria = "momCambiarLista";
  cambiar.setAttribute("aria-label", t("momCambiarLista"));
  cambiar.addEventListener("click", () => volverALaHoja(null));
  const mostrar = boton("ghost mini", "mesa-plegada-mostrar", "momMostrar", "sala");
  mostrar.dataset.iAria = "momMostrarAria";
  mostrar.setAttribute("aria-label", t("momMostrarAria"));
  mostrar.addEventListener("click", () => document.getElementById("btn-sala")?.click());
  cab.append(titulo, cambiar, mostrar);
  const nombres = document.createElement("ol");
  nombres.className = "mesa-plegada-nombres";
  nombres.setAttribute("aria-labelledby", "mesa-plegada-t");
  // Tocar un renglón vuelve a la hoja con el cursor en ese nombre. Cada renglón es un botón: el teclado y el lector llegan.
  nombres.addEventListener("click", (e) => {
    const li = (e.target as Element | null)?.closest<HTMLLIElement>("li");
    if (li) volverALaHoja(li.dataset.nombre ?? null);
  });
  caja.append(cab, nombres);
  return { caja, titulo, nombres };
}

/** Pinta la hoja plegada con los tres primeros renglones: número, dibujo y nombre. Los nombres van como texto, nunca como marcado. */
function pintarLaPlegada(nombres: readonly string[]): void {
  if (!armado) return;
  const { titulo, nombres: ol } = armado.plegada;
  const texto = personas(nombres.length, (k) => t(k));
  if (titulo.textContent !== texto) titulo.textContent = texto;
  const primeros = nombres.slice(0, 3);
  const clave = primeros.join("\n");
  if (ol.dataset.clave === clave) {
    // Los mismos renglones: solo su nombre para el lector, por si cambió el idioma.
    for (const b of ol.querySelectorAll<HTMLButtonElement>("button.mesa-plegada-renglon")) rotularRenglon(b, b.closest("li")?.dataset.nombre ?? "");
    return;
  }
  const antes = ol.dataset.clave;
  ol.dataset.clave = clave;
  ol.replaceChildren(
    ...primeros.map((nombre) => {
      const li = document.createElement("li");
      li.dataset.nombre = nombre;
      const b = document.createElement("button");
      b.type = "button";
      b.className = "mesa-plegada-renglon";
      rotularRenglon(b, nombre);
      const dibujo = dibujoDeLaHoja(nombre);
      const n = document.createElement("span");
      n.className = "columna-nombre";
      n.textContent = nombre;
      b.append(dibujo, n);
      li.append(b);
      return li;
    }),
  );
  vestirCaras(ol, () => nombres);
  // Al llegar los nombres, los renglones de la hoja plegada se escriben como los de la hoja. Al abrir, no.
  const viejos = new Set((antes ?? "").split("\n"));
  if (antes !== undefined) escribir([...ol.querySelectorAll<HTMLLIElement>("li")].filter((li) => !viejos.has(li.dataset.nombre ?? "")), "escribir");
}

/** El nombre que oye el lector de un renglón de la hoja plegada empieza con lo que se ve: quien maneja por voz dice el nombre. */
function rotularRenglon(b: HTMLButtonElement, nombre: string): void {
  const dice = t("momCorregirNombre").split("{nombre}").join(nombre);
  if (b.getAttribute("aria-label") !== dice) b.setAttribute("aria-label", dice);
}

/** Vuelve de la mesa a la hoja, con el cursor en el nombre tocado o al final. */
function volverALaHoja(nombre: string | null): void {
  volverA("lista");
  const ta = document.getElementById("ta");
  if (!(ta instanceof HTMLTextAreaElement) || ta.disabled) return;
  const lugar = nombre ? lugarDelNombre(ta.value, nombre) : ta.value.length;
  ta.focus({ preventScroll: true });
  ta.setSelectionRange(lugar, lugar);
}

/**
 * La pestaña de Turnos lleva, con la bandera, su ícono propio de un orden (1, 2 y 3): el de siempre (`turnos`) es el mismo que
 * el de la lista. Al desarmar vuelve el de siempre.
 */
function ponerElModoEnLasPestanas(deshacer: Array<() => void>): void {
  const turnos = document.getElementById("btn-turnos");
  if (turnos?.dataset.ico === "turnos") {
    turnos.dataset.ico = "orden";
    deshacer.push(() => {
      turnos.dataset.ico = "turnos";
    });
  }
  // Qué hace (`#modo-ayuda-fila`, de `../turnos.ts`) sigue a la vista con Turnos o Amigo secreto: con el dedo o con el teclado no
  // hay otra forma de leer lo que hace el modo.
}

/**
 * La lista, ¿Quiénes participan? Sobre las piezas que ya movió `armar`:
 *
 * - Mientras no hay dos nombres: Luma o archivo, que abre el menú con Un archivo y Luma, y Con QR, que abre su ventana.
 * - Con nombres, Traer más, que abre el mismo menú centrado con Pegar, Un archivo, Luma, Con QR y Participaciones. Lo que traen se
 *   suma a los nombres que ya hay (`sumar-lista.ts`).
 * - Participaciones toca el botón de siempre (`#btn-varias`, que queda en el cuadro de Opciones, escondido) y su panel se abre en su
 *   propia ventana (`ventana-varias.ts`).
 * - Otro nombre (`#btn-otro-nombre`) es un renglón al final de la hoja, con su más y su palabra (`src/ficha.css`).
 *
 * Todo lo que se cambia en una pieza que ya existía queda anotado en `deshacer`.
 */
function armarLaLista(hoja: HTMLElement, seccion: HTMLElement, pegar: HTMLButtonElement, lugares: Array<[Comment, HTMLElement]>, deshacer: Array<() => void>): PiezasDeLaLista {
  const mover = (pieza: HTMLElement, poner: (p: HTMLElement) => void): void => {
    const lugar = document.createComment("momento lista");
    pieza.before(lugar);
    lugares.push([lugar, pieza]);
    poner(pieza);
  };
  const origenes = hoja.querySelector<HTMLElement>("#origenes");
  const subir = boton("ghost", "momento-subir", "momDesdeLuma", "archivo");
  const agregar = boton("ghost", "momento-agregar", "momTraerMas", "lista");
  const conQr = boton("ghost", "momento-qr", "momConQr", "qr");
  for (const b of [subir, agregar, conQr]) {
    b.setAttribute("aria-haspopup", "dialog");
    b.setAttribute("aria-expanded", "false");
  }
  origenes?.prepend(subir, conQr, agregar);
  const pegarOculto = pegar.hidden;
  deshacer.push(() => {
    subir.remove();
    agregar.remove();
    conQr.remove();
    pegar.hidden = pegarOculto;
  });

  // Otro nombre: un renglón con texto debajo del cuadro, fuera de él, así no tapa ningún nombre.
  const otro = hoja.querySelector<HTMLButtonElement>("#btn-otro-nombre");
  const cuadro = otro?.closest<HTMLElement>(".cuadro");
  if (otro && cuadro) {
    mover(otro, (p) => cuadro.after(p));
    const antes = { aria: otro.dataset.iAria, titulo: otro.dataset.iTitle };
    otro.dataset.i = "momEscribirOtro";
    otro.textContent = t("momEscribirOtro");
    if (antes.aria) {
      otro.dataset.iAria = "momEscribirOtroAria";
      otro.setAttribute("aria-label", t("momEscribirOtroAria"));
    }
    if (antes.titulo) {
      otro.dataset.iTitle = "momEscribirOtroAria";
      otro.title = t("momEscribirOtroAria");
    }
    deshacer.push(() => {
      delete otro.dataset.i;
      otro.textContent = "";
      if (antes.aria) {
        otro.dataset.iAria = antes.aria;
        otro.setAttribute("aria-label", t(antes.aria));
      }
      if (antes.titulo) {
        otro.dataset.iTitle = antes.titulo;
        otro.title = t(antes.titulo);
      }
    });
  }

  const ensayo = hoja.querySelector<HTMLElement>("#btn-ensayo");
  const claveEnsayo = ensayo?.dataset.i;
  if (ensayo && claveEnsayo) {
    ensayo.dataset.i = "momProbarEjemplo";
    ensayo.textContent = t("momProbarEjemplo");
    deshacer.push(() => {
      ensayo.dataset.i = claveEnsayo;
      ensayo.textContent = t(claveEnsayo);
    });
  }

  // Más formas y la cabecera de siempre de la lista (La lista, la cuenta y su ícono para verla en grande) no están: el título de
  // la hoja ya dice cuántas personas hay, con Mostrar al lado.
  for (const el of [hoja.querySelector<HTMLElement>("#btn-mas-formas"), hoja.querySelector<HTMLElement>("#lista-cab")]) {
    if (!el || el.hidden) continue;
    el.hidden = true;
    deshacer.push(() => {
      el.hidden = false;
    });
  }

  const menu = document.createElement("dialog");
  menu.id = "momento-agregar-menu";
  menu.className = "momento-menu";
  menu.setAttribute("aria-labelledby", "momento-agregar-t");
  const cab = document.createElement("div");
  cab.className = "momento-menu-cab";
  const titulo = document.createElement("h2");
  titulo.id = "momento-agregar-t";
  titulo.dataset.i = "momTraerMas";
  titulo.textContent = t("momTraerMas");
  const cerrar = boton("ghost", "momento-agregar-cerrar", "salaCerrar", "cerrar");
  cab.append(titulo, cerrar);
  const ops = document.createElement("div");
  ops.className = "momento-menu-ops";
  // Qué trae cada uno va en su línea chica, como en Luma y en Participaciones: con el dedo no hay ayuda al pasar el mouse.
  const menuPegar = renglonDeMenu("momento-agregar-pegar", "momOpPegar", "momOpPegarL");
  const menuSubir = renglonDeMenu("momento-agregar-subir", "momOpArchivo", "momOpArchivoL");
  menuPegar.boton.dataset.ico = "pegar";
  menuSubir.boton.dataset.ico = "archivo";
  ops.append(menuPegar.boton, menuSubir.boton);
  menu.append(cab, ops);
  seccion.append(menu);
  const lumaQ = hoja.querySelector<HTMLElement>("#luma-q");
  const lumaPasos = hoja.querySelector<HTMLElement>("#luma-ayuda");
  if (lumaQ) {
    mover(lumaQ, (p) => ops.append(p));
    vestirLuma(lumaQ, deshacer);
  }
  if (lumaPasos) mover(lumaPasos, (p) => menu.append(p));
  // Con QR y Participaciones cierran este menú y abren su ventana: nunca una ventana encima de otra.
  const ventanaQr = crearVentanaDeQr("momento-qr-menu", hoja, (desde) => abrirMenu(desde as HTMLButtonElement, true));
  seccion.append(ventanaQr.menu.menu);
  deshacer.push(() => ventanaQr.menu.cerrar());
  const menuQr = renglonDeMenu("momento-agregar-qr", "momConQr");
  menuQr.boton.dataset.ico = "qr";
  const menuVarias = renglonDeMenu("momento-agregar-varias", "partAbrir", "momPartL");
  menuVarias.boton.dataset.ico = "contador";
  ops.append(menuQr.boton, menuVarias.boton);
  menuQr.boton.addEventListener("click", () => {
    cerrarMenu();
    ventanaQr.abrir(agregar);
  });
  menuVarias.boton.addEventListener("click", () => {
    cerrarMenu();
    document.getElementById("btn-varias")?.click();
  });
  conQr.addEventListener("click", () => ventanaQr.abrir(conQr));
  armarVentanaDeVarias(seccion, lugarDeMasFormas, deshacer);

  const elegirArchivo = (): void => {
    const archivo = document.getElementById("csv");
    if (archivo instanceof HTMLInputElement && !archivo.disabled) archivo.click();
  };
  subir.addEventListener("click", () => abrirMenu(subir));
  agregar.addEventListener("click", () => abrirMenu(agregar));
  cerrar.addEventListener("click", cerrarMenu);
  menuPegar.boton.addEventListener("click", () => {
    cerrarMenu();
    pegar.click();
  });
  menuSubir.boton.addEventListener("click", () => {
    cerrarMenu();
    elegirArchivo();
  });
  const seAbrio = cerrarAlTocarElFondo(menu, cerrarMenu, { esFondo: fueraDelPanel(menu) });
  menu.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    e.preventDefault();
    cerrarMenu();
  });
  menu.addEventListener("close", despuesDeCerrar);
  return { pegar, subir, agregar, conQr, menu, menuTitulo: titulo, menuPegar, menuQr, menuVarias, ventanaQr, seAbrio, desde: null };
}

/** Luma, el botón de siempre (`#luma-q`), con la forma de un renglón del menú. Al desarmar vuelve a ser el cuadro de siempre. */
function vestirLuma(lumaQ: HTMLElement, deshacer: Array<() => void>): void {
  const antes = { clase: lumaQ.className, clave: lumaQ.dataset.i };
  const r = renglonDeMenu("momento-luma-vestido", "srcLuma", "momOpLumaL");
  r.dato.dataset.i = "momOpLumaD";
  r.dato.textContent = t("momOpLumaD");
  if (antes.clave !== undefined) lumaQ.dataset.i = "";
  lumaQ.className = "momento-op";
  lumaQ.replaceChildren(...r.boton.childNodes);
  deshacer.push(() => {
    lumaQ.className = antes.clase;
    if (antes.clave !== undefined) {
      lumaQ.dataset.i = antes.clave;
      lumaQ.textContent = t(antes.clave);
    }
  });
}

const menuAbierto = (): boolean => armado?.lista.menu.hasAttribute("open") === true;

/**
 * Abre el menú para traer nombres desde `desde`: el título es el de ese botón, Pegar está solo con nombres. `sinQr`: se viene de Con QR,
 * buscando cómo traer la lista de un sorteo que cuenta, y van Pegar, Un archivo y Luma.
 */
function abrirMenu(desde: HTMLButtonElement, sinQr = false): void {
  const a = armado;
  if (!a || menuAbierto()) return;
  const { menu, menuTitulo, menuPegar } = a.lista;
  const clave = sinQr ? "momCuentaT" : (desde.dataset.i ?? "momTraerMas");
  menuTitulo.dataset.i = clave;
  menuTitulo.textContent = t(clave);
  // Con la lista vacía, Pegar lista ya es la tecla y Con QR está a la vista al lado.
  const vacia = desde === a.lista.subir;
  menuPegar.boton.hidden = vacia;
  a.lista.menuQr.boton.hidden = vacia || sinQr || !a.lista.ventanaQr.hay();
  const varias = document.getElementById("btn-varias");
  a.lista.menuVarias.boton.hidden = vacia || sinQr || !varias || varias.hidden || (varias as HTMLButtonElement).disabled;
  a.lista.menuVarias.titulo.dataset.i = modoDelSorteo() === "turnos" ? "partAbrirTurnos" : "partAbrir";
  a.lista.menuVarias.titulo.textContent = t(a.lista.menuVarias.titulo.dataset.i);
  a.lista.desde = desde;
  if (typeof menu.showModal === "function") menu.showModal();
  else menu.setAttribute("open", "");
  a.lista.seAbrio();
  desde.setAttribute("aria-expanded", "true");
  const primera = [...menu.querySelectorAll<HTMLButtonElement>(".momento-menu-ops > button")].find((b) => !b.hidden);
  primera?.focus();
}

/** Lo que ocupa el lugar de Más formas: Traer más o Luma o archivo, el que se vea. */
function lugarDeMasFormas(): HTMLButtonElement | null {
  const a = armado;
  if (!a) return null;
  return [a.lista.agregar, a.lista.subir].find((b) => b.closest("[hidden]") === null) ?? null;
}

function cerrarMenu(): void {
  const a = armado;
  if (!a) return;
  const { menu } = a.lista;
  if (menu.hasAttribute("open")) {
    if (typeof menu.close === "function") menu.close();
    menu.removeAttribute("open");
  }
  despuesDeCerrar();
}

/** Al cerrar el menú, los pasos de Luma no quedan abiertos detrás y el foco vuelve al botón que lo abrió. */
function despuesDeCerrar(): void {
  const a = armado;
  const desde = a?.lista.desde;
  if (!a || !desde || desde.getAttribute("aria-expanded") !== "true") return;
  desde.setAttribute("aria-expanded", "false");
  a.lista.desde = null;
  if (document.getElementById("luma-ayuda")?.hidden === false) document.getElementById("luma-cerrar")?.click();
  const foco = document.activeElement;
  if (!foco || foco === document.body || a.lista.menu.contains(foco)) desde.focus({ preventScroll: true });
}

/** El título de la hoja: ¿Quiénes participan? sin nombres, y 12 personas con nombres, con el número en su lugar para latir. */
function pintarElTitulo(n: number): void {
  if (!armado) return;
  const h2 = armado.titulos.lista;
  const cuenta = armado.cuenta;
  if (n <= 0) {
    if (h2.dataset.i !== TITULO_DE.lista || h2.textContent !== t(TITULO_DE.lista)) {
      h2.dataset.i = TITULO_DE.lista;
      h2.textContent = t(TITULO_DE.lista);
    }
  } else {
    delete h2.dataset.i;
    const [antes = "", despues = ""] = (n === 1 ? t("momPersonaUna").replace("1", "{n}") : t("momPersonas")).split("{n}");
    if (cuenta.textContent !== String(n)) cuenta.textContent = String(n);
    if (h2.firstChild?.textContent !== antes || h2.lastChild?.textContent !== despues || !h2.contains(cuenta)) h2.replaceChildren(antes, cuenta, despues);
  }
  if (n !== personasAntes && n > 0 && personasAntes > 0) latir(cuenta, n > personasAntes ? 1 : -1);
  personasAntes = n;
  armado.mostrar.hidden = n < 1 || document.getElementById("btn-sala") === null;
}

/**
 * La acción de la hoja, en el mismo lugar: Pegar lista sin nombres o con uno (`participants.ts` le da el color), y Seguir con 12
 * personas con dos o más (solo en el celular: en la compu la mesa ya está al lado). Lo que trae nombres pasa al menú.
 */
function pintarLaLista(l: LecturaDeMomentos, m: Momento, juntas: boolean): void {
  if (!armado) return;
  const { pegar, subir, agregar, conQr, ventanaQr, desde } = armado.lista;
  const lineas = l.lineas ?? l.nombres;
  const armada = l.nombres >= 2;
  pegar.hidden = armada;
  subir.hidden = lineas >= 2;
  agregar.hidden = lineas < 2;
  conQr.hidden = lineas >= 2 || !ventanaQr.hay();
  const seguir = armado.seguir;
  seguir.hidden = !armada || juntas;
  const texto = t("momSeguirCon").replace("{n}", String(l.nombres));
  if (seguir.textContent !== texto) seguir.textContent = texto;
  // Con Veces por persona abierto, su Listo es la acción: la barra de la hoja no compite con él.
  armado.accionLista.hidden = (pegar.hidden && seguir.hidden) || vecesAbierto();
  if (m !== "lista" && !juntas) {
    cerrarMenu();
    ventanaQr.menu.cerrar();
  }
  else if (desde !== null && desde.hidden) cerrarMenu();
}

/** Con la lista armada, si el foco quedó en algo que se escondió (Pegar lista), pasa a lo que sigue sin mover la pantalla. */
function rescatarElFoco(): void {
  const a = armado;
  if (!a) return;
  const { pegar, subir, agregar, conQr } = a.lista;
  const foco = document.activeElement as HTMLElement | null;
  if (foco !== pegar && foco !== subir && foco !== conQr) return;
  if (foco.closest("[hidden]") === null) return;
  const destino = [a.seguir, agregar].find((b) => !b.disabled && b.closest("[hidden]") === null);
  destino?.focus({ preventScroll: true });
}

/**
 * Después de pegar o de traer un archivo, se dice una sola vez cuántos nombres entraron (Entraron 12 nombres). Si la lista estaba
 * vacía y quedó limpia, en el celular se salta solo a la mesa y el lector oye también Tu sorteo, y la tecla no responde un
 * momento. En la compu, si la lista estaba vacía, el foco va al premio, salvo que haya un aviso, que se lleva el foco.
 */
function avisarLoQueEntro(l: LecturaDeMomentos): void {
  const p = cargaPendiente;
  if (!p || l.nombres === p.antes) return;
  cargaPendiente = null;
  const entraron = l.nombres - p.antes;
  if (entraron <= 0) return;
  const aviso = document.getElementById("sig-aviso");
  const dice = entraron === 1 ? t("momEntroUno") : t("momEntraron").replace("{n}", String(entraron));
  const conAviso = avisoDeLaLista();
  if (unaPantalla()) {
    if (aviso && !(p.archivo && p.antes > 0)) aviso.textContent = dice;
    // El foco va al premio solo si la lista estaba vacía: pegar en medio de una lista deja el foco donde estaba.
    if (!hayMesa(l) || p.antes > 0) return;
    if (conAviso) conAviso.focus({ preventScroll: true });
    else document.getElementById("momento-premio-1")?.focus({ preventScroll: true });
    return;
  }
  if (saltaSoloALaMesa({ antes: p.antes, despues: l.nombres, aviso: conAviso !== null, aMano: false })) {
    irAlMomento("mesa", { anuncio: `${dice}. ${t(TITULO_DE.mesa)}` });
    armado?.marcarElSalto();
    return;
  }
  if (aviso && !(p.archivo && p.antes > 0)) aviso.textContent = dice;
}

/** El título de los premios en la mesa del celular dice el modo, con su ícono. En la compu lo dicen las pestañas. */
function pintarElModo(): void {
  if (!armado) return;
  const modo = modoDelSorteo();
  const [clave, ico] = modo === "turnos" ? ["modoTurnos", "orden"] : modo === "amigo" ? ["amigoOption", "amigo"] : ["modoSorteo", "regalo"];
  const el = armado.modoTitulo;
  if (el.dataset.i !== clave) {
    el.dataset.i = clave;
    el.textContent = t(clave);
  }
  el.dataset.ico = ico;
  armado.secciones.mesa.dataset.modo = modo;
  // En Turnos y Amigo secreto el renglón del premio pasa a ser el nombre de ese sorteo, en el mismo lugar.
  const prize = document.getElementById("prize");
  if (prize instanceof HTMLInputElement) {
    const ph = modo === "sorteo" ? "prizePh" : "momNombrePh";
    if (prize.dataset.iPh !== ph) {
      prize.dataset.iPh = ph;
      prize.placeholder = t(ph);
    }
  }
}

/** Devuelve cada pieza a su lugar de siempre y saca las secciones: la ficha queda como sin la bandera. */
function desarmar(): void {
  if (!armado) return;
  soltarLaVuelta();
  const { menu } = armado.lista;
  if (menu.hasAttribute("open")) {
    if (typeof menu.close === "function") menu.close();
    menu.removeAttribute("open");
  }
  for (const [lugar, pieza] of [...armado.lugares].reverse()) lugar.replaceWith(pieza);
  for (const f of armado.deshacer) f();
  const prize = document.getElementById("prize");
  if (prize instanceof HTMLInputElement && prize.dataset.iPh !== "prizePh") {
    prize.dataset.iPh = "prizePh";
    prize.placeholder = t("prizePh");
  }
  for (const m of MOMENTOS) armado.secciones[m].remove();
  delete armado.hoja.dataset.momento;
  delete armado.hoja.dataset.pantalla;
  armado = null;
  actual = null;
  pintarLaTecla();
  document.dispatchEvent(new CustomEvent("tinkazo:momento", { detail: { momento: null } }));
}

/** La tecla de sellar dice lo que se sella (`../boton-de-sellar.ts`): se vuelve a escribir solo si dice lo de sellar. */
function pintarLaTecla(): void {
  const tecla = document.getElementById("btn-freeze");
  const clave = tecla?.dataset.i;
  if (!tecla) return;
  // Con el ingreso propio, la tecla dice lo que hará su toque y la escribe él (`src/ingreso/tecla.ts`): no se pisa.
  const deLaMesa = (clave === "freeze" || clave === "sigEntrarSellar") && tecla.dataset.momento === undefined && !tecla.classList.contains("red-accion");
  if (deLaMesa) {
    const texto = textoDeLaTecla(clave);
    if (tecla.textContent !== texto) tecla.textContent = texto;
  }
  if (!armado) {
    tecla.dataset.ico = "candado";
    tecla.classList.remove("lista");
    return;
  }
  // El candado es solo de sellar: lo que destraba lleva su dibujo, y solo cuando la tecla lo dice. Mientras faltan nombres dice eso, y
  // no lleva el dibujo de otra cosa. La barra de lo que sigue copia el de la tecla.
  const que = clave === "freeze" ? queDestraba() : null;
  const ico = tecla.classList.contains("red-accion") ? "red" : tecla.dataset.momento !== undefined ? (ICONO_DEL_INGRESO[tecla.dataset.momento] ?? "cuenta") : clave === "sigEntrarSellar" ? "cuenta" : que !== null ? ICONO_DE_LO_QUE_DESTRABA[que] : "candado";
  if (tecla.dataset.ico !== ico) tecla.dataset.ico = ico;
  // En la otra red la tecla queda encendida: su toque vuelve a preguntarle a la billetera y dice cómo cambiarla. Apagada queda solo
  // con el freno de los premios, donde lo que hay que tocar es otra cosa.
  ajustarLaLinea();
  // El Listo: con todo en orden la tecla se enciende con su aro. Nunca con la lista cerrada.
  const l = leer();
  const enciende = ico === "candado" && (clave === "freeze" || clave === "standEmpezar") && !(tecla as HTMLButtonElement).disabled && tecla.dataset.frenoMesa !== "1" && hayMesa(l) && !l.sellada && !l.revelado;
  if (tecla.classList.contains("lista") !== enciende) tecla.classList.toggle("lista", enciende);
}

/** El dibujo de la tecla cuando la escribe el ingreso propio (`data-momento`): lo mismo que dice su palabra. */
const ICONO_DEL_INGRESO: Readonly<Record<string, string>> = { "recibir-del-mes": "regalo", sumar: "mas", "en-prueba": "prueba", navegador: "afuera", reintentar: "red" };

/** Muestra el momento que toca según la regla, sin mover el foco ni anunciar nada (salvo al soltar el sello). */
function pintar(): void {
  const a = armado;
  if (!a) return;
  const l = leer();
  const juntas = unaPantalla();
  // Se soltó el sello (el sorteo que sigue, con los que quedan): se vuelve a la mesa.
  const soltado = estabaSellada && !l.sellada;
  if (soltado) en = "mesa";
  estabaSellada = l.sellada;
  const m = momentoDe({ ...l, unaPantalla: juntas, en });
  // Lo que se ve queda pedido: escribir el segundo nombre a mano no saca a nadie de la hoja. Sin dos nombres, la hoja.
  if (!l.sellada && !l.revelado) en = hayMesa(l) ? (en ?? m) : "lista";
  const antes = actual;
  actual = m;
  a.secciones.lista.hidden = !juntas && m !== "lista";
  a.secciones.mesa.hidden = m !== "mesa";
  a.hoja.dataset.momento = m;
  a.hoja.dataset.pantalla = juntas ? "una" : "dos";
  pintarElTitulo(l.nombres);
  pintarLaLista(l, m, juntas);
  pintarElModo();
  // El stand no tiene premios, y sus renglones moverían cuántos salen, que ahí se recuerda de una ronda a la otra.
  if (!enElStand()) {
    if (m === "mesa" && antes !== "mesa") a.premios.cargar(l.nombres);
    a.premios.pintar(l.nombres);
  }
  pintarLaPlegada(nombresDeLaLista());
  pintarElFreno(l);
  rescatarElFoco();
  a.vitrina.ubicar({ juntas, mesa: m === "mesa", vacia: (l.lineas ?? l.nombres) === 0 });
  // Con más renglones de premios la vitrina cede alto, así la tecla sigue a la vista (src/ficha.css).
  const renglones = a.premios.renglones();
  a.secciones.mesa.style.setProperty("--mesa-renglones", String(modoDelSorteo() === "sorteo" ? renglones.length - 1 : 0));
  const prize = document.getElementById("prize");
  // Las bases nombran los premios en el orden en que salen, como la espera y la pantalla grande: los renglones van como se sellan.
  const enOrden = renglones.map((r) => r.premio.trim()).filter(Boolean);
  if (seCuentaComoSalen(null)) enOrden.reverse();
  const premio = modoDelSorteo() === "sorteo" ? [...new Set(enOrden)].join(", ") : prize instanceof HTMLInputElement ? prize.value : "";
  a.fichas.pintar({ nombres: l.nombres, lineas: l.lineas ?? l.nombres, modo: modoDelSorteo(), premio, enCurso: l.sellada && !l.revelado });
  a.juegoYModo.pintar({ sellada: l.sellada || l.revelado });
  if (m !== "mesa") a.fichas.cerrar();
  pintarLaTecla();
  avisarLoQueEntro(l);
  if (m !== antes) document.dispatchEvent(new CustomEvent("tinkazo:momento", { detail: { momento: m } }));
  // El botón que soltó el sello quedó en el resultado, que se va: el foco y el anuncio van a la mesa, una vez.
  if (soltado) llegar(m);
}

/** Al llegar a un momento por pedido de la persona: el foco va a su título y el lector oye dónde está, una vez. */
function llegar(m: Momento, anuncio?: string): void {
  if (!armado) return;
  // En la pantalla del mundo el título de la mesa solo lo oye el lector (#773): el foco va al nombre del juego, que se ve. Nunca a Sortear.
  const juego = m === "mesa" ? document.querySelector<HTMLButtonElement>("body[data-mundo-vivo] .mu-ver:not(:disabled)") : null;
  (juego ?? armado.titulos[m]).focus({ preventScroll: true });
  const aviso = document.getElementById("sig-aviso");
  if (!aviso) return;
  aviso.textContent = anuncio ?? anuncioDe(m, { ...leer(), en: m }, t);
}

/** Con la lista sellada lo armado queda fijo: el atrás que pide la hoja no cambia nada, y se dice una vez por qué. */
function avisarQueYaEstaSellada(pedido: Momento): void {
  if (!armado || pedido === "mesa" || actual !== "mesa") return;
  const l = leer();
  if (!l.sellada && !l.revelado) return;
  const aviso = document.getElementById("sig-aviso");
  if (aviso) aviso.textContent = t("momYaSellada");
}

/**
 * Va a un momento (Seguir, Cambiar o el atrás del navegador). La regla decide si se puede: sin dos nombres no hay mesa. Con
 * `historia` en falso (el atrás) no se agrega otra entrada al historial. En una sola pantalla no hay a dónde ir: los dos están.
 */
export function irAlMomento(destino: Momento | "premios" | "listo", o: { historia?: boolean; anuncio?: string } = {}): void {
  if (!armado) return;
  const pedido: Momento = destino === "lista" ? "lista" : "mesa";
  const antes = actual;
  if (antes === "lista" && pedido !== "lista" && vecesAbierto()) document.getElementById("btn-varias-listo")?.click();
  en = pedido;
  pintar();
  const llego = actual;
  if (llego === null || llego === antes) return;
  if (o.historia !== false) {
    if (antes !== null && deLaHistoria(history.state, "momento") === null) {
      const previo = typeof history.state === "object" && history.state !== null ? history.state : {};
      history.replaceState({ ...previo, momento: antes, desde: null }, "");
    }
    const entrada: EntradaDeMomento = { momento: llego, desde: antes };
    history.pushState(entrada, "", HASH_DE[llego]);
  }
  llegar(llego, o.anuncio);
}

/** Volver a la hoja: si a la mesa se llegó con Seguir desde ella, se deshace la entrada del historial. */
function volverA(destino: Momento): void {
  const deshace = deLaHistoria(history.state, "momento") === actual && deLaHistoria(history.state, "desde") === destino;
  irAlMomento(destino, { historia: !deshace });
  if (deshace) history.back();
}

/** Vuelve a mirar qué momento toca (la lista cambió, se selló, se soltó el sello). */
export function refrescarMomentos(): void {
  pintar();
}

/** El momento a la vista, o `null` sin la herramienta por momentos. */
export const momentoActual = (): Momento | null => (armado ? actual : null);

/**
 * Llevar a la mesa, donde está la tecla de sellar (al volver de entrar con la cuenta, al abrir el ensayo). Sin dos nombres queda
 * en la hoja. Devuelve si la tecla de sellar quedó a la vista. Sin la herramienta por momentos, siempre. `confirmar` queda por
 * los que lo pedían antes: la mesa ya no pide confirmar los premios.
 */
export function llevarATodoListo(_o: { confirmar?: boolean } = {}): boolean {
  if (!armado) return true;
  irAlMomento("mesa");
  return actual === "mesa";
}

/**
 * El botón que hace avanzar el momento, para la barra de lo que sigue (`../siguiente.ts`) cuando no se ve: Seguir en la hoja del
 * celular. `null` si ahora no se puede seguir, y `undefined` cuando manda la tecla de siempre (la mesa, o sin la bandera).
 */
export function botonDelMomento(): HTMLButtonElement | null | undefined {
  const m = actual;
  if (!armado || m === null || m === "mesa") return undefined;
  if (vecesAbierto()) return null;
  const b = armado.seguir;
  return b.hidden || b.disabled ? null : b;
}

/**
 * Lo que falta para poder sellar en la mesa, o `null`. La barra de lo que sigue lo dice cuando la tecla no se ve (#646). `frena`: un
 * premio sin escribir o más ganadores que personas, con la tecla apagada. Sin `frena` la tecla queda encendida: los sorteos no
 * alcanzaron y ella ya dice con qué se sigue, o alcanzan para este premio y no para todos (`../cupo-patrocinio.ts`).
 */
export function loQueFaltaEnLaMesa(): { texto: string; frena: boolean } | null {
  if (!armado || actual !== "mesa") return null;
  const freno = armado.freno.textContent ?? "";
  if (freno) return { texto: freno, frena: true };
  const linea = loQueDiceLaLinea();
  if (linea) return { texto: linea, frena: false };
  const premios = document.getElementById("cupo-premios");
  return premios?.textContent && premios.style.display !== "none" ? { texto: premios.textContent, frena: false } : null;
}

/**
 * El modo para la barra de lo que sigue: cuando la tecla no se ve, su ficha tampoco, y nadie sella sin ver si es Prueba u Oficial.
 * Solo si el toque sella. `null` en lo demás.
 */
export const modoEnLaBarra = (): { texto: string; oficial: boolean } | null =>
  armado && actual === "mesa" && document.getElementById("btn-freeze")?.dataset.ico === "candado" ? modoALaVista() : null;

/** Se llama una vez, con la ficha ya armada. Sin la bandera no hace nada. `leer` es para las pruebas. Devuelve si quedó armada. */
export function montarMomentos(o: { leer?: () => LecturaDeMomentos } = {}): boolean {
  if (!conBandera()) return false;
  desmontarMomentos();
  leer = o.leer ?? leerDeLaPagina;
  en = momentoDelHash(location.hash) ?? undefined;
  estabaSellada = leer().sellada;
  personasAntes = 0;
  ponerCargaQueSuma(() => armado !== null);
  quitar.push(() => ponerCargaQueSuma(() => false));
  /** Arma o desarma según lo que hay en la página. Una pieza que se mueve pierde el foco: vuelve a ella si se sigue viendo. */
  const ubicar = (): void => {
    const foco = document.activeElement;
    const estaba = armado !== null;
    if (standSinMesa() || hayAlgoAparte()) desarmar();
    else if (armar()) pintar();
    if (estaba === (armado !== null) || !(foco instanceof HTMLElement) || foco === document.body) return;
    const reemplazo = foco.id === "btn-mas-formas" ? lugarDeMasFormas() : null;
    const seVe = typeof foco.checkVisibility !== "function" || foco.checkVisibility();
    if (foco.isConnected && foco.closest("[hidden]") === null && seVe) {
      if (document.activeElement !== foco) foco.focus({ preventScroll: true });
    } else if (reemplazo) reemplazo.focus({ preventScroll: true });
    else if (actual !== null) llegar(actual);
    else if (armado === null) enfocarElRegistro();
  };
  ubicar();
  quitar.push(montarCabecera());
  if (!conIdioma) {
    conIdioma = true;
    onLangChange(() => pintar());
  }
  const mo = new MutationObserver(ubicar);
  mo.observe(document.body, { attributes: true, attributeFilter: ["data-stand", "data-mundo"] });
  quitar.push(() => mo.disconnect());
  const sec = document.getElementById("sec-participants");
  if (sec) {
    const esAparte = (n: Node): boolean => n instanceof Element && (n.matches("#cpo-panel, #equipos-panel") || n.querySelector("#cpo-panel, #equipos-panel") !== null);
    const moAparte = new MutationObserver((registros) => {
      const toca = registros.some((r) => (r.type === "attributes" ? (r.target as Element).id === "equipos-panel" : [...r.addedNodes, ...r.removedNodes].some(esAparte)));
      if (toca) ubicar();
    });
    moAparte.observe(sec, { childList: true, subtree: true, attributes: true, attributeFilter: ["hidden"] });
    quitar.push(() => moAparte.disconnect());
    // Veces por persona se abre y se cierra con una clase en la ficha: la acción de la hoja la sigue.
    const moVeces = new MutationObserver(() => pintar());
    moVeces.observe(sec, { attributes: true, attributeFilter: ["class"] });
    quitar.push(() => moVeces.disconnect());
  }
  // Turnos y Amigo secreto ya son de la mesa: al elegirlos se vuelve a pintar (el título y el nombre del sorteo). Los renglones de
  // los premios se vuelven a leer de la página: al volver a Premios, el modo repone los lugares de antes sin avisar, y los
  // renglones tienen que decir lo mismo que se sella.
  const opcionDeModo = document.getElementById("turnos-opcion");
  if (opcionDeModo) {
    const alModo = (): void => {
      armado?.premios.cargar(leer().nombres);
      pintar();
    };
    opcionDeModo.addEventListener("tinkazo:modo", alModo);
    quitar.push(() => opcionDeModo.removeEventListener("tinkazo:modo", alModo));
  }
  // La compu y el celular: al cambiar de tamaño (o girar el celular), la hoja y la mesa se juntan o se separan.
  if (typeof matchMedia === "function") {
    const q = matchMedia(UNA_PANTALLA);
    if (typeof q.addEventListener === "function") {
      q.addEventListener("change", pintar);
      quitar.push(() => q.removeEventListener("change", pintar));
    }
  }
  const alPaso = (): void => queueMicrotask(pintar);
  document.addEventListener("tinkazo:paso", alPaso);
  quitar.push(() => document.removeEventListener("tinkazo:paso", alPaso));
  // La tecla pasó a guardar el sorteo de antes de quien ya salió, o volvió a la de siempre: se mira con la tecla ya escrita.
  document.addEventListener(CUENTA_TAPADA, alPaso);
  quitar.push(() => document.removeEventListener(CUENTA_TAPADA, alPaso));
  const nombres = document.getElementById("names");
  if (nombres) {
    // Los avisos de la lista se escriben en el mismo toque que los nombres: se mira después, con todo ya escrito.
    const moNombres = new MutationObserver(() => queueMicrotask(pintar));
    moNombres.observe(nombres, { childList: true });
    quitar.push(() => moNombres.disconnect());
  }
  // Los premios que escribe otra pantalla llegan a los renglones recién con este aviso (premios-filas.ts): se pinta después, o la
  // línea de las bases queda un premio atrás.
  const premio = document.getElementById("prize");
  premio?.addEventListener("tinkazo:premio", alPaso);
  quitar.push(() => premio?.removeEventListener("tinkazo:premio", alPaso));
  const alCambio = (e: Event): void => {
    const id = (e.target as Element | null)?.id;
    if (id === "nw" || id === "prize") pintar();
  };
  document.addEventListener("change", alCambio);
  quitar.push(() => document.removeEventListener("change", alCambio));
  document.addEventListener("input", alCambio);
  quitar.push(() => document.removeEventListener("input", alCambio));
  const alElegir = (e: Event): void => {
    const id = (e.target as Element | null)?.id;
    if (id !== "csv" && id !== "csv-luma") return;
    cerrarMenu();
    if (armado) cargaPendiente = { antes: leer().nombres, archivo: true };
  };
  document.addEventListener("change", alElegir);
  quitar.push(() => document.removeEventListener("change", alElegir));
  const alSellar = (): void => {
    cerrarMenu();
    armado?.lista.ventanaQr.menu.cerrar();
    armado?.fichas.cerrar();
  };
  document.addEventListener("tinkazo:sellado", alSellar);
  quitar.push(() => document.removeEventListener("tinkazo:sellado", alSellar));
  // Pegar (con Pegar lista o a mano en el cuadro): cuando lleguen los nombres se dice cuántos entraron. Escribir a mano no.
  const alPegar = (e: Event): void => {
    const objetivo = e.target as Element | null;
    if (!objetivo) return;
    const esPegar = e.type === "paste" ? objetivo.id === "ta" : objetivo.closest("#btn-pegar, #momento-agregar-pegar") !== null;
    if (armado && esPegar) cargaPendiente = { antes: leer().nombres, archivo: false };
  };
  const alEscribir = (e: Event): void => {
    if ((e.target as Element | null)?.id === "ta") cargaPendiente = null;
  };
  document.addEventListener("click", alPegar, true);
  document.addEventListener("paste", alPegar, true);
  document.addEventListener("keydown", alEscribir, true);
  quitar.push(() => {
    document.removeEventListener("click", alPegar, true);
    document.removeEventListener("paste", alPegar, true);
    document.removeEventListener("keydown", alEscribir, true);
    cargaPendiente = null;
  });
  // Si al tocar Sellar algún premio no entra, se va a la mesa con el foco en ese renglón.
  const alNoEntrar = (e: Event): void => {
    if (!armado) return;
    const lugar = Number((e as CustomEvent<{ lugar?: number }>).detail?.lugar) || 1;
    irAlMomento("mesa");
    const premios = armado.premios.renglones();
    let hasta = 0;
    const renglon = premios.findIndex((r) => (hasta += r.cuantos) >= lugar);
    document.getElementById(`momento-premio-${Math.max(0, renglon) + 1}`)?.focus({ preventScroll: true });
  };
  document.addEventListener("tinkazo:premios-no-entran", alNoEntrar);
  quitar.push(() => document.removeEventListener("tinkazo:premios-no-entran", alNoEntrar));
  // Issue 644: si al tocar Sellar la línea de quienes ya ganaron está en la lista, que no se ve en todo listo
  // (`../participants.ts`, `faltaDecirQuienesYaGanaron`), se va a la lista: se ve antes del sello, nunca después. El anuncio
  // de llegada suma la línea: el lector de pantalla oye por qué volvió y no solo dónde está.
  const alYaGanaron = (e: Event): void => {
    if (!armado) return;
    const antes = actual;
    irAlMomento("lista");
    const dice = (e as CustomEvent<{ texto?: string } | null>).detail?.texto ?? "";
    const aviso = document.getElementById("sig-aviso");
    // Solo si llegó recién (`llegar` acaba de escribir el anuncio): si no, se sumaría a un anuncio viejo.
    if (dice && aviso && antes !== "lista" && actual === "lista") aviso.textContent = `${aviso.textContent ?? ""} ${dice}`.trim();
  };
  document.addEventListener("tinkazo:ya-ganaron-escondida", alYaGanaron);
  quitar.push(() => document.removeEventListener("tinkazo:ya-ganaron-escondida", alYaGanaron));
  // El atrás (y el adelante) del navegador: el momento de esa entrada. La entrada de antes del primer Seguir lo guarda al
  // tocar Seguir (`irAlMomento`). Una entrada sin momento con la dirección de la herramienta es volver a ella desde otra
  // pestaña (el enlace Sortear de Mis sorteos): el momento queda donde estaba. El salto a la lista (`#ta`) lleva a la lista.
  // Otras direcciones (la portada, Mis sorteos) no son de esta ficha.
  const alVolver = (e: PopStateEvent): void => {
    const m = deLaHistoria(e.state, "momento") ?? momentoDelHash(location.hash) ?? (location.hash === "#ta" ? "lista" : null);
    if (m === null) return;
    irAlMomento(m, { historia: false });
    avisarQueYaEstaSellada(m);
  };
  addEventListener("popstate", alVolver);
  quitar.push(() => removeEventListener("popstate", alVolver));
  return armado !== null;
}

/** Deja la ficha como sin la bandera y suelta las escuchas. Lo usan las pruebas y un montaje nuevo. */
export function desmontarMomentos(): void {
  for (const f of quitar) f();
  quitar = [];
  desarmar();
  leer = leerDeLaPagina;
}
