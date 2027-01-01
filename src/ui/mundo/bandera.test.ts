// @vitest-environment jsdom
import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { adelantarElMundo, aplicarMundo, conLoDeAlSellar, cuandoVaElMundo, mundoActivo, mundoListo, pedirElMundo, quedaLaMesa, SIN_EL_MUNDO, TOPE_DEL_MUNDO_MS } from "./bandera";

/**
 * Sin la bandera (`?mundo=1` o `VITE_MUNDO=1`) no pasa nada: la página queda igual y el código del mundo, el de los personajes y el de
 * los premios dibujados no viajan con la herramienta. Bajan con `import()` y solo con la bandera prendida.
 */
const RAIZ = process.cwd();

/** Lo que una entrada baja de una, con sus imports estáticos. */
function loQueBaja(entrada: string): string[] {
  const vistos = new Set<string>(), pendientes = [resolve(RAIZ, entrada)];
  while (pendientes.length) {
    const f = pendientes.pop() as string;
    if (vistos.has(f)) continue;
    vistos.add(f);
    if (!f.endsWith(".ts")) continue;
    for (const m of readFileSync(f, "utf8").matchAll(/^\s*(?:import|export)\s+(?!type\b)(?:[^"';]*?\sfrom\s*)?["'](\.{1,2}\/[^"']+)["']/gm)) {
      const base = resolve(dirname(f), m[1] as string);
      const r = [base, `${base}.ts`, resolve(base, "index.ts")].find((x) => existsSync(x) && statSync(x).isFile());
      if (r) pendientes.push(r);
    }
  }
  return [...vistos].map((f) => relative(RAIZ, f).split("\\").join("/"));
}
const DEL_MUNDO = /^src\/(?:ui\/mundo|premios-vivos|personajes)\//;

beforeEach(() => {
  sessionStorage.clear();
  document.head.innerHTML = "";
  document.body.innerHTML = "";
  for (const k of Object.keys(document.body.dataset)) delete document.body.dataset[k];
});
afterEach(() => void vi.useRealTimers());

describe("la bandera del mundo", () => {
  it("nace apagada, y solo 1 la prende", () => {
    expect(mundoActivo(undefined, "")).toBe(false);
    expect(mundoActivo("0", "")).toBe(false);
    expect(mundoActivo("1", "")).toBe(true);
    expect(mundoActivo("", "?mundo=no")).toBe(false);
    expect(mundoActivo("", "?mundo=1")).toBe(true);
  });

  it("se recuerda en la pestaña, porque entrar con la cuenta es irse y volver, y otro valor la olvida", () => {
    mundoActivo("", "?mundo=1");
    expect(mundoActivo("", "")).toBe(true);
    expect(mundoActivo("", "?mundo=0")).toBe(false);
    expect(mundoActivo("", "")).toBe(false);
  });

  it("apagada no toca la página: ni una marca ni una línea de estilos", () => {
    const antes = document.documentElement.outerHTML;
    expect(aplicarMundo("", "")).toBe(false);
    expect(document.documentElement.outerHTML).toBe(antes);
    expect(sessionStorage.length).toBe(0);
  });

  it("prendida arma la mesa debajo, y la herramienta espera al mundo con un tope, que corre desde que se abre", async () => {
    vi.useFakeTimers();
    document.body.dataset.vista = "portada";
    expect(aplicarMundo("", "?mundo=1")).toBe(true);
    expect(document.body.dataset.mundo).toBe("1");
    expect(document.body.dataset.ficha).toBe("momentos");
    // Leyendo la portada nadie espera nada.
    vi.advanceTimersByTime(TOPE_DEL_MUNDO_MS * 5);
    expect(document.body.dataset.mundoListo).toBeUndefined();
    document.body.dataset.vista = "app";
    await Promise.resolve();
    vi.advanceTimersByTime(TOPE_DEL_MUNDO_MS - 1);
    expect(document.body.dataset.mundoListo).toBeUndefined();
    vi.advanceTimersByTime(1);
    expect(document.body.dataset.mundoListo).toBe("1");
    delete document.body.dataset.mundoListo;
    mundoListo();
    expect(document.body.dataset.mundoListo).toBe("1");
  });

  it("con internet muy lento se lo espera con la palabra a la vista: antes salía la mesa de antes, y quedaba toda la noche", () => {
    vi.useFakeTimers();
    document.body.dataset.vista = "app";
    expect(aplicarMundo("1", "")).toBe(true);
    vi.advanceTimersByTime(20_000);
    expect(document.body.dataset.mundoListo).toBeUndefined();
    expect(document.body.dataset.mundo).toBe("1");
    const espera = document.head.querySelector("style")?.textContent ?? "", cual = 'body[data-mundo="1"][data-vista="app"]:not([data-mundo-listo])::after';
    expect(espera).toContain(`${cual} { content: "Cargando...";`);
    expect(espera).toContain(`html[lang="en"] ${cual} { content: "Loading..."; }`);
  });

  it("mientras espera al mundo, la mesa escondida no se acomoda: cada turno del armado volvía a calcular la página entera", () => {
    vi.useFakeTimers();
    aplicarMundo("1", "");
    const espera = document.head.querySelector("style")?.textContent ?? "";
    expect(espera).toContain('body[data-mundo="1"][data-vista="app"]:not([data-mundo-listo]) main { content-visibility: hidden; }');
    // Donde el navegador no lo entiende sigue escondida, y mientras baja lo del stand la mesa se mide: ahí no va.
    expect(espera).toMatch(/:not\(\[data-mundo-listo\]\) main, body\[data-mundo-viene\] main \{ visibility: hidden; \}/);
    expect(espera).not.toMatch(/data-mundo-viene\][^{}]*\{[^}]*content-visibility/);
  });

  it("quien llega directo no ve el pie de la portada mientras la herramienta baja", () => {
    const hoja = readFileSync(join(RAIZ, "src/styles.css"), "utf8");
    expect(hoja).toContain("[data-directo] body:not([data-vista]) > footer { visibility: hidden; }");
  });

  it("a quien llega directo la espera le sigue igual: los cuadraditos no arrancan de cero y la palabra no se va", () => {
    vi.useFakeTimers();
    const raiz = document.documentElement, hoja = readFileSync(join(RAIZ, "src/styles.css"), "utf8");
    const esperando = 'body[data-mundo="1"][data-vista="app"]:not([data-mundo-listo])', directo = "[data-directo] body:not([data-vista])";
    // Un navegador no vuelve a empezar una animación mientras la regla nueva la nombre igual, con los mismos tiempos.
    const anima = (css: string, cual: string): string | undefined => css.split("\n").map((r) => r.trim()).find((r) => r.startsWith(`${cual} {`))?.match(/animation: ([^;]+);/)?.[1];
    const laEspera = (): string => {
      document.head.innerHTML = "";
      aplicarMundo("1", "");
      return document.head.querySelector("style")?.textContent ?? "";
    };
    const puntos = `:is(${esperando}, body[data-mundo-viene])::before`;
    raiz.setAttribute("data-directo", "");
    try {
      const espera = laEspera();
      expect(anima(espera, puntos)).toBe("mundo-viene 1s ease-in-out .3s infinite backwards");
      expect(anima(hoja, `${directo}::before`)).toBe(anima(espera, puntos));
      expect(anima(espera, `${esperando}::after`)).toBe("algo-tarda .3s 1.5s backwards");
      expect(anima(hoja, `${directo}::after`)).toBe(anima(espera, `${esperando}::after`));
      expect(hoja).toContain("@keyframes algo-tarda {");
      // Los mismos cuadros en las dos hojas: si una cambia, el latido salta.
      const cuadros = /@keyframes mundo-viene \{ .+ \}/.exec(espera)?.[0];
      expect(cuadros).toBeTruthy();
      expect(hoja).toContain(cuadros);
      // Quietos para quien pide menos movimiento: ya estaban a la vista, y no se apagan ni un momento.
      expect(espera).toContain(`@media (prefers-reduced-motion: reduce) { ${esperando}::before { animation: none; } }`);
      expect(espera).toContain(`html[data-mov="apagado"] ${esperando}::before { animation: none; }`);
    } finally {
      raiz.removeAttribute("data-directo");
    }
    // Desde la portada no había nada a la vista: la palabra sale recién si se hace largo.
    const desdeLaPortada = laEspera();
    expect(anima(desdeLaPortada, `${esperando}::after`)).toBe("mundo-esta 1ms 5s backwards");
    expect(desdeLaPortada).not.toContain("animation: none");
  });

  it("mientras baja, la cabecera y la cuenta se ven: solo espera la herramienta", () => {
    vi.useFakeTimers();
    document.body.dataset.vista = "app";
    aplicarMundo("", "?mundo=1");
    document.body.innerHTML = "<header></header><main></main>";
    const seVe = (que: string): string => getComputedStyle(document.querySelector(que) as Element).visibility;
    expect([seVe("header"), seVe("main")]).toEqual(["visible", "hidden"]);
    // Al entrar a un stand, hasta que baja lo suyo, igual.
    document.body.dataset.mundoListo = "1";
    expect(seVe("main")).toBe("visible");
    document.body.setAttribute("data-mundo-viene", "");
    expect([seVe("header"), seVe("main")]).toEqual(["visible", "hidden"]);
    document.body.removeAttribute("data-mundo-viene");
    delete document.body.dataset.mundoListo;
    // Y en su lugar algo dice que ya viene, sin parpadear cuando llega enseguida. No cuelga de `main`: sin sus hojas está transparente.
    // Está desde el primer momento, en la misma hoja: pedido aparte llegaba cuando el mundo ya casi estaba.
    const espera = document.head.querySelector("style")?.textContent ?? "";
    const puntos = ':is(body[data-mundo="1"][data-vista="app"]:not([data-mundo-listo]), body[data-mundo-viene])::before';
    expect(espera).toMatch(/\)::before \{ content: "";[^}]*animation: mundo-viene 1s ease-in-out \.3s infinite backwards;/);
    expect(espera).toContain("@keyframes mundo-viene");
    // Con menos movimiento, o con las animaciones apagadas, aparecen una vez y quedan quietos.
    const quietos = "{ opacity: .5; animation: mundo-esta 1ms .3s backwards; }";
    expect(espera).toContain(`@media (prefers-reduced-motion: reduce) { ${puntos} ${quietos} }`);
    expect(espera).toContain(`html[data-mov="apagado"] ${puntos} ${quietos}`);
    expect(espera).toContain("@keyframes mundo-esta { 0%, 100% { opacity: 0; } }");
    // Con internet lento el mundo tarda más de ocho segundos, y quien ya está en la mesa se queda toda la noche con la cara de antes.
    expect(TOPE_DEL_MUNDO_MS).toBeGreaterThanOrEqual(20_000);
    expect(TOPE_DEL_MUNDO_MS).toBeLessThanOrEqual(30_000);
    vi.advanceTimersByTime(TOPE_DEL_MUNDO_MS);
    expect(seVe("main")).toBe("visible");
  });

  it("mientras baja no se ven el sello de la red de antes ni el pie, y si queda la mesa vuelven", () => {
    vi.useFakeTimers();
    Object.assign(document.body.dataset, { vista: "app", tab: "nuevo" });
    aplicarMundo("", "?mundo=1");
    document.body.innerHTML =
      '<header><div class="bar"><div class="header-lado"><div id="wallet-box" class="auth"><button class="netbadge main"></button><button class="netbadge bad"></button><button class="cuenta-chip hello"></button></div></div></div></header>' +
      '<div id="sin-cuenta-franja"></div><main></main><footer></footer><div id="siguiente"></div>';
    const seVe = (que: string): boolean => getComputedStyle(document.querySelector(que) as Element).display !== "none";
    const DE_ANTES = [".netbadge.main", "footer", "#siguiente", "#sin-cuenta-franja"];
    expect(DE_ANTES.map(seVe)).toEqual([false, false, false, false]);
    // La cuenta sí, y también el aviso de que la billetera está en la otra red: los dos siguen en la cabecera nueva.
    expect([".cuenta-chip", ".netbadge.bad"].map(seVe)).toEqual([true, true]);
    // Lo mismo que esconde la hoja del mundo cuando llega.
    const espera = document.head.querySelector("style")?.textContent ?? "", mundo = readFileSync(join(RAIZ, "src/ui/mundo/mundo.css"), "utf8");
    for (const lista of ["> :is(#siguiente, #sin-cuenta-franja, footer) { display: none !important; }", ".netbadge:not(.bad)) { display: none !important; }"]) {
      expect(mundo).toContain(lista);
      expect(espera).toContain(lista);
    }
    vi.advanceTimersByTime(TOPE_DEL_MUNDO_MS);
    expect(DE_ANTES.map(seVe)).toEqual([true, true, true, true]);
  });

  it("mientras baja no se arma la foto de la mesa, que se bajaba escondida además de la del lugar, y si queda la mesa vuelve", () => {
    vi.useFakeTimers();
    document.body.dataset.vista = "app";
    aplicarMundo("", "?mundo=1");
    document.body.innerHTML = '<main><div class="mesa-vitrina"></div><div class="ficha-escena"></div></main>';
    const arman = (): string[] => [".mesa-vitrina", ".ficha-escena"].map((que) => getComputedStyle(document.querySelector(que) as Element).display);
    expect(arman()).toEqual(["none", "none"]);
    vi.advanceTimersByTime(TOPE_DEL_MUNDO_MS);
    expect(arman()).toEqual(["block", "block"]);
  });

  it("mientras baja, la cabecera ya es la nueva: sin menú ni idioma, y con el logo y la cuenta donde van a quedar", () => {
    vi.useFakeTimers();
    Object.assign(document.body.dataset, { vista: "app", tab: "nuevo" });
    aplicarMundo("", "?mundo=1");
    document.body.innerHTML = '<header><div class="bar"><a class="wordmark"></a><nav class="topnav"></nav><div class="header-lado"><nav class="langs"></nav><div id="wallet-box"></div></div></div></header><main></main>';
    const de = (que: string): CSSStyleDeclaration => getComputedStyle(document.querySelector(que) as Element);
    expect(de("header").position).toBe("fixed");
    expect([de(".topnav").display, de(".langs").display]).toEqual(["none", "none"]);
    expect([de(".header-lado").display, de(".header-lado").marginLeft]).toEqual(["flex", "auto"]);
    expect([de(".wordmark").visibility, de("#wallet-box").visibility]).toEqual(["visible", "visible"]);
    // Lo mismo que pone la hoja del mundo cuando llega: si una cambia, el logo y la cuenta saltan.
    const espera = document.head.querySelector("style")?.textContent ?? "", mundo = readFileSync(join(RAIZ, "src/ui/mundo/mundo.css"), "utf8");
    const barra = /body\[data-mundo-vivo\] header \.bar \{ ([^}]*) \}/.exec(mundo)?.[1] ?? "";
    expect(barra).toContain("padding");
    expect(espera).toContain(barra);
    // Si el mundo no llega y queda la mesa, la cabecera vuelve a la suya.
    vi.advanceTimersByTime(TOPE_DEL_MUNDO_MS);
    expect(de("header").position).not.toBe("fixed");
    expect(de(".topnav").display).not.toBe("none");
  });

  it.each([
    ["de vuelta en la portada, el mundo se arma ya", "portada", "nuevo", true],
    ["en Mis sorteos, también", "app", "historial", true],
    ["mirando la mesa no se cambia la página en la mano, aunque no se haya tocado nada", "app", "nuevo", false],
  ])("si tarda queda la mesa de siempre: %s", async (_, vista, tab, seArma) => {
    vi.useFakeTimers();
    document.body.dataset.vista = "app";
    aplicarMundo("", "?mundo=1");
    document.body.innerHTML = "<main><button></button></main>";
    let avisos = 0;
    const oir = (): void => void avisos++;
    document.addEventListener(SIN_EL_MUNDO, oir);
    vi.advanceTimersByTime(TOPE_DEL_MUNDO_MS);
    expect(document.body.dataset.mundo).toBeUndefined();
    expect(document.body.dataset.ficha).toBe("momentos");
    expect(avisos).toBe(1);
    Object.assign(document.body.dataset, { vista, tab });
    let armados = 0;
    cuandoVaElMundo(() => void armados++);
    expect(armados).toBe(seArma ? 1 : 0);
    expect(document.body.dataset.mundo).toBe(seArma ? "1" : undefined);
    // Quien sale de la mesa encuentra el mundo al volver, y se arma una sola vez.
    for (const t of ["historial", "nuevo", "historial"]) {
      document.body.dataset.tab = t;
      await Promise.resolve();
    }
    expect(armados).toBe(1);
    expect(document.body.dataset.mundo).toBe("1");
    document.removeEventListener(SIN_EL_MUNDO, oir);
  });

  it("si llega a tiempo se arma aunque ya se haya tocado algo, y si no llega queda la mesa", () => {
    vi.useFakeTimers();
    aplicarMundo("", "?mundo=1");
    document.body.dataset.vista = "app";
    document.body.innerHTML = "<main><button></button></main>";
    document.querySelector("button")?.click();
    const armar = vi.fn();
    cuandoVaElMundo(armar);
    expect(armar).toHaveBeenCalledTimes(1);
    quedaLaMesa();
    expect(document.body.dataset.mundo).toBeUndefined();
    expect(document.body.dataset.mundoListo).toBe("1");
  });
});

