// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Destino } from "../ui/logo-editor";

/**
 * Tu marca, tocándola: guarda sola cada cosa, abre el mismo editor del logo que la herramienta y vuelve, y sale a sortear o a armar una
 * campaña. Con la marca puesta, la misma ventana ofrece seguir sin ella. Y la ficha de la cabecera, con el aviso del logo de antes.
 */

const h = vi.hoisted(() => ({ abiertos: [] as unknown[], falla: false, enMarcha: false, cerrado: 0 }));
vi.mock("../ui/logo-editor", () => ({
  abrirPara: async (d: unknown) => {
    if (h.falla) throw new Error("sin red");
    h.abiertos.push(d);
  },
  cerrarEditor: () => void h.cerrado++,
}));
vi.mock("../ui/logo-a-tiempo", () => ({ sorteoSinTerminar: () => h.enMarcha, alCambiarElToqueDeSellar: () => () => undefined }));
vi.mock("../carga-con-salida", () => ({ conSusEstilos: (p: Promise<unknown>) => p }));

const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
const LOGO = { t: "image/png" as const, b: PNG };
const $ = <T extends HTMLElement = HTMLElement>(s: string): T => document.querySelector<T>(s)!;
const conTexto = (dice: string): HTMLButtonElement => [...document.querySelectorAll<HTMLButtonElement>("#tu-marca button")].find((b) => b.textContent === dice)!;

let V: typeof import("./ventana"), M: typeof import("./marca"), A: typeof import("./activa"), I: typeof import("../idioma");
const salidas = { sortear: vi.fn(), campana: vi.fn(), sinMarca: vi.fn() };

beforeEach(async () => {
  vi.resetModules();
  localStorage.clear();
  document.body.innerHTML = '<header><div class="bar"><a class="wordmark" href="/">Tinkazo</a></div></header>';
  Object.assign(h, { abiertos: [], falla: false, enMarcha: false, cerrado: 0 });
  for (const f of Object.values(salidas)) f.mockReset();
  I = await import("../idioma");
  I.setLang("es");
  M = await import("./marca");
  A = await import("./activa");
  V = await import("./ventana");
});

/** Elige una imagen en el campo de archivo de Tu marca. */
function elegir(): File {
  const a = $<HTMLInputElement>("#tm-archivo"), f = new File([new Uint8Array([1])], "logo.png", { type: "image/png" });
  Object.defineProperty(a, "files", { value: [f], configurable: true });
  a.dispatchEvent(new Event("change"));
  return f;
}

