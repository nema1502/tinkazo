// @vitest-environment jsdom
import { Vector3, type Camera } from "three";
import { describe, expect, it, vi } from "vitest";
import { camara3D, type Geometria3D } from "./carrera-3d-mapa";
import { cajaDelJinete, escenaDePrueba } from "./carrera-3d-escena-prueba";
import { bordesDelMundo } from "./carrera-bordes";
import { crearCamara3D } from "./carrera-camara";
import { pantallaDe } from "./carrera-camara-prueba";
import { geometriaDe } from "./carrera-caminata-datos";
import { LLAMA_HOCICO, arribaDelCartel, vistaDelCorral } from "./carrera-forma";
import { picnicDe } from "./carrera-picnic";
import { ctxDe } from "./carrera-prueba";
import { RECTA, planCarrera } from "./carrera-show";
import { FOTO } from "./foto-de-llegada";
import { Odometro } from "./llama-marcha";

/** Todos se ven: cada persona de la lista tiene su muñeco en la pantalla, con la cara a la vista, cuando se la busca en la largada. En la llegada, ninguna cara tapa a otra. */
vi.setConfig({ testTimeout: 60_000 });

const PANTALLAS = ([[1366, 768], [1920, 1080], [844, 390], [390, 844]] as const).map(([w, h]) => [`${w}x${h}`, pantallaDe(w, h)] as const);

describe("todos se ven", () => {
  for (const [nombre, P] of PANTALLAS) it(`${nombre}: cada muñeco está en la pantalla y casi ninguna cara queda atrás de otra`, async () => {
    for (const n of [2, 5, 12, 18, 24, 30]) {
      const d = planCarrera(ctxDe(n, 3)).datos, g = geometriaDe(d, P), Xs = g.F0 + d.distAbre * P.w, metaX = Xs + RECTA * P.w + LLAMA_HOCICO * g.carr.esc;
      const G: Geometria3D = {
        ...bordesDelMundo({ d, grupo: g.forma, corre: Math.max(g.tr.delta(), g.tr.apertura()), tanda: null, carr: g.carr, Xs, u: P.u }), w: P.w, h: P.h, u: P.u, F0: g.F0, Xs, metaX, gateX: g.ub.gateX,
        y0: g.forma.y0, y1: g.forma.y1, carY0: g.carr.y0, carY1: g.carr.y1, carN: g.carr.n, zonas: [], pasoPostes: 0.2 * P.w, conPorton: false, conPortonesRecta: false, tAbre: d.tAbre, corral: g.forma.profundidad + 370 * P.u,
        rotuloMeta: "FIESTA", rotuloSalida: "", vallas: [], rocas: [], picnic: picnicDe({ d, tr: g.tr, arena: null, arenaX: g.ub.arenaX, caminata: g.cam, rocas: [] }),
      };
      const { frame } = await escenaDePrueba(G, { nombres: d.names, grupos: [d.gente] });
      const pasos = new Map(d.gente.map((p) => [p, new Odometro((t) => { const c = g.tr.posicion(p, t); return { x: c.x, y: c.y, esc: c.esc, ritmo: 1, apura: 1, visible: true }; }, 0.3)]));
      const puestosEn = (t: number) => d.lanes.map((persona) => ({ ...g.tr.posicion(persona, t), persona }));
      const director = crearCamara3D({ marco: { w: P.w, h: P.h, u: P.u }, tAbre: d.tAbre, tCrown: d.tCrown, tGolpe: d.tCrown + FOTO.golpe, metaX, carriles: { y0: g.carr.y0, y1: g.carr.y1, n: g.carr.n, esc: g.carr.esc } });
      const caras = (t: number, corren: readonly number[], aire: number): { afuera: number[]; tapadas: number[] } => {
        // En la largada la cámara del director; en el celular parado baja el corral para dejarle lugar a la tarjeta.
        const alto = P.retrato ? Math.min(0.4 * P.h, (Math.ceil(n / 2) + 1) * 24 * P.u) : 0, vista = vistaDelCorral(P, g.forma, { camX: g.F0 - (g.forma.ancla / P.w - 0.5) * P.w, atras: Math.min(...d.gente.map((p) => g.tr.posicion(p, d.tSalida).x)), yTop: P.retrato ? arribaDelCartel(P) + alto : null });
        const cam = { x: vista.x, y: vista.y + (P.retrato ? 0 : (0.03 * P.h) / vista.z), zoom: vista.z, rot: 0 };
        const base = camara3D(cam, P.w, P.h, P.u, g.forma.esc), mira = (hora: number) => director.cuadro({ t: hora, puestos: puestosEn(hora), puestosEn, base, ganadora: -1, golpeEn: null });
        // Como en el juego, la cámara viene de antes.
        for (let antes = t - 3; t > d.tAbre && antes < t; antes += 1 / 30) mira(antes);
        const q = t < d.tAbre ? null : mira(t);
        const escena = frame({
          t, w: P.w, h: P.h, cam, pose: q && q.plano !== "base" ? q.pose! : null, angosta: q?.angosta ?? null, campeona: d.campeona,
          gente: corren.map((persona) => { const c = g.tr.posicion(persona, t); return { persona, x: c.x, y: c.y, esc: c.esc, salto: 0, velocidad: 1, momento: null, andar: pasos.get(persona)!.en(t), semilla: 0.4 }; }),
        });
        const camara = escena.children.find((o) => (o as Camera).isCamera) as Camera;
        const vistas = corren.map((persona) => {
          const c = cajaDelJinete(escena, d.gente.indexOf(persona)), alto = c.max.y - c.min.y, y = c.max.y - 0.25 * alto, v = new Vector3((c.min.x + c.max.x) / 2, y, (c.min.z + c.max.z) / 2);
          const lejos = v.distanceTo(camara.position), p = v.clone().project(camara), q2 = v.clone().setY(y + 0.2 * alto).project(camara);
          return { persona, x: ((p.x + 1) / 2) * P.w, y: ((1 - p.y) / 2) * P.h, r: (Math.abs(q2.y - p.y) / 2) * P.h, lejos };
        });
        return {
          afuera: vistas.filter((v) => !(v.x > aire * v.r && v.x < P.w - aire * v.r && v.y > 0 && v.y < P.h)).map((v) => v.persona),
          // Tapada: otra cara más cerca cae encima de más de media.
          tapadas: vistas.filter((v) => vistas.some((o) => o !== v && o.lejos < v.lejos && Math.hypot(o.x - v.x, o.y - v.y) < 0.8 * o.r)).map((v) => v.persona),
        };
      };
      const largada = caras(d.tSalida - 0.6, d.gente, 0.5), llegada = caras(d.tCrown - 1, d.lanes, 0.5);
      expect(largada.afuera, `${n} personas en la largada`).toEqual([]);
      expect(largada.tapadas.length, `${n} personas en la largada`).toBeLessThanOrEqual(Math.floor(n / 8));
      expect(llegada.tapadas, `${n} personas en la llegada`).toEqual([]);
    }
  });
});
