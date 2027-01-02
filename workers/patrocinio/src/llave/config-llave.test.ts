import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { Account, Keypair, MuxedAccount, Networks, Operation, TransactionBuilder } from "@stellar/stellar-sdk/base";
import { afterEach, describe, expect, it, vi } from "vitest";
import { leerConfig } from "../config";
import { cuentaPatrocinadoraDe } from "../cuentas-portero";
import { firmanteDe } from "../servicio";
import { type EnvLlave, leerConfigLlave, secretoDeCorreo } from "./config-llave";

/**
 * `cfg.llave`: solo un "1" prende, en la red principal hacen falta `LLAVE` y `LLAVE_MAINNET`, en la de prueba `LLAVE` y
 * `LLAVE_PRUEBA` (y solo atiende en un anfitrión local), y `LLAVE_PRUEBA` en la red principal se ignora. Y en las dos, todo lo
 * que el contrato pide para prenderla: las cinco claves, el cliente de Google, el RP ID, los orígenes, el desplegador, las
 * selladoras y el sorteo por el servicio. Lo que falte o esté mal la deja apagada, con su nombre en `falta`.
 *
 * El desplegador de la red principal está escrito en el código (`src/llave/redes.ts`), y su maestra no está en el repositorio:
 * para ver la llave prendida en la red principal, la prueba le pone a esa fila uno con su semilla (`conDesplegadorPrincipal`).
 */

const fila = vi.hoisted(() => ({ desplegadorPrincipal: null as string | null }));
vi.mock("./redes", async (importOriginal) => {
  const o = await importOriginal<typeof import("./redes")>();
  return {
    ...o,
    desplegadorDe: (red: "testnet" | "mainnet", variable?: string | null) => {
      if (red !== "mainnet" || fila.desplegadorPrincipal === null) return o.desplegadorDe(red, variable);
      const v = (variable ?? "").trim();
      if (v !== "" && v !== fila.desplegadorPrincipal) throw new o.HuecoDeRed("desplegador", red);
      return fila.desplegadorPrincipal;
    },
  };
});
afterEach(() => {
  fila.desplegadorPrincipal = null;
});

const semilla = () => Keypair.random().secret();
/** Las cinco claves, bien cargadas y distintas, y los secretos de hoy (también distintos). */
function claves(): Partial<EnvLlave> {
  return {
    SESION_SECRETO: "s".repeat(32),
    PERSONA_SECRETO_V1: "p".repeat(40),
    CORREO_SECRETO_V1: "c".repeat(48),
    CLAVE_DESPLEGADOR: semilla(),
    CLAVE_SELLADORAS: semilla(),
    CUPON_SECRETO: "u".repeat(32),
    ADMIN_TOKEN: "a".repeat(40),
  };
}
const SELLADORAS = [Keypair.random().publicKey(), Keypair.random().publicKey()];
const DESPLEGADOR = Keypair.random().publicKey();
/** El desplegador escrito en la fila de la red principal, a mano: si la fila cambia, estas pruebas fallan. */
const DESPLEGADOR_DE_LA_FILA = "GAQYOFGLTRFHXKQ3RNJMC64XFULFB4ZYD2C3LBF7WZCG4FWKMSK5XQ66";
/** Un desplegador de la red principal con su maestra (`CLAVE_DESPLEGADOR`), como en la red de verdad, para verla prendida. */
const PAR_DESPLEGADOR_PRINCIPAL = Keypair.random();
const DESPLEGADOR_PRINCIPAL = PAR_DESPLEGADOR_PRINCIPAL.publicKey();
/**
 * Pares inventados para la prueba, como en la red de verdad: la sorteadora con su semilla (su cuenta es `CUENTA_SORTEADORA`), la
 * patrocinadora sin semilla, la semilla del Worker (W) como una firmante aparte y la de cobros sin semilla.
 */
const PAR_SORTEADORA = Keypair.random();
const SORTEADORA = PAR_SORTEADORA.publicKey();
const PATROCINADORA = Keypair.random().publicKey();
const PAR_WORKER = Keypair.random();
const WORKER = PAR_WORKER.publicKey();
const COBROS = Keypair.random().publicKey();
const conDesplegadorPrincipal = () => {
  fila.desplegadorPrincipal = DESPLEGADOR_PRINCIPAL;
};
const RESTO_PRINCIPAL: Partial<EnvLlave> = {
  CLAVE_DESPLEGADOR: PAR_DESPLEGADOR_PRINCIPAL.secret(),
  GOOGLE_CLIENT_ID: "123-abc.apps.googleusercontent.com",
  LLAVE_RP_ID: "tinkazo.app",
  LLAVE_ORIGENES: "https://tinkazo.app",
  CUENTAS_SELLADORAS: SELLADORAS.join(","),
  SORTEO_SERVIDOR: "1",
  ALTAS: "1",
  CUENTA_SORTEADORA: SORTEADORA,
  CLAVE_SORTEADORA: PAR_SORTEADORA.secret(),
  CUENTA_PATROCINADORA: PATROCINADORA,
  CLAVE_PATROCINADOR: PAR_WORKER.secret(),
  CUENTA_COBROS: COBROS,
};
const RESTO_PRUEBA: Partial<EnvLlave> = {
  GOOGLE_CLIENT_ID: "prueba.tinkazo.invalid",
  LLAVE_RP_ID: "localhost",
  LLAVE_ORIGENES: "http://localhost:4173",
  CUENTA_DESPLEGADOR: DESPLEGADOR,
  CUENTAS_SELLADORAS: SELLADORAS.join(","),
  SORTEO_SERVIDOR: "1",
  CUENTA_SORTEADORA: SORTEADORA,
  CLAVE_SORTEADORA: PAR_SORTEADORA.secret(),
};
const principal = (extra: Partial<EnvLlave> = {}): Partial<EnvLlave> => ({ RED: "mainnet", ...claves(), ...RESTO_PRINCIPAL, ...extra });
const prueba = (extra: Partial<EnvLlave> = {}): Partial<EnvLlave> => ({ RED: "testnet", ...claves(), ...RESTO_PRUEBA, ...extra });

