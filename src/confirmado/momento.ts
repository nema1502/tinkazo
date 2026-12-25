/**
 * La fiesta de Cuenta verificada (#849): dos segundos y medio. La llama trae el prendedor, se hace un silencio, cae en su lugar y se abren los
 * juegos nuevos. El orden de cada cosa está en `momento.css`: acá se arma, se pone el sonido y se decide cuándo saltar al final.
 *
 * Se saltea con un toque en cualquier lado. Con las animaciones apagadas, con las imágenes que no llegaron a tiempo o en un aparato que no
 * da, todo aparece en su lugar final. El sonido es suyo: la fanfarria es de quien gana, y de nadie más.
 */
import "./momento.css";
import type { Clave } from "../personajes/clave";
import { pedirRetratos, type OpcionesDeRetrato } from "../personajes/retrato";
import { figuraSvg } from "../personajes/svg";
import { soltarAlTerminar } from "../sonidos/suelta";
import { salidaDeEfectos } from "../sound";
import { adorno, boton, foto, h, llama, pin } from "./dibujos";
import type { Manera } from "./estado";
import { losQueSeAbren } from "./juegos";
import { elPrendedor } from "./prendedor";
import { idioma } from "./textos";
import { tv as tx } from "./textos-ventana";

/** Lo que se espera a las imágenes. */
export const ESPERA_MS = 1_500;
/** El golpe, y cuándo termina todo. */
const GOLPE_MS = 1_240;
/** Lo que se mide al empezar, y con cuántos cuadros largos se salta. */
const MIRA_MS = 300, LARGO_MS = 50, LARGOS = 3;

export interface Lista {
  /** Todo llegó: hay fiesta. Si no, el final de entrada. */
  aTiempo: boolean;
  escena: HTMLElement;
}

const SONIDOS = ["kalimba-lo", "impacto", "campana-hi", "zampona-hi"] as const;
type Sonido = (typeof SONIDOS)[number];
const sonidos = new Map<Sonido, AudioBuffer>();

/** Baja los cuatro sonidos mientras se espera. Con el sonido apagado no se baja nada. */
async function traerLosSonidos(): Promise<void> {
  const s = salidaDeEfectos();
  if (!s) return;
  await Promise.all(SONIDOS.filter((n) => !sonidos.has(n)).map(async (n) => {
    const r = await fetch(`/sonidos/comun/${n}.mp3`);
    if (r.ok) sonidos.set(n, await s.ctx.decodeAudioData(await r.arrayBuffer()));
  })).catch(() => undefined);
}
/**
 * Suena por la cadena de la casa, con su techo y su paso bajo. Lo que no puede sonar en su momento no suena después: ni lo que no bajó a
 * tiempo, ni nada con el audio todavía dormido. Al volver de Didit nadie tocó la página, y todo saldría junto en el primer toque.
 */
function suena(cual: Sonido, volumen: number): void {
  const s = salidaDeEfectos(), b = sonidos.get(cual);
  if (!s || !b || s.ctx.state !== "running") return;
  const fuente = s.ctx.createBufferSource(), v = s.ctx.createGain();
  fuente.buffer = b;
  v.gain.value = volumen;
  fuente.connect(v).connect(s.out);
  fuente.start();
  soltarAlTerminar(s.ctx, v, s.ctx.currentTime + b.duration);
}

const enLaCompu = (): boolean => matchMedia("(min-width: 700px) and (min-height: 481px)").matches;
const quieto = (): boolean => matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Tu personaje en grande, dos veces: quieto, y saludando ya con su prendedor puesto (`data-pin`). Donde el prendedor no se puede tejer en
 * 3D, encima queda la imagen que cayó. Donde no hay 3D, va su figura.
 */
async function heroe(de: Clave | null): Promise<HTMLElement> {
  const lado = Math.min(640, Math.round(innerWidth * 0.68 * Math.min(2, devicePixelRatio || 1))), caja = adorno("cf-m-heroe");
  const uno = async (pose: "quieto" | "saluda"): Promise<HTMLElement> => {
    const pedir = async (con: OpcionesDeRetrato = {}): Promise<HTMLCanvasElement | null> => (de ? await pedirRetratos([de], { pose, lado, ya: true, ...con }).catch(() => [null]) : [])[0] ?? null;
    const clase = pose === "quieto" ? "cf-m-calma" : "cf-m-feliz";
    // La hoja lo muestra dado vuelta, de frente a la llama.
    const encima = pose === "saluda" ? await elPrendedor(true) : null, conPin = encima && (await pedir({ encima })), r = conPin ?? await pedir();
    if (conPin) caja.dataset.pin = "";
    if (r) {
      // El retrato es de todos: se copia.
      const c = h("canvas", clase);
      c.width = c.height = r.width;
      c.getContext("2d")?.drawImage(r, 0, 0);
      return c;
    }
    const x = h("div", clase);
    x.innerHTML = figuraSvg(de, "chico");
    return x;
  };
  caja.append(await uno("quieto"), await uno("saluda"));
  return caja;
}

