/**
 * El control en vivo de la cuenta en el portero, sin red: los tres desenlaces (alterada, archivada, sin respuesta) con lo que
 * contesta la red de cada lectura, y que juzga igual que el control del sitio (los mismos jueces puros del paquete E).
 */
import { TransactionBuilder, xdr } from "@stellar/stellar-sdk/base";
import { describe, expect, it } from "vitest";
import { cuentaNacida, reglaDePermiso } from "../../../../src/llave/ayuda-de-pruebas";
import { MARGEN_DE_UN_NODO_ATRASADO_LEDGERS, VIDA_DEL_PERMISO_LEDGERS } from "../../../../src/llave/permiso";
import { ErrorDeRed } from "../red";
import { type CuentaParaControlar, controlEnVivo } from "./control-vivo";
import { claveDeCodigo, claveDeDato } from "./crear-prueba";
import type { LecturaDeEntradas, SimulacionLlave } from "./red-llave";
import { FILA, passkeyDePrueba } from "./sellar-prueba";

const ANA = passkeyDePrueba("control-ana");
const BETO = passkeyDePrueba("control-beto");
const NACIDA = cuentaNacida(FILA, ANA.llave, ANA.credencial);
const CUENTA = NACIDA.cuenta;
const ESPERADA: CuentaParaControlar = { cuenta: CUENTA, passphrase: FILA.passphrase, codigoCuenta: FILA.codigoCuenta, verificador: FILA.verificador, contrato: FILA.contrato, verificadorPermiso: FILA.verificadorPermiso, otrosContratos: FILA.otrosContratos, otrosVerificadoresPermiso: FILA.otrosVerificadoresPermiso, llave: ANA.llave, credencial: ANA.credencial };
const LEDGER = 2_000_000;

type Lectura = { tipo: "bien"; retorno: string; archivada?: boolean; codigo?: string } | { tipo: "error"; detalle: string; codigoContrato?: number } | { tipo: "sin-red" };

/** Una red de mentira con lo que contesta de cada lectura. */
function red(o: { instancia?: string | null | "sin-red"; vive?: number | null; cantidad?: Lectura; regla?: Lectura; permiso?: string | Lectura } = {}) {
  const datos = (l: { archivada?: boolean; codigo?: string }) => {
    const instancia = claveDeDato(CUENTA);
    const codigo = claveDeCodigo(l.codigo ?? FILA.codigoCuenta);
    return new xdr.SorobanTransactionData({
      ext: l.archivada ? xdr.SorobanTransactionDataExt.resourceExt(new xdr.SorobanResourcesExtV0({ archivedSorobanEntries: [0] })) : xdr.SorobanTransactionDataExt.v0(),
      resources: new xdr.SorobanResources({ footprint: new xdr.LedgerFootprint({ readOnly: l.archivada ? [codigo] : [instancia, codigo], readWrite: l.archivada ? [instancia] : [] }), instructions: 1, diskReadBytes: 0, writeBytes: 0 }),
      resourceFee: 0n,
    }).toXdr("base64");
  };
  const simular = (l: Lectura): SimulacionLlave => {
    if (l.tipo === "sin-red") throw new ErrorDeRed("rpc-corte");
    if (l.tipo === "error") return { ok: false, motivo: "fallaria", detalle: l.detalle, ...(l.codigoContrato !== undefined ? { codigoContrato: l.codigoContrato } : {}) };
    return { ok: true, minResourceFee: 0, datos: datos(l), auth: [], retorno: l.retorno, ledger: LEDGER };
  };
  return {
    async leerEntradas(claves: string[]): Promise<LecturaDeEntradas> {
      if (o.instancia === "sin-red") throw new ErrorDeRed("rpc-corte");
      const instancia = o.instancia === undefined ? NACIDA.instancia : o.instancia;
      const entradas = new Map<string, { clave: string; datos: string; ultimaModificacion: number; vivaHasta: number | null }>();
      if (instancia !== null) entradas.set(claves[0] as string, { clave: claves[0] as string, datos: instancia, ultimaModificacion: 5, vivaHasta: o.vive === undefined ? LEDGER + 100 : o.vive });
      return { ledger: LEDGER, entradas };
    },
    async simular(x: string): Promise<SimulacionLlave> {
      const tx = TransactionBuilder.fromXDR(x, FILA.passphrase);
      const op = "operations" in tx ? tx.operations[0] : undefined;
      const funcion = op?.type === "invokeHostFunction" && op.func.type === "hostFunctionTypeInvokeContract" ? String(op.func.invokeContract.functionName) : "";
      const id = op?.type === "invokeHostFunction" && op.func.type === "hostFunctionTypeInvokeContract" ? op.func.invokeContract.args[0] : undefined;
      if (o.permiso !== undefined && id?.type === "scvU32" && id.u32 === 1) return simular(typeof o.permiso === "string" ? { tipo: "bien", retorno: o.permiso } : o.permiso);
      return simular(funcion === "get_context_rules_count" ? (o.cantidad ?? { tipo: "bien", retorno: NACIDA.cantidad }) : (o.regla ?? { tipo: "bien", retorno: NACIDA.regla }));
    },
  };
}

