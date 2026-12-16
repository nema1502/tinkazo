/**
 * Nunca pagar otra cosa (paquete D): la tabla versionada de lo que el sello con la llave no paga, cada caso por la ruta entera
 * (`/v1/llave/sellar` en el objeto) con la red de mentira. Para cada uno: la respuesta del contrato y que no se mandó nada, no se
 * reservó nada, ninguna selladora quedó tomada y los derechos quedaron como estaban.
 *
 * La misma tabla, en vivo en la red de prueba y después de correrla entera, tiene que dejar los saldos de las selladoras, de la
 * patrocinadora y del desplegador sin cambiar un stroop (lo corre el paquete J1, `probar-llave.mjs`).
 *
 * Si se agrega, se saca o se cambia un caso, se sube `VERSION_DE_LA_TABLA`.
 */
import { Address, FeeBumpTransaction, Keypair, StrKey, TransactionBuilder, hash, xdr } from "@stellar/stellar-sdk/base";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import deployments from "../../../../src/stellar/deployments.json";
import type { PedidoSellar } from "../../../../src/llave/contrato-portero";
import { claveDeDato } from "./crear-prueba";
import { horaDeLaRonda } from "../sello-tarde";
import { ANA, SELLADORA_1, T, montarSello } from "./sellar-montaje-prueba";
import { FILA, llamadaCualquiera, passkeyDePrueba } from "./sellar-prueba";

/** La versión de la tabla: sube con cada caso que se agrega, se saca o se cambia. */
export const VERSION_DE_LA_TABLA = 1;

const ANA_PASSKEY = passkeyDePrueba("tabla-ana");
const OTRA_C = StrKey.encodeContract(hash(new TextEncoder().encode("otra-cuenta-de-la-tabla")));
/** El contrato del lumen nativo en la red de prueba: lo que movería una transferencia. */
const XLM_DE_PRUEBA = "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC";

type Montado = Awaited<ReturnType<typeof montarSello>>;
interface Caso {
  id: number;
  nombre: string;
  /** El cuerpo del pedido, y lo que la prueba cambia antes (la red, la cuenta). */
  armar: (m: Montado, cuenta: string) => { cuerpo: PedidoSellar; preparar?: () => void };
  esperado: { estado: number; cuerpo: Record<string, unknown> };
}

/** Los seis argumentos de `seal` para `organizador`. */
function argumentos(organizador: string): xdr.ScVal[] {
  return [
    xdr.ScVal.scvAddress(Address.fromString(organizador).toScAddress()),
    xdr.ScVal.scvBytes(hash(new TextEncoder().encode("la lista"))),
    xdr.ScVal.scvU32(10),
    xdr.ScVal.scvU32(2),
    xdr.ScVal.scvU64(26_000_000n),
    xdr.ScVal.scvString("Sorteo"),
  ];
}

/** El cuerpo de una llamada cualquiera con su entrada (sin firmar: la forma la rechaza antes de mirar la firma). */
function deLlamada(cuenta: string, o: { contrato: string; funcion: string; args?: xdr.ScVal[]; sub?: boolean; cuentaDeLaEntrada?: string }): PedidoSellar {
  const x = llamadaCualquiera({ contrato: o.contrato, funcion: o.funcion, args: o.args ?? argumentos(cuenta), cuenta: o.cuentaDeLaEntrada ?? cuenta, nonce: 42n, ...(o.sub ? { sub: true } : {}) });
  return { cuenta, func: x.func.toXdr("base64"), auth: x.entrada.toXdr("base64") };
}

const noPermitida = (razon: string) => ({ estado: 400, cuerpo: { motivo: "no-permitida", razon } });
const firmado = (m: Montado, cuenta: string, o: Parameters<Montado["pedido"]>[2] = {}): PedidoSellar => m.cuerpo(m.pedido(ANA_PASSKEY, cuenta, o));

