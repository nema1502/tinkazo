import { describe, expect, it } from "vitest";
import { CUENTA, OTRO_CONTRATO, T0 } from "../recibo-v3/ayuda-de-pruebas";
import type { AvisoV3 } from "../stellar/v3/avisos";
import { LISTA, fuentesDe, noche, nocheAbierta, soloHashes, vistos } from "./ayuda-de-pruebas";
import { comprobar } from "./juntar";
import { eventoDeLaSala, huellaDeLaPrimera } from "./otros";

/** Qué se le pregunta a la red, qué se completa y qué queda dicho cuando no contesta. La revisión es la de verdad. */

const faltas = (c: Awaited<ReturnType<typeof comprobar>>): string[] => [...new Set(c.revision.faltas.map((f) => f.tipo))];
const problemas = (c: Awaited<ReturnType<typeof comprobar>>): string[] => c.revision.problemas.map((p) => p.tipo);

describe("juntar lo que dice la red", () => {
  it("con todo a mano da verde, sin buscar un cierre ni una firma que ya vinieron", async () => {
    const n = noche();
    const { fuentes, pedidos } = fuentesDe(n);
    const c = await comprobar(n.recibo(), fuentes);
    expect([c.revision.color, c.cierreHallado, c.otros]).toEqual(["verde", false, []]);
    expect(pedidos).toMatchObject({ transacciones: 1, estado: 1, avisos: 1, cierre: 0, firma: 0, firmaVale: 3 });
    expect(await c.mirarAntes()).toEqual({ otros: [], otraApertura: false });
  });

  it("da verde solo con el historial, cuando la red ya borró el evento y sus avisos, y con un enlace que trae solo los hashes", async () => {
    const n = noche();
    const borrado = { estado: async () => ({ bloque: n.bloque + 500_000, evento: null, tandas: [] }), avisos: async () => vistos([], true) };
    for (const recibo of [n.recibo(), soloHashes(n.recibo())]) {
      const c = await comprobar(recibo, fuentesDe(n, borrado).fuentes);
      expect([c.revision.color, faltas(c), problemas(c), c.busqueda]).toEqual(["verde", [], [], "tarde"]);
    }
  });

  it("da verde sin el historial, con los avisos y el estado", async () => {
    const n = noche();
    const c = await comprobar(n.recibo(), fuentesDe(n, { transacciones: async () => new Map() }).fuentes);
    expect([c.revision.color, faltas(c)]).toEqual(["verde", []]);
  });

  it("con la conexión cortada nunca es verde, y dice qué no miró", async () => {
    const n = noche();
    const nada = { transacciones: async () => new Map(), codigo: async () => null, estado: async () => null, avisos: async () => null };
    const c = await comprobar(n.recibo(), fuentesDe(n, nada).fuentes);
    expect([c.revision.color, faltas(c).sort(), c.otros]).toEqual(["amarillo", ["codigo-sin-mirar", "sin-historial"], null]);
    expect(await c.mirarAntes()).toBeNull();
  });

  it("a un contrato ajeno no le pregunta nada", async () => {
    const n = noche();
    const { fuentes, pedidos } = fuentesDe(n);
    for (const recibo of [n.recibo({ contrato: OTRO_CONTRATO }), n.recibo({ red: "mainnet" }), n.recibo({ red: "constructor" })]) {
      const c = await comprobar(recibo, fuentes);
      expect([c.revision.color, problemas(c)]).toEqual(["rojo", ["contrato-ajeno"]]);
    }
    expect(pedidos).toMatchObject({ transacciones: 0, codigo: 0, estado: 0, avisos: 0, cierre: 0, firma: 0, firmaVale: 0 });
  });

  it("el cierre que el enlace no trae lo busca: en los avisos y, si ya no están, en la cuenta de quien organizó", async () => {
    const n = noche();
    const sinCierre = n.recibo({ cierre: null });
    const conAvisos = fuentesDe(n);
    const c = await comprobar(sinCierre, conAvisos.fuentes);
    expect([c.revision.color, c.cierreHallado, conAvisos.pedidos.cierre]).toEqual(["verde", true, 0]);
    expect(c.revision.evento?.cerrado).not.toBeNull();

    const pedido: unknown[] = [];
    const sinAvisos = fuentesDe(n, { avisos: async () => vistos([]), estado: async () => null, cierre: async (...con) => (pedido.push(con), n.cierre?.hash ?? null) });
    const d = await comprobar(sinCierre, sinAvisos.fuentes);
    expect([d.revision.color, d.cierreHallado]).toEqual(["verde", true]);
    // Con la hora en que se abrió: la misma clave se puede volver a abrir, y el cierre de otra apertura no es el de esta.
    expect(pedido).toEqual([["testnet", CUENTA, { numero: n.numero, abierto: T0 }, n.tandas[2]?.sello?.bloque]]);
  });

  it("un evento que sigue abierto no se da por terminado, ni se busca su cierre", async () => {
    const n = nocheAbierta();
    const { fuentes, pedidos } = fuentesDe(n);
    const c = await comprobar(n.recibo(), fuentes);
    expect([c.revision.color, faltas(c), pedidos.cierre]).toEqual(["amarillo", ["sin-cierre"], 0]);
    expect(c.revision.avisos.map((a) => a.tipo)).toContain("sigue-abierto");
  });

  it("si nadie encuentra el cierre queda en amarillo, y si la red dice que cerró, en rojo", async () => {
    const n = noche();
    const c = await comprobar(n.recibo({ cierre: null }), fuentesDe(n, { avisos: async () => vistos([]), estado: async () => null }).fuentes);
    expect([c.revision.color, faltas(c)]).toEqual(["amarillo", ["sin-cierre"]]);
    const d = await comprobar(n.recibo({ cierre: null }), fuentesDe(n, { avisos: async () => null }).fuentes);
    expect([d.revision.color, problemas(d)]).toEqual(["rojo", ["ya-cerro"]]);
  });

  it("un enlace al que le falta un sorteo da rojo por eso, también si encuentra el cierre", async () => {
    const n = noche();
    const c = await comprobar(n.recibo({ cierre: null, tandas: n.tandas.slice(0, 2), lista: n.lista.slice(0, 12) }), fuentesDe(n).fuentes);
    expect([c.revision.color, new Set(problemas(c))]).toEqual(["rojo", new Set(["mas-tandas"])]);
  });

  it("las firmas que faltan se traen, una detrás de otra, y se comprueban igual", async () => {
    const n = noche();
    const sinFirmas = n.recibo({ tandas: n.tandas.map((t) => ({ ...t, firma: null })) });
    const { fuentes, pedidos } = fuentesDe(n);
    const c = await comprobar(sinFirmas, fuentes);
    expect([c.revision.color, pedidos.firma, pedidos.firmaVale]).toEqual(["verde", 3, 3]);
    // Una que no llega deja el amarillo, y no se sigue pidiendo.
    const cortada = fuentesDe(n, { firma: async () => null });
    const d = await comprobar(sinFirmas, cortada.fuentes);
    expect([d.revision.color, cortada.pedidos.firma]).toEqual(["amarillo", 1]);
    // Una que no es la de esa ronda da rojo, venga de donde venga.
    const falsa = await comprobar(sinFirmas, fuentesDe(n, { firma: async () => "8".repeat(96) }).fuentes);
    expect([falsa.revision.color, problemas(falsa)]).toEqual(["rojo", ["firma"]]);
  });
});

