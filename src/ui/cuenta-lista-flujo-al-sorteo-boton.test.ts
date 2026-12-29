// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CLASE_CUENTA, CLASE_LISTO, CLASE_NO_CARGO, CLASE_TARDA, avisarQueListo, avisarQueNoCargo, avisarQueTarda } from "./aviso-no-cargo";

/**
 * El botón Sellar la lista con `VITE_CUENTA_AL_SORTEO` cuando la pantalla del paso tarda en bajar (`cuenta-lista-flujo.ts`).
 * Dice Revisando tu cuenta y no vuelve a quedar activo mientras la descarga siga en vuelo: en ese tramo un toque nuevo
 * no haría nada. Vuelve con el paso abierto, si no se pudo bajar (aviso de recargar) o a los 20 segundos del toque, con la
 * descarga todavía viva: ahí se avisa que sigue cargando, sin ofrecer recargar, y una descarga que llegue después no abre
 * el paso sola. Un toque nuevo reutiliza la descarga. Un segundo toque mientras carga no abre otro paso.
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

  it("el botón no vuelve a su texto mientras la descarga sigue dentro del tope, y el paso se abre cuando llega", async () => {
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
    await vi.advanceTimersByTimeAsync(15_000);
    // Mientras la descarga sigue en vuelo y no pasó el tope, el botón sigue apagado: un toque nuevo no haría nada.
    expect(h.eventos).toEqual(["revisando"]);
    expect(h.abrir).not.toHaveBeenCalled();
    expect(termino).toBe(false);
    expect(document.querySelector(`.${CLASE_NO_CARGO}`)).toBeNull();
    // La descarga llega: el paso se abre con lo que eligió la persona y recién ahí el botón vuelve a su texto.
    vi.useRealTimers();
    h.soltar();
    expect(await p).toBe(true);
    expect(h.eventos).toEqual(["revisando", "abrir", "listo"]);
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
    // Después de abrir, el botón no se toca otra vez.
    await vi.advanceTimersByTimeAsync(10_000);
    expect(h.eventos).toEqual(["revisando", "abrir", "listo"]);
  });

  it("si la lectura no contesta y la pantalla tampoco baja, el botón sigue apagado hasta el tope y ahí vuelve avisando", async () => {
    h.estado.mockReturnValue(new Promise(() => undefined));
    const { cuentaListaParaGrabar } = await import("./cuenta-lista-flujo");
    vi.useFakeTimers();
    const p = cuentaListaParaGrabar("sello", { alRevisar });
    await vi.advanceTimersByTimeAsync(19_900);
    expect(h.eventos).toEqual(["revisando"]);
    await vi.advanceTimersByTimeAsync(200);
    expect(await p).toBe(false);
    expect(h.eventos).toEqual(["revisando", "listo"]);
    expect(h.abrir).not.toHaveBeenCalled();
    expect(document.querySelectorAll(`.${CLASE_TARDA}`)).toHaveLength(1);
  });

  it("si la descarga cuelga más que el tope, el botón vuelve, se avisa que sigue cargando sin ofrecer recargar y no se sella", async () => {
    const { cuentaListaParaGrabar } = await import("./cuenta-lista-flujo");
    vi.useFakeTimers();
    const p = cuentaListaParaGrabar("sello", { alRevisar });
    await vi.advanceTimersByTimeAsync(19_900);
    expect(h.eventos).toEqual(["revisando"]);
    expect(document.querySelector(`.${CLASE_NO_CARGO}`)).toBeNull();
    await vi.advanceTimersByTimeAsync(200);
    expect(await p).toBe(false);
    expect(h.eventos).toEqual(["revisando", "listo"]);
    expect(document.querySelectorAll(`.${CLASE_TARDA}`)).toHaveLength(1);
    // No es el aviso de recargar: la descarga sigue viva y recargar la reiniciaría.
    expect(document.querySelector(`.${CLASE_TARDA} [data-accion="recargar"]`)).toBeNull();
    expect(document.querySelectorAll(`.${CLASE_NO_CARGO}:not(.${CLASE_TARDA})`)).toHaveLength(0);
    expect(h.abrir).not.toHaveBeenCalled();
  });

  it("un resultado que llega bien después del tope no abre el paso solo ni toca el botón, y el aviso pasa a Ya cargó", async () => {
    const { cuentaListaParaGrabar } = await import("./cuenta-lista-flujo");
    vi.useFakeTimers();
    const p = cuentaListaParaGrabar("sello", { alRevisar });
    await vi.advanceTimersByTimeAsync(20_100);
    expect(await p).toBe(false);
    vi.useRealTimers();
    h.soltar();
    await new Promise((r) => setTimeout(r, 20));
    expect(h.abrir).not.toHaveBeenCalled();
    expect(h.eventos).toEqual(["revisando", "listo"]);
    expect(h.contar).not.toHaveBeenCalled();
    // La descarga llegó: ya no tarda. El aviso pasa a «Ya cargó» y el toque nuevo abre el paso con la descarga hecha.
    expect(document.querySelector(`.${CLASE_TARDA}`)).toBeNull();
    expect(document.querySelector(`.${CLASE_NO_CARGO}`)).toBeNull();
    expect(document.querySelectorAll(`.${CLASE_LISTO}`)).toHaveLength(1);
  });

  it("si la descarga falla de verdad después del tope, el aviso de tardanza pasa al de volver a cargar", async () => {
    vi.doMock("./cuenta-lista", async () => {
      await h.bajada;
      throw new Error("sin red");
    });
    const { cuentaListaParaGrabar } = await import("./cuenta-lista-flujo");
    vi.useFakeTimers();
    const p = cuentaListaParaGrabar("sello", { alRevisar });
    await vi.advanceTimersByTimeAsync(20_100);
    expect(await p).toBe(false);
    expect(document.querySelectorAll(`.${CLASE_TARDA}`)).toHaveLength(1);
    vi.useRealTimers();
    h.soltar();
    await new Promise((r) => setTimeout(r, 20));
    expect(document.querySelector(`.${CLASE_TARDA}`)).toBeNull();
    expect(document.querySelectorAll(`.${CLASE_NO_CARGO}`)).toHaveLength(1);
    expect(document.querySelector(`.${CLASE_NO_CARGO} [data-accion="recargar"]`)).not.toBeNull();
    expect(h.abrir).not.toHaveBeenCalled();
  });

  it("un toque nuevo quita el aviso de tardanza también cuando la cuenta ya terminó el paso en esta carga", async () => {
    h.soltar();
    const { cuentaListaParaGrabar } = await import("./cuenta-lista-flujo");
    // Primer sello: el paso abre y la persona sigue, así que esta carga ya no lo vuelve a abrir.
    expect(await cuentaListaParaGrabar("sello", { alRevisar })).toBe(true);
    await new Promise((r) => setTimeout(r, 0));
    avisarQueTarda();
    expect(document.querySelectorAll(`.${CLASE_TARDA}`)).toHaveLength(1);
    expect(await cuentaListaParaGrabar("sello", { alRevisar })).toBe(true);
    expect(document.querySelector(`.${CLASE_TARDA}`)).toBeNull();
    expect(h.abrir).toHaveBeenCalledTimes(1);
  });

  it("un toque nuevo quita los avisos de tardanza y de listo, y no los de no cargó de otros módulos", async () => {
    const { cuentaListaParaGrabar } = await import("./cuenta-lista-flujo");
    avisarQueNoCargo();
    avisarQueTarda(1);
    avisarQueListo();
    expect(document.querySelectorAll(`.${CLASE_CUENTA}`)).toHaveLength(1);
    const p = cuentaListaParaGrabar("sello", { alRevisar });
    expect(document.querySelectorAll(`.${CLASE_CUENTA}`)).toHaveLength(0);
    expect(document.querySelectorAll(`.${CLASE_NO_CARGO}`)).toHaveLength(1);
    h.soltar();
    // Hasta que termina: si el módulo soltado llega con la prueba siguiente empezada, le queda a ella, que espera una descarga colgada.
    expect(await p).toBe(true);
  });

  it("el aviso de tardanza no quita un aviso de no cargó que ya estaba", async () => {
    const { cuentaListaParaGrabar } = await import("./cuenta-lista-flujo");
    avisarQueNoCargo();
    vi.useFakeTimers();
    const p = cuentaListaParaGrabar("sello", { alRevisar });
    await vi.advanceTimersByTimeAsync(20_100);
    expect(await p).toBe(false);
    expect(document.querySelectorAll(`.${CLASE_TARDA}`)).toHaveLength(1);
    expect(document.querySelectorAll(`.${CLASE_NO_CARGO}:not(.${CLASE_TARDA})`)).toHaveLength(1);
    expect(document.querySelector(`.${CLASE_TARDA} [data-accion="recargar"]`)).toBeNull();
  });

  it("si el aviso de tardanza ya no está (lo pisó otro aviso), una descarga que llega bien no pone nada", async () => {
    const { cuentaListaParaGrabar } = await import("./cuenta-lista-flujo");
    vi.useFakeTimers();
    const p = cuentaListaParaGrabar("sello", { alRevisar });
    await vi.advanceTimersByTimeAsync(20_100);
    expect(await p).toBe(false);
    // Otro módulo avisa que no cargó lo suyo y pisa el de tardanza.
    avisarQueNoCargo();
    expect(document.querySelectorAll(`.${CLASE_TARDA}`)).toHaveLength(0);
    vi.useRealTimers();
    h.soltar();
    await new Promise((r) => setTimeout(r, 20));
    expect(document.querySelectorAll(`.${CLASE_LISTO}`)).toHaveLength(0);
    expect(document.querySelectorAll(`.${CLASE_NO_CARGO}`)).toHaveLength(1);
  });

  it("si la persona cerró el aviso de tardanza, una descarga que llega bien no lo vuelve a poner", async () => {
    const { cuentaListaParaGrabar } = await import("./cuenta-lista-flujo");
    vi.useFakeTimers();
    const p = cuentaListaParaGrabar("sello", { alRevisar });
    await vi.advanceTimersByTimeAsync(20_100);
    expect(await p).toBe(false);
    document.querySelector(`.${CLASE_TARDA}`)?.remove();
    vi.useRealTimers();
    h.soltar();
    await new Promise((r) => setTimeout(r, 20));
    expect(document.body.querySelector(`.${CLASE_CUENTA}`)).toBeNull();
  });

  it("si la descarga falla de verdad y el aviso de tardanza ya no está, no se agrega otro de no cargó", async () => {
    vi.doMock("./cuenta-lista", async () => {
      await h.bajada;
      throw new Error("sin red");
    });
    const { cuentaListaParaGrabar } = await import("./cuenta-lista-flujo");
    vi.useFakeTimers();
    const p = cuentaListaParaGrabar("sello", { alRevisar });
    await vi.advanceTimersByTimeAsync(20_100);
    expect(await p).toBe(false);
    document.querySelector(`.${CLASE_TARDA}`)?.remove();
    vi.useRealTimers();
    h.soltar();
    await new Promise((r) => setTimeout(r, 20));
    expect(document.querySelectorAll(`.${CLASE_NO_CARGO}`)).toHaveLength(0);
  });

  it("empezar cualquier compuerta quita el aviso de listo que había quedado", async () => {
    const { cuentaListaParaGrabar } = await import("./cuenta-lista-flujo");
    vi.useFakeTimers();
    const p = cuentaListaParaGrabar("sello", { alRevisar });
    await vi.advanceTimersByTimeAsync(20_100);
    expect(await p).toBe(false);
    vi.useRealTimers();
    h.soltar();
    await new Promise((r) => setTimeout(r, 20));
    expect(document.querySelectorAll(`.${CLASE_LISTO}`)).toHaveLength(1);
    // Cualquier compuerta que empiece (aquí la del pago) suelta el aviso de listo.
    expect(await cuentaListaParaGrabar("pago", { alRevisar })).toBe(true);
    expect(document.querySelectorAll(`.${CLASE_LISTO}`)).toHaveLength(0);
  });

  it("abrir el paso por el error del sello quita los avisos de tardanza y de listo", async () => {
    h.soltar();
    const { abrirParaElError } = await import("./cuenta-lista-flujo");
    avisarQueListo();
    avisarQueNoCargo();
    avisarQueTarda(3);
    expect(await abrirParaElError("sello", null)).toBe(true);
    expect(h.abrir).toHaveBeenCalledTimes(1);
    expect(document.querySelectorAll(`.${CLASE_CUENTA}`)).toHaveLength(0);
  });

  it("cerrar sesión durante la espera: un rechazo tardío no avisa sobre una sesión que ya no existe", async () => {
    vi.doMock("./cuenta-lista", async () => {
      await h.bajada;
      throw new Error("sin red");
    });
    const { cuentaListaParaGrabar } = await import("./cuenta-lista-flujo");
    // El mismo módulo de avisos que usa el flujo (las pruebas reinician los módulos).
    const { soltarElCicloDeLaCuenta } = await import("./aviso-no-cargo");
    vi.useFakeTimers();
    const p = cuentaListaParaGrabar("sello", { alRevisar });
    await vi.advanceTimersByTimeAsync(20_100);
    expect(await p).toBe(false);
    expect(document.querySelectorAll(`.${CLASE_TARDA}`)).toHaveLength(1);
    // Se cierra la sesión: el aviso de tardanza se va con ella.
    soltarElCicloDeLaCuenta();
    expect(document.querySelectorAll(`.${CLASE_CUENTA}`)).toHaveLength(0);
    vi.useRealTimers();
    h.soltar();
    await new Promise((r) => setTimeout(r, 20));
    expect(document.querySelectorAll(`.${CLASE_CUENTA}`)).toHaveLength(0);
    expect(document.querySelectorAll(`.${CLASE_NO_CARGO}`)).toHaveLength(0);
  });

  it("cerrar sesión durante la espera: una descarga que llega bien tampoco avisa", async () => {
    const { cuentaListaParaGrabar } = await import("./cuenta-lista-flujo");
    const { soltarElCicloDeLaCuenta } = await import("./aviso-no-cargo");
    vi.useFakeTimers();
    const p = cuentaListaParaGrabar("sello", { alRevisar });
    await vi.advanceTimersByTimeAsync(20_100);
    expect(await p).toBe(false);
    soltarElCicloDeLaCuenta();
    vi.useRealTimers();
    h.soltar();
    await new Promise((r) => setTimeout(r, 20));
    expect(document.querySelectorAll(`.${CLASE_CUENTA}`)).toHaveLength(0);
  });

  it("un segundo toque mientras carga no abre dos pasos ni sella dos veces", async () => {
    const { cuentaListaParaGrabar } = await import("./cuenta-lista-flujo");
    const primero = cuentaListaParaGrabar("sello", { alRevisar });
    const segundo = cuentaListaParaGrabar("sello", { alRevisar });
    expect(await segundo).toBe(false);
    h.soltar();
    expect(await primero).toBe(true);
    expect(h.abrir).toHaveBeenCalledTimes(1);
    expect(h.eventos.filter((x) => x === "revisando")).toHaveLength(1);
    expect(h.eventos.filter((x) => x === "abrir")).toHaveLength(1);
  });

  it("después del tope, un toque nuevo vuelve a intentar", async () => {
    const { cuentaListaParaGrabar } = await import("./cuenta-lista-flujo");
    vi.useFakeTimers();
    const p = cuentaListaParaGrabar("sello", { alRevisar });
    await vi.advanceTimersByTimeAsync(20_100);
    expect(await p).toBe(false);
    vi.useRealTimers();
    expect(document.querySelectorAll(`.${CLASE_TARDA}`)).toHaveLength(1);
    // El toque nuevo reutiliza la descarga en curso (la misma que ya venía) y quita el aviso de tardanza.
    const otra = cuentaListaParaGrabar("sello", { alRevisar });
    expect(document.querySelector(`.${CLASE_TARDA}`)).toBeNull();
    h.soltar();
    expect(await otra).toBe(true);
    expect(h.abrir).toHaveBeenCalledTimes(1);
  });

  it("si la pantalla del paso no se puede bajar, el botón vuelve en el acto", async () => {
    vi.doMock("./cuenta-lista", async () => {
      await h.bajada;
      throw new Error("sin red");
    });
    h.soltar();
    const { cuentaListaParaGrabar } = await import("./cuenta-lista-flujo");
    expect(await cuentaListaParaGrabar("sello", { alRevisar })).toBe(false);
    expect(h.eventos).toEqual(["revisando", "listo"]);
    expect(document.querySelectorAll(`.${CLASE_NO_CARGO}`)).toHaveLength(1);
    // Cuando el import rechaza de verdad, sí se ofrece recargar, y no es el aviso de tardanza.
    expect(document.querySelector(`.${CLASE_NO_CARGO} [data-accion="recargar"]`)).not.toBeNull();
    expect(document.querySelector(`.${CLASE_TARDA}`)).toBeNull();
  });
});
