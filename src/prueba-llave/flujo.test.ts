import { Keypair, SorobanDataBuilder, TransactionBuilder, nativeToScVal } from "@stellar/stellar-sdk";
import type { Transaction } from "@stellar/stellar-sdk";
import { describe, expect, it, vi } from "vitest";
import { canonicalList, listHash } from "../protocol/canonical";
import { randomnessOf } from "../protocol/quicknet";
import { roundTime } from "../protocol/quicknet-hora";
import { select } from "../protocol/select";
import type { RespuestaConsulta, RespuestaEnvio } from "../stellar/envio";
import { comoFirmada, entradaDe, entradaDeTransferencia, metaConRetorno, operacionDelSobre } from "./ayuda-de-pruebas";
import type { ResultadoDeBusqueda } from "./buscar-cuenta";
import type { RespuestaCruda } from "./cobro";
import { ErrorDeEntrada } from "./error-de-entrada";
import { datosDeLaLista } from "./lista";
import type { Estado } from "./estados";
import { Flujo, type EntornoDelFlujo, type OpcionesDeInicio, type RpcDelFlujo } from "./flujo";
import type { Pagador } from "./pagador";
import { creacionesEnviadas, guardarCreacionPendiente, guardarSelloMandado, guardarSelloPendiente, leerCreacionPendiente, leerSelloMandado, leerSelloPendiente, type Almacen, type SelloPendiente } from "./pendiente";
import type { PuenteKit } from "./puente-tipos";
import { RED_DE_PRUEBA } from "./red";
import type { ResultadoDeSimulacion } from "./rpc";
import { armarConOperacion, armarLectura, conEntradasFirmadas, operacionDeTransferencia } from "./transacciones";

const CUENTA = RED_DE_PRUEBA.verificador;
const FIRMA48 = "ab".repeat(48);
const INICIO_S = 1_800_000_000;
const NOMBRES = datosDeLaLista().nombres;
const GANADOR = select(randomnessOf(FIRMA48), listHash(canonicalList(NOMBRES.join("\n"))), NOMBRES.length, 1)[0] ?? 0;

const DOM = (name: string): Error => Object.assign(new Error(name), { name });

function almacenDeMemoria(): Almacen {
  const datos = new Map<string, string>();
  return { getItem: (k) => datos.get(k) ?? null, setItem: (k, v) => void datos.set(k, v), removeItem: (k) => void datos.delete(k) };
}

interface Montaje {
  f: Flujo;
  estados: Estado[];
  reloj: { s: number };
  enviados: string[];
  simulados: string[];
  almacen: Almacen;
  firmadas: Array<{ entrada: string; vence: number }>;
  puente: PuenteKit;
  rpc: RpcDelFlujo;
}

interface Ajustes {
  /** Cuántos segundos tarda la persona en desbloquear, por cada vez. */
  desbloqueoS?: number[];
  firmarFalla?: Error;
  /** Una simulación puede depender del sobre que se simula: así trae la entrada de esa misma llamada. */
  simulaciones?: Array<Partial<ResultadoDeSimulacion> | ((tx: string) => Partial<ResultadoDeSimulacion>)>;
  consulta?: (n: number, hash: string) => RespuestaConsulta | Promise<RespuestaConsulta>;
  llaves?: Array<{ credentialId: string; contractId: string; estado: string }>;
  crearLlaveFalla?: Error;
  grifoFalla?: boolean;
  focoActual?: boolean;
  almacen?: Almacen;
  enviarEstado?: RespuestaEnvio["status"];
  revision?: { ok: true } | { ok: false; motivo: string };
  /** Con `false`, el sorteo no sale solo después del sello. */
  esperarSorteo?: boolean;
}

function montar(a: Ajustes = {}): Montaje {
  const reloj = { s: INICIO_S };
  const estados: Estado[] = [];
  const enviados: string[] = [];
  const simulados: string[] = [];
  const firmadas: Array<{ entrada: string; vence: number }> = [];
  const almacen = a.almacen ?? almacenDeMemoria();
  let desbloqueos = 0;
  let consultas = 0;
  let simulaciones = 0;
  let creaciones = 0;

  const puente: PuenteKit = {
    crearLlave: async () => {
      if (a.crearLlaveFalla) throw a.crearLlaveFalla;
      return { credentialId: "cred", contractId: CUENTA, funcB64: "func", authB64: ["auth"] };
    },
    rehacerCreacion: async () => ({ contractId: CUENTA, funcB64: "func", authB64: ["auth"] }),
    anotarCreacion: async () => undefined,
    conectar: async (credentialId, contractId) => ({ credentialId, contractId }),
    volver: async () => ({ credentialId: "cred", contractId: CUENTA }),
    entrarConLlave: async (avisos) => {
      avisos?.alTerminarElDesbloqueo?.();
      return { credentialId: "cred", contractId: CUENTA, entrada: { fuente: "historial", ledgerDeNacimiento: 99, segundosBuscando: 1.2, desbloqueos: 1 } };
    },
    llavesGuardadas: async () => a.llaves ?? [],
    buscarCuenta: async () => ({ ok: false, motivo: "sin-cuenta", detalle: "" }),
    firmarEntrada: async (entrada, vence) => {
      if (a.firmarFalla) throw a.firmarFalla;
      reloj.s += a.desbloqueoS?.[desbloqueos] ?? 0;
      desbloqueos++;
      firmadas.push({ entrada, vence });
      return comoFirmada(entrada, vence);
    },
    desbloqueosHechos: () => desbloqueos,
  };

  const cruda = (hash: string): RespuestaCruda => ({ status: "SUCCESS", hash, ledger: 7 });
  const rpc: RpcDelFlujo = {
    secuencia: async () => "100",
    simular: async (tx) => {
      simulados.push(tx);
      const base: ResultadoDeSimulacion = { ok: true, authB64: [], latestLedger: 1000, simulacion: {} };
      const s = a.simulaciones?.[simulaciones++] ?? {};
      return { ...base, ...(typeof s === "function" ? s(tx) : s) };
    },
    ensamblar: (tx) => tx,
    enviar: async (tx) => {
      enviados.push(tx);
      return { status: a.enviarEstado ?? "PENDING" };
    },
    consultar: async (hash) => {
      const n = consultas++;
      if (a.consulta) return a.consulta(n, hash);
      return { status: "SUCCESS", cierre: reloj.s + 1, valor: 12n };
    },
    consultarCruda: async (hash) => cruda(hash),
    saldoDeContrato: async () => ({ stroops: 0n, vence: null, archivada: false, latestLedger: 1000 }),
    saldoDeCuenta: async () => null,
  };

  const pagador: Pagador = { publica: Keypair.random().publicKey(), firmar: (t) => t, intentosDeGrifo: [{ http: 200, ms: 5 }], limitado: false };
  const entorno: EntornoDelFlujo = {
    puente,
    rpc,
    crearPagador: async () => {
      if (a.grifoFalla) throw new Error("grifo");
      return pagador;
    },
    ahoraS: () => reloj.s,
    ahoraMs: () => reloj.s * 1000,
    dormir: async (ms) => {
      reloj.s += ms / 1000;
    },
    traerRonda: async () => FIRMA48,
    aFirma96: async () => new Uint8Array(96).fill(1),
    hayFoco: () => a.focoActual ?? true,
    almacen,
    origen: "https://ejemplo.org",
    revisarNacimiento: () => a.revision ?? { ok: true },
    esperarSorteo: a.esperarSorteo ?? true,
    // Cada creación armada es otra transacción, con su propio hash.
    armarCreacion: ({ origen }) => armarLectura({ origen, secuencia: "1", id: BigInt(++creaciones) }),
  };
  const f = new Flujo(entorno);
  f.onEstado((e) => estados.push(e));
  return { f, estados, reloj, enviados, simulados, almacen, firmadas, puente, rpc };
}

