import { conTodosSusEstilos } from "./carga-con-salida";
import { conTope } from "./games/tope-del-3d";
import { getLang } from "./idioma";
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
  tarjeta(i: number): HTMLElement | null;
  pintar(): void;
}

/** Lo que un show le avisa a la página mientras corre. El que se cierra antes de tiempo sigue en chico en el lugar que se le da. */
interface Pagina {
  alAbrir(): void;
  alAchicar(volver: () => void): HTMLElement;
  alVolver(): void;
}
type Reproducir = (sorteos: readonly SorteoAVer[], sonido: AudioContext | null, llegaEn: number, pagina: Pagina) => Promise<boolean>;
type VerSolo = (show: SorteoAVer, pagina: Pagina) => Promise<boolean>;

const DICE = {
  ver: ["Ver el show", "Watch the show"],
  viene: ["Preparando el show", "Getting the show ready"],
  volver: ["Volver al show", "Back to the show"],
  sigue: ["Ver el que sigue", "Watch the next one"],
} as const;
type Dice = keyof typeof DICE;
const decirlo = (que: Dice): string => DICE[que][getLang() === "es" ? 0 : 1];

/** Lo más que se espera a un show, con todo lo que baja. Si se pidió con un toque y no llega, quién ganó sale en su tarjeta con una cuenta. */
const LLEGA_EN_MS = 20_000;

/** Mostrar todo de una, para los controles automáticos (`?instant=1`). */
export const sinEsperarElShow = (): boolean => new URLSearchParams(location.search).get("instant") === "1";
const conMenosMovimiento = (): boolean => matchMedia("(prefers-reduced-motion: reduce)").matches;

export interface ShowsDelEvento {
  /** El botón de una tarjeta que todavía no dice quién ganó. */
  boton(i: number): string;
  /** Después de escribir las tarjetas de nuevo: el show en chico vuelve a la suya, y la tecla de la página dice lo que toca. */
  acomodar(): void;
  /** Guarda dónde estaba el foco antes de escribir las tarjetas de nuevo, y devuelve cómo ponerlo otra vez. */
  guardarElFoco(): () => void;
  /** Baja el show mientras se comprueba el sorteo, así arranca apenas se puede. */
  adelantar(nombres: readonly string[]): void;
  /** El primero que falta ver arranca solo, una vez por página. */
  arrancar(): void;
}

/** El show en marcha. `pedido`: alguien lo tocó, también si arrancó solo y todavía no llegaba. `sonido`: el de ese toque, hasta que el show lo toma. */
interface EnMarcha { readonly i: number; volver: (() => void) | null; cuenta: number; pedido: boolean; sonido: AudioContext | null }

