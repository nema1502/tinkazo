// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { T } from "../i18n";

/**
 * La ficha del sorteo (16 de diciembre de 2026): el modo, la lista, el premio, cuántos ganan y la tecla, y nada explicado antes
 * de que pase. Se prueba con el markup de verdad. Cuántas palabras se ven se mide en Chrome
 * (`scripts/audit-palabras-a-la-vista.mjs`); acá se cuida lo que una prueba sin pantalla puede cuidar.
 */
const leer = (ruta: string): string => readFileSync(join(process.cwd(), ruta), "utf8");
const pagina = leer("index.html");
const $ = <E extends HTMLElement = HTMLElement>(id: string): E => document.getElementById(id) as E;
const ficha = (): HTMLElement => $("sec-participants");
const tecla = (): HTMLButtonElement => $<HTMLButtonElement>("btn-freeze");
const orden = (...ids: string[]): void => {
  for (let i = 1; i < ids.length; i++) expect(pagina.indexOf(`id="${ids[i - 1]}"`), `${ids[i - 1]} antes de ${ids[i]}`).toBeLessThan(pagina.indexOf(`id="${ids[i]}"`));
};
const escribir = (texto: string): void => {
  $<HTMLTextAreaElement>("ta").value = texto;
  $("ta").dispatchEvent(new Event("input", { bubbles: true }));
};

async function montar(): Promise<typeof import("../i18n")> {
  vi.resetModules();
  sessionStorage.clear();
  localStorage.clear();
  document.body.innerHTML = new DOMParser().parseFromString(pagina, "text/html").body.innerHTML;
  const i18n = await import("../i18n");
  i18n.setLang("es");
  const p = await import("./participants");
  p.bindParticipants();
  (await import("./premios")).montarPremios();
  (await import("./ganadores")).montarGanadores();
  (await import("./turnos")).montarTurnos();
  (await import("./luma-ayuda")).initLumaAyuda();
  (await import("./ficha")).iniciarFicha();
  p.renderNames();
  return i18n;
}

beforeEach(() => history.replaceState(null, "", "/"));
afterEach(() => {
  vi.unstubAllEnvs();
  document.body.innerHTML = "";
});

