// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { OrdenDePago, PagoDeOrden, ResultadoDeAlta } from "../stellar/alta-api";
import type { ResultadoDeLaCompra } from "../stellar/wallet-pollar";
import { CLAVE_DE_LA_COMPRA, anotarLaCompra, compraEnCamino } from "./compra-en-camino";
import { type AlAbrirLaCuenta, type DepsDeComprar, type FinDeLaCompra, type LoQueCompra, MIRAR_CADA_MS, SOLTAR_TRAS_MS, abrirCompra } from "./comprar";

/**
 * La ventana de comprar con Mis dólares, con la cuenta, el servidor y la billetera de mentira y el reloj de mentira: el camino bueno, cada
 * salida mala con su pantalla, y que con un pago en camino nunca haya un botón de pagar.
 */

const ANA = `tk:${"a".repeat(64)}`;
const G = `G${"A".repeat(55)}`;
const COMPRA: LoQueCompra = { producto: "sorteo", cantidad: 5, total: "2.45", dias: 365, tenia: "10.0000000" };
const AHORA = Date.UTC(2026, 11, 24, 15);
const ORDEN = (): OrdenDePago => ({ id: "7KQ2M9XA", producto: "sorteo", usdc: "2.45", sorteos: 5, destino: G, nota: "tk:o:7KQ2M9XA", memoId: "1", enlace: "", vence: Date.now() + 3_600_000 });
const PAGADA: ResultadoDeAlta<PagoDeOrden> = { ok: true, datos: { pagada: true, sorteos: { quedan: 7, proximoVence: null }, sigue: "lista" } };
const SIN_PAGAR: ResultadoDeAlta<PagoDeOrden> = { ok: true, datos: { pagada: false, recibido: "0", total: "2.45", minimo: "2.45" } };
const CORTE: ResultadoDeAlta<never> = { ok: false, clave: "altaErrServicio", vars: {}, motivo: "sin-red", estado: 0 };

const hoja = (): HTMLElement | null => document.querySelector('[data-hoja="comprar"]');
const dice = (): string => [hoja()?.querySelector(".compra-dice strong")?.textContent, hoja()?.querySelector(".compra-dice p")?.textContent].join(" ");
const boton = (): HTMLButtonElement | null => (hoja()?.querySelector<HTMLElement>(".dlg-pie")?.hidden ? null : (hoja()?.querySelector<HTMLButtonElement>(".dlg-pie button") ?? null));
const pasa = (ms = 0): Promise<void> => vi.advanceTimersByTimeAsync(ms).then(() => undefined);
const cerrar = (): void => hoja()?.querySelector<HTMLButtonElement>('[data-dlg="x"]')?.click();

/** Cuándo se llamó por última vez, en el orden de todas las llamadas. */
const ultima = (f: { mock: { invocationCallOrder: number[] } }): number => f.mock.invocationCallOrder.at(-1) ?? 0;

