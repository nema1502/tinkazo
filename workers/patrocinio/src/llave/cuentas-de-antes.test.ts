/**
 * Las cuentas de antes (las del proveedor de cuentas) y la persona de la llave: la unión sola al entrar con un correo de Gmail,
 * contra el índice del libro y sin preguntarle nada al proveedor; la unión con las dos sesiones (`/v1/llave/unir`); la unión y
 * su deshacer a mano; el relleno del libro; el campo `antes` del estado; la pausa en caliente; lo que se ve de afuera y lo que
 * queda en el registro. Sin red: Google de mentira (una llave RSA de la prueba) y un proveedor de mentira.
 */
import { Keypair } from "@stellar/stellar-sdk/base";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type RutaLlave, problemaDeRespuesta } from "../../../../src/llave/contrato-portero";
import { leerConfig } from "../config";
import { Cupos } from "../cupos";
import { TurnoDeFichas } from "../fichas-proveedor";
import type { FichaDelRegalo, Sesion } from "../pollar";
import type { Respuesta } from "../servicio";
import { sqlDePrueba } from "../sqlite-prueba";
import { emitirDesafio } from "./desafio";
import { estadoDeLaLlave } from "./estado-llave";
import { FrenoDeSellar } from "./freno-por-hora";
import { crearMemoriaDeLlaves } from "./identidad-google";
import { type ContextoLlave, atenderLlaveEnElObjeto } from "./index-llave";
import { huellaDeCorreo, personaDe } from "./personas";
import { rellenarLibro } from "./relleno-libro";
import { exportarTablasDeLlave, crearTablasDeLlave } from "./tablas-llave";
import { AJUSTES_LLAVE } from "./topes-llave";
import { desunirAMano, unirAMano } from "./uniones-a-mano";
import { esGmail } from "./uniones";

const CLIENTE = "prueba.tinkazo.invalid";
const CLAVES = { SESION_SECRETO: "s".repeat(32), PERSONA_SECRETO_V1: "p".repeat(32), CORREO_SECRETO_V1: "c".repeat(32) };
const SORTEADORA = Keypair.random();
const ENV = {
  RED: "testnet",
  LLAVE: "1",
  LLAVE_PRUEBA: "1",
  GOOGLE_CLIENT_ID: CLIENTE,
  LLAVE_RP_ID: "localhost",
  LLAVE_ORIGENES: "http://localhost:4173",
  CUENTA_DESPLEGADOR: Keypair.random().publicKey(),
  CUENTAS_SELLADORAS: `${Keypair.random().publicKey()},${Keypair.random().publicKey()}`,
  SORTEO_SERVIDOR: "1",
  CUENTA_SORTEADORA: SORTEADORA.publicKey(),
  CLAVE_SORTEADORA: SORTEADORA.secret(),
  CLAVE_DESPLEGADOR: Keypair.random().secret(),
  CLAVE_SELLADORAS: Keypair.random().secret(),
  ...CLAVES,
};
const T = Date.UTC(2026, 11, 18, 12, 0, 0);

const par = await crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign", "verify"]);
const JWK = { ...(await crypto.subtle.exportKey("jwk", par.publicKey)), kid: "llave-1", alg: "RS256", use: "sig" };
const b64 = (bytes: Uint8Array | ArrayBuffer) => Buffer.from(bytes instanceof ArrayBuffer ? new Uint8Array(bytes) : bytes).toString("base64url");
const texto = (o: unknown) => b64(new TextEncoder().encode(JSON.stringify(o)));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: T });
});
afterEach(() => {
  vi.useRealTimers();
});

async function token(o: { sub?: string; email?: string; nonce: string }): Promise<string> {
  const ahoraS = Math.floor(Date.now() / 1000);
  const cuerpo = { iss: "https://accounts.google.com", aud: CLIENTE, sub: o.sub ?? "100000000000000000001", email: o.email ?? "ana.perez@gmail.com", email_verified: true, iat: ahoraS - 5, exp: ahoraS + 3000, nonce: o.nonce };
  const entrada = `${texto({ alg: "RS256", typ: "JWT", kid: "llave-1" })}.${texto(cuerpo)}`;
  return `${entrada}.${b64(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", par.privateKey, new TextEncoder().encode(entrada)))}`;
}

const huella = (correo: string) => huellaDeCorreo(correo, CLAVES.CORREO_SECRETO_V1) as Promise<string>;
const G = () => Keypair.random().publicKey();

