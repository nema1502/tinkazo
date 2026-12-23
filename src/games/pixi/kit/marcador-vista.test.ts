// @vitest-environment jsdom
import { Container } from "pixi.js";
import { describe, expect, it } from "vitest";
import { crearMarcadorVista } from "./marcador-vista";

/** El contador le guarda su lugar entre los nombres solo mientras se ve. */
describe("el lugar del contador", () => {
  it("se reserva mientras se ve, se suelta cuando se apaga del todo y vuelve cuando se prende", () => {
    const avisos: (number | null)[] = [];
    const S = {
      hud: new Container(), u: () => 1, sw: () => 1366, top: () => 82,
      text: () => Object.assign(new Container(), { anchor: { set: () => undefined }, style: {}, text: "" }),
      reservarContador: (r: readonly unknown[] | null) => void avisos.push(r ? r.length : null),
    };
    const vista = crearMarcadorVista(S as unknown as Parameters<typeof crearMarcadorVista>[0], () => "QUEDAN", { de: () => "DE", cuantos: 12 });
    vista.pintar(12);
    expect(avisos).toEqual([2]);
    for (const a of [1, 0.6, 0.2]) vista.alfa(a);
    expect(avisos).toEqual([2]);
    for (const a of [0, 0, 0]) vista.alfa(a);
    expect(avisos).toEqual([2, null]);
    vista.alfa(0.3);
    expect(avisos).toEqual([2, null, 2]);
    vista.ocultar(true);
    expect(avisos).toEqual([2, null, 2, null]);
  });
});
