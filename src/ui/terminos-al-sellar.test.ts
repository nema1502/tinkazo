// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { T } from "../i18n";

/**
 * Los términos se aceptan una vez. Quien entra por la ventana de entrar los acepta ahí. Quien ya tenía la sesión abierta de antes
 * no pasa por ella: hasta su primer sello en Oficial, la línea va pegada a la tecla. En Prueba no hay nada que aceptar.
 */
const h = vi.hoisted(() => ({ red: "mainnet" as "mainnet" | "testnet" }));
vi.mock("../stellar/config", async (orig) => {
  const o = await orig<typeof import("../stellar/config")>();
  return {
    ...o,
    get network() {
      return { ...o.network, name: h.red };
    },
  };
});

const html = readFileSync(join(process.cwd(), "index.html"), "utf8");
const raiz = (archivo: string): string => readFileSync(join(process.cwd(), archivo), "utf8");

beforeEach(() => {
  vi.resetModules();
  h.red = "mainnet";
  localStorage.clear();
  document.body.innerHTML = new DOMParser().parseFromString(html, "text/html").body.innerHTML;
});

const linea = (): HTMLElement => document.getElementById("tecla-terminos") as HTMLElement;
const conSesion = (): boolean => document.dispatchEvent(new CustomEvent("tinkazo:sesion", { detail: "GABC" }));

/** Dónde queda la línea en la pantalla: `arriba` es su borde de arriba, con 20 px de alto. */
function lineaEn(arriba: number): void {
  linea().getBoundingClientRect = () => ({ top: arriba, bottom: arriba + 20, left: 0, right: 300, width: 300, height: 20, x: 0, y: arriba, toJSON: () => ({}) });
}

/** Toca Sellar la lista (o la barra de abajo, que hace el mismo clic) y el sello entra. */
function sellar(): void {
  (document.getElementById("btn-freeze") as HTMLButtonElement).click();
  document.dispatchEvent(new CustomEvent("tinkazo:sellado"));
}