function deps(o: { cuenta?: AlAbrirLaCuenta[]; ventana?: boolean; compra?: ResultadoDeLaCompra[]; pago?: ResultadoDeAlta<PagoDeOrden>[] } = {}) {
  const cuentas = [...(o.cuenta ?? [])];
  const compras = [...(o.compra ?? [])];
  const pagos = [...(o.pago ?? [])];
  const d = {
    persona: ANA,
    correo: "ana@example.org",
    idioma: () => "es" as const,
    cuenta: { conVentana: () => o.ventana ?? true, abrir: vi.fn(async (): Promise<AlAbrirLaCuenta> => cuentas.shift() ?? { que: "cuenta", cuenta: G }) },
    orden: vi.fn(async (): Promise<ResultadoDeAlta<OrdenDePago>> => ({ ok: true, datos: ORDEN() })),
    /** Lo que dice el servidor antes de pagar: cuánto llegó ya a la orden. */
    antes: vi.fn(async (): Promise<ResultadoDeAlta<PagoDeOrden>> => SIN_PAGAR),
    /** Lo que dice después, mientras se mira el pago. */
    mira: vi.fn(async (): Promise<ResultadoDeAlta<PagoDeOrden>> => pagos.shift() ?? PAGADA),
    pago: (_id: string): Promise<ResultadoDeAlta<PagoDeOrden>> => (ultima(d.orden) > ultima(d.comprar) ? d.antes() : d.mira()),
    armar: vi.fn<DepsDeComprar["armar"]>(async () => ({ ok: true, xdr: "AAAA" })),
    comprar: vi.fn(async (): Promise<ResultadoDeLaCompra> => compras.shift() ?? { estado: "salio", hash: "f".repeat(64) }),
    termino: vi.fn(),
    alListo: vi.fn(),
  };
  return d satisfies DepsDeComprar;
}
let fin: FinDeLaCompra | null = null;
async function abrir(d: DepsDeComprar, que: Parameters<typeof abrirCompra>[0] = COMPRA): Promise<void> {
  fin = null;
  void abrirCompra(que, d).then((f) => (fin = f));
  await pasa();
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(AHORA);
  localStorage.clear();
  document.body.innerHTML = "";
});
afterEach(async () => {
  cerrar();
  // Lo que se sigue mirando de fondo termina solo pasado su tope.
  await pasa(3_600_000);
  vi.useRealTimers();
});

describe("comprar", () => {
  it("abre Google, paga y dice Listo con cuántos hay y hasta qué día valen", async () => {
    let entra: (a: AlAbrirLaCuenta) => void = () => undefined;
    const d = deps();
    d.cuenta.abrir.mockImplementation(() => new Promise((r) => (entra = r)));
    await abrir(d);
    expect(dice()).toBe("Se abrió Google Elegí ana@example.org en su ventana y volvés acá.");
    expect(boton()).toBeNull();
    expect(d.orden).not.toHaveBeenCalled();
    entra({ que: "cuenta", cuenta: G });
    await pasa();
    expect(d.orden).toHaveBeenCalledWith("sorteo", 5);
    expect(d.comprar).toHaveBeenCalledWith("AAAA", { cuenta: G, destino: G, monto: "2.45", nota: "tk:o:7KQ2M9XA" });
    expect(dice()).toBe("Listo, tenés 7 sorteos. Lo que sumaste vale hasta el 24 de diciembre de 2027.");
    expect(d.termino).toHaveBeenCalledTimes(1);
    expect(d.alListo).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem(CLAVE_DE_LA_COMPRA)).toBeNull();
    boton()?.click();
    await pasa();
    expect(fin).toEqual({ que: "listo" });
  });

  it("Listo se dice recién cuando el servidor vio el pago, aunque la billetera diga que salió", async () => {
    const d = deps({ pago: [CORTE, SIN_PAGAR, PAGADA] });
    await abrir(d);
    expect(dice()).toBe("Tu pago llegó Lo estamos sumando a tu cuenta.");
    expect(d.alListo).not.toHaveBeenCalled();
    await pasa(MIRAR_CADA_MS);
    expect(dice()).toContain("Tu pago llegó");
    await pasa(MIRAR_CADA_MS);
    expect(dice()).toContain("Listo, tenés 7 sorteos.");
  });

  it("queda anotada antes de pedir la firma, y la zona que cambia se lee sola", async () => {
    const d = deps();
    d.comprar.mockImplementation(async () => {
      expect(compraEnCamino(ANA)?.orden).toBe("7KQ2M9XA");
      return { estado: "salio", hash: "f".repeat(64) };
    });
    await abrir(d);
    expect(d.comprar).toHaveBeenCalledTimes(1);
    expect(hoja()?.querySelector(".compra-dice")?.getAttribute("role")).toBe("status");
  });
});

