// Los correos de los errores de la gente (issue 525), con un servicio de enlaces, un KV, un correo y un reloj de mentira.
import { describe, expect, it, vi } from "vitest";
import worker from "./index";
import { CODIGOS, type Codigo, type FilaDeError, type HoraDeError, MOTIVOS_DE_CORTE, esUrgente } from "../../enlaces/src/errores";
import { CATALOGO } from "../../enlaces/src/errores-catalogo";
import { CORREOS, familia } from "./errores";
import { HORA, MINUTO, T0, mundoFalso } from "./mundo-falso";
import { CLAVE_ERRORES, SIN_LEER_MAX, pasoErrores } from "./vuelta-errores";

const CLAVE = "clave-de-errores-inventada-0123456789abcdef";
const VUELTA = 10 * MINUTO;

function mundo(extra: Record<string, unknown> = {}) {
  const filas: FilaDeError[] = [];
  const horas: HoraDeError[] = [];
  const cortes: { dia: string; motivo: string; n: number }[] = [];
  const conteos: { e: string; n: number }[] = [];
  const servicio = { falla: null as number | "red" | null, pedidos: [] as string[] };
  const ENLACES = {
    fetch: async (r: Request) => {
      servicio.pedidos.push(`${new URL(r.url).pathname} ${r.headers.get("Authorization") ?? ""}`);
      if (servicio.falla === "red") throw new Error("red");
      if (servicio.falla) return new Response("{}", { status: servicio.falla });
      return Response.json(r.url.includes("/conteos") ? conteos : { filas, horas, cortes });
    },
  };
  const m = mundoFalso({ env: { ENLACES, ERRORES_TOKEN: CLAVE, ...extra } });
  const dia = () => new Date(m.reloj.ahora).toISOString().slice(0, 10);
  return {
    ...m, filas, horas, cortes, conteos, servicio,
    /** Llegan `n` avisos iguales al servicio. */
    llegan: (c: Codigo, n = 1, f: Partial<FilaDeError> = {}) => {
      const nueva: FilaDeError = { dia: dia(), c, p: "index", s: "otro", m: "prueba", v: "abc1234", t: "Error", k: "", u: "", n: 0, con: {}, ...f };
      const clave = (x: FilaDeError) => [x.dia, x.c, x.p, x.s, x.m, x.v, x.t, x.k, x.u].join("|");
      let fila = filas.find((x) => clave(x) === clave(nueva));
      if (!fila) filas.push((fila = nueva));
      fila.n += n;
      const quien = Object.keys(f.con ?? { "chrome 143 android es 1": 1 });
      for (const q of quien) fila.con[q] = (fila.con[q] ?? 0) + Math.ceil(n / quien.length);
      horas.push({ dia: dia(), h: new Date(m.reloj.ahora).getUTCHours(), c, n });
    },
    paso: async (minutos = 10) => {
      m.reloj.ahora += minutos * MINUTO;
      await pasoErrores(m.env, m.dep);
    },
    estado: () => JSON.parse(m.libro.datos.get(CLAVE_ERRORES) ?? "null"),
  };
}