describe("el markup de la ficha", () => {
  beforeEach(() => {
    document.body.innerHTML = new DOMParser().parseFromString(pagina, "text/html").body.innerHTML;
  });

  it("va en su orden: el modo, la lista, el premio, cuántos ganan, Más opciones y la tecla, que cierra la hoja", () => {
    orden("turnos-opcion", "lista-cab", "ta", "origenes", "mas-formas", "premio-campo", "ganadores-control", "mas-opciones", "btn-freeze");
  });

  it("el premio y cuántos ganan están a la vista, fuera de Más opciones", () => {
    for (const id of ["prize", "nw-mas", "btn-freeze"]) expect($("mas-opciones").contains($(id)), id).toBe(false);
  });

  it("Más formas y Más opciones son cuadros con ícono y hasta tres palabras, sin frases al lado", () => {
    for (const caja of ["mas-formas", "mas-opciones"]) {
      const cuadros = [...$(caja).querySelectorAll<HTMLElement>(".cuadro-op")];
      expect(cuadros.length, caja).toBeGreaterThanOrEqual(4);
      for (const c of cuadros) {
        expect(c.dataset.ico, c.id).toBeTruthy();
        expect((c.textContent ?? "").trim().split(/\s+/).length, c.id).toBeLessThanOrEqual(3);
      }
      // Ni frases ni etiquetas al lado: lo que hay que explicar sale al elegir cada uno.
      expect($(caja).querySelector(".cuadros p, .cuadros small"), caja).toBeNull();
    }
    const enFormas = [...$("mas-formas").querySelectorAll("[id]")].map((e) => e.id);
    expect(enFormas).toEqual(expect.arrayContaining(["csv", "luma-q", "btn-stand", "btn-interactivos"]));
    const enOpciones = [...$("mas-opciones").querySelectorAll("[id]")].map((e) => e.id);
    expect(enOpciones).toEqual(expect.arrayContaining(["btn-varias", "logo-poner", "btn-rules-pre", "btn-red", "sellar-oficial", "btn-como"]));
  });

  it("todo botón solo con ícono tiene su nombre para el lector de pantalla y, si no es menos o más, su ayuda al pasar el mouse", () => {
    const solos = [...ficha().querySelectorAll<HTMLButtonElement>("button")].filter((b) => b.dataset.ico && !b.textContent?.trim() && !b.style.display);
    expect(solos.map((b) => b.id)).toEqual(expect.arrayContaining(["btn-sala", "btn-otro-nombre", "nw-menos", "nw-mas", "prize-plata-x"]));
    for (const b of solos) {
      expect(b.getAttribute("aria-label"), b.id).toBeTruthy();
      const clave = b.dataset.iAria ?? "";
      for (const l of ["es", "en"] as const) expect(typeof T[l][clave], `${l}.${clave}`).toBe("string");
      if (!b.id.startsWith("nw-")) expect(b.title, b.id).toBeTruthy();
    }
  });

  it("en la ficha no hay ningún enlace suelto: solo el botón de la campaña, que sale si el premio es plata", () => {
    const enlaces = [...ficha().querySelectorAll("a")].filter((a) => !a.closest(".stand-sala"));
    expect(enlaces.map((a) => a.getAttribute("href")).sort()).toEqual(["/crear-campana.html"]);
    expect([...ficha().querySelectorAll(".enlace")].filter((e) => !e.closest(".stand-sala"))).toEqual([]);
  });

  it("ni una línea de texto suelta: lo que se lee de entrada son títulos, botones, campos y datos", () => {
    const visible = (e: Element): boolean => {
      for (let n: Element | null = e; n; n = n.parentElement) if (n instanceof HTMLElement && (n.hidden || n.style.display === "none" || n.classList.contains("sr-only") || (n.matches("details") && n !== e))) return false;
      return true;
    };
    const parrafos = [...ficha().querySelectorAll("p, small, li, aside")].filter((p) => !p.closest(".stand-sala") && visible(p) && p.textContent?.trim());
    expect(parrafos.map((p) => `${p.id}: ${p.textContent?.trim()}`)).toEqual([]);
  });

  it("una sola acción principal en el markup: la tecla", () => {
    const principales = [...ficha().querySelectorAll(".primary")].filter((e) => !e.closest(".stand-sala"));
    expect(principales.map((e) => e.id)).toEqual(["btn-freeze"]);
    // Elegir el archivo de Luma toma el color recién cuando es lo único que se puede hacer: sin nombres, con la tecla apagada.
    expect(leer("src/ficha.css")).toMatch(/\.ficha-hoja:has\(#btn-freeze:disabled\) \.luma-ayuda #luma-chip \{[^}]*background: var\(--magenta\)/);
  });

  it("Guardado y Guardando llevan el ícono de la familia, aunque el código los muestre con display: block", () => {
    const hoja = leer("src/iconos.css");
    expect(hoja).toMatch(/\[data-ico="listo"\], #grab-estado\[data-grabacion="guardado"\] \{/);
    expect(hoja).toMatch(/\[data-ico="historial"\], #grab-estado\[data-grabacion="guardando"\] \{/);
    // Con display: block en el atributo style, el ícono de ::before quedaba en línea y sin ancho: la etiqueta se fuerza a fila.
    expect(leer("src/ficha.css")).toMatch(/#grab-estado:is\(\[data-grabacion="guardado"\], \[data-grabacion="guardando"\]\):not\(\[style\*="none"\]\) \{ display: inline-flex !important; \}/);
  });

  it("los íconos que pide la página existen, y son una sola familia: la misma grilla y el mismo trazo", () => {
    const hoja = leer("src/iconos.css");
    const dibujados = new Set([...hoja.matchAll(/\[data-ico="([\w-]+)"\][^{]*\{/g)].map((m) => m[1]));
    const pedidos = new Set([...pagina.matchAll(/data-ico="([\w-]+)"/g)].map((m) => m[1]));
    expect([...pedidos].filter((p) => !dibujados.has(p))).toEqual([]);
    expect(dibujados.has("amigo")).toBe(true);
    const dibujos = [...hoja.matchAll(/<svg [^>]*>/g)].map((m) => m[0]);
    expect(dibujos.length).toBe(dibujados.size);
    expect(new Set(dibujos).size).toBe(1);
    expect(dibujos[0]).toContain("stroke-width='2'");
  });
});

describe("la tecla dice cuántos, o qué falta", () => {
  it("sin nombres pide dos, con uno pide uno y con dos o más dice cuántos, en los dos idiomas", async () => {
    const i18n = await montar();
    expect(tecla().disabled).toBe(true);
    expect(tecla().textContent).toBe("Poné 2 nombres");
    escribir("Ana");
    expect(tecla().textContent).toBe("Falta 1 nombre");
    escribir("Ana\nBeto\nCarla");
    expect(tecla().disabled).toBe(false);
    expect(tecla().textContent).toBe("Sellar los 3 nombres");
    i18n.setLang("en");
    expect(tecla().textContent).toBe("Seal the 3 names");
    escribir("Ana\nBeto\nCarla\nDora");
    expect(tecla().textContent).toBe("Seal the 4 names");
    i18n.setLang("es");
  });

  it("lo que se va a sellar queda para el lector de pantalla, atado a la tecla", async () => {
    await montar();
    escribir("Ana\nBeto\nCarla");
    expect(tecla().getAttribute("aria-describedby")).toBe("sellar-resumen");
    expect($("sellar-resumen").textContent).toContain("3 personas, 1 ganador");
    expect($("sellar-resumen").classList.contains("sr-only")).toBe(true);
  });

  it("en un Amigo secreto con alguien dos veces, lo dice la línea de debajo del cuadro y la tecla se apaga", async () => {
    vi.stubEnv("VITE_MODOS", "1");
    await montar();
    // La lista de siempre ya junta dos renglones iguales: los que quedan son los que difieren en mayúsculas.
    escribir("Ana\nBeto\nana\nCarla\nDani");
    $("btn-amigo").click();
    const motivo = String(T.es.amigoRepetido).replace("{nombre}", "Ana");
    // Una sola vez a la vista, al lado de la lista. La de junto a la tecla dice lo mismo al lector de pantalla.
    expect($("lista-cuidado").hidden).toBe(false);
    expect($("lista-cuidado-texto").textContent).toBe(motivo);
    expect($("sellar-resumen").classList.contains("sr-only")).toBe(true);
    expect($("sellar-resumen").textContent).toBe(motivo);
    expect(tecla().disabled).toBe(true);
  });
});

describe("la lista", () => {
  it("dice cuántos nombres hay, y verla en grande sale con el primero", async () => {
    await montar();
    expect($<HTMLButtonElement>("btn-sala").hidden).toBe(true);
    escribir("Ana\nBeto");
    expect($("lista-cuenta").textContent).toBe("2 nombres");
    expect($<HTMLButtonElement>("btn-sala").hidden).toBe(false);
  });

  it("Más formas abre y cierra su panel, y los pasos de Luma salen recién al elegir Luma", async () => {
    await montar();
    const boton = $("btn-mas-formas");
    expect($("mas-formas").hidden).toBe(true);
    boton.click();
    expect($("mas-formas").hidden).toBe(false);
    expect(boton.getAttribute("aria-expanded")).toBe("true");
    expect($("luma-ayuda").hidden).toBe(true);
    $("luma-q").click();
    expect($("luma-ayuda").hidden).toBe(false);
    // Escape cierra primero los pasos de Luma y después el panel.
    $("luma-q").dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect($("luma-ayuda").hidden).toBe(true);
    $("luma-q").dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect($("mas-formas").hidden).toBe(true);
    expect(document.activeElement).toBe(boton);
  });
});

describe("el premio", () => {
  const campo = (): HTMLInputElement => $<HTMLInputElement>("prize");
  const sugiere = (): boolean => $("premio-campo").classList.contains("sugiere");

  it("las sugerencias salen al tocar el campo vacío y se van al elegir", async () => {
    await montar();
    expect(sugiere()).toBe(false);
    campo().focus();
    expect(sugiere()).toBe(true);
    document.querySelector<HTMLButtonElement>("#prize-chips button")?.click();
    expect(campo().value).toBe("Polera");
    expect(sugiere()).toBe(false);
  });

  it("también se van al escribir y al salir, y con algo escrito no salen", async () => {
    await montar();
    campo().focus();
    campo().value = "T";
    campo().dispatchEvent(new Event("input", { bubbles: true }));
    expect(sugiere()).toBe(false);
    campo().blur();
    campo().focus();
    expect(sugiere()).toBe(false);
    campo().value = "";
    campo().dispatchEvent(new Event("input", { bubbles: true }));
    expect(sugiere()).toBe(true);
    campo().blur();
    expect(sugiere()).toBe(false);
  });

  it("con varios ganadores, los premios por lugar salen al pedirlos, y lo escrito nunca queda escondido", async () => {
    await montar();
    const caja = $("prize-lugares");
    const boton = $<HTMLButtonElement>("btn-premios-lugar");
    expect(boton.hidden).toBe(true);
    $("nw-mas").click();
    expect(boton.hidden).toBe(false);
    expect(caja.classList.contains("plegados")).toBe(true);
    boton.click();
    expect(caja.classList.contains("plegados")).toBe(false);
    expect(boton.hidden).toBe(true);
    expect(document.activeElement).toBe(caja.querySelector("input"));
    // Al volver a un ganador se pliega, y un premio por lugar repuesto por código se ve sin tocar nada.
    $("nw-menos").click();
    expect(boton.hidden).toBe(true);
    const { reponerLugares } = await import("./premios");
    $("nw-mas").click();
    expect(caja.classList.contains("plegados")).toBe(true);
    reponerLugares(["Termo"]);
    expect(caja.classList.contains("plegados")).toBe(false);
  });
});

describe("la lista cerrada y el resultado", () => {
  it("los juegos salen al tocar Cambiar, y con otra lista se vuelven a plegar", async () => {
    await montar();
    const seccion = $("sec-frozen");
    expect(seccion.classList.contains("ver-juegos")).toBe(false);
    $("btn-cambiar").click();
    expect(seccion.classList.contains("ver-juegos")).toBe(true);
    expect($("btn-cambiar").getAttribute("aria-expanded")).toBe("true");
    document.dispatchEvent(new CustomEvent("tinkazo:paso", { detail: { paso: 2, clave: "sigLista" } }));
    expect(seccion.classList.contains("ver-juegos")).toBe(false);
  });
});

describe("Cómo se usa", () => {
  const cerrarConEscape = async (conLaFilaAbierta: boolean): Promise<string> => {
    await montar();
    vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: () => undefined }));
    Element.prototype.scrollIntoView ??= () => undefined;
    const tutorial = await import("./tutorial");
    tutorial.initTutorial();
    $<HTMLDetailsElement>("mas-opciones").open = conLaFilaAbierta;
    tutorial.abrirTutorial("menu");
    expect(document.activeElement?.id).toBe("como-titulo");
    $("como-panel").dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect($("como-panel").hidden).toBe(true);
    return document.activeElement?.id || document.activeElement?.tagName.toLowerCase() || "";
  };
  afterEach(() => vi.unstubAllGlobals());

  it("al cerrar, el foco vuelve al botón, o a Más opciones si la fila está cerrada", async () => {
    expect(await cerrarConEscape(true)).toBe("btn-como");
    expect(await cerrarConEscape(false)).toBe("summary");
  });
});

describe("la hoja de la ficha", () => {
  const css = leer("src/ficha.css").replace(/\/\*[\s\S]*?\*\//g, "");

  it("cierra sus bloques, la carga solo la herramienta y no se escapa a otra página", () => {
    expect(css.split("{").length).toBe(css.split("}").length);
    expect(leer("src/main.ts")).toContain('import "./ficha.css";');
    for (const otra of ["src/pagina.ts", "src/participar.ts", "src/verify.ts", "src/evento.ts"]) expect(leer(otra), otra).not.toMatch(/ficha\.css|iconos\.css/);
  });

  it("nada azul ni violeta, en la ficha ni en la herramienta", () => {
    for (const hoja of [css, leer("src/herramienta.css").replace(/\/\*[\s\S]*?\*\//g, "")]) expect(hoja).not.toMatch(/--purple|--blue|#5a3bcc|#6c4ce0|#9b7bff/i);
  });

  it("en el celular la tecla queda pegada abajo, y con el teclado abierto no", () => {
    expect(css).toMatch(/@media \(min-height: 481px\) \{[^}]*\.tecla \{ position: sticky; bottom: 0;/);
  });

  it("los tres bloques de tema traen los mismos tonos, y el oscuro elegido y el del aparato son iguales", () => {
    const bloques = [...css.matchAll(/:root[^{]*\{([^}]*)\}/g)].map((m) => (m[1] ?? "").trim());
    expect(bloques).toHaveLength(3);
    expect(bloques[1]).toBe(bloques[2]);
    for (const b of bloques) for (const n of ["--f-tono:", "--f-tono2:", "--f-linea:"]) expect(b).toContain(n);
  });
});