describe("las reglas de LLAVE, LLAVE_MAINNET y LLAVE_PRUEBA", () => {
  it("sin LLAVE no se prende en ninguna red, aunque estén las otras dos, y nada se lee", () => {
    conDesplegadorPrincipal();
    for (const env of [principal({ LLAVE_MAINNET: "1", LLAVE_PRUEBA: "1" }), prueba({ LLAVE_MAINNET: "1", LLAVE_PRUEBA: "1" })]) {
      expect(leerConfigLlave(env)).toEqual({ activa: false, soloLocal: false, googleClientId: null, rpId: null, origenes: [], desplegador: null, selladoras: [], avisoCorreo: false, permiso: false, huella: false, falta: [], renta: null, faltaRenta: [] });
    }
  });

  it("solo un 1 prende: ni 0, ni true, ni 1 con espacios", () => {
    conDesplegadorPrincipal();
    for (const LLAVE of ["0", "true", " 1", "1 ", "si", ""]) {
      expect(leerConfigLlave(principal({ LLAVE, LLAVE_MAINNET: "1" })).activa, JSON.stringify(LLAVE)).toBe(false);
      expect(leerConfigLlave(prueba({ LLAVE, LLAVE_PRUEBA: "1" })).activa, JSON.stringify(LLAVE)).toBe(false);
    }
    expect(leerConfigLlave(principal({ LLAVE: "1", LLAVE_MAINNET: "true" })).activa).toBe(false);
    expect(leerConfigLlave(prueba({ LLAVE: "1", LLAVE_PRUEBA: "true" })).activa).toBe(false);
  });

  it("red principal: LLAVE sola no alcanza; con LLAVE_MAINNET y todo lo demás, sí, con su desplegador en el código", () => {
    conDesplegadorPrincipal();
    const sola = leerConfigLlave(principal({ LLAVE: "1" }));
    expect(sola.activa).toBe(false);
    expect(sola.falta).toEqual(["llave-mainnet"]);
    const con = leerConfigLlave(principal({ LLAVE: "1", LLAVE_MAINNET: "1" }));
    expect(con).toMatchObject({ activa: true, soloLocal: false, rpId: "tinkazo.app", origenes: ["https://tinkazo.app"], selladoras: SELLADORAS, desplegador: DESPLEGADOR_PRINCIPAL, falta: [] });
  });

  it("red principal de hoy: el desplegador es el escrito en la fila, y con otra semilla que su maestra la llave queda apagada", () => {
    const cfg = leerConfigLlave(principal({ LLAVE: "1", LLAVE_MAINNET: "1" }));
    expect(cfg.desplegador).toBe(DESPLEGADOR_DE_LA_FILA);
    expect(cfg.activa).toBe(false);
    expect(cfg.falta).toEqual(["clave-desplegador"]);
    // Con la misma cuenta por variable, igual; con otra, falta la cuenta.
    expect(leerConfigLlave(principal({ LLAVE: "1", LLAVE_MAINNET: "1", CUENTA_DESPLEGADOR: DESPLEGADOR_DE_LA_FILA }))).toMatchObject({ desplegador: DESPLEGADOR_DE_LA_FILA, falta: ["clave-desplegador"] });
    expect(leerConfigLlave(principal({ LLAVE: "1", LLAVE_MAINNET: "1", CUENTA_DESPLEGADOR: DESPLEGADOR_PRINCIPAL }))).toMatchObject({ desplegador: null, activa: false, falta: ["cuenta-desplegador"] });
  });

  it("red principal: LLAVE_PRUEBA se ignora, no prende ni cambia nada", () => {
    conDesplegadorPrincipal();
    expect(leerConfigLlave(principal({ LLAVE: "1", LLAVE_PRUEBA: "1" })).activa).toBe(false);
    const sin = principal({ LLAVE: "1", LLAVE_MAINNET: "1" });
    expect(leerConfigLlave({ ...sin, LLAVE_PRUEBA: "1" })).toEqual(leerConfigLlave(sin));
    expect(leerConfigLlave({ ...sin, LLAVE_PRUEBA: "1" }).soloLocal).toBe(false);
  });

  it("red de prueba: LLAVE sola no alcanza, LLAVE_MAINNET no la prende, con LLAVE_PRUEBA sí y solo en local", () => {
    const sola = leerConfigLlave(prueba({ LLAVE: "1" }));
    expect(sola.activa).toBe(false);
    expect(sola.falta).toEqual(["llave-prueba"]);
    expect(leerConfigLlave(prueba({ LLAVE: "1", LLAVE_MAINNET: "1" })).activa).toBe(false);
    expect(leerConfigLlave(prueba({ LLAVE: "1", LLAVE_PRUEBA: "1" }))).toMatchObject({ activa: true, soloLocal: true, rpId: "localhost", desplegador: DESPLEGADOR, falta: [] });
  });

  it("sin RED es la red de prueba, como en leerConfig", () => {
    const { RED: _, ...sinRed } = prueba({ LLAVE: "1", LLAVE_PRUEBA: "1" });
    expect(leerConfigLlave(sinRed)).toMatchObject({ activa: true, soloLocal: true });
  });
});

