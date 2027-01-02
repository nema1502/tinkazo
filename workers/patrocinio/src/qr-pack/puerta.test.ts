import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { CAJA } from "../../../../src/cuenta-para-pagar/red";
import type { PorFirmar } from "../../../../src/cuenta-para-pagar/contrato";
import { leerConfig } from "../config";
import { PorIp } from "../por-ip";
import { atenderAlta } from "../rutas-altas";
import { leerConfigQrPack } from "./config-qr-pack";
import { CUENTA_COBRO, ENV_PACKS, IP, LLAVE_COBRO, MIN, PACKS_DE_PRUEBA, cuerpoDe, montarPacks, sesionDe } from "./montaje-prueba";
import { ProveedorQr, leerOrden, unidades } from "./proveedor";
import type { OfertaDePacks } from "./venta";

/** La configuración, la firma de los avisos y las rutas de la venta con QR. */

const SITIO = "https://tinkazo.app";
const BASE = "https://pm.tinkazo.app";
const delPortero = (packs = PACKS_DE_PRUEBA) => {
  const c = leerConfig({ RED: "mainnet", ALTAS: "1", POLLAR_APP_ID: "app", EVENTO_CUENTA_UNO: "1", PACKS: packs });
  return { ...c, llave: { ...c.llave, activa: true } };
};
const cfg = delPortero();
const PERSONA = `v1:${"a".repeat(64)}`;

