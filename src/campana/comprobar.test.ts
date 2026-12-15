import { expect, it, vi } from "vitest";
import { listHash } from "../protocol/canonical";
import { encodeProof } from "../protocol/proof";
import { bytesToHex, roundTime } from "../protocol/quicknet";
import { contratosOficiales } from "../stellar/oficiales";
import { comprobar, type Consulta } from "./comprobar";

const contrato = contratosOficiales("testnet")[0]!;
const cuentas = [`G${"A".repeat(55)}`, `G${"B".repeat(55)}`];
const hash = "2".repeat(64);
const round = 1000;
const cierre = roundTime(round) - 30;
async function caso(names = cuentas, id = "7") {
  const base = {
    organizer: cuentas[0]!, listHash: bytesToHex(listHash(names)), count: 2, numWinners: 1, round, meta: "",
  };
  const comprobante = "#" + await encodeProof({
    v: 2, names, net: contrato.red, contract: contrato.contractId, id, round, signature: "0".repeat(96), stx: hash,
  });
  const datos: Consulta = {
    red: contrato.red, contrato: contrato.contractId, promo: null, premios: 1, comprobante,
    sorteo: id, ronda: round, cuenta: names[1]!, ganadoras: [names[0]!],
  };
  const sello = { ...base, hash, hashInterior: hash, contractId: contrato.contractId, ledger: 123, closedAt: cierre };
  const registro = {
    wasm: contrato.wasmSha256, siguiente: Number(id) + 1,
    sello: { ...base, id, drawn: true, sealedAt: cierre, sealedLedger: 123 },
    resultado: { raffleId: id, round, drawnAt: cierre + 35, winners: [0], signature: "0".repeat(96), randomness: "0".repeat(64) },
  };
  const leer = vi.fn(async () => ({ ok: true as const, sello }));
  const consultar = vi.fn(async () => registro);
  return { datos, sello, registro, leer, consultar };
}

it("cruza el comprobante, la transacción y las posiciones del resultado en la red", async () => {
  const c = await caso();
  expect(await comprobar(c.datos, c)).toBe("coincide");
  expect(c.leer).toHaveBeenCalledExactlyOnceWith(contrato.red, hash);
  expect(c.consultar).toHaveBeenCalledExactlyOnceWith(contrato, "7");
});

it("las líneas anónimas solo sirven para comprobar el resultado público, no una cuenta", async () => {
  const c = await caso([`p1:${"a".repeat(26)}`, `p1:${"b".repeat(25)}a`]);
  expect(await comprobar({ ...c.datos, cuenta: null }, c)).toBe("coincide");
  expect(await comprobar(c.datos, c)).toBe("sin-confirmar");
});

it.each([
  ["otra cuenta", { cuenta: `G${"C".repeat(55)}` }], ["otra campaña", { sorteo: "8" }],
  ["otra ronda", { ronda: 42 }], ["otra promoción", { promo: "23" }], ["otro contrato", { contrato: "otro" }],
  ["otra ganadora de la misma lista", { ganadoras: [cuentas[1]!] }], ["más premios", { premios: 2 }],
  ["comprobante ilegible", { comprobante: "#no" }],
] as const)("no confirma con %s", async (_, cambio) => {
  const c = await caso();
  expect(await comprobar({ ...c.datos, ...cambio }, c)).toBe("sin-confirmar");
});

it("no confirma un sello tardío ni una lista de otra transacción", async () => {
  const c = await caso();
  c.sello.closedAt = c.registro.sello.sealedAt = roundTime(round);
  expect(await comprobar(c.datos, c)).toBe("sin-confirmar");
  c.sello.closedAt = c.registro.sello.sealedAt = cierre;
  c.sello.listHash = c.registro.sello.listHash = "ab".repeat(32);
  expect(await comprobar(c.datos, c)).toBe("sin-confirmar");
});

it("no acepta la promoción del sorteo 22 para el 21", async () => {
  const c = await caso(cuentas, "21");
  const premio = {
    contrato: "C" + "P".repeat(55), promocionId: "5", sorteoId: "22", deposito: "1", token: "USDC",
    inKind: false, rulesHash: hash, listHash: c.sello.listHash, premios: [],
  };
  Object.assign(c.sello, { premio });
  c.datos.promo = premio.promocionId;
  expect(await comprobar(c.datos, c)).toBe("sin-confirmar");
  premio.sorteoId = "21";
  expect(await comprobar(c.datos, c)).toBe("coincide");
});

it("dos puestos no pueden confirmar el mismo índice y la misma cuenta dos veces", async () => {
  const c = await caso();
  c.sello.numWinners = c.registro.sello.numWinners = c.datos.premios = 2;
  c.datos.ganadoras = [cuentas[0]!, cuentas[0]!];
  c.registro.resultado.winners = [0, 0];
  expect(await comprobar(c.datos, c)).toBe("sin-confirmar");
  c.datos.ganadoras = cuentas;
  expect(await comprobar(c.datos, c)).toBe("sin-confirmar");
  c.registro.resultado.winners = [0, 1];
  expect(await comprobar(c.datos, c)).toBe("coincide");
});

it("si vence durante la lectura del historial, al volver no pide el registro", async () => {
  const c = await caso();
  const plazo = new AbortController();
  c.leer.mockImplementationOnce(async () => {
    plazo.abort();
    return { ok: true, sello: c.sello };
  });
  expect(await comprobar({ ...c.datos, signal: plazo.signal }, c)).toBe("red");
  expect(c.consultar).not.toHaveBeenCalled();
});

it("no repite una lectura fallida ni la convierte en un veredicto", async () => {
  const c = await caso();
  c.consultar.mockRejectedValue(new Error("rpc 429"));
  expect(await comprobar(c.datos, c)).toBe("red");
  expect(c.consultar).toHaveBeenCalledTimes(1);
});
