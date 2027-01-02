// @vitest-environment jsdom
/** El camino de una empresa de punta a punta, con el creador de verdad: el mapa, las cuatro paradas, el código y la vuelta otro día. */
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CLAVE_DE_LA_SALA } from "../campana/en-curso";
import { comisionDelArmado } from "../campana/crear/costo";
import { HORAS_DEL_COMIENZO, crearArmadorDeEmpresa } from "../campana/crear/de-empresa";
import { CLAVE_DE_GUARDADO } from "../campana/crear/estado";
import { direccionesDeModo, pedidoDeModo } from "../campana/crear/modo";
import { montarCreador, type Creador, type DepsDelCreador } from "../campana/crear/panel";
import { TEXTOS_CAMPANA } from "../campana/textos";
import { TEXTOS_CREAR_CAMPANA } from "../campana/textos-crear";
import type { Destino } from "../ui/logo-editor";
import { logoActual, quitarLogo } from "../logo-guardado";
import { sortearConMiMarca } from "./activa";
import { marcaDelCreador } from "./en-el-creador";
import { crearMapa } from "./mapa";
import { guardarMarca, marcaGuardada } from "./marca";
import { recorrido, viaje } from "./recorrido";
import { EN, ES } from "./textos-camino";

const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", OTRO = PNG.replace("Nk+M9", "Nk+N9");
const h = vi.hoisted(() => ({ lang: "es" as "es" | "en", editor: vi.fn<(d: Destino, imagen?: Blob) => Promise<void>>() }));
/** El editor del logo, de mentira: lo que importa acá es a quién le entrega el logo. */
vi.mock("../ui/logo-editor", () => ({ abrirPara: h.editor }));
vi.mock("../idioma", async (original) => ({ ...(await original<typeof import("../idioma")>()), getLang: () => h.lang }));

const AHORA = Date.UTC(2026, 10, 18, 15, 0);
const palabra = (k: string): string => TEXTOS_CREAR_CAMPANA[h.lang][k] ?? TEXTOS_CAMPANA[h.lang][k] ?? k;
const q = <E extends HTMLElement = HTMLElement>(s: string): E => {
  const e = document.querySelector<E>(s);
  if (!e) throw new Error(`no está ${s}`);
  return e;
};
const texto = (s: string): string => q(s).textContent ?? "";
const clic = (s: string): void => q(s).click();
const escribir = (s: string, v: string): void => {
  q<HTMLInputElement>(s).value = v;
  q(s).dispatchEvent(new Event("input", { bubbles: true }));
};
const como = (): (string | undefined)[] => [...document.querySelectorAll<HTMLElement>("#mapa .mapa-parada")].map((e) => e.dataset.como);
/** Las teclas grandes que se ven ahora mismo. */
const teclas = (): string[] => [...document.querySelectorAll<HTMLElement>(".mapa-tecla, .primary")].filter((e) => !e.closest("[hidden]")).map((e) => e.textContent ?? "");

let montados: Creador[] = [];
let activadas: string[] = [];
let ahora = AHORA;
let idas: string[] = [];

/** Abre la página. `recarga`: la misma pestaña, con lo que decía su historial. */
function entrar(consulta = "", mas: Partial<DepsDelCreador> = {}, recarga = false): ReturnType<typeof recorrido> {
  if (!recarga) history.replaceState(null, "");
  for (const c of montados.splice(0)) c.desmontar();
  document.body.innerHTML = '<main><div id="ccp"></div></main><footer><a href="mailto:hola@tinkazo.app?subject=Hola%20Tinkazo" data-i="navEscribinos">Escribinos: hola@tinkazo.app</a></footer>';
  const deps: DepsDelCreador = {
    tx: palabra, dic: (l, k) => TEXTOS_CREAR_CAMPANA[l][k] ?? k, idioma: () => h.lang, ahora: () => ahora, zona: "America/La_Paz", almacen: localStorage, demo: false, sufijo: () => "k3f9", consulta,
    achicar: async () => ({ tipo: "image/png", datos: "AAAA" }), leerArchivo: async () => "", validar: async () => ({ ok: true }) as never, descargar: () => undefined, compartir: null, costo: () => null,
    activar: (t) => { activadas.push(t); return true; }, comision: comisionDelArmado({ precio: 69_900_000n }), envio: 1.99, modo: { nueva: "personas-dolares", archivoConDolares: true },
    origen: location.origin, tema: null, cuadro: (f) => f(), esperar: (f) => { f(); return () => undefined; }, escala: () => () => undefined, ...mas,
  };
  return recorrido({ raiz: q("#ccp"), deps, montar: (raiz, d) => { const c = montarCreador(raiz, d); montados.push(c); return c; } });
}
const sala = (fase: string): void => localStorage.setItem(CLAVE_DE_LA_SALA, JSON.stringify({ mainnet: { sala: { evento: "cafe-ana", vence: Date.now() + 3_600_000 }, fase } }));

beforeEach(() => {
  quitarLogo();
  localStorage.clear();
  sessionStorage.clear();
  h.lang = "es";
  h.editor.mockReset().mockImplementation(async (d) => {
    d.listo({ t: "image/png", b: OTRO }, null);
    d.cerrado?.();
  });
  ahora = AHORA;
  activadas = [];
  idas = [];
  vi.spyOn(viaje, "reemplazar").mockImplementation((a) => void idas.push(a));
  vi.spyOn(viaje, "ir").mockImplementation((a) => void idas.push(a));
  HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) { this.open = true; };
  HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) { this.open = false; };
});
afterEach(() => {
  for (const c of montados.splice(0)) c.desmontar();
  document.body.innerHTML = "";
  vi.useRealTimers();
  vi.restoreAllMocks();
});

/** Las tres primeras paradas, tocando lo mínimo. */
function hacerlo(): void {
  clic("#mapa-tecla");
  escribir("#ccp-nombre", "Café Ana");
  clic("#ccp-seguir");
  clic("#ccp-monto-40");
  clic("#ccp-seguir");
  clic("#ccp-manana");
  escribir("#ccp-lugar", "Feria del barrio");
}

