// @vitest-environment jsdom
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { OpcionesDelIngreso } from "../llave/ingreso";
import { setLang } from "../i18n";
import { abrirVentanaDeEntrar, type LlaveParaLaVentana } from "./ventana";
import { bajarElPiloto } from "./piloto-bajado";

const avisos = vi.hoisted(() => [] as [string, string][]);
vi.mock("../errores/aviso", () => ({ avisarError: (clave: string, lugar: string) => void avisos.push([clave, lugar]) }));

/**
 * La ventana de entrar con el piloto de la cuenta (#662): A1 (Entrá con Google, con la llama y Entrar con mi correo en lugar de Más
 * formas), su fallo (Probar de nuevo, Entrar con mi correo y Seguir en Prueba, gratis) y A2 (el correo en la misma ventana, en dos
 * pasos, con el aviso de Gmail). Sin el piloto, la de main.
 */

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

// Lo del piloto baja aparte (`piloto-bajado.ts`): quien abre la ventana con el piloto lo espera antes (`entrada.ts`).
beforeAll(async () => {
  await bajarElPiloto();
});

beforeEach(() => {
  document.body.innerHTML = "";
  avisos.length = 0;
});

const titulo = (): string => document.querySelector(".dlg-h")?.textContent ?? "";
/** Los botones a la vista, con su nombre: el texto, o la etiqueta si es solo un ícono. */
const botones = (): string[] =>
  [...document.querySelectorAll<HTMLButtonElement>(".in-ventana button, .dlg-pie button")]
    .filter((b) => !b.closest("[hidden]") && !b.hidden)
    .map((b) => b.textContent?.trim() || b.getAttribute("aria-label") || "");
const escribir = (sel: string, valor: string): void => {
  const i = document.querySelector<HTMLInputElement>(sel) as HTMLInputElement;
  i.value = valor;
  i.dispatchEvent(new Event("input", { bubbles: true }));
};
const enviar = (): void => void document.querySelector<HTMLFormElement>(".cu-form")?.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
async function hasta(cumple: () => boolean): Promise<void> {
  await vi.waitFor(() => expect(cumple()).toBe(true));
}

