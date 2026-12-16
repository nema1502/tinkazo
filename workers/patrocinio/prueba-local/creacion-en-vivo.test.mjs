import { createHash, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Account, Address, Keypair, Networks, Operation, StrKey, TransactionBuilder, xdr } from "@stellar/stellar-sdk";
import { describe, expect, it } from "vitest";
import { crearAutenticador } from "../../../scripts/lib/autenticador-de-programa.mjs";
import { comprobarCreacion } from "../../../src/llave/nacimiento";
import { TOPE_TOTAL_CREAR } from "../src/llave/lista-blanca-crear";
import {
  cambiosDeSaldos,
  clavesDeLaCuenta,
  compararHuellas,
  describirClave,
  huellaDelSobre,
  huellaEsperadaDeLaMuestra,
  leerCuentaEnLaRed,
  recursosComparados,
  reintentar,
  resultadosDeCrear,
  revisarCreacionEnElAlmacen,
  revisarCuentaEnLaRed,
  saldosDe,
  transaccionEnHorizon,
} from "./creacion-en-vivo.mjs";
import { CODIGO_CUENTA, CODIGO_DEL_VERIFICADOR, TOPE_TOTAL_CREAR_STROOPS, VERIFICADOR_DE_PRUEBA, argumentosDelConstructor, claveDeInstancia, cuentasPublicas, direccionDeLaCuenta, firmanteDeLaCuenta, salDeLaCuenta } from "./testnet-llave.mjs";

const AQUI = dirname(fileURLToPath(import.meta.url));
const MUESTRA = JSON.parse(readFileSync(join(AQUI, "..", "src", "llave", "crear-muestra.json"), "utf8"));
const sha256 = (b) => createHash("sha256").update(b).digest();
const hex = (b) => Buffer.from(b).toString("hex");
const CUENTA_DE_LA_MUESTRA = Address.fromScVal(xdr.ScVal.fromXDR(MUESTRA.retorno, "base64")).toString();
const LLAVE_DE_LA_MUESTRA = Buffer.from(MUESTRA.publicKey, "base64url");
const CREDENCIAL_DE_LA_MUESTRA = Buffer.from(MUESTRA.credentialId, "base64url");
const FILA = { passphrase: Networks.TESTNET, codigoCuenta: CODIGO_CUENTA, verificador: VERIFICADOR_DE_PRUEBA };

/** La creación de una cuenta como la arma el portero, con la autorización de la muestra si se pide. */
function funcionDeCreacion({ desplegador, credencial, llave }) {
  return xdr.HostFunction.hostFunctionTypeCreateContractV2(
    new xdr.CreateContractArgsV2({
      contractIdPreimage: xdr.ContractIdPreimage.contractIdPreimageFromAddress(new xdr.ContractIdPreimageFromAddress({ address: Address.fromString(desplegador).toScAddress(), salt: salDeLaCuenta(credencial, llave) })),
      executable: xdr.ContractExecutable.contractExecutableWasm(Buffer.from(CODIGO_CUENTA, "hex")),
      constructorArgs: argumentosDelConstructor(VERIFICADOR_DE_PRUEBA, llave, credencial),
    }),
  );
}

/** Un sobre de aumento de comisión con la creación de `datos` (los de Soroban, en base64) y su autorización. */
function sobreCon({ desplegador, credencial, llave, datos, auth = [] }) {
  const interna = new TransactionBuilder(new Account(desplegador, "41"), { fee: "100", networkPassphrase: Networks.TESTNET })
    .addOperation(Operation.invokeHostFunction({ func: funcionDeCreacion({ desplegador, credencial, llave }), auth }))
    .setSorobanData(datos)
    .setTimeout(60)
    .build();
  const bump = TransactionBuilder.buildFeeBumpTransaction(Keypair.random(), "10000", interna, Networks.TESTNET);
  return { sobre: bump.toXDR(), hash: hex(bump.hash()), hashInterno: hex(interna.hash()) };
}

const sobreDeLaMuestra = () =>
  sobreCon({ desplegador: MUESTRA.desplegador, credencial: CREDENCIAL_DE_LA_MUESTRA, llave: LLAVE_DE_LA_MUESTRA, datos: MUESTRA.transactionData, auth: MUESTRA.auth.map((a) => xdr.SorobanAuthorizationEntry.fromXDR(a, "base64")) });

