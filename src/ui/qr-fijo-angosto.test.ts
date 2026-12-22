// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { pintarQr, pintarQrFijo } from "./qr";

/**
 * El QR de un panel de pago en una caja angosta (zoom alto, ventana chica): con menos de tres píxeles por módulo no se dibuja,
 * y no queda a medias. Quien lo pide deja los datos a la vista.
 */

const ENLACE = `web+stellar:pay?destination=G${"A".repeat(55)}&amount=2.5&asset_code=USDC&asset_issuer=G${"B".repeat(55)}&memo=tk%3Ao%3AABCD2345&memo_type=MEMO_TEXT`;

/** Una imagen dentro de una caja de ese ancho, con un lienzo de mentira (jsdom no dibuja). */
function imagenEnCaja(ancho: number): HTMLImageElement {
  const caja = document.createElement("div");
  Object.defineProperty(caja, "clientWidth", { configurable: true, value: ancho });
  const img = document.createElement("img");
  caja.append(img);
  document.body.append(caja);
  return img;
}

afterEach(() => {
  vi.restoreAllMocks();
  document.body.innerHTML = "";
});

describe("el QR de tamaño fijo en una caja angosta", () => {
  it("si la caja no deja tres píxeles por módulo, no se dibuja ni se pone imagen, y lo dice", async () => {
    const lienzo = vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
    const img = imagenEnCaja(150);
    expect(await pintarQrFijo(img, ENLACE, 224, true)).toBe(false);
    expect(img.dataset.qrAngosto).toBe("1");
    expect(img.getAttribute("src")).toBeNull();
    expect(img.style.width).toBe("");
    // Ni siquiera llegó a armar el lienzo.
    expect(lienzo).not.toHaveBeenCalled();
  });

  it("con lugar de sobra, se dibuja con un lado entero que entra en la caja", async () => {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({ fillRect() {}, fillStyle: "" } as never);
    vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockReturnValue("data:image/png;base64,AA==");
    const img = imagenEnCaja(300);
    expect(await pintarQrFijo(img, ENLACE, 224)).toBe(true);
    expect(img.dataset.qrAngosto).toBe("0");
    expect(Number.parseInt(img.style.width, 10)).toBeLessThanOrEqual(224);
    expect(img.getAttribute("src")).toBe("data:image/png;base64,AA==");
  });

  it("sin pedir que se lea (el QR de la sala), una caja angosta no lo saca: se dibuja con tres píxeles por módulo como siempre", async () => {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({ fillRect() {}, fillStyle: "" } as never);
    vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockReturnValue("data:image/png;base64,BB==");
    const img = imagenEnCaja(150);
    img.setAttribute("src", "data:image/png;base64,VIEJO");
    expect(await pintarQrFijo(img, ENLACE, 224)).toBe(true);
    expect(img.getAttribute("src")).toBe("data:image/png;base64,BB==");
    expect(img.dataset.qrAngosto).toBe("0");
    expect(Number.parseInt(img.style.width, 10)).toBeGreaterThan(0);
  });

  it("por pintarQr, quien no lo pide (la sala) tampoco lo pierde, y quien lo pide (el pago) sí", async () => {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({ fillRect() {}, fillStyle: "" } as never);
    vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockReturnValue("data:image/png;base64,CC==");
    expect(await pintarQr(imagenEnCaja(150), ENLACE, 300, true)).toBe(true);
    expect(await pintarQr(imagenEnCaja(150), ENLACE, 224, true, true)).toBe(false);
  });
});
