// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { medidasConZoom, medidasFijas, medidasLegibles, pintarQrFijo } from "./qr";

/**
 * El QR del panel de una campaña mide lo mismo en pantalla con cualquier zoom y cualquier pantalla, y se dibuja nítido para la
 * densidad de ese momento: cada módulo cae en píxeles enteros y nunca baja de tres.
 */

const DENSIDADES = [1, 1.25, 1.5, 2, 2.5, 3];
// Versiones de QR que salen con un enlace de campaña: de 41 a 69 módulos de lado más el margen de 4 a cada lado.
const TOTALES = [49, 53, 57, 61, 69, 77];

describe("las medidas del QR de tamaño fijo", () => {
  it("el tamaño en pantalla es el mismo con cualquier densidad", () => {
    for (const total of TOTALES) {
      const lados = DENSIDADES.map((d) => medidasFijas(total, 300, d).lado);
      expect(new Set(lados).size, `total ${total}`).toBe(1);
    }
  });

  it("el lado es un número entero de píxeles por módulo y entra en el lugar", () => {
    for (const total of TOTALES) {
      const m = medidasFijas(total, 300, 1);
      expect(m.lado).toBe(m.modulo * total);
      expect(Number.isInteger(m.modulo)).toBe(true);
      expect(m.lado).toBeLessThanOrEqual(300);
      expect(m.lado).toBeGreaterThan(300 - total);
    }
  });

  it("cada módulo se dibuja con píxeles del equipo enteros y nunca menos de tres", () => {
    for (const total of TOTALES) {
      for (const d of [0.5, ...DENSIDADES]) {
        const m = medidasFijas(total, 300, d);
        expect(Number.isInteger(m.cell), `total ${total}, densidad ${d}`).toBe(true);
        expect(m.cell, `total ${total}, densidad ${d}`).toBeGreaterThanOrEqual(3);
        // Alcanza para lo que se ve: el dibujo nunca se achica al mostrarlo, salvo con la pantalla alejada.
        if (d >= 1) expect(m.cell).toBeGreaterThanOrEqual(m.modulo * d);
      }
    }
  });

  it("con una densidad entera el dibujo es exacto, sin reescalar", () => {
    for (const d of [1, 2, 3]) {
      const m = medidasFijas(53, 300, d);
      expect(m.cell).toBe(m.modulo * d);
    }
  });

  it("en un lugar angosto baja el módulo pero no de tres píxeles", () => {
    expect(medidasFijas(53, 288, 1).modulo).toBe(5);
    expect(medidasFijas(53, 120, 1).modulo).toBe(3);
  });

  it("dice si el QR entra con módulos legibles: con menos de tres píxeles por módulo no se dibuja", () => {
    expect(medidasFijas(65, 224, 1).entra).toBe(true);
    expect(medidasFijas(65, 195, 1).entra).toBe(true);
    // Una caja angosta (zoom alto): el lado con el piso de 3 se pasaría y el navegador lo achicaría.
    expect(medidasFijas(65, 194, 1).entra).toBe(false);
    expect(medidasFijas(65, 120, 1).entra).toBe(false);
    expect(medidasFijas(65, 120, 1).lado).toBeGreaterThan(120);
  });
});

describe("el QR de un pago con el zoom alto", () => {
  it("al 200 % entra con módulos enteros en px del equipo, y más grandes que los de siempre sin zoom", () => {
    // El 40 % del alto de 1366 x 768 y de 1280 x 720, al 200 %, con los 61 módulos del enlace de pago.
    expect(medidasConZoom(61, 153, 2, 2)).toEqual({ lado: 152.5, cell: 5 });
    expect(medidasConZoom(61, 144, 2, 2)).toEqual({ lado: 122, cell: 4 });
  });
  it("sin zoom, o si ni así se lee, no entra: quedan los datos para copiar", () => {
    expect(medidasConZoom(61, 153, 1, 1)).toBeNull();
    expect(medidasConZoom(61, 110, 2, 2)).toBeNull();
    // Con mucha densidad cada módulo sigue midiendo al menos 2 px de CSS.
    expect(medidasConZoom(61, 110, 3, 3)).toBeNull();
  });
});

