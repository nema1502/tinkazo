import "./ventana.css";
import type { ColorDeCampana } from "../campana/modelo";
import { revisarEnlace, type TipoDeRed } from "../campana/crear/redes";
import { conSusEstilos } from "../carga-con-salida";
import { getLang, onLangChange } from "../idioma";
import { huellasGuardadas } from "../logo-guardado";
import { elDeLogo, traeArchivos } from "../logo-soltado";
import { cerrarAlTocarElFondo, fueraDelPanel } from "../ui/fondo";
import { apoyarElLogo } from "./apoyo";
import { MAXIMO_DEL_LOGO_DE_MARCA, MAXIMO_DEL_NOMBRE, REDES_DE_MARCA, guardarMarca, leerMarca, marcaActiva, marcaVacia, type Marca } from "./marca";
import { alCambiarElTema, temaOscuro } from "./tema";
import { NOMBRE_DE_RED, tx } from "./textos";

/**
 * Tu marca (docs/ux.md, "Tu marca"): el nombre, el logo, el color y las redes de una empresa, en una sola ventana y con el logo puesto a la
 * vista. Todo se guarda solo mientras se toca. Tiene dos salidas: Sortear con mi marca y Hacer una campaña. Abierta adentro de una campaña,
 * Listo vuelve a donde estaba. Con la marca ya puesta, la misma ventana es para cambiarla o para seguir sin ella.
 *
 * Baja recién al abrirla, desde Crear campaña o desde la herramienta. No es parte del sorteo.
 */
export interface SalidasDeTuMarca {
  /** Sortear con mi marca. */
  sortear(): void;
  /** Hacer una campaña con ella. Sin esta, se abrió desde la campaña que se está armando: la tecla es Listo, que vuelve a ella. */
  campana?: () => void;
  /** Sin mi marca: solo se ofrece si está puesta. */
  sinMarca?: () => void;
  /** Se cerró, de la forma que sea. Lo que cambió ya quedó guardado. */
  cerrada?: () => void;
}

const COLORES: readonly ColorDeCampana[] = ["rojo", "naranja", "amarillo", "verde", "azul", "morado"];
const EQUIS = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5l14 14M19 5L5 19"/></svg>';
const LAPIZ = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20l1-4.5L16.5 4l3.5 3.5L8.5 19zM14 6.5l3.5 3.5"/></svg>';
const IMAGEN = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12.5V19H4V5h9.5M4 16.2l4.5-4.5 3.6 3.6 3-3 4.9 4.9"/><path d="M18 2.8v6.4M14.8 6h6.4"/></svg>';

function nodo<K extends keyof HTMLElementTagNameMap>(etiqueta: K, clase = "", dice = ""): HTMLElementTagNameMap[K] {
  const e = document.createElement(etiqueta);
  if (clase) e.className = clase;
  if (dice) e.textContent = dice;
  return e;
}
function boton(clase: string, dice: string, alTocar: () => void): HTMLButtonElement {
  const b = nodo("button", clase, dice);
  b.type = "button";
  b.addEventListener("click", alTocar);
  return b;
}
/** Un dibujo fijo y nuestro. */
function dibujo(svg: string): HTMLElement {
  const i = nodo("i", "tm-ico");
  i.innerHTML = svg;
  return i;
}
/** El logo guardado ya pasó por `validarLogo`: una imagen PNG o WebP, que en una etiqueta de imagen no ejecuta nada. */
export function imagenDelLogo(m: Pick<Marca, "logo">, clase: string): HTMLImageElement | null {
  if (!m.logo) return null;
  const i = nodo("img", clase);
  i.alt = "";
  i.src = `data:${m.logo.t};base64,${m.logo.b}`;
  return i;
}

let abierta: { cerrar(sinFoco?: boolean): void; pintar(): void } | null = null;
/** Cierra el editor del logo que se abrió desde acá, si ya bajó. */
let cerrarElEditor: (() => void) | null = null;
onLangChange(() => abierta?.pintar());

