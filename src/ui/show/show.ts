import "../../premios-vivos/premios-vivos.css";
import "./show.css";
import "./que-sigue.css";
import { ponerCaraDelShow, type AlCoronar, type PuntoDelGolpe } from "../../games/cara";
import { skipGame } from "../../games/overlay";
import { paraMostrar } from "../../equipos/etiquetas";
import { sinGrabar } from "../../ensayo-modo";
import { acortar, enlaceParaElQr } from "../../enlace-corto";
import { getLang, onLangChange, t } from "../../i18n";
import { app, type Game } from "../../state";
import { clave, type Clave } from "../../personajes/clave";
import { figuraSvg } from "../../personajes/svg";
import { cualPremio } from "../../premios-vivos/cual";
import { premioSvg } from "../../premios-vivos/svg";
import { boton, dibujar, nodo, nombrar, quieto } from "../mundo/piezas";
import { piezaEnGrande } from "../logo-sorteo";
import { premioDeLugarEn } from "../lugares-de-meta";
import { lugarDelProximoShow, ordenDeMuestra } from "../orden-de-premios";
import { entreCuantos, seguirLaGrabacion } from "../pantalla";
import { pintarQrDelComprobante } from "../qr";
import { SELECTOR } from "../recomendar";
import { cerrarTira } from "./carta-juego";
import { premioSellado } from "../juego-por-premio";
import { alTocarAusente, botonAusente } from "../resultado-ganadores";
import { claveDelSello, sinSelloAhora } from "../sin-sello-textos";
import { marcarSiguienteEnGrande } from "../siguiente-en-grande";
import { pasarEnCuadritos } from "./cuadritos";
import { disponer, esRetrato, type Medir } from "./disposicion";
import { ponerPantallaDelShow, type ResultadoParaVer, type ShowQueEmpieza } from "./enganche";
import { armarEscena, LETRA, MOMENTOS, pedazosDeLaEscena, pintarGano, TAPA_S, type DatosDeGano, type Escena } from "./escena";
import { letraDeLaTabla, tablaDeGanadores, type Ganador } from "./ganaron";
import { crearGentio, figuraDe, retratoDe, type Gentio } from "./gentio";
import { avisarMomento } from "./momentos";
import { ponerLoQueSigue } from "./que-sigue";
import { ts } from "./textos";

/**
 * La pantalla del show con la cara nueva (#773): el título del juego sobre su mundo, los personajes en los rótulos y, en el golpe,
 * la escena de quien ganó, que se queda bailando con lo que sigue debajo. Baja sola con la bandera del mundo y con la página quieta.
 *
 * No decide nada: el juego dice cuándo cae el golpe, `draw.ts` cuándo hay resultado, y los botones son los de la página, con sus
 * ids y lo que ya hacen. Mientras la escena está abierta viven acá, y al cerrarla vuelven a su lugar.
 */

/** Lo que espera el QR al enlace corto antes de salir con el largo, como en la pantalla de siempre. */
const ESPERA_CORTO_MS = 2000;
/** Después de la entrada alcanza con treinta cuadros por segundo: baila igual y el aparato no se calienta. */
const CALMA_S = 5;

interface Capa {
  raiz: HTMLElement;
  /** Ya se quedó con el resultado: tiene los botones. */
  conResultado: boolean;
  soltar: Array<() => void>;
  /** Lo que la escena deja libre sobre los botones, para lo que se abre ahí (`que-sigue.ts`). */
  hueco: number;
  /** Dónde terminaría la placa con el nombre si dejara ese hueco. */
  pieCon: (hueco: number) => number;
  /** Vuelve a acomodar todo para el tamaño de ahora. */
  medir: () => void;
  cerrar: (soltarPantalla?: boolean) => void;
}

let show: ShowQueEmpieza | null = null;
let gentio: { de: string; g: Gentio } | null = null;
let capa: Capa | null = null;
/** El sorteo anterior de este premio, si alguien no estaba: quiénes siguen y a quién se reemplaza. */
let previos: { ganadores: Ganador[]; falto: string } | null = null;
let tapaDesde = Infinity;

const gentioDe = (nombres: readonly string[]): Gentio => {
  const de = nombres.join("\n");
  if (gentio?.de !== de) gentio = { de, g: crearGentio(nombres) };
  return gentio.g;
};

