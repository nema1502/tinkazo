// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { T } from "../../i18n";
import type { LecturaDeMomentos } from "./momentos";

/**
 * El esqueleto de la herramienta por momentos (#626, tarea 3), con el markup de verdad: la ficha pasa a tres secciones
 * moviendo sus piezas, Seguir y Volver cambian de momento, el atrás del navegador vuelve, el foco va al título y el cambio
 * se anuncia una sola vez. Sin la bandera no se toca nada. Lo que la página sabe del sorteo (cuántos nombres, si está
 * sellada) se le pasa armado: la prueba no depende de la lista ni del sello de verdad.
 */
const leer = (ruta: string): string => readFileSync(join(process.cwd(), ruta), "utf8");
const pagina = leer("index.html");
const $ = <E extends HTMLElement = HTMLElement>(id: string): E => document.getElementById(id) as E;

/** Lo que la prueba dice que hay en la página: se cambia y se llama a `refrescarMomentos`. */
let estado: LecturaDeMomentos;

/** La página de verdad, con sus textos en español, todavía sin el esqueleto. */
async function preparar(conBandera = true): Promise<void> {
  vi.resetModules();
  document.body.innerHTML = new DOMParser().parseFromString(pagina, "text/html").body.innerHTML;
  if (conBandera) document.body.dataset.ficha = "momentos";
  (await import("../../i18n")).setLang("es");
}

async function montar(conBandera = true): Promise<typeof import("./momentos")> {
  await preparar(conBandera);
  const m = await import("./momentos");
  m.montarMomentos({ leer: () => estado });
  return m;
}

/** Las secciones a la vista: tiene que haber una sola. */
const aLaVista = (): string[] => [...document.querySelectorAll<HTMLElement>("section.momento")].filter((s) => !s.hidden).map((s) => s.dataset.momento ?? "");

let modulo: typeof import("./momentos") | null = null;
beforeEach(() => {
  estado = { nombres: 10, premios: 3, sellada: false, revelado: false };
  sessionStorage.clear();
  history.replaceState(null, "", "/#sortear");
});

/** Volver deshace la entrada de Seguir con el atrás del navegador, que llega un rato después: se espera a que llegue. */
const asentarHistoria = (hash: string): Promise<void> => vi.waitFor(() => expect(location.hash).toBe(hash));
afterEach(() => {
  modulo?.desmontarMomentos();
  modulo = null;
  delete document.body.dataset.ficha;
  delete document.body.dataset.stand;
  document.body.innerHTML = "";
});

describe("sin la bandera", () => {
  it("no arma nada: la ficha queda como siempre", async () => {
    await preparar(false);
    const original = $("sec-participants").outerHTML;
    modulo = await import("./momentos");
    expect(modulo.montarMomentos({ leer: () => estado })).toBe(false);
    expect(document.querySelector("section.momento")).toBeNull();
    expect($("sec-participants").outerHTML).toBe(original);
    expect($("tecla").parentElement?.classList.contains("ficha-lado")).toBe(true);
    expect(modulo.botonDelMomento()).toBeUndefined();
    expect(modulo.momentoActual()).toBeNull();
  });
});

describe("con la bandera, el esqueleto", () => {
  it("son tres secciones, cada una con su h2 que puede recibir el foco", async () => {
    modulo = await montar();
    const secciones = [...document.querySelectorAll<HTMLElement>("#sec-participants section.momento")];
    expect(secciones.map((s) => s.dataset.momento)).toEqual(["lista", "premios", "listo"]);
    for (const s of secciones) {
      const h2 = s.querySelector("h2");
      expect(h2, s.id).not.toBeNull();
      expect(h2?.tabIndex, s.id).toBe(-1);
      expect(s.getAttribute("aria-labelledby"), s.id).toBe(h2?.id);
    }
    expect(secciones.map((s) => s.querySelector("h2")?.textContent)).toEqual(["¿Quiénes participan?", "¿Qué se sortea?", "Todo listo"]);
  });

  it("mueve las piezas que ya existen, sin copiarlas ni cambiarles el id", async () => {
    await preparar();
    const antes = Object.fromEntries(["ta", "btn-pegar", "prize", "nw", "nw-mas", "mas-opciones", "btn-freeze", "tecla"].map((id) => [id, $(id)]));
    const total = document.querySelectorAll("[id]").length;
    modulo = await import("./momentos");
    expect(modulo.montarMomentos({ leer: () => estado })).toBe(true);
    for (const [id, el] of Object.entries(antes)) {
      expect($(id), id).toBe(el);
      expect(document.querySelectorAll(`#${id}`).length, id).toBe(1);
    }
    expect($("momento-lista").contains($("ta"))).toBe(true);
    expect($("momento-lista").contains($("btn-pegar"))).toBe(true);
    expect($("momento-premios").contains($("prize"))).toBe(true);
    expect($("momento-premios").contains($("nw"))).toBe(true);
    expect($("momento-listo").contains($("mas-opciones"))).toBe(true);
    expect($("momento-listo").contains($("btn-freeze"))).toBe(true);
    // Lo único nuevo con id: las tres secciones, sus títulos y sus botones.
    const nuevos = [...document.querySelectorAll("[id]")].map((e) => e.id).filter((id) => id.startsWith("momento-"));
    expect(document.querySelectorAll("[id]").length - total).toBe(nuevos.length);
  });

  it("los manejadores de siempre siguen andando: el nodo es el mismo", async () => {
    await preparar();
    const toques = vi.fn();
    $("btn-pegar").addEventListener("click", toques);
    modulo = await import("./momentos");
    modulo.montarMomentos({ leer: () => estado });
    $("btn-pegar").click();
    expect(toques).toHaveBeenCalledTimes(1);
  });

  it("arranca en la lista, con una sola sección a la vista", async () => {
    modulo = await montar();
    expect(aLaVista()).toEqual(["lista"]);
    expect(modulo.momentoActual()).toBe("lista");
  });

  it("con el modo stand vuelve a la ficha de siempre, con cada pieza en su lugar", async () => {
    await preparar();
    const original = $("sec-participants").outerHTML;
    modulo = await import("./momentos");
    modulo.montarMomentos({ leer: () => estado });
    expect(document.querySelector("section.momento")).not.toBeNull();
    document.body.dataset.stand = "1";
    await new Promise((r) => setTimeout(r, 0));
    expect(document.querySelector("section.momento")).toBeNull();
    expect($("tecla").parentElement?.classList.contains("ficha-lado")).toBe(true);
    expect($("sec-participants").outerHTML).toBe(original);
  });
});

