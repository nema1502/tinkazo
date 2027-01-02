import { Keypair } from "@stellar/stellar-sdk/base";
import { describe, expect, it } from "vitest";
import { type EntornoDelPuente, type Lectura, type Puente, leerPuente, origenesDe } from "./config";
import { CUENTA_DE_PASO, LLAVE_DE_PRUEBA, PAGADORA, entornoDePrueba } from "./mundo-falso";
import { LLEGADAS } from "./redes";

const leer = (c: Partial<EntornoDelPuente> = {}, clave = "arc-de-prueba") => leerPuente(entornoDePrueba(c), clave);
const principal = (c: Partial<EntornoDelPuente> = {}) => leer({ RED: "mainnet", PUENTE_DESTINO: LLEGADAS.mainnet.destinoFijo as string, ...c }, "polygon");

/** Lo que sale de una lectura, sin el puente, que lleva las llaves adentro. */
const dice = (l: Lectura) => ({ hay: l.puente !== null, mal: l.mal, falta: l.falta });
const mal = (...nombres: string[]) => ({ hay: false, mal: nombres, falta: [] });
const puenteDe = (l: Lectura): Puente => {
  if (!l.puente) throw new Error(JSON.stringify(dice(l)));
  return l.puente;
};

describe("la configuración del puente", () => {
  it("sin nada escrito está apagado y dice todo lo que falta, sin llamarlo un error", () => {
    const l = leerPuente({}, "polygon");
    expect(l).toMatchObject({ puente: null, prendido: false, ensayo: false, corte: false, mal: [] });
    expect(l.falta).toEqual(["RED", "PUENTE_DESTINO", "PUENTE_CUENTA", "PUENTE_PAGADORA", "PUENTE_LLAVE_ORIGEN", "PUENTE_LLAVE_LLEGADA", "PUENTE_CLAVE_LEER", "PUENTE_CLAVE_OPERAR"]);
  });

  it("apagado se lee todo igual: hay que poder terminar lo que quedó a la mitad, y lo mal escrito se dice", () => {
    for (const p of [undefined, "", "0", " 0 "]) expect(leer({ PUENTE: p })).toMatchObject({ prendido: false, mal: [], falta: [], puente: { clave: "arc-de-prueba" } });
    expect(dice(leer({ PUENTE: "0", PUENTE_HORAS: "nunca" }))).toEqual(mal("PUENTE_HORAS"));
    expect(leer()).toMatchObject({ prendido: true, ensayo: false, corte: false });
    expect(leer({ PUENTE_ENSAYO: "1", PUENTE_CORTE: "1" })).toMatchObject({ prendido: true, ensayo: true, corte: true });
  });

  it("con lo mínimo bien escrito sale con los números de fábrica", () => {
    const p = puenteDe(leer());
    expect(p.reglas).toEqual({ junta: 50_000_000n, minimo: 1_000_000n, tope: 300_000_000n, topeDia: 600_000_000n, horasMs: 86_400_000 });
    expect(p.origen.cuenta).toBe(CUENTA_DE_PASO);
    expect(p.llegada.cuenta).toBe(PAGADORA.publicKey());
  });

  it("los números se pueden cambiar", () => {
    const p = puenteDe(leer({ PUENTE_JUNTA: "20.5", PUENTE_HORAS: "6", PUENTE_MINIMO: "2", PUENTE_TOPE: "100", PUENTE_TOPE_DIA: "100", PUENTE_TOPE_GWEI: "90" }));
    expect(p.reglas).toEqual({ junta: 20_500_000n, minimo: 2_000_000n, tope: 100_000_000n, topeDia: 100_000_000n, horasMs: 21_600_000 });
    expect(p.origen.topeDeComision).toBe(90_000_000_000n);
  });

  it.each<[keyof EntornoDelPuente, string[]]>([
    ["PUENTE", ["si", "true", "2"]],
    ["PUENTE_ENSAYO", ["si", "01"]],
    ["PUENTE_CORTE", ["no"]],
    ["RED", ["mainnet", "prueba"]],
    ["PUENTE_JUNTA", ["50,0", "cincuenta", "-1", "0", "0.5", "1e3"]],
    ["PUENTE_HORAS", ["0", "1.5", "un dia", "1000", "-3"]],
    ["PUENTE_MINIMO", ["0", "uno", "0.0000001"]],
    ["PUENTE_TOPE", ["1001", "0.5", "trescientos"]],
    ["PUENTE_TOPE_DIA", ["299", "x"]],
    ["PUENTE_TOPE_GWEI", ["0", "1.5", "5001", "mil"]],
    ["PUENTE_DESTINO", ["GABC", LLEGADAS.testnet.reenviador]],
    ["PUENTE_CUENTA", ["0x00", `0x${"11".repeat(20)}`]],
    ["PUENTE_PAGADORA", [Keypair.fromRawEd25519Seed(new Uint8Array(32).fill(3)).publicKey()]],
    ["PUENTE_LLAVE_ORIGEN", ["07", `${LLAVE_DE_PRUEBA}00`, "zz".repeat(32)]],
    ["PUENTE_LLAVE_LLEGADA", ["SABC", PAGADORA.publicKey()]],
    ["PUENTE_CLAVE_LEER", ["corta"]],
    ["PUENTE_CLAVE_OPERAR", ["corta", entornoDePrueba().PUENTE_CLAVE_LEER as string]],
  ])("%s mal escrita lo deja apagado entero y la nombra", (nombre, valores) => {
    for (const v of valores) expect(dice(leer({ [nombre]: v })), v).toEqual(mal(nombre));
  });

  it.each(["RED", "PUENTE_DESTINO", "PUENTE_CUENTA", "PUENTE_PAGADORA", "PUENTE_LLAVE_ORIGEN", "PUENTE_LLAVE_LLEGADA", "PUENTE_CLAVE_LEER", "PUENTE_CLAVE_OPERAR"] as const)("%s vacía: apagado entero, y dice que falta", (nombre) => {
    for (const v of [undefined, "", "  "]) expect(dice(leer({ [nombre]: v }))).toEqual({ hay: false, mal: [], falta: [nombre] });
  });

  it("en la red principal solo arranca hacia la cuenta escrita en el código", () => {
    expect(principal().puente).not.toBeNull();
    expect(dice(principal({ PUENTE_DESTINO: entornoDePrueba().PUENTE_DESTINO }))).toEqual(mal("PUENTE_DESTINO"));
  });

  it("la etapa y la red de origen tienen que ir juntas", () => {
    expect(dice(leer({}, "polygon"))).toEqual(mal("RED"));
    expect(dice(leer({}, "ethereum"))).toEqual(mal("RED"));
    expect(dice(leerPuente(entornoDePrueba(), undefined))).toEqual(mal("RED"));
    expect(origenesDe("mainnet")).toEqual(["polygon"]);
    expect(origenesDe("testnet")).toEqual(["arc-de-prueba"]);
  });

  it("la que paga comisiones no puede ser la que recibe", () => {
    expect(dice(leer({ PUENTE_DESTINO: PAGADORA.publicKey() }))).toEqual(mal("PUENTE_PAGADORA"));
  });

  it("lo que está mal se dice sin mostrar ninguna llave", () => {
    const l = leer({ PUENTE_LLAVE_ORIGEN: `${LLAVE_DE_PRUEBA}x`, PUENTE_LLAVE_LLEGADA: `${PAGADORA.secret()}x` });
    expect(JSON.stringify(l)).toBe('{"puente":null,"prendido":true,"ensayo":false,"corte":false,"mal":["PUENTE_LLAVE_ORIGEN","PUENTE_LLAVE_LLEGADA"],"falta":[]}');
  });
});
