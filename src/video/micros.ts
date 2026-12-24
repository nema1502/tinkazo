/**
 * El micro del video, armado con las mismas imágenes y en los mismos lugares que en la espera (`../ui/espera-viva/micro/bus.ts`): atrás el
 * techo, los asientos, la carga y quien maneja, y adelante la chapa con sus ventanillas caladas y el letrero prendido. La gente va en el
 * medio. El logo de Stellar va aparte y al final. En el agua no va ningún logo, porque no se dan vuelta. Si una imagen no baja, ese pedazo va con su silueta, como en la espera.
 */

import type { Dibujo } from "../premios-vivos/dibujos";
import { pintarPremio, premioListo } from "../premios-vivos/lienzo";
import { ALTO_MICRO, bulto, chapa, CREMA, FONDO, HOJA, HUECOS, LETRAS, LLAMA, LOGO_STELLAR, LUCES, letraDelLetrero, enElLetrero, PINTURAS, RADIO, rueda, RUEDAS, silueta, STELLAR, SUELO, TECHO, VOLANTE, type Lugar, type Recorte } from "../ui/espera-viva/micro/bus";
import { imagenDelMicro, type Hoja } from "../ui/espera-viva/micro/imagenes";
import { FUENTE_DE, lienzoNuevo } from "./lienzo";
import type { Pincel } from "./tipos";

/** El aire que se le deja arriba, para lo que lleva en el techo, en unidades del micro. */
export const ARRIBA = 10;
/** Cuánto más finas que en la pantalla de lejos se hacen las capas y la gente: la cámara se acerca hasta el doble. */
export const FINO = 2;
/** Lo que se espera una imagen, en milisegundos. Una que se cuelga no frena el video: va su silueta. */
const PLAZO = 15_000;
/** Lo que gira una rueda: una vuelta en 1,2 segundos, como en `micro.css`. */
const VUELTA = 1.2;

export interface Micros {
  /** Lo que va detrás de la gente y lo que va adelante, y lo de adelante sin las letras, para el agua. Arrancan `ARRIBA` unidades antes y en `HOJA.x`. */
  readonly capas: readonly (readonly [atras: HTMLCanvasElement, delante: HTMLCanvasElement, enElAgua: HTMLCanvasElement])[];
  /** Una capa, con la punta del micro en `x, y`. */
  poner(c: Pincel, capa: HTMLCanvasElement, x: number, y: number): void;
  ruedas(c: Pincel, x: number, y: number, t: number): void;
  /** El logo de Stellar en la placa del micro `i`, tal como sale de su archivo. Si esa chapa no bajó no va: nunca queda solo. */
  stellar(c: Pincel, i: number, x: number, y: number): void;
  /** Si la imagen de algún premio del techo llegó con el video empezado, lo de atrás se vuelve a pintar con ella. */
  alDia(): void;
  soltar(): void;
}

/** Una imagen ya lista para pintar, o nada si no baja a tiempo. */
export async function bajar(src: string): Promise<HTMLImageElement | null> {
  const img = new Image();
  img.src = src;
  let reloj: ReturnType<typeof setTimeout> | undefined;
  const vence = new Promise<null>((ok) => { reloj = setTimeout(() => ok(null), PLAZO); });
  return Promise.race([img.decode().then(() => img, () => null), vence]).finally(() => clearTimeout(reloj));
}

/** Pinta suave: son imágenes, y el resto del video va con los bordes duros. */
function suave(c: Pincel, hacer: () => void): void {
  c.save();
  c.imageSmoothingEnabled = true;
  c.imageSmoothingQuality = "high";
  hacer();
  c.restore();
}

