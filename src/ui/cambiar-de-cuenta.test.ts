import { describe, expect, it, vi } from "vitest";
import { ENTRADA_ESPERA_UN_SALIR } from "../stellar/wallet-pollar";
import { LA_USA_OTRA_PESTANA, cambiarDesdeUnaVentana, cerrarParaCambiar, laUsaOtraPestana } from "./cambiar-de-cuenta";

describe("cerrar la sesión para entrar con otra cuenta", () => {
  it("sigue si se cerró, y también si cerrarla falló por otra cosa", async () => {
    const cerrar = vi.fn(async () => undefined);
    expect(await cerrarParaCambiar(cerrar)).toBe(true);
    expect(cerrar).toHaveBeenCalledWith({ paraCambiar: true });
    expect(await cerrarParaCambiar(async () => Promise.reject(new Error("sin red")))).toBe(true);
  });

  it("no sigue si otra pestaña está usando la cuenta", async () => {
    expect(await cerrarParaCambiar(async () => Promise.reject(new Error(LA_USA_OTRA_PESTANA)))).toBe(false);
    expect(laUsaOtraPestana(new Error("tope"))).toBe(false);
  });

  it("desde una ventana: se cierra en el mismo toque aunque la red no conteste, y la entrada se abre cuando la sesión se cerró", async () => {
    const pasos: string[] = [];
    let contesta: () => void = () => undefined;
    const cerrarSesion = vi.fn(() => new Promise<void>((r) => (contesta = r)));
    const listo = cambiarDesdeUnaVentana({ frena: () => false, cerrarSesion, alSalir: () => pasos.push("ventana cerrada"), entrar: () => pasos.push("entrar") });
    expect(pasos).toEqual(["ventana cerrada"]);
    contesta();
    await listo;
    expect(pasos).toEqual(["ventana cerrada", "entrar"]);
  });

  it("desde una ventana, con otra pestaña usando la cuenta: lo dice, y la ventana queda", async () => {
    const pasos: string[] = [];
    const cerrarSesion = vi.fn(async () => Promise.reject(new Error(LA_USA_OTRA_PESTANA)));
    await cambiarDesdeUnaVentana({ frena: () => true, cerrarSesion, alSalir: () => pasos.push("ventana cerrada"), entrar: () => pasos.push("entrar") });
    expect(cerrarSesion).toHaveBeenCalledTimes(1);
    expect(pasos).toEqual([]);
  });

  it("es el mismo motivo con que la entrada espera a otra pestaña", () => {
    expect(LA_USA_OTRA_PESTANA).toBe(ENTRADA_ESPERA_UN_SALIR);
  });
});
