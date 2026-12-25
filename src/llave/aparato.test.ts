import { createHash, webcrypto } from "node:crypto";
import { StrKey } from "@stellar/stellar-sdk/base";
import { describe, expect, it, vi } from "vitest";
import {
  ESPERA_ANTES_DE_REPETIR_MS,
  ID_DE_ESTA_PAGINA,
  LATIDO_DE_LA_MARCA_MS,
  PREFIJO_DEL_SUJETO,
  SIN_LATIDO_DE_UNA_RECARGA_MS,
  TOPE_DEL_LATIDO_MS,
  VIDA_DE_LA_MARCA_MS,
  creacionDeLaGuardada,
  creacionPendiente,
  credencialesQueExcluir,
  prepararAparato,
  seguirCreacion,
  sujetoDelToken,
  usarLlaveExistente,
  volverAComprobar,
  type ContextoDelAparato,
  type ResultadoDePreparar,
} from "./aparato";
import { DESPLEGADOR_DE_PRUEBA, HORIZON_DE_MENTIRA, RPC_DE_MENTIRA, autenticadorDePrograma, cuentaNacida, redDeMentira, type CuentaNacida, type RedDeMentira } from "./ayuda-de-pruebas";
import { MARGEN_DEL_TOPE_DEL_REGISTRO_MS, type Credenciales } from "./ceremonia";
import { aBase64url, deBase64url, type LlaveDeEstado } from "./contrato-portero";
import { VIDA_DE_LA_CREACION_MS, anotarHuerfana, claveDe, anotarUnida, creacionGuardada, cuentasDelAparato, huerfanaAnotada, huerfanasAnotadas, olvidarHuerfana, sujetoDeLaCuenta, type AlmacenLocal } from "./estado";
import { crearClientePortero } from "./portero-llave";
import { REDES_DE_LLAVE } from "./redes";
import type { RpDeLaLlave } from "./rp";
import { crearLlamadorRpc } from "./rpc-llave";

/**
 * Preparar el aparato de punta a punta contra un portero y una red de mentira, con firmas de verdad: la passkey se registra
 * primero, la cuenta se siembra solo con todo comprobado, y una creación en curso o incierta se sigue con el MISMO par, sin
 * registrar otra passkey ni crear otra cuenta.
 */

const fila = REDES_DE_LLAVE.testnet;
const RP: RpDeLaLlave = { rpId: "localhost", origenes: ["http://localhost:4173"], red: "testnet" };
const BASE = "http://127.0.0.1:8793";
const T0 = 1_800_000_000_000;
const SESION = `tk1.${aBase64url(new TextEncoder().encode('{"v":1}'))}.${"m".repeat(43)}`;
/** La cuenta que el portero dice mientras crea (todavía no nació). */
const C_CREANDO = StrKey.encodeContract(new Uint8Array(32).fill(1));
/** Un token de Google con la carga que se le diga (la firma no se mira en el sitio: la verifica el portero). */
const tokenDe = (carga: Record<string, unknown>): string => `eyJhbGciOiJSUzI1NiJ9.${aBase64url(new TextEncoder().encode(JSON.stringify(carga)))}.c2lu`;
/** El sujeto de Google de Ana y el de Bruno, otra cuenta que usa el mismo navegador. */
const SUB_ANA = "108843210987654321098";
const SUB_BRUNO = "117712345678901234567";
const TOKEN = tokenDe({ sub: SUB_ANA, nonce: "x" });
const TOKEN_BRUNO = tokenDe({ sub: SUB_BRUNO, nonce: "b" });
/** El id de otra página (otra pestaña, o esta misma antes de recargarse): nunca el de este módulo. */
const OTRA_PAGINA = ID_DE_ESTA_PAGINA === "ffffffffffffffff" ? "eeeeeeeeeeeeeeee" : "ffffffffffffffff";

function almacen(): AlmacenLocal & { datos: Map<string, string> } {
  const datos = new Map<string, string>();
  return { datos, getItem: (k) => datos.get(k) ?? null, setItem: (k, v) => void datos.set(k, v), removeItem: (k) => void datos.delete(k) };
}

type Paso =
  | "ok"
  | "creando"
  | "interno"
  | "corte"
  | "corte-despues"
  | "tope"
  | "de-otra-persona"
  | "token"
  | "token:audiencia"
  | "token:emisor"
  | "token:firma"
  | "token:mal-formado"
  | "token:nonce"
  | "token:correo-sin-verificar"
  | "miente"
  | "otra-credencial"
  | "otra-llave"
  | "forma"
  | "falta-codigo"
  | "cuerpo";

/**
 * Un portero de mentira para crear: con `ok` arma la creación de verdad para el par que llega (la de `cuentaNacida`) y la
 * suma a la red; con `creando` contesta 202 y la cuenta aparece en el estado a la tercera pregunta; con `corte-despues` la
 * crea pero la respuesta no llega; con `token` contesta que el token es viejo; con `miente` contesta una creación de OTRA
 * llave. Anota cada pedido.
 */
function porteroDeCreacion(red: RedDeMentira, pasos: Paso[], o: { estadoSinLaLlave?: boolean; sinNacer?: boolean; sinSesion?: boolean } = {}) {
  const pedidos: Array<{ ruta: string; cuerpo: string }> = [];
  const llaves = new Map<string, LlaveDeEstado>();
  const preguntas = new Map<string, number>();
  const json = (cuerpo: unknown, estado = 200) => new Response(JSON.stringify(cuerpo), { status: estado });
  /** La sesión nueva de crear: con `sinSesion`, ninguna (alguien cortó las sesiones de la persona). */
  const conSesion = o.sinSesion ? {} : { sesion: SESION, vence: T0 + 43_200_000 };
  const nacer = (credentialId: string, publicKey: string, miente = false): CuentaNacida => {
    const llave = deBase64url(publicKey) as Uint8Array;
    const credencial = deBase64url(credentialId) as Uint8Array;
    const otra = autenticadorDePrograma({ semilla: "otra-persona", rpId: RP.rpId, origen: RP.origenes[0] as string });
    const nacida = miente ? cuentaNacida(fila, otra.llave, otra.credencial) : cuentaNacida(fila, llave, credencial);
    red.cuentas.set(nacida.cuenta, nacida);
    return nacida;
  };
  const f = (async (entrada: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(entrada));
    const ruta = url.pathname.slice("/v1/llave/".length);
    const cuerpo = typeof init?.body === "string" ? init.body : "";
    pedidos.push({ ruta, cuerpo });
    if (ruta === "estado") {
      const lista = o.estadoSinLaLlave ? [] : [...llaves.values()].map((l) => {
        const n = (preguntas.get(l.credentialId) ?? 0) + 1;
        preguntas.set(l.credentialId, n);
        if (l.estado === "creando" && n >= 3 && !o.sinNacer) {
          const nacida = nacer(l.credentialId, l.publicKey);
          const activa: LlaveDeEstado = { ...l, cuenta: nacida.cuenta, estado: "activa", nacimiento: { hash: nacida.hash, hashInterno: nacida.hashInterno, ledger: nacida.ledger, sobre: nacida.sobre } };
          llaves.set(l.credentialId, activa);
          return activa;
        }
        return l;
      });
      return json({ llaves: lista, sorteos: { quedan: 3, venceProximo: null }, cupoMes: { sellos: 0, max: 20, liberaEn: T0 }, regalo: { estado: "dado" }, topes: { activas: lista.length, maxActivas: 4, puedeCrear: true, proximaEn: null } });
    }
    if (ruta !== "crear") return json({ motivo: "no-existe" }, 404);
    const p = JSON.parse(cuerpo) as { credentialId: string; publicKey: string; etiqueta: "celular" | "compu" };
    const paso = pasos.shift() ?? "ok";
    if (paso === "corte") throw new TypeError("fetch failed");
    if (paso === "interno") return json({ motivo: "interno" }, 500);
    if (paso === "tope") return json({ motivo: "tope-persona", que: "dia", liberaEn: T0 + 3600_000 }, 429);
    if (paso === "de-otra-persona" || paso === "falta-codigo") return json({ motivo: paso }, 409);
    if (paso === "token") return json({ motivo: "token", razon: "viejo" }, 401);
    if (paso.startsWith("token:")) return json({ motivo: "token", razon: paso.slice("token:".length) }, 401);
    if (paso === "forma" || paso === "cuerpo") return json({ motivo: paso }, 400);
    if (paso === "otra-credencial" || paso === "otra-llave") {
      const otra = autenticadorDePrograma({ semilla: "otra-persona", rpId: RP.rpId, origen: RP.origenes[0] as string });
      const nacida = nacer(p.credentialId, p.publicKey);
      const credentialId = paso === "otra-credencial" ? aBase64url(otra.credencial) : p.credentialId;
      const publicKey = paso === "otra-llave" ? aBase64url(otra.llave) : p.publicKey;
      return json({ estado: "activa", credentialId, cuenta: nacida.cuenta, publicKey, nacimiento: { hash: nacida.hash, hashInterno: nacida.hashInterno, ledger: nacida.ledger, sobre: nacida.sobre }, ...conSesion });
    }
    if (paso === "creando") {
      llaves.set(p.credentialId, { credentialId: p.credentialId, cuenta: C_CREANDO, publicKey: p.publicKey, rpId: RP.rpId, estado: "creando", etiqueta: p.etiqueta, creada: T0, nacimiento: null });
      return json({ estado: "creando", credentialId: p.credentialId, cuenta: C_CREANDO, reintentarEn: T0 + 3000, ...conSesion }, 202);
    }
    const nacida = nacer(p.credentialId, p.publicKey, paso === "miente");
    llaves.set(p.credentialId, { credentialId: p.credentialId, cuenta: nacida.cuenta, publicKey: p.publicKey, rpId: RP.rpId, estado: "activa", etiqueta: p.etiqueta, creada: T0, nacimiento: { hash: nacida.hash, hashInterno: nacida.hashInterno, ledger: nacida.ledger, sobre: nacida.sobre } });
    if (paso === "corte-despues") throw new TypeError("fetch failed");
    return json({ estado: "activa", credentialId: p.credentialId, cuenta: nacida.cuenta, publicKey: p.publicKey, nacimiento: { hash: nacida.hash, hashInterno: nacida.hashInterno, ledger: nacida.ledger, sobre: nacida.sobre }, ...conSesion });
  }) as typeof fetch;
  return { f, pedidos, llaves };
}

function contexto(red: RedDeMentira, portero: ReturnType<typeof porteroDeCreacion>, a: AlmacenLocal, autenticador: ReturnType<typeof autenticadorDePrograma>): ContextoDelAparato {
  const reloj = { t: T0 };
  return {
    fila,
    rp: RP,
    desplegador: DESPLEGADOR_DE_PRUEBA.publicKey(),
    cliente: crearClientePortero({ base: BASE, fetch: portero.f }),
    rpc: crearLlamadorRpc([RPC_DE_MENTIRA], { fetch: red.fetch }),
    fuentes: { rpc: [RPC_DE_MENTIRA], horizon: HORIZON_DE_MENTIRA, fetch: red.fetch },
    almacen: a,
    credenciales: autenticador,
    azar: webcrypto as unknown as Crypto,
    subtle: webcrypto.subtle as SubtleCrypto,
    ahora: () => reloj.t,
    dormir: async (ms) => void (reloj.t += ms),
    // Sin latido de verdad ni almacén de la pestaña: las pruebas que los miran ponen los suyos.
    latido: () => () => undefined,
    pestana: null,
  };
}

const PEDIDO = { token: TOKEN, nombreVisible: "Sorteos de Ana", etiqueta: "celular" as const, excluir: [] };
/** El id del aviso de passkey sin cuenta que trae un resultado: lo que la pantalla devuelve cuando ya lo mostró. */
function idDelAviso(r: ResultadoDePreparar): string {
  if (!("huerfana" in r) || !r.huerfana) throw new Error(`sin aviso: ${r.tipo}`);
  return r.huerfana.id;
}
/** El resumen de la cuenta de Google de Ana: el que llevan su creación y sus passkeys sin cuenta. */
const SUJETO_ANA = sujetoDelToken(TOKEN) as string;

