/**
 * La foto de llegada: el último instante antes de saberse queda congelado en blanco y negro, se calla todo y una raya de luz barre la
 * imagen de punta a punta. Es el mismo cuadro que se estaba viendo, así que no muestra nada que no se haya visto.
 */

import { BARRE, DURA } from "./compas";
import { COLOR, entre01, lienzoNuevo, mezcla, suave } from "./lienzo";
import type { Escena, Medida } from "./tipos";

export interface EscenaDeLaFoto extends Escena {
  /** La imagen congelada, encendida en dorado. Vale cuando la escena ya empezó. */
  readonly dorada: HTMLCanvasElement;
}

/** Con menos claridad que esto, de 0 a 1, la foto se aclara. */
const NOCHE = 0.3;
/** Hasta esta claridad va con todo el aclarado. Desde ahí lleva cada vez menos, y desde `DE_DIA` nada: sobre una escena clara, la lavaba. */
const PAREJA = 0.45;
const DE_DIA = 0.55;
/** Cuánto mide de clara una imagen en grises, de 0 a 1. */
function claridad(de: HTMLCanvasElement): number {
  const { lienzo, c } = lienzoNuevo(16, 16);
  c.imageSmoothingEnabled = true;
  c.drawImage(de, 0, 0, 16, 16);
  const d = c.getImageData(0, 0, 16, 16).data;
  lienzo.width = 0;
  let suma = 0;
  for (let i = 0; i < d.length; i += 4) suma += d[i] ?? 0;
  return suma / 256 / 255;
}

export function escenaDeLaFoto(m: Medida): EscenaDeLaFoto {
  const gris = lienzoNuevo(m.ancho, m.alto), dorada = lienzoNuevo(m.ancho, m.alto);
  let tomada = false;

  const tomar = (de: HTMLCanvasElement): void => {
    const { c, lienzo } = gris, tapar = (que: GlobalCompositeOperation, color: string, alfa = 1): void => {
      c.globalCompositeOperation = que;
      c.globalAlpha = alfa;
      c.fillStyle = color;
      c.fillRect(0, 0, m.ancho, m.alto);
    };
    c.drawImage(de, 0, 0);
    tapar("saturation", "#808080");
    const aclara = entre01((DE_DIA - claridad(lienzo)) / (DE_DIA - PAREJA));
    // Más contraste: la imagen sobre ella misma. Una clara, además, se oscurece un poco: así se separa del fondo lo que hay adelante.
    c.globalCompositeOperation = "multiply";
    c.globalAlpha = 0.45 * (1 - aclara);
    c.drawImage(lienzo, 0, 0);
    c.globalCompositeOperation = "overlay";
    c.globalAlpha = 0.75;
    c.drawImage(lienzo, 0, 0);
    c.globalCompositeOperation = "screen";
    c.globalAlpha = 0.55 * aclara;
    c.drawImage(lienzo, 0, 0);
    // Una escena de noche pide más luz: cuánta, según lo que mide de claro toda la imagen.
    for (let falta = NOCHE - claridad(lienzo); falta > 0.02; falta -= NOCHE / 2) {
      c.globalAlpha = Math.min(1, (falta * 2) / NOCHE);
      c.drawImage(lienzo, 0, 0);
    }
    c.globalCompositeOperation = "source-over";
    c.globalAlpha = 1;
    dorada.c.drawImage(lienzo, 0, 0);
    dorada.c.globalCompositeOperation = "color";
    dorada.c.fillStyle = COLOR.amarillo;
    dorada.c.fillRect(0, 0, m.ancho, m.alto);
    dorada.c.globalCompositeOperation = "lighter";
    dorada.c.globalAlpha = 0.35;
    dorada.c.fillRect(0, 0, m.ancho, m.alto);
    tomada = true;
  };

  return {
    segundos: DURA.foto, dorada: dorada.lienzo,
    dibujar(c, t) {
      if (!tomada) tomar(c.canvas);
      const [desde, hasta] = BARRE, k = entre01((t - desde) / (hasta - desde)), late = (en: number): number => (t >= en ? 0.022 * Math.exp(-9 * (t - en)) : 0);
      const e = mezcla(1.02, 1.11, suave(t / DURA.foto)) + late(0) * 2 + late(0.5) + late(1), giro = mezcla(0, -0.018, t / DURA.foto);
      c.save();
      c.translate(m.ancho / 2, m.alto / 2);
      c.rotate(giro);
      c.scale(e, e);
      c.imageSmoothingEnabled = true;
      c.drawImage(gris.lienzo, -m.ancho / 2, -m.alto / 2);
      c.imageSmoothingEnabled = false;
      c.restore();
      // Fuera de la raya queda en penumbra.
      const x = mezcla(-0.25, 1.25, k) * m.ancho, medio = m.ancho * 0.3, sombra = c.createLinearGradient(x - medio, 0, x + medio, 0);
      sombra.addColorStop(0, "rgba(10,6,22,.34)");
      sombra.addColorStop(0.5, "rgba(10,6,22,0)");
      sombra.addColorStop(1, "rgba(10,6,22,.34)");
      c.fillStyle = sombra;
      c.fillRect(0, 0, m.ancho, m.alto);
      if (k > 0) {
        const ancho = m.ancho * 0.13, luz = c.createLinearGradient(x - ancho, 0, x + ancho, 0);
        luz.addColorStop(0, "rgba(255,244,214,0)");
        luz.addColorStop(0.46, "rgba(255,244,214,.42)");
        luz.addColorStop(0.5, "rgba(255,255,255,1)");
        luz.addColorStop(0.54, "rgba(255,244,214,.42)");
        luz.addColorStop(1, "rgba(255,244,214,0)");
        c.save();
        c.globalCompositeOperation = "lighter";
        c.fillStyle = luz;
        c.fillRect(x - ancho, 0, ancho * 2, m.alto);
        c.restore();
      }
      // El obturador: las dos hojas pegan sobre la imagen, que se ve desde el primer cuadro, y al abrirse queda el marco de una foto.
      const abre = suave(t / 0.16), franja = mezcla(m.alto * 0.16, m.alto * 0.035, abre);
      c.fillStyle = "#0a0616";
      c.fillRect(0, 0, m.ancho, franja);
      c.fillRect(0, m.alto - franja, m.ancho, franja);
    },
    soltar() {
      for (const { lienzo } of [gris, dorada]) lienzo.width = lienzo.height = 0;
    },
  };
}
