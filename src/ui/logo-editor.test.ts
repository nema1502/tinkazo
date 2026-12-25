// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Preparado, Receta, Lienzo } from "../logo-motor";
import type { Arreglos } from "../logo-arreglos";
import type { Logo } from "../logo";
import { llevar } from "./logo-recorte";

/**
 * El editor del logo (docs/ux.md, "El editor del logo"): las pestañas, deshacer y rehacer, empezar de nuevo, dejarlo perfecto, el color
 * sobre lo oscuro y abrirlo para una marca o una campaña. La imagen acomodada es de mentira: lo que se mira es lo que pasa al tocar.
 */

const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
const h = vi.hoisted(() => ({ hechos: [] as Array<{ corte: unknown; angulo: number }>, exportados: [] as Array<{ s: { fondo: string }; tope: number | undefined }>, tuerce: 0, nativo: 900, falla: "", placa: "" }));
const lienzoDe = (w: number, a: number): Lienzo => Object.assign(document.createElement("canvas"), { width: w, height: a });
const preparado = (): Preparado<Lienzo> => {
  const negro = { peso: 1, rgb: [20, 20, 20] as [number, number, number], luz: 0.01, lab: [0.2, 0, 0] as [number, number, number] };
  return {
    tipo: "liso", entera: lienzoDe(600, 400), tinta: lienzoDe(500, 300), caja: [0, 0, 1, 1], nativo: [h.nativo, h.nativo * 0.6], nativoEntera: [1000, 700], vectorial: false,
    info: { cubos: [negro], contorno: [negro], densidad: 0.5, radio: 0.58 }, colores: ["#c2187a", "#0a7a5c"], fondoOriginal: "#ffffff", placa: "#ffffff", letras: [], giro: 0,
  };
};
vi.mock("../logo-arreglos", async (de) => ({
  ...(await de<typeof import("../logo-arreglos")>()),
  abrirLoQueSea: async (f: Blob) => {
    if (h.falla) throw new (await import("../logo-motor")).LogoError(h.falla as "pdf");
    return { abierta: { src: lienzoDe(600, 400), w: 600, h: 400, vectorial: false }, archivo: f };
  },
  prepararConArreglos: async (_a: unknown, g: Arreglos) => (h.hechos.push({ ...g }), preparado()),
  torcida: () => h.tuerce,
}));
vi.mock("../logo-motor", async (de) => {
  const M = await de<typeof import("../logo-motor")>();
  return {
    ...M,
    reducirOriginal: async (_a: unknown, f: Blob) => f,
    exportar: async (_p: unknown, s: Receta, tope?: number) => {
      h.exportados.push({ s: { ...s }, tope });
      return { blob: new Blob([Uint8Array.from(atob(PNG), (c) => c.charCodeAt(0))], { type: "image/png" }), t: "image/png", lienzo: lienzoDe(512, 300), p: 1.7, lado: 512, w: 1, h: 1 };
    },
  };
});

// El archivo que ya va sobre lo oscuro: `placa` es el color que se le ve, o nada si no se puede abrir.
vi.mock("../logo", async (de) => ({ ...(await de<typeof import("../logo")>()), logoALienzo: async () => (h.placa ? Object.assign(lienzoDe(512, 300), { id: "el-oscuro" }) : null) }));
vi.mock("../logo-apoyo", async (de) => {
  const A = await de<typeof import("../logo-apoyo")>();
  return { ...A, mirarLogo: (c: HTMLCanvasElement) => (c.id === "el-oscuro" ? { ...A.mirarLogo(c), placa: { color: h.placa, tinta: null } } : A.mirarLogo(c)) };
});

let V: typeof import("./logo-editor");
const $ = <T extends HTMLElement = HTMLElement>(s: string): T => document.querySelector<T>(s)!;
const tic = async (ms = 0): Promise<void> => void (await new Promise((r) => setTimeout(r, ms)));
/** Espera a que algo sea cierto, con tope. */
async function hasta(f: () => boolean, dice: string): Promise<void> {
  for (let i = 0; i < 200; i++) { if (f()) return; await tic(5); }
  throw new Error(`no llegó: ${dice}`);
}
const lista = (): boolean => $(".lv").dataset.fase === "lista" && !$(".lv").classList.contains("ocupada");
const LOGO: Logo = { t: "image/png", b: PNG };
const png = (n = 1): Blob => new Blob([new Uint8Array([n, 2, 3])], { type: "image/png" });
const rango = (g: string, v: number): void => {
  const e = $<HTMLInputElement>(`[data-g="${g}"]`);
  e.value = String(v);
  e.dispatchEvent(new Event("input", { bubbles: true }));
};
const atras = (): HTMLButtonElement => $('[data-p="atras"]'), adelante = (): HTMLButtonElement => $('[data-p="adelante"]'), perfecto = (): HTMLButtonElement => $(".lv-perfecto");

