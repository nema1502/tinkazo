// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { OrdenDePago, PagoDeOrden, ResultadoDeAlta } from "../stellar/alta-api";
import type { ResultadoDeLaCompra } from "../stellar/wallet-pollar";
import { comprasEnCamino, marcaDeLaCompra } from "../stellar/compra-en-camino";
import { type AlAbrirLaCuenta, type DepsDeComprar, type FinDeLaCompra, type LoQueCompra, MARGEN_S, MIRAR_CADA_MS, abrirCompra, mirarDeFondo } from "./comprar";

/**
 * La ventana de comprar con Mis dólares, con la cuenta, el servidor y la billetera de mentira y el reloj de mentira: el camino bueno, cada
 * salida mala con su pantalla, y que con un pago en camino nunca haya un botón de pagar.
 */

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

/** La marca que deja la billetera antes de pedir la firma: hasta cuándo puede entrar el pago, en segundos. */
const marcar = (orden = "7KQ2M9XA", hasta = Date.now() + 6 * 60_000): void => localStorage.setItem(marcaDeLaCompra(`tk:o:${orden}`), String(Math.floor(hasta / 1000)));

/** Cuándo se llamó por última vez, en el orden de todas las llamadas. */
const ultima = (f: { mock: { invocationCallOrder: number[] } }): number => f.mock.invocationCallOrder.at(-1) ?? 0;

