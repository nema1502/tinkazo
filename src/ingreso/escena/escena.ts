import "./escena.css";
import { enLoMinimo, vanLosRetratos } from "../../games/tres/gente/aparato";
import { elegirMuneco } from "../../games/tres/gente/a-medida";
import { clave, type Clave } from "../../personajes/clave";
import { seDejaron } from "../../personajes/retrato";
import { figuraSvg } from "../../personajes/svg";
import { archivoDe, ELENCO, primerNombre } from "./elenco-datos";
import { abrirTira, guardarTira, hacerTira, ladoDeLaTira, quietoDe, soltarLienzo, tirasLentas, type Gesto } from "./tira";

/**
 * El escenario de la entrada (#854): el salar con luces de teatro, la llama que recibe y la gente que se turna en el círculo. Es adorno: va
 * con `aria-hidden` y sin foco, y no frena nada. Lo usan la ventana de entrar (`ventana.ts`) y el recibimiento (`src/ui/ventanas/saludo.ts`).
 *
 * Primero lo quieto: cada quien es una imagen de `public/entrada/`, y encima, cuando el motor llega, su gesto. Se mueven dos personas como
 * mucho, la del medio y la que sigue, y al irse sueltan su lienzo. Cada gesto se dibuja una sola vez, y después de que el botón de Google está
 * listo. Con las animaciones apagadas nada se mueve, y en un aparato flojo queda todo quieto, con el brinco al tocar a alguien.
 */

export type HaceLaLlama = "saluda" | "festeja" | "preocupa";
/** De qué se trata el paso, en grande y sin leer. */
export type Cosa = "sobre" | "billetera" | "celular" | "cupon" | { logo: string };

const DE_LA_COSA: Readonly<Record<Exclude<Cosa, object>, string>> = {
  sobre: "/entrada/sobre.webp",
  billetera: "/entrada/billetera.webp",
  celular: "/premios-grandes/celular.webp",
  cupon: "/premios-grandes/entrada.webp",
};

/** Cada cuánto cambia el turno, cuánto tarda, y hasta cuándo saluda el del medio donde nadie se turna. */
export const TURNO_MS = 2700;
const CAMBIA_MS = 640;
const SALUDA_MS = 3200;

/** Los colores del aguayo, sin dorado: ese es solo de quien gana. */
const PAPELITOS = ["#ff5cb3", "#17c3b2", "#8a63e6", "#ff8b3d", "#fff3e2"];

export const sinMovimiento = (): boolean => (typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches) || document.documentElement.dataset.mov === "apagado";
export const esDeNoche = (): boolean => {
  const { theme } = document.documentElement.dataset;
  return theme === "dark" || (theme !== "light" && typeof matchMedia === "function" && matchMedia("(prefers-color-scheme: dark)").matches);
};

/** Un celular al 200 %: el escenario no tiene lugar y no se ve, salvo en Entrando y en el recibimiento (`escena.css`). */
const sinLugar = (): boolean => typeof matchMedia === "function" && matchMedia("(max-width: 300px)").matches;

/** De qué mano saluda alguien: la llama va siempre del otro lado. */
export const saludaConLaDerecha = (de: Clave): boolean => elegirMuneco(de).lado === "izquierda";

function nodo(clase: string, dentro = ""): HTMLElement {
  const e = document.createElement("div");
  e.className = clase;
  e.innerHTML = dentro;
  return e;
}

