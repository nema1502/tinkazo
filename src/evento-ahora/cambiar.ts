import { nombresActivo } from "../nombre/bandera";
import { claveDelEvento } from "../nombre/de-evento";
import { network } from "../stellar/config";
import { leerEventos, sorteosDelEvento } from "../ui/eventos";
import { anotar, type DeAhora, loAnotado, seLlama, sinDondeGuardar } from "./anotado";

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
/** Le cambiaron el nombre en Mis sorteos. Su dirección sigue siendo la misma, que puede estar mandada, y su página dice el nombre nuevo. */
export function seRenombroElEvento(id: string, nombre: string): void {
  seLlama(id, nombre);
  conEl(id, { nombre, falta: true });
  conSuDireccion((m) => m.llevarSuPagina(id));
}
/** La dirección con nombre de ese evento, o vacío. La que quedó anotada con su nombre, de antes, pasa a ser la suya: se pregunta antes de borrarlo. */
export async function direccionDeEse(id: string): Promise<string> {
  const de = claveDelEvento(id), ev = leerEventos(network.name).find((e) => e.id === id);
  try {
    const [m, c, sorteos] = await Promise.all([import("../nombre/mio"), import("../nombre/en-compartir"), ev ? sorteosDelEvento(ev) : []]);
    c.heredar({ de, sugerido: "", enlace: { id: "", clave: "", permiso: "", sorteos: sorteos.map(c.cualEs) } });
    return m.anotado(de)?.dir ?? "";
  } catch {
    return "";
  }
}
/** Lo borraron en Mis sorteos: su dirección deja de abrir. */
export function seBorroElEvento(id: string): void {
  sinLosBorrados();
  conSuDireccion((m) => m.dejarLaDelBorrado(id));
}