describe("Seguir y Volver", () => {
  it("Seguir pasa a los premios y después a todo listo, y Volver vuelve", async () => {
    modulo = await montar();
    $("momento-lista-seguir").click();
    expect(aLaVista()).toEqual(["premios"]);
    $("momento-premios-seguir").click();
    expect(aLaVista()).toEqual(["listo"]);
    $("momento-listo-volver").click();
    expect(aLaVista()).toEqual(["premios"]);
    await asentarHistoria("#premios");
    $("momento-premios-volver").click();
    expect(aLaVista()).toEqual(["lista"]);
    await asentarHistoria("#sortear");
  });

  it("sin dos nombres, Seguir está apagado y no se sale de la lista", async () => {
    estado = { ...estado, nombres: 1, premios: 1 };
    modulo = await montar();
    const seguir = $<HTMLButtonElement>("momento-lista-seguir");
    expect(seguir.disabled).toBe(true);
    modulo.irAlMomento("premios");
    expect(aLaVista()).toEqual(["lista"]);
    expect(modulo.botonDelMomento()).toBeNull();
    estado = { ...estado, nombres: 2 };
    modulo.refrescarMomentos();
    expect(seguir.disabled).toBe(false);
    expect(modulo.botonDelMomento()).toBe(seguir);
  });

  it("el foco va al título del momento al que se llega", async () => {
    modulo = await montar();
    $("momento-lista-seguir").click();
    expect(document.activeElement).toBe($("momento-premios-t"));
    $("momento-premios-seguir").click();
    expect(document.activeElement).toBe($("momento-listo-t"));
    $("momento-listo-volver").click();
    expect(document.activeElement).toBe($("momento-premios-t"));
    await asentarHistoria("#premios");
    expect(document.activeElement).toBe($("momento-premios-t"));
  });

  it("el cambio se anuncia una sola vez por la región polite de lo que sigue", async () => {
    modulo = await montar();
    const aviso = $("sig-aviso");
    expect(aviso.getAttribute("aria-live")).toBe("polite");
    expect(aviso.textContent).toBe("");
    $("momento-lista-seguir").click();
    expect(aviso.textContent).toBe("Paso 2 de 3. ¿Qué se sortea? 3 premios.");
    // Volver a mirar la página sin cambiar de momento no lo repite.
    aviso.textContent = "";
    modulo.refrescarMomentos();
    document.dispatchEvent(new CustomEvent("tinkazo:paso"));
    await Promise.resolve();
    expect(aviso.textContent).toBe("");
    $("momento-premios-seguir").click();
    expect(aviso.textContent).toBe("Paso 3 de 3. Todo listo. 10 personas, 3 premios. Al sellar empieza la espera en grande.");
  });

  it("la barra de lo que sigue ofrece Seguir en la lista y en los premios, y la tecla en todo listo", async () => {
    modulo = await montar();
    expect(modulo.botonDelMomento()).toBe($("momento-lista-seguir"));
    $("momento-lista-seguir").click();
    expect(modulo.botonDelMomento()).toBe($("momento-premios-seguir"));
    $("momento-premios-seguir").click();
    expect(modulo.botonDelMomento()).toBeUndefined();
  });
});

describe("el atrás del navegador", () => {
  it("cada momento deja su entrada en el historial con su dirección", async () => {
    modulo = await montar();
    const largo = history.length;
    $("momento-lista-seguir").click();
    expect(location.hash).toBe("#premios");
    expect(history.state).toEqual({ momento: "premios", desde: "lista" });
    $("momento-premios-seguir").click();
    expect(location.hash).toBe("#listo");
    expect(history.state).toEqual({ momento: "listo", desde: "premios" });
    // Volver deshace la entrada de Seguir: no agrega otra, y el atrás que sigue sale de la herramienta en vez de ir a todo listo.
    $("momento-listo-volver").click();
    await asentarHistoria("#premios");
    expect(aLaVista()).toEqual(["premios"]);
    expect(history.length).toBe(largo + 2);
    expect(history.state).toEqual({ momento: "premios", desde: "lista" });
    expect(location.search).toBe("");
  });

  it("Volver a un momento al que no se llegó con Seguir (al recargar) deja su entrada, como cualquier cambio", async () => {
    history.replaceState(null, "", "/#premios");
    modulo = await montar();
    $("momento-premios-volver").click();
    expect(aLaVista()).toEqual(["lista"]);
    expect(location.hash).toBe("#lista");
    // Una entrada nueva con su momento (no un atrás del navegador). El largo del historial no sirve para medirlo: si la prueba
    // anterior volvió atrás, quedan entradas hacia adelante y `pushState` las descarta.
    expect(history.state).toEqual({ momento: "lista", desde: "premios" });
  });

  it("volver a una entrada anterior muestra su momento, sin agregar otra", async () => {
    modulo = await montar();
    $("momento-lista-seguir").click();
    $("momento-premios-seguir").click();
    const largo = history.length;
    history.replaceState({ momento: "premios" }, "", "#premios");
    dispatchEvent(new PopStateEvent("popstate", { state: { momento: "premios" } }));
    expect(aLaVista()).toEqual(["premios"]);
    expect(document.activeElement).toBe($("momento-premios-t"));
    expect(history.length).toBe(largo);
  });

  it("la entrada de antes del primer Seguir es la lista", async () => {
    modulo = await montar();
    $("momento-lista-seguir").click();
    // Seguir le anota su momento a la entrada de donde sale: el atrás de verdad vuelve a ella.
    history.back();
    await asentarHistoria("#sortear");
    await vi.waitFor(() => expect(aLaVista()).toEqual(["lista"]));
  });

  it("otras direcciones (la portada, Mis sorteos) no mueven el momento", async () => {
    modulo = await montar();
    $("momento-lista-seguir").click();
    history.replaceState(null, "", "#mis-sorteos");
    dispatchEvent(new PopStateEvent("popstate", { state: null }));
    expect(aLaVista()).toEqual(["premios"]);
  });

  it("al recargar en un momento, la dirección lo pide y la regla decide si se puede", async () => {
    history.replaceState(null, "", "/#premios");
    modulo = await montar();
    expect(aLaVista()).toEqual(["premios"]);
    modulo.desmontarMomentos();
    history.replaceState(null, "", "/#listo");
    modulo = await montar();
    // Todo listo pide los premios confirmados: se queda en los premios.
    expect(aLaVista()).toEqual(["premios"]);
  });
});

describe("con la lista sellada", () => {
  it("queda en todo listo, sin Volver, sin mover el foco ni anunciar nada", async () => {
    modulo = await montar();
    const foco = document.activeElement;
    estado = { ...estado, sellada: true };
    modulo.refrescarMomentos();
    expect(aLaVista()).toEqual(["listo"]);
    expect($("momento-listo-volver").hidden).toBe(true);
    expect(document.activeElement).toBe(foco);
    expect($("sig-aviso").textContent).toBe("");
  });

  it("al soltar el sello para el sorteo que sigue, vuelve a los premios", async () => {
    modulo = await montar();
    $("momento-lista-seguir").click();
    $("momento-premios-seguir").click();
    estado = { ...estado, sellada: true };
    modulo.refrescarMomentos();
    estado = { ...estado, sellada: false, nombres: 9 };
    $("sig-aviso").textContent = "";
    modulo.refrescarMomentos();
    expect(aLaVista()).toEqual(["premios"]);
    expect($("momento-premios-volver").hidden).toBe(false);
    // El botón que soltó el sello quedó en el resultado, que se va: el foco y el anuncio van a los premios, una vez.
    expect(document.activeElement).toBe($("momento-premios-t"));
    expect($("sig-aviso").textContent).toBe("Paso 2 de 3. ¿Qué se sortea? 3 premios.");
  });
});