describe("lo urgente", () => {
  it("un solo caso grave sale en esa vuelta, con lo que hace falta para decidir", async () => {
    const m = mundo();
    m.conteos.push({ e: "seal_sent", n: 12 }, { e: "seal_confirmed", n: 9 }, { e: "seal_failed", n: 1 }, { e: "draw_confirmed", n: 8 });
    m.llegan("SELLO-01", 1, { s: "resultado", m: "oficial", k: "otra", u: "draw-Ab12Cd34.js:1:500" });
    await m.paso();
    expect(m.asuntos()).toEqual(["Error urgente: lo grabado no coincide (SELLO 01, 1 aviso)"]);
    const t = m.correo.enviados[0]?.text ?? "";
    for (const dice of ["En esta vuelta: 1. Hoy: 1.", "05:00 (1)", "con el resultado a la vista, en Oficial", "Versión abc1234", "Chrome en Android (1)", "draw-Ab12Cd34.js:1:500", "Qué hacer ahora:", "Sellos de hoy: 12 pedidos, 9 hechos, 1 fallidos", "De 2 sellos no supimos", "cualquiera puede mandar uno inventado"]) expect(t).toContain(dice);
    // Con un solo caso, ni el número del navegador ni el idioma.
    expect(t).not.toMatch(/143|\bes 1\b/);
    expect(t).not.toMatch(/personas afectadas|anónim/);
  });

  it("no se repite si no llega nada nuevo, y si sigue llegando sale uno por hora", async () => {
    const m = mundo();
    for (let i = 0; i < 18; i++) {
      m.llegan("PAGO-02", 1, { s: "pagar" });
      await m.paso();
    }
    const urgentes = () => m.asuntos().filter((a) => a.startsWith("Error urgente"));
    expect(urgentes()).toHaveLength(3);
    for (let i = 0; i < 40; i++) {
      m.llegan("PAGO-02", 1, { s: "pagar" });
      await m.paso();
    }
    // Con tope: una falla de toda la noche no llena la casilla, y lo demás va en el resumen.
    expect(urgentes()).toHaveLength(1 + CORREOS.porCodigo);
    await m.paso();
    await m.paso(120);
    expect(urgentes()).toHaveLength(1 + CORREOS.porCodigo);
  });

  it("lo que pasa en pleno sorteo oficial avisa con uno solo, aunque sea de la red", async () => {
    const m = mundo();
    m.llegan("RED-01", 1, { s: "sellar", m: "prueba" });
    await m.paso();
    expect(m.asuntos()).toEqual([]);
    m.llegan("RED-01", 1, { s: "sellar", m: "oficial" });
    await m.paso();
    expect(m.asuntos()).toEqual(["Error urgente: el registro no contesta (RED 01, 1 aviso)"]);
  });

  it("con los topes gastados por avisos que copian la versión, otro código igual llega en esa vuelta, también el segundo del día", async () => {
    const m = mundo();
    m.llegan("PAGO-02", 1, { s: "pagar" });
    for (let i = 0; i < 80; i++) {
      m.llegan("SELLO-01", 50);
      m.llegan("SITIO-01", 60, { u: `a${i}-Ab12Cd34.js:1:1` });
      await m.paso();
    }
    expect(m.estado().correos.porCodigo).toEqual({ "SELLO-01": CORREOS.porCodigo, "SITIO-01": CORREOS.porCodigo });
    const segundo = m.correo.enviados.length;
    m.llegan("PAGO-02", 1, { s: "pagar" });
    await m.paso();
    expect(m.correo.enviados).toHaveLength(segundo + 1);
    const antes = m.correo.enviados.length;
    m.llegan("CUENTA-01", 1, { s: "cuenta" });
    await m.paso();
    expect(m.correo.enviados).toHaveLength(antes + 1);
    expect(m.correo.enviados.at(-1)?.text).toContain("Cargar créditos ya");
  });
});

describe("lo nuevo y lo que se repite", () => {
  it("un código nuestro que nunca se vio sale una vez, y después espera al resumen", async () => {
    const m = mundo();
    m.llegan("SALA-01", 1, { p: "equipos", s: "sala" });
    await m.paso();
    m.llegan("SALA-01", 1, { p: "equipos", s: "sala" });
    await m.paso();
    expect(m.asuntos()).toEqual(["Error nuevo: no se pudo armar el QR de la sala (SALA 01, 1 aviso)"]);
  });

  it("uno conocido vuelve a ser nuevo en otra versión o en otro lugar, con dos casos", async () => {
    const m = mundo();
    m.llegan("SITIO-01", 2, { u: "freeze-Ab12Cd34.js:1:1" });
    await m.paso();
    m.llegan("SITIO-01", 1, { u: "freeze-Ab12Cd34.js:1:1", v: "def5678" });
    await m.paso();
    expect(m.asuntos()).toHaveLength(1);
    m.llegan("SITIO-01", 1, { u: "freeze-Ab12Cd34.js:1:1", v: "def5678" });
    await m.paso();
    expect(m.asuntos()).toHaveLength(2);
  });

  it("inventar lugares no llena la casilla", async () => {
    const m = mundo();
    for (let i = 0; i < 40; i++) {
      m.llegan("SITIO-01", 2, { u: `a${i}-Ab12Cd34.js:1:1` });
      await m.paso();
    }
    expect(m.asuntos().filter((a) => a.startsWith("Error"))).toHaveLength(1 + CORREOS.porCodigo);
  });

  it("lo pasajero sale solo si son muchos en una vuelta, una vez cada seis horas", async () => {
    const m = mundo();
    m.llegan("RED-03", 19);
    await m.paso();
    expect(m.asuntos()).toEqual([]);
    m.llegan("RED-03", 20);
    await m.paso();
    m.llegan("RED-03", 20);
    await m.paso();
    expect(m.asuntos()).toEqual(["Error que se repite: sin internet (RED 03, 20 avisos)"]);
  });

  it("todo lo de una vuelta va en un solo correo, lo urgente primero", async () => {
    const m = mundo();
    m.llegan("SALA-01");
    m.llegan("CEL-03");
    m.llegan("ENLACE-01");
    await m.paso();
    expect(m.asuntos()).toEqual(["Error urgente: la campaña está apagada en el sitio (CEL 03, 1 aviso) y 2 más"]);
  });
});

