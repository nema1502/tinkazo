// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ cambios: [] as string[] }));
vi.mock("../stellar/config", async (orig) => {
  const o = await orig<typeof import("../stellar/config")>();
  return {
    ...o,
    hayModoOficial: true,
    network: { ...o.network, name: "testnet" },
    // Como la de verdad: la página del otro modo se carga con la dirección de ese momento.
    changeMode: (red: string) => {
      h.cambios.push(`${red} ${location.search}${location.hash}`);
      return true;
    },
  };
});
vi.mock("../stellar/alta-oferta", async (orig) => ({ ...(await orig<typeof import("../stellar/alta-oferta")>()), regaloAbierto: async () => 0, comoCuentaElServicio: async () => null }));

import { setLang } from "../i18n";
import { sumarDesdeUnEnlace } from "./sumar-desde-un-enlace";

const hoja = (): HTMLElement | null => document.querySelector(".modo-back");
const tocar = (cual: string): void => hoja()?.querySelector<HTMLButtonElement>(cual)?.click();

/** Lo que pasa de verdad en el modo Prueba, con la hoja Oficial o Prueba de siempre. */
describe("Sumar eventos en el modo Prueba", () => {
  beforeEach(async () => {
    h.cambios = [];
    document.body.replaceChildren();
    sessionStorage.clear();
    setLang("es");
    history.replaceState(null, "", "/?sumar=1&lang=es#sortear");
    await sumarDesdeUnEnlace(() => false);
  });

  it("la hoja dice por qué salió, en los dos idiomas, y mientras nadie elige el pedido no queda en la dirección", async () => {
    expect(hoja()?.querySelector("h3 + p")?.textContent).toBe("Los eventos se suman en Oficial.");
    expect(location.search).toBe("?lang=es");
    document.body.replaceChildren();
    setLang("en");
    history.replaceState(null, "", "/?sumar=1#sortear");
    await sumarDesdeUnEnlace(() => false);
    expect(hoja()?.querySelector("h3 + p")?.textContent).toBe("You add events in Live.");
  });

  it("al pasar a Oficial el pedido va con la persona: allá se abre la ventana de sumar", () => {
    tocar(".modo-cambiar");
    expect(h.cambios).toEqual(["mainnet ?lang=es&sumar=1#sortear"]);
  });

  it("cerrar la hoja o Tengo un cupón es otra cosa: el pedido se olvida", async () => {
    tocar(".modo-cupon");
    expect(h.cambios).toEqual(["mainnet ?lang=es#sortear"]);
    [...(hoja()?.querySelectorAll("button") ?? [])].at(-1)?.click();
    expect(hoja()).toBeNull();
    expect(location.search).toBe("?lang=es");
  });
});
