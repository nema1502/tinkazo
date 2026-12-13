import { describe, expect, it } from "vitest";
import { T } from "../../../src/i18n";
import { FRASES_DE_OTROS_MODOS, barraDiceElTope, esNotaDelTope, nombresDePrueba, pedidoDeSello, topeDePrueba } from "./tope.mjs";

const sustituir = (texto, valores) => Object.entries(valores).reduce((t, [k, v]) => t.replaceAll(`{${k}}`, String(v)), String(texto));

describe("el tope del orden de turnos en Prueba (issue #95)", () => {
  it("lee el tope del contrato de pruebas en deployments.json: hoy 32", () => {
    expect(topeDePrueba()).toBe(32);
  });

  it("sin maxWinners vale el del protocolo, 300", () => {
    expect(topeDePrueba({ testnet: { contractId: "C" } })).toBe(300);
    expect(topeDePrueba({ testnet: { maxWinners: 5 } })).toBe(5);
  });

  it("los nombres son inventados, distintos y en orden", () => {
    const n = nombresDePrueba(33);
    expect(n).toHaveLength(33);
    expect(new Set(n).size).toBe(33);
    expect(n[0]).toBe("Participante 01");
    expect(n[32]).toBe("Participante 33");
  });

  it("la nota del tope es la de src/i18n.ts, con la cifra de la red, en los dos idiomas", () => {
    expect(esNotaDelTope("El orden llega hasta 32 turnos en este modo. Achicá la lista para poder sellar.", 32)).toBe(true);
    expect(esNotaDelTope("The order goes up to 32 turns in this mode. Shorten the list to seal it.", 32)).toBe(true);
    // La nota de al elegir el modo (turnsCap) no es la del tope pasado, y otra cifra tampoco.
    expect(esNotaDelTope("El orden llega hasta 32 turnos.", 32)).toBe(false);
    expect(esNotaDelTope("El orden llega hasta 300 turnos en este modo.", 32)).toBe(false);
  });

  it("la barra dice el tope y no que se está sellando", () => {
    expect(barraDiceElTope("Paso 2 de 4: no se puede sellar, el orden llega hasta 32 turnos", 32)).toBe(true);
    expect(barraDiceElTope("Step 2 of 4: can't seal, the order goes up to 32 turns", 32)).toBe(true);
    expect(barraDiceElTope("Paso 2 de 4: Sellando la lista", 32)).toBe(false);
    expect(barraDiceElTope("Paso 2 de 4: lista de 33 personas", 32)).toBe(false);
  });

  describe("los textos son los de src/i18n.ts, en los dos idiomas", () => {
    for (const lang of ["es", "en"]) {
      it(`${lang}: la nota del tope (turnsLimit) la acepta la comprobacion, con la cifra de la red y no con otra`, () => {
        const nota = sustituir(T[lang].turnsLimit, { n: 32 });
        expect(nota).not.toContain("{");
        expect(esNotaDelTope(nota, 32)).toBe(true);
        expect(esNotaDelTope(nota, 300)).toBe(false);
        // La nota de al elegir el modo (turnsCap) es otra frase: no es la del tope pasado.
        expect(esNotaDelTope(sustituir(T[lang].turnsCap, { n: 32 }), 32)).toBe(false);
      });

      it(`${lang}: la barra (sigTope) la acepta la comprobacion, y la de sellando no`, () => {
        const barra = `${sustituir(T[lang].sigPaso, { n: 2 })}: ${sustituir(T[lang].sigTope, { tope: 32 })}`;
        expect(barra).not.toContain("{");
        expect(barraDiceElTope(barra, 32)).toBe(true);
        expect(barraDiceElTope(barra, 300)).toBe(false);
        expect(barraDiceElTope(`${sustituir(T[lang].sigPaso, { n: 2 })}: ${T[lang].sigSellando}`, 32)).toBe(false);
      });

      it(`${lang}: el resumen junto al boton con la lista pasada (turnsSellarTope) lleva la nota del tope; sin tope, no`, () => {
        expect(esNotaDelTope(T[lang].turnsSellarTope(33, 33, 32), 32)).toBe(true);
        expect(esNotaDelTope(T[lang].turnsSellarTope(40, 40), 32)).toBe(false);
        // La del resumen de una lista que cabe (turnsSellarResumen) tampoco es la del tope.
        expect(esNotaDelTope(T[lang].turnsSellarResumen(32), 32)).toBe(false);
      });
    }
  });

  it("las frases de otros modos que el auditor deja pasar son exactamente las de src/i18n.ts", () => {
    const deI18n = ["es", "en"].flatMap((lang) => [T[lang].modoSorteo, T[lang].modoSorteoSub, T[lang]["rec.sinTurnos"]]);
    expect([...FRASES_DE_OTROS_MODOS].sort()).toEqual([...deI18n].sort());
  });

  it("solo esas frases pasan: un texto de premio que se cuele no es una de ellas", () => {
    expect(FRASES_DE_OTROS_MODOS).toContain("Sortear premios");
    expect(FRASES_DE_OTROS_MODOS).not.toContain("Premio: un auricular");
    expect(FRASES_DE_OTROS_MODOS).not.toContain("Sortear premios y mas");
  });

  it("un pedido de sello es mandar o simular una transaccion, o un POST a Horizon, y nada de lo que la pagina lee sola", () => {
    const rpc = (metodo, url = "https://soroban-testnet.stellar.org") => ({ url, method: "POST", postData: JSON.stringify({ jsonrpc: "2.0", id: 1, method: metodo }) });
    expect(pedidoDeSello(rpc("sendTransaction"))).toBe("sendTransaction");
    expect(pedidoDeSello(rpc("simulateTransaction", "https://rpc.ankr.com/stellar_testnet_soroban"))).toBe("simulateTransaction");
    expect(pedidoDeSello({ url: "https://horizon-testnet.stellar.org/transactions", method: "POST", postData: "tx=AAAA" })).toMatch(/^POST /);
    expect(pedidoDeSello(rpc("getLatestLedger"))).toBe("");
    expect(pedidoDeSello({ url: "https://horizon-testnet.stellar.org/accounts/G", method: "GET" })).toBe("");
    expect(pedidoDeSello({ url: "https://soroban-testnet.stellar.org", method: "POST", postData: "no es json" })).toBe("");
    expect(pedidoDeSello({ url: "https://tinkazo.vercel.app/api", method: "POST", postData: "{}" })).toBe("");
  });
});