function deps(o: { cuenta?: AlAbrirLaCuenta[]; ventana?: boolean; compra?: ResultadoDeLaCompra[]; pago?: ResultadoDeAlta<PagoDeOrden>[] } = {}) {
  const cuentas = [...(o.cuenta ?? [])];
  const compras = [...(o.compra ?? [])];
  const pagos = [...(o.pago ?? [])];
  const d = {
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
    comprar: vi.fn(async (): Promise<ResultadoDeLaCompra> => {
      const r = compras.shift() ?? { estado: "salio", hash: "f".repeat(64) };
      if (r.estado !== "no-salio") marcar();
      return r;
    }),
    alListo: vi.fn(),
  };
  return d satisfies DepsDeComprar;
}
let fin: FinDeLaCompra | null = null;
async function abrir(d: DepsDeComprar, que: LoQueCompra = COMPRA): Promise<void> {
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
    expect(dice()).toBe("Se abrió Google Elegí ana@example.org y se pagan US$ 2,45.");
    expect(boton()).toBeNull();
    expect(d.orden).not.toHaveBeenCalled();
    entra({ que: "cuenta", cuenta: G });
    await pasa();
    expect(d.orden).toHaveBeenCalledWith("sorteo", 5);
    expect(d.comprar).toHaveBeenCalledWith("AAAA", { cuenta: G, destino: G, monto: "2.45", nota: "tk:o:7KQ2M9XA" });
    expect(dice()).toBe("Listo, tenés 7 sorteos. Lo que sumaste vale hasta el 24 de diciembre de 2027.");
    expect(d.alListo).toHaveBeenCalledTimes(1);
    // Lo que se compra con 0 días no vence, y no dice ninguna fecha.
    document.body.innerHTML = "";
    await abrir(deps(), { ...COMPRA, dias: 0 });
    expect(dice()).toBe("Listo, tenés 7 sorteos. Lo que sumaste no vence.");
    expect(localStorage.length).toBe(0);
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

  it("la zona que cambia se lee sola", async () => {
    const d = deps();
    await abrir(d);
    expect(d.comprar).toHaveBeenCalledTimes(1);
    const zona = hoja()?.querySelector(".compra-dice");
    expect(zona?.getAttribute("role")).toBe("status");
    // Y al abrirse la ventana, con el foco en su botón, también se oye.
    expect(document.getElementById(hoja()?.getAttribute("aria-describedby") ?? "")).toBe(zona);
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
    await pasa(15 * 60_000);
    expect(dice()).toContain("en camino");
    await pasa(2 * 60_000);
    expect(dice()).toBe("El pago no salió No se cobró nada. Elegí ana@example.org.");
    expect(boton()?.dataset.accion).toBe("pagar");
    expect(comprasEnCamino()).toEqual([]);
  });

  it("no lo ofrece mientras el servicio todavía tiene ese pago en camino: el toque chocaría con él", () => {
    const servicio = readFileSync("workers/patrocinio/src/servicio.ts", "utf8");
    const delServicio = Number(/export const MARGEN_VENCIMIENTO_S = (\d+);/.exec(servicio)?.[1]);
    expect(delServicio).toBeGreaterThan(0);
    expect(MARGEN_S).toBeGreaterThanOrEqual(delServicio + 60);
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

  it("cerrada la ventana sigue mirando: apenas se ve pagada se borra la marca y se entera la página, y no queda nada para después", async () => {
    for (const compra of [{ estado: "incierto" }, { estado: "salio", hash: "f".repeat(64) }] satisfies ResultadoDeLaCompra[]) {
      const d = deps({ compra: [compra], pago: [SIN_PAGAR, SIN_PAGAR, PAGADA] });
      await abrir(d);
      boton()?.click();
      await pasa();
      expect(fin).toEqual({ que: "cerrada" });
      expect(comprasEnCamino()).toEqual(["7KQ2M9XA"]);
      await pasa(3 * MIRAR_CADA_MS);
      expect(d.alListo).toHaveBeenCalledTimes(1);
      expect(localStorage.length).toBe(0);
    }
  });

  it("también si la cerró mientras se firmaba", async () => {
    let responde: (r: ResultadoDeLaCompra) => void = () => undefined;
    const d = deps();
    d.comprar.mockImplementationOnce(() => new Promise((r) => (responde = r)));
    await abrir(d);
    expect(dice()).toContain("Pagando US$ 2,45");
    cerrar();
    marcar();
    responde({ estado: "salio", hash: "f".repeat(64) });
    await pasa();
    expect(d.alListo).toHaveBeenCalledTimes(1);
    expect(localStorage.length).toBe(0);
  });

  it("si la billetera se corta con la marca puesta, no se sabe: se mira, y no se ofrece pagar. Sin la marca, no salió nada", async () => {
    const d = deps();
    d.comprar.mockImplementationOnce(async () => {
      marcar();
      throw new Error("corte");
    });
    d.mira.mockResolvedValue(SIN_PAGAR);
    await abrir(d);
    expect(dice()).toContain("en camino");
    expect(boton()?.dataset.accion).toBe("cerrar");
    cerrar();
    localStorage.clear();
    const otra = deps();
    otra.comprar.mockRejectedValue(new Error("no bajó"));
    await abrir(otra);
    expect(dice()).toBe("No hubo respuesta No se cobró nada. Revisá tu conexión. Elegí ana@example.org.");
  });
});

describe("la marca es de una orden", () => {
  it("la misma orden con un pago en camino, de otra pestaña o de antes de recargar, no se paga otra vez: se mira ese", async () => {
    marcar();
    const d = deps();
    d.antes.mockResolvedValueOnce(SIN_PAGAR).mockResolvedValueOnce(SIN_PAGAR).mockResolvedValue(PAGADA);
    await abrir(d);
    expect(dice()).toContain("Tu pago está en camino");
    await pasa(MIRAR_CADA_MS);
    expect(dice()).toContain("Listo");
    expect(d.armar).not.toHaveBeenCalled();
    expect(d.comprar).not.toHaveBeenCalled();
  });

  it("la de otra orden no frena la compra, y terminar esta no borra la otra", async () => {
    marcar("7KQ2M9XB");
    const d = deps();
    await abrir(d);
    expect(d.comprar).toHaveBeenCalledTimes(1);
    expect(dice()).toContain("Listo");
    expect(comprasEnCamino()).toEqual(["7KQ2M9XB"]);
  });

  it("vence sola: después de la hora del pago se borra sin preguntar nada", async () => {
    marcar("7KQ2M9XB", AHORA + 60_000);
    const d = deps();
    d.mira.mockResolvedValue(CORTE);
    d.antes.mockResolvedValue(CORTE);
    void mirarDeFondo(d);
    expect(comprasEnCamino()).toEqual(["7KQ2M9XB"]);
    await pasa(61_000);
    const preguntas = d.antes.mock.calls.length + d.mira.mock.calls.length;
    expect(preguntas).toBeGreaterThan(5);
    await pasa(60_000);
    expect(d.antes.mock.calls.length + d.mira.mock.calls.length).toBe(preguntas);
    expect(localStorage.length).toBe(0);
  });

  it("guarda el número y la hora, y nada más", async () => {
    const d = deps({ compra: [{ estado: "incierto" }] });
    d.mira.mockResolvedValue(CORTE);
    await abrir(d);
    expect(Object.entries(localStorage)).toEqual([["tinkazo.pago-compra.tk:o:7KQ2M9XA", String(AHORA / 1000 + 360)]]);
  });

  it("pedirlo dos veces pregunta en el acto las dos, y sigue mirando una sola vez. Una orden que no es de esta persona se deja", async () => {
    marcar();
    const d = deps();
    d.antes.mockResolvedValue(SIN_PAGAR);
    d.mira.mockResolvedValue(SIN_PAGAR);
    void mirarDeFondo(d);
    void mirarDeFondo(d);
    await pasa();
    expect(d.antes.mock.calls.length + d.mira.mock.calls.length).toBe(2);
    const AJENA: ResultadoDeAlta<never> = { ok: false, clave: "pagoErrOrden", vars: {}, motivo: "orden", estado: 404 };
    d.antes.mockResolvedValue(AJENA);
    d.mira.mockResolvedValue(AJENA);
    await pasa(3 * MIRAR_CADA_MS);
    expect(d.antes.mock.calls.length + d.mira.mock.calls.length).toBe(3);
    expect(d.alListo).not.toHaveBeenCalled();
  });
});

describe("una orden que ya tenía una parte pagada", () => {
  const PARTE: ResultadoDeAlta<PagoDeOrden> = { ok: true, datos: { pagada: false, recibido: "1", total: "2.45", minimo: "2.3275" } };

  it("dice cuánto falta y para cuántos, y con otro toque paga justo eso", async () => {
    const d = deps({ ventana: false });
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
    await pasa(17 * 60_000);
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
    await pasa(15 * 60_000);
    expect(dice()).toContain("en camino");
    await pasa(2 * 60_000);
    // El número y el monto, a la vista: sirven aunque no se abra ningún correo.
    expect(dice()).toBe("No pudimos confirmar tu pago Compra 7KQ2M9XA, US$ 2,45. Si salió de Mis dólares, escribinos a hola@tinkazo.app.");
    expect(boton()?.textContent).toBe("Escribirnos");
    // Al cerrarla no queda nada: la hoja vuelve a abrirse normal.
    cerrar();
    expect(comprasEnCamino()).toEqual([]);
  });

  it("Escribirnos abre el correo con el número de la compra y el monto ya puestos", async () => {
    let carta: URL | null = null;
    const clic = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      carta = new URL(this.href);
    });
    const d = deps({ compra: [{ estado: "incierto" }] });
    d.mira.mockResolvedValue(CERRADA);
    await abrir(d);
    await pasa(17 * 60_000);
    boton()?.click();
    clic.mockRestore();
    const abierta = carta as URL | null;
    expect([abierta?.protocol, abierta?.pathname]).toEqual(["mailto:", "hola@tinkazo.app"]);
    expect(abierta?.searchParams.get("subject")).toBe("Mi compra 7KQ2M9XA");
    expect(abierta?.searchParams.get("body")).toBe("Hola. Pagué US$ 2,45 por 5 sorteos y no los veo en mi cuenta.");
    expect(dice()).toContain("hola@tinkazo.app");
  });

  it("si la red dijo que entró y el servidor no lo ve, nunca dice que no salió. Una consulta sin respuesta no cambia nada", async () => {
    const d = deps();
    d.mira.mockResolvedValue(CORTE);
    await abrir(d);
    await pasa(48 * 3_600_000);
    expect(dice()).toBe("Tu pago llegó Lo estamos sumando a tu cuenta.");
    d.mira.mockResolvedValue(SIN_PAGAR);
    await pasa(MIRAR_CADA_MS);
    expect(dice()).toContain("No pudimos confirmar tu pago");
  });
});