describe("la empresa que organiza con su cuenta de Tinkazo y el premio en mano", () => {
  const conSuCuenta: Partial<DepsDelCreador> = {
    modo: pedidoDeModo({ sinBilletera: true, conGoogle: true, identidad: null, empresa: true }),
    empresa: { crear: crearArmadorDeEmpresa, comienzo: HORAS_DEL_COMIENZO },
    pasarDeModo: direccionesDeModo("", true),
    evento: { precio: 69_900_000n, personas: 300 },
  };
  const PLATA = /pag[aáoó]|dólar|6,99|Google|\bpay|dollar|6\.99/iu;

  it.each([
    ["es", ["Después elegís el premio.", "El premio lo entregás vos, después del sorteo.", "Después sale tu código.", "Sale tu código, para mostrarlo en una pantalla."]],
    ["en", ["Next you pick the prize.", "You hand over the prize yourself, after the draw.", "Next you get your code.", "You get your code, to show on a screen."]],
  ] as const)("no paga nada, y ninguna parada habla de plata ni de entrar (%s)", async (lang, dice) => {
    h.lang = lang;
    entrar("", conSuCuenta);
    const visto: string[] = [], mapaDice = (): string => [texto("#mapa-sigue"), texto("#mapa-cuesta")].join(" ");
    expect(mapaDice()).not.toMatch(PLATA);
    expect(q("#mapa-cuesta").hidden).toBe(true);
    clic("#mapa-tecla");
    visto.push(texto(".ccp-lineas"));
    escribir("#ccp-nombre", "Café Ana");
    clic("#ccp-seguir");
    clic("#ccp-mano-100");
    visto.push(texto(".ccp-lineas"));
    clic("#ccp-seguir");
    clic("#ccp-manana");
    visto.push(texto(".ccp-lineas"));
    clic("#ccp-seguir");
    visto.push(texto(".ccp-lineas"));
    expect(visto).toEqual(dice);
    expect(texto(".ccp-cuerpo")).not.toMatch(PLATA);
    clic("#tira-volver");
    await vi.waitFor(() => expect(q("#mapa").hidden).toBe(false));
    expect(mapaDice().trim()).toBe(dice[3]);
    clic("#mapa-tecla");
    clic("#ccp-activar");
    await vi.waitFor(() => expect(activadas).toHaveLength(1));
  });

  it("con premios en dólares el precio sigue a la vista, con o sin la bandera", () => {
    entrar("", { ...conSuCuenta, modo: pedidoDeModo({ sinBilletera: true, conGoogle: true, identidad: "dolares", empresa: true }) });
    expect(texto("#mapa-cuesta")).toBe("Cuesta 6,99 dólares, más premios y su envío.");
    clic("#mapa-tecla");
    expect(texto(".ccp-lineas")).toBe("Después elegís el premio. Todavía no pagás nada.");
  });
});

describe("el mapa", () => {
  it("abre con cuatro paradas, una sola tecla y la llama en la primera, y dice cuánto se paga antes de tocar", () => {
    entrar();
    expect(q("#ccp").hidden).toBe(true);
    expect([...document.querySelectorAll("#mapa .mapa-parada strong")].map((e) => e.textContent)).toEqual(["1. Tu marca", "2. El premio", "3. Cuándo y dónde", "4. Mostrá tu código"]);
    expect(como()).toEqual(["ahora", "falta", "falta", "falta"]);
    expect(teclas()).toEqual(["Empezar"]);
    expect(document.querySelectorAll('#mapa [aria-current="step"]')).toHaveLength(1);
    expect(q("#mapa").dataset.en).toBe("0");
    expect(texto("#mapa-cuesta")).toBe("Cuesta 6,99 dólares, más premios y su envío.");
  });

  it("tocar una parada que todavía no toca dice cuál va primero, y no lleva a ningún lado", () => {
    entrar();
    expect(q("#mapa-codigo").getAttribute("aria-disabled")).toBe("true");
    clic("#mapa-codigo");
    expect(texto("#mapa-sigue")).toBe("Primero va Tu marca.");
    expect(q("#mapa").hidden).toBe(false);
  });

  it("dice cómo escribirnos en el mapa y en el menú de cada parada: acá el pie no se ve", () => {
    entrar();
    const suyo = (donde: string): Array<string | null> => { const a = document.querySelector(`${donde} a[data-i="navEscribinos"]`); return [a?.textContent ?? null, a?.getAttribute("href") ?? null]; };
    const correo = ["Escribinos: hola@tinkazo.app", "mailto:hola@tinkazo.app?subject=Hola%20Tinkazo"];
    expect(suyo("#mapa")).toEqual(correo);
    // Va después del panel y no adentro: el panel queda fijo abajo, y con un renglón más tapaba la última parada en una pantalla baja.
    expect(suyo("#mapa .mapa-abajo")).toEqual([null, null]);
    expect(q("#mapa .mapa-abajo").nextElementSibling?.contains(q("#mapa .mapa-correo"))).toBe(true);
    // La tecla grande sigue siendo una sola, y va antes.
    expect(teclas()).toEqual(["Empezar"]);
    clic("#mapa-tecla");
    expect(suyo(".ccp-mas-lista")).toEqual(correo);
  });

  it("si la página no trae el correo en el pie, no queda un renglón vacío debajo del panel", () => {
    document.body.replaceChildren();
    const nada = (): undefined => undefined, no = (): boolean => false;
    const mapa = crearMapa({ estado: () => ({ hechas: [], sigue: "marca", nombre: "", logo: null, color: null, dice: {}, cuesta: null }), abierta: no, salio: no, entrar: nada, direccion: () => "", probar: nada, otra: nada, tusHay: no });
    expect(mapa.raiz.lastElementChild?.className).toBe("mapa-abajo");
  });

  it("en una compu baja al título se llega siempre", () => {
    const compu = readFileSync("src/marca-de-empresa/mapa.css", "utf8").split("@media (min-width: 900px) {")[1] ?? "";
    // Centrado a secas, lo que no entra se corta por arriba y no hay desplazamiento que lo alcance.
    expect(/^ {2}\.mapa \{[^}]*\}/mu.exec(compu)?.[0]).toContain("justify-content: safe center;");
  });

  it("en inglés dice lo mismo", () => {
    h.lang = "en";
    entrar();
    expect(teclas()).toEqual(["Start"]);
    expect(texto("#mapa-cuesta")).toBe("It costs 6.99 dollars, plus prizes and sending.");
  });
});

