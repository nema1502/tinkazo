// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { T, setLang } from "../i18n";
import { CLAVE_CUPON, type AlmacenDeCupon, cuponGuardado, guardarCupon } from "../stellar/cupon-guardado";
import { VIGILA_EL_AVISO_MS } from "./abrir-afuera";
import { TEXTOS_DE_ABRIR } from "./abrir-afuera-textos";
import { type ControlDelCupon, type EntornoDelCupon, iniciarCuponDelEnlace as iniciar } from "./cupon-enlace";

/**
 * El cupón del enlace, con un entorno de mentira: lo que se guarda, lo que queda en la dirección, qué franja se ve y
 * qué pasa con la sesión. Sin la página real.
 */

const CODIGO = "K7M29QXA4HTR";
const ANDROID_INSTAGRAM =
  "Mozilla/5.0 (Linux; Android 14; SM-A546E; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/125.0.0.0 Mobile Safari/537.36 Instagram 330.0.0.40.92 Android";
const ES = T.es as Record<string, string>;

interface Mundo {
  env: EntornoDelCupon;
  datos: Map<string, string>;
  dir: { origen: string; ruta: string; busqueda: string; fragmento: string };
  reemplazos: string[];
  estado: { sesion: { pollar: boolean } | null; ocupada: boolean };
  entradas: number;
  copiados: string[];
  /** A dónde fue Abrir en el navegador. */
  idas: string[];
}

function mundo(
  o: { fragmento?: string; busqueda?: string; activo?: boolean; enApp?: boolean; sesion?: { pollar: boolean } | null; almacen?: "normal" | "nulo"; ua?: string; salio?: boolean | "no-seguro"; copia?: boolean; compartir?: (url: string) => Promise<void> } = {},
): Mundo {
  const datos = new Map<string, string>();
  const almacen: AlmacenDeCupon = { getItem: (k) => datos.get(k) ?? null, setItem: (k, v) => void datos.set(k, v), removeItem: (k) => void datos.delete(k) };
  const w: Mundo = {
    datos,
    dir: { origen: "https://tinkazo.app", ruta: "/", busqueda: o.busqueda ?? "?red=oficial", fragmento: o.fragmento ?? `#cupon=${CODIGO}` },
    reemplazos: [],
    estado: { sesion: o.sesion ?? null, ocupada: false },
    entradas: 0,
    copiados: [],
    idas: [],
    env: undefined as unknown as EntornoDelCupon,
  };
  w.env = {
    activo: o.activo ?? true,
    enApp: o.enApp ?? false,
    almacen: o.almacen === "nulo" ? null : almacen,
    direccion: () => w.dir,
    reemplazar: (url) => {
      w.reemplazos.push(url);
      const i = url.indexOf("#");
      w.dir.fragmento = i < 0 ? "" : url.slice(i);
    },
    sesion: () => w.estado.sesion,
    ocupada: () => w.estado.ocupada,
    entrar: () => void w.entradas++,
    claveDeEntrar: () => "ctaGoogle",
    copiar: async (texto) => {
      w.copiados.push(texto);
      return o.copia !== false;
    },
    insertar: (el) => void document.body.prepend(el),
    // Sin `ua`, un navegador sin otro camino que copiar: lo de siempre.
    abrir: {
      ua: o.ua ?? "Mozilla/5.0 (Windows NT 10.0; Win64; x64)",
      ir: (enlace) => void w.idas.push(enlace),
      copiar: (texto) => w.env.copiar(texto),
      seFue: () => Promise.resolve(o.salio ?? true),
      ...(o.compartir ? { compartir: o.compartir } : {}),
    },
  };
  return w;
}

const activos: ControlDelCupon[] = [];
const iniciarCuponDelEnlace = (env: EntornoDelCupon): ControlDelCupon => {
  const c = iniciar(env);
  activos.push(c);
  return c;
};

