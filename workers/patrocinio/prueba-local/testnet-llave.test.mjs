import { createHash, randomBytes } from "node:crypto";
import { realpathSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { Address, Keypair, Networks, TransactionBuilder } from "@stellar/stellar-sdk";
import { describe, expect, it } from "vitest";
// El kit es el oráculo de la derivación de la dirección (con su sal, que es solo la credencial).
import { deriveContractAddress } from "../../../node_modules/smart-account-kit/dist/utils.js";
import { firmanteExterno } from "../../../src/llave/firma";
import { REDES_DE_LLAVE } from "../../../src/llave/redes";
import { direccionDeContrato } from "../../../src/prueba-llave/buscar-cuenta";
import {
  CODIGO_CUENTA,
  CONTRATO_DE_PRUEBA,
  VERIFICADOR_DE_PRUEBA,
  argumentosDelConstructor,
  direccionDeLaCuenta,
  esperadoDeLasCuentas,
  firmanteDeLaCuenta,
  minimoDeCuenta,
  operacionDeCreacion,
  problemasDeFirmantes,
  salDeLaCuenta,
  saldoEnStroops,
} from "./testnet-llave.mjs";

// El cliente de la cuenta que usa el kit (sus bindings) no está en lo que exporta: se busca desde el kit mismo.
const RAIZ = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const desdeElKit = createRequire(realpathSync(join(RAIZ, "node_modules", "smart-account-kit", "package.json")));
const { Client: CuentaDelKit } = await import(pathToFileURL(desdeElKit.resolve("smart-account-kit-bindings")).href);

const sha256 = (b) => createHash("sha256").update(b).digest();
const CREDENCIAL = Buffer.from("credencial-de-prueba-20b");
const LLAVE = Buffer.concat([Buffer.from([0x04]), sha256(Buffer.from("x")), sha256(Buffer.from("y"))]);
const DESPLEGADOR = Keypair.fromRawEd25519Seed(sha256(Buffer.from("desplegador-de-prueba"))).publicKey();

describe("las constantes son las de src/llave/redes.ts", () => {
  it("el código de la cuenta, el verificador y el contrato de la red de prueba", () => {
    const r = REDES_DE_LLAVE.testnet;
    expect(CODIGO_CUENTA).toBe(r.codigoCuenta);
    expect(VERIFICADOR_DE_PRUEBA).toBe(r.verificador);
    expect(CONTRATO_DE_PRUEBA).toBe(r.contrato);
  });
});

describe("la cuenta de una passkey, como la crea el portero", () => {
  it("la sal es sha256 de la credencial seguida de la llave, y no la del kit (solo la credencial)", () => {
    expect(salDeLaCuenta(CREDENCIAL, LLAVE)).toEqual(sha256(Buffer.concat([CREDENCIAL, LLAVE])));
    expect(salDeLaCuenta(CREDENCIAL, LLAVE)).not.toEqual(sha256(CREDENCIAL));
    expect(() => salDeLaCuenta(CREDENCIAL, LLAVE.subarray(1))).toThrow();
  });

  it("la dirección se deriva igual que el kit y que la prueba de la llave, en las dos redes", () => {
    for (const frase of [Networks.TESTNET, Networks.PUBLIC]) {
      expect(direccionDeLaCuenta(DESPLEGADOR, sha256(CREDENCIAL), frase)).toBe(deriveContractAddress(CREDENCIAL, DESPLEGADOR, frase));
      const sal = salDeLaCuenta(CREDENCIAL, LLAVE);
      expect(direccionDeLaCuenta(DESPLEGADOR, sal, frase)).toBe(direccionDeContrato(DESPLEGADOR, sal, frase));
    }
    expect(direccionDeLaCuenta(DESPLEGADOR, sha256(CREDENCIAL), Networks.TESTNET)).not.toBe(direccionDeLaCuenta(DESPLEGADOR, sha256(CREDENCIAL), Networks.PUBLIC));
  });

  it("el firmante es el mismo que arma firma.ts para el sello", () => {
    expect(firmanteDeLaCuenta(VERIFICADOR_DE_PRUEBA, LLAVE, CREDENCIAL).toXDR("base64")).toBe(firmanteExterno(VERIFICADOR_DE_PRUEBA, LLAVE, CREDENCIAL).toXdr("base64"));
  });

  it("los argumentos del constructor son los que arma la especificación de la cuenta (un firmante, sin políticas)", () => {
    const kit = new CuentaDelKit({ contractId: CONTRATO_DE_PRUEBA, networkPassphrase: Networks.TESTNET, rpcUrl: "https://soroban-testnet.stellar.org" });
    const delKit = kit.spec.funcArgsToScVals("__constructor", { signers: [{ tag: "External", values: [VERIFICADOR_DE_PRUEBA, Buffer.concat([LLAVE, CREDENCIAL])] }], policies: new Map() });
    expect(argumentosDelConstructor(VERIFICADOR_DE_PRUEBA, LLAVE, CREDENCIAL).map((a) => a.toXDR("base64"))).toEqual(delKit.map((a) => a.toXDR("base64")));
  });

  it("con la llave y la credencial de un aparato de verdad, los argumentos y la dirección son los de una creación real de la red de prueba", async () => {
    // Una cuenta que nació en la red de prueba con el kit, su desplegador compartido y la passkey de un aparato real
    // (src/prueba-llave/datos-reales.ts). El kit usa la sal solo con la credencial: con esa sal, la dirección tiene que dar la
    // de la red, y los argumentos del constructor, byte a byte los del sobre.
    const { CREACION_REAL } = await import("../../../src/prueba-llave/datos-reales");
    const t = TransactionBuilder.fromXDR(CREACION_REAL.envelopeXdr, Networks.TESTNET);
    const c = (t.innerTransaction ?? t).operations[0].func.createContractV2;
    const datos = Buffer.from(c.constructorArgs[0].vec[0].vec[2].bytes.toBytes());
    const llave = datos.subarray(0, 65);
    const credencial = datos.subarray(65);
    const verificador = Address.fromScAddress(c.constructorArgs[0].vec[0].vec[1].address).toString();
    expect(argumentosDelConstructor(verificador, llave, credencial).map((a) => a.toXDR("base64"))).toEqual(c.constructorArgs.map((a) => a.toXDR("base64")));
    const desplegador = Address.fromScAddress(c.contractIdPreimage.fromAddress.address).toString();
    expect(Buffer.from(c.contractIdPreimage.fromAddress.salt.toBytes())).toEqual(sha256(credencial));
    expect(direccionDeLaCuenta(desplegador, sha256(credencial), Networks.TESTNET)).toBe(CREACION_REAL.contractId);
    expect(salDeLaCuenta(credencial, llave)).not.toEqual(sha256(credencial));
  });

  it("la operación crea con el desplegador, el código c514d35e, esa sal y esos argumentos", () => {
    const op = operacionDeCreacion({ desplegador: DESPLEGADOR, credencial: CREDENCIAL, llave: LLAVE });
    const c = op.body.invokeHostFunctionOp.hostFunction.createContractV2;
    expect(Buffer.from(c.executable.wasmHash.toBytes?.() ?? c.executable.wasmHash).toString("hex")).toBe(CODIGO_CUENTA);
    expect(Buffer.from(c.contractIdPreimage.fromAddress.salt.toBytes?.() ?? c.contractIdPreimage.fromAddress.salt)).toEqual(salDeLaCuenta(CREDENCIAL, LLAVE));
    expect(c.constructorArgs.map((a) => a.toXDR("base64"))).toEqual(argumentosDelConstructor(VERIFICADOR_DE_PRUEBA, LLAVE, CREDENCIAL).map((a) => a.toXDR("base64")));
  });
});

describe("las cuentas clásicas de la llave", () => {
  it("la reserva mínima: dos reservas base más una por subentrada", () => {
    expect(minimoDeCuenta(5_000_000n, 0)).toBe(10_000_000n);
    expect(minimoDeCuenta(5_000_000n, 1)).toBe(15_000_000n);
  });

  it("el saldo de Horizon a stroops, sin redondeos", () => {
    expect(saldoEnStroops({ balances: [{ asset_type: "native", balance: "1.5000000" }] })).toBe(15_000_000n);
    expect(saldoEnStroops({ balances: [{ asset_type: "native", balance: "10000.0000001" }] })).toBe(100_000_000_001n);
    expect(saldoEnStroops({ balances: [] })).toBeNull();
  });

  it("el desplegador: su maestra (la llave del Worker) con peso 1 y un firmante frío con peso 2, umbrales 1, 1 y 2", () => {
    // Crear pide el umbral medio (1): la llave del Worker crea. Cambiar firmantes pide el alto (2): solo el frío, que saca a la
    // llave del Worker si se filtra sin que cambie la dirección del desplegador.
    const d = Keypair.random();
    const frio = Keypair.random();
    const llave = { desplegador: { cuenta: d.publicKey(), fria: frio.secret() }, selladoras: { cuentas: [], clave: Keypair.random().secret() }, sorteadora: { cuenta: Keypair.random().publicKey() } };
    const e = esperadoDeLasCuentas(llave).desplegador;
    expect(e).toEqual({ firmantes: { [d.publicKey()]: 1, [frio.publicKey()]: 2 }, umbrales: [1, 1, 2], subentradas: 1 });
    expect(() => esperadoDeLasCuentas({ ...llave, desplegador: { cuenta: d.publicKey() } })).toThrow();
  });

  it("las selladoras: maestra fuera del Worker con peso 2, la llave del Worker con peso 1, umbrales 1, 1 y 2", () => {
    // La llave del Worker firma sellos y también podría firmar un pago (los dos piden el umbral medio), pero no cambia
    // firmantes ni cierra la cuenta (alto). Se acepta porque las selladoras guardan solo su reserva.
    const s = Keypair.random();
    const llave = { desplegador: { cuenta: Keypair.random().publicKey(), fria: Keypair.random().secret() }, selladoras: { cuentas: [s.publicKey()], clave: Keypair.random().secret() }, sorteadora: { cuenta: Keypair.random().publicKey() } };
    const [esperada] = esperadoDeLasCuentas(llave).selladoras;
    const ws = Keypair.fromSecret(llave.selladoras.clave).publicKey();
    expect(esperada.firmantes).toEqual({ [s.publicKey()]: 2, [ws]: 1 });
    expect(esperada.umbrales).toEqual([1, 1, 2]);
    const leida = { signers: [{ key: s.publicKey(), weight: 2 }, { key: ws, weight: 1 }], thresholds: { low_threshold: 1, med_threshold: 1, high_threshold: 2 } };
    expect(problemasDeFirmantes(leida, esperada)).toEqual([]);
    expect(problemasDeFirmantes({ ...leida, signers: [{ key: s.publicKey(), weight: 1 }, { key: ws, weight: 1 }] }, esperada).join()).toMatch(/pesa 1 y no 2/);
    expect(problemasDeFirmantes({ ...leida, signers: [...leida.signers, { key: Keypair.random().publicKey(), weight: 5 }] }, esperada).join()).toMatch(/de más/);
    expect(problemasDeFirmantes(null, esperada)).toEqual(["no existe"]);
  });

  it("una llave al azar no coincide con nada guardado", () => {
    expect(randomBytes(32)).not.toEqual(salDeLaCuenta(CREDENCIAL, LLAVE));
  });
});
