import "./nombre.css";
import { SERVICIO, conEspera } from "../enlace-corto";
import type { Red } from "./red";

/**
 * Cuántos ya entraron (#751): el número que mira quien organiza para saber cuándo arrancar, en la pantalla que se proyecta antes de
 * sortear. Durante la cuenta, el juego y el anuncio no está.
 *
 * Lo cuenta el servicio de enlaces, y cuenta celulares, no personas, con las marcas al azar que mandan (`juntos/marca.ts`): nadie sabe quién es quién. Lo
 * puede leer solo quien tiene el permiso del enlace. Con el servicio de antes no contesta, y no se muestra nada.
 */
const CADA_MS = 3_000;
const ESPERA_MS = 6_000;
/** Las lecturas seguidas sin respuesta con que el número se deja de mostrar: uno viejo se leería como el de ahora. */
const FALLAS = 3;

export async function leerCuantos(h: { id: string; permiso: string }, red: Red = {}): Promise<number | null> {
  try {
    const r = await conEspera(ESPERA_MS, (signal) => (red.fetch ?? fetch)(`${red.servicio ?? SERVICIO}/v1/${h.id}/cuantos`, { headers: { Authorization: `Bearer ${h.permiso}` }, signal }));
    const n = r.ok ? ((await r.json()) as { n?: unknown }).n : null;
    return typeof n === "number" && Number.isSafeInteger(n) && n >= 0 ? n : null;
  } catch {
    return null;
  }
}

/**
 * Lo más que se vio de cada enlace. Los que entraron ya entraron: el servicio los cuenta en memoria y, si se duerme con los celulares
 * bloqueados, vuelve a empezar de cero con la sala llena.
 */
const vistos = new Map<string, number>();

/** El cartel con el número. `quien`: el enlace de ahora, que puede cambiar en la noche. */
export function cartelDeCuantos(tx: (clave: string) => string, quien: () => { id: string; permiso: string } | null, red: Red = {}): { el: HTMLElement; quitar: () => void } {
  const el = document.createElement("p");
  el.className = "nom-cuantos";
  el.dataset.ico = "celular";
  el.hidden = true;
  let antes = -1;
  let fallas = 0;
  let reloj = 0;
  let parado = false;
  const pintar = (n: number): void => {
    if (n === antes) return;
    const [ini = "", fin = ""] = tx(n === 0 ? "nomNadie" : n === 1 ? "nomUno" : "nomEntraron").split("{n}");
    const linea = document.createElement("span");
    if (n > 1) {
      const b = document.createElement("b");
      b.textContent = String(n);
      linea.append(ini, b, fin);
    } else linea.textContent = ini;
    el.replaceChildren(linea);
    el.classList.toggle("sube", n > antes && antes >= 0);
    antes = n;
    el.hidden = false;
  };
  const mirar = async (): Promise<void> => {
    window.clearTimeout(reloj);
    if (parado) return;
    const h = quien();
    if (h && document.visibilityState !== "hidden") {
      const leido = await leerCuantos(h, red);
      if (parado) return;
      const n = leido === null ? null : Math.max(leido, vistos.get(h.id) ?? 0);
      if (n !== null) vistos.set(h.id, n);
      fallas = n === null ? fallas + 1 : 0;
      if (n !== null) pintar(n);
      else if (fallas >= FALLAS) {
        el.hidden = true;
        antes = -1;
      }
    }
    reloj = window.setTimeout(() => void mirar(), CADA_MS);
  };
  void mirar();
  return {
    el,
    quitar: () => {
      parado = true;
      window.clearTimeout(reloj);
    },
  };
}
