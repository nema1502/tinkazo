// @vitest-environment jsdom
// @vitest-environment-options { "url": "https://tinkazo.app/?red=oficial" }
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { OpcionesDelIngreso } from "../llave/ingreso";
import { abrirVentanaDeEntrar, type Entrada, type LlaveParaLaVentana } from "./ventana";
import { conOido, perfilDelToken } from "./perfil";
import type { EntornoDeAbrir } from "../ui/abrir-afuera";
import { CLAVE_PASO_CUPON } from "../stellar/cupon-paso-guardado";

/** Los avisos con código de soporte que pidió la ventana: la clave y el lugar. */
const avisos = vi.hoisted(() => [] as [string, string][]);
vi.mock("../errores/aviso", () => ({ avisarError: (clave: string, lugar: string) => void avisos.push([clave, lugar]) }));

/** El guion de Google de mentira, y con qué token se preguntó por los premios que esperan. */
const laVentanaDeGoogle = vi.hoisted(() => ({ initialize: (_o: { callback: (r: { credential?: unknown }) => void }): void => undefined }));
vi.mock("../campana/google", () => ({ cargarElGuionDeGoogle: async () => laVentanaDeGoogle }));
const preguntas = vi.hoisted(() => [] as unknown[]);
vi.mock("../ui/premio-esperando", () => ({ preguntarConGoogle: async (t: unknown) => void preguntas.push(t) }));

/**
 * La ventana de entrar del ingreso propio: un título, una línea, el botón de Google (lo arma el ingreso de la llave), la línea de
 * los términos y Más formas. Al entrar entrega la sesión con el perfil del token, y en el navegador de una app dice cómo salir.
 */