/* ------------------------------------------------------------- lo que se dice */
const premioDe = (s: Pick<ShowQueEmpieza, "premio">, lugar: number): string => premioDeLugarEn(s.premio, lugar + 1) ?? s.premio;

/** 2 de 3, contando solo los premios iguales y en el orden en que se ven. Con uno solo, nada. */
export function cualDeLosIguales(s: Pick<ShowQueEmpieza, "premio" | "total" | "vistos">, lugar: number): string {
  const suyo = premioDe(s, lugar), iguales = Array.from({ length: s.total }, (_, k) => k).filter((k) => premioDe(s, k) === suyo);
  if (!suyo || iguales.length < 2) return "";
  const antes = s.vistos.filter((k) => k !== lugar && iguales.includes(k)).length;
  return ts("cual", { n: antes + 1, total: iguales.length });
}

let regla: CanvasRenderingContext2D | null = null;
const medirTexto: Medir = (texto, px) => {
  regla ??= document.createElement("canvas").getContext("2d");
  if (!regla) return texto.length * px * 0.55;
  regla.font = `900 ${px}px ${LETRA}`;
  return regla.measureText(texto).width;
};

/* ----------------------------------------------------------------- la escena */
function abrirCapa(clase: string): Capa {
  capa?.cerrar(false);
  const raiz = nodo("div", `sala pantalla sg ${clase}`);
  raiz.setAttribute("role", "dialog");
  raiz.setAttribute("aria-modal", "true");
  raiz.tabIndex = -1;
  const suya: Capa = { raiz, conResultado: false, soltar: [], hueco: 0, pieCon: () => 0, medir: () => undefined, cerrar: () => undefined };
  let cerrada = false;
  suya.cerrar = (soltarPantalla = true) => {
    if (cerrada) return;
    cerrada = true;
    for (const f of suya.soltar.reverse()) f();
    raiz.remove();
    if (capa === suya) {
      capa = null;
      tapaDesde = Infinity;
    }
    if (soltarPantalla && document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
  };
  const alMedir = (): void => suya.medir();
  addEventListener("resize", alMedir);
  suya.soltar.push(() => removeEventListener("resize", alMedir));
  document.body.append(raiz);
  capa = suya;
  return suya;
}

/** Lo que dice la escena de una persona. */
function datosDeGano(s: ShowQueEmpieza, ganador: number): DatosDeGano {
  const g = gentioDe(s.nombres), linea = s.nombres[ganador] ?? "", nombre = g.persona(linea), lugar = (s.lugar ?? 1) - 1, premio = s.stand ? "" : premioDe(s, lugar);
  const dibujo = premio ? cualPremio(premio, getLang()) : null;
  const faltan = s.lugar !== undefined && s.vistos.filter((k) => k !== lugar).length + 1 < s.total;
  return {
    nombre, clave: g.clave(linea),
    premio: dibujo ? { dibujo, nombre: premio } : null,
    rotulo: ts(s.stand ? "salio" : "gano"),
    cual: cualDeLosIguales(s, lugar),
    otros: g.todos.filter((p) => p.nombre !== nombre).map((p) => p.clave),
    cielo: dibujo === "usdc",
    conQr: !faltan && hayQueComprobar(),
    ejemplo: sinGrabar(),
    entre: !faltan && app.frozen ? entreCuantos(app.frozen.names, [linea]) : "",
  };
}

/** Mientras el juego corre se dibujan, de a poco, las figuras del final: el golpe no espera a nadie. Nada de esto se ve antes. */
function prepararElFinal(): void {
  const s = show, [unico] = s?.ganadores ?? [];
  if (!s || s.ganadores.length !== 1 || unico === undefined) return;
  const pedazos = pedazosDeLaEscena(datosDeGano(s, unico), innerWidth, innerHeight, medirTexto);
  const uno = (): void => {
    if (show !== s || capa) return;
    pedazos.shift()?.();
    if (pedazos.length) setTimeout(uno, 60);
  };
  setTimeout(uno, 1500);
}

/** La escena de una persona. Devuelve la capa, ya pintando. */
function abrirGano(s: ShowQueEmpieza, ganador: number, op: { desde: PuntoDelGolpe | null; hace: number }): Capa {
  const datos = (): DatosDeGano => datosDeGano(s, ganador), { nombre } = datos();
  const c = abrirCapa("sg-gano"), lienzo = nodo("canvas", "sg-lienzo"), titulo = nodo("h2", "sr-only pantalla-nombre", nombre), que = nodo("p", "sr-only");
  lienzo.setAttribute("aria-hidden", "true");
  c.raiz.append(lienzo, titulo, que);
  const quieta = quieto() || op.hace === Infinity, cuadro = lienzo.getContext("2d", { alpha: true });
  let e: Escena | null = null, dpr = 1, pedido = 0, ultimo = -Infinity, anotado = false;
  const nace = performance.now() - (Number.isFinite(op.hace) ? op.hace * 1000 : 0);
  const pintar = (t: number): void => {
    if (!cuadro || !e) return;
    cuadro.setTransform(dpr, 0, 0, dpr, 0, 0);
    pintarGano(cuadro, e, t, { desde: op.desde, quieta });
    if (!anotado && (quieta || t >= MOMENTOS.nombre)) {
      // Dónde quedó el nombre, en píxeles de la pantalla: lo leen los auditores de los juegos, como el cartel de siempre.
      anotado = true;
      const { x, y, w, h } = e.donde.placa;
      for (const donde of [lienzo, $("pixi-canvas")]) if (donde) donde.dataset.cartel = [x, y, w, h].map((v) => Math.round(v * dpr)).join(",");
    }
  };
  const paso = (ahora: number): void => {
    pedido = requestAnimationFrame(paso);
    const t = (ahora - nace) / 1000;
    if (t > CALMA_S && ahora - ultimo < 30) return;
    ultimo = ahora;
    pintar(Math.max(0, t));
  };
  c.medir = () => {
    const W = innerWidth, H = innerHeight - c.hueco, d = datos();
    // En una pantalla enorme no hace falta más que 4K: el dibujo es de cuadritos.
    dpr = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt((3840 * 2160) / Math.max(1, W * H)));
    lienzo.width = Math.round(W * dpr);
    lienzo.height = Math.round(H * dpr);
    lienzo.style.height = c.hueco ? `${H}px` : "";
    e = armarEscena({ ...d, retrato: esRetrato(W, innerHeight) }, W, H, medirTexto);
    c.pieCon = (hueco) => {
      const { placa, canto } = disponer({ ...d, pie: d.entre, retrato: esRetrato(W, innerHeight) }, W, innerHeight - hueco, medirTexto);
      return placa.y + placa.h + canto;
    };
    c.raiz.setAttribute("aria-label", `${d.rotulo} ${nombre}`);
    c.raiz.dataset.entre = d.entre;
    que.textContent = [d.rotulo, d.premio?.nombre, d.cual, d.entre].filter(Boolean).join(", ");
    // Los botones no se mueven aunque la escena les haga lugar a otros.
    ubicar(c.raiz, e, d, c.hueco ? disponer({ ...d, pie: d.entre }, W, innerHeight, medirTexto).botones : e.donde.botones);
    pintar(quieta ? 0 : Math.max(0, (performance.now() - nace) / 1000));
  };
  c.medir();
  tapaDesde = quieta ? 0 : nace + TAPA_S * 1000;
  if (!quieta) pedido = requestAnimationFrame(paso);
  c.soltar.push(() => cancelAnimationFrame(pedido));
  // Antes de que estén los botones, un toque adelanta el final del juego: no hay nada más que esperar.
  c.raiz.addEventListener("click", () => {
    if (!c.conResultado) skipGame();
  });
  return c;
}

