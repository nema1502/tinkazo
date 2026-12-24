import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { personajeValido } from "../../workers/sala/src/personaje";
import { CAMPOS, CATALOGO, escribir, leer } from "../vestidor/codigo";
import { altaDe, campanaAbierta, montarMundo, personaDePrueba, type MundoDeSala, type SalaDeCampana } from "./mundo-sala";

vi.mock("cloudflare:workers", async () => await import("./cloudflare-falso"));

/**
 * El personaje que eligió quien se anota, contra el código de la sala de verdad: entra solo con la llave de su celular, solo si es una
 * combinación que existe, y se va con la inscripción.
 */

const AHORA = Date.UTC(2026, 11, 28, 15, 0, 0);
const LLAVE = (i: number): string => `celular${i}`.padEnd(22, "x");
const CODIGO = "12030001", OTRO = "15";

describe("qué personaje acepta la sala", () => {
  it("es el mismo catálogo que ofrece el vestidor, campo por campo", () => {
    CAMPOS.forEach((campo, i) => {
      const con = (n: number): string => `1${"0".repeat(i)}${n.toString(36)}`;
      const tope = CATALOGO[campo].length;
      for (let n = 1; n <= tope; n++) expect(personajeValido(con(n)), `${campo} ${n}`).toBe(true);
      expect(personajeValido(con(tope + 1)), `${campo} de más`).toBe(false);
    });
    expect(personajeValido(`1${"0".repeat(CAMPOS.length)}1`)).toBe(false);
  });

  it("lo que acepta, el vestidor lo lee y lo vuelve a escribir igual", () => {
    for (const codigo of [CODIGO, OTRO, "1000000000001", "25", "2000000000001"]) {
      expect(personajeValido(codigo)).toBe(true);
      const p = leer(codigo);
      expect(p && escribir(p, codigo.startsWith("2"))).toBe(codigo);
    }
  });

  it("no acepta nada más", () => {
    for (const malo of ["", "1", "10", "120", "2", "20", "250", "35", "05", "1Z", "1<b>", "1 2", "12\n", "15".repeat(40), "https://example.org", null, 15, ["15"], { p: "15" }]) {
      expect(personajeValido(malo), JSON.stringify(malo)).toBe(false);
    }
  });
});

