/**
 * Los nombres de quienes ganaron, para el panel que se abre otro día (issue 848). Los nombres de una campaña viven en la pestaña que
 * sorteó: al cerrarla se van, y un premio que espera días quedaría como Ganadora 1. La sala guarda cifrado el de cada persona con su
 * premio pendiente, y solo la compu que abrió la campaña tiene la clave para leerlo.
 *
 * Se leen solo los de quienes ganaron y quedan en la memoria de la página: no tocan las etiquetas de la lista que haya en el cuadro.
 */
import type { DatosDeEquipo } from "../equipos/modelo";
import type { SalaDeCampana } from "../sala/campana-org";
import type { EquipoDeSala } from "../sala/cliente";

export interface DepsDeLosNombres {
  /** Las filas de la sala que cambiaron desde esa versión, o `null` si no se pudo leer. */
  leer: (s: SalaDeCampana, desde: number) => Promise<EquipoDeSala[] | null>;
  descifrar: (clave: string, d: string) => Promise<DatosDeEquipo | null>;
  nombreYFiltro: (datos: DatosDeEquipo) => { nombre: string; revisar: boolean } | null;
  /** Los números de las filas que quien organiza mostró aunque el filtro las tapaba. */
  mostradas: () => readonly number[];
}

/** Cuántas páginas de la lista se leen como mucho: las 2.000 personas que entran en una campaña, de a 200. */
const MAX_PAGINAS = 11;

/** El nombre de cada una de esas personas, por su línea. La que no se puede leer, o la que el filtro tapó, no está. */
export async function nombresDeQuienesGanaron(d: DepsDeLosNombres, s: SalaDeCampana, ganadoras: readonly string[]): Promise<Map<string, string>> {
  const faltan = new Set(ganadoras);
  const nombres = new Map<string, string>();
  let desde = 0;
  for (let pagina = 0; pagina < MAX_PAGINAS && faltan.size > 0; pagina++) {
    const filas = await d.leer(s, desde);
    if (!filas || filas.length === 0) break;
    for (const f of filas) {
      desde = Math.max(desde, f.v);
      if (!faltan.delete(f.cuenta)) continue;
      const datos = await d.descifrar(s.clave, f.d).catch(() => null);
      const leido = datos ? d.nombreYFiltro(datos) : null;
      if (leido && leido.nombre !== "" && (!leido.revisar || d.mostradas().includes(f.n))) nombres.set(f.cuenta, leido.nombre);
    }
  }
  return nombres;
}
