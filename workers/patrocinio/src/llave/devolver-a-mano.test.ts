/**
 * Devolver a mano el sorteo de un sello con la llave que no volvió solo (`POST /v1/admin/llave/devolver`): vuelve a su persona,
 * una sola vez por sello y anotado, solo lo que ese sello gastó, y nunca lo que no está esperando esa mirada. La ruta es de la
 * clave de operar y, con la llave apagada, no existe.
 */
import { Keypair, StrKey, hash } from "@stellar/stellar-sdk/base";
import { afterEach, describe, expect, it, vi } from "vitest";
import { leerConfig } from "../config";
import { Cupos, type MotivoPorDevolver } from "../cupos";
import { TOPES_DE_DEVOLUCION } from "../servicio";
import { sqlDePrueba, sqlQueFallaEn } from "../sqlite-prueba";
import { devolverSelloAMano } from "./devolver-a-mano";
import { crearTablasDeLlave } from "./tablas-llave";
import { limitesDeTitular } from "./topes-llave";

vi.mock("cloudflare:workers", () => ({
  DurableObject: class {
    constructor(
      public ctx: unknown,
      public env: unknown,
    ) {}
  },
}));
// El desplegador de la red principal está escrito en el código y su maestra no está acá: para ver la llave prendida ahí, la
// prueba le pone uno con su semilla.
const fila = vi.hoisted(() => ({ desplegadorPrincipal: null as string | null }));
vi.mock("./redes", async (importOriginal) => {
  const o = await importOriginal<typeof import("./redes")>();
  return { ...o, desplegadorDe: (red: "testnet" | "mainnet", v?: string | null) => (red === "mainnet" && fila.desplegadorPrincipal !== null ? fila.desplegadorPrincipal : o.desplegadorDe(red, v)) };
});
afterEach(() => {
  fila.desplegadorPrincipal = null;
});
const { default: trabajador, Patrocinio } = await import("../index");

const T = Date.UTC(2026, 11, 16, 12, 0, 0);
const DIA = 86_400_000;
const ANA = `v1:${"a".repeat(64)}`;
const BETO = `v1:${"b".repeat(64)}`;
const CUENTA_C = StrKey.encodeContract(hash(new TextEncoder().encode("cuenta-de-ana")));
const LISTA = "07".repeat(32);
const H = (n: number) => n.toString(16).padStart(64, "0");
const LIM = limitesDeTitular(leerConfig({ RED: "testnet" }), () => undefined);

type Base = ReturnType<typeof sqlDePrueba>;

/** Un sello de `persona` con la llave que entró a un ledger y falló, como lo deja el servicio: cobrado y con su sorteo gastado. */
function selloFallido(sql: Base, cupos: Cupos, h: string, o: { persona?: string; creado?: number; ganadores?: number; huella?: string; estado?: string } = {}): void {
  const persona = o.persona ?? ANA;
  const creado = o.creado ?? T - 600_000;
  const huella = o.huella ?? LISTA;
  const r = cupos.reservar({ hash: h, cuenta: CUENTA_C, metodo: "seal", estimado: 1_000, vence: 1, ganadores: o.ganadores ?? 1, sello: { huellaLista: huella, ronda: 900 }, titular: persona }, creado, LIM);
  expect(r).toMatchObject({ ok: true });
  cupos.cerrar(h, "fallo", 5_000);
  sql.exec(
    "INSERT INTO sellos_llave (cuenta, nonce, persona, raiz, intencion, ronda, huella_lista, vence_ledger, hash_interno, estado, creado, actualizado, entro) VALUES (?, ?, ?, 'r', ?, 900, ?, 10, ?, ?, ?, ?, 1)",
    CUENTA_C,
    h,
    persona,
    `i-${h}`,
    huella,
    h,
    o.estado ?? "fallo",
    creado,
    creado,
  );
}

