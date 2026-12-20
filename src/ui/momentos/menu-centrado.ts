import { t } from "../../i18n";

/**
 * El men\u00fa centrado de la herramienta por momentos (#626, parte 6): todo lo que se elige se elige igual que en la ventana de
 * importar la lista de Luma (`../importer.ts`). Una tarjeta centrada en la compu y una hoja que sube desde abajo en el celular
 * (src/ficha.css, `.momento-menu`), con un t\u00edtulo, Cerrar con su palabra y renglones con palabras: cada uno con su t\u00edtulo en
 * negrita, una l\u00ednea chica que dice qu\u00e9 hace y, a la derecha, un dato (cu\u00e1ntos, o c\u00f3mo est\u00e1 ahora). Nada escondido detr\u00e1s de
 * un \u00edcono sin palabra.
 *
 * Se cierra con Escape, con Cerrar y tocando afuera, y el foco vuelve a donde estaba al abrirlo. Nada de esto decide qui\u00e9n gana.
 */

/** Un rengl\u00f3n con palabras: el bot\u00f3n y sus tres partes, para escribir el dato cuando cambia. */
export interface RenglonDeMenu {
  boton: HTMLButtonElement;
  titulo: HTMLElement;
  linea: HTMLElement;
  dato: HTMLElement;
}

/**
 * Arma un rengl\u00f3n. El t\u00edtulo y la l\u00ednea llevan su clave (`data-i`), as\u00ed el cambio de idioma los vuelve a escribir. El dato lo
 * escribe quien lo usa: cambia con lo que hay. El nombre que oye el lector de pantalla es lo que se lee, en orden.
 */
export function renglonDeMenu(id: string, claveTitulo: string, claveLinea: string | null = null): RenglonDeMenu {
  const boton = document.createElement("button");
  boton.type = "button";
  boton.className = "momento-op";
  boton.id = id;
  const textos = document.createElement("span");
  textos.className = "momento-op-textos";
  const titulo = document.createElement("b");
  titulo.dataset.i = claveTitulo;
  titulo.textContent = t(claveTitulo);
  const linea = document.createElement("small");
  if (claveLinea) {
    linea.dataset.i = claveLinea;
    linea.textContent = t(claveLinea);
  }
  linea.hidden = !claveLinea;
  textos.append(titulo, linea);
  const dato = document.createElement("em");
  dato.className = "momento-op-dato";
  boton.append(textos, dato);
  return { boton, titulo, linea, dato };
}

/** Escribe el dato de un rengl\u00f3n, sin tocarlo si ya dice eso. Vac\u00edo, no se ve. */
export function ponerDato(r: RenglonDeMenu, texto: string): void {
  if (r.dato.textContent !== texto) r.dato.textContent = texto;
  r.dato.hidden = texto === "";
}

/** Lo que el men\u00fa le da a quien lo usa. */
export interface MenuCentrado {
  menu: HTMLDialogElement;
  /** El t\u00edtulo: dice lo mismo que el bot\u00f3n que lo abri\u00f3. */
  titulo: HTMLElement;
  /** Donde van los renglones. */
  ops: HTMLElement;
  cerrarBoton: HTMLButtonElement;
  /** Lo abre, con el foco en el primer rengl\u00f3n a la vista. `desde` es el bot\u00f3n que lo abri\u00f3, que dice `aria-expanded`. */
  abrir(desde: HTMLElement): void;
  cerrar(): void;
  abierto(): boolean;
}

const seVe = (el: Element): boolean => el.isConnected && el.closest("[hidden]") === null;

/**
 * Arma un men\u00fa centrado (`<dialog>`), cerrado. `alCerrar` corre cada vez que se cierra, por donde sea, antes de devolver el foco.
 */
export function crearMenuCentrado(id: string, claveTitulo: string, alCerrar: () => void = () => undefined): MenuCentrado {
  const menu = document.createElement("dialog");
  menu.id = id;
  menu.className = "momento-menu";
  menu.setAttribute("aria-labelledby", `${id}-t`);
  const cab = document.createElement("div");
  cab.className = "momento-menu-cab";
  const titulo = document.createElement("h2");
  titulo.id = `${id}-t`;
  titulo.dataset.i = claveTitulo;
  titulo.textContent = t(claveTitulo);
  const cerrarBoton = document.createElement("button");
  cerrarBoton.type = "button";
  cerrarBoton.className = "ghost";
  cerrarBoton.id = `${id}-cerrar`;
  cerrarBoton.dataset.i = "salaCerrar";
  cerrarBoton.dataset.ico = "cerrar";
  cerrarBoton.textContent = t("salaCerrar");
  cab.append(titulo, cerrarBoton);
  const ops = document.createElement("div");
  ops.className = "momento-menu-ops";
  menu.append(cab, ops);

  /** El bot\u00f3n que lo abri\u00f3: ah\u00ed vuelve el foco. */
  let desde: HTMLElement | null = null;
  const abierto = (): boolean => menu.hasAttribute("open");

  const despues = (): void => {
    const quien = desde;
    if (!quien) return;
    desde = null;
    quien.setAttribute("aria-expanded", "false");
    alCerrar();
    const foco = document.activeElement;
    if ((!foco || foco === document.body || menu.contains(foco)) && seVe(quien)) quien.focus({ preventScroll: true });
  };

  const cerrar = (): void => {
    if (abierto()) {
      if (typeof menu.close === "function") menu.close();
      menu.removeAttribute("open");
    }
    despues();
  };

  const abrir = (quien: HTMLElement): void => {
    if (abierto()) return;
    desde = quien;
    if (typeof menu.showModal === "function") menu.showModal();
    else menu.setAttribute("open", "");
    quien.setAttribute("aria-expanded", "true");
    const primero = [...ops.querySelectorAll<HTMLElement>("button")].find((b) => seVe(b) && !(b as HTMLButtonElement).disabled);
    (primero ?? cerrarBoton).focus();
  };

  cerrarBoton.addEventListener("click", cerrar);
  // Un toque en el fondo cierra. El fondo es lo que queda fuera del panel: un toque en su borde cae en el propio `<dialog>`.
  menu.addEventListener("click", (e) => {
    if (e.target !== menu) return;
    const r = menu.getBoundingClientRect();
    const dentro = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
    if (!dentro) cerrar();
  });
  menu.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    e.preventDefault();
    cerrar();
  });
  menu.addEventListener("close", despues);
  return { menu, titulo, ops, cerrarBoton, abrir, cerrar, abierto };
}
