/**
 * Marcar perdida a mano una cuenta de sellar (`POST /v1/admin/llave/perdida`) y ver las de quien escribe (`POST
 * /v1/admin/llave/cuentas`): solo con la clave de operar, solo si el correo es el de su dueña, una sola vez, anotado sin el correo,
 * y con la llave apagada no existen.
 */
import { Keypair, StrKey, hash } from "@stellar/stellar-sdk/base";
import { afterEach, describe, expect, it, vi } from "vitest";
import { leerConfig } from "../config";
import { Cupos } from "../cupos";
import { sqlDePrueba, sqlQueFallaEn } from "../sqlite-prueba";
import type { QueAviso } from "./aviso-correo";
import { cuentasDelCorreo, marcarPerdidaAMano } from "./perdida-a-mano";
import { Personas, huellaDeCorreo, topesDeCrear } from "./personas";
import { emitirSesion, leerSesion, vigente } from "./sesion";
import { crearTablasDeLlave } from "./tablas-llave";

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
const DE_ANA = "ana.perez@example.org";
const DE_BETO = "beto@example.org";
const CORREO = "c".repeat(32);
const SESION = "s".repeat(32);
const cuentaC = (n: string) => StrKey.encodeContract(hash(new TextEncoder().encode(n)));
const CELULAR = cuentaC("celular-de-ana");
const COMPU = cuentaC("compu-de-ana");
const NACE = cuentaC("nace-de-ana");
const NUNCA = cuentaC("nunca-existio-de-ana");
const DEL_OTRO = cuentaC("celular-de-beto");

type Base = ReturnType<typeof sqlDePrueba>;

function anotarCuenta(sql: Base, cuenta: string, persona: string, estado: string, creada: number, ultimo: number | null = null): void {
  sql.exec(
    "INSERT INTO cuentas_llave (credencial, cuenta, persona, pub, rp_id, estado, gastada, ultimo_sello, creada, actualizada) VALUES (?, ?, ?, 'pub', 'tinkazo.app', ?, 1, ?, ?, ?)",
    `cred-${cuenta}`,
    cuenta,
    persona,
    estado,
    ultimo,
    creada,
    creada,
  );
}

/** Ana con un celular, una compu, una que se está creando y una que nunca llegó a existir, y Beto con un celular. */
async function sembrar(sql: Base, cupos: Cupos): Promise<void> {
  const personas = new Personas(sql, cupos);
  personas.entrar({ persona: ANA, huella: await huellaDeCorreo(DE_ANA, CORREO) }, T - 9 * DIA);
  personas.entrar({ persona: BETO, huella: await huellaDeCorreo(DE_BETO, CORREO) }, T - 9 * DIA);
  anotarCuenta(sql, CELULAR, ANA, "activa", T - 5 * DIA, T - 2 * DIA);
  anotarCuenta(sql, COMPU, ANA, "activa", T - 3 * DIA);
  anotarCuenta(sql, NACE, ANA, "creando", T - 60_000);
  anotarCuenta(sql, NUNCA, ANA, "rechazada", T - 4 * DIA);
  anotarCuenta(sql, DEL_OTRO, BETO, "activa", T - 5 * DIA);
}

