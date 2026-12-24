import { StrKey } from "@stellar/stellar-sdk/base";
import { describe, expect, it } from "vitest";
import { bolivianos, centavosDe, leerConfigQr, leerPreciosQr } from "./config-qr";
import { correoDeAviso } from "./correo-qr";
import { ENV_QR } from "./montaje-prueba";

describe("cuándo se prende", () => {
  it("solo con el 1 exacto, con las altas y con todo lo que necesita", () => {
    expect(leerConfigQr(ENV_QR, true)).toMatchObject({ activa: true, mira: true, falta: [], dia: 100 });
    for (const v of ["", "0", "true", " 1", "01", "si"]) expect(leerConfigQr({ ...ENV_QR, QR_BANCO: v }, true), v).toMatchObject({ activa: false, falta: [] });
    expect(leerConfigQr(ENV_QR, false)).toMatchObject({ activa: false, mira: false, falta: ["altas"] });
    expect(leerConfigQr({}, true)).toMatchObject({ activa: false, mira: false, falta: [] });
  });

  it("sin uno de sus tres secretos, o con uno mal, queda apagado y dice cuál", () => {
    const falta = (e: object) => leerConfigQr({ ...ENV_QR, ...e }, true);
    expect(falta({ QR_BANCO_CLAVE: "" }).falta).toEqual(["clave"]);
    expect(falta({ QR_BANCO_SECRETO: "corto" }).falta).toEqual(["secreto"]);
    expect(falta({ QR_BANCO_SECRETO: ENV_QR.QR_BANCO_CLAVE }).falta).toEqual(["claves-iguales"]);
    for (const u of ["", "http://cobros.example.org/crear", "https://a:b@cobros.example.org/", "https://cobros.example.org/?x=1", "nada"]) expect(falta({ QR_BANCO_URL: u }).falta, u).toEqual(["url"]);
    expect(falta({ QR_BANCO_PRECIOS: "" }).falta).toEqual(["precios"]);
    for (const d of ["0", "1001", "1e2", "-1"]) expect(falta({ QR_BANCO_DIA: d }).falta, d).toEqual(["dia"]);
    for (const e of [{ QR_BANCO_CLAVE: "" }, { QR_BANCO_SECRETO: "" }, { QR_BANCO_URL: "" }]) expect(falta(e).activa).toBe(false);
  });

  it("con el tope del día en 0 o mal escrito no vende, y lo ya pagado se entrega con el de siempre", () => {
    expect(leerConfigQr({ ...ENV_QR, QR_BANCO_DIA: "7" }, true)).toMatchObject({ dia: 7, entrega: 14 });
    for (const d of ["0", "1.000", "9999", "mil"]) expect(leerConfigQr({ ...ENV_QR, QR_BANCO_DIA: d }, true), d).toMatchObject({ activa: false, mira: true, entrega: 200 });
  });

  it("la lista de prueba: vacía no limita, y una mal escrita no abre la venta a nadie", () => {
    const g = StrKey.encodeEd25519PublicKey(Buffer.alloc(32, 7));
    const persona = `v1:${"a".repeat(64)}`;
    expect(leerConfigQr(ENV_QR, true).piloto).toBeNull();
    expect(leerConfigQr({ ...ENV_QR, QR_BANCO_PILOTO: ` ${g} , ${persona}` }, true)).toMatchObject({ activa: true, piloto: new Set([g, persona]) });
    for (const mal of [g.slice(1), `${g},`, "todos", "v1:abc", ","]) expect(leerConfigQr({ ...ENV_QR, QR_BANCO_PILOTO: mal }, true), mal).toMatchObject({ activa: false, falta: ["piloto"] });
  });

  it("una clave de prueba no vale en la red real, ni para mirar", () => {
    expect(leerConfigQr({ ...ENV_QR, QR_BANCO_CLAVE: "sk_test_0123456789abcdef" }, true)).toMatchObject({ activa: false, mira: false, falta: ["clave-de-prueba"] });
  });

  it("apagado con los secretos puestos, todavía puede mirar lo que quedó abierto", () => {
    expect(leerConfigQr({ ...ENV_QR, QR_BANCO: "0" }, true)).toMatchObject({ activa: false, mira: true });
  });
});

describe("los montos", () => {
  it("se leen en centavos y sin perder ninguno", () => {
    expect([6, "6", "6.0", "6.00", 5.99, "5.9", 60, 0.01].map(centavosDe)).toEqual([600, 600, 600, 600, 599, 590, 6000, 1]);
    for (const malo of [0, -6, "6,00", "5.999", "", null, undefined, Number.NaN, 1e21, {}, "seis"]) expect(centavosDe(malo), String(malo)).toBeNull();
    expect([600, 599, 750, 6000, 5].map(bolivianos)).toEqual(["6", "5.99", "7.50", "60", "0.05"]);
  });

  it("un renglón mal escrito rechaza todos los precios", () => {
    expect(leerPreciosQr("sorteo:6,treinta:60")).toEqual([{ id: "sorteo", centavos: 600 }, { id: "treinta", centavos: 6000 }]);
    for (const malo of ["", "sorteo", "sorteo:", "sorteo:0", "sorteo:6,", "sorteo:6,sorteo:7", "sorteo:6:1", "Sorteo:6", "alta:12", "sorteo:6,5"]) expect(leerPreciosQr(malo), malo).toBeNull();
  });
});

describe("los correos a quien opera", () => {
  it("van en los dos idiomas, con cifras y sin signos que no se usan", () => {
    for (const c of [correoDeAviso({ que: "factura" }), correoDeAviso({ que: "resolver", cuantos: 3 })]) {
      for (const t of [c.asunto, c.texto]) expect(t).not.toMatch(/[;«»·—–]/u);
      expect(c.asunto).toContain(" / ");
      expect(c.html).toContain('lang="en"');
    }
    expect(correoDeAviso({ que: "resolver", cuantos: 3 }).texto).toMatch(/: 3\.[\s\S]*: 3\./u);
  });
});
