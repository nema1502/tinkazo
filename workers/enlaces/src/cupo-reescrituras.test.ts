// Qué gasta cada pedido de reescribir: el del dueño, un lugar de su conexión y del día. El que no trae el permiso, solo a sí mismo.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import servicio, { Almacen, Contador } from "./index";
import { PorConexion } from "./por-conexion";
import { espacioDe, ponerTimingSafeEqual } from "./servicio-falso";

ponerTimingSafeEqual();
/** Cada prueba, un año después de la anterior: lo que el servicio recuerda unos segundos no pasa de una a otra. */
let reloj = Date.UTC(2027, 0, 10, 20, 0);
beforeEach(() => {
  reloj += 365 * 86_400_000;
  vi.spyOn(Date, "now").mockImplementation(() => reloj);
});
afterEach(() => vi.restoreAllMocks());

const POR_HORA = 300;
const POR_DIA = 20_000;
const INVENTADO = "x".repeat(22);
const b64 = (b: Uint8Array): string => Buffer.from(b).toString("base64url");
const pedir = async (nombre: string): Promise<string> => b64(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(nombre))));

function mundo() {
  const env: Record<string, unknown> = {};
  const almacen = espacioDe(Almacen as never, () => env);
  Object.assign(env, { ALMACEN: almacen, CONTADOR: espacioDe(Contador as never, () => env) });
  const llamar = (metodo: string, ruta: string, o: { cuerpo?: Uint8Array | object; ip?: string; permiso?: string; version?: string } = {}): Promise<Response> => {
    const cuerpo = o.cuerpo === undefined ? null : o.cuerpo instanceof Uint8Array ? o.cuerpo : new TextEncoder().encode(JSON.stringify(o.cuerpo));
    const h = new Headers({ "CF-Connecting-IP": o.ip ?? "190.1.1.1", Origin: "https://tinkazo.app" });
    if (o.permiso) h.set("Authorization", `Bearer ${o.permiso}`);
    if (o.version) h.set("If-Match", o.version);
    if (cuerpo) h.set("Content-Length", String(cuerpo.length));
    return servicio.fetch(new Request(`https://c.tinkazo.app${ruta}`, { method: metodo, headers: h, ...(cuerpo ? { body: cuerpo as BodyInit } : {}) }), env as never);
  };
  const enlace = async (cambia = true): Promise<{ id: string; borrar: string }> =>
    (await (await llamar("POST", cambia ? "/v1?cambia=1" : "/v1", { cuerpo: new Uint8Array(300) })).json()) as { id: string; borrar: string };
  const poner = (id: string, permiso: string, o: { ip?: string; version?: string; datos?: Uint8Array } = {}) => llamar("PUT", `/v1/${id}`, { permiso, cuerpo: o.datos ?? new Uint8Array([1]), ...o });
  /** Lo que va contado hoy entre todos. Con `n`, lo deja en ese número. */
  const delDia = (n?: number): number => {
    const db = almacen.bases().get("cupos");
    const dia = `r:${new Date(reloj).toISOString().slice(0, 10)}`;
    if (n !== undefined) db?.prepare("INSERT OR REPLACE INTO cuotas (dia, n) VALUES (?, ?)").run(dia, n);
    return Number((db?.prepare("SELECT n FROM cuotas WHERE dia = ?").get(dia) as { n: number } | undefined)?.n ?? 0);
  };
  const bytes = async (id: string) => new Uint8Array(await (await llamar("GET", `/v1/${id}`)).arrayBuffer());
  /** Los topes, sin pasar por un enlace. */
  const cupos = almacen.get(almacen.idFromName("cupos")) as unknown as Pick<Almacen, "tomarReescritura" | "devolverReescritura">;
  return { llamar, enlace, poner, delDia, bytes, cupos };
}