export function losShowsDelEvento(ev: LoDelEvento, lista: HTMLElement, tecla: HTMLButtonElement): ShowsDelEvento {
  let corre: EnMarcha | null = null;
  let hueco: HTMLElement | null = null, arranco = false;
  /** Los que se cerraron antes de que se supiera quién ganó. */
  const aMedias = new Set<string>();
  /** El último que se cerró así, y el último que se vio entero. */
  let dejado = -1, visto = -1;

  const que = (i: number): Dice => (corre?.i === i ? (corre.volver ? "volver" : "viene") : aMedias.has(ev.clave(i)) ? "volver" : "ver");
  const texto = (i: number): string => (corre?.i === i && corre.cuenta > 0 ? String(corre.cuenta) : decirlo(que(i)));
  /**
   * Cuál abre la tecla de la página: el que está en marcha, el que se acaba de dejar a la mitad o el que sigue al último que se vio. El que
   * se dejó no se queda con la tecla después de ver otro: en su tarjeta sigue Volver al show.
   */
  const elQueToca = (): number | undefined => {
    const faltan = ev.porVer();
    return corre?.i ?? faltan.find((i) => i === dejado) ?? faltan.find((i) => i > visto) ?? faltan[0];
  };
  const marcar = (boton: HTMLElement, i: number): void => {
    if (que(i) === "viene") boton.setAttribute("aria-busy", "true");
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
    const i = elQueToca();
    tecla.hidden = i === undefined;
    if (i === undefined) return;
    (tecla.querySelector("span") ?? tecla).textContent = que(i) === "ver" && ev.vioAlguno() ? decirlo("sigue") : texto(i);
    marcar(tecla, i);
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
  /** La tarjeta queda a la vista, cuando la cara de la página ya la vistió. */
  const traerALaVista = (i: number, donde: string): void => void setTimeout(() => {
    enfocar(i, donde);
    ev.tarjeta(i)?.scrollIntoView({ block: "center", behavior: "instant" });
  });

  const pagina = (este: EnMarcha): Pagina => ({
    alAbrir: () => undefined,
    alAchicar(volver) {
      este.volver = volver;
      sacarElHueco();
      hueco = document.createElement("div");
      hueco.className = "ev-hueco";
      // Tocarlo es lo mismo que el botón, que es el que se lee y se alcanza con el teclado.
      hueco.setAttribute("aria-hidden", "true");
      hueco.addEventListener("click", volver);
      ev.tarjeta(este.i)?.prepend(hueco);
      decir();
      traerALaVista(este.i, "[data-ver]");
      return hueco;
    },
    alVolver() {
      este.volver = null;
      sacarElHueco();
      decir();
    },
  });

  /** El show no pudo llegar: tres, dos, uno en su tarjeta, y quién ganó sale ahí. */
  const contar = async (este: EnMarcha): Promise<void> => {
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
  };
  /** Trae el show y lo muestra. Falla si no llegó: con la red colgada nada avisa, y se deja de esperar igual. */
  const mostrar = async (este: EnMarcha): Promise<boolean> => {
    const hasta = performance.now() + LLEGA_EN_MS, queda = (): number => Math.max(0, hasta - performance.now());
    const llego = async <T>(que: Promise<T | null>): Promise<T> => {
      const ya = await conTope(que, queda(), null);
      if (ya === null) throw new Error("El show no llegó");
      return ya;
    };
    const show = await llego(ev.show(este.i));
    if (!este.pedido) {
      const verSolo: VerSolo = (await llego(conTodosSusEstilos(import("./mirar-sorteo")))).verElShow;
      // Este sorteo ya terminó: arranca solo y dice que es una repetición.
      const vio = este.pedido ? null : await verSolo({ ...show, yaPaso: true }, pagina(este)).catch((e: unknown) => {
        // Lo tocaron mientras llegaba: sigue como los que se piden.
        if (este.pedido) return null;
        throw e;
      });
      if (vio !== null) return vio;
    }
    const reproducir: Reproducir = (await llego(conTodosSusEstilos(import("./ui/reproducir-show")))).reproducir, { sonido } = este;
    este.sonido = null;
    return reproducir([show], sonido, queda(), pagina(este));
  };

  /** Muestra el show de un sorteo. `solo`: nadie lo tocó. Quién ganó se dice recién si se vio, y uno cerrado antes ofrece volver. */
  async function ver(i: number, solo: boolean): Promise<void> {
    if (corre) return;
    const este: EnMarcha = (corre = { i, volver: null, cuenta: 0, pedido: false, sonido: null }), clave = ev.clave(i);
    if (!solo) pedir(este);
    document.body.dataset.evShow = "";
    decir();
    let vio = false, llego = true;
    try {
      vio = await mostrar(este);
    } catch {
      llego = false;
    }
    // El que el show no tomó: nadie más lo cierra, y el iPhone deja abiertos muy pocos.
    cerrarElSonido(este.sonido);
    // Al que arrancó solo y no llegó se lo puede pedir. El que se pidió y no llegó no deja a nadie sin saber.
    if (!llego && este.pedido) {
      await contar(este);
      vio = true;
    }
    sacarElHueco();
    corre = null;
    delete document.body.dataset.evShow;
    if (vio) {
      aMedias.delete(clave);
      [dejado, visto] = [-1, i];
      anotarQueVioElShow(clave);
    } else if (llego) {
      aMedias.add(clave);
      dejado = i;
    }
    ev.pintar();
    if (!vio) return llego ? traerALaVista(i, "[data-ver]") : undefined;
    setTimeout(() => ev.tarjeta(i)?.classList.add("ev-recien"));
    traerALaVista(i, ".ev-gana");
  }
  const tocar = (i: number | undefined): void => {
    if (!corre) return i === undefined ? undefined : void ver(i, false);
    if (corre.i !== i) return;
    if (corre.volver) corre.volver();
    // Está llegando solo: con el toque ya es uno que se pidió, con su sonido, y si no llega se revela con su cuenta.
    else if (!corre.pedido) pedir(corre);
  };
  lista.addEventListener("click", (e) => {
    const boton = e.target instanceof Element ? e.target.closest<HTMLElement>("[data-ver]") : null;
    if (boton) tocar(Number(boton.dataset.ver));
  });
  tecla.addEventListener("click", () => tocar(elQueToca()));

  return {
    boton: (i) => `<button type="button" class="ghost s-boton vd-show" data-ver="${i}">${texto(i)}</button>`,
    acomodar() {
      if (hueco && corre) ev.tarjeta(corre.i)?.prepend(hueco);
      decir();
    },
    guardarElFoco() {
      const donde = document.activeElement, i = donde ? [...lista.children].findIndex((t) => t.contains(donde)) : -1;
      const cual = [".ev-gana", "[data-ver]"].find((c) => donde?.matches(c));
      return () => void (i >= 0 && cual && setTimeout(() => document.activeElement === document.body && enfocar(i, cual)));
    },
    adelantar(nombres) {
      if (!conMenosMovimiento()) void import("./mirar-sorteo").then((m) => m.adelantarElShow(nombres)).catch(() => undefined);
    },
    arrancar() {
      const [primero] = ev.porVer();
      // A quien pidió menos movimiento en su aparato no le arranca nada solo: lo abre cuando quiere.
      if (arranco || primero === undefined || conMenosMovimiento()) return;
      arranco = true;
      void ver(primero, true);
    },
  };
}

/** Quién ganó en ese sorteo se puede escribir: ya lo vio en este aparato, mirando o sorteando, o la página se abrió para un control automático. */
export const yaSePuedeDecir = (clave: string): boolean => sinEsperarElShow() || yaVioElShow(clave) || loVioAlSortear(clave);
