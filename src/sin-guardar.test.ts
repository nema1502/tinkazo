import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import V from "../docs/vectors.json";
import { EJEMPLO_DE_ANTES, SAMPLE } from "./ejemplo";
import { dondeMirarEnLaOtra, losDeAntes } from "./otra-red";
import { listHash } from "./protocol/canonical";
import { bytesToHex, roundTime } from "./protocol/quicknet";
import { anclaDe } from "./protocol/verificacion";
import { CORTE_SIN_GUARDAR, noDiceEstarGuardado, queEsEsteSorteo, queEsSinGuardar } from "./sin-guardar";
import { contratosOficiales } from "./stellar/oficiales";

/** Qué es un sorteo que no quedó guardado, y la misma lista en la otra red (docs/ux.md, principio 12). */
const GENTE = ["Ana Quispe", "Beto Rojas", "Nora Paz"], huella = (names: readonly string[]): string => bytesToHex(listHash([...names]));
/** El primer número que sale con el corte ya pasado. */
const PRIMERO = 45_836_212, DIA = 86_400;
const vigente = (red: "testnet" | "mainnet") => contratosOficiales(red).find((c) => c.vigente)!;

describe("qué es un sorteo sin guardar", () => {
  it("el corte queda lejos mientras la herramienta deje sortear sin guardar. El cambio que saca esa salida pone la fecha de verdad", () => {
    // Uno hecho acá, con esa salida abierta, no puede salir como ajeno. Sin ella, un corte lejano dejaría pasar por viejo a uno inventado.
    const seSigueSinGuardar = readFileSync("src/ui/red-acciones.ts", "utf8").includes("seguir-sin-sello"), LEJOS = Date.UTC(2028, 0, 1, 4) / 1000;
    expect([seSigueSinGuardar, CORTE_SIN_GUARDAR >= LEJOS]).toEqual([seSigueSinGuardar, seSigueSinGuardar]);
  });

  it("el corte cae justo en un número, a las 0:00 de Bolivia", () => {
    expect(new Date(CORTE_SIN_GUARDAR * 1000).toISOString()).toMatch(/T04:00:00/);
    expect([roundTime(PRIMERO) >= CORTE_SIN_GUARDAR, roundTime(PRIMERO - 1) >= CORTE_SIN_GUARDAR]).toEqual([true, false]);
  });

  it("lo decide la hora de su número, y no la fecha que trae escrita", () => {
    expect(queEsSinGuardar({ names: GENTE, round: PRIMERO - 1 })).toBe("viejo");
    expect(queEsSinGuardar({ names: GENTE, round: PRIMERO })).toBe("no-es-nuestro");
    for (const sealedAt of [0, CORTE_SIN_GUARDAR - 5 * DIA, CORTE_SIN_GUARDAR + 5 * DIA]) {
      expect(queEsSinGuardar({ names: GENTE, round: V.quicknet.round, sealedAt } as never), String(sealedAt)).toBe("viejo");
      expect(queEsSinGuardar({ names: GENTE, round: PRIMERO + 9, sealedAt } as never), String(sealedAt)).toBe("no-es-nuestro");
    }
  });

  it("la lista de ejemplo, la de ahora y la de antes, es un ejemplo con cualquier número. Con un nombre distinto ya no", () => {
    for (const names of [SAMPLE, EJEMPLO_DE_ANTES]) for (const round of [1, PRIMERO + 9]) expect(queEsSinGuardar({ names, round })).toBe("ejemplo");
    expect(queEsSinGuardar({ names: [...SAMPLE.slice(1), "Ana Quispe"], round: 1 })).toBe("viejo");
  });

  it("ante la duda no es nuestro", () => {
    for (const round of [undefined, null, "32254977", Number.NaN]) expect(queEsSinGuardar({ names: GENTE, round }), String(round)).toBe("no-es-nuestro");
    for (const names of [undefined, "Ana", [1, 2]]) expect(queEsSinGuardar({ names, round: PRIMERO + 1 })).toBe("no-es-nuestro");
  });

  it("no dice estar guardado el que no nombra nada, lo mismo que para la revisión", () => {
    for (const p of [{}, { net: "testnet" }, { contract: "C" }, { id: "1" }, { net: "mainnet", contract: vigente("mainnet").contractId, id: "1" }]) expect(noDiceEstarGuardado(p), JSON.stringify(p)).toBe(anclaDe(p).tipo === "libre");
  });

  it("el rótulo de su show sale de lo revisado: ninguno en Oficial, y uno de después del corte no tiene show", () => {
    const de = (ancla: unknown, ronda = V.quicknet.round, names: readonly string[] = GENTE) => queEsEsteSorteo({ ancla, ronda, huella: huella(names) } as never);
    const guardado = (red: "testnet" | "mainnet") => ({ tipo: "oficial", contrato: vigente(red), id: "4" });
    expect([de(guardado("mainnet")), de(guardado("testnet"))]).toEqual([null, "prueba"]);
    expect([de({ tipo: "libre" }), de({ tipo: "libre" }, PRIMERO), de({ tipo: "libre" }, PRIMERO, SAMPLE)]).toEqual(["sin-guardar", undefined, "ejemplo"]);
  });
});

describe("la misma lista en la otra red", () => {
  const AHORA = 1_798_800_000, sello = (hace: number, names: readonly string[] = GENTE) => ({ listHash: huella(names), sealedAt: AHORA - hace });

  it("se pregunta al contrato de la otra red, y solo mientras pueda guardar algo de antes", () => {
    expect(dondeMirarEnLaOtra("testnet", sello(60), AHORA)).toEqual(vigente("mainnet"));
    expect(dondeMirarEnLaOtra("mainnet", sello(6 * DIA), AHORA)).toEqual(vigente("testnet"));
    // Prueba guarda siete días: de uno de Oficial más viejo ya no queda nada que mirar.
    expect(dondeMirarEnLaOtra("mainnet", sello(8 * DIA), AHORA)).toBeNull();
    expect([dondeMirarEnLaOtra("testnet", sello(100 * DIA), AHORA)?.red, dondeMirarEnLaOtra("testnet", sello(121 * DIA), AHORA)]).toEqual(["mainnet", null]);
  });

  it("de la lista de ejemplo no se pregunta nada: la sella cualquiera que prueba el sitio", () => {
    for (const red of ["testnet", "mainnet"] as const) expect(dondeMirarEnLaOtra(red, sello(60, SAMPLE), AHORA)).toBeNull();
  });

  it("cuenta lo que se cerró antes con esa misma lista, por la hora y no por el número. El último va primero", () => {
    const este = sello(600), otro = (id: string, hace: number, listHash = este.listHash) => ({ id, listHash, sealedAt: AHORA - hace });
    const todos = [otro("900", 4000), otro("2", 300), otro("3", 600), otro("901", 900), otro("5", 4000, huella(SAMPLE))];
    expect(losDeAntes(este, todos).map((x) => x.id)).toEqual(["901", "900"]);
  });
});
