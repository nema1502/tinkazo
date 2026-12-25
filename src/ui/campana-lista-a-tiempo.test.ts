// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { leerEvento } from "../evento-cuenta";
import { eventoDeEmpresa } from "../stellar/evento-pagado";
import type { EstadoDelPatrocinio } from "../stellar/patrocinador";

/**
 * El renglón del panel para quien pagó su evento: que le queda un solo cierre de lista, o que falta algo de nuestro lado. Se dice al
 * abrir el panel, y nada cambia desde el toque de Sellar hasta que se cierra el resultado. El servicio es de mentira.
 */

const CUENTA = "GBRPYHIL2CI3FNQ4BXLFMNDLFJUNPU2HY3ZMFSHONUCEOASW7QC7OX2H";
const h = vi.hoisted(() => ({ estado: null as unknown, preguntas: 0, cobro: true, sesion: { address: "GBRPYHIL2CI3FNQ4BXLFMNDLFJUNPU2HY3ZMFSHONUCEOASW7QC7OX2H" } as { address: string } | null, app: { frozen: null as unknown } }));
vi.mock("./wallet-ui", () => ({ currentSession: () => h.sesion }));
vi.mock("../state", () => ({ app: h.app }));
vi.mock("../stellar/cobro-oficial", () => ({ cobroPorUso: () => h.cobro }));
vi.mock("./show/en-pleno-sorteo", () => ({ enPlenoSorteo: () => false }));
vi.mock("../stellar/patrocinador", () => ({
  ultimoEstado: () => h.estado,
  estadoDelPatrocinio: async () => {
    h.preguntas++;
    return h.estado;
  },
}));

const RESPUESTA = { prendida: true, horas: 12, tandas: 4, premios: 50, abierto: null, usa: [{ hasta: 50, usa: 1 }], cortesia: 0, lugar: true, tope: { quedan: 9, max: 12, faltaMs: null } };
/** Lo que se supo de la cuenta, leído como lo lee el sitio. */
const contesta = (empresa?: unknown): void => {
  const evento = leerEvento({ ...RESPUESTA, ...(empresa === undefined ? {} : { empresa }) });
  h.estado = { rige: "portero", cupo: {}, oficial: { acceso: true, sorteos: { quedan: 1, proximoVence: null }, evento } } as unknown as EstadoDelPatrocinio;
};
const avisa = (cual = "tinkazo:patrocinio"): void => void document.dispatchEvent(new CustomEvent(cual, { detail: null }));

let panel: HTMLElement;
let dejar: () => void = () => undefined;
const dice = (): string => panel.querySelector("#cpo-a-tiempo")?.textContent ?? "";
const abrir = async (): Promise<void> => {
  dejar = (await import("./campana-lista-a-tiempo")).decirATiempo(panel);
};

beforeEach(() => {
  document.body.innerHTML = '<section id="cpo-panel"><div id="cpo-cab"></div></section>';
  panel = document.getElementById("cpo-panel") as HTMLElement;
  Object.assign(h, { estado: null, preguntas: 0, cobro: true, sesion: { address: CUENTA } });
  h.app.frozen = null;
});
afterEach(() => dejar());