describe("cualquier cosa que falte o esté mal la deja apagada, con su nombre", () => {
  const casos: Array<[string, Partial<EnvLlave>, string]> = [
    ["sin cliente de Google", { GOOGLE_CLIENT_ID: "" }, "google-client-id"],
    ["cliente de Google mal escrito", { GOOGLE_CLIENT_ID: "con espacios adentro" }, "google-client-id"],
    ["sin RP ID", { LLAVE_RP_ID: "" }, "rp-id"],
    ["RP ID mal escrito", { LLAVE_RP_ID: "Local Host" }, "rp-id"],
    ["sin orígenes", { LLAVE_ORIGENES: "" }, "origenes"],
    ["un origen de otro sitio", { LLAVE_ORIGENES: "http://localhost:4173,https://otro.example" }, "origenes"],
    ["sin desplegador", { CUENTA_DESPLEGADOR: "" }, "cuenta-desplegador"],
    ["desplegador mal escrito", { CUENTA_DESPLEGADOR: "G" }, "cuenta-desplegador"],
    ["sin selladoras", { CUENTAS_SELLADORAS: "" }, "cuentas-selladoras"],
    ["una selladora igual al desplegador", { CUENTAS_SELLADORAS: `${SELLADORAS[0]},${DESPLEGADOR}` }, "cuentas-selladoras"],
    ["sin el sorteo por el servicio", { SORTEO_SERVIDOR: "" }, "sorteo-servidor"],
    ["sorteo por el servicio en 0", { SORTEO_SERVIDOR: "0" }, "sorteo-servidor"],
    ["sin la sorteadora", { CUENTA_SORTEADORA: "" }, "cuenta-sorteadora"],
    ["la sorteadora mal escrita", { CUENTA_SORTEADORA: "GNOESUNACUENTA" }, "cuenta-sorteadora"],
    ["la sorteadora sin su semilla", { CLAVE_SORTEADORA: "" }, "clave-sorteadora"],
    ["una semilla que no es la de la sorteadora", { CLAVE_SORTEADORA: semilla() }, "clave-sorteadora"],
    ["una selladora igual a la sorteadora", { CUENTAS_SELLADORAS: `${SELLADORAS[0]},${SORTEADORA}` }, "cuentas-selladoras"],
    ["sin una clave", { SESION_SECRETO: "" }, "sesion-secreto"],
  ];
  for (const [nombre, extra, motivo] of casos) {
    it(`${nombre}: apagada, con ${motivo} en falta`, () => {
      const cfg = leerConfigLlave(prueba({ LLAVE: "1", LLAVE_PRUEBA: "1", ...extra }));
      expect(cfg.activa).toBe(false);
      expect(cfg.falta).toContain(motivo);
    });
  }

  it("en la red principal, la audiencia de prueba no vale como cliente de Google", () => {
    conDesplegadorPrincipal();
    const cfg = leerConfigLlave(principal({ LLAVE: "1", LLAVE_MAINNET: "1", GOOGLE_CLIENT_ID: "prueba.tinkazo.invalid" }));
    expect(cfg).toMatchObject({ activa: false, googleClientId: null });
    expect(cfg.falta).toEqual(["google-client-id"]);
    // En la de prueba sí: es la de la corrida local.
    expect(leerConfigLlave(prueba({ LLAVE: "1", LLAVE_PRUEBA: "1" })).googleClientId).toBe("prueba.tinkazo.invalid");
  });

  it("con todo bien, falta está vacía; el correo de aviso no hace falta para prenderla", () => {
    const cfg = leerConfigLlave(prueba({ LLAVE: "1", LLAVE_PRUEBA: "1" }));
    expect(cfg).toMatchObject({ activa: true, falta: [], avisoCorreo: false });
    expect(leerConfigLlave(prueba({ LLAVE: "1", LLAVE_PRUEBA: "1", LLAVE_AVISO_CORREO: "si" })).avisoCorreo).toBe(false);
  });

  it("con el aviso por correo prendido, pide el enlace de envío y el remitente, como lo demás", () => {
    const enlace = { send: async () => undefined };
    expect(leerConfigLlave(prueba({ LLAVE: "1", LLAVE_PRUEBA: "1", LLAVE_AVISO_CORREO: "1", CORREO: enlace, CORREO_DE: "hola@tinkazo.app" }))).toMatchObject({ activa: true, avisoCorreo: true, falta: [] });
    const sinNada = leerConfigLlave(prueba({ LLAVE: "1", LLAVE_PRUEBA: "1", LLAVE_AVISO_CORREO: "1" }));
    expect(sinNada).toMatchObject({ activa: false, avisoCorreo: true });
    expect(sinNada.falta).toEqual(["correo", "correo-de"]);
    expect(leerConfigLlave(prueba({ LLAVE: "1", LLAVE_PRUEBA: "1", LLAVE_AVISO_CORREO: "1", CORREO: enlace, CORREO_DE: "no es un correo" })).falta).toEqual(["correo-de"]);
    expect(leerConfigLlave(prueba({ LLAVE: "1", LLAVE_PRUEBA: "1", LLAVE_AVISO_CORREO: "1", CORREO: {}, CORREO_DE: "hola@tinkazo.app" })).falta).toEqual(["correo"]);
    // Apagado, no pide nada.
    expect(leerConfigLlave(prueba({ LLAVE: "1", LLAVE_PRUEBA: "1", LLAVE_AVISO_CORREO: "0" })).falta).toEqual([]);
  });
});