describe("lo que gasta crear un enlace", () => {
  const crear = async (m: ReturnType<typeof mundo>, ip: string) => (await m.llamar("POST", "/v1", { cuerpo: new Uint8Array(300), ip })).status;

  it("en un wifi con IPv6 cada celular tiene sus 60 por hora", async () => {
    const m = mundo();
    for (let i = 0; i < 60; i++) expect(await crear(m, "2800:cd0:1:2::1")).toBe(201);
    expect(await crear(m, "2800:cd0:1:2::1")).toBe(429);
    expect(await crear(m, "2800:cd0:1:2::2")).toBe(201);
  });

  it("una conexión sola, con todas sus direcciones, crea hasta un cuarto de lo del día y deja lugar para las demás", async () => {
    const m = mundo();
    const hechas = async (n: number, ip: (i: number) => string) => (await Promise.all(Array.from({ length: n }, (_, i) => crear(m, ip(i))))).filter((s) => s === 201).length;
    expect(await hechas(700, (i) => `2800:cd0:1:${i.toString(16)}::1`)).toBe(500);
    expect(await crear(m, "2800:cd0:2::1")).toBe(201);
    expect(await crear(m, "181.1.1.1")).toBe(201);
    // Un día después vuelve a tener.
    reloj += 86_400_000;
    expect(await crear(m, "2800:cd0:1:9::1")).toBe(201);
  });

  it("un /64 solo, cambiando de dirección, no deja sin enlaces a quien está en otro /64 del mismo /48", async () => {
    const m = mundo();
    let ultimo: Response | null = null;
    let hechas = 0;
    for (let i = 0; i < 600; i++) {
      ultimo = await m.llamar("POST", "/v1", { cuerpo: new Uint8Array(300), ip: `2800:cd0:1:2::${(i + 1).toString(16)}` });
      if (ultimo.status === 201) hechas++;
    }
    expect(hechas).toBe(400);
    expect([ultimo?.status, ultimo?.headers.get("Retry-After"), await ultimo?.json()]).toEqual([429, "86400", { error: "cupo-dia" }]);
    expect(await crear(m, "2800:cd0:1:3::1")).toBe(201);
  });
});

