import "./stand.css";
import { abreviados, paraLaTele } from "../../foto/nombres";
import { getLang, t } from "../../i18n";
import { app } from "../../state";
import { enfocarElPrimeroQueSeVe } from "../foco-a-la-vista";
import { pintarQr } from "../qr";
import { CAMBIO_LA_SALA, enlaceDelQr, quienesSeSumaron, quitarDeLaSala, type QuienSeSumo } from "../stand-sala";
import { frenarArranque } from "../stand";
import { laSalaMira } from "../tapa-la-sala";
import type { BotonDelLado, DespuesEnElStand } from "./despues";
import type { Gente } from "./gente";
import { claveDeQuienLlega, leerPersonas } from "./lista";
import { animar, anunciar, boton, decir, enLaCompu, nodo, nombrar, pum, REBOTE } from "./piezas";
import type { Publico } from "./publico";
import { ponerPersona } from "./retratos";
import { llenar } from "./textos";

/**
 * El modo stand adentro del mundo (#773): el mismo lugar que la herramienta. El QR es un cartel del lugar, quien escanea entra a la
 * escena de un salto y con su nombre, y la tecla del borde lleva siempre a lo que sigue. No hay premios ni cuenta.
 *
 * La ronda, la sala y los nombres los llevan los de siempre (`../stand.ts`, `../stand-sala.ts`): acá se toca su mismo botón, que sigue
 * en la página con su id, y se lee cómo quedó. Los nombres vienen de quien pasa: entran siempre como texto y ya pasaron por
 * `../../sala/filtro.ts`. La pantalla para la tele es la misma tarjeta de la sala, con otra cara y con la gente a la vista.
 */
export interface DelStand {
  /** Quienes llegaron con la ronda en marcha, en una línea. Vacío si no hay nadie. */
  quienesEsperan(): string;
  /** `enCamino`: la lista está cerrada y todavía no salió nadie. */
  pintar(sellado: boolean, enCamino: boolean): void;
  soltar(): void;
}

/** Lo que solo dice el stand: baja con él. Lo demás son los textos de siempre. */
const TEXTOS = {
  es: { salio: "Salió", otraVez: "{entro} Tocá otra vez para empezar.", entra: "{nombre} entra en la que sigue", entran: "{n} entran en la que sigue" },
  en: { salio: "Picked", otraVez: "{entro} Tap again to start.", entra: "{nombre} is in the next round", entran: "{n} are in the next round" },
} as const;
const dicho = (clave: keyof (typeof TEXTOS)["es"], datos: Record<string, string | number> = {}): string => llenar(TEXTOS[getLang()][clave], datos);

/** Lo que cambia de Tu gente: quitar a alguien lo saca también de la sala, y el toque que falta empieza una ronda. */
export const CON_LA_GENTE = { sacar: quitarDeLaSala, otraVez: (entro: string): string => dicho("otraVez", { entro }) };

/** Las salidas de siempre del resultado: tocan sus mismos botones. */
const salida = (ico: string, clave: string, id: string): BotonDelLado => ({ id: `mundo-lado-${id}`, ico, dice: t(clave), toca: () => $(id)?.click() });
/** Lo que cambia con la lista cerrada (`despues.ts`): una sola acción, Otra ronda, y nada que guardar, pagar ni mandar. */
export const DESPUES_EN_EL_STAND: DespuesEnElStand = {
  enVezDelPremio: () => dicho("salio"),
  nota: () => t("standBanda"),
  // La ronda arranca sola: la tecla lleva la cuenta, y solo se toca si algo la frenó. Mientras Otra ronda espera, dice lo mismo.
  toca(l) {
    // La persona volvió a la página en pleno show: la tecla lo trae, y mientras tanto nada suelta la ronda.
    if (l.aparte) return { dice: { clave: "showVolver" }, hace: "btn-volver-show" };
    if (l.revelado) return { dice: { clave: "standOtra" }, hace: "stand-otra" };
    if (!app.frozen) return { dice: { texto: t("standArranca").replace("{s}", "3") }, hace: null };
    return { dice: { texto: l.lanzar.texto }, hace: l.lanzar.apagado ? null : "btn-draw" };
  },
  alLado: (l) => l.aparte ? [] : l.revelado
    ? [salida("lapiz", "standCambiarLista", "stand-editar"), ...($("stand-qr")?.hidden === false ? [salida("qr", "standSalaGrande", "stand-qr")] : []), salida("regalo", "standSalir", "stand-salir")]
    : [salida("lapiz", "standCambiarLista", "stand-cambiar")],
};

