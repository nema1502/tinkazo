import "./idiomas.css";
import { recordarIdioma, type Idioma } from "../idioma";
import { elegirIdioma, getIdioma, hayPortugues } from "../idiomas/portada";

/**
 * La lista de idiomas que abre el botón de la cabecera (#673), la misma en todas las páginas.
 *
 * Baja al tocar el botón, así no pesa en ninguna entrada. Cada idioma va con su nombre en su propio idioma y con su saludo en
 * un globito de color: sin banderas, porque un idioma no es un país. Es un menú de los de siempre para el teclado y el lector
 * de pantalla: flechas, Inicio, Fin, Escape, y el foco vuelve al botón al cerrarse. No tapa la página ni la oscurece. En una
 * página con una dirección por idioma, el otro idioma es un enlace a su par.
 */

interface Opcion {
  id: Idioma;
  /** Para `lang`: el lector de pantalla lo pronuncia en ese idioma. */
  marca: string;
  hola: string;
  nombre: string;
  /** Lo que conviene saber antes de elegirlo, en ese idioma. */
  nota?: string;
}

export const OPCIONES: readonly Opcion[] = [
  { id: "es", marca: "es", hola: "Hola", nombre: "Español" },
  { id: "en", marca: "en", hola: "Hello", nombre: "English" },
  // El portugués está solo en la portada: se ofrece ahí y en ningún otro lado (`hayPortugues`), y se dice antes de elegirlo.
  { id: "pt", marca: "pt-BR", hola: "Oi", nombre: "Português", nota: "Por enquanto, só na página inicial" },
];

/** El globo de la lista: los meridianos giran despacio (idiomas.css) y quien pide menos movimiento lo ve quieto. */
const GLOBO =
  '<svg viewBox="0 0 64 64" width="64" height="64" focusable="false" fill="none" stroke="#191919" stroke-width="3">' +
  '<circle cx="32" cy="32" r="28" fill="var(--yellow)"/><path d="M6 23h52M6 41h52"/><ellipse class="idi-mer" cx="32" cy="32" rx="28" ry="28"/>' +
  '<ellipse class="idi-mer idi-mer-2" cx="32" cy="32" rx="28" ry="28"/><circle cx="32" cy="32" r="28"/></svg>';

/** La dirección deja de pedir el idioma con que se entró: si no, al recargar volvería el que la persona acaba de cambiar. */
function soltarElDeLaDireccion(): void {
  const u = new URL(location.href);
  u.searchParams.delete("lang");
  history.replaceState(history.state, "", u);
}

/** Cierra la lista abierta y dice si el foco vuelve al botón. */
let cerrar: ((conFoco: boolean) => void) | null = null;

/** Un toque en el botón: abre la lista o, si está abierta, la cierra. */
export function alternarIdiomas(boton: HTMLElement): void {
  if (cerrar) cerrar(true);
  // Con mala señal la lista puede llegar tarde: si la persona ya siguió con otra cosa, no aparece encima de lo que hace.
  else if (document.activeElement === boton) abrir(boton);
}