/** Los datos de Soroban de la muestra con la huella cambiada por `cambiar` (recibe y devuelve las dos listas de claves). */
function datosConHuella(cambiar) {
  const d = xdr.SorobanTransactionData.fromXDR(MUESTRA.transactionData, "base64");
  const h = d.resources.footprint;
  const { lectura, escritura } = cambiar({ lectura: [...h.readOnly], escritura: [...h.readWrite] });
  return new xdr.SorobanTransactionData({
    ext: d.ext,
    resourceFee: d.resourceFee,
    resources: new xdr.SorobanResources({ footprint: new xdr.LedgerFootprint({ readOnly: lectura, readWrite: escritura }), instructions: d.resources.instructions, diskReadBytes: d.resources.diskReadBytes, writeBytes: d.resources.writeBytes }),
  }).toXDR("base64");
}

/** Una passkey nueva del autenticador de programa y la cuenta que le crearía `desplegador`. */
function otraCreacion(desplegador = Keypair.random().publicKey()) {
  const r = crearAutenticador({ rpId: "localhost", origen: "http://localhost:4173" }).registrar({ desafio: randomBytes(32) });
  const credencial = Buffer.from(r.credentialId, "base64url");
  const llave = Buffer.from(r.publicKey, "base64url");
  return { desplegador, credencial, llave, cuenta: direccionDeLaCuenta(desplegador, salDeLaCuenta(credencial, llave)) };
}