beforeAll(async () => {
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: q.includes("reduce"), media: q, addEventListener() {}, removeEventListener() {} }));
  vi.stubGlobal("ResizeObserver", class { observe(): void {} unobserve(): void {} disconnect(): void {} });
  const ctx = new Proxy({}, { get: (_t, k) => (k === "getImageData" ? (_x: number, _y: number, w: number, a: number) => ({ data: new Uint8ClampedArray(w * a * 4) }) : k === "getTransform" ? () => ({ a: 1, b: 0 }) : () => undefined), set: () => true });
  HTMLCanvasElement.prototype.getContext = (() => ctx) as never;
  // El Blob de esta página de mentira no sabe leerse solo.
  Blob.prototype.arrayBuffer ??= function (this: Blob) {
    return new Promise((r, j) => {
      const l = new FileReader();
      l.onload = () => r(l.result as ArrayBuffer);
      l.onerror = () => j(l.error);
      l.readAsArrayBuffer(this);
    });
  };
  HTMLCanvasElement.prototype.toDataURL = () => `data:image/png;base64,${PNG}`;
  V = await import("./logo-editor");
});
beforeEach(() => {
  $<HTMLButtonElement>(".lv-x")?.click();
  Object.assign(h, { hechos: [], exportados: [], tuerce: 0, nativo: 900, falla: "", placa: "" });
  localStorage.clear();
});
/** Abre el editor para una marca, con una imagen nueva. */
async function abrirlo(n: number, listo: (l: Logo, o: Logo | null) => void = () => undefined): Promise<void> {
  await V.abrirPara({ tope: 40960, logo: null, listo }, png(n));
  await hasta(lista, "la imagen acomodada");
}

