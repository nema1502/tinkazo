// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import {
  CLASE_CUENTA,
  CLASE_LISTO,
  CLASE_NO_CARGO,
  CLASE_TARDA,
  avisarQueListo,
  avisarQueNoCargo,
  avisarQueTarda,
  esElIntento,
  nuevoIntento,
  quitarAvisosDeLaCuenta,
  soltarElCicloDeLaCuenta,
} from "./aviso-no-cargo";

/**
 * Los avisos de «no cargó», «sigue cargando» y «ya cargó» (`aviso-no-cargo.ts`). Los usan la campaña, el cupo, los sorteos
 * y el paso de la cuenta, cada uno con su fallo. Los del flujo de la cuenta llevan `cl-cuenta`: se reemplazan entre sí
 * (nunca dos que se contradicen) y no tocan los de otros módulos, que a su vez no tocan los del flujo.
 */

beforeEach(() => {
  document.body.innerHTML = "";
});

const cuenta = (): NodeListOf<Element> => document.querySelectorAll(`.${CLASE_CUENTA}`);
const tarda = (): NodeListOf<Element> => document.querySelectorAll(`.${CLASE_TARDA}`);
const ajenos = (): NodeListOf<Element> => document.querySelectorAll(`.${CLASE_NO_CARGO}:not(.${CLASE_CUENTA})`);
const listo = (): NodeListOf<Element> => document.querySelectorAll(`.${CLASE_LISTO}`);

describe("el aviso de tardanza", () => {
  it("no quita un aviso de no cargó de otro módulo", () => {
    avisarQueNoCargo();
    avisarQueTarda();
    expect(ajenos()).toHaveLength(1);
    expect(tarda()).toHaveLength(1);
  });

  it("no se apila: un segundo aviso reemplaza al primero", () => {
    avisarQueTarda();
    avisarQueTarda();
    expect(tarda()).toHaveLength(1);
  });

  it("no ofrece volver a cargar", () => {
    avisarQueTarda();
    expect(document.querySelector('[data-accion="recargar"]')).toBeNull();
  });

  it("reemplaza un aviso de no cargó del propio flujo: nunca quedan dos que se contradicen", () => {
    avisarQueNoCargo(undefined, "cuenta");
    avisarQueTarda();
    expect(cuenta()).toHaveLength(1);
    expect(tarda()).toHaveLength(1);
    expect(document.querySelector('[data-accion="recargar"]')).toBeNull();
  });
});

describe("el aviso de no cargó del flujo de la cuenta", () => {
  it("reemplaza al de tardanza: la descarga ya falló", () => {
    avisarQueTarda();
    avisarQueNoCargo(undefined, "cuenta");
    expect(tarda()).toHaveLength(0);
    expect(cuenta()).toHaveLength(1);
    expect(document.querySelector('[data-accion="recargar"]')).not.toBeNull();
  });

  it("reemplaza a otro del flujo y no toca el de otro módulo", () => {
    avisarQueNoCargo();
    avisarQueNoCargo(undefined, "cuenta");
    avisarQueNoCargo(undefined, "cuenta");
    expect(cuenta()).toHaveLength(1);
    expect(ajenos()).toHaveLength(1);
  });
});

describe("el aviso de no cargó de otro módulo", () => {
  it("no quita los avisos del flujo de la cuenta", () => {
    avisarQueTarda();
    avisarQueNoCargo();
    expect(tarda()).toHaveLength(1);
    expect(ajenos()).toHaveLength(1);
  });

  it("no se apila con otro de no cargó de otro módulo", () => {
    avisarQueNoCargo();
    avisarQueNoCargo();
    expect(ajenos()).toHaveLength(1);
  });
});

describe("el aviso de ya cargó", () => {
  it("reemplaza al de tardanza, no ofrece recargar y no lleva la clase de error", () => {
    avisarQueTarda();
    avisarQueListo();
    expect(tarda()).toHaveLength(0);
    expect(listo()).toHaveLength(1);
    expect(document.querySelector(`.${CLASE_LISTO}.${CLASE_NO_CARGO}`)).toBeNull();
    expect(document.querySelector('[data-accion="recargar"]')).toBeNull();
  });
});

describe("el ciclo del sello con la cuenta", () => {
  it("quitarAvisosDeLaCuenta quita los del flujo y deja los de otros módulos", () => {
    avisarQueNoCargo();
    avisarQueTarda();
    quitarAvisosDeLaCuenta();
    expect(cuenta()).toHaveLength(0);
    expect(ajenos()).toHaveLength(1);
  });

  it("soltarElCicloDeLaCuenta invalida los intentos en curso y quita los avisos del flujo", () => {
    const n = nuevoIntento();
    expect(esElIntento(n)).toBe(true);
    avisarQueTarda();
    soltarElCicloDeLaCuenta();
    expect(esElIntento(n)).toBe(false);
    expect(cuenta()).toHaveLength(0);
  });

  it("un intento nuevo invalida al anterior", () => {
    const a = nuevoIntento();
    const b = nuevoIntento();
    expect(esElIntento(a)).toBe(false);
    expect(esElIntento(b)).toBe(true);
  });
});
