/**
 * La creación de la cuenta de sellar (ruta 5) en el objeto, sin red: Google de mentira (una llave RSA de la prueba), la red de
 * mentira de `crear-prueba.ts` (con la huella y la autorización de una simulación real) y el cerrojo de verdad. Las pruebas
 * obligatorias del paquete C que se hacen sin red: la tabla de negativos de crear, el mismo par dos veces en serie y en
 * paralelo con una sola creación y un solo cupo, los topes de 4 activas, 1 por día y 3 cada 30 días contando una en creando y
 * la excepción después de una perdida, la bolsa, el tope por hora y el freno por grupo de dirección, el nacimiento envuelto
 * que guarda el hash de fuera, y lo compartido archivado que da 503 sin pagar. Cada respuesta se mira contra el contrato.
 */
import { FeeBumpTransaction, Keypair, StrKey, TransactionBuilder, hash, xdr, type Transaction } from "@stellar/stellar-sdk/base";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type PedidoCrear, problemaDeRespuesta } from "../../../../src/llave/contrato-portero";
import { CODIGO_CUENTA } from "../../../../src/llave/redes";
import { leerConfig } from "../config";
import { Cupos } from "../cupos";
import { envolverConPatrocinadora, firmanteDe } from "../servicio";
import { sqlDePrueba } from "../sqlite-prueba";
import { RedDeCrearFalsa, autorizacionDeCreacion, claveDeDato, claveDeInstanciaDe, registroDePrueba, type RegistroDePrueba } from "./crear-prueba";
import {
  CONFIRMAR_CADA_MS,
  CONFIRMAR_EN_EL_PEDIDO,
  MARGEN_RECHAZO_S,
  VENTANA_CREAR_S,
  creacionEnElAire,
  terminarCon,
  terminarCreaciones,
  venceDelSobre,
} from "./crear";
import { emitirDesafio } from "./desafio";
import { Desplegador } from "./desplegador";
import { grupoDeFreno } from "./freno-de-grupo";
import { Formas, crearTablaDeFormas, personaDelCorreo, sujetoDelCorreo } from "./formas-de-entrar";
import { crearMemoriaDeLlaves } from "./identidad-google";
import { type ContextoLlave, atenderLlaveEnElObjeto } from "./index-llave";
import { TOPE_RECURSOS_CREAR, direccionDeLaCuenta, revisarCreacion, salDeLaCuenta } from "./lista-blanca-crear";
import { personaDe } from "./personas";
import { emitirSesion, leerSesion, vigente } from "./sesion";
import { crearTablasDeLlave } from "./tablas-llave";

const SITIO = "http://localhost:4173";
const CLIENTE = "prueba.tinkazo.invalid";
const DESPLEGADOR = Keypair.random();
const PATROCINADORA = Keypair.random();
const LLAVE_DEL_WORKER = Keypair.random();
/** La sorteadora de la corrida local, con su semilla: sin ella la llave no prende. */
const SORTEADORA_DE_PRUEBA = Keypair.random();
const CLAVES = { SESION_SECRETO: "s".repeat(32), PERSONA_SECRETO_V1: "p".repeat(32), CORREO_SECRETO_V1: "c".repeat(32), CLAVE_DESPLEGADOR: DESPLEGADOR.secret(), CLAVE_SELLADORAS: Keypair.random().secret() };
const ENV = {
  RED: "testnet",
  LLAVE: "1",
  LLAVE_PRUEBA: "1",
  GOOGLE_CLIENT_ID: CLIENTE,
  LLAVE_RP_ID: "localhost",
  LLAVE_ORIGENES: SITIO,
  CUENTA_DESPLEGADOR: DESPLEGADOR.publicKey(),
  CUENTAS_SELLADORAS: `${Keypair.random().publicKey()},${Keypair.random().publicKey()}`,
  SORTEO_SERVIDOR: "1",
  CUENTA_SORTEADORA: SORTEADORA_DE_PRUEBA.publicKey(),
  CLAVE_SORTEADORA: SORTEADORA_DE_PRUEBA.secret(),
  ...CLAVES,
};
const T = Date.UTC(2026, 11, 9, 12, 0, 0);
const DIA = 86_400_000;
const VERIFICADOR = "CC7EKIHQP3TN4CARQDND6CEOY2UXLWWC2X5GHTD5NLAT7BG5GPZIOM3F";

// La Google de mentira.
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

/** Un token de Google firmado con la llave de la prueba. */
async function token(o: { sub?: string; email?: string; nonce?: string | null; iatS?: number } = {}): Promise<string> {
  const ahoraS = Math.floor(Date.now() / 1000);
  const cuerpo: Record<string, unknown> = {
    iss: "https://accounts.google.com",
    aud: CLIENTE,
    sub: o.sub ?? "100000000000000000001",
    email: o.email ?? "ana.perez@gmail.com",
    email_verified: true,
    iat: o.iatS ?? ahoraS - 5,
    exp: ahoraS + 3000,
    ...(o.nonce === null ? {} : { nonce: o.nonce }),
  };
  const entrada = `${texto({ alg: "RS256", typ: "JWT", kid: "llave-1" })}.${texto(cuerpo)}`;
  return `${entrada}.${b64(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", par.privateKey, new TextEncoder().encode(entrada)))}`;
}

const desafio = async (proposito: "entrar" | "crear" | "perdida" = "crear") => (await emitirDesafio(proposito, Date.now(), CLAVES.SESION_SECRETO)).desafio;

/** Las personas de la prueba: cada una con su cuenta de Google. */
const ANA = { sub: "100000000000000000001", email: "ana.perez@gmail.com" };
const BETO = { sub: "200000000000000000002", email: "beto@example.org" };
const CARLA = { sub: "300000000000000000003", email: "carla@example.org" };

type Persona = typeof ANA;

/** El objeto con su contexto de crear, sin red. */
async function montar(o: { env?: Record<string, unknown> } = {}) {
  // Cada objeto nuevo arranca en la hora de la prueba (otro de la misma prueba pudo correrla).
  vi.setSystemTime(T);
  const sql = sqlDePrueba();
  const tablas = crearTablasDeLlave(sql);
  const cupos = new Cupos(sql);
  const cfg = leerConfig({ ...ENV, ...(o.env ?? {}) } as never);
  expect(cfg.llave.activa).toBe(true);
  let ahora = T;
  const reloj = () => ahora;
  const red = new RedDeCrearFalsa(cfg.passphrase, VERIFICADOR);
  const desplegador = new Desplegador({ cuenta: DESPLEGADOR.publicKey(), firmante: await firmanteDe(DESPLEGADOR.secret()), ocupadoEnLaBase: () => creacionEnElAire(sql, ahora) });
  const firmante = await firmanteDe(LLAVE_DEL_WORKER.secret());
  const avisos: Array<[string, string]> = [];
  const eventos: Array<[string, Record<string, string | number> | undefined]> = [];
  let enElAire = 0;
  const contexto: ContextoLlave = {
    sql,
    tablas,
    cfg,
    reloj,
    cupos,
    claves: { sesion: CLAVES.SESION_SECRETO, persona: CLAVES.PERSONA_SECRETO_V1, correo: CLAVES.CORREO_SECRETO_V1 },
    google: {
      memoria: crearMemoriaDeLlaves(),
      pedir: async () => new Response(JSON.stringify({ keys: [JWK] }), { status: 200, headers: { "cache-control": "public, max-age=3600" } }),
      tiempoMaxMs: 1_000_000,
    },
    registrar: (evento, datos) => eventos.push([evento, datos]),
    crear: {
      red,
      desplegador,
      envolver: (x) => envolverConPatrocinadora(x, { cuentaPatrocinadora: PATROCINADORA.publicKey(), firmante, inclusionBump: cfg.inclusionBump, passphrase: cfg.passphrase }),
      alQuedarEnElAire: () => {
        enElAire++;
      },
      // Las esperas no esperan de verdad: corren el reloj del objeto y ceden el turno, como una espera real.
      esperar: async (ms) => {
        ahora += ms;
        await new Promise((r) => setTimeout(r, 0));
      },
    },
    aviso: (para, que) => avisos.push([para, que]),
  };
  const llamar = async (pedido: PedidoCrear, ip = "10.0.0.1") => {
    const r = await atenderLlaveEnElObjeto({ ruta: "crear", pedido, sesion: null, anfitrion: "127.0.0.1", ip }, contexto);
    expect(problemaDeRespuesta("crear", r.estado, r.cuerpo), `${r.estado} ${JSON.stringify(r.cuerpo)}`).toBeNull();
    return r;
  };
  /** El pedido de crear de un registro, con un token nuevo de la persona y un desafío de crear nuevo. */
  const pedidoDe = async (reg: RegistroDePrueba, quien: Persona = ANA, nonce?: string): Promise<PedidoCrear> => ({
    token: await token({ ...quien, nonce: nonce ?? (await desafio()) }),
    ...reg.pedido,
    etiqueta: "celular",
  });
  const cuentaDe = (reg: RegistroDePrueba) => direccionDeLaCuenta(DESPLEGADOR.publicKey(), salDeLaCuenta(reg.credencial, reg.llave), cfg.passphrase);
  const filas = () => sql.exec("SELECT * FROM cuentas_llave ORDER BY creada, cuenta").toArray();
  const cuantos = (tabla: string, donde = "1 = 1") => Number(sql.exec(`SELECT COUNT(*) AS n FROM ${tabla} WHERE ${donde}`).toArray()[0]?.n);
  const personaDeGoogle = (quien: Persona) => personaDe(`google:${quien.sub}`, CLAVES.PERSONA_SECRETO_V1);
  /** Una fila de cuenta puesta a mano, para los topes. */
  const fila = async (quien: Persona, o: { estado: string; gastada: number; creada: number; actualizada?: number; n: number }) => {
    const c = StrKey.encodeContract(hash(new TextEncoder().encode(`fila-${o.n}`)));
    sql.exec(
      "INSERT INTO cuentas_llave (credencial, cuenta, persona, pub, rp_id, estado, gastada, creada, actualizada) VALUES (?, ?, ?, ?, 'localhost', ?, ?, ?, ?)",
      `cred${o.n}`,
      c,
      await personaDeGoogle(quien),
      `pub${o.n}`,
      o.estado,
      o.gastada,
      o.creada,
      o.actualizada ?? o.creada,
    );
  };
  /** La parte de la alarma que termina las creaciones. */
  const terminar = (o: { presupuestoMs?: number } = {}) => terminarCreaciones({ sql, cupos, red, reloj, passphrase: cfg.passphrase, registrar: (e, d) => eventos.push([e, d]), ...o });
  return {
    terminar,
    sql,
    cupos,
    cfg,
    red,
    desplegador,
    contexto,
    avisos,
    eventos,
    llamar,
    pedidoDe,
    cuentaDe,
    filas,
    cuantos,
    fila,
    personaDeGoogle,
    enElAire: () => enElAire,
    /** Corre el reloj del objeto y el de los tokens nuevos. */
    correr: (ms: number) => {
      ahora += ms;
      vi.setSystemTime(ahora);
    },
    ahora: () => ahora,
  };
}