describe("el recorte", () => {
  it("cada punta lleva sus dos lados, y no se da vuelta ni sale de la imagen", () => {
    expect(llevar([0, 0, 1, 1], "ai", 0.2, 0.1)).toEqual([0.2, 0.1, 1, 1]);
    expect(llevar([0, 0, 1, 1], "bd", -0.3, -0.4)).toEqual([0, 0, 0.7, 0.6]);
    expect(llevar([0.2, 0.2, 0.6, 0.6], "ad", 9, -9)).toEqual([0.2, 0, 1, 0.6]);
    const [x0, , x1] = llevar([0.2, 0.2, 0.6, 0.6], "bi", 9, 0);
    expect(x1 - x0).toBeCloseTo(0.08);
  });
  it("sin arrastrar también se recorta: tocar una punta la mete un poco, y se dice cuánto queda", async () => {
    await abrirlo(40);
    $(".lv-recortar").click();
    await hasta(() => $(".lv-recorte").hidden === false, "el recorte");
    const marco = $(".lv-r-marco"), punta = $('[data-r="ai"]'), dice = (): string | null => $(".lv-r-queda").textContent;
    const puntero = (que: string, x: number, en: HTMLElement): void => void en.dispatchEvent(new MouseEvent(que, { bubbles: true, clientX: x, clientY: x }));
    // Un toque con el dedo, con el clic que manda después el navegador: cuenta una vez.
    puntero("pointerdown", 10, punta);
    puntero("pointerup", 10, punta);
    punta.click();
    expect([marco.style.left, marco.style.top].map(parseFloat)).toEqual([5, 5]);
    expect(dice()).toBe("Queda el 95 % del ancho y el 95 % del alto");
    // Arrastrarla de verdad no suma además un toque.
    await tic(520);
    puntero("pointerdown", 10, punta);
    puntero("pointermove", 30, punta);
    puntero("pointerup", 30, punta);
    const quedo = marco.style.left;
    punta.click();
    expect(marco.style.left).toBe(quedo);
    // Un lector de pantalla solo manda el clic.
    $('[data-r="entera"]').click();
    expect(dice()).toBe("Queda el 100 % del ancho y el 100 % del alto");
    await tic(520);
    $('[data-r="bd"]').click();
    expect([marco.style.width, marco.style.left].map(parseFloat)).toEqual([95, 0]);
    $('[data-r="bd"]').dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true }));
    expect(dice()).toBe("Queda el 93 % del ancho y el 95 % del alto");
  });
  it("un lado va solo, y Deshacer vuelve de a un paso: se recorta la línea de abajo sin tocar los costados", async () => {
    expect(llevar([0, 0, 1, 1], "b", -0.3, -0.4)).toEqual([0, 0, 1, 0.6]);
    expect(llevar([0, 0, 1, 1], "i", 0.3, 0.4)).toEqual([0.3, 0, 1, 1]);
    await abrirlo(41);
    $(".lv-recortar").click();
    await hasta(() => $(".lv-recorte").hidden === false, "el recorte");
    const dice = (): string | null => $(".lv-r-queda").textContent, deshacer = $<HTMLButtonElement>('[data-r="atras"]');
    expect(deshacer.disabled).toBe(true);
    // Como lo toca un lector de pantalla: solo el clic.
    $('[data-r="b"]').click();
    $('[data-r="b"]').click();
    expect(dice()).toBe("Queda el 100 % del ancho y el 90 % del alto");
    deshacer.click();
    expect(dice()).toBe("Queda el 100 % del ancho y el 95 % del alto");
    deshacer.click();
    expect([dice(), deshacer.disabled]).toEqual(["Queda el 100 % del ancho y el 100 % del alto", true]);
    expect((document.activeElement as HTMLElement).dataset.r).toBe("listo");
    $('[data-r="cerrar"]').click();
  });
  it("cada botón hace algo al tocarlo: el medio, que solo se arrastra, no es uno", async () => {
    await abrirlo(42);
    $(".lv-recortar").click();
    await hasta(() => $(".lv-recorte").hidden === false, "el recorte");
    const medio = $('.lv-recorte [data-r="todo"]');
    expect([medio.tagName, medio.tabIndex]).toEqual(["DIV", -1]);
    const dice = $(".lv-r-queda");
    for (const b of document.querySelectorAll<HTMLElement>(".lv-r-marco button")) {
      dice.textContent = "";
      b.click();
      expect(dice.textContent, b.dataset.r).not.toBe("");
    }
    $('[data-r="cerrar"]').click();
  });
  it("con la letra al 200 % el dedo sobre el logo baja la ventana: el logo ocupa todo lo que se puede deslizar", () => {
    const css = readFileSync("src/ui/logo-ventana.css", "utf8");
    expect(css.slice(css.lastIndexOf("@media (max-width: 289px)"))).toMatch(/\.lv-zona canvas\.lv-marco \{ touch-action: pan-y; \}/);
  });
  it("el medio mueve el marco entero sin cambiarle el tamaño", () => {
    const [a, b, c, d] = llevar([0.2, 0.2, 0.6, 0.7], "todo", 9, -9);
    expect([c - a, d - b].map((v) => +v.toFixed(3))).toEqual([0.4, 0.5]);
    expect([a, b].map((v) => +v.toFixed(3))).toEqual([0.6, 0]);
  });
});

describe("las pestañas", () => {
  it("con un logo se ve una herramienta por vez, y sin logo ninguna", async () => {
    await V.abrirPara({ tope: 40960, logo: null, listo: () => undefined });
    expect($(".lv-tabs").hidden).toBe(true);
    await abrirlo(2);
    expect($(".lv-tabs").hidden).toBe(false);
    for (const k of ["color", "bordes", "recortar", "logos"]) {
      $(`#lv-p-${k}`).click();
      expect([...document.querySelectorAll<HTMLElement>(".lv-panel")].filter((e) => !e.hidden).map((e) => e.id)).toEqual([`lv-c-${k}`]);
      expect($(`#lv-p-${k}`).getAttribute("aria-selected")).toBe("true");
    }
  });
  it("cada una lleva su palabra a la vista", async () => {
    await abrirlo(3);
    expect([...document.querySelectorAll(".lv-tabs button")].map((b) => b.textContent)).toEqual(["Forma", "Color", "Bordes", "Recortar", "Tus logos"]);
  });
});

