// @vitest-environment jsdom
import { webcrypto } from "node:crypto";
import { TextEncoder } from "node:util";
import { afterEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { TEXTOS, paginaCelular } from "../../workers/sala/src/pagina";
import { cifrarNombre, descifrarNombre, huellaNombre } from "./cifra";
import { nombreLimpio, comprobarNombre } from "./filtro";
import { MAX_PUNTOS_POR_LETRA, acortarSinCortarPalabras, entraEnLaSala } from "./nombre-de-sala";

/** La página real, con su documento y sus servicios de navegador simulados. Ninguna prueba sale a la red. */
const ID = "AbCd1234";
const CLAVE = "A".repeat(22);
const LLAVE = "B".repeat(22);
const CLAVE_LOCAL = `tk-sala:${ID}`;

class AlmacenFalso implements Storage {
  private readonly datos = new Map<string, string>();

  constructor(private readonly roto = false) {}

  private usar(): void {
    if (this.roto) throw new Error("sin almacenamiento");
  }

  get length(): number {
    this.usar();
    return this.datos.size;
  }

  clear(): void {
    this.usar();
    this.datos.clear();
  }

  getItem(k: string): string | null {
    this.usar();
    return this.datos.get(k) ?? null;
  }

  key(i: number): string | null {
    this.usar();
    return [...this.datos.keys()][i] ?? null;
  }

  removeItem(k: string): void {
    this.usar();
    this.datos.delete(k);
  }

  setItem(k: string, v: string): void {
    this.usar();
    this.datos.set(k, String(v));
  }
}

function conRecuerdo(nombre = "Ana"): AlmacenFalso {
  const almacen = new AlmacenFalso();
  almacen.setItem(CLAVE_LOCAL, JSON.stringify({ llave: LLAVE, nombre, hora: Date.now() }));
  return almacen;
}

function respuesta(status: number, cuerpo: unknown = {}): Response {
  return { status, json: async () => cuerpo } as Response;
}

describe("el teléfono ofrece el nombre guardado (issue 589)", () => {
  it("el campo del nombre pide el nombre, y el formulario no apaga el autocompletado", () => {
    const doc = new DOMParser().parseFromString(paginaCelular(), "text/html");
    const campo = doc.getElementById("n");
    expect(campo?.getAttribute("autocomplete")).toBe("name");
    expect(campo?.getAttribute("autocapitalize")).toBe("words");
    expect(doc.getElementById("f")?.hasAttribute("autocomplete")).toBe(false);
  });
});

/** El de verdad: una prueba le saca el suyo a la página. */
const Corte = AbortController;
let anterior = new Corte();
function montar(almacen: Storage, fetchFalso: typeof fetch, idioma: "es" | "en" = "es", marca = "&t=60"): void {
  // El QR de una pantalla de ahora lleva `t=60`: nombres de hasta 60 letras. Sin esa marca es el de una pantalla anterior.
  window.history.replaceState({}, "", `/${ID}?lang=${idioma}${marca}#${CLAVE}`);
  const html = paginaCelular();
  const parsed = new DOMParser().parseFromString(html, "text/html");
  const js = parsed.querySelector("script")?.textContent ?? "";
  document.head.innerHTML = parsed.head.innerHTML;
  document.body.innerHTML = parsed.body.innerHTML;
  // La página anterior deja de escuchar, como cuando se cierra.
  anterior.abort();
  anterior = new Corte();
  const { signal } = anterior, escuchar = document.addEventListener.bind(document);
  document.addEventListener = (que: string, f: EventListenerOrEventListenerObject) => escuchar(que, f, { signal });
  // `online` se oye en la ventana, que es la misma para todas las páginas de prueba.
  const enLaVentana = window.addEventListener.bind(window);
  window.addEventListener = (que: string, f: EventListenerOrEventListenerObject) => enLaVentana(que, f, { signal });
  // Cada página toca solo lo suyo, y sus relojes se van con ella. Pregunta cada cuatro segundos: la de una prueba que ya terminó buscaba
  // sus piezas en la que sigue, o en ninguna.
  const suyas = new Map([...document.body.querySelectorAll("[id]")].map((x) => [x.id, x]));
  const pagina = new Proxy(document, {
    get(d, k) {
      if (k === "getElementById") return (cual: string) => suyas.get(cual) ?? null;
      const v: unknown = Reflect.get(d, k, d);
      return typeof v === "function" ? v.bind(d) : v;
    },
  });
  const ponerReloj = (f: () => void, ms?: number) => setTimeout(() => signal.aborted || f(), ms);
  // Se pasan explícitamente hasta los globales que usa el script: el almacenamiento y fetch son siempre de mentira.
  new Function("window", "document", "location", "navigator", "localStorage", "fetch", "crypto", "btoa", "atob", "TextEncoder", "setTimeout", js)(
    window,
    pagina,
    window.location,
    window.navigator,
    almacen,
    fetchFalso,
    webcrypto,
    window.btoa.bind(window),
    window.atob.bind(window),
    TextEncoder,
    ponerReloj,
  );
  document.addEventListener = escuchar;
  window.addEventListener = enLaVentana;
}

function el<T extends HTMLElement = HTMLElement>(id: string): T {
  return document.getElementById(id) as T;
}

async function enviar(nombre: string): Promise<void> {
  el<HTMLInputElement>("n").value = nombre;
  el<HTMLFormElement>("f").dispatchEvent(new window.Event("submit", { bubbles: true, cancelable: true }));
  await vi.waitFor(() => expect(el<HTMLButtonElement>("b").disabled).toBe(false));
}

function esperarListo(nombre: string): void {
  expect(el("form").hidden).toBe(true);
  expect(el("hecho").hidden).toBe(false);
  expect(el("hy").textContent).toBe(TEXTOS.es.ya.replace("{nombre}", nombre));
  expect(el("hb").textContent).toBe(TEXTOS.es.listoB);
  expect(el<HTMLButtonElement>("o").textContent).toBe(TEXTOS.es.corregir);
}

function esperarFormulario(mensaje: string): void {
  expect(el("form").hidden).toBe(false);
  expect(el("hecho").hidden).toBe(true);
  expect(el("msg").textContent).toBe(mensaje);
  expect(el("msg").className).toBe("mal");
  expect(el<HTMLButtonElement>("b").disabled).toBe(false);
}

afterEach(() => {
  vi.unstubAllGlobals();
  anterior.abort();
  document.body.innerHTML = "";
});

describe("los estados de la página del celular", () => {
  it("en la primera pantalla la única tecla es Sumarme: Términos es una palabra al pie, sin caja ni azul, con lugar para el dedo", () => {
    montar(new AlmacenFalso(), vi.fn(async () => respuesta(200)) as unknown as typeof fetch);
    expect([...el("form").querySelectorAll("button, .btn")].filter((x) => !(x as HTMLElement).hidden).map((x) => x.id)).toEqual(["b"]);
    const tm = el<HTMLAnchorElement>("tm"), como = getComputedStyle(tm);
    expect([tm.textContent, tm.className, new URL(tm.href).pathname]).toEqual([TEXTOS.es.terminos, "", "/terminos.html"]);
    expect([como.minHeight, como.textDecoration, como.color]).toEqual(["48px", "none", getComputedStyle(document.body).color]);
  });

  it("la primera alta con 201 queda lista y el único botón conserva el nombre al corregir", async () => {
    const almacen = new AlmacenFalso();
    const pedir = vi.fn(async () => respuesta(201, { n: 1 }));
    montar(almacen, pedir as unknown as typeof fetch);
    await enviar("Ana");
    esperarListo("Ana");
    expect(el("sr").hidden).toBe(true);
    // Al abrir mira si el QR sigue, después el alta, y desde ahí pregunta qué dijo la pantalla.
    expect(pedir.mock.calls.map((c: unknown[]) => c[0])).toEqual(["/v1/sala/AbCd1234/publico", "/v1/sala/AbCd1234", "/v1/sala/AbCd1234/anuncio"]);
    expect(JSON.parse(almacen.getItem(CLAVE_LOCAL) ?? "{}")).toMatchObject({ nombre: "Ana", ns: [1] });
    // El lector de pantalla sigue en lo que pasó, no en un botón de más abajo.
    expect(document.activeElement?.id).toBe("ht");
    const botones = [...el("hecho").querySelectorAll("button")];
    expect(botones).toHaveLength(1);
    expect(botones[0]?.id).toBe("o");
    botones[0]?.click();
    expect(el("form").hidden).toBe(false);
    expect(el<HTMLInputElement>("n").value).toBe("Ana");
  });

  it("si el QR ya se cerró, lo dice al cargar y no deja escribir", async () => {
    const pedir = vi.fn(async () => respuesta(404, { error: "no-existe" }));
    montar(new AlmacenFalso(), pedir as unknown as typeof fetch);
    await vi.waitFor(() => expect(el("msg").textContent).toBe(TEXTOS.es.cerrada));
    expect(el("msg").className).toBe("mal");
    expect(el<HTMLInputElement>("n").disabled).toBe(true);
    expect(el<HTMLButtonElement>("b").disabled).toBe(true);
    expect(pedir).toHaveBeenNthCalledWith(1, "/v1/sala/AbCd1234/publico");
  });

  it("con el QR abierto, al cargar no dice nada", async () => {
    const pedir = vi.fn(async () => respuesta(200));
    montar(new AlmacenFalso(), pedir as unknown as typeof fetch);
    await vi.waitFor(() => expect(pedir).toHaveBeenCalledTimes(1));
    expect(el("msg").textContent).toBe("");
    expect(el<HTMLInputElement>("n").disabled).toBe(false);
  });

  it("sin conexión al cargar, no dice nada y deja escribir", async () => {
    const pedir = vi.fn(async () => {
      throw new TypeError("sin conexión");
    });
    montar(new AlmacenFalso(), pedir as unknown as typeof fetch);
    await vi.waitFor(() => expect(pedir).toHaveBeenCalledTimes(1));
    expect(el("msg").textContent).toBe("");
    expect(el<HTMLButtonElement>("b").disabled).toBe(false);
  });

  it("una recarga usa el recuerdo, solo pregunta qué dijo la pantalla y permite corregir ese mismo nombre", () => {
    const pedir = vi.fn(async () => respuesta(201, { n: 1 }));
    montar(conRecuerdo(), pedir as unknown as typeof fetch);
    esperarListo("Ana");
    expect(pedir.mock.calls.map((c: unknown[]) => c[0])).toEqual(["/v1/sala/AbCd1234/anuncio"]);
    el<HTMLButtonElement>("o").click();
    expect(el<HTMLInputElement>("n").value).toBe("Ana");
  });

  it("corregir con 200 muestra y guarda el nombre nuevo", async () => {
    const almacen = conRecuerdo();
    const pedir = vi.fn(async () => respuesta(200, { n: 2, r: [1] }));
    montar(almacen, pedir as unknown as typeof fetch);
    el<HTMLButtonElement>("o").click();
    await enviar("Ana Pérez");
    esperarListo("Ana Pérez");
    const guardado = JSON.parse(almacen.getItem(CLAVE_LOCAL) ?? "{}") as { nombre?: string; llave?: string };
    expect(guardado.nombre).toBe("Ana Pérez");
    expect(guardado.llave).toBe(LLAVE);
    // Los números de antes también son suyos: con uno de esos puede estar en la ronda que corre.
    expect((guardado as { ns?: number[] }).ns).toEqual([1, 2]);
  });

  it("una sola letra no se manda: la lista del sorteo la saltaría", async () => {
    const pedir = vi.fn(async () => respuesta(200));
    montar(new AlmacenFalso(), pedir as unknown as typeof fetch);
    await enviar("王");
    expect(el("msg").textContent).toBe(TEXTOS.es.vacio);
    expect(pedir.mock.calls.some((c: unknown[]) => c[1] !== undefined)).toBe(false);
  });

  it("un repetido con 409 explica las dos posibilidades y deja el formulario disponible", async () => {
    const pedir = vi.fn(async () => respuesta(409, { error: "repetido" }));
    montar(new AlmacenFalso(), pedir as unknown as typeof fetch);
    await enviar("Ana");
    esperarFormulario(TEXTOS.es.repetido);
    expect(el("msg").textContent).toContain("Si ese nombre es el tuyo");
    expect(el("msg").textContent).toContain("Si es de otra persona");
  });

  it("el tope de correcciones con 429 pide ayuda y conserva el nombre escrito", async () => {
    const pedir = vi.fn(async () => respuesta(429, { error: "correcciones" }));
    montar(conRecuerdo(), pedir as unknown as typeof fetch);
    el<HTMLButtonElement>("o").click();
    await enviar("Ana Pérez");
    esperarFormulario(TEXTOS.es.correcciones);
    expect(el<HTMLInputElement>("n").value).toBe("Ana Pérez");
  });

  it("una sala llena deja el formulario disponible con su aviso", async () => {
    const pedir = vi.fn(async () => respuesta(429, { error: "llena" }));
    montar(new AlmacenFalso(), pedir as unknown as typeof fetch);
    await enviar("Ana");
    esperarFormulario(TEXTOS.es.llena);
  });

  it("una sala terminada con 404 borra el recuerdo y vuelve al formulario", async () => {
    const almacen = conRecuerdo();
    const pedir = vi.fn(async () => respuesta(404, { error: "no-existe" }));
    montar(almacen, pedir as unknown as typeof fetch);
    el<HTMLButtonElement>("o").click();
    await enviar("Ana Pérez");
    esperarFormulario(TEXTOS.es.cerrada);
    expect(almacen.getItem(CLAVE_LOCAL)).toBeNull();
  });

  it("sin conexión avisa y permite probar otra vez", async () => {
    const pedir = vi.fn(async () => {
      throw new TypeError("sin conexión");
    });
    montar(new AlmacenFalso(), pedir as unknown as typeof fetch);
    await enviar("Ana");
    esperarFormulario(TEXTOS.es.red);
  });

  /** Un alta que no contesta hasta que la cortan. Cada una avisa cuando salió: cifrar no usa los relojes de la prueba. */
  function altaMuda(despues: (vez: number) => Promise<Response> | null) {
    const altas: RequestInit[] = [];
    const pedir = vi.fn((_url: string, init?: RequestInit) => {
      if (init?.method !== "POST") return Promise.resolve(respuesta(200, { a: null }));
      altas.push(init);
      return despues(altas.length) ?? new Promise<Response>((_, no) => init.signal?.addEventListener("abort", () => no(new Error("corte"))));
    });
    const salio = async (vez: number): Promise<void> => {
      for (let i = 0; i < 2_000 && altas.length < vez; i++) await webcrypto.subtle.digest("SHA-256", new Uint8Array(0));
      expect(altas).toHaveLength(vez);
    };
    return { altas, pedir: pedir as unknown as typeof fetch, salio };
  }
  const tocarSumarme = (): void => {
    el<HTMLInputElement>("n").value = "Ana";
    el<HTMLFormElement>("f").dispatchEvent(new window.Event("submit", { bubbles: true, cancelable: true }));
  };

  it("al tocar Sumarme dice que está entrando, y si la red no contesta ni la segunda vez, lo suelta y lo dice", async () => {
    const { pedir, salio } = altaMuda(() => null);
    montar(new AlmacenFalso(), pedir);
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      tocarSumarme();
      expect([el("msg").textContent, el<HTMLButtonElement>("b").disabled]).toEqual([TEXTOS.es.entrando, true]);
      await salio(1);
      await vi.advanceTimersByTimeAsync(19_000);
      expect(el("msg").textContent).toBe(TEXTOS.es.entrando);
      await vi.advanceTimersByTimeAsync(1_000);
      await salio(2);
      await vi.advanceTimersByTimeAsync(20_000);
      esperarFormulario(TEXTOS.es.red);
    } finally {
      vi.useRealTimers();
    }
  });

  it("si el alta tardó de más y había entrado, la segunda vez con la misma llave se lo dice: no lee que no hay conexión estando adentro", async () => {
    const { altas, pedir, salio } = altaMuda((vez) => (vez === 2 ? Promise.resolve(respuesta(200, { n: 1 })) : null));
    montar(new AlmacenFalso(), pedir);
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      tocarSumarme();
      await salio(1);
      await vi.advanceTimersByTimeAsync(20_000);
      await salio(2);
    } finally {
      vi.useRealTimers();
    }
    await vi.waitFor(() => esperarListo("Ana"));
    const [una, otra] = altas.map((x) => JSON.parse(x.body as string) as { h: string; llave: string });
    expect([una?.llave, una?.h]).toEqual([otra?.llave, otra?.h]);
  });

  it("en un celular de antes, sin AbortController, también se suma, y si la red no contesta lo suelta igual", async () => {
    vi.stubGlobal("AbortController", undefined);
    montar(new AlmacenFalso(), vi.fn(async (_u: string, init?: RequestInit) => respuesta(init?.method === "POST" ? 201 : 200, init?.method === "POST" ? { n: 1 } : { a: null })) as unknown as typeof fetch);
    await enviar("Ana");
    esperarListo("Ana");
    const { altas, pedir, salio } = altaMuda(() => null);
    montar(new AlmacenFalso(), pedir);
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      tocarSumarme();
      await salio(1);
      await vi.advanceTimersByTimeAsync(20_000);
      await salio(2);
      await vi.advanceTimersByTimeAsync(20_000);
      esperarFormulario(TEXTOS.es.red);
    } finally {
      vi.useRealTimers();
    }
    expect(altas.map((x) => "signal" in x)).toEqual([false, false]);
  });

  it("sin almacenamiento la alta sigue y avisa que después no se podrá corregir desde ese celular", async () => {
    const pedir = vi.fn(async () => respuesta(201, { n: 1 }));
    montar(new AlmacenFalso(true), pedir as unknown as typeof fetch);
    expect(el("sr").hidden).toBe(false);
    await enviar("Ana");
    esperarListo("Ana");
    expect(el("sr").hidden).toBe(false);
    expect(el("sr").textContent).toBe(TEXTOS.es.sinRecuerdo);
    expect(el("a").textContent).toBe(TEXTOS.es.aviso);
  });

  it("el recuerdo y los avisos nuevos también se muestran en inglés", () => {
    montar(conRecuerdo(), vi.fn(async () => respuesta(200, { a: null })) as unknown as typeof fetch, "en");
    expect(el("hy").textContent).toBe(TEXTOS.en.ya.replace("{nombre}", "Ana"));
    expect(el("hb").textContent).toBe(TEXTOS.en.listoB);
    expect(document.documentElement.lang).toBe("en");
  });
});

