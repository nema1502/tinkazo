// @vitest-environment jsdom
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { T, setLang } from "../i18n";
import { app } from "../state";
import { saveSessionKind } from "../stellar/session-store";
import { MARCA_INGRESAR, MARCA_PRACTICAR } from "./cuenta-estado";
import { CLAVE_PASO_CUPON } from "../stellar/cupon-paso-guardado";
import {
  abrirHojaDeModo,
  cambioBloqueado,
  haceFaltaConfirmar,
  marcarSellandoAhora,
  otroModo,
  pasarAModo,
  practicarEnPrueba,
  puedeCambiarDeModo,
} from "./modo-ui";
import { mirarLaSesionCon } from "./sesion-sin-billetera";

const h = vi.hoisted(() => ({
  red: "testnet" as "mainnet" | "testnet",
  cambios: [] as string[],
  destinos: [] as (string | undefined)[],
  cambia: true,
  tipo: "sin" as "sin" | "propia" | "sitio" | "prueba",
  billetera: "Varial",
}));

/** Cuántos sorteos de regalo dice el servidor que da hoy (`regaloAbierto`, de los precios). */
const regalo = vi.hoisted(() => ({ n: 0, preguntas: 0, porEvento: null as boolean | null }));
vi.mock("../stellar/alta-oferta", async (orig) => ({
  ...(await orig<typeof import("../stellar/alta-oferta")>()),
  regaloAbierto: async () => {
    regalo.preguntas++;
    return regalo.n;
  },
  comoCuentaElServicio: async () => regalo.porEvento,
}));

vi.mock("../stellar/config", async (orig) => {
  const o = await orig<typeof import("../stellar/config")>();
  return {
    ...o,
    hayModoOficial: true,
    network: {
      ...o.network,
      get name() {
        return h.red;
      },
    },
    changeMode: (r: string, hash?: string) => {
      h.cambios.push(r);
      h.destinos.push(hash);
      return h.cambia;
    },
  };
});

vi.mock("../stellar/wallet-lite", () => ({
  activeWallet: () =>
    h.tipo === "sin"
      ? null
      : {
          address: "GAAA",
          kind: h.tipo === "prueba" ? "guest" : "external",
          label: h.tipo === "prueba" ? "Cuenta de prueba" : h.tipo === "propia" ? h.billetera : "Google",
          ...(h.tipo === "sitio" ? { submitsItself: true } : {}),
        },
}));

// En una compu, donde anda Varial.
vi.stubGlobal("matchMedia", (q: string) => ({ matches: q.includes("hover: hover") }));

describe("la hoja para cambiar de modo", () => {
  it("un sorteo sellado esperando su número bloquea el cambio", () => {
    expect(cambioBloqueado({ names: ["Ana"] }, null)).toBe(true);
    expect(cambioBloqueado({ names: ["Ana"] }, { winners: [0] })).toBe(false);
    expect(cambioBloqueado(null, null)).toBe(false);
  });

  it("la confirmación es solo la primera vez y solo en Oficial", () => {
    expect(haceFaltaConfirmar("mainnet", false)).toBe(true);
    expect(haceFaltaConfirmar("mainnet", true)).toBe(false);
    expect(haceFaltaConfirmar("testnet", false)).toBe(false);
  });

  it("el otro modo es siempre el contrario", () => {
    expect(otroModo("testnet")).toBe("mainnet");
    expect(otroModo("mainnet")).toBe("testnet");
  });
});

