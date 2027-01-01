import { beforeEach, describe, expect, it, vi } from "vitest";
import { CLAVE_DEL_PILOTO_DE_LA_HUELLA, VIDA_DEL_PILOTO_DE_LA_HUELLA_MS, huellaALaVista } from "./bandera";
import { MAX_LLAVES, NOES_SEGUIDOS, SILENCIO_MS, SIN_QUERER_MS, alSalir, anotarElNo, anotarLaEntrada, anotarLlaves, claveDeLaHuella, estaAnotada, hayQueSaltar, olvidarLaLlave, pasoPorGoogle, queOfrecer, saltarLaProxima, seDijoQueNo, yaSeSalto } from "./recuerdo";

function almacen(): Storage {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, String(v)), removeItem: (k: string) => void m.delete(k), clear: () => m.clear(), key: () => null, length: 0 } as unknown as Storage;
}
const T = 1_800_000_000_000;
const RED = "mainnet" as const;
/** Otra visita: la pestaña empieza de cero. */
const otraVisita = () => vi.stubGlobal("sessionStorage", almacen());
beforeEach(() => {
  vi.stubGlobal("localStorage", almacen());
  otraVisita();
  return () => vi.unstubAllGlobals();
});

describe("qué se ofrece", () => {
  it("sin ninguna anotada, el modo callado. Con una, esa, la última primero y hasta cinco", () => {
    expect(queOfrecer(RED, T)).toBe("callado");
    for (const id of ["AA", "BB", "CC", "DD", "EE", "FF", "BB"]) anotarLlaves(RED, [id]);
    expect(queOfrecer(RED, T)).toEqual(["BB", "FF", "EE", "DD", "CC"]);
    expect(MAX_LLAVES).toBe(5);
    expect(queOfrecer("testnet", T)).toBe("callado");
    expect(estaAnotada(RED, "BB")).toBe(true);
    expect(estaAnotada(RED, "AA")).toBe(false);
  });

  it("no guarda nombres ni de quién es: solo la llave y cuántas veces se le dijo que no", () => {
    anotarLlaves(RED, ["AA"]);
    expect(JSON.parse(localStorage.getItem(claveDeLaHuella(RED)) ?? "")).toEqual({ llaves: [{ id: "AA", no: 0, desde: 0 }], callado: { no: 0, desde: 0 }, google: false });
  });

  it("dos visitas seguidas que no y esa llave calla 30 días, sin borrarse y sin pasar al modo callado", () => {
    anotarLlaves(RED, ["AA"]);
    for (let i = 0; i < NOES_SEGUIDOS; i++) {
      expect(queOfrecer(RED, T)).toEqual(["AA"]);
      anotarElNo(RED, ["AA"], T);
      expect(seDijoQueNo()).toBe(true);
      otraVisita();
      expect(seDijoQueNo()).toBe(false);
    }
    expect(queOfrecer(RED, T + SILENCIO_MS - 1)).toBeNull();
    expect(estaAnotada(RED, "AA")).toBe(true);
    expect(queOfrecer(RED, T + SILENCIO_MS)).toEqual(["AA"]);
    // Pasado el mes se cuenta de nuevo: una sola vez que no, no la calla.
    anotarElNo(RED, ["AA"], T + SILENCIO_MS);
    expect(queOfrecer(RED, T + SILENCIO_MS)).toEqual(["AA"]);
  });

  it("lo mismo con el modo callado, sin ninguna anotada", () => {
    for (let i = 0; i < NOES_SEGUIDOS; i++) anotarElNo(RED, "callado", T);
    expect(queOfrecer(RED, T)).toBeNull();
    anotarLlaves(RED, ["AA"]);
    expect(queOfrecer(RED, T)).toEqual(["AA"]);
  });

  it("cancelar la del hermano no deja sin huella a nadie: anotar la propia vuelve todo a cero", () => {
    anotarLlaves(RED, ["BETO"]);
    anotarElNo(RED, ["BETO"], T);
    anotarElNo(RED, ["BETO"], T);
    expect(queOfrecer(RED, T)).toBeNull();
    anotarLlaves(RED, ["ANA"]);
    expect(queOfrecer(RED, T)).toEqual(["ANA", "BETO"]);
    expect(seDijoQueNo()).toBe(false);
  });

  it("la que no abre se borra y cuenta como un no, sin tocar a las otras", () => {
    anotarLlaves(RED, ["AA", "BB"]);
    olvidarLaLlave(RED, "AA", ["AA", "BB"], T);
    expect(queOfrecer(RED, T)).toEqual(["BB"]);
    expect(seDijoQueNo()).toBe(true);
    // En el modo callado, dos veces y se calla.
    localStorage.clear();
    olvidarLaLlave(RED, "ZZ", "callado", T);
    olvidarLaLlave(RED, "ZZ", "callado", T);
    expect(queOfrecer(RED, T)).toBeNull();
  });

  it("lo guardado roto, ajeno o sin almacén no rompe nada", () => {
    for (const roto of ["{", "[]", "null", '{"llaves":[1,{"id":"con espacio"},{"id":"AA","no":-3,"desde":"x"}],"callado":7}']) {
      localStorage.setItem(claveDeLaHuella(RED), roto);
      expect(() => queOfrecer(RED, T)).not.toThrow();
    }
    expect(queOfrecer(RED, T)).toEqual(["AA"]);
    vi.stubGlobal("localStorage", undefined);
    vi.stubGlobal("sessionStorage", undefined);
    anotarLlaves(RED, ["AA"]);
    alSalir(T);
    expect(queOfrecer(RED, T)).toBe("callado");
  });
});

