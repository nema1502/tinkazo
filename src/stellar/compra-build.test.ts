import { describe, expect, it } from "vitest";
import { problemasDeComprarConDolares, problemasDePagarConGoogle, problemasDePremios, problemasDelVoto } from "./premios-build";

/**
 * Las trabas del armado con comprar eventos con Mis dólares: dejan pasar solo esa forma. Pagar con el saldo de antes y la compra con QR
 * siguen frenados, también con la nueva prendida.
 */

const COBROS = "GDALL7OBL7A44KEXQJPQPKUFMS4A56UXWLTHNB3VIARSEJ65ILAZCFIT";
const COMPLETO = {
  VITE_COMPRA_CON_DOLARES: "1",
  VITE_ALTA: "1",
  VITE_ALTA_PAGO: "1",
  VITE_RAMPA: "premios",
  VITE_VOTO_POR_CONTENIDO: "1",
  VITE_PAGAR_CON_GOOGLE: "1",
  VITE_PAGOS: "1",
  VITE_RETIRO_COSTO: "0.50",
  VITE_RETIRO_CUENTA: COBROS,
  VITE_PATROCINIO_URL_MAINNET: "https://pm.tinkazo.app",
};
const TRABAS = { problemasDePremios, problemasDelVoto, problemasDePagarConGoogle };

describe("las tres trabas", () => {
  it("dejan pasar la compra con Mis dólares", () => {
    for (const [nombre, traba] of Object.entries(TRABAS)) expect(traba(COMPLETO), nombre).toEqual([]);
    expect(problemasDeComprarConDolares(COMPLETO)).toEqual([]);
  });

  it("siguen frenando pagar con el saldo y la compra con QR, con la nueva prendida y apagada", () => {
    for (const nueva of ["1", "0", ""]) {
      for (const [nombre, traba] of Object.entries(TRABAS)) {
        const env = { ...COMPLETO, VITE_COMPRA_CON_DOLARES: nueva };
        expect(traba({ ...env, VITE_PAGO_CON_SALDO: "1" }).join(" "), `${nombre} ${nueva}`).toContain("VITE_PAGO_CON_SALDO=1");
        expect(traba({ ...env, VITE_COMPRA_QR: "1" }).join(" "), `${nombre} ${nueva}`).toContain("VITE_COMPRA_QR=1");
      }
    }
  });
});

describe("lo que la compra necesita", () => {
  it("apagada no mira nada más", () => {
    for (const v of [undefined, "", " ", "0"]) expect(problemasDeComprarConDolares({ VITE_COMPRA_CON_DOLARES: v })).toEqual([]);
  });

  it("con un valor que no es 1 ni 0 no sale, y no lo escribe", () => {
    for (const v of ["true", " 1", "on"]) {
      const p = problemasDeComprarConDolares({ ...COMPLETO, VITE_COMPRA_CON_DOLARES: v });
      expect(p).toHaveLength(1);
      expect(p[0]).toContain("solo acepta 1 o 0");
    }
  });

  it("si falta algo, no sale y nombra qué, sin valores", () => {
    const sin = { VITE_ALTA: "0", VITE_ALTA_PAGO: "", VITE_RAMPA: "recibir", VITE_VOTO_POR_CONTENIDO: "", VITE_PAGAR_CON_GOOGLE: "0", VITE_RETIRO_CUENTA: "", VITE_PATROCINIO_URL_MAINNET: "https://otro.example.org" };
    for (const [k, v] of Object.entries(sin)) {
      const p = problemasDeComprarConDolares({ ...COMPLETO, [k]: v });
      expect(p, k).toHaveLength(1);
      expect(p[0], k).toContain(k);
      expect(p[0]).not.toContain("otro.example.org");
      expect(p[0]).not.toContain(COBROS);
    }
  });
});
