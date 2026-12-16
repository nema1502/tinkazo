import { p256 } from "@noble/curves/nist.js";
import { Address, StrKey, hash, xdr } from "@stellar/stellar-sdk/base";
import { KNOWN_AUTH_DIGEST_SCHEMES, computeEntryAuthDigest, signAuthEntryWithSigners, signerToScVal } from "smart-account-kit";
import { describe, expect, it } from "vitest";
// El kit es el oráculo de estas pruebas. Estas dos funciones son las que usa su firma con passkey y no están en lo que
// exporta: se importan por su archivo, en la versión exacta que fija el sitio. Ninguna página del sitio importa el kit.
import { buildWebAuthnSignatureBytes } from "../../node_modules/smart-account-kit/dist/kit/auth-payload.js";
import { compactSignature } from "../../node_modules/smart-account-kit/dist/utils.js";
import { aBase64url } from "./contrato-portero";
import {
  ErrorDeFirma,
  ORDEN_P256,
  REGLAS_DE_CONTEXTO,
  bytesDelFirmante,
  comprobarFirma,
  derA64,
  entradaFirmada,
  esPuntoP256,
  firmaCompactaValida,
  firmaDeLaEntrada,
  firmanteExterno,
  firmarEntrada,
  leerFirma,
  resumenDeEntrada,
  type FirmaEsperada,
} from "./firma";
import { CODIGO_CUENTA, NOMBRES_DE_RED, REDES_DE_LLAVE, type NombreDeRed } from "./redes";

/**
 * Los vectores de la firma de la passkey: el resumen y la entrada firmada que arma `firma.ts` con el SDK 17 tienen que dar
 * los mismos bytes que `computeEntryAuthDigest` y `signAuthEntryWithSigners` del kit 0.10.0 (con su SDK 16), con
 * credenciales V1 y V2, en las dos redes. El firmante es una llave P-256 de programa, determinista, que arma lo mismo que
 * un autenticador: datos del autenticador, JSON del cliente con el resumen como desafío y la firma en DER.
 */

