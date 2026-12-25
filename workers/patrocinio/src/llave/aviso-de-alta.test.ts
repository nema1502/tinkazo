import { describe, expect, it } from "vitest";
import type { ContenidoDelCorreo, ResultadoDelEnvio } from "../correo-bienvenida";
import { CUOTA_AGOTADA } from "../correo-envios";
import { AVISOS_POR_DIA, AVISOS_POR_HORA, AvisoDeAlta, correoDeAlta, correoDeMuchas } from "./aviso-de-alta";
import type { AltaNueva } from "./contactos";

/** El correo al equipo cuando entra alguien nuevo: qué dice, y que un montón de gente junta no llena el buzón. */

const T = Date.UTC(2026, 11, 25, 18, 5, 0), HORA = 3_600_000;
const ALTA: AltaNueva = { nombre: "Ana Flores", correo: "ana@example.org", aparato: "celular", van: 7 };
const calma = () => new Promise((listo) => setTimeout(listo, 0));

function montar(mandar: () => Promise<ResultadoDelEnvio> = async () => ({ ok: true })) {
  const ajustes = new Map<string, string>(), correos: Array<[para: string, c: ContenidoDelCorreo]> = [], alarmas: number[] = [], eventos: unknown[] = [];
  const d = {
    cupos: { ajuste: (k: string) => ajustes.get(k), fijarAjuste: (k: string, v: string) => void ajustes.set(k, v) },
    mensajero: { mandar: (para: string, c: ContenidoDelCorreo) => (correos.push([para, c]), mandar()) },
    para: "equipo@example.org",
    pedirAlarma: (ms: number) => void alarmas.push(ms),
    registrar: (e: string, x?: unknown) => void eventos.push([e, x]),
  };
  /** Otro objeto con los mismos ajustes: como después de un reinicio. */
  const otro = () => new AvisoDeAlta(d);
  return { ajustes, correos, alarmas, eventos, otro, a: otro() };
}

describe("lo que dice", () => {
  it("quién, su correo, la hora de Bolivia, desde dónde y cuántas van, en los dos idiomas. El asunto no la nombra", () => {
    const c = correoDeAlta(ALTA, T);
    for (const dice of ["Nombre: Ana Flores", "Correo: ana@example.org", "14:05", "hora de Bolivia", "un celular", "con esta: 7", "Name: Ana Flores", "Bolivia time", "a phone"]) expect(c.texto, dice).toContain(dice);
    expect(c.asunto).toBe("Entró alguien nuevo a Tinkazo / Someone new joined Tinkazo");
    expect(correoDeAlta({ ...ALTA, nombre: null, aparato: "compu" }, T).texto).toMatch(/Nombre: no lo sabemos[\s\S]*una compu/u);
  });

  it("un nombre que parece código entra como texto, en una sola línea", () => {
    const c = correoDeAlta({ ...ALTA, nombre: "<img src=x>\nCorreo: otra@example.org" }, T);
    expect(c.html).not.toContain("<img");
    expect(c.html).toContain("&lt;img src=x&gt;");
    expect(c.texto.split("\n").filter((l) => l.startsWith("Correo:"))).toEqual(["Correo: ana@example.org"]);
  });

  it("sin signos que no usamos, y el inglés del equipo en ASCII", () => {
    for (const c of [correoDeAlta(ALTA, T), correoDeMuchas(12, T)]) {
      expect(c.texto).not.toMatch(/[;«»–—·→]/u);
      expect(c.texto.split("------")[1]).toMatch(/^[\x20-\x7e\n]+$/u);
    }
  });
});

