// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { canonicalList, listHash } from "../protocol/canonical";
import { bytesToHex } from "../protocol/drand";
import { setLang, T } from "../i18n";
import { textosDeRearmar } from "./rebuild-textos";
import type { Entry } from "./history";
import { ARCHIVOS_DE_LISTA } from "./archivo-de-lista";
import { libroDeExcel } from "./excel-de-prueba";
import { abrirRearmado } from "./rebuild";

// El fallo de Rearmar avisa a Tinkazo y pone Ver detalle: el aviso se anota sin red, y el detalle no mira ninguna cuenta.
const h = vi.hoisted(() => ({ avisarError: vi.fn() }));
vi.mock("../errores/aviso", () => ({ avisarError: h.avisarError }));
vi.mock("./anchor", () => ({ anchorErrorText: async () => "", cuentaPatrocinada: async () => false }));
vi.mock("../stellar/wallet-lite", () => ({ activeWallet: () => null }));
vi.mock("../stellar/wallet-pollar", () => ({ submitsItself: () => false }));

const LISTA = "María Quispe\nJorge Mamani\nLucía Flores";

const fila = (over: Partial<Entry> = {}): Entry => ({
  id: "7",
  organizer: "GBZ3H2GDQV73TUPY4DFGQYPUXWUUPVJHP77VXSRF6N5P66DWPDR35KWW",
  listHash: bytesToHex(listHash(canonicalList(LISTA))),
  count: 3,
  numWinners: 1,
  round: 32_430_533,
  sealedAt: 1_789_957_797,
  prize: "Un libro",
  fromChain: true,
  ...over,
});

/** Un archivo de texto de mentira, con sus bytes como los leería el navegador. */
function archivoDeTexto(texto: string, nombre = "lista.txt"): File {
  const archivo = new File([texto], nombre, { type: "text/plain" });
  Object.defineProperty(archivo, "arrayBuffer", { value: async () => new TextEncoder().encode(texto).buffer });
  return archivo;
}

/** Elige un archivo en el selector de la ventana de Rearmar, como lo hace la persona. */
function elegirArchivo(texto: string): void {
  const input = document.querySelector<HTMLInputElement>("#rearmar-file")!;
  Object.defineProperty(input, "files", { configurable: true, value: [archivoDeTexto(texto)] });
  input.dispatchEvent(new Event("change", { bubbles: true }));
}

/** Uno de Excel: lo que importa acá es que pasa por el mismo lector que Subir archivo. */
function elegirExcel(bytes: Uint8Array): void {
  const input = document.querySelector<HTMLInputElement>("#rearmar-file")!;
  const archivo = new File(["x"], "lista.xlsx");
  Object.defineProperty(archivo, "arrayBuffer", { value: async () => bytes.slice().buffer });
  Object.defineProperty(input, "files", { configurable: true, value: [archivo] });
  input.dispatchEvent(new Event("change", { bubbles: true }));
}

/** Un archivo que el navegador no puede leer, como uno que se movió al elegirlo. */
function elegirArchivoIlegible(): void {
  const input = document.querySelector<HTMLInputElement>("#rearmar-file")!;
  const archivo = new File(["x"], "roto.txt", { type: "text/plain" });
  Object.defineProperty(archivo, "arrayBuffer", { value: async () => Promise.reject(new Error("ilegible")) });
  Object.defineProperty(input, "files", { configurable: true, value: [archivo] });
  input.dispatchEvent(new Event("change", { bubbles: true }));
}

// Sin compresor el enlace sale crudo. Lo que falla acá es la codificación final del fragmento.
function fallarAlCodificarEnlace(): void {
  vi.stubGlobal("CompressionStream", undefined);
  vi.stubGlobal("btoa", () => { throw new RangeError("Invalid string length"); });
}

beforeEach(() => {
  document.body.innerHTML = "";
});

afterEach(() => {
  vi.unstubAllGlobals();
  // Cierra la ventana para que no quede su oyente de teclado vivo en las pruebas siguientes.
  document.querySelector<HTMLButtonElement>(".modal-card .row button:last-child")?.click();
});