describe("las paradas", () => {
  it("van de una en una, con lo que pasa después en cada una, y de Cuándo y dónde se pasa al código", () => {
    entrar();
    clic("#mapa-tecla");
    expect(q("#mapa").hidden).toBe(true);
    expect([texto("#ccp-titulo"), texto(".ccp-lineas")]).toEqual(["Tu marca", "Después elegís el premio. Todavía no pagás nada."]);
    expect(teclas()).toEqual(["Seguir"]);
    escribir("#ccp-nombre", "Café Ana");
    clic("#ccp-seguir");
    expect([texto("#ccp-titulo"), texto(".ccp-lineas")]).toEqual(["El premio", "Organizarlo: 6,99 dólares. Mandar cada premio: 1,99 más."]);
    clic("#ccp-monto-40");
    // El pie dice el total y quién manda el premio. De qué se compone va en el mapa y en la última parada.
    expect(texto(".ccp-lineas")).toBe("Ponés 48,98 dólares en total. El premio lo mandás vos.");
    clic("#ccp-seguir");
    expect([texto("#ccp-titulo"), texto(".ccp-lineas")]).toEqual(["Cuándo y dónde", "Después sale tu código. Todavía no pagás nada."]);
    clic("#ccp-manana");
    escribir("#ccp-lugar", "Feria del barrio");
    clic("#ccp-seguir");
    expect(texto("#ccp-titulo")).toBe("Sacá tu código");
    expect(texto(".ccp-lineas")).toMatch(/^Entrás con Google, ponés 48,98 dólares antes del 19 de noviembre a las 10:00 y sale tu código\. El premio va después del sorteo\.$/);
    expect(teclas()).toEqual(["Sacar mi código"]);
    // Una sola acción a la vista: bajar el archivo queda en el menú de arriba.
    expect([...document.querySelectorAll(".ccp-botones > *")].map((e) => e.id)).toEqual(["ccp-activar"]);
    expect(document.querySelector(".ccp-mas-lista #ccp-descargar")).not.toBeNull();
  });

  it("si abre hoy, la última parada dice la hora sin el día", () => {
    entrar();
    hacerlo();
    // El mismo formulario, abierto a la mañana del día en que se anota la gente.
    ahora = Date.UTC(2026, 10, 19, 12, 0);
    entrar();
    clic("#mapa-tecla");
    expect(texto(".ccp-lineas")).toContain("ponés 48,98 dólares antes de las 10:00 y sale tu código.");
  });

  it("sin lo que hace falta no se pasa, y lo dice", () => {
    entrar();
    clic("#mapa-tecla");
    clic("#ccp-seguir");
    expect(texto(".ccp-lineas")).toBe("Escribí el nombre de tu marca.");
    expect(document.activeElement?.id).toBe("ccp-nombre");
  });

  it("la tira de arriba marca lo hecho y deja volver a tocarlo, y lo de adelante espera", () => {
    entrar();
    hacerlo();
    expect([...document.querySelectorAll<HTMLElement>(".tira-parada")].map((e) => e.dataset.como)).toEqual(["hecha", "hecha", "ahora", "falta"]);
    expect(q<HTMLButtonElement>("#tira-codigo").disabled).toBe(true);
    clic("#tira-marca");
    expect(texto("#ccp-titulo")).toBe("Tu marca");
  });

  it("pedir que te sigan y las bases se abren desde el código y vuelven a él", () => {
    entrar();
    hacerlo();
    clic("#ccp-seguir");
    clic("#ccp-pedir");
    expect(texto("#ccp-titulo")).toBe("Tus redes");
    expect(teclas()).toEqual(["Listo"]);
    clic("#ccp-seguir");
    expect(texto("#ccp-titulo")).toBe("Sacá tu código");
    clic("#ccp-leer-bases");
    clic("#ccp-seguir");
    expect(texto("#ccp-titulo")).toBe("Sacá tu código");
  });

  it("sacar el código deja la campaña lista para abrirla", async () => {
    entrar();
    hacerlo();
    clic("#ccp-seguir");
    clic("#ccp-activar");
    await vi.waitFor(() => expect(activadas).toHaveLength(1));
    expect(JSON.parse(activadas[0] ?? "{}")).toMatchObject({ empresa: { nombre: "Café Ana" } });
  });
});

describe("el pie de una parada", () => {
  it("entra en dos renglones de un celular de 320, con premio en dólares o en mano, en los dos idiomas", () => {
    // Un renglón de ese pie lleva unas 32 letras: con tres, el título del premio y la hora del sorteo quedan tapados.
    for (const d of [ES, EN])
      for (const k of ["cuesta", "cuestaConEnvio", "ponesPremio", "ponesPremioMano", "despuesCuando"] as const) {
        const dice = d[k].replace("{total}", "166,91").replace("{servicio}", "6,99").replace("{envio}", "1,99");
        expect(dice.length, dice).toBeLessThanOrEqual(62);
      }
  });
});

