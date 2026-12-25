import { nombresActivo } from "../nombre/bandera";
import { claveDelEvento } from "../nombre/de-evento";
import { anotado } from "../nombre/mio";
import { network } from "../stellar/config";
import { leerEventos, sorteosDelEvento } from "../ui/eventos";
import { anotar, type DeAhora, loAnotado, seLlama, sinDondeGuardar } from "./anotado";
import { direccionPara } from "./direccion";

/**
 * Lo que cambia del evento de ahora, o del que se cerró con Otro evento (#854). Lo usa la herramienta (`./juntar.ts`) y también Mis sorteos,
 * que le cambia el nombre o lo borra: acá está lo que no necesita la red, y lo de su dirección baja recién si hace falta.
 */
export function conEl(id: string, cambio: { [K in keyof DeAhora]?: DeAhora[K] | undefined }): void {
  const x = loAnotado();
  for (const cual of ["ahora", "antes"] as const) {
    const e = x[cual];
    if (e?.id !== id) continue;
    const nuevo = Object.fromEntries(Object.entries({ ...e, ...cambio }).filter(([, v]) => v !== undefined)) as unknown as DeAhora;
    return anotar({ ...x, [cual]: nuevo });
  }
}

/** Una lista de textos guardada en este navegador. Sin dónde guardar está vacía, y los eventos también. */
export const unaLista = (clave: () => string) => ({
  leer(): string[] {
    try {
      const l = JSON.parse(localStorage.getItem(clave()) ?? "[]") as unknown;
      return Array.isArray(l) ? l.filter((x): x is string => typeof x === "string") : [];
    } catch {
      return [];
    }
  },
  poner(x: string, va: boolean): void {
    const l = [...this.leer().filter((y) => y !== x), ...(va ? [x] : [])];
    try {
      if (l.length) localStorage.setItem(clave(), JSON.stringify(l));
      else localStorage.removeItem(clave());
    } catch {
      /* no quedó guardada */
    }
  },
});
/** Los eventos con algo que su página todavía no muestra, por red: también los que ya no son el de ahora ni el de antes. Llega al abrir y al volver internet. */
export const porLlevar = unaLista(() => `tinkazo.eventos-por-llevar.${network.name}`);

/** El que ya no está en Mis sorteos deja de ser el de ahora: no vuelve solo con el sorteo que sigue. */
export function sinLosBorrados(): void {
  const { ahora, antes } = loAnotado();
  if ((!ahora && !antes) || sinDondeGuardar()) return;
  const estan = new Set(leerEventos(network.name).map((e) => e.id)), sigue = (e?: DeAhora): e is DeAhora => !!e && estan.has(e.id);
  if ((ahora && !sigue(ahora)) || (antes && !sigue(antes))) anotar({ ...(sigue(ahora) ? { ahora } : {}), ...(sigue(antes) ? { antes } : {}) });
}

const conSuDireccion = (f: (m: typeof import("./juntar")) => unknown): void => {
  if (nombresActivo()) void import("./juntar").then(f).catch(() => undefined);
};
/** Queda anotado antes de que baje nada: si se cierra la página, o no hay internet, llega después. */
function aSuPagina(id: string): void {
  if (nombresActivo()) porLlevar.poner(id, true);
  conSuDireccion((m) => m.llevarSuPagina(id));
}
/**
 * Dónde se va a ver lo que se le sume a ese evento, sin el sitio, o vacío. Solo la que ya es suya: una pedida puede tener otro dueño. La de
 * antes de que cambiaran solas no cuenta: cambia recién al mandarla.
 */
export function dondeSeVe(id: string): string {
  if (!nombresActivo()) return "";
  const m = anotado(claveDelEvento(id)), { ahora, antes } = loAnotado(), e = [ahora, antes].find((x) => x?.id === id);
  return e?.dir ?? (m && !m.aMano ? m.dir : "");
}
/**
 * Le cambiaron el nombre en Mis sorteos. Su dirección sigue siendo la misma, que puede estar mandada, y su página dice el nombre nuevo. Si
 * todavía no tiene y pidió una, pasa a pedir la del nombre nuevo.
 */
export function seRenombroElEvento(id: string, nombre: string): void {
  seLlama(id, nombre);
  const { ahora, antes } = loAnotado(), e = [ahora, antes].find((x) => x?.id === id);
  conEl(id, { nombre, falta: true, puesta: undefined, ...(e?.pide && !e.dir ? { pide: direccionPara(nombre) } : {}) });
  aSuPagina(id);
}
/** Le sumaron o le sacaron un sorteo en Mis sorteos: su página muestra los que tiene ahora. `quitado`: el comprobante del que se sacó. */
export function cambiaronSusSorteos(id: string, quitado = ""): void {
  conEl(id, { falta: true });
  aSuPagina(id);
  if (quitado) void import("./cual").then((m) => m.yaNoEsDeSuEvento(quitado)).catch(() => undefined);
}
/** La dirección con nombre de ese evento, o vacío. La que quedó anotada con su nombre, de antes, pasa a ser la suya: se pregunta antes de borrarlo. */
export async function direccionDeEse(id: string): Promise<string> {
  const de = claveDelEvento(id), ev = leerEventos(network.name).find((e) => e.id === id);
  try {
    const [c, sorteos] = await Promise.all([import("../nombre/en-compartir"), ev ? sorteosDelEvento(ev) : []]);
    c.heredar({ de, sugerido: "", enlace: { id: "", clave: "", permiso: "", sorteos: sorteos.map(c.cualEs) } });
    return anotado(de)?.dir ?? "";
  } catch {
    return "";
  }
}
/** Lo borraron en Mis sorteos: su dirección deja de abrir. */
export function seBorroElEvento(id: string): void {
  sinLosBorrados();
  porLlevar.poner(id, false);
  conSuDireccion((m) => m.dejarLaDelBorrado(id));
}