function montar(o: { sql?: Base; sorteos?: number; dias?: number } = {}) {
  const sql = o.sql ?? sqlDePrueba();
  crearTablasDeLlave(sql);
  const cupos = new Cupos(sql);
  for (const p of [ANA, BETO]) cupos.otorgar({ usuario: p, cuenta: null, origen: "gratis", ref: `llave-gratis:${p}`, sorteos: o.sorteos ?? 3, dias: o.dias ?? 60, pagador: "portero" }, T - DIA);
  let ahora = T;
  const eventos: Array<[string, Record<string, string | number> | undefined]> = [];
  const devolver = (datos: unknown) => devolverSelloAMano({ sql, cupos, reloj: () => ahora, registrar: (e, d) => void eventos.push([e, d]) }, datos);
  const pendiente = (h: string, motivo: MotivoPorDevolver = "sin-diagnosticos", huella?: string) => cupos.anotarPorDevolver(h, CUENTA_C, T, motivo, huella);
  const quedan = (p: string) => cupos.quedan({ usuario: p }, ahora, "portero").quedan;
  const sellosDelMes = (p: string) => cupos.consultar(p, ahora, LIM).sellos;
  return { sql, cupos, devolver, pendiente, quedan, sellosDelMes, eventos, correr: (ms: number) => void (ahora += ms), ahora: () => ahora };
}