describe("los avisos inventados no callan a los de verdad", () => {
  const INVENTADO = { v: "otra", u: "" };

  it("no gastan correos ni marcan un código como visto: el de verdad sale después, en su vuelta", async () => {
    const m = mundo();
    const nuestros = (Object.keys(CODIGOS) as Codigo[]).filter((c) => CODIGOS[c].clase === "nuestro" && !esUrgente({ c, s: "otro", m: "prueba" }));
    for (let i = 0; i < 30; i++) {
      for (const c of nuestros) m.llegan(c, 50, INVENTADO);
      m.llegan("RED-01", 50, INVENTADO);
      await m.paso();
    }
    // Esperan al resumen: ningún correo enseguida.
    expect(m.asuntos().filter((a) => !a.startsWith("Resumen"))).toEqual([]);
    expect(m.estado().correos).toMatchObject({ total: 0, porCodigo: {} });
    expect(m.estado().codigos).toEqual({});
    expect(m.estado().familias).toEqual({});
    m.llegan("SALA-01", 1, { p: "equipos", s: "sala" });
    await m.paso();
    expect(m.asuntos().at(-1)).toBe("Error nuevo: no se pudo armar el QR de la sala (SALA 01, 1 aviso)");
  });

  it("uno urgente sale una vez por día y dice que puede ser inventado, y el de verdad sale igual y sin esperar", async () => {
    const m = mundo();
    for (let i = 0; i < 12; i++) {
      m.llegan("PAGO-02", 5, { s: "pagar", ...INVENTADO });
      await m.paso();
    }
    expect(m.asuntos()).toEqual([`Puede ser inventado: ${CATALOGO["PAGO-02"].titulo} (PAGO 02, 5 avisos)`]);
    expect(m.correo.enviados[0]?.text).toContain("Versión sin confirmar");
    m.llegan("PAGO-02", 1, { s: "pagar" });
    await m.paso();
    expect(m.asuntos()).toHaveLength(2);
    expect(m.asuntos().at(-1)).toBe(`Error urgente: ${CATALOGO["PAGO-02"].titulo} (PAGO 02, 1 aviso)`);
    expect(m.correo.enviados.at(-1)?.text).toContain("En esta vuelta: 1. Hoy: 1.");
  });

  it("muchos códigos que copian la versión a la vez gastan un correo y no los de todos", async () => {
    const m = mundo();
    const graves: Codigo[] = ["SELLO-01", "SELLO-02", "RED-04", "CUENTA-01", "CUENTA-02", "CUENTA-05", "CEL-03", "PAGO-01", "PAGO-03", "PREMIO-01", "PREMIO-02", "PREMIO-03", "PREMIO-04"];
    for (let i = 0; i < 12; i++) {
      for (const c of graves) m.llegan(c);
      await m.paso();
    }
    expect(m.estado().correos.total).toBe(1);
  });

  it("lo que el servicio juntó sin detalle es de versiones publicadas: cuenta como los demás", async () => {
    const m = mundo();
    m.llegan("PAGO-02", 1, { p: "otra", s: "pagar", v: "varias", t: "otro" });
    await m.paso();
    expect(m.asuntos()).toEqual([`Error urgente: ${CATALOGO["PAGO-02"].titulo} (PAGO 02, 1 aviso)`]);
    expect(m.correo.enviados[0]?.text).toContain("Varias versiones");
  });
});

