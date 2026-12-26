import { carrilesDe, formaDe, LLAMA_HOCICO } from "./carrera-forma";
import { TAM3D, ZC } from "./carrera-3d-mapa";
import { CUERPO } from "./carrera-marcha";
import { ENSANCHE } from "./carrera-obstaculos";
import { crucesDe, descartarPiedritas, elegirTropiezo, sembrarPiedritas, victimaDelTropiezo, type Cruce, type EntradaTropiezo, type Tropiezo } from "./carrera-piedritas";
import { finDeLaSiembra, sembrarRocas, type Roca } from "./carrera-rocas";
import { RECTA, type Datos } from "./carrera-show";
import { crearTrayectorias, type Trayectorias } from "./carrera-trayectorias";

/** Lo que comparten las pruebas de las piedritas y del tropiezo, que van en dos archivos para que corran a la vez. */

/**
 * La escena sin Pixi, con la siembra de la escena: las rocas, las piedritas (se tiran si alguien las pisa sin saltar) y, con `conTropiezo`,
 * el tropiezo, elegido como lo elige la escena.
 */
export function armar(d: Datos, W: number, H: number, conTropiezo = false): { tr: Trayectorias; rocas: Roca[]; piedritas: Roca[]; candidatas: Roca[]; tropiezo: Tropiezo | null; cruces: Cruce[]; altoFila: number } {
  const u = W < H ? Math.min(W / 420, H / 900) : H / 720;
  const P = { w: W, h: H, u, retrato: W < H, top: 60 * u, bottom: H - 90 * u };
  const forma = formaDe(P, Math.max(1, d.gente.length), 16 * u, 110 * u);
  const cuerpo = CUERPO * ENSANCHE * RECTA * W;
  forma.profundidad = Math.max(0, d.gente.length - 1) * d.orden.entrePuestos * cuerpo;
  const carr = carrilesDe(P, d.lanes.length, 16 * u);
  const F0 = -(60 * u + LLAMA_HOCICO * forma.esc);
  const Xs = F0 + d.distAbre * W;
  let piedritas: Roca[] = [];
  let tropiezo: Tropiezo | null = null;
  const tr = crearTrayectorias(d, {
    F0, Xs, ancho: W, cuerpo, forma, carr, caminata: null,
    get piedritas() {
      return piedritas;
    },
    get tropiezo() {
      return tropiezo;
    },
  });
  const xDeT = (t: number): number => F0 + d.dist(t) * W;
  const zonas = d.tramos.map((tramo, i) => ({ desde: i === 0 ? 0 : xDeT(tramo.t0), hasta: xDeT(tramo.t1), tipo: tramo.terreno }));
  const velocidades = d.tramos.map((tramo, i) => ((zonas[i]?.hasta ?? 0) - (zonas[i]?.desde ?? 0)) / Math.max(1e-9, tramo.t1 - tramo.t0));
  const candidatas = sembrarPiedritas({
    semilla: d.semillaRocas, zonas, velocidades, filasY: Array.from({ length: forma.filas }, (_, f) => forma.yPie(f)),
    esc: forma.esc, cuerpo, profundidad: forma.profundidad,
  });
  const filasY = Array.from({ length: forma.filas }, (_, f) => forma.yPie(f));
  const rocas = sembrarRocas({
    semilla: d.semillaRocas, zonas, filasY, y0: forma.y0, y1: forma.y1,
    huella: { atras: 36 * forma.esc * TAM3D, adelante: 38 * forma.esc * TAM3D, medio: (13 * forma.esc * TAM3D) / ZC, alto: 100 * forma.esc * TAM3D },
    cuerpo, esc: forma.esc, muestras: tr.muestras(d.tSalida, finDeLaSiembra(d), 1 / 30), echadas: d.tiempos.echadas.map((e) => ({ quien: e.quien, t: e.t })),
  });
  piedritas = candidatas;
  const conBrincos = tr.muestras(d.tSalida, finDeLaSiembra(d), 1 / 30);
  piedritas = descartarPiedritas(candidatas, conBrincos);
  const cruces = crucesDe(piedritas, conBrincos, d.tSalida, 1 / 30);
  if (conTropiezo) tropiezo = elegirTropiezo({ semilla: d.semillaRocas, piedritas, rocas, altoFila: forma.altoFila, muestras: conBrincos, desde: d.tSalida, paso: 1 / 30, victima: victimaDelTropiezo(entradaTropiezo(d)) }, cruces);
  return { tr, rocas, piedritas, candidatas, tropiezo, cruces, altoFila: forma.altoFila };
}

/** Lo que el tropiezo lee del plan: la semilla, los tramos, la gente y cuándo se echa cada una. Nada de la pantalla. */
export const entradaTropiezo = (d: Datos): EntradaTropiezo => ({ semilla: d.semillaRocas, tramos: d.tramos, gente: d.gente, cae: (p) => d.tiempos.cae.get(p) ?? Infinity });
