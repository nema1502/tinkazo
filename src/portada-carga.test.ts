// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const h = vi.hoisted(() => ({ avisarError: vi.fn(), recargarUnaVez: vi.fn<(antes: () => void) => Promise<boolean>>() }));
vi.mock("./errores/aviso", () => ({ avisarError: h.avisarError }));
vi.mock("./cura-de-la-carga", async (real) => ({ ...(await real<typeof import("./cura-de-la-carga")>()), recargarUnaVez: h.recargarUnaVez }));
import { alAbrir, esperarHerramienta, laDireccionLaPide, necesitaHerramienta, POR_DETRAS_MS, vaALaHerramienta, type Esperar } from "./portada-carga";

const nunca = () => new Promise<unknown>(() => {});
const abrirPortada = (op: Partial<Esperar> = {}) => esperarHerramienta({ abrir: nunca, guardada: () => false, prepararIngreso: () => {}, ...op });
/** Las descargas que la portada le encarga al vigía. */
let encargos: Promise<unknown>[] = [];
const anotar = (e: Event): void => void encargos.push((e as CustomEvent<Promise<unknown>>).detail);
const vista = () => document.body.dataset.vista;
const voz = () => document.getElementById("toque-aviso")!.textContent;
const tocar = (q: string) => document.querySelector<HTMLElement>(q)!.click();
const esperando = () => [...document.querySelectorAll("[data-tocado], [aria-busy]")].map((b) => b.id);