const hex = (b: Uint8Array): string => Array.from(b, (n) => n.toString(16).padStart(2, "0")).join("");
const deHex = (h: string): Uint8Array => Uint8Array.from(h.match(/../g) ?? [], (x) => parseInt(x, 16));
const concatenar = (...partes: Uint8Array[]): Uint8Array => {
  const salida = new Uint8Array(partes.reduce((s, p) => s + p.length, 0));
  let i = 0;
  for (const p of partes) {
    salida.set(p, i);
    i += p.length;
  }
  return salida;
};
const texto = (s: string): Uint8Array => new TextEncoder().encode(s);
/** Una copia con su propio ArrayBuffer: lo que pide WebCrypto. */
const propia = (b: Uint8Array): Uint8Array<ArrayBuffer> => new Uint8Array(b);
const verificaConWebCrypto = async (llave: Uint8Array, firma64: Uint8Array, mensaje: Uint8Array): Promise<boolean> => {
  const k = await crypto.subtle.importKey("raw", propia(llave), { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
  return crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, k, propia(firma64), propia(mensaje));
};

const SECRETA = hash(texto("tinkazo-vector-p256-1"));
const LLAVE = p256.getPublicKey(SECRETA, false);
const CREDENCIAL = Uint8Array.from({ length: 20 }, (_, i) => (i * 37 + 11) % 256);
const CREDENCIAL_LARGA = Uint8Array.from({ length: 191 }, (_, i) => (i * 13 + 5) % 256);
const CUENTA = StrKey.encodeContract(hash(texto("tinkazo-vector-cuenta")));
const LISTA = hash(texto("tinkazo-vector-lista"));
const VENCE = 1_234_567;
const RP_ID = "tinkazo.app";
const ORIGEN = "https://tinkazo.app";

type Tipo = "v1" | "v2";

/** La entrada que arma el sitio: `seal` del contrato oficial de la red, sin subllamadas, con la firma vacía. */
function entradaDeSello(red: NombreDeRed, tipo: Tipo, nonce: bigint, cuenta = CUENTA): xdr.SorobanAuthorizationEntry {
  const args = [
    xdr.ScVal.scvAddress(Address.fromString(cuenta).toScAddress()),
    xdr.ScVal.scvBytes(LISTA),
    xdr.ScVal.scvU32(120),
    xdr.ScVal.scvU32(3),
    xdr.ScVal.scvU64(5_000_000n),
    xdr.ScVal.scvString("Premio de prueba"),
  ];
  const funcion = xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(
    new xdr.InvokeContractArgs({ contractAddress: Address.fromString(REDES_DE_LLAVE[red].contrato).toScAddress(), functionName: "seal", args }),
  );
  const raiz = new xdr.SorobanAuthorizedInvocation({ function: funcion, subInvocations: [] });
  const credenciales = new xdr.SorobanAddressCredentials({ address: Address.fromString(cuenta).toScAddress(), nonce, signatureExpirationLedger: 0, signature: xdr.ScVal.scvVoid() });
  return new xdr.SorobanAuthorizationEntry({
    credentials: tipo === "v1" ? xdr.SorobanCredentials.sorobanCredentialsAddress(credenciales) : xdr.SorobanCredentials.sorobanCredentialsAddressV2(credenciales),
    rootInvocation: raiz,
  });
}

/** Los datos del autenticador: el hash del RP ID, las banderas (presencia y verificación) y el contador. */
const datosDelAutenticador = (contador = 7): Uint8Array => concatenar(hash(texto(RP_ID)), Uint8Array.of(0x05), Uint8Array.of(0, 0, 0, contador));
const jsonDelCliente = (resumen: Uint8Array): Uint8Array => texto(JSON.stringify({ type: "webauthn.get", challenge: aBase64url(resumen), origin: ORIGEN, crossOrigin: false }));

/** Un entero en DER: mínimo, con un cero delante si el primer bit está prendido. */
function enteroDer(n: bigint): Uint8Array {
  let h = n.toString(16);
  if (h.length % 2) h = `0${h}`;
  const b = deHex(h);
  return (b[0] ?? 0) & 0x80 ? concatenar(Uint8Array.of(0), b) : b;
}
const firmaDer = (r: bigint, s: bigint): Uint8Array => {
  const R = enteroDer(r);
  const S = enteroDer(s);
  return concatenar(Uint8Array.of(0x30, 4 + R.length + S.length, 0x02, R.length), R, Uint8Array.of(0x02, S.length), S);
};

/** Lo que devuelve un autenticador para este resumen. Con `altaS` la firma sale con s alto (n − s), que también es válida. */
function desbloqueo(resumen: Uint8Array, altaS = false, contador = 7): { authenticatorData: Uint8Array; clientDataJSON: Uint8Array; der: Uint8Array } {
  const authenticatorData = datosDelAutenticador(contador);
  const clientDataJSON = jsonDelCliente(resumen);
  const compacta = p256.sign(concatenar(authenticatorData, hash(clientDataJSON)), SECRETA, { prehash: true, lowS: true });
  const r = BigInt(`0x${hex(compacta.slice(0, 32))}`);
  const s = BigInt(`0x${hex(compacta.slice(32))}`);
  return { authenticatorData, clientDataJSON, der: firmaDer(r, altaS ? ORDEN_P256 - s : s) };
}

/** El firmante de programa, con la forma que pide el kit: su clave en la cuenta y los bytes que pone por un resumen. */
function firmanteDelKit(credencial: Uint8Array, altaS: boolean, verificador: string) {
  return {
    signer: { tag: "External" as const, values: [verificador, Buffer.from(concatenar(LLAVE, credencial))] as const },
    signAuthDigest(resumen: Buffer): Buffer {
      const d = desbloqueo(Uint8Array.from(resumen), altaS);
      return buildWebAuthnSignatureBytes({
        authenticator_data: Buffer.from(d.authenticatorData),
        client_data: Buffer.from(d.clientDataJSON),
        signature: Buffer.from(compactSignature(Buffer.from(d.der))),
      });
    },
  };
}

async function firmadaPorElKit(red: NombreDeRed, entrada: xdr.SorobanAuthorizationEntry, credencial: Uint8Array, altaS: boolean): Promise<string> {
  const r = REDES_DE_LLAVE[red];
  return signAuthEntryWithSigners(entrada.toXdr("base64"), [firmanteDelKit(credencial, altaS, r.verificador)], {
    networkPassphrase: r.passphrase,
    authDigestScheme: "preimage-v1",
    contextRuleIds: [...REGLAS_DE_CONTEXTO],
    expiration: VENCE,
  }) as Promise<string>;
}

function firmadaPropia(red: NombreDeRed, entrada: xdr.SorobanAuthorizationEntry, credencial: Uint8Array, altaS: boolean): xdr.SorobanAuthorizationEntry {
  const r = REDES_DE_LLAVE[red];
  const { resumen } = resumenDeEntrada(entrada, VENCE, r.passphrase);
  const d = desbloqueo(resumen, altaS);
  return firmarEntrada(entrada, VENCE, { verificador: r.verificador, llave: LLAVE, credencial, authenticatorData: d.authenticatorData, clientDataJSON: d.clientDataJSON, der: d.der });
}

const CASOS = NOMBRES_DE_RED.flatMap((red) => (["v1", "v2"] as const).map((tipo) => ({ red, tipo })));
const NONCES = [0n, 1n, -1n, 2n ** 63n - 1n, -(2n ** 63n), 6_917_529_027_641_081_856n];

/**
 * Los vectores fijos: sha256 de la entrada firmada en XDR, por red y tipo, con el nonce 0x6000000000000000 y la credencial
 * de 20 bytes. Salen del kit 0.10.0: si el kit o `firma.ts` cambian, la prueba de los mismos bytes lo dice primero, y esta
 * lo dice aunque cambien los dos a la vez.
 */
const VECTORES: Record<string, string> = {
  "testnet/v1": "f0fc68b88e08aa014606a4ded5f41c8b907927d62043e6ae0d3a074a65e9131e",
  "testnet/v2": "e580319de57c246d0854494a4b973ca2a359925068522cf155254f10cba98b8f",
  "mainnet/v1": "1f99fcc26660be491a6a4f2ab4a5c7d55a4c25a4a01eace96748453006a2dcf4",
  "mainnet/v2": "3c89ba68ed6348c509378b5bc2b9ec844d0be4ed7e1ded5995663ca312a6b649",
};

describe("el código de la cuenta firma con preimage-v1", () => {
  it("el kit le da al código c514d35e el esquema preimage-v1, el que escribe firma.ts", () => {
    expect((KNOWN_AUTH_DIGEST_SCHEMES as Record<string, string>)[CODIGO_CUENTA]).toBe("preimage-v1");
  });
});

describe("el resumen: los mismos bytes que computeEntryAuthDigest del kit", () => {
  for (const { red, tipo } of CASOS) {
    it(`${red}, credencial ${tipo}: carga, preimagen y resumen, con nonces de borde`, () => {
      const passphrase = REDES_DE_LLAVE[red].passphrase;
      for (const nonce of NONCES) {
        const entrada = entradaDeSello(red, tipo, nonce);
        const antes = entrada.toXdr("base64");
        const mio = resumenDeEntrada(entrada, VENCE, passphrase);
        const kit = computeEntryAuthDigest(passphrase, antes, VENCE, [...REGLAS_DE_CONTEXTO], "preimage-v1");
        expect(hex(mio.carga), `carga ${nonce}`).toBe(hex(kit.signaturePayload));
        expect(hex(mio.preimagen.toXdr()), `preimagen ${nonce}`).toBe(hex(kit.delegatedAuthArgs[0]?.toXDR() ?? new Uint8Array()));
        expect(hex(mio.resumen), `resumen ${nonce}`).toBe(hex(kit.authDigest));
        expect(mio.cuenta).toBe(CUENTA);
        // El resumen no cambia la entrada.
        expect(entrada.toXdr("base64")).toBe(antes);
      }
    });
  }

  it("V1 y V2 dan resúmenes distintos para la misma entrada: la V2 ata la dirección", () => {
    const p = REDES_DE_LLAVE.testnet.passphrase;
    expect(hex(resumenDeEntrada(entradaDeSello("testnet", "v1", 5n), VENCE, p).resumen)).not.toBe(hex(resumenDeEntrada(entradaDeSello("testnet", "v2", 5n), VENCE, p).resumen));
  });

  it("cambiar la red, el vencimiento, el nonce o la cuenta cambia el resumen", () => {
    const base = hex(resumenDeEntrada(entradaDeSello("testnet", "v2", 5n), VENCE, REDES_DE_LLAVE.testnet.passphrase).resumen);
    expect(hex(resumenDeEntrada(entradaDeSello("testnet", "v2", 5n), VENCE, REDES_DE_LLAVE.mainnet.passphrase).resumen)).not.toBe(base);
    expect(hex(resumenDeEntrada(entradaDeSello("testnet", "v2", 5n), VENCE + 1, REDES_DE_LLAVE.testnet.passphrase).resumen)).not.toBe(base);
    expect(hex(resumenDeEntrada(entradaDeSello("testnet", "v2", 6n), VENCE, REDES_DE_LLAVE.testnet.passphrase).resumen)).not.toBe(base);
    const otra = StrKey.encodeContract(hash(texto("otra-cuenta")));
    expect(hex(resumenDeEntrada(entradaDeSello("testnet", "v2", 5n, otra), VENCE, REDES_DE_LLAVE.testnet.passphrase).resumen)).not.toBe(base);
  });

  it("no resume lo que no es una entrada de dirección de una C, ni un vencimiento fuera de un u32", () => {
    const p = REDES_DE_LLAVE.testnet.passphrase;
    const v2 = entradaDeSello("testnet", "v2", 5n);
    const deOrigen = new xdr.SorobanAuthorizationEntry({ credentials: xdr.SorobanCredentials.sorobanCredentialsSourceAccount(), rootInvocation: v2.rootInvocation });
    expect(() => resumenDeEntrada(deOrigen, VENCE, p)).toThrow(ErrorDeFirma);
    const conG = new xdr.SorobanAuthorizationEntry({
      credentials: xdr.SorobanCredentials.sorobanCredentialsAddressV2(
        new xdr.SorobanAddressCredentials({ address: Address.fromString(StrKey.encodeEd25519PublicKey(hash(texto("g")))).toScAddress(), nonce: 1n, signatureExpirationLedger: 0, signature: xdr.ScVal.scvVoid() }),
      ),
      rootInvocation: v2.rootInvocation,
    });
    expect(() => resumenDeEntrada(conG, VENCE, p)).toThrow(/firma-cuenta/);
    for (const vence of [0, -1, 2 ** 32, 1.5, Number.NaN]) expect(() => resumenDeEntrada(v2, vence, p), String(vence)).toThrow(/firma-vencimiento/);
  });
});

describe("la entrada firmada: los mismos bytes que signAuthEntryWithSigners del kit", () => {
  for (const { red, tipo } of CASOS) {
    it(`${red}, credencial ${tipo}: con s bajo, con s alto y con la credencial de 191 bytes`, async () => {
      for (const [credencial, altaS] of [
        [CREDENCIAL, false],
        [CREDENCIAL, true],
        [CREDENCIAL_LARGA, false],
      ] as const) {
        for (const nonce of [0n, -(2n ** 63n), 6_917_529_027_641_081_856n]) {
          const entrada = entradaDeSello(red, tipo, nonce);
          const delKit = await firmadaPorElKit(red, entrada, credencial, altaS);
          const propia = firmadaPropia(red, entrada, credencial, altaS);
          expect(propia.toXdr("base64"), `${credencial.length} bytes, s ${altaS ? "alto" : "bajo"}, nonce ${nonce}`).toBe(delKit);
        }
      }
    });
  }

  it("los vectores fijos: el hash de la entrada firmada no se mueve", async () => {
    const hallados: Record<string, string> = {};
    for (const { red, tipo } of CASOS) {
      const entrada = entradaDeSello(red, tipo, 6_917_529_027_641_081_856n);
      hallados[`${red}/${tipo}`] = hex(hash(firmadaPropia(red, entrada, CREDENCIAL, false).toXdr()));
      expect(hex(hash(Uint8Array.from(Buffer.from(await firmadaPorElKit(red, entrada, CREDENCIAL, false), "base64"))))).toBe(hallados[`${red}/${tipo}`]);
    }
    expect(hallados).toEqual(VECTORES);
  });

  it("el firmante es el que escribe signerToScVal del kit", () => {
    for (const red of NOMBRES_DE_RED) {
      const v = REDES_DE_LLAVE[red].verificador;
      const delKit = signerToScVal({ tag: "External", values: [v, Buffer.from(concatenar(LLAVE, CREDENCIAL))] });
      expect(hex(firmanteExterno(v, LLAVE, CREDENCIAL).toXdr())).toBe(hex(delKit.toXDR()));
    }
  });

  it("la firma que queda en la entrada verifica con WebCrypto contra la llave, también la que llegó con s alto", async () => {
    for (const altaS of [false, true]) {
      const entrada = entradaDeSello("mainnet", "v2", 9n);
      const leida = leerFirma(firmadaPropia("mainnet", entrada, CREDENCIAL, altaS));
      const mensaje = concatenar(leida.partes.authenticatorData, hash(leida.partes.clientDataJSON));
      expect(await verificaConWebCrypto(LLAVE, leida.partes.firma, mensaje), `s ${altaS ? "alto" : "bajo"}`).toBe(true);
      // Y el s que quedó es el bajo.
      expect(BigInt(`0x${hex(leida.partes.firma.slice(32))}`) <= ORDEN_P256 / 2n).toBe(true);
    }
  });

  it("solo firma una entrada sin firma, y la firma propia conserva tipo, dirección, nonce y raíz", () => {
    const entrada = entradaDeSello("testnet", "v2", 42n);
    const firmada = firmadaPropia("testnet", entrada, CREDENCIAL, false);
    expect(firmada.credentials.type).toBe("sorobanCredentialsAddressV2");
    expect(hex(firmada.rootInvocation.toXdr())).toBe(hex(entrada.rootInvocation.toXdr()));
    if (firmada.credentials.type !== "sorobanCredentialsAddressV2") throw new Error("tipo");
    expect(firmada.credentials.addressV2.nonce).toBe(42n);
    expect(firmada.credentials.addressV2.signatureExpirationLedger).toBe(VENCE);
    expect(() => entradaFirmada(firmada, VENCE, xdr.ScVal.scvVoid())).toThrow(/firma-ya-firmada/);
  });
});

describe("leer la firma de una entrada", () => {
  it("lee lo que firmó el kit: verificador, llave, credencial y las partes de WebAuthn", async () => {
    for (const { red, tipo } of CASOS) {
      const entrada = entradaDeSello(red, tipo, 3n);
      const delKit = xdr.SorobanAuthorizationEntry.fromXdr(await firmadaPorElKit(red, entrada, CREDENCIAL_LARGA, true), "base64");
      const leida = leerFirma(delKit);
      expect(leida.verificador).toBe(REDES_DE_LLAVE[red].verificador);
      expect(hex(leida.llave)).toBe(hex(LLAVE));
      expect(hex(leida.credencial)).toBe(hex(CREDENCIAL_LARGA));
      expect(leida.reglas).toEqual([0]);
      const { resumen } = resumenDeEntrada(entrada, VENCE, REDES_DE_LLAVE[red].passphrase);
      const d = desbloqueo(resumen, true);
      expect(hex(leida.partes.authenticatorData)).toBe(hex(d.authenticatorData));
      expect(hex(leida.partes.clientDataJSON)).toBe(hex(d.clientDataJSON));
      expect(hex(leida.partes.firma)).toBe(hex(derA64(d.der)));
    }
  });

  /** Una entrada con la firma reemplazada por `firma`. */
  const conFirma = (firma: xdr.ScVal): xdr.SorobanAuthorizationEntry => entradaFirmada(entradaDeSello("testnet", "v2", 1n), VENCE, firma);
  const v = REDES_DE_LLAVE.testnet.verificador;
  const bytes = bytesDelFirmante({ authenticatorData: datosDelAutenticador(), clientDataJSON: texto("{}"), firma: new Uint8Array(64).fill(1) });
  const firmante = firmanteExterno(v, LLAVE, CREDENCIAL);

  it("la forma buena se lee", () => {
    expect(leerFirma(conFirma(firmaDeLaEntrada(firmante, bytes))).credencial).toEqual(CREDENCIAL);
  });

  it("rechaza dos firmantes, otra regla, un firmante delegado, una clave de más y bytes que no son las tres partes", () => {
    const otro = firmanteExterno(v, LLAVE, Uint8Array.of(9, 9, 9));
    const dos = xdr.ScVal.scvMap([
      new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol("context_rule_ids"), val: xdr.ScVal.scvVec([xdr.ScVal.scvU32(0)]) }),
      new xdr.ScMapEntry({
        key: xdr.ScVal.scvSymbol("signers"),
        val: xdr.ScVal.scvMap([new xdr.ScMapEntry({ key: firmante, val: xdr.ScVal.scvBytes(bytes) }), new xdr.ScMapEntry({ key: otro, val: xdr.ScVal.scvBytes(bytes) })]),
      }),
    ]);
    expect(() => leerFirma(conFirma(dos))).toThrow(/firma-firmantes/);
    expect(() => leerFirma(conFirma(firmaDeLaEntrada(firmante, bytes, [1])))).toThrow(/firma-reglas/);
    expect(() => leerFirma(conFirma(firmaDeLaEntrada(firmante, bytes, [0, 1])))).toThrow(/firma-reglas/);
    const delegado = xdr.ScVal.scvVec([xdr.ScVal.scvSymbol("Delegated"), xdr.ScVal.scvAddress(Address.fromString(CUENTA).toScAddress())]);
    expect(() => leerFirma(conFirma(firmaDeLaEntrada(delegado, bytes)))).toThrow(/firma-firmante/);
    const deMas = xdr.ScVal.scvMap([
      new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol("context_rule_ids"), val: xdr.ScVal.scvVec([xdr.ScVal.scvU32(0)]) }),
      new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol("extra"), val: xdr.ScVal.scvVoid() }),
      new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol("signers"), val: xdr.ScVal.scvMap([]) }),
    ]);
    expect(() => leerFirma(conFirma(deMas))).toThrow(/firma-forma/);
    expect(() => leerFirma(conFirma(firmaDeLaEntrada(firmante, Uint8Array.of(1, 2, 3))))).toThrow(/firma-bytes/);
    expect(() => leerFirma(entradaDeSello("testnet", "v2", 1n))).toThrow(/firma-forma/);
  });

  it("no arma un firmante con una llave que no es P-256 sin comprimir ni con una credencial vacía o de más de 191 bytes", () => {
    expect(() => firmanteExterno(v, LLAVE.slice(1), CREDENCIAL)).toThrow(/firma-llave/);
    expect(() => firmanteExterno(v, Uint8Array.of(0x02, ...LLAVE.slice(1)), CREDENCIAL)).toThrow(/firma-llave/);
    expect(() => firmanteExterno(v, LLAVE, new Uint8Array(0))).toThrow(/firma-credencial/);
    expect(() => firmanteExterno(v, LLAVE, new Uint8Array(192))).toThrow(/firma-credencial/);
    expect(() => firmanteExterno(StrKey.encodeEd25519PublicKey(hash(texto("no-es-un-contrato"))), LLAVE, CREDENCIAL)).toThrow(/firma-verificador/);
    expect(() => bytesDelFirmante({ authenticatorData: datosDelAutenticador(), clientDataJSON: texto("{}"), firma: new Uint8Array(63) })).toThrow(/firma-firma-64/);
  });
});