async function montar() {
  const sql = sqlDePrueba();
  const cupos = new Cupos(sql);
  crearTablasDeLlave(sql);
  await sembrar(sql, cupos);
  let ahora = T;
  const eventos: Array<[string, Record<string, string | number> | undefined]> = [];
  const avisos: Array<[string, QueAviso]> = [];
  const d = {
    sql,
    cupos,
    secretoDelCorreo: CORREO,
    reloj: () => ahora,
    registrar: (e: string, x?: Record<string, string | number>) => void eventos.push([e, x]),
    aviso: (para: string, que: QueAviso) => void avisos.push([para, que]),
  };
  const estadoDe = (cuenta: string) => sql.exec("SELECT estado, actualizada, perdida_a_mano FROM cuentas_llave WHERE cuenta = ?", cuenta).toArray()[0];
  /** Si una sesión de `persona` emitida en `emitida` sigue valiendo ahora. */
  const sesionSigue = async (persona: string, emitida: number) => {
    const s = await leerSesion((await emitirSesion(persona, emitida, SESION)).sesion, SESION);
    return s.ok && vigente(s.carga, new Personas(sql, cupos).leer(persona), ahora).ok;
  };
  return { sql, cupos, eventos, avisos, estadoDe, sesionSigue, correr: (ms: number) => void (ahora += ms), marcar: (x: unknown) => marcarPerdidaAMano(d, x), ver: (x: unknown) => cuentasDelCorreo(d, x) };
}