beforeEach(async () => {
  // Lo que la prueba anterior dejó en camino: jsdom cambia la dirección y lo avisa algunos turnos después del toque.
  for (let i = 0; i < 5; i++) await new Promise((listo) => setTimeout(listo));
  vi.stubGlobal("scrollTo", vi.fn());
  h.avisarError.mockClear();
  // Ya se curó una vez, o no hay señal: la descarga que falla es un fallo.
  h.recargarUnaVez.mockReset().mockResolvedValue(false);
  history.replaceState(null, "", "/");
  document.getElementById("aviso-carga")?.remove();
  sessionStorage.clear();
  localStorage.clear();
  localStorage.setItem("tinkazo.lang", "es");
  encargos = [];
  document.addEventListener("tinkazo:baja", anotar);
  delete document.body.dataset.vista;
  document.body.innerHTML = `<header><nav class="topnav"><a id="sortear" href="/#sortear">Sortear</a><a id="mis" href="/#mis-sorteos">Mis sorteos</a>
    <div class="mas"><button id="mas" class="mas-btn">Más</button><div class="mas-lista"><a id="uso" href="/#como-se-usa">Cómo se usa</a></div></div></nav></header><span id="toque-aviso" role="status"></span><div id="wallet-box"><button id="modo" class="netbadge">Oficial</button><button id="cuenta" class="cuenta-chip fuera">Entrar</button></div>
    <a id="entrar" data-cta-entrar href="#sortear">Entrar</a><button id="ejemplo" data-entrar-ensayo>Ejemplo</button><button id="stand" data-entrar-stand>Stand</button>
    <button id="idioma">es</button><a id="justo" href="#confiar">Justo</a><p id="texto">Texto</p>`;
});
afterEach(() => {
  alAbrir.escuchando?.();
  document.removeEventListener("tinkazo:baja", anotar);
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("qué se ve y cuándo baja la herramienta", () => {
  it.each(["/", "/?lang=en&theme=dark", "/?lang=pt#juegos", "/#confiar", "/#portada"])("%s se lee sin herramienta", (url) => {
    history.replaceState(null, "", url);
    expect(necesitaHerramienta()).toBe(false);
    abrirPortada();
    expect(vista()).toBe("portada");
    expect(encargos).toHaveLength(0);
  });

  it.each(["/#sortear", "/?lang=en#mis-sorteos", "/#como-se-usa", "/?juego=wheel#sortear", "/?demo=race", "/?stand&juego=race", "/?modo=turnos", "/#espectador=uno", "/#participante=dos", "/#juntos=tres", "/#premios"])("%s va directo: Cargando a la vista y la herramienta en camino", (url) => {
    history.replaceState(null, "", url);
    expect([vaALaHerramienta(), laDireccionLaPide()]).toEqual([true, true]);
    abrirPortada();
    expect(vista()).toBe("cargando");
    expect(document.body.dataset.esperaDirecta).toBe(url.includes("lang=en") ? "Loading..." : "Cargando...");
    expect(encargos).toHaveLength(1);
  });

  it.each(["/#cupon=cuatro", "/?campana", "/?premio=1", "/?juego=wheel", "/?una-bandera-nueva=1"])("%s la pide enseguida con la portada a la vista", (url) => {
    history.replaceState(null, "", url);
    expect([vaALaHerramienta(), laDireccionLaPide()]).toEqual([false, true]);
    abrirPortada();
    expect(vista()).toBe("portada");
    expect(encargos).toHaveLength(1);
  });

  it("con una sesión guardada la portada se queda a la vista, y la herramienta baja por detrás cuando ella terminó de cargar", () => {
    vi.useFakeTimers();
    const estado = vi.spyOn(document, "readyState", "get").mockReturnValue("interactive");
    const verPortada = vi.fn();
    abrirPortada({ guardada: () => true, verPortada });
    expect(vista()).toBe("portada");
    expect(verPortada).toHaveBeenCalledTimes(1);
    expect(encargos).toHaveLength(0);
    dispatchEvent(new Event("load"));
    expect(encargos).toHaveLength(1);
    alAbrir.escuchando?.();
    // Una foto que no llega no la frena para siempre.
    abrirPortada({ guardada: () => true });
    vi.advanceTimersByTime(POR_DETRAS_MS);
    expect(encargos).toHaveLength(2);
    expect(vista()).toBe("portada");
    estado.mockRestore();
  });

  it.each(["tinkazo.campana.borrador", "tinkazo.campana.org", "tinkazo.juntos", "tinkazo.sello.pendiente"])("con algo pendiente (%s) y sin sesión, baja sin esperar un toque y la portada se ve", (clave) => {
    localStorage.setItem(clave, "{}");
    abrirPortada();
    expect(vista()).toBe("portada");
    expect(encargos).toHaveLength(1);
  });

  it.each([["un cupón guardado", "tinkazo.cupon", "K7M29QXA4HTR"], ["la elección de seguir sin cuenta", "tinkazo.sin-cuenta", "1"]])("con %s, la herramienta baja sola para pintar su franja: las dos son para quien no entró", (_, clave, valor) => {
    sessionStorage.setItem(clave, valor);
    abrirPortada({ guardada: () => false });
    expect(vista()).toBe("portada");
    expect(encargos).toHaveLength(1);
  });

  it.each(["/?lang=en&nocontar=1", "/?lang=en#sortear"])("%s ya eligió una vista y escucha el toque cuando el vigía recibe load, aun sin idioma ni herramienta", (url) => {
    history.replaceState(null, "", url);
    abrirPortada();
    expect(document.documentElement.lang).toBe("en");
    expect(vista()).toBe(location.hash ? "cargando" : "portada");
    tocar("#entrar");
    expect(esperando()).toEqual(["entrar"]);
    expect(encargos).toHaveLength(1);
  });
});

describe("ningún toque se pierde ni queda mudo", () => {
  it.each(["entrar", "ejemplo", "stand", "modo", "cuenta"].flatMap((b) => [["es", "Cargando...", b], ["en", "Loading...", b]]))("en %s dice %s al tocar %s, y la herramienta se pide una sola vez", (lang, mensaje, boton) => {
    history.replaceState(null, "", "/?lang=" + lang);
    abrirPortada();
    tocar("#" + boton);
    tocar("#" + boton);
    expect(esperando()).toEqual([boton]);
    expect(voz()).toBe(mensaje);
    expect(document.getElementById("toque-aviso")!.lang).toBe(lang);
    expect(encargos).toHaveLength(1);
    expect(location.hash).toBe("");
  });

  it("deslizar o tocar un texto no lo olvida, y tocar otro control sí", () => {
    abrirPortada();
    tocar("#ejemplo");
    dispatchEvent(new Event("scroll"));
    tocar("#texto");
    expect([esperando(), voz()]).toEqual([["ejemplo"], "Cargando..."]);
    tocar("#idioma");
    expect([esperando(), voz()]).toEqual([[], ""]);
    tocar("#stand");
    tocar("#justo");
    expect(esperando()).toEqual([]);
  });

  it.each([["sortear", "#sortear", "sortear"], ["mis", "#mis-sorteos", "mis"], ["uso", "#como-se-usa", "mas"], ["uso", "#como-se-usa", "uso"]])("con la portada a la vista, tocar %s (%s) la deja puesta y pone la ruedita en %s", async (enlace, hash, conRuedita) => {
    let llega!: () => void;
    abrirPortada({ abrir: () => new Promise<void>((r) => (llega = r)) });
    // La lista de Más se cierra con el toque: ahí la ruedita va en su botón.
    if (conRuedita === "mas") vi.spyOn(document.getElementById("mas")!, "getClientRects").mockReturnValue([{}] as unknown as DOMRectList);
    tocar("#" + enlace);
    await vi.waitFor(() => expect(encargos).toHaveLength(1));
    expect(location.hash).toBe(hash);
    expect([vista(), document.body.dataset.esperaDirecta, esperando(), voz()]).toEqual(["portada", undefined, [conRuedita], "Cargando..."]);
    expect(scrollTo).not.toHaveBeenCalled();
    // El navegador avisa dos veces por el mismo toque.
    dispatchEvent(new PopStateEvent("popstate"));
    dispatchEvent(new Event("hashchange"));
    expect([vista(), esperando()]).toEqual(["portada", [conRuedita]]);
    // Otro toque en lo mismo, o en un control que no lleva a otra parte, no la apaga.
    tocar("#" + enlace);
    tocar("#idioma");
    expect([esperando(), voz()]).toEqual([[conRuedita], "Cargando..."]);
    llega();
    await vi.waitFor(() => expect(esperando()).toEqual([]));
    expect([voz(), encargos.length]).toEqual(["", 1]);
  });

  it("Atrás la apaga, y tocar Entrar después de Sortear es entrar: la dirección ya no lleva a la herramienta", async () => {
    history.replaceState(null, "", "/?lang=en&theme=dark");
    abrirPortada();
    const sortear = async (): Promise<void> => {
      document.getElementById("sortear")!.setAttribute("href", "/?lang=en&theme=dark#sortear");
      tocar("#sortear");
      await vi.waitFor(() => expect(esperando()).toEqual(["sortear"]));
    };
    await sortear();
    history.replaceState(null, "", "/?lang=en&theme=dark");
    dispatchEvent(new PopStateEvent("popstate"));
    expect([vista(), esperando(), voz()]).toEqual(["portada", [], ""]);
    await sortear();
    tocar("#entrar");
    expect([esperando(), voz()]).toEqual([["entrar"], "Loading..."]);
    expect(location.pathname + location.search + location.hash).toBe("/?lang=en&theme=dark");
    // La cuenta se abre en las dos: ahí Sortear sigue valiendo.
    await sortear();
    tocar("#cuenta");
    expect([esperando(), location.hash]).toEqual([["cuenta"], "#sortear"]);
  });

  it.each([["la cuenta", "#cuenta"], ["Prueba u Oficial", "#modo"]])("Sortear, después %s, y después otro toque de la portada: vale el último, y la dirección ya no lleva a la herramienta", async (_, medio) => {
    for (const ultimo of ["entrar", "ejemplo", "stand"]) {
      history.replaceState(null, "", "/?theme=dark");
      abrirPortada();
      document.getElementById("sortear")!.setAttribute("href", "/?theme=dark#sortear");
      tocar("#sortear");
      await vi.waitFor(() => expect(esperando()).toEqual(["sortear"]));
      tocar(medio);
      expect(location.hash).toBe("#sortear");
      tocar("#" + ultimo);
      expect([esperando(), vista(), location.pathname + location.search + location.hash], ultimo).toEqual([[ultimo], "portada", "/?theme=dark"]);
      alAbrir.escuchando?.();
      document.querySelector("[data-tocado]")?.removeAttribute("data-tocado");
    }
  });

  it("un toque de la portada no borra lo que no lleva a la herramienta (el lugar donde se está leyendo, un cupón)", () => {
    for (const hash of ["#confiar", "#cupon=cuatro"]) {
      history.replaceState(null, "", "/" + hash);
      abrirPortada();
      tocar("#ejemplo");
      expect(location.hash).toBe(hash);
      alAbrir.escuchando?.();
    }
  });

  it("tocar Entrar o la cuenta le dice a la herramienta que vista las ventanas enseguida, y el ejemplo no", () => {
    delete alAbrir.entrando;
    abrirPortada();
    tocar("#ejemplo");
    expect(alAbrir.entrando).toBeUndefined();
    tocar("#entrar");
    expect(alAbrir.entrando).toBe(true);
    delete alAbrir.entrando;
    alAbrir.escuchando?.();
    abrirPortada();
    tocar("#cuenta");
    expect(alAbrir.entrando).toBe(true);
    delete alAbrir.entrando;
  });

  it("sin un enlace tocado (la dirección escrita, o Adelante) pasa a Cargando, y Atrás devuelve la portada", () => {
    history.replaceState(null, "", "/?lang=en&theme=dark");
    const verPortada = vi.fn();
    abrirPortada({ verPortada });
    history.replaceState(null, "", "/?lang=en&theme=dark#sortear");
    dispatchEvent(new Event("hashchange"));
    expect([vista(), document.body.dataset.esperaDirecta, voz()]).toEqual(["cargando", "Loading...", "Loading..."]);
    expect(scrollTo).toHaveBeenCalledWith(0, 0);
    expect(encargos).toHaveLength(1);
    history.replaceState(null, "", "/?lang=en&theme=dark");
    dispatchEvent(new PopStateEvent("popstate"));
    expect([vista(), document.body.dataset.esperaDirecta, voz()]).toEqual(["portada", undefined, ""]);
    expect(location.search).toBe("?lang=en&theme=dark");
    expect(verPortada).toHaveBeenCalled();
  });

  it("al llegar la herramienta se cumple el toque en la cuenta, sobre el botón nuevo", async () => {
    let llega!: () => void;
    abrirPortada({ abrir: () => new Promise<void>((r) => (llega = r)) });
    tocar("#cuenta");
    const nuevo = document.createElement("button");
    nuevo.className = "cuenta-chip fuera";
    const abre = vi.fn();
    nuevo.addEventListener("click", abre);
    document.getElementById("wallet-box")!.replaceChildren(nuevo);
    llega();
    await vi.waitFor(() => expect(abre).toHaveBeenCalledTimes(1));
    expect(voz()).toBe("");
    expect(alAbrir.escuchando).toBeUndefined();
  });

  it("tocada en Cargando, la cuenta también se cumple, y con una ventana ya abierta no", async () => {
    for (const abierta of [false, true]) {
      history.replaceState(null, "", "/#sortear");
      let llega!: () => void;
      abrirPortada({ abrir: () => new Promise<void>((r) => (llega = r)) });
      const abre = vi.fn();
      document.getElementById("cuenta")!.addEventListener("click", abre);
      tocar("#cuenta");
      abre.mockClear();
      document.body.dataset.vista = "app";
      if (abierta) document.body.insertAdjacentHTML("beforeend", '<div class="ent-velo"></div>');
      llega();
      await vi.waitFor(() => expect(alAbrir.escuchando).toBeUndefined());
      expect(abre).toHaveBeenCalledTimes(abierta ? 0 : 1);
    }
  });

  it("el toque guardado y un segundo toque adelantan la ventana una sola vez y dejan una sola acción al ejemplo", () => {
    document.getElementById("entrar")!.dataset.tocado = "";
    const prepararIngreso = vi.fn();
    abrirPortada({ prepararIngreso });
    tocar("#entrar");
    expect(prepararIngreso).toHaveBeenCalledTimes(1);
    expect(esperando()).toEqual(["entrar"]);
    expect(encargos).toHaveLength(1);
  });
});

describe("si la herramienta no llega", () => {
  it("el botón deja de esperar, y otro toque lleva a Recargar en vez de decir Cargando", async () => {
    const alFallar = vi.fn();
    abrirPortada({ abrir: () => Promise.reject(new Error("sin red")), alFallar });
    tocar("#ejemplo");
    expect(esperando()).toEqual(["ejemplo"]);
    await vi.waitFor(() => expect(alFallar).toHaveBeenCalledTimes(1));
    expect([esperando(), voz()]).toEqual([[], ""]);
    // El aviso lo pone el vigía (`scripts/lib/vigia-de-carga.test.mjs`).
    document.body.insertAdjacentHTML("beforeend", '<div id="aviso-carga"><button>Recargar</button></div>');
    for (const q of ["#ejemplo", "#entrar", "#stand", "#cuenta"]) {
      (document.activeElement as HTMLElement | null)?.blur();
      tocar(q);
      expect([esperando(), voz()], q).toEqual([[], ""]);
      expect(document.activeElement?.textContent, q).toBe("Recargar");
    }
    history.replaceState(null, "", "/#sortear");
    dispatchEvent(new Event("hashchange"));
    expect(vista()).toBe("portada");
    // Con la dirección ya en Sortear, tocarlo otra vez no la cambia: igual lleva a la salida.
    (document.activeElement as HTMLElement).blur();
    tocar("#sortear");
    expect([vista(), document.activeElement?.textContent]).toEqual(["portada", "Recargar"]);
    expect(encargos).toHaveLength(1);
  });

  /** Una descarga cortada, con la página curándose hasta que la prueba lo diga. */
  const cortada = (error: unknown = new TypeError("Failed to fetch dynamically imported module")) => {
    let antes!: () => void, termina!: (si: boolean) => void;
    h.recargarUnaVez.mockImplementation((f) => {
      antes = f;
      return new Promise((r) => (termina = r));
    });
    const alFallar = vi.fn();
    abrirPortada({ abrir: () => Promise.reject(error), alFallar });
    return { alFallar, seVa: () => (antes(), termina(true)), noPudo: () => termina(false) };
  };

  it.each(["Failed to fetch dynamically imported module: /assets/main-1.js", "Unable to preload CSS for /assets/main-1.css"])("una descarga cortada se cura sola (%s): nadie se entera, y lo tocado antes o mientras tanto se cumple al volver", async (mensaje) => {
    const { alFallar, seVa } = cortada(new Error(mensaje));
    tocar("#ejemplo");
    await vi.waitFor(() => expect(h.recargarUnaVez).toHaveBeenCalledTimes(1));
    expect([esperando(), voz()]).toEqual([["ejemplo"], "Cargando..."]);
    // Cambió de idea mientras tanto: vale lo último, con su señal.
    tocar("#stand");
    expect([esperando(), voz(), encargos.length]).toEqual([["stand"], "Cargando...", 1]);
    const termino = vi.fn();
    void encargos[0]!.then(termino, termino);
    seVa();
    for (let i = 0; i < 5; i++) await new Promise((listo) => setTimeout(listo));
    // El vigía no oye ningún fallo, así que no hay aviso.
    expect([termino.mock.calls.length, alFallar.mock.calls.length, h.avisarError.mock.calls.length]).toEqual([0, 0, 0]);
    otraPagina();
    expect([esperando(), voz()]).toEqual([["stand"], "Cargando..."]);
  });

  it("si no se pudo curar, el fallo sigue como siempre y no queda nada guardado", async () => {
    const { alFallar, noPudo } = cortada();
    tocar("#entrar");
    await vi.waitFor(() => expect(h.recargarUnaVez).toHaveBeenCalledTimes(1));
    noPudo();
    await vi.waitFor(() => expect(alFallar).toHaveBeenCalledTimes(1));
    await expect(encargos[0]).rejects.toThrow("dynamically imported");
    expect([esperando(), voz(), sessionStorage.length]).toEqual([[], "", 0]);
  });

  it("un error del código o un navegador viejo no se curan recargando", async () => {
    for (const error of [new TypeError("Cannot read properties of null (reading 'append')"), new TypeError("Intl.Segmenter is not a constructor"), new SyntaxError("Unexpected token")]) {
      const alFallar = vi.fn();
      abrirPortada({ abrir: () => Promise.reject(error), alFallar });
      tocar("#ejemplo");
      await vi.waitFor(() => expect(alFallar).toHaveBeenCalledTimes(1));
      alAbrir.escuchando?.();
    }
    expect(h.recargarUnaVez).not.toHaveBeenCalled();
  });

  const falla = async (): Promise<void> => {
    const alFallar = vi.fn();
    abrirPortada({ abrir: () => Promise.reject(new TypeError("Failed to fetch dynamically imported module")), alFallar });
    await vi.waitFor(() => expect(alFallar).toHaveBeenCalled());
    document.getElementById("aviso-carga")?.remove();
    document.documentElement.insertAdjacentHTML("afterbegin", '<div id="aviso-carga"><button>Recargar</button></div>');
  };
  /** La página que abre Recargar: la misma dirección, sin nada tocado. */
  const otraPagina = (op: Partial<Esperar> = {}): void => {
    alAbrir.escuchando?.();
    document.getElementById("aviso-carga")?.remove();
    for (const b of document.querySelectorAll("[data-tocado]")) b.removeAttribute("data-tocado");
    encargos = [];
    abrirPortada(op);
  };

  it("lo tocado en Prueba u Oficial también vuelve: con su ruedita en la cabecera nueva, y se cumple al llegar la herramienta", async () => {
    for (const hash of ["", "#sortear"]) {
      const { seVa } = cortada();
      tocar("#modo");
      await vi.waitFor(() => expect(h.recargarUnaVez).toHaveBeenCalled());
      seVa();
      h.recargarUnaVez.mockClear();
      history.replaceState(null, "", "/" + hash);
      let llega!: () => void;
      const caja = document.getElementById("wallet-box")!;
      caja.replaceChildren();
      otraPagina({ abrir: () => new Promise<void>((r) => (llega = r)) });
      expect([voz(), encargos.length]).toEqual(["Cargando...", 1]);
      // La cabecera se pinta después, con otro botón.
      caja.innerHTML = '<button id="modo" class="netbadge">Oficial</button><button id="cuenta" class="cuenta-chip fuera">Entrar</button>';
      alAbrir.pintada!();
      expect(esperando()).toEqual(["modo"]);
      const abre = vi.fn();
      document.getElementById("modo")!.addEventListener("click", abre);
      llega();
      await vi.waitFor(() => expect(abre).toHaveBeenCalledTimes(1));
      expect([esperando(), voz(), sessionStorage.length]).toEqual([[], "", 0]);
    }
  });

  it("Sortear y después la cuenta: la página que vuelve va a la herramienta, y al llegar se cumple la cuenta", async () => {
    history.replaceState(null, "", "/#sortear");
    const { seVa } = cortada();
    tocar("#cuenta");
    await vi.waitFor(() => expect(h.recargarUnaVez).toHaveBeenCalled());
    seVa();
    const prepararIngreso = vi.fn(), abre = vi.fn();
    let llega!: () => void;
    otraPagina({ abrir: () => new Promise<void>((r) => (llega = r)), prepararIngreso });
    expect([vista(), prepararIngreso.mock.calls.length]).toEqual(["cargando", 1]);
    document.getElementById("cuenta")!.addEventListener("click", abre);
    llega();
    await vi.waitFor(() => expect(abre).toHaveBeenCalledTimes(1));
  });

  it("la cabecera que se pinta de nuevo (otro idioma) no pierde la ruedita de lo tocado en ella", () => {
    abrirPortada();
    tocar("#cuenta");
    document.getElementById("wallet-box")!.innerHTML = '<button id="cuenta" class="cuenta-chip fuera">Sign in</button>';
    alAbrir.pintada!();
    expect(esperando()).toEqual(["cuenta"]);
  });

  it.each([["entrar", "entrar"], ["cuenta", "entrar"], ["ejemplo", "ejemplo"], ["stand", "stand"]])("Recargar conserva lo tocado (%s): la página nueva lo cumple como un toque en %s, una sola vez", async (tocado, cumple) => {
    document.getElementById("cuenta")!.className = "cuenta-chip fuera";
    const abierta = falla();
    tocar("#" + tocado);
    await abierta;
    tocar("#aviso-carga button");
    const prepararIngreso = vi.fn();
    otraPagina({ prepararIngreso });
    expect(esperando()).toEqual([cumple]);
    expect(voz()).toBe("Cargando...");
    expect(encargos).toHaveLength(1);
    expect(prepararIngreso).toHaveBeenCalledTimes(cumple === "entrar" ? 1 : 0);
    otraPagina();
    expect([esperando(), encargos.length]).toEqual([[], 0]);
  });

  it("también si solo tarda, y vale el último toque: tocar otra cosa antes de Recargar lo olvida", async () => {
    abrirPortada();
    tocar("#stand");
    document.documentElement.insertAdjacentHTML("afterbegin", '<div id="aviso-carga"><button>Recargar</button></div>');
    tocar("#aviso-carga button");
    expect(esperando()).toEqual(["stand"]);
    otraPagina();
    expect(esperando()).toEqual(["stand"]);

    alAbrir.escuchando?.();
    document.querySelector("[data-tocado]")!.removeAttribute("data-tocado");
    const abierta = falla();
    tocar("#stand");
    await abierta;
    tocar("#ejemplo");
    tocar("#justo");
    tocar("#aviso-carga button");
    otraPagina();
    expect([esperando(), encargos.length]).toEqual([[], 0]);
  });

  it("sin tocar Recargar no queda nada para otra visita", async () => {
    const abierta = falla();
    tocar("#entrar");
    await abierta;
    otraPagina();
    expect([esperando(), encargos.length]).toEqual([[], 0]);
  });

  it("si lo que falta es un navegador nuevo, el aviso no tiene botón y el toque lleva al aviso", async () => {
    const alFallar = vi.fn();
    abrirPortada({ abrir: () => Promise.reject(new TypeError("Intl.Segmenter is not a constructor")), alFallar });
    tocar("#entrar");
    await vi.waitFor(() => expect(alFallar).toHaveBeenCalledTimes(1));
    document.body.insertAdjacentHTML("beforeend", '<div id="aviso-carga" role="alert">Actualizá tu navegador para abrir esta página.</div>');
    for (const q of ["#ejemplo", "#entrar", "#stand", "#cuenta"]) {
      (document.activeElement as HTMLElement | null)?.blur();
      tocar(q);
      expect(document.activeElement?.id, q).toBe("aviso-carga");
      expect(document.getElementById("aviso-carga")!.style.outline, q).not.toBe("");
    }
  });

  it("un error al armarse llega al servicio de errores, y una descarga que no llegó no", async () => {
    const falla = async (error: unknown): Promise<void> => {
      const alFallar = vi.fn();
      abrirPortada({ abrir: () => Promise.reject(error), alFallar });
      tocar("#ejemplo");
      await vi.waitFor(() => expect(alFallar).toHaveBeenCalledTimes(1));
      alAbrir.escuchando?.();
    };
    for (const m of ["Failed to fetch dynamically imported module: /assets/main-1.js", "error loading dynamically imported module", "Importing a module script failed."]) await falla(new TypeError(m));
    await falla(new Error("Unable to preload CSS for /assets/main-1.css"));
    expect(h.avisarError).not.toHaveBeenCalled();
    const roto = new TypeError("Cannot read properties of null (reading 'append')");
    await falla(roto);
    expect(h.avisarError.mock.calls).toEqual([["SITIO-01", "", roto]]);
  });
});
