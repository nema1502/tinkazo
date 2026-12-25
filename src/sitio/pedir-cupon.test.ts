// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cuentaDePrueba } from "../campana/cuentas-de-prueba";
import { T } from "../i18n";
import { CLAVE_DEL_PILOTO } from "../stellar/venta-piloto";
import { paginaNueva } from "./en-el-build";
import { TEXTOS_SITIO } from "./textos";

/** En Precios, quien necesita más pide su cupón con un botón, y solo mientras para más haga falta un cupón. */

const PORTERO = "https://portero.example.org";
const HOY = { VITE_SITIO_NUEVO: "1", VITE_ALTA: "1", VITE_ALTA_PAGO: "1", VITE_PATROCINIO_URL_MAINNET: PORTERO, VITE_COMISION_PB: "250", VITE_COMISION_MINIMO: "2", VITE_COMISION_CUENTA: cuentaDePrueba(2) };
const VENDIENDO = { ...HOY, VITE_VENTA_ABIERTA: "1" };
const GUION = "/src/sitio/pedir-cupon.ts";

const armar = (env: Record<string, string>, l: "es" | "en" = "es"): Document =>
  new DOMParser().parseFromString(paginaNueva("precios.html", readFileSync(resolve("precios.html"), "utf8"), env, { ...T[l], ...TEXTOS_SITIO[l] }) ?? "", "text/html");
const botones = (doc: ParentNode): HTMLAnchorElement[] => [...doc.querySelectorAll<HTMLAnchorElement>("a[data-cupon]")];
const guiones = (doc: Document): (string | null)[] => [...doc.querySelectorAll("script[type=module]")].map((x) => x.getAttribute("src"));

describe("con cupón, como hoy", () => {
  it.each([["es", "Pedir un cupón"], ["en", "Ask for a coupon"]] as const)("la tarjeta Organizar lleva su botón debajo de Ir a sortear, en %s", (l, dice) => {
    const doc = armar(HOY, l), [boton, ...mas] = botones(doc);
    expect(mas).toEqual([]);
    expect(boton?.textContent).toBe(dice);
    expect(boton?.dataset.i).toBe("prCardCupon");
    expect(boton?.className).toBe("s-boton");
    expect(boton?.closest(".s-podio")?.classList.contains("s-centro")).toBe(true);
    expect(boton?.previousElementSibling?.getAttribute("data-i")).toBe("ctaGo");
    // Abre el correo de la persona con la dirección puesta, sin otra pestaña.
    expect(boton?.getAttribute("href")).toBe("mailto:hola@tinkazo.app");
    expect(boton?.hasAttribute("target")).toBe(false);
    expect(guiones(doc)).toContain(GUION);
  });

  it("sigue habiendo una sola acción principal", () => {
    expect(armar(HOY).querySelectorAll(".s-podios .s-tecla")).toHaveLength(1);
  });
});

it("con la venta abierta a todos se paga: ni el botón ni su código", () => {
  const doc = armar(VENDIENDO);
  expect(doc.querySelector('.s-centro [data-i="ctaGo"]')).not.toBeNull();
  expect(botones(doc)).toEqual([]);
  expect(guiones(doc)).not.toContain(GUION);
});

describe("con la compra a prueba en esta pestaña (`?piloto=compra`)", () => {
  /** La página abierta en `direccion`, con su código corrido como al entrar. */
  async function abrir(direccion: string): Promise<number> {
    history.replaceState(null, "", direccion);
    document.body.replaceChildren(...[...armar(HOY).querySelectorAll("main")].map((n) => document.importNode(n, true)));
    vi.resetModules();
    await import("./pedir-cupon");
    return botones(document).length;
  }

  beforeEach(() => {
    localStorage.clear();
    for (const k of ["VITE_ALTA", "VITE_ALTA_PAGO", "VITE_PATROCINIO_URL_MAINNET"] as const) vi.stubEnv(k, HOY[k]);
    vi.stubEnv("VITE_VENTA_ABIERTA", "");
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    localStorage.clear();
    document.body.replaceChildren();
    history.replaceState(null, "", "/");
  });

  it("sin la marca el botón queda", async () => {
    expect(await abrir("/precios.html")).toBe(1);
  });

  it("con la marca en la dirección se va, y lo demás de la tarjeta queda", async () => {
    expect(await abrir("/precios.html?piloto=compra")).toBe(0);
    expect(document.querySelector('.s-centro [data-i="ctaGo"]')).not.toBeNull();
    // La marca quedó guardada: al volver sin ella en la dirección, tampoco está.
    expect(await abrir("/precios.html")).toBe(0);
    expect(await abrir("/precios.html?piloto=no")).toBe(1);
  });

  it("una marca vencida ya no cuenta", async () => {
    localStorage.setItem(CLAVE_DEL_PILOTO, "1000");
    expect(await abrir("/precios.html")).toBe(1);
  });

  it("con la marca pero sin la compra en el armado, el botón queda", async () => {
    vi.stubEnv("VITE_ALTA_PAGO", "");
    expect(await abrir("/precios.html?piloto=compra")).toBe(1);
  });
});

describe("la nota del logo dice lo que hay", () => {
  it("el color se elige y se dice dónde se ve, y no figura entre lo que falta", () => {
    const es = String(T.es.prLogoNota), en = String(T.en.prLogoNota);
    expect(es).toContain("El color se elige en Tu marca o al armar la campaña, y se ve en la página para anotarse y en la foto para anunciarla.");
    expect(en).toContain("You pick the color in Your brand or while building the campaign, and it shows on the sign-up page and in the photo that announces it.");
    expect(es).not.toMatch(/colores propios/);
    expect(en).not.toMatch(/own colors/);
    // Lo que de verdad no existe se sigue diciendo igual.
    expect(es).toContain("Lo previsto para los planes pagos es otra cosa: sacar esa leyenda, el acta y el informe del evento. Todavía no existen, y te avisamos antes de cobrarlos.");
    expect(en).toContain("What's planned for the paid plans is something else: removing that label, the record and the event report. None of that exists yet, and we'll tell you before charging for it.");
  });

  it("sigue las reglas de escritura, y el inglés va en ASCII", () => {
    for (const k of ["prLogoNota", "prCardCupon"] as const) {
      expect(String(T.es[k])).not.toMatch(/[;«»·—–]/);
      expect(String(T.en[k])).toMatch(/^[\x20-\x3a\x3c-\x7e]+$/);
    }
  });
});
