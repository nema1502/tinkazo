/**
 * Los personajes que eligieron quienes se anotaron a una campaña, en la pantalla de quien organiza. Se elige mientras la lista está abierta, y
 * la sala no toma ninguno más desde que se cierra: con una lectura, hecha apenas se cierra y antes de ofrecer Sellar, la pantalla tiene los
 * mismos que los celulares. Si la sala no contesta se le pregunta otra vez, hasta el toque de Sellar: desde ahí nadie cambia de cara. Si no los
 * conoce, cada persona sale con el de su nombre.
 *
 * Van por la línea con la que cada persona está en la lista, y valen solo mientras esa línea está. En una lista pegada no hay ninguna de esas,
 * así que ahí no cambia nada. Quedan en la pestaña para quien recarga, sin ningún nombre.
 */
import { paraMostrar } from "../equipos/etiquetas";
import { personajesDeLaCampana } from "../sala/personaje";
import type { SalaDeCampana } from "../sala/campana-org";
import { app } from "../state";
import { alSalirDelMomento } from "../ui/al-salir-del-momento";
import { sorteoSinTerminar } from "../ui/logo-a-tiempo";
import { enPlenoSorteo } from "../ui/show/en-pleno-sorteo";
import { hayToqueQueEspera } from "../ui/toque-que-espera";
import { limpiar } from "./codigo";
import { DE_LA_LISTA } from "./puesto";
import { vestirALaLista } from "./registro";

/** Cuánto se espera antes de cada pregunta que sigue a una sin respuesta. La última se repite. */
export const OTRA_VEZ_MS: readonly number[] = [2_000, 5_000, 15_000];
/** Desde el toque de Sellar, aunque el sello todavía no haya salido: ahí nadie cambia de cara. Si el sello falla, se sigue como antes. */
const enElToque = (): boolean => sorteoSinTerminar() || hayToqueQueEspera();
/** Espera ese rato. Con la pestaña escondida no se pregunta nada, y al volver a ella se pregunta enseguida. */
const pausa = (ms: number): Promise<void> => new Promise((listo) => {
  const ya = (): void => {
    if (document.hidden) return;
    clearTimeout(reloj);
    document.removeEventListener("visibilitychange", ya);
    listo();
  };
  const reloj = setTimeout(ya, ms);
  document.addEventListener("visibilitychange", ya);
});

/** Lo que eligió cada línea. `null` si no hay ninguna campaña puesta: no es lo mismo que una donde nadie eligió. */
let elegidos: ReadonlyMap<string, string> | null = null, lista: () => readonly string[] = () => [], vuelta = 0;

/** La lista de ahora: la sellada, o la que está en el cuadro. */
const lineas = (): readonly string[] => app.frozen?.names ?? lista();
/** Por el nombre tal como se ve en la pantalla, que en una campaña no se repite. Quien se anotó y no eligió va sin código: así nadie más lo viste. */
function porNombre(): Map<string, string> {
  const van = lineas(), dicen = paraMostrar([...van]);
  return new Map(van.flatMap((linea, i): [string, string][] => {
    const codigo = elegidos?.get(linea) ?? "", nombre = dicen[i] ?? "";
    return codigo || nombre !== linea ? [[nombre, codigo]] : [];
  }));
}

/** Solo lo que el vestidor sabe armar: la sala ya lo miró, y acá se mira de nuevo. */
const limpios = (de: Iterable<readonly [string, string]>): Map<string, string> =>
  new Map([...de].flatMap(([linea, codigo]): [string, string][] => {
    const limpio = limpiar(codigo);
    return limpio ? [[linea, limpio]] : [];
  }));

const escrito = (de: ReadonlyMap<string, string> | null): string => (de ? JSON.stringify([...de]) : "");
function poner(nuevos: ReadonlyMap<string, string> | null): void {
  const ahora = escrito(nuevos);
  if (escrito(elegidos) === ahora) return;
  elegidos = nuevos;
  try {
    if (nuevos) sessionStorage.setItem(DE_LA_LISTA, ahora);
    else sessionStorage.removeItem(DE_LA_LISTA);
  } catch {
    /* sin almacenamiento, duran lo que la página */
  }
  vestirALaLista(nuevos && porNombre);
}

/** La lectura que se pidió antes de tiempo, y de qué sala es. */
let pedida: { readonly de: string; readonly dijo: ReturnType<typeof personajesDeLaCampana> } | null = null;
/** Los pide con la lista recién cerrada, mientras todavía pasa al cuadro: así llegan antes de que se ofrezca Sellar, y nadie espera por ellos. */
export function adelantarlos(s: SalaDeCampana): void {
  pedida = { de: s.id, dijo: personajesDeLaCampana(s) };
}

/** Los trae de la sala de esa campaña, con la lista recién pasada al cuadro. `laLista`: las líneas del cuadro. */
export async function traerlos(s: SalaDeCampana, laLista: () => readonly string[], esperar: (ms: number) => Promise<unknown> = pausa): Promise<void> {
  const esta = ++vuelta;
  lista = laLista;
  for (let i = 0; ; i++) {
    const ya = pedida?.de === s.id ? pedida.dijo : null;
    pedida = null;
    const dijo = enElToque() ? null : await (ya ?? personajesDeLaCampana(s));
    // Se tocó Sellar, se reabrió la lista o es otra campaña.
    if (esta !== vuelta || app.frozen || dijo === "no") return;
    if (dijo && !enElToque()) return poner(limpios(dijo));
    await esperar(OTRA_VEZ_MS[Math.min(i, OTRA_VEZ_MS.length - 1)]!);
    if (esta !== vuelta || app.frozen) return;
  }
}

/**
 * Al retomar una campaña ya sellada en otra pestaña o en otra compu, donde no quedó nada guardado: se leen una sola vez, y solo si todavía no
 * hay un juego ni un resultado a la vista. Son los mismos que tenía la pantalla que selló.
 */
export async function traerlosYaSellada(s: SalaDeCampana, laLista: () => readonly string[]): Promise<void> {
  const falta = (): boolean => !elegidos && app.frozen !== null && !app.drawn && !enPlenoSorteo();
  if (!falta()) return;
  const esta = ++vuelta, dijo = await personajesDeLaCampana(s);
  if (esta !== vuelta || !falta() || !dijo || dijo === "no") return;
  lista = laLista;
  poner(limpios(dijo));
}

/** La lista ya no es la de esa campaña. Con el sorteo en marcha se quedan: nadie cambia de cara. */
export function soltarlos(): void {
  const esta = ++vuelta, soltar = (): void => void (esta === vuelta && !app.frozen && poner(null));
  pedida = null;
  if (!app.frozen && enElToque()) alSalirDelMomento(enElToque, soltar);
  else soltar();
}

/** Los de antes de recargar. */
export function reponerlos(laLista: () => readonly string[]): void {
  if (elegidos) return;
  lista = laLista;
  try {
    const van: unknown = JSON.parse(sessionStorage.getItem(DE_LA_LISTA) ?? "null");
    if (Array.isArray(van)) poner(limpios(van.filter((x): x is [string, string] => Array.isArray(x) && typeof x[0] === "string" && typeof x[1] === "string")));
  } catch {
    /* nada que reponer */
  }
}
