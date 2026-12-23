// Los nombres de los enlaces, contra el servicio entero (`index.ts`) con sus bases en memoria: lo de todos los días y los ataques.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TOPES_DE_NOMBRES, VIVE_MS } from "./nombres";
import servicio, { Almacen, Contador } from "./index";
import { espacioDe, ponerTimingSafeEqual } from "./servicio-falso";


ponerTimingSafeEqual();
/** Cada prueba arranca un año después de la anterior: lo que el servicio recuerda unos segundos no pasa de una a la otra. */
let T0 = Date.UTC(2026, 11, 22, 20, 0);
const DIA = 86_400_000;
const ADMIN = "un-secreto-de-prueba-de-mas-de-32-caracteres";
const SITIO = "https://tinkazo.app";

const b64 = (b: Uint8Array): string => Buffer.from(b).toString("base64url");
/** Con qué se pide un nombre: el servicio no sabe cuál es, así que en estas pruebas alcanza con 32 bytes distintos por nombre. */
const pedir = async (nombre: string): Promise<string> => b64(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(nombre))));
const cifrado = (n = 200): string => b64(crypto.getRandomValues(new Uint8Array(n)));

function mundo() {
  const env: Record<string, unknown> = { ADMIN_TOKEN: ADMIN };
  const almacen = espacioDe(Almacen as never, () => env);
  const contador = espacioDe(Contador as never, () => env);
  Object.assign(env, { ALMACEN: almacen, CONTADOR: contador });
  const llamar = (metodo: string, ruta: string, o: { cuerpo?: unknown; ip?: string; permiso?: string; origen?: string | null } = {}): Promise<Response> => {
    const cuerpo = o.cuerpo === undefined ? undefined : o.cuerpo instanceof Uint8Array ? o.cuerpo : JSON.stringify(o.cuerpo);
    const h = new Headers({ "CF-Connecting-IP": o.ip ?? "190.1.1.1" });
    if (o.origen !== null) h.set("Origin", o.origen ?? SITIO);
    if (o.permiso) h.set("Authorization", `Bearer ${o.permiso}`);
    if (cuerpo !== undefined) h.set("Content-Length", String(typeof cuerpo === "string" ? new TextEncoder().encode(cuerpo).length : cuerpo.length));
    return servicio.fetch(new Request(`https://c.tinkazo.app${ruta}`, { method: metodo, headers: h, ...(cuerpo === undefined ? {} : { body: cuerpo as BodyInit }) }), env as never);
  };
  /** Un enlace de una noche, como lo crea el sitio. */
  const enlace = async (ip?: string): Promise<{ id: string; borrar: string }> => {
    const r = await llamar("POST", "/v1?cambia=1", { cuerpo: new Uint8Array(300), ...(ip ? { ip } : {}) });
    expect(r.status).toBe(201);
    return (await r.json()) as { id: string; borrar: string };
  };
  const tomar = async (nombre: string, e: { id: string; borrar: string }, o: { ip?: string; datos?: string } = {}) => {
    const r = await llamar("POST", `/v1/nombres/${await pedir(nombre)}`, { ...(o.ip ? { ip: o.ip } : {}), cuerpo: { e: e.id, p: e.borrar, d: o.datos ?? cifrado() } });
    return { estado: r.status, ...((await r.json()) as { permiso?: string; error?: string }) };
  };
  const abrir = async (nombre: string, ip = "190.9.9.9") => llamar("GET", `/v1/nombres/${await pedir(nombre)}`, { ip });
  const libre = async (nombre: string, ip = "190.1.1.1") => {
    const r = await llamar("GET", `/v1/nombres/${await pedir(nombre)}/libre`, { ip });
    return { estado: r.status, cuerpo: (await r.json()) as unknown };
  };
  /** Lo que lleva gastado un tope, sumado entre todas las conexiones. Con `n`, lo deja en ese número: gastarlo de a uno tarda. */
  const gastado = (tope: string, n?: number): number => {
    const db = almacen.bases().get("cupos");
    if (n !== undefined) db?.prepare("UPDATE cupos_nombres SET n = ? WHERE clave LIKE ?").run(n, `${tope} %`);
    return Number((db?.prepare("SELECT SUM(n) AS n FROM cupos_nombres WHERE clave LIKE ?").get(`${tope} %`) as { n: number | null } | undefined)?.n ?? 0);
  };
  return { llamar, enlace, tomar, abrir, libre, almacen, contador, gastado };
}

let reloj = T0;
beforeEach(() => {
  T0 += 365 * DIA;
  reloj = T0;
  vi.spyOn(Date, "now").mockImplementation(() => reloj);
});
afterEach(() => vi.restoreAllMocks());

