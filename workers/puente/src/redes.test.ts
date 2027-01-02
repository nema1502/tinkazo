import { Asset, StrKey } from "@stellar/stellar-sdk/base";
import { describe, expect, it } from "vitest";
import { LISTA_CERRADA } from "../../../src/stellar/rampa-regla";
import { FIRMEZA } from "./sobre";
import { LLEGADAS, ORIGENES, origenDe } from "./redes";
import vectores from "./vectores-de-prueba.json";

describe("las redes del puente", () => {
  it("usa los mismos contratos que la lista cerrada del sitio", () => {
    expect(ORIGENES.polygon.dolar).toBe(LISTA_CERRADA.usdcPolygon.toLowerCase());
    expect(ORIGENES.polygon.mensajero).toBe(LISTA_CERRADA.mensajeroCircle.toLowerCase());
    expect(LLEGADAS.mainnet.dominio).toBe(LISTA_CERRADA.dominioStellar);
    expect(LLEGADAS.mainnet.emisorDolar).toBe(LISTA_CERRADA.emisorUsdcStellar);
    expect(`0x${Buffer.from(StrKey.decodeContract(LLEGADAS.mainnet.reenviador)).toString("hex")}`).toBe(LISTA_CERRADA.reenviadorStellar);
  });

  it("los contratos de Circle de la red principal son los de su documentación, copiados aparte", () => {
    // https://developers.circle.com/cctp/references/contract-addresses, leído el 1 de enero de 2027.
    expect([ORIGENES.polygon.mensajero, ORIGENES.polygon.acunador]).toEqual(["0x28b5a0e9C621a5BadaA536219b3a228C8168cf5d", "0xfd78EE919681417d192449715b2594ab58f5D002"].map((x) => x.toLowerCase()));
    // https://developers.circle.com/cctp/references/stellar-contracts, el mismo día.
    expect([LLEGADAS.mainnet.acunador, LLEGADAS.mainnet.transmisor, LLEGADAS.mainnet.reenviador]).toEqual(["CAE2G5Z77UP7GYPYGFOWFGW7C7J6I4YP2AFGSADRKQY62SYUFLPNFTXL", "CACMENFFJPJMSDAJQLX4R7K3SFZIW2LJSE3R2UMLGSWHFHS353FVXAZV", "CBZL2IH7F6BIDAA3WBNXYKIXSATJGMSW7K5P5MJ6STX5RXN47TZJDF5T"]);
  });

  it("el contrato del dólar en Stellar sale de quien lo emite, en las dos redes", () => {
    for (const r of Object.values(LLEGADAS)) expect(new Asset("USDC", r.emisorDolar).contractId(r.frase)).toBe(r.dolar);
  });

  it("la red de prueba es la de los pases que se hicieron", () => {
    const arc = ORIGENES["arc-de-prueba"];
    const t = (vectores.pases[0] as (typeof vectores.pases)[number]).tx;
    expect(Number(t.chainId)).toBe(arc.cadena);
    expect(t.to).toBe(arc.mensajero);
    expect(vectores.permiso.tx.to).toBe(arc.dolar);
  });

  it("todo va en minúsculas, por https y sin repetir, y nadie lo cambia", () => {
    for (const o of Object.values(ORIGENES)) {
      expect(o.dolar).toMatch(/^0x[0-9a-f]{40}$/);
      expect(o.mensajero).toMatch(/^0x[0-9a-f]{40}$/);
      expect(o.acunador).toMatch(/^0x[0-9a-f]{40}$/);
      expect(new Set(o.rpc.map((u) => new URL(u).host)).size).toBe(o.rpc.length);
      expect(o.rpc.length).toBeGreaterThan(1);
      expect(o.rpc.every((u) => new URL(u).protocol === "https:")).toBe(true);
      expect(Object.isFrozen(o)).toBe(true);
      // Donde la comisión sale de los mismos dólares, siempre queda un resto.
      expect(o.resto > 0n).toBe(o.comisionEnDolares);
    }
    expect(Object.isFrozen(LLEGADAS.mainnet)).toBe(true);
    expect(FIRMEZA).toBe(2000);
  });

  it("en la red principal el destino está escrito y en la de prueba no", () => {
    expect(StrKey.isValidEd25519PublicKey(LLEGADAS.mainnet.destinoFijo as string)).toBe(true);
    expect(LLEGADAS.testnet.destinoFijo).toBeNull();
  });

  it("una red que no está en la tabla no existe", () => {
    expect(origenDe("polygon")).toBe(ORIGENES.polygon);
    for (const x of ["", "ethereum", "toString", "__proto__"]) expect(origenDe(x)).toBeNull();
  });
});
