// El vigía de la carga (`src/vigia-de-carga.js`), el guion en línea que cuida la página cuando un archivo no baja. Acá corre
// el texto exacto que viaja, en una página de mentira: los archivos llegan, fallan o quedan colgados cuando la prueba lo dice.
// Lo que solo se ve pintado (que la página cruda no aparece ni un cuadro) se mira en un navegador.
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { JSDOM } from "jsdom";
import { describe, expect, it } from "vitest";
import { directivas, hashDeGuion, leerVercel, todasLasPoliticas } from "./politica-de-guiones.mjs";
import { conVigia, PAGINAS_DE_LECTURA, textoDelVigia } from "./vigia-de-carga.mjs";

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const HOJAS = ["menu", "logo", "index"];

/** Una página armada como las del sitio: la entrada, dos trozos y tres hojas, con la portada y la herramienta adentro. */
const PAGINA = `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>x</title>
  <script type="module" crossorigin src="/assets/index.js"></script>
  <link rel="modulepreload" crossorigin href="/assets/i18n.js">
  ${HOJAS.map((h) => `<link rel="stylesheet" crossorigin href="/assets/${h}.css">`).join("\n  ")}
</head><body><main><h1 class="portada-only">Portada</h1><section class="app-only">Herramienta</section></main></body></html>`;

const unTurno = () => new Promise((listo) => setTimeout(listo, 0));

/** Abre la página con el vigía. `red` dice qué contesta cada pedido de `fetch`; `segundos` hace correr el reloj de la red quieta. */
async function abrir({ antes = () => {}, url = "https://tinkazo.app/", pagina = "/index.html", html = PAGINA, idioma = "es-BO", guardado = null, pestana = null, oscuro = false, mide = true, red = () => new Promise(() => {}) } = {}) {
  const pedidos = [];
  const cuadros = [];
  let reloj = null;
  let alAvanzar = null;
  let recargas = 0;
  const dom = new JSDOM(conVigia(html, pagina), {
    url,
    runScripts: "dangerously",
    beforeParse(w) {
      antes(w);
      Object.defineProperty(w.navigator, "language", { value: idioma });
      if (guardado) w.localStorage.setItem("tinkazo.lang", guardado);
      if (pestana) w.sessionStorage.setItem("tinkazo.lang", pestana);
      w.matchMedia = () => ({ matches: oscuro });
      w.requestAnimationFrame = (f) => cuadros.push(f);
      w.setInterval = (f) => {
        reloj = f;
        return 7;
      };
      w.clearInterval = (n) => {
        if (n === 7) reloj = null;
      };
      w.PerformanceObserver = class {
        constructor(f) {
          alAvanzar = f;
        }
        observe() {
          // Un navegador viejo, o uno que no sabe mirar la red.
          if (!mide) throw new TypeError("resource");
        }
        disconnect() {
          alAvanzar = null;
        }
      };
      // Las respuestas de verdad, para leer un cuerpo que llega de a trozos.
      w.Response = Response;
      w.TransformStream = TransformStream;
      w.fetch = (u, opciones = {}) => {
        pedidos.push(`${opciones.cache} ${u.replace("https://tinkazo.app", "")}`);
        return red(u.replace("https://tinkazo.app", ""), opciones.cache);
      };
    },
  });
  const w = dom.window;
  const d = w.document;
  // Recargar no existe acá: jsdom avisa por la consola virtual que no navega, y con eso alcanza para contarla.
  dom.virtualConsole.on("jsdomError", (e) => {
    if (/navigation/i.test(e.message)) recargas++;
  });
  const de = (nombre) => d.querySelector(`link[rel=stylesheet][href*="${nombre}"], script[src*="${nombre}"]`);
  await unTurno();
  const pagina_ = {
    w,
    d,
    pedidos,
    recargas: () => recargas,
    de,
    llega: async (...nombres) => {
      for (const n of nombres) {
        alAvanzar?.();
        de(n).dispatchEvent(new w.Event("load"));
      }
      await unTurno();
    },
    falla: async (n) => {
      de(n).dispatchEvent(new w.Event("error"));
      await unTurno();
      await unTurno();
    },
    segundos: async (n) => {
      for (let i = 0; i < n; i++) reloj?.();
      await unTurno();
    },
    avanza: () => alAvanzar?.(),
    apagado: () => reloj === null && alAvanzar === null,
    cuadro: () => cuadros.splice(0).forEach((f) => f()),
    carga: () => d.documentElement.dataset.carga,
    aviso: () => d.getElementById("aviso-carga"),
  };
  return pagina_;
}

