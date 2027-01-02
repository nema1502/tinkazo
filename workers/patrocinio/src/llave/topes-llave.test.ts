import { Keypair } from "@stellar/stellar-sdk/base";
import { describe, expect, it } from "vitest";
import { T0, montarAltas } from "../altas-prueba";
import { leerConfig } from "../config";
import { Cupos } from "../cupos";
import type { Red } from "../red";
import { Portero, firmanteDe } from "../servicio";
import { sqlDePrueba } from "../sqlite-prueba";
import { AJUSTES_LLAVE, TOPES_LLAVE, creacionesPorGrupoDia, creacionesPorHora, desafiosPorHora, frenosDelRegaloDeLlave, limitesDeTitular, llaveEnPausa, regaloDeLlaveCerrado, regalosPorGrupoDia, sellarPorHora, topeDeBolsa, topeDelGratisMes } from "./topes-llave";

/**
 * Los topes de la llave: sus ajustes en caliente con techo en el código (por la ruta de ajustes de siempre), las bolsas, los
 * frenos y los topes de una persona, que no preguntan por el plan ni miran las cuentas verificadas.
 */

const XLM = 10_000_000;
const sinRed = {} as Red;

/** El portero de la prueba, con la llave prendida (sus ajustes existen solo así) salvo que se pida apagada. */
async function portero(env: Parameters<typeof leerConfig>[0] = {}, llave = true) {
  const cupos = new Cupos(sqlDePrueba());
  const cfg = leerConfig(env);
  const p = new Portero({ ...cfg, llave: { ...cfg.llave, activa: llave } }, cupos, sinRed, await firmanteDe(Keypair.random().secret()), Keypair.random().publicKey(), () => 1_800_000_000_000);
  return { p, cupos, ajuste: (c: string) => cupos.ajuste(c) };
}

describe("el tope del gratis por mes", () => {
  it("es el mismo del proveedor: la variable, el ajuste en caliente y 0 mal escrito; apagado, ninguno", () => {
    for (const env of [{}, { GRATIS_MES_TOPE: "7" }, { GRATIS_MES_TOPE: "cien" }])
      for (const ajuste of [undefined, "0", "25", "100001", "x"]) {
        const m = montarAltas({ GRATIS_MES: "1", ...env });
        if (ajuste !== undefined) m.cupos.fijarAjuste("gratis_mes_tope", ajuste, T0);
        expect(topeDelGratisMes(m.cfg, (c) => m.cupos.ajuste(c)), `${JSON.stringify(env)} ${ajuste}`).toBe(m.puerta.topeGratisMes());
      }
    expect(topeDelGratisMes(leerConfig({ RED: "mainnet", ALTAS: "1", GRATIS_MES: "0" }), () => "25")).toBeNull();
  });
});