describe("Tu marca", () => {
  it("guarda sola el nombre, el color y las redes, y un enlace que no abre no se guarda", () => {
    V.abrirTuMarca(salidas);
    const nombre = $<HTMLInputElement>("#tm-nombre");
    nombre.value = "Café Nora";
    nombre.dispatchEvent(new Event("input"));
    $('.tm-color[data-color="verde"]').click();
    $('[data-red="instagram"]').click();
    const red = $<HTMLInputElement>("#tm-red-instagram");
    expect(document.activeElement).toBe(red);
    red.value = "@cafenora";
    red.dispatchEvent(new Event("input"));
    expect(M.leerMarca()).toMatchObject({ nombre: "Café Nora", color: "verde", redes: [{ tipo: "instagram", url: "https://www.instagram.com/cafenora" }] });
    red.value = "https://example.org/otra";
    red.dispatchEvent(new Event("input"));
    expect($(".tm-mal").textContent).toBe("");
    red.dispatchEvent(new Event("blur"));
    expect($(".tm-mal").textContent).toBe("Ese enlace no abre. Copialo de nuevo desde Instagram.");
    expect(M.leerMarca()?.redes).toEqual([]);
  });

  it("el cartel abre el editor del logo y vuelve con el logo puesto", async () => {
    V.abrirTuMarca(salidas);
    expect($(".tm-editar").textContent).toBe("Poner tu logo");
    elegir();
    await vi.waitFor(() => expect(h.abiertos).toHaveLength(1));
    expect($("#tu-marca").hasAttribute("open")).toBe(false);
    const d = h.abiertos[0] as Destino;
    expect(d.logo).toBeNull();
    d.listo(LOGO, null);
    d.cerrado?.();
    expect($("#tu-marca").hasAttribute("open")).toBe(true);
    expect($<HTMLImageElement>(".tm-logo").src).toContain(PNG);
    expect($(".tm-editar").textContent).toBe("Editar el logo");
    expect(M.leerMarca()?.logo).toEqual(LOGO);
  });

  it("sin logo, el toque abre las fotos. Con uno, o con alguno en Tus logos, el editor", async () => {
    V.abrirTuMarca(salidas);
    const fotos = vi.spyOn($<HTMLInputElement>("#tm-archivo"), "click").mockImplementation(() => undefined);
    $(".tm-cartel").click();
    expect(fotos).toHaveBeenCalledTimes(1);
    expect(h.abiertos).toHaveLength(0);
    const G = await import("../logo-guardado"), { validarLogo } = await import("../logo");
    G.guardarLogo(validarLogo(LOGO)!);
    $(".tm-cartel").click();
    await vi.waitFor(() => expect(h.abiertos).toHaveLength(1));
    expect(fotos).toHaveBeenCalledTimes(1);
  });

  it("al cerrarse avisa, y el foco vuelve al botón que la abrió aunque se haya dibujado de nuevo", () => {
    document.body.insertAdjacentHTML("beforeend", '<div id="caja"><button id="la-abre">Tu marca</button></div>');
    $("#la-abre").focus();
    const cerrada = vi.fn(() => void ($("#caja").innerHTML = '<button id="la-abre">Tu marca</button>'));
    V.abrirTuMarca({ ...salidas, cerrada });
    $(".tm-x").click();
    expect(cerrada).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe($("#la-abre"));
  });

  it("si el editor no baja, lo dice y sigue abierta", async () => {
    h.falla = true;
    V.abrirTuMarca(salidas);
    elegir();
    await vi.waitFor(() => expect($(".tm-dicho").textContent).toBe("No se pudo abrir el editor. Revisá la conexión y tocá otra vez."));
    expect($("#tu-marca").hasAttribute("open")).toBe(true);
  });

  it("vacía no sale a sortear: pide el nombre o el logo. Con algo, sale y se cierra", () => {
    V.abrirTuMarca(salidas);
    conTexto("Sortear con mi marca").click();
    expect(salidas.sortear).not.toHaveBeenCalled();
    expect($(".tm-dicho").textContent).toBe("Poné el nombre o el logo de tu empresa.");
    expect(document.activeElement).toBe($("#tm-nombre"));
    $<HTMLInputElement>("#tm-nombre").value = "Café Nora";
    $("#tm-nombre").dispatchEvent(new Event("input"));
    conTexto("Sortear con mi marca").click();
    expect(salidas.sortear).toHaveBeenCalledTimes(1);
    expect($("#tu-marca")).toBeNull();
    V.abrirTuMarca(salidas);
    conTexto("Hacer una campaña").click();
    expect(salidas.campana).toHaveBeenCalledTimes(1);
  });

  it("con la marca puesta ofrece Listo y Sin mi marca, y se escribe de nuevo al cambiar de idioma", () => {
    M.guardarMarca({ nombre: "Café Nora" });
    A.sortearConMiMarca();
    V.abrirTuMarca(salidas);
    expect(conTexto("Sortear con mi marca")).toBeUndefined();
    I.setLang("en");
    expect($("#tm-titulo").textContent).toBe("Your brand");
    conTexto("Without my brand").click();
    expect(salidas.sinMarca).toHaveBeenCalledTimes(1);
  });
});

describe("los textos de Tu marca", () => {
  it("están en los dos idiomas, el inglés sin tildes y sin signos que no se usan", async () => {
    const { ES, EN } = await import("./textos");
    expect(Object.keys(EN).sort()).toEqual(Object.keys(ES).sort());
    for (const s of Object.values(EN)) expect(s, s).toMatch(/^[\x20-\x7e]+$/);
    for (const s of [...Object.values(ES), ...Object.values(EN)]) expect(s, s).not.toMatch(/[;«»·—–→]/u);
  });
});

