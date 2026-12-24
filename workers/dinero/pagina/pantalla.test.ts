// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { leerAparato } from "./aparato";
import { navegadorFalso, secretoDe, type Vez } from "./navegador-falso";
import { type Compartir, montar } from "./pantalla";
import { nuevaPrueba } from "./prueba";
import type { Idioma } from "./textos";

const A: Vez = { secreto: secretoDe(1) };
const B: Vez = { secreto: secretoDe(2) };
const NADA: Vez = { secreto: null };
const CANCELA: Vez = { secreto: null, error: "NotAllowedError" };
const CHROME_ANDROID = "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36";
const SAFARI_IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1";
const SAMSUNG = "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/29.0 Chrome/136.0.0.0 Mobile Safari/537.36";
const WINDOWS = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36";

function abrir(veces: Vez[], { ua = CHROME_ANDROID, idioma = "es" as Idioma, compartir = {} as Partial<Compartir>, sinHuellas = false, elOtro = false } = {}) {
  document.body.replaceChildren();
  const raiz = document.createElement("main");
  document.body.append(raiz);
  const mandados: { text: string; url?: string }[] = [];
  const copiados: string[] = [];
  const n = navegadorFalso(veces);
  const pagina = montar({
    raiz,
    prueba: nuevaPrueba(sinHuellas ? { ...n, credenciales: null } : n, () => "x"),
    aparato: () => leerAparato(ua, 5),
    compartir: { mandar: async (d) => void mandados.push(d), copiar: async (t) => void copiados.push(t), ...compartir },
    direccion: "https://dinero.example.org/",
    elOtro,
    idioma: { actual: idioma },
  });
  const botones = (): string[] => Array.from(raiz.querySelectorAll("section button"), (b) => b.textContent ?? "");
  const tocar = async (nombre: string): Promise<void> => {
    const b = Array.from(raiz.querySelectorAll("button")).find((x) => x.textContent === nombre);
    if (!b) throw new Error(`no está el botón ${nombre}: ${botones().join(", ")}`);
    b.click();
    await vi.waitFor(() => expect(raiz.getAttribute("aria-busy")).toBe("false"));
  };
  return { raiz, pagina, mandados, copiados, n, botones, tocar, titulo: () => raiz.querySelector("h1")?.textContent, texto: () => raiz.textContent ?? "" };
}

afterEach(() => vi.restoreAllMocks());

