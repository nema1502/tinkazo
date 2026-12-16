import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { leerConfigLlave } from "./config-llave";
import { REDES_DE_LLAVE } from "./redes";

/**
 * Las variables de la llave del portero de la red principal, en `wrangler.toml`: las nueve, en su orden, con la llave prendida en
 * el archivo (así un despliegue desde el repositorio no la apaga), el desplegador escrito en el código y el cliente de Google del
 * sitio. Las selladoras y la cuenta de la renta se completan al desplegar.
 */

/** El desplegador de la red principal, escrito a mano: si el archivo o la fila cambian, estas pruebas fallan. */
const DESPLEGADOR_PRINCIPAL = "GAQYOFGLTRFHXKQ3RNJMC64XFULFB4ZYD2C3LBF7WZCG4FWKMSK5XQ66";
const CLIENTE_DE_GOOGLE = "598437741222-uo9cl251jvqs9s18iblafpr76luopkm8.apps.googleusercontent.com";

const LAS_NUEVE: ReadonlyArray<readonly [string, string]> = [
  ["LLAVE", "1"],
  ["LLAVE_MAINNET", "1"],
  ["GOOGLE_CLIENT_ID", CLIENTE_DE_GOOGLE],
  ["LLAVE_RP_ID", "tinkazo.app"],
  ["LLAVE_ORIGENES", "https://tinkazo.app"],
  ["CUENTA_DESPLEGADOR", DESPLEGADOR_PRINCIPAL],
  ["CUENTAS_SELLADORAS", ""],
  ["CUENTA_RENTA", ""],
  ["LLAVE_AVISO_CORREO", "1"],
];

/** Las variables de una tabla de un TOML, en su orden y sin comentarios. */
function variablesDe(texto: string, tabla: string): Array<[string, string]> {
  const salida: Array<[string, string]> = [];
  let actual = "";
  for (const linea of texto.split(/\r?\n/)) {
    const l = linea.trim();
    if (!l || l.startsWith("#")) continue;
    const t = /^\[\[?([^\]]+)\]\]?$/.exec(l);
    if (t?.[1]) {
      actual = t[1].trim();
      continue;
    }
    if (actual !== tabla) continue;
    const m = /^([A-Z0-9_]+)\s*=\s*"([^"]*)"\s*(?:#.*)?$/.exec(l);
    if (m) salida.push([m[1] as string, m[2] as string]);
  }
  return salida;
}

const portero = readFileSync(new URL("../../wrangler.toml", import.meta.url), "utf8");
const sala = readFileSync(new URL("../../../sala/wrangler.toml", import.meta.url), "utf8");

describe("wrangler.toml: la llave en el portero de la red principal", () => {
  const deMainnet = variablesDe(portero, "env.mainnet.vars");
  const nombres = deMainnet.map(([n]) => n);

  it("las nueve variables, exactas, juntas y en su orden", () => {
    const desde = nombres.indexOf("LLAVE");
    expect(desde).toBeGreaterThanOrEqual(0);
    expect(deMainnet.slice(desde, desde + LAS_NUEVE.length)).toEqual(LAS_NUEVE);
    // Cada una una sola vez: una repetida pisaría a la de arriba.
    for (const [n] of LAS_NUEVE) expect(nombres.filter((x) => x === n), n).toHaveLength(1);
  });

  it("con un comentario encima que dice que está prendida, que el archivo solo no la prende y cómo se apaga", () => {
    const lineas = portero.split(/\r?\n/);
    const i = lineas.findIndex((l) => l.trim() === 'LLAVE = "1"');
    expect(i).toBeGreaterThan(-1);
    const comentario: string[] = [];
    for (let j = i - 1; j >= 0 && (lineas[j] ?? "").trim().startsWith("#"); j--) comentario.unshift(lineas[j] ?? "");
    const texto = comentario.join(" ");
    expect(texto).toMatch(/Está prendida en la red principal/);
    // Un despliegue con el archivo tal cual la deja apagada: el comentario no promete lo contrario y nombra lo que falta.
    expect(texto).not.toMatch(/no la apague/);
    expect(texto).toMatch(/con el archivo tal cual la deja apagada/);
    for (const falta of ["SORTEO_SERVIDOR", "CUENTA_SORTEADORA", "selladoras", "renta"]) expect(texto, falta).toContain(falta);
    expect(texto).toMatch(/primero el sitio/);
    expect(texto).not.toMatch(/nace apagada/);
  });

  it("el desplegador es el escrito en la fila de la red principal", () => {
    expect(REDES_DE_LLAVE.mainnet.desplegador).toBe(DESPLEGADOR_PRINCIPAL);
    expect(Object.fromEntries(deMainnet)["CUENTA_DESPLEGADOR"]).toBe(REDES_DE_LLAVE.mainnet.desplegador);
  });

  it("el cliente de Google es el mismo de la sala", () => {
    expect(variablesDe(sala, "vars").filter(([n]) => n === "GOOGLE_CLIENT_ID")).toEqual([["GOOGLE_CLIENT_ID", CLIENTE_DE_GOOGLE]]);
  });

  it("el portero de la red de prueba no las trae: lo de arriba no cambia", () => {
    const deArriba = variablesDe(portero, "vars").map(([n]) => n);
    for (const [n] of LAS_NUEVE) expect(deArriba, n).not.toContain(n);
  });

  it("con los interruptores apagados a mano, la llave queda apagada y no se lee nada", () => {
    const vars = { ...Object.fromEntries(deMainnet), LLAVE: "0", LLAVE_MAINNET: "0" };
    expect(leerConfigLlave(vars)).toMatchObject({ activa: false, desplegador: null, falta: [] });
  });

  it("con el archivo tal cual, el desplegador sale de la fila y no falta como cuenta", () => {
    const cfg = leerConfigLlave(Object.fromEntries(deMainnet));
    expect(cfg.desplegador).toBe(DESPLEGADOR_PRINCIPAL);
    expect(cfg.falta).not.toContain("cuenta-desplegador");
    // Sin las claves ni las selladoras, que se cargan en el Worker al desplegar, sigue apagada.
    expect(cfg.activa).toBe(false);
    expect(cfg.falta).toEqual(expect.arrayContaining(["cuentas-selladoras", "clave-desplegador"]));
    // Lo que dice el comentario: aunque se escribieran las selladoras, el sorteo del servidor va apagado en el archivo y la apaga igual.
    expect(cfg.falta).toEqual(expect.arrayContaining(["sorteo-servidor", "cuenta-sorteadora"]));
    const conSelladoras = leerConfigLlave({ ...Object.fromEntries(deMainnet), CUENTAS_SELLADORAS: `G${"A".repeat(55)}` });
    expect(conSelladoras.activa).toBe(false);
    expect(conSelladoras.falta).toEqual(expect.arrayContaining(["sorteo-servidor", "cuenta-sorteadora"]));
    expect(cfg.googleClientId).toBe(CLIENTE_DE_GOOGLE);
    expect(cfg.rpId).toBe("tinkazo.app");
    expect(cfg.origenes).toEqual(["https://tinkazo.app"]);
  });
});