describe("la huella de la creación contra la muestra", () => {
  it("la muestra entendida: escribe la búsqueda por la llave de su propia passkey (sha256 del firmante en XDR)", () => {
    const busqueda = clavesDeLaCuenta(CUENTA_DE_LA_MUESTRA, firmanteDeLaCuenta(MUESTRA.verificador, LLAVE_DE_LA_MUESTRA, CREDENCIAL_DE_LA_MUESTRA)).busqueda;
    const d = xdr.SorobanTransactionData.fromXDR(MUESTRA.transactionData, "base64");
    expect(d.resources.footprint.readWrite.map((k) => k.toXDR("base64"))).toContain(busqueda);
  });

  it("el sobre armado con la muestra tiene la huella de la muestra, y la esperada con su propia cuenta y passkey es ella misma", () => {
    const { sobre } = sobreDeLaMuestra();
    const real = huellaDelSobre(sobre);
    const d = xdr.SorobanTransactionData.fromXDR(MUESTRA.transactionData, "base64");
    expect(real.lectura).toEqual(d.resources.footprint.readOnly.map((k) => k.toXDR("base64")));
    expect(real.escritura).toEqual(d.resources.footprint.readWrite.map((k) => k.toXDR("base64")));
    expect(real.recursos).toEqual({ instrucciones: 2149064, lecturaDeDisco: 0, escritura: 952, comision: 270651 });
    expect(real.archivadas).toBe(0);
    const esperada = huellaEsperadaDeLaMuestra(MUESTRA, { cuenta: CUENTA_DE_LA_MUESTRA, verificador: MUESTRA.verificador, llave: LLAVE_DE_LA_MUESTRA, credencial: CREDENCIAL_DE_LA_MUESTRA });
    expect(esperada.lectura).toEqual(real.lectura);
    expect(esperada.escritura).toEqual(real.escritura);
    expect(compararHuellas(real, esperada, { cuenta: CUENTA_DE_LA_MUESTRA, verificador: MUESTRA.verificador })).toEqual([]);
  });

  it("ese sobre pasa comprobarCreacion del sitio (lo que esta prueba arma es lo que el sitio acepta)", () => {
    const { sobre, hash, hashInterno } = sobreDeLaMuestra();
    const r = comprobarCreacion(sobre, { hash, fila: FILA, desplegador: MUESTRA.desplegador, cuenta: CUENTA_DE_LA_MUESTRA, credencial: CREDENCIAL_DE_LA_MUESTRA, llave: LLAVE_DE_LA_MUESTRA });
    expect(r).toMatchObject({ ok: true, hashInterno });
  });

  it("con otra cuenta y otra passkey: se leen las mismas tres claves, y se escriben los tres datos y la instancia de la cuenta nueva, en el orden de la muestra", () => {
    const c = otraCreacion();
    const firmante = firmanteDeLaCuenta(VERIFICADOR_DE_PRUEBA, c.llave, c.credencial);
    const esperada = huellaEsperadaDeLaMuestra(MUESTRA, { cuenta: c.cuenta, verificador: VERIFICADOR_DE_PRUEBA, llave: c.llave, credencial: c.credencial });
    const d = xdr.SorobanTransactionData.fromXDR(MUESTRA.transactionData, "base64");
    expect(esperada.lectura).toEqual(d.resources.footprint.readOnly.map((k) => k.toXDR("base64")));
    const k = clavesDeLaCuenta(c.cuenta, firmante);
    expect(esperada.escritura).toEqual([k.regla, k.firmante, k.busqueda, k.instancia]);
    expect(k.instancia).toBe(claveDeInstancia(c.cuenta));
    // Nada de la cuenta ni de la passkey de la muestra queda en la esperada.
    const texto = JSON.stringify(esperada);
    for (const x of [...d.resources.footprint.readWrite.map((y) => y.toXDR("base64"))]) expect(texto).not.toContain(x);
  });

  it("un sobre con esa huella, armado para la otra creación, coincide sin diferencias", () => {
    const c = otraCreacion();
    const esperada = huellaEsperadaDeLaMuestra(MUESTRA, { cuenta: c.cuenta, verificador: VERIFICADOR_DE_PRUEBA, llave: c.llave, credencial: c.credencial });
    const datos = datosConHuella(() => ({ lectura: esperada.lectura.map((b) => xdr.LedgerKey.fromXDR(b, "base64")), escritura: esperada.escritura.map((b) => xdr.LedgerKey.fromXDR(b, "base64")) }));
    const real = huellaDelSobre(sobreCon({ ...c, datos }).sobre);
    expect(compararHuellas(real, esperada, { cuenta: c.cuenta, verificador: VERIFICADOR_DE_PRUEBA })).toEqual([]);
  });

  it("dice en qué difiere: lo que falta, lo que sobra y el orden, con nombres que se leen", () => {
    const nombres = { cuenta: CUENTA_DE_LA_MUESTRA, verificador: MUESTRA.verificador };
    const esperada = huellaEsperadaDeLaMuestra(MUESTRA, { cuenta: CUENTA_DE_LA_MUESTRA, verificador: MUESTRA.verificador, llave: LLAVE_DE_LA_MUESTRA, credencial: CREDENCIAL_DE_LA_MUESTRA });
    const ajena = xdr.LedgerKey.contractCode(new xdr.LedgerKeyContractCode({ hash: Buffer.alloc(32, 9) }));
    const sinElCodigo = huellaDelSobre(sobreCon({ desplegador: MUESTRA.desplegador, credencial: CREDENCIAL_DE_LA_MUESTRA, llave: LLAVE_DE_LA_MUESTRA, datos: datosConHuella(({ lectura, escritura }) => ({ lectura: [lectura[0], lectura[2], ajena], escritura })) }).sobre);
    expect(compararHuellas(sinElCodigo, esperada, nombres)).toEqual(["lectura: falta el código de la cuenta (c514d35e)", "lectura: sobra un código 09090909"]);
    const deMas = huellaDelSobre(sobreCon({ desplegador: MUESTRA.desplegador, credencial: CREDENCIAL_DE_LA_MUESTRA, llave: LLAVE_DE_LA_MUESTRA, datos: datosConHuella(({ lectura, escritura }) => ({ lectura, escritura: [...escritura.slice(0, 3), xdr.LedgerKey.fromXDR(clavesDeLaCuenta(CUENTA_DE_LA_MUESTRA, xdr.ScVal.scvVoid()).busqueda, "base64"), escritura[3]] })) }).sobre);
    expect(compararHuellas(deMas, esperada, nombres)).toEqual([expect.stringMatching(/^escritura: sobra el dato SignerLookup\([0-9a-f]{8}…\) de la cuenta$/)]);
    const otroOrden = huellaDelSobre(sobreCon({ desplegador: MUESTRA.desplegador, credencial: CREDENCIAL_DE_LA_MUESTRA, llave: LLAVE_DE_LA_MUESTRA, datos: datosConHuella(({ lectura, escritura }) => ({ lectura: [...lectura].reverse(), escritura })) }).sobre);
    expect(compararHuellas(otroOrden, esperada, nombres)).toEqual(["lectura: las mismas claves en otro orden (el código del verificador (e63a030d), el código de la cuenta (c514d35e), la instancia del verificador)"]);
  });

  it("los nombres de las claves", () => {
    const nombres = { cuenta: CUENTA_DE_LA_MUESTRA, verificador: MUESTRA.verificador };
    const k = clavesDeLaCuenta(CUENTA_DE_LA_MUESTRA, firmanteDeLaCuenta(MUESTRA.verificador, LLAVE_DE_LA_MUESTRA, CREDENCIAL_DE_LA_MUESTRA));
    expect(describirClave(k.instancia, nombres)).toBe("la instancia de la cuenta");
    expect(describirClave(k.regla, nombres)).toBe("el dato ContextRuleData(0) de la cuenta");
    expect(describirClave(k.firmante, nombres)).toBe("el dato SignerData(0) de la cuenta");
    expect(describirClave(k.busqueda, nombres)).toBe("el dato SignerLookup(8cba8182…) de la cuenta");
    expect(describirClave(claveDeInstancia(MUESTRA.verificador), nombres)).toBe("la instancia del verificador");
    expect(describirClave(claveDeInstancia(StrKey.encodeContract(Buffer.alloc(32, 3))), nombres)).toMatch(/^la instancia de otro contrato \(C[A-Z2-7]{7}…\)$/);
    expect(describirClave(xdr.LedgerKey.contractCode(new xdr.LedgerKeyContractCode({ hash: Buffer.from(CODIGO_DEL_VERIFICADOR, "hex") })).toXDR("base64"), nombres)).toBe("el código del verificador (e63a030d)");
  });

  it("la muestra que no se entiende lanza: sin la búsqueda por la llave de su passkey no hay con qué cambiarla", () => {
    const rota = { ...MUESTRA, credentialId: Buffer.from("otra-credencial").toString("base64url") };
    expect(() => huellaEsperadaDeLaMuestra(rota, { cuenta: CUENTA_DE_LA_MUESTRA, verificador: MUESTRA.verificador, llave: LLAVE_DE_LA_MUESTRA, credencial: CREDENCIAL_DE_LA_MUESTRA })).toThrow(/la muestra no se entiende/);
  });

  it("un sobre que no es un aumento de comisión no tiene huella que comparar", () => {
    const interna = new TransactionBuilder(new Account(MUESTRA.desplegador, "1"), { fee: "100", networkPassphrase: Networks.TESTNET })
      .addOperation(Operation.invokeHostFunction({ func: funcionDeCreacion({ desplegador: MUESTRA.desplegador, credencial: CREDENCIAL_DE_LA_MUESTRA, llave: LLAVE_DE_LA_MUESTRA }), auth: [] }))
      .setSorobanData(MUESTRA.transactionData)
      .setTimeout(60)
      .build();
    expect(() => huellaDelSobre(interna.toXDR())).toThrow(/aumento de comisión/);
  });

  it("los recursos de la creación contra los de la muestra, para leer", () => {
    const real = { recursos: { instrucciones: 2_200_000, lecturaDeDisco: 0, escritura: 940, comision: 268_000 } };
    const muestra = { recursos: { instrucciones: 2_149_064, lecturaDeDisco: 0, escritura: 952, comision: 270_651 } };
    expect(recursosComparados(real, muestra)).toEqual([
      "instrucciones: 2200000 (la muestra, 2149064: +50936)",
      "lectura de disco: 0 bytes (la muestra, 0: igual)",
      "escritura: 940 bytes (la muestra, 952: -12)",
      "comisión de recursos: 268000 stroops (la muestra, 270651: -2651)",
    ]);
  });
});

