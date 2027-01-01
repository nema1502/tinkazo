import { Keypair, StrKey } from "@stellar/stellar-sdk/base";
import { describe, expect, it } from "vitest";
import { type PasePedido, type Registro, cuentaDelAviso, esComprobante, nonceDelMensaje, revisarMensaje, revisarQuema } from "./mensaje";
import { type DatosDelMensaje, armarMensaje } from "./mundo-falso";
import { aHex, deHex, juntar } from "./octetos";
import { LLEGADAS, ORIGENES } from "./redes";
import { avisoPara } from "./sobre";
import vectores from "./vectores-de-prueba.json";

const ARC = ORIGENES["arc-de-prueba"];
const T = LLEGADAS.testnet;
const [aCuenta, aContrato] = vectores.pases as [(typeof vectores.pases)[number], (typeof vectores.pases)[number]];
const CONTRATO = "CDPFKUV7R5SCZHZHYCQOCQOOBQ6XXIAUFU3QRNQNZ2DRJ7ROVXN3MTS7";
const OTRA = Keypair.fromRawEd25519Seed(new Uint8Array(32).fill(3)).publicKey();
const pedido = (x: Partial<PasePedido> = {}): PasePedido => ({ red: ARC, llegada: T, cuenta: vectores.cuentaEvm, destino: vectores.cuentaStellar, monto: 2_000_000n, ...x });
const real = (p: (typeof vectores.pases)[number]) => p.circle.messages[0] as (typeof vectores.pases)[number]["circle"]["messages"][number];
const reenviador = Uint8Array.from(StrKey.decodeContract(T.reenviador));
const datos = (): DatosDelMensaje => ({ origen: 26, destino: 27, nonce: deHex(real(aCuenta).eventNonce), mensajero: ARC.mensajero, atiende: T.acunador, llama: reenviador, moneda: ARC.dolar, recibe: reenviador, monto: 2_000_000n, cuenta: vectores.cuentaEvm, aviso: avisoPara(vectores.cuentaStellar) });

describe("el mensaje de Circle", () => {
  it("los dos de la red de prueba dicen lo que se pidió", () => {
    expect(revisarMensaje(real(aCuenta).message, pedido())).toBeNull();
    expect(revisarMensaje(real(aContrato).message, pedido({ destino: CONTRATO, monto: 500_000n }))).toBeNull();
    expect(nonceDelMensaje(real(aCuenta).message)).toBe(real(aCuenta).eventNonce);
  });

  it("el de mentira que usan las pruebas es igual al de verdad, byte por byte", () => {
    expect(armarMensaje(datos())).toBe(real(aCuenta).message);
    expect(armarMensaje({ ...datos(), nonce: deHex(real(aContrato).eventNonce), monto: 500_000n, aviso: avisoPara(CONTRATO) })).toBe(real(aContrato).message);
  });

  it.each<[string, Partial<DatosDelMensaje>]>([
    ["origen", { origen: 7 }],
    ["dominio", { destino: 26 }],
    ["nonce", { nonce: new Uint8Array(32) }],
    ["mensajero", { mensajero: ARC.dolar }],
    ["atiende", { atiende: T.transmisor }],
    ["llama", { llama: new Uint8Array(32) }],
    ["firmeza", { firmezaPedida: 1000 }],
    ["firmeza", { firmeza: 1000 }],
    ["moneda", { moneda: ARC.mensajero }],
    ["recibe", { recibe: Uint8Array.from(StrKey.decodeEd25519PublicKey(OTRA)) }],
    ["monto", { monto: 1_999_999n }],
    ["cuenta", { cuenta: ARC.dolar }],
    ["comision-de-circle", { comisionMaxima: 1n }],
    ["comision-de-circle", { comision: 1n }],
    ["vence", { vence: 9n }],
    ["destino", { aviso: avisoPara(OTRA) }],
    ["destino", { aviso: new Uint8Array(0) }],
    ["destino", { aviso: juntar(avisoPara(vectores.cuentaStellar), Uint8Array.of(0)) }],
  ])("rechaza otro dato: %s", (palabra, cambio) => {
    expect(revisarMensaje(armarMensaje({ ...datos(), ...cambio }), pedido())).toBe(palabra);
  });

  it("rechaza lo que no es un mensaje", () => {
    expect(revisarMensaje("0x", pedido())).toBe("corto");
    expect(revisarMensaje("hola", pedido())).toBe("ilegible");
    expect(revisarMensaje(real(aCuenta).message.replace("0x00000001", "0x00000000"), pedido())).toBe("version");
  });

  it("el comprobante son firmas de 65 bytes", () => {
    expect(esComprobante(real(aCuenta).attestation)).toBe(true);
    for (const x of ["0x", "PENDING", null, "0xabcd", real(aCuenta).attestation.slice(0, -2)]) expect(esComprobante(x)).toBe(false);
  });

  it("el aviso se lee solo si tiene la forma exacta", () => {
    expect(cuentaDelAviso(avisoPara(OTRA))).toBe(OTRA);
    expect(cuentaDelAviso(avisoPara(OTRA).slice(0, -1))).toBeNull();
    const conVersion = avisoPara(OTRA);
    conVersion[27] = 1;
    expect(cuentaDelAviso(conVersion)).toBeNull();
  });
});

describe("la quema en el recibo", () => {
  const registros = aCuenta.recibo.logs as Registro[];
  const quema = registros[registros.length - 1] as Registro;

  it("las dos de la red de prueba son las pedidas", () => {
    expect(revisarQuema(registros, pedido())).toBeNull();
    expect(revisarQuema(aContrato.recibo.logs, pedido({ destino: CONTRATO, monto: 500_000n }))).toBeNull();
  });

  it("no vale otra, ninguna, dos, ni una de otro contrato", () => {
    expect(revisarQuema([], pedido())).toBe("sin-quema");
    expect(revisarQuema([quema, quema], pedido())).toBe("sin-quema");
    expect(revisarQuema([{ ...quema, address: ARC.dolar }], pedido())).toBe("sin-quema");
    expect(revisarQuema(vectores.permiso.recibo.logs, pedido())).toBe("sin-quema");
    expect(revisarQuema(registros, pedido({ monto: 1n }))).toBe("monto");
    expect(revisarQuema(registros, pedido({ cuenta: ARC.dolar }))).toBe("cuenta");
    expect(revisarQuema(registros, pedido({ destino: OTRA }))).toBe("destino");
    expect(revisarQuema(registros, pedido({ llegada: { ...T, acunador: T.transmisor } }))).toBe("atiende");
    expect(revisarQuema(registros, pedido({ llegada: LLEGADAS.mainnet }))).toBe("recibe");
    expect(revisarQuema([{ ...quema, topics: quema.topics.slice(0, 3) }], pedido())).toBe("ilegible");
    expect(revisarQuema([{ ...quema, data: aHex(deHex(quema.data).slice(0, 64)) }], pedido())).toBe("corto");
  });

  it.each([
    [2, "dominio"],
    [4, "llama"],
    [5, "comision-de-circle"],
    [6, "ilegible"],
    [7, "ilegible"],
  ])("la palabra %i cambiada: %s", (i, palabra) => {
    const d = deHex(quema.data);
    d.set(new Uint8Array(32).fill(1), 32 * i);
    expect(revisarQuema([{ ...quema, data: aHex(d) }], pedido())).toBe(palabra);
  });
});