describe("deshacer y rehacer", () => {
  it("vuelve atrás y adelante por lo que se fue tocando, también con el teclado", async () => {
    await abrirlo(4);
    expect([atras().disabled, adelante().disabled]).toEqual([true, true]);
    $("#lv-p-bordes").click();
    rango("aire", 25);
    await hasta(() => !atras().disabled, "el primer paso");
    rango("esquinas", 30);
    await tic(360);
    atras().click();
    expect($<HTMLInputElement>('[data-g="aire"]').value).toBe("25");
    expect(adelante().disabled).toBe(false);
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "z", ctrlKey: true, bubbles: true }));
    expect(atras().disabled).toBe(true);
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "y", ctrlKey: true, bubbles: true }));
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Z", ctrlKey: true, shiftKey: true, bubbles: true }));
    expect(adelante().disabled).toBe(true);
  });
  it("mover una perilla de punta a punta es un solo paso", async () => {
    await abrirlo(5);
    for (const v of [10, 14, 19, 26]) rango("aire", v);
    await hasta(() => !atras().disabled, "el paso");
    atras().click();
    expect(atras().disabled).toBe(true);
  });
  it("enderezar abre la imagen otra vez, y deshacer la vuelve a como estaba", async () => {
    await abrirlo(6);
    rango("angulo", 7);
    $('[data-g="angulo"]').dispatchEvent(new Event("change", { bubbles: true }));
    await hasta(() => h.hechos.length === 2 && lista(), "enderezada");
    expect(h.hechos[1]).toEqual({ corte: null, angulo: 7 });
    await hasta(() => !atras().disabled, "el paso");
    atras().click();
    await hasta(() => h.hechos.length === 3 && lista(), "deshecha");
    expect(h.hechos[2]).toEqual({ corte: null, angulo: 0 });
    expect(adelante().disabled).toBe(false);
  });
});

describe("dejarlo perfecto y empezar de nuevo", () => {
  it("recién acomodado ya está perfecto, y después de tocarlo lo vuelve a dejar así", async () => {
    await abrirlo(7);
    await hasta(() => perfecto().textContent === "Quedó perfecto", "perfecto");
    rango("aire", 29);
    await hasta(() => perfecto().textContent === "Dejarlo perfecto", "con algo que acomodar");
    perfecto().click();
    await hasta(() => perfecto().textContent === "Quedó perfecto", "perfecto otra vez");
    await hasta(() => $<HTMLInputElement>('[data-g="aire"]').value !== "29", "el aire de antes");
    await tic(360);
    atras().click();
    await hasta(() => $<HTMLInputElement>('[data-g="aire"]').value === "29", "lo de antes");
  });
  it("una imagen torcida lo dice, y el mismo botón la endereza", async () => {
    h.tuerce = -4.5;
    await abrirlo(8);
    expect($(".lv-aviso").dataset.cual).toBe("torcido");
    expect(perfecto().textContent).toBe("Enderezarlo");
    perfecto().click();
    await hasta(() => h.hechos.length === 2 && lista(), "enderezada");
    expect(h.hechos[1]!.angulo).toBe(-4.5);
    expect(perfecto().textContent).not.toBe("Enderezarlo");
  });
  it("una que sale borrosa se arregla más chica, y una muy chica pide otra", async () => {
    h.nativo = 230;
    await abrirlo(9);
    const dice = perfecto().textContent;
    expect(["Que se vea nítido", "Elegir otra", "Quedó perfecto"]).toContain(dice);
    h.nativo = 30;
    await V.abrirPara({ tope: 40960, logo: null, listo: () => undefined }, png(10));
    await hasta(lista, "la chica");
    expect($(".lv-aviso").dataset.cual).toBe("borroso");
    expect(perfecto().textContent).toBe("Elegir otra");
  });
  it("Empezar de nuevo se apaga al usarlo, y el foco pasa al botón del medio en vez de perderse", async () => {
    await abrirlo(12);
    rango("aire", 29);
    const volver = $<HTMLButtonElement>('[data-h="volver"]');
    await hasta(() => !volver.disabled, "con algo que deshacer");
    volver.focus();
    volver.click();
    await hasta(() => volver.disabled, "como salió");
    expect(document.activeElement).toBe(perfecto());
  });
  it("Empezar de nuevo saca también lo que se enderezó", async () => {
    await abrirlo(11);
    rango("angulo", 5);
    $('[data-g="angulo"]').dispatchEvent(new Event("change", { bubbles: true }));
    await hasta(() => h.hechos.length === 2 && lista(), "enderezada");
    await tic(360);
    $('[data-h="volver"]').click();
    await hasta(() => h.hechos.length === 3 && lista(), "de nuevo");
    expect(h.hechos[2]).toEqual({ corte: null, angulo: 0 });
  });
});

