// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import {
  CLASE_APARTE,
  CLASE_CUENTA,
  CLASE_LISTO,
  CLASE_NO_CARGO,
  CLASE_TARDA,
  avisarQueFaltaUnaParte,
  avisarQueListo,
  avisarQueNoCargo,
  avisarQueTarda,
  esElIntento,
  nuevoIntento,
  quitarAvisosDeLaCuenta,
  soltarElCicloDeLaCuenta,
  tardaSigueA,
} from "./aviso-no-cargo";

/**
 * Los avisos de «no cargó», «sigue cargando» y «ya cargó» (`aviso-no-cargo.ts`). El de no cargó se porta como siempre,
 * venga de la campaña, el cupo, los sorteos o el paso de la cuenta: reemplaza a cualquier otro, así nunca hay dos. Los de
 * tardanza y de listo (solo con `VITE_CUENTA_AL_SORTEO`) solo se quitan entre sí y por el de no cargó.
 */

beforeEach(() => {
  document.body.innerHTML = "";
});

const noCargo = (): NodeListOf<Element> => document.querySelectorAll(`.${CLASE_NO_CARGO}:not(.${CLASE_TARDA})`);
const tarda = (): NodeListOf<Element> => document.querySelectorAll(`.${CLASE_TARDA}`);
const listo = (): NodeListOf<Element> => document.querySelectorAll(`.${CLASE_LISTO}`);

describe("el aviso de no cargó, sin la variable", () => {
  it("es el de siempre: la misma forma, sin clases ni datos de más", () => {
    avisarQueNoCargo();
    const el = document.querySelector(".cl-no-cargo");
    expect(el?.className).toBe("wallet-notice bad cl-no-cargo");
    expect(el?.getAttribute("role")).toBe("alert");
    expect(el?.children).toHaveLength(2);
    expect(el?.querySelector("p")).not.toBeNull();
    expect(el?.querySelectorAll("button")).toHaveLength(2);
    expect(el?.querySelector('button[data-accion="recargar"]')).not.toBeNull();
    expect(el?.hasAttribute("data-intento")).toBe(false);
  });

  it("reemplaza al anterior, venga de donde venga: nunca hay dos", () => {
    avisarQueNoCargo();
    avisarQueNoCargo();
    avisarQueNoCargo();
    expect(noCargo()).toHaveLength(1);
    expect(document.querySelectorAll(".cl-no-cargo")).toHaveLength(1);
  });

  it("el botón Volver a cargar llama a lo que se le pasó", () => {
    let recargado = 0;
    avisarQueNoCargo(() => void recargado++);
    (document.querySelector('[data-accion="recargar"]') as HTMLButtonElement).click();
    expect(recargado).toBe(1);
  });
});

describe("el aviso de no cargó con los de la variable", () => {
  it("quita el de tardanza y el de listo, que ya no dicen nada cierto", () => {
    avisarQueTarda(1);
    avisarQueNoCargo();
    expect(tarda()).toHaveLength(0);
    avisarQueListo();
    avisarQueNoCargo();
    expect(listo()).toHaveLength(0);
    expect(noCargo()).toHaveLength(1);
  });

  it("deja un solo aviso de no cargó aunque haya uno de otro módulo y el de tardanza", () => {
    avisarQueNoCargo();
    avisarQueTarda(1);
    avisarQueNoCargo();
    expect(document.querySelectorAll(".cl-no-cargo")).toHaveLength(1);
    expect(tarda()).toHaveLength(0);
  });
});

