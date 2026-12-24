// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Destino } from "../ui/logo-editor";
import { marcaDelCreador } from "./en-el-creador";
import { huellaLogo, validarLogo } from "../logo";
import { guardarLogo, logoActual, quitarLogo } from "../logo-guardado";
import { CLAVE_DEL_FORMULARIO, guardarMarca, leerMarca, marcaGuardada } from "./marca";

/** Lo que una campaña le guarda a Tu marca: la misma empresa, con el mismo nombre, logo y color en los dos lados. */

const abrirPara = vi.hoisted(() => vi.fn<(d: Destino, imagen?: Blob) => Promise<void>>(async () => undefined));
vi.mock("../ui/logo-editor", () => ({ abrirPara }));

const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
const OTRO = PNG.replace("Nk+M9", "Nk+N9");
const logo = { t: "image/png" as const, b: PNG }, otro = { t: "image/png" as const, b: OTRO };

beforeEach(() => {
  // Sin el logo que dejó puesto otra prueba.
  quitarLogo();
  localStorage.clear();
  abrirPara.mockClear();
});

describe("lo que una campaña le guarda a Tu marca", () => {
  it("el nombre, el color y el logo de una campaña propia ponen al día la marca guardada", () => {
    guardarMarca({ nombre: "Café Nora", logo, oscuro: otro });
    const m = marcaDelCreador({ demo: false });
    m.guardar!({ nombre: "Café Nora y Beto", color: "azul" });
    expect(marcaGuardada()).toMatchObject({ nombre: "Café Nora y Beto", color: "azul", logo, oscuro: otro });
    // El mismo logo conserva el que va sobre lo oscuro. Uno distinto, no: era de otro dibujo.
    m.guardar!({ logo: { tipo: "image/png", datos: PNG } });
    expect(marcaGuardada()).toMatchObject({ logo, oscuro: otro });
    m.guardar!({ logo: { tipo: "image/png", datos: OTRO } });
    expect(marcaGuardada()).toMatchObject({ logo: otro, oscuro: null });
  });

  it("sin una marca guardada, un nombre solo no crea una", () => {
    marcaDelCreador({ demo: false }).guardar!({ nombre: "Café Nora" });
    expect(marcaGuardada()).toBeNull();
  });

  it("editar el logo de una campaña propia lo deja en Tu marca aunque el nombre no sea el mismo, con el que va sobre lo oscuro", async () => {
    guardarMarca({ nombre: "Café Nora", logo, oscuro: otro });
    const listo = vi.fn();
    await marcaDelCreador({ demo: false }).editar({ logo: { tipo: "image/png", datos: PNG }, propia: true, listo });
    const d = abrirPara.mock.calls[0]![0];
    expect(d.oscuro).toEqual(otro);
    d.listo(otro, logo);
    expect(leerMarca()).toMatchObject({ logo: otro, oscuro: logo });
    expect(listo).toHaveBeenCalledWith({ tipo: "image/png", datos: OTRO });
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