/**
 * Lo que sigue de fondo después de contestar (la espera que pregunta si la cuenta entró) corre el reloj de la prueba de a dos segundos, y
 * se adelanta a lo que la prueba está mirando mientras se firma algo. Acá espera a que la prueba lo suelte.
 */
function frenarElFondo(m: Awaited<ReturnType<typeof montar>>): () => void {
  const crear = m.contexto.crear as NonNullable<ContextoLlave["crear"]>;
  const esperar = crear.esperar as (ms: number) => Promise<void>;
  let soltar = (): void => undefined;
  const suelto = new Promise<void>((r) => (soltar = r));
  crear.esperar = async (ms) => {
    if (ms > CONFIRMAR_CADA_MS) await suelto;
    await esperar(ms);
  };
  return soltar;
}

const hexDe = (b: Uint8Array) => Buffer.from(b).toString("hex");

describe("un correo que ya tiene una cuenta que entra con un código", () => {
  it("crear con Google no abre una segunda: falta el código, y no se gasta ni se manda nada", async () => {
    const m = await montar();
    m.sql.exec("INSERT INTO personas (persona, huella_correo, creada, ultimo) VALUES (?, NULL, ?, ?)", await personaDelCorreo(BETO.email, CLAVES.PERSONA_SECRETO_V1), T, T);
    expect(await m.llamar(await m.pedidoDe(await registroDePrueba(), BETO))).toEqual({ estado: 409, cuerpo: { motivo: "falta-codigo" } });
    expect([m.cuantos("personas"), m.cuantos("cuentas_llave"), m.cuantos("desafios"), m.cuantos("uso")]).toEqual([1, 0, 0, 0]);
    expect((await m.llamar(await m.pedidoDe(await registroDePrueba(), CARLA))).estado).toBe(200);
  });
});

describe("un Google unido a la cuenta de un correo", () => {
  it("si se une mientras se crea, no nace una segunda cuenta: pide otro Google, y con ese la crea en la que corresponde", async () => {
    const m = await montar();
    crearTablaDeFormas(m.sql);
    const cuenta = await personaDelCorreo(BETO.email, CLAVES.PERSONA_SECRETO_V1);
    const deGoogle = await m.personaDeGoogle(BETO);
    const sujeto = await sujetoDelCorreo(cuenta);
    m.red.antesDeSimular = () => {
      m.red.antesDeSimular = undefined as never;
      m.sql.exec("INSERT INTO personas (persona, huella_correo, creada, ultimo) VALUES (?, NULL, ?, ?)", cuenta, T, T);
      new Formas(m.sql).unir(deGoogle, { persona: cuenta, sujeto }, T);
    };
    const registro = await registroDePrueba();
    expect(await m.llamar(await m.pedidoDe(registro, BETO))).toEqual({ estado: 401, cuerpo: { motivo: "token", razon: "nonce" } });
    expect([m.cuantos("personas"), m.cuantos("cuentas_llave"), m.cuantos("desafios")]).toEqual([1, 0, 0]);
    expect(await m.llamar(await m.pedidoDe(registro, BETO))).toMatchObject({ estado: 200, cuerpo: { sujeto } });
    expect(m.sql.exec("SELECT persona FROM cuentas_llave").toArray()).toEqual([{ persona: cuenta }]);
  });

  it("crear abre la cuenta del correo y dice de quién es, también al repetir el pedido. Con uno sin unir, no suma nada", async () => {
    const m = await montar();
    crearTablaDeFormas(m.sql);
    const cuenta = await personaDelCorreo(BETO.email, CLAVES.PERSONA_SECRETO_V1);
    const sujeto = await sujetoDelCorreo(cuenta);
    m.sql.exec("INSERT INTO personas (persona, huella_correo, creada, ultimo) VALUES (?, NULL, ?, ?)", cuenta, T, T);
    new Formas(m.sql).unir(await m.personaDeGoogle(BETO), { persona: cuenta, sujeto }, T);
    const pedido = await m.pedidoDe(await registroDePrueba(), BETO);
    for (const vez of ["primera", "repetida"]) expect(await m.llamar(pedido), vez).toMatchObject({ estado: 200, cuerpo: { sujeto } });
    expect(m.filas().map((f) => f.persona)).toEqual([cuenta]);
    expect((await m.llamar(await m.pedidoDe(await registroDePrueba(), CARLA))).cuerpo).not.toHaveProperty("sujeto");
  });
});

describe("una creación de punta a punta", () => {
  it("200 activa con su nacimiento envuelto (el hash de fuera), una sesión que vale y todo guardado sin nada de Google", async () => {
    const m = await montar();
    const reg = await registroDePrueba();
    const r = await m.llamar(await m.pedidoDe(reg));
    expect(r.estado).toBe(200);
    const cuerpo = r.cuerpo as { estado: string; cuenta: string; credentialId: string; publicKey: string; nacimiento: { hash: string; hashInterno: string; ledger: number; sobre: string }; sesion: string; vence: number };
    expect(cuerpo).toMatchObject({ estado: "activa", cuenta: m.cuentaDe(reg), credentialId: reg.pedido.credentialId, publicKey: reg.pedido.publicKey });
    // El nacimiento: el sobre que entró, un aumento de comisión de la patrocinadora, cuyo hash es el de fuera.
    const n = cuerpo.nacimiento;
    expect(n.hash).not.toBe(n.hashInterno);
    const sobre = TransactionBuilder.fromXDR(n.sobre, m.cfg.passphrase);
    expect(sobre).toBeInstanceOf(FeeBumpTransaction);
    const bump = sobre as FeeBumpTransaction;
    expect(hexDe(bump.hash())).toBe(n.hash);
    expect(hexDe(bump.innerTransaction.hash())).toBe(n.hashInterno);
    expect(bump.feeSource).toBe(PATROCINADORA.publicKey());
    expect(bump.innerTransaction.source).toBe(DESPLEGADOR.publicKey());
    expect(n.ledger).toBe(m.red.ledger);
    // La interna del sobre guardado vuelve a pasar la lista blanca entera.
    const interna = bump.innerTransaction as Transaction;
    const revisada = revisarCreacion(interna, {
      passphrase: m.cfg.passphrase,
      desplegador: DESPLEGADOR.publicKey(),
      codigoCuenta: CODIGO_CUENTA,
      verificador: VERIFICADOR,
      credencial: reg.credencial,
      llave: reg.llave,
      cuenta: m.cuentaDe(reg),
      secuencia: "101",
      venceS: Math.floor(T / 1000) + VENTANA_CREAR_S,
      inclusionExterna: m.cfg.inclusionBump,
    });
    expect(revisada).toMatchObject({ ok: true });
    // La fila: activa, cobrada, con su nacimiento, la huella de los argumentos y las claves de la cuenta nueva.
    const persona = await m.personaDeGoogle(ANA);
    const [f] = m.filas();
    expect(f).toMatchObject({ credencial: reg.pedido.credentialId, pub: reg.pedido.publicKey, cuenta: m.cuentaDe(reg), persona, rp_id: "localhost", estado: "activa", etiqueta: "celular", gastada: 1, hash_interno: n.hashInterno, hash_externo: n.hash, ledger_nacimiento: n.ledger, sobre: n.sobre });
    if (revisada.ok) expect(f).toMatchObject({ huella_args: revisada.huellaArgs, claves: JSON.stringify(revisada.claves) });
    // El grupo de dirección vive en la fila solo mientras se crea.
    expect(f).toMatchObject({ grupo_ip: null });
    // El gasto: una fila de crear de la persona, cerrada con lo que cobró la red, y nada en el cupo del mes.
    expect(m.sql.exec("SELECT hash, cuenta, metodo, estado, real, titular FROM uso").toArray()).toEqual([{ hash: n.hashInterno, cuenta: m.cuentaDe(reg), metodo: "crear", estado: "ok", real: m.red.recursos, titular: persona }]);
    expect(m.cuantos("cuentas")).toBe(0);
    // El desafío gastado, la persona anotada, y la sesión vale.
    expect(m.cuantos("desafios", "proposito = 'crear'")).toBe(1);
    const s = await leerSesion(cuerpo.sesion, CLAVES.SESION_SECRETO);
    expect(s.ok).toBe(true);
    const quien = m.sql.exec("SELECT * FROM personas").toArray()[0] as { sesion_desde: number; bloqueada: number };
    if (s.ok) expect(vigente(s.carga, quien, m.ahora())).toEqual({ ok: true });
    // El freno por grupo, con su HMAC y nunca la dirección.
    expect(m.sql.exec("SELECT grupo, creaciones FROM frenos_ip").toArray()).toEqual([{ grupo: await grupoDeFreno("10.0.0.1", CLAVES.SESION_SECRETO), creaciones: 1 }]);
    expect(JSON.stringify(m.sql.exec("SELECT * FROM frenos_ip").toArray())).not.toContain("10.0.0");
    // Un solo envío, el aviso por correo y nada de Google, de la persona ni de la cuenta en la bitácora.
    expect(m.red.enviados).toHaveLength(1);
    expect(m.avisos).toEqual([["ana.perez@gmail.com", "crear"]]);
    expect(m.enElAire()).toBe(1);
    const anotado = JSON.stringify(m.eventos);
    for (const dato of [persona, m.cuentaDe(reg), "ana", "gmail", n.hash, n.hashInterno]) expect(anotado).not.toContain(dato);
    expect(await m.desplegador.libre()).toBeUndefined();
    expect(m.desplegador.ocupado()).toBe(false);
  });

  it("si entró otro sobre con la misma interna (alguien la envolvió de nuevo), se guarda el que entró y su hash", async () => {
    const m = await montar();
    m.red.desenlace = "nada";
    const reg = await registroDePrueba();
    const r = await m.llamar(await m.pedidoDe(reg));
    expect(r.estado).toBe(202);
    const nuestro = m.red.enviados[0] as string;
    const interna = (TransactionBuilder.fromXDR(nuestro, m.cfg.passphrase) as FeeBumpTransaction).innerTransaction;
    const otraPaga = TransactionBuilder.buildFeeBumpTransaction(Keypair.random(), "5000", interna, m.cfg.passphrase);
    otraPaga.sign(Keypair.random());
    const hashInterno = hexDe(interna.hash());
    m.red.fijar(hashInterno, { status: "SUCCESS", ledger: 42, sobre: otraPaga.toXDR() });
    expect(await m.terminar()).toBe(false);
    expect(m.filas()[0]).toMatchObject({ estado: "activa", hash_interno: hashInterno, hash_externo: hexDe(otraPaga.hash()), sobre: otraPaga.toXDR(), ledger_nacimiento: 42 });
    // Sin el sobre de la red (un RPC viejo), queda el guardado.
    const m2 = await montar();
    m2.red.conSobre = false;
    const reg2 = await registroDePrueba();
    const r2 = await m2.llamar(await m2.pedidoDe(reg2));
    expect(r2.estado).toBe(200);
    expect((r2.cuerpo as { nacimiento: { sobre: string } }).nacimiento.sobre).toBe(m2.red.enviados[0]);
  });
});

