/**
 * Lo que comparten las pruebas de los eventos del contrato v3: una red de mentira que cierra lo que se manda, el servicio en las dos
 * redes y las llamadas, armadas con el mismo código que usa la aplicación. No entra en el Worker.
 */
import { Keypair, Networks } from "@stellar/stellar-sdk/base";
import { argumentosDe, type Apertura, type Llamada, type Sello } from "../../../src/stellar/v3/argumentos";
import { eventId } from "../../../src/protocol/v3/direccion";
import { armar, conRecursos, type Variante } from "./armar";
import { leerConfig } from "./config";
import { Cupos } from "./cupos";
import type { DeclaracionDeEvento } from "./eventos-v3";
import type { Planes } from "./plan";
import type { Consulta, Envio, Red, Simulacion } from "./red";
import { ESPERA_RECONCILIAR_MS, Portero, firmanteDe } from "./servicio";
import { sqlDePrueba } from "./sqlite-prueba";

/** Inventado: 32 bytes en cero, nunca un contrato real. */
export const CONTRATO_V3 = "CAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABSC4";
const CEROS = "00".repeat(32);

/** Lo que cobra cada transacción en la red de mentira, y lo que simula. */
export const COBRA = 60_000;
class RedDeMentira implements Red {
  simulacion: Simulacion = { ok: true, minResourceFee: 40_000 };
  envio: Envio = { status: "PENDING" };
  /** Lo que la red va a decir de lo que se mande de acá en más. */
  cierra: Consulta["status"] = "SUCCESS";
  cobra = COBRA;
  readonly vistas = new Map<string, Consulta>();
  simuladas = 0;
  enviadas = 0;
  /** Se llama mientras se simula: ahí es donde otro pedido se puede meter en el medio. */
  alSimular: () => Promise<void> = async () => {};
  async simular(x: string): Promise<Simulacion> {
    this.simuladas++;
    await this.alSimular();
    return conRecursos(this.simulacion, x);
  }
  async leerCuenta(): Promise<null> {
    return null;
  }
  async enviar(): Promise<Envio> {
    this.enviadas++;
    return this.envio;
  }
  async consultar(hash: string): Promise<Consulta> {
    return this.vistas.get(hash) ?? { status: "NOT_FOUND" };
  }
}

export type Pedido = Awaited<ReturnType<Portero["procesar"]>> & { hash: string };

