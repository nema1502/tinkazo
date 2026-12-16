import { createHash, createPublicKey, verify as verificarNode } from "node:crypto";
import { Address, StrKey, hash, xdr } from "@stellar/stellar-sdk/base";
import { computeEntryAuthDigest, signAuthEntryWithSigners } from "smart-account-kit";
import { describe, expect, it } from "vitest";
// El kit es el oráculo: sus funciones de WebAuthn no están en lo que exporta y se importan por su archivo, en la versión que
// fija el repositorio (igual que en `src/llave/firma.test.ts`).
import { buildWebAuthnSignatureBytes } from "../../node_modules/smart-account-kit/dist/kit/auth-payload.js";
import { authenticatePasskey, createPasskey } from "../../node_modules/smart-account-kit/dist/kit/webauthn-ops.js";
import { compactSignature, extractPublicKeyFromAttestation } from "../../node_modules/smart-account-kit/dist/utils.js";
import { derA64 as derA64DelSitio, firmarEntrada, leerFirma, resumenDeEntrada } from "../../src/llave/firma";
import { REDES_DE_LLAVE } from "../../src/llave/redes";
import { BANDERAS, ORDEN_P256, autenticadorDesde, conSAlto, crearAutenticador, derA64, llaveCose, rsDeDer } from "./autenticador-de-programa.mjs";

const sha256 = (b) => createHash("sha256").update(b).digest();
const b64 = (s) => Buffer.from(s, "base64url");
const DESAFIO = sha256(Buffer.from("tinkazo-desafio-de-prueba"));

/** El punto de 65 bytes como llave de `node:crypto`, para verificar la firma DER tal como sale. */
function llaveNode(llave65) {
  return createPublicKey({ key: { kty: "EC", crv: "P-256", x: llave65.subarray(1, 33).toString("base64url"), y: llave65.subarray(33).toString("base64url") }, format: "jwk" });
}
const mensajeFirmado = (f) => Buffer.concat([b64(f.authenticatorData), sha256(b64(f.clientDataJSON))]);

/** Los campos del registro dentro de los datos del autenticador. */
function leerRegistro(authData) {
  const largo = authData.readUInt16BE(53);
  return { rpIdHash: authData.subarray(0, 32), banderas: authData[32], contador: authData.readUInt32BE(33), aaguid: authData.subarray(37, 53), id: authData.subarray(55, 55 + largo), cose: authData.subarray(55 + largo) };
}

describe("el registro", () => {
  const a = crearAutenticador();
  const r = a.registrar({ desafio: DESAFIO });
  const llave = b64(r.publicKey);

  it("da una llave P-256 de 65 bytes que el kit lee igual de la respuesta del navegador", async () => {
    expect(llave.length).toBe(65);
    expect(llave[0]).toBe(0x04);
    expect(Buffer.from(await extractPublicKeyFromAttestation(r.respuesta.response))).toEqual(llave);
    expect(r.respuesta.id).toBe(r.credentialId);
    expect(r.respuesta.response.publicKeyAlgorithm).toBe(-7);
  });

  it("los datos del autenticador traen el hash del RP ID, presencia, verificación y la credencial con su llave en COSE", () => {
    const d = leerRegistro(b64(r.authenticatorData));
    expect(d.rpIdHash).toEqual(sha256(Buffer.from("localhost")));
    expect(d.banderas).toBe(BANDERAS.UP | BANDERAS.UV | BANDERAS.AT);
    expect(d.contador).toBe(0);
    expect(d.aaguid).toEqual(Buffer.alloc(16));
    expect(d.id).toEqual(b64(r.credentialId));
    // {1: 2, 3: -7, -1: 1, -2: x, -3: y}
    expect(d.cose).toEqual(Buffer.concat([Buffer.from("a50102032620012158 20".replace(/ /g, ""), "hex"), llave.subarray(1, 33), Buffer.from("225820", "hex"), llave.subarray(33)]));
    expect(d.cose).toEqual(llaveCose(llave));
  });

  it("la atestación es none y lleva los mismos datos del autenticador", () => {
    const att = b64(r.attestationObject);
    const cabecera = Buffer.concat([Buffer.from([0xa3, 0x63]), Buffer.from("fmt"), Buffer.from([0x64]), Buffer.from("none"), Buffer.from([0x67]), Buffer.from("attStmt"), Buffer.from([0xa0, 0x68]), Buffer.from("authData")]);
    expect(att.subarray(0, cabecera.length)).toEqual(cabecera);
    expect(att.subarray(att.length - b64(r.authenticatorData).length)).toEqual(b64(r.authenticatorData));
  });

  it("el clientDataJSON es el de un registro, con el desafío y el origen", () => {
    expect(JSON.parse(b64(r.clientDataJSON).toString())).toEqual({ type: "webauthn.create", challenge: DESAFIO.toString("base64url"), origin: "http://localhost:4173", crossOrigin: false });
  });

  it("las variantes para las pruebas negativas: otro RP ID, sin verificación, otro tipo, otro origen y credencial larga", () => {
    const otro = a.registrar({ desafio: DESAFIO, rpId: "otro.example", banderas: BANDERAS.UP | BANDERAS.AT, tipo: "webauthn.get", origen: "https://otro.example", largoCredencial: 192 });
    const d = leerRegistro(b64(otro.authenticatorData));
    expect(d.rpIdHash).toEqual(sha256(Buffer.from("otro.example")));
    expect(d.banderas & BANDERAS.UV).toBe(0);
    expect(b64(otro.credentialId).length).toBe(192);
    const cliente = JSON.parse(b64(otro.clientDataJSON).toString());
    expect(cliente.type).toBe("webauthn.get");
    expect(cliente.origin).toBe("https://otro.example");
  });

  it("una passkey sincronizada lleva las banderas de respaldo", () => {
    const s = crearAutenticador({ sincronizada: true }).registrar({ desafio: DESAFIO });
    expect(leerRegistro(b64(s.authenticatorData)).banderas).toBe(BANDERAS.UP | BANDERAS.UV | BANDERAS.AT | BANDERAS.BE | BANDERAS.BS);
  });
});

