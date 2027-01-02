/**
 * Las tres preguntas de la sala sobre una empresa con su cuenta, y el sello que el portero le lleva, por el Worker y el objeto enteros y
 * sin Cloudflare: `cloudflare:workers` es una clase vacía, el SQLite es el de prueba y el `fetch` hace de sala.
 */
import { Keypair } from "@stellar/stellar-sdk/base";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { emitirSesion } from "../llave/sesion";
import { huellaDeCorreo } from "../llave/personas";
import { ENV_DE_SELLAR } from "../llave/sellar-montaje-prueba";
import { sqlDePrueba } from "../sqlite-prueba";
import { leerConfigEmpresa } from "./config-empresa";
import { Permisos } from "./permisos";

vi.mock("cloudflare:workers", () => ({
  DurableObject: class {
    constructor(
      public ctx: unknown,
      public env: unknown,
    ) {}
  },
}));
const { default: trabajador, Patrocinio } = await import("../index");

const T = Date.UTC(2027, 0, 8, 20, 0, 0);
const DIA = 86_400_000;
const SECRETO = "s".repeat(40);
const ANA = `v1:${"a".repeat(64)}`;
const BETO = `v1:${"b".repeat(64)}`;
const SUYA = "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC";
const EVENTO = "cafe-central-ab12";
const CORREO = "ana@example.org";

