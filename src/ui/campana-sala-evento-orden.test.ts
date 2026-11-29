// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Lo que pasa entre el paso de la sala y el del sitio al prender cada cobro del evento, y con cada error de orden, tal como lo
 * cuenta docs/operacion.md en El cobro del evento. El primero, con la sala prendida y el sitio todavía no, no cambia nada para
 * nadie. El segundo, en cualquiera de los dos órdenes, deja de ofrecer el pago a toda campaña de personas con dólares nueva
 * hasta que los dos dicen lo mismo. Ningún error de orden cobra: el panel dice Todavía no se puede activar. Los precios de estas
 * pruebas (7 y 12) son números de ejemplo de la configuración, no un precio.
 */

vi.mock("./qr", () => ({ pintarQr: async () => true, precargarQr: async () => undefined }));

import type { CobroDelEvento } from "../campana/cobro-evento";
import { CENTAVO, DOLAR } from "../campana/comision";
import { cuentaDePrueba } from "../campana/cuentas-de-prueba";
import type { ConfigDeComision } from "../stellar/comision-config";
import { eventoDelBuild, leerElCobroDelEvento } from "../stellar/evento-config";
import type { DepsDeComision } from "./campana-comision";
import { type Mundo, type Panel, botones, campanaDeArchivo, cerrarTodos, elegirArchivo, mundo, nuevoPanel, principales, suelta, texto, vistaDe } from "./campana-sala-mundo";

const d = (dolares: number): bigint => BigInt(Math.round(dolares * 100)) * CENTAVO;
const ORIGEN = cuentaDePrueba(5);
const CONFIG: ConfigDeComision = { pb: 200n, minimo: d(1.5), cuenta: cuentaDePrueba(2), costo: d(0.5), cobros: cuentaDePrueba(1) };
const precios = { 150: 70_000_000n, 300: 120_000_000n } as const;
const PRIMERO: CobroDelEvento = { enMano: true, conDolares: false, precios };
const SEGUNDO: CobroDelEvento = { enMano: false, conDolares: true, precios };
const AMBOS: CobroDelEvento = { enMano: true, conDolares: true, precios };

const EN_MANO = { identidad: "persona", premios: ["0", "0", "0"], premio_en_mano: { es: "Auriculares", en: "Headphones" } };
const CON_DOLARES = { identidad: "persona", premios: ["400000000", "400000000", "400000000"] };
const NO_SE_PUEDE = "Todavía no se puede activar";

interface Lado {
  /** Lo que cobra el sitio por el evento. */
  sitio: CobroDelEvento | null;
  /** Lo que la sala dice que cobra por el evento al preguntarle por las personas. */
  sala: CobroDelEvento | null;
}

function conLados(m: Mundo, lados: Lado): { hecho: string[] } {
  m.cuenta = ORIGEN;
  m.deps.cambiarDeCuenta = () => undefined;
  const x = { hecho: [] as string[] };
  const deps: DepsDeComision = {
    comision: () => CONFIG,
    billetera: async () => "google",
    mirarRed: async () => ({ tipo: "no-pagada", suma: 0n }),
    saldo: async () => d(200),
    portero: async () => "atiende",
    pagar: async (pedido) => {
      x.hecho.push(`pagar ${pedido.sale}`);
      return { tipo: "listo", hash: "a".repeat(64) };
    },
    confirmar: async () => null,
    puedeVolverALista: async () => true,
    cargar: () => undefined,
    candado: (_nombre, f) => f(),
    evento: () => lados.sitio,
  };
  m.deps.comision = deps;
  m.deps.sesion = async () => "token-de-prueba";
  m.deps.activar = async () => {
    x.hecho.push("activar");
    return { ok: false, motivo: "acceso" };
  };
  m.deps.salaLista = async () => true;
  m.deps.personasParaCobrar = async () => true;
  m.deps.estadoParaCobrar = async () => ({ listas: true, evento: lados.sala });
  return x;
}

const borradorDe = (cambios: Record<string, unknown>): string => JSON.stringify(campanaDeArchivo({ anotadas: 0, ...cambios }));
const botonesDe = (p: Panel): string => botones(p).map((b) => (b.textContent ?? "").trim()).join("|");