describe("lo que todavía no es de un momento deja la ficha de siempre", () => {
  const esperar = (): Promise<void> => new Promise((r) => setTimeout(r, 0));

  it("con el panel de una campaña, la ficha es la de siempre, y sin él vuelven los momentos", async () => {
    modulo = await montar();
    const panel = document.createElement("section");
    panel.id = "cpo-panel";
    $("lista-cab").before(panel);
    await esperar();
    expect(document.querySelector("section.momento")).toBeNull();
    expect($("tecla").parentElement?.classList.contains("ficha-lado")).toBe(true);
    // El panel sigue en la página, a la vista.
    expect(panel.isConnected).toBe(true);
    expect(panel.closest("[hidden]")).toBeNull();
    expect(modulo.momentoActual()).toBeNull();
    panel.remove();
    await esperar();
    expect(aLaVista()).toEqual(["lista"]);
  });

  it("con el registro de equipos a la vista, también, y el foco que estaba en él no se pierde", async () => {
    modulo = await montar();
    const panel = document.createElement("section");
    panel.id = "equipos-panel";
    panel.hidden = true;
    const dentro = document.createElement("button");
    dentro.type = "button";
    panel.append(dentro);
    $("lista-cab").before(panel);
    await esperar();
    // Escondido no cuenta.
    expect(aLaVista()).toEqual(["lista"]);
    panel.hidden = false;
    dentro.focus();
    await esperar();
    expect(document.querySelector("section.momento")).toBeNull();
    expect(document.activeElement).toBe(dentro);
    // Al cerrarlo, el foco iba a la tecla de sellar, que con los momentos está en todo listo: va al título del momento a la vista.
    panel.hidden = true;
    $("btn-freeze").focus();
    await esperar();
    expect(aLaVista()).toEqual(["lista"]);
    expect(document.activeElement).toBe($("momento-lista-t"));
  });

  it("con Orden de turnos o Amigo secreto, la ficha es la de siempre hasta volver a premios", async () => {
    modulo = await montar();
    $("modo-botones").dataset.modo = "turnos";
    $("turnos-opcion").dispatchEvent(new CustomEvent("tinkazo:modo"));
    expect(document.querySelector("section.momento")).toBeNull();
    $("modo-botones").dataset.modo = "amigo";
    $("turnos-opcion").dispatchEvent(new CustomEvent("tinkazo:modo"));
    expect(document.querySelector("section.momento")).toBeNull();
    $("modo-botones").dataset.modo = "sorteo";
    $("turnos-opcion").dispatchEvent(new CustomEvent("tinkazo:modo"));
    expect(aLaVista()).toEqual(["lista"]);
  });

  it("al volver a premios con la pestaña de siempre, que la hoja de estilos esconde, el foco va al título del momento", async () => {
    modulo = await montar();
    // Con los modos a la vista, como en producción: la fila de las pestañas no lleva el atributo hidden.
    $("turnos-opcion").hidden = false;
    $("modo-botones").dataset.modo = "turnos";
    $("turnos-opcion").dispatchEvent(new CustomEvent("tinkazo:modo"));
    const pestana = $("btn-modo-sorteo");
    expect(pestana.closest("[hidden]")).toBeNull();
    pestana.focus();
    expect(document.activeElement).toBe(pestana);
    // En un navegador de verdad, al rearmarse la ficha, la hoja de estilos la esconde con display none (ficha.css): no lleva el
    // atributo hidden, pero ya no se ve ni puede tener el foco. jsdom no calcula estilos, así que se le dice lo que diría el navegador.
    pestana.checkVisibility = () => false;
    $("modo-botones").dataset.modo = "sorteo";
    $("turnos-opcion").dispatchEvent(new CustomEvent("tinkazo:modo"));
    expect(aLaVista()).toEqual(["lista"]);
    expect(document.activeElement).toBe($("momento-lista-t"));
  });
});

describe("llevar a todo listo", () => {
  it("con los premios ya confirmados en la pestaña (al volver de entrar con Google), llega a la tecla", async () => {
    modulo = await montar();
    $("momento-lista-seguir").click();
    $("momento-premios-seguir").click();
    modulo.desmontarMomentos();
    history.replaceState(null, "", "/#sortear");
    modulo = await montar();
    expect(aLaVista()).toEqual(["lista"]);
    expect(modulo.llevarATodoListo()).toBe(true);
    expect(aLaVista()).toEqual(["listo"]);
    expect(document.activeElement).toBe($("momento-listo-t"));
  });

  it("al recargar en todo listo con los premios confirmados, se queda ahí", async () => {
    modulo = await montar();
    $("momento-lista-seguir").click();
    $("momento-premios-seguir").click();
    modulo.desmontarMomentos();
    history.replaceState(null, "", "/#listo");
    modulo = await montar();
    expect(aLaVista()).toEqual(["listo"]);
  });

  it("sin confirmar, queda en los premios con el foco en su título, y con `confirmar` (el ensayo) llega", async () => {
    modulo = await montar();
    expect(modulo.llevarATodoListo()).toBe(false);
    expect(aLaVista()).toEqual(["premios"]);
    expect(document.activeElement).toBe($("momento-premios-t"));
    expect(modulo.llevarATodoListo({ confirmar: true })).toBe(true);
    expect(aLaVista()).toEqual(["listo"]);
  });

  it("sin la bandera no hace nada y dice que la tecla está donde siempre", async () => {
    await preparar(false);
    modulo = await import("./momentos");
    modulo.montarMomentos({ leer: () => estado });
    expect(modulo.llevarATodoListo()).toBe(true);
    expect(document.querySelector("section.momento")).toBeNull();
  });
});

/**
 * Las palabras que se leen en la lista, sin contar los nombres (el cuadro y sus columnas) ni lo que no se ve: lo escondido,
 * lo que es solo para el lector de pantalla, un menú cerrado y el stand, que la hoja de estilos esconde fuera de él.
 */
function palabrasALaVista(raiz: HTMLElement): string[] {
  const fuera = "textarea, #ta-columnas, #names, #stand-sala, .sr-only, [aria-hidden='true']";
  const seVe = (el: Element): boolean => {
    for (let e: Element | null = el; e && e !== raiz.parentElement; e = e.parentElement) {
      const h = e as HTMLElement;
      if (h.hidden || h.style.display === "none" || h.matches(fuera)) return false;
      if (h.tagName === "DIALOG" && !h.hasAttribute("open")) return false;
    }
    return true;
  };
  const palabras: string[] = [];
  const andar = document.createTreeWalker(raiz, NodeFilter.SHOW_TEXT);
  for (let n = andar.nextNode(); n; n = andar.nextNode()) {
    if (!n.parentElement || !seVe(n.parentElement)) continue;
    palabras.push(...(n.textContent ?? "").split(/\s+/).filter((p) => /[\p{L}\p{N}]/u.test(p)));
  }
  return palabras;
}

/** Lo que `participants.ts` muestra según la lista, puesto a mano: esta prueba no carga la lista de verdad. */
function comoLaLista(nombres: number): void {
  const vacia = nombres === 0;
  $("btn-ensayo").style.display = vacia ? "" : "none";
  $("btn-sample").style.display = "none";
  $("btn-otro-nombre").hidden = vacia;
  $("btn-varias").hidden = nombres < 2;
  $("lista-cuenta").textContent = vacia ? "" : `${nombres} nombres`;
  $("lista-cuenta").style.display = vacia ? "none" : "";
}