describe("con un pago en el aire", () => {
  it("lo dice, no ofrece pagar, y sigue mirando hasta que llega", async () => {
    const d = deps({ compra: [{ estado: "incierto" }], pago: [SIN_PAGAR, CORTE, SIN_PAGAR, PAGADA] });
    await abrir(d);
    expect(dice()).toBe("Tu pago está en camino No pagues de nuevo. Seguimos mirando.");
    expect(boton()?.dataset.accion).toBe("cerrar");
    expect(boton()?.className).toBe("hoja-tono");
    await pasa(3 * MIRAR_CADA_MS);
    expect(dice()).toContain("Listo");
    expect(d.comprar).toHaveBeenCalledTimes(1);
  });

  it("si ya no puede entrar y el servidor dice que no llegó nada, recién ahí deja probar de nuevo", async () => {
    const d = deps({ compra: [{ estado: "incierto" }] });
    d.mira.mockResolvedValue(SIN_PAGAR);
    await abrir(d);
    await pasa(6 * 60_000);
    expect(dice()).toContain("en camino");
    await pasa(2 * 60_000);
    expect(dice()).toBe("El pago no salió No se cobró nada.");
    expect(boton()?.dataset.accion).toBe("pagar");
    expect(compraEnCamino(ANA)).toBeNull();
  });

  it("sin respuesta del servidor nunca dice que no salió", async () => {
    const d = deps({ compra: [{ estado: "incierto" }] });
    d.mira.mockResolvedValue(CORTE);
    await abrir(d);
    await pasa(30 * 60_000);
    expect(dice()).toContain("en camino");
    expect(boton()?.dataset.accion).toBe("cerrar");
    d.mira.mockResolvedValue(PAGADA);
    await pasa(MIRAR_CADA_MS);
    expect(dice()).toContain("Listo");
  });

  it("cerrada la ventana sigue mirando y avisa a la página", async () => {
    const d = deps({ compra: [{ estado: "incierto" }], pago: [SIN_PAGAR, SIN_PAGAR, PAGADA] });
    await abrir(d);
    boton()?.click();
    await pasa();
    expect(fin).toEqual({ que: "cerrada" });
    await pasa(3 * MIRAR_CADA_MS);
    expect(d.alListo).toHaveBeenCalledTimes(1);
  });

  it("al volver a abrir se retoma, sin pedir otra orden ni otra firma", async () => {
    const d = deps({ compra: [{ estado: "incierto" }] });
    d.mira.mockResolvedValue(SIN_PAGAR);
    await abrir(d);
    cerrar();
    await pasa();
    const c = compraEnCamino(ANA);
    if (!c) throw new Error("no quedó anotada");
    await abrir(d, { retomar: c });
    expect(dice()).toContain("en camino");
    d.mira.mockResolvedValue(PAGADA);
    await pasa(MIRAR_CADA_MS);
    expect(dice()).toBe("Listo, tenés 7 sorteos. Lo que sumaste vale hasta el 24 de diciembre de 2027.");
    expect(d.orden).toHaveBeenCalledTimes(1);
    expect(d.comprar).toHaveBeenCalledTimes(1);
  });

  it("si otra pestaña dejó una en camino, pagar mira esa y no pide nada", async () => {
    anotarLaCompra({ persona: ANA, orden: "7KQ2M9XB", producto: "sorteo", cantidad: 5, total: "2.45", dias: 365, vale: AHORA + 1e9, hasta: AHORA + 1e5 });
    const d = deps();
    d.mira.mockResolvedValue(SIN_PAGAR);
    await abrir(d);
    expect(dice()).toContain("en camino");
    expect(d.cuenta.abrir).not.toHaveBeenCalled();
    expect(d.comprar).not.toHaveBeenCalled();
  });

  it("si la billetera se corta después de anotarla, no se sabe: se mira, y no se ofrece pagar", async () => {
    const d = deps();
    d.comprar.mockRejectedValue(new Error("corte"));
    d.mira.mockResolvedValue(SIN_PAGAR);
    await abrir(d);
    expect(dice()).toContain("en camino");
    expect(boton()?.dataset.accion).toBe("cerrar");
  });
});

