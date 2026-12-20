// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { LecturaDeMomentos } from "./momentos";

/**
 * El foco que iba a la tecla de sellar (#626, parte 7). Con la herramienta por momentos la tecla vive en la mesa, que en el
 * celular está escondida mientras se arma la hoja: `focus()` sobre ella no hacía nada y el foco caía al principio de la
 * página. Recuperar la lista anterior, deshacer un archivo, destrabar el sello y seguir sin cuenta lo llevan ahora a la acción
 * del momento a la vista, o a su título. Sin la bandera, a la tecla, como siempre.
 */
const leer = (ruta: string): string => readFileSync(join(process.cwd(), ruta), "utf8");
const pagina = leer("index.html");
const $ = <E extends HTMLElement = HTMLElement>(id: string): E => document.getElementById(id) as E;

let estado: LecturaDeMomentos = { nombres: 10, premios: 1, sellada: false, revelado: false };
let momentos: typeof import("./momentos") | null = null;

async function montar(bandera: boolean): Promise<typeof import("./foco")> {
  vi.resetModules();
  sessionStorage.clear();
  history.replaceState(null, "", "/#sortear");
  document.body.innerHTML = new DOMParser().parseFromString(pagina, "text/html").body.innerHTML;
  if (bandera) document.body.dataset.ficha = "momentos";
  (await import("../../i18n")).setLang("es");
  if (bandera) {
    momentos = await import("./momentos");
    momentos.montarMomentos({ leer: () => estado });
  }
  return import("./foco");
}

afterEach(() => {
  momentos?.desmontarMomentos();
  momentos = null;
  delete document.body.dataset.ficha;
  document.body.innerHTML = "";
});

describe("llevar el foco a la tecla de sellar", () => {
  it("sin la bandera, a la tecla, en el acto", async () => {
    const f = await montar(false);
    f.enfocarLaTecla();
    expect(document.activeElement).toBe($("btn-freeze"));
  });

  it("con la bandera, en la hoja del celular, a Seguir con 10 personas si se puede seguir", async () => {
    estado = { nombres: 10, premios: 1, sellada: false, revelado: false };
    const f = await montar(true);
    momentos?.irAlMomento("lista");
    $("btn-recuperar").focus();
    f.enfocarLaTecla();
    await vi.waitFor(() => expect(document.activeElement).toBe($("momento-lista-seguir")));
  });

  it("si todavía no se puede seguir, al título del momento: nunca a un botón escondido ni al principio de la página", async () => {
    estado = { nombres: 1, premios: 1, sellada: false, revelado: false };
    const f = await montar(true);
    f.enfocarLaTecla();
    await vi.waitFor(() => expect(document.activeElement).toBe($("momento-lista-t")));
  });

  it("en la mesa, a la tecla", async () => {
    estado = { nombres: 10, premios: 1, sellada: false, revelado: false };
    const f = await montar(true);
    momentos?.irAlMomento("lista");
    $("momento-lista-seguir").click();
    expect(momentos?.momentoActual()).toBe("mesa");
    f.enfocarLaTecla();
    await vi.waitFor(() => expect(document.activeElement).toBe($("btn-freeze")));
  });

  it("los cuatro caminos que enfocaban la tecla usan el ayudante", () => {
    expect(leer("src/ui/draw.ts").match(/enfocarLaTecla\(\);/g)?.length).toBe(2);
    expect(leer("src/ui/participants.ts")).toMatch(/setList\(pisada\);\s*enfocarLaTecla\(\);/);
    expect(leer("src/ui/wallet-ui.ts")).toContain("enfocarLaTecla();");
    expect(leer("src/ui/wallet-ui.ts")).not.toContain('document.getElementById("btn-freeze")?.focus({ preventScroll: true });');
  });
});
