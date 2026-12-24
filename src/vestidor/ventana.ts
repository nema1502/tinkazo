/**
 * El vestidor (#849): tu personaje en 3D, bien grande, y abajo lo que se le puede cambiar, de a una parte por vez. En el celular ocupa la
 * pantalla, y en la compu es una ventana grande con el muñeco de un lado y las opciones del otro.
 *
 * Es un `<dialog>` de verdad y las opciones son botones de elegir de los del navegador: con teclado y con lector de pantalla se usa entero.
 * Tiene tres acciones: Sorprendeme, Listo, y volver al que sale del nombre. Nada se guarda hasta Listo.
 */
import "./vestidor.css";
import { elegirMuneco } from "../games/tres/gente/a-medida";
import { paleta } from "../games/tres/gente/colores";
import { TINTA } from "../games/tres/gente/cosas";
import { TINTA as DE_LA_LISTA } from "../personajes/paleta";
import type { Clave } from "../personajes/clave";
import { CAMPOS, CATALOGO, escribir, leer, NADA, ofrece, PELOS, PIELES, seVePuesto, sorpresa, TELAS, tocar, type Campo, type Puesto } from "./codigo";
import { abrirEscena, DE_FRENTE, type EscenaDelVestidor, type Vista } from "./escena";
import type { Cuenta } from "./puesto";
import { codigoDeLaCuenta, conCodigo, guardarEl, poner, solaDe } from "./registro";
import { dice, nombreDelGrupo, nombreDeLaOpcion, nombreDeLaParte, type Parte } from "./textos";

/** Lo que se cambia en cada parte, en su orden, y desde dónde se mira. La barba ya tiene su lugar: aparece sola cuando el catálogo la traiga. */
const TODAS: readonly { readonly parte: Parte; readonly vista: Vista; readonly campos: readonly Campo[] }[] = [
  { parte: "piel", vista: "cabeza", campos: ["piel"] },
  { parte: "cara", vista: "cabeza", campos: ["gesto", "cabeza", "pestanas"] },
  { parte: "pelo", vista: "cabeza", campos: ["colorPelo", "peinado"] },
  { parte: "barba", vista: "cabeza", campos: ["colorBarba", "barba", "bigote"] },
  { parte: "lentes", vista: "cabeza", campos: ["lentes"] },
  { parte: "gorro", vista: "cabeza", campos: ["colorGorro", "gorro"] },
  { parte: "ropa", vista: "cuerpo", campos: ["colorRopa", "ropa", "colorDetalle"] },
  { parte: "lleva", vista: "cuerpo", campos: ["lleva"] },
  { parte: "festejo", vista: "festejo", campos: ["festejo"] },
];
const QUE_HAY = TODAS.map((p) => ({ ...p, campos: p.campos.filter((c) => CATALOGO[c].length > 0) })).filter((p) => p.campos.length > 0);

const DIBUJOS: Readonly<Record<Parte, string>> = {
  piel: '<path d="M12 3.5s6 6.2 6 10.6a6 6 0 0 1-12 0C6 9.7 12 3.5 12 3.5z"/><path d="M9.3 14.5a2.8 2.8 0 0 0 2.2 2.7"/>',
  cara: '<circle cx="12" cy="12" r="8.5"/><path d="M8.3 14.2a4.3 4.3 0 0 0 7.4 0M9 9.6v.8M15 9.6v.8"/>',
  pelo: '<path d="M4.8 14.5C3.5 7.5 7.5 3.8 12 3.8s8.5 3.7 7.2 10.7c-1-1.2-1.5-2.6-1.7-4.3-3.3.3-6-.6-7.7-2.5-.4 2.7-2.4 4.7-5 6.8z"/><path d="M7 16.5a5.5 5.5 0 0 0 10 0"/>',
  barba: '<path d="M5 8.5c0 7 2.5 11.5 7 11.5s7-4.5 7-11.5c-1.8 2.3-4 3.3-7 3.3s-5.2-1-7-3.3z"/><path d="M10 15.3h4"/>',
  lentes: '<circle cx="7" cy="13" r="3.7"/><circle cx="17" cy="13" r="3.7"/><path d="M10.7 12.3a1.9 1.9 0 0 1 2.6 0M3.3 12l1.2-4M20.7 12l-1.2-4"/>',
  gorro: '<path d="M4 15.5a8 8 0 0 1 16 0M4 15.5h16M2.8 18.7h11.5c2.6 0 5-1 6.9-3.2M12 7.5V5.8"/>',
  ropa: '<path d="M8.5 4 3.5 7l1.8 4.2 2.2-.9V20h9v-9.7l2.2.9L20.5 7l-5-3a3.5 3.5 0 0 1-7 0z"/>',
  lleva: '<path d="M6 10.5a6 6 0 0 1 12 0V20H6zM9.5 5.2V4a1.5 1.5 0 0 1 1.5-1.5h2A1.5 1.5 0 0 1 14.5 4v1.2M8.8 20v-5.5h6.4V20M9.5 10h5"/>',
  festejo: '<path d="m12 3.5 2.5 5.3 5.8.7-4.3 4 1.1 5.8L12 16.5l-5.1 2.8L8 13.5l-4.3-4 5.8-.7z"/>',
};
const dibujo = (de: string): string => `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round">${de}</svg>`;

