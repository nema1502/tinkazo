// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ webgl: false, app: { frozen: null as unknown, drawn: null as unknown }, mandados: [] as string[] }));
vi.mock("../games/webgl", () => ({ hasWebGL: () => h.webgl }));
vi.mock("../state", () => ({ app: h.app }));
vi.mock("./mandar", () => ({ mandarTexto: async (x: string) => (h.mandados.push(x), "copy") }));

let m: typeof import("./sin-3d"), enPleno = false;
const aviso = (): HTMLElement | null => document.getElementById("sin-3d");
const seVe = (): boolean => !!aviso() && !aviso()!.hidden;
const botones = (): HTMLButtonElement[] => [...aviso()!.querySelectorAll("button")];

beforeEach(async () => {
  vi.resetModules();
  vi.useFakeTimers();
  Object.assign(h, { webgl: false, mandados: [] });
  Object.assign(h.app, { frozen: null, drawn: null });
  enPleno = false;
  document.body.innerHTML = `<section id="sec-participants"><aside id="gate" style="display:none"></aside><aside id="pendiente" style="display:none"></aside></section>`;
  document.body.dataset.vista = "app";
  document.body.removeAttribute("data-stand");
  m = await import("./sin-3d");
});
afterEach(() => {
  if (aviso()) botones()[1]!.click();
  vi.useRealTimers();
});
const abrir = async (): Promise<void> => {
  const p = m.avisarSin3D(() => enPleno);
  await vi.advanceTimersByTimeAsync(10_000);
  await p;
};

describe("el aviso de que este navegador no muestra el 3D", () => {
  it("prueba más de una vez antes de decirlo, y si la placa volvió no dice nada", async () => {
    const p = m.avisarSin3D(() => false);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(aviso()).toBeNull();
    h.webgl = true;
    await vi.advanceTimersByTimeAsync(10_000);
    await p;
    expect(aviso()).toBeNull();
  });

  it("dice qué pasa, que el sorteo funciona igual y qué hacer, en los dos idiomas, y se cierra", async () => {
    await abrir();
    expect(seVe()).toBe(true);
    expect(aviso()!.textContent).toMatch(/no muestra los juegos en 3D.*funciona igual.*Chrome/);
    const { setLang } = await import("../idioma");
    setLang("en");
    expect(aviso()!.textContent).toMatch(/can't show the games in 3D.*works the same.*Chrome/);
    expect(aviso()!.textContent).toMatch(/^[\x20-\x7e]+$/);
    setLang("es");
    botones()[0]!.click();
    await vi.advanceTimersByTimeAsync(0);
    expect(h.mandados).toEqual([location.origin + location.pathname]);
    botones()[1]!.click();
    expect(aviso()).toBeNull();
    expect(document.body.hasAttribute("data-sin-3d")).toBe(false);
  });

  it("nunca con un sorteo en marcha: ni con la lista sellada, ni desde el toque, ni en la espera ni en un stand", async () => {
    h.app.frozen = {};
    await abrir();
    expect(seVe()).toBe(false);
    const paso = (): void => void document.dispatchEvent(new CustomEvent("tinkazo:paso"));
    h.app.frozen = null;
    paso();
    expect(seVe()).toBe(true);
    enPleno = true;
    paso();
    expect(seVe()).toBe(false);
    enPleno = false;
    const espera = document.createElement("div");
    espera.className = "espera";
    document.body.append(espera);
    paso();
    expect(seVe()).toBe(false);
    espera.remove();
    document.body.dataset.stand = "1";
    paso();
    expect(seVe()).toBe(false);
  });
});