describe("si la llave se copia, y quién la guarda (issue 850)", () => {
  it("quedan guardados con el permiso por horas prendido, y apagado no se guarda nada", async () => {
    const modelo = Uint8Array.from({ length: 16 }, (_, i) => i + 1);
    for (const [env, copiada, guardada_en] of [[{}, null, null], [{ LLAVE_PERMISO: "1" }, 2, "01020304-0506-0708-090a-0b0c0d0e0f10"]] as const) {
      const m = await montar({ env });
      expect((await m.llamar(await m.pedidoDe(await registroDePrueba({ banderas: 0x5d, modelo })))).estado).toBe(200);
      expect(m.filas()).toMatchObject([{ estado: "activa", copiada, guardada_en }]);
    }
  });
});

describe("el mismo par dos veces", () => {
  it("en serie: una sola creación y un solo cupo; la repetición no gasta desafío, cupo ni bolsa", async () => {
    const m = await montar();
    const reg = await registroDePrueba();
    const pedido = await m.pedidoDe(reg);
    const primero = await m.llamar(pedido);
    expect(primero.estado).toBe(200);
    // El mismo pedido otra vez (se perdió la respuesta): el mismo estado, con una sesión nueva.
    const otra = await m.llamar(pedido);
    expect(otra).toMatchObject({ estado: 200, cuerpo: { estado: "activa", cuenta: m.cuentaDe(reg), nacimiento: (primero.cuerpo as { nacimiento: unknown }).nacimiento } });
    expect(otra.cuerpo.sesion).toBeDefined();
    // Con otro token y otro desafío: tampoco crea, ese desafío queda sin gastar y no hay sesión (no es el mismo pedido).
    const tercero = await m.llamar(await m.pedidoDe(reg));
    expect(tercero).toMatchObject({ estado: 200, cuerpo: { estado: "activa" } });
    expect(tercero.cuerpo).not.toHaveProperty("sesion");
    expect(tercero.cuerpo).not.toHaveProperty("vence");
    expect(m.red.enviados).toHaveLength(1);
    expect(m.red.simulaciones).toBe(1);
    expect(m.cuantos("uso")).toBe(1);
    expect(m.cuantos("desafios", "proposito = 'crear'")).toBe(1);
    expect(m.cuantos("cuentas_llave")).toBe(1);
    expect(m.sql.exec("SELECT creaciones FROM frenos_ip").toArray()).toEqual([{ creaciones: 1 }]);
    expect(m.avisos).toHaveLength(1);
  });

  it("la repetición da sesión solo al mismo pedido y sin cortes de sesiones después; un desafío vencido da 401 nonce", async () => {
    const m = await montar();
    const reg = await registroDePrueba();
    const d = await desafio();
    const pedido = await m.pedidoDe(reg, ANA, d);
    expect((await m.llamar(pedido)).estado).toBe(200);
    // El mismo pedido, con su desafío usado y vivo: estado con sesión.
    expect((await m.llamar(pedido)).cuerpo).toHaveProperty("sesion");
    // Otro token fresco con el mismo desafío usado y vivo: también es ese pedido.
    expect((await m.llamar({ ...pedido, token: await token({ ...ANA, nonce: d }) })).cuerpo).toHaveProperty("sesion");
    // Después de cerrar todas las sesiones, el mismo pedido ya no da sesión: solo el estado.
    m.sql.exec("UPDATE personas SET sesion_desde = ?", m.ahora() + 1);
    const tras = await m.llamar(pedido);
    expect(tras).toMatchObject({ estado: 200, cuerpo: { estado: "activa" } });
    expect(tras.cuerpo).not.toHaveProperty("sesion");
    // Vencido el desafío, con un token fresco que lo trae: 401 nonce. El vencimiento se mira siempre.
    m.correr(301_000);
    expect(await m.llamar({ ...pedido, token: await token({ ...ANA, nonce: d }) })).toEqual({ estado: 401, cuerpo: { motivo: "token", razon: "nonce" } });
  });

  it("la mirada verifica el token entero: otro propósito, viejo o con un desafío que no emitió el portero no pasan", async () => {
    const m = await montar();
    const reg = await registroDePrueba();
    expect((await m.llamar(await m.pedidoDe(reg))).estado).toBe(200);
    const con = async (t: string) => m.llamar({ token: t, ...reg.pedido, etiqueta: "celular" });
    expect(await con(await token({ ...ANA, nonce: await desafio("entrar") }))).toEqual({ estado: 401, cuerpo: { motivo: "token", razon: "nonce" } });
    expect(await con(await token({ ...ANA, nonce: await desafio("perdida") }))).toEqual({ estado: 401, cuerpo: { motivo: "token", razon: "nonce" } });
    expect(await con(await token({ ...ANA, nonce: b64(new Uint8Array(32).fill(7)) }))).toEqual({ estado: 401, cuerpo: { motivo: "token", razon: "nonce" } });
    expect(await con(await token({ ...ANA, nonce: null }))).toEqual({ estado: 401, cuerpo: { motivo: "token", razon: "nonce" } });
    expect(await con(await token({ ...ANA, nonce: await desafio(), iatS: Math.floor(T / 1000) - 301 }))).toEqual({ estado: 401, cuerpo: { motivo: "token", razon: "viejo" } });
    expect(m.red.enviados).toHaveLength(1);
  });

  it("otra persona con el mismo par: 409 de-otra-persona, sin gastar nada; la misma credencial con otra llave es otra cuenta", async () => {
    const m = await montar();
    const reg = await registroDePrueba();
    expect((await m.llamar(await m.pedidoDe(reg))).estado).toBe(200);
    expect(await m.llamar(await m.pedidoDe(reg, BETO))).toEqual({ estado: 409, cuerpo: { motivo: "de-otra-persona" } });
    expect(m.cuantos("desafios", "proposito = 'crear'")).toBe(1);
    // Conocer la credencial de Ana no le ocupa su cuenta: con otra llave es otra dirección.
    const otraLlave = await registroDePrueba({ credencial: reg.credencial });
    expect(m.cuentaDe(otraLlave)).not.toBe(m.cuentaDe(reg));
    const r = await m.llamar(await m.pedidoDe(otraLlave, BETO), "10.9.0.1");
    expect(r).toMatchObject({ estado: 200, cuerpo: { cuenta: m.cuentaDe(otraLlave) } });
    expect(m.cuantos("cuentas_llave")).toBe(2);
  });

  it("en paralelo: una sola creación y un solo cupo", async () => {
    const m = await montar();
    const reg = await registroDePrueba();
    const pedido = await m.pedidoDe(reg);
    const [a, b] = await Promise.all([m.llamar(pedido), m.llamar(pedido)]);
    const estados = [a.estado, b.estado].sort();
    expect(estados[0]).toBe(200);
    expect([200, 202, 503]).toContain(estados[1]);
    expect(m.red.enviados).toHaveLength(1);
    expect(m.cuantos("uso")).toBe(1);
    expect(m.cuantos("cuentas_llave")).toBe(1);
    // El que encontró ocupado repite el mismo pedido y recibe el estado.
    expect(await m.llamar(pedido)).toMatchObject({ estado: 200, cuerpo: { estado: "activa" } });
    expect(m.red.enviados).toHaveLength(1);
  });
});