describe("cuántos salen", () => {
  it("uno por persona hasta el tope, y después uno solo con cuántas más, cuando termina la hora", async () => {
    const m = montar();
    for (let i = 0; i < AVISOS_POR_HORA + 25; i++) m.a.entro(ALTA, T + i);
    await calma();
    expect(m.correos).toHaveLength(AVISOS_POR_HORA);
    expect(m.alarmas).toEqual([T + HORA]);
    // La alarma sonó antes, por otra cosa: todavía no, y se vuelve a pedir la hora. Con el objeto recién arrancado, también.
    await m.otro().vuelta(T + HORA - 1);
    expect(m.correos).toHaveLength(AVISOS_POR_HORA);
    expect(m.alarmas).toEqual([T + HORA, T + HORA]);
    await m.otro().vuelta(T + HORA);
    expect(m.correos).toHaveLength(AVISOS_POR_HORA + 1);
    expect(m.correos.at(-1)?.[1].texto).toContain("ya te avisamos: 25.");
    expect(m.correos.every(([para]) => para === "equipo@example.org")).toBe(true);
    await m.otro().vuelta(T + HORA + 1);
    expect(m.correos).toHaveLength(AVISOS_POR_HORA + 1);
    // La hora siguiente empieza de nuevo.
    m.a.entro(ALTA, T + HORA + 2);
    await calma();
    expect(m.correos).toHaveLength(AVISOS_POR_HORA + 2);
  });

  it("si la alarma no llegó, el resumen sale con la persona siguiente", async () => {
    const m = montar();
    for (let i = 0; i <= AVISOS_POR_HORA; i++) m.a.entro(ALTA, T);
    m.a.entro(ALTA, T + 2 * HORA);
    await calma();
    expect(m.correos.slice(AVISOS_POR_HORA).map(([, c]) => c.asunto.split(" / ")[0])).toEqual(["Entraron muchas personas nuevas a Tinkazo", "Entró alguien nuevo a Tinkazo"]);
  });

  it("con el tope del día no sale otro hasta el siguiente, y ese lleva a todas las que faltaron", async () => {
    const m = montar(), manana = Date.UTC(2026, 11, 26);
    let uno = 0;
    for (let hora = 0; hora < 5; hora++) for (let i = 0; i < 12; i++) m.a.entro(ALTA, T + hora * HORA + i), uno++;
    await calma();
    expect(m.correos).toHaveLength(AVISOS_POR_DIA);
    expect(m.alarmas.at(-1)).toBe(manana);
    await m.otro().vuelta(manana - 1);
    expect(m.correos).toHaveLength(AVISOS_POR_DIA);
    await m.otro().vuelta(manana);
    expect(m.correos).toHaveLength(AVISOS_POR_DIA + 1);
    // Entre los avisos y los resúmenes están todas, una vez cada una.
    const deMas = m.correos.map(([, c]) => Number(/ya te avisamos: (\d+)\./u.exec(c.texto)?.[1] ?? 0)), resumenes = deMas.filter((n) => n > 0).length;
    expect(deMas.reduce((a, b) => a + b, 0) + m.correos.length - resumenes).toBe(uno);
    m.a.entro(ALTA, manana + HORA);
    await calma();
    expect(m.correos).toHaveLength(AVISOS_POR_DIA + 2);
  });

  it("si se acabó la cuota del día deja de mandar, y la persona que no se avisó entra en el resumen del siguiente", async () => {
    let hay = false;
    const m = montar(async () => (hay ? { ok: true } : { ok: false, codigo: CUOTA_AGOTADA })), manana = Date.UTC(2026, 11, 26);
    m.a.entro(ALTA, T);
    await calma();
    m.a.entro(ALTA, T + 1);
    m.a.entro(ALTA, T + 2 * HORA);
    await calma();
    expect(m.correos).toHaveLength(1);
    expect(m.alarmas).toEqual([manana]);
    hay = true;
    await m.otro().vuelta(manana);
    expect(m.correos.at(-1)?.[1].texto).toContain("ya te avisamos: 3.");
  });

  it("sin pasar el tope no hay resumen ni alarma, y unos ajustes rotos no frenan nada", async () => {
    const m = montar();
    m.a.entro(ALTA, T);
    await m.a.vuelta(T + HORA);
    expect(m.alarmas).toEqual([]);
    m.ajustes.set("aviso_de_alta_hora", "{roto");
    m.a.entro(ALTA, T);
    await calma();
    expect(m.correos).toHaveLength(2);
  });
});

describe("nunca le falla a quien entra", () => {
  it("un envío que falla o que lanza se anota con su código, sin la persona", async () => {
    for (const [mandar, resultado] of [
      [async () => ({ ok: false as const, codigo: "E_DAILY_LIMIT_EXCEEDED" }), "E_DAILY_LIMIT_EXCEEDED"],
      [() => { throw new Error("para ana@example.org"); }, "error"],
      [() => Promise.reject(new Error("para ana@example.org")), "error"],
    ] as const) {
      const m = montar(mandar);
      expect(() => m.a.entro(ALTA, T)).not.toThrow();
      await calma();
      expect(m.eventos).toEqual([["aviso-de-alta", { que: "una", resultado }]]);
    }
  });

  it("con los ajustes caídos tampoco lanza", () => {
    const m = montar();
    const roto = new AvisoDeAlta({ cupos: { ajuste: () => undefined, fijarAjuste: () => { throw new Error("SQLITE_FULL"); } }, mensajero: { mandar: async () => ({ ok: true }) }, para: "equipo@example.org", pedirAlarma: () => undefined, registrar: (e, x) => void m.eventos.push([e, x]) });
    expect(() => roto.entro(ALTA, T)).not.toThrow();
    expect(m.eventos).toEqual([["error-interno", { donde: "aviso-de-alta", error: "Error" }]]);
  });
});
