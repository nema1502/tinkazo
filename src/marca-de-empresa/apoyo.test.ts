// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { apoyarElLogo, fondoDe } from "./apoyo";

/** El logo de Tu marca se guarda sin placa: sobre la cabecera y sobre el cartel de Tu marca, uno blanco tiene que verse igual. */
const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
let tinta: [number, number, number] = [255, 255, 255], entera = false;

/** Unas letras de un solo color sobre transparente, o una placa entera de ese color. */
function letras(w: number, h: number): Uint8ClampedArray {
  const d = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const adentro = y > h * 0.3 && y < h * 0.7 && x > w * 0.1 && x < w * 0.9 && Math.floor((x / w) * 16) % 2 === 0;
    if (entera || adentro) d.set([...tinta, 255], (y * w + x) * 4);
  }
  return d;
}
beforeEach(() => {
  tinta = [255, 255, 255];
  entera = false;
  localStorage.clear();
  document.head.innerHTML = "";
  document.body.innerHTML = '<header><div class="bar"><a class="wordmark" href="/">Tinkazo</a></div></header>';
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation((() => ({ drawImage: () => undefined, getImageData: (_x: number, _y: number, w: number, h: number) => ({ data: letras(w, h), width: w, height: h }) })) as never);
  HTMLImageElement.prototype.decode = async () => undefined;
  for (const lado of ["naturalWidth", "naturalHeight"] as const) vi.spyOn(HTMLImageElement.prototype, lado, "get").mockReturnValue(160);
});
afterEach(() => {
  vi.restoreAllMocks();
  delete document.documentElement.dataset.theme;
});

const sobre = async (fondo: string): Promise<string | null> => {
  const caja = document.createElement("div"), img = document.createElement("img");
  caja.style.backgroundColor = fondo;
  caja.append(img);
  document.body.append(caja);
  await apoyarElLogo(img, caja);
  return img.classList.contains("tm-apoyado") ? img.style.getPropertyValue("--tm-apoyo") : null;
};

describe("un logo directo sobre el fondo", () => {
  it("uno blanco va sobre la placa de noche en la cabecera clara, en el cartel y sobre el amarillo. Donde se ve, va solo", async () => {
    expect([await sobre("rgba(255, 250, 242, 0.93)"), await sobre("#f4ead9"), await sobre("#ffc629")]).toEqual(["#171126", "#171126", "#171126"]);
    expect([await sobre("rgba(23, 17, 38, 0.84)"), await sobre("#322843")]).toEqual([null, null]);
  });

  it("uno negro, lo mismo sobre lo oscuro", async () => {
    tinta = [10, 10, 10];
    expect([await sobre("#171126"), await sobre("#fffaf2")]).toEqual(["#ffffff", null]);
  });

  it("el que ya trae su placa queda como está, y sin saber el fondo no se toca", async () => {
    entera = true;
    expect(await sobre("#ffffff")).toBeNull();
    entera = false;
    expect(await sobre("transparent")).toBeNull();
    expect(fondoDe(document.createElement("div"))).toBeNull();
  });

  it("la cabecera y el cartel lo piden, y lo que se guarda no cambia", async () => {
    const hoja = document.createElement("style");
    hoja.textContent = '.tm-ficha { background-color: rgb(255, 250, 242); } [data-theme="dark"] .tm-ficha { background-color: rgb(23, 17, 38); } .tm-muestra { background-color: rgb(244, 234, 217); }';
    document.head.append(hoja);
    document.documentElement.dataset.theme = "light";
    const M = await import("./marca"), A = await import("./activa"), logo = { t: "image/png" as const, b: PNG };
    M.guardarMarca({ nombre: "Café Nora", logo });
    A.sortearConMiMarca();
    (await import("./en-la-herramienta")).iniciarMarcaEnLaHerramienta({ sinTerminar: () => false, enElMomento: () => false, sellada: () => false, sorteada: () => false, alCambiar: () => undefined });
    const apoyado = (s: string): boolean => document.querySelector(s)!.classList.contains("tm-apoyado");
    await vi.waitFor(() => expect(apoyado("#marca-puesta img")).toBe(true));
    document.documentElement.dataset.theme = "dark";
    await vi.waitFor(() => expect(apoyado("#marca-puesta img")).toBe(false));
    (await import("./ventana")).abrirTuMarca({ sortear: () => undefined });
    await vi.waitFor(() => expect(apoyado(".tm-logo")).toBe(true));
    expect(M.marcaGuardada()?.logo).toEqual(logo);
  });
});