function abrir(boton: HTMLElement): void {
  const lista = document.createElement("div");
  lista.className = "idi-lista";
  lista.id = "l-lista";
  lista.setAttribute("role", "menu");
  lista.setAttribute("aria-labelledby", boton.id);
  const globo = document.createElement("span");
  globo.className = "idi-globo";
  globo.setAttribute("aria-hidden", "true");
  globo.innerHTML = GLOBO;
  lista.append(globo);

  // La misma página en el otro idioma, si cada uno tiene su dirección: la deja escrita la página (src/blog/blog.ts).
  const { idioma, par: otra } = document.documentElement.dataset;
  const ofrecidas = OPCIONES.filter((o) => o.id !== "pt" || hayPortugues());
  const opciones = ofrecidas.map((o): HTMLElement => {
    const par = otra && o.id !== idioma ? otra : "";
    const b = document.createElement(par ? "a" : "button");
    if (b instanceof HTMLAnchorElement) {
      const va = new URL(par, location.origin);
      b.href = "/";
      b.pathname = va.pathname;
      b.search = va.search;
      b.hreflang = o.marca;
    } else b.type = "button";
    b.className = "idi-op";
    b.dataset.idioma = o.id;
    b.lang = o.marca;
    b.tabIndex = -1;
    b.setAttribute("role", "menuitemradio");
    b.setAttribute("aria-checked", String(o.id === getIdioma()));
    const hola = document.createElement("span");
    hola.className = "idi-hola";
    hola.setAttribute("aria-hidden", "true");
    hola.textContent = o.hola;
    const nombre = document.createElement("span");
    nombre.className = "idi-nombre";
    nombre.textContent = o.nombre;
    if (o.nota) {
      const nota = document.createElement("small");
      nota.textContent = o.nota;
      nombre.append(" ", nota);
    }
    b.append(hola, nombre);
    b.addEventListener("click", () => {
      // Primero el foco y después el idioma: el botón ya dice el nuevo cuando la lista no está.
      cerrar?.(true);
      if (par) recordarIdioma(o.id);
      else {
        elegirIdioma(o.id);
        soltarElDeLaDireccion();
      }
    });
    lista.append(b);
    return b;
  });

  /** Debajo del botón y alineada con su borde derecho, siempre adentro de la pantalla. */
  const colocar = (): void => {
    const r = boton.getBoundingClientRect();
    const ancho = document.documentElement.clientWidth;
    const izquierda = Math.max(8, Math.min(r.right - lista.offsetWidth, ancho - lista.offsetWidth - 8));
    lista.style.left = `${Math.round(izquierda + window.scrollX)}px`;
    lista.style.top = `${Math.round(r.bottom + window.scrollY + 8)}px`;
  };
  const alTeclear = (e: KeyboardEvent): void => {
    const donde = opciones.indexOf(document.activeElement as HTMLElement);
    const total = opciones.length;
    const destino = { ArrowDown: donde + 1, ArrowUp: donde - 1 + (donde < 0 ? 1 : 0), Home: 0, End: total - 1 }[e.key];
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      cerrar?.(true);
    } else if (e.key === "Tab") cerrar?.(true);
    else if (e.key === " " && opciones[donde] instanceof HTMLAnchorElement) {
      // Un enlace no responde a la barra espaciadora, y en esta lista todos los renglones se eligen igual.
      e.preventDefault();
      opciones[donde]?.click();
    }
    else if (destino !== undefined) {
      e.preventDefault();
      opciones[(destino + total) % total]?.focus();
    }
  };
  const alTocarAfuera = (e: Event): void => {
    const blanco = e.target as Node;
    if (!lista.contains(blanco) && !boton.contains(blanco)) cerrar?.(false);
  };

  cerrar = (conFoco) => {
    cerrar = null;
    lista.remove();
    boton.setAttribute("aria-expanded", "false");
    boton.removeAttribute("aria-controls");
    window.removeEventListener("resize", colocar);
    window.removeEventListener("scroll", colocar);
    document.removeEventListener("keydown", alTeclear, true);
    document.removeEventListener("pointerdown", alTocarAfuera, true);
    document.removeEventListener("focusin", alTocarAfuera);
    if (conFoco) boton.focus({ preventScroll: true });
  };
  window.addEventListener("resize", colocar);
  window.addEventListener("scroll", colocar, { passive: true });
  document.addEventListener("keydown", alTeclear, true);
  document.addEventListener("pointerdown", alTocarAfuera, true);
  document.addEventListener("focusin", alTocarAfuera);

  document.body.append(lista);
  boton.setAttribute("aria-expanded", "true");
  boton.setAttribute("aria-controls", lista.id);
  colocar();
  // El foco arranca en el idioma de ahora: Enter sin mirar no cambia nada.
  opciones[ofrecidas.findIndex((o) => o.id === getIdioma())]?.focus({ preventScroll: true });
}
