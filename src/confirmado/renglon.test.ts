// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ana, NADA, LISTA, navegadorDeMentira, pantalla, PERSONA, servicioDeMentira, uno } from "./ayuda-de-pruebas";

/** El renglón de después del resultado: uno, arriba de la tecla, y solo cuando no hay nada antes. */

// Sin placa no hay retratos: va la figura.
vi.mock("../personajes/retrato", async (traer) => ({ ...(await traer<object>()), pedirRetratos: async (x: unknown[]) => x.map(() => null) }));
vi.mock("../ingreso/resultado-cerrado", () => ({ enPlenoMomento: () => false }));
const PAGINA = '<header></header><div id="tecla"><p id="grab-estado" data-grabacion="guardado">Guardado</p><button id="mundo-sigue">Otro</button></div>';
let r: typeof import("./renglon"), app: typeof import("../state").app, marcas: typeof import("./marcas");
beforeEach(async () => {
  vi.resetModules();
  localStorage.clear();
  sessionStorage.clear();
  document.body.innerHTML = PAGINA;
  document.body.setAttribute("data-mundo-vivo", "");
  delete document.body.dataset.demo;
  navegadorDeMentira();
  [r, { app }, marcas] = await Promise.all([import("./renglon"), import("../state"), import("./marcas")]);
  Object.assign(app, { frozen: { names: ["Ana", "Beto"] }, drawn: { winners: [0] } });
});
afterEach(async () => {
  (await import("./ventana")).cerrarLaVentana();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});
const renglon = (): HTMLElement | null => uno("#cf-renglon");

it("sale arriba de la tecla, lleva a Qué se abre y se anota", async () => {
  servicioDeMentira({ "GET /": [[200, NADA]] });
  await r.ofrecerElRenglon(ana());
  expect(renglon()?.parentElement?.id).toBe("tecla");
  expect(renglon()?.textContent).toBe("¿Un prendedor nuevo? Verificá tu cuenta");
  expect([...document.querySelectorAll("#cf-renglon button")].at(-1)?.getAttribute("aria-label")).toBe("Ahora no");
  expect(marcas.marcasDe(PERSONA).veces).toBe(1);
  uno("#cf-renglon button")?.click();
  await vi.waitFor(() => expect(pantalla()).toBe("que"));
  r.sacarElRenglon();
  await r.ofrecerElRenglon(ana());
  expect(renglon()).toBeNull();
});

it("la equis vale como Ahora no: se va, el foco queda en la tecla y no vuelve", async () => {
  servicioDeMentira({ "GET /": [[200, NADA]] });
  await r.ofrecerElRenglon(ana());
  uno("#cf-renglon button:last-child")?.click();
  expect(renglon()).toBeNull();
  expect(document.activeElement?.id).toBe("mundo-sigue");
  expect(marcas.marcasDe(PERSONA).ahoraNo).toBe(true);
});

it("no sale en la demostración, ni con algo por guardar, por pagar o que no salió, ni con otra línea puesta, ni con el resultado en duda o un premio por sortear de nuevo", async () => {
  const s = servicioDeMentira({ "GET /": [[200, NADA]] });
  const cambios: (() => void)[] = [
    () => void (document.body.innerHTML = PAGINA.replace("guardado", "pendiente")),
    () => void (document.body.innerHTML = PAGINA.replace("guardado", "error")),
    () => void document.body.insertAdjacentHTML("beforeend", '<button id="mundo-lado-pagar">Pagar</button>'),
    () => void uno("#tecla")?.insertAdjacentHTML("beforeend", '<p class="txstatus bad">No salió</p>'),
    () => void document.body.insertAdjacentHTML("beforeend", '<p id="in-premio">Tu premio</p>'),
    () => void Object.assign(app, { drawn: { winners: [0], noCoincide: true } }),
    () => void Object.assign(app, { drawn: { winners: [0], ausentes: [0] } }),
    () => void Object.assign(app, { drawn: null }),
    () => history.replaceState(null, "", "/?demo=race"),
  ];
  for (const cambiar of cambios) {
    document.body.innerHTML = PAGINA;
    Object.assign(app, { drawn: { winners: [0] } });
    cambiar();
    await r.ofrecerElRenglon(ana());
    expect(renglon(), String(cambiar)).toBeNull();
  }
  history.replaceState(null, "", "/");
  expect(s.pedidos).toEqual([]);
});

it("a quien ya lo hizo no se le ofrece, y si empezó otro sorteo mientras se preguntaba tampoco", async () => {
  servicioDeMentira({ "GET /": [[200, LISTA], [200, NADA]] });
  await r.ofrecerElRenglon(ana());
  expect(renglon()).toBeNull();
  // Quien ya la tiene no vuelve a preguntar nada después de cada sorteo.
  expect(marcas.vaElRenglon(PERSONA)).toBe(false);
  marcas.marcar(PERSONA, { veces: undefined });
  const va = r.ofrecerElRenglon(ana());
  Object.assign(app, { drawn: null, frozen: null });
  await va;
  expect(renglon()).toBeNull();
});

it("en una pantalla muy baja no sale: taparía a quien ganó, y no cuenta como una de las veces", async () => {
  const s = servicioDeMentira({ "GET /": [[200, NADA]] });
  vi.stubGlobal("innerHeight", 568);
  await r.ofrecerElRenglon(ana());
  expect([renglon(), s.pedidos.length, marcas.marcasDe(PERSONA).veces]).toEqual([null, 0, undefined]);
});

it("se va con la lista siguiente y al salir de la cuenta, y cambia de idioma con la página", async () => {
  servicioDeMentira({ "GET /": [[200, NADA]] });
  const { setLang } = await import("../i18n"), { ponerLaPagina } = await import("./pagina"), paso = (): void => void document.dispatchEvent(new CustomEvent("tinkazo:paso", { detail: {} }));
  await r.ofrecerElRenglon(ana());
  setLang("en");
  expect(renglon()?.textContent).toBe("A new pin? Verify your account");
  expect(uno("#cf-renglon button:last-child")?.getAttribute("aria-label")).toBe("Not now");
  setLang("es");
  // Con el mismo resultado a la vista, se queda.
  paso();
  expect(renglon()).not.toBeNull();
  Object.assign(app, { frozen: null, drawn: null });
  paso();
  expect(renglon()).toBeNull();
  Object.assign(app, { frozen: { names: ["Ana", "Beto"] }, drawn: { winners: [0] } });
  marcas.marcar(PERSONA, { ultima: 0 });
  await r.ofrecerElRenglon(ana());
  expect(renglon()).not.toBeNull();
  ponerLaPagina(null);
  document.dispatchEvent(new CustomEvent("tinkazo:sesion", { detail: null }));
  expect(renglon()).toBeNull();
});

it("a quien hoy no puede verificarla no se le ofrece", async () => {
  servicioDeMentira({ "GET /": [[200, { ...NADA, frenado: { que: "dia", texto: { es: "a", en: "b" } } }]] });
  await r.ofrecerElRenglon(ana());
  expect(renglon()).toBeNull();
});
