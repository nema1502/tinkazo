/** @vitest-environment jsdom */
// La prueba que manda (issue 525): se meten a propósito nombres, correos, cuentas, cupones, enlaces con su clave y números de
// teléfono en todos los rincones de un error, y en lo que sale de la página no aparece ninguno.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CODIGOS, MODOS, PAGINAS, PASOS, PISTAS, TIPOS, validarAviso } from "../../workers/enlaces/src/errores";

const ORIGEN = "https://tinkazo.app";
const GUION = "freeze-Ab12Cd34.js";
/** Datos inventados. Ninguno puede salir, ni entero ni en pedazos reconocibles. */
const SECRETOS = [
  "Nora Quispe", "Beto Mamani", "Quispe", "nora.quispe@example.org", "example.org", "TNKZ4F7QW2XB", "59171234567", "71234567", "203.0.113.7", "2001:db8::7",
  `G${"ABCDEFGHIJKLMNOPQRSTUVWXYZ234567ABCDEFGHIJKLMNOPQRSTUVW"}`, `C${"B".repeat(55)}`, `M${"C".repeat(68)}`,
  "a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f90", "#cupon=TNKZ4F7QW2XB", "#sala=Ab3dEf9h.claveSecreta", "claveSecreta", "lista-de-nora.csv",
];
const TODO = SECRETOS.join(" , ");

const enviados: { url: string; init: RequestInit }[] = [];
let responder: () => Promise<{ status: number }>;

async function cargar(url = `${ORIGEN}/?lang=es&nombre=Nora#cupon=TNKZ4F7QW2XB`) {
  vi.resetModules();
  const { vaciar } = await import("./avisar");
  vi.stubGlobal("location", new URL(url));
  vi.stubGlobal("fetch", (u: string, init: RequestInit) => {
    enviados.push({ url: u, init });
    return responder();
  });
  vi.spyOn(performance, "getEntriesByType").mockReturnValue([{ name: `${ORIGEN}/assets/${GUION}` }, { name: `${ORIGEN}/assets/draw-Zz99Yy88.js` }] as never);
  return (...p: Parameters<typeof import("./aviso").avisarError>) => vaciar([p]);
}
const cuerpos = (): Record<string, string>[] => enviados.map((e) => JSON.parse(String(e.init.body)) as Record<string, string>);

