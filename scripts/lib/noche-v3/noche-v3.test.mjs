// Lo de la noche en la red de prueba (scripts/noche-v3.mjs) que se puede probar sin la red: que no empiece en otra, que las llaves no
// caigan en un repositorio, que algo que falla pero cambia el evento dé rojo, y que el recibo de una noche de verdad siga dando lo mismo.
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { HUELLA_DEL_V3 } from "../huella-v3.mjs";
import * as S from "./aplicacion.ts";
import { Noche, almacen } from "./noche.mjs";
import { CALLADOS, CAMBIOS, revisar } from "./recibo.mjs";
import { FRASE_DE_PRUEBA, Freno, carpetaAfuera, porQueNo } from "./red.mjs";

const PRINCIPAL = "Public Global Stellar Network ; September 2015";
const { testnet } = JSON.parse(readFileSync("src/stellar/deployments.json", "utf8"));
const deVerdad = JSON.parse(readFileSync("scripts/lib/noche-v3/recibo-de-una-noche.json", "utf8"));

describe("con qué red habla", () => {
  const buena = { red: { red: "testnet", passphrase: FRASE_DE_PRUEBA, contractId: testnet.v3.contractId }, dice: { passphrase: FRASE_DE_PRUEBA, friendbotUrl: "https://example.org/" }, historial: FRASE_DE_PRUEBA, codigo: HUELLA_DEL_V3 };

  it("con la de prueba y el contrato escrito en el repositorio, empieza", () => {
    expect(porQueNo(buena)).toBeNull();
  });

  it.each([
    ["la aplicación da la principal", { red: { ...buena.red, red: "mainnet", passphrase: PRINCIPAL } }],
    ["el RPC contesta que es la principal", { dice: { ...buena.dice, passphrase: PRINCIPAL } }],
    ["el historial es de la principal", { historial: PRINCIPAL }],
    ["el RPC no dice qué red es", { dice: {} }],
    ["la frase es la de prueba y el nombre no", { red: { ...buena.red, red: "mainnet" } }],
  ])("no empieza si %s", (_, cambia) => {
    expect(porQueNo({ ...buena, ...cambia })).toMatch(/no es la red de prueba/);
  });

  it("tampoco sin contrato, con otro código o en una red que no regala cuentas", () => {
    expect(porQueNo({ red: null })).toMatch(/no tiene un contrato v3/);
    expect(porQueNo({ ...buena, codigo: "00".repeat(32) })).toMatch(/otro código/);
    expect(porQueNo({ ...buena, codigo: null })).toMatch(/no está/);
    expect(porQueNo({ ...buena, dice: { passphrase: FRASE_DE_PRUEBA } })).toMatch(/no regala cuentas/);
  });
});

describe("dónde quedan las llaves", () => {
  const base = resolve("/una/carpeta");
  it("nunca adentro de un repositorio, tampoco en una carpeta que todavía no existe", () => {
    expect(() => carpetaAfuera(".")).toThrow(Freno);
    expect(() => carpetaAfuera(join("scripts", "todavia", "no", "existe"))).toThrow(/repositorio/);
    expect(() => carpetaAfuera(join(base, "a", "b"), { hay: (x) => x === join(base, ".git") })).toThrow(/repositorio/);
  });
  it("afuera, sí", () => {
    expect(carpetaAfuera(join(base, "a"), { hay: () => false })).toBe(join(base, "a"));
  });
});

