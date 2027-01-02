// @vitest-environment jsdom
/** Si de la lista de una campaña quedó un sello con la llave sin saber si entró (#557): lo mira el panel al retomar. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { guardarSorteoDeCampana } from "../campana/en-curso";
import { claveDelPendiente } from "../llave/sin-resolver";
import { listaTrabadaReal, selloPorConfirmarReal } from "./campana-pasar-real";
import type { SalaDeCampana } from "../sala/campana-org";

vi.mock("../campana/bandera", () => ({ campanasActivo: () => true }));

const ANA = `tk:${"a".repeat(64)}`;
const HUELLA = "ab".repeat(32);
const SALA = { id: "AbCd1234", evento: "evento-uno", red: "testnet" } as SalaDeCampana;

const entrada = (cambios: Record<string, unknown> = {}): void =>
  guardarSorteoDeCampana({ evento: "evento-uno", red: "testnet", contrato: "C", huella: HUELLA, premios: 1, organizadora: ANA, pasadaEn: Date.now(), ...cambios });
const pendiente = async (huella = HUELLA): Promise<void> => {
  const { marcaPara } = await import("../llave/dueno");
  const fila = { ...FILA, huella, desde: Date.now(), dueno: marcaPara(ANA) };
  localStorage.setItem(claveDelPendiente("testnet"), JSON.stringify([fila]));
};
const FILA = { cuenta: "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC", nonce: "42", func: "AA==", auth: "AA==", meta: "Bs 100", cantidad: 5, ganadores: 1, ronda: 1_000, vence: 900 };

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});

describe("el sello que se mandó y no se sabe si entró", () => {
  it("está con el intento guardado de esa lista, y no con otra lista", async () => {
    entrada();
    expect(selloPorConfirmarReal(SALA)).toBe(false);
    await pendiente();
    expect(selloPorConfirmarReal(SALA)).toBe(true);
    await pendiente("cd".repeat(32));
    expect(selloPorConfirmarReal(SALA)).toBe(false);
  });

  it("mientras no se sabe, la lista no se cambia: ni quitar a nadie ni volver a abrirla", async () => {
    localStorage.setItem("tinkazo.campana.org", JSON.stringify({ testnet: { sala: { evento: "evento-uno", vence: Date.now() + 60_000 }, fase: "cerrada", cuenta: ANA } }));
    entrada();
    expect(listaTrabadaReal()).toBe(false);
    await pendiente();
    expect(listaTrabadaReal()).toBe(true);
  });

  it("no está si ya se anotó su número, o si la campaña es de una cuenta del proveedor", async () => {
    await pendiente();
    entrada({ sorteo: "7" });
    expect(selloPorConfirmarReal(SALA)).toBe(false);
    entrada({ organizadora: `G${"A".repeat(55)}` });
    expect(selloPorConfirmarReal(SALA)).toBe(false);
  });
});
