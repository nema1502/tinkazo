// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";

/**
 * La lista en grande (`sala.ts`) con el enlace de la noche (`juntos/`): si la noche se muda a otro enlace con la lista a la
 * vista, el QR y lo que se manda pasan al nuevo. El de antes ya no se actualiza.
 */
const h = vi.hoisted(() => ({ noche: "https://tinkazo.example.org/c/Noche001#clave", qr: [] as string[], lados: [] as number[], pedidos: 0, mandado: [] as string[], avisar: (_: string | null): void => undefined }));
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
  ponerEnLaLista: (caja: HTMLElement, _: () => boolean, alCambiar: (url: string | null) => void) => {
    caja.insertAdjacentHTML("beforeend", `<div class="nom"></div>`);
    h.avisar = alCambiar;
  },
}));
vi.mock("./mandar", async (real) => ({ ...(await real<object>()), mandarTexto: async (texto: string) => (h.mandado.push(texto), "whatsapp") }));

beforeEach(() => {
  h.qr.length = 0;
  h.lados.length = 0;
  h.mandado.length = 0;
  document.body.innerHTML = '<input id="prize" value="Una pizza">';
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: false, media: q }));
  vi.stubGlobal("CompressionStream", undefined);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

const ENTERO = Math.max(200, Math.min(innerWidth * 0.24, innerHeight * 0.44));

it("con los nombres prendidos el QR queda entero y su recuadro no cambia: el nombre va arriba", async () => {
  vi.stubEnv("VITE_NOMBRES", "1");
  // Aunque al recuadro del QR le falte lugar, no se achica: lo escanean desde las sillas.
  vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(500);
  vi.spyOn(HTMLElement.prototype, "offsetParent", "get").mockReturnValue(document.body);
  vi.spyOn(Element.prototype, "scrollHeight", "get").mockReturnValue(900);
  vi.spyOn(Element.prototype, "clientHeight", "get").mockReturnValue(400);
  const { mostrarLista } = await import("./sala");
  await mostrarLista();
  const sala = document.querySelector<HTMLElement>(".sala") as HTMLElement;
  await vi.waitFor(() => expect(sala.querySelector(".sala-nom .nom")).not.toBeNull());
  await new Promise((r) => setTimeout(r, 0));
  // El primero es el de la lista, antes de que esté el de la noche.
  expect(h.lados.slice(1)).toEqual([ENTERO]);
  expect(sala.querySelector(".sala-qr .nom")).toBeNull();
  expect(sala.querySelector(".sala-qr p")?.textContent).toBeTruthy();
  sala.querySelector<HTMLButtonElement>("[data-cerrar]")?.click();
});

it("con el QR de la noche a la vista, Mandar ya manda ese enlace, también si lo del nombre todavía no bajó", async () => {
  vi.stubEnv("VITE_NOMBRES", "1");
  const { mostrarLista } = await import("./sala");
  await mostrarLista();
  const sala = document.querySelector<HTMLElement>(".sala") as HTMLElement;
  const mandar = sala.querySelector<HTMLButtonElement>("[data-mandar]") as HTMLButtonElement;
  // En el mismo instante en que el recuadro pasa a ser el de la noche.
  await new Promise<void>((listo) => {
    if (sala.dataset.url === h.noche) return listo();
    new MutationObserver((_, o) => {
      if (sala.dataset.url !== h.noche) return;
      o.disconnect();
      expect(sala.querySelector(".nom")).toBeNull();
      listo();
    }).observe(sala, { attributes: true });
  });
  mandar.click();
  expect(h.mandado[0]).toContain(h.noche);
  await vi.waitFor(() => expect(sala.querySelector(".nom")).not.toBeNull());
  h.avisar("https://tinkazo.example.org/devfest");
  mandar.click();
  expect(h.mandado[1]).toContain("https://tinkazo.example.org/devfest");
  // Se sacó el nombre: vuelve el enlace de la noche.
  h.avisar(null);
  mandar.click();
  expect(h.mandado[2]).toContain(h.noche);
  sala.querySelector<HTMLButtonElement>("[data-cerrar]")?.click();
});

it("con los nombres apagados no hay ningún lugar para ellos", async () => {
  const { mostrarLista } = await import("./sala");
  await mostrarLista();
  const sala = document.querySelector<HTMLElement>(".sala") as HTMLElement;
  await vi.waitFor(() => expect(sala.dataset.url).toBe(h.noche));
  expect(sala.querySelector(".sala-nom")).toBeNull();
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

it("si la barra de arriba crece después, por la placa o por cuántos entraron, la letra de la lista se ajusta otra vez", async () => {
  const mira: { avisar: () => void; mirando: Element[] }[] = [];
  vi.stubGlobal("ResizeObserver", class {
    mirando: Element[] = [];
    constructor(readonly avisar: () => void) {
      mira.push(this);
    }
    observe(x: Element): void {
      this.mirando.push(x);
    }
    disconnect(): void {
      this.mirando = [];
    }
  });
  // Cada nombre ocupa lo que su letra: entran mientras la letra no pase de una parte del alto.
  let alto = 400;
  const letra = (e: Element): number => parseFloat((e as HTMLElement).style.fontSize) || 0;
  vi.spyOn(Element.prototype, "clientHeight", "get").mockImplementation(() => alto);
  vi.spyOn(Element.prototype, "scrollHeight", "get").mockImplementation(function (this: Element) { return letra(this) * 10; });
  const { mostrarLista } = await import("./sala");
  await mostrarLista();
  const lista = document.querySelector<HTMLElement>(".sala-nombres") as HTMLElement;
  expect(lista.style.fontSize).toBe("40px");
  const suya = mira.find((x) => x.mirando.includes(lista));
  alto = 250;
  suya?.avisar();
  expect(lista.style.fontSize).toBe("25px");
  document.querySelector<HTMLButtonElement>(".sala [data-cerrar]")?.click();
  expect(suya?.mirando).toEqual([]);
});
