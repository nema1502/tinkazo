// El rescate: cada situación de un envío, el de otra red y el que va a un contrato, y la llegada mandada por una cuenta cualquiera.
// Los servidores son de mentira y contestan con la forma de los de verdad.
import { Keypair, SorobanDataBuilder, StrKey, TransactionBuilder, xdr } from "@stellar/stellar-sdk/base";
import { describe, expect, it } from "vitest";
import { leerAjeno } from "./ajeno";
import { nonceDelMensaje } from "./mensaje";
import { COBROS, type DatosDelMensaje, armarMensaje } from "./mundo-falso";
import { aHex, deHex } from "./octetos";
import { LLEGADAS, ORIGENES } from "./redes";
import { SALIDA, correr, leerPedido } from "./rescate";
import { avisoPara } from "./sobre";
import vectores from "./vectores-de-prueba.json";

const RED = LLEGADAS.testnet;
const ARC = ORIGENES["arc-de-prueba"];
const NUMERO = `0x${"5".repeat(64)}`;
const CONTRATO = RED.transmisor;
const PAGA = Keypair.fromRawEd25519Seed(new Uint8Array(32).fill(21));
const reenviador = Uint8Array.from(StrKey.decodeContract(RED.reenviador));
const mensaje = (c: Partial<DatosDelMensaje> = {}) =>
  armarMensaje({ origen: ARC.dominio, destino: RED.dominio, nonce: new Uint8Array(32).fill(3), mensajero: ARC.mensajero, atiende: RED.acunador, llama: reenviador, moneda: ARC.dolar, recibe: reenviador, monto: 1_660_000n, cuenta: vectores.cuentaEvm, aviso: avisoPara(COBROS), ...c });
const firma = (x: string) => `0x${x.repeat(65)}`;
const LLEGADA = "ab".repeat(32);