describe("la lista, ¿Quiénes participan?", () => {
  const seVe = (id: string): boolean => $(id).closest("[hidden]") === null && $(id).closest("dialog:not([open])") === null;

  it("sin nombres, la principal es Pegar lista: Seguir no está, y al lado van Desde Luma o un archivo y Probar con un ejemplo", async () => {
    estado = { ...estado, nombres: 0, premios: 1 };
    modulo = await montar();
    expect(seVe("btn-pegar")).toBe(true);
    expect(seVe("momento-lista-seguir")).toBe(false);
    expect(seVe("momento-subir")).toBe(true);
    expect($("momento-subir").textContent).toBe("Desde Luma o un archivo");
    expect($("btn-ensayo").textContent).toBe("Probar con un ejemplo");
    expect($("btn-ensayo").dataset.i).toBe("momProbarEjemplo");
    expect(seVe("momento-agregar")).toBe(false);
    expect(seVe("btn-mas-formas")).toBe(false);
    expect($("momento-subir").classList.contains("primary")).toBe(false);
  });

  it("con la lista vacía, Desde Luma o un archivo abre el menú con Un archivo y Luma, y Un archivo usa el archivo de siempre", async () => {
    estado = { ...estado, nombres: 0, premios: 1 };
    modulo = await montar();
    const pedido = vi.fn((e: Event) => e.preventDefault());
    $("csv").addEventListener("click", pedido);
    $("momento-subir").click();
    const menu = $("momento-agregar-menu");
    expect(menu.hasAttribute("open")).toBe(true);
    expect($("momento-subir").getAttribute("aria-expanded")).toBe("true");
    // El título es el del botón que lo abrió, y Pegar no está: con la lista vacía, Pegar lista ya es la tecla.
    expect($("momento-agregar-t").textContent).toBe("Desde Luma o un archivo");
    expect($("momento-agregar-pegar").hidden).toBe(true);
    expect(document.activeElement).toBe($("momento-agregar-subir"));
    // Luma y sus pasos, en dos toques desde la lista vacía.
    expect(menu.contains($("luma-q"))).toBe(true);
    expect(menu.contains($("luma-ayuda"))).toBe(true);
    expect(pedido).not.toHaveBeenCalled();
    $("momento-agregar-subir").click();
    expect(pedido).toHaveBeenCalledTimes(1);
    expect(menu.hasAttribute("open")).toBe(false);
    expect(document.activeElement).toBe($("momento-subir"));
  });

  it("con un nombre, Seguir apagado dice lo que falta", async () => {
    estado = { ...estado, nombres: 1, premios: 1 };
    modulo = await montar();
    const seguir = $<HTMLButtonElement>("momento-lista-seguir");
    expect(seVe("momento-lista-seguir")).toBe(true);
    expect(seguir.disabled).toBe(true);
    expect(seguir.textContent).toBe("Falta 1 nombre");
    // La barra de lo que sigue ofrece Pegar lista hasta que haya dos: tiene que verse.
    expect(seVe("btn-pegar")).toBe(true);
    estado = { ...estado, nombres: 2 };
    modulo.refrescarMomentos();
    // Dice qué viene: los premios.
    expect(seguir.textContent).toBe("Pasar a los premios");
    expect(seguir.dataset.i).toBe("momPasarPremios");
    (await import("../../i18n")).setLang("en");
    expect(seguir.textContent).toBe("Continue to the prizes");
  });

  it("con nombres, la principal es Seguir y las secundarias son Traer más nombres y Veces por persona", async () => {
    modulo = await montar();
    expect(seVe("momento-lista-seguir")).toBe(true);
    expect($("momento-lista-seguir").classList.contains("primary")).toBe(true);
    expect(seVe("btn-pegar")).toBe(false);
    expect(seVe("momento-subir")).toBe(false);
    expect(seVe("momento-agregar")).toBe(true);
    expect($("momento-agregar").textContent).toBe("Traer más nombres");
    // Veces por persona es el botón de siempre, que sale de Opciones y queda al lado de Traer más nombres.
    expect($("momento-agregar").nextElementSibling).toBe($("btn-varias"));
    expect($("mas-opciones").contains($("btn-varias"))).toBe(false);
    expect($("btn-varias").textContent).toBe("Veces por persona");
    // Una sola acción de color a la vista.
    const deColor = [...$("momento-lista").querySelectorAll<HTMLElement>(".primary")].filter((b) => b.closest("[hidden]") === null);
    expect(deColor.map((b) => b.id)).toEqual(["momento-lista-seguir"]);
  });

  it("Traer más nombres abre un solo menú centrado con Pegar, Un archivo y Luma, cada uno con su título y su línea", async () => {
    modulo = await montar();
    const agregar = $("momento-agregar");
    const menu = $("momento-agregar-menu");
    expect(menu.tagName).toBe("DIALOG");
    expect(menu.hasAttribute("open")).toBe(false);
    expect(agregar.getAttribute("aria-haspopup")).toBe("dialog");
    expect(agregar.getAttribute("aria-expanded")).toBe("false");
    agregar.click();
    expect(menu.hasAttribute("open")).toBe(true);
    expect(agregar.getAttribute("aria-expanded")).toBe("true");
    expect(menu.getAttribute("aria-labelledby")).toBe("momento-agregar-t");
    expect($("momento-agregar-t").textContent).toBe("Traer más nombres");
    expect(document.activeElement).toBe($("momento-agregar-pegar"));
    // Equipos está solo con un registro abierto en esta pestaña: acá no hay.
    const formas = [...menu.querySelectorAll<HTMLElement>(".momento-menu-ops > button")].filter((b) => !b.hidden);
    expect(formas.map((b) => b.querySelector("b")?.textContent)).toEqual(["Pegar", "Un archivo", "Luma", "Rondas de stand", "Jugar en celulares"]);
    expect(formas.map((b) => b.querySelector("small")?.textContent)).toEqual([
      "Lo que copiaste de WhatsApp o de una hoja de cálculo",
      "Un nombre por renglón",
      "Los inscritos de tu evento",
      "Para quienes pasan por tu puesto",
      "Cada persona juega desde su celular",
    ]);
    expect($("luma-q").querySelector(".momento-op-dato")?.textContent).toBe("2 pasos");
    // Cada forma mide 44 px o más, con su nombre para el lector: lo que se lee.
    expect(leer("src/ficha.css")).toMatch(/\.momento-op \{[^}]*min-height: 56px/);
    // Luma es el de siempre, con sus pasos.
    expect(menu.contains($("luma-q"))).toBe(true);
    expect(menu.contains($("luma-ayuda"))).toBe(true);
    // Cerrar dice su palabra, y el foco vuelve a Agregar más.
    expect($("momento-agregar-cerrar").textContent).toBe("Cerrar");
    $("momento-agregar-cerrar").click();
    expect(menu.hasAttribute("open")).toBe(false);
    expect(agregar.getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(agregar);
  });

  it("un toque dentro del panel, en su borde, no lo cierra; un toque fuera sí", async () => {
    modulo = await montar();
    $("momento-agregar").click();
    const menu = $("momento-agregar-menu");
    menu.getBoundingClientRect = () => ({ left: 10, right: 300, top: 100, bottom: 400, x: 10, y: 100, width: 290, height: 300, toJSON: () => ({}) });
    menu.dispatchEvent(new MouseEvent("click", { bubbles: true, clientX: 15, clientY: 120 }));
    expect(menu.hasAttribute("open")).toBe(true);
    menu.dispatchEvent(new MouseEvent("click", { bubbles: true, clientX: 350, clientY: 50 }));
    expect(menu.hasAttribute("open")).toBe(false);
  });

  it("Agregar más lleva su propio ícono, no el más de Agregar un nombre", async () => {
    modulo = await montar();
    expect($("momento-agregar").dataset.ico).toBe("lista");
    expect($("btn-otro-nombre").dataset.ico).not.toBe($("momento-agregar").dataset.ico);
  });

  it("Escape cierra el menú", async () => {
    modulo = await montar();
    $("momento-agregar").click();
    $("momento-agregar-pegar").dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    expect($("momento-agregar-menu").hasAttribute("open")).toBe(false);
    expect(document.activeElement).toBe($("momento-agregar"));
  });

  it("Pegar lista y Subir archivo del menú tocan los de siempre, y el menú se cierra", async () => {
    await preparar();
    const pegar = vi.fn();
    $("btn-pegar").addEventListener("click", pegar);
    const archivo = vi.fn((e: Event) => e.preventDefault());
    $("csv").addEventListener("click", archivo);
    modulo = await import("./momentos");
    modulo.montarMomentos({ leer: () => estado });
    $("momento-agregar").click();
    $("momento-agregar-pegar").click();
    expect(pegar).toHaveBeenCalledTimes(1);
    expect($("momento-agregar-menu").hasAttribute("open")).toBe(false);
    $("momento-agregar").click();
    $("momento-agregar-subir").click();
    expect(archivo).toHaveBeenCalledTimes(1);
    expect($("momento-agregar-menu").hasAttribute("open")).toBe(false);
  });

  it("al pasar a los premios, el menú no queda abierto", async () => {
    modulo = await montar();
    $("momento-agregar").click();
    modulo.irAlMomento("premios");
    expect($("momento-agregar-menu").hasAttribute("open")).toBe(false);
  });

  it("Agregar un nombre es un renglón con texto al final de la lista: ya no flota sobre el cuadro", async () => {
    modulo = await montar();
    const otro = $("btn-otro-nombre");
    expect(otro.textContent).toBe("Agregar un nombre");
    expect(otro.getAttribute("aria-label")).toBe("Agregar un nombre");
    expect(otro.closest(".cuadro")).toBeNull();
    expect(otro.previousElementSibling?.classList.contains("cuadro")).toBe(true);
    const css = leer("src/ficha.css");
    expect(css).toMatch(/\.ficha-hoja\[data-momento\] #btn-otro-nombre \{\s*position: static;/);
  });

  it("no están el modo, el premio, cuántos ganan, el logo, las bases ni la red, y el stand y los celulares van en el menú", async () => {
    modulo = await montar();
    const lista = $("momento-lista");
    for (const id of ["prize", "nw", "logo-poner", "btn-rules-pre", "btn-red"]) expect(lista.contains($(id)), id).toBe(false);
    // Ver la lista en grande sí está: la sala comprueba que está antes del sello.
    expect(lista.contains($("btn-sala"))).toBe(true);
    expect(leer("src/ficha.css")).not.toMatch(/data-momento="lista"\]\) :is\([^)]*#btn-sala/);
    for (const id of ["btn-stand", "btn-interactivos", "btn-mas-formas"]) expect(seVe(id), id).toBe(false);
    for (const id of ["momento-agregar-stand", "momento-agregar-celulares"]) expect($("momento-agregar-menu").contains($(id)), id).toBe(true);
    // Las pestañas del modo quedan fuera de la hoja en los tres momentos: el modo se elige dentro de los premios.
    expect(leer("src/ficha.css")).toMatch(/:has\(\.ficha-hoja\[data-momento\]\) :is\(#turnos-opcion,[^)]*\) \{ display: none !important; \}/);
  });

  it("se leen 22 palabras como mucho, sin nombres y con nombres", async () => {
    estado = { ...estado, nombres: 0, premios: 1 };
    modulo = await montar();
    comoLaLista(0);
    modulo.refrescarMomentos();
    const vacia = palabrasALaVista($("momento-lista"));
    expect(vacia.length, vacia.join(" ")).toBeLessThanOrEqual(22);
    estado = { ...estado, nombres: 10, premios: 1 };
    comoLaLista(10);
    modulo.refrescarMomentos();
    const llena = palabrasALaVista($("momento-lista"));
    expect(llena.length, llena.join(" ")).toBeLessThanOrEqual(22);
    expect(llena.join(" ")).toContain("Agregar un nombre");
    expect(llena.join(" ")).toContain("Pasar a los premios");
    // Con nombres, un solo texto a la vista empieza con Agregar: Agregar un nombre.
    const conAgregar = [...$("momento-lista").querySelectorAll<HTMLElement>("button")].filter((b) => b.closest("[hidden], dialog:not([open])") === null && b.style.display !== "none" && /^Agregar/.test(b.textContent?.trim() ?? ""));
    expect(conAgregar.map((b) => b.id)).toEqual(["btn-otro-nombre"]);
  });

  it("con el menú abierto, el stand devuelve todo a su lugar", async () => {
    await preparar();
    const original = $("sec-participants").outerHTML;
    modulo = await import("./momentos");
    modulo.montarMomentos({ leer: () => estado });
    $("momento-agregar").click();
    document.body.dataset.stand = "1";
    await new Promise((r) => setTimeout(r, 0));
    expect(document.getElementById("momento-agregar-menu")).toBeNull();
    expect($("sec-participants").outerHTML).toBe(original);
  });
});

describe("lo que acompaña al esqueleto", () => {
  it("main.ts lo monta con la ficha ya armada, y las direcciones de los momentos son la herramienta", () => {
    const main = leer("src/main.ts");
    expect(main).toContain('from "./ui/momentos/momentos"');
    expect(main.indexOf("montarMomentos();")).toBeGreaterThan(main.indexOf("iniciarFicha();"));
    expect(main).toMatch(/body\.dataset\.ficha === "momentos" && momentoDelHash\(h\) !== null\) setVista\("app", "nuevo"\)/);
  });

  it("la barra de lo que sigue pregunta el botón del momento y escucha sus cambios", () => {
    const siguiente = leer("src/ui/siguiente.ts");
    expect(siguiente).toContain("botonDelMomento()");
    expect(siguiente).toContain('addEventListener("tinkazo:momento", render)');
  });

  it("una sola cuenta de pasos: con momentos, la barra no dice Paso N de 4 ni pisa el anuncio, y el indicador de cuatro no está", () => {
    const siguiente = leer("src/ui/siguiente.ts");
    expect(siguiente).toContain("if (momento !== null && s.paso <= 2) return;");
    expect(siguiente).toMatch(/if \(m === null\) return lineaDelPaso\(t\("sigPaso"\)/);
    expect(siguiente).toContain('lineaDelPaso(t("momPaso").replace("{n}", String(numeroDe(m))), t(TITULO_DE[m]))');
    // Antes de sellar cuentan los momentos. Con la lista sellada (la espera, el sorteo y compartir) vuelve el indicador de siempre.
    expect(leer("src/ficha.css")).toContain('body[data-vista="app"]:not([data-paso="3"]):not([data-paso="4"]):has(#sec-participants .ficha-hoja[data-momento]) #pasos { display: none !important; }');
  });

  it("sin la bandera, #lista, #premios y #listo no frenan la vuelta a la portada al cambiar la sesión", () => {
    const main = leer("src/main.ts");
    expect(main).toMatch(/!\(body\.dataset\.ficha === "momentos" && momentoDelHash\(location\.hash\) !== null\)\) setVista\("portada"\)/);
    // Al volver de entrar, la tecla está en todo listo: se va ahí antes de enfocarla.
    expect(main).toContain("if (!llevarATodoListo()) return;");
    expect(leer("src/ui/ensayo.ts")).toContain('if (llevarATodoListo({ confirmar: true })) $("btn-freeze").focus');
  });

  it("en el celular Seguir queda pegado abajo, salvo con menos de 481 px de alto", () => {
    const css = leer("src/ficha.css");
    expect(css).toMatch(/@media \(min-height: 481px\) \{[^}]*\.momento-accion \{ position: sticky; bottom: 0;/);
    // Fuera de esa consulta, ninguna regla lo pega en el celular.
    const sinConsulta = css.split("@media").map((b) => b.split("}")[0] ?? "");
    for (const b of sinConsulta.slice(1)) if (b.includes(".momento-accion { position: sticky; bottom: 0;")) expect(b).toMatch(/^ \(min-height: 481px\)/);
  });

  it("los textos nuevos están en los dos idiomas y siguen la forma de escribir de la casa", () => {
    for (const l of ["es", "en"] as const) {
      for (const clave of ["momSeguir", "momVolver", "momVolverLista", "momVolverPremios", "momProbarEjemplo", "momAgregarMas", "momAgregarNombre", "momVeces"]) {
        const texto = T[l][clave];
        expect(typeof texto, `${l}.${clave}`).toBe("string");
        expect(texto as string, `${l}.${clave}`).not.toMatch(/[;«»·—–]/);
        if (l === "en") expect(texto as string, `${l}.${clave}`).toMatch(/^[\x20-\x7e]+$/);
      }
    }
    // El nombre del botón para el lector de pantalla empieza con lo que se lee en él.
    for (const l of ["es", "en"] as const) {
      for (const clave of ["momVolverLista", "momVolverPremios"]) expect(T[l][clave] as string).toMatch(new RegExp(`^${T[l].momVolver as string}\\b`));
    }
  });
});

/** El cuerpo de cada `@media` de la parte de los momentos de ficha.css cuya consulta cumple `pide`, con sus llaves contadas. */
function consultasDeMomentos(pide: (consulta: string) => boolean): string[] {
  const css = leer("src/ficha.css");
  const seccion = css.slice(css.indexOf("la herramienta por momentos (#626) */"));
  const cuerpos: string[] = [];
  for (let i = seccion.indexOf("@media"); i >= 0; i = seccion.indexOf("@media", i + 1)) {
    const abre = seccion.indexOf("{", i);
    if (!pide(seccion.slice(i, abre))) continue;
    let hondo = 0;
    let fin = abre;
    for (; fin < seccion.length; fin++) {
      if (seccion[fin] === "{") hondo++;
      else if (seccion[fin] === "}" && --hondo === 0) break;
    }
    cuerpos.push(seccion.slice(abre, fin + 1));
  }
  return cuerpos;
}

describe("parte 6: un menú centrado en vez de tantos botones", () => {
  it("Volver dice adónde lleva a la vista y para el lector, con el chevrón de atrás", async () => {
    modulo = await montar();
    for (const [id, texto] of [
      ["momento-premios-volver", "Volver a la lista"],
      ["momento-listo-volver", "Volver a los premios"],
    ] as const) {
      const v = $(id);
      expect(v.textContent).toBe(texto);
      // El nombre es el texto: no lleva otro aparte.
      expect(v.hasAttribute("aria-label")).toBe(false);
      expect(v.dataset.ico).toBe("atras");
      // En su propia fila, arriba del título.
      expect(v.nextElementSibling?.tagName).toBe("H2");
    }
    expect(leer("src/iconos.css")).toContain('[data-ico="atras"] {');
    (await import("../../i18n")).setLang("en");
    expect($("momento-premios-volver").textContent).toBe("Back to the list");
  });

  it("Veces por persona tiene la forma de Traer más nombres en la lista, y al desmontar vuelve a ser un cuadro de Opciones", async () => {
    modulo = await montar();
    const varias = $("btn-varias");
    expect(varias.classList.contains("cuadro-op")).toBe(false);
    expect(varias.classList.contains("ghost")).toBe(true);
    expect(varias.dataset.ico).not.toBe("veces");
    modulo.desmontarMomentos();
    modulo = null;
    expect(varias.classList.contains("cuadro-op")).toBe(true);
    expect(varias.dataset.ico).toBe("veces");
  });

  it("con la bandera no hay pestañas en ningún momento: el modo se elige dentro de ¿Qué se sortea?, y cada opción toca la de siempre", async () => {
    await preparar();
    $("turnos-opcion").hidden = false;
    const turnos = vi.fn();
    $("btn-turnos").addEventListener("click", turnos);
    modulo = await import("./momentos");
    modulo.montarMomentos({ leer: () => estado });
    $("momento-lista-seguir").click();
    const grupo = $("momento-modo");
    expect($("momento-premios").contains(grupo)).toBe(true);
    expect(grupo.hidden).toBe(false);
    expect(grupo.getAttribute("role")).toBe("group");
    // Premios primero y marcada, con su línea; Turnos debajo, con la suya. Sin el botón de Amigo secreto no se ofrece.
    const opciones = [...grupo.querySelectorAll<HTMLButtonElement>("button.momento-op")].filter((b) => !b.hidden);
    expect(opciones.map((b) => b.querySelector("b")?.textContent)).toEqual(["Premios", "Turnos"]);
    expect(opciones[0]?.querySelector("small")?.textContent).toBe("Uno o varios, cada uno con su ganador");
    expect(opciones[1]?.querySelector("small")?.textContent).toBe("Salen todos, en orden.");
    expect(opciones[0]?.getAttribute("aria-pressed")).toBe("true");
    expect(opciones[1]?.getAttribute("aria-pressed")).toBe("false");
    $("momento-modo-turnos").click();
    expect(turnos).toHaveBeenCalledTimes(1);
    // Las pestañas de arriba las esconde la hoja de estilos en los tres momentos.
    expect(leer("src/ficha.css")).toMatch(/#sec-participants:has\(\.ficha-hoja\[data-momento\]\) :is\(#turnos-opcion,/);
  });

  it("sin los modos a la vista no hay nada que elegir: las opciones no se ven", async () => {
    modulo = await montar();
    $("momento-lista-seguir").click();
    expect($("momento-modo").hidden).toBe(true);
  });

  it("Agregar un premio, no Otro premio: el del resultado hace otra cosa", async () => {
    modulo = await montar();
    $("momento-lista-seguir").click();
    expect($("momento-otro-premio").textContent).toBe("Agregar un premio");
    expect(T.en.momOtroPremio).toBe("Add a prize");
  });

  it("cada momento tiene un solo título: Tu sorteo y Participantes no se repiten arriba", () => {
    expect(leer("src/ficha.css")).toMatch(/:has\(#sec-participants \.ficha-hoja\[data-momento\]\) :is\(\.appbar-t > h2\.tab-nuevo, #sec-participants > \.head\) \{ display: none !important; \}/);
  });

  it("todo listo dice con palabras qué se va a sellar: personas con Mostrar, premios en orden y la tecla con nombres y premios", async () => {
    await preparar();
    const sala = vi.fn();
    $("btn-sala").addEventListener("click", sala);
    modulo = await import("./momentos");
    const tecla = await import("../boton-de-sellar");
    tecla.anotarLaCuenta(10, "nombres");
    modulo.montarMomentos({ leer: () => estado });
    $("momento-lista-seguir").click();
    for (const [i, premio] of ["Bici", "Gorra", "Termo"].entries()) {
      if (i > 0) $("momento-otro-premio").click();
      const fila = $<HTMLInputElement>(`momento-premio-${i + 1}`);
      fila.value = premio;
      fila.dispatchEvent(new Event("input", { bubbles: true }));
    }
    $("momento-premios-seguir").click();
    expect(aLaVista()).toEqual(["listo"]);
    expect($("momento-resumen-personas").querySelector(".momento-resumen-t")?.textContent).toBe("10 personas");
    expect($("momento-resumen-premios").textContent).toBe("3 premios: 1.º Bici, 2.º Gorra, 3.º Termo");
    // La tecla dice lo que pasa: los nombres y los premios.
    expect($("btn-freeze").textContent).toBe("Sellar 10 nombres y 3 premios");
    // Mostrar abre la lista en grande de siempre: es un dato del resumen, con el nombre que oye el lector.
    const mostrar = $("momento-resumen-mostrar");
    expect(mostrar.textContent).toBe("Mostrar");
    // El nombre que oye el lector empieza con la palabra que se ve: quien maneja por voz dice Mostrar.
    expect(mostrar.getAttribute("aria-label")).toBe("Mostrar la lista en grande");
    mostrar.click();
    expect(sala).toHaveBeenCalledTimes(1);
    expect(leer("src/ficha.css")).toMatch(/\.momento-resumen-mostrar \{ flex: none; min-height: 44px; \}/);
    (await import("../../i18n")).setLang("en");
    expect($("btn-freeze").textContent).toBe("Seal 10 names and 3 prizes");
    expect($("momento-resumen-premios").textContent).toBe("3 prizes: 1. Bici, 2. Gorra, 3. Termo");
  });

  it("Opciones es un menú centrado con renglones con palabras: abre, se cierra con Escape y devuelve el foco", async () => {
    modulo = await montar();
    $("momento-lista-seguir").click();
    $("momento-premios-seguir").click();
    // El cuadro de siempre no está: en su lugar, Opciones con su palabra.
    expect($("mas-opciones").hidden).toBe(true);
    const abrir = $("momento-opciones");
    expect(abrir.textContent).toBe("Opciones");
    expect(abrir.getAttribute("aria-haspopup")).toBe("dialog");
    abrir.focus();
    abrir.click();
    const menu = $("momento-opciones-menu");
    expect(menu.hasAttribute("open")).toBe(true);
    expect(abrir.getAttribute("aria-expanded")).toBe("true");
    expect($("momento-opciones-menu-t").textContent).toBe("Opciones");
    // El logo dice cómo está ahora. Ayuda no está acá: va en Más, en la cabecera.
    const logo = $("momento-op-logo");
    expect(logo.querySelector("b")?.textContent).toBe("Logo");
    expect(logo.querySelector(".momento-op-dato")?.textContent).toBe("Sin logo");
    expect(document.activeElement).toBe(logo);
    expect(menu.textContent).not.toContain("Ayuda");
    logo.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    expect(menu.hasAttribute("open")).toBe(false);
    expect(abrir.getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(abrir);
    // Cerrar con su palabra también cierra.
    abrir.click();
    expect($("momento-opciones-menu-cerrar").textContent).toBe("Cerrar");
    $("momento-opciones-menu-cerrar").click();
    expect(menu.hasAttribute("open")).toBe(false);
    expect(document.activeElement).toBe(abrir);
  });

  it("cada renglón de Opciones toca el botón de siempre, con el menú ya cerrado", async () => {
    await preparar();
    const logo = vi.fn();
    $("logo-poner").addEventListener("click", logo);
    modulo = await import("./momentos");
    modulo.montarMomentos({ leer: () => estado });
    $("momento-lista-seguir").click();
    $("momento-premios-seguir").click();
    $("momento-opciones").click();
    $("momento-op-logo").click();
    expect(logo).toHaveBeenCalledTimes(1);
    expect($("momento-opciones-menu").hasAttribute("open")).toBe(false);
  });

  it("la cabecera: Sortear no está dentro de la herramienta, y Más trae el idioma con palabras antes de Para empresas", async () => {
    modulo = await montar();
    const idioma = $("momento-idioma");
    // Dice a cuál pasa, con el nombre de ese idioma en sí mismo y su `lang`: quien llegó al idioma que no lee lo encuentra.
    expect(idioma.textContent).toBe("English");
    expect(idioma.lang).toBe("en");
    expect(idioma.closest(".mas-lista")).not.toBeNull();
    expect(idioma.nextElementSibling?.hasAttribute("data-campana-enlace")).toBe(true);
    idioma.click();
    expect(document.documentElement.lang).toBe("en");
    expect(idioma.textContent).toBe("Español");
    expect(idioma.lang).toBe("es");
    idioma.click();
    expect(document.documentElement.lang).toBe("es");
    expect(idioma.textContent).toBe("English");
    const css = leer("src/ficha.css");
    expect(css).toContain('body[data-ficha="momentos"][data-vista="app"][data-tab="nuevo"] header :is(.topnav a.nav-app, .topnav a.nav-empresas-cel) { display: none; }');
    expect(css).toContain('body[data-ficha="momentos"][data-vista="app"][data-tab="nuevo"] header .langs { display: none; }');
    expect(css).toContain('body[data-ficha="momentos"][data-vista="app"][data-tab="nuevo"] header .bar { flex-wrap: nowrap; }');
    // Al desmontar, la cabecera queda como sin la bandera.
    modulo.desmontarMomentos();
    modulo = null;
    expect(document.getElementById("momento-idioma")).toBeNull();
  });

  it("al 200 % y con el celular acostado, ni Seguir ni la tecla se pegan: los ofrece la barra", () => {
    const bajas = consultasDeMomentos((c) => c.includes("max-height: 480px"));
    expect(bajas.length).toBeGreaterThan(0);
    for (const cuerpo of bajas) expect(cuerpo).not.toContain("sticky");
    // En la compu, la acción en el mismo lugar y del mismo ancho en los tres momentos.
    const compu = consultasDeMomentos((c) => c.includes("min-width: 900px")).join("\n");
    expect(compu).toMatch(/\.momento-accion > \.primary \{ width: auto; min-width: 280px; margin-left: auto; \}/);
    expect(compu).toMatch(/\.ficha-hoja\[data-momento\] #btn-freeze \{ width: auto; min-width: 280px; margin-left: auto; \}/);
  });

  it("en la compu, la lista queda al lado de los premios y de todo listo, con su número y Cambiar la lista", async () => {
    await preparar();
    $<HTMLTextAreaElement>("ta").value = "Ana Rojas\nBeto Mamani\n<b>Carla</b>";
    modulo = await import("./momentos");
    modulo.montarMomentos({ leer: () => estado });
    const alLado = $("momento-al-lado");
    expect(alLado.hidden).toBe(true);
    $("momento-lista-seguir").click();
    expect(alLado.hidden).toBe(false);
    expect(alLado.querySelector(".momento-al-lado-n")?.textContent).toBe("3");
    // Los nombres van como texto.
    const nombres = [...alLado.querySelectorAll("li")];
    expect(nombres.map((li) => li.textContent)).toEqual(["Ana Rojas", "Beto Mamani", "<b>Carla</b>"]);
    expect(alLado.querySelector("li b")).toBeNull();
    // Dice lo que hace a la vista: cada premio tiene su propio Cambiar, que hace otra cosa.
    const cambiar = $("momento-al-lado-cambiar");
    expect(cambiar.textContent).toBe("Cambiar la lista");
    expect(cambiar.hasAttribute("aria-label")).toBe(false);
    cambiar.click();
    expect(aLaVista()).toEqual(["lista"]);
    expect(alLado.hidden).toBe(true);
    // Cambiar deshace la entrada de Seguir, como Volver a la lista.
    await asentarHistoria("#sortear");
  });
});

describe("parte 7: nada de lo que había se pierde", () => {
  const seVe = (id: string): boolean => $(id).closest("[hidden]") === null && $(id).closest("dialog:not([open])") === null;
  const esperar = (): Promise<void> => new Promise((r) => setTimeout(r, 0));
  const aTodoListo = (): void => {
    $("momento-lista-seguir").click();
    $("momento-premios-seguir").click();
  };

  it("Rondas de stand y Jugar en celulares están en el menú para traer nombres, también con la lista vacía, y tocan los de siempre", async () => {
    estado = { ...estado, nombres: 0, premios: 1 };
    await preparar();
    const stand = vi.fn();
    const celulares = vi.fn();
    $("btn-stand").addEventListener("click", stand);
    $("btn-interactivos").addEventListener("click", celulares);
    modulo = await import("./momentos");
    modulo.montarMomentos({ leer: () => estado });
    $("momento-subir").click();
    expect(seVe("momento-agregar-stand")).toBe(true);
    expect(seVe("momento-agregar-celulares")).toBe(true);
    expect($("momento-agregar-stand").querySelector("b")?.textContent).toBe("Rondas de stand");
    expect($("momento-agregar-celulares").querySelector("b")?.textContent).toBe("Jugar en celulares");
    $("momento-agregar-stand").click();
    expect(stand).toHaveBeenCalledTimes(1);
    expect($("momento-agregar-menu").hasAttribute("open")).toBe(false);
    estado = { ...estado, nombres: 10 };
    modulo.refrescarMomentos();
    $("momento-agregar").click();
    $("momento-agregar-celulares").click();
    expect(celulares).toHaveBeenCalledTimes(1);
  });

  it("Opciones de todo listo trae Rondas de stand, Jugar en celulares, Revisar la red, Equipos y Copiar bases, y cada uno toca el de siempre", async () => {
    await preparar();
    const toques: string[] = [];
    for (const id of ["btn-stand", "btn-interactivos", "btn-red", "btn-volver-equipos", "btn-rules-pre-copiar"]) $(id).addEventListener("click", () => toques.push(id));
    // Las bases y la vuelta a los equipos se ven solo cuando corresponde: acá, las dos.
    $("rules-pre-row").style.display = "";
    $("btn-volver-equipos").hidden = false;
    modulo = await import("./momentos");
    modulo.montarMomentos({ leer: () => estado });
    aTodoListo();
    $("momento-opciones").click();
    const menu = $("momento-opciones-menu");
    const renglones = [...menu.querySelectorAll<HTMLButtonElement>(".momento-menu-ops > button")].filter((b) => !b.hidden);
    expect(renglones.map((b) => b.querySelector("b")?.textContent)).toEqual(["Logo", "Bases", "Copiar bases", "Equipos", "Rondas de stand", "Jugar en celulares", "Revisar la red"]);
    // Cada uno con su línea chica.
    for (const b of renglones) expect(b.querySelector("small")?.textContent?.length, b.id).toBeGreaterThan(0);
    for (const id of ["momento-op-copiar", "momento-op-equipos", "momento-op-stand", "momento-op-celulares", "momento-op-red"]) {
      $("momento-opciones").click();
      $(id).click();
      expect(menu.hasAttribute("open"), id).toBe(false);
    }
    expect(toques).toEqual(["btn-rules-pre-copiar", "btn-volver-equipos", "btn-stand", "btn-interactivos", "btn-red"]);
    // La línea que dice dónde pegar las bases copiadas se ve en todo listo, no en el cuadro escondido de siempre.
    expect($("momento-listo").contains($("bases-pegar"))).toBe(true);
    expect($("bases-pegar").closest("#mas-opciones")).toBeNull();
    // Sin registro de equipos ni bases, sus renglones no están.
    $("btn-volver-equipos").hidden = true;
    $("rules-pre-row").style.display = "none";
    $("momento-opciones").click();
    expect($("momento-op-equipos").hidden).toBe(true);
    expect($("momento-op-copiar").hidden).toBe(true);
    // Al desmontar, cada cosa vuelve a su lugar de siempre.
    modulo.desmontarMomentos();
    modulo = null;
    expect($("mas-opciones").contains($("bases-pegar"))).toBe(true);
  });

  it("Equipos, en Opciones, abre el registro a la vista: la ficha es la de siempre y el foco va al título del registro", async () => {
    await preparar();
    // El registro de siempre (`equipos-sala.ts`), escondido, y la vuelta a él, que lo muestra.
    const panel = document.createElement("section");
    panel.id = "equipos-panel";
    panel.hidden = true;
    const titulo = document.createElement("h3");
    titulo.id = "eq-t";
    titulo.textContent = "Equipos";
    panel.append(titulo);
    $("lista-cab").before(panel);
    $("btn-volver-equipos").hidden = false;
    $("btn-volver-equipos").addEventListener("click", () => {
      panel.hidden = false;
    });
    modulo = await import("./momentos");
    modulo.montarMomentos({ leer: () => estado });
    aTodoListo();
    $("momento-opciones").click();
    $("momento-op-equipos").click();
    await esperar();
    expect(document.querySelector("section.momento")).toBeNull();
    expect(panel.closest("[hidden]")).toBeNull();
    expect(document.activeElement).toBe(titulo);
  });

  it("al cerrar el registro de equipos con el foco en Más formas, el foco va a Traer más nombres, que se ve", async () => {
    modulo = await montar();
    const panel = document.createElement("section");
    panel.id = "equipos-panel";
    $("lista-cab").before(panel);
    await esperar();
    expect(document.querySelector("section.momento")).toBeNull();
    $("btn-mas-formas").focus();
    panel.hidden = true;
    await esperar();
    expect(aLaVista()).toEqual(["lista"]);
    expect(document.activeElement).toBe($("momento-agregar"));
    expect(seVe("momento-agregar")).toBe(true);
  });

  it("Prueba u Oficial se dice una vez: con la cuenta adentro, en la cabecera queda en el borde del chip", () => {
    const css = leer("src/ficha.css");
    expect(css).toContain('body[data-ficha="momentos"][data-vista="app"][data-tab="nuevo"] header .auth > button.netbadge:not(.bad):has(+ .cuenta-chip.dentro) { display: none; }');
    expect(css).toContain('body[data-ficha="momentos"][data-vista="app"][data-tab="nuevo"] header .auth > button.netbadge.main:not(.bad) + .cuenta-chip.dentro { border-left: 7px solid var(--teal); }');
    expect(css).toContain('body[data-ficha="momentos"][data-vista="app"][data-tab="nuevo"] header .auth > button.netbadge:not(.main):not(.bad) + .cuenta-chip.dentro { border-left: 7px solid var(--orange); }');
  });

  it("los textos nuevos están en los dos idiomas y siguen la forma de escribir de la casa", () => {
    for (const l of ["es", "en"] as const) {
      for (const clave of ["momStandL", "momCelularesL", "momRedL", "momEquiposL", "momCopiarBasesL", "momMostrarAria"]) {
        const texto = T[l][clave];
        expect(typeof texto, `${l}.${clave}`).toBe("string");
        expect(texto as string, `${l}.${clave}`).not.toMatch(/[;«»·—–]/);
        if (l === "en") expect(texto as string, `${l}.${clave}`).toMatch(/^[\x20-\x7e]+$/);
      }
      expect(T[l].momMostrarAria as string).toMatch(new RegExp(`^${T[l].momMostrar as string}\\b`));
    }
  });
});
