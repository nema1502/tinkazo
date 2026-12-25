// @vitest-environment jsdom
import { readFileSync } from "node:fs";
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
const { abrirVestidor } = await import("./ventana");
const { codigoDeLaCuenta, guardarEl, poner } = await import("./registro");

const ANA = { address: "GANA", name: "Ana Quispe" };
const $ = <T extends HTMLElement>(q: string): T => document.querySelector<T>(q)!;
const parte = (cual: string): void => $(`#vst-parte-${cual}`).click();
const opcion = (campo: string, id: string): HTMLInputElement => $<HTMLInputElement>(`[data-campo="${campo}"] input[value="${CATALOGO[campo as "ropa"].indexOf(id) + 1}"]`);
let cierra: Promise<boolean>;
/** Un rato después del aviso, el segundo toque ya vale. */
const conRato = (toca: () => unknown): void => {
  const reloj = vi.spyOn(performance, "now").mockReturnValue(Infinity);
  toca();
  reloj.mockRestore();
};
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
  // Con algo sin guardar, el primer toque avisa y el segundo sale.
  $(".vst-x")?.click();
  conRato(() => $(".vst-x")?.click());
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

  it("con algo sin guardar, la equis y Escape avisan una vez, y sin cambios salen de una", async () => {
    await abrir();
    $(".vst-x").click();
    expect(await cierra).toBe(false);
    for (const sale of [() => $(".vst-x").click(), () => void tecla($(".vst-listo"), "Escape"), () => void $(".vst").dispatchEvent(new Event("cancel", { cancelable: true }))]) {
      await abrir();
      parte("ropa");
      opcion("ropa", "poncho").click();
      sale();
      expect($(".vst")).not.toBeNull();
      expect($(".vst-aviso.vst-se-ve").textContent).toContain("Falta guardar");
      // Si sigue eligiendo, el aviso se va y vuelve a hacer falta.
      opcion("ropa", "saco").click();
      expect($(".vst-se-ve")).toBeNull();
      sale();
      expect($(".vst")).not.toBeNull();
      // Un doble toque es uno solo: nadie llegó a leer el aviso.
      sale();
      expect($(".vst")).not.toBeNull();
      expect($(".vst-aviso.vst-se-ve").textContent).toContain("Falta guardar");
      conRato(sale);
      expect(await cierra).toBe(false);
    }
    expect(localStorage.getItem(GUARDADO)).toBeNull();
    // Después del aviso, Listo guarda como siempre.
    await abrir();
    parte("ropa");
    opcion("ropa", "poncho").click();
    $(".vst-x").click();
    $(".vst-listo").click();
    expect(await cierra).toBe(true);
    expect(codigoDeLaCuenta(ANA.address)).not.toBe("");
  });

  it("si el navegador cierra la ventana por su cuenta, el vestidor se va entero y se puede volver a abrir", async () => {
    await abrir();
    $(".vst").dispatchEvent(new Event("close"));
    expect(await cierra).toBe(false);
    expect($(".vst")).toBeNull();
    await abrir();
    expect($(".vst")).not.toBeNull();
  });

  it("la equis y Escape salen sin guardar, y Escape no llega a la ventana de abajo", async () => {
    const abajo = vi.fn();
    document.addEventListener("keydown", abajo, true);
    await abrir();
    parte("ropa");
    opcion("ropa", "poncho").click();
    expect(tecla($(".vst-listo"), "Escape").defaultPrevented).toBe(true);
    conRato(() => tecla($(".vst-listo"), "Escape"));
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
    for (const c of codigos) expect(c.startsWith("27")).toBe(true);
    // Sin nadie elegido todavía, cada una ya se viste: la foto sale con ese peinado y no con el de su nombre.
    expect(new Set(fotos.map((k) => { const m = elegirMuneco(k); return `${m.pelo} ${m.suelto}`; })).size).toBe(CATALOGO.peinado.length);
  });

  it("la colección de Stellar dice cómo se llama y con qué está hecho Tinkazo, y se elige entera en su parte", async () => {
    // Con el pelo largo no va una mochila, así que primero va uno corto.
    guardarEl(ANA.address, escribir({ ...NADA, peinado: CATALOGO.peinado.indexOf("rulos") + 1, ropa: 1 }));
    await abrir();
    parte("stellar");
    const cabeza = $(".vst-coleccion"), logos = [...cabeza.querySelectorAll("img")];
    expect(cabeza.querySelector("h3")!.textContent).toBe("Colección de Stellar");
    expect(cabeza.querySelector("p")!.textContent).toMatch(/^Hecho con/);
    // El logo es el archivo oficial, uno por tema, en su proporción.
    expect(logos.map((l) => l.getAttribute("src"))).toEqual(["/terceros/stellar/stellar-logo-negro-511x128.webp", "/terceros/stellar/stellar-logo-blanco-511x128.webp"]);
    for (const l of logos) {
      expect(l.alt).toBe("Stellar");
      expect(Math.abs(l.width / l.height - 511 / 128)).toBeLessThan(0.02);
    }
    const grupos = (): string[] => [...document.querySelectorAll<HTMLElement>(".vst-grupo")].map((g) => g.dataset.campo!);
    // Lo primero que se ve es la ropa.
    expect(grupos()[0]).toBe("ropa");
    for (const [campo, id] of [["ropa", "remera stellar"], ["gorro", "gorra stellar"], ["medias", "altas stellar"], ["colorStellar", "blanco"]] as const) {
      opcion(campo, id).click();
      expect(opcion(campo, id).checked, id).toBe(true);
    }
    expect(grupos()).toContain("lleva");
    opcion("lleva", "mochila stellar").click();
    const m = elegirMuneco(veces.poner.mock.lastCall![0]);
    expect([m.cuerpo, m.pelo, m.detalle, m.stellar]).toEqual(["remera stellar", "gorra stellar", "mochila stellar", "blanco"]);
    // Con la chamarra, la mochila taparía el logo: se saca y no se ofrece. No queda un grupo con una sola opción.
    opcion("ropa", "campera stellar").click();
    expect(grupos()).not.toContain("lleva");
    expect($(".vst-otra")).toBeNull();
    // En las demás partes no está el nombre de la colección, ni sus prendas si no las lleva.
    parte("pies");
    expect($(".vst-coleccion")).toBeNull();
    parte("gorro");
    opcion("gorro", "nada").click();
    expect(opcion("gorro", "gorra stellar")).toBeNull();
  });

  it("en la colección, sacarse la prenda de Stellar deja la lisa marcada y con el foco", async () => {
    await abrir();
    parte("stellar");
    opcion("ropa", "buzo stellar").click();
    const lisa = opcion("ropa", "buzo");
    lisa.focus();
    lisa.click();
    expect(opcion("ropa", "buzo").checked).toBe(true);
    expect(document.activeElement).toBe(opcion("ropa", "buzo"));
  });

  it("lo de la colección se mira y se fotografía de cerca: el logo se tiene que leer", async () => {
    await abrir();
    veces.foto.mockClear();
    parte("stellar");
    expect(veces.mirar.mock.lastCall![0]).toBe("torso");
    const de = (campo: string): Set<string> => { const suyas = new Set(document.querySelectorAll(`[data-campo="${campo}"] canvas`)); return new Set(veces.foto.mock.calls.filter(([donde]) => suyas.has(donde)).map(([, f]) => (f as Foto).vista)); };
    expect([...de("ropa")]).toEqual(["pecho"]);
    expect([...de("gorro")]).toEqual(["copa"]);
    // En su parte de siempre, la ropa se ve con el cuerpo entero.
    veces.foto.mockClear();
    parte("ropa");
    expect([...de("ropa")]).toEqual(["cuerpo"]);
  });

  it("el aviso de Falta guardar no queda tapando otras opciones, y la equis de mucho después vuelve a avisar", async () => {
    for (const sigue of [() => parte("pelo"), () => $(".vst-gira").click()]) {
      await abrir();
      parte("ropa");
      opcion("ropa", "poncho").click();
      $(".vst-x").click();
      expect($(".vst-se-ve")).not.toBeNull();
      sigue();
      expect($(".vst-se-ve")).toBeNull();
      $(".vst-x").click();
      expect($(".vst")).not.toBeNull();
      expect($(".vst-se-ve")).not.toBeNull();
      conRato(() => $(".vst-x").click());
      await cierra;
    }
  });

  it("cuando gira solo, el lector de pantalla dice adonde queda mirando", async () => {
    guardarEl(ANA.address, escribir({ ...NADA, peinado: CATALOGO.peinado.indexOf("rulos") + 1, ropa: 1 }));
    await abrir();
    const muneco = $(".vst-lienzo"), dice = (): string | null => muneco.getAttribute("aria-valuetext");
    parte("lleva");
    opcion("lleva", "mochila").click();
    expect(dice()).toBe("De espaldas");
    expect(Number(muneco.getAttribute("aria-valuenow"))).toBeGreaterThan(130);
    parte("pelo");
    opcion("peinado", "atado").click();
    expect(dice()).toBe("De costado");
    parte("piel");
    expect(dice()).toBe("De frente");
  });

  it("con poca altura cede el panel, y el personaje nunca mide menos de 190 px", () => {
    const css = readFileSync("src/vestidor/vestidor.css", "utf8"), fijos = [...css.matchAll(/--vst-fijo: (\d+)px/g)].map((m) => Number(m[1]));
    expect(css).toContain("height: clamp(114px, 100dvh - var(--vst-fijo) - 190px, 320px)");
    // El segundo es el de las pantallas bajas, hasta 610 px. Más abajo de 481 la ventana se recorre entera.
    const [alto, bajo] = fijos as [number, number], muneco = (h: number): number => { const fijo = h <= 610 ? bajo : alto; return h - fijo - Math.min(320, Math.max(114, h - fijo - 190)); };
    expect(css).toContain("@media (max-height: 480px), (max-height: 610px) and (max-width: 699px) {\n  .vst { --vst-fijo: ");
    for (let h = 482; h <= 900; h++) expect(muneco(h), `${h}`).toBeGreaterThanOrEqual(190);
  });

  it("de los parches de eventos no se dice nada mientras no haya ninguno", async () => {
    await abrir();
    for (const b of document.querySelectorAll<HTMLElement>("[role=tab]")) {
      b.click();
      expect($('[data-campo="parche"]')).toBeNull();
      expect($(".vst").textContent).not.toMatch(/parche|evento/i);
    }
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

  it("Volver atrás recupera cualquier cambio, de a uno, también lo elegido a mano", async () => {
    const mio = escribir({ ...NADA, ropa: 6, peinado: 8 }, true), visto = (): string => codigoDe(veces.poner.mock.lastCall![0]);
    guardarEl(ANA.address, mio);
    let i = 0;
    await abrir(() => (i = (i + 0.37) % 1));
    expect($(".vst-atras").hidden).toBe(true);
    $(".vst-azar").click();
    const primera = visto();
    $(".vst-azar").click();
    $(".vst-mio").click();
    expect(visto()).toBe("");
    // De a uno, hasta lo que tenía al abrir.
    $(".vst-atras").click();
    $(".vst-atras").click();
    expect(visto()).toBe(primera);
    $(".vst-atras").click();
    expect(visto()).toBe(mio);
    expect($(".vst-aviso").textContent).toBe("Volvió lo que tenías");
    // El botón se esconde: el foco no queda en el aire.
    expect($(".vst-atras").hidden).toBe(true);
    expect(document.activeElement?.getAttribute("role")).toBe("tab");
    // Sorprendeme sin querer, y después un toque en otra cosa: se vuelve igual.
    $(".vst-azar").click();
    const alAzar = visto();
    parte("piel");
    opcion("piel", "canela").click();
    $(".vst-atras").click();
    expect(visto()).toBe(alAzar);
    $(".vst-atras").click();
    expect(visto()).toBe(mio);
    expect($(".vst-atras").hidden).toBe(true);
  });

  it("donde no se puede guardar, al abrirlo de nuevo sigue lo elegido, y nadie recibe lo de otra persona", async () => {
    const lleno = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("lleno"); });
    try {
      await abrir();
      parte("ropa");
      opcion("ropa", "poncho").click();
      $(".vst-listo").click();
      $(".vst-listo").click();
      await cierra;
      await abrir();
      parte("ropa");
      expect(opcion("ropa", "poncho").checked).toBe(true);
      $(".vst-x").click();
      await cierra;
      expect(codigoDe(clave("Ana Quispe")!)).not.toBe("");
      veces.poner.mockClear();
      cierra = abrirVestidor({ address: "GNORA", name: "Nora Paz" });
      await vi.waitFor(() => expect(veces.poner).toHaveBeenCalled());
      expect(codigoDe(veces.poner.mock.lastCall![0])).toBe("");
    } finally {
      lleno.mockRestore();
    }
  });

  it("lo que se distingue por un detalle se fotografía de cerca, y el festejo con su premio", async () => {
    await abrir();
    const fotos = (cual: string, campo: string): Foto[] => {
      veces.foto.mockClear();
      parte(cual);
      const suyas = new Set(document.querySelectorAll(`[data-campo="${campo}"] canvas`));
      return veces.foto.mock.calls.filter(([donde]) => suyas.has(donde)).map(([, f]) => f as Foto);
    };
    for (const [cual, campo, vista] of [["cara", "pestanas", "ojos"], ["cara", "cabeza", "rostro"], ["pies", "calzado", "zapatos"]] as const) {
      const suyas = fotos(cual, campo);
      expect(suyas.length, campo).toBeGreaterThan(1);
      for (const f of suyas) expect([f.vista, f.fino], campo).toEqual([vista, true]);
    }
    expect(fotos("festejo", "festejo").map((f) => [f.vista, f.festejo])).toEqual(CATALOGO.festejo.map((id) => ["ganando", id]));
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

  it("donde no se puede guardar, lo que se cambia después del primer Listo también queda puesto", async () => {
    const lleno = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("lleno"); });
    try {
      await abrir();
      parte("ropa");
      opcion("ropa", "poncho").click();
      $(".vst-listo").click();
      opcion("ropa", "saco").click();
      $(".vst-listo").click();
      expect($(".vst-aviso.vst-se-ve").textContent).toContain("no deja guardar");
      expect(elegirMuneco(clave("Ana Quispe")!).cuerpo).toBe("saco");
      $(".vst-listo").click();
      expect(await cierra).toBe(true);
      expect(elegirMuneco(clave("Ana Quispe")!).cuerpo).toBe("saco");
    } finally {
      lleno.mockRestore();
    }
  });

  it("el pelo atado se mira de costado, que es de donde se nota", async () => {
    await abrir();
    veces.foto.mockClear();
    parte("pelo");
    const giros = new Map(veces.foto.mock.calls.map(([, f]) => [elegirMuneco((f as Foto).clave).suelto + elegirMuneco((f as Foto).clave).pelo, (f as Foto).giro]));
    expect(giros.get("nadaraya atado")).toBeGreaterThan(0.8);
    expect(giros.get("nadaraya")).toBe(0.2);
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
  it("todo lo que se puede cambiar tiene su lugar en alguna parte", async () => {
    await abrir();
    const estan = new Set<string>();
    for (const b of document.querySelectorAll<HTMLElement>("[role=tab]")) {
      b.click();
      for (const g of document.querySelectorAll<HTMLElement>(".vst-grupo")) estan.add(g.dataset.campo!);
    }
    expect([...estan].sort()).toEqual(CAMPOS.filter((c) => CATALOGO[c].length > 0).sort());
  });

  it("toda opción tiene su nombre en los dos idiomas", () => {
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