describe("devolver a mano un sello con la llave", () => {
  it("le devuelve a su persona lo que gastó ese sello y su lugar del mes, lo anota y no toca a nadie más", () => {
    const m = montar();
    selloFallido(m.sql, m.cupos, H(1));
    m.pendiente(H(1));
    expect([m.quedan(ANA), m.sellosDelMes(ANA)]).toEqual([2, 1]);
    const r = m.devolver({ hash: H(1), ref: "evento-16dic" });
    expect(r).toEqual({ estado: 200, cuerpo: { ok: true, repetido: false, devueltos: 1, sorteos: { quedan: 3, proximoVence: { fecha: T - DIA + 60 * DIA, cuantos: 3 } } } });
    expect([m.quedan(ANA), m.sellosDelMes(ANA), m.quedan(BETO)]).toEqual([3, 0, 3]);
    // Queda anotado: en las devoluciones, con quién y por qué a mano, y sale de lo pendiente. La comisión que cobró la red sigue.
    expect(m.sql.exec("SELECT hash, cuenta, ms, sorteos, ronda, faltaban FROM devoluciones").toArray()).toEqual([{ hash: H(1), cuenta: ANA, ms: T, sorteos: 1, ronda: 900, faltaban: 0 }]);
    expect(m.sql.exec("SELECT * FROM devoluciones_a_mano").toArray()).toEqual([{ hash: H(1), persona: ANA, motivo: "sin-diagnosticos", ref: "evento-16dic", sorteos: 1, ms: T }]);
    expect(m.sql.exec("SELECT * FROM devoluciones_pendientes").toArray()).toEqual([]);
    expect(m.cupos.buscar(H(1))).toMatchObject({ estado: "fallo", real: 5_000 });
    // La bitácora lleva solo cifras, el motivo y el principio del hash.
    expect(m.eventos).toEqual([["admin-llave-devuelto", { hash: H(1).slice(0, 8), motivo: "sin-diagnosticos", sorteos: 1, aNuevo: 0 }]]);
  });

  it("con una cuenta de antes unida, lo que dice que le queda es toda la bolsa de la persona, lo mismo que ve ella", () => {
    const m = montar();
    const g = Keypair.random().publicKey();
    m.cupos.otorgar({ usuario: "usr_ana", cuenta: g, origen: "cupon", ref: "cupon:x:usr_ana", sorteos: 4, dias: 90 }, T - DIA);
    m.sql.exec("INSERT INTO uniones (usuario, persona, cuenta, via, creado) VALUES ('usr_ana', ?, ?, 'correo', ?)", ANA, g, T - DIA);
    selloFallido(m.sql, m.cupos, H(1));
    m.pendiente(H(1));
    const r = m.devolver({ hash: H(1), ref: "evento-18dic" });
    expect(r).toMatchObject({ estado: 200, cuerpo: { ok: true, devueltos: 1, sorteos: { quedan: 7 } } });
    expect((r.cuerpo as { sorteos: { quedan: number } }).sorteos.quedan).toBe(m.cupos.quedanDeLaBolsa(ANA, m.ahora()).quedan);
  });

  it("una sola vez por sello: repetirlo no suma nada, tampoco con otra referencia", () => {
    const m = montar();
    selloFallido(m.sql, m.cupos, H(1), { ganadores: 60 });
    m.pendiente(H(1), "tope", LISTA);
    expect(m.quedan(ANA)).toBe(1);
    expect(m.devolver({ hash: H(1), ref: "uno" }).cuerpo).toMatchObject({ repetido: false, devueltos: 2 });
    for (const ref of ["uno", "dos"]) expect(m.devolver({ hash: H(1), ref })).toMatchObject({ estado: 200, cuerpo: { ok: true, repetido: true, devueltos: 2, sorteos: { quedan: 3 } } });
    expect(m.quedan(ANA)).toBe(3);
    expect(m.sql.exec("SELECT COUNT(*) AS n FROM devoluciones_a_mano").toArray()).toEqual([{ n: 1 }]);
    expect(m.eventos).toHaveLength(1);
  });

  it("uno que ya volvió solo es repetido y no se anota como hecho a mano", () => {
    const m = montar();
    selloFallido(m.sql, m.cupos, H(1));
    expect(m.cupos.devolverSelloTardio(H(1), T, { ronda: 900, huellaLista: LISTA, faltaban: 20, ...TOPES_DE_DEVOLUCION })).toMatchObject({ que: "devuelto" });
    expect(m.devolver({ hash: H(1), ref: "x" })).toMatchObject({ estado: 200, cuerpo: { repetido: true } });
    expect(m.quedan(ANA)).toBe(3);
    expect(m.sql.exec("SELECT COUNT(*) AS n FROM devoluciones_a_mano").toArray()).toEqual([{ n: 0 }]);
  });

  it("si su lote ya venció, vuelve en uno nuevo de un día, de la misma persona y del mismo camino", () => {
    const m = montar({ sorteos: 1, dias: 2 });
    selloFallido(m.sql, m.cupos, H(1));
    m.pendiente(H(1));
    m.correr(5 * DIA);
    expect(m.devolver({ hash: H(1), ref: "tarde" })).toMatchObject({ estado: 200, cuerpo: { devueltos: 1, sorteos: { quedan: 1, proximoVence: { fecha: T + 6 * DIA, cuantos: 1 } } } });
    expect(m.sql.exec("SELECT usuario, cuenta, origen, sorteos, usados, pagador FROM derechos WHERE ref LIKE 'devuelto:%'").toArray()).toEqual([{ usuario: ANA, cuenta: null, origen: "gratis", sorteos: 1, usados: 0, pagador: "portero" }]);
  });

  it("no crea sorteos de la nada: ni de un sello que no existe, ni de uno que salió bien, sigue en el aire, se está probando o falló por otra cosa", () => {
    const m = montar({ sorteos: 20 });
    expect(m.devolver({ hash: H(9), ref: "x" })).toEqual({ estado: 404, cuerpo: { motivo: "sello" } });
    // Falló por otra cosa: cuenta como siempre y no quedó pendiente.
    selloFallido(m.sql, m.cupos, H(1));
    expect(m.devolver({ hash: H(1), ref: "x" })).toEqual({ estado: 409, cuerpo: { motivo: "no-pendiente" } });
    // Todavía lo prueba la alarma.
    selloFallido(m.sql, m.cupos, H(2));
    m.cupos.anotarSinProbar(H(2), CUENTA_C, T, 6);
    expect(m.devolver({ hash: H(2), ref: "x" })).toEqual({ estado: 409, cuerpo: { motivo: "en-prueba" } });
    // Salió bien, o no se sabe todavía, aunque alguien lo haya dejado pendiente.
    selloFallido(m.sql, m.cupos, H(3));
    m.pendiente(H(3));
    for (const estado of ["ok", "reservado", "enviado", "devuelto"]) {
      m.sql.exec("UPDATE uso SET estado = ? WHERE hash = ?", estado, H(3));
      expect(m.devolver({ hash: H(3), ref: "x" }), estado).toEqual({ estado: 409, cuerpo: { motivo: "no-fallo" } });
    }
    // La lista quedó sellada por otro envío: devolver el sorteo dejaría pagar otro sello de lo mismo.
    selloFallido(m.sql, m.cupos, H(4), { estado: "ajeno-por-ver" });
    m.pendiente(H(4));
    expect(m.devolver({ hash: H(4), ref: "x" })).toEqual({ estado: 409, cuerpo: { motivo: "no-fallo" } });
    // Sin nada que haya gastado, no hay nada que devolver.
    selloFallido(m.sql, m.cupos, H(5));
    m.pendiente(H(5));
    m.sql.exec("DELETE FROM consumos WHERE hash = ?", H(5));
    expect(m.devolver({ hash: H(5), ref: "x" })).toEqual({ estado: 409, cuerpo: { motivo: "sin-consumo" } });
    expect(m.quedan(ANA)).toBe(15);
    expect(m.sql.exec("SELECT COUNT(*) AS n FROM devoluciones").toArray()).toEqual([{ n: 0 }]);
    expect(m.eventos).toEqual([]);
  });

  it("el sello de una cuenta G no pasa por acá: sigue con la herramienta de los cupones", () => {
    const m = montar();
    const g = Keypair.random().publicKey();
    m.cupos.otorgar({ usuario: "usr_1", cuenta: g, origen: "gratis", ref: "gratis:usr_1", sorteos: 2, dias: 30 }, T - DIA);
    expect(m.cupos.reservar({ hash: H(7), cuenta: g, metodo: "seal", estimado: 1, vence: 1, ganadores: 1 }, T, { ...LIM, porSorteos: true })).toMatchObject({ ok: true });
    m.cupos.cerrar(H(7), "fallo", 1);
    m.cupos.anotarPorDevolver(H(7), g, T, "tope", LISTA);
    expect(m.devolver({ hash: H(7), ref: "x" })).toEqual({ estado: 404, cuerpo: { motivo: "sello" } });
    expect(m.cupos.quedan({ cuenta: g }, T).quedan).toBe(1);
  });

  it("un cuerpo mal armado es 400, y sin sus tablas 503, sin escribir nada", () => {
    const m = montar();
    selloFallido(m.sql, m.cupos, H(1));
    m.pendiente(H(1));
    for (const malo of [null, [], {}, { hash: H(1) }, { ref: "x" }, { hash: H(1).slice(1), ref: "x" }, { hash: "Z".repeat(64), ref: "x" }, { hash: H(1), ref: "con espacio" }, { hash: H(1), ref: "x", sorteos: 5 }]) {
      expect(m.devolver(malo), JSON.stringify(malo)).toEqual({ estado: 400, cuerpo: { motivo: "cuerpo" } });
    }
    const rota = montar({ sql: sqlQueFallaEn(/CREATE TABLE IF NOT EXISTS devoluciones_a_mano/) as Base });
    selloFallido(rota.sql, rota.cupos, H(1));
    rota.pendiente(H(1));
    expect(rota.devolver({ hash: H(1), ref: "x" })).toEqual({ estado: 503, cuerpo: { motivo: "apagado", detalle: "tablas-llave" } });
    expect(rota.quedan(ANA)).toBe(2);
  });

  it("lo devuelto a mano no le come a nadie las devoluciones que vuelven solas, y la misma lista no vuelve sola otra vez", () => {
    const m = montar({ sorteos: 30 });
    // Seis de la noche mala, devueltos a mano a la mañana siguiente: más que el tope del día de todas las personas.
    for (let i = 1; i <= 6; i++) {
      selloFallido(m.sql, m.cupos, H(i), { huella: H(100 + i) });
      m.pendiente(H(i));
      expect(m.devolver({ hash: H(i), ref: "noche" }).estado).toBe(200);
    }
    const solo = (h: string, huella: string) => m.cupos.devolverSelloTardio(h, T, { ronda: 900, huellaLista: huella, faltaban: 20, ...TOPES_DE_DEVOLUCION }).que;
    selloFallido(m.sql, m.cupos, H(20), { huella: H(101) });
    expect(solo(H(20), H(101))).toBe("mismo-sorteo");
    selloFallido(m.sql, m.cupos, H(21), { huella: H(200) });
    expect(solo(H(21), H(200))).toBe("devuelto");
    // La que volvió sola sí cuenta en el tope de la persona.
    selloFallido(m.sql, m.cupos, H(22), { huella: H(201) });
    expect(solo(H(22), H(201))).toBe("tope");
  });

  it("el resumen separa lo de las personas de lo de las otras cuentas, y lo que lee la vigilancia sigue siendo el total", () => {
    const m = montar({ sorteos: 10 });
    const g = Keypair.random().publicKey();
    m.sql.exec("INSERT INTO devoluciones (hash, cuenta, ms, sorteos, ronda, faltaban) VALUES (?, ?, ?, 1, 1, 1)", H(50), g, T - 1);
    m.cupos.anotarPorDevolver(H(51), g, T - 1, "tope");
    selloFallido(m.sql, m.cupos, H(1));
    m.pendiente(H(1));
    m.devolver({ hash: H(1), ref: "x" });
    selloFallido(m.sql, m.cupos, H(2), { huella: H(102) });
    m.pendiente(H(2));
    selloFallido(m.sql, m.cupos, H(3), { huella: H(103) });
    m.pendiente(H(3));
    m.sql.exec("UPDATE devoluciones_pendientes SET ms = ? WHERE hash = ?", T - 3 * DIA, H(3));
    expect(m.cupos.resumen(T)).toMatchObject({ devueltos24h: 2, porDevolver24h: 2 });
    expect(m.cupos.resumenDeDevoluciones(T)).toEqual({ personas: { devueltos24h: 1, aMano24h: 1, porDevolver24h: 1, porDevolver: 2 }, cuentas: { devueltos24h: 1, porDevolver24h: 1 } });
  });

  it("el exporte lleva las devoluciones a mano solo con la llave: apagada y sin nada suyo, es el de siempre", () => {
    const vacio = new Cupos(sqlDePrueba());
    expect(Object.keys(vacio.exportar(true))).not.toContain("devoluciones_a_mano");
    expect(vacio.exportar(true, true).devoluciones_a_mano).toEqual([]);
    const m = montar();
    selloFallido(m.sql, m.cupos, H(1));
    m.pendiente(H(1));
    m.devolver({ hash: H(1), ref: "x" });
    expect(m.cupos.exportar(true).devoluciones_a_mano).toHaveLength(1);
    // Se purga con las demás devoluciones.
    m.cupos.purgar(T + 36 * DIA);
    expect(m.sql.exec("SELECT COUNT(*) AS n FROM devoluciones_a_mano").toArray()).toEqual([{ n: 0 }]);
  });
});