describe("de DER a 64 bytes con s bajo: lo mismo que compactSignature del kit", () => {
  /** El resultado del kit, o "lanza". */
  const delKit = (der: Uint8Array): string => {
    try {
      return hex(compactSignature(Buffer.from(der)));
    } catch {
      return "lanza";
    }
  };
  const propio = (der: Uint8Array): string => {
    try {
      return hex(derA64(der));
    } catch (e) {
      expect(e).toBeInstanceOf(ErrorDeFirma);
      return "lanza";
    }
  };
  const n = ORDEN_P256;
  const mitad = n / 2n;
  const r = 0x1234_5678_9abc_def0_1234_5678_9abc_def0_1234_5678_9abc_def0_1234_5678_9abc_def0n;
  const bordes: Array<[string, Uint8Array]> = [
    ["s bajo", firmaDer(r, 5n)],
    ["s alto", firmaDer(r, n - 5n)],
    ["s justo en la mitad", firmaDer(r, mitad)],
    ["s uno más que la mitad", firmaDer(r, mitad + 1n)],
    ["s = n - 1", firmaDer(r, n - 1n)],
    ["r con el primer bit prendido (33 bytes)", firmaDer(n - 7n, 9n)],
    ["r corto", firmaDer(0xabn, 9n)],
    ["r = 1 y s = 1", firmaDer(1n, 1n)],
    ["r = 0", firmaDer(0n, 9n)],
    ["s = 0", firmaDer(r, 0n)],
    ["r = n", firmaDer(n, 9n)],
    ["s = n", firmaDer(r, n)],
    ["sin secuencia", Uint8Array.of(0x31, ...firmaDer(r, 5n).slice(1))],
    ["largo de más", Uint8Array.of(...firmaDer(r, 5n), 0)],
    ["largo en forma larga", Uint8Array.of(0x30, 0x81, ...firmaDer(r, 5n).slice(2))],
    ["sin etiqueta de r", (() => { const d = firmaDer(r, 5n); d[2] = 0x03; return d; })()],
    ["sin etiqueta de s", (() => { const d = firmaDer(r, 5n); d[4 + (d[3] ?? 0)] = 0x03; return d; })()],
    ["r con largo 0", Uint8Array.of(0x30, 0x06, 0x02, 0x00, 0x02, 0x02, 0x00, 0x05)],
    ["cortada", firmaDer(r, 5n).slice(0, 20)],
    ["muy corta", Uint8Array.of(0x30, 0x04, 0x02, 0x01, 0x01, 0x02)],
    ["vacía", new Uint8Array(0)],
    ["r de 34 bytes", Uint8Array.of(0x30, 0x27, 0x02, 0x22, 0, 0, ...new Uint8Array(32).fill(1), 0x02, 0x01, 0x05)],
  ];

  for (const [nombre, der] of bordes) {
    it(nombre, () => {
      expect(propio(der)).toBe(delKit(der));
    });
  }

  it("DER estricto, más que el kit: un INTEGER negativo o con un cero que sobra lanza, y el cero de signo de 33 bytes vale", () => {
    const n33 = firmaDer(n - 7n, 9n);
    expect(n33[3]).toBe(33);
    expect(propio(n33)).toBe(delKit(n33));
    expect(propio(n33)).not.toBe("lanza");
    const laxos: Array<[string, Uint8Array, RegExp]> = [
      ["r negativo (02 01 80)", Uint8Array.of(0x30, 0x06, 0x02, 0x01, 0x80, 0x02, 0x01, 0x01), /der-r-negativo/],
      ["r con un cero que sobra (02 02 00 01)", Uint8Array.of(0x30, 0x07, 0x02, 0x02, 0x00, 0x01, 0x02, 0x01, 0x01), /der-r-relleno/],
      ["s negativo", Uint8Array.of(0x30, 0x06, 0x02, 0x01, 0x01, 0x02, 0x01, 0x80), /der-s-negativo/],
      ["s con un cero que sobra", Uint8Array.of(0x30, 0x07, 0x02, 0x01, 0x01, 0x02, 0x02, 0x00, 0x01), /der-s-relleno/],
      ["r de 33 bytes con un cero que sobra", Uint8Array.of(0x30, 0x26, 0x02, 0x21, 0x00, 0x7f, ...new Uint8Array(31).fill(1), 0x02, 0x01, 0x05), /der-r-relleno/],
    ];
    for (const [nombre, der, error] of laxos) {
      expect(() => derA64(der), nombre).toThrow(error);
      // El kit los acepta: acá se es más estricto a propósito, y un autenticador de verdad nunca los escribe.
      expect(delKit(der), nombre).not.toBe("lanza");
    }
  });

  it("doscientas firmas reales, la mitad con s alto, dan lo mismo y verifican", async () => {
    let semilla = hash(texto("tinkazo-vector-der"));
    for (let i = 0; i < 200; i++) {
      semilla = hash(semilla);
      const compacta = p256.sign(semilla, SECRETA, { prehash: true, lowS: true });
      const rr = BigInt(`0x${hex(compacta.slice(0, 32))}`);
      const ss = BigInt(`0x${hex(compacta.slice(32))}`);
      const der = firmaDer(rr, i % 2 ? n - ss : ss);
      expect(propio(der), String(i)).toBe(delKit(der));
      expect(await verificaConWebCrypto(LLAVE, derA64(der), semilla), String(i)).toBe(true);
    }
  });
});

