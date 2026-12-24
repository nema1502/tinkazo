/**
 * El vestidor (#849): tu personaje en 3D, bien grande, y abajo lo que se le puede cambiar, de a una parte por vez. En el celular ocupa la
 * pantalla, y en la compu es una ventana grande con el muñeco de un lado y las opciones del otro.
 *
 * Es un `<dialog>` de verdad y las opciones son botones de elegir de los del navegador: con teclado y con lector de pantalla se usa entero.
 * Tiene tres acciones: Sorprendeme, Listo, y volver al que sale del nombre. Nada se guarda hasta Listo: quien sale con algo sin guardar
 * recibe un aviso, una vez.
 */
import "./vestidor.css";
import { elegirMuneco } from "../games/tres/gente/a-medida";
import { paleta } from "../games/tres/gente/colores";
import { TINTA } from "../games/tres/gente/cosas";
import { TINTA as DE_LA_LISTA } from "../personajes/paleta";
import { SEPARADOR, type Clave } from "../personajes/clave";
import { CATALOGO, conCodigo, escribir, leer, NADA, ofrece, PELOS, PIELES, seVePuesto, sorpresa, TELAS, tocar, type Campo, type Puesto } from "./codigo";
import { abrirEscena, DE_FRENTE, type EscenaDelVestidor, type Vista } from "./escena";
import type { Cuenta } from "./puesto";
import { elDeLaCuenta, guardarEl, poner, SIN_GUARDAR, solaDe } from "./registro";
import { dice, nombreDelGrupo, nombreDeLaOpcion, nombreDeLaParte, type Parte } from "./textos";

/** Lo que se cambia en cada parte, en su orden, y desde dónde se mira. El parche de un evento ya tiene su lugar: aparece solo cuando el catálogo traiga alguno. */
const TODAS: readonly { readonly parte: Parte; readonly vista: Vista; readonly campos: readonly Campo[]; /** Si muestra lo de la colección. */ readonly coleccion?: true }[] = [
  { parte: "piel", vista: "cabeza", campos: ["piel"] },
  { parte: "cara", vista: "cabeza", campos: ["gesto", "cabeza", "pestanas"] },
  { parte: "pelo", vista: "cabeza", campos: ["colorPelo", "peinado"] },
  { parte: "barba", vista: "cabeza", campos: ["colorBarba", "barba", "bigote"] },
  { parte: "lentes", vista: "cabeza", campos: ["lentes"] },
  { parte: "gorro", vista: "cabeza", campos: ["colorGorro", "gorro"] },
  { parte: "ropa", vista: "cuerpo", campos: ["colorRopa", "ropa", "colorDetalle", "parche"] },
  { parte: "pies", vista: "pies", campos: ["calzado", "medias"] },
  { parte: "lleva", vista: "cuerpo", campos: ["lleva"] },
  { parte: "stellar", vista: "cuerpo", campos: ["ropa", "colorStellar", "gorro", "lleva", "medias"], coleccion: true },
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
  lleva: '<path d="M6 10.5a6 6 0 0 1 12 0V20H6zM9.5 5.2V4a1.5 1.5 0 0 1 1.5-1.5h2A1.5 1.5 0 0 1 14.5 4v1.2M8.8 20v-5.5h6.4V20"/>',
  pies: '<path d="M3.5 7.5c1.6 1 3.4 1 5 0l3 4.2 5.6 1.8c2.3.7 3.4 2 3.4 4H3.5zM3.5 17.5V20h17v-2.5M11 11.5l-1.7 1.4M13.6 12.8l-1.4 1.6"/>',
  stellar: '<path d="M8.5 5.5 4 8l1.5 11h3V20h7v-1h3L20 8l-4.5-2.5M8.5 5.5C9 3.8 10.3 3 12 3s3 .8 3.5 2.5c-.6 2-1.8 3.2-3.5 4-1.7-.8-2.9-2-3.5-4zM9 13h6v3H9z"/>',
  festejo: '<path d="m12 3.5 2.5 5.3 5.8.7-4.3 4 1.1 5.8L12 16.5l-5.1 2.8L8 13.5l-4.3-4 5.8-.7z"/>',
};
const dibujo = (de: string): string => `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round">${de}</svg>`;

