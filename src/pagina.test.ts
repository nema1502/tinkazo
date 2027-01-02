// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * El tema forzado en las páginas de lectura: con `?theme=light|dark` cada
 * captura (los `<picture>` con un `<source>` por esquema) tiene que terminar
 * pidiendo la versión del tema pedido, aunque el sistema esté en el otro.
 *
 * El script corre con el HTML ya abierto: si solo cambia el `media` del
 * `<source>`, el navegador puede haber pedido ya la versión del sistema y
 * quedarse con esa (las capturas quedaban sin cargar, se vio con sapo,
 * trompo y chovena en juegos.html).
 *
 * Y el hover vivo de la página de juegos (`pagina.ts` + `estilos-atencion.ts`):
 * la captura de la tarjeta bajo el mouse se mueve suave dentro de su marco
 * (Ken Burns, `styles.css`) mientras el hover dura; en pantalla táctil no hay
 * hover, y no aplica. La clase la pone y la saca el JS (`hover-vivo`); el CSS
 * hace el movimiento.
 */

/** Una captura como las de juegos.html: source claro e img de base (oscuro). */
const captura = (id: string, clara: string, oscura: string): string =>
  `<article><picture id="${id}"><source srcset="${clara}" media="(prefers-color-scheme: light)" /><img src="${oscura}" width="900" height="506" loading="lazy" alt="Prueba" /></picture></article>`;

const CAPTURAS = [
  { id: "sapo", clara: "/juegos/sapo-light.webp", oscura: "/juegos/sapo.webp" },
  { id: "trompo", clara: "/juegos/trompo-light.webp", oscura: "/juegos/trompo.webp" },
  { id: "chovena", clara: "/juegos/chovena-light.webp", oscura: "/juegos/chovena.webp" },
] as const;

const montar = (tema?: string): void => {
  document.body.innerHTML = CAPTURAS.map((c) => captura(c.id, c.clara, c.oscura)).join("\n");
  window.history.replaceState(null, "", tema ? `/?theme=${tema}` : "/");
  document.documentElement.removeAttribute("data-theme");
};

const cargarPagina = async (): Promise<void> => {
  vi.resetModules();
  await import("./pagina");
};

const fijar = async (tema?: string): Promise<void> => {
  montar(tema);
  await cargarPagina();
};

const fuentes = (picture: HTMLPictureElement): Element[] => [...picture.querySelectorAll("source")];

const h = vi.hoisted(() => ({ reduce: false, hover: true }));

