import { DatabaseSync } from "node:sqlite";
import { Keypair } from "@stellar/stellar-sdk/base";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { esCuentaPendiente } from "../../workers/sala/src/logica";
import { VENTANA_EQUIPOS_MS, anotarEquipo, crearTablasDeEquipos, equipoDeCuenta, quitarEquipo, type AltaDeEquipo, type Ejecutar, type ValorSql } from "../../workers/sala/src/registro";
import { montarMundo, type MundoDeSala, type SalaDeCampana } from "./mundo-sala";

vi.mock("cloudflare:workers", async () => await import("./cloudflare-falso"));

/**
 * Issue 575: anotar un equipo no pide cuenta. El celular inventa un nombre provisorio (`pendiente-` y 16 bytes al azar)
 * y la sala lo guarda como si fuera la cuenta, con la llave de ese celular. Después, con la misma llave, el equipo pone
 * su cuenta: la fila se mueve a la cuenta, con sus nombres y su punto. A un nombre provisorio nunca se le manda nada.
 */

const al = (): string => Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString("base64url");
const pendiente = (): string => `pendiente-${al()}`;
const D = (marca: string): string => Buffer.from(`equipo cifrado de prueba: ${marca}`.padEnd(40, ".")).toString("base64url");
const T0 = 1_000 * VENTANA_EQUIPOS_MS;
const siempre = (): boolean => true;

function nuevaSala(): Ejecutar {
  const db = new DatabaseSync(":memory:");
  const sql: Ejecutar = <T,>(consulta: string, ...p: ValorSql[]): T[] => db.prepare(consulta).all(...p) as unknown as T[];
  crearTablasDeEquipos(sql);
  return sql;
}
const alta = (o: Partial<AltaDeEquipo>): AltaDeEquipo => ({ cuenta: pendiente(), d: D("a"), llave: al(), ip: "200.87.1.10", ahora: T0, modo: "cupon", ...o });
const filas = (sql: Ejecutar) => sql<{ n: number; cuenta: string; d: string; estado: string }>("SELECT n, cuenta, d, estado FROM equipos ORDER BY n");

describe("el nombre provisorio", () => {
  it("tiene su forma propia, que no es la de una cuenta", () => {
    expect(esCuentaPendiente(pendiente())).toBe(true);
    expect(esCuentaPendiente(Keypair.random().publicKey())).toBe(false);
    expect(esCuentaPendiente("pendiente-corto")).toBe(false);
    expect(esCuentaPendiente(`pendiente-${"a".repeat(80)}`)).toBe(false);
    expect(esCuentaPendiente(`pendiente-${al()}/..`)).toBe(false);
  });
});

describe("el registro con un equipo sin cuenta", () => {
  it("poner la cuenta después mueve la fila con sus nombres y su punto, sin mandar los nombres otra vez", async () => {
    const sql = nuevaSala();
    const llave = al();
    const p = pendiente();
    const a = await anotarEquipo(sql, alta({ cuenta: p, llave, d: D("las wawas"), modo: "sorteo" }), siempre);
    expect(a).toMatchObject({ ok: true, n: 1, estado: "solicitud" });
    // Quien organiza lo aceptó antes de que tuviera cuenta: la aceptación no se pierde al ponerla.
    sql("UPDATE equipos SET estado = 'aceptado'");
    const g = Keypair.random().publicKey();
    const { d: _sinDatos, ...resto } = alta({ cuenta: g, correccion: p, llave, modo: "sorteo" });
    const b = await anotarEquipo(sql, resto, siempre);
    expect(b).toMatchObject({ ok: true, n: 1, estado: "aceptado", d: D("las wawas") });
    expect(filas(sql)).toEqual([{ n: 1, cuenta: g, d: D("las wawas"), estado: "aceptado" }]);
  });

  it("con otra llave no se le pone cuenta a un equipo ajeno", async () => {
    const sql = nuevaSala();
    const p = pendiente();
    await anotarEquipo(sql, alta({ cuenta: p }), siempre);
    const { d: _sinDatos, ...resto } = alta({ cuenta: Keypair.random().publicKey(), correccion: p });
    expect(await anotarEquipo(sql, resto, siempre)).toEqual({ ok: false, motivo: "ajena" });
    expect(filas(sql)[0]?.cuenta).toBe(p);
  });

  it("si quien organiza lo quitó, poner la cuenta sin los nombres lo dice en vez de anotar un equipo vacío", async () => {
    const sql = nuevaSala();
    const { d: _sinDatos, ...resto } = alta({ cuenta: Keypair.random().publicKey(), correccion: pendiente() });
    expect(await anotarEquipo(sql, resto, siempre)).toEqual({ ok: false, motivo: "quitado" });
    expect(filas(sql)).toEqual([]);
  });

  it("si la cuenta ya tiene otro equipo de este mismo celular, no le borra los nombres: lo dice y no cambia nada", async () => {
    const sql = nuevaSala();
    const llave = al();
    const g = Keypair.random().publicKey();
    await anotarEquipo(sql, alta({ cuenta: g, llave, d: D("viejo") }), siempre);
    const p = pendiente();
    await anotarEquipo(sql, alta({ cuenta: p, llave, d: D("nuevo") }), siempre);
    const { d: _sinDatos, ...resto } = alta({ cuenta: g, correccion: p, llave });
    expect(await anotarEquipo(sql, resto, siempre)).toEqual({ ok: false, motivo: "ocupada" });
    expect(filas(sql)).toEqual([
      { n: 1, cuenta: g, d: D("viejo"), estado: "aceptado" },
      { n: 2, cuenta: p, d: D("nuevo"), estado: "aceptado" },
    ]);
  });
});

