// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * El logo del show vuelve a la llama si no entra en la banda de arriba o si este navegador no lo puede abrir. Durante el
 * sorteo eso no se avisa (el momento del sorteo no se interrumpe): queda anotado en este aparato, y la ventana Tu logo lo
 * muestra en la pestaña de la pantalla grande con un ojo tachado, sin texto a la vista.
 */

const h = vi.hoisted(() => ({ alFallar: null as null | (() => void), alAbrir: null as null | (() => void), ancho: 0 }));
vi.mock("./logo-pieza", () => ({
  crearPieza: (_l: unknown, op: { alFallar?: () => void }, alAbrir?: () => void) => {
    const p = document.createElement("span") as HTMLElement & { medir?: () => void };
    p.className = "logo-pieza";
    const placa = document.createElement("span");
    placa.className = "logo-placa";
    p.append(placa);
    p.medir = () => undefined;
    p.getBoundingClientRect = () => ({ width: h.ancho }) as DOMRect;
    h.alFallar = op.alFallar ?? null;
    h.alAbrir = alAbrir ?? null;
    return p;
  },
  fondoDe: () => "#fff",
}));

const u32 = (n: number): number[] => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
/** Un PNG chico que pasa la validación del logo. */
async function logoGuardado(): Promise<string> {
  const { aBase64, validarLogo } = await import("../logo");
  const b = aBase64(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...u32(13), 0x49, 0x48, 0x44, 0x52, ...u32(30), ...u32(20), 8, 2, 0, 0, 0, 0, 0, 0, 0, ...new Array(60).fill(7)]));
  const G = await import("../logo-guardado");
  return G.guardarLogo(validarLogo({ t: "image/png", b })!).huella;
}
let HUELLA = "";
const tic = async (): Promise<void> => {
  for (let i = 0; i < 3; i++) await new Promise((r) => setTimeout(r, 0));
};

async function abrirElShow(): Promise<void> {
  const { app } = await import("../state");
  HUELLA = await logoGuardado();
  app.frozen = { logo: HUELLA } as never;
  document.body.innerHTML = '<div id="stadium" style="display:none"><div class="st-top"><span class="st-brand"></span><div class="st-actions"></div></div></div>';
  const { iniciarLogoEnElEstadio } = await import("./logo-sorteo");
  iniciarLogoEnElEstadio();
  document.getElementById("stadium")!.style.display = "block";
  await tic();
}

beforeEach(() => {
  vi.resetModules();
  localStorage.clear();
  h.ancho = 0;
});
afterEach(() => vi.restoreAllMocks());

describe("el show anota cuando el logo no salió", () => {
  it("si no se puede abrir, queda anotado", async () => {
    await abrirElShow();
    h.alFallar?.();
    const G = await import("../logo-guardado");
    expect(G.noSalioEnElShow()).toBe(HUELLA);
  });

  it("si ni en su piso entra en la banda, queda anotado. Si después entra, se borra", async () => {
    await abrirElShow();
    h.ancho = 500;
    h.alAbrir?.();
    const G = await import("../logo-guardado");
    expect(document.querySelector(".st-top")!.classList.contains("sin-lugar")).toBe(true);
    expect(G.noSalioEnElShow()).toBe(HUELLA);
    h.ancho = 0;
    h.alAbrir?.();
    expect(G.noSalioEnElShow()).toBeNull();
  });

  it("lo anotado de otro logo no se borra cuando este sí sale", async () => {
    const G = await import("../logo-guardado");
    G.anotarShow("R".repeat(22), false);
    G.anotarShow("S".repeat(22), true);
    expect(G.noSalioEnElShow()).toBe("R".repeat(22));
  });
});

describe("en el stand angosto el logo no va en la banda", () => {
  const esconder = (): void => {
    const st = document.createElement("style");
    st.textContent = 'body[data-ensayo="1"] .st-logo, body[data-stand="1"] .st-logo { display: none; }';
    document.head.append(st);
  };
  afterEach(() => {
    delete document.body.dataset.stand;
    delete document.body.dataset.ensayo;
    document.head.querySelectorAll("style").forEach((e) => e.remove());
  });

  it("en el stand queda anotado que no salió: la ventana Tu logo lo muestra", async () => {
    await abrirElShow();
    esconder();
    document.body.dataset.stand = "1";
    h.alAbrir?.();
    const G = await import("../logo-guardado");
    expect(G.noSalioEnElShow()).toBe(HUELLA);
    // Fuera del stand, con lugar, sale y se borra.
    delete document.body.dataset.stand;
    h.alAbrir?.();
    expect(G.noSalioEnElShow()).toBeNull();
  });

  it("el ensayo en un celular también lo anota: quien ensaya ve en Tu logo que ahí no salió", async () => {
    await abrirElShow();
    esconder();
    document.body.dataset.ensayo = "1";
    h.alAbrir?.();
    const G = await import("../logo-guardado");
    expect(G.noSalioEnElShow()).toBe(HUELLA);
  });

  it("y el sorteo de verdad no lo hereda: su show mide otra vez y, si el logo sale, lo borra", async () => {
    await abrirElShow();
    esconder();
    document.body.dataset.ensayo = "1";
    h.alAbrir?.();
    const G = await import("../logo-guardado");
    expect(G.noSalioEnElShow()).toBe(HUELLA);
    // El sorteo de verdad, en una pantalla donde el logo entra: es otro show, que mide desde cero.
    delete document.body.dataset.ensayo;
    const { app } = await import("../state");
    document.getElementById("stadium")!.style.display = "none";
    await tic();
    app.frozen = { logo: HUELLA } as never;
    document.getElementById("stadium")!.style.display = "block";
    await tic();
    h.alAbrir?.();
    expect(G.noSalioEnElShow()).toBeNull();
  });
});

describe("la ventana Tu logo lo muestra", () => {
  it("la pestaña de la pantalla grande lleva el ojo tachado, sin texto, y su nombre para el lector lo dice", async () => {
    const T = await import("./logo-ventana-textos");
    expect(T.ES.noSale).toBe("no salió en el último show de este aparato");
    expect(T.EN.noSale).toMatch(/^[\x20-\x7e]+$/);
    expect(T.ICO.noSale).toContain("<svg");
    const v = readFileSync("src/ui/logo-editor.ts", "utf8");
    expect(v).toContain('${v === "pantalla" ? `<i class="lv-no" aria-hidden="true">${ICO.noSale}</i>` : ""}');
    expect(v).toMatch(/b\.classList\.toggle\("no-sale", no\);/);
    expect(v).toMatch(/\(no \? ", " \+ tx\("noSale"\) : ""\)/);
    const css = readFileSync("src/ui/logo-ventana.css", "utf8");
    expect(css).toContain(".no-sale .lv-no { display: grid; }");
  });
});

describe("la marca en grande, atrás de quienes ganan", () => {
  it("al abrirse el juego se le pide a la pantalla del show con el logo del sorteo, y al cerrarse se saca", async () => {
    const { ponerPantallaDelShow } = await import("./show/enganche"), marca = vi.fn();
    document.body.dataset.mundo = "1";
    try {
      ponerPantallaDelShow({ marca, gente: () => () => true } as never);
      await abrirElShow();
      const { logoPorHuella } = await import("../logo-guardado"), logo = logoPorHuella(HUELLA);
      expect(logo).not.toBeNull();
      expect(marca.mock.calls).toEqual([[logo, logo]]);
      document.getElementById("stadium")!.style.display = "none";
      await tic();
      expect(marca.mock.lastCall).toEqual([null, null]);
    } finally {
      delete document.body.dataset.mundo;
    }
  });
});