/** Los lugares de la escena que usan los nodos de la página: el QR, su letra y los botones. */
function ubicar(raiz: HTMLElement, e: Escena, d: DatosDeGano, botones: Escena["donde"]["botones"]): void {
  const { qr, placa, padX, renglones, g2, anchoLibre, escala } = e.donde, px = (n: number): string => `${Math.round(n)}px`;
  const poner = (k: string, v: string): void => raiz.style.setProperty(k, v);
  poner("--sg-y", px(botones.y));
  poner("--sg-alto", px(botones.alto));
  poner("--sg-lado", px(placa.x));
  poner("--sg-escala", escala.toFixed(3));
  raiz.classList.toggle("sg-retrato", e.donde.retrato);
  raiz.classList.toggle("sg-cielo", d.cielo);
  if (!qr) return;
  poner("--sg-qx", px(qr.x));
  poner("--sg-qy", px(qr.y));
  poner("--sg-ql", px(qr.w));
  // Comprobalo va al lado del QR si el nombre le deja lugar.
  const libre = anchoLibre - Math.max(...renglones.map((r) => medirTexto(r, g2)));
  poner("--sg-qletra", px(Math.max(16, e.H * 0.027)));
  poner("--sg-qlibre", px(Math.max(0, qr.x - placa.x - padX - (anchoLibre - libre) - 2 * padX)));
  raiz.classList.toggle("sg-con-letra", libre > e.H * 0.027 * 11);
}

