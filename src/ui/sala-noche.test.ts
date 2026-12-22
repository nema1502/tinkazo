// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";

/**
 * La lista en grande (`sala.ts`) con el enlace de la noche (`juntos/`): si la noche se muda a otro enlace con la lista a la
 * vista, el QR y lo que se manda pasan al nuevo. El de antes ya no se actualiza.
 */
const h = vi.hoisted(() => ({ noche: "https://tinkazo.example.org/c/Noche001#clave", qr: [] as string[], lados: [] as number[], pedidos: 0, sobra: 0, falla: false }));
vi.mock("./participants", () => ({ parseNames: () => ["Ana", "Beto", "Carla"] }));
vi.mock("./qr", () => ({
  pintarQr: async (img: HTMLImageElement, enlace: string, lado: number) => {
    h.qr.push(enlace);
    h.lados.push(lado);
    img.style.width = img.style.height = `${lado}px`;
    return true;
  },
}));
vi.mock("../contar", () => ({ contar: () => undefined }));
vi.mock("../juntos/sala", () => ({ sePuedeSeguir: () => true, pedirElEnlace: async () => (h.pedidos++, h.noche) }));

vi.mock("../nombre/en-la-noche", () => ({
  direccionDeLaNoche: () => null,
  ponerEnLaLista: (caja: HTMLElement) => {
    if (!h.falla) caja.insertAdjacentHTML("beforeend", `<div class="nom"></div>`);
  },
}));

beforeEach(() => {
  h.qr.length = 0;
  h.lados.length = 0;
  h.falla = false;
  document.body.innerHTML = '<input id="prize" value="Una pizza">';
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: false, media: q }));
  vi.stubGlobal("CompressionStream", undefined);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

/** Una pantalla donde al recuadro del QR, con el QR entero, le sobran `h.sobra` px de alto. */
const conAlto = (sobra: number): void => {
  h.sobra = sobra;
  vi.spyOn(HTMLElement.prototype, "offsetParent", "get").mockReturnValue(document.body);
  vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockImplementation(function (this: HTMLElement) {
    return this.classList.contains("sala-qr") ? 500 : 0;
  });
  vi.spyOn(Element.prototype, "scrollHeight", "get").mockReturnValue(500);
  vi.spyOn(Element.prototype, "clientHeight", "get").mockImplementation(function (this: Element) {
    return this.classList.contains("sala-body") ? 500 - h.sobra : 500;
  });
};
const ENTERO = Math.max(200, Math.min(innerWidth * 0.24, innerHeight * 0.44));

it.each([
  ["entra entero, y queda como siempre", 0, false, [ENTERO]],
  ["le falta lugar, y se achica solo lo que falta", 20, false, [ENTERO, ENTERO - 20]],
  ["no hay lugar para nada, y no baja de lo que se puede leer", 900, false, [ENTERO, 200]],
  ["no se puso nada, y no se achica por nada", 20, true, [ENTERO]],
])("con los nombres prendidos, el QR de la sala: %s", async (_, sobra, falla, lados) => {
  vi.stubEnv("VITE_NOMBRES", "1");
  conAlto(sobra);
  h.falla = falla;
  const { mostrarLista } = await import("./sala");
  await mostrarLista();
  const sala = document.querySelector<HTMLElement>(".sala") as HTMLElement;
  // El primero es el de la lista, antes de que esté el de la noche.
  await vi.waitFor(() => expect(h.lados.slice(1)).toEqual(lados));
  await new Promise((r) => setTimeout(r, 0));
  expect(h.lados.slice(1)).toEqual(lados);
  sala.querySelector<HTMLButtonElement>("[data-cerrar]")?.click();
});

it("si la noche se muda de enlace, el QR y lo que se manda pasan al nuevo, y cerrada ya no escucha", async () => {
  const { mostrarLista } = await import("./sala");
  await mostrarLista();
  const sala = document.querySelector<HTMLElement>(".sala") as HTMLElement;
  await vi.waitFor(() => expect(sala.dataset.url).toBe(h.noche));
  h.noche = "https://tinkazo.example.org/c/Noche002#clave";
  document.dispatchEvent(new CustomEvent("tinkazo:juntos-enlace"));
  await vi.waitFor(() => expect(sala.dataset.url).toBe(h.noche));
  expect(h.qr[h.qr.length - 1]).toBe(h.noche);
  sala.querySelector<HTMLButtonElement>("[data-cerrar]")?.click();
  const antes = h.pedidos;
  document.dispatchEvent(new CustomEvent("tinkazo:juntos-enlace"));
  await new Promise((r) => setTimeout(r, 0));
  expect(h.pedidos).toBe(antes);
});
