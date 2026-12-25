// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Cambiar la lista después del resultado (`newDraw("otraLista")`, issue 624). Antes vaciaba el cuadro, y en un evento de
 * prueba se volvió a pegar la lista entera: quien ya había ganado entró al sorteo siguiente. Ahora vuelve a la lista sin
 * quienes ya ganaron, una línea dice quiénes salieron y un botón los devuelve.
 */

/**
 * `app`: el estado de esta carga de módulos. El reemplazo de `freeze.ts` queda guardado entre pruebas, y si importara el estado
 * por su cuenta soltaría el sello de una carga vieja (`vi.resetModules` deja otro estado en cada prueba).
 */
const h = vi.hoisted(() => ({ setList: vi.fn(), unfreeze: vi.fn(), app: null as null | { frozen: unknown } }));

vi.mock("./compartir", () => ({ abrirSorteo: () => undefined }));
vi.mock("./history", () => ({ remember: () => undefined, renderHistory: () => undefined }));
vi.mock("./anchor", () => ({
  cuentaPatrocinada: async () => true,
  drawOnChain: async () => ({ winners: [0], randomness: "00" }),
  escribirError: async () => undefined,
  existenciaDelSorteo: async () => null,
  limpiarDetalle: () => undefined,
  readDraw: async () => null,
  showTxStatus: () => undefined,
  stepLabel: (paso: string) => paso,
}));
vi.mock("./sorteo-seguro", () => ({ sortearConReintentos: async () => ({ ok: false }), sorteoReintentable: () => false, avisoDelReintento: () => "drawTry" }));
vi.mock("./proteger-flujo", () => ({ pideProtegerLaCuenta: async () => false, protegerLaCuenta: async () => false }));
vi.mock("../contar", () => ({ contar: () => false, contarPractica: () => undefined, errorContable: (c: string) => c, refDe: () => ({}) }));
vi.mock("./siguiente", () => ({ actualizarPaso: () => undefined, verError: () => undefined }));
vi.mock("../protocol/drand", () => ({ decompressG1: (s: string) => s }));
vi.mock("../protocol/firma", () => ({ verifyRoundAsync: async () => true }));
vi.mock("./freeze", () => {
  return {
    alElegirDespuesDelResultado: () => undefined,
    irAlSelectorParaOtro: () => undefined,
    juegoParaVerDeNuevo: () => undefined,
    marcarShow: () => undefined,
    pintarNotaDelJuego: () => undefined,
    rotarJuego: () => undefined,
    secondsToRound: () => 0,
    // Como el de verdad: el sorteo deja de estar sellado y el cuadro queda con la lista que recibe.
    unfreeze: (lista: string) => {
      h.unfreeze(lista);
      if (h.app) h.app.frozen = null;
      const cuadro = document.getElementById("ta");
      if (cuadro instanceof HTMLTextAreaElement) cuadro.value = lista;
    },
  };
});
vi.mock("./pantalla-completa", () => ({ pedirPantallaCompleta: () => undefined, soltarPantallaCompleta: () => undefined }));
vi.mock("./gamecard", () => ({ CARD_SECONDS: 5, showGameCard: () => null }));
vi.mock("./wallet-ui", () => ({ currentSession: () => ({ address: "GAAA" }) }));
vi.mock("./qr", () => ({ pintarQrDelComprobante: async () => undefined }));
vi.mock("./leyenda", () => ({ pintarLeyenda: () => undefined }));
vi.mock("./participants", () => ({ setList: (...a: unknown[]) => h.setList(...a), listaVinoDeLuma: () => false }));
vi.mock("./premios", () => ({ marcarSalio: () => undefined, olvidarSalieron: () => undefined, ponerPremio: () => undefined }));
vi.mock("./logo-sorteo", () => ({ pintarLogoEnElResultado: () => undefined, quitarLogoDelResultado: () => undefined }));
vi.mock("../games/engine", () => ({ usePixi: () => false }));
vi.mock("../games/lore", () => ({ loreFor: () => null }));
vi.mock("../games/overlay", () => ({ seguirEnPantallaCompleta: () => undefined }));
vi.mock("../music", () => ({ startMusic: () => undefined, stopMusic: () => undefined }));
vi.mock("../sound", () => ({ beep: () => undefined, note: () => undefined, sonidoDelJuego: () => "" }));
vi.mock("../enlace-corto", () => ({ acortar: async () => "", alAcortar: () => undefined, cortoGuardado: () => null, ponerLogoDeRuta: () => undefined, rutaDe: () => "" }));

