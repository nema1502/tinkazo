import { describe, expect, it, vi } from "vitest";
import { probarOtraVez } from "./recarga";

/** Un almacén de la pestaña de mentira. */
function almacen(): Storage {
  const datos = new Map<string, string>();
  return {
    get length() {
      return datos.size;
    },
    clear: () => datos.clear(),
    getItem: (k) => datos.get(k) ?? null,
    key: (i) => [...datos.keys()][i] ?? null,
    removeItem: (k) => void datos.delete(k),
    setItem: (k, v) => void datos.set(k, String(v)),
  };
}

describe("probar de nuevo con una campaña que esta página no sirve", () => {
  it("la primera vez recarga, y la segunda de la misma sala pide la campaña en vez de recargar", () => {
    const a = almacen();
    const pedir = vi.fn();
    const recargar = vi.fn();
    probarOtraVez("ABCDEFGH", pedir, recargar, () => a);
    expect(recargar).toHaveBeenCalledTimes(1);
    expect(pedir).not.toHaveBeenCalled();
    probarOtraVez("ABCDEFGH", pedir, recargar, () => a);
    expect(recargar).toHaveBeenCalledTimes(1);
    // El toque ya hace algo visible: pide la campaña otra vez (que pinta Cargando) y no repinta la misma pantalla.
    expect(pedir).toHaveBeenCalledTimes(1);
  });

  it("otra sala en la misma pestaña tiene su propia recarga", () => {
    const a = almacen();
    const recargar = vi.fn();
    probarOtraVez("ABCDEFGH", vi.fn(), recargar, () => a);
    probarOtraVez("IJKLMNOP", vi.fn(), recargar, () => a);
    expect(recargar).toHaveBeenCalledTimes(2);
  });

  it("sin almacén no se puede saber si ya se recargó: no recarga y el toque pide la campaña otra vez", () => {
    const pedir = vi.fn();
    const recargar = vi.fn();
    probarOtraVez(
      "ABCDEFGH",
      pedir,
      recargar,
      () => {
        throw new Error("bloqueado");
      },
    );
    expect(recargar).not.toHaveBeenCalled();
    expect(pedir).toHaveBeenCalledTimes(1);
  });
});
