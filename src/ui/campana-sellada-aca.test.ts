/**
 * Poner en la mesa el sorteo de una lista de empresa que ya está sellada y que esta página no tiene (#557): con lo que dice la red y la lista
 * de la sala, sin firmar ni pagar, y sin tapar otro sorteo. Sin red y sin pantalla.
 */
import { describe, expect, it } from "vitest";
import type { Campana } from "../campana/modelo";
import type { SorteoDeCampana } from "../campana/en-curso";
import type { EquipoDeSala } from "../sala/cliente";
import type { SalaDeCampana } from "../sala/campana-org";
import type { ChainRaffle } from "../stellar/seals";
import { type DepsDeLaSellada, ponerLaSellada } from "./campana-sellada-aca";

const ANA = `tk:${"a".repeat(64)}`;
const SUYA = "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC";
const SALA = { id: "AbCd1234", evento: "evento-uno", red: "mainnet", clave: "k" } as SalaDeCampana;
const CAMPANA = { premios: [0n], premioEnMano: { es: "Bs 100", en: "Bs 100" }, empresa: { nombre: "Café Nora", color: null } } as unknown as Campana;
const linea = (c: string): string => `p1:${c.repeat(25)}a`;
const fila = (c: string, n: number): EquipoDeSala => ({ n, cuenta: linea(c), d: `nombre ${c}`, estado: "aceptado", v: n }) as EquipoDeSala;
const huella = (xs: readonly string[]): string => `huella de ${xs.join(",")}`;
const SELLADO = { id: "42", organizer: SUYA, listHash: huella([linea("b"), linea("c")]), count: 2, numWinners: 1, round: 9_000, sealedAt: 1_700, prize: "Bs 100", drawn: false } as ChainRaffle;

function armar(o: { red?: ChainRaffle | null; leidas?: EquipoDeSala[] | "mezclada" | null; entrada?: SorteoDeCampana; mesa?: string } = {}) {
  const x = { mesa: o.mesa ?? null, entrada: o.entrada ?? null, puesto: [] as unknown[], etiquetas: new Map<string, string>(), leidas: 0 } as { mesa: string | null; entrada: SorteoDeCampana | null; puesto: unknown[]; etiquetas: ReadonlyMap<string, string>; leidas: number };
  const d: DepsDeLaSellada = {
    ahora: () => 1_000,
    leer: async () => (x.leidas++, o.leidas === undefined ? [fila("c", 2), fila("b", 1)] : o.leidas),
    descifrar: async (_k, datos) => (datos === "nombre b" ? ({ nombre: "Beto" } as never) : null),
    nombreYFiltro: (datos) => ({ nombre: (datos as unknown as { nombre: string }).nombre, revisar: false }),
    contrato: () => "CONTRATO",
    huella,
    ponerEtiquetas: (e) => void (x.etiquetas = e),
    entrada: () => x.entrada,
    guardar: (e) => void (x.entrada = e),
    persona: (n) => `Persona ${n}`,
    premioEnEspanol: () => "500 USDC",
    logoDeLaEmpresa: async () => undefined,
    enLaMesa: () => x.mesa,
    sorteo: async () => (o.red === undefined ? SELLADO : o.red),
    poner: async (e) => {
      x.puesto.push(e);
      x.mesa = e.listHash;
    },
  };
  const ir = () => ponerLaSellada(d, { sala: SALA, campana: CAMPANA, sorteo: "42", duena: ANA, mostradas: new Set() });
  return { x, ir, d };
}

describe("la lista sellada en otro aparato", () => {
  it("va a la mesa con el mismo sorteo, los nombres que se pueden ver y quién la selló", async () => {
    const { x, ir } = armar();
    expect(await ir()).toBe("puesta");
    expect(x.puesto).toEqual([{ names: [linea("b"), linea("c")], listHash: SELLADO.listHash, sealedAt: 1_700, prize: "Bs 100", round: 9_000, numWinners: 1, id: "42", llave: SUYA, organizer: ANA }]);
    expect([...x.etiquetas.values()]).toEqual(["Beto", "Persona 2"]);
    // Queda anotado con su número y avisado: el resultado de este sorteo sale hacia la sala al terminar el show.
    expect(x.entrada).toMatchObject({ evento: "evento-uno", sorteo: "42", ronda: 9_000, aviso: "hecho", huella: SELLADO.listHash, organizadora: ANA, premios: 1 });
    expect(x.entrada?.comprobante).toBeUndefined();
    // Otra vez no hace nada.
    expect(await ir()).toBe("ya");
    expect(x.puesto).toHaveLength(1);
  });

  it("si la lista de la sala no da la huella que se selló, no se pone nada", async () => {
    const { x, ir } = armar({ leidas: [fila("b", 1), fila("d", 3)] });
    expect([await ir(), x.puesto.length, x.entrada]).toEqual(["no", 0, null]);
    expect(await armar({ leidas: "mezclada" }).ir()).toBe("no");
    expect(await armar({ red: { ...SELLADO, numWinners: 2 } }).ir()).toBe("no");
  });

  it("sin la red o sin la sala se prueba de nuevo", async () => {
    expect(await armar({ red: null }).ir()).toBe("red");
    expect(await armar({ leidas: null }).ir()).toBe("red");
  });

  it("no tapa otro sorteo de la mesa, tampoco si llegó mientras leía", async () => {
    const con = armar({ mesa: "otra" });
    expect([await con.ir(), con.x.leidas]).toEqual(["ocupada", 0]);
    const despues = armar();
    const leer = despues.d.leer;
    despues.d.leer = async (s) => ((despues.x.mesa = "otra"), leer(s));
    expect([await despues.ir(), despues.x.puesto.length]).toEqual(["ocupada", 0]);
  });

  it("si ese sorteo ya se vio acá, no lo vuelve a empezar", async () => {
    const e = { evento: "evento-uno", red: "mainnet", contrato: "CONTRATO", huella: SELLADO.listHash, premios: 1, organizadora: ANA, pasadaEn: 1, sorteo: "42", comprobante: "/verificar.html#x", resultado: "pendiente" } as SorteoDeCampana;
    const { x, ir } = armar({ entrada: e });
    expect([await ir(), x.puesto.length, x.entrada]).toEqual(["ya", 0, e]);
  });
});