describe("una orden que ya tenía una parte pagada", () => {
  const PARTE: ResultadoDeAlta<PagoDeOrden> = { ok: true, datos: { pagada: false, recibido: "1", total: "2.45", minimo: "2.3275" } };

  it("dice cuánto falta y para cuántos, y con otro toque paga justo eso", async () => {
    const d = deps();
    d.antes.mockResolvedValue(PARTE);
    await abrir(d);
    expect(dice()).toBe("Ya pagaste una parte Te faltan US$ 1,45 para tus 5 sorteos.");
    expect(boton()?.textContent).toBe("Pagar US$ 1,45");
    expect(d.armar).not.toHaveBeenCalled();
    boton()?.click();
    await pasa();
    expect(d.armar.mock.calls[0]?.[1]).toMatchObject({ id: "7KQ2M9XA", usdc: "1.4500000" });
    expect(d.comprar.mock.calls[0]).toEqual(["AAAA", { cuenta: G, destino: G, monto: "1.4500000", nota: "tk:o:7KQ2M9XA" }]);
    expect(dice()).toContain("Listo");
  });

  it("también si pidió otra cantidad: la orden abierta es la de antes, y no queda dando vueltas en El precio cambió", async () => {
    const d = deps();
    d.antes.mockResolvedValue(PARTE);
    await abrir(d, { ...COMPRA, cantidad: 8, total: "3.92" });
    expect(dice()).toContain("Te faltan US$ 1,45 para tus 5 sorteos.");
  });

  it("si entre los dos toques llegó otra parte, lo vuelve a decir antes de cobrar", async () => {
    const d = deps();
    d.antes.mockResolvedValueOnce(PARTE).mockResolvedValue({ ok: true, datos: { pagada: false, recibido: "2", total: "2.45", minimo: "2.3275" } });
    await abrir(d);
    boton()?.click();
    await pasa();
    expect(dice()).toContain("Te faltan US$ 0,45");
    expect(d.comprar).not.toHaveBeenCalled();
  });

  it("si no salió, la parte de antes no lo deja esperando para siempre", async () => {
    const d = deps({ compra: [{ estado: "incierto" }] });
    d.antes.mockResolvedValue(PARTE);
    d.mira.mockResolvedValue(PARTE);
    await abrir(d);
    boton()?.click();
    await pasa(8 * 60_000);
    expect(dice()).toContain("El pago no salió");
  });

  it("si ya estaba pagada, es Listo sin cobrar nada, y sin saber cuánto llegó no se paga", async () => {
    const pagada = deps();
    pagada.antes.mockResolvedValue(PAGADA);
    await abrir(pagada);
    expect(dice()).toContain("Listo, tenés 7 sorteos.");
    expect(pagada.comprar).not.toHaveBeenCalled();
    cerrar();
    const sinRed = deps();
    sinRed.antes.mockResolvedValue(CORTE);
    await abrir(sinRed);
    expect(dice()).toContain("No hubo respuesta");
    expect(sinRed.comprar).not.toHaveBeenCalled();
  });
});

