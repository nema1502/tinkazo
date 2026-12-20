/**
 * Los sorteos sellados con la llave de quien organiza en Mis sorteos (`history.ts`, que lo baja con `import()` detrás del literal de
 * la bandera: sin ella, ni el `import()` ni este archivo viajan).
 *
 * Quien organiza en el contrato es la cuenta del aparato con que se selló, no la de la sesión. Por eso:
 * - a la cadena se le pregunta también por las cuentas de sellar de la persona (`sellosDeLaPersona`): las de este aparato, las que
 *   dicen sus filas de Mis sorteos y las que dijo el servicio (`misCuentas` en `src/llave/sin-resolver.ts`);
 * - las de sus otros aparatos las sabe solo el servicio, y para decirlas pide confirmar con Google: Mis sorteos lo ofrece en una línea
 *   (`pintarLaOferta`), a quien puede sellar con la llave y no los buscó hace poco;
 * - un sorteo sellado en otro aparato y sin sortear se retoma trayendo su lista (`traerLaLista`): los nombres no se publican nunca,
 *   así que no hay de dónde leerlos, y la huella dice si es la misma.
 *
 * Los textos van acá y no con los demás de la llave: la línea se ve sin bajar el módulo. Los vigila `llave-historia.test.ts`, con las
 * mismas reglas que `src/llave/textos.ts`.
 */
import { getLang } from "../i18n";
import { cargarLlave } from "../llave/carga";
import { anotarMisCuentas, misCuentas } from "../llave/sin-resolver";
import { loDeAntes } from "../ingreso/las-de-antes";
import { canonicalList, listHash } from "../protocol/canonical";
import { bytesToHex } from "../protocol/quicknet";
import { app } from "../state";
import { network } from "../stellar/config";
import { escanearContrato, sealsOfAccount, type ChainRaffle, type ContratoALeer } from "../stellar/seals";
import { abrirDialogo, botonPrincipal } from "./dialogo";
import { accionesSinLista, laLlave, laLlaveEsParaQuienEntro } from "./llave-sello";
import { parseNames } from "./participants";

const ES = {
  linea: "¿Falta un sorteo que sellaste con otro aparato?",
  boton: "Buscarlo",
  buscando: "Buscando tus sorteos…",
  listo: "Listo. Acá están todos tus sorteos.",
  nada: "No encontramos otros sorteos tuyos.",
  noSePudo: "No pudimos buscarlos. Probá de nuevo en un momento.",
  traerTitulo: "Traé la lista para sortear",
  traerLinea: "Pegá la misma lista que sellaste. Los nombres no se publican, por eso no están acá.",
  traerCuadro: "La lista que sellaste",
  traerBoton: "Seguir con esta lista",
  traerCuantos: "Esa lista tiene {n} participantes y la sellada tiene {m}.",
  traerOtra: "Esa no es la lista que sellaste. Tiene que tener los mismos nombres y en el mismo orden.",
  traerOcupada: "Terminá el sorteo que tenés en pantalla y volvé a probar.",
} as const;
const EN: Record<keyof typeof ES, string> = {
  linea: "Missing a draw you sealed on another device?",
  boton: "Find it",
  buscando: "Looking for your draws...",
  listo: "Done. All your draws are here.",
  nada: "We didn't find any other draws of yours.",
  noSePudo: "We couldn't look for them. Try again in a moment.",
  traerTitulo: "Bring the list to draw",
  traerLinea: "Paste the same list you sealed. Names are never published, that's why they aren't here.",
  traerCuadro: "The list you sealed",
  traerBoton: "Continue with this list",
  traerCuantos: "That list has {n} participants and the sealed one has {m}.",
  traerOtra: "That's not the list you sealed. It needs the same names in the same order.",
  traerOcupada: "Finish the draw on your screen and try again.",
};
export const TEXTOS_DE_LA_HISTORIA = { es: ES, en: EN } as const;
const tx = (k: keyof typeof ES): string => TEXTOS_DE_LA_HISTORIA[getLang() === "en" ? "en" : "es"][k];

const redDeLaPagina = (): "mainnet" | "testnet" => (network.name === "mainnet" ? "mainnet" : "testnet");
const almacen = (): Storage | null => {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
};

/** Lo que trae la cadena, en la forma que guarda `history.ts`. */
export interface SellosDeLaCadena {
  raffles: ChainRaffle[];
  truncated: boolean;
}

