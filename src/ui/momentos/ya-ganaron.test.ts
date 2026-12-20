// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

/**
 * Con la herramienta por momentos, la línea de quienes ya ganaron (issue 624) vive en la lista, y Sellar en todo listo, que
 * esconde la lista. El toque de Sellar no puede sellar sin que la línea se haya visto (issue 644, docs/ux.md, principio 9):
 * lleva a la lista con la línea a la vista, y el toque siguiente, con la misma línea, sella. Con la página de verdad
 * (`index.html`), la lista de verdad y sin red.
 */
const pagina = readFileSync(join(process.cwd(), "index.html"), "utf8");
const $ = (id: string): HTMLElement => document.getElementById(id) as HTMLElement;
/** Se ve: pintada y sin una parte escondida alrededor. */
const seVe = (id: string): boolean => $(id).style.display !== "none" && $(id).closest("[hidden]") === null;

let momentos: typeof import("./momentos") | null = null;

/** La herramienta con la bandera de los momentos, como `main.ts`, con Ana Rojas anotada como ganadora y en la lista. */
async function montar(): Promise<typeof import("../participants")> {
  vi.resetModules();
  sessionStorage.clear();
  history.replaceState(null, "", "/#sortear");
  document.body.innerHTML = new DOMParser().parseFromString(pagina, "text/html").body.innerHTML;
  document.body.dataset.ficha = "momentos";
  Element.prototype.scrollIntoView = () => undefined;
  const p = await import("../participants");
  const pr = await import("../premios");
  const g = await import("../ganadores");
  const yg = await import("../ya-ganaron");
  p.bindParticipants();
  pr.montarPremios();
  g.montarGanadores();
  yg.anotarQuienesGanaron([["Ana Rojas", "Ana Rojas"]]);
  const ta = $("ta") as HTMLTextAreaElement;
  ta.value = "Ana Rojas\nBeto Paz\nNora Gil";
  ta.dispatchEvent(new Event("input", { bubbles: true }));
  momentos = await import("./momentos");
  momentos.montarMomentos();
  return p;
}

afterEach(() => {
  momentos?.desmontarMomentos();
  momentos = null;
  delete document.body.dataset.ficha;
  document.body.innerHTML = "";
});

describe("la línea de quienes ya ganaron, con la herramienta por momentos (#644)", () => {
  it("en todo listo la línea está pintada pero en la lista escondida: el toque de Sellar lleva a la lista y no sella", async () => {
    const p = await montar();
    expect(momentos?.llevarATodoListo({ confirmar: true })).toBe(true);
    expect($("ya-ganaron").style.display).not.toBe("none");
    expect(seVe("ya-ganaron")).toBe(false);
    expect(p.faltaDecirQuienesYaGanaron()).toBe(true);
    expect(momentos?.momentoActual()).toBe("lista");
    expect(seVe("ya-ganaron")).toBe(true);
    expect($("ya-ganaron-texto").textContent).toBe("Ana Rojas ganó en un sorteo anterior y está en la lista.");
  });

  it("ya vista, de vuelta en todo listo el toque siguiente sella: volver a meter a alguien puede ser a propósito", async () => {
    const p = await montar();
    momentos?.llevarATodoListo({ confirmar: true });
    expect(p.faltaDecirQuienesYaGanaron()).toBe(true);
    expect(momentos?.llevarATodoListo()).toBe(true);
    expect(p.faltaDecirQuienesYaGanaron()).toBe(false);
  });

  it("con otra persona que ya ganó, la línea cambia y vuelve a llevar a la lista", async () => {
    const p = await montar();
    momentos?.llevarATodoListo({ confirmar: true });
    expect(p.faltaDecirQuienesYaGanaron()).toBe(true);
    const yg = await import("../ya-ganaron");
    yg.anotarQuienesGanaron([["Nora Gil", "Nora Gil"]]);
    p.renderNames();
    expect(momentos?.llevarATodoListo()).toBe(true);
    expect(p.faltaDecirQuienesYaGanaron()).toBe(true);
    expect(momentos?.momentoActual()).toBe("lista");
  });
});
