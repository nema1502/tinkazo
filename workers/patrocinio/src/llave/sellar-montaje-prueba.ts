/**
 * El montaje de las pruebas del sello con la llave: el objeto con su contexto de sellar, sin red (la red de mentira de
 * `sellar-prueba.ts`, las selladoras, la reserva y el sobre de verdad), y lo que las pruebas usan para armar pedidos y mirar lo
 * que quedó. No entra en el Worker: solo lo importan las pruebas.
 */
import { Keypair, hash } from "@stellar/stellar-sdk/base";
import { expect, vi } from "vitest";
import { type PedidoPermiso, type PedidoSellar, aBase64url, problemaDeRespuesta } from "../../../../src/llave/contrato-portero";
import { type DatosDelSello, rondaDelSello } from "../../../../src/llave/entrada";
import { leerConfig } from "../config";
import { Cupos, type Sql } from "../cupos";
import { envolverConPatrocinadora, firmanteDe } from "../servicio";
import { sqlDePrueba } from "../sqlite-prueba";
import { FrenoDeSellar } from "./freno-por-hora";
import { type ContextoLlave, atenderLlaveEnElObjeto } from "./index-llave";
import { type ComoFirma, type PasskeyDePrueba, RedDeSellarFalsa, SITIO, cuentaEnLaRed, pedidoDeSello } from "./sellar-prueba";
import { terminarSellos } from "./sellar";
import { GrupoDeSelladoras, asegurarSelladoras } from "./selladoras";
import { crearTablasDeLlave } from "./tablas-llave";

export const SELLADORA_1 = Keypair.random().publicKey();
export const SELLADORA_2 = Keypair.random().publicKey();
export const LLAVE_SELLADORAS = Keypair.random();
export const PATROCINADORA = Keypair.random();
export const LLAVE_DEL_WORKER = Keypair.random();
const DESPLEGADOR = Keypair.random();
/** La sorteadora de la corrida local, con su semilla: sin ella la llave no prende. */
const SORTEADORA_DE_PRUEBA = Keypair.random();
export const ENV_DE_SELLAR = {
  RED: "testnet",
  LLAVE: "1",
  LLAVE_PRUEBA: "1",
  GOOGLE_CLIENT_ID: "prueba.tinkazo.invalid",
  LLAVE_RP_ID: "localhost",
  LLAVE_ORIGENES: SITIO,
  CUENTA_DESPLEGADOR: DESPLEGADOR.publicKey(),
  CUENTAS_SELLADORAS: `${SELLADORA_1},${SELLADORA_2}`,
  SORTEO_SERVIDOR: "1",
  CUENTA_SORTEADORA: SORTEADORA_DE_PRUEBA.publicKey(),
  CLAVE_SORTEADORA: SORTEADORA_DE_PRUEBA.secret(),
  SESION_SECRETO: "s".repeat(32),
  PERSONA_SECRETO_V1: "p".repeat(32),
  CORREO_SECRETO_V1: "c".repeat(32),
  CLAVE_DESPLEGADOR: DESPLEGADOR.secret(),
  CLAVE_SELLADORAS: LLAVE_SELLADORAS.secret(),
};
export const T = Date.UTC(2026, 11, 9, 12, 0, 0);
export const DIA = 86_400_000;
export const ANA = `v1:${"a".repeat(64)}`;
export const BETO = `v1:${"b".repeat(64)}`;
const texto = new TextEncoder();

