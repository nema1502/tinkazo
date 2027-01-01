import { describe, expect, it } from "vitest";
import { esAngosto, queRecorrer, recorridosDelArmado, resumenDelRecorrido, textoDeToques } from "../scripts/lib/toques-contados.mjs";
import { CON_EL_PERMISO, CON_LA_CUENTA_LISTA, PRIMERA_VEZ, PRIMERA_VEZ_CON_PERMISO, TOQUE_DE_SELLAR, contar, despuesDeSellar, enAngosto } from "./ingreso/toques";

describe("los toques contados por el auditor de flujo", () => {
  it("recorre las pantallas que se le piden, y con un nombre que no mide dice cuáles van en vez de terminar bien sin contar nada", () => {
    const cuales = (vistas: string[], temas: string[] = []): string[] => queRecorrer(vistas, temas).vistas.map((v) => v[0]);
    expect(cuales([])).toEqual(["compu", "tableta", "celular"]);
    expect(cuales(["celular"])).toEqual(["celular"]);
    expect(cuales(["laptop-100", "tablet-h"])).toEqual(["compu", "tableta"]);
    expect(queRecorrer([], []).temas).toEqual(["dark"]);
    expect(queRecorrer([], ["light", "dark"])).toMatchObject({ error: "", temas: ["light", "dark"] });
    for (const malo of [queRecorrer(["zoom-200"], []), queRecorrer(["celular", "celullar"], []), queRecorrer([], ["oscuro"])]) {
      expect(malo.error).toMatch(/compu,tableta,celular/);
      expect(malo.vistas).toEqual([]);
    }
  });

  it("la primera vez son 6 toques y 2 desbloqueos desde 1100 px, y 7 con el toque de la ventana angosta", () => {
    expect(contar(PRIMERA_VEZ)).toEqual({ toques: 6, desbloqueos: 2 });
    expect(contar(enAngosto(PRIMERA_VEZ))).toEqual({ toques: 7, desbloqueos: 2 });
  });

  it("con la cuenta lista y la lista vacía son 2 toques desde 1100 px y 3 por debajo", () => {
    expect(contar(CON_LA_CUENTA_LISTA)).toEqual({ toques: 2, desbloqueos: 1 });
    expect(contar(enAngosto(CON_LA_CUENTA_LISTA))).toEqual({ toques: 3, desbloqueos: 1 });
  });

  it("con el permiso por horas la primera vez son 7 y 2, todo antes de sortear, y desde ahí 2 y ninguno", () => {
    expect(contar(PRIMERA_VEZ_CON_PERMISO)).toEqual({ toques: 7, desbloqueos: 2 });
    expect(contar(CON_EL_PERMISO)).toEqual({ toques: 2, desbloqueos: 0 });
    expect(contar(enAngosto(PRIMERA_VEZ_CON_PERMISO))).toEqual({ toques: 8, desbloqueos: 2 });
    expect(contar(enAngosto(CON_EL_PERMISO))).toEqual({ toques: 3, desbloqueos: 0 });
    // Entre Sortear y el show no queda nada, ni la huella.
    for (const r of [PRIMERA_VEZ_CON_PERMISO, CON_EL_PERMISO]) {
      expect(r.at(-1)).toEqual({ tipo: "toque", que: TOQUE_DE_SELLAR });
      expect(despuesDeSellar(r)).toEqual([]);
    }
    // Es la primera vez de siempre con la huella de sortear mudada a su propio toque, antes de la lista.
    expect(PRIMERA_VEZ_CON_PERMISO.filter((p) => !(p.tipo === "toque" && p.que === "Confirmar que soy yo")).filter((p) => p.tipo === "toque")).toEqual(PRIMERA_VEZ.filter((p) => p.tipo === "toque"));
  });

  it("el auditor elige qué mide según la bandera que dice el armado, y sin poder leerla mide lo de siempre", () => {
    expect(recorridosDelArmado({ VITE_PERMISO: "1" })).toEqual({ permiso: true, primera: "PRIMERA_VEZ_CON_PERMISO", segunda: "CON_EL_PERMISO" });
    for (const sin of [null, {}, { VITE_PERMISO: "0" }, { VITE_PERMISO: "" }]) expect(recorridosDelArmado(sin)).toEqual({ permiso: false, primera: "PRIMERA_VEZ", segunda: "CON_LA_CUENTA_LISTA" });
  });

  it("el resumen dice cuántos toques y desbloqueos se midieron, si coincide con el diseño, y el ancho decide", () => {
    expect(esAngosto(1362)).toBe(false);
    expect(esAngosto(1099)).toBe(true);
    expect(esAngosto(390)).toBe(true);
    expect(esAngosto(1100)).toBe(false);
    const r = resumenDelRecorrido({ ancho: 1362, clics: 6, desbloqueos: 2, esperados: contar(PRIMERA_VEZ) });
    expect(r).toMatchObject({ ancho: 1362, angosto: false, toques: 6, desbloqueos: 2, toquesEsperados: 6, desbloqueosEsperados: 2, coincide: true });
    expect(textoDeToques(r)).toBe("6 toques y 2 desbloqueos");
    const angosto = resumenDelRecorrido({ ancho: 390, clics: 7, desbloqueos: 2, esperados: contar(enAngosto(PRIMERA_VEZ)) });
    expect(angosto).toMatchObject({ angosto: true, toques: 7, desbloqueos: 2, coincide: true });
    // Un toque de más o de menos no puede pasar por bueno.
    expect(resumenDelRecorrido({ ancho: 1362, clics: 5, desbloqueos: 2, esperados: contar(PRIMERA_VEZ) }).coincide).toBe(false);
    expect(resumenDelRecorrido({ ancho: 1362, clics: 6, desbloqueos: 1, esperados: contar(PRIMERA_VEZ) }).coincide).toBe(false);
  });
});