describe("lo que tiene que fallar", () => {
  /** Una noche con una red de mentira. `despues` es lo que guarda la red cuando la llamada ya falló. */
  function conLaRed({ antes, despues }) {
    const cuentas = ["A", "B", "C", "D"].map((id) => ({ id: `G${id.repeat(55)}`, secuencia: 1n }));
    const cadena = { S, guardadoDe: async (_id, _tandas, desde) => (desde === undefined ? antes : despues), secuenciaDe: async () => 7n };
    const nueva = { S, cadena, red: { red: "testnet", contractId: testnet.v3.contractId }, numeros: { anotar() {} }, decir() {} };
    // El número del evento sale de una cuenta que existe.
    cuentas[0].id = "GB6LHH6XV7SHZCLBLTQJB3TQZJWMM2JQGPEL44HEDXGNVYZ5QC5DXXGY";
    const n = new Noche({ ...nueva, cuentas });
    n.espejo.llamar = async (cuenta, _metodo, _args, { falla }) => ({ r: { hash: "aa", bloque: 12, secuencia: cuenta.secuencia }, error: falla });
    return n;
  }
  const entrada = { llave: "k", valor: "v", cambio: 5, viveHasta: 90 };

  it("si nada cambió queda anotado con su error, y la cuenta manda con la secuencia de la red", async () => {
    const n = conLaRed({ antes: [entrada], despues: [{ ...entrada }] });
    await n.rechaza("algo", n.ajena, "seal", {}, "NotOperator");
    expect(n.rechazos).toEqual([{ que: "algo", error: "NotOperator", hash: "aa", bloque: 12 }]);
    expect(n.ajena.secuencia).toBe(7n);
  });

  it.each([
    ["un byte", [{ ...entrada, valor: "w" }]],
    ["solo la vida de una entrada", [{ ...entrada, viveHasta: 91 }]],
    ["una entrada de más", [entrada, { ...entrada, llave: "z" }]],
  ])("si cambió %s, es rojo aunque el error sea el esperado", async (_, despues) => {
    const n = conLaRed({ antes: [entrada], despues });
    await expect(n.rechaza("algo", n.ajena, "seal", {}, "NotOperator")).rejects.toThrow(/el evento cambió/);
    expect(n.rechazos).toEqual([]);
  });

  it("si el evento no está en la red, que falle no dice nada", async () => {
    const n = conLaRed({ antes: [], despues: [] });
    await expect(n.rechaza("algo", n.ajena, "seal", {}, "NotOperator")).rejects.toThrow(/no está en la red/);
  });
});

it("cada escritura del evento se avisa, para que una corrida cortada no pierda el secreto", async () => {
  const dichas = [];
  const guardado = almacen((_, texto) => dichas.push(JSON.parse(texto).revision));
  const e = S.evento.nuevoEvento({ red: "testnet", cuenta: "GB6LHH6XV7SHZCLBLTQJB3TQZJWMM2JQGPEL44HEDXGNVYZ5QC5DXXGY", contrato: testnet.v3.contractId, ahora: 0, programa: S.evento.programaDe(["Taza"], "es") });
  const c = new S.evento.Cuaderno(e, (x) => S.evento.guardarEvento(x, guardado));
  await c.cambiar((x) => S.evento.leerCuadro(x, "Persona 1\nPersona 2").evento);
  await c.cambiar((x) => S.evento.leerCuadro(x, "Persona 1\nPersona 2\nPersona 3").evento);
  expect(dichas).toEqual([1, 2]);
});

describe("el recibo de una noche jugada en la red de prueba el 22 de diciembre de 2026", () => {
  const testigos = {
    oficiales: [{ red: deVerdad.red, contrato: deVerdad.contrato, wasm: deVerdad.wasm, frase: deVerdad.frase }],
    ahora: 1_798_000_000n,
    anunciado: { numero: deVerdad.evento },
    codigo: deVerdad.wasm,
    historial: new Map(Object.entries(deVerdad.historial).map(([hash, t]) => [hash, { ...t, hora: BigInt(t.hora) }])),
  };

  it("es del contrato que la lista da por oficial", () => {
    expect(deVerdad).toMatchObject({ red: "testnet", contrato: testnet.v3.contractId, wasm: testnet.v3.wasmSha256, frase: FRASE_DE_PRUEBA });
    expect(testnet.v3.ensayo).toBeUndefined();
  });

  it("da verde con lo que dijo el historial, prueba su sala, y con una cosa cambiada da rojo por esa cosa", async () => {
    const { bueno, cambiados } = await revisar({ S, enlace: deVerdad.enlace, testigos, cambios: CAMBIOS });
    expect([bueno.color, bueno.problemas, bueno.faltas]).toEqual(["verde", [], []]);
    expect(bueno.evento).toMatchObject({ numero: deVerdad.evento, sala: 100_008n, salaProbada: true });
    expect(bueno.tandas.map((t) => t.premios.map((p) => `${p.etiqueta} ${p.persona}`))).toEqual([["5. Cuaderno Persona 12"], ["2. Mochila Persona 56", "3. Taza Persona 55", "4. Gorra Persona 31"], ["1. Parlante Persona 19"]]);
    expect(cambiados.filter((c) => !c.bien)).toEqual([]);
    expect(cambiados).toHaveLength(Object.keys(CAMBIOS).length);
  });

  it("lo que se calla no se nota sin la red: por eso nunca es verde", async () => {
    const { cambiados } = await revisar({ S, enlace: deVerdad.enlace, testigos, cambios: { "el cierre borrado": CALLADOS["el cierre borrado"] } });
    expect(cambiados).toMatchObject([{ color: "amarillo", problemas: [], bien: false }]);
  });
});