async function montar(extra: Record<string, unknown> = {}) {
  const sql = sqlDePrueba();
  const alarmas: number[] = [];
  let alarma: number | null = null;
  const ctx = {
    storage: {
      sql: { exec: (consulta: string, ...x: unknown[]) => sql.exec(consulta, ...x) },
      transactionSync: <R>(fn: () => R): R => sql.transaccion(fn),
      getAlarm: async () => alarma,
      setAlarm: async (ms: number) => {
        alarma = ms;
        alarmas.push(ms);
      },
    },
  };
  const env: Record<string, unknown> = { ...ENV_DE_SELLAR, EMPRESA_PROPIA: "1", EMPRESA_PROPIA_PILOTO: ANA, SALA_URL: "https://sala.example.org", SALA_SECRETO: SECRETO, ADMIN_TOKEN: "o".repeat(40), ...extra };
  const objeto = new Patrocinio(ctx as never, env as never);
  env.PATROCINIO = { idFromName: (n: string) => n, get: () => objeto };
  const huella = await huellaDeCorreo(CORREO, ENV_DE_SELLAR.CORREO_SECRETO_V1);
  for (const [persona, h] of [[ANA, huella], [BETO, null]]) sql.exec("INSERT INTO personas (persona, huella_correo, creada, ultimo, sesion_desde, bloqueada) VALUES (?, ?, ?, ?, 0, 0)", persona, h, T - DIA, T - DIA);
  const cuenta = (c: string, persona: string, estado: string) =>
    sql.exec("INSERT INTO cuentas_llave (credencial, cuenta, persona, pub, rp_id, estado, gastada, creada, actualizada) VALUES (?, ?, ?, 'p', 'localhost', ?, 1, ?, ?)", `cred-${c}`, c, persona, estado, T - DIA, T - DIA);
  cuenta(SUYA, ANA, "activa");
  cuenta("CPERDIDA", ANA, "perdida");
  const pedir = async (ruta: string, cuerpo: unknown, o: { secreto?: string | null; metodo?: string } = {}) => {
    const headers: Record<string, string> = { "Content-Type": "application/json", ...(o.secreto === null ? {} : { "x-sala-secreto": o.secreto ?? SECRETO }) };
    const metodo = o.metodo ?? "POST";
    const r = await trabajador.fetch(new Request(`http://127.0.0.1/v1/empresa/${ruta}`, { method: metodo, headers, ...(metodo === "POST" ? { body: JSON.stringify(cuerpo) } : {}) }), env as never);
    return { estado: r.status, cuerpo: (await r.json()) as Record<string, unknown>, cors: r.headers.get("Access-Control-Allow-Origin") };
  };
  const sesion = async (persona: string, desde = T - 1_000) => (await emitirSesion(persona, desde, ENV_DE_SELLAR.SESION_SECRETO)).sesion;
  return { sql, env, objeto, pedir, sesion, alarmas, permisos: new Permisos(sql) };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(T);
  vi.spyOn(console, "log").mockImplementation(() => undefined);
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("la configuración", () => {
  it("nace apagada, y no se prende sin la llave, sin la sala o sin su secreto", () => {
    const bien = { RED: "mainnet", EMPRESA_PROPIA: "1", SALA_URL: "https://sala.example.org", SALA_SECRETO: SECRETO };
    expect(leerConfigEmpresa({}, true)).toEqual({ activa: false, piloto: new Set(), sala: null, falta: [] });
    expect(leerConfigEmpresa(bien, true)).toMatchObject({ activa: true, sala: "https://sala.example.org", falta: [] });
    expect(leerConfigEmpresa(bien, false)).toMatchObject({ activa: false, falta: ["empresa-llave"] });
    expect(leerConfigEmpresa({ ...bien, SALA_URL: "http://localhost:8792" }, true)).toMatchObject({ activa: false, falta: ["empresa-sala"] });
    expect(leerConfigEmpresa({ ...bien, RED: "testnet", SALA_URL: "http://localhost:8792" }, true).activa).toBe(true);
    expect(leerConfigEmpresa({ ...bien, SALA_SECRETO: "corto" }, true)).toMatchObject({ activa: false, falta: ["empresa-secreto"] });
    expect(leerConfigEmpresa({ ...bien, EMPRESA_PROPIA_PILOTO: `${ANA}, cualquiera` }, true)).toMatchObject({ activa: true, piloto: new Set(), falta: ["empresa-piloto"] });
  });
});

describe("el estado para quien opera", () => {
  const estado = async (extra: Record<string, unknown> = {}) => {
    const m = await montar(extra);
    const r = (await (m.objeto as unknown as { administrar(a: string): Promise<{ cuerpo: Record<string, unknown> }> }).administrar("estado"));
    return r.cuerpo;
  };
  it("dice cuántas personas hay en el piloto y nunca cuáles, y lo que falta para prenderlo", async () => {
    const bien = await estado();
    expect(bien.empresa).toMatchObject({ piloto: 1 });
    expect(bien.faltaEmpresa).toBeUndefined();
    expect(JSON.stringify(bien)).not.toContain("v1:");
    expect((await estado({ EMPRESA_PROPIA_PILOTO: undefined })).empresa).toMatchObject({ piloto: 0 });
    expect((await estado({ EMPRESA_PROPIA_PILOTO: "ana" })).faltaEmpresa).toEqual(["empresa-piloto"]);
    const sinSala = await estado({ SALA_URL: undefined });
    expect([sinSala.empresa, sinSala.faltaEmpresa]).toEqual([undefined, ["empresa-sala"]]);
  });
});

describe("la puerta", () => {
  it("apagada contesta 503 en las cuatro, y sin el secreto de la sala, 401", async () => {
    const apagado = await montar({ EMPRESA_PROPIA: "0" });
    for (const ruta of ["quien", "cuentas", "permiso", "puede"]) expect(await apagado.pedir(ruta, {})).toMatchObject({ estado: 503, cuerpo: { motivo: "apagada" } });
    const m = await montar();
    for (const ruta of ["quien", "cuentas", "permiso", "puede"]) {
      expect(await m.pedir(ruta, {}, { secreto: null })).toMatchObject({ estado: 401, cuerpo: { motivo: "secreto" } });
      expect(await m.pedir(ruta, {}, { secreto: "x".repeat(40) })).toMatchObject({ estado: 401 });
      expect(await m.pedir(ruta, {}, { metodo: "GET" })).toMatchObject({ estado: 405 });
      expect(await m.pedir(ruta, { otra: 1 })).toMatchObject({ estado: 400, cuerpo: { motivo: "forma" }, cors: null });
    }
  });
});

describe("quién es", () => {
  it("da la persona, sus cuentas activas, las de antes y si el correo es el suyo", async () => {
    const m = await montar();
    const g = Keypair.random().publicKey();
    m.sql.exec("INSERT INTO uniones (usuario, persona, cuenta, via, creado) VALUES ('usr_ana', ?, ?, 'a-mano', ?)", ANA, g, T - DIA);
    const sesion = await m.sesion(ANA);
    expect(await m.pedir("quien", { sesion })).toMatchObject({ estado: 200, cuerpo: { persona: ANA, cuentas: [SUYA], antes: [g], correo: null } });
    expect((await m.pedir("quien", { sesion, correo: "Ana@Example.org" })).cuerpo.correo).toBe(true);
    expect((await m.pedir("quien", { sesion, correo: "nora@example.org" })).cuerpo.correo).toBe(false);
    expect((await m.pedir("quien", { sesion: await m.sesion(BETO), correo: CORREO })).cuerpo).toEqual({ persona: BETO, cuentas: [], antes: [], correo: null });
  });

  it("una sesión vencida, inventada o cortada es 401, y una persona bloqueada, 403", async () => {
    const m = await montar();
    expect(await m.pedir("quien", { sesion: await m.sesion(ANA, T - 31 * DIA) })).toMatchObject({ estado: 401, cuerpo: { motivo: "sesion" } });
    expect(await m.pedir("quien", { sesion: "tk1.inventada.inventada" })).toMatchObject({ estado: 401 });
    expect(await m.pedir("quien", { sesion: await m.sesion(`v1:${"c".repeat(64)}`) })).toMatchObject({ estado: 401 });
    m.sql.exec("UPDATE personas SET bloqueada = 1 WHERE persona = ?", ANA);
    expect(await m.pedir("quien", { sesion: await m.sesion(ANA) })).toMatchObject({ estado: 403, cuerpo: { motivo: "bloqueada" } });
  });

  it("en pausa no atiende a quien quiere empezar, y sí a quien ya abrió", async () => {
    const m = await montar();
    const sesion = await m.sesion(ANA);
    expect(m.permisos.dar({ persona: ANA, evento: EVENTO, sorteo: T, premios: 1 }, T, { puede: true, pausa: false })).toBe("ok");
    m.sql.exec("INSERT INTO ajustes (clave, valor, cambiado) VALUES ('empresa_propia_pausa', '1', ?)", T);
    expect(await m.pedir("quien", { sesion, empezar: "otro-evento-cd34" })).toMatchObject({ estado: 503, cuerpo: { motivo: "apagada" } });
    expect((await m.pedir("quien", { sesion, empezar: EVENTO })).estado).toBe(200);
    expect((await m.pedir("quien", { sesion })).estado).toBe(200);
    expect(await m.pedir("permiso", { persona: ANA, evento: "otro-evento-cd34", sorteo: T, premios: 1 })).toMatchObject({ estado: 503 });
    expect(await m.pedir("permiso", { persona: ANA, evento: EVENTO, sorteo: T, premios: 1 })).toMatchObject({ estado: 200, cuerpo: { ok: true, ya: true } });
  });

  it("las cuentas de una persona, y 404 de una que no existe", async () => {
    const m = await montar();
    expect(await m.pedir("cuentas", { persona: ANA })).toMatchObject({ estado: 200, cuerpo: { cuentas: [SUYA] } });
    expect(await m.pedir("cuentas", { persona: `v1:${"d".repeat(64)}` })).toMatchObject({ estado: 404, cuerpo: { motivo: "persona" } });
  });
});

describe("el permiso de un evento", () => {
  const de = (x: Record<string, unknown> = {}) => ({ persona: ANA, evento: EVENTO, sorteo: T + DIA, premios: 2, ...x });

  it("lo da a quien está en el piloto, y pedirlo otra vez le pone la hora y los premios nuevos", async () => {
    const m = await montar();
    expect(await m.pedir("permiso", de())).toMatchObject({ estado: 200, cuerpo: { ok: true, ya: false } });
    expect(await m.pedir("permiso", de({ sorteo: T + 8 * DIA, premios: 3 }))).toMatchObject({ estado: 200, cuerpo: { ok: true, ya: true } });
    expect(m.permisos.leer(EVENTO)).toMatchObject({ persona: ANA, sorteo: T + 8 * DIA, premios: 3, intentos: 0 });
    expect(await m.pedir("permiso", de({ persona: BETO, evento: "otro-evento-cd34" }))).toMatchObject({ estado: 402, cuerpo: { motivo: "sin-derecho" } });
    expect(await m.pedir("permiso", de({ persona: BETO }))).toMatchObject({ estado: 409, cuerpo: { motivo: "evento-usado" } });
  });

  it("hasta cinco eventos nuevos por día", async () => {
    const m = await montar();
    for (let i = 0; i < 5; i++) expect((await m.pedir("permiso", de({ evento: `evento-numero-${i}` }))).estado).toBe(200);
    expect(await m.pedir("permiso", de({ evento: "evento-numero-5" }))).toMatchObject({ estado: 402, cuerpo: { motivo: "sin-derecho" } });
    expect((await m.pedir("permiso", de({ evento: "evento-numero-0" }))).estado).toBe(200);
    vi.setSystemTime(T + DIA + 1);
    expect((await m.pedir("permiso", de({ evento: "evento-numero-5" }))).estado).toBe(200);
  });
});

describe("si ahora se pagaría cerrar esa lista", () => {
  it("lo dice con tiempo, y por qué no", async () => {
    const m = await montar();
    const puede = async (persona = ANA) => (await m.pedir("puede", { persona, evento: EVENTO })).cuerpo;
    expect(await puede()).toEqual({ puede: false, razon: "sin-permiso" });
    m.permisos.dar({ persona: ANA, evento: EVENTO, sorteo: T, premios: 2 }, T, { puede: true, pausa: false });
    expect(await puede()).toEqual({ puede: true });
    expect(await puede(BETO)).toEqual({ puede: false, razon: "sin-permiso" });
    for (let i = 0; i < 4; i++) m.permisos.sumarIntento(EVENTO);
    expect(await puede()).toEqual({ puede: false, razon: "intentos" });
    m.sql.exec("UPDATE empresa_permisos SET intentos = 0");
    // La bolsa del día, gastada.
    m.sql.exec("INSERT INTO ajustes (clave, valor, cambiado) VALUES ('llave_bolsa_sello', '1', ?)", T);
    m.sql.exec("INSERT INTO uso (hash, cuenta, metodo, mes, creado, estado, estimado, real, vence, titular) VALUES ('h', ?, 'seal', '2027-01', ?, 'ok', 100, 100, 0, ?)", SUYA, T, BETO);
    expect(await puede()).toEqual({ puede: false, razon: "bolsa" });
    m.sql.exec("UPDATE personas SET bloqueada = 1 WHERE persona = ?", ANA);
    expect(await puede()).toEqual({ puede: false, razon: "pausa" });
    expect(await m.pedir("puede", { persona: ANA })).toMatchObject({ estado: 400, cuerpo: { motivo: "forma" } });
  });
});

describe("el sello que entra se le lleva a la sala", () => {
  const conSello = async () => {
    const m = await montar();
    m.permisos.dar({ persona: ANA, evento: EVENTO, sorteo: T, premios: 2 }, T, { puede: true, pausa: false });
    m.sql.exec(
      "INSERT INTO sellos_llave (cuenta, nonce, persona, raiz, intencion, ronda, huella_lista, vence_ledger, hash_interno, estado, sorteo, creado, actualizado, evento) VALUES (?, '1', ?, 'r', 'i', 1, 'h', 1, ?, 'ok', '77', ?, ?, ?)",
      SUYA,
      ANA,
      "e".repeat(64),
      T,
      T,
      EVENTO,
    );
    const pedidos: Array<{ url: string; secreto: string | null; cuerpo: unknown }> = [];
    const contesta: { con: () => Response | Promise<Response> } = { con: () => new Response("{}", { status: 503 }) };
    vi.stubGlobal("fetch", async (u: string | URL, init?: RequestInit) => {
      pedidos.push({ url: String(u), secreto: new Headers(init?.headers).get("x-sala-secreto"), cuerpo: JSON.parse(String(init?.body ?? "null")) });
      return contesta.con();
    });
    const vuelta = () => (m.objeto as unknown as { vueltaDeEmpresa(): Promise<void> }).vueltaDeEmpresa();
    return { ...m, pedidos, contesta, vuelta };
  };

  it("si la sala no contesta vuelve a los 5, 15, 30 y 60 segundos, y después cada 5 minutos", async () => {
    const m = await conSello();
    let ahora = T;
    for (const s of [5, 15, 30, 60, 300, 300]) {
      await m.vuelta();
      expect(m.alarmas.at(-1)).toBe(ahora + s * 1_000);
      // Antes de su hora no insiste.
      const van = m.pedidos.length;
      await m.vuelta();
      expect(m.pedidos).toHaveLength(van);
      ahora += s * 1_000;
      vi.setSystemTime(ahora);
    }
    m.contesta.con = () => new Response(JSON.stringify({ que: "sellada" }));
    await m.vuelta();
    expect(m.pedidos.at(-1)).toEqual({ url: "https://sala.example.org/v1/campana/sello", secreto: SECRETO, cuerpo: { evento: EVENTO, sorteo: "77" } });
    expect(m.permisos.leer(EVENTO)).toMatchObject({ sello: "e".repeat(64), dicho: "sellada" });
    expect(m.permisos.proximo()).toBeNull();
    const van = m.pedidos.length;
    vi.setSystemTime(ahora + DIA);
    await m.vuelta();
    expect(m.pedidos).toHaveLength(van);
  });

  it("si no coincide no insiste, le escribe a quien opera y el registro no nombra el evento", async () => {
    const m = await conSello();
    const { llevarLosSellos } = await import("./a-la-sala");
    const avisados: string[] = [];
    const anotado: unknown[] = [];
    expect(await llevarLosSellos({ permisos: m.permisos, llevar: async () => "no-coincide", reloj: () => T, avisar: async (e, que) => avisados.push(`${e} ${que}`), registrar: (...x) => anotado.push(x) })).toBeNull();
    expect(avisados).toEqual([`${EVENTO} no-coincide`]);
    expect(JSON.stringify(anotado)).not.toContain(EVENTO);
    expect(m.permisos.resumen(T)).toEqual({ permisos24h: 1, sinLlevar: 1 });
  });

  it("si la lista está abierta otra vez no lo da por perdido: lo vuelve a llevar, y no avisa nada", async () => {
    const m = await conSello();
    m.contesta.con = () => new Response(JSON.stringify({ que: "abierta" }));
    await m.vuelta();
    expect(m.alarmas.at(-1)).toBe(T + 5_000);
    expect(m.permisos.resumen(T).sinLlevar).toBe(1);
    vi.setSystemTime(T + 5_000);
    m.contesta.con = () => new Response(JSON.stringify({ que: "sellada" }));
    await m.vuelta();
    expect(m.pedidos).toHaveLength(2);
    expect(m.permisos.leer(EVENTO)?.dicho).toBe("sellada");
    expect(m.permisos.resumen(T).sinLlevar).toBe(0);
  });

  it("uno que entra mientras se lleva otro no espera a nadie: sale al terminar ese", async () => {
    const m = await conSello();
    const OTRO = "panaderia-sol-cd34";
    let soltar: (() => void) | null = null;
    m.contesta.con = () => new Promise<Response>((r) => (soltar = () => r(new Response(JSON.stringify({ que: "sellada" })))));
    const corriendo = m.vuelta();
    await vi.waitFor(() => expect(m.pedidos).toHaveLength(1));
    m.permisos.dar({ persona: ANA, evento: OTRO, sorteo: T, premios: 1 }, T, { puede: true, pausa: false });
    m.sql.exec(
      "INSERT INTO sellos_llave (cuenta, nonce, persona, raiz, intencion, ronda, huella_lista, vence_ledger, hash_interno, estado, sorteo, creado, actualizado, evento) VALUES (?, '2', ?, 'r2', 'i2', 1, 'h', 1, ?, 'ok', '78', ?, ?, ?)",
      SUYA, ANA, "d".repeat(64), T, T, OTRO,
    );
    await m.vuelta();
    m.contesta.con = () => new Response(JSON.stringify({ que: "sellada" }));
    (soltar as (() => void) | null)?.();
    await corriendo;
    expect(m.pedidos.map((p) => p.cuerpo)).toEqual([{ evento: EVENTO, sorteo: "77" }, { evento: OTRO, sorteo: "78" }]);
    expect(m.permisos.leer(OTRO)?.dicho).toBe("sellada");
  });

  it("con la sala colgada salen todos a la vez, y la alarma hace antes todo lo demás", async () => {
    const m = await conSello();
    for (const n of [2, 3]) {
      m.permisos.dar({ persona: ANA, evento: `otro-evento-ab1${n}`, sorteo: T, premios: 1 }, T, { puede: true, pausa: false });
      m.sql.exec(
        "INSERT INTO sellos_llave (cuenta, nonce, persona, raiz, intencion, ronda, huella_lista, vence_ledger, hash_interno, estado, sorteo, creado, actualizado, evento) VALUES (?, ?, ?, ?, ?, 1, 'h', 1, ?, 'ok', ?, ?, ?, ?)",
        SUYA, String(n), ANA, `r${n}`, `i${n}`, String(n).repeat(64), String(77 + n), T, T, `otro-evento-ab1${n}`,
      );
    }
    const soltar: Array<() => void> = [];
    m.contesta.con = () => new Promise<Response>((r) => soltar.push(() => r(new Response(JSON.stringify({ que: "sellada" })))));
    const corriendo = m.vuelta();
    await vi.waitFor(() => expect(m.pedidos).toHaveLength(3));
    for (const s of soltar) s();
    await corriendo;
    expect(m.permisos.proximo()).toBeNull();

    const orden: string[] = [];
    const o = m.objeto as unknown as Record<string, () => Promise<unknown>>;
    for (const parte of ["vueltaDeSellos", "vueltaDeEmpresa", "vueltaDeRentaDeLlave", "vueltaDeQrBanco", "limpiarGanadoras"]) o[parte] = async () => (orden.push(parte), null);
    await (m.objeto as unknown as { alarm(): Promise<void> }).alarm();
    // El objeto también limpia al abrirse, antes de la alarma.
    expect(orden.slice(orden.indexOf("vueltaDeSellos"))).toEqual(["vueltaDeSellos", "vueltaDeRentaDeLlave", "vueltaDeQrBanco", "limpiarGanadoras", "vueltaDeEmpresa"]);
  });

  it("uno que entró sin número se cuenta y se avisa una vez, y cuando el número se sabe se le lleva", async () => {
    const m = await conSello();
    m.sql.exec("UPDATE sellos_llave SET sorteo = NULL");
    const { llevarLosSellos } = await import("./a-la-sala");
    const avisados: string[] = [];
    const llevados: string[] = [];
    const vuelta = () => llevarLosSellos({ permisos: m.permisos, llevar: async (_e, n) => (llevados.push(n), "sellada"), reloj: () => T, avisar: async (e, que) => avisados.push(`${e} ${que}`), registrar: () => undefined });
    await vuelta();
    await vuelta();
    expect([avisados, llevados]).toEqual([[`${EVENTO} sin-numero`], []]);
    expect(m.permisos.resumen(T).sinLlevar).toBe(1);
    // Ya tiene su sello: no se le paga otro.
    expect(m.permisos.conSello(EVENTO)).toBe(true);
    m.sql.exec("UPDATE sellos_llave SET sorteo = '77'");
    await vuelta();
    expect(llevados).toEqual(["77"]);
    expect(m.permisos.resumen(T).sinLlevar).toBe(0);
  });
});
