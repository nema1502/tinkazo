import { onLangChange, t } from "../../i18n";
import { modesVisible } from "../../modos/bandera";
import { contar } from "../../participaciones";
import { canonicalList } from "../../protocol/canonical";
import { app } from "../../state";
import { claveDeLoQueFalta, textoDeLaTecla } from "../boton-de-sellar";
import { FICHA_MOMENTOS } from "./bandera";
import { publicarAltoDeLaAccion } from "./alto-de-la-accion";
import { montarCabecera } from "./cabecera";
import { cuidarLaVuelta, soltarLaVuelta } from "./foco-de-vuelta";
import { armarListaAlLado, type ListaAlLado } from "./lista-al-lado";
import { renglonDeMenu, type RenglonDeMenu } from "./menu-centrado";
import { armarElModo, type OpcionesDeModo } from "./modo";
import { armarLasFilas, type FilasDePremios } from "./premios-filas";
import { armarTodoListo, type TodoListo } from "./todo-listo";
import { anuncioDe, momentoDe, puedeSeguirDesde, TITULO_DE, type EstadoDeMomentos, type Momento } from "./regla";
import { ponerCargaQueSuma } from "./sumar-lista";

/**
 * El esqueleto de la herramienta por momentos (#626, tarea 3): con la bandera prendida (`bandera.ts`), la ficha se ve como
 * tres pantallas seguidas, la lista, los premios y todo listo, con una sola cosa para hacer en cada una.
 *
 * Se arma **moviendo los nodos que ya existen**, como `../plegable.ts`: cada pieza de la ficha pasa entera, con su id y sus
 * manejadores, a la sección de su momento, y en su lugar queda una marca (un comentario) para devolverla. Nada de lo que la
 * usa se entera, y los auditores la siguen encontrando por su id.
 *
 * Lo que todavía no es de un momento deja la ficha como la de siempre, como sin la bandera (#626, parte 5): el modo stand, el
 * panel de una campaña (`#cpo-panel`), el registro de equipos a la vista (`#equipos-panel`) y los modos Orden de turnos y Amigo
 * secreto. Esos caminos se rediseñan después, y mientras tanto andan como siempre.
 *
 * - Cada momento es una `<section>` con su `h2`, que recibe el foco al llegar con Seguir, Volver o el atrás del navegador.
 * - El cambio se anuncia una sola vez por `#sig-aviso` (la región `polite` de la barra de lo que sigue). La barra no cuenta
 *   otros pasos mientras haya momentos (`../siguiente.ts`): una sola cuenta, la de los momentos.
 * - Seguir deja una entrada en el historial (`#lista`, `#premios` y `#listo`) y Volver la deshace: el atrás del navegador vuelve.
 * - La regla de qué momento toca vive aparte, sin DOM (`regla.ts`). Acá solo se muestra lo que ella decide.
 * - En la lista (¿Quiénes participan?) hay una sola acción principal: Pegar lista sin nombres, Pasar a los premios con dos o
 *   más. Pegar, Un archivo y Luma van juntos en un solo menú centrado, que abre Desde Luma o un archivo con la lista vacía y
 *   Traer más nombres con nombres (`armarLaLista`), y lo que se trae así se suma a la lista, nunca la pisa (`sumar-lista.ts`).
 * - En los premios (¿Qué se sortea?) hay un renglón por premio, en orden, y cada renglón es un ganador. Escriben en el
 *   premio, los lugares y la cantidad de siempre (`premios-filas.ts`). Seguir dice cuántos premios son, y lo que frena se
 *   escribe debajo de él antes del toque.
 *
 * - Parte 6: todo lo que se elige es un menú centrado con renglones con palabras (`menu-centrado.ts`), al estilo de la ventana
 *   de importar. El modo se elige dentro de los premios (`modo.ts`), todo listo dice con palabras qué se va a sellar y junta el
 *   logo, las bases y pasar a Oficial en Opciones (`todo-listo.ts`), en la compu la lista queda al lado de los premios y de todo
 *   listo (`lista-al-lado.ts`) y la cabecera es una sola fila (`cabecera.ts`).
 *
 * Sin la bandera no se arma nada y la página queda exactamente como siempre. Nada de esto decide quién gana.
 */

const MOMENTOS: readonly Momento[] = ["lista", "premios", "listo"];

/** La parte de la dirección de cada momento, para el historial. */
export const HASH_DE: Readonly<Record<Momento, string>> = { lista: "#lista", premios: "#premios", listo: "#listo" };

/** El momento que nombra la dirección (`#premios`), o `null` si no es uno de ellos. */
export function momentoDelHash(hash: string): Momento | null {
  return MOMENTOS.find((m) => HASH_DE[m] === hash) ?? null;
}

/** Lo que guarda una entrada del historial: el momento y de cuál se llegó con Seguir. */
interface EntradaDeMomento {
  momento: Momento;
  desde: Momento | null;
}

/** El momento guardado en una entrada del historial, si lo hay. */
function momentoDeLaHistoria(estado: unknown): Momento | null {
  if (typeof estado !== "object" || estado === null || !("momento" in estado)) return null;
  const m = (estado as { momento: unknown }).momento;
  return MOMENTOS.find((x) => x === m) ?? null;
}

/** De qué momento se llegó a la entrada del historial de ahora, si se llegó con Seguir. */
function desdeDeLaHistoria(estado: unknown): Momento | null {
  if (typeof estado !== "object" || estado === null || !("desde" in estado)) return null;
  const m = (estado as { desde: unknown }).desde;
  return MOMENTOS.find((x) => x === m) ?? null;
}

/** Las piezas de la ficha que van a cada momento, en su orden. Se buscan dentro de la hoja (`.ficha-hoja`). */
const PIEZAS: Readonly<Record<Momento, readonly string[]>> = {
  lista: [".ficha-lista"],
  premios: ["#premio-campo", "#ganadores-control"],
  listo: ["#ya-entraste", "#mas-opciones", "#tecla"],
};

/**
 * Lo que el esqueleto necesita leer de la página. Lo demás de la regla (`listo` y `en`) lo lleva este módulo, y lo que frena en
 * los premios lo dicen los renglones. `nombres` son personas; `lineas`, los renglones de la lista (con Veces por persona, una
 * persona puede ocupar varios). Sin `lineas`, son los mismos.
 */