describe("los topes de la persona", () => {
  it("dos pares de la misma persona a la vez (dos pestañas): no pasan los dos", async () => {
    const m = await montar();
    m.red.desenlace = "nada";
    const [a, b] = await Promise.all([m.llamar(await m.pedidoDe(await registroDePrueba())), m.llamar(await m.pedidoDe(await registroDePrueba()))]);
    const estados = [a.estado, b.estado].sort();
    expect(estados[0]).toBe(202);
    expect([429, 503]).toContain(estados[1]);
    expect(m.red.enviados).toHaveLength(1);
    // Con la primera todavía creando, la segunda del mismo día pasa (son dos por día) y la tercera no, aunque el cerrojo esté libre.
    m.correr((VENTANA_CREAR_S + 120) * 1000);
    await m.desplegador.libre();
    expect((await m.llamar(await m.pedidoDe(await registroDePrueba()))).estado).toBe(202);
    m.correr((VENTANA_CREAR_S + 120) * 1000);
    await m.desplegador.libre();
    const otra = await m.llamar(await m.pedidoDe(await registroDePrueba()));
    expect(otra).toMatchObject({ estado: 429, cuerpo: { motivo: "tope-persona", que: "dia" } });
  });

  it("el tope del día es atómico con una en creando: si otra se mete mientras se simula, el tramo que escribe la frena sin dejar nada", async () => {
    const m = await montar();
    // Ya preparó un aparato hoy: la que se mete es la segunda del día, y esta sería la tercera.
    await m.fila(ANA, { estado: "activa", gastada: 1, creada: T - 3_600_000, n: 9 });
    const persona = await m.personaDeGoogle(ANA);
    m.red.antesDeSimular = () => {
      // Otra creación de Ana entra mientras esta espera a la red (otro objeto, otro camino: lo que sea).
      m.sql.exec(
        "INSERT INTO cuentas_llave (credencial, cuenta, persona, pub, rp_id, estado, gastada, hash_interno, creada, actualizada) VALUES ('x', ?, ?, 'y', 'localhost', 'creando', 0, NULL, ?, ?)",
        StrKey.encodeContract(hash(new TextEncoder().encode("intrusa"))),
        persona,
        T,
        T,
      );
    };
    const r = await m.llamar(await m.pedidoDe(await registroDePrueba()));
    expect(r).toMatchObject({ estado: 429, cuerpo: { motivo: "tope-persona", que: "dia" } });
    expect(m.red.enviados).toHaveLength(0);
    expect(m.cuantos("uso")).toBe(0);
    expect(m.cuantos("desafios")).toBe(0);
    expect(m.cuantos("frenos_ip")).toBe(0);
    expect(m.cuantos("cuentas_llave")).toBe(2);
  });

  it("4 entre creando y activas, 2 por día y 3 cada 30 días; una alterada no cuenta entre las 4", async () => {
    const viejo = T - 40 * DIA;
    const m = await montar();
    for (let n = 0; n < 4; n++) await m.fila(ANA, { estado: "activa", gastada: 1, creada: viejo + n, n });
    expect(await m.llamar(await m.pedidoDe(await registroDePrueba()))).toEqual({ estado: 429, cuerpo: { motivo: "tope-persona", que: "activas", liberaEn: 0 } });
    m.sql.exec("UPDATE cuentas_llave SET estado = 'alterada' WHERE credencial = 'cred0'");
    expect((await m.llamar(await m.pedidoDe(await registroDePrueba()))).estado).toBe(200);

    const dia = await montar();
    await dia.fila(ANA, { estado: "activa", gastada: 1, creada: T - 3 * 3_600_000, n: 1 });
    await dia.fila(ANA, { estado: "activa", gastada: 1, creada: T - 3_600_000, n: 2 });
    expect(await dia.llamar(await dia.pedidoDe(await registroDePrueba()))).toEqual({ estado: 429, cuerpo: { motivo: "tope-persona", que: "dia", liberaEn: T - 3 * 3_600_000 + DIA } });

    const treinta = await montar();
    for (const [n, hace] of [2, 5, 10].entries()) await treinta.fila(ANA, { estado: "activa", gastada: 1, creada: T - hace * DIA, n });
    expect(await treinta.llamar(await treinta.pedidoDe(await registroDePrueba()))).toEqual({ estado: 429, cuerpo: { motivo: "tope-persona", que: "30d", liberaEn: T - 10 * DIA + 30 * DIA } });
    expect(treinta.cuantos("desafios")).toBe(0);
    expect(treinta.red.simulaciones).toBe(0);
  });

  it("una en creando cuenta para el día; una rechazada sin cobrar no cuenta; una rechazada cobrada sí", async () => {
    // Con otra del día ya hecha: la que se mira es la segunda.
    const creando = await montar();
    await creando.fila(ANA, { estado: "activa", gastada: 1, creada: T - 3_600_000, n: 9 });
    await creando.fila(ANA, { estado: "creando", gastada: 0, creada: T - 60_000, n: 1 });
    expect(await creando.llamar(await creando.pedidoDe(await registroDePrueba()))).toMatchObject({ estado: 429, cuerpo: { motivo: "tope-persona", que: "dia" } });

    const sinCobrar = await montar();
    await sinCobrar.fila(ANA, { estado: "activa", gastada: 1, creada: T - 3_600_000, n: 9 });
    await sinCobrar.fila(ANA, { estado: "rechazada", gastada: 0, creada: T - 60_000, n: 1 });
    expect((await sinCobrar.llamar(await sinCobrar.pedidoDe(await registroDePrueba()))).estado).toBe(200);

    const cobrada = await montar();
    await cobrada.fila(ANA, { estado: "activa", gastada: 1, creada: T - 3_600_000, n: 9 });
    await cobrada.fila(ANA, { estado: "rechazada", gastada: 1, creada: T - 60_000, n: 1 });
    expect(await cobrada.llamar(await cobrada.pedidoDe(await registroDePrueba()))).toMatchObject({ estado: 429, cuerpo: { motivo: "tope-persona", que: "dia" } });
  });

  it("la excepción después de una perdida: la creación de las 72 horas siguientes no cuenta en los 30 días", async () => {
    const armar = async (conPerdida: boolean) => {
      const m = await montar();
      await m.fila(ANA, { estado: "activa", gastada: 1, creada: T - 20 * DIA, n: 1 });
      await m.fila(ANA, { estado: conPerdida ? "perdida" : "activa", gastada: 1, creada: T - 10 * DIA, actualizada: T - 2 * DIA, n: 2 });
      await m.fila(ANA, { estado: "activa", gastada: 1, creada: T - 40 * 3_600_000, n: 3 });
      return m;
    };
    const sin = await armar(false);
    expect(await sin.llamar(await sin.pedidoDe(await registroDePrueba()))).toMatchObject({ estado: 429, cuerpo: { motivo: "tope-persona", que: "30d" } });
    const con = await armar(true);
    expect((await con.llamar(await con.pedidoDe(await registroDePrueba()))).estado).toBe(200);
  });

  it("una persona bloqueada: 403 sin gastar nada", async () => {
    const m = await montar();
    m.sql.exec("INSERT INTO personas (persona, huella_correo, creada, ultimo, sesion_desde, bloqueada) VALUES (?, NULL, ?, ?, 0, 1)", await m.personaDeGoogle(ANA), T - DIA, T - DIA);
    expect(await m.llamar(await m.pedidoDe(await registroDePrueba()))).toEqual({ estado: 403, cuerpo: { motivo: "bloqueada" } });
    expect(m.cuantos("desafios")).toBe(0);
    expect(m.red.simulaciones).toBe(0);
  });
});

describe("los frenos de todos", () => {
  it("el tope por hora entre todas las personas, con su ajuste en caliente", async () => {
    const m = await montar();
    for (let n = 0; n < 10; n++) await m.fila({ sub: `9${n}`, email: `x${n}@example.org` }, { estado: n % 2 ? "creando" : "activa", gastada: n % 2 ? 0 : 1, creada: T - 1000 * (n + 1), n });
    // Una de hace más de una hora y otra rechazada sin cobrar no cuentan.
    await m.fila(BETO, { estado: "activa", gastada: 1, creada: T - 2 * 3_600_000, n: 20 });
    await m.fila(BETO, { estado: "rechazada", gastada: 0, creada: T - 1000, n: 21 });
    expect(await m.llamar(await m.pedidoDe(await registroDePrueba()))).toEqual({ estado: 429, cuerpo: { motivo: "tope-crear", que: "hora" } });
    m.cupos.fijarAjuste("llave_crear_hora", "11", T);
    expect((await m.llamar(await m.pedidoDe(await registroDePrueba()))).estado).toBe(200);
  });

  it("el freno por grupo de dirección: 2 por día por /24, otro bloque sigue", async () => {
    const m = await montar();
    expect((await m.llamar(await m.pedidoDe(await registroDePrueba(), ANA), "10.0.0.1")).estado).toBe(200);
    expect((await m.llamar(await m.pedidoDe(await registroDePrueba(), BETO), "10.0.0.2")).estado).toBe(200);
    expect(await m.llamar(await m.pedidoDe(await registroDePrueba(), CARLA), "10.0.0.99")).toEqual({ estado: 429, cuerpo: { motivo: "tope-crear", que: "ip" } });
    expect((await m.llamar(await m.pedidoDe(await registroDePrueba(), CARLA), "10.0.1.5")).estado).toBe(200);
    // Al día siguiente, el mismo bloque vuelve a poder.
    m.correr(DIA);
    expect((await m.llamar(await m.pedidoDe(await registroDePrueba(), { sub: "4", email: "d@example.org" }), "10.0.0.7")).estado).toBe(200);
  });

  it("el freno por grupo de dirección se mueve en caliente para un evento, y con un 0 vuelve a 2", async () => {
    const m = await montar();
    m.cupos.fijarAjuste("llave_crear_grupo_dia", "3", T);
    const gente = [ANA, BETO, CARLA];
    for (const [i, quien] of gente.entries()) expect((await m.llamar(await m.pedidoDe(await registroDePrueba(), quien), `10.0.0.${i + 1}`)).estado).toBe(200);
    const cuarta = { sub: "4", email: "d@example.org" };
    expect(await m.llamar(await m.pedidoDe(await registroDePrueba(), cuarta), "10.0.0.9")).toEqual({ estado: 429, cuerpo: { motivo: "tope-crear", que: "ip" } });
    m.cupos.fijarAjuste("llave_crear_grupo_dia", "4", T);
    expect((await m.llamar(await m.pedidoDe(await registroDePrueba(), cuarta), "10.0.0.9")).estado).toBe(200);
    m.cupos.fijarAjuste("llave_crear_grupo_dia", "0", T);
    expect((await m.llamar(await m.pedidoDe(await registroDePrueba(), { sub: "5", email: "e@example.org" }), "10.0.0.10")).estado).toBe(429);
  });

  it("la bolsa de crear: una persona nueva usa la mitad, una de antes la entera, y lo que no entra da 503 sin gastar nada", async () => {
    const m = await montar();
    const total = m.red.recursos + 2 * m.cfg.inclusionBump;
    // La bolsa del día alcanza para una creación y media: la mitad no alcanza para la segunda de alguien nuevo.
    m.cupos.fijarAjuste("llave_bolsa_crear", String(Math.floor(total * 2.5)), T);
    expect((await m.llamar(await m.pedidoDe(await registroDePrueba(), ANA), "10.1.0.1")).estado).toBe(200);
    const beto = await m.pedidoDe(await registroDePrueba(), BETO);
    expect(await m.llamar(beto, "10.2.0.1")).toEqual({ estado: 503, cuerpo: { motivo: "bolsa" } });
    expect(m.cuantos("desafios", "proposito = 'crear'")).toBe(1);
    expect(m.red.enviados).toHaveLength(1);
    // Carla entró hace más de 7 días: usa la bolsa entera.
    m.sql.exec("INSERT INTO personas (persona, huella_correo, creada, ultimo, sesion_desde, bloqueada) VALUES (?, NULL, ?, ?, 0, 0)", await m.personaDeGoogle(CARLA), T - 8 * DIA, T - 8 * DIA);
    expect((await m.llamar(await m.pedidoDe(await registroDePrueba(), CARLA), "10.3.0.1")).estado).toBe(200);
    // Ya no entra ninguna más.
    m.sql.exec("UPDATE personas SET creada = ? WHERE persona = ?", T - 9 * DIA, await m.personaDeGoogle(BETO));
    expect(await m.llamar(await m.pedidoDe(await registroDePrueba(), BETO), "10.4.0.1")).toEqual({ estado: 503, cuerpo: { motivo: "bolsa" } });
  });

  it("la pausa de la llave frena crear: 503 apagado pausa", async () => {
    const m = await montar();
    m.cupos.fijarAjuste("llave_pausa", "1", T);
    expect(await m.llamar(await m.pedidoDe(await registroDePrueba()))).toEqual({ estado: 503, cuerpo: { motivo: "apagado", detalle: "pausa" } });
    expect(m.red.simulaciones).toBe(0);
  });
});