describe("lo que gasta reescribir un enlace", () => {
  it("un pedido sin el permiso bueno no suma al total del día, exista el enlace o no", async () => {
    const m = mundo();
    const e = await m.enlace();
    for (let i = 0; i < POR_HORA / 2; i++) {
      expect((await m.poner("AAAAAAAA", INVENTADO, { ip: "181.1.1.1" })).status).toBe(404);
      expect((await m.poner(e.id, INVENTADO, { ip: "181.1.1.1" })).status).toBe(403);
    }
    expect(m.delDia()).toBe(0);
    const no = await m.poner(e.id, INVENTADO, { ip: "181.1.1.1" });
    expect([no.status, await no.json()]).toEqual([429, { error: "cupo-ip" }]);
    // Quien trae el permiso bueno sigue reescribiendo, también desde esa misma conexión.
    expect((await m.poner(e.id, e.borrar, { ip: "181.1.1.1" })).status).toBe(204);
    expect((await m.poner(e.id, e.borrar)).status).toBe(204);
    expect(m.delDia()).toBe(2);
  });

  it("lo bien hecho tiene su propio tope por conexión", async () => {
    const m = mundo();
    for (let i = 0; i < POR_HORA / 50; i++) {
      const e = await m.enlace();
      for (let j = 0; j < 50; j++) expect((await m.poner(e.id, e.borrar)).status).toBe(204);
    }
    const e = await m.enlace();
    const no = await m.poner(e.id, e.borrar);
    expect([no.status, await no.json()]).toEqual([429, { error: "cupo-ip" }]);
    expect((await m.poner(e.id, e.borrar, { ip: "181.2.2.2" })).status).toBe(204);
    expect(m.delDia()).toBe(POR_HORA + 1);
  });

  it("muchos a la vez no pasan el tope de la conexión ni el del día, y lo que no salió no queda contado", async () => {
    const m = mundo();
    const enlaces: { id: string; borrar: string }[] = [];
    for (let i = 0; i < 10; i++) enlaces.push(await m.enlace());
    // Cuatrocientos pedidos con su permiso, todos juntos, desde una sola conexión.
    const mandar = (ip: string, n: number) => Promise.all(Array.from({ length: n }, async (_, i) => (await m.poner(enlaces[i % 10]!.id, enlaces[i % 10]!.borrar, { ip })).status));
    const hechas = (x: number[]) => x.filter((s) => s === 204).length;
    expect(hechas(await mandar("190.5.5.5", 400))).toBe(POR_HORA);
    expect(m.delDia()).toBe(POR_HORA);
    m.delDia(POR_DIA - 4);
    expect(hechas(await mandar("190.6.6.6", 60))).toBe(4);
    expect(m.delDia()).toBe(POR_DIA);
  });

  it("con el día lleno, el que no trae el permiso recibe lo suyo y no aparta ningún lugar", async () => {
    const m = mundo();
    const e = await m.enlace();
    const toma = vi.spyOn(Almacen.prototype, "tomarReescritura");
    expect((await m.poner(e.id, INVENTADO)).status).toBe(403);
    expect((await m.poner(e.id, e.borrar, { version: '"9"' })).status).toBe(412);
    expect(toma).not.toHaveBeenCalled();
  });

  it("una conexión sola, con todas sus direcciones, reescribe hasta un cuarto de lo del día", async () => {
    const { cupos } = mundo();
    const tomar = async (n: number, ip: (i: number) => string) => {
      let hechas = 0;
      for (let i = 0; i < n; i++) if ((await cupos.tomarReescritura(ip(i))).ok) hechas++;
      return hechas;
    };
    // Lo que se devuelve no cuenta.
    expect(await tomar(1, () => "2800:300:6a00::1")).toBe(1);
    await cupos.devolverReescritura("2800:300:6a00::1");
    expect(await tomar(6_000, (i) => `2800:300:6a00:${i.toString(16)}::1`)).toBe(POR_DIA / 4);
    expect(await tomar(1, () => "2800:300:6a01::1")).toBe(1);
    // Una sala entera en doce horas seguidas, con todo lo que le deja su hora, entra, por IPv4 y por IPv6.
    let sala = 0;
    for (let h = 0; h < 12; h++, reloj += 3_600_000) sala += (await tomar(POR_HORA, () => "190.7.7.7")) + (await tomar(POR_HORA, () => "2800:300:6a02:1::7"));
    expect(sala).toBe(24 * POR_HORA);
    // Lo que sigue en el mismo /64 llega a su tope, y el de al lado todavía tiene lugar.
    for (let h = 0; h < 4; h++, reloj += 3_600_000) sala += await tomar(POR_HORA, () => "2800:300:6a02:1::7");
    expect(sala).toBe(12 * POR_HORA + 4_000);
    expect(await tomar(1, () => "2800:300:6a02:2::7")).toBe(1);
  });

  it("si no se puede devolver el lugar, la respuesta es la misma", async () => {
    const m = mundo();
    const e = await m.enlace();
    const dicho = vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.spyOn(Almacen.prototype, "devolverReescritura").mockRejectedValue(new Error("sin lugar"));
    // Las dos apartan su lugar antes de que ninguna escriba. Sin esperarse, la segunda a veces ya ve la versión nueva y no tiene qué devolver.
    const tomar = Almacen.prototype.tomarReescritura;
    let faltan = 2;
    let seguir = (): void => undefined;
    const juntas = new Promise<void>((listo) => (seguir = listo));
    vi.spyOn(Almacen.prototype, "tomarReescritura").mockImplementation(async function (this: Almacen, ...a) {
      if (--faltan === 0) seguir();
      await juntas;
      return tomar.apply(this, a);
    });
    // Dos con la misma versión a la vez: se escribe una, y la otra recibe el 412 de siempre.
    const dos = await Promise.all([m.poner(e.id, e.borrar, { version: '"1"' }), m.poner(e.id, e.borrar, { version: '"1"' })]);
    expect(dos.map((r) => r.status).sort()).toEqual([204, 412]);
    expect(dicho).toHaveBeenCalledTimes(1);
  });

  it("tampoco suma con el permiso bueno si el enlace no se puede reescribir o la versión es vieja", async () => {
    const m = mundo();
    const [fijo, cambia] = [await m.enlace(false), await m.enlace()];
    expect((await m.poner(fijo.id, fijo.borrar)).status).toBe(409);
    expect((await m.poner(cambia.id, cambia.borrar, { version: '"7"' })).status).toBe(412);
    expect(m.delDia()).toBe(0);
    reloj += 7 * 3_600_000;
    expect((await m.poner(cambia.id, cambia.borrar)).status).toBe(409);
    expect(m.delDia()).toBe(0);
  });

  it("muchos pedidos iguales a la vez suman solo los que de verdad se escribieron", async () => {
    const m = mundo();
    const e = await m.enlace();
    const estados = await Promise.all(Array.from({ length: 20 }, async () => (await m.poner(e.id, e.borrar, { version: '"1"' })).status));
    expect(estados.filter((x) => x === 204)).toHaveLength(1);
    expect(m.delDia()).toBe(1);
  });

  it("otra persona del mismo bloque IPv6 grande no gasta las reescrituras de quien trae su permiso", async () => {
    const m = mundo();
    for (let i = 0; i < POR_HORA / 50; i++) {
      const suyo = await m.enlace();
      for (let j = 0; j < 50; j++) expect((await m.poner(suyo.id, suyo.borrar, { ip: `2800:300:6a00:1::${(j + 1).toString(16)}` })).status).toBe(204);
    }
    const e = await m.enlace();
    // Su propio /64 está lleno, con cualquiera de sus direcciones. El de al lado, en el mismo /48, no.
    expect((await m.poner(e.id, e.borrar, { ip: "2800:300:6a00:1::ffff" })).status).toBe(429);
    expect((await m.poner(e.id, e.borrar, { ip: "2800:300:6a00:2::1" })).status).toBe(204);
  });

  it("sin el permiso, las direcciones de un mismo bloque IPv6 son una sola conexión", async () => {
    const m = mundo();
    let ultimo: Response | null = null;
    for (let i = 0; i <= POR_HORA; i++) ultimo = await m.poner("AAAAAAAA", INVENTADO, { ip: `2800:300:6a00:${(i % 7).toString(16)}::${(i + 1).toString(16)}` });
    expect([ultimo?.status, await ultimo?.json()]).toEqual([429, { error: "cupo-ip" }]);
    expect((await m.poner("AAAAAAAA", INVENTADO, { ip: "2800:300:6a01::1" })).status).toBe(404);
  });

  it("con el día lleno no se escribe nada, tampoco con el permiso bueno", async () => {
    const m = mundo();
    const e = await m.enlace();
    m.delDia(POR_DIA - 1);
    expect((await m.poner(e.id, e.borrar, { datos: new Uint8Array([2, 2]) })).status).toBe(204);
    expect(m.delDia()).toBe(POR_DIA);
    const no = await m.poner(e.id, e.borrar, { datos: new Uint8Array([3, 3]) });
    expect([no.status, no.headers.get("Retry-After"), await no.json()]).toEqual([429, "86400", { error: "cupo-dia" }]);
    expect(await m.bytes(e.id)).toEqual(new Uint8Array([2, 2]));
  });
});