describe("marcar perdida a mano", () => {
  it("con el correo de su dueña: deja de sellar, se cortan sus sesiones, le llega el aviso y queda anotada sin el correo", async () => {
    const m = await montar();
    expect(await m.sesionSigue(ANA, T)).toBe(true);
    expect(await m.marcar({ cuenta: CELULAR, correo: DE_ANA })).toEqual({ estado: 200, cuerpo: { ok: true, repetido: false } });
    // La hora es la de perdida, como cuando la marca la persona, y además dice que fue a mano.
    expect(m.estadoDe(CELULAR)).toEqual({ estado: "perdida", actualizada: T, perdida_a_mano: T });
    expect(await m.sesionSigue(ANA, T)).toBe(false);
    expect(m.avisos).toEqual([[DE_ANA, "perdida"]]);
    // Ni sus otras cuentas, ni la otra persona.
    expect(m.estadoDe(COMPU)).toMatchObject({ estado: "activa", perdida_a_mano: null });
    expect(m.estadoDe(DEL_OTRO)).toMatchObject({ estado: "activa" });
    expect(await m.sesionSigue(BETO, T)).toBe(true);
    // Que la marquen a mano no es que la persona haya entrado: lo demás de su fila sigue igual.
    expect(m.sql.exec("SELECT ultimo, huella_correo FROM personas WHERE persona = ?", ANA).toArray()).toEqual([{ ultimo: T - 9 * DIA, huella_correo: await huellaDeCorreo(DE_ANA, CORREO) }]);
    expect(m.eventos).toEqual([["admin-llave-perdida", { resultado: "ok" }]]);
    expect(JSON.stringify([m.eventos, m.sql.exec("SELECT * FROM cuentas_llave").toArray(), m.sql.exec("SELECT * FROM personas").toArray()])).not.toContain("example.org");
  });

  it("repetirlo no cambia nada: ni la hora, ni las sesiones de después, ni otro aviso", async () => {
    const m = await montar();
    await m.marcar({ cuenta: CELULAR, correo: DE_ANA });
    m.correr(60_000);
    expect(await m.marcar({ cuenta: CELULAR, correo: DE_ANA })).toEqual({ estado: 200, cuerpo: { ok: true, repetido: true } });
    expect(m.estadoDe(CELULAR)).toEqual({ estado: "perdida", actualizada: T, perdida_a_mano: T });
    expect(await m.sesionSigue(ANA, T + 30_000)).toBe(true);
    expect(m.avisos).toHaveLength(1);
  });

  it("una que ya había marcado la persona contesta que ya estaba, y no queda como hecha a mano", async () => {
    const m = await montar();
    expect(new Personas(m.sql, m.cupos).marcarPerdida({ persona: ANA, huella: null, cuenta: CELULAR }, T - 1_000)).toBe("ok");
    expect(await m.marcar({ cuenta: CELULAR, correo: DE_ANA })).toEqual({ estado: 200, cuerpo: { ok: true, repetido: true } });
    expect(m.estadoDe(CELULAR)).toEqual({ estado: "perdida", actualizada: T - 1_000, perdida_a_mano: null });
    expect(m.avisos).toEqual([]);
  });

  it("desde otro correo no apaga la de nadie, aunque sea el de otra persona con su propia cuenta", async () => {
    const m = await montar();
    for (const correo of [DE_BETO, "nadie@example.org"]) expect(await m.marcar({ cuenta: CELULAR, correo }), correo).toEqual({ estado: 409, cuerpo: { motivo: "otro-correo" } });
    // Una persona sin correo guardado tampoco coincide con nada.
    m.sql.exec("UPDATE personas SET huella_correo = NULL WHERE persona = ?", ANA);
    expect(await m.marcar({ cuenta: CELULAR, correo: DE_ANA })).toEqual({ estado: 409, cuerpo: { motivo: "otro-correo" } });
    expect(m.estadoDe(CELULAR)).toMatchObject({ estado: "activa" });
    expect(await m.sesionSigue(ANA, T)).toBe(true);
    expect(m.avisos).toEqual([]);
    expect(m.eventos.map(([, d]) => d?.resultado)).toEqual(["otro-correo", "otro-correo", "otro-correo"]);
  });

  it("dice en claro la que no existe, la que nunca llegó a existir y la que todavía se está creando, sin tocar nada", async () => {
    const m = await montar();
    expect(await m.marcar({ cuenta: cuentaC("inventada"), correo: DE_ANA })).toEqual({ estado: 404, cuerpo: { motivo: "cuenta" } });
    expect(await m.marcar({ cuenta: NUNCA, correo: DE_ANA })).toEqual({ estado: 404, cuerpo: { motivo: "cuenta" } });
    expect(await m.marcar({ cuenta: NACE, correo: DE_ANA })).toEqual({ estado: 409, cuerpo: { motivo: "creando" } });
    expect(m.estadoDe(NACE)).toMatchObject({ estado: "creando", perdida_a_mano: null });
    expect(await m.sesionSigue(ANA, T)).toBe(true);
    expect(m.avisos).toEqual([]);
  });

  it("también una alterada, y la de una persona bloqueada: si después se la desbloquea, ese aparato sigue sin sellar", async () => {
    const m = await montar();
    m.sql.exec("UPDATE cuentas_llave SET estado = 'alterada' WHERE cuenta = ?", COMPU);
    m.sql.exec("UPDATE personas SET bloqueada = 1 WHERE persona = ?", ANA);
    for (const cuenta of [COMPU, CELULAR]) expect((await m.marcar({ cuenta, correo: DE_ANA })).estado).toBe(200);
    expect([m.estadoDe(COMPU)?.estado, m.estadoDe(CELULAR)?.estado]).toEqual(["perdida", "perdida"]);
    expect(m.sql.exec("SELECT bloqueada FROM personas WHERE persona = ?", ANA).toArray()).toEqual([{ bloqueada: 1 }]);
  });

  it("libera su lugar entre los cuatro aparatos: si fue sin querer, la persona lo puede preparar otra vez", async () => {
    const m = await montar();
    m.sql.exec("UPDATE cuentas_llave SET estado = 'activa' WHERE cuenta IN (?, ?)", NACE, NUNCA);
    m.sql.exec("UPDATE cuentas_llave SET creada = creada - ?", 40 * DIA);
    const topes = () => topesDeCrear(new Personas(m.sql, m.cupos).filasParaTopes(ANA), T);
    expect(topes()).toMatchObject({ puedeCrear: false, que: "activas" });
    await m.marcar({ cuenta: CELULAR, correo: DE_ANA });
    expect(topes()).toMatchObject({ activas: 3, puedeCrear: true });
  });

  it("el correo se compara como en el regalo: las mayúsculas y los espacios no cambian de persona", async () => {
    const m = await montar();
    expect((await m.marcar({ cuenta: CELULAR, correo: ` ${DE_ANA.toUpperCase()} ` })).estado).toBe(200);
    expect(m.avisos).toEqual([[DE_ANA.toUpperCase(), "perdida"]]);
  });

  it("un cuerpo mal armado es 400, y sin el aviso prendido se marca igual", async () => {
    const m = await montar();
    const malos = [null, [], {}, { cuenta: CELULAR }, { correo: DE_ANA }, { cuenta: CELULAR, correo: "ana" }, { cuenta: CELULAR, correo: `Ana <${DE_ANA}>` }, { cuenta: Keypair.random().publicKey(), correo: DE_ANA }, { cuenta: CELULAR, correo: DE_ANA, estado: "activa" }];
    for (const malo of malos) expect(await m.marcar(malo), JSON.stringify(malo)).toEqual({ estado: 400, cuerpo: { motivo: "cuerpo" } });
    expect(m.estadoDe(CELULAR)).toMatchObject({ estado: "activa" });
    expect(await marcarPerdidaAMano({ sql: m.sql, cupos: m.cupos, secretoDelCorreo: CORREO, reloj: () => T }, { cuenta: CELULAR, correo: DE_ANA })).toMatchObject({ estado: 200 });
  });
});

