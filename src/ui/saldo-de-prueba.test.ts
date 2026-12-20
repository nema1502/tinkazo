import { afterEach, describe, expect, it, vi } from "vitest";
import type { Diagnostico } from "../stellar/chequeo-red";
import {
  COSTO_SUPUESTO_XLM,
  PAUSA_SIN_SABER_MS,
  PAUSA_TRAS_FALLO_MS,
  RESERVA_BASE_XLM,
  TOPE_DE_LA_RECARGA_MS,
  asegurarSaldo,
  crearRecargador,
  quedoCargada,
  saldoParaSellarYGrabar,
  sinSaldoParaGrabar,
} from "./saldo-de-prueba";

/** El saldo de Prueba antes del toque (#625): cuánto hace falta, cuándo se carga y qué queda del diagnóstico. */

const diag = (o: Partial<Diagnostico> = {}): Diagnostico => ({
  nivel: "rojo",
  caso: "sin-saldo",
  casos: [{ caso: "sin-saldo", nivel: "rojo" }],
  red: "testnet",
  rpc: null,
  pagador: "propio",
  costoXlm: 0.5,
  rojoXlm: 33,
  ms: 300,
  ledger: 1,
  protocolo: 30,
  inclusionP90: 100,
  saldoXlm: 0,
  restaurar: false,
  sinInternet: false,
  sinChequeo: false,
  motivo: "x",
  hora: 0,
  ...o,
});

const recarga = (o: { saldo?: number; recargar?: () => Promise<void>; llega?: boolean } = {}) => ({
  saldo: vi.fn(async () => o.saldo ?? 0),
  recargar: vi.fn(o.recargar ?? (async () => undefined)),
  esperarSaldo: vi.fn(async () => o.llega ?? true),
});

describe("saldoParaSellarYGrabar", () => {
  it("el sello, la grabación (que se cuenta como otro sello) y la reserva", () => {
    expect(saldoParaSellarYGrabar(0.5)).toBe(2 * 0.5 + RESERVA_BASE_XLM);
    expect(saldoParaSellarYGrabar(69)).toBe(139);
  });
  it("sin costo medido, el supuesto", () => {
    for (const c of [null, 0, -1, Number.NaN]) expect(saldoParaSellarYGrabar(c)).toBe(2 * COSTO_SUPUESTO_XLM + RESERVA_BASE_XLM);
  });
});

describe("asegurarSaldo", () => {
  it("con saldo que alcanza no carga nada", async () => {
    const r = recarga();
    expect(await asegurarSaldo(2, r, 2)).toBe("alcanza");
    expect(r.recargar).not.toHaveBeenCalled();
    expect(r.saldo).not.toHaveBeenCalled();
  });
  it("sin el saldo leído, lo pregunta", async () => {
    const r = recarga({ saldo: 10 });
    expect(await asegurarSaldo(2, r)).toBe("alcanza");
    expect(r.saldo).toHaveBeenCalledTimes(1);
  });
  it("con 0 XLM carga la cuenta y espera a ver el saldo", async () => {
    const r = recarga();
    expect(await asegurarSaldo(2, r, 0)).toBe("recargada");
    expect(r.recargar).toHaveBeenCalledTimes(1);
    expect(r.esperarSaldo).toHaveBeenCalledWith(2);
  });
  it("si el grifo falla, o el saldo no llega, no se pudo", async () => {
    expect(await asegurarSaldo(2, recarga({ recargar: async () => Promise.reject(new Error("friendbot-failed")) }), 0)).toBe("no-se-pudo");
    expect(await asegurarSaldo(2, recarga({ llega: false }), 0)).toBe("no-se-pudo");
  });
  it("si no se sabe el saldo, no toca nada", async () => {
    const r = recarga({ saldo: -1 });
    expect(await asegurarSaldo(2, r)).toBe("no-se-sabe");
    expect(r.recargar).not.toHaveBeenCalled();
  });
  it("una cuenta que todavía no existe (la está creando Pollar) no se carga, ni la que no se sabe si existe", async () => {
    for (const existe of [false, null]) {
      const r = { ...recarga(), existe: vi.fn(async () => existe) };
      expect(await asegurarSaldo(2, r, 0), String(existe)).toBe("no-se-sabe");
      expect(r.recargar).not.toHaveBeenCalled();
    }
    const r = { ...recarga(), existe: vi.fn(async () => true) };
    expect(await asegurarSaldo(2, r, 0)).toBe("recargada");
  });
});