/** La simulación de grabar del sello: trae la entrada de la cuenta para exactamente la llamada que lleva el sobre. */
const simulacionDeSello =
  (ledger = 1000) =>
  (tx: string): Partial<ResultadoDeSimulacion> => ({ authB64: [entradaDeTransferencia(CUENTA, operacionDelSobre(tx), "direccion")], latestLedger: ledger });
const registroDeSorteo = { winners: [GANADOR] };
const esperar = (f: Flujo, estado: Estado): Promise<void> => vi.waitFor(() => expect(f.estado).toBe(estado), { timeout: 5_000 });

const OPCIONES: OpcionesDeInicio = { host: "localhost", hayPasskeys: true, enApp: false, conBloqueo: true, punteroGrueso: false };

describe("crear la llave", () => {
  it("el camino feliz termina con la cuenta lista y mide el paso", async () => {
    const m = montar();
    await m.f.crear();
    expect(m.estados).toEqual(["mira-crear", "armando", "cuenta-lista"]);
    expect(m.f.medidas.cuenta?.contractId).toBe(CUENTA);
    expect(m.f.medidas.cuenta?.ledger).toBe(7);
    expect(m.f.medidas.pagador?.intentos).toEqual([{ http: 200, ms: 5 }]);
    expect(m.enviados).toHaveLength(1);
    expect(leerCreacionPendiente(m.almacen)).toBeNull();
  });

  it("si la persona cancela el desbloqueo vuelve al inicio sin mandar nada", async () => {
    const m = montar({ crearLlaveFalla: DOM("NotAllowedError") });
    await m.f.crear();
    expect(m.f.estado).toBe("inicio");
    expect(m.f.datos.cancelada).toBe(true);
    expect(m.enviados).toHaveLength(0);
    expect(m.f.medidas.fallas[0]).toMatchObject({ paso: "crear", motivo: "cancelada", conFoco: true });
  });

  it("sin el foco de la página el mismo error se anota como sin-foco", async () => {
    const m = montar({ crearLlaveFalla: DOM("NotAllowedError"), focoActual: false });
    await m.f.crear();
    expect(m.f.medidas.fallas[0]).toMatchObject({ motivo: "sin-foco", conFoco: false });
  });

  it("con el grifo caído la llave queda y la pantalla pide probar de nuevo sin otro desbloqueo", async () => {
    const m = montar({ grifoFalla: true });
    await m.f.crear();
    expect(m.f.estado).toBe("cuenta-sin-armar");
    expect(m.enviados).toHaveLength(0);
    expect(leerCreacionPendiente(m.almacen)?.credentialId).toBe("cred");
  });

  it("si después de entrar la creación no se puede leer con su ledger, no se anota, queda en Mirar de nuevo y después se cierra", async () => {
    const lecturas: Array<(hash: string) => Promise<RespuestaCruda>> = [
      async (hash) => ({ status: "NOT_FOUND", hash }),
      async (hash) => ({ status: "SUCCESS", hash }),
      async () => {
        throw new Error("se cortó");
      },
    ];
    for (const leer of lecturas) {
      const m = montar({ llaves: [{ credentialId: "cred", contractId: CUENTA, estado: "pending" }] });
      const anotadas: number[] = [];
      m.puente.anotarCreacion = async (_id, _hash, ledger) => void anotadas.push(ledger);
      m.rpc.consultarCruda = leer;
      await m.f.crear();
      expect(m.f.estado).toBe("lento");
      expect(anotadas).toEqual([]);
      expect(leerCreacionPendiente(m.almacen)?.hashCreacion).toMatch(/^[0-9a-f]{64}$/);
      m.rpc.consultarCruda = async (hash) => ({ status: "SUCCESS", hash, ledger: 7 });
      await m.f.mirar();
      expect(m.f.estado).toBe("cuenta-lista");
      expect(anotadas).toEqual([7]);
      expect(m.enviados).toHaveLength(1);
      expect(leerCreacionPendiente(m.almacen)).toBeNull();
    }
  });

  it("una creación que no pasa la revisión no se paga", async () => {
    const m = montar({ revision: { ok: false, motivo: "otro-codigo" } });
    await m.f.crear();
    expect(m.f.estado).toBe("no-se-armo");
    expect(m.f.error).toBe("nacimiento:otro-codigo");
    expect(m.enviados).toHaveLength(0);
  });
});

