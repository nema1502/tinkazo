/**
 * Lo mismo que `comprobar.ts`, para un sorteo del contrato nuevo (`docs/protocolo-v3.md`): un evento guarda varios, cada uno con
 * la lista hasta ahí, sus premios y sus suplentes. Baja aparte porque lee con la librería de Stellar, y solo si la consulta es de
 * uno de esos.
 */
import { bytesToHex } from "../protocol/quicknet";
import { commitmentsOf } from "../protocol/v3/lista";
import { redV3 } from "../stellar/v3/contrato";
import { leerTanda } from "../stellar/v3/lecturas";
import { lugarDe, puestosDe, SIN_LEER, type Consulta, type Dictamen, type Renglon } from "./comprobar";

export interface TandaQueSeComprueba {
  evento: string;
  /** Qué número de sorteo es, dentro del evento, contando desde 1. */
  numero: number;
  /** Cuántas personas había en la lista en cada sorteo, del primero a este. */
  cantidades: readonly number[];
  /** La sal de quienes llegaron en cada uno, si la lista creció. */
  sales?: ReadonlyMap<number, string>;
  /** Cuántos de los que se ven, al final, son suplentes. */
  suplentes: number;
}

export async function comprobarTanda(c: Consulta, t: TandaQueSeComprueba, leer: typeof leerTanda = leerTanda): Promise<Dictamen> {
  const red = redV3(c.red);
  const personas = t.cantidades[t.numero - 1];
  if (!red || !c.lista || !c.ronda || personas === undefined || personas > c.lista.length || (c.contrato && c.contrato !== red.contractId)) return SIN_LEER;
  const { tanda } = await leer(red, t.evento, t.numero);
  // Estas entradas vencen y la red las borra: que falte no quiere decir que no haya existido.
  if (!tanda || c.signal?.aborted || tanda.round === undefined || tanda.count === undefined || !tanda.commitment) return SIN_LEER;
  const lista = c.lista.slice(0, personas);
  const huellas = commitmentsOf(lista, t.cantidades.slice(0, t.numero), t.sales);
  // El contrato no acepta un sello a menos de 30 segundos de su número, y no guarda la hora: va sin cuánto pasó.
  const mismaRonda = Number(tanda.round) === c.ronda;
  const mismaLista = tanda.count === personas && tanda.commitment === bytesToHex(huellas[t.numero - 1] ?? new Uint8Array());
  const { lugar, esta } = lugarDe(c, lista);
  const base = { personas, lugar: mismaLista ? lugar : null, segundos: null, puesto: null };
  const uno: Renglon = mismaRonda ? "si" : "no";
  const dos: Renglon = !mismaLista ? "no" : esta ? "si" : "no-se-supo";
  if (!tanda.selected) return { ...base, estado: mismaRonda && mismaLista ? "pendiente" : "distinto", renglones: [uno, dos, "no-se-supo"] };
  const { iguales, puesto } = puestosDe({ ...c, gano: false }, lista, tanda.selected);
  const premios = tanda.prizes ?? 0;
  const suplente = puesto !== null && puesto.n > premios;
  // Salir suplente no es haber ganado: si a la persona le dijeron que ganó, no coincide.
  const mismoResultado = iguales && tanda.alternates === t.suplentes && premios + t.suplentes === tanda.selected.length
    && !(c.gano && c.persona !== null && (puesto === null || suplente));
  const tres: Renglon = !mismaLista ? "no-se-supo" : mismoResultado ? "si" : "no";
  return {
    ...base,
    puesto: puesto && { n: suplente ? puesto.n - premios : puesto.n, suplente },
    estado: [uno, dos, tres].includes("no") ? "distinto" : esta ? "bien" : "fuera",
    renglones: [uno, dos, tres],
  };
}