describe("crearRecargador", () => {
  afterEach(() => void vi.useRealTimers());
  const CUENTA = "G-PRUEBA";

  it("una sola recarga en vuelo por cuenta", async () => {
    let soltar: () => void = () => undefined;
    const r = recarga({
      recargar: () =>
        new Promise<void>((ok) => {
          soltar = () => ok();
        }),
    });
    const rec = crearRecargador({ ahora: () => 0 });
    const una = rec.pedir(CUENTA, 2, r, 0);
    expect(una).not.toBeNull();
    expect(rec.pedir(CUENTA, 2, r, 0)).toBeNull();
    expect(rec.enVuelo(CUENTA)).toBe(una);
    await vi.waitFor(() => expect(r.recargar).toHaveBeenCalledTimes(1));
    soltar();
    expect(await una).toBe("recargada");
    expect(rec.enVuelo(CUENTA)).toBeNull();
    expect(rec.ultimo(CUENTA)).toBe("recargada");
  });

  it("después de un fallo espera la pausa antes de volver a pedirle al grifo", async () => {
    let ahora = 0;
    const r = recarga({ recargar: async () => Promise.reject(new Error("friendbot-failed")) });
    const rec = crearRecargador({ ahora: () => ahora });
    expect(await rec.pedir(CUENTA, 2, r, 0)).toBe("no-se-pudo");
    expect(rec.ultimo(CUENTA)).toBe("no-se-pudo");
    ahora = PAUSA_TRAS_FALLO_MS - 1;
    expect(rec.pedir(CUENTA, 2, r, 0)).toBeNull();
    ahora = PAUSA_TRAS_FALLO_MS;
    expect(await rec.pedir(CUENTA, 2, r, 0)).toBe("no-se-pudo");
    expect(r.recargar).toHaveBeenCalledTimes(2);
  });

  it("después de una que anduvo, o de ver que alcanzaba, la próxima mirada vuelve a leer el saldo enseguida (el sexto premio)", async () => {
    const ahora = 0;
    const rec = crearRecargador({ ahora: () => ahora });
    expect(await rec.pedir(CUENTA, 2, recarga(), 0)).toBe("recargada");
    // El sello gastó: la mirada siguiente lee el saldo y vuelve a cargar, sin esperar diez minutos.
    const gastada = recarga({ saldo: 0.5 });
    expect(await rec.pedir(CUENTA, 2, gastada)).toBe("recargada");
    expect(gastada.saldo).toHaveBeenCalledTimes(1);
    expect(gastada.recargar).toHaveBeenCalledTimes(1);
    // Con saldo de sobra, la mirada solo lee: el grifo no se toca.
    const sobra = recarga({ saldo: 50 });
    expect(await rec.pedir(CUENTA, 2, sobra)).toBe("alcanza");
    expect(await rec.pedir(CUENTA, 2, sobra)).toBe("alcanza");
    expect(sobra.saldo).toHaveBeenCalledTimes(2);
    expect(sobra.recargar).not.toHaveBeenCalled();
  });

  it("no saber (la cuenta de Google todavía no está en la red, o la red no contestó) espera unos segundos, no dos minutos", async () => {
    let ahora = 0;
    const rec = crearRecargador({ ahora: () => ahora });
    const r = { ...recarga(), existe: vi.fn(async () => false as boolean | null) };
    expect(await rec.pedir(CUENTA, 2, r)).toBe("no-se-sabe");
    expect(rec.saldo(CUENTA)).toBe(0);
    ahora = PAUSA_SIN_SABER_MS - 1;
    expect(rec.pedir(CUENTA, 2, r)).toBeNull();
    ahora = PAUSA_SIN_SABER_MS;
    r.existe.mockResolvedValue(true);
    expect(await rec.pedir(CUENTA, 2, r)).toBe("recargada");
    expect(PAUSA_SIN_SABER_MS).toBeLessThanOrEqual(15_000);
  });

  it("el saldo leído queda anotado; si no se sabe, null", async () => {
    const rec = crearRecargador({ ahora: () => 0 });
    await rec.pedir("A", 2, recarga({ saldo: 1.5, recargar: async () => Promise.reject(new Error("x")) }));
    expect(rec.saldo("A")).toBe(1.5);
    await rec.pedir("B", 2, recarga({ saldo: -1 }));
    expect(rec.saldo("B")).toBeNull();
    expect(rec.ultimo("B")).toBe("no-se-sabe");
  });

  it("olvidar (después de cada sello) borra la pausa y lo leído: el saldo se vuelve a mirar", async () => {
    const rec = crearRecargador({ ahora: () => 0 });
    const r = recarga({ recargar: async () => Promise.reject(new Error("friendbot-failed")) });
    expect(await rec.pedir(CUENTA, 2, r, 0)).toBe("no-se-pudo");
    expect(rec.pedir(CUENTA, 2, r, 0)).toBeNull();
    rec.olvidar(CUENTA);
    expect(rec.ultimo(CUENTA)).toBeNull();
    expect(rec.saldo(CUENTA)).toBeNull();
    expect(rec.pedir(CUENTA, 2, r, 0)).not.toBeNull();
  });

  it("la carga que pide la persona no espera la pausa, y un segundo toque se engancha a la que está en camino", async () => {
    const rec = crearRecargador({ ahora: () => 0 });
    const falla = recarga({ recargar: async () => Promise.reject(new Error("friendbot-failed")) });
    expect(await rec.pedir(CUENTA, 2, falla, 0)).toBe("no-se-pudo");
    let soltar: () => void = () => undefined;
    const r = recarga({
      recargar: () =>
        new Promise<void>((ok) => {
          soltar = () => ok();
        }),
    });
    const una = rec.cargar(CUENTA, 2, r, 0);
    const otra = rec.cargar(CUENTA, 2, r, 0);
    expect(otra).toBe(una);
    await vi.waitFor(() => expect(r.recargar).toHaveBeenCalledTimes(1));
    soltar();
    expect(await otra).toBe("recargada");
    expect(r.recargar).toHaveBeenCalledTimes(1);
  });

  it("con saldo que no se sabe, la carga que pide la persona igual intenta y carga", async () => {
    const r = recarga({ saldo: -1 });
    expect(await asegurarSaldo(2, r)).toBe("no-se-sabe");
    expect(r.recargar).not.toHaveBeenCalled();
    const r2 = recarga({ saldo: -1 });
    const rec = crearRecargador({ ahora: () => 0 });
    expect(await rec.cargar(CUENTA, 2, r2)).toBe("recargada");
    expect(r2.recargar).toHaveBeenCalledTimes(1);
  });

  it("si la carga en vuelo no era forzada y no supo, la misma cadena sigue con la forzada y todos reciben su resultado", async () => {
    let soltar: (v: number) => void = () => undefined;
    const lenta = recarga({ saldo: -1 });
    lenta.saldo.mockImplementation(
      () =>
        new Promise<number>((ok) => {
          soltar = ok;
        }),
    );
    const rec = crearRecargador({ ahora: () => 0 });
    const sola = rec.pedir(CUENTA, 2, lenta, undefined);
    expect(sola).not.toBeNull();
    const forzada = recarga({ saldo: -1 });
    const toque = rec.cargar(CUENTA, 2, forzada);
    // Todavía corre la de la revisión: no se arranca otra encima.
    expect(forzada.recargar).not.toHaveBeenCalled();
    soltar(-1);
    expect(await sola).toBe("recargada");
    expect(await toque).toBe("recargada");
    expect(forzada.recargar).toHaveBeenCalledTimes(1);
    expect(lenta.recargar).not.toHaveBeenCalled();
  });

  it("dos pedidos forzados mientras corre una sin forzar reciben el resultado de la forzada y el grifo se llama una sola vez", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    let soltar: (v: number) => void = () => undefined;
    const lenta = recarga({ saldo: -1 });
    lenta.saldo.mockImplementation(
      () =>
        new Promise<number>((ok) => {
          soltar = ok;
        }),
    );
    const rec = crearRecargador({ ahora: () => 0 });
    const sola = rec.pedir(CUENTA, 2, lenta, undefined);
    expect(sola).not.toBeNull();
    const forzada = recarga({ saldo: -1 });
    const uno = rec.cargar(CUENTA, 2, forzada);
    const dos = rec.cargar(CUENTA, 2, forzada);
    expect(dos).toBe(uno);
    expect(forzada.recargar).not.toHaveBeenCalled();
    soltar(-1);
    await vi.advanceTimersByTimeAsync(0);
    expect(await uno).toBe("recargada");
    expect(await dos).toBe("recargada");
    expect(await sola).toBe("recargada");
    expect(forzada.recargar).toHaveBeenCalledTimes(1);
    expect(lenta.recargar).not.toHaveBeenCalled();
  });

  it("un pedido sin forzar que llega mientras corre una forzada se engancha y no arranca nada", async () => {
    let soltar: () => void = () => undefined;
    const forzada = recarga({
      recargar: () =>
        new Promise<void>((ok) => {
          soltar = () => ok();
        }),
    });
    const rec = crearRecargador({ ahora: () => 0 });
    const una = rec.cargar(CUENTA, 2, forzada, 0);
    await vi.waitFor(() => expect(forzada.recargar).toHaveBeenCalledTimes(1));
    expect(rec.pedir(CUENTA, 2, recarga(), 0)).toBeNull();
    expect(rec.enVuelo(CUENTA)).toBe(una);
    soltar();
    expect(await una).toBe("recargada");
    expect(forzada.recargar).toHaveBeenCalledTimes(1);
  });

  it("recargar siempre llama al grifo aunque el saldo leído alcance", async () => {
    const r = recarga({ saldo: 5 });
    const rec = crearRecargador({ ahora: () => 0 });
    expect(await rec.recargar(CUENTA, 3, r)).toBe("recargada");
    expect(r.saldo).not.toHaveBeenCalled();
    expect(r.recargar).toHaveBeenCalledTimes(1);
  });

  it("recargar se engancha a una carga sin forzar en curso y no arranca otra en paralelo", async () => {
    let soltar: (v: number) => void = () => undefined;
    const normal = recarga({ saldo: -1 });
    normal.saldo.mockImplementation(
      () =>
        new Promise<number>((ok) => {
          soltar = ok;
        }),
    );
    const delRescate = recarga();
    const rec = crearRecargador({ ahora: () => 0 });
    const sola = rec.pedir(CUENTA, 2, normal);
    const rescate = rec.recargar(CUENTA, 3, delRescate);
    expect(normal.recargar).not.toHaveBeenCalled();
    expect(delRescate.recargar).not.toHaveBeenCalled();
    soltar(-1);
    // La normal no supo: la misma cadena sigue con la recarga del rescate.
    expect(await rescate).toBe("recargada");
    expect(await sola).toBe("recargada");
    expect(normal.recargar).not.toHaveBeenCalled();
    expect(delRescate.recargar).toHaveBeenCalledTimes(1);
  });

  it("recargar enganchado a una carga que contesta alcanza igual llama al grifo", async () => {
    let soltar: (v: number) => void = () => undefined;
    const normal = recarga({ saldo: 5 });
    normal.saldo.mockImplementation(
      () =>
        new Promise<number>((ok) => {
          soltar = ok;
        }),
    );
    const delRescate = recarga();
    const rec = crearRecargador({ ahora: () => 0 });
    const sola = rec.pedir(CUENTA, 2, normal);
    const rescate = rec.recargar(CUENTA, 3, delRescate);
    soltar(5);
    expect(await rescate).toBe("recargada");
    expect(await sola).toBe("recargada");
    expect(delRescate.recargar).toHaveBeenCalledTimes(1);
  });

  it("recargar espera la carga en curso y si esa cargó no vuelve a pedirle al grifo", async () => {
    let soltar: () => void = () => undefined;
    const normal = recarga({
      recargar: () =>
        new Promise<void>((ok) => {
          soltar = () => ok();
        }),
    });
    const delRescate = recarga();
    const rec = crearRecargador({ ahora: () => 0 });
    const sola = rec.pedir(CUENTA, 2, normal, 0);
    const rescate = rec.recargar(CUENTA, 3, delRescate);
    await vi.waitFor(() => expect(normal.recargar).toHaveBeenCalledTimes(1));
    expect(delRescate.recargar).not.toHaveBeenCalled();
    soltar();
    expect(await rescate).toBe("recargada");
    expect(await sola).toBe("recargada");
    expect(normal.recargar).toHaveBeenCalledTimes(1);
    expect(delRescate.recargar).not.toHaveBeenCalled();
  });

  it("no da por cargada una cuenta cuyo saldo no llegó", async () => {
    const rec = crearRecargador({ ahora: () => 0 });
    const r = recarga({ llega: false });
    const resultado = await rec.cargar(CUENTA, 2, r, 0);
    expect(resultado).toBe("no-se-pudo");
    expect(quedoCargada(resultado)).toBe(false);
    expect(quedoCargada("recargada")).toBe(true);
    expect(quedoCargada("alcanza")).toBe(true);
    expect(quedoCargada("no-se-sabe")).toBe(false);
  });

  it("un grifo que no contesta no la deja colgada: al tope, no se pudo, y cuando termina de fondo se puede volver a pedir después de la pausa", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    let ahora = 0;
    let soltar: () => void = () => undefined;
    const r = recarga({
      recargar: () =>
        new Promise<void>((ok) => {
          soltar = () => ok();
        }),
    });
    const rec = crearRecargador({ ahora: () => ahora });
    const una = rec.pedir(CUENTA, 2, r, 0);
    let fin: string | null = null;
    void una?.then((x) => (fin = x));
    await vi.advanceTimersByTimeAsync(TOPE_DE_LA_RECARGA_MS - 1);
    expect(fin).toBeNull();
    await vi.advanceTimersByTimeAsync(1);
    expect(fin).toBe("no-se-pudo");
    expect(rec.enVuelo(CUENTA)).toBeNull();
    expect(rec.pedir(CUENTA, 2, r, 0)).toBeNull();
    soltar();
    await vi.advanceTimersByTimeAsync(0);
    ahora = PAUSA_TRAS_FALLO_MS;
    expect(rec.pedir(CUENTA, 2, r, 0)).not.toBeNull();
  });

  it("pasado el tope, la carga que sigue de fondo no deja empezar otra y la siguiente la espera hasta que termina", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    let ahora = 0;
    let soltar: () => void = () => undefined;
    const r = recarga({
      recargar: () =>
        new Promise<void>((ok) => {
          soltar = () => ok();
        }),
    });
    const rec = crearRecargador({ ahora: () => ahora });
    const una = rec.pedir(CUENTA, 2, r, 0);
    let fin: string | null = null;
    void una?.then((x) => (fin = x));
    await vi.advanceTimersByTimeAsync(TOPE_DE_LA_RECARGA_MS + 1);
    expect(fin).toBe("no-se-pudo");
    // La carga sigue de fondo (el grifo todavía no contestó): no se arranca otra, ni sola ni con un toque.
    ahora = PAUSA_TRAS_FALLO_MS;
    expect(rec.pedir(CUENTA, 2, r, 0)).toBeNull();
    expect(rec.sigueCargando(CUENTA)).toBe(true);
    const siguiente = rec.cargar(CUENTA, 2, recarga(), 0);
    expect(r.recargar).toHaveBeenCalledTimes(1);
    soltar();
    await vi.advanceTimersByTimeAsync(0);
    expect(await siguiente).toBe("recargada");
    expect(rec.ultimo(CUENTA)).toBe("recargada");
    expect(rec.saldo(CUENTA)).toBeGreaterThanOrEqual(2);
  });

  it("si la carga de fondo termina bien después del tope, se corrige el registro y no queda la pausa", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    let ahora = 0;
    let soltar: () => void = () => undefined;
    const r = recarga({
      recargar: () =>
        new Promise<void>((ok) => {
          soltar = () => ok();
        }),
    });
    const rec = crearRecargador({ ahora: () => ahora });
    const una = rec.pedir(CUENTA, 2, r, 0);
    await vi.advanceTimersByTimeAsync(TOPE_DE_LA_RECARGA_MS + 1);
    expect(await una).toBe("no-se-pudo");
    expect(rec.ultimo(CUENTA)).toBe("no-se-pudo");
    soltar();
    await vi.advanceTimersByTimeAsync(0);
    expect(rec.ultimo(CUENTA)).toBe("recargada");
    expect(rec.saldo(CUENTA)).toBeGreaterThanOrEqual(2);
    expect(rec.sigueCargando(CUENTA)).toBe(false);
    ahora = 1;
    expect(rec.pedir(CUENTA, 2, recarga(), 0)).not.toBeNull();
  });

  it("las cuentas no se pisan", async () => {
    const rec = crearRecargador({ ahora: () => 0 });
    const r = recarga({ recargar: () => new Promise<void>(() => undefined) });
    expect(rec.pedir("A", 2, r, 0)).not.toBeNull();
    expect(rec.pedir("B", 2, r, 0)).not.toBeNull();
  });
});