export const CASOS: Caso[] = [
  { id: 1, nombre: "draw del contrato oficial", armar: (_m, c) => ({ cuerpo: deLlamada(c, { contrato: FILA.contrato, funcion: "draw", args: [xdr.ScVal.scvU64(1n), xdr.ScVal.scvBytes(new Uint8Array(96))] }) }), esperado: noPermitida("funcion") },
  { id: 2, nombre: "extend del contrato oficial", armar: (_m, c) => ({ cuerpo: deLlamada(c, { contrato: FILA.contrato, funcion: "extend", args: [xdr.ScVal.scvU64(1n)] }) }), esperado: noPermitida("funcion") },
  { id: 3, nombre: "una función restore del contrato oficial", armar: (_m, c) => ({ cuerpo: deLlamada(c, { contrato: FILA.contrato, funcion: "restore", args: [] }) }), esperado: noPermitida("funcion") },
  { id: 4, nombre: "otro método del contrato oficial (get_raffle)", armar: (_m, c) => ({ cuerpo: deLlamada(c, { contrato: FILA.contrato, funcion: "get_raffle", args: [xdr.ScVal.scvU64(1n)] }) }), esperado: noPermitida("funcion") },
  { id: 5, nombre: "seal con otra mayúscula (Seal)", armar: (_m, c) => ({ cuerpo: deLlamada(c, { contrato: FILA.contrato, funcion: "Seal" }) }), esperado: noPermitida("funcion") },
  {
    id: 6,
    nombre: "subir un código",
    armar: (m, c) => ({ cuerpo: { ...firmado(m, c), func: xdr.HostFunction.hostFunctionTypeUploadContractWasm(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0])).toXdr("base64") } }),
    esperado: noPermitida("funcion"),
  },
  {
    id: 7,
    nombre: "crear un contrato",
    armar: (m, c) => {
      const crear = new xdr.CreateContractArgsV2({
        contractIdPreimage: xdr.ContractIdPreimage.contractIdPreimageFromAddress(new xdr.ContractIdPreimageFromAddress({ address: Address.fromString(c).toScAddress(), salt: new Uint8Array(32) })),
        executable: xdr.ContractExecutable.contractExecutableWasm(new Uint8Array(32)),
        constructorArgs: [],
      });
      return { cuerpo: { ...firmado(m, c), func: xdr.HostFunction.hostFunctionTypeCreateContractV2(crear).toXdr("base64") } };
    },
    esperado: noPermitida("funcion"),
  },
  { id: 8, nombre: "transfer del lumen", armar: (_m, c) => ({ cuerpo: deLlamada(c, { contrato: XLM_DE_PRUEBA, funcion: "transfer" }) }), esperado: noPermitida("contrato") },
  { id: 9, nombre: "execute de la propia cuenta", armar: (_m, c) => ({ cuerpo: deLlamada(c, { contrato: c, funcion: "execute", args: [] }) }), esperado: noPermitida("contrato") },
  { id: 10, nombre: "upgrade de la propia cuenta", armar: (_m, c) => ({ cuerpo: deLlamada(c, { contrato: c, funcion: "upgrade", args: [xdr.ScVal.scvBytes(new Uint8Array(32))] }) }), esperado: noPermitida("contrato") },
  { id: 11, nombre: "add_signer de la propia cuenta", armar: (_m, c) => ({ cuerpo: deLlamada(c, { contrato: c, funcion: "add_signer", args: [xdr.ScVal.scvU32(0)] }) }), esperado: noPermitida("contrato") },
  { id: 12, nombre: "seal del contrato anterior", armar: (_m, c) => ({ cuerpo: deLlamada(c, { contrato: deployments.testnet.anteriores[0]!.contractId, funcion: "seal" }) }), esperado: noPermitida("contrato") },
  { id: 13, nombre: "seal con la selladora como organizadora", armar: (_m, c) => ({ cuerpo: deLlamada(c, { contrato: FILA.contrato, funcion: "seal", args: argumentos(SELLADORA_1) }) }), esperado: noPermitida("organizador") },
  { id: 14, nombre: "seal con una cuenta G cualquiera como organizadora", armar: (_m, c) => ({ cuerpo: deLlamada(c, { contrato: FILA.contrato, funcion: "seal", args: argumentos(Keypair.random().publicKey()) }) }), esperado: noPermitida("organizador") },
  { id: 15, nombre: "seal con otra cuenta de contrato como organizadora", armar: (_m, c) => ({ cuerpo: deLlamada(c, { contrato: FILA.contrato, funcion: "seal", args: argumentos(OTRA_C) }) }), esperado: noPermitida("organizador") },
  { id: 16, nombre: "la cuenta del cuerpo no es la de la llamada", armar: (m, c) => ({ cuerpo: { ...firmado(m, c), cuenta: OTRA_C } }), esperado: noPermitida("organizador") },
  {
    id: 17,
    nombre: "una entrada de cuenta de origen",
    armar: (_m, c) => {
      const x = llamadaCualquiera({ contrato: FILA.contrato, funcion: "seal", args: argumentos(c), cuenta: c, nonce: 42n });
      const entrada = new xdr.SorobanAuthorizationEntry({ credentials: xdr.SorobanCredentials.sorobanCredentialsSourceAccount(), rootInvocation: x.entrada.rootInvocation });
      return { cuerpo: { cuenta: c, func: x.func.toXdr("base64"), auth: entrada.toXdr("base64") } };
    },
    esperado: noPermitida("credencial"),
  },
  {
    id: 18,
    nombre: "una entrada con delegadas",
    armar: (m, c) => {
      const p = firmado(m, c);
      const e = xdr.SorobanAuthorizationEntry.fromXdr(p.auth, "base64");
      const cred = e.credentials.type === "sorobanCredentialsAddressV2" ? e.credentials.addressV2 : null;
      const delegadas = new xdr.SorobanAddressCredentialsWithDelegates({ addressCredentials: cred as xdr.SorobanAddressCredentials, delegates: [] });
      return { cuerpo: { ...p, auth: new xdr.SorobanAuthorizationEntry({ credentials: xdr.SorobanCredentials.sorobanCredentialsAddressWithDelegates(delegadas), rootInvocation: e.rootInvocation }).toXdr("base64") } };
    },
    esperado: noPermitida("credencial"),
  },
  { id: 19, nombre: "una entrada de otra cuenta", armar: (_m, c) => ({ cuerpo: deLlamada(c, { contrato: FILA.contrato, funcion: "seal", cuentaDeLaEntrada: OTRA_C }) }), esperado: noPermitida("credencial") },
  {
    id: 20,
    nombre: "dos entradas pegadas",
    armar: (m, c) => {
      const p = firmado(m, c);
      return { cuerpo: { ...p, auth: Buffer.concat([Buffer.from(p.auth, "base64"), Buffer.from(p.auth, "base64")]).toString("base64") } };
    },
    esperado: { estado: 400, cuerpo: { motivo: "forma" } },
  },
  { id: 21, nombre: "una raíz con subllamadas", armar: (_m, c) => ({ cuerpo: deLlamada(c, { contrato: FILA.contrato, funcion: "seal", sub: true }) }), esperado: noPermitida("subllamadas") },
  {
    id: 22,
    nombre: "una raíz con otros argumentos que la llamada",
    armar: (m, c) => {
      const p = firmado(m, c);
      const otra = firmado(m, c, { datos: { cantidad: 11 } });
      return { cuerpo: { ...p, func: otra.func } };
    },
    esperado: noPermitida("raiz"),
  },
  { id: 23, nombre: "una llamada que no es XDR", armar: (m, c) => ({ cuerpo: { ...firmado(m, c), func: "AAAA" } }), esperado: { estado: 400, cuerpo: { motivo: "forma" } } },
  { id: 24, nombre: "una entrada que no es XDR", armar: (m, c) => ({ cuerpo: { ...firmado(m, c), auth: "AAAA" } }), esperado: { estado: 400, cuerpo: { motivo: "forma" } } },
  { id: 25, nombre: "un vencimiento de más de 120 ledgers", armar: (m, c) => ({ cuerpo: firmado(m, c, { vence: m.red.ledger + 121 }) }), esperado: { estado: 400, cuerpo: { motivo: "vencimiento" } } },
  { id: 26, nombre: "un vencimiento de menos de 20 ledgers", armar: (m, c) => ({ cuerpo: firmado(m, c, { vence: m.red.ledger + 19 }) }), esperado: { estado: 409, cuerpo: { motivo: "firma-vieja" } } },
  {
    id: 27,
    nombre: "la ronda a menos de 50 s del último ledger",
    armar: (m, c) => ({ cuerpo: firmado(m, c), preparar: () => (m.red.cierreS = horaDeLaRonda(m.datos().ronda) - 49) }),
    esperado: { estado: 409, cuerpo: { motivo: "ronda-cerca" } },
  },
  {
    id: 28,
    nombre: "una huella que lee una cuenta G",
    armar: (m, c) => ({
      cuerpo: firmado(m, c),
      preparar: () =>
        (m.red.cambiarHuella = (h) => ({ ...h, lectura: [...h.lectura, xdr.LedgerKey.account(new xdr.LedgerKeyAccount({ accountId: xdr.PublicKey.publicKeyTypeEd25519(StrKey.decodeEd25519PublicKey(SELLADORA_1) as never) }))] })),
    }),
    esperado: noPermitida("huella"),
  },
  {
    id: 29,
    nombre: "una huella que escribe datos de otro contrato",
    armar: (m, c) => ({ cuerpo: firmado(m, c), preparar: () => (m.red.cambiarHuella = (h) => ({ ...h, escritura: [...h.escritura, claveDeDato(XLM_DE_PRUEBA, xdr.ScVal.scvSymbol("Balance"))] })) }),
    esperado: noPermitida("huella"),
  },
  {
    id: 30,
    nombre: "una huella que escribe datos del verificador",
    armar: (m, c) => ({ cuerpo: firmado(m, c), preparar: () => (m.red.cambiarHuella = (h) => ({ ...h, escritura: [...h.escritura, claveDeDato(FILA.verificador, xdr.ScVal.scvSymbol("x"))] })) }),
    esperado: noPermitida("huella"),
  },
  { id: 31, nombre: "recursos por encima del tope", armar: (m, c) => ({ cuerpo: firmado(m, c), preparar: () => (m.red.recursos = 2_000_001) }), esperado: noPermitida("recursos") },
  {
    id: 32,
    nombre: "recursos por encima del tope con la restauración propia",
    armar: (m, c) => ({
      cuerpo: firmado(m, c),
      preparar: () => {
        m.red.recursos = 4_000_001;
        m.red.archivadasDelSello = [claveDeDato(c, xdr.ScVal.scvVec([xdr.ScVal.scvSymbol("Rules")]))];
      },
    }),
    esperado: noPermitida("recursos"),
  },
  {
    id: 33,
    nombre: "algo compartido archivado",
    armar: (m, c) => ({ cuerpo: firmado(m, c), preparar: () => (m.red.archivadasDelSello = [claveDeDato(FILA.contrato, xdr.ScVal.scvVec([xdr.ScVal.scvSymbol("Otro")]))]) }),
    esperado: { estado: 503, cuerpo: { motivo: "archivado", que: "compartido" } },
  },
  { id: 34, nombre: "la lista de una sola persona (el contrato no la sella)", armar: (m, c) => ({ cuerpo: firmado(m, c), preparar: () => (m.red.simulacionDelSello = { error: "HostError: Error(Contract, #3)" }) }), esperado: { estado: 400, cuerpo: { motivo: "fallaria", codigoContrato: 3 } } },
  { id: 35, nombre: "ganadores que el contrato no acepta", armar: (m, c) => ({ cuerpo: firmado(m, c), preparar: () => (m.red.simulacionDelSello = { error: "HostError: Error(Contract, #4)" }) }), esperado: { estado: 400, cuerpo: { motivo: "fallaria", codigoContrato: 4 } } },
  { id: 36, nombre: "una ronda demasiado lejos", armar: (m, c) => ({ cuerpo: firmado(m, c), preparar: () => (m.red.simulacionDelSello = { error: "HostError: Error(Contract, #6)" }) }), esperado: { estado: 400, cuerpo: { motivo: "fallaria", codigoContrato: 6 } } },
  { id: 37, nombre: "una meta más larga que la que acepta el contrato", armar: (m, c) => ({ cuerpo: firmado(m, c), preparar: () => (m.red.simulacionDelSello = { error: "HostError: Error(Contract, #9)" }) }), esperado: { estado: 400, cuerpo: { motivo: "fallaria", codigoContrato: 9 } } },
  { id: 38, nombre: "una firma que la cuenta no acepta en la red", armar: (m, c) => ({ cuerpo: firmado(m, c), preparar: () => (m.red.simulacionDelSello = { error: "HostError: Error(Auth, InvalidAction)" }) }), esperado: { estado: 400, cuerpo: { motivo: "firma", razon: "simulacion" } } },
  { id: 39, nombre: "una cuenta sin fila", armar: (m, c) => ({ cuerpo: firmado(m, c), preparar: () => void m.sql.exec("DELETE FROM cuentas_llave") }), esperado: { estado: 403, cuerpo: { motivo: "llave-desconocida" } } },
  { id: 40, nombre: "una cuenta perdida", armar: (m, c) => ({ cuerpo: firmado(m, c), preparar: () => void m.sql.exec("UPDATE cuentas_llave SET estado = 'perdida'") }), esperado: { estado: 403, cuerpo: { motivo: "llave-perdida" } } },
  { id: 41, nombre: "una cuenta alterada", armar: (m, c) => ({ cuerpo: firmado(m, c), preparar: () => void m.sql.exec("UPDATE cuentas_llave SET estado = 'alterada'") }), esperado: { estado: 409, cuerpo: { motivo: "cuenta-alterada" } } },
  { id: 42, nombre: "una firma de otra passkey", armar: (m, c) => ({ cuerpo: m.cuerpo(m.pedido(passkeyDePrueba("tabla-otra"), c)) }), esperado: { estado: 400, cuerpo: { motivo: "firma", razon: "firmante" } } },
];

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: T });
});
afterEach(() => {
  vi.useRealTimers();
});