describe("con la red trabada", () => {
  const nunca = <T>(): Promise<T> => new Promise<T>(() => undefined);

  it("contesta igual cuando se acaba el tiempo, con lo que se llegó a ver y sin dar verde", async () => {
    const n = noche();
    const trabada = {
      codigo: () => nunca<null>(),
      estado: () => nunca<null>(),
      avisos: () => nunca<null>(),
      // La apertura llegó y las otras no: lo que se vio no se pierde.
      transacciones: async (_red: string, _hashes: readonly string[], corte?: Promise<void>) => {
        await corte;
        return new Map([...n.historial].filter(([h]) => h === n.apertura?.hash));
      },
    };
    const c = await comprobar(n.recibo(), fuentesDe(n, trabada).fuentes, 100);
    expect([c.revision.color, faltas(c).sort(), c.busqueda]).toEqual(["amarillo", ["codigo-sin-mirar", "sin-historial"], "cortada"]);
    expect(c.revision.faltas.flatMap((f) => (f.tipo === "sin-historial" ? [f.parte] : []))).not.toContain("apertura");
  });

  it("con el historial colgado igual busca los avisos y el cierre: un evento bueno no sale en rojo", async () => {
    const n = noche();
    const pedidas: (readonly string[])[] = [];
    // La primera vez no contesta nunca, y se queda con lo que le den. Lo que se pide después llega.
    const colgado = {
      transacciones: async (_red: string, hashes: readonly string[], corte?: Promise<void>) => {
        pedidas.push(hashes);
        if (pedidas.length === 1) return corte?.then(() => new Map()) ?? nunca<never>();
        return new Map([...n.historial].filter(([h]) => hashes.includes(h)));
      },
    };
    const c = await comprobar(n.recibo({ cierre: null }), fuentesDe(n, colgado).fuentes, 400);
    expect([c.revision.color, problemas(c), faltas(c), c.cierreHallado]).toEqual(["verde", [], [], true]);
    expect(pedidas[1]).toEqual([n.cierre?.hash]);
    // También alcanza para buscarlo en la cuenta de quien organizó, si los avisos ya no están. Contesta un rato después.
    pedidas.length = 0;
    const cierre = (): Promise<string | null> => new Promise((r) => setTimeout(() => r(n.cierre?.hash ?? null), 30));
    const d = await comprobar(n.recibo({ cierre: null }), fuentesDe(n, { ...colgado, avisos: async () => vistos([]), estado: async () => null, cierre }).fuentes, 1_500);
    expect([d.cierreHallado, problemas(d)]).toEqual([true, []]);
  });

  it("si el recibo dice en qué bloque se abrió, los avisos no esperan al historial", async () => {
    const n = noche();
    let soltar = (): void => undefined;
    const llegaron = new Promise<void>((r) => (soltar = r));
    const { fuentes } = fuentesDe(n);
    // El historial contesta recién cuando ya se pidieron los avisos: encadenados, no llegaría nunca.
    const c = await comprobar(n.recibo(), {
      ...fuentes,
      transacciones: async (...con) => (await llegaron, fuentes.transacciones(...con)),
      avisos: (...con) => (soltar(), fuentes.avisos(...con)),
    });
    expect(c.revision.color).toBe("verde");
  }, 5_000);

  it("tampoco espera para siempre un cierre ni un número que no llegan", async () => {
    const n = noche();
    const sinCierre = await comprobar(n.recibo({ cierre: null }), fuentesDe(n, { avisos: async () => vistos([]), estado: async () => null, cierre: () => nunca<null>() }).fuentes, 100);
    expect(faltas(sinCierre)).toEqual(["sin-cierre"]);
    const sinFirmas = n.recibo({ tandas: n.tandas.map((t) => ({ ...t, firma: null })) });
    const c = await comprobar(sinFirmas, fuentesDe(n, { firma: () => nunca<null>() }).fuentes, 100);
    expect(c.revision.color).toBe("amarillo");
  });
});

