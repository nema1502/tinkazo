// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Destino } from "../ui/logo-editor";

/**
 * Tu marca, tocándola: guarda sola cada cosa, abre el mismo editor del logo que la herramienta y vuelve, y sale a sortear o a armar una
 * campaña. Con la marca puesta, la misma ventana ofrece seguir sin ella. Y la ficha de la cabecera, con el aviso del logo de antes.
 */

const h = vi.hoisted(() => ({ abiertos: [] as unknown[], imagenes: [] as unknown[], falla: false, enMarcha: false, cerrado: 0 }));
vi.mock("../ui/logo-editor", () => ({
  abrirPara: async (d: unknown, imagen?: Blob) => {
    if (h.falla) throw new Error("sin red");
    h.abiertos.push(d);
    h.imagenes.push(imagen);
  },
  cerrarEditor: () => void h.cerrado++,
}));
vi.mock("../ui/logo-a-tiempo", () => ({ sorteoSinTerminar: () => h.enMarcha, alCambiarElToqueDeSellar: () => () => undefined }));
vi.mock("../carga-con-salida", () => ({ conSusEstilos: (p: Promise<unknown>) => p }));

const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
const LOGO = { t: "image/png" as const, b: PNG }, OSCURO = { t: "image/png" as const, b: PNG.replace("Nk+M9", "Nk+Z9") };
const $ = <T extends HTMLElement = HTMLElement>(s: string): T => document.querySelector<T>(s)!;
const conTexto = (dice: string): HTMLButtonElement => [...document.querySelectorAll<HTMLButtonElement>("#tu-marca button")].find((b) => b.textContent === dice)!;

let V: typeof import("./ventana"), M: typeof import("./marca"), A: typeof import("./activa"), I: typeof import("../idioma");
const salidas = { sortear: vi.fn(), campana: vi.fn(), sinMarca: vi.fn() };