/** Circle, la red de salida y Stellar. Cada prueba cambia lo que hace falta. */
function mundo() {
  const w = {
    circle: null as { message: string; attestation: string; status?: string; destinationMintTxHash?: string } | null,
    circleDice: 200,
    recibo: null as { status: string; logs: object[] } | null,
    usado: false,
    bloque: 1_000,
    /** La llegada entra al mandarla. */
    entra: true,
    simulacion: null as string | null,
    /** Lo que dice al simular el primer servidor, si miente. */
    mentira: null as string | null,
    /** El primer servidor dice que toda llegada entró, aunque no. */
    inventa: false,
    /** En qué envío entra la llegada, contando desde uno. */
    entraEnLa: 1,
    /** Lo que tiene la cuenta que paga, en stroops. Null si no existe. */
    tiene: null as bigint | null,
    mandadas: [] as string[],
    pedidos: [] as string[],
    dichos: [] as string[],
    hora: 1_800_000_000,
    alPedirOtro: () => undefined as void,
  };
  const si = (v: boolean) => ({ results: [{ xdr: xdr.ScVal.scvBool(v).toXDR("base64") }], minResourceFee: "1" });
  const stellar = (metodo: string, p: { transaction?: string; hash?: string; keys?: string[] }, host: string): unknown => {
    if (metodo === "getLatestLedger") return { sequence: w.bloque };
    if (metodo === "simulateTransaction") {
      const funcion = nombreDe(p.transaction as string);
      if (funcion === "is_nonce_used") return si(w.usado);
      if (funcion === "paused") return si(false);
      const error = host === new URL(RED.rpc[0] as string).host ? (w.mentira ?? w.simulacion) : w.simulacion;
      return error ? { error } : { transactionData: new SorobanDataBuilder().setResourceFee("90000").build().toXDR("base64"), minResourceFee: "90000" };
    }
    if (metodo === "sendTransaction") {
      const numero = aHex(TransactionBuilder.fromXDR(p.transaction as string, RED.frase).hash()).slice(2);
      w.mandadas.push(numero);
      if (w.entra && w.mandadas.length >= w.entraEnLa) w.usado = true;
      return { status: "PENDING" };
    }
    if (metodo === "getTransaction" && w.inventa && host === new URL(RED.rpc[0] as string).host && w.mandadas.includes(p.hash as string)) return { status: "SUCCESS", events: {} };
    if (metodo === "getTransaction") return w.usado && (w.mandadas.includes(p.hash as string) || p.hash === LLEGADA) ? { status: "SUCCESS", events: {} } : { status: "NOT_FOUND", latestLedgerCloseTime: String(w.hora) };
    if (metodo === "getLedgerEntries") return { entries: w.tiene === null ? [] : [{ key: p.keys?.[0], xdr: cuentaCon(w.tiene) }] };
    throw new Error(metodo);
  };
  const pedir = async (url: string, init?: RequestInit): Promise<Response> => {
    const u = new URL(url);
    w.pedidos.push(`${init?.method ?? "GET"} ${u.host}${u.pathname}`);
    if (u.origin === RED.circle) {
      if (init?.method === "POST") {
        w.alPedirOtro();
        return Response.json({ message: "ok" });
      }
      if (w.circleDice !== 200) return new Response("{}", { status: w.circleDice });
      return w.circle ? Response.json({ messages: [{ status: "complete", ...w.circle }] }) : new Response("{}", { status: 404 });
    }
    const { method, params } = JSON.parse(String(init?.body)) as { method: string; params: unknown[] & { transaction?: string; hash?: string } };
    const contesta = (result: unknown) => Response.json({ jsonrpc: "2.0", id: 1, result });
    if (RED.rpc.some((r) => new URL(r).host === u.host)) return contesta(stellar(method, params, u.host));
    if (method === "eth_chainId") return contesta(`0x${ARC.cadena.toString(16)}`);
    if (method === "eth_getBlockByNumber") return contesta({ number: "0x10", timestamp: `0x${w.hora.toString(16)}` });
    return contesta(w.recibo && { transactionHash: NUMERO, blockNumber: "0x9", gasUsed: "0x1", effectiveGasPrice: "0x1", ...w.recibo });
  };
  const con = (args: string[], llave?: string) =>
    correr(args, {
      llave,
      decir: (l) => void w.dichos.push(l),
      pedir,
      esperar: async (ms) => void (w.hora += ms / 1_000),
      ahora: () => w.hora * 1_000,
    });
  return { w, ver: (...mas: string[]) => con(["ver", NUMERO, "--red", "testnet", ...mas]), terminar: (llave: string | undefined, ...mas: string[]) => con(["terminar", NUMERO, "--red", "testnet", ...mas], llave) };
}

function cuentaCon(balance: bigint): string {
  const accountId = xdr.PublicKey.publicKeyTypeEd25519(new xdr.Uint256Bytes(StrKey.decodeEd25519PublicKey(PAGA.publicKey())));
  return xdr.LedgerEntryData.account(new xdr.AccountEntry({ accountId, balance, seqNum: 77n, numSubEntries: 0, inflationDest: null, flags: 0, homeDomain: "", thresholds: Uint8Array.of(1, 0, 0, 0) as never, signers: [], ext: xdr.AccountEntryExt.v0() } as never)).toXDR("base64");
}

function nombreDe(sobre: string): string {
  const op = TransactionBuilder.fromXDR(sobre, RED.frase).operations[0] as unknown as { func: { value: { functionName: { toString(): string } } } };
  return String(op.func.value.functionName);
}

const quemada = { status: "0x1", logs: [{ address: ARC.mensajero, topics: [], data: "0x" }] };