describe("las claves cargadas", () => {
  const prendida = (extra: Partial<EnvLlave>) => {
    conDesplegadorPrincipal();
    return leerConfigLlave(principal({ LLAVE: "1", LLAVE_MAINNET: "1", ...extra }));
  };

  it("cada una que falta o es corta apaga la llave y se nombra, sin su valor", () => {
    const casos: Array<[keyof EnvLlave, string]> = [
      ["SESION_SECRETO", "sesion-secreto"],
      ["PERSONA_SECRETO_V1", "persona-secreto"],
      ["CORREO_SECRETO_V1", "correo-secreto"],
      ["CLAVE_DESPLEGADOR", "clave-desplegador"],
      ["CLAVE_SELLADORAS", "clave-selladoras"],
    ];
    for (const [variable, nombre] of casos) {
      for (const valor of [undefined, "", "x".repeat(31)]) {
        const cfg = prendida({ [variable]: valor });
        expect(cfg.activa, `${variable} ${String(valor)}`).toBe(false);
        expect(cfg.falta, `${variable} ${String(valor)}`).toContain(nombre);
      }
    }
    // Las de cuentas tienen que ser semillas de Stellar: 56 letras que no lo son no alcanzan.
    expect(prendida({ CLAVE_DESPLEGADOR: "S".repeat(56) }).falta).toContain("clave-desplegador");
    expect(prendida({ CLAVE_SELLADORAS: Keypair.random().publicKey() }).falta).toContain("clave-selladoras");
  });

  it("dos claves iguales, o una igual a un secreto de hoy, apagan la llave", () => {
    conDesplegadorPrincipal();
    const k = claves();
    for (const extra of [
      { CORREO_SECRETO_V1: k.PERSONA_SECRETO_V1 },
      { SESION_SECRETO: k.ADMIN_TOKEN },
      { PERSONA_SECRETO_V1: k.CUPON_SECRETO },
      { CLAVE_SELLADORAS: k.CLAVE_DESPLEGADOR },
    ]) {
      const cfg = leerConfigLlave({ ...principal({ LLAVE: "1", LLAVE_MAINNET: "1" }), ...k, ...extra });
      expect(cfg.activa, JSON.stringify(Object.keys(extra))).toBe(false);
      expect(cfg.falta).toContain("claves-iguales");
    }
  });

  it("cfg.llave no guarda ninguna clave", () => {
    conDesplegadorPrincipal();
    const env = principal({ LLAVE: "1", LLAVE_MAINNET: "1" });
    const texto = JSON.stringify(leerConfigLlave(env));
    for (const v of [env.SESION_SECRETO, env.PERSONA_SECRETO_V1, env.CORREO_SECRETO_V1, env.CLAVE_DESPLEGADOR, env.CLAVE_SELLADORAS]) expect(texto).not.toContain(v);
  });

  it("el secreto del correo para el relleno de huellas: con la llave apagada, de 32 o más y distinto de los demás", () => {
    const k = claves();
    expect(secretoDeCorreo({ CORREO_SECRETO_V1: k.CORREO_SECRETO_V1 })).toBe(k.CORREO_SECRETO_V1);
    expect(secretoDeCorreo({})).toBeNull();
    expect(secretoDeCorreo({ CORREO_SECRETO_V1: "c".repeat(31) })).toBeNull();
    expect(secretoDeCorreo({ CORREO_SECRETO_V1: k.ADMIN_TOKEN, ADMIN_TOKEN: k.ADMIN_TOKEN })).toBeNull();
    expect(secretoDeCorreo({ CORREO_SECRETO_V1: k.PERSONA_SECRETO_V1, PERSONA_SECRETO_V1: k.PERSONA_SECRETO_V1 })).toBeNull();
  });
});

