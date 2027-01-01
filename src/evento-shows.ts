import { alGastarse, plazoALaVista, type Plazo } from "./a-la-vista";
import { conTodosSusEstilos } from "./carga-con-salida";
import { getLang } from "./idioma";
import { avanzaElShow, empiezaElShow, seCayoSiempre, terminaElShow } from "./shows-sin-final";
import { anotarQueVioElShow, yaVioElShow } from "./shows-vistos";
import type { SorteoAVer } from "./ui/reproducir-show";
import { abrirElSonido, cerrarElSonido } from "./video-camino";
import { loVioAlSortear } from "./visto-al-sortear";

/**
 * La página de un evento también es su show (docs/ux.md, Un enlace para todo el evento). Quién ganó se descubre viendo el show de cada
 * sorteo. El primero que esta persona no vio en este aparato arranca solo. Al terminar, quién ganó queda en su tarjeta y la tecla de la
 * página es Ver el que sigue. Lo que se vio queda anotado (`shows-vistos.ts`).
 *
 * Acá no se sabe quién ganó ni se escribe: eso lo hace la página (`evento.ts`), que pregunta qué sorteos siguen callados.
 */

/** Lo que el show necesita de la página. */
export interface LoDelEvento {
  /** Los que esta persona todavía no vio y ya se pueden ver, por su lugar en el enlace. */
  porVer(): readonly number[];
  /** Ya vio alguno: la tecla dice Ver el que sigue. */
  vioAlguno(): boolean;
  clave(i: number): string;
  /** Su show, cuando baja lo que hace falta para armarlo. `null` si ese sorteo no se puede jugar. */
  show(i: number): Promise<SorteoAVer | null>;
  /** Si con esa lista hay otro sorteo que no está en el enlace, cómo se dice. */
  otroSorteo(i: number): Promise<(() => string) | null>;
  tarjeta(i: number): HTMLElement | null;
  pintar(): void;
}

/**
 * Lo que un show le avisa a la página mientras corre. Si al cerrarlo antes de tiempo sigue en chico, lo hace en el lugar que se le da, y la
 * tarjeta ofrece Volver al show. Si el que lo muestra no sabe seguir, no avisa nada: ahí terminó, y lo que se ofrece es verlo.
 */
interface Pagina {
  /** Alguien lo tocó: va en pantalla completa. */
  readonly pedida: boolean;
  /** Con todo listo y la página todavía a la vista. */
  antes(): Promise<void>;
  /** Se entra con la sala a mitad del show: algo lo tapa mientras el juego llega a donde va, hasta `alAbrir`. */
  alTapar(): void;
  alAbrir(): void;
  alAchicar(volver: () => void): HTMLElement;
  alVolver(): void;
  alDibujar(): void;
  alCoronar(): void;
}
type Reproducir = (sorteos: readonly SorteoAVer[], sonido: AudioContext | null, llegaEn: number, pagina: Pagina) => Promise<boolean>;
type VerSolo = (show: SorteoAVer, pagina: Pagina) => Promise<boolean>;

const DICE = {
  ver: ["Ver el show", "Watch the show"],
  viene: ["Preparando el show", "Getting the show ready"],
  volver: ["Volver al show", "Back to the show"],
  sigue: ["Ver el que sigue", "Watch the next one"],
  falto: ["No se abrió. Tocá otra vez", "It didn't open. Tap again"],
  quien: ["Ver quién ganó", "See who won"],
} as const;
type Dice = keyof typeof DICE;
const decirlo = (que: Dice): string => DICE[que][getLang() === "es" ? 0 : 1];

/** Lo más que se espera a un show con la página a la vista, con todo lo que baja: el que arranca solo, y el que alguien pidió. */
const LLEGA_SOLO_EN_MS = 20_000, LLEGA_EN_MS = 60_000;
/** Lo más que el show espera a saber si con esa lista hay otro sorteo, y lo que se deja para leerlo. Lo mismo que en Comprobar. */
const ANTES_DEL_SHOW_MS = 5000, SE_LEE_MS = 4000;

