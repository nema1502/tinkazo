import { randomBytes } from "node:crypto";
import { xdr } from "@stellar/stellar-sdk/base";
import { beforeEach, describe, expect, it } from "vitest";
import { Mundo } from "../../../src/dolares/ayuda-de-pruebas";
import type { Fuentes } from "../../../src/dolares/leer";
import { FILA_DE_PRUEBA } from "../../../src/llave/fila-de-prueba";
import { FILA_PRINCIPAL } from "../../../src/llave/fila-principal";
import { firmanteExterno } from "../../../src/llave/firma";
import { direccionDeLaLlave } from "../../../src/llave/nacimiento";
import { Aparato, fuentesDe, GratisDeMentira, LUGAR, nacer } from "./ayuda-de-pruebas";
import { type Descartada, encontrarCuenta, llavesPosibles } from "./encontrar";
import type { Toque } from "./huella";
import { LUGAR_DE_VERDAD } from "./lugares";

let mundo: Mundo, f: Fuentes, celular: Aparato;
beforeEach(() => {
  mundo = new Mundo(LUGAR.dolares, LUGAR.circle);
  f = fuentesDe(mundo, new GratisDeMentira(mundo));
  celular = new Aparato("celular");
  nacer(mundo, celular, 200_000_000n);
});
const poner = (a: Aparato = celular) => a.firmar(randomBytes(32));
const buscar = (a: Aparato = celular, dada: string | null = null, descartadas: Descartada[] = []) => encontrarCuenta(f, LUGAR, poner(a), dada, descartadas);

describe("los lugares", () => {
  it.each([
    [LUGAR, FILA_DE_PRUEBA],
    [LUGAR_DE_VERDAD, FILA_PRINCIPAL],
  ])("usan el código, el que comprueba la huella y quien crea las cuentas de siempre", (lugar, fila) => {
    expect(lugar.cuenta).toEqual({ codigoCuenta: fila.codigoCuenta, verificador: fila.verificador });
    expect(lugar.dolares.passphrase).toBe(fila.passphrase);
    expect(lugar.dolares.nombre).toBe(fila.nombre);
    if (fila.desplegador) expect(lugar.desplegador).toBe(fila.desplegador);
  });
});

describe("las llaves que salen de una firma", () => {
  it("la buena está siempre entre las dos, con cualquiera de las dos formas de firmar", () => {
    for (let i = 0; i < 40; i++) {
      const a = new Aparato(`aparato-${i}`), llaves = llavesPosibles(a.firmar(randomBytes(32), i % 2 === 1));
      expect(llaves).toHaveLength(2);
      expect(llaves.filter((l) => Buffer.from(l).equals(Buffer.from(a.llave)))).toHaveLength(1);
    }
  });
});

