// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * La cara nueva del panel de una campaña: agrega dibujos y nada más. Lo que el panel dice y lo que se puede tocar tiene que ser lo mismo
 * con ella y sin ella, en cada vista. Sin el mundo y sin el sitio con la cara nueva, no baja.
 */
vi.mock("./qr", () => ({ pintarQr: async () => true, precargarQr: async () => undefined }));

import { type CaraDelPanel, caraDelPanel, ponerCaraDelPanel } from "../campana/cara-del-panel";
import { leerCampana } from "../campana/modelo";
import { ponerPaso, reiniciarElPuente } from "../campana/puente";
import { guardarOrg } from "../sala/campana-org";
import { type Mundo, type Panel, SALA, abrirInscripcion, alta, archivoDe, boton, campanaDeArchivo, cerrarTodos, elegirArchivo, mundo, nuevoPanel, suelta, vistaDe } from "./campana-sala-mundo";
import { montarPanelDeCampana } from "./campana-sala";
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
    vestida.grande(capa, 5);
    expect(dibujos(capa)).toEqual([]);
  });

  it("y aunque quedara alguno, no se ve ni pide un lugar que la rejilla de siempre no tiene", () => {
    expect(hoja).toContain("body:not([data-mundo]) :is(.cv-escena, .cv-gente, .cv-cara) { display: none; }");
    for (const regla of hoja.matchAll(/([^{}]*)\{[^{}]*grid-area: gente[^{}]*\}/g)) expect((regla[1] ?? "").replace(/\/\*[\s\S]*?\*\//g, "").trim()).toMatch(/^body\[data-mundo\]/);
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
    vestida.grande(capa, 80);
    const antes = hay();
    vestida.grande(capa, 81);
    expect(hay()).toHaveLength(60);
    expect(hay().slice(1)).toEqual(antes.slice(0, 59));
    expect(hay().filter((e) => e.classList.contains("cv-llega")).map((e) => e.dataset.de)).toEqual(["Persona 81"]);
    // Si alguien se va, vuelve a entrar al fondo quien no cabía, sin saltar y sin mover a nadie.
    vestida.grande(capa, 80);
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

  it("la pantalla grande dibuja cuánta gente hay sin nada que salga de sus nombres", () => {
    const capa = document.createElement("div");
    capa.innerHTML = '<p class="cg-cuenta"></p>';
    vestida.grande(capa, 0);
    expect(capa.querySelector<HTMLElement>(".cv-gente")?.hidden).toBe(true);
    vestida.grande(capa, 5);
    expect([...capa.querySelectorAll<HTMLElement>(".cv-p")].map((e) => e.dataset.de)).toEqual([5, 4, 3, 2, 1].map((n) => `Persona ${n}`));
    vestida.grande(capa, 900);
    expect(capa.querySelectorAll(".cv-p")).toHaveLength(60);
    expect(readFileSync("src/ui/campana-grande.ts", "utf8")).toContain("caraDelPanel()?.grande(capa, d.total)");
  });
});
