// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GUARDIA_EN_LA_PAGINA, REGLAS_DEL_MOMENTO, renglones } from "../../scripts/lib/auditoria-momento.mjs";
import { VENTANAS } from "../../scripts/lib/momento-reglas.mjs";

/**
 * El auditor del momento del sorteo (`node scripts/audit-flujo.mjs --momento`, `scripts/lib/auditoria-momento.mjs`), sin Chrome:
 * la guardia que mete en la página cuenta lo mismo que la de las pruebas (solo el show mismo queda exento, ofertas, preguntas,
 * workers y cambios de página), un mismo hecho visto por varios lados va en un renglón, y su Chrome se cierra por su número.
 */

type Momento = { armar(reglas?: unknown): void; desarmar(): Array<{ que: string; detalle: string; ms: number }> };
const momento = (): Momento => (window as unknown as { __momento: Momento }).__momento;
/** Los avisos del observador llegan en una microtarea: se espera a que pasen. */
const calma = (): Promise<void> => new Promise((r) => setTimeout(r, 0));

beforeEach(() => {
  delete (window as unknown as { __momento?: unknown }).__momento;
  document.body.innerHTML = "";
  // jsdom no mide: todo lo que está en la página y no está escondido ocupa lugar.
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue({ width: 10, height: 10, x: 0, y: 0, top: 0, left: 0, right: 10, bottom: 10, toJSON: () => ({}) } as DOMRect);
  vi.stubGlobal("Worker", class {});
  window.eval(GUARDIA_EN_LA_PAGINA);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  history.replaceState(null, "", "/");
});

describe("la guardia que el auditor mete en la página", () => {
  it("solo el show mismo queda exento: una ventana metida adentro cuenta", async () => {
    momento().armar(REGLAS_DEL_MOMENTO);
    document.body.insertAdjacentHTML("beforeend", `<div class="espera" role="dialog" aria-modal="true">Espera</div>`);
    document.body.insertAdjacentHTML("beforeend", `<div class="pantalla" role="dialog"><div class="modal-back"><div role="dialog">Adentro</div></div></div>`);
    await calma();
    expect(momento().desarmar().map((e) => [e.que, e.detalle])).toEqual([["ventana-de-la-pagina", expect.stringContaining("modal-back")]]);
  });

  it("una oferta y una pregunta nuevas, y no lo que ya estaba", async () => {
    document.body.innerHTML = `<button>Cerrar</button><p>¿Estás en la lista?</p>`;
    momento().armar(REGLAS_DEL_MOMENTO);
    document.body.insertAdjacentHTML("beforeend", `<button>Conseguí más sorteos</button><p>¿Querés preparar este aparato?</p>`);
    await calma();
    expect(momento().desarmar().map((e) => e.que)).toEqual(["oferta", "pregunta"]);
  });

  it("una pregunta en un div o un título y en cualquier oración, sin contar sus botones", async () => {
    momento().armar(REGLAS_DEL_MOMENTO);
    document.body.insertAdjacentHTML(
      "beforeend",
      `<div id="bloque">Listo. ¿Querés guardar tu cuenta?</div>` +
        `<span id="sueltas">Se guarda solo. Save it for next time?</span>` +
        `<div id="con-boton">Sin pregunta <button>¿Seguir?</button></div>`,
    );
    await calma();
    expect(momento().desarmar().map((e) => [e.que, e.detalle])).toEqual([
      ["pregunta", expect.stringContaining("#bloque")],
      ["pregunta", expect.stringContaining("#sueltas")],
    ]);
  });

  it("una pregunta que ya estaba escondida y se muestra no cuenta solo si cambió de idioma, y una nueva sí", async () => {
    document.body.innerHTML = `<div id="oculto" style="display:none"><p id="ya">¿Estás en la lista?</p><p id="tradu">¿Estás en la lista?</p></div>`;
    momento().armar(REGLAS_DEL_MOMENTO);
    (document.getElementById("oculto") as HTMLElement).style.display = "block";
    (document.getElementById("tradu") as HTMLElement).textContent = "Are you on the list?";
    document.body.insertAdjacentHTML("beforeend", `<p>¿Querés preparar este aparato?</p>`);
    await calma();
    expect(momento().desarmar().map((e) => [e.que, e.detalle])).toEqual([
      ["pregunta", expect.stringContaining("#ya")],
      ["pregunta", expect.stringContaining("¿Querés preparar este aparato?")],
    ]);
  });

  it("una pregunta en un aside, un output o un code, y el relator del estadio no cuenta", async () => {
    momento().armar(REGLAS_DEL_MOMENTO);
    document.body.insertAdjacentHTML(
      "beforeend",
      `<aside id="en-aside">¿Querés guardar tu cuenta?</aside><output id="en-output">¿Cuántos ganan?</output>` +
        `<code id="en-code">¿De dónde viene?</code>` +
        `<div id="stadium"><div id="commentary" role="status">¿Listos? ¿Cae o no cae?</div></div>`,
    );
    await calma();
    expect(momento().desarmar().map((e) => [e.que, e.detalle])).toEqual([
      ["pregunta", expect.stringContaining("#en-aside")],
      ["pregunta", expect.stringContaining("#en-output")],
      ["pregunta", expect.stringContaining("#en-code")],
    ]);
  });

  it("un marco dentro de un shadow root abierto se anota", async () => {
    const host = document.createElement("div");
    document.body.append(host);
    const raiz = host.attachShadow({ mode: "open" });
    momento().armar(REGLAS_DEL_MOMENTO);
    const marco = document.createElement("iframe");
    marco.id = "en-shadow";
    marco.src = "/aviso";
    raiz.append(marco);
    await calma();
    expect(momento().desarmar().map((e) => [e.que, e.detalle])).toEqual([
      ["marco", expect.stringContaining("/aviso")],
    ]);
  });

  it("un marco nuevo (iframe) o una carga nueva en uno que ya estaba se anota, y el que ya estaba quieto no", async () => {
    document.body.innerHTML = `<iframe id="viejo"></iframe>`;
    momento().armar(REGLAS_DEL_MOMENTO);
    (document.getElementById("viejo") as HTMLIFrameElement).src = "/aviso-viejo";
    document.body.insertAdjacentHTML("beforeend", `<iframe id="aviso-ingreso" src="/aviso"></iframe>`);
    await calma();
    expect(momento().desarmar().map((e) => [e.que, e.detalle])).toEqual([
      ["marco", expect.stringContaining("#viejo")],
      ["marco", expect.stringContaining("#aviso-ingreso")],
    ]);
  });

  it("un marco que se crea vacío y después carga su dirección se anota dos veces: al aparecer y al cargar", async () => {
    momento().armar(REGLAS_DEL_MOMENTO);
    const marco = document.createElement("iframe");
    marco.id = "tarde";
    document.body.append(marco);
    await calma();
    marco.src = "/aviso-tarde";
    await calma();
    expect(momento().desarmar().map((e) => [e.que, e.detalle])).toEqual([
      ["marco", expect.stringContaining("#tarde")],
      ["marco", expect.stringContaining("/aviso-tarde")],
    ]);
  });

  it("un worker que arranca y una ruta nueva después del toque", () => {
    momento().armar(REGLAS_DEL_MOMENTO);
    new (window as unknown as { Worker: new (u: string) => unknown }).Worker("/assets/bls.worker.js");
    history.pushState(null, "", "/otra.html");
    expect(momento().desarmar().map((e) => [e.que, e.detalle])).toEqual([
      ["descarga-de-codigo", "Worker /assets/bls.worker.js"],
      ["pagina", "history.pushState /otra.html"],
    ]);
  });

  it("sin las reglas no se arma, y las reglas no van pegadas en su código", () => {
    expect(() => momento().armar()).toThrow(/faltan las reglas/);
    expect(GUARDIA_EN_LA_PAGINA).not.toContain(VENTANAS);
  });

  it("antes de armar no anota nada", async () => {
    document.body.innerHTML = `<div role="dialog">Antes</div>`;
    await calma();
    momento().armar(REGLAS_DEL_MOMENTO);
    expect(momento().desarmar()).toEqual([]);
  });
});