describe("cuando no se puede saber cómo terminó", () => {
  const CERRADA: ResultadoDeAlta<never> = { ok: false, clave: "pagoErrOrden", vars: {}, motivo: "orden-cerrada", estado: 410 };

  it("la orden se cerró: pasado el tiempo del pago lo dice, sin decir que no se cobró, y deja volver a sumar", async () => {
    const d = deps({ compra: [{ estado: "incierto" }] });
    d.mira.mockResolvedValue(CERRADA);
    await abrir(d);
    await pasa(5 * 60_000);
    expect(dice()).toContain("en camino");
    await pasa(3 * 60_000);
    expect(dice()).toBe("No pudimos confirmar tu pago Mirá Mis dólares. Si salió, escribinos a hola@tinkazo.app.");
    expect(boton()?.dataset.accion).toBe("cerrar");
    expect(compraEnCamino(ANA)).toBeNull();
  });

  it("sin ninguna respuesta durante un día después de vencer, se suelta y se dice", async () => {
    const d = deps();
    d.mira.mockResolvedValue(CORTE);
    const c = { persona: ANA, orden: "7KQ2M9XC", producto: "sorteo", cantidad: 5, total: "2.45", dias: 365, vale: AHORA + 1e9, hasta: AHORA - SOLTAR_TRAS_MS + 60_000 };
    anotarLaCompra(c);
    await abrir(d, { retomar: c });
    expect(dice()).toContain("en camino");
    await pasa(2 * 60_000);
    expect(dice()).toContain("No pudimos confirmar tu pago");
    expect(compraEnCamino(ANA)).toBeNull();
  });

  it("con la ventana cerrada queda anotada, y se dice al volver a abrir", async () => {
    const d = deps({ compra: [{ estado: "incierto" }] });
    d.mira.mockResolvedValue(SIN_PAGAR);
    await abrir(d);
    cerrar();
    await pasa(9 * 60_000);
    const c = compraEnCamino(ANA);
    if (!c) throw new Error("se borró sin que nadie lo viera");
    await abrir(d, { retomar: c });
    expect(dice()).toBe("El pago no salió No se cobró nada.");
  });
});

describe("con otra pestaña a la vez", () => {
  it("la que anotó la otra mientras se abría Google no se pisa: se sigue esa y no se firma nada", async () => {
    const d = deps();
    const deLaOtra = { persona: ANA, orden: "7KQ2M9XA", producto: "sorteo", cantidad: 5, total: "2.45", dias: 365, vale: AHORA + 1e9, hasta: AHORA + 4e5 };
    d.armar.mockImplementation(async () => {
      anotarLaCompra(deLaOtra);
      return { ok: true, xdr: "AAAA" };
    });
    d.antes.mockResolvedValue(SIN_PAGAR);
    await abrir(d);
    expect(d.comprar).not.toHaveBeenCalled();
    expect(dice()).toContain("Tu pago está en camino");
    expect(compraEnCamino(ANA)).toEqual(deLaOtra);
  });
});

