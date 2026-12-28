// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { setLang, T } from "../i18n";
import { enlaceDeError, ponerDetalle } from "./detalle-error";
import { enElNavegador } from "./mandar-desde-el-navegador";

const LINEA = "2026-01-01T00:00:00Z / sello / testnet / sin-cuenta / a+b & c=d / E1";
const LARGA = "detalle largo ".repeat(200);

const ayuda = (): HTMLElement => document.querySelector<HTMLElement>("#st-detalle .txdetalle-ayuda")!;
const botones = (): HTMLAnchorElement[] => [...document.querySelectorAll<HTMLAnchorElement>("#st-detalle [data-i-html='errMandarNavegador']")];
const aviso = (): HTMLElement | null => document.querySelector<HTMLElement>("#st-detalle [data-i='errMandarCorta']");
const abrir = (linea: string): void => {
  document.body.innerHTML = '<p id="st"></p>';
  ponerDetalle(document.getElementById("st")!, linea);
};
/** Lo que hace quien escribe la ayuda, en el momento que sea. */
const decir = (texto: string): void => void (ayuda().textContent = texto);

afterEach(() => setLang("es"));

describe("mandar el detalle desde el navegador", () => {
  it("el botón sale con la ayuda y se va con ella, una sola vez", async () => {
    abrir(LINEA);
    expect(botones()).toHaveLength(0);
    decir(T.es.errMandarAyuda as string);
    await vi.waitFor(() => expect(botones()).toHaveLength(1));
    expect(ayuda().nextElementSibling?.contains(botones()[0]!)).toBe(true);
    decir(T.en.errMandarAyuda as string);
    await Promise.resolve();
    expect(botones()).toHaveLength(1);
    decir("");
    await vi.waitFor(() => expect(botones()).toHaveLength(0));
    decir(T.es.errMandarAyuda as string);
    await vi.waitFor(() => expect(botones()).toHaveLength(1));
  });

  it("abre aparte, el lector de pantalla lo escucha y lleva el mismo mensaje que el correo", async () => {
    abrir(LINEA);
    decir(T.es.errMandarAyuda as string);
    await vi.waitFor(() => expect(botones()).toHaveLength(1));
    const [boton] = botones();
    expect(boton!.target).toBe("_blank");
    expect(boton!.rel).toBe("noopener noreferrer");
    expect(boton!.classList.contains("mini")).toBe(true);
    expect(boton!.textContent).toBe("Mandar desde el navegador (en otra pestaña)");
    expect(boton!.querySelector(".sr-only")?.textContent).toBe(" (en otra pestaña)");
    const u = new URL(boton!.href);
    expect(u.origin).toBe("https://mail.google.com");
    expect(u.searchParams.get("to")).toBe("hola@tinkazo.app");
    expect(u.searchParams.get("su")).toBe(T.es.errAsunto as string);
    expect(u.searchParams.get("body")).toBe(LINEA);
    // Mandar a Tinkazo sigue siendo el primer enlace de la caja.
    expect(document.querySelector("#st-detalle a")?.textContent).toBe(T.es.errMandar as string);
  });

  it("si el detalle no entra entero, la pantalla lo dice desde el principio y el botón manda lo mismo que el correo", async () => {
    abrir(LARGA);
    expect(aviso()?.textContent).toBe(T.es.errMandarCorta as string);
    decir(T.es.errMandarAyuda as string);
    await vi.waitFor(() => expect(botones()).toHaveLength(1));
    const cuerpo = new URL(botones()[0]!.href).searchParams.get("body");
    expect(cuerpo).toBe(new URL(enlaceDeError(LARGA)).searchParams.get("body"));
    expect(cuerpo).not.toBe(LARGA);
    expect(document.querySelector("#st-detalle code")?.textContent).toBe(LARGA);
    abrir(LINEA);
    expect(aviso()).toBeNull();
  });

  it("un detalle de varias líneas que entra no dice que se cortó", () => {
    abrir(`${LINEA}\n${LINEA}`);
    expect(aviso()).toBeNull();
  });

  it("el botón, su mensaje y el aviso cambian de idioma con el resto", async () => {
    abrir(LARGA);
    decir(T.es.errMandarAyuda as string);
    await vi.waitFor(() => expect(botones()).toHaveLength(1));
    setLang("en");
    expect(aviso()?.textContent).toBe(T.en.errMandarCorta as string);
    const [boton] = botones();
    expect(boton!.textContent).toBe("Send from the browser (in a new tab)");
    boton!.dispatchEvent(new Event("focus"));
    expect(new URL(boton!.href).searchParams.get("su")).toBe(T.en.errAsunto as string);
  });

  it("los textos están en los dos idiomas, sin signos prohibidos, y en inglés solo con letras simples", () => {
    const prohibidos = /[;\u00ab\u00bb\u00b7\u2014\u2013\u2190-\u21ff\u27f0-\u27ff\u2900-\u297f\u2b00-\u2bff]/;
    for (const clave of ["errMandarAyuda", "errMandarNavegador", "errMandarCorta"] as const) {
      const [es, en] = [T.es[clave] as string, T.en[clave] as string];
      expect(es).not.toMatch(prohibidos);
      expect(en).toMatch(/^[\x20-\x7e]+$/);
      expect(en).not.toMatch(prohibidos);
      expect(en).not.toBe(es);
    }
  });

  it("un enlace de correo sin asunto ni mensaje no rompe nada", () => {
    const u = new URL(enElNavegador("mailto:hola@tinkazo.app"));
    expect([u.searchParams.get("to"), u.searchParams.get("su"), u.searchParams.get("body")]).toEqual(["hola@tinkazo.app", "", ""]);
  });
});