describe("dónde está el dinero de un envío", () => {
  it.each<[string, (w: ReturnType<typeof mundo>["w"]) => void, string, number]>([
    ["nadie la conoce", () => undefined, "No está en la red", SALIDA.mirar],
    ["la red la deshizo", (w) => (w.recibo = { status: "0x0", logs: [] }), "La plata sigue en la cuenta de origen", SALIDA.mirar],
    ["quemada, sin comprobante", (w) => (w.recibo = quemada), "En camino", SALIDA.enCamino],
    ["entró y no es un envío", (w) => (w.recibo = { status: "0x1", logs: [] }), "no es una quema", SALIDA.mirar],
    ["Circle la vio y no firmó", (w) => (w.circle = { message: "0x", attestation: "PENDING", status: "pending_confirmations" }), "En camino", SALIDA.enCamino],
    ["Circle pide esperar", (w) => (w.circleDice = 429), "seis minutos", SALIDA.enCamino],
    ["Circle no contesta", (w) => (w.circleDice = 500), "No contestó Circle", SALIDA.enCamino],
    ["con comprobante, sin usar", (w) => (w.circle = { message: mensaje(), attestation: firma("ab") }), `Falta la llegada: 1.66 dólares para ${COBROS}`, SALIDA.enCamino],
    ["con comprobante que todavía vale", (w) => (w.circle = { message: mensaje({ vence: 1_001n }), attestation: firma("ab") }), "Falta la llegada", SALIDA.enCamino],
    ["con comprobante vencido", (w) => (w.circle = { message: mensaje({ vence: 1_000n }), attestation: firma("ab") }), "venció y no se perdió nada", SALIDA.enCamino],
    ["el aviso no va al reenviador", (w) => (w.circle = { message: mensaje({ recibe: new Uint8Array(32).fill(7) }), attestation: firma("ab") }), "no se puede terminar", SALIDA.mirar],
    ["no lo atiende el contrato de Circle", (w) => (w.circle = { message: mensaje({ atiende: RED.transmisor }), attestation: firma("ab") }), "no lo atiende el contrato de Circle", SALIDA.mirar],
    ["no lo mandó el mensajero de Circle", (w) => (w.circle = { message: mensaje({ mensajero: `0x${"77".repeat(20)}` }), attestation: firma("ab") }), "no es una quema de dólares", SALIDA.mirar],
  ])("%s", async (_, preparar, dice, sale) => {
    const { w, ver } = mundo();
    preparar(w);
    expect(await ver()).toBe(sale);
    expect(w.dichos.join()).toContain(dice);
    expect(w.mandadas).toEqual([]);
  });

  it("usado: dice cuánto llegó, a quién y en qué transacción, también si lo mandó otro", async () => {
    const { w, ver } = mundo();
    w.circle = { message: mensaje(), attestation: firma("ab"), destinationMintTxHash: LLEGADA };
    w.usado = true;
    expect(await ver()).toBe(SALIDA.llego);
    expect(w.dichos).toEqual([`Llegó: 1.66 dólares a ${COBROS}, en la transacción ${LLEGADA}.`]);
  });

  it("uno de otra red, sin servidor en la tabla: alcanza con Circle, y resta lo que cobró", async () => {
    const { w, ver } = mundo();
    w.circle = { message: mensaje({ origen: 6, comision: 10_000n }), attestation: firma("ab") };
    expect(await ver("--dominio", "6")).toBe(SALIDA.enCamino);
    expect(w.dichos.join()).toContain("1.65 dólares");
    expect(w.pedidos.some((p) => p.includes("/v2/messages/6"))).toBe(true);
    // Con el número de otra red no es el mismo envío.
    expect(await ver()).toBe(SALIDA.mirar);
  });

  it("los dos pases de verdad de la red de prueba se leen enteros, a una cuenta y a un contrato", () => {
    for (const p of vectores.pases) {
      const l = leerAjeno(p.circle.messages[0]?.message as string, ARC.dominio, RED);
      expect(l.como).toBe("quema");
      if (l.como === "quema") expect([l.quema.nonce, /^[GC]/.test(l.quema.cuenta), l.quema.vence]).toEqual([nonceDelMensaje(p.circle.messages[0]?.message as string), true, 0]);
    }
  });

  it("a un contrato o a una cuenta con número vale, y a algo que Stellar no entiende no", () => {
    const aviso = (x: string) => leerAjeno(mensaje({ aviso: avisoPara(x) }), ARC.dominio, RED).como;
    const conNumero = StrKey.encodeMed25519PublicKey(Uint8Array.from([...StrKey.decodeEd25519PublicKey(COBROS), 0, 0, 0, 0, 0, 0, 0, 7]) as never);
    expect([aviso(CONTRATO), aviso(conNumero), aviso("GABC"), aviso(PAGA.secret())]).toEqual(["quema", "quema", "mal", "mal"]);
    expect(leerAjeno(mensaje({ aviso: new Uint8Array(0) }), ARC.dominio, RED).como).toBe("mal");
    for (const roto of ["", "0x", "0x12", mensaje().slice(0, 300)]) expect(leerAjeno(roto, ARC.dominio, RED).como).toBe("otro");
    expect(leerAjeno(aHex(deHex(mensaje()).map((b, i) => (i === 11 ? 3 : b))), ARC.dominio, RED)).toEqual({ como: "mal", por: "no va a Stellar" });
  });
});