beforeEach(() => {
  enviados.length = 0;
  responder = async () => ({ status: 204 });
  sessionStorage.clear();
  document.head.innerHTML = '<meta name="version" content="abc1234 index">';
  document.body.innerHTML = "";
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const con = (o: object, e: Error = new Error(TODO)): Error => {
  for (const [k, v] of Object.entries(o)) Object.defineProperty(e, k, { value: v, configurable: true });
  return e;
};
const CUADROS = `    at sellar (${ORIGEN}/assets/${GUION}:1:48213)\n    at async otra (${ORIGEN}/assets/draw-Zz99Yy88.js:2:9)`;

/** Cada rincón de un error donde puede ir un dato de alguien. */
const RINCONES: Record<string, () => unknown> = {
  "el mensaje": () => con({ stack: `Error: ${TODO}\n${CUADROS}` }),
  "un texto suelto en lugar de un error": () => TODO,
  "un objeto con todo": () => ({ message: TODO, code: TODO, details: TODO, motivo: TODO, razon: TODO, name: TODO, status: TODO, stack: TODO }),
  "la causa": () => con({ cause: con({ code: TODO }, new TypeError(TODO)), stack: `Error: ${TODO}\n${CUADROS}` }),
  "el nombre del error": () => con({ name: "Nora Quispe", stack: `Nora Quispe: ${TODO}\n${CUADROS}` }),
  "el nombre de una función": () => con({ message: "x", stack: `Error: x\n    at NoraQuispe (${ORIGEN}/assets/${GUION}:1:5)\n    at Object.nora.quispe@example.org (${ORIGEN}/assets/${GUION}:1:6)` }),
  "la dirección de la página en la traza": () => con({ message: "x", stack: `Error: x\n    at ${ORIGEN}/participar.html?n=Nora#sala=Ab3dEf9h.claveSecreta:1:2\n${CUADROS}` }),
  "un archivo con el nombre de una persona": () => con({ message: "x", stack: `Error: x\n    at f (${ORIGEN}/assets/NoraQuispe-Ab12Cd34.js:1:2)\n${CUADROS}` }),
  "un mensaje con forma de traza": () => con({ message: `hola\n    at ${ORIGEN}/assets/${GUION}:5917:1234567`, stack: `Error: hola\n    at ${ORIGEN}/assets/${GUION}:5917:1234567\n${CUADROS}` }),
  "un mensaje cambiado después de leer la traza": () => con({ message: "otro", stack: `Error: ${TODO}\n    at ${ORIGEN}/assets/${GUION}:5917:1234567\n${CUADROS}` }),
  "un mensaje repetido porque otra capa lo envolvió": () => con({ message: TODO, stack: `Error: ${TODO}: ${TODO}\n${CUADROS}` }),
  "un teléfono como columna": () => con({ message: "x", stack: `Error: x\n    at f (${ORIGEN}/assets/${GUION}:1:71234567)` }),
  "un objeto que lanza al leerlo": () => new Proxy({}, { get: () => { throw new Error(TODO); }, getPrototypeOf: () => { throw new Error(TODO); } }),
  "una traza de Safari": () => con({ message: TODO, stack: `nora@${ORIGEN}/assets/${GUION}:1:48213\n[native code]\nglobal code@${ORIGEN}/assets/draw-Zz99Yy88.js:2:9` }),
  "un mensaje de amigo secreto": () => con({ message: "amigo: Nora Quispe le regala a Beto Mamani", stack: `Error: amigo: Nora Quispe le regala a Beto Mamani\n${CUADROS}` }),
};

describe("en lo que sale no hay ningún dato de nadie", () => {
  it.each(Object.keys(RINCONES))("con los datos en %s", async (rincon) => {
    const avisar = await cargar();
    for (const [clave, paso] of [["unknown", "sellar"], ["SITIO-02", ""], ["grabNoCoincide", "resultado"], ["walletUnknown", "entrar"], ["cel-inesperado", "anotarse"], ["Nora Quispe", "Nora Quispe"]] as const) {
      sessionStorage.clear();
      avisar(clave, paso, RINCONES[rincon]?.());
    }
    expect(enviados.length).toBeGreaterThan(2);
    const todo = enviados.map((e) => `${e.url} ${String(e.init.body)} ${JSON.stringify(e.init.headers ?? {})}`).join("\n") + JSON.stringify({ ...sessionStorage });
    for (const s of SECRETOS) expect(todo.toLowerCase(), s).not.toContain(s.toLowerCase());
    for (const c of cuerpos()) {
      // Cada valor está en su lista, y lo mismo comprueba el servicio.
      expect(validarAviso(c), JSON.stringify(c)).toMatchObject({ ok: true });
      expect(Object.keys(CODIGOS)).toContain(c.c);
      expect(PAGINAS).toContain(c.p);
      expect(PASOS).toContain(c.s);
      expect(MODOS).toContain(c.m);
      expect(TIPOS).toContain(c.t);
      if (c.k) expect(PISTAS).toContain(c.k);
      if (c.u) expect(c.u).toMatch(/^(?:(?:freeze-Ab12Cd34|draw-Zz99Yy88)\.js:(?:1|2):(?:5|6|9|48213)(?: |$))+$/);
    }
  });

  it("no manda credenciales, cabeceras ni la dirección de la página", async () => {
    const avisar = await cargar();
    avisar("unknown", "sellar", new Error("x"));
    expect(enviados[0]?.init).toMatchObject({ method: "POST", credentials: "omit", keepalive: true });
    expect(enviados[0]?.init.headers).toBeUndefined();
    expect(enviados[0]?.url).toBe("https://c.tinkazo.app/v1/errores");
  });
});

describe("sirve para arreglarlo", () => {
  it("dice el código, la página, el paso, la pista y el lugar", async () => {
    const avisar = await cargar();
    avisar("unknown", "sellar", con({ message: "rechazo tx_bad_seq de Nora", stack: `Error: rechazo tx_bad_seq de Nora\n${CUADROS}` }));
    expect(cuerpos()).toEqual([{ c: "SELLO-99", p: "index", s: "sellar", v: "abc1234", l: "es", m: "prueba", o: "1", t: "Error", k: "tx_bad_seq", u: `${GUION}:1:48213 draw-Zz99Yy88.js:2:9` }]);
  });

  it("lo de una extensión o de otra aplicación no sale", async () => {
    const avisar = await cargar();
    avisar("SITIO-01", "", con({ message: "x", stack: `TypeError: x\n    at f (chrome-extension://abcdefghijklmnop/assets/${GUION}:1:5)` }, new TypeError("x")));
    avisar("SITIO-01", "", null);
    expect(enviados).toEqual([]);
  });

  it("lo que se canceló, el aviso de ResizeObserver y un corte al irse no son una falla", async () => {
    const avisar = await cargar();
    avisar("SITIO-02", "", new DOMException("x", "AbortError"));
    avisar("SITIO-02", "", new DOMException("x", "NotAllowedError"));
    avisar("SITIO-01", "", new Error("ResizeObserver loop completed with undelivered notifications."));
    dispatchEvent(new Event("pagehide"));
    avisar("SITIO-02", "", new TypeError("Load failed"));
    expect(enviados).toEqual([]);
  });
});
