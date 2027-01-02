// @vitest-environment jsdom
/** Recorre las pantallas del celular con sala, sesión, reloj y visibilidad falsos. */

import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getLang, setLang, texto, usarTextos } from "../idioma";
import {
  montarCelular,
  type DepsDelCelular,
  type EstadoPropio,
  type EstadoPublico,
  type FallaDeEntrada,
  type MotivoDeAlta,
} from "./celular";
import { depsDeDemostracion } from "./demostracion";
import * as despues from "./despues";
import { campanaDeEjemplo } from "./ejemplo";
import { claveDeMemoria, guardarMemoria } from "./memoria";
import { TEXTOS_CAMPANA } from "./textos";

/** Abrir en el navegador, con un navegador de una app de Android de mentira que anota a dónde fue. */
const afuera = vi.hoisted(() => ({ idas: [] as string[] }));
vi.mock("../ui/abrir-afuera", async (orig) => ({
  ...(await orig<typeof import("../ui/abrir-afuera")>()),
  entornoDelNavegador: () => ({
    ua: "Mozilla/5.0 (Linux; Android 14; SM-A546E; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/125.0.0.0 Mobile Safari/537.36 Instagram 330.0.0.40.92 Android",
    ir: (enlace: string) => void afuera.idas.push(enlace),
    copiar: async () => true,
    seFue: async () => true,
  }),
}));

const html = readFileSync("participar.html", "utf8");
const main = /<main[\s\S]*<\/main>/.exec(html)?.[0] ?? "";
const AHORA = Date.UTC(2026, 10, 21, 18);
const CUENTA = `G${"A".repeat(55)}`;
const OTRA_CUENTA = `G${"B".repeat(55)}`;
const SESION = { cuenta: CUENTA, nombre: "Ana P." };
usarTextos(TEXTOS_CAMPANA);

function almacen(): Storage {
  const valores = new Map<string, string>();
  return {
    get length() {
      return valores.size;
    },
    clear: () => valores.clear(),
    getItem: (clave) => valores.get(clave) ?? null,
    key: (indice) => [...valores.keys()][indice] ?? null,
    removeItem: (clave) => valores.delete(clave),
    setItem: (clave, valor) => void valores.set(clave, valor),
  };
}

function publico(fase: EstadoPublico["fase"] = "abierta"): EstadoPublico {
  return { fase, total: 37, cierraMs: campanaDeEjemplo(AHORA).cierraMs, pase: "vale" };
}

function propio(fase: EstadoPropio["fase"] = "abierta"): EstadoPropio {
  return { fase, total: 37, cierraMs: campanaDeEjemplo(AHORA).cierraMs, anotada: true };
}

async function asentar(): Promise<void> {
  for (let vuelta = 0; vuelta < 10; vuelta += 1) await Promise.resolve();
}

interface Mundo {
  raiz: HTMLElement;
  deps: DepsDelCelular;
  memoria: Storage;
  vibrar: ReturnType<typeof vi.fn>;
  disparar: (ms: number) => Promise<void>;
  volver: () => Promise<void>;
  ponerVisible: (valor: boolean) => void;
}

async function preparar(cambios: Partial<DepsDelCelular> = {}): Promise<Mundo> {
  document.body.innerHTML = main;
  setLang("es");
  const raiz = document.querySelector<HTMLElement>(".cmp") as HTMLElement;
  const campana = campanaDeEjemplo(AHORA);
  const memoria = almacen();
  const callbacks = new Map<number, () => void>();
  let visible = true;
  let alVolver: () => void = () => undefined;
  const vibrar = vi.fn();
  const deps: DepsDelCelular = {
    tx: texto,
    idioma: getLang,
    campana,
    enApp: false,
    ahora: () => AHORA,
    publico: async () => publico(),
    sesion: async () => null,
    entrar: async () => SESION,
    anotar: async () => ({ ok: true, ya: false }),
    yo: async () => ({ ...propio(), anotada: false }),
    resultado: async () => ({ ganadoras: [CUENTA], comprobante: "/verificar.html?demo=1" }),
    recibir: () => undefined,
    salir: async () => undefined,
    costoDelRetiro: () => "0,50",
    enlace: () => "https://tinkazo.app/participar.html?demo=campana",
    cada: (f, ms) => {
      callbacks.set(ms, f);
      return () => {
        if (callbacks.get(ms) === f) callbacks.delete(ms);
      };
    },
    visible: () => visible,
    alVolver: (f) => {
      alVolver = f;
      return () => undefined;
    },
    vibrar,
    movimientoReducido: () => false,
    memoria,
    sala: campana.evento,
    // Las pantallas de después ya bajadas: estas pruebas miran las pantallas, no la descarga (la mira celular-despues.test.ts).
    bajarDespues: () => despues,
    ...cambios,
  };
  montarCelular(raiz, deps);
  await asentar();
  return {
    raiz,
    deps,
    memoria,
    vibrar,
    disparar: async (ms) => {
      callbacks.get(ms)?.();
      await asentar();
    },
    volver: async () => {
      alVolver();
      await asentar();
    },
    ponerVisible: (valor) => {
      visible = valor;
    },
  };
}

function principalesVisibles(raiz: HTMLElement): Element[] {
  return [...raiz.querySelectorAll(".primary")].filter((elemento) => elemento.closest("[hidden]") === null);
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(AHORA);
});

