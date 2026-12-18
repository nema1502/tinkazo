import { describe, expect, it, vi } from "vitest";
import { CABECERA_CASO, crearPorteroFalso } from "../../scripts/lib/portero-falso.mjs";
import { loCompradoConLaSesion } from "./comprado";
import type { RutaLlave } from "./contrato-portero";
import { TOPE_DE_LA_PREGUNTA_MS, crearClientePortero } from "./portero-llave";

/**
 * El cupón y la compra con la llave en el sitio (#552), contra el portero de mentira: lo que contestan las rutas 11 a 14 sale con
 * la forma de las pantallas de la cuenta de Google (`alta-api.ts`), con las mismas claves de texto, y la sesión del portero va
 * en cada pedido. Sin sesión no se pide nada, y una que el portero ya no acepta se olvida.
 */

const BASE = "http://127.0.0.1:8793";
const SITIO = "http://localhost:4173";
const AHORA = 1_800_000_000_000;
const SESION = `tk1.x.${"y".repeat(43)}`;

function fetchDelFalso(guion: Partial<Record<RutaLlave, string[]>> = {}, o: { sinLoComprado?: boolean } = {}) {
  const falso = crearPorteroFalso({ ahora: () => AHORA, ...o });
  const pedidos: Array<{ ruta: string; cuerpo: unknown; autorizacion: string | null }> = [];
  const f = (async (entrada: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(entrada));
    const ruta = url.pathname.slice("/v1/llave/".length) as RutaLlave;
    const caso = guion[ruta]?.shift() ?? "ok";
    const cabeceras = new Headers(init?.headers);
    pedidos.push({ ruta, cuerpo: typeof init?.body === "string" ? JSON.parse(init.body) : null, autorizacion: cabeceras.get("Authorization") });
    if (caso === "corte") throw new TypeError("fetch failed");
    cabeceras.set("Origin", SITIO);
    if (caso !== "ok") cabeceras.set(CABECERA_CASO, caso);
    return falso.atender(new Request(url, { method: init?.method ?? "GET", headers: cabeceras, ...(init?.body ? { body: init.body as string } : {}) }));
  }) as typeof fetch;
  return { f, pedidos };
}

function montar(guion: Partial<Record<RutaLlave, string[]>> = {}, sesion: string | null = SESION) {
  const { f, pedidos } = fetchDelFalso(guion);
  const olvidar = vi.fn();
  const llave = loCompradoConLaSesion(crearClientePortero({ base: BASE, fetch: f }), { sesion: async () => sesion, olvidar, idioma: () => "es", ahora: () => AHORA });
  return { llave, pedidos, olvidar };
}

describe("el cupón con la llave", () => {
  it("canjea con la sesión del portero y contesta como el canje de siempre, listo para sellar", async () => {
    const e = montar();
    const r = await e.llave.canjear("ABCDEFGHJKMN");
    expect(r).toEqual({ ok: true, datos: { ok: true, repetido: false, sorteosSumados: 3, sorteos: { quedan: 6, proximoVence: { fecha: AHORA + 60 * 86_400_000, cuantos: 3 } }, sigue: "lista" } });
    expect(e.pedidos).toEqual([{ ruta: "cupon", cuerpo: { cupon: "ABCDEFGHJKMN" }, autorizacion: `Bearer ${SESION}` }]);
    expect(await montar({ cupon: ["repetido"] }).llave.canjear("ABCDEFGHJKMN")).toMatchObject({ ok: true, datos: { repetido: true, sorteosSumados: 0 } });
  });

  it("cada no del cupón se dice con el texto de siempre, salvo el lote ya usado, que no dice en qué cuenta están sus sorteos", async () => {
    const casos: Array<[string, string, Record<string, string>?]> = [
      ["cupon-no-existe", "altaErrNoExiste"],
      ["cupon-anulado", "altaErrAnulado"],
      ["cupon-usado", "altaErrUsado"],
      // Con la llave, quien lo usó puede haber sido la misma persona con su cuenta de Google: sus sorteos no están acá.
      ["lote-usado", "altaErrLoteLlave"],
      ["forma", "altaErrForma"],
      ["cupon-vencido", "altaErrVencido", { fecha: expect.any(String) as unknown as string }],
      ["intentos", "altaErrIntentos", { min: "60" }],
      ["apagado:config", "altaErrServicio"],
      ["apagado:pausa", "altaErrServicio"],
      ["interno", "altaErrServicio"],
    ];
    for (const [caso, clave, vars] of casos) {
      const r = await montar({ cupon: [caso] }).llave.canjear("ABCDEFGHJKMN");
      expect(r, caso).toMatchObject({ ok: false, clave, ...(vars ? { vars } : {}) });
    }
  });

  it("sin sesión no pide nada y dice que hay que entrar; una sesión que el portero ya no acepta se olvida", async () => {
    const sin = montar({}, null);
    expect(await sin.llave.canjear("ABCDEFGHJKMN")).toMatchObject({ ok: false, clave: "clErrSesion", motivo: "sin-token" });
    expect(sin.pedidos).toEqual([]);
    const vencida = montar({ cupon: ["sesion:vencida"] });
    expect(await vencida.llave.canjear("ABCDEFGHJKMN")).toMatchObject({ ok: false, clave: "clErrSesion", motivo: "sesion" });
    expect(vencida.olvidar).toHaveBeenCalledWith(SESION);
  });

  it("un corte o algo que no es del contrato es que no se pudo, sin decir nada del cupón", async () => {
    expect(await montar({ cupon: ["corte"] }).llave.canjear("ABCDEFGHJKMN")).toMatchObject({ ok: false, clave: "altaErrServicio", motivo: "sin-red" });
  });
});