describe("A1, la ventana de entrar con el piloto", () => {
  it("Entrá con Google, la llama que saluda en su camino de dos paradas, los términos y Entrar con mi correo, sin Más formas", () => {
    const f = llaveFalsa();
    abrirVentanaDeEntrar({ modo: "entrar", llave: f.llave, alEntrar: () => undefined, otrasFormas: () => undefined, piloto: true });
    expect(titulo()).toBe("Entrá con Google");
    expect(document.querySelector(".in-linea")?.textContent).toBe("Sorteos guardados que cualquiera puede comprobar.");
    const llama = document.querySelector<HTMLElement>(".in-ventana .llg");
    expect(llama?.dataset.pose).toBe("saluda");
    expect(llama?.querySelector(".llg-paso")?.getAttribute("aria-valuenow")).toBe("1");
    expect(llama?.querySelector(".llg-paso")?.getAttribute("aria-valuemax")).toBe("2");
    expect(document.querySelector(".login-terminos")?.textContent).toBe("Al continuar aceptás los términos.");
    expect(botones()).toEqual(["Entrar con mi correo", "Tengo una billetera"]);
    expect(document.body.textContent).not.toMatch(/Más formas|Pollar|Prueba/u);
    expect(f.opciones().proposito).toBe("entrar");
  });

  it("quien entra con una billetera de Stellar tiene su camino: Tengo una billetera abre la ventana de siempre, con todas sus formas", () => {
    const otras = vi.fn();
    const correo = { mandar: async () => undefined, entrar: async () => undefined };
    abrirVentanaDeEntrar({ modo: "entrar", llave: llaveFalsa().llave, alEntrar: () => undefined, otrasFormas: otras, piloto: true, correo });
    const billetera = document.querySelector<HTMLButtonElement>(".dlg-pie .cu-billetera");
    expect(billetera).not.toBeNull();
    // No es la principal, y su nombre es el texto que se ve: en el celular nadie adivina un dibujo.
    expect(billetera?.classList.contains("dlg-main")).toBe(false);
    expect(billetera?.parentElement?.querySelector(".cu-correo")).not.toBeNull();
    expect(billetera?.textContent?.trim()).toBe("Tengo una billetera");
    expect(billetera?.hasAttribute("aria-label")).toBe(false);
    expect(billetera?.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
    expect(document.querySelectorAll(".dlg-main").length).toBe(0);
    billetera?.click();
    expect(otras).toHaveBeenCalledTimes(1);
    // Con la línea de los términos a la vista: quedan aceptados.
    expect(otras).toHaveBeenCalledWith(true);
    expect(document.querySelector(".in-ventana")).toBeNull();
  });

  it("Tengo una billetera sigue si Google no carga, y en inglés se llama Use my wallet", () => {
    const otras = vi.fn();
    const sinGoogle = { llave: null, otraVezLaLlave: async () => null, alPrueba: () => undefined };
    abrirVentanaDeEntrar({ modo: "entrar", ...sinGoogle, alEntrar: () => undefined, otrasFormas: otras, piloto: true });
    document.querySelector<HTMLButtonElement>(".dlg-pie .cu-billetera")?.click();
    expect(otras).toHaveBeenCalledTimes(1);
    // Sin Google la línea de los términos no estaba a la vista: no se aceptan acá, y la ventana de siempre pinta la suya.
    expect(otras).toHaveBeenCalledWith(false);
    setLang("en");
    try {
      abrirVentanaDeEntrar({ modo: "entrar", llave: llaveFalsa().llave, alEntrar: () => undefined, otrasFormas: () => undefined, piloto: true });
      expect(botones()).toEqual(["Use my email", "Use my wallet"]);
    } finally {
      setLang("es");
    }
  });

  it("si Google no carga: No pudimos abrir Google, con Probar de nuevo, Entrar con mi correo y Seguir en Prueba, gratis", async () => {
    const aPrueba = vi.fn();
    abrirVentanaDeEntrar({ modo: "entrar", llave: null, alEntrar: () => undefined, otrasFormas: () => undefined, otraVezLaLlave: async () => null, piloto: true, alPrueba: aPrueba });
    expect(titulo()).toBe("No pudimos abrir Google");
    expect(document.querySelector(".in-linea")?.textContent).toBe("Revisá tu conexión.");
    expect(botones()).toEqual(["Probar de nuevo", "Entrar con mi correo", "Tengo una billetera", "Seguir en Prueba, gratis"]);
    expect(avisos).toEqual([["SITIO-04", "entrar"]]);
    // Sin Google no se acepta nada acá: la línea de los términos vuelve con el correo.
    expect(document.querySelector<HTMLElement>(".login-terminos")?.hidden).toBe(true);
    [...document.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent === "Seguir en Prueba, gratis")?.click();
    expect(aPrueba).toHaveBeenCalledTimes(1);
  });

  it("tras Probar de nuevo el foco no se pierde: va al título, y si Google sigue sin cargar, el título vuelve a anunciarse", async () => {
    abrirVentanaDeEntrar({ modo: "entrar", llave: null, alEntrar: () => undefined, otrasFormas: () => undefined, otraVezLaLlave: async () => null, piloto: true, alPrueba: () => undefined });
    const t = document.querySelector<HTMLElement>(".dlg-h") as HTMLElement;
    let llegadas = 0;
    t.addEventListener("focus", () => void llegadas++);
    const probar = [...document.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent === "Probar de nuevo");
    probar?.focus();
    probar?.click();
    expect(document.activeElement).toBe(t);
    expect(llegadas).toBe(1);
    await hasta(() => titulo() === "No pudimos abrir Google" && botones().includes("Probar de nuevo"));
    expect(document.activeElement).toBe(t);
    expect(llegadas).toBe(2);
  });

  it("Entrar con mi correo abre el correo en la misma ventana, y Volver vuelve a Google sin rehacer nada", () => {
    const otras = vi.fn();
    const f = llaveFalsa();
    abrirVentanaDeEntrar({ modo: "entrar", llave: f.llave, alEntrar: () => undefined, otrasFormas: otras, piloto: true, correo: { mandar: async () => undefined, entrar: async () => undefined } });
    [...document.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent === "Entrar con mi correo")?.click();
    expect(otras).not.toHaveBeenCalled();
    expect(document.querySelectorAll(".in-ventana").length).toBe(1);
    expect(titulo()).toBe("Entrá con tu correo");
    expect(document.querySelector<HTMLLabelElement>(".cu-form label")?.textContent).toBe("Tu correo");
    expect(botones()).toEqual(["Volver", "Mandame el código"]);
    expect(document.querySelector(".login-terminos")?.textContent).toBe("Al continuar aceptás los términos.");
    [...document.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent === "Volver")?.click();
    expect(titulo()).toBe("Entrá con Google");
    expect(botones()).toEqual(["Entrar con mi correo", "Tengo una billetera"]);
  });

  it("con el correo: manda el código, pide el código con el correo tapado y entra en la misma ventana", async () => {
    const mandados: string[] = [];
    const entradas: string[] = [];
    abrirVentanaDeEntrar({
      modo: "entrar",
      llave: llaveFalsa().llave,
      alEntrar: () => undefined,
      otrasFormas: () => undefined,
      piloto: true,
      correo: { mandar: async (m) => void mandados.push(m), entrar: async (c, cerrar) => void (entradas.push(c), cerrar()) },
    });
    [...document.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent === "Entrar con mi correo")?.click();
    escribir(".cu-form input", "nora@example.org");
    enviar();
    await hasta(() => titulo() === "Escribí el código");
    expect(mandados).toEqual(["nora@example.org"]);
    expect(document.querySelector(".in-linea")?.textContent).toBe("Te lo mandamos a n•••@example.org.");
    expect(botones()).toEqual(["Volver", "Entrar", "Mandar otro código"]);
    escribir(".cu-form input", "123 456");
    enviar();
    await hasta(() => entradas.length === 1);
    expect(entradas).toEqual(["123456"]);
    expect(document.querySelector(".in-ventana")).toBeNull();
  });

  it("con un Gmail manda el código en el mismo toque, y el aviso de que es mejor entrar con Google queda como línea", async () => {
    const mandados: string[] = [];
    abrirVentanaDeEntrar({ modo: "entrar", llave: llaveFalsa().llave, alEntrar: () => undefined, otrasFormas: () => undefined, piloto: true, correo: { mandar: async (m) => void mandados.push(m), entrar: async () => undefined } });
    [...document.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent === "Entrar con mi correo")?.click();
    escribir(".cu-form input", "ana@gmail.com");
    enviar();
    await hasta(() => titulo() === "Escribí el código");
    expect(mandados).toEqual(["ana@gmail.com"]);
    await hasta(() => document.querySelector(".cu-aviso")?.textContent === "Con Gmail, mejor entrá con Google.");
    // El consejo trae su acción: Entrar con Google vuelve en un toque a la ventana con el botón de Google. Ocupa el lugar de Mandar otro
    // código, para que la pantalla no pase las 25 palabras.
    expect(botones()).toEqual(["Volver", "Entrar", "Entrar con Google"]);
    [...document.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent === "Entrar con Google")?.click();
    expect(titulo()).toBe("Entrá con Google");
    expect(botones()).toEqual(["Entrar con mi correo", "Tengo una billetera"]);
    expect(document.querySelector(".cu-form")).toBeNull();
  });

  it("un correo sin la @ o sin el final dice qué revisar, marca el campo y deja el foco ahí", () => {
    abrirVentanaDeEntrar({ modo: "entrar", llave: llaveFalsa().llave, alEntrar: () => undefined, otrasFormas: () => undefined, piloto: true, correo: { mandar: async () => undefined, entrar: async () => undefined } });
    [...document.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent === "Entrar con mi correo")?.click();
    escribir(".cu-form input", "nora@example");
    enviar();
    const input = document.querySelector<HTMLInputElement>(".cu-form input");
    expect(document.querySelector(".cu-form .login-err")?.textContent).toBe("Revisá la @ y el final, como .com.");
    expect(input?.getAttribute("aria-invalid")).toBe("true");
    expect(document.activeElement).toBe(input);
    escribir(".cu-form input", "nora@example.org");
    expect(input?.hasAttribute("aria-invalid")).toBe(false);
  });

  it("Entrar con un código corto no queda mudo: dice que faltan números, marca el campo y no entra", async () => {
    const entradas: string[] = [];
    abrirVentanaDeEntrar({ modo: "entrar", llave: llaveFalsa().llave, alEntrar: () => undefined, otrasFormas: () => undefined, piloto: true, correo: { mandar: async () => undefined, entrar: async (c) => void entradas.push(c) } });
    [...document.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent === "Entrar con mi correo")?.click();
    escribir(".cu-form input", "nora@example.org");
    enviar();
    await hasta(() => titulo() === "Escribí el código");
    escribir(".cu-form input", "123");
    enviar();
    const input = document.querySelector<HTMLInputElement>(".cu-form input");
    const error = document.querySelector<HTMLElement>(".cu-form .login-err");
    expect(error?.hidden).toBe(false);
    expect(error?.getAttribute("role")).toBe("alert");
    expect(error?.textContent).toBe("Al código le faltan números.");
    expect(input?.getAttribute("aria-invalid")).toBe("true");
    expect(document.activeElement).toBe(input);
    expect(entradas).toEqual([]);
  });

  it("cada fallo del correo le pasa a la página el error, la causa y el paso, para la salida sin internet, y cada intento la suelta", async () => {
    const fallos: Array<[HTMLElement, unknown, string]> = [];
    const intentos: HTMLElement[] = [];
    let cerrar: (() => void) | null = null;
    const corte = new Error("Failed to fetch");
    let mandarFalla = true;
    abrirVentanaDeEntrar({
      modo: "entrar",
      llave: llaveFalsa().llave,
      alEntrar: () => undefined,
      otrasFormas: () => undefined,
      piloto: true,
      correo: {
        mandar: async () => (mandarFalla ? Promise.reject(corte) : undefined),
        entrar: async () => Promise.reject(corte),
        alIntentar: (e) => void intentos.push(e),
        alFallar: (e, err, paso, c) => {
          fallos.push([e, err, paso]);
          cerrar = c;
        },
      },
    });
    [...document.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent === "Entrar con mi correo")?.click();
    escribir(".cu-form input", "nora@example.org");
    enviar();
    await hasta(() => fallos.length === 1);
    const errorDelCorreo = document.querySelector<HTMLElement>(".cu-form .login-err");
    expect(fallos[0]).toEqual([errorDelCorreo, corte, "enviar"]);
    expect(intentos.at(-1)).toBe(errorDelCorreo);
    expect(typeof cerrar).toBe("function");
    // Al escribir, lo que se sumó al error se va.
    const antes = intentos.length;
    escribir(".cu-form input", "nora@example.org");
    expect(intentos.length).toBeGreaterThan(antes);
    mandarFalla = false;
    enviar();
    await hasta(() => titulo() === "Escribí el código");
    escribir(".cu-form input", "123456");
    enviar();
    await hasta(() => fallos.length === 2);
    expect(fallos[1]?.[2]).toBe("verificar");
    expect(fallos[1]?.[0]).toBe(document.querySelector(".cu-form .login-err"));
    // Mandar otro código que falla también suma la salida.
    mandarFalla = true;
    [...document.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent === "Mandar otro código")?.click();
    await hasta(() => fallos.length === 3);
    expect(fallos[2]?.[2]).toBe("enviar");
  });

  it("si mandar el código falla, lo dice en la misma ventana y deja probar otra vez", async () => {
    abrirVentanaDeEntrar({
      modo: "entrar",
      llave: llaveFalsa().llave,
      alEntrar: () => undefined,
      otrasFormas: () => undefined,
      piloto: true,
      correo: { mandar: async () => Promise.reject(new Error("Failed to fetch")), entrar: async () => undefined },
    });
    [...document.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent === "Entrar con mi correo")?.click();
    escribir(".cu-form input", "nora@example.org");
    enviar();
    await hasta(() => !!document.querySelector<HTMLElement>(".cu-form .login-err:not([hidden])")?.textContent);
    expect(titulo()).toBe("Entrá con tu correo");
    expect(document.querySelector<HTMLButtonElement>(".cu-form button[type=submit]")?.disabled).toBe(false);
  });
});

describe("el correo en la misma ventana: Volver, el foco y el fallo de Google", () => {
  const tocar = (texto: string): void => [...document.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent === texto)?.click();
  /** La ventana con el piloto, Google listo y un correo que contesta enseguida. */
  const abrirConElCorreo = (): void => {
    const correo = { mandar: async () => undefined, entrar: async () => undefined };
    const nada = (): void => undefined;
    abrirVentanaDeEntrar({ modo: "entrar", llave: llaveFalsa().llave, alEntrar: nada, otrasFormas: nada, piloto: true, correo });
  };

  it("si Google no cargó, el paso del correo no dice que pruebe de nuevo, y Volver deja el fallo como estaba", () => {
    abrirVentanaDeEntrar({ modo: "entrar", llave: null, alEntrar: () => undefined, otrasFormas: () => undefined, otraVezLaLlave: async () => null, piloto: true, alPrueba: () => undefined, correo: { mandar: async () => undefined, entrar: async () => undefined } });
    tocar("Entrar con mi correo");
    expect(titulo()).toBe("Entrá con tu correo");
    expect(document.querySelector(".in-linea")?.textContent).toBe("Sorteos guardados que cualquiera puede comprobar.");
    tocar("Volver");
    expect(titulo()).toBe("No pudimos abrir Google");
    expect(document.querySelector(".in-linea")?.textContent).toBe("Revisá tu conexión.");
  });

  it("Volver deja el foco en Entrar con mi correo", () => {
    abrirVentanaDeEntrar({ modo: "entrar", llave: llaveFalsa().llave, alEntrar: () => undefined, otrasFormas: () => undefined, piloto: true, correo: { mandar: async () => undefined, entrar: async () => undefined } });
    tocar("Entrar con mi correo");
    const volver = [...document.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent === "Volver");
    volver?.focus();
    volver?.click();
    expect((document.activeElement as HTMLElement | null)?.textContent).toBe("Entrar con mi correo");
  });

  it("en el paso del código, Volver lleva al correo con lo que se escribió", async () => {
    abrirVentanaDeEntrar({ modo: "entrar", llave: llaveFalsa().llave, alEntrar: () => undefined, otrasFormas: () => undefined, piloto: true, correo: { mandar: async () => undefined, entrar: async () => undefined } });
    tocar("Entrar con mi correo");
    escribir(".cu-form input", "nora@example.org");
    enviar();
    await hasta(() => titulo() === "Escribí el código");
    tocar("Volver");
    expect(titulo()).toBe("Entrá con tu correo");
    expect(document.querySelector<HTMLInputElement>(".cu-form input")?.value).toBe("nora@example.org");
    expect(botones()).toEqual(["Volver", "Mandame el código"]);
    tocar("Volver");
    expect(titulo()).toBe("Entrá con Google");
  });

  it("con un Gmail, Volver desde el código lleva al correo sin dejar Entrar con Google del código", async () => {
    abrirConElCorreo();
    tocar("Entrar con mi correo");
    escribir(".cu-form input", "ana@gmail.com");
    enviar();
    await hasta(() => titulo() === "Escribí el código");
    expect(document.querySelector(".cu-a-google")).not.toBeNull();
    tocar("Volver");
    expect(titulo()).toBe("Entrá con tu correo");
    expect(document.querySelector(".cu-a-google")).toBeNull();
    expect(botones()).toEqual(["Volver", "Mandame el código"]);
    // Otra vez al código con el mismo Gmail: una sola Entrar con Google.
    enviar();
    await hasta(() => titulo() === "Escribí el código");
    expect(document.querySelectorAll(".cu-a-google").length).toBe(1);
  });

  it("con un Gmail, el aviso entra en su región viva cuando ya está puesta y el foco ya llegó al código: así el lector lo dice", async () => {
    abrirConElCorreo();
    tocar("Entrar con mi correo");
    escribir(".cu-form input", "ana@gmail.com");
    // Cómo estaba la región del aviso cuando el foco llegó al campo del código.
    const alLlegarElFoco: Array<{ puesta: boolean; texto: string }> = [];
    const mirar = (e: FocusEvent): void => {
      const campo = e.target instanceof HTMLInputElement ? e.target : null;
      const form = campo?.closest("form");
      if (!form || form.querySelector("label")?.textContent !== "Código") return;
      const aviso = form.querySelector<HTMLElement>(".cu-aviso");
      alLlegarElFoco.push({ puesta: !!aviso?.isConnected && aviso.getAttribute("role") === "status", texto: aviso?.textContent ?? "" });
    };
    document.addEventListener("focus", mirar, true);
    try {
      enviar();
      await hasta(() => titulo() === "Escribí el código");
      // La región ya estaba en la ventana y vacía: nada que el foco tape.
      expect(alLlegarElFoco).toEqual([{ puesta: true, texto: "" }]);
      // Después entra el aviso: un cambio de la región, que se anuncia sin cortar el nombre del campo.
      await hasta(() => document.querySelector(".cu-aviso")?.textContent === "Con Gmail, mejor entrá con Google.");
      expect(document.activeElement?.closest("form")?.querySelector("label")?.textContent).toBe("Código");
    } finally {
      document.removeEventListener("focus", mirar, true);
    }
  });

  it("con Google lento, su fallo no pisa el correo que se está escribiendo: se dice al volver", async () => {
    let soltar: (l: LlaveParaLaVentana | null) => void = () => undefined;
    const llave = new Promise<LlaveParaLaVentana | null>((r) => {
      soltar = r;
    });
    abrirVentanaDeEntrar({ modo: "entrar", llave, alEntrar: () => undefined, otrasFormas: () => undefined, otraVezLaLlave: async () => null, piloto: true, alPrueba: () => undefined, correo: { mandar: async () => undefined, entrar: async () => undefined } });
    tocar("Entrar con mi correo");
    escribir(".cu-form input", "nora@exa");
    soltar(null);
    await hasta(() => document.querySelector(".in-google")?.hasAttribute("aria-busy") === false);
    expect(titulo()).toBe("Entrá con tu correo");
    expect(document.querySelector(".in-linea")?.textContent).toBe("Sorteos guardados que cualquiera puede comprobar.");
    expect(document.querySelector<HTMLElement>(".login-terminos")?.hidden).toBe(false);
    expect(botones()).toEqual(["Volver", "Mandame el código"]);
    expect(document.querySelector<HTMLInputElement>(".cu-form input")?.value).toBe("nora@exa");
    tocar("Volver");
    expect(titulo()).toBe("No pudimos abrir Google");
    expect(botones()).toEqual(["Probar de nuevo", "Entrar con mi correo", "Tengo una billetera", "Seguir en Prueba, gratis"]);
    expect(avisos).toEqual([["SITIO-04", "entrar"]]);
  });
});

describe("el correo en la misma ventana: lo que contesta tarde, el foco al volver con Google y las palabras", () => {
  const tocar = (texto: string): void => [...document.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent === texto)?.click();
  /** Las palabras a la vista en la ventana, como las cuenta el medidor (docs/ux.md): sin lo escondido ni lo que es solo para el lector. */
  async function palabrasALaVista(): Promise<number> {
    const ruta = "../../scripts/lib/palabras-a-la-vista.mjs";
    const { contarPalabras } = (await import(/* @vite-ignore */ ruta)) as { contarPalabras: (t: string) => number };
    const card = document.querySelector(".dlg-card");
    const textos: string[] = [];
    const caminar = document.createTreeWalker(card ?? document.body, NodeFilter.SHOW_TEXT);
    for (let n = caminar.nextNode(); n; n = caminar.nextNode()) {
      const el = n.parentElement;
      if (!el || el.closest("[hidden], .llg, .dlg-x, [aria-hidden='true']")) continue;
      textos.push(n.textContent ?? "");
    }
    return contarPalabras(textos.join(" "));
  }

  it("Volver mientras se manda el código: la respuesta que llega tarde no pone el paso del código en la ventana de Google", async () => {
    let soltar: () => void = () => undefined;
    const correo = { mandar: () => new Promise<void>((r) => (soltar = r)), entrar: async () => undefined };
    const nada = (): void => undefined;
    abrirVentanaDeEntrar({ modo: "entrar", llave: llaveFalsa().llave, alEntrar: nada, otrasFormas: nada, piloto: true, correo });
    tocar("Entrar con mi correo");
    escribir(".cu-form input", "ana@example.org");
    enviar();
    tocar("Volver");
    expect(titulo()).toBe("Entrá con Google");
    soltar();
    await Promise.resolve();
    await Promise.resolve();
    expect(titulo()).toBe("Entrá con Google");
    expect(document.querySelector(".in-linea")?.textContent).toBe("Sorteos guardados que cualquiera puede comprobar.");
    expect(document.querySelector(".cu-form")).toBeNull();
  });

  it("con un Gmail, Entrar con Google deja el foco en el título de la ventana, no en Entrar con mi correo", async () => {
    const correo = { mandar: async () => undefined, entrar: async () => undefined };
    const nada = (): void => undefined;
    abrirVentanaDeEntrar({ modo: "entrar", llave: llaveFalsa().llave, alEntrar: nada, otrasFormas: nada, piloto: true, correo });
    tocar("Entrar con mi correo");
    escribir(".cu-form input", "ana@gmail.com");
    enviar();
    await hasta(() => titulo() === "Escribí el código");
    tocar("Entrar con Google");
    expect(titulo()).toBe("Entrá con Google");
    expect(document.activeElement).toBe(document.querySelector(".dlg-h"));
  });

  for (const idioma of ["es", "en"] as const) {
    it(`la ventana de entrar, su fallo y la de dentro de una app tienen 25 palabras o menos, con Tengo una billetera a la vista (${idioma})`, async () => {
      setLang(idioma);
      try {
        const nada = (): void => undefined;
        const correo = { mandar: async () => undefined, entrar: async () => undefined };
        // El botón de Google lo escribe Google, con sus tres palabras (Continuar con Google).
        const google = 3;
        abrirVentanaDeEntrar({ modo: "entrar", llave: llaveFalsa().llave, alEntrar: nada, otrasFormas: nada, piloto: true, correo });
        expect((await palabrasALaVista()) + google, "entrar").toBeLessThanOrEqual(25);
        document.body.innerHTML = "";
        abrirVentanaDeEntrar({ modo: "entrar", llave: null, alEntrar: nada, otrasFormas: nada, otraVezLaLlave: async () => null, piloto: true, correo, alPrueba: nada });
        expect(await palabrasALaVista(), "sin Google").toBeLessThanOrEqual(25);
        document.body.innerHTML = "";
        const entornoParaAbrir = { ua: "Android Instagram", ir: nada, copiar: async () => true, seFue: async () => true };
        abrirVentanaDeEntrar({ modo: "app", llave: null, alEntrar: nada, otrasFormas: nada, piloto: true, correo, entornoParaAbrir });
        expect(await palabrasALaVista(), "dentro de una app").toBeLessThanOrEqual(25);
      } finally {
        setLang("es");
      }
    });

    it(`el paso del código tiene 25 palabras o menos, con un Gmail y después de mandar otro código (${idioma})`, async () => {
      setLang(idioma);
      try {
        const correo = { mandar: async () => undefined, entrar: async () => undefined };
        const nada = (): void => undefined;
        abrirVentanaDeEntrar({ modo: "entrar", llave: llaveFalsa().llave, alEntrar: nada, otrasFormas: nada, piloto: true, correo });
        tocar(idioma === "en" ? "Use my email" : "Entrar con mi correo");
        escribir(".cu-form input", "ana@gmail.com");
        enviar();
        await hasta(() => document.querySelector(".cu-aviso")?.textContent !== "");
        expect(await palabrasALaVista(), "con un Gmail").toBeLessThanOrEqual(25);
        tocar(idioma === "en" ? "Back" : "Volver");
        escribir(".cu-form input", "nora@example.org");
        enviar();
        await hasta(() => document.querySelector(".cu-otro") !== null);
        tocar(idioma === "en" ? "Send another code" : "Mandar otro código");
        await hasta(() => document.querySelector(".cu-aviso")?.textContent !== "");
        expect(await palabrasALaVista(), "después de mandar otro código").toBeLessThanOrEqual(25);
      } finally {
        setLang("es");
      }
    });
  }
});

describe("dentro de una app, con el piloto", () => {
  it("Entrar con mi correo y Tengo una billetera en lugar de Más formas de entrar, y el correo muestra los términos antes de aceptar", () => {
    const correo = { mandar: async () => undefined, entrar: async () => undefined };
    const nada = (): void => undefined;
    abrirVentanaDeEntrar({ modo: "app", llave: null, alEntrar: nada, otrasFormas: nada, piloto: true, correo });
    expect(titulo()).toBe("Abrí Tinkazo en tu navegador");
    expect(botones()).toEqual(["Copiar el enlace", "Entrar con mi correo", "Tengo una billetera"]);
    expect(document.body.textContent).not.toMatch(/Más formas/u);
    // Los términos no están a la vista hasta que se entra con el correo.
    expect(document.querySelector<HTMLElement>(".login-terminos")?.hidden).toBe(true);
    [...document.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent === "Entrar con mi correo")?.click();
    expect(titulo()).toBe("Entrá con tu correo");
    expect(document.querySelector<HTMLElement>(".login-terminos")?.hidden).toBe(false);
    expect(botones()).toEqual(["Volver", "Mandame el código"]);
  });

  it("Tengo una billetera, sin los términos a la vista, no los da por aceptados", () => {
    const vistos: Array<boolean | undefined> = [];
    abrirVentanaDeEntrar({ modo: "app", llave: null, alEntrar: () => undefined, otrasFormas: (v) => void vistos.push(v), piloto: true });
    document.querySelector<HTMLButtonElement>(".cu-billetera")?.click();
    expect(vistos).toEqual([false]);
  });

  it("el enlace que se copia para abrir en el navegador lleva la marca del piloto: la otra pestaña no lo pierde", async () => {
    const copiados: string[] = [];
    const nav = globalThis.navigator as unknown as Record<string, unknown>;
    // Se intenta copiar (se anota) y no anda: el enlace queda también en su campo.
    Object.defineProperty(nav, "clipboard", { value: { writeText: async (x: string) => (copiados.push(x), Promise.reject(new Error("no"))) }, configurable: true });
    const exec = (document as unknown as { execCommand?: unknown }).execCommand;
    (document as unknown as { execCommand: () => boolean }).execCommand = () => false;
    try {
      abrirVentanaDeEntrar({ modo: "app", llave: null, alEntrar: () => undefined, otrasFormas: () => undefined, piloto: true });
      [...document.querySelectorAll<HTMLButtonElement>(".dlg-pie button")].find((b) => b.textContent === "Copiar el enlace")?.click();
      await vi.waitFor(() => expect(document.querySelector("input[data-abrir-enlace]")).not.toBeNull());
      expect(copiados).toHaveLength(1);
      const copiado = new URL(copiados[0] as string);
      expect(copiado.searchParams.get("piloto")).toBe("cuenta");
      expect(copiado.origin).toBe(new URL(location.href).origin);
      expect(new URL(document.querySelector<HTMLInputElement>("input[data-abrir-enlace]")?.value ?? "").searchParams.get("piloto")).toBe("cuenta");
    } finally {
      delete nav.clipboard;
      (document as unknown as { execCommand?: unknown }).execCommand = exec;
    }
  });

  it("con el ingreso propio solo en piloto, el enlace no lleva la marca de la cuenta: en el otro navegador no valdría sin la del ingreso", async () => {
    // Con la bandera en piloto, la marca de la cuenta vale solo con la marca del ingreso, que vive en este navegador y no viaja en el
    // enlace (`?piloto=` lleva un solo valor). El enlace es la dirección de esta página, como sin el piloto.
    vi.stubEnv("VITE_INGRESO_PROPIO", "piloto");
    const copiados: string[] = [];
    const nav = globalThis.navigator as unknown as Record<string, unknown>;
    Object.defineProperty(nav, "clipboard", { value: { writeText: async (x: string) => void copiados.push(x) }, configurable: true });
    try {
      abrirVentanaDeEntrar({ modo: "app", llave: null, alEntrar: () => undefined, otrasFormas: () => undefined, piloto: true });
      [...document.querySelectorAll<HTMLButtonElement>(".dlg-pie button")].find((b) => b.textContent === "Copiar el enlace")?.click();
      await vi.waitFor(() => expect(copiados).toHaveLength(1));
      expect(copiados[0]).toBe(location.href);
      expect(new URL(copiados[0] as string).searchParams.has("piloto")).toBe(false);
    } finally {
      delete nav.clipboard;
      vi.unstubAllEnvs();
    }
  });

  it("sin el piloto, la de la app sigue con Más formas de entrar", () => {
    abrirVentanaDeEntrar({ modo: "app", llave: null, alEntrar: () => undefined, otrasFormas: () => undefined });
    expect(botones()).toEqual(["Copiar el enlace", "Más formas de entrar"]);
  });
});

describe("sin el piloto, la ventana de main", () => {
  it("Entrá con tu cuenta de Google y Más formas de entrar, sin llama", () => {
    abrirVentanaDeEntrar({ modo: "entrar", llave: llaveFalsa().llave, alEntrar: () => undefined, otrasFormas: () => undefined });
    expect(titulo()).toBe("Entrá con tu cuenta de Google");
    expect(botones()).toEqual(["Más formas de entrar"]);
    expect(document.querySelector(".llg")).toBeNull();
  });

  it("el piloto no cambia la de renovar ni la de la app", () => {
    abrirVentanaDeEntrar({ modo: "renovar", llave: llaveFalsa().llave, alEntrar: () => undefined, otrasFormas: () => undefined, alSaltear: () => undefined, piloto: true });
    expect(titulo()).toBe("Confirmá que sos vos");
    expect(document.querySelector(".llg")).toBeNull();
  });
});
