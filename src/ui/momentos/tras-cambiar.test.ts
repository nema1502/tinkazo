// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

/**
 * El foco después de Empezar con otra lista, Devolver a la lista y Recuperar la lista anterior, con la herramienta por momentos
 * (issue 644). Pegar lista y Sellar pueden estar escondidos en ese momento, y `focus()` sobre algo escondido no hace nada: el
 * botón tocado ya se escondió y el foco caía al principio de la página. Con la página de verdad (`index.html`), la lista de
 * verdad y sin red.
 */
const pagina = readFileSync(join(process.cwd(), "index.html"), "utf8");
const $ = (id: string): HTMLElement => document.getElementById(id) as HTMLElement;

let momentos: typeof import("./momentos") | null = null;

/**
 * Como en el navegador: `focus()` sobre algo escondido no hace nada. El de jsdom no mira si se ve, y la prueba pasaría con el
 * foco en un botón que nadie ve.
 */
const focoDeJsdom = HTMLElement.prototype.focus;
function focoComoElNavegador(): void {
  HTMLElement.prototype.focus = function (this: HTMLElement, o?: FocusOptions) {
    if (this.closest("[hidden]") || this.style.display === "none") return;
    focoDeJsdom.call(this, o);
  };
}

/** Una pantalla táctil: el foco en el cuadro abriría el teclado. */
function tactil(): void {
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: q === "(pointer: coarse)", media: q, addEventListener: () => undefined, removeEventListener: () => undefined }));
}

/** La herramienta con la bandera de los momentos, en la lista, con tres personas anotadas. */
async function montar(): Promise<{ p: typeof import("../participants"); tc: typeof import("../tras-cambiar") }> {
  vi.resetModules();
  sessionStorage.clear();
  history.replaceState(null, "", "/#sortear");
  document.body.innerHTML = new DOMParser().parseFromString(pagina, "text/html").body.innerHTML;
  document.body.dataset.ficha = "momentos";
  focoComoElNavegador();
  Element.prototype.scrollIntoView = () => undefined;
  (await import("../../i18n")).setLang("es");
  const p = await import("../participants");
  const pr = await import("../premios");
  p.bindParticipants();
  pr.montarPremios();
  p.setList("Ana Rojas\nBeto Paz\nNora Gil");
  momentos = await import("./momentos");
  momentos.montarMomentos();
  momentos.irAlMomento("lista");
  const tc = await import("../tras-cambiar");
  return { p, tc };
}

/** Con la lista armada, Pegar lista y Sellar están escondidos: así llega quien toca Empezar con otra lista o Devolver. */
async function conTodoEscondido(): Promise<void> {
  await vi.waitFor(() => expect($("btn-pegar").closest("[hidden]")).not.toBeNull());
  expect($("btn-freeze").closest("[hidden]")).not.toBeNull();
  document.body.focus();
  (document.activeElement as HTMLElement | null)?.blur();
}

afterEach(() => {
  HTMLElement.prototype.focus = focoDeJsdom;
  vi.unstubAllGlobals();
  momentos?.desmontarMomentos();
  momentos = null;
  delete document.body.dataset.ficha;
  document.body.innerHTML = "";
});