describe("un nombre para un enlace", () => {
  it("lo toma quien tiene el permiso del enlace, y abre los mismos bytes desde cualquier lado", async () => {
    const m = mundo();
    const e = await m.enlace();
    expect(await m.libre("devfest")).toEqual({ estado: 200, cuerpo: { libre: true } });
    const datos = cifrado();
    const t = await m.tomar("devfest", e, { datos });
    expect(t.estado).toBe(201);
    expect(t.permiso).toMatch(/^[A-Za-z0-9_-]{22}$/);
    const r = await m.abrir("devfest");
    expect(r.status).toBe(200);
    expect(b64(new Uint8Array(await r.arrayBuffer()))).toBe(datos);
    expect(r.headers.get("Cache-Control")).toContain("no-store");
    expect(r.headers.get("Strict-Transport-Security")).toBeTruthy();
  });

  it("saber si está libre contesta solo libre o no, igual para uno en uso que para uno que descansa", async () => {
    const m = mundo();
    const e = await m.enlace();
    const t = await m.tomar("devfest", e);
    expect((await m.libre("devfest")).cuerpo).toEqual({ libre: false });
    reloj += 2 * 3_600_000;
    await m.llamar("DELETE", `/v1/nombres/${await pedir("devfest")}`, { permiso: t.permiso as string });
    expect((await m.libre("devfest")).cuerpo).toEqual({ libre: false });
    expect((await m.abrir("devfest")).status).toBe(404);
  });

  it("se cambia por otro en un solo pedido: si el nuevo está ocupado, el de antes no se pierde", async () => {
    const m = mundo();
    const [mia, otra] = [await m.enlace(), await m.enlace()];
    await m.tomar("devfest", mia);
    await m.tomar("feria", otra);
    expect(await m.tomar("feria", mia)).toMatchObject({ estado: 409, error: "no-disponible" });
    expect((await m.abrir("devfest")).status).toBe(200);
    expect((await m.tomar("devfest-2026", mia)).estado).toBe(201);
    expect((await m.abrir("devfest")).status).toBe(404);
    expect((await m.abrir("devfest-2026")).status).toBe(200);
    // Uno que se tomó recién y se cambió descansa igual: ya se pudo dictar o proyectar.
    expect((await m.libre("devfest")).cuerpo).toEqual({ libre: false });
  });

  it("se lleva a otro enlace con su permiso: la noche que siguió en otra pizarra", async () => {
    const m = mundo();
    const [antes, despues] = [await m.enlace(), await m.enlace()];
    const t = await m.tomar("devfest", antes);
    const datos = cifrado();
    const r = await m.llamar("PUT", `/v1/nombres/${await pedir("devfest")}`, { permiso: t.permiso as string, cuerpo: { e: despues.id, p: despues.borrar, d: datos } });
    expect(r.status).toBe(204);
    expect(b64(new Uint8Array(await (await m.abrir("devfest")).arrayBuffer()))).toBe(datos);
    // El enlace de antes quedó sin nombre, y puede llevar otro.
    expect((await m.tomar("la-de-antes", antes)).estado).toBe(201);
    // Y el de ahora lleva uno solo: con otro, deja el que trajo.
    expect((await m.tomar("la-de-ahora", despues)).estado).toBe(201);
    expect((await m.abrir("devfest", "190.9.9.8")).status).toBe(404);
  });

  it("el que se cambió por otro espera a su dueño: lo vuelve a usar con su permiso o desde el mismo enlace, y nadie más", async () => {
    const m = mundo();
    const [mia, otra, ajena] = [await m.enlace(), await m.enlace(), await m.enlace("200.2.2.2")];
    const t = await m.tomar("devfest", mia);
    reloj += 2 * 3_600_000;
    expect((await m.tomar("feria", mia)).estado).toBe(201);
    expect((await m.abrir("devfest")).status).toBe(404);
    expect((await m.tomar("devfest", ajena, { ip: "200.2.2.2" })).estado).toBe(409);
    // Con el enlace que lo llevaba, sin su permiso.
    const vuelto = await m.tomar("devfest", mia);
    expect(vuelto.estado).toBe(201);
    expect([(await m.abrir("devfest")).status, (await m.abrir("feria")).status]).toEqual([200, 404]);
    expect(m.gastado("todos")).toBe(2);
    // Y con su permiso, aunque la noche ya tenga otro enlace. El de antes de recuperarlo ya no anda.
    reloj += 2 * 3_600_000;
    await m.tomar("feria", mia);
    const mover = async (permiso: string) => (await m.llamar("PUT", `/v1/nombres/${await pedir("devfest")}`, { permiso, cuerpo: { e: otra.id, p: otra.borrar, d: cifrado() } })).status;
    expect(await mover(t.permiso as string)).toBe(404);
    expect(await mover(vuelto.permiso as string)).toBe(204);
    expect((await m.abrir("devfest")).status).toBe(200);
    // A los treinta días sin volver, es de quien lo pida.
    await m.llamar("DELETE", `/v1/nombres/${await pedir("devfest")}`, { permiso: vuelto.permiso as string });
    reloj += VIVE_MS + 1;
    expect(await mover(vuelto.permiso as string)).toBe(404);
    expect((await m.tomar("devfest", ajena, { ip: "200.2.2.2" })).estado).toBe(201);
  });

  it("si la respuesta se perdió, el mismo enlace lo vuelve a pedir y recibe un permiso que anda", async () => {
    const m = mundo();
    const e = await m.enlace();
    // Este permiso nunca le llegó a nadie.
    const perdido = (await m.tomar("devfest", e)).permiso as string;
    const datos = cifrado();
    const t = await m.tomar("devfest", e, { datos });
    expect(t.estado).toBe(201);
    expect(b64(new Uint8Array(await (await m.abrir("devfest")).arrayBuffer()))).toBe(datos);
    expect(m.gastado("todos")).toBe(1);
    const p = await pedir("devfest");
    expect((await m.llamar("DELETE", `/v1/nombres/${p}`, { permiso: perdido })).status).toBe(403);
    expect((await m.llamar("DELETE", `/v1/nombres/${p}`, { permiso: t.permiso as string })).status).toBe(204);
  });

  it("si la respuesta se perdió y prefiere otro nombre, lo toma, y el que quedó sin dueño se suelta", async () => {
    const m = mundo();
    const e = await m.enlace();
    await m.tomar("devfest", e);
    expect((await m.tomar("feria", e)).estado).toBe(201);
    expect((await m.abrir("devfest")).status).toBe(404);
    expect((await m.libre("devfest")).cuerpo).toEqual({ libre: false });
    // Llevando uno que ya era suyo, igual.
    const [otra, t] = [await m.enlace(), await m.tomar("feria", e)];
    await m.tomar("perdido", otra);
    expect((await m.llamar("PUT", `/v1/nombres/${await pedir("feria")}`, { permiso: t.permiso as string, cuerpo: { e: otra.id, p: otra.borrar, d: cifrado() } })).status).toBe(204);
    expect((await m.abrir("perdido")).status).toBe(404);
  });

  it("si el suyo venció y ahora es de otra persona, el enlace elige otro y no toca el ajeno", async () => {
    const m = mundo();
    const [mia, ajena] = [await m.enlace(), await m.enlace("200.2.2.2")];
    await m.tomar("devfest", mia);
    reloj += 2 * VIVE_MS + 1;
    expect((await m.tomar("devfest", ajena, { ip: "200.2.2.2" })).estado).toBe(201);
    expect((await m.tomar("feria", mia)).estado).toBe(201);
    expect((await m.abrir("devfest")).status).toBe(200);
  });

  it("dura mientras se usa y treinta días más, y usarse es que su enlace siga vivo", async () => {
    const m = mundo();
    const e = await m.enlace();
    await m.tomar("devfest", e);
    // Alguien entra cada veinte días, durante cuatro meses.
    for (let i = 0; i < 6; i++) {
      reloj += 20 * DIA;
      expect((await m.abrir("devfest")).status).toBe(200);
    }
    // Se borra el enlace (la noche terminó): entrar ya no lo renueva.
    await m.llamar("DELETE", `/v1/${e.id}`, { permiso: e.borrar });
    reloj += 20 * DIA;
    expect((await m.abrir("devfest")).status).toBe(200);
    reloj += 10 * DIA + 1;
    expect((await m.abrir("devfest")).status).toBe(404);
  });

  it("el que venció descansa otros treinta días, como el que se dejó: no abre, nadie más lo toma y su dueño lo recupera", async () => {
    const m = mundo();
    const [mia, otra, ajena] = [await m.enlace(), await m.enlace(), await m.enlace("200.2.2.2")];
    const t = await m.tomar("devfest", mia);
    reloj += VIVE_MS + 1;
    expect((await m.abrir("devfest")).status).toBe(404);
    expect((await m.libre("devfest")).cuerpo).toEqual({ libre: false });
    reloj += 29 * DIA;
    expect((await m.tomar("devfest", ajena, { ip: "200.2.2.2" })).estado).toBe(409);
    expect((await m.llamar("PUT", `/v1/nombres/${await pedir("devfest")}`, { permiso: t.permiso as string, cuerpo: { e: otra.id, p: otra.borrar, d: cifrado() } })).status).toBe(204);
    expect((await m.abrir("devfest")).status).toBe(200);
    // Sin volver nunca, a los sesenta días es de quien lo pida.
    reloj += 2 * VIVE_MS;
    expect((await m.tomar("devfest", ajena, { ip: "200.2.2.2" })).estado).toBe(201);
  });

  it("que se sigue usando se anota una vez por día, entren los que entren", async () => {
    const m = mundo();
    const e = await m.enlace();
    await m.tomar("devfest", e);
    const p = await pedir("devfest");
    const db = [...m.almacen.bases()].find(([n]) => n === `n-${p[0]}`)?.[1];
    const vence = (): unknown => (db?.prepare("SELECT vence FROM nombres WHERE id = ?").get(p) as { vence: number }).vence;
    expect(vence()).toBe(T0 + VIVE_MS);
    reloj += DIA + 1;
    await m.abrir("devfest");
    const anotado = vence();
    expect(anotado).toBe(reloj + VIVE_MS);
    reloj += 60_000;
    for (let i = 0; i < 5; i++) await m.abrir("devfest", `190.7.7.${i}`);
    expect(vence()).toBe(anotado);
  });
});