export type LecturaDeMomentos = Pick<EstadoDeMomentos, "nombres" | "premios" | "sellada" | "revelado"> & { lineas?: number };

/**
 * Lo que dice la página: las personas de la lista, contadas como cuenta la tecla de sellar, los renglones que dibuja
 * `renderNames`, cuántos premios hay (los renglones de los premios, sin recortar a la lista: si son más que las personas, la
 * regla lo tiene que ver) y si la lista está sellada o el resultado ya salió.
 */
function leerDeLaPagina(): LecturaDeMomentos {
  const lineas = document.getElementById("names")?.childElementCount ?? 0;
  const ta = document.getElementById("ta");
  const nombres = lineas > 0 && ta instanceof HTMLTextAreaElement ? contar(canonicalList(ta.value), modesVisible()).personas : lineas;
  const pedido = Number((document.getElementById("nw") as HTMLInputElement | null)?.value) || 1;
  const premios = armado ? armado.premios.cuantas() : pedido;
  return { nombres, lineas, premios, sellada: app.frozen !== null, revelado: app.drawn !== null };
}

/** Los renglones de la lista, como se ven en el cuadro: para la copia que queda al lado en la compu. */
function nombresDeLaLista(): string[] {
  const ta = document.getElementById("ta");
  if (!(ta instanceof HTMLTextAreaElement)) return [];
  return ta.value
    .split(/\r?\n/)
    .map((r) => r.trim())
    .filter((r) => r !== "");
}

interface Armado {
  hoja: HTMLElement;
  secciones: Record<Momento, HTMLElement>;
  titulos: Record<Momento, HTMLElement>;
  seguir: Record<"lista" | "premios", HTMLButtonElement>;
  /** La razón por la que Seguir de los premios no deja pasar, escrita debajo de él. */
  frenoPremios: HTMLElement;
  volver: HTMLButtonElement[];
  /** Cada pieza movida y la marca que quedó en su lugar de siempre. */
  lugares: Array<[Comment, HTMLElement]>;
  /** Lo de la lista: Pegar lista de siempre, Subir archivo y Agregar más (nuevos) y el menú de Agregar más. */
  lista: PiezasDeLaLista;
  /** Los renglones de los premios. */
  premios: FilasDePremios;
  /** Cómo se sortea, dentro de los premios. */
  modo: OpcionesDeModo;
  /** El resumen y Opciones de todo listo. */
  todoListo: TodoListo;
  /** La copia de la lista que queda al lado en la compu. */
  alLado: ListaAlLado;
  /** Lo que se cambió en piezas que ya existían (un texto, un `hidden`) y los botones nuevos fuera de las secciones. */
  deshacer: Array<() => void>;
}

interface PiezasDeLaLista {
  pegar: HTMLButtonElement;
  /** Con la lista vacía: Desde Luma o un archivo. */
  subir: HTMLButtonElement;
  /** Con nombres: Traer más nombres. */
  agregar: HTMLButtonElement;
  menu: HTMLDialogElement;
  menuTitulo: HTMLElement;
  menuPegar: RenglonDeMenu;
  /** El botón que abrió el menú: su título es el del menú y ahí vuelve el foco. */
  desde: HTMLButtonElement | null;
}

/** Lo que se pidió traer (pegar o un archivo) y cuántas personas había: al llegar los nombres, se dice cuántos entraron. */
let cargaPendiente: { antes: number; archivo: boolean } | null = null;

let leer: () => LecturaDeMomentos = leerDeLaPagina;
let armado: Armado | null = null;
/** El momento al que se fue con Seguir, Volver o el atrás. */
let en: Momento = "lista";
/**
 * Quien organiza ya confirmó los premios (tocó Seguir en ese momento): lo que se confirmó, en corto (`firmaDeLoArmado`), o
 * `null`. Vale solo mientras la lista y los premios sigan siendo esos (`estaListo`). Vive en la pestaña: vuelve de entrar con
 * Google o al recargar.
 */
let listoCon: string | null = null;
/** El momento a la vista. */
let actual: Momento | null = null;
let estabaSellada = false;
/** Lo que hay que deshacer al desmontar: escuchas y observadores. */
let quitar: Array<() => void> = [];
/** Ya se escucha el cambio de idioma (no se puede dejar de escuchar: se anota una sola vez). */
let conIdioma = false;

/** Dónde queda en la pestaña que los premios ya se confirmaron, para no volver a pedirlo al volver de entrar o al recargar. */
const LISTO_EN_LA_PESTANA = "tinkazo.momentos.listo";

/**
 * La lista y los premios de ahora, en corto: un resumen de los renglones de la lista y de los premios, en orden. Si cambia algo
 * (un nombre más, un premio distinto, los que ya ganaron fuera de la lista) cambia el resumen. No guarda los nombres.
 */
