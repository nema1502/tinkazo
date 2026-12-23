import { readFileSync } from "node:fs";
import { Keypair, xdr } from "@stellar/stellar-sdk/base";
import { describe, expect, it, vi } from "vitest";
import { MAX_OUT } from "../../../src/protocol/v3/constantes";
import deployments from "../../../src/stellar/deployments.json";
import { argumentosDeSeal } from "../../../src/stellar/v3/argumentos";
import { armar } from "./armar";
import { leerConfig } from "./config";
import { CONTRATO_V3 } from "./eventos-v3-prueba";

vi.mock("cloudflare:workers", () => ({ DurableObject: class {} }));
const { default: trabajador } = await import("./index");

const ID = "ab".repeat(32);
const PASE = "x".repeat(40);
let ip = 0;
const TAMANO = { estado: 400, cuerpo: { motivo: "no-permitida", razon: "tamano" } };

/** Un sello con 1.022 retiros, lo más que deja el contrato con un premio y su suplente, y con el permiso de la cuenta, como sale de la aplicación. */
function sobre(contrato = CONTRATO_V3): string {
  const firmante = Keypair.random();
  const args = argumentosDeSeal(ID, {
    by: firmante.publicKey(),
    batch: 2,
    validUntil: 1n,
    addCount: 3_000,
    addHash: ID,
    absent: [],
    retire: Array.from({ length: MAX_OUT - 2 }, (_, i) => i),
    prizes: 1,
    alternates: 1,
    pool: "remaining",
    when: { now: 45 },
    program: ID,
    meta: "x".repeat(160),
    prevSignature: new Uint8Array(96).fill(5),
  });
  const env = xdr.TransactionEnvelope.fromXDR(armar({ contrato, firmante, metodo: "seal", args: args as never }).xdr, "base64");
  const op = (env.value as xdr.TransactionV1Envelope).tx.operations[0]?.body.value as xdr.InvokeHostFunctionOp;
  op.auth = [
    new xdr.SorobanAuthorizationEntry({
      credentials: xdr.SorobanCredentials.sorobanCredentialsSourceAccount(),
      rootInvocation: new xdr.SorobanAuthorizedInvocation({
        function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(op.hostFunction.value as xdr.InvokeContractArgs),
        subInvocations: [],
      }),
    }),
  ];
  return env.toXDR("base64");
}

/** La puerta del servicio con un objeto que solo anota lo que le llega. */
async function pedir(ruta: string, o: { cuerpo?: unknown; origen?: string; env?: Record<string, unknown>; ip?: string } = {}) {
  const contesta = async () => ({ estado: 200, cuerpo: { bien: true } });
  const objeto = { pagar: vi.fn(contesta), cupo: vi.fn(contesta), sumarPremios: vi.fn(contesta) };
  const env = { RED: "testnet", CONTRATO_V3: "1", CONTRATO_V3_PRUEBA: CONTRATO_V3, PATROCINIO: { idFromName: () => "", get: () => objeto }, ...o.env };
  const texto = o.cuerpo === undefined ? undefined : typeof o.cuerpo === "string" ? o.cuerpo : JSON.stringify(o.cuerpo);
  const headers = { Origin: o.origen ?? "https://tinkazo.app", "Content-Type": "application/json", "CF-Connecting-IP": o.ip ?? `10.1.0.${++ip}` };
  const r = await trabajador.fetch(new Request(`https://p.tinkazo.app${ruta}`, { method: texto === undefined ? "GET" : "POST", headers, ...(texto === undefined ? {} : { body: texto }) }), env as never);
  return { estado: r.status, cuerpo: (await r.json()) as unknown, objeto };
}