const DE_PELO = PELOS.map(([, c]) => c), DE_TELA = TELAS.map(({ color }) => color);
/** El color de una opción, si es de las que se eligen por su color. */
const COLOR: Readonly<Partial<Record<Campo, readonly string[]>>> = {
  piel: PIELES.map(([, c]) => c), colorPelo: DE_PELO, colorBarba: DE_PELO, colorRopa: DE_TELA, colorDetalle: DE_TELA, colorGorro: DE_TELA, colorStellar: ["#111113", "#f7f7f5"],
};
/** Lo que en una foto chica se ve solo de cerca, y desde dónde. */
const DE_CERCA: Readonly<Partial<Record<Campo, Vista>>> = { gesto: "rostro", pestanas: "ojos", cabeza: "rostro", lentes: "rostro", barba: "rostro", bigote: "rostro", calzado: "zapatos", festejo: "ganando" };
/** Son pocas opciones que se distinguen por un detalle: su foto va con el muñeco de cerca, que lo tiene. */
const CON_DETALLE: ReadonlySet<Campo> = new Set(["pestanas", "cabeza", "bigote", "calzado"]);
/** En la colección cada cosa se mira de cerca, donde va. */
const DONDE_VA: Readonly<Partial<Record<Campo, Vista>>> = { ropa: "torso", lleva: "torso", gorro: "cabeza", medias: "pies" };
/** Y sus fotos, todavía más de cerca: el logo se tiene que leer. */
const SU_FOTO: Readonly<Partial<Record<Campo, Vista>>> = { ropa: "pecho", lleva: "pecho", gorro: "copa" };
/** De espaldas: lo que se lleva atrás se ve atrás. */
const DE_ESPALDAS = Math.PI - 0.5;
/** De costado, con la cara todavía a la vista: ahí se nota el pelo atado. */
const DE_COSTADO = 1.1;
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

/** Lo que a alguien le toca por su nombre, o en su lista si la clave viene de una: sus piezas, y sus colores por su lugar en la paleta de la lista. */
function deSuNombre(sola: Clave): { tenia: ReturnType<typeof elegirMuneco>; suyos: string[] } {
  const tenia = elegirMuneco(sola), en3D = paleta(sola, tenia), suyos: string[] = [];
  for (const [k, i] of Object.entries(TINTA)) if (k in DE_LA_LISTA) suyos[DE_LA_LISTA[k as keyof typeof DE_LA_LISTA]] = `#${(en3D[i] ?? 0).toString(16).padStart(6, "0")}`;
  return { tenia, suyos };
}

let abierto = false;

/**
 * Abre el vestidor de esa cuenta. Termina al cerrarse, y dice si guardó. `azar` lo cambian las pruebas. `empieza`, en el celular de quien se
 * anotó: al avisar que empezó el sorteo se guarda lo elegido, se cierra solo y se ve el sorteo. `aLaVista`: el que está viendo ahora, si salió de
 * una lista. El vestidor abre siempre con el que se estaba viendo, y lo que no se toca queda así.
 */
