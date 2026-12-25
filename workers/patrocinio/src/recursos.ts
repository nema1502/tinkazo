/**
 * Lo que declara una transacción contra lo que dijo su simulación. La red cobra lo declarado, entre bien o falle, y una transacción
 * que declara menos entradas o menos recursos de los que usa falla. El portero paga solo la que cuadra con la simulación.
 *
 * Las entradas tienen que ser las mismas, y cada una para lo mismo, leer o escribir. Una de más también puede hacer fallar la transacción:
 * la red cuenta sus bytes aunque el contrato no la toque. Dos simulaciones de lo mismo dan las mismas entradas, así que al sitio le salen
 * siempre iguales, salvo que en el medio haya entrado otra cosa.
 *
 * El sitio arma la suya con lo que le contestó su propia simulación, unos segundos antes que la del portero, y la simulación ya trae
 * sumado su propio margen, igual en las dos. Por eso declarar de menos no le sirve a nadie, y casi no se tolera.
 */
import { xdr } from "@stellar/stellar-sdk/base";
import { leerLlamada } from "./lista-blanca";

/** Para arriba, hasta un cuarto más que la simulación. */
const pasado = (declarado: number, simulado: number): boolean => declarado * 4 > simulado * 5;
/**
 * Para abajo, hasta un 2 % menos en las instrucciones y en el monto: es menos que el margen que la simulación ya les sumó, y cubre lo que
 * cambia de una a otra. Los bytes no llevan ese margen, así que declarar uno menos ya hace fallar la transacción: tienen que alcanzar justo.
 */
const corto = (declarado: number, simulado: number): boolean => declarado * 100 < simulado * 98;
/**
 * Lo que puede sumar, además, una transacción con el permiso de una cuenta. El sitio la simula sin el permiso puesto, y en ese modo la red
 * puede contar lo que cuesta comprobar una firma (unas 377.000 instrucciones). El portero la simula con el permiso, y ahí no se cuenta.
 */
export const INSTRUCCIONES_DEL_PERMISO = 400_000;

/** En qué no cuadra: las entradas (`huella`) o los números. `restaurar`: usa algo archivado que no declara. */
export type NoCuadra = "huella" | "instrucciones" | "bytes" | "monto" | "restaurar";

const mismas = (a: readonly xdr.LedgerKey[], b: readonly xdr.LedgerKey[]): boolean => {
  const [de, en] = [a, b].map((k) => new Set(k.map((x) => x.toXDR("base64")))) as [Set<string>, Set<string>];
  return de.size === en.size && [...de].every((k) => en.has(k));
};

/**
 * En qué no cuadra la transacción con su simulación, o null si cuadra. `datos` es el `SorobanTransactionData` que devolvió, en base64.
 * Lanza si alguno de los dos no se entiende.
 */
export function noCuadra(xdrTx: string, sim: { datos: string; minResourceFee: number }): NoCuadra | null {
  const leida = leerLlamada(xdrTx);
  if (!leida.ok || leida.sobre.tx.ext.type !== "sorobanData") throw new Error("sin-recursos");
  const declara = leida.sobre.tx.ext.value;
  const usa = xdr.SorobanTransactionData.fromXDR(sim.datos, "base64");
  if (usa.ext.type === "resourceExt" && usa.ext.value.archivedSorobanEntries.length > 0) return "restaurar";

  const [d, u] = [declara.resources, usa.resources];
  if (!mismas(d.footprint.readOnly, u.footprint.readOnly) || !mismas(d.footprint.readWrite, u.footprint.readWrite)) return "huella";

  const [instrucciones, simuladas] = [Number(d.instructions), Number(u.instructions)];
  const delPermiso = leida.invocacion.auth.length > 0 ? INSTRUCCIONES_DEL_PERMISO : 0;
  if (corto(instrucciones, simuladas) || pasado(instrucciones - delPermiso, simuladas)) return "instrucciones";
  const bytes = [[d.diskReadBytes, u.diskReadBytes], [d.writeBytes, u.writeBytes]].map(([a, b]) => [Number(a), Number(b)] as const);
  if (bytes.some(([declarados, simulados]) => declarados < simulados || pasado(declarados, simulados))) return "bytes";
  const monto = Number(declara.resourceFee);
  return corto(monto, sim.minResourceFee) || pasado(monto, sim.minResourceFee) ? "monto" : null;
}
