import { readFileSync } from "node:fs";
import { Keypair, StrKey } from "@stellar/stellar-sdk";
import { describe, expect, it } from "vitest";
import { CAMINOS, clasificarCamino, configDeUnaRed, creditosDelSello, creditosDelSorteo, dolaresDeCreditos, problemasDeLaConfiguracion } from "./caminos.mjs";

/** Cuentas de mentira, siempre las mismas: una semilla de un solo byte repetido. */
const G = (n) => Keypair.fromRawEd25519Seed(Buffer.alloc(32, n)).publicKey();
const C = (n) => StrKey.encodeContract(Buffer.alloc(32, n));

const COMISIONES = G(10);
const SELLADORA = G(11);
const SELLADORA_2 = G(12);
const SORTEADORA = G(13);
const ORGANIZA = G(20);
const OTRA = G(21);
const CUENTA_LLAVE = C(30);
const CODIGO = "ab".repeat(32);
const OTRO_CODIGO = "cd".repeat(32);

const config = {
  red: "mainnet",
  cuentaDeComisiones: COMISIONES,
  sorteadoras: [SORTEADORA],
  selladoras: [SELLADORA, SELLADORA_2],
  codigoDeLaCuenta: CODIGO,
  pruebaIgnorada: false,
  regla: { creditosPorConfirmacionConCofirma: 20, creditosPorDolar: 100 },
};

/** Un sello de cada camino, bien formado. Cada prueba cambia solo lo que quiere probar. */
const passkey = { organizadora: CUENTA_LLAVE, cuentaFuente: SELLADORA, cuentaQuePaga: COMISIONES, conAumento: true, codigoDeLaOrganizadora: CODIGO };
const deHoy = { organizadora: ORGANIZA, cuentaFuente: ORGANIZA, cuentaQuePaga: COMISIONES, conAumento: true, codigoDeLaOrganizadora: null };

describe("clasificarCamino: las muestras fijas", () => {
  it("un sello de la llave: organizadora de contrato con el código de la cuenta, desde una selladora y pagado por la cuenta de comisiones", () => {
    expect(clasificarCamino(passkey, config)).toEqual({ camino: CAMINOS.passkey, motivo: "cuenta-de-contrato-desde-selladora" });
    expect(clasificarCamino({ ...passkey, cuentaFuente: SELLADORA_2 }, config).camino).toBe(CAMINOS.passkey);
  });

  it("un sello de hoy: cuenta común, suya la transacción, comisión pagada por la cuenta de comisiones con aumento", () => {
    expect(clasificarCamino(deHoy, config)).toEqual({ camino: CAMINOS.firmaDeHoy, motivo: "cuenta-comun-pagada-con-aumento" });
  });

  it.each([
    ["otro código en la cuenta de contrato", { ...passkey, codigoDeLaOrganizadora: OTRO_CODIGO }, "codigo-distinto"],
    ["el código no se pudo leer", { ...passkey, codigoDeLaOrganizadora: null }, "codigo-sin-leer"],
    ["el código vino vacío", { ...passkey, codigoDeLaOrganizadora: "" }, "codigo-sin-leer"],
    ["origen que no es una selladora", { ...passkey, cuentaFuente: OTRA }, "origen-no-es-selladora"],
    ["el origen es la cuenta de comisiones, no una selladora", { ...passkey, cuentaFuente: COMISIONES }, "origen-no-es-selladora"],
    ["un sello de la llave que paga otra cuenta con aumento", { ...passkey, cuentaQuePaga: OTRA }, "paga-otra-cuenta"],
    ["un sello de la llave sin aumento de comisión", { ...passkey, conAumento: false }, "sin-aumento-de-comision"],
    ["un sello de la llave que la selladora paga sola", { ...passkey, cuentaQuePaga: SELLADORA, conAumento: false }, "sin-aumento-de-comision"],
    ["la cuenta común no lleva aumento de comisión", { ...deHoy, conAumento: false, cuentaQuePaga: ORGANIZA }, "sin-aumento-de-comision"],
    ["la comisión la paga otra cuenta con aumento", { ...deHoy, cuentaQuePaga: OTRA }, "paga-otra-cuenta"],
    ["la transacción no es de la organizadora", { ...deHoy, cuentaFuente: OTRA }, "origen-distinto-de-la-organizadora"],
    ["una selladora que sella con una cuenta común", { ...deHoy, cuentaFuente: SELLADORA, cuentaQuePaga: SELLADORA, conAumento: false }, "sin-aumento-de-comision"],
    ["una organizadora que no es dirección", { ...deHoy, organizadora: "no-es-una-direccion" }, "organizadora-invalida"],
    ["sin organizadora", {}, "organizadora-invalida"],
  ])("sin clasificar, sin adivinar: %s", (_que, sello, motivo) => {
    expect(clasificarCamino(sello, config)).toEqual({ camino: CAMINOS.sinClasificar, motivo });
  });

  it("sin las selladoras ni el código cargados, ninguna cuenta de contrato es de la llave", () => {
    const sinLlave = { ...config, selladoras: [], codigoDeLaCuenta: null };
    expect(clasificarCamino(passkey, sinLlave)).toEqual({ camino: CAMINOS.sinClasificar, motivo: "sin-configuracion-de-la-llave" });
    expect(clasificarCamino({ ...passkey, codigoDeLaOrganizadora: CODIGO }, { ...config, selladoras: [] }).camino).toBe(CAMINOS.sinClasificar);
    expect(clasificarCamino({ ...passkey }, { ...config, codigoDeLaCuenta: null }).camino).toBe(CAMINOS.sinClasificar);
    // El camino de hoy no depende de la llave.
    expect(clasificarCamino(deHoy, sinLlave).camino).toBe(CAMINOS.firmaDeHoy);
  });

  it("una organizadora de contrato nunca cuenta como camino de hoy, aunque pague la cuenta de comisiones con aumento", () => {
    const r = clasificarCamino({ ...passkey, codigoDeLaOrganizadora: OTRO_CODIGO, cuentaQuePaga: COMISIONES, conAumento: true }, config);
    expect(r.camino).toBe(CAMINOS.sinClasificar);
  });
});