/** Un proveedor de cuentas de mentira: quién es cada token, y el correo de cada usuario. Anota todo lo que le piden. */
function proveedor() {
  const sesiones = new Map<string, Sesion>();
  const correos = new Map<string, FichaDelRegalo>();
  const pedidos: string[] = [];
  return {
    sesiones,
    correos,
    pedidos,
    verificar: async (t: string): Promise<Sesion> => {
      pedidos.push(`verificar:${t}`);
      return sesiones.get(t) ?? { ok: false, motivo: "sesion" };
    },
    ficha: async (u: string): Promise<FichaDelRegalo> => {
      pedidos.push(`ficha:${u}`);
      return correos.get(u) ?? { ok: false, falla: "definitiva" };
    },
    fichaDeCuenta: async (g: string): Promise<FichaDelRegalo> => {
      pedidos.push(`cuenta:${g}`);
      return correos.get(`cuenta:${g}`) ?? { ok: false, falla: "definitiva" };
    },
  };
}

function montar(o: { conProveedor?: boolean } = {}) {
  vi.setSystemTime(T);
  const sql = sqlDePrueba();
  const tablas = crearTablasDeLlave(sql);
  const cupos = new Cupos(sql);
  const cfg = leerConfig(ENV as never);
  expect(cfg.llave.activa).toBe(true);
  const eventos: Array<[string, Record<string, string | number> | undefined]> = [];
  const p = proveedor();
  const turno = new TurnoDeFichas(() => Date.now());
  const contexto: ContextoLlave = {
    sql,
    tablas,
    cfg,
    reloj: () => Date.now(),
    cupos,
    claves: { sesion: CLAVES.SESION_SECRETO, persona: CLAVES.PERSONA_SECRETO_V1, correo: CLAVES.CORREO_SECRETO_V1 },
    google: { memoria: crearMemoriaDeLlaves(), pedir: async () => new Response(JSON.stringify({ keys: [JWK] }), { status: 200 }), tiempoMaxMs: 1_000_000 },
    registrar: (evento, datos) => eventos.push([evento, datos]),
    ...(o.conProveedor === false ? {} : { unir: { verificar: p.verificar, ficha: p.ficha, turno, freno: new FrenoDeSellar() } }),
  };
  let ip = 0;
  const llamar = async (ruta: RutaLlave, x: { pedido?: unknown; sesion?: string | null; ip?: string } = {}): Promise<Respuesta> => {
    const r = await atenderLlaveEnElObjeto({ ruta, pedido: (x.pedido ?? (ruta === "estado" ? null : {})) as never, sesion: x.sesion ?? null, anfitrion: "127.0.0.1", ip: x.ip ?? `10.0.${++ip}.1` }, contexto);
    expect(problemaDeRespuesta(ruta, r.estado, r.cuerpo), `${ruta} ${r.estado} ${JSON.stringify(r.cuerpo)}`).toBeNull();
    return r;
  };
  const entrar = async (quien: { sub?: string; email?: string } = {}) => {
    const d = (await emitirDesafio("entrar", Date.now(), CLAVES.SESION_SECRETO)).desafio;
    const r = await llamar("entrar", { pedido: { token: await token({ ...quien, nonce: d }) } });
    expect(r.estado, JSON.stringify(r.cuerpo)).toBe(200);
    return String(r.cuerpo.sesion);
  };
  /** Una cuenta de antes en el libro: un sorteo de un cupón a su nombre, con su cuenta. */
  const delLibro = (usuario: string, cuenta: string | null = G(), n = Math.random()) => {
    sql.exec("INSERT INTO derechos (usuario, cuenta, origen, ref, sorteos, usados, creado, vence) VALUES (?, ?, 'cupon', ?, 3, 0, ?, ?)", usuario, cuenta, `cupon:${n}:${usuario}`, T - 1000, T + 30 * 86_400_000);
    return cuenta;
  };
  /** La huella del correo de un usuario del libro, como la deja el relleno, con su correo comprobado. */
  const conHuella = async (usuario: string, correo: string) => {
    sql.exec("INSERT INTO huellas_del_libro (huella, usuario, cuenta, creado) VALUES (?, ?, NULL, ?)", await huella(correo), usuario, T - 1000);
    sql.exec("INSERT OR IGNORE INTO correo_probado (usuario, creado) VALUES (?, ?)", usuario, T - 1000);
  };
  const uniones = () => sql.exec("SELECT usuario, persona, cuenta, via FROM uniones ORDER BY usuario").toArray();
  const personaDeAna = () => personaDe("google:100000000000000000001", CLAVES.PERSONA_SECRETO_V1);
  return { sql, cupos, contexto, eventos, proveedor: p, turno, llamar, entrar, delLibro, conHuella, uniones, personaDeAna };
}