describe("cuándo baja", () => {
  it("leyendo la portada no baja, y al abrir la herramienta baja una sola vez", async () => {
    document.body.dataset.vista = "portada";
    const bajar = vi.fn(async () => "el mundo");
    const llega = pedirElMundo(bajar, false);
    document.body.dataset.tab = "nuevo";
    await Promise.resolve();
    expect(bajar).not.toHaveBeenCalled();
    document.body.dataset.vista = "app";
    expect(await llega).toBe("el mundo");
    document.body.dataset.vista = "portada";
    await Promise.resolve();
    document.body.dataset.vista = "app";
    await Promise.resolve();
    adelantarElMundo();
    expect(bajar).toHaveBeenCalledTimes(1);
  });

  it("quien entra directo lo pide ya, y quien se acerca al botón de sortear, un momento antes", async () => {
    const directo = vi.fn(async () => 1);
    void pedirElMundo(directo, true);
    expect(directo).toHaveBeenCalledTimes(1);
    const cerca = vi.fn(async () => 2);
    const llega = pedirElMundo(cerca, false);
    adelantarElMundo();
    expect(cerca).toHaveBeenCalledTimes(1);
    document.body.dataset.vista = "app";
    expect(await llega).toBe(2);
    expect(cerca).toHaveBeenCalledTimes(1);
  });

  it("si llega tarde y se arma cuando la persona sale de la mesa, recién ahí se pide la pantalla del show", async () => {
    vi.useFakeTimers();
    aplicarMundo("1", "");
    document.body.dataset.vista = "app";
    document.body.dataset.tab = "nuevo";
    await vi.advanceTimersByTimeAsync(TOPE_DEL_MUNDO_MS + 1);
    const conElMundo: (string | undefined)[] = [];
    cuandoVaElMundo(() => conElMundo.push(document.body.dataset.mundo));
    expect(conElMundo).toEqual([]);
    document.body.dataset.tab = "historial";
    await vi.advanceTimersByTimeAsync(1);
    // Con la bandera puesta: antes de eso, pedir la pantalla del show no hace nada.
    expect(conElMundo).toEqual(["1"]);
    const main = readFileSync(join(RAIZ, "src/main.ts"), "utf8");
    expect(main).toMatch(/cuandoVaElMundo\(\(\) => \{\s+m\.montarMundo\([^\n]+\n(?:\s*\/\/[^\n]*\n)*\s+void precargarElShow\(\);/);
    vi.useRealTimers();
  });

  it("quien mira desde su celular no abre la herramienta: baja la pantalla del show sin el mundo", () => {
    const main = readFileSync(join(RAIZ, "src/main.ts"), "utf8");
    expect(main).toContain("if (/^#(juntos|espectador|participante)=/.test(location.hash)) void precargarElShow();");
    for (const f of ["juntos", "espectador", "participante"]) expect(main, f).toContain(`location.hash.startsWith("#${f}=")`);
  });

  it("lo que se suma al sellar se pide a la vez que el lugar, no lo frena, y si falla el lugar llega igual", async () => {
    let llega = (_: string): void => undefined;
    const bajar = vi.fn(() => Promise.reject(new Error("sin red"))), viene = conLoDeAlSellar(new Promise<string>((r) => (llega = r)), bajar);
    expect(bajar).toHaveBeenCalledTimes(1);
    llega("el mundo");
    expect(await viene).toBe("el mundo");
    expect(await conLoDeAlSellar(Promise.resolve("el mundo"), () => new Promise(() => undefined))).toBe("el mundo");
  });

  it("si no se pudo bajar, lo dice", async () => {
    await expect(pedirElMundo(() => Promise.reject(new Error("sin red")), true)).rejects.toThrow("sin red");
  });
});

describe("sin la bandera, no baja nada del mundo", () => {
  it("lo que viaja con la herramienta es la pregunta y lo que se ve mientras baja el mundo, que no pide nada más", () => {
    expect(readFileSync(join(RAIZ, "src/ui/mundo/bandera.ts"), "utf8")).not.toMatch(/\bimport\(/);
  });

  it.each(["src/main.ts", "src/herramienta-estilos.ts", "src/participar.ts", "src/evento.ts", "src/verify.ts"])("%s no lo importa de una", (entrada) => {
    // Lo único que viaja con la herramienta es la pregunta: ¿está prendida?
    expect(loQueBaja(entrada).filter((f) => DEL_MUNDO.test(f))).toEqual(entrada === "src/main.ts" ? ["src/ui/mundo/bandera.ts"] : []);
  });

  it("la herramienta lo pide aparte, y solo con la bandera", () => {
    const main = readFileSync(join(RAIZ, "src/main.ts"), "utf8");
    expect(main.split('import("./ui/mundo/mundo")')).toHaveLength(2);
    expect(main).toContain('const elMundo = conMundo ? pedirElMundo(() => conLoDeLaChica(conLoDeAlSellar(import("./ui/mundo/mundo"), () => import("./ui/mundo/al-sellar")), () => import("./ui/mundo/despues-chica.css")), entraDirecto(location.search, location.hash)) : null;');
    expect(main).toContain("adelantarLaCarga(undefined, adelantarElMundo)");
    // Tarde y con la mesa a la vista, espera a que la persona salga de ella.
    expect(main).toMatch(/cuandoVaElMundo\(\(\) => \{\s+m\.montarMundo\(/);
    expect(loQueBaja("src/ui/mundo/bandera.ts")).toEqual(["src/ui/mundo/bandera.ts", "src/carga-opcional.ts", "src/carga-con-salida.ts"]);
  });

  it("y con la bandera llega entero, con sus dibujos y sus hojas", () => {
    const baja = loQueBaja("src/ui/mundo/mundo.ts");
    for (const f of ["src/ui/mundo/mundo.css", "src/ui/mundo/ventanas.css", "src/premios-vivos/premios-vivos.css", "src/premios-vivos/svg.ts", "src/personajes/svg.ts"]) expect(baja, f).toContain(f);
  });
});
