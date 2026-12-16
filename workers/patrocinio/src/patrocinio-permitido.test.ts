import { Keypair } from "@stellar/stellar-sdk/base";
import { describe, expect, it } from "vitest";
import { type Env, leerConfig } from "./config";
import { patrocinioEsperado } from "./vigilancia";

/**
 * `PATROCINIO_PERMITIDO` solo vale con la venta prendida (la carga o la compra con QR) o con algún pago prendido y bien
 * escrito (los premios, los retiros o el alta de quien ganó), porque `sponsor_trustlines` paga la línea del USDC de las
 * cuentas de Google. Con la venta cerrada y los pagos apagados, la vigilancia vuelve a esperar todo el patrocinio de
 * Pollar apagado: si alguien lo prende sin querer, avisa.
 */

const BASE: Partial<Env> = { RED: "mainnet", ALTAS: "1", POLLAR_APP_ID: "app" };
const LISTA = "sponsor_trustlines,sponsor_transfer_cosigned";

describe("PATROCINIO_PERMITIDO y la venta", () => {
  it("con la venta y los pagos apagados la lista queda vacía: la vigilancia espera todo apagado", () => {
    for (const env of [{}, { COMPRAS_QR: "0", CARGAS: "0" }, { COMPRAS_QR: "true" }, { ALTAS: "0", COMPRAS_QR: "1", CARGAS: "1" }]) {
      const cfg = leerConfig({ ...BASE, PATROCINIO_PERMITIDO: LISTA, ...env });
      expect(cfg.patrocinioPermitido, JSON.stringify(env)).toEqual([]);
      expect(patrocinioEsperado({ sponsor_trustlines: true, sponsor_transfer_cosigned: false }, cfg.patrocinioPermitido).esperado, JSON.stringify(env)).toBe(false);
    }
  });

  it("con la carga o la compra con QR prendidas, la lista vale", () => {
    for (const env of [{ CARGAS: "1" }, { COMPRAS_QR: "1" }, { CARGAS: "1", COMPRAS_QR: "1" }]) {
      const cfg = leerConfig({ ...BASE, PATROCINIO_PERMITIDO: LISTA, ...env });
      expect(cfg.patrocinioPermitido, JSON.stringify(env)).toEqual(["sponsor_transfer_cosigned", "sponsor_trustlines"]);
      expect(cfg.faltaAltas).toEqual([]);
      expect(patrocinioEsperado({ sponsor_trustlines: true, sponsor_transfer_cosigned: true }, cfg.patrocinioPermitido).esperado, JSON.stringify(env)).toBe(true);
    }
  });

  it("con la venta cerrada y alguna forma de pago prendida, la lista vale: sponsor_trustlines paga la línea del USDC de las cuentas de Google", () => {
    const cobros = Keypair.random().publicKey();
    const conCosto = { CUENTA_COBROS: cobros, COSTO_RETIRO: "0.50" };
    for (const env of [{ PAGOS_PREMIO: "1", ...conCosto }, { RETIROS: "1", ...conCosto }, { ALTAS_PREMIO: "1" }]) {
      const cfg = leerConfig({ ...BASE, PATROCINIO_PERMITIDO: LISTA, ...env });
      expect(cfg.cargas || cfg.comprasQr, JSON.stringify(env)).toBe(false);
      expect(cfg.patrocinioPermitido, JSON.stringify(env)).toEqual(["sponsor_transfer_cosigned", "sponsor_trustlines"]);
      expect(cfg.faltaAltas, JSON.stringify(env)).toEqual([]);
      expect(patrocinioEsperado({ sponsor_trustlines: true, sponsor_transfer_cosigned: false }, cfg.patrocinioPermitido).esperado, JSON.stringify(env)).toBe(true);
      // Una bandera fuera de la lista sigue siendo un problema.
      expect(patrocinioEsperado({ sponsor_trustlines: true, sponsor_all_contracts: true }, cfg.patrocinioPermitido), JSON.stringify(env)).toEqual({ esperado: false, prendidos: ["sponsor_all_contracts"] });
    }
  });

  it("con la venta cerrada y los pagos apagados o sin prender de verdad, la lista queda vacía y sponsor_trustlines prendido es un problema", () => {
    for (const env of [{ PAGOS_PREMIO: "0", RETIROS: "0", ALTAS_PREMIO: "0" }, { PAGOS_PREMIO: "true" }, { RETIROS: "1" }, { PAGOS_PREMIO: "1" }, { ALTAS: "0", PAGOS_PREMIO: "1", ALTAS_PREMIO: "1" }]) {
      const cfg = leerConfig({ ...BASE, PATROCINIO_PERMITIDO: LISTA, ...env });
      expect(cfg.patrocinioPermitido, JSON.stringify(env)).toEqual([]);
      expect(patrocinioEsperado({ sponsor_trustlines: true }, cfg.patrocinioPermitido), JSON.stringify(env)).toEqual({ esperado: false, prendidos: ["sponsor_trustlines"] });
      expect(patrocinioEsperado({ sponsor_trustlines: false, sponsor_all_contracts: true }, cfg.patrocinioPermitido).esperado, JSON.stringify(env)).toBe(false);
    }
  });

  it("un pago prendido con un número mal escrito queda apagado y la lista no vale: sponsor_trustlines prendido es un problema", () => {
    const cobros = Keypair.random().publicKey();
    const retiro: Partial<Env> = { RETIROS: "1", CUENTA_COBROS: cobros, COSTO_RETIRO: "0.50" };
    const premio: Partial<Env> = { PAGOS_PREMIO: "1", CUENTA_COBROS: cobros, COSTO_RETIRO: "0.50" };
    // Cada caso: la configuración, la variable que se anota como mal escrita y por qué está mal.
    const casos: Array<[Partial<Env>, string]> = [
      [{ ...premio, TOPE_PAGOS_STROOPS: "20.000.000" }, "tope-pagos"],
      [{ ...premio, TOPE_PAGOS_STROOPS: "100000001" }, "tope-pagos"],
      [{ ...premio, PAGOS_RECHAZADOS_DIA: "veinte" }, "pagos-rechazos"],
      [{ ...premio, PAGOS_RECHAZADOS_DIA: "101" }, "pagos-rechazos"],
      [{ ...retiro, TOPE_PAGOS_STROOPS: "20.000.000" }, "tope-pagos"],
      [{ ...retiro, PAGOS_RECHAZADOS_DIA: "2 0" }, "pagos-rechazos"],
    ];
    for (const [env, anotada] of casos) {
      const cfg = leerConfig({ ...BASE, PATROCINIO_PERMITIDO: LISTA, ...env });
      const que = JSON.stringify(env);
      expect(cfg.pagosPremio || cfg.retiros, que).toBe(false);
      expect(cfg.faltaAltas, que).toContain(anotada);
      expect(cfg.patrocinioPermitido, que).toEqual([]);
      expect(patrocinioEsperado({ sponsor_trustlines: true }, cfg.patrocinioPermitido), que).toEqual({
        esperado: false,
        prendidos: ["sponsor_trustlines"],
      });
    }
    // Control: con los mismos números bien escritos, el pago se prende y la lista vale.
    const bien = leerConfig({ ...BASE, PATROCINIO_PERMITIDO: LISTA, ...premio, TOPE_PAGOS_STROOPS: "20000000", PAGOS_RECHAZADOS_DIA: "20" });
    expect(bien.pagosPremio).toBe(true);
    expect(bien.patrocinioPermitido).toEqual(["sponsor_transfer_cosigned", "sponsor_trustlines"]);
    expect(bien.faltaAltas).toEqual([]);
  });

  it("los pagos prendidos no valen en testnet ni con la lista mal escrita", () => {
    expect(leerConfig({ RED: "testnet", ALTAS: "1", POLLAR_APP_ID: "app", PAGOS_PREMIO: "1", PATROCINIO_PERMITIDO: LISTA }).patrocinioPermitido).toEqual([]);
    expect(leerConfig({ ...BASE, PAGOS_PREMIO: "1", PATROCINIO_PERMITIDO: "sponsor_trustlines;x" }).patrocinioPermitido).toEqual([]);
  });

  it("mal escrita se anota igual con la venta cerrada: así se ve antes de abrir", () => {
    const cfg = leerConfig({ ...BASE, PATROCINIO_PERMITIDO: "sponsor_trustlines;x" });
    expect(cfg.patrocinioPermitido).toEqual([]);
    expect(cfg.faltaAltas).toEqual(["patrocinio-permitido"]);
  });
});