describe("la configuración", () => {
  it("con todo bien escrito está lista, con los montos en millonésimas", () => {
    const c = leerConfigQrPack(ENV_PACKS, cfg);
    expect(c).toMatchObject({ activa: true, mira: true, falta: [], semana: 900_000_000, personaSemana: 100_000_000, primeraHasta: 20_000_000, entregaMano: 0, firma: "antes", piloto: "todos", cobro: CUENTA_COBRO.toLowerCase() });
    expect(c.precios[0]).toEqual({ id: "eventos10", centavos: 5_000, minimo: 4_000_000 });
  });

  it("la huella va después si nadie dice otra cosa", () => {
    expect(leerConfigQrPack({ ...ENV_PACKS, PACKS_QR_FIRMA: "" }, cfg)).toMatchObject({ activa: true, firma: "despues" });
  });

  it("varios packs, cada uno con su precio. Lo que llega puede pasar por poco del precio en dólares", () => {
    const tres = delPortero("eventos2:1:2:8:0,eventos5:2:5:20:0,eventos9:3:9:30:0");
    const env = { ...ENV_PACKS, PACKS_XLM_GUARDAR: "eventos2:1,eventos5:2,eventos9:3" };
    const c = leerConfigQrPack({ ...env, PACKS_QR_PRECIOS: "eventos2:14:1.1,eventos5:25:1.9,eventos9:36:2.8" }, tres);
    expect([c.activa, c.precios.map((p) => p.centavos)]).toEqual([true, [1_400, 2_500, 3_600]]);
    expect(leerConfigQrPack({ ...env, PACKS_QR_PRECIOS: "eventos2:14:1.3" }, tres).falta).toContain("precios");
  });

  it("nace cerrada, y sin un 1 exacto no se abre", () => {
    for (const v of ["", "0", "si", "true", "1 "]) expect(leerConfigQrPack({ ...ENV_PACKS, PACKS_QR: v }, cfg)).toMatchObject({ activa: false, mira: true, falta: [] });
    expect(leerConfigQrPack({}, cfg)).toMatchObject({ activa: false, mira: false, falta: [] });
  });

  it.each([
    ["llave", { PACKS_QR_LLAVE: "" }],
    ["nombre", { PACKS_QR_NOMBRE: "" }],
    ["nombre", { PACKS_QR_NOMBRE: "con espacio" }],
    ["cuenta-cobro", { PACKS_QR_CUENTA_COBRO: "" }],
    ["cuenta-cobro", { PACKS_QR_CUENTA_COBRO: CUENTA_COBRO.toLowerCase() }],
    ["cuenta-cobro", { PACKS_QR_CUENTA_COBRO: CAJA }],
    ["llave-cobro", { PACKS_QR_LLAVE_COBRO: "" }],
    ["llave-cobro", { PACKS_QR_LLAVE_COBRO: LLAVE_COBRO.replace("0b", "0c") }],
    ["aviso-secreto", { PACKS_QR_AVISO_SECRETO: "otra-cosa" }],
    ["precios", { PACKS_QR_PRECIOS: "" }],
    ["precios", { PACKS_QR_PRECIOS: "eventos10:50" }],
    ["precios", { PACKS_QR_PRECIOS: "eventos5:30:2" }],
    ["precios", { PACKS_QR_PRECIOS: "eventos10:50,00:4" }],
    ["precios", { PACKS_QR_PRECIOS: "eventos10:50:40.0" }],
    ["piloto", { PACKS_QR_PILOTO: "" }],
    ["piloto", { PACKS_QR_PILOTO: "Todos" }],
    ["piloto", { PACKS_QR_PILOTO: `todos,${PERSONA}` }],
    ["firma", { PACKS_QR_FIRMA: "nunca" }],
    ["guardar", { PACKS_XLM_GUARDAR: "" }],
    ["guardar", { PACKS_XLM_GUARDAR: "eventos10:5" }],
    ["guardar", { PACKS_XLM_GUARDAR: "eventos4:2,eventos10:0,eventos25:11,eventos60:20" }],
    ["semana", { PACKS_QR_SEMANA: "1.000" }],
    ["semana", { PACKS_QR_SEMANA: "0" }],
    ["persona-semana", { PACKS_QR_PERSONA_SEMANA: "mucho" }],
    ["primera-hasta", { PACKS_QR_PRIMERA_HASTA: "0" }],
    ["entrega-mano", { PACKS_QR_ENTREGA_MANO: "-1" }],
  ])("con %s mal escrito queda cerrada entera", (falta, env) => {
    const c = leerConfigQrPack({ ...ENV_PACKS, ...env }, cfg);
    expect(c.activa).toBe(false);
    expect(c.falta).toContain(falta);
  });

  it("el piloto es de personas que entraron con su huella", () => {
    expect(leerConfigQrPack({ ...ENV_PACKS, PACKS_QR_PILOTO: PERSONA }, cfg)).toMatchObject({ activa: true, piloto: new Set([PERSONA]) });
  });

  it("sin packs, sin la huella prendida o fuera de la red principal, tampoco", () => {
    expect(leerConfigQrPack(ENV_PACKS, { ...cfg, packs: [] })).toMatchObject({ activa: false, mira: true });
    expect(leerConfigQrPack(ENV_PACKS, { ...cfg, red: "testnet" })).toMatchObject({ activa: false, mira: false });
    expect(leerConfigQrPack(ENV_PACKS, leerConfig({ RED: "mainnet", ALTAS: "1", EVENTO_CUENTA_UNO: "1", PACKS: PACKS_DE_PRUEBA }))).toMatchObject({ activa: false, mira: false });
  });

  it("sin su llave no usa la de las altas", () => {
    const conLaOtra = { ...ENV_PACKS, PACKS_QR_LLAVE: "", POLLAR_SECRETO: "la-llave-de-las-altas-0000" };
    expect(leerConfigQrPack(conLaOtra, cfg)).toMatchObject({ activa: false, secreto: "" });
  });
});