const b64 = (o: unknown): string => btoa(JSON.stringify(o)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const TOKEN = `x.${b64({ sub: "1", name: "Ana Flores", email: "Ana@Example.org", picture: "https://lh3.googleusercontent.com/a/b" })}.y`;

/** Un ingreso de la llave de mentira: guarda sus opciones para que la prueba diga qué entrega Google. */
function llaveFalsa(): { llave: LlaveParaLaVentana; opciones: () => OpcionesDelIngreso } {
  let guardadas: OpcionesDelIngreso | null = null;
  return {
    llave: {
      montarIngreso: (_lugar, o) => {
        guardadas = o;
        return { sacar: () => undefined, reintentar: () => undefined, repintar: () => undefined };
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

beforeEach(() => {
  document.body.innerHTML = "";
  avisos.length = 0;
});

describe("la ventana de entrar", () => {
  it("lleva el título, la línea, la línea de los términos con su enlace y Más formas, y pide entrar con Google", () => {
    const f = llaveFalsa();
    abrirVentanaDeEntrar({ modo: "entrar", llave: f.llave, alEntrar: () => undefined, otrasFormas: () => undefined });
    expect(document.querySelector(".dlg-h")?.textContent).toBe("Entrá con tu cuenta de Google");
    expect(document.querySelector(".login-terminos")?.textContent).toBe("Al continuar aceptás los términos.");
    expect(document.querySelector(".login-terminos a")?.getAttribute("href")).toBe("/terminos.html");
    expect([...document.querySelectorAll(".dlg-pie button")].map((b) => b.textContent)).toEqual(["Más formas de entrar"]);
    expect(f.opciones().proposito).toBe("entrar");
  });

  it("si se tocó Tengo un cupón, dice para qué se entra", () => {
    sessionStorage.setItem(CLAVE_PASO_CUPON, "1");
    const titulo = (modo: "entrar" | "renovar"): string => {
      const v = abrirVentanaDeEntrar({ modo, llave: llaveFalsa().llave, alEntrar: () => undefined, otrasFormas: () => undefined }), dice = document.querySelector(".dlg-h")?.textContent ?? "";
      v.cerrar();
      return dice;
    };
    expect(titulo("entrar")).toBe("Entrá para usar tu cupón");
    expect(titulo("renovar")).toBe("Confirmá que sos vos");
    sessionStorage.removeItem(CLAVE_PASO_CUPON);
    expect(titulo("entrar")).toBe("Entrá con tu cuenta de Google");
  });

  it("al entrar entrega la sesión, con el nombre que dio Google si el token no se leyó, y se cierra", () => {
    const f = llaveFalsa();
    const entradas: Entrada[] = [];
    abrirVentanaDeEntrar({ modo: "entrar", llave: f.llave, alEntrar: (e) => entradas.push(e), otrasFormas: () => undefined });
    expect(typeof f.opciones().google).toBe("function");
    f.opciones().alListo({ tipo: "sesion", sesion: { sesion: "tk1.a.b", vence: 9, sujeto: "a".repeat(64) }, nombre: "Ana", guardada: true });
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
      abrirVentanaDeEntrar({ modo: "entrar", llave: f.llave, alEntrar: () => undefined, otrasFormas: () => undefined });
      const google = await f.opciones().google!();
      google.initialize({ callback: () => undefined } as never);
      entrega({ credential: TOKEN });
      expect(preguntas).toEqual([]);
      f.opciones().alListo({ tipo: "sesion", sesion: { sesion: "tk1.a.b", vence: 9, sujeto: "a".repeat(64) }, nombre: "Ana", guardada: true });
      if (prendida === "1") await vi.waitFor(() => expect(preguntas).toEqual([TOKEN]));
      await vi.dynamicImportSettled();
      expect(preguntas).toEqual(prendida === "1" ? [TOKEN] : []);
    }
    vi.unstubAllEnvs();
  });

  it("sin el resumen de la cuenta no entra: dice que no se pudo", () => {
    const f = llaveFalsa();
    const entradas: Entrada[] = [];
    abrirVentanaDeEntrar({ modo: "entrar", llave: f.llave, alEntrar: (e) => entradas.push(e), otrasFormas: () => undefined });
    f.opciones().alListo({ tipo: "sesion", sesion: { sesion: "tk1.a.b", vence: 9, sujeto: null }, nombre: null, guardada: true });
    expect(entradas).toEqual([]);
    expect(document.querySelector(".in-estado")?.textContent).toBe("No pudimos entrar. Probá de nuevo.");
    // Con el código de su causa, como las otras salidas de No pudimos entrar.
    expect(avisos).toEqual([["llErrServicio", "entrar"]]);
  });

  it("si lo de la llave todavía baja, la ventana ya está abierta y dice Un momento, y el botón de Google se monta al llegar", async () => {
    const f = llaveFalsa();
    let llegar: (l: LlaveParaLaVentana | null) => void = () => undefined;
    const llave = new Promise<LlaveParaLaVentana | null>((r) => (llegar = r));
    abrirVentanaDeEntrar({ modo: "entrar", llave, alEntrar: () => undefined, otrasFormas: () => undefined });
    expect(document.querySelector(".dlg-h")?.textContent).toBe("Entrá con tu cuenta de Google");
    expect(document.querySelector(".in-estado")?.textContent).toBe("Un momento…");
    expect(document.querySelector(".in-google")?.getAttribute("aria-busy")).toBe("true");
    // Más formas ya se puede tocar mientras tanto.
    expect([...document.querySelectorAll(".dlg-pie button")].map((b) => b.textContent)).toEqual(["Más formas de entrar"]);
    llegar(f.llave);
    await vi.waitFor(() => expect(f.opciones()?.proposito).toBe("entrar"));
    expect(document.querySelector(".in-estado")?.textContent).toBe("");
    expect(document.querySelector(".in-google")?.hasAttribute("aria-busy")).toBe(false);
  });

  it("si lo de la llave no llega, la ventana abierta dice que no se pudo y deja Más formas", async () => {
    abrirVentanaDeEntrar({ modo: "entrar", llave: Promise.resolve(null), alEntrar: () => undefined, otrasFormas: () => undefined });
    await vi.waitFor(() => expect(document.querySelector(".in-estado")?.textContent).toBe("No pudimos entrar. Probá de nuevo."));
  });

  it("sin internet lo dice, con qué hacer: si no bajó lo de la llave y si Google no contestó (#793)", async () => {
    const enLinea = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    try {
      const f = llaveFalsa();
      abrirVentanaDeEntrar({ modo: "entrar", llave: null, otraVezLaLlave: async () => f.llave, alEntrar: () => undefined, otrasFormas: () => undefined });
      const linea = (): string => document.querySelector(".in-estado")?.textContent ?? "";
      const botones = (): (string | null)[] => [...document.querySelectorAll(".dlg-pie button")].map((b) => b.textContent);
      expect(linea()).toBe("No tenés internet. Cuando vuelva, tocá Probar de nuevo.");
      expect(botones()).toEqual(["Probar de nuevo", "Más formas de entrar"]);
      document.querySelector<HTMLButtonElement>(".dlg-pie button")?.click();
      await vi.waitFor(() => expect(f.opciones()).not.toBeNull());
      f.opciones().alFallar({ motivo: "google", salida: "reintentar", rearmado: false });
      expect(linea()).toBe("No tenés internet. Cuando vuelva, tocá Probar de nuevo.");
      expect(botones()).toEqual(["Probar de nuevo", "Más formas de entrar"]);
      // Si Google ya quedó armado otra vez y no hay Probar de nuevo, nombra el botón que sí está.
      document.querySelector<HTMLButtonElement>(".dlg-pie button")?.click();
      f.opciones().alFallar({ motivo: "google", salida: "reintentar", rearmado: true });
      expect(botones()).toEqual(["Más formas de entrar"]);
      expect(linea()).toBe("No tenés internet. Cuando vuelva, tocá otra vez Continuar con Google.");
      // Sin cómo pedir otra vez lo de la llave tampoco nombra un botón que no está.
      document.body.innerHTML = "";
      abrirVentanaDeEntrar({ modo: "entrar", llave: null, alEntrar: () => undefined, otrasFormas: () => undefined });
      expect(botones()).toEqual(["Más formas de entrar"]);
      expect(linea()).toBe("No pudimos entrar. Probá de nuevo.");
    } finally {
      enLinea.mockRestore();
    }
  });

  it("si la persona cierra la ventana antes de que llegue lo de la llave, no se monta nada", async () => {
    const f = llaveFalsa();
    let llegar: (l: LlaveParaLaVentana | null) => void = () => undefined;
    const v = abrirVentanaDeEntrar({ modo: "entrar", llave: new Promise((r) => (llegar = r)), alEntrar: () => undefined, otrasFormas: () => undefined });
    v.cerrar();
    llegar(f.llave);
    await new Promise((r) => setTimeout(r, 0));
    expect(f.opciones()).toBeNull();
  });

  it("en el navegador de una app, Abrir en el navegador es la principal, con su icono, y Más formas, sin el botón de Google", () => {
    const f = llaveFalsa();
    abrirVentanaDeEntrar({ modo: "app", llave: f.llave, alEntrar: () => undefined, otrasFormas: () => undefined, entornoParaAbrir: entornoDeAbrir() });
    expect(document.querySelector(".dlg-h")?.textContent).toBe("Abrí Tinkazo en tu navegador");
    expect([...document.querySelectorAll(".dlg-pie button")].map((b) => b.textContent)).toEqual(["Abrir en el navegador", "Más formas de entrar"]);
    const principal = document.querySelector<HTMLButtonElement>(".dlg-pie .dlg-main");
    expect(principal?.textContent).toBe("Abrir en el navegador");
    expect(principal?.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
    expect(document.querySelector(".in-linea")?.textContent).not.toMatch(/cop/iu);
    expect(() => f.opciones()).not.toThrow();
    expect(f.opciones()).toBeNull();
  });

  it("en el navegador de una app con correo, el correo va enseguida de Abrir en el navegador y lleva a las otras formas", () => {
    const f = llaveFalsa();
    const otras = vi.fn();
    abrirVentanaDeEntrar({ modo: "app", llave: f.llave, alEntrar: () => undefined, otrasFormas: otras, conCorreo: true, entornoParaAbrir: entornoDeAbrir() });
    expect([...document.querySelectorAll(".dlg-pie button")].map((b) => b.textContent)).toEqual(["Abrir en el navegador", "Con mi correo"]);
    expect(document.querySelector(".in-linea")?.textContent).toContain("correo");
    [...document.querySelectorAll<HTMLButtonElement>(".dlg-pie button")][1]?.click();
    expect(otras).toHaveBeenCalledOnce();
    expect(document.querySelector(".in-ventana")).toBeNull();
  });

  it("en el navegador de una app, tocar Abrir en el navegador va al otro navegador con la dirección de la página", async () => {
    const f = llaveFalsa();
    const e = entornoDeAbrir();
    abrirVentanaDeEntrar({ modo: "app", llave: f.llave, alEntrar: () => undefined, otrasFormas: () => undefined, entornoParaAbrir: e });
    document.querySelector<HTMLButtonElement>(".dlg-pie .dlg-main")?.click();
    expect(e.idas).toHaveLength(1);
    expect(new URL(e.idas[0] ?? "").protocol).toBe("intent:");
    expect(new URL(e.idas[0] ?? "").host).toBe(location.host);
  });

  it("en el navegador de una app, si no se abrió y no se puede copiar, el enlace queda en un campo con su nombre, elegido para copiarlo", async () => {
    const f = llaveFalsa();
    const e = entornoDeAbrir({ salio: false, copia: false });
    abrirVentanaDeEntrar({ modo: "app", llave: f.llave, alEntrar: () => undefined, otrasFormas: () => undefined, entornoParaAbrir: e });
    const principal = document.querySelector<HTMLButtonElement>(".dlg-pie .dlg-main");
    principal?.click();
    await vi.waitFor(() => expect(principal?.textContent).toBe("Copiar el enlace"));
    principal?.click();
    await vi.waitFor(() => expect(document.querySelector(".in-ventana input[data-abrir-enlace]")).not.toBeNull());
    expect(document.querySelector(".in-estado")?.textContent).toBe("No se pudo copiar. Mantené apretado el enlace de abajo para copiarlo.");
    expect(document.querySelector(".in-estado")?.textContent).not.toContain("http");
    const campo = document.querySelector<HTMLInputElement>(".in-ventana input[data-abrir-enlace]");
    expect(campo?.readOnly).toBe(true);
    expect(campo?.value).toBe(location.href);
    expect(campo?.getAttribute("aria-label")).toBe("El enlace de esta página");
    expect(document.activeElement).toBe(campo);
  });

  /** La ventana de la otra forma de sellar: lo que anotan sus botones, y si ofrece preparar este aparato. */
  function otraForma(aparato?: "celular" | "compu"): string[] {
    const orden: string[] = [];
    abrirVentanaDeEntrar({
      modo: "proveedor",
      llave: null,
      alEntrar: () => undefined,
      otrasFormas: () => undefined,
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
    abrirVentanaDeEntrar({ modo: "proveedor", llave: null, alEntrar: () => undefined, otrasFormas: () => undefined, alProveedor: () => void abierta++ });
    [...document.querySelectorAll<HTMLButtonElement>(".dlg-pie button")].find((b) => b.textContent === "Ahora no")?.click();
    expect(abierta).toBe(0);
    expect(document.querySelector(".in-ventana")).toBeNull();
  });

  it("al renovar, Ahora no en lugar de Más formas, y sin la línea de los términos", () => {
    const f = llaveFalsa();
    let salteada = false;
    abrirVentanaDeEntrar({ modo: "renovar", llave: f.llave, alEntrar: () => undefined, otrasFormas: () => undefined, alSaltear: () => void (salteada = true) });
    expect(document.querySelector(".login-terminos")).toBeNull();
    const ahoraNo = [...document.querySelectorAll<HTMLButtonElement>(".dlg-pie button")].find((b) => b.textContent === "Ahora no");
    ahoraNo?.click();
    expect(salteada).toBe(true);
  });

  it("al renovar, cerrar con la X también cuenta como Ahora no, una sola vez, y entrar no", () => {
    const f = llaveFalsa();
    let salteadas = 0;
    abrirVentanaDeEntrar({ modo: "renovar", llave: f.llave, alEntrar: () => undefined, otrasFormas: () => undefined, alSaltear: () => void salteadas++ });
    document.querySelector<HTMLButtonElement>('[data-dlg="x"]')?.click();
    expect(salteadas).toBe(1);
    const g = llaveFalsa();
    abrirVentanaDeEntrar({ modo: "renovar", llave: g.llave, alEntrar: () => undefined, otrasFormas: () => undefined, alSaltear: () => void salteadas++ });
    [...document.querySelectorAll<HTMLButtonElement>(".dlg-pie button")].find((b) => b.textContent === "Ahora no")?.click();
    expect(salteadas).toBe(2);
    const k = llaveFalsa();
    abrirVentanaDeEntrar({ modo: "renovar", llave: k.llave, alEntrar: () => undefined, otrasFormas: () => undefined, alSaltear: () => void salteadas++ });
    k.opciones().alListo({ tipo: "sesion", sesion: { sesion: "tk1.a.b", vence: 9, sujeto: "a".repeat(64) }, nombre: "Ana", guardada: true });
    expect(salteadas).toBe(2);
  });

  it("si falla, Probar de nuevo va con los botones, fuera de la línea que se anuncia", () => {
    const f = llaveFalsa();
    abrirVentanaDeEntrar({ modo: "entrar", llave: f.llave, alEntrar: () => undefined, otrasFormas: () => undefined });
    f.opciones().alFallar({ motivo: "red", rearmado: false } as never);
    expect(document.querySelector('[role="status"] button')).toBeNull();
    expect([...document.querySelectorAll(".dlg-pie button")].map((b) => b.textContent)).toEqual(["Probar de nuevo", "Más formas de entrar"]);
    // Otra falla no suma otro botón.
    f.opciones().alFallar({ motivo: "red", rearmado: false } as never);
    expect(document.querySelectorAll(".dlg-pie button")).toHaveLength(2);
  });
});

describe("sin sacar a la persona del camino", () => {
  it("los términos se abren en otra pestaña, y el lector de pantalla lo dice", () => {
    const f = llaveFalsa();
    abrirVentanaDeEntrar({ modo: "entrar", llave: f.llave, alEntrar: () => undefined, otrasFormas: () => undefined });
    const a = document.querySelector<HTMLAnchorElement>(".login-terminos a");
    expect(a?.target).toBe("_blank");
    expect(a?.rel).toBe("noopener");
    expect(a?.getAttribute("aria-label")).toBe("Términos, en otra pestaña");
  });
});

describe("renovar es con la misma cuenta", () => {
  it("el ingreso de Google compara con el correo de la sesión", () => {
    const f = llaveFalsa();
    abrirVentanaDeEntrar({ modo: "renovar", llave: f.llave, alEntrar: () => undefined, otrasFormas: () => undefined, alSaltear: () => undefined, correoDeLaSesion: () => "ana@example.org", sujetoDeLaSesion: "a".repeat(64) });
    expect(f.opciones().correoDeLaSesion?.()).toBe("ana@example.org");
  });

  it("otra cuenta no entra: lo dice, deja probar de nuevo y la ventana sigue abierta", () => {
    const f = llaveFalsa();
    const entradas: Entrada[] = [];
    abrirVentanaDeEntrar({ modo: "renovar", llave: f.llave, alEntrar: (e) => entradas.push(e), otrasFormas: () => undefined, alSaltear: () => undefined, sujetoDeLaSesion: "a".repeat(64) });
    f.opciones().alListo({ tipo: "sesion", sesion: { sesion: "tk1.a.b", vence: 9, sujeto: "b".repeat(64) }, nombre: "Beto", guardada: true });
    expect(entradas).toEqual([]);
    expect(document.querySelector(".in-ventana")).not.toBeNull();
    expect(document.querySelector(".in-estado")?.textContent).toBe("Esa no es la cuenta con la que entraste. Elegí la misma.");
    expect([...document.querySelectorAll(".dlg-pie button")].map((b) => b.textContent)).toContain("Probar de nuevo");
    // La misma cuenta, sí.
    f.opciones().alListo({ tipo: "sesion", sesion: { sesion: "tk1.a.b", vence: 9, sujeto: "a".repeat(64) }, nombre: "Ana", guardada: true });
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
  it("si lo de la llave no llega, Probar de nuevo lo vuelve a pedir y monta el botón de Google, con Más formas como segunda salida", async () => {
    const f = llaveFalsa();
    let pedidos = 0;
    abrirVentanaDeEntrar({
      modo: "entrar",
      llave: Promise.resolve(null),
      otraVezLaLlave: async () => (pedidos++, f.llave),
      alEntrar: () => undefined,
      otrasFormas: () => undefined,
    });
    await vi.waitFor(() => expect(document.querySelector(".in-estado")?.textContent).toBe("No pudimos entrar. Probá de nuevo."));
    expect([...document.querySelectorAll(".dlg-pie button")].map((b) => b.textContent)).toEqual(["Probar de nuevo", "Más formas de entrar"]);
    // Con su código de soporte: la falla es nuestra.
    expect(avisos).toEqual([["SITIO-04", "entrar"]]);
    document.querySelector<HTMLButtonElement>(".dlg-pie button")?.click();
    await vi.waitFor(() => expect(f.opciones()?.proposito).toBe("entrar"));
    expect(pedidos).toBe(1);
    expect(document.querySelector(".in-estado")?.textContent).toBe("");
    expect([...document.querySelectorAll(".dlg-pie button")].map((b) => b.textContent)).toEqual(["Más formas de entrar"]);
  });

  it("si al pedirlo otra vez tampoco llega, lo dice de nuevo y deja Probar de nuevo otra vez", async () => {
    let pedidos = 0;
    abrirVentanaDeEntrar({ modo: "entrar", llave: Promise.resolve(null), otraVezLaLlave: async () => (pedidos++, null), alEntrar: () => undefined, otrasFormas: () => undefined });
    await vi.waitFor(() => expect(document.querySelector(".dlg-pie button")?.textContent).toBe("Probar de nuevo"));
    document.querySelector<HTMLButtonElement>(".dlg-pie button")?.click();
    await vi.waitFor(() => expect(pedidos).toBe(1));
    await vi.waitFor(() => expect(document.querySelector(".in-estado")?.textContent).toBe("No pudimos entrar. Probá de nuevo."));
    expect([...document.querySelectorAll(".dlg-pie button")].map((b) => b.textContent)).toEqual(["Probar de nuevo", "Más formas de entrar"]);
  });

  it("una falla al entrar avisa con el código de su causa, y lo de la persona también lleva su clave", () => {
    const f = llaveFalsa();
    abrirVentanaDeEntrar({ modo: "entrar", llave: f.llave, alEntrar: () => undefined, otrasFormas: () => undefined });
    f.opciones().alFallar({ motivo: "servicio", rearmado: false } as never);
    f.opciones().alFallar({ motivo: "otra-persona", rearmado: false } as never);
    expect(avisos).toEqual([
      ["llErrServicio", "entrar"],
      ["llErrOtraPersona", "entrar"],
    ]);
  });

  it("la línea que se anuncia no se esconde cuando está vacía: un lector de pantalla oye su primer mensaje", async () => {
    const { readFileSync } = await import("node:fs");
    const { resolve } = await import("node:path");
    const css = readFileSync(resolve(process.cwd(), "src/ingreso/ingreso.css"), "utf8");
    const reglas = [...css.matchAll(/([^{}]*\.in-estado[^{}]*)\{([^}]*)\}/gu)];
    expect(reglas.length).toBeGreaterThan(0);
    for (const [, selector, cuerpo] of reglas) expect(`${selector}{${cuerpo}}`).not.toMatch(/display:\s*none|visibility:\s*hidden/u);
  });

  it("la otra forma de sellar se recorre entera y deja la principal a la vista con el zoom al 200 % (#694)", async () => {
    abrirVentanaDeEntrar({ modo: "proveedor", llave: null, alEntrar: () => undefined, otrasFormas: () => undefined, preparar: { aparato: "celular", alTocar: () => undefined } });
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