/** Alguien en el escenario, con el lugar de su dibujo quieto y el de cada gesto. */
class Muneco {
  readonly e = nodo("ent-pj", '<div class="ent-salto"><div class="ent-cuadro ent-quieto"></div><div class="ent-cuadro ent-saluda"></div><div class="ent-cuadro ent-festeja"></div></div>');
  private readonly tiras = new Map<Gesto, HTMLCanvasElement>();
  private readonly pedidas = new Set<Gesto>();
  /** Las que ya se dibujaron, comprimidas: cuando le vuelve a tocar se abren, y no se dibujan de nuevo. */
  private readonly guardadas = new Map<Gesto, Blob>();
  constructor(readonly de: Clave | null) {
    this.hacer("quieto");
  }
  lugar(clase: Gesto | "quieto"): HTMLElement {
    return this.e.querySelector(`.ent-${clase}`) as HTMLElement;
  }
  /** Sin su tira se queda en el dibujo quieto: nunca desaparece. */
  hacer(que: Gesto | "quieto"): void {
    this.e.dataset.hace = que !== "quieto" && this.tiras.has(que) ? que : "quieto";
  }
  tiene = (g: Gesto): boolean => this.tiras.has(g);
  async animar(g: Gesto, lado: number, sigue: () => boolean, deUna = false): Promise<void> {
    if (!this.de || this.tiras.has(g) || this.pedidas.has(g)) return;
    this.pedidas.add(g);
    const hecha = this.guardadas.get(g);
    const tira = await (hecha ? abrirTira(hecha) : hacerTira(this.de, g, lado, () => this.pedidas.has(g) && sigue(), deUna)).catch(() => null);
    // Mientras se dibujaba pudo irse de escena.
    const todavia = this.pedidas.delete(g);
    if (!tira || !todavia) return soltarLienzo(tira);
    this.tiras.set(g, tira);
    this.lugar(g).replaceChildren(tira);
    // El recibimiento dura un momento y no vuelve a nadie.
    if (hecha || deUna) return;
    const b = await guardarTira(tira).catch(() => null);
    if (b) this.guardadas.set(g, b);
  }
  soltar(...cuales: Gesto[]): void {
    for (const g of cuales.length ? cuales : (["saluda", "festeja"] as const)) {
      this.pedidas.delete(g);
      if (this.e.dataset.hace === g) this.hacer("quieto");
      soltarLienzo(this.tiras.get(g) ?? null);
      this.tiras.delete(g);
    }
  }
}

export interface Escena {
  /** El escenario, para poner en la ventana. */
  readonly e: HTMLElement;
  /** Quién está: la gente que se turna, tu personaje (al renovar y al entrar), o la llama sola si no hay internet. */
  poner(quien: "gente" | "sola" | { de: Clave; nombre: string }, llama?: HaceLaLlama): void;
  /** Que se turnen, o que el del medio salude un momento y se quede quieto: nadie escribe con algo saltando al lado. */
  turnarse(si: boolean): void;
  /** Con `true` no se dibuja ningún gesto: lo de Google está bajando, y la máquina es suya. */
  esperar(si: boolean): void;
  cosa(cual: Cosa | null): void;
  brincar(): void;
  /** Los papelitos del recibimiento. */
  festejar(): void;
  soltar(): void;
}