describe("la orden y el pago con la llave", () => {
  it("la orden se comprueba como la de siempre: la nota, su número y el enlace que cuadra", async () => {
    const e = montar();
    const r = await e.llave.orden("p10");
    expect(r).toMatchObject({ ok: true, datos: { id: "ABCD2345", producto: "p10", usdc: "5", sorteos: 10, nota: "tk:o:ABCD2345" } });
    expect(e.pedidos[0]).toEqual({ ruta: "orden", cuerpo: { producto: "p10" }, autorizacion: `Bearer ${SESION}` });
    const unidad = montar();
    expect(await unidad.llave.orden("sorteo", 4)).toMatchObject({ ok: true, datos: { producto: "sorteo", usdc: "2", sorteos: 4 } });
    expect(unidad.pedidos[0]?.cuerpo).toEqual({ producto: "sorteo", cantidad: 4 });
  });

  it("lo que no se vende ahora, por la llave o por la venta, dice que ese paquete no está a la venta", async () => {
    for (const [caso, clave] of [
      ["bolsa", "pagoNoALaVenta"],
      ["apagado:pausa", "pagoNoALaVenta"],
      ["fuera-del-piloto", "pagoNoALaVenta"],
      ["producto", "pagoNoALaVenta"],
      ["venta-pausada", "pagoPausado"],
      ["forma", "altaErrServicio"],
    ]) {
      expect(await montar({ orden: [caso as string] }).llave.orden("p10"), caso).toMatchObject({ ok: false, clave });
    }
  });

  it("el pago: pagada con los sorteos y lista para sellar, o lo que llegó; y sus noes", async () => {
    expect(await montar().llave.pago("ABCD2345")).toEqual({ ok: true, datos: { pagada: true, sorteos: { quedan: 13, proximoVence: { fecha: AHORA + 60 * 86_400_000, cuantos: 3 } }, sigue: "lista" } });
    expect(await montar({ pago: ["pendiente"] }).llave.pago("ABCD2345")).toEqual({ ok: true, datos: { pagada: false, recibido: "0", total: "5", minimo: "4.75" } });
    for (const [caso, clave] of [
      ["orden", "pagoErrOrden"],
      ["orden-cerrada", "pagoErrOrden"],
      ["red:rpc-corte", "pagoErrRed"],
      ["apagado:config", "pagoErrRed"],
    ]) {
      expect(await montar({ pago: [caso as string] }).llave.pago("ABCD2345"), caso).toMatchObject({ ok: false, clave });
    }
  });
});

