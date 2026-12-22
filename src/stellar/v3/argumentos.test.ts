import { xdr } from "@stellar/stellar-sdk";
import { describe, expect, it } from "vitest";
import vectores from "../../../docs/vectors-v3.json";
import type { FirstSeal, OpenArgs } from "../../protocol/v3/evento";
import { argumentosDe, operacionV3, type Llamada } from "./argumentos";
import { escribir, escribirCampos, leer, leerCampos } from "./codigo";
import ensayo from "./fixtures/ensayo.json";
import { APERTURA, PRIMERA_TANDA, SELLO, nombreEnLaRed, type Tipo, type Valores } from "./forma";

type Tabla = { readonly [campo: string]: Tipo };
const b64 = (v: xdr.ScVal): string => v.toXDR("base64");

/** Lo que una operación le pasa al contrato. */
function invocacion(op: xdr.Operation | undefined): { contrato: string; metodo: string; args: readonly xdr.ScVal[] } {
  const cuerpo = op?.body;
  if (cuerpo?.type !== "invokeHostFunction") throw new Error("otra operación");
  const funcion = cuerpo.invokeHostFunctionOp.hostFunction;
  if (funcion.type !== "hostFunctionTypeInvokeContract") throw new Error("otra función");
  const { contractAddress, functionName, args } = funcion.invokeContract;
  return { contrato: contractAddress.toXDR("hex"), metodo: functionName.toString(), args };
}
function deLaRed(envelopeXdr: string): ReturnType<typeof invocacion> {
  const sobre = xdr.TransactionEnvelope.fromXDR(envelopeXdr, "base64");
  if (sobre.type !== "envelopeTypeTx") throw new Error("otro sobre");
  return invocacion(sobre.v1.tx.operations[0]);
}

/** Los argumentos de la red como los objetos de la referencia. */
function leerLlamada(metodo: string, args: readonly xdr.ScVal[]): Llamada {
  const uno = <T extends Tipo>(tipo: T, i: number): NonNullable<Valores[T]> => {
    const valor = args[i] && leer(tipo, args[i]);
    if (valor === null || valor === undefined) throw new Error(`el argumento ${i} de ${metodo} no se entiende`);
    return valor as NonNullable<Valores[T]>;
  };
  const campos = (tabla: Tabla, i: number): object => {
    const leida = args[i] && leerCampos(tabla, args[i]);
    expect(leida?.otros, metodo).toEqual({});
    return leida?.campos ?? {};
  };
  switch (metodo) {
    case "open":
      return {
        metodo,
        args: {
          organizer: uno("cuenta", 0),
          key: uno("huella", 1),
          ...(campos(APERTURA, 2) as Omit<OpenArgs, "organizer" | "key" | "time" | "validUntil" | "first">),
          first: args[3]?.type === "scvVoid" ? null : (campos(PRIMERA_TANDA, 3) as FirstSeal),
          validUntil: uno("u64", 4),
        },
      };
    case "seal":
      return { metodo, id: uno("huella", 1), args: { by: uno("cuenta", 0), batch: uno("u32", 2), ...(campos(SELLO, 3) as FirstSeal & { validUntil: bigint }) } };
    case "draw":
      return { metodo, id: uno("huella", 0), args: { batch: uno("u32", 1), signature: uno("firma", 2) } };
    default:
      throw new Error(`otra llamada: ${metodo}`);
  }
}

/**
 * La muestra es de un contrato de ensayo anterior al final. Abrir, sellar y grabar piden lo mismo en los dos. El cierre no: ahora
 * lleva además la hora de la apertura (§5.5), y va aparte.
 */
const IGUALES = ensayo.transacciones.filter((t) => t.metodo !== "close");

describe("los argumentos del contrato v3", () => {
  it.each(IGUALES.map((t) => [t.metodo, t.hash.slice(0, 8), t.envelopeXdr] as const))("%s da los mismos bytes que la transacción %s de la red", (metodo, _hash, sobre) => {
    const real = deLaRed(sobre);
    expect(real.metodo).toBe(metodo);
    const llamada = leerLlamada(metodo, real.args);
    expect(argumentosDe(llamada).map(b64)).toEqual(real.args.map(b64));
    // La operación entera: la misma función del mismo contrato.
    const armada = invocacion(operacionV3(ensayo.contrato, llamada));
    expect({ ...armada, args: armada.args.map(b64) }).toEqual({ ...real, args: real.args.map(b64) });
  });

  it("la muestra trae una tanda que graba la anterior, una que no, y ausencias", () => {
    const sellos = ensayo.transacciones.map((t) => deLaRed(t.envelopeXdr)).flatMap((l) => (l.metodo === "seal" ? [leerLlamada(l.metodo, l.args)] : []));
    const args = sellos.flatMap((s) => (s.metodo === "seal" ? [s.args] : []));
    expect(args.map((a) => a.prevSignature?.length ?? null)).toEqual([null, 96]);
    expect(args.map((a) => a.absent)).toEqual([[0], []]);
  });

  it("una apertura sin su primera tanda la manda vacía", () => {
    const llamada = leerLlamada("open", deLaRed(ensayo.transacciones[0]?.envelopeXdr ?? "").args);
    if (llamada.metodo !== "open") throw new Error("otra llamada");
    const { first: _primera, ...sinTanda } = llamada.args;
    expect(argumentosDe({ metodo: "open", args: sinTanda })[3]?.type).toBe("scvVoid");
  });
});