describe("ver las cuentas de quien escribe", () => {
  it("las suyas con su estado y sus fechas, y ningún otro dato; las que nunca existieron no van", async () => {
    const m = await montar();
    await m.marcar({ cuenta: COMPU, correo: DE_ANA });
    const iso = (ms: number) => new Date(ms).toISOString();
    expect(await m.ver({ correo: DE_ANA })).toEqual({
      estado: 200,
      cuerpo: {
        cuentas: [
          { cuenta: CELULAR, estado: "activa", preparada: iso(T - 5 * DIA), ultimoSello: iso(T - 2 * DIA), perdida: null },
          { cuenta: COMPU, estado: "perdida", preparada: iso(T - 3 * DIA), ultimoSello: null, perdida: iso(T) },
          { cuenta: NACE, estado: "creando", preparada: iso(T - 60_000), ultimoSello: null, perdida: null },
        ],
      },
    });
    expect(m.eventos.at(-1)).toEqual(["admin-llave-cuentas", { cuantas: 3 }]);
  });

  it("un correo sin cuentas da la lista vacía, y uno mal escrito, 400", async () => {
    const m = await montar();
    expect(await m.ver({ correo: "nadie@example.org" })).toEqual({ estado: 200, cuerpo: { cuentas: [] } });
    for (const malo of [null, {}, { correo: "ana" }, { correo: 3 }, { correo: DE_ANA, cuenta: CELULAR }]) expect(await m.ver(malo), JSON.stringify(malo)).toEqual({ estado: 400, cuerpo: { motivo: "cuerpo" } });
  });
});