describe("la pantalla", () => {
  it("empieza diciendo qué es y que no mueve dinero, con una sola acción principal", () => {
    const p = abrir([]);
    expect(p.titulo()).toBe("Vamos a probar tu huella.");
    expect(p.texto()).toContain("No mueve dinero.");
    expect(p.botones()).toEqual(["Empezar", "Ya la hice en otro celular"]);
  });

  it("en dos toques dice que anda, dónde quedó y las seis letras, y manda el resultado", async () => {
    const p = abrir([A, A]);
    await p.tocar("Empezar");
    expect(p.titulo()).toBe("Otra vez, para comparar.");
    expect(document.activeElement).toBe(p.raiz.querySelector("h1"));
    await p.tocar("Seguir");
    expect(p.titulo()).toBe("Anda en este celular.");
    expect(p.texto()).toContain("Se copia con tu cuenta de Google.");
    const letras = p.raiz.querySelector(".letras strong")?.textContent ?? "";
    expect(letras).toMatch(/^[A-Z]{6}$/);
    await p.tocar("Mandar el resultado");
    expect(p.mandados[0]?.text.split("\n")).toEqual([
      "Prueba de la huella en Tinkazo",
      "Aparato: Android",
      "Navegador: Chrome 143",
      "Resultado: Anda. Dio siempre la misma llave.",
      "Dónde quedó: Se copia con tu cuenta de Google.",
      `Seis letras: ${letras}`,
    ]);
    await p.tocar("Mandar esta página");
    // En el otro celular el botón principal haría una huella nueva: el mensaje dice cuál tocar.
    expect(p.mandados[1]).toEqual({ text: "En tu otro celular, abrí esta página y tocá Ya la hice en otro celular.", url: "https://dinero.example.org/#otro" });
  });

  it("abierta en el otro celular, lo principal es usar la huella que llegó, y avisa que Empezar la cambia", async () => {
    const p = abrir([A], { elOtro: true });
    expect(p.raiz.querySelector(".principal")?.textContent).toBe("Ya la hice en otro celular");
    expect(p.botones()).toEqual(["Ya la hice en otro celular", "Empezar"]);
    expect(p.texto()).toContain("Si tocás Empezar, se cambia la huella del otro celular.");
    await p.tocar("Ya la hice en otro celular");
    await p.tocar("Empezar de nuevo");
    expect(p.raiz.querySelector(".principal")?.textContent).toBe("Ya la hice en otro celular");
  });

  it("quien ya la usó como la del otro celular, al volver a empezar no la cambia sin querer", async () => {
    const p = abrir([A]);
    expect(p.texto()).not.toContain("Si tocás Empezar");
    await p.tocar("Ya la hice en otro celular");
    await p.tocar("Empezar de nuevo");
    expect(p.raiz.querySelector(".principal")?.textContent).toBe("Ya la hice en otro celular");
    // Una huella sin copiar no llegó de otro celular: acá no hay nada que cuidar.
    const q = abrir([{ ...A, marcas: 0x05 }]);
    await q.tocar("Ya la hice en otro celular");
    await q.tocar("Empezar de nuevo");
    expect(q.raiz.querySelector(".principal")?.textContent).toBe("Empezar");
  });

  it("en cada paso hay una sola acción principal", async () => {
    const p = abrir([NADA, A, A]);
    const una = (): void => expect(p.raiz.querySelectorAll(".principal")).toHaveLength(1);
    una();
    await p.tocar("Empezar");
    una();
    await p.tocar("Seguir");
    expect(p.titulo()).toBe("Una más y listo.");
    una();
    await p.tocar("Seguir");
    una();
  });

  it("si quedó en un solo aparato, no manda a probar en otro celular", async () => {
    const p = abrir([{ ...A, marcas: 0x05 }, { ...A, marcas: 0x05 }], { ua: WINDOWS });
    await p.tocar("Empezar");
    await p.tocar("Seguir");
    expect(p.titulo()).toBe("Anda en esta compu.");
    expect(p.texto()).toContain("Quedó solo en este aparato.");
    expect(p.botones()).toEqual(["Mandar el resultado", "Empezar de nuevo"]);
  });

  it("dos llaves distintas: no dice que anda", async () => {
    const p = abrir([A, B]);
    await p.tocar("Empezar");
    await p.tocar("Seguir");
    expect(p.titulo()).toContain("Salieron dos llaves distintas.");
    expect(p.raiz.querySelector(".letras")).toBeNull();
  });

  it.each([
    ["Chrome en Android con Google", CHROME_ANDROID, NADA, "En este celular no se puede. No pasa nada, Tinkazo sigue igual."],
    ["Safari en iPhone, que a veces no dice quién la guarda", SAFARI_IPHONE, { ...NADA, modelo: "00".repeat(16) }, "En este celular no se puede. No pasa nada, Tinkazo sigue igual."],
    ["Chrome en Android con otro guardador", CHROME_ANDROID, { ...NADA, modelo: "53414d53554e47000000000000000000" }, "Así no se puede. No pasa nada, Tinkazo sigue igual."],
    ["Safari en iPhone con un guardador que no es el de Apple", SAFARI_IPHONE, { ...NADA, modelo: "ab".repeat(16) }, "Así no se puede. No pasa nada, Tinkazo sigue igual."],
    ["el navegador de Xiaomi", `${CHROME_ANDROID} XiaoMi/MiuiBrowser/14.36.0-gn`, NADA, "Así no se puede. No pasa nada, Tinkazo sigue igual."],
    ["otro navegador en Android", SAMSUNG, NADA, "Así no se puede. No pasa nada, Tinkazo sigue igual."],
    ["una compu", WINDOWS, NADA, "Así no se puede. No pasa nada, Tinkazo sigue igual."],
  ])("sin llave, dice que el celular no puede solo si probó con lo que mejor anda ahí: %s", async (_que, ua, vez, frase) => {
    const p = abrir([vez, vez], { ua });
    await p.tocar("Empezar");
    await p.tocar("Seguir");
    expect(p.titulo()).toBe(frase);
    expect(p.texto().includes("Puede andar")).toBe(frase.startsWith("Así"));
  });

  it("en el otro celular muestra las letras y pide compararlas: no dice que anda", async () => {
    const p = abrir([A]);
    await p.tocar("Ya la hice en otro celular");
    expect(p.titulo()).toBe("Mirá las letras del otro celular. Si son las mismas, anda.");
    await p.tocar("Mandar el resultado");
    expect(p.mandados[0]?.text).toContain("en el otro celular");
    expect(p.mandados[0]?.text).toContain("Hay que comparar las letras.");
  });

  it.each([
    ["Chrome en Android", CHROME_ANDROID, ""],
    ["Safari en iPhone", SAFARI_IPHONE, ""],
    ["otro navegador", SAMSUNG, "Abrí esta página en Chrome o en Safari."],
    ["una compu", WINDOWS, "Puede andar en tu celular."],
  ])("en el otro celular sin llave lo dice de esa huella, y no aconseja lo que ya se hizo: %s", async (_que, ua, consejo) => {
    const p = abrir([NADA], { ua });
    await p.tocar("Ya la hice en otro celular");
    expect(p.titulo()).toBe("Esta huella no da la llave acá. No pasa nada, Tinkazo sigue igual.");
    expect(p.texto()).not.toContain("guardás la huella");
    for (const c of ["Abrí esta página en Chrome o en Safari.", "Puede andar en tu celular."]) expect(p.texto().includes(c), c).toBe(c === consejo);
    await p.tocar("Mandar esta página");
    // Quien la abra de nuevo en este celular no tiene que hacer una huella nueva encima.
    expect(p.mandados[0]).toEqual({ text: "Probá tu huella en Tinkazo. No mueve dinero.", url: "https://dinero.example.org/#otro" });
  });

  it("cancelar deja probar otra vez, y a la segunda ofrece mandarlo igual", async () => {
    const p = abrir([CANCELA, CANCELA]);
    await p.tocar("Empezar");
    expect(document.activeElement?.textContent).toBe("No se terminó. Probá otra vez.");
    expect(p.botones()).toEqual(["Empezar", "Ya la hice en otro celular"]);
    await p.tocar("Empezar");
    expect(p.botones()).toEqual(["Empezar", "Ya la hice en otro celular", "Mandar esta página", "Mandar el resultado"]);
    await p.tocar("Mandar el resultado");
    expect(p.mandados[0]?.text).toContain("Resultado: No se pudo terminar al crearla. No sabemos por qué.");
  });

  it("lo que no se terminó llega con el motivo, en qué paso fue y dónde quedó si ya estaba creada", async () => {
    const mandado = async (veces: Vez[], toques: string[], opciones: Parameters<typeof abrir>[1] = {}): Promise<string[]> => {
      const p = abrir(veces, opciones);
      for (const t of toques) await p.tocar(t);
      await p.tocar("Mandar el resultado");
      return (p.mandados[0]?.text ?? "").split("\n").slice(3);
    };
    const POR_EL_AIRE: Vez = { ...A, de: "cross-platform" };
    const NO_DEJA: Vez = { ...A, error: "NotSupportedError" };
    const OTRO = "Ya la hice en otro celular";
    const visto = [
      await mandado([CANCELA, CANCELA], ["Empezar", "Empezar"]),
      await mandado([], ["Empezar"], { sinHuellas: true }),
      await mandado([A, CANCELA, CANCELA], ["Empezar", "Seguir", "Seguir"]),
      await mandado([A, NO_DEJA], ["Empezar", "Seguir"]),
      await mandado([CANCELA, CANCELA], [OTRO, OTRO]),
      await mandado([POR_EL_AIRE, POR_EL_AIRE], [OTRO, OTRO]),
    ];
    const google = "Dónde quedó: Se copia con tu cuenta de Google.";
    expect(visto).toEqual([
      ["Resultado: No se pudo terminar al crearla. No sabemos por qué."],
      ["Resultado: No se pudo terminar al crearla. Este navegador no deja usar la huella."],
      ["Resultado: No se pudo terminar al usarla. No sabemos por qué.", google],
      ["Resultado: No se pudo terminar al usarla. Este navegador no deja usar la huella.", google],
      ["Resultado: No se pudo terminar al usarla. No sabemos por qué."],
      ["Resultado: No se pudo terminar al usarla. Se usó la huella de otro aparato."],
    ]);
    const p = abrir([A, NO_DEJA], { idioma: "en" });
    for (const t of ["Start", "Continue", "Send the result"]) await p.tocar(t);
    expect(p.mandados[0]?.text).toContain("Result: It could not finish while using it. This browser does not let you use your fingerprint.\nWhere it was saved: It is copied with your Google account.");
  });

  it("un navegador que no deja lo dice en el primer toque, con cómo seguir", async () => {
    const p = abrir([], { sinHuellas: true });
    await p.tocar("Empezar");
    expect(p.texto()).toContain("Este navegador no deja usar la huella.");
    expect(p.botones()).toContain("Mandar esta página");
  });

  it("irse a mitad de camino vuelve al principio, y con el resultado a la vista lo deja", async () => {
    const p = abrir([A, A, A]);
    await p.tocar("Empezar");
    p.pagina.irse();
    expect(p.titulo()).toBe("Vamos a probar tu huella.");
    expect(p.n.entregados.every((b) => b.every((x) => x === 0))).toBe(true);
    await p.tocar("Empezar");
    await p.tocar("Seguir");
    p.pagina.irse();
    expect(p.titulo()).toBe("Anda en este celular.");
  });

  it("sin el compartir del teléfono copia, y si tampoco se puede deja el texto a la vista", async () => {
    const p = abrir([A, A], { compartir: { mandar: null } });
    await p.tocar("Empezar");
    await p.tocar("Seguir");
    await p.tocar("Copiar el resultado");
    await vi.waitFor(() => expect(p.raiz.querySelector("[role=status]")?.textContent).toBe("Copiado. Pegalo en un mensaje."));
    expect(p.copiados[0]).toContain("Seis letras: ");
    const q = abrir([A, A], { compartir: { mandar: null, copiar: () => Promise.reject(new Error("no")) } });
    await q.tocar("Empezar");
    await q.tocar("Seguir");
    await q.tocar("Copiar el resultado");
    await vi.waitFor(() => expect(q.raiz.querySelector("pre")?.textContent).toContain("Seis letras: "));
  });

  it("cambia de idioma sin perder el resultado", async () => {
    const p = abrir([A, A]);
    await p.tocar("Empezar");
    await p.tocar("Seguir");
    const letras = p.raiz.querySelector(".letras strong")?.textContent;
    await p.tocar("English");
    expect(p.titulo()).toBe("It works on this phone.");
    expect(document.documentElement.lang).toBe("en");
    expect(p.raiz.querySelector(".letras strong")?.textContent).toBe(letras);
  });
});

