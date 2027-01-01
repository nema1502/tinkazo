// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Consulta, Dictamen } from "./comprobar";
import { abrirPanel, CON_PREMIO_MS, RESPUESTA_MS, type ParaComprobar } from "./comprobar-panel";
import { PAUSA_MS, repartoMs, SERVICIO_MS } from "./comprobar-registro";
import { TEXTOS_COMPROBAR } from "./textos-comprobar";
import { MARGEN_DEL_DOBLE_CLIC_MS } from "../ui/fondo";
import { cascada } from "../ui/ventanas/cascada-prueba";

/** La hoja llega adentro del módulo: en las pruebas, una de mentira. */
vi.mock("./comprobar-panel.css?inline", () => ({ default: ".cyo { color: teal }" }));

const BIEN: Dictamen = { estado: "bien", renglones: ["si", "si", "si"], personas: 120, lugar: 14, segundos: 45, puesto: null };
const SIN_LEER: Dictamen = { estado: "sin-leer", renglones: ["no-se-supo", "no-se-supo", "no-se-supo"], personas: 0, lugar: null, segundos: null, puesto: null };
const DATOS: Omit<Consulta, "signal"> = { red: "testnet", contrato: null, persona: "Ana", ganadoras: ["Beto"], sorteo: "7" };

let volverA: HTMLButtonElement;
beforeEach(() => {
  vi.useFakeTimers();
  document.body.innerHTML = `<button data-comprobar>Comprobar yo</button>`;
  volverA = document.querySelector("button") as HTMLButtonElement;
  volverA.focus();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const ventana = (): HTMLDialogElement | null => document.querySelector("dialog.cyo");
const titulo = (): string => ventana()?.querySelector("h2")?.textContent ?? "";
const renglones = (): string[] => [...(ventana()?.querySelectorAll("li") ?? [])].map((li) => `${li.dataset.r}: ${li.textContent}`);
const botones = (): string[] => [...(ventana()?.querySelectorAll(".cyo-acc > *") ?? [])].map((b) => b.textContent ?? "");
const tocar = (texto: string): void => [...(ventana()?.querySelectorAll<HTMLElement>(".cyo-acc > *") ?? [])].find((b) => b.textContent === texto)?.click();
const asentar = (): Promise<unknown> => vi.advanceTimersByTimeAsync(0);

/** Abre la ventana con una respuesta que llega cuando la prueba quiere. */
function abrir(cambio: Partial<ParaComprobar> = {}) {
  const respuestas: ((d: Dictamen) => void)[] = [];
  const comprobar = vi.fn((_: Consulta) => new Promise<Dictamen>((listo) => respuestas.push(listo)));
  const cerrar = abrirPanel({ idioma: "es", quien: "cuenta", detalles: "/verificar.html#abc", consulta: () => DATOS, comprobar, ...cambio }, volverA);
  return { comprobar, cerrar, contestar: async (d: Dictamen) => { respuestas.shift()?.(d); await asentar(); } };
}

describe("la ventana de Comprobar yo", () => {
  it("se abre enseguida diciendo qué mira, sin afirmar nada, y con el foco adentro", () => {
    abrir();
    expect(titulo()).toBe("Comprobando");
    expect(renglones()).toEqual([
      "leyendo: Falta ver si la lista se selló antes de que saliera el número", "leyendo: Falta ver si tu cuenta está en la lista",
      "leyendo: Falta ver si el resultado es el que quedó grabado",
    ]);
    expect(botones()).toEqual(["Cerrar"]);
    expect(document.activeElement).toBe(ventana());
    // Se lee sola al cambiar, y la ventana lleva su título.
    expect(ventana()?.querySelector("[role=status]")?.contains(ventana()?.querySelector("h2") ?? null)).toBe(true);
    expect(ventana()?.getAttribute("aria-labelledby")).toBe("cyo-t");
  });

  it("con todo bien dice las tres cosas y una sola acción principal", async () => {
    const m = abrir();
    await m.contestar(BIEN);
    // Son tres cosas y no el comprobante entero, que además mira la transacción del sello.
    expect(titulo()).toBe("Las tres cosas coinciden");
    expect(renglones()).toEqual([
      "si: La lista se selló antes de que saliera el número El número salió 45 segundos después.",
      "si: Tu cuenta está en la lista Estás en el renglón 14 de 120.",
      "si: El resultado es el que quedó grabado",
    ]);
    expect(botones()).toEqual(["Listo", "Ver todos los detalles"]);
    expect(ventana()?.querySelectorAll(".primary")).toHaveLength(1);
    expect(ventana()?.querySelector("a")?.getAttribute("href")).toBe("/verificar.html#abc");
    tocar("Listo");
    expect(ventana()).toBeNull();
    expect(document.activeElement).toBe(volverA);
  });

  it("dice el puesto de quien salió, y si es suplente", async () => {
    const m = abrir({ quien: "nombre" });
    await m.contestar({ ...BIEN, puesto: { n: 2, suplente: true } });
    expect(renglones()[1]).toContain("Tu nombre está en la lista");
    expect(renglones()[2]).toContain("Saliste suplente, en el puesto 2.");
  });

  it("a quien salió primero se lo dice sin números, y el dibujo que no baja no frena nada", async () => {
    const m = abrir({ figura: () => Promise.reject(new Error("sin red")) });
    expect(ventana()?.querySelector(".cyo-figura")).not.toBeNull();
    await m.contestar({ ...BIEN, puesto: { n: 1, suplente: false } });
    expect(renglones()[2]).toContain("Saliste en primer lugar.");
    expect(ventana()?.querySelector(".cyo-figura")).toBeNull();
  });

  it.each([
    ["es", "Las tres cosas coinciden"],
    ["en", "All three match"],
  ] as const)("resume lo comprobado sin afirmar quién es la persona anónima (%s)", async (idioma, resumen) => {
    const m = abrir({ idioma, quien: "anonima", consulta: () => ({ ...DATOS, persona: null }) });
    await m.contestar({ ...BIEN, lugar: null, segundos: null });
    expect(titulo()).toBe(resumen);
  });

  it("sin nombres a la vista habla de la lista, y a quien no dijo quién es le dice cómo saberlo", async () => {
    let m = abrir({ quien: "anonima" });
    await m.contestar({ ...BIEN, lugar: null });
    expect(renglones()[1]).toBe("si: La lista es la que se selló Son 120, sin nombres. Desde acá no podemos ver cuál sos.");
    m.cerrar();
    const buscar = vi.fn();
    m = abrir({ quien: "sin-decir", buscarme: () => buscar });
    await m.contestar({ ...BIEN, lugar: null });
    expect(renglones()[1]).toContain("Son 120. Buscate y te decimos en qué renglón estás.");
    expect(botones()).toEqual(["Listo", "Buscarme en la lista", "Ver todos los detalles"]);
    tocar("Buscarme en la lista");
    expect(ventana()).toBeNull();
    expect(buscar).toHaveBeenCalledTimes(1);
  });

  it("cuando ya no hay dónde buscarse no lo pide", async () => {
    const m = abrir({ quien: "sin-decir", buscarme: () => null });
    await m.contestar({ ...BIEN, lugar: null });
    expect(renglones()[1]).toBe("si: La lista es la que se selló Son 120 en la lista.");
    expect(botones()).toEqual(["Listo", "Ver todos los detalles"]);
  });

  it("si no se pudo leer no habla de trampa ni de haber perdido, y deja probar de nuevo con datos nuevos", async () => {
    const consulta = vi.fn(() => DATOS);
    const m = abrir({ consulta });
    await m.contestar(SIN_LEER);
    expect(titulo()).toBe("No pudimos comprobarlo");
    expect(ventana()?.textContent).toContain("El resultado no cambia.");
    expect(renglones().every((r) => r.startsWith("no-se-supo: Falta ver si "))).toBe(true);
    // El comprobante entero lee por otros caminos: queda a mano.
    expect(botones()).toEqual(["Probar de nuevo", "Ver todos los detalles", "Cerrar"]);
    tocar("Probar de nuevo");
    expect(titulo()).toBe("Comprobando");
    expect(document.activeElement).toBe(ventana());
    await m.contestar(BIEN);
    expect(titulo()).toBe("Las tres cosas coinciden");
    expect(consulta).toHaveBeenCalledTimes(2);
  });

  it("si lo que hay en el celular no alcanza no le echa la culpa al internet: manda al comprobante entero", async () => {
    let m = abrir();
    await m.contestar({ ...SIN_LEER, porDatos: true });
    expect(titulo()).toBe("No pudimos comprobarlo");
    expect(ventana()?.querySelector(".cyo-b")?.textContent).toBe("Desde acá no alcanza para saberlo. Tocá Ver todos los detalles.");
    expect(botones()).toEqual(["Ver todos los detalles", "Cerrar"]);
    expect(ventana()?.querySelector("a.primary")?.getAttribute("href")).toBe("/verificar.html#abc");
    expect(ventana()?.querySelectorAll(".primary")).toHaveLength(1);
    m.cerrar();
    // Si el registro va atrasado, dentro de un rato puede alcanzar: queda también probar de nuevo.
    m = abrir();
    await m.contestar({ ...SIN_LEER, porDatos: true, atrasado: true });
    expect(botones()).toEqual(["Ver todos los detalles", "Probar de nuevo", "Cerrar"]);
    expect(ventana()?.querySelectorAll(".primary")).toHaveLength(1);
    m.cerrar();
    // Sin el comprobante a mano queda probar de nuevo, y tampoco habla del internet.
    m = abrir({ detalles: null });
    await m.contestar({ ...SIN_LEER, porDatos: true });
    expect(ventana()?.querySelector(".cyo-b")?.textContent).toBe("Probá de nuevo en un minuto.");
    expect(botones()).toEqual(["Probar de nuevo", "Cerrar"]);
  });

  it.each([
    ["es", "Este navegador es viejo para leerlo. Abrilo en otro aparato.", "Mandar el enlace", "Cerrar"],
    ["en", "This browser is too old to read it. Open it on another device.", "Send the link", "Close"],
  ] as const)("en un navegador que no abre el comprobante lo manda a otro aparato, sin llevar a una página que tampoco abre (%s)", async (idioma, dice, mandar, cerrar) => {
    const abierto = vi.fn((_: string) => ({ opener: {} }) as object | null);
    vi.stubGlobal("open", abierto);
    const m = abrir({ idioma });
    await m.contestar({ ...SIN_LEER, porDatos: true, viejo: true });
    expect(ventana()?.querySelector(".cyo-b")?.textContent).toBe(dice);
    expect(botones()).toEqual([mandar, cerrar]);
    expect(ventana()?.querySelectorAll(".primary")).toHaveLength(1);
    tocar(mandar);
    await asentar();
    // Va el comprobante entero, con su dirección completa: es lo que se abre en el otro aparato.
    const enlace = new URL("/verificar.html#abc", location.href).href;
    expect(new URL(String(abierto.mock.calls[0]?.[0])).searchParams.get("text")).toBe(enlace);
    // Donde no se puede mandar ni copiar queda a la vista, una sola vez y ya elegido.
    abierto.mockReturnValue(null);
    for (const _ of [1, 2]) {
      tocar(mandar);
      await asentar();
    }
    const campos = [...(ventana()?.querySelectorAll("input") ?? [])];
    expect(campos.map((c) => [c.value, c.readOnly])).toEqual([[enlace, true]]);
    expect(document.activeElement).toBe(campos[0]);
    m.cerrar();
  });

  it("mientras se está guardando también deja ver el comprobante entero", async () => {
    const m = abrir();
    await m.contestar({ ...BIEN, estado: "pendiente", renglones: ["si", "si", "no-se-supo"] });
    expect(titulo()).toBe("Todavía se está guardando");
    expect(botones()).toEqual(["Probar de nuevo", "Ver todos los detalles", "Cerrar"]);
  });

  it("con un registro que no es de Tinkazo dice eso, y no afirma nada de la lista ni del resultado", async () => {
    const m = abrir();
    await m.contestar({ ...SIN_LEER, estado: "distinto" });
    expect(titulo()).toBe("Algo no coincide");
    expect(ventana()?.textContent).toContain("Ese registro no es el de Tinkazo.");
    expect(renglones().every((r) => r.startsWith("no-se-supo: Falta ver si "))).toBe(true);
  });

  it("se abre con sus estilos puestos, sin una hoja aparte que pueda no llegar", () => {
    abrir();
    expect(ventana()?.querySelector("style")?.textContent).toBe(".cyo { color: teal }");
  });

  /** Pone a la persona como la deja la cara nueva: las imágenes de su muñeco, ya abiertas. */
  function conPersona(html: string): HTMLImageElement[] {
    document.body.insertAdjacentHTML("beforeend", html);
    const imagenes = [...document.querySelectorAll<HTMLImageElement>(".cara-yo img")];
    for (const img of imagenes) for (const lado of ["naturalWidth", "naturalHeight"]) Object.defineProperty(img, lado, { value: 512 });
    return imagenes;
  }

  it.each(["cara-otra", "cara-salio", "cara-hola", "cara-gano"])("en %s la persona sale con el muñeco que se ve, y si está cambiando con el último", (escena) => {
    const imagenes = conPersona(`<div class="cara ${escena}"><span class="cara-yo"><img><img></span></div>`), drawImage = vi.fn();
    const pincel = vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({ drawImage } as never);
    abrir();
    expect(drawImage).toHaveBeenCalledTimes(1);
    expect(drawImage.mock.calls[0]?.[0] === imagenes[1]).toBe(true);
    expect(ventana()?.querySelector(".cyo-figura")).not.toBeNull();
    pincel.mockRestore();
  });

  it("con la silueta todavía a la vista, la ventana va sin nadie", () => {
    conPersona(`<div class="cara cara-gano"><span class="cara-yo"><svg class="fig"></svg></span></div>`);
    abrir();
    expect(ventana()?.querySelector(".cyo-figura")).toBeNull();
  });

  it("la persona sale de la pantalla que se ve, no de una que ya pasó y quedó escondida en la página", () => {
    const persona = `<span class="cara-yo"><img></span>`;
    const imagenes = conPersona(`<section hidden><div class="cara cara-empieza">${persona}</div></section><section><div class="cara cara-gano">${persona}</div></section><section hidden><div class="cara cara-hola">${persona}</div></section>`), drawImage = vi.fn();
    const pincel = vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({ drawImage } as never);
    abrir();
    expect(imagenes.indexOf(drawImage.mock.calls[0]?.[0])).toBe(1);
    pincel.mockRestore();
  });

  it("a quien ya salió en un sorteo anterior se lo dice, sin mandarlo a reclamar", async () => {
    const m = abrir({ quien: "ya-salio", buscarme: () => () => undefined });
    await m.contestar({ ...BIEN, lugar: null });
    expect(titulo()).toBe("Las tres cosas coinciden");
    expect(renglones()[1]).toBe("si: La lista es la que se selló Ya saliste en un sorteo anterior. En este no participás.");
    expect(botones()).toEqual(["Listo", "Ver todos los detalles"]);
  });

  it("cuando algo no coincide dice cuál, y la acción es avisar a quien organiza", async () => {
    const abierto = vi.fn(() => ({ opener: {} }));
    vi.stubGlobal("open", abierto);
    const m = abrir();
    await m.contestar({ ...BIEN, estado: "distinto", renglones: ["si", "si", "no"] });
    expect(titulo()).toBe("Algo no coincide");
    expect(renglones()[2]).toBe("no: El resultado no es el que quedó grabado");
    expect(botones()).toEqual(["Avisar a quien organiza", "Ver todos los detalles", "Cerrar"]);
    tocar("Avisar a quien organiza");
    const [url] = abierto.mock.calls[0] as unknown as [string];
    const mensaje = new URL(url).searchParams.get("text") ?? "";
    // Dice qué sorteo es y lleva la dirección del evento, que es corta. El comprobante lleva la lista entera adentro.
    expect(mensaje).toContain("Es el sorteo 7.");
    expect(new URL(mensaje.split(" ").at(-1) ?? "").href).toBe(location.href);
    expect(mensaje).not.toContain("#abc");
  });

  it("si no se puede mandar ni copiar, el mensaje queda a la vista", async () => {
    vi.stubGlobal("open", () => null);
    const m = abrir({ consulta: () => ({ red: "testnet", contrato: null, persona: "Ana", ganadoras: ["Beto"] }) });
    await m.contestar({ ...BIEN, estado: "distinto", renglones: ["si", "si", "no"] });
    tocar("Avisar a quien organiza");
    await asentar();
    const linea = ventana()?.querySelector<HTMLElement>(".cyo-b");
    expect(linea?.hidden).toBe(false);
    // Sin saber el número del sorteo no se inventa uno.
    expect(linea?.textContent).toBe(`Hola. En mi celular, el resultado del sorteo no coincide con lo que quedó grabado. ¿Lo podemos mirar? ${location.href}`);
  });

  it("quien no está en la lista lo lee en claro, con el resultado comprobado", async () => {
    const m = abrir();
    await m.contestar({ ...BIEN, estado: "fuera", renglones: ["si", "no-se-supo", "si"], lugar: null });
    expect(titulo()).toBe("No estás en esta lista");
    expect(renglones()[1]).toBe("no-se-supo: Tu cuenta no está en la lista");
    expect(renglones()[2]).toContain("si: ");
  });

  it("a quien eligió su nombre y ya no está le dice por qué puede ser, sin mandarlo derecho a reclamar", async () => {
    // Su nombre salió de una lista de esa noche. Si salió con el celular bloqueado, este aparato no se enteró.
    const m = abrir({ quien: "nombre" });
    await m.contestar({ ...BIEN, estado: "fuera", renglones: ["si", "no-se-supo", "si"], lugar: null });
    expect(titulo()).toBe("No estás en esta lista");
    expect(ventana()?.querySelector(".cyo-b")?.textContent).toBe("El resultado coincide. Si ya saliste antes, es por eso. Si no, avisale a quien organiza.");
    expect(renglones()[1]).toBe("no-se-supo: Tu nombre no está en la lista");
    expect(botones()).toEqual(["Listo", "Avisar a quien organiza", "Ver todos los detalles"]);
    expect(ventana()?.querySelector(".primary")?.textContent).toBe("Listo");
    expect(ventana()?.querySelectorAll(".primary")).toHaveLength(1);
  });

  it("si el registro va lento corta a los 16 segundos, y lo que llegue después no pisa nada", async () => {
    const m = abrir();
    await vi.advanceTimersByTimeAsync(RESPUESTA_MS);
    expect(titulo()).toBe("No pudimos comprobarlo");
    expect(m.comprobar.mock.calls[0]?.[0].signal?.aborted).toBe(true);
    await m.contestar({ ...BIEN, estado: "distinto" });
    expect(titulo()).toBe("No pudimos comprobarlo");
  });

  it("el tiempo alcanza para los dos servicios enteros aunque todo tarde lo más posible, y con el premio guardado hay más", async () => {
    expect(repartoMs(2_000) + SERVICIO_MS + PAUSA_MS[1] + SERVICIO_MS).toBeLessThan(RESPUESTA_MS);
    abrir({ consulta: () => ({ ...DATOS, promo: "5" }) });
    await vi.advanceTimersByTimeAsync(RESPUESTA_MS);
    expect(titulo()).toBe("Comprobando");
    await vi.advanceTimersByTimeAsync(CON_PREMIO_MS - RESPUESTA_MS);
    expect(titulo()).toBe("No pudimos comprobarlo");
  });

  it("una respuesta que llega después de cerrar no abre ni cambia nada", async () => {
    const m = abrir();
    tocar("Cerrar");
    expect(m.comprobar.mock.calls[0]?.[0].signal?.aborted).toBe(true);
    await m.contestar(BIEN);
    expect(ventana()).toBeNull();
    expect(document.body.textContent).not.toContain("Las tres cosas coinciden");
  });

  it("se cierra con Escape y tocando afuera, y si la pantalla se repintó el foco va al botón nuevo", () => {
    abrir();
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expect(ventana()).toBeNull();
    abrir();
    volverA.outerHTML = `<button data-comprobar id="nuevo">Comprobar yo</button>`;
    ventana()?.click();
    expect(ventana()).toBeNull();
    expect(document.activeElement?.id).toBe("nuevo");
  });

  it("el segundo toque de quien toca dos veces no la cierra", () => {
    abrir();
    ventana()?.dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 2 }));
    expect(ventana()).not.toBeNull();
  });

  /** Un clic con la mano, a tantos milisegundos de abierta la ventana. */
  const conLaMano = (en: Element, o: { a: number; numero?: number; y?: number }): MouseEvent => {
    const e = new MouseEvent("click", { bubbles: true, cancelable: true, detail: o.numero ?? 1, clientX: 180, clientY: o.y ?? 600 });
    Object.defineProperty(e, "timeStamp", { value: performance.now() + o.a });
    vi.advanceTimersByTime(o.a);
    en.dispatchEvent(e);
    return e;
  };
  const tocarElBoton = (): void => void volverA.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true, clientX: 180, clientY: 600 }));

  it.each([1, 2])("el segundo toque de quien toca dos veces no aprieta el botón que quedó abajo del dedo (el navegador lo cuenta como %i)", async (numero) => {
    tocarElBoton();
    let m = abrir();
    conLaMano(ventana()!.querySelector(".cyo-acc button")!, { a: 250, numero });
    expect(ventana()).not.toBeNull();
    m.cerrar();
    // Con la respuesta ya puesta, tampoco se va a otra pestaña.
    tocarElBoton();
    m = abrir();
    await m.contestar(BIEN);
    expect(conLaMano(ventana()!.querySelector(".cyo-acc a")!, { a: 250, numero }).defaultPrevented).toBe(true);
    expect(ventana()).not.toBeNull();
  });

  it("un toque a propósito anda: en otra parte enseguida, y en el mismo lugar pasado el momento", () => {
    tocarElBoton();
    abrir();
    conLaMano(ventana()!.querySelector(".cyo-acc button")!, { a: 250, y: 500 });
    expect(ventana()).toBeNull();
    tocarElBoton();
    abrir();
    conLaMano(ventana()!.querySelector(".cyo-acc button")!, { a: MARGEN_DEL_DOBLE_CLIC_MS });
    expect(ventana()).toBeNull();
  });

  it("dos toques en Probar de nuevo prueban una vez, y el segundo no cierra", async () => {
    tocarElBoton();
    const m = abrir();
    await m.contestar(SIN_LEER);
    ventana()!.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true, clientX: 180, clientY: 500 }));
    conLaMano(ventana()!.querySelector(".cyo-acc .primary")!, { a: 5_000, y: 500 });
    expect(titulo()).toBe("Comprobando");
    conLaMano(ventana()!.querySelector(".cyo-acc button")!, { a: 250, y: 500 });
    expect(titulo()).toBe("Comprobando");
    expect(m.comprobar).toHaveBeenCalledTimes(2);
  });

  it("sin datos para comprobar lo dice sin pedir nada, y en inglés habla en inglés", async () => {
    const m = abrir({ consulta: () => null, idioma: "en" });
    await asentar();
    expect(m.comprobar).not.toHaveBeenCalled();
    expect(titulo()).toBe("We couldn't check it");
    expect(ventana()?.textContent).not.toContain("internet");
  });
});