describe("la unión sola al entrar", () => {
  it("con Gmail: el usuario del libro con la huella de su correo queda unido a la persona, sin preguntarle nada al proveedor", async () => {
    const m = montar();
    const cuenta = m.delLibro("pollar-ana");
    await m.conHuella("pollar-ana", "anaperez@gmail.com");
    await m.entrar({ email: "ana.perez@gmail.com" });
    expect(m.uniones()).toEqual([{ usuario: "pollar-ana", persona: await m.personaDeAna(), cuenta, via: "correo" }]);
    expect(m.proveedor.pedidos).toEqual([]);
  });

  it.each(["Ana.Perez@gmail.com", "anaperez+sorteos@gmail.com", "a.n.a.p.e.r.e.z@googlemail.com", " ANAPEREZ@GoogleMail.com "])("%s se une con la huella de anaperez@gmail.com", async (correo) => {
    const m = montar();
    m.delLibro("pollar-ana");
    await m.conHuella("pollar-ana", "anaperez@gmail.com");
    await m.entrar({ email: correo.trim() });
    expect(m.uniones()).toHaveLength(1);
  });

  it("un usuario del proveedor sin correo probado no se une solo al entrar, y la unión por las dos sesiones sigue funcionando", async () => {
    const m = montar();
    const cuenta = m.delLibro("pollar-ana");
    m.sql.exec("INSERT INTO huellas_del_libro (huella, usuario, cuenta, creado) VALUES (?, ?, NULL, ?)", await huella("anaperez@gmail.com"), "pollar-ana", T - 1000);
    const s = await m.entrar();
    expect(m.uniones()).toEqual([]);
    expect((await m.llamar("estado", { sesion: s })).cuerpo.antes).toEqual({ cuentas: [], porUnir: true });
    // Con la sesión del proveedor (las dos sesiones), la unión se hace igual.
    m.proveedor.sesiones.set("pollar-token-de-prueba-1234567890", { ok: true, usuario: "pollar-ana", vence: T + 3_600_000, cuenta: null, via: "google" });
    const r = await m.llamar("unir", { sesion: s, pedido: { pollar: "pollar-token-de-prueba-1234567890" } });
    expect(r).toEqual({ estado: 200, cuerpo: { cuentas: [cuenta] } });
    expect(m.uniones()).toMatchObject([{ usuario: "pollar-ana", via: "dos-sesiones" }]);
  });

  it("un correo que no es de Gmail no se une solo: queda por unir, y el estado lo dice", async () => {
    const m = montar();
    m.delLibro("pollar-ana");
    await m.conHuella("pollar-ana", "ana@empresa.example.org");
    const s = await m.entrar({ email: "ana@empresa.example.org" });
    expect(m.uniones()).toEqual([]);
    const e = await m.llamar("estado", { sesion: s });
    expect(e.cuerpo.antes).toEqual({ cuentas: [], porUnir: true });
  });

  it("si alguno de los usuarios de esa huella ya está unido a otra persona, no se une ninguno", async () => {
    const m = montar();
    m.delLibro("pollar-1");
    m.delLibro("pollar-2");
    await m.conHuella("pollar-1", "anaperez@gmail.com");
    await m.conHuella("pollar-2", "anaperez@gmail.com");
    m.sql.exec("INSERT INTO uniones (usuario, persona, cuenta, via, creado) VALUES ('pollar-1', ?, NULL, 'a-mano', ?)", `v1:${"b".repeat(64)}`, T - 1);
    await m.entrar();
    expect(m.uniones().map((u) => u.usuario)).toEqual(["pollar-1"]);
    expect(m.eventos).toContainEqual(["llave-union", { via: "correo", resultado: "ocupada" }]);
  });

  it("los dos usuarios del mismo correo (dos cuentas de antes de una misma persona) se unen los dos, y el estado trae sus dos cuentas", async () => {
    const m = montar();
    const c1 = m.delLibro("pollar-1");
    const c2 = m.delLibro("pollar-2");
    await m.conHuella("pollar-1", "anaperez@gmail.com");
    await m.conHuella("pollar-2", "anaperez@gmail.com");
    const s = await m.entrar();
    expect(m.uniones().map((u) => u.usuario)).toEqual(["pollar-1", "pollar-2"]);
    const e = await m.llamar("estado", { sesion: s });
    expect((e.cuerpo.antes as { cuentas: string[] }).cuentas.sort()).toEqual([c1, c2].sort());
    expect((e.cuerpo.antes as { porUnir: boolean }).porUnir).toBe(false);
  });

  it("el índice del libro también es la tabla de los regalos: las filas del proveedor y las repetidas", async () => {
    const m = montar();
    m.delLibro("pollar-1");
    m.delLibro("pollar-2");
    const h = await huella("anaperez@gmail.com");
    m.sql.exec("INSERT INTO regalos_unicos (huella, camino, quien, ref, creado) VALUES (?, 'proveedor', 'pollar-1', 'gratis:pollar-1', ?)", h, T - 10);
    m.sql.exec("INSERT INTO regalos_unicos (huella, camino, quien, ref, creado) VALUES (?, 'proveedor-repetido', 'pollar-2', 'gratis:pollar-2', ?)", `${h}|gratis:pollar-2`, T - 5);
    for (const u of ["pollar-1", "pollar-2"]) m.sql.exec("INSERT INTO correo_probado (usuario, creado) VALUES (?, ?)", u, T - 10);
    await m.entrar();
    expect(m.uniones().map((u) => u.usuario)).toEqual(["pollar-1", "pollar-2"]);
  });

  it("una cuenta:G del libro se une con su G", async () => {
    const m = montar();
    const g = G();
    m.delLibro(`cuenta:${g}`, null);
    await m.conHuella(`cuenta:${g}`, "anaperez@gmail.com");
    const s = await m.entrar();
    expect((await m.llamar("estado", { sesion: s })).cuerpo.antes).toEqual({ cuentas: [g], porUnir: false });
  });

  it("uno que aparece después en el libro se une en la entrada siguiente", async () => {
    const m = montar();
    m.delLibro("pollar-1");
    await m.conHuella("pollar-1", "anaperez@gmail.com");
    await m.entrar();
    m.delLibro("pollar-2");
    await m.conHuella("pollar-2", "anaperez@gmail.com");
    await m.entrar();
    expect(m.uniones().map((u) => u.usuario)).toEqual(["pollar-1", "pollar-2"]);
  });

  it("dos entradas a la vez: cada usuario queda unido una sola vez, y las dos entran", async () => {
    const m = montar();
    m.delLibro("pollar-1");
    await m.conHuella("pollar-1", "anaperez@gmail.com");
    await Promise.all([m.entrar(), m.entrar()]);
    expect(m.uniones()).toHaveLength(1);
  });

  it("sin nada en el libro, el estado es el de siempre, sin el campo nuevo", async () => {
    const m = montar();
    const s = await m.entrar();
    const e = await m.llamar("estado", { sesion: s });
    expect(e.estado).toBe(200);
    expect(e.cuerpo).not.toHaveProperty("antes");
  });

  it("la pausa llave_union apaga la unión sola sin apagar la entrada", async () => {
    const m = montar();
    m.cupos.fijarAjuste(AJUSTES_LLAVE.union, "1", T);
    m.delLibro("pollar-1");
    await m.conHuella("pollar-1", "anaperez@gmail.com");
    await m.entrar();
    expect(m.uniones()).toEqual([]);
    m.cupos.fijarAjuste(AJUSTES_LLAVE.union, "0", T);
    await m.entrar();
    expect(m.uniones()).toHaveLength(1);
  });

  it("el registro no lleva el usuario del proveedor, la cuenta, la persona ni el correo", async () => {
    const m = montar();
    const cuenta = m.delLibro("pollar-ana-123");
    await m.conHuella("pollar-ana-123", "anaperez@gmail.com");
    await m.entrar();
    expect(m.eventos).toContainEqual(["llave-union", { via: "correo", resultado: "unida", cuantos: 1 }]);
    const todo = JSON.stringify(m.eventos);
    for (const dato of ["pollar-ana-123", String(cuenta), await m.personaDeAna(), "anaperez", "gmail", "c1:"]) expect(todo, dato).not.toContain(dato);
  });

  it("esGmail: solo gmail.com y googlemail.com", () => {
    expect(esGmail("ana@gmail.com")).toBe(true);
    expect(esGmail("Ana.P+x@GoogleMail.com")).toBe(true);
    expect(esGmail("ana@gmail.com.example.org")).toBe(false);
    expect(esGmail("ana@empresa.example.org")).toBe(false);
    expect(esGmail("sin-arroba")).toBe(false);
  });
});