describe("ninguna cuenta nuestra se enlaza en el proveedor", () => {
  const armar = () => {
    const pedidos: string[] = [];
    const p = new ProveedorQr({ secreto: ENV_PACKS.PACKS_QR_LLAVE, cobro: CUENTA_COBRO, reloj: () => 0, fetch: async (u) => (pedidos.push(u), new Response("{}")) });
    return { p, pedidos };
  };
  const pub = `0x${"11".repeat(64)}`;

  it.each([
    ["la caja", CAJA],
    ["la caja en minúsculas", CAJA.toLowerCase()],
    ["la que cobra", CUENTA_COBRO],
    ["una que no sale de las huellas de esa persona", "0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed"],
  ])("%s: nunca sale el pedido", async (_que, cuenta) => {
    const { p, pedidos } = armar();
    expect(await p.enlazar("prueba_x", cuenta, [pub])).toMatchObject({ ok: false, motivo: "no" });
    expect(await p.enlazar("prueba_x", cuenta, [])).toMatchObject({ ok: false, motivo: "no" });
    expect(pedidos).toEqual([]);
  });

  it("no hay otra forma de enlazar una cuenta, ni una variable con una cuenta nuestra que reciba", () => {
    const src = new URL("../", import.meta.url);
    const codigo = readdirSync(src, { recursive: true, encoding: "utf8" })
      .map((f) => f.replace(/\\/g, "/"))
      .filter((f) => f.endsWith(".ts") && !/\.test\.ts$|prueba\.ts$|falso\.ts$/.test(f))
      .map((f) => ({ f, texto: readFileSync(new URL(f, src), "utf8") }));
    expect(codigo.filter((x) => x.texto.includes("customers/wallets")).map((x) => x.f)).toEqual(["qr-pack/proveedor.ts"]);
    expect(codigo.filter((x) => /PACKS_QR_CAJA/.test(x.texto)).map((x) => x.f)).toEqual([]);
  });
});

describe("el aviso firmado del proveedor", () => {
  const listo = async () => {
    const m = montarPacks();
    m.persona("ana");
    await m.comprar("ana");
    m.pagar();
    return m;
  };

  it("con su firma lee la orden, la deja como vista y guarda la prueba: el pack lo da la red", async () => {
    const m = await listo();
    const r = await m.ruta(await m.proveedor.aviso(m.proveedor.ultima()));
    expect([r?.status, await r?.json()]).toEqual([200, { ok: true }]);
    expect(m.tiene("ana")).toBe(0);
    expect(m.sql.exec("SELECT estado FROM qr_compras").toArray()).toEqual([{ estado: "visto" }]);
    const pruebas = m.sql.exec("SELECT que, texto FROM qr_pruebas ORDER BY id").toArray() as Array<{ que: string; texto: string }>;
    expect(pruebas.map((p) => p.que)).toEqual(["aviso", "lectura"]);
    expect(JSON.parse(pruebas[1]?.texto ?? "{}")).toMatchObject({ leg: { status: "COMPLETED", paymentStatus: "received" } });
    await m.pasan(MIN);
    expect(m.tiene("ana")).toBe(10);
  });

  it("falso, viejo o firmado con otro secreto: 401, y no le pregunta nada a nadie", async () => {
    const m = await listo();
    const o = m.proveedor.ultima();
    const antes = m.proveedor.pedidos.length;
    const otro = `whsec_${btoa("otro secreto de mentira, bien largo")}`;
    const cambiado = await m.proveedor.aviso(o);
    for (const req of [await m.proveedor.aviso(o, { secreto: otro }), await m.proveedor.aviso(o, { hora: m.hora() - 6 * MIN }), await m.proveedor.aviso(o, { hora: m.hora() + 6 * MIN }), new Request(cambiado.url, { method: "POST", headers: cambiado.headers, body: `${await cambiado.text()} ` }), new Request(cambiado.url, { method: "POST", body: "{}" })])
      expect((await m.ruta(req))?.status).toBe(401);
    expect(m.proveedor.pedidos.length).toBe(antes);
    expect(m.tiene("ana")).toBe(0);
  });

  it("nunca alcanza solo: dice que se completó y la orden dice que no", async () => {
    const m = montarPacks();
    m.persona("ana");
    await m.comprar("ana");
    const o = m.proveedor.ultima();
    await m.ruta(await m.proveedor.aviso({ ...o, state: "completed", version: 9 }));
    expect(m.tiene("ana")).toBe(0);
  });

  it("repetido o desordenado: no se vuelve a leer y no da dos", async () => {
    const m = await listo();
    const o = m.proveedor.ultima();
    await m.ruta(await m.proveedor.aviso(o, { version: 5 }));
    const antes = m.proveedor.cuantos("leer");
    for (const version of [5, 3, 1]) expect(await (await m.ruta(await m.proveedor.aviso(o, { version })))?.json()).toEqual({ ok: true, repetido: true });
    expect(m.proveedor.cuantos("leer")).toBe(antes);
  });

  it("sin poder leer la orden contesta 503 para que insista, y no da por visto ese cambio", async () => {
    const m = await listo();
    m.proveedor.falla = { leer: "corte" };
    expect((await m.ruta(await m.proveedor.aviso(m.proveedor.ultima())))?.status).toBe(503);
    m.proveedor.falla = {};
    expect((await m.ruta(await m.proveedor.aviso(m.proveedor.ultima())))?.status).toBe(200);
  });

  it("de otra orden, o de otra cosa: se contesta bien y no se hace nada", async () => {
    const m = await listo();
    const o = m.proveedor.ultima();
    for (const req of [await m.proveedor.aviso({ ...o, id: "ord_de_otro_uso" }), await m.proveedor.aviso(o, { type: "webhook.test" })])
      expect(await (await m.ruta(req))?.json()).toEqual({ ok: true, ignorado: true });
  });
});

