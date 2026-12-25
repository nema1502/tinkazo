// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { T } from "../../i18n";
import type { LecturaDeMomentos } from "./momentos";

/**
 * Lo que queda alrededor de los menús de la herramienta por momentos (#626): el foco no se pierde al cerrar lo que abre un
 * renglón (Jugar en celulares, Logo), Deshacer del logo se ve, el ensayo no ofrece lo que esconde, el idioma de Más está solo
 * dentro de la herramienta y volver desde Mis sorteos no manda a la lista. Con el markup de verdad y sin red.
 */
const pagina = readFileSync(join(process.cwd(), "index.html"), "utf8");
const $ = <E extends HTMLElement = HTMLElement>(id: string): E => document.getElementById(id) as E;
/** Los observadores avisan un momento después del cambio en la página. */
const esperar = (): Promise<void> => new Promise((r) => setTimeout(r, 0));
const seVe = (el: Element | null): boolean => !!el && el.isConnected && el.closest("[hidden]") === null;

let estado: LecturaDeMomentos;
let modulo: typeof import("./momentos") | null = null;

async function preparar(): Promise<void> {
  vi.resetModules();
  document.body.innerHTML = new DOMParser().parseFromString(pagina, "text/html").body.innerHTML;
  document.body.dataset.ficha = "momentos";
  (await import("../../i18n")).setLang("es");
}

async function montarYa(): Promise<typeof import("./momentos")> {
  const m = await import("./momentos");
  m.montarMomentos({ leer: () => estado });
  return m;
}

/** Con diez nombres, en el celular, la mesa ya es lo que se ve: se pide igual, como al llegar desde la hoja. */
const aTodoListo = (): void => {
  modulo?.irAlMomento("mesa");
};

/** Arranca en la hoja con la lista ya escrita a mano: con un nombre se monta, y el segundo llega escrito. */
async function enLaHoja(): Promise<typeof import("./momentos")> {
  estado = { ...estado, nombres: 1 };
  const m = await montarYa();
  estado = { ...estado, nombres: 10 };
  m.refrescarMomentos();
  return m;
}

beforeEach(() => {
  estado = { nombres: 10, premios: 3, sellada: false, revelado: false };
  sessionStorage.clear();
  history.replaceState(null, "", "/#sortear");
});

afterEach(() => {
  modulo?.desmontarMomentos();
  modulo = null;
  for (const k of ["ficha", "ensayo", "vista", "tab"]) delete document.body.dataset[k];
  document.body.innerHTML = "";
});

describe("el foco vuelve a algo que se ve", () => {
  it("Jugar en celulares desde Traer más: al cerrar su panel, el foco vuelve a Traer más", async () => {
    await preparar();
    (await import("../../sala/organizador")).initOrganizadorInteractivo({ qr: async () => true });
    modulo = await enLaHoja();
    $("momento-agregar").click();
    $("momento-agregar-qr").click();
    $("momento-qr-menu-celulares").click();
    const cerrar = document.querySelector<HTMLButtonElement>(".ji-panel-cerrar");
    expect(seVe(cerrar)).toBe(true);
    cerrar?.focus();
    cerrar?.click();
    await esperar();
    expect(document.activeElement).toBe($("momento-agregar"));
  });

  it("con la lista vacía, Jugar en celulares desde Con QR: al cerrar su panel, el foco vuelve a Con QR", async () => {
    estado = { ...estado, nombres: 0 };
    await preparar();
    (await import("../../sala/organizador")).initOrganizadorInteractivo({ qr: async () => true });
    modulo = await montarYa();
    $("momento-qr").click();
    $("momento-qr-menu-celulares").click();
    const cerrar = document.querySelector<HTMLButtonElement>(".ji-panel-cerrar");
    cerrar?.focus();
    cerrar?.click();
    await esperar();
    expect(document.activeElement).toBe($("momento-qr"));
  });

  it("un toque en el fondo del panel abierto no le saca el foco: solo se rescata lo que quedó escondido", async () => {
    await preparar();
    (await import("../../sala/organizador")).initOrganizadorInteractivo({ qr: async () => true });
    modulo = await enLaHoja();
    $("momento-agregar").click();
    $("momento-agregar-qr").click();
    $("momento-qr-menu-celulares").click();
    (document.activeElement as HTMLElement | null)?.blur();
    // El panel se vuelve a pintar (un nombre que llega): el foco no salta detrás de él.
    document.querySelector(".ji-cuenta")?.append("1");
    await esperar();
    expect(document.activeElement).toBe(document.body);
  });
});

