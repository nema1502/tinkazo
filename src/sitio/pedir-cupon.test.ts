// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { aplicarGratisMes } from "../alta-textos-con-cobro";
import { cuentaDePrueba } from "../campana/cuentas-de-prueba";
import { CORREO } from "../correo-en-el-navegador";
import { enEventos } from "../evento-dicho-en-las-paginas";
import { T } from "../i18n";
import { TEXTOS_DE_PEDIR } from "../pedir-eventos";
import { paginaNueva } from "./en-el-build";
import { TEXTOS_SITIO } from "./textos";

/** En Precios, quien necesita más pide su cupón con un botón, y solo mientras para más haga falta un cupón. */

const PORTERO = "https://portero.example.org";
const HOY = { VITE_SITIO_NUEVO: "1", VITE_ALTA: "1", VITE_ALTA_PAGO: "1", VITE_PATROCINIO_URL_MAINNET: PORTERO, VITE_EVENTO_EMPRESA_PRECIO: "8.25", VITE_EVENTO_EMPRESA_PERSONAS: "180", VITE_COMISION_CUENTA: cuentaDePrueba(2) };
const VENDIENDO = { ...HOY, VITE_VENTA_ABIERTA: "1" };
const GUION = "/src/sitio/pedir-cupon.ts";

const armar = (env: Record<string, string>, l: "es" | "en" = "es", dicc: Record<string, unknown> = T[l]): Document =>
  new DOMParser().parseFromString(paginaNueva("precios.html", readFileSync(resolve("precios.html"), "utf8"), env, { ...dicc, ...TEXTOS_SITIO[l] }) ?? "", "text/html");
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
    // Sin el código, el enlace solo también abre el correo con la dirección puesta.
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
  expect(doc.querySelector("[data-cupon-direccion]")).toBeNull();
  expect(guiones(doc)).not.toContain(GUION);
});

describe("como sale publicada, con los gratis de cada mes", () => {
  it.each([["es", "5 gratis por mes", "Sorteos oficiales que pedís cada mes, mientras haya lugar."], ["en", "5 free a month", "Live draws you ask for each month, while there's room."]] as const)(
    "la tarjeta dice solo lo que se obtiene, y para más está el botón, en %s",
    (l, numero, linea) => {
      const dicc: Record<"es" | "en", Record<string, unknown>> = { es: { ...T.es }, en: { ...T.en } };
      aplicarGratisMes(dicc, 5);
      const doc = armar(HOY, l, dicc[l]);
      const tarjeta = doc.querySelector(".s-centro") as Element;
      const dice = (k: string): string | null | undefined => tarjeta.querySelector(`[data-i="${k}"]`)?.textContent;
      expect(dice("prCardOrganizeFree")).toBe(numero);
      expect(dice("prCardOrganizeLine")).toBe(linea);
      expect(botones(tarjeta)).toHaveLength(1);
      // La dirección está una sola vez, en el renglón que sale después del toque.
      const conDireccion = [...tarjeta.querySelectorAll<HTMLElement>("[data-i]")].filter((x) => x.textContent?.includes(CORREO));
      expect(conDireccion.map((x) => [x.dataset.i, x.hidden])).toEqual([["prCardCuponDireccion", true]]);
      // Lo mismo si el servicio cuenta por evento.
      expect(enEventos(linea, l, { usdc: null })).not.toMatch(/@|cupón|coupon/);
    },
  );
});

describe("al tocar el botón", () => {
  /** La página abierta en `direccion`, con su código corrido como al entrar. */
  async function abrir(direccion: string, celular: boolean): Promise<{ boton: HTMLAnchorElement; renglon: HTMLElement }> {
    history.replaceState(null, "", direccion);
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: celular && q === "(pointer: coarse)" }));
    document.body.replaceChildren(...[...armar(HOY).querySelectorAll("main")].map((n) => document.importNode(n, true)));
    // Nada sale del navegador de la prueba.
    document.body.addEventListener("click", (e) => e.preventDefault());
    vi.resetModules();
    await import("./pedir-cupon");
    return { boton: botones(document)[0] as HTMLAnchorElement, renglon: document.querySelector("[data-cupon-direccion]") as HTMLElement };
  }

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    localStorage.clear();
    document.body.replaceChildren();
    history.replaceState(null, "", "/");
  });

  it("en una compu abre el correo en el navegador, en otra pestaña, y recién ahí dice la dirección", async () => {
    const { boton, renglon } = await abrir("/precios.html", false);
    expect(renglon.hidden).toBe(true);
    // Vacío desde el principio, para que un lector de pantalla lo anuncie al aparecer.
    expect(renglon.parentElement?.getAttribute("role")).toBe("status");
    boton.click();
    const va = new URL(boton.href);
    expect(va.origin).toBe("https://mail.google.com");
    expect(va.searchParams.get("to")).toBe(CORREO);
    expect([boton.target, boton.rel]).toEqual(["_blank", "noopener noreferrer"]);
    expect(renglon.hidden).toBe(false);
    expect(renglon.textContent).toBe(TEXTOS_DE_PEDIR.es.noSeAbrio);
  });

  it("en el celular abre el correo del teléfono, sin otra pestaña, y también dice la dirección", async () => {
    const { boton, renglon } = await abrir("/precios.html", true);
    boton.click();
    expect(boton.getAttribute("href")).toBe(`mailto:${CORREO}`);
    expect(boton.hasAttribute("target")).toBe(false);
    expect(renglon.hidden).toBe(false);
  });

  it("con la compra a prueba en esta pestaña el botón queda: la página sigue hablando de un cupón", async () => {
    for (const k of ["VITE_ALTA", "VITE_ALTA_PAGO", "VITE_PATROCINIO_URL_MAINNET"] as const) vi.stubEnv(k, HOY[k]);
    vi.stubEnv("VITE_VENTA_ABIERTA", "");
    const { boton } = await abrir("/precios.html?piloto=compra", false);
    expect(document.querySelector('[data-i="prNoteComision"], [data-i="prNote"]')?.textContent).toMatch(/cupón/);
    expect(boton?.textContent).toBe("Pedir un cupón");
  });

  it("dice lo mismo que Quiero más eventos cuando no se abre nada", () => {
    for (const l of ["es", "en"] as const) expect(T[l].prCardCuponDireccion).toBe(TEXTOS_DE_PEDIR[l].noSeAbrio);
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
    for (const k of ["prLogoNota", "prCardCupon", "prCardCuponDireccion"] as const) {
      expect(String(T.es[k])).not.toMatch(/[;«»·—–]/);
      expect(String(T.en[k])).toMatch(/^[\x20-\x3a\x3c-\x7e]+$/);
    }
  });
});
