import { clave, type Clave } from "./personajes/clave";
import { cuandoSePuede, pedirRetratos, type OpcionesDeRetrato } from "./personajes/retrato";
import { EN_ALTO } from "./personajes/poses";
import { archivoDelBlog, archivoDeQuienLevanta, DEL_BLOG, EL_GRUPO, EL_GRUPO_FINO, GRUPO, LADO_DEL_BLOG, LADO_DEL_GRUPO, LADO_DE_QUIEN_LEVANTA, LEVANTAN } from "./sitio/muestras";

/**
 * Hace las imágenes de la gente de muestra (`src/sitio/muestras.ts`) para las páginas y el blog. Solo para desarrollo: el build del sitio
 * no la incluye. La abre `scripts/retratos-del-sitio.mjs`.
 */
cuandoSePuede(() => true, () => true);

const lienzo = (ancho: number, alto: number): [HTMLCanvasElement, CanvasRenderingContext2D] => {
  const l = Object.assign(document.createElement("canvas"), { width: ancho, height: alto }), c = l.getContext("2d");
  if (!c) throw new Error("sin lienzo");
  c.imageSmoothingQuality = "high";
  return [l, c];
};
const retrato = async (nombre: string, op: OpcionesDeRetrato): Promise<HTMLCanvasElement> => {
  const [r] = await pedirRetratos([clave(nombre) as Clave], { ...op, ya: true });
  if (!r) throw new Error(`no salió ${nombre}`);
  return r;
};
/** De cuerpo entero y con una mano en alto, con lugar a ese costado para lo que sostiene. */
async function levanta(nombre: string, oro: boolean, lado: number): Promise<HTMLCanvasElement> {
  const { persona } = EN_ALTO, mide = Math.round(persona.lado * lado), r = await retrato(nombre, { vista: "entero", pose: "gana", hora: 0.7, oro, lado: mide }), [l, c] = lienzo(lado, lado);
  c.drawImage(r, persona.x * lado, lado - mide - persona.abajo * lado);
  return l;
}

/** La cara y la mano que saluda, enteras: la mano sale un poco del cuadrado de siempre, así que se recorta apenas más ancho. */
async function saluda(nombre: string, lado: number): Promise<HTMLCanvasElement> {
  const ANCHO = 51, r = await retrato(nombre, { vista: "entero", pose: "saluda", hora: 0.9, lado: Math.round((lado * 72) / ANCHO) }), [l, c] = lienzo(lado, lado), u = r.width / 72;
  // De ahí para abajo no se ve: los hombros llegan al borde, como en los demás.
  c.drawImage(r, (r.width - ANCHO * u) / 2, r.height - (15.6 + 2 + ANCHO) * u, ANCHO * u, ANCHO * u, 0, 0, lado, lado);
  return l;
}

async function todos(): Promise<[archivo: string, imagen: string][]> {
  const salida: [string, string][] = [], sumar = (archivo: string, l: HTMLCanvasElement, calidad: number): void => void salida.push([archivo, l.toDataURL("image/webp", calidad)]);
  for (const [archivo, lado, calidad] of [[EL_GRUPO, LADO_DEL_GRUPO, 0.45], [EL_GRUPO_FINO, 2 * LADO_DEL_GRUPO, 0.4]] as const) {
    const [grupo, c] = lienzo(GRUPO.length * lado, lado);
    for (const [i, n] of GRUPO.entries()) c.drawImage(await retrato(n, { lado }), i * lado, 0);
    sumar(archivo, grupo, calidad);
  }
  for (const [n, { oro }] of Object.entries(LEVANTAN)) sumar(archivoDeQuienLevanta(n), await levanta(n, oro, LADO_DE_QUIEN_LEVANTA), 0.82);
  for (const [n, gestos] of Object.entries(DEL_BLOG)) {
    sumar(archivoDelBlog(n), await retrato(n, { lado: LADO_DEL_BLOG }), 0.82);
    for (const g of gestos) sumar(archivoDelBlog(n, g), g === "gana" ? await levanta(n, true, LADO_DEL_BLOG) : await saluda(n, LADO_DEL_BLOG), 0.82);
  }
  return salida;
}
Object.assign(window, { muestraRetratos: { todos } });