/* ------------------------------------------------------------ todos juntos */
function abrirTodos(s: ShowQueEmpieza, ganadores: readonly Ganador[], r: ResultadoParaVer | null): Capa {
  const c = abrirCapa(`sg-todos${s.turnos ? " sg-de-turnos" : ""}`), titulo = nodo("h2", "sg-titulo", ts(s.turnos ? ("turnsResultTitle" as "ganaron") : s.stand ? "salieron" : "ganaron"));
  titulo.id = "sg-titulo";
  c.raiz.setAttribute("aria-labelledby", titulo.id);
  // Entre cuántos salió, como en la foto del sorteo. Un orden de turnos no la lleva.
  if (!s.turnos && app.frozen) titulo.append(nodo("small", "sg-entre", entreCuantos(app.frozen.names, ganadores.map((g) => g.nombre))));
  const noEsta = r?.noEsta && !s.turnos ? (k: number) => (k >= 0 ? botonNoEsta(k, r.noEsta as (k: number) => void) : null) : null;
  const tabla = tablaDeGanadores(ganadores, { turnos: s.turnos, noEsta });
  c.raiz.append(titulo, tabla);
  c.medir = () => {
    c.raiz.style.setProperty("--sg-alto", `${Math.round(Math.max(innerHeight <= 520 ? 46 : 54, innerHeight * 0.07))}px`);
    tabla.classList.remove("sg-apretada");
    const letra = letraDeLaTabla(Math.round(Math.min(innerHeight * 0.045, innerWidth * 0.055)), innerWidth < 700 ? 18 : Math.max(18, Math.round(innerHeight * 0.026)), (px) => {
      tabla.style.setProperty("--l", `${px}px`);
      return tabla.scrollHeight <= tabla.clientHeight + 1;
    });
    tabla.style.setProperty("--l", `${letra}px`);
    // Diez nombres largos en un celular: renglones más bajos antes que esconder a alguien abajo.
    const sobra = (): boolean => tabla.scrollHeight > tabla.clientHeight + 1;
    if (sobra()) tabla.classList.add("sg-apretada");
    if (sobra()) tabla.style.setProperty("--l", "16px");
  };
  tapaDesde = 0;
  c.raiz.addEventListener("click", () => {
    if (!c.conResultado) skipGame();
  });
  return c;
}

/** No está, con su confirmación en el mismo lugar, como en la página. */
function botonNoEsta(k: number, alConfirmar: (k: number) => void): HTMLElement {
  const caja = nodo("div", "ausente sg-ausente");
  caja.dataset.k = String(k);
  const pintar = (): HTMLButtonElement | null => {
    dibujar(caja, botonAusente(k, true));
    const b = caja.querySelector<HTMLButtonElement>("button");
    if (b) b.dataset.ico = "persona";
    return b;
  };
  pintar();
  caja.addEventListener("click", (e) => {
    e.stopPropagation();
    alTocarAusente(e, (cual) => {
      capa?.cerrar();
      alConfirmar(cual);
    });
    // Al cancelar vuelve el mismo botón, corto y con su dibujo.
    if (!caja.querySelector("[data-ausente-si]")) pintar()?.focus({ preventScroll: true });
  });
  return caja;
}

/* ------------------------------------------------------------- el resultado */
/** Trae piezas de la página a la escena, con su marca para devolverlas. */
function traer(c: Capa, a: HTMLElement, piezas: ReadonlyArray<Element | null>): void {
  for (const p of piezas) {
    if (!p || !p.parentNode) continue;
    const marca = document.createComment("show");
    p.before(marca);
    a.append(p);
    c.soltar.push(() => (marca.isConnected ? marca.replaceWith(p) : p.remove()));
  }
}

const $ = (id: string): HTMLElement | null => document.getElementById(id);
const seOfrece = (b: HTMLElement | null): b is HTMLElement => b !== null && b.style.display !== "none" && !b.hidden;

