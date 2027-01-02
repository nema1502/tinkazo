// @vitest-environment jsdom
/** Vestí a tu personaje en la espera de una campaña: cuándo está, qué manda y que se cierre solo cuando empieza el sorteo. */
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cifrarEquipo } from "../../equipos/datos";
import { setLang } from "../../idioma";
import type { EscenaDelVestidor } from "../../vestidor/escena";
import { AHORA, asentar, prepararCelular, propio, SESION } from "../celular-falso";
import { llaveDelCelular } from "../../equipos/celular";
import { GUARDADO } from "../../vestidor/puesto";
import type { DepsDelCelular, EstadoPropio } from "../celular";
import { claveDeMemoria, guardarMemoria } from "../memoria";
import { ELEGIDO, vestir } from "./cara";
import { montarCelular } from "./celular";
import { estado } from "./estado";

let pedidos: string[] = [];
vi.mock("./bajar", () => ({
  cuidaLosDatos: () => false,
  losMunecos: async () => ({
    traerAQuien: async (_quien: string, gesto: string) => {
      const { elPuesto } = await import("../../vestidor/registro");
      pedidos.push(`${gesto}:${elPuesto()}`);
      return "data:image/webp;base64,AAAA";
    },
  }),
}));
vi.mock("../../vestidor/escena", () => ({
  DE_FRENTE: 0.2,
  abrirEscena: async (): Promise<EscenaDelVestidor> => ({ poner: () => undefined, mirar: () => undefined, girar: () => undefined, foto: () => undefined, soltar: () => undefined, giro: 0, medir: () => undefined }) as unknown as EscenaDelVestidor,
}));

const CLAVE = "c".repeat(22), SALA = "AbCdEf12";
const boton = (raiz: ParentNode): HTMLButtonElement | null => raiz.querySelector(".vst-en-la-sala");
const vestidor = (): HTMLElement | null => document.querySelector(".vst");
let fase: EstadoPropio["fase"] = "abierta", sala: (cuerpo: { llave: string; p?: string }) => Response;
const pedidosALaSala = (): { llave: string; p?: string }[] => vi.mocked(fetch).mock.calls.map(([, i]) => JSON.parse(String(i?.body)) as { llave: string; p?: string });
/** Los que mandan un personaje. Los demás preguntan qué tiene la sala. */
const mandados = (): { llave: string; p?: string }[] => pedidosALaSala().filter(({ p }) => p !== undefined);

/** Cada vez es otro celular. `recarga`: con el recuerdo que la página ya había guardado. Sin eso lo guarda ella al ver que está en la lista. */
async function montar(cambios: Partial<DepsDelCelular> = {}, { llave = true, recarga = false } = {}): Promise<{ raiz: HTMLElement; mirarDeNuevo: () => Promise<void> }> {
  localStorage.clear();
  if (llave) llaveDelCelular(SALA);
  if (recarga) guardarMemoria(localStorage, SALA, { cuenta: SESION.cuenta, fase: "abierta", resultado: null, comprobante: null, guardado: AHORA });
  const { deps, vista, raiz, volver } = await prepararCelular({ sesion: async () => SESION, yo: async () => propio(fase), memoria: localStorage, sala: SALA, ...cambios });
  vista.desmontar();
  // Lo que alcanzó a guardar ese primer montaje no es de este celular.
  if (!recarga) localStorage.removeItem(claveDeMemoria(SALA));
  for (const s of raiz.querySelectorAll("section")) {
    s.hidden = true;
    s.replaceChildren();
  }
  montarCelular(raiz, deps);
  await asentar();
  vestir(raiz);
  return { raiz, mirarDeNuevo: async () => (await volver(), vestir(raiz)) };
}

beforeEach(() => {
  sessionStorage.clear();
  history.replaceState(null, "", `#${CLAVE}`);
  pedidos = [];
  fase = "abierta";
  // Recién anotada: la sala la conoce, y no tiene ningún personaje suyo.
  sala = (c) => (c.p === undefined ? Response.json({ p: "", d: "x" }) : new Response(null, { status: 204 }));
  vi.stubGlobal("fetch", vi.fn(async (_url: string, i?: RequestInit) => sala(JSON.parse(String(i?.body)) as { llave: string })));
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  Element.prototype.scrollIntoView = () => undefined;
  Object.assign(estado, { deps: null, nombre: null, total: 0 });
  setLang("es");
});
afterEach(() => {
  vestidor()?.querySelector<HTMLElement>(".vst-x")?.click();
  // El segundo toque vale un rato después del aviso.
  const reloj = vi.spyOn(performance, "now").mockReturnValue(Infinity);
  vestidor()?.querySelector<HTMLElement>(".vst-x")?.click();
  reloj.mockRestore();
  vi.unstubAllGlobals();
});