describe("volver", () => {
  it("el Atrás del teléfono y Ver el camino vuelven al mapa, con lo hecho marcado y lo elegido a la vista", async () => {
    entrar();
    hacerlo();
    clic("#tira-volver");
    await vi.waitFor(() => expect(q("#mapa").hidden).toBe(false));
    expect(texto("#mapa-t")).toBe("El sorteo de Café Ana");
    expect(como()).toEqual(["hecha", "hecha", "hecha", "ahora"]);
    expect(texto("#mapa-marca .mapa-elegido")).toBe("Café Ana");
    expect(texto("#mapa-premio .mapa-elegido")).toContain("40");
    expect(texto("#mapa-cuesta")).toBe("Ponés 48,98 dólares en total.");
    // La tecla del mapa entra a la parada. Sacar mi código lo dice solo la que lo saca.
    expect(teclas()).toEqual(["Seguir"]);
    expect(document.activeElement?.id).toBe("mapa-t");
  });

  /** Lo que mueve el historial, hasta que la página lo atendió. */
  const conHistoria = async (hacer: () => void): Promise<void> => {
    const antes = JSON.stringify(history.state);
    hacer();
    await vi.waitFor(() => expect(JSON.stringify(history.state)).not.toBe(antes));
    await new Promise((r) => setTimeout(r, 5));
  };
  /** El Atrás del teléfono. */
  const atras = (): Promise<void> => conHistoria(() => history.back());

  it("el Atrás desde Pedir que te sigan o Leer las bases vuelve a la pantalla del código, y el siguiente al mapa", async () => {
    entrar();
    hacerlo();
    clic("#ccp-seguir");
    for (const cual of ["#ccp-pedir", "#ccp-leer-bases"]) {
      clic(cual);
      await atras();
      expect([q("#mapa").hidden, texto("#ccp-titulo")]).toEqual([true, "Sacá tu código"]);
    }
    // Con Listo, ese paso del historial se gasta: el Atrás que sigue ya es el del mapa.
    clic("#ccp-pedir");
    await conHistoria(() => clic("#ccp-seguir"));
    expect(texto("#ccp-titulo")).toBe("Sacá tu código");
    await atras();
    expect(q("#mapa").hidden).toBe(false);
  });

  it("Ver el camino desde Leer las bases vuelve al mapa de una vez", async () => {
    entrar();
    hacerlo();
    clic("#ccp-seguir");
    clic("#ccp-leer-bases");
    clic("#tira-volver");
    await vi.waitFor(() => expect(q("#mapa").hidden).toBe(false));
    expect(history.state).toBeNull();
    clic("#mapa-tecla");
    expect(texto("#ccp-titulo")).toBe("Sacá tu código");
  });

  it("el Atrás con Ver cómo queda abierto la cierra y deja en la misma parada", async () => {
    entrar();
    clic("#mapa-tecla");
    clic("#ccp-ver-vista");
    expect(document.querySelector(".ccp-vista-abierta")).not.toBeNull();
    await atras();
    expect(document.querySelector(".ccp-vista-abierta")).toBeNull();
    expect([q("#mapa").hidden, document.activeElement?.id]).toEqual([true, "ccp-ver-vista"]);
    await atras();
    expect(q("#mapa").hidden).toBe(false);
  });

  it("si se recargó con el editor del logo abierto, un solo toque alcanza para volver al mapa, y desde el mapa el Atrás no se gasta", async () => {
    entrar();
    clic("#mapa-tecla");
    history.pushState({ parada: "marca", editorDelLogo: true }, "");
    entrar("", {}, true);
    await vi.waitFor(() => expect(history.state).toEqual({ parada: "marca" }));
    expect([q("#mapa").hidden, texto("#ccp-titulo")]).toEqual([true, "Tu marca"]);
    clic("#tira-volver");
    await vi.waitFor(() => expect(q("#mapa").hidden).toBe(false));
    expect(history.state).toBeNull();
    // Lo mismo desde el mapa, con el editor que abre la prueba.
    history.pushState({ editorDelLogo: true }, "");
    const va = vi.spyOn(history, "go");
    entrar("", {}, true);
    expect(va.mock.calls).toEqual([[-1]]);
    await vi.waitFor(() => expect(history.state).toBeNull());
    expect(q("#mapa").hidden).toBe(false);
  });

  it("pasar del premio en dólares al premio en mano, que es otra dirección, deja en la parada del premio. La vez siguiente abre el mapa", async () => {
    const pasarDeModo = { aEnMano: "#en-mano", aDolares: "#en-dolares" };
    entrar("", { pasarDeModo });
    clic("#mapa-tecla");
    escribir("#ccp-nombre", "Café Ana");
    clic("#ccp-seguir");
    clic("#ccp-pasar-modo");
    // La página que abre la otra dirección.
    entrar("", { pasarDeModo });
    expect([q("#mapa").hidden, texto("#ccp-titulo")]).toEqual([true, "El premio"]);
    await atras();
    expect(q("#mapa").hidden).toBe(false);
    entrar("", { pasarDeModo });
    expect(q("#mapa").hidden).toBe(false);
  });

  it("si el celular recarga la página adentro de una parada, sigue ahí con lo escrito, y Atrás va al mapa", async () => {
    entrar();
    hacerlo();
    entrar("", {}, true);
    expect([q("#mapa").hidden, texto("#ccp-titulo"), q<HTMLInputElement>("#ccp-lugar").value]).toEqual([true, "Cuándo y dónde", "Feria del barrio"]);
    clic("#ccp-seguir");
    clic("#ccp-leer-bases");
    entrar("", {}, true);
    expect(texto("#ccp-titulo")).toBe("Las bases");
    await atras();
    expect(texto("#ccp-titulo")).toBe("Sacá tu código");
    await atras();
    expect(q("#mapa").hidden).toBe(false);
    // Con la campaña ya abierta manda el mapa, que la muestra.
    clic("#mapa-tecla");
    sala("sorteada");
    entrar("", {}, true);
    expect([q("#mapa").hidden, texto("#mapa-t")]).toEqual([false, "Tu sorteo ya salió"]);
  });

  it("otro día sigue donde estaba, y una fecha que ya pasó se vuelve a pedir", () => {
    entrar();
    hacerlo();
    expect(localStorage.getItem(CLAVE_DE_GUARDADO)).toContain("Café Ana");
    entrar();
    expect(como()).toEqual(["hecha", "hecha", "hecha", "ahora"]);
    ahora = AHORA + 5 * 86_400_000;
    entrar();
    expect(como()).toEqual(["hecha", "hecha", "ahora", "falta"]);
    expect(teclas()).toEqual(["Seguir"]);
    clic("#mapa-tecla");
    expect(texto("#ccp-titulo")).toBe("Cuándo y dónde");
  });
});

