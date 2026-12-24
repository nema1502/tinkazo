// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { lineaDePrueba } from "../campana/cuentas-de-prueba";
import { pasoDelPuente } from "../campana/puente";
import { cifrarEquipo, descifrarEquipo } from "../equipos/datos";
import type { SalaDeCampana } from "../sala/campana-org";
import type { EquipoDeSala } from "../sala/cliente";
import { generarClave } from "../sala/cifra";
import { type DepsDeLosNombres, nombresDeQuienesGanaron } from "./campana-nombres";
import { retomarAlArrancar } from "./campana-resultado";
import { type Mundo, RONDA, mundo, suelta } from "./campana-resultado-mundo";

/**
 * Los nombres en el panel que se abre otro día (issue 848). La sala guarda cifrado el nombre de quien tiene su premio pendiente, y la
 * compu que abrió la campaña lo lee con su clave. De quien no ganó no se descifra nada.
 */
const L1 = lineaDePrueba(1);
const L2 = lineaDePrueba(2);
const L3 = lineaDePrueba(3);
const clave = generarClave();
const SALA = { id: "Ab3dE6gH", token: "t".repeat(43), clave, vence: 1, servicio: "", evento: "e", red: "testnet" } as SalaDeCampana;

const fila = async (n: number, cuenta: string, nombre: string, con = clave): Promise<EquipoDeSala> => ({
  n,
  cuenta,
  d: await cifrarEquipo(con, { nombre, integrantes: [] }),
  estado: "aceptado",
  v: n,
});
const deps = (filas: EquipoDeSala[], cambios: Partial<DepsDeLosNombres> = {}): DepsDeLosNombres => ({
  leer: async (_s, desde) => filas.filter((f) => f.v > desde).slice(0, 2),
  descifrar: vi.fn(descifrarEquipo),
  nombreYFiltro: (d) => ({ nombre: d.nombre, revisar: d.nombre.startsWith("feo") }),
  mostradas: () => [],
  ...cambios,
});

describe("los nombres de quienes ganaron", () => {
  it("lee los de quienes ganaron, en las páginas que haga falta, y no descifra a nadie más", async () => {
    const d = deps([await fila(1, L3, "Ana"), await fila(2, lineaDePrueba(4), "Eva"), await fila(3, L1, "Nora"), await fila(4, L2, "Beto")]);
    expect(await nombresDeQuienesGanaron(d, SALA, [L1, L2])).toEqual(new Map([[L1, "Nora"], [L2, "Beto"]]));
    expect(d.descifrar).toHaveBeenCalledTimes(2);
  });

  it("el que esta compu no puede leer y el que el filtro tapó se quedan sin nombre, salvo que quien organiza lo haya mostrado", async () => {
    const filas = [await fila(1, L1, "Nora", generarClave()), await fila(2, L2, "feo")];
    expect(await nombresDeQuienesGanaron(deps(filas), SALA, [L1, L2])).toEqual(new Map());
    expect(await nombresDeQuienesGanaron(deps(filas, { mostradas: () => [2] }), SALA, [L1, L2])).toEqual(new Map([[L2, "feo"]]));
  });

  it("sin la sala, o sin ninguna fila de quienes ganaron, termina", async () => {
    expect(await nombresDeQuienesGanaron(deps([], { leer: async () => null }), SALA, [L1])).toEqual(new Map());
    expect(await nombresDeQuienesGanaron(deps([await fila(1, L3, "Ana")]), SALA, [L1])).toEqual(new Map());
  });
});

describe("el resultado abierto otro día", () => {
  let m: Mundo;
  beforeEach(() => {
    m = mundo();
    m.leidoDeLaSala = { sorteo: "777", ganadoras: [L1, L2], comprobante: "" };
    m.fase = "sorteada";
    if (m.entrada) m.entrada = { ...m.entrada, sorteo: "777", ronda: RONDA, aviso: "hecho", resultado: "hecho" };
  });
  afterEach(() => m.detener());
  const nombres = (): string[] => {
    const p = pasoDelPuente();
    return p.paso === "resultado" ? p.filas.map((f) => f.nombre) : [];
  };

  it("primero muestra las filas y después les pone su nombre", async () => {
    let llegar: (x: boolean) => void = () => undefined;
    const pedidas: (readonly string[])[] = [];
    m.d.traerNombres = (_s, ganadoras) => {
      pedidas.push(ganadoras);
      return new Promise((r) => (llegar = r));
    };
    retomarAlArrancar(m.d);
    await suelta(3);
    expect(nombres()).toEqual(["Ganadora 1", "Ganadora 2"]);
    expect(pedidas).toEqual([[L1, L2]]);
    m.nombres = { [L1]: "Nora" };
    llegar(true);
    await suelta(3);
    expect(nombres()).toEqual(["Nora", "Ganadora 2"]);
  });

  it("si no se pueden leer, las filas quedan como estaban", async () => {
    m.d.traerNombres = async () => {
      throw new Error("sin red");
    };
    retomarAlArrancar(m.d);
    await suelta(3);
    expect(nombres()).toEqual(["Ganadora 1", "Ganadora 2"]);
  });
});