describe("lo que gasta mover o confirmar un nombre", () => {
  it("suma al total del día solo con el permiso del nombre", async () => {
    const m = mundo();
    const [suyo, ajeno] = [await m.enlace(), await m.enlace()];
    const cuerpo = (e: { id: string; borrar: string }) => ({ e: e.id, p: e.borrar, d: b64(crypto.getRandomValues(new Uint8Array(200))) });
    const ruta = `/v1/nombres/${await pedir("devfest")}`;
    const { permiso } = (await (await m.llamar("POST", ruta, { cuerpo: cuerpo(suyo) })).json()) as { permiso: string };
    // Con un enlace propio y un permiso inventado, sobre un nombre que existe y sobre uno que no.
    for (let i = 0; i < 5; i++) {
      expect((await m.llamar("PUT", ruta, { permiso: INVENTADO, ip: "181.4.4.4", cuerpo: cuerpo(ajeno) })).status).toBe(403);
      expect((await m.llamar("PUT", `/v1/nombres/${await pedir(`otro-${i}`)}`, { permiso: INVENTADO, ip: "181.4.4.4", cuerpo: cuerpo(ajeno) })).status).toBe(404);
    }
    expect(m.delDia()).toBe(0);
    expect((await m.llamar("PUT", ruta, { permiso, cuerpo: cuerpo(suyo) })).status).toBe(204);
    expect(m.delDia()).toBe(1);
    m.delDia(POR_DIA);
    const no = await m.llamar("PUT", ruta, { permiso, cuerpo: cuerpo(suyo) });
    expect([no.status, await no.json()]).toEqual([429, { error: "cupo-dia" }]);
  });

  it("con lo propio del enlace también cuenta en el cuarto del día de su conexión, y ese no se pasa", async () => {
    const m = mundo();
    const suyo = await m.enlace();
    const cuerpo = { e: suyo.id, p: suyo.borrar, d: b64(crypto.getRandomValues(new Uint8Array(200))) };
    const ruta = `/v1/nombres/${await pedir("devfest")}`;
    const { permiso } = (await (await m.llamar("POST", ruta, { cuerpo })).json()) as { permiso: string };
    const confirmar = async () => m.llamar("PUT", ruta, { permiso, cuerpo });
    /** Reescrituras de su conexión, sin pasar por un enlace. */
    const gastar = async (n: number) => {
      for (let i = 0; i < n; i++) expect(await m.cupos.tomarReescritura("190.1.1.1")).toEqual({ ok: true });
    };
    for (let h = 0; h < 15; h++, reloj += 3_600_000) await gastar(POR_HORA);
    await gastar(199);
    reloj += 3_600_000;
    await gastar(POR_HORA);
    // La hora está llena y le queda una en el día: sale por lo propio del enlace, y es la última.
    expect((await confirmar()).status).toBe(204);
    const no = await confirmar();
    expect([no.status, no.headers.get("Retry-After"), await no.json()]).toEqual([429, "86400", { error: "cupo-dia" }]);
    // La de otra conexión sigue.
    expect(await m.cupos.tomarReescritura("181.9.9.9")).toEqual({ ok: true });
  });
});

