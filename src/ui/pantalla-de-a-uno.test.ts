// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * El resultado en grande con los lugares de a uno (`revelados`, draw.ts): la sala ve un lugar por show, así que la
 * pantalla grande muestra solo los lugares ya jugados. Los que siguen tienen su show con «Siguiente premio».
 */

vi.mock("../enlace-corto", () => ({ acortar: async () => null, enlaceParaElQr: async () => ({ ahora: "", despues: Promise.resolve(null) }) }));
vi.mock("./qr", () => ({ pintarQrDelComprobante: async () => false }));
vi.mock("./logo-sorteo", () => ({ piezaEnGrande: () => null }));

const NOMBRES = ["Ana", "Beto", "Carla", "Dani", "Eva", "Fede"];

/** Abre la pantalla grande con tres lugares sellados (Beto, Dani y Fede) y los que ya se vieron. */
async function abrir(revelados: number | undefined, prize = "Termo"): Promise<string[]> {
  vi.resetModules();
  document.body.innerHTML = "";
  const { app } = await import("../state");
  app.frozen = { names: [...NOMBRES], listHash: "00".repeat(32), ts: 1, at: "", prize, round: 1 } as never;
  app.drawn = {
    beacon: { round: 1, randomness: "00".repeat(32), signature: "" },
    winners: [1, 3, 5],
    ...(revelados === undefined ? {} : { revelados }),
  } as never;
  const { mostrarResultado } = await import("./pantalla");
  await mostrarResultado("https://tinkazo.app/v#x");
  return [...document.querySelectorAll(".pantalla .pantalla-nombre")].map((e) => e.textContent ?? "");
}

beforeEach(() => {
  document.body.innerHTML = "";
});

describe("la pantalla grande con los lugares de a uno", () => {
  it("después del show del primer lugar muestra solo al primero", async () => {
    expect(await abrir(1)).toEqual(["Beto"]);
  });

  it("después del segundo, los dos ya jugados y no el tercero", async () => {
    expect(await abrir(2)).toEqual(["Beto", "Dani"]);
  });

  it("con los tres jugados, los tres", async () => {
    expect(await abrir(3)).toEqual(["Beto", "Dani", "Fede"]);
  });

  it("sin la progresión en marcha, todos, como siempre", async () => {
    expect(await abrir(undefined)).toEqual(["Beto", "Dani", "Fede"]);
  });
});

