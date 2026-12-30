// @vitest-environment jsdom
import { Blob as BlobDeNode } from "node:buffer";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DICHOS, POR_HOJA, dibujarHoja, hojasPara, montar, nombresDe, pdfDe, repetido } from "./papelitos";

/** Un lienzo de mentira que anota lo que se escribe: cada letra mide la mitad de su alto. */
function lienzoDeMentira(): { lienzo: HTMLCanvasElement; escrito: string[] } {
  const escrito: string[] = [];
  const nada = (): void => undefined;
  const ctx = {
    font: "", scale: nada, fillRect: nada, beginPath: nada, moveTo: nada, lineTo: nada, stroke: nada, setLineDash: nada,
    fillText: (t: string) => void escrito.push(t),
    measureText: (t: string) => ({ width: t.length * Number(/([\d.]+)px/.exec(ctx.font)?.[1] ?? 0) * 0.5 }),
  };
  const lienzo = { width: 0, height: 0, getContext: () => ctx, toBlob: (listo: (b: Blob) => void) => listo(new Blob([new Uint8Array(50)])), setAttribute: nada };
  return { lienzo: lienzo as unknown as HTMLCanvasElement, escrito };
}

afterEach(() => void vi.unstubAllGlobals());

describe("los papelitos con nombres", () => {
  it.each([
    ["uno en cada renglón", "Ana\n\n  Luis  \r\nRosa"],
    ["en un renglón con comas", "Ana, Luis, Rosa"],
    ["numerados, como los manda un grupo", "1. Ana\n2. Luis\n3. Rosa"],
  ])("lee los nombres %s", (_, texto) => {
    expect(nombresDe(texto)).toEqual(["Ana", "Luis", "Rosa"]);
  });

  it("con varios renglones la coma es del nombre", () => {
    expect(nombresDe("Rojas, Ana\nPaz, Luis")).toEqual(["Rojas, Ana", "Paz, Luis"]);
    expect(nombresDe("  \n ")).toEqual([]);
  });

  it("avisa si un nombre está dos veces, sin mirar tildes ni mayúsculas", () => {
    expect(repetido(["José", "Ana", "jose"])).toEqual({ nombre: "José", veces: 2 });
    expect(repetido(["Ana", "Luis"])).toBeNull();
  });

  it("cada nombre sale en un papelito, sin perder a nadie entre las hojas", () => {
    const gente = Array.from({ length: POR_HOJA * 2 + 1 }, (_, i) => `Persona${i}`);
    const { lienzo, escrito } = lienzoDeMentira();
    expect(hojasPara(gente.length)).toBe(3);
    for (let h = 0; h < 3; h++) dibujarHoja(lienzo, gente, h, DICHOS.es);
    expect(escrito.filter((t) => t.startsWith("Persona"))).toEqual(gente);
  });

  it("un nombre muy largo se achica o se parte, y no se sale del papelito", () => {
    const { lienzo, escrito } = lienzoDeMentira();
    dibujarHoja(lienzo, ["Maximiliana Guadalupe Fernandez de Cordoba"], 0, DICHOS.es);
    expect(escrito.slice(1).join(" ")).toBe("Maximiliana Guadalupe Fernandez de Cordoba");
    expect(escrito.length).toBeGreaterThan(2);
  });

  it("el PDF lleva todas las hojas, y su índice apunta a cada parte", async () => {
    // El Blob de jsdom no se puede leer.
    vi.stubGlobal("Blob", BlobDeNode);
    const pdf = await pdfDe(Array.from({ length: 30 }, (_, i) => `P${i}`), DICHOS.en, lienzoDeMentira().lienzo);
    const texto = new TextDecoder("latin1").decode(await pdf.arrayBuffer());
    expect(texto).toContain("/Count 2");
    // A doble cara, cada papelito saldría con otro nombre en el dorso.
    expect(texto).toContain("/ViewerPreferences << /Duplex /Simplex >>");
    const lugares = [...texto.slice(texto.lastIndexOf("xref\n0")).matchAll(/^(\d{10}) 00000 n/gm)].map((m) => Number(m[1]));
    expect(lugares).toHaveLength(8);
    lugares.forEach((l, i) => expect(texto.slice(l).startsWith(`${i + 1} 0 obj`)).toBe(true));
  });

  it("sin nombres la tecla baja la hoja en blanco, y con nombres dice cuántos papelitos son", () => {
    document.body.innerHTML = `<main><textarea></textarea><canvas></canvas><a data-bajar href="/descargas/en-blanco.pdf"></a><p data-estado></p></main>`;
    const raiz = document.querySelector("main") as HTMLElement;
    const lienzo = raiz.querySelector("canvas") as HTMLCanvasElement;
    lienzo.getContext = (() => lienzoDeMentira().lienzo.getContext("2d")) as typeof lienzo.getContext;
    montar(raiz, "es");
    const tecla = raiz.querySelector("a");
    expect(tecla?.textContent).toBe("Bajar papelitos en blanco");
    const cuadro = raiz.querySelector("textarea") as HTMLTextAreaElement;
    cuadro.value = "Ana\nLuis\nana";
    cuadro.dispatchEvent(new Event("input"));
    expect(tecla?.textContent).toBe("Bajar mis 3 papelitos");
    expect(raiz.querySelector("[data-estado]")?.textContent).toBe("3 papelitos en una hoja. Ana está 2 veces. Si son personas distintas, sumá el apellido.");
  });
});