describe("vestir a tu personaje en la espera de una campaña", () => {
  it("el botón está para quien ya entró, debajo de cuántos hay, y no abre nada solo ni manda nada", async () => {
    const { raiz } = await montar();
    await vi.waitFor(() => expect(boton(raiz)).not.toBeNull());
    expect(boton(raiz)?.textContent).toBe("Vestí a tu personaje");
    expect(raiz.querySelectorAll(".vst-en-la-sala")).toHaveLength(1);
    expect(boton(raiz)?.closest("#cmp-adentro")).not.toBeNull();
    expect(vestidor()).toBeNull();
    // Le pregunta una vez a la sala, y nada más.
    expect(pedidosALaSala().map(({ p }) => p)).toEqual([undefined]);
  });

  it("con una sala que no sabe guardarlos no se ofrece, y se le pregunta una sola vez: en la pantalla grande no se vería", async () => {
    sala = () => Response.json({ error: "no-existe" }, { status: 404 });
    const { raiz, mirarDeNuevo } = await montar();
    await vi.waitFor(() => expect(fetch).toHaveBeenCalled());
    await new Promise((r) => setTimeout(r));
    await mirarDeNuevo();
    dispatchEvent(new Event("online"));
    await new Promise((r) => setTimeout(r));
    expect(boton(raiz)).toBeNull();
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("quien vuelve a entrar desde otro celular recupera el personaje que tiene la sala, aunque acá no haya nada guardado", async () => {
    const { codigoDeLaCuenta } = await import("../../vestidor/registro");
    sala = (c) => (c.p === undefined ? Response.json({ p: "12", d: "x" }) : new Response(null, { status: 204 }));
    const { raiz } = await montar();
    await vi.waitFor(() => expect(boton(raiz)).not.toBeNull());
    expect(estado.nombre).toBe(SESION.nombre);
    await vi.waitFor(() => expect(pedidos).toContain("saluda:12"));
    expect(codigoDeLaCuenta(SESION.cuenta)).toBe("12");
    expect(mandados()).toEqual([]);
  });

  it("quien ya había elegido se ve con el suyo en la espera, aunque en Hola se lo haya dibujado con el de su nombre", async () => {
    const { guardarEl, poner } = await import("../../vestidor/registro");
    let anotada = false;
    poner(null);
    // En Hola todavía no se sabe de qué cuenta es.
    const { raiz, mirarDeNuevo } = await montar({
      sesion: async () => (guardarEl(SESION.cuenta, "12"), { ...SESION, nombre: "Nora Paz" }),
      yo: async () => ({ ...propio(), anotada }),
    });
    expect(raiz.querySelector("#cmp-hola:not([hidden])")).not.toBeNull();
    await vi.waitFor(() => expect(pedidos).toContain("saluda:"));
    pedidos = [];
    anotada = true;
    guardarMemoria(localStorage, SALA, { cuenta: SESION.cuenta, fase: "abierta", resultado: null, comprobante: null, guardado: AHORA });
    raiz.querySelector<HTMLButtonElement>("#cmp-hola .cmp-accion button")?.click();
    await asentar();
    await mirarDeNuevo();
    expect(raiz.querySelector("#cmp-adentro:not([hidden])")).not.toBeNull();
    await vi.waitFor(() => expect(pedidos).toContain("saluda:12"));
    await vi.waitFor(() => expect(pedidos).toContain("quieto:12"));
  });

  it.each([
    ["antes de entrar", { sesion: async () => null }],
    ["antes de anotarse", { yo: async () => ({ ...propio(), anotada: false }) }],
    ["con la lista sellada", { yo: async () => propio("sellada") }],
    ["con el resultado", { yo: async () => ({ ...propio("sorteada"), gano: true }) }],
  ] as const)("%s no está", async (_cuando, cambios) => {
    // Con el vestidor ya bajado, que es cuando podría aparecer.
    const { raiz: antes } = await montar();
    await vi.waitFor(() => expect(boton(antes)).not.toBeNull());
    const { raiz } = await montar(cambios);
    await new Promise((r) => setTimeout(r));
    vestir(raiz);
    expect(boton(raiz)).toBeNull();
  });

  it("lo que elige se manda con su llave y se lo dibuja de nuevo, ya vestido", async () => {
    const { raiz } = await montar();
    await vi.waitFor(() => expect(boton(raiz)).not.toBeNull());
    pedidos = [];
    boton(raiz)!.click();
    await vi.waitFor(() => expect(vestidor()).not.toBeNull());
    vestidor()!.querySelector<HTMLElement>(".vst-azar")!.click();
    vestidor()!.querySelector<HTMLElement>(".vst-listo")!.click();
    await vi.waitFor(() => expect(mandados()).toHaveLength(1));
    const [{ llave, p, cuenta }] = mandados() as [{ llave: string; p: string; cuenta: string }];
    expect([llave, cuenta]).toEqual([llaveDelCelular(SALA), SESION.cuenta]);
    expect(p).toMatch(/^2[0-9a-z]+$/);
    expect(vi.mocked(fetch).mock.calls.map((c) => c[0])).toEqual(expect.arrayContaining(["?con=mira", ""].map((x) => `https://s.tinkazo.app/v1/sala/AbCdEf12/personaje${x}`)));
    await vi.waitFor(() => expect(pedidos).toContain(`saluda:${p}`));
  });

  it.each(["cerrada", "sellada"] as const)("con la lista %s el vestidor se cierra sin guardar y el botón se va: la sala ya no lo toma", async (ya) => {
    const { codigoDeLaCuenta } = await import("../../vestidor/registro"), { raiz, mirarDeNuevo } = await montar();
    await vi.waitFor(() => expect(boton(raiz)).not.toBeNull());
    boton(raiz)!.click();
    await vi.waitFor(() => expect(vestidor()).not.toBeNull());
    vestidor()!.querySelector<HTMLElement>(".vst-azar")!.click();
    fase = ya;
    await mirarDeNuevo();
    await vi.waitFor(() => expect(vestidor()).toBeNull());
    await new Promise((r) => setTimeout(r));
    expect(boton(raiz)).toBeNull();
    expect(mandados()).toEqual([]);
    expect(codigoDeLaCuenta(SESION.cuenta)).toBe("");
    // Al cerrar la lista se le dice por qué se fue. Con la lista ya sellada no aparece nada nuevo.
    const nota = raiz.querySelector(".vst-cerro");
    expect(nota?.textContent).toBe(ya === "cerrada" ? "La lista ya cerró. Seguís con el personaje de antes." : undefined);
    if (nota) expect(document.activeElement).toBe(nota);
  });

  it("si la lista cerró y el celular todavía no lo sabía, acá va con el que tiene la sala y se lo dice, y el que eligió queda en su cuenta", async () => {
    const { codigoDeLaCuenta } = await import("../../vestidor/registro"), d = await cifrarEquipo(CLAVE, { nombre: "Ana Quispe", integrantes: [] });
    const { raiz } = await montar();
    await vi.waitFor(() => expect(boton(raiz)).not.toBeNull());
    sala = (c) => (c.p === undefined ? Response.json({ p: "12", d }) : Response.json({ error: "fase" }, { status: 409 }));
    boton(raiz)!.click();
    await vi.waitFor(() => expect(vestidor()).not.toBeNull());
    vestidor()!.querySelector<HTMLElement>(".vst-azar")!.click();
    vestidor()!.querySelector<HTMLElement>(".vst-listo")!.click();
    await vi.waitFor(() => expect(raiz.querySelector(".vst-cerro")?.textContent).toBe("La lista ya cerró. Seguís con el personaje de antes."));
    expect(boton(raiz)).toBeNull();
    expect(document.activeElement).toBe(raiz.querySelector(".vst-cerro"));
    expect(codigoDeLaCuenta(SESION.cuenta)).toBe(mandados()[0]!.p);
    await vi.waitFor(() => expect(pedidos.at(-1)).toMatch(/:12$/));
  });

  /** El que eligió en Tu cuenta, antes de abrir la campaña. */
  const conElDeSuCuenta = async (codigo: string): Promise<Partial<DepsDelCelular>> => {
    const { guardarEl } = await import("../../vestidor/registro");
    return { sesion: async () => (guardarEl(SESION.cuenta, codigo), SESION) };
  };

  it.each([
    ["cerrada", "", ""], ["cerrada", "13", "13"], ["sellada", "", ""], ["sellada", "13", "13"],
  ] as const)("abrir la campaña con la lista %s no toca el que eligió en Tu cuenta: acá va con el de la sala (%j) y no manda nada", async (ya, tiene, seVe) => {
    const { codigoDeLaCuenta, elPuesto } = await import("../../vestidor/registro");
    fase = ya;
    sala = (c) => (c.p === undefined ? Response.json({ p: tiene, d: "x" }) : Response.json({ error: "fase" }, { status: 409 }));
    const { raiz, mirarDeNuevo } = await montar({ ...(await conElDeSuCuenta("12")), yo: async () => propio(ya) });
    await vi.waitFor(() => expect(fetch).toHaveBeenCalled());
    await vi.waitFor(() => expect(elPuesto()).toBe(seVe));
    await vi.waitFor(() => expect(pedidos.at(-1)).toMatch(new RegExp(`:${seVe}$`)));
    // Tampoco con las pantallas que siguen.
    await mirarDeNuevo();
    await new Promise((r) => setTimeout(r));
    expect(elPuesto()).toBe(seVe);
    expect(codigoDeLaCuenta(SESION.cuenta)).toBe("12");
    expect(mandados()).toEqual([]);
    expect([boton(raiz), raiz.querySelector(".vst-cerro")]).toEqual([null, null]);
  });

  it("si la lista se vuelve a abrir, vale otra vez el que eligió, y se manda", async () => {
    const { elPuesto } = await import("../../vestidor/registro");
    fase = "cerrada";
    const { raiz, mirarDeNuevo } = await montar(await conElDeSuCuenta("12"));
    await vi.waitFor(() => expect(elPuesto()).toBe(""));
    fase = "abierta";
    await mirarDeNuevo();
    await vi.waitFor(() => expect(mandados().map(({ p }) => p)).toEqual(["12"]));
    expect(elPuesto()).toBe("12");
    await vi.waitFor(() => expect(boton(raiz)).not.toBeNull());
  });

  it.each(["sellada", "cerrada"] as const)("lo que eligió sin señal y no llegó antes de que la lista quede %s no se ve acá: va con el que tiene la sala", async (ya) => {
    const { codigoDeLaCuenta, elPuesto } = await import("../../vestidor/registro"), { raiz, mirarDeNuevo } = await montar();
    await vi.waitFor(() => expect(boton(raiz)).not.toBeNull());
    sala = () => Response.json({}, { status: 503 });
    boton(raiz)!.click();
    await vi.waitFor(() => expect(vestidor()).not.toBeNull());
    vestidor()!.querySelector<HTMLElement>(".vst-azar")!.click();
    vestidor()!.querySelector<HTMLElement>(".vst-listo")!.click();
    await vi.waitFor(() => expect(mandados()).toHaveLength(1));
    const eligio = mandados()[0]!.p!;
    expect(elPuesto()).toBe(eligio);
    sala = (c) => (c.p === undefined ? Response.json({ p: "13", d: "x" }) : Response.json({ error: "fase" }, { status: 409 }));
    fase = ya;
    await mirarDeNuevo();
    await vi.waitFor(() => expect(elPuesto()).toBe("13"));
    await vi.waitFor(() => expect(pedidos.at(-1)).toMatch(/:13$/));
    expect(codigoDeLaCuenta(SESION.cuenta)).toBe(eligio);
    // Sin ventana ni aviso nuevo.
    expect([vestidor(), raiz.querySelector(".vst-cerro")]).toEqual([null, null]);
  });

  it("quien recarga sin señal recupera su botón apenas vuelve", async () => {
    const d = await cifrarEquipo(CLAVE, { nombre: "Ana Quispe", integrantes: [] });
    let hay = false;
    sala = () => (hay ? Response.json({ p: "", d }) : Response.json({}, { status: 503 }));
    const lentas: (() => void)[] = [], original = globalThis.setTimeout;
    // Las dos preguntas que siguen esperan 5 y 20 segundos: acá corren cuando se lo pedimos.
    vi.stubGlobal("setTimeout", ((f: () => void, ms?: number, ...a: unknown[]) => (ms === 5_000 || ms === 20_000 ? (lentas.push(f), 0) : original(f, ms, ...(a as [])))) as typeof setTimeout);
    const { raiz } = await montar({ sesion: async () => ({ ...SESION, nombre: null }) }, { recarga: true });
    for (const n of [1, 2]) {
      await vi.waitFor(() => expect(lentas.length).toBeGreaterThan(0));
      expect(fetch).toHaveBeenCalledTimes(n);
      lentas.shift()!();
      await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(n + 1));
    }
    await new Promise((r) => original(r));
    expect(boton(raiz)).toBeNull();
    hay = true;
    dispatchEvent(new Event("online"));
    await vi.waitFor(() => expect(boton(raiz)).not.toBeNull());
  });

  it("donde no hay con qué mandarlo no está, y no se arma ninguna llave", async () => {
    // Una vez con todo, así el vestidor ya bajó.
    const { raiz: antes } = await montar();
    await vi.waitFor(() => expect(boton(antes)).not.toBeNull());
    for (const [cambios, llave] of [[{ memoria: null }, true], [{}, false]] as const) {
      const { raiz } = await montar(cambios, { llave });
      await new Promise((r) => setTimeout(r));
      vestir(raiz);
      expect(boton(raiz)).toBeNull();
      if (!llave) expect(localStorage.getItem("tinkazo.equipo.llaves")).toBeNull();
    }
    expect(ELEGIDO).toBe(GUARDADO);
  });

  it("quien recarga una campaña de personas recupera su nombre y su personaje, y con la sala de antes espera igual", async () => {
    const d = await cifrarEquipo(CLAVE, { nombre: "Ana Quispe", integrantes: [] });
    const sinNombre = { sesion: async () => ({ ...SESION, nombre: null }) };
    sala = (c) => (c.p === undefined ? Response.json({ p: "12", d }) : new Response(null, { status: 204 }));
    const { raiz } = await montar(sinNombre, { recarga: true });
    await vi.waitFor(() => expect(boton(raiz)).not.toBeNull());
    expect(estado.nombre).toBe("Ana Quispe");
    await vi.waitFor(() => expect(pedidos).toContain("saluda:12"));
    estado.nombre = null;
    sala = () => Response.json({ error: "no-existe" }, { status: 404 });
    const { raiz: deAntes } = await montar(sinNombre, { recarga: true });
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
    expect(boton(deAntes)).toBeNull();
    expect(deAntes.querySelector("#cmp-adentro:not([hidden])")).not.toBeNull();
  });

  it("quien volvió al de su nombre sin señal no recibe de vuelta el de antes: se lo dice a la sala", async () => {
    const d = await cifrarEquipo(CLAVE, { nombre: "Ana Quispe", integrantes: [] });
    sala = (c) => (c.p === undefined ? Response.json({ p: "12", d }) : new Response(null, { status: 204 }));
    const { guardarEl, codigoDeLaCuenta } = await import("../../vestidor/registro"), { cuenta } = SESION;
    await montar({ sesion: async () => {
      // Como queda el aparato cuando ya eligió y volvió.
      guardarEl(cuenta, "12");
      guardarEl(cuenta, "");
      return SESION;
    } });
    await vi.waitFor(() => expect(pedidosALaSala().map(({ p }) => p)).toEqual([undefined, ""]));
    expect(codigoDeLaCuenta(cuenta)).toBe("");
    expect(pedidos).not.toContain("saluda:12");
  });

  it("con el correo por confirmar el botón no está: lo que hay que tocar es eso", () => {
    const css = readFileSync("src/vestidor/en-el-celular.css", "utf8");
    expect(css).toContain(".cmp:is(.cmp-con-tarjeta, .cmp-con-codigo, .cmp-con-nota) .vst-en-la-sala { display: none; }");
    // Va después de la que lo muestra y pesa más.
    expect(css.indexOf("display: none; }\n.cmp .vst-en-la-sala:active")).toBeGreaterThan(css.indexOf(".cmp .vst-en-la-sala { display: inline-flex"));
  });
});
