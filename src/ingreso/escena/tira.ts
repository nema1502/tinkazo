import type { Pose } from "../../games/tres/gente/gente";
import type { Clave } from "../../personajes/clave";
import { despierta, ritmoDe } from "../../personajes/despierta";
import { pedirRetratos } from "../../personajes/retrato";

/**
 * Un gesto de alguien, en una tira de cuadros que los estilos pasan con `steps()`: la dibuja el motor que ya usa el sitio para los muñecos, así
 * que no baja nada de más. Cuida dos cosas:
 *
 * - **La memoria**: una tira de ocho cuadros de 512 son 8 MB, y quien la pide la suelta al irse de escena.
 * - **El toque**: con la ventana abierta la persona está por apretar un botón. Se dibuja de a un cuadro, soltando la página entre uno y otro,
 *   cada tira se hace una sola vez y queda comprimida (`guardarTira`), y si el aparato no llega no se hacen más (`tirasLentas`).
 */
export type Gesto = Extract<Pose, "saluda" | "festeja">;
export const CUADROS: Readonly<Record<Gesto, number>> = { saluda: 8, festeja: 10 };
/** Cuánto dura una vuelta de cada gesto en `src/games/tres/gente/poses.ts`, en segundos. */
const LARGO: Readonly<Record<Gesto, number>> = { saluda: (2 * Math.PI) / 8, festeja: 1 / 1.55 };

/** Cuánto puede llevar un cuadro, en promedio, sin que se note al tocar. Con más, el aparato no llega y se queda con el dibujo quieto. */
export const CUADRO_LENTO_MS = 80;
/** Con cuántos cuadros ya se sabe. */
const MUESTRA = 3;
let noLlega = false;
/** En este aparato dibujar los gestos traba la página: no se hacen más. */
export const tirasLentas = (): boolean => noLlega;

/** Suelta la página, y sigue cuando está quieta. */
const respiro = (): Promise<void> =>
  new Promise((listo) => {
    if (typeof requestIdleCallback === "function") requestIdleCallback(() => listo(), { timeout: 200 });
    else setTimeout(listo, 16);
  });

/** El lado de los cuadros. Una tira más ancha que 4096 no entra en la placa de un celular barato. */
export const ladoDeLaTira = (seVe: number, dpr: number, grande: boolean): number => {
  const pide = seVe * Math.min(2, dpr);
  return pide <= 256 ? 256 : pide <= 384 || !grande ? 384 : 512;
};

/** El dibujo quieto de alguien, saludando y con los ojos abiertos. Da `null` si en este aparato no se puede, o si no llegó. */
export const quietoDe = async (de: Clave, lado: number): Promise<HTMLCanvasElement | null> =>
  (await pedirRetratos([de], { vista: "entero", pose: "saluda", hora: despierta(de), lado, ya: true }))[0] ?? null;

/**
 * La tira entera, o `null` si faltó algún cuadro o si mientras tanto ya no hace falta (`sigue`). `deUna`: todos los cuadros juntos, para lo que
 * dura un momento y no tiene nada que tocar (el recibimiento).
 */
export async function hacerTira(de: Clave, gesto: Gesto, lado: number, sigue: () => boolean = () => true, deUna = false): Promise<HTMLCanvasElement | null> {
  const n = CUADROS[gesto], { f } = ritmoDe(de), desde = gesto === "festeja" ? (Math.ceil(f) - f + 1) / 1.55 : despierta(de);
  const cuadro = (i: number): Promise<HTMLCanvasElement | null> => pedirRetratos([de], { vista: "entero", pose: gesto, hora: desde + (LARGO[gesto] * i) / n, lado, ya: true }).then(([r]) => r ?? null);
  const cuadros = deUna ? await Promise.all(Array.from({ length: n }, (_, i) => cuadro(i))) : await deAUno(n, cuadro, sigue);
  if (!cuadros || !sigue() || cuadros.some((c) => c === null)) return null;
  const tira = document.createElement("canvas"), p = tira.getContext("2d");
  if (!p) return null;
  tira.width = lado * n;
  tira.height = lado;
  cuadros.forEach((c, i) => c && p.drawImage(c, i * lado, 0, lado, lado));
  return tira;
}

async function deAUno(n: number, cuadro: (i: number) => Promise<HTMLCanvasElement | null>, sigue: () => boolean): Promise<HTMLCanvasElement[] | null> {
  const van: HTMLCanvasElement[] = [];
  let tardo = 0;
  for (let i = 0; i < n; i++) {
    await respiro();
    if (noLlega || !sigue()) return null;
    const antes = performance.now(), c = await cuadro(i);
    if (!c) return null;
    van.push(c);
    // El primero no cuenta: además baja el motor y moldea a la persona.
    if (i > 0) tardo += performance.now() - antes;
    if (i >= MUESTRA && tardo / i > CUADRO_LENTO_MS) {
      noLlega = true;
      return null;
    }
  }
  return van;
}

/** La tira comprimida: abierta ocupa cien veces más. La copia se saca en el acto, así que el lienzo se puede soltar enseguida. */
export const guardarTira = (tira: HTMLCanvasElement): Promise<Blob | null> => new Promise((listo) => tira.toBlob(listo, "image/webp", 0.92));

/** La abre otra vez, sin usar la placa. */
export async function abrirTira(b: Blob): Promise<HTMLCanvasElement | null> {
  const img = await createImageBitmap(b), c = document.createElement("canvas");
  c.width = img.width;
  c.height = img.height;
  c.getContext("2d")?.drawImage(img, 0, 0);
  img.close();
  return c;
}

/** Devuelve la memoria del lienzo ya, sin esperar al navegador. */
export function soltarLienzo(c: HTMLCanvasElement | null): void {
  if (!c) return;
  c.width = c.height = 0;
  c.remove();
}