function ponerLosBotones(c: Capa, r: ResultadoParaVer, op: { ultimo: (() => void) | null; premioQueSigue: string }): void {
  const abajo = nodo("div", "sg-abajo"), ds = document.body.dataset, de = app.drawn;
  // Primero en la página: lo que se trae se sigue encontrando por su id.
  c.raiz.append(abajo);
  // En el ensayo, en el stand y en la demo, lo que sigue es lo suyo, y se dice que fue un ejemplo.
  const propia = ds.stand === "1" ? "#stand-fin" : ds.ensayo === "1" ? "#ensayo-fin" : ds.demo === "1" && r.vistos.length >= (de?.winners.length ?? 0) ? ".demo-fin" : null;
  if (propia) {
    const suyo = document.querySelector(propia);
    traer(c, abajo, [...(suyo?.querySelectorAll(":scope > .row, :scope > .hero-ctas, :scope > .hero-terminos, :scope > #stand-salir") ?? [])]);
    c.raiz.append(nodo("p", "sg-nota", t(ds.stand === "1" ? "standBanda" : ds.ensayo === "1" ? "ensFinT" : "demoBanner")));
  } else {
    if (op.ultimo) {
      // Quedan todos por ver juntos: compartir y lo demás van después, con todos a la vista.
      const ver = boton("primary", "equipos", "sg-ver-todos");
      ver.textContent = ts("verTodos");
      ver.addEventListener("click", op.ultimo);
      abajo.append(ver);
    } else {
      // En un Amigo secreto, Más trae una sola cosa: va a la vista.
      const fila = $("again-acciones"), mas = c.raiz.classList.contains("sg-amigo") ? null : $("mas-resultado"), dentro = mas?.querySelector<HTMLElement>(".row") ?? null;
      traer(c, abajo, [fila]);
      if (r.noEsta && c.raiz.classList.contains("sg-gano")) abajo.append(botonNoEsta(r.recien, r.noEsta));
      if (!mas) traer(c, abajo, [$("btn-whatsapp")]);
      if (mas && dentro) {
        traer(c, abajo, [mas]);
        traer(c, dentro, [$("btn-otro-juego"), $("btn-whatsapp")]);
      }
      const sigue = $("btn-again-sin");
      if (sigue && op.premioQueSigue && seOfrece(sigue)) {
        const cosa = nodo("span", "sg-cosa");
        dibujar(cosa, premioSvg(cualPremio(op.premioQueSigue, getLang())));
        const cual = nodo("small", "sg-cual", ts("cual", { n: r.vistos.length + 1, total: de?.winners.length ?? 0 }));
        sigue.prepend(cosa);
        sigue.append(" ", cual);
        c.soltar.push(() => {
          cosa.remove();
          cual.remove();
          sigue.normalize();
          // El espacio que lo separaba.
          if (sigue.lastChild instanceof Text) sigue.lastChild.data = sigue.lastChild.data.trimEnd();
        });
      }
    }
  }
  // Lo que cambia la página de abajo (otro premio, otra lista, otro juego) cierra la escena. Siguiente premio la deja hasta que
  // la tapan los cuadritos, y la pantalla completa sigue puesta.
  const antes = (e: Event): void => {
    const b = (e.target as Element | null)?.closest("button, a");
    if (!b) return;
    if (b.id === "btn-again-sin" && r.volverA.id === "btn-again-sin") {
      avisarMomento("sigue");
      marcarSiguienteEnGrande();
      return;
    }
    if (["btn-otro-juego", "btn-again-nueva", "btn-again-sin", "btn-pasar-oficial"].includes(b.id)) c.cerrar();
    else queueMicrotask(() => {
      if (app.drawn !== de) c.cerrar();
    });
  };
  abajo.addEventListener("click", antes, true);
}