/** Las entradas de una cuenta de sellar como las da la red, para `revisarCuentaEnLaRed`, con lo que se quiera cambiar. */
function entradasDeLaCuenta({ cuenta, firmante, codigo = CODIGO_CUENTA, siguienteFirmante = 1, firmanteGuardado = firmante, cuenta0 = 1, busqueda = 0, firmantesDeLaRegla = [0], politicas = [], tipo = "Default" }) {
  const dato = (key, val) => xdr.LedgerEntryData.contractData(new xdr.ContractDataEntry({ ext: xdr.ExtensionPoint.v0(), contract: Address.fromString(cuenta).toScAddress(), key, durability: xdr.ContractDataDurability.persistent, val })).toXDR("base64");
  const sym = (s) => xdr.ScVal.scvSymbol(s);
  const u32 = (n) => xdr.ScVal.scvU32(n);
  const mapa = (o) => xdr.ScVal.scvMap(Object.entries(o).map(([k, v]) => new xdr.ScMapEntry({ key: sym(k), val: v })));
  const instancia = xdr.ScVal.scvContractInstance(
    new xdr.ScContractInstance({
      executable: xdr.ContractExecutable.contractExecutableWasm(Buffer.from(codigo, "hex")),
      storage: [
        new xdr.ScMapEntry({ key: xdr.ScVal.scvVec([sym("Count")]), val: u32(1) }),
        new xdr.ScMapEntry({ key: xdr.ScVal.scvVec([sym("NextId")]), val: u32(1) }),
        new xdr.ScMapEntry({ key: xdr.ScVal.scvVec([sym("NextSignerId")]), val: u32(siguienteFirmante) }),
      ],
    }),
  );
  return {
    instancia: dato(xdr.ScVal.scvLedgerKeyContractInstance(), instancia),
    regla: dato(xdr.ScVal.scvVec([sym("ContextRuleData"), u32(0)]), mapa({ context_type: xdr.ScVal.scvVec([sym(tipo)]), name: xdr.ScVal.scvString("multisig"), policy_ids: xdr.ScVal.scvVec(politicas.map(u32)), signer_ids: xdr.ScVal.scvVec(firmantesDeLaRegla.map(u32)), valid_until: xdr.ScVal.scvVoid() })),
    firmante: dato(xdr.ScVal.scvVec([sym("SignerData"), u32(0)]), mapa({ count: u32(cuenta0), signer: firmanteGuardado })),
    busqueda: dato(xdr.ScVal.scvVec([sym("SignerLookup"), xdr.ScVal.scvBytes(sha256(firmante.toXDR()))]), u32(busqueda)),
  };
}

