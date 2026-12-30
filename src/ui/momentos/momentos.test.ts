// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { T } from "../../i18n";
import type { LecturaDeMomentos } from "./momentos";

/**
 * La mesa por momentos (#626, parte 1a), con el markup de verdad: la ficha pasa a dos secciones moviendo sus piezas, la hoja (tu
 * gente) y la mesa (Tu sorteo). En el celular se ve una a la vez, con Seguir y la hoja plegada para volver, y el atrás del
 * navegador vuelve. En la compu van juntas: la mesa aparece con dos nombres y no hay Seguir. El foco va al título y el cambio se
 * anuncia una sola vez. Sin la bandera no se toca nada. Lo que la página sabe del sorteo (cuántos nombres, si está sellada) se
 * le pasa armado: la prueba no depende de la lista ni del sello de verdad.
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

/** En el celular, con la lista ya escrita a mano: se monta con un nombre y el resto llega escrito, así se queda en la hoja. */
async function montarEnLaHoja(): Promise<typeof import("./momentos")> {
  const nombres = estado.nombres;
  estado = { ...estado, nombres: Math.min(1, nombres) };
  const m = await montar();
  estado = { ...estado, nombres };
  m.refrescarMomentos();
  return m;
}

/** La compu: la hoja y la mesa en una sola pantalla. */
function comoLaCompu(): void {
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: q.includes("min-width: 900px"), media: q, addEventListener: () => undefined, removeEventListener: () => undefined }));
}

/** Las secciones a la vista. */
const aLaVista = (): string[] => [...document.querySelectorAll<HTMLElement>("section.momento")].filter((s) => !s.hidden).map((s) => s.dataset.momento ?? "");

let modulo: typeof import("./momentos") | null = null;
beforeEach(() => {
  estado = { nombres: 10, sellada: false, revelado: false };
  sessionStorage.clear();
  history.replaceState(null, "", "/#sortear");
});

