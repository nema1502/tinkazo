// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";

/**
 * Un logo que este navegador ya no puede abrir (una huella guardada que no decodifica, un WebP en un celular viejo): la
 * pieza se quita sola y avisa, y quien la puso saca lo que armó alrededor. En el resultado en grande, su renglón de la
 * tarjeta y Hecho con suelto. En el show, vuelve la llama. Nunca un hueco ni una firma sola.
 */

vi.mock("../logo", async (original) => ({ ...(await original<typeof import("../logo")>()), logoALienzo: async () => null }));

describe("un logo que no abre", () => {
  it("la pieza se quita sola y avisa con alFallar", async () => {
    const { crearPieza } = await import("./logo-pieza");
    const caja = document.createElement("div");
    document.body.append(caja);
    const alFallar = vi.fn();
    const alAbrir = vi.fn();
    const pieza = crearPieza({ t: "image/png", b: "iVBORw0KGgo=" }, { lugar: "gano", hecho: true, alFallar }, alAbrir);
    caja.append(pieza);
    await new Promise((r) => setTimeout(r, 0));
    expect(pieza.isConnected).toBe(false);
    expect(alFallar).toHaveBeenCalledTimes(1);
    expect(alAbrir).not.toHaveBeenCalled();
  });

  it("el resultado en grande saca el renglón de la tarjeta y Hecho con cuando la pieza no abre", () => {
    const p = readFileSync("src/ui/pantalla.ts", "utf8");
    expect(p).toContain("for (const e of alrededor.splice(0)) e.remove();");
    expect(p).toContain("alrededor.push(marca, firma);");
  });
});