describe("la cuenta en la red", () => {
  const c = otraCreacion();
  const firmante = firmanteDeLaCuenta(VERIFICADOR_DE_PRUEBA, c.llave, c.credencial);

  it("una cuenta recién creada como la deja el constructor: sin problemas", () => {
    expect(revisarCuentaEnLaRed(entradasDeLaCuenta({ cuenta: c.cuenta, firmante }), { firmante })).toEqual([]);
  });

  it("sin la instancia, la cuenta no existe", () => {
    expect(revisarCuentaEnLaRed({ ...entradasDeLaCuenta({ cuenta: c.cuenta, firmante }), instancia: null }, { firmante })).toEqual(["la cuenta no existe en la red (no está su instancia)"]);
  });

  it.each([
    ["otro código", { codigo: CODIGO_DEL_VERIFICADOR }, /^corre otro código: e63a030d/],
    ["un firmante de más", { siguienteFirmante: 2 }, /^tuvo más de un firmante/],
    ["otro firmante guardado", { firmanteGuardado: firmanteDeLaCuenta(VERIFICADOR_DE_PRUEBA, otraCreacion().llave, c.credencial) }, /^su firmante 0 no es la passkey de esta creación/],
    ["el firmante usado por dos reglas", { cuenta0: 2 }, /^su firmante 0 lo usan 2 reglas/],
    ["una búsqueda que lleva a otro firmante", { busqueda: 1 }, /^la búsqueda por la llave lleva al firmante 1/],
    ["una regla con dos firmantes", { firmantesDeLaRegla: [0, 1] }, /^su regla no es la de siempre/],
    ["una regla con una política", { politicas: [0] }, /^su regla no es la de siempre/],
    ["una regla de otro tipo", { tipo: "CallContract" }, /^su regla no es la de siempre/],
  ])("con %s, lo dice", (_, cambio, problema) => {
    const p = revisarCuentaEnLaRed(entradasDeLaCuenta({ cuenta: c.cuenta, firmante, ...cambio }), { firmante });
    expect(p).toEqual([expect.stringMatching(problema)]);
  });

  it("sin la regla, el firmante o la búsqueda, lo dice por cada uno", () => {
    const e = entradasDeLaCuenta({ cuenta: c.cuenta, firmante });
    expect(revisarCuentaEnLaRed({ ...e, regla: null, firmante: null, busqueda: null }, { firmante })).toEqual(["no está su regla (ContextRuleData 0)", "no está su firmante (SignerData 0)", "no está la búsqueda por la llave de esta passkey (SignerLookup)"]);
  });
});