const css = (texto) => Promise.resolve({ ok: true, headers: new Map([["content-type", "text/css"]]), text: () => Promise.resolve(texto) });
/** Una hoja que baja de a poco: cada `trozo()` llega con la red, y `fin()` la termina. */
function goteo() {
  let canal;
  const cuerpo = new ReadableStream({ start: (c) => (canal = c) });
  const bytes = new TextEncoder();
  return {
    respuesta: () => Promise.resolve(new Response(cuerpo, { headers: { "content-type": "text/css" } })),
    trozo: (t = ".z{}") => canal.enqueue(bytes.encode(t)),
    fin: () => canal.close(),
  };
}
const muchosTurnos = async () => {
  for (let i = 0; i < 6; i++) await unTurno();
};
const no = () => Promise.resolve({ ok: false, headers: new Map([["content-type", "text/html"]]), text: () => Promise.resolve("<h1>404</h1>") });

describe("el vigía de la carga", () => {
  it("completa Object.hasOwn antes del módulo, sin reemplazar el nativo", async () => {
    const { w } = await abrir({ antes: (w) => delete w.Object.hasOwn });
    const obj = Object.create(null);
    obj.hasOwnProperty = null;
    expect(w.Object.hasOwn(obj, "hasOwnProperty")).toBe(true);
    expect(w.Object.hasOwn({}, "toString")).toBe(false);
    expect(w.Object.keys(w.Object)).not.toContain("hasOwn");
    let original;
    const nativo = await abrir({ antes: (w) => { original = w.Object.hasOwn; } });
    expect(nativo.w.Object.hasOwn).toBe(original);
  });

  function errorDeGuion(w, mensaje) {
    w.dispatchEvent(new w.ErrorEvent("error", {
      filename: "https://tinkazo.app/assets/sha2.js",
      error: new w.TypeError(mensaje),
    }));
  }

  it.each([["es", "Actualizá tu navegador para abrir esta página."], ["en", "Update your browser to open this page."]])(
    "si el módulo bajó y le falta un método al navegador, no ofrece recargar (%s)", async (idioma, texto) => {
      const p = await abrir({ idioma });
      await p.llega("menu.css", "logo.css", "index.css");
      await p.segundos(25);
      expect(p.aviso().querySelector("button")).not.toBeNull();
      delete p.w.AbortSignal.timeout;
      errorDeGuion(p.w, "AbortSignal.timeout is not a function");
      await p.llega("index.js");
      expect(p.aviso().textContent).toBe(texto);
      expect(p.aviso().querySelector("button")).toBeNull();
      expect(p.carga()).toBe("tapada");
    },
  );

  it.each(["no bajó", "error propio", "método presente"])("conserva Recargar: %s", async (caso) => {
    const p = await abrir();
    delete p.w.AbortSignal.timeout;
    if (caso === "no bajó") await p.falla("index.js");
    else {
      errorDeGuion(p.w, caso === "error propio" ? "app.iniciar is not a function" : "Object.hasOwn is not a function");
      await p.llega("index.js");
    }
    expect(p.aviso().querySelector("p").textContent).toBe("La página no terminó de cargar.");
    expect(p.aviso().querySelector("button").textContent).toBe("Recargar");
  });

  it("va antes del primer archivo de la página, con su hash en cada política", () => {
    const html = conVigia(PAGINA, "/index.html");
    const vigia = html.indexOf(textoDelVigia());
    expect(vigia).toBeGreaterThan(0);
    for (const archivo of ['type="module"', 'rel="stylesheet"', 'rel="modulepreload"']) expect(html.indexOf(archivo), archivo).toBeGreaterThan(vigia);
    // Justo antes del primero, y el resto de la página sin tocar.
    expect(html.slice(vigia + textoDelVigia().length).trimStart().startsWith('</script>\n  <script type="module"')).toBe(true);
    expect(html.replace(/\s+/g, "").length).toBe(PAGINA.replace(/\s+/g, "").length + `<script>${textoDelVigia()}</script>`.replace(/\s+/g, "").length);
    const hash = hashDeGuion(textoDelVigia());
    for (const { source, politica } of todasLasPoliticas(leerVercel(resolve(raiz, "vercel.json")))) {
      expect(directivas(politica).get("script-src"), `${source}: si cambió src/vigia-de-carga.js, este es el hash nuevo para vercel.json`).toContain(hash);
    }
  });

  it("el texto que viaja no trae comentarios, retornos de Windows ni el cierre de un guion", () => {
    expect(textoDelVigia()).not.toMatch(/\r|<\/script|^\s*\/[/*]|^\s*\*/m);
    expect(new TextEncoder().encode(textoDelVigia()).length).toBeLessThan(7500);
  });

  it("la página del celular de quien participa queda como estaba, y las de lectura se leen aunque falte su JavaScript", () => {
    expect(conVigia(PAGINA, "/participar.html")).toBe(PAGINA);
    expect(PAGINAS_DE_LECTURA).toContain("juegos");
    expect(conVigia(PAGINA, "/juegos.html")).toContain("<script data-lectura>");
    expect(conVigia(PAGINA, "/verificar.html")).not.toContain("data-lectura");
  });

  it("en una carga normal el cuerpo espera a sus hojas, aparece en el primer cuadro y no queda nada corriendo", async () => {
    const p = await abrir();
    expect(p.carga()).toBe("espera");
    await p.llega("menu", "logo");
    p.cuadro();
    expect(p.carga()).toBe("espera");
    await p.llega("index.css");
    expect(p.carga()).toBeUndefined();
    expect(p.apagado()).toBe(false);
    p.d.body.dataset.vista = "portada";
    await p.llega("index.js");
    expect(p.apagado()).toBe(true);
    expect(p.aviso()).toBeNull();
    expect(p.pedidos).toEqual([]);
  });

  it("una hoja que falla se pide una vez más y entra en su lugar, sin aviso", async () => {
    const p = await abrir({ red: () => css(".x{color:red}") });
    await p.llega("logo", "index.css");
    await p.falla("menu");
    expect(p.pedidos).toEqual(["reload /assets/menu.css"]);
    expect(p.carga()).toBeUndefined();
    expect(p.aviso()).toBeNull();
    const orden = [...p.d.head.querySelectorAll("link[rel=stylesheet], style")].map((e) => e.getAttribute("href") ?? e.textContent.slice(0, 12));
    expect(orden.slice(-4)).toEqual(["/assets/menu.css", ".x{color:red}".slice(0, 12), "/assets/logo.css", "/assets/index.css"]);
  });

  it("si la hoja tampoco llega la segunda vez, el aviso sale en el acto y el cuerpo no se ve", async () => {
    const p = await abrir({ red: no });
    await p.llega("menu", "logo", "index.js");
    await p.falla("index.css");
    expect(p.pedidos).toHaveLength(1);
    expect(p.carga()).toBe("cruda");
    expect(p.aviso()?.textContent).toBe("La página no terminó de cargar.Recargar");
    expect(p.aviso()?.parentElement).toBe(p.d.documentElement);
  });

  it("ocho hojas en camino no se vuelven a pedir en bloque aunque ninguna termine en los primeros segundos", async () => {
    const nombres = Array.from({ length: 8 }, (_, i) => `hoja-${i}.css`);
    const hojas = nombres.map((n) => `<link rel="stylesheet" href="/assets/${n}">`).join("");
    const p = await abrir({ html: PAGINA.replace(/<link rel="stylesheet"[^>]+>/g, "").replace("</head>", hojas + "</head>") });
    await p.segundos(9);
    expect(p.pedidos).toEqual([]);
    await p.segundos(5);
    expect(p.aviso()).toBeNull();
    for (const nombre of nombres) expect(p.de(nombre).hasAttribute("disabled")).toBe(false);
    await p.llega(...nombres);
    p.d.body.dataset.vista = "portada";
    await p.llega("index.js");
    expect(p.pedidos).toEqual([]);
    expect(p.apagado()).toBe(true);
  });

  it("si se atascan varias hojas, ofrece Recargar sin duplicarlas ni esperar para siempre", async () => {
    const p = await abrir();
    await p.segundos(24);
    expect(p.aviso()).toBeNull();
    await p.segundos(1);
    expect(p.aviso().querySelector("button").textContent).toBe("Recargar");
    expect(p.carga()).toBe("cruda");
    expect(p.de("menu").hasAttribute("disabled")).toBe(true);
    expect(p.pedidos).toEqual([]);
  });

  it("cuando solo queda una hoja, espera seis segundos desde el último avance", async () => {
    const p = await abrir();
    await p.segundos(9);
    await p.llega("menu", "logo");
    await p.segundos(5);
    expect(p.pedidos).toEqual([]);
    await p.segundos(1);
    expect(p.pedidos).toEqual(["reload /assets/index.css"]);
  });

  it("un error explícito se atiende sin esperar a las demás hojas", async () => {
    const p = await abrir();
    await p.falla("logo");
    await p.segundos(9);
    expect(p.pedidos).toEqual(["reload /assets/logo.css"]);
  });

  it("una hoja colgada se vuelve a pedir con la red quieta, y con la segunda puesta la primera deja de frenar", async () => {
    let contesta;
    const p = await abrir({ red: () => new Promise((r) => (contesta = r)) });
    await p.llega("menu", "logo");
    await p.segundos(5);
    expect(p.pedidos).toEqual([]);
    await p.segundos(1);
    expect(p.pedidos).toEqual(["reload /assets/index.css"]);
    contesta(await css(".y{}"));
    await unTurno();
    await unTurno();
    expect(p.carga()).toBeUndefined();
    expect(p.aviso()).toBeNull();
    expect(p.de("index.css").hasAttribute("disabled")).toBe(true);
  });

  it("colgada las dos veces, sale el aviso y la hoja suelta la página para que se vea", async () => {
    const p = await abrir();
    await p.llega("menu", "logo");
    await p.segundos(11);
    expect(p.aviso()).toBeNull();
    await p.segundos(1);
    expect(p.aviso()).not.toBeNull();
    expect(p.carga()).toBe("cruda");
    expect(p.de("index.css").hasAttribute("disabled")).toBe(true);
    expect(p.pedidos).toHaveLength(1);
  });

  it("un módulo que falla saca el aviso en el acto, sin pedirlo de nuevo, y tapa la portada sin vida", async () => {
    const p = await abrir();
    await p.llega(...HOJAS.map((h) => `${h}.css`));
    await p.falla("index.js");
    expect(p.pedidos).toEqual([]);
    expect(p.carga()).toBe("tapada");
    expect(p.aviso()?.className).toBe("");
    expect(p.d.body.inert).toBe(true);
  });

  it("una red lenta que avanza no lo despierta; quieta, sí, y si al final llega todo el aviso se va solo", async () => {
    const p = await abrir();
    await p.llega(...HOJAS.map((h) => `${h}.css`));
    for (let i = 0; i < 5; i++) {
      await p.segundos(11);
      p.avanza();
    }
    expect(p.aviso()).toBeNull();
    await p.segundos(25);
    expect(p.aviso()).not.toBeNull();
    let medidas = 0;
    p.w.addEventListener("resize", () => medidas++);
    p.d.body.dataset.vista = "app";
    await p.llega("index.js");
    expect(p.aviso()).toBeNull();
    expect(p.carga()).toBeUndefined();
    expect(p.d.body.inert).toBe(false);
    expect(medidas).toBe(1);
    expect(p.apagado()).toBe(true);
  });

  it("con la página a la vista, un archivo que tarda sin fallar es una tarjeta abajo, más tarde, y no tapa nada", async () => {
    // Un trozo grande de JavaScript que baja despacio no cuenta como avance hasta que termina.
    const p = await abrir();
    await p.llega(...HOJAS.map((h) => `${h}.css`));
    await p.segundos(24);
    expect(p.aviso()).toBeNull();
    expect(p.pedidos).toEqual([]);
    await p.segundos(1);
    expect(p.aviso()?.className).toBe("abajo");
    expect(p.d.body.inert).toBe(false);
    expect(p.carga()).toBeUndefined();
    // Si después algo falla de verdad, ahí sí tapa la portada sin vida.
    await p.falla("index.js");
    expect(p.aviso()?.className).toBe("");
    expect(p.d.body.inert).toBe(true);
  });

  it("una hoja que todavía baja cuenta como red que avanza: no avisa ni se corta la primera", async () => {
    const g = goteo();
    const p = await abrir({ red: g.respuesta });
    await p.llega("menu", "logo");
    await p.segundos(6);
    expect(p.pedidos).toEqual(["reload /assets/index.css"]);
    for (let i = 0; i < 6; i++) {
      await p.segundos(5);
      g.trozo();
      await muchosTurnos();
    }
    expect(p.aviso()).toBeNull();
    expect(p.de("index.css").hasAttribute("disabled")).toBe(false);
    g.fin();
    await muchosTurnos();
    expect(p.carga()).toBeUndefined();
    expect(p.aviso()).toBeNull();
    expect(p.de("index.css").hasAttribute("disabled")).toBe(true);
  });

  it("si el navegador no sabe mirar la red, no avisa por tiempo, y un fallo sí avisa", async () => {
    const p = await abrir({ mide: false });
    await p.llega(...HOJAS.map((h) => `${h}.css`));
    await p.segundos(60);
    expect(p.aviso()).toBeNull();
    await p.falla("index.js");
    expect(p.aviso()).not.toBeNull();
  });

  it("en una página de lectura, un módulo que falla no corta la hoja que todavía baja", async () => {
    const html = PAGINA.replace(' class="app-only"', "");
    const p = await abrir({ html, pagina: "/juegos.html" });
    await p.llega("menu", "logo");
    await p.falla("index.js");
    expect(p.de("index.css").hasAttribute("disabled")).toBe(false);
    await p.llega("index.css");
    expect(p.aviso()?.className).toBe("abajo");
    expect(p.carga()).toBeUndefined();
  });

  it("si la herramienta corre pero se corta antes de elegir qué mostrar, también avisa", async () => {
    const p = await abrir();
    await p.llega(...HOJAS.map((h) => `${h}.css`), "index.js");
    expect(p.aviso()).not.toBeNull();
  });

  it("en una página de lectura el aviso va abajo y deja leer; sin sus estilos, tapa todo", async () => {
    const html = PAGINA.replace(' class="app-only"', "");
    const p = await abrir({ html, pagina: "/juegos.html" });
    await p.llega(...HOJAS.map((h) => `${h}.css`));
    await p.falla("index.js");
    expect(p.aviso()?.className).toBe("abajo");
    expect(p.d.body.inert).toBe(false);
    expect(p.carga()).toBeUndefined();
    const q = await abrir({ html, pagina: "/juegos.html", red: no });
    await q.falla("menu");
    expect(q.aviso()?.className).toBe("");
    expect(q.carga()).toBe("cruda");
  });

  it("una hoja o un módulo que agrega después la herramienta no es asunto suyo", async () => {
    const p = await abrir({ red: no });
    await p.llega(...HOJAS.map((h) => `${h}.css`));
    const otra = p.d.createElement("link");
    otra.rel = "stylesheet";
    otra.href = "/assets/despues.css";
    p.d.head.append(otra);
    await p.falla("despues");
    expect(p.pedidos).toEqual([]);
    expect(p.aviso()).toBeNull();
  });

  it("habla en el idioma de la dirección, del guardado o del navegador, y en el tema pedido", async () => {
    const dice = async (op) => {
      const p = await abrir(op);
      await p.falla("index.js");
      return [p.aviso()?.lang, p.aviso()?.querySelector("button")?.textContent, p.d.documentElement.dataset.theme, p.d.head.querySelector("style")?.textContent.includes("#171126")];
    };
    expect(await dice({ url: "https://tinkazo.app/?lang=en&theme=dark", guardado: "es" })).toEqual(["en", "Reload", "dark", true]);
    expect(await dice({ url: "https://tinkazo.app/?theme=light", guardado: "en", oscuro: true })).toEqual(["en", "Reload", "light", false]);
    // El idioma con que se entró a la pestaña le gana al del navegador, y lo elegido a los dos, como en `idiomaPreferido`.
    expect(await dice({ pestana: "en" })).toEqual(["en", "Reload", undefined, false]);
    expect(await dice({ pestana: "en", guardado: "es" })).toEqual(["es", "Recargar", undefined, false]);
    // Quien eligió portugués lee estas páginas en español.
    expect(await dice({ pestana: "en", guardado: "pt", idioma: "en-US" })).toEqual(["es", "Recargar", undefined, false]);
    expect(await dice({ idioma: "en-US", oscuro: true })).toEqual(["en", "Reload", undefined, true]);
    expect(await dice({ idioma: "pt-BR" })).toEqual(["es", "Recargar", undefined, false]);
  });

  it("quien llega directo a la herramienta no ve pasar la portada", async () => {
    const directo = async (resto) => (await abrir({ url: `https://tinkazo.app/${resto}` })).d.documentElement.hasAttribute("data-directo");
    for (const r of ["#sortear", "#mis-sorteos", "#ta", "#como-se-usa", "?demo=race", "?pose=1", "?instant=1", "?equipos", "?modo=turnos", "?modo=Varias", "?modo=amigo"]) expect(await directo(r), r).toBe(true);
    for (const r of ["", "#confiar", "#portada", "?lang=en", "?modo=otro"]) expect(await directo(r), r).toBe(false);
    // Otras páginas también llevan `?demo=`, y ahí no hay herramienta que esperar: lo suyo y su pie se leen desde el principio.
    for (const r of ["verificar.html?demo=1", "verificar?demo=1", "crear-campana.html?demo=1", "crear-campana?demo=1"]) expect(await directo(r), r).toBe(false);
    for (const r of ["index.html?demo=race", "en/?demo=race"]) expect(await directo(r), r).toBe(true);
    // Las mismas direcciones que abren la herramienta en `initVistas`.
    const main = readFileSync(resolve(raiz, "src/main.ts"), "utf8");
    expect(main).toContain('const deApp = ["demo", "pose", "instant", "equipos"].some((k) => params.has(k)) || abreLaHerramienta();');
    expect(readFileSync(resolve(raiz, "src/modos/bandera.ts"), "utf8")).toContain('const MODES: readonly ModeName[] = ["turnos", "varias", "amigo"];');
  });

  it("quien llega directo ve tres cuadraditos que laten en el medio y la palabra abajo, quietos para quien pide menos movimiento", async () => {
    const espera = "[data-directo] body:not([data-vista])";
    const { d } = await abrir({ url: "https://tinkazo.app/#sortear" });
    expect(d.head.querySelector("style").textContent).toContain(`${espera}::after{content:"Cargando..."}`);
    const { d: en } = await abrir({ url: "https://tinkazo.app/?lang=en#sortear" });
    expect(en.head.querySelector("style").textContent).toContain(`${espera}::after{content:"Loading..."}`);
    // Los cuadraditos van en la hoja de la página, que ya bajó cuando el cuerpo se ve: el guion en línea no carga con ellos.
    const hoja = readFileSync(resolve(raiz, "src/styles.css"), "utf8");
    expect(hoja).toMatch(/\[data-directo\] body:not\(\[data-vista\]\)::before \{ content: "";[^}]*box-shadow: -28px 0, 28px 0;[^}]*animation: mundo-viene/);
    expect(hoja).toMatch(/@media \(prefers-reduced-motion: reduce\) \{ \[data-directo\] body:not\(\[data-vista\]\)::before \{ animation: none; opacity: \.5; \} \}/);
  });

  /** La portada con sus hojas puestas y el código todavía bajando: se ve y se toca, y nadie más escucha. */
  const portadaSinCodigo = async (op) => {
    const botones =
      '<span id="toque-aviso" role="status"></span><a id="entrar" href="#sortear" data-cta-entrar><b>Entrar</b></a><button id="uno" data-entrar-ensayo><span>Probar con un ejemplo</span></button><button id="dos" data-entrar-ensayo>Otro</button><a id="otro" href="#confiar"><b>Por qué es justo</b></a><p id="nada">Texto</p>';
    const p = await abrir({ html: PAGINA.replace("</h1>", `</h1>${botones}`), ...op });
    await p.llega(...HOJAS.map((h) => `${h}.css`));
    // Dice si el navegador sigue con lo suyo: un enlace que se va, por ejemplo.
    const tocar = (q) => p.d.querySelector(q).dispatchEvent(new p.w.MouseEvent("click", { bubbles: true, cancelable: true }));
    const voz = p.d.getElementById("toque-aviso");
    return { ...p, tocar, voz, tocados: () => [...p.d.querySelectorAll("[data-tocado]")].map((b) => b.id) };
  };

  it("un toque en Probar con un ejemplo antes de que baje el código queda guardado en el botón, en el acto y una sola vez", async () => {
    const p = await portadaSinCodigo();
    expect(p.tocados()).toEqual([]);
    p.tocar("#uno span");
    expect(p.tocados()).toEqual(["uno"]);
    p.tocar("#uno");
    expect(p.tocados()).toEqual(["uno"]);
    p.tocar("#dos");
    expect(p.tocados()).toEqual(["dos"]);
    // Tocar donde no hay nada no es hacer otra cosa.
    p.tocar("#nada");
    expect(p.tocados()).toEqual(["dos"]);
    // Con la página armada, el vigía ya no guarda: del toque se ocupa ella, también si todavía falta que el vigía se apague.
    p.d.body.dataset.vista = "portada";
    p.d.querySelector("#dos").removeAttribute("data-tocado");
    p.tocar("#uno");
    expect(p.tocar("#entrar b")).toBe(true);
    expect(p.tocados()).toEqual([]);
    await p.llega("index.js");
    p.tocar("#uno");
    expect(p.tocados()).toEqual([]);
  });

  it("un toque temprano en Entrar se guarda igual y no se va a la herramienta: primero se entra", async () => {
    const p = await portadaSinCodigo();
    expect(p.tocar("#entrar b")).toBe(false);
    expect(p.tocados()).toEqual(["entrar"]);
    // Los demás enlaces andan como siempre, y lo olvidan.
    expect(p.tocar("#otro b")).toBe(true);
    expect(p.tocados()).toEqual([]);
  });

  it("el toque guardado se dice a los lectores de pantalla, en el idioma de la persona, y se calla al olvidarse", async () => {
    const p = await portadaSinCodigo();
    expect(p.voz.textContent).toBe("");
    p.tocar("#uno");
    expect([p.voz.lang, p.voz.textContent]).toEqual(["es", "Cargando..."]);
    p.tocar("#otro");
    expect(p.voz.textContent).toBe("");
    const en = await portadaSinCodigo({ idioma: "en-US" });
    en.tocar("#entrar");
    expect([en.voz.lang, en.voz.textContent]).toEqual(["en", "Loading..."]);
    // La región está en la página desde el principio, también en la portada: una que aparece con su texto no siempre se lee.
    expect(readFileSync(resolve(raiz, "index.html"), "utf8")).toContain('<span class="sr-only" id="toque-aviso" role="status"></span>');
  });

  it("la ruedita de los dos botones no gira para quien pide menos movimiento", () => {
    const hoja = readFileSync(resolve(raiz, "src/styles.css"), "utf8").replaceAll("\r\n", "\n");
    const quienes = '.cta-entrar:is([aria-busy="true"], [data-tocado]) .cta-t::before, [data-entrar-ensayo][data-tocado]::before {';
    // Las dos reglas pesan lo mismo: gana la que va después.
    const gira = hoja.indexOf(`  ${quienes}\n`);
    const quieta = hoja.indexOf(`@media (prefers-reduced-motion: reduce) { ${quienes} animation: none; } }`);
    expect(gira).toBeGreaterThan(0);
    expect(quieta).toBeGreaterThan(gira);
  });

  it("si después hizo otra cosa, o un archivo falló, el toque guardado se olvida. Que tarde no lo olvida", async () => {
    const p = await portadaSinCodigo();
    p.tocar("#uno");
    p.w.dispatchEvent(new p.w.Event("hashchange"));
    expect(p.tocados()).toEqual([]);
    // La tarjeta de abajo solo dice que tarda y deja la portada a la vista: el toque sigue en pie, y uno nuevo también se guarda.
    p.tocar("#uno");
    await p.segundos(25);
    expect(p.aviso()?.className).toBe("abajo");
    expect(p.tocados()).toEqual(["uno"]);
    expect(p.tocar("#entrar")).toBe(false);
    await p.segundos(5);
    expect(p.tocados()).toEqual(["entrar"]);
    // Un archivo que falla lo suelta en el acto, con la tarjeta puesta o sin ella.
    await p.falla("index.js");
    expect(p.aviso()?.className).toBe("");
    expect(p.tocados()).toEqual([]);
    expect(p.voz.textContent).toBe("");
    const q = await portadaSinCodigo();
    q.tocar("#uno");
    await q.falla("index.js");
    expect(q.tocados()).toEqual([]);
  });

  it("Recargar limpia de la caché los archivos que quedaron guardados con error, y recién ahí recarga, una sola vez", async () => {
    const p = await abrir({
      red: (u, cache) => {
        if (cache === "only-if-cached") return u.includes("i18n") ? no() : u.includes("index.js") ? Promise.reject(new TypeError("no está")) : css("");
        return css("");
      },
    });
    await p.llega(...HOJAS.map((h) => `${h}.css`));
    p.w.sessionStorage.setItem("tinkazo.borrador", "Ana");
    await p.falla("index.js");
    const boton = p.aviso().querySelector("button");
    expect(p.recargas()).toBe(0);
    boton.click();
    boton.click();
    expect(boton.disabled).toBe(true);
    await unTurno();
    await unTurno();
    expect(p.pedidos.filter((x) => x.startsWith("reload"))).toEqual(["reload /assets/i18n.js"]);
    expect(p.pedidos.filter((x) => x.startsWith("only-if-cached"))).toHaveLength(5);
    expect(p.recargas()).toBe(1);
    expect(p.w.sessionStorage.getItem("tinkazo.borrador")).toBe("Ana");
  });
});
