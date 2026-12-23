/**
 * La huella de un lugar en maqueta: cambia si cambia un punto, un color o su luz. `lugares-a-imagen.mjs` la guarda al sacar las imágenes y la
 * prueba la compara: así se nota si alguien tocó una maqueta y no las volvió a sacar.
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

const sumar = (partes) => partes.reduce((s, p) => s.update(p), createHash("sha256")).digest("hex");

/** Números con coma, en milésimas: una diferencia de redondeo entre máquinas no es un cambio. */
const enMilesimas = (lista) => new Uint8Array(Int32Array.from(lista, (v) => Math.round(v * 1000)).buffer);
/** Todo lo que el pintor mira: cada punto y hacia dónde da, el color de cada uno, cómo se unen y los acabados. */
const deMaqueta = ({ pos, nor, dat, idx, colores, acabados }) => [enMilesimas(pos), enMilesimas(nor), new Uint8Array(Int32Array.from(idx).buffer), new Uint8Array(Int32Array.from(dat).buffer), JSON.stringify([colores, acabados])];

/** La de un lugar entero: sus dos planos, lo que se mueve y la luz. */
export const huellaDelLugar = (lugar, cosas) => sumar([JSON.stringify(lugar.luz), ...deMaqueta(lugar.lejos()), ...deMaqueta(lugar.medio()), ...Object.entries(cosas).flatMap(([nombre, c]) => [`${nombre} ${c.ancho} ${c.alto}`, ...c.cuadros.flatMap((hace) => deMaqueta(hace()))])]).slice(0, 12);

/** La de cómo se pintan y se guardan: si cambia, cambian todas. */
export const huellaDelTaller = () => sumar(["./pintor-de-maquetas.mjs", "../lugares-a-imagen.mjs"].map((f) => readFileSync(new URL(f, import.meta.url), "utf8").replaceAll("\r\n", "\n"))).slice(0, 12);

/** La de los archivos de un lugar, que va en su dirección. */
export const huellaDelArchivo = (id) => sumar(["tele", "celular", "celular-g"].map((t) => readFileSync(new URL(`../../public/lugares/${id}-${t}.webp`, import.meta.url)))).slice(0, 6);
