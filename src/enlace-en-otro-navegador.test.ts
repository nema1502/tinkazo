// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { deflateRawSync } from "node:zlib";
import { afterEach, expect, it, vi } from "vitest";
import { T } from "./i18n";

vi.mock("./pagina", () => ({}));
vi.mock("./version-nueva", () => ({}));
afterEach(() => { vi.unstubAllGlobals(); });

for (const pagina of ["lista", "confirmar"] as const) {
  async function abrir(hash: string) {
    vi.resetModules();
    history.replaceState(null, "", "/" + pagina + ".html" + hash);
    const html = readFileSync(pagina + ".html", "utf8");
    document.body.innerHTML = new DOMParser().parseFromString(html, "text/html").body.innerHTML;
    const idioma = await import("./idioma");
    idioma.usarTextos(T);
    idioma.setLang("es");
    if (pagina === "lista") await import("./lista");
    else await import("./confirmar");
    const error = document.querySelector<HTMLElement>("main [id$='-error']")!;
    await vi.waitFor(() => expect(error.hidden || error.style.display === "none").toBe(false));
    const ok = document.querySelector<HTMLElement>("main [id$='-ok']")!;
    expect(ok.hidden || ok.style.display === "none").toBe(true);
    return { error, idioma };
  }

  it(pagina + ": con compresión no disponible solo ofrece copiar el enlace completo", async () => {
    vi.stubGlobal("DecompressionStream", undefined);
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    const datos = pagina === "lista" ? { v: 1, kind: "lista", at: 1700000000, names: ["Ana", "Sol"] } : { v: 1, kind: "amigo", round: 1, from: "Ana", to: "Sol" };
    const { error, idioma } = await abrir("#z" + deflateRawSync(JSON.stringify(datos)).toString("base64url"));
    const boton = error.querySelector("button");
    expect(error.querySelectorAll("a,button")).toHaveLength(1);
    for (const l of ["es", "en"] as const) {
      idioma.setLang(l);
      expect(error.querySelector("h1")?.textContent).toBe(T[l].vNavegadorViejo);
      expect(error.textContent).toContain(T[l].vNavegadorViejoDetail);
      expect(boton?.textContent).toBe(T[l].evCopiar);
    }
    boton!.click();
    expect(writeText).toHaveBeenCalledWith(location.href);
  });

  it(pagina + ": si el navegador rechaza la copia deja el enlace seleccionado", async () => {
    vi.stubGlobal("DecompressionStream", undefined);
    vi.stubGlobal("navigator", {});
    const { error } = await abrir("#zAA"), boton = error.querySelector("button")!;
    for (let vez = 0; vez < 2; vez++) {
      boton.click();
      await vi.waitFor(() => expect(document.activeElement).toBe(error.querySelector("input")));
      const campo = error.querySelector("input")!;
      expect(campo.value).toBe(location.href);
      expect([campo.selectionStart, campo.selectionEnd]).toEqual([0, location.href.length]);
      boton.focus();
    }
    // Uno solo, y el botón sigue para probar otra vez.
    expect(error.querySelectorAll("input")).toHaveLength(1);
    expect(boton.isConnected).toBe(true);
    expect(boton.textContent).toBe(T.es.evCopiar);
  });

  it(pagina + ": adentro de otra app, sin portapapeles, se copia igual", async () => {
    vi.stubGlobal("DecompressionStream", undefined);
    vi.stubGlobal("navigator", {});
    let copiado = "";
    document.execCommand = () => ((copiado = (document.activeElement as HTMLTextAreaElement).value), true);
    try {
      const { error } = await abrir("#zAA");
      error.querySelector("button")!.click();
      await vi.waitFor(() => expect(error.querySelector("button")?.textContent).toBe(T.es.salaCopiado));
      expect(copiado).toBe(location.href);
      expect(error.querySelector("input")).toBeNull();
    } finally {
      Reflect.deleteProperty(document, "execCommand");
    }
  });

  it(pagina + ": un enlace cortado conserva el aviso propio y no invita a buscarse", async () => {
    const { error } = await abrir("#rAA");
    expect(error.textContent).toContain(pagina === "lista" ? T.es.listaError : T.es.confirmarError);
    expect(error.querySelector("a")).not.toBeNull();
    expect(error.querySelector("button")).toBeNull();
    if (pagina === "lista") expect(document.querySelector("main .hero")).toBeNull();
  });
}