const $ = <E extends HTMLElement = HTMLElement>(id: string): E | null => document.getElementById(id) as E | null;
const tocar = (id: string): void => $(id)?.click();
const apagado = (id: string): boolean => ($(id) as HTMLButtonElement | null)?.disabled !== false;
/** Lo que dice un botón de siempre. */
const dichoPor = (id: string): string => $(id)?.textContent?.trim() ?? "";
/** El lado con que se pide el QR: se achica o se agranda con la pantalla, y sus módulos quedan nítidos (stand.css). */
const LADO_DEL_QR = 480;
/** Cuánto se ve el nombre de quien llega antes de pasar a quien sigue, y con muchos esperando su turno. */
const TURNO_MS = 1500, TURNO_CORTO_MS = 650;
/** Con más llegadas juntas que estas se nombra a las últimas: a los demás se los ve igual, parados con la gente. */
const EN_FILA = 5;
/** Hasta cuántos de los que esperan van en renglones. */
const RENGLONES = 40;
/** Los tamaños de cada persona en la tele, del más grande al más chico, y el aire entre una y otra. */
const TAMANOS = [260, 220, 190, 160, 132, 108, 88, 70, 56], AIRE = 10;
/** El alto del nombre, que crece con la persona (`.mu-llegaron .mu-n`). */
const debajo = (lado: number): number => Math.max(28, lado * 0.18);

/**
 * El que no entra debajo de su figura baja a otro renglón, medido como salió: en mayúsculas ocupa más. Una palabra nunca se parte: si es
 * más ancha que el lugar se achica un poco su letra, hasta siete décimos. Si ni así, va más corto, sin confundirse con nadie de la lista, y
 * al final el nombre solo.
 */
export function acomodar(lista: HTMLElement): void {
  const todos = [...lista.querySelectorAll<HTMLElement>(".mu-n")];
  paraLaTele(todos.map((x) => x.textContent as string)).forEach((formas, i) => {
    const x = todos[i] as HTMLElement;
    // El navegador redondea lo que mide: por menos de un píxel decía que entraba, y salía con puntos suspensivos. El nombre mide hasta 10 más que su figura (stand.css).
    if (x.scrollWidth <= x.clientWidth && x.clientWidth < (x.parentElement as HTMLElement).clientWidth + 9) return;
    let letra = 1;
    for (const s of formas) {
      x.textContent = s;
      x.classList.toggle("mu-dos", /[ -]/.test(s));
      letra = (x.clientWidth - 7) / (x.scrollWidth - 6);
      if (letra >= 0.7 && x.scrollHeight <= x.clientHeight + 9) break;
    }
    // Ninguna palabra lleva puntos suspensivos: la última que se probó se achica lo que haga falta.
    x.style.setProperty("--k", String(letra));
  });
}

/** Cuánto mide cada persona y cuántas entran en un lugar: todas si se puede, lo más grandes posible. */
export function comoEntran(cuantas: number, ancho: number, alto: number): { lado: number; entran: number } {
  let mejor = { lado: TAMANOS[TAMANOS.length - 1] ?? 56, entran: 1 };
  for (const lado of TAMANOS) {
    const entran = Math.max(0, Math.floor((ancho + AIRE) / (lado + AIRE)) * Math.floor((alto + AIRE) / (lado + debajo(lado) + AIRE)));
    if (entran > 0) mejor = { lado, entran };
    if (entran >= cuantas) break;
  }
  return mejor;
}

