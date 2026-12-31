/**
 * La gente y los premios en el celular de quien participa (#773). Se paran sobre el cartel de cada pantalla, que ya está escrita y
 * anda sola: esto mira qué pantalla quedó a la vista y le agrega su dibujo. No cambia un texto, un botón ni una consulta.
 *
 * El personaje sale del nombre con que la persona entró, y es su muñeco de los juegos. Baja aparte, con la página quieta (`munecos.ts`):
 * mientras tanto, y si no llega, en su lugar está el premio. En la pestaña queda guardado su dibujo ya hecho, nunca el nombre, para que quien
 * recarga siga viéndose. Al usar otra cuenta se borra. Quien vuelve a entrar después del sorteo recarga la página: su nombre pasa por la
 * pestaña y se borra al leerlo.
 */
import "./cara.css";
import "../../premios-vivos/premios-vivos.css";
import { cargaOpcional } from "../../carga-opcional";
import { getLang, texto } from "../../idioma";
import { textoDelPremio } from "../formato";
import { cuidaLosDatos, losMunecos } from "./bajar";
import { estado, siguioGanando } from "./estado";
import { adorno, ATRAS, ponerDibujo, type Gesto } from "./figuras";
import { premio } from "./premio";

/** Lo que muestra una pantalla sobre su cartel. `ajena`: la fiesta de quien ganó, en el celular de quien no. */
export type Escena = "previa" | "hola" | "adentro" | "empieza" | "gano" | "ajena" | "otra" | "salio" | "nada";

/** Qué escena va, según lo que ya está pintado, y sobre qué cartel. */
export function escenaDe(raiz: ParentNode): { escena: Escena; cartel: HTMLElement } | null {
  const seccion = raiz.querySelector<HTMLElement>("#cmp-saber:not([hidden]), #cmp-hola:not([hidden]), #cmp-adentro:not([hidden]), #cmp-estado:not([hidden])");
  const cartel = seccion?.querySelector<HTMLElement>(".cmp-hero");
  if (!seccion || !cartel) return null;
  const es = (clase: string): boolean => seccion.classList.contains(clase);
  if (seccion.id === "cmp-saber") return { escena: "previa", cartel };
  if (seccion.id === "cmp-hola") return { escena: "hola", cartel };
  if (seccion.id === "cmp-adentro") return { escena: es("cmp-regresiva") ? "empieza" : "adentro", cartel };
  // La campaña que terminó y este celular recuerda que ganó también dice Ganaste: es su fiesta.
  if (es("cmp-gano") || siguioGanando(seccion)) return { escena: "gano", cartel };
  return { escena: es("cmp-otra") ? (seccion.dataset.fiesta ? "ajena" : "otra") : es("cmp-salio") ? "salio" : "nada", cartel };
}

/* ------------------------------------------------ quién es la persona */

/** El 2 cambia cuando a alguien puede tocarle otro personaje: quien recarga después de publicarlo no se queda con el de antes. */
const LLAVE = `tinkazo.cara2.${new URLSearchParams(location.search).get("s") ?? "demo"}`;
/** Sus dibujos ya hechos, uno por gesto. Son imágenes: no dicen su nombre, ni sale su nombre de ahí. */
type Dibujos = Partial<Record<Gesto, string>>;
/** Los de la persona de ahora. Sin leer todavía, `null`. */
let suyos: Dibujos | null = null;
/** Su nombre, mientras la página está abierta. Quién es su personaje lo sabe lo que baja después (`munecos.ts`). */
let deQuien: string | null = null;
/** De quién eran los que había en la pestaña. Es un número: no dice el nombre, y alcanza para no mostrarle a nadie los de otra cuenta. */
let eranDe: number | null = null;
/** Con qué personaje elegido están dibujados, o nada si es el de su nombre. */
let con = "";
const marcaDe = (nombre: string): number => [...nombre].reduce((n, c) => (Math.imul(n, 31) + (c.codePointAt(0) ?? 0)) | 0, 7);

/** Lo que se guarda es su muñeco. La figura dibujada, de donde no hay WebGL, no: al recargar se vuelve a mirar si ya hay. */
const ES_UN_MUNECO = /^data:image\/(?:webp|png);base64,/;

function guardar(): void {
  try {
    const van = Object.entries(suyos ?? {}).filter(([, d]) => ES_UN_MUNECO.test(d));
    if (van.length && deQuien) sessionStorage.setItem(LLAVE, JSON.stringify({ ...Object.fromEntries(van), de: marcaDe(deQuien), con }));
    else sessionStorage.removeItem(LLAVE);
  } catch {
    /* Sin almacenamiento, quien recarga ve el premio hasta que la página sepa de nuevo quién es. */
  }
}

