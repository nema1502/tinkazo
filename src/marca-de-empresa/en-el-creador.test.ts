// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Destino } from "../ui/logo-editor";
import { marcaDelCreador } from "./en-el-creador";
import { huellaLogo, validarLogo } from "../logo";
import { guardarLogo, logoActual, quitarLogo } from "../logo-guardado";
import { sortearConMiMarca } from "./activa";
import { CLAVE_DEL_FORMULARIO, guardarMarca, leerMarca, marcaGuardada } from "./marca";

/** Lo que una campaña le guarda a Tu marca: el nombre y el color. El logo, solo el primero de quien todavía no tiene marca. */

const abrirPara = vi.hoisted(() => vi.fn<(d: Destino, imagen?: Blob) => Promise<void>>(async () => undefined));
vi.mock("../ui/logo-editor", () => ({ abrirPara }));

const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
const OTRO = PNG.replace("Nk+M9", "Nk+N9");
const logo = { t: "image/png" as const, b: PNG }, otro = { t: "image/png" as const, b: OTRO };

beforeEach(() => {
  // Sin el logo que dejó puesto otra prueba.
  quitarLogo();
  localStorage.clear();
  sessionStorage.clear();
  abrirPara.mockClear();
});

describe("lo que una campaña le guarda a Tu marca", () => {
  it("el nombre y el color de una campaña propia ponen al día la marca guardada. El logo no la toca, ni el del próximo sorteo", () => {
    guardarMarca({ nombre: "Café Nora", logo, oscuro: otro });
    const m = marcaDelCreador({ demo: false });
    m.guardar!({ nombre: "Café Nora y Beto", color: "azul" });
    expect(marcaGuardada()).toMatchObject({ nombre: "Café Nora y Beto", color: "azul", logo, oscuro: otro });
    // El de esta campaña puede ser el de un cliente: los sorteos comunes siguen con el suyo.
    sortearConMiMarca();
    m.guardar!({ nombre: "Café Nora", logo: { tipo: "image/png", datos: OTRO } });
    expect(marcaGuardada()).toMatchObject({ nombre: "Café Nora", logo, oscuro: otro });
    expect(logoActual()?.huella).toBe(huellaLogo(logo));
  });

  it("el primer logo de quien todavía no tiene marca la deja guardada, con lo que ya escribió. Los que siguen, no", () => {
    localStorage.setItem(CLAVE_DEL_FORMULARIO, JSON.stringify({ nombre: "Café Nora", color: "azul" }));
    const m = marcaDelCreador({ demo: false });
    m.guardar!({ logo: { tipo: "image/png", datos: PNG } });
    expect(marcaGuardada()).toMatchObject({ nombre: "Café Nora", color: "azul", logo, oscuro: null });
    m.guardar!({ logo: { tipo: "image/png", datos: OTRO } });
    expect(marcaGuardada()?.logo).toEqual(logo);
  });

  /** Abre el editor en esa campaña, sobre el logo que tiene puesto. */
  const editarEn = async (campana: string, puesto: typeof logo | null): Promise<Destino> => {
    await marcaDelCreador({ demo: false }).editar({ logo: puesto && { tipo: puesto.t, datos: puesto.b }, propia: true, campana, listo: () => undefined });
    return abrirPara.mock.calls.at(-1)![0];
  };

  it("el primer logo, corregido en la misma campaña, se corrige también en Tu marca, aunque sea otro día. En otra campaña, o si ya se cambió en Tu marca, no", async () => {
    const m = marcaDelCreador({ demo: false });
    (await editarEn("k3f9", null)).listo(logo, null);
    // La campaña le guarda después lo mismo: no toca nada.
    m.guardar!({ logo: { tipo: "image/png", datos: PNG } }, "k3f9");
    // Otro día, en otra pestaña.
    sessionStorage.clear();
    (await editarEn("k3f9", logo)).listo(otro, logo);
    m.guardar!({ logo: { tipo: "image/png", datos: OTRO } }, "k3f9");
    expect(marcaGuardada()).toMatchObject({ logo: otro, oscuro: logo });
    (await editarEn("z9z9", otro)).listo(logo, null);
    expect(marcaGuardada()?.logo).toEqual(otro);
    guardarMarca({ logo });
    (await editarEn("k3f9", logo)).listo(otro, null);
    expect(marcaGuardada()?.logo).toEqual(logo);
  });

  it("quitarlo y subir otro, o probar otro en el mapa, no es corregirlo: Tu marca sigue con el suyo y con el que va sobre lo oscuro", async () => {
    (await editarEn("k3f9", null)).listo(logo, otro);
    // Se quitó: el editor abre sin ninguno.
    (await editarEn("k3f9", null)).listo(otro, null);
    marcaDelCreador({ demo: false }).guardar!({ logo: { tipo: "image/png", datos: OTRO } }, "k3f9");
    // Y el que se edita después es ese otro.
    (await editarEn("k3f9", otro)).listo(otro, null);
    expect(marcaGuardada()).toMatchObject({ logo, oscuro: otro });
  });

  it("sin una marca guardada, un nombre solo no crea una", () => {
    marcaDelCreador({ demo: false }).guardar!({ nombre: "Café Nora" });
    expect(marcaGuardada()).toBeNull();
  });

  it("editar o quitar el logo de una campaña se queda en ella: Tu marca sigue con el suyo y con el que va sobre lo oscuro", async () => {
    guardarMarca({ nombre: "Café Nora", logo, oscuro: otro });
    sortearConMiMarca();
    const listo = vi.fn();
    await marcaDelCreador({ demo: false }).editar({ logo: { tipo: "image/png", datos: PNG }, propia: true, listo });
    const d = abrirPara.mock.calls[0]![0];
    expect(d.oscuro).toEqual(otro);
    d.listo(otro, logo);
    expect(listo).toHaveBeenLastCalledWith({ tipo: "image/png", datos: OTRO });
    d.quitar!();
    expect(listo).toHaveBeenLastCalledWith(null);
    expect(marcaGuardada()).toMatchObject({ logo, oscuro: otro });
    expect(logoActual()?.huella).toBe(huellaLogo(logo));
  });

  it("el primero que se edita sin tener marca la deja guardada, con el que va sobre lo oscuro", async () => {
    await marcaDelCreador({ demo: false }).editar({ logo: null, propia: true, listo: () => undefined });
    abrirPara.mock.calls[0]![0].listo(otro, logo);
    expect(marcaGuardada()).toMatchObject({ logo: otro, oscuro: logo });
  });

  it("un logo puesto de antes ya se ve en Tu marca, sin pasar por la herramienta, y sigue puesto. En la demostración no se toca", () => {
    guardarLogo(validarLogo(logo)!);
    marcaDelCreador({ demo: true });
    expect(marcaGuardada()).toBeNull();
    expect(marcaDelCreador({ demo: false }).leer()?.logo).toEqual(logo);
    expect(logoActual()?.huella).toBe(huellaLogo(logo));
  });

  it("conservar guarda la marca de la última campaña antes de que se borre, y no toca una ya guardada", () => {
    const m = marcaDelCreador({ demo: false });
    localStorage.setItem(CLAVE_DEL_FORMULARIO, JSON.stringify({ nombre: "Café Nora", color: "azul" }));
    m.conservar!();
    localStorage.removeItem(CLAVE_DEL_FORMULARIO);
    expect(marcaGuardada()).toMatchObject({ nombre: "Café Nora", color: "azul" });
    localStorage.setItem(CLAVE_DEL_FORMULARIO, JSON.stringify({ nombre: "Otra", color: "rojo" }));
    m.conservar!();
    expect(marcaGuardada()?.nombre).toBe("Café Nora");
  });

  it("el logo de un archivo abierto no toca la marca, y en la demostración no se guarda nada", async () => {
    guardarMarca({ nombre: "Café Nora", logo });
    await marcaDelCreador({ demo: false }).editar({ logo: null, propia: false, listo: () => undefined });
    abrirPara.mock.calls[0]![0].listo(otro, null);
    expect(leerMarca()?.logo).toEqual(logo);
    const demo = marcaDelCreador({ demo: true });
    expect(demo.guardar).toBeUndefined();
    await demo.editar({ logo: null, propia: true, listo: () => undefined });
    abrirPara.mock.calls[1]![0].listo(otro, null);
    expect(leerMarca()?.logo).toEqual(logo);
  });
});