describe("sinSaldoParaGrabar", () => {
  it("una cuenta de Google sin saldo para la grabación queda en amarillo, sin frenar", () => {
    const d = sinSaldoParaGrabar(diag({ nivel: "verde", caso: null, casos: [], pagador: "patrocinado", saldoXlm: null }), 0);
    expect(d).toMatchObject({ nivel: "amarillo", caso: "sin-saldo", saldoXlm: 0 });
  });
  it("lo que ya frenaba sigue mandando", () => {
    const d = sinSaldoParaGrabar(diag({ nivel: "rojo", caso: "protocolo", casos: [{ caso: "protocolo", nivel: "rojo" }], pagador: "patrocinado" }), 0);
    expect(d).toMatchObject({ nivel: "rojo", caso: "protocolo" });
  });
  it("con la red lenta o el sello caro en amarillo, el aviso del saldo para guardar no se pierde: manda, y el otro queda en los casos", () => {
    for (const otro of ["costo-alto", "rpc-caido", "saturada"] as const) {
      const d = sinSaldoParaGrabar(diag({ nivel: "amarillo", caso: otro, casos: [{ caso: otro, nivel: "amarillo" }], pagador: "patrocinado", saldoXlm: null }), 0);
      expect(d, otro).toMatchObject({ nivel: "amarillo", caso: "sin-saldo" });
      expect(d.casos.map((c) => c.caso), otro).toEqual([otro, "sin-saldo"]);
    }
  });
  it("sin el saldo leído (la red no contestó) igual avisa", () => {
    const d = sinSaldoParaGrabar(diag({ nivel: "verde", caso: null, casos: [], pagador: "patrocinado", saldoXlm: null }), null);
    expect(d).toMatchObject({ nivel: "amarillo", caso: "sin-saldo", saldoXlm: null });
  });
});