describe("los saldos y la transacción", () => {
  it("los cambios de saldo y de secuencia, como enteros, cuenta por cuenta", () => {
    const antes = { GA: { saldo: "10000000", secuencia: "100" }, GB: { saldo: "5", secuencia: "7" } };
    const despues = { GA: { saldo: "9970000", secuencia: "100" }, GB: { saldo: "5", secuencia: "8" } };
    expect(cambiosDeSaldos(antes, despues)).toEqual([
      { cuenta: "GA", saldo: -30000n, secuencia: 0n },
      { cuenta: "GB", saldo: 0n, secuencia: 1n },
    ]);
    expect(() => cambiosDeSaldos(antes, { GA: despues.GA })).toThrow(/GB/);
  });

  const HASH = "ab".repeat(32);
  const deHorizon = { hash: HASH, successful: true, fee_charged: "312345", fee_account: "GPAGADORA", source_account: "GDESPLEGADOR", ledger: 6170000, inner_transaction: { hash: "cd".repeat(32) } };

  it("la transacción en Horizon: si entró, quién la pagó, quién la mandó, el ledger y lo que cobró la red", async () => {
    const pedidos = [];
    const f = async (url) => {
      pedidos.push(url);
      return new Response(JSON.stringify(deHorizon), { status: 200 });
    };
    expect(await transaccionEnHorizon(HASH, { fetchFn: f })).toEqual({ hash: HASH, exitosa: true, cobrado: 312345n, pagadora: "GPAGADORA", origen: "GDESPLEGADOR", ledger: 6170000, interna: "cd".repeat(32) });
    expect(pedidos).toEqual([`https://horizon-testnet.stellar.org/transactions/${HASH}`]);
  });

  it("con un 404 espera a que Horizon la tenga, con tope; con otro estado o un hash malo, lanza", async () => {
    let veces = 0;
    const tarde = async () => (++veces < 3 ? new Response("{}", { status: 404 }) : new Response(JSON.stringify(deHorizon), { status: 200 }));
    expect((await transaccionEnHorizon(HASH, { fetchFn: tarde, esperaMs: 1 })).exitosa).toBe(true);
    expect(veces).toBe(3);
    expect(await transaccionEnHorizon(HASH, { fetchFn: async () => new Response("{}", { status: 404 }), intentos: 2, esperaMs: 1 })).toBeNull();
    await expect(transaccionEnHorizon(HASH, { fetchFn: async () => new Response("{}", { status: 500 }), esperaMs: 1 })).rejects.toThrow(/500/);
    await expect(transaccionEnHorizon("no-es-un-hash", { fetchFn: async () => new Response("{}") })).rejects.toThrow(/hash/);
    await expect(transaccionEnHorizon(HASH, { fetchFn: async () => new Response(JSON.stringify({ ...deHorizon, hash: "ef".repeat(32) }), { status: 200 }) })).rejects.toThrow(/otra transacción/);
  });
});

