// @vitest-environment jsdom
// De un nombre a su enlace, contra el código del servicio: qué viaja, qué se guarda y qué no puede leer nadie desde adentro.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { llavesDe } from "./clave";
import { type Enlace, abrirNombre, campanaValida, crearPorta, dejar, estaLibre, llevar, tomar } from "./red";
import { paraBuscar } from "./reglas";
import { servicioDeVerdad } from "./ayuda-de-pruebas";
import { crearHoja } from "../juntos/pizarra";
import { descifrar } from "../enlace-corto";

type Servicio = Awaited<ReturnType<typeof servicioDeVerdad>>;
let s: Servicio;
const noche = async (): Promise<Enlace> => {
  const h = await crearHoja({ x: "e" }, s);
  if (!h) throw new Error("no nació la hoja");
  return { id: h.id, clave: h.clave, permiso: h.permiso };
};
let dia = Date.UTC(2027, 0, 1);
beforeEach(async () => {
  // Lo que el servicio recuerda unos segundos no pasa de una prueba a la otra.
  dia += 40 * 86_400_000;
  vi.spyOn(Date, "now").mockReturnValue(dia);
  s = await servicioDeVerdad();
});

describe("las dos llaves de un nombre", () => {
  it("son distintas, siempre las mismas, y otro nombre da otras", async () => {
    const [a, b, otra] = await Promise.all([llavesDe("devfest"), llavesDe("devfest"), llavesDe("devfesd")]);
    expect(a).toEqual(b);
    expect(a.pedir).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(a.abrir).toHaveLength(16);
    expect(otra.pedir).not.toBe(a.pedir);
    expect(Buffer.from(a.pedir, "base64url").subarray(0, 16).equals(Buffer.from(a.abrir))).toBe(false);
    // Escrita: si cambia, los nombres que ya se eligieron dejan de abrir.
    expect(a.pedir).toBe("KqSeW-8tOxtbDJdtmK5LJv1sPU6qzepHOAl4WkA4B7k");
  });
});

describe("un nombre de punta a punta", () => {
  it("se elige, se abre escrito con o sin guion, se lleva a otro enlace y se deja", async () => {
    const e = await noche();
    expect(await estaLibre("dev-fest", s)).toBe("libre");
    const t = await tomar("dev-fest", e, s);
    if (!t.ok) throw new Error(t.motivo);
    expect(await estaLibre("devfest", s)).toBe("no");
    s.desde("181.1.1.1");
    for (const x of ["dev-fest", "devfest"]) expect(await abrirNombre(x, s)).toEqual({ id: e.id, clave: e.clave });
    const otra = await noche();
    expect(await llevar("dev-fest", t.permiso, otra, s)).toBe("listo");
    expect(await abrirNombre("devfest", s)).toEqual({ id: otra.id, clave: otra.clave });
    expect(await llevar("dev-fest", "x".repeat(22), otra, s)).toBe("perdido");
    expect(await dejar("dev-fest", t.permiso, s)).toBe(true);
    expect(await abrirNombre("devfest", s)).toEqual({ error: "no-existe" });
  });

  it("una campaña lleva su dirección adentro, y solo la de la página del celular", async () => {
    const p = await crearPorta(s);
    if (!p) throw new Error("no nació");
    const ruta = "/participar.html?c=cafe-del-centro-k7m2&s=aB3dE6gH&p=Zx8Qw2Er5Ty1&red=oficial#jDOoY026Kq3n2x37-FP-3g";
    expect(campanaValida(ruta)).toBe(true);
    expect((await tomar("cafe-del-centro", { ...p, campana: ruta }, s)).ok).toBe(true);
    expect(await abrirNombre("cafe-del-centro", s)).toMatchObject({ campana: ruta });
    for (const mala of ["https://otro.example/participar.html?c=a&s=aB3dE6gH#jDOoY026Kq3n2x37-FP-3g", "//otro.example", "javascript:alert(1)", "/verificar.html#z1", "/participar.html?c=x#y", ruta.replace("#", "#<b>"), 7]) expect(campanaValida(mala), String(mala)).toBe(false);
    // Una mala que alguien guarde por su cuenta no abre.
    const q = await crearPorta(s);
    if (!q) throw new Error("no nació");
    await tomar("otra-cosa", { ...q, campana: "//otro.example/x" }, s);
    expect(await abrirNombre("otra-cosa", s)).toEqual({ error: "no-existe" });
  });

  it("con internet cortado, o con el servicio de antes, no lanza: dice que no se pudo", async () => {
    const e = await noche();
    s.sinInternet(true);
    expect([await estaLibre("devfest", s), await abrirNombre("devfest", s)]).toEqual(["red", { error: "red" }]);
    expect(await tomar("devfest", e, s)).toEqual({ ok: false, motivo: "red" });
    // El de antes no conoce la ruta y contesta 404, como a cualquier cosa que no tiene.
    const deAntes = { fetch: (async () => new Response('{"error":"no-existe"}', { status: 404 })) as typeof fetch };
    expect(await estaLibre("devfest", deAntes)).toBe("red");
    expect(await tomar("devfest", e, deAntes)).toEqual({ ok: false, motivo: "red" });
    expect(await abrirNombre("devfest", deAntes)).toEqual({ error: "no-existe" });
    // Y no se entiende como que el nombre ya no es suyo.
    expect([await llevar("devfest", "x".repeat(22), e, deAntes), await dejar("devfest", "x".repeat(22), deAntes)]).toEqual(["red", false]);
  });
});