describe("las rutas", () => {
  const pedir = (ruta: string, init: RequestInit = {}) => new Request(`${BASE}${ruta}`, { ...init, headers: { Origin: SITIO, "CF-Connecting-IP": IP, ...(init.headers as Record<string, string>) } });

  it("sin configurar no existen: el pedido sigue de largo", async () => {
    const m = montarPacks();
    for (const r of ["/v1/packs/qr/estado", "/v1/packs/qr/aviso", "/v1/packs/cuenta", "/v1/admin/packs-qr"]) expect(await m.ruta(pedir(r), { PACKS_QR_LLAVE: "" })).toBeNull();
    expect(await m.ruta(pedir("/v1/packs/qr/empezar"))).toBeNull();
    expect(await m.ruta(pedir("/v1/otra-cosa"))).toBeNull();
  });

  it("preparar, firmar y estado, con la sesión en la cabecera", async () => {
    const m = montarPacks();
    m.persona("ana");
    const auth = { Authorization: `Bearer ${sesionDe("ana")}` };
    const post = (ruta: string, cuerpo: unknown) => m.ruta(pedir(ruta, { method: "POST", headers: auth, body: JSON.stringify(cuerpo) }));
    const r = await post("/v1/packs/qr/preparar", { producto: "eventos10" });
    expect([r?.status, r?.headers.get("Access-Control-Allow-Origin"), r?.headers.get("Cache-Control")]).toEqual([200, SITIO, "no-store"]);
    const p = (await r?.json()) as PorFirmar;
    const firmada = await post("/v1/packs/qr/firmar", m.huella("ana", p));
    expect((await firmada?.json()) as object).toMatchObject({ estado: "esperando", orden: p.orden });
    expect(((await (await m.ruta(pedir(`/v1/packs/qr/estado?orden=${p.orden}`, { headers: auth })))?.json()) as { estado: string }).estado).toBe("esperando");
    expect(await (await m.ruta(pedir("/v1/packs/cuenta", { headers: auth })))?.json()).toEqual({ hay: false, saldo: 0, usd: "0", alcanza: [], espera: null, salida: null });
    expect(((await (await post("/v1/packs/sacar/preparar", { destino: "x" }))?.json()) as { motivo: string }).motivo).toBe("destino");
    expect((await post("/v1/packs/sacar/firmar", {}))?.status).toBe(400);
  });

  it("frena el método, el origen y el cuerpo que no van", async () => {
    const m = montarPacks();
    expect((await m.ruta(pedir("/v1/packs/qr/preparar")))?.status).toBe(405);
    expect((await m.ruta(pedir("/v1/packs/qr/preparar", { method: "POST", headers: { Origin: "https://otro.example.org" } })))?.status).toBe(403);
    expect((await m.ruta(pedir("/v1/packs/qr/preparar", { method: "POST", body: "[" })))?.status).toBe(400);
    expect((await m.ruta(pedir("/v1/packs/qr/preparar", { method: "OPTIONS" })))?.status).toBe(204);
  });

  it("la administración pide su clave", async () => {
    const m = montarPacks();
    expect((await m.ruta(pedir("/v1/admin/packs-qr")))?.status).toBe(401);
    expect((await m.ruta(pedir("/v1/admin/packs-qr", { headers: { Authorization: `Bearer ${m.clave}` } })))?.status).toBe(200);
  });
});