const COLORES = ["#17c3b2", "#ff4fa8", "#5ff0df", "#ff8b3d", "#8d6bff", "#fff4e0"];
/** Los 24 hilos de lana. Siempre los mismos: es un adorno, y así se puede mirar cuadro por cuadro. */
function hilos(): HTMLElement {
  let s = 5;
  const azar = (): number => (s = (s * 16807) % 2147483647) / 2147483647;
  return adorno("cf-m-hilos", ...Array.from({ length: 24 }, (_, i) => {
    const x = h("i");
    x.style.cssText = `--a:${(i * 15 + azar() * 12).toFixed()}deg;--d:${(110 + azar() * 190).toFixed()}px;--r:${(azar() * 420 - 210).toFixed()}deg;--c:${COLORES[i % 6]}`;
    return x;
  }));
}

const ALMOHADITA = '<svg viewBox="0 0 120 62"><path d="M10 16Q60 2 110 16Q118 34 110 50Q60 64 10 50Q2 34 10 16z" fill="#4527a0"/><path d="M10 13Q60 0 110 13Q117 30 110 44Q60 57 10 44Q3 30 10 13z" fill="#8d6bff"/><path d="M18 17Q60 6 102 17Q90 30 60 31Q30 30 18 17z" fill="#b9a2ff"/><g fill="#ff4fa8"><circle cx="9" cy="14" r="7"/><circle cx="111" cy="14" r="7"/><circle cx="9" cy="46" r="7"/><circle cx="111" cy="46" r="7"/></g></svg>';

interface Armada {
  escena: HTMLElement;
  /** Si llegó todo lo que se ve. */
  listo: Promise<boolean>;
}
let adelantada: (Armada & { para: string }) | null = null;
const paraQuien = (de: Clave | null): string => JSON.stringify([de, idioma(), enLaCompu()]);
/** Deja la escena lista mientras se espera el resultado: al volver de Didit la página recién carga, y con datos lentos no llegaba a tiempo. */
export function adelantar(de: Clave | null): void {
  const para = paraQuien(de);
  if (adelantada?.para !== para) adelantada = { para, ...armar(de) };
}

/** La escena, y si se puede ver entera antes de segundo y medio. */
export async function preparar(de: Clave | null, espera = ESPERA_MS): Promise<Lista> {
  const { escena, listo } = adelantada?.para === paraQuien(de) ? adelantada : armar(de);
  adelantada = null;
  const aTiempo = await Promise.race([listo, new Promise<false>((r) => setTimeout(() => r(false), espera))]);
  return { aTiempo, escena };
}

function armar(de: Clave | null): Armada {
  const juegos = losQueSeAbren(), compu = enLaCompu();
  const arcos = juegos.map((j) => adorno("cf-arco", foto(compu ? j.ancha : j.alta), h("b", "", j.nombre[idioma()]), h("span", "cf-lazo", h("i")), h("span", "cf-apaga")));
  const almohada = adorno("cf-m-almohada");
  almohada.innerHTML = ALMOHADITA;
  almohada.prepend(pin());
  const elPin = adorno("cf-m-pin", pin()), lugar = h("div", "cf-m-lugar");
  const camara = adorno(`cf-m-camara cf-son-${arcos.length}`, h("div", "cf-m-fondo"), ...arcos,
    ...(compu ? ["beto-rojas", "carla-vargas"].map((n) => foto(`/gente/${n}-levanta.webp`, "cf-m-asoma")) : []),
    h("div", "cf-m-tibio"), h("div", "cf-m-haz"), lugar, h("div", "cf-m-muro"), h("div", "cf-m-suelo"), h("div", "cf-m-hueco"), h("div", "cf-m-aro"),
    h("div", "cf-m-llama", h("div", "cf-m-gira", llama("anima", "cf-m-trota"), llama("saluda", "cf-m-para")), almohada), hilos(), h("div", "cf-m-luz"), elPin);
  const escena = h("div", "cf-m", camara);
  void traerLosSonidos();
  const listo = (async () => {
    lugar.replaceWith(await heroe(de));
    await Promise.all([...escena.querySelectorAll("img")].map((i) => i.decode()));
    return true;
  })().catch(() => false);
  return { escena, listo };
}

export interface Fiesta {
  cuerpo: HTMLElement;
  pie: HTMLElement;
  lista: Lista;
  nombre: string;
  corto: string;
  elegir: (como: Manera) => void;
  /** Guarda cómo se ve su nombre y sigue. */
  bien: (b: HTMLButtonElement) => void;
  /** No mostrar su nombre: se guarda y sigue. */
  no: (b: HTMLButtonElement) => void;
  /** Ya hay cómo abrir los juegos nuevos: la tecla lleva ahí, y abajo queda Está bien para seguir donde estaba. */
  ver: ((b: HTMLButtonElement) => void) | null;
}