describe("una marca que se dio a mano", () => {
  it("la puede tomar solo el enlace al que se le guardó, y guardada por otro lado no abre", async () => {
    const e = await noche();
    // Alguien la guarda por su cuenta, sin pasar por la página: es como si no estuviera.
    const otro = await noche();
    expect((await tomar("banco-tal", otro, s)).ok).toBe(true);
    s.desde("181.1.1.6");
    expect(await abrirNombre("banco-tal", s)).toEqual({ error: "no-existe" });
    expect([await estaLibre("banco-tal", s), await estaLibre("banco-tal", s, e.id)]).toEqual(["no", "no"]);
    // Tinkazo se la guarda a la marca: a nadie más se le dice que está libre, ni la puede tomar.
    expect(await s.deTinkazo("banco-tal", `reserva&para=${e.id}`)).toBe(204);
    expect([await estaLibre("banco-tal", s, e.id), await estaLibre("bancotal", s, otro.id), await estaLibre("banco-otro", s, e.id)]).toEqual(["libre", "no", "no"]);
    expect(await tomar("banco-tal", otro, s)).toEqual({ ok: false, motivo: "no" });
    const t = await tomar("banco-tal", e, s);
    if (!t.ok) throw new Error(t.motivo);
    vi.mocked(Date.now).mockReturnValue((dia += 60_000));
    expect(await abrirNombre("bancotal", s)).toEqual({ id: e.id, clave: e.clave });
    // Y la lleva a su evento siguiente sin pedirla otra vez.
    const que = await noche();
    expect(await llevar("banco-tal", t.permiso, que, s)).toBe("listo");
    expect(await abrirNombre("banco-tal", s)).toEqual({ id: que.id, clave: que.clave });
  });
});

describe("leer desde adentro del servicio", () => {
  it("lo que llega y lo que se guarda no dice el nombre, ni la clave del enlace, y todo mide lo mismo", async () => {
    const e = await noche();
    const cuerpos: string[] = [];
    const mira = { fetch: (async (u: string, i: RequestInit = {}) => (cuerpos.push(u + String(i.body ?? "")), s.fetch(u, i))) as unknown as typeof fetch };
    await tomar("devfest", e, mira);
    const p = await crearPorta(s);
    if (!p) throw new Error("no nació");
    await tomar("cafe-del-centro", { ...p, campana: "/participar.html?c=cafe-del-centro-k7m2&s=aB3dE6gH#jDOoY026Kq3n2x37-FP-3g" }, mira);
    const todo = cuerpos.join("\n") + s.almacen.volcado();
    for (const x of ["devfest", "cafe-del-centro", e.clave]) expect(todo, x).not.toContain(x);
    const largos = cuerpos.filter((c) => c.includes("{")).map((c) => (JSON.parse(c.slice(c.indexOf("{"))) as { d: string }).d.length);
    expect(new Set(largos).size).toBe(1);
  });

  it("con lo guardado en la mano hay que adivinar el nombre: con uno que no es no se abre, y con el que es, sí", async () => {
    const e = await noche();
    await tomar("devfest", e, s);
    const filas = [...s.almacen.bases().values()].flatMap((db) => (db.prepare("SELECT name FROM sqlite_master WHERE name = 'nombres'").all().length ? (db.prepare("SELECT id, datos FROM nombres").all() as { id: string; datos: Uint8Array }[]) : []));
    expect(filas).toHaveLength(1);
    const datos = new Uint8Array(filas[0]?.datos ?? []);
    for (const malo of ["devfesd", "feria"]) await expect(descifrar(datos, (await llavesDe(paraBuscar(malo))).abrir)).rejects.toThrow();
    // Lo que la guía dice que no se cubre: quien acierta el nombre, entra.
    expect(JSON.parse(await descifrar(datos, (await llavesDe("devfest")).abrir))).toMatchObject({ i: e.id, k: e.clave });
  });
});
