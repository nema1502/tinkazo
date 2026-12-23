// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CUENTA, OTRO_CONTRATO, T0 } from "../recibo-v3/ayuda-de-pruebas";
import type { AvisoV3, OpcionesDeAvisos } from "../stellar/v3/avisos";
import type { EventoV3 } from "../stellar/v3/lecturas";
import { fuentesDe, noche } from "./ayuda-de-pruebas";
import { FUENTES } from "./fuentes";
import { HUELLAS_DE_EJEMPLO } from "../ejemplo";
import { comprobar, type Comprobado } from "./juntar";
import { huellaDeLaPrimera } from "./otros";

/**
 * De quién es cada evento que selló la misma lista, con la fuente de verdad. De mentira son solo las dos lecturas de la red, y la de los
 * avisos respeta lo que se le pide: los bloques, los filtros y que no entren más de cinco.
 */

const h = vi.hoisted(() => {
  // El entorno de la página trae su propio Uint8Array, y la librería de Stellar no reconoce como suyos los bytes que arma Node.
  globalThis.Uint8Array = new TextEncoder().encode("").constructor as Uint8ArrayConstructor;
  return { avisos: [] as unknown[], guardados: new Map<string, unknown>(), pedidos: [] as { cuantos: number; desde: number | undefined }[], sinEstado: false, tarda: null as null | ((vez: number) => Promise<void>) };
});

vi.mock("../stellar/v3/avisos", async (original) => {
  const de = await original<typeof import("../stellar/v3/avisos")>();
  const { escribir } = await import("../stellar/v3/codigo");
  const enElFiltro = (a: AvisoV3, filtro: readonly string[]): boolean => {
    const id = escribir("huella", a.id).toXDR("base64");
    if (filtro[0] === "*") return filtro[1] === id;
    if (a.name === "opened") return filtro.join() === de.filtroDe({ name: "opened", id: a.id }).join();
    return a.name === "sealed" && a.commitment !== undefined && filtro.join() === de.filtroDe({ name: "sealed", batch: a.batch ?? 0, commitment: a.commitment }).join();
  };
  return {
    ...de,
    leerAvisos: async (_red: unknown, filtros: readonly string[][], { desde, hasta }: OpcionesDeAvisos = {}) => {
      if (filtros.length > 5) throw new Error("la red admite cinco filtros por pedido");
      h.pedidos.push({ cuantos: filtros.length, desde });
      await h.tarda?.(h.pedidos.length);
      const avisos = (h.avisos as AvisoV3[]).filter((a) => a.bloque >= (desde ?? 0) && a.bloque <= (hasta ?? Infinity) && filtros.some((f) => enElFiltro(a, f)));
      return { avisos, desde: desde ?? 0, hasta: hasta ?? 0, recortado: desde === undefined };
    },
  };
});
vi.mock("../stellar/v3/lecturas", async (original) => ({
  ...(await original<object>()),
  leerEventos: async (_red: unknown, ids: readonly string[]) => {
    if (h.sinEstado) throw new Error("rpc-sin-respuesta");
    if (ids.length > 200) throw new Error("la red admite doscientas entradas por pedido");
    return new Map([...h.guardados].filter(([id]) => ids.includes(id)));
  },
}));

const numeroDe = (n: number): string => n.toString(16).padStart(64, "0");
/** Un evento que selló esa lista con un aparato: el sello no dice de quién es. */
function ajeno(numero: string, huella: string, organiza: string, abierto: { hora: bigint; bloque: number }, sellado: { hora: bigint; bloque: number }): AvisoV3[] {
  const comun = { id: numero, opened_at: abierto.hora, tx: "aa".repeat(32), numero: "1", otros: {} };
  return [
    { ...comun, name: "opened", organizer: organiza, room: 10_044n, ...abierto },
    { ...comun, name: "sealed", batch: 1, commitment: huella, by: OTRO_CONTRATO, ...sellado },
  ] as unknown as AvisoV3[];
}

const n = noche();
const bloqueDeA = n.apertura?.bloque ?? 0;
let huella = "";
const mirar = async (): Promise<Comprobado> => comprobar(n.recibo(), fuentesDe(n, { avisos: FUENTES.avisos }).fuentes);

beforeEach(async () => {
  Object.assign(h, { avisos: [...n.avisos], guardados: new Map(), pedidos: [], sinEstado: false, tarda: null });
  huella = huellaDeLaPrimera(n.lista, (await comprobar(n.recibo(), fuentesDe(n).fuentes)).revision) ?? "";
});