describe("sellar la lista", () => {
  async function conCuenta(a: Ajustes = {}): Promise<Montaje> {
    const m = montar({ esperarSorteo: false, ...a });
    await m.f.usarLlave();
    m.estados.length = 0;
    return m;
  }

  it("el camino feliz: un desbloqueo, un sello mandado, y queda esperando el sorteo", async () => {
    const m = await conCuenta({ simulaciones: [simulacionDeSello(1000), {}] });
    await m.f.sellar();
    expect(m.estados.slice(0, 4)).toEqual(["sellando", "mira-sellar", "sellando", "esperando"]);
    expect(m.firmadas).toHaveLength(1);
    expect(m.firmadas[0]?.vence).toBe(1060);
    expect(m.enviados).toHaveLength(1);
    expect(m.simulados).toHaveLength(2);
    expect(m.f.medidas.sello).toMatchObject({ id: "12", desbloqueos: 1 });
    expect(leerSelloPendiente(m.almacen)).toMatchObject({ id: "12", nombres: NOMBRES });
    expect(m.f.enlace).toContain("https://ejemplo.org/verificar.html#");
  });

  it("los desbloqueos del sello salen del contador del puente y no de un número fijo", async () => {
    const m = await conCuenta({ simulaciones: [simulacionDeSello(), {}] });
    const firmar = m.puente.firmarEntrada;
    let contador = 0;
    m.puente.desbloqueosHechos = () => contador;
    m.puente.firmarEntrada = async (entrada, vence) => {
      contador += 2;
      return firmar(entrada, vence);
    };
    await m.f.sellar();
    expect(m.f.medidas.sello?.desbloqueos).toBe(2);
  });

  it("un desbloqueo lento (60 s) igual sella con un solo desbloqueo", async () => {
    const m = await conCuenta({ desbloqueoS: [60], simulaciones: [simulacionDeSello(), {}] });
    await m.f.sellar();
    expect(m.firmadas).toHaveLength(1);
    expect(m.enviados).toHaveLength(1);
    expect(m.f.medidas.sello?.desbloqueos).toBe(1);
  });

  it("un desbloqueo tan lento que la ronda ya no alcanza pide la ronda siguiente y otro desbloqueo, una sola vez", async () => {
    const m = await conCuenta({ desbloqueoS: [90, 0], simulaciones: [simulacionDeSello(), simulacionDeSello(), {}] });
    await m.f.sellar();
    expect(m.firmadas).toHaveLength(2);
    expect(m.enviados).toHaveLength(1);
    expect(m.f.estado).toBe("esperando");
  });

  it("si la persona cancela, no se manda nada y vuelve a la cuenta lista", async () => {
    const m = await conCuenta({ firmarFalla: DOM("NotAllowedError"), simulaciones: [simulacionDeSello()] });
    await m.f.sellar();
    expect(m.f.estado).toBe("cuenta-lista");
    expect(m.f.datos.cancelada).toBe(true);
    expect(m.enviados).toHaveLength(0);
  });

  it("si la simulación pide la entrada de otra cuenta, no se firma ni se manda", async () => {
    const m = await conCuenta({ simulaciones: [{ authB64: [entradaDe(RED_DE_PRUEBA.contrato)] }] });
    await m.f.sellar();
    expect(m.f.estado).toBe("no-se-sello");
    expect(m.firmadas).toHaveLength(0);
    expect(m.enviados).toHaveLength(0);
  });

  it("una entrada de la cuenta que autoriza otra llamada, como mover sus monedas, no se firma ni se manda", async () => {
    const transferencia = operacionDeTransferencia({ desde: CUENTA, hacia: Keypair.random().publicKey(), monto: 5n });
    const m = await conCuenta({ simulaciones: [{ authB64: [entradaDeTransferencia(CUENTA, transferencia, "direccion")] }] });
    await m.f.sellar();
    expect(m.f.estado).toBe("no-se-sello");
    expect(m.f.error).toBe("entrada-ajena");
    expect(m.firmadas).toHaveLength(0);
    expect(m.simulados).toHaveLength(1);
    expect(m.enviados).toHaveLength(0);
  });

  it("un sello con otros datos o con una subllamada adentro no se firma", async () => {
    const conOtrosGanadores = (tx: string): Partial<ResultadoDeSimulacion> => {
      const op = operacionDelSobre(tx);
      const args = [...op.args];
      args[3] = nativeToScVal(2, { type: "u32" });
      return { authB64: [entradaDeTransferencia(CUENTA, { ...op, args }, "direccion")] };
    };
    const conSubllamada = (tx: string): Partial<ResultadoDeSimulacion> => ({ authB64: [entradaDeTransferencia(CUENTA, operacionDelSobre(tx), "direccion", 1)] });
    for (const simulacion of [conOtrosGanadores, conSubllamada]) {
      const m = await conCuenta({ simulaciones: [simulacion] });
      await m.f.sellar();
      expect(m.f.estado).toBe("no-se-sello");
      expect(m.f.error).toBe("entrada-ajena");
      expect(m.firmadas).toHaveLength(0);
      expect(m.enviados).toHaveLength(0);
    }
  });

  it("dos entradas, aunque las dos sean el sello de la cuenta, no se firman", async () => {
    const doble = (tx: string): Partial<ResultadoDeSimulacion> => {
      const e = entradaDeTransferencia(CUENTA, operacionDelSobre(tx), "direccion");
      return { authB64: [e, e] };
    };
    const m = await conCuenta({ simulaciones: [doble] });
    await m.f.sellar();
    expect(m.f.estado).toBe("no-se-sello");
    expect(m.firmadas).toHaveLength(0);
    expect(m.enviados).toHaveLength(0);
  });

  it("si la llave devuelve firmada otra llamada que la que se mostró, no se simula ni se manda", async () => {
    const m = await conCuenta({ simulaciones: [simulacionDeSello()] });
    m.puente.firmarEntrada = async () => entradaDe(CUENTA, 555);
    await m.f.sellar();
    expect(m.f.estado).toBe("no-se-sello");
    expect(m.f.error).toBe("firma-cambiada");
    expect(m.simulados).toHaveLength(1);
    expect(m.enviados).toHaveLength(0);
  });

  it("si el ensamblado cambia la operación o declara una comisión absurda, no se manda", async () => {
    const otraOperacion = (tx: string): string => {
      const t = TransactionBuilder.fromXDR(tx, RED_DE_PRUEBA.passphrase) as Transaction;
      const op = t.operations[0] as unknown as { auth?: Array<{ toXDR: (f: "base64") => string }> };
      const sobre = operacionDelSobre(tx);
      const args = [...sobre.args];
      args[3] = nativeToScVal(2, { type: "u32" });
      return armarConOperacion({ origen: t.source, secuencia: "100", operacion: conEntradasFirmadas({ ...sobre, args }, (op.auth ?? []).map((a) => a.toXDR("base64"))) });
    };
    const comisionAbsurda = (tx: string): string =>
      TransactionBuilder.cloneFrom(TransactionBuilder.fromXDR(tx, RED_DE_PRUEBA.passphrase) as Transaction, {
        fee: "100",
        sorobanData: new SorobanDataBuilder().setResourceFee(200_000_000).build(),
      })
        .build()
        .toXDR();
    for (const ensamblar of [otraOperacion, comisionAbsurda]) {
      const m = await conCuenta({ simulaciones: [simulacionDeSello(), {}] });
      m.rpc.ensamblar = ensamblar;
      await m.f.sellar();
      expect(m.f.estado).toBe("no-se-sello");
      expect(m.f.error).toBe("autorizacion-cambiada");
      expect(m.enviados).toHaveLength(0);
    }
  });

  it("si el contrato rechaza el sello con la firma puesta, se dice y no se manda", async () => {
    const m = await conCuenta({ simulaciones: [simulacionDeSello(), { ok: false, error: "HostError: Error(Auth, InvalidAction)" }] });
    await m.f.sellar();
    expect(m.f.estado).toBe("no-se-sello");
    expect(m.f.error).toContain("simulacion-con-firma");
    expect(m.enviados).toHaveLength(0);
  });

  it("sin respuesta de la red nunca se manda un segundo sello distinto", async () => {
    const m = await conCuenta({
      simulaciones: [simulacionDeSello(), {}],
      consulta: async () => {
        throw new Error("sin red");
      },
    });
    await m.f.sellar();
    expect(m.f.estado).toBe("lento");
    expect(new Set(m.enviados).size).toBe(1);
    expect(m.simulados).toHaveLength(2);
  });

  it("si leer la transacción falla después de que entró, sigue con el número que dio la confirmación y sin otro sello", async () => {
    const m = await conCuenta({ simulaciones: [simulacionDeSello(), {}] });
    m.rpc.consultarCruda = async () => {
      throw new Error("sin red");
    };
    await m.f.sellar();
    expect(m.f.estado).toBe("esperando");
    expect(m.enviados).toHaveLength(1);
    expect(m.f.medidas.sello).toMatchObject({ id: "12", cobro: null });
    expect(m.f.medidas.fallas.some((f) => f.motivo === "lectura-cobro")).toBe(true);
    expect(leerSelloPendiente(m.almacen)?.id).toBe("12");
    expect(leerSelloMandado(m.almacen)).toBeNull();
  });

  it("si entró y no se sabe con qué número, queda en Mirar de nuevo, nunca arma otro sello, y al leerlo sigue", async () => {
    const m = await conCuenta({ simulaciones: [simulacionDeSello(), {}], consulta: async () => ({ status: "SUCCESS", cierre: 1 }) });
    m.rpc.consultarCruda = async () => {
      throw new Error("sin red");
    };
    await m.f.sellar();
    expect(m.f.estado).toBe("lento");
    expect(leerSelloMandado(m.almacen)?.hash).toMatch(/^[0-9a-f]{64}$/);
    // Volver a sellar pregunta por el que se mandó y no arma otro.
    await m.f.sellar();
    expect(m.f.estado).toBe("lento");
    expect(m.enviados).toHaveLength(1);
    expect(m.simulados).toHaveLength(2);
    m.rpc.consultarCruda = async (hash) => ({ status: "SUCCESS", hash, ledger: 7, createdAt: INICIO_S + 4, resultMetaXdr: metaConRetorno(nativeToScVal(12n, { type: "u64" })) });
    await m.f.mirar();
    expect(m.f.estado).toBe("esperando");
    expect(leerSelloPendiente(m.almacen)).toMatchObject({ id: "12", selladoEn: INICIO_S + 4 });
    expect(leerSelloMandado(m.almacen)).toBeNull();
    expect(m.enviados).toHaveLength(1);
  });

  it("un sello sin respuesta que la red da por fallado o vencido deja sellar de nuevo, y solo entonces", async () => {
    // La segunda lectura es una red que ya pasó la vida de cualquier sobre armado hoy.
    for (const leida of [{ status: "FAILED" }, { status: "NOT_FOUND", latestLedgerCloseTime: 4_000_000_000, oldestLedgerCloseTime: 1_000_000_000 }]) {
      let sinRed = true;
      const m = await conCuenta({
        simulaciones: [simulacionDeSello(), {}, simulacionDeSello(), {}],
        consulta: async () => {
          if (sinRed) throw new Error("sin red");
          return { status: "SUCCESS", cierre: 1, valor: 13n };
        },
      });
      await m.f.sellar();
      expect(m.f.estado).toBe("lento");
      m.rpc.consultarCruda = async () => leida;
      await m.f.mirar();
      expect(m.f.estado, leida.status).toBe("no-se-sello");
      expect(leerSelloMandado(m.almacen)).toBeNull();
      sinRed = false;
      m.rpc.consultarCruda = async (hash) => ({ status: "SUCCESS", hash, ledger: 7 });
      await m.f.reintentar();
      expect(m.f.estado).toBe("esperando");
      expect(new Set(m.enviados).size).toBe(2);
    }
  });

  it("un sello que la red ya olvidó no se da por vencido: queda guardado y nunca se arma otro", async () => {
    const m = await conCuenta({
      simulaciones: [simulacionDeSello(), {}, simulacionDeSello(), {}],
      consulta: async () => {
        throw new Error("sin red");
      },
    });
    await m.f.sellar();
    expect(m.f.estado).toBe("lento");
    const mandado = leerSelloMandado(m.almacen);
    const vence = mandado?.vence ?? 0;
    // Se vuelve meses después: la red pasó el vencimiento, pero el ledger más viejo que guarda el RPC es posterior.
    for (const leida of [
      { status: "NOT_FOUND", latestLedgerCloseTime: vence + 9_000_000, oldestLedgerCloseTime: vence + 8_000_000 },
      { status: "NOT_FOUND", latestLedgerCloseTime: vence + 10 },
    ]) {
      m.rpc.consultarCruda = async () => leida;
      await m.f.mirar();
      expect(m.f.estado).toBe("sin-saber");
      expect(leerSelloMandado(m.almacen)).toEqual(mandado);
      await m.f.sellar();
      expect(m.f.estado).toBe("sin-saber");
    }
    expect(new Set(m.enviados).size).toBe(1);
    expect(m.simulados).toHaveLength(2);
  });

  it("un sello que la red ya olvidó tiene salida: Seguir lo deja de lado y se puede sellar otra vez", async () => {
    const m = await conCuenta({
      simulaciones: [simulacionDeSello(), {}, simulacionDeSello(), {}],
      consulta: async () => {
        throw new Error("sin red");
      },
    });
    await m.f.sellar();
    const vence = leerSelloMandado(m.almacen)?.vence ?? 0;
    m.rpc.consultarCruda = async (hash) => ({ status: "NOT_FOUND", hash, latestLedgerCloseTime: vence + 9_000_000, oldestLedgerCloseTime: vence + 8_000_000 });
    await m.f.mirar();
    expect(m.f.estado).toBe("sin-saber");
    await m.f.seguirSinSaber();
    expect(m.f.estado).toBe("cuenta-lista");
    expect(leerSelloMandado(m.almacen)).toBeNull();
    // Mientras la red todavía puede verlo, no hay salida: sigue en Mirar de nuevo.
    m.rpc.consultarCruda = async (hash) => ({ status: "NOT_FOUND", hash, latestLedgerCloseTime: vence - 5, oldestLedgerCloseTime: vence - 86_400 });
    guardarSelloMandado({ hash: "cd".repeat(32), ronda: 5, vence, credentialId: "cred", contractId: CUENTA, desdeMs: INICIO_S * 1000 }, m.almacen);
    await m.f.mirar();
    expect(m.f.estado).toBe("lento");
    await m.f.seguirSinSaber();
    expect(m.f.estado).toBe("lento");
    expect(leerSelloMandado(m.almacen)).not.toBeNull();
  });

  it("al abrir la página con un sello mandado sin saber si entró, abre en Mirar de nuevo y no ofrece sellar", async () => {
    const almacen = almacenDeMemoria();
    guardarSelloMandado({ hash: "cd".repeat(32), ronda: 5, vence: INICIO_S + 30, credentialId: "cred", contractId: CUENTA, desdeMs: INICIO_S * 1000 }, almacen);
    const m = montar({ almacen, llaves: [{ credentialId: "cred", contractId: CUENTA, estado: "deployed" }] });
    await m.f.iniciar(OPCIONES);
    expect(m.f.estado).toBe("lento");
  });

  it("al abrir la página con un sello que la red ya olvidó, Seguir lo deja de lado y vuelve a la pantalla de siempre", async () => {
    const almacen = almacenDeMemoria();
    const vence = INICIO_S - 9_000_000;
    guardarSelloMandado({ hash: "cd".repeat(32), ronda: 5, vence, credentialId: "cred", contractId: CUENTA, desdeMs: INICIO_S * 1000 }, almacen);
    const m = montar({ almacen, llaves: [{ credentialId: "cred", contractId: CUENTA, estado: "deployed" }] });
    m.rpc.consultarCruda = async (hash) => ({ status: "NOT_FOUND", hash, latestLedgerCloseTime: INICIO_S, oldestLedgerCloseTime: INICIO_S - 86_400 });
    await m.f.iniciar(OPCIONES);
    expect(m.f.estado).toBe("lento");
    await m.f.mirar();
    expect(m.f.estado).toBe("sin-saber");
    await m.f.seguirSinSaber();
    expect(m.f.estado).toBe("ya-hay-llave");
    expect(leerSelloMandado(almacen)).toBeNull();
  });

  it("con la red rechazando la transacción se dice, sin reintentar con otra", async () => {
    const m = await conCuenta({ simulaciones: [simulacionDeSello(), {}], enviarEstado: "ERROR" });
    await m.f.sellar();
    expect(m.f.estado).toBe("no-se-sello");
    expect(m.enviados).toHaveLength(1);
  });

  it("con el grifo caído al sellar muestra que la prueba no pudo arrancar", async () => {
    const m = await conCuenta({ grifoFalla: true });
    await m.f.sellar();
    expect(m.f.estado).toBe("sin-fondos");
    expect(m.f.medidas.fallas[0]?.motivo).toBe("grifo");
  });
});

