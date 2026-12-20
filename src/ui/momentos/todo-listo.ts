import { t } from "../../i18n";
import { hayModoOficial, network } from "../../stellar/config";
import { cuidarLaVuelta } from "./foco-de-vuelta";
import { crearMenuCentrado, ponerDato, renglonDeMenu, type MenuCentrado, type RenglonDeMenu } from "./menu-centrado";

/**
 * Todo listo, por momentos (#626, parte 6): antes de sellar se ve, con palabras, qué se va a sellar. Cuántas personas (con
 * Mostrar, que abre la lista en grande para que la sala compruebe que están todos), cuántos premios y cuáles, el juego y si se
 * sella en Prueba o en Oficial. Son datos, no botones sueltos: el único que se toca es Mostrar.
 *
 * Lo que se usa poco va en un solo menú centrado, Opciones, con renglones que dicen qué es cada cosa y cómo está ahora
 * (`menu-centrado.ts`): el logo, las bases (mandarlas y copiarlas), pasar a Oficial, la vuelta al registro de equipos, Rondas
 * de stand, Jugar en celulares y Revisar la red. Nada de lo que había en el cuadro de Opciones de siempre se pierde (#626,
 * parte 7). Cada renglón toca el botón de siempre: no hay otro manejador que haga lo mismo. El cuadro de siempre
 * (`#mas-opciones`) queda escondido mientras haya momentos, y lo que dice al usarlo (dónde pegar las bases copiadas, o las
 * bases a la vista si no se pudieron copiar) sale de él y queda debajo de Opciones. Cómo se usa no está acá: va
 * en el menú Más de la cabecera (`cabecera.ts`), así no está en dos lugares.
 *
 * Lo que dice la tecla (Sellar 10 nombres y 3 premios) lo decide `../boton-de-sellar.ts`. Nada de esto decide quién gana.
 */

/** Lo que el resumen necesita leer: cuántas personas y lo escrito en cada renglón de los premios. */
export interface LecturaDeTodoListo {
  nombres: number;
  premios: readonly string[];
  /** La lista está sellada y el resultado todavía no salió: el momento del sorteo, donde no aparece nada nuevo. */
  enCurso?: boolean;
}

export interface TodoListo {
  pintar(l: LecturaDeTodoListo): void;
  /** Cierra el menú de Opciones si está abierto (al cambiar de momento o al sellar). */
  cerrar(): void;
}

/** Escribe `{clave}` con sus datos, sin interpretar lo que traen (un premio puede tener un signo pesos). */
const llenar = (clave: string, datos: Record<string, string | number>): string =>
  Object.entries(datos).reduce((s, [k, v]) => s.split(`{${k}}`).join(String(v)), t(clave));

const comparable = (s: string): string => s.trim().replace(/\s+/g, " ");

/** Cuántas personas, en palabras. */
export function textoDePersonas(n: number): string {
  return n === 1 ? t("momPersonaUna") : llenar("momPersonas", { n });
}

/**
 * Los premios en palabras, en orden: 3 premios: 1.º Bici, 2.º Gorra, 3.º Termo. Todos iguales, cuántos son y cuál. Sin
 * nombre, cuántos son.
 */
export function textoDePremios(filas: readonly string[]): string {
  const premios = (filas.length > 0 ? filas : [""]).map(comparable);
  const n = premios.length;
  const [primero = ""] = premios;
  if (premios.every((p) => p === "")) return n === 1 ? t("momResumenSinNombreUno") : llenar("momResumenSinNombre", { n });
  if (n === 1) return llenar("momResumenPremio", { lista: primero });
  if (premios.every((p) => p === primero)) return llenar("momResumenIguales", { n, premio: primero });
  const lista = premios.map((premio, i) => llenar("momLugarCorto", { n: i + 1, premio })).join(", ");
  return llenar("momResumenPremios", { n, lista });
}

/** El juego que se va a ver: el que la ficha muestra (`../ficha.ts`, la escena), con el nombre de su botón del selector. */
function nombreDelJuego(): string {
  const juego = document.getElementById("ficha-escena")?.dataset.juego;
  if (!juego || juego === "amigo") return "";
  return document.getElementById(`g-${juego}`)?.querySelector("span")?.textContent?.trim() ?? "";
}

