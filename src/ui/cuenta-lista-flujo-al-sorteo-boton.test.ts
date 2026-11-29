// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * El botón Sellar la lista con `VITE_CUENTA_AL_SORTEO` cuando la pantalla del paso tarda en bajar (`cuenta-lista-flujo.ts`).
 * Dice «Revisando tu cuenta…» hasta que el paso se abre, pero no para siempre: si la descarga sigue sin llegar 4 segundos
 * después de la lectura, el botón vuelve a su texto, como cuando la variable está apagada. La descarga no se corta: si
 * llega después, el paso se abre igual y el botón no se toca otra vez.
 */

type Local = { activacion: "lista" | "falta" | "no-se-sabe"; proteccion: "lista" | "no-se-sabe" };

const h = vi.hoisted(() => {
  let soltar: () => void = () => undefined;
  const nueva = (): Promise<void> => new Promise<void>((r) => (soltar = r));
  return {
    bajada: nueva(),
    reiniciar() {
      this.bajada = nueva();
    },
    soltar: () => soltar(),
    abrir: vi.fn(),
    billetera: null as unknown,
    estado: vi.fn(),
    contar: vi.fn(),
    eventos: [] as string[],
  };
});

vi.mock("../stellar/config", async (orig) => {
  const o = await orig<typeof import("../stellar/config")>();
  return {
    ...o,
    get network() {
      return { ...o.network, name: "mainnet" };
    },
  };
});
vi.mock("../ensayo-modo", () => ({ sinGrabar: () => false, enPractica: () => false }));
vi.mock("../state", () => ({ app: { frozen: null, drawn: null } }));
vi.mock("../stellar/wallet-lite", () => ({ activeWallet: () => h.billetera }));
vi.mock("../stellar/wallet-pollar", () => ({ pollarWallet: { label: "Google" }, puedeUsarDesbloqueo: async () => false }));
vi.mock("./wallet-ui", () => ({
  currentSession: () => ({ address: "GAAA", mail: "ana@mail.com" }),
  cerrarSesion: async () => undefined,
  entrar: async () => undefined,
  openPicker: async () => undefined,
}));
vi.mock("./modo-ui", () => ({ pasarAModo: () => true, puedeCambiarDeModo: () => true, haceFaltaConfirmar: () => false, yaConfirmoPrimerOficial: () => true, marcarPrimerOficial: () => undefined }));
vi.mock("./participants", () => ({ parseNames: () => [] }));
vi.mock("./freeze", () => ({ freeze: async () => undefined }));
vi.mock("./contadores", () => ({ contarPasoOficial: (...a: unknown[]) => h.contar(...a) }));
vi.mock("@stellar/stellar-sdk", () => ({}));
vi.mock("./pantalla-completa", () => ({ soltarPantallaCompleta: () => undefined }));

const pollar = (local: Local) => ({
  submitsItself: true,
  address: "GAAA",
  label: "Google",
  estadoOficialLocal: () => local,
  estadoOficial: (...a: unknown[]) => h.estado(...a),
});
const TODO = { activacion: "lista", proteccion: "lista", correoConfirmado: false, tieneLlaves: false, unicoNavegador: false, correoDeLaCuenta: null };
const alRevisar = (revisando: boolean): void => void h.eventos.push(revisando ? "revisando" : "listo");

beforeEach(() => {
  vi.resetModules();
  vi.useRealTimers();
  vi.unstubAllEnvs();
  h.reiniciar();
  // La pantalla del paso baja recién cuando la prueba la suelta: mientras tanto, la descarga sigue en vuelo. Con `doMock`
  // cada prueba tiene su propia descarga (la fábrica de `vi.mock` queda guardada entre pruebas).
  vi.doMock("./cuenta-lista", async () => {
    await h.bajada;
    return { abrirCuentaLista: (...a: unknown[]) => h.abrir(...a) };
  });
  h.abrir.mockReset();
  h.abrir.mockImplementation(async () => {
    h.eventos.push("abrir");
    return true;
  });
  h.estado.mockReset();
  h.estado.mockResolvedValue({ ...TODO, activacion: "falta" });
  h.contar.mockReset();
  h.eventos = [];
  h.billetera = pollar({ activacion: "falta", proteccion: "no-se-sabe" });
  document.body.innerHTML = "";
  sessionStorage.clear();
  localStorage.clear();
  for (const m of ["log", "info", "warn", "error", "debug"] as const) vi.spyOn(console, m).mockImplementation(() => undefined);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("prendida, con la pantalla del paso que tarda en bajar", () => {
  beforeEach(() => vi.stubEnv("VITE_CUENTA_AL_SORTEO", "1"));

  it("el botón vuelve a su texto 4 segundos después de la lectura, y el paso se abre igual cuando llega", async () => {
    const { cuentaListaParaGrabar } = await import("./cuenta-lista-flujo");
    vi.useFakeTimers();
    let termino = false;
    const p = cuentaListaParaGrabar("sello", { alRevisar }).then((v) => {
      termino = true;
      return v;
    });
    await vi.advanceTimersByTimeAsync(3_900);
    // La lectura ya contestó y la descarga sigue: todavía revisando.
    expect(h.eventos).toEqual(["revisando"]);
    await vi.advanceTimersByTimeAsync(200);
    // A los 4 segundos de la lectura, el botón vuelve a su texto. Nada se cortó: el paso sigue por abrirse.
    expect(h.eventos).toEqual(["revisando", "listo"]);
    expect(h.abrir).not.toHaveBeenCalled();
    expect(termino).toBe(false);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(h.eventos).toEqual(["revisando", "listo"]);
    // La descarga llega: el paso se abre con lo que eligió la persona y el botón no se toca otra vez.
    vi.useRealTimers();
    h.soltar();
    expect(await p).toBe(true);
    expect(h.eventos).toEqual(["revisando", "listo", "abrir"]);
    expect(h.abrir.mock.calls[0]?.[2]).toMatchObject({ para: "sello", aPedido: "sorteo", inicial: { activacion: "falta" } });
    await new Promise((r) => setTimeout(r, 0));
    expect(h.contar).toHaveBeenCalledWith("abrio", "mainnet");
  });

  it("si la pantalla baja a tiempo, el botón dice Revisando hasta que el paso se abre, sin volver antes", async () => {
    h.soltar();
    const { cuentaListaParaGrabar } = await import("./cuenta-lista-flujo");
    vi.useFakeTimers();
    const p = cuentaListaParaGrabar("sello", { alRevisar });
    await vi.advanceTimersByTimeAsync(100);
    expect(await p).toBe(true);
    expect(h.eventos).toEqual(["revisando", "abrir", "listo"]);
    // El reloj del botón no queda vivo después de abrir.
    await vi.advanceTimersByTimeAsync(10_000);
    expect(h.eventos).toEqual(["revisando", "abrir", "listo"]);
  });

  it("si la lectura no contesta en 4 segundos y la pantalla tampoco baja, el botón vuelve a los 4 segundos siguientes", async () => {
    h.estado.mockReturnValue(new Promise(() => undefined));
    const { cuentaListaParaGrabar } = await import("./cuenta-lista-flujo");
    vi.useFakeTimers();
    void cuentaListaParaGrabar("sello", { alRevisar });
    await vi.advanceTimersByTimeAsync(7_900);
    expect(h.eventos).toEqual(["revisando"]);
    await vi.advanceTimersByTimeAsync(200);
    expect(h.eventos).toEqual(["revisando", "listo"]);
    expect(h.abrir).not.toHaveBeenCalled();
  });
});