/** Cerrar, el logo de quien organiza, la línea de la grabación, el teclado y la pantalla completa: igual en las dos escenas. */
function vestir(c: Capa, r: ResultadoParaVer): { enDuda: () => boolean } {
  const x = boton("sg-x", "cerrar");
  nombrar(x, ts("volver"));
  x.dataset.cerrar = "";
  const cerrar = (): void => {
    c.cerrar();
    avisarMomento("fuera");
    if (r.volverA.isConnected && r.volverA.offsetParent !== null) r.volverA.focus();
  };
  x.addEventListener("click", cerrar);
  const linea = nodo("p", "pantalla-grab sg-grab");
  linea.hidden = true;
  c.raiz.append(x, linea);
  const grabacion = seguirLaGrabacion(c.raiz, () => undefined);
  const logo = piezaEnGrande(innerWidth <= 700 ? "ganoCel" : "gano", () => undefined, { tope: () => Math.max(28, innerHeight * 0.07) });
  if (logo) {
    const sitio = nodo("div", "sg-logo");
    sitio.append(logo);
    c.raiz.append(sitio);
  }
  const tecla = (e: KeyboardEvent): void => {
    if (e.key === "Escape" && !document.querySelector("dialog[open], .modal-back")) cerrar();
  };
  let estuvo = !!document.fullscreenElement;
  const pantalla = (): void => {
    if (document.fullscreenElement) estuvo = true;
    // Escape sale primero de la pantalla completa: con la tira de juegos abierta, quien ganó se queda.
    else if (estuvo && !cerrarTira()) cerrar();
  };
  addEventListener("keydown", tecla);
  document.addEventListener("fullscreenchange", pantalla);
  c.soltar.push(() => {
    grabacion.soltar();
    removeEventListener("keydown", tecla);
    document.removeEventListener("fullscreenchange", pantalla);
  });
  c.conResultado = true;
  c.raiz.classList.add("sg-lista");
  c.raiz.focus({ preventScroll: true });
  return grabacion;
}

/** El QR para comprobarlo: en la placa o, en el celular parado, arriba. Un toque lo agranda. */
function ponerElQr(c: Capa, r: ResultadoParaVer, enDuda: () => boolean): void {
  const b = boton("sg-qr"), img = nodo("img"), letra = nodo("span", "sg-qr-letra"), sinSello = sinSelloAhora(app.frozen);
  // Sin sello no se puede comprobar, y lo dice con las mismas palabras de siempre.
  const invita = sinSello ? t(claveDelSello("qrEnGrande", true)) : "", entre = c.raiz.classList.contains("sg-gano") ? c.raiz.dataset.entre : "";
  if (entre) letra.append(nodo("small", "", entre));
  letra.append(nodo("b", "", invita || ts("comprobalo")));
  b.classList.add("pantalla-qr");
  img.alt = "";
  b.setAttribute("aria-label", invita || ts("agrandar"));
  b.setAttribute("aria-expanded", "false");
  b.append(img, letra);
  b.hidden = true;
  c.raiz.append(b);
  let enlace = "", vuelta = 0;
  const lado = (): number => (b.classList.contains("sg-grande") ? Math.round(Math.min(innerWidth * 0.78, innerHeight * 0.72)) : Math.round(img.parentElement?.clientHeight || 120));
  const pintar = async (): Promise<boolean> => {
    if (!enlace) return false;
    b.hidden = false;
    // Con módulos enteros y a su medida: achicado por el navegador no lo lee ningún celular.
    return pintarQrDelComprobante(img, enlace, Math.max(96, lado()));
  };
  const poner = async (link: string): Promise<void> => {
    const mia = ++vuelta, sigue = (): boolean => mia === vuelta && c.raiz.isConnected && !enDuda();
    const { ahora, despues } = await enlaceParaElQr(link, link && r.corto ? acortar(link) : null, ESPERA_CORTO_MS);
    if (!ahora || !sigue()) return;
    enlace = ahora;
    if (!(await pintar())) b.hidden = true;
    const corto = await despues;
    if (corto && sigue()) {
      enlace = corto;
      await pintar();
    }
  };
  b.addEventListener("click", () => {
    const grande = b.classList.toggle("sg-grande");
    b.setAttribute("aria-expanded", String(grande));
    b.setAttribute("aria-label", grande ? ts("achicar") : invita || ts("agrandar"));
    void pintar();
  });
  const medir = c.medir;
  c.medir = () => {
    medir();
    void pintar();
  };
  const nuevo = (e: Event): void => {
    const link = (e as CustomEvent<string>).detail;
    if (link) void poner(link);
  };
  document.addEventListener("tinkazo:comprobante", nuevo);
  c.soltar.push(() => document.removeEventListener("tinkazo:comprobante", nuevo));
  void r.enlace.then(poner, () => undefined);
}

function ganadoresDe(s: ShowQueEmpieza, lugares: readonly number[]): Ganador[] {
  const g = gentioDe(s.nombres);
  const deAhora = [...lugares].sort((a, b) => a - b).map((k): Ganador => {
    const linea = s.nombres[app.drawn?.winners[k] ?? -1] ?? "";
    return { nombre: g.persona(linea), clave: g.clave(linea), premio: s.stand ? "" : premioDe(s, k), lugar: k, ...(previos ? { enLugarDe: previos.falto } : {}) };
  });
  // Quienes ya habían ganado cuando alguien no estaba: su lugar es del sorteo anterior, y desde acá no se tocan.
  return [...(previos?.ganadores ?? []).map((p) => ({ ...p, lugar: -1 })), ...deAhora];
}