describe("lo que no se deja hacer", () => {
  it("quedarse con uno ajeno: ni tomarlo, ni llevarlo a otro lado, ni soltarlo, ni con el permiso de otro enlace", async () => {
    const m = mundo();
    const [mia, ajena] = [await m.enlace(), await m.enlace("200.2.2.2")];
    const t = await m.tomar("devfest", mia);
    const mio = await m.tomar("otro-mio", ajena, { ip: "200.2.2.2" });
    const p = await pedir("devfest");
    expect((await m.tomar("devfest", ajena, { ip: "200.2.2.2" })).estado).toBe(409);
    for (const permiso of [mio.permiso as string, ajena.borrar, mia.borrar, "x".repeat(22)]) {
      expect((await m.llamar("PUT", `/v1/nombres/${p}`, { permiso, cuerpo: { e: ajena.id, p: ajena.borrar, d: cifrado() } })).status, permiso).toBeGreaterThanOrEqual(400);
      expect((await m.llamar("DELETE", `/v1/nombres/${p}`, { permiso })).status, permiso).toBe(403);
    }
    // Y nada de eso le sacó el suyo a nadie.
    expect([(await m.abrir("devfest")).status, (await m.abrir("otro-mio")).status]).toEqual([200, 200]);
    expect((await m.llamar("DELETE", `/v1/nombres/${p}`, { permiso: t.permiso as string })).status).toBe(204);
  });

  it("tomar uno sin un enlace propio: con uno que no existe, con el permiso de otro o desde otro sitio", async () => {
    const m = mundo();
    const [uno, dos] = [await m.enlace(), await m.enlace()];
    expect(await m.tomar("devfest", { id: "Zz000000", borrar: uno.borrar })).toMatchObject({ estado: 404 });
    expect(await m.tomar("devfest", { id: uno.id, borrar: dos.borrar })).toMatchObject({ estado: 403 });
    const cuerpo = { e: uno.id, p: uno.borrar, d: cifrado() };
    expect((await m.llamar("POST", `/v1/nombres/${await pedir("devfest")}`, { cuerpo, origen: "https://otro.example" })).status).toBe(403);
    expect((await m.libre("devfest")).cuerpo).toEqual({ libre: true });
  });

  it.each([["al minuto", 60_000], ["a las tres horas", 3 * 3_600_000]])("recoger el nombre que alguien dejó %s: descansa treinta días antes de ser de otro", async (_, pasan) => {
    const m = mundo();
    const [mia, ajena] = [await m.enlace(), await m.enlace()];
    const t = await m.tomar("devfest", mia);
    reloj += pasan;
    await m.llamar("DELETE", `/v1/nombres/${await pedir("devfest")}`, { permiso: t.permiso as string });
    expect((await m.tomar("devfest", ajena)).estado).toBe(409);
    reloj += 29 * DIA;
    expect((await m.tomar("devfest", ajena)).estado).toBe(409);
    reloj += DIA;
    expect((await m.tomar("devfest", ajena)).estado).toBe(201);
  });

  it("terminar con los nombres del día entre todos: lo que no se toma no gasta del cupo de los demás", async () => {
    const m = mundo();
    const [mia, ajena] = [await m.enlace(), await m.enlace("200.2.2.2")];
    await m.tomar("devfest", ajena, { ip: "200.2.2.2" });
    m.gastado("todos", TOPES_DE_NOMBRES.todos.max - 1);
    for (let i = 0; i < 10; i++) {
      // Un enlace que no existe, un permiso inventado y uno ocupado, cada vez desde otra conexión.
      expect((await m.tomar(`x-${i}`, { id: "Zz000000", borrar: "x".repeat(22) }, { ip: `10.1.0.${i}` })).estado).toBe(404);
      expect((await m.tomar(`x-${i}`, { id: ajena.id, borrar: "x".repeat(22) }, { ip: `10.2.0.${i}` })).estado).toBe(403);
      expect((await m.tomar("devfest", mia, { ip: `10.3.0.${i}` })).estado).toBe(409);
    }
    expect((await m.tomar("feria", mia)).estado).toBe(201);
    expect(await m.tomar("ultimo", ajena, { ip: "10.4.0.1" })).toMatchObject({ estado: 429, error: "cupo-dia" });
    // Sin cupo no se tomó nada: la que tenía sigue siendo suya.
    expect((await m.abrir("devfest")).status).toBe(200);
  });

  it("pedir uno sin un enlace propio gasta los intentos de esa conexión, y no los de tomar", async () => {
    const m = mundo();
    const e = await m.enlace();
    const ip = "181.4.4.4";
    const probar = async (): Promise<number> => (await m.tomar("devfest", { id: e.id, borrar: "x".repeat(22) }, { ip })).estado;
    expect(await probar()).toBe(403);
    m.gastado("fallar", TOPES_DE_NOMBRES.fallar.max);
    expect(await probar()).toBe(429);
    expect((await m.tomar("devfest", e, { ip })).estado).toBe(201);
  });

  it("juntar cientos: un enlace lleva uno solo, también con veinte pedidos a la vez", async () => {
    const m = mundo();
    const e = await m.enlace();
    await Promise.all(Array.from({ length: 20 }, (_, i) => m.tomar(`mio-${i}`, e, { ip: `10.0.0.${i}` })));
    const abren = await Promise.all(Array.from({ length: 20 }, (_, i) => m.abrir(`mio-${i}`, `10.0.1.${i}`)));
    expect(abren.filter((x) => x.status === 200)).toHaveLength(1);
  });

  it("juntar cientos: con un enlace por nombre, el tope de la conexión corta, y que el servicio se duerma no lo pone en cero", async () => {
    const m = mundo();
    let tomados = 0;
    for (let i = 0; i < 30; i++) {
      m.almacen.dormir();
      if ((await m.tomar(`mio-${i}`, await m.enlace(), { ip: "2800:cd0:1:1::1" })).estado === 201) tomados++;
    }
    expect(tomados).toBe(TOPES_DE_NOMBRES.tomar.max);
    // Con otra dirección del mismo bloque, tampoco. Otra persona sí puede.
    expect(await m.tomar("mio-31", await m.enlace(), { ip: "2800:cd0:1:9::7" })).toMatchObject({ estado: 429, error: "cupo-ip" });
    expect((await m.tomar("de-otra", await m.enlace(), { ip: "190.8.8.8" })).estado).toBe(201);
    reloj += DIA;
    expect((await m.tomar("mio-32", await m.enlace(), { ip: "2800:cd0:1:1::1" })).estado).toBe(201);
  });

  it("adivinar nombres: pasados los intentos no contesta más, ni por uno que sí existe", async () => {
    const m = mundo();
    await m.tomar("devfest", await m.enlace());
    const ip = "181.4.4.4";
    for (let i = 0; i < 20; i++) expect((await m.abrir(`prueba-${i}`, ip)).status).toBe(404);
    expect(m.gastado("fallar")).toBe(20);
    m.gastado("fallar", TOPES_DE_NOMBRES.fallar.max - 1);
    m.almacen.dormir();
    expect((await m.abrir("la-ultima", ip)).status).toBe(404);
    expect((await m.abrir("una-mas", ip)).status).toBe(429);
    expect((await m.abrir("devfest", ip)).status).toBe(429);
    // En otra conexión todo sigue igual, y a la hora la primera vuelve a poder.
    expect((await m.abrir("devfest", "181.5.5.5")).status).toBe(200);
    reloj += 3_600_000;
    expect((await m.abrir("devfest", ip)).status).toBe(200);
  });

  it("adivinar nombres con cientos de pedidos a la vez: pasan los intentos que quedaban, y ninguno más", async () => {
    const m = mundo();
    await m.tomar("devfest", await m.enlace());
    const ip = "181.4.4.4";
    await m.abrir("una", ip);
    m.gastado("fallar", TOPES_DE_NOMBRES.fallar.max - 5);
    const r = await Promise.all(Array.from({ length: 200 }, (_, i) => m.abrir(i === 150 ? "devfest" : `prueba-${i}`, ip)));
    expect(r.filter((x) => x.status === 404)).toHaveLength(5);
    // El que existe, pedido entre los últimos, no se distingue de los demás.
    expect(r[150]?.status).toBe(429);
    expect(m.gastado("fallar")).toBe(TOPES_DE_NOMBRES.fallar.max);
  });

  it("abrir los que existen no gasta intentos, entren los que entren", async () => {
    const m = mundo();
    await m.tomar("devfest", await m.enlace());
    for (let i = 0; i < 8; i++) {
      expect((await m.abrir("devfest", "181.4.4.4")).status).toBe(200);
      reloj += 11_000;
    }
    expect(m.gastado("fallar")).toBe(0);
  });

  it("gastar los intentos del wifi de un salón: el nombre que ya se abrió ahí sigue abriendo, y los demás no se averiguan", async () => {
    const m = mundo();
    await m.tomar("devfest", await m.enlace());
    await m.tomar("feria", await m.enlace());
    const salon = "181.6.6.6";
    expect((await m.abrir("devfest", salon)).status).toBe(200);
    await m.abrir("una", salon);
    m.gastado("fallar", TOPES_DE_NOMBRES.fallar.max);
    // Media hora después, con lo que se recuerda unos segundos ya olvidado.
    reloj += 25 * 60_000;
    expect((await m.abrir("devfest", salon)).status).toBe(200);
    expect((await m.abrir("feria", salon)).status).toBe(429);
    const cupos = m.almacen.get({ nombre: "cupos" }) as unknown as Almacen;
    expect(await Promise.all([cupos.intentarNombre(await pedir("devfest"), salon), cupos.intentarNombre(await pedir("feria"), salon)])).toEqual(["conocido", "no"]);
    // El objeto de los cupos se durmió: lo recuerda también el lugar donde corre el servicio.
    m.almacen.dormir();
    expect((await m.abrir("devfest", salon)).status).toBe(200);
    // Y a quien lo puso desde ahí le abre sin que nadie haya entrado antes.
    const puesto = "181.7.7.7";
    await m.tomar("mi-feria", await m.enlace(puesto), { ip: puesto });
    await m.abrir("una", puesto);
    m.gastado("fallar", TOPES_DE_NOMBRES.fallar.max);
    expect((await m.abrir("mi-feria", puesto)).status).toBe(200);
  });

  it("gastar los intentos del wifi antes de que la sala entre: la pantalla de quien organiza lo deja abierto para todos los de ese wifi", async () => {
    const m = mundo();
    // El nombre se puso en casa, y nadie lo abrió todavía desde el salón.
    const e = await m.enlace();
    const t = await m.tomar("devfest", e);
    const salon = "181.8.8.8";
    await m.abrir("una", salon);
    m.gastado("fallar", TOPES_DE_NOMBRES.fallar.max);
    expect((await m.abrir("devfest", salon)).status).toBe(429);
    // Al abrir la invitación, el sitio lo vuelve a llevar a su mismo enlace con su permiso (`nombre/en-la-noche.ts`).
    const r = await m.llamar("PUT", `/v1/nombres/${await pedir("devfest")}`, { permiso: t.permiso as string, ip: salon, cuerpo: { e: e.id, p: e.borrar, d: cifrado() } });
    expect(r.status).toBe(204);
    reloj += 11_000;
    expect((await m.abrir("devfest", salon)).status).toBe(200);
  });

  it("gastar además las reescrituras de ese wifi con pedidos sin permiso no le saca a quien organiza cómo dejarlo abierto", async () => {
    const m = mundo();
    const e = await m.enlace();
    const t = await m.tomar("devfest", e);
    const salon = "181.8.8.9";
    const confirmar = async () => (await m.llamar("PUT", `/v1/nombres/${await pedir("devfest")}`, { permiso: t.permiso as string, ip: salon, cuerpo: { e: e.id, p: e.borrar, d: cifrado() } })).status;
    await m.abrir("una", salon);
    m.gastado("fallar", TOPES_DE_NOMBRES.fallar.max);
    let ultimo = 0;
    for (let i = 0; i < 301; i++) ultimo = (await m.llamar("PUT", "/v1/AAAAAAAA", { permiso: "x".repeat(22), ip: salon, cuerpo: new Uint8Array([1]) })).status;
    expect(ultimo).toBe(429);
    expect((await m.abrir("devfest", salon)).status).toBe(429);
    expect(await confirmar()).toBe(204);
    reloj += 11_000;
    expect((await m.abrir("devfest", salon)).status).toBe(200);
    // Lo que le queda es de su enlace y tiene su propio tope: tampoco por ahí se escribe sin fin.
    for (let i = 1; i < TOPES_DE_NOMBRES.mover.max; i++) expect(await confirmar()).toBe(204);
    expect(await confirmar()).toBe(429);
  });

  it.each(["DELETE", "PUT"])("tampoco se averigua con %s y un permiso inventado: gasta los mismos intentos", async (metodo) => {
    const m = mundo();
    const t = await m.tomar("devfest", await m.enlace());
    const e = await m.enlace();
    const ip = "181.4.4.4";
    const probar = async (nombre: string, permiso = "x".repeat(22)) =>
      (await m.llamar(metodo, `/v1/nombres/${await pedir(nombre)}`, { permiso, ip, ...(metodo === "PUT" ? { cuerpo: { e: e.id, p: e.borrar, d: cifrado() } } : {}) })).status;
    for (let i = 0; i < 20; i++) expect(await probar(`prueba-${i}`)).toBe(404);
    expect(m.gastado("fallar")).toBe(20);
    m.gastado("fallar", TOPES_DE_NOMBRES.fallar.max);
    // Desde acá contesta lo mismo por uno que existe que por uno que no.
    expect([await probar("una-mas"), await probar("devfest")]).toEqual([429, 429]);
    // Y quien tiene el permiso de verdad sigue pudiendo, también con ese wifi.
    expect(await probar("devfest", t.permiso as string)).toBe(204);
  });

  it("un salón entero que lo escribe mal no se queda afuera por el wifi que comparte", async () => {
    const m = mundo();
    await m.tomar("devfest", await m.enlace());
    const ip = "181.6.6.6";
    // Trescientas personas, y cada una lo escribe mal dos veces.
    await m.abrir("devfets", ip);
    m.gastado("fallar", 600);
    expect((await m.abrir("devfest", ip)).status).toBe(200);
  });

  it("preguntar si están libres, uno tras otro, tiene su propio tope", async () => {
    const m = mundo();
    for (let i = 0; i < TOPES_DE_NOMBRES.preguntar.max; i++) expect((await m.libre(`p-${i}`)).estado).toBe(200);
    expect((await m.libre("uno-mas")).estado).toBe(429);
  });

  it.each<[string, unknown]>([
    ["sin cuerpo", ""],
    ["una lista", []],
    ["un enlace mal escrito", { e: "../../x", p: "a".repeat(22), d: "A".repeat(80) }],
    ["un permiso corto", { e: "Abcd1234", p: "a", d: "A".repeat(80) }],
    ["bytes que no son nada", { e: "Abcd1234", p: "a".repeat(22), d: "AAAA" }],
  ])("%s no pasa", async (_, cuerpo) => {
    const m = mundo();
    const r = await m.llamar("POST", `/v1/nombres/${await pedir("devfest")}`, { cuerpo });
    expect(r.status).toBe(400);
  });

  it("un cuerpo enorme se corta antes de leerlo, y un nombre mal pedido no existe", async () => {
    const m = mundo();
    expect((await m.llamar("POST", `/v1/nombres/${await pedir("devfest")}`, { cuerpo: { d: "A".repeat(9_000) } })).status).toBe(413);
    expect((await m.llamar("GET", "/v1/nombres/devfest")).status).toBe(404);
    expect((await m.llamar("GET", "/v1/nombres")).status).toBe(404);
  });
});

