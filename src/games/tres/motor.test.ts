// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";

/** El motor común del 3D con una placa de mentira: qué se ve de su lienzo cuando la placa se va y cuando vuelve. */
const placa = vi.hoisted(() => ({ dibujos: 0 }));
vi.mock("three", async (original) => ({
  ...(await original<typeof import("three")>()),
  WebGLRenderer: class {
    domElement = document.createElement("canvas");
    shadowMap = { enabled: false, type: 0 };
    setPixelRatio(): void {}
    getPixelRatio(): number {
      return 1;
    }
    setSize(): void {}
    render(): void {
      placa.dibujos++;
    }
    dispose(): void {}
    forceContextLoss(): void {
      this.domElement.dispatchEvent(new Event("webglcontextlost", { cancelable: true }));
    }
  },
}));

describe("el lienzo del 3D cuando se va la placa", () => {
  it("no se ve en blanco: se esconde, y vuelve con el primer cuadro dibujado", async () => {
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
    HTMLCanvasElement.prototype.getContext = (() => null) as never;
    const { crearMotor } = await import("./motor"), { PERFIL_BASE } = await import("./camara");
    const motor = crearMotor({ lienzoPixi: document.body.appendChild(document.createElement("canvas")), tema: "oscuro", auditar: false });
    if (!motor) throw new Error("no arrancó");
    const pasa = (que: string): boolean => motor.canvas.dispatchEvent(new Event(que, { cancelable: true })), seVe = (): boolean => motor.canvas.style.visibility !== "hidden";
    const cuadro = (): void => motor.cuadro({ t: 1, w: 800, h: 600, u: 1, cam: { x: 400, y: 300, zoom: 1, rot: 0, sacudonX: 0, sacudonY: 0 } }, PERFIL_BASE, () => undefined);
    cuadro();
    expect([seVe(), placa.dibujos]).toEqual([true, 1]);
    pasa("webglcontextlost");
    cuadro();
    expect([seVe(), placa.dibujos]).toEqual([false, 1]);
    pasa("webglcontextrestored");
    expect(seVe()).toBe(false);
    cuadro();
    expect([seVe(), placa.dibujos]).toEqual([true, 2]);
    // Al cerrar se suelta la placa a propósito: el lienzo se va, y nadie lo deja escondido.
    motor.destruir();
    expect([seVe(), motor.canvas.isConnected]).toEqual([true, false]);
    vi.unstubAllGlobals();
  });
});