describe("Tu marca, abierta desde el mapa", () => {
  it("lo que se puso y se cerró con la cruz queda en la campaña, y el mapa lo muestra", async () => {
    entrar("", { marca: marcaDelCreador({ demo: false }) });
    // El botón dice a dónde se va: sin una marca, primero se arma, y desde ahí se sortea.
    expect(texto("#mapa-sortear")).toBe("Sortear con mi marca");
    q("#mapa-sortear").focus();
    clic("#mapa-sortear");
    await vi.waitFor(() => expect(document.querySelector("#tu-marca")).not.toBeNull());
    escribir("#tm-nombre", "Café Ana");
    clic('.tm-color[data-color="verde"]');
    clic(".tm-x");
    expect(como()).toEqual(["hecha", "ahora", "falta", "falta"]);
    expect(texto("#mapa-t")).toBe("El sorteo de Café Ana");
    expect(document.activeElement?.id).toBe("mapa-sortear");
    clic("#mapa-tecla");
    clic("#tira-marca");
    expect(q<HTMLInputElement>("#ccp-nombre").value).toBe("Café Ana");
    expect(q("#ccp-color-verde").getAttribute("aria-pressed")).toBe("true");
  });
});

describe("Tu marca, abierta adentro de una parada", () => {
  it("la tecla es Listo, y deja en la parada donde estaba", async () => {
    entrar("", { marca: marcaDelCreador({ demo: false }) });
    hacerlo();
    clic("#ccp-tu-marca");
    await vi.waitFor(() => expect(document.querySelector("#tu-marca")).not.toBeNull());
    expect(texto("#tu-marca .tm-tecla")).toBe("Listo");
    expect(texto("#tu-marca")).not.toContain("Hacer una campaña");
    clic("#tu-marca .tm-tecla");
    expect(document.querySelector("#tu-marca")).toBeNull();
    expect([q("#ccp").hidden, texto("#ccp-titulo")]).toEqual([false, "Cuándo y dónde"]);
  });

  it("quien llega con el enlace para sortear ya con su marca encuentra esa tecla primero", async () => {
    guardarMarca({ nombre: "Café Ana" });
    const r = entrar("?marca=1", { marca: marcaDelCreador({ demo: false }) });
    r.tuMarca();
    await vi.waitFor(() => expect(document.querySelector("#tu-marca")).not.toBeNull());
    expect(texto("#tu-marca .tm-tecla")).toBe("Sortear con mi marca");
    clic(".tm-x");
  });

  it("quitar el logo en la campaña lo quita solo ahí: Tu marca, el próximo sorteo y la campaña siguiente lo tienen", () => {
    guardarMarca({ nombre: "Café Ana", logo: { t: "image/png", b: PNG } });
    sortearConMiMarca();
    entrar("", { marca: marcaDelCreador({ demo: false }) });
    clic("#mapa-marca");
    clic("#ccp-logo-quitar");
    expect(montados.at(-1)!.formulario().logo).toBeNull();
    expect(marcaGuardada()?.logo?.b).toBe(PNG);
    expect(logoActual()?.logo.b).toBe(PNG);
    entrar("", { marca: marcaDelCreador({ demo: false }) });
    expect(document.querySelector("#mapa-marca .mapa-logo")).toBeNull();
    localStorage.removeItem(CLAVE_DE_GUARDADO);
    entrar("", { marca: marcaDelCreador({ demo: false }) });
    expect(q<HTMLImageElement>("#mapa-marca .mapa-logo").src).toContain(PNG);
  });
});

describe("quien ya tiene su campaña", () => {
  it("entra directo a la suya, con su idioma, y si vuelve en la misma pestaña encuentra el mapa hecho y las dos salidas", () => {
    sala("abierta");
    entrar("?lang=en");
    expect(idas).toEqual(["/?campana&red=oficial&lang=en"]);
    entrar("?lang=en");
    expect(idas).toHaveLength(1);
    expect(como()).toEqual(["hecha", "hecha", "hecha", "hecha"]);
    expect(teclas()).toEqual(["Ver mi campaña"]);
    clic("#mapa-otra");
    expect(teclas()).toEqual(["Empezar"]);
  });

  const deEsta = (): void => localStorage.setItem(CLAVE_DE_LA_SALA, JSON.stringify({ mainnet: { sala: { evento: "cafe-ana-k3f9-20261119-1000", vence: Date.now() + 3_600_000 }, fase: "abierta" } }));
  const guardado = (): { nombre: string; sufijo: string; monto: number | null; fecha: string } => JSON.parse(localStorage.getItem(CLAVE_DE_GUARDADO) ?? "null");

  it("Hacer otra empieza una nueva, con otro código y con la marca puesta, y no muestra la anterior", () => {
    entrar();
    hacerlo();
    deEsta();
    entrar("", { sufijo: () => "z9z9", marca: marcaDelCreador({ demo: false }) });
    clic("#mapa-otra");
    expect(como()).toEqual(["hecha", "ahora", "falta", "falta"]);
    expect(texto("#mapa-t")).toBe("El sorteo de Café Ana");
    clic("#mapa-tecla");
    expect(guardado()).toMatchObject({ nombre: "Café Ana", sufijo: "z9z9", monto: null, fecha: "" });
  });

  it("la siguiente, a medio armar, no se pierde por volver otro día y tocar Hacer otra", () => {
    deEsta();
    entrar("", { sufijo: () => "z9z9" });
    clic("#mapa-otra");
    hacerlo();
    entrar("", { sufijo: () => "y8y8" });
    clic("#mapa-otra");
    expect(como()).toEqual(["hecha", "hecha", "hecha", "ahora"]);
    expect(guardado().sufijo).toBe("z9z9");
  });

  it("con el sorteo ya hecho no se la lleva a ningún lado sola", () => {
    sala("sorteada");
    entrar();
    expect(idas).toEqual([]);
    expect([texto("#mapa-t"), texto("#mapa-sigue")]).toEqual(["Tu sorteo ya salió", "Entrá y entregá el premio."]);
    expect(teclas()).toEqual(["Ver mi campaña"]);
  });

  it("una vencida no cuenta", () => {
    localStorage.setItem(CLAVE_DE_LA_SALA, JSON.stringify({ mainnet: { sala: { evento: "cafe-ana", vence: Date.now() - 1 }, fase: "abierta" } }));
    entrar();
    expect(idas).toEqual([]);
    expect(teclas()).toEqual(["Empezar"]);
  });
});