describe("el foco tras cambiar la lista, con la herramienta por momentos (#644)", () => {
  it("en el celular, Empezar con otra lista deja el foco en Pegar lista, que vuelve a verse con el cuadro vacío, y no en el principio de la página", async () => {
    const { p, tc } = await montar();
    await conTodoEscondido();
    tactil();
    // Como `empezarConOtraLista`: el cuadro se vacía y el foco va donde sigue.
    p.setList("");
    tc.enfocarTrasEmpezar($("ta") as HTMLTextAreaElement);
    await vi.waitFor(() => expect(document.activeElement).toBe($("btn-pegar")));
    expect($("btn-pegar").closest("[hidden]")).toBeNull();
  });

  it("Devolver a la lista, con Sellar escondido, deja el foco en lo que sigue del momento y no en el principio de la página", async () => {
    const { tc } = await montar();
    await conTodoEscondido();
    tc.enfocarConLaNota();
    await vi.waitFor(() => expect(document.activeElement).toBe($("momento-lista-seguir")));
  });

  it("Recuperar la lista anterior ata la nota de quiénes salieron al botón que de verdad tiene el foco, y la suelta cuando la nota se va", async () => {
    const { tc } = await montar();
    await conTodoEscondido();
    const nota = $("again-note");
    nota.textContent = "Ana Rojas salió de la lista.";
    nota.style.display = "block";
    tc.enfocarConLaNota();
    const seguir = $("momento-lista-seguir");
    await vi.waitFor(() => expect(document.activeElement).toBe(seguir));
    expect((seguir.getAttribute("aria-describedby") ?? "").split(/\s+/)).toContain("again-note");
    expect($("btn-freeze").getAttribute("aria-describedby") ?? "").not.toContain("again-note");
    nota.style.display = "none";
    tc.soltarLaNota();
    expect(seguir.getAttribute("aria-describedby") ?? "").not.toContain("again-note");
  });

  it("en el celular, Cambiar la lista con Sellar y Pegar lista escondidos deja el foco en lo que sigue del momento, con la nota atada, y no en el principio de la página", async () => {
    const { tc } = await montar();
    await conTodoEscondido();
    tactil();
    const nota = $("again-note");
    nota.textContent = "Beto Paz ya ganó y salió de la lista.";
    nota.style.display = "block";
    tc.enfocarTrasCambiar($("ta") as HTMLTextAreaElement);
    const seguir = $("momento-lista-seguir");
    await vi.waitFor(() => expect(document.activeElement).toBe(seguir));
    expect((seguir.getAttribute("aria-describedby") ?? "").split(/\s+/)).toContain("again-note");
    // La nota no queda atada a un botón que nadie ve.
    expect($("btn-freeze").getAttribute("aria-describedby") ?? "").not.toContain("again-note");
    expect($("btn-pegar").getAttribute("aria-describedby") ?? "").not.toContain("again-note");
  });

  it("en el celular, si Cambiar la lista dejó el cuadro vacío, el foco va a Pegar lista, que vuelve a verse, y no al cuadro", async () => {
    const { p, tc } = await montar();
    await conTodoEscondido();
    tactil();
    // Ganaron todos: Cambiar lista vacía el cuadro y el momento se pinta con Pegar lista a la vista.
    p.setList("");
    tc.enfocarTrasCambiar($("ta") as HTMLTextAreaElement);
    await vi.waitFor(() => expect(document.activeElement).toBe($("btn-pegar")));
    expect($("btn-pegar").closest("[hidden]")).toBeNull();
  });

  describe("en la pantalla del mundo, donde lo de los momentos está tapado", () => {
    /** Tu gente, con sus controles, y lo de los momentos escondido por la hoja de estilos. */
    async function enElMundo(sinVer: string[] = []): Promise<Awaited<ReturnType<typeof montar>>> {
      const m = await montar();
      document.body.dataset.mundoVivo = "";
      document.body.insertAdjacentHTML("beforeend", `<input id="mundo-nombre"><button id="mundo-pegar">Pegar</button><button class="mu-cuantas">3</button>`);
      for (const id of ["ta", "btn-pegar", "btn-freeze", "momento-lista-seguir", ...sinVer]) $(id).style.display = "none";
      return m;
    }
    afterEach(() => void delete document.body.dataset.mundoVivo);

    it("Empezar con otra lista va a escribir el primer nombre, y en el celular a Pegar, que no abre el teclado", async () => {
      const { tc } = await enElMundo();
      tc.enfocarTrasEmpezar($("ta") as HTMLTextAreaElement);
      await vi.waitFor(() => expect(document.activeElement).toBe($("mundo-nombre")));
      tactil();
      tc.enfocarTrasEmpezar($("ta") as HTMLTextAreaElement);
      await vi.waitFor(() => expect(document.activeElement).toBe($("mundo-pegar")));
    });

    it("Recuperar y Devolver van a lo que se ve, con la nota atada solo a ese", async () => {
      const { tc } = await enElMundo(["mundo-pegar", "btn-recuperar"]);
      const nota = $("again-note"), cuantas = document.querySelector(".mu-cuantas") as HTMLElement;
      nota.textContent = "Ana Rojas salió de la lista.";
      nota.style.display = "block";
      tc.enfocarConLaNota();
      await vi.waitFor(() => expect(document.activeElement).toBe(cuantas));
      expect(cuantas.getAttribute("aria-describedby")).toContain("again-note");
      expect($("mundo-pegar").getAttribute("aria-describedby")).toBeNull();
      nota.style.display = "none";
      tc.soltarLaNota();
      expect(cuantas.getAttribute("aria-describedby")).toBeNull();
    });
  });
});