describe("la guarda del cambio de modo, en un solo lugar", () => {
  beforeEach(() => {
    h.red = "testnet";
    h.cambios = [];
    h.destinos = [];
    h.cambia = true;
    h.tipo = "sin";
    setLang("es");
    history.replaceState(null, "", "/");
    localStorage.clear();
    app.frozen = null;
    app.drawn = null;
    marcarSellandoAhora(false);
    document.body.innerHTML = "";
    sessionStorage.clear();
  });

  it("con un sorteo sellado esperando su número no se cambia de modo", () => {
    app.frozen = { names: ["Ana", "Beto"] } as unknown as typeof app.frozen;
    expect(puedeCambiarDeModo()).toBe(false);
    expect(pasarAModo("mainnet")).toBe(false);
    expect(h.cambios).toEqual([]);
  });

  it("mientras se sella tampoco, aunque el sello todavía no haya entrado: la hoja lo dice con el botón apagado", () => {
    marcarSellandoAhora(true);
    expect(puedeCambiarDeModo()).toBe(false);
    expect(pasarAModo("mainnet")).toBe(false);
    expect(h.cambios).toEqual([]);
    abrirHojaDeModo();
    const boton = document.querySelector<HTMLButtonElement>(".modo-card .modo-cambiar");
    expect(boton?.disabled).toBe(true);
    expect(document.querySelector<HTMLButtonElement>(".modo-card .modo-cupon")?.disabled).toBe(true);
    expect(document.querySelector(".modo-bloqueo")?.textContent).toBe(T.es.modeSwitchBlocked);
    // Y si el botón se tocara igual (el foco, un lector de pantalla), la guarda no deja pasar.
    boton?.dispatchEvent(new Event("click"));
    expect(h.cambios).toEqual([]);
  });

  it("terminado el sello o ya sorteado, se cambia", () => {
    marcarSellandoAhora(true);
    marcarSellandoAhora(false);
    expect(pasarAModo("mainnet")).toBe(true);
    app.frozen = { names: ["Ana", "Beto"] } as unknown as typeof app.frozen;
    app.drawn = { winners: [0] } as unknown as typeof app.drawn;
    expect(pasarAModo("testnet")).toBe(true);
    expect(h.cambios).toEqual(["mainnet", "testnet"]);
  });

  it("en Prueba ofrece Tengo un cupón: pasa a Oficial y deja pedido el campo del cupón", () => {
    abrirHojaDeModo();
    const cupon = document.querySelector<HTMLButtonElement>(".modo-card .modo-cupon");
    expect(cupon?.textContent).toBe(T.es.modeHaveCoupon);
    expect(T.en.modeHaveCoupon).toBe("I have a coupon");
    cupon?.click();
    expect(h.cambios).toEqual(["mainnet"]);
    expect(h.destinos).toEqual(["sortear"]);
    expect(sessionStorage.getItem(CLAVE_PASO_CUPON)).toBe("1");
    expect(sessionStorage.getItem(MARCA_INGRESAR)).toBe("1");
  });

  it("Tengo un cupón conserva uno bien formado que ya venía en la dirección", () => {
    history.replaceState(null, "", "/?red=prueba#cupon=K7M29QXA4HTR");
    abrirHojaDeModo();
    document.querySelector<HTMLButtonElement>(".modo-card .modo-cupon")?.click();
    expect(h.cambios).toEqual(["mainnet"]);
    // Sin destino forzado, changeMode conserva el fragmento y Oficial lee el cupón como siempre.
    expect(h.destinos).toEqual([undefined]);
    expect(sessionStorage.getItem(CLAVE_PASO_CUPON)).toBe("1");
    // La puerta de #sortear no corresponde a esta dirección: el enlace del cupón ya tiene su propia entrada.
    expect(sessionStorage.getItem(MARCA_INGRESAR)).toBeNull();
  });

  it("con una cuenta de Oficial para retomar, el cupón no deja una marca de ingresar", () => {
    saveSessionKind("google", "mainnet");
    abrirHojaDeModo();
    document.querySelector<HTMLButtonElement>(".modo-card .modo-cupon")?.click();
    expect(h.destinos).toEqual(["sortear"]);
    expect(sessionStorage.getItem(CLAVE_PASO_CUPON)).toBe("1");
    expect(sessionStorage.getItem(MARCA_INGRESAR)).toBeNull();
  });

  it("volver a Prueba limpia un campo del cupón que no se llegó a usar", () => {
    sessionStorage.setItem(CLAVE_PASO_CUPON, "1");
    expect(pasarAModo("testnet")).toBe(true);
    expect(sessionStorage.getItem(CLAVE_PASO_CUPON)).toBeNull();
  });

  it("sin cuenta en el otro modo, un cambio que recarga abre #sortear y deja la marca de ingresar", () => {
    expect(pasarAModo("mainnet")).toBe(true);
    expect(h.destinos).toEqual(["sortear"]);
    expect(sessionStorage.getItem(MARCA_INGRESAR)).toBe("1");
  });

  it.each([
    ["sitio", "mainnet", true],
    ["sitio", "testnet", true],
    ["propia", "mainnet", false],
    ["propia", "testnet", false],
    ["prueba", "mainnet", true],
    ["prueba", "testnet", false],
  ] as const)("con una cuenta %s al pasar a %s, la marca de ingresar es %s", (tipo, target, esperada) => {
    h.tipo = tipo;
    h.red = target === "mainnet" ? "testnet" : "mainnet";
    expect(pasarAModo(target)).toBe(true);
    expect(sessionStorage.getItem(MARCA_INGRESAR)).toBe(esperada ? "1" : null);
  });

  it("con cuenta en el otro modo no pide entrar de nuevo ni cambia el destino", () => {
    saveSessionKind("google", "mainnet");
    expect(pasarAModo("mainnet")).toBe(true);
    expect(h.destinos).toEqual([undefined]);
    expect(sessionStorage.getItem(MARCA_INGRESAR)).toBeNull();
  });

  it("si el cambio no recarga, no deja la marca de ingresar", () => {
    h.cambia = false;
    expect(pasarAModo("mainnet")).toBe(false);
    expect(sessionStorage.getItem(MARCA_INGRESAR)).toBeNull();
  });

  it.each([
    ["es", "testnet", "En Oficial entrás de nuevo. Tu cuenta de Prueba te espera."],
    ["es", "mainnet", "En Prueba entrás de nuevo. Tu cuenta de Oficial te espera."],
    ["en", "testnet", "In Live you sign in again. Your Test account will be waiting."],
    ["en", "mainnet", "In Test you sign in again. Your Live account will be waiting."],
  ] as const)("la hoja avisa la cuenta del otro modo en %s desde %s", (lang, red, texto) => {
    h.tipo = "sitio";
    h.red = red;
    setLang(lang);
    abrirHojaDeModo();
    expect(document.querySelector(".modo-cuenta")?.textContent).toBe(texto);
  });

  it("con una billetera que en Oficial no se ofrece, la hoja dice que allá se entra de nuevo, y al pasar se pide entrar", () => {
    h.tipo = "propia";
    h.billetera = "Albedo";
    try {
      abrirHojaDeModo();
      expect(document.querySelector(".modo-cuenta")?.textContent).toBe("En Oficial entrás de nuevo. Tu cuenta de Prueba te espera.");
      expect(pasarAModo("mainnet")).toBe(true);
      expect([h.destinos, sessionStorage.getItem(MARCA_INGRESAR)]).toEqual([["sortear"], "1"]);
      // Con una cuenta guardada allá, esa la espera.
      sessionStorage.clear();
      saveSessionKind("google", "mainnet");
      expect(pasarAModo("mainnet")).toBe(true);
      expect(sessionStorage.getItem(MARCA_INGRESAR)).toBeNull();
    } finally {
      h.billetera = "Varial";
    }
  });

  it("con una billetera propia no avisa de otra cuenta en ninguno de los dos sentidos", () => {
    h.tipo = "propia";
    for (const red of ["testnet", "mainnet"] as const) {
      h.red = red;
      abrirHojaDeModo();
      expect(document.querySelector(".modo-cuenta")).toBeNull();
    }
  });

  it.each([
    ["es", "La Cuenta de prueba es solo de Prueba. En Oficial entrás con Google."],
    ["en", "The test account only works in Test. In Live, sign in with Google."],
  ] as const)("con la Cuenta de prueba explica cómo entrar en Oficial en %s", (lang, texto) => {
    h.tipo = "prueba";
    h.red = "testnet";
    setLang(lang);
    abrirHojaDeModo();
    expect(document.querySelector(".modo-cuenta")?.textContent).toBe(texto);
  });

  it("la hoja no habla de otra cuenta si todavía no hay una abierta", () => {
    abrirHojaDeModo();
    expect(document.querySelector(".modo-cuenta")).toBeNull();
  });

  it("en Oficial no ofrece otra vez la acción del cupón", () => {
    h.red = "mainnet";
    abrirHojaDeModo();
    expect(document.querySelector(".modo-card .modo-cupon")).toBeNull();
  });
});

