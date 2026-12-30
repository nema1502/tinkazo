// @vitest-environment jsdom
// Lo que se toca del evento con nombre (#854): la cinta de arriba y su ventana, con el código del servicio de enlaces detrás.
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { servicioDeVerdad } from "../nombre/ayuda-de-pruebas";

vi.mock("../ui/qr", () => ({ pintarQr: vi.fn(async (img: HTMLImageElement, texto: string) => ((img.dataset.lleva = texto), true)) }));

/** Con la batería entera corriendo a la vez, un segundo no siempre alcanza. */
const pronto = (f: () => unknown) => vi.waitFor(f, { timeout: 10_000 });
const mandado = vi.fn();
let s: Awaited<ReturnType<typeof servicioDeVerdad>>;
let ahora = Date.UTC(2030, 0, 1), soltar: () => void = () => undefined;
const $ = <E extends HTMLElement = HTMLElement>(q: string): E | null => document.querySelector<E>(q);
const boton = (dice: string): HTMLButtonElement => {
  const b = [...document.querySelectorAll("button")].find((x) => x.textContent === dice);
  if (!b) throw new Error(`falta el botón ${dice}`);
  return b;
};
const turno = async (): Promise<void> => {
  for (let i = 0; i < 3; i++) await new Promise((r) => setTimeout(r, 0));
};

let cuenta = "";
async function montar(): Promise<typeof import("./juntar")> {
  vi.resetModules();
  document.body.innerHTML = `<div class="mu-hoja"><div class="mu-escena" id="escena"><div id="despues"></div></div></div><p id="sig-aviso"></p>`;
  (await import("../i18n")).setLang("es");
  (await import("./cual")).conQuienOrganiza(() => cuenta);
  const { engancharElEvento } = await import("./enganche");
  const e = engancharElEvento($("#escena") as HTMLElement, $(".mu-hoja") as HTMLElement, []);
  soltar = () => e.soltar();
  await import("./cinta");
  await turno();
  return import("./juntar");
}

beforeEach(async () => {
  ahora += 40 * 86_400_000;
  vi.spyOn(Date, "now").mockImplementation(() => ahora);
  localStorage.clear();
  sessionStorage.clear();
  mandado.mockReset();
  cuenta = "";
  s = await servicioDeVerdad();
  vi.stubGlobal("fetch", s.fetch);
  vi.stubGlobal("CompressionStream", undefined);
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: q.includes("reduced-motion"), media: q, addEventListener: () => undefined, removeEventListener: () => undefined }));
  vi.stubGlobal("open", (u: string) => (mandado(decodeURIComponent(u)), { opener: null }));
  vi.stubEnv("VITE_NOMBRES", "1");
});
afterEach(async () => {
  soltar();
  // Lo que quedó viajando termina acá, y no en la prueba que sigue.
  localStorage.clear();
  s.sinInternet(false);
  const { sacarLaDireccion } = await import("./juntar");
  await sacarLaDireccion();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  document.body.innerHTML = "";
  for (const a of [...document.body.attributes]) document.body.removeAttribute(a.name);
});