describe("los ajustes de la llave", () => {
  it("son los dieciocho de la llave, cada uno con su valor por defecto y su techo", () => {
    expect(Object.values(AJUSTES_LLAVE).sort()).toEqual(
      ["llave_pausa", "llave_bolsa_crear", "llave_bolsa_sello", "llave_bolsa_renta", "llave_sellos_mes", "llave_regalo_dia", "llave_regalo_hora", "llave_crear_hora", "llave_desafio_hora", "llave_sellar_persona_hora", "llave_sellar_grupo_hora", "llave_regalo_grupo_dia", "llave_crear_grupo_dia", "llave_union", "llave_permiso", "llave_bolsa_permiso", "llave_permisos_persona_dia", "llave_huella"].sort(),
    );
    // La pausa de las uniones de las cuentas de antes (18-dic): 0 o 1, como la de la llave.
    expect(TOPES_LLAVE.llave_union).toEqual({ porDefecto: 0, techo: 1 });
    // El permiso por horas (issue 850): su interruptor en caliente, su bolsa y cuántos abre una persona por día.
    expect(TOPES_LLAVE.llave_permiso).toEqual({ porDefecto: 0, techo: 1 });
    expect(TOPES_LLAVE.llave_bolsa_permiso).toEqual({ porDefecto: 3 * XLM, techo: 6 * XLM });
    expect(TOPES_LLAVE.llave_permisos_persona_dia).toEqual({ porDefecto: 6, techo: 50 });
    // Entrar con la huella (#557): su interruptor en caliente.
    expect(TOPES_LLAVE.llave_huella).toEqual({ porDefecto: 0, techo: 1 });
    // El freno de desafíos por grupo de dirección: alto, porque un evento entero sale por la misma red.
    expect(TOPES_LLAVE.llave_desafio_hora).toEqual({ porDefecto: 2_000, techo: 20_000 });
    expect(desafiosPorHora(() => undefined)).toBe(2_000);
    expect(desafiosPorHora(() => "15000")).toBe(15_000);
    expect(desafiosPorHora(() => "20001")).toBe(2_000);
    expect(TOPES_LLAVE.llave_bolsa_crear).toEqual({ porDefecto: 3 * XLM, techo: 6 * XLM });
    expect(TOPES_LLAVE.llave_bolsa_sello).toEqual({ porDefecto: 8 * XLM, techo: 12 * XLM });
    expect(TOPES_LLAVE.llave_bolsa_renta).toEqual({ porDefecto: 2 * XLM, techo: 4 * XLM });
    expect(TOPES_LLAVE.llave_crear_hora.porDefecto).toBe(10);
    // Los que cuentan por conexión: el de creaciones nace en 2 por día, como siempre, y se puede subir para un evento.
    expect(TOPES_LLAVE.llave_crear_grupo_dia).toEqual({ porDefecto: 2, techo: 200 });
    expect(TOPES_LLAVE.llave_regalo_grupo_dia).toEqual({ porDefecto: 5, techo: 1_000 });
    expect([creacionesPorGrupoDia(() => undefined), creacionesPorGrupoDia(() => "40"), creacionesPorGrupoDia(() => "201"), creacionesPorGrupoDia(() => "0")]).toEqual([2, 40, 2, 2]);
    expect([regalosPorGrupoDia(() => undefined), regalosPorGrupoDia(() => "40"), regalosPorGrupoDia(() => "1001"), regalosPorGrupoDia(() => "0")]).toEqual([5, 40, 5, 5]);
    expect(sellarPorHora(() => undefined)).toEqual({ persona: 300, grupo: 3_000 });
    expect(sellarPorHora((c) => (c === "llave_sellar_persona_hora" ? "3001" : "30000"))).toEqual({ persona: 300, grupo: 30_000 });
  });

  it("la ruta de ajustes los acepta de 0 a su techo, y nada por encima, ni con decimales, ni negativos", async () => {
    const { p, ajuste } = await portero();
    for (const [clave, { techo }] of Object.entries(TOPES_LLAVE)) {
      expect(p.ajustar(clave, techo), clave).toBe(true);
      expect(ajuste(clave), clave).toBe(String(techo));
      expect(p.ajustar(clave, techo + 1), clave).toBe(false);
      expect(p.ajustar(clave, -1), clave).toBe(false);
      expect(p.ajustar(clave, 0.5), clave).toBe(false);
      expect(p.ajustar(clave, 0), clave).toBe(true);
    }
    expect(p.ajustar("llave_otra", 1)).toBe(false);
  });

  it("con la llave apagada, la ruta de ajustes no conoce ninguna clave llave_*: 400 como antes de la llave, sin guardar nada", async () => {
    const { p, ajuste } = await portero({}, false);
    for (const [clave, { porDefecto }] of Object.entries(TOPES_LLAVE)) {
      for (const valor of [0, 1, porDefecto]) expect(p.ajustar(clave, valor), `${clave} ${valor}`).toBe(false);
      expect(ajuste(clave), clave).toBeUndefined();
    }
    // Las de siempre siguen igual.
    expect(p.ajustar("max_sellos_mes", 10)).toBe(true);
    expect(ajuste("max_sellos_mes")).toBe("10");
  });

  it("lo ajustado vale hasta su techo; 0 o algo mal escrito vuelve al de por defecto", async () => {
    const { p, ajuste } = await portero();
    expect(topeDeBolsa("crear", ajuste)).toBe(3 * XLM);
    p.ajustar("llave_bolsa_crear", 5 * XLM);
    expect(topeDeBolsa("crear", ajuste)).toBe(5 * XLM);
    p.ajustar("llave_bolsa_crear", 0);
    expect(topeDeBolsa("crear", ajuste)).toBe(3 * XLM);
    expect(topeDeBolsa("sello", () => "9e9")).toBe(8 * XLM);
    expect(topeDeBolsa("renta", () => String(10 * XLM))).toBe(2 * XLM);
    expect(frenosDelRegaloDeLlave(() => undefined)).toEqual({ dia: 30, hora: 10 });
    expect(creacionesPorHora(() => "25")).toBe(25);
    expect(llaveEnPausa(ajuste)).toBe(false);
    p.ajustar("llave_pausa", 1);
    expect(llaveEnPausa(ajuste)).toBe(true);
    expect(p.ajustar("llave_pausa", 2)).toBe(false);
  });

  it("los frenos del regalo: un 0 puesto en caliente vale 0 (cierra), no el de por defecto; mal escrito, el de por defecto", async () => {
    const { p, ajuste } = await portero();
    p.ajustar("llave_regalo_dia", 0);
    expect(frenosDelRegaloDeLlave(ajuste)).toEqual({ dia: 0, hora: 10 });
    p.ajustar("llave_regalo_dia", 5);
    p.ajustar("llave_regalo_hora", 0);
    expect(frenosDelRegaloDeLlave(ajuste)).toEqual({ dia: 5, hora: 0 });
    expect(frenosDelRegaloDeLlave((c) => (c === "llave_regalo_hora" ? "00" : c === "llave_regalo_dia" ? "x" : undefined))).toEqual({ dia: 30, hora: 10 });
  });
});