describe("sortear", () => {
  it("después del sello espera la ronda, sortea y dice quién ganó, con el resultado que se rehace", async () => {
    const m = montar({ simulaciones: [simulacionDeSello(), {}, {}] });
    await m.f.usarLlave();
    // El valor que devuelve la confirmación es el número del sello primero y el registro del sorteo después.
    let llamadas = 0;
    m.rpc.consultar = async (): Promise<RespuestaConsulta> => ({ status: "SUCCESS", cierre: m.reloj.s + 1, valor: llamadas++ === 0 ? 12n : registroDeSorteo });
    await m.f.sellar();
    await esperar(m.f, "listo");
    expect(m.f.datos.ganador).toBe(NOMBRES[GANADOR]);
    expect(m.f.medidas.sorteo?.coincide).toBe(true);
    expect(m.f.medidas.sorteo?.ganadores).toEqual([NOMBRES[GANADOR]]);
    expect(leerSelloPendiente(m.almacen)).toBeNull();
    expect(m.f.enlace).toContain("verificar.html#");
    // No pide ningún desbloqueo para sortear: la llave firmó solo una vez.
    expect(m.firmadas).toHaveLength(1);
    const ronda = m.f.medidas.sello?.ronda ?? 0;
    expect(m.reloj.s).toBeGreaterThanOrEqual(roundTime(ronda));
  });

  const sello: SelloPendiente = { id: "12", ronda: 0, nombres: NOMBRES, hashSello: "ab".repeat(32), selladoEn: INICIO_S, credentialId: "cred" };

  it("si la página se recarga con un sello hecho, retoma con otro pagador y sortea", async () => {
    const almacen = almacenDeMemoria();
    const roundAt = INICIO_S + 125;
    // Una ronda que ya nació 5 segundos antes de "ahora".
    const ronda = Math.floor((roundAt - 1_692_803_367) / 3) + 1;
    guardarSelloPendiente({ ...sello, ronda }, almacen);
    const m = montar({ almacen });
    m.reloj.s = roundTime(ronda) + 5;
    m.rpc.consultar = async (): Promise<RespuestaConsulta> => ({ status: "SUCCESS", cierre: m.reloj.s + 1, valor: registroDeSorteo });
    await m.f.iniciar(OPCIONES);
    await esperar(m.f, "listo");
    expect(m.f.datos.ganador).toBe(NOMBRES[GANADOR]);
    expect(m.firmadas).toHaveLength(0);
    expect(leerSelloPendiente(almacen)).toBeNull();
  });

  it("si la ronda todavía no está lista para el contrato espera y vuelve a intentar", async () => {
    const almacen = almacenDeMemoria();
    const ronda = Math.floor((INICIO_S + 125 - 1_692_803_367) / 3) + 1;
    guardarSelloPendiente({ ...sello, ronda }, almacen);
    const m = montar({ almacen, simulaciones: [{ ok: false, error: "HostError: Error(Contract, #7)" }, {}] });
    m.reloj.s = roundTime(ronda) + 1;
    m.rpc.consultar = async (): Promise<RespuestaConsulta> => ({ status: "SUCCESS", cierre: m.reloj.s + 1, valor: registroDeSorteo });
    await m.f.iniciar(OPCIONES);
    await esperar(m.f, "listo");
    expect(m.simulados).toHaveLength(2);
  });

  it("si el sorteo ya salió, lee el registro y sigue", async () => {
    const almacen = almacenDeMemoria();
    const ronda = Math.floor((INICIO_S + 125 - 1_692_803_367) / 3) + 1;
    guardarSelloPendiente({ ...sello, ronda }, almacen);
    const m = montar({ almacen, simulaciones: [{ ok: false, error: "HostError: Error(Contract, #2)" }, {}] });
    m.reloj.s = roundTime(ronda) + 1;
    // La lectura devuelve el registro como valor en base64: acá se cambia la simulación.
    const registro = nativeToScVal({ winners: [GANADOR] }, { type: { winners: ["symbol", null] } });
    m.rpc.simular = (async (tx: string) => {
      m.simulados.push(tx);
      if (m.simulados.length === 1) return { ok: false, authB64: [], latestLedger: 1, error: "HostError: Error(Contract, #2)", simulacion: {} };
      return { ok: true, authB64: [], latestLedger: 1, retornoB64: registro.toXDR("base64"), simulacion: {} };
    }) as RpcDelFlujo["simular"];
    await m.f.iniciar(OPCIONES);
    await esperar(m.f, "listo");
    expect(m.enviados).toHaveLength(0);
    expect(m.f.datos.ganador).toBe(NOMBRES[GANADOR]);
  });

  it("si la simulación del sorteo falla por otra causa, queda trabado y se puede volver a probar", async () => {
    const almacen = almacenDeMemoria();
    const ronda = Math.floor((INICIO_S + 125 - 1_692_803_367) / 3) + 1;
    guardarSelloPendiente({ ...sello, ronda }, almacen);
    const m = montar({ almacen, simulaciones: [{ ok: false, error: "HostError: Error(Contract, #8)" }] });
    m.reloj.s = roundTime(ronda) + 1;
    await m.f.iniciar(OPCIONES);
    await esperar(m.f, "sorteo-trabado");
    expect(m.enviados).toHaveLength(0);
    expect(m.f.error).toContain("simulacion");
  });
});

