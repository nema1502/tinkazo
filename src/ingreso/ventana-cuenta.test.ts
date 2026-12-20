// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { OpcionesDelIngreso } from "../llave/ingreso";
import { abrirVentanaDeEntrar, type LlaveParaLaVentana } from "./ventana";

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

beforeEach(() => {
  document.body.innerHTML = "";
  avisos.length = 0;
});

const titulo = (): string => document.querySelector(".dlg-h")?.textContent ?? "";
const botones = (): string[] => [...document.querySelectorAll<HTMLButtonElement>(".in-ventana button, .dlg-pie button")].filter((b) => !b.closest("[hidden]") && !b.hidden).map((b) => b.textContent?.trim() ?? "");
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
    expect(document.querySelector(".in-linea")?.textContent).toBe("Cada sorteo queda guardado y cualquiera lo puede comprobar.");
    const llama = document.querySelector<HTMLElement>(".in-ventana .llg");
    expect(llama?.dataset.pose).toBe("saluda");
    expect(llama?.querySelector(".llg-paso")?.getAttribute("aria-valuenow")).toBe("1");
    expect(llama?.querySelector(".llg-paso")?.getAttribute("aria-valuemax")).toBe("2");
    expect(document.querySelector(".login-terminos")?.textContent).toBe("Al continuar aceptás los términos.");
    expect(botones()).toEqual(["Entrar con mi correo"]);
    expect(document.body.textContent).not.toMatch(/Más formas|Pollar|Prueba/u);
    expect(f.opciones().proposito).toBe("entrar");
  });

  it("si Google no carga: No pudimos abrir Google, con Probar de nuevo, Entrar con mi correo y Seguir en Prueba, gratis", async () => {
    const aPrueba = vi.fn();
    abrirVentanaDeEntrar({ modo: "entrar", llave: null, alEntrar: () => undefined, otrasFormas: () => undefined, otraVezLaLlave: async () => null, piloto: true, alPrueba: aPrueba });
    expect(titulo()).toBe("No pudimos abrir Google");
    expect(document.querySelector(".in-linea")?.textContent).toBe("Revisá tu conexión y probá de nuevo.");
    expect(botones()).toEqual(["Probar de nuevo", "Entrar con mi correo", "Seguir en Prueba, gratis"]);
    expect(avisos).toEqual([["SITIO-04", "entrar"]]);
    // Sin Google no se acepta nada acá: la línea de los términos vuelve con el correo.
    expect(document.querySelector<HTMLElement>(".login-terminos")?.hidden).toBe(true);
    [...document.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent === "Seguir en Prueba, gratis")?.click();
    expect(aPrueba).toHaveBeenCalledTimes(1);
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
    expect(botones()).toEqual(["Entrar con mi correo"]);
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

  it("con un Gmail avisa que es mejor entrar con Google, y deja seguir con el correo en el toque siguiente", async () => {
    const mandados: string[] = [];
    abrirVentanaDeEntrar({ modo: "entrar", llave: llaveFalsa().llave, alEntrar: () => undefined, otrasFormas: () => undefined, piloto: true, correo: { mandar: async (m) => void mandados.push(m), entrar: async () => undefined } });
    [...document.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent === "Entrar con mi correo")?.click();
    escribir(".cu-form input", "ana@gmail.com");
    enviar();
    expect(document.querySelector(".cu-aviso")?.textContent).toBe("Con Gmail es mejor entrar con Google.");
    expect(botones()).toContain("Seguir con el correo");
    expect(mandados).toEqual([]);
    enviar();
    await hasta(() => mandados.length === 1);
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
