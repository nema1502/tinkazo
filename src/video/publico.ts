/** La gente del sorteo abajo del cuadro: cada quien con su figura, en filas, saltando y levantando los brazos cuando pasa algo. */

import type { Clave } from "../personajes/clave";
import { altoConBorde, medidas } from "../personajes/figuras";
import { lienzoDeFigura } from "../personajes/lienzo";
import { AIRE_DEL_LUGAR, TONOS, type Tonos } from "../personajes/tonos";
import { azar } from "./lienzo";
import { CUERPO, pararMuneco, type Munecos } from "./munecos";
import type { Pincel } from "./tipos";

/** Dónde se para la gente, en píxeles. `arriba` es hasta dónde se asoma la última fila. */
export interface Tribuna {
  readonly x: number;
  readonly ancho: number;
  readonly arriba: number;
  readonly abajo: number;
  /** Lo que ocupa quien está al medio, desde el centro para cada lado: ahí no se para nadie. */
  readonly medio?: number;
}

/** De adelante para atrás, cada fila con sus colores más apagados: lo que cuenta está arriba. */
const FILAS: readonly Tonos[] = [
  TONOS.oscuro,
  { ...TONOS.oscuro, aire: [AIRE_DEL_LUGAR.noche, 0.3] },
  { ...TONOS.oscuro, aire: [AIRE_DEL_LUGAR.noche, 0.55] },
];
/** La ola: a qué altura lleva los brazos cada uno mientras festeja. */
const OLA = [1, 0.5, 0, 0.5] as const;
const QUIETA = medidas("chico");

/**
 * Arma el público, con la primera fila apoyada abajo y las de atrás asomadas por encima. Va en el orden de la
 * lista y no dice nada de quién ganó. `salvo`: quienes ya están en otro lugar del cuadro.
 */
export function gente(caras: readonly (Clave | null)[], z: Tribuna, celda: number, salvo: Iterable<number> = [], munecos: Munecos | null = null): (c: Pincel, t: number, salto: number, baja?: number) => void {
  const { medio = 0 } = z, cada = (QUIETA.ancho + 1) * celda, alto = QUIETA.alto * celda, caben = medio ? 2 * Math.ceil((z.ancho / 2 - medio) / cada) : Math.ceil(z.ancho / cada) + 1, fuera = new Set([...salvo].map((i) => caras[i]));
  // Quien está dos veces en la lista se ve una sola.
  const quienes = [...new Set(caras)].filter((k) => !fuera.has(k)), cuantas = Math.min(FILAS.length, Math.max(1, Math.ceil(quienes.length / caben)));
  const sube = cuantas > 1 ? (z.abajo - alto - z.arriba) / (cuantas - 1) : 0, filas = Array.from({ length: cuantas }, (_, f) => quienes.slice(f * caben, (f + 1) * caben));
  return (c, t, salto, baja = 0) => {
    for (let f = cuantas - 1; f >= 0; f--) {
      const suyos = filas[f] ?? [], paso = suyos.length * cada < z.ancho ? Math.min(z.ancho / Math.max(1, suyos.length), cada * 1.35) : cada;
      const x0 = z.x + z.ancho / 2 - ((suyos.length - 1) * paso) / 2 + (f % 2 ? paso / 2 : 0), y0 = z.abajo + baja - f * sube;
      suyos.forEach((k, i) => {
        // Con alguien al medio, uno a cada lado, desde el centro para afuera.
        const x = medio ? z.x + z.ancho / 2 + (i % 2 ? 1 : -1) * (medio + cada * ((i >> 1) + (f % 2 ? 0.75 : 0.3))) : x0 + i * paso;
        const pasa = salto < 0 ? -1 : t - salto - azar(i + f * 40, 51) * 0.16, vuela = pasa > 0 && pasa < 0.42;
        const salta = vuela ? Math.sin((pasa / 0.42) * Math.PI) * 4 : Math.abs(Math.sin(t * (2.2 + azar(i, 52)) + i * 1.7)) * 1.4;
        const festeja = pasa > 0 && pasa < 1.1 + azar(i, 53) * 0.8, brazos = festeja ? OLA[(i + f + Math.floor(t * 5)) % OLA.length] ?? 0 : 0;
        // El muñeco va de cuerpo entero y con la cabeza del tamaño de la de su figura: los de adelante pisan justo debajo del cuadro.
        const muneco = munecos?.delPublico(k, brazos, FILAS[f]?.aire);
        if (muneco) {
          pararMuneco(c, muneco, x, y0 + (8 - salta) * celda, ((QUIETA.alto + 8) * celda) / CUERPO.manos);
          return;
        }
        const gesto = brazos ? { sube: brazos, cara: "rie" as const } : undefined, lado = altoConBorde("chico", gesto) * celda;
        // Un cuadrito más abajo que el piso: al saltar no se le ve el borde de abajo.
        c.drawImage(lienzoDeFigura(k, lado, { nivel: "chico", gesto, tonos: FILAS[f] }), Math.round(x - lado / 2), Math.round(y0 + 4 * celda - Math.round(salta) * celda - lado));
      });
    }
  };
}