describe("al abrir la página", () => {
  it("el camino normal abre en el inicio", async () => {
    const m = montar();
    await m.f.iniciar(OPCIONES);
    expect(m.f.estado).toBe("inicio");
  });

  it("con una llave ya creada en este aparato ofrece usarla", async () => {
    const m = montar({ llaves: [{ credentialId: "cred", contractId: CUENTA, estado: "deployed" }] });
    await m.f.iniciar(OPCIONES);
    expect(m.f.estado).toBe("ya-hay-llave");
  });

  it("con una llave sin cuenta ofrece rehacer la cuenta", async () => {
    const m = montar({ llaves: [{ credentialId: "cred", contractId: CUENTA, estado: "pending" }] });
    await m.f.iniciar(OPCIONES);
    expect(m.f.estado).toBe("cuenta-sin-armar");
  });

  it("con una llave lista y otra a medias, ofrece terminar la otra o usar la lista, y usarla entra", async () => {
    const m = montar({
      llaves: [
        { credentialId: "lista", contractId: CUENTA, estado: "deployed" },
        { credentialId: "a-medias", contractId: RED_DE_PRUEBA.contrato, estado: "pending" },
      ],
    });
    await m.f.iniciar(OPCIONES);
    expect(m.f.estado).toBe("cuenta-sin-armar");
    expect(m.f.datos.conLlaveLista).toBe(true);
    m.puente.volver = async () => null;
    await m.f.usarLlave();
    expect(m.f.estado).toBe("cuenta-lista");
    expect(m.f.contractId).toBe(CUENTA);
    expect(m.enviados).toHaveLength(0);
  });

  it("si crear otra llave falla después de guardarla, la pantalla deja usar la que ya estaba", async () => {
    const lista = { credentialId: "lista", contractId: CUENTA, estado: "deployed" };
    for (const a of [{ grifoFalla: true }, { revision: { ok: false as const, motivo: "otro-codigo" } }]) {
      const m = montar({ ...a, llaves: [lista] });
      await m.f.crear();
      expect(["cuenta-sin-armar", "no-se-armo"]).toContain(m.f.estado);
      expect(m.f.datos.conLlaveLista).toBe(true);
    }
    const sola = montar({ revision: { ok: false, motivo: "otro-codigo" } });
    await sola.f.crear();
    expect(sola.f.estado).toBe("no-se-armo");
    expect(sola.f.datos.conLlaveLista).toBeUndefined();
  });

  it("una creación sin cerrar cuya cuenta ya existe se termina con Probar de nuevo, sin armar otra", async () => {
    const almacen = almacenDeMemoria();
    guardarCreacionPendiente({ credentialId: "cred", hashCreacion: "ab".repeat(32) }, almacen);
    const m = montar({ almacen, llaves: [{ credentialId: "cred", contractId: CUENTA, estado: "deployed" }] });
    let consultadas = 0;
    m.rpc.consultarCruda = async () => {
      consultadas++;
      throw new Error("se cortó");
    };
    await m.f.iniciar(OPCIONES);
    expect(m.f.estado).toBe("cuenta-sin-armar");
    // La misma llave no se ofrece como otra lista: Probar de nuevo es lo que la termina.
    expect(m.f.datos.conLlaveLista).toBeUndefined();
    await m.f.rehacerCuenta();
    expect(m.f.estado).toBe("cuenta-lista");
    expect(consultadas).toBe(0);
    expect(m.simulados).toHaveLength(0);
    expect(m.enviados).toHaveLength(0);
    expect(leerCreacionPendiente(m.almacen)).toBeNull();
  });

  it("probar de nuevo con una llave cuya cuenta ya existe conecta esa cuenta y nunca arma otra creación", async () => {
    const almacen = almacenDeMemoria();
    guardarCreacionPendiente({ credentialId: "cred", hashCreacion: "" }, almacen);
    const m = montar({ almacen, llaves: [{ credentialId: "cred", contractId: CUENTA, estado: "deployed" }] });
    let rehechas = 0;
    m.puente.rehacerCreacion = async () => {
      rehechas++;
      return { contractId: CUENTA, funcB64: "func", authB64: ["auth"] };
    };
    await m.f.rehacerCuenta();
    expect(m.f.estado).toBe("cuenta-lista");
    expect(m.f.contractId).toBe(CUENTA);
    expect(rehechas).toBe(0);
    expect(m.simulados).toHaveLength(0);
    expect(m.enviados).toHaveLength(0);
    expect(leerCreacionPendiente(m.almacen)).toBeNull();
  });

  it("si esa cuenta no se puede leer ahora, probar de nuevo la conecta cuando vuelve, y nunca se arma otra creación", async () => {
    const m = montar({ llaves: [{ credentialId: "cred", contractId: CUENTA, estado: "deployed" }] });
    const conectarDeVerdad = m.puente.conectar;
    m.puente.conectar = async () => {
      throw new Error("se cortó");
    };
    let rehechas = 0;
    m.puente.rehacerCreacion = async () => {
      rehechas++;
      return { contractId: CUENTA, funcB64: "func", authB64: ["auth"] };
    };
    guardarCreacionPendiente({ credentialId: "cred", hashCreacion: "" }, m.almacen);
    await m.f.rehacerCuenta();
    expect(m.f.estado).toBe("cuenta-sin-armar");
    expect(m.f.error).toBe("conectar:se cortó");
    m.puente.conectar = conectarDeVerdad;
    await m.f.rehacerCuenta();
    expect(m.f.estado).toBe("cuenta-lista");
    expect(rehechas).toBe(0);
    expect(m.simulados).toHaveLength(0);
    expect(m.enviados).toHaveLength(0);
  });

  describe("una creación mandada sin saber si entró", () => {
    const PENDIENTE = { credentialId: "cred", contractId: CUENTA, estado: "pending" };
    const RED_LEJOS = 1_000_000_000;

    /** Una llave nueva cuya creación se mandó y quedó sin respuesta: la pantalla de que tarda, con su hash guardado. */
    async function sinRespuesta(): Promise<Montaje & { rehechas: () => number; anotadas: Array<{ hash: string; ledger: number }> }> {
      const m = montar({
        llaves: [PENDIENTE],
        consulta: async () => {
          throw new Error("sin red");
        },
      });
      let rehechas = 0;
      const rehacer = m.puente.rehacerCreacion;
      m.puente.rehacerCreacion = async (id) => {
        rehechas++;
        return rehacer(id);
      };
      const anotadas: Array<{ hash: string; ledger: number }> = [];
      m.puente.anotarCreacion = async (_id, hash, ledger) => void anotadas.push({ hash, ledger });
      await m.f.crear();
      expect(m.f.estado).toBe("lento");
      return Object.assign(m, { rehechas: () => rehechas, anotadas });
    }

    it("no se rehace mientras la primera todavía puede entrar, y si entra después se reconoce", async () => {
      const m = await sinRespuesta();
      const h1 = leerCreacionPendiente(m.almacen)?.hashCreacion ?? "";
      const vence = creacionesEnviadas(leerCreacionPendiente(m.almacen))[0]?.vence ?? 0;
      m.rpc.consultarCruda = async (hash) => ({ status: "NOT_FOUND", hash, latestLedgerCloseTime: vence - 5, oldestLedgerCloseTime: RED_LEJOS });
      await m.f.rehacerCuenta();
      expect(m.f.estado).toBe("lento");
      await m.f.mirar();
      expect(m.f.estado).toBe("lento");
      expect(m.rehechas()).toBe(0);
      expect(new Set(m.enviados).size).toBe(1);
      m.rpc.consultarCruda = async (hash) => ({ status: "SUCCESS", hash, ledger: 9 });
      await m.f.mirar();
      expect(m.f.estado).toBe("cuenta-lista");
      expect(m.anotadas).toEqual([{ hash: h1, ledger: 9 }]);
      expect(leerCreacionPendiente(m.almacen)).toBeNull();
    });

    it("si la primera entra después de rehacerla, se reconoce por su hash aunque haya una segunda", async () => {
      const m = await sinRespuesta();
      const h1 = leerCreacionPendiente(m.almacen)?.hashCreacion ?? "";
      const vence = creacionesEnviadas(leerCreacionPendiente(m.almacen))[0]?.vence ?? 0;
      // Un nodo atrasado contesta que no la encuentra pasada su hora: se rehace una vez y la segunda también queda sin respuesta.
      m.rpc.consultarCruda = async (hash) => ({ status: "NOT_FOUND", hash, latestLedgerCloseTime: vence + 10, oldestLedgerCloseTime: RED_LEJOS });
      await m.f.rehacerCuenta();
      expect(m.f.estado).toBe("lento");
      expect(m.rehechas()).toBe(1);
      const enviadas = creacionesEnviadas(leerCreacionPendiente(m.almacen));
      expect(enviadas.map((e) => e.hash)[0]).toBe(h1);
      expect(enviadas).toHaveLength(2);
      m.rpc.consultarCruda = async (hash) => (hash === h1 ? { status: "SUCCESS", hash, ledger: 9 } : { status: "NOT_FOUND", hash });
      await m.f.mirar();
      expect(m.f.estado).toBe("cuenta-lista");
      expect(m.anotadas).toEqual([{ hash: h1, ledger: 9 }]);
      expect(m.rehechas()).toBe(1);
    });

    it("si la cuenta ya está en la red aunque ninguna lectura lo confirme, se conecta con su nacimiento y no se rehace", async () => {
      const m = await sinRespuesta();
      const vence = creacionesEnviadas(leerCreacionPendiente(m.almacen))[0]?.vence ?? 0;
      // El RPC ya olvidó esos ledgers: por el hash no se sabe.
      m.rpc.consultarCruda = async (hash) => ({ status: "NOT_FOUND", hash, latestLedgerCloseTime: vence + 9_000_000, oldestLedgerCloseTime: vence + 8_000_000 });
      const buscadas: string[] = [];
      m.puente.buscarCuenta = async (id) => {
        buscadas.push(id);
        return { ok: true, pista: { contractId: CUENTA, creationTransactionHash: "ef".repeat(32), creationLedger: 4242, birthWasmHash: "cd".repeat(32), fuente: "historial" } };
      };
      await m.f.rehacerCuenta();
      expect(buscadas).toEqual(["cred"]);
      expect(m.f.estado).toBe("cuenta-lista");
      expect(m.anotadas).toEqual([{ hash: "ef".repeat(32), ledger: 4242 }]);
      expect(m.rehechas()).toBe(0);
      expect(leerCreacionPendiente(m.almacen)).toBeNull();
    });

    it("si la red no deja buscar la cuenta, o la encuentra sin poder comprobarla, no se rehace", async () => {
      const casos: Array<[ResultadoDeBusqueda, Estado]> = [
        [{ ok: false, motivo: "red", detalle: "salud" }, "lento"],
        [{ ok: false, motivo: "sin-nacimiento", detalle: "ledger 9" }, "no-se-armo"],
        [{ ok: true, pista: { contractId: RED_DE_PRUEBA.contrato, creationTransactionHash: "ef".repeat(32), creationLedger: 9, birthWasmHash: "cd".repeat(32), fuente: "rpc" } }, "no-se-armo"],
      ];
      for (const [busqueda, pantalla] of casos) {
        const m = await sinRespuesta();
        const vence = creacionesEnviadas(leerCreacionPendiente(m.almacen))[0]?.vence ?? 0;
        m.rpc.consultarCruda = async (hash) => ({ status: "NOT_FOUND", hash, latestLedgerCloseTime: vence + 10, oldestLedgerCloseTime: RED_LEJOS });
        m.puente.buscarCuenta = async () => busqueda;
        await m.f.rehacerCuenta();
        expect(m.f.estado, pantalla).toBe(pantalla);
        expect(m.rehechas()).toBe(0);
        expect(m.anotadas).toEqual([]);
        expect(creacionesEnviadas(leerCreacionPendiente(m.almacen))).toHaveLength(1);
      }
    });
  });

  it("en un anfitrión fuera de la lista no ofrece nada", async () => {
    const m = montar();
    await m.f.iniciar({ ...OPCIONES, host: "tinkazo.app" });
    expect(m.f.estado).toBe("no-es-aca");
  });

  it("entrar con una llave de otro aparato: cancelar vuelve al inicio y no encontrarla lo dice", async () => {
    const m = montar();
    m.puente.entrarConLlave = async () => {
      throw DOM("NotAllowedError");
    };
    await m.f.entrar();
    expect(m.f.estado).toBe("inicio");
    expect(m.f.datos.cancelada).toBe(true);

    m.puente.entrarConLlave = async () => {
      throw new Error("Smart account contract not found");
    };
    await m.f.entrar();
    expect(m.f.estado).toBe("no-aparece");
  });

  it("entrar con una llave de otro aparato pasa por entrando, buscando y la cuenta lista, y mide la entrada", async () => {
    const m = montar();
    await m.f.entrar();
    expect(m.estados).toEqual(["entrando", "buscando", "cuenta-lista"]);
    expect(m.f.contractId).toBe(CUENTA);
    expect(m.f.medidas.entrada).toEqual({ fuente: "historial", ledgerDeNacimiento: 99, segundosBuscando: 1.2, desbloqueos: 1, motivo: null });
  });

  it("cada motivo por el que no se pudo entrar tiene su pantalla y no deja conexión", async () => {
    const casos: Array<[ConstructorParameters<typeof ErrorDeEntrada>[0], Estado]> = [
      ["sin-cuenta", "sin-cuenta"],
      ["vencida", "vencida"],
      ["sin-nacimiento", "no-se-comprobo"],
      ["ambigua", "no-se-comprobo"],
      ["firmantes", "no-se-comprobo"],
      ["rechazada", "no-se-comprobo"],
      ["red", "no-aparece"],
    ];
    for (const [motivo, pantalla] of casos) {
      const m = montar();
      m.puente.entrarConLlave = async (avisos) => {
        avisos?.alTerminarElDesbloqueo?.();
        throw new ErrorDeEntrada(motivo, "detalle");
      };
      await m.f.entrar();
      expect(m.f.estado, motivo).toBe(pantalla);
      expect(m.f.contractId, motivo).toBe("");
      expect(m.f.error, motivo).toBe(`${motivo}:detalle`);
      expect(m.f.medidas.fallas.at(-1), motivo).toMatchObject({ paso: "entrar", motivo });
      expect(m.f.medidas.entrada, motivo).toMatchObject({ fuente: "ninguna", motivo, desbloqueos: null });
    }
  });

  it("cancelar el desbloqueo vuelve al inicio sin buscar nada", async () => {
    const m = montar();
    m.puente.entrarConLlave = async () => {
      throw DOM("NotAllowedError");
    };
    await m.f.entrar();
    expect(m.estados).toEqual(["entrando", "inicio"]);
    expect(m.f.datos.cancelada).toBe(true);
    expect(m.f.medidas.entrada).toBeNull();
  });

  it("un error de la red al entrar es de red y se puede probar de nuevo", async () => {
    const m = montar();
    let intento = 0;
    m.puente.entrarConLlave = async () => {
      if (intento++ === 0) throw new Error("Smart account contract not found");
      return { credentialId: "cred", contractId: CUENTA };
    };
    await m.f.entrar();
    expect(m.f.estado).toBe("no-aparece");
    expect(m.f.medidas.entrada).toMatchObject({ motivo: "red" });
    await m.f.reintentar();
    expect(m.f.estado).toBe("cuenta-lista");
  });

  it("si la búsqueda se pasa de su tiempo, pasa a no encontrada y lo que llegue tarde no cambia nada", async () => {
    const m = montar();
    let seguir: (() => void) | null = null;
    m.puente.entrarConLlave = (avisos) =>
      new Promise((resolver) => {
        avisos?.alTerminarElDesbloqueo?.();
        seguir = () => resolver({ credentialId: "cred", contractId: CUENTA });
      });
    const entrada = m.f.entrar();
    await vi.waitFor(() => expect(m.f.estado).toBe("buscando"));
    m.f.alTope("buscando");
    expect(m.f.estado).toBe("no-aparece");
    (seguir as unknown as () => void)();
    await entrada;
    expect(m.f.estado).toBe("no-aparece");
    expect(m.f.contractId).toBe("");
  });

  it("una cuenta que no pasa la revisión de reglas al retomar la sesión tiene su pantalla", async () => {
    const m = montar({ llaves: [{ credentialId: "cred", contractId: CUENTA, estado: "deployed" }] });
    m.puente.volver = async () => {
      throw new ErrorDeEntrada("firmantes", "politicas");
    };
    await m.f.usarLlave();
    expect(m.f.estado).toBe("no-se-comprobo");
  });

  it("se acaba el tiempo de una pantalla de espera: pasa a la que corresponde, y solo si seguía en ella", () => {
    const m = montar();
    (m.f as unknown as { ir: (e: Estado) => void }).ir("mira-crear");
    m.f.alTope("armando");
    expect(m.f.estado).toBe("mira-crear");
    m.f.alTope("mira-crear");
    expect(m.f.estado).toBe("inicio");
    (m.f as unknown as { ir: (e: Estado) => void }).ir("sellando");
    m.f.alTope("sellando");
    expect(m.f.estado).toBe("lento");
  });
});
