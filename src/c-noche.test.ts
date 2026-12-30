import { afterEach, describe, expect, it, vi } from "vitest";

/**
 * El enlace corto (`c.ts`) lleva a la página del evento o del comprobante con lo que la persona eligió en la dirección.
 * La noche completa a la vista apagada (`?noche=0`) también sigue: sin eso, quien la apaga llegaría a la página con la noche
 * prendida. Sin el parámetro, la dirección de destino es la de siempre. Sin red: el servicio de enlaces cortos, la cabecera
 * y la página son de mentira.
 */

vi.mock("./pagina", () => ({}));
vi.mock("./version-nueva", () => ({}));
vi.mock("./idioma", () => ({ onLangChange: () => undefined, texto: (k: string) => k }));
vi.mock("./dom", () => ({
  $: () => ({ style: {}, textContent: "", className: "", focus: () => undefined, addEventListener: () => undefined }),
}));
const h = vi.hoisted(() => ({ ruta: "/evento.html#zABC" }));
vi.mock("./enlace-corto", () => ({ abrir: async () => ({ ruta: h.ruta }), dejarLogoEntrante: () => undefined }));

/** Abre el enlace corto con `search` en la dirección y devuelve a dónde manda. */
async function destinoDe(search: string): Promise<string> {
  vi.resetModules();
  const destinos: string[] = [];
  vi.stubGlobal("document", { body: { dataset: {} } });
  vi.stubGlobal("location", {
    pathname: "/c/Ab3dE6gH",
    hash: "#clave",
    search,
    origin: "https://tinkazo.app",
    replace: (u: string) => void destinos.push(u),
  });
  await import("./c");
  await vi.waitFor(() => expect(destinos).toHaveLength(1));
  return destinos[0] as string;
}

afterEach(() => {
  h.ruta = "/evento.html#zABC";
  vi.unstubAllGlobals();
});

describe("el enlace corto y la noche completa a la vista", () => {
  it("sin el parámetro, el destino es el de siempre", async () => {
    expect(await destinoDe("")).toBe("/evento.html?o=short#zABC");
    expect(await destinoDe("?lang=en&o=qr")).toBe("/evento.html?lang=en&o=qr#zABC");
    // El portugués está solo en la portada: no viaja a la página del evento, que no lo tiene.
    expect(await destinoDe("?lang=pt&o=qr")).toBe("/evento.html?o=qr#zABC");
    expect(await destinoDe("?lang=xx&o=qr")).toBe("/evento.html?o=qr#zABC");
  });

  it("con ?noche=0, la página de destino también la trae apagada", async () => {
    expect(await destinoDe("?noche=0")).toBe("/evento.html?noche=0&o=short#zABC");
    expect(await destinoDe("?lang=en&noche=0&o=qr")).toBe("/evento.html?lang=en&noche=0&o=qr#zABC");
  });

  it("el nombre del evento por el que se entró sigue, y uno que no es una dirección no", async () => {
    expect(await destinoDe("?n=feria-de-ciencias")).toBe("/evento.html?o=short&n=feria-de-ciencias#zABC");
    expect(await destinoDe("?n=//otro.example.org/x")).toBe("/evento.html?o=short#zABC");
  });

  it("lo que el enlace guardado dice de cómo se cuenta llega a Comprobar: el modo, y si es una parte del evento", async () => {
    h.ruta = "/verificar.html?parte=1#zABC";
    expect(await destinoDe("?lang=en")).toBe("/verificar.html?lang=en&parte=1&o=short#zABC");
    h.ruta = "/verificar.html?modo=turnos&parte=1#zABC";
    expect(await destinoDe("")).toBe("/verificar.html?modo=turnos&parte=1&o=short#zABC");
    // Lo que se escriba en la dirección corta no la pone.
    h.ruta = "/verificar.html#zABC";
    expect(await destinoDe("?parte=1")).toBe("/verificar.html?o=short#zABC");
  });

  it("con otro valor, el parámetro no sigue: la noche ya está prendida", async () => {
    expect(await destinoDe("?noche=1")).toBe("/evento.html?o=short#zABC");
  });
});
