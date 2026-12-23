/** La primera escena: qué se sortea. El premio cae sobre su podio, la gente salta y recién ahí aparece lo escrito. Con varios, caen de a uno. */

import type { Clave } from "../personajes/clave";
import type { Dibujo } from "../premios-vivos/dibujos";
import { COLOR, entre01, escribir, medirLugar, mezcla, parrafo, pintarFondo, polvo, ponerPremio, premioSuelto } from "./lienzo";
import { RENGLON } from "./letra";
import type { Munecos } from "./munecos";
import { gente } from "./publico";
import { TEXTOS_DEL_VIDEO } from "./textos";
import type { Escena, Medida, Pincel, SorteoDelVideo } from "./tipos";

/** Cuándo toca el podio cada premio, en segundos. */
export const CAEN_EN = [0.44, 0.6, 0.76] as const;
const CAIDA = 0.42;

/** Un escalón del podio, en cuadritos, con la luz arriba y el canto abajo. */
function escalon(c: Pincel, x: number, y: number, ancho: number, alto: number, u: number): void {
  c.fillStyle = COLOR.noche;
  c.fillRect(x - u, y - u, ancho + 2 * u, alto + 2 * u);
  c.fillStyle = "#6c4ce0";
  c.fillRect(x, y, ancho, alto);
  c.fillStyle = "#cbb9ff";
  c.fillRect(x, y, ancho, u);
  c.fillStyle = "#4a31a8";
  c.fillRect(x, y + alto - 2 * u, ancho, 2 * u);
  // El tejido de rombos en escalones, como el del aguayo.
  const T = ["a...b...", ".a.bab.a", "..abbba.", ".a.bab.a", "a...b..."], y0 = y + 3 * u;
  if (alto < 11 * u) return;
  T.forEach((fila, j) => {
    for (let i = 0; i * u < ancho; i++) {
      const q = fila[i % 8];
      if (q === ".") continue;
      c.fillStyle = q === "a" ? COLOR.magenta : COLOR.turquesa;
      c.fillRect(x + i * u, y0 + j * u, Math.min(u, ancho - i * u), u);
    }
  });
}

