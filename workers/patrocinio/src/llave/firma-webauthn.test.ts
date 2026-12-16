/**
 * La firma de la passkey en el portero, sin red: la traducción de cada motivo de `comprobarAsercion` (del paquete E) a una razón
 * de `firma` del contrato, y la comprobación contra lo que guarda el portero de la cuenta.
 */
import { readFileSync } from "node:fs";
import { StrKey, hash, xdr } from "@stellar/stellar-sdk/base";
import { describe, expect, it } from "vitest";
import { RAZONES_FIRMA } from "../../../../src/llave/contrato-portero";
import { RAZON_DE_ASERCION, comprobarFirmaDelSello, razonDeAsercion } from "./firma-webauthn";
import { FILA, SITIO, passkeyDePrueba, pedidoDeSello } from "./sellar-prueba";

const ANA = passkeyDePrueba("firma-ana");
const BETO = passkeyDePrueba("firma-beto");
const C = StrKey.encodeContract(hash(new TextEncoder().encode("cuenta-firma")));
const DATOS = { huella: hash(new TextEncoder().encode("lista")), cantidad: 10, ganadores: 2, ronda: 26_000_000, meta: "Sorteo" };
const cuentaDeAna = { passphrase: FILA.passphrase, verificador: FILA.verificador, llave: ANA.llave, credencial: ANA.credencial, rpId: "localhost", origenes: [SITIO] };

describe("los motivos de la firma", () => {
  it("cada motivo que puede dar comprobarAsercion tiene su razón del contrato, y ninguno queda afuera", () => {
    const fuente = readFileSync(new URL("../../../../src/llave/firma.ts", import.meta.url), "utf8");
    const cuerpo = fuente.slice(fuente.indexOf("export async function comprobarAsercion"), fuente.indexOf("/** Lo que se esperaba firmar"));
    const motivos = [...cuerpo.matchAll(/malComprobado\("([a-z-]+)"\)/g)].map((m) => m[1] as string);
    expect(motivos.length).toBeGreaterThan(10);
    for (const m of motivos) {
      expect(Object.hasOwn(RAZON_DE_ASERCION, m), m).toBe(true);
      expect(RAZONES_FIRMA).toContain(razonDeAsercion(m));
    }
    expect(Object.keys(RAZON_DE_ASERCION).sort()).toEqual([...new Set(motivos)].sort());
  });

  it("los dos que pidió traducir el paquete E, y uno desconocido nunca pasa por bueno", () => {
    expect(razonDeAsercion("autenticador-respaldo")).toBe("banderas");
    expect(razonDeAsercion("cliente-largo")).toBe("forma");
    expect(razonDeAsercion("algo-nuevo")).toBe("forma");
    expect(razonDeAsercion("toString")).toBe("forma");
  });
});

describe("la firma de la entrada contra la cuenta", () => {
  const entradaDe = (p: { auth: string }) => xdr.SorobanAuthorizationEntry.fromXdr(p.auth, "base64");

  it("la de la passkey de la cuenta, sobre esta entrada, pasa", async () => {
    const p = pedidoDeSello(ANA, C, DATOS, 1n, 2_000_060);
    expect(await comprobarFirmaDelSello(entradaDe(p), { ...cuentaDeAna, vence: p.vence })).toEqual({ ok: true });
  });

  it("otro firmante, otra llave guardada, otro vencimiento y una firma sin forma", async () => {
    const deBeto = pedidoDeSello(BETO, C, DATOS, 1n, 2_000_060);
    expect(await comprobarFirmaDelSello(entradaDe(deBeto), { ...cuentaDeAna, vence: deBeto.vence })).toEqual({ ok: false, razon: "firmante", motivo: "llave" });
    const p = pedidoDeSello(ANA, C, DATOS, 1n, 2_000_060);
    expect(await comprobarFirmaDelSello(entradaDe(p), { ...cuentaDeAna, credencial: BETO.credencial, vence: p.vence })).toEqual({ ok: false, razon: "firmante", motivo: "credencial" });
    // El vencimiento entra en el resumen: con otro, el desafío no es el de la entrada.
    expect(await comprobarFirmaDelSello(entradaDe(p), { ...cuentaDeAna, vence: p.vence + 1 })).toEqual({ ok: false, razon: "desafio", motivo: "cliente-desafio" });
    const sinFirma = xdr.SorobanAuthorizationEntry.fromXdr(pedidoDeSello(ANA, C, DATOS, 1n, 2_000_060).auth, "base64");
    const c = sinFirma.credentials.type === "sorobanCredentialsAddressV2" ? sinFirma.credentials.addressV2 : null;
    const vacia = new xdr.SorobanAuthorizationEntry({
      credentials: xdr.SorobanCredentials.sorobanCredentialsAddressV2(new xdr.SorobanAddressCredentials({ address: (c as xdr.SorobanAddressCredentials).address, nonce: 1n, signatureExpirationLedger: 2_000_060, signature: xdr.ScVal.scvVoid() })),
      rootInvocation: sinFirma.rootInvocation,
    });
    expect(await comprobarFirmaDelSello(vacia, { ...cuentaDeAna, vence: 2_000_060 })).toMatchObject({ ok: false, razon: "forma" });
  });

  it("el RP ID guardado con la cuenta manda, y los orígenes de la configuración", async () => {
    const p = pedidoDeSello(ANA, C, DATOS, 1n, 2_000_060);
    expect(await comprobarFirmaDelSello(entradaDe(p), { ...cuentaDeAna, rpId: "tinkazo.app", vence: p.vence })).toEqual({ ok: false, razon: "rp", motivo: "autenticador-rp" });
    expect(await comprobarFirmaDelSello(entradaDe(p), { ...cuentaDeAna, origenes: ["https://tinkazo.app"], vence: p.vence })).toEqual({ ok: false, razon: "origen", motivo: "cliente-origen" });
  });
});