describe("lo que imprime el auditor", () => {
  it("un mismo hecho en un renglón: el worker que ven la red, la página y DevTools, y la ventana que ven las dos guardias", () => {
    const r = renglones([
      { que: "descarga-de-codigo", detalle: "worker ", ms: 8700 },
      { que: "descarga-de-codigo", detalle: "/assets/bls.worker-AbCdEf12.js", ms: 8710 },
      { que: "descarga-de-codigo", detalle: "Worker /assets/bls.worker-AbCdEf12.js", ms: 8715 },
      { que: "descarga-de-codigo", detalle: "worker /assets/bls.worker-AbCdEf12.js", ms: 8720 },
      { que: "descarga-de-codigo", detalle: "/assets/sello-Zx9_8a7b.wasm", ms: 8740 },
      { que: "ventana-nueva", detalle: "open", ms: 12_000 },
      { que: "ventana-nueva", detalle: "open", ms: 12_100 },
    ]);
    expect(r).toEqual(["descarga-de-codigo a los 8.7 s del toque (2): bls.worker, sello", "ventana-nueva a los 12.0 s del toque: open"]);
  });

  it("no arma código para la página pegando valores adentro: los pasa como argumentos", () => {
    const codigo = readFileSync(join(process.cwd(), "scripts/lib/auditoria-momento.mjs"), "utf8");
    expect(codigo).not.toMatch(/\$\{\s*JSON\.stringify/);
    expect(codigo).not.toMatch(/page\.(eval|waitFor)\(/);
    expect(codigo).toMatch(/Runtime\.callFunctionOn/);
  });

  it("cierra su propio Chrome por su número de proceso, con todo su árbol, y nunca por su nombre", () => {
    const codigo = readFileSync(join(process.cwd(), "scripts/lib/auditoria-momento.mjs"), "utf8");
    expect(codigo).toMatch(/spawnSync\("taskkill", \["\/PID", String\(browser\.pid\), "\/T", "\/F"\]/);
    expect(codigo).not.toMatch(/\/IM\b|taskkill[^\n]*chrome\.exe/i);
  });
});