describe("las rutas, por el Worker", () => {
  const OPERAR = "o".repeat(40);
  const CUPONES = "k".repeat(40);

  async function worker(llave: boolean, sql: Base = sqlDePrueba()) {
    const desplegador = Keypair.random();
    fila.desplegadorPrincipal = desplegador.publicKey();
    const sorteadora = Keypair.random();
    const ctx = {
      storage: {
        sql: { exec: (consulta: string, ...enlaces: unknown[]) => sql.exec(consulta, ...enlaces) },
        transactionSync: <V>(fn: () => V): V => sql.transaccion(fn),
        getAlarm: async () => null,
        setAlarm: async () => undefined,
      },
    };
    const enviados: Array<{ to: string }> = [];
    const env: Record<string, unknown> = {
      RED: "mainnet",
      ALTAS: "1",
      ADMIN_TOKEN: OPERAR,
      CUPONES_TOKEN: CUPONES,
      LLAVE: llave ? "1" : "0",
      LLAVE_MAINNET: "1",
      LLAVE_AVISO_CORREO: "1",
      CORREO: {
        send: async (m: { to: string }) => {
          enviados.push(m);
          return { messageId: "1" };
        },
      },
      CORREO_DE: "hola@tinkazo.app",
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
      SESION_SECRETO: SESION,
      PERSONA_SECRETO_V1: "p".repeat(32),
      CORREO_SECRETO_V1: CORREO,
      CLAVE_DESPLEGADOR: desplegador.secret(),
      CLAVE_SELLADORAS: Keypair.random().secret(),
    };
    expect(leerConfig(env as never).llave.activa).toBe(llave);
    const objeto = new Patrocinio(ctx as never, env as never);
    env.PATROCINIO = { idFromName: (n: string) => n, get: () => objeto };
    const espia = vi.spyOn(objeto, "adminAltas");
    await sembrar(sql, new Cupos(sql));
    const pedir = async (ruta: string, o: { clave?: string; metodo?: string; cuerpo?: unknown } = {}) => {
      const metodo = o.metodo ?? "POST";
      const r = await trabajador.fetch(
        new Request(`https://pm.tinkazo.app${ruta}`, { method: metodo, headers: o.clave ? { Authorization: `Bearer ${o.clave}` } : {}, ...(metodo === "POST" ? { body: JSON.stringify(o.cuerpo ?? {}) } : {}) }),
        env as never,
      );
      return { estado: r.status, cuerpo: (await r.json()) as Record<string, unknown>, cabeceras: Object.fromEntries(r.headers.entries()) };
    };
    return { sql, espia, enviados, pedir };
  }
  const RUTAS: Array<[ruta: string, cuerpo: Record<string, string>]> = [
    ["/v1/admin/llave/perdida", { cuenta: CELULAR, correo: DE_ANA }],
    ["/v1/admin/llave/cuentas", { correo: DE_ANA }],
  ];

  it("las de con qué se entra a la cuenta de un correo existen con la clave de operar, y solo con ella", async () => {
    const m = await worker(true);
    for (const ruta of ["/v1/admin/llave/formas", "/v1/admin/llave/soltar", "/v1/admin/llave/borrar-nombre"]) for (const clave of [undefined, CUPONES]) expect(await m.pedir(ruta, { ...(clave ? { clave } : {}), cuerpo: { correo: DE_ANA, forma: ANA } }), ruta).toMatchObject({ estado: 401 });
    expect(await m.pedir("/v1/admin/llave/formas", { clave: OPERAR, cuerpo: { correo: DE_ANA } })).toMatchObject({ estado: 200, cuerpo: { formas: [] } });
    expect(await m.pedir("/v1/admin/llave/borrar-nombre", { clave: OPERAR, cuerpo: { correo: DE_ANA } })).toMatchObject({ estado: 200, cuerpo: { borrados: 0 } });
    expect(await m.pedir("/v1/admin/llave/soltar", { clave: OPERAR, cuerpo: { correo: DE_ANA, forma: ANA } })).toMatchObject({ estado: 404, cuerpo: { motivo: "forma" } });
  });

  it("con la llave apagada no existen: contestan lo mismo que cualquier ruta de administración inventada, con clave o sin ella", async () => {
    const m = await worker(false);
    for (const clave of [undefined, OPERAR, CUPONES]) {
      for (const metodo of ["POST", "GET"]) {
        const deHoy = await m.pedir("/v1/admin/no-existe", { metodo, ...(clave ? { clave } : {}) });
        expect(deHoy).toMatchObject({ estado: 404, cuerpo: { motivo: "no-existe" } });
        for (const [ruta, cuerpo] of [...RUTAS, ["/v1/admin/llave/formas", { correo: DE_ANA }], ["/v1/admin/llave/soltar", { correo: DE_ANA, forma: ANA }], ["/v1/admin/llave/borrar-nombre", { correo: DE_ANA }]] as typeof RUTAS) expect(await m.pedir(ruta, { metodo, ...(clave ? { clave } : {}), cuerpo }), ruta).toEqual(deHoy);
      }
    }
    expect(m.espia).not.toHaveBeenCalled();
  });

  it("con la llave prendida, solo con la clave de operar: muestra las suyas, marca una y le avisa una vez a su dueña", async () => {
    const m = await worker(true);
    for (const [ruta, cuerpo] of RUTAS) {
      expect((await m.pedir(ruta, { cuerpo })).estado, ruta).toBe(401);
      expect((await m.pedir(ruta, { cuerpo, clave: CUPONES })).estado, ruta).toBe(401);
      expect((await m.pedir(ruta, { clave: OPERAR, metodo: "GET" })).estado, ruta).toBe(405);
    }
    expect(m.espia).not.toHaveBeenCalled();
    const ver = async () => ((await m.pedir("/v1/admin/llave/cuentas", { clave: OPERAR, cuerpo: { correo: DE_ANA } })).cuerpo.cuentas as Array<{ cuenta: string; estado: string }>).map((c) => [c.cuenta, c.estado]);
    expect(await ver()).toEqual([[CELULAR, "activa"], [COMPU, "activa"], [NACE, "creando"]]);
    const marcar = (cuerpo: unknown) => m.pedir("/v1/admin/llave/perdida", { clave: OPERAR, cuerpo });
    expect(await marcar({ cuenta: CELULAR, correo: DE_BETO })).toMatchObject({ estado: 409, cuerpo: { motivo: "otro-correo" } });
    expect(await marcar({ cuenta: CELULAR, correo: DE_ANA })).toMatchObject({ estado: 200, cuerpo: { ok: true, repetido: false } });
    expect(await marcar({ cuenta: CELULAR, correo: DE_ANA })).toMatchObject({ estado: 200, cuerpo: { ok: true, repetido: true } });
    expect(await ver()).toEqual([[CELULAR, "perdida"], [COMPU, "activa"], [NACE, "creando"]]);
    await new Promise((r) => setTimeout(r, 0));
    expect(m.enviados.map((e) => e.to)).toEqual([DE_ANA]);
    // El exporte dice que se hizo a mano y cuándo, sin el correo.
    const exporte = await m.pedir("/v1/patrocinio/exportar", { clave: OPERAR, metodo: "GET" });
    expect(((exporte.cuerpo.tablas as Record<string, Array<Record<string, unknown>>>).cuentas_llave ?? []).find((c) => c.cuenta === CELULAR)?.perdida_a_mano).toEqual(expect.any(Number));
    expect(JSON.stringify(exporte.cuerpo)).not.toContain(DE_ANA);
  });

  it("sin la columna que lo anota, 503 y no se marca nada", async () => {
    const sql = sqlQueFallaEn(/ALTER TABLE cuentas_llave ADD COLUMN perdida_a_mano/) as Base;
    sql.exec(
      [
        "CREATE TABLE cuentas_llave (credencial TEXT NOT NULL, cuenta TEXT NOT NULL UNIQUE, persona TEXT NOT NULL, pub TEXT NOT NULL, rp_id TEXT NOT NULL, estado TEXT NOT NULL,",
        "etiqueta TEXT, gastada INTEGER NOT NULL DEFAULT 0, hash_interno TEXT, hash_externo TEXT, ledger_nacimiento INTEGER, sobre TEXT, huella_args TEXT, claves TEXT,",
        "ultimo_sello INTEGER, creada INTEGER NOT NULL, actualizada INTEGER NOT NULL, grupo_ip TEXT, PRIMARY KEY (credencial, pub))",
      ].join(" "),
    );
    const m = await worker(true, sql);
    for (const [ruta, cuerpo] of RUTAS) expect(await m.pedir(ruta, { clave: OPERAR, cuerpo }), ruta).toMatchObject({ estado: 503, cuerpo: { motivo: "apagado", detalle: "tablas-llave" } });
    expect(sql.exec("SELECT estado FROM cuentas_llave WHERE cuenta = ?", CELULAR).toArray()).toEqual([{ estado: "activa" }]);
  });
});