describe("la lista de precios que ya lee el sitio", () => {
  const nada = async () => ({ estado: 500, cuerpo: {} });
  const lista = async (c: typeof cfg, oferta?: (token: string | null) => Promise<OfertaDePacks>, token?: string) => {
    const r = await atenderAlta(new Request(`${BASE}/v1/alta/precios`, { headers: { Origin: SITIO, ...(token ? { Authorization: `Bearer ${token}` } : {}) } }), c, nada, new PorIp(), nada, nada, undefined, undefined, oferta);
    return { cuerpo: (await r?.json()) as Record<string, unknown>, cache: r?.headers.get("Cache-Control") };
  };

  it("trae los packs, y los bolivianos solo con el QR abierto para quien pregunta", async () => {
    const m = montarPacks();
    m.persona("ana");
    const oferta = (t: string | null) => m.esta.venta.oferta(t, IP);
    const pack = { id: "eventos10", eventos: 10, sorteos: 40, dias: 0, usdc: "4.49" };
    const abierta = await lista(cfg, oferta);
    expect([abierta.cache, abierta.cuerpo.qr, (abierta.cuerpo.packs as object[])[1]]).toEqual(["public, max-age=60", { abierto: true }, { ...pack, bs: "50" }]);
    expect(await lista(cfg, oferta, sesionDe("ana"))).toMatchObject({ cuerpo: { tuyos: [], qr: { abierto: true } }, cache: "private, no-store" });
    // Cerrada porque todavía no se pudo leer algo: nadie la guarda.
    const sinLeer = await lista(cfg, async () => ({ qr: { abierto: false, motivo: "proveedor" }, bs: {}, tuyos: null, sinLeer: true }));
    expect([sinLeer.cache, "sinLeer" in sinLeer.cuerpo]).toEqual(["private, no-store", false]);
    m.cupos.fijarAjuste("venta_pausada", "1", m.hora());
    const cerrada = (await lista(cfg, oferta)).cuerpo;
    expect((cerrada.packs as object[])[1]).toEqual(pack);
    expect(cerrada.qr).toEqual({ abierto: false, motivo: "venta-pausada" });
  });

  /** Un pedido como llega de la red, con lo que ella dice de la conexión. */
  const paraPagar = async (cf: unknown, oferta?: (token: string | null) => Promise<OfertaDePacks>, ruta = "/v1/alta/precios?pagar=1") => {
    const req = Object.assign(new Request(`${BASE}${ruta}`, { headers: { Origin: SITIO } }), cf === undefined ? {} : { cf });
    const r = await atenderAlta(req, cfg, nada, new PorIp(), nada, nada, undefined, undefined, oferta ?? (async () => ({ qr: { abierto: true }, bs: { eventos10: "50" }, tuyos: null })));
    return { cuerpo: (await r?.json()) as Record<string, unknown>, cache: r?.headers.get("Cache-Control"), texto: r };
  };

  it("para pagar dice las formas y desde qué país se conecta, y esa respuesta nunca queda en el camino", async () => {
    const r = await paraPagar({ country: "BO" });
    expect(r.cache).toBe("private, no-store");
    expect(r.cuerpo).toMatchObject({
      formas: [
        { id: "qr-bo", pais: "BO", moneda: "BOB", abierta: true },
        { id: "pix", pais: "BR", moneda: "BRL", abierta: false },
        { id: "dolares", pais: null, moneda: "USD", abierta: false },
      ],
      desde: "BO",
    });
    for (const cf of [{ country: "XX" }, { country: "T1" }, { country: "bo" }, { country: 7 }, { country: "" }, {}, undefined]) expect((await paraPagar(cf)).cuerpo.desde, JSON.stringify(cf)).toBeNull();
  });

  it("una forma cerrada por un rato dice que vuelve. Apagada, o afuera del piloto, no", async () => {
    const con = async (motivo: "credito" | "proveedor" | "tope-semanal" | "cambio" | "apagado" | "fuera-del-piloto" | "venta-pausada") => ((await paraPagar({ country: "BO" }, async () => ({ qr: { abierto: false, motivo }, bs: {}, tuyos: null }))).cuerpo.formas as object[])[0];
    for (const m of ["credito", "proveedor", "tope-semanal", "cambio"] as const) expect(await con(m), m).toMatchObject({ abierta: false, vuelve: true });
    for (const m of ["apagado", "fuera-del-piloto", "venta-pausada"] as const) expect(await con(m), m).not.toHaveProperty("vuelve");
  });

  it("sin pedirlo, la respuesta es la de siempre byte por byte, venga de donde venga", async () => {
    const sin = await paraPagar(undefined, undefined, "/v1/alta/precios");
    for (const country of ["BO", "PE"]) expect(await paraPagar({ country }, undefined, "/v1/alta/precios").then((r) => [r.cuerpo, r.cache])).toEqual([sin.cuerpo, sin.cache]);
    expect([sin.cache, "formas" in sin.cuerpo, "desde" in sin.cuerpo]).toEqual(["public, max-age=60", false, false]);
  });

  it("la misma oferta desde diez países: solo cambia el país. Y no queda anotado en ningún lado", async () => {
    const m = montarPacks();
    const consola = vi.spyOn(console, "log").mockImplementation(() => undefined);
    const oferta = (t: string | null) => m.esta.venta.oferta(t, IP);
    const sinDesde = async (country: string) => {
      const { desde, ...resto } = (await paraPagar({ country }, oferta)).cuerpo;
      expect(desde).toBe(country);
      return JSON.stringify(resto);
    };
    const PAISES = ["BO", "PE", "AR", "CL", "BR", "ES", "US", "MX", "JP", "QZ"];
    expect(new Set(await Promise.all(PAISES.map(sinDesde))).size).toBe(1);
    for (let i = 0; i < 1_000; i++) await paraPagar({ country: "QZ" }, oferta);
    const tablas = m.sql.exec("SELECT name FROM sqlite_master WHERE type = 'table'").toArray().map((t) => JSON.stringify(m.sql.exec(`SELECT * FROM "${String(t.name)}"`).toArray()));
    expect([...tablas, JSON.stringify(m.anotado), JSON.stringify(consola.mock.calls)].filter((x) => x.includes("QZ"))).toEqual([]);
    consola.mockRestore();
  });

  it("si el objeto falla, la lista sale igual con el QR cerrado", async () => {
    expect((await lista(cfg, () => Promise.reject(new Error("caido")))).cuerpo.qr).toEqual({ abierto: false, motivo: "apagado" });
  });

  it("sin packs no se le pregunta nada a nadie y la respuesta es la de siempre", async () => {
    const sin = leerConfig({ RED: "mainnet", ALTAS: "1", POLLAR_APP_ID: "app", EVENTO_CUENTA_UNO: "1" });
    const con = await lista(sin, () => Promise.reject(new Error("no")));
    expect(con).toEqual(await lista(sin));
    expect(con.cache).toBe("public, max-age=300");
  });
});

