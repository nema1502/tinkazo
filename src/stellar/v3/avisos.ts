import { xdr } from "@stellar/stellar-sdk";
import { escribir, leer, leerCampos, type EstructuraLeida, type Leidos } from "./codigo";
import { ErrorDeRpc, noSirveElRpc, pedirRpc, type RedV3 } from "./contrato";
import { AVISOS, TEMAS, type CamposDelAviso, type NombreDeAviso, type Tipo, type Valores } from "./forma";

/**
 * Los avisos que publica el contrato v3 (docs/protocolo-v3.md §9.3), leídos de la red.
 *
 * La red los guarda unos 7 días y los busca de a 10.000 bloques por pedido (documentación de Stellar, `getEvents`): una
 * respuesta vacía no quiere decir que no haya más, y se sigue desde su cursor hasta llegar al último bloque.
 *
 * Los campos salen juntos, vengan en los temas o en el dato, con los nombres que les da el protocolo (`Published`). Los que
 * no vinieron son `undefined`. Una transacción que falla no publica nada.
 */

/** De dónde salió un aviso. */
export interface OrigenDelAviso {
  /** El número que le da la red. Crece con el orden en que se publicaron, y no se repite. */
  readonly numero: string;
  readonly tx: string;
  readonly bloque: number;
  /** La hora de cierre de su bloque, en segundos, o desconocida. */
  readonly hora: bigint | undefined;
  readonly otros: EstructuraLeida["otros"];
}

export type AvisoV3 = {
  [N in NombreDeAviso]: Leidos<CamposDelAviso<N>> & OrigenDelAviso & { readonly name: N; readonly id: string };
}[NombreDeAviso];

/**
 * Lo que se busca en los temas: el nombre del aviso y el valor de algunos de sus temas. Con `room` se encuentra el Sorteo #N, y
 * con `commitment`, si la misma lista se selló otra vez (§13.3).
 */
export type Busqueda = {
  [N in NombreDeAviso]: { readonly name: N } & { readonly [K in keyof (typeof TEMAS)[N] & keyof CamposDelAviso<N>]?: CamposDelAviso<N>[K] };
}[NombreDeAviso];

export interface LecturaDeAvisos {
  /** Del más viejo al más nuevo. */
  readonly avisos: readonly AvisoV3[];
  /** El primer bloque que se miró y el último, los dos adentro. */
  readonly desde: number;
  readonly hasta: number;
  /** Se pidió desde antes de lo que la red guarda, o sin decir desde cuándo: puede haber avisos más viejos que no se vieron. */
  readonly recortado: boolean;
}

export interface OpcionesDeAvisos {
  readonly desde?: number;
  readonly hasta?: number;
  readonly dormir?: (ms: number) => Promise<void>;
}

/** Cuántos avisos por pedido, y cuántas veces se vuelve a pedir uno que no salió antes de rendirse. */
export const POR_PEDIDO = 1_000;
const ESPERAS_MS = [1_000, 2_000, 4_000, 8_000] as const;
/** La red borra el bloque más viejo cada vez que cierra uno: se empieza un poco después para que no se borre en el camino. */
export const RESGUARDO = 12;

/**
 * El filtro de temas de una búsqueda: hasta el último que se pide, y después `**`, que vale por los que haya. Un `*` pide que ese
 * tema exista: puesto de más, dejaría afuera sin avisar los de un contrato con menos temas, como el de ensayo. La red admite
 * cuatro segmentos, contando el nombre y sin contar `**`.
 */
export function filtroDe(b: Busqueda): string[] {
  const lugares: { readonly [campo: string]: number } = TEMAS[b.name];
  const tipos: { readonly [campo: string]: Tipo } = AVISOS[b.name];
  const valores = b as unknown as { readonly [campo: string]: Valores[Tipo] | undefined };
  const temas = Object.entries(lugares)
    .sort(([, x], [, y]) => x - y)
    .map(([campo]) => {
      const valor = valores[campo];
      return valor === undefined ? "*" : escribir(tipos[campo] as Tipo, valor).toXDR("base64");
    });
  while (temas[temas.length - 1] === "*") temas.pop();
  return [xdr.ScVal.scvSymbol(b.name).toXDR("base64"), ...temas, "**"];
}

/** Cualquier aviso de un evento: el número del evento es el primer tema de todos. */
export const deUnEvento = (id: string): string[] => ["*", escribir("huella", id).toXDR("base64"), "**"];

const esperar = (ms: number): Promise<void> => new Promise((listo) => setTimeout(listo, ms));
/** Un nodo atrasado contesta que el bloque está fuera de lo que tiene. Un rato después ya lo tiene. */
export const fueraDeRango = (e: unknown): boolean => e instanceof ErrorDeRpc && /ledger range/i.test(e.message);
const numero = (x: unknown): number => {
  const n = typeof x === "string" && x !== "" ? Number(x) : x;
  if (typeof n !== "number" || !Number.isSafeInteger(n) || n <= 0) throw new Error("rpc-sin-respuesta: falta un número de bloque");
  return n;
};
/** El bloque de un cursor: la parte alta de su primer número. */
export const bloqueDelCursor = (cursor: string): number => {
  const m = /^(\d+)-\d+$/.exec(cursor);
  if (!m?.[1]) throw new Error("rpc-sin-respuesta: un cursor que no se entiende");
  return Number(BigInt(m[1]) >> 32n);
};

/**
 * Lee avisos del contrato, del más viejo al más nuevo. `que` es una búsqueda, el filtro de `deUnEvento` o varios filtros juntos: la red
 * admite cinco por pedido, y da los avisos que cumplen con alguno. Si un pedido no sale, se repite con el mismo cursor. Si no se pudo
 * mirar todo, lanza: una lista a medias no se devuelve como entera.
 */
