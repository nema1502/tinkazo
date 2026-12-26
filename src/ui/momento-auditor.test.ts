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

type Momento = { armar(reglas?: unknown): void; desarmar(): Array<{ que: string; detalle: string; ms: number }>; eventos: unknown[] };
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

  it("la escena de quien ganó llega en dos golpes: sus botones valen con el resultado, y un aviso encima o un botón de después no", async () => {
    momento().armar(REGLAS_DEL_MOMENTO);
    document.body.insertAdjacentHTML("beforeend", `<div class="sala pantalla sg"><h2>Ana</h2></div>`);
    await calma();
    const escena = document.querySelector(".sg") as HTMLElement;
    escena.insertAdjacentHTML("beforeend", `<button id="btn-again-sin">Siguiente</button><button data-cerrar>Cerrar</button>`);
    escena.classList.add("sg-lista");
    await calma();
    escena.insertAdjacentHTML("beforeend", `<p role="alert" id="aviso">Algo pasó</p><button id="tarde">Preparar este aparato</button>`);
    await calma();
    expect(momento().desarmar().map((e) => [e.que, e.detalle])).toEqual([
      ["aviso-en-grande", expect.stringContaining("#aviso")],
      ["aviso-en-grande", expect.stringContaining("#tarde")],
    ]);
  });

  it("un botón que no es del resultado se anota aunque llegue mientras la escena se arma, o junto con los suyos", async () => {
    momento().armar(REGLAS_DEL_MOMENTO);
    document.body.insertAdjacentHTML("beforeend", `<div class="sala pantalla sg"><h2>Ana</h2></div>`);
    const escena = document.querySelector(".sg") as HTMLElement;
    escena.insertAdjacentHTML("beforeend", `<button id="mientras">Guardar mi cuenta</button><button id="sg-ver-todos">Ver a todos</button>`);
    await calma();
    escena.insertAdjacentHTML("beforeend", `<button id="junto">Preparar este aparato</button><button class="sg-qr">QR</button>`);
    escena.classList.add("sg-lista");
    await calma();
    expect(momento().desarmar().map((e) => [e.que, e.detalle])).toEqual([
      ["aviso-en-grande", expect.stringContaining("#mientras")],
      ["aviso-en-grande", expect.stringContaining("#junto")],
    ]);
  });

  it("en la pantalla, bajo dos raíces abiertas, anota el aviso fugaz y el botón tardío pero no Cerrar", async () => {
    momento().armar(REGLAS_DEL_MOMENTO);
    const screen = document.createElement("div");
    screen.className = "pantalla";
    const host = document.createElement("section");
    screen.attachShadow({ mode: "open" }).append(host);
    const root = host.attachShadow({ mode: "open" });
    root.innerHTML = `<button>Cerrar</button>`;
    document.body.append(screen);
    await calma();

    const alert = document.createElement("p");
    alert.setAttribute("role", "alert");
    alert.textContent = "Algo pasó";
    root.append(alert);
    await calma();
    alert.remove();
    const late = document.createElement("button");
    late.textContent = "Guardar";
    root.append(late);
    await calma();
    expect(momento().desarmar().map((e) => [e.que, e.detalle])).toEqual([
      ["aviso-en-grande", expect.stringContaining("Algo pasó")],
      ["aviso-en-grande", expect.stringContaining("Guardar")],
    ]);
  });

  it("una raíz que se abre cuando el componente ya estaba en la pantalla también se mira", async () => {
    momento().armar(REGLAS_DEL_MOMENTO);
    document.body.innerHTML = `<div class="pantalla"><section></section></div>`;
    await calma();
    const raiz = document.querySelector("section")!.attachShadow({ mode: "open" });
    await calma();
    raiz.innerHTML = `<p role="alert">Algo pasó</p>`;
    await calma();
    raiz.innerHTML = "";
    await calma();
    expect(momento().desarmar().map((e) => [e.que, e.detalle])).toEqual([["aviso-en-grande", expect.stringContaining("Algo pasó")]]);
  });

  it("anota el botón que se ve un instante al cambiar la clase de su hermano en la pantalla", async () => {
    momento().armar(REGLAS_DEL_MOMENTO);
    document.body.innerHTML = `<style>.off + button { display: none }</style>
      <div class="pantalla"><span class="off"></span><button id="fugaz">Guardar</button></div>`;
    await calma();
    expect(momento().eventos).toEqual([]);
    const sibling = document.querySelector(".off")!;
    sibling.classList.remove("off");
    await calma();
    sibling.classList.add("off");
    await calma();
    expect(momento().desarmar().map((e) => [e.que, e.detalle])).toEqual([
      ["aviso-en-grande", expect.stringContaining("#fugaz")],
    ]);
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

  it("una pregunta que ya estaba escondida y se muestra cuenta, con el mismo texto o con otro: el auditor no conoce traducciones", async () => {
    document.body.innerHTML = `<div id="oculto" style="display:none"><p id="ya">¿Estás en la lista?</p><p id="otro">¿Estás en la lista?</p></div><p id="quieta">¿Estás aquí?</p>`;
    momento().armar(REGLAS_DEL_MOMENTO);
    (document.getElementById("oculto") as HTMLElement).style.display = "block";
    (document.getElementById("otro") as HTMLElement).textContent = "Are you on the list?";
    document.body.insertAdjacentHTML("beforeend", `<p>¿Querés preparar este aparato?</p>`);
    await calma();
    expect(momento().desarmar().map((e) => [e.que, e.detalle])).toEqual([
      ["pregunta", expect.stringContaining("#ya")],
      ["pregunta", expect.stringContaining("#otro")],
      ["pregunta", expect.stringContaining("¿Querés preparar este aparato?")],
    ]);
  });

  it("una pregunta en un enlace o un role=button se anota, y el rótulo de un button no", async () => {
    momento().armar(REGLAS_DEL_MOMENTO);
    document.body.insertAdjacentHTML(
      "beforeend",
      `<a href="#" id="enlace">¿Querés guardar tu cuenta?</a><div role="button" id="tarjeta">¿Otra vuelta?</div>` +
        `<button id="boton"><span>¿Seguir?</span></button>`,
    );
    await calma();
    expect(momento().desarmar().map((e) => [e.que, e.detalle])).toEqual([
      ["pregunta", expect.stringContaining("#enlace")],
      ["pregunta", expect.stringContaining("#tarjeta")],
    ]);
  });

  it("solo el relator del show queda exento de las preguntas: lo demás del show se mira", async () => {
    momento().armar(REGLAS_DEL_MOMENTO);
    document.body.insertAdjacentHTML(
      "beforeend",
      `<div id="stadium"><div id="commentary">¿Cae o no cae?</div></div><div id="commentary-sr">¿Quién llega?</div>` +
        `<div class="espera"><p id="en-la-espera">¿Listos?</p></div><div class="pantalla"><h3 id="en-la-grande">¿Otro premio?</h3></div>`,
    );
    await calma();
    expect(momento().desarmar().map((e) => [e.que, e.detalle])).toEqual([
      ["pregunta", expect.stringContaining("#en-la-espera")],
      ["pregunta", expect.stringContaining("#en-la-grande")],
    ]);
  });

  it("lo de adentro de Más cerrado no se ve, aunque cambie, y si se abre se anota", async () => {
    document.body.innerHTML = `<div class="pantalla"><details id="mas"><summary>Más</summary><div><a href="#" id="registro" hidden>Registro</a></div></details></div>`;
    momento().armar(REGLAS_DEL_MOMENTO);
    await calma();
    (document.getElementById("registro") as HTMLElement).hidden = false;
    await calma();
    expect(momento().eventos).toEqual([]);
    (document.getElementById("mas") as HTMLDetailsElement).open = true;
    await calma();
    expect(momento().desarmar().map((e) => [e.que, e.detalle])).toEqual([["aviso-en-grande", expect.stringContaining("#registro")]]);
  });

  it("lo que está bajo un aria-hidden no se ve, y al sacarlo se anota", async () => {
    document.body.innerHTML = `<div id="tapa" aria-hidden="true"><div role="dialog" id="adentro">Hola</div><button id="oferta">Comprá sorteos</button></div>`;
    momento().armar(REGLAS_DEL_MOMENTO);
    await calma();
    (document.getElementById("tapa") as HTMLElement).removeAttribute("aria-hidden");
    await calma();
    expect(momento().desarmar().map((e) => e.que)).toEqual(["ventana-de-la-pagina", "oferta"]);
  });

  it("una ventana, una oferta y una pregunta adentro de un shadow root abierto se anotan", async () => {
    const host = document.createElement("div");
    document.body.append(host);
    const raiz = host.attachShadow({ mode: "open" });
    momento().armar(REGLAS_DEL_MOMENTO);
    raiz.innerHTML = `<div role="dialog" id="s-ventana">Hola</div><button id="s-oferta">Comprá sorteos</button><p id="s-pregunta">¿Querés guardar?</p>`;
    await calma();
    expect(momento().desarmar().map((e) => [e.que, e.detalle])).toEqual([
      ["ventana-de-la-pagina", expect.stringContaining("#s-ventana")],
      ["oferta", expect.stringContaining("#s-oferta")],
      ["pregunta", expect.stringContaining("#s-pregunta")],
    ]);
  });

  it("un shadow root nuevo que aparece después de armar también se mira", async () => {
    momento().armar(REGLAS_DEL_MOMENTO);
    const host = document.createElement("div");
    document.body.append(host);
    host.attachShadow({ mode: "open" });
    await calma();
    host.shadowRoot!.innerHTML = `<button id="tarde">Comprá sorteos</button>`;
    await calma();
    expect(momento().desarmar().map((e) => [e.que, e.detalle])).toEqual([["oferta", expect.stringContaining("#tarde")]]);
  });

  it("a un botón nuevo al que después solo le cambia el texto de adentro también se lo mira", async () => {
    momento().armar(REGLAS_DEL_MOMENTO);
    document.body.insertAdjacentHTML("beforeend", `<button id="b"><span></span></button>`);
    await calma();
    (document.getElementById("b")!.firstChild as HTMLElement).append("Comprá sorteos");
    await calma();
    expect(momento().desarmar().map((e) => [e.que, e.detalle])).toEqual([["oferta", expect.stringContaining("#b")]]);
  });

  it.each(["página", "pantalla"])("un cambio en una %s de 2000 nombres mira solo lo que cambió, no el árbol entero", async (place) => {
    document.body.innerHTML = `<ul id="nombres">${Array.from({ length: 2000 }, (_, i) => `<li>Nombre ${i}</li>`).join("")}</ul><div id="cartel"></div>`;
    await calma();
    momento().armar(REGLAS_DEL_MOMENTO);
    if (place === "pantalla") {
      const screen = document.createElement("div");
      screen.className = "pantalla";
      screen.append(...document.body.children);
      document.body.append(screen);
      await calma();
    }
    // Cuántos elementos recorre la guardia con sus búsquedas: antes eran los 2000 y algo más, en cada lote de cambios.
    let recorridos = 0;
    const originales = [Element.prototype, Document.prototype].map((p) => [p, p.querySelectorAll] as const);
    for (const [p, f] of originales) {
      p.querySelectorAll = function (this: ParentNode, sel: string) {
        const r = f.call(this, sel);
        recorridos += r.length;
        return r;
      } as typeof p.querySelectorAll;
    }
    try {
      const t0 = performance.now();
      (document.getElementById("cartel") as HTMLElement).textContent = "Ana gana";
      await calma();
      const ms = performance.now() - t0;
      console.info(`un cambio con 2000 nombres: ${recorridos} elementos recorridos, ${ms.toFixed(1)} ms`);
      expect(recorridos).toBeLessThan(50);
      (document.getElementById("cartel") as HTMLElement).innerHTML = `<span>¿Querés guardar?</span>`;
      await calma();
    } finally {
      for (const [p, f] of originales) p.querySelectorAll = f;
    }
    expect(momento().desarmar().map((e) => e.que)).toEqual(["pregunta"]);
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
    const leer = (f: string): string => readFileSync(join(process.cwd(), "scripts", "lib", f), "utf8");
    const codigo = leer("auditoria-momento.mjs");
    expect(codigo).not.toMatch(/\$\{\s*JSON\.stringify/);
    expect(codigo).not.toMatch(/page\.(eval|waitFor)\(/);
    expect(codigo).toMatch(/import \{[^}]*\benLaPagina\b[^}]*\} from "\.\/browser\.mjs"/);
    // La función que los pasa la comparten los guiones: tiene que usar los argumentos de DevTools, sin armar código.
    const comun = readFileSync(join(process.cwd(), "scripts/lib/browser.mjs"), "utf8");
    const desde = comun.indexOf("export async function enLaPagina(");
    expect(desde).toBeGreaterThan(-1);
    const cuerpo = comun.slice(desde, comun.indexOf("\n}", desde));
    expect(cuerpo).toMatch(/Runtime\.callFunctionOn/);
    expect(cuerpo).toMatch(/arguments: args\.map\(/);
    expect(cuerpo).not.toMatch(/JSON\.stringify|\$\{\s*fn/);
    // El recorrido de la pantalla del mundo usa la misma ayuda.
    expect(leer("flujo-mundo.mjs")).not.toMatch(/\$\{\s*JSON\.stringify/);
  });

  it("cierra su propio Chrome por su número de proceso, con todo su árbol, y nunca por su nombre", () => {
    const codigo = readFileSync(join(process.cwd(), "scripts/lib/auditoria-momento.mjs"), "utf8");
    expect(codigo).toMatch(/spawnSync\("taskkill", \["\/PID", String\(browser\.pid\), "\/T", "\/F"\]/);
    expect(codigo).not.toMatch(/\/IM\b|taskkill[^\n]*chrome\.exe/i);
  });
});