/**
 * El documento no trae un cierre entero, pero sí un caso de cada uno de sus tipos: la cuenta en `event_id`, y los otros cuatro
 * adentro de `SealArgs`.
 */
describe("los argumentos del cierre", () => {
  interface SelloDelDocumento {
    readonly value: { readonly add_hash: string; readonly valid_until: number; readonly add_count: number; readonly absent: readonly number[] };
    readonly xdr: string;
  }
  const hex = (v: xdr.ScVal): string => v.toXDR("hex");
  const cuenta = vectores.event_id[0] as { organizer: string; address_xdr: string };
  const { value, xdr: sello } = vectores.encoding.find((c) => c.type === "SealArgs") as unknown as SelloDelDocumento;
  /** Los bytes de un campo de ese sello, tal como están en el documento. */
  const bytesDe = (campo: string): string => {
    const mapa = xdr.ScVal.fromXDR(sello, "hex");
    const fila = mapa.type === "scvMap" ? mapa.map?.find((f) => f.key.type === "scvSymbol" && f.key.sym.toString() === campo) : undefined;
    if (!fila || !sello.includes(hex(fila.val))) throw new Error(`el documento no trae ${campo}`);
    return hex(fila.val);
  };

  it("tienen los bytes del documento, con la hora de la apertura en el tercer lugar", () => {
    const args = { by: cuenta.organizer, openedAt: BigInt(value.valid_until), batches: value.add_count, absent: value.absent };
    const llamada: Llamada = { metodo: "close", id: value.add_hash, args };
    expect(argumentosDe(llamada).map(hex)).toEqual([cuenta.address_xdr, bytesDe("add_hash"), bytesDe("valid_until"), bytesDe("add_count"), bytesDe("absent")]);
    expect(invocacion(operacionV3(ensayo.contrato, llamada)).metodo).toBe("close");
  });

  it("sin esa hora, son los del cierre que entró en el contrato de ensayo", () => {
    const real = deLaRed(ensayo.transacciones.find((t) => t.metodo === "close")?.envelopeXdr ?? "").args;
    const [by, id, batches, absent] = real as [xdr.ScVal, xdr.ScVal, xdr.ScVal, xdr.ScVal];
    const llamada: Llamada = {
      metodo: "close",
      id: leer("huella", id) ?? "",
      args: { by: leer("cuenta", by) ?? "", openedAt: 1n, batches: leer("u32", batches) ?? -1, absent: leer("lineas", absent) ?? [-1] },
    };
    expect(argumentosDe(llamada).filter((_, i) => i !== 2).map(b64)).toEqual(real.map(b64));
  });
});

/** Un caso escrito con los nombres de la red y los números de 64 bits como número o texto. */
interface Caso {
  readonly type: string;
  readonly value: unknown;
  readonly xdr: string;
}
const TABLAS: { readonly [tipo: string]: Tabla } = { Setup: APERTURA, FirstBatch: PRIMERA_TANDA, SealArgs: SELLO };
const SUELTOS: { readonly [tipo: string]: Tipo } = { ListLock: "listaAnunciada", Pool: "vuelta", When: "cuando" };

/** El valor del caso como lo tiene la aplicación. */
function delCaso(tipo: Tipo, valor: unknown): unknown {
  if (tipo === "u64") return BigInt(valor as number | string);
  if (tipo === "firma?") return valor === undefined ? null : Uint8Array.from(Buffer.from(valor as string, "hex"));
  if (tipo === "cuando" && "at" in (valor as object)) return { at: BigInt((valor as { at: number | string }).at) };
  return valor;
}