/** `?instant=1` dice todo de una: vale para los controles automáticos y para el sitio armado en esta compu, y para nadie más. */
export const seSalteaElShow = (automatico: boolean, donde: string): boolean => automatico || ["localhost", "127.0.0.1"].includes(donde);
const trajoLaMarca = (): boolean => new URLSearchParams(location.search).get("instant") === "1";
const vale = (): boolean => seSalteaElShow(navigator.webdriver, location.hostname);
const sinEsperarElShow = (): boolean => trajoLaMarca() && vale();
/** La dirección trae esa marca y no vale: con ella puesta el show tampoco se vería, así que la página se abre de nuevo sin ella. */
export const sobraLaMarca = (): boolean => trajoLaMarca() && !vale();

export interface ShowsDelEvento {
  /** El botón de una tarjeta que todavía no dice quién ganó. */
  boton(i: number): string;
  /** Después de escribir las tarjetas de nuevo: el show en chico vuelve a la suya, y la tecla de la página dice lo que toca. */
  acomodar(): void;
  /** Guarda dónde estaba el foco antes de escribir las tarjetas de nuevo, y devuelve cómo ponerlo otra vez. */
  guardarElFoco(): () => void;
  /** Baja el show mientras se comprueba el sorteo, así arranca apenas se puede. */
  adelantar(clave: string, nombres: readonly string[]): void;
  /** El primero que falta ver arranca solo, una vez por página. Con menos movimiento va en el mundo quieto, como el de cualquier sorteo. Si se llevó la pestaña más de una vez, no: lo ofrece su tarjeta. */
  arrancar(): void;
}

/**
 * El show en marcha. `pedido`: alguien lo tocó, también si arrancó solo y todavía no llegaba. `sonido`: el de ese toque, hasta que el show lo
 * toma. `tomarlo`: cómo dárselo a uno que ya está arrancando. `otro`: lo que hay que saber de esa lista antes del show, que lo espera hasta `plazo`.
 */
interface EnMarcha { readonly i: number; readonly otro: Promise<(() => string) | null>; readonly plazo: Plazo; volver: (() => void) | null; cuenta: number; pedido: boolean; sonido: AudioContext | null; tomarlo: ((s: AudioContext) => void) | null }

/** `solo`: nadie lo tocó. `cuenta`: sin el show, con tres, dos, uno en su tarjeta. */
type Como = "solo" | "pedido" | "cuenta";