describe("la marca en la cabecera de la herramienta", () => {
  it("aparece con la marca puesta, abre Tu marca y Sin mi marca la saca", async () => {
    const { iniciarMarcaEnLaHerramienta } = await import("./en-la-herramienta");
    iniciarMarcaEnLaHerramienta();
    const ficha = $<HTMLButtonElement>("#marca-puesta");
    expect(ficha.hidden).toBe(true);
    M.guardarMarca({ nombre: "Café Nora", logo: LOGO });
    A.sortearConMiMarca();
    expect(ficha.hidden).toBe(false);
    expect(ficha.textContent).toBe("Café Nora");
    expect(ficha.getAttribute("aria-label")).toBe("Sorteás con Café Nora. Tocá para cambiarlo o sacarlo.");
    ficha.click();
    await vi.waitFor(() => expect($("#tu-marca")).not.toBeNull());
    conTexto("Sin mi marca").click();
    expect(ficha.hidden).toBe(true);
    expect(M.leerMarca()?.nombre).toBe("Café Nora");
  });

  it("un logo de antes sigue puesto, la línea dice dónde se cambia, y al mirar Tu marca se va", async () => {
    const G = await import("../logo-guardado"), { validarLogo } = await import("../logo");
    G.guardarLogo(validarLogo(LOGO)!);
    (await import("./en-la-herramienta")).iniciarMarcaEnLaHerramienta();
    expect(G.logoActual()).not.toBeNull();
    expect($<HTMLButtonElement>("#marca-puesta").hidden).toBe(false);
    const aviso = $("#marca-aviso");
    expect(aviso.hidden).toBe(false);
    expect(aviso.querySelector("p")!.textContent).toBe("Tu logo sigue puesto. Lo cambiás en Tu marca.");
    $(".tm-ver").click();
    await vi.waitFor(() => expect($("#tu-marca")).not.toBeNull());
    await vi.waitFor(() => expect(aviso.hidden).toBe(true));
  });

  it("si Tu marca ya tenía otro logo, mirar no apaga la línea: se apaga al ponerla o con la cruz", async () => {
    M.guardarMarca({ nombre: "Café Nora", logo: LOGO });
    M.ponerAvisoDeLaMarca("espera");
    (await import("./en-la-herramienta")).iniciarMarcaEnLaHerramienta();
    const aviso = $("#marca-aviso");
    expect(aviso.querySelector("p")!.textContent).toBe("Tu logo te espera en Tu marca");
    $(".tm-ver").click();
    await vi.waitFor(() => expect($("#tu-marca")).not.toBeNull());
    $(".tm-x").click();
    expect(aviso.hidden).toBe(false);
    $(".tm-callar").click();
    expect(aviso.hidden).toBe(true);
    expect(M.avisoDeLaMarca()).toBeNull();
  });

  it("al otro día la marca sigue puesta, y una línea lo dice y deja cambiarla", async () => {
    M.guardarMarca({ nombre: "Café Nora", logo: LOGO });
    A.sortearConMiMarca();
    M.renovarActiva(Date.now() - M.DURA_ACTIVA - 1000);
    (await import("./en-la-herramienta")).iniciarMarcaEnLaHerramienta();
    const aviso = $("#marca-aviso");
    expect(M.marcaActiva()?.nombre).toBe("Café Nora");
    expect([aviso.querySelector("p")!.textContent, $(".tm-ver").textContent]).toEqual(["Seguís sorteando con Café Nora.", "Ver"]);
    $(".tm-ver").click();
    await vi.waitFor(() => expect($("#tu-marca")).not.toBeNull());
    await vi.waitFor(() => expect(aviso.hidden).toBe(true));
    expect(conTexto("Sin mi marca")).toBeDefined();
  });

  it("mientras un toque de Sellar espera para seguir solo, la marca no responde, y Tu marca se cierra con su editor", async () => {
    const T = await import("../ui/toque-que-espera");
    M.guardarMarca({ nombre: "Café Nora", logo: LOGO });
    A.sortearConMiMarca();
    (await import("./en-la-herramienta")).iniciarMarcaEnLaHerramienta();
    const ficha = $<HTMLButtonElement>("#marca-puesta");
    ficha.click();
    await vi.waitFor(() => expect($("#tu-marca")).not.toBeNull());
    $(".tm-cartel").click();
    await vi.waitFor(() => expect(h.abiertos).toHaveLength(1));
    T.marcarToqueQueEspera(Date.now() + 30_000);
    expect($("#tu-marca")).toBeNull();
    expect(h.cerrado).toBe(1);
    expect(ficha.disabled).toBe(true);
    T.marcarToqueQueEspera(null);
    expect(ficha.disabled).toBe(false);
  });

  it("en el momento del sorteo no se dice nada ni se abre nada", async () => {
    M.guardarMarca({ nombre: "Café Nora" });
    M.ponerAvisoDeLaMarca("espera");
    h.enMarcha = true;
    (await import("./en-la-herramienta")).iniciarMarcaEnLaHerramienta();
    expect($("#marca-aviso").hidden).toBe(true);
    A.sortearConMiMarca();
    expect($<HTMLButtonElement>("#marca-puesta").disabled).toBe(true);
    $(".tm-ver").click();
    await new Promise((r) => setTimeout(r, 20));
    expect($("#tu-marca")).toBeNull();
  });

  it("cada sorteo le renueva el día: en una feria de dos días no se va de un día para el otro", async () => {
    M.guardarMarca({ nombre: "Café Nora" });
    A.sortearConMiMarca();
    (await import("./en-la-herramienta")).iniciarMarcaEnLaHerramienta();
    // Se puso hace casi un día, y recién ahora se sortea.
    M.renovarActiva(Date.now() - M.DURA_ACTIVA + 60_000);
    const enUnaHora = Date.now() + 3_600_000;
    expect(M.activaVencida(enUnaHora)).toBe(true);
    document.body.setAttribute("data-show", "");
    await new Promise((r) => setTimeout(r, 5));
    expect(M.activaVencida(enUnaHora)).toBe(false);
    document.body.removeAttribute("data-show");
  });

  it("tampoco durante el show ni sobre el resultado, hasta la lista siguiente", async () => {
    const { app } = await import("../state");
    M.guardarMarca({ nombre: "Café Nora" });
    M.ponerAvisoDeLaMarca("espera");
    (await import("./en-la-herramienta")).iniciarMarcaEnLaHerramienta();
    const aviso = $("#marca-aviso"), quieto = (): Promise<void> => new Promise((r) => setTimeout(r, 5));
    expect(aviso.hidden).toBe(false);
    // Ya se sabe quién gana, y el show todavía corre.
    app.frozen = {} as never;
    app.drawn = {} as never;
    document.body.setAttribute("data-show", "");
    await quieto();
    expect(aviso.hidden).toBe(true);
    expect(aviso.querySelector("p")!.textContent).toBe("");
    document.body.removeAttribute("data-show");
    await quieto();
    expect(aviso.hidden).toBe(true);
    app.frozen = app.drawn = null;
    document.body.dataset.paso = "lista";
    await quieto();
    expect(aviso.hidden).toBe(false);
    delete document.body.dataset.paso;
  });

  it("si Tu marca no baja, se dice a la vista aunque haya una marca puesta", async () => {
    M.guardarMarca({ nombre: "Café Nora" });
    A.sortearConMiMarca();
    (await import("./en-la-herramienta")).iniciarMarcaEnLaHerramienta();
    vi.doMock("./ventana", () => { throw new Error("sin red"); });
    $("#marca-puesta").click();
    const aviso = $("#marca-aviso");
    await vi.waitFor(() => expect(aviso.hidden).toBe(false));
    expect(aviso.querySelector("p")!.textContent).toBe("No se pudo abrir el editor. Revisá la conexión y tocá otra vez.");
    vi.doUnmock("./ventana");
    $(".tm-callar").click();
    expect(aviso.hidden).toBe(true);
  });
});