export function escenaDelPremio(s: SorteoDelVideo, m: Medida, caras: readonly (Clave | null)[], dibujos: readonly Dibujo[], munecos: Munecos | null = null): Escena {
  const vertical = m.alto > m.ancho, textos = TEXTOS_DEL_VIDEO[s.idioma], muestra = dibujos.slice(0, 3), varios = muestra.length > 1;
  const nombres = [...new Set(s.ganaron.map((g) => g.premio.trim()).filter(Boolean))];
  const titulo = textos.seSortea(s.ganaron.length, s.personas ?? new Set(s.participantes).size), quieto = CAEN_EN[muestra.length - 1] ?? 0;
  const u = 6, piso = vertical ? 812 : 540, cx = vertical ? m.ancho / 2 : 400;
  const lado = varios ? (vertical ? 216 : 216) : vertical ? 432 : 360;
  const paso = lado + 8, lugares = muestra.map((_, i) => cx + (i - (muestra.length - 1) / 2) * paso);
  // El del medio va más alto, como en un podio.
  const altoDe = (i: number): number => piso - (varios ? (muestra.length === 3 && i !== 1 ? 0 : 60) : 0);
  const publico = gente(caras, { x: 0, ancho: m.ancho, arriba: vertical ? 1130 : 640, abajo: m.alto }, vertical ? 6 : 5, [], munecos);

  return {
    segundos: 2.4,
    dibujar(c, t) {
      const golpe = CAEN_EN.reduce((a, en, i) => (i < muestra.length && t >= en ? en : a), -1), desde = golpe < 0 ? 9 : t - golpe;
      const tiembla = desde < 0.25 ? Math.round(Math.sin(desde * 70) * 10 * (1 - desde / 0.25)) : 0;
      c.save();
      c.translate(0, tiembla);
      pintarFondo(c, m, { x: cx, y: piso - lado * 0.55, noche: COLOR.noche, luz: COLOR.lila }, t, 1.5);
      const ancho = varios ? paso * muestra.length + 24 : lado + 96;
      if (varios) {
        escalon(c, cx - ancho / 2, piso, ancho, vertical ? 84 : 66, u);
        muestra.forEach((_, i) => { if (altoDe(i) < piso) escalon(c, (lugares[i] ?? 0) - lado / 2, altoDe(i), lado, piso - altoDe(i), u); });
      } else {
        escalon(c, cx - ancho / 2 - 36, piso + 36, ancho + 72, vertical ? 66 : 54, u);
        escalon(c, cx - ancho / 2, piso, ancho, 48, u);
      }
      muestra.forEach((dibujo, i) => {
        const en = CAEN_EN[i] ?? 0, x = lugares[i] ?? cx, base = altoDe(i), k = entre01((t - en + CAIDA) / CAIDA), pasa = t - en;
        // El premio apoya sus cuadritos justo en el podio: el dibujo deja uno de aire abajo.
        const y = base - lado + lado / 18 + (k < 1 ? -(1 - k * k) * (base * 0.62) : 0);
        const aplasta = pasa >= 0 && pasa < 0.36 ? Math.sin((pasa / 0.36) * Math.PI) * 0.14 * Math.cos(pasa * 26) : 0;
        c.save();
        c.translate(x, y + lado);
        c.scale(1 + aplasta, 1 - aplasta);
        if (k > 0 && k < 1) {
          c.fillStyle = COLOR.crema;
          for (const [dx, largo] of [[-0.36, 0.5], [-0.12, 0.8], [0.14, 0.65], [0.34, 0.45]] as const) {
            c.globalAlpha = 0.28;
            c.fillRect(Math.round(dx * lado), Math.round(-lado * (1 + largo)), u * 2, Math.round(lado * largo));
          }
          c.globalAlpha = 1;
        } else if (pasa > 0.5) c.translate(0, -Math.round(Math.abs(Math.sin((pasa - 0.5) * 3.2 + i)) * 2) * u);
        ponerPremio(c, premioSuelto(dibujo, lado, t % 1.9 > 1.62 ? "cerrados" : "abiertos"), -lado / 2, -lado);
        c.restore();
        polvo(c, x, base, lado * 0.8, pasa / 0.5, u * 4);
      });
      publico(c, t, golpe);
      c.restore();

      // Mientras algo cae no hay nada escrito: pasaría por delante del nombre.
      const entra = entre01((t - quieto) / 0.12), entraNombre = entre01((t - quieto - 0.1) / 0.12);
      if (entra <= 0) return;
      c.globalAlpha = entra;
      if (vertical) {
        const e = medirLugar(c, s.evento || titulo, { ancho: 620, max: 76, renglones: 2 }), fin = parrafo(c, e, m.ancho / 2, m.arriba, { al: "center", borde: COLOR.noche });
        const n1 = medirLugar(c, titulo, { ancho: 620, max: 40, renglones: 1 });
        if (s.evento) escribir(c, titulo, m.ancho / 2, fin + 40, n1.px, { al: "center", color: COLOR.luzDelCielo, borde: COLOR.noche });
        c.globalAlpha = entraNombre;
        const n = medirLugar(c, nombres.join(", "), { ancho: 640, max: varios ? 52 : 84, renglones: 2, alto: 132 });
        parrafo(c, n, m.ancho / 2, mezcla(956, 922, entraNombre) + (132 - n.lineas.length * n.px * RENGLON) / 2, { al: "center", borde: COLOR.noche });
        c.globalAlpha = 1;
      } else {
        const x = 780, ancho = m.ancho - x - 48;
        const e = medirLugar(c, s.evento || titulo, { ancho, max: 68, renglones: 3 }), n = medirLugar(c, nombres.join(", "), { ancho, max: varios ? 48 : 80, renglones: 3, alto: 230 });
        let y = parrafo(c, e, x, 110, { borde: COLOR.noche });
        if (s.evento) escribir(c, titulo, x, (y += 58), medirLugar(c, titulo, { ancho, max: 38, renglones: 1 }).px, { color: COLOR.luzDelCielo, borde: COLOR.noche });
        c.globalAlpha = entraNombre;
        parrafo(c, n, x + mezcla(40, 0, entraNombre), y + 16, { borde: COLOR.noche });
        c.globalAlpha = 1;
      }
    },
  };
}