describe("al bajar los papelitos con nombres", () => {
  afterEach(() => vi.restoreAllMocks());

  function preparar(idioma: "es" | "en") {
    document.body.innerHTML = '<textarea>Ana, Sol</textarea><canvas></canvas><a data-bajar href="/blanco.pdf"></a><p data-estado></p>';
    const { lienzo } = lienzoDeMentira();
    vi.stubGlobal("Blob", BlobDeNode);
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
    const bajar = vi.fn();
    vi.stubGlobal("URL", { createObjectURL: bajar.mockReturnValue("blob:pdf"), revokeObjectURL: vi.fn() });
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(lienzo.getContext);
    const foto = vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation(lienzo.toBlob);
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
    montar(document.body, idioma);
    const tecla = document.querySelector("a")!;
    const estado = document.querySelector("p")!;
    const tocar = () => tecla.dispatchEvent(new MouseEvent("click", { cancelable: true }));
    return { tecla, estado, foto, tocar, bajar };
  }

  it("sin contexto de dibujo no baja una hoja vacía", async () => {
    const { tocar, estado, bajar } = preparar("es");
    vi.mocked(HTMLCanvasElement.prototype.getContext).mockReturnValue(null);
    tocar();
    await vi.waitFor(() => expect(estado.textContent).toBe("No se pudo armar el PDF. Probá de nuevo."));
    expect(bajar).not.toHaveBeenCalled();
  });

  for (const idioma of ["es", "en"] as const) {
    it(idioma + ": dos toques arman un solo archivo", async () => {
      const { tecla, estado, foto, tocar, bajar } = preparar(idioma);
      expect(tocar()).toBe(false);
      expect(tocar()).toBe(false);
      expect(foto).toHaveBeenCalledTimes(1);
      expect(tecla.textContent).toBe(idioma === "es" ? "Armando el PDF…" : "Preparing the PDF…");
      expect(tecla.getAttribute("aria-disabled")).toBe("true");
      await vi.waitFor(() => expect(estado.textContent).toBe(DICHOS[idioma].listo));
      expect(bajar).toHaveBeenCalledTimes(1);
      expect(tecla.textContent).toBe(DICHOS[idioma].tecla(2));
      expect(tecla.hasAttribute("aria-disabled")).toBe(false);
    });

    it(idioma + ": después de un fallo, compartir bien el PDF no deja escrito el error", async () => {
      const { tecla, estado, foto, tocar } = preparar(idioma);
      const cuenta = estado.textContent;
      foto.mockImplementationOnce((listo) => listo(null));
      tocar();
      await vi.waitFor(() => expect(estado.textContent).toBe(DICHOS[idioma].fallo));
      vi.stubGlobal("matchMedia", () => ({ matches: true }));
      const compartir = vi.fn(async () => undefined);
      vi.stubGlobal("navigator", { canShare: () => true, share: compartir });
      tocar();
      await vi.waitFor(() => expect(compartir).toHaveBeenCalledTimes(1));
      await vi.waitFor(() => expect(tecla.hasAttribute("aria-disabled")).toBe(false));
      expect(estado.textContent).toBe(cuenta);
    });

    it(idioma + ": si el lienzo falla avisa y se puede volver a probar", async () => {
      const { tecla, estado, foto, tocar, bajar } = preparar(idioma);
      foto.mockImplementationOnce((listo) => listo(null));
      tocar();
      await vi.waitFor(() => expect(estado.textContent).toBe(idioma === "es" ? "No se pudo armar el PDF. Probá de nuevo." : "Could not prepare the PDF. Try again."));
      expect(bajar).not.toHaveBeenCalled();
      expect(tecla.textContent).toBe(DICHOS[idioma].tecla(2));
      expect(tecla.hasAttribute("aria-disabled")).toBe(false);
      tocar();
      await vi.waitFor(() => expect(estado.textContent).toBe(DICHOS[idioma].listo));
      expect(bajar).toHaveBeenCalledTimes(1);
    });
  }
});
