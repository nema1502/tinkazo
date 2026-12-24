// @vitest-environment jsdom
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setLang } from "../i18n";
import { avisarMomento } from "./show/momentos";
import { marcarEnMarcha, soltarLaMarcha } from "./sorteo-en-marcha";

/**
 * Tocar un código lo abre a pantalla completa, desde cualquier lugar del sitio y con el mismo componente. Es lo que la persona pidió con
 * su toque: solo no se abre nunca, y si el sorteo arranca se va.
 */

const pintado = vi.hoisted(() => ({ textos: [] as string[], anchos: [] as number[], sale: true }));
vi.mock("./qr", () => {
  const pintar = async (img: HTMLImageElement, texto: string, ancho: number): Promise<boolean> => {
    pintado.textos.push(texto);
    pintado.anchos.push(ancho);
    if (pintado.sale) img.src = `data:image/png;base64,${btoa(texto)}`;
    return pintado.sale;
  };
  return { pintarQr: pintar, pintarQrDelComprobante: async (img: HTMLImageElement, texto: string, ancho: number) => pintar(img, `${texto}?o=qr`, ancho), precargarQr: async () => undefined };
});
const mandado = vi.hoisted(() => ({ textos: [] as string[], como: "whatsapp" as string | null }));
vi.mock("./mandar", () => ({ mandarTexto: async (texto: string) => (mandado.textos.push(texto), mandado.como) }));

import { loQueDice } from "./qr-dicho";
import { type ParaQueEs, seAgranda } from "./qr-tocar";

const ENLACE = "https://tinkazo.app/c/abc#clave";
const grande = (): HTMLDialogElement | null => document.querySelector<HTMLDialogElement>("dialog.qr-grande[open]");
const abierto = async (): Promise<HTMLDialogElement> => vi.waitFor(() => grande() ?? Promise.reject(new Error("cerrado")));
const tecla = (e: Element, key: string): boolean => e.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));

function codigo(para: ParaQueEs = "comprobar", enlace = ENLACE): HTMLImageElement {
  const img = document.createElement("img");
  img.alt = "Código QR";
  document.body.append(img);
  loQueDice.set(img, enlace);
  seAgranda(img, para);
  return img;
}

beforeEach(() => {
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
    this.open = true;
  };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
    if (!this.open) return;
    this.open = false;
    this.dispatchEvent(new Event("close"));
  };
  Object.assign(pintado, { textos: [], anchos: [], sale: true });
  Object.assign(mandado, { textos: [], como: "whatsapp" });
  setLang("es");
});
afterEach(() => {
  grande()?.close();
  document.body.replaceChildren();
});