describe("de una huella a la cuenta", () => {
  it("la encuentra sola, con su llave y su regla", async () => {
    expect(await buscar()).toEqual({ estado: "abre", quien: { cuenta: celular.cuenta, llave: celular.llave, credencial: celular.credencial, regla: 0 } });
  });

  it("dormida también, aunque el servidor no muestre lo que duerme", async () => {
    (mundo.cuentas.get(celular.cuenta) as { dormida?: boolean }).dormida = true;
    mundo.servidores = [{ escondeLoDormido: true }, { escondeLoDormido: true }];
    expect(await buscar()).toMatchObject({ estado: "abre", quien: { cuenta: celular.cuenta } });
  });

  it.each([{ caido: true }, { colgado: true }])("con un servidor %o la encuentra con el otro", async (s) => {
    mundo.servidores = [s, {}];
    expect(await buscar()).toMatchObject({ estado: "abre" });
    mundo.servidores = [{}, s];
    expect(await buscar()).toMatchObject({ estado: "abre" });
  });

  it("una huella que no es de ninguna cuenta: se dice solo si los dos lo dicen", async () => {
    const ajena = new Aparato("ajena");
    expect(await buscar(ajena)).toEqual({ estado: "sin-cuenta" });
    mundo.servidores = [{ caido: true }, {}];
    expect(await buscar(ajena)).toEqual({ estado: "no-se-sabe" });
    mundo.servidores = [{ caido: true }, { caido: true }];
    expect(await buscar(ajena)).toEqual({ estado: "no-se-sabe" });
  });

  it("si la cuenta está y nadie contesta sus reglas, sigue con la de nacimiento", async () => {
    const sinReglas = { ...f, fetch: ((u: string, i: RequestInit) => (String(i?.body).includes("simulateTransaction") ? Promise.resolve(new Response("{}", { status: 500 })) : mundo.fetch(u, i))) as typeof fetch };
    expect(await encontrarCuenta(sinReglas, LUGAR, poner())).toEqual({ estado: "abre", quien: { cuenta: celular.cuenta, llave: celular.llave, credencial: celular.credencial, regla: 0 } });
  });

  /** La otra dirección que sale de una firma: la de la llave que no es. */
  const laOtra = (t: Toque): string => {
    const llave = llavesPosibles(t).find((l) => !Buffer.from(l).equals(Buffer.from(celular.llave))) as Uint8Array;
    return direccionDeLaLlave({ desplegador: LUGAR.desplegador, credencial: celular.credencial, llave, passphrase: LUGAR.dolares.passphrase });
  };
  it("si un servidor muestra la dirección que no es, gana la que confirman los dos", async () => {
    for (let i = 0; i < 6; i++) {
      const t = poner(), otra = laOtra(t), firmantes = llavesPosibles(t).map((l) => firmanteExterno(LUGAR.cuenta.verificador, l, celular.credencial));
      mundo.servidores = [{ cuentas: new Map(firmantes.map((x, n) => [otra, { codigo: LUGAR.cuenta.codigoCuenta, reglas: new Map([[n, [x]]]) }])) }, {}];
      const r = await encontrarCuenta(f, LUGAR, t);
      expect(r).toMatchObject({ estado: "abre", quien: { cuenta: celular.cuenta, regla: 0 } });
      expect(r).not.toHaveProperty("solo");
    }
  });

  it("si además esconde la buena, se dice que lo dijo uno solo, y sin la que no sirvió aparece la otra", async () => {
    const t = poner(), otra = laOtra(t), llave = llavesPosibles(t).find((l) => !Buffer.from(l).equals(Buffer.from(celular.llave))) as Uint8Array;
    mundo.servidores = [{ cuentas: new Map([[otra, { codigo: LUGAR.cuenta.codigoCuenta, reglas: new Map([[0, [firmanteExterno(LUGAR.cuenta.verificador, llave, celular.credencial)]]]) }], [celular.cuenta, null]]) }, {}];
    expect(await encontrarCuenta(f, LUGAR, t, null, [{ cuenta: otra, regla: 0 }])).toMatchObject({ estado: "abre", solo: true, quien: { cuenta: celular.cuenta, regla: 0 } });
    expect(await encontrarCuenta(f, LUGAR, t, null, [{ cuenta: celular.cuenta, regla: 0 }])).toMatchObject({ estado: "abre", solo: true, quien: { cuenta: otra } });
    expect((await encontrarCuenta(f, LUGAR, t, null, [{ cuenta: otra, regla: 0 }, { cuenta: celular.cuenta, regla: 0 }])).estado).not.toBe("abre");
  });

  it("si uno dice mal la regla, sin esa aparece la que dice el otro", async () => {
    mundo.servidores = [{ cuentas: new Map([[celular.cuenta, { codigo: LUGAR.cuenta.codigoCuenta, reglas: new Map([[3, [celular.firmante]]]) }]]) }, {}];
    expect(await buscar()).toMatchObject({ estado: "abre", quien: { regla: 3 } });
    expect(await buscar(celular, null, [{ cuenta: celular.cuenta, regla: 3 }])).toMatchObject({ estado: "abre", quien: { regla: 0 } });
    expect(await buscar(celular, null, [3, 0].map((regla) => ({ cuenta: celular.cuenta, regla })))).toEqual({ estado: "no-abre" });
  });

  it("si en su dirección hay otra cosa, no la da por suya", async () => {
    (mundo.cuentas.get(celular.cuenta) as { codigo: string }).codigo = "ab".repeat(32);
    expect(await buscar()).toEqual({ estado: "no-abre" });
  });
});

describe("desde un aparato sumado", () => {
  let compu: Aparato;
  const reglas = (): Map<number, xdr.ScVal[]> => (mundo.cuentas.get(celular.cuenta) as { reglas: Map<number, xdr.ScVal[]> }).reglas;
  beforeEach(() => void (compu = new Aparato("compu", celular.cuenta)));

  it("la dirección viene en la llave, y firma con su propia regla", async () => {
    reglas().set(1, [compu.firmante]);
    expect(await buscar(compu)).toEqual({ estado: "abre", quien: { cuenta: celular.cuenta, llave: compu.llave, credencial: compu.credencial, regla: 1 } });
  });

  it("aunque en el medio se hayan sacado otros, y también el primero", async () => {
    reglas().delete(0);
    reglas().set(4, [new Aparato("otro").firmante]);
    reglas().set(9, [compu.firmante]);
    expect(await buscar(compu)).toMatchObject({ estado: "abre", quien: { regla: 9 } });
    // El primero, que ya no está, encuentra la cuenta y no la abre.
    expect(await buscar()).toEqual({ estado: "no-abre" });
  });

  it("si lo sacaron, la cuenta está y no la abre", async () => expect(await buscar(compu)).toEqual({ estado: "no-abre" }));

  it("una regla que pide dos llaves no alcanza con una", async () => {
    reglas().set(1, [compu.firmante, new Aparato("otro").firmante]);
    expect(await buscar(compu)).toEqual({ estado: "no-abre" });
  });
});

describe("con la dirección que pega la persona", () => {
  it("abre si su huella está en esa cuenta, y la de otra persona no", async () => {
    const vieja = new Aparato("vieja");
    (mundo.cuentas.get(celular.cuenta) as { reglas: Map<number, xdr.ScVal[]> }).reglas.set(2, [vieja.firmante]);
    expect(await buscar(vieja)).toEqual({ estado: "sin-cuenta" });
    expect(await buscar(vieja, celular.cuenta)).toMatchObject({ estado: "abre", quien: { cuenta: celular.cuenta, regla: 2 } });
    expect(await buscar(new Aparato("ajena"), celular.cuenta)).toEqual({ estado: "no-abre" });
  });
});