export function crearEscena(): Escena {
  const quieto = sinMovimiento(), hayMotor = vanLosRetratos();
  let lento = enLoMinimo() || seDejaron() || tirasLentas(), espera = false;
  // Donde el escenario no se ve no se baja el motor ni se dibuja a nadie, que ahí compite con lo de Google.
  const escondido = sinLugar(), animados = (): boolean => hayMotor && !quieto && !lento && !escondido;
  const e = nodo("ent-escena", '<div class="ent-tabla"><img class="ent-salar" alt=""><i class="ent-haz ent-haz-i"></i><i class="ent-haz ent-haz-d"></i><i class="ent-haz ent-haz-c"></i><i class="ent-halo"></i><i class="ent-charco"></i><i class="ent-aro"></i><i class="ent-aro"></i><div class="ent-elenco"></div><div class="ent-llama" data-hace="saluda"><div class="ent-brinco"></div></div><div class="ent-cosa"><img alt=""></div><p class="ent-placa"></p><div class="ent-papel"></div></div>');
  e.setAttribute("aria-hidden", "true");
  if (lento) e.dataset.lento = "";
  const q = (c: string): HTMLElement => e.querySelector(c) as HTMLElement;
  const elenco = q(".ent-elenco"), llama = q(".ent-llama"), placa = q(".ent-placa"), salar = q(".ent-salar") as HTMLImageElement, cosaImg = q(".ent-cosa img") as HTMLImageElement;
  /** Una imagen del escenario. Donde no se ve, el navegador la baja recién en el paso que la muestra. */
  const ponerImagen = (img: HTMLImageElement, src: string): void => {
    if (escondido) img.setAttribute("loading", "lazy");
    img.src = src;
  };
  let vivo = true, foco = 0, reloj: ReturnType<typeof setInterval> | undefined, calma: ReturnType<typeof setTimeout> | undefined, girando = false, seTurnan = false, tuyo: Muneco | null = null;

  const ponerElTema = (): void => {
    const src = esDeNoche() ? "/entrada/salar.webp" : "/entrada/salar-light.webp";
    if (salar.getAttribute("src") !== src) ponerImagen(salar, src);
  };
  ponerElTema();

  const N = ELENCO.length, gente = ELENCO.map((n, i) => {
    const m = new Muneco(clave(n));
    m.e.style.setProperty("--r", `${-i * 0.37}s`);
    return m;
  });
  const lugarDe = (i: number): number => {
    const d = (((i - foco) % N) + N) % N;
    return d > N / 2 ? d - N : d;
  };
  const nombreDelLugar = (d: number): string => (Math.abs(d) > 2 ? "lejos" : String(d));
  const at = (i: number): Muneco => gente[((i % N) + N) % N] as Muneco;
  /** Baja la imagen quieta de alguien, una sola vez. */
  const bajar = (i: number): HTMLImageElement => {
    const lugar = at(i).lugar("quieto"), puesta = lugar.querySelector("img");
    if (puesta) return puesta;
    const img = document.createElement("img");
    img.alt = "";
    ponerImagen(img, archivoDe(((i % N) + N) % N));
    lugar.append(img);
    return img;
  };
  const lado = (): number => {
    const ve = at(foco).e.offsetWidth || 320;
    return ladoDeLaTira(ve, window.devicePixelRatio || 1, innerWidth >= 700);
  };
  /** Como mucho dos con vida: el del medio, y el que sigue si se turnan. A los demás se les devuelve el lienzo. */
  const vestir = async (): Promise<void> => {
    // Quien abre la ventana dice en este mismo instante si hay que esperar a Google.
    await null;
    if (!animados() || !vivo || tuyo || espera || e.hasAttribute("data-sola") || (!seTurnan && !calma)) return;
    const sigueAca = (): boolean => vivo && !espera;
    const van = new Set(seTurnan ? [at(foco), at(foco + 1)] : [at(foco)]);
    for (const m of gente) if (!van.has(m)) m.soltar();
    const medio = at(foco), que = lado();
    await medio.animar("saluda", que, sigueAca);
    if (tirasLentas()) return aquietarse();
    if (medio !== at(foco) || !vivo) return;
    if (!girando && (seTurnan || calma)) medio.hacer("saluda");
    if (!seTurnan) return;
    const sigue = at(foco + 1);
    await sigue.animar("festeja", que, sigueAca);
    await sigue.animar("saluda", que, sigueAca);
    if (tirasLentas()) aquietarse();
  };
  /** El aparato no llega: todo quieto, como en los más flojos. */
  const aquietarse = (): void => {
    if (lento) return;
    lento = true;
    e.dataset.lento = "";
    for (const m of gente) m.soltar();
    parar();
  };
  const enSuLugar = (): void => gente.forEach((m, i) => void (m.e.dataset.lugar = nombreDelLugar(lugarDe(i))));
  const decirQuien = (nombre: string): void => {
    const b = document.createElement("b");
    b.textContent = nombre;
    placa.replaceChildren(b);
    // Al renovar puede no haber nombre: una placa vacía no dice nada.
    placa.hidden = !nombre;
  };
  const brincar = (): void => {
    llama.classList.remove("ent-ya");
    void llama.offsetWidth;
    llama.classList.add("ent-ya");
  };

  async function turno(dir: number): Promise<void> {
    if (girando || tuyo || !vivo) return;
    girando = true;
    // Un dibujo se muestra recién cuando está listo: si no, el personaje desaparece un instante.
    // En la compu se ven dos a la derecha: el que entra ahí es el tercero.
    await Promise.all((innerWidth >= 700 ? [1, 2, 3] : [1, 2]).map((d) => bajar(foco + dir * d).decode?.().catch(() => undefined)));
    if (!vivo || tuyo) return void (girando = false);
    const antes = gente.map((_, i) => lugarDe(i));
    foco = (foco + dir + N) % N;
    gente.forEach((m, i) => {
      const a = antes[i] ?? 0, d = lugarDe(i);
      if (Math.abs(a - d) > 2) {
        // Da la vuelta por detrás, sin que se la vea cruzar.
        m.e.classList.add("ent-cruza");
        m.e.dataset.lugar = nombreDelLugar(d);
        requestAnimationFrame(() => requestAnimationFrame(() => m.e.classList.remove("ent-cruza")));
        return;
      }
      m.e.classList.remove("ent-salta");
      void m.e.offsetWidth;
      if (!quieto) m.e.classList.add("ent-salta");
      m.hacer(d === 0 ? "festeja" : "quieto");
      m.e.dataset.lugar = nombreDelLugar(d);
    });
    decirQuien(primerNombre(ELENCO[foco] ?? ""));
    brincar();
    await new Promise((r) => setTimeout(r, quieto ? 0 : CAMBIA_MS));
    girando = false;
    if (!vivo || tuyo) return;
    for (const m of gente) m.e.classList.remove("ent-salta");
    at(foco).hacer("saluda");
    at(foco).soltar("festeja");
    void vestir();
  }

  const parar = (): void => {
    clearInterval(reloj);
    reloj = undefined;
  };
  const andar = (): void => {
    parar();
    if (vivo && seTurnan && !quieto && !lento && !escondido && !document.hidden) reloj = setInterval(() => void turno(1), TURNO_MS);
  };
  const alEsconderse = (): void => andar();
  document.addEventListener("visibilitychange", alEsconderse);
  // El tema puede cambiar con la ventana abierta: de noche a las siete, por ejemplo.
  const mirada = new MutationObserver(ponerElTema);
  mirada.observe(document.documentElement, { attributeFilter: ["data-theme"] });

  elenco.addEventListener("click", ({ target }) => {
    const i = gente.findIndex((m) => target instanceof Node && m.e.contains(target)), d = i < 0 ? 0 : lugarDe(i);
    if (!d || !seTurnan || escondido) return;
    void turno(Math.sign(d));
    andar();
  });
  llama.addEventListener("click", brincar);

  const hazDeLaLlama = (que: HaceLaLlama): void => {
    const caja = q(".ent-brinco");
    if (!caja.querySelector(`.ent-ll-${que}`)) {
      const img = document.createElement("img");
      img.alt = "";
      img.className = `ent-ll-${que}`;
      ponerImagen(img, `/llama/${que}.webp`);
      caja.append(img);
    }
    llama.dataset.hace = que;
  };

  const ponerATuyo = (de: Clave): void => {
    if (tuyo?.de === de) return;
    tuyo?.soltar();
    const m = (tuyo = new Muneco(de));
    m.e.classList.add("ent-tuyo");
    m.e.dataset.lugar = "0";
    // Su figura en color hasta que llega su muñeco: el cuadrado es el mismo y nada se corre.
    m.lugar("quieto").innerHTML = figuraSvg(de, "grande", { sube: 0, cara: "saluda" }).replace('"0 0 1000 1000"', '"140 278 720 720"');
    elenco.replaceChildren(m.e);
    if (!hayMotor || (escondido && !m.e.getClientRects().length)) return;
    const que = ladoDeLaTira(m.e.offsetWidth || 320, window.devicePixelRatio || 1, innerWidth >= 700);
    void quietoDe(de, que)
      .then(async (c) => {
        if (!c || !vivo || tuyo !== m) return;
        m.lugar("quieto").replaceChildren(c);
        if (!animados()) return;
        await m.animar("saluda", que, () => vivo && tuyo === m, true);
        m.hacer("saluda");
      })
      .catch(() => undefined);
  };

  enSuLugar();

  return {
    e,
    brincar,
    poner: (quien, que = "saluda") => {
      hazDeLaLlama(que);
      e.toggleAttribute("data-sola", quien === "sola");
      if (typeof quien === "object") {
        parar();
        for (const m of gente) m.soltar();
        ponerATuyo(quien.de);
        e.dataset.lado = saludaConLaDerecha(quien.de) ? "derecha" : "izquierda";
        return decirQuien(primerNombre(quien.nombre));
      }
      delete e.dataset.lado;
      tuyo?.soltar();
      tuyo = null;
      if (quien === "sola") return;
      if (elenco.firstElementChild !== gente[0]?.e) elenco.replaceChildren(...gente.map((m) => m.e));
      for (const d of innerWidth >= 700 ? [0, 1, 2] : [0, 1]) bajar(foco + d);
      decirQuien(primerNombre(ELENCO[foco] ?? ""));
    },
    turnarse: (si) => {
      seTurnan = si;
      clearTimeout(calma);
      calma = undefined;
      if (tuyo) return;
      if (!si) {
        calma = setTimeout(() => {
          calma = undefined;
          if (!seTurnan) at(foco).hacer("quieto");
        }, SALUDA_MS);
        if (!girando) at(foco).hacer("saluda");
      }
      andar();
      void vestir();
    },
    esperar: (si) => {
      espera = si;
      if (!si) void vestir();
    },
    cosa: (cual) => {
      const caja = q(".ent-cosa"), src = cual === null ? "" : typeof cual === "object" ? cual.logo : DE_LA_COSA[cual];
      e.toggleAttribute("data-cosa", cual !== null);
      caja.classList.toggle("ent-logo-b", typeof cual === "object" && cual !== null);
      if (!src || cosaImg.getAttribute("src") === src) return;
      ponerImagen(cosaImg, src);
      caja.classList.remove("ent-cambia");
      void caja.offsetWidth;
      caja.classList.add("ent-cambia");
    },
    festejar: () => {
      const papel = q(".ent-papel");
      if (papel.childElementCount) return;
      for (let i = 0; i < 46; i++) {
        const p = document.createElement("i"), a = (i * 137.5 * Math.PI) / 180, r = 90 + ((i * 61) % 100) * 3.4;
        p.style.cssText = `--w:${8 + ((i * 7) % 8)}px;--c:${PAPELITOS[i % PAPELITOS.length]};--dx:${Math.round(Math.cos(a) * r)}px;--dy:${Math.round(Math.sin(a) * r * 0.8 - 120)}px;--gira:${(i * 83) % 720}deg`;
        papel.append(p);
      }
    },
    soltar: () => {
      vivo = false;
      parar();
      clearTimeout(calma);
      mirada.disconnect();
      document.removeEventListener("visibilitychange", alEsconderse);
      for (const m of gente) m.soltar();
      tuyo?.soltar();
    },
  };
}

/** Lo que se ve al abrir, pedido con el dedo ya apoyado en Entrar. */
let adelantada = false;
export function adelantarLaEscena(): void {
  if (adelantada || sinLugar()) return;
  adelantada = true;
  for (const src of [esDeNoche() ? "/entrada/salar.webp" : "/entrada/salar-light.webp", archivoDe(0), archivoDe(1), "/llama/saluda.webp"]) new Image().src = src;
}