beforeEach(async () => {
  vi.resetModules();
  localStorage.clear();
  document.body.innerHTML = '<header><div class="bar"><a class="wordmark" href="/">Tinkazo</a></div></header>';
  Object.assign(h, { abiertos: [], imagenes: [], falla: false, enMarcha: false, cerrado: 0 });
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

  it("volver de las fotos sin elegir ninguna no la cierra", () => {
    V.abrirTuMarca(salidas);
    $("#tm-archivo").dispatchEvent(new Event("cancel", { bubbles: true }));
    expect($("#tu-marca")).not.toBeNull();
    $("#tu-marca").dispatchEvent(new Event("cancel", { cancelable: true }));
    expect($("#tu-marca")).toBeNull();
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

  it("una imagen soltada encima va al editor, y el navegador no se va a abrirla", async () => {
    V.abrirTuMarca(salidas);
    const f = new File([new Uint8Array([1])], "logo.png", { type: "image/png" });
    const e = Object.assign(new Event("drop", { bubbles: true, cancelable: true }), { dataTransfer: { types: ["Files"], files: [f] } });
    expect($("#tm-nombre").dispatchEvent(e)).toBe(false);
    await vi.waitFor(() => expect(h.abiertos).toHaveLength(1));
    expect(h.imagenes).toEqual([f]);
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

  it("abierta adentro de una campaña, la tecla es Listo y vuelve a ella. Sortear con la marca sigue estando", () => {
    M.guardarMarca({ nombre: "Café Nora" });
    const cerrada = vi.fn();
    V.abrirTuMarca({ sortear: salidas.sortear, cerrada });
    expect(conTexto("Hacer una campaña")).toBeUndefined();
    expect($("#tu-marca .tm-tecla").textContent).toBe("Listo");
    expect(conTexto("Sortear con mi marca")).toBeDefined();
    conTexto("Listo").click();
    expect($("#tu-marca")).toBeNull();
    expect(cerrada).toHaveBeenCalledTimes(1);
    expect(salidas.sortear).not.toHaveBeenCalled();
  });

  it("con el tema oscuro el cartel muestra el logo para lo oscuro, y con un color elegido el de siempre", () => {
    M.guardarMarca({ nombre: "Café Nora", logo: LOGO, oscuro: OSCURO });
    document.documentElement.dataset.theme = "dark";
    V.abrirTuMarca(salidas);
    expect($<HTMLImageElement>(".tm-logo").src).toContain(OSCURO.b);
    $('.tm-color[data-color="verde"]').click();
    expect($<HTMLImageElement>(".tm-logo").src).toContain(PNG);
    delete document.documentElement.dataset.theme;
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
  /** La herramienta abierta, con lo que `traer.ts` le cuenta del sorteo. */
  const enLaMesa = async (): Promise<void> => (await import("./en-la-herramienta")).iniciarMarcaEnLaHerramienta((await import("./traer")).laMesa);

  it("aparece con la marca puesta, abre Tu marca y Sin mi marca la saca", async () => {
    await enLaMesa();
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

  it("al abrirse la herramienta, Tu cuenta tiene su puerta Soy una empresa. Sin el ingreso propio no baja nada", async () => {
    vi.stubEnv("VITE_CAMPANAS", "1");
    vi.stubEnv("VITE_INGRESO_PROPIO", "");
    const P = await import("../ingreso/puertas"), quien = { persona: "GANA", red: "mainnet" };
    await enLaMesa();
    await vi.dynamicImportSettled();
    expect(P.laPuertaDeLaEmpresa(quien)).toBeNull();
    vi.stubEnv("VITE_INGRESO_PROPIO", "1");
    await enLaMesa();
    await vi.waitFor(() => expect(P.laPuertaDeLaEmpresa(quien)?.texto).toBe("Soy una empresa"));
    vi.unstubAllEnvs();
  });

  it("Sin mi marca se puede deshacer ahí mismo, con el foco puesto, hasta que se sella el sorteo siguiente", async () => {
    const G = await import("../logo-guardado");
    await enLaMesa();
    M.guardarMarca({ nombre: "Café Nora", logo: LOGO });
    A.sortearConMiMarca();
    const aviso = $("#marca-aviso"), sacarla = async (): Promise<void> => {
      $("#marca-puesta").click();
      await vi.waitFor(() => expect($("#tu-marca")).not.toBeNull());
      conTexto("Sin mi marca").click();
    };
    await sacarla();
    expect([aviso.hidden, aviso.querySelector("p")!.textContent, $(".tm-ver").textContent]).toEqual([false, "El próximo sorteo va sin tu marca.", "Deshacer"]);
    expect(document.activeElement).toBe($(".tm-ver"));
    expect(G.logoActual()).toBeNull();
    $(".tm-ver").click();
    expect(G.logoActual()).not.toBeNull();
    expect([aviso.hidden, $("#marca-puesta").hidden]).toEqual([true, false]);
    await sacarla();
    document.body.setAttribute("data-show", "");
    await vi.waitFor(() => expect(M.avisoDeLaMarca()).toBeNull());
    document.body.removeAttribute("data-show");
  });

  it("el logo de otra cuenta se dice en la línea, y un toque lo usa acá", async () => {
    const T = await import("../stellar/config"), G = await import("../logo-guardado");
    M.guardarMarca({ nombre: "Café Nora", logo: LOGO }, "GANA");
    A.sortearConMiMarca();
    M.anotarDuena("GBETO");
    expect(T.network.name).toBe("testnet");
    await enLaMesa();
    document.dispatchEvent(new CustomEvent("tinkazo:cuenta"));
    const aviso = $("#marca-aviso");
    expect([aviso.hidden, aviso.querySelector("p")!.textContent, $(".tm-ver").textContent]).toEqual([false, "El logo de este aparato es de otra cuenta.", "Usarlo acá"]);
    $(".tm-ver").click();
    expect(G.logoActual()).not.toBeNull();
    expect($("#marca-puesta").hidden).toBe(false);
  });

  it("con el tema oscuro la ficha lleva el logo para lo oscuro, y cambia con el tema", async () => {
    document.documentElement.dataset.theme = "light";
    M.guardarMarca({ nombre: "Café Nora", logo: LOGO, oscuro: OSCURO });
    A.sortearConMiMarca();
    await enLaMesa();
    const imagen = (): string => $<HTMLImageElement>("#marca-puesta img").src;
    expect(imagen()).toContain(PNG);
    document.documentElement.dataset.theme = "dark";
    await vi.waitFor(() => expect(imagen()).toContain(OSCURO.b));
    delete document.documentElement.dataset.theme;
  });

  it("un logo de antes sigue puesto, la línea dice dónde se cambia, y al mirar Tu marca se va", async () => {
    const G = await import("../logo-guardado"), { validarLogo } = await import("../logo");
    G.guardarLogo(validarLogo(LOGO)!);
    await enLaMesa();
    expect(G.logoActual()).not.toBeNull();
    expect($<HTMLButtonElement>("#marca-puesta").hidden).toBe(false);
    const aviso = $("#marca-aviso");
    expect(aviso.hidden).toBe(false);
    expect(aviso.querySelector("p")!.textContent).toBe("Tu logo sigue puesto. Lo cambiás en Tu marca.");
    $(".tm-ver").click();
    await vi.waitFor(() => expect($("#tu-marca")).not.toBeNull());
    await vi.waitFor(() => expect(aviso.hidden).toBe(true));
  });

  it("abierta con Ver, al cerrarla el foco va a la ficha: la línea ya no está", async () => {
    M.guardarMarca({ nombre: "Café Nora", logo: LOGO });
    A.sortearConMiMarca();
    M.ponerAvisoDeLaMarca("sigue");
    await enLaMesa();
    $(".tm-ver").focus();
    $(".tm-ver").click();
    await vi.waitFor(() => expect($("#tu-marca")).not.toBeNull());
    $(".tm-x").click();
    expect($("#marca-aviso").hidden).toBe(true);
    expect(document.activeElement).toBe($("#marca-puesta"));
  });

  it("lo que se dijo al armar la lista no vuelve en la siguiente, y lo que todavía no se leyó sí", async () => {
    M.guardarMarca({ nombre: "Café Nora", logo: LOGO });
    A.sortearConMiMarca();
    M.ponerAvisoDeLaMarca("sigue");
    // La página se abrió con un sorteo sin terminar: la línea espera.
    document.body.setAttribute("data-show", "");
    await enLaMesa();
    const aviso = $("#marca-aviso"), quieto = (): Promise<void> => new Promise((r) => setTimeout(r, 5));
    document.body.removeAttribute("data-show");
    await quieto();
    expect(aviso.hidden).toBe(false);
    document.body.setAttribute("data-show", "");
    await quieto();
    document.body.removeAttribute("data-show");
    await quieto();
    expect(aviso.hidden).toBe(true);
    expect(M.avisoDeLaMarca()).toBeNull();
  });

  it("si Tu marca ya tenía otro logo, mirar no apaga la línea: se apaga al ponerla o con la cruz", async () => {
    M.guardarMarca({ nombre: "Café Nora", logo: LOGO });
    M.ponerAvisoDeLaMarca("espera");
    await enLaMesa();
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
    await enLaMesa();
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
    await enLaMesa();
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
    await enLaMesa();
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
    await enLaMesa();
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
    await enLaMesa();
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
    await enLaMesa();
    vi.doMock("./ventana", () => { throw new Error("sin red"); });
    $("#marca-puesta").click();
    const aviso = $("#marca-aviso");
    await vi.waitFor(() => expect(aviso.hidden).toBe(false));
    expect(aviso.querySelector("p")!.textContent).toBe("No se pudo abrir el editor. Revisá la conexión y tocá otra vez.");
    // Después del sorteo ya no se dice: el resultado se mira sin nada encima.
    document.body.setAttribute("data-show", "");
    await vi.waitFor(() => expect(aviso.hidden).toBe(true));
    document.body.removeAttribute("data-show");
    await new Promise((r) => setTimeout(r, 5));
    expect([aviso.hidden, $("#marca-puesta").getAttribute("aria-label")]).toEqual([true, "Sorteás con Café Nora. Tocá para cambiarlo o sacarlo."]);
    // Tocada otra vez, lo vuelve a decir, y la cruz la cierra.
    $("#marca-puesta").click();
    await vi.waitFor(() => expect(aviso.hidden).toBe(false));
    vi.doUnmock("./ventana");
    $(".tm-callar").click();
    expect(aviso.hidden).toBe(true);
  });
});