describe("la cinta del evento", () => {
  it("propone solo el título explícito y común de Luma sin pedir una dirección", async () => {
    await montar();
    const { proponerEvento } = await import("./luma");
    const table = { columns: ["name", "event_name"], rows: [["Ana", "Feria Sur"], ["Leo", "Feria Sur"]] };
    const nombre = () => $("#evento-cinta b")?.textContent;
    const dia = nombre();
    proponerEvento(table);
    expect(nombre()).toBe("Feria Sur");
    proponerEvento({ ...table, rows: [["Ana", "Feria Sur"], ["Leo", "Otro"]] });
    expect(nombre()).toBe(dia);
    proponerEvento({ ...table, columns: ["name", "email"] });
    expect(nombre()).toBe(dia);
    proponerEvento(table);
    proponerEvento();
    expect(nombre()).toBe(dia);
    proponerEvento(table);
    boton("Usar").click();
    expect($<HTMLInputElement>("#evento-nombre")?.value).toBe("Feria Sur");
    expect(s.pedidos).toEqual([]);
    boton("Usar este nombre").click();
    await pronto(() => expect($("#evento-cinta small")?.textContent).toContain(location.host));
    proponerEvento({ ...table, rows: [["Ana", "Otro"]] });
    expect(nombre()).toBe("Feria Sur");
  });

  it("el nombre propuesto desde Luma sigue al entrar a la cuenta, y se va si después entra otra persona", async () => {
    await montar();
    const { proponerEvento } = await import("./luma");
    const nombre = () => $("#evento-cinta b")?.textContent, dia = nombre();
    const entra = (quien: string): void => {
      cuenta = quien;
      document.dispatchEvent(new Event("tinkazo:cuenta"));
    };
    proponerEvento({ columns: ["name", "event_name"], rows: [["Ana", "Feria Sur"]] });
    entra("GANA");
    expect(nombre()).toBe("Feria Sur");
    entra("GBETO");
    expect(nombre()).toBe(dia);
  });

  it("con los nombres apagados, o en el modo stand, no hay cinta", async () => {
    vi.stubEnv("VITE_NOMBRES", "");
    await montar();
    expect($(".ea-lugar")).toBeNull();
    vi.stubEnv("VITE_NOMBRES", "1");
    document.body.dataset.stand = "1";
    await montar();
    expect($(".ea-lugar")).toBeNull();
  });

  it("va primero y trae un nombre puesto: Usar dice cómo queda la dirección y quién la ve, y recién el otro toque la hace pública", async () => {
    await montar();
    const lugar = $("#escena")?.firstElementChild, propuesto = $("#evento-cinta b")?.textContent ?? "";
    expect(lugar?.className).toBe("ea-lugar");
    expect(propuesto).toMatch(/^Sorteo del \S+$/);
    // Para qué es, antes de tocar nada.
    expect($("#evento-cinta small")?.textContent).toBe("Evento con enlace");
    expect(s.pedidos).toEqual([]);
    boton("Usar").click();
    const queda = $(".ea-queda")?.textContent;
    expect(queda).toMatch(new RegExp(`^${location.host}/sorteo-del-[a-z]+-[2-9]{4}$`));
    expect($("#mundo-evento")?.textContent).toContain("Quien la escriba o la adivine ve quién ganó y la lista");
    expect(document.activeElement?.id).toBe("evento-usar-este");
    expect(s.pedidos).toEqual([]);
    boton("Usar este nombre").click();
    await pronto(() => expect($("#evento-cinta small")?.textContent).toBe(queda));
    expect($("#mundo-evento")?.hasAttribute("open")).toBe(true);
    const abre = `${location.origin}/${$("#mundo-evento .nom-dir b")?.textContent}`;
    expect($(".ea-qr")?.dataset.lleva).toBe(abre);
    // Como todo código, se toca y se abre a pantalla completa.
    expect([$(".ea-qr")?.getAttribute("role"), $(".ea-qr")?.getAttribute("aria-label")]).toEqual(["button", "Código QR para seguir el sorteo. Agrandar"]);
    // Una sola acción grande.
    expect([...document.querySelectorAll("#mundo-evento .mu-tecla")].map((b) => b.textContent)).toEqual(["Mandar"]);
    boton("Mandar").click();
    expect(mandado.mock.calls[0]?.[0]).toContain(abre);
    expect(mandado.mock.calls[0]?.[0]).toContain(propuesto);
    expect($("#mundo-evento")?.textContent).toContain("Quien la escriba o la adivine ve quién ganó y la lista");
  });

  it("tocar el nombre deja cambiarlo, dice cómo va a quedar la dirección y quién la puede ver, y recién al usarlo sale algo", async () => {
    await montar();
    $("#evento-cinta")?.click();
    const campo = $<HTMLInputElement>("#evento-nombre") as HTMLInputElement;
    expect(document.activeElement).toBe(campo);
    campo.value = "Cumple de Ana";
    campo.dispatchEvent(new Event("input", { bubbles: true }));
    expect($(".ea-queda")?.textContent).toBe(`${location.host}/cumple-de-ana`);
    expect($("#mundo-evento")?.textContent).toContain("Quien la escriba o la adivine");
    expect(s.pedidos).toEqual([]);
    campo.form?.requestSubmit();
    await pronto(() => expect($("#evento-cinta small")?.textContent).toBe(`${location.host}/cumple-de-ana`));
    expect($("#evento-cinta b")?.textContent).toBe("Cumple de Ana");
  });

  it("si la dirección es de otro, ofrece dos y un toque alcanza", async () => {
    const { ponerNombre } = await import("../nombre/mio"), { acortar } = await import("../enlace-corto");
    s.desde("200.1.1.1");
    const otro = await acortar(`${location.origin}/verificar.html#uNADA`);
    if (!otro?.borrar) throw new Error("falta el enlace");
    await ponerNombre("noche", "feria", { id: otro.id, clave: otro.corto.split("#")[1] ?? "", permiso: otro.borrar });
    localStorage.clear();
    s.desde("190.1.1.1");
    const j = await montar();
    j.empezar("Feria");
    await pronto(() => expect($("#evento-cinta small")?.textContent).toBe("Elegí tu dirección"));
    $("#evento-cinta")?.click();
    const otras = [...document.querySelectorAll<HTMLButtonElement>(".nom-otra")];
    expect(otras).toHaveLength(2);
    // Elegir es lo único que se ofrece: todavía no hay una dirección que muestre los sorteos que siguen.
    expect([$(".ea-qr"), document.querySelectorAll("#mundo-evento .mu-tecla").length]).toEqual([null, 0]);
    const elegida = otras[0]?.textContent;
    otras[0]?.click();
    await pronto(() => expect($("#evento-cinta small")?.textContent).toBe(elegida));
  });

  it("desde el toque de Sellar hasta que se vio todo no se toca: con nombre solo lo dice, y sin nombre no aparece nada", async () => {
    const j = await montar();
    const { app } = await import("../state"), { marcarTocoSellar } = await import("../ui/logo-a-tiempo");
    marcarTocoSellar(true);
    document.body.setAttribute("data-mundo-sella", "");
    await turno();
    expect($(".ea-lugar")?.childElementCount).toBe(0);
    marcarTocoSellar(false);
    document.body.removeAttribute("data-mundo-sella");
    await turno();
    j.empezar("Feria");
    await j.ponerAlDia();
    app.frozen = { names: ["Ana", "Beto"] } as never;
    document.body.setAttribute("data-mundo-despues", "");
    await turno();
    const cinta = $<HTMLButtonElement>("#evento-cinta");
    expect([cinta?.disabled, cinta?.querySelector("b")?.textContent]).toEqual([true, "Feria"]);
    cinta?.click();
    expect($("#mundo-evento")?.hasAttribute("open")).toBe(false);
    expect(document.body.style.getPropertyValue("--evento")).toBe('"Feria"');
    document.body.setAttribute("data-mundo-salio", "");
    await turno();
    expect($<HTMLButtonElement>("#evento-cinta")?.disabled).toBe(false);
    app.frozen = null;
  });

  it("entre un premio y el que sigue no aparece nada nuevo ni se abre nada", async () => {
    const j = await montar(), { app } = await import("../state");
    const premios = { winners: [0, 1, 2], beacon: { round: 5 } };
    app.frozen = { names: ["Ana", "Beto", "Nora"], prize: "1. Termo 2. Polera 3. Bici" } as never;
    app.drawn = { ...premios, revelados: 1 } as never;
    document.body.setAttribute("data-mundo-despues", "");
    document.body.setAttribute("data-mundo-salio", "");
    await turno();
    expect($(".ea-lugar")?.childElementCount).toBe(0);
    // Con todos ya vistos, se ofrece.
    app.drawn = { ...premios, revelados: 3 } as never;
    document.dispatchEvent(new Event("tinkazo:show"));
    expect(boton("Usar")).toBeTruthy();
    // Con nombre, entre premio y premio se lee y no se toca.
    j.empezar("Feria");
    await j.ponerAlDia();
    app.drawn = { ...premios, revelados: 2 } as never;
    document.dispatchEvent(new Event("tinkazo:show"));
    expect($<HTMLButtonElement>("#evento-cinta")?.disabled ?? true).toBe(true);
    $("#evento-cinta")?.click();
    expect($("#mundo-evento")?.hasAttribute("open")).toBe(false);
    app.frozen = app.drawn = null;
  });

  it("al recargar, la cuenta llega después: lo que faltaba se pide ahí", async () => {
    cuenta = "GANA";
    const antes = await montar();
    s.sinInternet(true);
    antes.empezar("Feria");
    await antes.ponerAlDia();
    soltar();
    s.sinInternet(false);
    cuenta = "";
    await montar();
    expect($("#evento-cinta")?.textContent).not.toContain("Feria");
    cuenta = "GANA";
    document.dispatchEvent(new Event("tinkazo:cuenta"));
    await pronto(() => expect($("#evento-cinta small")?.textContent).toBe(`${location.host}/feria`));
  });

  it("sacar la dirección lleva dos toques, dice antes lo que pasa, y después se puede poner otra vez", async () => {
    const j = await montar();
    j.empezar("Feria");
    await j.ponerAlDia();
    $("#evento-cinta")?.click();
    boton("Sacar la dirección").click();
    expect($("#mundo-evento")?.textContent).toContain("Esa dirección deja de abrir.");
    expect(document.activeElement?.textContent).toBe("Sí, sacarla");
    boton("Sí, sacarla").click();
    await pronto(() => expect($("#mundo-evento")?.textContent).toContain("Este evento no tiene dirección."));
    expect([$(".ea-qr"), [...document.querySelectorAll("#mundo-evento .mu-tecla")].map((b) => b.textContent)]).toEqual([null, ["Ponerle una dirección"]]);
    // La que se va a poner se ve antes del toque.
    expect($("#mundo-evento .nom-placa.borrador b")?.textContent).toBe("feria");
    boton("Ponerle una dirección").click();
    await pronto(() => expect($("#mundo-evento .nom-dir b")?.textContent).toBe("feria"));
  });

  it("sin dirección, cambiar el nombre no muestra ninguna ni la pide", async () => {
    const j = await montar();
    j.empezar("Feria");
    await j.ponerAlDia();
    expect(await j.sacarLaDireccion()).toBe(true);
    $("#evento-cinta")?.click();
    boton("Cambiar el nombre").click();
    const campo = $<HTMLInputElement>("#evento-nombre") as HTMLInputElement, antes = s.pedidos.length;
    campo.value = "Feria del libro";
    campo.dispatchEvent(new Event("input", { bubbles: true }));
    expect([$("#mundo-evento .nom-placa"), $("#mundo-evento")?.textContent?.includes("Quien la escriba")]).toEqual([null, false]);
    boton("Usar este nombre").click();
    await j.ponerAlDia();
    expect([$("#evento-cinta b")?.textContent, s.pedidos.length - antes, $("#mundo-evento")?.textContent?.includes("Este evento no tiene dirección.")]).toEqual(["Feria del libro", 0, true]);
  });

  it("si la página no se pudo actualizar lo dice, y se prueba con un toque", async () => {
    const j = await montar();
    j.empezar("Feria");
    await j.ponerAlDia();
    $("#evento-cinta")?.click();
    s.sinInternet(true);
    await j.ponerAlDia();
    expect($("#mundo-evento")?.textContent).toContain("Tu página todavía no muestra lo último.");
    s.sinInternet(false);
    boton("Probar de nuevo").click();
    await j.ponerAlDia();
    expect($("#mundo-evento")?.textContent).not.toContain("todavía no muestra");
  });

  it("sin dirección y pasadas muchas horas, la ventana pregunta si sigue en vez de decir que la prepara", async () => {
    const j = await montar();
    s.sinInternet(true);
    j.empezar("Feria");
    await j.ponerAlDia();
    s.sinInternet(false);
    soltar();
    ahora += 80 * 60 * 60_000;
    await montar();
    $("#evento-cinta")?.click();
    expect($("#mundo-evento .ea-espera")).toBeNull();
    boton("Sí, es este evento").click();
    await pronto(() => expect($("#mundo-evento .nom-dir b")?.textContent).toBe("feria"));
  });

  it("Otro evento deja escribir el que sigue y ofrece volver al de antes", async () => {
    const j = await montar();
    j.empezar("Feria");
    await j.ponerAlDia();
    await turno();
    $("#evento-cinta")?.click();
    boton("Otro evento").click();
    expect(document.activeElement?.id).toBe("evento-nombre");
    expect($("#mundo-evento")?.textContent).toContain(`${location.host}/feria sigue abriendo.`);
    boton("Seguir con Feria").click();
    expect($("#evento-cinta b")?.textContent).toBe("Feria");
  });

  it("con la dirección de antes todavía abierta lo dice, y se puede sacar", async () => {
    const j = await montar();
    j.empezar("Feria");
    await j.ponerAlDia();
    j.renombrar("Banco Union");
    await j.ponerAlDia();
    $("#evento-cinta")?.click();
    const dice = $("#mundo-evento")?.textContent;
    expect(dice).toContain("Esa dirección no se puede usar. Elegí una:");
    expect(dice).toContain(`${location.host}/feria sigue abriendo.`);
    boton("Sacar la dirección").click();
    boton("Sí, sacarla").click();
    await pronto(() => expect($("#mundo-evento")?.textContent).toContain("Este evento no tiene dirección."));
    expect($("#mundo-evento")?.textContent).not.toContain("sigue abriendo");
  });

  it("después de muchas horas pregunta si sigue y dice cuántos se suman, y un toque lo pone al día", async () => {
    const j = await montar(), { proofUrl } = await import("../protocol/proof"), { eventoDeAhora } = await import("./cual");
    const sale = async (n: number): Promise<{ enlace: string; ganadores: string[] }> => ({ enlace: await proofUrl({ v: 1, names: ["Ana", "Beto"], prize: "Termo", round: n, sealedAt: n } as never), ganadores: ["Ana"] });
    j.empezar("Feria");
    await j.juntar(await sale(1));
    await j.ponerAlDia();
    ahora += 13 * 60 * 60_000;
    document.documentElement.lang = "en";
    document.documentElement.lang = "es";
    await turno();
    expect($("#evento-cinta small")?.textContent).toBe("¿Sigue este evento?");
    await j.juntar(await sale(2), `?${eventoDeAhora()?.id}`);
    expect($("#evento-cinta small")?.textContent).toBe("¿Sigue? Por sumar: 1");
    $("#evento-cinta")?.click();
    expect($("#mundo-evento")?.textContent).toContain("Si sigue, se suman los sorteos que hiciste después: 1.");
    $<HTMLButtonElement>("#mundo-evento .mu-cerrar")?.click();
    await turno();
    boton("Sigue").click();
    await pronto(() => expect($("#evento-cinta small")?.textContent).toBe(`${location.host}/feria`));
  });

  it("con la página abierta, preguntar si sigue llega solo antes de sellar: al volver a ella, y también si nadie se movió", async () => {
    const deVerdad = globalThis.setTimeout, largos: Array<[f: () => void, ms: number]> = [];
    vi.stubGlobal("setTimeout", (f: () => void, ms = 0) => (ms > 3_600_000 ? largos.push([f, ms]) : deVerdad(f, ms)));
    const j = await montar(), { proofUrl } = await import("../protocol/proof"), { PAUSA_MS } = await import("./cual"), chico = (): string => $("#evento-cinta small")?.textContent ?? "";
    j.empezar("Feria");
    await j.juntar({ enlace: await proofUrl({ v: 1, names: ["Ana", "Beto"], prize: "Termo", round: 1, sealedAt: 1 } as never), ganadores: ["Ana"] });
    await j.ponerAlDia();
    await pronto(() => expect(chico()).toBe(`${location.host}/feria`));
    ahora += PAUSA_MS + 1;
    document.dispatchEvent(new Event("visibilitychange"));
    expect(chico()).toBe("¿Sigue este evento?");
    boton("Sigue").click();
    await pronto(() => expect(chico()).toBe(`${location.host}/feria`));
    const [corre, ms] = largos.at(-1) ?? [() => undefined, 0];
    expect(ms).toBeGreaterThan(PAUSA_MS);
    ahora += ms;
    corre();
    expect(chico()).toBe("¿Sigue este evento?");
  });

  it("cambia de idioma con la página", async () => {
    await montar();
    (await import("../i18n")).setLang("en");
    await turno();
    expect($("#evento-cinta b")?.textContent).toMatch(/^\w+ draw$/);
    expect(boton("Use")).toBeTruthy();
  });
});

