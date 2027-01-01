/**
 * La lista blanca de crear: el registro de la passkey (las comprobaciones baratas antes de crear) y la interna ensamblada antes
 * de firmarla, con la tabla de negativos de PAQUETES.md (otro código, otro desplegador, otra sal, dos firmantes, una política,
 * otro verificador, llave que no es un punto, credencial larga, registro con otro RP ID u origen) y la muestra real de una
 * simulación en la red de prueba (`crear-muestra.json`).
 */
import { Address, Keypair, Networks, StrKey, hash, xdr } from "@stellar/stellar-sdk/base";
import { describe, expect, it } from "vitest";
import { aBase64url, deBase64url } from "../../../../src/llave/contrato-portero";
import { firmanteExterno } from "../../../../src/llave/firma";
import { CODIGO_CUENTA } from "../../../../src/llave/redes";
import { autorizacionDeCreacion, claveDeCodigo, claveDeDato, coseDe, datosDeCreacion, huellaBuena, internaDeCreacion, juntar, registroDePrueba } from "./crear-prueba";
import muestra from "./crear-muestra.json";
import {
  CODIGO_DEL_VERIFICADOR,
  type CreacionDeCuenta,
  type EsperadoDeCreacion,
  MAX_DATOS_DE_CREACION,
  TOPE_RECURSOS_CREAR,
  argumentosDelConstructor,
  direccionDeLaCuenta,
  esPuntoP256,
  funcionDeCreacion,
  huellaDeArgumentos,
  huellaDeCreacionValida,
  revisarCreacion,
  revisarRegistro,
  salDeLaCuenta,
} from "./lista-blanca-crear";

const VERIFICADOR = "CC7EKIHQP3TN4CARQDND6CEOY2UXLWWC2X5GHTD5NLAT7BG5GPZIOM3F";
const OTRO_C = StrKey.encodeContract(hash(new TextEncoder().encode("otro contrato")));
const RP = { rpId: "localhost", origenes: ["http://localhost:4173"] };

describe("el punto P-256", () => {
  it("una llave de WebCrypto sí; con un byte cambiado, comprimida, corta o fuera del cuerpo, no", async () => {
    const r = await registroDePrueba();
    expect(esPuntoP256(r.llave)).toBe(true);
    const tocada = r.llave.slice();
    tocada[64] = ((tocada[64] as number) ^ 1) & 0xff;
    expect(esPuntoP256(tocada)).toBe(false);
    const comprimida = r.llave.slice();
    comprimida[0] = 0x02;
    expect(esPuntoP256(comprimida)).toBe(false);
    expect(esPuntoP256(r.llave.subarray(0, 64))).toBe(false);
    // x e y iguales al primo: fuera del cuerpo aunque la ecuación cerrara.
    const fuera = new Uint8Array(65).fill(0xff);
    fuera[0] = 0x04;
    expect(esPuntoP256(fuera)).toBe(false);
  });
});