describe("la tabla de negativos de crear", () => {
  it("el registro: llave que no es un punto, credencial larga, otro RP ID u otro origen; sin red y sin gastar nada", async () => {
    const m = await montar();
    const bueno = await registroDePrueba();
    const fuera = Buffer.from(bueno.llave);
    fuera[40] = (fuera[40] as number) ^ 0x55;
    const casos: Array<[string, PedidoCrear, string]> = [
      ["llave que no es un punto", { ...(await m.pedidoDe(bueno)), publicKey: b64(fuera) }, "llave"],
      ["credencial larga", await m.pedidoDe(await registroDePrueba({ credencial: new Uint8Array(192).fill(1) })), "credencial-larga"],
      ["otro RP ID", await m.pedidoDe(await registroDePrueba({ rpId: "tinkazo.app" })), "rp"],
      ["otro origen", await m.pedidoDe(await registroDePrueba({ origen: "https://tinkazo.app" })), "origen"],
      ["un desbloqueo", await m.pedidoDe(await registroDePrueba({ tipo: "webauthn.get" })), "registro"],
    ];
    for (const [nombre, pedido, razon] of casos) expect(await m.llamar(pedido), nombre).toEqual({ estado: 400, cuerpo: { motivo: "no-permitida", razon } });
    expect(m.red.simulaciones).toBe(0);
    expect(m.cuantos("desafios")).toBe(0);
    expect(m.cuantos("personas")).toBe(0);
  });

  it("una red que miente en la simulación (otra autorización, escritura ajena): no se firma, no se paga y queda anotado", async () => {
    const otro = StrKey.encodeContract(hash(new TextEncoder().encode("ajeno")));
    type Sim = { datos: xdr.SorobanTransactionData; auth: xdr.SorobanAuthorizationEntry[] };
    const casos: Array<[string, (s: Sim) => Sim, string]> = [
      ["autorización con una llamada debajo", (s) => ({ ...s, auth: s.auth.map((a) => autorizacionDeCreacion(xdrDeCreacion(a), { sub: true })) }), "autorizacion"],
      ["dos autorizaciones", (s) => ({ ...s, auth: [...s.auth, ...s.auth] }), "autorizacion"],
      [
        "escritura en otro contrato",
        (s) => {
          const h = s.datos.resources.footprint;
          return { ...s, datos: rehacer(s.datos, h.readOnly, [...h.readWrite, claveDeDato(otro)]) };
        },
        "huella",
      ],
    ];
    for (const [nombre, cambiar, motivo] of casos) {
      const m = await montar();
      m.red.cambiarSimulacion = cambiar;
      expect(await m.llamar(await m.pedidoDe(await registroDePrueba())), nombre).toEqual({ estado: 502, cuerpo: { motivo: "red", detalle: "creacion" } });
      expect(m.red.enviados, nombre).toHaveLength(0);
      expect(m.cuantos("uso"), nombre).toBe(0);
      expect(m.cuantos("desafios"), nombre).toBe(0);
      expect(m.eventos.some(([e, d]) => e === "error-lista-blanca-crear" && d?.motivo === motivo), nombre).toBe(true);
    }
  });

  it("recursos sobre el tope: 503 bolsa sin pagar", async () => {
    const m = await montar();
    m.red.recursos = TOPE_RECURSOS_CREAR + 1;
    expect(await m.llamar(await m.pedidoDe(await registroDePrueba()))).toEqual({ estado: 503, cuerpo: { motivo: "bolsa" } });
    expect(m.red.enviados).toHaveLength(0);
    expect(m.cuantos("uso")).toBe(0);
  });

  it("algo compartido archivado da 503 archivado sin pagar, venga en los datos o como restauración aparte", async () => {
    for (const como of ["datos", "aparte"] as const) {
      const m = await montar();
      if (como === "datos") m.red.archivadas = [0];
      else m.red.restaurar = true;
      expect(await m.llamar(await m.pedidoDe(await registroDePrueba())), como).toEqual({ estado: 503, cuerpo: { motivo: "archivado", que: "compartido" } });
      expect(m.red.enviados).toHaveLength(0);
      expect(m.cuantos("uso")).toBe(0);
      expect(m.cuantos("desafios")).toBe(0);
      expect(m.cuantos("cuentas_llave")).toBe(0);
      expect(m.eventos.some(([e]) => e === "error-archivado")).toBe(true);
    }
  });

  it("una simulación que fallaría: 502 red sin pagar", async () => {
    const m = await montar();
    m.red.fallaria = "HostError: Error(Storage, ExistingValue)";
    expect(await m.llamar(await m.pedidoDe(await registroDePrueba()))).toEqual({ estado: 502, cuerpo: { motivo: "red", detalle: "simulacion" } });
    expect(m.red.enviados).toHaveLength(0);
  });
});