/**
 * La revisión del cambio: el equipo puede poner su cuenta desde otro navegador (su enlace propio), y el celular donde se
 * anotó sigue con el nombre provisorio. Ese nombre sigue llevando al equipo, que ya tiene su cuenta: el celular no lo
 * toma por quitado ni anota otro igual.
 */
describe("el nombre provisorio de un equipo que ya puso su cuenta", () => {
  async function conCuentaPuesta(modo: "cupon" | "sorteo" = "cupon"): Promise<{ sql: Ejecutar; llave: string; p: string; g: string }> {
    const sql = nuevaSala();
    const llave = al();
    const p = pendiente();
    await anotarEquipo(sql, alta({ cuenta: p, llave, d: D("las wawas"), modo }), siempre);
    const g = Keypair.random().publicKey();
    const { d: _sinDatos, ...resto } = alta({ cuenta: g, correccion: p, llave, modo });
    const r = await anotarEquipo(sql, resto, siempre);
    if (!r.ok) throw new Error("poner la cuenta debió entrar");
    return { sql, llave, p, g };
  }

  it("se sigue consultando y dice con qué cuenta quedó el equipo", async () => {
    const { sql, p, g } = await conCuentaPuesta();
    expect(equipoDeCuenta(sql, g)).toEqual({ n: 1, estado: "aceptado", cuenta: g });
    expect(equipoDeCuenta(sql, p)).toEqual({ n: 1, estado: "aceptado", cuenta: g });
  });

  it("sigue al equipo si después cambia otra vez de cuenta", async () => {
    const { sql, llave, p, g } = await conCuentaPuesta();
    const g2 = Keypair.random().publicKey();
    const r = await anotarEquipo(sql, alta({ cuenta: g2, correccion: g, llave }), siempre);
    expect(r).toMatchObject({ ok: true, n: 1 });
    expect(equipoDeCuenta(sql, p)).toEqual({ n: 1, estado: "aceptado", cuenta: g2 });
  });

  it("deja de llevar al equipo cuando quien organiza lo quita", async () => {
    const { sql, p, g } = await conCuentaPuesta();
    quitarEquipo(sql, 1);
    expect(equipoDeCuenta(sql, p)).toBeNull();
    expect(equipoDeCuenta(sql, g)).toBeNull();
  });

  it("volver a anotar con ese nombre desde el mismo celular cambia al mismo equipo y dice su cuenta: no suma otro", async () => {
    const { sql, llave, p, g } = await conCuentaPuesta();
    const r = await anotarEquipo(sql, alta({ cuenta: p, llave, d: D("otra vez") }), siempre);
    expect(r).toMatchObject({ ok: true, n: 1, cuenta: g, d: D("otra vez") });
    expect(filas(sql)).toEqual([{ n: 1, cuenta: g, d: D("otra vez"), estado: "aceptado" }]);
  });

  it("poner la cuenta otra vez desde el celular de antes, con la misma, no cambia nada", async () => {
    const { sql, llave, p, g } = await conCuentaPuesta("sorteo");
    sql("UPDATE equipos SET estado = 'aceptado'");
    const { d: _sinDatos, ...resto } = alta({ cuenta: g, correccion: p, llave, modo: "sorteo" });
    expect(await anotarEquipo(sql, resto, siempre)).toMatchObject({ ok: true, n: 1, estado: "aceptado", cuenta: g, d: D("las wawas") });
    expect(filas(sql)).toEqual([{ n: 1, cuenta: g, d: D("las wawas"), estado: "aceptado" }]);
  });

  it("con otra llave, ese nombre no toca al equipo", async () => {
    const { sql, p, g } = await conCuentaPuesta();
    expect(await anotarEquipo(sql, alta({ cuenta: p, d: D("ajeno") }), siempre)).toEqual({ ok: false, motivo: "ajena" });
    expect(filas(sql)).toEqual([{ n: 1, cuenta: g, d: D("las wawas"), estado: "aceptado" }]);
  });

  it("en una sala armada antes de este cambio (sin la tabla de los movidos) no falla, y la crea al mover", async () => {
    const db = new DatabaseSync(":memory:");
    const sql: Ejecutar = <T,>(consulta: string, ...p: ValorSql[]): T[] => db.prepare(consulta).all(...p) as unknown as T[];
    sql("CREATE TABLE sala (k TEXT PRIMARY KEY, v TEXT NOT NULL)");
    sql("CREATE TABLE equipos (n INTEGER PRIMARY KEY AUTOINCREMENT, cuenta TEXT NOT NULL UNIQUE, d TEXT NOT NULL, estado TEXT NOT NULL, v INTEGER NOT NULL, llave TEXT NOT NULL)");
    sql("CREATE TABLE ritmo (grupo TEXT NOT NULL, ventana INTEGER NOT NULL, altas INTEGER NOT NULL, envios INTEGER NOT NULL, PRIMARY KEY (grupo, ventana))");
    const llave = al();
    const p = pendiente();
    expect(equipoDeCuenta(sql, p)).toBeNull();
    await anotarEquipo(sql, alta({ cuenta: p, llave }), siempre);
    const g = Keypair.random().publicKey();
    const { d: _sinDatos, ...resto } = alta({ cuenta: g, correccion: p, llave });
    expect(await anotarEquipo(sql, resto, siempre)).toMatchObject({ ok: true, n: 1 });
    expect(equipoDeCuenta(sql, p)).toEqual({ n: 1, estado: "aceptado", cuenta: g });
    quitarEquipo(sql, 1);
    expect(equipoDeCuenta(sql, p)).toBeNull();
  });
});