describe("el nombre con quien ganó", () => {
  it("les deja su lugar a Cerrar y al sonido, y en el celular parado tiene su propio renglón (se mide en scripts/probar-evento.mjs)", () => {
    const css = readFileSync("src/evento-ahora/cinta.css", "utf8");
    expect(css).toMatch(/\n\.sg::after \{ --de: calc\([^;]*\+ var\(--sg-son, 0px\)\);[^}]*max-width: calc\(100% - var\(--iz\) - var\(--de\)\)/);
    // Con una sola persona, el lugar es el que le guarda la escena, que cuenta con su letra y su alto (disposicion.ts).
    expect(css).toMatch(/\n\.sg-gano::after \{[^}]*top: var\(--sg-ey\);[^}]*max-width: calc\(50vw - 29vh - 12px - var\(--iz\)\)/);
    expect(css).toMatch(/\n\.sg::after \{[^}]*padding: \.3em \.9em \.4em;[^}]*font-size: clamp\(16px, 1\.5vw, 30px\);[^}]*line-height: 1\.2;/);
    // Con todos juntos en un celular, sin el QR usa el lugar que él deja: en el Amigo secreto se cortaba hasta el nombre que viene puesto.
    expect(css).toMatch(/@media \(max-width: 699px\) \{ \.sg-todos::after \{ --iz: 12px; \} \}/);
    // Con el logo al costado, el sonido lo corre: el nombre cuenta los dos.
    expect(css).toMatch(/\.sg-todos:has\(\.sg-logo\)::after \{[^}]*--de: calc\([^;]*var\(--sg-son, 0px\) \+ 34vw/);
  });
});

describe("los textos", () => {
  it("están en los dos idiomas, sin signos raros ni palabras de apuesta", async () => {
    const { TEXTOS_DEL_EVENTO: T } = await import("./textos");
    expect(Object.keys(T.es)).toEqual(Object.keys(T.en));
    for (const x of [...Object.values(T.es), ...Object.values(T.en)]) expect(x).not.toMatch(/[;\u00ab\u00bb\u00b7\u2014\u2013\u2192]|\brifa|raffle|ticket|boleto|loter|apuesta/i);
    for (const x of Object.values(T.en)) expect(x).toMatch(/^[\x20-\x7e]+$/);
  });
});
