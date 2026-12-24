// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { elegirMuneco } from "../games/tres/gente/a-medida";
import { clave } from "../personajes/clave";
import { CAMPOS, CATALOGO, codigoDe, escribir, NADA } from "./codigo";
import type { EscenaDelVestidor, Foto } from "./escena";
import { GUARDADO } from "./puesto";
import { GRUPOS, OPCIONES, PARTES } from "./textos";

const veces = { poner: vi.fn(), mirar: vi.fn(), girar: vi.fn(), foto: vi.fn(), soltar: vi.fn() };
let giro = 0;
vi.mock("./escena", () => ({
  DE_FRENTE: 0.2,
  abrirEscena: async (): Promise<EscenaDelVestidor> => ({ ...veces, girar: (a: number) => void (giro = a), get giro() { return giro; }, medir: () => undefined }),
}));
const { abrirVestidor, conLugar } = await import("./ventana");
const { codigoDeLaCuenta, guardarEl, poner } = await import("./registro");

const ANA = { address: "GANA", name: "Ana Quispe" };
const $ = <T extends HTMLElement>(q: string): T => document.querySelector<T>(q)!;
const parte = (cual: string): void => $(`#vst-parte-${cual}`).click();
const opcion = (campo: string, id: string): HTMLInputElement => $<HTMLInputElement>(`[data-campo="${campo}"] input[value="${CATALOGO[campo as "ropa"].indexOf(id) + 1}"]`);
let cierra: Promise<boolean>;
const abrir = async (azar?: () => number): Promise<void> => {
  cierra = abrirVestidor(ANA, azar);
  await vi.waitFor(() => expect(veces.poner).toHaveBeenCalled());
};
const tecla = (donde: EventTarget, key: string): KeyboardEvent => {
  const e = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
  donde.dispatchEvent(e);
  return e;
};

beforeEach(() => {
  localStorage.clear();
  document.body.innerHTML = '<button id="de-antes">Cambiar</button>';
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  Element.prototype.scrollIntoView = () => undefined;
  for (const v of Object.values(veces)) v.mockClear();
  giro = 0.2;
  poner(null);
  $("#de-antes").focus();
});
afterEach(async () => {
  $(".vst-x")?.click();
  await cierra;
  vi.unstubAllGlobals();
});

