import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { scValToNative, type xdr } from "@stellar/stellar-sdk";
import { describe, expect, it } from "vitest";
import type { FirstSeal } from "../../protocol/v3/evento";
import { argumentosDe, type Llamada } from "./argumentos";
import {
  APERTURA,
  APERTURA_HECHA,
  AVISOS,
  EVENTO,
  PRIMERA_TANDA,
  SELLO,
  TANDA,
  TEMAS,
  nombreEnLaRed,
  type CamposDeTanda,
  type NombreDeAviso,
  type Tabla,
  type Tipo,
  type TipoSimple,
} from "./forma";

/**
 * Las tablas de `forma.ts` contra las de la especificación (docs/protocolo-v3.md §9.5). Una prueba del contrato compara esas
 * mismas tablas con la interfaz del `.wasm`, tipo por tipo: así la capa queda atada al contrato final antes de que haya una sola
 * transacción suya.
 */

/** Cómo se llama en la especificación cada tipo de campo. */
const EN_EL_DOCUMENTO: { readonly [T in TipoSimple]: string } = {
  u32: "u32",
  u64: "u64",
  siNo: "bool",
  texto: "String",
  cuenta: "Address",
  cuentas: "Vec<Address>",
  huella: "BytesN<32>",
  firma: "BytesN<96>",
  firmaComprimida: "BytesN<48>",
  lineas: "Vec<u32>",
  lineasJuntas: "Bytes",
  listaAnunciada: "ListLock",
  vuelta: "Pool",
  cuando: "When",
};
const enElDocumento = (tipo: Tipo): string => (tipo.endsWith("?") ? `Option<${EN_EL_DOCUMENTO[tipo.slice(0, -1) as TipoSimple]}>` : EN_EL_DOCUMENTO[tipo as TipoSimple]);