/** El panel con ese borrador y esos dos lados: el título, el aviso, los botones principales y lo que se hizo. */
async function verBorrador(lados: Lado, cambios: Record<string, unknown>): Promise<{ titulo: string; aviso: string; vista: string; principales: string[]; botones: string; hecho: string[] }> {
  const m = mundo();
  const x = conLados(m, lados);
  const p = nuevoPanel(m);
  await elegirArchivo(m, p, borradorDe(cambios));
  await suelta(8);
  const visto = {
    titulo: texto(p, "#cpo-h"),
    aviso: texto(p, "#cpo-aviso"),
    vista: vistaDe(p),
    principales: principales(p).map((b) => b.textContent ?? ""),
    botones: botonesDe(p),
    hecho: [...x.hecho],
  };
  cerrarTodos();
  document.body.innerHTML = "";
  return visto;
}

beforeEach(() => {
  document.body.innerHTML = "";
  Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
});
afterEach(() => {
  cerrarTodos();
  vi.restoreAllMocks();
});

describe("el primero, con la sala prendida y el sitio todavía no, no cambia nada para nadie", () => {
  const lados: Lado = { sitio: null, sala: PRIMERO };

  it("el borrador con premio en mano no se toma, como siempre", async () => {
    const v = await verBorrador(lados, { ...EN_MANO, aforo: 150 });
    expect(v.vista).toBe("elegir");
    expect(v.aviso).toBe("Revisá el campo premios.");
    expect(v.hecho).toEqual([]);
  });

  it("el borrador con dólares paga la comisión de hoy, con su tamaño o sin él", async () => {
    for (const cambios of [CON_DOLARES, { ...CON_DOLARES, aforo: 150 }]) {
      expect((await verBorrador(lados, cambios)).titulo, JSON.stringify(cambios)).toBe("Pagá 2,40 a Tinkazo");
    }
  });
});

describe("el segundo, entre el paso de la sala y el del sitio, no ofrece pagar ninguna campaña de personas con dólares", () => {
  const ordenes: [string, Lado][] = [
    ["la sala primero, con el primero ya prendido", { sitio: PRIMERO, sala: AMBOS }],
    ["la sala primero, sin el primero", { sitio: null, sala: SEGUNDO }],
    ["el sitio primero, con el primero ya prendido", { sitio: AMBOS, sala: PRIMERO }],
  ];
  for (const [nombre, lados] of ordenes) {
    it(nombre, async () => {
      for (const cambios of [CON_DOLARES, { ...CON_DOLARES, aforo: 150 }]) {
        const v = await verBorrador(lados, cambios);
        const que = `${nombre} ${JSON.stringify(cambios)}`;
        // Sin tamaño, con el sitio ya prendido, el panel lo dice antes de preguntar. En los demás casos, la sala no dice lo mismo.
        if (lados.sitio?.conDolares === true && !("aforo" in cambios)) expect(v.aviso, que).toBe("Revisá el campo aforo.");
        else expect(v.titulo, que).toBe(NO_SE_PUEDE);
        expect(v.botones, que).not.toMatch(/Pagar|Cargar/u);
        expect(v.hecho, que).toEqual([]);
      }
    });
  }

  it("con los dos prendidos, el borrador con su tamaño se cobra con el evento sumado", async () => {
    expect((await verBorrador({ sitio: AMBOS, sala: AMBOS }, { ...CON_DOLARES, aforo: 150 })).titulo).toBe("Pagá 9,40 a Tinkazo");
  });
});

