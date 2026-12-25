import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { LEVELS, RED_PERCENT_OF_TARGET, UMBRALES, validarEstado } from "./umbrales-red.mjs";

// El detector (scripts/vigilar-red.mjs, rama vigilar-red) y la app miran la red con los mismos números:
// los de src/stellar/red-umbrales.json. Esta prueba cuida que ese archivo siga teniendo lo que el
// detector lee, que los números de hoy no cambien sin querer y que el rojo no quede atrás del objetivo de la red.

const archivo = JSON.parse(readFileSync(new URL("../../src/stellar/red-umbrales.json", import.meta.url), "utf8"));
const copia = () => structuredClone(archivo);

describe("los umbrales que comparten la app y el detector", () => {
  it("el detector lee el mismo archivo que la app, sin copias", () => {
    expect(UMBRALES).toEqual(archivo);
  });

  it("los niveles de hoy, en MB", () => {
    expect(LEVELS).toEqual({
      mainnet: [
        { name: "amarillo", mb: 2000 },
        { name: "naranja", mb: 2500 },
        { name: "rojo", mb: 2850 },
      ],
      testnet: [{ name: "rojo", mb: 11050 }],
    });
    expect(RED_PERCENT_OF_TARGET).toBe(95);
  });

  it("lo que lee la app sigue ahí: el tope, el factor y los dos niveles de costo de cada red", () => {
    for (const red of ["testnet", "mainnet"]) {
      const u = archivo[red];
      for (const k of ["topePollarXlm", "factorDelFeeBump", "rojoXlm", "amarilloXlm"]) {
        expect(Number.isFinite(u[k]) && u[k] > 0, `${red}.${k}`).toBe(true);
      }
      expect(u.amarilloXlm).toBeLessThan(u.rojoXlm);
      // El rojo deja la oferta del fee-bump justo debajo del tope del patrocinador.
      expect(u.rojoXlm * u.factorDelFeeBump).toBeLessThan(u.topePollarXlm);
    }
  });

  it("el tope del portero, donde está, queda por debajo del rojo y de lo que el portero paga de verdad", () => {
    // El portero corta cada transacción por encima de TOPE_TX_STROOPS (1 XLM si no se cambia). La app usa su tope con margen
    // para decir el costo alto antes del toque: si el del portero baja, esto frena hasta que el de la app baje también.
    const config = readFileSync(new URL("../../workers/patrocinio/src/config.ts", import.meta.url), "utf8");
    const m = /topeTx:\s*entero\(env\.TOPE_TX_STROOPS,\s*([\d.]+)\s*\*\s*XLM\)/.exec(config);
    expect(m, "el tope por transacción del portero en workers/patrocinio/src/config.ts").not.toBeNull();
    const topeDelPortero = Number(m[1]);
    let alguno = false;
    for (const red of ["testnet", "mainnet"]) {
      const tope = archivo[red].topePorteroXlm;
      if (tope === undefined) continue;
      alguno = true;
      expect(Number.isFinite(tope) && tope > 0, `${red}.topePorteroXlm`).toBe(true);
      expect(tope).toBeLessThan(archivo[red].rojoXlm);
      expect(tope).toBeLessThanOrEqual(0.9 * topeDelPortero);
    }
    expect(alguno).toBe(true);
  });

  it("un evento pagado llega más lejos que el rojo de lo gratis, y nunca al tope de lo que el portero paga por transacción", () => {
    const config = readFileSync(new URL("../../workers/patrocinio/src/config.ts", import.meta.url), "utf8");
    const topeDelPortero = Number(/topeTx:\s*entero\(env\.TOPE_TX_STROOPS,\s*([\d.]+)\s*\*\s*XLM\)/.exec(config)?.[1]);
    const { topeEventoPagadoXlm, rojoXlm } = archivo.mainnet;
    expect(topeEventoPagadoXlm).toBe(0.9);
    expect(topeEventoPagadoXlm).toBeGreaterThan(rojoXlm);
    expect(topeEventoPagadoXlm).toBeLessThanOrEqual(0.9 * topeDelPortero);
    expect(archivo.testnet.topeEventoPagadoXlm).toBeUndefined();
  });

  it("el rojo va en proporción al objetivo de la línea base: si la red lo mueve, los dos se revisan juntos", () => {
    // El 22 de diciembre de 2026 testnet subió su objetivo dos veces. Con el rojo de antes, la vigilancia avisaba en cada corrida.
    const base = JSON.parse(readFileSync(new URL("../vigilar-red.base.json", import.meta.url), "utf8"));
    for (const red of ["testnet", "mainnet"]) {
      const objetivoMb = Number(base.networks[red].params.contract_ledger_cost_v0.soroban_state_target_size_bytes) / 1e6;
      const porciento = (archivo[red].estadoMb.at(-1).mb / objetivoMb) * 100;
      expect(porciento, `${red}: el rojo, en % del objetivo`).toBeGreaterThanOrEqual(80);
      expect(porciento, `${red}: el rojo, en % del objetivo`).toBeLessThanOrEqual(RED_PERCENT_OF_TARGET);
    }
  });

  it("mainnet tiene tres niveles y testnet uno solo, el último siempre rojo", () => {
    expect(archivo.mainnet.estadoMb.map((n) => n.name)).toEqual(["amarillo", "naranja", "rojo"]);
    expect(archivo.testnet.estadoMb.map((n) => n.name)).toEqual(["rojo"]);
  });
});

describe("validarEstado: un archivo roto hace fallar al detector con el motivo, no comparar contra nada", () => {
  it("acepta el de hoy", () => {
    expect(() => validarEstado(copia())).not.toThrow();
  });

  it("sin niveles, desordenados, sin nombre válido o sin rojo al final", () => {
    const sinNiveles = copia();
    delete sinNiveles.mainnet.estadoMb;
    expect(() => validarEstado(sinNiveles)).toThrow(/mainnet\.estadoMb/);

    const vacio = copia();
    vacio.testnet.estadoMb = [];
    expect(() => validarEstado(vacio)).toThrow(/testnet\.estadoMb/);

    const alReves = copia();
    alReves.mainnet.estadoMb.reverse();
    expect(() => validarEstado(alReves)).toThrow(/de menor a mayor/);

    const nombre = copia();
    nombre.mainnet.estadoMb[0].name = "verde";
    expect(() => validarEstado(nombre)).toThrow(/nombre válido/);

    const sinRojo = copia();
    sinRojo.mainnet.estadoMb[2].name = "naranja";
    expect(() => validarEstado(sinRojo)).toThrow(/rojo/);

    const nan = copia();
    nan.testnet.estadoMb[0].mb = "6000";
    expect(() => validarEstado(nan)).toThrow(/menor a mayor/);
  });

  it("el porcentaje del objetivo tiene que estar entre 0 y 100", () => {
    for (const malo of [0, -5, 101, "95", undefined, Number.NaN]) {
      const u = copia();
      u.comun.rojoPorcientoDelObjetivo = malo;
      expect(() => validarEstado(u), String(malo)).toThrow(/rojoPorcientoDelObjetivo/);
    }
    const justo = copia();
    justo.comun.rojoPorcientoDelObjetivo = 100;
    expect(() => validarEstado(justo)).not.toThrow();
  });
});