describe("lo que sigue, desde la pantalla grande", () => {
  /** La página con sus dos botones a la vista, y la pantalla grande abierta con `cual` como lo que sigue. */
  async function abrirCon(cual: "btn-again-sin" | "btn-proof", clase = "ghost", mas = ""): Promise<{ tocados: string[] }> {
    vi.resetModules();
    document.body.innerHTML = `<button id="btn-again-sin">Otro sorteo</button><button id="btn-proof">Compartir el resultado</button>${mas}`;
    (document.getElementById("btn-proof") as HTMLElement).className = clase;
    const tocados: string[] = [];
    for (const id of ["btn-again-sin", "btn-proof"]) {
      const b = document.getElementById(id) as HTMLElement;
      // jsdom no dibuja: sin esto, ningún botón está a la vista.
      Object.defineProperty(b, "offsetParent", { value: document.body });
      b.addEventListener("click", () => tocados.push(id));
    }
    const { app } = await import("../state");
    app.frozen = { names: [...NOMBRES], listHash: "00".repeat(32), ts: 1, at: "", prize: "Termo", round: 1 } as never;
    app.drawn = { beacon: { round: 1, randomness: "00".repeat(32), signature: "" }, winners: [1] } as never;
    const { mostrarResultado } = await import("./pantalla");
    await mostrarResultado("https://tinkazo.app/v#x", { volverA: document.getElementById(cual) as HTMLElement });
    return { tocados };
  }
  const principales = (): (string | null)[] => [...document.querySelectorAll(".pantalla .primary")].map((b) => b.textContent);

  it("si ya salieron todos, Otro sorteo es el grande y Compartir va al lado, y cada uno toca el de la página", async () => {
    const { tocados } = await abrirCon("btn-proof");
    expect(principales()).toEqual(["Otro sorteo"]);
    expect(document.querySelector(".pantalla [data-compartir]")?.className).toBe("ghost");
    // El control de presentación no lo puede tocar: es otro sorteo.
    expect(document.querySelector(".pantalla .pantalla-sig")).toBeNull();
    (document.querySelector(".pantalla [data-compartir]") as HTMLElement).click();
    expect(document.querySelector(".pantalla")).toBeNull();
    expect(tocados).toEqual(["btn-proof"]);
  });

  it("si la página pone primero Compartir, porque falta guardar o es de una campaña, acá también", async () => {
    const { tocados } = await abrirCon("btn-proof", "primary");
    expect(principales()).toEqual(["Compartir el resultado"]);
    expect(document.querySelector(".pantalla [data-siguiente]")?.className).toBe("ghost");
    (document.querySelector(".pantalla .primary") as HTMLElement).click();
    expect(tocados).toEqual(["btn-proof"]);
  });

  it("si el guardado falla con la pantalla ya abierta, el grande pasa a ser Compartir sin que ningún botón se mueva", async () => {
    const { tocados } = await abrirCon("btn-proof", "ghost", '<p id="grab-estado" data-grabacion="guardando">Guardando</p>');
    const { cascada } = await import("./ventanas/cascada-prueba");
    const botones = ["[data-siguiente]", "[data-compartir]"].map((q) => document.querySelector(`.pantalla ${q}`) as HTMLElement);
    document.body.dataset.vista = "app";
    // Lo que mide y dónde va cada botón, en una compu, un celular y uno acostado: es lo que no puede cambiar bajo el dedo.
    const hojas = [[1366, 768], [412, 785], [640, 360]].map(([ancho, alto]) => cascada(["src/styles.css", "src/ficha.css"], { ancho: ancho as number, alto: alto as number }));
    const LUGAR = ["margin-left", "width", "min-height", "padding", "font-size", "font-weight", "border", "order", "position", "bottom", "flex"];
    const orden = (): unknown => botones.map((b) => [b.textContent, b.className, b.previousElementSibling?.textContent, ...hojas.flatMap((de) => LUGAR.map((p) => de(b, p)))]), antes = orden();
    const colores = (): (string | null | undefined)[] => botones.map((b) => hojas[0]?.(b, "background", "background-color"));
    expect(principales()).toEqual(["Otro sorteo"]);
    expect(colores()).toEqual(["var(--magenta)", "var(--f-tono)"]);
    const grab = document.getElementById("grab-estado") as HTMLElement;
    grab.dataset.grabacion = "en-la-pagina";
    await vi.waitFor(() => expect(colores()).toEqual(["var(--f-tono)", "var(--magenta)"]));
    // Un reintento no lo vuelve a cambiar con la sala mirando.
    grab.dataset.grabacion = "guardando";
    await vi.waitFor(() => expect(document.querySelector<HTMLElement>(".pantalla-grab")?.dataset.grabacion).toBe("guardando"));
    expect(colores()).toEqual(["var(--f-tono)", "var(--magenta)"]);
    expect(orden()).toEqual(antes);
    delete document.body.dataset.vista;
    botones[1]?.click();
    expect(tocados).toEqual(["btn-proof"]);
  });

  it("con un código agrandado, salir de la pantalla completa no cierra el resultado", async () => {
    let completa: Element | null = document.body;
    Object.defineProperty(document, "fullscreenElement", { get: () => completa, configurable: true });
    const cambio = (a: Element | null): void => {
      completa = a;
      document.dispatchEvent(new Event("fullscreenchange"));
    };
    try {
      await abrirCon("btn-proof");
      cambio(document.body);
      const codigo = document.createElement("dialog");
      codigo.className = "qr-grande";
      document.body.append(codigo);
      cambio(null);
      expect(document.querySelector(".pantalla")).not.toBeNull();
      // Sin él, salir lo cierra como siempre.
      codigo.remove();
      cambio(document.body);
      cambio(null);
      expect(document.querySelector(".pantalla")).toBeNull();
    } finally {
      Reflect.deleteProperty(document, "fullscreenElement");
    }
  });

  it("Siguiente premio con lugares por mostrar deja marcado que el show que sigue termina en grande (issue #630)", async () => {
    vi.resetModules();
    document.body.innerHTML = '<button id="btn-again-sin">Siguiente: Termo</button><button id="btn-proof">Compartir el resultado</button>';
    const tocados: string[] = [];
    for (const id of ["btn-again-sin", "btn-proof"]) {
      const b = document.getElementById(id) as HTMLElement;
      Object.defineProperty(b, "offsetParent", { value: document.body });
      b.addEventListener("click", () => tocados.push(id));
    }
    const { app } = await import("../state");
    app.frozen = { names: [...NOMBRES], listHash: "00".repeat(32), ts: 1, at: "", prize: TRES, round: 1 } as never;
    app.drawn = { beacon: { round: 1, randomness: "00".repeat(32), signature: "" }, winners: [1, 3, 5], revelados: 1 } as never;
    const { tomarSiguienteEnGrande } = await import("./siguiente-en-grande");
    const { mostrarResultado } = await import("./pantalla");
    await mostrarResultado("https://tinkazo.app/v#x", { volverA: document.getElementById("btn-again-sin") as HTMLElement });
    expect(document.querySelector(".pantalla [data-siguiente]")?.textContent).toBe("Siguiente: Termo");
    (document.querySelector(".pantalla [data-siguiente]") as HTMLElement).click();
    expect(tocados).toEqual(["btn-again-sin"]);
    expect(tomarSiguienteEnGrande()).toBe(true);
    // Se lee una sola vez.
    expect(tomarSiguienteEnGrande()).toBe(false);
  });

  it("Compartir no deja ninguna marca", async () => {
    await abrirCon("btn-proof");
    (document.querySelector(".pantalla [data-compartir]") as HTMLElement).click();
    const { tomarSiguienteEnGrande } = await import("./siguiente-en-grande");
    expect(tomarSiguienteEnGrande()).toBe(false);
  });

  it("si quedan lugares, el grande es el del lugar que sigue, y solo ese", async () => {
    const { tocados } = await abrirCon("btn-again-sin");
    expect(principales()).toHaveLength(1);
    expect(document.querySelector(".pantalla [data-compartir]")).toBeNull();
    (document.querySelector(".pantalla [data-siguiente]") as HTMLElement).click();
    expect(tocados).toEqual(["btn-again-sin"]);
  });
});