describe("lo que dice la pantalla llega al celular (issue 593)", () => {
  /** Un celular sumado con estos números, y lo que la pantalla fue diciendo. */
  function conPantalla(ns: number[], nombre = "Ana Quispe", idioma: "es" | "en" = "es") {
    const almacen = new AlmacenFalso();
    almacen.setItem(CLAVE_LOCAL, JSON.stringify({ llave: LLAVE, nombre, hora: Date.now(), ...(ns.length ? { ns } : {}) }));
    let dicho: string | null = null, status = 200;
    let nueva: unknown = null;
    const pedir = vi.fn(async (_url?: string, init?: RequestInit) => (init?.method === "POST" ? respuesta(201, nueva) : respuesta(status, status === 200 ? { a: dicho } : { error: "no-existe" })));
    montar(almacen, pedir as unknown as typeof fetch, idioma);
    const mirarOtraVez = async (): Promise<void> => {
      const antes = pedir.mock.calls.length;
      document.dispatchEvent(new Event("visibilitychange"));
      await vi.waitFor(() => expect(pedir.mock.calls.length).toBeGreaterThan(antes));
    };
    const abrir = vi.spyOn(webcrypto.subtle, "decrypt");
    return {
      /** Vuelve cuando la página ya leyó lo que se le dijo, le sirva o no. */
      async dice(x: unknown): Promise<void> {
        dicho = await cifrarNombre(CLAVE, JSON.stringify(x));
        const antes = abrir.mock.calls.length;
        await mirarOtraVez();
        await vi.waitFor(() => expect(abrir.mock.calls.length).toBeGreaterThan(antes));
        await Promise.allSettled(abrir.mock.results.map((r) => r.value as Promise<unknown>));
        await new Promise((r) => setTimeout(r, 0));
      },
      async cierran(): Promise<void> {
        status = 404;
        await mirarOtraVez();
      },
      /** Lo que contesta la sala a un alta. */
      alta: (x: unknown) => void (nueva = x),
      contesta: (con: number) => void (status = con),
      mirarOtraVez,
      pedir,
    };
  }
  const ve = (): [string | undefined, string | null, string | null] => [el("hecho").dataset.va, el("ht").textContent, el("hb").textContent];

  it("la ronda empieza con esta persona adentro, y a quien salió se lo dice a él, con su nombre", async () => {
    const c = conPantalla([3]);
    await c.dice({ e: "corre", van: [1, 3] });
    expect(ve()).toEqual(["corre", TEXTOS.es.corre, TEXTOS.es.correB]);
    await c.dice({ e: "salio", van: [1, 3], salen: [3], dicen: ["Ana Quispe"], k: 1 });
    expect(ve()).toEqual(["saliste", TEXTOS.es.saliste, TEXTOS.es.salisteB]);
    expect(el("hy").textContent).toBe("Ana Quispe");
    expect(el("oir").textContent).toBe(`${TEXTOS.es.saliste}. Ana Quispe. ${TEXTOS.es.salisteB}`);
    // Aunque la pantalla vacíe la lista para otra gente, quien salió lo sigue viendo.
    await c.dice({ e: "salio", van: [1, 3], salen: [3], dicen: ["Ana Quispe"], k: 1, desde: 9 });
    expect([el("hecho").dataset.va, el("o").textContent]).toEqual(["saliste", TEXTOS.es.otraVez]);
  });

  it("a quien no salió le dice quién, también si son varios o alguien se escribió a mano", async () => {
    const c = conPantalla([3]);
    await c.dice({ e: "salio", van: [1, 3], salen: [], dicen: ["Beto Rojas"], k: 1 });
    expect(ve()).toEqual(["salio", "Salió Beto Rojas", TEXTOS.es.salioB]);
    await c.dice({ e: "salio", van: [1, 3], salen: [1], dicen: ["Beto Rojas", "Nora Paz"], k: 5 });
    expect(ve()[1]).toBe("Salieron Beto Rojas, Nora Paz y 3 más");
    // Lo que no entra de un vistazo va con letra más chica.
    expect(el("ht").className).toBe("largo");
    await c.dice({ e: "salio", van: [1, 3], salen: [], dicen: ["Beto Rojas"], k: 1 });
    expect(el("ht").className).toBe("");
  });

  it("a quien no está en la lista se lo dice, con lo que puede hacer, y nunca le promete la ronda que sigue", async () => {
    const c = conPantalla([3]);
    for (const x of [{ e: "espera", van: [] }, { e: "corre", van: [1] }, { e: "salio", van: [1], salen: [1], dicen: ["Beto"], k: 1 }]) {
      await c.dice({ ...x, no: [3] });
      expect(ve(), x.e).toEqual(["no", TEXTOS.es.no, TEXTOS.es.noB]);
      expect([el("o").className, el("h").className]).toEqual(["", "btn suave"]);
    }
    // La jugó y lo quitaron después: lee quién salió, y que en la que sigue no está.
    await c.dice({ e: "salio", van: [1, 3], salen: [1], dicen: ["Beto"], k: 1, no: [3] });
    expect(ve()).toEqual(["salio", "Salió Beto", `${TEXTOS.es.no}. ${TEXTOS.es.noB}`]);
    // Corrigió su nombre: el número que quedó afuera es el de antes.
    const d = conPantalla([3, 8]);
    await d.dice({ e: "corre", van: [1], no: [3] });
    expect(ve()[0]).toBe("sigue");
    expect([el("o").className, el("h").className]).toEqual(["suave", "btn suave"]);
  });

  it("lo que lleva a otra página no es lo grande mientras el QR siga abierto: tampoco para quien salió, que tiene que mostrar esa pantalla", async () => {
    const c = conPantalla([3]), deColor = (): boolean => !el("h").classList.contains("suave");
    expect(deColor()).toBe(false);
    for (const x of [{ e: "corre", van: [3] }, { e: "salio", van: [3], salen: [], dicen: ["Beto"], k: 1 }, { e: "salio", van: [3], salen: [3], dicen: ["Ana Quispe"], k: 1 }]) {
      await c.dice(x);
      expect(deColor(), JSON.stringify(x)).toBe(false);
    }
    await c.cierran();
    await vi.waitFor(() => expect(deColor()).toBe(true));
  });

  it("corregir su nombre se puede dejar sin mandar nada, y no le dice que se sume a quien ya está", async () => {
    const c = conPantalla([3]);
    await c.dice({ e: "corre", van: [3] });
    el("o").click();
    expect([el("t").textContent, el("b").textContent, el("g").hidden, el("v").hidden, el("v").textContent]).toEqual([TEXTOS.es.corregir, TEXTOS.es.cambiar, true, false, TEXTOS.es.volver]);
    el("v").click();
    expect([el("form").hidden, el("hecho").hidden, ve()[0], document.activeElement?.id]).toEqual([true, false, "corre", "ht"]);
    expect(c.pedir.mock.calls.filter(([, i]) => i?.method === "POST")).toEqual([]);
    // Quien vuelve a jugar con gente nueva sí se suma, y también puede volver.
    await c.dice({ e: "espera", van: [], desde: 4 });
    el("o").click();
    expect([el("t").textContent, el("b").textContent, el("v").hidden]).toEqual([TEXTOS.es.titulo, TEXTOS.es.boton, false]);
    // También si había salido: sigue viendo que salió, y Jugar otra vez es sumarse.
    el("v").click();
    await c.dice({ e: "salio", van: [3], salen: [3], dicen: ["Ana Quispe"], k: 1, desde: 4 });
    expect([ve()[0], el("o").textContent]).toEqual(["saliste", TEXTOS.es.otraVez]);
    el("o").click();
    expect([el("t").textContent, el("b").textContent]).toEqual([TEXTOS.es.titulo, TEXTOS.es.boton]);
  });

  it("si sale su nombre mientras lo corrige, la página vuelve sola a decírselo. Lo demás no lo interrumpe", async () => {
    const c = conPantalla([3]);
    await c.dice({ e: "corre", van: [3] });
    el("o").click();
    await c.dice({ e: "corre", van: [1, 3] });
    expect([el("form").hidden, el("oir").textContent]).toEqual([false, ""]);
    await c.dice({ e: "salio", van: [1, 3], salen: [3], dicen: ["Ana Quispe"], k: 1 });
    expect([el("form").hidden, ve()[0], document.activeElement?.id]).toEqual([true, "saliste", "ht"]);
    // Desde ahí también puede corregir, sin que lo devuelva.
    el("o").click();
    await c.dice({ e: "salio", van: [1, 3], salen: [3], dicen: ["Ana Quispe"], k: 1, no: [9] });
    expect(el("form").hidden).toBe(false);
  });

  it("lo que se le dijo al lector de pantalla no se queda viejo al sumarse otra vez, y lo que sigue se vuelve a decir", async () => {
    const c = conPantalla([3]);
    await c.dice({ e: "espera", van: [], desde: 4 });
    expect(el("oir").textContent).toContain(TEXTOS.es.nueva);
    c.alta({ n: 9 });
    el("o").click();
    expect(el("oir").textContent).toBe("");
    await enviar("Ana Quispe");
    expect([ve()[0], el("oir").textContent]).toEqual(["listo", ""]);
    await c.dice({ e: "espera", van: [], desde: 10 });
    expect(el("oir").textContent).toContain(TEXTOS.es.nueva);
  });

  it("sin señal lo dice, no promete nada, y al volver pregunta enseguida", async () => {
    const c = conPantalla([3]);
    await c.dice({ e: "corre", van: [3] });
    c.contesta(503);
    await vi.waitFor(async () => {
      await c.mirarOtraVez();
      expect(ve()).toEqual(["corre", TEXTOS.es.corre, TEXTOS.es.sinSenal]);
    });
    expect(el("oir").textContent).toContain(TEXTOS.es.sinSenal);
    c.contesta(200);
    window.dispatchEvent(new Event("online"));
    await vi.waitFor(() => expect(ve()).toEqual(["corre", TEXTOS.es.corre, TEXTOS.es.correB]));
  });

  it("a quien se anota con la ronda andando le dice que entra en la que sigue, y no que ya está en esta", async () => {
    const c = conPantalla([7]);
    await c.dice({ e: "corre", van: [1, 3] });
    expect(ve()).toEqual(["sigue", TEXTOS.es.sigue, TEXTOS.es.sigueB]);
    await c.dice({ e: "salio", van: [1, 3], salen: [1], dicen: ["Beto Rojas"], k: 1 });
    expect(ve()).toEqual(["sigue", TEXTOS.es.sigue, TEXTOS.es.sigueB]);
    // No vio esa ronda: quién salió no se lo cuenta ningún texto, tampoco al lector de pantalla.
    expect([el("hecho").textContent, el("oir").textContent].join()).not.toContain("Beto");
    await c.dice({ e: "corre", van: [1, 3, 7] });
    expect(ve()[0]).toBe("corre");
  });

  it("quien corrigió su nombre con la ronda andando sigue siendo el mismo", async () => {
    const c = conPantalla([3, 8]);
    await c.dice({ e: "salio", van: [1, 3], salen: [3], dicen: ["Ana"], k: 1 });
    expect(ve()[0]).toBe("saliste");
  });

  it("quien cambia su nombre con la ronda andando, o con una ya terminada, ve con cuál quedó hasta que la pantalla pasa a otra cosa", async () => {
    const seVe = (): boolean => getComputedStyle(el("hy")).display !== "none", quedo = TEXTOS.es.ya.replace("{nombre}", "Ana Pérez");
    const casos = [
      { dice: { e: "corre", van: [3] }, va: "corre", y: `${quedo} ${TEXTOS.es.cambioB}`, despues: { e: "salio", van: [3], salen: [], dicen: ["Beto"], k: 1 } },
      { dice: { e: "salio", van: [3], salen: [], dicen: ["Beto"], k: 1 }, va: "salio", y: quedo, despues: { e: "corre", van: [3, 8] } },
      { dice: { e: "corre", van: [1] }, va: "sigue", y: quedo, despues: { e: "corre", van: [1, 8] } },
    ];
    for (const { dice, va, y, despues } of casos) {
      const c = conPantalla([3]);
      await c.dice(dice);
      expect([ve()[0], seVe()], va).toEqual([va, false]);
      c.alta({ n: 8, r: [3] });
      el("o").click();
      await enviar("Ana Pérez");
      expect([ve()[0], seVe(), el("hy").textContent], va).toEqual([va, true, y]);
      expect(el("oir").textContent, va).toContain(y);
      // La compu saca el de antes: no es una ronda nueva, y se sigue viendo.
      await c.dice({ ...dice, no: [3] });
      expect([ve()[0], seVe()], va).toEqual([va, true]);
      await c.dice(despues);
      expect(seVe(), va).toBe(false);
    }
  });

  it("hasta saber qué dijo la pantalla no afirma que esté en la ronda: puede haber llegado tarde, y sin señal eso quedaba escrito", async () => {
    const c = conPantalla([7]);
    expect(ve()).toEqual(["listo", TEXTOS.es.anotado, TEXTOS.es.listoB]);
    // Con quién se anotó se lee una sola vez, en el renglón de abajo.
    expect(el("hecho").textContent?.match(/te anotaste/g)).toHaveLength(1);
    // La pantalla no dijo nada todavía, pero la sala contestó: no hay ninguna ronda andando.
    await vi.waitFor(() => expect(ve()).toEqual(["listo", TEXTOS.es.listo, TEXTOS.es.listoB]));
    expect(c.pedir).toHaveBeenCalled();
    montar(new AlmacenFalso(), vi.fn(async (_u: string, init?: RequestInit) => respuesta(init?.method === "POST" ? 201 : 503, { n: 7 })) as unknown as typeof fetch);
    await enviar("Ana");
    await vi.waitFor(() => {
      window.dispatchEvent(new Event("online"));
      expect(el("hb").textContent).toBe(TEXTOS.es.sinSenal);
    });
    expect(el("ht").textContent).toBe(TEXTOS.es.anotado);
  });

  it("si su nombre ya estaba escrito a mano se lo dice, con lo que puede hacer, y si sale ese nombre no le dice que salió él", async () => {
    const c = conPantalla([3]);
    await c.dice({ e: "espera", van: [], igual: [3] });
    expect(ve()).toEqual(["listo", TEXTOS.es.listo, TEXTOS.es.igual]);
    await c.dice({ e: "corre", van: [1], igual: [3] });
    expect(ve()).toEqual(["sigue", TEXTOS.es.sigue, TEXTOS.es.igual]);
    // Cuál es ese nombre se lee ahí mismo.
    expect(getComputedStyle(el("hy")).display).not.toBe("none");
    await c.dice({ e: "salio", van: [1, 3], salen: [], quizas: [3], dicen: ["Ana Quispe"], k: 1, igual: [3] });
    expect(ve()).toEqual(["salio", "Salió Ana Quispe", TEXTOS.es.quizas]);
  });

  it("si la pantalla empieza con gente nueva, a los de antes no les dice que están adentro", async () => {
    const c = conPantalla([3]);
    await c.dice({ e: "espera", van: [], desde: 4 });
    expect(ve()).toEqual(["nueva", TEXTOS.es.nueva, TEXTOS.es.nuevaB]);
    expect([el("o").textContent, el("o").className]).toEqual([TEXTOS.es.otraVez, ""]);
    el("o").click();
    expect([el("form").hidden, el<HTMLInputElement>("n").value]).toEqual([false, "Ana Quispe"]);
  });

  it("quien vuelve a jugar con la gente nueva entra de nuevo: lo de la ronda anterior ya no es suyo", async () => {
    const c = conPantalla([3]);
    await c.dice({ e: "salio", van: [3], salen: [1], dicen: ["Beto"], k: 1, desde: 4 });
    expect(ve()[0]).toBe("nueva");
    c.alta({ n: 9 });
    el("o").click();
    await enviar("Ana Quispe");
    // Quién salió en el grupo de antes no es de la gente nueva: ya está en la ronda, y nadie jugó todavía.
    expect(ve()).toEqual(["listo", TEXTOS.es.listo, TEXTOS.es.listoB]);
    await c.dice({ e: "corre", van: [9], desde: 4 });
    expect(ve()[0]).toBe("corre");
  });

  it("con la gente nueva, quien llega después de una ronda de ellos lee que entra en la que sigue, sin quién salió", async () => {
    const c = conPantalla([12]);
    await c.dice({ e: "salio", van: [9, 10], salen: [9], dicen: ["Beto"], k: 1, desde: 4 });
    expect(ve()).toEqual(["sigue", TEXTOS.es.sigue, TEXTOS.es.sigueB]);
    expect(el("hecho").textContent).not.toContain("Beto");
  });

  it("al sumarse no promete decir quién salió: con una pantalla de antes eso no llega nunca", () => {
    conPantalla([3]);
    expect(ve()[0]).toBe("listo");
    expect(el("hb").textContent).not.toMatch(/quién salió/);
    expect(TEXTOS.en.listoB).not.toMatch(/picked/);
  });

  it("con la sala llena dice qué hacer, en los dos idiomas", () => {
    expect([TEXTOS.es.llena, TEXTOS.en.llena]).toEqual(["La sala está llena. Avisale a quien atiende.", "The room is full. Tell whoever is running the booth."]);
  });

  it("si toca Jugar otra vez y su lugar de antes sigue en la sala, no le dice que está adentro: espera y entra sin tocar nada", async () => {
    const c = conPantalla([3]);
    await c.dice({ e: "salio", van: [3], salen: [3], dicen: ["Ana Quispe"], k: 1, desde: 4 });
    // La sala contesta el número de antes: la compu todavía no lo sacó.
    c.alta({ n: 3 });
    el("o").click();
    await enviar("Ana Quispe");
    expect(ve()).toEqual(["lugar", TEXTOS.es.lugar, TEXTOS.es.lugarB]);
    expect(el("o").hidden).toBe(true);
    c.alta({ n: 9 });
    await vi.waitFor(async () => {
      await c.mirarOtraVez();
      expect(ve()[0]).toBe("listo");
    });
    await c.dice({ e: "corre", van: [9], desde: 4 });
    expect([ve()[0], el("o").hidden]).toEqual(["corre", false]);
  });

  it("si mientras espera su lugar la sala se llena, deja de prometer que entra sin tocar nada, y dice qué hacer", async () => {
    const c = conPantalla([3]);
    await c.dice({ e: "espera", van: [], desde: 4 });
    c.alta({ n: 3 });
    el("o").click();
    await enviar("Ana Quispe");
    expect(ve()[0]).toBe("lugar");
    c.pedir.mockImplementation(async (_u?: string, init?: RequestInit) => (init?.method === "POST" ? respuesta(429, { error: "llena" }) : respuesta(200, { a: null })));
    await vi.waitFor(async () => {
      await c.mirarOtraVez();
      expect(ve()).toEqual(["nueva", TEXTOS.es.llenaT, TEXTOS.es.llenaB]);
    });
    expect([el("o").hidden, el("o").textContent]).toEqual([false, TEXTOS.es.otraVez]);
    expect(el("oir").textContent).toContain(TEXTOS.es.llenaT);
  });

  it("si en un minuto no le hicieron lugar, no lo sigue prometiendo: dice a quién avisar y se puede tocar, y si entra lo dice", async () => {
    const c = conPantalla([3]);
    await c.dice({ e: "espera", van: [], desde: 4 });
    c.alta({ n: 3 });
    el("o").click();
    await enviar("Ana Quispe");
    await c.mirarOtraVez();
    expect(ve()[0]).toBe("lugar");
    const hora = Date.now();
    const reloj = vi.spyOn(Date, "now").mockImplementation(() => hora + 61_000);
    onTestFinished(() => void reloj.mockRestore());
    await vi.waitFor(async () => {
      await c.mirarOtraVez();
      expect(ve()).toEqual(["nueva", TEXTOS.es.tardaT, TEXTOS.es.tardaB]);
    });
    expect([el("o").hidden, el("o").textContent]).toEqual([false, TEXTOS.es.otraVez]);
    expect(el("oir").textContent).toContain(TEXTOS.es.tardaT);
    // La compu volvió: entra sin tocar nada, como antes.
    c.alta({ n: 9 });
    await vi.waitFor(async () => {
      await c.mirarOtraVez();
      expect(ve()[0]).toBe("listo");
    });
  });

  it("a quien entra en la que sigue no le dice que hay una ronda andando: la de antes pudo haber terminado", () => {
    expect([TEXTOS.es.sigueB, TEXTOS.en.sigueB].join()).not.toMatch(/empezad|empezó|started/);
  });

  it("si no se sabe si el que salió es él, se lo dice: que avise a quien atiende", async () => {
    const c = conPantalla([3]);
    await c.dice({ e: "salio", van: [1, 3], salen: [], quizas: [3], dicen: ["Ana Rojas"], k: 1 });
    expect(ve()).toEqual(["salio", "Salió Ana Rojas", TEXTOS.es.quizas]);
    // La jugó sin saberse si era él, y después lo quitaron.
    await c.dice({ e: "salio", van: [1], salen: [], quizas: [3], dicen: ["Ana Rojas"], k: 1, no: [3] });
    expect(ve()[2]).toBe(`${TEXTOS.es.no}. ${TEXTOS.es.noB}`);
    await c.dice({ e: "salio", van: [1], salen: [], quizas: [3], dicen: ["Ana Rojas"], k: 1 });
    await c.cierran();
    await vi.waitFor(() => expect(ve()).toEqual(["salio", "Salió Ana Rojas", TEXTOS.es.quizas]));
  });

  it("si no se sabe si juega, no le dice que empezó su ronda ni que no está: que mire la pantalla y avise", async () => {
    const c = conPantalla([3]);
    await c.dice({ e: "corre", van: [1], quizas: [3] });
    expect(ve()).toEqual(["corre", TEXTOS.es.quizasT, TEXTOS.es.quizasB]);
    const x = conPantalla([3], "Ana", "en");
    await x.dice({ e: "corre", van: [1], quizas: [3] });
    expect(ve()).toEqual(["corre", TEXTOS.en.quizasT, TEXTOS.en.quizasB]);
  });

  it("si la sala no contesta, corta ese pedido antes de hacer otro, espera cada vez más y una respuesta lenta sirve", async () => {
    const c = conPantalla([3]);
    const cortes: AbortSignal[] = [];
    let contestar: ((r: Response) => void) | undefined;
    c.pedir.mockImplementation(async (_u?: string, init?: RequestInit) => {
      const corte = init?.signal as AbortSignal;
      cortes.push(corte);
      return new Promise<Response>((si, no) => {
        contestar = si;
        corte.addEventListener("abort", () => no(new Error("corte")));
      });
    });
    const sueltos = (): number => cortes.filter((x) => !x.aborted).length;
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      document.dispatchEvent(new Event("visibilitychange"));
      expect([cortes.length, sueltos()]).toEqual([1, 1]);
      await vi.advanceTimersByTimeAsync(12_000);
      expect([cortes.length, sueltos()]).toEqual([1, 0]);
      await vi.advanceTimersByTimeAsync(4_000);
      expect([cortes.length, sueltos()]).toEqual([2, 1]);
      // Tarda más de doce segundos, y su respuesta vale.
      const dato = await cifrarNombre(CLAVE, JSON.stringify({ e: "corre", van: [3] }));
      await vi.advanceTimersByTimeAsync(20_000);
      expect([cortes.length, sueltos()]).toEqual([2, 1]);
      contestar?.(respuesta(200, { a: dato }));
    } finally {
      vi.useRealTimers();
    }
    await vi.waitFor(() => expect(ve()[0]).toBe("corre"));
  });

  it("en un celular de antes, sin AbortController, lo que dice la pantalla llega igual, y una sala muda no lo deja sin preguntar", async () => {
    vi.stubGlobal("AbortController", undefined);
    const c = conPantalla([3]);
    await c.dice({ e: "corre", van: [3] });
    expect(ve()[0]).toBe("corre");
    let pedidos = 0;
    c.pedir.mockImplementation(() => (pedidos++, new Promise<Response>(() => undefined)));
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      document.dispatchEvent(new Event("visibilitychange"));
      await vi.advanceTimersByTimeAsync(12_000 + 4_000 + 25_000);
      expect([pedidos, ve()[2]]).toEqual([2, TEXTOS.es.sinSenal]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("sin respuesta durante media hora los pedidos se espacian: no se suma uno cada doce segundos", async () => {
    const c = conPantalla([3]);
    let pedidos = 0;
    c.pedir.mockImplementation(async (_u?: string, init?: RequestInit) => {
      pedidos++;
      return new Promise<Response>((_, no) => init?.signal?.addEventListener("abort", () => no(new Error("corte"))));
    });
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      document.dispatchEvent(new Event("visibilitychange"));
      await vi.advanceTimersByTimeAsync(1_800_000);
      // Uno cada 29 segundos al principio y cada 35 después. Antes, ciento cincuenta.
      expect(pedidos).toBeGreaterThan(40);
      expect(pedidos).toBeLessThan(65);
      expect(ve()[2]).toBe(TEXTOS.es.sinSenal);
    } finally {
      vi.useRealTimers();
    }
  });

  it("mientras el QR siga abierto pide dejar la página abierta, y lo que va a otra página está al final y se abre aparte", async () => {
    const c = conPantalla([3]);
    for (const [x, va] of [[{ e: "espera", van: [], no: [9] }, "listo"], [{ e: "corre", van: [3] }, "corre"], [{ e: "corre", van: [1] }, "sigue"], [{ e: "salio", van: [3], salen: [], dicen: ["Beto"], k: 1 }, "salio"]] as const) {
      await c.dice(x);
      expect(ve()[0]).toBe(va);
      expect(ve()[2], va).toMatch(/[Dd]ej[aá] esta página abierta/);
    }
    expect([el("hecho").lastElementChild?.id, el<HTMLAnchorElement>("h").target, el<HTMLAnchorElement>("h").rel]).toEqual(["h", "_blank", "noopener"]);
    await c.cierran();
    await vi.waitFor(() => expect(el<HTMLAnchorElement>("h").target).toBe(""));
    for (const l of [TEXTOS.en.listoB, TEXTOS.en.correB, TEXTOS.en.sigueB, TEXTOS.en.salioB]) expect(l).toMatch(/keep this page open/i);
  });

  it("si mientras espera su lugar quien atiende toca Deshacer, sigue adentro con el de antes", async () => {
    const c = conPantalla([3]);
    await c.dice({ e: "espera", van: [], desde: 4 });
    c.alta({ n: 3 });
    el("o").click();
    await enviar("Ana Quispe");
    expect(ve()[0]).toBe("lugar");
    await c.dice({ e: "espera", van: [] });
    expect(ve()).toEqual(["listo", TEXTOS.es.listo, TEXTOS.es.listoB]);
  });

  it("si cierran el QR lo dice y deja de preguntar, y quien salió lo sigue viendo", async () => {
    const c = conPantalla([3]);
    await c.cierran();
    await vi.waitFor(() => expect(ve()).toEqual(["cerro", TEXTOS.es.seCerro, TEXTOS.es.seCerroB]));
    // Corregir llevaría a un formulario que solo puede decir que está cerrado.
    expect(el("o").hidden).toBe(true);
    const pedidos = c.pedir.mock.calls.length;
    document.dispatchEvent(new Event("visibilitychange"));
    expect(c.pedir.mock.calls.length).toBe(pedidos);
    const g = conPantalla([3]);
    await g.dice({ e: "salio", van: [3], salen: [3], dicen: ["Ana Quispe"], k: 1 });
    await g.cierran();
    expect(ve()).toEqual(["saliste", TEXTOS.es.saliste, TEXTOS.es.salisteB]);
  });

  it("un anuncio roto, de otra clave o que no es de esta página no cambia nada", async () => {
    const c = conPantalla([3]);
    await c.dice({ e: "corre", van: [3] });
    for (const malo of [null, 7, { e: "otra" }, { e: "salio", van: "x", dicen: 4 }]) {
      await c.dice(malo);
      expect(el("ht").textContent, JSON.stringify(malo)).not.toMatch(/undefined|null|NaN|quien/);
    }
  });

  it("en inglés también, y un nombre con marcas se lee como texto", async () => {
    const c = conPantalla([3], "Ana", "en");
    await c.dice({ e: "salio", van: [3], salen: [], dicen: ["<b>Beto</b>"], k: 1 });
    expect(ve()).toEqual(["salio", "<b>Beto</b> was picked", TEXTOS.en.salioB]);
    expect(el("ht").children).toHaveLength(0);
    for (const x of Object.values(TEXTOS.en)) expect(x).toMatch(/^[\x20-\x7e]+$/);
    for (const x of [...Object.values(TEXTOS.es), ...Object.values(TEXTOS.en)]) expect(x).not.toMatch(/[;«»·—→]/);
  });
});

it("cada texto que usa la página existe en los dos idiomas, y ninguno sobra", () => {
  const usados = new Set([...paginaCelular().matchAll(/\bX\.(\w+)/g)].map((m) => m[1] ?? ""));
  for (const idioma of ["es", "en"] as const) expect(Object.keys(TEXTOS[idioma]).sort()).toEqual([...usados].sort());
});

/** Lo que la página mandó en sus altas: el nombre ya descifrado y su huella. */
async function lasAltas(pedir: ReturnType<typeof vi.fn>): Promise<{ nombre: string | null; h: string }[]> {
  const altas = pedir.mock.calls.filter((c) => (c[1] as RequestInit | undefined)?.method === "POST");
  return Promise.all(
    altas.map(async (c) => {
      const cuerpo = JSON.parse((c[1] as RequestInit).body as string) as { d: string; h: string };
      return { nombre: await descifrarNombre(CLAVE, cuerpo.d), h: cuerpo.h };
    }),
  );
}

describe("nombres de hasta 60 letras", () => {
  const angeles = "María de los Ángeles Fernández de Córdova y Villarroel";

  it("un nombre de 54 letras sale entero", async () => {
    const pedir = vi.fn(async () => respuesta(201, { n: 1 }));
    montar(new AlmacenFalso(), pedir as unknown as typeof fetch);
    await enviar(angeles);
    esperarListo(angeles);
    expect((await lasAltas(pedir)).map((a) => a.nombre)).toEqual([angeles]);
  });

  it("40, 41 y 60 letras salen enteras", async () => {
    for (const n of [40, 41, 60]) {
      const pedir = vi.fn(async () => respuesta(201, { n: 1 }));
      montar(new AlmacenFalso(), pedir as unknown as typeof fetch);
      await enviar("a".repeat(n));
      expect((await lasAltas(pedir)).map((a) => a.nombre), String(n)).toEqual(["a".repeat(n)]);
    }
  });

  it("las letras con tilde en dos caracteres cuentan una: 60 salen enteras", async () => {
    const nombre = "A\u0301".repeat(60);
    expect(nombre.length).toBe(120);
    const pedir = vi.fn(async () => respuesta(201, { n: 1 }));
    montar(new AlmacenFalso(), pedir as unknown as typeof fetch);
    await enviar(nombre);
    expect((await lasAltas(pedir)).map((a) => a.nombre)).toEqual([nombre]);
  });

  it("con el QR de una pantalla anterior (sin la marca) el campo corta en 40, como siempre: esa pantalla borraría lo más largo", async () => {
    const pedir = vi.fn(async () => respuesta(201, { n: 1 }));
    montar(new AlmacenFalso(), pedir as unknown as typeof fetch, "es", "");
    expect(el<HTMLInputElement>("n").maxLength).toBe(40);
    // Con la marca el campo deja escribir más de 60 para poder avisar.
    montar(new AlmacenFalso(), pedir as unknown as typeof fetch);
    expect(el<HTMLInputElement>("n").maxLength).toBeGreaterThanOrEqual(100);
  });

  it("el campo no corta nada por su cuenta: deja escribir más de 60 para poder avisar", () => {
    montar(new AlmacenFalso(), vi.fn(async () => respuesta(200)) as unknown as typeof fetch);
    expect(Number(el<HTMLInputElement>("n").getAttribute("maxlength"))).toBeGreaterThanOrEqual(100);
  });

  it("de 61 letras no manda nada: lo deja hasta la última palabra entera, lo dice, y el segundo toque lo manda", async () => {
    const largo = `${angeles} Quispe Mamani`; // 54 + 14 letras
    const pedir = vi.fn(async () => respuesta(201, { n: 1 }));
    montar(new AlmacenFalso(), pedir as unknown as typeof fetch);
    await enviar(largo);
    expect(await lasAltas(pedir)).toEqual([]);
    const campo = el<HTMLInputElement>("n").value;
    expect(Array.from(campo).length).toBeLessThanOrEqual(60);
    expect(largo.startsWith(campo)).toBe(true);
    expect(largo.charAt(campo.length)).toBe(" ");
    expect(campo).toBe(angeles);
    expect(el("msg").textContent).toBe(TEXTOS.es.acortado);
    expect(el("form").hidden).toBe(false);
    await enviar(campo);
    expect((await lasAltas(pedir)).map((a) => a.nombre)).toEqual([campo]);
  });

  it("lo cortado no termina en una palabra que pide otra, y corta igual que la pantalla", async () => {
    for (const largo of ["María de los Ángeles Guadalupe Fernández de Córdova y Aramayo viuda de Peñaranda", "Valentina Alejandra del Carmen Montenegro Villarroel de la Quintana", `${"y ".repeat(60)}Ana`]) {
      montar(new AlmacenFalso(), vi.fn(async () => respuesta(201, { n: 1 })) as unknown as typeof fetch);
      await enviar(largo);
      expect(el<HTMLInputElement>("n").value).toBe(acortarSinCortarPalabras(largo));
      expect(el<HTMLInputElement>("n").value).not.toMatch(/ (?:y|de|del|la)$/);
    }
  });

  it("mientras se escribe, al pasar las 60 dice el tope debajo del campo, y deja de decirlo al volver", () => {
    montar(new AlmacenFalso(), vi.fn(async () => respuesta(200)) as unknown as typeof fetch);
    const campo = el<HTMLInputElement>("n");
    campo.value = "a".repeat(61);
    campo.dispatchEvent(new window.Event("input", { bubbles: true }));
    expect(el("msg").textContent).toBe(TEXTOS.es.tope);
    expect(el("msg").className).toBe("mal");
    campo.value = "a".repeat(60);
    campo.dispatchEvent(new window.Event("input", { bubbles: true }));
    expect(el("msg").textContent).toBe("");
  });

  it("con 57 emojis (menos de 60 letras, pero más bytes de los que caben) no dice 60 letras: dice que no entra", () => {
    montar(new AlmacenFalso(), vi.fn(async () => respuesta(200)) as unknown as typeof fetch);
    const campo = el<HTMLInputElement>("n");
    campo.value = "🦙".repeat(57);
    campo.dispatchEvent(new window.Event("input", { bubbles: true }));
    expect(el("msg").textContent).toBe(TEXTOS.es.pesado);
    expect(el("msg").textContent).not.toContain("60");
    campo.value = "a".repeat(61);
    campo.dispatchEvent(new window.Event("input", { bubbles: true }));
    expect(el("msg").textContent).toBe(TEXTOS.es.tope);
    campo.value = "🦙".repeat(40);
    campo.dispatchEvent(new window.Event("input", { bubbles: true }));
    expect(el("msg").textContent).toBe("");
  });

  it("una letra con marcas apiladas de más no se manda, igual que en la pantalla", async () => {
    const zalgo = "a" + "́".repeat(MAX_PUNTOS_POR_LETRA);
    for (const nombre of [zalgo, `Ana ${zalgo}`, "Ana", "Á".repeat(60), "🦙".repeat(57), "🦙".repeat(56)]) {
      const pedir = vi.fn(async () => respuesta(201, { n: 1 }));
      montar(new AlmacenFalso(), pedir as unknown as typeof fetch);
      await enviar(nombre);
      const salio = (await lasAltas(pedir)).length > 0;
      expect(salio, nombre.slice(0, 12)).toBe(entraEnLaSala(nombreLimpio(nombre)));
    }
  });

  it("los dos avisos existen en inglés, sin tildes", () => {
    for (const k of ["tope", "acortado", "pesado"] as const) {
      expect(TEXTOS.en[k]).toMatch(/^[\x20-\x7e]+$/);
      expect(TEXTOS.es[k].length).toBeGreaterThan(10);
    }
    expect(TEXTOS.en.tope).toContain("60");
    expect(TEXTOS.es.tope).toContain("60");
  });
});

describe("la coma y sus parientes en el nombre", () => {
  it("una coma pasa a ser un espacio antes de mandarlo, y la huella es la del nombre sin coma", async () => {
    const pedir = vi.fn(async () => respuesta(201, { n: 1 }));
    montar(new AlmacenFalso(), pedir as unknown as typeof fetch);
    await enviar("Quispe Mamani, Juan");
    esperarListo("Quispe Mamani Juan");
    const [alta] = await lasAltas(pedir);
    expect(alta?.nombre).toBe("Quispe Mamani Juan");
    expect(alta?.h).toBe(await huellaNombre(CLAVE, "Quispe Mamani Juan"));
  });

  it("el punto y coma y el tabulador también, sin pegar las palabras", async () => {
    const pedir = vi.fn(async () => respuesta(201, { n: 1 }));
    montar(new AlmacenFalso(), pedir as unknown as typeof fetch);
    await enviar("Pérez;Ana\tMaría,Luz");
    expect((await lasAltas(pedir)).map((a) => a.nombre)).toEqual(["Pérez Ana María Luz"]);
  });

  it("una coma sola o solo comas no es un nombre", async () => {
    const pedir = vi.fn(async () => respuesta(201, { n: 1 }));
    montar(new AlmacenFalso(), pedir as unknown as typeof fetch);
    await enviar(" , ; ");
    expect(await lasAltas(pedir)).toEqual([]);
    expect(el("msg").textContent).toBe(TEXTOS.es.vacio);
  });

  it("la página y el filtro de la pantalla dejan el mismo nombre, para que la huella coincida en todas partes", async () => {
    for (const crudo of ["Quispe Mamani, Juan", "  Ana ,, Pérez  ", "A;B\tC", "María\u200b Luz", "Rojas,Mateo", "ÁNGEL, de la Cruz"]) {
      const pedir = vi.fn(async () => respuesta(201, { n: 1 }));
      montar(new AlmacenFalso(), pedir as unknown as typeof fetch);
      await enviar(crudo);
      const v = comprobarNombre(crudo);
      expect(v.estado === "descartar" ? null : v.nombre, crudo).toBe((await lasAltas(pedir))[0]?.nombre);
    }
  });
});
