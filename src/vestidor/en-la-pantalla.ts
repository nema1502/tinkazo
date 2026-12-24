/**
 * Los personajes que eligieron quienes se anotaron a una campaña, en la pantalla de quien organiza. Se leen de la sala cuando la lista cerrada
 * pasa al sorteo, y se vuelven a mirar cada tanto hasta que se toca Sellar: desde ahí nadie cambia de cara. Con la lista cerrada un rato
 * largo se sigue mirando, porque el celular lo sigue ofreciendo. Si la sala no los conoce, o no contesta, cada persona sale con el de su nombre.
 *
 * Van por la línea con la que cada persona está en la lista, y valen solo mientras esa línea está. En una lista pegada no hay ninguna de esas,
 * así que ahí no cambia nada. Quedan en la pestaña para quien recarga, sin ningún nombre.
 */
import { paraMostrar } from "../equipos/etiquetas";
import { contarLosElegidos } from "../personajes-elegidos";
import { personajesDeLaCampana } from "../sala/personaje";
import type { SalaDeCampana } from "../sala/campana-org";
import { app } from "../state";
import { alSalirDelMomento } from "../ui/al-salir-del-momento";
import { sorteoSinTerminar } from "../ui/logo-a-tiempo";
import { hayToqueQueEspera } from "../ui/toque-que-espera";
import { escribir, leer } from "./codigo";
import { DE_LA_LISTA } from "./puesto";
import { vestirALaLista } from "./registro";

/** Cada cuánto se miran con la lista cerrada: los primeros diez minutos, y después. */
export const CADA_MS = 15_000, DESPUES_MS = 30_000;
const PRIMERAS = 40;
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

let elegidos: ReadonlyMap<string, string> = new Map(), lista: () => readonly string[] = () => [], vuelta = 0;

/** La lista de ahora: la sellada, o la que está en el cuadro. */
const lineas = (): readonly string[] => app.frozen?.names ?? lista();
/** Por el nombre tal como se ve en la pantalla, que en una campaña no se repite. */
function porNombre(): Map<string, string> {
  const van = lineas(), dicen = paraMostrar([...van]);
  return new Map(van.flatMap((linea, i): [string, string][] => {
    const codigo = elegidos.get(linea);
    return codigo ? [[dicen[i] ?? "", codigo]] : [];
  }));
}

/** Solo lo que el vestidor sabe armar: la sala ya lo miró, y acá se mira de nuevo. */
const limpios = (de: Iterable<readonly [string, string]>): Map<string, string> =>
  new Map([...de].flatMap(([linea, codigo]): [string, string][] => {
    const p = leer(codigo), limpio = p && escribir(p);
    return limpio ? [[linea, limpio]] : [];
  }));

function poner(nuevos: ReadonlyMap<string, string>): void {
  const antes = JSON.stringify([...elegidos]), ahora = JSON.stringify([...nuevos]);
  if (antes === ahora) return;
  elegidos = nuevos;
  contarLosElegidos((linea) => elegidos.get(linea));
  try {
    if (nuevos.size) sessionStorage.setItem(DE_LA_LISTA, ahora);
    else sessionStorage.removeItem(DE_LA_LISTA);
  } catch {
    /* sin almacenamiento, duran lo que la página */
  }
  vestirALaLista(nuevos.size ? porNombre : null);
}

/** Los trae de la sala de esa campaña, con la lista recién pasada al cuadro. `laLista`: las líneas del cuadro. */
export async function traerlos(s: SalaDeCampana, laLista: () => readonly string[], esperar: (ms: number) => Promise<unknown> = pausa): Promise<void> {
  const esta = ++vuelta;
  lista = laLista;
  for (let i = 0; ; i++) {
    const dijo = enElToque() ? null : await personajesDeLaCampana(s);
    // Se tocó Sellar, se reabrió la lista o es otra campaña.
    if (esta !== vuelta || app.frozen || dijo === "no") return;
    if (dijo && !enElToque()) poner(limpios(dijo));
    await esperar(i < PRIMERAS ? CADA_MS : DESPUES_MS);
    if (esta !== vuelta || app.frozen) return;
  }
}

/** La lista ya no es la de esa campaña. Con el sorteo en marcha se quedan: nadie cambia de cara. */
export function soltarlos(): void {
  const esta = ++vuelta, soltar = (): void => void (esta === vuelta && !app.frozen && poner(new Map()));
  if (!app.frozen && enElToque()) alSalirDelMomento(enElToque, soltar);
  else soltar();
}

/** Los de antes de recargar. */
export function reponerlos(laLista: () => readonly string[]): void {
  if (elegidos.size) return;
  lista = laLista;
  try {
    const van: unknown = JSON.parse(sessionStorage.getItem(DE_LA_LISTA) ?? "null");
    if (Array.isArray(van)) poner(limpios(van.filter((x): x is [string, string] => Array.isArray(x) && typeof x[0] === "string" && typeof x[1] === "string")));
  } catch {
    /* nada que reponer */
  }
}
