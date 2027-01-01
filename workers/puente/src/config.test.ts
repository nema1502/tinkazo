import { Keypair } from "@stellar/stellar-sdk/base";
import { describe, expect, it } from "vitest";
import { type EntornoDelPuente, leerPuente, origenesDe } from "./config";
import { CUENTA_DE_PASO, LLAVE_DE_PRUEBA, PAGADORA, entornoDePrueba } from "./mundo-falso";
import { LLEGADAS } from "./redes";

const leer = (c: Partial<EntornoDelPuente> = {}, clave = "arc-de-prueba") => leerPuente(entornoDePrueba(c), clave);
const principal = (c: Partial<EntornoDelPuente> = {}) => leer({ RED: "mainnet", PUENTE_DESTINO: LLEGADAS.mainnet.destinoFijo as string, ...c }, "polygon");

describe("la configuración del puente", () => {
  it("nace apagado, y apagado no dice que falte nada", () => {
    for (const p of [undefined, "", "0", " 0 "]) expect(leerPuente({ PUENTE: p }, "polygon")).toEqual({ prendido: false, mal: [] });
  });

  it("con lo mínimo bien escrito se prende con los números de fábrica", () => {
    const l = leer();
    if (!l.prendido) throw new Error(l.mal.join());
    expect(l.puente.reglas).toEqual({ junta: 50_000_000n, minimo: 1_000_000n, tope: 300_000_000n, topeDia: 600_000_000n, horasMs: 86_400_000 });
    expect(l.puente.origen.cuenta).toBe(CUENTA_DE_PASO);
    expect(l.puente.llegada.cuenta).toBe(PAGADORA.publicKey());
  });

  it("los números se pueden cambiar", () => {
    const l = leer({ PUENTE_JUNTA: "20.5", PUENTE_HORAS: "6", PUENTE_MINIMO: "2", PUENTE_TOPE: "100", PUENTE_TOPE_DIA: "100", PUENTE_TOPE_GWEI: "90" });
    if (!l.prendido) throw new Error(l.mal.join());
    expect(l.puente.reglas).toEqual({ junta: 20_500_000n, minimo: 2_000_000n, tope: 100_000_000n, topeDia: 100_000_000n, horasMs: 21_600_000 });
    expect(l.puente.origen.topeDeComision).toBe(90_000_000_000n);
  });

  it.each<[keyof EntornoDelPuente, string[]]>([
    ["PUENTE", ["si", "true", "2"]],
    ["RED", ["", "mainnet", "prueba"]],
    ["PUENTE_JUNTA", ["50,0", "cincuenta", "-1", "0", "0.5", "1e3"]],
    ["PUENTE_HORAS", ["0", "1.5", "un dia", "1000", "-3"]],
    ["PUENTE_MINIMO", ["0", "uno", "0.0000001"]],
    ["PUENTE_TOPE", ["1001", "0.5", "trescientos"]],
    ["PUENTE_TOPE_DIA", ["299", "x"]],
    ["PUENTE_TOPE_GWEI", ["0", "1.5", "5001", "mil"]],
    ["PUENTE_DESTINO", ["", "GABC", LLEGADAS.testnet.reenviador]],
    ["PUENTE_CUENTA", ["", "0x00", `0x${"11".repeat(20)}`]],
    ["PUENTE_PAGADORA", ["", Keypair.fromRawEd25519Seed(new Uint8Array(32).fill(3)).publicKey()]],
    ["PUENTE_LLAVE_ORIGEN", ["", "07", `${LLAVE_DE_PRUEBA}00`, "zz".repeat(32)]],
    ["PUENTE_LLAVE_LLEGADA", ["", "SABC", PAGADORA.publicKey()]],
  ])("%s mal escrita lo deja apagado entero y la nombra", (nombre, valores) => {
    for (const v of valores) expect(leer({ [nombre]: v }), v).toEqual({ prendido: false, mal: [nombre] });
  });

  it("en la red principal solo arranca hacia la cuenta escrita en el código", () => {
    expect(principal().prendido).toBe(true);
    expect(principal({ PUENTE_DESTINO: entornoDePrueba().PUENTE_DESTINO })).toEqual({ prendido: false, mal: ["PUENTE_DESTINO"] });
  });

  it("la etapa y la red de origen tienen que ir juntas", () => {
    expect(leer({}, "polygon")).toEqual({ prendido: false, mal: ["RED"] });
    expect(leer({}, "ethereum")).toEqual({ prendido: false, mal: ["RED"] });
    expect(origenesDe("mainnet")).toEqual(["polygon"]);
    expect(origenesDe("testnet")).toEqual(["arc-de-prueba"]);
  });

  it("la que paga comisiones no puede ser la que recibe", () => {
    expect(leer({ PUENTE_DESTINO: PAGADORA.publicKey() })).toEqual({ prendido: false, mal: ["PUENTE_PAGADORA"] });
  });

  it("lo que está mal se dice sin mostrar ninguna llave", () => {
    const l = leer({ PUENTE_LLAVE_ORIGEN: `${LLAVE_DE_PRUEBA}x`, PUENTE_LLAVE_LLEGADA: `${PAGADORA.secret()}x` });
    expect(JSON.stringify(l)).toBe('{"prendido":false,"mal":["PUENTE_LLAVE_ORIGEN","PUENTE_LLAVE_LLEGADA"]}');
  });
});
