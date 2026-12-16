// Las listas cerradas de los avisos de error (issue 525) y la ruta que los recibe: qué entra, qué no y quién puede leer.
import { describe, expect, it, vi } from "vitest";
import { type Aviso, MAX_AVISO, aparatoDe, esCon, esUrgente, guionesDelLugar, leerListado, validarAviso } from "./errores";

vi.mock("cloudflare:workers", () => ({ DurableObject: class {} }));
const { default: enlaces } = await import("./index");

const BIEN = { c: "SITIO-01", p: "index", s: "otro", v: "abc1234", l: "es", m: "prueba", o: "1", t: "TypeError", k: "http-503", u: "freeze-Ab12Cd34.js:1:500" };
const CUENTA = `G${"A".repeat(55)}`;

describe("validarAviso", () => {
  it("toma uno bien armado, con y sin lo opcional", () => {
    expect(validarAviso(BIEN)).toEqual({ ok: true, aviso: BIEN });
    const { k: _k, u: _u, ...sin } = BIEN;
    expect(validarAviso(sin)).toEqual({ ok: true, aviso: { ...sin, k: "", u: "" } });
  });

  it("rechaza entero lo que trae un campo de más, uno que falta o un valor fuera de su lista", () => {
    for (const malo of [
      null, [], "x", {},
      { ...BIEN, nombre: "Nora Quispe" },
      { ...BIEN, cp: "x" },
      ...Object.keys(BIEN).filter((k) => k !== "k" && k !== "u").map((k) => ({ ...BIEN, [k]: undefined })),
      ...Object.keys(BIEN).flatMap((k) => ["Nora Quispe", "nora@example.org", CUENTA, "https://tinkazo.app/c/Ab3dEf9h#clave", "", 7, null, { a: 1 }, ["es"]].filter((v) => !(v === "" && (k === "k" || k === "u"))).map((v) => ({ ...BIEN, [k]: v }))),
    ]) expect(validarAviso(malo).ok, JSON.stringify(malo)).toBe(false);
  });

  it("el lugar no deja entrar rutas, direcciones, números largos ni más de tres", () => {
    expect(guionesDelLugar("a-Ab12Cd34.js:1:2 b-Ab12Cd34.js:3:4")).toEqual(["a-Ab12Cd34.js", "b-Ab12Cd34.js"]);
    for (const malo of [
      "../../x-Ab12Cd34.js:1:2", "https://x.org/a-Ab12Cd34.js:1:2", "a-Ab12Cd34.js:1:59171234", "a-Ab12Cd34.js:59171:2", "a-Ab12Cd34.js", "a.js:1:2",
      "a-Ab12Cd34.js:1:2\n", "a-Ab12Cd34.js:1:2\u0007", "a-Ab12Cd34.js:1:2  b-Ab12Cd34.js:1:2", "nora quispe-Ab12Cd34.js:1:2",
      Array(4).fill("a-Ab12Cd34.js:1:2").join(" "),
    ]) expect(guionesDelLugar(malo), malo).toBeNull();
  });

  it("es urgente lo grave, lo que toca dinero y lo que pasa en pleno sorteo oficial", () => {
    const u = (x: Partial<Aviso>) => esUrgente({ ...(BIEN as Aviso), ...x });
    expect(u({ c: "SELLO-01" })).toBe(true);
    expect(u({ c: "PAGO-01", s: "pagar" })).toBe(true);
    expect(u({ c: "RED-01", s: "sellar", m: "oficial" })).toBe(true);
    expect(u({ c: "RED-01", s: "sellar", m: "prueba" })).toBe(false);
    expect(u({ c: "RED-01", s: "lista", m: "oficial" })).toBe(false);
    expect(u({ c: "SITIO-99", s: "show", m: "oficial" })).toBe(false);
  });
});

describe("aparatoDe", () => {
  it("dice familia, número mayor y sistema, y nada más", () => {
    const casos: [string | null, string][] = [
      ["Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36", "chrome 143 android"],
      ["Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1", "safari 18 iphone"],
      ["Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 350.0", "app 0 iphone"],
      ["Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0", "edge 143 windows"],
      ["Nora Quispe nora@example.org", "otro 0 otro"],
      [null, "otro 0 otro"],
    ];
    for (const [ua, dice] of casos) {
      expect(aparatoDe(ua)).toBe(dice);
      expect(esCon(`${dice} es 1`)).toBe(true);
    }
  });
});

describe("leerListado vuelve a mirar campo por campo", () => {
  it("deja afuera lo que no está en las listas aunque venga del servicio", () => {
    const { l: _l, o: _o, ...fila } = BIEN;
    const l = leerListado({
      filas: [{ dia: "2026-12-16", ...fila, n: 2, con: { "chrome 143 android es 1": 2, "Nora Quispe": 9 } }, { dia: "2026-12-16", ...fila, u: "../../etc:1:2", n: 1, con: {} }, { dia: "ayer", ...fila, n: 1, con: {} }],
      horas: [{ dia: "2026-12-16", h: 25, c: "SITIO-01", n: 1 }, { dia: "2026-12-16", h: 3, c: "SITIO-01", n: 1 }],
      cortes: [{ dia: "2026-12-16", motivo: "Nora", n: 3 }],
    });
    expect(l?.filas).toEqual([{ dia: "2026-12-16", ...fila, n: 2, con: { "chrome 143 android es 1": 2 } }]);
    expect(l?.horas).toHaveLength(1);
    expect(l?.cortes).toEqual([]);
    expect(leerListado({ error: "token" })).toBeNull();
  });
});