describe("unir con las dos sesiones", () => {
  const conSesionDelProveedor = (m: ReturnType<typeof montar>, usuario: string) => {
    m.proveedor.sesiones.set("pollar-token-de-prueba-1234567890", { ok: true, usuario, vence: T + 3_600_000, cuenta: null, via: "google" });
    return "pollar-token-de-prueba-1234567890";
  };

  it("con el mismo correo: une, y el estado trae la cuenta", async () => {
    const m = montar();
    const cuenta = m.delLibro("pollar-ana");
    await m.conHuella("pollar-ana", "ana@empresa.example.org");
    const s = await m.entrar({ email: "ana@empresa.example.org" });
    const r = await m.llamar("unir", { sesion: s, pedido: { pollar: conSesionDelProveedor(m, "pollar-ana") } });
    expect(r).toEqual({ estado: 200, cuerpo: { cuentas: [cuenta] } });
    expect(m.uniones()).toMatchObject([{ usuario: "pollar-ana", via: "dos-sesiones" }]);
    expect((await m.llamar("estado", { sesion: s })).cuerpo.antes).toEqual({ cuentas: [cuenta], porUnir: false });
  });

  it("sin la huella en el índice, la lee de su ficha por el turno y no la guarda", async () => {
    const m = montar();
    m.delLibro("pollar-ana");
    m.proveedor.correos.set("pollar-ana", { ok: true, correo: "Ana@Empresa.example.org" });
    const s = await m.entrar({ email: "ana@empresa.example.org" });
    const r = await m.llamar("unir", { sesion: s, pedido: { pollar: conSesionDelProveedor(m, "pollar-ana") } });
    expect(r.estado).toBe(200);
    expect(m.proveedor.pedidos).toContain("ficha:pollar-ana");
    expect(JSON.stringify(m.sql.exec("SELECT * FROM uniones").toArray())).not.toContain("empresa");
  });

  it("con otro correo: 409 otra-cuenta y no une nada", async () => {
    const m = montar();
    m.delLibro("pollar-beto");
    await m.conHuella("pollar-beto", "beto@example.org");
    const s = await m.entrar({ email: "ana@empresa.example.org" });
    expect(await m.llamar("unir", { sesion: s, pedido: { pollar: conSesionDelProveedor(m, "pollar-beto") } })).toEqual({ estado: 409, cuerpo: { motivo: "otra-cuenta" } });
    expect(m.uniones()).toEqual([]);
  });

  it("un usuario ya unido a otra persona: 409 union-ocupada", async () => {
    const m = montar();
    m.delLibro("pollar-ana");
    await m.conHuella("pollar-ana", "ana@empresa.example.org");
    m.sql.exec("INSERT INTO uniones (usuario, persona, cuenta, via, creado) VALUES ('pollar-ana', ?, NULL, 'a-mano', ?)", `v1:${"b".repeat(64)}`, T - 1);
    const s = await m.entrar({ email: "ana@empresa.example.org" });
    expect(await m.llamar("unir", { sesion: s, pedido: { pollar: conSesionDelProveedor(m, "pollar-ana") } })).toEqual({ estado: 409, cuerpo: { motivo: "union-ocupada" } });
  });

  it("un token del proveedor que no vale: 502 pollar sesion", async () => {
    const m = montar();
    const s = await m.entrar();
    expect(await m.llamar("unir", { sesion: s, pedido: { pollar: "pollar-token-que-no-vale-12345" } })).toEqual({ estado: 502, cuerpo: { motivo: "pollar", razon: "sesion" } });
  });

  it("sin sesión propia, 401, y la sesión propia nunca va hacia el proveedor", async () => {
    const m = montar();
    const s = await m.entrar();
    expect((await m.llamar("unir", { sesion: null, pedido: { pollar: "pollar-token-de-prueba-1234567890" } })).estado).toBe(401);
    await m.llamar("unir", { sesion: s, pedido: { pollar: conSesionDelProveedor(m, "pollar-x") } });
    expect(m.proveedor.pedidos.join(" ")).not.toContain("tk1.");
  });

  it("con freno de intentos por persona", async () => {
    const m = montar();
    const s = await m.entrar();
    const t = conSesionDelProveedor(m, "pollar-x");
    let ultimo: Respuesta | null = null;
    for (let i = 0; i < 12; i++) ultimo = await m.llamar("unir", { sesion: s, pedido: { pollar: t } });
    expect(ultimo).toEqual({ estado: 429, cuerpo: { motivo: "freno", que: "hora" } });
  });

  it("con la pausa, 503 apagado pausa; sin el proveedor, 503 apagado pollar", async () => {
    const m = montar();
    const s = await m.entrar();
    m.cupos.fijarAjuste(AJUSTES_LLAVE.union, "1", T);
    expect(await m.llamar("unir", { sesion: s, pedido: { pollar: conSesionDelProveedor(m, "pollar-x") } })).toEqual({ estado: 503, cuerpo: { motivo: "apagado", detalle: "pausa" } });
    const sin = montar({ conProveedor: false });
    const s2 = await sin.entrar();
    expect(await sin.llamar("unir", { sesion: s2, pedido: { pollar: "pollar-token-de-prueba-1234567890" } })).toEqual({ estado: 503, cuerpo: { motivo: "apagado", detalle: "pollar" } });
  });

  it("unir y entrar a la vez no duplican la unión", async () => {
    const m = montar();
    m.delLibro("pollar-ana");
    await m.conHuella("pollar-ana", "anaperez@gmail.com");
    const s = await m.entrar();
    m.sql.exec("DELETE FROM uniones");
    await Promise.all([m.llamar("unir", { sesion: s, pedido: { pollar: conSesionDelProveedor(m, "pollar-ana") } }), m.entrar()]);
    expect(m.uniones()).toHaveLength(1);
  });
});