describe("el recuerdo de cada conexión", () => {
  it("con el mapa lleno sale la más vieja, y las demás siguen contadas", () => {
    const p = new PorConexion(2, 3);
    for (const c of ["a", "b", "b", "c", "c"]) p.sumar(c, 1_000);
    expect(["a", "b", "c"].map((c) => p.cabe(c, 1_000))).toEqual([true, false, false]);
    p.sumar("d", 2_000);
    p.sumar("e", 2_000);
    // Salieron «a» y «b»: «c» sigue sin lugar.
    expect(["b", "c", "d"].map((c) => p.cabe(c, 2_000))).toEqual([true, false, true]);
  });

  it("pasada la hora vuelve a cero, y su hora nueva cuenta como la más nueva", () => {
    const p = new PorConexion(1, 2);
    p.sumar("a", 0);
    p.sumar("b", 10);
    expect(p.cabe("a", 3_599_999)).toBe(false);
    expect(p.cabe("a", 3_600_000)).toBe(true);
    p.sumar("a", 3_600_000);
    p.sumar("c", 3_600_001);
    expect([p.cabe("a", 3_600_001), p.cabe("b", 3_600_001)]).toEqual([false, true]);
  });

  it("devolver una deja lugar para otra, y nunca baja de cero", () => {
    const p = new PorConexion(1);
    p.sumar("a", 0);
    for (let i = 0; i < 3; i++) p.devolver("a");
    p.devolver("nadie");
    p.sumar("a", 1);
    expect([p.cabe("a", 1), p.cabe("nadie", 1)]).toEqual([false, true]);
  });
});