const franja = (): HTMLElement | null => document.getElementById("cupon-franja");
const sesion = (m: Mundo, s: { pollar: boolean } | null): void => {
  m.estado.sesion = s;
  document.dispatchEvent(new CustomEvent("tinkazo:sesion", { detail: s ? "GAAA" : null }));
};

beforeEach(() => {
  document.body.innerHTML = "<header></header><main></main>";
  delete document.body.dataset.cuponFranja;
});
afterEach(() => {
  for (const c of activos.splice(0)) c.detener();
  vi.useRealTimers();
  setLang("es");
});

describe("el cupón del enlace", () => {
  it("lo guarda normalizado y, sin sesión, muestra la franja con el botón de entrar", () => {
    const m = mundo({ fragmento: "#cupon=k7m2-9qxa-4htr" });
    iniciarCuponDelEnlace(m.env);
    expect(cuponGuardado(m.env.almacen)).toBe(CODIGO);
    expect(franja()?.dataset.modo).toBe("entrar");
    expect(franja()?.textContent).toContain(ES.altaFranja);
    // Sin sesión la dirección no se toca: el código sigue ahí hasta que se entre.
    expect(m.reemplazos).toEqual([]);
    const b = franja()?.querySelector("button");
    expect(b?.textContent).toBe(ES.ctaGoogle);
    b?.click();
    expect(m.entradas).toBe(1);
  });

  it("el código no queda en la dirección después de entrar con Google, y la franja se va", () => {
    const m = mundo();
    iniciarCuponDelEnlace(m.env);
    expect(m.dir.fragmento).toContain(CODIGO);
    sesion(m, { pollar: true });
    expect(m.reemplazos).toEqual(["/?red=oficial"]);
    expect(m.dir.fragmento).toBe("");
    expect(franja()).toBeNull();
    // Pero sigue guardado para la pantalla que lo va a canjear.
    expect(cuponGuardado(m.env.almacen)).toBe(CODIGO);
  });

  it("si la sesión ya estaba abierta al llegar, la dirección se limpia enseguida", () => {
    const m = mundo({ sesion: { pollar: true } });
    iniciarCuponDelEnlace(m.env);
    expect(m.reemplazos).toEqual(["/?red=oficial"]);
    expect(franja()).toBeNull();
  });

  it("uno mal formado no se guarda ni muestra franja, y también sale de la dirección con la sesión", () => {
    const m = mundo({ fragmento: "#cupon=K7M2" });
    iniciarCuponDelEnlace(m.env);
    expect(m.datos.size).toBe(0);
    expect(franja()).toBeNull();
    sesion(m, { pollar: true });
    expect(m.dir.fragmento).toBe("");
  });

  it("en el navegador de una app la dirección no se toca, ni con sesión, y se pide abrir afuera", () => {
    const m = mundo({ enApp: true });
    iniciarCuponDelEnlace(m.env);
    expect(franja()?.dataset.modo).toBe("afuera");
    expect(franja()?.textContent).toContain(ES.altaAbrirAfuera);
    expect(franja()?.querySelector("button")?.textContent).toBe(ES.altaCopiarEnlace);
    sesion(m, { pollar: true });
    expect(m.reemplazos).toEqual([]);
    expect(m.dir.fragmento).toContain(CODIGO);
  });

  it("la página sabe qué franja se ve: en una app, el botón rosa de entrar se esconde (lo que sirve ahí es copiar el enlace)", () => {
    const m = mundo({ enApp: true });
    iniciarCuponDelEnlace(m.env);
    expect(document.body.dataset.cuponFranja).toBe("afuera");
    sesion(m, { pollar: true });
    expect(franja()).toBeNull();
    expect(document.body.dataset.cuponFranja).toBeUndefined();
    const css = readFileSync(resolve(__dirname, "cupon-franja.css"), "utf8");
    expect(css).toMatch(/body\[data-cupon-franja="afuera"\]\s*\[data-cta-entrar\]\s*\{[^}]*display:\s*none/);
  });

  it("fuera de una app la franja de entrar marca la página igual, y se borra con la franja", () => {
    const m = mundo();
    iniciarCuponDelEnlace(m.env);
    expect(document.body.dataset.cuponFranja).toBe("entrar");
    sesion(m, { pollar: true });
    expect(document.body.dataset.cuponFranja).toBeUndefined();
  });

  it("sin otro camino, Copiar el enlace copia la dirección entera con el código, y vuelve a decir lo de antes", async () => {
    vi.useFakeTimers();
    const m = mundo({ enApp: true });
    iniciarCuponDelEnlace(m.env);
    franja()?.querySelector("button")?.click();
    await vi.advanceTimersByTimeAsync(0);
    expect(m.copiados).toEqual([`https://tinkazo.app/?red=oficial#cupon=${CODIGO}`]);
    expect(franja()?.querySelector("button")?.textContent).toBe(ES.errCopiado);
    await vi.advanceTimersByTimeAsync(3_000);
    expect(franja()?.querySelector("button")?.textContent).toBe(ES.altaCopiarEnlace);
  });

  it("en una app de Android, Abrir en el navegador es la acción, con su icono, y abre la dirección entera con el código en Chrome", async () => {
    const m = mundo({ enApp: true, ua: ANDROID_INSTAGRAM });
    iniciarCuponDelEnlace(m.env);
    const b = franja()?.querySelector("button");
    expect(b?.textContent).toBe("Abrir en el navegador");
    expect(b?.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
    b?.click();
    await vi.waitFor(() => expect(m.idas).toHaveLength(1));
    expect(m.idas[0]).toBe(
      `intent://tinkazo.app/?red=oficial#cupon=${CODIGO}#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=${encodeURIComponent(`https://tinkazo.app/?red=oficial#cupon=${CODIGO}`)};end`,
    );
    expect(m.copiados).toEqual([]);
  });

  it("si Chrome no se abrió, el botón pasa a Copiar el enlace y copia con el código", async () => {
    const m = mundo({ enApp: true, ua: ANDROID_INSTAGRAM, salio: false });
    iniciarCuponDelEnlace(m.env);
    franja()?.querySelector("button")?.click();
    await vi.waitFor(() => expect(franja()?.querySelector("button")?.textContent).toBe(ES.altaCopiarEnlace));
    franja()?.querySelector("button")?.click();
    await vi.waitFor(() => expect(m.copiados).toEqual([`https://tinkazo.app/?red=oficial#cupon=${CODIGO}`]));
    expect(m.idas).toHaveLength(1);
  });

  it("si Chrome no se abrió, lo dice con su línea y el foco queda en el botón nuevo", async () => {
    const m = mundo({ enApp: true, ua: ANDROID_INSTAGRAM, salio: false });
    iniciarCuponDelEnlace(m.env);
    const b = franja()?.querySelector("button");
    b?.focus();
    b?.click();
    await vi.waitFor(() => expect(franja()?.querySelector("button")?.textContent).toBe(ES.altaCopiarEnlace));
    expect(franja()?.textContent).toContain("Si no se abrió, copiá el enlace y pegalo en Chrome o Safari.");
    expect(document.activeElement).toBe(franja()?.querySelector("button"));
    // Copiar también repinta: el foco sigue en el botón.
    franja()?.querySelector("button")?.click();
    await vi.waitFor(() => expect(m.copiados).toHaveLength(1));
    await vi.waitFor(() => expect(document.activeElement).toBe(franja()?.querySelector("button")));
  });

  it("si la página volvió a cargar después de intentar salir, empieza en Copiar el enlace y dice que no se abrió", async () => {
    const m = mundo({ enApp: true, ua: ANDROID_INSTAGRAM });
    const enlace = `https://tinkazo.app/?red=oficial#cupon=${CODIGO}`;
    m.env.abrir = { ...(m.env.abrir as NonNullable<EntornoDelCupon["abrir"]>), intento: { anotar: () => undefined, olvidar: () => undefined, volvio: (url) => url === enlace } };
    iniciarCuponDelEnlace(m.env);
    expect(franja()?.querySelector("button")?.textContent).toBe(ES.altaCopiarEnlace);
    expect(franja()?.textContent).toContain("Si no se abrió");
    franja()?.querySelector("button")?.click();
    await vi.waitFor(() => expect(m.copiados).toEqual([enlace]));
    expect(m.idas).toEqual([]);
  });

  it("una pintada mientras el intento de abrir está en vuelo no toma su propia marca por una recarga", async () => {
    const m = mundo({ enApp: true, ua: ANDROID_INSTAGRAM });
    let marca: string | null = null;
    let soltar: (si: boolean) => void = () => undefined;
    m.env.abrir = {
      ...(m.env.abrir as NonNullable<EntornoDelCupon["abrir"]>),
      seFue: () => new Promise<boolean>((r) => (soltar = r)),
      intento: { anotar: (url) => void (marca = url), olvidar: () => void (marca = null), volvio: (url) => url === marca },
    };
    const c = iniciarCuponDelEnlace(m.env);
    franja()?.querySelector("button")?.click();
    expect(m.idas).toHaveLength(1);
    c.actualizar();
    expect(franja()?.querySelector("button")?.textContent).toBe(TEXTOS_DE_ABRIR.es.abriendo);
    expect(franja()?.textContent).not.toContain("Si no se abrió");
    soltar(true);
    await vi.waitFor(() => expect(marca).toBeNull());
    c.actualizar();
    expect(franja()?.querySelector("button")?.textContent).toBe("Abrir en el navegador");
  });

  it("si Chrome no se abrió y tampoco se puede copiar, dice que no se pudo y deja el enlace a la vista con el código", async () => {
    const m = mundo({ enApp: true, ua: ANDROID_INSTAGRAM, salio: false, copia: false });
    iniciarCuponDelEnlace(m.env);
    franja()?.querySelector("button")?.click();
    await vi.waitFor(() => expect(franja()?.querySelector("button")?.textContent).toBe(ES.altaCopiarEnlace));
    franja()?.querySelector("button")?.click();
    await vi.waitFor(() => expect(franja()?.querySelector("input")).not.toBeNull());
    const campo = franja()?.querySelector<HTMLInputElement>("input");
    expect(campo?.readOnly).toBe(true);
    expect(campo?.value).toBe(`https://tinkazo.app/?red=oficial#cupon=${CODIGO}`);
    expect(campo?.getAttribute("aria-label")).toBe("El enlace de esta página");
    expect(franja()?.textContent).toContain("No se pudo copiar.");
    expect(franja()?.querySelectorAll("button")).toHaveLength(1);
  });

  it("cuando el compartir y el copiado fallan juntos, el enlace también queda a la vista", async () => {
    const m = mundo({ enApp: true, copia: false });
    m.env.abrir = { ...(m.env.abrir as NonNullable<EntornoDelCupon["abrir"]>), compartir: () => Promise.reject(new Error("no")) };
    iniciarCuponDelEnlace(m.env);
    franja()?.querySelector("button")?.click();
    await vi.waitFor(() => expect(franja()?.querySelector("input")?.value).toBe(`https://tinkazo.app/?red=oficial#cupon=${CODIGO}`));
    expect(franja()?.querySelector("button")?.textContent).toBe(ES.altaCopiarEnlace);
  });

  // La franja repite lo del botón de los demás lugares: con el compartir del teléfono, el respaldo es Compartir y no Copiar.
  it("si Chrome no se abrió y el teléfono tiene compartir, el botón pasa a Compartir el enlace, que comparte con el código y no copia", async () => {
    const compartidos: string[] = [];
    const m = mundo({ enApp: true, ua: ANDROID_INSTAGRAM, salio: false, compartir: (url) => (compartidos.push(url), Promise.resolve()) });
    iniciarCuponDelEnlace(m.env);
    franja()?.querySelector("button")?.click();
    await vi.waitFor(() => expect(franja()?.querySelector("button")?.textContent).toBe(TEXTOS_DE_ABRIR.es.compartir));
    expect(franja()?.textContent).toContain(TEXTOS_DE_ABRIR.es.noSalioCompartir);
    franja()?.querySelector("button")?.click();
    await vi.waitFor(() => expect(compartidos).toEqual([`https://tinkazo.app/?red=oficial#cupon=${CODIGO}`]));
    expect(m.copiados).toEqual([]);
    // Compartir de verdad no deja el botón trabado: sigue siendo Compartir el enlace.
    await vi.waitFor(() => expect(franja()?.querySelector("button")?.textContent).toBe(TEXTOS_DE_ABRIR.es.compartir));
  });

  it("cerrar el compartir del teléfono deja el botón como estaba y no copia", async () => {
    const compartir = vi.fn(() => Promise.reject(new DOMException("cerrado", "AbortError")));
    const m = mundo({ enApp: true, ua: ANDROID_INSTAGRAM, salio: false, compartir });
    iniciarCuponDelEnlace(m.env);
    franja()?.querySelector("button")?.click();
    await vi.waitFor(() => expect(franja()?.querySelector("button")?.textContent).toBe(TEXTOS_DE_ABRIR.es.compartir));
    franja()?.querySelector("button")?.click();
    await vi.waitFor(() => expect(compartir).toHaveBeenCalledTimes(1));
    await vi.waitFor(() => expect(franja()?.querySelector("button")?.textContent).toBe(TEXTOS_DE_ABRIR.es.compartir));
    expect(m.copiados).toEqual([]);
    expect(franja()?.textContent).toContain(TEXTOS_DE_ABRIR.es.noSalioCompartir);
  });

  it("si el compartir falla, copia y el botón queda en Copiar el enlace", async () => {
    const m = mundo({ enApp: true, ua: ANDROID_INSTAGRAM, salio: false, compartir: () => Promise.reject(new DOMException("no", "NotAllowedError")) });
    iniciarCuponDelEnlace(m.env);
    franja()?.querySelector("button")?.click();
    await vi.waitFor(() => expect(franja()?.querySelector("button")?.textContent).toBe(TEXTOS_DE_ABRIR.es.compartir));
    franja()?.querySelector("button")?.click();
    await vi.waitFor(() => expect(m.copiados).toHaveLength(1));
    await vi.waitFor(() => expect(franja()?.querySelector("button")?.textContent).toBe(ES.errCopiado));
  });

  it("en un iPhone sin Safari directo, compartir que anda deja el botón en Abrir en el navegador, sin dejarlo trabado", async () => {
    const compartir = vi.fn(() => Promise.resolve());
    const m = mundo({ enApp: true, ua: "Mozilla/5.0 (iPhone; CPU iPhone OS 16_6 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Instagram 300.0.0.0", compartir });
    iniciarCuponDelEnlace(m.env);
    const b = franja()?.querySelector("button");
    expect(b?.textContent).toBe("Abrir en el navegador");
    b?.click();
    await vi.waitFor(() => expect(compartir).toHaveBeenCalledTimes(1));
    await vi.waitFor(() => expect(franja()?.querySelector("button")?.textContent).toBe("Abrir en el navegador"));
    expect(m.copiados).toEqual([]);
  });

  // Hasta cinco segundos sin respuesta se leen como un botón roto.
  it("desde el toque hasta que termina, el botón dice que se está abriendo, también si la franja se pinta de nuevo", async () => {
    const m = mundo({ enApp: true, ua: ANDROID_INSTAGRAM });
    let soltar: (v: boolean) => void = () => undefined;
    m.env.abrir = { ...(m.env.abrir as NonNullable<EntornoDelCupon["abrir"]>), seFue: () => new Promise<boolean>((r) => (soltar = r)) };
    const c = iniciarCuponDelEnlace(m.env);
    franja()?.querySelector("button")?.click();
    expect(franja()?.querySelector("button")?.textContent).toBe(TEXTOS_DE_ABRIR.es.abriendo);
    expect(franja()?.querySelector("button")?.getAttribute("aria-busy")).toBe("true");
    c.actualizar();
    expect(franja()?.querySelector("button")?.textContent).toBe(TEXTOS_DE_ABRIR.es.abriendo);
    soltar(true);
    await vi.waitFor(() => expect(franja()?.querySelector("button")?.textContent).toBe("Abrir en el navegador"));
  });

  it("si solo se supo por el foco, la franja deja a la vista el respaldo con su línea", async () => {
    const m = mundo({ enApp: true, ua: ANDROID_INSTAGRAM, salio: "no-seguro" });
    iniciarCuponDelEnlace(m.env);
    franja()?.querySelector("button")?.click();
    await vi.waitFor(() => expect(franja()?.querySelector("button")?.textContent).toBe(ES.altaCopiarEnlace));
    expect(franja()?.textContent).toContain(TEXTOS_DE_ABRIR.es.noSalio);
  });

  it("si la página pierde el foco después del aviso, la línea se borra y el botón vuelve a Abrir en el navegador", async () => {
    const m = mundo({ enApp: true, ua: ANDROID_INSTAGRAM, salio: false });
    iniciarCuponDelEnlace(m.env);
    franja()?.querySelector("button")?.click();
    await vi.waitFor(() => expect(franja()?.textContent).toContain(TEXTOS_DE_ABRIR.es.noSalio));
    window.dispatchEvent(new Event("blur"));
    expect(franja()?.textContent).not.toContain(TEXTOS_DE_ABRIR.es.noSalio);
    expect(franja()?.querySelector("button")?.textContent).toBe("Abrir en el navegador");
  });

  it("si solo se supo por el foco y la persona vuelve, la línea se retira y el botón vuelve a Abrir en el navegador, aunque pase mucho rato", async () => {
    vi.useFakeTimers();
    const m = mundo({ enApp: true, ua: ANDROID_INSTAGRAM, salio: "no-seguro" });
    iniciarCuponDelEnlace(m.env);
    franja()?.querySelector("button")?.click();
    await vi.advanceTimersByTimeAsync(0);
    expect(franja()?.textContent).toContain(TEXTOS_DE_ABRIR.es.noSalio);
    await vi.advanceTimersByTimeAsync(5 * VIGILA_EL_AVISO_MS);
    window.dispatchEvent(new Event("focus"));
    expect(franja()?.textContent).not.toContain(TEXTOS_DE_ABRIR.es.noSalio);
    expect(franja()?.querySelector("button")?.textContent).toBe("Abrir en el navegador");
  });

  it("pasado un rato, perder el foco ya no borra el respaldo que se mostró", async () => {
    vi.useFakeTimers();
    const m = mundo({ enApp: true, ua: ANDROID_INSTAGRAM, salio: false });
    iniciarCuponDelEnlace(m.env);
    franja()?.querySelector("button")?.click();
    await vi.advanceTimersByTimeAsync(0);
    expect(franja()?.textContent).toContain(TEXTOS_DE_ABRIR.es.noSalio);
    await vi.advanceTimersByTimeAsync(VIGILA_EL_AVISO_MS);
    window.dispatchEvent(new Event("blur"));
    expect(franja()?.textContent).toContain(TEXTOS_DE_ABRIR.es.noSalio);
    expect(franja()?.querySelector("button")?.textContent).toBe(ES.altaCopiarEnlace);
  });

  // Donde lo único que hay es el compartir del teléfono, la hoja ya es la respuesta: no hay nada que esperar.
  it("en un iPhone sin Safari directo, el botón no dice que está abriendo, y cerrar la hoja dice qué hacer", async () => {
    let cerrar: (e: unknown) => void = () => undefined;
    const compartir = vi.fn(() => new Promise<void>((_, no) => (cerrar = no)));
    const m = mundo({ enApp: true, ua: "Mozilla/5.0 (iPhone; CPU iPhone OS 16_6 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Instagram 300.0.0.0", compartir });
    iniciarCuponDelEnlace(m.env);
    franja()?.querySelector("button")?.click();
    expect(compartir).toHaveBeenCalledTimes(1);
    expect(franja()?.querySelector("button")?.textContent).toBe("Abrir en el navegador");
    expect(franja()?.querySelector("button")?.hasAttribute("aria-busy")).toBe(false);
    cerrar(new DOMException("cerrado", "AbortError"));
    await vi.waitFor(() => expect(franja()?.textContent).toContain(TEXTOS_DE_ABRIR.es.noSalioCompartir));
    expect(franja()?.querySelector("button")?.textContent).toBe("Abrir en el navegador");
    expect(m.copiados).toEqual([]);
  });

  it("fuera de una app no hay Abrir en el navegador", () => {
    const m = mundo({ ua: ANDROID_INSTAGRAM });
    iniciarCuponDelEnlace(m.env);
    expect(franja()?.dataset.modo).toBe("entrar");
    expect(franja()?.textContent).not.toContain("Abrir en el navegador");
  });

  it("con una billetera propia dice que no hace falta cupón, y no lo borra", () => {
    const m = mundo();
    iniciarCuponDelEnlace(m.env);
    sesion(m, { pollar: false });
    expect(franja()?.dataset.modo).toBe("propia");
    expect(franja()?.textContent).toContain(ES.altaConBilleteraPropia);
    expect(cuponGuardado(m.env.almacen)).toBe(CODIGO);
    franja()?.querySelector("button")?.click();
    expect(franja()).toBeNull();
  });

  it("mientras la cuenta se retoma no se muestra la franja de entrar", () => {
    const m = mundo();
    m.estado.ocupada = true;
    iniciarCuponDelEnlace(m.env);
    expect(franja()).toBeNull();
    m.estado.ocupada = false;
    sesion(m, null);
    expect(franja()?.dataset.modo).toBe("entrar");
  });

  it("al cerrar la sesión en esta página, el cupón se olvida; al cargar sin sesión, no", () => {
    const m = mundo({ fragmento: "" });
    guardarCupon(CODIGO, m.env.almacen);
    iniciarCuponDelEnlace(m.env);
    // Volvió de Google sin sesión todavía (la inicial es null): el cupón sigue.
    sesion(m, null);
    expect(cuponGuardado(m.env.almacen)).toBe(CODIGO);
    sesion(m, { pollar: true });
    sesion(m, null);
    expect(cuponGuardado(m.env.almacen)).toBeNull();
    expect(franja()).toBeNull();
  });

  it("si el cupón no se pudo guardar, la dirección se queda como estaba", () => {
    const m = mundo({ almacen: "nulo" });
    iniciarCuponDelEnlace(m.env);
    sesion(m, { pollar: true });
    expect(m.reemplazos).toEqual([]);
    expect(franja()).toBeNull();
  });

  it("la franja cambia de idioma sin recargar", () => {
    const m = mundo();
    iniciarCuponDelEnlace(m.env);
    setLang("en");
    expect(franja()?.textContent).toContain((T.en as Record<string, string>).altaFranja);
  });
});

describe("con la bandera apagada no se mira nada", () => {
  it("ni se guarda, ni se toca la dirección, ni hay franja", () => {
    const m = mundo({ activo: false, sesion: { pollar: true } });
    iniciarCuponDelEnlace(m.env);
    sesion(m, { pollar: true });
    expect(m.datos.has(CLAVE_CUPON)).toBe(false);
    expect(m.reemplazos).toEqual([]);
    expect(m.dir.fragmento).toContain(CODIGO);
    expect(franja()).toBeNull();
  });
});
