// @vitest-environment node
import { describe, expect, it } from "vitest";
import { disponer, renglonesDelNombre, type Medir } from "./disposicion";

/** Una letra gruesa mide algo más de media altura. Alcanza para comprobar que todo entra. */
const medir: Medir = (texto, px) => [...texto].reduce((s, c) => s + (/[ilj.,' ]/.test(c) ? 0.3 : /[mwMW]/.test(c) ? 0.92 : 0.62), 0) * px;

const PANTALLAS: readonly [string, number, number][] = [
  ["celular chico", 320, 568], ["celular", 390, 844], ["celular bajo", 360, 640], ["celular acostado", 844, 390], ["celular chico acostado", 568, 320],
  ["tableta parada", 768, 1024], ["tableta", 1024, 768], ["laptop", 1366, 768], ["laptop con zoom", 683, 384], ["televisor", 1920, 1080], ["4K", 3840, 2160],
];
const NOMBRES = ["Ñ", "Ana Paz", "Ana Lucía Quispe Rojas", "María Fernanda Guadalupe Quispe Mamani Zurita", "Maximiliano_Alexander_Constantino_Rosario", "José de la Cruz y de los Santos del Valle Alto Montes de Oca"];

describe("dónde va cada cosa en la escena de quien ganó", () => {
  for (const [cual, W, H] of PANTALLAS) for (const conQr of [true, false]) it(`${cual} de ${W} por ${H}${conQr ? ", con el QR" : ""}: todo entra y nada se pisa`, () => {
    for (const nombre of NOMBRES) {
      const pie = "Salieron entre 2000 personas", d = disponer({ nombre, conQr, pie }, W, H, medir), { placa, botones, tarima, qr } = d;
      const dice = `${nombre} en ${W}x${H}`;
      // El nombre va entero, en sus renglones y adentro de la placa.
      expect(d.renglones.join(" "), dice).toBe(nombre);
      for (const r of d.renglones) expect(medir(r, d.g2), dice).toBeLessThanOrEqual(d.anchoLibre + 1);
      expect(d.nombreY + (d.renglones.length - 1) * d.g2 * 0.97, dice).toBeLessThanOrEqual(placa.y + placa.h);
      expect(d.nombreY - d.g2 * 0.75, dice).toBeGreaterThanOrEqual(placa.y + d.padY + d.g1 * 0.9);
      // Entre cuántos salió, en el celular parado: debajo del nombre, sin pisarlo y adentro de la placa.
      expect(d.pie !== null, dice).toBe(d.retrato);
      if (d.pie) {
        expect(d.pie.y - d.pie.px * 0.8, dice).toBeGreaterThan(d.nombreY + (d.renglones.length - 1) * d.g2 * 0.97);
        expect(d.pie.y, dice).toBeLessThan(placa.y + placa.h);
        expect(medir(pie, d.pie.px), dice).toBeLessThanOrEqual(d.anchoLibre + 1);
      }
      // La placa entra en la pantalla y deja libres los botones.
      expect(placa.x, dice).toBeGreaterThanOrEqual(0);
      expect(placa.x + placa.w, dice).toBeLessThanOrEqual(W);
      expect(placa.y + placa.h + d.canto, dice).toBeLessThanOrEqual(botones.y);
      expect(botones.y + botones.alto, dice).toBeLessThanOrEqual(H);
      // La persona, con los brazos y el premio arriba, no se corta.
      expect(tarima.y, dice).toBeGreaterThanOrEqual(0);
      expect(d.figura * 92, dice).toBeLessThanOrEqual(tarima.h);
      expect(d.figura * 76, dice).toBeLessThanOrEqual(W);
      expect(d.figura, dice).toBeGreaterThan(0.9);
      if (qr) {
        expect(qr.x + qr.w, dice).toBeLessThanOrEqual(placa.x + placa.w);
        expect(qr.y + qr.h, dice).toBeLessThanOrEqual(placa.y + placa.h);
        expect(placa.x + d.padX + d.anchoLibre, dice).toBeLessThanOrEqual(qr.x);
      }
    }
  });

  it("un nombre común se lee desde el fondo de la sala: más grande que el cartel de antes", () => {
    for (const [, W, H] of PANTALLAS.slice(7)) {
      const d = disponer({ nombre: "Ana Lucía Quispe Rojas", conQr: true }, W, H, medir);
      expect(d.g2 / H).toBeGreaterThan(0.075);
      expect(d.g1 / H).toBeGreaterThanOrEqual(0.0259);
    }
    expect(disponer({ nombre: "Ana Lucía Quispe Rojas", conQr: true }, 390, 844, medir).g2).toBeGreaterThanOrEqual(40);
  });

  it("con todo igual, el nombre se parte parejo y en pocos renglones", () => {
    expect(renglonesDelNombre("Ana Lucía Quispe Rojas", 700, 140, 100, medir).renglones).toEqual(["Ana Lucía", "Quispe Rojas"]);
    expect(renglonesDelNombre("Ana Paz", 700, 140, 100, medir).renglones).toEqual(["Ana Paz"]);
  });
});
