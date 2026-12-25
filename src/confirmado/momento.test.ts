// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ana, botonQueDice, LISTA, navegadorDeMentira, PERSONA, servicioDeMentira, tecla, uno } from "./ayuda-de-pruebas";

/** La fiesta: una sola vez, se saltea con un toque, y con las animaciones apagadas empieza en el final. */

// Sin placa no hay retratos: va la figura.
const retratos = vi.hoisted(() => ({ hay: false, conPin: false, pedidos: [] as { pose: string; encima?: { llave: string } | null }[] }));
vi.mock("../personajes/retrato", async (traer) => ({ ...(await traer<object>()), pedirRetratos: async (x: unknown[], o: { pose: string; encima?: { llave: string } | null }) => {
  retratos.pedidos.push(o);
  return x.map(() => (retratos.hay && (!o.encima || retratos.conPin) ? Object.assign(document.createElement("canvas"), { width: 8, height: 8 }) : null));
} }));
vi.mock("../ingreso/resultado-cerrado", () => ({ enPlenoMomento: () => false }));
const sonaron = vi.hoisted(() => [] as string[]);
const audio = vi.hoisted(() => ({ state: "running", bajaron: 0 }));
vi.mock("../sound", async (traer) => ({ ...(await traer<object>()), salidaDeEfectos: () => ({
  out: {},
  ctx: {
    get state() { return audio.state; },
    decodeAudioData: async (b: ArrayBuffer) => (audio.bajaron++, new TextDecoder().decode(b)),
    createGain: () => ({ gain: { value: 0 }, connect: (x: unknown) => x }),
    createBufferSource: () => ({ buffer: null as unknown, connect: (x: unknown) => x, start() { sonaron.push(String(this.buffer)); } }),
  },
}) }));

