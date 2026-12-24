// @vitest-environment jsdom
/** El camino de una empresa de punta a punta, con el creador de verdad: el mapa, las cuatro paradas, el código y la vuelta otro día. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CLAVE_DE_LA_SALA } from "../campana/en-curso";
import { comisionDelArmado } from "../campana/crear/costo";
import { CLAVE_DE_GUARDADO } from "../campana/crear/estado";
import { montarCreador, type Creador, type DepsDelCreador } from "../campana/crear/panel";
import { TEXTOS_CAMPANA } from "../campana/textos";
import { TEXTOS_CREAR_CAMPANA } from "../campana/textos-crear";
import { marcaDelCreador } from "./en-el-creador";
import { guardarMarca, marcaGuardada } from "./marca";
import { recorrido, viaje } from "./recorrido";

const h = vi.hoisted(() => ({ lang: "es" as "es" | "en" }));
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

function entrar(consulta = "", mas: Partial<DepsDelCreador> = {}): void {
  for (const c of montados.splice(0)) c.desmontar();
  document.body.innerHTML = '<main><div id="ccp"></div></main>';
  const deps: DepsDelCreador = {
    tx: palabra, dic: (l, k) => TEXTOS_CREAR_CAMPANA[l][k] ?? k, idioma: () => h.lang, ahora: () => ahora, zona: "America/La_Paz", almacen: localStorage, demo: false, sufijo: () => "k3f9", consulta,
    achicar: async () => ({ tipo: "image/png", datos: "AAAA" }), leerArchivo: async () => "", validar: async () => ({ ok: true }) as never, descargar: () => undefined, compartir: null, costo: () => null,
    activar: (t) => { activadas.push(t); return true; }, comision: comisionDelArmado({ pb: 200n, minimo: 15_000_000n }), envio: 0.5, modo: { nueva: "personas-dolares", archivoConDolares: true },
    origen: location.origin, tema: null, cuadro: (f) => f(), esperar: (f) => { f(); return () => undefined; }, escala: () => () => undefined, ...mas,
  };
  recorrido({ raiz: q("#ccp"), deps, montar: (raiz, d) => { const c = montarCreador(raiz, d); montados.push(c); return c; } });
}
const sala = (fase: string): void => localStorage.setItem(CLAVE_DE_LA_SALA, JSON.stringify({ mainnet: { sala: { evento: "cafe-ana", vence: Date.now() + 3_600_000 }, fase } }));

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  h.lang = "es";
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

describe("el mapa", () => {
  it("abre con cuatro paradas, una sola tecla y la llama en la primera, y dice cuánto se paga antes de tocar", () => {
    entrar();
    expect(q("#ccp").hidden).toBe(true);
    expect([...document.querySelectorAll("#mapa .mapa-parada strong")].map((e) => e.textContent)).toEqual(["1. Tu marca", "2. El premio", "3. Cuándo y dónde", "4. Mandá tu código"]);
    expect(como()).toEqual(["ahora", "falta", "falta", "falta"]);
    expect(teclas()).toEqual(["Empezar"]);
    expect(document.querySelectorAll('#mapa [aria-current="step"]')).toHaveLength(1);
    expect(q("#mapa").dataset.en).toBe("0");
    expect(texto("#mapa-cuesta")).toBe("Al abrir tu campaña pagás desde 1,50 dólares.");
  });

  it("tocar una parada que todavía no toca dice cuál va primero, y no lleva a ningún lado", () => {
    entrar();
    expect(q("#mapa-codigo").getAttribute("aria-disabled")).toBe("true");
    clic("#mapa-codigo");
    expect(texto("#mapa-sigue")).toBe("Primero va Tu marca.");
    expect(q("#mapa").hidden).toBe(false);
  });

  it("en inglés dice lo mismo", () => {
    h.lang = "en";
    entrar();
    expect(teclas()).toEqual(["Start"]);
    expect(texto("#mapa-cuesta")).toBe("You pay from 1.50 dollars when you open your campaign.");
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
    expect([texto("#ccp-titulo"), texto(".ccp-lineas")]).toEqual(["El premio", "El premio lo mandás vos, después del sorteo."]);
    clic("#ccp-monto-40");
    clic("#ccp-seguir");
    expect([texto("#ccp-titulo"), texto(".ccp-lineas")]).toEqual(["Cuándo y dónde", "Después sale tu código. Todavía no pagás nada."]);
    clic("#ccp-manana");
    escribir("#ccp-lugar", "Feria del barrio");
    clic("#ccp-seguir");
    expect(texto("#ccp-titulo")).toBe("Sacá tu código");
    expect(texto(".ccp-lineas")).toMatch(/^Entrás con Google, pagás 1,50 dólares antes del 19 de noviembre a las 10:00 y sale tu código\. El premio va después del sorteo\.$/);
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
    expect(texto(".ccp-lineas")).toContain("pagás 1,50 dólares antes de las 10:00 y sale tu código.");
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
    expect(texto("#mapa-cuesta")).toBe("Al abrir tu campaña pagás 1,50 dólares.");
    expect(teclas()).toEqual(["Sacar mi código"]);
    expect(document.activeElement?.id).toBe("mapa-t");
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

  it("cerrarla no cambia el logo que Tu marca ya tenía. Hacer la mía, sí", async () => {
    const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", OTRO = PNG.replace("Nk+M9", "Nk+N9");
    const suyo = { t: "image/png" as const, b: PNG };
    guardarMarca({ nombre: "Café Ana", logo: suyo, oscuro: suyo });
    const probar = async (): Promise<void> => {
      entrar("", { achicar: async () => ({ tipo: "image/png", datos: OTRO }), marca: marcaDelCreador({ demo: false }) });
      clic("#mapa-probar");
      await vi.waitFor(() => expect(document.querySelector("#prueba-archivo")).not.toBeNull());
      const a = q<HTMLInputElement>("#prueba-archivo");
      Object.defineProperty(a, "files", { value: [new File([new Uint8Array([1])], "logo.png", { type: "image/png" })] });
      a.dispatchEvent(new Event("change"));
      await vi.waitFor(() => expect(q<HTMLImageElement>(".prueba-lona img").src).toContain(OTRO));
    };
    await probar();
    clic("#prueba-x");
    expect(q<HTMLImageElement>("#mapa-marca .mapa-logo").src).toContain(OTRO);
    expect(marcaGuardada()).toMatchObject({ logo: suyo, oscuro: suyo });
    localStorage.removeItem(CLAVE_DE_GUARDADO);
    await probar();
    clic("#prueba-siguiente");
    clic("#prueba-siguiente");
    clic("#prueba-mia");
    expect(marcaGuardada()?.logo?.b).toBe(OTRO);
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