afterEach(async () => {
  // Lo que la página baja con import() y termina tarde corre acá, con la página y el reloj falso todavía puestos.
  await vi.dynamicImportSettled();
  vi.restoreAllMocks();
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

describe("las pantallas públicas y la entrada", () => {
  it("sin memoria ni sesión abre P1 con sus datos y una sola acción principal", async () => {
    const mundo = await preparar();
    expect(mundo.raiz.querySelector("h1")?.textContent).toBe("Sorteo de Alcancía Andina");
    expect(mundo.raiz.querySelector(".cmp-premio-texto")?.textContent).toBe("40 dólares digitales");
    expect(mundo.raiz.querySelector(".cmp-contador")?.textContent).toBe("37 personas ya se anotaron");
    expect(principalesVisibles(mundo.raiz)).toHaveLength(1);
    expect(principalesVisibles(mundo.raiz)[0]?.textContent).toBe("Entrar con Google");
  });

  it("en una app P1 ofrece Abrir en el navegador y no muestra la entrada con Google", async () => {
    const mundo = await preparar({ enApp: true, enlace: () => "https://tinkazo.app/participar.html?c=feria-23&s=AbCd1234#clave_de_22_letras_ab" });
    expect(mundo.raiz.querySelector(".cmp-en-app")?.textContent).toContain("Para entrar con Google");
    expect(principalesVisibles(mundo.raiz)).toHaveLength(1);
    expect(principalesVisibles(mundo.raiz)[0]?.textContent).toBe("Abrir en el navegador");
    expect(mundo.raiz.textContent).not.toContain("cpEntrar");
    // El dibujo baja aparte: con el reloj de mentira, `waitFor` da sus vueltas sin que pase el tiempo y no lo esperaba.
    await vi.dynamicImportSettled();
    await vi.waitFor(() => expect(principalesVisibles(mundo.raiz)[0]?.querySelector("svg")).not.toBeNull());
    (principalesVisibles(mundo.raiz)[0] as HTMLButtonElement | undefined)?.click();
    expect(afuera.idas).toHaveLength(1);
    const enlace = "https://tinkazo.app/participar.html?c=feria-23&s=AbCd1234#clave_de_22_letras_ab";
    expect(afuera.idas[0]).toBe(
      `intent://tinkazo.app/participar.html?c=feria-23&s=AbCd1234#clave_de_22_letras_ab#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=${encodeURIComponent(enlace)};end`,
    );
  });

  it("la misma dirección abierta en el navegador con el pase ya vencido pide sola escanear el QR otra vez, sin ningún botón", async () => {
    // Lo que pasa después de Abrir en el navegador si el pase venció en el camino: la página nueva no tiene memoria ni sesión, consulta
    // la sala con el pase del enlace y, como ya cambió, lo pide de nuevo.
    const publicos: number[] = [];
    const mundo = await preparar({
      publico: async () => {
        publicos.push(1);
        return { ...publico(), pase: "vencido" };
      },
    });
    expect(publicos.length).toBeGreaterThan(0);
    expect(mundo.raiz.querySelector("#cmp-estado")?.textContent).toBe(TEXTOS_CAMPANA.es.cpPaseVencido);
    expect(mundo.raiz.querySelector("#cmp-estado button")).toBeNull();
    expect(mundo.raiz.textContent).not.toContain("Abrir en el navegador");
  });

  it.each([
    ["lista", "cpAbre"],
    ["cerrada", "cpCerro"],
    ["sorteada", "cpSorteado"],
  ] as const)("la fase %s tiene su pantalla pública", async (fase, clave) => {
    const mundo = await preparar({ publico: async () => publico(fase) });
    const visible = mundo.raiz.querySelector("#cmp-estado")?.textContent ?? "";
    if (fase === "lista") {
      expect(visible).toContain("La inscripción abre el 21 de noviembre a las");
      expect(visible).not.toMatch(/\{\w+\}/u);
    } else {
      expect(visible).toContain(TEXTOS_CAMPANA.es[clave]);
    }
    // Nadie queda sin salida: ya sorteado lleva a cómo se eligió, y antes, a ver cómo funciona.
    const salida = mundo.raiz.querySelector<HTMLAnchorElement>("#cmp-estado a.primary");
    expect(salida?.getAttribute("href")).toBe(fase === "sorteada" ? "/verificar.html?demo=1" : "/como-funciona.html");
  });

  it("un pase vencido sin memoria no deja ningún botón", async () => {
    const mundo = await preparar({ publico: async () => ({ ...publico(), pase: "vencido" }) });
    expect(mundo.raiz.querySelector("#cmp-estado")?.textContent).toBe(TEXTOS_CAMPANA.es.cpPaseVencido);
    expect(mundo.raiz.querySelector("#cmp-estado button")).toBeNull();
  });

  it("Entrar queda ocupado, avisa a los seis segundos y abre Hola con el nombre", async () => {
    const mundo = await preparar();
    const boton = mundo.raiz.querySelector<HTMLButtonElement>("#cmp-saber .primary");
    boton?.click();
    expect(boton?.textContent).toBe("Entrando…");
    vi.advanceTimersByTime(6000);
    expect(mundo.raiz.querySelector<HTMLElement>(".cmp-vuelve")?.hidden).toBe(false);
    await asentar();
    expect(mundo.raiz.querySelector("#cmp-hola h1")?.textContent).toBe("Hola, Ana P.");
  });

  it.each([
    ["ventana", "cpErrVentana"],
    ["cerrada", "cpErrCerrada"],
    ["google", "cpErrGoogle"],
    ["cuentas", "cpErrCuentas"],
  ] as const)("la falla de entrada %s recupera el botón y explica el motivo", async (motivo: FallaDeEntrada, clave) => {
    const mundo = await preparar({ entrar: () => Promise.reject(new Error(motivo)) });
    const boton = mundo.raiz.querySelector<HTMLButtonElement>("#cmp-saber .primary");
    boton?.click();
    await asentar();
    expect(boton?.disabled).toBe(false);
    expect(mundo.raiz.querySelector(".cmp-error")?.textContent).toBe(TEXTOS_CAMPANA.es[clave]);
  });
});

describe("anotarse y esperar", () => {
  it("Acepto pasa el nombre y abre P3 con un solo festejo chico", async () => {
    const anotar = vi.fn(async (
      _nombre: string | null,
      _alReintentar: (motivo: "mucha" | "creando") => void,
    ) => ({ ok: true as const, ya: false }));
    const mundo = await preparar({ sesion: async () => SESION, anotar });
    mundo.raiz.querySelector<HTMLButtonElement>("#cmp-hola .primary")?.click();
    await asentar();
    expect(anotar.mock.calls[0]?.[0]).toBe("Ana P.");
    expect(mundo.raiz.querySelector("#cmp-adentro h1")?.textContent).toBe("Ya estás adentro");
    expect(mundo.vibrar).toHaveBeenCalledWith([60]);
    expect(mundo.raiz.querySelectorAll(".cmp-tilde")).toHaveLength(1);
    expect(mundo.raiz.querySelector("#cmp-adentro .cmp-izq > .cmp-marca.cmp-tilde")).not.toBeNull();
    expect(mundo.raiz.querySelector(".cmp-festejo .cmp-tilde")).toBeNull();
  });

  it("si ya estaba anotada usa el otro título y no festeja", async () => {
    const mundo = await preparar({
      sesion: async () => SESION,
      anotar: async () => ({ ok: true, ya: true }),
    });
    mundo.raiz.querySelector<HTMLButtonElement>("#cmp-hola .primary")?.click();
    await asentar();
    expect(mundo.raiz.querySelector("#cmp-adentro h1")?.textContent).toBe("Ya estabas en la lista");
    expect(mundo.vibrar).not.toHaveBeenCalled();
    expect(mundo.raiz.querySelector(".cmp-festejo")).toBeNull();
  });

  it("muestra los reintentos y después el error final sin salir de P2", async () => {
    let avisar: ((motivo: "mucha" | "creando") => void) | undefined;
    let resolver: ((resultado: { ok: false; motivo: MotivoDeAlta }) => void) | undefined;
    const mundo = await preparar({
      sesion: async () => SESION,
      anotar: (_nombre, alReintentar) => new Promise<{ ok: false; motivo: MotivoDeAlta }>((resolve) => {
        avisar = alReintentar;
        resolver = resolve;
      }),
    });
    mundo.raiz.querySelector<HTMLButtonElement>("#cmp-hola .primary")?.click();
    await Promise.resolve();
    avisar?.("mucha");
    expect(mundo.raiz.querySelector("#cmp-hola .cmp-error")?.textContent).toBe(TEXTOS_CAMPANA.es.cpErrMucha);
    resolver?.({ ok: false, motivo: "wifi" });
    await asentar();
    expect(mundo.raiz.querySelector("#cmp-hola .cmp-error")?.textContent).toBe(TEXTOS_CAMPANA.es.cpErrWifi);
  });

  it.each([
    ["mucha", "cpErrMucha"],
    ["creando", "cpErrCreando"],
    ["wifi", "cpErrWifi"],
    ["espera", "cpErrEspera"],
    ["cuentas", "cpErrCuentas"],
    ["proveedor", "cpErrGoogle"],
    ["sesion", "cpErrSesion"],
    ["solo-google", "cpErrSoloGoogle"],
    ["red", "cpErrRed"],
    ["otro", "cpErrOtro"],
  ] as const)("el alta con motivo %s tiene su propia línea", async (motivo: MotivoDeAlta, clave) => {
    const mundo = await preparar({
      sesion: async () => SESION,
      anotar: async () => ({ ok: false, motivo }),
    });
    mundo.raiz.querySelector<HTMLButtonElement>("#cmp-hola .primary")?.click();
    await asentar();
    expect(mundo.raiz.querySelector("#cmp-hola .cmp-error")?.textContent).toBe(TEXTOS_CAMPANA.es[clave]);
  });

  it.each([
    ["llena", "cpErrLlena"],
    ["cerro", "cpCerro"],
    ["pase", "cpPaseVencido"],
  ] as const)("tras el rechazo %s pasa a su pantalla, sin el botón de anotarse y sin repetir el error", async (motivo, clave) => {
    const mundo = await preparar({
      sesion: async () => SESION,
      anotar: async () => ({ ok: false, motivo }),
    });
    mundo.raiz.querySelector<HTMLButtonElement>("#cmp-hola .primary")?.click();
    await asentar();
    expect(mundo.raiz.querySelector<HTMLElement>("#cmp-hola")?.hidden).toBe(true);
    expect(mundo.raiz.querySelector("#cmp-estado")?.textContent).toContain(TEXTOS_CAMPANA.es[clave]);
    expect(principalesVisibles(mundo.raiz).map((b) => b.getAttribute("href"))).toEqual(motivo === "pase" ? [] : ["/como-funciona.html"]);
  });

  it.each([["solo-google", "Usar otra cuenta"], ["sesion", "Entrar de nuevo"]] as const)(
    "tras el error %s el botón principal, %s, sale de la sesión y vuelve a la primera pantalla",
    async (motivo: MotivoDeAlta, dice) => {
      const salir = vi.fn(async () => undefined);
      const mundo = await preparar({
        sesion: async () => SESION,
        anotar: async () => ({ ok: false, motivo }),
        salir,
      });
      mundo.raiz.querySelector<HTMLButtonElement>("#cmp-hola .primary")?.click();
      await asentar();
      const principal = mundo.raiz.querySelector<HTMLButtonElement>("#cmp-hola .cmp-accion .primary");
      expect(principal?.textContent).toBe(dice);
      principal?.click();
      await asentar();
      expect(salir).toHaveBeenCalledOnce();
      expect(mundo.raiz.querySelector<HTMLElement>("#cmp-saber")?.hidden).toBe(false);
      expect(mundo.raiz.querySelector("#cmp-saber .primary")?.textContent).toBe("Entrar con Google");
    },
  );

  it("P3 pone el número de personas grande y las dos horas en dos columnas", async () => {
    const mundo = await preparar({ sesion: async () => SESION, yo: async () => propio() });
    const adentro = mundo.raiz.querySelector("#cmp-adentro") as HTMLElement;
    expect(adentro.querySelector(".cmp-izq .cmp-numero")?.textContent).toBe("37");
    expect(adentro.querySelector(".cmp-contador")?.textContent).toBe("37 personas en la lista");
    const celdas = adentro.querySelectorAll(".cmp-horas > .cmp-celda");
    expect(celdas).toHaveLength(2);
    expect(celdas[0]?.textContent).toMatch(/^Cierra a las \d\d:\d\d$/u);
    expect(celdas[1]?.textContent).toMatch(/^Sorteo a las \d\d:\d\d$/u);
    expect(adentro.querySelectorAll(".cmp-hora")).toHaveLength(2);
  });

  it("P3 dice de quién es el sorteo y qué se sortea, arriba de la tilde", async () => {
    const mundo = await preparar({ sesion: async () => SESION, yo: async () => propio() });
    const hero = mundo.raiz.querySelector("#cmp-adentro .cmp-izq") as HTMLElement;
    const rotulos = hero.querySelectorAll(".cmp-rotulos > .cmp-premio-etiqueta");
    expect(rotulos).toHaveLength(2);
    expect(rotulos[0]?.textContent).toBe("Sorteo de Alcancía Andina");
    expect(rotulos[1]?.textContent).toBe("40 dólares digitales");
    expect(hero.firstElementChild?.classList.contains("cmp-rotulos")).toBe(true);
    expect(hero.querySelectorAll("h1")).toHaveLength(1);
  });

  it("Acepto suma a quien se anota y a la 1 s trae el número de la sala", async () => {
    const mundo = await preparar({ sesion: async () => SESION });
    expect(mundo.raiz.querySelector("#cmp-hola")).not.toBeNull();
    mundo.raiz.querySelector<HTMLButtonElement>("#cmp-hola .primary")?.click();
    await asentar();
    expect(mundo.raiz.querySelector("#cmp-adentro .cmp-numero")?.textContent).toBe("38");
    mundo.deps.yo = async () => ({ ...propio(), total: 41 });
    vi.advanceTimersByTime(1000);
    await asentar();
    expect(mundo.raiz.querySelector("#cmp-adentro .cmp-numero")?.textContent).toBe("41");
  });

  it("si ya estaba en la lista Acepto no suma de más", async () => {
    const mundo = await preparar({
      sesion: async () => SESION,
      anotar: async () => ({ ok: true, ya: true }),
    });
    mundo.raiz.querySelector<HTMLButtonElement>("#cmp-hola .primary")?.click();
    await asentar();
    expect(mundo.raiz.querySelector("#cmp-adentro .cmp-numero")?.textContent).toBe("37");
  });

  it("Hola sin pedidos deja el saludo solo, sin un título vacío", async () => {
    const campana = { ...campanaDeEjemplo(AHORA), pasos: [] };
    const mundo = await preparar({ campana, sesion: async () => SESION });
    const hola = mundo.raiz.querySelector("#cmp-hola") as HTMLElement;
    expect(hola.querySelector(".cmp-hero h1")?.textContent).toBe("Hola, Ana P.");
    expect(hola.querySelector(".cmp-der")).toBeNull();
    expect(hola.querySelector("h2")).toBeNull();
    expect(principalesVisibles(mundo.raiz)[0]?.textContent).toBe("Acepto y me anoto");
  });

  it("P3 con una sola persona dice persona en singular", async () => {
    const mundo = await preparar({
      sesion: async () => SESION,
      yo: async () => ({ ...propio(), total: 1 }),
    });
    expect(mundo.raiz.querySelector("#cmp-adentro .cmp-contador")?.textContent).toBe("1 persona en la lista");
  });

  it("P3 es una espera sin acción principal, salvo la tarjeta de confirmar el correo (celular-confirmar.test.ts)", async () => {
    const mundo = await preparar({ sesion: async () => SESION, yo: async () => propio() });
    expect(mundo.raiz.querySelector<HTMLElement>("#cmp-adentro")?.hidden).toBe(false);
    expect(principalesVisibles(mundo.raiz)).toHaveLength(0);
  });

  it("P3 actualiza la única línea viva cuando cierra y cuando se sella", async () => {
    const mundo = await preparar({ sesion: async () => SESION, yo: async () => propio() });
    mundo.deps.yo = async () => propio("cerrada");
    await mundo.disparar(15_000);
    expect(mundo.raiz.querySelector("#cmp-fase")?.textContent).toBe(TEXTOS_CAMPANA.es.cpYaCerro);
    mundo.deps.yo = async () => propio("sellada");
    await mundo.disparar(15_000);
    expect(mundo.raiz.querySelector("#cmp-fase")?.textContent).toBe(TEXTOS_CAMPANA.es.cpSellada);
    expect(mundo.raiz.querySelectorAll("#cmp-adentro [aria-live]")).toHaveLength(1);
    expect(mundo.raiz.querySelector("#cmp-fase")?.getAttribute("aria-live")).toBe("polite");
  });
});

describe("el resultado y la salida", () => {
  it("una cuenta elegida abre P4 y el festejo grande no vuelve a correr al preguntar", async () => {
    const yo = vi.fn(async () => propio("sorteada"));
    const mundo = await preparar({ sesion: async () => SESION, yo });
    expect(mundo.raiz.querySelector("#cmp-estado h1")?.textContent).toBe("Ganaste");
    expect(principalesVisibles(mundo.raiz)[0]?.textContent).toBe("Recibir mi premio");
    expect(mundo.vibrar).toHaveBeenCalledTimes(1);
    await mundo.disparar(60_000);
    expect(yo).toHaveBeenCalledTimes(2);
    expect(mundo.vibrar).toHaveBeenCalledTimes(1);
  });

  it("otra cuenta elegida abre P5", async () => {
    const mundo = await preparar({
      sesion: async () => SESION,
      yo: async () => propio("sorteada"),
      resultado: async () => ({ ganadoras: [OTRA_CUENTA], comprobante: null }),
    });
    expect(mundo.raiz.querySelector("#cmp-estado h1")?.textContent).toBe("Salió otra persona.");
    expect(mundo.raiz.querySelector(".cmp-gano")).toBeNull();
    expect(principalesVisibles(mundo.raiz)).toHaveLength(0);
  });

  it("P5 con comprobante deja Ver cómo se eligió como el botón de abajo", async () => {
    const mundo = await preparar({
      sesion: async () => SESION,
      yo: async () => propio("sorteada"),
      resultado: async () => ({ ganadoras: [OTRA_CUENTA], comprobante: "/verificar.html?demo=1" }),
    });
    const boton = mundo.raiz.querySelector("#cmp-estado > .cmp-accion > .primary");
    expect(boton?.textContent).toBe("Ver cómo se eligió");
    expect(principalesVisibles(mundo.raiz)).toHaveLength(1);
  });

  it("P4 deja el título y el premio en el bloque de color y el botón en la barra de abajo", async () => {
    const mundo = await preparar({ sesion: async () => SESION, yo: async () => propio("sorteada") });
    const estado = mundo.raiz.querySelector("#cmp-estado") as HTMLElement;
    expect(estado.querySelector(".cmp-izq.cmp-hero h1")?.textContent).toBe("Ganaste");
    expect(estado.querySelector(".cmp-izq .cmp-premio-resultado")?.textContent).toBe("40 dólares digitales de Alcancía Andina");
    expect(estado.querySelector(":scope > .cmp-accion > .primary")?.textContent).toBe("Recibir mi premio");
    expect(estado.querySelectorAll(".cmp-festejo")).toHaveLength(1);
    expect(estado.querySelector(":scope > .cmp-festejo")).not.toBeNull();
    expect(estado.querySelector(".cmp-izq > .cmp-marca.cmp-tilde")).not.toBeNull();
  });

  it("el aviso posterior pinta la franja y vibra", async () => {
    const mundo = await preparar({ sesion: async () => SESION, yo: async () => propio("sorteada") });
    mundo.deps.yo = async () => ({ ...propio("sorteada"), avisado: true });
    await mundo.disparar(60_000);
    expect(mundo.raiz.querySelector(".cmp-cartel")?.textContent).toBe("Te esperan en el stand");
    expect(mundo.vibrar).toHaveBeenCalledWith([60, 40, 60]);
    const estado = mundo.raiz.querySelector("#cmp-estado") as HTMLElement;
    expect(estado.firstElementChild?.querySelector(".cmp-cartel")).not.toBeNull();
    expect(estado.querySelector(".cmp-izq > a.cmp-suave")?.textContent).toBe("Ver cómo se eligió");
  });

  it("si la sala contesta terminada, quien ganó sigue viendo Ganaste y el botón para recibir", async () => {
    const recibir = vi.fn();
    const mundo = await preparar({ sesion: async () => SESION, yo: async () => propio("sorteada"), recibir });
    mundo.deps.yo = async () => "terminada";
    await mundo.disparar(60_000);
    const estado = mundo.raiz.querySelector("#cmp-estado") as HTMLElement;
    expect(estado.querySelector("h1")?.textContent).toBe("Ganaste");
    expect(estado.textContent).not.toContain("Este sorteo ya terminó");
    expect(estado.querySelector(".cmp-izq .cmp-premio-resultado")?.textContent).toContain("40 dólares digitales");
    expect(estado.querySelector(".cmp-cartel")).toBeNull();
    expect(principalesVisibles(mundo.raiz)).toHaveLength(1);
    expect(principalesVisibles(mundo.raiz)[0]?.textContent).toBe("Recibir mi premio");
    expect(mundo.vibrar).toHaveBeenCalledTimes(1);
    principalesVisibles(mundo.raiz)[0]?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(recibir).toHaveBeenCalledOnce();
  });

  it("al volver con el recuerdo de haber ganado y la sala terminada, sigue Ganaste", async () => {
    const memoria = almacen();
    guardarMemoria(memoria, "evento-ejemplo", {
      cuenta: CUENTA,
      fase: "sorteada",
      resultado: "gano",
      comprobante: "/verificar.html?demo=1",
      guardado: AHORA,
    });
    const mundo = await preparar({ memoria, publico: async () => "terminada" });
    const estado = mundo.raiz.querySelector("#cmp-estado") as HTMLElement;
    expect(estado.querySelector("h1")?.textContent).toBe("Ganaste");
    expect(principalesVisibles(mundo.raiz)[0]?.textContent).toBe("Recibir mi premio");
    expect(estado.querySelector("a.cmp-suave")?.getAttribute("href")).toBe("/verificar.html?demo=1");
  });

  it("terminada sin resultado conocido dice dónde preguntar", async () => {
    const mundo = await preparar({ publico: async () => "terminada" });
    const estado = mundo.raiz.querySelector("#cmp-estado") as HTMLElement;
    expect(estado.querySelector("h1")?.textContent).toBe("Este sorteo ya terminó");
    expect(estado.querySelector(".cmp-rotulos")?.textContent).toBe("Sorteo de Alcancía Andina");
    expect(estado.textContent).toContain("Si te anotaste, preguntá en el stand cómo salió.");
    expect(principalesVisibles(mundo.raiz).map((b) => b.getAttribute("href"))).toEqual(["/como-funciona.html"]);
  });

  it("los avisos de la inscripción dicen de quién es el sorteo y, al cerrar, cuándo es", async () => {
    const cerrada = await preparar({ publico: async () => publico("cerrada") });
    const rotulos = cerrada.raiz.querySelectorAll("#cmp-estado .cmp-rotulos > .cmp-premio-etiqueta");
    expect(rotulos[0]?.textContent).toBe("Sorteo de Alcancía Andina");
    expect(rotulos[1]?.textContent).toMatch(/^Sorteo a las \d\d:\d\d$/u);
    const lista = await preparar({ publico: async () => publico("lista") });
    expect(lista.raiz.querySelectorAll("#cmp-estado .cmp-rotulos > .cmp-premio-etiqueta")).toHaveLength(1);
  });

  it("una salida por no estar en el evento abre P6 con su motivo", async () => {
    const mundo = await preparar({
      sesion: async () => SESION,
      yo: async () => ({ ...propio("sorteada"), quitada: "evento" }),
    });
    expect(mundo.raiz.querySelector("#cmp-estado")?.textContent).toContain("Quien organiza te sacó. Motivo:");
    expect(mundo.raiz.querySelector("#cmp-estado")?.textContent).toContain(TEXTOS_CAMPANA.es.cpMotivoEvento);
    expect(principalesVisibles(mundo.raiz)).toHaveLength(0);
  });

  it("terminada abre P7 y corta las consultas", async () => {
    const yo = vi.fn(async () => propio());
    const mundo = await preparar({ sesion: async () => SESION, yo });
    const terminada = vi.fn(async (): Promise<"terminada"> => "terminada");
    mundo.deps.yo = terminada;
    await mundo.disparar(15_000);
    expect(mundo.raiz.querySelector("#cmp-estado h1")?.textContent).toBe("Este sorteo ya terminó");
    expect(terminada).toHaveBeenCalledOnce();
    vi.advanceTimersByTime(120_000);
    await mundo.disparar(15_000);
    await mundo.disparar(60_000);
    expect(terminada).toHaveBeenCalledOnce();
  });
});

describe("visibilidad, memoria y accesibilidad", () => {
  it("escondida no pregunta y al volver pregunta enseguida", async () => {
    const publicoFalso = vi.fn(async () => publico());
    const mundo = await preparar({ publico: publicoFalso });
    const iniciales = publicoFalso.mock.calls.length;
    mundo.ponerVisible(false);
    await mundo.disparar(15_000);
    expect(publicoFalso).toHaveBeenCalledTimes(iniciales);
    mundo.ponerVisible(true);
    await mundo.volver();
    expect(publicoFalso).toHaveBeenCalledTimes(iniciales + 1);
  });

  it("con la misma cuenta en memoria y sesión abre lo que informa la sala", async () => {
    const memoria = almacen();
    guardarMemoria(memoria, "evento-ejemplo", {
      cuenta: CUENTA,
      fase: "abierta",
      resultado: null,
      comprobante: null,
      guardado: AHORA,
    });
    const mundo = await preparar({
      memoria,
      sesion: async () => SESION,
      yo: async () => propio("sellada"),
    });
    expect(mundo.raiz.querySelector("#cmp-fase")?.textContent).toBe(TEXTOS_CAMPANA.es.cpSellada);
  });

  it("quien ya está anotada y recarga no retoma la sesión del proveedor: la espera sigue con lo que recuerda", async () => {
    const memoria = almacen();
    guardarMemoria(memoria, "evento-ejemplo", {
      cuenta: CUENTA,
      fase: "abierta",
      resultado: null,
      comprobante: null,
      guardado: AHORA,
    });
    const sesion = vi.fn(async () => ({ cuenta: OTRA_CUENTA, nombre: "Beto" }));
    const yo = vi.fn(async () => propio("sellada"));
    const mundo = await preparar({ memoria, sesion, yo });
    // La comparación de cuentas se hace cuando haga falta (al tocar Entrar, al confirmar el correo o al ir a recibir), no en cada recarga.
    expect(sesion).not.toHaveBeenCalled();
    expect(yo).toHaveBeenCalled();
    expect(mundo.raiz.querySelector("#cmp-fase")?.textContent).toBe(TEXTOS_CAMPANA.es.cpSellada);
    expect(mundo.raiz.querySelector<HTMLElement>("#cmp-hola")?.hidden).toBe(true);
    expect(memoria.getItem(claveDeMemoria("evento-ejemplo"))).not.toBeNull();
  });

  it("con un recuerdo vencido la sesión sí se retoma, y con otra cuenta abre P2", async () => {
    const memoria = almacen();
    guardarMemoria(memoria, "evento-ejemplo", {
      cuenta: CUENTA,
      fase: "abierta",
      resultado: null,
      comprobante: null,
      guardado: AHORA - 8 * 24 * 3_600_000,
    });
    const mundo = await preparar({ memoria, sesion: async () => ({ cuenta: OTRA_CUENTA, nombre: "Beto" }) });
    expect(mundo.raiz.querySelector("#cmp-hola h1")?.textContent).toBe("Hola, Beto");
    expect(memoria.getItem(claveDeMemoria("evento-ejemplo"))).toBeNull();
  });

  it("No soy Ana cierra la sesión, borra la memoria y vuelve a P1", async () => {
    const salir = vi.fn(async () => undefined);
    const memoria = almacen();
    // Un recuerdo vencido: el celular lo descarta y retoma la sesión, como quien llega por primera vez.
    guardarMemoria(memoria, "evento-ejemplo", {
      cuenta: CUENTA,
      fase: "abierta",
      resultado: null,
      comprobante: null,
      guardado: AHORA - 8 * 24 * 3_600_000,
    });
    const mundo = await preparar({ memoria, sesion: async () => ({ cuenta: OTRA_CUENTA, nombre: "Ana P." }), salir });
    mundo.raiz.querySelector<HTMLButtonElement>("#cmp-hola .cmp-hero .cmp-otra-cuenta")?.click();
    await asentar();
    expect(salir).toHaveBeenCalledOnce();
    expect(memoria.getItem(claveDeMemoria("evento-ejemplo"))).toBeNull();
    expect(mundo.raiz.querySelector<HTMLElement>("#cmp-saber")?.hidden).toBe(false);
  });

  it("las reglas incluyen el costo solo cuando existe", async () => {
    const conCosto = await preparar();
    expect(conCosto.raiz.querySelector(".cmp-reglas")?.textContent).toContain("0,50");
    const sinCosto = await preparar({ costoDelRetiro: () => null });
    expect(sinCosto.raiz.querySelector(".cmp-reglas")?.textContent).not.toContain("0,50");
  });

  it("con movimiento reducido vibra pero no crea papelitos", async () => {
    const mundo = await preparar({ sesion: async () => SESION, movimientoReducido: () => true });
    mundo.raiz.querySelector<HTMLButtonElement>("#cmp-hola .primary")?.click();
    await asentar();
    expect(mundo.raiz.querySelectorAll(".cmp-papelito")).toHaveLength(0);
    expect(mundo.raiz.querySelector(".cmp-tilde")).not.toBeNull();
    expect(mundo.vibrar).toHaveBeenCalledWith([60]);
  });

  it("P1 de la demostración tiene treinta y dos palabras o menos fuera de las reglas", async () => {
    document.body.innerHTML = main;
    setLang("es");
    const campana = campanaDeEjemplo(AHORA);
    const deps = depsDeDemostracion({
      tx: texto,
      idioma: getLang,
      enApp: false,
      ahora: () => AHORA,
      cada: () => () => undefined,
      visible: () => true,
      alVolver: () => () => undefined,
      vibrar: () => undefined,
      movimientoReducido: () => false,
    }, campana, null);
    const raiz = document.querySelector<HTMLElement>(".cmp") as HTMLElement;
    montarCelular(raiz, deps);
    await asentar();
    const copia = raiz.querySelector<HTMLElement>("#cmp-saber")?.cloneNode(true) as HTMLElement;
    copia.querySelectorAll("details").forEach((detalle) => detalle.remove());
    const palabras = (copia.textContent ?? "").trim().split(/\s+/u).filter(Boolean);
    expect(palabras.length).toBeLessThanOrEqual(32);
  });

  it("ninguna pantalla pública expone el número interno de anotación", async () => {
    const campana = { ...campanaDeEjemplo(AHORA), promo: "123456" };
    const mundo = await preparar({ campana });
    expect(mundo.raiz.textContent).not.toContain("123456");
    expect(mundo.raiz.textContent).not.toContain(campana.evento);
  });
});

describe("la entrada con Google y los repintados", () => {
  /** Una entrada que queda abierta hasta que la prueba la resuelva o la rechace. */
  function entradaAbierta(): {
    entrar: () => Promise<typeof SESION>;
    fallar: (motivo: FallaDeEntrada) => void;
  } {
    let rechazar: (error: Error) => void = () => undefined;
    return {
      entrar: () => new Promise((_resolver, no) => {
        rechazar = no;
      }),
      fallar: (motivo) => rechazar(new Error(motivo)),
    };
  }

  const botonPrincipal = (raiz: HTMLElement): HTMLButtonElement | null =>
    raiz.querySelector<HTMLButtonElement>("#cmp-saber .primary");

  it("al volver a la pestaña con Google abierto, el botón sigue en Entrando y deshabilitado", async () => {
    const abierta = entradaAbierta();
    const mundo = await preparar({ entrar: abierta.entrar });
    botonPrincipal(mundo.raiz)?.click();
    await asentar();
    await mundo.volver();
    expect(botonPrincipal(mundo.raiz)?.textContent).toBe("Entrando…");
    expect(botonPrincipal(mundo.raiz)?.disabled).toBe(true);
  });

  it("el aviso de volver a la pestaña llega a los seis segundos aunque la pantalla se haya pintado de nuevo", async () => {
    const abierta = entradaAbierta();
    const mundo = await preparar({ entrar: abierta.entrar });
    botonPrincipal(mundo.raiz)?.click();
    await asentar();
    await mundo.volver();
    expect(mundo.raiz.querySelector<HTMLElement>(".cmp-vuelve")?.hidden).toBe(true);
    vi.advanceTimersByTime(6000);
    expect(mundo.raiz.querySelector<HTMLElement>(".cmp-vuelve")?.hidden).toBe(false);
  });

  it("si la entrada falla después de volver a la pestaña, el error aparece en la pantalla nueva", async () => {
    const abierta = entradaAbierta();
    const mundo = await preparar({ entrar: abierta.entrar });
    botonPrincipal(mundo.raiz)?.click();
    await asentar();
    await mundo.volver();
    abierta.fallar("google");
    await asentar();
    const error = mundo.raiz.querySelector<HTMLElement>("#cmp-saber .cmp-error");
    expect(error?.hidden).toBe(false);
    expect(error?.textContent).toBe(TEXTOS_CAMPANA.es.cpErrGoogle);
    expect(botonPrincipal(mundo.raiz)?.disabled).toBe(false);
    expect(botonPrincipal(mundo.raiz)?.textContent).toBe("Entrar con Google");
  });

  it("el error de una entrada fallida no se borra con la consulta siguiente", async () => {
    const abierta = entradaAbierta();
    const mundo = await preparar({ entrar: abierta.entrar });
    botonPrincipal(mundo.raiz)?.click();
    await asentar();
    abierta.fallar("cerrada");
    await asentar();
    await mundo.disparar(15_000);
    expect(mundo.raiz.querySelector("#cmp-saber .cmp-error")?.textContent).toBe(TEXTOS_CAMPANA.es.cpErrCerrada);
  });

  it("un toque nuevo en Entrar borra el error anterior de la pantalla", async () => {
    const mundo = await preparar({ entrar: () => Promise.reject(new Error("ventana")) });
    botonPrincipal(mundo.raiz)?.click();
    await asentar();
    expect(mundo.raiz.querySelector("#cmp-saber .cmp-error")?.textContent).toBe(TEXTOS_CAMPANA.es.cpErrVentana);
    mundo.deps.entrar = () => new Promise(() => undefined);
    botonPrincipal(mundo.raiz)?.click();
    await asentar();
    await mundo.disparar(15_000);
    expect(mundo.raiz.querySelector<HTMLElement>("#cmp-saber .cmp-error")?.hidden).toBe(true);
  });
});

describe("quien salió de la lista y vuelve sin recuerdo", () => {
  it("con la sesión abierta ve Saliste y su motivo, no el botón de anotarse", async () => {
    const mundo = await preparar({
      sesion: async () => SESION,
      yo: async () => ({ ...propio(), anotada: false, quitada: "repetida" }),
    });
    const texto = mundo.raiz.querySelector("#cmp-estado")?.textContent ?? "";
    expect(texto).toContain(TEXTOS_CAMPANA.es.cpSaliste);
    expect(texto).toContain(TEXTOS_CAMPANA.es.cpMotivoRepetida);
    expect(principalesVisibles(mundo.raiz)).toHaveLength(0);
  });

  it("quien no salió y no está anotada sigue viendo el botón de anotarse", async () => {
    const mundo = await preparar({
      sesion: async () => SESION,
      yo: async () => ({ ...propio(), anotada: false }),
    });
    expect(mundo.raiz.querySelector("#cmp-hola h1")?.textContent).toBe("Hola, Ana P.");
  });
});

describe("el nombre que llega tarde", () => {
  const SIN_NOMBRE = { cuenta: CUENTA, nombre: null };

  it("Hola sale sin nombre y se repinta con el saludo cuando llega, sin tocar Anotando", async () => {
    let llega: (nombre: string | null) => void = () => undefined;
    const nombreTardio = vi.fn(() => new Promise<string | null>((resolver) => {
      llega = resolver;
    }));
    const mundo = await preparar({ sesion: async () => SIN_NOMBRE, nombreTardio });
    expect(mundo.raiz.querySelector("#cmp-hola h1")?.textContent).toBe("Hola");
    llega("Ana P.");
    await asentar();
    expect(mundo.raiz.querySelector("#cmp-hola h1")?.textContent).toBe("Hola, Ana P.");
    expect(mundo.raiz.querySelector("#cmp-hola .cmp-apoyo")?.textContent).toBe(TEXTOS_CAMPANA.es.cpRevisamosNombre);
    expect(nombreTardio).toHaveBeenCalledTimes(1);
  });

  it("con Anotando en marcha y un error a la vista, el saludo nuevo no los apaga ni los borra", async () => {
    let llega: (nombre: string | null) => void = () => undefined;
    let reintentar: (motivo: "mucha" | "creando") => void = () => undefined;
    const anotar = vi.fn((_nombre: string | null, alReintentar: (motivo: "mucha" | "creando") => void) => new Promise<never>(() => {
      reintentar = alReintentar;
    }));
    const mundo = await preparar({
      sesion: async () => SIN_NOMBRE,
      anotar,
      nombreTardio: () => new Promise<string | null>((resolver) => {
        llega = resolver;
      }),
    });
    mundo.raiz.querySelector<HTMLButtonElement>("#cmp-hola .primary")?.click();
    await asentar();
    reintentar("mucha");
    await asentar();
    expect(mundo.raiz.querySelector<HTMLButtonElement>("#cmp-hola .primary")?.textContent).toBe(TEXTOS_CAMPANA.es.cpAnotando);
    llega("Ana P.");
    await asentar();
    const boton = mundo.raiz.querySelector<HTMLButtonElement>("#cmp-hola .primary");
    expect(mundo.raiz.querySelector("#cmp-hola h1")?.textContent).toBe("Hola, Ana P.");
    expect(boton?.textContent).toBe(TEXTOS_CAMPANA.es.cpAnotando);
    expect(boton?.disabled).toBe(true);
    expect(mundo.raiz.querySelector("#cmp-hola .cmp-error")?.textContent).toBe(TEXTOS_CAMPANA.es.cpErrMucha);
  });

  it("si el nombre llega cuando ya se está en la lista, no se repinta la espera ni se cambia de pantalla", async () => {
    let llega: (nombre: string | null) => void = () => undefined;
    const mundo = await preparar({
      sesion: async () => SIN_NOMBRE,
      nombreTardio: () => new Promise<string | null>((resolver) => {
        llega = resolver;
      }),
    });
    mundo.raiz.querySelector<HTMLButtonElement>("#cmp-hola .primary")?.click();
    await asentar();
    expect(mundo.raiz.querySelector("#cmp-adentro h1")?.textContent).toBe(TEXTOS_CAMPANA.es.cpAdentro);
    const titulo = mundo.raiz.querySelector("#cmp-adentro h1");
    llega("Ana P.");
    await asentar();
    expect(mundo.raiz.querySelector("#cmp-adentro h1")).toBe(titulo);
    expect(mundo.raiz.querySelector<HTMLElement>("#cmp-hola")?.hidden).toBe(true);
  });

  it("si la persona cambia de cuenta antes de que llegue, el nombre no se pinta", async () => {
    let llega: (nombre: string | null) => void = () => undefined;
    const mundo = await preparar({
      sesion: async () => SIN_NOMBRE,
      nombreTardio: () => new Promise<string | null>((resolver) => {
        llega = resolver;
      }),
    });
    mundo.raiz.querySelector<HTMLButtonElement>("#cmp-hola .cmp-otra-cuenta")?.click();
    await asentar();
    expect(mundo.raiz.querySelector<HTMLElement>("#cmp-hola")?.hidden).toBe(true);
    llega("Ana P.");
    await asentar();
    expect(mundo.raiz.querySelector<HTMLElement>("#cmp-hola")?.hidden).toBe(true);
  });

  it("si nunca llega, Hola queda como estaba", async () => {
    const mundo = await preparar({ sesion: async () => SIN_NOMBRE, nombreTardio: async () => null });
    expect(mundo.raiz.querySelector("#cmp-hola h1")?.textContent).toBe("Hola");
    expect(mundo.raiz.querySelector("#cmp-hola .cmp-apoyo")?.textContent).toBe(TEXTOS_CAMPANA.es.cpRevisamosSinNombre);
  });

  it("si la sesión ya trae el nombre no lo pide", async () => {
    const nombreTardio = vi.fn(async () => null);
    await preparar({ sesion: async () => SESION, nombreTardio });
    expect(nombreTardio).not.toHaveBeenCalled();
  });

  it("al entrar con Google sin nombre, también lo busca", async () => {
    const nombreTardio = vi.fn(async () => "Ana P.");
    const mundo = await preparar({ entrar: async () => SIN_NOMBRE, nombreTardio });
    mundo.raiz.querySelector<HTMLButtonElement>("#cmp-saber .primary")?.click();
    await asentar();
    expect(mundo.raiz.querySelector("#cmp-hola h1")?.textContent).toBe("Hola, Ana P.");
  });
});

describe("Entrando y Anotando con la ruedita", () => {
  it("Entrando lleva aria-busy mientras Google está abierto y lo pierde si falla", async () => {
    const mundo = await preparar({ entrar: () => Promise.reject(new Error("google")) });
    const boton = mundo.raiz.querySelector<HTMLButtonElement>("#cmp-saber .primary");
    boton?.click();
    expect(boton?.getAttribute("aria-busy")).toBe("true");
    expect(boton?.textContent).toBe("Entrando…");
    await asentar();
    expect(boton?.hasAttribute("aria-busy")).toBe(false);
    expect(boton?.disabled).toBe(false);
  });

  it("Anotando lleva aria-busy mientras la sala contesta", async () => {
    const mundo = await preparar({ sesion: async () => SESION, anotar: () => new Promise(() => undefined) });
    mundo.raiz.querySelector<HTMLButtonElement>("#cmp-hola .primary")?.click();
    await asentar();
    const boton = mundo.raiz.querySelector<HTMLButtonElement>("#cmp-hola .primary");
    expect(boton?.textContent).toBe(TEXTOS_CAMPANA.es.cpAnotando);
    expect(boton?.getAttribute("aria-busy")).toBe("true");
  });
});

describe("la espera quieta y viva", () => {
  const AL_DIA = "#cmp-adentro .cmp-al-dia";

  it("una respuesta igual no recrea la espera: el mismo nodo sigue y solo late la señal", async () => {
    const mundo = await preparar({ sesion: async () => SESION, yo: async () => propio() });
    const seccion = mundo.raiz.querySelector("#cmp-adentro") as HTMLElement;
    const titulo = seccion.querySelector("h1");
    const senal = seccion.querySelector(AL_DIA);
    const fase = seccion.querySelector("#cmp-fase");
    expect(senal).not.toBeNull();
    expect(senal?.classList.contains("cmp-late")).toBe(false);
    await mundo.disparar(15_000);
    expect(seccion.querySelector("h1")).toBe(titulo);
    expect(seccion.querySelector("#cmp-fase")).toBe(fase);
    expect(seccion.querySelector(AL_DIA)).toBe(senal);
    expect(senal?.classList.contains("cmp-late")).toBe(true);
  });

  it("otro número de personas cambia el número en su lugar y no repinta", async () => {
    const mundo = await preparar({ sesion: async () => SESION, yo: async () => propio() });
    const seccion = mundo.raiz.querySelector("#cmp-adentro") as HTMLElement;
    const titulo = seccion.querySelector("h1");
    mundo.deps.yo = async () => ({ ...propio(), total: 52 });
    await mundo.disparar(15_000);
    expect(seccion.querySelector(".cmp-numero")?.textContent).toBe("52");
    expect(seccion.querySelector("h1")).toBe(titulo);
    mundo.deps.yo = async () => ({ ...propio(), total: 52 });
    await mundo.disparar(15_000);
    expect(seccion.querySelector(".cmp-numero")?.textContent).toBe("52");
  });

  it("si cambia la fase se repinta y la línea de fase salta una vez", async () => {
    const mundo = await preparar({ sesion: async () => SESION, yo: async () => propio() });
    expect(mundo.raiz.querySelector("#cmp-fase")?.classList.contains("cmp-salta")).toBe(false);
    mundo.deps.yo = async () => propio("cerrada");
    await mundo.disparar(15_000);
    expect(mundo.raiz.querySelector("#cmp-fase")?.textContent).toBe(TEXTOS_CAMPANA.es.cpYaCerro);
    expect(mundo.raiz.querySelector("#cmp-fase")?.classList.contains("cmp-salta")).toBe(true);
    mundo.deps.yo = async () => propio("cerrada");
    await mundo.disparar(15_000);
    expect(mundo.raiz.querySelector("#cmp-fase")?.classList.contains("cmp-salta")).toBe(true);
  });

  it("si cambia la hora de cierre se repinta pero la línea de fase no salta", async () => {
    const mundo = await preparar({ sesion: async () => SESION, yo: async () => propio() });
    const cierre = propio().cierraMs + 15 * 60_000;
    mundo.deps.yo = async () => ({ ...propio(), cierraMs: cierre });
    await mundo.disparar(15_000);
    expect(mundo.raiz.querySelector("#cmp-fase")?.classList.contains("cmp-salta")).toBe(false);
  });

  it("la cadencia no cambia: una sola cuenta de 15 segundos y sin pedidos de más al responder", async () => {
    const yo = vi.fn(async () => propio());
    const cada = vi.fn();
    const mundo = await preparar({
      sesion: async () => SESION,
      yo,
      cada: (f, ms) => {
        cada(ms);
        return () => undefined;
      },
    });
    const llamadasAlIniciar = yo.mock.calls.length;
    expect(cada.mock.calls.filter(([ms]) => ms === 15_000)).toHaveLength(1);
    expect(mundo.raiz.querySelector("#cmp-adentro .cmp-al-dia")).not.toBeNull();
    expect(llamadasAlIniciar).toBeGreaterThan(0);
    expect(cada.mock.calls.filter(([ms]) => ms !== 15_000).map(([ms]) => ms)).toEqual([5_000]);
  });

  it("con la sala sin contestar 75 segundos dice Buscando conexión, y con una respuesta vuelve a Al día", async () => {
    let reloj = AHORA;
    const yo = vi.fn(async (): Promise<EstadoPropio | "red"> => propio());
    const mundo = await preparar({ sesion: async () => SESION, yo, ahora: () => reloj });
    expect(mundo.raiz.querySelector<HTMLElement>(AL_DIA)?.dataset.estado).toBe("al-dia");
    yo.mockResolvedValue("red");
    reloj += 76_000;
    await mundo.disparar(5_000);
    expect(mundo.raiz.querySelector<HTMLElement>(AL_DIA)?.dataset.estado).toBe("buscando");
    expect(mundo.raiz.querySelector(AL_DIA)?.textContent).toBe(TEXTOS_CAMPANA.es.cpBuscandoConexion);
    yo.mockResolvedValue(propio());
    await mundo.disparar(15_000);
    expect(mundo.raiz.querySelector<HTMLElement>(AL_DIA)?.dataset.estado).toBe("al-dia");
  });

  it("con la sala contestando no pasa a buscar aunque pase mucho tiempo", async () => {
    let reloj = AHORA;
    const mundo = await preparar({ sesion: async () => SESION, yo: async () => propio(), ahora: () => reloj });
    for (let vuelta = 0; vuelta < 6; vuelta += 1) {
      reloj += 30_000;
      await mundo.disparar(15_000);
      await mundo.disparar(5_000);
    }
    expect(mundo.raiz.querySelector<HTMLElement>(AL_DIA)?.dataset.estado).toBe("al-dia");
  });

  it("el tiempo con la pestaña escondida no cuenta como falta de conexión", async () => {
    let reloj = AHORA;
    const yo = vi.fn(async (): Promise<EstadoPropio | "red"> => propio());
    const mundo = await preparar({ sesion: async () => SESION, yo, ahora: () => reloj });
    mundo.ponerVisible(false);
    reloj += 10 * 60_000;
    await mundo.disparar(5_000);
    expect(mundo.raiz.querySelector<HTMLElement>(AL_DIA)?.dataset.estado).toBe("al-dia");
    mundo.ponerVisible(true);
    yo.mockResolvedValue("red");
    await mundo.volver();
    await mundo.disparar(5_000);
    expect(mundo.raiz.querySelector<HTMLElement>(AL_DIA)?.dataset.estado).toBe("al-dia");
    reloj += 76_000;
    await mundo.disparar(5_000);
    expect(mundo.raiz.querySelector<HTMLElement>(AL_DIA)?.dataset.estado).toBe("buscando");
  });

  it("al salir de la espera el reloj de la señal se apaga", async () => {
    const registro = new Map<number, () => void>();
    const mundo = await preparar({
      sesion: async () => SESION,
      yo: async () => propio(),
      cada: (f, ms) => {
        registro.set(ms, f);
        return () => {
          if (registro.get(ms) === f) registro.delete(ms);
        };
      },
    });
    expect(registro.has(5_000)).toBe(true);
    mundo.deps.yo = async () => propio("sorteada");
    registro.get(15_000)?.();
    await asentar();
    expect(registro.has(5_000)).toBe(false);
  });
});
