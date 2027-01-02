// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LUGAR } from "./ayuda-de-pruebas";
import type { Camino, Estado } from "./camino";
import { LUGAR_DE_VERDAD } from "./lugares";
import { type Aparato, montar, type Pantalla } from "./pantalla";
import { TEXTOS } from "./textos";
import { CASA, NORA, TODAS } from "./todas-las-pantallas";

const H = "ab".repeat(32);
const ACCIONES = ["entrar", "dejarDeEsperar", "decirMiDireccion", "buscarMiDireccion", "mirarDeNuevo", "sacar", "elegir", "pegar", "todoDeUna", "confirmar", "confirmarLaSegunda", "probarDeNuevo", "pagarConOtra", "mandarElResto", "noMeLlego", "pedirAyuda", "firmarParaOtro", "anularElPedido", "sinLugar", "ayudar", "verPedido", "mandarElPedido", "volver", "empezarDeNuevo"] as const;
type Acciones = Record<(typeof ACCIONES)[number], ReturnType<typeof vi.fn>>;
let raiz: HTMLElement, hizo: Acciones, aparato: { [K in keyof Aparato]: NonNullable<Aparato[K]> & ReturnType<typeof vi.fn> }, pantalla: Pantalla;

const abrir = (o: { idioma?: "es" | "en"; verdad?: boolean; sinCompartir?: boolean } = {}): void => {
  document.body.innerHTML = '<svg id="logo"></svg><div id="pagina"></div>';
  raiz = document.getElementById("pagina") as HTMLElement;
  hizo = Object.fromEntries(ACCIONES.map((a) => [a, vi.fn()])) as Acciones;
  aparato = { compartir: vi.fn(() => Promise.resolve()), copiar: vi.fn(() => Promise.resolve()), loCopiado: vi.fn(() => Promise.resolve(NORA)), tieneElFoco: vi.fn(() => true) };
  pantalla = montar({ raiz, lugar: o.verdad ? LUGAR_DE_VERDAD : LUGAR, camino: { estado: { en: "inicio" }, ...hizo } as unknown as Camino, aparato: o.sinCompartir ? { ...aparato, compartir: null } : aparato, idioma: o.idioma ?? "es" });
};
beforeEach(() => abrir());
afterEach(() => {
  pantalla.irse();
  vi.useRealTimers();
});
const q = <E extends Element = HTMLElement>(s: string): E | null => raiz.querySelector<E>(s);
const botones = (): string[] => [...raiz.querySelectorAll("main button:not([hidden])")].map((b) => b.textContent ?? "");
const tocar = (texto: string): void => {
  const b = [...raiz.querySelectorAll("button")].find((x) => x.textContent?.includes(texto));
  if (!b) throw new Error(`no hay un botón ${texto}: ${botones().join(", ")}`);
  b.click();
};
const t = TEXTOS.es;

