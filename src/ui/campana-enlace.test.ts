// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Los botones del enlace de la inscripción: debajo del QR del panel y junto a Volver en Mostrar en grande. Lo que se copia
 * o se comparte es el mismo enlace que lleva el QR de ese momento, y el enlace nunca se ve escrito. Sin un pase que sirva,
 * o con la lista cerrada, no hay botones.
 */

vi.mock("./qr", () => ({ pintarQr: async () => true, precargarQr: async () => undefined }));

import { reiniciarElPuente } from "../campana/puente";
import { type Mundo, type Panel, $, abrirInscripcion, alta, archivoDe, boton, cerrarTodos, confirmarCierre, elegirArchivo, mundo, nuevoPanel, suelta, vistaDe } from "./campana-sala-mundo";

let copiado: string[] = [];
let compartido: ShareData[] = [];
let alCopiar: (x: string) => Promise<void>;
let alCompartir: (x: ShareData) => Promise<void>;

const bloque = (p: Panel): HTMLElement => $(p, "#cpo-enlace");
const visibles = (de: ParentNode | null): HTMLButtonElement[] =>
  [...(de?.querySelectorAll<HTMLButtonElement>("button") ?? [])].filter((b) => !b.hidden && b.closest("[hidden]") === null);
const rotulos = (de: ParentNode | null): string[] => visibles(de).map((b) => (b.textContent ?? "").trim());
const capa = (): HTMLElement | null => document.querySelector<HTMLElement>(".campana-grande");
const copiarEnGrande = (): HTMLButtonElement => capa()?.querySelector<HTMLButtonElement>(".cen-copiar") as HTMLButtonElement;
const ultimoQr = (m: Mundo): string => m.qrs.at(-1)?.texto ?? "sin QR";

/** Un celular (el puntero es el dedo) con menú de compartir, una computadora con ese menú o un celular sin él. */
function aparato(dedo: boolean, comparte: boolean): void {
  vi.stubGlobal("matchMedia", (q: string) => ({
    matches: q === "(pointer: coarse)" && dedo,
    media: q,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
  Object.defineProperty(navigator, "share", {
    configurable: true,
    value: comparte ? (x: ShareData) => { compartido.push(x); return alCompartir(x); } : undefined,
  });
}

/** Una campaña de personas con la inscripción abierta y dos personas anotadas. */
async function abierta(m: Mundo, p = nuevoPanel(m)): Promise<Panel> {
  await elegirArchivo(m, p, archivoDe({ identidad: "persona", premios: ["0"], premio_en_mano: { es: "Auriculares", en: "Headphones" } }));
  boton(p, "Abrir la inscripción").click();
  await vi.waitFor(() => expect(vistaDe(p)).toBe("abierta"));
  await suelta(3);
  await alta(m, 1, "Ana");
  await alta(m, 2, "Beto");
  await suelta(3);
  return p;
}

beforeEach(() => {
  document.body.innerHTML = "";
  copiado = [];
  compartido = [];
  alCopiar = async (x) => void copiado.push(x);
  alCompartir = async () => undefined;
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: (x: string) => alCopiar(x) } });
  reiniciarElPuente();
});
afterEach(() => {
  cerrarTodos();
  capa()?.remove();
  reiniciarElPuente();
  Reflect.deleteProperty(navigator, "clipboard");
  Reflect.deleteProperty(navigator, "share");
  vi.unstubAllGlobals();
});

