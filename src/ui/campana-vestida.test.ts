// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * La cara nueva del panel de una campaña: agrega dibujos y nada más. Lo que el panel dice y lo que se puede tocar tiene que ser lo mismo
 * con ella y sin ella, en cada vista. Sin el mundo y sin el sitio con la cara nueva, no baja.
 */
vi.mock("./qr", () => ({ pintarQr: async () => true, precargarQr: async () => undefined }));
vi.mock("./mundo/retratos", async (de) => {
  const m = await de<typeof import("./mundo/retratos")>();
  return { ...m, ponerPersona: vi.fn(m.ponerPersona), ponerEntero: vi.fn(m.ponerEntero) };
});

import { type CaraDelPanel, caraDelPanel, type DeLaLista, ponerCaraDelPanel } from "../campana/cara-del-panel";
import { listaYEtiquetas } from "../campana/lista";
import { type Campana, leerCampana } from "../campana/modelo";
import { ponerPaso, reiniciarElPuente } from "../campana/puente";
import { clave } from "../personajes/clave";
import { estaAlistada, quienEsQuien } from "../quien-es-quien";
import { guardarOrg } from "../sala/campana-org";
import { type Mundo, type Panel, SALA, abrirInscripcion, alta, archivoDe, boton, campanaDeArchivo, cerrarTodos, elegirArchivo, mundo, nuevoPanel, suelta, vistaDe } from "./campana-sala-mundo";
import { montarPanelDeCampana } from "./campana-sala";
import { ponerEntero, ponerPersona } from "./mundo/retratos";
import { cascada } from "./ventanas/cascada-prueba";
import "./campana-vestida";

const vestida = caraDelPanel() as CaraDelPanel;
const GENTE = ["Quinua Uno", "Quinua Dos", "Quinua Tres"];
const dibujos = (e: Element): Element[] => [...e.querySelectorAll('[class^="cv-"], [class*=" cv-"]')];

/** Lo que lee y toca una persona, sin los dibujos. */
function loQueDice(raiz: Element): string[] {
  const copia = raiz.cloneNode(true) as Element;
  for (const d of dibujos(copia)) d.remove();
  return [copia.textContent ?? "", ...[...copia.querySelectorAll("button, a, input")].map((b) => `${b.outerHTML}`)];
}