describe("los créditos del proveedor, por regla", () => {
  it("un sello por la llave suma 0 créditos, y su sorteo también", () => {
    expect(creditosDelSello(CAMINOS.passkey, config)).toBe(0);
    for (const quien of [SORTEADORA, CUENTA_LLAVE, OTRA, null]) {
      expect(creditosDelSorteo({ camino: CAMINOS.passkey, cuentaFuenteDelSorteo: quien, organizadora: CUENTA_LLAVE }, config)).toBe(0);
    }
  });

  it("un sello de hoy cuesta lo que dice la regla", () => {
    expect(creditosDelSello(CAMINOS.firmaDeHoy, config)).toBe(20);
    expect(creditosDelSello(CAMINOS.firmaDeHoy, { ...config, regla: { ...config.regla, creditosPorConfirmacionConCofirma: 25 } })).toBe(25);
  });

  it("el sorteo cuesta si lo manda la propia organizadora, y 0 si lo manda una sorteadora del servicio", () => {
    expect(creditosDelSorteo({ camino: CAMINOS.firmaDeHoy, cuentaFuenteDelSorteo: ORGANIZA, organizadora: ORGANIZA }, config)).toBe(20);
    expect(creditosDelSorteo({ camino: CAMINOS.firmaDeHoy, cuentaFuenteDelSorteo: SORTEADORA, organizadora: ORGANIZA }, config)).toBe(0);
  });

  it("sin dato en vez de cero cuando no se sabe: quién mandó el sorteo, o un sello sin clasificar", () => {
    expect(creditosDelSorteo({ camino: CAMINOS.firmaDeHoy, cuentaFuenteDelSorteo: OTRA, organizadora: ORGANIZA }, config)).toBeNull();
    expect(creditosDelSorteo({ camino: CAMINOS.firmaDeHoy, cuentaFuenteDelSorteo: null, organizadora: ORGANIZA }, config)).toBeNull();
    expect(creditosDelSello(CAMINOS.sinClasificar, config)).toBeNull();
    expect(creditosDelSorteo({ camino: CAMINOS.sinClasificar, cuentaFuenteDelSorteo: ORGANIZA, organizadora: ORGANIZA }, config)).toBeNull();
  });

  it("un crédito son 1/100 de dólar por la regla de hoy", () => {
    expect(dolaresDeCreditos(20, config.regla)).toBe(0.2);
    expect(dolaresDeCreditos(40, config.regla)).toBe(0.4);
    expect(dolaresDeCreditos(0, config.regla)).toBe(0);
    expect(dolaresDeCreditos(15, config.regla)).toBe(0.15);
  });
});

describe("los sellos con la llave que ya están en la red", () => {
  it("todos los que trae el archivo versionado van por la llave, y el 26 y el 27 siguen siendo de ese camino", () => {
    const { sorteos } = JSON.parse(readFileSync(new URL("../../docs/metricas/costos-mainnet.json", import.meta.url), "utf8"));
    for (const id of [26, 27]) expect(sorteos.find((s) => s.id === id), `sorteo ${id}`).toMatchObject({ camino: CAMINOS.passkey, motivo: "cuenta-de-contrato-desde-selladora" });
  });
});