let m: typeof import("./ventana"), marcas: typeof import("./marcas");
beforeEach(async () => {
  vi.resetModules();
  localStorage.clear();
  document.body.innerHTML = "";
  sonaron.length = 0;
  Object.assign(audio, { state: "running", bajaron: 0 });
  Object.assign(retratos, { hay: false, conPin: false, pedidos: [] });
  HTMLImageElement.prototype.decode = () => Promise.resolve();
  [m, marcas] = await Promise.all([import("./ventana"), import("./marcas")]);
});
afterEach(() => {
  m.cerrarLaVentana();
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

/** El servicio, con cada sonido contestando su nombre. */
function conSonidos(): ReturnType<typeof servicioDeMentira> {
  const s = servicioDeMentira({ "POST /mostrar": [[200, { ...LISTA, mostrar: "corto" }]] }), servicio = fetch;
  vi.stubGlobal("fetch", async (u: string, o?: RequestInit) => (u.startsWith("/sonidos/") ? new Response(u.split("/").at(-1)) : servicio(u, o)));
  return s;
}
async function llega(): Promise<void> {
  const { leer } = await import("./estado"), se = await import("./seguir");
  se.anotar(ana(), leer(200, LISTA));
  m.abrirLoQueToca(ana());
  await vi.waitFor(() => expect(uno(".cf-m")).not.toBeNull());
}
const va = (): string | undefined => uno(".cf-m")?.dataset.va;

it("con las animaciones apagadas todo está en su lugar final, con el foco en Está bien y sin ruido", async () => {
  navegadorDeMentira({ reducido: true });
  conSonidos();
  await llega();
  expect(va()).toBe("listo");
  expect(document.activeElement).toBe(tecla());
  expect(tecla()?.textContent).toBe("Está bien");
  expect(sonaron).toEqual([]);
});

it("un toque en cualquier lado salta al final con la campana, y no aprieta lo que hay debajo", async () => {
  navegadorDeMentira({ reducido: false });
  const s = conSonidos();
  await llega();
  expect(va()).toBe("va");
  await vi.waitFor(() => expect(sonaron).toContain("kalimba-lo.mp3"));
  tecla()?.click();
  expect(va()).toBe("listo");
  expect(sonaron).toEqual(["kalimba-lo.mp3", "campana-hi.mp3"]);
  expect(s.pedidos).toEqual([]);
  // El segundo toque ya es de la persona.
  botonQueDice("Mostrar solo Ana\u00a0R.")?.click();
  tecla()?.click();
  await vi.waitFor(() => expect(m.hayVentana()).toBe(false));
  expect(s.pedidos.map((p) => p.cuerpo)).toEqual([{ como: "corto" }]);
});

it("al volver de Didit nadie tocó la página y el audio duerme: nada queda en cola para sonar junto en el primer toque", async () => {
  navegadorDeMentira({ reducido: false });
  conSonidos();
  audio.state = "suspended";
  m.abrirVentana(ana(), "espera");
  await vi.waitFor(() => expect(audio.bajaron).toBe(4));
  const { leer } = await import("./estado");
  (await import("./seguir")).anotar(ana(), leer(200, LISTA));
  await vi.waitFor(() => expect(uno(".cf-m")).not.toBeNull());
  expect(va()).toBe("va");
  expect(sonaron).toEqual([]);
  // Con el toque despierta: lo que suena es lo de ese momento, y nada de lo de antes.
  audio.state = "running";
  tecla()?.click();
  expect(sonaron).toEqual(["campana-hi.mp3"]);
});

it("mientras baja, solo a quien acaba de volver se le dice que volvió", async () => {
  navegadorDeMentira();
  conSonidos();
  const { leer } = await import("./estado"), se = await import("./seguir");
  se.anotar(ana(), leer(200, LISTA));
  // Desde Tu cuenta, quizá días después o en otro aparato.
  m.abrirLoQueToca(ana());
  expect(uno(".cf .dlg-h")?.textContent).toBe("¡Ya casi!");
  m.cerrarLaVentana();
  marcas.marcar(PERSONA, { volvio: true });
  m.abrirLoQueToca(ana());
  expect(uno(".cf .dlg-h")?.textContent).toBe("Qué bueno que volviste");
  await vi.waitFor(() => expect(uno(".cf-m")).not.toBeNull());
});

it("sale una sola vez: después va derecho a cómo se ve su nombre", async () => {
  navegadorDeMentira();
  conSonidos();
  await llega();
  expect(marcas.marcasDe(PERSONA).fiesta).toBe(true);
  m.cerrarLaVentana();
  m.abrirLoQueToca(ana());
  expect(uno(".cf")?.dataset.pantalla).toBe("mostrar");
});

it("si las imágenes no llegan en segundo y medio, empieza en el final", async () => {
  navegadorDeMentira({ reducido: false });
  conSonidos();
  HTMLImageElement.prototype.decode = () => new Promise(() => undefined);
  await llega();
  expect(va()).toBe("listo");
});

it("si el aparato va a los saltos, salta al final", async () => {
  navegadorDeMentira({ reducido: false });
  conSonidos();
  let t = 0;
  vi.stubGlobal("requestAnimationFrame", (f: (t: number) => void) => setTimeout(() => f((t += 80)), 0));
  vi.stubGlobal("cancelAnimationFrame", clearTimeout);
  await llega();
  await vi.waitFor(() => expect(va()).toBe("listo"));
});

it("se mueven pocas cosas, y el lector oye el título una sola vez", async () => {
  navegadorDeMentira();
  conSonidos();
  await llega();
  expect(document.querySelectorAll(".cf-m-camara *:not(svg, svg *)").length).toBeLessThan(55);
  const dicen = [...document.querySelectorAll(".cf *")].filter((x) => !x.firstElementChild && x.textContent === "¡Cuenta verificada!" && x.getAttribute("aria-hidden") !== "true");
  expect(dicen).toHaveLength(1);
  // Dice que ese es el nombre que se va a ver, y el nombre entra como texto.
  expect(uno(".cf-m-asi")?.textContent).toBe("Hola, Ana Rojas Poma. Así saldría en tus sorteos, a la vista de todos.");
  expect(uno(".cf-m-asi b")?.textContent).toBe("Ana Rojas Poma");
});

it("con un juego para abrir, la tecla lleva ahí y no muestra el nombre de nadie: eso lo dice la persona", async () => {
  vi.stubEnv("VITE_JUEGOS_DE_PREMIO", "1");
  navegadorDeMentira();
  const s = conSonidos(), abiertos: string[] = [];
  (await import("./enganche")).ponerComoSeAbre((id) => void abiertos.push(`${id} con ${s.pedidos.length} pedido`));
  await llega();
  expect(document.querySelectorAll(".cf-arco")).toHaveLength(1);
  expect(tecla()?.textContent).toBe("Ver la carrera de noche");
  tecla()?.click();
  await vi.waitFor(() => expect(abiertos).toEqual(["salar con 0 pedido"]));
  expect(m.hayVentana()).toBe(false);
  // Con algo elegido, primero se guarda.
  localStorage.clear();
  await llega();
  botonQueDice("Mostrar solo Ana\u00a0R.")?.click();
  tecla()?.click();
  await vi.waitFor(() => expect(abiertos).toHaveLength(2));
  expect(abiertos[1]).toBe("salar con 1 pedido");
  expect(s.pedidos.map((p) => p.cuerpo)).toEqual([{ como: "corto" }]);
});

it("con un juego para abrir también se puede seguir donde estaba: Está bien guarda, cierra y no abre nada", async () => {
  vi.stubEnv("VITE_JUEGOS_DE_PREMIO", "1");
  navegadorDeMentira();
  const s = conSonidos(), abre = vi.fn();
  (await import("./enganche")).ponerComoSeAbre(abre);
  await llega();
  botonQueDice("Está bien")?.click();
  await vi.waitFor(() => expect(m.hayVentana()).toBe(false));
  expect(s.pedidos.map((p) => p.cuerpo)).toEqual([{ como: "completo" }]);
  expect(abre).not.toHaveBeenCalled();
});

it("un juego que todavía no se sabe cómo abrir no se promete en ningún lado, aunque su llave esté prendida", async () => {
  vi.stubEnv("VITE_JUEGOS_DE_PREMIO", "1");
  navegadorDeMentira();
  conSonidos();
  const { tx } = await import("./textos");
  expect([tx("p"), tx("renglon")].join(" ")).not.toMatch(/juego|carrera/u);
  await llega();
  expect(document.querySelectorAll(".cf-arco")).toHaveLength(0);
  expect(tecla()?.textContent).toBe("Está bien");
});

it("saluda con el prendedor ya puesto, y quieto todavía no lo tiene. Si no se puede tejer, queda la imagen que cayó", async () => {
  navegadorDeMentira();
  conSonidos();
  Object.assign(retratos, { hay: true, conPin: true });
  await llega();
  // La hoja lo muestra dado vuelta: el prendedor se pide al revés, así se ve derecho.
  expect(retratos.pedidos.filter((p) => p.pose === "quieto" && p.encima)).toEqual([]);
  expect(retratos.pedidos.filter((p) => p.encima).map((p) => [p.pose, p.encima?.llave])).toEqual([["saluda", "prendedor-al-reves"]]);
  expect(uno(".cf-m-heroe")?.dataset.pin).toBe("");
  expect(document.querySelectorAll(".cf-m-heroe > canvas")).toHaveLength(2);
  m.cerrarLaVentana();
  localStorage.clear();
  document.body.innerHTML = "";
  retratos.conPin = false;
  await llega();
  expect(document.querySelectorAll(".cf-m-heroe > canvas")).toHaveLength(2);
  expect(uno(".cf-m-heroe")?.dataset.pin).toBeUndefined();
  expect(uno(".cf-m-pin img")).not.toBeNull();
});

it("lo de la fiesta baja mientras se espera, y así llega entera aunque después tarde", async () => {
  navegadorDeMentira({ reducido: false });
  conSonidos();
  m.abrirVentana(ana(), "espera");
  // Todavía no hay resultado: su personaje y las imágenes ya se están preparando.
  const suyos = (): number => retratos.pedidos.filter((p) => p.pose === "saluda" && !p.encima).length;
  await vi.waitFor(() => expect(suyos()).toBe(1));
  // Llega con la ventana abierta: pasa sola, con lo que ya estaba listo.
  const { leer } = await import("./estado");
  (await import("./seguir")).anotar(ana(), leer(200, LISTA));
  await vi.waitFor(() => expect(uno(".cf-m")).not.toBeNull());
  expect(va()).toBe("va");
  expect(suyos()).toBe(1);
});

it("a quien ya eligió no mostrar su nombre no le sale la fiesta en otro aparato, ni se le cambia nada", async () => {
  navegadorDeMentira();
  const s = conSonidos(), { leer } = await import("./estado"), se = await import("./seguir");
  se.anotar(ana(), leer(200, { ...LISTA, mostrar: "nada" }));
  m.abrirLoQueToca(ana());
  expect(uno(".cf")?.dataset.pantalla).toBe("mostrar");
  await vi.waitFor(() => expect(uno<HTMLInputElement>('input[value="nada"]')?.checked).toBe(true));
  expect(uno(".cf")?.textContent).not.toContain("Cuenta verificada: Ana");
  expect(marcas.marcasDe(PERSONA).fiesta).toBe(true);
  expect(s.pedidos).toEqual([]);
});

it("No mostrarlo está a mano en la fiesta, con juego para abrir o sin él, y se guarda", async () => {
  navegadorDeMentira();
  for (const conJuego of [false, true]) {
    localStorage.clear();
    vi.stubEnv("VITE_JUEGOS_DE_PREMIO", conJuego ? "1" : "");
    (await import("./enganche")).ponerComoSeAbre(conJuego ? () => undefined : null);
    const s = conSonidos();
    await llega();
    expect(document.querySelectorAll(".cf-m-sueltos button")).toHaveLength(conJuego ? 2 : 1);
    botonQueDice("No mostrarlo")?.click();
    await vi.waitFor(() => expect(m.hayVentana()).toBe(false));
    expect(s.pedidos.map((p) => p.cuerpo)).toEqual([{ como: "nada" }]);
  }
});

it("si guardar falla, Probar de nuevo guarda y abre el juego. A quien ya la verificó no se le ofrece Ahora no", async () => {
  vi.stubEnv("VITE_JUEGOS_DE_PREMIO", "1");
  navegadorDeMentira();
  const s = conSonidos(), abre = vi.fn();
  s.rutas["POST /mostrar"] = ["sin-red", [200, { ...LISTA, mostrar: "corto" }]];
  (await import("./enganche")).ponerComoSeAbre(abre);
  await llega();
  botonQueDice("Mostrar solo Ana\u00a0R.")?.click();
  tecla()?.click();
  await vi.waitFor(() => expect(uno(".cf")?.dataset.pantalla).toBe("sinred"));
  expect([...document.querySelectorAll(".cf .dlg-pie button")].map((b) => b.textContent)).toEqual(["Probar de nuevo", "Seguir en Tinkazo"]);
  expect(abre).not.toHaveBeenCalled();
  tecla()?.click();
  await vi.waitFor(() => expect(abre).toHaveBeenCalledWith("salar"));
  expect(s.pedidos.map((p) => p.cuerpo)).toEqual([{ como: "corto" }, { como: "corto" }]);
});

it("la escena termina donde empieza el panel, también si un nombre largo lo hace crecer", async () => {
  navegadorDeMentira();
  conSonidos();
  let alto = 301;
  const antes = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "offsetHeight") as PropertyDescriptor;
  Object.defineProperty(HTMLElement.prototype, "offsetHeight", { configurable: true, get(this: HTMLElement) { return this.classList.contains("dlg-pie") ? alto : 0; } });
  await llega();
  const panel = (): string | undefined => uno(".cf")?.style.getPropertyValue("--panel");
  expect(panel()).toBe("301px");
  alto = 280;
  dispatchEvent(new Event("resize"));
  expect(panel()).toBe("280px");
  // En otra pantalla de la misma ventana ya no dice nada, ni se sigue midiendo.
  m.abrirVentana(ana(), "cara");
  dispatchEvent(new Event("resize"));
  expect(panel()).toBe("");
  Object.defineProperty(HTMLElement.prototype, "offsetHeight", antes);
  // Y la hoja la usa: el lugar del panel nunca es menos que su alto.
  const hoja = readFileSync(join(process.cwd(), "src/confirmado/momento.css"), "utf8");
  expect(hoja.match(/--pie: max\(\d+px, (?:calc\()?var\(--panel, 0px\)/gu)).toHaveLength(3);
});
