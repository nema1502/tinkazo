import { beforeEach, describe, expect, it, vi } from "vitest";
import { CLAVE_DEL_PILOTO_DE_LA_HUELLA, VIDA_DEL_PILOTO_DE_LA_HUELLA_MS, hayLlaveAnotada, hayQuePedir, huellaALaVista, seVaAPedir, siempreConGoogle } from "./bandera";
import { dejarElCartel, tomarElCartel } from "./paso";
import { aTiempo } from "./quieta";
import { MAX_LLAVES, NOES_SEGUIDOS, SILENCIO_MS, SIN_QUERER_MS, alSalir, anotarElNo, anotarLaEntrada, anotarLlaves, anotarQueFaltaGoogle, anotarQueSiemprePide, anotarSiAtiende, claveDeLaHuella, estaAnotada, guardarLoFirmado, hayQueSaltar, olvidarLaLlave, pasoPorGoogle, queOfrecer, saltarLaProxima, seDijoQueNo, sumarLlaves, tomarLoFirmado, yaSeSalto } from "./recuerdo";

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
    expect(JSON.parse(localStorage.getItem(claveDeLaHuella(RED)) ?? "")).toEqual({ llaves: [{ id: "AA", no: 0, desde: 0 }], callado: { no: 0, desde: 0 }, google: false, fuera: false });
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

describe("lo que dice la cuenta de quien pasó por Google", () => {
  it("leerla muchas veces no borra los no: dos visitas seguidas que no, y calla 30 días", () => {
    sumarLlaves(RED, ["AA"], ["AA"]);
    for (let i = 0; i < NOES_SEGUIDOS; i++) {
      expect(queOfrecer(RED, T)).toEqual(["AA"]);
      anotarElNo(RED, ["AA"], T);
      // Entra con Google, y la página lee su cuenta al abrir, al volver y en cada paso.
      for (let j = 0; j < 3; j++) sumarLlaves(RED, ["AA"], ["AA"]);
      expect(seDijoQueNo()).toBe(true);
      otraVisita();
    }
    expect(queOfrecer(RED, T + SILENCIO_MS - 1)).toBeNull();
  });

  it("en una compu compartida, la entrada de una persona no revive lo que se le dijo que no a la de otra", () => {
    anotarLlaves(RED, ["ANA"]);
    for (let i = 0; i < NOES_SEGUIDOS; i++) anotarElNo(RED, ["ANA"], T);
    sumarLlaves(RED, ["BETO"], ["BETO"]);
    expect(queOfrecer(RED, T)).toEqual(["BETO"]);
    expect(estaAnotada(RED, "ANA")).toBe(true);
    // Su llave es nueva acá: se puede ofrecer también en esta pestaña.
    expect(seDijoQueNo()).toBe(false);
    for (const id of ["CC", "DD", "EE", "FF"]) sumarLlaves(RED, [id], [id]);
    expect(JSON.parse(localStorage.getItem(claveDeLaHuella(RED)) ?? "").llaves).toHaveLength(MAX_LLAVES);
  });

  it("la que pidió pasar por Google queda anotada si la cuenta dice que es suya, una sola vez", () => {
    anotarQueFaltaGoogle(RED, "AA");
    expect(seDijoQueNo()).toBe(true);
    expect(estaAnotada(RED, "AA")).toBe(false);
    sumarLlaves(RED, [], ["ZZ", "AA"]);
    expect(queOfrecer(RED, T)).toEqual(["AA"]);
    expect(seDijoQueNo()).toBe(false);
    // Una que ya estaba anotada (se cerraron todas las sesiones): vuelve a ofrecerse en esta pestaña.
    anotarQueFaltaGoogle(RED, "AA");
    sumarLlaves(RED, [], ["AA"]);
    expect(seDijoQueNo()).toBe(false);
  });

  it("si entró otra persona, la llave no se anota, ni después tampoco", () => {
    anotarQueFaltaGoogle(RED, "AA");
    sumarLlaves(RED, [], ["DE-BETO"]);
    sumarLlaves(RED, [], ["AA"]);
    expect(queOfrecer(RED, T)).toBe("callado");
    expect(seDijoQueNo()).toBe(true);
  });
});

