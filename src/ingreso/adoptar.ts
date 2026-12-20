/**
 * Lo de antes de quien entra con el ingreso propio (#557), en este navegador: lo que el servicio dice que es suyo (`las-de-antes.ts`)
 * se recuerda a nombre de la persona, con su marca (`dueno.ts`), para tenerlo al retomar sin esperar al servicio.
 *
 * - `recordarLoDeAntes`, al retomar y al entrar, antes de poner la sesión: lo anotado en una visita anterior.
 * - `adoptarLoDeAntes`, cada vez que el estado contesta: suma sus cuentas de antes y las marcas de las cuentas de sellar de este
 *   aparato que el servicio lista entre sus llaves. Solo suma: lo que el servicio ya dijo una vez no se olvida si una lectura no lo
 *   trae. Si el estado no contesta, no se llama y nada cambia.
 *
 * Nunca se borra ni se reescribe lo que estaba a nombre de la cuenta de antes: queda igual para la vuelta atrás.
 */
import { esDe, esMarca, marcaPara } from "../llave/dueno";
import { claveDeLasCuentas } from "../llave/sin-resolver";
import { loDeAntes, ponerLoDeAntes, type LoDeAntes } from "./las-de-antes";

/** Dónde se anota lo de antes de cada persona de este navegador. */
export const claveDeLoDeAntes = (red: string): string => `tinkazo.ingreso.antes.${red}`;
/** Cuántas personas, y cuántas cuentas y marcas por persona, como mucho. */
export const MAX_PERSONAS_CON_ANTES = 12;
export const MAX_DE_ANTES = 50;

type Almacen = Pick<Storage, "getItem" | "setItem">;

const esCuentaG = (x: unknown): x is string => typeof x === "string" && /^G[A-Z2-7]{55}$/.test(x);

function filas(almacen: Pick<Storage, "getItem"> | null, clave: string): Array<Record<string, unknown>> {
  try {
    const texto = almacen?.getItem(clave);
    if (!texto) return [];
    const lista: unknown = JSON.parse(texto);
    return Array.isArray(lista) ? lista.filter((x): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x)) : [];
  } catch {
    return [];
  }
}

const sinRepetir = <T>(xs: readonly T[]): T[] => [...new Set(xs)];

/** Lo de antes que anotó este navegador para `persona`, o nada. */
function anotado(red: string, persona: string, almacen: Pick<Storage, "getItem"> | null): LoDeAntes {
  const fila = filas(almacen, claveDeLoDeAntes(red)).find((x) => esMarca(x.dueno) && esDe(x.dueno, persona));
  const cuentas = Array.isArray(fila?.cuentas) ? fila.cuentas.filter(esCuentaG) : [];
  const marcas = Array.isArray(fila?.marcas) ? fila.marcas.filter(esMarca) : [];
  return { cuentas: sinRepetir(cuentas).slice(0, MAX_DE_ANTES), marcas: sinRepetir(marcas).slice(0, MAX_DE_ANTES) };
}

/** Pone en la página lo de antes que este navegador anotó para `persona`. Nunca lanza. */
export function recordarLoDeAntes(red: string, persona: string, almacen: Pick<Storage, "getItem"> | null): void {
  const lo = anotado(red, persona, almacen);
  const ya = loDeAntes(persona);
  ponerLoDeAntes(persona, { cuentas: sinRepetir([...ya.cuentas, ...lo.cuentas]).slice(0, MAX_DE_ANTES), marcas: sinRepetir([...ya.marcas, ...lo.marcas]).slice(0, MAX_DE_ANTES) });
}

/**
 * Suma lo que dijo el estado: `cuentas` (las G de antes) y `llaves` (las cuentas de sellar de la persona). Las marcas son las de las
 * cuentas de sellar de este aparato cuya cuenta está en `llaves`. Lo anota en el navegador y dice si cambió algo. Nunca lanza.
 */
export function adoptarLoDeAntes(red: string, persona: string, dijo: { cuentas: readonly string[]; llaves: readonly string[] }, almacen: Almacen | null): boolean {
  const ya = loDeAntes(persona);
  const marcas = filas(almacen, claveDeLasCuentas(red))
    .filter((x) => typeof x.cuenta === "string" && dijo.llaves.includes(x.cuenta) && esMarca(x.dueno))
    .map((x) => x.dueno as string);
  const nuevo: LoDeAntes = {
    cuentas: sinRepetir([...ya.cuentas, ...dijo.cuentas.filter(esCuentaG)]).slice(0, MAX_DE_ANTES),
    marcas: sinRepetir([...ya.marcas, ...marcas]).slice(0, MAX_DE_ANTES),
  };
  const cambio = nuevo.cuentas.length !== ya.cuentas.length || nuevo.marcas.length !== ya.marcas.length;
  ponerLoDeAntes(persona, nuevo);
  if (!almacen || (nuevo.cuentas.length === 0 && nuevo.marcas.length === 0)) return cambio;
  // Las filas de las demás personas quedan. La de esta persona se reemplaza por la de ahora, que ya la incluye.
  const otras = filas(almacen, claveDeLoDeAntes(red)).filter((x) => esMarca(x.dueno) && !esDe(x.dueno, persona));
  try {
    almacen.setItem(claveDeLoDeAntes(red), JSON.stringify([...otras, { dueno: marcaPara(persona), ...nuevo }].slice(-MAX_PERSONAS_CON_ANTES)));
  } catch {
    /* sin almacén o lleno: vale para esta página, y la próxima lectura del estado lo vuelve a decir */
  }
  return cambio;
}