const LISTA = ["Ana", "Beto", "Nora", "Mesa 4", "Mesa 5"];

const nota = (): HTMLElement => document.getElementById("again-note") as HTMLElement;
const devolver = (): HTMLElement => document.getElementById("btn-devolver") as HTMLElement;
const otraLista = (): HTMLElement => document.getElementById("btn-otra-lista") as HTMLElement;
const cuadro = (): HTMLTextAreaElement => document.getElementById("ta") as HTMLTextAreaElement;
const SELLO = { listHash: "00".repeat(32), ts: 1, at: "", prize: "Una pizza", round: 1, raffleId: 1n };

/** Otro sorteo sellado en la misma pestaña, con su lista y quienes salieron. */
async function sellado(names: string[], winners: number[]): Promise<void> {
  const { app } = await import("../state");
  app.drawn = { winners, beacon: { round: 1, randomness: "00", signature: "00" } };
  app.frozen = { names, ...SELLO } as never;
}

beforeEach(async () => {
  vi.resetModules();
  h.setList.mockReset();
  h.unfreeze.mockReset();
  history.replaceState(null, "", "/");
  sessionStorage.clear();
  Element.prototype.scrollIntoView = () => undefined;
  document.body.innerHTML =
    '<textarea id="ta"></textarea><input id="nw" type="number" value="1"><button id="btn-draw"></button><button id="btn-freeze"></button>' +
    '<div id="again-note" style="display:none"></div><button id="btn-devolver" style="display:none"></button>' +
    '<button id="btn-otra-lista" style="display:none"></button>' +
    '<div id="draw-status"></div><div id="reverify-out"></div><div id="again-row"></div>' +
    '<div id="winner-box"></div><div id="lore-box"></div><div id="leyenda-box"></div><div id="qr-box"></div>' +
    '<div id="sec-draw"></div><div id="winner-cards"></div><div id="sec-participants"></div><details id="mas-resultado"></details>' +
    '<div id="sec-history"></div><button id="btn-recuperar"></button>';
  const { app } = await import("../state");
  h.app = app;
  // Salieron Beto y Mesa 5.
  app.drawn = { winners: [1, 4], beacon: { round: 1, randomness: "00", signature: "00" } };
  app.frozen = { names: LISTA, listHash: "00".repeat(32), ts: 1, at: "", prize: "Una pizza", round: 1, raffleId: 1n } as never;
});

