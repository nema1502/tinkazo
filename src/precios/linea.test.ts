// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cuentaDePrueba } from "../campana/cuentas-de-prueba";
import { TEXTOS_COMPRA } from "../compra-textos";
import { T } from "../i18n";
import { setLang } from "../idioma";
import { paginaNueva } from "../sitio/en-el-build";
import { textosDePreciosNueva } from "../sitio/precios-nueva-textos";
import { TEXTOS_SITIO } from "../sitio/textos";
import { CLAVE_DEL_MEDIO } from "../ui/medio-de-pago";
import { CAMBIOS, DIAS_QUE_VALE } from "./cambios";
import { montosEnTuMoneda } from "./en-el-build";
import { CLAVE_DE_LA_MONEDA, CLAVE_DEL_QR, empezarEnLaPagina, monedaDeAhora } from "./linea";

/** Números de prueba, no los de producción. */
const ENV = {
  VITE_SITIO_NUEVO: "1", VITE_CAMPANAS: "1", VITE_PRECIO_EMPRESA: "1", VITE_EVENTO_EMPRESA_PRECIO: "8.25", VITE_EVENTO_EMPRESA_PERSONAS: "180", VITE_COSTO_PREMIO: "1.10", VITE_PREMIO_MINIMO: "3",
  VITE_RETIRO_COSTO: "0.30", VITE_RETIRO_CUENTA: cuentaDePrueba(1), VITE_GRATIS_MES: "1", VITE_GRATIS_MES_SORTEOS: "4", VITE_PLANES: "1", VITE_PRECIOS: "sorteo:0.70:1:365,mes:6.20:25:30", VITE_PLAN_EMPRESA: "21.50:12:30",
  VITE_ALTA: "1", VITE_ALTA_PAGO: "1", VITE_VENTA_ABIERTA: "1", VITE_PATROCINIO_URL_MAINNET: "https://pm.tinkazo.app",
};
const PRENDIDO = { ...ENV, VITE_PRECIOS_LOCALES: "1" };
const deHoy = readFileSync(resolve("precios.html"), "utf8");
const html = (env: Record<string, string>): string => paginaNueva("precios.html", deHoy, env, { ...T.es, ...TEXTOS_SITIO.es, ...(textosDePreciosNueva(env)?.es ?? {}) }) ?? "";
/** La página como la recibe el navegador, con su idioma y ya empezada. */
const abrir = (env: Record<string, string> = PRENDIDO, idioma: "es" | "en" = "es"): void => {
  const leida = new DOMParser().parseFromString(html(env), "text/html");
  document.body.replaceChildren(...[...leida.body.childNodes].map((n) => document.importNode(n, true)));
  for (const s of document.querySelectorAll("script")) s.remove();
  setLang(idioma);
  empezarEnLaPagina();
};
const renglones = (): string[] => [...document.querySelectorAll("[data-usd]")].map((x) => (x.textContent ?? "").replaceAll("\u00a0", " "));
const zona = (timeZone: string): void => {
  const de = Intl.DateTimeFormat.prototype.resolvedOptions;
  vi.spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions").mockImplementation(function (this: Intl.DateTimeFormat) {
    return { ...de.call(this), timeZone };
  });
};
const boton = (): HTMLButtonElement => document.querySelector(".tm-abrir") as HTMLButtonElement;
const elegir = (m: string): void => {
  boton().click();
  document.querySelector<HTMLButtonElement>(`[data-moneda="${m}"]`)?.click();
};

beforeEach(() => {
  localStorage.clear();
  vi.setSystemTime(Date.parse(`${CAMBIOS.BOB.fecha}T12:00:00Z`));
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  document.body.replaceChildren();
  setLang("es");
});

describe("la página de precios", () => {
  it("apagada, vacía o con otra cosa que un 1, es la misma letra por letra", () => {
    const siempre = html(ENV);
    expect(siempre).toContain("px-planes");
    for (const v of ["", "0", " 1", "1 ", "true", "si"]) {
      expect(html({ ...ENV, VITE_PRECIOS_LOCALES: v }), JSON.stringify(v)).toBe(siempre);
      expect(montosEnTuMoneda({ ...ENV, VITE_PRECIOS_LOCALES: v })).toBeNull();
    }
    expect(siempre).not.toMatch(/data-usd|px-local|px-moneda|src\/precios/);
    // Con la página de siempre tampoco hay nada: el renglón va solo en la nueva.
    expect(html({ ...PRENDIDO, VITE_PRECIO_EMPRESA: "0" })).toBe(html({ ...ENV, VITE_PRECIO_EMPRESA: "0" }));
  });

  it("sin JavaScript se leen los precios en dólares, y ningún renglón a medio llenar", () => {
    const doc = new DOMParser().parseFromString(html(PRENDIDO), "text/html"), sin = new DOMParser().parseFromString(html(ENV), "text/html");
    const lee = (d: Document): string => (d.querySelector("main")?.textContent ?? "").replace(/\s+/g, " ");
    expect(lee(doc)).toBe(lee(sin));
  });

  it("en Bolivia, cada precio dice al lado cuánto es más o menos, con el dólar siempre a la vista", () => {
    zona("America/La_Paz");
    abrir();
    // 0,70, 6,20, 8,25 y 21,50, a 12.
    expect(renglones()).toEqual(["unos Bs 8,50", "unos Bs 75", "unos Bs 99", "unos Bs 260"]);
    expect(document.querySelector(".px-p-empresa")?.textContent?.replaceAll("\u00a0", " ")).toContain("US$ 8,25");
    setLang("en");
    expect(renglones()).toEqual(["about Bs 8.50", "about Bs 75", "about Bs 99", "about Bs 260"]);
    expect(boton().textContent).toBe("See another currency");
  });

  it("donde no se nombra la zona, quedan los dólares y el botón para elegir", () => {
    zona("Europe/Madrid");
    abrir();
    expect(renglones()).toEqual(["", "", "", ""]);
    expect(boton().textContent).toBe("Ver en otra moneda");
  });

  it("los precios que no se ofrecen tampoco se dicen en otra moneda", () => {
    zona("America/La_Paz");
    abrir({ ...PRENDIDO, VITE_VENTA_ABIERTA: "" });
    expect(renglones()).toEqual(["unos Bs 99", "unos Bs 260"]);
    abrir({ ...PRENDIDO, VITE_PLANES: "" });
    expect(renglones()).toEqual(["unos Bs 8,50", "unos Bs 99"]);
  });
});