describe("el registro de la passkey", () => {
  const leer = (r: Awaited<ReturnType<typeof registroDePrueba>>) => ({ credencial: r.credencial, llave: r.llave, clientDataJSON: r.clientDataJSON, authenticatorData: r.authenticatorData });

  it("uno bueno pasa, también respaldado con poder respaldarse y con extensiones", async () => {
    expect(revisarRegistro(leer(await registroDePrueba()), RP)).toBeNull();
    expect(revisarRegistro(leer(await registroDePrueba({ banderas: 0x45 | 0x08 | 0x10 })), RP)).toBeNull();
    // Extensiones (ED): un mapa CBOR vacío al final.
    expect(revisarRegistro(leer(await registroDePrueba({ banderas: 0xc5, cola: new Uint8Array([0xa0]) })), RP)).toBeNull();
    // Y lo que agrega un aparato que puede dar una clave propia de la llave: {"hmac-secret": true}.
    const secreto = new Uint8Array([0xa1, 0x6b, ...new TextEncoder().encode("hmac-secret"), 0xf5]);
    expect(revisarRegistro(leer(await registroDePrueba({ banderas: 0xdd, cola: secreto })), RP)).toBeNull();
  });

  it("la tabla de negativos del registro, cada uno con su razón", async () => {
    const bueno = await registroDePrueba();
    const casos: Array<[string, Parameters<typeof revisarRegistro>[0], string]> = [];
    // Credencial de más de 191 bytes.
    const larga = await registroDePrueba({ credencial: new Uint8Array(192).fill(3) });
    casos.push(["credencial larga", leer(larga), "credencial-larga"]);
    // La llave declarada no es un punto de la curva.
    const fuera = bueno.llave.slice();
    fuera[40] = ((fuera[40] as number) ^ 0x55) & 0xff;
    casos.push(["llave que no es un punto", { ...leer(bueno), llave: fuera }, "llave"]);
    // Otro RP ID en los datos del autenticador.
    casos.push(["otro RP ID", leer(await registroDePrueba({ rpId: "tinkazo.app" })), "rp"]);
    // Otro origen en el JSON del cliente.
    casos.push(["otro origen", leer(await registroDePrueba({ origen: "https://tinkazo.vercel.app" })), "origen"]);
    // No es una creación.
    casos.push(["JSON de un desbloqueo", leer(await registroDePrueba({ tipo: "webauthn.get" })), "registro"]);
    casos.push(["JSON que no se lee", leer(await registroDePrueba({ json: "{" })), "registro"]);
    casos.push(["en un marco ajeno", leer(await registroDePrueba({ json: JSON.stringify({ type: "webauthn.create", challenge: "x", origin: RP.origenes[0], crossOrigin: true }) })), "registro"]);
    // Sin verificación de la persona, sin presencia, sin la credencial, respaldada sin poder respaldarse.
    casos.push(["sin verificación", leer(await registroDePrueba({ banderas: 0x41 })), "registro"]);
    casos.push(["sin presencia", leer(await registroDePrueba({ banderas: 0x44 })), "registro"]);
    casos.push(["sin la credencial", leer(await registroDePrueba({ banderas: 0x05 })), "registro"]);
    casos.push(["respaldada sin poder", leer(await registroDePrueba({ banderas: 0x55 })), "registro"]);
    // La credencial o la llave declaradas no son las del registro.
    const otra = await registroDePrueba();
    casos.push(["otra credencial", { ...leer(bueno), credencial: otra.credencial }, "registro"]);
    casos.push(["otra llave", { ...leer(bueno), llave: otra.llave }, "registro"]);
    // Algo de más al final, sin extensiones; y una llave que no es ES256.
    casos.push(["cola de más", leer(await registroDePrueba({ cola: new Uint8Array([0]) })), "registro"]);
    casos.push(["llave RS256", leer(await registroDePrueba({ alg: -257 })), "llave"]);
    // Datos del autenticador cortados.
    casos.push(["datos cortos", { ...leer(bueno), authenticatorData: bueno.authenticatorData.subarray(0, 54) }, "registro"]);
    casos.push(["COSE cortado", { ...leer(bueno), authenticatorData: bueno.authenticatorData.subarray(0, bueno.authenticatorData.length - 3) }, "registro"]);
    for (const [nombre, r, razon] of casos) expect(revisarRegistro(r, RP), nombre).toBe(razon);
  });

  it("el COSE armado a mano es el que lee la revisión (x e y de la llave)", async () => {
    const r = await registroDePrueba();
    const cose = coseDe(r.llave);
    expect(cose.length).toBe(77);
    expect(aBase64url(cose.subarray(10, 42))).toBe(aBase64url(r.llave.subarray(1, 33)));
  });
});

describe("la sal, la dirección y los argumentos", () => {
  it("la muestra real: la red devolvió la dirección que sale del desplegador, la sal de la credencial y la llave, y la red", () => {
    const credencial = deBase64url(muestra.credentialId) as Uint8Array;
    const llave = deBase64url(muestra.publicKey) as Uint8Array;
    const sal = salDeLaCuenta(credencial, llave);
    expect(aBase64url(sal)).toBe(aBase64url(hash(juntar(credencial, llave))));
    const devuelta = Address.fromScVal(xdr.ScVal.fromXDR(muestra.retorno, "base64")).toString();
    expect(direccionDeLaCuenta(muestra.desplegador, sal, Networks.TESTNET)).toBe(devuelta);
    // Con la sal solo de la credencial (la del kit), otra dirección.
    expect(direccionDeLaCuenta(muestra.desplegador, hash(credencial), Networks.TESTNET)).not.toBe(devuelta);
    // En la otra red, otra dirección.
    expect(direccionDeLaCuenta(muestra.desplegador, sal, Networks.PUBLIC)).not.toBe(devuelta);
  });

  it("los argumentos: un solo firmante External con la llave y la credencial, y el mapa vacío; su huella es sha256 del vector", () => {
    const credencial = deBase64url(muestra.credentialId) as Uint8Array;
    const llave = deBase64url(muestra.publicKey) as Uint8Array;
    const args = argumentosDelConstructor(VERIFICADOR, llave, credencial);
    expect(args.map((a) => a.type)).toEqual(["scvVec", "scvMap"]);
    expect(args[0]?.toXdr("base64")).toBe(xdr.ScVal.scvVec([firmanteExterno(VERIFICADOR, llave, credencial)]).toXdr("base64"));
    expect(huellaDeArgumentos(args)).toMatch(/^[0-9a-f]{64}$/);
    expect(huellaDeArgumentos(args)).toBe(Array.from(hash(xdr.ScVal.scvVec(args).toXdr()), (b) => b.toString(16).padStart(2, "0")).join(""));
  });
});