describe("Cambiar la lista", () => {
  it("vuelve a la lista sin quienes ya ganaron: el sello siguiente no los trae", async () => {
    const { newDraw } = await import("./draw");
    newDraw("otraLista");
    expect(h.unfreeze).toHaveBeenCalledTimes(1);
    const cuadro = String(h.unfreeze.mock.calls[0]?.[0]).split("\n");
    expect(cuadro).toEqual(["Ana", "Nora", "Mesa 4"]);
    expect(cuadro).not.toContain("Beto");
    expect(cuadro).not.toContain("Mesa 5");
  });

  it("con alguien marcado como que no está, su premio queda puesto para la lista que sigue y no se lo anota como ganador (#744)", async () => {
    const { newDraw, empezarConOtraLista } = await import("./draw");
    const { ganaronYEstan } = await import("./ya-ganaron"), { aQuienesSeReemplaza, marcarQuienNoEsta } = await import("./quien-no-esta");
    // La lista queda con tres: hay con quién reemplazarlo.
    marcarQuienNoEsta(1);
    newDraw("otraLista");
    expect(String(h.unfreeze.mock.calls[0]?.[0]).split("\n")).toEqual(["Ana", "Nora", "Mesa 4"]);
    expect(ganaronYEstan(LISTA)).toEqual(["Beto"]);
    // Dos premios se habían sorteado, y falta uno.
    expect((document.getElementById("nw") as HTMLInputElement).value).toBe("1");
    expect([nota().style.display, nota().textContent]).toEqual(["block", expect.stringContaining("Mesa 5 no está")]);
    // Es Cambiar lista igual: el cursor en el cuadro, y Empezar con otra lista a un toque.
    expect([document.activeElement, otraLista().style.display, devolver().style.display]).toEqual([cuadro(), "", "none"]);
    expect(aQuienesSeReemplaza(["Ana", "Nora", "Mesa 4"])?.quienes).toEqual(["Mesa 5"]);
    empezarConOtraLista();
    // Con el cuadro vacío, o con otra gente, a los celulares ya no se les habla de quien no estaba en la de antes.
    for (const otra of [[], ["Uno", "Dos"]]) expect(aQuienesSeReemplaza(otra)).toBeNull();
    expect((document.getElementById("nw") as HTMLInputElement).value).toBe("1");
  });

  it("una línea dice quiénes salieron, con el botón para devolverlos", async () => {
    const { newDraw } = await import("./draw");
    newDraw("otraLista");
    expect(nota().style.display).toBe("block");
    expect(nota().textContent).toBe("Beto y Mesa 5 ya ganaron y salieron de la lista.");
    expect(devolver().style.display).toBe("");
    expect(otraLista().style.display).toBe("");
    // El lector de pantalla oye a quiénes devuelve el botón, y quien lo maneja con la voz lo llama por lo que se lee en él.
    expect(devolver().getAttribute("aria-label")).toBe("Devolver a la lista: Beto y Mesa 5");
    // Recuperar la lista anterior ya no hace falta: la lista está en el cuadro.
    expect(document.getElementById("btn-recuperar")?.style.display).toBe("none");
  });

  it("Devolver a la lista vuelve a poner a quienes ganaron, en el orden de la lista sellada", async () => {
    const { newDraw, devolverALaLista } = await import("./draw");
    newDraw("otraLista");
    devolverALaLista();
    expect(h.setList).toHaveBeenCalledTimes(1);
    expect(String(h.setList.mock.calls[0]?.[0]).split("\n")).toEqual(LISTA);
    expect(nota().style.display).toBe("none");
    expect(devolver().style.display).toBe("none");
    // Un segundo toque no hace nada.
    devolverALaLista();
    expect(h.setList).toHaveBeenCalledTimes(1);
  });

  it("quienes ganaron quedan anotados para la línea de junto a Sellar, y devolverlos a propósito los olvida", async () => {
    const { newDraw, devolverALaLista } = await import("./draw");
    const { ganaronYEstan } = await import("./ya-ganaron");
    newDraw("otraLista");
    expect(ganaronYEstan(LISTA)).toEqual(["Beto", "Mesa 5"]);
    devolverALaLista();
    expect(ganaronYEstan(LISTA)).toEqual([]);
  });

  it("el cuadro queda con el foco, el cursor al final y nada marcado: ninguna tecla borra la lista, y la nota va atada", async () => {
    const { newDraw } = await import("./draw");
    newDraw("otraLista");
    expect(document.activeElement).toBe(cuadro());
    // En un renglón nuevo: lo que se escriba es otro nombre, no la cola de Mesa 4.
    expect(cuadro().value).toBe("Ana\nNora\nMesa 4\n");
    expect(cuadro().selectionStart).toBe(cuadro().value.length);
    expect(cuadro().selectionEnd).toBe(cuadro().value.length);
    expect(cuadro().dataset.cambiada).toBeUndefined();
    expect(cuadro().getAttribute("aria-describedby")).toBe("again-note");
  });

  it("Devolver a la lista devuelve solo a quienes salieron en ese sello: quien ganó antes sigue señalado aunque estuviera en la lista", async () => {
    const { newDraw, devolverALaLista } = await import("./draw");
    const { ganaronYEstan } = await import("./ya-ganaron");
    // Primer premio: Beto y Mesa 5. Se vuelve a pegar la lista entera, sin hacer caso a la línea, y gana Ana.
    newDraw("otraLista");
    await sellado(LISTA, [0]);
    newDraw("otraLista");
    expect(ganaronYEstan(LISTA)).toEqual(["Ana", "Beto", "Mesa 5"]);
    devolverALaLista();
    // Vuelve Ana, a propósito. Beto y Mesa 5 siguen anotados: nadie los devolvió.
    expect(ganaronYEstan(LISTA)).toEqual(["Beto", "Mesa 5"]);
  });

  it("Devolver a la lista vuelve a poner Cuántos ganan como estaba antes de que Cambiar lista lo bajara", async () => {
    (document.getElementById("nw") as HTMLInputElement).value = "3";
    const { newDraw, devolverALaLista } = await import("./draw");
    newDraw("otraLista");
    expect((document.getElementById("nw") as HTMLInputElement).value).toBe("2");
    devolverALaLista();
    expect((document.getElementById("nw") as HTMLInputElement).value).toBe("3");
  });

  it("Devolver a la lista no olvida a quien ganó un sorteo anterior y volvió a salir en este: el primer premio sigue siendo suyo", async () => {
    const { newDraw, devolverALaLista } = await import("./draw");
    const { ganaronYEstan } = await import("./ya-ganaron");
    // Primer sorteo: Beto y Mesa 5.
    newDraw("otraLista");
    // Quien organiza vuelve a meter a Beto a propósito, sella de nuevo (otra ronda) y Beto vuelve a salir.
    await sellado(LISTA, [1]);
    const { app } = await import("../state");
    if (app.drawn) app.drawn.beacon = { round: 2, randomness: "00", signature: "00" } as never;
    newDraw("otraLista");
    devolverALaLista();
    // Vuelve a la lista por este sello, pero sigue señalado por el primero. Mesa 5 también: nadie la devolvió.
    expect(ganaronYEstan(LISTA)).toEqual(["Beto", "Mesa 5"]);
  });

  it("Devolver a la lista no pisa Cuántos ganan si quien organiza ya lo cambió después de Cambiar lista", async () => {
    const campo = document.getElementById("nw") as HTMLInputElement;
    campo.value = "3";
    const { newDraw, devolverALaLista } = await import("./draw");
    newDraw("otraLista");
    expect(campo.value).toBe("2");
    campo.value = "1";
    devolverALaLista();
    expect(campo.value).toBe("1");
  });

  it("Empezar con otra lista y Recuperar la lista anterior tampoco pisan lo que quien organiza eligió a mano", async () => {
    const campo = document.getElementById("nw") as HTMLInputElement;
    campo.value = "3";
    const { newDraw, empezarConOtraLista, recuperarLista } = await import("./draw");
    newDraw("otraLista");
    campo.value = "1";
    empezarConOtraLista();
    expect(campo.value).toBe("1");
    campo.value = "4";
    recuperarLista();
    expect(campo.value).toBe("4");
  });

  it("con nombres sumados a mano, Devolver a la lista pone al final a quienes salieron y deja lo que se escribió", async () => {
    const { newDraw, devolverALaLista } = await import("./draw");
    newDraw("otraLista");
    cuadro().value = "Ana\nNora\nMesa 4\nCarla\n";
    devolverALaLista();
    expect(String(h.setList.mock.calls[0]?.[0]).split("\n")).toEqual(["Ana", "Nora", "Mesa 4", "Carla", "Beto", "Mesa 5"]);
  });

  it("Empezar con otra lista vacía el cuadro, y Recuperar la lista anterior lo deshace con la nota y Devolver a la lista", async () => {
    const { newDraw, empezarConOtraLista, recuperarLista } = await import("./draw");
    newDraw("otraLista");
    empezarConOtraLista();
    expect(h.setList).toHaveBeenLastCalledWith("");
    expect(nota().style.display).toBe("none");
    expect(devolver().style.display).toBe("none");
    expect(otraLista().style.display).toBe("none");
    expect(document.getElementById("btn-recuperar")?.style.display).toBe("");
    expect(document.activeElement).toBe(cuadro());
    recuperarLista();
    expect(h.setList).toHaveBeenLastCalledWith("Ana\nNora\nMesa 4\n");
    expect(document.getElementById("btn-recuperar")?.style.display).toBe("none");
    expect(nota().style.display).toBe("block");
    expect(nota().textContent).toBe("Beto y Mesa 5 ya ganaron y salieron de la lista.");
    expect(devolver().style.display).toBe("");
  });

  it("si Cambiar lista bajó Cuántos ganan, Empezar con otra lista lo devuelve a como estaba, y Recuperar la lista anterior también", async () => {
    const campo = document.getElementById("nw") as HTMLInputElement;
    campo.value = "3";
    const { newDraw, empezarConOtraLista, recuperarLista } = await import("./draw");
    newDraw("otraLista");
    expect(campo.value).toBe("2");
    // Otra lista no es la de los que quedaban: Cuántos ganan vuelve a lo que eligió quien organiza.
    empezarConOtraLista();
    expect(campo.value).toBe("3");
    // Y con la lista de antes, a lo que tenía con ella.
    recuperarLista();
    expect(campo.value).toBe("2");
  });

  it("un orden de turnos no borra a quienes ganaron sorteos comunes antes, ni anota a nadie", async () => {
    const { newDraw } = await import("./draw");
    const { ganaronYEstan } = await import("./ya-ganaron");
    newDraw("sinGanadores");
    const { app } = await import("../state");
    app.drawn = { winners: [0, 1, 2], beacon: { round: 1, randomness: "00", signature: "00" } };
    app.frozen = { names: ["Ana", "Nora", "Mesa 4"], ...SELLO, prize: "Turnos de limpieza" } as never;
    newDraw("otraLista");
    expect(ganaronYEstan(LISTA)).toEqual(["Beto", "Mesa 5"]);
  });

  it("en un orden de turnos nadie gana: Otro sorteo deja a la misma gente, entera, sin nota y sin cambiar Cuántos ganan (#854)", async () => {
    const { app } = await import("../state"), { newDraw } = await import("./draw");
    app.drawn = { winners: [2, 0, 1], beacon: { round: 1, randomness: "00", signature: "00" } };
    app.frozen = { names: ["Ana", "Nora", "Mesa 4"], ...SELLO, prize: "Turnos de limpieza" } as never;
    (document.getElementById("nw") as HTMLInputElement).value = "3";
    newDraw("otraLista");
    expect(h.unfreeze).toHaveBeenCalledTimes(1);
    expect(String(h.unfreeze.mock.calls[0]?.[0]).split("\n")).toEqual(["Ana", "Nora", "Mesa 4"]);
    expect(nota().style.display).toBe("none");
    expect(devolver().style.display).toBe("none");
    expect((document.getElementById("nw") as HTMLInputElement).value).toBe("3");
    expect(document.getElementById("btn-recuperar")?.style.display).toBe("none");
    // En un renglón nuevo: lo que se escriba es otro nombre, y no la cola del último.
    expect(cuadro().value).toBe("Ana\nNora\nMesa 4\n");
  });

  it("en un orden de turnos se puede empezar con otra lista, y Recuperar la lista anterior lo deshace las veces que haga falta (#854)", async () => {
    const { app } = await import("../state"), { newDraw, empezarConOtraLista, recuperarLista } = await import("./draw");
    app.drawn = { winners: [2, 0, 1], beacon: { round: 1, randomness: "00", signature: "00" } };
    app.frozen = { names: ["Ana", "Nora", "Mesa 4"], ...SELLO, prize: "Turnos de limpieza" } as never;
    newDraw("otraLista");
    for (let i = 0; i < 2; i++) {
      expect(otraLista().style.display).toBe("");
      empezarConOtraLista();
      expect(h.setList).toHaveBeenLastCalledWith("");
      expect(document.getElementById("btn-recuperar")?.style.display).toBe("");
      expect(otraLista().style.display).toBe("none");
      recuperarLista();
      expect(h.setList).toHaveBeenLastCalledWith("Ana\nNora\nMesa 4\n");
      expect([nota().style.display, devolver().style.display]).toEqual(["none", "none"]);
    }
  });

  it("en un orden de turnos, una lista pegada reemplaza a la de antes en lugar de sumarse (#854)", async () => {
    const { app } = await import("../state"), { newDraw } = await import("./draw"), { reemplazaLaLista } = await import("./lista-nueva");
    app.drawn = { winners: [2, 0, 1], beacon: { round: 1, randomness: "00", signature: "00" } };
    app.frozen = { names: ["Ana", "Nora", "Mesa 4"], ...SELLO, prize: "Turnos de limpieza" } as never;
    newDraw("otraLista");
    expect(reemplazaLaLista(cuadro().value, "Carla\nDiego")).toBe(true);
    expect(reemplazaLaLista(cuadro().value, "Carla")).toBe(false);
  });

  it("Otro sorteo sigue sin quienes ganaron, y Devolver a la lista los trae de vuelta con Cuántos ganan como estaba (#854)", async () => {
    (document.getElementById("nw") as HTMLInputElement).value = "3";
    const { newDraw, devolverALaLista } = await import("./draw"), { ganaronYEstan } = await import("./ya-ganaron");
    newDraw("sinGanadores");
    expect(cuadro().value).toBe("Ana\nNora\nMesa 4");
    expect(nota().textContent).toBe("Beto y Mesa 5 ya ganaron y no están en esta lista. Quedan 3.");
    expect([devolver().style.display, otraLista().style.display]).toEqual(["", ""]);
    expect(devolver().getAttribute("aria-label")).toBe("Devolver a la lista: Beto y Mesa 5");
    (await import("../i18n")).setLang("en");
    expect(nota().textContent).toBe("Beto and Mesa 5 already won and are off this list. 3 left.");
    (await import("../i18n")).setLang("es");
    devolverALaLista();
    expect(String(h.setList.mock.calls[0]?.[0]).split("\n")).toEqual(LISTA);
    expect((document.getElementById("nw") as HTMLInputElement).value).toBe("3");
    expect(ganaronYEstan(LISTA)).toEqual([]);
    expect([nota().style.display, devolver().style.display]).toEqual(["none", "none"]);
  });

  it("con No está no se ofrece devolver a nadie: quien no estaba tiene su propia vuelta", async () => {
    const { newDraw } = await import("./draw");
    newDraw("ausente", 0);
    expect(devolver().style.display).toBe("none");
  });

  it("baja Cuántos ganan para que el sorteo siguiente no premie a todos los que quedan", async () => {
    (document.getElementById("nw") as HTMLInputElement).value = "3";
    const { newDraw } = await import("./draw");
    newDraw("otraLista");
    // Quedan Ana, Nora y Mesa 4: ganan dos de tres, no los tres.
    expect((document.getElementById("nw") as HTMLInputElement).value).toBe("2");
  });

  it("recuerda a quienes ganaron en todos los sorteos de la pestaña, no solo en el último", async () => {
    const { newDraw, devolverALaLista } = await import("./draw");
    const { ganaronYEstan } = await import("./ya-ganaron");
    // Primer premio: Beto y Mesa 5. Otro sorteo sigue con Ana, Nora y Mesa 4.
    newDraw("sinGanadores");
    // Segundo premio: Ana.
    await sellado(["Ana", "Nora", "Mesa 4"], [0]);
    newDraw("otraLista");
    // Se vuelve a pegar la lista entera del evento: los tres se señalan.
    expect(ganaronYEstan(LISTA)).toEqual(["Ana", "Beto", "Mesa 5"]);
    // Devolver a la lista olvida solo a quien vuelve: quienes ganaron el primero siguen anotados.
    devolverALaLista();
    expect(ganaronYEstan(LISTA)).toEqual(["Beto", "Mesa 5"]);
  });

  it("con No está, quien no estaba no queda anotado como ganador: se quedó sin el premio", async () => {
    const { newDraw } = await import("./draw");
    const { ganaronYEstan } = await import("./ya-ganaron");
    // Beto no está: su premio se sortea de nuevo. Mesa 5 se queda con el suyo.
    newDraw("ausente", 0);
    expect(ganaronYEstan(LISTA)).toEqual(["Mesa 5"]);
  });

  it("un sello que la sala de la campaña no aceptó deja el cuadro vacío, no saca a nadie y olvida lo que anotó su resultado", async () => {
    const { newDraw } = await import("./draw");
    const { anotarQuienesGanaron, ganaronYEstan } = await import("./ya-ganaron");
    // El resultado ya los anotó al cerrarse (`showAgain`), pero ese sorteo no valió.
    anotarQuienesGanaron([["Beto", "Beto"], ["Mesa 5", "Mesa 5"]]);
    newDraw("rechazado");
    expect(h.unfreeze).toHaveBeenCalledWith("");
    expect(ganaronYEstan(LISTA)).toEqual([]);
    expect(nota().style.display).toBe("none");
    expect(devolver().style.display).toBe("none");
    expect(document.getElementById("btn-recuperar")?.style.display).toBe("none");
    expect(cuadro().dataset.cambiada).toBeUndefined();
  });

  it("con el resultado en duda deja el cuadro vacío, como antes, y no nombra ni anota a nadie como ganador", async () => {
    const { app } = await import("../state");
    if (app.drawn) app.drawn.noCoincide = true;
    const { newDraw } = await import("./draw");
    const { ganaronYEstan } = await import("./ya-ganaron");
    newDraw("otraLista");
    expect(h.unfreeze).toHaveBeenCalledWith("");
    expect(ganaronYEstan(LISTA)).toEqual([]);
    expect(nota().style.display).toBe("none");
    expect(devolver().style.display).toBe("none");
  });

  it("en el celular no abre el teclado: el foco va a Sellar y no al cuadro (#644)", async () => {
    const { newDraw } = await import("./draw");
    // Una pantalla táctil: el foco en el cuadro abriría el teclado, que tapa la nota y Sellar.
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: q === "(pointer: coarse)", media: q, addEventListener: () => undefined, removeEventListener: () => undefined }));
    try {
      newDraw("otraLista");
      expect(document.activeElement).not.toBe(cuadro());
      expect(document.activeElement).toBe(document.getElementById("btn-freeze"));
      // La lista y la nota quedan como siempre: solo cambia dónde va el foco.
      expect(cuadro().value).toBe("Ana\nNora\nMesa 4\n");
      expect(nota().style.display).toBe("block");
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("en el celular, el botón con el foco lleva atada la nota: el lector de pantalla oye quiénes salieron (#644)", async () => {
    const tecla = document.getElementById("btn-freeze") as HTMLButtonElement;
    tecla.setAttribute("aria-describedby", "sellar-resumen");
    const { newDraw, devolverALaLista } = await import("./draw");
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: q === "(pointer: coarse)", media: q, addEventListener: () => undefined, removeEventListener: () => undefined }));
    try {
      newDraw("otraLista");
      expect(document.activeElement).toBe(tecla);
      // Lo que ya lo describía sigue, y se suma la nota.
      expect(tecla.getAttribute("aria-describedby")).toBe("sellar-resumen again-note");
      // Con la nota escondida, la suelta: el lector no dice una nota que ya no está.
      devolverALaLista();
      expect(nota().style.display).toBe("none");
      expect(tecla.getAttribute("aria-describedby")).toBe("sellar-resumen");
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("en el celular, Empezar con otra lista suelta la nota y el foco va a Pegar lista, no al cuadro que abre el teclado (#644)", async () => {
    document.body.insertAdjacentHTML("beforeend", '<button id="btn-pegar"></button>');
    const tecla = document.getElementById("btn-freeze") as HTMLButtonElement;
    const { newDraw, empezarConOtraLista } = await import("./draw");
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: q === "(pointer: coarse)", media: q, addEventListener: () => undefined, removeEventListener: () => undefined }));
    try {
      newDraw("otraLista");
      expect(tecla.getAttribute("aria-describedby")).toBe("again-note");
      empezarConOtraLista();
      expect(document.activeElement).toBe(document.getElementById("btn-pegar"));
      expect(tecla.hasAttribute("aria-describedby")).toBe(false);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("Recuperar la lista anterior deja el foco en Sellar con la nota atada: el lector oye otra vez quiénes salieron (#644)", async () => {
    const tecla = document.getElementById("btn-freeze") as HTMLButtonElement;
    const { newDraw, empezarConOtraLista, recuperarLista } = await import("./draw");
    newDraw("otraLista");
    empezarConOtraLista();
    expect(tecla.hasAttribute("aria-describedby")).toBe(false);
    recuperarLista();
    expect(nota().style.display).toBe("block");
    expect(document.activeElement).toBe(tecla);
    expect(tecla.getAttribute("aria-describedby")).toBe("again-note");
    // Con la nota escondida otra vez, la suelta.
    const { devolverALaLista } = await import("./draw");
    devolverALaLista();
    expect(tecla.hasAttribute("aria-describedby")).toBe(false);
  });

  it("con teclado, el botón de Sellar no lleva la nota: la lleva el cuadro, que tiene el foco", async () => {
    const { newDraw } = await import("./draw");
    newDraw("otraLista");
    expect(document.getElementById("btn-freeze")?.hasAttribute("aria-describedby")).toBe(false);
    expect(cuadro().getAttribute("aria-describedby")).toBe("again-note");
  });

  it("en el celular, si todavía no se puede sellar, el foco va a Pegar lista (#644)", async () => {
    document.body.insertAdjacentHTML("beforeend", '<button id="btn-pegar"></button>');
    (document.getElementById("btn-freeze") as HTMLButtonElement).disabled = true;
    const { newDraw } = await import("./draw");
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: q === "(pointer: coarse)", media: q, addEventListener: () => undefined, removeEventListener: () => undefined }));
    try {
      newDraw("otraLista");
      expect(document.activeElement).toBe(document.getElementById("btn-pegar"));
    } finally {
      vi.unstubAllGlobals();
    }
  });

});
