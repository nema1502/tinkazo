// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** Los textos para copiar de una guía: lo que sale tiene que ser lo mismo que se ve, con sus huecos llenos. */

let copiado: string[] = [];
let dejaCopiar = true;

async function pagina(html: string): Promise<Document> {
  document.body.innerHTML = `<main>${html}</main>`;
  await import("./copiar");
  return document;
}

const PIE = `<button class="bl-boton" type="button">Copiar</button><p class="bl-copiado" hidden>Listo, ya se copió</p>`;
const caja = (dentro: string, como = ""): string => `<div class="bl-copiar" data-copiar ${como}>${dentro}${PIE}</div>`;

/** Aprieta un botón y espera a que termine de copiar o de avisar. */
async function tocar(b: Element | null | undefined): Promise<void> {
  if (!b) throw new Error("no está el botón");
  (b as HTMLButtonElement).click();
  await new Promise((r) => setTimeout(r, 0));
  await new Promise((r) => setTimeout(r, 0));
}

function escribir(c: Element | null | undefined, texto: string, aviso = "input"): void {
  const campo = c as HTMLInputElement;
  campo.value = texto;
  campo.dispatchEvent(new Event(aviso, { bubbles: true }));
}

beforeEach(() => {
  copiado = [];
  dejaCopiar = true;
  vi.resetModules();
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  vi.stubGlobal("navigator", {
    clipboard: {
      writeText: async (t: string) => {
        if (!dejaCopiar) throw new Error("sin permiso");
        copiado.push(t);
      },
    },
  });
  document.execCommand = () => false;
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("los textos para copiar", () => {
  it("el mismo hueco en dos cajas se escribe una sola vez", async () => {
    const d = await pagina(caja("<p>Sorteo de [premio].</p>") + caja("<p>Ganaste [premio]. Te esperamos en [lugar].</p>"));
    escribir(d.querySelector("input"), "una torta");
    await tocar(d.querySelectorAll("button")[1]);
    expect(copiado).toEqual(["Ganaste una torta. Te esperamos en [lugar]."]);
  });

  it("un número viene propuesto y se cambia, y el lector de pantalla escucha la frase entera", async () => {
    const d = await pagina(caja("<p><b>Hay</b> [24] horas para contestar</p><p>Hasta [24] personas</p>"));
    const [horas, personas] = [...d.querySelectorAll("input")];
    expect(horas?.value).toBe("24");
    expect(horas?.getAttribute("aria-label")).toBe("Hay 24 horas para contestar");
    escribir(horas, "48");
    expect(personas?.value).toBe("24");
    await tocar(d.querySelector("button"));
    expect(copiado).toEqual(["Hay 48 horas para contestar\nHasta 24 personas"]);
  });

  it.each([
    ["sin números", "Ana\n\n Luis \nRosa"],
    ["con números", "1. Ana\n2) Luis\n3 - Rosa"],
  ])("la lista pegada %s sale numerada una sola vez", async (_, pegada) => {
    const d = await pagina(caja("<p>Entran:</p><p data-lista>[los nombres]</p>"));
    escribir(d.querySelector("textarea"), pegada, "change");
    expect(d.querySelector("textarea")?.value).toBe("1. Ana\n2. Luis\n3. Rosa");
    await tocar(d.querySelector("button"));
    expect(copiado).toEqual(["Entran:\n1. Ana\n2. Luis\n3. Rosa"]);
  });

  it("de una caja con una fórmula se copia solo la fórmula, tal cual", async () => {
    const d = await pagina(caja("<p>Para Excel en español:</p><p><code>=INDICE(A2:A[9];1)</code></p>"));
    expect(d.querySelector("input")).toBeNull();
    await tocar(d.querySelector("button"));
    expect(copiado).toEqual(["=INDICE(A2:A[9];1)"]);
  });

  it("el botón con otro separador copia la fórmula entera con ese, y el otro la deja como se ve", async () => {
    const otro = `<button type="button" data-otro-separador>Con el otro</button>`;
    const d = await pagina(caja(`<code>=INDICE(A2:A51;<wbr>SECUENCIA(3;1))</code>${otro}`) + caja(`<code>=INDEX(A2:A51,<wbr>SEQUENCE(3,1))</code>${otro}`));
    for (const b of d.querySelectorAll("button")) await tocar(b);
    expect(copiado).toEqual(["=INDICE(A2:A51,SECUENCIA(3,1))", "=INDICE(A2:A51;SECUENCIA(3;1))", "=INDEX(A2:A51;SEQUENCE(3;1))", "=INDEX(A2:A51,SEQUENCE(3,1))"]);
  });

  it("los títulos entran solo si la caja lo pide, con un renglón vacío antes", async () => {
    const texto = "<h3>Quiénes</h3><p>Todos</p><h3>Cuándo</h3><p>Hoy</p>";
    const d = await pagina(caja(texto) + caja(texto, "data-con-titulos"));
    await tocar(d.querySelectorAll("button")[0]);
    await tocar(d.querySelectorAll("button")[1]);
    expect(copiado).toEqual(["Todos\nHoy", "Quiénes\nTodos\n\nCuándo\nHoy"]);
  });

  it("avisa que se copió en un lugar que el lector de pantalla ya conoce", async () => {
    const d = await pagina(caja("<p>Hola</p>"));
    const aviso = d.querySelector<HTMLElement>(".bl-copiado");
    expect([aviso?.hidden, aviso?.textContent, aviso?.getAttribute("role")]).toEqual([false, "", "status"]);
    await tocar(d.querySelector("button"));
    expect(aviso?.textContent).toBe("Listo, ya se copió");
  });

  it("sin permiso para copiar, el texto queda a la vista, y se pone al día si se cambia", async () => {
    dejaCopiar = false;
    const d = await pagina(caja("<p>Va [premio]</p>"));
    await tocar(d.querySelector("button"));
    escribir(d.querySelector("input"), "una planta");
    await tocar(d.querySelector("button"));
    const aMano = [...d.querySelectorAll<HTMLTextAreaElement>("textarea.bl-a-mano")];
    expect(aMano.map((t) => t.value)).toEqual(["Va una planta"]);
    expect(d.querySelector(".bl-copiado")?.textContent).toBe("");
  });

  it("Mandar abre WhatsApp con el mensaje escrito, sin copiar nada", async () => {
    const d = await pagina(`<div data-copiar><p>Gané [premio]</p><button type="button" data-mandar>Mandar</button></div>`);
    const abrir = vi.spyOn(window, "open").mockReturnValue({ opener: null } as unknown as Window);
    escribir(d.querySelector("input"), "un libro");
    await tocar(d.querySelector("button"));
    const adonde = new URL(String(abrir.mock.calls[0]?.[0]));
    expect([adonde.host, adonde.searchParams.get("text")]).toEqual(["web.whatsapp.com", "Gané un libro"]);
    expect(copiado).toEqual([]);
  });
});
