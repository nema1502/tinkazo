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
import { POR_SI_VUELVE_MS } from "./qr-grande";
import { type ParaQueEs, hayUnCodigoEnGrande, seAgranda } from "./qr-tocar";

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

  it("el que cobra el banco llega hecho: el grande muestra esa misma imagen, sin volver a dibujarla ni ofrecer Mandar", async () => {
    const hecha = "data:image/png;base64,QkFOQ08=", img = document.createElement("img");
    img.src = hecha;
    document.body.append(img);
    seAgranda(img, "banco", hecha);
    expect(img.getAttribute("aria-label")).toBe("Código QR para pagar con tu banco. Agrandar");
    img.click();
    const d = await abierto(), grandota = d.querySelector("img") as HTMLImageElement;
    expect([grandota.getAttribute("src"), pintado.textos]).toEqual([hecha, []]);
    expect(Number.parseFloat(grandota.style.width)).toBeGreaterThanOrEqual(180);
    expect(d.querySelector("h2")?.textContent).toBe("Escaneá y pagá con tu banco");
    expect([...d.querySelectorAll("button")].map((b) => b.textContent)).toEqual(["Cerrar"]);
  });

  it("en la portada en portugués, el grande también está en portugués, y lo que manda", async () => {
    const antes = document.documentElement.lang;
    // Así lo deja `src/idiomas/pt.ts`, con el español debajo.
    document.documentElement.lang = "pt-BR";
    try {
      codigo("ejemplo").click();
      const d = await abierto();
      expect([d.lang, d.querySelector("h2")?.textContent, ...[...d.querySelectorAll("button")].map((b) => b.textContent)]).toEqual(["pt-BR", "Escaneie e veja um sorteio", "Enviar", "Fechar"]);
      d.querySelector<HTMLElement>("[data-mandar]")?.click();
      expect(mandado.textos).toEqual([`Veja como é um sorteio: ${ENLACE}`]);
      d.close();
      // La herramienta no está en portugués.
      codigo("seguir").click();
      const otro = await abierto();
      expect([otro.lang, otro.querySelector("h2")?.textContent]).toEqual(["", "Escaneá y seguí el sorteo"]);
    } finally {
      document.documentElement.lang = antes;
    }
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

  it("el puntero quieto se esconde, vuelve al moverlo, y al cerrar no queda ningún reloj", async () => {
    codigo().click();
    const d = await abierto();
    d.close();
    vi.useFakeTimers();
    try {
      const { abrirEnGrande } = await import("./qr-grande"), chico = codigo();
      abrirEnGrande({ desde: chico, para: "lista", dibujo: chico, enlace: ENLACE });
      const g = grande() as HTMLDialogElement, oculto = (): boolean => g.classList.contains("sin-puntero");
      expect(oculto()).toBe(false);
      vi.advanceTimersByTime(4_000);
      expect(oculto()).toBe(true);
      g.dispatchEvent(new MouseEvent("pointermove", { bubbles: true }));
      expect(oculto()).toBe(false);
      g.close();
      vi.advanceTimersByTime(4_000);
      expect(oculto()).toBe(false);
    } finally {
      vi.useRealTimers();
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

  it("si se toca Sellar mientras baja, no se abre encima, y uno ya abierto se cierra: también si el sello terminó antes de que llegue", async () => {
    await import("../juntos/a-tiempo");
    const { marcarTocoSellar } = await import("./logo-a-tiempo"), img = codigo();
    img.click();
    marcarTocoSellar(true);
    marcarTocoSellar(false);
    await new Promise((r) => setTimeout(r, 30));
    expect(grande()).toBeNull();
    // Con el toque en curso tampoco se abre.
    marcarTocoSellar(true);
    img.click();
    await new Promise((r) => setTimeout(r, 30));
    expect(grande()).toBeNull();
    marcarTocoSellar(false);
    img.click();
    await abierto();
    marcarTocoSellar(true);
    expect(grande()).toBeNull();
    marcarTocoSellar(false);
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

describe("el grande sigue al chico", () => {
  /** Lo que tarda en decidir que el chico se fue de verdad, y un poco más. */
  const yaDecidio = (): Promise<void> => new Promise((r) => setTimeout(r, POR_SI_VUELVE_MS + 80));

  it("el de una campaña vence: no se manda desde acá, y dice para qué es", async () => {
    const img = codigo("pase");
    expect(img.getAttribute("aria-label")).toBe("Código QR para anotarse. Agrandar");
    img.click();
    const d = await abierto();
    expect(d.querySelector("h2")?.textContent).toBe("Escaneá y anotate");
    expect([...d.querySelectorAll("button")].map((b) => b.textContent)).toEqual(["Cerrar"]);
  });

  it("los dos lugares de una campaña lo abren así", () => {
    for (const f of ["campana-sala.ts", "campana-grande.ts"]) expect(readFileSync(join(import.meta.dirname, f), "utf8"), f).toMatch(/seAgranda\(\w+, "pase"\)/);
  });

  it.each([
    ["se esconde, porque venció", (i: HTMLElement) => { i.hidden = true; }],
    ["queda adentro de algo escondido", (i: HTMLElement) => { (i.parentElement as HTMLElement).style.display = "none"; }],
    ["sale de la página, porque el pago llegó", (i: HTMLElement) => i.remove()],
  ])("si el chico %s, el grande se cierra y el teclado queda en lo más cercano", async (_, irse) => {
    const panel = document.createElement("div"), seguir = document.createElement("button");
    const otro = document.createElement("div");
    document.body.append(otro, seguir);
    const img = codigo("pagar", "web+stellar:pay?x=1");
    panel.append(img);
    otro.append(panel);
    img.click();
    await abierto();
    irse(img);
    await vi.waitFor(() => expect(grande()).toBeNull());
    expect(document.activeElement).toBe(seguir);
  });

  it("si la página lo vuelve a armar igual, el grande sigue, y al cerrarlo el teclado vuelve al nuevo", async () => {
    const primero = codigo("cuenta");
    primero.click();
    const d = await abierto();
    primero.remove();
    const segundo = codigo("cuenta");
    await yaDecidio();
    expect(grande()).toBe(d);
    d.querySelector<HTMLElement>("[data-cerrar]")?.click();
    expect(document.activeElement).toBe(segundo);
  });

  it("salir de la pantalla completa, que es lo que hace Escape ahí, lo cierra a él", async () => {
    codigo().click();
    await abierto();
    expect(hayUnCodigoEnGrande()).toBe(true);
    document.dispatchEvent(new Event("fullscreenchange"));
    expect(hayUnCodigoEnGrande()).toBe(false);
  });

  it("en un celular viejo, que no sabe de diálogos, se abre encima de todo y Cerrar lo saca", async () => {
    const { showModal, close } = HTMLDialogElement.prototype;
    Object.assign(HTMLDialogElement.prototype, { showModal: undefined, close: undefined });
    try {
      const img = codigo();
      img.click();
      const d = await abierto();
      d.querySelector<HTMLElement>("[data-cerrar]")?.click();
      expect(document.querySelector(".qr-grande")).toBeNull();
      expect(document.activeElement).toBe(img);
      // Escape también, y el teclado queda suelto.
      tecla(img, "Enter");
      await abierto();
      tecla(document.body, "Escape");
      expect(document.querySelector(".qr-grande")).toBeNull();
      const oyo = vi.fn();
      document.body.addEventListener("keydown", oyo, { once: true });
      tecla(document.body, "a");
      expect(oyo).toHaveBeenCalledOnce();
    } finally {
      Object.assign(HTMLDialogElement.prototype, { showModal, close });
    }
    expect(readFileSync(join(import.meta.dirname, "qr-grande.css"), "utf8")).toMatch(/\.qr-grande \{[^}]*z-index: 2147483647/);
  });

  it("el aro del teclado del de Equipos se ve también de noche: cae sobre su margen, que es blanco siempre", () => {
    const css = readFileSync(join(import.meta.dirname, "../equipos/equipos-vestida.css"), "utf8");
    expect(css).toMatch(/\.ss-qr img \{[^}]*box-shadow: 0 0 0 10px #fff/);
    expect(css).toMatch(/\.ss-qr img:focus-visible \{ outline-color: #191919; \}/);
  });

  it("el dibujo queda cuadrado aunque no entre, y el lugar del aviso está siempre para el lector", () => {
    const css = readFileSync(join(import.meta.dirname, "qr-grande.css"), "utf8");
    expect(css).toMatch(/\.qr-grande-cuadro img \{[^}]*height: auto !important;[^}]*aspect-ratio: 1/);
    expect(css).not.toMatch(/status[^{]*:empty[^{]*\{[^}]*display: none/);
  });

  it("el del registro de equipos dice que se agranda", async () => {
    const { T } = await import("../i18n");
    expect(readFileSync(join(import.meta.dirname, "../../index.html"), "utf8")).toMatch(/id="sala-qr-img"[^>]*data-i-aria="standSalaQrTocar"/);
    expect([T.es.standSalaQrTocar, T.en.standSalaQrTocar]).toEqual([expect.stringContaining("Agrandar"), expect.stringContaining("bigger")]);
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
    // El cartel del stand abre la sala en grande, y se toca el de ahí.
    "ui/mundo/stand.ts": ["ui/stand-sala.ts"],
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