describe("la ruta, por el Worker", () => {
  const OPERAR = "o".repeat(40);
  const CUPONES = "k".repeat(40);

  function worker(llave: boolean) {
    const desplegador = Keypair.random();
    fila.desplegadorPrincipal = desplegador.publicKey();
    const sorteadora = Keypair.random();
    const sql = sqlDePrueba();
    const ctx = {
      storage: {
        sql: { exec: (consulta: string, ...enlaces: unknown[]) => sql.exec(consulta, ...enlaces) },
        transactionSync: <V>(fn: () => V): V => sql.transaccion(fn),
        getAlarm: async () => null,
        setAlarm: async () => undefined,
      },
    };
    const env: Record<string, unknown> = {
      RED: "mainnet",
      ALTAS: "1",
      ADMIN_TOKEN: OPERAR,
      CUPONES_TOKEN: CUPONES,
      LLAVE: llave ? "1" : "0",
      LLAVE_MAINNET: "1",
      GOOGLE_CLIENT_ID: "123-abc.apps.googleusercontent.com",
      LLAVE_RP_ID: "tinkazo.app",
      LLAVE_ORIGENES: "https://tinkazo.app",
      CUENTAS_SELLADORAS: `${Keypair.random().publicKey()},${Keypair.random().publicKey()}`,
      SORTEO_SERVIDOR: "1",
      CUENTA_SORTEADORA: sorteadora.publicKey(),
      CLAVE_SORTEADORA: sorteadora.secret(),
      CUENTA_PATROCINADORA: Keypair.random().publicKey(),
      CLAVE_PATROCINADOR: Keypair.random().secret(),
      CUENTA_COBROS: Keypair.random().publicKey(),
      SESION_SECRETO: "s".repeat(32),
      PERSONA_SECRETO_V1: "p".repeat(32),
      CORREO_SECRETO_V1: "c".repeat(32),
      CLAVE_DESPLEGADOR: desplegador.secret(),
      CLAVE_SELLADORAS: Keypair.random().secret(),
    };
    expect(leerConfig(env as never).llave.activa).toBe(llave);
    const objeto = new Patrocinio(ctx as never, env as never);
    env.PATROCINIO = { idFromName: (n: string) => n, get: () => objeto };
    const espia = vi.spyOn(objeto, "adminAltas");
    const cupos = new Cupos(sql);
    const pedir = async (ruta: string, o: { clave?: string; metodo?: string; cuerpo?: unknown } = {}) => {
      const metodo = o.metodo ?? "POST";
      const r = await trabajador.fetch(
        new Request(`https://pm.tinkazo.app${ruta}`, { method: metodo, headers: o.clave ? { Authorization: `Bearer ${o.clave}` } : {}, ...(metodo === "POST" ? { body: JSON.stringify(o.cuerpo ?? {}) } : {}) }),
        env as never,
      );
      return { estado: r.status, cuerpo: (await r.json()) as Record<string, unknown>, cabeceras: Object.fromEntries(r.headers.entries()) };
    };
    return { sql, cupos, espia, pedir };
  }

  it("con la llave apagada no existe: contesta lo mismo que cualquier ruta de administración inventada, con clave o sin ella", async () => {
    const m = worker(false);
    for (const clave of [undefined, OPERAR, CUPONES]) {
      for (const metodo of ["POST", "GET"]) {
        const deHoy = await m.pedir("/v1/admin/no-existe", { metodo, ...(clave ? { clave } : {}) });
        expect(deHoy).toMatchObject({ estado: 404, cuerpo: { motivo: "no-existe" } });
        expect(await m.pedir("/v1/admin/llave/devolver", { metodo, ...(clave ? { clave } : {}), cuerpo: { hash: H(1), ref: "x" } })).toEqual(deHoy);
      }
    }
    expect(m.espia).not.toHaveBeenCalled();
  });

  it("con la llave prendida, solo con la clave de operar: devuelve una vez y lo anota", async () => {
    const m = worker(true);
    m.cupos.otorgar({ usuario: ANA, cuenta: null, origen: "gratis", ref: `llave-gratis:${ANA}`, sorteos: 3, dias: 60, pagador: "portero" }, Date.now());
    selloFallido(m.sql, m.cupos, H(1), { creado: Date.now() - 1_000 });
    m.cupos.anotarPorDevolver(H(1), CUENTA_C, Date.now(), "sin-diagnosticos");
    const cuerpo = { hash: H(1), ref: "evento" };
    expect((await m.pedir("/v1/admin/llave/devolver", { cuerpo })).estado).toBe(401);
    expect((await m.pedir("/v1/admin/llave/devolver", { cuerpo, clave: CUPONES })).estado).toBe(401);
    expect((await m.pedir("/v1/admin/llave/devolver", { clave: OPERAR, metodo: "GET" })).estado).toBe(405);
    expect(m.espia).not.toHaveBeenCalled();
    expect(await m.pedir("/v1/admin/llave/devolver", { cuerpo, clave: OPERAR })).toMatchObject({ estado: 200, cuerpo: { ok: true, repetido: false, devueltos: 1, sorteos: { quedan: 3 } } });
    expect(await m.pedir("/v1/admin/llave/devolver", { cuerpo, clave: OPERAR })).toMatchObject({ estado: 200, cuerpo: { repetido: true, sorteos: { quedan: 3 } } });
    // Y el estado lo dice aparte, dentro del bloque de la llave.
    const estado = await m.pedir("/v1/patrocinio/estado", { clave: OPERAR, metodo: "GET" });
    expect(estado.cuerpo).toMatchObject({ devueltos24h: 1, porDevolver24h: 0, passkey: { devoluciones: { personas: { devueltos24h: 1, aMano24h: 1, porDevolver24h: 0, porDevolver: 0 }, cuentas: { devueltos24h: 0, porDevolver24h: 0 } } } });
  });
});