export function losShowsDelEvento(ev: LoDelEvento, lista: HTMLElement, tecla: HTMLButtonElement): ShowsDelEvento {
  let corre: EnMarcha | null = null;
  let hueco: HTMLElement | null = null, arranco = false;
  /** Los que se pidieron con un toque y no se abrieron, y cuántas veces cada uno se fue sin decir quién ganó: lo cerraron, o se colgó. */
  const noAbrio = new Set<string>(), seFue = new Map<string, number>();
  /** Quién ganó no se dice solo: queda Ver quién ganó, para quien elija saberlo sin el show. Con el que se abre, desde la segunda vez. */
  const conSalida = (clave: string): boolean => noAbrio.has(clave) || (seFue.get(clave) ?? 0) > 1 || seCayoSiempre(clave);
  /** El último que se dejó sin saber quién ganó, y el último que se vio entero. */
  let dejado = -1, visto = -1;

  const que = (i: number): Dice => (corre?.i === i ? (corre.volver ? "volver" : "viene") : noAbrio.has(ev.clave(i)) ? "falto" : "ver");
  const texto = (i: number): string => (corre?.i === i && corre.cuenta > 0 ? String(corre.cuenta) : decirlo(que(i)));
  /**
   * Cuál abre la tecla de la página: el que está en marcha, el que se acaba de dejar a la mitad o el que sigue al último que se vio. El que
   * se dejó no se queda con la tecla después de ver otro: en su tarjeta sigue Ver el show.
   */
  const elQueToca = (): number | undefined => {
    const faltan = ev.porVer();
    return corre?.i ?? faltan.find((i) => i === dejado) ?? faltan.find((i) => i > visto) ?? faltan[0];
  };
  const marcar = (boton: HTMLElement, i: number): void => {
    if (que(i) === "viene" && !corre?.cuenta) boton.setAttribute("aria-busy", "true");
    else boton.removeAttribute("aria-busy");
  };
  const decir = (): void => {
    // Mientras uno está en marcha los otros esperan (`sitio/evento.css`), y el suyo sigue a la vista, diciendo en qué está.
    for (const t of lista.querySelectorAll("[data-corre]")) t.removeAttribute("data-corre");
    if (corre) ev.tarjeta(corre.i)?.setAttribute("data-corre", "");
    for (const boton of lista.querySelectorAll<HTMLElement>("[data-ver]")) {
      const i = Number(boton.dataset.ver);
      boton.textContent = texto(i);
      marcar(boton, i);
    }
    for (const boton of lista.querySelectorAll<HTMLElement>("[data-ver], [data-decir]")) {
      if (corre && Number(boton.dataset.ver) !== corre.i) boton.setAttribute("aria-disabled", "true");
      else boton.removeAttribute("aria-disabled");
    }
    const i = elQueToca();
    tecla.hidden = i === undefined;
    if (i === undefined) return;
    // Que no se abrió lo dice su tarjeta. En la del que se dejó, Ver el que sigue sería otro.
    const dice = que(i) === "falto" ? "ver" : que(i);
    (tecla.querySelector("span") ?? tecla).textContent = dice !== "ver" ? texto(i) : decirlo(ev.vioAlguno() && i !== dejado ? "sigue" : "ver");
    marcar(tecla, i);
  };
  /** El premio de esa tarjeta, en grande, delante del juego que se pone al día. */
  let telon: HTMLElement | null = null;
  const sacarElTelon = (): void => {
    telon?.remove();
    telon = null;
  };
  /** Lo que hay que saber antes del show, en su tarjeta. Cuando el show empieza, ya no está. */
  let aviso: HTMLElement | null = null, diceElAviso = (): string => "";
  const ponerElAviso = (i: number): void => {
    if (!aviso) return;
    aviso.textContent = diceElAviso();
    ev.tarjeta(i)?.append(aviso);
    traerALaVista(i, ".ev-antes");
  };
  const sacarElAviso = (): void => {
    aviso?.remove();
    aviso = null;
  };
  const sacarElHueco = (): void => {
    hueco?.remove();
    hueco = null;
  };
  const enfocar = (i: number, donde: string): void => {
    const lugar = ev.tarjeta(i)?.querySelector<HTMLElement>(donde);
    if (lugar && !lugar.matches("button")) lugar.tabIndex = -1;
    lugar?.focus({ preventScroll: true });
  };
  /** La tarjeta queda a la vista, cuando la cara de la página ya la vistió. De una más alta que la pantalla, lo que se fue a mostrar. */
  const traerALaVista = (i: number, donde: string): void => void setTimeout(() => {
    enfocar(i, donde);
    const tarjeta = ev.tarjeta(i), entra = !tarjeta || tarjeta.offsetHeight < innerHeight;
    (entra ? tarjeta : (hueco ?? tarjeta.querySelector(donde) ?? tarjeta))?.scrollIntoView({ block: "center", behavior: "instant" });
  });

  const pagina = (este: EnMarcha): Pagina => ({
    get pedida() { return este.pedido; },
    async antes() {
      // El plazo corta la espera y no lo que ya se sabe. Si ya está a la vista, se leyó en el intento de recién.
      const dice = await este.plazo.dentro(este.otro, null);
      if (!dice || aviso) return;
      diceElAviso = dice;
      aviso = document.createElement("p");
      aviso.className = "ev-antes";
      ponerElAviso(este.i);
      await alGastarse(plazoALaVista(SE_LEE_MS));
    },
    alTapar() {
      sacarElAviso();
      sacarElTelon();
      telon = document.createElement("div");
      telon.className = "ev-telon";
      telon.setAttribute("aria-hidden", "true");
      const premio = ev.tarjeta(este.i)?.querySelector(".s-ganadores")?.cloneNode(true);
      if (premio) telon.append(premio);
      document.body.append(telon);
    },
    alAbrir() {
      sacarElAviso();
      sacarElTelon();
    },
    alAchicar(volver) {
      este.volver = volver;
      sacarElTelon();
      sacarElHueco();
      hueco = document.createElement("div");
      hueco.className = "ev-hueco";
      // Tocarlo es lo mismo que el botón, que es el que se lee y se alcanza con el teclado.
      hueco.setAttribute("aria-hidden", "true");
      hueco.addEventListener("click", volver);
      ev.tarjeta(este.i)?.prepend(hueco);
      decir();
      traerALaVista(este.i, "[data-ver]");
      // Con el show en su tarjeta alcanza con una de las dos (`sitio/evento.css`): si la que quedó es la de la página, el foco va a esa.
      setTimeout(() => document.activeElement === document.body && tecla.focus({ preventScroll: true }));
      return hueco;
    },
    alVolver() {
      este.volver = null;
      sacarElHueco();
      decir();
    },
    alDibujar: avanzaElShow,
    alCoronar: () => terminaElShow(ev.clave(este.i), true),
  });

  /** Tres, dos, uno en su tarjeta, y quién ganó sale ahí, donde esperaba su premio. */
  const contar = async (este: EnMarcha): Promise<void> => {
    traerALaVista(este.i, "[data-ver]");
    for (este.cuenta = 3; este.cuenta > 0; este.cuenta--) {
      decir();
      await new Promise((ya) => setTimeout(ya, 1000));
    }
  };

  /** Alguien lo tocó. El iPhone deja sonar solo lo que se abrió adentro del toque, y lo demás todavía tiene que bajar. */
  const pedir = (este: EnMarcha): void => {
    este.pedido = true;
    este.sonido = abrirElSonido();
    void este.sonido?.resume().catch(() => undefined);
    if (!este.sonido || !este.tomarlo) return;
    este.tomarlo(este.sonido);
    este.sonido = null;
  };
  /** Trae el show y lo muestra. Falla si no llegó: con la red colgada nada avisa, y se deja de esperar igual. */
  const mostrar = async (este: EnMarcha): Promise<boolean> => {
    const solo = plazoALaVista(LLEGA_SOLO_EN_MS), plazo = plazoALaVista(LLEGA_EN_MS);
    const llego = async <T>(que: Promise<T | null>): Promise<T> => {
      let ya = este.pedido ? null : await solo.dentro(que, null);
      // Si lo tocaron mientras bajaba, tiene el tiempo de uno pedido.
      if (ya === null && este.pedido) ya = await plazo.dentro(que, null);
      if (ya === null) throw new Error("El show no llegó");
      return ya;
    };
    const show = await llego(ev.show(este.i));
    // Lo que muestra el show llega antes de decidir si arranca solo: un toque dado mientras baja ya es de uno pedido, con su sonido.
    const muestra = await llego(conTodosSusEstilos(import("./ui/reproducir-show"))), { usarElDelToque } = await llego(import("./sound"));
    if (!este.pedido) {
      este.tomarlo = usarElDelToque;
      const verSolo: VerSolo = (await llego(conTodosSusEstilos(import("./mirar-sorteo")))).verElShow;
      // Este sorteo ya terminó: arranca solo y dice que es una repetición.
      const vio = este.pedido ? null : await verSolo(show, pagina(este)).catch((e: unknown) => {
        // Lo tocaron mientras llegaba: sigue como los que se piden.
        if (este.pedido) return null;
        throw e;
      });
      este.tomarlo = null;
      if (vio !== null) return vio;
    }
    const reproducir: Reproducir = muestra.reproducir, { sonido } = este;
    este.sonido = null;
    return reproducir([show], sonido, plazo.queda(), pagina(este));
  };

  /** Muestra el show de un sorteo. Quién ganó se dice recién si se vio, o si la persona eligió saberlo sin él. */
  async function ver(i: number, como: Como): Promise<void> {
    if (corre) return;
    // Se pregunta mientras el show baja, así no lo demora.
    const otro = como === "cuenta" ? Promise.resolve(null) : ev.otroSorteo(i).catch(() => null), plazo = plazoALaVista(ANTES_DEL_SHOW_MS);
    const este: EnMarcha = (corre = { i, otro, plazo, volver: null, cuenta: 0, pedido: como !== "solo", sonido: null, tomarlo: null }), clave = ev.clave(i);
    if (como === "pedido") pedir(este);
    if (como !== "cuenta") empiezaElShow(clave);
    document.body.dataset.evShow = "";
    decir();
    let vio = false, llego = true;
    try {
      vio = como === "cuenta" ? (await contar(este), true) : await mostrar(este);
    } catch {
      llego = false;
    }
    // El que el show no tomó: nadie más lo cierra, y el iPhone deja abiertos muy pocos.
    cerrarElSonido(este.sonido);
    terminaElShow(clave, vio);
    sacarElAviso();
    sacarElTelon();
    sacarElHueco();
    corre = null;
    delete document.body.dataset.evShow;
    // Se abrió: lo que falló antes ya no cuenta.
    if (llego) noAbrio.delete(clave);
    if (vio) {
      [dejado, visto] = [-1, i];
      anotarQueVioElShow(clave);
    } else if (llego || este.pedido) {
      dejado = i;
      // Al que arrancó solo y no llegó se lo puede pedir, y no hace falta decir nada. El que se pidió lo dice.
      if (llego) seFue.set(clave, (seFue.get(clave) ?? 0) + 1);
      else noAbrio.add(clave);
    }
    ev.pintar();
    if (!vio) return llego || este.pedido ? traerALaVista(i, "[data-ver]") : undefined;
    setTimeout(() => ev.tarjeta(i)?.classList.add("ev-recien"));
    traerALaVista(i, ".ev-gana");
  }
  const tocar = (i: number | undefined): void => {
    if (!corre) return i === undefined ? undefined : void ver(i, "pedido");
    if (corre.i !== i) return;
    if (corre.volver) corre.volver();
    // Está llegando solo: con el toque ya es uno que se pidió, con su sonido, y si no llega lo dice.
    else if (!corre.pedido) pedir(corre);
  };
  lista.addEventListener("click", (e) => {
    const boton = e.target instanceof Element ? e.target.closest<HTMLElement>("[data-ver], [data-decir]") : null;
    if (boton?.dataset.decir !== undefined) void ver(Number(boton.dataset.decir), "cuenta");
    else if (boton) tocar(Number(boton.dataset.ver));
  });
  tecla.addEventListener("click", () => tocar(elQueToca()));

  return {
    boton: (i) =>
      `<button type="button" class="ghost s-boton vd-show" data-ver="${i}">${texto(i)}</button>` +
      (conSalida(ev.clave(i)) ? `<button type="button" class="ghost s-boton" data-decir="${i}">${decirlo("quien")}</button>` : ""),
    acomodar() {
      if (hueco && corre) ev.tarjeta(corre.i)?.prepend(hueco);
      if (corre) ponerElAviso(corre.i);
      decir();
    },
    guardarElFoco() {
      const donde = document.activeElement, i = donde ? [...lista.children].findIndex((t) => t.contains(donde)) : -1;
      const cual = [".ev-gana", "[data-ver]", "[data-decir]"].find((c) => donde?.matches(c));
      return () => void (i >= 0 && cual && setTimeout(() => document.activeElement === document.body && enfocar(i, cual)));
    },
    adelantar(clave, nombres) {
      if (seCayoSiempre(clave)) return;
      void import("./mirar-sorteo").then((m) => m.adelantarElShow(nombres)).catch(() => undefined);
    },
    arrancar() {
      const [primero] = ev.porVer();
      if (arranco || primero === undefined) return;
      arranco = true;
      if (!seCayoSiempre(ev.clave(primero))) void ver(primero, "solo");
    },
  };
}

/** Quién ganó en ese sorteo se puede escribir: ya lo vio en este aparato, mirando o sorteando, o la página se abrió para un control automático. */
export const yaSePuedeDecir = (clave: string): boolean => sinEsperarElShow() || yaVioElShow(clave) || loVioAlSortear(clave);
