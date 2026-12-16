// Dónde se juntan los avisos de error (issue 525), con una base SQLite de verdad en memoria y un reloj a mano.
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { type Aviso, type Codigo, CODIGOS } from "./errores";
import { type Base, DIAS, LibroDeErrores, MIRAR_CADA_MS, TOPES, conexionDe } from "./libro-errores";

const T0 = Date.UTC(2026, 11, 16, 22, 30);
const DIA = 86_400_000;
const GUION = "freeze-Ab12Cd34.js";
const AVISO: Aviso = { c: "SITIO-01", p: "index", s: "otro", v: "abc1234", l: "es", m: "prueba", o: "1", t: "TypeError", k: "", u: `${GUION}:1:500` };
const APARATO = "chrome 143 android";

function mundo(publicado: () => Promise<unknown> = async () => ({ v: "abc1234", guiones: [GUION] })) {
  const db = new DatabaseSync(":memory:");
  let escrituras = 0;
  const base: Base = {
    exec: (q, ...v) => {
      const filas = db.prepare(q).all(...v) as Record<string, unknown>[];
      if (/^(?:INSERT|UPDATE)/.test(q)) escrituras += 1;
      return { toArray: () => filas };
    },
  };
  let miradas = 0;
  const traer = () => {
    miradas += 1;
    return publicado();
  };
  const reloj = { ahora: T0 };
  let libro = new LibroDeErrores(base, traer);
  return {
    reloj,
    sumar: (a: Partial<Aviso> = {}, ip = "1.1.1.1", aparato = APARATO) => libro.sumar({ ...AVISO, ...a }, aparato, ip, reloj.ahora),
    leer: (dias = 1) => libro.leer(new Date(reloj.ahora - (dias - 1) * DIA).toISOString().slice(0, 10), new Date(reloj.ahora).toISOString().slice(0, 10), reloj.ahora),
    /** El objeto se duerme y despierta: la memoria se pierde y la base queda. */
    dormir: () => (libro = new LibroDeErrores(base, traer)),
    escrituras: () => escrituras,
    miradas: () => miradas,
    texto: () => JSON.stringify(["errores", "errores_horas", "errores_cortes", "errores_publicaciones"].map((t) => db.prepare(`SELECT * FROM ${t}`).all())),
  };
}

describe("junta los iguales", () => {
  it("tres iguales son un renglón con tres, con qué navegadores y en qué hora", async () => {
    const m = mundo();
    await m.sumar();
    await m.sumar({}, "2.2.2.2");
    await m.sumar({ l: "en", o: "0" }, "3.3.3.3", "safari 18 iphone");
    const { filas, horas, cortes } = m.leer();
    expect(filas).toEqual([{ dia: "2026-12-16", c: "SITIO-01", p: "index", s: "otro", m: "prueba", v: "abc1234", t: "TypeError", k: "", u: `${GUION}:1:500`, n: 3, con: { "chrome 143 android es 1": 2, "safari 18 iphone en 0": 1 } }]);
    expect(horas).toEqual([{ dia: "2026-12-16", h: 22, c: "SITIO-01", n: 3 }]);
    expect(cortes).toEqual([]);
  });

  it("no guarda la dirección de red en ningún lado", async () => {
    const m = mundo();
    await m.sumar({}, "203.0.113.77");
    await m.sumar({ c: "SELLO-01" }, "2001:db8:1:2::9");
    m.leer();
    expect(m.texto()).not.toMatch(/203\.0\.113|2001|db8/);
  });

  it("sigue sumando después de dormirse", async () => {
    const m = mundo();
    await m.sumar();
    m.dormir();
    await m.sumar();
    expect(m.leer().filas[0]?.n).toBe(2);
    expect(m.miradas()).toBe(1);
  });

  it("cada aviso escribe dos filas, y el primero de una publicación una más", async () => {
    const m = mundo();
    await m.sumar();
    const antes = m.escrituras();
    expect(antes).toBe(3);
    await m.sumar();
    expect(m.escrituras() - antes).toBe(2);
  });
});

