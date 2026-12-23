import { cargaOpcional } from "../carga-opcional";
import { alAbrirse } from "./mundo/bandera";

/**
 * Cómo entra a la página el registro de equipos (`equipos-sala.ts`), con la herramienta armada. Sin la pantalla del mundo baja solo él y se
 * monta al llegar, como siempre. Con ella, si se va a ver al abrir la página, la herramienta espera a que esté puesto y con su cara nueva:
 * nadie alcanza a ver la mesa ni el registro a medio vestir, tampoco al recargar, al volver atrás o al volver de entrar con la cuenta. Si se
 * va a abrir después, con Equipos o desde Con QR, su cara baja apenas se abre la herramienta.
 */

/** El parámetro que pide el registro (`ATAJO_EQUIPOS`) y dónde queda guardado uno abierto, escritos acá para no bajarlo antes de saber. Una prueba los ata. */
export const PIDE_EQUIPOS = "equipos";
export const REGISTRO_GUARDADO = "tinkazo.equipos.sala";

/** Lo más que se espera al registro y a su cara. Es menos que lo que la herramienta espera al mundo (`TOPE_DEL_MUNDO_MS`): lo que no llegó se pone al llegar. */
export const TOPE_DE_LA_CARA_MS = 6_000;

function seVeAlAbrir(): boolean {
  if (new URLSearchParams(location.search).has(PIDE_EQUIPOS)) return true;
  try {
    return sessionStorage.getItem(REGISTRO_GUARDADO) !== null;
  } catch {
    return false;
  }
}

/** La cara nueva, solo con el sitio armado con ella. Se pide con el mundo prendido, también si tarda en llegar. Sin la variable, el armado no la trae. */
const vestir = (): Promise<unknown> => (import.meta.env.VITE_SITIO_NUEVO === "1" ? cargaOpcional(import("./equipos-vestida")) : Promise.resolve(null));

/** Con mala señal suele alcanzar con probar una vez más. `undefined` es que no bajó. Devuelve si llegó. */
export async function conOtraVuelta(bajar: () => Promise<unknown>, espera = 1_500): Promise<boolean> {
  if ((await bajar()) !== undefined) return true;
  await new Promise((r) => setTimeout(r, espera));
  return (await bajar()) !== undefined;
}

let enCamino: Promise<boolean> | null = null, vestido = false;
/** Pide la cara una sola vez. Si no llegó, el toque siguiente la vuelve a pedir. */
function pedirLaCara(): Promise<boolean> {
  enCamino ??= conOtraVuelta(vestir).then((llego) => {
    vestido = llego;
    if (!llego) enCamino = null;
    return llego;
  });
  return enCamino;
}

const conTope = <T>(espera: Promise<T>): Promise<T | void> => Promise.race([espera, new Promise<void>((r) => setTimeout(r, TOPE_DE_LA_CARA_MS))]);

/** Se tocó Equipos y su cara todavía baja: los mismos cuadraditos con que se espera al mundo, en lugar del registro de antes. */
const SE_VISTE = 'body[data-mundo][data-eqv-viene]';
const ESPERA = `${SE_VISTE} main { visibility: hidden; }
${SE_VISTE}::before { content: ""; position: fixed; left: calc(50% - 7px); top: 45%; width: 14px; height: 14px; background: currentColor; box-shadow: -28px 0, 28px 0; animation: mundo-viene 1s ease-in-out .3s infinite backwards; }
@media (prefers-reduced-motion: reduce) { ${SE_VISTE}::before { opacity: .5; animation: none; } }`;

/** El registro que se abre con la herramienta ya a la vista. */
function vestirAlAbrirlo(): void {
  const { body } = document, hoja = document.createElement("style");
  hoja.textContent = ESPERA;
  document.head.append(hoja);
  alAbrirse(() => void pedirLaCara());
  // Va antes que el del registro, que se monta al bajar.
  document.getElementById("btn-volver-equipos")?.addEventListener("click", () => {
    if (vestido) return;
    body.dataset.eqvViene = "1";
    void conTope(pedirLaCara()).then(() => delete body.dataset.eqvViene);
  });
}

/** Monta el registro. Devuelve lo que la herramienta tiene que esperar antes de verse, o `null` si no hay nada que esperar. */
export function arrancarEquipos(conMundo: boolean): Promise<void> | null {
  const panel = import("./equipos-sala");
  if (conMundo) vestirAlAbrirlo();
  if (!conMundo || !seVeAlAbrir()) {
    void panel.then((m) => m.initEquiposSala());
    return null;
  }
  // Con tope también para el registro: si tarda más que el mundo, el mundo ya armado no se va por esperarlo.
  return conTope(Promise.all([panel, conTope(pedirLaCara())]).then(([m]) => void m.initEquiposSala())).catch(() => undefined);
}
