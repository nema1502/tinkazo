// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";

afterEach(() => {
  delete document.documentElement.dataset.navidad;
  history.replaceState(null, "", "/");
  vi.resetModules();
});

it.each(["", "?temporada=ninguna", "?temporada=otra", "?temporada=navidad"])(
  "la interfaz solo se decora con la vista previa explícita (%s)", async (busqueda) => {
    history.replaceState(null, "", `/${busqueda}`);
    await import("./navidad");
    expect(document.documentElement.hasAttribute("data-navidad")).toBe(busqueda === "?temporada=navidad");
  },
);