describe("la puerta, con los eventos prendidos", () => {
  it("pasa lo que se declara al abrir, y no pasa nada si no se dice", async () => {
    const con = await pedir("/v1/patrocinio", { cuerpo: { xdr: "AAAA", evento: { premios: 60, pase: ID } } });
    expect(con.objeto.pagar).toHaveBeenCalledWith("AAAA", { premios: 60, pase: ID });
    const sin = await pedir("/v1/patrocinio", { cuerpo: { xdr: "AAAA" } });
    expect(sin.objeto.pagar).toHaveBeenCalledWith("AAAA", undefined);
    const mal = await pedir("/v1/patrocinio", { cuerpo: { xdr: "AAAA", evento: { premios: 999 } } });
    expect(mal).toMatchObject({ estado: 400, cuerpo: { motivo: "no-permitida", razon: "evento" } });
    expect(mal.objeto.pagar).not.toHaveBeenCalled();
  });

  it("un sello con todos los retiros que admite el contrato pasa, y sin los eventos no", async () => {
    const cuerpo = { xdr: sobre() };
    expect(JSON.stringify(cuerpo).length).toBeGreaterThan(20 * 1024);
    const r = await pedir("/v1/patrocinio", { cuerpo });
    expect(r.estado).toBe(200);
    expect(r.objeto.pagar).toHaveBeenCalledWith(cuerpo.xdr, undefined);
    expect(await pedir("/v1/patrocinio", { cuerpo, env: { CONTRATO_V3: "0" } })).toMatchObject(TAMANO);
  });

  it("lo que no es del contrato v3 sigue con el tope de siempre, y nada pasa de 32 KB", async () => {
    const largo = "A".repeat(9 * 1024);
    const deOtro = sobre(deployments.testnet.contractId);
    for (const cuerpo of [{ xdr: deOtro }, { xdr: largo }, { otro: largo }, `{"xdr": "${largo}`, { xdr: "AAAA", de: largo }]) {
      const r = await pedir("/v1/patrocinio", { cuerpo });
      expect(r).toMatchObject(TAMANO);
      expect(r.objeto.pagar).not.toHaveBeenCalled();
    }
    expect(await pedir("/v1/patrocinio", { cuerpo: { xdr: sobre(), de: "A".repeat(12 * 1024) } })).toMatchObject(TAMANO);
  });

  it("el cupo pregunta por los eventos solo con v3=1, y un número mal escrito es como ninguno", async () => {
    for (const [ruta, eventos] of [["", undefined], [`&evento=${ID}`, undefined], ["&v3=1", { evento: null }], ["&v3=1&evento=nada", { evento: null }], [`&v3=1&evento=${ID}`, { evento: ID }]] as const) {
      const r = await pedir(`/v1/patrocinio/cupo?cuenta=G${ruta}`);
      expect(r.objeto.cupo, ruta).toHaveBeenCalledWith("G", undefined, eventos);
    }
  });

  it("suma premios con el cuerpo entero, desde el sitio y con el freno por conexión", async () => {
    const cuerpo = { evento: ID, premios: 60, pase: PASE };
    const bien = await pedir("/v1/patrocinio/evento", { cuerpo });
    expect(bien.objeto.sumarPremios).toHaveBeenCalledWith(ID, 60, PASE);
    for (const mal of ["{", { evento: ID, premios: 60 }, { ...cuerpo, pase: "y".repeat(2_000) }]) expect(await pedir("/v1/patrocinio/evento", { cuerpo: mal })).toMatchObject({ estado: 400, cuerpo: { motivo: "cuerpo" } });
    expect(await pedir("/v1/patrocinio/evento", { cuerpo, origen: "https://otro.example" })).toMatchObject({ estado: 403, cuerpo: { motivo: "origen" } });
    const una = { cuerpo, ip: "10.2.0.1", env: { POR_IP_POR_HORA: "1" } };
    expect((await pedir("/v1/patrocinio/evento", una)).estado).toBe(200);
    expect(await pedir("/v1/patrocinio/evento", una)).toMatchObject({ estado: 429, cuerpo: { motivo: "cupo-ip" } });
  });

  it("apagados, sumar premios no existe", async () => {
    const r = await pedir("/v1/patrocinio/evento", { cuerpo: { evento: ID, premios: 60, pase: PASE }, env: { CONTRATO_V3: "0" } });
    expect(r).toMatchObject({ estado: 404, cuerpo: { motivo: "no-existe" } });
  });
});

describe("cuándo se prenden", () => {
  it("solo con un 1 y con un contrato v3, y en los dos servicios van apagados", () => {
    for (const CONTRATO_V3_VALE of [undefined, "", "0", "si", "true"]) expect(leerConfig({ RED: "testnet", CONTRATO_V3: CONTRATO_V3_VALE, CONTRATO_V3_PRUEBA: CONTRATO_V3 }).contratoV3).toBeNull();
    expect(leerConfig({ RED: "testnet", CONTRATO_V3: "1", CONTRATO_V3_PRUEBA: CONTRATO_V3 }).contratoV3).toBe(CONTRATO_V3);
    const toml = readFileSync(new URL("../wrangler.toml", import.meta.url), "utf8");
    expect(toml.match(/^CONTRATO_V3 = .*$/gm)).toEqual(['CONTRATO_V3 = "0"', 'CONTRATO_V3 = "0"']);
    expect(toml).not.toContain("CONTRATO_V3_PRUEBA");
  });

  it("el contrato sale de la lista oficial: uno de ensayo no vale, y en la red principal no se puede escribir otro", () => {
    const { v3 } = deployments.testnet as { v3: { contractId: string; ensayo?: boolean } };
    expect(leerConfig({ RED: "testnet", CONTRATO_V3: "1" }).contratoV3).toBe(v3.ensayo ? null : v3.contractId);
    const principal = (deployments.mainnet as { v3?: { contractId: string } }).v3?.contractId ?? null;
    expect(leerConfig({ RED: "mainnet", CONTRATO_V3: "1", CONTRATO_V3_PRUEBA: CONTRATO_V3 })).toMatchObject({ pideV3: true, contratoV3: principal });
  });

  it("nunca es el contrato de la v2, ni algo que no es un contrato", () => {
    for (const mal of [deployments.testnet.contractId, "CNADA", "G"]) expect(leerConfig({ RED: "testnet", CONTRATO_V3: "1", CONTRATO_V3_PRUEBA: mal }).contratoV3).toBeNull();
  });
});