export function montarStand(op: {
  hoja: HTMLElement;
  escena: HTMLElement;
  /** Donde está parada la gente: el cartel y lo que se elige van atrás de ella. */
  publicoCaja: HTMLElement;
  cabecera: HTMLElement;
  /** En la cabecera, el cartel del modo va antes de este. */
  antesDe: HTMLElement;
  gente: Gente;
  publico: Publico;
  traer: HTMLButtonElement;
  mover: (pieza: HTMLElement | null, a: HTMLElement, antesDe?: Node | null) => void;
  pedir: () => void;
  /** Se abrió o se cerró la pantalla para la tele, que tapa el lugar. */
  alTapar: () => void;
}): DelStand {
  const fuera = new AbortController(), en = { signal: fuera.signal };
  const sala = $("stand-sala"), abierta = $("sala-abierta"), seccion = $("momento-lista");
  const propios: HTMLElement[] = [];
  const enGrande = (): boolean => sala?.classList.contains("grande") === true;
  op.mover($("stand-banda"), op.cabecera, op.antesDe);

  /* ------------------------------------------------------------- en la escena */
  const lugar = nodo("div", "mu-lugar"), avisos = nodo("div", "mu-avisos"), pared = nodo("div", "mu-pared");
  const cartel = boton("mu-cartel", "", "mundo-stand-qr"), qr = nodo("img");
  qr.alt = "";
  cartel.append(qr, decir(nodo("span", "mu-cartel-t"), "standSalaTitQr"));
  // En grande, con quienes se van sumando. Ahí el código también se toca y queda solo (`../stand-sala.ts`).
  cartel.addEventListener("click", () => tocar("sala-grande"));
  pared.append(cartel);
  lugar.append(avisos, pared);
  op.mover($("sala-error"), avisos);
  op.mover($("sala-deshacer"), avisos);

  // Cuántos salen, y las otras dos maneras de traer gente.
  const fila = nodo("div", "mu-del-stand"), salen = nodo("div", "mu-cont mu-cuantos"), menos = boton("", "menos"), cuantos = nodo("output"), mas = boton("", "mas");
  salen.id = "mundo-stand-salen";
  menos.addEventListener("click", () => tocar("nw-menos"));
  mas.addEventListener("click", () => tocar("nw-mas"));
  salen.append(menos, cuantos, mas);
  const chip = (id: string, ico: string, alTocar: () => void): HTMLButtonElement => {
    const b = boton("mu-chip", ico, id);
    b.append(nodo("span"));
    b.addEventListener("click", alTocar);
    return b;
  };
  const aMano = chip("mundo-stand-a-mano", "lapiz", () => op.gente.abrir()), mostrar = chip("mundo-stand-mostrar", "qr", () => tocar("sala-crear")), revisar = chip("mundo-stand-revisar", "info", () => op.gente.abrir());
  fila.append(salen, aMano, mostrar, revisar);
  op.publicoCaja.before(lugar, fila);
  propios.push(lugar, fila);

  /* ------------------------------------------------------------- en Tu gente */
  const suyas = nodo("div", "mu-suyas"), deBoton = (id: string, ico: string, alTocar: () => void): HTMLButtonElement => {
    const b = boton("mu-boton-2", ico, id);
    b.append(nodo("span"));
    b.addEventListener("click", alTocar);
    suyas.append(b);
    return b;
  };
  const verQr = deBoton("mundo-stand-ver", "qr", () => {
    // En el celular la ventana queda atrás: en el mismo toque se cierra una y se abre la otra.
    void op.gente.ventana.cerrar(true).then(() => tocar("sala-grande"));
  });
  const nueva = deBoton("mundo-stand-nueva", "equipos", () => tocar("sala-nueva"));
  const cerrar = deBoton("mundo-stand-cerrar", "cerrar", () => tocar("sala-cerrar"));
  const mirar = nodo("div", "mu-revisar"), esperan = nodo("div", "mu-esperan-ronda"), titulo = nodo("h3"), renglones = nodo("ul", "mu-renglones");
  op.mover($("sala-revisar"), mirar);
  esperan.append(titulo, renglones);
  const arriba = seccion?.querySelector(".mu-g-arriba");
  arriba?.append(suyas, mirar, esperan);
  propios.push(suyas, mirar, esperan);
  // Escribir a alguien es elegir la lista: la ronda ya no arranca sola.
  arriba?.addEventListener("focusin", (e) => { if ((e.target as Element).id === "mundo-nombre") frenarArranque(); }, en);

  /* ------------------------------------------------------------- para la tele */
  // Tapa la página entera, con la cabecera: cuelga del cuerpo.
  op.mover(sala, document.body);
  const hay = nodo("p", "mu-hay"), llegaron = nodo("ul", "mu-llegaron");
  hay.id = "mundo-stand-hay";
  llegaron.id = "mundo-stand-llegaron";
  hay.setAttribute("aria-live", "polite");
  decir(llegaron, "standSalaListaAria", "aria");
  abierta?.append(hay, llegaron);
  propios.push(hay, llegaron);
  let habia: ReadonlySet<string> | null = null, pintadas = "";
  function pintarLaTele(esperando: readonly QuienSeSumo[]): void {
    if (!enGrande()) {
      pintadas = "";
      return;
    }
    // Lo último primero: quien recién escaneó se busca arriba.
    const todos = [...esperando.map((e) => ({ dice: e.nombre, clave: claveDeQuienLlega(e.nombre) })), ...leerPersonas()].reverse(), n = todos.length;
    const { lado, entran } = comoEntran(n, llegaron.clientWidth, llegaron.clientHeight - 9), sobran = n > entran ? n - entran + 1 : 0, van = todos.slice(0, n - sobran);
    const dice = n === 0 ? t("standSalaVacia") : n === 1 ? t("standSalaCuenta1") : t("standSalaCuentaN"), ahora = JSON.stringify([dice, lado, sobran, van.map((p) => [p.dice, p.clave])]);
    if (ahora === pintadas) return;
    pintadas = ahora;
    const [antes = "", despues = ""] = n === 0 ? [dice] : dice.split(n === 1 ? "1" : "{n}"), numero = nodo("strong", "", String(n));
    hay.replaceChildren(antes, ...(n === 0 ? [] : [numero, despues]));
    llegaron.style.setProperty("--l", `${lado}px`);
    const escritos = abreviados(van.map((p) => p.dice), lado);
    llegaron.replaceChildren(...van.map((p, i) => {
      const li = nodo("li"), fig = nodo("span", "mu-fig");
      fig.setAttribute("aria-hidden", "true");
      ponerPersona(fig, p.clave, { lado });
      li.append(fig, nodo("span", "mu-n", escritos[i]));
      if (habia && !habia.has(p.dice)) void animar(li, [{ transform: "translateY(60px) scale(.3)", opacity: 0 }, { transform: "none", opacity: 1 }], 520, { delay: Math.min(i, 8) * 90, easing: REBOTE });
      return li;
    }), ...(sobran ? [nodo("li", "mu-y-mas", t("standYMas").replace("{n}", String(sobran)))] : []));
    acomodar(llegaron);
    if (habia && habia.size !== n) pum(numero);
    habia = new Set(todos.map((p) => p.dice));
  }
  // Mientras tapa el lugar, lo de atrás no se toca ni se recorre con el teclado, y al cerrarse el foco va a la tecla.
  let tapa = false;
  const alCambiarLaTele = (): void => {
    const si = enGrande();
    if (si === tapa) return;
    tapa = si;
    for (const x of [op.hoja, op.cabecera.closest<HTMLElement>("header")]) x?.toggleAttribute("inert", si);
    document.body.toggleAttribute("data-mundo-tele", si);
    ubicarLosAvisos();
    habia = si ? habia : null;
    op.alTapar();
    if (si) (apagado("sala-empezar") ? $("sala-grande") : $("sala-empezar"))?.focus({ preventScroll: true });
    else if (!app.frozen || app.drawn) queueMicrotask(() => { if (!document.activeElement || document.activeElement === document.body) laTecla()?.focus({ preventScroll: true }); });
  };
  const laTecla = (): HTMLElement | null => [op.traer, $("btn-freeze"), $("mundo-sigue")].find((b): b is HTMLElement => b !== null && !apagado(b.id) && b.closest("[hidden]") === null && b.getClientRects().length > 0) ?? null;
  const ojo = new MutationObserver(alCambiarLaTele);
  if (sala) ojo.observe(sala, { attributeFilter: ["class"] });

  /** Lo que falló y Deshacer van donde se está mirando: en la tele, en Tu gente si está abierta, o en la escena. */
  function ubicarLosAvisos(): void {
    const donde = enGrande() ? sala : op.gente.ventana.abierta() ? arriba : lugar;
    if (donde && avisos.parentElement !== donde) donde.prepend(avisos);
  }

  /* ------------------------------------------------------------- quien llega */
  let vistos = new Set(quienesSeSumaron().map((q) => q.n)), turno = 0;
  const enFila: string[] = [];
  function nombrarAlQueSigue(): void {
    turno = 0;
    const nombre = enFila.shift();
    if (nombre === undefined) return;
    // Con la ronda en marcha o la tele adelante no se lo nombra: ya se lo ve en su lista.
    if (!app.frozen && !laSalaMira()) op.publico.nombrar(nombre);
    turno = window.setTimeout(nombrarAlQueSigue, enFila.length > 1 ? TURNO_CORTO_MS : TURNO_MS);
  }
  function recibir(todos: readonly QuienSeSumo[]): void {
    const nuevos = todos.filter((q) => !vistos.has(q.n));
    vistos = new Set(todos.map((q) => q.n));
    if (!nuevos.length || laSalaMira()) return;
    enFila.push(...nuevos.filter((q) => !q.espera).map((q) => q.nombre));
    enFila.splice(0, Math.max(0, enFila.length - EN_FILA));
    if (nuevos.length === 1) anunciar(nuevos[0]?.nombre ?? "");
    // Primero se pinta a la gente, y después dice su nombre.
    if (!turno && enFila.length) turno = window.setTimeout(nombrarAlQueSigue, 480);
  }

  /* ------------------------------------------------------------- la lista */
  // Cambiar la lista (también desde la escena de quien salió) lleva a la gente, que en el celular está en su ventana.
  let abriendo = 0;
  const llevarALaGente = (intentos = 40): void => {
    clearTimeout(abriendo);
    abriendo = window.setTimeout(() => {
      if (app.frozen || laSalaMira()) return intentos > 0 ? llevarALaGente(intentos - 1) : undefined;
      op.gente.abrir();
    }, 50);
  };
  document.addEventListener("click", (e) => {
    if (e.target instanceof Element && e.target.closest("#stand-editar, #stand-cambiar")) llevarALaGente();
  }, en);
  // La escena de quien salió (`../show/show.ts`) tiene adentro estos botones, y mira si se soltó la ronda antes de que hagan lo suyo.
  // Se cierra primero, con su propia salida: si no, Otra ronda no arranca, porque nada empieza detrás de una ventana abierta.
  document.addEventListener("click", (e) => {
    if (e.target instanceof Element && e.target.closest("[id^='stand-']")) e.target.closest(".sg")?.querySelector<HTMLElement>(".sg-x")?.click();
  }, { ...en, capture: true });
  document.addEventListener(CAMBIO_LA_SALA, op.pedir, en);
  addEventListener("resize", op.pedir, { ...en, passive: true });

  const escribir = (b: HTMLElement, dice: string): void => {
    const p = b.querySelector("span");
    if (p && p.textContent !== dice) p.textContent = dice;
  };
  // La tecla, con menos de dos personas: arma el QR, y si ya está, lo muestra en grande.
  op.traer.dataset.ico = "qr";
  op.traer.addEventListener("click", () => tocar(enlaceDelQr() !== "" ? "sala-grande" : "sala-crear"), en);
  // Al entrar, el foco estaba en el botón del QR de siempre, que acá no se ve: va a la tecla, que hace lo mismo.
  let entrando = [null, document.body, $("sala-crear")].includes(document.activeElement as HTMLElement | null);
  let qrDe = "", esperaban = "";
  function pintar(sellado: boolean, enCamino: boolean): void {
    const enlace = enlaceDelQr(), conQr = enlace !== "", todos = quienesSeSumaron(), esperando = todos.filter((q) => q.espera), n = leerPersonas().length;
    if (enlace !== qrDe) {
      qrDe = enlace;
      if (conQr) void pintarQr(qr, enlace, LADO_DEL_QR);
    }
    lugar.hidden = fila.hidden = sellado;
    // Desde que arranca hasta que salió alguien no se sale del modo: la ronda ya está en marcha.
    const salir = $("stand-salir-banda") as HTMLButtonElement | null;
    if (salir) salir.disabled = enCamino;
    cartel.hidden = !conQr;
    nombrar(cartel, `${t("standSalaQrAlt")}. ${t("standSalaGrande")}`);
    // El contador lee y toca el de siempre: sus topes y lo que recuerda son los mismos.
    salen.hidden = n < 2;
    cuantos.textContent = $("nw-valor")?.parentElement?.textContent?.trim().replace(/\s+/g, " ") ?? "";
    menos.disabled = apagado("nw-menos");
    mas.disabled = apagado("nw-mas");
    nombrar(menos, t("winnersMenos"));
    nombrar(mas, t("winnersMas"));
    const creando = !conQr && apagado("sala-crear"), dice = conQr ? t("standSalaGrande") : creando ? t("standSalaCreando") : dichoPor("sala-crear");
    if (op.traer.textContent !== dice) op.traer.textContent = dice;
    if (creando || (!conQr && $("sala-crear")?.hidden !== false)) op.traer.disabled = true;
    if (entrando) enfocarElPrimeroQueSeVe([op.traer, "#btn-freeze"]);
    entrando = false;
    // En la compu, Tu gente está siempre a la vista. En el celular, desde dos personas la abre cuánta gente hay, al lado de la tecla.
    aMano.hidden = enLaCompu() || n > 1;
    escribir(aMano, t("standAMano"));
    escribir(mostrar, dichoPor("sala-crear"));
    mostrar.hidden = conQr || n < 2;
    const sinCrear = $("sala-crear")?.hidden !== false || apagado("sala-crear");
    mostrar.disabled = sinCrear;
    const porMirar = $("sala-revisar")?.hidden === false && conQr ? ($("sala-revisar-lista")?.childElementCount ?? 0) : 0;
    revisar.hidden = porMirar === 0;
    escribir(revisar, `${t("standSalaRevisarT")}: ${porMirar}`);
    mirar.hidden = !conQr;
    escribir(verQr, t("standSalaGrande"));
    escribir(nueva, t("standSalaNueva"));
    nueva.disabled = apagado("sala-nueva");
    escribir(cerrar, t("standSalaCerrar"));
    suyas.hidden = !conQr;
    pintarLosQueEsperan(esperando);
    alCambiarLaTele();
    ubicarLosAvisos();
    pintarLaTele(esperando);
    recibir(todos);
  }
  function pintarLosQueEsperan(quienes: readonly QuienSeSumo[]): void {
    const dice = quienesEsperan(quienes), ahora = JSON.stringify([dice, quienes.map((q) => q.n)]);
    if (ahora === esperaban) return;
    esperaban = ahora;
    esperan.hidden = quienes.length === 0;
    titulo.textContent = dice;
    renglones.replaceChildren(...quienes.slice(-RENGLONES).reverse().map((q) => {
      const li = nodo("li"), fig = nodo("span", "mu-fig"), x = boton("mu-fuera", "cerrar");
      fig.setAttribute("aria-hidden", "true");
      ponerPersona(fig, claveDeQuienLlega(q.nombre), { lado: 46 });
      x.setAttribute("aria-label", t("standSalaQuitarAria").replace("{nombre}", q.nombre));
      x.addEventListener("click", () => quitarDeLaSala(q.nombre));
      li.append(fig, nodo("span", "mu-nom", q.nombre), x);
      return li;
    }));
  }
  const quienesEsperan = (q: readonly QuienSeSumo[]): string => q.length === 0 ? "" : q.length === 1 ? dicho("entra", { nombre: q[0]?.nombre ?? "" }) : dicho("entran", { n: q.length });

  return {
    quienesEsperan: () => quienesEsperan(quienesSeSumaron().filter((q) => q.espera)),
    pintar,
    soltar() {
      fuera.abort();
      ojo.disconnect();
      clearTimeout(turno);
      clearTimeout(abriendo);
      for (const x of [op.hoja, op.cabecera.closest<HTMLElement>("header")]) x?.removeAttribute("inert");
      document.body.removeAttribute("data-mundo-tele");
      ($("stand-salir-banda") as HTMLButtonElement | null)?.removeAttribute("disabled");
      for (const x of propios) x.remove();
    },
  };
}