describe("los términos, para quien no pasó por la ventana de entrar", () => {
  it("la línea vive junto a la tecla, nace escondida y enlaza los términos", () => {
    expect(linea().closest(".tecla")).not.toBeNull();
    expect(linea().hidden).toBe(true);
    expect(linea().dataset.iHtml).toBe("sellarTerminos");
    expect(linea().innerHTML).toBe(T.es.sellarTerminos);
    expect(linea().querySelector("a")?.target).toBe("_blank");
    expect(linea().querySelector("a")?.rel).toBe("noopener");
    expect(linea().querySelector("a")?.getAttribute("href")).toBe("/terminos.html");
  });

  it("al leer los términos no se sale de la lista ni se acepta nada, incluso al cambiar de idioma", async () => {
    const { setLang, usarTextos } = await import("../idioma");
    const m = await import("./terminos-al-sellar");
    usarTextos(T);
    setLang("es");
    m.iniciarTerminosAlSellar(() => true);
    for (const lang of ["es", "en", "es"] as const) {
      if (document.documentElement.lang !== lang) setLang(lang);
      const link = linea().querySelector("a")!;
      expect(link.getAttribute("href")).toBe("/terminos.html");
      expect(link.target).toBe("_blank");
      expect(link.relList.contains("noopener")).toBe(true);
      // Lo dice una sola vez, adentro del enlace, y no a la vista.
      expect(link.textContent).toBe(lang === "es" ? "términos (en otra pestaña)" : "terms (in a new tab)");
      expect(link.querySelector(".sr-only")).not.toBeNull();
      link.addEventListener("click", (event) => event.preventDefault());
      link.click();
      expect(m.terminosAceptados()).toBe(false);
      expect(linea().hidden).toBe(false);
    }
  });

  it("en Oficial, con la sesión retomada y sin aceptación anotada, se ve hasta el primer sello, y después no vuelve", async () => {
    const m = await import("./terminos-al-sellar");
    m.iniciarTerminosAlSellar(() => false);
    expect(linea().hidden).toBe(true);
    conSesion();
    expect(linea().hidden).toBe(false);
    lineaEn(400);
    sellar();
    expect(m.terminosAceptados()).toBe(true);
    expect(linea().hidden).toBe(true);
    conSesion();
    expect(linea().hidden).toBe(true);
  });

  it("sellar con la línea fuera de la pantalla (por la barra de abajo, con zoom o apaisado) no anota nada: la línea sigue para el próximo sello", async () => {
    const m = await import("./terminos-al-sellar");
    m.iniciarTerminosAlSellar(() => true);
    expect(linea().hidden).toBe(false);
    // Debajo del borde de la pantalla: la barra de abajo hace el clic en la tecla, que tampoco se ve.
    lineaEn(innerHeight + 40);
    sellar();
    expect(m.terminosAceptados()).toBe(false);
    expect(linea().hidden).toBe(false);
    // Tapada por la barra de abajo, tampoco.
    const barra = document.getElementById("siguiente") as HTMLElement;
    barra.classList.add("on");
    barra.getBoundingClientRect = () => ({ top: innerHeight - 64, bottom: innerHeight, left: 0, right: 300, width: 300, height: 64, x: 0, y: innerHeight - 64, toJSON: () => ({}) });
    lineaEn(innerHeight - 40);
    sellar();
    expect(m.terminosAceptados()).toBe(false);
    // Un sello que no salió de tocar la tecla no anota nada.
    barra.classList.remove("on");
    lineaEn(400);
    document.dispatchEvent(new CustomEvent("tinkazo:sellado"));
    expect(m.terminosAceptados()).toBe(false);
    // A la vista al tocar, sí.
    sellar();
    expect(m.terminosAceptados()).toBe(true);
  });

  it("con la sesión ya abierta al armarse la herramienta, también", async () => {
    const m = await import("./terminos-al-sellar");
    m.iniciarTerminosAlSellar(() => true);
    expect(linea().hidden).toBe(false);
  });

  it("quien entró por la ventana de entrar ya los aceptó: no se ve", async () => {
    const m = await import("./terminos-al-sellar");
    m.anotarTerminos();
    m.iniciarTerminosAlSellar(() => true);
    expect(linea().hidden).toBe(true);
  });

  it("en Prueba no hay nada que aceptar, y sellar ahí no anota nada", async () => {
    h.red = "testnet";
    const m = await import("./terminos-al-sellar");
    m.iniciarTerminosAlSellar(() => true);
    expect(linea().hidden).toBe(true);
    document.dispatchEvent(new CustomEvent("tinkazo:sellado"));
    expect(m.terminosAceptados()).toBe(false);
  });

  it("en el ensayo, el stand y la demo no se sella nada de verdad: la línea no sale, y si estaba se va al entrar en ellos", async () => {
    sessionStorage.clear();
    const modo = await import("../ensayo-modo");
    const m = await import("./terminos-al-sellar");
    m.iniciarTerminosAlSellar(() => true);
    expect(linea().hidden).toBe(false);
    modo.marcarEnsayo(true);
    expect(linea().hidden).toBe(true);
    // Sellar en el ensayo no anota ninguna aceptación.
    document.dispatchEvent(new CustomEvent("tinkazo:sellado"));
    expect(m.terminosAceptados()).toBe(false);
    modo.marcarEnsayo(false);
    expect(linea().hidden).toBe(false);
    modo.marcarStand(true);
    expect(linea().hidden).toBe(true);
    modo.marcarStand(false);
    expect(linea().hidden).toBe(false);
    history.replaceState(null, "", "/?demo=race");
    try {
      m.pintarTerminosAlSellar();
      expect(linea().hidden).toBe(true);
    } finally {
      history.replaceState(null, "", "/");
    }
  });

  it("con el panel de una campaña que no deja sellar desde el cuadro, la línea se esconde junto con la tecla", () => {
    const css = raiz("src/campana/campana-sala.css").replace(/\/\*[\s\S]*?\*\//g, "");
    // Cada regla que esconde la tecla o su fila también esconde la línea de los términos.
    const reglas = css.split("}").filter((r) => /#btn-freeze|\.sellar-acciones/.test(r.split("{")[0] ?? "") && /display:\s*none/.test(r));
    expect(reglas.length).toBeGreaterThanOrEqual(3);
    for (const r of reglas) expect(r.split("{")[0], r.slice(0, 120)).toContain("#tecla-terminos");
  });

  it("el texto está en los dos idiomas, con el enlace solo en la palabra términos", () => {
    expect(T.es.sellarTerminos).toBe('Al sellar aceptás los <a href="/terminos.html" target="_blank" rel="noopener">términos<span class="sr-only"> (en otra pestaña)</span></a>.');
    expect(T.en.sellarTerminos).toBe('By sealing you accept the <a href="/terminos.html" target="_blank" rel="noopener">terms<span class="sr-only"> (in a new tab)</span></a>.');
  });

  it("anotarlos al entrar esconde la línea en el acto, aunque la sesión se haya pintado antes", async () => {
    const m = await import("./terminos-al-sellar");
    m.iniciarTerminosAlSellar(() => false);
    // La sesión se pinta (y avisa) antes de que la entrada termine de anotar la aceptación.
    conSesion();
    expect(linea().hidden).toBe(false);
    m.anotarTerminos();
    expect(linea().hidden).toBe(true);
  });

  it("entrar los anota solo si la línea estaba a la vista, y la herramienta arma la línea", () => {
    const w = raiz("src/ui/wallet-ui.ts");
    const despues = /async function afterConnect\([\s\S]*?\n\}/.exec(w)?.[0] ?? "";
    expect(despues).toContain('if (terminosALaVista && network.name === "mainnet") anotarTerminos();');
    // La ventana de entrar los muestra siempre en Oficial: el correo y lo demás pasan que estaban a la vista.
    expect(w.match(/await afterConnect\([^;]*, true\);/g)?.length).toBe(2);
    // Entrar directo a Google pasa lo que le dijo quien lo llamó.
    expect(w).toContain('await afterConnect(w, pollarWallet, address, "google", null, opciones.conTerminos === true);');
    // La portada y la franja del cupón llevan la línea debajo del botón.
    expect(raiz("src/main.ts")).toContain("void entrar({ conTerminos: true });");
    expect(raiz("src/ui/cupon-enlace-entorno.ts")).toContain("entrar: () => void entrar({ conTerminos: true, cupon: true }),");
    // La campaña y entrar de nuevo no la muestran: no los anotan, y la línea sale junto a la tecla en el primer sello.
    expect(raiz("src/ui/campana-comision-real.ts")).toContain("await entrar({ soloGoogle: true });");
    expect(raiz("src/ui/cuenta-lista-flujo.ts")).not.toContain("conTerminos");
    expect(raiz("src/main.ts")).toMatch(/iniciarTerminosAlSellar\(\(\) => !!currentSession\(\)\);/);
  });
});