/** Los de antes de recargar. Lo guardado que no es una imagen no es de nadie: así se olvida también lo de una versión anterior. */
function recordados(): Dibujos {
  try {
    const de = JSON.parse(sessionStorage.getItem(LLAVE) ?? "null") as Record<string, unknown> | null, van: Dibujos = {};
    for (const gesto of ["saluda", "quieto", "gana"] as const) {
      const d = de?.[gesto];
      if (typeof d === "string" && ES_UN_MUNECO.test(d)) van[gesto] = d;
    }
    eranDe = typeof de?.de === "number" ? de.de : null;
    if (typeof de?.con === "string") con = de.con;
    return van;
  } catch {
    return {};
  }
}

/** El nombre de quien acaba de volver a entrar (`volver-con-google.ts`), una sola vez. */
function quienVolvio(): string | null {
  try {
    const nombre = sessionStorage.getItem(`${LLAVE}.vuelve`);
    if (nombre !== null) sessionStorage.removeItem(`${LLAVE}.vuelve`);
    return nombre?.trim() || null;
  } catch {
    return null;
  }
}

/** Mira quién es la persona de ahora y da sus dibujos. Quien está por anotarse todavía no es nadie: lo de antes se olvida. */
function losSuyos(escena: Escena): Dibujos {
  if (escena === "previa") {
    suyos = {};
    deQuien = null;
    guardar();
    return suyos;
  }
  const quien = estado.nombre?.trim() || quienVolvio();
  suyos ??= recordados();
  // Otra persona empieza de cero. También la que entró desde otra pestaña del mismo celular: lo guardado en esta era de quien estaba.
  if (quien && quien !== deQuien && (deQuien || eranDe !== marcaDe(quien))) suyos = {};
  deQuien = quien ?? deQuien;
  return suyos;
}

/** Qué hace la persona en cada escena: en las demás espera quieta. */
const GESTOS: Readonly<Partial<Record<Escena, Gesto>>> = { hola: "saluda", adentro: "saluda", gano: "gana" };

/** Su muñeco en su lugar: el que ya está hecho, o el que se trae mientras se ve el premio. */
function vestirA(yo: HTMLElement, escena: Escena): void {
  const son = losSuyos(escena), gesto = GESTOS[escena] ?? "quieto", hecho = son[gesto], otro = son.saluda ?? son.quieto;
  if (hecho || otro) void ponerDibujo(yo, (hecho ?? otro) as string, true);
  const quien = deQuien, van: Gesto[] = [gesto];
  // Quieta va a hacer falta en la cuenta regresiva: queda hecha desde antes, y ahí no se trabaja.
  if (gesto === "saluda") van.push("quieto");
  if (quien) void traer(yo, quien, van.filter((g) => !son[g]), gesto);
}

/* ------------------------------------------------ su personaje a su gusto (#849) */

/** Dónde queda lo elegido, `GUARDADO` en `src/vestidor/puesto.ts`. Va escrito acá porque importarlo le sumaba un trozo a lo primero que baja. */
export const ELEGIDO = "tinkazo.personaje";
let ropa: typeof import("../../vestidor/en-la-campana") | undefined, bajando: Promise<void> | null = null;
/** El vestidor baja aparte, y solo para quien ya está en la lista o ya eligió. Si no llega se prueba con la próxima pantalla. */
const bajarLaRopa = (): Promise<void> => (bajando ??= cargaOpcional(import("../../vestidor/en-la-campana")).then((m) => {
  ropa = m;
  if (!m) bajando = null;
}));
const eligio = (): boolean => {
  try {
    return localStorage.getItem(ELEGIDO) !== null;
  } catch {
    return false;
  }
};
/** Cuenta las veces que cambió de personaje: un dibujo que se pidió antes ya no es el suyo. */
let ropaje = 0;
function otraCara(raiz: HTMLElement, codigo: string): void {
  con = codigo;
  ropaje++;
  suyos = {};
  guardar();
  if (puesta?.yo) trayendo.delete(puesta.yo);
  vestir(raiz);
}
function seguirLaRopa(raiz: HTMLElement, hay: ReturnType<typeof escenaDe>): void {
  const espera = hay?.escena === "adentro" && !!estado.deps?.memoria;
  if (ropa) ropa.seguir(estado, espera, hay?.cartel ?? null, suyos && (espera || hay?.escena === "hola") ? con : null, (codigo) => otraCara(raiz, codigo));
  // Quien cuida sus datos lo baja solo si ya eligió. Con la lista sellada los demás tampoco lo necesitan: la página lo dice con ese texto.
  else if (espera && (eligio() || (!cuidaLosDatos() && raiz.querySelector("#cmp-fase")?.textContent !== texto("cpSellada")))) void bajarLaRopa().then(() => ropa && vestir(raiz));
}