describe("un rechazo sin traza, de una extensión o de la app que abrió la página", () => {
  it("no manda correo, ni siendo muchos ni en pleno sorteo oficial, y sale en el resumen", async () => {
    const m = mundo();
    await m.paso();
    for (let i = 0; i < 6; i++) {
      m.llegan("SITIO-02", 30, { con: { "app 0 android es 1": 1, "chrome 143 windows es 1": 1 } });
      m.llegan("SITIO-02", 2, { m: "oficial", s: "show" });
      await m.paso();
    }
    expect(m.asuntos()).toEqual([]);
    await m.paso(170);
    expect(m.asuntos()).toEqual(["Resumen de errores: 192 avisos, 1 código"]);
    // Uno que sí dice en qué guion del sitio fue sigue siendo nuevo.
    m.llegan("SITIO-02", 1, { u: "freeze-Ab12Cd34.js:1:1" });
    await m.paso();
    expect(m.asuntos().at(-1)).toMatch(/^Error nuevo: .*SITIO 02, 1 aviso/);
  });
});

describe("el resumen del día", () => {
  it("sale a las 12:00 UTC con lo juntado desde el anterior, y sin errores no hay correo", async () => {
    const m = mundo();
    await m.paso();
    m.llegan("RED-01", 3, { s: "sellar" });
    m.llegan("CEL-07", 1, { p: "participar", s: "abrir" });
    m.cortes.push({ dia: "2026-11-14", motivo: MOTIVOS_DE_CORTE[0], n: 40 });
    await m.paso();
    expect(m.asuntos()).toEqual([]);
    await m.paso(170);
    expect(m.asuntos()).toEqual(["Resumen de errores: 4 avisos, 2 códigos"]);
    const t = m.correo.enviados[0]?.text ?? "";
    expect(t.indexOf("RED 01: 3")).toBeLessThan(t.indexOf("CEL 07: 1"));
    expect(t).toContain("dejaron afuera 40 avisos");
    await m.paso(24 * 60);
    expect(m.asuntos()).toHaveLength(1);
    m.llegan("CEL-07", 2, { p: "participar", s: "abrir" });
    await m.paso(24 * 60);
    expect(m.correo.enviados.at(-1)?.text).toContain("No estaban en el resumen anterior: CEL 07.");
  });

  it("un evento que cruza la medianoche UTC queda entero en un resumen", async () => {
    const m = mundo();
    await m.paso();
    await m.paso(4 * 60);
    m.llegan("RED-01", 2);
    await m.paso(12 * 60);
    m.llegan("RED-01", 3);
    await m.paso(11 * 60);
    expect(m.asuntos()).toEqual(["Resumen de errores: 5 avisos, 1 código"]);
  });
});

describe("el silencio no miente", () => {
  it("a la tercera vuelta sin leer avisa una vez, y avisa al volver", async () => {
    const m = mundo();
    await m.paso();
    m.servicio.falla = 503;
    for (let i = 0; i < SIN_LEER_MAX + 4; i++) await m.paso();
    expect(m.asuntos()).toEqual(["No podemos leer los errores de la gente"]);
    m.servicio.falla = null;
    await m.paso();
    await m.paso();
    expect(m.asuntos()).toEqual(["No podemos leer los errores de la gente", "Los errores de la gente se leen otra vez"]);
  });

  it("lo que llegó mientras no se podía leer sale al volver", async () => {
    const m = mundo();
    await m.paso();
    m.servicio.falla = "red";
    m.llegan("SELLO-02", 1, { s: "sortear" });
    await m.paso();
    m.servicio.falla = null;
    await m.paso();
    expect(m.asuntos()).toHaveLength(1);
  });

  it("el resumen del portero dice si los errores se están leyendo", async () => {
    const m = mundo();
    m.libro.datos.delete("memoria");
    await m.paso();
    await m.vuelta();
    expect(m.correo.enviados.at(-1)?.text).toContain("Errores de la gente: se están leyendo bien. Ninguno");
    const sin = mundo({ ERRORES_TOKEN: "" });
    sin.libro.datos.delete("memoria");
    await sin.vuelta();
    expect(sin.correo.enviados.at(-1)?.text).toContain("Errores de la gente: todavía no se leen");
  });
});