describe("el regalo de la llave cerrado, con la regla del del proveedor", () => {
  const PRINCIPAL = { RED: "mainnet", ALTAS: "1", POLLAR_APP_ID: "app_inventada" };
  const nada = () => undefined;
  const con = (clave: string, valor: string) => (c: string) => (c === clave ? valor : undefined);

  it("abierto con la bienvenida de la red principal y sin ningún ajuste que lo cierre", () => {
    expect(regaloDeLlaveCerrado(leerConfig(PRINCIPAL), nada)).toBe(false);
  });

  it("en la red principal lo cierran BIENVENIDA en 0, las altas apagadas, y los sorteos o los días en 0 o mal escritos", () => {
    for (const extra of [{ BIENVENIDA: "0" }, { ALTAS: "0" }, { BIENVENIDA_SORTEOS: "0" }, { BIENVENIDA_DIAS: "0" }, { BIENVENIDA_SORTEOS: "tres" }]) {
      expect(regaloDeLlaveCerrado(leerConfig({ ...PRINCIPAL, ...extra }), nada), JSON.stringify(extra)).toBe(true);
    }
  });

  it("en las dos redes lo cierran bienvenida_cerrada, la pausa de las altas y un 0 en sus frenos", () => {
    for (const cfg of [leerConfig(PRINCIPAL), leerConfig({ RED: "testnet" })]) {
      expect(regaloDeLlaveCerrado(cfg, nada), cfg.red).toBe(false);
      for (const [clave, valor] of [
        ["bienvenida_cerrada", "1"],
        ["altas_pausadas", "1"],
        ["llave_regalo_dia", "0"],
        ["llave_regalo_hora", "0"],
      ] as const) {
        expect(regaloDeLlaveCerrado(cfg, con(clave, valor)), `${cfg.red} ${clave}`).toBe(true);
      }
      // Abrirlo otra vez es sacar el ajuste: bienvenida_cerrada en 0 y la pausa en 0 no lo cierran.
      expect(regaloDeLlaveCerrado(cfg, con("bienvenida_cerrada", "0")), cfg.red).toBe(false);
      expect(regaloDeLlaveCerrado(cfg, con("altas_pausadas", "0")), cfg.red).toBe(false);
    }
  });

  it("en la red de prueba la bienvenida de la configuración no se mira (ahí siempre está apagada): la corrida local regala igual", () => {
    const prueba = leerConfig({ RED: "testnet" });
    expect(prueba.bienvenida).toBe(false);
    expect(regaloDeLlaveCerrado(prueba, nada)).toBe(false);
    // Con los sorteos o los días por debajo de 1, en cualquier red.
    expect(regaloDeLlaveCerrado({ ...prueba, bienvenidaSorteos: 0 }, nada)).toBe(true);
    expect(regaloDeLlaveCerrado({ ...prueba, bienvenidaDias: 0 }, nada)).toBe(true);
  });
});

describe("los topes de una persona", () => {
  it("sus sellos del mes son los de siempre de una cuenta o los ajustados, con los sorteos oficiales siempre y la bolsa de sellos como tope", async () => {
    const { p, ajuste } = await portero({ RED: "testnet", MAX_SELLOS_MES: "12" });
    expect(p.limitesDeTitular()).toEqual({ maxSellos: 12, maxSorteos: 24, topeGeneral: 8 * XLM, reservaSorteo: 82_000, porSorteos: true });
    p.ajustar("llave_sellos_mes", 40);
    p.ajustar("llave_bolsa_sello", 10 * XLM);
    expect(limitesDeTitular(leerConfig({ RED: "mainnet", MAX_SELLOS_MES: "12" }), ajuste)).toEqual({ maxSellos: 40, maxSorteos: 40, topeGeneral: 10 * XLM, reservaSorteo: 82_000, porSorteos: true });
  });

  it("no miran las cuentas verificadas ni el ajuste de sellos de las G", async () => {
    const { p } = await portero({ RED: "testnet", CUENTAS_VERIFICADAS: "GABC" });
    p.ajustar("max_sellos_mes", 3);
    expect(p.limitesDeTitular().maxSellos).toBe(20);
  });

  it("con MAX_SELLOS_MES por encima del techo, el techo", () => {
    expect(limitesDeTitular(leerConfig({ RED: "testnet", MAX_SELLOS_MES: "5000" }), () => undefined).maxSellos).toBe(TOPES_LLAVE.llave_sellos_mes.techo);
  });
});