describe("unir y deshacer a mano", () => {
  it("une con el correo desde el que escribió, y se deshace dejando todo como estaba", async () => {
    const m = montar();
    m.delLibro("pollar-ana");
    await m.entrar({ email: "ana@empresa.example.org" });
    const d = { sql: m.sql, secretoDelCorreo: CLAVES.CORREO_SECRETO_V1, reloj: () => Date.now(), registrar: () => undefined };
    expect(await unirAMano(d, { correo: "ana@empresa.example.org", usuario: "pollar-ana" })).toEqual({ estado: 200, cuerpo: { ok: true, repetido: false } });
    expect(await unirAMano(d, { huella: await huella("ana@empresa.example.org"), usuario: "pollar-ana" })).toEqual({ estado: 200, cuerpo: { ok: true, repetido: true } });
    expect(m.uniones()).toMatchObject([{ usuario: "pollar-ana", via: "a-mano" }]);
    const antes = m.sql.exec("SELECT COUNT(*) AS n FROM derechos").toArray()[0]?.n;
    expect(await desunirAMano(d, { usuario: "pollar-ana" })).toEqual({ estado: 200, cuerpo: { ok: true } });
    expect(m.uniones()).toEqual([]);
    expect(m.sql.exec("SELECT COUNT(*) AS n FROM derechos").toArray()[0]?.n).toBe(antes);
    expect(await desunirAMano(d, { usuario: "pollar-ana" })).toEqual({ estado: 404, cuerpo: { motivo: "sin-union" } });
    expect(await unirAMano(d, { correo: "nadie@example.org", usuario: "pollar-ana" })).toEqual({ estado: 404, cuerpo: { motivo: "persona" } });
    expect(await unirAMano(d, { correo: "ana@empresa.example.org", usuario: "v1:algo" })).toEqual({ estado: 400, cuerpo: { motivo: "cuerpo" } });
  });
});