/** Lo que dice debajo de cada nombre en la pantalla grande. */
const pies = (): string[] => [...document.querySelectorAll(".pantalla .pantalla-premio")].map((e) => e.textContent ?? "");

const TRES = "1.er premio: Bici, 2.º premio: Termo, 3.er premio: Libro";

describe("la pantalla grande con un premio por lugar", () => {
  it("con premios distintos, después del primer show se ve el lugar 3 con el suyo, y no los otros (issue #630)", async () => {
    expect(await abrir(1, TRES)).toEqual(["Fede"]);
    expect(pies()).toEqual(["Se lleva: Libro"]);
    expect(document.querySelector(".pantalla")?.textContent).not.toContain("Termo");
    expect(document.querySelector(".pantalla")?.textContent).not.toContain("Bici");
  });

  it("con un solo premio para todos, el único ganador lo lleva entero, como siempre", async () => {
    await abrir(1, "Termo");
    expect(pies()).toEqual(["Se lleva: Termo"]);
  });

  it("con dos lugares jugados, cada tarjeta dice el suyo, en su lugar, y arriba no se anuncian los tres", async () => {
    expect(await abrir(2, TRES)).toEqual(["Dani", "Fede"]);
    expect(pies()).toEqual(["2.º premio: Termo", "3.er premio: Libro"]);
    expect(document.querySelector(".pantalla-llevan")).toBeNull();
    expect(document.querySelector(".pantalla")?.textContent).not.toContain("Bici");
  });

  it("con los tres jugados, cada uno en su lugar, del 1 al 3", async () => {
    expect(await abrir(3, TRES)).toEqual(["Beto", "Dani", "Fede"]);
    expect(pies()).toEqual(["1.er premio: Bici", "2.º premio: Termo", "3.er premio: Libro"]);
  });

  it("el pie del lugar va con la letra de texto y el número solo con la de máquina", async () => {
    await abrir(3, "1.er premio: Bici, 3.er premio: Libro");
    const clases = [...document.querySelectorAll(".pantalla .pantalla-premio")].map((e) => e.className);
    expect(clases).toEqual(["pantalla-premio por-lugar", "pantalla-premio", "pantalla-premio por-lugar"]);
  });

  it("un lugar sin premio escrito queda solo con su número", async () => {
    await abrir(3, "1.er premio: Bici, 3.er premio: Libro");
    expect(pies()).toEqual(["1.er premio: Bici", "#2", "3.er premio: Libro"]);
  });

  it("con un solo premio para todos y varios ganadores, arriba el premio una vez y en cada tarjeta su número, como siempre", async () => {
    await abrir(3, "Termo");
    expect(document.querySelector(".pantalla-llevan")?.textContent).toBe("Se llevan: Termo");
    expect(pies()).toEqual(["#1", "#2", "#3"]);
    expect(document.querySelector(".pantalla .por-lugar")).toBeNull();
  });
});