describe("Rearmar en pantalla", () => {
  it("la lista también se puede traer de Excel, igual que en Subir archivo", async () => {
    // Como en las demás: sin esto, jsdom no puede armar el comprobante.
    vi.stubGlobal("CompressionStream", undefined);
    abrirRearmado(fila());
    expect(document.querySelector("#rearmar-file")?.getAttribute("accept")).toBe(ARCHIVOS_DE_LISTA);
    elegirExcel(libroDeExcel(LISTA.split("\n").map((n) => [n])));
    await vi.waitFor(() => expect(document.querySelector("#rearmar-out a")?.getAttribute("href") ?? "").toContain("/verificar.html#"));
  });

  it("el cuadro tiene su rótulo y el lector de pantalla lo anuncia", () => {
    abrirRearmado(fila());
    const ta = document.querySelector<HTMLTextAreaElement>("#rearmar-ta");
    expect(ta).not.toBeNull();
    const label = document.querySelector<HTMLLabelElement>(`label[for="${ta!.id}"]`);
    expect(label).not.toBeNull();
    expect(label!.textContent).toBe(textosDeRearmar("es").histRebuildLabel);
  });

  it("la ventana es un diálogo de verdad que devuelve el foco al botón que la abrió", () => {
    const abridor = document.createElement("button");
    document.body.appendChild(abridor);
    abridor.focus();
    abrirRearmado(fila());
    const card = document.querySelector<HTMLElement>(".modal-card")!;
    expect(card.getAttribute("role")).toBe("dialog");
    expect(card.getAttribute("aria-modal")).toBe("true");
    const nombre = card.getAttribute("aria-labelledby");
    expect(nombre).not.toBeNull();
    expect(document.getElementById(nombre!)?.textContent).toBe(textosDeRearmar("es").histRebuildTitle);
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(document.querySelector(".modal-card")).toBeNull();
    expect(document.activeElement).toBe(abridor);
    abridor.remove();
  });

  it("la salida existe desde el principio y el lector de pantalla la anuncia", () => {
    abrirRearmado(fila());
    const salida = document.querySelector<HTMLElement>(".rearmar-out");
    expect(salida?.getAttribute("role")).toBe("status");
    expect(salida?.getAttribute("aria-live")).toBe("polite");
    expect(salida?.getAttribute("tabindex")).toBe("-1");
  });

  it("tiene el botón Elegir el archivo, que abre el selector", () => {
    abrirRearmado(fila());
    const boton = document.querySelector<HTMLButtonElement>("#rearmar-elegir");
    const input = document.querySelector<HTMLInputElement>("#rearmar-file");
    expect(boton?.textContent).toBe(textosDeRearmar("es").histRebuildFile);
    expect(boton?.dataset.ico).toBe("archivo");
    expect(input?.type).toBe("file");
    const abrir = vi.spyOn(input!, "click");
    boton!.click();
    expect(abrir).toHaveBeenCalled();
  });

  it("se rearma eligiendo el archivo de la lista", async () => {
    // jsdom no trae Blob.stream, y Node sí trae CompressionStream: se apaga para que el comprobante vaya sin comprimir.
    vi.stubGlobal("CompressionStream", undefined);
    abrirRearmado(fila());
    elegirArchivo(LISTA);
    await vi.waitFor(() => {
      const enlace = document.querySelector<HTMLAnchorElement>(".rearmar-out a");
      expect(enlace).not.toBeNull();
      expect(enlace!.getAttribute("href")).toContain("/verificar.html#");
    });
    const salida = document.querySelector<HTMLElement>(".rearmar-out");
    expect(document.activeElement).toBe(salida);
    expect(salida?.getAttribute("role")).toBe("status");
  });

  it.each(["es", "en"] as const)("el resultado se lee sin flechas ni signos que no van (%s)", async (l) => {
    vi.stubGlobal("CompressionStream", undefined);
    setLang(l);
    try {
      abrirRearmado(fila());
      elegirArchivo(LISTA);
      await vi.waitFor(() => {
        expect(document.querySelector(".rearmar-out a")).not.toBeNull();
      });
      const salida = document.querySelector<HTMLElement>(".rearmar-out")!;
      const texto = salida.textContent ?? "";
      expect(texto).toContain(T[l].histProof as string);
      expect(texto).not.toMatch(/[;\u00ab\u00bb\u00b7\u2014\u2013\u2190-\u21ff\u27f0-\u27ff\u2900-\u297f\u2b00-\u2bff]/);
      if (l === "en") expect(texto).toMatch(/^[\x00-\x7f]+$/);
      // Que abre otra pestaña lo dice el ícono de siempre, al final del enlace, y no una flecha escrita.
      expect(salida.querySelector("a")?.dataset.icoFin).toBe("afuera");
    } finally {
      setLang("es");
    }
  });

  it("se rearma eligiendo una planilla con los que asistieron y los que no", async () => {
    vi.stubGlobal("CompressionStream", undefined);
    abrirRearmado(fila());
    elegirArchivo(
      "Nombre,Correo,Asistió\n" +
        "María Quispe,maria@example.org,Sí\n" +
        "Ana Vargas,ana@example.org,No\n" +
        "Jorge Mamani,jorge@example.org,Sí\n" +
        "Diego Rojas,diego@example.org,No\n" +
        "Lucía Flores,lucia@example.org,Sí",
    );
    await vi.waitFor(() => {
      const enlace = document.querySelector<HTMLAnchorElement>(".rearmar-out a");
      expect(enlace).not.toBeNull();
      expect(enlace!.getAttribute("href")).toContain("/verificar.html#");
    });
  });

  it("se rearma eligiendo un CSV con encabezado y una columna de nombres", async () => {
    vi.stubGlobal("CompressionStream", undefined);
    abrirRearmado(fila());
    elegirArchivo("Nombre\nMaría Quispe\nJorge Mamani\nLucía Flores");
    await vi.waitFor(() => {
      const enlace = document.querySelector<HTMLAnchorElement>(".rearmar-out a");
      expect(enlace).not.toBeNull();
      expect(enlace!.getAttribute("href")).toContain("/verificar.html#");
    });
  });

  it("el aviso de la ventana menciona elegir el archivo además de pegar la lista", () => {
    abrirRearmado(fila());
    const nota = document.querySelector<HTMLElement>(".modal-card .note");
    expect(nota?.textContent).toContain("archivo");
  });

  it("con otra cantidad el aviso es neutro y no dice que se pegó", async () => {
    abrirRearmado(fila());
    elegirArchivo(`${LISTA}\nDiego Rojas`);
    const esperado = textosDeRearmar("es").histRebuildCount(4, 3);
    await vi.waitFor(() => {
      expect(document.querySelector<HTMLElement>(".rearmar-out")?.textContent).toBe(esperado);
    });
    expect(esperado).not.toContain("Pegaste");
    const salida = document.querySelector<HTMLElement>(".rearmar-out");
    expect(salida?.getAttribute("role")).toBe("status");
    expect(salida?.getAttribute("aria-live")).toBe("polite");
    expect(document.activeElement).toBe(salida);
  });

  it("avisa que busca desde el clic, sin mover el foco ni cambiar de región al fallar", async () => {
    abrirRearmado(fila());
    const boton = document.querySelector<HTMLButtonElement>(".modal-card .row button")!;
    const salida = document.getElementById("rearmar-out")!;
    const cambios = new MutationObserver(() => {});
    cambios.observe(salida, { attributeFilter: ["role", "aria-live"] });
    boton.focus();
    boton.click();
    expect(salida.textContent).toBe(textosDeRearmar("es").histRebuildBuscando);
    expect(document.activeElement).toBe(boton);
    expect(cambios.takeRecords()).toHaveLength(0);
    cambios.disconnect();
    await vi.waitFor(() => expect(salida.textContent).toBe(textosDeRearmar("es").histRebuildCount(0, 3)));
    expect(salida.getAttribute("role")).toBe("status");
    expect(document.activeElement).toBe(salida);
  });

  it("mientras rearma, los botones no se deshabilitan y al terminar el foco queda en el resultado", async () => {
    vi.stubGlobal("CompressionStream", undefined);
    abrirRearmado(fila());
    const boton = document.querySelector<HTMLButtonElement>(".modal-card .row button")!;
    const elegir = document.querySelector<HTMLButtonElement>("#rearmar-elegir")!;
    const cambios: { nodo: string; attr: string }[] = [];
    const observador = new MutationObserver((lista) => {
      for (const m of lista) {
        cambios.push({ nodo: m.target === boton ? "boton" : "elegir", attr: m.attributeName ?? "" });
      }
    });
    observador.observe(boton, { attributes: true });
    observador.observe(elegir, { attributes: true });
    elegirArchivo(LISTA);
    await vi.waitFor(() => {
      expect(document.querySelector<HTMLElement>(".rearmar-out")?.textContent).toContain(textosDeRearmar("es").histRebuildOk);
    });
    observador.disconnect();
    expect(boton.disabled).toBe(false);
    expect(elegir.disabled).toBe(false);
    expect(cambios).toContainEqual({ nodo: "boton", attr: "aria-disabled" });
    expect(cambios).toContainEqual({ nodo: "elegir", attr: "aria-disabled" });
    expect(cambios.some((c) => c.attr === "disabled")).toBe(false);
    expect(boton.hasAttribute("aria-disabled")).toBe(false);
    expect(elegir.hasAttribute("aria-disabled")).toBe(false);
    expect(document.activeElement).toBe(document.querySelector<HTMLElement>(".rearmar-out"));
  });

  it("si el archivo no se puede leer lo avisa y los botones siguen disponibles", async () => {
    abrirRearmado(fila());
    elegirArchivoIlegible();
    await vi.waitFor(() => {
      expect(document.querySelector<HTMLElement>(".rearmar-out")?.textContent).toBe(textosDeRearmar("es").histRebuildFileBad);
    });
    const boton = document.querySelector<HTMLButtonElement>(".modal-card .row button")!;
    const elegir = document.querySelector<HTMLButtonElement>("#rearmar-elegir")!;
    expect(boton.disabled).toBe(false);
    expect(elegir.disabled).toBe(false);
  });

  it("al terminar, el resultado se lleva a la vista dentro del cuerpo que se recorre", async () => {
    vi.stubGlobal("CompressionStream", undefined);
    // jsdom no trae scrollIntoView: se anota a quién se encuadra y cómo.
    const encuadrados: { clase: string; op: unknown }[] = [];
    Element.prototype.scrollIntoView = function (this: Element, op?: boolean | ScrollIntoViewOptions): void {
      encuadrados.push({ clase: this.className, op });
    };
    try {
      abrirRearmado(fila());
      elegirArchivo(LISTA);
      await vi.waitFor(() => {
        expect(document.querySelector(".rearmar-out a")).not.toBeNull();
      });
      expect(encuadrados).toContainEqual({ clase: "rearmar-out note", op: { block: "nearest" } });
    } finally {
      delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView;
    }
  });

  it("al elegir una planilla, el cuadro muestra los nombres y no los correos del archivo", async () => {
    vi.stubGlobal("CompressionStream", undefined);
    abrirRearmado(fila());
    elegirArchivo(
      "Nombre,Correo,Asistió\n" +
        "María Quispe,maria@example.org,Sí\n" +
        "Ana Vargas,ana@example.org,No\n" +
        "Jorge Mamani,jorge@example.org,Sí\n" +
        "Lucía Flores,lucia@example.org,Sí",
    );
    await vi.waitFor(() => {
      expect(document.querySelector(".rearmar-out a")).not.toBeNull();
    });
    const ta = document.querySelector<HTMLTextAreaElement>("#rearmar-ta")!;
    expect(ta.value).not.toContain("@");
    expect(ta.value).toContain("María Quispe");
  });

  it("si rearmar falla, avisa a Tinkazo y deja Ver detalle con Mandar a Tinkazo", async () => {
    h.avisarError.mockClear();
    fallarAlCodificarEnlace();
    abrirRearmado(fila());
    document.querySelector<HTMLTextAreaElement>("#rearmar-ta")!.value = LISTA;
    document.querySelector<HTMLButtonElement>(".modal-card .row button")!.click();
    await vi.waitFor(() => {
      expect(document.getElementById("rearmar-out-detalle")).not.toBeNull();
    });
    expect(h.avisarError).toHaveBeenCalledWith("SITIO-01", "rearmar", expect.any(Error), document.querySelector(".rearmar-out"));
    const detalle = document.getElementById("rearmar-out-detalle")!;
    expect(detalle.querySelector("a")?.textContent).toBe(T.es.errMandar as string);
    expect(document.querySelector<HTMLElement>(".rearmar-out")?.textContent).toBe(textosDeRearmar("es").histRebuildFail);
  });

  it("si rearmar falla, Ver detalle con Copiar y Mandar a Tinkazo se lleva a la vista cuando aparece", async () => {
    fallarAlCodificarEnlace();
    const encuadrados: Element[] = [];
    Element.prototype.scrollIntoView = function (this: Element): void {
      encuadrados.push(this);
    };
    try {
      abrirRearmado(fila());
      document.querySelector<HTMLTextAreaElement>("#rearmar-ta")!.value = LISTA;
      document.querySelector<HTMLButtonElement>(".modal-card .row button")!.click();
      await vi.waitFor(() => {
        expect(encuadrados).toContain(document.getElementById("rearmar-out-detalle"));
      });
      // El foco se queda en el mensaje, que el lector de pantalla ya leyó.
      expect(document.activeElement).toBe(document.querySelector(".rearmar-out"));
    } finally {
      delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView;
    }
  });

  it("al cerrar la ventana mientras busca, la búsqueda se corta y no escribe nada más", async () => {
    // Una planilla ancha que no es la sellada, y un reloj que avanza con cada consulta: la búsqueda cede enseguida. Apenas
    // dice que está buscando, la persona cierra la ventana con Cancelar.
    const columnas = Array.from({ length: 15 }, (_, c) => `col_${c}`);
    const filas = Array.from({ length: 300 }, (_, i) => [`Persona ${i}`, ...columnas.slice(1).map((_, c) => `v${(i + c) % 3}`)].join(","));
    let reloj = 0;
    let salida: HTMLElement | null = null;
    let cancelar: HTMLButtonElement | null = null;
    let cerrada = false;
    let consultasDespues = 0;
    const ahora = vi.spyOn(performance, "now").mockImplementation(() => {
      if (cerrada) consultasDespues++;
      else if (salida?.textContent === textosDeRearmar("es").histRebuildBuscando) {
        cerrada = true;
        cancelar?.click();
      }
      return (reloj += 50);
    });
    try {
      abrirRearmado(fila());
      salida = document.querySelector<HTMLElement>(".rearmar-out");
      cancelar = document.querySelector<HTMLButtonElement>(".modal-card .row button:last-child");
      const boton = document.querySelector<HTMLButtonElement>(".modal-card .row button")!;
      elegirArchivo([["name", ...columnas.slice(1)].join(","), ...filas].join("\n"));
      // Al cortarse, los botones se liberan como siempre: es la señal de que la búsqueda terminó.
      await vi.waitFor(() => {
        expect(cerrada).toBe(true);
        expect(boton.hasAttribute("aria-disabled")).toBe(false);
      });
      expect(document.querySelector(".modal-card")).toBeNull();
      expect(salida?.textContent).toBe(textosDeRearmar("es").histRebuildBuscando);
      // Cortó en la vuelta siguiente: no siguió probando formas con la ventana cerrada.
      expect(consultasDespues).toBeLessThanOrEqual(3);
    } finally {
      ahora.mockRestore();
    }
  });

  it("si rearmar falla lo avisa y vuelve a habilitar los botones para reintentar", async () => {
    fallarAlCodificarEnlace();
    abrirRearmado(fila());
    document.querySelector<HTMLTextAreaElement>("#rearmar-ta")!.value = LISTA;
    const boton = document.querySelector<HTMLButtonElement>(".modal-card .row button")!;
    const elegir = document.querySelector<HTMLButtonElement>("#rearmar-elegir")!;
    boton.click();
    await vi.waitFor(() => {
      expect(document.querySelector<HTMLElement>(".rearmar-out")?.textContent).toBe(textosDeRearmar("es").histRebuildFail);
    });
    expect(boton.disabled).toBe(false);
    expect(elegir.disabled).toBe(false);
  });

  it("con otra lista el error se dice sin hablar de huella", async () => {
    abrirRearmado(fila());
    elegirArchivo("María Quispe\nJorge Mamani\nAna Vargas");
    await vi.waitFor(() => {
      const salida = document.querySelector<HTMLElement>(".rearmar-out");
      expect(salida?.textContent).toBe(textosDeRearmar("es").histRebuildBad);
    });
    expect((textosDeRearmar("es").histRebuildBad).toLowerCase()).not.toContain("huella");
    expect((textosDeRearmar("en").histRebuildBad).toLowerCase()).not.toContain("fingerprint");
  });
});
