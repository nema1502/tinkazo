// @vitest-environment jsdom
// @vitest-environment-options { "url": "https://tinkazo.app/?red=oficial" }
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { OpcionesDelIngreso } from "../llave/ingreso";
import { abrirVentanaDeEntrar, type Entrada, type LlaveParaLaVentana } from "./ventana";
import { DICE_AL_NACER_MS, TARDA_MS } from "./escena/ventana";
import { conOido, perfilDelToken } from "./perfil";
import type { EntornoDeAbrir } from "../ui/abrir-afuera";
import type { FormasDeEntrar } from "./escena/ventana";
import { CLAVE_PASO_CUPON } from "../stellar/cupon-paso-guardado";

/** Los avisos con código de soporte que pidió la ventana: la clave y el lugar. */
const avisos = vi.hoisted(() => [] as [string, string][]);
vi.mock("../errores/aviso", () => ({ avisarError: (clave: string, lugar: string) => void avisos.push([clave, lugar]) }));

/** El guion de Google de mentira, y con qué token se preguntó por los premios que esperan. */
const laVentanaDeGoogle = vi.hoisted(() => ({ initialize: (_o: { callback: (r: { credential?: unknown }) => void }): void => undefined, renderButton: (): void => undefined }));
vi.mock("../campana/google", () => ({ cargarElGuionDeGoogle: async () => laVentanaDeGoogle }));
const preguntas = vi.hoisted(() => [] as unknown[]);
vi.mock("../ui/premio-esperando", () => ({ preguntarConGoogle: async (...de: unknown[]) => void preguntas.push(de) }));

/**
 * Entrar con el Google de Tinkazo en la ventana de entrar (`escena/ventana.ts`, que tiene sus pruebas): qué se monta, qué se entrega al
 * entrar y qué se dice cuando algo no sale. En el navegador de una app dice cómo salir.
 */