// ---------- la llave en la curva y la firma en rango ----------

/** Una llave con la y cambiada en un bit: sigue empezando con 04 y mide 65, pero ya no está en la curva. */
const LLAVE_FUERA = (() => {
  const l = Uint8Array.from(LLAVE);
  l[64] = (l[64] ?? 0) ^ 1;
  return l;
})();
const n = ORDEN_P256;
const firma64 = (r: bigint, s: bigint): Uint8Array => {
  const salida = new Uint8Array(64);
  salida.set(deHex(r.toString(16).padStart(64, "0")), 0);
  salida.set(deHex(s.toString(16).padStart(64, "0")), 32);
  return salida;
};

describe("la llave tiene que ser un punto de P-256 y la firma tiene que estar en rango y con s bajo", () => {
  it("esPuntoP256: la llave de las pruebas y el generador sí; una y cambiada, un x fuera del cuerpo, 64 bytes o 02 delante, no", () => {
    expect(esPuntoP256(LLAVE)).toBe(true);
    expect(esPuntoP256(deHex("046b17d1f2e12c4247f8bce6e563a440f277037d812deb33a0f4a13945d898c2964fe342e2fe1a7f9b8ee7eb4a7c0f9e162bce33576b315ececbb6406837bf51f5"))).toBe(true);
    expect(esPuntoP256(LLAVE_FUERA)).toBe(false);
    expect(esPuntoP256(Uint8Array.of(0x04, ...new Uint8Array(64).fill(0xff)))).toBe(false);
    expect(esPuntoP256(LLAVE.slice(1))).toBe(false);
    expect(esPuntoP256(Uint8Array.of(0x02, ...LLAVE.slice(1)))).toBe(false);
    expect(esPuntoP256(new Uint8Array(65))).toBe(false);
  });

  it("firmaCompactaValida: r y s entre 1 y n − 1, y s hasta n/2", () => {
    expect(firmaCompactaValida(firma64(5n, 7n))).toBe(true);
    expect(firmaCompactaValida(firma64(n - 1n, n / 2n))).toBe(true);
    expect(firmaCompactaValida(firma64(5n, n / 2n + 1n))).toBe(false);
    expect(firmaCompactaValida(firma64(0n, 7n))).toBe(false);
    expect(firmaCompactaValida(firma64(n, 7n))).toBe(false);
    expect(firmaCompactaValida(firma64(5n, 0n))).toBe(false);
    expect(firmaCompactaValida(new Uint8Array(63))).toBe(false);
  });

  const entrada = entradaDeSello("testnet", "v2", 4n);
  const v = REDES_DE_LLAVE.testnet.verificador;
  const conPartes = (firma: Uint8Array, llave = LLAVE): xdr.SorobanAuthorizationEntry => {
    const bytes = xdr.ScVal.scvMap([
      new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol("authenticator_data"), val: xdr.ScVal.scvBytes(datosDelAutenticador()) }),
      new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol("client_data"), val: xdr.ScVal.scvBytes(texto("{}")) }),
      new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol("signature"), val: xdr.ScVal.scvBytes(firma) }),
    ]).toXdr();
    const firmante = xdr.ScVal.scvVec([xdr.ScVal.scvSymbol("External"), xdr.ScVal.scvAddress(Address.fromString(v).toScAddress()), xdr.ScVal.scvBytes(concatenar(llave, CREDENCIAL))]);
    return entradaFirmada(entrada, VENCE, firmaDeLaEntrada(firmante, bytes));
  };

  it("leerFirma rechaza r en cero, r en n, s en cero, s alto y una llave que no está en la curva", () => {
    expect(leerFirma(conPartes(firma64(5n, 7n))).credencial).toEqual(CREDENCIAL);
    expect(() => leerFirma(conPartes(firma64(0n, 7n)))).toThrow(/firma-firma-rango/);
    expect(() => leerFirma(conPartes(firma64(n, 7n)))).toThrow(/firma-firma-rango/);
    expect(() => leerFirma(conPartes(firma64(5n, 0n)))).toThrow(/firma-firma-rango/);
    expect(() => leerFirma(conPartes(firma64(5n, n - 7n)))).toThrow(/firma-firma-rango/);
    expect(() => leerFirma(conPartes(firma64(5n, 7n), LLAVE_FUERA))).toThrow(/firma-llave-curva/);
  });
});