describe("lo que dice de Oficial la hoja, con el regalo", () => {
  /** El párrafo de Oficial en la hoja: la primera opción es la de la red principal. */
  const deOficial = (): string => document.querySelectorAll(".modo-card .modo-opcion p")[0]?.textContent ?? "";
  const esperar = (): Promise<void> => new Promise((r) => setTimeout(r, 0));
  /** La primera vez el módulo de los precios se baja entero: puede tardar más que la espera de siempre. */
  const ESPERA = { timeout: 5_000 };
  // El módulo de los precios, ya bajado: la hoja lo pide aparte y así ninguna prueba espera su primera carga.
  beforeAll(async () => {
    const m = await import("../stellar/alta-oferta");
    expect(typeof m.regaloAbierto).toBe("function");
  });
  /** Abre la hoja y espera a que el regalo se haya preguntado y contestado (el módulo se baja aparte). */
  const abrirYEsperar = async (): Promise<void> => {
    const antes = regalo.preguntas;
    abrirHojaDeModo();
    await vi.waitFor(() => expect(regalo.preguntas).toBeGreaterThan(antes), ESPERA);
    await esperar();
  };

  it("si el servicio cuenta eventos, la hoja también, sin cambiar las palabras de Prueba", async () => {
    regalo.n = 3;
    regalo.porEvento = true;
    try {
      abrirHojaDeModo();
      await vi.waitFor(() => expect(deOficial()).toBe("Para los sorteos que cuentan. Organizás 3 eventos gratis."), ESPERA);
      expect(T.es.modeOfficialBodyRegalo).toContain("sorteos");
    } finally {
      regalo.porEvento = null;
    }
  });

  it("contando eventos y con los gratis de cada mes, también dice que son por mes y mientras haya lugar", async () => {
    regalo.n = 5;
    regalo.porEvento = true;
    vi.stubEnv("VITE_GRATIS_MES", "1");
    vi.stubEnv("VITE_GRATIS_MES_SORTEOS", "5");
    try {
      abrirHojaDeModo();
      await vi.waitFor(() => expect(deOficial()).toBe("Para los sorteos que cuentan. Organizás 5 eventos gratis cada mes, mientras haya lugar."), ESPERA);
      setLang("en");
      abrirHojaDeModo();
      await vi.waitFor(() => expect(deOficial()).toBe("For the draws that count. Run 5 events for free every month, while there's room."), ESPERA);
    } finally {
      vi.unstubAllEnvs();
      setLang("es");
      regalo.n = 0;
      regalo.porEvento = null;
    }
  });

  it("con el regalo abierto, dice que se organizan esos sorteos gratis, con el número del servidor", async () => {
    regalo.n = 3;
    abrirHojaDeModo();
    await vi.waitFor(() => expect(deOficial()).toBe("Para los sorteos que cuentan. Organizás 3 gratis."), ESPERA);
    regalo.n = 0;
  });

  it("en inglés", async () => {
    regalo.n = 3;
    setLang("en");
    abrirHojaDeModo();
    await vi.waitFor(() => expect(deOficial()).toBe("For the draws that count. Run 3 for free."), ESPERA);
    setLang("es");
    regalo.n = 0;
  });

  it("con el regalo en 0 (o sin el campo, el servicio de antes), lo de siempre", async () => {
    regalo.n = 0;
    await abrirYEsperar();
    expect(deOficial()).toBe(T.es.modeOfficialBody);
  });
});