/** Abre Tu marca. Si ya estaba abierta, no hace nada. */
export function abrirTuMarca(salidas: SalidasDeTuMarca): void {
  if (abierta) return;
  const volverA = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const d = nodo("dialog", "tm"), cuerpo = nodo("div", "tm-cuerpo"), titulo = nodo("h2"), dicho = nodo("p", "tm-dicho");
  titulo.id = "tm-titulo";
  d.id = "tu-marca";
  d.setAttribute("aria-labelledby", titulo.id);
  dicho.setAttribute("role", "status");
  let m = leerMarca() ?? marcaVacia();
  /** Las redes con su campo abierto, y lo que se escribió en cada una. */
  const escritas = new Map<TipoDeRed, string>(m.redes.map((r) => [r.tipo as TipoDeRed, r.url]));
  let redesAbiertas = false;

  const decir = (que: string): void => void (dicho.textContent = que);
  const guardar = (cambio: Partial<Marca>): void => {
    m = { ...m, ...cambio };
    decir(guardarMarca(cambio) ? "" : tx("noGuarda"));
  };

  const mostrar = (): void => {
    if (d.hasAttribute("open")) return;
    if (typeof d.showModal === "function") d.showModal();
    else d.setAttribute("open", "");
    recien();
  };
  const ocultar = (): void => {
    if (typeof d.close === "function" && d.open) d.close();
    else d.removeAttribute("open");
  };
  const cerrar = (sinFoco = false): void => {
    if (!abierta) return;
    abierta = null;
    dejarElTema();
    ocultar();
    d.remove();
    salidas.cerrada?.();
    if (sinFoco) return;
    // Quien la abrió pudo dibujarse de nuevo con lo que cambió: el foco va al mismo botón, o al menú que lo guarda.
    const v = volverA?.isConnected ? volverA : volverA?.id ? document.getElementById(volverA.id) : null;
    (v?.closest("details:not([open])")?.querySelector<HTMLElement>("summary") ?? v)?.focus({ preventScroll: true });
  };
  const salir = (hacer: () => void): void => {
    cerrar(true);
    hacer();
  };

  /** El editor tapa la página entera: esta ventana se aparta mientras tanto, y vuelve con el logo ya puesto. */
  const editar = async (imagen?: Blob): Promise<void> => {
    cartel.setAttribute("aria-busy", "true");
    try {
      const { abrirPara, cerrarEditor } = await conSusEstilos(import("../ui/logo-editor"));
      if (!abierta) return;
      cerrarElEditor = cerrarEditor;
      ocultar();
      await abrirPara({
        tope: MAXIMO_DEL_LOGO_DE_MARCA,
        logo: m.logo,
        oscuro: m.oscuro,
        listo: (logo, oscuro) => guardar({ logo, oscuro }),
        ...(m.logo ? { quitar: () => guardar({ logo: null, oscuro: null }) } : {}),
        cerrado: () => {
          if (!abierta) return;
          pintarCartel();
          mostrar();
          cartel.focus({ preventScroll: true });
        },
      }, imagen);
    } catch {
      mostrar();
      decir(tx("noAbre"));
    } finally {
      cartel.removeAttribute("aria-busy");
    }
  };

  // Sin logo, el toque abre las fotos o la cámara, y el editor llega con la imagen puesta. Con alguno en Tus logos, el editor: ahí se elige.
  const archivo = nodo("input");
  archivo.type = "file";
  archivo.accept = "image/*,.svg,.pdf";
  archivo.id = "tm-archivo";
  archivo.hidden = true;
  archivo.addEventListener("change", () => {
    const elegido = archivo.files?.[0];
    archivo.value = "";
    if (elegido) void editar(elegido);
  });
  const cartel = boton("tm-cartel", "", () => (m.logo || huellasGuardadas().some((g) => !g.oculto) ? void editar() : archivo.click()));
  const pintarCartel = (): void => {
    // Sin un color elegido, el cartel es oscuro con el tema oscuro: ahí va la versión para eso.
    const logo = imagenDelLogo({ logo: (!m.color && temaOscuro() && m.oscuro) || m.logo }, "tm-logo"), muestra = nodo("span", "tm-muestra"), que = nodo("span", "tm-editar");
    cartel.dataset.color = m.color ?? "";
    if (logo) muestra.append(logo);
    else if (m.nombre.trim()) muestra.append(nodo("b", "tm-nombre", m.nombre.trim()));
    else muestra.append(dibujo(IMAGEN));
    que.append(dibujo(m.logo ? LAPIZ : IMAGEN), nodo("span", "", tx(m.logo ? "editarLogo" : "ponerLogo")));
    cartel.replaceChildren(muestra, que);
    if (logo) void apoyarElLogo(logo, muestra);
  };

  const pintarRedes = (caja: HTMLElement): void => {
    const fila = nodo("div", "tm-redes");
    const campos = nodo("div", "tm-campos");
    for (const tipo of REDES_DE_MARCA as readonly TipoDeRed[]) {
      const nombre = NOMBRE_DE_RED[tipo] ?? tx("enlace"), hay = escritas.has(tipo);
      const b = boton("tm-red", nombre, () => {
        if (escritas.has(tipo)) {
          escritas.delete(tipo);
          guardar({ redes: m.redes.filter((r) => r.tipo !== tipo) });
        } else escritas.set(tipo, "");
        pintarRedes(caja);
        (caja.querySelector<HTMLElement>(`#tm-red-${tipo}`) ?? caja.querySelector<HTMLElement>(`[data-red="${tipo}"]`))?.focus();
      });
      b.dataset.red = tipo;
      b.setAttribute("aria-pressed", String(hay));
      fila.append(b);
      if (!hay) continue;
      const renglon = nodo("label", "tm-campo"), campo = nodo("input"), mal = nodo("span", "tm-mal");
      campo.id = `tm-red-${tipo}`;
      campo.value = escritas.get(tipo) ?? "";
      campo.placeholder = tx("pega");
      campo.inputMode = "url";
      campo.autocapitalize = "none";
      campo.autocomplete = "off";
      campo.spellcheck = false;
      mal.setAttribute("role", "status");
      const revisar = (alSalir: boolean): void => {
        const r = revisarEnlace(tipo, campo.value);
        escritas.set(tipo, campo.value);
        // Lo que no se entiende no se guarda, y recién al salir del campo se dice: mientras se escribe todavía no terminó.
        const redes = m.redes.filter((x) => x.tipo !== tipo);
        guardar({ redes: r.ok ? [...redes, { tipo, url: r.url }] : redes });
        const falla = alSalir && !r.ok && r.motivo !== "vacio";
        mal.textContent = falla ? tx("mal").replace("{red}", nombre) : "";
        campo.setAttribute("aria-invalid", String(falla));
      };
      campo.addEventListener("input", () => revisar(false));
      campo.addEventListener("blur", () => revisar(true));
      renglon.append(nodo("span", "tm-rotulo", nombre), campo, mal);
      campos.append(renglon);
    }
    caja.replaceChildren(fila, campos);
  };

  const pintar = (): void => {
    const puesta = salidas.sinMarca !== undefined && marcaActiva() !== null;
    d.lang = getLang();
    titulo.textContent = tx("titulo");
    const x = boton("tm-x", "", () => cerrar()), cabeza = nodo("div", "tm-cabeza"), pie = nodo("div", "tm-pie");
    x.innerHTML = EQUIS;
    x.setAttribute("aria-label", tx("cerrar"));
    cabeza.append(titulo, x);

    pintarCartel();
    const nombre = nodo("label", "tm-campo"), escribe = nodo("input");
    escribe.id = "tm-nombre";
    escribe.value = m.nombre;
    escribe.maxLength = MAXIMO_DEL_NOMBRE;
    escribe.autocomplete = "organization";
    escribe.addEventListener("input", () => {
      guardar({ nombre: escribe.value });
      if (!m.logo) pintarCartel();
    });
    nombre.append(nodo("span", "tm-rotulo", tx("nombre")), escribe);

    const color = nodo("div", "tm-campo"), rotulo = nodo("span", "tm-rotulo", tx("color")), fila = nodo("div", "tm-colores");
    rotulo.id = "tm-color";
    fila.setAttribute("role", "group");
    fila.setAttribute("aria-labelledby", rotulo.id);
    for (const c of COLORES) {
      const b = boton("tm-color", "", () => {
        guardar({ color: m.color === c ? null : c });
        for (const o of fila.querySelectorAll<HTMLElement>("button")) o.setAttribute("aria-pressed", String(o.dataset.color === m.color));
        pintarCartel();
      });
      b.dataset.color = c;
      b.setAttribute("aria-label", tx(c as "rojo"));
      b.setAttribute("aria-pressed", String(m.color === c));
      fila.append(b);
    }
    color.append(rotulo, fila);

    const redes = nodo("details", "tm-mas"), abre = nodo("summary", "", tx("redes")), caja = nodo("div");
    redes.open = redesAbiertas;
    redes.addEventListener("toggle", () => void (redesAbiertas = redes.open));
    pintarRedes(caja);
    redes.append(abre, caja);

    cuerpo.replaceChildren(cartel, archivo, nombre, color, redes);
    if (m.bases) {
      const bases = nodo("div", "tm-bases");
      bases.append(nodo("span", "tm-rotulo", tx("bases")), boton("tm-otro", tx("quitar"), () => {
        guardar({ bases: null });
        bases.remove();
        escribe.focus();
      }));
      cuerpo.append(bases);
    }
    pie.append(dicho);
    if (puesta) pie.append(boton("tm-tecla", tx("listo"), () => cerrar()), boton("tm-otro", tx("sinMarca"), () => salir(() => salidas.sinMarca?.())));
    else {
      const { campana } = salidas;
      const sortear = boton(campana ? "tm-tecla" : "tm-otro", tx("sortear"), () => {
        if (m.logo || m.nombre.trim()) return salir(() => salidas.sortear());
        decir(tx("falta"));
        escribe.focus();
      });
      pie.append(...(campana ? [sortear, boton("tm-otro", tx("campana"), () => salir(campana))] : [boton("tm-tecla", tx("listo"), () => cerrar()), sortear]));
    }
    d.replaceChildren(cabeza, cuerpo, pie);
  };

  d.addEventListener("cancel", (e) => {
    // Volver de las fotos sin elegir ninguna también avisa así, desde el campo: la ventana sigue abierta.
    if (e.target !== d) return;
    e.preventDefault();
    cerrar();
  });
  // Una imagen soltada acá es el logo.
  d.addEventListener("dragover", (e) => {
    if (traeArchivos(e.dataTransfer)) e.preventDefault();
  });
  d.addEventListener("drop", (e) => {
    if (!traeArchivos(e.dataTransfer)) return;
    e.preventDefault();
    const f = elDeLogo(e.dataTransfer);
    if (f) void editar(f);
  });
  const recien = cerrarAlTocarElFondo(d, () => cerrar(), { esFondo: fueraDelPanel(d), soloConToque: true });
  const dejarElTema = alCambiarElTema(() => pintarCartel());
  abierta = { cerrar, pintar };
  pintar();
  document.body.append(d);
  mostrar();
  // El foco va al logo, que es lo primero que se toca y no abre el teclado del celular.
  cartel.focus({ preventScroll: true });
}
/** Si está abierta, la cierra con su editor: empezó un sorteo, y el foco es de él. */
export function cerrarTuMarca(): void {
  if (!abierta) return;
  abierta.cerrar(true);
  cerrarElEditor?.();
}