describe("lo que pasa al mandar", () => {
  it("un ERROR que no es de secuencia y que ningún RPC tiene: no se pagó nada, se deshace todo y el mismo pedido se puede repetir", async () => {
    const m = await montar();
    m.red.envio = { status: "ERROR", codigo: "txFeeBumpInnerFailed/txMalformed" };
    const reg = await registroDePrueba();
    const pedido = await m.pedidoDe(reg);
    expect(await m.llamar(pedido)).toEqual({ estado: 502, cuerpo: { motivo: "red", detalle: "rechazada" } });
    // Antes de deshacer le preguntó a la red por la interna.
    expect(m.red.consultados).toEqual([m.red.internaDe(m.red.enviados[0] as string)]);
    expect(m.cuantos("cuentas_llave")).toBe(0);
    expect(m.sql.exec("SELECT estado FROM uso").toArray()).toEqual([{ estado: "devuelto" }]);
    expect(m.sql.exec("SELECT creaciones FROM frenos_ip").toArray()).toEqual([{ creaciones: 0 }]);
    // El desafío y la marca de la creación vuelven: solo queda la marca del aviso, que salió antes de mandar.
    expect(m.sql.exec("SELECT proposito FROM desafios").toArray()).toEqual([{ proposito: "crear-avisado" }]);
    expect(m.avisos).toEqual([["ana.perez@gmail.com", "crear"]]);
    expect(m.desplegador.ocupado()).toBe(false);
    m.red.envio = { status: "PENDING" };
    expect(await m.llamar(pedido)).toMatchObject({ estado: 200, cuerpo: { estado: "activa" } });
    // El mismo pedido repetido no avisa otra vez.
    expect(m.avisos).toHaveLength(1);
    for (const [envio, cuerpo] of [
      [{ status: "ERROR", codigo: "txInsufficientBalance" }, { motivo: "bolsa" }],
      [{ status: "ERROR", codigo: "txFeeBumpInnerFailed/txInsufficientFee" }, { motivo: "red", detalle: "ocupada" }],
    ] as const) {
      const otro = await montar();
      otro.red.envio = envio;
      expect((await otro.llamar(await otro.pedidoDe(await registroDePrueba()))).cuerpo).toEqual(cuerpo);
      expect(otro.cuantos("cuentas_llave")).toBe(0);
    }
  });

  it("txBadSeq, un ERROR sin código, un rechazo después de un nodo que pudo recibirlo o una consulta que falla: sin saber", async () => {
    const casos: Array<[string, (m: Awaited<ReturnType<typeof montar>>) => void]> = [
      ["txBadSeq", (m) => (m.red.envio = { status: "ERROR", codigo: "txFeeBumpInnerFailed/txBadSeq" })],
      ["un ERROR sin código (status desconocido o resultado ilegible)", (m) => (m.red.envio = { status: "ERROR" })],
      ["TRY_AGAIN_LATER después de un nodo que pudo recibirlo", (m) => (m.red.envio = { status: "TRY_AGAIN_LATER", incierto: true })],
      ["un nodo anterior pudo recibirlo", (m) => (m.red.envio = { status: "ERROR", codigo: "txMalformed", incierto: true })],
      [
        "la consulta falla",
        (m) => {
          m.red.envio = { status: "ERROR", codigo: "txMalformed" };
          m.red.consultaSinRed = true;
        },
      ],
    ];
    for (const [nombre, preparar] of casos) {
      const m = await montar();
      m.red.desenlace = "nada";
      preparar(m);
      const pedido = await m.pedidoDe(await registroDePrueba());
      expect(await m.llamar(pedido), nombre).toEqual({ estado: 502, cuerpo: { motivo: "red", detalle: "sin-saber" } });
      expect(m.filas()[0], nombre).toMatchObject({ estado: "creando" });
      expect(m.cuantos("desafios", "proposito = 'crear'"), nombre).toBe(1);
      expect(m.sql.exec("SELECT estado FROM uso").toArray(), nombre).toEqual([{ estado: "reservado" }]);
      expect(m.sql.exec("SELECT creaciones FROM frenos_ip").toArray(), nombre).toEqual([{ creaciones: 1 }]);
      // El cerrojo queda retenido mientras la espera pregunta, y el aviso salió (el sobre se mandó).
      expect(m.desplegador.ocupado(), nombre).toBe(true);
      expect(m.avisos, nombre).toEqual([["ana.perez@gmail.com", "crear"]]);
    }
  });

  it("un TRY_AGAIN_LATER del primer nodo, sin otro antes que pudiera recibirlo, es un rechazo limpio: se deshace y suelta el cerrojo", async () => {
    const m = await montar();
    m.red.envio = { status: "TRY_AGAIN_LATER" };
    expect(await m.llamar(await m.pedidoDe(await registroDePrueba()))).toEqual({ estado: 502, cuerpo: { motivo: "red", detalle: "ocupada" } });
    expect(m.cuantos("cuentas_llave")).toBe(0);
    expect(m.cuantos("desafios", "proposito <> 'crear-avisado'")).toBe(0);
    expect(m.desplegador.ocupado()).toBe(false);
    // El aviso salió justo antes de mandar: decía que se estaba preparando.
    expect(m.avisos).toHaveLength(1);
  });

  it("un rechazo limpio deshace solo si todos los RPC dijeron que no la tienen: si alguno no contestó, sin saber", async () => {
    const m = await montar();
    m.red.envio = { status: "ERROR", codigo: "txMalformed" };
    m.red.consultaIncompleta = true;
    expect(await m.llamar(await m.pedidoDe(await registroDePrueba()))).toEqual({ estado: 502, cuerpo: { motivo: "red", detalle: "sin-saber" } });
    expect(m.filas()[0]).toMatchObject({ estado: "creando" });
    expect(m.cuantos("desafios", "proposito = 'crear'")).toBe(1);
  });

  it("un error que no es de la red después de mandar: lanza (500 interno en el Worker), el aviso ya salió y la fila sigue creando", async () => {
    const m = await montar();
    m.red.envio = "lanza";
    await expect(atenderLlaveEnElObjeto({ ruta: "crear", pedido: await m.pedidoDe(await registroDePrueba()), sesion: null, anfitrion: "127.0.0.1", ip: "10.0.0.1" }, m.contexto)).rejects.toThrow("raro");
    expect(m.avisos).toEqual([["ana.perez@gmail.com", "crear"]]);
    expect(m.filas()[0]).toMatchObject({ estado: "creando" });
  });

  it("deshacer no toca una fila que la alarma ya terminó mientras se consultaba: vale su estado", async () => {
    const m = await montar();
    m.red.envio = { status: "ERROR", codigo: "txMalformed" };
    m.red.antesDeConsultar = () => m.sql.exec("UPDATE cuentas_llave SET estado = 'activa', gastada = 1, ledger_nacimiento = 5 WHERE estado = 'creando'");
    const r = await m.llamar(await m.pedidoDe(await registroDePrueba()));
    expect(r).toMatchObject({ estado: 200, cuerpo: { estado: "activa" } });
    expect(m.cuantos("desafios", "proposito = 'crear'")).toBe(1);
    expect(m.sql.exec("SELECT creaciones FROM frenos_ip").toArray()).toEqual([{ creaciones: 1 }]);
    expect(m.sql.exec("SELECT estado FROM uso").toArray()).toEqual([{ estado: "reservado" }]);
  });

  it("el pedido original recibe sesión solo si nada cortó las sesiones ni bloqueó a la persona mientras esperaba", async () => {
    for (const [nombre, cambio] of [
      ["cortó las sesiones", "UPDATE personas SET sesion_desde = sesion_desde + 1000000"],
      ["quedó bloqueada", "UPDATE personas SET bloqueada = 1"],
    ] as const) {
      const m = await montar();
      m.red.antesDeConsultar = () => m.sql.exec(cambio);
      const r = await m.llamar(await m.pedidoDe(await registroDePrueba()));
      expect(r, nombre).toMatchObject({ estado: 200, cuerpo: { estado: "activa" } });
      expect(r.cuerpo, nombre).not.toHaveProperty("sesion");
    }
    const sin = await montar();
    expect((await sin.llamar(await sin.pedidoDe(await registroDePrueba()))).cuerpo).toHaveProperty("sesion");
    // Su desafío vence mientras espera a la red: no pierde la sesión (el vencimiento se mira en la repetición, no acá).
    const vencido = await montar();
    vencido.red.antesDeConsultar = () => vencido.correr(301_000);
    const r = await vencido.llamar(await vencido.pedidoDe(await registroDePrueba()));
    expect(r).toMatchObject({ estado: 200, cuerpo: { estado: "activa" } });
    expect(r.cuerpo).toHaveProperty("sesion");
  });

  it("un rechazo de la interna que la red igual tiene (un nodo anterior la tomó): vale lo que dice la red", async () => {
    const m = await montar();
    m.red.envio = { status: "ERROR", codigo: "txMalformed" };
    m.red.entraAunqueRechace = true;
    const reg = await registroDePrueba();
    expect(await m.llamar(await m.pedidoDe(reg))).toMatchObject({ estado: 200, cuerpo: { estado: "activa", cuenta: m.cuentaDe(reg) } });
    expect(m.filas()[0]).toMatchObject({ estado: "activa", gastada: 1 });
    expect(m.avisos).toHaveLength(1);
  });

  it("un corte al mandar: 502 sin-saber, la fila sigue creando, el mismo pedido contesta 202 y la alarma la termina", async () => {
    const m = await montar();
    m.red.envio = "corte";
    const reg = await registroDePrueba();
    const pedido = await m.pedidoDe(reg);
    expect(await m.llamar(pedido)).toEqual({ estado: 502, cuerpo: { motivo: "red", detalle: "sin-saber" } });
    expect(m.filas()[0]).toMatchObject({ estado: "creando", gastada: 0, ledger_nacimiento: null });
    // El cerrojo queda retenido mientras la espera pregunta: el reloj de la prueba avanza con cada espera.
    await m.desplegador.libre();
    // La espera ya la terminó (entró bien en la red de mentira). El mismo pedido contesta su estado.
    expect(await m.llamar(pedido)).toMatchObject({ estado: 200, cuerpo: { estado: "activa", cuenta: m.cuentaDe(reg) } });
    expect(m.red.enviados).toHaveLength(1);
  });

  it("sin confirmar en el pedido: 202 creando con su sesión, el cerrojo retenido hasta que entra, y después 200", async () => {
    const m = await montar();
    m.red.desenlace = "nada";
    const seguirDeFondo = frenarElFondo(m);
    const reg = await registroDePrueba();
    const pedido = await m.pedidoDe(reg), antes = m.ahora();
    const r = await m.llamar(pedido);
    expect(r).toMatchObject({ estado: 202, cuerpo: { estado: "creando", cuenta: m.cuentaDe(reg), credentialId: reg.pedido.credentialId } });
    // Contra la hora en que salió el pedido y lo que esperó adentro: la espera de fondo sigue y adelanta el reloj de la prueba.
    expect((r.cuerpo as { reintentarEn: number }).reintentarEn).toBeGreaterThan(antes + CONFIRMAR_EN_EL_PEDIDO * CONFIRMAR_CADA_MS);
    expect(m.red.consultados.length).toBeGreaterThanOrEqual(CONFIRMAR_EN_EL_PEDIDO);
    expect(m.desplegador.ocupado()).toBe(true);
    // Entra mientras la espera pregunta: queda activa y el cerrojo se suelta.
    m.red.fijar(m.red.internaDe(m.red.enviados[0] as string), { status: "SUCCESS", ledger: 99, sobre: m.red.enviados[0] as string });
    seguirDeFondo();
    await m.desplegador.libre();
    expect(m.filas()[0]).toMatchObject({ estado: "activa", ledger_nacimiento: 99 });
    expect(await m.llamar(pedido)).toMatchObject({ estado: 200, cuerpo: { estado: "activa" } });
  });

  it("si mientras el pedido espera la alarma la deja rechazada y cobrada, contesta fallo-en-red y nunca creando", async () => {
    const m = await montar();
    m.red.desenlace = "nada";
    m.red.antesDeConsultar = (n) => {
      if (n === CONFIRMAR_EN_EL_PEDIDO) m.sql.exec("UPDATE cuentas_llave SET estado = 'rechazada', gastada = 1 WHERE estado = 'creando'");
    };
    expect(await m.llamar(await m.pedidoDe(await registroDePrueba()))).toEqual({ estado: 502, cuerpo: { motivo: "fallo-en-red" } });
  });

  it("entró y falló: 502 fallo-en-red, la fila rechazada y cobrada (cuenta en los topes), y el mismo par contesta lo mismo", async () => {
    const m = await montar();
    // Ya preparó un aparato hoy: con la que falló, son las dos del día.
    await m.fila(ANA, { estado: "activa", gastada: 1, creada: T - 3_600_000, n: 9 });
    m.red.desenlace = "falla";
    const reg = await registroDePrueba();
    expect(await m.llamar(await m.pedidoDe(reg))).toEqual({ estado: 502, cuerpo: { motivo: "fallo-en-red" } });
    expect(m.filas()[1]).toMatchObject({ estado: "rechazada", gastada: 1 });
    expect(m.sql.exec("SELECT estado, real FROM uso").toArray()).toEqual([{ estado: "fallo", real: m.red.recursos }]);
    expect(await m.llamar(await m.pedidoDe(reg))).toEqual({ estado: 502, cuerpo: { motivo: "fallo-en-red" } });
    m.red.desenlace = "bien";
    expect(await m.llamar(await m.pedidoDe(await registroDePrueba()))).toMatchObject({ estado: 429, cuerpo: { motivo: "tope-persona", que: "dia" } });
  });

  it("una cuenta perdida o alterada del mismo par no se vuelve a crear ni vuelve a activa", async () => {
    const m = await montar();
    const reg = await registroDePrueba();
    expect((await m.llamar(await m.pedidoDe(reg))).estado).toBe(200);
    m.sql.exec("UPDATE cuentas_llave SET estado = 'perdida'");
    expect(await m.llamar(await m.pedidoDe(reg))).toEqual({ estado: 400, cuerpo: { motivo: "no-permitida", razon: "llave" } });
    // Lo que diga la red de su interna no la toca: solo pasa a activa una fila creando.
    const h = String(m.filas()[0]?.hash_interno);
    expect(terminarCon(m.sql, m.cupos, h, { status: "SUCCESS", ledger: 5 }, T, m.cfg.passphrase)).toMatchObject({ estado: "perdida" });
    m.sql.exec("UPDATE cuentas_llave SET estado = 'alterada'");
    expect(await m.llamar(await m.pedidoDe(reg))).toEqual({ estado: 400, cuerpo: { motivo: "no-permitida", razon: "llave" } });
  });

  it("una rechazada sin cobrar del mismo par se puede crear de nuevo", async () => {
    const m = await montar();
    m.red.desenlace = "nada";
    const reg = await registroDePrueba();
    expect((await m.llamar(await m.pedidoDe(reg))).estado).toBe(202);
    // No apareció nunca: la red pasó su vencimiento y la cuenta no existe. La alarma la rechaza sin cobrar.
    m.correr((VENTANA_CREAR_S + MARGEN_RECHAZO_S + 5) * 1000);
    await m.desplegador.libre();
    m.red.cierreS = Math.floor(m.ahora() / 1000);
    expect(await m.terminar()).toBe(false);
    expect(m.filas()[0]).toMatchObject({ estado: "rechazada", gastada: 0 });
    m.red.desenlace = "bien";
    vi.setSystemTime(m.ahora());
    expect(await m.llamar(await m.pedidoDe(reg))).toMatchObject({ estado: 200, cuerpo: { estado: "activa" } });
    expect(m.cuantos("cuentas_llave")).toBe(1);
  });

  it("una creación de antes de un reinicio todavía en el aire ocupa el desplegador; pasado su vencimiento, no", async () => {
    const m = await montar();
    m.red.desenlace = "nada";
    frenarElFondo(m);
    expect((await m.llamar(await m.pedidoDe(await registroDePrueba(), ANA))).estado).toBe(202);
    // Otro objeto (después de un reinicio): un cerrojo nuevo, sin nada en la memoria, que mira la base.
    const nuevo = new Desplegador({ cuenta: DESPLEGADOR.publicKey(), firmante: await firmanteDe(DESPLEGADOR.secret()), ocupadoEnLaBase: () => creacionEnElAire(m.sql, m.ahora()) });
    expect(nuevo.ocupado()).toBe(true);
    m.correr((VENTANA_CREAR_S + 61) * 1000);
    expect(nuevo.ocupado()).toBe(false);
  });
});

