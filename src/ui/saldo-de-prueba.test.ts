import { afterEach, describe, expect, it, vi } from "vitest";
import type { Diagnostico } from "../stellar/chequeo-red";
import { MONTO_DE_RECARGA_XLM, VIDA_DEL_PAGO_S } from "../stellar/recarga-de-prueba";
import {
  type AlmacenDeCargas,
  CARGA_EN_CAMINO_MS,
  COSTO_SUPUESTO_XLM,
  MONTO_DE_LA_CARGA_XLM,
  PAUSA_SIN_SABER_MS,
  PAUSA_TRAS_FALLO_MS,
  RESERVA_BASE_XLM,
  SALDO_DEL_RESCATE_XLM,
  SALIENDO_MS,
  TOPE_DE_LA_RECARGA_MS,
  asegurarSaldo,
  cargarEnElRescate,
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

const recarga = (o: { saldo?: number; recargar?: () => Promise<void | "sin-respuesta">; llega?: boolean } = {}) => ({
  saldo: vi.fn(async () => o.saldo ?? 0),
  recargar: vi.fn(o.recargar ?? (async () => undefined)),
  esperarSaldo: vi.fn(async () => o.llega ?? true),
});

/** La memoria de la pestaña, de mentira. */
function pestana(): AlmacenDeCargas {
  const datos = new Map<string, string>();
  return { getItem: (k) => datos.get(k) ?? null, setItem: (k, v) => void datos.set(k, v), removeItem: (k) => void datos.delete(k) };
}

describe("saldoParaSellarYGrabar", () => {
  it("el sello, la grabación (que se cuenta como otro sello) y la reserva", () => {
    expect(saldoParaSellarYGrabar(0.5)).toBe(2 * 0.5 + RESERVA_BASE_XLM);
    expect(saldoParaSellarYGrabar(69)).toBe(139);
  });
  it("con la reserva que leyó la revisión, esa y no la de una cuenta común", () => {
    expect(saldoParaSellarYGrabar(0.5, 2.5)).toBe(3.5);
  });
  it("sin costo medido, el supuesto", () => {
    for (const c of [null, 0, -1, Number.NaN]) expect(saldoParaSellarYGrabar(c)).toBe(2 * COSTO_SUPUESTO_XLM + RESERVA_BASE_XLM);
  });
});

describe("asegurarSaldo", () => {
  it("lee el saldo en el momento y, si alcanza, no carga nada", async () => {
    const r = recarga({ saldo: 10 });
    expect(await asegurarSaldo(2, r)).toBe("alcanza");
    expect(r.saldo).toHaveBeenCalledTimes(1);
    expect(r.recargar).not.toHaveBeenCalled();
  });
  it("con 0 XLM carga la cuenta y espera a ver el saldo", async () => {
    const r = recarga();
    expect(await asegurarSaldo(2, r)).toBe("recargada");
    expect(r.recargar).toHaveBeenCalledTimes(1);
    expect(r.esperarSaldo).toHaveBeenCalledWith(2);
  });
  it("si el grifo falla, no se pudo. Si salió y el saldo todavía no se ve, queda en camino: no se da por hecha", async () => {
    expect(await asegurarSaldo(2, recarga({ recargar: async () => Promise.reject(new Error("friendbot-failed")) }))).toBe("no-se-pudo");
    expect(await asegurarSaldo(2, recarga({ llega: false }))).toBe("en-camino");
  });
  it("un grifo que no contestó: si el saldo aparece mientras se espera, llegó. Si no, no se pudo: no hay ningún pago en camino", async () => {
    const muda = async () => "sin-respuesta" as const;
    expect(await asegurarSaldo(2, recarga({ recargar: muda }))).toBe("recargada");
    expect(await asegurarSaldo(2, recarga({ recargar: muda, llega: false }))).toBe("no-se-pudo");
  });
  it("si no se sabe el saldo, no toca nada", async () => {
    const r = recarga({ saldo: -1 });
    expect(await asegurarSaldo(2, r)).toBe("no-se-sabe");
    expect(r.recargar).not.toHaveBeenCalled();
  });
  it("una cuenta que todavía no existe (la está creando Pollar) no se carga, ni la que no se sabe si existe", async () => {
    for (const existe of [false, null]) {
      const r = { ...recarga(), existe: vi.fn(async () => existe) };
      expect(await asegurarSaldo(2, r), String(existe)).toBe("no-se-sabe");
      expect(r.recargar).not.toHaveBeenCalled();
    }
    const r = { ...recarga(), existe: vi.fn(async () => true) };
    expect(await asegurarSaldo(2, r)).toBe("recargada");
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
    const una = rec.pedir(CUENTA, 2, r);
    expect(una).not.toBeNull();
    expect(rec.pedir(CUENTA, 2, r)).toBeNull();
    expect(rec.enVuelo(CUENTA)).toBe(una);
    await vi.waitFor(() => expect(r.recargar).toHaveBeenCalledTimes(1));
    soltar();
    expect(await una).toBe("recargada");
    expect(rec.enVuelo(CUENTA)).toBeNull();
    expect(rec.ultimo(CUENTA)).toBe("recargada");
  });

  it("después de un fallo espera la pausa antes de volver a pedirle al grifo, y un no del grifo no queda en camino", async () => {
    let ahora = 0;
    const r = recarga({ recargar: async () => Promise.reject(new Error("friendbot-failed")) });
    const rec = crearRecargador({ ahora: () => ahora });
    expect(await rec.pedir(CUENTA, 2, r)).toBe("no-se-pudo");
    expect(rec.ultimo(CUENTA)).toBe("no-se-pudo");
    expect(rec.enCamino(CUENTA)).toBe(false);
    ahora = PAUSA_TRAS_FALLO_MS - 1;
    expect(rec.pedir(CUENTA, 2, r)).toBeNull();
    ahora = PAUSA_TRAS_FALLO_MS;
    expect(await rec.pedir(CUENTA, 2, r)).toBe("no-se-pudo");
    expect(r.recargar).toHaveBeenCalledTimes(2);
  });

  it("después de una que anduvo, o de ver que alcanzaba, la próxima mirada vuelve a leer el saldo enseguida (el sexto premio)", async () => {
    const rec = crearRecargador({ ahora: () => 0 });
    expect(await rec.pedir(CUENTA, 2, recarga())).toBe("recargada");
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

  it("después de una que llegó, la carga siguiente no usa un saldo medido antes: lee el de ahora y no vuelve a cargar", async () => {
    const rec = crearRecargador({ ahora: () => 0 });
    const r = recarga({ saldo: 0 });
    r.recargar.mockImplementation(async () => void r.saldo.mockResolvedValue(10_000));
    expect(await rec.pedir(CUENTA, 2, r)).toBe("recargada");
    // Una revisión de fondo que había medido 0 antes de que llegara pide otra: se lee el saldo, y alcanza.
    expect(await rec.pedir(CUENTA, 2, r)).toBe("alcanza");
    expect(r.recargar).toHaveBeenCalledTimes(1);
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
    expect(await rec.pedir(CUENTA, 2, r)).toBe("no-se-pudo");
    expect(rec.pedir(CUENTA, 2, r)).toBeNull();
    rec.olvidar(CUENTA);
    expect(rec.ultimo(CUENTA)).toBeNull();
    expect(rec.saldo(CUENTA)).toBeNull();
    expect(rec.pedir(CUENTA, 2, r)).not.toBeNull();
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
    expect(await rec.pedir(CUENTA, 2, falla)).toBe("no-se-pudo");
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

  it("con saldo que no se sabe y una cuenta que hace un momento alcanzaba, el toque no carga a ciegas", async () => {
    const rec = crearRecargador({ ahora: () => 0 });
    const r = recarga({ saldo: 10 });
    expect(await rec.pedir(CUENTA, 2, r)).toBe("alcanza");
    r.saldo.mockResolvedValue(-1);
    expect(await rec.cargar(CUENTA, 2, r)).toBe("no-se-sabe");
    expect(r.recargar).not.toHaveBeenCalled();
  });

  it("un toque mientras corre la carga sola, que le pidió al grifo y falló: el grifo se llama una sola vez", async () => {
    const rec = crearRecargador({ ahora: () => 0 });
    const { r, fallar } = aMano();
    const sola = rec.pedir(CUENTA, 2, r);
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

  it("un toque mientras corre la carga sola, que salió y todavía no se ve: tampoco se carga otra vez", async () => {
    const rec = crearRecargador({ ahora: () => 0 });
    const { r, soltar } = aMano({ llega: false });
    const sola = rec.pedir(CUENTA, 2, r);
    await vi.waitFor(() => expect(r.recargar).toHaveBeenCalledTimes(1));
    const delToque = recarga();
    const toque = rec.cargar(CUENTA, 2, delToque);
    soltar();
    expect(await sola).toBe("en-camino");
    expect(await toque).toBe("en-camino");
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
    expect(rec.pedir(CUENTA, 2, recarga())).toBeNull();
    soltar();
    expect(await una).toBe("recargada");
    expect(r.recargar).toHaveBeenCalledTimes(1);
  });

  it("solo da por cargada una cuenta cuyo saldo ya se ve", async () => {
    const rec = crearRecargador({ ahora: () => 0 });
    const resultado = await rec.cargar(CUENTA, 2, recarga({ llega: false }));
    expect(resultado).toBe("en-camino");
    expect(quedoCargada(resultado)).toBe(false);
    expect(quedoCargada("recargada")).toBe(true);
    expect(quedoCargada("alcanza")).toBe(true);
    for (const r of ["no-se-sabe", "no-se-pudo", "en-camino"] as const) expect(quedoCargada(r)).toBe(false);
  });

  it("mientras una carga que salió pueda llegar no se manda otra, ni sola ni con un toque, ni después de un sello", async () => {
    let ahora = 0;
    const rec = crearRecargador({ ahora: () => ahora });
    const r = recarga({ llega: false });
    expect(await rec.pedir(CUENTA, 2, r)).toBe("en-camino");
    expect(rec.enCamino(CUENTA)).toBe(true);
    expect(rec.pedir(CUENTA, 2, r)).toBeNull();
    // De fondo solo se lee el saldo, y esa lectura no es una carga en curso.
    expect(await rec.mirar(CUENTA, 2, r)).toBe("en-camino");
    expect(rec.enVuelo(CUENTA)).toBeNull();
    rec.olvidar(CUENTA);
    expect(rec.pedir(CUENTA, 2, r)).toBeNull();
    expect(await rec.cargar(CUENTA, 2, r)).toBe("en-camino");
    ahora = CARGA_EN_CAMINO_MS - 1;
    expect(rec.pedir(CUENTA, 2, r)).toBeNull();
    expect(r.recargar).toHaveBeenCalledTimes(1);
    // El pago ya no puede entrar: recién ahí se carga de nuevo, una sola vez.
    ahora = CARGA_EN_CAMINO_MS;
    expect(rec.enCamino(CUENTA)).toBe(false);
    expect(await rec.pedir(CUENTA, 2, r)).toBe("en-camino");
    expect(r.recargar).toHaveBeenCalledTimes(2);
    expect(CARGA_EN_CAMINO_MS).toBeGreaterThanOrEqual(VIDA_DEL_PAGO_S * 1000);
  });

  it("la lectura de fondo ve que llegó: deja de estar en camino, sin cargar nada", async () => {
    const rec = crearRecargador({ ahora: () => 0 });
    const r = recarga({ llega: false });
    expect(await rec.pedir(CUENTA, 2, r)).toBe("en-camino");
    r.saldo.mockResolvedValue(10_000);
    expect(await rec.mirar(CUENTA, 2, r)).toBe("recargada");
    expect(rec.enCamino(CUENTA)).toBe(false);
    expect(rec.ultimo(CUENTA)).toBe("recargada");
    expect(rec.saldo(CUENTA)).toBe(10_000);
    expect(r.recargar).toHaveBeenCalledTimes(1);
  });

  it("si el saldo subió (llegó) y todavía no alcanza para lo de ahora, el toque carga otra; si no subió, no", async () => {
    const rec = crearRecargador({ ahora: () => 0 });
    const r = recarga({ saldo: 0, llega: false });
    expect(await rec.cargar(CUENTA, 2, r)).toBe("en-camino");
    expect(await rec.cargar(CUENTA, 2, r)).toBe("en-camino");
    expect(r.recargar).toHaveBeenCalledTimes(1);
    // Llegó entera, y para lo de ahora (un sello carísimo) no alcanza.
    r.saldo.mockResolvedValue(MONTO_DE_LA_CARGA_XLM);
    expect(await rec.cargar(CUENTA, 7_000, r)).toBe("en-camino");
    expect(r.recargar).toHaveBeenCalledTimes(2);
  });

  it("una subida chica del saldo no es la carga: sigue en camino y no se manda otra", async () => {
    const rec = crearRecargador({ ahora: () => 0 });
    const r = recarga({ saldo: 0.5, llega: false });
    expect(await rec.cargar(CUENTA, 3, r)).toBe("en-camino");
    // Alguien le mandó 1 XLM: no alcanza, y la carga de 5.000 todavía puede llegar.
    r.saldo.mockResolvedValue(1.5);
    expect(await rec.mirar(CUENTA, 3, r)).toBe("en-camino");
    expect(rec.enCamino(CUENTA)).toBe(true);
    expect(await rec.cargar(CUENTA, 3, r)).toBe("en-camino");
    expect(r.recargar).toHaveBeenCalledTimes(1);
    // Llegó de verdad.
    r.saldo.mockResolvedValue(1.5 + MONTO_DE_LA_CARGA_XLM);
    expect(await rec.mirar(CUENTA, 3, r)).toBe("recargada");
    expect(rec.enCamino(CUENTA)).toBe(false);
  });

  it("lo que se cuenta como una carga entera es lo que manda la cuenta puente", () => {
    expect(MONTO_DE_LA_CARGA_XLM).toBe(Number(MONTO_DE_RECARGA_XLM));
  });

  it("la carga en camino se guarda en la pestaña: al recargar la página no se manda otra", async () => {
    const almacen = pestana();
    const r = recarga({ llega: false });
    expect(await crearRecargador({ ahora: () => 0, almacen }).pedir(CUENTA, 2, r)).toBe("en-camino");
    const otra = crearRecargador({ ahora: () => 1_000, almacen });
    expect(otra.enCamino(CUENTA)).toBe(true);
    expect(otra.pedir(CUENTA, 2, r)).toBeNull();
    expect(await otra.cargar(CUENTA, 2, r)).toBe("en-camino");
    expect(r.recargar).toHaveBeenCalledTimes(1);
    // Llegó: se borra de la pestaña.
    r.saldo.mockResolvedValue(10);
    expect(await otra.mirar(CUENTA, 2, r)).toBe("recargada");
    expect(crearRecargador({ ahora: () => 2_000, almacen }).enCamino(CUENTA)).toBe(false);
  });

  it("recargar la página a mitad de una carga frena la siguiente unos segundos, no los seis minutos enteros", async () => {
    const almacen = pestana();
    const { r } = aMano();
    void crearRecargador({ ahora: () => 0, almacen }).pedir(CUENTA, 2, r);
    await vi.waitFor(() => expect(r.recargar).toHaveBeenCalledTimes(1));
    // Se recarga la página a los 20 s, con la carga todavía saliendo: pudo haber salido justo antes, así que se espera un poco.
    let ahora = 20_000;
    const otra = crearRecargador({ ahora: () => ahora, almacen });
    const nueva = recarga();
    expect(otra.enCamino(CUENTA)).toBe(true);
    expect(otra.pedir(CUENTA, 2, nueva)).toBeNull();
    // Recargar otra vez no estira la espera.
    ahora = 40_000;
    const tercera = crearRecargador({ ahora: () => ahora, almacen });
    expect(tercera.enCamino(CUENTA)).toBe(true);
    ahora = 20_000 + SALIENDO_MS;
    expect(tercera.enCamino(CUENTA)).toBe(false);
    expect(await tercera.pedir(CUENTA, 2, nueva)).toBe("recargada");
    expect(nueva.recargar).toHaveBeenCalledTimes(1);
    expect(SALIENDO_MS).toBeLessThanOrEqual(60_000);
  });

  it("con el grifo caído y la cuenta sin crear no quedan seis minutos sin poder pedir: pasados unos segundos, el toque vuelve a probar", async () => {
    let ahora = 0;
    const almacen = pestana();
    const rec = crearRecargador({ ahora: () => ahora, almacen });
    const caido = recarga({ recargar: async () => "sin-respuesta", llega: false });
    expect(await rec.pedir(CUENTA, 2, caido)).toBe("no-se-pudo");
    // Pudo haberla mandado tarde: por unos segundos se cuenta como saliendo, también al recargar la página (#703).
    expect(rec.enCamino(CUENTA)).toBe(true);
    expect(crearRecargador({ ahora: () => ahora, almacen }).enCamino(CUENTA)).toBe(true);
    ahora = SALIENDO_MS;
    expect(rec.enCamino(CUENTA)).toBe(false);
    expect(crearRecargador({ ahora: () => ahora, almacen }).enCamino(CUENTA)).toBe(false);
    // De fondo respeta la pausa de un fallo, y no le insiste a un grifo caído.
    expect(rec.pedir(CUENTA, 2, caido)).toBeNull();
    const anda = recarga();
    expect(await rec.cargar(CUENTA, 2, anda)).toBe("recargada");
    expect(anda.recargar).toHaveBeenCalledTimes(1);
  });

  it("un grifo que no contestó a tiempo y cargó unos segundos después: el toque ve el saldo y no carga dos veces (#703)", async () => {
    let ahora = 0;
    const rec = crearRecargador({ ahora: () => ahora });
    const tarde = recarga({ recargar: async () => "sin-respuesta", llega: false });
    expect(await rec.pedir(CUENTA, 2, tarde)).toBe("no-se-pudo");
    // Todavía no se ve: el toque mira el saldo y no manda otra. De fondo, mirar tampoco borra que no se pudo.
    ahora = 3_000;
    expect(await rec.mirar(CUENTA, 2, tarde)).toBe("en-camino");
    expect(rec.ultimo(CUENTA)).toBe("no-se-pudo");
    expect(await rec.cargar(CUENTA, 2, tarde)).toBe("en-camino");
    ahora = 6_000;
    const llego = recarga({ saldo: 10_000 });
    expect(await rec.cargar(CUENTA, 2, llego)).toBe("recargada");
    expect(tarde.recargar).toHaveBeenCalledTimes(1);
    expect(llego.recargar).not.toHaveBeenCalled();
    expect(rec.enCamino(CUENTA)).toBe(false);
  });

  it("mientras se espera el saldo de un grifo que no contestó no se manda otra, y recargar la página ahí frena solo unos segundos", async () => {
    let ahora = 0;
    const almacen = pestana();
    const rec = crearRecargador({ ahora: () => ahora, almacen });
    const muda = recarga({ recargar: async () => "sin-respuesta" });
    let termina: (llego: boolean) => void = () => undefined;
    muda.esperarSaldo.mockImplementation(() => new Promise<boolean>((ok) => (termina = ok)));
    const una = rec.pedir(CUENTA, 2, muda);
    await vi.waitFor(() => expect(muda.esperarSaldo).toHaveBeenCalledTimes(1));
    expect(rec.enCamino(CUENTA)).toBe(true);
    expect(rec.pedir(CUENTA, 2, recarga())).toBeNull();
    const otra = crearRecargador({ ahora: () => ahora, almacen });
    expect(otra.enCamino(CUENTA)).toBe(true);
    ahora = SALIENDO_MS;
    expect(otra.enCamino(CUENTA)).toBe(false);
    // El grifo había creado la cuenta, aunque tarde: el saldo se ve.
    termina(true);
    expect(await una).toBe("recargada");
    expect(rec.enCamino(CUENTA)).toBe(false);
  });

  it("un grifo que no contesta no deja colgada la espera: al tope dice que la carga sigue en camino, y mientras tanto no arranca otra", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    let ahora = 0;
    const rec = crearRecargador({ ahora: () => ahora });
    const { r, fallar } = aMano();
    let fin: string | null = null;
    void rec.pedir(CUENTA, 2, r)?.then((x) => (fin = x));
    await vi.advanceTimersByTimeAsync(TOPE_DE_LA_RECARGA_MS - 1);
    expect(fin).toBeNull();
    await vi.advanceTimersByTimeAsync(1);
    expect(fin).toBe("en-camino");
    expect(rec.ultimo(CUENTA)).toBe("en-camino");
    expect(rec.enVuelo(CUENTA)).toBeNull();
    expect(rec.enCamino(CUENTA)).toBe(true);
    ahora = PAUSA_TRAS_FALLO_MS;
    expect(rec.pedir(CUENTA, 2, r)).toBeNull();
    // Un toque ahora contesta enseguida, sin armar otra espera entera.
    const delToque = recarga();
    expect(await rec.cargar(CUENTA, 2, delToque)).toBe("en-camino");
    expect(delToque.recargar).not.toHaveBeenCalled();
    // Terminó mal: queda anotado, deja de estar en camino, y su pausa se cuenta desde ahora.
    fallar();
    await vi.advanceTimersByTimeAsync(0);
    expect(rec.ultimo(CUENTA)).toBe("no-se-pudo");
    expect(rec.enCamino(CUENTA)).toBe(false);
    expect(rec.pedir(CUENTA, 2, r)).toBeNull();
    ahora = 2 * PAUSA_TRAS_FALLO_MS;
    expect(rec.pedir(CUENTA, 2, r)).not.toBeNull();
  });

  it("la que termina bien después del tope se dice con `final`, con el registro ya al día", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const rec = crearRecargador({ ahora: () => 0 });
    expect(rec.final(CUENTA)).toBeNull();
    const { r, soltar } = aMano();
    const una = rec.pedir(CUENTA, 2, r);
    await vi.advanceTimersByTimeAsync(TOPE_DE_LA_RECARGA_MS);
    expect(await una).toBe("en-camino");
    let alTerminar: [string, string | null, number | null] | null = null;
    void rec.final(CUENTA)?.then((x) => (alTerminar = [x, rec.ultimo(CUENTA), rec.saldo(CUENTA)]));
    soltar();
    await vi.advanceTimersByTimeAsync(0);
    expect(alTerminar).toEqual(["recargada", "recargada", 2]);
    expect(rec.final(CUENTA)).toBeNull();
    expect(rec.enCamino(CUENTA)).toBe(false);
    expect(rec.pedir(CUENTA, 2, recarga())).not.toBeNull();
  });

  it("las cuentas no se pisan", async () => {
    const rec = crearRecargador({ ahora: () => 0 });
    const r = recarga({ recargar: () => new Promise<void>(() => undefined) });
    expect(rec.pedir("A", 2, r)).not.toBeNull();
    expect(rec.pedir("B", 2, r)).not.toBeNull();
  });
});

describe("cargarEnElRescate: la carga de dentro del sellado", () => {
  const CUENTA = "G-PRUEBA";

  it("carga aunque la cuenta tenga un poco: la red ya dijo que no alcanza", async () => {
    const r = recarga({ saldo: 2 });
    await cargarEnElRescate(CUENTA, 0.5, crearRecargador({ ahora: () => 0 }), r);
    expect(r.recargar).toHaveBeenCalledTimes(1);
    expect(SALDO_DEL_RESCATE_XLM).toBeLessThan(MONTO_DE_LA_CARGA_XLM);
  });

  it("espera a que el saldo suba lo que hace falta para lo que se manda, no el tope entero, y se lo dice a quien llama (#703)", async () => {
    // Medio por operación: uno con margen, más la reserva. Con 2 en la cuenta, hasta 4.
    const r = recarga({ saldo: 2 });
    expect(await cargarEnElRescate(CUENTA, 0.5, crearRecargador({ ahora: () => 0 }), r)).toBe(4);
    expect(r.esperarSaldo).toHaveBeenCalledWith(4);
    // Con la reserva que se leyó junto con el saldo, esa.
    const con3 = { ...recarga({ saldo: 2 }), reserva: () => 3 };
    expect(await cargarEnElRescate(CUENTA, 0.5, crearRecargador({ ahora: () => 0 }), con3)).toBe(6);
    // Sin el costo, el supuesto. Con el más caro que se vio, o sin saber el saldo, nunca más que el tope.
    expect(await cargarEnElRescate(CUENTA, null, crearRecargador({ ahora: () => 0 }), recarga({ saldo: 0 }))).toBe(3);
    expect(await cargarEnElRescate(CUENTA, 700, crearRecargador({ ahora: () => 0 }), recarga({ saldo: 0 }))).toBe(SALDO_DEL_RESCATE_XLM);
    expect(await cargarEnElRescate(CUENTA, 0.5, crearRecargador({ ahora: () => 0 }), recarga({ saldo: -1 }))).toBe(SALDO_DEL_RESCATE_XLM);
  });

  it("una carga que llegó justo antes del rescate alcanza: no pide otra, y el saldo se lee una sola vez (#703)", async () => {
    const r = recarga({ saldo: MONTO_DE_LA_CARGA_XLM });
    await cargarEnElRescate(CUENTA, 0.5, crearRecargador({ ahora: () => 0 }), r);
    expect(r.recargar).not.toHaveBeenCalled();
    expect(r.saldo).toHaveBeenCalledTimes(1);
  });

  it("con la carga de antes del toque en curso, se engancha a esa y no manda otra", async () => {
    const rec = crearRecargador({ ahora: () => 0 });
    let soltar: () => void = () => undefined;
    const antes = recarga({ recargar: () => new Promise<void>((ok) => (soltar = () => ok())) });
    void rec.pedir(CUENTA, 3, antes);
    await vi.waitFor(() => expect(antes.recargar).toHaveBeenCalledTimes(1));
    const rescate = recarga();
    const fin = cargarEnElRescate(CUENTA, 0.5, rec, rescate);
    soltar();
    await fin;
    expect(rescate.recargar).not.toHaveBeenCalled();
  });

  it("con una carga mandada que todavía no se ve, no manda otra y termina: quien llama espera el saldo", async () => {
    const rec = crearRecargador({ ahora: () => 0 });
    expect(await rec.pedir(CUENTA, 3, recarga({ llega: false }))).toBe("en-camino");
    const rescate = recarga();
    await cargarEnElRescate(CUENTA, 0.5, rec, rescate);
    expect(rescate.recargar).not.toHaveBeenCalled();
  });

  it("con una que pasó el tope de su espera y sigue, espera cómo termina de verdad", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      const rec = crearRecargador({ ahora: () => 0 });
      let fallar: () => void = () => undefined;
      const antes = recarga({ recargar: () => new Promise<void>((_ok, mal) => (fallar = () => mal(new Error("friendbot-failed")))) });
      void rec.pedir(CUENTA, 3, antes);
      await vi.advanceTimersByTimeAsync(TOPE_DE_LA_RECARGA_MS);
      const rescate = recarga();
      let termino = "";
      const fin = cargarEnElRescate(CUENTA, 0.5, rec, rescate).then(
        () => (termino = "bien"),
        () => (termino = "mal"),
      );
      await vi.advanceTimersByTimeAsync(0);
      expect(termino).toBe("");
      fallar();
      await fin;
      expect(termino).toBe("mal");
      expect(rescate.recargar).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it("si el grifo dijo que no, lanza: queda el último recurso", async () => {
    const r = recarga({ recargar: async () => Promise.reject(new Error("friendbot-failed")) });
    await expect(cargarEnElRescate(CUENTA, 0.5, crearRecargador({ ahora: () => 0 }), r)).rejects.toThrow("no-se-pudo");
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