// ---------- comprobar la firma antes de que salga de la página ----------

/** Lo que se puede cambiar de una firma hecha con la llave de las pruebas, para que cada control tenga su caso. */
interface Variante {
  /** Otra llave secreta que firma (con su llave pública en el firmante). */
  secreta?: Uint8Array;
  /** Otra llave en el firmante, sin cambiar quién firma. */
  llaveDelFirmante?: Uint8Array;
  credencial?: Uint8Array;
  verificador?: string;
  reglas?: number[];
  /** El vencimiento que queda escrito en la entrada. */
  vence?: number;
  /** El resumen que se pone como desafío. */
  resumen?: Uint8Array;
  autenticador?: (d: Uint8Array) => Uint8Array;
  cliente?: (c: Record<string, unknown>) => Record<string, unknown>;
  clienteCrudo?: Uint8Array;
  /** La firma de 64 bytes, después de firmar de verdad. */
  firma?: (f: Uint8Array) => Uint8Array;
  /** Dos firmantes en el mapa. */
  dosFirmantes?: boolean;
}

const ORIGEN_DE_PRUEBA = "http://localhost:4173";
const RP_LOCAL = "localhost";

/** Los datos del autenticador con otras banderas (el byte 32). */
const conBanderas = (banderas: number) => (d: Uint8Array): Uint8Array => concatenar(d.slice(0, 32), Uint8Array.of(banderas), d.slice(33));
/** El JSON del cliente relleno hasta `largo` bytes justos, con un campo de más que la cadena ignora. */
const clienteDeLargo = (largo: number) => (c: Record<string, unknown>): Record<string, unknown> => ({ ...c, relleno: "x".repeat(largo - JSON.stringify({ ...c, relleno: "" }).length) });