describe("una versión para lo claro y otra para lo oscuro", () => {
  it("salen dos archivos, y sin elegir uno para lo oscuro sale uno solo", async () => {
    const salidas: Array<[Logo, Logo | null]> = [];
    await abrirlo(12, (l, o) => void salidas.push([l, o]));
    $("#lv-p-color").click();
    $('[data-d="oscuro"]').click();
    const otro = [...document.querySelectorAll<HTMLElement>(".lv-fondos [data-c]")].find((b) => b.getAttribute("aria-checked") !== "true")!;
    const color = otro.dataset.c!;
    otro.click();
    $('[data-d="claro"]').click();
    expect($('.lv-fondos [aria-checked="true"]').dataset.c).toBe("#ffffff");
    h.exportados.length = 0;
    $(".lv-pie .lv-tecla").click();
    await hasta(() => salidas.length === 1, "el logo");
    expect(salidas[0]![1]).not.toBeNull();
    expect(h.exportados.some((e) => e.s.fondo === color)).toBe(true);
    expect(h.exportados.every((e) => e.tope === 40960)).toBe(true);
    await abrirlo(13, (l, o) => void salidas.push([l, o]));
    $(".lv-pie .lv-tecla").click();
    await hasta(() => salidas.length === 2, "el otro");
    expect(salidas[1]![1]).toBeNull();
  });
  it("mirar lo oscuro sin elegir nada no cambia el logo", async () => {
    await abrirlo(14);
    $("#lv-p-color").click();
    $('[data-d="oscuro"]').click();
    $("#lv-p-forma").click();
    await tic(360);
    expect(atras().disabled).toBe(true);
  });
});

describe("el logo que ya tenía uno para lo oscuro", () => {
  // Cada uno con sus bytes, para que Tus logos no lo tenga de otra prueba.
  const suyo = (c: string): Logo => ({ t: "image/png", b: PNG.replace("Nk+M9", `Nk+${c}9`) }), OSCURO: Logo = { t: "image/png", b: PNG.replace("Nk+M9", "Nk+Z9") };
  const abrirSuyo = async (l: Logo, salidas: Array<Logo | null>): Promise<void> => {
    await V.abrirPara({ tope: 40960, logo: l, oscuro: OSCURO, listo: (_l, o) => void salidas.push(o) });
    await hasta(lista, "el que ya tenía");
  };
  it("sigue con el mismo color aunque Tus logos no lo tenga, y uno casi igual a los que se ofrecen es ese", async () => {
    const salidas: Array<Logo | null> = [];
    h.placa = "#c4197c";
    await abrirSuyo(suyo("A"), salidas);
    rango("aire", 22);
    h.exportados.length = 0;
    $(".lv-pie .lv-tecla").click();
    await hasta(() => salidas.length === 1, "el logo");
    expect(salidas[0]).not.toBeNull();
    expect(h.exportados.map((e) => e.s.fondo)).toContain("#c2187a");
  });
  it("si no se puede saber su color, Listo sin tocar nada lo devuelve tal cual", async () => {
    const salidas: Array<Logo | null> = [];
    await abrirSuyo(suyo("B"), salidas);
    $(".lv-pie .lv-tecla").click();
    await hasta(() => salidas.length === 1, "el logo");
    expect(salidas[0]).toEqual(OSCURO);
  });
  it("aunque se sepa su color, Listo sin tocar nada devuelve el mismo archivo: dibujarlo desde el claro puede dar otra cosa", async () => {
    const salidas: Array<Logo | null> = [];
    h.placa = "#c2187a";
    await abrirSuyo(suyo("D"), salidas);
    $(".lv-pie .lv-tecla").click();
    await hasta(() => salidas.length === 1, "el logo");
    expect(salidas[0]).toEqual(OSCURO);
  });
  it("mirar otro de Tus logos y volver al puesto no se lo saca", async () => {
    const salidas: Array<Logo | null> = [], l = suyo("E");
    // Dos en Tus logos: el puesto y otro.
    await V.abrirPara({ tope: 40960, logo: null, listo: () => undefined }, png(60));
    await hasta(lista, "el otro");
    $(".lv-pie .lv-tecla").click();
    await hasta(() => $(".lv-velo").hidden === true, "guardado");
    let puesto: Logo | null = null;
    await V.abrirPara({ tope: 40960, logo: l, listo: (n) => (puesto = n) }, png(61));
    await hasta(lista, "el puesto");
    $(".lv-pie .lv-tecla").click();
    await hasta(() => puesto !== null, "el archivo del puesto");
    await V.abrirPara({ tope: 40960, logo: puesto, oscuro: OSCURO, listo: (_l, o) => void salidas.push(o) });
    await hasta(lista, "abierto con el puesto");
    const mira = (): string => $(".lv-t.mira")?.dataset.u ?? "", suya = mira();
    const otra = [...document.querySelectorAll<HTMLElement>(".lv-ultimos [data-u]")].find((b) => b.dataset.u !== suya)!.dataset.u!;
    $(`[data-u="${otra}"]`).click();
    await hasta(() => lista() && mira() === otra, "el otro");
    $(`[data-u="${suya}"]`).click();
    await hasta(() => lista() && mira() === suya, "de vuelta");
    $(".lv-pie .lv-tecla").click();
    await hasta(() => salidas.length === 1, "el logo");
    expect(salidas[0]).toEqual(OSCURO);
  });
  it("tampoco si el puesto no estaba en Tus logos y se mira otro sin haber tocado Listo", async () => {
    const salidas: Array<Logo | null> = [];
    // Otro logo en la lista, para tener a cuál ir.
    await abrirlo(61);
    await tic(20);
    $<HTMLButtonElement>(".lv-x").click();
    const suyoNuevo = suyo("Q");
    await V.abrirPara({ tope: 40960, logo: suyoNuevo, oscuro: OSCURO, listo: (_l, o) => void salidas.push(o) });
    await hasta(lista, "el puesto");
    await hasta(() => !!document.querySelector(".lv-t.mira"), "su fila");
    const mia = $(".lv-t.mira").dataset.u!, otra = [...document.querySelectorAll<HTMLElement>(".lv-ultimos [data-u]")].find((b) => b.dataset.u !== mia)!.dataset.u!;
    $(`[data-u="${otra}"]`).click();
    await hasta(() => $(".lv-t.mira")?.dataset.u === otra && lista(), "la otra");
    $(`[data-u="${mia}"]`).click();
    await hasta(() => $(".lv-t.mira")?.dataset.u === mia && lista(), "de vuelta");
    $(".lv-pie .lv-tecla").click();
    await hasta(() => salidas.length === 1, "el logo");
    expect(salidas[0]).toEqual(OSCURO);
  });
  it("el de antes no pasa a una imagen nueva", async () => {
    const salidas: Array<Logo | null> = [];
    h.placa = "#c2187a";
    await V.abrirPara({ tope: 40960, logo: suyo("C"), oscuro: OSCURO, listo: (_l, o) => void salidas.push(o) }, png(30));
    await hasta(lista, "la nueva");
    $(".lv-pie .lv-tecla").click();
    await hasta(() => salidas.length === 1, "el logo");
    expect(salidas[0]).toBeNull();
  });
});