describe("las rutas de la sala con un equipo sin cuenta", () => {
  const AHORA = Date.UTC(2026, 11, 18, 15, 0, 0);
  let mundo: MundoDeSala;
  let sala: SalaDeCampana;
  const config = { modo: "cupon", evento: "feria-del-libro", cuenta: Keypair.random().publicKey() };

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(AHORA);
    mundo = await montarMundo();
    sala = (await (await mundo.pedir("/v1/sala", { metodo: "POST" })).json()) as SalaDeCampana;
    await mundo.pedir(`/v1/sala/${sala.id}/config`, { metodo: "PUT", cuerpo: config, cabeceras: { Authorization: `Bearer ${sala.token}` } });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  const pedir = async (ruta: string, init: Parameters<MundoDeSala["pedir"]>[1] = {}): Promise<{ estado: number; cuerpo: unknown }> => {
    const r = await mundo.pedir(`/v1/sala/${sala.id}${ruta}`, init);
    const t = await r.text();
    return { estado: r.status, cuerpo: t ? (JSON.parse(t) as unknown) : null };
  };

  it("lo público dice que se puede anotar sin cuenta, así la página sabe si esta sala ya lo acepta", async () => {
    expect(await pedir("/publico")).toEqual({ estado: 200, cuerpo: { config, equipos: 0, sinCuenta: true } });
  });

  it("se anota sin cuenta, se consulta por su nombre provisorio y después se le pone la cuenta sin mandar los nombres", async () => {
    const p = pendiente();
    const llave = al();
    expect(await pedir("/equipos", { cuerpo: { cuenta: p, d: "A".repeat(60), llave } })).toEqual({ estado: 201, cuerpo: { n: 1, estado: "aceptado" } });
    expect(await pedir(`/equipos/${p}`)).toEqual({ estado: 200, cuerpo: { n: 1, estado: "aceptado" } });
    const g = Keypair.random().publicKey();
    expect(await pedir("/equipos", { cuerpo: { cuenta: g, llave, correccion: p } })).toEqual({ estado: 201, cuerpo: { n: 1, estado: "aceptado" } });
    expect(await pedir(`/equipos/${g}`)).toEqual({ estado: 200, cuerpo: { n: 1, estado: "aceptado" } });
    // El nombre provisorio sigue llevando al equipo, y dice con qué cuenta quedó: el celular donde se anotó lo sigue viendo.
    expect(await pedir(`/equipos/${p}`)).toEqual({ estado: 200, cuerpo: { n: 1, estado: "aceptado", cuenta: g } });
    const lista = await pedir("/equipos?desde=0", { cabeceras: { Authorization: `Bearer ${sala.token}` } });
    expect(lista.cuerpo).toMatchObject([{ n: 1, cuenta: g, d: "A".repeat(60) }]);
    // Volver a anotarlo desde ese celular, con el nombre provisorio, cambia al mismo equipo y contesta con su cuenta.
    expect(await pedir("/equipos", { cuerpo: { cuenta: p, d: "B".repeat(60), llave } })).toEqual({ estado: 201, cuerpo: { n: 1, estado: "aceptado", cuenta: g } });
    expect(((await pedir("/equipos?desde=0", { cabeceras: { Authorization: `Bearer ${sala.token}` } })).cuerpo as unknown[]).length).toBe(1);
    // Cuando quien organiza lo quita, el nombre provisorio ya no lleva a nada.
    expect((await pedir("/equipos/1", { metodo: "DELETE", cabeceras: { Authorization: `Bearer ${sala.token}` } })).estado).toBe(204);
    expect((await pedir(`/equipos/${p}`)).estado).toBe(404);
  });

  it("poner una cuenta que ya tiene otro equipo de este celular lo dice con su motivo", async () => {
    const llave = al();
    const g = Keypair.random().publicKey();
    await pedir("/equipos", { cuerpo: { cuenta: g, d: "A".repeat(60), llave } });
    const p = pendiente();
    await pedir("/equipos", { cuerpo: { cuenta: p, d: "B".repeat(60), llave } });
    expect(await pedir("/equipos", { cuerpo: { cuenta: g, llave, correccion: p } })).toEqual({ estado: 409, cuerpo: { error: "ocupada" } });
  });

  it("reescribir los nombres de un equipo sin cuenta, con la misma llave, no suma otro", async () => {
    const p = pendiente();
    const llave = al();
    await pedir("/equipos", { cuerpo: { cuenta: p, d: "A".repeat(60), llave } });
    expect((await pedir("/equipos", { cuerpo: { cuenta: p, d: "B".repeat(60), llave, correccion: p } })).estado).toBe(201);
    const lista = await pedir("/equipos?desde=0", { cabeceras: { Authorization: `Bearer ${sala.token}` } });
    expect(lista.cuerpo).toMatchObject([{ n: 1, cuenta: p, d: "B".repeat(60) }]);
  });

  it("sin los nombres solo se pone una cuenta; y un nombre provisorio no reemplaza a una cuenta", async () => {
    const g = Keypair.random().publicKey();
    const llave = al();
    expect(await pedir("/equipos", { cuerpo: { cuenta: g, llave } })).toEqual({ estado: 400, cuerpo: { error: "forma" } });
    expect(await pedir("/equipos", { cuerpo: { cuenta: pendiente(), llave } })).toEqual({ estado: 400, cuerpo: { error: "forma" } });
    await pedir("/equipos", { cuerpo: { cuenta: g, d: "A".repeat(60), llave } });
    expect(await pedir("/equipos", { cuerpo: { cuenta: pendiente(), d: "A".repeat(60), llave, correccion: g } })).toEqual({ estado: 400, cuerpo: { error: "forma" } });
    expect(await pedir("/equipos", { cuerpo: { cuenta: "pendiente-x", d: "A".repeat(60), llave } })).toEqual({ estado: 400, cuerpo: { error: "forma" } });
  });

  it("sin los nombres no se mueve un equipo de una cuenta a otra: eso vale solo para el que todavía no tenía cuenta", async () => {
    const llave = al();
    const g = Keypair.random().publicKey();
    const h = Keypair.random().publicKey();
    await pedir("/equipos", { cuerpo: { cuenta: g, d: "A".repeat(60), llave } });
    expect(await pedir("/equipos", { cuerpo: { cuenta: h, llave, correccion: g } })).toEqual({ estado: 400, cuerpo: { error: "forma" } });
    expect((await pedir(`/equipos/${g}`)).estado).toBe(200);
    expect((await pedir(`/equipos/${h}`)).estado).toBe(404);
  });

  it("poner la cuenta a un equipo que quien organiza quitó lo dice con su motivo", async () => {
    expect(await pedir("/equipos", { cuerpo: { cuenta: Keypair.random().publicKey(), llave: al(), correccion: pendiente() } })).toEqual({ estado: 409, cuerpo: { error: "quitado" } });
  });
});