function firmarConVariante(red: NombreDeRed, entrada: xdr.SorobanAuthorizationEntry, vence: number, x: Variante = {}): xdr.SorobanAuthorizationEntry {
  const fila = REDES_DE_LLAVE[red];
  const secreta = x.secreta ?? SECRETA;
  const llave = x.llaveDelFirmante ?? p256.getPublicKey(secreta, false);
  const resumen = x.resumen ?? resumenDeEntrada(entrada, vence, fila.passphrase).resumen;
  const autenticador = (x.autenticador ?? ((d) => d))(concatenar(hash(texto(RP_LOCAL)), Uint8Array.of(0x05), Uint8Array.of(0, 0, 0, 9)));
  const cliente = x.clienteCrudo ?? texto(JSON.stringify((x.cliente ?? ((c) => c))({ type: "webauthn.get", challenge: aBase64url(resumen), origin: ORIGEN_DE_PRUEBA, crossOrigin: false })));
  const compacta = p256.sign(concatenar(autenticador, hash(cliente)), secreta, { prehash: true, lowS: true });
  const firma = (x.firma ?? ((f) => f))(Uint8Array.from(compacta));
  const firmante = firmanteExterno(x.verificador ?? fila.verificador, llave, x.credencial ?? CREDENCIAL);
  const bytes = bytesDelFirmante({ authenticatorData: autenticador, clientDataJSON: cliente, firma });
  if (x.dosFirmantes) {
    const otro = firmanteExterno(fila.verificador, llave, Uint8Array.of(7, 7, 7));
    const mapa = xdr.ScVal.scvMap([
      new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol("context_rule_ids"), val: xdr.ScVal.scvVec([xdr.ScVal.scvU32(0)]) }),
      new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol("signers"), val: xdr.ScVal.scvMap([new xdr.ScMapEntry({ key: firmante, val: xdr.ScVal.scvBytes(bytes) }), new xdr.ScMapEntry({ key: otro, val: xdr.ScVal.scvBytes(bytes) })]) }),
    ]);
    return entradaFirmada(entrada, x.vence ?? vence, mapa);
  }
  return entradaFirmada(entrada, x.vence ?? vence, firmaDeLaEntrada(firmante, bytes, x.reglas));
}

const esperadaDe = (red: NombreDeRed, armada: xdr.SorobanAuthorizationEntry, vence = VENCE): FirmaEsperada => ({
  armada,
  vence,
  passphrase: REDES_DE_LLAVE[red].passphrase,
  verificador: REDES_DE_LLAVE[red].verificador,
  llave: LLAVE,
  credencial: CREDENCIAL,
  rpId: RP_LOCAL,
  origenes: [ORIGEN_DE_PRUEBA],
});

