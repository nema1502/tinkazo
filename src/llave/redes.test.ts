import { readFileSync } from "node:fs";
import { StrKey } from "@stellar/stellar-sdk/base";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import deployments from "../stellar/deployments.json";
import { desplegadorDeFila } from "./desplegador";
import { FILA_DE_PRUEBA } from "./fila-de-prueba";
import { FILA_PRINCIPAL } from "./fila-principal";
import { desplegadorDelArmado } from "./red-del-armado";
import { CODIGO_CUENTA, HuecoDeRed, NOMBRES_DE_RED, REDES_DE_LLAVE, desplegadorDe, redDeLlave } from "./redes";

/** Las constantes de la llave por red: que las dos redes no se pisen, y que lo que falta falle cerrado. */

// Lo que pueda traer el .env.local de quien corre las pruebas no cuenta: cada prueba pone lo suyo.
beforeEach(() => {
  vi.stubEnv("VITE_LLAVE", "");
  vi.stubEnv("VITE_LLAVE_DESPLEGADOR", "");
  vi.stubEnv("VITE_LLAVE_RP_ID", "");
});

afterEach(() => vi.unstubAllEnvs());

const G_DE_PRUEBA = StrKey.encodeEd25519PublicKey(new Uint8Array(32).fill(7));
/** El desplegador compartido del kit: su llave es pública y nunca puede ser el nuestro. */
const DESPLEGADOR_DEL_KIT = "GAAH4OT36RRCCAGKARGPN2HLHT2NOBVFHO4GUHA6CF7UKQ4MMV24WQ4N";

describe("una fila por red", () => {
  it("las dos redes difieren en todo lo que es de la red, y comparten solo el código de la cuenta", () => {
    const { testnet, mainnet } = REDES_DE_LLAVE;
    for (const campo of ["passphrase", "rpc", "contrato", "verificador"] as const) expect(testnet[campo], campo).not.toBe(mainnet[campo]);
    expect(testnet.codigoCuenta).toBe(CODIGO_CUENTA);
    expect(mainnet.codigoCuenta).toBe(CODIGO_CUENTA);
    expect(CODIGO_CUENTA).toBe("c514d35ea67eaea9bfc1fb3327854c0c06111bc1ddebd4fe217c504c1004b9e1");
  });

  it("la passphrase, el RPC y el contrato son los de deployments.json, y el contrato es el vigente", () => {
    for (const red of NOMBRES_DE_RED) {
      const d = deployments[red];
      expect(redDeLlave(red)).toMatchObject({ nombre: red, passphrase: d.networkPassphrase, rpc: d.rpcUrl, contrato: d.contractId });
    }
  });

  it("los verificadores son los publicados, con su suma de control", () => {
    expect(REDES_DE_LLAVE.testnet.verificador).toBe("CC7EKIHQP3TN4CARQDND6CEOY2UXLWWC2X5GHTD5NLAT7BG5GPZIOM3F");
    expect(REDES_DE_LLAVE.mainnet.verificador).toBe("CB7HENHJ7NF34I5FFXQK7D5I3WWQRGB5O5XO77D3NXMT7LM7LOKRQ5YR");
    for (const red of NOMBRES_DE_RED) {
      expect(StrKey.isValidContract(REDES_DE_LLAVE[red].verificador), red).toBe(true);
      expect(StrKey.isValidContract(REDES_DE_LLAVE[red].contrato), red).toBe(true);
    }
  });

  it("las filas no se pueden cambiar en caliente", () => {
    expect(Object.isFrozen(REDES_DE_LLAVE)).toBe(true);
    for (const red of NOMBRES_DE_RED) expect(Object.isFrozen(REDES_DE_LLAVE[red]), red).toBe(true);
    expect(() => {
      (REDES_DE_LLAVE.mainnet as { verificador: string }).verificador = "C";
    }).toThrow();
  });
});

