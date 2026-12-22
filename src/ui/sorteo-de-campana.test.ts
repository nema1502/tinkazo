// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type FaseDeSala, type MemoriaDeOrg, guardarOrg } from "../sala/campana-org";
import { network } from "../stellar/config";
import { VIDA_CAMPANA_MS, type SorteoDeCampana, guardarSorteoDeCampana } from "../campana/en-curso";
import { laListaDeLaPantallaEs } from "../sorteo-clave";
import { sorteoDeCampana } from "./sorteo-de-campana";

/**
 * La condición de una campaña que usan el sorteo y los dos enlaces de quien mira (`sorteo-de-campana.ts`), con la
 * memoria de verdad del navegador y sin dobles: por el número del sorteo en la cadena, por la lista mientras la sala
 * está cerrada, ninguna de las dos (el sorteo de a uno), Ver de nuevo con el resultado ya hecho, y sin la bandera.
 */

const AHORA = 1_800_000_000_000;
const HUELLA = "ab".repeat(32);
const OTRA = "cd".repeat(32);

const entrada = (cambios: Partial<SorteoDeCampana> = {}): SorteoDeCampana => ({
  evento: "evento-uno",
  red: network.name,
  contrato: network.contractId ?? "",
  huella: HUELLA,
  premios: 3,
  organizadora: null,
  pasadaEn: AHORA - 60_000,
  ...cambios,
});

function ponerSala(fase: FaseDeSala): void {
  const memoria: MemoriaDeOrg = {
    sala: { id: "AbCd1234", token: "T".repeat(22), clave: "C".repeat(22), vence: AHORA + VIDA_CAMPANA_MS, servicio: "https://s.tinkazo.app", evento: "evento-uno", red: network.name },
    fase,
  };
  guardarOrg(localStorage, memoria, AHORA);
}

beforeEach(() => {
  localStorage.clear();
  vi.stubEnv("VITE_CAMPANAS", "1");
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(AHORA);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe("si el sorteo es de una campaña (todos sus premios en un solo show)", () => {
  it("por el número del sorteo en la cadena, aunque la sala ya no esté cerrada y la lista sea otra", () => {
    guardarSorteoDeCampana(entrada({ sorteo: "777", mandados: ["777"] }));
    expect(sorteoDeCampana(777n, OTRA)).toBe(true);
    expect(sorteoDeCampana(778n, OTRA)).toBe(false);
  });

  it("por la lista, con la sala de la campaña cerrada, también sin número de sorteo", () => {
    ponerSala("cerrada");
    guardarSorteoDeCampana(entrada());
    expect(sorteoDeCampana(undefined, HUELLA)).toBe(true);
    expect(sorteoDeCampana(778n, HUELLA)).toBe(true);
    expect(sorteoDeCampana(undefined, OTRA)).toBe(false);
  });

  it("el sorteo de a uno, sin campaña: ni por número ni por lista", () => {
    expect(sorteoDeCampana(777n, HUELLA)).toBe(false);
    expect(sorteoDeCampana(undefined, HUELLA)).toBe(false);
  });

  it("Ver de nuevo con el resultado ya hecho: la lista ya no cuenta, el número sí", () => {
    ponerSala("cerrada");
    guardarSorteoDeCampana(entrada({ sorteo: "777", mandados: ["777"], resultado: "hecho" }));
    expect(sorteoDeCampana(777n, HUELLA)).toBe(true);
    expect(sorteoDeCampana(undefined, HUELLA)).toBe(false);
  });

  it("por la lista no cuenta con la sala abierta ni con la lista pasada hace más de un día", () => {
    ponerSala("abierta");
    guardarSorteoDeCampana(entrada());
    expect(sorteoDeCampana(undefined, HUELLA)).toBe(false);
    ponerSala("cerrada");
    guardarSorteoDeCampana(entrada({ pasadaEn: AHORA - VIDA_CAMPANA_MS - 1 }));
    expect(sorteoDeCampana(undefined, HUELLA)).toBe(false);
  });

  it("ni por número ni por lista con otra red u otro contrato", () => {
    ponerSala("cerrada");
    guardarSorteoDeCampana(entrada({ sorteo: "777", mandados: ["777"], contrato: "CTRATODISTINTO" }));
    expect(sorteoDeCampana(777n, HUELLA)).toBe(false);
    guardarSorteoDeCampana(entrada({ sorteo: "777", mandados: ["777"], red: network.name === "mainnet" ? "testnet" : "mainnet" }));
    expect(sorteoDeCampana(777n, HUELLA)).toBe(false);
  });

  it("una tanda de un evento de la v3 no es de una campaña, y con ella en la pantalla el de la campaña sigue siéndolo", () => {
    ponerSala("cerrada");
    guardarSorteoDeCampana(entrada({ sorteo: "777", mandados: ["777"] }));
    try {
      laListaDeLaPantallaEs(() => ({ listHash: HUELLA, v3: { evento: OTRA, tanda: 1, sala: 100_001n } }));
      expect(sorteoDeCampana(undefined, HUELLA)).toBe(false);
      laListaDeLaPantallaEs(() => ({ listHash: OTRA, v3: { evento: OTRA, tanda: 1, sala: 100_001n } }));
      expect(sorteoDeCampana(777n, HUELLA)).toBe(true);
    } finally {
      laListaDeLaPantallaEs(() => null);
    }
  });

  it("sin la bandera de campañas, nunca", () => {
    ponerSala("cerrada");
    guardarSorteoDeCampana(entrada({ sorteo: "777", mandados: ["777"] }));
    vi.stubEnv("VITE_CAMPANAS", "");
    expect(sorteoDeCampana(777n, HUELLA)).toBe(false);
    expect(sorteoDeCampana(undefined, HUELLA)).toBe(false);
  });
});