describe("cada error de orden se ve en el panel y no cobra", () => {
  it("el sitio antes que la sala, con el primero: el premio en mano dice Todavía no se puede activar y los dólares siguen como siempre", async () => {
    const lados: Lado = { sitio: PRIMERO, sala: null };
    const v = await verBorrador(lados, { ...EN_MANO, aforo: 150 });
    expect(v.titulo).toBe(NO_SE_PUEDE);
    expect(v.principales).toEqual(["Probar de nuevo"]);
    expect(v.hecho).toEqual([]);
    expect((await verBorrador(lados, CON_DOLARES)).titulo).toBe("Pagá 2,40 a Tinkazo");
  });

  it("un precio distinto: las campañas de ese tamaño no se cobran y las del otro sí", async () => {
    const lados: Lado = { sitio: PRIMERO, sala: { ...PRIMERO, precios: { 150: precios[150], 300: 130_000_000n } } };
    expect((await verBorrador(lados, { ...EN_MANO, aforo: 150 })).titulo).toBe("Pagá 7,00 a Tinkazo");
    const grande = await verBorrador(lados, { ...EN_MANO, aforo: 300 });
    expect(grande.titulo).toBe(NO_SE_PUEDE);
    expect(grande.hecho).toEqual([]);
  });
});

describe("una variable con un salto de línea o un espacio", () => {
  const comision = {
    VITE_COMISION_PB: "200",
    VITE_COMISION_MINIMO: "1.50",
    VITE_COMISION_CUENTA: cuentaDePrueba(2),
    VITE_RETIRO_COSTO: "0.50",
    VITE_RETIRO_CUENTA: cuentaDePrueba(1),
  };
  const bien = { enMano: "1", conDolares: "1", chico: "7", grande: "12" };

  it("un interruptor queda apagado, en el sitio y en la sala", () => {
    for (const mal of ["1\n", "1\r\n", " 1", "1 "]) {
      const sitio = eventoDelBuild({ ...comision, VITE_EVENTO_AL_PAGAR: mal, VITE_EVENTO_PRECIO_CHICO: "7", VITE_EVENTO_PRECIO_GRANDE: "12" });
      expect(sitio, JSON.stringify(mal)).toBeNull();
      expect(leerElCobroDelEvento({ ...bien, conDolares: mal }, d(0.5)), JSON.stringify(mal)).toMatchObject({ enMano: true, conDolares: false });
    }
  });

  it("un precio se lee sin los espacios de sus costados", () => {
    expect(leerElCobroDelEvento({ ...bien, chico: "7\n", grande: " 12\r\n" }, d(0.5))?.precios).toEqual({ 150: 7n * DOLAR, 300: 12n * DOLAR });
  });
});

describe("docs/operacion.md lo cuenta", () => {
  const operacion = readFileSync(resolve(process.cwd(), "docs/operacion.md"), "utf8").replace(/\s+/gu, " ");
  const desde = operacion.indexOf("### El cobro del evento");
  const hasta = operacion.indexOf("## El cobro a las campañas de empresa", desde);
  const apartado = operacion.slice(desde, hasta);

  it("no dice que prender el segundo en la sala primero no cambia nada", () => {
    expect(desde).toBeGreaterThan(-1);
    expect(hasta).toBeGreaterThan(desde);
    expect(apartado).not.toContain("Para el segundo cobro es lo mismo");
    expect(apartado).toContain("Con la sala prendida y el sitio todavía apagado, el primero no cambia nada para nadie");
  });

  it("dice el orden del segundo y qué pasa entre sus dos pasos", () => {
    expect(apartado).toContain("**El orden para prender el segundo**");
    expect(apartado).toContain("en el orden que sea, el panel no ofrece pagar ninguna campaña de personas con dólares");
    expect(apartado).toContain("en la misma ventana corta, fuera de evento");
    expect(apartado).toContain("`VITE_EVENTO_CON_DOLARES=1`");
    expect(apartado).toContain("`EVENTO_CON_DOLARES = \"1\"`");
    expect(apartado).toContain("`con_dolares` en verdadero");
  });

  it("dice qué pasa con cada error de orden y cómo se comprueba", () => {
    for (const caso of [
      "**Si un paso sale mal.**",
      "**El sitio antes que la sala, con el primero.**",
      "**La sala sola, con el segundo.**",
      "**Un precio distinto en el sitio y en la sala.**",
      "**Una variable con un salto de línea o un espacio.**",
    ]) {
      expect(apartado, caso).toContain(caso);
    }
    expect(apartado).toContain('7 es `"70000000"`');
  });
});