describe("el desplegador: un hueco que falla cerrado", () => {
  it("en las dos redes es un hueco: no hay cuenta escrita, ni inventada ni la compartida del kit", () => {
    for (const red of NOMBRES_DE_RED) expect(REDES_DE_LLAVE[red].desplegador, red).toBeNull();
    for (const archivo of ["./redes.ts", "./red-base.ts", "./fila-de-prueba.ts", "./fila-principal.ts", "./desplegador.ts", "./red-del-armado.ts"]) {
      expect(readFileSync(new URL(archivo, import.meta.url), "utf8"), archivo).not.toContain(DESPLEGADOR_DEL_KIT);
    }
  });

  it("en la red principal lanza siempre, venga lo que venga por variable", () => {
    for (const variable of [undefined, null, "", G_DE_PRUEBA, DESPLEGADOR_DEL_KIT]) {
      expect(() => desplegadorDe("mainnet", variable), String(variable)).toThrow(HuecoDeRed);
    }
  });

  it("en la de prueba vale la cuenta de la corrida solo si es una G con su suma de control", () => {
    expect(desplegadorDe("testnet", G_DE_PRUEBA)).toBe(G_DE_PRUEBA);
    expect(desplegadorDe("testnet", `  ${G_DE_PRUEBA} `)).toBe(G_DE_PRUEBA);
    for (const mala of [undefined, null, "", "G", G_DE_PRUEBA.slice(0, -1), REDES_DE_LLAVE.testnet.verificador]) {
      expect(() => desplegadorDe("testnet", mala), String(mala)).toThrow(/hueco-desplegador-testnet/);
    }
  });

  it("con la cuenta escrita en la fila vale esa, y una variable distinta lanza", () => {
    const conCuenta = { ...FILA_DE_PRUEBA, desplegador: G_DE_PRUEBA };
    expect(desplegadorDeFila(conCuenta)).toBe(G_DE_PRUEBA);
    expect(desplegadorDeFila(conCuenta, G_DE_PRUEBA)).toBe(G_DE_PRUEBA);
    expect(() => desplegadorDeFila(conCuenta, StrKey.encodeEd25519PublicKey(new Uint8Array(32).fill(8)))).toThrow(HuecoDeRed);
    expect(desplegadorDeFila({ ...FILA_PRINCIPAL, desplegador: G_DE_PRUEBA })).toBe(G_DE_PRUEBA);
  });
});

describe("cada fila en su archivo, para que un armado lleve solo la suya", () => {
  it("las dos filas son las de la tabla, congeladas", () => {
    expect(REDES_DE_LLAVE.testnet).toBe(FILA_DE_PRUEBA);
    expect(REDES_DE_LLAVE.mainnet).toBe(FILA_PRINCIPAL);
    expect(Object.isFrozen(FILA_DE_PRUEBA)).toBe(true);
    expect(Object.isFrozen(FILA_PRINCIPAL)).toBe(true);
  });

  it("ninguna fila nombra el verificador de la otra red", () => {
    const deLaPrueba = readFileSync(new URL("./fila-de-prueba.ts", import.meta.url), "utf8");
    const principal = readFileSync(new URL("./fila-principal.ts", import.meta.url), "utf8");
    expect(deLaPrueba).not.toContain(FILA_PRINCIPAL.verificador);
    expect(principal).not.toContain(FILA_DE_PRUEBA.verificador);
    // Y lo común (el código, la forma y el hueco) no nombra ninguna.
    const comun = readFileSync(new URL("./red-base.ts", import.meta.url), "utf8");
    for (const v of [FILA_DE_PRUEBA.verificador, FILA_PRINCIPAL.verificador]) expect(comun).not.toContain(v);
  });

  it("el desplegador del armado: en la principal falla cerrado; en la de prueba, la G de la corrida", () => {
    expect(() => desplegadorDelArmado(FILA_PRINCIPAL)).toThrow(HuecoDeRed);
    expect(() => desplegadorDelArmado(FILA_DE_PRUEBA)).toThrow(HuecoDeRed);
    vi.stubEnv("VITE_LLAVE_DESPLEGADOR", G_DE_PRUEBA);
    expect(desplegadorDelArmado(FILA_DE_PRUEBA)).toBe(G_DE_PRUEBA);
    expect(() => desplegadorDelArmado(FILA_PRINCIPAL)).toThrow(HuecoDeRed);
  });
});
