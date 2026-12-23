// Cuántos ya entraron: el número de quien organiza y la memoria de un segundo, contra el servicio entero.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CUENTA_MS, MARCAS_POR_ENLACE, Presentes } from "./presentes";
import { ENLACES_EN_MEMORIA, Seguidas } from "./seguidas";
import servicio, { Almacen, Contador } from "./index";
import { espacioDe, ponerTimingSafeEqual } from "./servicio-falso";


ponerTimingSafeEqual();
const SITIO = "https://tinkazo.app";
let reloj = 0;
beforeEach(() => {
  // La memoria de un segundo vive en el módulo: cada prueba arranca mucho después de la anterior.
  reloj = Math.max(reloj, Date.UTC(2026, 11, 22)) + 86_400_000;
  vi.spyOn(Date, "now").mockImplementation(() => reloj);
});
afterEach(() => vi.restoreAllMocks());

const marca = (n: number): string => String(n).padStart(12, "0");

function mundo() {
  const env: Record<string, unknown> = {};
  const almacen = espacioDe(Almacen as never, () => env);
  let alObjeto = 0;
  const contado = { ...almacen, get: (id: { nombre: string }) => (id.nombre.startsWith("s-") && alObjeto++, almacen.get(id)) };
  Object.assign(env, { ALMACEN: contado, CONTADOR: espacioDe(Contador as never, () => env) });
  const llamar = (metodo: string, ruta: string, o: { cuerpo?: Uint8Array; permiso?: string } = {}): Promise<Response> => {
    const h = new Headers({ Origin: SITIO, "CF-Connecting-IP": "190.1.1.1" });
    if (o.permiso) h.set("Authorization", `Bearer ${o.permiso}`);
    if (o.cuerpo) h.set("Content-Length", String(o.cuerpo.length));
    return servicio.fetch(new Request(`https://c.tinkazo.app${ruta}`, { method: metodo, headers: h, ...(o.cuerpo ? { body: o.cuerpo as BodyInit } : {}) }), env as never);
  };
  const crear = async (cambia = true): Promise<{ id: string; borrar: string }> => (await llamar("POST", `/v1${cambia ? "?cambia=1" : ""}`, { cuerpo: new Uint8Array([1, 2, 3]) })).json() as Promise<{ id: string; borrar: string }>;
  const cuantos = async (e: { id: string; borrar: string }): Promise<unknown> => (await llamar("GET", `/v1/${e.id}/cuantos`, { permiso: e.borrar })).json();
  return { llamar, crear, cuantos, almacen, viajes: () => alObjeto };
}

