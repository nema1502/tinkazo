// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * El panel de quien organiza sin el cobro del evento: un borrador con premio en mano dice que se revise el campo premios, como
 * siempre, el pedido a la sala antes de cobrar un borrador de personas es uno solo, y la cuenta de anotadas es la de siempre sin
 * un tope firmado. Un borrador de dólares con tamaño cobra la comisión de hoy.
 */

vi.mock("./qr", () => ({ pintarQr: async () => true, precargarQr: async () => undefined }));

import type { CobroDelEvento } from "../campana/cobro-evento";
import { CENTAVO } from "../campana/comision";
import { cuentaDePrueba } from "../campana/cuentas-de-prueba";
import type { ConfigDeComision } from "../stellar/comision-config";
import type { DepsDeComision } from "./campana-comision";
import {
  type Mundo,
  type Panel,
  archivoDe,
  boton,
  campanaDeArchivo,
  cerrarTodos,
  elegirArchivo,
  mundo,
  nuevoPanel,
  suelta,
  texto,
  vistaDe,
} from "./campana-sala-mundo";

const d = (dolares: number): bigint => BigInt(Math.round(dolares * 100)) * CENTAVO;
const ORIGEN = cuentaDePrueba(5);
const CONFIG: ConfigDeComision = { pb: 200n, minimo: d(1.5), cuenta: cuentaDePrueba(2), costo: d(0.5), cobros: cuentaDePrueba(1) };
const TRES_DE_40 = ["400000000", "400000000", "400000000"];
const EN_MANO = { identidad: "persona", premios: ["0", "0", "0"], premio_en_mano: { es: "Auriculares", en: "Headphones" } };
const CON_DOLARES = { identidad: "persona", premios: TRES_DE_40 };
const APAGADOS: CobroDelEvento = { enMano: false, conDolares: false, precios: { 150: 70_000_000n, 300: 120_000_000n } };

interface Preguntas {
  aLaSala: number;
  porPersonas: number;
  deEstado: number;
}

/** El cobro de hoy, con o sin la dependencia del evento, y las preguntas a la sala contadas. */
function conCobro(m: Mundo, o: { evento?: "sin" | null | CobroDelEvento; conEstado?: boolean; saldo?: bigint } = {}): Preguntas {
  m.cuenta = ORIGEN;
  m.deps.cambiarDeCuenta = () => undefined;
  const n: Preguntas = { aLaSala: 0, porPersonas: 0, deEstado: 0 };
  const deps: DepsDeComision = {
    comision: () => CONFIG,
    billetera: async () => "google",
    mirarRed: async () => ({ tipo: "no-pagada", suma: 0n }),
    saldo: async () => o.saldo ?? d(200),
    portero: async () => "atiende",
    pagar: async () => ({ tipo: "listo", hash: "a".repeat(64) }),
    confirmar: async () => null,
    puedeVolverALista: async () => true,
    cargar: () => undefined,
    candado: (_nombre, f) => f(),
    ...(o.evento === undefined || o.evento === "sin" ? {} : { evento: () => o.evento as CobroDelEvento | null }),
  };
  m.deps.comision = deps;
  m.deps.sesion = async () => "token-de-prueba";
  m.deps.salaLista = async () => {
    n.aLaSala++;
    return true;
  };
  m.deps.personasParaCobrar = async () => {
    n.porPersonas++;
    return true;
  };
  if (o.conEstado) {
    m.deps.estadoParaCobrar = async () => {
      n.deEstado++;
      return { listas: true, evento: null };
    };
  }
  return n;
}

const borradorDe = (cambios: Record<string, unknown>): string => JSON.stringify(campanaDeArchivo({ anotadas: 0, ...cambios }));

async function eligiendo(m: Mundo, p: Panel, contenido: string): Promise<void> {
  await elegirArchivo(m, p, contenido);
  await suelta(8);
}

beforeEach(() => {
  document.body.innerHTML = "";
  Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
});
afterEach(() => {
  cerrarTodos();
  vi.restoreAllMocks();
});

const SIN_EL_COBRO: [string, { evento?: "sin" | null | CobroDelEvento; conEstado?: boolean }][] = [
  ["sin la dependencia", { evento: "sin" }],
  ["con el cobro en null", { evento: null }],
  ["con los dos interruptores apagados", { evento: APAGADOS }],
  ["con el cobro en null y la pregunta nueva", { evento: null, conEstado: true }],
];

describe("sin el cobro del evento", () => {
  for (const [nombre, o] of SIN_EL_COBRO) {
    it(`${nombre}: un borrador con premio en mano dice que se revise el campo premios, con su tamaño o sin él`, async () => {
      for (const cambios of [EN_MANO, { ...EN_MANO, aforo: 150 }]) {
        const m = mundo();
        const n = conCobro(m, o);
        const p = nuevoPanel(m);
        await eligiendo(m, p, borradorDe(cambios));
        expect(vistaDe(p)).toBe("elegir");
        expect(texto(p, "#cpo-aviso")).toBe("Revisá el campo premios.");
        expect(n).toEqual({ aLaSala: 0, porPersonas: 0, deEstado: 0 });
        cerrarTodos();
        document.body.innerHTML = "";
      }
    });

    it(`${nombre}: un borrador de dólares pregunta una sola vez por las personas y cobra la comisión de hoy, con su tamaño o sin él`, async () => {
      for (const cambios of [CON_DOLARES, { ...CON_DOLARES, aforo: 150 }]) {
        const m = mundo();
        const n = conCobro(m, o);
        const p = nuevoPanel(m);
        await eligiendo(m, p, borradorDe(cambios));
        expect(texto(p, "#cpo-h")).toBe("Pagá 2,40 a Tinkazo");
        expect(n.aLaSala).toBe(1);
        expect(n.porPersonas + n.deEstado).toBe(1);
        expect(o.conEstado ? n.deEstado : n.porPersonas).toBe(1);
        cerrarTodos();
        document.body.innerHTML = "";
      }
    });
  }

  it("la cuenta de anotadas de una campaña sin tope es la de siempre", async () => {
    const m = mundo();
    m.cuenta = ORIGEN;
    const p = nuevoPanel(m);
    await eligiendo(m, p, archivoDe(EN_MANO));
    boton(p, "Abrir la inscripción").click();
    await vi.waitFor(() => expect(vistaDe(p)).toBe("abierta"));
    expect(texto(p, "#cpo-n-etiqueta")).toBe("personas en la lista");
  });

  it("un archivo firmado con tope lo dice en la cuenta, con los cobros como estén", async () => {
    const m = mundo();
    m.cuenta = ORIGEN;
    const p = nuevoPanel(m);
    await eligiendo(m, p, archivoDe({ ...EN_MANO, aforo: 300 }));
    boton(p, "Abrir la inscripción").click();
    await vi.waitFor(() => expect(vistaDe(p)).toBe("abierta"));
    expect(texto(p, "#cpo-n-etiqueta")).toBe("de 300 personas en la lista");
  });
});