describe("lo que se le entiende al proveedor", () => {
  it("los montos, sin pasar por una cuenta con decimales", () => {
    expect([unidades("4.159733"), unidades("4"), unidades("0.0000001"), unidades("4,1"), unidades(4.1), unidades("-1"), unidades("")]).toEqual([41_597_330, 40_000_000, 1, null, null, null, null]);
  });

  it("una orden sin forma de orden no dice nada", () => {
    for (const x of [null, {}, { id: "ord_1", legs: [] }, { id: "ord_123456", legs: [{ index: 0, status: "OTRA" }] }]) expect(leerOrden(x)).toBeNull();
  });

  it.each([
    ["otro tramo más", (q: Record<string, unknown>) => (q.legs as unknown[]).push({ index: 1, kind: "BRIDGE" })],
    ["lo pagado cae en otra cuenta", (q: Record<string, unknown>) => Object.assign((q.legs as Array<{ wallet: object }>)[0]?.wallet ?? {}, { address: CAJA })],
    ["un tramo que pide firma", (q: Record<string, unknown>) => Object.assign((q.legs as Array<{ wallet: object }>)[0]?.wallet ?? {}, { signs: true })],
    ["datos de quien paga", (q: Record<string, unknown>) => Object.assign((q.legs as object[])[0] ?? {}, { requiredFields: [{ key: "ci" }] })],
    ["otra moneda", (q: Record<string, unknown>) => Object.assign((q.legs as Array<{ to: object }>)[0]?.to ?? {}, { identifier: CAJA })],
  ])("no elige una ruta con %s", async (_que, cambiar) => {
    const m = montarPacks();
    m.persona("ana");
    await m.preparar("ana");
    const [[usuario, cuenta] = ["", ""]] = m.proveedor.enlazadas;
    const con = (f: typeof cambiar) =>
      new ProveedorQr({
        secreto: ENV_PACKS.PACKS_QR_LLAVE,
        cobro: CUENTA_COBRO,
        reloj: m.hora,
        fetch: async (u, i) => {
          const j = (await (await m.proveedor.fetch(u, i)).json()) as { content: { quotes: Array<Record<string, unknown>> } };
          f(j.content.quotes[0] ?? {});
          return new Response(JSON.stringify(j), { status: 200 });
        },
      }).cotizar(usuario, { centavos: 5_000, minimo: 1, maximo: 9_000_000, cuenta });
    expect(await con(() => 0)).toMatchObject({ ok: true, llegan: 4_159_730 });
    expect(await con(cambiar)).toMatchObject({ ok: false, motivo: "sin-ruta" });
  });
});