describe("lo demás de la llave", () => {
  const conLlave = (extra: Partial<EnvLlave>, red: "mainnet" | "testnet" = "mainnet") =>
    red === "mainnet" ? leerConfigLlave(principal({ LLAVE: "1", LLAVE_MAINNET: "1", ...extra })) : leerConfigLlave(prueba({ LLAVE: "1", LLAVE_PRUEBA: "1", ...extra }));

  it("el desplegador de la red principal es el de la fila: una variable distinta no lo cambia, y se anota", () => {
    for (const CUENTA_DESPLEGADOR of [undefined, "", DESPLEGADOR_DE_LA_FILA, ` ${DESPLEGADOR_DE_LA_FILA} `]) {
      const cfg = conLlave({ CUENTA_DESPLEGADOR });
      expect(cfg.desplegador, String(CUENTA_DESPLEGADOR)).toBe(DESPLEGADOR_DE_LA_FILA);
      expect(cfg.falta, String(CUENTA_DESPLEGADOR)).not.toContain("cuenta-desplegador");
    }
    for (const CUENTA_DESPLEGADOR of [DESPLEGADOR, DESPLEGADOR_PRINCIPAL, "G"]) {
      const cfg = conLlave({ CUENTA_DESPLEGADOR });
      expect(cfg.desplegador, CUENTA_DESPLEGADOR).toBeNull();
      expect(cfg.falta, CUENTA_DESPLEGADOR).toContain("cuenta-desplegador");
      expect(cfg.activa, CUENTA_DESPLEGADOR).toBe(false);
    }
    expect(conLlave({ CUENTA_DESPLEGADOR: "G" }, "testnet")).toMatchObject({ desplegador: null, activa: false, falta: expect.arrayContaining(["cuenta-desplegador"]) });
  });

  it("el RP ID: en la red principal nunca localhost", () => {
    expect(conLlave({ LLAVE_RP_ID: "localhost", LLAVE_ORIGENES: "http://localhost:4173" })).toMatchObject({ rpId: null, origenes: [], falta: expect.arrayContaining(["rp-id", "origenes"]) });
    expect(conLlave({ LLAVE_RP_ID: "Tinkazo.app" }).rpId).toBeNull();
    expect(conLlave({ LLAVE_RP_ID: "firma.tinkazo.app", LLAVE_ORIGENES: "https://firma.tinkazo.app" })).toMatchObject({ rpId: "firma.tinkazo.app", origenes: ["https://firma.tinkazo.app"] });
  });

  it("los orígenes: del RP ID, como origen, https en la red principal; uno malo los deja a todos afuera", () => {
    for (const LLAVE_ORIGENES of ["https://tinkazo.app/", "http://tinkazo.app", "https://otro.example", "https://tinkazo.app,https://otro.example", "https://tinkazo.app.otro.example", ""]) {
      expect(conLlave({ LLAVE_ORIGENES }).origenes, LLAVE_ORIGENES).toEqual([]);
    }
    expect(conLlave({ LLAVE_ORIGENES: "https://tinkazo.app, https://www.tinkazo.app" }).origenes).toEqual(["https://tinkazo.app", "https://www.tinkazo.app"]);
    expect(conLlave({}, "testnet").origenes).toEqual(["http://localhost:4173"]);
  });

  it("las selladoras: cuentas G distintas y ninguna igual al desplegador", () => {
    expect(conLlave({ CUENTAS_SELLADORAS: `${SELLADORAS[0]},${SELLADORAS[0]}` }).selladoras).toEqual([]);
    expect(conLlave({ CUENTAS_SELLADORAS: `${SELLADORAS[0]},G` }).selladoras).toEqual([]);
    expect(conLlave({ CUENTAS_SELLADORAS: `${SELLADORAS[0]},${DESPLEGADOR}` }, "testnet").selladoras).toEqual([]);
    expect(conLlave({ CUENTAS_SELLADORAS: "" }).falta).toContain("cuentas-selladoras");
  });

  it("en la red principal ninguna selladora repite la patrocinadora, la del Worker, la sorteadora ni la de cobros", () => {
    conDesplegadorPrincipal();
    expect(conLlave({})).toMatchObject({ activa: true, selladoras: SELLADORAS, falta: [] });
    for (const repetida of [PATROCINADORA, WORKER, SORTEADORA, COBROS]) {
      const cfg = conLlave({ CUENTAS_SELLADORAS: `${SELLADORAS[0]},${repetida}` });
      expect(cfg, repetida).toMatchObject({ activa: false, selladoras: [], falta: ["cuentas-selladoras"] });
    }
    // En la red de prueba no cambia lo que pide la corrida local.
    expect(conLlave({ CUENTA_PATROCINADORA: SELLADORAS[0] }, "testnet")).toMatchObject({ activa: true, selladoras: SELLADORAS });
  });

  it("en la red principal la patrocinadora, la semilla del Worker y la de cobros tienen que estar, cada una con su nombre", () => {
    conDesplegadorPrincipal();
    // Las dos de la patrocinadora, sin derivar una de la otra: el portero paga desde CUENTA_PATROCINADORA y firma con la semilla
    // del Worker, que en la red principal es una firmante de la patrocinadora y no la patrocinadora. Así es como se usa.
    const otra = Keypair.random().publicKey();
    expect(conLlave({ CUENTA_PATROCINADORA: otra })).toMatchObject({ activa: true, falta: [] });
    // Sin cualquiera de las dos, o con una que no se puede leer, falta con su nombre aunque la otra esté.
    const casos: Array<[Partial<EnvLlave>, string[]]> = [
      [{ CUENTA_PATROCINADORA: undefined }, ["cuenta-patrocinadora"]],
      [{ CUENTA_PATROCINADORA: "" }, ["cuenta-patrocinadora"]],
      [{ CUENTA_PATROCINADORA: "GMAL" }, ["cuenta-patrocinadora"]],
      [{ CLAVE_PATROCINADOR: undefined }, ["clave-patrocinador"]],
      [{ CLAVE_PATROCINADOR: "" }, ["clave-patrocinador"]],
      [{ CLAVE_PATROCINADOR: "SMAL" }, ["clave-patrocinador"]],
      // Con un salto de línea o un espacio de más, el portero no la puede leer para firmar (la lee tal cual): tampoco vale.
      [{ CLAVE_PATROCINADOR: `${PAR_WORKER.secret()}\n` }, ["clave-patrocinador"]],
      [{ CLAVE_PATROCINADOR: ` ${PAR_WORKER.secret()}` }, ["clave-patrocinador"]],
      [{ CUENTA_PATROCINADORA: undefined, CLAVE_PATROCINADOR: undefined }, ["cuenta-patrocinadora", "clave-patrocinador"]],
      [{ CUENTA_PATROCINADORA: "GMAL", CLAVE_PATROCINADOR: "SMAL" }, ["cuenta-patrocinadora", "clave-patrocinador"]],
    ];
    casos.forEach(([extra, faltan], i) => expect(conLlave(extra), `caso ${i}`).toMatchObject({ activa: false, falta: faltan }));
    // Ninguna selladora puede ser la patrocinadora ni la cuenta de la semilla del Worker.
    expect(conLlave({ CUENTA_PATROCINADORA: otra, CUENTAS_SELLADORAS: `${SELLADORAS[0]},${WORKER}` }).falta).toEqual(["cuentas-selladoras"]);
    expect(conLlave({ CUENTA_PATROCINADORA: otra, CUENTAS_SELLADORAS: `${SELLADORAS[0]},${otra}` }).falta).toEqual(["cuentas-selladoras"]);
    // La de cobros, válida.
    for (const CUENTA_COBROS of [undefined, "", "GMAL"]) expect(conLlave({ CUENTA_COBROS }), String(CUENTA_COBROS)).toMatchObject({ activa: false, falta: ["cuenta-cobros"] });
    // En la red de prueba, como lo pide la corrida local.
    expect(conLlave({ CUENTA_PATROCINADORA: undefined, CLAVE_PATROCINADOR: undefined, CUENTA_COBROS: undefined }, "testnet")).toMatchObject({ activa: true, falta: [] });
  });

  it("la patrocinadora vale para la llave si y solo si el portero puede pagar con ella tal cual la lee, sin recortar", () => {
    conDesplegadorPrincipal();
    // Lo que hace el portero con ella: el objeto la lee con `cuentaPatrocinadoraDe` y la usa para pagar la comisión.
    const fuente = Keypair.random();
    const interna = new TransactionBuilder(new Account(fuente.publicKey(), "1"), { fee: "100", networkPassphrase: Networks.PUBLIC })
      .addOperation(Operation.bumpSequence({ bumpTo: "2" }))
      .setTimeout(30)
      .build();
    interna.sign(fuente);
    const g = Keypair.random().publicKey();
    for (const [i, CUENTA_PATROCINADORA] of [g, ` ${g}`, `${g} `, `${g}\n`, "", "GMAL", g.toLowerCase(), undefined].entries()) {
      const usada = cuentaPatrocinadoraDe({ CUENTA_PATROCINADORA });
      let paga = false;
      try {
        if (usada !== null) TransactionBuilder.buildFeeBumpTransaction(usada, "200", interna, Networks.PUBLIC);
        paga = usada !== null;
      } catch {
        paga = false;
      }
      const vale = !conLlave({ CUENTA_PATROCINADORA }).falta.includes("cuenta-patrocinadora");
      expect(vale, `candidata ${i}`).toBe(paga);
    }
    // Una con mux (M…) le alcanzaría a la comisión, pero el portero también lee su saldo por la G: la llave pide una G.
    const mux = new MuxedAccount(new Account(g, "0"), "7").accountId();
    expect(conLlave({ CUENTA_PATROCINADORA: mux }).falta).toContain("cuenta-patrocinadora");
  });

  it("en la red principal, la semilla del desplegador es su maestra: su cuenta, leída tal cual, tiene que ser el desplegador", () => {
    conDesplegadorPrincipal();
    expect(conLlave({})).toMatchObject({ activa: true, falta: [] });
    const casos: Array<[string, Partial<EnvLlave>]> = [
      ["otra semilla", { CLAVE_DESPLEGADOR: Keypair.random().secret() }],
      ["con un espacio", { CLAVE_DESPLEGADOR: ` ${PAR_DESPLEGADOR_PRINCIPAL.secret()}` }],
      ["con un salto de línea", { CLAVE_DESPLEGADOR: `${PAR_DESPLEGADOR_PRINCIPAL.secret()}
` }],
      ["mal escrita", { CLAVE_DESPLEGADOR: "SMAL" }],
    ];
    // Una sola vez el nombre, aunque además no tenga forma de semilla.
    for (const [caso, extra] of casos) expect(conLlave(extra), caso).toMatchObject({ activa: false, falta: ["clave-desplegador"] });
    // En la red de prueba, como lo pide la corrida local: el desplegador y su semilla no se comparan.
    expect(conLlave({ CLAVE_DESPLEGADOR: Keypair.random().secret() }, "testnet")).toMatchObject({ activa: true, falta: [] });
  });

  it("el desplegador entra en las cuentas del portero: con ninguna de las otras puede repetirse", () => {
    conDesplegadorPrincipal();
    const pares: Array<[string, Partial<EnvLlave>]> = [
      ["desplegador y patrocinadora", { CUENTA_PATROCINADORA: DESPLEGADOR_PRINCIPAL }],
      ["desplegador y cobros", { CUENTA_COBROS: DESPLEGADOR_PRINCIPAL }],
      ["desplegador y sorteadora", { CUENTA_SORTEADORA: DESPLEGADOR_PRINCIPAL, CLAVE_SORTEADORA: PAR_DESPLEGADOR_PRINCIPAL.secret() }],
      ["desplegador y Worker", { CLAVE_PATROCINADOR: PAR_DESPLEGADOR_PRINCIPAL.secret() }],
    ];
    for (const [par, extra] of pares) expect(conLlave(extra), par).toMatchObject({ activa: false, falta: ["cuentas-repetidas"] });
  });

  it("las cuatro cuentas del portero son todas distintas: con la llave no se permite ningún par", () => {
    conDesplegadorPrincipal();
    // Hoy, sin la llave, el portero (`config.ts`) solo pide que la de cobros sea distinta de la patrocinadora y de la
    // sorteadora (`cuenta-cobros-repetida`): la patrocinadora igual a la sorteadora, y la cuenta de la semilla del Worker igual
    // a cualquiera de las otras, pasan. Con la llave no pasa ninguno de los seis pares.
    const pares: Array<[string, Partial<EnvLlave>]> = [
      ["patrocinadora y sorteadora", { CUENTA_PATROCINADORA: SORTEADORA }],
      ["patrocinadora y Worker", { CUENTA_PATROCINADORA: WORKER }],
      ["patrocinadora y cobros", { CUENTA_COBROS: PATROCINADORA }],
      ["sorteadora y Worker", { CLAVE_PATROCINADOR: PAR_SORTEADORA.secret() }],
      ["sorteadora y cobros", { CUENTA_COBROS: SORTEADORA }],
      ["cobros y Worker", { CUENTA_COBROS: WORKER }],
    ];
    for (const [par, extra] of pares) expect(conLlave(extra), par).toMatchObject({ activa: false, falta: ["cuentas-repetidas"] });
    // Lo que permite hoy el portero sin la llave: solo los dos pares con la de cobros quedan afuera.
    const sinLlave = (extra: Partial<EnvLlave>) => leerConfig({ ...principal(), ...extra } as never).faltaAltas.includes("cuenta-cobros-repetida");
    expect(pares.map(([par, extra]) => [par, sinLlave(extra)])).toEqual([
      ["patrocinadora y sorteadora", false],
      ["patrocinadora y Worker", false],
      ["patrocinadora y cobros", true],
      ["sorteadora y Worker", false],
      ["sorteadora y cobros", true],
      ["cobros y Worker", false],
    ]);
    // En la red de prueba, como lo pide la corrida local.
    expect(conLlave({ CUENTA_PATROCINADORA: SORTEADORA }, "testnet")).toMatchObject({ activa: true, falta: [] });
  });

  it("en las dos redes, la sorteadora tiene que poder firmar: su semilla es la de CUENTA_SORTEADORA", () => {
    conDesplegadorPrincipal();
    for (const CLAVE_SORTEADORA of [undefined, "", "S".repeat(56), Keypair.random().secret(), ` ${Keypair.random().secret()}`]) {
      expect(conLlave({ CLAVE_SORTEADORA }), String(CLAVE_SORTEADORA).slice(0, 4)).toMatchObject({ activa: false, falta: ["clave-sorteadora"] });
    }
    // La semilla se lee tal cual, como la lee el portero para firmar (`firmanteDe`): con un espacio o un salto de línea de más
    // el portero no puede firmar con ella, así que la llave tampoco prende.
    for (const CLAVE_SORTEADORA of [` ${PAR_SORTEADORA.secret()} `, `${PAR_SORTEADORA.secret()}\n`, `\t${PAR_SORTEADORA.secret()}`]) {
      expect(conLlave({ CLAVE_SORTEADORA }), JSON.stringify(CLAVE_SORTEADORA.replace(PAR_SORTEADORA.secret(), "S"))).toMatchObject({ activa: false, falta: ["clave-sorteadora"] });
    }
    expect(conLlave({ CLAVE_SORTEADORA: PAR_SORTEADORA.secret() })).toMatchObject({ activa: true, falta: [] });
    // Sin la cuenta, las dos faltan.
    expect(conLlave({ CUENTA_SORTEADORA: "" }).falta).toEqual(["cuenta-sorteadora", "clave-sorteadora"]);
    // En la red de prueba también: sin una sorteadora que firme, lo sellado con la llave no se podría sortear.
    expect(conLlave({ CLAVE_SORTEADORA: undefined, CUENTA_SORTEADORA: undefined }, "testnet")).toMatchObject({ activa: false, falta: ["cuenta-sorteadora", "clave-sorteadora"] });
    expect(conLlave({ CLAVE_SORTEADORA: undefined }, "testnet")).toMatchObject({ activa: false, falta: ["clave-sorteadora"] });
    expect(conLlave({ CLAVE_SORTEADORA: Keypair.random().secret() }, "testnet")).toMatchObject({ activa: false, falta: ["clave-sorteadora"] });
    expect(conLlave({ CLAVE_SORTEADORA: `${PAR_SORTEADORA.secret()}
` }, "testnet")).toMatchObject({ activa: false, falta: ["clave-sorteadora"] });
    expect(conLlave({}, "testnet")).toMatchObject({ activa: true, falta: [] });
  });

  it("en la red de prueba, la sorteadora y el desplegador son cuentas distintas (cuentas-repetidas), y ninguna selladora repite una", () => {
    const k = Keypair.random();
    expect(conLlave({ CUENTA_DESPLEGADOR: k.publicKey(), CUENTA_SORTEADORA: k.publicKey(), CLAVE_SORTEADORA: k.secret() }, "testnet")).toMatchObject({ activa: false, falta: ["cuentas-repetidas"] });
    expect(conLlave({ CUENTAS_SELLADORAS: `${SELLADORAS[0]},${DESPLEGADOR}` }, "testnet")).toMatchObject({ activa: false, falta: ["cuentas-selladoras"] });
    expect(conLlave({ CUENTAS_SELLADORAS: `${SELLADORAS[0]},${SORTEADORA}` }, "testnet")).toMatchObject({ activa: false, falta: ["cuentas-selladoras"] });
    expect(conLlave({}, "testnet")).toMatchObject({ activa: true, falta: [] });
  });

  it("la llave acepta una semilla solo si el portero puede firmar con ella (firmanteDe), y por la misma cuenta", async () => {
    conDesplegadorPrincipal();
    const s = PAR_SORTEADORA.secret();
    const candidatas = [s, ` ${s}`, `${s} `, `${s}\n`, `\t${s}`, "SMAL", "", Keypair.random().secret(), PAR_WORKER.secret()];
    for (const [i, semilla] of candidatas.entries()) {
      let cuenta: string | null = null;
      try {
        cuenta = (await firmanteDe(semilla)).clavePublica;
      } catch {
        cuenta = null;
      }
      const prende = !conLlave({ CLAVE_SORTEADORA: semilla }).falta.includes("clave-sorteadora");
      expect(prende, `candidata ${i}`).toBe(cuenta === SORTEADORA);
      // Y la del Worker: se puede leer para la llave si y solo si el portero la puede leer para firmar.
      const leida = !conLlave({ CLAVE_PATROCINADOR: semilla }).falta.includes("clave-patrocinador");
      expect(leida, `candidata ${i}, la del Worker`).toBe(cuenta !== null);
    }
  });

  it("de las semillas solo se deriva la cuenta: cfg.llave no las guarda", () => {
    conDesplegadorPrincipal();
    const texto = JSON.stringify(conLlave({}));
    for (const s of [PAR_SORTEADORA.secret(), PAR_WORKER.secret()]) expect(texto).not.toContain(s);
  });

  it("en la red principal, el sorteo por el servicio prendido de verdad: lo mismo que cfg.sorteoServidor, cada parte con su nombre", () => {
    conDesplegadorPrincipal();
    const casos: Array<[Partial<EnvLlave>, string[]]> = [
      [{}, []],
      [{ ALTAS: "0" }, ["altas"]],
      [{ ALTAS: undefined }, ["altas"]],
      [{ CUENTA_SORTEADORA: "" }, ["cuenta-sorteadora", "clave-sorteadora"]],
      [{ CUENTA_SORTEADORA: "GNOESUNACUENTA" }, ["cuenta-sorteadora", "clave-sorteadora"]],
      [{ SORTEO_SERVIDOR: "0" }, ["sorteo-servidor"]],
      [{ ALTAS: "0", CUENTA_SORTEADORA: "", SORTEO_SERVIDOR: "" }, ["sorteo-servidor", "altas", "cuenta-sorteadora", "clave-sorteadora"]],
    ];
    for (const [extra, faltan] of casos) {
      const env = { ...principal({ LLAVE: "1", LLAVE_MAINNET: "1" }), ...extra };
      const cfg = leerConfig(env as never);
      expect(cfg.llave.falta, JSON.stringify(extra)).toEqual(faltan);
      expect(cfg.llave.activa, JSON.stringify(extra)).toBe(cfg.sorteoServidor);
    }
    // En la red de prueba, sin las altas (solo las pide la principal) pero con la sorteadora y su semilla: la llave prendida es el
    // sorteo por el servicio prendido, y sin la sorteadora no queda ninguno de los dos.
    const enPrueba: Array<[Partial<EnvLlave>, string[]]> = [
      [{ ALTAS: undefined }, []],
      [{ CUENTA_SORTEADORA: undefined }, ["cuenta-sorteadora", "clave-sorteadora"]],
      [{ CLAVE_SORTEADORA: undefined }, ["clave-sorteadora"]],
      [{ SORTEO_SERVIDOR: "0" }, ["sorteo-servidor"]],
    ];
    for (const [extra, faltan] of enPrueba) {
      const cfg = leerConfig({ ...prueba({ LLAVE: "1", LLAVE_PRUEBA: "1" }), ...extra } as never);
      expect(cfg.llave.falta, `prueba ${JSON.stringify(extra)}`).toEqual(faltan);
      expect(cfg.llave.activa, `prueba ${JSON.stringify(extra)}`).toBe(cfg.sorteoServidor);
    }
  });
});