describe("lo inventado no pasa por publicado", () => {
  it("una versión que no existe queda como otra y sin lugar", async () => {
    const m = mundo();
    await m.sumar({ v: "fffffff" });
    expect(m.leer().filas[0]).toMatchObject({ v: "otra", u: "", n: 1 });
  });

  it("un guion que no es de esa versión deja el aviso sin lugar", async () => {
    const m = mundo();
    await m.sumar({ u: "NoraQuispe-Ab12Cd34.js:1:2" });
    expect(m.leer().filas[0]).toMatchObject({ v: "abc1234", u: "" });
    expect(m.texto()).not.toContain("Quispe");
  });

  it("mira lo publicado cada cinco minutos como mucho, y aprende la publicación nueva", async () => {
    let publicada = { v: "abc1234", guiones: [GUION] };
    const m = mundo(async () => publicada);
    for (let i = 0; i < 20; i++) await m.sumar({ v: `00000${10 + i}` });
    expect(m.miradas()).toBe(1);
    publicada = { v: "def5678", guiones: ["draw-Zz99Yy88.js"] };
    m.reloj.ahora += MIRAR_CADA_MS;
    await m.sumar({ v: "def5678", u: "draw-Zz99Yy88.js:2:9" });
    // La anterior se sigue conociendo: hay pestañas abiertas de antes.
    await m.sumar();
    expect(m.leer().filas.map((f) => `${f.v} ${f.u}`)).toEqual(expect.arrayContaining(["def5678 draw-Zz99Yy88.js:2:9", `abc1234 ${GUION}:1:500`]));
  });

  it("si lo publicado no contesta o viene mal, el aviso entra igual", async () => {
    for (const raro of [async () => Promise.reject(new Error("red")), async () => null, async () => ({ v: "Nora", guiones: ["x"] }), async () => "<html>"]) {
      const m = mundo(raro);
      expect(await m.sumar({ c: "SELLO-01" })).toBe("ok");
      expect(m.leer().filas[0]).toMatchObject({ c: "SELLO-01", v: "otra", u: "" });
    }
  });
});

describe("los topes no dejan ciego", () => {
  it("en un salón con una sola conexión, 300 comunes no tapan lo urgente", async () => {
    const m = mundo();
    for (let i = 0; i < 1500; i++) await m.sumar();
    expect(await m.sumar()).toBe("conexion");
    expect(await m.sumar({ c: "SELLO-01", s: "sortear", m: "oficial" })).toBe("ok");
    const l = m.leer();
    expect(l.filas.some((f) => f.c === "SELLO-01")).toBe(true);
    // Lo que se cortó se cuenta, para decirlo en el correo.
    expect(l.cortes.reduce((s, c) => s + c.n, 0)).toBeGreaterThan(1000);
  });

  it("llenar un código urgente no tapa a otro", async () => {
    const m = mundo();
    for (let i = 0; i < 500; i++) await m.sumar({ c: "SELLO-01", u: "" }, `10.0.${i % 250}.${i}`);
    expect(await m.sumar({ c: "SELLO-01", u: "" }, "9.9.9.9")).toBe("codigo");
    expect(await m.sumar({ c: "PAGO-02", s: "pagar", u: "" }, "9.9.9.9")).toBe("ok");
  });

  it("con los renglones llenos, un código que faltaba entra por su renglón general", async () => {
    const m = mundo(async () => ({ v: "abc1234", guiones: [GUION] }));
    for (let i = 0; i < 400; i++) await m.sumar({ u: `${GUION}:1:${i}` }, `10.1.${Math.floor(i / 9)}.1`);
    const detalle = m.leer().filas.filter((f) => f.p !== "otra").length;
    expect(detalle).toBeLessThanOrEqual(TOPES.renglones);
    expect(await m.sumar({ c: "SALA-01", p: "equipos", u: "" }, "8.8.8.8")).toBe("ok");
    expect(m.leer().filas.find((f) => f.c === "SALA-01")).toMatchObject({ p: "otra", s: "otro", n: 1 });
  });

  it("una conexión abre diez renglones por hora: lo demás va al general y no se pierde", async () => {
    const m = mundo();
    for (let i = 0; i < 60; i++) expect(await m.sumar({ u: `${GUION}:1:${i}` })).toBe("ok");
    const filas = m.leer().filas;
    expect(filas).toHaveLength(TOPES.renglonesPorConexion + 1);
    expect(filas.reduce((s, f) => s + f.n, 0)).toBe(60);
  });

  it("en IPv6 cuenta el /48: cambiar de bloque chico no da más cupo", () => {
    expect(conexionDe("2001:db8:aaaa:1::5")).toBe(conexionDe("2001:db8:aaaa:ffff::9"));
    expect(conexionDe("2001:db8:aaab::1")).not.toBe(conexionDe("2001:db8:aaaa::1"));
    expect(conexionDe("1.2.3.4")).toBe("1.2.3.4");
  });

  it("un día entero de abuso, con todos los códigos y miles de conexiones, escribe menos de la décima parte del plan gratis", async () => {
    const m = mundo();
    const codigos = Object.keys(CODIGOS) as Codigo[];
    for (let i = 0; i < 40_000; i++) {
      const c = codigos[i % codigos.length] as Codigo;
      await m.sumar({ c, m: i % 2 ? "oficial" : "prueba", s: i % 2 ? "show" : "otro", u: "" }, `${i % 200}.${Math.floor(i / 200) % 200}.1.1`);
    }
    m.leer();
    expect(m.escrituras()).toBeLessThan(11_000);
  });
});

describe("a los 30 días se borra", () => {
  it("también sin ningún aviso nuevo: alcanza con que alguien lea", async () => {
    const m = mundo();
    await m.sumar();
    m.reloj.ahora += (DIAS - 1) * DIA;
    expect(m.leer(30).filas).toHaveLength(1);
    m.reloj.ahora += DIA;
    expect(m.leer(40).filas).toHaveLength(0);
    expect(m.leer(40).horas).toHaveLength(0);
  });
});