describe("el número que se tocó", () => {
  const visto = (monto: string, forma = "qr-bo") => ({ forma, monto });
  const pedir = (m: ReturnType<typeof montarPacks>, v: unknown, producto = "eventos10") => m.esta.venta.atender({ accion: "preparar", token: sesionDe("ana"), ip: IP, producto, con: undefined, para: undefined, correo: undefined, visto: v });

  it("si no es el de ahora, contesta precio y no nace ninguna compra", async () => {
    const m = montarPacks();
    m.persona("ana");
    for (const v of [visto("49"), visto("50.00"), { forma: "qr-bo" }]) expect(await pedir(m, v)).toEqual({ estado: 409, cuerpo: { motivo: "precio" } });
    expect([m.sql.exec("SELECT COUNT(*) AS n FROM qr_compras").toArray(), m.proveedor.pedidos]).toEqual([[{ n: 0 }], []]);
    for (const v of [visto("50"), undefined, null, "x", visto("1", "otra")]) expect((await pedir(m, v)).estado).toBe(200);
  });

  it("un QR sin pagar con el precio de antes no se sigue: nace otra compra. Quien igual lo paga recibe aquel pack", async () => {
    const m = montarPacks();
    m.persona("ana");
    const vieja = await m.comprar("ana");
    const suQr = m.proveedor.ultima();
    m.reiniciar({ PACKS_QR_PRECIOS: "eventos10:60:4.00" });
    const nueva = cuerpoDe(await pedir(m, visto("60")));
    expect([nueva.bs, nueva.orden === vieja.orden]).toEqual(["60", false]);
    m.proveedor.cambiar(suQr, { status: "AWAITING_ACTION", paymentStatus: "requested" }, "awaiting_payment");
    m.pagar(suQr);
    await m.pasan(2 * MIN);
    expect([m.tiene("ana"), cuerpoDe(await m.ver("ana", vieja.orden)).bs]).toEqual([10, "50"]);
  });
});