describe("la red de prueba que se corta un momento", () => {
  /** Un fetch que se corta `veces` veces (como un corte de conexión) y después contesta con `despues`. */
  const cortada = (veces, despues) => {
    let n = 0;
    return async (...a) => {
      if (n++ < veces) throw new TypeError("fetch failed");
      return despues(...a);
    };
  };
  const HASH = "ab".repeat(32);
  const deHorizon = { hash: HASH, successful: true, fee_charged: "100", fee_account: "GP", source_account: "GD", ledger: 9, inner_transaction: { hash: "cd".repeat(32) } };

  it("reintentar devuelve lo que da apenas sale bien, y si nunca sale bien lanza el último error", async () => {
    let n = 0;
    const r = await reintentar(
      async () => {
        if (++n < 3) throw new TypeError("fetch failed");
        return "listo";
      },
      { intentos: 4, esperaMs: 1 },
    );
    expect(r).toBe("listo");
    expect(n).toBe(3);
    let m = 0;
    await expect(
      reintentar(
        async () => {
          m++;
          throw new Error(`corte ${m}`);
        },
        { intentos: 3, esperaMs: 1 },
      ),
    ).rejects.toThrow("corte 3");
    expect(m).toBe(3);
  });

  it("los saldos se leen aunque Horizon se corte un momento; una cuenta que no existe no se reintenta", async () => {
    const g = Keypair.random().publicKey();
    const f = cortada(2, async () => Response.json({ balances: [{ asset_type: "native", balance: "1.5000000" }], sequence: "77" }));
    expect(await saldosDe([g], f, { esperaMs: 1 })).toEqual({ [g]: { saldo: "15000000", secuencia: "77" } });
    let pedidos = 0;
    const noEsta = async () => {
      pedidos++;
      return new Response("{}", { status: 404 });
    };
    await expect(saldosDe([g], noEsta, { esperaMs: 1 })).rejects.toThrow(/no se pudo leer la cuenta/);
    expect(pedidos).toBe(1);
  });

  it("la transacción en Horizon también: un corte o un 5xx se vuelven a preguntar, y si la red no vuelve, lanza", async () => {
    expect((await transaccionEnHorizon(HASH, { fetchFn: cortada(2, async () => Response.json(deHorizon)), esperaMs: 1 })).exitosa).toBe(true);
    let veces = 0;
    const caido = async () => (++veces < 3 ? new Response("{}", { status: 503 }) : Response.json(deHorizon));
    expect((await transaccionEnHorizon(HASH, { fetchFn: caido, esperaMs: 1 })).exitosa).toBe(true);
    await expect(
      transaccionEnHorizon(HASH, {
        fetchFn: async () => {
          throw new TypeError("fetch failed");
        },
        intentos: 3,
        esperaMs: 1,
      }),
    ).rejects.toThrow("fetch failed");
  });

  it("lo que guarda la cuenta en la red, también", async () => {
    const c = otraCreacion();
    const firmante = firmanteDeLaCuenta(VERIFICADOR_DE_PRUEBA, c.llave, c.credencial);
    const f = cortada(1, async () => Response.json({ jsonrpc: "2.0", id: 1, result: { latestLedger: 100, entries: [] } }));
    const r = await leerCuentaEnLaRed(c.cuenta, firmante, f, { esperaMs: 1 });
    expect(r.ultimo).toBe(100);
    expect(r.entradas).toEqual({ instancia: null, regla: null, firmante: null, busqueda: null });
  });
});

describe("lo que la prueba toma de .prueba.json", () => {
  const G = () => Keypair.random().publicKey();
  const prueba = { patrocinadora: G(), worker: Keypair.random().secret(), llave: { desplegador: { cuenta: G(), clave: Keypair.random().secret() }, selladoras: { cuentas: [G(), G()], clave: Keypair.random().secret(), maestras: [Keypair.random().secret()] } } };

  it("solo las cuentas públicas: la patrocinadora, el desplegador y las selladoras, nunca una semilla", () => {
    const c = cuentasPublicas(prueba);
    expect(c).toEqual({ patrocinadora: prueba.patrocinadora, desplegador: prueba.llave.desplegador.cuenta, selladoras: prueba.llave.selladoras.cuentas });
    expect(JSON.stringify(c)).not.toMatch(/"S[A-Z2-7]{55}"/);
  });

  it.each([
    ["sin la llave", { ...prueba, llave: undefined }],
    ["con una semilla donde va una cuenta", { ...prueba, patrocinadora: prueba.worker }],
    ["sin selladoras", { ...prueba, llave: { ...prueba.llave, selladoras: { cuentas: [] } } }],
  ])("lanza %s", (_, p) => {
    expect(() => cuentasPublicas(p)).toThrow(/preparar-testnet\.mjs --llave/);
  });

  it("el tope de una creación es el de la lista blanca del portero", () => {
    expect(TOPE_TOTAL_CREAR_STROOPS).toBe(BigInt(TOPE_TOTAL_CREAR));
  });
});