describe("Practicar en Prueba, de un toque", () => {
  beforeEach(() => {
    h.red = "mainnet";
    h.cambios = [];
    h.destinos = [];
    h.cambia = true;
    h.tipo = "sin";
    app.frozen = null;
    app.drawn = null;
    marcarSellandoAhora(false);
    sessionStorage.clear();
    localStorage.clear();
  });

  it("pasa a Prueba con la herramienta abierta y deja la marca de entrar con la cuenta de prueba", () => {
    expect(practicarEnPrueba()).toBe(true);
    expect(h.cambios).toEqual(["testnet"]);
    expect(h.destinos).toEqual(["sortear"]);
    expect(sessionStorage.getItem(MARCA_PRACTICAR)).toBe("1");
  });

  it("no pide la ventana de entrar: la página de Prueba entra sola", () => {
    practicarEnPrueba();
    expect(sessionStorage.getItem(MARCA_INGRESAR)).toBeNull();
  });

  it("limpia un campo del cupón que no se llegó a usar", () => {
    sessionStorage.setItem(CLAVE_PASO_CUPON, "1");
    practicarEnPrueba();
    expect(sessionStorage.getItem(CLAVE_PASO_CUPON)).toBeNull();
  });

  it("con un sorteo sellado esperando su número no hace nada ni deja la marca", () => {
    app.frozen = { names: ["Ana", "Beto"] } as unknown as typeof app.frozen;
    expect(practicarEnPrueba()).toBe(false);
    expect(h.cambios).toEqual([]);
    expect(sessionStorage.getItem(MARCA_PRACTICAR)).toBeNull();
  });

  it("si el cambio no recarga, no deja la marca", () => {
    h.cambia = false;
    expect(practicarEnPrueba()).toBe(false);
    expect(sessionStorage.getItem(MARCA_PRACTICAR)).toBeNull();
  });
});

