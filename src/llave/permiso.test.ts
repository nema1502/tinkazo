/**
 * El permiso por horas (issue 850), la parte pura: las dos llamadas que se aceptan y ninguna otra, la regla que tiene que quedar en
 * la cuenta, la firma hecha con él, y el control en vivo de una cuenta que tiene permisos.
 */
import { Address, Keypair, StrKey, TransactionBuilder, hash, xdr } from "@stellar/stellar-sdk/base";
import { describe, expect, it } from "vitest";
import { controlEnVivo, type CuentaEsperada } from "./control-vivo";
import { autenticadorDePrograma, cuentaNacida, reglaDePermiso } from "./ayuda-de-pruebas";
import { armarSello } from "./entrada";
import { leerFirma, resumenDeEntrada } from "./firma";
import {
  MAX_REGLAS_DE_PERMISO,
  MARGEN_DE_UN_NODO_ATRASADO_LEDGERS,
  VIDA_DEL_PERMISO_LEDGERS,
  armarPermiso,
  comprobarFirmaDePermiso,
  entradaConPermiso,
  leerLlamadaDePermiso,
  leerReglaDePermiso,
  permisoUsable,
  reglaDeLaFirma,
  reglaDeLaFirmaEnXdr,
  reglasConPermisos,
  resumenConPermiso,
} from "./permiso";
import { REDES_DE_LLAVE } from "./redes";
import { SinRespuestaDelRpc, type LlamadorRpc } from "./rpc-llave";

const fila = REDES_DE_LLAVE.testnet;
const texto = (s: string): Uint8Array => new TextEncoder().encode(s);
const NAVEGADOR = Keypair.fromRawEd25519Seed(hash(texto("permiso-navegador")));
const LLAVE = Uint8Array.from(NAVEGADOR.rawPublicKey());
const ANA = autenticadorDePrograma({ semilla: "permiso-ana", rpId: "localhost", origen: "http://localhost:4173" });
const NACIDA = cuentaNacida(fila, ANA.llave, ANA.credencial);
const C = NACIDA.cuenta;
const LEDGER = 2_000_000;
const HASTA = LEDGER + VIDA_DEL_PERMISO_LEDGERS;

const llamadaDe = (f: xdr.HostFunction): xdr.InvokeContractArgs => {
  if (f.type !== "hostFunctionTypeInvokeContract") throw new Error("llamada");
  return f.invokeContract;
};
/** La llamada de abrir con un argumento cambiado (o con uno de más). */
function abrirCon(i: number, v: xdr.ScVal): xdr.InvokeContractArgs {
  const l = llamadaDe(armarPermiso(fila, C, { que: "abrir", llave: LLAVE, hasta: HASTA }, 1n).func);
  const args = [...l.args];
  args[i] = v;
  return new xdr.InvokeContractArgs({ contractAddress: l.contractAddress, functionName: String(l.functionName), args });
}
const direccion = (c: string) => xdr.ScVal.scvAddress(Address.fromString(c).toScAddress());