describe("lo que mira el corredor de la creación, con el portero apagado", () => {
  const H = (c) => c.repeat(64);
  const CUENTA = StrKey.encodeContract(Buffer.alloc(32, 5));
  const fila = (cambios = {}) => ({ credencial: "cred", cuenta: CUENTA, estado: "creando", gastada: 0, hash_interno: H("a"), hash_externo: H("b"), sobre: "AAAA", ledger_nacimiento: null, ...cambios });
  const gasto = (cambios = {}) => ({ hash: H("a"), metodo: "crear", estado: "enviado", real: null, ...cambios });
  const otraFila = fila({ credencial: "otra", cuenta: StrKey.encodeContract(Buffer.alloc(32, 6)), estado: "activa", gastada: 1 });

  it("en el aire: una sola fila creando de esa cuenta, mandada y sin nacimiento, con su único gasto de crear enviado", () => {
    expect(revisarCreacionEnElAlmacen({ cuentas_llave: [fila(), otraFila], uso: [gasto(), { hash: H("c"), metodo: "seal", estado: "ok" }] }, CUENTA, "en-el-aire")).toEqual([]);
  });

  it.each([
    ["ya activa", { cuentas_llave: [fila({ estado: "activa", gastada: 1, ledger_nacimiento: 9 })], uso: [gasto()] }, /la fila está activa y no creando/],
    ["sin su sobre", { cuentas_llave: [fila({ sobre: null })], uso: [gasto()] }, /no se mandó/],
    ["con el gasto todavía reservado", { cuentas_llave: [fila()], uso: [gasto({ estado: "reservado" })] }, /el gasto está reservado y no enviado/],
    ["con dos gastos de crear", { cuentas_llave: [fila()], uso: [gasto(), gasto({ hash: H("d") })] }, /hay 2 gastos de crear/],
    ["sin la fila", { cuentas_llave: [otraFila], uso: [gasto()] }, /hay 0 filas de la cuenta creada/],
  ])("en el aire, %s: lo dice", (_, tablas, problema) => {
    expect(revisarCreacionEnElAlmacen(tablas, CUENTA, "en-el-aire")).toEqual(expect.arrayContaining([expect.stringMatching(problema)]));
  });

  it("activa: la misma fila activa y cobrada con su ledger, y su gasto ok con lo que cobró la red", () => {
    const tablas = { cuentas_llave: [fila({ estado: "activa", gastada: 1, ledger_nacimiento: 6170000 })], uso: [gasto({ estado: "ok", real: 300000 })] };
    expect(revisarCreacionEnElAlmacen(tablas, CUENTA, "activa")).toEqual([]);
    expect(revisarCreacionEnElAlmacen({ ...tablas, uso: [gasto({ estado: "enviado" })] }, CUENTA, "activa")).toEqual([expect.stringMatching(/el gasto está enviado/)]);
    expect(revisarCreacionEnElAlmacen({ ...tablas, cuentas_llave: [fila()] }, CUENTA, "activa")).toEqual([expect.stringMatching(/la fila está creando/), expect.stringMatching(/no tiene el ledger/)]);
    expect(() => revisarCreacionEnElAlmacen(tablas, CUENTA, "otro")).toThrow(/momento/);
  });

  it("los resultados de crear del registro del portero, en orden, entre las demás líneas", () => {
    const texto = [
      "[wrangler:info] Ready on http://127.0.0.1:9999",
      '{"evento":"llave-crear","resultado":"reservada"}',
      '{"evento":"llave-token","razon":"nonce"}',
      '{"evento":"llave-crear","resultado":"creando"}',
      'algo antes {"evento":"llave-crear","resultado":"activa-por-la-alarma"} y después',
    ].join("\n");
    expect(resultadosDeCrear(texto)).toEqual(["reservada", "creando", "activa-por-la-alarma"]);
    expect(resultadosDeCrear("")).toEqual([]);
  });
});