beforeEach(() => {
  h.reduce = false;
  h.hover = true;
  // jsdom no tiene matchMedia: la página consulta movimiento reducido y hover (estilos-atencion.ts).
  vi.stubGlobal("matchMedia", (q: string) => ({
    matches: q.includes("prefers-reduced-motion") ? h.reduce : q.includes("(hover: hover)") ? h.hover : false,
    media: q,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
});

afterEach(() => {
  vi.resetModules();
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
  window.history.replaceState(null, "", "/");
});

describe("el tema forzado en las páginas de lectura", () => {
  it("con ?theme=light cada captura pide la versión clara", async () => {
    await fijar("light");
    expect(document.documentElement.dataset.theme).toBe("light");
    for (const c of CAPTURAS) {
      const picture = document.getElementById(c.id) as HTMLPictureElement;
      // Sin fuente por esquema: la que queda en pie es la del tema.
      expect(fuentes(picture), c.id).toEqual([]);
      expect(picture.querySelector("img")?.getAttribute("src"), c.id).toBe(c.clara);
    }
  });

  it("con ?theme=dark cada captura pide la versión oscura", async () => {
    await fijar("dark");
    expect(document.documentElement.dataset.theme).toBe("dark");
    for (const c of CAPTURAS) {
      const picture = document.getElementById(c.id) as HTMLPictureElement;
      expect(fuentes(picture), c.id).toEqual([]);
      expect(picture.querySelector("img")?.getAttribute("src"), c.id).toBe(c.oscura);
    }
  });

  it("sin tema forzado no se toca ninguna captura", async () => {
    await fijar();
    expect(document.documentElement.dataset.theme).toBeUndefined();
    for (const c of CAPTURAS) {
      const picture = document.getElementById(c.id) as HTMLPictureElement;
      expect(fuentes(picture), c.id).toHaveLength(1);
      expect(picture.querySelector("img")?.getAttribute("src"), c.id).toBe(c.oscura);
    }
  });

  it("un tema desconocido no se toca ninguna captura", async () => {
    await fijar("sepia");
    expect(document.documentElement.dataset.theme).toBeUndefined();
    for (const c of CAPTURAS) {
      const picture = document.getElementById(c.id) as HTMLPictureElement;
      // Queda el `<source>` original y el `img` de base, como en el HTML.
      expect(fuentes(picture), c.id).toHaveLength(1);
      expect(picture.querySelector("img")?.getAttribute("src"), c.id).toBe(c.oscura);
    }
  });
});

describe("el hover vivo de las tarjetas de juego", () => {
  beforeEach(() => {
    vi.resetModules();
    document.body.innerHTML = "";
    h.reduce = false;
    h.hover = true;
    vi.stubGlobal("matchMedia", (q: string) => ({
      matches: q.includes("prefers-reduced-motion") ? h.reduce : q.includes("(hover: hover)") ? h.hover : false,
      media: q,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    document.body.innerHTML = "";
  });

  it("entra prendido: la página de juegos anima sus tarjetas sin forzar nada", async () => {
    document.body.innerHTML = `<article class="juego"><picture><img src="/juegos/race.webp" alt="race" /></picture></article>`;
    await import("./pagina");
    const tarjeta = document.querySelector(".juego") as HTMLElement;
    // Las animaciones bajan después de la página.
    await vi.waitFor(() => {
      tarjeta.dispatchEvent(new Event("pointerenter"));
      expect(tarjeta.classList.contains("hover-vivo")).toBe(true);
    });
  });

  it("la página de juegos conecta el hover vivo a sus tarjetas .juego", async () => {
    // El mecanismo, con el interruptor prendido a mano: no depende de lo que traiga el sitio.
    const { forzarAtencion } = await import("./estilos-atencion");
    forzarAtencion("hoverVivo", true);
    // Las tarjetas van antes de importar la página: el cableado se hace al arrancar.
    document.body.innerHTML = ["race", "sapo"]
      .map((g) => `<article class="juego"><picture><img src="/juegos/${g}.webp" alt="${g}" /></picture></article>`)
      .join("");
    await import("./pagina");
    const [race, sapo] = [...document.querySelectorAll(".juego")] as [HTMLElement, HTMLElement];
    await vi.waitFor(() => {
      race.dispatchEvent(new Event("pointerenter"));
      expect(race.classList.contains("hover-vivo")).toBe(true);
    });
    // Solo la tarjeta hovered: la otra queda quieta.
    expect(sapo.classList.contains("hover-vivo")).toBe(false);
    race.dispatchEvent(new Event("pointerleave"));
    expect(race.classList.contains("hover-vivo")).toBe(false);
  });

  it("en pantalla táctil no hay hover, y no aplica", async () => {
    h.hover = false;
    const { forzarAtencion } = await import("./estilos-atencion");
    forzarAtencion("hoverVivo", true);
    document.body.innerHTML = `<article class="juego"><img src="/juegos/race.webp" alt="race" /></article>`;
    await import("./pagina");
    // Un rato después de abrir: con mouse, las animaciones ya habrían bajado.
    await new Promise((r) => setTimeout(r, 200));
    const tarjeta = document.querySelector(".juego") as HTMLElement;
    tarjeta.dispatchEvent(new Event("pointerenter"));
    expect(tarjeta.classList.contains("hover-vivo")).toBe(false);
  });

  it("el CSS del movimiento respeta el marco (la captura no se sale de su tarjeta) y movimiento reducido", () => {
    const css = readFileSync("src/styles.css", "utf8");
    // El marco recorta y su borde no crece: lo pone el <picture>, no la captura escalada.
    expect(css).toContain(".juego picture { display: block; overflow: hidden; border-bottom: var(--bw) solid var(--ink); }");
    // En pantalla táctil y con movimiento reducido no aplica: todo el bloque vive dentro de esta media.
    expect(css).toContain("@media (hover: hover) and (prefers-reduced-motion: no-preference) {");
    // Crece con una transición, que al salir vuelve suave desde donde estaba.
    expect(css).toContain(".portada-juegos a.hover-vivo .pj-img, .juego.hover-vivo img { transform: scale(1.06); transition-duration: 7s;");
  });
});

describe("Entrar desde una página de lectura, con la huella a la vista (#557)", () => {
  /** Cuándo baja la pieza, y lo que se le pidió. */
  const d = { baja: null as Promise<void> | null, toques: [] as number[], idas: [] as string[] };

  beforeEach(() => {
    vi.resetModules();
    vi.stubEnv("VITE_HUELLA_ENTRA", "1");
    vi.stubEnv("VITE_LLAVE", "prueba");
    localStorage.clear();
    sessionStorage.clear();
    Object.assign(d, { baja: null, toques: [], idas: [] });
    vi.doMock("./se-va", async (orig) => ({ ...(await orig<typeof import("./se-va")>()), irAPagina: (a: string) => void d.idas.push(new URL(a).hash) }));
    vi.doMock("./entrar-con-la-huella/desde-una-pagina", async () => {
      await d.baja;
      return { entrarDesdeUnaPagina: async (t: number) => void d.toques.push(t) };
    });
    document.body.innerHTML = '<header><div class="bar"></div></header>';
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.doUnmock("./se-va");
    vi.doUnmock("./entrar-con-la-huella/desde-una-pagina");
    localStorage.clear();
    sessionStorage.clear();
  });
  const anotar = async (): Promise<void> => {
    const { network } = await import("./stellar/config");
    localStorage.setItem(`tinkazo.ingreso.huella.${network.name}`, JSON.stringify({ llaves: [{ id: "AA", no: 0, desde: 0 }] }));
  };
  const abrir = async (): Promise<HTMLAnchorElement> => {
    await import("./pagina");
    // Lo que el navegador contesta con la página quieta.
    await new Promise((r) => setTimeout(r, 0));
    return document.querySelector(".pg-auth") as HTMLAnchorElement;
  };
  /** Toca Entrar. Dice si el enlace navegó solo, como siempre. */
  const tocar = (a: HTMLAnchorElement): boolean => {
    let solo = false;
    const mira = (e: Event): void => {
      solo = !e.defaultPrevented;
      e.preventDefault();
    };
    document.addEventListener("click", mira, { once: true });
    a.click();
    return solo;
  };

  it("sin ninguna llave anotada es el enlace de siempre, también en un navegador que sabe ofrecerla callado: no espera nada", async () => {
    vi.stubGlobal("PublicKeyCredential", { getClientCapabilities: async () => ({ immediateGet: true }) });
    const a = await abrir();
    expect(tocar(a)).toBe(true);
    expect(a.ariaBusy ?? null).toBeNull();
    expect([d.toques, d.idas]).toEqual([[], []]);
  });

  it("con la sesión que abrió la huella la cabecera dice Mi cuenta y no nombra a Google. La de Google sí, y con la bandera apagada también", async () => {
    const { network } = await import("./stellar/config");
    const chipCon = async (correo: string, acepto: number): Promise<string> => {
      vi.resetModules();
      document.body.innerHTML = '<header><div class="bar"></div></header>';
      localStorage.setItem(`tinkazo.ingreso.sesion.${network.name}`, JSON.stringify({ sesion: "tk1.Y2FyZ2E.bWFj", vence: Date.now() + 86_400_000, sujeto: "a".repeat(64), google: 1, acepto, nombre: "Ana", foto: "", correo }));
      return (await abrir()).textContent ?? "";
    };
    vi.stubEnv("VITE_INGRESO_PROPIO", "1");
    // Una sola vez: la hoja de estilos muestra una de las dos, la larga o la corta.
    expect(await chipCon("", 0)).toBe("navCuentanavCuenta");
    expect(await chipCon("ana@example.org", 1)).toBe("navCuentacuentaViaGooglecuentaViaGoogleC");
    vi.stubEnv("VITE_HUELLA_ENTRA", "");
    expect(await chipCon("", 1)).toBe("navCuentacuentaViaGooglecuentaViaGoogleC");
  });

  it("donde la herramienta no entra con la cuenta de Tinkazo (el ingreso en piloto, sin su marca), tampoco", async () => {
    await anotar();
    vi.stubEnv("VITE_INGRESO_PROPIO", "piloto");
    expect(tocar(await abrir())).toBe(true);
  });

  it("si en esta pestaña ya dijo que no, tampoco espera", async () => {
    await anotar();
    sessionStorage.setItem("tinkazo.ingreso.huella-no", "1");
    expect(tocar(await abrir())).toBe(true);
  });

  it("con una llave anotada se pide en el toque y después se abre la herramienta", async () => {
    await anotar();
    expect(tocar(await abrir())).toBe(false);
    await vi.waitFor(() => expect(d.idas).toEqual(["#sortear"]));
    expect(d.toques).toHaveLength(1);
  });

  it("si la pieza queda colgada al bajar, a los dos segundos se abre la herramienta igual, y la que llega tarde no pide nada", async () => {
    await anotar();
    let llega: () => void = () => undefined;
    d.baja = new Promise((r) => (llega = r));
    const a = await abrir();
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    expect(tocar(a)).toBe(false);
    await vi.advanceTimersByTimeAsync(1_999);
    expect(d.idas).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    expect(d.idas).toEqual(["#sortear"]);
    llega();
    vi.useRealTimers();
    await new Promise((r) => setTimeout(r, 20));
    expect(d.toques).toEqual([]);
    expect(a.ariaBusy).toBeNull();
  });
});