describe("las dos llamadas del permiso", () => {
  it("abrir y renovar se leen como se armaron, con la raíz igual a la llamada y sin subllamadas", () => {
    for (const p of [{ que: "abrir", llave: LLAVE, hasta: HASTA } as const, { que: "renovar", regla: 1, hasta: HASTA } as const]) {
      const a = armarPermiso(fila, C, p, 7n);
      expect(leerLlamadaDePermiso(fila, C, llamadaDe(a.func))).toEqual(p);
      const raiz = a.entrada.rootInvocation;
      expect(raiz.subInvocations).toHaveLength(0);
      if (raiz.function.type !== "sorobanAuthorizedFunctionTypeContractFn") throw new Error("raiz");
      expect(raiz.function.contractFn.toXdr("base64")).toBe(llamadaDe(a.func).toXdr("base64"));
    }
  });

  it("lo que no es exactamente eso no se acepta", () => {
    const external = (verificador: string, bytes: Uint8Array) => xdr.ScVal.scvVec([xdr.ScVal.scvSymbol("External"), direccion(verificador), xdr.ScVal.scvBytes(bytes)]);
    const bien = external(fila.verificadorPermiso, LLAVE);
    const politica = xdr.ScVal.scvMap([new xdr.ScMapEntry({ key: direccion(StrKey.encodeContract(hash(texto("politica")))), val: xdr.ScVal.scvVoid() })]);
    const malas: Array<[string, xdr.InvokeContractArgs]> = [
      ["una regla para todo", abrirCon(0, xdr.ScVal.scvVec([xdr.ScVal.scvSymbol("Default")]))],
      ["otro contrato", abrirCon(0, xdr.ScVal.scvVec([xdr.ScVal.scvSymbol("CallContract"), direccion(REDES_DE_LLAVE.mainnet.contrato)]))],
      ["la cuenta misma", abrirCon(0, xdr.ScVal.scvVec([xdr.ScVal.scvSymbol("CallContract"), direccion(C)]))],
      ["otro nombre", abrirCon(1, xdr.ScVal.scvString("otra"))],
      ["sin vencimiento", abrirCon(2, xdr.ScVal.scvVoid())],
      ["dos firmantes", abrirCon(3, xdr.ScVal.scvVec([bien, bien]))],
      ["ningún firmante", abrirCon(3, xdr.ScVal.scvVec([]))],
      ["otro verificador", abrirCon(3, xdr.ScVal.scvVec([external(fila.verificador, LLAVE)]))],
      ["una llave de otro largo", abrirCon(3, xdr.ScVal.scvVec([external(fila.verificadorPermiso, LLAVE.slice(0, 31))]))],
      ["una política", abrirCon(4, politica)],
      ["un argumento de más", abrirCon(5, xdr.ScVal.scvVoid())],
    ];
    for (const [nombre, l] of malas) expect(leerLlamadaDePermiso(fila, C, l), nombre).toBeNull();
    // La de otra cuenta, la regla 0 (la de la huella) y otra función de la cuenta.
    const otra = StrKey.encodeContract(hash(texto("otra")));
    expect(leerLlamadaDePermiso(fila, C, llamadaDe(armarPermiso(fila, otra, { que: "abrir", llave: LLAVE, hasta: HASTA }, 1n).func))).toBeNull();
    const suelta = (functionName: string, args: xdr.ScVal[]) => new xdr.InvokeContractArgs({ contractAddress: Address.fromString(C).toScAddress(), functionName, args });
    expect(leerLlamadaDePermiso(fila, C, suelta("update_context_rule_valid_until", [xdr.ScVal.scvU32(0), xdr.ScVal.scvU32(HASTA)]))).toBeNull();
    expect(leerLlamadaDePermiso(fila, C, suelta("update_context_rule_valid_until", [xdr.ScVal.scvU32(1), xdr.ScVal.scvVoid()]))).toBeNull();
    expect(leerLlamadaDePermiso(fila, C, suelta("remove_context_rule", [xdr.ScVal.scvU32(1)]))).toBeNull();
    expect(leerLlamadaDePermiso(fila, C, suelta("add_signer", [xdr.ScVal.scvU32(0), bien]))).toBeNull();
  });
});

describe("la regla que queda en la cuenta", () => {
  const regla = (o: Partial<Parameters<typeof reglaDePermiso>[1]> = {}) => reglaDePermiso(fila, { regla: 1, llave: LLAVE, vence: HASTA, ...o });

  it("la de Tinkazo se lee con su llave y su vencimiento", () => {
    expect(leerReglaDePermiso(regla(), 1, fila)).toEqual({ permiso: { regla: 1, llave: LLAVE, vence: HASTA } });
  });

  it("cualquier otra no es un permiso", () => {
    const campo = (nombre: string, v: xdr.ScVal) => regla({ campos: { [nombre]: v } });
    const politica = direccion(StrKey.encodeContract(hash(texto("politica"))));
    const conocido = xdr.ScVal.scvVec([xdr.ScVal.scvSymbol("External"), direccion(fila.verificadorPermiso), xdr.ScVal.scvBytes(LLAVE)]);
    const delegado = xdr.ScVal.scvVec([xdr.ScVal.scvSymbol("Delegated"), xdr.ScVal.scvAddress(Address.fromString(NAVEGADOR.publicKey()).toScAddress())]);
    const casos: Array<[string, string]> = [
      ["para todo", campo("context_type", xdr.ScVal.scvVec([xdr.ScVal.scvSymbol("Default")]))],
      ["otro contrato", campo("context_type", xdr.ScVal.scvVec([xdr.ScVal.scvSymbol("CallContract"), direccion(REDES_DE_LLAVE.mainnet.contrato)]))],
      ["para crear contratos", campo("context_type", xdr.ScVal.scvVec([xdr.ScVal.scvSymbol("CreateContract"), xdr.ScVal.scvBytes(new Uint8Array(32))]))],
      ["sin vencimiento", campo("valid_until", xdr.ScVal.scvVoid())],
      ["con una política", campo("policies", xdr.ScVal.scvVec([politica]))],
      ["con el número de una política", campo("policy_ids", xdr.ScVal.scvVec([xdr.ScVal.scvU32(0)]))],
      ["dos firmantes", campo("signers", xdr.ScVal.scvVec([conocido, conocido]))],
      ["un firmante delegado", campo("signers", xdr.ScVal.scvVec([delegado]))],
      ["otro número de regla", regla({ regla: 2 })],
      ["otra forma", xdr.ScVal.scvVec([]).toXdr("base64")],
    ];
    for (const [nombre, x] of casos) expect("motivo" in leerReglaDePermiso(x, 1, fila), nombre).toBe(true);
    expect(leerReglaDePermiso("nada", 1, fila)).toEqual({ motivo: "permiso-ilegible" });
  });

  it("vencido, por vencer antes que la firma o demasiado largo: no se usa", () => {
    expect(permisoUsable({ vence: HASTA }, LEDGER, LEDGER + 60)).toBe(true);
    expect(permisoUsable({ vence: LEDGER + 60 }, LEDGER, LEDGER + 60)).toBe(true);
    expect(permisoUsable({ vence: LEDGER + 59 }, LEDGER, LEDGER + 60)).toBe(false);
    expect(permisoUsable({ vence: LEDGER - 1 }, LEDGER, LEDGER - 5)).toBe(false);
    expect(permisoUsable({ vence: LEDGER + 100_000 }, LEDGER, LEDGER + 60)).toBe(false);
  });
});