describe("de quién es otro evento con la misma lista", () => {
  const abiertoAntes = { hora: T0 - 600n, bloque: bloqueDeA - 100 };
  const selladoDespues = { hora: T0 + 900n, bloque: bloqueDeA + 200 };
  const B = "77".repeat(32);

  it("uno de la misma cuenta, abierto antes que este y sellado después con un aparato, se encuentra por el evento guardado o por su aviso", async () => {
    const suyo = ajeno(B, huella, CUENTA, abiertoAntes, selladoDespues);
    h.avisos.push(...suyo);
    const esperado = [{ numero: B, hora: selladoDespues.hora, sala: 10_044n, misma: true }];
    // La red ya borró el evento: queda el aviso de su apertura, de antes que la de este.
    const c = await mirar();
    expect([c.otros, c.busqueda]).toEqual([esperado, "entera"]);
    expect(h.pedidos.at(-1)).toEqual({ cuantos: 1, desde: undefined });
    // Si el evento sigue guardado alcanza con eso, y no se recorren los avisos.
    h.pedidos.length = 0;
    h.guardados.set(B, { organizer: CUENTA, openedAt: abiertoAntes.hora, room: 10_044n } as EventoV3);
    expect((await mirar()).otros).toEqual(esperado);
    expect(h.pedidos).toHaveLength(1);
    // El guardado es de otra apertura del mismo número: no dice de quién es esta, y se busca su aviso.
    h.guardados.set(B, { organizer: OTRO_CONTRATO, openedAt: T0 + 5n, room: 1n } as EventoV3);
    expect((await mirar()).otros).toEqual(esperado);
  });

  it("si nadie dice de quién es, no se descarta en silencio: la búsqueda queda cortada", async () => {
    h.avisos.push(...ajeno(B, huella, CUENTA, abiertoAntes, selladoDespues).slice(1));
    for (const sinEstado of [false, true]) {
      h.sinEstado = sinEstado;
      const c = await mirar();
      expect([c.revision.color, c.otros, c.busqueda]).toEqual(["verde", [], "cortada"]);
    }
  });

  it("uno de otra cuenta y de después no prueba nada, y no ensucia el verde", async () => {
    h.avisos.push(...ajeno(B, huella, OTRO_CONTRATO, abiertoAntes, selladoDespues));
    const c = await mirar();
    expect([c.otros, c.busqueda]).toEqual([[], "entera"]);
  });

  it("los de otras cuentas no tapan al de la misma, sean cuantos sean", async () => {
    const senuelos = (cuantos: number): AvisoV3[] => Array.from({ length: cuantos }, (_, i) => ajeno(numeroDe(i + 1), huella, OTRO_CONTRATO, { hora: T0 + 20n, bloque: bloqueDeA + 20 }, { hora: T0 + 30n, bloque: bloqueDeA + 30 })).flat();
    const suyo = ajeno(B, huella, CUENTA, abiertoAntes, selladoDespues);
    h.avisos.push(...senuelos(7), ...suyo);
    const c = await mirar();
    expect([c.otros?.map((o) => o.numero), c.busqueda]).toEqual([[B], "entera"]);
    // Muchos más, si la red los guarda, tampoco: se piden en varias veces.
    h.avisos = [...n.avisos, ...senuelos(250), ...suyo];
    h.guardados = new Map(Array.from({ length: 250 }, (_, i) => [numeroDe(i + 1), { organizer: OTRO_CONTRATO, openedAt: T0 + 20n, room: 1n }]));
    const muchos = await mirar();
    expect([muchos.otros?.map((o) => o.numero), muchos.busqueda]).toEqual([[B], "entera"]);
    // Con más de los que se identifican no se sabe de todos. Se dice que son demasiados, porque probar de nuevo da lo mismo.
    h.avisos = [...n.avisos, ...senuelos(25), ...suyo];
    h.guardados = new Map();
    const d = await mirar();
    expect([d.otros, d.busqueda]).toEqual([[], "demasiados"]);
    // Si lo que no contestó fue la red, eso sí se arregla probando de nuevo.
    h.sinEstado = true;
    expect((await mirar()).busqueda).toBe("cortada");
  });

  describe("con la red lenta", () => {
    afterEach(() => void vi.useRealTimers());
    const nunca = new Promise<void>(() => undefined);

    it("averiguar quién abrió los otros no hace perder los avisos ya leídos", async () => {
      h.avisos.push(...ajeno(B, huella, CUENTA, abiertoAntes, selladoDespues));
      vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
      // La lectura de siempre tarda veinte segundos, y la de las aperturas no contesta nunca.
      h.tarda = (vez) => (vez === 1 ? new Promise((r) => setTimeout(r, 20_000)) : nunca);
      const pedido = FUENTES.avisos("testnet", { numero: n.numero, huella }, { desde: bloqueDeA });
      await vi.advanceTimersByTimeAsync(26_000);
      const vistos = await pedido;
      expect([vistos?.avisos.length, vistos?.aperturas]).toEqual([n.avisos.length + 1, []]);
    });

    it("tampoco si a quien pregunta se le acaba el tiempo antes", async () => {
      h.avisos.push(...ajeno(B, huella, CUENTA, abiertoAntes, selladoDespues));
      h.tarda = (vez) => (vez === 1 ? Promise.resolve() : nunca);
      const c = await comprobar(n.recibo(), fuentesDe(n, { avisos: FUENTES.avisos }).fuentes, 1_500);
      expect([c.revision.color, c.otros, c.busqueda]).toEqual(["verde", [], "cortada"]);
    });
  });

  it("uno de antes del que no se sabe de quién es se cuenta sin decir que es de otra cuenta", async () => {
    h.avisos.push(...ajeno(B, huella, OTRO_CONTRATO, abiertoAntes, { hora: T0 - 300n, bloque: bloqueDeA - 50 }).slice(1));
    expect((await (await mirar()).mirarAntes())?.otros).toEqual([{ numero: B, hora: T0 - 300n, sala: null, misma: null }]);
  });
});

describe("la lista de ejemplo del sitio", () => {
  it("es la de ahora y también la de antes: con las dos hay sellos hechos y enlaces repartidos", () => {
    expect([...FUENTES.deEjemplo()]).toEqual([...HUELLAS_DE_EJEMPLO]);
  });
});