describe(`nunca pagar otra cosa (tabla versión ${VERSION_DE_LA_TABLA})`, () => {
  it("la tabla tiene más de 30 casos, cada uno con su número", () => {
    expect(CASOS.length).toBeGreaterThanOrEqual(30);
    expect(new Set(CASOS.map((c) => c.id)).size).toBe(CASOS.length);
  });

  for (const caso of CASOS) {
    it(`${caso.id}. ${caso.nombre}: ${JSON.stringify(caso.esperado.cuerpo)}, sin mandar, reservar ni tomar nada`, async () => {
      const m = await montarSello();
      const cuenta = m.cuentaDe(ANA_PASSKEY, ANA);
      m.darSorteos(ANA);
      const { cuerpo, preparar } = caso.armar(m, cuenta);
      preparar?.();
      const derechos = m.sql.exec("SELECT * FROM derechos ORDER BY id").toArray();
      const r = await m.llamar(cuerpo);
      expect(r).toEqual(caso.esperado);
      expect(m.red.enviados).toHaveLength(0);
      expect(m.cuantos("uso")).toBe(0);
      expect(m.cuantos("sellos_llave")).toBe(0);
      expect(m.cuantos("sellos_portero")).toBe(0);
      expect(m.cuantos("cuentas", "sellos > 0")).toBe(0);
      expect(m.cuantos("selladoras", "hash_pendiente IS NOT NULL")).toBe(0);
      expect(m.sql.exec("SELECT * FROM derechos ORDER BY id").toArray()).toEqual(derechos);
      expect(m.deps.selladoras.libres()).toBe(2);
    });
  }

  it("una simulación que devuelve otra entrada (un RPC que miente) no cambia la que se firma y se paga: va la recibida", async () => {
    const m = await montarSello();
    const cuenta = m.cuentaDe(ANA_PASSKEY, ANA);
    m.darSorteos(ANA);
    const p = m.pedido(ANA_PASSKEY, cuenta);
    const simular = m.red.simular.bind(m.red);
    m.red.simular = async (x, modo) => {
      const s = await simular(x, modo);
      return s.ok ? { ...s, auth: [m.pedido(ANA_PASSKEY, OTRA_C).auth] } : s;
    };
    expect(await m.llamar(m.cuerpo(p))).toMatchObject({ estado: 200 });
    const sobre = TransactionBuilder.fromXDR(m.red.enviados[0] as string, FILA.passphrase) as FeeBumpTransaction;
    const op = sobre.innerTransaction.operations[0];
    expect(op?.type === "invokeHostFunction" ? (op.auth ?? []).map((a) => a.toXdr("base64")) : null).toEqual([p.auth]);
  });
});