/** La misma entrada con la raíz cambiada por `cambio` sobre sus argumentos, su contrato, su función o sus subllamadas. */
function conOtraRaiz(red: NombreDeRed, tipo: Tipo, nonce: bigint, cambio: (a: { contrato: string; funcion: string; args: xdr.ScVal[]; debajo: xdr.SorobanAuthorizedInvocation[] }) => void): xdr.SorobanAuthorizationEntry {
  const base = entradaDeSello(red, tipo, nonce);
  const f = base.rootInvocation.function;
  if (f.type !== "sorobanAuthorizedFunctionTypeContractFn") throw new Error("raiz");
  const partes = { contrato: Address.fromScAddress(f.contractFn.contractAddress).toString(), funcion: String(f.contractFn.functionName), args: [...f.contractFn.args], debajo: [] as xdr.SorobanAuthorizedInvocation[] };
  cambio(partes);
  const funcion = xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(
    new xdr.InvokeContractArgs({ contractAddress: Address.fromString(partes.contrato).toScAddress(), functionName: partes.funcion, args: partes.args }),
  );
  return new xdr.SorobanAuthorizationEntry({ credentials: base.credentials, rootInvocation: new xdr.SorobanAuthorizedInvocation({ function: funcion, subInvocations: partes.debajo }) });
}