/** Prueba u Oficial: la etiqueta que lleva la tecla en Prueba (`../freeze.ts`), y Oficial con la red oficial. Sin ninguna, nada. */
function nombreDelModo(): string {
  const tecla = document.getElementById("btn-freeze");
  if (tecla?.dataset.modo) return tecla.dataset.modo;
  return hayModoOficial && network.name === "mainnet" ? t("netMain") : "";
}

/** Un renglón del resumen: el texto y, si hace falta, lo que se toca a la derecha. */
function renglonDelResumen(id: string): { li: HTMLLIElement; texto: HTMLSpanElement } {
  const li = document.createElement("li");
  li.id = id;
  const texto = document.createElement("span");
  texto.className = "momento-resumen-t";
  li.append(texto);
  return { li, texto };
}

const escribir = (el: HTMLElement, texto: string): void => {
  if (el.textContent !== texto) el.textContent = texto;
};

/** Visible: no está escondido ni con `display: none` puesto por código. */
const seVe = (el: HTMLElement | null): boolean => !!el && !el.hidden && el.style.display !== "none";

/** El ensayo no graba nada: no tiene logo, bases, sala ni stand (src/styles.css esconde el cuadro de Opciones en el ensayo). */
const enElEnsayo = (): boolean => document.body.dataset.ensayo === "1";

/** Lo que dice el renglón Logo de Opciones: cómo está ahora el cuadro de siempre (`../logo-ficha.ts`). */
function datoDelLogo(): string {
  const b = document.getElementById("logo-poner");
  if (!b) return "";
  if (b.classList.contains("despues")) return t("logoDespues");
  if (b.classList.contains("perdido")) return t("logoPerdido");
  return t(b.classList.contains("con-logo") ? "momLogoCon" : "momLogoSin");
}

/**
 * Lo que el logo ofrece un rato después de usarlo, a la vista junto a Opciones: Deshacer después de quitarlo (6 segundos, con el
 * foco) y Reintentar si no se pudo abrir. Lo escribe el cuadro de siempre (`#logo-poner`), que con los momentos está escondido:
 * este botón lo sigue y lo toca. Cuando se va, el foco vuelve a Opciones. Con el sorteo en curso (`enCurso`) no aparece.
 */
function armarLoQueOfreceElLogo(opciones: HTMLButtonElement, enCurso: () => boolean, deshacer: Array<() => void>): { boton: HTMLButtonElement; pintar: () => void } {
  const b = document.createElement("button");
  b.type = "button";
  b.className = "ghost momento-logo-estado";
  b.id = "momento-logo-estado";
  b.dataset.ico = "imagen";
  b.hidden = true;
  b.addEventListener("click", () => document.getElementById("logo-poner")?.click());
  const pintar = (): void => {
    const deSiempre = document.getElementById("logo-poner");
    const clave = !deSiempre || enElEnsayo() || enCurso() ? null : deSiempre.classList.contains("deshacer") ? "momLogoDeshacer" : deSiempre.classList.contains("fallo") ? "momLogoReintentar" : null;
    const estaba = !b.hidden;
    const foco = document.activeElement;
    b.hidden = clave === null;
    if (clave !== null && b.dataset.i !== clave) {
      b.dataset.i = clave;
      b.textContent = t(clave);
    }
    if (clave === "momLogoDeshacer" && !estaba) {
      // El cuadro de siempre se quiso llevar el foco y no se ve: lo recibe este, como lo recibía él.
      const perdido = !(foco instanceof HTMLElement) || foco === document.body || foco === deSiempre || foco === opciones || foco.closest("[hidden]") !== null;
      if (perdido && b.closest("[hidden]") === null) b.focus({ preventScroll: true });
    } else if (clave === null && estaba && foco === b && !enCurso() && opciones.closest("[hidden]") === null) opciones.focus({ preventScroll: true });
  };
  const deSiempre = document.getElementById("logo-poner");
  const mo = new MutationObserver(pintar);
  if (deSiempre) mo.observe(deSiempre, { attributes: true, attributeFilter: ["class"] });
  deshacer.push(() => {
    mo.disconnect();
    b.remove();
  });
  pintar();
  return { boton: b, pintar };
}