describe("lo que puede salir mal", () => {
  const NADA = /No se cobró nada|no se cobró/;
  it.each([
    [{ que: "cerrada" }, "Se cerró Google", "Confirmá con Google"],
    [{ que: "bloqueada" }, "No se abrió Google", "Confirmá con Google"],
    [{ que: "otra" }, "Esa es otra cuenta", "Elegir mi cuenta de Google"],
    [{ que: "elegir" }, "Confirmá que sos vos", "Confirmá con Google"],
    [{ que: "sin-red" }, "No hubo respuesta", "Probar de nuevo"],
  ] as [AlAbrirLaCuenta, string, string][])("con Google (%o): dice qué pasó, y el toque siguiente termina la compra", async (r, titulo, texto) => {
    const d = deps({ cuenta: [r] });
    await abrir(d);
    expect(dice()).toContain(titulo);
    expect(dice()).toMatch(NADA);
    expect(boton()?.textContent).toBe(texto);
    expect(d.orden).not.toHaveBeenCalled();
    boton()?.click();
    await pasa();
    expect(dice()).toContain("Listo");
  });

  it.each([
    ["pausa", "Ahora no se puede", "cerrar"],
    ["regla", "Ahora no se puede", "cerrar"],
    ["ahora-no", "Ahora no se puede", "cerrar"],
    ["vencio", "Se pasó el tiempo", "pagar"],
    ["red", "No hubo respuesta", "pagar"],
    ["cancelado", "El pago no salió", "pagar"],
    ["otro-en-curso", "Tenés otro pago en camino", "cerrar"],
  ] as const)("el pago no salió por %s: su pantalla, y no queda nada en camino", async (motivo, titulo, accion) => {
    const d = deps({ compra: [{ estado: "no-salio", motivo }] });
    await abrir(d);
    expect(dice()).toContain(titulo);
    expect(dice()).toMatch(NADA);
    expect(boton()?.dataset.accion).toBe(accion);
    expect(compraEnCamino(ANA)).toBeNull();
  });

  it("el saldo cambió: cuánto falta, y lleva a cargar", async () => {
    const d = deps();
    d.armar.mockResolvedValue({ ok: false, motivo: "sin-saldo", falta: "1.4500000" });
    await abrir(d);
    expect(dice()).toBe("Tu saldo cambió No se cobró nada. Te faltan US$ 1,45.");
    expect(d.comprar).not.toHaveBeenCalled();
    boton()?.click();
    await pasa();
    expect(fin).toEqual({ que: "cargar", falta: "1.4500000" });
  });

  it("si no se sabía cuánto tenía, no dice que cambió", async () => {
    const d = deps();
    d.armar.mockResolvedValue({ ok: false, motivo: "sin-saldo", falta: "1.4500000" });
    await abrir(d, { ...COMPRA, tenia: null });
    expect(dice()).toContain("No te alcanza");
  });

  it("el servicio dice que no alcanza al mandarlo: se vuelve a leer y dice cuánto falta", async () => {
    const d = deps({ compra: [{ estado: "no-salio", motivo: "sin-saldo" }] });
    d.armar.mockResolvedValueOnce({ ok: true, xdr: "AAAA" }).mockResolvedValue({ ok: false, motivo: "sin-saldo", falta: "0.4500000" });
    await abrir(d);
    expect(dice()).toContain("Te faltan US$ 0,45.");
  });

  it("una orden por otro monto u otra cantidad no se paga: se vuelve a elegir", async () => {
    for (const mal of [{ usdc: "2.50" }, { sorteos: 4 }]) {
      const d = deps();
      d.orden.mockResolvedValue({ ok: true, datos: { ...ORDEN(), ...mal } });
      await abrir(d);
      expect(dice()).toBe("El precio cambió No se cobró nada.");
      expect(d.comprar).not.toHaveBeenCalled();
      boton()?.click();
      await pasa();
      expect(fin).toEqual({ que: "de-nuevo" });
    }
  });

  it("una orden a la que le queda poco no se paga, y sin orden dice por qué", async () => {
    const d = deps();
    d.orden.mockResolvedValueOnce({ ok: true, datos: { ...ORDEN(), vence: AHORA + 60_000 } }).mockResolvedValueOnce(CORTE).mockResolvedValueOnce({ ...CORTE, motivo: "bolsa", estado: 503 });
    await abrir(d);
    expect(dice()).toContain("Se pasó el tiempo");
    boton()?.click();
    await pasa();
    expect(dice()).toContain("No hubo respuesta");
    boton()?.click();
    await pasa();
    expect(dice()).toContain("Ahora no se puede");
    expect(d.comprar).not.toHaveBeenCalled();
  });

  it("si cierra la ventana mientras elige su cuenta, no se compra nada", async () => {
    let entra: (a: AlAbrirLaCuenta) => void = () => undefined;
    const d = deps();
    d.cuenta.abrir.mockImplementation(() => new Promise((r) => (entra = r)));
    await abrir(d);
    cerrar();
    entra({ que: "cuenta", cuenta: G });
    await pasa(1_000);
    expect(fin).toEqual({ que: "cerrada" });
    expect(d.orden).not.toHaveBeenCalled();
  });

  it("dos toques seguidos son una sola compra", async () => {
    const d = deps({ cuenta: [{ que: "cerrada" }] });
    await abrir(d);
    const b = boton();
    b?.click();
    b?.click();
    await pasa();
    expect(d.comprar).toHaveBeenCalledTimes(1);
  });
});
