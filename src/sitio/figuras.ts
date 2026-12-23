/** Las figuras y los premios de quien ganó, en el navegador. Leen lo que la página ya comprobó y escribió: no deciden nada. */
import { getLang, texto } from "../idioma";
import { hayLineasDePersona } from "../campana/forma-de-lista";
import { nombreDePersona } from "../participaciones";
import { clave, type Clave } from "../personajes/clave";
import { figuraSvg } from "../personajes/svg";
import { cualPremio } from "../premios-vivos/cual";
import type { Dibujo } from "../premios-vivos/dibujos";
import { quienEsQuien, quienEsQuienDeATramos } from "../quien-es-quien";
import { sinSuCuenta } from "../ui/repeated-names";
import { conPremio } from "./piezas";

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

/** El dibujo del premio que dice un renglón, sin su «Se lleva» adelante. Sin premio escrito, la caja sorpresa. */
export function dibujoDelPremio(renglon: string): Dibujo {
  const rotulo = texto("winsPrize");
  return cualPremio(renglon.startsWith(rotulo) ? renglon.slice(rotulo.length) : renglon, getLang());
}

/** Hasta tres personas con lo suyo en alto: un premio para todas, o el de cada una en su mismo orden. En oro, solo si quedó comprobado. `de`: quién es cada quien (`conLaLista`). */
export const ganadores = (nombres: readonly string[], premio: Dibujo | readonly Dibujo[], oro: boolean, de: (dice: string) => Clave | null): string =>
  nombres.slice(0, 3).map((n, i) => conPremio(null, typeof premio === "string" ? premio : (premio[i] ?? "sorpresa"), { oro, de: de(n) })).join("");

/** Alguien con el paquete de su regalo en alto, sin abrir: lo que hay adentro no lo sabe nadie. */
export const conSuRegalo = (nombre: string): string => conPremio(nombre, "sorpresa");

export const figuraChica = (de: Clave | null): string => figuraSvg(de, "chico");
/** Alguien que no está en la lista: su nombre a secas. */
export const figuraDelNombre = (nombre: string): string => figuraChica(clave(nombre));