describe("preparar el aparato", () => {
  it("bien: registra primero, el portero crea, se comprueba todo y la cuenta queda sembrada en su red", async () => {
    const autenticador = autenticadorDePrograma({ semilla: "ana", rpId: RP.rpId, origen: RP.origenes[0] as string });
    const red = redDeMentira();
    const portero = porteroDeCreacion(red, ["ok"]);
    const a = almacen();
    const r = await prepararAparato(contexto(red, portero, a, autenticador), PEDIDO);
    expect(r.tipo).toBe("lista");
    if (r.tipo !== "lista") return;
    expect(r.cuenta.nacimiento.confianza).toBe("plena");
    expect(r.sesion?.sesion).toBe(SESION);
    expect(cuentasDelAparato("testnet", a)).toEqual([r.cuenta]);
    expect(cuentasDelAparato("mainnet", a)).toEqual([]);
    // La dirección es la de la llave con el desplegador propio.
    expect(r.cuenta.publicKey).toBe(aBase64url(autenticador.llave));
    // Una sola passkey registrada y un solo pedido de crear.
    expect(autenticador.pedidos.map((p) => p.que)).toEqual(["create"]);
    expect(portero.pedidos.map((p) => p.ruta)).toEqual(["crear"]);
    // La confirmación salió al RPC, nunca al portero.
    expect(red.pedidos.some((p) => p.endsWith("#getTransaction"))).toBe(true);
  });

  it("el registro es lo primero que espera algo: sin ningún pedido de red antes", () => {
    const autenticador = autenticadorDePrograma({ semilla: "ana", rpId: RP.rpId, origen: RP.origenes[0] as string });
    const red = redDeMentira();
    const portero = porteroDeCreacion(red, ["ok"]);
    void prepararAparato(contexto(red, portero, almacen(), autenticador), PEDIDO);
    expect(autenticador.pedidos.map((p) => p.que)).toEqual(["create"]);
    expect(portero.pedidos).toEqual([]);
    expect(red.pedidos).toEqual([]);
  });

  it("si el portero contesta la creación de otra llave, no se siembra nada", async () => {
    const autenticador = autenticadorDePrograma({ semilla: "ana", rpId: RP.rpId, origen: RP.origenes[0] as string });
    const red = redDeMentira();
    const a = almacen();
    const r = await prepararAparato(contexto(red, porteroDeCreacion(red, ["miente"]), a, autenticador), PEDIDO);
    expect(r).toMatchObject({ tipo: "no-se-comprobo" });
    expect(a.datos.get(claveDe("testnet", "cuentas"))).toBeUndefined();
  });

  it("lo que reintentar no arregla olvida la creación a medias, anota la passkey sin cuenta y avisa antes de registrar otra", async () => {
    const casos: Array<[string, Paso[], Parameters<typeof redDeMentira>[1], Record<string, unknown>, RegExp]> = [
      ["el sobre de otra llave", ["miente"], {}, { tipo: "no-se-comprobo", motivo: expect.stringMatching(/^creacion-/) }, /^creacion-/],
      ["la respuesta de otra credencial", ["otra-credencial"], {}, { tipo: "no-se-comprobo", motivo: "otra-credencial" }, /^otra-credencial$/],
      ["la respuesta de otra llave", ["otra-llave"], {}, { tipo: "no-se-comprobo", motivo: "otra-llave" }, /^otra-llave$/],
      ["una creación que entró y falló", ["ok"], { fallidas: true }, { tipo: "no-se-comprobo", motivo: "nacimiento-fallido" }, /^nacimiento-fallido$/],
      ["un pedido mal formado", ["forma"], {}, { tipo: "rechazada", motivo: "forma" }, /^forma$/],
      ["un cuerpo que el portero no lee", ["cuerpo"], {}, { tipo: "rechazada", motivo: "cuerpo" }, /^cuerpo$/],
    ];
    for (const [nombre, pasos, opcionesDeRed, esperado, codigo] of casos) {
      const autenticador = autenticadorDePrograma({ semilla: `ana-${nombre}`, rpId: RP.rpId, origen: RP.origenes[0] as string });
      const red = redDeMentira([], opcionesDeRed);
      const portero = porteroDeCreacion(red, [...pasos, "ok"]);
      const a = almacen();
      const c = contexto(red, portero, a, autenticador);
      const r = await prepararAparato(c, PEDIDO);
      expect(r, nombre).toMatchObject(esperado);
      expect(r, nombre).not.toHaveProperty("pendiente");
      expect(creacionGuardada("testnet", a, T0), nombre).toBeNull();
      // La passkey de ese par sigue en el aparato sin cuenta: queda anotada con el motivo.
      expect(huerfanaAnotada("testnet", a, T0, SUJETO_ANA)?.codigo, nombre).toMatch(codigo);
      // El siguiente Preparar pide borrarla antes de registrar otra; con el aviso dado, registra de nuevo.
      const aviso = await prepararAparato(c, PEDIDO);
      expect(aviso, nombre).toMatchObject({ tipo: "no-se-registro", huerfana: { nombreVisible: "Sorteos de Ana", motivo: expect.stringMatching(codigo) } });
      expect(autenticador.pedidos.map((p) => p.que), nombre).toEqual(["create"]);
      await prepararAparato(c, { ...PEDIDO, idHuerfanaAvisada: idDelAviso(aviso) });
      expect(autenticador.pedidos.map((p) => p.que), nombre).toEqual(["create", "create"]);
    }
  });

  it("una alteración probada por el control en vivo también olvida la creación a medias y la anota", async () => {
    const autenticador = autenticadorDePrograma({ semilla: "ana-alterada", rpId: RP.rpId, origen: RP.origenes[0] as string });
    const red = redDeMentira();
    const original = red.cuentas.set.bind(red.cuentas);
    red.cuentas.set = (k, v) => original(k, { ...v, cantidad: "AAAAAwAAAAI=" });
    const a = almacen();
    expect(await prepararAparato(contexto(red, porteroDeCreacion(red, ["ok"]), a, autenticador), PEDIDO)).toEqual({ tipo: "alterada", motivo: "otra-regla" });
    expect(creacionGuardada("testnet", a, T0)).toBeNull();
    expect(huerfanaAnotada("testnet", a, T0, SUJETO_ANA)?.codigo).toBe("alterada");
  });

  it("la cuenta sembrada no deja nada anotado, ni un fallo al usar la passkey que ya tiene cuenta", async () => {
    const autenticador = autenticadorDePrograma({ semilla: "ana-sin-huerfana", rpId: RP.rpId, origen: RP.origenes[0] as string });
    const red = redDeMentira();
    const a = almacen();
    expect((await prepararAparato(contexto(red, porteroDeCreacion(red, ["ok"]), a, autenticador), PEDIDO)).tipo).toBe("lista");
    expect(a.datos.get(claveDe("testnet", "huerfana"))).toBeUndefined();
    // P2b con una cuenta alterada: termina en alterada, pero no había creación a medias de ese par, así que nada queda
    // anotado (la passkey tiene su cuenta).
    const otro = autenticadorDePrograma({ semilla: "beto-sin-huerfana", rpId: RP.rpId, origen: RP.origenes[0] as string });
    const nacida = { ...cuentaNacida(fila, otro.llave, otro.credencial), cantidad: "AAAAAwAAAAI=" };
    const llave: LlaveDeEstado = { credentialId: aBase64url(otro.credencial), cuenta: nacida.cuenta, publicKey: aBase64url(otro.llave), rpId: RP.rpId, estado: "activa", etiqueta: "compu", creada: T0, nacimiento: { hash: nacida.hash, hashInterno: nacida.hashInterno, ledger: nacida.ledger, sobre: nacida.sobre } };
    const b = almacen();
    expect(await usarLlaveExistente(contexto(redDeMentira([nacida]), porteroDeCreacion(red, []), b, otro), [llave])).toEqual({ tipo: "alterada", motivo: "otra-regla" });
    expect(b.datos.get(claveDe("testnet", "huerfana"))).toBeUndefined();
  });

  it("una creación a medias de más de 7 días se descarta, se anota sin cuenta, y Preparar avisa antes de registrar de cero", async () => {
    const autenticador = autenticadorDePrograma({ semilla: "ana-vieja", rpId: RP.rpId, origen: RP.origenes[0] as string });
    const red = redDeMentira();
    const portero = porteroDeCreacion(red, ["corte", "ok"]);
    const a = almacen();
    await prepararAparato(contexto(red, portero, a, autenticador), PEDIDO);
    const guardada = creacionGuardada("testnet", a, T0);
    expect(guardada).not.toBeNull();
    // Siete días después todavía vale; un minuto más, ya no.
    const conReloj = (t: number) => ({ ...contexto(red, portero, a, autenticador), ahora: () => t });
    expect(creacionPendiente(conReloj(T0 + VIDA_DE_LA_CREACION_MS))).not.toBeNull();
    const tarde = T0 + VIDA_DE_LA_CREACION_MS + 60_000;
    const aviso = await prepararAparato(conReloj(tarde), PEDIDO);
    expect(aviso).toMatchObject({ tipo: "no-se-registro", huerfana: { motivo: "vencida", creada: T0, fin: aBase64url(autenticador.credencial).slice(-4) } });
    expect(autenticador.pedidos.map((p) => p.que)).toEqual(["create"]);
    const r = await prepararAparato(conReloj(tarde), { ...PEDIDO, idHuerfanaAvisada: idDelAviso(aviso) });
    expect(r.tipo).toBe("lista");
    expect(autenticador.pedidos.map((p) => p.que)).toEqual(["create", "create"]);
  });

  it("si el portero la está creando (202), se pregunta el estado hasta que nace, sin otra passkey ni otro pedido de crear", async () => {
    const autenticador = autenticadorDePrograma({ semilla: "ana", rpId: RP.rpId, origen: RP.origenes[0] as string });
    const red = redDeMentira();
    const portero = porteroDeCreacion(red, ["creando"]);
    const r = await prepararAparato(contexto(red, portero, almacen(), autenticador), PEDIDO);
    expect(r.tipo).toBe("lista");
    expect(autenticador.pedidos.map((p) => p.que)).toEqual(["create"]);
    expect(portero.pedidos.map((p) => p.ruta)).toEqual(["crear", "estado", "estado", "estado"]);
  });

  it("un 500 o un corte al crear queda incierto; Probar de nuevo pregunta primero, espera una vez y manda el MISMO par", async () => {
    for (const primero of ["interno", "corte"] as const) {
      const autenticador = autenticadorDePrograma({ semilla: `ana-${primero}`, rpId: RP.rpId, origen: RP.origenes[0] as string });
      const red = redDeMentira();
      const portero = porteroDeCreacion(red, [primero, "ok"], { estadoSinLaLlave: true });
      const c = contexto(red, portero, almacen(), autenticador);
      const r = await prepararAparato(c, { ...PEDIDO, sesion: SESION });
      expect(r.tipo, primero).toBe("incierta");
      if (r.tipo !== "incierta") continue;
      const antes = c.ahora?.() ?? 0;
      const d = await seguirCreacion(c, r.creacion, SESION);
      expect(d.tipo, primero).toBe("lista");
      // Primero el estado (con la sesión), una espera, otra vez el estado, y recién ahí el mismo pedido de crear.
      expect(portero.pedidos.map((p) => p.ruta), primero).toEqual(["crear", "estado", "estado", "crear"]);
      expect((c.ahora?.() ?? 0) - antes, primero).toBe(ESPERA_ANTES_DE_REPETIR_MS);
      const crear = portero.pedidos.filter((p) => p.ruta === "crear");
      expect(crear[1]?.cuerpo, primero).toBe(crear[0]?.cuerpo);
      expect(autenticador.pedidos.map((p) => p.que), primero).toEqual(["create"]);
    }
  });

  it("45 s sin ninguna respuesta del portero no se informan como creación en curso: queda incierta, con el mismo par y la sesión", async () => {
    const autenticador = autenticadorDePrograma({ semilla: "ana-mudo", rpId: RP.rpId, origen: RP.origenes[0] as string });
    const red = redDeMentira();
    const portero = porteroDeCreacion(red, ["corte", ...Array<Paso>(20).fill("corte")], { estadoSinLaLlave: true });
    let estados = 0;
    let estadoMudo = true;
    const conEstadoMudo = (async (u: RequestInfo | URL, i?: RequestInit) => {
      if (new URL(String(u)).pathname.endsWith("/estado")) {
        estados += 1;
        if (estadoMudo) throw new TypeError("fetch failed");
      }
      return portero.f(u, i);
    }) as typeof fetch;
    const c = { ...contexto(red, portero, almacen(), autenticador), cliente: crearClientePortero({ base: BASE, fetch: conEstadoMudo }) };
    const r = await prepararAparato(c, { ...PEDIDO, sesion: SESION });
    expect(r.tipo).toBe("incierta");
    if (r.tipo !== "incierta") return;
    // El estado no contesta nunca: al vencer los 45 s no se sabe nada, y no se manda crear otra vez.
    const d = await seguirCreacion(c, r.creacion, SESION);
    expect(d).toEqual({ tipo: "incierta", creacion: r.creacion, sesion: { sesion: SESION, vence: null } });
    expect(estados).toBeGreaterThan(1);
    expect(portero.pedidos.filter((p) => p.ruta === "crear")).toHaveLength(1);
    // El estado contesta que no la tiene y cada pedido de crear se corta: tampoco hay nada que confirme la creación.
    estadoMudo = false;
    const e = await seguirCreacion(c, r.creacion, SESION);
    expect(e).toMatchObject({ tipo: "incierta", sesion: { sesion: SESION } });
    expect(e).not.toHaveProperty("salida");
    expect(portero.pedidos.filter((p) => p.ruta === "crear").length).toBeGreaterThan(1);
    expect(autenticador.pedidos.map((p) => p.que)).toEqual(["create"]);
  });

  it("si el portero confirmó que la está creando (202) y después no contesta, sigue en curso", async () => {
    const autenticador = autenticadorDePrograma({ semilla: "ana-confirmada", rpId: RP.rpId, origen: RP.origenes[0] as string });
    const red = redDeMentira();
    const portero = porteroDeCreacion(red, ["creando"]);
    const conEstadoMudo = (async (u: RequestInfo | URL, i?: RequestInit) => (new URL(String(u)).pathname.endsWith("/estado") ? Promise.reject(new TypeError("fetch failed")) : portero.f(u, i))) as typeof fetch;
    const c = { ...contexto(red, portero, almacen(), autenticador), cliente: crearClientePortero({ base: BASE, fetch: conEstadoMudo }) };
    const r = await prepararAparato(c, PEDIDO);
    expect(r).toMatchObject({ tipo: "creando", sesion: { sesion: SESION } });
    expect(portero.pedidos.map((p) => p.ruta)).toEqual(["crear"]);
    // Probar de nuevo sin ninguna respuesta: ya no hay nada que lo confirme en esta vuelta.
    if (r.tipo !== "creando") return;
    expect(await seguirCreacion(c, r.creacion, r.sesion)).toMatchObject({ tipo: "incierta", creacion: r.creacion, sesion: r.sesion });
  });

  it("crear contesta 200 sin sesión: la cuenta se comprueba y se siembra igual, lista sin sesión (o con la que traía el pedido)", async () => {
    const autenticador = autenticadorDePrograma({ semilla: "ana-200-sin-sesion", rpId: RP.rpId, origen: RP.origenes[0] as string });
    const red = redDeMentira();
    const portero = porteroDeCreacion(red, ["ok"], { sinSesion: true });
    const a = almacen();
    const r = await prepararAparato(contexto(red, portero, a, autenticador), PEDIDO);
    expect(r.tipo).toBe("lista");
    expect(r).not.toHaveProperty("sesion");
    expect(cuentasDelAparato("testnet", a)).toHaveLength(1);
    expect(creacionGuardada("testnet", a, T0)).toBeNull();
    expect(portero.pedidos.map((p) => p.ruta)).toEqual(["crear"]);
    // Con la sesión que ya traía el pedido, esa sigue.
    const otro = autenticadorDePrograma({ semilla: "ana-200-sin-sesion-con-previa", rpId: RP.rpId, origen: RP.origenes[0] as string });
    const b = almacen();
    expect(await prepararAparato(contexto(red, porteroDeCreacion(red, ["ok"], { sinSesion: true }), b, otro), { ...PEDIDO, sesion: SESION })).toMatchObject({ tipo: "lista", sesion: { sesion: SESION, vence: null } });
  });

  it("crear contesta 202 sin sesión: sigue creando con la misma creación, pide entrar para preguntar el estado, y después sigue con el mismo par", async () => {
    const autenticador = autenticadorDePrograma({ semilla: "ana-202-sin-sesion", rpId: RP.rpId, origen: RP.origenes[0] as string });
    const red = redDeMentira();
    const portero = porteroDeCreacion(red, ["creando"], { sinSesion: true });
    const a = almacen();
    const c = contexto(red, portero, a, autenticador);
    const r = await prepararAparato(c, PEDIDO);
    expect(r).toMatchObject({ tipo: "creando", salida: "entrar", falta: "sesion" });
    expect(r).not.toHaveProperty("sesion");
    if (r.tipo !== "creando") return;
    // Sin sesión no se preguntó nada, y la creación y la passkey quedan: ni olvidada ni anotada sin cuenta.
    expect(portero.pedidos.map((p) => p.ruta)).toEqual(["crear"]);
    expect(creacionGuardada("testnet", a, T0)?.credentialId).toBe(aBase64url(autenticador.credencial));
    expect(huerfanaAnotada("testnet", a, T0)).toBeNull();
    // Después de entrar, con la sesión: pregunta el estado hasta que nace, sin registrar ni crear otra.
    const d = await seguirCreacion(c, r.creacion, SESION);
    expect(d).toMatchObject({ tipo: "lista", sesion: { sesion: SESION } });
    expect(portero.pedidos.map((p) => p.ruta)).toEqual(["crear", "estado", "estado", "estado"]);
    expect(autenticador.pedidos.map((p) => p.que)).toEqual(["create"]);
    expect(creacionGuardada("testnet", a, T0)).toBeNull();
    // Con la sesión que ya traía el pedido, el 202 sin sesión se sigue con esa, sin pedir entrar.
    const otro = autenticadorDePrograma({ semilla: "ana-202-con-previa", rpId: RP.rpId, origen: RP.origenes[0] as string });
    expect(await prepararAparato(contexto(red, porteroDeCreacion(red, ["creando"], { sinSesion: true }), almacen(), otro), { ...PEDIDO, sesion: SESION })).toMatchObject({ tipo: "lista" });
  });

  it("sin sesión, Probar de nuevo no manda crear: pide entrar, sin ningún pedido", async () => {
    const autenticador = autenticadorDePrograma({ semilla: "ana-sin-sesion", rpId: RP.rpId, origen: RP.origenes[0] as string });
    const red = redDeMentira();
    const portero = porteroDeCreacion(red, ["corte", "ok"]);
    const c = contexto(red, portero, almacen(), autenticador);
    const r = await prepararAparato(c, PEDIDO);
    expect(r).toMatchObject({ tipo: "incierta" });
    if (r.tipo !== "incierta") return;
    expect(r.salida).toBeUndefined();
    expect(await seguirCreacion(c, r.creacion, undefined)).toEqual({ tipo: "incierta", creacion: r.creacion, salida: "entrar", falta: "sesion" });
    expect(portero.pedidos.map((p) => p.ruta)).toEqual(["crear"]);
  });

  it("una sesión que ya no vale tampoco manda crear: pide entrar", async () => {
    const autenticador = autenticadorDePrograma({ semilla: "ana-vencida", rpId: RP.rpId, origen: RP.origenes[0] as string });
    const red = redDeMentira();
    const portero = porteroDeCreacion(red, ["corte", "ok"]);
    const f = portero.f;
    const c = { ...contexto(red, portero, almacen(), autenticador), cliente: crearClientePortero({ base: BASE, fetch: (async (u: RequestInfo | URL, i?: RequestInit) => (new URL(String(u)).pathname.endsWith("/estado") ? new Response(JSON.stringify({ motivo: "sesion", razon: "vencida" }), { status: 401 }) : f(u, i))) as typeof fetch }) };
    const r = await prepararAparato(c, PEDIDO);
    if (r.tipo !== "incierta") throw new Error(r.tipo);
    expect(await seguirCreacion(c, r.creacion, SESION)).toMatchObject({ tipo: "incierta", salida: "entrar", falta: "sesion" });
    expect(portero.pedidos.map((p) => p.ruta)).toEqual(["crear"]);
  });

  it("un token viejo no es un rechazo: pide entrar, conserva el par, y con otro token manda el MISMO par", async () => {
    const autenticador = autenticadorDePrograma({ semilla: "ana-token", rpId: RP.rpId, origen: RP.origenes[0] as string });
    const red = redDeMentira();
    const portero = porteroDeCreacion(red, ["token", "ok"], { estadoSinLaLlave: true });
    const a = almacen();
    const c = contexto(red, portero, a, autenticador);
    const r = await prepararAparato(c, { ...PEDIDO, sesion: SESION });
    expect(r).toMatchObject({ tipo: "incierta", salida: "entrar", falta: "token", sesion: { sesion: SESION } });
    if (r.tipo !== "incierta") return;
    expect(r.creacion.token).toBeNull();
    expect(creacionGuardada("testnet", a, T0)?.credentialId).toBe(aBase64url(autenticador.credencial));
    // Sin token nuevo, seguir no manda crear: pide entrar otra vez.
    expect(await seguirCreacion(c, r.creacion, SESION)).toMatchObject({ tipo: "incierta", salida: "entrar", falta: "token" });
    expect(portero.pedidos.filter((p) => p.ruta === "crear")).toHaveLength(1);
    // Con el token nuevo, el mismo par.
    const NUEVO = tokenDe({ sub: SUB_ANA, nonce: "nuevo" });
    const d = await seguirCreacion(c, { ...r.creacion, token: NUEVO }, SESION);
    expect(d.tipo).toBe("lista");
    const [primero, segundo] = portero.pedidos.filter((p) => p.ruta === "crear").map((p) => JSON.parse(p.cuerpo) as Record<string, unknown>);
    expect(segundo?.token).toBe(NUEVO);
    expect({ ...segundo, token: null }).toEqual({ ...primero, token: null });
    expect(autenticador.pedidos.map((p) => p.que)).toEqual(["create"]);
    expect(creacionGuardada("testnet", a, T0)).toBeNull();
  });

  it("un token que el portero rechaza por audiencia, emisor o forma no da vueltas: sella de otra forma y conserva la creación", async () => {
    // Con cualquier cuenta de Google daría lo mismo (un cliente de Google distinto en el sitio y en el portero, por ejemplo):
    // pedir entrar otra vez haría un ciclo con P0a. Sale como rechazo, con la salida de sellar como siempre, y el par queda
    // guardado (no hay huérfana: la passkey todavía puede tener su cuenta cuando el portero lo acepte).
    for (const razon of ["audiencia", "emisor", "mal-formado"] as const) {
      const autenticador = autenticadorDePrograma({ semilla: `ana-${razon}`, rpId: RP.rpId, origen: RP.origenes[0] as string });
      const red = redDeMentira();
      const portero = porteroDeCreacion(red, [`token:${razon}`], { estadoSinLaLlave: true });
      const a = almacen();
      const c = contexto(red, portero, a, autenticador);
      const r = await prepararAparato(c, { ...PEDIDO, sesion: SESION });
      expect(r, razon).toEqual({ tipo: "rechazada", motivo: "token", salida: "otra-forma" });
      expect(creacionGuardada("testnet", a, T0)?.credentialId, razon).toBe(aBase64url(autenticador.credencial));
      expect(huerfanaAnotada("testnet", a, T0), razon).toBeNull();
      // Seguirla con la misma sesión y un token nuevo vuelve a mandar el MISMO par: nunca otra passkey.
      expect(portero.pedidos.filter((p) => p.ruta === "crear"), razon).toHaveLength(1);
    }
    // Las que sí se arreglan eligiendo la cuenta de nuevo siguen pidiendo entrar. La firma también: el portero la da cuando
    // todavía no tiene la llave de Google rotada, y con otro token en un momento anda (no es del sitio).
    for (const razon of ["nonce", "correo-sin-verificar", "firma"] as const) {
      const autenticador = autenticadorDePrograma({ semilla: `ana-${razon}`, rpId: RP.rpId, origen: RP.origenes[0] as string });
      const red = redDeMentira();
      const portero = porteroDeCreacion(red, [`token:${razon}`], { estadoSinLaLlave: true });
      const r = await prepararAparato(contexto(red, portero, almacen(), autenticador), { ...PEDIDO, sesion: SESION });
      expect(r, razon).toMatchObject({ tipo: "incierta", salida: "entrar", falta: "token" });
    }
  });

  it("lo que el portero rechaza sale con su motivo y su salida; el par se olvida solo si el portero rechaza el par", async () => {
    const red = redDeMentira();
    for (const [paso, motivo, salida, seOlvida] of [
      ["tope", "tope-persona", "otra-forma", false],
      ["de-otra-persona", "de-otra-persona", "ayuda", true],
    ] as const) {
      const autenticador = autenticadorDePrograma({ semilla: `ana-${paso}`, rpId: RP.rpId, origen: RP.origenes[0] as string });
      const a = almacen();
      // El tope de la persona dice cuál (las activas, el del día o el de 30 días): la pantalla dice uno u otro.
      const esperado = paso === "tope" ? { tipo: "rechazada", motivo, salida, tope: { que: "dia", liberaEn: T0 + 3600_000 } } : { tipo: "rechazada", motivo, salida };
      expect(await prepararAparato(contexto(red, porteroDeCreacion(red, [paso]), a, autenticador), PEDIDO), paso).toEqual(esperado);
      expect(creacionGuardada("testnet", a, T0) === null, paso).toBe(seOlvida);
      // Solo el par olvidado deja anotada su passkey sin cuenta, con el motivo.
      expect(huerfanaAnotada("testnet", a, T0)?.codigo ?? null, paso).toBe(seOlvida ? motivo : null);
    }
  });

  it("el portero dice que el par quedó rechazado, perdido o alterado: se olvida la creación a medias", async () => {
    for (const estado of ["rechazada", "perdida", "alterada"] as const) {
      const autenticador = autenticadorDePrograma({ semilla: `ana-${estado}`, rpId: RP.rpId, origen: RP.origenes[0] as string });
      const red = redDeMentira();
      const portero = porteroDeCreacion(red, ["creando"], { sinNacer: true });
      const a = almacen();
      const c = contexto(red, portero, a, autenticador);
      // La fila queda creando sin nacer en los 45 s: Probar de nuevo.
      const r = await prepararAparato(c, { ...PEDIDO, sesion: SESION });
      expect(r.tipo, estado).toBe("creando");
      if (r.tipo !== "creando") continue;
      expect(creacionGuardada("testnet", a, T0), estado).not.toBeNull();
      // El portero la marca.
      const fila = [...portero.llaves.values()][0];
      if (!fila) throw new Error("sin fila");
      portero.llaves.set(fila.credentialId, { ...fila, estado });
      expect(await seguirCreacion(c, r.creacion, SESION), estado).toMatchObject({ tipo: "rechazada", motivo: estado });
      expect(creacionGuardada("testnet", a, T0), estado).toBeNull();
      expect(huerfanaAnotada("testnet", a, T0)?.codigo, estado).toBe(estado);
    }
  });

  it("sin el RPC ni Horizon no se siembra, se conserva el par y la sesión, y se vuelve a comprobar sin registrar ni crear", async () => {
    const autenticador = autenticadorDePrograma({ semilla: "ana", rpId: RP.rpId, origen: RP.origenes[0] as string });
    const red = redDeMentira();
    const portero = porteroDeCreacion(red, ["ok"]);
    const a = almacen();
    const caida = { ...contexto(red, portero, a, autenticador), rpc: crearLlamadorRpc([RPC_DE_MENTIRA], { fetch: redDeMentira([], { caido: true }).fetch }), fuentes: { rpc: [RPC_DE_MENTIRA], horizon: HORIZON_DE_MENTIRA, fetch: redDeMentira([], { caido: true }).fetch } };
    const r = await prepararAparato(caida, PEDIDO);
    expect(r).toMatchObject({ tipo: "sin-respuesta", pendiente: { cuenta: expect.any(String), sesion: { sesion: SESION } } });
    expect(cuentasDelAparato("testnet", a)).toEqual([]);
    expect(creacionGuardada("testnet", a, T0)?.publicKey).toBe(aBase64url(autenticador.llave));
    if (r.tipo !== "sin-respuesta" || !r.pendiente) return;
    const d = await volverAComprobar(contexto(red, portero, a, autenticador), r.pendiente);
    expect(d).toMatchObject({ tipo: "lista", sesion: { sesion: SESION } });
    expect(autenticador.pedidos.map((p) => p.que)).toEqual(["create"]);
    expect(portero.pedidos.map((p) => p.ruta)).toEqual(["crear"]);
    expect(cuentasDelAparato("testnet", a)).toHaveLength(1);
    expect(creacionGuardada("testnet", a, T0)).toBeNull();
  });

  it("el par se guarda al terminar el registro y antes de mandar crear, por red", async () => {
    const autenticador = autenticadorDePrograma({ semilla: "ana-guardada", rpId: RP.rpId, origen: RP.origenes[0] as string });
    const red = redDeMentira();
    const a = almacen();
    let guardadaAlCrear: unknown = "nada";
    const portero = porteroDeCreacion(red, ["corte"]);
    const c = { ...contexto(red, portero, a, autenticador), cliente: crearClientePortero({ base: BASE, fetch: (async (u: RequestInfo | URL, i?: RequestInit) => ((guardadaAlCrear = creacionGuardada("testnet", a, T0)), portero.f(u, i))) as typeof fetch }) };
    await prepararAparato(c, PEDIDO);
    expect(guardadaAlCrear).toEqual({
      credentialId: aBase64url(autenticador.credencial),
      publicKey: aBase64url(autenticador.llave),
      etiqueta: "celular",
      clientDataJSON: expect.any(String),
      authenticatorData: expect.any(String),
      hora: T0,
      // El resumen de la cuenta de Google que la empezó: SHA-256 de un prefijo fijo y el sub, nunca el sub en claro.
      sujeto: createHash("sha256").update(`${PREFIJO_DEL_SUJETO}${SUB_ANA}`).digest("hex"),
    });
    expect(a.datos.get(claveDe("mainnet", "creacion"))).toBeUndefined();
    // Nada secreto: ni el token, ni la sesión, ni el sub.
    expect(a.datos.get(claveDe("testnet", "creacion"))).not.toContain(TOKEN);
    expect(a.datos.get(claveDe("testnet", "creacion"))).not.toContain(SUB_ANA);
  });

  it("el resumen del sujeto sale del token de Google: el mismo sub da el mismo resumen, y un token sin sub no da ninguno", () => {
    expect(PREFIJO_DEL_SUJETO).toBe("tinkazo.llave.sujeto.v1:");
    const ana = sujetoDelToken(TOKEN);
    expect(ana).toMatch(/^[0-9a-f]{64}$/);
    expect(sujetoDelToken(tokenDe({ sub: SUB_ANA, nonce: "otro", email: "ana@example.com" }))).toBe(ana);
    expect(sujetoDelToken(tokenDe({ sub: SUB_BRUNO }))).not.toBe(ana);
    for (const malo of [null, "", "x.y", tokenDe({ nonce: "x" }), tokenDe({ sub: 5 }), tokenDe({ sub: "" }), "a.!!.b", `a.${aBase64url(new TextEncoder().encode("no es JSON"))}.b`]) {
      expect(sujetoDelToken(malo), String(malo)).toBeNull();
    }
  });

  it("la creación a medias de otra cuenta de Google no se sigue ni se toca, y tampoco frena: quien está ahora prepara el suyo, y la otra sigue con la suya cuando vuelve", async () => {
    // Ana registra su passkey y el pedido de crear se corta antes de llegar: el portero no tiene el par.
    const ana = autenticadorDePrograma({ semilla: "ana-y-bruno", rpId: RP.rpId, origen: RP.origenes[0] as string });
    const red = redDeMentira();
    const portero = porteroDeCreacion(red, ["corte", "ok", "ok"]);
    const a = almacen();
    const r = await prepararAparato(contexto(red, portero, a, ana), PEDIDO);
    expect(r.tipo).toBe("incierta");
    if (r.tipo !== "incierta") return;
    const deAna = creacionGuardada("testnet", a, T0);
    expect(deAna?.sujeto).toBe(sujetoDelToken(TOKEN));
    // En el mismo navegador entra Bruno con otra cuenta de Google y toca Preparar, con su sesión.
    const bruno = autenticadorDePrograma({ semilla: "bruno", rpId: RP.rpId, origen: RP.origenes[0] as string });
    const c = contexto(red, portero, a, bruno);
    const DE_BRUNO = { ...PEDIDO, token: TOKEN_BRUNO, nombreVisible: "Sorteos de Bruno", sesion: SESION };
    // Seguir la creación de Ana con el token de Bruno no hace nada, aunque la pantalla se la pase: no sale ningún pedido.
    expect(await seguirCreacion(c, { ...r.creacion, token: DE_BRUNO.token }, SESION)).toEqual({ tipo: "otro-camino", motivo: "otra-cuenta" });
    expect(portero.pedidos.map((p) => p.ruta)).toEqual(["crear"]);
    // Preparar el suyo sí: registra su passkey y pide su cuenta, con su par y su token.
    expect((await prepararAparato(c, DE_BRUNO)).tipo).toBe("lista");
    expect(bruno.pedidos.map((p) => p.que)).toEqual(["create"]);
    const deBruno = JSON.parse(portero.pedidos.filter((p) => p.ruta === "crear")[1]?.cuerpo ?? "{}") as Record<string, unknown>;
    expect(deBruno).toMatchObject({ token: TOKEN_BRUNO, credentialId: aBase64url(bruno.credencial) });
    // La creación de Ana sigue como estaba, y no quedó nada que borrar.
    expect(creacionGuardada("testnet", a, T0)).toEqual(deAna);
    expect(huerfanasAnotadas("testnet", a, T0)).toEqual([]);
    // Ana vuelve con su cuenta: sigue con su mismo par, sin registrar otra passkey.
    const d = await prepararAparato(contexto(red, portero, a, ana), { ...PEDIDO, token: tokenDe({ sub: SUB_ANA, nonce: "vuelve" }), sesion: SESION });
    expect(d.tipo).toBe("lista");
    expect(ana.pedidos.map((p) => p.que)).toEqual(["create"]);
    const [primero, , tercero] = portero.pedidos.filter((p) => p.ruta === "crear").map((p) => JSON.parse(p.cuerpo) as Record<string, unknown>);
    expect({ ...tercero, token: null }).toEqual({ ...primero, token: null });
    expect(creacionGuardada("testnet", a, T0)).toBeNull();
  });

  it("una creación guardada sin el resumen de quién la empezó se toma por de otra persona, también sin token", async () => {
    const ana = autenticadorDePrograma({ semilla: "ana-sin-sujeto", rpId: RP.rpId, origen: RP.origenes[0] as string });
    const red = redDeMentira();
    const portero = porteroDeCreacion(red, ["corte", "ok"]);
    const a = almacen();
    const r = await prepararAparato(contexto(red, portero, a, ana), PEDIDO);
    if (r.tipo !== "incierta") throw new Error(r.tipo);
    // La creación como la guardaba el sitio antes: sin `sujeto`.
    const guardada = creacionGuardada("testnet", a, T0);
    if (!guardada) throw new Error("sin creación");
    const vieja = { ...guardada };
    delete vieja.sujeto;
    a.datos.set(claveDe("testnet", "creacion"), JSON.stringify(vieja));
    const c = contexto(red, portero, a, ana);
    // No es la de nadie que esté ahora: no se ofrece seguirla, y si igual se pide, no hace nada.
    expect(creacionPendiente(c)).toBeNull();
    const sinSujeto = creacionDeLaGuardada(vieja);
    if (!sinSujeto) throw new Error("no se lee");
    expect(await seguirCreacion(c, sinSujeto, SESION)).toEqual({ tipo: "otro-camino", motivo: "otra-cuenta" });
    expect(await seguirCreacion(c, sinSujeto, undefined)).toEqual({ tipo: "otro-camino", motivo: "otra-cuenta" });
    expect(portero.pedidos.map((p) => p.ruta)).toEqual(["crear"]);
    expect(ana.pedidos.map((p) => p.que)).toEqual(["create"]);
    expect(creacionGuardada("testnet", a, T0)).toEqual(vieja);
    expect(huerfanaAnotada("testnet", a, T0)).toBeNull();
  });

  it("un token de Google sin sub no registra nada: pide volver a entrar", async () => {
    const autenticador = autenticadorDePrograma({ semilla: "ana-sin-sub", rpId: RP.rpId, origen: RP.origenes[0] as string });
    const red = redDeMentira();
    const portero = porteroDeCreacion(red, ["ok"]);
    const a = almacen();
    expect(await prepararAparato(contexto(red, portero, a, autenticador), { ...PEDIDO, token: tokenDe({ nonce: "x" }) })).toEqual({ tipo: "rechazada", motivo: "token", salida: "entrar" });
    expect(autenticador.pedidos).toEqual([]);
    expect(portero.pedidos).toEqual([]);
    expect(a.datos.get(claveDe("testnet", "huerfana"))).toBeUndefined();
    // Con una creación propia a medias, un token así no se compara ni se manda: falta un token que sirva.
    const conCorte = porteroDeCreacion(red, ["corte"]);
    const c = contexto(red, conCorte, a, autenticador);
    const r = await prepararAparato(c, PEDIDO);
    if (r.tipo !== "incierta") throw new Error(r.tipo);
    const d = await seguirCreacion(c, { ...r.creacion, token: tokenDe({ nonce: "x" }) }, SESION);
    expect(d).toMatchObject({ tipo: "incierta", salida: "entrar", falta: "token", creacion: { token: null } });
    expect(conCorte.pedidos.filter((p) => p.ruta === "crear")).toHaveLength(1);
  });

  it("una recarga en el medio: Preparar sigue con el par guardado, sin registrar otra passkey ni crear otra cuenta", async () => {
    const autenticador = autenticadorDePrograma({ semilla: "ana-recarga", rpId: RP.rpId, origen: RP.origenes[0] as string });
    const red = redDeMentira();
    const portero = porteroDeCreacion(red, ["corte-despues"]);
    const a = almacen();
    // La página se cierra antes de la respuesta: la cuenta quedó creada en el portero.
    await prepararAparato(contexto(red, portero, a, autenticador), PEDIDO);
    expect(creacionGuardada("testnet", a, T0)).not.toBeNull();
    // Otra página, el mismo aparato: el toque de Preparar no registra nada.
    const otraPagina = autenticadorDePrograma({ semilla: "ana-recarga", rpId: RP.rpId, origen: RP.origenes[0] as string });
    const c = contexto(red, portero, a, otraPagina);
    expect(creacionPendiente(c)?.guardada.credentialId).toBe(aBase64url(autenticador.credencial));
    // Sin sesión: pide entrar, sin registrar ni pedir nada.
    expect(await prepararAparato(c, PEDIDO)).toMatchObject({ tipo: "incierta", salida: "entrar", falta: "sesion" });
    expect(otraPagina.pedidos).toEqual([]);
    expect(portero.pedidos.map((p) => p.ruta)).toEqual(["crear"]);
    // Con la sesión: el estado dice activa, se comprueba y se siembra; el par se olvida.
    const r = await prepararAparato(c, { ...PEDIDO, sesion: SESION });
    expect(r).toMatchObject({ tipo: "lista" });
    expect(otraPagina.pedidos).toEqual([]);
    expect(portero.pedidos.map((p) => p.ruta)).toEqual(["crear", "estado"]);
    expect(cuentasDelAparato("testnet", a)).toHaveLength(1);
    expect(creacionGuardada("testnet", a, T0)).toBeNull();
  });

  it("un registro que no pasa la revisión deja una passkey sin cuenta: el resultado la nombra, y no se registra otra sin avisar", async () => {
    const red = redDeMentira();
    const portero = porteroDeCreacion(red, ["ok"]);
    const a = almacen();
    // Un autenticador que registra con BS sin BE: el navegador la crea y la revisión la rechaza.
    const raro = autenticadorDePrograma({ semilla: "ana-huerfana", rpId: RP.rpId, origen: RP.origenes[0] as string, banderasDelRegistro: 0x55 });
    const r = await prepararAparato(contexto(red, portero, a, raro), PEDIDO);
    expect(r).toEqual({ tipo: "no-se-registro", codigo: "registro", huerfana: { nombreVisible: "Sorteos de Ana", motivo: "registro", creada: T0, id: `${T0}.` } });
    expect(portero.pedidos).toEqual([]);
    expect(creacionGuardada("testnet", a, T0)).toBeNull();
    // Otro toque sin el aviso de la pantalla: lo dice otra vez y no registra nada.
    const bueno = autenticadorDePrograma({ semilla: "ana-despues", rpId: RP.rpId, origen: RP.origenes[0] as string });
    expect(await prepararAparato(contexto(red, portero, a, bueno), PEDIDO)).toEqual({ tipo: "no-se-registro", codigo: "registro", huerfana: { nombreVisible: "Sorteos de Ana", motivo: "registro", creada: T0, id: `${T0}.` } });
    expect(bueno.pedidos).toEqual([]);
    // La otra red no se entera.
    expect(a.datos.get(claveDe("mainnet", "huerfana"))).toBeUndefined();
    // Con el aviso dado, se registra la nueva y se olvida la anotación.
    const lista = await prepararAparato(contexto(red, portero, a, bueno), { ...PEDIDO, idHuerfanaAvisada: `${T0}.` });
    expect(lista.tipo).toBe("lista");
    expect(bueno.pedidos.map((p) => p.que)).toEqual(["create"]);
    expect(a.datos.get(claveDe("testnet", "huerfana"))).toBeUndefined();
  });

  it("la passkey sin cuenta que deja Ana no se le avisa a Bruno en el mismo navegador, y cuando Ana vuelve sí", async () => {
    const red = redDeMentira();
    const a = almacen();
    // Ana registra una passkey que no pasa la revisión: queda anotada a su nombre.
    const raro = autenticadorDePrograma({ semilla: "ana-huerfana-de-ana", rpId: RP.rpId, origen: RP.origenes[0] as string, banderasDelRegistro: 0x55 });
    expect(await prepararAparato(contexto(red, porteroDeCreacion(red, ["ok"]), a, raro), PEDIDO)).toMatchObject({ tipo: "no-se-registro", huerfana: { motivo: "registro" } });
    expect(huerfanaAnotada("testnet", a, T0, SUJETO_ANA)).toMatchObject({ codigo: "registro", sujeto: SUJETO_ANA });
    // Bruno entra con su cuenta en el mismo navegador: no ve el aviso ni se le pide borrar nada, y prepara su aparato.
    const bruno = autenticadorDePrograma({ semilla: "bruno-sin-aviso", rpId: RP.rpId, origen: RP.origenes[0] as string });
    const DE_BRUNO = { ...PEDIDO, token: TOKEN_BRUNO, nombreVisible: "Sorteos de Bruno" };
    const r = await prepararAparato(contexto(red, porteroDeCreacion(red, ["ok"]), a, bruno), DE_BRUNO);
    expect(r.tipo).toBe("lista");
    expect(r).not.toHaveProperty("huerfana");
    expect(bruno.pedidos.map((p) => p.que)).toEqual(["create"]);
    // La anotación de Ana no se perdió.
    expect(huerfanaAnotada("testnet", a, T0, SUJETO_ANA)).toMatchObject({ codigo: "registro" });
    // Bruno también deja una sin cuenta: queda la suya al lado, y la de Ana sigue.
    const brunoRaro = autenticadorDePrograma({ semilla: "bruno-huerfana", rpId: RP.rpId, origen: RP.origenes[0] as string, banderasDelRegistro: 0x55 });
    expect(await prepararAparato(contexto(red, porteroDeCreacion(red, ["ok"]), a, brunoRaro), DE_BRUNO)).toMatchObject({ tipo: "no-se-registro", huerfana: { nombreVisible: "Sorteos de Bruno" } });
    expect(huerfanaAnotada("testnet", a, T0, sujetoDelToken(TOKEN_BRUNO) as string)).toMatchObject({ codigo: "registro" });
    expect(huerfanaAnotada("testnet", a, T0, SUJETO_ANA)).toMatchObject({ codigo: "registro" });
    // Ana vuelve: ve su aviso y no se registra nada hasta que la pantalla le pidió borrarla.
    const ana = autenticadorDePrograma({ semilla: "ana-vuelve", rpId: RP.rpId, origen: RP.origenes[0] as string });
    expect(await prepararAparato(contexto(red, porteroDeCreacion(red, ["ok"]), a, ana), PEDIDO)).toEqual({ tipo: "no-se-registro", codigo: "registro", huerfana: { nombreVisible: "Sorteos de Ana", motivo: "registro", creada: T0, id: `${T0}.` } });
    expect(ana.pedidos).toEqual([]);
    // Con el aviso dado, registra; se olvida la de Ana y la de Bruno queda.
    expect((await prepararAparato(contexto(red, porteroDeCreacion(red, ["ok"]), a, ana), { ...PEDIDO, idHuerfanaAvisada: `${T0}.` })).tipo).toBe("lista");
    expect(huerfanaAnotada("testnet", a, T0, SUJETO_ANA)).toBeNull();
    expect(huerfanaAnotada("testnet", a, T0, sujetoDelToken(TOKEN_BRUNO) as string)).toMatchObject({ codigo: "registro" });
  });

  it("dos passkeys sin cuenta de la misma persona: se avisan de a una, la más vieja primero, y recién después se registra", async () => {
    const red = redDeMentira();
    const a = almacen();
    // Ana deja una passkey que no pasa la revisión, y después le llega tarde otra (las dos sin cuenta).
    const raro = autenticadorDePrograma({ semilla: "ana-dos-huerfanas", rpId: RP.rpId, origen: RP.origenes[0] as string, banderasDelRegistro: 0x55 });
    expect(await prepararAparato(contexto(red, porteroDeCreacion(red, ["ok"]), a, raro), PEDIDO)).toMatchObject({ tipo: "no-se-registro", huerfana: { motivo: "registro" } });
    anotarHuerfana("testnet", { hora: T0 + 1, codigo: "tarde", creada: T0 + 1, fin: "zz9_", sujeto: SUJETO_ANA }, a);
    const ana = autenticadorDePrograma({ semilla: "ana-despues-de-dos", rpId: RP.rpId, origen: RP.origenes[0] as string });
    const c = contexto(red, porteroDeCreacion(red, ["ok"]), a, ana);
    // Primero la más vieja.
    expect(await prepararAparato(c, PEDIDO)).toEqual({ tipo: "no-se-registro", codigo: "registro", huerfana: { nombreVisible: "Sorteos de Ana", motivo: "registro", creada: T0, id: `${T0}.` } });
    // Con ese aviso dado, se olvida esa sola y se avisa la otra, sin registrar nada.
    expect(await prepararAparato(c, { ...PEDIDO, idHuerfanaAvisada: `${T0}.` })).toEqual({
      tipo: "no-se-registro",
      codigo: "registro",
      huerfana: { nombreVisible: "Sorteos de Ana", motivo: "tarde", creada: T0 + 1, fin: "zz9_", id: `${T0 + 1}.zz9_` },
    });
    expect(ana.pedidos).toEqual([]);
    expect(huerfanaAnotada("testnet", a, T0, SUJETO_ANA)?.fin).toBe("zz9_");
    // Con el segundo aviso dado, ya no le queda ninguna: registra.
    expect((await prepararAparato(c, { ...PEDIDO, idHuerfanaAvisada: `${T0 + 1}.zz9_` })).tipo).toBe("lista");
    expect(ana.pedidos.map((p) => p.que)).toEqual(["create"]);
    expect(huerfanaAnotada("testnet", a, T0, SUJETO_ANA)).toBeNull();
  });

  it("el aviso dado se identifica: si la anotación de ahora es otra passkey, escrita después del aviso, no se olvida y se avisa", async () => {
    const red = redDeMentira();
    const a = almacen();
    const raro = autenticadorDePrograma({ semilla: "ana-aviso-viejo", rpId: RP.rpId, origen: RP.origenes[0] as string, banderasDelRegistro: 0x55 });
    const primero = await prepararAparato(contexto(red, porteroDeCreacion(red, ["ok"]), a, raro), PEDIDO);
    const idDelPrimero = idDelAviso(primero);
    // Después del aviso, esa anotación ya no está (venció) y aparece otra passkey sin cuenta que nunca se mostró.
    olvidarHuerfana("testnet", a);
    const nueva = { hora: T0 + 5, codigo: "tarde", creada: T0 + 5, fin: "nv1_", sujeto: SUJETO_ANA };
    anotarHuerfana("testnet", nueva, a);
    const ana = autenticadorDePrograma({ semilla: "ana-aviso-nuevo", rpId: RP.rpId, origen: RP.origenes[0] as string });
    const c = contexto(red, porteroDeCreacion(red, ["ok"]), a, ana);
    // El pedido trae el id del aviso viejo: no se olvida la nueva, se avisa, y no se registra nada.
    const avisoNuevo = { tipo: "no-se-registro", codigo: "registro", huerfana: { nombreVisible: "Sorteos de Ana", motivo: "tarde", creada: T0 + 5, fin: "nv1_", id: `${T0 + 5}.nv1_` } };
    expect(await prepararAparato(c, { ...PEDIDO, idHuerfanaAvisada: idDelPrimero })).toEqual(avisoNuevo);
    // Un id que no es de ninguna, tampoco.
    expect(await prepararAparato(c, { ...PEDIDO, idHuerfanaAvisada: "cualquiera" })).toEqual(avisoNuevo);
    expect(ana.pedidos).toEqual([]);
    expect(huerfanaAnotada("testnet", a, T0, SUJETO_ANA)).toEqual(nueva);
    // Con el id de la que se mostró, se olvida esa y se registra.
    expect((await prepararAparato(c, { ...PEDIDO, idHuerfanaAvisada: `${T0 + 5}.nv1_` })).tipo).toBe("lista");
    expect(huerfanaAnotada("testnet", a, T0, SUJETO_ANA)).toBeNull();
  });

  it("si después del aviso se suma otra passkey sin cuenta, el aviso dado olvida solo la avisada y se avisa la que se sumó", async () => {
    const red = redDeMentira();
    const a = almacen();
    const raro = autenticadorDePrograma({ semilla: "ana-se-suma", rpId: RP.rpId, origen: RP.origenes[0] as string, banderasDelRegistro: 0x55 });
    const primero = await prepararAparato(contexto(red, porteroDeCreacion(red, ["ok"]), a, raro), PEDIDO);
    anotarHuerfana("testnet", { hora: T0 + 9, codigo: "tarde", creada: T0 + 9, fin: "sm2_", sujeto: SUJETO_ANA }, a);
    const ana = autenticadorDePrograma({ semilla: "ana-se-suma-despues", rpId: RP.rpId, origen: RP.origenes[0] as string });
    const c = contexto(red, porteroDeCreacion(red, ["ok"]), a, ana);
    const r = await prepararAparato(c, { ...PEDIDO, idHuerfanaAvisada: idDelAviso(primero) });
    expect(r).toMatchObject({ tipo: "no-se-registro", huerfana: { motivo: "tarde", id: `${T0 + 9}.sm2_` } });
    expect(ana.pedidos).toEqual([]);
    expect(huerfanasAnotadas("testnet", a, T0).map((h) => h.fin)).toEqual(["sm2_"]);
  });

  it("una anotación de antes, sin sujeto, no se le avisa a nadie y no se borra", async () => {
    const red = redDeMentira();
    const a = almacen();
    const vieja = JSON.stringify({ hora: T0 - 60_000, codigo: "registro" });
    a.datos.set(claveDe("testnet", "huerfana"), vieja);
    const ana = autenticadorDePrograma({ semilla: "ana-con-vieja", rpId: RP.rpId, origen: RP.origenes[0] as string });
    const r = await prepararAparato(contexto(red, porteroDeCreacion(red, ["ok"]), a, ana), PEDIDO);
    expect(r.tipo).toBe("lista");
    expect(ana.pedidos.map((p) => p.que)).toEqual(["create"]);
    // Sigue anotada, tal como estaba.
    expect(a.datos.get(claveDe("testnet", "huerfana"))).toBe(vieja);
    expect(huerfanasAnotadas("testnet", a, T0)).toEqual([{ hora: T0 - 60_000, codigo: "registro" }]);
  });

  it("lo que falla antes de crear la passkey no deja nada que borrar", async () => {
    const red = redDeMentira();
    for (const falla of ["NotAllowedError", "NotSupportedError", "SecurityError"]) {
      const a = almacen();
      const autenticador = autenticadorDePrograma({ semilla: `ana-${falla}`, rpId: RP.rpId, origen: RP.origenes[0] as string, falla: { create: falla } });
      const r = await prepararAparato(contexto(red, porteroDeCreacion(red, ["ok"]), a, autenticador), PEDIDO);
      expect(r, falla).toMatchObject({ tipo: "no-se-registro" });
      expect(r, falla).not.toHaveProperty("huerfana");
      expect(a.datos.get(claveDe("testnet", "huerfana")), falla).toBeUndefined();
    }
  });

  it("un doble toque no registra dos passkeys: el segundo dice que ya se está preparando, sin otra ceremonia", async () => {
    const autenticador = autenticadorDePrograma({ semilla: "ana-doble", rpId: RP.rpId, origen: RP.origenes[0] as string });
    const red = redDeMentira();
    const a = almacen();
    const c = contexto(red, porteroDeCreacion(red, ["ok"]), a, autenticador);
    const primero = prepararAparato(c, PEDIDO);
    // El registro del primero ya salió, sin ninguna espera antes.
    expect(autenticador.pedidos.map((p) => p.que)).toEqual(["create"]);
    expect(await prepararAparato(c, PEDIDO)).toEqual({ tipo: "preparando" });
    expect(autenticador.pedidos.map((p) => p.que)).toEqual(["create"]);
    expect((await primero).tipo).toBe("lista");
    // Al terminar, la marca se suelta.
    expect(a.datos.get(claveDe("testnet", "preparando"))).toBeUndefined();
  });

  it("sin almacén no se registra ninguna passkey: el camino de hoy, y la promesa en memoria frena igual el segundo toque", async () => {
    const autenticador = autenticadorDePrograma({ semilla: "ana-sin-almacen", rpId: RP.rpId, origen: RP.origenes[0] as string });
    const red = redDeMentira();
    const portero = porteroDeCreacion(red, ["ok"]);
    const c = { ...contexto(red, portero, almacen(), autenticador), almacen: null };
    const primero = prepararAparato(c, PEDIDO);
    expect(await prepararAparato(c, PEDIDO)).toEqual({ tipo: "preparando" });
    // Sin dónde guardar la creación, una recarga no podría seguirla: ni se registra ni se manda nada.
    expect(await primero).toEqual({ tipo: "otro-camino", motivo: "sin-almacen" });
    expect(autenticador.pedidos).toEqual([]);
    expect(portero.pedidos).toEqual([]);
  });

  it("si el almacén no deja guardar la creación, no se manda crear: la passkey queda sin cuenta, se avisa y va al camino de hoy", async () => {
    const creacion = claveDe("testnet", "creacion");
    for (const [nombre, rota] of [
      ["no deja escribir la creación", (k: string) => k === creacion],
      ["no deja escribir nada", () => true],
    ] as const) {
      const autenticador = autenticadorDePrograma({ semilla: `ana-lleno-${nombre}`, rpId: RP.rpId, origen: RP.origenes[0] as string });
      const red = redDeMentira();
      const portero = porteroDeCreacion(red, ["ok"]);
      const a = almacen();
      const escribirDeVerdad = a.setItem.bind(a);
      a.setItem = (k, v) => {
        if (rota(k)) throw new DOMException("lleno", "QuotaExceededError");
        escribirDeVerdad(k, v);
      };
      const r = await prepararAparato(contexto(red, portero, a, autenticador), PEDIDO);
      const fin = aBase64url(autenticador.credencial).slice(-4);
      expect(r, nombre).toEqual({ tipo: "otro-camino", motivo: "sin-almacen", huerfana: { nombreVisible: "Sorteos de Ana", motivo: "sin-almacen", creada: T0, fin, id: `${T0}.${fin}` } });
      // La passkey se registró, pero al portero no llegó nada: no hay una cuenta que el aparato no pueda retomar.
      expect(autenticador.pedidos.map((p) => p.que), nombre).toEqual(["create"]);
      expect(portero.pedidos, nombre).toEqual([]);
      expect(creacionGuardada("testnet", a, T0), nombre).toBeNull();
      // Si al menos la anotación se pudo escribir, el próximo Preparar avisa antes de registrar otra.
      expect(huerfanaAnotada("testnet", a, T0)?.codigo ?? null, nombre).toBe(nombre === "no deja escribir nada" ? null : "sin-almacen");
    }
  });

  it("si la cuenta nace y no se puede sembrar, no está lista y la creación a medias sigue guardada para retomarla", async () => {
    const autenticador = autenticadorDePrograma({ semilla: "ana-sin-sembrar", rpId: RP.rpId, origen: RP.origenes[0] as string });
    const red = redDeMentira();
    const portero = porteroDeCreacion(red, ["ok"]);
    const a = almacen();
    const escribirDeVerdad = a.setItem.bind(a);
    let cuentasRotas = true;
    a.setItem = (k, v) => {
      if (cuentasRotas && k === claveDe("testnet", "cuentas")) throw new DOMException("lleno", "QuotaExceededError");
      escribirDeVerdad(k, v);
    };
    const c = contexto(red, portero, a, autenticador);
    const r = await prepararAparato(c, PEDIDO);
    expect(r).toEqual({ tipo: "otro-camino", motivo: "sin-almacen", sesion: { sesion: SESION, vence: T0 + 43_200_000 } });
    expect(cuentasDelAparato("testnet", a)).toEqual([]);
    expect(creacionGuardada("testnet", a, T0)?.credentialId).toBe(aBase64url(autenticador.credencial));
    expect(huerfanaAnotada("testnet", a, T0)).toBeNull();
    // Con el almacén de vuelta, Preparar sigue con el mismo par: pregunta el estado y siembra, sin registrar ni crear otra.
    cuentasRotas = false;
    expect(await prepararAparato(c, { ...PEDIDO, sesion: SESION })).toMatchObject({ tipo: "lista" });
    expect(autenticador.pedidos.map((p) => p.que)).toEqual(["create"]);
    expect(portero.pedidos.map((p) => p.ruta)).toEqual(["crear", "estado"]);
    expect(cuentasDelAparato("testnet", a)).toHaveLength(1);
    expect(creacionGuardada("testnet", a, T0)).toBeNull();
  });

  it("usar la passkey que ya tiene cuenta con un almacén que no deja sembrar: no está lista", async () => {
    const autenticador = autenticadorDePrograma({ semilla: "beto-sin-sembrar", rpId: RP.rpId, origen: RP.origenes[0] as string });
    const nacida = cuentaNacida(fila, autenticador.llave, autenticador.credencial);
    const red = redDeMentira([nacida]);
    const llave: LlaveDeEstado = { credentialId: aBase64url(autenticador.credencial), cuenta: nacida.cuenta, publicKey: aBase64url(autenticador.llave), rpId: RP.rpId, estado: "activa", etiqueta: "compu", creada: T0, nacimiento: { hash: nacida.hash, hashInterno: nacida.hashInterno, ledger: nacida.ledger, sobre: nacida.sobre } };
    const a = almacen();
    a.setItem = () => {
      throw new DOMException("lleno", "QuotaExceededError");
    };
    expect(await usarLlaveExistente(contexto(red, porteroDeCreacion(red, []), a, autenticador), [llave])).toEqual({ tipo: "otro-camino", motivo: "sin-almacen" });
  });

  it("otra pestaña que está preparando (su marca reciente en el almacén) frena esta; una marca vieja o de otro RP ID no", async () => {
    const red = redDeMentira();
    const marca = (hora: number, rpId = RP.rpId) => JSON.stringify({ rpId, hora, id: "0123456789abcdef", pestana: OTRA_PAGINA });
    for (const [nombre, valor, frena] of [
      ["reciente", marca(T0 - 30_000), true],
      ["recién escrita", marca(T0), true],
      ["de casi un minuto", marca(T0 - VIDA_DE_LA_MARCA_MS + 1), true],
      ["de más de un minuto sin latido", marca(T0 - VIDA_DE_LA_MARCA_MS - 1), false],
      ["de 61 segundos, sin latido", marca(T0 - 61_000), false],
      ["de otro RP ID", marca(T0, "tinkazo.app"), false],
      ["rota", "{marca", false],
      ["sin el id de la página", JSON.stringify({ rpId: RP.rpId, hora: T0, id: "0123456789abcdef" }), false],
    ] as const) {
      const autenticador = autenticadorDePrograma({ semilla: `ana-${nombre}`, rpId: RP.rpId, origen: RP.origenes[0] as string });
      const a = almacen();
      a.datos.set(claveDe("testnet", "preparando"), valor);
      const r = await prepararAparato(contexto(red, porteroDeCreacion(red, ["ok"]), a, autenticador), PEDIDO);
      expect(r.tipo, nombre).toBe(frena ? "preparando" : "lista");
      expect(autenticador.pedidos.length, nombre).toBe(frena ? 0 : 1);
      // La marca de la otra pestaña queda donde estaba; la propia se suelta al terminar.
      expect(a.datos.get(claveDe("testnet", "preparando")), nombre).toBe(frena ? valor : undefined);
    }
  });

  it("al terminar, la preparación suelta solo su propia marca, no la que escribió otra pestaña después", async () => {
    const autenticador = autenticadorDePrograma({ semilla: "ana-marca-ajena", rpId: RP.rpId, origen: RP.origenes[0] as string });
    const red = redDeMentira();
    const a = almacen();
    const primero = prepararAparato(contexto(red, porteroDeCreacion(red, ["ok"]), a, autenticador), PEDIDO);
    const propia = JSON.parse(a.datos.get(claveDe("testnet", "preparando")) ?? "{}") as { rpId: string; hora: number; id: string };
    expect(propia).toMatchObject({ rpId: RP.rpId, hora: T0, pestana: ID_DE_ESTA_PAGINA });
    expect(propia.id).toMatch(/^[0-9a-f]{16}$/);
    const ajena = JSON.stringify({ rpId: RP.rpId, hora: T0, id: "fedcba9876543210", pestana: OTRA_PAGINA });
    a.datos.set(claveDe("testnet", "preparando"), ajena);
    await primero;
    expect(a.datos.get(claveDe("testnet", "preparando"))).toBe(ajena);
  });

  it("una recarga a la mitad: la marca con el id que esta pestaña guardó en su sesión, y sin latido hace más de 20 s, es suya", async () => {
    const red = redDeMentira();
    const a = almacen();
    const pestana = almacen();
    const propio = "00112233aabbccdd";
    // La página de antes de la recarga escribió la marca con su id de página, que esta ya no tiene.
    a.datos.set(claveDe("testnet", "preparando"), JSON.stringify({ rpId: RP.rpId, hora: T0 - 21_000, id: propio, pestana: OTRA_PAGINA }));
    pestana.datos.set(claveDe("testnet", "preparando"), propio);
    const autenticador = autenticadorDePrograma({ semilla: "ana-recargada", rpId: RP.rpId, origen: RP.origenes[0] as string });
    const r = await prepararAparato({ ...contexto(red, porteroDeCreacion(red, ["ok"]), a, autenticador), pestana }, PEDIDO);
    expect(r.tipo).toBe("lista");
    expect(autenticador.pedidos.map((p) => p.que)).toEqual(["create"]);
    // Al terminar no quedan ni la marca ni el id de la pestaña.
    expect(a.datos.get(claveDe("testnet", "preparando"))).toBeUndefined();
    expect(pestana.datos.get(claveDe("testnet", "preparando"))).toBeUndefined();
    // Otra pestaña (con otro almacén de pestaña) sí la ve ajena.
    a.datos.set(claveDe("testnet", "preparando"), JSON.stringify({ rpId: RP.rpId, hora: T0 - 21_000, id: propio, pestana: OTRA_PAGINA }));
    const otra = autenticadorDePrograma({ semilla: "ana-otra-pestana", rpId: RP.rpId, origen: RP.origenes[0] as string });
    expect(await prepararAparato({ ...contexto(red, porteroDeCreacion(red, ["ok"]), a, otra), pestana: almacen() }, PEDIDO)).toEqual({ tipo: "preparando" });
  });

  it("una pestaña duplicada hereda el id de la sesión, no la memoria: no toma por suya la marca que la original sigue renovando", async () => {
    expect(SIN_LATIDO_DE_UNA_RECARGA_MS).toBe(20_000);
    expect(ID_DE_ESTA_PAGINA).toMatch(/^[0-9a-f]{16}$/);
    const idDeLaSesion = "00112233aabbccdd";
    for (const [nombre, marca, frena] of [
      ["la original renovó hace 1 s", { hora: T0 - 1_000, pestana: OTRA_PAGINA }, true],
      ["la original renovó hace 15 s", { hora: T0 - 15_000, pestana: OTRA_PAGINA }, true],
      ["justo 20 s sin latido", { hora: T0 - 20_000, pestana: OTRA_PAGINA }, true],
      ["más de 20 s sin latido: una recarga de verdad", { hora: T0 - 20_001, pestana: OTRA_PAGINA }, false],
      ["la escribió esta misma página, aunque sea reciente", { hora: T0 - 1_000, pestana: ID_DE_ESTA_PAGINA }, false],
    ] as const) {
      const red = redDeMentira();
      const a = almacen();
      // La sesión copiada de la original: el mismo id de la preparación.
      const pestana = almacen();
      pestana.datos.set(claveDe("testnet", "preparando"), idDeLaSesion);
      a.datos.set(claveDe("testnet", "preparando"), JSON.stringify({ rpId: RP.rpId, id: idDeLaSesion, ...marca }));
      const autenticador = autenticadorDePrograma({ semilla: `ana-duplicada-${nombre}`, rpId: RP.rpId, origen: RP.origenes[0] as string });
      const r = await prepararAparato({ ...contexto(red, porteroDeCreacion(red, ["ok"]), a, autenticador), pestana }, PEDIDO);
      expect(r.tipo, nombre).toBe(frena ? "preparando" : "lista");
      expect(autenticador.pedidos.length, nombre).toBe(frena ? 0 : 1);
    }
    // La marca de esta misma página es suya aunque la sesión no tenga ningún id (por ejemplo, sin sessionStorage).
    const red = redDeMentira();
    const a = almacen();
    a.datos.set(claveDe("testnet", "preparando"), JSON.stringify({ rpId: RP.rpId, hora: T0 - 1_000, id: "0123456789abcdef", pestana: ID_DE_ESTA_PAGINA }));
    const autenticador = autenticadorDePrograma({ semilla: "ana-misma-pagina", rpId: RP.rpId, origen: RP.origenes[0] as string });
    expect((await prepararAparato(contexto(red, porteroDeCreacion(red, ["ok"]), a, autenticador), PEDIDO)).tipo).toBe("lista");
  });

  it("mientras prepara, el id va a la sesión de la pestaña y la marca se suelta en pagehide", async () => {
    const red = redDeMentira();
    const a = almacen();
    const pestana = almacen();
    const oyentes = new Set<() => void>();
    const ventana = { addEventListener: (_t: "pagehide", f: () => void) => void oyentes.add(f), removeEventListener: (_t: "pagehide", f: () => void) => void oyentes.delete(f) };
    const autenticador = autenticadorDePrograma({ semilla: "ana-pagehide", rpId: RP.rpId, origen: RP.origenes[0] as string });
    const en = prepararAparato({ ...contexto(red, porteroDeCreacion(red, ["ok"]), a, autenticador), pestana, ventana }, PEDIDO);
    const marca = JSON.parse(a.datos.get(claveDe("testnet", "preparando")) ?? "{}") as { id: string };
    expect(pestana.datos.get(claveDe("testnet", "preparando"))).toBe(marca.id);
    expect(oyentes.size).toBe(1);
    // La persona deja la página: la marca se suelta enseguida, sin esperar a que termine.
    for (const f of oyentes) f();
    expect(a.datos.get(claveDe("testnet", "preparando"))).toBeUndefined();
    expect((await en).tipo).toBe("lista");
    expect(oyentes.size).toBe(0);
  });

  it("la marca vale un minuto y el latido la renueva cada 15 s mientras dura, sin pisar la de otra pestaña", async () => {
    const red = redDeMentira();
    const a = almacen();
    let latido: (() => void) | null = null;
    let cada = 0;
    let parado = false;
    const reloj = { t: T0 };
    const autenticador = autenticadorDePrograma({ semilla: "ana-latido", rpId: RP.rpId, origen: RP.origenes[0] as string });
    const c: ContextoDelAparato = {
      ...contexto(red, porteroDeCreacion(red, ["ok"]), a, autenticador),
      ahora: () => reloj.t,
      latido: (fn, ms) => {
        latido = fn;
        cada = ms;
        return () => void (parado = true);
      },
    };
    const en = prepararAparato(c, PEDIDO);
    expect(cada).toBe(LATIDO_DE_LA_MARCA_MS);
    expect(LATIDO_DE_LA_MARCA_MS).toBe(15_000);
    expect(VIDA_DE_LA_MARCA_MS).toBe(60_000);
    const leer = () => JSON.parse(a.datos.get(claveDe("testnet", "preparando")) ?? "null") as { hora: number; id: string } | null;
    const propia = leer();
    reloj.t += 15_000;
    (latido as unknown as () => void)();
    expect(leer()).toEqual({ ...propia, rpId: RP.rpId, hora: T0 + 15_000 });
    // Si otra pestaña tomó la marca (viva), el latido no la pisa; si se soltó, la vuelve a escribir.
    const ajena = JSON.stringify({ rpId: RP.rpId, hora: reloj.t, id: "fedcba9876543210", pestana: OTRA_PAGINA });
    a.datos.set(claveDe("testnet", "preparando"), ajena);
    (latido as unknown as () => void)();
    expect(a.datos.get(claveDe("testnet", "preparando"))).toBe(ajena);
    a.datos.delete(claveDe("testnet", "preparando"));
    reloj.t += 15_000;
    (latido as unknown as () => void)();
    expect(leer()?.id).toBe(propia?.id);
    expect((await en).tipo).toBe("lista");
    expect(parado).toBe(true);
  });

  it("el latido deja de renovar la marca a los 3 minutos del inicio, pase lo que pase", async () => {
    expect(TOPE_DEL_LATIDO_MS).toBe(180_000);
    const red = redDeMentira();
    const a = almacen();
    let latido: (() => void) | null = null;
    let parado = false;
    const reloj = { t: T0 };
    // Una ceremonia que sigue abierta hasta que la prueba la cancela.
    let cancelar = (): void => undefined;
    const colgada: Credenciales = {
      create: () => new Promise<Credential | null>((_, rechazar) => void (cancelar = () => rechazar(new DOMException("cancelada", "NotAllowedError")))),
      get: () => Promise.reject(new Error("no")),
    };
    const autenticador = autenticadorDePrograma({ semilla: "ana-latido-tope", rpId: RP.rpId, origen: RP.origenes[0] as string });
    const c: ContextoDelAparato = {
      ...contexto(red, porteroDeCreacion(red, ["ok"]), a, autenticador),
      credenciales: colgada,
      ahora: () => reloj.t,
      latido: (fn) => {
        latido = fn;
        return () => void (parado = true);
      },
    };
    const en = prepararAparato(c, PEDIDO);
    const hora = () => (JSON.parse(a.datos.get(claveDe("testnet", "preparando")) ?? "null") as { hora: number } | null)?.hora;
    reloj.t = T0 + TOPE_DEL_LATIDO_MS - 1;
    (latido as unknown as () => void)();
    expect(hora()).toBe(T0 + TOPE_DEL_LATIDO_MS - 1);
    expect(parado).toBe(false);
    // A los 3 minutos ya no la renueva y se para: la marca vence un minuto después de su último latido.
    reloj.t = T0 + TOPE_DEL_LATIDO_MS;
    (latido as unknown as () => void)();
    expect(hora()).toBe(T0 + TOPE_DEL_LATIDO_MS - 1);
    expect(parado).toBe(true);
    cancelar();
    expect(await en).toEqual({ tipo: "no-se-registro", codigo: "cancelada" });
    expect(a.datos.get(claveDe("testnet", "preparando"))).toBeUndefined();
  });

  it("una ceremonia colgada termina en el tope duro del registro y suelta la marca", async () => {
    vi.useFakeTimers();
    try {
      const red = redDeMentira();
      const a = almacen();
      const colgada: Credenciales = { create: () => new Promise<Credential | null>(() => undefined), get: () => Promise.reject(new Error("no")) };
      const autenticador = autenticadorDePrograma({ semilla: "ana-colgada", rpId: RP.rpId, origen: RP.origenes[0] as string });
      let fin: unknown = "pendiente";
      void prepararAparato({ ...contexto(red, porteroDeCreacion(red, ["ok"]), a, autenticador), credenciales: colgada }, PEDIDO).then((r) => (fin = r));
      expect(a.datos.get(claveDe("testnet", "preparando"))).toBeDefined();
      await vi.advanceTimersByTimeAsync(120_000 + MARGEN_DEL_TOPE_DEL_REGISTRO_MS - 1);
      expect(fin).toBe("pendiente");
      await vi.advanceTimersByTimeAsync(1);
      expect(fin).toEqual({ tipo: "no-se-registro", codigo: "cancelada" });
      expect(a.datos.get(claveDe("testnet", "preparando"))).toBeUndefined();
      // Y la pestaña puede volver a preparar: no queda nada en memoria.
      expect(await prepararAparato(contexto(red, porteroDeCreacion(red, ["ok"]), a, autenticador), PEDIDO)).toMatchObject({ tipo: "lista" });
    } finally {
      vi.useRealTimers();
    }
  });

  it("después de escribir la marca se relee: si otra pestaña escribió encima, esta no sigue", async () => {
    const red = redDeMentira();
    const a = almacen();
    const pestana = almacen();
    // Otra pestaña escribe su marca justo después de esta (la última escritura gana).
    const escribirDeVerdad = a.setItem.bind(a);
    a.setItem = (k, v) => {
      escribirDeVerdad(k, v);
      if (k === claveDe("testnet", "preparando")) escribirDeVerdad(k, JSON.stringify({ rpId: RP.rpId, hora: T0, id: "fedcba9876543210", pestana: OTRA_PAGINA }));
    };
    const autenticador = autenticadorDePrograma({ semilla: "ana-carrera", rpId: RP.rpId, origen: RP.origenes[0] as string });
    expect(await prepararAparato({ ...contexto(red, porteroDeCreacion(red, ["ok"]), a, autenticador), pestana }, PEDIDO)).toEqual({ tipo: "preparando" });
    expect(autenticador.pedidos).toEqual([]);
    // La marca de la que ganó queda, y esta pestaña no se queda con un id que no es de nadie.
    expect(JSON.parse(a.datos.get(claveDe("testnet", "preparando")) ?? "{}")).toMatchObject({ id: "fedcba9876543210", pestana: OTRA_PAGINA });
    expect(pestana.datos.get(claveDe("testnet", "preparando"))).toBeUndefined();
  });

  it("si el almacén no deja escribir la marca (lleno o bloqueado), se sigue sin ella y nunca queda en preparando", async () => {
    const clave = claveDe("testnet", "preparando");
    const vieja = JSON.stringify({ rpId: RP.rpId, hora: T0 - 120_000, id: "fedcba9876543210", pestana: OTRA_PAGINA });
    for (const [nombre, antes, rota] of [
      ["sin marca, el almacén lleno", null, "escribir"],
      ["con una marca vieja de otra pestaña que no se puede pisar", vieja, "escribir"],
      ["se escribe pero no se puede volver a leer", null, "leer"],
    ] as const) {
      const red = redDeMentira();
      const a = almacen();
      if (antes) a.datos.set(clave, antes);
      const escribirDeVerdad = a.setItem.bind(a);
      const leerDeVerdad = a.getItem.bind(a);
      let escrita = false;
      a.setItem = (k, v) => {
        if (k === clave && rota === "escribir") throw new DOMException("lleno", "QuotaExceededError");
        if (k === clave) escrita = true;
        escribirDeVerdad(k, v);
      };
      a.getItem = (k) => {
        if (k === clave && rota === "leer" && escrita) throw new DOMException("bloqueado", "SecurityError");
        return leerDeVerdad(k);
      };
      const autenticador = autenticadorDePrograma({ semilla: `ana-lleno-${nombre}`, rpId: RP.rpId, origen: RP.origenes[0] as string });
      const c = contexto(red, porteroDeCreacion(red, ["ok"]), a, autenticador);
      const primero = prepararAparato(c, PEDIDO);
      expect(autenticador.pedidos.map((p) => p.que), nombre).toEqual(["create"]);
      // La promesa en memoria sigue cubriendo a esta pestaña.
      expect(await prepararAparato(c, PEDIDO), nombre).toEqual({ tipo: "preparando" });
      expect((await primero).tipo, nombre).toBe("lista");
      expect(autenticador.pedidos.map((p) => p.que), nombre).toEqual(["create"]);
    }
  });

  it("si dos pestañas pasan la marca a la vez, la que termina de registrar después no manda su passkey: queda huérfana y se avisa", async () => {
    const red = redDeMentira();
    const datos = new Map<string, string>();
    const preparando = claveDe("testnet", "preparando");
    // Las dos pestañas comparten el almacén, pero la segunda todavía no ve la marca de la primera (otro proceso).
    const vista = (sinVerLaMarca: boolean): AlmacenLocal => ({
      getItem: (k) => (sinVerLaMarca && k === preparando ? null : (datos.get(k) ?? null)),
      setItem: (k, v) => void datos.set(k, v),
      removeItem: (k) => void datos.delete(k),
    });
    // La creación de la primera espera en el portero hasta que la prueba la suelta.
    const portero = porteroDeCreacion(red, ["ok", "ok"]);
    let soltarPortero = (): void => undefined;
    const puertaDelPortero = new Promise<void>((r) => void (soltarPortero = r));
    const conPuerta = (async (entrada: RequestInfo | URL, init?: RequestInit) => {
      if (String(entrada).endsWith("/crear")) await puertaDelPortero;
      return portero.f(entrada, init);
    }) as typeof fetch;
    // El registro de la segunda termina cuando la prueba lo suelta.
    const uno = autenticadorDePrograma({ semilla: "ana-pestana-uno", rpId: RP.rpId, origen: RP.origenes[0] as string });
    const dos = autenticadorDePrograma({ semilla: "ana-pestana-dos", rpId: RP.rpId, origen: RP.origenes[0] as string });
    let soltarDos = (): void => undefined;
    const puertaDeDos = new Promise<void>((r) => void (soltarDos = r));
    const dosDemorado: Credenciales = {
      create: (o) => puertaDeDos.then(() => dos.create(o as CredentialCreationOptions)),
      get: (o) => dos.get(o as CredentialRequestOptions),
    };
    const con = (a: AlmacenLocal, credenciales: Credenciales): ContextoDelAparato => ({
      ...contexto(red, portero, almacen(), uno),
      almacen: a,
      credenciales,
      cliente: crearClientePortero({ base: BASE, fetch: conPuerta }),
    });
    const enUna = prepararAparato(con(vista(false), uno), PEDIDO);
    const enOtra = prepararAparato(con(vista(true), dosDemorado), PEDIDO);
    // Las dos registraron: la primera ya guardó su creación y espera al portero.
    await vi.waitFor(() => expect(datos.has(claveDe("testnet", "creacion"))).toBe(true));
    soltarDos();
    // Las dos tienen el mismo nombre visible: el aviso lleva cuándo se creó la sobrante y el final de su credencial.
    const finDeLaSobrante = aBase64url(dos.credencial).slice(-4);
    expect(finDeLaSobrante).not.toBe(aBase64url(uno.credencial).slice(-4));
    const aviso = { nombreVisible: "Sorteos de Ana", motivo: "otra-pestana", creada: T0, fin: finDeLaSobrante, id: `${T0}.${finDeLaSobrante}` };
    expect(await enOtra).toEqual({ tipo: "no-se-registro", codigo: "registro", huerfana: aviso });
    expect(huerfanaAnotada("testnet", vista(false), T0)).toEqual({ hora: T0, codigo: "otra-pestana", creada: T0, fin: finDeLaSobrante, sujeto: SUJETO_ANA });
    soltarPortero();
    expect((await enUna).tipo).toBe("lista");
    // Al portero llegó una sola creación, la de la primera, y ninguna cuenta de más.
    expect(portero.pedidos.filter((p) => p.ruta === "crear")).toHaveLength(1);
    expect(uno.pedidos.map((p) => p.que)).toEqual(["create"]);
    expect(dos.pedidos.map((p) => p.que)).toEqual(["create"]);
    // El próximo Preparar repite el aviso con lo mismo que la distingue, y no registra nada.
    const tres = autenticadorDePrograma({ semilla: "ana-pestana-tres", rpId: RP.rpId, origen: RP.origenes[0] as string });
    expect(await prepararAparato(con(vista(false), tres), PEDIDO)).toEqual({ tipo: "no-se-registro", codigo: "registro", huerfana: aviso });
    expect(tres.pedidos).toEqual([]);
  });

  it("una passkey que el navegador entrega después del tope del registro queda anotada (tarde), y el aviso la distingue", async () => {
    vi.useFakeTimers();
    try {
      const red = redDeMentira();
      const a = almacen();
      const autenticador = autenticadorDePrograma({ semilla: "ana-tarde", rpId: RP.rpId, origen: RP.origenes[0] as string });
      // Un navegador que no mira la señal y entrega la passkey cuando la prueba lo dice.
      let entregar = (): void => undefined;
      const tardio: Credenciales = {
        create: (o) => new Promise<Credential | null>((r) => void (entregar = () => void autenticador.create(o as CredentialCreationOptions).then(r))),
        get: () => Promise.reject(new Error("no")),
      };
      const reloj = { t: T0 };
      let fin: unknown = "pendiente";
      void prepararAparato({ ...contexto(red, porteroDeCreacion(red, ["ok"]), a, autenticador), credenciales: tardio, ahora: () => reloj.t }, PEDIDO).then((r) => (fin = r));
      await vi.advanceTimersByTimeAsync(120_000 + MARGEN_DEL_TOPE_DEL_REGISTRO_MS);
      expect(fin).toEqual({ tipo: "no-se-registro", codigo: "cancelada" });
      expect(huerfanaAnotada("testnet", a, reloj.t)).toBeNull();
      // Llega tarde: queda anotada, con cuándo se creó y el final de su credencial.
      reloj.t = T0 + 200_000;
      entregar();
      await vi.advanceTimersByTimeAsync(0);
      const finDeLaTardia = aBase64url(autenticador.credencial).slice(-4);
      expect(huerfanaAnotada("testnet", a, reloj.t)).toEqual({ hora: T0 + 200_000, codigo: "tarde", creada: T0 + 200_000, fin: finDeLaTardia, sujeto: SUJETO_ANA });
      // El próximo Preparar la avisa con lo que la distingue, y no registra nada hasta el aviso.
      const otro = autenticadorDePrograma({ semilla: "ana-despues-de-la-tardia", rpId: RP.rpId, origen: RP.origenes[0] as string });
      expect(await prepararAparato({ ...contexto(red, porteroDeCreacion(red, ["ok"]), a, otro), ahora: () => reloj.t }, PEDIDO)).toEqual({
        tipo: "no-se-registro",
        codigo: "registro",
        huerfana: { nombreVisible: "Sorteos de Ana", motivo: "tarde", creada: T0 + 200_000, fin: finDeLaTardia, id: `${T0 + 200_000}.${finDeLaTardia}` },
      });
      expect(otro.pedidos).toEqual([]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("con una creación a medias guardada, Preparar la sigue aunque otra pestaña haya dejado su marca", async () => {
    const red = redDeMentira();
    const portero = porteroDeCreacion(red, ["corte-despues"]);
    const a = almacen();
    const autenticador = autenticadorDePrograma({ semilla: "ana-pendiente-marca", rpId: RP.rpId, origen: RP.origenes[0] as string });
    await prepararAparato(contexto(red, portero, a, autenticador), PEDIDO);
    expect(creacionGuardada("testnet", a, T0)).not.toBeNull();
    a.datos.set(claveDe("testnet", "preparando"), JSON.stringify({ rpId: RP.rpId, hora: T0, id: "fedcba9876543210", pestana: OTRA_PAGINA }));
    const r = await prepararAparato(contexto(red, portero, a, autenticador), { ...PEDIDO, sesion: SESION });
    expect(r.tipo).toBe("lista");
    expect(autenticador.pedidos.map((p) => p.que)).toEqual(["create"]);
  });

  it("lo que el registro excluye: las activas y las que se están creando, de este RP ID", () => {
    const fila = (credentialId: string, estado: LlaveDeEstado["estado"], rpId = RP.rpId): LlaveDeEstado => ({ credentialId, cuenta: C_CREANDO, publicKey: "p", rpId, estado, etiqueta: "celular", creada: T0, nacimiento: null });
    const llaves = [fila("a", "activa"), fila("b", "creando"), fila("c", "perdida"), fila("d", "rechazada"), fila("e", "alterada"), fila("f", "activa", "tinkazo.app"), fila("a", "activa")];
    expect(credencialesQueExcluir(llaves, RP.rpId)).toEqual(["a", "b"]);
  });

  it("una cuenta que nació con dos reglas no se siembra", async () => {
    const autenticador = autenticadorDePrograma({ semilla: "ana", rpId: RP.rpId, origen: RP.origenes[0] as string });
    const red = redDeMentira();
    const portero = porteroDeCreacion(red, ["ok"]);
    // La red dice dos reglas para la cuenta que va a nacer.
    const original = red.cuentas.set.bind(red.cuentas);
    red.cuentas.set = (k, v) => original(k, { ...v, cantidad: "AAAAAwAAAAI=" });
    const a = almacen();
    expect(await prepararAparato(contexto(red, portero, a, autenticador), PEDIDO)).toEqual({ tipo: "alterada", motivo: "otra-regla" });
    expect(cuentasDelAparato("testnet", a)).toEqual([]);
  });

  it("un desbloqueo cancelado o un aparato que ya tiene la passkey no mandan nada", async () => {
    const red = redDeMentira();
    for (const [falla, tipo] of [
      ["NotAllowedError", { tipo: "no-se-registro", codigo: "cancelada" }],
      ["InvalidStateError", { tipo: "ya-tiene" }],
    ] as const) {
      const autenticador = autenticadorDePrograma({ semilla: "ana", rpId: RP.rpId, origen: RP.origenes[0] as string, falla: { create: falla } });
      const portero = porteroDeCreacion(red, ["ok"]);
      expect(await prepararAparato(contexto(red, portero, almacen(), autenticador), PEDIDO)).toEqual(tipo);
      expect(portero.pedidos).toEqual([]);
    }
  });
});

describe("usar la passkey que el aparato ya tiene (P2b)", () => {
  const conCuenta = (semilla: string, firmaMala = false) => {
    const autenticador = autenticadorDePrograma({ semilla, rpId: RP.rpId, origen: RP.origenes[0] as string, firmaMala });
    const nacida = cuentaNacida(fila, autenticador.llave, autenticador.credencial);
    const red = redDeMentira([nacida]);
    const llave: LlaveDeEstado = {
      credentialId: aBase64url(autenticador.credencial),
      cuenta: nacida.cuenta,
      publicKey: aBase64url(autenticador.llave),
      rpId: RP.rpId,
      estado: "activa",
      etiqueta: "compu",
      creada: T0,
      nacimiento: { hash: nacida.hash, hashInterno: nacida.hashInterno, ledger: nacida.ledger, sobre: nacida.sobre },
    };
    return { autenticador, red, llave };
  };

  it("un desbloqueo verificado en la página alcanza para sembrar su cuenta", async () => {
    const { autenticador, red, llave } = conCuenta("beto");
    const a = almacen();
    const r = await usarLlaveExistente(contexto(red, porteroDeCreacion(red, []), a, autenticador), [llave]);
    expect(r).toMatchObject({ tipo: "lista", cuenta: { cuenta: llave.cuenta, etiqueta: "compu" } });
    expect(autenticador.pedidos.map((p) => p.que)).toEqual(["get"]);
    expect(cuentasDelAparato("testnet", a).map((c) => c.cuenta)).toEqual([llave.cuenta]);
  });

  it("una firma que no verifica contra la llave del portero no siembra nada", async () => {
    const { autenticador, red, llave } = conCuenta("beto", true);
    const a = almacen();
    expect(await usarLlaveExistente(contexto(red, porteroDeCreacion(red, []), a, autenticador), [llave])).toEqual({ tipo: "no-se-comprobo", motivo: "firma-no-verifica" });
    expect(cuentasDelAparato("testnet", a)).toEqual([]);
  });

  it("solo se ofrecen las activas de este RP ID con nacimiento", async () => {
    const { autenticador, red, llave } = conCuenta("beto");
    const r = await usarLlaveExistente(contexto(red, porteroDeCreacion(red, []), almacen(), autenticador), [{ ...llave, estado: "perdida" }, { ...llave, rpId: "tinkazo.app" }]);
    expect(r).toEqual({ tipo: "no-se-registro", codigo: "otra-credencial" });
    expect(autenticador.pedidos).toEqual([]);
  });
});

describe("preparar con la sesión recién hecha (ingreso propio, #557)", () => {
  /** El portero de crear, con lo que llega en la cabecera de cada pedido. */
  function conCabeceras(portero: ReturnType<typeof porteroDeCreacion>, sesionVieja = false) {
    const cabeceras: Array<Record<string, string>> = [];
    const f = (async (entrada: RequestInfo | URL, init?: RequestInit) => {
      cabeceras.push({ ...((init?.headers as Record<string, string> | undefined) ?? {}) });
      if (sesionVieja && String(entrada).endsWith("/crear")) return new Response(JSON.stringify({ motivo: "sesion", razon: "vieja" }), { status: 401 });
      return portero.f(entrada, init);
    }) as typeof fetch;
    return { f, cabeceras };
  }
  const CON_SESION = { token: "", sesion: SESION, sujeto: SUJETO_ANA, nombreVisible: "Sorteos de Ana", etiqueta: "celular" as const, excluir: [] };

  it("con la bandera, crear va sin token y con la sesión en la cabecera, y la cuenta queda sembrada", async () => {
    vi.stubEnv("VITE_INGRESO_PROPIO", "1");
    try {
      const autenticador = autenticadorDePrograma({ semilla: "ana-sesion", rpId: RP.rpId, origen: RP.origenes[0] as string });
      const red = redDeMentira();
      const portero = porteroDeCreacion(red, ["ok"]);
      const espia = conCabeceras(portero);
      const a = almacen();
      const c = { ...contexto(red, portero, a, autenticador), cliente: crearClientePortero({ base: BASE, fetch: espia.f }) };
      const r = await prepararAparato(c, CON_SESION);
      expect(r.tipo).toBe("lista");
      const crear = portero.pedidos.find((p) => p.ruta === "crear");
      expect(JSON.parse(crear?.cuerpo ?? "{}")).not.toHaveProperty("token");
      expect(espia.cabeceras[0]?.Authorization).toBe(`Bearer ${SESION}`);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("sin la bandera, un pedido sin token no crea nada, como siempre", async () => {
    vi.stubEnv("VITE_INGRESO_PROPIO", "");
    try {
      const autenticador = autenticadorDePrograma({ semilla: "ana-sin", rpId: RP.rpId, origen: RP.origenes[0] as string });
      const red = redDeMentira();
      const portero = porteroDeCreacion(red, ["ok"]);
      const r = await prepararAparato(contexto(red, portero, almacen(), autenticador), CON_SESION);
      expect(r).toMatchObject({ tipo: "rechazada", motivo: "token" });
      expect(portero.pedidos).toEqual([]);
      expect(autenticador.pedidos).toEqual([]);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("al volver a la página con una creación a medias hecha con la sesión, se sigue con la sesión", async () => {
    vi.stubEnv("VITE_INGRESO_PROPIO", "1");
    try {
      const autenticador = autenticadorDePrograma({ semilla: "ana-recarga", rpId: RP.rpId, origen: RP.origenes[0] as string });
      const red = redDeMentira();
      const portero = porteroDeCreacion(red, ["interno", "ok"]);
      const espia = conCabeceras(portero);
      const a = almacen();
      const c = { ...contexto(red, portero, a, autenticador), cliente: crearClientePortero({ base: BASE, fetch: espia.f }), persona: () => `tk:${SUJETO_ANA}` };
      // El primer crear con la sesión no llegó bien: la creación queda guardada, sin token.
      expect((await prepararAparato(c, CON_SESION)).tipo).toBe("incierta");
      const guardada = creacionGuardada("testnet", a, T0);
      expect(guardada).not.toBeNull();
      // Al volver (Probar de nuevo, o la página recargada), se sigue con la sesión de 30 días: el servicio decide si la acepta.
      const creacion = creacionDeLaGuardada(guardada as NonNullable<typeof guardada>);
      expect(creacion).not.toBeNull();
      const r = await seguirCreacion(c, creacion as NonNullable<typeof creacion>, SESION);
      expect(r.tipo).toBe("lista");
      const crear = portero.pedidos.filter((p) => p.ruta === "crear");
      expect(crear).toHaveLength(2);
      expect(JSON.parse(crear[1]?.cuerpo ?? "{}")).not.toHaveProperty("token");
      expect(espia.cabeceras.filter((x) => x.Authorization === `Bearer ${SESION}`).length).toBeGreaterThanOrEqual(2);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("con un Google que abre la cuenta de un correo, la creación a medias hecha con la sesión sigue con ese Google: no registra otra passkey (#854)", async () => {
    vi.stubEnv("VITE_INGRESO_PROPIO", "1");
    try {
      for (const unida of [true, false]) {
        const autenticador = autenticadorDePrograma({ semilla: "ana-unida", rpId: RP.rpId, origen: RP.origenes[0] as string });
        const red = redDeMentira();
        const portero = porteroDeCreacion(red, ["interno", "ok"]);
        const espia = conCabeceras(portero);
        const a = almacen();
        const c = { ...contexto(red, portero, a, autenticador), cliente: crearClientePortero({ base: BASE, fetch: espia.f }) };
        // El sujeto de la sesión es el de la cuenta del correo, no el de su Google.
        const DE_LA_CUENTA = "c".repeat(64);
        if (unida) anotarUnida("testnet", SUJETO_ANA, DE_LA_CUENTA, a);
        expect((await prepararAparato(c, { ...CON_SESION, sujeto: DE_LA_CUENTA })).tipo).toBe("incierta");
        expect(creacionGuardada("testnet", a, T0)?.sujeto).toBe(DE_LA_CUENTA);
        expect((await prepararAparato(c, { ...PEDIDO, sesion: SESION })).tipo).toBe("lista");
        expect(autenticador.pedidos.filter((p) => p.que === "create"), String(unida)).toHaveLength(unida ? 1 : 2);
      }
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("si ese Google ya no abre la cuenta de un correo, se borra la marca y la creación queda a su nombre: unido a otra, sigue con la misma passkey (#854)", async () => {
    vi.stubEnv("VITE_INGRESO_PROPIO", "1");
    try {
      const autenticador = autenticadorDePrograma({ semilla: "ana-suelta", rpId: RP.rpId, origen: RP.origenes[0] as string });
      const red = redDeMentira();
      const portero = porteroDeCreacion(red, ["falta-codigo", "ok"]);
      const a = almacen();
      const c = contexto(red, portero, a, autenticador);
      const [ANTES, DESPUES] = ["c".repeat(64), "d".repeat(64)] as [string, string];
      anotarUnida("testnet", SUJETO_ANA, ANTES, a);
      expect(await prepararAparato(c, PEDIDO)).toMatchObject({ tipo: "rechazada", motivo: "falta-codigo" });
      expect(sujetoDeLaCuenta("testnet", SUJETO_ANA, a)).toBe(SUJETO_ANA);
      expect(creacionGuardada("testnet", a, T0)?.sujeto).toBe(SUJETO_ANA);
      anotarUnida("testnet", SUJETO_ANA, DESPUES, a);
      expect((await prepararAparato(c, { ...PEDIDO, sesion: SESION })).tipo).toBe("lista");
      expect(autenticador.pedidos.filter((p) => p.que === "create")).toHaveLength(1);
      expect(huerfanasAnotadas("testnet", a)).toEqual([]);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("si la sesión ya no sirve para crear, el mismo par queda guardado y pide confirmar con Google", async () => {
    vi.stubEnv("VITE_INGRESO_PROPIO", "piloto");
    try {
      const autenticador = autenticadorDePrograma({ semilla: "ana-vieja", rpId: RP.rpId, origen: RP.origenes[0] as string });
      const red = redDeMentira();
      const portero = porteroDeCreacion(red, ["ok"]);
      const espia = conCabeceras(portero, true);
      const a = almacen();
      const c = { ...contexto(red, portero, a, autenticador), cliente: crearClientePortero({ base: BASE, fetch: espia.f }) };
      const r = await prepararAparato(c, CON_SESION);
      expect(r).toMatchObject({ tipo: "incierta", salida: "entrar", falta: "token" });
      if (r.tipo !== "incierta") return;
      expect(r.creacion.token).toBeNull();
      expect(r.creacion.guardada.sujeto).toBe(SUJETO_ANA);
      expect(creacionGuardada("testnet", a, T0)?.credentialId).toBe(r.creacion.guardada.credentialId);
    } finally {
      vi.unstubAllEnvs();
    }
  });
});