describe("el relleno del libro", () => {
  const deps = (m: ReturnType<typeof montar>) => ({
    sql: m.sql,
    ficha: m.proveedor.ficha,
    fichaDeCuenta: m.proveedor.fichaDeCuenta,
    huellaDe: (c: string) => huellaDeCorreo(c, CLAVES.CORREO_SECRETO_V1),
    turno: m.turno,
    reloj: () => Date.now(),
    registrar: (e: string, d?: Record<string, string | number>) => m.eventos.push([e, d]),
  });

  it("la pasada que solo cuenta no le pide nada al proveedor ni escribe", async () => {
    const m = montar();
    m.delLibro("pollar-1");
    m.delLibro("pollar-2");
    await m.conHuella("pollar-2", "b@example.org");
    m.delLibro(await m.personaDeAna());
    const antes = JSON.stringify(m.sql.exec("SELECT * FROM huellas_del_libro").toArray());
    expect(await rellenarLibro(deps(m), { despues: "", cuantos: 10, contar: true })).toEqual({ estado: 200, cuerpo: { libro: 2, conHuella: 1, faltan: 1 } });
    expect(m.proveedor.pedidos).toEqual([]);
    expect(JSON.stringify(m.sql.exec("SELECT * FROM huellas_del_libro").toArray())).toBe(antes);
  });

  it("lee las fichas, cuenta Gmail, otros y sin correo, se corta con una ficha que falla y se retoma sin repetir", async () => {
    const m = montar();
    const g = G();
    for (const u of ["a-pollar", "b-pollar", "c-pollar", "d-pollar"]) m.delLibro(u);
    m.delLibro(`cuenta:${g}`, null);
    m.proveedor.correos.set("a-pollar", { ok: true, correo: "Ana.Perez@gmail.com", probado: true });
    m.proveedor.correos.set("b-pollar", { ok: true, correo: "beto@example.org" });
    // c-pollar no tiene correo (falla definitiva); d-pollar falla por ahora.
    m.proveedor.correos.set("d-pollar", { ok: false, falla: "pasajera" });
    m.proveedor.correos.set(`cuenta:${g}`, { ok: true, correo: "carla@gmail.com" });
    // De a tres: a, b y c (el orden es el del texto: c-pollar va antes que cuenta:G).
    const r1 = await rellenarLibro(deps(m), { despues: "", cuantos: 3, contar: false });
    expect(r1).toEqual({ estado: 200, cuerpo: { vistos: 3, guardados: 2, sinCorreo: 1, gmail: 1, otros: 1, probados: 1, unidos: 0, pasajeras: 0, faltan: 2, siguiente: "c-pollar" } });
    // Retoma desde ahí: la cuenta:G sale por su G, no por su usuario; d-pollar falla por ahora y corta el lote antes de él.
    vi.setSystemTime(T + 61_000);
    m.proveedor.pedidos.length = 0;
    const r2 = await rellenarLibro(deps(m), { despues: "c-pollar", cuantos: 10, contar: false });
    expect(r2.cuerpo).toEqual({ vistos: 1, guardados: 1, sinCorreo: 0, gmail: 1, otros: 0, probados: 0, unidos: 0, pasajeras: 1, faltan: 1, siguiente: `cuenta:${g}` });
    expect(m.proveedor.pedidos).toEqual([`cuenta:${g}`, "ficha:d-pollar"]);
    // Pasada la pausa del turno, sigue desde ahí.
    vi.setSystemTime(T + 200_000);
    m.proveedor.correos.set("d-pollar", { ok: true, correo: "dora@example.org" });
    const r3 = await rellenarLibro(deps(m), { despues: `cuenta:${g}`, cuantos: 10, contar: false });
    expect(r3.cuerpo).toMatchObject({ vistos: 1, guardados: 1, faltan: 0, siguiente: null });
    // Otra vez desde el principio: no repite a nadie.
    m.proveedor.pedidos.length = 0;
    const r4 = await rellenarLibro(deps(m), { despues: "", cuantos: 10, contar: false });
    expect(r4.cuerpo).toMatchObject({ vistos: 0, faltan: 0, siguiente: null });
    expect(m.proveedor.pedidos).toEqual([]);
    // El correo no quedó en ningún lado.
    const todo = JSON.stringify(m.sql.exec("SELECT * FROM huellas_del_libro").toArray()) + JSON.stringify(m.eventos);
    for (const correo of ["perez", "beto", "carla", "dora", "example.org", "gmail.com", "@"]) expect(todo, correo).not.toContain(correo);
  });

  it("copia el índice de la tabla de los regalos: esos se preguntan una sola vez, por si su correo está comprobado", async () => {
    const m = montar();
    m.delLibro("pollar-1");
    const h = await huella("a@example.org");
    m.sql.exec("INSERT INTO regalos_unicos (huella, camino, quien, ref, creado) VALUES (?, 'proveedor', 'pollar-1', 'gratis:pollar-1', ?)", h, T - 10);
    m.proveedor.correos.set("pollar-1", { ok: true, correo: "a@example.org", probado: true });
    expect((await rellenarLibro(deps(m), { despues: "", cuantos: 10, contar: true })).cuerpo).toEqual({ libro: 1, conHuella: 0, faltan: 1 });
    expect((await rellenarLibro(deps(m), { despues: "", cuantos: 10, contar: false })).cuerpo).toMatchObject({ vistos: 1, probados: 1, unidos: 0, faltan: 0 });
    expect(m.sql.exec("SELECT huella, usuario FROM huellas_del_libro").toArray()).toEqual([{ huella: h, usuario: "pollar-1" }]);
    expect((await rellenarLibro(deps(m), { despues: "", cuantos: 10, contar: false })).cuerpo).toMatchObject({ vistos: 0, faltan: 0 });
    expect(m.proveedor.pedidos).toEqual(["ficha:pollar-1"]);
  });

  it("una cuenta con su huella de antes y su persona ya adentro se une en el relleno, sin que tenga que volver a entrar", async () => {
    const m = montar();
    const cuenta = m.delLibro("pollar-ana");
    m.sql.exec("INSERT INTO huellas_del_libro (huella, usuario, cuenta, creado) VALUES (?, ?, NULL, ?)", await huella("anaperez@gmail.com"), "pollar-ana", T - 1000);
    m.proveedor.correos.set("pollar-ana", { ok: true, correo: "ana.perez@gmail.com", probado: true });
    // Ana entra con Google antes de que pase el relleno: todavía no se sabe si el correo de su cuenta de antes está comprobado.
    const s = await m.entrar();
    expect(m.uniones()).toEqual([]);
    expect((await rellenarLibro(deps(m), { despues: "", cuantos: 10, contar: false })).cuerpo).toMatchObject({ vistos: 1, probados: 1, unidos: 1, faltan: 0 });
    expect(m.uniones()).toMatchObject([{ usuario: "pollar-ana", via: "correo" }]);
    expect((await m.llamar("estado", { sesion: s })).cuerpo.antes).toEqual({ cuentas: [cuenta], porUnir: false });
  });

  it("el relleno no une si la ficha no comprueba el correo, si ahora dice otro, si no es de Gmail o con las uniones en pausa", async () => {
    const casos = [
      { correo: "anaperez@gmail.com", probado: undefined, pausa: false, probados: 0 },
      { correo: "otra@gmail.com", probado: true as const, pausa: false, probados: 0 },
      { correo: "anaperez@gmail.com", probado: true as const, pausa: true, probados: 1 },
    ];
    for (const caso of casos) {
      const m = montar();
      m.delLibro("pollar-ana");
      m.sql.exec("INSERT INTO huellas_del_libro (huella, usuario, cuenta, creado) VALUES (?, ?, NULL, ?)", await huella("anaperez@gmail.com"), "pollar-ana", T - 1000);
      m.proveedor.correos.set("pollar-ana", { ok: true, correo: caso.correo, ...(caso.probado ? { probado: caso.probado } : {}) });
      await m.entrar();
      const r = await rellenarLibro({ ...deps(m), unionPausada: () => caso.pausa }, { despues: "", cuantos: 10, contar: false });
      expect(r.cuerpo, JSON.stringify(caso)).toMatchObject({ vistos: 1, probados: caso.probados, unidos: 0, faltan: 0 });
      expect(m.uniones(), JSON.stringify(caso)).toEqual([]);
    }
    const m = montar();
    m.delLibro("pollar-ana");
    m.proveedor.correos.set("pollar-ana", { ok: true, correo: "ana@example.org", probado: true });
    await m.entrar({ email: "ana@example.org" });
    expect((await rellenarLibro(deps(m), { despues: "", cuantos: 10, contar: false })).cuerpo).toMatchObject({ probados: 1, unidos: 0 });
    expect(m.uniones()).toEqual([]);
  });

  it("uno a la vez, de a 10 como mucho, y el pedido con sus claves", async () => {
    const m = montar();
    expect((await rellenarLibro(deps(m), { despues: "", cuantos: 11, contar: false })).estado).toBe(400);
    expect((await rellenarLibro(deps(m), { despues: "", cuantos: 1, contar: false, otro: 1 })).estado).toBe(400);
    expect((await rellenarLibro(deps(m), { despues: 3, cuantos: 1, contar: false })).estado).toBe(400);
    m.turno.tomarRelleno();
    expect(await rellenarLibro(deps(m), { despues: "", cuantos: 1, contar: true })).toEqual({ estado: 409, cuerpo: { motivo: "relleno-en-curso" } });
  });
});