describe("cada tipo se escribe como lo escribe el contrato", () => {
  const casos = vectores.encoding as unknown as readonly Caso[];

  it("están los seis tipos", () => {
    expect(new Set(casos.map((c) => c.type))).toEqual(new Set([...Object.keys(TABLAS), ...Object.keys(SUELTOS)]));
  });

  it.each(casos.map((c, i) => [`${c.type}, caso ${i}`, c] as const))("%s, de ida y de vuelta", (_nombre, c) => {
    const tabla = TABLAS[c.type];
    if (tabla) {
      const crudo = c.value as Record<string, unknown>;
      const campos = Object.fromEntries(Object.entries(tabla).map(([campo, tipo]) => [campo, delCaso(tipo, crudo[nombreEnLaRed(campo)])]));
      expect(escribirCampos(tabla, campos).toXDR("hex")).toBe(c.xdr);
      expect(leerCampos(tabla, xdr.ScVal.fromXDR(c.xdr, "hex"))).toEqual({ campos, otros: {} });
      return;
    }
    const tipo = SUELTOS[c.type] as Tipo;
    const valor = delCaso(tipo, c.value) as Valores[Tipo] | null;
    expect(escribir(tipo, valor).toXDR("hex")).toBe(c.xdr);
    expect(leer(tipo, xdr.ScVal.fromXDR(c.xdr, "hex"))).toEqual(valor);
  });

  it("un valor que no entra en su tipo no sale de la aplicación, y el error dice qué campo es", () => {
    const real = leerCampos(PRIMERA_TANDA, xdr.ScVal.fromXDR(casos.find((c) => c.type === "FirstBatch")?.xdr ?? "", "hex"));
    const con = (campo: string, valor: unknown) => (): unknown => escribirCampos(PRIMERA_TANDA, { ...real?.campos, [campo]: valor });
    expect(con("prizes", 1)).not.toThrow();
    const malos: [string, unknown][] = [
      ["prizes", -1],
      ["addCount", 2 ** 32],
      ["addHash", "AB".repeat(32)],
      ["program", "00"],
      ["retire", [1.5]],
      ["when", { now: -1 }],
      ["pool", undefined],
    ];
    for (const [campo, valor] of malos) expect(con(campo, valor), campo).toThrow(new RegExp(`^${nombreEnLaRed(campo)}: `));
    expect(() => escribir("firma", new Uint8Array(48))).toThrow(RangeError);
    for (const mala of ["ab".repeat(47), "AB".repeat(48)]) expect(() => escribir("firmaComprimida", mala)).toThrow(RangeError);
    expect(() => escribir("u64", -1n)).toThrow(RangeError);
    // Sin valor va solo donde el contrato lo deja: la firma del sello anterior, y no la de una grabación.
    expect(escribir("firma?", null).type).toBe("scvVoid");
    expect(() => escribir("firma", null)).toThrow(/falta un campo/);
  });

  it("lo que vino con otra forma es desconocido, nunca un valor a medias", () => {
    const { scvVec, scvU32, scvSymbol, scvBytes, scvString } = xdr.ScVal;
    const raros: [Tipo, xdr.ScVal][] = [
      ["u32", scvString("3")],
      ["lineas", scvVec([scvU32(1), scvString("2")])],
      ["huella", scvBytes(new Uint8Array(31))],
      ["firmaComprimida", scvBytes(new Uint8Array(96))],
      ["lineasJuntas", scvBytes(new Uint8Array(5))],
      ["listaAnunciada", scvVec([scvSymbol("Announced")])],
      ["vuelta", scvVec([scvSymbol("Otra")])],
      ["cuando", scvVec([scvSymbol("Otro"), scvU32(1)])],
      ["cuando", scvVec([])],
      ["texto", scvU32(1)],
    ];
    for (const [tipo, valor] of raros) expect(leer(tipo, valor), tipo).toBeUndefined();
    expect(leer("lineas", scvVec([]))).toEqual([]);
    expect(leerCampos(APERTURA, scvU32(1))).toBeNull();
  });

  it("un vacío es `null` solo donde el contrato declara un `Option`, y en el resto es desconocido", () => {
    const vacio = xdr.ScVal.scvVoid();
    expect([leer("lineas?", vacio), leer("lineas", vacio)]).toEqual([null, undefined]);
    // Con valor, los dos leen lo mismo, y lo que no se entiende es desconocido también en un `Option`.
    const dos = xdr.ScVal.scvVec([xdr.ScVal.scvU32(2)]);
    expect([leer("lineas?", dos), leer("lineas", dos), leer("lineas?", xdr.ScVal.scvU32(2))]).toEqual([[2], [2], undefined]);
    // La lista sin anunciar es su variante, no un vacío (§9.5).
    expect([leer("listaAnunciada", escribir("listaAnunciada", null)), leer("listaAnunciada", vacio)]).toEqual([null, undefined]);
  });
});