describe("el control en vivo en el portero", () => {
  it("la cuenta como nació: ok", async () => {
    expect(await controlEnVivo(red(), ESPERADA)).toEqual({ estado: "ok" });
  });

  const alteradas: Array<[string, Parameters<typeof red>[0], string]> = [
    ["otra regla agregada", { cantidad: { tipo: "bien", retorno: xdr.ScVal.scvU32(2).toXdr("base64") } }, "otra-regla"],
    ["la regla 0 con el firmante de otra passkey", { regla: { tipo: "bien", retorno: cuentaNacida(FILA, BETO.llave, BETO.credencial).regla } }, "otro-firmante"],
    ["otro código en la instancia", { instancia: cuentaNacida({ ...FILA, codigoCuenta: "ab".repeat(32) }, ANA.llave, ANA.credencial).instancia }, "otro-codigo"],
    ["otro código en lo que corrió la simulación", { regla: { tipo: "bien", retorno: NACIDA.regla, codigo: "cd".repeat(32) } }, "otro-codigo"],
    ["un error del contrato al leer la regla 0 (no existe)", { regla: { tipo: "error", detalle: "HostError: Error(Contract, #3000)", codigoContrato: 3000 } }, "regla-error-del-contrato"],
  ];
  for (const [nombre, o, motivo] of alteradas) {
    it(`${nombre}: alterada (${motivo})`, async () => {
      expect(await controlEnVivo(red(o), ESPERADA)).toEqual({ estado: "alterada", motivo });
    });
  }

  it("una prueba de contenido distinto manda aunque otra lectura no conteste", async () => {
    expect(await controlEnVivo(red({ instancia: "sin-red", cantidad: { tipo: "bien", retorno: xdr.ScVal.scvU32(3).toXdr("base64") } }), ESPERADA)).toEqual({ estado: "alterada", motivo: "otra-regla" });
  });

  it("un permiso con un vencimiento que Tinkazo nunca pone es otra regla, y uno de los nuestros visto por un nodo atrasado no", async () => {
    const dos: Lectura = { tipo: "bien", retorno: xdr.ScVal.scvU32(2).toXdr("base64") };
    const con = (vence: number) => controlEnVivo(red({ cantidad: dos, permiso: reglaDePermiso(FILA, { regla: 1, llave: new Uint8Array(32).fill(7), vence }) }), ESPERADA);
    const tope = LEDGER + VIDA_DEL_PERMISO_LEDGERS + 60 + MARGEN_DE_UN_NODO_ATRASADO_LEDGERS;
    expect(await con(0xffffffff)).toEqual({ estado: "alterada", motivo: "otra-regla" });
    expect(await con(tope + 1)).toEqual({ estado: "alterada", motivo: "otra-regla" });
    expect(await con(tope)).toMatchObject({ estado: "ok", permisos: [{ regla: 1, vence: tope }] });
  });

  it("un permiso para el contrato de antes no altera la cuenta, y se sabe que es de antes", async () => {
    const dos: Lectura = { tipo: "bien", retorno: xdr.ScVal.scvU32(2).toXdr("base64") };
    for (const contrato of FILA.otrosContratos) {
      const permiso = reglaDePermiso({ ...FILA, contrato }, { regla: 1, llave: new Uint8Array(32).fill(7), vence: LEDGER - 9 });
      expect(await controlEnVivo(red({ cantidad: dos, permiso }), ESPERADA), contrato).toMatchObject({ estado: "ok", permisos: [{ regla: 1, vence: LEDGER - 9, deAntes: true }] });
    }
  });

  it("un nodo que todavía no vio la regla recién abierta no marca nada; otro error del contrato sí", async () => {
    const dos: Lectura = { tipo: "bien", retorno: xdr.ScVal.scvU32(2).toXdr("base64") };
    const con = (codigoContrato: number) => controlEnVivo(red({ cantidad: dos, permiso: { tipo: "error", detalle: `HostError: Error(Contract, #${codigoContrato})`, codigoContrato } }), ESPERADA);
    expect(await con(3000)).toEqual({ estado: "sin-respuesta", detalle: "permiso-ausente" });
    expect(await con(3999)).toEqual({ estado: "alterada", motivo: "otra-regla" });
  });

  it("archivada no es alterada: por su vida vencida, o sin instancia con la simulación que la marca", async () => {
    expect(await controlEnVivo(red({ vive: LEDGER - 1 }), ESPERADA)).toEqual({ estado: "archivada" });
    const marcada: Lectura = { tipo: "bien", retorno: NACIDA.cantidad, archivada: true };
    expect(await controlEnVivo(red({ instancia: null, cantidad: marcada, regla: { tipo: "bien", retorno: NACIDA.regla, archivada: true } }), ESPERADA)).toEqual({ estado: "archivada" });
  });

  const sinRespuesta: Array<[string, Parameters<typeof red>[0], string]> = [
    ["la instancia no contesta", { instancia: "sin-red" }, "instancia"],
    ["la cantidad no contesta", { cantidad: { tipo: "sin-red" } }, "cantidad"],
    ["la regla da un error que no es del contrato", { regla: { tipo: "error", detalle: "HostError: Error(Budget, ExceededLimit)" } }, "regla-simulacion"],
    ["la instancia no se lee", { instancia: "AAAA" }, "instancia-ilegible"],
    ["sin instancia y sin la marca de archivada", { instancia: null }, "sin-instancia"],
    ["la instancia sin su vida", { vive: null }, "ttl-ilegible"],
  ];
  for (const [nombre, o, detalle] of sinRespuesta) {
    it(`${nombre}: sin-respuesta (${detalle}), sin marcar nada`, async () => {
      expect(await controlEnVivo(red(o), ESPERADA)).toEqual({ estado: "sin-respuesta", detalle });
    });
  }

  it("un error que no es de la red no se calla", async () => {
    const r = red();
    r.leerEntradas = async () => {
      throw new TypeError("raro");
    };
    await expect(controlEnVivo(r, ESPERADA)).rejects.toThrow("raro");
  });
});
