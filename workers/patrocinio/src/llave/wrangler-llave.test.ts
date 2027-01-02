import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { leerConfigLlave } from "./config-llave";
import { REDES_DE_LLAVE } from "./redes";

/**
 * Las variables de la llave del portero de la red principal, en `wrangler.toml`: las diez, en su orden, con la llave apagada en
 * el archivo (se prende solo en el Worker al desplegar), el desplegador escrito en el código y el cliente de Google del sitio.
 */

/** El desplegador de la red principal, escrito a mano: si el archivo o la fila cambian, estas pruebas fallan. */
const DESPLEGADOR_PRINCIPAL = "GAQYOFGLTRFHXKQ3RNJMC64XFULFB4ZYD2C3LBF7WZCG4FWKMSK5XQ66";
const CLIENTE_DE_GOOGLE = "598437741222-uo9cl251jvqs9s18iblafpr76luopkm8.apps.googleusercontent.com";

const LAS_DIEZ: ReadonlyArray<readonly [string, string]> = [
  ["LLAVE", "0"],
  ["LLAVE_MAINNET", "0"],
  ["GOOGLE_CLIENT_ID", CLIENTE_DE_GOOGLE],
  ["LLAVE_RP_ID", "tinkazo.app"],
  ["LLAVE_ORIGENES", "https://tinkazo.app"],
  ["CUENTA_DESPLEGADOR", DESPLEGADOR_PRINCIPAL],
  ["CUENTAS_SELLADORAS", ""],
  ["CUENTA_RENTA", ""],
  ["LLAVE_AVISO_CORREO", "0"],
  // Se prende con un commit que cambia solo el archivo (docs/operacion.md, el permiso por horas): acá vale lo que diga, "0" o "1".
  ["LLAVE_PERMISO", expect.stringMatching(/^[01]$/u)],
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

  it.each([
    ["como está el archivo", portero],
    ["con el permiso por horas prendido", portero.replace(/^LLAVE_PERMISO = "[01]"/mu, 'LLAVE_PERMISO = "1"')],
  ])("las diez variables, exactas, juntas y en su orden (%s)", (_cual, texto) => {
    const suyas = variablesDe(texto, "env.mainnet.vars");
    const desde = suyas.findIndex(([n]) => n === "LLAVE");
    expect(desde).toBeGreaterThanOrEqual(0);
    expect(suyas.slice(desde, desde + LAS_DIEZ.length)).toEqual(LAS_DIEZ);
    // Cada una una sola vez: una repetida pisaría a la de arriba.
    for (const [n] of LAS_DIEZ) expect(suyas.filter(([x]) => x === n), n).toHaveLength(1);
  });

  it("entrar con la huella nace apagado, escrito una sola vez", () => {
    expect(deMainnet.filter(([n]) => n === "HUELLA_ENTRA")).toEqual([["HUELLA_ENTRA", "0"]]);
  });

  it("con un comentario encima que dice que nace apagada y se prende solo en el Worker al desplegar", () => {
    const lineas = portero.split(/\r?\n/);
    const i = lineas.findIndex((l) => l.trim() === 'LLAVE = "0"');
    const comentario: string[] = [];
    for (let j = i - 1; j >= 0 && (lineas[j] ?? "").trim().startsWith("#"); j--) comentario.unshift(lineas[j] ?? "");
    const texto = comentario.join(" ");
    expect(texto).toMatch(/nace apagada/);
    expect(texto).toMatch(/al desplegar/);
    // Y avisa que un despliegue con wrangler directo la apagaría: el portero de la red principal se despliega solo con su herramienta.
    const llano = comentario.map((l) => l.replace(/^\s*#\s?/, "").trim()).join(" ");
    expect(llano).toMatch(/un despliegue con wrangler directo la apagaría/);
    expect(llano).toMatch(/se despliega solo con su herramienta/);
  });

  it("lo que sigue en la entrada nace apagado, una sola vez y solo en la red principal", () => {
    const vars = Object.fromEntries(deMainnet);
    for (const [n, v] of [["SELLA_TINKAZO", "0"], ["CUENTA_ORGANIZA", ""], ["UNA_CUENTA", "0"], ["PUERTAS", "0"], ["CORREO_PROPIO", "0"]] as const) {
      expect(vars[n], n).toBe(v);
      expect(nombres.filter((x) => x === n), n).toHaveLength(1);
      expect(variablesDe(portero, "vars").map(([x]) => x), n).not.toContain(n);
    }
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
    for (const [n] of LAS_DIEZ) expect(deArriba, n).not.toContain(n);
  });

  it("con el archivo tal cual, la llave queda apagada y no se lee nada", () => {
    const vars = Object.fromEntries(deMainnet);
    expect(leerConfigLlave(vars)).toMatchObject({ activa: false, desplegador: null, falta: [] });
  });

  it("con los dos interruptores prendidos, el desplegador sale de la fila y no falta como cuenta", () => {
    const cfg = leerConfigLlave({ ...Object.fromEntries(deMainnet), LLAVE: "1", LLAVE_MAINNET: "1" });
    expect(cfg.desplegador).toBe(DESPLEGADOR_PRINCIPAL);
    expect(cfg.falta).not.toContain("cuenta-desplegador");
    // Sin las claves ni las selladoras, que se cargan en el Worker al desplegar, sigue apagada.
    expect(cfg.activa).toBe(false);
    expect(cfg.falta).toEqual(expect.arrayContaining(["cuentas-selladoras", "clave-desplegador"]));
    expect(cfg.googleClientId).toBe(CLIENTE_DE_GOOGLE);
    expect(cfg.rpId).toBe("tinkazo.app");
    expect(cfg.origenes).toEqual(["https://tinkazo.app"]);
  });
});