describe("salir y volver a entrar", () => {
  it("entró sin querer a la cuenta de otra persona, y salió enseguida: el próximo Entrar no la ofrece, y el siguiente sí", () => {
    anotarLlaves(RED, ["BETO"]);
    anotarLaEntrada(RED, "key", T);
    alSalir(T + SIN_QUERER_MS - 1);
    expect(hayQueSaltar()).toBe(true);
    yaSeSalto();
    expect(hayQueSaltar()).toBe(false);
    expect(queOfrecer(RED, T)).toEqual(["BETO"]);
  });

  it("no salta si pasó el rato, si entró con Google o si hay más de una para elegir", () => {
    anotarLlaves(RED, ["AA"]);
    anotarLaEntrada(RED, "key", T);
    alSalir(T + SIN_QUERER_MS);
    expect(hayQueSaltar()).toBe(false);
    anotarLaEntrada(RED, "key", T);
    anotarLaEntrada(RED, "google", T);
    alSalir(T + 1);
    expect(hayQueSaltar()).toBe(false);
    anotarLlaves(RED, ["BB"]);
    anotarLaEntrada(RED, "key", T);
    alSalir(T + 1);
    expect(hayQueSaltar()).toBe(false);
    saltarLaProxima();
    expect(hayQueSaltar()).toBe(true);
  });

  it("recuerda si la sesión de ahora pasó por Google, hasta salir o entrar con la huella", () => {
    expect(pasoPorGoogle(RED)).toBe(false);
    anotarLaEntrada(RED, "google", T);
    expect(pasoPorGoogle(RED)).toBe(true);
    alSalir(T);
    expect(pasoPorGoogle(RED)).toBe(false);
    anotarLaEntrada(RED, "google", T);
    anotarLaEntrada(RED, "key", T);
    expect(pasoPorGoogle(RED)).toBe(false);
  });
});

describe("la bandera", () => {
  const abrir = (direccion: string) => {
    const u = new URL(direccion, "https://tinkazo.app");
    const replaceState = vi.fn();
    vi.stubGlobal("location", u);
    vi.stubGlobal("history", { state: { a: 1 }, replaceState });
    return replaceState;
  };

  it("apagada no mira ni guarda nada, y con 1 vale para todos", () => {
    abrir("/?piloto=huella");
    for (const v of [undefined, "", "0", "false", "si"]) expect(huellaALaVista(v, T)).toBe(false);
    expect(localStorage.getItem(CLAVE_DEL_PILOTO_DE_LA_HUELLA)).toBeNull();
    expect(huellaALaVista("1", T)).toBe(true);
  });

  it("en piloto vale 30 días en el navegador que la pidió, sale de la dirección y se saca con no", () => {
    abrir("/");
    expect(huellaALaVista("piloto", T)).toBe(false);
    const cambia = abrir("/?lang=en&piloto=huella#sortear");
    expect(huellaALaVista("piloto", T)).toBe(true);
    expect(cambia).toHaveBeenCalledWith({ a: 1 }, "", "/?lang=en#sortear");
    abrir("/precios.html");
    expect(huellaALaVista("piloto", T + VIDA_DEL_PILOTO_DE_LA_HUELLA_MS - 1)).toBe(true);
    expect(huellaALaVista("piloto", T + VIDA_DEL_PILOTO_DE_LA_HUELLA_MS)).toBe(false);
    abrir("/?piloto=no");
    expect(huellaALaVista("piloto", T)).toBe(false);
    abrir("/");
    expect(huellaALaVista("piloto", T)).toBe(false);
  });
});
