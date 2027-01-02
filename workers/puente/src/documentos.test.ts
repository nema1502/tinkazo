// Que lo que se despliega diga lo mismo que el código: las dos redes, los topes, los secretos afuera y la de prueba apagada.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { type EntornoDelPuente, leerPuente } from "./config";
import { entornoDePrueba } from "./mundo-falso";
import { LLEGADAS } from "./redes";

const leer = (ruta: string) => readFileSync(new URL(`../../../${ruta}`, import.meta.url), "utf8").replace(/\r\n/g, "\n");
const toml = leer("workers/puente/wrangler.toml");
const config = leer("workers/puente/src/config.ts");

/** Las variables de una sección, hasta la que sigue. */
function variables(seccion: string): Record<string, string> {
  const desde = toml.indexOf(`\n[${seccion}]\n`);
  expect(desde, seccion).toBeGreaterThan(-1);
  const resto = toml.slice(desde + seccion.length + 4);
  const corte = resto.search(/^\[/m);
  return Object.fromEntries([...(corte < 0 ? resto : resto.slice(0, corte)).matchAll(/^([A-Z_]+) = "(.*)"$/gm)].map((m) => [m[1], m[2]]));
}
const SECRETOS = ["PUENTE_LLAVE_ORIGEN", "PUENTE_LLAVE_LLEGADA", "PUENTE_CLAVE_LEER", "PUENTE_CLAVE_OPERAR"];
const campos = [...config.slice(config.indexOf("export interface EntornoDelPuente {"), config.indexOf("\n}")).matchAll(/^ {2}([A-Z_]+)\?:/gm)].map((m) => m[1] as string);

describe("wrangler.toml", () => {
  it.each(["vars", "env.mainnet.vars"])("[%s] trae cada variable que lee el código, menos los secretos, con interruptores que dicen 0 o 1", (seccion) => {
    const v = variables(seccion);
    // Main dice lo que está vivo. Si acá solo valiera apagado, prenderlo no se podría unir y el despliegue que sigue lo apagaría.
    for (const x of [v.PUENTE, v.PUENTE_ENSAYO, v.PUENTE_CORTE]) expect(x).toMatch(/^[01]$/);
    expect([...Object.keys(v), ...SECRETOS].sort()).toEqual([...campos].sort());
  });

  it("la de prueba nace apagada", () => {
    const v = variables("vars");
    expect([v.PUENTE, v.PUENTE_ENSAYO, v.PUENTE_CORTE]).toEqual(["0", "0", "0"]);
  });

  it("la red principal va a la cuenta de cobros del portero, con topes que no pasan de los de la guía", () => {
    const v = variables("env.mainnet.vars");
    expect(v).toMatchObject({ RED: "mainnet", PUENTE_DESTINO: LLEGADAS.mainnet.destinoFijo });
    expect(Number(v.PUENTE_TOPE)).toBeLessThanOrEqual(300);
    expect(Number(v.PUENTE_TOPE_DIA)).toBeLessThanOrEqual(600);
    expect(leer("workers/patrocinio/wrangler.toml")).toContain(`CUENTA_COBROS = "${v.PUENTE_DESTINO}"`);
    // Con esas variables y sin los secretos falta solo eso, y nada está mal escrito.
    const l = leerPuente(v as EntornoDelPuente, "polygon");
    expect({ mal: l.mal, falta: l.falta, puente: l.puente }).toEqual({ mal: [], falta: SECRETOS, puente: null });
    expect(variables("vars").RED).toBe("testnet");
  });

  it("los números de las dos secciones arrancan de verdad", () => {
    for (const s of ["vars", "env.mainnet.vars"]) {
      const { PUENTE_JUNTA, PUENTE_HORAS, PUENTE_MINIMO, PUENTE_TOPE, PUENTE_TOPE_DIA, PUENTE_TOPE_GWEI } = variables(s);
      expect(leerPuente(entornoDePrueba({ PUENTE_JUNTA, PUENTE_HORAS, PUENTE_MINIMO, PUENTE_TOPE, PUENTE_TOPE_DIA, PUENTE_TOPE_GWEI }), "arc-de-prueba").puente, s).not.toBeNull();
    }
  });

  it("cada red con su nombre, su dominio, su objeto y su reloj, y sin la dirección de prueba de Cloudflare", () => {
    expect(toml).toMatch(/^name = "tinkazo-puente"$/m);
    expect(toml).toMatch(/^name = "tinkazo-puente-mainnet"$/m);
    expect(toml).toContain('pattern = "puente.tinkazo.app", custom_domain = true');
    expect(toml.match(/^workers_dev = false$/gm)).toHaveLength(2);
    expect(toml.match(/^new_sqlite_classes = \["Puente"\]$/gm)).toHaveLength(2);
    expect(toml.match(/^crons = \["\*\/10 \* \* \* \*"\]$/gm)).toHaveLength(2);
  });

  it("no lleva ningún secreto", () => {
    const sin = toml.replace(/^#.*$/gm, "");
    for (const s of SECRETOS) expect(sin).not.toContain(s);
    expect(sin).not.toMatch(/\bS[A-Z2-7]{55}\b|\b(?:0x)?[0-9a-f]{64}\b/);
  });
});

describe("la cuenta de cobros con el puente prendido", () => {
  const hoja = leer("docs/operacion.md");
  const parte = (desde: string, hasta: string) => {
    const a = hoja.indexOf(desde);
    expect(a, desde).toBeGreaterThan(-1);
    return hoja.slice(a, hoja.indexOf(hasta, a + desde.length));
  };

  it("cada lugar que compara el saldo suma lo que trajo el puente, y dice dónde se ve", () => {
    for (const p of [parte("\n### Qué mirar cada día\n", "\n### "), parte("\n### Pausar la venta\n", "\n### "), parte("Se da por buena si cada paso dio lo dicho", "\n")]) expect(p).toContain("Conciliar la cuenta de cobros");
    const conciliar = parte("\n### Conciliar la cuenta de cobros\n", "\n### ");
    for (const x of ["/v1/estado | jq .llegaron", "no es motivo para pausar la venta", "scripts/puente.mjs"]) expect(conciliar).toContain(x);
  });
});

it("la guía para cambiar la llave manda pedir pasar: un pago chico solo no llega en el momento", () => {
  const hoja = leer("docs/operacion.md");
  const desde = hoja.indexOf("\n### Cambiar la llave de la cuenta de paso\n");
  const ultimo = hoja.slice(desde, hoja.indexOf("\n### ", desde + 5)).split("\n").find((l) => l.startsWith("7. ")) ?? "";
  for (const x of ["`seguir`", "`PUENTE_MINIMO`", "`pasar`"]) expect(ultimo).toContain(x);
});

describe("la guía para un robo", () => {
  const hoja = leer("docs/operacion.md");
  const robo = hoja.slice(hoja.indexOf("\n### Si salió plata y no fue el puente\n"), hoja.indexOf("\n### Cambiar la llave de la cuenta de paso\n"));

  it("dice cómo prender el puente antes de pedir pasar, con cada variable que lo puede frenar y en qué valor va", () => {
    // Apagado es como nace. Con seguir solo no sale nada, y en un robo eso es lo que se pierde.
    const pasar = robo.indexOf("/v1/operar/pasar\n");
    expect(pasar).toBeGreaterThan(0);
    for (const v of ['PUENTE = "1"', 'PUENTE_ENSAYO = "0"', 'PUENTE_CORTE = "0"', "`seguir` no alcanza"]) {
      expect(robo.indexOf(v), v).toBeGreaterThan(0);
      expect(robo.indexOf(v), v).toBeLessThan(pasar);
    }
    const prendido = leerPuente(entornoDePrueba({ PUENTE: "1", PUENTE_ENSAYO: "0", PUENTE_CORTE: "0" }), "arc-de-prueba");
    expect(prendido).toMatchObject({ prendido: true, ensayo: false, corte: false });
  });
});