export async function leerAvisos(red: RedV3, que: Busqueda | string[] | readonly string[][], opciones: OpcionesDeAvisos = {}): Promise<LecturaDeAvisos> {
  const dormir = opciones.dormir ?? esperar;
  const pedir = async (metodo: string, params?: unknown): Promise<Record<string, unknown>> => {
    for (let i = 0; ; i++) {
      try {
        return await pedirRpc(red, metodo, params);
      } catch (e) {
        const pausa = ESPERAS_MS[i];
        if (pausa === undefined || !(noSirveElRpc(e) || fueraDeRango(e))) throw e;
        await dormir(pausa);
      }
    }
  };

  const salud = await pedir("getHealth");
  const masViejo = numero(salud.oldestLedger);
  const ultimo = numero(salud.latestLedger);
  const recortado = opciones.desde === undefined || opciones.desde < masViejo;
  const desde = recortado ? Math.min(masViejo + RESGUARDO, ultimo) : (opciones.desde as number);
  const tope = opciones.hasta ?? Infinity;
  // Todavía no hay bloques que mirar.
  if (desde > ultimo || desde > tope) return { avisos: [], desde, hasta: Math.min(ultimo, tope), recortado };

  const topics = !Array.isArray(que) ? [filtroDe(que as Busqueda)] : Array.isArray(que[0]) ? que : [que];
  const filters = [{ type: "contract", contractIds: [red.contractId], topics }];
  const avisos: AvisoV3[] = [];
  let cursor: string | null = null;
  for (;;) {
    const r = await pedir("getEvents", {
      ...(cursor === null ? { startLedger: desde } : {}),
      filters,
      pagination: { limit: POR_PEDIDO, ...(cursor === null ? {} : { cursor }) },
    });
    const crudos = Array.isArray(r.events) ? (r.events as AvisoCrudo[]) : [];
    for (const crudo of crudos) {
      const aviso = leerAviso(crudo);
      if (aviso && aviso.bloque <= tope) avisos.push(aviso);
    }
    if (typeof r.cursor !== "string" || r.cursor === cursor) throw new Error("rpc-sin-respuesta: la búsqueda no avanza");
    cursor = r.cursor;
    const mirado = bloqueDelCursor(cursor);
    const fin = Math.min(numero(r.latestLedger), tope);
    // Una página llena puede haber quedado a mitad de un bloque: solo termina si ya lo pasó.
    if (mirado > fin || (mirado === fin && crudos.length < POR_PEDIDO)) return { avisos, desde, hasta: Math.min(mirado, fin), recortado };
  }
}

/** Un aviso como lo da el RPC. */
export interface AvisoCrudo {
  readonly id?: unknown;
  readonly txHash?: unknown;
  readonly ledger?: unknown;
  readonly ledgerClosedAt?: unknown;
  readonly topic?: unknown;
  readonly value?: unknown;
}

/** Lee un aviso. `null` si no es uno de los que se conocen, o si no dice de qué evento es. */
export function leerAviso(crudo: AvisoCrudo): AvisoV3 | null {
  const { id: numeroDelAviso, txHash, ledger, ledgerClosedAt, topic, value } = crudo;
  if (typeof numeroDelAviso !== "string" || typeof txHash !== "string" || typeof ledger !== "number" || !Array.isArray(topic) || typeof value !== "string") return null;
  const [primero, ...temas] = topic.map((t) => xdr.ScVal.fromXDR(String(t), "base64"));
  const name = primero?.type === "scvSymbol" ? primero.sym.toString() : "";
  if (!esNombre(name)) return null;
  const tabla: { readonly [campo: string]: Tipo } = AVISOS[name];
  const leida = leerCampos(tabla, xdr.ScVal.fromXDR(value, "base64"));
  if (!leida) return null;
  const campos = repartirTemas(tabla, Object.keys(TEMAS[name]), temas, leida.campos);
  if (typeof campos.id !== "string") return null;
  const cierre = typeof ledgerClosedAt === "string" ? Date.parse(ledgerClosedAt) : NaN;
  const hora = Number.isFinite(cierre) ? BigInt(Math.floor(cierre / 1000)) : undefined;
  return { ...campos, name, numero: numeroDelAviso, tx: txHash, bloque: ledger, hora, otros: leida.otros } as unknown as AvisoV3;
}

const esNombre = (nombre: string): nombre is NombreDeAviso => Object.prototype.hasOwnProperty.call(AVISOS, nombre);

/**
 * Los temas viajan sin nombre, en orden. Cada uno va al primer campo que falta y es de su tipo: primero los que se esperan
 * como tema y después los que faltan en el dato. Así se lee igual un contrato que pasó un campo del dato a los temas.
 */
function repartirTemas(
  tabla: { readonly [campo: string]: Tipo },
  esperados: readonly string[],
  temas: readonly xdr.ScVal[],
  delDato: EstructuraLeida["campos"],
): { readonly [campo: string]: unknown } {
  const faltan = [...new Set([...esperados, ...Object.keys(tabla)])].filter((campo) => delDato[campo] === undefined);
  const campos = new Map(Object.entries(delDato));
  for (const tema of temas) {
    const i = faltan.findIndex((campo) => leer(tabla[campo] as Tipo, tema) !== undefined);
    const campo = faltan[i];
    if (campo === undefined) continue;
    campos.set(campo, leer(tabla[campo] as Tipo, tema));
    faltan.splice(i, 1);
  }
  return Object.fromEntries(campos);
}