/**
 * Los sorteos de la cuenta de la sesión y de las cuentas de sellar de la misma persona, en todos los contratos que se pasan. Una sola
 * recorrida por contrato, como `sealsOfAccount`, y las mismas reglas: si alguno no se pudo leer, null (una lista a medias que parece
 * entera es peor que ninguna). Sin cuentas de sellar conocidas, es `sealsOfAccount`.
 */
export async function sellosDeLaPersona(persona: string, contratos: readonly ContratoALeer[], deLasFilas: readonly string[]): Promise<SellosDeLaCadena | null> {
  const suyas = new Set([...misCuentas(redDeLaPagina(), persona, almacen()).cuentas, ...deLasFilas]);
  // Con el ingreso propio (#557), quien organiza en el contrato también pudo ser una de sus cuentas de antes (`las-de-antes.ts`).
  if ((import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto")) for (const g of loDeAntes(persona).cuentas) suyas.add(g);
  // La clave de la sesión propia (`tk:`) nunca es quien organiza un sello: sin ninguna cuenta suya, no hay nada que recorrer.
  if ((import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") && suyas.size === 0 && persona.startsWith("tk:")) return { raffles: [], truncated: false };
  if (suyas.size === 0) return sealsOfAccount(persona, contratos);
  if (contratos.length === 0) return null;
  suyas.add(persona);
  try {
    const leidos = (await Promise.all(contratos.map((c) => escanearContrato(c.contractId, c.rpcUrl, c.ultimoId)))).filter((e) => e !== null);
    if (leidos.length === 0) return null;
    const sellos = await Promise.all(
      leidos.map(async (e) => {
        const propios = e.todos.filter((r) => suyas.has(r.organizer));
        await e.leerGanadores(propios);
        return propios;
      }),
    );
    return { raffles: sellos.flat().sort((a, b) => b.sealedAt - a.sealedAt), truncated: leidos.some((e) => e.truncated) };
  } catch {
    return null;
  }
}

/* ------------------------------------------------ la línea que ofrece buscarlos */

/** Cuánto vale haberlos buscado: después la línea vuelve, porque la persona pudo sellar con un aparato nuevo. */
export const VALE_LA_CONFIRMACION_MS = 12 * 3600_000;
/** Lo más que se espera a que baje el módulo de la llave en ese toque. */
const TOPE_DEL_MODULO_MS = 15_000;

/** Lo que `history.ts` le da a la línea. */
export interface OfertaDeBuscar {
  organizer: string;
  /** El elemento antes del cual va la línea. */
  antesDe: HTMLElement | null;
  /** Si Mis sorteos sigue siendo de esta persona. */
  sigue(): boolean;
  /** Cuántos sorteos muestra ahora. */
  cuantos(): number;
  /** Le pregunta a la cadena otra vez, con las cuentas que se saben ahora. */
  preguntar(): Promise<SellosDeLaCadena | null>;
  /** Deja en la lista lo que trajo la cadena y la vuelve a pintar. */
  poner(got: SellosDeLaCadena): void;
}

const ID = "hist-otros-aparatos";
/** En qué está la búsqueda de cada persona en esta página (la línea se vuelve a pintar con la lista). */
let estado: { organizer: string; que: "buscando" | "listo" | "nada" | "noSePudo" } | null = null;

/** Si ahora corresponde ofrecerlo: puede sellar con la llave acá, y no los buscó hace poco. */
function corresponde(organizer: string): boolean {
  if (!laLlaveEsParaQuienEntro()) return false;
  const cuando = misCuentas(redDeLaPagina(), organizer, almacen()).confirmadas;
  return cuando === null || Math.abs(Date.now() - cuando) >= VALE_LA_CONFIRMACION_MS;
}

/** Pinta (o saca) la línea. La llama `history.ts` cada vez que pinta la lista. */
export function pintarLaOferta(o: OfertaDeBuscar): void {
  document.getElementById(ID)?.remove();
  if (!o.sigue() || !o.antesDe) return;
  const que = estado?.organizer === o.organizer ? estado.que : null;
  if (que === null && !corresponde(o.organizer)) return;
  const linea = document.createElement("p");
  linea.id = ID;
  linea.className = `note hist-otro-modo${o.antesDe.classList.contains("con-sesion") ? " con-sesion" : ""}`;
  linea.setAttribute("role", "status");
  linea.textContent = que === null ? `${tx("linea")} ` : que === "noSePudo" ? `${tx("noSePudo")} ` : tx(que);
  if (que === null || que === "noSePudo") {
    const boton = document.createElement("button");
    boton.type = "button";
    boton.className = "mini ghost";
    boton.dataset.buscarOtros = "1";
    boton.textContent = tx("boton");
    boton.addEventListener("click", () => void buscar(o));
    linea.append(boton);
  }
  o.antesDe.before(linea);
}

async function buscar(o: OfertaDeBuscar): Promise<void> {
  const decir = (que: "buscando" | "listo" | "nada" | "noSePudo" | null): void => {
    estado = que === null ? null : { organizer: o.organizer, que };
    pintarLaOferta(o);
  };
  decir("buscando");
  let reloj: ReturnType<typeof setTimeout> | undefined;
  try {
    const tope = new Promise<never>((_listo, mal) => {
      reloj = setTimeout(() => mal(new Error("sin-modulo")), TOPE_DEL_MODULO_MS);
    });
    await Promise.race([cargarLlave(), tope]);
  } catch {
    return decir("noSePudo");
  } finally {
    clearTimeout(reloj);
  }
  const lp = laLlave();
  if (!lp || !o.sigue()) return decir(lp ? null : "noSePudo");
  const alSaber = async (): Promise<void> => {
    decir("buscando");
    const antes = o.cuantos();
    const got = await o.preguntar().catch(() => null);
    if (!o.sigue()) return decir(null);
    if (!got) return decir("noSePudo");
    // Recién con los sorteos en la lista se da por buscado: saber las cuentas, o que la cadena no conteste, no alcanza.
    anotarMisCuentas(redDeLaPagina(), o.organizer, [], almacen(), Date.now());
    o.poner(got);
    decir(o.cuantos() > antes ? "listo" : "nada");
  };
  // Con la sesión del portero todavía en la pestaña no hace falta Google. Si no, la pantalla de confirmar.
  if (await lp.refrescarMisCuentas()) return alSaber();
  if (!o.sigue()) return decir(null);
  // La línea vuelve como estaba: si la persona cierra la pantalla sin confirmar, la oferta sigue ahí.
  decir(null);
  lp.buscarMisCuentas(accionesSinLista(document.querySelector<HTMLElement>(`#${ID} button`)), () => void alSaber());
}

/* ------------------------------------------------ traer la lista de un sorteo sellado en otro aparato */

/** Lo que hace falta de la fila: la huella y cuántos son. */
export interface FilaSinLista {
  listHash: string;
  count: number;
  prize: string;
}

const esLaLista = (fila: FilaSinLista, names: string[]): boolean => names.length === fila.count && bytesToHex(listHash(names)) === fila.listHash;

/**
 * Consigue la lista de un sorteo sellado en otro aparato y sigue con ella: la que ya está en la página, si es la misma, o la que la
 * persona pega. Solo sigue si la huella coincide. Con otro sorteo en pantalla no se pisa: lo dice.
 */
export function traerLaLista(fila: FilaSinLista, seguir: (names: string[]) => void): void {
  const enPantalla = (): boolean => app.frozen !== null || !!app.drawn;
  if (!enPantalla()) {
    const deLaPagina = parseNames();
    if (esLaLista(fila, deLaPagina)) return seguir(deLaPagina);
  }
  const dlg = abrirDialogo({ titulo: tx("traerTitulo") });
  const linea = document.createElement("p");
  linea.textContent = tx("traerLinea");
  const cuadro = document.createElement("textarea");
  cuadro.className = "rearmar-ta";
  cuadro.rows = 7;
  cuadro.spellcheck = false;
  cuadro.setAttribute("aria-label", tx("traerCuadro"));
  const salida = document.createElement("p");
  salida.className = "note";
  salida.setAttribute("role", "alert");
  dlg.cuerpo.append(linea, cuadro, salida);
  const boton = botonPrincipal(tx("traerBoton"));
  boton.addEventListener("click", () => {
    if (enPantalla()) {
      salida.textContent = tx("traerOcupada");
      return;
    }
    const names = canonicalList(cuadro.value);
    if (!esLaLista(fila, names)) {
      salida.textContent = names.length === fila.count ? tx("traerOtra") : tx("traerCuantos").replace("{n}", String(names.length)).replace("{m}", String(fila.count));
      return;
    }
    dlg.cerrar();
    seguir(names);
  });
  dlg.pie.append(boton);
  if (enPantalla()) salida.textContent = tx("traerOcupada");
  cuadro.focus();
}
