/** Las figuras y los premios de quien ganó, en el navegador. Leen lo que la página ya comprobó y escribió: no deciden nada. */
import { getLang, texto } from "../idioma";
import { hayLineasDePersona } from "../campana/forma-de-lista";
import { laListaCerrada } from "../lista-cerrada";
import { nombreDePersona } from "../participaciones";
import { clave, type Clave } from "../personajes/clave";
import { cualPremio } from "../premios-vivos/cual";
import type { Dibujo } from "../premios-vivos/dibujos";
import { quienEsQuien, quienEsQuienDeATramos } from "../quien-es-quien";
import { sinSuCuenta } from "../ui/repeated-names";
import { SE_VEN } from "./cuantos-se-ven";
import { traerEnteros, vestirLaLista, yaSeVio } from "./munecos";
import { conPremio, rayos } from "./piezas";

export { ponerCara } from "./munecos";
export { yaSeVio };

/**
 * El personaje de cada quien según la lista sellada: el mismo con el que jugó (`../quien-es-quien.ts`). Con la lista de una campaña de
 * personas la página no sabe los nombres, y a un lugar no se le inventa una cara: va el hueco neutro.
 */
export function losDeLaLista(lineas: readonly string[], gente = quienEsQuien(lineas)): (dice: string) => Clave | null {
  const sinNombres = hayLineasDePersona(lineas);
  return (escrito) => {
    if (gente.esta(escrito)) return gente.clave(escrito);
    if (sinNombres) return null;
    // Quien ganó más de una vez va escrito una sola, con cuántas fueron: es la misma persona.
    const dice = sinSuCuenta(getLang(), escrito);
    if (gente.esta(dice)) return gente.clave(dice);
    // La página junta las participaciones de una persona también cuando el juego las mostró sueltas: va la primera.
    const suya = lineas.find((l) => nombreDePersona(l) === dice);
    return suya === undefined ? clave(dice) : gente.clave(suya);
  };
}

const enCurso = new WeakMap<readonly string[], Promise<(dice: string) => Clave | null>>();
/** Lo mismo sin trabar la página: se arma de a tramos, y una vez aunque la misma lista la pidan varios. */
export function conLaLista(lineas: readonly string[]): Promise<(dice: string) => Clave | null> {
  const va = enCurso.get(lineas) ?? quienEsQuienDeATramos(lineas).then((gente) => losDeLaLista(lineas, gente ?? undefined));
  enCurso.set(lineas, va);
  return va;
}

/** Lo que dice un renglón de la lista, sin cuántas participaciones tiene. */
const nombreDelRenglon = (fila: Element): string => [...fila.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent ?? "").join("").trim();
/** Quién es cada quien en la lista que se está mirando. Se arma una vez, con el primero que se dibuja: sirve para los renglones y para quien ganó. */
let quienes: { de: readonly string[] | null; son: Promise<(dice: string) => Clave | null> } | null = null;
export function quienesSon(): Promise<(dice: string) => Clave | null> {
  const de = laListaCerrada();
  if (quienes?.de !== de || !quienes) quienes = { de, son: conLaLista(de ?? [...document.querySelectorAll("#v-names > i")].map(nombreDelRenglon)) };
  return quienes.son;
}
export const elDelRenglon = async (fila: Element): Promise<Clave | null> => (await quienesSon())(nombreDelRenglon(fila));
/** Los renglones cambiaron: cada uno con su personaje. */
export function vestir(lista: HTMLElement): void {
  // Sin la lista sellada a mano se lee de los renglones, y esos acaban de cambiar.
  if (!laListaCerrada()) quienes = null;
  vestirLaLista(lista, elDelRenglon);
}

/** El dibujo del premio que dice un renglón, sin su «Se lleva» adelante. Sin premio escrito, la caja sorpresa. */
export function dibujoDelPremio(renglon: string): Dibujo {
  const rotulo = texto("winsPrize");
  return cualPremio(renglon.startsWith(rotulo) ? renglon.slice(rotulo.length) : renglon, getLang());
}

/** Quienes ganaron con lo suyo en alto: un premio para todas, o el de cada una en su mismo orden. En oro, solo si quedó comprobado. `de`: quién es cada quien (`conLaLista`). */
export const ganadores = (nombres: readonly string[], premio: Dibujo | readonly Dibujo[], oro: boolean, de: (dice: string) => Clave | null): string =>
  nombres.slice(0, SE_VEN).map((n, i) => conPremio(null, typeof premio === "string" ? premio : (premio[i] ?? "sorpresa"), { oro, de: de(n) })).join("");

/**
 * Los mismos en la página, cada uno con su muñeco. Mientras llega se ve su premio solo, en el mismo lugar, y si ya estaban y ahora pasan a
 * festejarse, siguen ahí hasta que llega su dorado. Con su figura van solo donde no hay 3D. `sigue`: si todavía son esos.
 */
export async function ponerGanadores(lugar: HTMLElement, nombres: readonly string[], premio: readonly Dibujo[], oro: boolean, de: (dice: string) => Clave | null, sigue: () => boolean): Promise<void> {
  const claves = nombres.slice(0, SE_VEN).map(de);
  if (!lugar.firstChild) lugar.innerHTML = claves.map((_, i) => conPremio(null, premio[i] ?? "sorpresa", { solo: true })).join("");
  const cajas = [...lugar.children] as HTMLElement[];
  for (const caja of cajas) caja.classList.toggle("s-oro", oro);
  if (!(await traerEnteros(cajas, claves, oro, sigue)) && sigue()) lugar.innerHTML = ganadores(nombres, premio, oro, de);
}

/** Lo que se lleva quien gane, esperando en el escenario a que empiece el show: nadie al lado, porque todavía no se vio quién es. */
export const ponerLosQueEsperan = (lugar: HTMLElement, premios: readonly Dibujo[]): void =>
  void (lugar.innerHTML = rayos() + premios.map((cual) => conPremio(null, cual, { solo: true })).join(""));

/**
 * Alguien con el paquete de su regalo en alto, sin abrir: lo que hay adentro no lo sabe nadie. Hasta que llega su muñeco se ve el paquete.
 * Con `premio`, levanta ese, y con `oro` ya ganó.
 */
export async function ponerConSuRegalo(lugar: HTMLElement, nombre: string, sigue: () => boolean, premio: Dibujo = "sorpresa", oro = false): Promise<void> {
  lugar.replaceChildren();
  yaSeVio();
  await ponerGanadores(lugar, [nombre], [premio], oro, clave, sigue);
}