describe("si el portero tiene el cupón y la compra con la llave", () => {
  it("lo que atiende hoy, con un GET sin sesión; nada con el de antes, y no se sabe si no contesta", async () => {
    const hoy = fetchDelFalso();
    expect(await crearClientePortero({ base: BASE, fetch: hoy.f }).conoceLoComprado()).toEqual({ cupon: true, venta: true });
    // Se pregunta sin sesión y sin cuerpo: no lee ni escribe nada de nadie.
    expect(hoy.pedidos).toEqual([{ ruta: "comprado", cuerpo: null, autorizacion: null }]);
    // El portero que junta en una bolsa lo de la llave y lo de la cuenta del proveedor lo dice (#570); el de antes, no.
    const conBolsa = fetchDelFalso({ comprado: ["bolsa"] });
    expect(await crearClientePortero({ base: BASE, fetch: conBolsa.f }).conoceLoComprado()).toEqual({ cupon: true, venta: true, bolsa: true });
    const soloCupon = fetchDelFalso({ comprado: ["solo-cupon"] });
    expect(await crearClientePortero({ base: BASE, fetch: soloCupon.f }).conoceLoComprado()).toEqual({ cupon: true, venta: false });
    // Sin los cupones ni los pagos en el portero (fuera de la red principal, sin las altas): nada, aunque la ruta exista.
    const nada = fetchDelFalso({ comprado: ["nada"] });
    expect(await crearClientePortero({ base: BASE, fetch: nada.f }).conoceLoComprado()).toEqual({ cupon: false, venta: false });
    const antes = fetchDelFalso({}, { sinLoComprado: true });
    expect(await crearClientePortero({ base: BASE, fetch: antes.f }).conoceLoComprado()).toEqual({ cupon: false, venta: false });
    for (const caso of ["corte", "interno", "apagado:tablas-llave"]) {
      const f = fetchDelFalso({ comprado: [caso] });
      expect(await crearClientePortero({ base: BASE, fetch: f.f }).conoceLoComprado(), caso).toBe("no-se-sabe");
    }
  });

  it("con la llave apagada en el portero, la ruta no existe: nada", async () => {
    const apagado = crearPorteroFalso({ ahora: () => AHORA, apagado: true });
    const f = (async (entrada: RequestInfo | URL, init?: RequestInit) => {
      const cabeceras = new Headers(init?.headers);
      cabeceras.set("Origin", SITIO);
      return apagado.atender(new Request(String(entrada), { method: init?.method ?? "GET", headers: cabeceras, ...(init?.body ? { body: init.body as string } : {}) }));
    }) as typeof fetch;
    expect(await crearClientePortero({ base: BASE, fetch: f }).conoceLoComprado()).toEqual({ cupon: false, venta: false });
  });

  it("la pregunta tiene su propio tope corto: un portero que no contesta no hace esperar los 25 segundos de las demás rutas", async () => {
    const colgado = (async (_e: RequestInfo | URL, init?: RequestInit) =>
      new Promise<Response>((_listo, fallar) => init?.signal?.addEventListener("abort", () => fallar(new DOMException("tope", "AbortError"))))) as typeof fetch;
    const desde = Date.now();
    expect(await crearClientePortero({ base: BASE, fetch: colgado }).conoceLoComprado(60)).toBe("no-se-sabe");
    expect(Date.now() - desde).toBeLessThan(5_000);
    expect(TOPE_DE_LA_PREGUNTA_MS).toBeLessThanOrEqual(3_000);
  });
});

describe("el portero de mentira vende como el de verdad", () => {
  it("el primer paquete y lo que no se vende son producto, y la cantidad va solo con el de por unidad", async () => {
    for (const [producto, cantidad, estado, motivo] of [
      ["alta", undefined, 400, "producto"],
      ["p20", undefined, 400, "producto"],
      ["p10", 3, 400, "forma"],
      ["sorteo", undefined, 400, "forma"],
    ] as const) {
      const falso = crearPorteroFalso({ ahora: () => AHORA });
      const cuerpo = cantidad === undefined ? { producto } : { producto, cantidad };
      const r = await falso.atender(new Request(`${BASE}/v1/llave/orden`, { method: "POST", headers: { Origin: SITIO, Authorization: `Bearer ${SESION}`, "Content-Type": "application/json" }, body: JSON.stringify(cuerpo) }));
      expect({ estado: r.status, cuerpo: await r.json() }, producto).toEqual({ estado, cuerpo: { motivo } });
    }
  });
});