describe("el QR de un pago en una ventana baja", () => {
  // Lo que mide sin mirar el alto: 3 px por módulo.
  it.each([
    [61, 420, 1],
    [61, 420, 1.25],
    [61, 390, 1.5],
    [65, 450, 1],
    [65, 450, 1.25],
    [65, 300, 2],
    // Una pantalla Retina sin zoom: la densidad es del equipo y los cuadritos no se ven más grandes.
    [65, 330, 2],
    [65, 400, 2],
    [65, 420, 2],
    [65, 400, 3],
  ])("con %i módulos, %i px de alto y densidad %f sale con el tamaño de siempre: el alto no lo esconde", (total, alto, dpr) => {
    const m = medidasLegibles(total, 224, Math.floor(alto * 0.4), dpr);
    expect(m?.lado).toBe(total * 3);
    expect(m?.cell).toBe(Math.ceil(3 * dpr));
  });
  it("se achica para dejar lugar solo si así se lee, y sin ancho no sale", () => {
    expect(medidasLegibles(61, 224, 153, 2, 2)).toEqual({ lado: 152.5, cell: 5 });
    expect(medidasLegibles(61, 224, 320, 1)?.lado).toBe(183);
    expect(medidasLegibles(49, 224, 160, 1)?.lado).toBe(147);
    for (const alto of [90, 400]) expect(medidasLegibles(65, 120, alto, 1)).toBeNull();
  });

  afterEach(() => vi.restoreAllMocks());
  it.each([
    ["una Retina sin zoom", 1440, 1440, 183],
    ["una pantalla común al 200 %", 1440, 720, 122],
  ])("con la misma densidad y el mismo alto, se achica solo si es por el zoom: %s", async (_donde, afuera, adentro, lado) => {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({ fillRect() {} } as never);
    vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockReturnValue("data:image/png;base64,");
    vi.stubGlobal("devicePixelRatio", 2);
    vi.stubGlobal("outerWidth", afuera);
    vi.stubGlobal("innerWidth", adentro);
    const caja = document.createElement("div"), img = document.createElement("img");
    caja.append(img);
    const enlace = `web+stellar:pay?destination=G${"A".repeat(55)}&amount=4.99&asset_code=USDC&asset_issuer=G${"B".repeat(55)}&memo=12345678`;
    try {
      expect(await pintarQrFijo(img, enlace, 224, true, 150)).toBe(true);
      expect(Number.parseFloat(img.style.width)).toBe(lado);
    } finally {
      vi.unstubAllGlobals();
    }
  });
  it.each([1, 1.25, 2])("el enlace de pago se dibuja en una ventana de 300 px de alto con densidad %f, y se esconde solo si falta el ancho", async (dpr) => {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({ fillRect() {} } as never);
    vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockReturnValue("data:image/png;base64,");
    vi.stubGlobal("devicePixelRatio", dpr);
    const caja = document.createElement("div"), img = document.createElement("img");
    caja.append(img);
    const enlace = `web+stellar:pay?destination=G${"A".repeat(55)}&amount=4.99&asset_code=USDC&asset_issuer=G${"B".repeat(55)}&memo=12345678`;
    expect(await pintarQrFijo(img, enlace, 224, true, 120)).toBe(true);
    expect(img.dataset.qrAngosto).toBe("0");
    expect(Number.parseFloat(img.style.width)).toBeGreaterThan(150);
    Object.defineProperty(caja, "clientWidth", { value: 90 });
    expect(await pintarQrFijo(img, enlace, 224, true, 120)).toBe(false);
    expect(img.dataset.qrAngosto).toBe("1");
    vi.unstubAllGlobals();
  });
});