describe("comprobarFirma: lo que sale de la página es la entrada armada, firmada por este aparato y para esta página", () => {
  it("la firma buena pasa, en las dos redes y con credenciales V1 y V2, también la que firmó el kit", async () => {
    for (const { red, tipo } of CASOS) {
      const armada = entradaDeSello(red, tipo, 11n);
      expect(await comprobarFirma(firmarConVariante(red, armada, VENCE), esperadaDe(red, armada)), `${red} ${tipo}`).toEqual({ ok: true });
    }
    // Lo que arma el kit con el mismo firmante pasa igual (con su RP ID y su origen).
    const armada = entradaDeSello("mainnet", "v2", 12n);
    const delKit = xdr.SorobanAuthorizationEntry.fromXdr(await firmadaPorElKit("mainnet", armada, CREDENCIAL, false), "base64");
    expect(await comprobarFirma(delKit, { ...esperadaDe("mainnet", armada), rpId: RP_ID, origenes: [ORIGEN] })).toEqual({ ok: true });
  });

  it("cada campo alterado se rechaza con su motivo, aunque la passkey haya firmado de verdad lo alterado", async () => {
    const red: NombreDeRed = "testnet";
    const armada = entradaDeSello(red, "v2", 21n);
    const otraLlave = hash(texto("otra-llave-p256"));
    const OTRA_C = StrKey.encodeContract(hash(texto("otra-c")));
    const casos: Array<[string, xdr.SorobanAuthorizationEntry, string]> = [
      ["otro tipo de credencial", firmarConVariante(red, entradaDeSello(red, "v1", 21n), VENCE), "tipo"],
      ["otra dirección", firmarConVariante(red, entradaDeSello(red, "v2", 21n, OTRA_C), VENCE), "direccion"],
      ["otro nonce", firmarConVariante(red, entradaDeSello(red, "v2", 22n), VENCE), "nonce"],
      ["otro vencimiento escrito", firmarConVariante(red, armada, VENCE, { vence: VENCE + 1 }), "vencimiento"],
      ["otra organizadora en los argumentos", firmarConVariante(red, conOtraRaiz(red, "v2", 21n, (p) => void (p.args[0] = xdr.ScVal.scvAddress(Address.fromString(OTRA_C).toScAddress()))), VENCE), "raiz"],
      ["otra huella de la lista", firmarConVariante(red, conOtraRaiz(red, "v2", 21n, (p) => void (p.args[1] = xdr.ScVal.scvBytes(hash(texto("otra-lista"))))), VENCE), "raiz"],
      ["otra cantidad", firmarConVariante(red, conOtraRaiz(red, "v2", 21n, (p) => void (p.args[2] = xdr.ScVal.scvU32(121))), VENCE), "raiz"],
      ["otros ganadores", firmarConVariante(red, conOtraRaiz(red, "v2", 21n, (p) => void (p.args[3] = xdr.ScVal.scvU32(4))), VENCE), "raiz"],
      ["otra ronda", firmarConVariante(red, conOtraRaiz(red, "v2", 21n, (p) => void (p.args[4] = xdr.ScVal.scvU64(5_000_001n))), VENCE), "raiz"],
      ["otra meta", firmarConVariante(red, conOtraRaiz(red, "v2", 21n, (p) => void (p.args[5] = xdr.ScVal.scvString("Otro premio"))), VENCE), "raiz"],
      ["otro contrato", firmarConVariante(red, conOtraRaiz(red, "v2", 21n, (p) => void (p.contrato = REDES_DE_LLAVE.mainnet.contrato)), VENCE), "raiz"],
      ["otra función", firmarConVariante(red, conOtraRaiz(red, "v2", 21n, (p) => void (p.funcion = "draw")), VENCE), "raiz"],
      ["una subllamada", firmarConVariante(red, conOtraRaiz(red, "v2", 21n, (p) => void p.debajo.push(armada.rootInvocation)), VENCE), "raiz"],
      ["otra regla", firmarConVariante(red, armada, VENCE, { reglas: [1] }), "forma-reglas"],
      ["dos firmantes", firmarConVariante(red, armada, VENCE, { dosFirmantes: true }), "forma-firmantes"],
      ["otro verificador", firmarConVariante(red, armada, VENCE, { verificador: REDES_DE_LLAVE.mainnet.verificador }), "verificador"],
      ["otra llave que firma de verdad", firmarConVariante(red, armada, VENCE, { secreta: otraLlave }), "llave"],
      ["otra credencial", firmarConVariante(red, armada, VENCE, { credencial: Uint8Array.of(1, 2, 3) }), "credencial-de-otro"],
      ["una llave que no está en la curva", firmarConVariante(red, armada, VENCE, { llaveDelFirmante: LLAVE_FUERA }), "forma-llave-curva"],
      ["el JSON del cliente de una creación", firmarConVariante(red, armada, VENCE, { cliente: (c) => ({ ...c, type: "webauthn.create" }) }), "cliente-tipo"],
      ["el desafío de otro resumen", firmarConVariante(red, armada, VENCE, { resumen: hash(texto("otro-resumen")) }), "cliente-desafio"],
      ["el desafío de otra red", firmarConVariante(red, armada, VENCE, { resumen: resumenDeEntrada(armada, VENCE, REDES_DE_LLAVE.mainnet.passphrase).resumen }), "cliente-desafio"],
      ["otro origen", firmarConVariante(red, armada, VENCE, { cliente: (c) => ({ ...c, origin: "https://otro.example" }) }), "cliente-origen"],
      ["un origen cruzado", firmarConVariante(red, armada, VENCE, { cliente: (c) => ({ ...c, crossOrigin: true }) }), "cliente-cruzado"],
      ["un JSON del cliente roto", firmarConVariante(red, armada, VENCE, { clienteCrudo: texto("{nada") }), "cliente-ilegible"],
      ["el RP ID de otro sitio", firmarConVariante(red, armada, VENCE, { autenticador: (d) => concatenar(hash(texto("otro.example")), d.slice(32)) }), "autenticador-rp"],
      ["sin presencia", firmarConVariante(red, armada, VENCE, { autenticador: (d) => concatenar(d.slice(0, 32), Uint8Array.of(0x04), d.slice(33)) }), "autenticador-presencia"],
      ["sin verificación de la persona", firmarConVariante(red, armada, VENCE, { autenticador: (d) => concatenar(d.slice(0, 32), Uint8Array.of(0x01), d.slice(33)) }), "autenticador-verificacion"],
      ["datos del autenticador cortos", firmarConVariante(red, armada, VENCE, { autenticador: (d) => d.slice(0, 36) }), "autenticador-corto"],
      ["respaldada sin poder respaldarse (BS sin BE)", firmarConVariante(red, armada, VENCE, { autenticador: conBanderas(0x15) }), "autenticador-respaldo"],
      ["un JSON del cliente de 1025 bytes", firmarConVariante(red, armada, VENCE, { cliente: clienteDeLargo(1025) }), "cliente-largo"],
      ["una firma que no verifica", firmarConVariante(red, armada, VENCE, { firma: (f) => firma64(BigInt(`0x${hex(f.slice(0, 32))}`) ^ 1n, BigInt(`0x${hex(f.slice(32))}`)) }), "firma-no-verifica"],
      ["una firma con s alto", firmarConVariante(red, armada, VENCE, { firma: (f) => firma64(BigInt(`0x${hex(f.slice(0, 32))}`), n - BigInt(`0x${hex(f.slice(32))}`)) }), "forma-firma-rango"],
    ];
    for (const [nombre, firmada, motivo] of casos) {
      expect(await comprobarFirma(firmada, esperadaDe(red, armada)), nombre).toEqual({ ok: false, motivo });
    }
    // Y lo que se esperaba también cuenta: otra red, otro RP ID u otros orígenes en la página.
    const buena = firmarConVariante(red, armada, VENCE);
    expect((await comprobarFirma(buena, { ...esperadaDe(red, armada), passphrase: REDES_DE_LLAVE.mainnet.passphrase })).ok).toBe(false);
    expect(await comprobarFirma(buena, { ...esperadaDe(red, armada), rpId: "tinkazo.app" })).toEqual({ ok: false, motivo: "autenticador-rp" });
    expect(await comprobarFirma(buena, { ...esperadaDe(red, armada), origenes: ["https://tinkazo.app"] })).toEqual({ ok: false, motivo: "cliente-origen" });
    expect(await comprobarFirma(buena, { ...esperadaDe(red, armada), vence: VENCE + 1 })).toEqual({ ok: false, motivo: "vencimiento" });
  });

  it("lo que el verificador de la cuenta acepta también pasa: respaldo coherente y un JSON del cliente de 1024 bytes", async () => {
    const red: NombreDeRed = "testnet";
    const armada = entradaDeSello(red, "v2", 23n);
    // Puede respaldarse y está respaldada (una passkey sincronizada), o puede y no lo está: las dos valen.
    for (const banderas of [0x1d, 0x0d, 0x05]) {
      expect(await comprobarFirma(firmarConVariante(red, armada, VENCE, { autenticador: conBanderas(banderas) }), esperadaDe(red, armada)), `banderas ${banderas}`).toEqual({ ok: true });
    }
    const justo = firmarConVariante(red, armada, VENCE, { cliente: clienteDeLargo(1024) });
    const leida = leerFirma(justo);
    expect(leida.partes.clientDataJSON.length).toBe(1024);
    expect(await comprobarFirma(justo, esperadaDe(red, armada))).toEqual({ ok: true });
  });

  it("prueba de mutación con semilla fija: ningún byte cambiado de la entrada firmada pasa", async () => {
    const red: NombreDeRed = "mainnet";
    const armada = entradaDeSello(red, "v2", 31n);
    const buena = firmarConVariante(red, armada, VENCE).toXdr();
    const esperada = esperadaDe(red, armada);
    expect(await comprobarFirma(xdr.SorobanAuthorizationEntry.fromXdr(buena), esperada)).toEqual({ ok: true });
    // Un generador fijo (xorshift32): siempre los mismos 400 bytes y los mismos cambios.
    let x = 0x7a11e5ed;
    const azar = (): number => {
      x ^= x << 13;
      x ^= x >>> 17;
      x ^= x << 5;
      return (x >>> 0) / 0x1_0000_0000;
    };
    let ilegibles = 0;
    let comprobadas = 0;
    for (let i = 0; i < 400; i++) {
      const mutada = Uint8Array.from(buena);
      const donde = Math.floor(azar() * mutada.length);
      mutada[donde] = (mutada[donde] ?? 0) ^ (1 + Math.floor(azar() * 255));
      let entrada: xdr.SorobanAuthorizationEntry;
      try {
        entrada = xdr.SorobanAuthorizationEntry.fromXdr(mutada);
      } catch {
        ilegibles++;
        continue;
      }
      // Lo que se lee es otra entrada: el XDR no deja dos escrituras de lo mismo.
      expect(hex(entrada.toXdr()), `byte ${donde}`).not.toBe(hex(buena));
      const r = await comprobarFirma(entrada, esperada);
      expect(r.ok, `byte ${donde}`).toBe(false);
      comprobadas++;
    }
    expect(ilegibles + comprobadas).toBe(400);
    // La mayoría se lee como una entrada válida y la rechaza la comprobación, no el XDR.
    expect(comprobadas).toBeGreaterThan(200);
  });
});
