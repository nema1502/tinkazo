import { cargaOpcional } from "../carga-opcional";

/**
 * Cómo entra a la página el registro de equipos (`equipos-sala.ts`), con la herramienta armada. Sin la pantalla del mundo baja solo él y se
 * monta al llegar, como siempre. Con ella, si se va a ver al abrir la página, la herramienta espera a que esté puesto y con su cara nueva:
 * nadie alcanza a ver la mesa ni el registro a medio vestir, tampoco al recargar, al volver atrás o al volver de entrar con la cuenta.
 */

/** El parámetro que pide el registro (`ATAJO_EQUIPOS`) y dónde queda guardado uno abierto, escritos acá para no bajarlo antes de saber. Una prueba los ata. */
export const PIDE_EQUIPOS = "equipos";
export const REGISTRO_GUARDADO = "tinkazo.equipos.sala";

/** Lo más que se espera la cara. Es menos que lo que la herramienta espera al mundo (`TOPE_DEL_MUNDO_MS`): si no llega, el registro sale igual y ella se pone al llegar. */
export const TOPE_DE_LA_CARA_MS = 6_000;

function seVeAlAbrir(): boolean {
  if (new URLSearchParams(location.search).has(PIDE_EQUIPOS)) return true;
  try {
    return sessionStorage.getItem(REGISTRO_GUARDADO) !== null;
  } catch {
    return false;
  }
}

/** La cara nueva, solo con el sitio armado con ella y el mundo prendido. Sin la variable, el armado no la trae. */
const vestir = (): Promise<unknown> => (import.meta.env.VITE_SITIO_NUEVO === "1" && document.body.dataset.mundo === "1" ? cargaOpcional(import("./equipos-vestida")) : Promise.resolve(null));

/** Con mala señal suele alcanzar con probar una vez más. `undefined` es que no bajó. */
export async function conOtraVuelta(bajar: () => Promise<unknown>, espera = 1_500): Promise<void> {
  if ((await bajar()) !== undefined) return;
  await new Promise((r) => setTimeout(r, espera));
  await bajar();
}

/** Monta el registro. Devuelve lo que la herramienta tiene que esperar antes de verse, o `null` si no hay nada que esperar. */
export function arrancarEquipos(conMundo: boolean): Promise<void> | null {
  const panel = import("./equipos-sala");
  if (!conMundo || !seVeAlAbrir()) {
    void panel.then((m) => m.initEquiposSala());
    return null;
  }
  const cara = Promise.race([conOtraVuelta(vestir), new Promise((r) => setTimeout(r, TOPE_DE_LA_CARA_MS))]);
  return Promise.all([panel, cara]).then(([m]) => void m.initEquiposSala()).catch(() => undefined);
}
