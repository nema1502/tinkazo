import { describe, expect, it } from "vitest";
import { enTanda } from "./carrera-caminata";
import { PANTALLAS_SOLIDOS, geometriaDe, type GeometriaDePrueba } from "./carrera-caminata-datos";
import type { Pantalla } from "./carrera-forma";
import { BAJA, haciendo, huella, pasoDe, picnicDe, rectDe, tendido, ultimoQuePisa, type Picnic } from "./carrera-picnic";
import { ctxDe } from "./carrera-prueba";
import { planCarrera, type Datos } from "./carrera-show";

/** Quien se queda en el camino está de picnic: a la vista hasta el final, y nadie le pisa el aguayo. */

interface Ronda { d: Datos; g: GeometriaDePrueba; P: Pantalla; picnic: Picnic; que: string }
function* rondas(gente: readonly number[], semillas: readonly number[]): Generator<Ronda> {
  for (const n of gente) for (const s of semillas) {
    const d = planCarrera(ctxDe(n, s)).datos;
    for (const [pantalla, P] of PANTALLAS_SOLIDOS) {
      const g = geometriaDe(d, P), picnic = picnicDe({ d, tr: g.tr, arena: d.tandas.length ? g.ub.formaArena : null, arenaX: g.ub.arenaX, caminata: g.cam, rocas: [] });
      yield { d, g, P, picnic, que: `${pantalla}, ${n} personas, semilla ${s}` };
    }
  }
}
/** Dónde está la llama de `persona`, como la dibuja la escena, o nada si no está en el camino. */
function llamaEn({ d, g }: Ronda, persona: number, t: number): { x: number; y: number; esc: number; echada: boolean } | null {
  const i = d.tandas.findIndex((h) => h.miembros.includes(persona)), h = d.tandas[i];
  if (h && (t < d.tSalida || h.noPasan.includes(persona))) {
    const e = enTanda(h, persona, t, g.ub.formaArena, g.ub.arenaX, g.cam, d.tandas[i - 1], i === d.tandas.length - 1);
    return e.que === "oculta" ? null : { ...e, echada: e.que === "echada" };
  }
  const p = g.tr.posicion(persona, t);
  return p.visible ? { ...p, echada: p.momento?.kind === "echada" } : null;
}