describe("la cuenta de la renta", () => {
  const PAR_RENTA = Keypair.random();
  const conRenta = (extra: Partial<EnvLlave> = {}, red: "testnet" | "mainnet" = "testnet") =>
    leerConfigLlave({ LLAVE: "1", ...(red === "mainnet" ? { LLAVE_MAINNET: "1", ...principal() } : { LLAVE_PRUEBA: "1", ...prueba() }), CUENTA_RENTA: PAR_RENTA.publicKey(), CLAVE_RENTA: PAR_RENTA.secret(), ...extra });

  it("con su cuenta y su semilla, la renta tiene cuenta propia; no es parte de lo que prende la llave", () => {
    expect(conRenta()).toMatchObject({ activa: true, falta: [], renta: PAR_RENTA.publicKey(), faltaRenta: [] });
    conDesplegadorPrincipal();
    expect(conRenta({}, "mainnet")).toMatchObject({ activa: true, renta: PAR_RENTA.publicKey(), faltaRenta: [] });
    // Sin ella, la llave sigue prendida y la renta queda sin cuenta, con su motivo.
    expect(conRenta({ CUENTA_RENTA: undefined, CLAVE_RENTA: undefined })).toMatchObject({ activa: true, falta: [], renta: null, faltaRenta: ["cuenta-renta"] });
  });

  it("la semilla tiene que ser la de la cuenta, leída tal cual", () => {
    for (const clave of [Keypair.random().secret(), `${PAR_RENTA.secret()} `, "", "SMAL"]) expect(conRenta({ CLAVE_RENTA: clave })).toMatchObject({ renta: null, faltaRenta: ["clave-renta"] });
    expect(conRenta({ CUENTA_RENTA: "GNOESUNACUENTA" })).toMatchObject({ renta: null, faltaRenta: ["cuenta-renta"] });
  });

  it("nunca es el desplegador ni otra cuenta del portero: compartir una cuenta chocaría secuencias", () => {
    const repetida = (cuenta: string, clave: string, extra: Partial<EnvLlave> = {}) => conRenta({ CUENTA_RENTA: cuenta, CLAVE_RENTA: clave, ...extra });
    const desplegador = Keypair.random();
    expect(repetida(desplegador.publicKey(), desplegador.secret(), { CUENTA_DESPLEGADOR: desplegador.publicKey() })).toMatchObject({ renta: null, faltaRenta: ["renta-repetida"] });
    expect(repetida(SORTEADORA, PAR_SORTEADORA.secret())).toMatchObject({ renta: null, faltaRenta: ["renta-repetida"] });
    const selladora = Keypair.random();
    expect(repetida(selladora.publicKey(), selladora.secret(), { CUENTAS_SELLADORAS: `${SELLADORAS[0]},${selladora.publicKey()}` })).toMatchObject({ renta: null, faltaRenta: ["renta-repetida"] });
    expect(repetida(WORKER, PAR_WORKER.secret(), { CLAVE_PATROCINADOR: PAR_WORKER.secret() })).toMatchObject({ renta: null, faltaRenta: ["renta-repetida"] });
    const patrocinadora = Keypair.random();
    expect(repetida(patrocinadora.publicKey(), patrocinadora.secret(), { CUENTA_PATROCINADORA: patrocinadora.publicKey() })).toMatchObject({ renta: null, faltaRenta: ["renta-repetida"] });
    conDesplegadorPrincipal();
    expect(conRenta({ CUENTA_RENTA: DESPLEGADOR_PRINCIPAL, CLAVE_RENTA: PAR_DESPLEGADOR_PRINCIPAL.secret() }, "mainnet")).toMatchObject({ renta: null, faltaRenta: ["renta-repetida"] });
  });

  it("de su semilla solo se deriva la cuenta: cfg.llave no la guarda", () => {
    expect(JSON.stringify(conRenta())).not.toContain(PAR_RENTA.secret());
  });
});