/** El personaje de un nombre del show o, para la escena fija de las capturas, el de su nombre a secas. */
const claveDe = (nombre: string): Clave | null => gentio?.g.clave(nombre) ?? clave(nombre);

/** La escena fija (`?pose=`) no pasa por `draw.ts`: quiénes y cuántos salen de lo que dejó puesto. */
const deLaEscenaFija = (): ShowQueEmpieza | null =>
  app.frozen && app.drawn
    ? { nombres: app.frozen.names, ganadores: app.drawn.winners, premio: app.frozen.prize, vistos: [], total: app.drawn.winners.length, turnos: false, stand: false }
    : null;

export function montarElShow(): void {
  onLangChange(() => capa?.medir());
  ponerCaraDelShow({
    figura: (nombre, lado) => figuraDe(claveDe(nombre), lado),
    retrato: (nombre, lado) => retratoDe(claveDe(nombre), lado),
    mundoListo: () => document.querySelector(".game-card")?.classList.add("sg-con-mundo"),
    arranca() {
      avisarMomento("corre");
      prepararElFinal();
    },
    corona(a: AlCoronar) {
      const s = show ?? deLaEscenaFija();
      if (!s || (capa && !capa.conResultado)) return;
      avisarMomento("golpe", { nombres: s.ganadores.map((i) => s.nombres[i] ?? ""), ...(s.lugar !== undefined ? { lugar: s.lugar } : {}) });
      const [unico] = s.ganadores;
      if (s.ganadores.length === 1 && unico !== undefined) abrirGano(s, unico, a);
      else {
        const g = gentioDe(s.nombres);
        abrirTodos(s, s.ganadores.map((i, k): Ganador => ({ nombre: g.persona(s.nombres[i] ?? ""), clave: g.clave(s.nombres[i] ?? ""), premio: s.turnos || s.stand ? "" : premioDe(s, k), lugar: k })), null).medir();
      }
    },
    tapaElJuego: () => performance.now() >= tapaDesde,
  });

  ponerPantallaDelShow({
    tarjeta(el, premio) {
      // Hasta que el mundo en 3D está, sus colores: la misma imagen que tenía de fondo la herramienta, que ya bajó.
      const juego = el.dataset.juego as Game;
      if (SELECTOR.includes(juego)) el.style.setProperty("--gc-img", `url("/juegos/portada/${juego}.webp")`);
      const lugar = el.querySelector(".gc-premio:not(.gc-orden)");
      if (lugar && premio) {
        const cosa = nodo("i", "sg-cosa");
        dibujar(cosa, premioSvg(cualPremio(premio, getLang())));
        lugar.prepend(cosa);
      }
      if (el.classList.contains("sg-entra")) return;
      el.classList.add("sg-entra");
      avisarMomento("entra");
      // La tarjeta ya está y su tiempo corre: se deja ver cuando la pantalla está cerrada.
      el.style.visibility = "hidden";
      const vieja = capa;
      void pasarEnCuadritos(() => {
        el.style.visibility = "";
        vieja?.cerrar(false);
        el.querySelector<HTMLButtonElement>(".gc-saltar")?.focus({ preventScroll: true });
      });
    },
    empieza(s) {
      show = s;
      gentioDe(s.nombres);
    },
    termina() {
      show = null;
      // El resultado se pide en el mismo paso. Si nadie lo pide (una repetición, el celular de quien mira), la escena se va.
      queueMicrotask(() => {
        if (capa && !capa.conResultado) capa.cerrar(false);
      });
    },
    resultado(s, r) {
      const linea = app.drawn?.winners[r.recien];
      if (linea === undefined) return false;
      const nombres = s.nombres, este: ShowQueEmpieza = { ...s, vistos: r.vistos };
      const todos = ganadoresDe(este, r.vistos), faltan = r.vistos.length < s.total;
      const unoSolo = s.lugar !== undefined || s.total === 1;
      const verTodos = (): void => {
        void pasarEnCuadritos(() => {
          const c = abrirTodos(este, todos, r);
          const { enDuda } = vestir(c, r);
          ponerLosBotones(c, r, { ultimo: null, premioQueSigue: "" });
          if (hayQueComprobar()) ponerElQr(c, r, enDuda);
          c.medir();
          avisarMomento("ganaron", { nombres: todos.map((g) => g.nombre) });
        });
      };
      if (!unoSolo) {
        const c = enCurso() ?? abrirTodos(este, todos, r);
        const { enDuda } = vestir(c, r);
        ponerLosBotones(c, r, { ultimo: null, premioQueSigue: "" });
        if (hayQueComprobar()) ponerElQr(c, r, enDuda);
        c.medir();
        avisarMomento("ganaron", { nombres: todos.map((g) => g.nombre) });
        return true;
      }
      const c = enCurso() ?? abrirGano({ ...este, lugar: r.recien + 1 }, linea, { desde: null, hace: quieto() || sinShow() ? Infinity : 0 });
      const { enDuda } = vestir(c, r);
      const sigue = lugarDelProximoShow(s.total, r.vistos.length, s.premio);
      ponerLosBotones(c, r, { ultimo: !faltan && todos.length > 1 ? verTodos : null, premioQueSigue: sigue === null ? "" : premioDe(s, sigue) });
      if (!faltan && hayQueComprobar()) ponerElQr(c, r, enDuda);
      const siguiente = $("btn-again-sin");
      if (faltan && seOfrece(siguiente) && c.raiz.contains(siguiente)) {
        const porVer = ordenDeMuestra(s.total, s.premio).slice(r.vistos.length);
        ponerLoQueSigue(c, { faltan: porVer.map((k) => premioSellado(s.premio, k)), gente: { quedan: nombres.length - r.vistos.length, todos: nombres.length }, sigue: siguiente });
      }
      avisarMomento("gano", { nombres: [nombres[linea] ?? ""], lugar: r.recien + 1 });
      return true;
    },
    noEstaba(quien) {
      if (!quien) {
        previos = null;
        return;
      }
      const { drawn, frozen } = app;
      if (!drawn || !frozen) return;
      const s = { nombres: paraMostrar(frozen.names), ganadores: drawn.winners, premio: frozen.prize, vistos: [], total: drawn.winners.length, turnos: false, stand: false };
      previos = { falto: quien.nombre, ganadores: ganadoresDe(s, drawn.winners.map((_, k) => k)).filter((g) => g.nombre !== quien.nombre) };
    },
    amigo(volverA) {
      const { frozen } = app, tarjetas = $("winner-cards");
      if (!frozen || !tarjetas) return false;
      const nombres = paraMostrar(frozen.names), g = gentioDe(nombres);
      tarjetas.querySelectorAll(".amigo-lista > li").forEach((li, i) => {
        const cara = nodo("span", "sg-quien");
        dibujar(cara, figuraSvg(g.clave(nombres[i] ?? ""), "chico"));
        li.prepend(cara);
      });
      const c = abrirCapa("sg-todos sg-amigo"), titulo = nodo("h2", "sg-titulo", t("amigoResultadoT"));
      titulo.id = "sg-titulo";
      c.raiz.setAttribute("aria-labelledby", titulo.id);
      c.raiz.append(titulo);
      // La lista es la de la página, con su Mandar en cada persona: dice a quién le falta su enlace y nunca a quién le toca quién.
      traer(c, c.raiz, [tarjetas, $("amigo-aviso")]);
      const r: ResultadoParaVer = { enlace: Promise.resolve(""), corto: false, volverA, vistos: [], recien: 0, noEsta: null };
      vestir(c, r);
      ponerLosBotones(c, r, { ultimo: null, premioQueSigue: "" });
      c.medir = () => c.raiz.style.setProperty("--sg-alto", `${Math.round(Math.max(innerHeight <= 520 ? 46 : 54, innerHeight * 0.07))}px`);
      c.medir();
      avisarMomento("ganaron");
      return true;
    },
  });
}

/** La escena que abrió el golpe de este show y todavía no tiene el resultado. */
const enCurso = (): Capa | null => (capa && !capa.conResultado ? capa : null);
const sinShow = (): boolean => new URLSearchParams(location.search).has("instant");
/** Un ejemplo (la demo, el ensayo, el stand) no se graba: no hay nada que comprobar y no lleva QR. */
const hayQueComprobar = (): boolean => app.frozen !== null && !sinGrabar();