/** El color de una opción, si es de las que se eligen por su color. */
const COLOR: Readonly<Partial<Record<Campo, readonly string[]>>> = {
  piel: PIELES.map(([, c]) => c), colorPelo: PELOS.map(([, c]) => c), colorBarba: PELOS.map(([, c]) => c), colorRopa: TELAS.map(({ color }) => color), colorDetalle: TELAS.map(({ color }) => color), colorGorro: TELAS.map(({ color }) => color),
};
/** Lo que en una foto chica se ve solo de cerca. */
const DE_CERCA: ReadonlySet<Campo> = new Set(["gesto", "pestanas", "cabeza", "lentes", "barba", "bigote"]);
/** De espaldas: lo que se lleva atrás se ve atrás. */
const DE_ESPALDAS = Math.PI - 0.5;
const VUELTA = 2 * Math.PI;
/** Cuánto gira con cada flecha: en doce, la vuelta entera. */
const FLECHA = Math.PI / 6;
/** Cuántos radianes gira por cada píxel que se corre el dedo. */
const POR_PIXEL = 0.011;

const nodo = <K extends keyof HTMLElementTagNameMap>(cual: K, clase = "", texto = ""): HTMLElementTagNameMap[K] => {
  const e = document.createElement(cual);
  if (clase) e.className = clase;
  if (texto) e.textContent = texto;
  return e;
};
const boton = (clase: string, texto = ""): HTMLButtonElement => Object.assign(nodo("button", clase, texto), { type: "button" as const });
const quieto = (): boolean => matchMedia("(prefers-reduced-motion: reduce)").matches || document.documentElement.dataset.mov === "apagado";

/** Lo que a alguien le toca por su nombre: sus piezas, y sus colores por su lugar en la paleta de la lista. */
function deSuNombre(sola: Clave): { tenia: ReturnType<typeof elegirMuneco>; suyos: string[] } {
  const tenia = elegirMuneco(sola), en3D = paleta(sola, tenia), suyos: string[] = [];
  for (const [k, i] of Object.entries(TINTA) as [keyof typeof TINTA, number][]) suyos[DE_LA_LISTA[k]] = `#${(en3D[i] ?? 0).toString(16).padStart(6, "0")}`;
  return { tenia, suyos };
}

let abierto = false;

