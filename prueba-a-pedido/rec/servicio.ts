// El portero entero (el Worker y su objeto, con su SQL) en Node, para los recorridos. Didit: el de mentira de las pruebas, o el de verdad en su parte de prueba.
import { emitirSesion } from "../../workers/patrocinio/src/llave/sesion";
import { sqlDePrueba } from "../../workers/patrocinio/src/sqlite-prueba";
import { CLAVE, FLUJO, SECRETO_DEL_AVISO, diditDeMentira } from "../../workers/patrocinio/src/identidad/didit-prueba";
import { olvidarNombres } from "../../workers/patrocinio/src/identidad/index-identidad";
import { firmarVale } from "../../workers/patrocinio/src/identidad/vale-ipv4";
import trabajador, { Patrocinio } from "../../workers/patrocinio/src/index";
import { Keypair } from "@stellar/stellar-sdk/base";

export { firmarVale };
export const SECRETO_VALE = "v".repeat(32), SESION_SECRETO = "s".repeat(32), ADMIN = "o".repeat(40);

export function montar({ clave = CLAVE, flujo = FLUJO, aviso = SECRETO_DEL_AVISO, real = false, sitio = "http://localhost:4173" }: { clave?: string; flujo?: string; aviso?: string; real?: boolean; sitio?: string } = {}) {
  const sql = sqlDePrueba(), didit = diditDeMentira(), lineas: string[] = [], deVerdad = globalThis.fetch;
  const SORTEADORA = Keypair.random();
  const env: Record<string, unknown> = {
    RED: "testnet", LLAVE: "1", LLAVE_PRUEBA: "1", GOOGLE_CLIENT_ID: "prueba.tinkazo.invalid", LLAVE_RP_ID: "localhost", LLAVE_ORIGENES: sitio, CUENTA_DESPLEGADOR: Keypair.random().publicKey(),
    CUENTAS_SELLADORAS: `${Keypair.random().publicKey()},${Keypair.random().publicKey()}`, SORTEO_SERVIDOR: "1", CUENTA_SORTEADORA: SORTEADORA.publicKey(), CLAVE_SORTEADORA: SORTEADORA.secret(), SESION_SECRETO,
    PERSONA_SECRETO_V1: "p".repeat(32), CORREO_SECRETO_V1: "c".repeat(32), CLAVE_DESPLEGADOR: Keypair.random().secret(), CLAVE_SELLADORAS: Keypair.random().secret(),
    IDENTIDAD: "1", IDENTIDAD_TOPE_MES: "1000", IDENTIDAD_VALE_SECRETO: SECRETO_VALE, DIDIT_CLAVE: clave, DIDIT_AVISO_SECRETO: aviso, DIDIT_FLUJO: flujo, ADMIN_TOKEN: ADMIN,
  };
  let alarma: number | null = null;
  const ctx = { storage: { sql: { exec: (q: string, ...a: unknown[]) => sql.exec(q, ...(a as never[])) }, transactionSync: <R>(fn: () => R): R => sql.transaccion(fn), getAlarm: async () => alarma, setAlarm: async (ms: number) => void (alarma = ms) }, blockConcurrencyWhile: async (f: () => Promise<unknown>) => f() };
  const objeto = new Patrocinio(ctx as never, env as never);
  env.PATROCINIO = { idFromName: (n: string) => n, get: () => objeto };
  const log = console.log, anotar = (l: unknown) => void lineas.push(String(l));
  /** Lo que sale a la red desde el servicio. */
  const afuera = async (u: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const url = new URL(u instanceof Request ? u.url : String(u));
    if (url.host !== "verification.didit.me") throw new TypeError(`sin salida: ${url.host}`);
    return real ? deVerdad(url, init) : didit.atender(url, init);
  };
  // Fijo mientras dure: lo que el servicio deja para después también pasa por acá, y nada de un ensayo con el de mentira sale a la red.
  globalThis.fetch = (async (u: string | URL | Request, init?: RequestInit) => (new URL(u instanceof Request ? u.url : String(u)).host === "verification.didit.me" ? afuera(u, init) : deVerdad(u, init))) as typeof fetch;
  async function mandar(ruta: string, init: RequestInit & { ip?: string } = {}) {
    const pendientes: Promise<unknown>[] = [], cabeceras = new Headers(init.headers);
    if (!cabeceras.has("CF-Connecting-IP")) cabeceras.set("CF-Connecting-IP", init.ip ?? "190.1.1.1");
    console.log = anotar;
    try {
      const r = await trabajador.fetch(new Request(`http://127.0.0.1:8794${ruta}`, { ...init, headers: cabeceras }), env as never, { waitUntil: (p: Promise<unknown>) => void pendientes.push(p) } as never);
      const texto = await r.text();
      await Promise.all(pendientes.map((p) => p.catch(() => undefined)));
      return { estado: r.status, cabeceras: [...r.headers] as [string, string][], texto };
    } finally {
      console.log = log;
    }
  }
  return {
    sql, env, didit, lineas, mandar, olvidarNombres, sitio,
    alarma: () => alarma,
    async suena() { alarma = null; console.log = anotar; try { await objeto.alarm(); } finally { console.log = log; } },
    async persona(letra: string) {
      const id = `v1:${letra.repeat(64)}`, ahora = Date.now();
      sql.exec("INSERT OR IGNORE INTO personas (persona, huella_correo, creada, ultimo) VALUES (?, ?, ?, ?)", id, null as never, ahora, ahora);
      const { sesion, vence } = await emitirSesion(id, ahora, SESION_SECRETO);
      return { id, sesion, vence, sujeto: letra.repeat(64) };
    },
    /** Esa cuenta es de esa persona. */
    deEsaPersona: (cuenta: string, persona: string) => sql.exec("INSERT INTO cuentas_llave (credencial, cuenta, persona, pub, rp_id, estado, creada, actualizada) VALUES (?, ?, ?, 'pub', 'localhost', 'activa', 1, 1)", `cr-${cuenta}`, cuenta, persona),
  };
}