describe("lo que se sabe antes de la noche", () => {
  it("con un solo cierre lo dice, y con más no dice nada", async () => {
    contesta({ cierres: 4 });
    await abrir();
    expect(h.preguntas).toBe(1);
    expect(dice()).toBe("");
    contesta({ cierres: 1 });
    avisa();
    expect(dice()).toBe("Podés cerrar la lista una vez más en este evento. Esperá a que estén todos.");
    contesta({ cierres: 4 });
    avisa();
    expect(panel.querySelector("#cpo-a-tiempo")).toBeNull();
  });

  it("si falta algo de nuestro lado lo dice al abrir, con un botón para escribir", async () => {
    contesta({ cierres: 1, falta: "creditos" });
    await abrir();
    expect(dice()).toContain("Falta algo de nuestro lado para tu sorteo.");
    // La dirección se lee: en una compu sin programa de correo el botón no abre nada.
    for (const tx of Object.values((await import("./campana-lista-a-tiempo")).TEXTOS_A_TIEMPO)) expect(tx.falta).toContain("hola@tinkazo.app");
    expect(panel.querySelector("#cpo-a-tiempo button")?.textContent).toBe("Escribir a Tinkazo");
    expect(panel.querySelector("#cpo-a-tiempo")?.getAttribute("role")).toBe("status");
  });

  it("desde el toque de Sellar hasta que se cierra el resultado no aparece ni cambia nada, y después se pone al día", async () => {
    contesta({ cierres: 2 });
    await abrir();
    const { marcarTocoSellar } = await import("./logo-a-tiempo");
    marcarTocoSellar(true);
    contesta({ cierres: 1, falta: "red" });
    avisa();
    avisa("tinkazo:sesion");
    expect([dice(), h.preguntas]).toEqual(["", 1]);
    h.app.frozen = {};
    marcarTocoSellar(false);
    avisa();
    expect(dice()).toBe("");
    h.app.frozen = null;
    avisa("tinkazo:momento");
    expect(dice()).toContain("Falta algo de nuestro lado");
  });

  it("usado el último cierre, deja de decir que queda uno, y no vuelve con el resultado a la vista", async () => {
    contesta({ cierres: 1 });
    await abrir();
    const { marcarTocoSellar } = await import("./logo-a-tiempo");
    marcarTocoSellar(true);
    avisa();
    // En el toque todavía no se usó: queda como estaba.
    expect(dice()).toContain("una vez más");
    h.app.frozen = {};
    marcarTocoSellar(false);
    expect(panel.querySelector("#cpo-a-tiempo")).toBeNull();
    avisa("tinkazo:momento");
    expect(dice()).toBe("");
    // Lo que falta de nuestro lado no cambió por sellar: queda como estaba.
    h.app.frozen = null;
    contesta({ cierres: 1, falta: "red" });
    avisa();
    h.app.frozen = {};
    avisa("tinkazo:momento");
    expect(dice()).toContain("Falta algo de nuestro lado");
  });

  it("con el servicio que no aparta nada, sin sesión, en Prueba o con otra clase de cuenta, no existe", async () => {
    contesta();
    await abrir();
    expect(dice()).toBe("");
    for (const cambio of [{ sesion: null }, { cobro: false }]) {
      contesta({ cierres: 1 });
      Object.assign(h, { cobro: true, sesion: { address: CUENTA } }, cambio);
      avisa();
      expect(dice()).toBe("");
    }
    Object.assign(h, { cobro: true, sesion: { address: "tk:alguien" }, preguntas: 0 });
    avisa("tinkazo:sesion");
    expect(h.preguntas).toBe(0);
  });

  it("lo que no se entiende del servicio es como no decirlo", () => {
    const leido = (empresa: unknown) => {
      contesta(empresa);
      return eventoDeEmpresa(h.estado as EstadoDelPatrocinio);
    };
    for (const mal of [null, "uno", {}, { cierres: -1 }, { cierres: "1" }, { cierres: 1.5 }]) expect(leido(mal), JSON.stringify(mal)).toBeNull();
    expect(leido({ cierres: 3, falta: "otra" })).toEqual({ cierres: 3 });
    expect(eventoDeEmpresa({ rige: "cerrado", motivo: "apagado" })).toBeNull();
    expect(eventoDeEmpresa(null)).toBeNull();
  });

  it("los dos idiomas dicen lo mismo, sin punto y coma ni signos raros, y el inglés en ASCII", async () => {
    const { TEXTOS_A_TIEMPO } = await import("./campana-lista-a-tiempo");
    expect(Object.keys(TEXTOS_A_TIEMPO.en)).toEqual(Object.keys(TEXTOS_A_TIEMPO.es));
    for (const s of [...Object.values(TEXTOS_A_TIEMPO.es), ...Object.values(TEXTOS_A_TIEMPO.en)]) expect(s).not.toMatch(/[;«»·—–]/u);
    for (const s of Object.values(TEXTOS_A_TIEMPO.en)) expect(s).toMatch(/^[\x20-\x7e]+$/);
  });
});