describe("hasta dónde se pudo buscar", () => {
  it("lo dice: entera, tarde para un evento viejo, o cortada si el nodo guarda menos de lo que debería", async () => {
    const n = noche();
    const cual = async (cambios: Parameters<typeof fuentesDe>[1]): Promise<string> => (await comprobar(n.recibo(), fuentesDe(n, cambios).fuentes)).busqueda;
    const recortados = { avisos: async () => vistos(n.avisos, true) };
    const dia = 86_400n;
    expect(await cual({})).toBe("entera");
    expect(await cual({ ...recortados, ahora: () => T0 + 8n * dia })).toBe("tarde");
    expect(await cual({ ...recortados, ahora: () => T0 + 2n * dia })).toBe("cortada");
    expect(await cual({ avisos: async () => null })).toBe("cortada");
  });
});

describe("la misma lista en otro evento", () => {
  /** Otro evento con la misma lista del primer sorteo, con su hora corrida. */
  const otro = async (cambios: { organiza?: string; hora: bigint; bloque: number; nombre?: string }): Promise<AvisoV3[]> => {
    const n = noche();
    const huella = huellaDeLaPrimera(n.lista, (await comprobar(n.recibo(), fuentesDe(n).fuentes)).revision);
    expect(huella).toMatch(/^[0-9a-f]{64}$/);
    const id = "77".repeat(32);
    const comun = { id, opened_at: cambios.hora, hora: cambios.hora, bloque: cambios.bloque, tx: "aa".repeat(32), numero: "1", otros: {} };
    return [
      { ...comun, name: "opened", organizer: cambios.organiza ?? CUENTA, room: 10_044n },
      { ...comun, name: "sealed", batch: 1, commitment: cambios.nombre ?? huella, by: OTRO_CONTRATO },
    ] as unknown as AvisoV3[];
  };

  it("la misma cuenta, antes o después: se dice, con su número", async () => {
    const n = noche();
    const antes = await comprobar(n.recibo(), fuentesDe(n, {}, await otro({ hora: T0 - 600n, bloque: 5_000_000 })).fuentes);
    expect(antes.otros).toEqual([]);
    expect((await antes.mirarAntes())?.otros).toEqual([{ numero: "77".repeat(32), hora: T0 - 600n, sala: 10_044n, misma: true }]);
    const despues = await comprobar(n.recibo(), fuentesDe(n, {}, await otro({ hora: T0 + 900n, bloque: 7_000_000 })).fuentes);
    expect(despues.otros).toHaveLength(1);
    // La lista de ejemplo del sitio la usa cualquiera que lo prueba: que se repita no dice nada.
    const [, sello] = await otro({ hora: T0 + 900n, bloque: 7_000_000 });
    const deEjemplo = (): string => (sello?.name === "sealed" ? (sello.commitment ?? "") : "");
    const c = await comprobar(n.recibo(), fuentesDe(n, { deEjemplo }, await otro({ hora: T0 + 900n, bloque: 7_000_000 })).fuentes);
    expect(c.otros).toEqual([]);
    // No cambia lo que da la revisión: el recibo cuadra.
    expect(despues.revision.color).toBe("verde");
  });

  it("de otra cuenta vale si es de antes: después, una huella publicada la copia cualquiera", async () => {
    const n = noche();
    const ajeno = (hora: bigint, bloque: number) => otro({ organiza: OTRO_CONTRATO, hora, bloque });
    const c = await comprobar(n.recibo(), fuentesDe(n, {}, await ajeno(T0 - 600n, 5_000_000)).fuentes);
    expect((await c.mirarAntes())?.otros).toMatchObject([{ misma: false }]);
    const d = await comprobar(n.recibo(), fuentesDe(n, {}, await ajeno(T0 + 900n, 7_000_000)).fuentes);
    expect(d.otros).toEqual([]);
  });

  it("con otra lista no hay nada que decir, y con la del enlace cambiada no se busca", async () => {
    const n = noche();
    const c = await comprobar(n.recibo(), fuentesDe(n, {}, await otro({ hora: T0 + 900n, bloque: 7_000_000, nombre: "12".repeat(32) })).fuentes);
    expect(c.otros).toEqual([]);
    const cambiada = n.recibo({ lista: n.lista.map((x, i) => (i === 0 ? "Otra persona" : x)) });
    const d = await comprobar(cambiada, fuentesDe(n).fuentes);
    expect(huellaDeLaPrimera(cambiada.lista, d.revision)).toBeNull();
  });

  it("si el mismo número ya se había abierto otra vez, se avisa", async () => {
    const n = noche();
    const vieja = { ...n.avisos.find((a) => a.name === "opened"), opened_at: T0 - 900_000n, bloque: 4_000_000 } as AvisoV3;
    const c = await comprobar(n.recibo(), fuentesDe(n, {}, [vieja]).fuentes);
    expect((await c.mirarAntes())?.otraApertura).toBe(true);
  });
});

describe("buscar por el número de sala", () => {
  it("cuenta los sorteos, los premios y los nombres, sin nombrar a nadie", () => {
    const n = noche();
    expect(eventoDeLaSala(10_001n, n.avisos)).toEqual({ numero: n.numero, sala: 10_001n, abierto: T0, sorteos: 3, premios: 4, lineas: LISTA.length + 3, cerrado: true });
    expect(eventoDeLaSala(10_001n, nocheAbierta().avisos)?.cerrado).toBe(false);
    expect(eventoDeLaSala(10_002n, n.avisos)).toBeNull();
  });
});