describe("terminar de traerlo", () => {
  it("manda la llegada, espera a verla y dice cuánto llegó. La paga cualquiera", async () => {
    const { w, terminar } = mundo();
    w.circle = { message: mensaje(), attestation: firma("ab") };
    w.tiene = 30_000_000n;
    expect(await terminar(PAGA.secret(), "--si")).toBe(SALIDA.llego);
    expect(new Set(w.mandadas).size).toBe(1);
    // El número se dice antes de mandarla: si se corta la luz, se puede buscar.
    expect(w.dichos.at(-2)).toBe(`Mandando la transacción ${w.mandadas[0]}.`);
    expect(w.dichos.at(-1)).toBe(`Llegó: 1.66 dólares a ${COBROS}, en la transacción ${w.mandadas[0]}.`);
    expect(w.dichos.join()).not.toContain(PAGA.secret());
  });

  it("si no entra a tiempo, manda siempre la misma y dice que se puede volver a correr", async () => {
    const { w, terminar } = mundo();
    w.circle = { message: mensaje(), attestation: firma("ab") };
    w.tiene = 30_000_000n;
    w.entra = false;
    expect(await terminar(PAGA.secret(), "--si")).toBe(SALIDA.enCamino);
    expect(w.mandadas.length).toBeGreaterThan(5);
    expect(new Set(w.mandadas).size).toBe(1);
    expect(w.dichos.at(-1)).toContain("volvé a correr lo mismo");
  });

  it("un servidor solo que inventa que entró no alcanza para decir que llegó: sigue hasta que el comprobante figure usado", async () => {
    const no = mundo();
    no.w.circle = { message: mensaje(), attestation: firma("ab") };
    no.w.tiene = 30_000_000n;
    no.w.inventa = true;
    no.w.entra = false;
    expect(await no.terminar(PAGA.secret(), "--si")).toBe(SALIDA.enCamino);
    expect(no.w.dichos.join()).not.toContain("Llegó");
    expect(no.w.dichos.at(-1)).toContain("volvé a correr lo mismo");

    const si = mundo();
    si.w.circle = { message: mensaje(), attestation: firma("ab") };
    si.w.tiene = 30_000_000n;
    si.w.inventa = true;
    // Cada envío va a los dos servidores: entra en la tercera vuelta.
    si.w.entraEnLa = 5;
    expect(await si.terminar(PAGA.secret(), "--si")).toBe(SALIDA.llego);
    expect([si.w.mandadas.length, new Set(si.w.mandadas).size]).toEqual([6, 1]);
  });

  it("sin --si dice a quién y cuánto, y no manda nada", async () => {
    const { w, terminar } = mundo();
    w.circle = { message: mensaje(), attestation: firma("ab") };
    expect(await terminar(PAGA.secret())).toBe(SALIDA.enCamino);
    expect(w.dichos[0]).toContain(`Van a llegar 1.66 dólares a ${COBROS}`);
    expect(w.mandadas).toEqual([]);
  });

  it("sin la llave, o con una que no es, no manda nada y no la repite", async () => {
    for (const llave of [undefined, "", "SECRETO-MAL-ESCRITO"]) {
      const { w, terminar } = mundo();
      w.circle = { message: mensaje(), attestation: firma("ab") };
      expect(await terminar(llave, "--si")).toBe(SALIDA.mirar);
      expect(w.dichos.join()).toContain("PUENTE_LLAVE_LLEGADA");
      expect(w.dichos.join()).not.toContain("SECRETO");
      expect(w.mandadas).toEqual([]);
    }
  });

  it("si ya había llegado no manda nada", async () => {
    const { w, terminar } = mundo();
    w.circle = { message: mensaje(), attestation: firma("ab"), destinationMintTxHash: LLEGADA };
    w.usado = true;
    expect(await terminar(PAGA.secret(), "--si")).toBe(SALIDA.llego);
    expect(w.dichos.join()).toContain("Ya había llegado. No se mandó nada.");
    expect(w.mandadas).toEqual([]);
  });

  it("si la red dice que no, explica por qué y no manda", async () => {
    const { w, terminar } = mundo();
    w.circle = { message: mensaje(), attestation: firma("ab") };
    w.simulacion = "HostError: Error(Contract, #13)";
    expect(await terminar(PAGA.secret(), "--si")).toBe(SALIDA.mirar);
    expect(w.dichos.join()).toContain("la cuenta que recibe no existe");
    expect(w.mandadas).toEqual([]);
  });

  it.each([13, 6908])("un servidor solo que dice que no pasa o que ya llegó (%i) no lo frena: le pregunta al otro", async (numero) => {
    for (const segundo of [0, 1]) {
      const { w, terminar } = mundo();
      w.hora += segundo;
      w.circle = { message: mensaje(), attestation: firma("ab") };
      w.tiene = 30_000_000n;
      w.mentira = `HostError: Error(Contract, #${numero})`;
      expect(await terminar(PAGA.secret(), "--si"), w.dichos.join()).toBe(SALIDA.llego);
      expect(new Set(w.mandadas).size).toBe(1);
    }
  });

  it("si otro llegó primero, la red lo dice al simular", async () => {
    const { w, terminar } = mundo();
    w.circle = { message: mensaje(), attestation: firma("ab") };
    w.simulacion = "HostError: Error(Contract, #6908)";
    expect(await terminar(PAGA.secret(), "--si")).toBe(SALIDA.llego);
    expect(w.mandadas).toEqual([]);
  });

  it("la cuenta que paga no existe o no tiene: lo dice y no manda", async () => {
    const { w, terminar } = mundo();
    w.circle = { message: mensaje(), attestation: firma("ab") };
    expect(await terminar(PAGA.secret(), "--si")).toBe(SALIDA.mirar);
    w.tiene = 10_000_001n;
    expect(await terminar(PAGA.secret(), "--si")).toBe(SALIDA.mirar);
    expect(w.dichos.filter((d) => d.includes("XLM libres")).length).toBe(2);
    expect(w.mandadas).toEqual([]);
  });

  it("un comprobante vencido: pide otro una sola vez y espera el nuevo", async () => {
    const { w, terminar } = mundo();
    w.circle = { message: mensaje({ vence: 900n }), attestation: firma("ab") };
    w.tiene = 30_000_000n;
    w.alPedirOtro = () => void (w.circle = { message: mensaje({ vence: 0n }), attestation: firma("cd") });
    expect(await terminar(PAGA.secret(), "--si")).toBe(SALIDA.llego);
    expect(w.pedidos.filter((p) => p.startsWith("POST") && p.includes("/v2/reattest/"))).toEqual([`POST ${new URL(RED.circle).host}/v2/reattest/0x${"03".repeat(32)}`]);
    expect(w.dichos).toContain("El comprobante había vencido. Se pidió otro.");
  });
});

describe("lo que se escribe al correrlo", () => {
  it("mainnet y Polygon si no se dice otra cosa, y lo raro muestra cómo se usa", async () => {
    expect(leerPedido(["ver", NUMERO])).toMatchObject({ dominio: 7, red: { etapa: "mainnet" }, si: false });
    expect(leerPedido(["terminar", NUMERO.toUpperCase().replace("0X", "0x"), "--si", "--dominio", "6"])).toMatchObject({ dominio: 6, numero: NUMERO, si: true });
    for (const mal of [[], ["ver"], ["ver", "0x1"], ["borrar", NUMERO], ["ver", NUMERO, "--red", "otra"], ["ver", NUMERO, "--dominio", "x"], ["ver", NUMERO, "--destino", COBROS]]) expect(leerPedido(mal), mal.join(" ")).toBeNull();
    const dichos: string[] = [];
    expect(await correr(["ver"], { llave: undefined, decir: (l) => void dichos.push(l) })).toBe(SALIDA.mirar);
    expect(dichos.join()).toContain("Uso:");
  });
});