describe("si el navegador no deja guardar", () => {
  it("un pago en el aire no se da por caído con la ventana abierta", async () => {
    const lleno = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("lleno");
    });
    try {
      const d = deps({ pago: [SIN_PAGAR, SIN_PAGAR, PAGADA] });
      d.comprar.mockResolvedValue({ estado: "incierto" });
      await abrir(d);
      expect(dice()).toContain("Tu pago está en camino");
      await pasa(2 * MIRAR_CADA_MS);
      expect(dice()).toContain("Listo");
    } finally {
      lleno.mockRestore();
    }
  });
});

describe("lo que puede salir mal", () => {
  const NADA = /No se cobró nada|no se cobró/;
  it.each([
    [{ que: "cerrada" }, "Se cerró Google", true, "Pagar US$ 2,45 con Google"],
    [{ que: "bloqueada" }, "No se abrió Google", true, "Pagar US$ 2,45 con Google"],
    [{ que: "otra" }, "Esa es otra cuenta", true, "Pagar US$ 2,45 con Google"],
    [{ que: "elegir" }, "Confirmá que sos vos", true, "Pagar US$ 2,45 con Google"],
    [{ que: "sin-red" }, "No hubo respuesta", false, "Pagar US$ 2,45"],
    [{ que: "ocupada" }, "Tu cuenta está en uso", true, "Pagar US$ 2,45 con Google"],
  ] as [AlAbrirLaCuenta, string, boolean, string][])("con Google (%o): dice qué pasó, y el botón que termina la compra dice cuánto se paga", async (r, titulo, ventana, texto) => {
    const d = deps({ cuenta: [r], ventana });
    await abrir(d);
    expect(dice()).toContain(titulo);
    expect(dice()).toMatch(NADA);
    expect(boton()?.textContent).toBe(texto);
    expect(dice().includes("ana@example.org")).toBe(ventana);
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
    if (accion === "pagar") expect(boton()?.textContent).toBe("Pagar US$ 2,45 con Google");
    // El botón abre Google: en el segundo intento también se dice con qué cuenta.
    if (accion === "pagar") expect(dice()).toContain("Elegí ana@example.org");
    expect(localStorage.length).toBe(0);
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

  it("la orden que quedó abierta antes de que subiera el precio se paga al suyo, sin dar vueltas en El precio cambió", async () => {
    const d = deps();
    d.orden.mockResolvedValue({ ok: true, datos: { ...ORDEN(), usdc: "2.00" } });
    await abrir(d);
    expect(d.comprar.mock.calls[0]).toEqual(["AAAA", { cuenta: G, destino: G, monto: "2.00", nota: "tk:o:7KQ2M9XA" }]);
    expect(dice()).toContain("Listo");
  });

  it("nunca paga más de lo que decía el botón: si la de antes venció y la nueva sale más, se vuelve a elegir", async () => {
    const d = deps({ compra: [{ estado: "no-salio", motivo: "vencio" }] });
    d.orden.mockResolvedValueOnce({ ok: true, datos: { ...ORDEN(), usdc: "2.00" } });
    await abrir(d);
    expect(boton()?.textContent).toBe("Pagar US$ 2,00 con Google");
    boton()?.click();
    await pasa();
    expect(dice()).toContain("El precio cambió");
    expect(d.comprar).toHaveBeenCalledTimes(1);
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