const hojaDelPanel = (): string => readFileSync("src/campana/campana-vestida.css", "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

beforeEach(() => {
  document.body.innerHTML = '<div id="lista-cab"></div><div id="origenes"></div>';
  document.body.dataset.mundo = "1";
  ponerCaraDelPanel(null);
  reiniciarElPuente();
});
afterEach(() => {
  cerrarTodos();
  vi.unstubAllEnvs();
  delete document.body.dataset.mundo;
});

async function conGente(cara: CaraDelPanel | null): Promise<{ m: Mundo; p: Panel }> {
  ponerCaraDelPanel(cara);
  const m = mundo(), p = nuevoPanel(m);
  await abrirInscripcion(m, p);
  for (const [i, nombre] of GENTE.entries()) await alta(m, i + 1, nombre);
  await suelta(6);
  return { m, p };
}

async function yaSorteada(cara: CaraDelPanel | null): Promise<Panel> {
  ponerCaraDelPanel(cara);
  const m = mundo(), leida = leerCampana(JSON.parse(JSON.stringify(campanaDeArchivo({ premios: ["400000000", "400000000"] }))));
  if (!leida.ok) throw new Error(leida.campo);
  m.deps.campanaDeSala = async () => leida.campana;
  guardarOrg(m.almacen, { sala: SALA, fase: "sorteada" });
  m.sala.fase = "sorteada";
  const p = nuevoPanel(m);
  await vi.waitFor(() => expect(vistaDe(p)).toBe("sorteada"));
  await suelta(3);
  ponerPaso({ paso: "resultado", otraBilletera: false, enMano: true, filas: GENTE.slice(0, 2).map((nombre, i) => ({ cuenta: `c${i}`, nombre, avisada: false, alta: "esperando" })) });
  await suelta(6);
  return p;
}

describe("sin la cara nueva", () => {
  it("el panel sale sin un solo dibujo", async () => {
    const { p } = await conGente(null);
    expect(vistaDe(p)).toBe("abierta");
    expect(dibujos(p.raiz)).toEqual([]);
  });

  it("no baja si falta el mundo o si el sitio se armó sin la cara nueva", () => {
    const codigo = readFileSync("src/ui/campana-arranque.ts", "utf8");
    expect(codigo).toContain('import.meta.env.VITE_SITIO_NUEVO === "1" && document.body.dataset.mundo === "1" ? conTope(cargaOpcional(import("./campana-vestida")))');
    expect(codigo.match(/campana-vestida/g)).toHaveLength(1);
  });

  it("su hoja no toca nada que no esté en el mundo", () => {
    const hoja = readFileSync("src/campana/campana-vestida.css", "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    for (const regla of hoja.matchAll(/(?:^|[{}])\s*([^@{}]*(?:\.cpo-|\bheader\b|#sec-participants|\.campana-grande\.sala|button)[^{}]*)\{/g)) {
      for (const parte of (regla[1] ?? "").split(/,(?![^(]*\))/)) expect(parte.trim()).toMatch(/^(?::root\S* )?body\[data-mundo\]|\.cv-|\.s-ganan/);
    }
  });
});

describe("si el mundo no llega o llega tarde", () => {
  const hoja = readFileSync("src/campana/campana-vestida.css", "utf8");

  it("el panel queda sin dibujos y como siempre, y al volver el mundo se visten otra vez", async () => {
    const m = mundo();
    montarPanelDeCampana(m.deps, true);
    ponerCaraDelPanel(vestida);
    const raiz = document.querySelector("#cpo-panel") as HTMLElement;
    expect(dibujos(raiz).length).toBeGreaterThan(0);
    delete document.body.dataset.mundo;
    await vi.waitFor(() => expect(dibujos(raiz)).toEqual([]));
    document.body.dataset.mundo = "1";
    await vi.waitFor(() => expect(raiz.querySelectorAll(".cv-escena .s-alza")).toHaveLength(1));
  });

  it("la gente que se anota tampoco se dibuja, ni en el panel ni en la pantalla grande", async () => {
    delete document.body.dataset.mundo;
    const { p } = await conGente(vestida);
    expect(vistaDe(p)).toBe("abierta");
    expect(dibujos(p.raiz)).toEqual([]);
    const capa = document.createElement("div");
    capa.innerHTML = '<p class="cg-cuenta"></p>';
    vestida.grande(capa, 5, null);
    expect(dibujos(capa)).toEqual([]);
  });

  it("y aunque quedara alguno, no se ve ni pide un lugar que la rejilla de siempre no tiene", () => {
    expect(hoja).toContain("body:not([data-mundo]) :is(.cv-escena, .cv-gente, .cv-cara) { display: none; }");
    for (const regla of hoja.matchAll(/([^{}]*)\{[^{}]*grid-area: gente[^{}]*\}/g)) expect((regla[1] ?? "").replace(/\/\*[\s\S]*?\*\//g, "").trim()).toMatch(/^body\[data-mundo\]/);
  });
});

describe("el aviso de una campaña por activar, en la portada", () => {
  it("empieza debajo de la cabecera, que va encima de la página, y en la herramienta queda donde estaba", () => {
    const [angosta, ancha] = [...hojaDelPanel().matchAll(/([^{}]*main > #cpo-pendiente[^{}]*)\{([^{}]*)\}/g)], cual = angosta?.[1] ?? "", como = angosta?.[2] ?? "";
    // La cabecera es más alta en la compu.
    const cabeceras = [...readFileSync("src/sitio/marco.css", "utf8").matchAll(/\.s-cab \.bar \{[^}]*?height: (\d+)px/g)].map((m) => Number(m[1]));
    expect(cabeceras).toHaveLength(2);
    expect(como).toContain("env(safe-area-inset-top, 0px)");
    expect(Number(/\+ (\d+)px/.exec(como)?.[1])).toBeGreaterThanOrEqual((cabeceras[0] ?? 0) + 8);
    expect(Number(/margin-top: (\d+)px/.exec(ancha?.[2] ?? "")?.[1])).toBeGreaterThanOrEqual((cabeceras[1] ?? 0) + 8);
    document.body.innerHTML = '<main><section id="cpo-pendiente"></section><div><section id="otro"></section></div></main>';
    expect(document.querySelector("#cpo-pendiente")?.matches(cual.trim())).toBe(true);
  });
});

describe("el lugar de cada cosa", () => {
  const hoja = readFileSync("src/campana/campana-vestida.css", "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

  it("en la vista previa va primero el premio y si la plata alcanza, y después el dibujo", async () => {
    ponerCaraDelPanel(vestida);
    const m = mundo(), p = nuevoPanel(m);
    expect(p.raiz.querySelector(".cv-escena")?.previousElementSibling?.id).toBe("cpo-cab");
    await elegirArchivo(m, p, archivoDe());
    await vi.waitFor(() => expect(vistaDe(p)).toBe("previa"));
    expect(p.raiz.querySelector(".cv-escena")?.previousElementSibling?.id).toBe("cpo-previa");
    expect(p.raiz.querySelector(".cv-escena + .cv-gente + #cpo-qr")).not.toBeNull();
  });

  it("en la compu la gente también va después de los botones: ninguno se mueve bajo la mano cuando alguien se anota", () => {
    const areas = [...hoja.matchAll(/grid-template-areas: ([^;]*);/g)].map((x) => x[1] ?? "");
    expect(areas.length).toBeGreaterThan(3);
    for (const a of areas) expect(a.indexOf("acc")).toBeLessThan(a.indexOf("gente"));
  });

  it("al preguntar si se cierra la lista, la gente va después de los botones y sigue ahí con cada alta", async () => {
    const { m, p } = await conGente(vestida);
    boton(p, "Cerrar la lista").click();
    await suelta(3);
    expect(vistaDe(p)).toBe("confirmar");
    const orden = (): number[] => ["#cpo-cab", "#cpo-acciones", ":scope > .cv-gente"].map((q) => [...p.raiz.children].indexOf(p.raiz.querySelector(q) as Element));
    const antes = orden();
    expect(antes).toEqual([...antes].sort((a, b) => a - b));
    expect(antes[0]).toBeGreaterThanOrEqual(0);
    await alta(m, 4, "Quinua Cuatro");
    await suelta(6);
    expect(p.raiz.querySelectorAll(".cv-gente > .cv-p")).toHaveLength(GENTE.length + 1);
    expect(orden()).toEqual(antes);
    boton(p, "Seguir abierta").click();
    await suelta(3);
    expect(vistaDe(p)).toBe("abierta");
    expect(p.raiz.querySelector(".cv-escena")?.previousElementSibling?.id).toBe("cpo-cab");
  });

  it("en la compu, al preguntar si se cierra se ven filas enteras y primero quien llegó último", () => {
    const reglas = [...hoja.matchAll(/([^{}]*\[data-vista="confirmar"\] > \.cv-gente) \{([^{}]*)\}/g)].map((x) => x[2] ?? "");
    expect(reglas).toHaveLength(2);
    // Centradas en una caja más baja que ellas, las primeras filas quedaban afuera por arriba.
    expect(reglas[0]).toContain("align-content: flex-start");
    const filas = Number(/max-height: calc\(var\(--f\) \* (\d+)\)/.exec(reglas[0] ?? "")?.[1]), alto = reglas.map((r) => Number(/--f: (\d+)px/.exec(r)?.[1]));
    // El panel mide 430 px, o lo que se ve menos 150, y la caja deja 22 arriba y 22 abajo.
    expect(filas * (alto[0] ?? 0)).toBeLessThanOrEqual(Math.min(430, 580 - 150) - 44);
    expect(filas * (alto[1] ?? 0)).toBeLessThanOrEqual(481 - 150 - 44);
  });

  it("en una fila angosta bajan de renglón los botones, y el nombre no se aplasta letra por letra", () => {
    const bases = [...hoja.matchAll(/\.cpo-nombre \{[^{}]*flex(?:-basis)?: (?:1 1 )?([^;]+);/g)].map((x) => parseFloat(x[1] ?? ""));
    expect(bases.length).toBeGreaterThan(0);
    // Entra una palabra de un nombre, y en 320 px Quitar sigue al lado.
    for (const b of bases) expect(b).toBeGreaterThanOrEqual(80);
  });

  it("en el celular la gente va debajo del QR: con cada persona nueva no se corren ni él ni los botones", () => {
    const celular = hoja.slice(0, hoja.indexOf("@media (min-width: 900px)"));
    const areas = [...celular.matchAll(/grid-template-areas: ([^;]*);/g)].map((x) => x[1]);
    expect(areas).toEqual(['"cab" "num" "acc" "qr" "gente" "lista"']);
  });

  it("el botón principal de Tus campañas sigue pegado abajo en cualquier alto", () => {
    expect(hoja).not.toMatch(/\.cpo-acciones[^{}]*\{[^{}]*position: static/);
  });

  it("Mis sorteos se lee entero en la cabecera de un celular de 360 px: ahí Más va sin su icono", () => {
    expect(hoja).toMatch(/@media \(max-width: 379px\) \{ body\[data-mundo\][^{}]*:has\(#cpo-panel\) header \.topnav:not\(#_\) \.mas-btn::before \{ content: none; \} \}/);
  });

  it("con poco alto no se guarda el lugar de un dibujo que no se ve", () => {
    const antes = hoja.slice(0, hoja.indexOf("padding-right: calc(44% + 26px)"));
    expect(antes.slice(antes.lastIndexOf("@media"))).toMatch(/^@media \(min-width: 900px\) and \(min-height: 481px\)/);
    expect(hoja).toMatch(/@media \(max-height: 480px\) \{\s*\.cv-escena, \.cv-gente/);
  });
});

describe("con la cara nueva", () => {
  it("con la inscripción abierta dice y ofrece lo mismo, y cada persona tiene su dibujo", async () => {
    const antes = loQueDice((await conGente(null)).p.raiz);
    cerrarTodos();
    const { p } = await conGente(vestida);
    expect(loQueDice(p.raiz)).toEqual(antes);
    expect(p.raiz.querySelectorAll("#cpo-ul > .cpo-fila > .cv-cara svg")).toHaveLength(GENTE.length);
    expect(p.raiz.querySelectorAll(".cv-gente > .cv-p svg")).toHaveLength(GENTE.length);
  });

  it("quien llega entra primero, de un salto, y quien ya estaba no se dibuja de nuevo", async () => {
    const { m, p } = await conGente(vestida);
    const estaban = [...p.raiz.querySelectorAll(".cv-gente > .cv-p")];
    await alta(m, 4, "Quinua Cuatro");
    await suelta(6);
    const hay = [...p.raiz.querySelectorAll<HTMLElement>(".cv-gente > .cv-p")];
    // La caja muestra una o dos filas: lo que va primero es lo que se ve.
    expect(hay[0]?.dataset.de).toBe("Quinua Cuatro");
    expect(hay[0]?.className).toContain("cv-llega");
    expect(hay.slice(1)).toEqual(estaban);
  });

  it("en la lista, cada alta deja el mismo dibujo a quien ya estaba, y el nombre corregido trae otro", async () => {
    const { m, p } = await conGente(vestida);
    const de = (n: number): Element | null => p.raiz.querySelector(`#cpo-ul > .cpo-fila[data-n="${n}"] > .cv-cara`);
    const fila = p.raiz.querySelector('#cpo-ul > .cpo-fila[data-n="1"]'), antes = [1, 2, 3].map(de);
    expect(antes.every((e) => e !== null)).toBe(true);
    await alta(m, 4, "Quinua Cuatro");
    await suelta(6);
    // El panel rehace las filas: el dibujo es el mismo, sin armarlo de nuevo.
    expect(p.raiz.querySelector('#cpo-ul > .cpo-fila[data-n="1"]')).not.toBe(fila);
    expect([1, 2, 3].map(de)).toEqual(antes);
    for (const [i, e] of antes.entries()) expect(de(i + 1)).toBe(e);
    // Otra campaña, con otra persona en el mismo número.
    cerrarTodos();
    ponerCaraDelPanel(vestida);
    const otro = mundo(), q = nuevoPanel(otro);
    await abrirInscripcion(otro, q);
    await alta(otro, 1, "Totora Distinta");
    await suelta(6);
    expect(q.raiz.querySelector('#cpo-ul > .cpo-fila[data-n="1"] > .cv-cara')).not.toBe(antes[0]);
  });

  it("con más gente de la que entra, quien llega salta sola, sale la más vieja y las demás son las mismas", () => {
    const capa = document.createElement("div");
    capa.innerHTML = '<p class="cg-cuenta"></p>';
    const hay = (): HTMLElement[] => [...capa.querySelectorAll<HTMLElement>(".cv-p")];
    vestida.grande(capa, 80, null);
    const antes = hay();
    vestida.grande(capa, 81, null);
    expect(hay()).toHaveLength(60);
    expect(hay().slice(1)).toEqual(antes.slice(0, 59));
    expect(hay().filter((e) => e.classList.contains("cv-llega")).map((e) => e.dataset.de)).toEqual(["Persona 81"]);
    // Si alguien se va, vuelve a entrar al fondo quien no cabía, sin saltar y sin mover a nadie.
    vestida.grande(capa, 80, null);
    expect(hay().slice(0, 59)).toEqual(antes.slice(0, 59));
    expect(hay().at(-1)?.dataset.de).toBe("Persona 21");
    expect(hay().some((e) => e.classList.contains("cv-llega"))).toBe(false);
  });

  it("la cara que llega tarde se pone sola, sin tocar nada", async () => {
    const m = mundo();
    montarPanelDeCampana(m.deps, true);
    const raiz = document.querySelector("#cpo-panel") as HTMLElement;
    expect(dibujos(raiz)).toEqual([]);
    ponerCaraDelPanel(vestida);
    expect(raiz.querySelectorAll(".cv-escena .s-alza")).toHaveLength(1);
  });

  it("un botón apagado se ve apagado, también el principal y los de cada fila", () => {
    const hoja = readFileSync("src/campana/campana-vestida.css", "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    const deBotones = [...hoja.matchAll(/([^{}]*\bbutton[^{}]*)\{([^{}]*)\}/g)].map(([, cual = "", como = ""]) => ({ cual: cual.trim(), como }));
    const apagado = deBotones.filter((r) => r.cual.includes("button:disabled"));
    expect(apagado).toHaveLength(1);
    expect(apagado[0]?.como).toMatch(/background: var\(--field\); color: var\(--muted\); box-shadow: none;.*cursor: not-allowed/);
    // Le gana a cualquier otra regla de botón del panel: pesa un id más que la que más pesa.
    const ids = (cual: string): number => Math.max(...[...cual.matchAll(/:not\(((?:#_)+)\)/g)].map((x) => (x[1] ?? "").length / 2), 0);
    const demas = deBotones.filter((r) => r !== apagado[0]).map((r) => ids(r.cual));
    expect(ids(apagado[0]?.cual ?? "")).toBeGreaterThan(Math.max(...demas));
  });

  it("Pedir ayuda, en Tus campañas, va como los demás botones y se hunde al tocarlo", () => {
    const li = document.createElement("div");
    li.innerHTML = '<section id="cpo-panel"><div class="cpo-tus-acc"><a class="enlace" href="#">Pedir ayuda</a></div></section>';
    document.body.append(li);
    const a = li.querySelector("a") as HTMLElement, reglas = [...hojaDelPanel().matchAll(/([^{}]*)\{([^{}]*)\}/g)].map((x) => ({ cual: (x[1] ?? "").trim(), como: x[2] ?? "" }));
    const que = (r: { cual: string }): boolean => { try { return a.matches(r.cual.replace(/:active$/, "")); } catch { return false; } };
    expect(reglas.some((r) => !r.cual.endsWith(":active") && que(r) && r.como.includes("background: var(--s-boton)"))).toBe(true);
    expect(reglas.some((r) => r.cual.endsWith(":active") && que(r) && r.como.includes("translateY(4px)"))).toBe(true);
  });

  it("en la pantalla grande, Mandar y Copiar van como los demás botones", () => {
    const hoja = readFileSync("src/campana/campana-vestida.css", "utf8");
    const como = /body\[data-mundo\] \.campana-grande \.cpo-enlace-qr button:not\(#_#_\) \{([^}]*)\}/.exec(hoja)?.[1] ?? "";
    for (const x of ["border: 0", "border-radius: 15px", "background: var(--s-boton)", "box-shadow: 0 5px 0 var(--s-canto-boton)"]) expect(como).toContain(x);
  });

  it("todo lo que agrega está escondido para el lector de pantalla y no lleva ningún nombre", async () => {
    const { p } = await conGente(vestida);
    for (const d of dibujos(p.raiz).filter((e) => !e.parentElement?.closest('[aria-hidden="true"]'))) {
      expect(d.getAttribute("aria-hidden")).toBe("true");
      expect(d.textContent).toBe("");
    }
  });

  it("antes de abrir va una persona por premio, con lo suyo en alto", async () => {
    ponerCaraDelPanel(vestida);
    const m = mundo(), p = nuevoPanel(m);
    expect(p.raiz.querySelectorAll(".cv-escena .s-alza")).toHaveLength(1);
    boton(p, "Elegir el archivo");
    const quieta = p.raiz.querySelector(".cv-escena .s-alza");
    p.pintar();
    expect(p.raiz.querySelector(".cv-escena .s-alza")).toBe(quieta);
  });

  it("el dorado es de quienes ganaron, y el panel dice lo mismo que sin ella", async () => {
    const antes = loQueDice((await yaSorteada(null)).raiz);
    cerrarTodos();
    reiniciarElPuente();
    const p = await yaSorteada(vestida);
    expect(loQueDice(p.raiz)).toEqual(antes);
    expect(p.raiz.querySelectorAll(".cv-escena .s-oro")).toHaveLength(2);
    expect(p.raiz.querySelectorAll("#cpo-ganadoras .cv-cara")).toHaveLength(2);
    expect((await conGente(vestida)).p.raiz.querySelector(".s-oro")).toBeNull();
  });

  /** La capa de la pantalla grande, con lo que mira su figura. */
  const laGrande = (): HTMLElement => {
    const capa = document.createElement("div");
    capa.className = "campana-grande sala";
    capa.innerHTML = '<div class="cg-lado"><p class="cg-cartel"></p><p class="cg-cuenta"><span class="cg-numero"></span></p></div>';
    document.body.append(capa);
    return capa;
  };
  const campana = (premio?: string): Campana => {
    const leida = leerCampana(JSON.parse(JSON.stringify(campanaDeArchivo())));
    if (!leida.ok) throw new Error(leida.campo);
    return premio ? { ...leida.campana, premioEnMano: { es: premio, en: premio } } : leida.campana;
  };

  it("en la pantalla grande alguien levanta lo que se sortea, una sola vez y al lado del número", () => {
    const capa = laGrande(), una = campana();
    vestida.grande(capa, 0, una);
    const escena = capa.querySelector(".cg-cuenta > .cv-escena") as HTMLElement;
    expect(escena.querySelectorAll(".s-alza")).toHaveLength(1);
    expect([escena.getAttribute("aria-hidden"), escena.querySelector(".s-oro")]).toEqual(["true", null]);
    vestida.grande(capa, 12, una);
    expect(capa.querySelectorAll(".cv-escena")).toHaveLength(1);
    expect(capa.querySelector(".cv-escena")).toBe(escena);
    expect(hojaDelPanel()).toContain(".campana-grande .cv-escena { display: none; }");
  });

  it("si en la misma pantalla sigue otra campaña, levanta el premio de esa y no el de antes", () => {
    const capa = laGrande(), dibujado = (): string => capa.querySelector(".cv-escena")?.innerHTML ?? "";
    vestida.grande(capa, 3, campana("Una bici"));
    const bici = dibujado();
    vestida.grande(capa, 3, campana("Una pelota"));
    expect(capa.querySelectorAll(".cv-escena")).toHaveLength(1);
    expect(dibujado()).not.toBe(bici);
    vestida.grande(capa, 3, campana("Una bici"));
    expect(dibujado()).toBe(bici);
    // Sin saber qué se sortea no se muestra nada.
    vestida.grande(capa, 3, null);
    expect(capa.querySelector(".cv-escena")).toBeNull();
  });

  it.each([[1080, 1920], [1024, 1366], [1200, 1200], [1280, 1024], [1024, 768], [1600, 1200], [1366, 768], [1440, 900], [1920, 1080], [2560, 1080]])("en %i por %i, con la figura al lado, entran un número de cuatro cifras y el cartel", (ancho, alto) => {
    const capa = laGrande();
    vestida.grande(capa, 1200, campana());
    const mira = cascada(["src/campana/campana-sala.css", "src/campana/campana-vestida.css"], { ancho, alto }), de = (e: string, que: string): string => mira(capa.querySelector(e) as Element, que) ?? "";
    // El ancho de la columna, como lo reparte `campana-sala.css`: lo que deja el código, con su separación y sus bordes.
    const entre = (a: number, x: number, b: number): number => Math.min(b, Math.max(a, x));
    const columna = ancho - Math.min(alto - 110, ancho / 2 - 40) - entre(16, ancho * 0.02, 32) - 2 * entre(16, ancho * 0.016, 24);
    const px = (valor: string): number => Math.min(...[...valor.matchAll(/([\d.]+)(vh|vw|cqi)/g)].map(([, n, en]) => (Number(n) / 100) * (en === "vh" ? alto : en === "vw" ? ancho : columna)));
    // Cuatro cifras miden 2,15 letras de ancho.
    const cifras = 2.15 * Math.min(px(de(".cg-numero", "font-size")), 260);
    const seVe = de(".cv-escena", "display") !== "none";
    // Parada o casi cuadrada no hay figura, y tampoco se le guarda lugar.
    expect(seVe).toBe(ancho / alto >= 4 / 3);
    if (!seVe) {
      expect([de(".cg-cuenta", "padding-right"), de(".cg-cartel", "padding-right")]).toEqual(["", ""]);
      return expect(columna).toBeGreaterThan(cifras);
    }
    const hueco = px(de(".cg-cuenta", "padding-right"));
    expect(de(".cg-cartel", "padding-right")).toBe(de(".cg-cuenta", "padding-right"));
    expect(px(de(".cv-escena", "width"))).toBeLessThan(hueco);
    expect(columna - hueco).toBeGreaterThan(cifras);
  });

  it("la pantalla grande dibuja cuánta gente hay sin nada que salga de sus nombres", () => {
    const capa = document.createElement("div");
    capa.innerHTML = '<p class="cg-cuenta"></p>';
    vestida.grande(capa, 0, null);
    expect(capa.querySelector<HTMLElement>(".cv-gente")?.hidden).toBe(true);
    vestida.grande(capa, 5, null);
    expect([...capa.querySelectorAll<HTMLElement>(".cv-p")].map((e) => e.dataset.de)).toEqual([5, 4, 3, 2, 1].map((n) => `Persona ${n}`));
    vestida.grande(capa, 900, null);
    expect(capa.querySelectorAll(".cv-p")).toHaveLength(60);
    expect(readFileSync("src/ui/campana-grande.ts", "utf8")).toContain("caraDelPanel()?.grande(capa, d.total, d.campana)");
  });
});

describe("quién es quién", () => {
  const NOMBRES = "Ana Quispe,Beto Rojas,Nora Vargas,Hugo Choque,Rosa Poma,Omar Ortiz,Elena Condori,Luis Calle,Paola Torrez,Diego Cruz,Olga Huanca,Pablo Ríos,Carla Vargas,Jorge Rocha,Inés Mamani,Lucía Paredes,Yola Arce,Raúl Soto,Sara Luna,Iván Cruz".split(",");
  /** Llegan en un orden, y la lista del sorteo va en otro: el de sus líneas. Con quienes no dejaron un nombre que mostrar. */
  const LISTA: DeLaLista[] = [...NOMBRES, null, null].map((nombre, i) => ({ n: i + 1, nombre, cuenta: linea((i * 7) % 22) })).reverse();
  function linea(i: number): string {
    return `p1:${String.fromCharCode(97 + i)}${"a".repeat(25)}`;
  }
  /** La lista tal como la recibe el show (`campana-pasar.ts`). */
  const delShow = ((): string[] => {
    const a = listaYEtiquetas(LISTA.map((p) => p.cuenta), new Map(LISTA.map((p) => [p.cuenta, { n: p.n, nombre: p.nombre ?? "", revisar: false, mostrar: false }])), (n) => `Persona ${n}`);
    return a?.lineas.map((l) => a.etiquetas.get(l) ?? l) ?? [];
  })();
  const show = quienEsQuien(delShow), comoSeVe = (p: DeLaLista): string => p.nombre ?? `Persona ${p.n}`;
  function panel(vista: string, lista: readonly DeLaLista[], ganadoras: readonly string[] = []): HTMLElement {
    const raiz = document.createElement("div");
    raiz.dataset.vista = vista;
    raiz.innerHTML = `<div class="cpo-cab"></div><ul id="cpo-ul">${lista.map((p) => `<li class="cpo-fila" data-n="${p.n}"></li>`).join("")}</ul><ul id="cpo-ganadoras">${ganadoras.map(() => '<li class="cpo-fila"><b class="cpo-nombre"></b></li>').join("")}</ul>`;
    document.body.append(raiz);
    vestida.panel(raiz, { campana: null, lista, ganadoras: () => ganadoras });
    return raiz;
  }
  /** El último personaje que se le puso a ese dibujo. */
  const puesto = (e: Element | null): unknown => vi.mocked(ponerPersona).mock.calls.filter(([caja]) => caja === e).at(-1)?.[1];

  // El reloj quieto arma la lista de una vez en cualquier máquina. Las que miran de a tramos lo hacen correr.
  let reloj: { mockRestore(): void; mockImplementation(f: () => number): unknown };
  beforeEach(() => {
    reloj = vi.spyOn(performance, "now").mockImplementation(() => 0);
    ponerCaraDelPanel(vestida);
  });
  afterEach(() => reloj.mockRestore());
  /** Un reloj tan rápido que la página se suelta después de cada persona. */
  function deATramos(): void {
    let ahora = 0;
    reloj.mockImplementation(() => (ahora += 50));
  }
  /** Una lista que nadie armó todavía, y cómo la recibe el show. */
  const nueva = (apellido: string): DeLaLista[] => LISTA.filter((p) => p.nombre).map((p) => ({ ...p, nombre: `${p.nombre} ${apellido}` }));
  const susNombres = (lista: readonly DeLaLista[]): string[] => [...lista].sort((a, b) => (a.cuenta < b.cuenta ? -1 : 1)).map(comoSeVe);
  const enElPanel = (raiz: HTMLElement): HTMLElement[] => [...raiz.querySelectorAll<HTMLElement>(".cv-gente > .cv-p")];

  it("la lista de prueba distingue: por su nombre suelto, a varias personas les tocaría otro personaje", () => {
    expect(delShow).toHaveLength(LISTA.length);
    expect(delShow.filter((n) => show.clave(n) !== clave(n)).length).toBeGreaterThan(3);
  });

  it("cada persona tiene en el panel el mismo personaje con que juega, en la gente junta y en su fila", () => {
    const raiz = panel("abierta", LISTA);
    const junta = [...raiz.querySelectorAll<HTMLElement>(".cv-gente > .cv-p")];
    expect(junta.map((e) => e.dataset.de)).toEqual(LISTA.map(comoSeVe));
    expect(junta.map(puesto)).toEqual(LISTA.map((p) => show.clave(comoSeVe(p))));
    expect(LISTA.map((p) => puesto(raiz.querySelector(`#cpo-ul > [data-n="${p.n}"] > .cv-cara`)))).toEqual(LISTA.map((p) => show.clave(comoSeVe(p))));
  });

  it("con alguien más en la lista, a quien ya estaba le cambia el personaje en su lugar y sin volver a entrar", () => {
    const antes = LISTA.slice(1), raiz = panel("abierta", antes), estaban = [...raiz.querySelectorAll(".cv-gente > .cv-p")];
    vestida.panel(raiz, { campana: null, lista: LISTA, ganadoras: () => [] });
    const hay = [...raiz.querySelectorAll(".cv-gente > .cv-p")];
    expect(hay.slice(1)).toEqual(estaban);
    expect(hay.map(puesto)).toEqual(LISTA.map((p) => show.clave(comoSeVe(p))));
  });

  it("cuando llegan los personajes que eligieron en sus celulares, la gente junta y su fila cambian solas", async () => {
    const { vestirALaLista } = await import("../vestidor/registro"), { codigoDe } = await import("../vestidor/codigo");
    const raiz = panel("cerrada", LISTA), i = LISTA.findIndex((p) => p.nombre === "Nora Vargas"), quien = enElPanel(raiz)[i]!;
    const fila = raiz.querySelector(`.cpo-fila[data-n="${LISTA[i]!.n}"] .cv-cara`);
    expect(codigoDe(String(puesto(quien)))).toBe("");
    vestirALaLista(() => new Map([["Nora Vargas", "16"]]));
    try {
      await vi.waitFor(() => expect([puesto(quien), puesto(fila)].map((k) => codigoDe(String(k)))).toEqual(["16", "16"]));
      expect(codigoDe(String(puesto(enElPanel(raiz)[i + 1]!)))).toBe("");
    } finally {
      vestirALaLista(null);
    }
  });

  it("quien ganó sale con ese mismo personaje, y su muñeco en dorado", () => {
    vi.mocked(ponerEntero).mockClear();
    const ganaron = [NOMBRES[3] ?? "", NOMBRES[11] ?? "", "Alguien de otra lista"], suyas = [show.clave(ganaron[0] ?? ""), show.clave(ganaron[1] ?? ""), clave(ganaron[2])];
    const raiz = panel("sorteada", LISTA, ganaron);
    expect(vi.mocked(ponerEntero).mock.calls.map(([, quien, o]) => [quien, o.pose, o.oro])).toEqual(suyas.map((k) => [k, "gana", true]));
    expect([...raiz.querySelectorAll("#cpo-ganadoras .cv-cara")].map(puesto)).toEqual(suyas);
  });

  it("con mucha gente las caras se arman de a tramos: el panel no se traba, y mientras tanto va la sombra de cada una", async () => {
    deATramos();
    const lista = nueva("Paz"), nombres = susNombres(lista), raiz = panel("abierta", lista);
    expect(estaAlistada(nombres)).toBe(false);
    const junta = enElPanel(raiz), filas = [...raiz.querySelectorAll("#cpo-ul .cv-cara")];
    expect([junta.length, filas.length]).toEqual([lista.length, lista.length]);
    for (const e of [...junta, ...filas]) expect([puesto(e), e.childElementCount]).toEqual([null, 1]);
    await vi.waitFor(() => expect(puesto(junta[0] ?? null)).not.toBeNull(), 20_000);
    const suyos = quienEsQuien(nombres);
    // Son los mismos dibujos, en su lugar.
    expect(enElPanel(raiz)).toEqual(junta);
    for (const caras of [junta, filas]) expect(caras.map(puesto)).toEqual(lista.map((p) => suyos.clave(comoSeVe(p))));
  });

  it("al llegar alguien más, quien ya estaba sigue con su cara mientras se arma la lista nueva", async () => {
    const toda = nueva("Rey"), antes = toda.slice(1), raiz = panel("abierta", antes), caras = enElPanel(raiz).map(puesto);
    expect(caras).not.toContain(null);
    deATramos();
    vestida.panel(raiz, { campana: null, lista: toda, ganadoras: () => [] });
    expect(estaAlistada(susNombres(toda))).toBe(false);
    expect(enElPanel(raiz).map(puesto)).toEqual([null, ...caras]);
    await vi.waitFor(() => expect(puesto(enElPanel(raiz)[0] ?? null)).not.toBeNull(), 20_000);
    const suyos = quienEsQuien(susNombres(toda));
    expect(enElPanel(raiz).map(puesto)).toEqual(toda.map((p) => suyos.clave(comoSeVe(p))));
  });

  it("con la gente entrando sin parar las caras igual llegan: se termina la lista que va, y sigue la última", async () => {
    deATramos();
    const toda = nueva("Sol"), primera = toda.slice(3), raiz = panel("abierta", primera);
    for (const desde of [2, 1, 0]) vestida.panel(raiz, { campana: null, lista: toda.slice(desde), ganadoras: () => [] });
    await vi.waitFor(() => expect(puesto(enElPanel(raiz)[0] ?? null)).not.toBeNull(), 20_000);
    const suyos = quienEsQuien(susNombres(toda));
    expect(enElPanel(raiz).map(puesto)).toEqual(toda.map((p) => suyos.clave(comoSeVe(p))));
    expect([3, 2, 1].map((desde) => estaAlistada(susNombres(toda.slice(desde))))).toEqual([true, false, false]);
  });

  it("al volver a abrir un sorteo terminado, quien ganó espera en su silueta: nunca con la cara de otra persona", async () => {
    vi.mocked(ponerEntero).mockClear();
    deATramos();
    const lista = nueva("Mar"), nombres = susNombres(lista), ganaron = [nombres[4] ?? "", nombres[9] ?? ""], raiz = panel("sorteada", lista, ganaron);
    const fila = [...raiz.querySelectorAll("#cpo-ganadoras .cv-cara")], enteros = (): unknown[] => vi.mocked(ponerEntero).mock.calls.map(([, quien]) => quien);
    expect([fila.map(puesto), enteros()]).toEqual([[null, null], [null, null]]);
    expect(raiz.querySelectorAll(".cv-escena .s-oro > .fig")).toHaveLength(2);
    await vi.waitFor(() => expect(enteros()).toHaveLength(4), 20_000);
    const suyos = ganaron.map((n) => quienEsQuien(nombres).clave(n));
    expect([fila.map(puesto), enteros().slice(2)]).toEqual([suyos, suyos]);
  });
});

describe("la gente de muestra", () => {
  it("va con su muñeco, una distinta por premio, y su sombra mientras baja la imagen", async () => {
    const { ganan } = await import("../sitio/piezas");
    const raiz = document.createElement("div");
    raiz.innerHTML = ganan(10, "sorpresa");
    const caras = [...raiz.querySelectorAll<HTMLImageElement>(".s-alza > .fig")].map((x) => x.getAttribute("src"));
    expect(new Set(caras).size).toBe(10);
    for (const c of caras) expect(c).toMatch(/^\/gente\/[a-z-]+-levanta\.webp$/);
    raiz.dataset.vista = "elegir";
    raiz.innerHTML = '<div class="cpo-cab"></div>';
    vestida.panel(raiz, { campana: null, lista: [], ganadoras: () => [] });
    const alza = raiz.querySelector(".cv-escena .s-alza"), img = alza?.querySelector("img.fig");
    expect(alza?.classList.contains("s-viene")).toBe(true);
    // Si no llega a bajar, tampoco se ve el cuadro roto que pone el navegador.
    expect(readFileSync("src/sitio/sombra.css", "utf8")).toContain(".s-viene > img.fig { visibility: hidden; }");
    img?.dispatchEvent(new Event("load"));
    expect(alza?.classList.contains("s-viene")).toBe(false);
  });

  it("mientras falta pagar el servicio no hay nadie con el premio en alto: parecería lo que se paga", () => {
    const raiz = document.createElement("div"), campana = { premioEnMano: { es: "Termo", en: "Thermos" }, premios: ["Termo"] } as never;
    raiz.dataset.vista = "previa";
    raiz.innerHTML = '<div class="cpo-previa"></div>';
    const pintar = (comision?: string): HTMLElement | null => {
      if (comision) raiz.dataset.comision = comision;
      else delete raiz.dataset.comision;
      vestida.panel(raiz, { campana, lista: [], ganadoras: () => [] });
      return raiz.querySelector<HTMLElement>(".cv-escena");
    };
    for (const falta of ["debe", "preparando"]) {
      const escena = pintar(falta);
      expect([escena?.hidden, escena?.childElementCount]).toEqual([true, 0]);
    }
    for (const bien of [undefined, "pagada"]) expect(pintar(bien)?.querySelectorAll(".s-alza"), bien ?? "sin cobro").toHaveLength(1);
  });
});
