// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { T } from "../i18n";
import { todoQuieto } from "../prueba-todo-quieto";
import type { Game } from "../state";
import { juegoPorDefecto } from "./recomendar";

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

async function montar(vitrina?: import("./ficha").ElegirDeLaVitrina, antes?: () => Promise<void>): Promise<typeof import("../i18n")> {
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
  const ficha = await import("./ficha");
  if (vitrina) ficha.conectarVitrina(vitrina);
  await antes?.();
  ficha.iniciarFicha();
  p.renderNames();
  return i18n;
}

beforeEach(() => history.replaceState(null, "", "/"));
afterEach(() => {
  vi.unstubAllEnvs();
  document.body.innerHTML = "";
  delete document.body.dataset.vista;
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
    // La única excepción es la palabra términos, en la línea que sale solo a quien no los aceptó al entrar (terminos-al-sellar.ts).
    const terminos = [...ficha().querySelectorAll("#tecla-terminos a")];
    expect(terminos.map((a) => [a.getAttribute("href"), a.textContent])).toEqual([["/terminos.html", "términos (en otra pestaña)"]]);
    // Y la guía de Luma, un botón que se abre aparte y sale con sus pasos: la lista que se está armando no se pierde.
    const guia = $("luma-guia") as HTMLAnchorElement;
    expect([guia.getAttribute("href"), guia.target, guia.className, !!guia.closest("#luma-ayuda[hidden]")]).toEqual(["/blog/luma", "_blank", "ghost", true]);
    const enlaces = [...ficha().querySelectorAll("a")].filter((a) => !a.closest(".stand-sala") && !terminos.includes(a) && a !== guia);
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

  it("desde la guía (?traer=archivo) la herramienta abre con Elegir el archivo a la vista y con el foco, y la dirección deja de pedirlo", async () => {
    history.replaceState(null, "", "/?lang=es&traer=archivo#sortear");
    document.body.dataset.vista = "app";
    await montar();
    expect($("mas-formas").hidden).toBe(false);
    expect($("luma-ayuda").hidden).toBe(false);
    expect($("btn-mas-formas").getAttribute("aria-expanded")).toBe("true");
    expect(location.search + location.hash).toBe("?lang=es#sortear");
    // El foco se pone cuando baja lo que lo acomoda, y la primera vez baja en frío.
    await todoQuieto();
    await vi.waitFor(() => expect(document.activeElement).toBe($("csv-luma")));
    // Se cierra como siempre.
    $("luma-cerrar").click();
    expect($("luma-ayuda").hidden).toBe(true);
  });

  it.each(["", "?traer=otra", "?traer"])("sin pedirlo (%s) los pasos de Luma no se abren solos y la dirección queda como está", async (busca) => {
    history.replaceState(null, "", `/${busca}#sortear`);
    await montar();
    expect($("mas-formas").hidden).toBe(true);
    expect($("luma-ayuda").hidden).toBe(true);
    expect(location.search).toBe(busca);
  });

  it.each(["csv", "csv-luma"])("al elegir un archivo (%s) el panel se cierra y el foco vuelve a Más formas, no al principio", async (id) => {
    await montar();
    const boton = $("btn-mas-formas");
    boton.click();
    $(id).focus();
    $(id).dispatchEvent(new Event("change", { bubbles: true }));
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
    // El teclado del celular se va, y el foco sigue en lo que viene: cuántos ganan, no el principio de la página.
    expect(document.activeElement).toBe($("nw-mas"));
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

  it("con el markup de verdad, las sugerencias del 2.º premio se alcanzan con la flecha abajo y no pisan el 1.er premio", async () => {
    await montar();
    $("nw-mas").click();
    $("btn-premios-lugar").click();
    const lugar2 = $("prize-lugares").querySelector<HTMLInputElement>('input[data-lugar="2"]') as HTMLInputElement;
    lugar2.focus();
    expect(sugiere()).toBe(true);
    lugar2.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
    const boton = document.activeElement as HTMLButtonElement;
    expect(boton.tagName).toBe("BUTTON");
    expect(sugiere()).toBe(true);
    boton.click();
    expect(lugar2.value).toBe("Polera");
    expect(campo().value).toBe("");
  });

  it("con el markup de verdad, pasar del 1.er premio a un lugar y de un lugar a otro no esconde las sugerencias", async () => {
    await montar();
    $("nw-mas").click();
    $("nw-mas").click();
    $("btn-premios-lugar").click();
    const lugares = $("prize-lugares");
    campo().focus();
    expect(sugiere()).toBe(true);
    lugares.querySelector<HTMLInputElement>('input[data-lugar="2"]')!.focus();
    expect(sugiere()).toBe(true);
    lugares.querySelector<HTMLInputElement>('input[data-lugar="3"]')!.focus();
    expect(sugiere()).toBe(true);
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

  it("antes del sorteo, Cambiar abre y vuelve a cerrar los juegos, y Escape también los cierra", async () => {
    await montar();
    Element.prototype.scrollIntoView ??= () => undefined;
    const seccion = $("sec-frozen");
    const cambiar = $("btn-cambiar");
    // El manejador de siempre (main.ts) lleva los juegos a la vista: con los juegos cerrándose no tiene que correr.
    const llevar = vi.fn();
    cambiar.addEventListener("click", llevar);
    cambiar.click();
    expect(seccion.classList.contains("ver-juegos")).toBe(true);
    expect(llevar).toHaveBeenCalledTimes(1);
    cambiar.click();
    expect(seccion.classList.contains("ver-juegos")).toBe(false);
    expect(cambiar.getAttribute("aria-expanded")).toBe("false");
    expect(llevar).toHaveBeenCalledTimes(1);
    cambiar.click();
    expect(seccion.classList.contains("ver-juegos")).toBe(true);
    $("gamepick").dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(seccion.classList.contains("ver-juegos")).toBe(false);
    expect(cambiar.getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(cambiar);
  });

  it("Probar otro juego abre la hoja de los juegos, y con la pantalla del mundo no: ahí se eligen en su ventana y la hoja tapaba lo que sigue", async () => {
    await montar();
    const { app } = await import("../state");
    app.drawn = {} as never;
    $("ens-otro").click();
    expect([$("juegos-cab").hidden, document.body.classList.contains("eligiendo-juego")]).toEqual([false, true]);
    $("juegos-cerrar").click();
    expect([$("juegos-cab").hidden, document.body.classList.contains("eligiendo-juego")]).toEqual([true, false]);
    document.body.dataset.mundoVivo = "";
    $("ens-otro").click();
    expect([$("juegos-cab").hidden, document.body.classList.contains("eligiendo-juego")]).toEqual([true, false]);
    delete document.body.dataset.mundoVivo;
    app.drawn = null;
  });
});

describe("Cómo se usa", () => {
  const cerrarConEscape = async (conLaFilaAbierta: boolean): Promise<string> => {
    await montar();
    vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: () => undefined }));
    Element.prototype.scrollIntoView ??= () => undefined;
    const tutorial = await import("./tutorial");
    tutorial.initTutorial((await import("./siguiente")).pasoActual);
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
    expect(leer("src/herramienta-estilos.ts")).toContain('import "./ficha.css";');
    for (const otra of ["src/pagina.ts", "src/participar.ts", "src/verify.ts", "src/evento.ts"]) expect(leer(otra), otra).not.toMatch(/ficha\.css|iconos\.css/);
  });

  it("nada azul ni violeta, en la ficha ni en la herramienta", () => {
    for (const hoja of [css, leer("src/herramienta.css").replace(/\/\*[\s\S]*?\*\//g, "")]) expect(hoja).not.toMatch(/--purple|--blue|#5a3bcc|#6c4ce0|#9b7bff/i);
  });

  it("con Sumar sorteos al lado, lo que queda va adentro del botón: un solo botón, la etiqueta queda para el lector de pantalla", () => {
    // La etiqueta se esconde a la vista sin salir del árbol de accesibilidad, solo si el botón que la sigue la lleva.
    expect(css).toMatch(/\.cupo-linea\[data-corta\]:not\(\[data-caben\]\):has\(\+ \.cupo-sumar\[data-corta\]:not\(\[data-fuera\]\)\) \{[^}]*clip-path: inset\(50%\)/);
    // Con cuántos sorteos entran, la línea se sigue viendo y dice solo eso: el botón no lo repite.
    expect(css).toMatch(/\.cupo-linea\[data-corta\]\[data-caben\]::before \{ content: attr\(data-caben\); \}/);
    // El botón dice cuántos quedan con el más delante, y su nombre para el lector sigue siendo Sumar sorteos.
    expect(css).toMatch(/\.cupo-sumar\[data-corta\] \{[^}]*font-size: 0/);
    expect(css).toMatch(/\.cupo-sumar\[data-corta\]::after \{[^}]*content: attr\(data-corta\)/);
  });

  it("el resultado en grande, con poco alto (un celular acostado chico o 200 % de zoom), no pega la tecla encima del nombre", () => {
    expect(css).toMatch(/@media \(max-width: 700px\) and \(max-height: 480px\) \{[^}]*\.sala\.pantalla \.sala-top \.primary \{ position: static;/);
  });

  it("en el celular la tecla queda pegada abajo, y con el teclado abierto no", () => {
    expect(css).toMatch(/@media \(min-height: 481px\) \{[^}]*\.tecla \{ position: sticky; bottom: 0;/);
  });

  it("el juego elegido que no encaja con la lista dice su motivo a la vista, y el que encaja no dice nada", () => {
    // Ninguna regla esconde la nota sin condición, ni a la fuerza con los juegos plegados.
    for (const regla of css.split("}")) {
      const [sel = "", cuerpo = ""] = regla.split("{");
      if (!sel.includes("#rec-sel-nota") || !/display:\s*none/.test(cuerpo)) continue;
      expect(cuerpo, sel).not.toContain("!important");
    }
    expect(css).toMatch(/#sec-frozen:has\(#gamepick > button\.on\.atenuado\) #rec-sel-nota:not\(:empty\) \{ display: block; \}/);
  });

  it("la etiqueta de Prueba sobre la tecla se lee a 16 px en todo ancho, como el resto de la ficha", () => {
    const tamanos = [...css.matchAll(/#btn-freeze\[data-modo\][^{]*::after\s*\{([^}]*)\}/g)]
      .map((m) => /font-size:\s*(\d+)px/.exec(m[1] ?? "")?.[1])
      .filter((x): x is string => x !== undefined)
      .map(Number);
    expect(tamanos.length).toBeGreaterThan(0);
    for (const n of tamanos) expect(n).toBeGreaterThanOrEqual(16);
  });

  it("el foco de cada campo de la ficha se ve sobre la hoja: la tinta, no el amarillo de siempre", () => {
    const regla = /#sec-participants :is\(([^)]*)\):focus \{ outline: 2px solid var\(--ink\)/.exec(css)?.[1] ?? "";
    for (const campo of ["#ta", "#prize", ".premio-lugares input", "#varias-buscar", "#eq-evento", "#eq-cuenta"]) expect(regla, campo).toContain(campo);
  });

  it("los tres bloques de tema traen los mismos tonos, y el oscuro elegido y el del aparato son iguales", () => {
    const bloques = [...css.matchAll(/:root[^{]*\{([^}]*)\}/g)].map((m) => (m[1] ?? "").trim());
    expect(bloques).toHaveLength(3);
    expect(bloques[1]).toBe(bloques[2]);
    for (const b of bloques) for (const n of ["--f-tono:", "--f-tono2:", "--f-linea:"]) expect(b).toContain(n);
  });
});

describe("la vitrina de juegos en la escena (#626)", () => {
  type App = typeof import("../state").app;
  /**
   * Lo que pasa main.ts: elegir a mano, poner el del código y lo que haría el sello. Acá escriben el juego en el estado y
   * anotan quién eligió. El sello, como `queHariaElSello` de freeze.ts (probada en vitrina-sello.test.ts): después de elegir a
   * mano no cambia nada, y si no, pone el de siempre para la lista, o el que diga `sello.juego` (el de Siguiente premio).
   */
  const montarConVitrina = async (
    sello: { juego?: Game; turnos?: boolean; avisa?: boolean; premio?: string; antes?: () => Promise<void> } = {},
  ): Promise<{ app: App; elegidos: string[]; puestos: string[] }> => {
    const elegidos: string[] = [];
    const puestos: string[] = [];
    const estado: { app?: App } = {};
    let aMano = false;
    await montar({
      elegir: (g) => {
        aMano = true;
        elegidos.push(g);
        const cambia = estado.app?.game !== g;
        if (estado.app) estado.app.game = g;
        // Como el de verdad (`marcarJuego` de freeze.ts): avisa el cambio en el momento, antes de volver.
        if (sello.avisa && cambia) document.dispatchEvent(new CustomEvent("tinkazo:juego", { detail: { juego: g } }));
      },
      poner: (g) => {
        puestos.push(g);
        if (estado.app) estado.app.game = g;
      },
      alSellar: (n) => {
        const turnos = sello.turnos ?? false;
        return { turnos, juego: aMano ? null : (sello.juego ?? juegoPorDefecto(n, 1, turnos)), premio: sello.premio ?? "" };
      },
      soltar: () => {
        aMano = false;
      },
    }, sello.antes);
    estado.app = (await import("../state")).app;
    return { app: estado.app, elegidos, puestos };
  };
  const escena = (): HTMLElement => $("ficha-escena");
  /** La primera que la pide la baja en frío: se espera a que llegue, y recién ahí se la mira. */
  const conVitrina = async (): Promise<void> => {
    await todoQuieto();
    await vi.waitFor(() => expect(escena().classList.contains("vitrina")).toBe(true));
  };
  /** La escena como la armaba la ficha antes de la vitrina, para el juego que elige el código. */
  const escenaDeAntes = (juego: string): string => {
    const caja = document.createElement("div");
    caja.className = "ficha-escena";
    caja.id = "ficha-escena";
    caja.setAttribute("aria-hidden", "true");
    caja.dataset.juego = juego;
    caja.replaceChildren(
      ...["", "-light"].map((tema) => {
        const img = document.createElement("img");
        img.className = tema ? "sel-cla" : "sel-osc";
        img.src = `/juegos/portada/${juego}${tema}.webp`;
        img.width = 640;
        img.height = 360;
        img.alt = "";
        img.loading = "lazy";
        img.decoding = "async";
        return img;
      }),
    );
    return caja.outerHTML;
  };

  it.each(["/", "/?vitrina=no"])("sin la bandera (%s), la escena es la imagen fija de siempre y nadie elige nada", async (ruta) => {
    history.replaceState(null, "", ruta);
    const { elegidos, puestos } = await montarConVitrina();
    escribir("Ana\nBeto\nCarla");
    await Promise.resolve();
    expect(escena().outerHTML).toBe(escenaDeAntes("race"));
    expect(elegidos).toEqual([]);
    expect(puestos).toEqual([]);
  });

  it("con ?vitrina=1 arranca en el juego elegido, que de entrada es la carrera de llamas", async () => {
    history.replaceState(null, "", "/?vitrina=1");
    const { app, elegidos } = await montarConVitrina();
    escribir("Ana\nBeto\nCarla");
    await conVitrina();
    expect(app.game).toBe("race");
    expect(escena().dataset.juego).toBe("race");
    expect(escena().getAttribute("role")).toBe("group");
    expect(escena().hasAttribute("aria-hidden")).toBe(false);
    expect(escena().querySelector(".vit-actual .vit-nombre")?.textContent).toBe(String(T.es.jgRaceN));
    expect(elegidos).toEqual([]);
  });

  it("pasar en la vitrina elige por el camino de elegir, y saltea los juegos que no entran para la lista", async () => {
    history.replaceState(null, "", "/?vitrina=1");
    const { app, elegidos } = await montarConVitrina();
    // Veinte personas: el trompo llega hasta catorce y se saltea.
    escribir(Array.from({ length: 20 }, (_, i) => `Persona ${i + 1}`).join("\n"));
    await conVitrina();
    escena().querySelector<HTMLButtonElement>(".vit-sig")?.click();
    expect(elegidos).toEqual(["sapo"]);
    escena().querySelector<HTMLButtonElement>(".vit-sig")?.click();
    expect(elegidos).toEqual(["sapo", "pinata"]);
    expect(app.game).toBe("pinata");
    expect(escena().dataset.juego).toBe("pinata");
  });

  it("si el elegido deja de entrar porque cambió la lista, pasa solo al que elige el código", async () => {
    history.replaceState(null, "", "/?vitrina=1");
    const { app, puestos } = await montarConVitrina();
    escribir("Ana\nBeto\nCarla");
    await conVitrina();
    const trompo = escena().querySelector<HTMLButtonElement>('.vit-punto[data-juego="trompo"]');
    trompo?.click();
    expect(app.game).toBe("trompo");
    escribir(Array.from({ length: 20 }, (_, i) => `Persona ${i + 1}`).join("\n"));
    await vi.waitFor(() => expect(app.game).toBe("race"));
    expect(puestos).toEqual(["race"]);
    expect(escena().dataset.juego).toBe("race");
  });

  it("en Amigo secreto la escena sigue siendo las dos personas con el regalo", async () => {
    vi.stubEnv("VITE_MODOS", "1");
    history.replaceState(null, "", "/?vitrina=1");
    await montarConVitrina();
    escribir("Ana\nBeto\nCarla");
    await conVitrina();
    $("btn-amigo").click();
    await vi.waitFor(() => expect(escena().dataset.juego).toBe("amigo"));
    expect([...escena().children].map((e) => (e as HTMLElement).dataset.ico)).toEqual(["persona", "regalo", "persona"]);
    expect(escena().classList.contains("vitrina")).toBe(false);
    expect(escena().getAttribute("aria-hidden")).toBe("true");
  });

  const personas = (n: number): string => Array.from({ length: n }, (_, i) => `Persona ${i + 1}`).join("\n");

  it("si nadie eligió a mano, con 40 personas la vitrina pone el juego que va a poner el sello, aunque la carrera entre", async () => {
    history.replaceState(null, "", "/?vitrina=1");
    const { app, elegidos } = await montarConVitrina();
    const delSello = juegoPorDefecto(40);
    // Con más de 30 la carrera entra por tandas, pero el sello pone otro: acá la vitrina mostraba la carrera.
    expect(delSello).not.toBe("race");
    escribir(personas(40));
    await conVitrina();
    await vi.waitFor(() => expect(escena().dataset.juego).toBe(delSello));
    expect(app.game).toBe(delSello);
    expect(escena().querySelector(".vit-actual")?.getAttribute("data-juego")).toBe(delSello);
    expect(elegidos).toEqual([]);
  });

  it("en un orden de turnos de cinco, la vitrina muestra la ruleta, como el sello, y dice la regla del turno 1", async () => {
    history.replaceState(null, "", "/?vitrina=1");
    const { app } = await montarConVitrina({ turnos: true });
    escribir(personas(5));
    await conVitrina();
    await vi.waitFor(() => expect(escena().dataset.juego).toBe("wheel"));
    expect(app.game).toBe("wheel");
    expect(escena().querySelector(".vit-actual .vit-frase")?.textContent).toBe(String(T.es.gcWheelOrden));
  });

  it("con tres premios de a uno, la vitrina dice la regla de un lugar y no la de todos juntos", async () => {
    history.replaceState(null, "", "/?vitrina=1");
    await montarConVitrina({ juego: "sapo" });
    escribir("Ana\nBeto\nCarla");
    await conVitrina();
    await vi.waitFor(() => expect(escena().dataset.juego).toBe("sapo"));
    $("nw-mas").click();
    $("nw-mas").click();
    await vi.waitFor(() => expect(escena().querySelector(".vit-actual .vit-frase")?.textContent).toBe(String(T.es.gcSapo)));
  });

  it("con un Amigo secreto escrito y ganan todos, la vitrina no promete premios de a uno, como el sorteo", async () => {
    history.replaceState(null, "", "/?vitrina=1");
    await montarConVitrina({ juego: "sapo", premio: "Amigo secreto" });
    escribir("Ana\nBeto\nCarla");
    await conVitrina();
    await vi.waitFor(() => expect(escena().dataset.juego).toBe("sapo"));
    $("nw-mas").click();
    $("nw-mas").click();
    // La misma regla del sorteo (`premios-de-a-uno.ts`): un Amigo secreto no va de a uno, y la frase no es la de un lugar.
    await vi.waitFor(() => expect(escena().querySelector(".vit-actual .vit-frase")?.textContent).toBe(String(T.es.gcSapoMany)));
  });

  it("en el stand la vitrina dice quién sale, la regla de la tarjeta de la ronda, con uno y con varios", async () => {
    history.replaceState(null, "", "/?vitrina=1");
    await montarConVitrina({ juego: "sapo" });
    sessionStorage.setItem("tinkazo.stand", "1");
    try {
      escribir("Ana\nBeto\nCarla");
      await conVitrina();
      await vi.waitFor(() => expect(escena().querySelector(".vit-actual .vit-frase")?.textContent).toBe(String(T.es.gcStandSapo)));
      $("nw-mas").click();
      $("nw-mas").click();
      await vi.waitFor(() => expect(escena().querySelector(".vit-actual .vit-frase")?.textContent).toBe(String(T.es.gcStandSapoMany)));
    } finally {
      sessionStorage.removeItem("tinkazo.stand");
    }
  });

  it("después de Siguiente premio, la vitrina muestra el juego que sigue en la rotación, el mismo que pondrá el sello", async () => {
    history.replaceState(null, "", "/?vitrina=1");
    const { app } = await montarConVitrina({ juego: "pinata" });
    escribir("Ana\nBeto\nCarla");
    await conVitrina();
    await vi.waitFor(() => expect(escena().dataset.juego).toBe("pinata"));
    expect(app.game).toBe("pinata");
  });

  it("lo elegido a mano en la vitrina se queda aunque cambie la lista, mientras siga entrando", async () => {
    history.replaceState(null, "", "/?vitrina=1");
    const { app, puestos } = await montarConVitrina();
    escribir("Ana\nBeto\nCarla");
    await conVitrina();
    escena().querySelector<HTMLButtonElement>(".vit-sig")?.click();
    expect(app.game).toBe("sapo");
    escribir(personas(6));
    await vi.waitFor(() => expect($("names").childElementCount).toBe(6));
    await Promise.resolve();
    expect(app.game).toBe("sapo");
    expect(puestos).not.toContain("race");
    expect(escena().dataset.juego).toBe("sapo");
  });

  it("si el elegido a mano deja de servir para la lista, vuelve el que pondría el sello y una línea lo dice", async () => {
    history.replaceState(null, "", "/?vitrina=1");
    const { app } = await montarConVitrina();
    await conVitrina();
    const T = (await import("../i18n")).T;
    const aviso = (): HTMLElement => escena().querySelector(".vit-aviso") as HTMLElement;
    escribir(personas(8));
    await vi.waitFor(() => expect(escena().querySelector('.vit-punto[data-juego="trompo"]')?.hasAttribute("aria-disabled")).toBe(false));
    (escena().querySelector('.vit-punto[data-juego="trompo"]') as HTMLButtonElement).click();
    expect(app.game).toBe("trompo");
    expect(aviso().classList.contains("se-ve")).toBe(false);
    // Con 40 el trompo no va: el que pondría el sello, y la línea con los dos nombres.
    escribir(personas(40));
    const nuevo = juegoPorDefecto(40, 1, false);
    await vi.waitFor(() => expect(app.game).toBe(nuevo));
    expect(escena().dataset.juego).toBe(nuevo);
    expect(aviso().classList.contains("se-ve")).toBe(true);
    const { claveNombre } = await import("./gamecard");
    expect(aviso().textContent).toBe(T.es.vitrinaCambio(String(T.es[claveNombre("trompo")]), String(T.es[claveNombre(nuevo)])));
    // El apagado dice hasta cuántos llega.
    expect(escena().querySelector<HTMLElement>('.vit-punto[data-juego="trompo"] .vit-ayuda')?.title).toContain("Hasta 14");
    // Desde ahí manda otra vez el sello: con pocos vuelve el de siempre, y sin decir nada, porque nadie lo eligió.
    escribir(personas(5));
    await vi.waitFor(() => expect(app.game).toBe("race"));
    expect(aviso().classList.contains("se-ve")).toBe(false);
  });

  it("el juego en vivo se suelta en el toque de Sellar y no vuelve mientras ese toque espera a la llave", async () => {
    const pedidos: { alSellar?: (fn: (v: boolean) => void) => () => void; bloqueada?: () => boolean } = {};
    vi.doMock("./vitrina/en-vivo", () => ({
      montarEnVivo: (_: unknown, o: typeof pedidos) => {
        pedidos.alSellar = o.alSellar;
        pedidos.bloqueada = o.bloqueada;
        return { mostrar: () => undefined, mirar: () => undefined, soltar: () => undefined };
      },
    }));
    try {
      history.replaceState(null, "", "/?vitrina=1");
      await montarConVitrina();
      await conVitrina();
      const toque = await import("./logo-a-tiempo");
      const { marcarToqueQueEspera } = await import("./toque-que-espera");
      const vistos: boolean[] = [];
      const dejar = pedidos.alSellar?.((v) => vistos.push(v));
      toque.marcarTocoSellar(true);
      // Con la lista todavía abierta se entera por el toque y no como una lista cerrada: así no suelta nada en ese mismo gesto.
      expect(pedidos.bloqueada?.()).toBe(false);
      // La tecla dice Revisando: `freeze` vuelve y el toque sigue esperando.
      marcarToqueQueEspera(Date.now() + 10_000);
      toque.marcarTocoSellar(false);
      expect(vistos.length).toBeGreaterThan(0);
      expect(vistos).not.toContain(false);
      // Llegó la llave y el mismo toque sella.
      toque.marcarTocoSellar(true);
      marcarToqueQueEspera(null);
      expect(vistos).not.toContain(false);
      toque.marcarTocoSellar(false);
      expect(vistos.at(-1)).toBe(false);
      dejar?.();
      const cuantos = vistos.length;
      toque.marcarTocoSellar(true);
      marcarToqueQueEspera(Date.now() + 10_000);
      marcarToqueQueEspera(null);
      toque.marcarTocoSellar(false);
      expect(vistos).toHaveLength(cuantos);
    } finally {
      vi.doUnmock("./vitrina/en-vivo");
    }
  });

  it("con Sellar tocado el juego ya no se cambia, tampoco mientras la tecla espera a la llave, y si no sella se vuelve a elegir", async () => {
    history.replaceState(null, "", "/?vitrina=1");
    const { app, elegidos } = await montarConVitrina();
    escribir("Ana\nBeto\nCarla");
    await conVitrina();
    const { marcarTocoSellar } = await import("./logo-a-tiempo");
    const { marcarToqueQueEspera } = await import("./toque-que-espera");
    const tocarTodo = (): void => {
      for (const sel of [".vit-sig", ".vit-ant", ".vit-sorpresa", '.vit-punto[data-juego="trompo"]']) escena().querySelector<HTMLButtonElement>(sel)?.click();
    };
    const apagada = (): boolean => escena().querySelector(".vit-sig")?.getAttribute("aria-disabled") === "true";
    marcarTocoSellar(true);
    expect(apagada()).toBe(true);
    tocarTodo();
    // Revisando: `freeze` ya volvió, la lista sigue abierta y el toque espera para seguir solo.
    marcarToqueQueEspera(Date.now() + 10_000);
    marcarTocoSellar(false);
    expect(apagada()).toBe(true);
    tocarTodo();
    expect(elegidos).toEqual([]);
    expect(app.game).toBe("race");
    marcarToqueQueEspera(null);
    expect(apagada()).toBe(false);
    escena().querySelector<HTMLButtonElement>(".vit-sig")?.click();
    expect(elegidos).toEqual(["sapo"]);
  });

  it("si la vitrina se monta con un toque de Sellar ya en curso, el juego en vivo lo sabe desde el principio", async () => {
    const pedidos: { alSellar?: (fn: (v: boolean) => void) => () => void } = {};
    vi.doMock("./vitrina/en-vivo", () => ({
      montarEnVivo: (_: unknown, o: typeof pedidos) => {
        pedidos.alSellar = o.alSellar;
        return { mostrar: () => undefined, mirar: () => undefined, soltar: () => undefined };
      },
    }));
    try {
      history.replaceState(null, "", "/?vitrina=1");
      await montarConVitrina();
      await conVitrina();
      const { marcarTocoSellar } = await import("./logo-a-tiempo");
      const { marcarToqueQueEspera } = await import("./toque-que-espera");
      const alMontar = (): boolean[] => {
        const vistos: boolean[] = [];
        pedidos.alSellar?.((v) => vistos.push(v))();
        return vistos;
      };
      expect(alMontar()).toEqual([]);
      marcarTocoSellar(true);
      expect(alMontar()).toEqual([true]);
      marcarTocoSellar(false);
      // El toque que espera a la llave con la tecla en Revisando también cuenta.
      marcarToqueQueEspera(Date.now() + 10_000);
      expect(alMontar()).toEqual([true]);
      marcarToqueQueEspera(null);
      expect(alMontar()).toEqual([]);
    } finally {
      vi.doUnmock("./vitrina/en-vivo");
    }
  });

  it("si la vitrina termina de bajar en pleno toque de Sellar no se monta: queda la portada, y aparece si el sello no sigue", async () => {
    let llegar = (): void => undefined, llego = (): void => undefined;
    const bajando = new Promise<void>((r) => (llegar = r)), bajada = new Promise<void>((r) => (llego = r));
    vi.doMock("./vitrina/vitrina", async (orig) => {
      await bajando;
      const pieza = await orig<object>();
      llego();
      return pieza;
    });
    try {
      history.replaceState(null, "", "/?vitrina=1");
      await montarConVitrina();
      const { marcarTocoSellar } = await import("./logo-a-tiempo");
      marcarTocoSellar(true);
      llegar();
      // La que pidió la ficha, y no otra pedida acá, que puede llegar antes. En la vuelta que sigue la ficha ya la tiene.
      await bajada;
      await new Promise((r) => setTimeout(r));
      expect(escena().classList.contains("vitrina")).toBe(false);
      expect(escena().querySelector("img")?.getAttribute("src")).toBe("/juegos/portada/race.webp");
      marcarTocoSellar(false);
      // En el acto: es la prueba de que ya había bajado y el toque la frenaba.
      expect(escena().classList.contains("vitrina")).toBe(true);
    } finally {
      vi.doUnmock("./vitrina/vitrina");
    }
  });

  it("desde el toque de Sellar hasta la lista siguiente, la vitrina que no había bajado no se pide", async () => {
    const pedida = vi.fn();
    vi.doMock("./vitrina/vitrina", async (orig) => {
      pedida();
      return orig();
    });
    try {
      history.replaceState(null, "", "/?vitrina=1");
      await montarConVitrina({ antes: async () => (await import("./logo-a-tiempo")).marcarTocoSellar(true) });
      const { marcarTocoSellar } = await import("./logo-a-tiempo");
      const { cerrarLista } = await import("./participants");
      cerrarLista(true);
      marcarTocoSellar(false);
      // Algo vuelve a pintar la escena con la lista ya sellada.
      $("prize").dispatchEvent(new Event("change"));
      await new Promise((r) => setTimeout(r, 0));
      expect(pedida).not.toHaveBeenCalled();
      expect(escena().querySelector("img")?.getAttribute("src")).toBe("/juegos/portada/race.webp");
      // Con la lista abierta otra vez, la vitrina baja y aparece.
      cerrarLista(false);
      $("prize").dispatchEvent(new Event("change"));
      await vi.waitFor(() => expect(pedida).toHaveBeenCalled());
      await conVitrina();
    } finally {
      vi.doUnmock("./vitrina/vitrina");
    }
  });

  it("con la lista sellada la vitrina queda quieta: no elige nada y sigue el juego que cambia el sello o la espera", async () => {
    history.replaceState(null, "", "/?vitrina=1");
    const { app, elegidos } = await montarConVitrina();
    escribir("Ana\nBeto\nCarla");
    await conVitrina();
    app.frozen = { names: ["Ana", "Beto", "Carla"], listHash: "ab", ts: 1, at: "", prize: "", round: 1 } as never;
    escena().querySelector<HTMLButtonElement>(".vit-sig")?.click();
    escena().dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    expect(elegidos).toEqual([]);
    expect(app.game).toBe("race");
    expect(escena().querySelector(".vit-sig")?.getAttribute("aria-disabled")).toBe("true");
    // La espera (o la demo, o el sello) cambia el juego sin pasar por el selector: la vitrina se entera por tinkazo:juego.
    app.game = "trompo";
    document.dispatchEvent(new CustomEvent("tinkazo:juego", { detail: { juego: "trompo" } }));
    expect(escena().dataset.juego).toBe("trompo");
    expect(app.game).toBe("trompo");
    app.frozen = null;
  });

  it("con el elegir de verdad, que avisa el cambio en el momento, el lector oye el juego nuevo y su número", async () => {
    history.replaceState(null, "", "/?vitrina=1");
    const { app } = await montarConVitrina({ avisa: true });
    escribir("Ana\nBeto\nCarla");
    await conVitrina();
    escena().querySelector<HTMLButtonElement>(".vit-sig")?.click();
    expect(app.game).toBe("sapo");
    expect(escena().querySelector(".vit-anuncio")?.textContent).toBe(T.es.vitrinaPosicion(String(T.es.jgSapoN), 2, 8));
    escena().dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true }));
    expect(app.game).toBe("race");
    expect(escena().querySelector(".vit-anuncio")?.textContent).toBe(T.es.vitrinaPosicion(String(T.es.jgRaceN), 1, 8));
  });

  it("al dar la vuelta, del primero al último, la carta entra del lado de la flecha que se tocó", async () => {
    history.replaceState(null, "", "/?vitrina=1");
    const { app } = await montarConVitrina({ avisa: true });
    escribir("Ana\nBeto\nCarla");
    await conVitrina();
    escena().querySelector<HTMLButtonElement>(".vit-ant")?.click();
    expect(app.game).not.toBe("race");
    expect(escena().querySelector<HTMLElement>(".vit-actual")?.dataset.juego).toBe(app.game);
    expect(escena().querySelector<HTMLElement>(".vit-actual")?.dataset.dir).toBe("ant");
    escena().querySelector<HTMLButtonElement>(".vit-sig")?.click();
    expect(app.game).toBe("race");
    expect(escena().querySelector<HTMLElement>(".vit-actual")?.dataset.dir).toBe("sig");
  });

  it("mientras baja la pieza de la vitrina, la escena ya muestra la portada del juego que va", async () => {
    history.replaceState(null, "", "/?vitrina=1");
    await montarConVitrina();
    // Sin esperar a la pieza: la columna no queda vacía y el resumen de todo listo ya puede leer el juego.
    expect(escena().dataset.juego).toBe("race");
    expect(escena().querySelector("img")).not.toBeNull();
    await conVitrina();
    expect(escena().dataset.juego).toBe("race");
  });
});