describe("el secreto no sale de la prueba", () => {
  /** El secreto como lo escribiría alguien: entero o un pedazo de cuatro bytes, en hexadecimal, en números o en base64. */
  const formas = (s: Uint8Array): string[] => {
    const b = Buffer.from(s);
    const pedazos = Array.from({ length: 29 }, (_, i) => b.subarray(i, i + 4));
    return [b.toString("base64"), b.toString("base64url"), ...pedazos.flatMap((p) => [p.toString("hex"), p.toString("hex").toUpperCase(), Array.from(p).join(","), Array.from(p).join(", ")])];
  };

  it.each([
    ["anda", [A, A], ["Empezar", "Seguir"]],
    ["dos distintas", [A, B], ["Empezar", "Seguir"]],
    ["en tres toques", [NADA, A, A], ["Empezar", "Seguir", "Seguir"]],
    ["en el otro celular", [A], ["Ya la hice en otro celular"]],
  ])("ni en lo que se manda, ni en la pantalla, ni en la consola: %s", async (_que, veces, toques) => {
    const consola = (["log", "info", "warn", "error", "debug"] as const).map((k) => vi.spyOn(console, k).mockImplementation(() => undefined));
    const p = abrir(veces);
    for (const t of toques) await p.tocar(t);
    await p.tocar("Mandar el resultado");
    expect(p.mandados).toHaveLength(1);
    const todo = `${p.mandados[0]?.text}\n${document.documentElement.outerHTML}`;
    for (const v of veces) for (const f of v.secreto ? formas(v.secreto) : []) expect(todo.includes(f), f).toBe(false);
    for (const c of consola) expect(c).not.toHaveBeenCalled();
    expect(localStorage.length + sessionStorage.length).toBe(0);
    expect(document.cookie).toBe("");
  });
});