describe("el Atrás del teléfono", () => {
  it("cierra primero el recorte y después el editor, y la parada de abajo no se entera", async () => {
    // Lo que cerraron las pruebas de antes ya gastó su paso.
    await tic(60);
    history.pushState({ parada: "marca" }, "");
    await abrirlo(31);
    $(".lv-recortar").click();
    await hasta(() => !$(".lv-recorte").hidden, "el recorte");
    history.back();
    await hasta(() => $(".lv-recorte").hidden === true, "sin el recorte");
    expect($(".lv-velo").hidden).toBe(false);
    // Queda el editor: el paso vuelve a su lugar, y el Atrás que sigue también es suyo.
    await hasta(() => (history.state as { editorDelLogo?: true }).editorDelLogo === true, "el paso");
    history.back();
    await hasta(() => $(".lv-velo").hidden === true, "cerrado");
    expect(history.state).toEqual({ parada: "marca" });
  });
});

describe("soltar y pegar con el editor abierto donde nadie más mira lo que se suelta", () => {
  const con = (tipo: string, campo: "dataTransfer" | "clipboardData", archivos: File[]): Event => {
    const e = new Event(tipo, { bubbles: true, cancelable: true });
    Object.defineProperty(e, campo, { value: { files: archivos, types: ["Files"], items: [] } });
    document.body.dispatchEvent(e);
    return e;
  };
  const archivo = (n: number, nombre = "logo.png", type = "image/png"): File => new File([new Uint8Array([n, 7, 7])], nombre, { type });
  it("una imagen o un PDF entran al editor, y el navegador no se va de la página", async () => {
    await V.abrirPara({ tope: 40960, logo: null, listo: () => undefined });
    expect(con("dragover", "dataTransfer", [archivo(70)]).defaultPrevented).toBe(true);
    expect(con("drop", "dataTransfer", [archivo(70)]).defaultPrevented).toBe(true);
    await hasta(lista, "la que se soltó");
    h.hechos.length = 0;
    expect(con("paste", "clipboardData", [archivo(71)]).defaultPrevented).toBe(true);
    await hasta(() => h.hechos.length === 1 && lista(), "la que se pegó");
    con("drop", "dataTransfer", [archivo(1, "nota.txt", "text/plain"), archivo(72, "logo.pdf", "application/pdf")]);
    await hasta(() => h.hechos.length === 2 && lista(), "la del PDF");
  });
  it("lo que ya tomó la página del sorteo no entra dos veces, y cerrado no toma nada", async () => {
    await abrirlo(73);
    h.hechos.length = 0;
    const antes = (e: Event): void => e.preventDefault();
    window.addEventListener("drop", antes, true);
    con("drop", "dataTransfer", [archivo(74)]);
    window.removeEventListener("drop", antes, true);
    await tic(80);
    $<HTMLButtonElement>(".lv-x").click();
    expect(con("drop", "dataTransfer", [archivo(75)]).defaultPrevented).toBe(false);
    await tic(80);
    expect(h.hechos).toEqual([]);
  });
});