export async function mesa(red: "testnet" | "mainnet" = "mainnet", env: Parameters<typeof leerConfig>[0] = {}, planes: Planes | null = null) {
  const sql = sqlDePrueba();
  const m = { ahora: Date.now(), red: new RedDeMentira(), sql, cupos: new Cupos(sql), anotado: [] as string[] };
  const prendido = env.CONTRATO_V3 !== "0";
  const cfg = {
    ...leerConfig({ RED: red, CONTRATO_V3: "1", MAX_SELLOS_MES: "100", ...(red === "mainnet" ? { ALTAS: "1" } : { CONTRATO_V3_PRUEBA: CONTRATO_V3 }), ...env }),
    // En la red principal, el contrato y la frase de la prueba: así firman las llaves de prueba.
    ...(red === "mainnet" ? { contratoV3: prendido ? CONTRATO_V3 : null, passphrase: Networks.TESTNET } : {}),
  };
  const portero = new Portero(cfg, m.cupos, m.red, await firmanteDe(Keypair.random().secret()), Keypair.random().publicKey(), () => m.ahora, () => {}, (e) => void m.anotado.push(e), planes);

  /** Una cuenta que entró por la app, con sus sorteos oficiales en la red principal. */
  function admitida(sorteos = 1, dias = 60): Keypair {
    const k = Keypair.random();
    const cuenta = k.publicKey();
    if (red === "testnet") cfg.prueba.add(cuenta);
    else {
      m.cupos.admitir(cuenta, "cupon", m.ahora);
      if (sorteos) m.cupos.otorgar({ usuario: `u-${cuenta}`, cuenta, origen: "cupon", ref: `cupon:h:${cuenta}`, sorteos, dias }, m.ahora);
    }
    return k;
  }

  const hora = () => Math.floor(m.ahora / 1000);
  const llamar = async (k: Keypair, llamada: Llamada, declara?: DeclaracionDeEvento, v: Partial<Variante> = {}): Promise<Pedido> => {
    // La hora real y la de la prueba pueden estar lejos: la ventana se cuenta desde la de la prueba.
    const ventanaS = hora() - Math.floor(Date.now() / 1000) + 240;
    // Declara lo que dice la simulación, como la arma la aplicación, con un cuarto más.
    const { simulacion } = m.red;
    const resourceFee = simulacion.ok ? simulacion.minResourceFee * 1.25 : 50_000;
    const t = armar({ contrato: CONTRATO_V3, firmante: k, resourceFee, metodo: llamada.metodo, args: argumentosDe(llamada) as never, ventanaS, ...v });
    const res = await portero.procesar(t.xdr, declara);
    if (res.estado === 200 && res.cuerpo.status === "PENDING") m.red.vistas.set(t.hash, { status: m.red.cierra, feeCharged: m.red.cobra });
    return { ...res, hash: t.hash };
  };
  /** Pasa el tiempo y corre la alarma: se cierra lo que quedó en el aire. */
  const cerrarTodo = async () => {
    m.ahora += ESPERA_RECONCILIAR_MS + 1_000;
    await portero.reconciliar();
  };

  let claves = 0;
  function noche(k: Keypair, o: Partial<Apertura> = {}) {
    const clave = (++claves).toString(16).padStart(64, "0");
    const id = eventId(k.publicKey(), clave, false);
    const tanda = (prizes: number, alternates = 0) => ({
      addCount: 40,
      addHash: "11".repeat(32),
      retire: [],
      absent: [],
      prizes,
      alternates,
      pool: "remaining" as const,
      when: { now: 45 },
      program: "22".repeat(32),
      meta: "",
    });
    const apertura = (prizes: number, alternates: number, mas: Partial<Apertura>): Llamada => ({
      metodo: "open",
      args: { organizer: k.publicKey(), key: clave, devices: [], flags: 0, maxBatches: 0, notBefore: 0n, endsAt: BigInt(hora() + 12 * 3_600), tailDays: 7, listLock: null, terms: CEROS, meta: "", validUntil: BigInt(hora() + 240), first: tanda(prizes, alternates), ...o, ...mas },
    });
    return {
      id,
      tanda,
      abrir: (prizes = 1, alternates = 0, declara?: DeclaracionDeEvento, mas: Partial<Apertura> = {}, v: Partial<Variante> = {}) => llamar(k, apertura(prizes, alternates, mas), declara, v),
      sellar: (batch: number, prizes = 1, alternates = 0, quien = k, mas: Partial<Sello> = {}) =>
        llamar(quien, { metodo: "seal", id, args: { ...tanda(prizes, alternates), by: quien.publicKey(), batch, validUntil: BigInt(hora() + 240), prevSignature: null, ...mas } }),
      grabar: (batch: number, quien = k, firma = 3) => llamar(quien, { metodo: "draw", id, args: { batch, signature: new Uint8Array(96).fill(firma) } }),
      cerrar: (batches: number, quien = k) => llamar(quien, { metodo: "close", id, args: { by: quien.publicKey(), openedAt: 1n, batches, absent: [] } }),
      lleva: () => m.cupos.eventosV3.leer(id)?.paraElSitio({ grabar: 2 * cfg.reservaSorteo, topeTx: cfg.topeTx }) ?? null,
    };
  }

  const numero = (consulta: string, ...x: unknown[]) => Number((sql.exec(consulta, ...x).toArray()[0] as { n: number }).n);
  return {
    ...m,
    m,
    portero,
    admitida,
    noche,
    llamar,
    cerrarTodo,
    quedan: (k: Keypair) => m.cupos.quedan({ cuenta: k.publicKey() }, m.ahora).quedan,
    sellosDelMes: (k: Keypair) => m.cupos.consultar(k.publicKey(), m.ahora, { maxSellos: 100, maxSorteos: 100 }).sellos,
    /** Lo guardado para grabar tandas que nadie grabó. */
    guardado: () => numero("SELECT COUNT(*) AS n FROM reserva WHERE usada IS NULL"),
    /** Lo que gastó la red en total. */
    gastado: () => numero("SELECT COALESCE(SUM(COALESCE(real, estimado)), 0) AS n FROM uso WHERE estado <> 'devuelto'"),
    numero,
  };
}
export type Mesa = Awaited<ReturnType<typeof mesa>>;