it("un mensaje con una dirección larga se parte y no queda cortado en la ventana", () => {
  const hoja = readFileSync("src/campana/comprobar-panel.css", "utf8");
  expect(/\.cyo \.cyo-b \{([^}]*)\}/u.exec(hoja)?.[1]).toContain("overflow-wrap: anywhere");
});

describe("Listo", () => {
  // Las hojas de cada página donde se abre la ventana. La suya viaja adentro del módulo y va al final.
  const PAGINAS = { "el en vivo": ["src/styles.css", "src/iconos.css", "src/juntos/juntos.css", "src/juntos/mundo/vivo.css", "src/juntos/mundo/noche.css"], "la campaña": ["src/campana/cara/base.css"] };
  const CARA = ["background", "border", "border-radius", "color", "box-shadow", "font-size", "font-weight", "line-height", "letter-spacing", "transform"];
  const cara = (hojas: readonly string[], clase: string): (string | null)[] => {
    document.body.innerHTML = `<dialog class="cyo" open><div class="cyo-caja"><div class="cyo-acc"><button class="primary ${clase}" type="button">Listo</button></div></div></dialog>`;
    const de = cascada([...hojas, "src/campana/comprobar-panel.css"], { ancho: 390, alto: 844 }), b = document.querySelector("button") as Element;
    return CARA.map((que) => de(b, que));
  };
  it.each(["", "con-dedo"])("es el mismo botón en el en vivo y en la campaña, redondeado y sin borde (%s)", (clase) => {
    const enVivo = cara(PAGINAS["el en vivo"], clase);
    expect(enVivo).toEqual(cara(PAGINAS["la campaña"], clase));
    expect(enVivo.slice(0, 3)).toEqual(["#ff5cb3", "0", "18px"]);
  });
  it("con los colores del aparato, donde el fondo y la sombra no se ven, lleva su borde: pesa lo mismo que el que lo saca y va después", () => {
    const hoja = readFileSync("src/campana/comprobar-panel.css", "utf8");
    const borde = "@media (forced-colors: active) { .cyo:not(#_) :is(.primary, .cyo-otro) { border: 2px solid ButtonText; } }";
    expect(hoja.indexOf(borde)).toBeGreaterThan(hoja.indexOf(".cyo:not(#_) .primary { border: 0;"));
  });
});

