// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TOPE_DE_CARGAR_MS } from "./estados";

/**
 * El tope de la carga de la página, con relojes simulados. Los módulos que baja `arrancar()` se reemplazan por otros que
 * tardan lo que cada prueba pide (o que nunca llegan, o que fallan), y se mira qué pantalla queda y si el flujo arrancó.
 */

interface Control {
  /** Cuántos milisegundos tarda en llegar el módulo del flujo. `Infinity` es que nunca llega. */
  demoraMs: number;
  /** El módulo del flujo falla al bajar. */
  rechaza: boolean;
  construidos: number;
  iniciados: number;
}

const control: Control = { demoraMs: 0, rechaza: false, construidos: 0, iniciados: 0 };

/** Lo que usa la página, con los mismos ids que `prueba/llave/index.html`. */
function armarLaPagina(): void {
  document.body.innerHTML = `
    <h1 id="titulo"></h1><p id="linea"></p>
    <button id="principal"></button><button id="secundario"></button>
    <p id="copiado"></p><details id="costos"></details>`;
}

function prepararLosModulos(): void {
  vi.doMock("../version-nueva", () => ({}));
  vi.doMock("../stellar/passkey", () => ({ hayPasskeys: () => true }));
  vi.doMock("./destino", () => ({ leerPedidoDePremio: () => ({ ok: true, premio: null }), pideNota: () => null }));
  vi.doMock("./puente-kit", () => ({ abrirKit: () => ({}) }));
  vi.doMock("./rpc", () => ({ RpcDePrueba: class {} }));
  vi.doMock("./pagador", () => ({ crearPagador: () => ({}) }));
  vi.doMock("../protocol/quicknet", () => ({ fetchRound: async () => ({ signature: new Uint8Array() }) }));
  vi.doMock("../protocol/drand", () => ({ decompressG1: (b: Uint8Array) => b }));
  vi.doMock("./flujo", async () => {
    if (control.demoraMs === Infinity) await new Promise<never>(() => undefined);
    await new Promise<void>((r) => setTimeout(r, control.demoraMs));
    if (control.rechaza) throw new Error("no bajó");
    class Flujo {
      medidas = null;
      enlace = "";
      error = "";
      conFoco = true;
      contractId = "";
      private escucha: ((estado: string, datos: object) => void) | null = null;
      constructor() {
        control.construidos++;
      }
      onEstado(fn: (estado: string, datos: object) => void): void {
        this.escucha = fn;
      }
      async iniciar(): Promise<void> {
        control.iniciados++;
        this.escucha?.("inicio", {});
      }
      alTope(): void {}
      alVolver(): void {}
    }
    return { Flujo };
  });
}

interface Vista {
  readonly estado: string;
  readonly enlace: string;
}

const vista = (): Vista => (window as unknown as { __pruebaLlave: Vista }).__pruebaLlave;
const textoDeCostos = (): string => document.getElementById("costos")?.textContent ?? "";
const accionPrincipal = (): string | undefined => document.getElementById("principal")?.dataset["accion"];

async function abrirLaPagina(): Promise<void> {
  vi.resetModules();
  armarLaPagina();
  prepararLosModulos();
  await import("./pagina");
}

describe("el tope de la carga de la página", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    control.demoraMs = 0;
    control.rechaza = false;
    control.construidos = 0;
    control.iniciados = 0;
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.doUnmock("./flujo");
  });

  it("el tope es de 60 segundos", () => {
    expect(TOPE_DE_CARGAR_MS).toBe(60_000);
  });

  it("módulos lentos que llegan a los 20 segundos: el flujo arranca y nunca se ve la falla", async () => {
    control.demoraMs = 20_000;
    await abrirLaPagina();
    await vi.advanceTimersByTimeAsync(19_000);
    expect(vista().estado).toBe("cargando");
    await vi.advanceTimersByTimeAsync(1_500);
    expect(control.construidos).toBe(1);
    expect(control.iniciados).toBe(1);
    expect(vista().estado).toBe("inicio");
    await vi.advanceTimersByTimeAsync(2 * TOPE_DE_CARGAR_MS);
    expect(vista().estado).toBe("inicio");
    expect(textoDeCostos()).not.toContain("carga");
  });

  it("módulos que nunca llegan: la falla de carga sale a los 60 segundos y no antes", async () => {
    control.demoraMs = Infinity;
    await abrirLaPagina();
    await vi.advanceTimersByTimeAsync(TOPE_DE_CARGAR_MS - 1_000);
    expect(vista().estado).toBe("cargando");
    await vi.advanceTimersByTimeAsync(1_500);
    expect(vista().estado).toBe("falla");
    expect(textoDeCostos()).toContain(": carga");
    expect(accionPrincipal()).toBe("empezar");
    expect(control.iniciados).toBe(0);
  });

  it("módulos que llegan después de la falla: la falla se queda y el flujo no arranca", async () => {
    control.demoraMs = TOPE_DE_CARGAR_MS + 20_000;
    await abrirLaPagina();
    await vi.advanceTimersByTimeAsync(TOPE_DE_CARGAR_MS + 1_000);
    expect(vista().estado).toBe("falla");
    await vi.advanceTimersByTimeAsync(30_000);
    expect(control.construidos).toBe(0);
    expect(control.iniciados).toBe(0);
    expect(vista().estado).toBe("falla");
    expect(vista().enlace).toBe("");
    expect(textoDeCostos()).toContain(": carga");
    expect(accionPrincipal()).toBe("empezar");
  });

  it("un módulo que falla en bajar muestra la falla enseguida, sin esperar el tope", async () => {
    control.rechaza = true;
    control.demoraMs = 2_000;
    await abrirLaPagina();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(vista().estado).toBe("cargando");
    await vi.advanceTimersByTimeAsync(2_000);
    expect(vista().estado).toBe("falla");
    expect(textoDeCostos()).toContain(": carga");
    expect(control.iniciados).toBe(0);
  });
});
