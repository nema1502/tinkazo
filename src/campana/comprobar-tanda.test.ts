import { afterEach, describe, expect, it, vi } from "vitest";
import { commitmentsOf } from "../protocol/v3/lista";
import { bytesToHex } from "../protocol/quicknet";
import type { TandaV3 } from "../stellar/v3/lecturas";
import type { Consulta } from "./comprobar";
import { comprobarTanda, type TandaQueSeComprueba } from "./comprobar-tanda";

/** El contrato nuevo todavía no está en la lista de todas las redes: acá alcanza con que haya uno. */
vi.mock("../stellar/v3/contrato", () => ({ redV3: () => ({ red: "testnet", contractId: "CNUEVO", passphrase: "x", rpc: {} }) }));
afterEach(() => vi.clearAllMocks());

/** Un evento con dos sorteos: en el primero había cuatro personas, y para el segundo llegaron dos más. */
const LISTA = ["Ana", "Beto", "Carla", "Diego", "Nora", "Omar"];
const CANTIDADES = [4, 6];
const RONDA = 35_031_915;
const [primera, segunda] = commitmentsOf(LISTA, CANTIDADES).map(bytesToHex);
const guardada = (cambio: Partial<TandaV3> = {}): TandaV3 => ({
  round: BigInt(RONDA), count: 4, commitment: primera, prizes: 2, alternates: 1, pool: "remaining", randomness: "0".repeat(64),
  selected: [3, 0, 1], batch: 1, otros: {}, viveHasta: undefined, ...cambio,
}) as TandaV3;
const TANDA: TandaQueSeComprueba = { evento: "ab".repeat(32), numero: 1, cantidades: CANTIDADES, suplentes: 1 };
const consulta = (cambio: Partial<Consulta> = {}): Consulta => ({
  red: "testnet", contrato: "CNUEVO", ronda: RONDA, lista: LISTA, persona: "Ana", gano: true, ganadoras: ["Diego", "Ana", "Beto"], ...cambio,
});
const con = (t: TandaV3 | null) => vi.fn(async () => ({ bloque: 9, tanda: t }));

describe("un sorteo del contrato nuevo", () => {
  it("se comprueba el suyo, con la lista que había en ese momento", async () => {
    const leer = con(guardada());
    expect(await comprobarTanda(consulta(), TANDA, leer)).toEqual({
      estado: "bien", renglones: ["si", "si", "si"], personas: 4, lugar: 1, segundos: null, puesto: { n: 2, suplente: false },
    });
    expect(leer).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ contractId: "CNUEVO" }), TANDA.evento, 1);
    const otro = con(guardada({ count: 6, commitment: segunda, prizes: 1, alternates: 0, selected: [4], batch: 2 }));
    expect(await comprobarTanda(consulta({ persona: "Nora", ganadoras: ["Nora"] }), { ...TANDA, numero: 2, suplentes: 0 }, otro)).toMatchObject({ estado: "bien", personas: 6, lugar: 5 });
  });

  it("quien llegó después no está en la lista del primero", async () => {
    expect(await comprobarTanda(consulta({ persona: "Nora", gano: false }), TANDA, con(guardada()))).toMatchObject({ estado: "fuera", lugar: null });
  });

  it("a quien salió suplente se lo dice así, con su puesto entre los suplentes", async () => {
    expect(await comprobarTanda(consulta({ persona: "Beto", gano: false }), TANDA, con(guardada()))).toMatchObject({ estado: "bien", puesto: { n: 1, suplente: true } });
    // Y si la pantalla le dijo que ganó, no coincide.
    expect((await comprobarTanda(consulta({ persona: "Beto", gano: true }), TANDA, con(guardada()))).estado).toBe("distinto");
  });

  it.each([
    ["otra ronda", { round: 7n }, ["no", "si", "si"]], ["otra lista", { commitment: segunda }, ["si", "no", "no-se-supo"]],
    ["dos puestos cambiados", { selected: [0, 3, 1] }, ["si", "si", "no"]], ["un premio menos y un suplente más", { prizes: 1, alternates: 2 }, ["si", "si", "no"]],
  ] as const)("%s no coincide", async (_, cambio, renglones) => {
    expect(await comprobarTanda(consulta(), TANDA, con(guardada(cambio as Partial<TandaV3>)))).toMatchObject({ estado: "distinto", renglones });
  });

  it("sin grabar todavía se está guardando, y si la red ya la borró no hay veredicto", async () => {
    expect((await comprobarTanda(consulta(), TANDA, con(guardada({ selected: null })))).estado).toBe("pendiente");
    expect((await comprobarTanda(consulta(), TANDA, con(null))).estado).toBe("sin-leer");
    expect((await comprobarTanda(consulta({ contrato: "COTRO" }), TANDA, con(guardada()))).estado).toBe("sin-leer");
  });
});