describe("lo que está escrito para la red principal", () => {
  it("ningún ambiente guarda una línea por pedido: llevaría la dirección de red y el país de quien entra", () => {
    const texto = readFileSync(new URL("../../wrangler.toml", import.meta.url), "utf8").replace(/\r/g, "");
    for (const tabla of ["[observability.logs]", "[env.mainnet.observability.logs]"]) expect(texto.split(`\n${tabla}\n`)[1]?.split("\n[")[0]).toMatch(/^enabled = true\ninvocation_logs = false\n/);
  });

  it("nace sin packs y con la llave de paso cerrada, y con los valores de la guía está todo bien escrito", () => {
    const texto = readFileSync(new URL("../../wrangler.toml", import.meta.url), "utf8");
    const vars = Object.fromEntries([...texto.slice(texto.indexOf("[env.mainnet.vars]")).matchAll(/^([A-Z_]+) = "([^"]*)"$/gm)].map((m) => [m[1] as string, m[2] as string]));
    expect(vars).toMatchObject({ PACKS: "", PACKS_QR: "0", PACKS_QR_PRECIOS: "", PACKS_QR_PILOTO: "", PACKS_QR_SEMANA: "900", PACKS_QR_FIRMA: "despues", PACKS_QR_PERSONA_SEMANA: "100", PACKS_QR_PRIMERA_HASTA: "20", PACKS_QR_ENTREGA_MANO: "0", PACKS_XLM_GUARDAR: "", PACKS_QR_NOMBRE: "", PACKS_QR_CUENTA_COBRO: "" });
    const conHuella = (v: Record<string, string>) => {
      const c = leerConfig(v);
      return { ...c, llave: { ...c.llave, activa: true } };
    };
    const hoy = conHuella(vars);
    expect([hoy.packs, hoy.faltaAltas.includes("packs")]).toEqual([[], false]);
    expect(leerConfigQrPack(vars, hoy)).toMatchObject({ activa: false, falta: [] });
    // Los secretos no están escritos en ningún lado.
    for (const secreto of ["PACKS_QR_LLAVE", "PACKS_QR_AVISO_SECRETO", "PACKS_QR_LLAVE_COBRO"]) expect(vars[secreto]).toBeUndefined();
    const hojaDeOperar = readFileSync(new URL("../../../../docs/operacion.md", import.meta.url), "utf8");
    const escrito = (k: string) => new RegExp(`^ *${k} = "([^"]+)"`, "m").exec(hojaDeOperar)?.[1] ?? "";
    const lista = conHuella({ ...vars, PACKS: escrito("PACKS") });
    const venta = leerConfigQrPack({ ...vars, ...ENV_PACKS, PACKS_QR_PRECIOS: escrito("PACKS_QR_PRECIOS"), PACKS_XLM_GUARDAR: lista.packs.map((p) => `${p.id}:1`).join(",") }, lista);
    expect(lista.packs.length).toBeGreaterThan(0);
    expect([venta.activa, venta.falta, venta.precios.map((p) => p.id)]).toEqual([true, [], lista.packs.map((p) => p.id)]);
    // Los Términos prometen que no vencen.
    expect(lista.packs.every((p) => p.dias === 0)).toBe(true);
  });
});