describe("abierto para una marca o una campaña", () => {
  it("Listo se lo lleva quien lo abrió: el logo del próximo sorteo no cambia", async () => {
    let sale: Logo | null = null;
    await abrirlo(15, (l) => (sale = l));
    $(".lv-pie .lv-tecla").click();
    await hasta(() => sale !== null, "el logo");
    expect(sale).toEqual(LOGO);
    expect((await import("../logo-guardado")).logoActual()).toBeNull();
    expect(document.documentElement.classList.contains("lv-abierta")).toBe(false);
  });
  it("Quitar está solo si hay qué quitar", async () => {
    await abrirlo(16);
    expect($(".lv-quitar").hidden).toBe(true);
    let saco = 0;
    await V.abrirPara({ tope: 40960, logo: LOGO, listo: () => undefined, quitar: () => saco++ });
    await hasta(lista, "el que ya tenía");
    expect($(".lv-quitar").hidden).toBe(false);
    $(".lv-quitar").click();
    expect(saco).toBe(1);
  });
  it("un PDF sin una foto adentro dice cómo seguir, sin retar", async () => {
    h.falla = "pdf";
    await V.abrirPara({ tope: 40960, logo: null, listo: () => undefined }, png(17));
    await hasta(() => $(".lv").dataset.fase === "error", "el aviso");
    expect($(".lv-aviso").textContent).toBe("Es un PDF");
    expect($(".lv-ayuda").hidden).toBe(false);
    expect($(".lv-ayuda").textContent).toContain("captura");
    expect($(".lv-pie .lv-tecla").textContent).toBe("Elegir otra");
  });
});

describe("borrar de Tus logos con el editor abierto para Tu marca", () => {
  it("saca también el de Tu marca, y Deshacer lo devuelve ahí sin ponerlo en el próximo sorteo", async () => {
    const G = await import("../logo-guardado"), { validarLogo } = await import("../logo");
    const suyo: Logo = { t: "image/png", b: PNG.replace("Nk+M9", "Nk+W9") }, OSCURO: Logo = { t: "image/png", b: PNG.replace("Nk+M9", "Nk+Z9") };
    // Su archivo está guardado en este navegador: Deshacer lo devuelve desde ahí.
    G.guardarLogo(validarLogo(LOGO)!, false);
    const listo = vi.fn(), quitar = vi.fn();
    // La cruz está cuando no hay un logo a la vista: acá, porque la imagen guardada no abrió.
    await V.abrirPara({ tope: 40960, logo: suyo, listo: () => undefined });
    await hasta(lista, "el suyo");
    $(".lv-pie .lv-tecla").click();
    await hasta(() => $(".lv-velo").hidden === true, "confirmado");
    h.falla = "noabre";
    await V.abrirPara({ tope: 40960, logo: LOGO, oscuro: OSCURO, listo, quitar });
    await hasta(() => $(".lv").dataset.fase === "error", "sin poder abrirla");
    const suya = [...document.querySelectorAll<HTMLElement>(".lv-ultimos [data-u]")].find((b) => b.getAttribute("aria-label")!.includes("en uso"))!;
    $(`[data-b="${suya.dataset.u}"]`).click();
    expect(quitar).toHaveBeenCalledTimes(1);
    $(".lv-vuelve").click();
    expect(listo).toHaveBeenCalledWith(LOGO, OSCURO);
    expect(G.logoActual()).toBeNull();
    $<HTMLButtonElement>(".lv-x").click();
  });
});