function firmaDeLoArmado(): string {
  const texto = `${nombresDeLaLista().join("\n")}\u0000${(armado?.premios.textos() ?? []).join("\n")}`;
  let h = 0x811c9dc5;
  for (let i = 0; i < texto.length; i++) {
    h ^= texto.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return `${texto.length.toString(36)}.${h.toString(36)}`;
}

function ponerListo(si: boolean): void {
  listoCon = si ? firmaDeLoArmado() : null;
  try {
    if (listoCon !== null) sessionStorage.setItem(LISTO_EN_LA_PESTANA, listoCon);
    else sessionStorage.removeItem(LISTO_EN_LA_PESTANA);
  } catch {
    /* sin almacenamiento, vale lo de esta página */
  }
}

function listoGuardado(): string | null {
  try {
    return sessionStorage.getItem(LISTO_EN_LA_PESTANA);
  } catch {
    return null;
  }
}

/** Los premios están confirmados para la lista y los premios de ahora: si cambiaron desde Seguir, se vuelven a pedir. */
const estaListo = (): boolean => listoCon !== null && listoCon === firmaDeLoArmado();

const conBandera = (): boolean => document.body.dataset.ficha === FICHA_MOMENTOS;
const enElStand = (): boolean => document.body.dataset.stand === "1";
const enElEnsayo = (): boolean => document.body.dataset.ensayo === "1";

/**
 * Lo que todavía no es de un momento está en la página: el panel de una campaña, el registro de equipos a la vista o un modo
 * que no es el de premios (Orden de turnos, Amigo secreto). Ahí la ficha es la de siempre.
 */
function hayAlgoAparte(): boolean {
  if (document.getElementById("cpo-panel")) return true;
  if (document.getElementById("equipos-panel")?.hidden === false) return true;
  return (document.getElementById("modo-botones")?.dataset.modo ?? "sorteo") !== "sorteo";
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

function boton(clase: string, id: string, clave: string): HTMLButtonElement {
  const b = document.createElement("button");
  b.type = "button";
  b.className = clase;
  b.id = id;
  b.dataset.i = clave;
  b.textContent = t(clave);
  return b;
}

/** Arma las tres secciones y les pasa las piezas. Devuelve si quedó armado: sin alguna pieza no se toca nada. */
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
  const secciones = {} as Record<Momento, HTMLElement>;
  const titulos = {} as Record<Momento, HTMLElement>;
  const lugares: Array<[Comment, HTMLElement]> = [];
  const volver: HTMLButtonElement[] = [];
  const seguirLista = boton("primary", "momento-lista-seguir", "momPasarPremios");
  const seguirPremios = boton("primary", "momento-premios-seguir", "momSeguir");
  // Lo que frena en los premios, debajo de Seguir y antes del toque. El botón apagado lo nombra. La región está siempre, vacía
  // cuando nada frena (sin alto, src/ficha.css): una región viva que aparece ya con texto muchos lectores no la anuncian.
  const frenoPremios = document.createElement("p");
  frenoPremios.className = "note momento-freno";
  frenoPremios.id = "momento-premios-freno";
  frenoPremios.setAttribute("role", "status");
  seguirPremios.setAttribute("aria-describedby", frenoPremios.id);
  for (const m of MOMENTOS) {
    const sec = document.createElement("section");
    sec.className = "momento";
    sec.id = `momento-${m}`;
    sec.dataset.momento = m;
    sec.setAttribute("aria-labelledby", `momento-${m}-t`);
    if (m !== "lista") {
      // Volver dice adónde lleva, a la vista y para el lector: el nombre es el texto. Liviano, en su propia fila arriba del
      // título, con el chevrón de atrás (no el ícono de Deshacer).
      const v = boton("enlace momento-volver", `momento-${m}-volver`, m === "premios" ? "momVolverLista" : "momVolverPremios");
      v.dataset.ico = "atras";
      v.addEventListener("click", () => volverA(m === "premios" ? "lista" : "premios"));
      volver.push(v);
      sec.append(v);
    }
    const h2 = document.createElement("h2");
    h2.className = "momento-titulo";
    h2.id = `momento-${m}-t`;
    h2.tabIndex = -1;
    h2.dataset.i = TITULO_DE[m];
    h2.textContent = t(TITULO_DE[m]);
    sec.append(h2);
    for (const pieza of piezas[m]) {
      const lugar = document.createComment(`momento ${m}`);
      pieza.before(lugar);
      lugares.push([lugar, pieza]);
      sec.append(pieza);
    }
    if (m !== "listo") {
      const accion = document.createElement("div");
      accion.className = "momento-accion";
      if (m === "lista") accion.append(seguirLista);
      else accion.append(seguirPremios, frenoPremios);
      sec.append(accion);
    }
    secciones[m] = sec;
    titulos[m] = h2;
  }
  seguirLista.addEventListener("click", () => irAlMomento("premios"));
  seguirPremios.addEventListener("click", () => {
    ponerListo(true);
    irAlMomento("listo");
  });
  hoja.prepend(secciones.lista, secciones.premios, secciones.listo);
  const deshacer: Array<() => void> = [];
  const lista = armarLaLista(hoja, secciones.lista, pegar, lugares, deshacer);
  // El campo del premio de siempre (`#premio-campo`): ya se comprobó arriba que está.
  const premios = armarLasFilas(piezas.premios[0] as HTMLElement, deshacer);
  // Cómo se sortea va arriba de los renglones de los premios.
  const modo = armarElModo(document.getElementById("momento-premios-filas") ?? (piezas.premios[0] as HTMLElement), deshacer);
  // El resumen y Opciones, en lugar del cuadro de Opciones de siempre (`#mas-opciones`).
  const todoListo = armarTodoListo(secciones.listo, titulos.listo, piezas.listo[1] as HTMLElement, deshacer);
  const alLado = armarListaAlLado(hoja, () => volverA("lista"), deshacer);
  // La barra pegada de Seguir publica su alto: con el motivo que frena crece, y lo que recibe el foco no queda debajo de ella.
  deshacer.push(publicarAltoDeLaAccion([...hoja.querySelectorAll<HTMLElement>(".momento-accion")]));
  armado = { hoja, secciones, titulos, seguir: { lista: seguirLista, premios: seguirPremios }, frenoPremios, volver, lugares, lista, premios, modo, todoListo, alLado, deshacer };
  return true;
}

/**
 * La lista, ¿Quiénes participan? (#626, tarea 4). Sobre las piezas que ya movió `armar`:
 *
 * - Desde Luma o un archivo, al lado de Pegar lista, mientras no hay dos nombres: abre el menú con Un archivo y Luma, así
 *   Luma y sus pasos están a la vista justo cuando hacen falta, con la lista vacía (#626, parte 6).
 * - Con nombres, Traer más nombres, que abre el mismo menú centrado (una hoja en el celular, un panel en la compu) con Pegar,
 *   Un archivo y Luma, cada uno con su línea. El título del menú es el del botón que lo abrió. Pegar y Un archivo tocan los
 *   de siempre y Luma es el de siempre: no hay otro manejador que haga lo mismo. Lo que traen se suma a los nombres que ya hay
 *   (`sumar-lista.ts`). Así el único botón que empieza con Agregar es Agregar un nombre.
 * - Veces por persona (`#btn-varias`), que sale de Opciones y queda junto a Traer más nombres, con la misma forma que él.
 * - Otro nombre (`#btn-otro-nombre`) deja de flotar sobre el cuadro: es un renglón con texto al final de la lista.
 * - Más formas no está: todo lo que tenía quedó en el menú. Rondas de stand y Jugar en celulares no traen nombres, pero son
 *   otra forma de sortear: van al final del mismo menú, con su línea, también con la lista vacía, y tocan los de siempre
 *   (#626, parte 7: nada de lo que había se pierde). También están en Opciones de todo listo (`todo-listo.ts`).
 *
 * Todo lo que se cambia en una pieza que ya existía queda anotado en `deshacer`, para que la ficha vuelva a ser la de siempre.
 */
function armarLaLista(
  hoja: HTMLElement,
  seccion: HTMLElement,
  pegar: HTMLButtonElement,
  lugares: Array<[Comment, HTMLElement]>,
  deshacer: Array<() => void>,
): PiezasDeLaLista {
  const mover = (pieza: HTMLElement, poner: (p: HTMLElement) => void): void => {
    const lugar = document.createComment("momento lista");
    pieza.before(lugar);
    lugares.push([lugar, pieza]);
    poner(pieza);
  };
  const subir = boton("ghost", "momento-subir", "momDesdeLuma");
  subir.dataset.ico = "archivo";
  // Su propio ícono, la lista: el más es el de Agregar un nombre, que hace otra cosa.
  const agregar = boton("ghost", "momento-agregar", "momTraerMas");
  agregar.dataset.ico = "lista";
  for (const b of [subir, agregar]) {
    b.setAttribute("aria-haspopup", "dialog");
    b.setAttribute("aria-expanded", "false");
    b.setAttribute("aria-controls", "momento-agregar-menu");
  }
  pegar.after(subir, agregar);
  const pegarOculto = pegar.hidden;
  deshacer.push(() => {
    subir.remove();
    agregar.remove();
    pegar.hidden = pegarOculto;
  });

  // Veces por persona, junto a Agregar más. El texto lo escribe `participants.ts` (`pintarVarias`) según dónde vive el botón.
  const varias = hoja.querySelector<HTMLButtonElement>("#btn-varias");
  if (varias) {
    mover(varias, (p) => agregar.after(p));
    if (varias.textContent === t("partAbrir")) varias.textContent = t("momVeces");
    // La forma de Traer más nombres, en la misma fila (el cuadro de Opciones es una columna de 84 px), y un ícono que no es una
    // persona con un más: no suma a nadie, cuenta las veces.
    const antes = { cuadro: varias.classList.contains("cuadro-op"), ico: varias.dataset.ico };
    varias.classList.replace("cuadro-op", "ghost");
    varias.dataset.ico = "contador";
    deshacer.push(() => {
      if (varias.textContent === t("momVeces")) varias.textContent = t("partAbrir");
      if (antes.cuadro) varias.classList.replace("ghost", "cuadro-op");
      if (antes.ico) varias.dataset.ico = antes.ico;
      else delete varias.dataset.ico;
    });
  }

  // Otro nombre: un renglón con texto debajo del cuadro, fuera de él, así no tapa ningún nombre. El nombre que oye el lector de
  // pantalla es el mismo que se lee.
  const otro = hoja.querySelector<HTMLButtonElement>("#btn-otro-nombre");
  const cuadro = otro?.closest<HTMLElement>(".cuadro");
  if (otro && cuadro) {
    mover(otro, (p) => cuadro.after(p));
    const antes = { aria: otro.dataset.iAria, titulo: otro.dataset.iTitle };
    otro.dataset.i = "momAgregarNombre";
    otro.textContent = t("momAgregarNombre");
    if (antes.aria) {
      otro.dataset.iAria = "momAgregarNombre";
      otro.setAttribute("aria-label", t("momAgregarNombre"));
    }
    if (antes.titulo) {
      otro.dataset.iTitle = "momAgregarNombre";
      otro.title = t("momAgregarNombre");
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

  // El ejemplo dice qué es: Probar con un ejemplo.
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

  // Más formas y el nombre La lista (el título del momento ya lo dice) no están.
  for (const el of [hoja.querySelector<HTMLElement>("#btn-mas-formas"), hoja.querySelector<HTMLElement>("#lista-cab h3")]) {
    if (!el || el.hidden) continue;
    el.hidden = true;
    deshacer.push(() => {
      el.hidden = false;
    });
  }

  // El menú para traer nombres: un título (el del botón que lo abrió), Cerrar con su palabra y las formas, cada una un renglón
  // con su título, una línea que dice qué trae y, en Luma, cuántos pasos son (`menu-centrado.ts`).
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
  const cerrar = boton("ghost", "momento-agregar-cerrar", "salaCerrar");
  cerrar.dataset.ico = "cerrar";
  cab.append(titulo, cerrar);
  const ops = document.createElement("div");
  ops.className = "momento-menu-ops";
  // Pegar va solo con nombres: con la lista vacía, Pegar lista ya es la tecla.
  const menuPegar = renglonDeMenu("momento-agregar-pegar", "momOpPegar", "momOpPegarL");
  const menuSubir = renglonDeMenu("momento-agregar-subir", "momOpArchivo", "momOpArchivoL");
  ops.append(menuPegar.boton, menuSubir.boton);
  menu.append(cab, ops);
  seccion.append(menu);
  // Luma es el de siempre, con sus pasos (`luma-ayuda.ts`): ahora vive en el menú, vestido como los otros renglones.
  const lumaQ = hoja.querySelector<HTMLElement>("#luma-q");
  const lumaPasos = hoja.querySelector<HTMLElement>("#luma-ayuda");
  if (lumaQ) {
    mover(lumaQ, (p) => ops.append(p));
    vestirLuma(lumaQ, deshacer);
  }
  if (lumaPasos) mover(lumaPasos, (p) => menu.append(p));
  // Rondas de stand y Jugar en celulares, después de Luma: tocan los de siempre, que siguen en su lugar (escondido). Al final,
  // la vuelta al registro de equipos, solo con un registro abierto en esta pestaña: quien lo cerró con su cruz vuelve desde acá,
  // sin tener que llegar a todo listo.
  const otrasFormas = [
    { r: renglonDeMenu("momento-agregar-stand", "standLink", "momStandL"), de: "btn-stand" },
    { r: renglonDeMenu("momento-agregar-celulares", "jiLink", "momCelularesL"), de: "btn-interactivos" },
    { r: renglonDeMenu("momento-agregar-equipos", "equiposCorto", "momEquiposL"), de: "btn-volver-equipos" },
  ];
  for (const o of otrasFormas) {
    ops.append(o.r.boton);
    o.r.boton.addEventListener("click", () => {
      // El botón de siempre está escondido: lo que abra devuelve el foco a algo que no se ve. Vuelve al que abrió el menú.
      const volver = armado?.lista.desde ?? null;
      cerrarMenu();
      if (volver) cuidarLaVuelta(volver, hoja);
      document.getElementById(o.de)?.click();
    });
  }

  const elegirArchivo = (): void => {
    const archivo = document.getElementById("csv");
    if (archivo instanceof HTMLInputElement && !archivo.disabled) archivo.click();
  };
  subir.addEventListener("click", () => abrirMenu(subir));
  agregar.addEventListener("click", () => abrirMenu(agregar));
  cerrar.addEventListener("click", cerrarMenu);
  // Pegar y Un archivo del menú son los de siempre: el menú se cierra y se toca el de siempre, en el mismo gesto.
  menuPegar.boton.addEventListener("click", () => {
    cerrarMenu();
    pegar.click();
  });
  menuSubir.boton.addEventListener("click", () => {
    cerrarMenu();
    elegirArchivo();
  });
  // Un toque en el fondo o Escape cierran, como cualquier menú. El fondo es lo que queda fuera del panel: un toque en su borde o
  // entre el título y las formas cae en el propio `<dialog>`, y eso no es el fondo.
  menu.addEventListener("click", (e) => {
    if (e.target !== menu) return;
    const r = menu.getBoundingClientRect();
    const dentro = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
    if (!dentro) cerrarMenu();
  });
  menu.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    e.preventDefault();
    cerrarMenu();
  });
  menu.addEventListener("close", despuesDeCerrar);
  return { pegar, subir, agregar, menu, menuTitulo: titulo, menuPegar, desde: null };
}

/**
 * Luma, el botón de siempre (`#luma-q`), con la forma de un renglón del menú: Luma, Los inscritos de tu evento y, a la derecha,
 * 2 pasos. Sigue con su id, su manejador y lo que dice abierto o cerrado. Al desarmar vuelve a ser el cuadro de siempre.
 */
function vestirLuma(lumaQ: HTMLElement, deshacer: Array<() => void>): void {
  const antes = { clase: lumaQ.className, clave: lumaQ.dataset.i };
  const r = renglonDeMenu("momento-luma-vestido", "srcLuma", "momOpLumaL");
  r.dato.dataset.i = "momOpLumaD";
  r.dato.textContent = t("momOpLumaD");
  // Su clave queda vacía (el cambio de idioma no le pisa los renglones): la traen el título, la línea y el dato. Los atributos
  // no se sacan, solo cambian de valor, así el botón vuelve a ser exactamente el de siempre.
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
 * Abre el menú para traer nombres desde `desde` (Desde Luma o un archivo, o Traer más nombres): el título es el de ese botón,
 * Pegar está solo con nombres, y el foco va a la primera forma.
 */
function abrirMenu(desde: HTMLButtonElement): void {
  const a = armado;
  if (!a || menuAbierto()) return;
  const { menu, menuTitulo, menuPegar } = a.lista;
  const clave = desde.dataset.i ?? "momTraerMas";
  menuTitulo.dataset.i = clave;
  menuTitulo.textContent = t(clave);
  menuPegar.boton.hidden = desde === a.lista.subir;
  // El stand, los celulares y los equipos están si sus botones de siempre están (alguna versión de la página puede no tenerlos,
  // y la vuelta a los equipos nace escondida).
  const renglones = [
    ["momento-agregar-stand", "btn-stand"],
    ["momento-agregar-celulares", "btn-interactivos"],
    ["momento-agregar-equipos", "btn-volver-equipos"],
  ] as const;
  for (const [renglon, de] of renglones) {
    const r = document.getElementById(renglon);
    const original = document.getElementById(de);
    // El ensayo no graba nada: no abre una sala ni el modo stand (src/styles.css los esconde en el ensayo).
    if (r) r.hidden = !original || original.hidden || original.style.display === "none" || enElEnsayo();
  }
  a.lista.desde = desde;
  if (typeof menu.showModal === "function") menu.showModal();
  else menu.setAttribute("open", "");
  desde.setAttribute("aria-expanded", "true");
  const primera = [...menu.querySelectorAll<HTMLButtonElement>(".momento-menu-ops > button")].find((b) => !b.hidden);
  primera?.focus();
}

/**
 * Lo que ocupa el lugar de Más formas en la lista por momentos: Traer más nombres o Desde Luma o un archivo, el que se vea. Al
 * cerrar el registro de equipos el foco iba a Más formas (`../equipos-sala.ts`), que con los momentos no está.
 */
function lugarDeMasFormas(): HTMLButtonElement | null {
  const a = armado;
  if (!a) return null;
  return [a.lista.agregar, a.lista.subir].find((b) => b.closest("[hidden]") === null) ?? null;
}

/** Cierra el menú de Agregar más, si está abierto. */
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

/**
 * Lo que queda al cerrar el menú, por donde sea (Cerrar, Escape, el fondo o una forma elegida): los pasos de Luma no quedan
 * abiertos detrás (la barra de lo que sigue los tomaría por la acción del paso) y el foco vuelve a Agregar más si estaba adentro.
 */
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

/**
 * La acción principal de la lista y sus secundarias. Sin nombres, Pegar lista es la principal (`participants.ts` le da el color)
 * y Seguir no está. Con un renglón, o con varios renglones de una sola persona, Seguir apagado dice lo que falta. Con dos
 * personas o más, Seguir es la principal y lo que trae nombres pasa al menú de Agregar más. La barra de lo que sigue ofrece
 * Pegar lista mientras no hay dos renglones: por eso se ve hasta ahí.
 */
function pintarLaLista(l: LecturaDeMomentos, m: Momento): void {
  if (!armado) return;
  const { pegar, subir, agregar, desde } = armado.lista;
  const lineas = l.lineas ?? l.nombres;
  const armada = lineas >= 2;
  pegar.hidden = armada;
  subir.hidden = armada;
  agregar.hidden = !armada;
  const seguir = armado.seguir.lista;
  const accion = seguir.parentElement;
  if (accion) accion.hidden = lineas <= 0;
  const clave = l.nombres >= 2 ? "momPasarPremios" : claveDeLoQueFalta(lineas);
  if (seguir.dataset.i !== clave) {
    seguir.dataset.i = clave;
    seguir.textContent = t(clave);
  }
  // El menú se cierra si se sale de la lista o si el botón que lo abrió ya no está (llegó la lista, o se vació).
  if (m !== "lista" || (desde !== null && desde.hidden)) cerrarMenu();
}

/**
 * Con dos renglones, Pegar lista y Desde Luma o un archivo se esconden. Si uno de ellos tenía el foco (el pegado del celular lo
 * deja ahí a propósito, para no abrir el teclado, y la ventana de importar lo devuelve ahí al cerrarse), el foco pasa a la
 * acción que sigue sin mover la pantalla ni abrir el teclado: Pasar a los premios o, si todavía no se puede, Traer más nombres.
 */
function rescatarElFoco(): void {
  const a = armado;
  if (!a) return;
  const { pegar, subir, agregar } = a.lista;
  const foco = document.activeElement;
  if (foco !== pegar && foco !== subir) return;
  if (!(foco as HTMLElement).hidden) return;
  const seguir = a.seguir.lista;
  const destino = !seguir.disabled && seguir.closest("[hidden]") === null ? seguir : agregar;
  if (destino.closest("[hidden]") === null) destino.focus({ preventScroll: true });
}

/**
 * Después de pegar o de traer un archivo, se dice una sola vez cuántos nombres entraron (Entraron 10 nombres), por la región de
 * lo que sigue. Un archivo que se suma a una lista que ya tenía nombres ya lo dice su propio aviso (Se sumaron 2 nombres): ahí
 * no se dicen los dos.
 */
function avisarLoQueEntro(l: LecturaDeMomentos): void {
  const p = cargaPendiente;
  if (!p || l.nombres === p.antes) return;
  cargaPendiente = null;
  const entraron = l.nombres - p.antes;
  if (entraron <= 0 || (p.archivo && p.antes > 0)) return;
  const aviso = document.getElementById("sig-aviso");
  if (aviso) aviso.textContent = entraron === 1 ? t("momEntroUno") : t("momEntraron").replace("{n}", String(entraron));
}

/**
 * Lo que dice Seguir en los premios: cuántos son (Seguir con 3 premios). Lo que frena (`freno`) va escrito debajo, a la vista y
 * antes del toque, nunca en un `title`. Lleva un número: no usa `data-i`, y se vuelve a escribir al cambiar de idioma.
 */
function pintarSeguirPremios(freno: string | null): void {
  if (!armado) return;
  const s = armado.seguir.premios;
  const n = armado.premios.cuantas();
  // Con todos los renglones vacíos vale igual (se sella sin nombre de premio), y la tecla lo dice.
  const sinNombre = armado.premios.textos().every((p) => p.trim() === "");
  const texto = sinNombre
    ? n === 1
      ? t("momSeguirSinNombre")
      : t("momSeguirSinNombres").replace("{n}", String(n))
    : n === 1
      ? t("momSeguirPremio")
      : t("momSeguirPremios").replace("{n}", String(n));
  delete s.dataset.i;
  if (s.textContent !== texto) s.textContent = texto;
  const nota = armado.frenoPremios;
  const razon = freno ?? "";
  if (nota.textContent !== razon) nota.textContent = razon;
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
  for (const [lugar, pieza] of armado.lugares) lugar.replaceWith(pieza);
  for (const f of armado.deshacer) f();
  for (const m of MOMENTOS) armado.secciones[m].remove();
  delete armado.hoja.dataset.momento;
  armado = null;
  actual = null;
  // Sin todo listo, la tecla vuelve a decir lo de siempre.
  pintarLaTecla();
  document.dispatchEvent(new CustomEvent("tinkazo:momento", { detail: { momento: null } }));
}

/**
 * La tecla de sellar dice lo que se sella (`../boton-de-sellar.ts`): con los momentos, los nombres y los premios, que cambian
 * en los premios sin que nadie le avise. Se vuelve a escribir solo si dice lo de sellar (no un error ni lo que falta).
 */
function pintarLaTecla(): void {
  const tecla = document.getElementById("btn-freeze");
  const clave = tecla?.dataset.i;
  if (!tecla || (clave !== "freeze" && clave !== "sigEntrarSellar")) return;
  const texto = textoDeLaTecla(clave);
  if (tecla.textContent !== texto) tecla.textContent = texto;
}

/** Muestra el momento que toca según la regla, sin mover el foco ni anunciar nada (salvo al soltar el sello). */
function pintar(): void {
  const a = armado;
  if (!a) return;
  let l = leer();
  // Se soltó el sello (el sorteo que sigue, con los que quedan): se vuelve a decidir qué se sortea.
  const soltado = estabaSellada && !l.sellada;
  if (soltado) {
    en = "premios";
    ponerListo(false);
  }
  estabaSellada = l.sellada;
  const estado = (): EstadoDeMomentos => ({ ...l, premiosFrenan: a.premios.freno(l.nombres) !== null, listo: estaListo(), en });
  const m = momentoDe(estado());
  // Si la regla no deja estar donde se pidió (la lista quedó con menos de dos), ahí se queda hasta que se vuelva a pedir.
  if (!l.sellada && !l.revelado) en = m;
  const antes = actual;
  actual = m;
  for (const k of MOMENTOS) a.secciones[k].hidden = k !== m;
  a.hoja.dataset.momento = m;
  pintarLaLista(l, m);
  avisarLoQueEntro(l);
  a.modo.pintar();
  // Al llegar a los premios, los renglones leen lo que ya está escrito (el borrador, la demo, el sorteo que sigue).
  if (m === "premios" && antes !== "premios") {
    a.premios.cargar(l.nombres);
    if (leer === leerDeLaPagina) l = leer();
  }
  a.premios.pintar(l.nombres);
  const e = estado();
  a.seguir.lista.disabled = !puedeSeguirDesde("lista", e);
  a.seguir.premios.disabled = !puedeSeguirDesde("premios", e);
  pintarSeguirPremios(a.premios.freno(l.nombres));
  rescatarElFoco();
  // Todo listo dice con palabras qué se va a sellar, y la tecla lo dice en corto. En la compu la lista queda al lado.
  a.todoListo.pintar({ nombres: l.nombres, premios: a.premios.textos(), enCurso: l.sellada && !l.revelado });
  if (m !== "listo") a.todoListo.cerrar();
  a.alLado.pintar(m === "lista" ? [] : nombresDeLaLista(), m !== "lista" && !l.sellada && !l.revelado);
  pintarLaTecla();
  // Con la lista sellada lo armado queda fijo: no hay a dónde volver.
  for (const v of a.volver) v.hidden = l.sellada || l.revelado;
  if (m !== antes) document.dispatchEvent(new CustomEvent("tinkazo:momento", { detail: { momento: m } }));
  // El botón que soltó el sello quedó en el resultado, que se va: el foco y el anuncio van al momento al que se volvió.
  if (soltado && m !== antes) llegar(m);
}

/**
 * Al llegar a un momento por pedido de la persona: el foco va a su título y el lector oye dónde está. Se llama una sola vez
 * por cambio (`irAlMomento` no llama si el momento no cambió), así que el anuncio no se repite.
 */
function llegar(m: Momento): void {
  if (!armado) return;
  armado.titulos[m].focus();
  const aviso = document.getElementById("sig-aviso");
  if (!aviso) return;
  const l = leer();
  // Seguir apagado no se alcanza con Tab: si algo frena en los premios, el anuncio de llegada ya lo dice.
  const freno = m === "premios" ? armado.premios.freno(l.nombres) : null;
  const dice = anuncioDe(m, { ...l, listo: estaListo(), en: m }, t);
  aviso.textContent = freno ? `${dice} ${freno}.` : dice;
}

/**
 * Con la lista sellada, o con el resultado a la vista, lo armado queda fijo: el atrás del navegador que pide la lista o los
 * premios no cambia nada. Para que no quede mudo, se dice una vez por qué, por la región de lo que sigue (no se ve, la oye el
 * lector de pantalla). No aparece nada nuevo en la pantalla del sorteo.
 */
function avisarQueYaEstaSellada(pedido: Momento): void {
  if (!armado || pedido === "listo" || actual !== "listo") return;
  const l = leer();
  if (!l.sellada && !l.revelado) return;
  const aviso = document.getElementById("sig-aviso");
  if (aviso) aviso.textContent = t("momYaSellada");
}

/**
 * Va a un momento (Seguir, Volver o el atrás del navegador). La regla decide si se puede: sin dos nombres no se sale de la
 * lista. Con `historia` en falso (el atrás, o Volver que ya deshizo su entrada) no se agrega otra entrada al historial.
 */
export function irAlMomento(destino: Momento, o: { historia?: boolean } = {}): void {
  if (!armado) return;
  const antes = actual;
  // Salir de la lista con Veces por persona abierto lo cierra, como su Listo: el panel no queda abierto detrás de otro momento.
  if (antes === "lista" && destino !== "lista" && vecesAbierto()) document.getElementById("btn-varias-listo")?.click();
  en = destino;
  pintar();
  const llego = actual;
  if (llego === null || llego === antes) return;
  if (o.historia !== false) {
    // La entrada de donde se sale lleva su momento (la de antes del primer Seguir no lo tenía): así el atrás vuelve a él, y una
    // entrada sin momento (el enlace Sortear desde Mis sorteos) no se confunde con ella.
    if (antes !== null && momentoDeLaHistoria(history.state) === null) {
      const previo = typeof history.state === "object" && history.state !== null ? history.state : {};
      history.replaceState({ ...previo, momento: antes, desde: null }, "");
    }
    const entrada: EntradaDeMomento = { momento: llego, desde: antes };
    history.pushState(entrada, "", HASH_DE[llego]);
  }
  llegar(llego);
}

/**
 * Volver: si a este momento se llegó con Seguir desde ese, se deshace la entrada del historial (el atrás del navegador va,
 * entonces, a donde se estaba antes de entrar a la herramienta). Si no, se va como cualquier otro cambio.
 */
function volverA(destino: Momento): void {
  const deshace = momentoDeLaHistoria(history.state) === actual && desdeDeLaHistoria(history.state) === destino;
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
 * Llevar a todo listo, donde está la tecla de sellar (al volver de entrar con la cuenta, al abrir el ensayo). Con `confirmar`
 * los premios cuentan como confirmados (el ensayo ya trae los suyos). La regla decide si se puede: si falta algo, queda en el
 * momento que lo pide, con el foco en su título. Devuelve si la tecla de sellar quedó a la vista. Sin la herramienta por
 * momentos, siempre: la tecla está donde siempre.
 */
export function llevarATodoListo(o: { confirmar?: boolean } = {}): boolean {
  if (!armado) return true;
  if (o.confirmar) ponerListo(true);
  irAlMomento("listo");
  return actual === "listo";
}

/**
 * El botón que hace avanzar el momento, para la barra de lo que sigue (`../siguiente.ts`) cuando no se ve: Seguir en la
 * lista y en los premios. `null` si ahora no se puede seguir (o el panel de Veces por persona ocupa la lista, con su propio
 * Listo), y `undefined` cuando manda la tecla de siempre (todo listo, o sin la herramienta por momentos).
 */
export function botonDelMomento(): HTMLButtonElement | null | undefined {
  const m = actual;
  if (!armado || m === null || m === "listo") return undefined;
  if (m === "lista" && vecesAbierto()) return null;
  const b = armado.seguir[m];
  return b.disabled ? null : b;
}

/**
 * Se llama una vez, con la ficha ya armada. Sin la bandera no hace nada. `leer` es para las pruebas: por defecto mira la
 * página. Devuelve si quedó armada.
 */
export function montarMomentos(o: { leer?: () => LecturaDeMomentos } = {}): boolean {
  if (!conBandera()) return false;
  desmontarMomentos();
  leer = o.leer ?? leerDeLaPagina;
  en = momentoDelHash(location.hash) ?? "lista";
  listoCon = listoGuardado();
  estabaSellada = leer().sellada;
  // Mientras haya momentos, un archivo o la lista de Luma se suman a los nombres que ya hay (Agregar más nunca pisa).
  ponerCargaQueSuma(() => armado !== null);
  quitar.push(() => ponerCargaQueSuma(() => false));
  /**
   * Arma o desarma según lo que hay en la página. Al pasar de una ficha a la otra las piezas se mueven, y una pieza que se
   * mueve pierde el foco: vuelve a ella si se sigue viendo, y si no, al título del momento a la vista.
   */
  const ubicar = (): void => {
    const foco = document.activeElement;
    const estaba = armado !== null;
    if (enElStand() || hayAlgoAparte()) desarmar();
    else if (armar()) pintar();
    if (estaba === (armado !== null) || !(foco instanceof HTMLElement) || foco === document.body) return;
    const reemplazo = foco.id === "btn-mas-formas" ? lugarDeMasFormas() : null;
    // Una pieza que la hoja de estilos esconde (la pestaña de siempre de Premios, con display none al rearmarse) no lleva el
    // atributo hidden, pero tampoco toma el foco: el navegador dice si se ve. Donde no sabe decirlo, como antes.
    const seVe = typeof foco.checkVisibility !== "function" || foco.checkVisibility();
    if (foco.isConnected && foco.closest("[hidden]") === null && seVe) {
      if (document.activeElement !== foco) foco.focus({ preventScroll: true });
    } else if (reemplazo) reemplazo.focus({ preventScroll: true });
    else if (actual !== null) llegar(actual);
    // Se abrió el registro de equipos (Equipos, en Opciones): la ficha es la de siempre y el foco va al título del registro.
    else if (armado === null && enfocarElRegistro()) return;
    // Se eligió Turnos o Amigo secreto desde los premios: la ficha es la de siempre y el foco va a la pestaña elegida.
    else if (armado === null) document.querySelector<HTMLElement>('#modo-botones .modo-op[aria-pressed="true"]')?.focus({ preventScroll: true });
  };
  ubicar();
  // La cabecera de una sola fila, con el idioma en Más.
  quitar.push(montarCabecera());
  // Los textos con número (Seguir con 3 premios, Premio 1 de 3) se vuelven a escribir en el idioma nuevo.
  if (!conIdioma) {
    conIdioma = true;
    onLangChange(() => pintar());
  }
  // El stand se prende sin recargar: ahí la ficha vuelve a ser la de siempre.
  const mo = new MutationObserver(ubicar);
  mo.observe(document.body, { attributes: true, attributeFilter: ["data-stand"] });
  quitar.push(() => mo.disconnect());
  // El panel de una campaña aparece, o el registro de equipos se muestra o se esconde: se mira solo eso, no cada cambio de la ficha.
  const sec = document.getElementById("sec-participants");
  if (sec) {
    const esAparte = (n: Node): boolean => n instanceof Element && (n.matches("#cpo-panel, #equipos-panel") || n.querySelector("#cpo-panel, #equipos-panel") !== null);
    const moAparte = new MutationObserver((registros) => {
      const toca = registros.some((r) => (r.type === "attributes" ? (r.target as Element).id === "equipos-panel" : [...r.addedNodes, ...r.removedNodes].some(esAparte)));
      if (toca) ubicar();
    });
    moAparte.observe(sec, { childList: true, subtree: true, attributes: true, attributeFilter: ["hidden"] });
    quitar.push(() => moAparte.disconnect());
  }
  // Orden de turnos y Amigo secreto todavía no son de un momento: al elegirlos, la ficha es la de siempre.
  const opcionDeModo = document.getElementById("turnos-opcion");
  if (opcionDeModo) {
    opcionDeModo.addEventListener("tinkazo:modo", ubicar);
    quitar.push(() => opcionDeModo.removeEventListener("tinkazo:modo", ubicar));
  }
  // Pasar de uno a dos nombres, sellar o soltar el sello cambia lo que se puede: la barra lo avisa con `tinkazo:paso`.
  // Después de su cuenta, no en medio: cambiar de momento la vuelve a pintar.
  const alPaso = (): void => queueMicrotask(pintar);
  document.addEventListener("tinkazo:paso", alPaso);
  quitar.push(() => document.removeEventListener("tinkazo:paso", alPaso));
  const nombres = document.getElementById("names");
  if (nombres) {
    const moNombres = new MutationObserver(() => pintar());
    moNombres.observe(nombres, { childList: true });
    quitar.push(() => moNombres.disconnect());
  }
  // Cuántos ganan cambia con su contador, que avisa con `change` en el campo escondido. Un premio escrito también puede frenar
  // o soltar Seguir (vacío, o que no entra).
  const alCambio = (e: Event): void => {
    const id = (e.target as Element | null)?.id;
    if (id === "nw" || id === "prize") pintar();
  };
  document.addEventListener("change", alCambio);
  quitar.push(() => document.removeEventListener("change", alCambio));
  document.addEventListener("input", alCambio);
  quitar.push(() => document.removeEventListener("input", alCambio));
  // Elegido un archivo, o sellada la lista, el menú de Agregar más ya cumplió.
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
    armado?.todoListo.cerrar();
  };
  document.addEventListener("tinkazo:sellado", alSellar);
  quitar.push(() => document.removeEventListener("tinkazo:sellado", alSellar));
  // Pegar (con Pegar lista o a mano en el cuadro): cuando lleguen los nombres se dice cuántos entraron. Escribir a mano no lo
  // dice: cada tecla olvida lo pendiente, y un pegado con el teclado vuelve a anotarlo enseguida.
  const alPegar = (e: Event): void => {
    const objetivo = e.target as Element | null;
    if (!objetivo) return;
    const esPegar = e.type === "paste" ? objetivo.id === "ta" : objetivo.closest("#btn-pegar") !== null;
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
  // Si al tocar Sellar algún premio no entra (`../premios.ts`, `mostrarQueNoEntran`), el campo que hay que acortar está en los
  // premios: se va ahí y el foco cae en ese renglón. La regla ya no deja llegar a todo listo así: es la red de seguridad.
  const alNoEntrar = (e: Event): void => {
    if (!armado) return;
    const lugar = Number((e as CustomEvent<{ lugar?: number }>).detail?.lugar) || 1;
    irAlMomento("premios");
    document.getElementById(`momento-premio-${lugar}`)?.focus({ preventScroll: true });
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
    const m = momentoDeLaHistoria(e.state) ?? momentoDelHash(location.hash) ?? (location.hash === "#ta" ? "lista" : null);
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