describe("el picnic", () => {
  it("nadie desaparece: a toda hora cada persona de la lista corre, mira o está de picnic", () => {
    for (const r of rondas([9, 12, 24, 40, 60, 200], [1, 2])) {
      const mantas = new Map(r.picnic.mantas.map((m) => [m.persona, m])), turnos = new Map(r.picnic.turnos.map((x) => [x.persona, x]));
      for (let t = 0; t < r.d.tCrown; t += 0.37) for (let p = 0; p < r.d.n; p++) {
        const a = haciendo({ manta: mantas.get(p), turno: turnos.get(p), tFiesta: r.picnic.tFiesta }, t);
        // Quien no está al costado va en su llama, o en el piso al lado de ella: la escena tiene que tenerla.
        if (a.que === "mira" || a.que === "costado" || a.que === "fiesta") continue;
        expect(llamaEn(r, p, t), `${r.que}: la ${p} a los ${t.toFixed(2)} s (${a.que})`).not.toBeNull();
      }
    }
  });

  it("cada quien que no llega a la recta tiene su aguayo, y nadie más", () => {
    for (const r of rondas([3, 8, 12, 24, 60, 200], [1, 2, 3])) {
      const quedan = [...r.d.tandas.flatMap((h) => h.noPasan), ...r.d.tiempos.echadas.map((e) => e.quien)].sort((a, b) => a - b);
      expect(r.picnic.mantas.map((m) => m.persona).sort((a, b) => a - b), r.que).toEqual(quedan);
      if (r.d.n <= 8) expect(quedan).toEqual([]);
    }
  });

  it("nadie pisa un aguayo tendido, en ninguna pantalla", () => {
    const pisan: string[] = [];
    for (const r of rondas([9, 12, 18, 24, 40, 60, 120, 200], [1, 2, 3])) {
      const todos = Array.from({ length: r.d.n }, (_, i) => i), hasta = Math.min(r.d.tCrown, r.picnic.tFiesta);
      const desde = Math.min(...r.picnic.mantas.map((m) => m.baja));
      for (let t = desde; t < hasta; t += 1 / 12) {
        const puestos = r.picnic.mantas.filter((m) => tendido(m, t) > 0 && t < m.hasta);
        if (!puestos.length) continue;
        const llamas = todos.map((p) => ({ p, l: llamaEn(r, p, t) }));
        for (const m of puestos) {
          const c = rectDe(m);
          for (const { p, l } of llamas) {
            if (!l || p === m.persona) continue;
            const h = huella(l.x, l.y, l.esc), x = Math.min(c.x1, h.x1) - Math.max(c.x0, h.x0), y = Math.min(c.y1, h.y1) - Math.max(c.y0, h.y0);
            // Un roce de menos de la décima parte de su cuerpo es el paso de una muestra a la otra. La que ya está echada puede apoyar el costado en el borde del de al lado.
            if (x > 0.1 * (h.x1 - h.x0) && y > (l.echada ? 0.3 : 0.1) * (h.y1 - h.y0)) pisan.push(`${r.que}: la ${p}${l.echada ? " echada" : ""} sobre el de la ${m.persona} a los ${t.toFixed(2)} s, ${x.toFixed(0)} por ${y.toFixed(0)}`);
          }
        }
      }
    }
    expect([...new Set(pisan.map((x) => x.split(" a los ")[0]))].slice(0, 12)).toEqual([]);
  });

  it("buscar el último paso que pisa un lugar da lo mismo que mirarlos uno por uno", () => {
    let pisan = 0;
    for (let caso = 0; caso < 400; caso++) {
      const de = (i: number): number => Math.abs(Math.sin(caso * 91.7 + i * 12.9898) * 43758.5453) % 1, n = 1 + Math.floor(de(1) * 90);
      const huellas = Array.from({ length: n }, (_, i) => (de(i + 5) < 0.1 ? null : huella(i * 20 * de(2), 40 * de(i + 200), 0.6))), r = rectDe({ x: 900 * de(3), y: 40 * de(4), ancho: 60, hondo: 20 }), desde = Math.floor(n * de(6)) - 1;
      let uno = -1;
      huellas.forEach((h, i) => { if (h && i > desde && h.x0 < r.x1 && h.x1 > r.x0 && h.y0 < r.y1 && h.y1 > r.y0) uno = i; });
      expect(ultimoQuePisa(pasoDe(huellas), r, desde), `${caso}`).toBe(uno);
      if (uno >= 0) pisan++;
    }
    expect(pisan).toBeGreaterThan(40);
    expect(pisan).toBeLessThan(360);
  });

  it("se tiende enseguida, y casi todos miden una llama y media", () => {
    const esperas: number[] = [];
    let grandes = 0, hay = 0;
    for (const r of rondas([12, 18, 24], [1, 2, 3, 4, 5, 6, 7, 8])) for (const m of r.picnic.mantas) {
      const cae = r.d.tiempos.cae.get(m.persona) as number;
      hay++;
      esperas.push(m.baja - cae);
      if (m.ancho > 1.2 * 74 * m.esc * 1.45) grandes++;
    }
    esperas.sort((a, b) => a - b);
    // Alcanza a saludar desde el lomo, y tiende el aguayo mientras todavía se lo ve.
    expect(esperas[0]).toBeGreaterThanOrEqual(0.6 - 1e-9);
    expect(esperas[Math.floor(hay / 2)]).toBeLessThan(3);
    expect(esperas[Math.floor(0.9 * hay)]).toBeLessThan(6);
    expect(grandes / hay).toBeGreaterThan(0.8);
  });

  it("nadie se baja mientras su llama todavía frena, tampoco cuando no hay ningún lugar libre", () => {
    let hay = 0;
    for (const r of rondas([12, 24, 60], [1, 2, 3])) for (const m of r.picnic.mantas) {
      if (!r.d.tiempos.cae.has(m.persona)) continue;
      expect(m.baja - (r.d.tiempos.cae.get(m.persona) as number), `${r.que}: la ${m.persona}`).toBeGreaterThanOrEqual(r.g.tr.frenadoDe(m.persona) - 1e-9);
      hay++;
    }
    expect(hay).toBeGreaterThan(20);
    // Con alguien parado para siempre en todos lados: no lo espera, pero a su llama sí.
    const [r] = rondas([12], [1]) as unknown as Iterable<Ronda>, { d, g } = r as Ronda, tr = Object.create(g.tr) as typeof g.tr;
    tr.muestras = (desde, hasta, paso) => {
      const de = g.tr.muestras(desde, hasta, paso), largo = [...de.values()][0]?.length ?? 0;
      d.tiempos.echadas.forEach((e, i) => {
        const q = g.tr.posicion(e.quien, e.t + 10);
        for (const [j, dx] of [-4, -3, -2, -1, 0, 1, 2, 3, 4].entries()) de.set(1000 + 10 * i + j, Float64Array.from({ length: largo }, (_, k) => [q.x + 60 * dx * q.esc, q.y, 0, 3 * q.esc][k % 4] as number));
      });
      return de;
    };
    tr.frenadoDe = () => 1.6;
    const { mantas } = picnicDe({ d, tr, arena: null, arenaX: 0, caminata: null, rocas: [] });
    for (const m of mantas) expect(m.baja).toBeCloseTo((d.tiempos.cae.get(m.persona) as number) + 1.6);
  });

  it("el lugar y la hora no miran quién gana", () => {
    for (const r of rondas([18, 60], [1, 2])) {
      const pregunta = new Proxy(r.d, { get(o, k) { if (/campeona|ganador|winner/i.test(String(k))) throw new Error(`miró ${String(k)}`); return Reflect.get(o, k) as unknown; } });
      expect(picnicDe({ d: pregunta, tr: r.g.tr, arena: r.d.tandas.length ? r.g.ub.formaArena : null, arenaX: r.g.ub.arenaX, caminata: r.g.cam, rocas: [] })).toEqual(r.picnic);
    }
  });

  it("saluda, baja, desenrolla, se sienta y come, en ese orden", () => {
    const manta = { persona: 0, x: 0, y: 0, ancho: 1, hondo: 1, esc: 1, baja: 10, hasta: 40 }, en = (t: number) => haciendo({ manta, tFiesta: 40 }, t).que;
    expect([9, 10.1, 10 + BAJA + 0.1, 11.1, 12, 41].map(en)).toEqual(["corre", "baja", "desenrolla", "se sienta", "come", "fiesta"]);
    expect(tendido(manta, 10)).toBe(0);
    expect(tendido(manta, 11)).toBe(1);
  });
});