describe("el personaje en la sala", () => {
  let mundo: MundoDeSala;

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(AHORA);
    mundo = await montarMundo();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  const con = (token: string): { cabeceras: Record<string, string> } => ({ cabeceras: { Authorization: `Bearer ${token}` } });
  const elegir = (id: string, cuerpo: unknown, cabeceras: Record<string, string> = {}): Promise<Response> =>
    mundo.pedir(`/v1/sala/${id}/personaje`, { cuerpo, cabeceras });
  const losDe = async (s: SalaDeCampana): Promise<unknown> => {
    const r = await mundo.pedir(`/v1/sala/${s.id}/campana/personajes`, con(s.token));
    return r.ok ? ((await r.json()) as { personajes: unknown }).personajes : r.status;
  };
  const fase = async (s: SalaDeCampana, cual: string): Promise<void> => {
    const r = await mundo.pedir(`/v1/sala/${s.id}/campana/fase`, { metodo: "PUT", cuerpo: { fase: cual }, ...con(s.token) });
    expect(r.status).toBe(204);
  };

  describe("en una campaña", () => {
    let sala: SalaDeCampana;
    const ana = (): ReturnType<typeof personaDePrueba> => personaDePrueba(mundo, 1);

    beforeEach(async () => {
      sala = await campanaAbierta(mundo, AHORA);
    });

    it("se guarda con la inscripción, se cambia y se saca", async () => {
      const p = ana();
      expect((await altaDe(mundo, sala.id, p)).status).toBe(201);
      expect((await elegir(sala.id, { llave: p.llave, cuenta: p.cuenta, p: CODIGO })).status).toBe(204);
      expect(await losDe(sala)).toEqual([[p.cuenta, CODIGO]]);
      expect((await elegir(sala.id, { llave: p.llave, cuenta: p.cuenta, p: OTRO })).status).toBe(204);
      expect(await losDe(sala)).toEqual([[p.cuenta, OTRO]]);
      expect((await elegir(sala.id, { llave: p.llave, cuenta: p.cuenta, p: "" })).status).toBe(204);
      expect(await losDe(sala)).toEqual([]);
    });

    it("nadie le cambia el personaje a otra persona", async () => {
      const p = ana(), q = personaDePrueba(mundo, 2);
      await altaDe(mundo, sala.id, p);
      await altaDe(mundo, sala.id, q);
      expect((await elegir(sala.id, { llave: q.llave, cuenta: p.cuenta, p: CODIGO })).status).toBe(404);
      expect((await elegir(sala.id, { llave: LLAVE(9), cuenta: p.cuenta, p: CODIGO })).status).toBe(404);
      // Sin decir de qué cuenta, en una campaña de cuentas no se adivina: un celular puede haber anotado a dos.
      expect((await elegir(sala.id, { llave: p.llave, p: CODIGO })).status).toBe(400);
      expect(await losDe(sala)).toEqual([]);
    });

    it("lo que no es un personaje no entra, ni lo que llega de otro sitio", async () => {
      const p = ana();
      await altaDe(mundo, sala.id, p);
      const suyo = { llave: p.llave, cuenta: p.cuenta };
      for (const cuerpo of [{ ...suyo, p: "1<b>" }, { ...suyo, p: "1z" }, { ...suyo, p: 15 }, { ...suyo, llave: "corta", p: OTRO }, { ...suyo, cuenta: "x", p: OTRO }, [], "15"]) {
        expect((await elegir(sala.id, cuerpo)).status, JSON.stringify(cuerpo)).toBe(400);
      }
      expect((await elegir(sala.id, { ...suyo, p: OTRO }, { Origin: "https://example.org" })).status).toBe(403);
      expect(await losDe(sala)).toEqual([]);
    });

    it("quien vuelve a abrir la página ve lo suyo con su llave, y nadie más", async () => {
      const p = ana();
      await altaDe(mundo, sala.id, p);
      const suyo = { llave: p.llave, cuenta: p.cuenta };
      expect(await (await elegir(sala.id, suyo)).json()).toEqual({ p: "", d: "A".repeat(60) });
      await elegir(sala.id, { ...suyo, p: CODIGO });
      expect(await (await elegir(sala.id, suyo)).json()).toEqual({ p: CODIGO, d: "A".repeat(60) });
      expect((await elegir(sala.id, { ...suyo, llave: LLAVE(9) })).status).toBe(404);
    });

    it("solo quien organiza ve los de todos", async () => {
      expect((await mundo.pedir(`/v1/sala/${sala.id}/campana/personajes`)).status).toBe(403);
      expect((await mundo.pedir(`/v1/sala/${sala.id}/campana/personajes`, con("x".repeat(22)))).status).toBe(403);
    });

    it("se elige con la lista abierta: desde que se cierra no, y lo que ya eligió se sigue leyendo", async () => {
      const p = ana();
      await altaDe(mundo, sala.id, p);
      expect((await elegir(sala.id, { llave: p.llave, cuenta: p.cuenta, p: CODIGO })).status).toBe(204);
      await fase(sala, "cerrada");
      expect((await elegir(sala.id, { llave: p.llave, cuenta: p.cuenta, p: OTRO })).status).toBe(409);
      expect(((await (await elegir(sala.id, { llave: p.llave, cuenta: p.cuenta })).json()) as { p: string }).p).toBe(CODIGO);
      for (const ya of ["sellada", "sorteada"]) {
        mundo.ejecutar(`sala:${sala.id}`, "UPDATE sala SET v = ? WHERE k = 'fase'", ya);
        expect((await elegir(sala.id, { llave: p.llave, cuenta: p.cuenta, p: OTRO })).status, ya).toBe(409);
      }
      expect(await losDe(sala)).toEqual([[p.cuenta, CODIGO]]);
    });

    it("se borra al quitar a esa persona", async () => {
      const p = ana();
      await altaDe(mundo, sala.id, p);
      await elegir(sala.id, { llave: p.llave, cuenta: p.cuenta, p: CODIGO });
      const r = await mundo.pedir(`/v1/sala/${sala.id}/campana/quitar`, { cuerpo: { n: 1, motivo: "pidio" }, ...con(sala.token) });
      expect(r.status).toBe(204);
      expect(mundo.ejecutar(`sala:${sala.id}`, "SELECT * FROM personajes")).toEqual([]);
      expect((await elegir(sala.id, { llave: p.llave, cuenta: p.cuenta, p: CODIGO })).status).toBe(404);
    });

    it("un celular no puede cambiarlo sin parar, y eso no frena a los demás", async () => {
      const p = ana(), q = personaDePrueba(mundo, 2);
      await altaDe(mundo, sala.id, p);
      await altaDe(mundo, sala.id, q);
      const dio: number[] = [];
      for (let i = 0; i < 30; i++) dio.push((await elegir(sala.id, { llave: p.llave, cuenta: p.cuenta, p: i % 2 ? CODIGO : OTRO })).status);
      expect(dio[0]).toBe(204);
      expect(dio.at(-1)).toBe(429);
      expect((await elegir(sala.id, { llave: q.llave, cuenta: q.cuenta, p: CODIGO })).status).toBe(204);
    });
  });

  describe("en una sala de juegos", () => {
    let sala: SalaDeCampana;
    const anotar = async (i: number, h = i): Promise<number> => {
      const r = await mundo.pedir(`/v1/sala/${sala.id}`, { cuerpo: { d: "A".repeat(60), h: `h${h}`.padEnd(43, "x"), llave: LLAVE(i) } });
      expect(r.ok, String(r.status)).toBe(true);
      return ((await r.json()) as { n: number }).n;
    };
    interface Vivo { ns: number[]; pv?: number; personajes?: [number, string][] }
    const vivo = async (resto = ""): Promise<Vivo> => (await (await mundo.pedir(`/v1/sala/${sala.id}/vivo?desde=0${resto}`)).json()) as Vivo;

    beforeEach(async () => {
      const r = await mundo.pedir("/v1/sala", { metodo: "POST" });
      expect(r.status).toBe(201);
      sala = (await r.json()) as SalaDeCampana;
    });

    it("llega a los demás celulares, y solo cuando cambió", async () => {
      await anotar(1);
      await anotar(2);
      expect(await vivo()).not.toHaveProperty("personajes");
      expect((await vivo("&p=-1")).personajes).toEqual([]);
      expect((await elegir(sala.id, { llave: LLAVE(2), p: CODIGO })).status).toBe(204);
      const ve = await vivo("&p=0");
      expect(ve.personajes).toEqual([[2, CODIGO]]);
      const igual = await vivo(`&p=${ve.pv}`);
      expect(igual.pv).toBe(ve.pv);
      expect(igual).not.toHaveProperty("personajes");
    });

    it("cada celular cambia solo el suyo", async () => {
      const n = await anotar(1), otra = await anotar(2);
      expect((await elegir(sala.id, { llave: LLAVE(9), p: CODIGO })).status).toBe(404);
      expect((await elegir(sala.id, { llave: LLAVE(1), p: CODIGO })).status).toBe(204);
      expect((await vivo("&p=-1")).personajes).toEqual([[n, CODIGO]]);
      expect((await elegir(sala.id, { llave: LLAVE(2), p: OTRO })).status).toBe(204);
      expect((await vivo("&p=-1")).personajes).toEqual([[n, CODIGO], [otra, OTRO]]);
    });

    it("sigue a quien corrige su nombre, y se va con quien se quita", async () => {
      await anotar(1);
      await elegir(sala.id, { llave: LLAVE(1), p: CODIGO });
      const n = await anotar(1, 7), antes = await vivo("&p=-1");
      expect(antes.ns).toEqual([n]);
      expect(antes.personajes).toEqual([[n, CODIGO]]);
      expect((await mundo.pedir(`/v1/sala/${sala.id}/nombres/${n}`, { metodo: "DELETE", ...con(sala.token) })).status).toBe(204);
      const despues = await vivo(`&p=${antes.pv}`);
      expect(despues.personajes).toEqual([]);
      expect((await elegir(sala.id, { llave: LLAVE(1), p: CODIGO })).status).toBe(404);
    });

    it("desde que se comparte la ronda no cambia", async () => {
      await anotar(1);
      const ronda = { r: 1000, randomness: "b".repeat(64), listHash: "a".repeat(64), k: 1 };
      mundo.ejecutar(`sala:${sala.id}`, "INSERT INTO sala (k, v) VALUES ('ronda', ?)", JSON.stringify(ronda));
      expect((await elegir(sala.id, { llave: LLAVE(1), p: CODIGO })).status).toBe(409);
    });
  });

  it("una sala que no existe no se crea por preguntar", async () => {
    expect((await elegir("AbCdEf12", { llave: LLAVE(1), p: CODIGO })).status).toBe(404);
  });
});