/** `cuantos` micros, cada uno de su color, que van a `destino`. Cada unidad del micro mide `u` píxeles. */
export async function hacerMicros(cuantos: number, destino: string, premios: readonly Dibujo[], u: number): Promise<Micros> {
  const colores = Array.from({ length: cuantos }, (_, i) => i % PINTURAS.length), hojas = new Map<Hoja, HTMLImageElement | null>();
  let stellar: HTMLImageElement | null = null;
  await Promise.all([...new Set<Hoja>(["comun", ...colores])].map(async (h) => hojas.set(h, await bajar(imagenDelMicro(h, false)))).concat(bajar(STELLAR).then((i) => ((stellar = i), hojas))));

  const poner = (c: Pincel, r: Recorte, dx = 0, dy = 0): void => {
    const hoja = hojas.get(r.hoja);
    if (!hoja) return;
    // Cada hoja tiene el ancho de su dibujo: con eso se sabe a cuántos píxeles va cada unidad.
    const k = hoja.naturalWidth / HOJA.ancho;
    c.drawImage(hoja, r.dx * k, r.dy * k, r.ancho * k, r.alto * k, (r.x + dx) * u, (r.y + dy) * u, r.ancho * u, r.alto * u);
  };
  const enLaCaja = (pintar: (c: Pincel) => void): HTMLCanvasElement => {
    const { lienzo, c } = lienzoNuevo(HOJA.ancho * u * FINO, (ALTO_MICRO + ARRIBA) * u * FINO);
    c.scale(FINO, FINO);
    c.translate(-HOJA.x * u, ARRIBA * u);
    suave(c, () => pintar(c));
    return lienzo;
  };
  const adentroDe = (c: Pincel, l: Lugar, pintar: () => void): void => {
    c.save();
    c.beginPath();
    c.rect(l.x * u, l.y * u, l.ancho * u, l.alto * u);
    c.clip();
    pintar();
    c.restore();
  };

  // Los premios van al medio del techo, y los bultos completan.
  const carga = [...new Set(premios)].slice(0, TECHO.cuantos), desde = Math.floor((TECHO.cuantos - carga.length) / 2), lado = 18 * Math.floor((TECHO.lado * u) / 16);
  const atras = (color: number, i: number): HTMLCanvasElement =>
    enLaCaja((c) => {
      c.save();
      c.scale(u, u);
      for (const [fondo, trazo] of hojas.get("comun") && hojas.get(color) ? [["#1d1430", HUECOS] as const] : silueta(color)) {
        c.fillStyle = fondo;
        c.fill(new Path2D(trazo));
      }
      c.restore();
      poner(c, FONDO);
      adentroDe(c, VOLANTE, () => poner(c, LLAMA, VOLANTE.x, VOLANTE.y));
      for (let j = 0; j < TECHO.cuantos; j++) {
        const premio = carga[j - desde], x = TECHO.x + j * TECHO.paso;
        if (premio) pintarPremio(c, premio, x * u + (TECHO.lado * u - lado) / 2, (TECHO.y + TECHO.lado + 1) * u - lado, lado);
        else poner(c, bulto(i + j), x, TECHO.y);
      }
    });
  const listos = (): number => carga.filter(premioListo).length;
  let pintados = listos();
  const capas = colores.map((color, i): [HTMLCanvasElement, HTMLCanvasElement, HTMLCanvasElement] => [
    atras(color, i),
    enLaCaja((c) => {
      poner(c, chapa(color));
      const letra = letraDelLetrero(destino), [x, y] = enElLetrero(letra);
      c.font = FUENTE_DE(letra * u, 700);
      c.textAlign = "center";
      c.lineJoin = "round";
      c.lineWidth = 1.5 * u;
      c.globalAlpha = 0.34;
      c.strokeStyle = LUCES.brillo;
      c.strokeText(destino, x * u, y * u);
      c.globalAlpha = 1;
      c.fillStyle = LUCES.letras;
      c.fillText(destino, x * u, y * u);
    }),
    enLaCaja((c) => {
      poner(c, chapa(color));
      // En el agua las letras no se leen: así la marca no aparece dada vuelta.
      c.fillStyle = PINTURAS[color]?.chapa ?? CREMA;
      c.beginPath();
      if (hojas.get(color)) c.roundRect(LETRAS.x * u, LETRAS.y * u, LETRAS.ancho * u, LETRAS.alto * u, 3 * u);
      c.fill();
    }),
  ]);

  return {
    capas,
    poner: (c, capa, x, y) => void c.drawImage(capa, x + HOJA.x * u, y - ARRIBA * u, HOJA.ancho * u, (ALTO_MICRO + ARRIBA) * u),
    ruedas(c, x, y, t) {
      suave(c, () => {
        for (const donde of RUEDAS) {
          if (!hojas.get("comun")) {
            for (const [color, radio] of [["#2a1f45", RADIO], [CREMA, RADIO * 0.6]] as const) {
              c.fillStyle = color;
              c.beginPath();
              c.arc(x + donde * u, y + SUELO * u, radio * u, 0, Math.PI * 2);
              c.fill();
            }
            continue;
          }
          const r = rueda(donde), medio = [(r.x + r.ancho / 2) * u, (r.y + r.alto / 2) * u] as const;
          c.save();
          c.translate(x + medio[0], y + medio[1]);
          c.save();
          c.rotate((t / VUELTA) * Math.PI * 2);
          c.translate(-medio[0], -medio[1]);
          poner(c, r);
          c.restore();
          // La luz queda quieta.
          c.translate(-medio[0], -medio[1]);
          poner(c, rueda(donde, true));
          c.restore();
        }
      });
    },
    stellar(c, i, x, y) {
      const logo = hojas.get(colores[i] ?? 0) ? stellar : null, l = LOGO_STELLAR;
      if (logo) suave(c, () => c.drawImage(logo, x + l.x * u, y + l.y * u, l.ancho * u, l.alto * u));
    },
    alDia() {
      if (listos() === pintados) return;
      pintados = listos();
      capas.forEach((suyas, i) => {
        suyas[0].width = suyas[0].height = 0;
        suyas[0] = atras(colores[i] ?? 0, i);
      });
    },
    soltar() {
      for (const l of capas.flat()) l.width = l.height = 0;
    },
  };
}