describe("la interna ensamblada", () => {
  /** La creación de la muestra real de la red de prueba. */
  const deLaMuestra: CreacionDeCuenta = {
    passphrase: Networks.TESTNET,
    desplegador: muestra.desplegador,
    codigoCuenta: CODIGO_CUENTA,
    verificador: muestra.verificador,
    credencial: deBase64url(muestra.credentialId) as Uint8Array,
    llave: deBase64url(muestra.publicKey) as Uint8Array,
  };
  const cuentaDeLaMuestra = direccionDeLaCuenta(deLaMuestra.desplegador, salDeLaCuenta(deLaMuestra.credencial, deLaMuestra.llave), Networks.TESTNET);
  const esperado = (c: CreacionDeCuenta = deLaMuestra, cuenta = cuentaDeLaMuestra): EsperadoDeCreacion => ({ ...c, cuenta, secuencia: "101", venceS: 1_800_000_000, inclusionExterna: 1000 });
  const conMuestra = (o: Partial<Parameters<typeof internaDeCreacion>[0]> = {}) =>
    internaDeCreacion({ c: deLaMuestra, secuencia: "101", venceS: 1_800_000_000, datos: muestra.transactionData, auth: muestra.auth.map((a) => xdr.SorobanAuthorizationEntry.fromXDR(a, "base64")), ...o });

  it("la muestra real pasa: devuelve lo que escribe (todo de la cuenta nueva), la huella de los argumentos y los recursos", () => {
    const r = revisarCreacion(conMuestra(), esperado());
    expect(r).toMatchObject({ ok: true, recursos: Number(muestra.minResourceFee), total: Number(muestra.minResourceFee) + 2000 });
    if (!r.ok) return;
    expect(r.claves).toHaveLength(4);
    for (const k of r.claves) {
      const clave = xdr.LedgerKey.fromXDR(k, "base64");
      expect(clave.type).toBe("contractData");
      if (clave.type === "contractData") expect(Address.fromScAddress(clave.contractData.contract).toString()).toBe(cuentaDeLaMuestra);
    }
    expect(r.huellaArgs).toBe(huellaDeArgumentos(argumentosDelConstructor(muestra.verificador, deLaMuestra.llave, deLaMuestra.credencial)));
  });

  it("la tabla de negativos de la creación: otro código, otro desplegador, otra sal, dos firmantes, una política, otro verificador", () => {
    const base = funcionDeCreacion(deLaMuestra);
    if (base.type !== "hostFunctionTypeCreateContractV2") throw new Error("forma");
    const conArgs = (args: xdr.ScVal[]) =>
      xdr.HostFunction.hostFunctionTypeCreateContractV2(new xdr.CreateContractArgsV2({ contractIdPreimage: base.createContractV2.contractIdPreimage, executable: base.createContractV2.executable, constructorArgs: args }));
    const firmante = firmanteExterno(VERIFICADOR, deLaMuestra.llave, deLaMuestra.credencial);
    const otro = firmanteExterno(VERIFICADOR, deLaMuestra.llave, new Uint8Array([9, 9, 9]));
    const conPreimagen = (address: string, salt: Uint8Array, codigo: string = CODIGO_CUENTA) =>
      xdr.HostFunction.hostFunctionTypeCreateContractV2(
        new xdr.CreateContractArgsV2({
          contractIdPreimage: xdr.ContractIdPreimage.contractIdPreimageFromAddress(new xdr.ContractIdPreimageFromAddress({ address: Address.fromString(address).toScAddress(), salt })),
          executable: xdr.ContractExecutable.contractExecutableWasm(Uint8Array.from((codigo.match(/../g) ?? []).map((h) => parseInt(h, 16)))),
          constructorArgs: base.createContractV2.constructorArgs,
        }),
      );
    const sal = salDeLaCuenta(deLaMuestra.credencial, deLaMuestra.llave);
    const casos: Array<[string, xdr.HostFunction, string]> = [
      ["otro código", conPreimagen(deLaMuestra.desplegador, sal, "ab".repeat(32)), "codigo"],
      ["otro desplegador", conPreimagen(Keypair.random().publicKey(), sal), "desplegador"],
      ["otra sal", conPreimagen(deLaMuestra.desplegador, hash(deLaMuestra.credencial)), "sal"],
      ["dos firmantes", conArgs([xdr.ScVal.scvVec([firmante, otro]), xdr.ScVal.scvMap([])]), "argumentos"],
      [
        "una política",
        conArgs([xdr.ScVal.scvVec([firmante]), xdr.ScVal.scvMap([new xdr.ScMapEntry({ key: xdr.ScVal.scvAddress(Address.fromString(OTRO_C).toScAddress()), val: xdr.ScVal.scvVoid() })])]),
        "argumentos",
      ],
      ["otro verificador", conArgs([xdr.ScVal.scvVec([firmanteExterno(OTRO_C, deLaMuestra.llave, deLaMuestra.credencial)]), xdr.ScVal.scvMap([])]), "argumentos"],
      ["sin argumentos", conArgs([]), "argumentos"],
    ];
    for (const [nombre, func, motivo] of casos) {
      // Con su propia autorización, que corresponde a la función: lo que la frena es la creación, no la autorización.
      expect(revisarCreacion(conMuestra({ func, auth: [autorizacionDeCreacion(func)] }), esperado()), nombre).toEqual({ ok: false, motivo });
    }
  });

  it("origen, secuencia, vencimiento y operación", () => {
    expect(revisarCreacion(conMuestra({ origen: Keypair.random().publicKey() }), esperado())).toEqual({ ok: false, motivo: "origen" });
    expect(revisarCreacion(conMuestra({ secuencia: "102" }), esperado())).toEqual({ ok: false, motivo: "secuencia" });
    expect(revisarCreacion(conMuestra({ venceS: 1_800_000_001 }), esperado())).toEqual({ ok: false, motivo: "tiempo" });
    // Otra cuenta esperada (la del pedido no es la que sale de la creación).
    expect(revisarCreacion(conMuestra(), esperado(deLaMuestra, OTRO_C))).toEqual({ ok: false, motivo: "direccion" });
  });

  it("la autorización: una sola, de cuenta de origen, de esta creación y sin llamadas debajo", () => {
    const func = funcionDeCreacion(deLaMuestra);
    const buena = autorizacionDeCreacion(func);
    const deOtra = autorizacionDeCreacion(funcionDeCreacion({ ...deLaMuestra, credencial: new Uint8Array([1, 2, 3]) }));
    const deDireccion = new xdr.SorobanAuthorizationEntry({
      credentials: xdr.SorobanCredentials.sorobanCredentialsAddress(
        new xdr.SorobanAddressCredentials({ address: Address.fromString(deLaMuestra.desplegador).toScAddress(), nonce: 1n, signatureExpirationLedger: 10, signature: xdr.ScVal.scvVoid() }),
      ),
      rootInvocation: buena.rootInvocation,
    });
    for (const [nombre, auth] of [
      ["ninguna", []],
      ["dos", [buena, buena]],
      ["de otra creación", [deOtra]],
      ["de dirección", [deDireccion]],
      ["con una llamada debajo", [autorizacionDeCreacion(func, { sub: true })]],
    ] as const) {
      expect(revisarCreacion(conMuestra({ auth: [...auth] }), esperado()), nombre).toEqual({ ok: false, motivo: "autorizacion" });
    }
  });

  it("la huella: se escribe solo en la cuenta nueva y se lee solo su código, el verificador y su código", () => {
    const h = huellaBuena(deLaMuestra, CODIGO_DEL_VERIFICADOR);
    const con = (lectura: xdr.LedgerKey[], escritura: xdr.LedgerKey[]) => revisarCreacion(conMuestra({ datos: datosDeCreacion({ lectura, escritura, recursos: 300_000 }) }), esperado());
    expect(con(h.lectura, h.escritura)).toMatchObject({ ok: true });
    expect(con(h.lectura, [...h.escritura, claveDeDato(OTRO_C)])).toEqual({ ok: false, motivo: "huella" });
    expect(con(h.lectura, [])).toEqual({ ok: false, motivo: "huella" });
    expect(con([...h.lectura, claveDeCodigo("cd".repeat(32))], h.escritura)).toEqual({ ok: false, motivo: "huella" });
    expect(con([...h.lectura, claveDeDato(OTRO_C)], h.escritura)).toEqual({ ok: false, motivo: "huella" });
    // Un dato del verificador que no es su instancia tampoco.
    expect(con([...h.lectura, claveDeDato(VERIFICADOR, xdr.ScVal.scvU32(1))], h.escritura)).toEqual({ ok: false, motivo: "huella" });
    // Algo archivado para restaurar: una creación no restaura nada.
    expect(revisarCreacion(conMuestra({ datos: datosDeCreacion({ ...h, recursos: 300_000, archivadas: [0] }) }), esperado())).toEqual({ ok: false, motivo: "huella" });
  });

  it("la huella es la de la muestra: exactamente las tres lecturas, y la instancia de la cuenta con uno a tres datos suyos", () => {
    const h = huellaBuena(deLaMuestra, CODIGO_DEL_VERIFICADOR);
    const [instVerificador, codigoCuenta, codigoVerificador] = h.lectura as [xdr.LedgerKey, xdr.LedgerKey, xdr.LedgerKey];
    const dato = (n: number) => claveDeDato(cuentaDeLaMuestra, xdr.ScVal.scvVec([xdr.ScVal.scvU32(n)]));
    const instancia = claveDeDato(cuentaDeLaMuestra);
    const con = (lectura: xdr.LedgerKey[], escritura: xdr.LedgerKey[]) => revisarCreacion(conMuestra({ datos: datosDeCreacion({ lectura, escritura, recursos: 300_000 }) }), esperado());
    // La muestra real, comparada con lo que acepta el código.
    const deLaMuestraReal = xdr.SorobanTransactionData.fromXDR(muestra.transactionData, "base64").resources.footprint;
    expect(huellaDeCreacionValida(deLaMuestraReal, { cuenta: cuentaDeLaMuestra, codigoCuenta: CODIGO_CUENTA, verificador: muestra.verificador })).toBe(true);
    expect(deLaMuestraReal.readWrite.length - 1).toBe(MAX_DATOS_DE_CREACION);
    expect(con([instVerificador, codigoCuenta, codigoVerificador], [dato(1), dato(2), dato(3), instancia])).toMatchObject({ ok: true });
    const casos: Array<[string, xdr.LedgerKey[], xdr.LedgerKey[]]> = [
      ["sin el código del verificador", [instVerificador, codigoCuenta], [dato(1), instancia]],
      ["sin la instancia del verificador", [codigoCuenta, codigoVerificador], [dato(1), instancia]],
      ["una lectura repetida", [instVerificador, codigoCuenta, codigoCuenta], [dato(1), instancia]],
      ["una lectura de más", [instVerificador, codigoCuenta, codigoVerificador, codigoVerificador], [dato(1), instancia]],
      ["sin la instancia de la cuenta", [instVerificador, codigoCuenta, codigoVerificador], [dato(1), dato(2)]],
      ["solo la instancia", [instVerificador, codigoCuenta, codigoVerificador], [instancia]],
      ["cuatro datos", [instVerificador, codigoCuenta, codigoVerificador], [dato(1), dato(2), dato(3), dato(4), instancia]],
      ["una escritura repetida", [instVerificador, codigoCuenta, codigoVerificador], [dato(1), dato(1), instancia]],
      [
        "un dato temporario",
        [instVerificador, codigoCuenta, codigoVerificador],
        [xdr.LedgerKey.contractData(new xdr.LedgerKeyContractData({ contract: Address.fromString(cuentaDeLaMuestra).toScAddress(), key: xdr.ScVal.scvU32(1), durability: xdr.ContractDataDurability.temporary })), instancia],
      ],
    ];
    for (const [nombre, lectura, escritura] of casos) expect(con(lectura, escritura), nombre).toEqual({ ok: false, motivo: "huella" });
  });

  it("los recursos: hasta 2.100.000, el total con las dos ofertas hasta 2.200.000 y la comisión de la interna sin nada de más", () => {
    const h = huellaBuena(deLaMuestra, CODIGO_DEL_VERIFICADOR);
    const con = (recursos: number, inclusionExterna = 1000, fee?: number) =>
      revisarCreacion(conMuestra({ datos: datosDeCreacion({ ...h, recursos }), ...(fee === undefined ? {} : { fee }) }), { ...esperado(), inclusionExterna });
    expect(con(TOPE_RECURSOS_CREAR)).toMatchObject({ ok: true, recursos: TOPE_RECURSOS_CREAR, total: TOPE_RECURSOS_CREAR + 2000 });
    expect(con(TOPE_RECURSOS_CREAR + 1)).toEqual({ ok: false, motivo: "recursos" });
    expect(con(TOPE_RECURSOS_CREAR, 50_001)).toEqual({ ok: false, motivo: "recursos" });
    expect(con(TOPE_RECURSOS_CREAR, 50_000)).toMatchObject({ ok: true, total: 2_200_000 });
    // Una interna que ofrece más que la base de la red: no.
    expect(con(1_000_000, 1000, 5000)).toEqual({ ok: false, motivo: "recursos" });
  });
});