describe("si algo se rompe", () => {
  it("un correo que no sale se reintenta en la vuelta siguiente, con todo lo que llegó", async () => {
    const m = mundo();
    m.correo.falla = "E_LIMITE";
    m.llegan("SELLO-01", 1);
    await m.paso();
    m.correo.falla = null;
    m.llegan("SELLO-01", 1);
    await m.paso();
    expect(m.asuntos()).toEqual(["Error urgente: lo grabado no coincide (SELLO 01, 2 avisos)"]);
  });

  it("con el KV caído no manda nada ni se cae", async () => {
    const m = mundo();
    m.llegan("SELLO-01");
    m.libro.fallaLectura = true;
    await m.paso();
    expect(m.asuntos()).toEqual([]);
    m.libro.fallaLectura = false;
    await m.paso();
    expect(m.asuntos()).toHaveLength(1);
  });

  it("sin el enlace o sin la clave no hace nada", async () => {
    for (const falta of [{ ENLACES: undefined }, { ERRORES_TOKEN: undefined }]) {
      const m = mundo(falta);
      m.llegan("SELLO-01");
      await m.paso();
      expect(m.servicio.pedidos).toEqual([]);
      expect(m.libro.escrituras).toBe(0);
    }
  });

  it("corre aunque la vuelta del portero se caiga, y la falla sube igual", async () => {
    const m = mundo();
    m.llegan("SELLO-01");
    vi.useFakeTimers();
    vi.setSystemTime(T0 + VUELTA);
    vi.stubGlobal("fetch", m.dep.fetch);
    vi.spyOn(console, "log").mockImplementation(() => undefined);
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const env = new Proxy(m.env, { get: (o, k) => { if (k === "PORTERO_URL") throw new Error("entorno-roto"); return Reflect.get(o, k) as unknown; } });
    await expect(worker.scheduled({ scheduledTime: T0, cron: "" }, env, { waitUntil: () => undefined })).rejects.toThrow("entorno-roto");
    expect(m.asuntos()).toHaveLength(1);
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });
});

describe("cuida el plan gratis y a la gente", () => {
  it("sin errores escribe el KV una vez por hora, y lee sin pedir los conteos", async () => {
    const m = mundo();
    for (let i = 0; i < 24; i++) await m.paso();
    expect(m.libro.escrituras).toBeLessThanOrEqual(5);
    expect(new Set(m.servicio.pedidos)).toEqual(new Set([`/v1/errores Bearer ${CLAVE}`]));
  });

  it("la memoria no crece sin fin aunque inventen familias", async () => {
    const m = mundo();
    for (let i = 0; i < 1500; i++) m.llegan("SITIO-01", 2, { u: `a${i}-Ab12Cd34.js:1:1` });
    await m.paso();
    expect(Object.keys(m.estado().familias).length).toBeLessThanOrEqual(400);
    expect(Object.keys(m.estado().junto).length).toBeLessThanOrEqual(152);
  });

  it("al registro van solo cuentas: ni códigos, ni lugares, ni la clave", async () => {
    const m = mundo();
    m.llegan("PAGO-02", 1, { s: "pagar", m: "oficial", u: "saldo-Ab12Cd34.js:1:1" });
    await m.paso();
    m.servicio.falla = 401;
    await m.paso(HORA / MINUTO);
    expect(m.registro.join("\n")).not.toMatch(/PAGO|saldo-|oficial|clave-de-errores/);
  });

  it("lo que no está en las listas no llega al correo aunque lo diga el servicio", async () => {
    const m = mundo();
    m.llegan("SELLO-01", 1);
    Object.assign(m.filas[0] as object, { nombre: "Nora Quispe", con: { "Nora Quispe": 3, "chrome 143 android es 1": 1 } });
    m.filas.push({ ...(m.filas[0] as FilaDeError), u: "https://ejemplo.example.org" }, { ...(m.filas[0] as FilaDeError), k: "Nora Quispe" });
    await m.paso();
    expect(m.asuntos()).toEqual(["Error urgente: lo grabado no coincide (SELLO 01, 1 aviso)"]);
    expect(JSON.stringify(m.correo.enviados)).not.toMatch(/Nora|Quispe|ejemplo/);
  });
});

it("la familia no cambia al publicar: sin la huella del guion, sin la línea y sin la versión", () => {
  const f = { dia: "2026-12-16", c: "SITIO-01", p: "index", s: "otro", m: "prueba", v: "abc1234", t: "Error", k: "", u: "freeze-Ab12Cd34.js:1:1", n: 1, con: {} } as FilaDeError;
  expect(familia(f)).toBe(familia({ ...f, v: "def5678", u: "freeze-Zz99Yy88.js:2:900", s: "lista" }));
  expect(familia(f)).not.toBe(familia({ ...f, u: "draw-Ab12Cd34.js:1:1" }));
});
