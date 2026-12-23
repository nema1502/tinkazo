// @vitest-environment jsdom
import { webcrypto } from "node:crypto";
import { TextEncoder } from "node:util";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TEXTOS, paginaCelular } from "../../workers/sala/src/pagina";
import { descifrarNombre, huellaNombre } from "./cifra";
import { nombreLimpio, comprobarNombre } from "./filtro";
import { MAX_PUNTOS_POR_LETRA, entraEnLaSala } from "./nombre-de-sala";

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

function montar(almacen: Storage, fetchFalso: typeof fetch, idioma: "es" | "en" = "es", marca = "&t=60"): void {
  // El QR de una pantalla de ahora lleva `t=60`: nombres de hasta 60 letras. Sin esa marca es el de una pantalla anterior.
  window.history.replaceState({}, "", `/${ID}?lang=${idioma}${marca}#${CLAVE}`);
  const html = paginaCelular();
  const js = /<script>([\s\S]*)<\/script>/.exec(html)?.[1] ?? "";
  const parsed = new DOMParser().parseFromString(html, "text/html");
  document.head.innerHTML = parsed.head.innerHTML;
  document.body.innerHTML = parsed.body.innerHTML;
  // Se pasan explícitamente hasta los globales que usa el script: el almacenamiento y fetch son siempre de mentira.
  new Function("window", "document", "location", "navigator", "localStorage", "fetch", "crypto", "btoa", "atob", "TextEncoder", js)(
    window,
    document,
    window.location,
    window.navigator,
    almacen,
    fetchFalso,
    webcrypto,
    window.btoa.bind(window),
    window.atob.bind(window),
    TextEncoder,
  );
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
  document.body.innerHTML = "";
});

describe("los estados de la página del celular", () => {
  it("la primera alta con 201 queda lista y el único botón conserva el nombre al corregir", async () => {
    const almacen = new AlmacenFalso();
    const pedir = vi.fn(async () => respuesta(201, { n: 1 }));
    montar(almacen, pedir as unknown as typeof fetch);
    await enviar("Ana");
    esperarListo("Ana");
    expect(el("sr").hidden).toBe(true);
    expect(pedir).toHaveBeenCalledTimes(2);
    expect(pedir).toHaveBeenNthCalledWith(1, "/v1/sala/AbCd1234/publico");
    expect(JSON.parse(almacen.getItem(CLAVE_LOCAL) ?? "{}").nombre).toBe("Ana");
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

  it("una recarga usa el recuerdo, no pide nada y permite corregir ese mismo nombre", () => {
    const pedir = vi.fn(async () => respuesta(201, { n: 1 }));
    montar(conRecuerdo(), pedir as unknown as typeof fetch);
    esperarListo("Ana");
    expect(pedir).not.toHaveBeenCalled();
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
    montar(conRecuerdo(), vi.fn() as unknown as typeof fetch, "en");
    expect(el("hy").textContent).toBe(TEXTOS.en.ya.replace("{nombre}", "Ana"));
    expect(el("hb").textContent).toBe(TEXTOS.en.listoB);
    expect(document.documentElement.lang).toBe("en");
  });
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
