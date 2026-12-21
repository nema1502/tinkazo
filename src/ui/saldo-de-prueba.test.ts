import { afterEach, describe, expect, it, vi } from "vitest";
import type { Diagnostico } from "../stellar/chequeo-red";
import { VIDA_DEL_PAGO_S } from "../stellar/recarga-de-prueba";
import {
  CARGA_EN_CAMINO_MS,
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
  it("si el grifo falla, no se pudo. Si cargó y el saldo todavía no se ve, lo dice: no es un fallo", async () => {
    expect(await asegurarSaldo(2, recarga({ recargar: async () => Promise.reject(new Error("friendbot-failed")) }), 0)).toBe("no-se-pudo");
    expect(await asegurarSaldo(2, recarga({ llega: false }), 0)).toBe("cargada-sin-ver");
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

  /** Una carga que termina cuando la prueba quiere: `soltar` la termina bien, y `fallar`, mal. */
  const aMano = (o: { saldo?: number; llega?: boolean } = {}) => {
    let soltar: () => void = () => undefined;
    let fallar: () => void = () => undefined;
    const r = recarga({
      ...o,
      recargar: () =>
        new Promise<void>((ok, mal) => {
          soltar = () => ok();
          fallar = () => mal(new Error("friendbot-failed"));
        }),
    });
    return { r, soltar: () => soltar(), fallar: () => fallar() };
  };
  /** Una lectura del saldo que contesta cuando la prueba quiere. */
  const leeAMano = () => {
    let contestar: (v: number) => void = () => undefined;
    const r = recarga();
    r.saldo.mockImplementation(() => new Promise<number>((ok) => (contestar = ok)));
    return { r, contestar: (v: number) => contestar(v) };
  };

  it("la carga que pide la persona no espera la pausa, y un segundo toque espera la misma", async () => {
    const rec = crearRecargador({ ahora: () => 0 });
    const falla = recarga({ recargar: async () => Promise.reject(new Error("friendbot-failed")) });
    expect(await rec.pedir(CUENTA, 2, falla, 0)).toBe("no-se-pudo");
    const { r, soltar } = aMano();
    const una = rec.cargar(CUENTA, 2, r);
    const otra = rec.cargar(CUENTA, 2, r);
    await vi.waitFor(() => expect(r.recargar).toHaveBeenCalledTimes(1));
    soltar();
    expect(await una).toBe("recargada");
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

  it("un toque mientras corre la carga sola, que le pidió al grifo y falló: el grifo se llama una sola vez", async () => {
    const rec = crearRecargador({ ahora: () => 0 });
    const { r, fallar } = aMano();
    const sola = rec.pedir(CUENTA, 2, r, 0);
    await vi.waitFor(() => expect(r.recargar).toHaveBeenCalledTimes(1));
    const delToque = recarga();
    const toque = rec.cargar(CUENTA, 2, delToque);
    fallar();
    expect(await sola).toBe("no-se-pudo");
    expect(await toque).toBe("no-se-pudo");
    expect(delToque.recargar).not.toHaveBeenCalled();
    // La persona lo sabe y puede volver a tocar: ahí sí se intenta.
    expect(await rec.cargar(CUENTA, 2, delToque)).toBe("recargada");
    expect(delToque.recargar).toHaveBeenCalledTimes(1);
  });

  it("un toque mientras corre la carga sola, que cargó y todavía no se ve: tampoco se carga otra vez", async () => {
    const rec = crearRecargador({ ahora: () => 0 });
    const { r, soltar } = aMano({ llega: false });
    const sola = rec.pedir(CUENTA, 2, r, 0);
    await vi.waitFor(() => expect(r.recargar).toHaveBeenCalledTimes(1));
    const delToque = recarga();
    const toque = rec.cargar(CUENTA, 2, delToque);
    soltar();
    expect(await sola).toBe("cargada-sin-ver");
    expect(await toque).toBe("cargada-sin-ver");
    expect(r.recargar).toHaveBeenCalledTimes(1);
    expect(delToque.recargar).not.toHaveBeenCalled();
  });

  it("dos toques mientras corre la carga sola, que no supo el saldo y no le pidió nada al grifo: después corre una sola", async () => {
    const rec = crearRecargador({ ahora: () => 0 });
    const { r: lenta, contestar } = leeAMano();
    const sola = rec.pedir(CUENTA, 2, lenta);
    const delToque = recarga({ saldo: -1 });
    const uno = rec.cargar(CUENTA, 2, delToque);
    const dos = rec.cargar(CUENTA, 2, delToque);
    expect(delToque.recargar).not.toHaveBeenCalled();
    contestar(-1);
    expect(await sola).toBe("no-se-sabe");
    expect(await uno).toBe("recargada");
    expect(await dos).toBe("recargada");
    expect(lenta.recargar).not.toHaveBeenCalled();
    expect(delToque.recargar).toHaveBeenCalledTimes(1);
  });

  it("si la que corría vio que alcanzaba para menos, el toque que necesita más carga la suya", async () => {
    const rec = crearRecargador({ ahora: () => 0 });
    const { r: chica, contestar } = leeAMano();
    const una = rec.cargar(CUENTA, 1, chica);
    const grande = recarga({ saldo: 1.5 });
    const otra = rec.cargar(CUENTA, 3, grande);
    contestar(1.5);
    expect(await una).toBe("alcanza");
    expect(await otra).toBe("recargada");
    expect(chica.recargar).not.toHaveBeenCalled();
    expect(grande.recargar).toHaveBeenCalledTimes(1);
  });

  it("la carga sola que llega mientras corre la que pidió la persona no arranca nada", async () => {
    const rec = crearRecargador({ ahora: () => 0 });
    const { r, soltar } = aMano();
    const una = rec.cargar(CUENTA, 2, r);
    await vi.waitFor(() => expect(r.recargar).toHaveBeenCalledTimes(1));
    expect(rec.pedir(CUENTA, 2, recarga(), 0)).toBeNull();
    soltar();
    expect(await una).toBe("recargada");
    expect(r.recargar).toHaveBeenCalledTimes(1);
  });

  it("solo da por cargada una cuenta cuyo saldo ya se ve", async () => {
    const rec = crearRecargador({ ahora: () => 0 });
    const resultado = await rec.cargar(CUENTA, 2, recarga({ llega: false }));
    expect(resultado).toBe("cargada-sin-ver");
    expect(quedoCargada(resultado)).toBe(false);
    expect(quedoCargada("recargada")).toBe(true);
    expect(quedoCargada("alcanza")).toBe(true);
    for (const r of ["no-se-sabe", "no-se-pudo", "sigue-cargando"] as const) expect(quedoCargada(r)).toBe(false);
  });

  it("una carga que no se ve no se repite sola: se vuelve a mirar a los pocos segundos, y ni olvidarla después de un sello la repite", async () => {
    let ahora = 0;
    const rec = crearRecargador({ ahora: () => ahora });
    const r = recarga({ llega: false });
    expect(await rec.pedir(CUENTA, 2, r, 0)).toBe("cargada-sin-ver");
    expect(rec.pedir(CUENTA, 2, r, 0)).toBeNull();
    ahora = PAUSA_SIN_SABER_MS;
    expect(await rec.pedir(CUENTA, 2, r, 0)).toBe("cargada-sin-ver");
    rec.olvidar(CUENTA);
    expect(await rec.pedir(CUENTA, 2, r, 0)).toBe("cargada-sin-ver");
    expect(r.recargar).toHaveBeenCalledTimes(1);
    // Llegó: se ve, y la próxima vez que falte saldo se carga como siempre.
    r.esperarSaldo.mockResolvedValue(true);
    ahora = 2 * PAUSA_SIN_SABER_MS;
    expect(await rec.pedir(CUENTA, 2, r, 0)).toBe("recargada");
    expect(r.recargar).toHaveBeenCalledTimes(1);
    expect(await rec.pedir(CUENTA, 2, r, 0)).toBe("recargada");
    expect(r.recargar).toHaveBeenCalledTimes(2);
  });

  it("si la carga nunca llega, la página la repite sola recién cuando el pago ya no puede entrar", async () => {
    let ahora = 0;
    const rec = crearRecargador({ ahora: () => ahora });
    const r = recarga({ llega: false });
    await rec.pedir(CUENTA, 2, r, 0);
    ahora = CARGA_EN_CAMINO_MS - 1;
    await rec.pedir(CUENTA, 2, r, 0);
    expect(r.recargar).toHaveBeenCalledTimes(1);
    ahora = CARGA_EN_CAMINO_MS + PAUSA_SIN_SABER_MS;
    await rec.pedir(CUENTA, 2, r, 0);
    expect(r.recargar).toHaveBeenCalledTimes(2);
    expect(CARGA_EN_CAMINO_MS).toBeGreaterThanOrEqual(VIDA_DEL_PAGO_S * 1000);
  });

  it("si la persona la vuelve a pedir mientras el pago puede llegar, se mira y no se carga otra encima. Después sí", async () => {
    let ahora = 0;
    const rec = crearRecargador({ ahora: () => ahora });
    const r = recarga({ llega: false });
    expect(await rec.cargar(CUENTA, 2, r)).toBe("cargada-sin-ver");
    expect(await rec.cargar(CUENTA, 2, r)).toBe("cargada-sin-ver");
    expect(r.esperarSaldo).toHaveBeenCalledTimes(2);
    expect(r.recargar).toHaveBeenCalledTimes(1);
    r.esperarSaldo.mockResolvedValueOnce(true);
    expect(await rec.cargar(CUENTA, 2, r)).toBe("recargada");
    expect(r.recargar).toHaveBeenCalledTimes(1);
    // Un pago que nunca llegó ya no puede entrar: la que pide la persona carga otra vez, una sola.
    rec.olvidar(CUENTA);
    expect(await rec.cargar(CUENTA, 2, recarga({ saldo: 0, llega: false }))).toBe("cargada-sin-ver");
    ahora = CARGA_EN_CAMINO_MS;
    const otra = recarga({ saldo: 0 });
    expect(await rec.cargar(CUENTA, 2, otra)).toBe("recargada");
    expect(otra.recargar).toHaveBeenCalledTimes(1);
  });

  it("un grifo que no contesta no deja colgada la espera: al tope dice que sigue cargando, y mientras tanto no arranca otra", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    let ahora = 0;
    const rec = crearRecargador({ ahora: () => ahora });
    const { r, fallar } = aMano();
    let fin: string | null = null;
    void rec.pedir(CUENTA, 2, r, 0)?.then((x) => (fin = x));
    await vi.advanceTimersByTimeAsync(TOPE_DE_LA_RECARGA_MS - 1);
    expect(fin).toBeNull();
    await vi.advanceTimersByTimeAsync(1);
    expect(fin).toBe("sigue-cargando");
    expect(rec.ultimo(CUENTA)).toBe("sigue-cargando");
    expect(rec.enVuelo(CUENTA)).toBeNull();
    ahora = PAUSA_TRAS_FALLO_MS;
    expect(rec.pedir(CUENTA, 2, r, 0)).toBeNull();
    // Un toque ahora contesta enseguida, sin armar otra espera entera.
    const delToque = recarga();
    expect(await rec.cargar(CUENTA, 2, delToque)).toBe("sigue-cargando");
    expect(delToque.recargar).not.toHaveBeenCalled();
    // Terminó mal: queda anotado, con su pausa contada desde ahora.
    fallar();
    await vi.advanceTimersByTimeAsync(0);
    expect(rec.ultimo(CUENTA)).toBe("no-se-pudo");
    expect(rec.pedir(CUENTA, 2, r, 0)).toBeNull();
    ahora = 2 * PAUSA_TRAS_FALLO_MS;
    expect(rec.pedir(CUENTA, 2, r, 0)).not.toBeNull();
  });

  it("la que termina bien después del tope se dice con `final`, con el registro ya al día", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const rec = crearRecargador({ ahora: () => 0 });
    expect(rec.final(CUENTA)).toBeNull();
    const { r, soltar } = aMano();
    const una = rec.pedir(CUENTA, 2, r, 0);
    await vi.advanceTimersByTimeAsync(TOPE_DE_LA_RECARGA_MS);
    expect(await una).toBe("sigue-cargando");
    let alTerminar: [string, string | null, number | null] | null = null;
    void rec.final(CUENTA)?.then((x) => (alTerminar = [x, rec.ultimo(CUENTA), rec.saldo(CUENTA)]));
    soltar();
    await vi.advanceTimersByTimeAsync(0);
    expect(alTerminar).toEqual(["recargada", "recargada", 2]);
    expect(rec.final(CUENTA)).toBeNull();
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