describe("cada pantalla", () => {
  it.each(Object.entries(TODAS))("%s: un título, una sola acción principal, y nunca sin algo para tocar", (nombre, e) => {
    for (const idioma of ["es", "en"] as const) {
      abrir({ idioma });
      pantalla.pintar(e);
      expect(raiz.querySelectorAll("h1"), nombre).toHaveLength(1);
      expect(q("h1")?.textContent?.trim()).not.toBe("");
      const esperando = e.en === "huella" || e.en === "trabajando";
      // Elegir a dónde tiene dos iguales. Mientras se espera no hay nada para tocar, y a la huella le aparece su salida.
      expect(raiz.querySelectorAll(".tecla").length, nombre).toBe(esperando || e.en === "a-donde" ? 0 : 1);
      if (!esperando) expect(botones().length, nombre).toBeGreaterThan(0);
      expect(raiz.querySelectorAll("img.llama")).toHaveLength(1);
      expect(q("img.llama")?.getAttribute("src")).toMatch(/^data:image\/webp/);
      expect(document.documentElement.lang).toBe(idioma);
      expect(document.activeElement).toBe(q("h1"));
      expect(raiz.textContent).not.toMatch(/undefined|null|\[object|NaN/);
    }
  });

  it.each([["listo-cuenta", "festeja"], ["ya-saco", "festeja"], ["en-camino", "anima"], ["tarda", "espera"], ["vacia", "preocupa"]])("en %s la llama %s: no festeja antes de que lleguen", (nombre, pose) => {
    pantalla.pintar(TODAS[nombre] as Estado);
    expect(q("img.llama")?.dataset.pose).toBe(pose);
  });

  it("no hay enlaces, marcos ni nada que traiga algo de afuera", () => {
    for (const e of Object.values(TODAS)) {
      pantalla.pintar(e);
      expect(raiz.querySelectorAll("a, iframe, form, link, script, object, embed, [style]")).toHaveLength(0);
      for (const i of raiz.querySelectorAll("[src]")) expect(i.getAttribute("src")).toMatch(/^data:/);
    }
  });
});

describe("arriba", () => {
  it("dice de quién es, y con la red de prueba que no son de verdad", () => {
    expect(q(".marca")?.textContent).toBe("Tinkazo");
    expect(q(".marca svg")?.id).toBe("");
    expect(q(".de-prueba")?.textContent).toBe(t.dePrueba);
    abrir({ verdad: true });
    expect(q(".de-prueba")).toBeNull();
  });

  it("se cambia de lengua sin perder lo que se pegó ni dónde se estaba", () => {
    pantalla.pintar(TODAS["pegar-casa"] as Estado);
    const campo = q<HTMLTextAreaElement>("textarea");
    if (campo) campo.value = CASA;
    tocar("English");
    expect(q("h1")?.textContent).toBe(TEXTOS.en.pegarT.casa);
    expect(q<HTMLTextAreaElement>("textarea")?.value).toBe(CASA);
    expect(q(".tecla")?.textContent).toBe(TEXTOS.en.seguir);
    expect(document.activeElement?.textContent).toBe("Español");
  });
});

describe("lo que hace cada botón", () => {
  it.each<[string, string, keyof Acciones, unknown[]]>([
    ["inicio", t.soyYo, "entrar", []],
    ["inicio", t.ayudarBoton, "ayudar", []],
    ["sin-cuenta", t.tengoLaDireccion, "decirMiDireccion", []],
    ["no-se-sabe", t.mirarDeNuevo, "mirarDeNuevo", []],
    ["no-se-sabe", t.conOtraCuenta, "entrar", []],
    ["hay", t.sacarTodo, "sacar", []],
    ["dudosa", "Sacar 20 dólares ahora", "sacar", []],
    ["a-donde", t.aMiCasa, "elegir", ["casa"]],
    ["pegar-de-base", t.esDeMiCasa, "elegir", ["casa", CASA]],
    ["pegar-de-una-casa", t.esDeMiCasa, "elegir", ["casa", ""]],
    ["vacia", t.conOtraCuenta, "entrar", []],
    ["ya-saco", t.volverAlPrincipio, "empezarDeNuevo", []],
    ["a-donde", t.aMiCuenta, "elegir", ["cuenta"]],
    ["a-donde", t.ningunaDeLasDos, "sinLugar", []],
    ["sin-lugar", t.entendido, "volver", []],
    ["hay-con-pedido", t.anularPedido, "anularElPedido", []],
    ["confirmar-prueba-cuenta", "Mandar 1 dólar", "confirmar", []],
    ["confirmar-prueba-cuenta", t.todoDeUna, "todoDeUna", []],
    ["confirmar-parece-casa", "Mandar 1 dólar", "confirmar", []],
    ["confirmar-parece-casa", t.esDeMiCasa, "elegir", ["casa"]],
    ["confirmar-parece-casa-todo", t.siMandar, "confirmar", []],
    ["llego-la-prueba-cuenta", t.siElResto, "mandarElResto", [NORA]],
    ["no-salio-no-abre", t.volverAlPrincipio, "empezarDeNuevo", []],
    ["sin-terminar", t.verLoQueQueda, "volver", []],
    ["sin-terminar-prueba", t.mandarAOtroLado, "volver", []],
    ["confirmar-cuenta", t.siMandar, "confirmar", []],
    ["confirmar-prueba", "Preparar 1 dólar", "confirmar", []],
    ["confirmar-prueba", t.todoDeUna, "todoDeUna", []],
    ["falta-una", "Mandar 20 dólares", "confirmarLaSegunda", []],
    ["falta-pagar", t.conVarial, "pagarConOtra", []],
    ["falta-pagar", t.pedirAyuda, "pedirAyuda", []],
    ["falta-pagar-ajeno", t.probarDeNuevo, "probarDeNuevo", []],
    ["para-otro", t.soyYo, "firmarParaOtro", []],
    ["no-se-sabe-si-salio", t.mirarDeNuevo, "mirarDeNuevo", []],
    ["no-se-sabe-si-salio", t.verLoQueQueda, "volver", []],
    ["no-se-sabe-si-salio-ajeno", t.ayudarAOtra, "ayudar", []],
    ["no-salio", t.probarDeNuevo, "volver", []],
    ["no-salio-ajeno", t.ayudarAOtra, "ayudar", []],
    ["en-camino-prueba", t.yaLoVeo, "mandarElResto", [CASA]],
    ["tarda-prueba", t.yaLoVeo, "mandarElResto", [CASA]],
    ["tarda-prueba", t.mandarAOtroLado, "volver", []],
    ["llego-la-prueba", t.siElResto, "mandarElResto", [CASA]],
    ["llego-la-prueba", t.noMeLlego, "noMeLlego", []],
    ["ayudar-ver", t.mandarlo, "mandarElPedido", []],
  ])("en %s, %s", (pantallaDe, boton, accion, con) => {
    pantalla.pintar(TODAS[pantallaDe] as Estado);
    tocar(boton);
    expect(hizo[accion]).toHaveBeenCalledTimes(1);
    expect(hizo[accion]).toHaveBeenCalledWith(...con);
    expect(Object.values(hizo).reduce((n, f) => n + f.mock.calls.length, 0)).toBe(1);
  });

  it("donde no salió por una cuenta ajena, no se ofrece pedir ayuda", () => {
    pantalla.pintar(TODAS["falta-pagar-ajeno"] as Estado);
    expect(botones()).not.toContain(t.pedirAyuda);
  });

  it("a quien ayuda no se le habla de sus dólares", () => {
    const ajenas = Object.entries(TODAS).filter(([, e]) => "ajeno" in e && e.ajeno);
    expect(ajenas.length).toBeGreaterThan(3);
    for (const idioma of ["es", "en"] as const) {
      abrir({ idioma });
      for (const [nombre, e] of ajenas) {
        pantalla.pintar(e);
        expect(raiz.querySelector("main")?.textContent, nombre).not.toMatch(/tus dólares|tu cuenta|your dollars|your account/i);
      }
    }
  });
});

describe("pegar", () => {
  it("con el cuadro vacío la tecla trae lo copiado y sigue sola", async () => {
    pantalla.pintar(TODAS["pegar-casa"] as Estado);
    expect(q(".tecla")?.textContent).toBe(t.pegar);
    tocar(t.pegar);
    await vi.waitFor(() => expect(hizo.pegar).toHaveBeenCalledWith(NORA));
  });

  it("si el navegador no deja, dice cómo hacerlo a mano", async () => {
    aparato.loCopiado.mockRejectedValue(new Error("no"));
    pantalla.pintar(TODAS["pegar-casa"] as Estado);
    tocar(t.pegar);
    await vi.waitFor(() => expect(q("[role=status]")?.textContent).toBe(t.pegarAMano));
    expect(document.activeElement).toBe(q("textarea"));
    expect(hizo.pegar).not.toHaveBeenCalled();
  });

  it("con algo escrito la tecla sigue, y Enter también", () => {
    pantalla.pintar(TODAS["pegar-casa"] as Estado);
    const campo = q<HTMLTextAreaElement>("textarea") as HTMLTextAreaElement;
    campo.value = CASA;
    campo.dispatchEvent(new Event("input"));
    expect(q(".tecla")?.textContent).toBe(t.seguir);
    tocar(t.seguir);
    campo.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", cancelable: true }));
    expect(hizo.pegar.mock.calls).toEqual([[CASA], [CASA]]);
    expect(aparato.loCopiado).not.toHaveBeenCalled();
  });

  it("la falla queda atada al cuadro, para quien usa lector de pantalla", () => {
    pantalla.pintar(TODAS["pegar-de-base"] as Estado);
    expect(q("textarea")?.getAttribute("aria-invalid")).toBe("true");
    expect(document.getElementById(q("textarea")?.getAttribute("aria-describedby") ?? "")?.textContent).toBe(t.falla["es-de-base"]);
    expect(q("label")?.getAttribute("for")).toBe(q("textarea")?.id);
  });

  it("una dirección de otra clase se explica según a dónde iba", () => {
    pantalla.pintar({ en: "pegar", por: "casa", texto: "x", falla: "no-es" });
    expect(q("#falla")?.textContent).toBe(t.noEsDeBase);
    pantalla.pintar({ en: "pegar", por: "cuenta", texto: "x", falla: "no-es" });
    expect(q("#falla")?.textContent).toBe(t.falla["no-es"]);
  });
});

describe("lo que se dice en cada caso", () => {
  const dice = (nombre: string): string => {
    pantalla.pintar(TODAS[nombre] as Estado);
    return q("main")?.textContent ?? "";
  };

  it("el motivo se lee con el título, que es donde va el foco", () => {
    const leido = (e: Estado): string => {
      pantalla.pintar(e);
      return (document.activeElement?.getAttribute("aria-describedby") ?? "").split(" ").map((id) => document.getElementById(id)?.textContent ?? "").join(" ");
    };
    expect(leido(TODAS["pegar-de-base"] as Estado)).toBe(t.falla["es-de-base"]);
    expect(leido(TODAS["inicio-aviso"] as Estado)).toBe(t.aviso["no-se-completo"]);
    expect(leido({ ...(TODAS["confirmar-prueba-cuenta"] as Extract<Estado, { en: "confirmar" }>), aviso: "paso-el-tiempo" })).toBe(`${t.aviso["paso-el-tiempo"]} ${t.sinSaberConPrueba}`);
    pantalla.pintar(TODAS.hay as Estado);
    expect(q("h1")?.hasAttribute("aria-describedby")).toBe(false);
  });

  it("qué es una casa de cambio, y que sin ninguna se puede esperar", () => {
    expect(dice("a-donde")).toContain(t.aMiCasaPara);
    expect(dice("sin-lugar")).toMatch(/siguen en tu cuenta y no vencen.*casa de cambio que reciba USDC por Base/);
  });

  it("en la dirección de la propia cuenta, una clave secreta se avisa como en los otros cuadros", () => {
    expect(dice("mi-direccion-secreta")).toContain(t.falla.secreta);
    expect(dice("mi-direccion-secreta")).not.toContain(t.miDireccionMal);
    expect(dice("mi-direccion")).toContain(t.miDireccionMal);
  });

  it("del dólar de prueba dice cuánto llega de verdad", () => {
    expect(dice("llego-la-prueba")).toContain("¿Ya ves 94 centavos en tu casa de cambio?");
    expect(dice("llego-la-prueba")).toContain("menos 6 centavos del envío");
    expect(dice("no-llego")).toContain("un envío de 94 centavos");
    expect(dice("llego-la-prueba-cuenta")).toContain("¿Ya ves 1 dólar en tu otra cuenta?");
    expect(dice("no-llego-cuenta")).toContain(t.noLlegoCuenta);
  });

  it("una cuenta vacía dice primero que puede ser porque ya los mandó", () => expect(dice("vacia")).toContain("En esta cuenta no hay dólaresSi ya los mandaste, es por eso."));

  it("el pedido que pasó se recuerda con cuánto, a dónde y hasta cuándo", () => {
    for (const nombre of ["hay-con-pedido", "confirmar-con-pedido"]) expect(dice(nombre)).toContain(t.pedidoVivo("20 dólares", NORA.slice(-4), "2 horas"));
    expect(dice("hay-con-pedido")).toContain(t.haySolo);
    expect(dice("hay")).not.toContain(t.haySolo);
  });

  it("si la cuenta parece de una casa de cambio lo avisa arriba, sin darlo por cierto, y no ofrece mandar todo de una", () => {
    for (const [nombre, aviso] of [["confirmar-parece-casa", t.pareceDeUnaCasaConPrueba], ["confirmar-parece-casa-todo", t.pareceDeUnaCasa]] as const) {
      expect(dice(nombre)).not.toContain(t.falla["de-una-casa"]);
      expect(q("h1")?.nextElementSibling?.textContent).toBe(aviso);
      expect(q("h1")?.nextElementSibling?.className).toBe("falla");
      expect(botones()).toContain(t.otraDireccion);
      expect(botones()).not.toContain(t.todoDeUna);
    }
  });

  it("si ya mandaron el pedido que pasó, lo dice y no ofrece anularlo", () => {
    expect(dice("hay-pedido-mandado")).toContain(t.aviso["pedido-mandado"]);
    expect(botones()).toEqual([t.sacarTodo]);
  });

  it("si no terminan de llegar, se copian los datos para que los termine cualquiera", async () => {
    dice("sin-terminar");
    expect(botones()).toEqual([t.copiarDatos, t.copiarComprobante, t.verLoQueQueda]);
    tocar(t.copiarDatos);
    await vi.waitFor(() => expect(aparato.copiar).toHaveBeenCalledWith(`${t.paraTerminar}\n\nreceiveMessage`));
  });
});

describe("confirmar", () => {
  it("muestra la dirección entera, y pide comparar su principio y su final", () => {
    pantalla.pintar(TODAS["confirmar-casa"] as Estado);
    expect(q(".direccion")?.textContent).toBe(CASA);
    expect([...raiz.querySelectorAll(".punta")].map((p) => p.textContent)).toEqual(["0x5aAe", "eAed"]);
    expect(raiz.textContent).not.toContain(t.compara("0x5aAe", "eAed"));
    pantalla.pintar(TODAS["confirmar-prueba"] as Estado);
    expect(raiz.textContent).toContain(t.compara("0x5aAe", "eAed"));
    pantalla.pintar(TODAS["confirmar-casa"] as Estado);
    expect(raiz.textContent).toContain("Te llegan 19,94 dólares. El envío cuesta 6 centavos.");
    expect(raiz.textContent).toContain(t.sinControl("0x5aAe", "eAed"));
    expect(raiz.textContent).toContain(t.sinVuelta);
  });
});

describe("en camino por el puente", () => {
  const dice = (nombre: string): string => {
    pantalla.pintar(TODAS[nombre] as Estado);
    return q("main")?.textContent ?? "";
  };

  it("con todo mandado pide copiar el comprobante antes de cerrar. Con el dólar que va primero no se habla de cerrar: el resto sigue en la cuenta", () => {
    expect(dice("en-camino")).toContain("Copiá el comprobante antes de cerrar esta página");
    pantalla.pintar({ ...(TODAS["en-camino"] as Extract<Estado, { en: "listo" }>), comprobante: null });
    expect(q("main")?.textContent).toContain(t.enCaminoSinComprobante);
    for (const nombre of ["en-camino-prueba", "tarda-prueba"]) {
      expect(dice(nombre)).toContain("El resto sigue en tu cuenta");
      expect(dice(nombre)).not.toMatch(/cerrar|Van en camino|Siguen/);
    }
  });

  it("si tarda da el comprobante, y nunca ofrece mandar lo mismo otra vez", () => {
    expect(dice("tarda")).toContain(t.tarda);
    expect(botones()).toEqual([t.copiarComprobante, t.verLoQueQueda]);
    dice("tarda-prueba");
    expect(botones()).toEqual([t.copiarComprobante, t.yaLoVeo, t.mandarAOtroLado]);
  });
});

describe("la ventana que no apareció", () => {
  const ofrece = (): boolean => !(raiz.querySelector("main button") as HTMLButtonElement).hidden;
  beforeEach(() => void vi.useFakeTimers());

  it("si la página no perdió el foco, a los pocos segundos se ofrece pedirla de nuevo", () => {
    pantalla.pintar({ en: "huella" });
    vi.advanceTimersByTime(7_000);
    expect(ofrece()).toBe(false);
    vi.advanceTimersByTime(2_000);
    expect(ofrece()).toBe(true);
    // Y se anuncia, para quien no lo ve aparecer.
    expect(q("[role=status]")?.textContent).toBe(t.siNoAparecio);
    tocar(t.noAparecio);
    expect(hizo.dejarDeEsperar).toHaveBeenCalledTimes(1);
  });

  it("con la ventana abierta no se apura a nadie, y a los treinta segundos hay salida igual", () => {
    aparato.tieneElFoco.mockReturnValue(false);
    pantalla.pintar({ en: "huella" });
    vi.advanceTimersByTime(28_000);
    expect(ofrece()).toBe(false);
    vi.advanceTimersByTime(3_000);
    expect(ofrece()).toBe(true);
  });
});

describe("lo que se demora", () => {
  beforeEach(() => void vi.useFakeTimers());
  const abajo = (): string | null | undefined => q("main [role=status]")?.textContent;

  it.each([["mandando", "siCerras", "siCerrasTarda"], ["buscando", "unosSegundos", "sigueTardando"]] as const)("%s: a los quince segundos lo dice", (nombre, antes, despues) => {
    pantalla.pintar(TODAS[nombre] as Estado);
    vi.advanceTimersByTime(14_000);
    expect(abajo()).toBe(t[antes]);
    vi.advanceTimersByTime(2_000);
    expect(abajo()).toBe(t[despues]);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("si ya se pasó a otra pantalla, no toca nada", () => {
    pantalla.pintar(TODAS.mandando as Estado);
    pantalla.pintar(TODAS["listo-cuenta"] as Estado);
    const dice = raiz.textContent;
    vi.advanceTimersByTime(20_000);
    expect(raiz.textContent).toBe(dice);
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("copiar y pasar", () => {
  it("el comprobante de Stellar y el de Base van cada uno con su dirección", async () => {
    pantalla.pintar(TODAS["listo-cuenta"] as Estado);
    tocar(t.copiarComprobante);
    await vi.waitFor(() => expect(q("[role=status]")?.textContent).toBe(t.copiado));
    expect(aparato.copiar).toHaveBeenLastCalledWith(`${LUGAR.mirar.stellar}${H}`);
    pantalla.pintar({ ...(TODAS["no-llego"] as Extract<Estado, { en: "no-llego" }>), comprobante: `0x${H}` });
    tocar(t.copiarComprobante);
    expect(aparato.copiar).toHaveBeenLastCalledWith(`${LUGAR.mirar.base}0x${H}`);
  });

  it("si no se puede copiar, el texto queda a la vista para hacerlo a mano", async () => {
    aparato.copiar.mockRejectedValue(new Error("no"));
    pantalla.pintar(TODAS["listo-cuenta"] as Estado);
    tocar(t.copiarComprobante);
    await vi.waitFor(() => expect(q("pre")?.textContent).toBe(`${LUGAR.mirar.stellar}${H}`));
  });

  it("el pedido sale por el compartir del teléfono, con cómo usarlo. Sin eso, se copia", async () => {
    pantalla.pintar(TODAS.pedido as Estado);
    tocar(t.compartirPedido);
    const dijo = String(aparato.compartir.mock.calls[0]?.[0]);
    expect(dijo).toContain("SALIDA-PRUEBA1.AAAA.FIN");
    expect(dijo).toContain(LUGAR.direccion);
    expect(dijo).toContain(t.ayudarBoton);
    abrir({ sinCompartir: true });
    pantalla.pintar(TODAS.pedido as Estado);
    tocar(t.copiarPedido);
    await vi.waitFor(() => expect(aparato.copiar).toHaveBeenCalledWith(dijo));
  });

  it("cerrar el compartir no es una falla", async () => {
    aparato.compartir.mockRejectedValue(Object.assign(new Error("no"), { name: "AbortError" }));
    pantalla.pintar(TODAS.pedido as Estado);
    tocar(t.compartirPedido);
    await new Promise((r) => setTimeout(r, 5));
    expect(aparato.copiar).not.toHaveBeenCalled();
    expect(q("[role=status]")?.textContent).toBe("");
  });
});