/**
 * Quien festeja en la fiesta ajena: en dorado y con el premio en alto, como toda persona que gana. La campaña no dice quién fue, así que es
 * un muñeco de muestra y sale de acá, no de la lista. Si no llega queda el premio, igual que en Ganaste.
 */
const DE_MUESTRA = "Alegría";
async function traerAQuienFesteja(lugar: HTMLElement): Promise<void> {
  if (trayendo.has(lugar)) return;
  trayendo.set(lugar, DE_MUESTRA);
  const sigue = (): boolean => puesta?.yo === lugar, m = await losMunecos(ocupada), dibujo = m && sigue() ? await m.traerAQuien(DE_MUESTRA, "gana", sigue) : null;
  if (dibujo && sigue()) void ponerDibujo(lugar, dibujo);
  else if (!dibujo) trayendo.delete(lugar);
}

/** Para quién y para qué lugar se está trayendo: no se pide dos veces lo mismo. */
const trayendo = new WeakMap<HTMLElement, string>();
async function traer(yo: HTMLElement, quien: string, van: readonly Gesto[], aLaVista: Gesto): Promise<void> {
  if (!van.length || trayendo.get(yo) === quien) return;
  trayendo.set(yo, quien);
  const version = ropaje, sigue = (): boolean => deQuien === quien && version === ropaje && !!puesta?.el.contains(yo);
  if (eligio()) await bajarLaRopa();
  const suyo = version === ropaje ? ropa?.ponerse(estado) : undefined;
  if (suyo !== undefined && suyo !== con) [con, suyos] = [suyo, {}];
  const m = await losMunecos(ocupada);
  for (const gesto of van) {
    const dibujo = m && sigue() ? await m.traerAQuien(quien, gesto, sigue) : null;
    if (!dibujo || deQuien !== quien || version !== ropaje || !suyos) continue;
    suyos[gesto] = dibujo;
    guardar();
    if (gesto === aLaVista && sigue()) void ponerDibujo(yo, dibujo);
  }
  // No llegó: se prueba de nuevo la próxima vez que la página pinte algo.
  if (!suyos?.[aLaVista] && version === ropaje) trayendo.delete(yo);
}

/** Con la persona escribiendo (su código, su correo) no se dibuja a nadie. */
const ocupada = (): boolean => document.activeElement instanceof HTMLInputElement;

/* ------------------------------------------------ las piezas de la escena */

const caja = (clase: string, ...hijos: Node[]): HTMLSpanElement => {
  const el = document.createElement("span");
  el.className = clase;
  el.append(...hijos);
  return el;
};

/** Cómo se nombra el premio en esta pantalla. Un monto es la moneda, se escriba como se escriba. */
function premioEscrito(cartel: HTMLElement): string {
  const campana = estado.deps?.campana;
  if (campana) return campana.premioEnMano === undefined ? "USDC" : textoDelPremio(campana, getLang());
  return cartel.querySelector(".cmp-premio-texto, .cmp-premio-resultado, .cmp-apoyo")?.textContent ?? "";
}

/** Cuántos entran en la fila de adelante. Con alguien parado en el medio, uno menos: ahí no va nadie. */
const adelante = (escena: Escena): number => (escena === "previa" ? 7 : 6);

/** Cuánta gente se ve atrás: la que de verdad está, hasta donde entra. En Hola la persona todavía no se anotó y no se descuenta. */
export function cuantaGente(escena: Escena, total: number): number {
  const ya = escena === "previa" || escena === "hola" ? total : total - 1;
  return escena === "salio" || escena === "nada" ? 0 : Math.max(0, Math.min(adelante(escena) + ATRAS, ya));
}

/** El lugar que queda vacío. */
const vacio = (clase = ""): HTMLSpanElement => caja(`cara-p ${clase}`.trim());

/**
 * Los que ya están, en dos filas. Desde `nuevos` recién llegan y entran saltando. En el medio está la persona, o el premio en la de atrás:
 * ese lugar va vacío, con la misma cantidad de lugares de cada lado. Así a nadie le queda media cara tapada, tampoco cuando son pocos.
 */