describe("la prueba con su marca", () => {
  const abrir = async (): Promise<void> => {
    entrar();
    clic("#mapa-probar");
    await vi.waitFor(() => expect(document.querySelector("#prueba")).not.toBeNull());
  };

  it("pide solo el nombre, muestra los tres lugares y termina en Hacer la mía con la marca puesta", async () => {
    await abrir();
    clic("#prueba-ver");
    expect(texto("#prueba-falta")).toBe("Escribí el nombre de tu negocio.");
    escribir("#prueba-nombre", "Café Ana");
    clic("#prueba-ver");
    const vistas: string[] = [];
    for (let i = 0; i < 2; i++) {
      vistas.push(texto("#prueba-t"));
      expect(texto(".prueba-escena")).toContain("Café Ana");
      clic("#prueba-siguiente");
    }
    vistas.push(texto("#prueba-t"));
    expect(vistas).toEqual(["Tu cartel, a la vista de todos", "Así te ven en cada celular", "Y así cuando alguien gana"]);
    clic("#prueba-mia");
    expect(document.querySelector("#prueba")).toBeNull();
    // El nombre ya está: sigue en el premio, sin volver a escribirlo.
    expect(texto("#ccp-titulo")).toBe("El premio");
    expect(localStorage.getItem(CLAVE_DE_GUARDADO)).toContain("Café Ana");
  });

  it("nunca pasa sola: va al ritmo de quien mira", async () => {
    await abrir();
    escribir("#prueba-nombre", "Café Ana");
    vi.useFakeTimers();
    clic("#prueba-ver");
    vi.advanceTimersByTime(60_000);
    expect(texto("#prueba-t")).toBe("Tu cartel, a la vista de todos");
  });

  it("quien llegó con el nombre ya escrito pone su logo ahí mismo, y una imagen que no abre se dice", async () => {
    entrar();
    hacerlo();
    clic("#tira-volver");
    const achicar = vi.fn<DepsDelCreador["achicar"]>().mockResolvedValueOnce(null).mockResolvedValueOnce({ tipo: "image/png", datos: "BBBB" });
    entrar("", { achicar });
    clic("#mapa-probar");
    await vi.waitFor(() => expect(document.querySelector("#prueba-siguiente")).not.toBeNull());
    expect(texto("#prueba-logo")).toBe("Poner mi logo");
    const elegir = (): void => {
      const a = q<HTMLInputElement>("#prueba-archivo");
      Object.defineProperty(a, "files", { value: [new File([new Uint8Array([1])], "logo.png", { type: "image/png" })], configurable: true });
      a.dispatchEvent(new Event("change"));
    };
    elegir();
    await vi.waitFor(() => expect(texto("#prueba .prueba-falta")).toBe("Esa imagen no abre. Probá con otra."));
    elegir();
    await vi.waitFor(() => expect(q<HTMLImageElement>(".prueba-lona img").src).toContain("BBBB"));
    // Si la foto salió mal, se cambia ahí mismo.
    expect([texto("#prueba-t"), texto("#prueba-logo")]).toEqual(["Tu cartel, a la vista de todos", "Cambiar el logo"]);
    clic("#prueba-siguiente");
    expect(texto("#prueba-logo")).toBe("Cambiar el logo");
    // Cerrarla lo deja en la campaña.
    clic("#prueba-x");
    expect(q<HTMLImageElement>("#mapa-marca .mapa-logo").src).toContain("BBBB");
  });

  it("un logo blanco se ve con su placa en la prueba y en el mapa, y Cambiar el logo abre el de verdad", async () => {
    guardarMarca({ nombre: "Café Ana" });
    const conPlaca: Partial<DepsDelCreador> = {
      marca: marcaDelCreador({ demo: false }), achicar: async () => ({ tipo: "image/png", datos: "NNNN" }), logoClaro: async (l) => l.datos === OTRO, logoConPlaca: async (l) => l.datos === "NNNN",
    };
    entrar("", conPlaca);
    clic("#mapa-probar");
    await vi.waitFor(() => expect(document.querySelector("#prueba-logo")).not.toBeNull());
    elegirFoto();
    await vi.waitFor(() => expect(q<HTMLImageElement>(".prueba-lona img").src).toContain("NNNN"));
    expect(document.activeElement?.id).toBe("prueba-logo");
    clic("#prueba-logo");
    await vi.waitFor(() => expect(h.editor).toHaveBeenCalledTimes(2));
    expect(h.editor.mock.calls[1]![0].logo?.b).toBe(OTRO);
    await vi.waitFor(() => expect(q<HTMLImageElement>(".prueba-lona img").src).toContain("NNNN"));
    clic("#prueba-siguiente");
    clic("#prueba-siguiente");
    clic("#prueba-mia");
    expect(montados.at(-1)!.formulario().logo?.datos).toBe("NNNN");
    // El mapa que ya se ve toma la placa sola, sin tocar nada.
    localStorage.clear();
    guardarMarca({ nombre: "Café Ana", logo: { t: "image/png", b: OTRO } });
    entrar("", conPlaca);
    await vi.waitFor(() => expect(q<HTMLImageElement>("#mapa-marca .mapa-logo").src).toContain("NNNN"));
  });

  const elegirFoto = (): void => {
    const a = q<HTMLInputElement>("#prueba-archivo");
    Object.defineProperty(a, "files", { value: [new File([new Uint8Array([1])], "foto.jpg", { type: "image/jpeg" })], configurable: true });
    a.dispatchEvent(new Event("change"));
  };
  const conMarca = async (): Promise<void> => {
    entrar("", { marca: marcaDelCreador({ demo: false }) });
    clic("#mapa-probar");
    await vi.waitFor(() => expect(document.querySelector("#prueba-logo")).not.toBeNull());
  };
  const elegida = (): Promise<void> => vi.waitFor(() => expect(q<HTMLImageElement>(".prueba-lona img").src).toContain(OTRO));
  const suyo = { t: "image/png" as const, b: PNG };

  it("una foto pasa por el editor, que se abre con la prueba apartada, y Cambiar el logo abre el que está", async () => {
    guardarMarca({ nombre: "Café Ana" });
    await conMarca();
    let abierta = true;
    h.editor.mockImplementation(async (d) => {
      abierta = q<HTMLDialogElement>("#prueba").open;
      d.listo({ t: "image/png", b: OTRO }, null);
      d.cerrado?.();
    });
    elegirFoto();
    await elegida();
    expect(h.editor.mock.calls[0]![1]).toBeInstanceOf(File);
    expect([abierta, q<HTMLDialogElement>("#prueba").open, document.activeElement?.id]).toEqual([false, true, "prueba-logo"]);
    clic("#prueba-logo");
    await vi.waitFor(() => expect(h.editor).toHaveBeenCalledTimes(2));
    expect(h.editor.mock.calls[1]![0].logo?.b).toBe(OTRO);
    expect(h.editor.mock.calls[1]![1]).toBeUndefined();
    // Todavía era una prueba.
    expect(marcaGuardada()?.logo).toBeNull();
  });

  it("una imagen soltada encima se toma como la elegida. En la última pantalla, que no tiene el botón, no hace nada", async () => {
    guardarMarca({ nombre: "Café Ana" });
    await conMarca();
    const soltar = (): boolean => {
      const e = Object.assign(new Event("drop", { bubbles: true, cancelable: true }), { dataTransfer: { types: ["Files"], files: [new File([new Uint8Array([1])], "logo.png", { type: "image/png" })] } });
      return q("#prueba").dispatchEvent(e);
    };
    // Frenada: el navegador no se va de la página para abrirla.
    expect(soltar()).toBe(false);
    await elegida();
    expect(h.editor.mock.calls[0]![1]).toBeInstanceOf(File);
    clic("#prueba-siguiente");
    clic("#prueba-siguiente");
    expect(soltar()).toBe(false);
    await vi.dynamicImportSettled();
    await new Promise((r) => setTimeout(r, 20));
    expect(h.editor).toHaveBeenCalledTimes(1);
  });

  it("si se cierra la prueba mientras el editor baja, el editor no aparece después", async () => {
    guardarMarca({ nombre: "Café Ana" });
    await conMarca();
    elegirFoto();
    clic("#prueba-x");
    await import("../ui/logo-editor");
    await new Promise((r) => setTimeout(r, 0));
    expect(h.editor).not.toHaveBeenCalled();
    expect(document.querySelector("#prueba")).toBeNull();
  });

  it("si el editor no baja, la foto se achica sola y se ve igual", async () => {
    guardarMarca({ nombre: "Café Ana" });
    h.editor.mockRejectedValue(new Error("sin red"));
    await conMarca();
    elegirFoto();
    await vi.waitFor(() => expect(q<HTMLImageElement>(".prueba-lona img").src).toContain("AAAA"));
    expect(q<HTMLDialogElement>("#prueba").open).toBe(true);
    // Con un logo puesto y sin conexión, se dice.
    clic("#prueba-logo");
    await vi.waitFor(() => expect(texto("#prueba .prueba-falta")).toBe("El editor no abrió. Revisá la conexión y tocá otra vez."));
  });

  it("cerrarla no cambia el logo que ya había. Hacer la mía lo cambia en la campaña, y Tu marca sigue con el suyo", async () => {
    guardarMarca({ nombre: "Café Ana", logo: suyo, oscuro: suyo });
    await conMarca();
    elegirFoto();
    await elegida();
    clic("#prueba-x");
    expect(q<HTMLImageElement>("#mapa-marca .mapa-logo").src).toContain(PNG);
    expect(marcaGuardada()).toMatchObject({ logo: suyo, oscuro: suyo });
    clic("#mapa-probar");
    await vi.waitFor(() => expect(document.querySelector("#prueba-archivo")).not.toBeNull());
    elegirFoto();
    await elegida();
    clic("#prueba-siguiente");
    clic("#prueba-siguiente");
    clic("#prueba-mia");
    expect(marcaGuardada()).toMatchObject({ logo: suyo, oscuro: suyo });
    expect(localStorage.getItem(CLAVE_DE_GUARDADO)).toContain(OTRO);
  });

  it("el logo que estaba solo en la campaña a medio armar tampoco se pierde al cerrarla", async () => {
    entrar("", { marca: marcaDelCreador({ demo: false }) });
    localStorage.setItem(CLAVE_DE_GUARDADO, JSON.stringify({ ...montados.at(-1)!.formulario(), nombre: "Café Ana", logo: { tipo: "image/png", datos: PNG } }));
    await conMarca();
    elegirFoto();
    await elegida();
    clic("#prueba-x");
    expect(q<HTMLImageElement>("#mapa-marca .mapa-logo").src).toContain(PNG);
    expect(localStorage.getItem(CLAVE_DE_GUARDADO)).toContain(PNG);
  });

  it("sin marca, una imagen que se probó y se cerró queda solo en la campaña. Si después se sigue con ella, es el primer logo de Tu marca", async () => {
    await conMarca();
    escribir("#prueba-nombre", "Café Ana");
    clic("#prueba-ver");
    elegirFoto();
    await elegida();
    clic("#prueba-x");
    expect(q<HTMLImageElement>("#mapa-marca .mapa-logo").src).toContain(OTRO);
    expect(marcaGuardada()).toBeNull();
    clic("#mapa-probar");
    await elegida();
    clic("#prueba-siguiente");
    clic("#prueba-siguiente");
    clic("#prueba-mia");
    expect(marcaGuardada()).toMatchObject({ nombre: "Café Ana", logo: { b: OTRO } });
  });

  const soltarla = (): void => {
    const e = Object.assign(new Event("drop", { bubbles: true, cancelable: true }), { dataTransfer: { types: ["Files"], files: [new File([new Uint8Array([1])], "logo.png", { type: "image/png" })] } });
    q("#prueba").dispatchEvent(e);
  };

  it("pasar de pantalla mientras se lee la imagen no la pierde, y uno blanco toma su placa donde esté", async () => {
    let leida = (): void => undefined, vestida = (): void => undefined;
    const achicar = vi.fn<DepsDelCreador["achicar"]>(async (_a, o) => {
      await new Promise<void>((r) => (o.oscuro ? (vestida = r) : (leida = r)));
      return { tipo: "image/png", datos: o.oscuro ? "NNNN" : "BBBB" };
    });
    entrar("", { achicar, logoClaro: async (l) => l.datos === "BBBB", logoConPlaca: async (l) => l.datos === "NNNN" });
    clic("#mapa-probar");
    await vi.waitFor(() => expect(document.querySelector("#prueba")).not.toBeNull());
    escribir("#prueba-nombre", "Café Ana");
    clic("#prueba-ver");
    soltarla();
    clic("#prueba-siguiente");
    leida();
    await vi.waitFor(() => expect(q<HTMLImageElement>(".prueba-celular img").src).toContain("BBBB"));
    expect(texto("#prueba-t")).toBe("Así te ven en cada celular");
    await vi.waitFor(() => expect(achicar).toHaveBeenCalledTimes(2));
    clic("#prueba-siguiente");
    vestida();
    await vi.waitFor(() => expect(q<HTMLImageElement>(".prueba-gana img").src).toContain("NNNN"));
  });

  it("si el celular recarga la página al volver de la cámara, la prueba sigue abierta con el nombre escrito. Cerrada, no vuelve", async () => {
    await abrir();
    escribir("#prueba-nombre", "Café Ana");
    clic("#prueba-logo");
    entrar("", {}, true);
    await vi.waitFor(() => expect(texto(".prueba-lona b")).toBe("Café Ana"));
    clic("#prueba-logo");
    clic("#prueba-x");
    expect(texto("#mapa-t")).toBe("El sorteo de Café Ana");
    entrar("", {}, true);
    await vi.dynamicImportSettled();
    await new Promise((r) => setTimeout(r, 5));
    expect(document.querySelector("#prueba")).toBeNull();
  });

  it("si se recarga con un logo blanco puesto, vuelve con su placa, y el editor y Tu marca siguen con el de verdad", async () => {
    const conPlaca: Partial<DepsDelCreador> = {
      marca: marcaDelCreador({ demo: false }), achicar: async () => ({ tipo: "image/png", datos: "NNNN" }), logoClaro: async (l) => l.datos === OTRO, logoConPlaca: async (l) => l.datos === "NNNN",
    };
    const enElCartel = (): Promise<void> => vi.waitFor(() => expect(q<HTMLImageElement>(".prueba-lona img").src).toContain("NNNN"));
    entrar("", conPlaca);
    clic("#mapa-probar");
    await vi.waitFor(() => expect(document.querySelector("#prueba-archivo")).not.toBeNull());
    escribir("#prueba-nombre", "Café Ana");
    elegirFoto();
    await vi.waitFor(() => expect(q<HTMLImageElement>(".prueba-muestra img").src).toContain("NNNN"));
    entrar("", conPlaca, true);
    await enElCartel();
    clic("#prueba-logo");
    await vi.waitFor(() => expect(h.editor).toHaveBeenCalledTimes(2));
    expect(h.editor.mock.calls[1]![0].logo?.b).toBe(OTRO);
    await enElCartel();
    // Otra recarga, y sigue con la suya: el primer logo de Tu marca va sin la placa.
    entrar("", conPlaca, true);
    await enElCartel();
    clic("#prueba-siguiente");
    clic("#prueba-siguiente");
    clic("#prueba-mia");
    expect(montados.at(-1)!.formulario().logo?.datos).toBe("NNNN");
    for (const c of montados.splice(0)) c.desmontar();
    expect(marcaGuardada()?.logo?.b).toBe(OTRO);
  });

  it("volver de las fotos sin elegir ninguna no cierra la prueba", async () => {
    await abrir();
    q("#prueba-archivo").dispatchEvent(new Event("cancel", { bubbles: true }));
    expect(document.querySelector("#prueba")).not.toBeNull();
    q("#prueba").dispatchEvent(new Event("cancel", { cancelable: true }));
    expect(document.querySelector("#prueba")).toBeNull();
  });

  it("cerrarla con el logo puesto y sin el nombre tampoco lo pierde", async () => {
    await abrir();
    const a = q<HTMLInputElement>("#prueba-archivo");
    Object.defineProperty(a, "files", { value: [new File([new Uint8Array([1])], "logo.png", { type: "image/png" })] });
    a.dispatchEvent(new Event("change"));
    await vi.waitFor(() => expect(texto("#prueba-logo")).toBe("Cambiar el logo"));
    clic("#prueba-x");
    expect(q<HTMLImageElement>("#mapa-marca .mapa-logo").src).toContain("AAAA");
  });

  it("cerrarla no pierde lo escrito, y un nombre con signos sale tal cual", async () => {
    await abrir();
    escribir("#prueba-nombre", "<b>$& {n}</b>");
    clic("#prueba-ver");
    expect(document.querySelector(".prueba-escena b b")).toBeNull();
    expect(texto(".prueba-lona b")).toBe("<b>$& {n}</b>");
    clic("#prueba-x");
    expect(texto("#mapa-t")).toBe("El sorteo de <b>$& {n}</b>");
    expect(document.activeElement?.id).toBe("mapa-probar");
  });
});