describe("el enlace debajo del QR del panel", () => {
  it("antes de abrir la inscripción no hay botón y con el QR a la vista dice Copiar enlace, con su ícono", async () => {
    const m = mundo();
    const p = nuevoPanel(m);
    expect(rotulos(bloque(p))).toEqual([]);
    await abierta(m, p);
    expect(rotulos(bloque(p))).toEqual(["Copiar enlace"]);
    expect(visibles(bloque(p))[0]?.querySelector("svg[aria-hidden='true']")).not.toBeNull();
    // Debajo del QR y antes de la lista, también para quien lo oye.
    expect($(p, "#cpo-qr").nextElementSibling).toBe(bloque(p));
  });

  it("copia el mismo enlace que lleva el QR, dice Copiado un momento y vuelve", async () => {
    const m = mundo();
    const p = await abierta(m);
    boton(p, "Copiar enlace").click();
    await suelta(2);
    expect(copiado).toEqual([ultimoQr(m)]);
    expect(copiado[0]).toMatch(/^https:\/\/tinkazo\.app\/participar\.html\?c=evento-uno&s=AbCd1234&p=PASE\d{8}&red=prueba#.+/u);
    expect(rotulos(bloque(p))).toEqual(["Copiado"]);
    await m.correr(1_000);
    expect(rotulos(bloque(p))).toEqual(["Copiado"]);
    await m.correr(1_500);
    expect(rotulos(bloque(p))).toEqual(["Copiar enlace"]);
  });

  it("con el pase renovado copia el enlace nuevo, el del QR de ahora", async () => {
    const m = mundo();
    const p = await abierta(m);
    const primero = ultimoQr(m);
    await m.correr(121_000);
    expect(ultimoQr(m)).not.toBe(primero);
    boton(p, "Copiar enlace").click();
    await suelta(2);
    expect(copiado).toEqual([ultimoQr(m)]);
  });

  it("el enlace no se ve escrito ni como enlace, y el token de la sala no está en lo que se copia", async () => {
    const m = mundo();
    const p = await abierta(m);
    boton(p, "Copiar enlace").click();
    await suelta(2);
    expect(p.raiz.textContent).not.toContain("participar.html");
    expect(bloque(p).querySelector("a")).toBeNull();
    expect(copiado[0]).not.toContain("T".repeat(22));
  });

  it("si el pase venció se van el QR y el botón, y al volver el pase vuelven", async () => {
    const m = mundo();
    const p = await abierta(m);
    m.respuestasAlPase.push(...Array.from({ length: 80 }, () => "red" as const));
    await m.correr(15 * 60_000);
    expect($(p, "#cpo-qr-img").hidden).toBe(true);
    expect(rotulos(bloque(p))).toEqual([]);
    m.respuestasAlPase.length = 0;
    await m.correr(20_000);
    expect($(p, "#cpo-qr-img").hidden).toBe(false);
    expect(rotulos(bloque(p))).toEqual(["Copiar enlace"]);
  });

  it("al cerrar la lista el botón se va con el QR", async () => {
    const m = mundo();
    const p = await abierta(m);
    boton(p, "Cerrar la lista").click();
    expect(rotulos(bloque(p))).toEqual([]);
    await confirmarCierre(m, p, "Cerrar con 2 personas");
    await vi.waitFor(() => expect(vistaDe(p)).toBe("cerrada"));
    expect(rotulos(bloque(p))).toEqual([]);
  });

  it("si no se pudo copiar lo dice en el mismo botón y deja probar de nuevo", async () => {
    const m = mundo();
    const p = await abierta(m);
    alCopiar = async () => Promise.reject(new Error("sin permiso"));
    boton(p, "Copiar enlace").click();
    await suelta(2);
    expect(rotulos(bloque(p))).toEqual(["No se pudo copiar"]);
    await m.correr(2_500);
    expect(rotulos(bloque(p))).toEqual(["Copiar enlace"]);
  });

  it("en inglés dice Copy link, Copied y Share", async () => {
    aparato(true, true);
    const m = mundo();
    const p = await abierta(m);
    m.idioma = "en";
    p.pintar();
    expect(rotulos(bloque(p))).toEqual(["Copy link", "Share"]);
    visibles(bloque(p))[0]?.click();
    await suelta(2);
    expect(rotulos(bloque(p))).toEqual(["Copied", "Share"]);
  });

  it("una campaña de cuentas se ve como siempre, sin los botones", async () => {
    aparato(true, true);
    const m = mundo();
    const p = nuevoPanel(m);
    await abrirInscripcion(m, p);
    expect(rotulos(bloque(p))).toEqual([]);
    boton(p, "Mostrar en grande").click();
    expect(rotulos(capa())).toEqual(["Volver"]);
  });

  it("los botones no son la acción principal: la pantalla sigue con una sola", async () => {
    aparato(true, true);
    const p = await abierta(mundo());
    expect(p.raiz.querySelectorAll("button.primary")).toHaveLength(1);
    for (const b of visibles(bloque(p))) expect(b.classList.contains("ghost")).toBe(true);
  });
});

describe("compartir desde el celular", () => {
  it("en el celular abre el menú de compartir con el mismo enlace del QR y nada más", async () => {
    aparato(true, true);
    const m = mundo();
    const p = await abierta(m);
    expect(rotulos(bloque(p))).toEqual(["Copiar enlace", "Compartir"]);
    boton(p, "Compartir").click();
    await suelta(2);
    expect(compartido).toEqual([{ url: ultimoQr(m) }]);
    expect(copiado).toEqual([]);
  });

  it("en la computadora, o en un celular sin ese menú, queda solo Copiar enlace", async () => {
    aparato(false, true);
    expect(rotulos(bloque(await abierta(mundo())))).toEqual(["Copiar enlace"]);
    cerrarTodos();
    document.body.innerHTML = "";
    aparato(true, false);
    expect(rotulos(bloque(await abierta(mundo())))).toEqual(["Copiar enlace"]);
  });

  it("si la persona cierra el menú no pasa nada, y si el navegador no deja, el enlace queda copiado", async () => {
    aparato(true, true);
    const m = mundo();
    const p = await abierta(m);
    alCompartir = async () => Promise.reject(new DOMException("cerrado", "AbortError"));
    boton(p, "Compartir").click();
    await suelta(2);
    expect(copiado).toEqual([]);
    expect(rotulos(bloque(p))).toEqual(["Copiar enlace", "Compartir"]);
    alCompartir = async () => Promise.reject(new DOMException("no", "NotAllowedError"));
    boton(p, "Compartir").click();
    await suelta(2);
    expect(copiado).toEqual([ultimoQr(m)]);
    expect(rotulos(bloque(p))).toEqual(["Copiado", "Compartir"]);
  });
});

describe("el enlace en Mostrar en grande", () => {
  async function grande(m: Mundo): Promise<Panel> {
    const p = await abierta(m);
    boton(p, "Mostrar en grande").click();
    return p;
  }

  it("el botón está junto a Volver y no en la columna del QR, también en el celular", async () => {
    aparato(true, true);
    await grande(mundo());
    expect(rotulos(capa())).toEqual(["Copiar enlace", "Volver"]);
    expect(copiarEnGrande().closest(".cg-qr")).toBeNull();
    expect(copiarEnGrande().closest(".cg-controles")?.querySelector(".cg-volver")).not.toBeNull();
    // Volver sigue siendo la única acción principal y la que tiene el foco al abrir.
    expect(capa()?.querySelectorAll("button.primary")).toHaveLength(1);
    expect(document.activeElement?.classList.contains("cg-volver")).toBe(true);
  });

  it("copia el mismo enlace que lleva el QR grande y dice Copiado un momento", async () => {
    const m = mundo();
    await grande(m);
    copiarEnGrande().click();
    await suelta(2);
    expect(copiado).toEqual([ultimoQr(m)]);
    expect(rotulos(capa())).toEqual(["Copiado", "Volver"]);
    expect(capa()?.textContent).not.toContain("participar.html");
    await m.correr(2_500);
    expect(rotulos(capa())).toEqual(["Copiar enlace", "Volver"]);
  });

  it("con el pase vencido y con la lista cerrada el botón no está", async () => {
    const m = mundo();
    await grande(m);
    m.respuestasAlPase.push(...Array.from({ length: 80 }, () => "red" as const));
    await m.correr(15 * 60_000);
    expect(rotulos(capa())).toEqual(["Volver"]);

    cerrarTodos();
    document.body.innerHTML = "";
    const otro = mundo();
    const p = await abierta(otro);
    boton(p, "Cerrar la lista").click();
    await confirmarCierre(otro, p, "Cerrar con 2 personas");
    await vi.waitFor(() => expect(vistaDe(p)).toBe("cerrada"));
    boton(p, "Mostrar en grande").click();
    expect(rotulos(capa())).toEqual(["Volver"]);
  });

  it("con el teclado el foco va de un botón al otro y no sale de la capa", async () => {
    const m = mundo();
    await grande(m);
    const tab = (atras = false): void => void window.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", shiftKey: atras, cancelable: true }));
    const volver = capa()?.querySelector(".cg-volver");
    tab();
    expect(document.activeElement).toBe(copiarEnGrande());
    tab();
    expect(document.activeElement).toBe(volver);
    tab(true);
    expect(document.activeElement).toBe(copiarEnGrande());
    // Si el botón se va con el foco puesto, el siguiente Tab vuelve a la capa.
    m.respuestasAlPase.push(...Array.from({ length: 80 }, () => "red" as const));
    await m.correr(15 * 60_000);
    tab();
    expect(document.activeElement).toBe(volver);
    tab();
    expect(document.activeElement).toBe(volver);
  });
});

describe("el estilo de los botones del enlace", () => {
  const css = readFileSync("src/campana/campana-sala.css", "utf8");

  it("en el panel van en el lugar del QR, justo debajo, y bajan de renglón si no entran", () => {
    const regla = css.slice(css.indexOf(".cpo-panel > .cpo-enlace {"), css.indexOf("}", css.indexOf(".cpo-panel > .cpo-enlace {")));
    expect(regla).toContain("grid-area: qr");
    expect(regla).toContain("margin-top: calc(min(300px, 100%) + 12px)");
    expect(regla).toContain("flex-wrap: wrap");
  });

  it("en la pantalla grande Copiar enlace no crece: el ancho es para Volver", () => {
    expect(css).toMatch(/\.campana-grande \.cen-copiar \{[^}]*flex: 0 0 auto/u);
  });
});
