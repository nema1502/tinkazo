// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { marcarEnsayo } from "../../ensayo-modo";
import { ESPERA_DE_MOMENTOS, esperaElegida, esperaPedida, esperaRecordada, fijarVersionDelEnlace, VERSIONES_DE_ESPERA } from "./eleccion";

/**
 * Qué animación acompaña la espera antes del juego (#626). Ninguna si nadie la pide; una de las tres con `?espera=`; la
 * del aguayo con la herramienta por momentos; ninguna con `?espera=no`. Lo que pide la dirección queda en la pestaña.
 */

const sinMomentos = (): boolean => false;
const conMomentos = (): boolean => true;

beforeEach(() => {
  sessionStorage.clear();
});

afterEach(() => {
  marcarEnsayo(false);
  fijarVersionDelEnlace(null);
  delete document.body.dataset.demo;
});

describe("la versión de la espera", () => {
  it("sin el parámetro y sin la herramienta por momentos no hay ninguna: la espera de siempre", () => {
    expect(esperaElegida("", sinMomentos)).toBeNull();
    expect(esperaElegida("?lang=es&demo=race", sinMomentos)).toBeNull();
    expect(esperaRecordada()).toBeNull();
  });

  it("cada una de las tres se pide por su nombre, con mayúsculas o espacios de más", () => {
    for (const v of VERSIONES_DE_ESPERA) {
      sessionStorage.clear();
      expect(esperaElegida(`?espera=${v}`, sinMomentos)).toBe(v);
    }
    sessionStorage.clear();
    expect(esperaElegida("?espera=%20Llama%20", sinMomentos)).toBe("llama");
  });

  it("lo pedido queda en la pestaña: al volver sin el parámetro sigue la misma", () => {
    expect(esperaElegida("?espera=senal", sinMomentos)).toBe("senal");
    expect(esperaElegida("", sinMomentos)).toBe("senal");
    expect(esperaElegida("?lang=en", sinMomentos)).toBe("senal");
  });

  it("con la herramienta por momentos y sin parámetro va el aguayo", () => {
    expect(ESPERA_DE_MOMENTOS).toBe("tejido");
    expect(esperaElegida("", conMomentos)).toBe("tejido");
    // Lo pedido manda sobre la herramienta por momentos.
    expect(esperaElegida("?espera=llama", conMomentos)).toBe("llama");
  });

  it("con ?espera=no se apaga, también con la herramienta por momentos, y se recuerda", () => {
    expect(esperaElegida("?espera=tejido", conMomentos)).toBe("tejido");
    expect(esperaElegida("?espera=no", conMomentos)).toBeNull();
    expect(esperaElegida("", conMomentos)).toBeNull();
    expect(esperaRecordada()).toBe("no");
  });

  it("un valor que no es ninguno no cambia nada", () => {
    expect(esperaPedida("?espera=ruleta")).toBeNull();
    expect(esperaElegida("?espera=ruleta", sinMomentos)).toBeNull();
    expect(esperaRecordada()).toBeNull();
    expect(esperaElegida("?espera=llama", sinMomentos)).toBe("llama");
    expect(esperaElegida("?espera=constructor", sinMomentos)).toBe("llama");
  });

  it("sin almacenamiento en la pestaña vale mientras la dirección lo trae", () => {
    const antes = Object.getOwnPropertyDescriptor(window, "sessionStorage");
    Object.defineProperty(window, "sessionStorage", {
      configurable: true,
      get: () => {
        throw new Error("bloqueado");
      },
    });
    try {
      expect(esperaElegida("?espera=llama", sinMomentos)).toBe("llama");
      expect(esperaElegida("", sinMomentos)).toBeNull();
    } finally {
      if (antes) Object.defineProperty(window, "sessionStorage", antes);
    }
  });

  it("desde la demo vale, pero no se recuerda: el sorteo de verdad que sigue queda como lo pide su dirección", () => {
    expect(esperaElegida("?demo=wheel&espera=llama", sinMomentos)).toBe("llama");
    expect(esperaRecordada()).toBeNull();
    expect(esperaElegida("", sinMomentos)).toBeNull();
    // La demo ya armada (la marca de la página), aunque la dirección haya perdido el parámetro.
    document.body.dataset.demo = "1";
    expect(esperaElegida("?espera=senal", sinMomentos)).toBe("senal");
    expect(esperaRecordada()).toBeNull();
  });

  it("desde el ensayo vale, pero no se recuerda", () => {
    marcarEnsayo(true);
    expect(esperaElegida("?espera=tejido", sinMomentos)).toBe("tejido");
    expect(esperaRecordada()).toBeNull();
    marcarEnsayo(false);
    expect(esperaElegida("", sinMomentos)).toBeNull();
  });

  it("lo recordado de antes no pisa lo que pide la dirección, tampoco en la demo", () => {
    expect(esperaElegida("?espera=senal", sinMomentos)).toBe("senal");
    expect(esperaElegida("?demo=race&espera=llama", sinMomentos)).toBe("llama");
    expect(esperaRecordada()).toBe("senal");
  });
});

describe("la versión que trae el enlace del celular", () => {
  it("el viaje es la cuarta versión", () => {
    expect(VERSIONES_DE_ESPERA).toContain("viaje");
    expect(esperaElegida("?espera=viaje", sinMomentos)).toBe("viaje");
  });

  it("vale después de la dirección y antes de lo recordado y de la herramienta por momentos", () => {
    fijarVersionDelEnlace("viaje");
    expect(esperaElegida("", sinMomentos)).toBe("viaje");
    expect(esperaElegida("", conMomentos)).toBe("viaje");
    // La dirección manda, para las pruebas.
    expect(esperaElegida("?espera=senal", sinMomentos)).toBe("senal");
    sessionStorage.clear();
    sessionStorage.setItem("tinkazo.espera", "llama");
    expect(esperaElegida("", sinMomentos)).toBe("viaje");
  });

  it("no queda recordada en la pestaña, y al soltarla vuelve lo de siempre", () => {
    fijarVersionDelEnlace("viaje");
    expect(esperaElegida("", sinMomentos)).toBe("viaje");
    expect(esperaRecordada()).toBeNull();
    fijarVersionDelEnlace(null);
    expect(esperaElegida("", sinMomentos)).toBeNull();
  });

  it("un valor que no es una versión no cambia nada", () => {
    fijarVersionDelEnlace("otra");
    expect(esperaElegida("", sinMomentos)).toBeNull();
    fijarVersionDelEnlace(undefined);
    expect(esperaElegida("", conMomentos)).toBe(ESPERA_DE_MOMENTOS);
  });
});

describe("la pantalla del mundo", () => {
  it("con ?mundo=1 va el viaje en micro, antes que lo de la herramienta por momentos", () => {
    expect(esperaElegida("?mundo=1", conMomentos)).toBe("micro");
    expect(esperaElegida("?mundo=0", conMomentos)).toBe(ESPERA_DE_MOMENTOS);
    expect(esperaElegida("", sinMomentos)).toBeNull();
  });

  it("también con lo que su bandera dejó en la pestaña, y ?espera= sigue mandando", () => {
    sessionStorage.setItem("tinkazo.mundo", "1");
    expect(esperaElegida("", sinMomentos)).toBe("micro");
    expect(esperaElegida("?mundo=0", sinMomentos)).toBeNull();
    expect(esperaElegida("?mundo=1&espera=no", sinMomentos)).toBeNull();
  });

  it("leerla no la recuerda: eso es de su bandera", () => {
    esperaElegida("?mundo=1", sinMomentos);
    expect(sessionStorage.length).toBe(0);
  });
});