describe("la firma", () => {
  const a = crearAutenticador();
  const r = a.registrar({ desafio: DESAFIO });
  const llave = b64(r.publicKey);
  const f = a.firmar({ desafio: DESAFIO });

  it("sale en DER y verifica sobre authenticatorData || sha256(clientDataJSON)", () => {
    expect(verificarNode("sha256", mensajeFirmado(f), { key: llaveNode(llave), dsaEncoding: "der" }, b64(f.firma))).toBe(true);
    const d = b64(f.authenticatorData);
    expect(d.length).toBe(37);
    expect(d[32]).toBe(BANDERAS.UP | BANDERAS.UV);
    expect(JSON.parse(b64(f.clientDataJSON).toString())).toEqual({ type: "webauthn.get", challenge: DESAFIO.toString("base64url"), origin: "http://localhost:4173", crossOrigin: false });
  });

  it("en 64 bytes con s bajo da lo mismo que el kit y que firma.ts, y verifica con WebCrypto", async () => {
    const der = b64(f.firma);
    expect(Buffer.from(f.firma64)).toEqual(Buffer.from(compactSignature(der)));
    expect(Buffer.from(f.firma64)).toEqual(Buffer.from(derA64DelSitio(der)));
    expect(BigInt(`0x${Buffer.from(f.firma64.subarray(32)).toString("hex")}`) <= ORDEN_P256 / 2n).toBe(true);
    const k = await crypto.subtle.importKey("raw", new Uint8Array(llave), { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
    expect(await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, k, new Uint8Array(f.firma64), new Uint8Array(mensajeFirmado(f)))).toBe(true);
  });

  it("con s alto la firma sigue siendo válida, y en 64 bytes queda igual a la de s bajo", () => {
    const alta = a.firmar({ desafio: DESAFIO, sAlto: true });
    const der = b64(alta.firma);
    expect(rsDeDer(der).s > ORDEN_P256 / 2n).toBe(true);
    expect(verificarNode("sha256", mensajeFirmado(alta), { key: llaveNode(llave), dsaEncoding: "der" }, der)).toBe(true);
    expect(Buffer.from(derA64(der))).toEqual(Buffer.from(compactSignature(der)));
    expect(Buffer.from(derA64(conSAlto(der)))).toEqual(Buffer.from(derA64(der)));
  });

  it("las variantes: otro desafío en el clientDataJSON, otro origen, sin verificación y otro contador", () => {
    const otro = sha256(Buffer.from("otro"));
    const v = a.firmar({ desafio: DESAFIO, desafioEnCliente: otro, origen: "https://otro.example", banderas: BANDERAS.UP, contador: 9 });
    const c = JSON.parse(b64(v.clientDataJSON).toString());
    expect(c.challenge).toBe(otro.toString("base64url"));
    expect(c.origin).toBe("https://otro.example");
    expect(b64(v.authenticatorData)[32] & BANDERAS.UV).toBe(0);
    expect(b64(v.authenticatorData).readUInt32BE(33)).toBe(9);
  });

  it("no firma con una credencial que no tiene", () => {
    expect(() => a.firmar({ credentialId: "AAAA", desafio: DESAFIO })).toThrow(expect.objectContaining({ name: "NotAllowedError" }));
  });
});

describe("como la opción webAuthn del kit", () => {
  it("createPasskey y authenticatePasskey del kit andan con él", async () => {
    const a = crearAutenticador({ rpId: "localhost" });
    const deps = { rpId: "localhost", rpName: "Tinkazo", webAuthn: a };
    const creada = await createPasskey(deps, "Tinkazo", "llave");
    expect(creada.credentialId).toBe(a.credenciales()[0].credentialId);
    expect(Buffer.from(creada.publicKey).toString("base64url")).toBe(a.credenciales()[0].publicKey);
    const entrada = await authenticatePasskey(deps);
    expect(entrada.credentialId).toBe(creada.credentialId);
  });

  it("respeta excludeCredentials, ES256 y allowCredentials como un navegador", async () => {
    const a = crearAutenticador();
    const r = await a.startRegistration({ optionsJSON: { challenge: DESAFIO.toString("base64url"), rp: { id: "localhost", name: "x" }, user: { id: "dXN1YXJpbw", name: "x", displayName: "x" }, pubKeyCredParams: [{ alg: -7, type: "public-key" }] } });
    const opciones = { challenge: DESAFIO.toString("base64url"), rp: { id: "localhost", name: "x" }, user: { id: "dXN1YXJpbw", name: "x", displayName: "x" }, pubKeyCredParams: [{ alg: -7, type: "public-key" }] };
    await expect(a.startRegistration({ optionsJSON: { ...opciones, excludeCredentials: [{ id: r.id, type: "public-key" }] } })).rejects.toMatchObject({ name: "InvalidStateError" });
    await expect(a.startRegistration({ optionsJSON: { ...opciones, pubKeyCredParams: [{ alg: -257, type: "public-key" }] } })).rejects.toMatchObject({ name: "NotSupportedError" });
    await expect(a.startAuthentication({ optionsJSON: { challenge: DESAFIO.toString("base64url"), rpId: "localhost", allowCredentials: [{ id: "AAAA", type: "public-key" }] } })).rejects.toMatchObject({ name: "NotAllowedError" });
    const f = await a.startAuthentication({ optionsJSON: { challenge: DESAFIO.toString("base64url"), rpId: "localhost", allowCredentials: [{ id: r.id, type: "public-key" }] } });
    expect(f.id).toBe(r.id);
    await expect(a.startAuthentication({ optionsJSON: { challenge: DESAFIO.toString("base64url"), rpId: "otro.example" } })).rejects.toMatchObject({ name: "NotAllowedError" });
  });
});

describe("una entrada de sello firmada con él: los mismos bytes por el kit y por firma.ts", () => {
  const red = REDES_DE_LLAVE.testnet;
  const cuenta = StrKey.encodeContract(hash(Buffer.from("tinkazo-autenticador-cuenta")));
  const VENCE = 2_000_000;

  function entrada(tipo) {
    const args = [
      xdr.ScVal.scvAddress(Address.fromString(cuenta).toScAddress()),
      xdr.ScVal.scvBytes(hash(Buffer.from("lista"))),
      xdr.ScVal.scvU32(10),
      xdr.ScVal.scvU32(1),
      xdr.ScVal.scvU64(9_000_000n),
      xdr.ScVal.scvString("prueba"),
    ];
    const funcion = xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(new xdr.InvokeContractArgs({ contractAddress: Address.fromString(red.contrato).toScAddress(), functionName: "seal", args }));
    const credenciales = new xdr.SorobanAddressCredentials({ address: Address.fromString(cuenta).toScAddress(), nonce: 42n, signatureExpirationLedger: 0, signature: xdr.ScVal.scvVoid() });
    return new xdr.SorobanAuthorizationEntry({
      credentials: tipo === "v1" ? xdr.SorobanCredentials.sorobanCredentialsAddress(credenciales) : xdr.SorobanCredentials.sorobanCredentialsAddressV2(credenciales),
      rootInvocation: new xdr.SorobanAuthorizedInvocation({ function: funcion, subInvocations: [] }),
    });
  }

  for (const tipo of ["v1", "v2"]) {
    it(`credenciales ${tipo}`, async () => {
      const a = crearAutenticador({ rpId: "localhost" });
      const r = a.registrar({ desafio: DESAFIO });
      const llave = b64(r.publicKey);
      const credencial = b64(r.credentialId);
      const e = entrada(tipo);
      const { resumen } = resumenDeEntrada(e, VENCE, red.passphrase);
      expect(Buffer.from(computeEntryAuthDigest(red.passphrase, e.toXdr("base64"), VENCE, [0], "preimage-v1").authDigest)).toEqual(Buffer.from(resumen));
      // Una sola firma de la passkey, la misma para los dos caminos.
      const f = a.firmar({ desafio: resumen, sAlto: tipo === "v2" });
      const propia = firmarEntrada(e, VENCE, { verificador: red.verificador, llave, credencial, authenticatorData: b64(f.authenticatorData), clientDataJSON: b64(f.clientDataJSON), der: b64(f.firma) });
      const delKit = await signAuthEntryWithSigners(
        e.toXdr("base64"),
        [
          {
            signer: { tag: "External", values: [red.verificador, Buffer.concat([llave, credencial])] },
            signAuthDigest(d) {
              expect(Buffer.from(d)).toEqual(Buffer.from(resumen));
              return buildWebAuthnSignatureBytes({ authenticator_data: b64(f.authenticatorData), client_data: b64(f.clientDataJSON), signature: Buffer.from(compactSignature(b64(f.firma))) });
            },
          },
        ],
        { networkPassphrase: red.passphrase, authDigestScheme: "preimage-v1", contextRuleIds: [0], expiration: VENCE },
      );
      expect(propia.toXdr("base64")).toBe(delKit);
      const leida = leerFirma(propia);
      expect(Buffer.from(leida.llave)).toEqual(llave);
      expect(Buffer.from(leida.credencial)).toEqual(credencial);
      expect(JSON.parse(Buffer.from(leida.partes.clientDataJSON).toString()).challenge).toBe(Buffer.from(resumen).toString("base64url"));
    });
  }
});

describe("exportar y recuperar", () => {
  it("lo recuperado conserva el contador y las banderas de respaldo de una passkey sincronizada", () => {
    const a = crearAutenticador({ sincronizada: true });
    a.registrar({ desafio: DESAFIO });
    a.firmar({ desafio: DESAFIO, contador: 7 });
    const b = autenticadorDesde(JSON.parse(JSON.stringify(a.exportar())));
    const d = b64(b.firmar({ desafio: DESAFIO }).authenticatorData);
    expect(d[32]).toBe(BANDERAS.UP | BANDERAS.UV | BANDERAS.BE | BANDERAS.BS);
    expect(d.readUInt32BE(33)).toBe(7);
    const sinRespaldo = autenticadorDesde(JSON.parse(JSON.stringify(crearAutenticador().exportar())));
    sinRespaldo.registrar({ desafio: DESAFIO });
    expect(b64(sinRespaldo.firmar({ desafio: DESAFIO }).authenticatorData)[32]).toBe(BANDERAS.UP | BANDERAS.UV);
  });

  it("el recuperado firma con la misma llave, y una exportación tocada no se acepta", () => {
    const a = crearAutenticador({ rpId: "localhost", origen: "http://localhost:4173" });
    const r = a.registrar({ desafio: DESAFIO });
    const exportado = JSON.parse(JSON.stringify(a.exportar()));
    const b = autenticadorDesde(exportado);
    expect(b.credenciales()).toEqual(a.credenciales());
    const f = b.firmar({ desafio: DESAFIO });
    expect(verificarNode("sha256", mensajeFirmado(f), { key: llaveNode(b64(r.publicKey)), dsaEncoding: "der" }, b64(f.firma))).toBe(true);
    const tocado = JSON.parse(JSON.stringify(exportado));
    tocado.credenciales[0].publicKey = crearAutenticador().registrar({ desafio: DESAFIO }).publicKey;
    expect(() => autenticadorDesde(tocado)).toThrow(/no coincide/);
    expect(() => autenticadorDesde({ credenciales: [] })).toThrow(/exportado/);
  });
});