/** La muestra, y devuelve cómo soltarla. */
export function montar({ cuerpo, pie, lista, nombre, corto, elegir, bien, no, ver }: Fiesta): () => void {
  const { escena, aTiempo } = lista, sinCortar = (x: string): string => x.replace(/ (?=\S+$)/, "\u00a0");
  const suyo = h("b", "", nombre), titulo = h("p", "cf-m-listo", tx("listo"));
  // Lo dice la ventana, una sola vez.
  titulo.setAttribute("aria-hidden", "true");
  let esCorto = false;
  const estaBien = boton("cf-tecla", tx(!ver ? "bien" : losQueSeAbren().length > 1 ? "verlas" : "verla"), ver ?? bien);
  const solo = boton("cf-chata", `${tx("solo")} ${sinCortar(corto)}`, () => {
    esCorto = !esCorto;
    elegir(esCorto ? "corto" : "completo");
    suyo.textContent = esCorto ? sinCortar(corto) : nombre;
    solo.textContent = esCorto ? nombre : `${tx("solo")} ${sinCortar(corto)}`;
  });
  // Saluda, y dice dónde y quién lo vería antes de que toque nada: por eso al lado están el botón que lo acorta y el de no mostrarlo. El nombre va en su propio renglón,
  // así no se parte entre los apellidos.
  const [hola = "", punto = ""] = tx("hola").split("{n}"), asi = h("p", "cf-m-asi", hola, h("span", "", suyo, punto), ` ${tx("asive")}.`);
  asi.setAttribute("role", "status");
  pie.replaceChildren(titulo, asi, h("div", "cf-m-botones", estaBien, solo), h("div", "cf-m-sueltos", ver && boton("cf-suelto", tx("bien"), bien), boton("cf-suelto", tx("nada"), no)));
  cuerpo.replaceChildren(escena);
  const tarjeta = cuerpo.parentElement as HTMLElement;
  // El panel crece con un nombre de dos renglones: la escena termina donde él empieza, y el prendedor queda siempre a la vista.
  const medir = (): void => tarjeta.style.setProperty("--panel", `${pie.offsetHeight}px`);
  medir();
  addEventListener("resize", medir);
  const soltar = (): void => {
    removeEventListener("resize", medir);
    tarjeta.style.removeProperty("--panel");
  };

  let termino = false, reloj: ReturnType<typeof setTimeout> | undefined, cuadro = 0;
  const final = (): void => {
    if (termino) return;
    termino = true;
    cancelAnimationFrame(cuadro);
    escena.dataset.va = pie.dataset.va = "listo";
    // Si la persona ya fue a otro botón, el foco es suyo.
    if (!pie.contains(document.activeElement)) estaBien.focus({ preventScroll: true });
  };
  const saltar = (sonar: boolean): void => {
    if (termino) return;
    clearTimeout(reloj);
    if (sonar) suena("campana-hi", 0.5);
    final();
  };
  if (!aTiempo || quieto()) {
    final();
    return soltar;
  }
  escena.dataset.va = pie.dataset.va = "va";
  suena("kalimba-lo", 0.4);
  let golpeo = false;
  reloj = setTimeout(() => {
    golpeo = true;
    suena("impacto", 0.35);
    suena("campana-hi", 0.5);
    suena("zampona-hi", 0.35);
    // El panel sube a los 1620 y llega medio segundo después.
    reloj = setTimeout(() => {
      if (!pie.contains(document.activeElement)) estaBien.focus({ preventScroll: true });
      reloj = setTimeout(final, 1_300);
    }, 880);
  }, GOLPE_MS);
  const tocar = (e: Event): void => {
    if (termino) return;
    // Con el panel arriba, sus botones son botones. Antes, cualquier toque salta al final y nada más.
    if (e.target instanceof Element && e.target.closest("button") && golpeo) return;
    e.preventDefault();
    e.stopPropagation();
    saltar(!golpeo);
  };
  tarjeta.addEventListener("click", tocar, true);
  // Un aparato que no da: mejor el final entero que la fiesta a los saltos.
  let antes = 0, largos = 0, desde = 0;
  const mirar = (t: number): void => {
    desde ||= t;
    if (antes && t - antes > LARGO_MS && ++largos >= LARGOS) return saltar(!golpeo);
    antes = t;
    if (t - desde < MIRA_MS) cuadro = requestAnimationFrame(mirar);
  };
  cuadro = requestAnimationFrame(mirar);
  return () => {
    termino = true;
    clearTimeout(reloj);
    cancelAnimationFrame(cuadro);
    tarjeta.removeEventListener("click", tocar, true);
    soltar();
  };
}