describe("la alarma termina las creando", () => {
  it("ningún RPC la tiene: se rechaza sin cobrar solo con la hora de la red pasada y la cuenta sin existir; si existe, queda activa", async () => {
    const m = await montar();
    m.red.desenlace = "nada";
    const reg = await registroDePrueba();
    expect((await m.llamar(await m.pedidoDe(reg))).estado).toBe(202);
    await m.desplegador.libre();
    const vence = venceDelSobre(m.red.enviados[0] as string) as number;
    // El reloj del objeto pasó de largo, pero un RPC rezagado (sin hora de cierre, o con una anterior) no decide nada.
    m.correr(3_600_000);
    expect(await m.terminar()).toBe(true);
    m.red.cierreS = vence + MARGEN_RECHAZO_S;
    expect(await m.terminar()).toBe(true);
    expect(m.filas()[0]).toMatchObject({ estado: "creando" });
    // Sin red, tampoco cambia.
    m.red.cierreS = vence + MARGEN_RECHAZO_S + 1;
    m.red.consultaSinRed = true;
    expect(await m.terminar()).toBe(true);
    expect(m.filas()[0]).toMatchObject({ estado: "creando" });
    m.red.consultaSinRed = false;
    // Con la hora pasada y la cuenta sin existir: rechazada sin cobrar, el gasto y el lugar en el freno devueltos.
    expect(m.sql.exec("SELECT creaciones FROM frenos_ip").toArray()).toEqual([{ creaciones: 1 }]);
    expect(await m.terminar()).toBe(false);
    expect(m.filas()[0]).toMatchObject({ estado: "rechazada", gastada: 0 });
    expect(m.sql.exec("SELECT estado FROM uso").toArray()).toEqual([{ estado: "devuelto" }]);
    expect(m.sql.exec("SELECT creaciones FROM frenos_ip").toArray()).toEqual([{ creaciones: 0 }]);
    expect(m.eventos.some(([e, d]) => e === "llave-crear" && d?.resultado === "vencida-sin-aparecer")).toBe(true);
    // El aviso salió al mandar el sobre (decía que se estaba preparando) y no se repite.
    expect(m.avisos).toEqual([["ana.perez@gmail.com", "crear"]]);
    expect(m.filas()[0]).toMatchObject({ grupo_ip: null });

    // Otra igual, pero la cuenta existe en la red (entró y los RPC ya no la tienen): activa, con el ledger de la instancia, y avisa.
    const otra = await montar();
    otra.red.desenlace = "nada";
    const reg2 = await registroDePrueba();
    expect((await otra.llamar(await otra.pedidoDe(reg2))).estado).toBe(202);
    await otra.desplegador.libre();
    otra.red.existentes.set(claveDeInstanciaDe(otra.cuentaDe(reg2)), 777);
    otra.red.cierreS = (venceDelSobre(otra.red.enviados[0] as string) as number) + MARGEN_RECHAZO_S + 1;
    expect(await otra.terminar()).toBe(false);
    expect(otra.filas()[0]).toMatchObject({ estado: "activa", gastada: 1, ledger_nacimiento: 777 });
    expect(otra.sql.exec("SELECT estado FROM uso").toArray()).toEqual([{ estado: "ok" }]);
    expect(otra.avisos).toEqual([["ana.perez@gmail.com", "crear"]]);
  });

  it("sin la hora de cierre de ningún RPC: se rechaza recién un día después del vencimiento, y solo si la cuenta no existe", async () => {
    const m = await montar();
    m.red.desenlace = "nada";
    expect((await m.llamar(await m.pedidoDe(await registroDePrueba()))).estado).toBe(202);
    await m.desplegador.libre();
    const vence = venceDelSobre(m.red.enviados[0] as string) as number;
    m.correr((vence - Math.floor(m.ahora() / 1000) + 3_600) * 1000);
    expect(await m.terminar()).toBe(true);
    expect(m.filas()[0]).toMatchObject({ estado: "creando" });
    m.correr(24 * 3_600_000);
    expect(await m.terminar()).toBe(false);
    expect(m.filas()[0]).toMatchObject({ estado: "rechazada", gastada: 0 });
    expect(m.eventos.some(([e, d]) => e === "llave-crear" && d?.resultado === "vencida-sin-hora")).toBe(true);
  });

  it("las filas rotan: cada vuelta mira primero las que hace más que no se miraron", async () => {
    const m = await montar();
    m.red.desenlace = "nada";
    expect((await m.llamar(await m.pedidoDe(await registroDePrueba(), ANA), "10.1.0.1")).estado).toBe(202);
    await m.desplegador.libre();
    m.correr(DIA);
    expect((await m.llamar(await m.pedidoDe(await registroDePrueba(), BETO), "10.2.0.1")).estado).toBe(202);
    await m.desplegador.libre();
    const [a, b] = m.red.enviados.map((x) => m.red.internaDe(x));
    // Un RPC rezagado (su hora de cierre es vieja): ninguna se decide, las dos siguen creando.
    m.red.cierreS = 1;
    m.red.antesDeConsultar = () => m.correr(6_000);
    m.red.consultados.length = 0;
    await m.terminar({ presupuestoMs: 5_000 });
    await m.terminar({ presupuestoMs: 5_000 });
    await m.terminar({ presupuestoMs: 5_000 });
    expect(m.red.consultados).toEqual([a, b, a]);
  });

  it("la alarma tiene un presupuesto de tiempo por vuelta: lo que no alcanza queda para la siguiente", async () => {
    const m = await montar();
    m.red.desenlace = "nada";
    expect((await m.llamar(await m.pedidoDe(await registroDePrueba(), ANA), "10.1.0.1")).estado).toBe(202);
    await m.desplegador.libre();
    m.correr(DIA);
    expect((await m.llamar(await m.pedidoDe(await registroDePrueba(), BETO), "10.2.0.1")).estado).toBe(202);
    await m.desplegador.libre();
    for (const h of m.red.enviados.map((x) => m.red.internaDe(x))) m.red.fijar(h, { status: "SUCCESS", ledger: 9 });
    // Cada consulta tarda 6 segundos: con 5 de presupuesto se mira una sola.
    m.red.antesDeConsultar = () => m.correr(6_000);
    m.red.consultados.length = 0;
    expect(await m.terminar({ presupuestoMs: 5_000 })).toBe(true);
    expect(m.red.consultados).toHaveLength(1);
    expect(m.filas().map((f) => f.estado)).toEqual(["activa", "creando"]);
    expect(await m.terminar({ presupuestoMs: 5_000 })).toBe(false);
  });

  it("una creando sin envío de hace más de una hora pasa a rechazada y devuelve su lugar en el freno de su día", async () => {
    const m = await montar();
    await m.fila(ANA, { estado: "creando", gastada: 0, creada: T - 2 * 3_600_000, n: 1 });
    await m.fila(BETO, { estado: "creando", gastada: 0, creada: T - 60_000, n: 2 });
    const dia = new Date(T - 2 * 3_600_000).toISOString().slice(0, 10);
    m.sql.exec("UPDATE cuentas_llave SET grupo_ip = 'g1' WHERE credencial = 'cred1'");
    m.sql.exec("INSERT INTO frenos_ip (grupo, dia, creaciones, entradas) VALUES ('g1', ?, 2, 0)", dia);
    expect(await m.terminar()).toBe(true);
    expect(m.filas().map((f) => f.estado)).toEqual(["rechazada", "creando"]);
    expect(m.sql.exec("SELECT creaciones FROM frenos_ip").toArray()).toEqual([{ creaciones: 1 }]);
  });
});