/**
 * Arma el resumen debajo de `titulo` y el botón Opciones en el lugar del cuadro de siempre (`opcionesDeSiempre`, que queda
 * escondido). Todo lo que cambia en piezas que ya existían queda anotado en `deshacer`.
 */
export function armarTodoListo(seccion: HTMLElement, titulo: HTMLElement, opcionesDeSiempre: HTMLElement, deshacer: Array<() => void>): TodoListo {
  const resumen = document.createElement("ul");
  resumen.className = "momento-resumen";
  resumen.id = "momento-resumen";
  const personas = renglonDelResumen("momento-resumen-personas");
  // Mostrar: la lista en grande de siempre (`#btn-sala`), para la última revisión frente a la sala. Al cerrarla, el foco vuelve
  // acá (`../sala.ts` vuelve a quien la abrió).
  const mostrar = document.createElement("button");
  mostrar.type = "button";
  mostrar.className = "ghost momento-resumen-mostrar";
  mostrar.id = "momento-resumen-mostrar";
  mostrar.dataset.i = "momMostrar";
  mostrar.textContent = t("momMostrar");
  // El nombre que oye el lector empieza con la palabra que se ve: quien maneja por voz dice Mostrar y lo toca.
  mostrar.dataset.iAria = "momMostrarAria";
  mostrar.setAttribute("aria-label", t("momMostrarAria"));
  mostrar.addEventListener("click", () => document.getElementById("btn-sala")?.click());
  personas.li.append(mostrar);
  const premios = renglonDelResumen("momento-resumen-premios");
  const juego = renglonDelResumen("momento-resumen-juego");
  const modo = renglonDelResumen("momento-resumen-modo");
  resumen.append(personas.li, premios.li, juego.li, modo.li);
  titulo.after(resumen);

  // Opciones: un botón con su palabra que abre el menú centrado. El cuadro de siempre se esconde mientras tanto.
  const abrir = document.createElement("button");
  abrir.type = "button";
  abrir.className = "ghost momento-opciones";
  abrir.id = "momento-opciones";
  abrir.dataset.ico = "ajustes";
  abrir.dataset.i = "masOpciones";
  abrir.textContent = t("masOpciones");
  abrir.setAttribute("aria-haspopup", "dialog");
  abrir.setAttribute("aria-expanded", "false");
  abrir.setAttribute("aria-controls", "momento-opciones-menu");
  opcionesDeSiempre.before(abrir);
  const estabaOculto = opcionesDeSiempre.hidden;
  opcionesDeSiempre.hidden = true;
  let enCurso = false;
  const elLogo = armarLoQueOfreceElLogo(abrir, () => enCurso, deshacer);
  const delLogo = elLogo.boton;
  abrir.after(delLogo);
  // Lo que el cuadro de siempre dice al usarlo sale de él, a la vista debajo de Opciones, con una marca para volver a su lugar.
  // El motivo por el que no se pudo pasar a Oficial (`../freeze.ts`) se arma recién en el primer toque, pegado a su botón
  // escondido: se vuelve a mirar después de cada renglón tocado, así nunca queda adentro del cuadro sin que nadie lo vea.
  const avisos: Array<[Comment, HTMLElement]> = [];
  const sacarAvisos = (): void => {
    for (const id of ["bases-pegar", "rules-pre-text", "sellar-oficial-aviso"]) {
      const el = document.getElementById(id);
      if (!el || !opcionesDeSiempre.contains(el)) continue;
      const marca = document.createComment("momento listo");
      el.before(marca);
      (avisos[avisos.length - 1]?.[1] ?? delLogo).after(el);
      avisos.push([marca, el]);
    }
  };
  sacarAvisos();

  const menu: MenuCentrado = crearMenuCentrado("momento-opciones-menu", "masOpciones");
  seccion.append(menu.menu);
  /** Cada renglón del menú toca el botón de siempre, con el menú ya cerrado: la ventana que abra queda encima de nada. */
  const ops: Array<{ r: RenglonDeMenu; de: string; seVe: () => boolean; dato: () => string }> = [
    {
      r: renglonDeMenu("momento-op-logo", "logoPoner", "momLogoL"),
      de: "logo-poner",
      seVe: () => seVe(document.getElementById("logo-poner")),
      dato: datoDelLogo,
    },
    {
      r: renglonDeMenu("momento-op-bases", "basesCorto", "momBasesL"),
      de: "btn-rules-pre",
      seVe: () => seVe(document.getElementById("rules-pre-row")) && seVe(document.getElementById("btn-rules-pre")),
      dato: () => t("momBasesListas"),
    },
    {
      r: renglonDeMenu("momento-op-copiar", "basesCopiarCorto", "momCopiarBasesL"),
      de: "btn-rules-pre-copiar",
      seVe: () => seVe(document.getElementById("rules-pre-row")) && seVe(document.getElementById("btn-rules-pre-copiar")),
      dato: () => "",
    },
    {
      r: renglonDeMenu("momento-op-oficial", "switchToLive", "momOficialL"),
      de: "sellar-oficial",
      seVe: () => seVe(document.getElementById("sellar-oficial")),
      dato: () => "",
    },
    {
      // La vuelta al registro de equipos: solo con un registro abierto en esta pestaña. Al abrirlo, la ficha es la de siempre.
      r: renglonDeMenu("momento-op-equipos", "equiposCorto", "momEquiposL"),
      de: "btn-volver-equipos",
      seVe: () => seVe(document.getElementById("btn-volver-equipos")),
      dato: () => "",
    },
    {
      r: renglonDeMenu("momento-op-stand", "standLink", "momStandL"),
      de: "btn-stand",
      seVe: () => seVe(document.getElementById("btn-stand")),
      dato: () => "",
    },
    {
      r: renglonDeMenu("momento-op-celulares", "jiLink", "momCelularesL"),
      de: "btn-interactivos",
      seVe: () => seVe(document.getElementById("btn-interactivos")),
      dato: () => "",
    },
    {
      // Con cuenta y sin sellar (`../red.ts`). Si la red falla, se dice sola arriba de la tecla: esto es para preguntarle.
      r: renglonDeMenu("momento-op-red", "redBtn", "momRedL"),
      de: "btn-red",
      seVe: () => seVe(document.getElementById("red-fila")) && seVe(document.getElementById("btn-red")),
      dato: () => "",
    },
  ];
  for (const o of ops) {
    menu.ops.append(o.r.boton);
    o.r.boton.addEventListener("click", () => {
      menu.cerrar();
      // El botón de siempre está escondido: lo que abra (la sala de los celulares, el logo) devolvería el foco a algo que no se
      // ve. Vuelve a Opciones.
      cuidarLaVuelta(abrir, seccion);
      document.getElementById(o.de)?.click();
      sacarAvisos();
    });
  }

  abrir.addEventListener("click", () => {
    pintarOpciones();
    menu.abrir(abrir);
  });

  function pintarOpciones(): boolean {
    let alguno = false;
    // En el ensayo el cuadro de siempre no está: Opciones tampoco (Mostrar sigue en el resumen).
    const ensayo = enElEnsayo();
    for (const o of ops) {
      const ver = !ensayo && o.seVe();
      o.r.boton.hidden = !ver;
      if (!ver) continue;
      ponerDato(o.r, o.dato());
      alguno = true;
    }
    return alguno;
  }

  deshacer.push(() => {
    menu.cerrar();
    resumen.remove();
    abrir.remove();
    menu.menu.remove();
    for (const [marca, el] of avisos) marca.replaceWith(el);
    opcionesDeSiempre.hidden = estabaOculto;
  });

  return {
    pintar(l: LecturaDeTodoListo): void {
      enCurso = l.enCurso === true;
      elLogo.pintar();
      escribir(personas.texto, textoDePersonas(l.nombres));
      mostrar.hidden = document.getElementById("btn-sala") === null || l.nombres < 1;
      escribir(premios.texto, textoDePremios(l.premios));
      const elJuego = nombreDelJuego();
      escribir(juego.texto, elJuego ? llenar("momResumenJuego", { juego: elJuego }) : "");
      juego.li.hidden = !elJuego;
      const elModo = nombreDelModo();
      escribir(modo.texto, elModo ? llenar("momResumenModo", { modo: elModo }) : "");
      modo.li.hidden = !elModo;
      // Sin nada para elegir, Opciones no está: nunca un menú vacío.
      abrir.hidden = !pintarOpciones();
    },
    cerrar: () => menu.cerrar(),
  };
}
