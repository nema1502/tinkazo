// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { ladoDelQr } from "./pantalla";

/**
 * El QR del resultado en grande cede antes que el nombre (`ladoDelQr`): se calcula con el tamaño de ahora, también después de
 * achicar la ventana, y nunca se come el alto que necesita quien ganó.
 */
describe("el lado del QR del resultado en grande", () => {
  it("en el celular parado, con su marco y su línea, ocupa un tercio del alto como mucho", () => {
    for (const [ancho, alto] of [[390, 844], [360, 640], [375, 667]] as const) {
      expect(ladoDelQr(1, ancho, alto) + 70, `${ancho}x${alto}`).toBeLessThanOrEqual(alto / 3);
    }
  });

  it("en la compu, menos de la mitad del alto: el nombre se queda con el resto", () => {
    for (const [ancho, alto] of [[1440, 900], [1280, 720], [1920, 1080]] as const) {
      for (const n of [1, 3, 8]) expect(ladoDelQr(n, ancho, alto), `${ancho}x${alto} con ${n}`).toBeLessThan(alto / 2);
    }
  });

  it("sale del tamaño de ahora: al pasar de 1440x900 a 1280x720 el QR se achica", () => {
    expect(ladoDelQr(1, 1280, 720)).toBeLessThan(ladoDelQr(1, 1440, 900));
  });
});