/** Las filas de §9.5, por la primera celda. */
const documento = readFileSync(resolve(import.meta.dirname, "../../../docs/protocolo-v3.md"), "utf8");
const filas = new Map(
  (documento.split("### 9.5 ")[1]?.split("### 9.6 ")[0] ?? "")
    .split(/\r?\n/)
    .filter((renglon) => renglon.startsWith("| `"))
    .map((renglon) => {
      const [nombre = "", ...celdas] = renglon.replace(/^\| | \|$|`/g, "").split(" | ");
      return [nombre, celdas] as const;
    }),
);

/** Los campos de una celda, en su orden, con las dos cosas que las tablas dicen con palabras. */
function campos(celda = ""): [nombre: string, tipo: string][] {
  return celda.split(", ").flatMap((parte): [string, string][] => {
    if (parte === "los nueve campos de Setup") return campos(filas.get("Setup")?.[0]);
    if (parte === "Los de SealArgs sin valid_until ni prev_signature") return campos(filas.get("SealArgs")?.[0]).filter(([c]) => !["valid_until", "prev_signature"].includes(c));
    const [nombre = "", tipo = ""] = parte.split(": ");
    return [[nombre, tipo]];
  });
}

const mios = (tabla: { readonly [campo: string]: Tipo }): { [nombre: string]: string } =>
  Object.fromEntries(Object.entries(tabla).map(([campo, tipo]) => [nombreEnLaRed(campo), enElDocumento(tipo)]));

describe("las tablas son las de la especificación", () => {
  it.each([
    ["Setup", APERTURA],
    ["FirstBatch", PRIMERA_TANDA],
    ["SealArgs", SELLO],
    ["OpenReceipt", APERTURA_HECHA],
    ["Event", EVENTO],
    ["Batch", TANDA],
  ] as const)("%s", (estructura, tabla) => {
    expect(mios(tabla)).toEqual(Object.fromEntries(campos(filas.get(estructura)?.[0])));
  });

  it.each(Object.keys(AVISOS) as NombreDeAviso[])("el aviso %s: sus temas en orden, y el resto en el dato", (aviso) => {
    const [temas, dato] = filas.get(aviso) ?? [];
    const lugares: { readonly [campo: string]: number } = TEMAS[aviso];
    const tipos = mios(AVISOS[aviso]);
    const enOrden = Object.keys(lugares).sort((x, y) => (lugares[x] ?? 0) - (lugares[y] ?? 0));
    expect(enOrden.map((campo) => [campo, tipos[campo]])).toEqual(campos(temas));
    expect(Object.fromEntries(Object.entries(tipos).filter(([campo]) => !(campo in lugares)))).toEqual(Object.fromEntries(campos(dato)));
    // Con el nombre son cuatro como mucho, que es lo que admite un filtro. Los lugares van seguidos desde el cero.
    expect(enOrden.map((campo) => lugares[campo])).toEqual([0, 1, 2].slice(0, enOrden.length));
  });

  it("la marca del `Option` está atada a los tipos del protocolo: no compila si falta ni si sobra", () => {
    // @ts-expect-error Los elegidos pueden ser null hasta que se graba la tanda: les falta la marca.
    const leFalta = { ...TANDA, selected: "lineas" } as const satisfies Tabla<CamposDeTanda>;
    // @ts-expect-error La cantidad no puede ser null: le sobra la marca.
    const leSobra = { ...TANDA, count: "u32?" } as const satisfies Tabla<CamposDeTanda>;
    expect([mios(leFalta), mios(leSobra)]).not.toContainEqual(mios(TANDA));
  });
});

/** El tipo de un argumento ya escrito, como lo llama el documento. Una estructura se reconoce por cuántos campos lleva. */
function tipoDe(v: xdr.ScVal): string {
  if (v.type === "scvBytes") return `BytesN<${(scValToNative(v) as Uint8Array).length}>`;
  if (v.type === "scvMap") return ["Setup", "FirstBatch", "SealArgs"].find((e) => campos(filas.get(e)?.[0]).length === v.map?.length) ?? "otra";
  const sueltos: { readonly [tipo: string]: string } = { scvAddress: "Address", scvU32: "u32", scvU64: "u64", scvVec: "Vec<u32>" };
  return sueltos[v.type] ?? v.type;
}

describe("las llamadas llevan los argumentos de la especificación, en su orden", () => {
  const huella = "ab".repeat(32);
  const cuenta = "GB6LHH6XV7SHZCLBLTQJB3TQZJWMM2JQGPEL44HEDXGNVYZ5QC5DXXGY";
  const tanda: FirstSeal = { addCount: 2, addHash: huella, retire: [], absent: [], prizes: 1, alternates: 0, pool: "remaining", when: { now: 30 }, program: huella, meta: "" };
  const setup = { devices: [], flags: 0, maxBatches: 0, notBefore: 0n, endsAt: 9n, tailDays: 7, listLock: null, terms: huella, meta: "" };
  const llamadas: readonly Llamada[] = [
    { metodo: "open", args: { ...setup, organizer: cuenta, key: huella, first: tanda, validUntil: 9n } },
    { metodo: "seal", id: huella, args: { ...tanda, by: cuenta, batch: 2, validUntil: 9n } },
    { metodo: "draw", id: huella, args: { batch: 1, signature: new Uint8Array(96) } },
    { metodo: "close", id: huella, args: { by: cuenta, openedAt: 5n, batches: 2, absent: [0] } },
  ];

  // En cada una no hay dos del mismo tipo, así que el orden de los tipos es el de los argumentos.
  it.each(llamadas.map((l) => [l.metodo, l] as const))("%s", (metodo, llamada) => {
    const pide = campos(filas.get(metodo)?.[0]).map(([, tipo]) => tipo.replace(/^Option<(.*)>$/, "$1"));
    expect(new Set(pide).size).toBe(pide.length);
    expect(argumentosDe(llamada).map(tipoDe)).toEqual(pide);
  });
});