describe("lo que se ve desde adentro", () => {
  it("con toda la base en la mano no está el nombre, ni la dirección de nadie, ni el permiso", async () => {
    const m = mundo();
    const e = await m.enlace("190.1.2.3");
    const t = await m.tomar("devfest", e, { ip: "190.1.2.3" });
    await m.abrir("no-esta", "190.4.5.6");
    await m.libre("tampoco", "190.1.2.3");
    const todo = m.almacen.volcado() + m.contador.volcado();
    for (const x of ["devfest", "no-esta", "tampoco", "190.1.2.3", "190.4.5.6", t.permiso as string, e.borrar]) expect(todo, x).not.toContain(x);
    expect(todo).toContain(await pedir("devfest"));
  });

  it("la huella de la conexión cambia de un día al otro y la clave de ayer se borra", async () => {
    const m = mundo();
    await m.libre("a");
    const db = m.almacen.bases().get("cupos");
    const ver = () => [db?.prepare("SELECT sal FROM sal_nombres").all(), db?.prepare("SELECT clave FROM cupos_nombres").all()].map((x) => JSON.stringify(x));
    const [salDeAyer, claveDeAyer] = ver();
    reloj += DIA;
    await m.libre("a");
    const [sal, clave] = ver();
    expect(JSON.parse(sal as string)).toHaveLength(1);
    expect(sal).not.toBe(salDeAyer);
    expect((JSON.parse(clave as string) as { clave: string }[]).map((c) => c.clave.split(" ")[2])).not.toContain((JSON.parse(claveDeAyer as string) as { clave: string }[])[0]?.clave.split(" ")[2]);
  });

  it("Tinkazo lo saca a pedido con su secreto, y queda descansando", async () => {
    const m = mundo();
    await m.tomar("falso", await m.enlace());
    const p = await pedir("falso");
    expect((await m.llamar("DELETE", `/v1/nombres/${p}`, { permiso: `${ADMIN}x` })).status).toBe(403);
    expect((await m.llamar("DELETE", `/v1/nombres/${p}`, { permiso: ADMIN })).status).toBe(204);
    expect((await m.abrir("falso")).status).toBe(404);
    expect((await m.tomar("falso", await m.enlace())).estado).toBe(409);
    expect((await m.llamar("DELETE", `/v1/nombres/${p}`, { permiso: ADMIN })).status).toBe(404);
  });

  it("lo que sacó Tinkazo no lo recupera quien lo tenía, ni con su permiso, ni desde su enlace, ni si ya lo había dejado", async () => {
    const m = mundo();
    const e = await m.enlace();
    const t = await m.tomar("falso", e);
    const p = await pedir("falso");
    const vuelve = async () => [(await m.tomar("falso", e)).estado, (await m.llamar("PUT", `/v1/nombres/${p}`, { permiso: t.permiso as string, cuerpo: { e: e.id, p: e.borrar, d: cifrado() } })).status];
    reloj += 2 * 3_600_000;
    await m.llamar("DELETE", `/v1/nombres/${p}`, { permiso: t.permiso as string });
    expect((await m.llamar("DELETE", `/v1/nombres/${p}`, { permiso: ADMIN })).status).toBe(204);
    expect(await vuelve()).toEqual([409, 404]);
  });

  it("para dar el nombre de una marca, Tinkazo lo reserva aunque otro lo tenga guardado, y lo suelta cuando la marca lo va a tomar", async () => {
    const m = mundo();
    const [ajena, marca] = [await m.enlace("200.2.2.2"), await m.enlace()];
    await m.tomar("la-marca", ajena, { ip: "200.2.2.2" });
    const p = await pedir("la-marca");
    const sacar = async (como: string, permiso = ADMIN, cual = p) => (await m.llamar("DELETE", `/v1/nombres/${cual}?como=${como}`, { permiso })).status;
    expect(await sacar("reserva")).toBe(204);
    expect((await m.abrir("la-marca")).status).toBe(404);
    expect([(await m.tomar("la-marca", ajena, { ip: "200.2.2.2" })).estado, (await m.tomar("la-marca", marca)).estado]).toEqual([409, 409]);
    expect(await sacar("libre")).toBe(204);
    expect((await m.tomar("la-marca", marca)).estado).toBe(201);
    // También uno que nadie tenía. Soltado así no es de nadie en especial: abre, y el sitio no lo muestra (`X-Nombre-Dado`).
    expect((await m.abrir("la-marca")).headers.get("X-Nombre-Dado")).toBeNull();
    // Y nadie más que Tinkazo lo puede pedir así.
    const nuevo = await pedir("otra-marca");
    expect(await sacar("reserva", ADMIN, nuevo)).toBe(204);
    expect((await m.libre("otra-marca")).cuerpo).toEqual({ libre: false });
    expect(await sacar("libre", "x".repeat(22), nuevo)).toBe(404);
    expect((await m.libre("otra-marca")).cuerpo).toEqual({ libre: false });
    expect(await sacar("cualquiera")).toBe(400);
  });

  it("el de una marca se guarda para su enlace: lo toma solo ese, abre diciendo que se dio, y cuando lo deja no lo hereda nadie", async () => {
    const m = mundo();
    const [ajena, marca, otra] = [await m.enlace("200.2.2.2"), await m.enlace(), await m.enlace()];
    const p = await pedir("la-marca");
    // Alguien ya lo había guardado por su cuenta.
    await m.tomar("la-marca", ajena, { ip: "200.2.2.2" });
    const para = async (q: string, permiso = ADMIN) => (await m.llamar("DELETE", `/v1/nombres/${p}?${q}`, { permiso })).status;
    expect([await para("como=libre&para=Abcd1234"), await para("como=reserva&para=../x"), await para(`como=reserva&para=${marca.id}`, "x".repeat(22))]).toEqual([400, 400, 403]);
    expect(await para(`como=reserva&para=${marca.id}`)).toBe(204);
    const pregunta = async (e: string) => (await m.llamar("GET", `/v1/nombres/${p}/libre?e=${e}`)).json();
    // A los demás se les contesta lo de siempre.
    expect([await pregunta(marca.id), await pregunta(ajena.id), (await m.libre("la-marca")).cuerpo]).toEqual([{ libre: false, dado: true }, { libre: false }, { libre: false }]);
    expect((await m.tomar("la-marca", ajena, { ip: "200.2.2.2" })).estado).toBe(409);
    const t = await m.tomar("la-marca", marca);
    expect(t.estado).toBe(201);
    const dado = async (ip: string) => [(await m.abrir("la-marca", ip)).status, (await m.abrir("la-marca", ip)).headers.get("X-Nombre-Dado")];
    expect(await dado("190.5.5.1")).toEqual([200, "1"]);
    // La noche que sigue lo lleva a otro enlace, y sigue siendo el suyo.
    expect((await m.llamar("PUT", `/v1/nombres/${p}`, { permiso: t.permiso as string, cuerpo: { e: otra.id, p: otra.borrar, d: cifrado() } })).status).toBe(204);
    expect(await dado("190.5.5.2")).toEqual([200, "1"]);
    // Terminó su evento y nadie lo usa más. Quien lo tome después no lo tiene dado: el sitio no lo abre.
    reloj += 2 * VIVE_MS + 2;
    expect((await m.tomar("la-marca", ajena, { ip: "200.2.2.2" })).estado).toBe(201);
    expect(await dado("190.5.5.3")).toEqual([200, null]);
  });

  it("vencido o dejado, lo cifrado se borra solo, aunque nadie vuelva a pedir ese nombre", async () => {
    const m = mundo();
    const datos = (x: string): string => Buffer.from(x, "base64url").toString("base64");
    const [uno, dos] = [cifrado(), cifrado()];
    await m.tomar("devfest", await m.enlace(), { datos: uno });
    reloj += 10 * DIA;
    await m.tomar("feria", await m.enlace(), { datos: dos });
    // La de antes de tiempo no hace nada.
    expect(await m.almacen.sonar()).toBe(0);
    m.almacen.dormir();
    reloj += 20 * DIA + 1;
    await m.almacen.sonar();
    expect([m.almacen.volcado().includes(datos(uno)), m.almacen.volcado().includes(datos(dos))]).toEqual([false, true]);
    reloj += 10 * DIA;
    await m.almacen.sonar();
    expect(m.almacen.volcado()).not.toContain(datos(dos));
    // Y a los treinta días más se va la marca de que descansaba, sin dejar ninguna limpieza puesta.
    for (let i = 0; i < 4; i++) {
      reloj += 10 * DIA;
      await m.almacen.sonar();
    }
    for (const x of ["devfest", "feria"]) expect(m.almacen.volcado()).not.toContain(await pedir(x));
    reloj += 100 * DIA;
    expect(await m.almacen.sonar()).toBe(0);
  });

  it("borrado el enlace no queda anotado cómo se llamaba, y a pedido tampoco adónde llevaba", async () => {
    const m = mundo();
    const [noche, pedida] = [await m.enlace(), await m.enlace()];
    await m.tomar("devfest", noche);
    const datos = cifrado();
    await m.tomar("feria", pedida, { datos });
    const anotados = (): string => JSON.stringify([...m.almacen.bases()].filter(([n]) => n.startsWith("s-")).map(([, db]) => db.prepare("SELECT * FROM nombre_de").all()));
    expect(anotados()).toContain(await pedir("devfest"));
    await m.llamar("DELETE", `/v1/${noche.id}`, { permiso: noche.borrar });
    expect(anotados()).not.toContain(await pedir("devfest"));
    // Terminada la noche, la dirección sigue siendo de quien la puso: la página dice que ese evento terminó.
    expect((await m.abrir("devfest")).status).toBe(200);
    expect((await m.llamar("DELETE", `/v1/${pedida.id}`, { permiso: ADMIN })).status).toBe(204);
    expect(anotados()).not.toContain(await pedir("feria"));
    expect((await m.abrir("feria")).status).toBe(404);
    expect(m.almacen.volcado()).not.toContain(Buffer.from(datos, "base64url").toString("base64"));
  });

  it("cuando un nombre ya no es de quien lo pide lo dice con su propio motivo, que el servicio de antes no usa", async () => {
    const m = mundo();
    const [e, otra] = [await m.enlace(), await m.enlace()];
    await m.tomar("devfest", e);
    const motivo = async (metodo: string, nombre: string, permiso: string, cuerpo?: unknown): Promise<unknown> => ((await (await m.llamar(metodo, `/v1/nombres/${await pedir(nombre)}`, { permiso, ...(cuerpo ? { cuerpo } : {}) })).json()) as { error: unknown }).error;
    const a = { e: otra.id, p: otra.borrar, d: cifrado() };
    const falso = "x".repeat(22);
    expect([await motivo("PUT", "no-esta", falso, a), await motivo("PUT", "devfest", falso, a), await motivo("DELETE", "no-esta", falso), await motivo("DELETE", "devfest", falso)]).toEqual(["nombre-no-existe", "nombre-ajeno", "nombre-no-existe", "nombre-ajeno"]);
    // Lo que falla es el enlace: del nombre no dice nada.
    expect([await motivo("PUT", "devfest", falso, { ...a, e: "Zz000000" }), await motivo("PUT", "devfest", falso, { ...a, p: falso })]).toEqual(["enlace-no-existe", "enlace-ajeno"]);
  });
});
