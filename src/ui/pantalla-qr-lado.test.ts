// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { ladoDelQr } from "./pantalla";

/**
 * El QR del resultado en grande cede antes que el nombre (`ladoDelQr`): se calcula con el tamaño de ahora, también después de
 * achicar la ventana, y nunca se come el alto que necesita quien ganó.
 */
describe("el lado del QR del resultado en grande", () => {
  it("en el celular parado no queda más chico que antes de la ficha: el 70 % del ancho, con uno o con varios", () => {
    for (const [ancho, alto] of [[390, 844], [390, 664], [360, 640], [375, 667], [320, 568]] as const) {
      for (const n of [1, 3, 8]) expect(ladoDelQr(n, ancho, alto), `${ancho}x${alto} con ${n}`).toBeGreaterThanOrEqual(Math.round(ancho * 0.7));
    }
  });

  it("con un comprobante largo, de muchos nombres, cada módulo del QR tiene en el celular los píxeles que tenía antes", async () => {
    const { default: qrcode } = await import("qrcode-generator");
    // Un enlace del largo del comprobante de un sorteo de muchos nombres: más de cien módulos por lado.
    const enlace = `https://tinkazo.app/verificar.html#${"A1b2C3d4E5".repeat(150)}`;
    const qr = qrcode(0, "L");
    qr.addData(enlace);
    qr.make();
    const total = qr.getModuleCount() + 8;
    expect(qr.getModuleCount()).toBeGreaterThan(100);
    // A densidad 3, la de un celular común, en píxeles enteros del equipo por módulo (`qrLienzo`): los mismos que con el 70 %
    // del ancho, que era el lado antes de la ficha.
    for (const [ancho, alto] of [[390, 844], [390, 664], [360, 640]] as const) {
      const ahora = Math.floor((ladoDelQr(3, ancho, alto) * 3) / total);
      expect(ahora, `${ancho}x${alto}`).toBeGreaterThanOrEqual(Math.floor((Math.round(ancho * 0.7) * 3) / total));
      expect(ahora, `${ancho}x${alto}`).toBeGreaterThanOrEqual(4);
    }
  });

  it("en el celular acostado no pasa del alto de la pantalla", () => {
    for (const [ancho, alto] of [[667, 375], [640, 360]] as const) expect(ladoDelQr(1, ancho, alto) + 70, `${ancho}x${alto}`).toBeLessThanOrEqual(alto);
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