describe("lo que miran las páginas", () => {
  it("si hay alguna llave anotada, sin bajar nada y sin romperse", () => {
    expect(hayLlaveAnotada(RED)).toBe(false);
    anotarLaEntrada(RED, "google", T);
    expect(hayLlaveAnotada(RED)).toBe(false);
    anotarLlaves(RED, ["AA"]);
    expect([hayLlaveAnotada(RED), hayLlaveAnotada("testnet")]).toEqual([true, false]);
    vi.stubGlobal("localStorage", undefined);
    expect(hayLlaveAnotada(RED)).toBe(false);
  });

  it("que acá se entra con la huella se dice solo si de verdad se va a pedir: ni con todas calladas, ni con el servicio apagado", () => {
    expect(seVaAPedir(RED, T)).toBe(false);
    anotarLlaves(RED, ["AA"]);
    expect([seVaAPedir(RED, T), seVaAPedir("testnet", T)]).toEqual([true, false]);
    for (let i = 0; i < NOES_SEGUIDOS; i++) anotarElNo(RED, ["AA"], T);
    for (const ahora of [T, T + SILENCIO_MS - 1, T + SILENCIO_MS]) expect(seVaAPedir(RED, ahora), String(ahora)).toBe(Array.isArray(queOfrecer(RED, ahora)));
    anotarLlaves(RED, ["AA"]);
    anotarSiAtiende(RED, false);
    expect(seVaAPedir(RED, T)).toBe(false);
    // La llave sigue anotada, y sumar otra no lo cambia: se vuelve a decir cuando el servicio atiende.
    sumarLlaves(RED, ["BB"], ["BB"]);
    expect([queOfrecer(RED, T), seVaAPedir(RED, T)]).toEqual([["BB", "AA"], false]);
    anotarSiAtiende(RED, true);
    expect(seVaAPedir(RED, T)).toBe(true);
    localStorage.setItem(claveDeLaHuella(RED), "roto");
    expect(seVaAPedir(RED, T)).toBe(false);
  });

  it("la que ya no abre sola no se ofrece nunca más en este navegador, y eso no se olvida al leer la cuenta ni al entrar con otra", () => {
    anotarLlaves(RED, ["AA"]);
    expect([seVaAPedir(RED, T), siempreConGoogle(RED, "AA")]).toEqual([true, false]);
    anotarQueSiemprePide(RED, "AA");
    const calla = (): void => {
      expect(queOfrecer(RED, T)).toBeNull();
      expect([seVaAPedir(RED, T), siempreConGoogle(RED, "AA"), siempreConGoogle("testnet", "AA"), siempreConGoogle(RED, "BB")]).toEqual([false, true, false, false]);
      // Como quien entra por primera vez: Entrar no espera a ninguna pieza.
      expect(hayQuePedir(RED)).toBe(false);
    };
    calla();
    otraVisita();
    sumarLlaves(RED, ["AA"], ["AA"]);
    calla();
    expect(queOfrecer(RED, T + SILENCIO_MS)).toBeNull();
    // Preparó este aparato otra vez: se ofrece solo la nueva.
    sumarLlaves(RED, ["BB"], ["BB"]);
    expect([queOfrecer(RED, T), seVaAPedir(RED, T), hayQuePedir(RED)]).toEqual([["BB"], true, true]);
    anotarLlaves(RED, ["BB"]);
    expect([queOfrecer(RED, T), siempreConGoogle(RED, "AA")]).toEqual([["BB"], true]);
    localStorage.setItem(claveDeLaHuella(RED), "roto");
    expect(siempreConGoogle(RED, "AA")).toBe(false);
  });

  it("hay algo para pedir solo con una llave anotada acá. Sin ninguna, recién con el modo callado prendido", () => {
    try {
      for (const v of [undefined, "", "0", "true", "piloto"]) {
        vi.stubEnv("VITE_HUELLA_CALLADA", v);
        expect(hayQuePedir(RED), String(v)).toBe(false);
      }
      vi.stubEnv("VITE_HUELLA_CALLADA", "1");
      expect(hayQuePedir(RED)).toBe(true);
    } finally {
      vi.unstubAllEnvs();
    }
    anotarLlaves(RED, ["AA"]);
    expect([hayQuePedir(RED), hayQuePedir("testnet")]).toEqual([true, false]);
  });

  it("lo que firmó la llave que pidió Google se entrega una sola vez, y es de esa red", () => {
    guardarLoFirmado(RED, "{}");
    expect(tomarLoFirmado("testnet")).toBeNull();
    expect([tomarLoFirmado(RED), tomarLoFirmado(RED)]).toEqual(["{}", null]);
  });

  it("lo que baja a tiempo se usa. Lo que falla o llega tarde es null", async () => {
    vi.useFakeTimers();
    try {
      expect(await aTiempo(Promise.resolve(7), 100)).toBe(7);
      expect(await aTiempo(Promise.reject(new Error("no bajó")), 100)).toBeNull();
      let dio: unknown = "espera todavía";
      void aTiempo(new Promise(() => undefined), 100).then((x) => (dio = x));
      await vi.advanceTimersByTimeAsync(99);
      expect(dio).toBe("espera todavía");
      await vi.advanceTimersByTimeAsync(1);
      expect(dio).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("el cartel pasa a la herramienta una sola vez, por un minuto, y solo uno de los nuestros", () => {
    vi.useFakeTimers({ toFake: ["Date"], now: T });
    try {
      dejarElCartel("huellaSacada");
      expect(tomarElCartel()).toBe("huellaSacada");
      expect(tomarElCartel()).toBeNull();
      dejarElCartel("huellaFaltaGoogle");
      vi.setSystemTime(T + 60_000);
      expect(tomarElCartel()).toBeNull();
      for (const malo of ["otra cosa", `toString ${T}`, `huellaNoSalio ${T + 90_000}`, ""]) {
        sessionStorage.setItem("tinkazo.ingreso.huella-cartel", malo);
        expect(tomarElCartel(), malo).toBeNull();
      }
    } finally {
      vi.useRealTimers();
    }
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

  it("la que ya no se ofrece no cuenta: con una sola para ofrecer, el próximo Entrar tampoco la ofrece", () => {
    anotarLlaves(RED, ["VIEJA"]);
    anotarQueSiemprePide(RED, "VIEJA");
    anotarLlaves(RED, ["NUEVA"]);
    expect(queOfrecer(RED, T)).toEqual(["NUEVA"]);
    anotarLaEntrada(RED, "key", T);
    alSalir(T + 1);
    expect(hayQueSaltar()).toBe(true);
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