describe("la ruta /v1/errores", () => {
  const CLAVE = "una-clave-inventada-de-mas-de-32-caracteres";
  const mundo = (recibo = "ok", clave: string | undefined = CLAVE) => {
    const sumados: unknown[][] = [];
    const objetos: string[] = [];
    const env = {
      ERRORES_TOKEN: clave,
      CONTADOR: {
        idFromName: (n: string) => (objetos.push(n), n),
        get: () => ({ sumarError: async (...a: unknown[]) => (sumados.push(a), recibo), leerErrores: async () => ({ filas: [], horas: [], cortes: [] }) }),
      },
    } as never;
    const pedir = (init: { method?: string; body?: string; headers?: Record<string, string> } = {}, ruta = "/v1/errores") =>
      enlaces.fetch(new Request(`https://c.tinkazo.app${ruta}`, { ...init, headers: { ...(init.body ? { "Content-Length": String(new TextEncoder().encode(init.body).length) } : {}), ...init.headers } }), env);
    return { pedir, sumados, objetos };
  };
  const SITIO = { Origin: "https://tinkazo.app", "User-Agent": "Mozilla/5.0 (Linux; Android 10; K) Chrome/143.0.0.0 Safari/537.36", "CF-Connecting-IP": "203.0.113.7" };
  // `timingSafeEqual` es de Cloudflare: en Node se compara a mano.
  Object.assign(crypto.subtle, { timingSafeEqual: (a: ArrayBuffer, b: ArrayBuffer) => Buffer.from(a).equals(Buffer.from(b)) });

  it("toma un aviso del sitio y lo suma en su propio objeto, con el navegador ya reducido", async () => {
    const m = mundo();
    const r = await m.pedir({ method: "POST", body: JSON.stringify(BIEN), headers: SITIO });
    expect(r.status).toBe(204);
    expect(r.headers.get("Access-Control-Allow-Origin")).toBe("https://tinkazo.app");
    expect(m.objetos).toEqual(["errores"]);
    expect(m.sumados).toEqual([[BIEN, "chrome 143 android", "203.0.113.7"]]);
  });

  it("rechaza otro origen, un cuerpo mal armado, uno largo y el aviso de prueba sin clave, sin sumar nada", async () => {
    const m = mundo();
    const post = (body: string, headers: Record<string, string> = SITIO) => m.pedir({ method: "POST", body, headers });
    expect((await post(JSON.stringify(BIEN), { ...SITIO, Origin: "https://example.org" })).status).toBe(403);
    expect((await post("{")).status).toBe(400);
    expect((await post(JSON.stringify({ ...BIEN, nombre: "Nora" }))).status).toBe(400);
    expect((await post(JSON.stringify({ ...BIEN, p: "x".repeat(MAX_AVISO) }))).status).toBe(413);
    expect((await post(JSON.stringify({ ...BIEN, c: "SITIO-99" }))).status).toBe(400);
    expect((await m.pedir({ method: "PUT", headers: SITIO })).status).toBe(405);
    expect(m.sumados).toEqual([]);
  });

  it("el aviso de prueba pide la clave, y con la clave no se puede mandar otro", async () => {
    const m = mundo();
    const headers = { Authorization: `Bearer ${CLAVE}` };
    expect((await m.pedir({ method: "POST", body: JSON.stringify({ ...BIEN, c: "SITIO-99" }), headers })).status).toBe(204);
    expect((await m.pedir({ method: "POST", body: JSON.stringify(BIEN), headers })).status).toBe(400);
  });

  it("leer pide la clave, y sin clave cargada o con una corta no se lee nunca", async () => {
    expect((await mundo().pedir()).status).toBe(401);
    expect((await mundo().pedir({ headers: { Authorization: "Bearer otra" } })).status).toBe(401);
    expect((await mundo("ok", "corta").pedir({ headers: { Authorization: "Bearer corta" } })).status).toBe(401);
    const bien = await mundo().pedir({ headers: { Authorization: `Bearer ${CLAVE}` } });
    expect(bien.status).toBe(200);
    expect(bien.headers.get("Cache-Control")).toBe("no-store");
    expect(bien.headers.get("Access-Control-Allow-Origin")).toBeNull();
    expect((await mundo().pedir({ headers: { Authorization: `Bearer ${CLAVE}` } }, "/v1/errores?desde=ayer")).status).toBe(400);
  });

  it("si no se pudo guardar contesta 503 y el sitio lo puede leer: sin el permiso, el navegador lo daría por un corte de la red", async () => {
    const registro = vi.spyOn(console, "error").mockImplementation(() => {});
    const env = { CONTADOR: { idFromName: (n: string) => n, get: () => ({ sumarError: async () => Promise.reject(new Error("x")) }) } } as never;
    const body = JSON.stringify(BIEN);
    const r = await enlaces.fetch(new Request("https://c.tinkazo.app/v1/errores", { method: "POST", body, headers: { ...SITIO, "Content-Length": String(body.length) } }), env);
    expect([r.status, r.headers.get("Access-Control-Allow-Origin")]).toEqual([503, "https://tinkazo.app"]);
    expect(registro).toHaveBeenCalledTimes(1);
    registro.mockRestore();
  });

  it("un tope contesta 429", async () => {
    expect((await mundo("codigo").pedir({ method: "POST", body: JSON.stringify(BIEN), headers: SITIO })).status).toBe(429);
  });
});
