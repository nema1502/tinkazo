// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { CLASE_NO_CARGO, CLASE_TARDA, avisarQueNoCargo, avisarQueTarda, quitarAvisoDeTardanza } from "./aviso-no-cargo";

/**
 * Los avisos de «no cargó» y de «sigue cargando» (`aviso-no-cargo.ts`). Los usan la campaña, el cupo, los sorteos y el
 * paso de la cuenta, cada uno con su fallo: el aviso de tardanza solo se quita a sí mismo, y el de no cargó lo reemplaza.
 */

beforeEach(() => {
  document.body.innerHTML = "";
});

const tarda = (): NodeListOf<Element> => document.querySelectorAll(`.${CLASE_TARDA}`);
const noCargo = (): NodeListOf<Element> => document.querySelectorAll(`.${CLASE_NO_CARGO}:not(.${CLASE_TARDA})`);

describe("el aviso de tardanza", () => {
  it("no quita un aviso de no cargó que ya estaba, de otro módulo", () => {
    avisarQueNoCargo();
    avisarQueTarda();
    expect(noCargo()).toHaveLength(1);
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

  it("quitarAvisoDeTardanza solo quita el de tardanza", () => {
    avisarQueNoCargo();
    avisarQueTarda();
    quitarAvisoDeTardanza();
    expect(tarda()).toHaveLength(0);
    expect(noCargo()).toHaveLength(1);
  });
});

describe("el aviso de no cargó", () => {
  it("reemplaza al de tardanza: la descarga ya falló", () => {
    avisarQueTarda();
    avisarQueNoCargo();
    expect(tarda()).toHaveLength(0);
    expect(noCargo()).toHaveLength(1);
    expect(document.querySelector('[data-accion="recargar"]')).not.toBeNull();
  });

  it("no se apila con otro de no cargó", () => {
    avisarQueNoCargo();
    avisarQueNoCargo();
    expect(noCargo()).toHaveLength(1);
  });

  it("deja el de tardanza sin duplicar cuando hay otro de no cargó antes", () => {
    avisarQueNoCargo();
    avisarQueTarda();
    avisarQueNoCargo();
    expect(tarda()).toHaveLength(0);
    expect(noCargo()).toHaveLength(1);
  });
});