describe("firmar con el permiso", () => {
  const sello = armarSello(fila, { cuenta: C, huella: hash(texto("lista")), cantidad: 12, ganadores: 2, ronda: 1_000_000, meta: "Premio" }, 99n);
  const vence = LEDGER + 60;
  const firmar = (regla = 1, quien = NAVEGADOR, declarada = LLAVE) =>
    entradaConPermiso(sello.entrada, vence, { verificador: fila.verificadorPermiso, regla, llave: declarada, firma: Uint8Array.from(quien.sign(resumenConPermiso(sello.entrada, vence, fila.passphrase, regla))) });
  const o = { cuenta: C, passphrase: fila.passphrase, verificador: fila.verificadorPermiso };

  it("la firma nombra su regla, y el resumen no es el de la huella", () => {
    const e = firmar();
    expect(reglaDeLaFirma(e)).toBe(1);
    expect(reglaDeLaFirmaEnXdr(e.toXdr("base64"))).toBe(1);
    expect(comprobarFirmaDePermiso(e, o)).toEqual({ ok: true, firma: { regla: 1, llave: LLAVE } });
    expect(resumenConPermiso(sello.entrada, vence, fila.passphrase, 1)).not.toEqual(resumenDeEntrada(sello.entrada, vence, fila.passphrase).resumen);
    // Para quien solo conoce la huella (el portero con el permiso apagado) no es una firma: el rechazo de siempre.
    expect(() => leerFirma(e)).toThrow("firma-reglas");
  });

  it("otra llave, otra regla, otro verificador u otra cuenta: no verifica", () => {
    const otra = Keypair.fromRawEd25519Seed(hash(texto("otra-llave")));
    expect(comprobarFirmaDePermiso(firmar(1, otra), o)).toEqual({ ok: false, motivo: "firma-no-verifica" });
    expect(comprobarFirmaDePermiso(firmar(), { ...o, verificador: fila.verificador })).toEqual({ ok: false, motivo: "verificador" });
    expect(comprobarFirmaDePermiso(firmar(), { ...o, cuenta: StrKey.encodeContract(hash(texto("otra"))) })).toEqual({ ok: false, motivo: "cuenta" });
    expect(comprobarFirmaDePermiso(firmar(), { ...o, passphrase: REDES_DE_LLAVE.mainnet.passphrase })).toEqual({ ok: false, motivo: "firma-no-verifica" });
    // La misma firma declarada con otra regla.
    const cambiada = entradaConPermiso(sello.entrada, vence, { verificador: fila.verificadorPermiso, regla: 2, llave: LLAVE, firma: Uint8Array.from(NAVEGADOR.sign(resumenConPermiso(sello.entrada, vence, fila.passphrase, 1))) });
    expect(comprobarFirmaDePermiso(cambiada, o)).toEqual({ ok: false, motivo: "firma-no-verifica" });
  });

  it("sin firma, o con la regla 0, no es del permiso", () => {
    expect(reglaDeLaFirma(sello.entrada)).toBeNull();
    expect(reglaDeLaFirmaEnXdr("nada")).toBeNull();
    expect(comprobarFirmaDePermiso(sello.entrada, o)).toEqual({ ok: false, motivo: "forma" });
    expect(() => firmar(0)).toThrow("firma-reglas");
  });
});