describe("Deshacer del logo se ve", () => {
  it("al quitar el logo, Deshacer queda a la vista junto a las fichas, con el foco, y tocarlo toca el de siempre", async () => {
    await preparar();
    // Con una marca puesta el cuadro está: sin ella, la página lo trae escondido.
    $("logo-poner").hidden = false;
    $("logo-poner").classList.remove("sin-marca");
    modulo = await montarYa();
    aTodoListo();
    const deSiempre = $<HTMLButtonElement>("logo-poner");
    const toques = vi.fn();
    deSiempre.addEventListener("click", toques);
    // Lo que hace `ofrecerDeshacer` (`../logo-ficha.ts`): la clase y el foco en el cuadro de siempre, que está escondido.
    deSiempre.classList.add("deshacer");
    deSiempre.focus();
    await esperar();
    const visible = $<HTMLButtonElement>("momento-logo-estado");
    expect(seVe(visible)).toBe(true);
    expect(visible.textContent).toBe(T.es.momLogoDeshacer);
    expect(document.activeElement).toBe(visible);
    visible.click();
    expect(toques).toHaveBeenCalledTimes(1);
    // Se terminó el Deshacer (se tocó, o pasaron los segundos): se va, y el foco no queda en la nada.
    deSiempre.classList.remove("deshacer");
    await esperar();
    expect(seVe(visible)).toBe(false);
    expect(document.activeElement).toBe($("mesa-ficha-logo"));
  });

  it("si el logo no se pudo abrir, Reintentar también se ve", async () => {
    await preparar();
    modulo = await montarYa();
    aTodoListo();
    $("logo-poner").classList.add("fallo");
    await esperar();
    expect(seVe($("momento-logo-estado"))).toBe(true);
    expect($("momento-logo-estado").textContent).toBe(T.es.momLogoReintentar);
  });

  it("con la lista sellada y el sorteo en curso no aparece: en ese momento no aparece nada nuevo", async () => {
    await preparar();
    modulo = await montarYa();
    aTodoListo();
    estado = { ...estado, sellada: true };
    modulo.refrescarMomentos();
    $("logo-poner").classList.add("fallo");
    await esperar();
    expect(seVe($("momento-logo-estado"))).toBe(false);
  });

  it("los textos nuevos están en los dos idiomas y siguen la forma de escribir de la casa", () => {
    for (const l of ["es", "en"] as const) {
      for (const clave of ["momLogoDeshacer", "momLogoReintentar"]) {
        const texto = T[l][clave];
        expect(typeof texto, `${l}.${clave}`).toBe("string");
        expect(texto as string, `${l}.${clave}`).not.toMatch(/[;«»·—–]/);
        if (l === "en") expect(texto as string, `${l}.${clave}`).toMatch(/^[\x20-\x7e]+$/);
      }
    }
  });
});

describe("el ensayo no ofrece lo que esconde", () => {
  it("en el ensayo no hay fichas Oficial, Logo ni Bases, y Traer más no ofrece Con QR", async () => {
    await preparar();
    document.body.dataset.ensayo = "1";
    modulo = await montarYa();
    $("momento-agregar").click();
    expect($("momento-agregar-qr").hidden).toBe(true);
    $("momento-agregar-cerrar").click();
    aTodoListo();
    for (const id of ["mesa-ficha-modo", "mesa-ficha-logo", "mesa-ficha-bases"]) expect($(id).hidden, id).toBe(true);
    // Mostrar sí, junto al título de la hoja: es la lista de ejemplo.
    expect($("momento-mostrar").hidden).toBe(false);
  });
});

describe("el idioma de Más", () => {
  it("está solo dentro de la herramienta: en la portada y en Mis sorteos no queda un botón suelto", async () => {
    await preparar();
    document.body.dataset.vista = "portada";
    modulo = await montarYa();
    const idioma = $("momento-idioma");
    expect(idioma.hidden).toBe(true);
    document.body.dataset.vista = "app";
    document.body.dataset.tab = "nuevo";
    await esperar();
    expect(idioma.hidden).toBe(false);
    document.body.dataset.tab = "historial";
    await esperar();
    expect(idioma.hidden).toBe(true);
  });
});

describe("el atrás del navegador y Mis sorteos", () => {
  it("volver de Mis sorteos con el enlace Sortear deja el momento donde estaba", async () => {
    await preparar();
    modulo = await enLaHoja();
    expect(modulo.momentoActual()).toBe("lista");
    $("momento-lista-seguir").click();
    expect(modulo.momentoActual()).toBe("mesa");
    // El enlace a Mis sorteos y, desde ahí, el enlace Sortear: dos entradas nuevas, sin momento guardado.
    history.pushState(null, "", "#mis-sorteos");
    dispatchEvent(new PopStateEvent("popstate", { state: null }));
    history.pushState(null, "", "#sortear");
    dispatchEvent(new PopStateEvent("popstate", { state: null }));
    expect(modulo.momentoActual()).toBe("mesa");
  });

  it("el atrás desde la mesa sigue llevando a la hoja, la entrada de antes del primer Seguir", async () => {
    await preparar();
    modulo = await enLaHoja();
    $("momento-lista-seguir").click();
    expect(modulo.momentoActual()).toBe("mesa");
    history.back();
    await vi.waitFor(() => expect(location.hash).toBe("#sortear"));
    await vi.waitFor(() => expect(modulo?.momentoActual()).toBe("lista"));
  });
});