function gente(escena: Escena, cuantos: number, nuevos: number): HTMLSpanElement {
  const fila = (desde: number, hasta: number, clase: string, conMedio: boolean): HTMLSpanElement => {
    const van = Array.from({ length: Math.max(0, hasta - desde) }, (_, i) => {
      const n = desde + i, p = adorno(n);
      p.style.setProperty("--n", String(n));
      p.classList.toggle("cara-llega", n >= nuevos);
      return p;
    });
    if (conMedio && van.length) van.splice(Math.ceil(van.length / 2), 0, vacio("cara-medio"));
    if (conMedio && van.length && van.length % 2 === 0) van.push(vacio());
    return caja(clase, ...van);
  };
  const caben = adelante(escena);
  return caja("cara-gente", fila(caben, cuantos, "cara-fila cara-atras", true), fila(0, Math.min(caben, cuantos), "cara-fila", escena !== "previa"));
}

/** Los papelitos de la fiesta, repartidos por su lugar y sin azar. Se van solos al terminar de caer. */
function papelitos(): HTMLSpanElement {
  const el = caja("cara-papelitos", ...Array.from({ length: 34 }, (_, i) => {
    const p = document.createElement("i");
    p.style.cssText = `left:${(i * 37 + 5) % 100}%;--r:${(i * 53) % 1400}ms;--s:${1900 + ((i * 11) % 34) * 40}ms;--c:var(--papel-${i % 5})`;
    return p;
  }));
  window.setTimeout(() => el.remove(), 5_000);
  return el;
}

/* ------------------------------------------------ vestir la pantalla */

/** Lo último que se vistió: si la pantalla se repinta con lo mismo, vuelve el mismo dibujo y no nace de nuevo. */
let puesta: { llave: string; el: HTMLElement; yo: HTMLElement | null; cuantos: number } | null = null;

function armar(escena: Escena, cartel: HTMLElement, llave: string): NonNullable<typeof puesta> {
  const el = caja(`cara cara-${escena}${escena === "ajena" ? " cara-gano" : ""}`, gente(escena, 0, 0)), yo = escena === "previa" ? null : caja("cara-p cara-yo");
  // Si ganó otra persona, o ya terminó, el premio no es para quien mira.
  const suyo = escena === "otra" || escena === "salio" ? null : premio(premioEscrito(cartel));
  if (yo && escena !== "gano" && escena !== "ajena") suyo?.classList.add("cara-mientras");
  el.setAttribute("aria-hidden", "true");
  el.append(caja("cara-centro", ...(yo ? [yo] : []), ...(suyo ? [suyo] : [])));
  return { llave, el, yo, cuantos: 0 };
}

/** Le pone su dibujo a lo que está a la vista. Se puede llamar las veces que haga falta. */
export function vestir(raiz: HTMLElement): void {
  const hay = escenaDe(raiz);
  seguirLaRopa(raiz, hay);
  if (!hay || hay.escena === "nada") return;
  const { escena, cartel } = hay, antes = deQuien, cuantos = cuantaGente(escena, estado.total);
  losSuyos(escena);
  const llave = [escena, premioEscrito(cartel), getLang()].join("|");
  if (puesta?.llave !== llave || (antes && antes !== deQuien)) puesta = armar(escena, cartel, llave);
  if (puesta.yo) {
    if (escena === "ajena") void traerAQuienFesteja(puesta.yo);
    else vestirA(puesta.yo, escena);
  }
  if (puesta.cuantos !== cuantos) {
    puesta.el.querySelector(".cara-gente")?.replaceWith(gente(escena, cuantos, puesta.cuantos));
    puesta.cuantos = cuantos;
  }
  if (puesta.el.parentNode !== cartel) cartel.prepend(puesta.el);
  // Si ganó otra persona, o si la sacaron, en su lugar no va el premio: hasta que llega su muñeco queda la llama del aviso, y no un hueco.
  cartel.classList.toggle("con-cara", (escena !== "otra" && escena !== "salio") || !!puesta.yo?.childElementCount);
  const seccion = cartel.closest<HTMLElement>("[data-fiesta]");
  if (seccion) {
    // La fiesta es una sola vez, y siempre de quien ganó. La marca de la ajena queda: dice qué escena es.
    if (escena === "gano" || seccion.dataset.fiesta === "1") raiz.append(papelitos());
    if (escena === "ajena") seccion.dataset.fiesta = "ya";
    else delete seccion.dataset.fiesta;
  }
}

/** Viste lo que está a la vista y lo que se pinte después. */
export function montarLaCara(raiz: HTMLElement): void {
  const ojo = new MutationObserver(() => mirar());
  const mirar = (): void => {
    vestir(raiz);
    // Lo que recién se puso no cuenta como un cambio de la página.
    ojo.takeRecords();
  };
  mirar();
  ojo.observe(raiz, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ["hidden"] });
}