describe("el vestidor", () => {
  it("Listo guarda lo elegido, lo pone en el acto y vuelve a donde estaba", async () => {
    await abrir();
    parte("ropa");
    opcion("ropa", "poncho").click();
    parte("pelo");
    opcion("peinado", "rulos").click();
    expect(localStorage.getItem(GUARDADO)).toBeNull();
    $(".vst-listo").click();
    expect(await cierra).toBe(true);
    const suyo = codigoDeLaCuenta(ANA.address);
    expect(suyo).not.toBe("");
    expect(codigoDe(clave("Ana Quispe")!)).toBe(suyo);
    expect($(".vst")).toBeNull();
    expect(document.activeElement?.id).toBe("de-antes");
    expect(veces.soltar).toHaveBeenCalledTimes(1);
  });

  it("la equis y Escape salen sin guardar, y Escape no llega a la ventana de abajo", async () => {
    const abajo = vi.fn();
    document.addEventListener("keydown", abajo, true);
    await abrir();
    parte("ropa");
    opcion("ropa", "poncho").click();
    expect(tecla($(".vst-listo"), "Escape").defaultPrevented).toBe(true);
    expect(await cierra).toBe(false);
    // Tab tampoco: la de abajo le sacaría el foco. Y el navegador lo mueve como siempre.
    await abrir();
    expect(tecla($(".vst-listo"), "Tab").defaultPrevented).toBe(false);
    expect(abajo).not.toHaveBeenCalled();
    $(".vst-x").click();
    expect(await cierra).toBe(false);
    expect(localStorage.getItem(GUARDADO)).toBeNull();
    tecla(document.body, "Escape");
    expect(abajo).toHaveBeenCalledTimes(1);
    document.removeEventListener("keydown", abajo, true);
  });

  it("cada opción es un botón de elegir con su nombre, y dice cuál está puesta", async () => {
    await abrir();
    for (const b of document.querySelectorAll<HTMLElement>("[role=tab]")) {
      b.click();
      expect(b.getAttribute("aria-selected")).toBe("true");
      const grupos = [...document.querySelectorAll<HTMLElement>(".vst-grupo")];
      expect(grupos.length).toBeGreaterThan(0);
      for (const g of grupos) {
        expect(g.querySelector("legend")!.textContent).not.toBe("");
        const radios = [...g.querySelectorAll("input")];
        expect(radios.length + g.querySelectorAll(".vst-otra").length, g.dataset.campo).toBeGreaterThan(1);
        expect(radios.filter((r) => r.checked).length, g.dataset.campo).toBeLessThanOrEqual(1);
        for (const r of radios) expect(r.getAttribute("aria-label") ?? r.parentElement!.textContent).toMatch(/\S/);
      }
    }
    // Una sola pestaña está en el camino del Tab.
    expect(document.querySelectorAll('[role=tab][tabindex="0"]')).toHaveLength(1);
  });

  it("con el teclado se pasa de una parte a otra y se gira", async () => {
    await abrir();
    const tabs = [...document.querySelectorAll<HTMLElement>("[role=tab]")];
    expect(document.activeElement).toBe(tabs[0]);
    tecla(tabs[0]!, "ArrowLeft");
    expect(document.activeElement).toBe(tabs.at(-1));
    tecla(tabs.at(-1)!, "Home");
    expect(document.activeElement).toBe(tabs[0]);
    const muneco = $(".vst-lienzo");
    expect([muneco.getAttribute("role"), muneco.tabIndex, muneco.getAttribute("aria-valuetext")]).toEqual(["slider", 0, "De frente"]);
    for (let i = 0; i < 3; i++) tecla(muneco, "ArrowRight");
    expect(muneco.getAttribute("aria-valuetext")).toBe("De costado");
    for (let i = 0; i < 3; i++) $(".vst-gira:nth-of-type(2)").click();
    expect(muneco.getAttribute("aria-valuetext")).toBe("De espaldas");
    tecla(muneco, "Home");
    expect(muneco.getAttribute("aria-valuetext")).toBe("De frente");
  });

  it("cada cambio se muestra y se festeja, y el foco no se mueve de lo que se tocó", async () => {
    await abrir();
    parte("ropa");
    veces.poner.mockClear();
    const azul = opcion("colorRopa", "azul");
    azul.focus();
    azul.click();
    expect(veces.poner).toHaveBeenLastCalledWith(expect.stringContaining("ana quispe"), true);
    expect(document.activeElement).toBe(azul);
    expect(azul.checked).toBe(true);
    // El otro color ya no ofrece el mismo.
    expect(opcion("colorDetalle", "azul")).toBeNull();
  });

  it("las fotos muestran cómo queda cada opción con lo que ya está puesto", async () => {
    await abrir();
    parte("piel");
    opcion("piel", "oscura").click();
    veces.foto.mockClear();
    parte("pelo");
    const fotos = veces.foto.mock.calls.map(([, f]) => (f as Foto).clave), codigos = new Set(fotos.map(codigoDe));
    expect(codigos.size).toBe(CATALOGO.peinado.length);
    for (const c of codigos) expect(c.startsWith("17")).toBe(true);
    // Sin nadie elegido todavía, cada una ya se viste: la foto sale con ese peinado y no con el de su nombre.
    expect(new Set(fotos.map((k) => { const m = elegirMuneco(k); return `${m.pelo} ${m.suelto}`; })).size).toBe(CATALOGO.peinado.length);
  });

  it("si la ropa tapa todo lo que se podría llevar, lo dice y lleva a la ropa", async () => {
    await abrir();
    parte("ropa");
    opcion("ropa", "poncho").click();
    parte("lleva");
    expect($(".vst-nota").textContent).toMatch(/\S/);
    $(".vst-otra").click();
    expect(document.activeElement?.id).toBe("vst-parte-ropa");
    opcion("ropa", "remera").click();
    parte("lleva");
    expect($(".vst-otra")).toBeNull();
    expect(opcion("lleva", "credencial")).not.toBeNull();
  });

  it("Sorprendeme cambia la pinta y dice qué quedó, y volver al de mi nombre deja todo como al principio", async () => {
    let i = 0;
    await abrir(() => (i = (i + 0.37) % 1));
    expect($(".vst-mio").hidden).toBe(true);
    $(".vst-azar").click();
    expect($(".vst-aviso").textContent).toMatch(/^Ahora: \S/);
    expect($(".vst-mio").hidden).toBe(false);
    $(".vst-mio").click();
    expect($(".vst-mio").hidden).toBe(true);
    expect(document.activeElement?.getAttribute("role")).toBe("tab");
    $(".vst-listo").click();
    await cierra;
    expect(codigoDeLaCuenta(ANA.address)).toBe("");
    expect(codigoDe(clave("Ana Quispe")!)).toBe("");
  });

  it("vuelve a abrirse con lo que estaba puesto", async () => {
    guardarEl(ANA.address, escribir({ ...NADA, ropa: 6 }));
    await abrir();
    parte("ropa");
    expect(opcion("ropa", "poncho").checked).toBe(true);
  });

  it("si no se puede guardar lo dice, y el personaje queda puesto igual", async () => {
    await abrir();
    parte("ropa");
    opcion("ropa", "poncho").click();
    const lleno = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("lleno"); });
    $(".vst-listo").click();
    expect($(".vst-aviso.vst-se-ve").textContent).toContain("no deja guardar");
    expect(codigoDe(clave("Ana Quispe")!)).not.toBe("");
    $(".vst-listo").click();
    expect(await cierra).toBe(true);
    lleno.mockRestore();
  });

  it("si la cuenta sale o entra otra persona, se cierra sin guardar", async () => {
    await abrir();
    document.dispatchEvent(new CustomEvent("tinkazo:sesion", { detail: ANA.address }));
    expect($(".vst")).not.toBeNull();
    document.dispatchEvent(new CustomEvent("tinkazo:sesion", { detail: "GOTRA" }));
    expect(await cierra).toBe(false);
  });
});

describe("lo que dice", () => {
  it("toda opción tiene su nombre en los dos idiomas, y todo lo que se puede cambiar tiene su lugar", () => {
    expect(conLugar()).toEqual(CAMPOS);
    for (const c of CAMPOS) {
      expect(Object.keys(OPCIONES[c]), c).toEqual([...CATALOGO[c]]);
      const nombres = [GRUPOS[c], ...Object.values(OPCIONES[c])];
      for (const [es, en] of nombres) {
        expect(es).toMatch(/\S/);
        expect(en).toMatch(/^[\x20-\x7e]+$/);
      }
      // Dos opciones con el mismo nombre no se distinguen con el lector.
      for (const i of [0, 1] as const) expect(new Set(Object.values(OPCIONES[c]).map((n) => n[i])).size).toBe(CATALOGO[c].length);
    }
    for (const [, en] of Object.values(PARTES)) expect(en).toMatch(/^[\x20-\x7e]+$/);
  });
});