describe("con el ingreso propio (#557)", () => {
  it("la sesión propia, sin billetera, es una cuenta del sitio: la hoja avisa que cada modo retoma la suya", () => {
    vi.stubEnv("VITE_INGRESO_PROPIO", "1");
    try {
      mirarLaSesionCon(() => ({ label: "Tinkazo", address: `tk:${"a".repeat(64)}` }));
      h.tipo = "sin";
      h.red = "mainnet";
      setLang("es");
      abrirHojaDeModo();
      expect(document.querySelector(".modo-cuenta")?.textContent).toBe("En Prueba entrás de nuevo. Tu cuenta de Oficial te espera.");
    } finally {
      vi.unstubAllEnvs();
      mirarLaSesionCon(() => null);
    }
  });

  it("con solo la sesión propia guardada en Oficial, pasar a Oficial no pide entrar de nuevo ni cambia el destino", () => {
    vi.stubEnv("VITE_INGRESO_PROPIO", "1");
    vi.stubEnv("VITE_LLAVE", "1");
    try {
      localStorage.clear();
      sessionStorage.clear();
      Object.assign(h, { red: "testnet", tipo: "sin", cambios: [], destinos: [], cambia: true });
      app.frozen = null;
      app.drawn = null;
      const sesion = { sesion: "tk1.Y2FyZ2E.bWFj", vence: Date.now() + 20 * 86_400_000, sujeto: "a".repeat(64), google: Date.now(), acepto: Date.now(), nombre: "Ana", foto: "", correo: "ana@example.org" };
      localStorage.setItem("tinkazo.ingreso.sesion.mainnet", JSON.stringify(sesion));
      expect(pasarAModo("mainnet")).toBe(true);
      expect(h.destinos).toEqual([undefined]);
      expect(sessionStorage.getItem(MARCA_INGRESAR)).toBeNull();
    } finally {
      vi.unstubAllEnvs();
      localStorage.clear();
    }
  });
});

describe("la hoja se queda con el teclado", () => {
  it("el Tab da la vuelta adentro, también al revés, y no cae en lo que tapa", () => {
    document.body.innerHTML = `<button id="de-atras">Sortear</button>`;
    abrirHojaDeModo();
    const botones = [...document.querySelectorAll<HTMLButtonElement>(".modo-card button:not([disabled])")], ultimo = botones[botones.length - 1];
    const tab = (shiftKey = false): boolean => !(document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", shiftKey, bubbles: true, cancelable: true }));
    expect(botones.length).toBeGreaterThan(1);
    ultimo?.focus();
    expect(tab(), "del último al primero").toBe(true);
    expect(document.activeElement).toBe(botones[0]);
    expect(tab(true), "del primero al último").toBe(true);
    expect(document.activeElement).toBe(ultimo);
    document.getElementById("de-atras")?.focus();
    expect(tab(), "si el foco se fue afuera, vuelve").toBe(true);
    expect(document.activeElement).toBe(botones[0]);
    // En el medio lo mueve el navegador.
    if (botones.length > 2) {
      botones[1]?.focus();
      expect(tab()).toBe(false);
    }
  });
});