export async function abrirVestidor(cuenta: Cuenta, azar: () => number = Math.random, empieza?: AbortSignal, aLaVista?: Clave | null): Promise<boolean> {
  const sola = solaDe(cuenta);
  if (abierto || !sola || empieza?.aborted) return false;
  abierto = true;
  const deLista = aLaVista?.startsWith(`${sola}${SEPARADOR}`) ? conCodigo(aLaVista, "") : null, suya = deLista ?? sola;
  const volverA = document.activeElement, { tenia, suyos } = deSuNombre(suya);
  let puesto: Puesto = leer(elDeLaCuenta(cuenta)) ?? NADA, parte = 0, escena: EscenaDelVestidor | null = null, guardo = false;
  const van = (): Puesto => seVePuesto(tenia, suyos, puesto), codigo = (p = puesto): string => escribir(p, !deLista), clave = (p = puesto): Clave => conCodigo(suya, codigo(p));

  const caja = nodo("dialog", empieza ? "vst vst-suelto" : "vst"), titulo = nodo("h2", "", dice("titulo")), x = boton("vst-x"), arriba = nodo("div", "vst-cab");
  caja.setAttribute("aria-label", dice("titulo"));
  x.setAttribute("aria-label", dice("cerrar"));
  x.innerHTML = dibujo('<path d="M6 6l12 12M18 6 6 18"/>');

  // El muñeco. Se gira con el dedo, con sus dos flechas o con las del teclado.
  const lugar = nodo("div", "vst-lugar"), lienzo = nodo("div", "vst-lienzo"), izquierda = boton("vst-gira"), derecha = boton("vst-gira"), mio = boton("vst-mio", dice("mio")), atras = boton("vst-atras", dice("atras"));
  /** Lo que tenía antes de cada cambio: se recupera con un toque, de a uno. */
  const teniaAntes: Puesto[] = [];
  for (const [k, v] of Object.entries({ role: "slider", tabindex: "0", "aria-label": dice("girar"), "aria-valuemax": "359" })) lienzo.setAttribute(k, v);
  izquierda.setAttribute("aria-label", dice("izquierda"));
  derecha.setAttribute("aria-label", dice("derecha"));
  izquierda.innerHTML = dibujo('<path d="M14.5 5.5 8 12l6.5 6.5"/>');
  derecha.innerHTML = dibujo('<path d="M9.5 5.5 16 12l-6.5 6.5"/>');
  lugar.append(lienzo, izquierda, derecha, atras);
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
  // Cómo se llama la colección y, chico, con qué está hecho Tinkazo: el logo es el archivo oficial, sin tocar (`docs/marca.md`).
  const coleccion = nodo("div", "vst-coleccion"), hecho = nodo("p", "", dice("hecho"));
  for (const [tinta, tema] of [["negro", "light"], ["blanco", "dark"]] as const) hecho.append(Object.assign(nodo("img", `built-on-logo built-on-logo-${tema}`), { loading: "lazy", src: `/terceros/stellar/stellar-logo-${tinta}-511x128.webp`, alt: "Stellar", width: 64, height: 16 }));
  coleccion.append(nodo("h3", "", dice("coleccion")), hecho);
  const mandos = nodo("div", "vst-mandos");
  mandos.append(partes, panel, pie);
  caja.append(arriba, lugar, mandos);

  /** Hacia dónde mira con lo que se está eligiendo: con una mochila, o con algo en la espalda de la ropa, de espaldas. */
  const haciaDonde = (campo: Campo, p: Puesto): number => (/^mochila|^campera stellar/.test((campo === "lleva" || campo === "ropa") && CATALOGO[campo][p[campo] - 1] || "") ? DE_ESPALDAS : campo === "peinado" && CATALOGO.peinado[p.peinado - 1] === "atado" ? DE_COSTADO : DE_FRENTE);
  const vistaDe = (campo: Campo): Vista => (QUE_HAY[parte]!.coleccion && DONDE_VA[campo]) || QUE_HAY[parte]!.vista;
  /** Hacia dónde mira, para el lector de pantalla. Cuando gira solo, dice adonde va a quedar. */
  const decirElGiro = (hacia = escena?.giro ?? 0): void => {
    const g = ((hacia % VUELTA) + VUELTA) % VUELTA, lado = Math.min(g, VUELTA - g);
    lienzo.setAttribute("aria-valuenow", String(Math.round((g * 180) / Math.PI) % 360));
    lienzo.setAttribute("aria-valuetext", dice(lado < 0.8 ? "frente" : lado > 2.3 ? "espalda" : "costado"));
  };
  const mirar = (campo = QUE_HAY[parte]!.campos[0]!): void => {
    const hacia = haciaDonde(campo, van());
    escena?.mirar(vistaDe(campo), hacia, vistaDe(campo) === "festejo");
    decirElGiro(hacia);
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
    const ahora = van(), { campos: todos, coleccion: suya } = QUE_HAY[parte]!;
    // En la colección, lo que no va con esta ropa o este pelo no aparece: la explicación está en su propia parte.
    const campos = suya ? todos.filter((c) => ofrece(c, ahora, suya).length > 1) : todos;
    coleccion.remove();
    pestanas.forEach((b, i) => {
      b.setAttribute("aria-selected", String(i === parte));
      b.tabIndex = i === parte ? 0 : -1;
    });
    panel.setAttribute("aria-labelledby", pestanas[parte]!.id);
    panel.classList.toggle("vst-uno", campos.length === 1);
    for (const viejo of [...panel.children]) if (!campos.includes((viejo as HTMLElement).dataset.campo as Campo)) viejo.remove();
    campos.forEach((campo, i) => {
      const ns = ofrece(campo, ahora, suya), esta = panel.children[i] as HTMLElement | undefined;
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
        escena?.foto(foto, { clave: clave(con), vista: (suya && SU_FOTO[campo]) || (DE_CERCA[campo] ?? vistaDe(campo)), giro: haciaDonde(campo, con), fino: CON_DETALLE.has(campo), ...(campo === "festejo" ? { festejo: CATALOGO.festejo[n - 1] ?? "" } : {}) });
      }
    });
    if (suya) panel.prepend(coleccion);
    mio.hidden = codigo() === "";
    atras.hidden = teniaAntes.length === 0;
  }
  /** Le pone eso, lo muestra y se acuerda de lo que tenía. */
  function cambiar(a: Puesto, campo?: Campo, vuelve = false): void {
    if (!vuelve && codigo(a) !== codigo()) teniaAntes.push(puesto);
    puesto = a;
    escena?.poner(clave(), true);
    mirar(campo);
    pintar();
  }
  function elegir(campo: Campo, n: number): void {
    decir("");
    cambiar(tocar(puesto, van(), campo, n), campo);
  }
  function irA(i: number): void {
    parte = i;
    // Lo que falta guardar se dijo sobre las opciones de antes: acá taparía otras, y la equis tiene que volver a avisar.
    decir("");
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
    decir("");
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
    cambiar(sorpresa(puesto, van(), azar));
    const ahora = van(), cosas = (["peinado", "gorro", "lentes", "ropa", "colorRopa"] as const).filter((c) => ahora[c] > 0 && CATALOGO[c][ahora[c] - 1] !== "nada").map((c) => nombreDeLaOpcion(c, CATALOGO[c][ahora[c] - 1] ?? ""));
    decir(dice("cambio").replace("{cosas}", cosas.join(", ")));
  });
  mio.addEventListener("click", () => {
    // El botón se esconde: el foco no queda en el aire.
    pestanas[parte]!.focus({ preventScroll: true });
    cambiar(NADA);
    decir(dice("volvio"));
  });
  atras.addEventListener("click", () => {
    cambiar(teniaAntes.pop() ?? puesto, undefined, true);
    if (atras.hidden) pestanas[parte]!.focus({ preventScroll: true });
    decir(dice("deAntes"));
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
    /** Lo último que quedó guardado, o puesto donde el aparato no deja guardar. */
    let ultimo = codigo();
    /** Sale sin guardar. Con algo cambiado avisa primero: el segundo toque sale. */
    const salir = (): void => {
      if (codigo() === ultimo || aviso.textContent === dice("faltaGuardar")) return cerrar();
      decir(dice("faltaGuardar"), true);
    };
    x.addEventListener("click", salir);
    /** Guarda lo elegido y dice si va a estar la próxima vez. */
    const guardar = (): boolean => {
      const ahora = codigo(), quedo = guardarEl(cuenta.address, ahora);
      guardo = true;
      ultimo = ahora;
      poner(cuenta, ahora);
      return quedo;
    };
    listo.addEventListener("click", () => {
      if ((guardo && codigo() === ultimo) || guardar()) return cerrar();
      decir(dice("noQueda"), true);
    });
    empieza?.addEventListener("abort", () => {
      if (empieza.reason !== SIN_GUARDAR) guardar();
      cerrar();
    }, { signal });
    caja.addEventListener("cancel", (e) => {
      e.preventDefault();
      salir();
    });
    // El navegador puede cerrarla él, si se vuelve atrás dos veces seguidas.
    caja.addEventListener("close", cerrar, { signal });
    // La ventana de abajo escucha estas dos teclas desde la página entera: Escape la cerraría también, y Tab le devolvería el foco.
    addEventListener("keydown", (e) => {
      if (e.key !== "Escape" && e.key !== "Tab") return;
      e.stopPropagation();
      if (e.key === "Tab") return;
      e.preventDefault();
      salir();
    }, { capture: true, signal });
    // Salió de la cuenta, o entró otra persona: este ya no es su personaje.
    if (!empieza) document.addEventListener("tinkazo:sesion", (e) => {
      if ((e as CustomEvent<string | null>).detail !== cuenta.address) cerrar();
    }, { signal });
    // Desde acá las claves con un código se visten, aunque nadie haya elegido todavía.
    poner(cuenta, codigo());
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
    });
  });
}