describe("cuántos ya entraron", () => {
  it("cuenta celulares distintos, no lecturas, y los que se van dejan de contar", async () => {
    const m = mundo();
    const e = await m.crear();
    expect(await m.cuantos(e)).toEqual({ n: 0 });
    for (let vuelta = 0; vuelta < 3; vuelta++) {
      for (let i = 0; i < 42; i++) expect((await m.llamar("GET", `/v1/${e.id}?a=${marca(i)}`)).status).toBe(200);
      reloj += 3_000;
    }
    expect(await m.cuantos(e)).toEqual({ n: 42 });
    // Con la pantalla apagada un celular no lee, y sigue adentro.
    reloj += 40 * 60_000;
    expect(await m.cuantos(e)).toEqual({ n: 42 });
    reloj -= 40 * 60_000;
    // Quedan diez: a la hora los otros ya no cuentan.
    reloj += CUENTA_MS - 10_000;
    for (let i = 0; i < 10; i++) await m.llamar("GET", `/v1/${e.id}?a=${marca(i)}`);
    reloj += 20_000;
    await m.llamar("GET", `/v1/${e.id}?a=${marca(0)}`);
    expect(await m.cuantos(e)).toEqual({ n: 10 });
  });

  it("lo ve solo quien tiene el permiso del enlace", async () => {
    const m = mundo();
    const [e, otra] = [await m.crear(), await m.crear()];
    expect((await m.llamar("GET", `/v1/${e.id}/cuantos`)).status).toBe(401);
    expect((await m.llamar("GET", `/v1/${e.id}/cuantos`, { permiso: otra.borrar })).status).toBe(403);
    expect((await m.llamar("GET", "/v1/Zz000000/cuantos", { permiso: e.borrar })).status).toBe(404);
  });

  it("no escribe nada: ni la marca, ni la dirección, ni cuántos fueron", async () => {
    const m = mundo();
    const e = await m.crear();
    const antes = m.almacen.volcado();
    for (let i = 0; i < 20; i++) await m.llamar("GET", `/v1/${e.id}?a=${marca(i)}`);
    expect(m.almacen.volcado()).toBe(antes);
    // Si el objeto se apaga, el número se rehace con las lecturas que siguen.
    m.almacen.dormir();
    expect(await m.cuantos(e)).toEqual({ n: 0 });
    reloj += 3_000;
    for (let i = 0; i < 20; i++) await m.llamar("GET", `/v1/${e.id}?a=${marca(i)}`);
    reloj += 1_500;
    await m.llamar("GET", `/v1/${e.id}?a=${marca(0)}`);
    expect(await m.cuantos(e)).toEqual({ n: 20 });
  });

  it("dos mil celulares cada tres segundos le cuestan al objeto cerca de una lectura por segundo", async () => {
    const m = mundo();
    const e = await m.crear();
    const antes = m.viajes();
    // Diez segundos de una sala llena, repartidos: 667 lecturas por segundo.
    for (let paso = 0; paso < 100; paso++) {
      for (let k = 0; k < 67; k++) await m.llamar("GET", `/v1/${e.id}?a=${marca((paso * 67 + k) % 2_000)}`);
      reloj += 100;
    }
    expect(m.viajes() - antes).toBeLessThanOrEqual(11);
    reloj += 1_000;
    await m.llamar("GET", `/v1/${e.id}?a=${marca(0)}`);
    expect(await m.cuantos(e)).toEqual({ n: 2_000 });
  });

  it("lo que lee un celular no tiene más de un segundo y monedas, y quien reescribió lee lo suyo en el acto", async () => {
    const m = mundo();
    const e = await m.crear();
    const leer = async (): Promise<number> => new Uint8Array(await (await m.llamar("GET", `/v1/${e.id}?a=${marca(1)}`)).arrayBuffer())[0] ?? -1;
    expect(await leer()).toBe(1);
    expect((await m.llamar("PUT", `/v1/${e.id}`, { permiso: e.borrar, cuerpo: new Uint8Array([9]) })).status).toBe(204);
    expect(await leer()).toBe(9);
    await m.llamar("DELETE", `/v1/${e.id}`, { permiso: e.borrar });
    expect((await m.llamar("GET", `/v1/${e.id}?a=${marca(1)}`)).status).toBe(404);
  });

  it("un permiso inventado no vacía la memoria de un segundo: ni al borrar ni al reescribir", async () => {
    const m = mundo();
    const e = await m.crear();
    const leer = (): Promise<Response> => m.llamar("GET", `/v1/${e.id}?a=${marca(1)}`);
    await leer();
    expect((await m.llamar("DELETE", `/v1/${e.id}`, { permiso: "x".repeat(22) })).status).toBe(403);
    expect((await m.llamar("PUT", `/v1/${e.id}`, { permiso: "x".repeat(22), cuerpo: new Uint8Array([9]) })).status).toBe(403);
    const antes = m.viajes();
    await leer();
    expect(m.viajes()).toBe(antes);
  });

  it("sin la marca todo es como antes: cada lectura va al objeto y nadie cuenta", async () => {
    const m = mundo();
    const e = await m.crear();
    const antes = m.viajes();
    for (let i = 0; i < 5; i++) {
      const r = await m.llamar("GET", `/v1/${e.id}`);
      expect([r.headers.get("X-Enlace-Cambia"), r.headers.get("ETag"), r.headers.get("Cache-Control")]).toEqual(["1", '"1"', "no-cache"]);
    }
    expect(m.viajes() - antes).toBe(5);
    expect(await m.cuantos(e)).toEqual({ n: 0 });
  });

  it("un comprobante no cambia ni se cuenta, y una marca mal escrita no vale", async () => {
    const m = mundo();
    const [fijo, e] = [await m.crear(false), await m.crear()];
    const r = await m.llamar("GET", `/v1/${fijo.id}?a=${marca(1)}`);
    expect(r.headers.get("Cache-Control")).toBe("public, max-age=300");
    expect(await m.cuantos(fijo)).toEqual({ n: 0 });
    for (const x of ["", "Ana Quispe", "a".repeat(400), "<script>"]) await m.llamar("GET", `/v1/${e.id}?a=${encodeURIComponent(x)}`);
    expect(await m.cuantos(e)).toEqual({ n: 0 });
  });
});

describe("llenar el contador", () => {
  it("con marcas inventadas llega a su tope y no crece más, y las de verdad vuelven cuando esas vencen", () => {
    const p = new Presentes();
    p.sumar("Ataque01", Array.from({ length: MARCAS_POR_ENLACE + 500 }, (_, i) => marca(i)), 0);
    expect(p.cuantos("Ataque01", 0)).toBe(MARCAS_POR_ENLACE);
    p.sumar("Ataque01", [marca(999_999)], CUENTA_MS + 1);
    expect(p.cuantos("Ataque01", CUENTA_MS + 1)).toBe(1);
  });

  it("muchos enlaces llenos no ocupan más memoria ni dejan afuera al que se está leyendo", () => {
    const p = new Presentes({ porEnlace: 10, enTotal: 30 });
    p.sumar("DeVerdad", [marca(1), marca(2)], 0);
    for (let e = 0; e < 20; e++) p.sumar(`Falso${e}`, Array.from({ length: 10 }, (_, i) => marca(i)), 1);
    p.sumar("DeVerdad", [marca(1), marca(2)], 2);
    expect(p.cuantos("DeVerdad", 2)).toBe(2);
    const suma = Array.from({ length: 20 }, (_, e) => p.cuantos(`Falso${e}`, 2)).reduce((a, b) => a + b, 2);
    expect(suma).toBeLessThanOrEqual(30);
  });

  it("la memoria de un segundo recuerda unos pocos enlaces", () => {
    const s = new Seguidas<number>();
    for (let i = 0; i < ENLACES_EN_MEMORIA + 5; i++) s.guardar(`Enlace${i}`, i, 0);
    expect(s.leer("Enlace0", 1)).toBeNull();
    expect(s.leer(`Enlace${ENLACES_EN_MEMORIA + 4}`, 1)).toBe(ENLACES_EN_MEMORIA + 4);
  });

  it("al vencer va a buscarlo uno solo, y los demás esperan con lo que hay", () => {
    const s = new Seguidas<string>();
    s.guardar("Abcd1234", "vieja", 0);
    expect(s.leer("Abcd1234", 999)).toBe("vieja");
    expect(s.leer("Abcd1234", 1_001)).toBeNull();
    expect(s.leer("Abcd1234", 1_002)).toBe("vieja");
    // Si el que fue a buscarlo no vuelve, va otro.
    expect(s.leer("Abcd1234", 1_301)).toBeNull();
  });
});
