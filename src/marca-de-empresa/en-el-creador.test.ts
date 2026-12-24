// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Destino } from "../ui/logo-editor";
import { marcaDelCreador } from "./en-el-creador";
import { guardarMarca, leerMarca, marcaGuardada } from "./marca";

/** Lo que una campaña le guarda a Tu marca: la misma empresa, con el mismo nombre, logo y color en los dos lados. */

const abrirPara = vi.hoisted(() => vi.fn<(d: Destino, imagen?: Blob) => Promise<void>>(async () => undefined));
vi.mock("../ui/logo-editor", () => ({ abrirPara }));

const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
const OTRO = PNG.replace("Nk+M9", "Nk+N9");
const logo = { t: "image/png" as const, b: PNG }, otro = { t: "image/png" as const, b: OTRO };

beforeEach(() => {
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