describe("ver en otra moneda", () => {
  it("se elige con un toque, se recuerda y sigue al viajar", () => {
    zona("America/La_Paz");
    abrir();
    const lista = document.querySelector<HTMLElement>(".tm-lista");
    expect([lista?.hidden, boton().getAttribute("aria-expanded")]).toEqual([true, "false"]);
    boton().click();
    expect([lista?.hidden, boton().getAttribute("aria-expanded")]).toEqual([false, "true"]);
    expect([...document.querySelectorAll(".tm-lista button")].map((b) => b.textContent)).toEqual(["Bolivianos", "Pesos argentinos", "Reales", "Pesos mexicanos", "Pesos colombianos", "Soles", "Pesos chilenos", "Pesos uruguayos", "Guaraníes", "Dólares"]);
    expect(document.querySelector('.tm-lista [aria-pressed="true"]')?.textContent).toBe("Bolivianos");
    document.querySelector<HTMLButtonElement>('[data-moneda="PEN"]')?.click();
    expect(renglones()[2]).toMatch(/^unos S\/ \d/);
    expect(lista?.hidden).toBe(true);
    expect(document.activeElement).toBe(boton());
    expect(localStorage.getItem(CLAVE_DE_LA_MONEDA)).toBe("PEN");
    // Otro día y en otro país: la que eligió.
    zona("America/Santiago");
    abrir();
    expect(renglones()[2]).toMatch(/^unos S\/ \d/);
    elegir("USD");
    expect(renglones()).toEqual(["", "", "", ""]);
    abrir();
    expect(renglones()).toEqual(["", "", "", ""]);
  });

  it("quien ya eligió pagar con el QR de su banco ve bolivianos, y lo que elige acá manda", () => {
    expect(CLAVE_DEL_QR).toBe(CLAVE_DEL_MEDIO);
    zona("Europe/Madrid");
    localStorage.setItem(CLAVE_DEL_QR, "app");
    expect(monedaDeAhora()).toBe("USD");
    localStorage.setItem(CLAVE_DEL_QR, "qr");
    expect(monedaDeAhora()).toBe("BOB");
    localStorage.setItem(CLAVE_DE_LA_MONEDA, "MXN");
    expect(monedaDeAhora()).toBe("MXN");
  });

  it("si el aparato no deja guardar, se puede elegir igual", () => {
    zona("America/La_Paz");
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("lleno"); });
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => { throw new Error("cerrado"); });
    abrir();
    expect(renglones()[2]).toBe("unos Bs 99");
    elegir("USD");
    expect(renglones()[2]).toBe("");
    vi.restoreAllMocks();
    // Se vuelve a poder guardar: queda lo elegido, y la próxima prueba empieza de cero.
    elegir("USD");
    expect(localStorage.getItem(CLAVE_DE_LA_MONEDA)).toBe("USD");
  });

  it("con los cambios vencidos queda solo el dólar, sin renglón y sin botón", () => {
    zona("America/La_Paz");
    const ultima = Math.max(...Object.values(CAMBIOS).map((c) => Date.parse(`${c.fecha}T00:00:00Z`)));
    vi.setSystemTime(ultima + DIAS_QUE_VALE * 86_400_000 + 1);
    abrir();
    expect(renglones()).toEqual(["", "", "", ""]);
    expect(document.querySelector(".tm-elegir")).toBeNull();
  });
});

it("donde se paga en bolivianos con el QR del banco, el número va solo, sin unos", () => {
  for (const l of ["es", "en"] as const) {
    expect(TEXTOS_COMPRA[l].compraPrecioTitulo).toMatch(/Bs \{bs\}$/);
    expect(TEXTOS_COMPRA[l].compraPrecioTitulo).not.toMatch(/unos|about/i);
  }
});

it("quien lo usa pregunta siempre por el 1 exacto, así apagado no viaja nada", () => {
  for (const f of ["src/ui/sumar-sorteos.ts", "src/ui/pago-paquete.ts", "src/ui/campana-sala.ts", "src/campana/crear/panel.ts"]) {
    const codigo = readFileSync(resolve(f), "utf8");
    const preguntas = codigo.match(/import\.meta\.env\.VITE_PRECIOS_LOCALES[^)&?]*/g) ?? [];
    expect(preguntas.length, f).toBeGreaterThan(0);
    for (const p of preguntas) expect(p.trim(), f).toBe('import.meta.env.VITE_PRECIOS_LOCALES === "1"');
    // Baja después: importado de entrada, algo viajaría aunque nadie lo use.
    expect(codigo, f).not.toMatch(/from "[./]+precios\//);
    expect(codigo, f).toMatch(/cargaOpcional\(import\("[./]+precios\/linea"\)\)/);
  }
});