describe("el aviso por correo", () => {
  it("sale una vez por pedido justo antes de mandar el sobre: tomado, sin saber, si falla o si se deshace; nunca antes de reservar", async () => {
    // Tomado y después entra por la espera: un solo aviso, al mandar.
    const espera = await montar();
    espera.red.desenlace = "nada";
    expect((await espera.llamar(await espera.pedidoDe(await registroDePrueba()))).estado).toBe(202);
    expect(espera.avisos).toEqual([["ana.perez@gmail.com", "crear"]]);
    espera.red.fijar(espera.red.internaDe(espera.red.enviados[0] as string), { status: "SUCCESS", ledger: 4 });
    await espera.desplegador.libre();
    expect(await espera.terminar()).toBe(false);
    expect(espera.avisos).toHaveLength(1);
    // Sin saber (un corte): avisa igual, una vez, y la repetición del pedido no avisa otra vez.
    const corte = await montar();
    corte.red.envio = "corte";
    const pedido = await corte.pedidoDe(await registroDePrueba());
    expect((await corte.llamar(pedido)).estado).toBe(502);
    expect(corte.avisos).toHaveLength(1);
    await corte.desplegador.libre();
    expect((await corte.llamar(pedido)).estado).toBe(200);
    expect(corte.avisos).toHaveLength(1);
    // Entra y falla: el aviso ya decía que se estaba preparando.
    const falla = await montar();
    falla.red.desenlace = "falla";
    expect((await falla.llamar(await falla.pedidoDe(await registroDePrueba()))).estado).toBe(502);
    expect(falla.avisos).toHaveLength(1);
    // Un rechazo limpio que se deshace: el aviso salió antes de mandar, y la repetición del pedido no avisa otra vez.
    const deshecho = await montar();
    deshecho.red.envio = { status: "ERROR", codigo: "txMalformed" };
    const repetido = await deshecho.pedidoDe(await registroDePrueba());
    expect((await deshecho.llamar(repetido)).estado).toBe(502);
    expect(deshecho.avisos).toHaveLength(1);
    expect((await deshecho.llamar(repetido)).estado).toBe(502);
    deshecho.red.envio = { status: "PENDING" };
    expect((await deshecho.llamar(repetido)).estado).toBe(200);
    expect(deshecho.avisos).toHaveLength(1);
    // Nada antes de la lista blanca o de reservar: una red que miente o una bolsa llena no avisan.
    const miente = await montar();
    miente.red.recursos = 3_000_000;
    expect((await miente.llamar(await miente.pedidoDe(await registroDePrueba()))).estado).toBe(503);
    expect(miente.avisos).toEqual([]);
  });

  it("al crear una vez (no en la repetición), y sin aviso configurado no pasa nada", async () => {
    const m = await montar();
    const reg = await registroDePrueba();
    const pedido = await m.pedidoDe(reg);
    await m.llamar(pedido);
    await m.llamar(pedido);
    expect(m.avisos).toEqual([["ana.perez@gmail.com", "crear"]]);
    const sin = await montar();
    delete sin.contexto.aviso;
    expect((await sin.llamar(await sin.pedidoDe(await registroDePrueba()))).estado).toBe(200);
  });

  it("al marcar perdida, la primera vez y no en el mismo pedido repetido", async () => {
    const m = await montar();
    const reg = await registroDePrueba();
    expect((await m.llamar(await m.pedidoDe(reg))).estado).toBe(200);
    const perdida = { token: await token({ ...ANA, nonce: await desafio("perdida") }), cuenta: m.cuentaDe(reg) };
    const llamar = () => atenderLlaveEnElObjeto({ ruta: "perdida", pedido: perdida, sesion: null, anfitrion: "127.0.0.1", ip: "10.0.0.1" }, m.contexto);
    expect(await llamar()).toMatchObject({ estado: 200, cuerpo: { estado: "perdida" } });
    expect(await llamar()).toMatchObject({ estado: 200, cuerpo: { estado: "perdida" } });
    expect(m.avisos).toEqual([
      ["ana.perez@gmail.com", "crear"],
      ["ana.perez@gmail.com", "perdida"],
    ]);
  });
});

describe("sin lo que crear necesita del objeto", () => {
  it("500 interno, anotado, sin gastar nada", async () => {
    const m = await montar();
    delete m.contexto.crear;
    expect(await m.llamar(await m.pedidoDe(await registroDePrueba()))).toEqual({ estado: 500, cuerpo: { motivo: "interno" } });
    expect(m.eventos.some(([e]) => e === "error-config")).toBe(true);
    expect(m.cuantos("desafios")).toBe(0);
  });
});

describe("crear con la sesión recién hecha, en lugar del token de Google", () => {
  /** La persona de Ana anotada y una sesión suya emitida `haceMs` antes de ahora. */
  const sesionDeAna = async (m: Awaited<ReturnType<typeof montar>>, haceMs: number) => {
    const persona = await m.personaDeGoogle(ANA);
    m.sql.exec("INSERT OR IGNORE INTO personas (persona, huella_correo, creada, ultimo, sesion_desde, bloqueada) VALUES (?, NULL, ?, ?, 0, 0)", persona, T - DIA, T - DIA);
    return (await emitirSesion(persona, m.ahora() - haceMs, CLAVES.SESION_SECRETO)).sesion;
  };
  const conSesion = async (m: Awaited<ReturnType<typeof montar>>, sesion: string | null, reg: RegistroDePrueba) => {
    const pedido = { ...reg.pedido, etiqueta: "celular" } as PedidoCrear;
    const r = await atenderLlaveEnElObjeto({ ruta: "crear", pedido, sesion, anfitrion: "127.0.0.1", ip: "10.0.0.1" }, m.contexto);
    expect(problemaDeRespuesta("crear", r.estado, r.cuerpo), `${r.estado} ${JSON.stringify(r.cuerpo)}`).toBeNull();
    return r;
  };

  it("una sesión de hace 179 s sirve; una de hace 181 s no, y pide entrar otra vez", async () => {
    const m = await montar();
    const r = await conSesion(m, await sesionDeAna(m, 179_000), await registroDePrueba());
    expect(r.estado).toBe(200);
    const vieja = await montar();
    expect(await conSesion(vieja, await sesionDeAna(vieja, 181_000), await registroDePrueba())).toEqual({ estado: 401, cuerpo: { motivo: "sesion", razon: "vieja" } });
    expect(vieja.red.simulaciones).toBe(0);
  });

  it("la sesión que devuelve crear lleva la emisión de la que la autorizó: no estira la ventana", async () => {
    const m = await montar();
    const s = await sesionDeAna(m, 100_000);
    const emitida = (await leerSesion(s, CLAVES.SESION_SECRETO)) as { ok: true; carga: { i: number } };
    const r = await conSesion(m, s, await registroDePrueba());
    const nueva = (await leerSesion(String(r.cuerpo.sesion), CLAVES.SESION_SECRETO)) as { ok: true; carga: { i: number } };
    expect(nueva.carga.i).toBe(emitida.carga.i);
    // Con un token, la de la emisión del token (su iat), no la hora de crear.
    const t = await montar();
    t.correr(30_000);
    const iat = (Math.floor(t.ahora() / 1000) - 5) * 1000;
    const conToken = await t.llamar(await t.pedidoDe(await registroDePrueba()));
    const deToken = (await leerSesion(String(conToken.cuerpo.sesion), CLAVES.SESION_SECRETO)) as { ok: true; carga: { i: number } };
    expect(deToken.carga.i).toBe(iat);
  });

  it("una sesión sirve para una sola creación, como un token", async () => {
    const m = await montar();
    const s = await sesionDeAna(m, 10_000);
    expect((await conSesion(m, s, await registroDePrueba())).estado).toBe(200);
    expect(await conSesion(m, s, await registroDePrueba())).toEqual({ estado: 401, cuerpo: { motivo: "sesion", razon: "vieja" } });
  });

  it("cerrar todas las sesiones la corta, y sin token ni sesión no hay creación", async () => {
    const m = await montar();
    const s = await sesionDeAna(m, 10_000);
    m.sql.exec("UPDATE personas SET sesion_desde = ?", m.ahora());
    expect(await conSesion(m, s, await registroDePrueba())).toEqual({ estado: 401, cuerpo: { motivo: "sesion", razon: "cortada" } });
    expect(await conSesion(m, null, await registroDePrueba())).toEqual({ estado: 401, cuerpo: { motivo: "sesion", razon: "forma" } });
    expect(m.red.simulaciones).toBe(0);
  });

  it("dos creaciones por día: la segunda pasa y la tercera no", async () => {
    const m = await montar();
    await m.fila(ANA, { estado: "activa", gastada: 1, creada: T - 3_600_000, n: 1 });
    expect((await m.llamar(await m.pedidoDe(await registroDePrueba()))).estado).toBe(200);
    expect(await m.llamar(await m.pedidoDe(await registroDePrueba()))).toEqual({ estado: 429, cuerpo: { motivo: "tope-persona", que: "dia", liberaEn: T - 3_600_000 + DIA } });
  });
});

// ---------- ayudas de esta prueba ----------

/** La función de creación de una autorización de crear (para rearmarla con cambios). */
function xdrDeCreacion(a: xdr.SorobanAuthorizationEntry): xdr.HostFunction {
  const f = a.rootInvocation.function;
  if (f.type !== "sorobanAuthorizedFunctionTypeCreateContractV2HostFn") throw new Error("forma");
  return xdr.HostFunction.hostFunctionTypeCreateContractV2(f.createContractV2HostFn);
}

/** Los mismos datos de recursos con otra huella. */
function rehacer(d: xdr.SorobanTransactionData, lectura: xdr.LedgerKey[], escritura: xdr.LedgerKey[]): xdr.SorobanTransactionData {
  return new xdr.SorobanTransactionData({
    ext: d.ext,
    resources: new xdr.SorobanResources({ footprint: new xdr.LedgerFootprint({ readOnly: lectura, readWrite: escritura }), instructions: d.resources.instructions, diskReadBytes: d.resources.diskReadBytes, writeBytes: d.resources.writeBytes }),
    resourceFee: d.resourceFee,
  });
}
