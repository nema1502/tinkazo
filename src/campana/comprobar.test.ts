import { expect, it, vi } from "vitest";
import { listHash } from "../protocol/canonical";
import { encodeProof, PROOF_VERSION, type Proof } from "../protocol/proof";
import { bytesToHex, randomnessOf, roundTime } from "../protocol/quicknet";
import { select } from "../protocol/select";
import type { Registro } from "../protocol/verificacion";
import { contratosOficiales } from "../stellar/oficiales";
import { leerRegistro } from "../stellar/registro";
import { cuentaDePrueba, lineaDePrueba } from "./cuentas-de-prueba";
import { comprobar } from "./comprobar";

vi.mock("../stellar/registro", () => ({ leerRegistro: vi.fn() }));
vi.mock("../protocol/firma", () => ({ verifyRoundAsync: async () => true }));
const leer = vi.mocked(leerRegistro);
const oficial = contratosOficiales("testnet").find((c) => c.vigente)!;
const id = "7";
const round = 900;
const signature = "12".repeat(48);
const semilla = randomnessOf(signature);

async function ejemplo(persona = true, cambios: Partial<Proof> = {}) {
  const names = [1, 2, 3].map(persona ? lineaDePrueba : cuentaDePrueba);
  const hash = listHash(names);
  const winners = select(semilla, hash, 3, 2);
  const registro: Registro = {
    wasm: oficial.wasmSha256, siguiente: 8,
    sello: { id, round, listHash: bytesToHex(hash), count: 3, numWinners: 2, sealedAt: roundTime(round) - 30, drawn: true, organizer: "G", meta: "" },
    resultado: { raffleId: id, round, signature, winners, randomness: bytesToHex(semilla), drawnAt: roundTime(round) },
  };
  leer.mockReset().mockResolvedValue(registro);
  const fragmento = await encodeProof({ v: PROOF_VERSION, names, round, signature, id, net: "testnet", contract: oficial.contractId, stx: "ab".repeat(32), ...cambios });
  const datos = {
    campana: { red: "testnet" as const, identidad: persona ? "persona" as const : undefined, premios: [1n, 2n] },
    sala: { total: 3, ronda: round, sorteo: id },
    resultado: { sorteo: id, ganadoras: winners.map((i) => names[i]!), comprobante: `/verificar.html#${fragmento}` },
  };
  return { datos, registro };
}

it.each([true, false])("comprueba el sorteo público en el estado vivo (persona: %s)", async (persona) => {
  const { datos } = await ejemplo(persona);
  expect(await comprobar(datos)).toBe("coincide");
  expect(leer).toHaveBeenCalledTimes(1);
  expect(leer).toHaveBeenCalledWith(oficial, id, fetch, 0, 1);
});

it("300 comprobaciones simultáneas con RPC caído hacen una lectura por celular, sin reintentos", async () => {
  const { datos } = await ejemplo();
  leer.mockRejectedValue(new Error("rpc 429"));
  const resultados = await Promise.all(Array.from({ length: 300 }, () => comprobar(datos)));
  expect(resultados).toEqual(Array(300).fill("red"));
  expect(leer).toHaveBeenCalledTimes(300);
  expect(leer.mock.calls.every(([, , , pausa, intentos]) => pausa === 0 && intentos === 1)).toBe(true);
});

it("distingue datos ausentes, red caída e historial sin estado vivo", async () => {
  const { datos, registro } = await ejemplo();
  expect(await comprobar({ ...datos, sala: { total: 3 } })).toBe("faltan");
  expect(await comprobar({ ...datos, resultado: { ...datos.resultado, sorteo: undefined } })).toBe("faltan");
  expect(await comprobar({ ...datos, resultado: { ...datos.resultado, comprobante: null } })).toBe("faltan");
  expect(leer).not.toHaveBeenCalled();
  leer.mockRejectedValueOnce(new Error("rpc 429"));
  expect(await comprobar(datos)).toBe("red");
  registro.resultado = null;
  expect(await comprobar(datos)).toBe("faltan");
  registro.sello = null;
  expect(await comprobar(datos)).toBe("faltan");
});

it.each([{ id: "8" }, { round: 901 }, { net: "otra" }, { contract: "ajeno" }])("no consulta un comprobante ajeno %j", async (cambio) => {
  const { datos } = await ejemplo(true, cambio);
  expect(await comprobar(datos)).toBe("distinto");
  expect(leer).not.toHaveBeenCalled();
});

it("exige la identidad, el total, los premios, el número de la sala y cada puesto en orden", async () => {
  const { datos } = await ejemplo();
  const { campana, sala, resultado } = datos;
  expect(await comprobar({ ...datos, campana: { ...campana, identidad: undefined } })).toBe("distinto");
  expect(await comprobar({ ...datos, campana: { ...campana, premios: [1n] } })).toBe("distinto");
  expect(await comprobar({ ...datos, sala: { ...sala, total: 4 } })).toBe("distinto");
  expect(await comprobar({ ...datos, sellada: { ...sala, sorteo: "8" } })).toBe("distinto");
  expect(await comprobar({ ...datos, resultado: { ...resultado, sorteo: "8" } })).toBe("distinto");
  resultado.ganadoras.reverse();
  expect(await comprobar(datos)).toBe("distinto");
});

it("no acepta otro número en la cadena, un sello tardío ni ganadoras grabadas en otro orden", async () => {
  const { datos, registro } = await ejemplo();
  registro.sello!.id = "8";
  expect(await comprobar(datos)).toBe("distinto");
  registro.sello!.id = id;
  registro.sello!.sealedAt++;
  expect(await comprobar(datos)).toBe("distinto");
  registro.sello!.sealedAt--;
  registro.resultado!.winners.reverse();
  expect(await comprobar(datos)).toBe("distinto");
});