/** El objeto con su contexto de sellar, sin red. Lo usan también las otras pruebas del sello. */
export async function montarSello(o: { selladoras?: string[]; sql?: Sql & { db?: unknown }; permiso?: boolean } = {}) {
  vi.setSystemTime(T);
  const sql = o.sql ?? sqlDePrueba();
  const tablas = crearTablasDeLlave(sql);
  const cupos = new Cupos(sql);
  const cfg = leerConfig({ ...ENV_DE_SELLAR, ...(o.permiso ? { LLAVE_PERMISO: "1" } : {}) } as never);
  expect(cfg.llave.activa).toBe(true);
  let ahora = T;
  const reloj = () => ahora;
  const red = new RedDeSellarFalsa(Math.floor(T / 1000));
  const cuentasDeSellar = o.selladoras ?? [SELLADORA_1, SELLADORA_2];
  asegurarSelladoras(sql, cuentasDeSellar, T);
  const llaveSelladoras = await firmanteDe(LLAVE_SELLADORAS.secret());
  const armarGrupo = () => new GrupoDeSelladoras({ cuentas: cuentasDeSellar, firmante: llaveSelladoras, sql, reloj });
  const firmante = await firmanteDe(LLAVE_DEL_WORKER.secret());
  const eventos: Array<[string, Record<string, string | number> | undefined]> = [];
  let enElAire = 0;
  const registrar = (evento: string, datos?: Record<string, string | number>) => eventos.push([evento, datos]);
  const contexto: ContextoLlave = {
    sql,
    tablas,
    cfg,
    reloj,
    cupos,
    claves: { sesion: ENV_DE_SELLAR.SESION_SECRETO, persona: ENV_DE_SELLAR.PERSONA_SECRETO_V1, correo: ENV_DE_SELLAR.CORREO_SECRETO_V1 },
    registrar,
    sellar: {
      red,
      selladoras: armarGrupo(),
      freno: new FrenoDeSellar(),
      envolver: (x) => envolverConPatrocinadora(x, { cuentaPatrocinadora: PATROCINADORA.publicKey(), firmante, inclusionBump: cfg.inclusionBump, passphrase: cfg.passphrase }),
      alQuedarEnElAire: () => {
        enElAire++;
      },
      // Las esperas no esperan de verdad: solo ceden el turno. El reloj lo corre cada prueba (`correr`): así una espera de
      // fondo nunca adelanta la hora de lo que la prueba mira después.
      esperar: async () => {
        await new Promise((r) => setTimeout(r, 0));
      },
    },
  };
  const deps = contexto.sellar as NonNullable<ContextoLlave["sellar"]>;
  const llamar = async (pedido: PedidoSellar, sesion: string | null = null) => {
    const r = await atenderLlaveEnElObjeto({ ruta: "sellar", pedido, sesion, anfitrion: "127.0.0.1", ip: "10.0.0.1" }, contexto);
    expect(problemaDeRespuesta("sellar", r.estado, r.cuerpo), `${r.estado} ${JSON.stringify(r.cuerpo)}`).toBeNull();
    return r;
  };
  /** Abrir o renovar el permiso por horas (ruta 15). */
  const permiso = async (pedido: PedidoPermiso, sesion: string | null, ip = "10.0.0.1") => {
    const r = await atenderLlaveEnElObjeto({ ruta: "permiso", pedido, sesion, anfitrion: "127.0.0.1", ip }, contexto);
    expect(problemaDeRespuesta("permiso", r.estado, r.cuerpo), `${r.estado} ${JSON.stringify(r.cuerpo)}`).toBeNull();
    return r;
  };
  const consultar = async (cuenta: string, nonce: string) => {
    const r = await atenderLlaveEnElObjeto({ ruta: "sello", pedido: { cuenta, nonce }, sesion: null, anfitrion: "127.0.0.1", ip: "10.0.0.1" }, contexto);
    expect(problemaDeRespuesta("sello", r.estado, r.cuerpo), `${r.estado} ${JSON.stringify(r.cuerpo)}`).toBeNull();
    return r;
  };
  /** Una cuenta de la persona, en la base y en la red, con su passkey. */
  const cuentaDe = (p: PasskeyDePrueba, persona: string, estado = "activa") => {
    const { cuenta, red: enRed } = cuentaEnLaRed(p);
    red.cuentas.set(cuenta, enRed);
    sql.exec(
      "INSERT INTO cuentas_llave (credencial, cuenta, persona, pub, rp_id, estado, gastada, creada, actualizada) VALUES (?, ?, ?, ?, 'localhost', ?, 1, ?, ?)",
      aBase64url(p.credencial),
      cuenta,
      persona,
      aBase64url(p.llave),
      estado,
      T - DIA,
      T - DIA,
    );
    sql.exec("INSERT OR IGNORE INTO personas (persona, huella_correo, creada, ultimo, sesion_desde, bloqueada) VALUES (?, NULL, ?, ?, 0, 0)", persona, T - DIA, T - DIA);
    return cuenta;
  };
  const darSorteos = (persona: string, sorteos = 3, ref = `llave-gratis:${persona}`) => cupos.otorgar({ usuario: persona, cuenta: null, origen: "gratis", ref, sorteos, dias: 30, pagador: "portero" }, ahora);
  const quedan = (persona: string) => cupos.quedan({ usuario: persona }, ahora, "portero").quedan;
  const datos = (d: Partial<Omit<DatosDelSello, "cuenta">> = {}): Omit<DatosDelSello, "cuenta"> => ({ huella: hash(texto.encode("la lista")), cantidad: 10, ganadores: 2, ronda: rondaDelSello(ahora, 90), meta: "Sorteo", ...d });
  const pedido = (p: PasskeyDePrueba, cuenta: string, x: { nonce?: bigint; vence?: number; datos?: Partial<Omit<DatosDelSello, "cuenta">>; firma?: ComoFirma } = {}) =>
    pedidoDeSello(p, cuenta, datos(x.datos), x.nonce ?? 42n, x.vence ?? red.ledger + 60, x.firma);
  const cuerpo = (x: { cuenta: string; func: string; auth: string }): PedidoSellar => ({ cuenta: x.cuenta, func: x.func, auth: x.auth });
  const filas = () => sql.exec("SELECT * FROM sellos_llave ORDER BY creado, nonce").toArray();
  const cuantos = (tabla: string, donde = "1 = 1") => Number(sql.exec(`SELECT COUNT(*) AS n FROM ${tabla} WHERE ${donde}`).toArray()[0]?.n);
  /** Una vuelta de la alarma, con los turnos del grupo de ahora: la memoria que comparte con la ruta. */
  const terminar = (x: { presupuestoMs?: number } = {}) => terminarSellos({ sql, cupos, red, reloj, registrar, turnos: deps.selladoras.turnos, ...x });
  /** Espera a que las esperas de fondo terminen y suelten sus selladoras. */
  const libres = () => Promise.all(deps.selladoras.selladoras.map((s) => s.libre()));
  return {
    sql,
    cupos,
    cfg,
    red,
    contexto,
    deps,
    eventos,
    llamar,
    permiso,
    consultar,
    cuentaDe,
    darSorteos,
    quedan,
    datos,
    pedido,
    cuerpo,
    filas,
    cuantos,
    terminar,
    libres,
    /** Un objeto que se reinició: las selladoras nuevas, sin nada en la memoria. */
    reiniciar: () => {
      deps.selladoras = armarGrupo();
      deps.freno = new FrenoDeSellar();
    },
    enElAire: () => enElAire,
    correr: (ms: number) => {
      ahora += ms;
      vi.setSystemTime(ahora);
    },
    ahora: () => ahora,
  };
}