describe("las palabras de la ventana", () => {
  const { es, en } = TEXTOS_COMPROBAR;
  it("están en los dos idiomas, con los mismos datos", () => {
    expect(Object.keys(en)).toEqual(Object.keys(es));
    for (const [clave, texto] of Object.entries(es)) {
      expect((en as Record<string, string>)[clave]?.match(/\{\w+\}/gu) ?? [], clave).toEqual(texto.match(/\{\w+\}/gu) ?? []);
    }
  });
  it("lo que falta saber no empieza con Si: dicho en voz alta suena a que sí", () => {
    const dudas = Object.entries(es).filter(([clave]) => clave.endsWith("Duda"));
    expect(dudas).toHaveLength(5);
    for (const [clave, texto] of dudas) expect(texto, clave).not.toMatch(/^S[ií]\b/u);
  });
  it("no traen signos raros, palabras de azar ni términos técnicos, y el inglés va sin acentos", () => {
    for (const texto of [...Object.values(es), ...Object.values(en)]) {
      expect(texto).not.toMatch(/[;\u00AB\u00BB\u0022\u201C\u201D\u2014\u2013\u00B7\u2026\u2192]/u);
      expect(texto).not.toMatch(/\b(?:rifa|loter[ií]a|boleto|ticket|apuesta|raffle|lottery|bet|perdiste|lost|trampa|cheat\w*|token|hash|blockchain|stellar|drand|xlm|wallet|firma|signature|transacci[oó]n|transaction|contrato|contract|ledger)\b/iu);
    }
    for (const texto of Object.values(en)) expect(texto).toMatch(/^[\x20-\x7E]+$/u);
  });
});