describe("en la herramienta, con una marca puesta", () => {
  it("borrar el logo puesto de Tus logos lo saca también de la marca: no vuelve solo al sellar. Deshacer devuelve los dos archivos", async () => {
    const W = await import("./logo-ventana"), M = await import("../marca-de-empresa/marca"), A = await import("../marca-de-empresa/activa"), G = await import("../logo-guardado");
    const OSCURO: Logo = { t: "image/png", b: PNG.replace("Nk+M9", "Nk+Z9") };
    M.guardarMarca({ nombre: "Café Nora", logo: { t: "image/png", b: PNG.replace("Nk+M9", "Nk+F9") }, oscuro: OSCURO });
    A.iniciarLaMarca();
    A.sortearConMiMarca();
    await W.abrir();
    await hasta(lista, "el de la marca");
    $(".lv-pie .lv-tecla").click();
    await hasta(() => $(".lv-velo").hidden === true, "guardado");
    const h0 = G.logoActual()!.huella;
    expect(M.marcaActiva()).toMatchObject({ logo: LOGO, oscuro: OSCURO });
    // La cruz está cuando no hay un logo a la vista: acá, porque la imagen guardada no abrió.
    h.falla = "noabre";
    await W.abrir();
    await hasta(() => $(".lv").dataset.fase === "error", "sin poder abrirla");
    const suya = [...document.querySelectorAll<HTMLElement>(".lv-ultimos [data-u]")].find((b) => b.getAttribute("aria-label")!.includes("en uso"))!;
    $(`[data-b="${suya.dataset.u}"]`).click();
    expect(M.marcaActiva()).toMatchObject({ nombre: "Café Nora", logo: null });
    M.renovarActiva();
    document.dispatchEvent(new CustomEvent("tinkazo:cuenta"));
    expect(G.logoParaSellar()).toBeUndefined();
    $(".lv-vuelve").click();
    expect(G.logoActual()?.huella).toBe(h0);
    expect(M.marcaActiva()).toMatchObject({ logo: LOGO, oscuro: OSCURO });
    $<HTMLButtonElement>(".lv-x").click();
  });
  it.each(["elegirlo en el editor", "volver a ponerlo de un toque"])("después de Sin mi marca, %s no le saca su versión para lo oscuro, aunque Tus logos no la recuerde", async (como) => {
    const W = await import("./logo-ventana"), M = await import("../marca-de-empresa/marca"), A = await import("../marca-de-empresa/activa"), G = await import("../logo-guardado"), P = await import("../marca-de-empresa/puesta");
    const OSCURO: Logo = { t: "image/png", b: PNG.replace("Nk+M9", "Nk+Z9") };
    A.iniciarLaMarca();
    // Su renglón ya está de antes, sin color para lo oscuro: el editor lo rearma desde el archivo.
    await W.abrir();
    await W.traer(png(77));
    await hasta(lista, "el logo");
    $(".lv-pie .lv-tecla").click();
    await hasta(() => $(".lv-velo").hidden === true, "guardado");
    const huella = G.logoActual()!.huella;
    M.guardarMarca({ nombre: "Café Nora", logo: G.logoActual()!.logo, oscuro: OSCURO });
    A.sortearConMiMarca();
    A.sortearSinMiMarca();
    expect([M.marcaActiva(), G.logoActual()]).toEqual([null, null]);
    // Lo que hace Para empresas con un logo en Tus logos.
    P.ofrecerTambien(() => true);
    try {
      if (como === "elegirlo en el editor") {
        await W.abrir();
        await hasta(() => !!document.querySelector(".lv-ultimos [data-u]"), "Tus logos");
        $(".lv-ultimos [data-u]").click();
        await hasta(lista, "el elegido");
        $(".lv-pie .lv-tecla").click();
        await hasta(() => $(".lv-velo").hidden === true, "puesto otra vez");
      } else G.ponerGuardado(huella);
      expect(G.logoActual()?.huella).toBe(huella);
      expect(M.marcaActiva()).toMatchObject({ nombre: "Café Nora", oscuro: OSCURO });
    } finally {
      P.ofrecerTambien(() => false);
    }
  });
  it("Sin mi marca se toca con el editor ya cerrado: el foco puede ir a la línea que ofrece Deshacer", async () => {
    await import("./logo-ventana");
    const cerrados: boolean[] = [];
    V.conectar({ enMarcha: () => false, alQuitar: () => undefined, marca: { puesta: () => true, tope: 40960, oscuro: () => null, oscuroDe: () => null, guardar: () => undefined, sinLogo: () => undefined, sinMarca: () => void cerrados.push($(".lv-velo").hidden === true) } });
    await V.abrir();
    await V.traer(png(62));
    await hasta(lista, "la imagen");
    $(".lv-quitar").click();
    expect(cerrados).toEqual([true]);
  });
});
