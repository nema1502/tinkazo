// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * El botón de terminar un sorteo sellado sin sortear (`verify.ts`) manda la transacción por su cuenta, sin pasar por
 * `grabar-sorteo.ts`. Con el sorteo por el servicio prendido deja su ficha antes de que la transacción pueda estar en la red
 * (`marca-del-camino.ts`), y la quita si el envío dice que no quedó nada.
 */

const pagina = readFileSync(join(process.cwd(), "verificar.html"), "utf8");

beforeAll(() => {
  window.matchMedia = ((q: string) =>
    ({ matches: false, media: q, onchange: null, addEventListener: () => undefined, removeEventListener: () => undefined, addListener: () => undefined, removeListener: () => undefined, dispatchEvent: () => false })) as typeof window.matchMedia;
});

beforeEach(() => {
  vi.resetModules();
  localStorage.clear();
  history.replaceState(null, "", "/verificar.html?lang=es");
  document.body.innerHTML = new DOMParser().parseFromString(pagina, "text/html").body.innerHTML;
});

type Opciones = { alMandar?: () => void };
const entregado = (valor: boolean): Error => Object.defineProperty(new Error("x"), "entregado", { value: valor });

async function montar() {
  await import("./i18n");
  const { mandarElSorteoPendiente } = await import("./verify");
  const { estaMarcado, claveDe } = await import("./ui/marca-del-camino");
  return { mandarElSorteoPendiente, marcado: (): boolean => estaMarcado(claveDe(7n), Date.now()) };
}

describe("terminar el sorteo desde el comprobante", () => {
  it("con el servicio prendido, la ficha ya está puesta cuando Pollar arranca a firmar y mandar, y un no definitivo la quita", async () => {
    const { mandarElSorteoPendiente, marcado } = await montar();
    const vistos: boolean[] = [];
    const anchor = {
      stepLabel: (s: string) => `paso ${s}`,
      drawOnChain: async (_id: bigint, _g: Uint8Array, _alPaso: (s: string) => void, op: Opciones = {}) => {
        vistos.push(marcado());
        op.alMandar?.();
        vistos.push(marcado());
        throw entregado(false);
      },
    };
    const note = { textContent: "" as string | null };
    await expect(mandarElSorteoPendiente(anchor as never, 7n, new Uint8Array(96), note, true)).rejects.toThrow("x");
    expect(vistos).toEqual([false, true]);
    expect(marcado()).toBe(false);
  });

  it("en el paso de mandar deja su ficha y, si el envío no sabe cómo terminó, la conserva; los pasos llegan a la pantalla", async () => {
    const { mandarElSorteoPendiente, marcado } = await montar();
    const anchor = {
      stepLabel: (s: string) => `paso ${s}`,
      drawOnChain: async (_id: bigint, _g: Uint8Array, alPaso: (s: string) => void) => {
        alPaso("signing");
        alPaso("sending");
        throw entregado(true);
      },
    };
    const note = { textContent: "" as string | null };
    await expect(mandarElSorteoPendiente(anchor as never, 7n, new Uint8Array(96), note, true)).rejects.toThrow("x");
    expect(marcado()).toBe(true);
    expect(note.textContent).toBe("paso sending");
  });

  it("con el servicio apagado no escribe nada", async () => {
    const { mandarElSorteoPendiente, marcado } = await montar();
    const anchor = {
      stepLabel: (s: string) => s,
      drawOnChain: async (_id: bigint, _g: Uint8Array, alPaso: (s: string) => void, op: Opciones = {}) => {
        alPaso("sending");
        op.alMandar?.();
        return { winners: [], randomness: "", txHash: "ab" };
      },
    };
    await mandarElSorteoPendiente(anchor as never, 7n, new Uint8Array(96), { textContent: "" }, false);
    expect(marcado()).toBe(false);
  });
});

describe("el botón de terminar del comprobante", () => {
  it("manda por mandarElSorteoPendiente y no llama a drawOnChain por su cuenta (guarda de texto: montar la página con una ronda sellada es demasiado)", () => {
    const fuente = readFileSync(join(process.cwd(), "src", "verify.ts"), "utf8");
    const desde = fuente.indexOf("function offerToFinish(");
    expect(desde).toBeGreaterThan(-1);
    const hasta = fuente.indexOf(String.fromCharCode(10) + "}" + String.fromCharCode(10), desde);
    const cuerpo = fuente.slice(desde, hasta);
    expect(cuerpo).toContain('btn.addEventListener("click"');
    expect(cuerpo).toContain("mandarElSorteoPendiente(anchor,");
    expect(cuerpo).not.toContain("drawOnChain");
  });
});