describe("el archivo de configuración de caminos del repositorio", () => {
  const archivo = JSON.parse(readFileSync(new URL("../../docs/metricas/caminos.json", import.meta.url), "utf8"));

  it("es válido", () => {
    expect(problemasDeLaConfiguracion(archivo)).toEqual([]);
  });

  it("la regla de créditos dice lo mismo que el README y la hoja de operación del servicio", () => {
    const readme = readFileSync(new URL("../../workers/patrocinio/README.md", import.meta.url), "utf8");
    const operacion = readFileSync(new URL("../../docs/operacion.md", import.meta.url), "utf8");
    expect(readme).toContain(`le cuesta ${archivo.regla.creditosPorConfirmacionConCofirma} créditos a Tinkazo`);
    expect(operacion).toContain(`${archivo.regla.creditosPorDolar} créditos son 1 dólar`);
  });

  it("la cuenta de comisiones de cada red es la patrocinadora que declara el servicio", () => {
    const toml = readFileSync(new URL("../../workers/patrocinio/wrangler.toml", import.meta.url), "utf8");
    const delaRed = (cabecera) => {
      const desde = toml.indexOf(cabecera);
      expect(desde, cabecera).toBeGreaterThanOrEqual(0);
      return /^CUENTA_PATROCINADORA = "([^"]+)"/m.exec(toml.slice(desde))?.[1];
    };
    expect(archivo.redes.testnet.cuentaDeComisiones).toBe(delaRed("[vars]"));
    expect(archivo.redes.mainnet.cuentaDeComisiones).toBe(delaRed("[env.mainnet.vars]"));
  });

  it("las selladoras de la red principal son las reales y las de la red de prueba siguen marcadas de prueba; el código de la cuenta es el real", () => {
    // El paquete D (9-dic): el código de la cuenta de la llave es el de `src/llave/red-base.ts`, en las dos redes.
    const base = readFileSync(new URL("../../src/llave/red-base.ts", import.meta.url), "utf8");
    const codigo = /export const CODIGO_CUENTA = "([0-9a-f]{64})"/.exec(base)?.[1];
    expect(codigo).toMatch(/^[0-9a-f]{64}$/);
    // Las de la red principal se publicaron el 20 de diciembre de 2026: sin la marca, el guion las usa.
    expect(archivo.redes.mainnet.selladoras.prueba).toBeUndefined();
    const principal = configDeUnaRed(archivo, "mainnet");
    expect(principal.selladoras).toEqual(archivo.redes.mainnet.selladoras.direcciones);
    expect(principal.selladoras).toHaveLength(2);
    expect(principal.pruebaIgnorada).toBe(false);
    for (const red of ["mainnet", "testnet"]) {
      expect(archivo.redes[red].codigoDeLaCuenta.prueba, `${red}.codigoDeLaCuenta`).toBeUndefined();
      expect(archivo.redes[red].codigoDeLaCuenta.hash, `${red}.codigoDeLaCuenta`).toBe(codigo);
      expect(configDeUnaRed(archivo, red).codigoDeLaCuenta).toBe(codigo);
    }
    // La red de prueba se reinicia: cada corrida local crea las suyas, y acá quedan de prueba.
    expect(archivo.redes.testnet.selladoras.prueba).toBe(true);
    const prueba = configDeUnaRed(archivo, "testnet");
    expect(prueba.selladoras).toEqual([]);
    expect(prueba.pruebaIgnorada).toBe(true);
    const conPrueba = configDeUnaRed(archivo, "testnet", { permitirPrueba: true });
    expect(conPrueba.selladoras).toEqual(archivo.redes.testnet.selladoras.direcciones);
    expect(conPrueba.pruebaIgnorada).toBe(false);
  });

  it("con la configuración de prueba ignorada, un sello de una cuenta de contrato no se clasifica", () => {
    const real = configDeUnaRed(archivo, "testnet");
    const falsa = configDeUnaRed(archivo, "testnet", { permitirPrueba: true });
    const sello = { ...passkey, cuentaFuente: falsa.selladoras[0], cuentaQuePaga: falsa.cuentaDeComisiones, codigoDeLaOrganizadora: falsa.codigoDeLaCuenta };
    expect(clasificarCamino(sello, falsa).camino).toBe(CAMINOS.passkey);
    expect(clasificarCamino(sello, real).camino).toBe(CAMINOS.sinClasificar);
  });

  it("rechaza lo mal escrito, sin lanzar al revisar", () => {
    const copia = () => JSON.parse(JSON.stringify(archivo));
    const malas = [
      (c) => (c.regla.creditosPorDolar = 0),
      (c) => (c.regla.creditosPorConfirmacionConCofirma = -1),
      (c) => (c.redes.mainnet.cuentaDeComisiones = "G123"),
      (c) => (c.redes.mainnet.selladoras.direcciones = ["no"]),
      (c) => (c.redes.mainnet.selladoras.direcciones = "G"),
      (c) => (c.redes.mainnet.sorteadoras = ["no"]),
      (c) => (c.redes.mainnet.codigoDeLaCuenta.hash = "C514D35E"),
      (c) => delete c.redes,
    ];
    for (const mala of malas) {
      const c = copia();
      mala(c);
      expect(problemasDeLaConfiguracion(c).length).toBeGreaterThan(0);
    }
    const sinRed = copia();
    expect(() => configDeUnaRed(sinRed, "otra")).toThrow(/no tiene la red/);
    const rota = copia();
    rota.redes.mainnet.cuentaDeComisiones = "x";
    expect(() => configDeUnaRed(rota, "mainnet")).toThrow(/no sirve/);
  });
});
