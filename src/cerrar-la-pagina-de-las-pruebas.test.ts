// @vitest-environment jsdom
import { promisify } from "node:util";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cortarLosRelojes } from "./cerrar-la-pagina-de-las-pruebas";

/** Un reloj de Node que nadie anota ni corta, para mirar si los de la página sonaron. */
const pasa = (ms: number): Promise<void> => new Promise((r) => void AbortSignal.timeout(ms).addEventListener("abort", () => r()));

afterEach(() => vi.useRealTimers());

describe("al irse la página de una prueba se van sus relojes", () => {
  it("los que quedaron armados no suenan más, de una vez o repetidos, pedidos a la página o sueltos", async () => {
    const suena = vi.fn();
    setTimeout(suena, 20);
    setInterval(suena, 5);
    window.setTimeout(suena, 20);
    window.setInterval(suena, 5);
    cortarLosRelojes();
    await pasa(60);
    expect(suena).not.toHaveBeenCalled();
  });

  it("mientras corren las pruebas suenan como siempre, con sus datos, y se pueden cortar a mano", async () => {
    const suena = vi.fn(), cortado = vi.fn();
    clearTimeout(setTimeout(cortado, 1));
    await new Promise<void>((r) => setTimeout((a: string, b: number) => (suena(a, b), r()), 1, "hola", 7));
    expect(suena).toHaveBeenCalledWith("hola", 7);
    expect(cortado).not.toHaveBeenCalled();
    await expect(promisify(setTimeout)(1, "listo")).resolves.toBe("listo");
  });

  it("con muchos relojes que ya sonaron, el que falta se corta igual", async () => {
    const suena = vi.fn();
    setTimeout(suena, 400);
    for (let vuelta = 0; vuelta < 3; vuelta++) await Promise.all(Array.from({ length: 900 }, () => new Promise((r) => setTimeout(r, 0))));
    cortarLosRelojes();
    await pasa(450);
    expect(suena).not.toHaveBeenCalled();
  });

  it("el reloj de mentira de una prueba no se toca", () => {
    vi.useFakeTimers();
    const suena = vi.fn();
    setTimeout(suena, 1_000);
    cortarLosRelojes();
    vi.advanceTimersByTime(1_000);
    expect(suena).toHaveBeenCalledTimes(1);
  });
});