describe("los avisos de tardanza y de listo", () => {
  it("el de tardanza no quita un aviso de no cargó de otro módulo", () => {
    avisarQueNoCargo();
    avisarQueTarda(1);
    expect(noCargo()).toHaveLength(1);
    expect(tarda()).toHaveLength(1);
  });

  it("el de listo no quita un aviso de no cargó de otro módulo", () => {
    avisarQueNoCargo();
    avisarQueListo();
    expect(noCargo()).toHaveLength(1);
    expect(listo()).toHaveLength(1);
  });

  it("se reemplazan entre sí y no se apilan", () => {
    avisarQueTarda(1);
    avisarQueTarda(2);
    expect(tarda()).toHaveLength(1);
    avisarQueListo();
    expect(tarda()).toHaveLength(0);
    expect(listo()).toHaveLength(1);
    avisarQueListo();
    expect(listo()).toHaveLength(1);
  });

  it("no ofrecen volver a cargar", () => {
    avisarQueTarda(1);
    avisarQueListo();
    expect(document.querySelector('[data-accion="recargar"]')).toBeNull();
  });

  it("el de listo no lleva la clase de error", () => {
    avisarQueListo();
    expect(document.querySelector(`.${CLASE_LISTO}.${CLASE_NO_CARGO}`)).toBeNull();
  });

  it("quitarAvisosDeLaCuenta quita tardanza y listo y deja los de no cargó", () => {
    avisarQueNoCargo();
    avisarQueTarda(1);
    quitarAvisosDeLaCuenta();
    expect(document.querySelectorAll(`.${CLASE_CUENTA}`)).toHaveLength(0);
    expect(noCargo()).toHaveLength(1);
  });
});

describe("el aviso de tardanza de un intento", () => {
  it("tardaSigueA dice si el de ese intento sigue a la vista", () => {
    avisarQueTarda(7);
    expect(tardaSigueA(7)).toBe(true);
    expect(tardaSigueA(8)).toBe(false);
    document.querySelector(`.${CLASE_TARDA}`)?.remove();
    expect(tardaSigueA(7)).toBe(false);
  });

  it("lo pisa un aviso de no cargó de otro módulo: ya no sigue a la vista", () => {
    avisarQueTarda(7);
    avisarQueNoCargo();
    expect(tardaSigueA(7)).toBe(false);
  });
});

describe("el de algo que no frena el sorteo", () => {
  const textos = (): string[] => [...document.querySelectorAll(".wallet-notice p")].map((p) => p.textContent ?? "");

  it("no esconde que falta una parte del sorteo: le deja el lugar", () => {
    avisarQueNoCargo(undefined, "No se pudo abrir tu lista.");
    expect(avisarQueFaltaUnaParte("Falta una parte.")).not.toBeNull();
    expect(textos()).toEqual(["Falta una parte."]);
  });

  it("no borra al que sí frena, y se va sin llevárselo", () => {
    avisarQueNoCargo();
    const [frena = ""] = textos();
    avisarQueNoCargo(undefined, "No se pudo abrir tu lista.");
    avisarQueNoCargo(undefined, "No se pudo abrir la ayuda.");
    expect(textos()).toEqual([frena, "No se pudo abrir la ayuda."]);
    document.querySelector(`.${CLASE_APARTE}`)?.remove();
    expect(textos()).toEqual([frena]);
  });

  it("el que sí frena, si llega después, lo reemplaza", () => {
    avisarQueNoCargo(undefined, "No se pudo abrir tu lista.");
    avisarQueNoCargo();
    expect(document.querySelector(`.${CLASE_APARTE}`)).toBeNull();
    expect(noCargo()).toHaveLength(1);
  });
});

describe("el ciclo del sello con la cuenta", () => {
  it("soltarElCicloDeLaCuenta invalida los intentos en curso y quita tardanza y listo", () => {
    const n = nuevoIntento();
    expect(esElIntento(n)).toBe(true);
    avisarQueTarda(n);
    soltarElCicloDeLaCuenta();
    expect(esElIntento(n)).toBe(false);
    expect(document.querySelectorAll(`.${CLASE_CUENTA}`)).toHaveLength(0);
  });

  it("un intento nuevo invalida al anterior", () => {
    const a = nuevoIntento();
    const b = nuevoIntento();
    expect(esElIntento(a)).toBe(false);
    expect(esElIntento(b)).toBe(true);
  });
});