/** Abre el vestidor de esa cuenta. Termina al cerrarse, y dice si guardó. `azar` lo cambian las pruebas. */
export async function abrirVestidor(cuenta: Cuenta, azar: () => number = Math.random): Promise<boolean> {
  const sola = solaDe(cuenta);
  if (abierto || !sola) return false;
  abierto = true;
  const volverA = document.activeElement, { tenia, suyos } = deSuNombre(sola);
  let puesto: Puesto = leer(codigoDeLaCuenta(cuenta.address)) ?? NADA, parte = 0, escena: EscenaDelVestidor | null = null, guardo = false;
  const van = (): Puesto => seVePuesto(tenia, suyos, puesto), clave = (p = puesto): Clave => conCodigo(sola, escribir(p));

  const caja = nodo("dialog", "vst"), titulo = nodo("h2", "", dice("titulo")), x = boton("vst-x"), arriba = nodo("div", "vst-cab");
  titulo.id = "vst-titulo";
  caja.setAttribute("aria-labelledby", titulo.id);
  x.setAttribute("aria-label", dice("cerrar"));
  x.innerHTML = dibujo('<path d="M6 6l12 12M18 6 6 18"/>');

  // El muñeco. Se gira con el dedo, con sus dos flechas o con las del teclado.
  const lugar = nodo("div", "vst-lugar"), lienzo = nodo("div", "vst-lienzo"), izquierda = boton("vst-gira"), derecha = boton("vst-gira"), mio = boton("vst-mio", dice("mio"));
  for (const [k, v] of Object.entries({ role: "slider", tabindex: "0", "aria-label": dice("girar"), "aria-valuemin": "0", "aria-valuemax": "359" })) lienzo.setAttribute(k, v);
  izquierda.setAttribute("aria-label", dice("izquierda"));
  derecha.setAttribute("aria-label", dice("derecha"));
  izquierda.innerHTML = dibujo('<path d="M14.5 5.5 8 12l6.5 6.5"/>');
  derecha.innerHTML = dibujo('<path d="M9.5 5.5 16 12l-6.5 6.5"/>');
  lugar.append(lienzo, izquierda, derecha);
  arriba.append(titulo, mio, x);

  const partes = nodo("div", "vst-partes"), panel = nodo("div", "vst-panel"), pie = nodo("div", "vst-pie"), aviso = nodo("p", "vst-aviso"), azarosa = boton("vst-azar", dice("sorprendeme")), listo = boton("vst-listo", dice("listo"));
  partes.setAttribute("role", "tablist");
  partes.setAttribute("aria-label", dice("partes"));
  panel.id = "vst-panel";
  panel.setAttribute("role", "tabpanel");
  aviso.setAttribute("role", "status");
  pie.append(aviso, azarosa, listo);
  const pestanas = QUE_HAY.map(({ parte: cual }, i) => {
    const b = boton("vst-parte");
    b.id = `vst-parte-${cual}`;
    b.setAttribute("role", "tab");
    b.setAttribute("aria-controls", panel.id);
    b.innerHTML = dibujo(DIBUJOS[cual]);
    b.append(nodo("span", "", nombreDeLaParte(cual)));
    b.addEventListener("click", () => irA(i));
    partes.append(b);
    return b;
  });
  const mandos = nodo("div", "vst-mandos");
  mandos.append(partes, panel, pie);
  caja.append(arriba, lugar, mandos);

  /** Hacia dónde mira con lo que se está eligiendo: con una mochila, de espaldas. */
  const haciaDonde = (campo: Campo, p: Puesto): number => (campo === "lleva" && CATALOGO.lleva[p.lleva - 1] === "mochila" ? DE_ESPALDAS : DE_FRENTE);
  const decirElGiro = (): void => {
    const g = (((escena?.giro ?? 0) % VUELTA) + VUELTA) % VUELTA, lado = Math.min(g, VUELTA - g);
    lienzo.setAttribute("aria-valuenow", String(Math.round((g * 180) / Math.PI) % 360));
    lienzo.setAttribute("aria-valuetext", dice(lado < 0.8 ? "frente" : lado > 2.3 ? "espalda" : "costado"));
  };
  const mirar = (): void => {
    const { vista, campos } = QUE_HAY[parte]!;
    escena?.mirar(vista, haciaDonde(campos[0]!, van()), vista === "festejo");
  };

  /** Cada opción de un grupo, con su foto o su color. */
  function armarGrupo(campo: Campo, ns: readonly number[]): HTMLElement {
    const grupo = nodo("fieldset", COLOR[campo] ? "vst-grupo vst-colores" : "vst-grupo"), dicho = nodo("legend", "", nombreDelGrupo(campo)), fila = nodo("div", "vst-fila");
    grupo.dataset.campo = campo;
    grupo.dataset.hay = ns.join();
    for (const n of ns) {
      const id = CATALOGO[campo][n - 1] ?? "", nombre = nombreDeLaOpcion(campo, id), label = nodo("label", "vst-op"), radio = nodo("input");
      Object.assign(radio, { type: "radio", name: `vst-${campo}`, value: String(n) });
      radio.addEventListener("change", () => elegir(campo, n));
      label.append(radio);
      const color = COLOR[campo]?.[n - 1];
      if (color) {
        radio.setAttribute("aria-label", nombre);
        label.title = nombre;
        const redondo = nodo("i");
        redondo.style.background = color;
        label.append(redondo);
      } else {
        const foto = nodo("canvas");
        foto.width = foto.height = Math.round(88 * Math.min(2, window.devicePixelRatio || 1));
        foto.setAttribute("aria-hidden", "true");
        label.append(foto, nodo("span", "", nombre));
      }
      fila.append(label);
    }
    grupo.append(dicho, fila);
    // Un poncho o un saco tapan lo que se lleve: en vez de una sola opción sin explicar, dice por qué y lleva a la ropa.
    if (campo === "lleva" && ns.length < 2) {
      const otra = boton("vst-otra", dice("otraRopa"));
      otra.addEventListener("click", () => {
        irA(QUE_HAY.findIndex((p) => p.parte === "ropa"));
        pestanas[parte]!.focus({ preventScroll: true });
      });
      grupo.append(nodo("p", "vst-nota", dice("taparia")), otra);
    }
    return grupo;
  }
  function pintar(): void {
    const ahora = van(), { campos, vista } = QUE_HAY[parte]!;
    pestanas.forEach((b, i) => {
      b.setAttribute("aria-selected", String(i === parte));
      b.tabIndex = i === parte ? 0 : -1;
    });
    panel.setAttribute("aria-labelledby", pestanas[parte]!.id);
    panel.classList.toggle("vst-uno", campos.length === 1);
    for (const viejo of [...panel.children]) if (!campos.includes((viejo as HTMLElement).dataset.campo as Campo)) viejo.remove();
    campos.forEach((campo, i) => {
      const ns = ofrece(campo, ahora), esta = panel.children[i] as HTMLElement | undefined;
      let grupo = esta;
      if (esta?.dataset.campo !== campo || esta.dataset.hay !== ns.join()) {
        const nuevo = armarGrupo(campo, ns), conFoco = esta?.contains(document.activeElement);
        if (esta?.dataset.campo === campo) esta.replaceWith(nuevo);
        else panel.insertBefore(nuevo, esta ?? null);
        grupo = nuevo;
        if (conFoco) nuevo.querySelector<HTMLElement>(`input[value="${ahora[campo]}"]`)?.focus({ preventScroll: true });
      }
      for (const radio of grupo!.querySelectorAll("input")) {
        const n = Number(radio.value), foto = radio.parentElement?.querySelector("canvas");
        radio.checked = n === ahora[campo];
        if (!foto) continue;
        const con = tocar(puesto, ahora, campo, n);
        escena?.foto(foto, { clave: clave(con), vista: DE_CERCA.has(campo) ? "rostro" : vista, giro: haciaDonde(campo, con), ...(campo === "festejo" ? { festejo: CATALOGO.festejo[n - 1] ?? "" } : {}) });
      }
    });
    mio.hidden = escribir(puesto) === "";
  }
  function elegir(campo: Campo, n: number): void {
    puesto = tocar(puesto, van(), campo, n);
    decir("");
    escena?.poner(clave(), true);
    mirar();
    pintar();
  }
  function irA(i: number): void {
    parte = i;
    pintar();
    panel.scrollTop = 0;
    mirar();
    // El color puesto queda a la vista en su renglón.
    for (const r of panel.querySelectorAll<HTMLElement>(".vst-colores .vst-op:has(:checked)")) r.parentElement!.scrollLeft = r.offsetLeft - r.parentElement!.clientWidth / 2;
    pestanas[i]!.scrollIntoView({ block: "nearest", inline: "center", behavior: quieto() ? "auto" : "smooth" });
  }
  const decir = (texto: string, aLaVista = false): void => {
    aviso.textContent = texto;
    aviso.classList.toggle("vst-se-ve", aLaVista && texto !== "");
  };

  partes.addEventListener("keydown", (e) => {
    const n = QUE_HAY.length, a = { ArrowRight: parte + 1, ArrowLeft: parte - 1, Home: 0, End: n - 1 }[e.key];
    if (a === undefined) return;
    e.preventDefault();
    irA((a + n) % n);
    pestanas[parte]!.focus({ preventScroll: true });
  });
  const girar = (cuanto: number): void => {
    escena?.girar(escena.giro + cuanto);
    decirElGiro();
  };
  izquierda.addEventListener("click", () => girar(-FLECHA));
  derecha.addEventListener("click", () => girar(FLECHA));
  lienzo.addEventListener("keydown", (e) => {
    const a = { ArrowRight: FLECHA, ArrowUp: FLECHA, ArrowLeft: -FLECHA, ArrowDown: -FLECHA, Home: DE_FRENTE - (escena?.giro ?? 0) }[e.key];
    if (a === undefined) return;
    e.preventDefault();
    girar(a);
  });
  let dedo: number | null = null, ultima = 0;
  lienzo.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    dedo = e.pointerId;
    ultima = e.clientX;
    lienzo.setPointerCapture?.(dedo);
  });
  lienzo.addEventListener("pointermove", (e) => {
    if (e.pointerId !== dedo) return;
    girar((e.clientX - ultima) * POR_PIXEL);
    ultima = e.clientX;
  });
  for (const fin of ["pointerup", "pointercancel"] as const) lienzo.addEventListener(fin, () => void (dedo = null));

  azarosa.addEventListener("click", () => {
    puesto = sorpresa(puesto, van(), azar);
    const ahora = van(), cosas = (["peinado", "gorro", "lentes", "ropa", "colorRopa"] as const).filter((c) => ahora[c] > 0 && CATALOGO[c][ahora[c] - 1] !== "nada").map((c) => nombreDeLaOpcion(c, CATALOGO[c][ahora[c] - 1] ?? ""));
    escena?.poner(clave(), true);
    pintar();
    mirar();
    decir(dice("cambio").replace("{cosas}", cosas.join(", ")));
  });
  mio.addEventListener("click", () => {
    puesto = NADA;
    escena?.poner(clave(), true);
    mirar();
    // El botón se esconde: el foco no queda en el aire.
    pestanas[parte]!.focus({ preventScroll: true });
    pintar();
    decir(dice("volvio"));
  });

  return new Promise((termina) => {
    const fuera = new AbortController(), { signal } = fuera;
    const cerrar = (): void => {
      if (!abierto) return;
      abierto = false;
      fuera.abort();
      mide?.disconnect();
      escena?.soltar();
      escena = null;
      if (caja.open) caja.close?.();
      caja.remove();
      // Si Tu cuenta se volvió a pintar mientras tanto, el botón es otro.
      const vuelve = volverA?.isConnected ? volverA : document.querySelector(".vst-entrada");
      if (vuelve instanceof HTMLElement) vuelve.focus({ preventScroll: true });
      termina(guardo);
    };
    const mide = typeof ResizeObserver === "function" ? new ResizeObserver(() => escena?.medir()) : null;
    x.addEventListener("click", cerrar);
    listo.addEventListener("click", () => {
      if (guardo) return cerrar();
      const codigo = escribir(puesto), quedo = guardarEl(cuenta.address, codigo);
      guardo = true;
      poner(cuenta, codigo);
      if (quedo) return cerrar();
      decir(dice("noQueda"), true);
    });
    caja.addEventListener("cancel", (e) => {
      e.preventDefault();
      cerrar();
    });
    // La ventana de abajo escucha estas dos teclas desde la página entera: Escape la cerraría también, y Tab le devolvería el foco.
    addEventListener("keydown", (e) => {
      if (e.key !== "Escape" && e.key !== "Tab") return;
      e.stopPropagation();
      if (e.key === "Tab") return;
      e.preventDefault();
      cerrar();
    }, { capture: true, signal });
    // Salió de la cuenta, o entró otra persona: este ya no es su personaje.
    document.addEventListener("tinkazo:sesion", (e) => {
      if ((e as CustomEvent<string | null>).detail !== cuenta.address) cerrar();
    }, { signal });
    // Desde acá las claves con un código se visten, aunque nadie haya elegido todavía.
    poner(cuenta);
    pintar();
    document.body.append(caja);
    if (typeof caja.showModal === "function") caja.showModal();
    else caja.setAttribute("open", "");
    pestanas[parte]!.focus({ preventScroll: true });
    void abrirEscena(lienzo, quieto).then((nueva) => {
      if (!abierto || signal.aborted) return nueva.soltar();
      escena = nueva;
      mide?.observe(lienzo);
      nueva.poner(clave(), false);
      mirar();
      pintar();
      decirElGiro();
    });
  });
}

/** Los campos que tienen su lugar en alguna parte: lo miran las pruebas, para que ninguno quede sin cómo elegirse. */
export const conLugar = (): readonly Campo[] => CAMPOS.filter((c) => TODAS.some((p) => p.campos.includes(c)));