describe("el enganche en leerConfig", () => {
  it("leerConfig trae la llave, apagada sin LLAVE y prendida igual que leerConfigLlave", () => {
    conDesplegadorPrincipal();
    expect(leerConfig({}).llave.activa).toBe(false);
    expect(leerConfig({ RED: "mainnet" }).llave.activa).toBe(false);
    const env = principal({ LLAVE: "1", LLAVE_MAINNET: "1" });
    expect(leerConfig(env as never).llave).toEqual(leerConfigLlave(env));
    expect(leerConfig(env as never).llave.activa).toBe(true);
  });

  it("la llave no depende del proveedor; de ALTAS, solo en la red principal y por el sorteo por el servicio", () => {
    conDesplegadorPrincipal();
    const env = principal({ LLAVE: "1", LLAVE_MAINNET: "1" });
    expect(leerConfig({ ...env, POLLAR_APP_ID: "" } as never).llave.activa).toBe(true);
    expect(leerConfig({ ...env, ALTAS: "0" } as never).llave).toMatchObject({ activa: false, falta: ["altas"] });
  });
});

describe("LLAVE_PRUEBA no está en ningún wrangler.toml", () => {
  const raiz = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "..");
  const tomls = (dir: string, profundidad = 0): string[] =>
    readdirSync(dir).flatMap((n) => {
      if (n === "node_modules" || n.startsWith(".")) return [];
      const ruta = join(dir, n);
      if (statSync(ruta).isDirectory()) return profundidad < 3 ? tomls(ruta, profundidad + 1) : [];
      return /^wrangler.*\.toml$/.test(n) ? [ruta] : [];
    });

  it("ni en el del portero ni en el de ningún otro servicio: la pone solo el corredor local", () => {
    const encontrados = tomls(raiz);
    expect(encontrados.map((f) => relative(raiz, f).split(sep).join("/"))).toContain("workers/patrocinio/wrangler.toml");
    for (const f of encontrados) expect(readFileSync(f, "utf8"), relative(raiz, f)).not.toMatch(/LLAVE_PRUEBA/);
  });
});