afterEach(() => {
  modulo?.desmontarMomentos();
  modulo = null;
  vi.unstubAllGlobals();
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

describe("con la bandera, la hoja y la mesa", () => {
  it("son dos secciones, cada una con su h2 que puede recibir el foco", async () => {
    modulo = await montar();
    const secciones = [...document.querySelectorAll<HTMLElement>("#sec-participants section.momento")];
    expect(secciones.map((s) => s.dataset.momento)).toEqual(["lista", "mesa"]);
    for (const s of secciones) {
      const h2 = s.querySelector("h2");
      expect(h2, s.id).not.toBeNull();
      expect(h2?.tabIndex, s.id).toBe(-1);
      expect(s.getAttribute("aria-labelledby"), s.id).toBe(h2?.id);
    }
    // Con nombres la hoja dice cuántas personas, y la mesa es Tu sorteo (para el lector y el foco).
    expect($("momento-lista-t").textContent).toBe("10 personas");
    expect($("momento-mesa-t").textContent).toBe("Tu sorteo");
    estado = { ...estado, nombres: 0 };
    modulo.refrescarMomentos();
    expect($("momento-lista-t").textContent).toBe("¿Quiénes participan?");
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
    expect($("momento-mesa").contains($("prize"))).toBe(true);
    expect($("momento-mesa").contains($("nw"))).toBe(true);
    expect($("momento-mesa").contains($("mas-opciones"))).toBe(true);
    expect($("momento-mesa").contains($("btn-freeze"))).toBe(true);
    // Lo único nuevo con id: las secciones, sus títulos, sus botones, la hoja plegada y la vitrina y las fichas.
    const nuevos = [...document.querySelectorAll("[id]")].map((e) => e.id).filter((id) => id.startsWith("momento-") || id.startsWith("mesa-"));
    expect(document.querySelectorAll("[id]").length - total).toBe(nuevos.length);
    // La vitrina lleva la escena de siempre, y las fichas van en el lugar de Opciones, que queda escondido.
    expect($("mesa-vitrina").contains($("ficha-escena"))).toBe(true);
    expect($("mesa-fichas").contains($("mesa-ficha-logo"))).toBe(true);
    expect($("mas-opciones").hidden).toBe(true);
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

  it("en el celular, con nombres y sin dirección arranca en la mesa; sin dos nombres, en la hoja; una sola sección a la vista", async () => {
    modulo = await montar();
    expect(aLaVista()).toEqual(["mesa"]);
    expect(modulo.momentoActual()).toBe("mesa");
    modulo.desmontarMomentos();
    estado = { ...estado, nombres: 1 };
    modulo = await montar();
    expect(aLaVista()).toEqual(["lista"]);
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

describe("el celular va en dos momentos", () => {
  it("escribir el segundo nombre a mano no saca de la hoja: Seguir con 10 personas lleva a la mesa", async () => {
    modulo = await montarEnLaHoja();
    expect(aLaVista()).toEqual(["lista"]);
    const seguir = $<HTMLButtonElement>("momento-lista-seguir");
    expect(seguir.hidden).toBe(false);
    expect(seguir.textContent).toBe("Seguir con 10 personas");
    expect(seguir.dataset.ico).toBe("derecha");
    expect(modulo.botonDelMomento()).toBe(seguir);
    seguir.click();
    expect(aLaVista()).toEqual(["mesa"]);
    expect(modulo.botonDelMomento()).toBeUndefined();
  });

  it("sin dos nombres no hay mesa: Pegar lista es la acción, Seguir no está y no se puede ir", async () => {
    estado = { ...estado, nombres: 1 };
    modulo = await montar();
    expect($("btn-pegar").closest("[hidden]")).toBeNull();
    expect($("momento-lista-seguir").hidden).toBe(true);
    modulo.irAlMomento("mesa");
    expect(aLaVista()).toEqual(["lista"]);
    expect(modulo.botonDelMomento()).toBeNull();
  });

  it("el foco va al título del momento al que se llega, y el cambio se anuncia una sola vez", async () => {
    modulo = await montarEnLaHoja();
    const aviso = $("sig-aviso");
    expect(aviso.getAttribute("aria-live")).toBe("polite");
    aviso.textContent = "";
    $("momento-lista-seguir").click();
    expect(document.activeElement).toBe($("momento-mesa-t"));
    expect(aviso.textContent).toBe("Paso 2 de 2. Tu sorteo. 10 personas. Al sellar empieza la espera en grande.");
    aviso.textContent = "";
    modulo.refrescarMomentos();
    document.dispatchEvent(new CustomEvent("tinkazo:paso"));
    await Promise.resolve();
    expect(aviso.textContent).toBe("");
  });

  it("la mesa trae arriba la hoja plegada: cuántas personas, Cambiar, Mostrar y los tres primeros renglones con su dibujo", async () => {
    await preparar();
    $<HTMLTextAreaElement>("ta").value = "Ana Rojas\nBeto Mamani\n<b>Carla</b>\nDiego Flores";
    const sala = vi.fn();
    $("btn-sala").addEventListener("click", sala);
    modulo = await import("./momentos");
    estado = { ...estado, nombres: 4 };
    modulo.montarMomentos({ leer: () => estado });
    const plegada = $("mesa-plegada");
    expect($("momento-mesa").contains(plegada)).toBe(true);
    expect($("mesa-plegada-t").textContent).toBe("4 personas");
    const renglones = [...plegada.querySelectorAll("li")];
    expect(renglones.map((li) => li.textContent)).toEqual(["Ana Rojas", "Beto Mamani", "<b>Carla</b>"]);
    // Los nombres van como texto, nunca como marcado, y cada uno con su dibujo en tinta.
    expect(plegada.querySelector("li b")).toBeNull();
    expect(renglones.every((li) => li.querySelector("svg.avatar-tinta") !== null)).toBe(true);
    expect($("mesa-plegada-cambiar").textContent).toBe("Cambiar");
    expect($("mesa-plegada-cambiar").getAttribute("aria-label")).toBe("Cambiar la lista");
    $("mesa-plegada-mostrar").click();
    expect(sala).toHaveBeenCalledTimes(1);
  });

  it("Cambiar vuelve a la hoja con el cursor al final, y tocar un renglón, con el cursor en ese nombre", async () => {
    await preparar();
    const ta = $<HTMLTextAreaElement>("ta");
    ta.value = "Ana Rojas\nBeto Mamani\nCarla Suarez";
    modulo = await import("./momentos");
    estado = { ...estado, nombres: 3 };
    modulo.montarMomentos({ leer: () => estado });
    expect(aLaVista()).toEqual(["mesa"]);
    $("mesa-plegada-cambiar").click();
    expect(aLaVista()).toEqual(["lista"]);
    expect(document.activeElement).toBe(ta);
    expect(ta.selectionStart).toBe(ta.value.length);
    modulo.irAlMomento("mesa");
    // Cada renglón es un botón de verdad: el teclado y el lector llegan, y su nombre empieza con lo que se ve.
    const botones = [...$("mesa-plegada").querySelectorAll<HTMLButtonElement>("li > button")];
    expect(botones.map((b) => b.textContent)).toEqual(["Ana Rojas", "Beto Mamani", "Carla Suarez"]);
    const beto = botones[1] as HTMLButtonElement;
    expect(beto.type).toBe("button");
    expect(beto.tabIndex).toBe(0);
    expect(beto.getAttribute("aria-label")).toBe("Beto Mamani, corregir en la lista");
    beto.click();
    expect(aLaVista()).toEqual(["lista"]);
    expect(ta.selectionStart).toBe("Ana Rojas\nBeto Mamani".length);
  });

  it("en la mesa el modo es el título de los premios, con su ícono; las pestañas no están", async () => {
    modulo = await montar();
    expect($("mesa-modo").textContent).toBe("Premios");
    expect($("mesa-modo").dataset.ico).toBe("regalo");
    $("modo-botones").dataset.modo = "turnos";
    $("turnos-opcion").dispatchEvent(new CustomEvent("tinkazo:modo"));
    expect($("mesa-modo").textContent).toBe("Turnos");
    expect($("mesa-modo").dataset.ico).toBe("orden");
    $("modo-botones").dataset.modo = "amigo";
    $("turnos-opcion").dispatchEvent(new CustomEvent("tinkazo:modo"));
    expect($("mesa-modo").textContent).toBe("Amigo secreto");
    const css = leer("src/ficha.css");
    expect(css).toContain('body[data-vista="app"] main #sec-participants:has(.ficha-hoja[data-momento="mesa"][data-pantalla="dos"]) #turnos-opcion { display: none !important; }');
    expect(css).toContain('body[data-vista="app"] main #sec-participants .ficha-hoja[data-pantalla="dos"] .mesa-modo {');
  });
});

describe("la compu va en una pantalla", () => {
  it("con dos nombres la hoja y la mesa se ven juntas, sin Seguir; sin dos nombres, solo la hoja", async () => {
    comoLaCompu();
    modulo = await montar();
    expect(aLaVista()).toEqual(["lista", "mesa"]);
    expect(modulo.momentoActual()).toBe("mesa");
    expect($("momento-lista-seguir").hidden).toBe(true);
    expect($("sec-participants").querySelector(".ficha-hoja")?.getAttribute("data-pantalla")).toBe("una");
    // No hay a dónde ir: los dos están.
    modulo.irAlMomento("lista");
    expect(aLaVista()).toEqual(["lista", "mesa"]);
    estado = { ...estado, nombres: 1 };
    modulo.refrescarMomentos();
    expect(aLaVista()).toEqual(["lista"]);
    expect($("btn-pegar").closest("[hidden]")).toBeNull();
  });

  it("al pegar en la lista vacía, el foco cae en el premio; con un aviso, en el aviso", async () => {
    comoLaCompu();
    estado = { ...estado, nombres: 0 };
    modulo = await montar();
    $("btn-pegar").click();
    estado = { ...estado, nombres: 12 };
    modulo.refrescarMomentos();
    expect(document.activeElement).toBe($("momento-premio-1"));
    expect($("sig-aviso").textContent).toBe("Entraron 12 nombres");
    // Otra vez desde cero, ahora con un aviso junto a la hoja.
    estado = { ...estado, nombres: 0 };
    modulo.refrescarMomentos();
    $("btn-pegar").click();
    $("lista-cuidado").hidden = false;
    estado = { ...estado, nombres: 12 };
    modulo.refrescarMomentos();
    expect(document.activeElement).toBe($("lista-cuidado"));
  });

  it("al pegar en una lista que ya tenía nombres, el foco se queda donde estaba: solo se dice cuántos entraron", async () => {
    comoLaCompu();
    estado = { ...estado, nombres: 5 };
    modulo = await montar();
    const ta = $<HTMLTextAreaElement>("ta");
    ta.focus();
    ta.dispatchEvent(new Event("paste", { bubbles: true }));
    estado = { ...estado, nombres: 6 };
    modulo.refrescarMomentos();
    expect(document.activeElement).toBe(ta);
    expect($("sig-aviso").textContent).toBe("Entró 1 nombre");
    // Con un aviso tampoco: el aviso se oye por su región, el foco no salta.
    $("lista-cuidado").hidden = false;
    ta.dispatchEvent(new Event("paste", { bubbles: true }));
    estado = { ...estado, nombres: 9 };
    modulo.refrescarMomentos();
    expect(document.activeElement).toBe(ta);
  });

  it("con poca altura la acción no se pega: la ofrece la barra; y la mesa va a la derecha de la hoja", () => {
    const bajas = consultasDeMomentos((c) => c.includes("max-height: 480px"));
    expect(bajas.length).toBeGreaterThan(0);
    for (const cuerpo of bajas) expect(cuerpo).not.toContain("sticky");
    const compu = consultasDeMomentos((c) => c.includes("min-width: 900px")).join("\n");
    expect(compu).toContain(".ficha-hoja[data-momento]:has(> #momento-mesa:not([hidden])) { grid-template-columns: minmax(0, 1fr) minmax(340px, 440px); }");
  });
});

describe("el atrás del navegador, en el celular", () => {
  it("cada momento deja su entrada en el historial con su dirección, y Cambiar deshace la de Seguir", async () => {
    modulo = await montarEnLaHoja();
    $("momento-lista-seguir").click();
    expect(location.hash).toBe("#mesa");
    expect(history.state).toEqual({ momento: "mesa", desde: "lista" });
    $("mesa-plegada-cambiar").click();
    expect(aLaVista()).toEqual(["lista"]);
    await vi.waitFor(() => expect(location.hash).toBe("#sortear"));
  });

  it("la entrada de antes del primer Seguir es la hoja", async () => {
    modulo = await montarEnLaHoja();
    $("momento-lista-seguir").click();
    history.back();
    await vi.waitFor(() => expect(location.hash).toBe("#sortear"));
    await vi.waitFor(() => expect(aLaVista()).toEqual(["lista"]));
  });

  it("otras direcciones (la portada, Mis sorteos) no mueven el momento", async () => {
    modulo = await montarEnLaHoja();
    $("momento-lista-seguir").click();
    history.replaceState(null, "", "#mis-sorteos");
    dispatchEvent(new PopStateEvent("popstate", { state: null }));
    expect(aLaVista()).toEqual(["mesa"]);
  });

  it("al recargar, la dirección pide el momento: #lista la hoja, #mesa la mesa, y las de antes (#premios, #listo) la mesa", async () => {
    for (const [hash, se] of [
      ["#lista", "lista"],
      ["#mesa", "mesa"],
      ["#premios", "mesa"],
      ["#listo", "mesa"],
    ] as const) {
      history.replaceState(null, "", `/${hash}`);
      modulo = await montar();
      expect(aLaVista(), hash).toEqual([se]);
      modulo.desmontarMomentos();
      modulo = null;
    }
  });
});

describe("con la lista sellada", () => {
  it("queda en la mesa, sin mover el foco ni anunciar nada", async () => {
    modulo = await montarEnLaHoja();
    const foco = document.activeElement;
    $("sig-aviso").textContent = "";
    estado = { ...estado, sellada: true };
    modulo.refrescarMomentos();
    expect(aLaVista()).toEqual(["mesa"]);
    expect(document.activeElement).toBe(foco);
    expect($("sig-aviso").textContent).toBe("");
  });

  it("al soltar el sello para el sorteo que sigue, se vuelve a la mesa, con el foco y el anuncio una vez", async () => {
    modulo = await montarEnLaHoja();
    estado = { ...estado, sellada: true };
    modulo.refrescarMomentos();
    estado = { ...estado, sellada: false, nombres: 9 };
    $("sig-aviso").textContent = "";
    modulo.refrescarMomentos();
    expect(aLaVista()).toEqual(["mesa"]);
    expect(document.activeElement).toBe($("momento-mesa-t"));
    expect($("sig-aviso").textContent).toBe("Paso 2 de 2. Tu sorteo. 9 personas. Al sellar empieza la espera en grande.");
  });

  it("en la pantalla del mundo el foco va al nombre del juego, que se ve, y no al título que solo oye el lector", async () => {
    modulo = await montarEnLaHoja();
    estado = { ...estado, sellada: true };
    modulo.refrescarMomentos();
    const juego = document.createElement("button");
    juego.className = "mu-ver";
    document.body.append(juego);
    document.body.setAttribute("data-mundo-vivo", "");
    estado = { ...estado, sellada: false, nombres: 9 };
    $("sig-aviso").textContent = "";
    modulo.refrescarMomentos();
    expect(document.activeElement).toBe(juego);
    expect($("sig-aviso").textContent).toContain("9 personas");
    document.body.removeAttribute("data-mundo-vivo");
    juego.remove();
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
    expect(panel.isConnected).toBe(true);
    expect(panel.closest("[hidden]")).toBeNull();
    expect(modulo.momentoActual()).toBeNull();
    panel.remove();
    await esperar();
    expect(aLaVista()).toEqual(["mesa"]);
  });

  it("con el registro de equipos a la vista, también, y el foco que estaba en él no se pierde", async () => {
    estado = { ...estado, nombres: 1 };
    modulo = await montar();
    const panel = document.createElement("section");
    panel.id = "equipos-panel";
    panel.hidden = true;
    const dentro = document.createElement("button");
    dentro.type = "button";
    panel.append(dentro);
    $("lista-cab").before(panel);
    await esperar();
    expect(aLaVista()).toEqual(["lista"]);
    panel.hidden = false;
    dentro.focus();
    await esperar();
    expect(document.querySelector("section.momento")).toBeNull();
    expect(document.activeElement).toBe(dentro);
    panel.hidden = true;
    $("btn-freeze").focus();
    await esperar();
    expect(aLaVista()).toEqual(["lista"]);
    expect(document.activeElement).toBe($("momento-lista-t"));
  });

  it("Turnos y Amigo secreto ya son de la mesa: no vuelven a la ficha de siempre, y el premio pasa a ser el nombre", async () => {
    modulo = await montar();
    $("modo-botones").dataset.modo = "turnos";
    $("turnos-opcion").dispatchEvent(new CustomEvent("tinkazo:modo"));
    expect(aLaVista()).toEqual(["mesa"]);
    expect($("momento-mesa").dataset.modo).toBe("turnos");
    expect($<HTMLInputElement>("prize").placeholder).toBe("Nombre");
    $("modo-botones").dataset.modo = "sorteo";
    $("turnos-opcion").dispatchEvent(new CustomEvent("tinkazo:modo"));
    expect($<HTMLInputElement>("prize").placeholder).toBe(T.es.prizePh);
    const css = leer("src/ficha.css");
    expect(css).toContain('#momento-mesa:not([data-modo="sorteo"]) :is(.momento-filas-cab, .momento-filas, .momento-filas-ops, .momento-sacado) { display: none !important; }');
    expect(css).toContain('#momento-mesa:not([data-modo="sorteo"]) .premio-fila[hidden] { display: flex !important; }');
  });

  it("la pestaña de Turnos lleva su propio dibujo de un orden, y Qué hace sigue: con el dedo no hay otra forma de leer la ayuda", async () => {
    modulo = await montar();
    expect($("btn-turnos").dataset.ico).toBe("orden");
    // La fila de Qué hace la muestra turnos.ts con Turnos o Amigo secreto elegido: la mesa no la esconde.
    expect($("modo-ayuda-fila").classList.contains("momento-sin-ayuda")).toBe(false);
    expect(leer("src/ficha.css")).not.toContain("momento-sin-ayuda");
    $("modo-ayuda-fila").hidden = false;
    modulo.irAlMomento("lista");
    expect(palabrasALaVista($("momento-lista")).join(" ")).toContain("Qué hace");
    expect(leer("src/iconos-mesa.css")).toContain('[data-ico="orden"] {');
    modulo.desmontarMomentos();
    modulo = null;
    expect($("btn-turnos").dataset.ico).toBe("turnos");
  });

  it("Privacidad del Amigo secreto va en la mesa, plegado como siempre", async () => {
    modulo = await montar();
    expect($("momento-mesa").contains($("amigo-privacidad-fila"))).toBe(true);
    expect($("amigo-privacidad-fila").contains($("btn-amigo-privacidad"))).toBe(true);
  });
});

describe("llevar a la mesa", () => {
  it("desde la hoja llega a la tecla, con el foco en su título", async () => {
    modulo = await montarEnLaHoja();
    expect(modulo.llevarATodoListo()).toBe(true);
    expect(aLaVista()).toEqual(["mesa"]);
    expect(document.activeElement).toBe($("momento-mesa-t"));
  });

  it("sin dos nombres se queda en la hoja y dice que la tecla no está", async () => {
    estado = { ...estado, nombres: 1 };
    modulo = await montar();
    expect(modulo.llevarATodoListo({ confirmar: true })).toBe(false);
    expect(aLaVista()).toEqual(["lista"]);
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
 * Las palabras que se leen, sin contar los nombres (el cuadro, sus columnas y la hoja plegada), lo que se escribe ni lo que no se
 * ve: lo escondido, lo que es solo para el lector de pantalla, un menú cerrado y lo que la hoja de estilos esconde en el
 * celular o en la compu (la hoja plegada y el título del modo, que el medidor cuenta en su pantalla).
 */
function palabrasALaVista(raiz: HTMLElement): string[] {
  const fuera = "textarea, input, #ta-columnas, #names, #stand-sala, .mesa-plegada-nombres, .sr-only, .momento-titulo-lector, [aria-hidden='true']";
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
}

describe("la hoja, ¿Quiénes participan?", () => {
  const seVe = (id: string): boolean => $(id).closest("[hidden]") === null && $(id).closest("dialog:not([open])") === null;

  it("sin nombres, la principal es Pegar lista, pegada abajo; al lado van Luma o archivo y Probar con un ejemplo", async () => {
    estado = { ...estado, nombres: 0 };
    modulo = await montar();
    expect(seVe("btn-pegar")).toBe(true);
    expect($("btn-pegar").parentElement?.classList.contains("momento-accion")).toBe(true);
    expect(seVe("momento-lista-seguir")).toBe(false);
    expect(seVe("momento-subir")).toBe(true);
    expect($("momento-subir").textContent).toBe("Luma o archivo");
    expect($("btn-ensayo").textContent).toBe("Probar con un ejemplo");
    expect(seVe("momento-agregar")).toBe(false);
    expect(seVe("btn-mas-formas")).toBe(false);
    // La cabecera de siempre de la lista no está: el título dice cuántas, con Mostrar al lado.
    expect(seVe("lista-cab")).toBe(false);
  });

  it("con la lista vacía, Luma o archivo abre el menú con Un archivo y Luma, y Un archivo usa el archivo de siempre", async () => {
    estado = { ...estado, nombres: 0, premios: 1 };
    modulo = await montar();
    const pedido = vi.fn((e: Event) => e.preventDefault());
    $("csv").addEventListener("click", pedido);
    $("momento-subir").click();
    const menu = $("momento-agregar-menu");
    expect(menu.hasAttribute("open")).toBe(true);
    expect($("momento-subir").getAttribute("aria-expanded")).toBe("true");
    // El título es el del botón que lo abrió, y Pegar no está: con la lista vacía, Pegar lista ya es la tecla.
    expect($("momento-agregar-t").textContent).toBe("Luma o archivo");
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

  it("con nombres, Traer más; Pegar lista, Con QR y Participaciones pasan al menú", async () => {
    modulo = await montarEnLaHoja();
    expect(seVe("btn-pegar")).toBe(false);
    expect(seVe("momento-subir")).toBe(false);
    expect(seVe("momento-agregar")).toBe(true);
    expect($("momento-agregar").textContent).toBe("Traer más");
    // Participaciones va en el menú: su botón de siempre queda en el cuadro de Opciones, escondido.
    expect(seVe("btn-varias")).toBe(false);
    expect(seVe("momento-qr")).toBe(false);
    // Una sola acción de color a la vista.
    const deColor = [...$("momento-lista").querySelectorAll<HTMLElement>(".primary")].filter((b) => b.closest("[hidden]") === null);
    expect(deColor.map((b) => b.id)).toEqual(["momento-lista-seguir"]);
    // Mostrar, junto al título: la lista en grande de siempre, con el nombre que empieza con la palabra que se ve.
    expect($("momento-mostrar").textContent).toBe("Mostrar");
    expect($("momento-mostrar").getAttribute("aria-label")).toBe("Mostrar la lista en grande");
    expect($("momento-mostrar").dataset.ico).toBe("sala");
  });

  it("Traer más abre un solo menú centrado con Pegar, Un archivo, Luma, Con QR y Participaciones, en 25 palabras", async () => {
    modulo = await montarEnLaHoja();
    comoLaLista(10);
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
    expect($("momento-agregar-t").textContent).toBe("Traer más");
    expect(document.activeElement).toBe($("momento-agregar-pegar"));
    const formas = [...menu.querySelectorAll<HTMLElement>(".momento-menu-ops > button")].filter((b) => !b.hidden);
    expect(formas.map((b) => b.querySelector("b")?.textContent)).toEqual(["Pegar", "Un archivo", "Luma", "Con QR", "Participaciones"]);
    // Lo que explica cada una se lee en su línea chica: en el celular no hay ayuda al pasar el mouse.
    expect(formas.map((b) => b.querySelector("small")?.textContent)).toEqual(["De WhatsApp", "Excel, CSV o texto", "Los inscritos", "", "Cuántas veces está cada uno"]);
    const palabras = palabrasALaVista(menu);
    expect(palabras.length, palabras.join(" ")).toBeLessThanOrEqual(25);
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
    modulo = await montarEnLaHoja();
    $("momento-agregar").click();
    const menu = $("momento-agregar-menu");
    menu.getBoundingClientRect = () => ({ left: 10, right: 300, top: 100, bottom: 400, x: 10, y: 100, width: 290, height: 300, toJSON: () => ({}) });
    menu.dispatchEvent(new MouseEvent("click", { bubbles: true, clientX: 15, clientY: 120 }));
    expect(menu.hasAttribute("open")).toBe(true);
    menu.dispatchEvent(new MouseEvent("click", { bubbles: true, clientX: 350, clientY: 50 }));
    expect(menu.hasAttribute("open")).toBe(false);
  });

  it("Agregar más lleva su propio ícono, no el más de Agregar un nombre", async () => {
    modulo = await montarEnLaHoja();
    expect($("momento-agregar").dataset.ico).toBe("lista");
    expect($("btn-otro-nombre").dataset.ico).not.toBe($("momento-agregar").dataset.ico);
  });

  it("Escape cierra el menú", async () => {
    modulo = await montarEnLaHoja();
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

  it("al ir a la mesa, el menú no queda abierto", async () => {
    modulo = await montarEnLaHoja();
    $("momento-agregar").click();
    modulo.irAlMomento("mesa");
    expect($("momento-agregar-menu").hasAttribute("open")).toBe(false);
  });

  it("Escribir otro es un renglón con texto al final de la hoja: no flota sobre el cuadro", async () => {
    modulo = await montar();
    const otro = $("btn-otro-nombre");
    expect(otro.textContent).toBe("Escribir otro");
    expect(otro.getAttribute("aria-label")).toBe("Escribir otro nombre");
    expect(otro.closest(".cuadro")).toBeNull();
    expect(otro.previousElementSibling?.classList.contains("cuadro")).toBe(true);
    expect(leer("src/ficha.css")).toMatch(/\.ficha-hoja\[data-momento\] #btn-otro-nombre \{\s*position: static;/);
  });

  it("en la hoja no están el premio, cuántos ganan, el logo, las bases ni la red, y el stand y los celulares van en Con QR", async () => {
    modulo = await montar();
    const lista = $("momento-lista");
    for (const id of ["prize", "nw", "logo-poner", "btn-rules-pre", "btn-red"]) expect(lista.contains($(id)), id).toBe(false);
    for (const id of ["btn-stand", "btn-interactivos", "btn-mas-formas"]) expect(seVe(id), id).toBe(false);
    for (const id of ["momento-qr-menu-stand", "momento-qr-menu-celulares"]) expect($("momento-qr-menu").contains($(id)), id).toBe(true);
  });

  it("la hoja y la mesa se leen en 22 palabras como mucho, sin nombres y con nombres", async () => {
    estado = { ...estado, nombres: 0 };
    modulo = await montar();
    comoLaLista(0);
    modulo.refrescarMomentos();
    const vacia = palabrasALaVista($("momento-lista"));
    expect(vacia.length, vacia.join(" ")).toBeLessThanOrEqual(22);
    estado = { ...estado, nombres: 10 };
    comoLaLista(10);
    modulo.irAlMomento("lista");
    const llena = palabrasALaVista($("momento-lista"));
    expect(llena.length, llena.join(" ")).toBeLessThanOrEqual(22);
    expect(llena.join(" ")).toContain("Escribir otro");
    expect(llena.join(" ")).toContain("Seguir con 10 personas");
    modulo.irAlMomento("mesa");
    const mesa = palabrasALaVista($("momento-mesa"));
    expect(mesa.length, mesa.join(" ")).toBeLessThanOrEqual(22);
  });

  it("Escribir otro lleva su palabra siempre, también en la compu solo con mouse: un más solo no dice qué suma", async () => {
    expect([...leer("src/ficha.css").matchAll(/^.*#btn-otro-nombre[^{\n]*\{[^}]*font-size: 0.*$/gm)]).toHaveLength(0);
    // Nada de la mesa depende de tener mouse para leerse.
    expect(consultasDeMomentos((c) => c.includes("hover")).join("\n")).not.toMatch(/font-size: 0|display: none/);
    modulo = await montar();
    expect($("btn-otro-nombre").getAttribute("aria-label")).toBe("Escribir otro nombre");
    expect($("btn-otro-nombre").dataset.ico).toBe("mas");
  });

  it("antes de sellar, la vitrina dice el juego y la tecla lleva el juego y el modo en su descripción", async () => {
    await preparar();
    $("ficha-escena").dataset.juego = "race";
    $("btn-freeze").dataset.modo = "Modo prueba";
    modulo = await import("./momentos");
    modulo.montarMomentos({ leer: () => estado });
    const linea = $("mesa-juego-modo");
    expect($("momento-mesa").contains(linea)).toBe(true);
    expect(linea.hidden).toBe(false);
    // A la vista no se repite: el juego lo dice la vitrina y el modo, su ficha.
    expect(linea.classList.contains("sr-only")).toBe(true);
    expect(linea.textContent).toBe("Juego: Carrera de llamas. Modo: Prueba.");
    expect(document.querySelector(".mesa-vitrina-nombre")?.textContent).toBe("Carrera de llamas");
    expect(($("btn-freeze").getAttribute("aria-describedby") ?? "").split(" ")).toContain("mesa-juego-modo");
    const mesa = palabrasALaVista($("momento-mesa"));
    expect(mesa.length, mesa.join(" ")).toBeLessThanOrEqual(22);
    // Cambia el juego: la línea lo sigue.
    $("ficha-escena").dataset.juego = "wheel";
    await Promise.resolve();
    expect(linea.textContent).toBe("Juego: Ruleta. Modo: Prueba.");
    expect(document.querySelector(".mesa-vitrina-nombre")?.textContent).toBe("Ruleta");
    // En Amigo secreto no se juega nada, y sin modo (el ensayo) no se dice ninguno: no queda nada.
    $("ficha-escena").dataset.juego = "amigo";
    delete $("btn-freeze").dataset.modo;
    await Promise.resolve();
    expect(linea.hidden).toBe(true);
    // Al desarmar, la tecla vuelve a su descripción de siempre.
    modulo.desmontarMomentos();
    modulo = null;
    expect($("btn-freeze").getAttribute("aria-describedby")).toBe("sellar-resumen");
    expect(document.getElementById("mesa-juego-modo")).toBeNull();
  });

  it("al desarmar, la tecla conserva el id que otro código le sumó mientras la mesa estaba armada", async () => {
    modulo = await montar();
    const tecla = $("btn-freeze");
    tecla.setAttribute("aria-describedby", `${tecla.getAttribute("aria-describedby") ?? ""} aviso-ajeno`);
    modulo.desmontarMomentos();
    modulo = null;
    expect(tecla.getAttribute("aria-describedby")).toBe("sellar-resumen aviso-ajeno");
  });

  it("al desarmar, una tecla que no tenía descripción queda sin el atributo, nunca con uno vacío", async () => {
    await preparar();
    $("btn-freeze").removeAttribute("aria-describedby");
    modulo = await import("./momentos");
    modulo.montarMomentos({ leer: () => estado });
    expect(($("btn-freeze").getAttribute("aria-describedby") ?? "").split(" ")).toEqual(expect.arrayContaining(["momento-premios-freno", "mesa-juego-modo"]));
    modulo.desmontarMomentos();
    modulo = null;
    expect($("btn-freeze").hasAttribute("aria-describedby")).toBe(false);
  });

  it("el modo de la mesa: Prueba si la tecla lo dice, Oficial con la red oficial, y nada en lo demás", async () => {
    const { modoDeLaMesa } = await import("./juego-y-modo");
    const tecla = document.createElement("button");
    expect(modoDeLaMesa(tecla, true)).toBe("modeOfficial");
    expect(modoDeLaMesa(tecla, false)).toBeNull();
    tecla.dataset.modo = "Modo prueba";
    expect(modoDeLaMesa(tecla, false)).toBe("modeTest");
    expect(T.es.modeOfficial).toBe("Oficial");
    expect(T.en.modeOfficial).toBe("Live");
  });

  it("las frases del resumen que se fue no quedan en el diccionario", () => {
    for (const clave of ["momTecla", "momTeclaUno", "momListo", "momResumenPremios", "momResumenPremio", "momResumenIguales", "momResumenSinNombre", "momResumenSinNombreUno", "momLugarCorto"]) {
      expect(clave in T.es, clave).toBe(false);
      expect(clave in T.en, clave).toBe(false);
    }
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

describe("lo que acompaña a la mesa", () => {
  it("main.ts la monta con la ficha ya armada, y las direcciones de los momentos son la herramienta", () => {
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

  it("una sola cuenta de pasos: antes de sellar el indicador de cuatro no está", () => {
    expect(leer("src/ficha.css")).toContain('body[data-vista="app"]:not([data-paso="3"]):not([data-paso="4"]):has(#sec-participants .ficha-hoja[data-momento]) #pasos { display: none !important; }');
  });

  it("en el celular la acción de la hoja queda pegada abajo, salvo con menos de 481 px de alto", () => {
    const css = leer("src/ficha.css");
    expect(css).toMatch(/@media \(min-height: 481px\) \{[^}]*\.momento-accion \{ position: sticky; bottom: 0;/);
  });

  it("cada momento tiene un solo título: Tu sorteo y Participantes no se repiten arriba", () => {
    expect(leer("src/ficha.css")).toMatch(/:has\(#sec-participants \.ficha-hoja\[data-momento\]\) :is\(\.appbar-t > h2\.tab-nuevo, #sec-participants > \.head\) \{ display: none !important; \}/);
  });

  it("los textos nuevos están en los dos idiomas y siguen la forma de escribir de la casa", () => {
    const claves = ["momMesa", "momSeguirCon", "momEscribirOtro", "momEscribirOtroAria", "momGanaUno", "momGanaN", "momGrupoPremio", "momSacarPremioAria", "momOrdenar", "momOrdenarAyuda", "momSubirAria", "momBajarAria", "momNombrePh", "momProbarEjemplo", "momMasPremio", "momOtroPremio", "momConQr", "momConQrT", "momNoSeGuarda", "momAbierto", "momEquiposCupon", "momPartL", "momModoT", "momModoOfL", "momModoPrL", "momTeQuedan", "momQueda1", "momUsa2", "momModoVuelve", "momBasesDe", "momBasesSin", "momVerTodo", "momMandar", "momCopiar", "momTeclaTurnos", "momTeclaEquipos", "momTeclaAmigos", "momTeclaDelMes", "momTeclaOtraRed", "momSinSorteos", "momYaPodes", "momPruebaDato"];
    for (const l of ["es", "en"] as const) {
      for (const clave of claves) {
        const texto = T[l][clave];
        expect(typeof texto, `${l}.${clave}`).toBe("string");
        expect(texto as string, `${l}.${clave}`).not.toMatch(/[;«»·—–→]/);
        if (l === "en") expect(texto as string, `${l}.${clave}`).toMatch(/^[\x20-\x7e]+$/);
      }
      // El nombre para el lector empieza con la palabra que se ve.
      expect(T[l].momEscribirOtroAria as string).toMatch(new RegExp(`^${T[l].momEscribirOtro as string}\\b`));
    }
  });

  it("los dibujos que suma la mesa no los baja la portada: van en una hoja que llega con la herramienta", () => {
    const comun = leer("src/iconos.css");
    const mesa = leer("src/iconos-mesa.css");
    for (const n of ["sala", "ordenar", "arriba", "abajo", "orden", "derecha", "qr", "prueba", "cuenta", "idioma", "edificio", "billete", "mezclar"]) {
      expect(comun, n).not.toContain(`[data-ico="${n}"]`);
      expect(mesa, n).toContain(`[data-ico="${n}"] {`);
    }
    expect(leer("src/herramienta-estilos.ts")).toContain('import "./iconos-mesa.css";');
    expect(leer("src/main.ts")).not.toContain("iconos-mesa.css");
  });

  it("cada dibujo que pone la mesa tiene su dibujo en la familia de íconos", () => {
    const iconos = leer("src/iconos.css") + leer("src/iconos-mesa.css");
    const dibujados = new Set([...iconos.matchAll(/\[data-ico="([\w-]+)"\]/g)].map((m) => m[1]));
    for (const archivo of ["src/ui/momentos/momentos.ts", "src/ui/momentos/premios-filas.ts", "src/ui/momentos/fichas.ts", "src/ui/momentos/ventana-bases.ts"]) {
      const codigo = leer(archivo);
      const usados = [...codigo.matchAll(/dataset\.ico = "([a-z]+)"/g), ...codigo.matchAll(/boton\("[^"]*", "[^"]*", "[^"]*", "([a-z]+)"\)/g), ...codigo.matchAll(/\bico: "([a-z]+)"/g), ...codigo.matchAll(/boton\("[^"]*", "[^"]*", "[^"]*", "([a-z]+)", "[^"]*"\)/g)].map((m) => m[1]);
      expect(usados.length, archivo).toBeGreaterThan(0);
      for (const u of usados) expect(dibujados.has(u), `${archivo}: ${u}`).toBe(true);
    }
  });
});

/** El cuerpo de cada `@media` de la parte de los momentos de ficha.css cuya consulta cumple `pide`, con sus llaves contadas. */
function consultasDeMomentos(pide: (consulta: string) => boolean): string[] {
  const css = leer("src/ficha.css");
  const seccion = css.slice(css.indexOf("la mesa por momentos (#626) */"));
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

describe("Opciones y la cabecera", () => {
  it("Participaciones queda en el cuadro de Opciones con su forma de siempre, y su renglón en Traer más lo toca", async () => {
    await preparar();
    const toque = vi.fn();
    $("btn-varias").addEventListener("click", toque);
    $("btn-varias").hidden = false;
    modulo = await import("./momentos");
    modulo.montarMomentos({ leer: () => estado });
    modulo.irAlMomento("lista");
    expect($("btn-varias").classList.contains("cuadro-op")).toBe(true);
    expect($("btn-varias").dataset.ico).toBe("veces");
    $("momento-agregar").click();
    $("momento-agregar-varias").click();
    expect(toque).toHaveBeenCalledTimes(1);
    expect($("momento-agregar-menu").hasAttribute("open")).toBe(false);
  });

  it("Opciones no está: el logo y las bases son fichas a la vista, y Bases se abre, se cierra con Escape y devuelve el foco", async () => {
    await preparar();
    $("rules-pre-row").style.display = "";
    modulo = await import("./momentos");
    modulo.montarMomentos({ leer: () => estado });
    modulo.irAlMomento("mesa");
    expect($("mas-opciones").hidden).toBe(true);
    expect(document.getElementById("momento-opciones")).toBeNull();
    expect($("mesa-ficha-logo").textContent).toBe("Logo");
    const abrir = $("mesa-ficha-bases");
    expect(abrir.textContent).toBe("Bases");
    expect(abrir.getAttribute("aria-haspopup")).toBe("dialog");
    abrir.focus();
    abrir.click();
    const menu = $("mesa-bases");
    expect(menu.hasAttribute("open")).toBe(true);
    expect(abrir.getAttribute("aria-expanded")).toBe("true");
    expect(document.activeElement).toBe($("mesa-bases-mandar"));
    $("mesa-bases-mandar").dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    expect(menu.hasAttribute("open")).toBe(false);
    expect(abrir.getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(abrir);
  });

  it("la ficha Logo toca el cuadro de siempre, y lleva su nombre para el lector", async () => {
    await preparar();
    const logo = vi.fn();
    $("logo-poner").addEventListener("click", logo);
    modulo = await import("./momentos");
    modulo.montarMomentos({ leer: () => estado });
    modulo.irAlMomento("mesa");
    expect($("mesa-ficha-logo").getAttribute("aria-label")).toBe($("logo-poner").getAttribute("aria-label"));
    $("mesa-ficha-logo").click();
    expect(logo).toHaveBeenCalledTimes(1);
  });

  it("la cabecera: en el celular Sortear no está dentro de la herramienta, y Más trae el idioma con palabras antes de Para empresas", async () => {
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

});

describe("parte 7: nada de lo que había se pierde", () => {
  const seVe = (id: string): boolean => $(id).closest("[hidden]") === null && $(id).closest("dialog:not([open])") === null;
  const esperar = (): Promise<void> => new Promise((r) => setTimeout(r, 0));
  const aTodoListo = (): void => {
    modulo?.irAlMomento("mesa");
  };

  it.each([
    ["ensayo", "1"],
    ["stand", "1"],
    ["paso", "3"],
    ["paso", "4"],
  ])("no ofrece Jugar en celulares en la ficha ni en Con QR con data-%s=%s", async (atributo, valor) => {
    estado = { ...estado, nombres: 0 };
    modulo = await montar();
    const estilos = document.createElement("style");
    estilos.textContent = leer("src/styles.css");
    document.head.append(estilos);
    try {
      expect(getComputedStyle($("btn-interactivos")).display).not.toBe("none");
      document.body.dataset[atributo] = valor;
      $("momento-qr").click();
      expect.soft(getComputedStyle($("btn-interactivos")).display).toBe("none");
      expect.soft(seVe("momento-qr-menu-celulares")).toBe(false);
    } finally {
      delete document.body.dataset[atributo];
      estilos.remove();
    }
  });

  it("Rondas de stand y Jugar en celulares están en Con QR, a la vista con la lista vacía y en Traer más con nombres, y tocan los de siempre", async () => {
    estado = { ...estado, nombres: 0, premios: 1 };
    await preparar();
    const stand = vi.fn();
    const celulares = vi.fn();
    $("btn-stand").addEventListener("click", stand);
    $("btn-interactivos").addEventListener("click", celulares);
    modulo = await import("./momentos");
    modulo.montarMomentos({ leer: () => estado });
    expect(seVe("momento-qr")).toBe(true);
    $("momento-qr").click();
    expect($("momento-qr-menu-t").textContent).toBe("¿Cómo se suman?");
    // Las dos dicen que el resultado no se guarda, y para quién son se lee en su línea, no solo al pasar el mouse.
    for (const [id, titulo, linea] of [["momento-qr-menu-stand", "Rondas de stand", T.es.momStandL], ["momento-qr-menu-celulares", "Jugar en celulares", T.es.momCelularesL]] as const) {
      expect(seVe(id)).toBe(true);
      expect($(id).querySelector("b")?.textContent).toBe(titulo);
      expect($(id).querySelector(".momento-op-dato")?.textContent).toBe("");
      expect($($(id).getAttribute("aria-describedby") ?? "").textContent, id).toBe("Resultados sin guardar");
      expect($(id).querySelector<HTMLElement>("small")?.hidden).toBe(false);
      expect($(id).querySelector("small")?.textContent).toBe(linea);
    }
    $("momento-qr-menu-stand").click();
    expect(stand).toHaveBeenCalledTimes(1);
    expect($("momento-qr-menu").hasAttribute("open")).toBe(false);
    estado = { ...estado, nombres: 10 };
    modulo.refrescarMomentos();
    $("momento-agregar").click();
    for (const [id, linea] of [["momento-agregar-pegar", T.es.momOpPegarL], ["momento-agregar-subir", T.es.momOpArchivoL]] as const) {
      expect($(id).querySelector<HTMLElement>("small")?.hidden, id).toBe(false);
      expect($(id).querySelector("small")?.textContent, id).toBe(linea);
    }
    $("momento-agregar-qr").click();
    expect($("momento-agregar-menu").hasAttribute("open")).toBe(false);
    $("momento-qr-menu-celulares").click();
    expect(celulares).toHaveBeenCalledTimes(1);
  });

  it("Bases: Mandar y Copiar tocan los de siempre, y lo que dicen al usarlos queda en la ventana mientras la mesa está armada", async () => {
    await preparar();
    const toques: string[] = [];
    for (const id of ["btn-rules-pre", "btn-rules-pre-copiar"]) $(id).addEventListener("click", () => toques.push(id));
    $("rules-pre-row").style.display = "";
    modulo = await import("./momentos");
    modulo.montarMomentos({ leer: () => estado });
    aTodoListo();
    $("mesa-ficha-bases").click();
    expect(document.querySelector(".mesa-bases-linea")?.textContent).toBe("Sorteo entre 10 personas. Gana 1.");
    $("mesa-bases-mandar").click();
    $("mesa-bases-copiar").click();
    expect(toques).toEqual(["btn-rules-pre", "btn-rules-pre-copiar"]);
    expect($("mesa-bases").contains($("rules-pre-text"))).toBe(true);
    $("mesa-bases-cerrar").click();
    // Sin bases que mandar, la ficha no está. Revisar la red sigue en la página, para las pruebas.
    $("rules-pre-row").style.display = "none";
    modulo.refrescarMomentos();
    expect($("mesa-ficha-bases").hidden).toBe(true);
    expect($("btn-red").closest("[hidden]")).toBe($("mas-opciones"));
    modulo.desmontarMomentos();
    modulo = null;
    for (const id of ["bases-pegar", "rules-pre-text"]) expect($("mas-opciones").contains($(id)), id).toBe(true);
  });

  it("Bases nombra los premios del 1 para abajo, con la pantalla del mundo y sin ella", async () => {
    for (const [mundo, dice] of [["", "Sorteo de Bici, Termo entre 10 personas. Ganan 2."], ["1", "Sorteo de Bici, Termo entre 10 personas. Ganan 2."]] as const) {
      await preparar();
      $("rules-pre-row").style.display = "";
      document.body.dataset.mundo = mundo;
      modulo = await import("./momentos");
      modulo.montarMomentos({ leer: () => estado });
      aTodoListo();
      const escribir = (id: string, v: string): void => {
        const f = $<HTMLInputElement>(id);
        f.value = v;
        f.dispatchEvent(new Event("input", { bubbles: true }));
      };
      escribir("momento-premio-1", "Bici");
      $("momento-otro-premio").click();
      escribir("momento-premio-2", "Termo");
      modulo.refrescarMomentos();
      $("mesa-ficha-bases").click();
      expect(document.querySelector(".mesa-bases-linea")?.textContent, mundo).toBe(dice);
      modulo.desmontarMomentos();
      modulo = null;
      delete document.body.dataset.mundo;
    }
  });

  it("Equipos con cupón, en Con QR, abre el registro a la vista: la ficha es la de siempre y el foco va al título del registro", async () => {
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
    modulo.irAlMomento("lista");
    $("momento-agregar").click();
    $("momento-agregar-qr").click();
    expect($("momento-qr-menu-equipos").querySelector(".momento-op-dato")?.textContent).toBe("Abierto");
    $("momento-qr-menu-equipos").click();
    await esperar();
    expect(document.querySelector("section.momento")).toBeNull();
    expect(panel.closest("[hidden]")).toBeNull();
    expect(document.activeElement).toBe(titulo);
  });

  it("al cerrar el registro de equipos con el foco en Más formas, el foco va a Traer más, que se ve", async () => {
    modulo = await montarEnLaHoja();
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

  it("Prueba u Oficial se dice una vez, en su ficha: con la mesa armada la marca no está en la cabecera ni en la tecla, salvo que algo esté mal", () => {
    const css = leer("src/ficha.css");
    expect(css).toContain('body[data-ficha="momentos"][data-vista="app"][data-tab="nuevo"]:has(#sec-participants .ficha-hoja[data-momento]) header .auth > button.netbadge:not(.bad) { display: none; }');
    expect(css).toContain(".ficha-hoja[data-momento] #btn-freeze[data-modo]::after { content: none !important; }");
  });

  it("los textos nuevos están en los dos idiomas y siguen la forma de escribir de la casa", () => {
    for (const l of ["es", "en"] as const) {
      for (const clave of ["momStandL", "momCelularesL", "momEquiposL", "momMostrarAria"]) {
        const texto = T[l][clave];
        expect(typeof texto, `${l}.${clave}`).toBe("string");
        expect(texto as string, `${l}.${clave}`).not.toMatch(/[;«»·—–]/);
        if (l === "en") expect(texto as string, `${l}.${clave}`).toMatch(/^[\x20-\x7e]+$/);
      }
      expect(T[l].momMostrarAria as string).toMatch(new RegExp(`^${T[l].momMostrar as string}\\b`));
    }
  });
});

describe("la pregunta por la coma, desde la mesa del celular (#593)", () => {
  it("Seguir no deja pasar a la mesa con algo por responder: la pregunta queda a la vista, y al responder se sigue", async () => {
    modulo = await montar();
    const ta = $("ta") as HTMLTextAreaElement;
    ta.value = "Ana, Beto, Carla\nDani\nEva";
    ta.dispatchEvent(new Event("input", { bubbles: true }));
    modulo.refrescarMomentos();
    $("momento-lista-seguir").click();
    expect(aLaVista()).toEqual(["lista"]);
    ta.value = "Ana\nBeto\nCarla\nDani\nEva";
    ta.dispatchEvent(new Event("input", { bubbles: true }));
    $("momento-lista-seguir").click();
    expect(aLaVista()).toEqual(["mesa"]);
  });
  it("al tocar Sortear se vuelve a la hoja con la pregunta en el foco, y en la pantalla del mundo no", async () => {
    modulo = await montar();
    const { PREGUNTAR_POR_LAS_COMAS } = await import("../pregunta-comas");
    $("lista-cuidado").hidden = false;
    modulo.irAlMomento("mesa");
    expect(aLaVista()).toEqual(["mesa"]);
    document.body.dataset.mundo = "1";
    $("ta").dispatchEvent(new Event(PREGUNTAR_POR_LAS_COMAS));
    delete document.body.dataset.mundo;
    modulo.refrescarMomentos();
    expect(aLaVista()).toEqual(["mesa"]);
    $("ta").dispatchEvent(new Event(PREGUNTAR_POR_LAS_COMAS));
    expect(aLaVista()).toEqual(["lista"]);
    expect(document.activeElement?.id).toBe("lista-cuidado");
  });
});