describe("un código se toca y se agranda", () => {
  it("se anuncia como un botón que se puede tocar y enfocar, y dice qué hace en los dos idiomas", () => {
    const img = codigo();
    expect([img.getAttribute("role"), img.tabIndex]).toEqual(["button", 0]);
    expect(img.getAttribute("aria-label")).toBe("Código QR para comprobar el sorteo. Agrandar");
    setLang("en");
    expect(img.getAttribute("aria-label")).toBe("QR code to check the draw. Make it bigger");
  });

  it.each([
    ["con el dedo", (i: HTMLElement) => i.click()],
    ["con Enter", (i: HTMLElement) => tecla(i, "Enter")],
    ["con la barra", (i: HTMLElement) => tecla(i, " ")],
  ])("se abre %s, blanco y entero, con para qué es, Mandar y Cerrar", async (_, tocar) => {
    const img = codigo();
    tocar(img);
    const d = await abierto();
    expect(d.querySelector("h2")?.textContent).toBe("Escaneá y comprobá el sorteo");
    expect(d.getAttribute("aria-labelledby")).toBe(d.querySelector("h2")?.id);
    expect([...d.querySelectorAll("button")].map((b) => b.textContent)).toEqual(["Mandar", "Cerrar"]);
    expect(document.activeElement).toBe(d.querySelector("[data-cerrar]"));
    // El grande lleva la misma marca que el chico: así se sabe que se abrió desde un código.
    expect(pintado.textos).toEqual([`${ENLACE}?o=qr`]);
    d.querySelector<HTMLElement>("[data-cerrar]")?.click();
    expect(grande()).toBeNull();
    expect(document.querySelector("dialog.qr-grande")).toBeNull();
    expect(document.activeElement).toBe(img);
  });

  it("Mandar manda la frase con el enlace, sin la marca del código. Si solo se pudo copiar, lo dice", async () => {
    mandado.como = "copy";
    codigo("seguir").click();
    const d = await abierto();
    d.querySelector<HTMLElement>("[data-mandar]")?.click();
    expect(mandado.textos).toEqual([`Seguí el sorteo desde acá: ${ENLACE}`]);
    await vi.waitFor(() => expect(d.querySelector("[role=status]")?.textContent).toBe("Copiado. Pegalo donde quieras"));
  });

  it("uno para pagar no se manda: es para la cámara de quien paga", async () => {
    codigo("pagar", "web+stellar:pay?x=1").click();
    const d = await abierto();
    expect([...d.querySelectorAll("button")].map((b) => b.textContent)).toEqual(["Cerrar"]);
  });

  it("Escape cierra solo el grande: lo de abajo no se entera, ni de esa tecla ni de ninguna", async () => {
    const abajo = vi.fn();
    codigo().click();
    const d = await abierto();
    addEventListener("keydown", abajo, true);
    try {
      tecla(d, "ArrowRight");
      expect(grande()).not.toBeNull();
      tecla(d, "Escape");
      expect(grande()).toBeNull();
      expect(abajo).not.toHaveBeenCalled();
      tecla(document.body, "ArrowRight");
      expect(abajo).toHaveBeenCalledOnce();
    } finally {
      removeEventListener("keydown", abajo, true);
    }
  });

  it("dos toques seguidos abren uno solo, y uno que todavía no tiene dibujo no abre nada", async () => {
    const img = codigo();
    img.click();
    img.click();
    await abierto();
    expect(document.querySelectorAll("dialog.qr-grande")).toHaveLength(1);
    grande()?.close();
    loQueDice.delete(img);
    img.click();
    await new Promise((r) => setTimeout(r, 20));
    expect(grande()).toBeNull();
  });

  it("con el sorteo en marcha no se abre, y si arranca con uno abierto se va solo", async () => {
    const sello = {};
    const img = codigo();
    marcarEnMarcha(sello);
    img.click();
    await new Promise((r) => setTimeout(r, 20));
    expect(grande()).toBeNull();
    soltarLaMarcha(sello);
    img.click();
    await abierto();
    marcarEnMarcha(sello);
    expect(grande()).toBeNull();
    soltarLaMarcha(sello);
    img.click();
    await abierto();
    avisarMomento("entra");
    expect(grande()).toBeNull();
    avisarMomento("fuera");
  });

  it("si el chico cambia de enlace, el grande también: es el que se escanea", async () => {
    const img = codigo("seguir");
    img.click();
    await abierto();
    loQueDice.set(img, "https://tinkazo.app/c/otro#k");
    img.src = "data:image/png;base64,AAAA";
    await vi.waitFor(() => expect(pintado.textos.at(-1)).toBe("https://tinkazo.app/c/otro#k"));
  });

  it("marcarlo otra vez cambia para qué es y no lo hace abrir dos veces", async () => {
    const img = codigo("lista");
    seAgranda(img, "seguir");
    img.click();
    const d = await abierto();
    expect(d.querySelector("h2")?.textContent).toBe("Escaneá y seguí el sorteo");
    expect(pintado.textos).toHaveLength(1);
  });
});

/** Todos los códigos del sitio pasan por acá: uno nuevo sin su línea hace fallar esta prueba. */
describe("ningún código queda sin agrandarse", () => {
  const SRC = join(import.meta.dirname, "..");
  /** El dibujo mismo, y la muestra del viaje en micro, que es solo para desarrollo. */
  const NO_SE_TOCAN = new Set(["ui/qr.ts", "ui/qr-grande.ts", "ui/qr-tocar.ts", "muestra-micro.ts"]);
  /** Quien recibe el dibujo de otro archivo: ahí está la línea. */
  const LO_DIBUJA_OTRO: Record<string, string[]> = {
    "sala/organizador.ts": ["sala/organizador.ts"],
    "ui/campana-sala.ts": ["ui/campana-sala.ts", "ui/campana-grande.ts"],
    "ui/equipos-sala.ts": ["ui/equipos-sala.ts", "ui/pantalla-stand.ts"],
  };
  it("cada archivo que pinta uno lo marca", () => {
    const sin: string[] = [];
    for (const f of readdirSync(SRC, { recursive: true, encoding: "utf8" })) {
      const nombre = f.replaceAll("\\", "/");
      if (!nombre.endsWith(".ts") || nombre.endsWith(".test.ts") || NO_SE_TOCAN.has(nombre)) continue;
      if (!/\bimport\s[^;]*\bpintarQr\w*[^;]*\/qr"/.test(readFileSync(join(SRC, f), "utf8"))) continue;
      for (const donde of LO_DIBUJA_OTRO[nombre] ?? [nombre]) {
        if (!existsSync(join(SRC, donde)) || !/\bseAgranda\(/.test(readFileSync(join(SRC, donde), "utf8"))) sin.push(donde);
      }
    }
    expect(sin).toEqual([]);
  });
});