const b64 = (o: unknown): string => btoa(JSON.stringify(o)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const TOKEN = `x.${b64({ sub: "1", name: "Ana Flores", email: "Ana@Example.org", picture: "https://lh3.googleusercontent.com/a/b" })}.y`;

/** Un ingreso de la llave de mentira: guarda sus opciones para que la prueba diga qué entrega Google. */
function llaveFalsa(): { llave: LlaveParaLaVentana; opciones: () => OpcionesDelIngreso; reintentos: () => number; lugar: () => HTMLElement } {
  let reintentos = 0;
  let guardadas: OpcionesDelIngreso | null = null;
  let donde: HTMLElement | null = null;
  return {
    lugar: () => donde as HTMLElement,
    reintentos: () => reintentos,
    llave: {
      montarIngreso: (lugar, o) => {
        guardadas = o;
        donde = lugar;
        return { sacar: () => undefined, reintentar: () => void reintentos++, repintar: () => undefined };
      },
      cliente: { desafio: async () => ({ tipo: "sin-respuesta", detalle: "corte" }), entrar: async () => ({ tipo: "sin-respuesta", detalle: "corte" }) },
      clienteDeGoogle: "x.apps.googleusercontent.com",
      red: "mainnet",
    },
    opciones: () => guardadas as OpcionesDelIngreso,
  };
}

/** Un navegador de una app de Android de mentira para Abrir en el navegador: anota a dónde fue y contesta lo que se le pide. */
function entornoDeAbrir(o: { salio?: boolean; copia?: boolean } = {}): EntornoDeAbrir & { idas: string[] } {
  const idas: string[] = [];
  return {
    idas,
    ua: "Mozilla/5.0 (Linux; Android 14; SM-A546E; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/125.0.0.0 Mobile Safari/537.36 Instagram 330.0.0.40.92 Android",
    ir: (enlace) => void idas.push(enlace),
    copiar: () => Promise.resolve(o.copia !== false),
    seFue: () => Promise.resolve(o.salio !== false),
  };
}

const q = <T extends HTMLElement = HTMLElement>(s: string): T => document.querySelector(s) as T;
const titulo = (): string => q("#ent-titulo").textContent ?? "";
const linea = (): string => q("#ent-linea").textContent ?? "";
const paso = (): string | undefined => q(".ent-vt").dataset.paso;
const formas: FormasDeEntrar = { correo: { mandar: async () => "mandado", verificar: async () => "entro" } };
/** Lo que se ve de lo que se toca, en su orden. */
const seVe = (): string[] => [...document.querySelectorAll<HTMLElement>(".ent-cuerpo > [data-p]")].filter((e) => !e.hidden).map((e) => e.dataset.p ?? "");
/** Abre la ventana y espera a que el botón de Google se monte en su lugar. */
const abrir = async (f: ReturnType<typeof llaveFalsa>, o: Partial<Parameters<typeof abrirVentanaDeEntrar>[0]> = {}): Promise<{ cerrar: () => void }> => {
  const v = abrirVentanaDeEntrar({ modo: "entrar", llave: f.llave, alEntrar: () => undefined, formas, ...o });
  await vi.waitFor(() => expect(f.opciones()).not.toBeNull());
  return v;
};
const sesion = (sujeto: string | null = "a".repeat(64), nombre: string | null = "Ana") => ({ tipo: "sesion" as const, sesion: { sesion: "tk1.a.b", vence: 9, sujeto }, nombre, guardada: true });

beforeEach(() => {
  document.body.innerHTML = "";
  avisos.length = 0;
});

describe("si la huella se pidió antes y no salió", () => {
  it("lo dice en el lugar de los dibujitos, con los botones de siempre, y se va al tocar Google o Correo", async () => {
    vi.stubEnv("VITE_HUELLA_ENTRA", "1");
    try {
      const f = llaveFalsa();
      const v = await abrir(f, { cartel: "huellaFaltaGoogle" });
      expect(linea()).toBe("Ya casi. Tocá Google una vez más.");
      expect(seVe()).toEqual(["linea", "google", "par", "legal"]);
      f.opciones().alTocar?.();
      expect(seVe()).toEqual(["trio", "google", "par", "legal"]);
      v.cerrar();
      await abrir(llaveFalsa(), { cartel: "huellaSacada" });
      q('[data-ir="correo"]').click();
      expect(linea()).not.toContain("Con esa ya no se entra");
    } finally {
      vi.unstubAllEnvs();
    }
  });
});

describe("el cartel con que nace la ventana, para quien no la ve", () => {
  beforeEach(() => {
    vi.stubEnv("VITE_HUELLA_ENTRA", "1");
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });
  const dice = (): string => q(".ent-dice").textContent ?? "";
  const abre = (o: object = {}) => abrirVentanaDeEntrar({ modo: "entrar", llave: null, alEntrar: () => undefined, formas, cartel: "huellaNoSalio", ...o });

  it("se ve en el acto, y la región que se lee cambia un instante después: una que nace con su texto no se lee", () => {
    for (const o of [{}, { detalle: "Para sellar tu lista." }]) {
      const v = abre(o);
      expect(linea()).toBe("Esta vez no salió. Tocá Google.");
      expect(dice()).toBe("");
      vi.advanceTimersByTime(DICE_AL_NACER_MS);
      expect(dice()).toBe("Esta vez no salió. Tocá Google.");
      v.cerrar();
      document.body.innerHTML = "";
    }
  });

  it("si antes tocó otra cosa ya no se dice, y con la ventana ya abierta se dice en el acto", () => {
    const v = abre();
    q('[data-ir="correo"]').click();
    vi.advanceTimersByTime(DICE_AL_NACER_MS);
    expect(dice()).not.toContain("Esta vez no salió");
    v.cerrar();
    document.body.innerHTML = "";
    const w = abrirVentanaDeEntrar({ modo: "entrar", llave: null, alEntrar: () => undefined, formas });
    w.decir?.("huellaSacada");
    expect(dice()).toBe("Con esa ya no se entra. Tocá Google.");
  });
});

describe("confirmar con Google después de entrar con la huella", () => {
  const SUJETO = "a".repeat(64);
  beforeEach(() => void vi.stubEnv("VITE_HUELLA_ENTRA", "1"));
  afterEach(() => vi.unstubAllEnvs());

  it("sin su correo, dice de quién es la cuenta: se compara antes de mandar nada, y con otra la ventana lo dice", async () => {
    const f = llaveFalsa();
    await abrir(f, { modo: "renovar", sujetoDeLaSesion: SUJETO });
    // Lo que hace el ingreso de la llave con esto está en `llave/ingreso.test.ts`: con otra cuenta no llama al servicio.
    expect(f.opciones()).toMatchObject({ proposito: "entrar" });
    expect(f.opciones().persona?.()).toBe(`tk:${SUJETO}`);
    expect(f.opciones().correoDeLaSesion?.()).toBeNull();
    f.opciones().alFallar({ motivo: "otra-persona", salida: "reintentar", rearmado: true });
    expect(linea()).toBe("Esa no es tu cuenta. Elegí la misma.");
    vi.stubEnv("VITE_HUELLA_ENTRA", "");
    document.body.innerHTML = "";
    const g = llaveFalsa();
    await abrir(g, { modo: "renovar", sujetoDeLaSesion: SUJETO });
    expect([g.opciones().persona, g.opciones().correoDeLaSesion]).toEqual([undefined, undefined]);
  });

  it("con el correo a mano, o al entrar, todo como siempre", async () => {
    const f = llaveFalsa();
    await abrir(f, { modo: "renovar", sujetoDeLaSesion: SUJETO, correoDeLaSesion: () => "ana@example.org" });
    expect(f.opciones().persona).toBeUndefined();
    expect(f.opciones().correoDeLaSesion?.()).toBe("ana@example.org");
    const g = llaveFalsa();
    document.body.innerHTML = "";
    await abrir(g);
    expect([g.opciones().persona, g.opciones().correoDeLaSesion]).toEqual([undefined, undefined]);
  });

  it("la línea dice para qué se confirma", async () => {
    await abrir(llaveFalsa(), { modo: "renovar", detalle: "Así abrimos tus dólares.", sujetoDeLaSesion: SUJETO });
    expect([titulo(), linea()]).toEqual(["Confirmá que sos vos", "Así abrimos tus dólares."]);
  });
});

describe("la ventana de entrar", () => {
  it("monta el botón de Google en su lugar, claro y en grande, con el correo y los términos a la vista", async () => {
    const f = llaveFalsa();
    await abrir(f);
    expect(titulo()).toBe("Entrá y conocé a tu personaje");
    expect(seVe()).toEqual(["trio", "google", "par", "legal"]);
    expect(f.opciones().proposito).toBe("entrar");
    expect(f.opciones().enGrande).toBe(true);
    // Sin decir que es de noche, Google lo dibuja claro.
    expect(f.opciones().oscuro).toBeUndefined();
  });

  it("si se tocó Tengo un cupón, dice para qué se entra", () => {
    sessionStorage.setItem(CLAVE_PASO_CUPON, "1");
    const dice = (modo: "entrar" | "renovar"): string => {
      const v = abrirVentanaDeEntrar({ modo, llave: llaveFalsa().llave, alEntrar: () => undefined }), t = titulo();
      v.cerrar();
      return t;
    };
    expect(dice("entrar")).toBe("Entrá y usá tu cupón");
    expect(dice("renovar")).toBe("Confirmá que sos vos");
    sessionStorage.removeItem(CLAVE_PASO_CUPON);
    expect(dice("entrar")).toBe("Entrá y conocé a tu personaje");
  });

  it("con el cupón de un enlace dice para qué se entra, y no ofrece la billetera", () => {
    vi.stubGlobal("matchMedia", (m: string) => ({ matches: m.includes("hover") }));
    const billetera = (): boolean => !q('[data-ir="billetera"]').closest("[hidden]"), conBilletera = { ...formas, billeteras: async () => [] };
    const v = abrirVentanaDeEntrar({ modo: "entrar", llave: llaveFalsa().llave, alEntrar: () => undefined, formas: conBilletera });
    expect(billetera()).toBe(true);
    v.cerrar();
    abrirVentanaDeEntrar({ modo: "entrar", llave: llaveFalsa().llave, alEntrar: () => undefined, formas: conBilletera, cupon: true });
    expect(titulo()).toBe("Entrá y usá tu cupón");
    expect(billetera()).toBe(false);
    vi.unstubAllGlobals();
  });

  it("con un cupón guardado de su enlace, también por la puerta de siempre. En Prueba, o si ya eligió con qué entra, no", async () => {
    vi.stubGlobal("matchMedia", (m: string) => ({ matches: m.includes("hover") }));
    const { network } = await import("../stellar/config"), { CLAVE_CUPON } = await import("../stellar/cupon-guardado");
    const conBilletera = { ...formas, billeteras: async () => [] };
    const abre = (red: "mainnet" | "testnet", paso?: "correo"): string => {
      vi.spyOn(network, "name", "get").mockReturnValue(red);
      const v = abrirVentanaDeEntrar({ modo: "entrar", llave: llaveFalsa().llave, alEntrar: () => undefined, formas: conBilletera, ...(paso ? { paso } : {}) }), dice = titulo();
      v.cerrar();
      return dice;
    };
    sessionStorage.setItem(CLAVE_CUPON, "K7M29QXA4HTR");
    expect(abre("mainnet")).toBe("Entrá y usá tu cupón");
    expect(abre("mainnet", "correo")).toBe("Con tu correo");
    expect(abre("testnet")).toBe("Entrá y conocé a tu personaje");
    sessionStorage.removeItem(CLAVE_CUPON);
    expect(abre("mainnet")).toBe("Entrá y conocé a tu personaje");
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("si se cierra porque la persona ya entró por otro lado, lo que venía a guardar sigue anotado. Si se arrepintió, no", async () => {
    const { esperarAlAviso, marcarQueEntraParaElAviso } = await import("../ui/aviso-anterior-a-la-vista");
    const anterior = document.createElement("aside");
    anterior.id = "grab-anterior";
    for (const entro of [true, false]) {
      document.body.append(anterior);
      marcarQueEntraParaElAviso();
      abrirVentanaDeEntrar({ modo: "entrar", llave: llaveFalsa().llave, alEntrar: () => undefined, formas }).cerrar(entro);
      expect(esperarAlAviso(() => undefined), String(entro)).toBe(entro);
    }
  });

  it("al entrar entrega la sesión, con el nombre que dio Google si el token no se leyó, y se cierra", async () => {
    const f = llaveFalsa();
    const entradas: Entrada[] = [];
    await abrir(f, { alEntrar: (e) => entradas.push(e) });
    f.opciones().alCambiar?.("confirmando");
    expect(paso()).toBe("entrando");
    f.opciones().alListo(sesion());
    expect(entradas).toEqual([{ sesion: "tk1.a.b", vence: 9, sujeto: "a".repeat(64), perfil: { nombre: "Ana", foto: "", correo: "" } }]);
    expect(document.querySelector(".in-ventana")).toBeNull();
  });

  it("al entrar pregunta con el token que dio Google si tiene un premio esperando, y no antes de que la entrada salga bien (issue 848)", async () => {
    let entrega: (r: { credential?: unknown }) => void = () => undefined;
    laVentanaDeGoogle.initialize = (o) => void (entrega = o.callback);
    for (const prendida of ["0", "1"]) {
      vi.stubEnv("VITE_CUENTA_DEL_PREMIO", prendida);
      preguntas.length = 0;
      const f = llaveFalsa();
      await abrir(f);
      const google = await f.opciones().google!();
      google.initialize({ callback: () => undefined } as never);
      entrega({ credential: TOKEN });
      expect(preguntas).toEqual([]);
      f.opciones().alListo(sesion());
      if (prendida === "1") await vi.waitFor(() => expect(preguntas).toEqual([[TOKEN, "a".repeat(64)]]));
      await vi.dynamicImportSettled();
      expect(preguntas).toEqual(prendida === "1" ? [[TOKEN, "a".repeat(64)]] : []);
    }
    vi.unstubAllEnvs();
  });

  it("sin el resumen de la cuenta no entra: dice que no se pudo, con su código", async () => {
    const f = llaveFalsa();
    const entradas: Entrada[] = [];
    await abrir(f, { alEntrar: (e) => entradas.push(e) });
    f.opciones().alListo(sesion(null, null));
    expect(entradas).toEqual([]);
    expect(titulo()).toBe("No pudimos entrar");
    expect(avisos).toEqual([["llErrServicio", "entrar"]]);
  });

  it("si lo de la llave todavía baja, la ventana ya está abierta, dice Un momento en el lugar de Google, y Correo ya anda", async () => {
    const f = llaveFalsa();
    let llegar: (l: LlaveParaLaVentana | null) => void = () => undefined;
    abrirVentanaDeEntrar({ modo: "entrar", llave: new Promise((r) => (llegar = r)), alEntrar: () => undefined, formas });
    await vi.waitFor(() => expect(q(".ent-vt").dataset.google).toBe("espera"));
    expect(q(".ent-goo-espera").textContent).toBe("Un momento…");
    q('[data-ir="correo"]').click();
    expect(paso()).toBe("correo");
    llegar(f.llave);
    await vi.waitFor(() => expect(f.opciones()?.proposito).toBe("entrar"));
    f.opciones().alCambiar?.("boton");
    // El botón se pidió, pero Google todavía no lo dibujó: se sigue esperando, y un lector de pantalla lo sabe.
    expect(q(".ent-vt").dataset.google).toBe("espera");
    const marco = document.createElement("iframe");
    f.lugar().append(marco);
    marco.dispatchEvent(new Event("load"));
    await vi.waitFor(() => expect(q(".ent-vt").dataset.google).toBeUndefined());
    // Y no saca a nadie de lo que estaba escribiendo.
    expect(paso()).toBe("correo");
  });

  it("sin internet lo dice, con qué hacer, y al probar de nuevo vuelve a pedir lo que faltaba (#793)", async () => {
    const enLinea = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    try {
      const f = llaveFalsa();
      abrirVentanaDeEntrar({ modo: "entrar", llave: null, otraVezLaLlave: async () => f.llave, alEntrar: () => undefined, formas });
      expect(titulo()).toBe("No hay internet");
      expect(seVe()).toEqual(["linea", "tecla"]);
      // Que la falla de cuando no había red llegue antes de que vuelva.
      await new Promise((r) => setTimeout(r, 0));
      enLinea.mockReturnValue(true);
      q('[data-p="tecla"]').click();
      await vi.waitFor(() => expect(f.opciones()).not.toBeNull());
      expect(paso()).toBe("entrar");
    } finally {
      enLinea.mockRestore();
    }
  });

  it("si lo de la llave no llegó, ir a Correo y volver lo pide otra vez: no queda un Un momento para siempre", async () => {
    const f = llaveFalsa();
    abrirVentanaDeEntrar({ modo: "entrar", llave: null, otraVezLaLlave: async () => f.llave, alEntrar: () => undefined, formas });
    await vi.waitFor(() => expect(titulo()).toBe("No pudimos entrar"));
    expect(q(".ent-vt").dataset.google).toBeUndefined();
    q('[data-ir="correo"]').click();
    q(".ent-volver").click();
    expect(paso()).toBe("entrar");
    await vi.waitFor(() => expect(f.opciones()).not.toBeNull());
    expect(paso()).toBe("entrar");
  });

  it("lo que contesta un pedido viejo no cambia lo del nuevo", async () => {
    const f = llaveFalsa();
    const enLinea = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    try {
      let vieja: (l: LlaveParaLaVentana | null) => void = () => undefined;
      abrirVentanaDeEntrar({ modo: "entrar", llave: new Promise((r) => (vieja = r)), otraVezLaLlave: async () => f.llave, alEntrar: () => undefined, formas });
      enLinea.mockReturnValue(true);
      dispatchEvent(new Event("online"));
      await vi.waitFor(() => expect(f.opciones()).not.toBeNull());
      vieja(null);
      await new Promise((r) => setTimeout(r, 0));
      expect(paso()).toBe("entrar");
    } finally {
      enLinea.mockRestore();
    }
  });

  it("si la persona cierra la ventana antes de que llegue lo de la llave, no se monta nada", async () => {
    const f = llaveFalsa();
    let llegar: (l: LlaveParaLaVentana | null) => void = () => undefined;
    const v = abrirVentanaDeEntrar({ modo: "entrar", llave: new Promise((r) => (llegar = r)), alEntrar: () => undefined });
    v.cerrar();
    llegar(f.llave);
    await new Promise((r) => setTimeout(r, 0));
    expect(f.opciones()).toBeNull();
  });

  it("si tarda, Cancelar vuelve a la entrada y lo que conteste después ya no entra", async () => {
    const f = llaveFalsa();
    await abrir(f);
    const vieja = f.opciones();
    vi.useFakeTimers();
    try {
      vieja.alCambiar?.("confirmando");
      vi.advanceTimersByTime(TARDA_MS);
      q('[data-p="cancelar"]').click();
      expect(paso()).toBe("entrar");
    } finally {
      vi.useRealTimers();
    }
    await vi.waitFor(() => expect(f.opciones()).not.toBe(vieja));
  });

  it("en el navegador de una app, Abrir en el navegador es la principal, con su icono, y el correo va enseguida, sin Google", () => {
    const f = llaveFalsa();
    abrirVentanaDeEntrar({ modo: "app", llave: f.llave, alEntrar: () => undefined, formas, entornoParaAbrir: entornoDeAbrir() });
    expect(titulo()).toBe("Abrí Tinkazo en tu navegador");
    expect(seVe()).toEqual(["linea", "afuera", "solo", "legal"]);
    const principal = q(".ent-afuera button");
    expect(principal.textContent).toBe("Abrir en el navegador");
    expect(principal.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
    expect(f.opciones()).toBeNull();
    q('[data-p="solo"]').click();
    expect(paso()).toBe("correo");
  });

  it("en el navegador de una app, tocar Abrir en el navegador va al otro navegador con la dirección de la página", () => {
    const e = entornoDeAbrir();
    abrirVentanaDeEntrar({ modo: "app", llave: null, alEntrar: () => undefined, entornoParaAbrir: e });
    q(".ent-afuera button").click();
    expect(e.idas).toHaveLength(1);
    expect(new URL(e.idas[0] ?? "").protocol).toBe("intent:");
    expect(new URL(e.idas[0] ?? "").host).toBe(location.host);
  });

  it("en el navegador de una app, si no se abrió y no se puede copiar, el enlace queda en un campo con su nombre, elegido para copiarlo", async () => {
    abrirVentanaDeEntrar({ modo: "app", llave: null, alEntrar: () => undefined, entornoParaAbrir: entornoDeAbrir({ salio: false, copia: false }) });
    const principal = q(".ent-afuera button");
    principal.click();
    await vi.waitFor(() => expect(principal.textContent).toBe("Copiar el enlace"));
    principal.click();
    await vi.waitFor(() => expect(document.querySelector(".ent-afuera input[data-abrir-enlace]")).not.toBeNull());
    expect(q(".ent-afuera .ent-linea").textContent).toBe("No se pudo copiar. Mantené apretado el enlace de abajo para copiarlo.");
    const campo = q<HTMLInputElement>(".ent-afuera input[data-abrir-enlace]");
    expect(campo.readOnly).toBe(true);
    expect(campo.value).toBe(location.href);
    expect(campo.getAttribute("aria-label")).toBe("El enlace de esta página");
    expect(document.activeElement).toBe(campo);
  });

  /** La ventana de la otra forma de sellar: lo que anotan sus botones, y si ofrece preparar este aparato. */
  function otraForma(aparato?: "celular" | "compu"): string[] {
    const orden: string[] = [];
    abrirVentanaDeEntrar({
      modo: "proveedor",
      llave: null,
      alEntrar: () => undefined,
      alProveedor: () => void orden.push("proveedor"),
      ...(aparato ? { preparar: { aparato, alTocar: () => void orden.push(document.querySelector(".in-ventana") ? "preparar con la ventana" : "preparar") } } : {}),
    });
    return orden;
  }
  const lineas = (): (string | null)[] => [...document.querySelectorAll(".in-ventana p")].map((p) => p.textContent);
  const botones = (): HTMLButtonElement[] => [...document.querySelectorAll<HTMLButtonElement>(".dlg-pie button")];
  /** La principal es una sola, la primera a la vista, y tiene el foco. Los botones van en el orden en que se ven. */
  function comprobarLaPrincipal(textos: string[]): void {
    expect(botones().map((b) => b.textContent)).toEqual(textos);
    expect(botones().map((b) => b.classList.contains("dlg-main"))).toEqual(textos.map((_t, i) => i === 0));
    expect(botones().slice(1).every((b) => b.classList.contains("login-modo"))).toBe(true);
    expect(document.activeElement).toBe(botones()[0]);
    // El teclado sigue el orden en que se ven: ningún botón se adelanta ni queda afuera.
    expect(botones().every((b) => b.tabIndex === 0)).toBe(true);
  }

  it("sin cómo preparar este aparato: un título, un solo texto con el nombre de esa cuenta, su botón como principal y Ahora no", () => {
    const orden = otraForma();
    expect(document.querySelector(".dlg-h")?.textContent).toBe("Otra forma de sellar");
    expect(lineas()).toEqual(["Seguís con tu cuenta de Pollar, en su propia ventana de Google."]);
    expect(document.querySelector(".in-google")).toBeNull();
    comprobarLaPrincipal(["Seguir con Pollar", "Ahora no"]);
    botones()[0]?.click();
    expect(orden).toEqual(["proveedor"]);
    expect(document.querySelector(".in-ventana")).toBeNull();
  });

  it("si este aparato se puede preparar, esa es la principal y la cuenta del proveedor va segunda, con su nombre en el botón (#694)", () => {
    const orden = otraForma("compu");
    expect(lineas()).toEqual(["Prepará esta compu y sellá con tu huella o tu PIN. O seguí con tu cuenta de Pollar, en su propia ventana de Google."]);
    comprobarLaPrincipal(["Preparar esta compu", "Seguir con Pollar", "Ahora no"]);
    botones()[0]?.click();
    expect(orden).toEqual(["preparar"]);
    expect(document.querySelector(".in-ventana")).toBeNull();
    // Y la segunda lleva a esa cuenta, con su propio toque.
    const otra = otraForma("compu");
    botones()[1]?.click();
    expect(otra).toEqual(["proveedor"]);
    expect(document.querySelector(".in-ventana")).toBeNull();
  });

  it("en un celular, lo mismo con sus palabras", () => {
    otraForma("celular");
    expect(lineas()).toEqual(["Prepará este celular y sellá con tu huella o tu PIN. O seguí con tu cuenta de Pollar, en su propia ventana de Google."]);
    comprobarLaPrincipal(["Preparar este celular", "Seguir con Pollar", "Ahora no"]);
  });

  it("con el foco en la principal, quien usa un lector de pantalla también oye el texto: describe la ventana", () => {
    for (const aparato of [undefined, "compu"] as const) {
      document.body.innerHTML = "";
      otraForma(aparato);
      const id = document.querySelector('[role="dialog"]')?.getAttribute("aria-describedby") ?? "";
      expect(document.getElementById(id)?.textContent).toBe(lineas()[0]);
    }
  });

  it("en inglés, las dos formas, en ASCII", async () => {
    const { setLang } = await import("../i18n");
    setLang("en");
    try {
      otraForma();
      expect(lineas()).toEqual(["You continue with your Pollar account, in its own Google window."]);
      comprobarLaPrincipal(["Continue with Pollar", "Not now"]);
      document.body.innerHTML = "";
      otraForma("compu");
      expect(lineas()).toEqual(["Set up this computer and seal with your fingerprint or PIN. Or continue with your Pollar account, in its own Google window."]);
      comprobarLaPrincipal(["Set up this computer", "Continue with Pollar", "Not now"]);
    } finally {
      setLang("es");
    }
  });

  it("la cuenta del proveedor: Ahora no solo cierra", () => {
    let abierta = 0;
    abrirVentanaDeEntrar({ modo: "proveedor", llave: null, alEntrar: () => undefined, alProveedor: () => void abierta++ });
    [...document.querySelectorAll<HTMLButtonElement>(".dlg-pie button")].find((b) => b.textContent === "Ahora no")?.click();
    expect(abierta).toBe(0);
    expect(document.querySelector(".in-ventana")).toBeNull();
  });

  it("al renovar: Google y Ahora no, sin otra forma ni la línea de los términos", async () => {
    let salteadas = 0;
    const f = llaveFalsa();
    await abrir(f, { modo: "renovar", alSaltear: () => void salteadas++ });
    expect(seVe()).toEqual(["linea", "google", "solo"]);
    q('[data-p="solo"]').click();
    expect(salteadas).toBe(1);
  });

  it("al renovar, cerrar con la X también cuenta como Ahora no, una sola vez, y entrar no", async () => {
    let salteadas = 0;
    await abrir(llaveFalsa(), { modo: "renovar", alSaltear: () => void salteadas++ });
    q(".ent-x").click();
    expect(salteadas).toBe(1);
    const k = llaveFalsa();
    await abrir(k, { modo: "renovar", alSaltear: () => void salteadas++ });
    k.opciones().alListo(sesion());
    expect(salteadas).toBe(1);
  });
});

describe("renovar es con la misma cuenta", () => {
  it("el ingreso de Google compara con el correo de la sesión", async () => {
    const f = llaveFalsa();
    await abrir(f, { modo: "renovar", correoDeLaSesion: () => "ana@example.org", sujetoDeLaSesion: "a".repeat(64) });
    expect(f.opciones().correoDeLaSesion?.()).toBe("ana@example.org");
  });

  it("otra cuenta no entra: lo dice, Google se arma otra vez y la ventana sigue abierta", async () => {
    const f = llaveFalsa();
    const entradas: Entrada[] = [];
    await abrir(f, { modo: "renovar", alEntrar: (e) => entradas.push(e), sujetoDeLaSesion: "a".repeat(64) });
    f.opciones().alListo(sesion("b".repeat(64), "Beto"));
    expect(entradas).toEqual([]);
    expect(linea()).toBe("Esa no es tu cuenta. Elegí la misma.");
    expect(seVe()).toEqual(["linea", "google", "solo"]);
    expect(f.reintentos()).toBe(1);
    // La misma cuenta, sí.
    f.opciones().alListo(sesion());
    expect(entradas).toHaveLength(1);
  });
});

describe("el perfil del token", () => {
  it("lee el nombre, la foto y el correo, y descarta lo que no es", () => {
    expect(perfilDelToken(TOKEN)).toEqual({ nombre: "Ana Flores", foto: "https://lh3.googleusercontent.com/a/b", correo: "ana@example.org" });
    expect(perfilDelToken(`x.${b64({ picture: "javascript:alert(1)", email: "no es" })}.y`)).toEqual({ nombre: "", foto: "", correo: "" });
    expect(perfilDelToken("roto")).toBeNull();
    expect(perfilDelToken(42)).toBeNull();
  });

  it("el oído deja pasar el token a quien lo pidió, igual que sin él", () => {
    const vistos: unknown[] = [];
    let configurada: { callback: (r: { credential?: unknown }) => void } | null = null;
    const api = { initialize: (c: { callback: (r: { credential?: unknown }) => void }) => void (configurada = c), renderButton: vi.fn() };
    const original = vi.fn();
    conOido(api as never, (t) => vistos.push(t)).initialize({ client_id: "x", callback: original, auto_select: false, cancel_on_tap_outside: true });
    (configurada as unknown as { callback: (r: { credential?: unknown }) => void }).callback({ credential: TOKEN });
    expect(vistos).toEqual([TOKEN]);
    expect(original).toHaveBeenCalledWith({ credential: TOKEN });
  });
});

describe("cuando algo no sale al entrar", () => {
  it("si lo de la llave no llega, Probar de nuevo lo vuelve a pedir y monta el botón de Google, con Correo como segunda salida", async () => {
    const f = llaveFalsa();
    let pedidos = 0;
    abrirVentanaDeEntrar({ modo: "entrar", llave: Promise.resolve(null), otraVezLaLlave: async () => (++pedidos < 2 ? null : f.llave), alEntrar: () => undefined, formas });
    await vi.waitFor(() => expect(titulo()).toBe("No pudimos entrar"));
    expect(seVe()).toEqual(["linea", "tecla", "par"]);
    // Con su código de soporte: la falla es nuestra.
    expect(avisos).toEqual([["SITIO-04", "entrar"]]);
    q('[data-p="tecla"]').click();
    await vi.waitFor(() => expect(pedidos).toBe(1));
    await vi.waitFor(() => expect(titulo()).toBe("No pudimos entrar"));
    q('[data-p="tecla"]').click();
    await vi.waitFor(() => expect(f.opciones()?.proposito).toBe("entrar"));
    expect(paso()).toBe("entrar");
  });

  it("si Google se armó otra vez, se dice ahí y se toca ese mismo botón", async () => {
    const f = llaveFalsa();
    await abrir(f);
    f.opciones().alCambiar?.("confirmando");
    f.opciones().alFallar({ motivo: "otra-vez", salida: "reintentar", rearmado: true });
    expect(linea()).toBe("No pudimos entrar. Probá de nuevo.");
    expect(seVe()).toEqual(["linea", "google", "par", "legal"]);
    f.opciones().alTocar?.();
    expect(seVe()).toEqual(["trio", "google", "par", "legal"]);
  });

  it("una falla al entrar avisa con el código de su causa, y lo de la persona también lleva su clave", async () => {
    const f = llaveFalsa();
    await abrir(f);
    f.opciones().alFallar({ motivo: "servicio", rearmado: false } as never);
    f.opciones().alFallar({ motivo: "otra-persona", rearmado: false } as never);
    expect(avisos).toEqual([
      ["llErrServicio", "entrar"],
      ["llErrOtraPersona", "entrar"],
    ]);
  });

  it("la otra forma de sellar se recorre entera y deja la principal a la vista con el zoom al 200 % (#694)", async () => {
    abrirVentanaDeEntrar({ modo: "proveedor", llave: null, alEntrar: () => undefined, preparar: { aparato: "celular", alTocar: () => undefined } });
    const tarjeta = document.querySelector(".dlg-card") as HTMLElement;
    const { readFileSync } = await import("node:fs");
    const { resolve } = await import("node:path");
    const css = readFileSync(resolve(process.cwd(), "src/ingreso/ingreso.css"), "utf8");
    // Las reglas de esta ventana, y que alcancen de verdad a lo que arma el código: el texto no queda en un recorte de una línea.
    const regla = (selector: string): string => {
      const i = css.indexOf(`${selector} {`);
      return i < 0 ? "" : css.slice(i, css.indexOf("}", i));
    };
    const deLaVentana = ".dlg-card:has(.in-otra)";
    expect(tarjeta.matches(deLaVentana)).toBe(true);
    expect(regla(deLaVentana)).toContain("overflow-y: auto");
    expect(tarjeta.querySelector(".in-linea")?.closest(".dlg-cuerpo")?.parentElement).toBe(tarjeta);
    expect(regla(`${deLaVentana} > .dlg-cuerpo`)).toMatch(/flex: none;.*overflow: visible/u);
    expect(regla(`${deLaVentana} > .dlg-pie`)).toContain("position: sticky");
    // Con el teclado en la segunda o en Ahora no, el pie sube entero: el foco nunca queda abajo de la pantalla.
    expect(regla(`${deLaVentana} > .dlg-pie:has(> .login-modo:focus-visible)`)).toContain("bottom: 0");
  });
});