describe("lo que se ve de afuera y el exporte", () => {
  it("el bloque passkey suma las uniones por vía, las ocupadas, las personas por unir y lo que falta del relleno", async () => {
    const m = montar();
    m.delLibro("pollar-1");
    m.delLibro("pollar-2");
    m.delLibro("pollar-3");
    await m.conHuella("pollar-1", "anaperez@gmail.com");
    await m.conHuella("pollar-2", "beto@example.org");
    await m.entrar();
    await m.entrar({ sub: "200000000000000000002", email: "beto@example.org" });
    const e = estadoDeLaLlave({ sql: m.sql, cupos: m.cupos, cfg: { gratisMes: false, gratisMesTope: null } as never, ahora: T, rentaLista: false, rentaApagada: null, selladorasConfiguradas: 2 });
    expect(e.uniones).toEqual({ porVia: { correo: 1 }, ocupadas: 0, porUnir: 1, faltanDelLibro: 1 });
  });

  it("las dos tablas nuevas van al exporte", async () => {
    const m = montar();
    m.delLibro("pollar-1");
    await m.conHuella("pollar-1", "anaperez@gmail.com");
    await m.entrar();
    const x = exportarTablasDeLlave(m.sql, true);
    expect(Object.keys(x.tablas)).toEqual(expect.arrayContaining(["huellas_del_libro", "uniones"]));
    expect(x.tablas.uniones).toHaveLength(1);
  });
});