describe("el control en vivo de una cuenta con permisos", () => {
  const esperada: CuentaEsperada = { cuenta: C, fila, llave: ANA.llave, credencial: ANA.credencial };
  /** Un RPC que contesta la cuenta de Ana con `reglas` de más (el XDR de cada una, o un error). */
  function rpc(reglas: Array<string | Error>, cantidad = reglas.length + 1): LlamadorRpc & { leidas: number[] } {
    const leidas: number[] = [];
    return {
      leidas,
      async llamar<T>(metodo: string, params: unknown): Promise<T> {
        if (metodo === "getLedgerEntries") return { entries: [{ xdr: NACIDA.instancia, liveUntilLedgerSeq: LEDGER + 9 }], latestLedger: LEDGER } as T;
        const op = TransactionBuilder.fromXDR((params as { transaction: string }).transaction, fila.passphrase).operations[0];
        if (op?.type !== "invokeHostFunction") throw new Error("operación");
        const l = llamadaDe(op.func);
        if (String(l.functionName) === "get_context_rules_count") return { results: [{ xdr: xdr.ScVal.scvU32(cantidad).toXdr("base64") }] } as T;
        const id = l.args[0]?.type === "scvU32" ? l.args[0].u32 : -1;
        leidas.push(id);
        const r = id === 0 ? NACIDA.regla : reglas[id - 1];
        if (r instanceof Error) throw r;
        return { results: [{ xdr: r }] } as T;
      },
    };
  }
  const permiso = (regla: number, vence = HASTA) => reglaDePermiso(fila, { regla, llave: LLAVE, vence });

  it("sin permisos lee lo de siempre y contesta lo de siempre", async () => {
    const r = rpc([]);
    expect(await controlEnVivo(esperada, r)).toEqual({ estado: "ok" });
    expect(r.leidas).toEqual([0]);
  });

  it("con permisos, vencidos o no, la cuenta sigue bien y se sabe cuáles son", async () => {
    expect(await controlEnVivo(esperada, rpc([permiso(1, LEDGER - 100), permiso(2)]))).toEqual({
      estado: "ok",
      permisos: [
        { regla: 1, llave: LLAVE, vence: LEDGER - 100 },
        { regla: 2, llave: LLAVE, vence: HASTA },
      ],
    });
  });

  it("una regla de más que no es un permiso, o demasiadas: alterada, como siempre", async () => {
    const paraTodo = reglaDePermiso(fila, { regla: 2, llave: LLAVE, vence: HASTA, campos: { context_type: xdr.ScVal.scvVec([xdr.ScVal.scvSymbol("Default")]) } });
    expect(await controlEnVivo(esperada, rpc([permiso(1), paraTodo]))).toEqual({ estado: "alterada", motivo: "otra-regla" });
    expect(await controlEnVivo(esperada, rpc([], MAX_REGLAS_DE_PERMISO + 2))).toEqual({ estado: "alterada", motivo: "otra-regla" });
    expect(await controlEnVivo(esperada, rpc([], 0))).toEqual({ estado: "alterada", motivo: "otra-regla" });
    expect(reglasConPermisos(xdr.ScVal.scvU32(MAX_REGLAS_DE_PERMISO + 1).toXdr("base64"))).toBe(MAX_REGLAS_DE_PERMISO + 1);
  });

  it("una regla con la forma de un permiso y un vencimiento que Tinkazo nunca pone: alterada. Con un nodo atrasado, no", async () => {
    for (const vence of [0xffffffff, HASTA + 61 + MARGEN_DE_UN_NODO_ATRASADO_LEDGERS]) expect(await controlEnVivo(esperada, rpc([permiso(1), permiso(2, vence)])), String(vence)).toEqual({ estado: "alterada", motivo: "otra-regla" });
    // El nodo que contesta va casi un día atrás: el permiso de siempre se ve más largo, y no prueba nada.
    expect(await controlEnVivo(esperada, rpc([permiso(1, HASTA + 60 + MARGEN_DE_UN_NODO_ATRASADO_LEDGERS)]))).toMatchObject({ estado: "ok" });
  });

  it("un permiso que no se pudo leer no prueba nada", async () => {
    expect(await controlEnVivo(esperada, rpc([permiso(1), new SinRespuestaDelRpc("corte")]))).toEqual({ estado: "sin-respuesta", detalle: "permiso" });
    expect(await controlEnVivo(esperada, rpc([permiso(1), "nada"]))).toEqual({ estado: "sin-respuesta", detalle: "permiso-ilegible" });
  });
});
