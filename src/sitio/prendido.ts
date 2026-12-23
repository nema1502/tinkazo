/**
 * Si este armado lleva la cara nueva. Vive aparte porque lo importa `vite.config.ts` siempre: lo que escribe las páginas
 * (`en-el-build.ts`) se carga recién con la variable puesta, y sin ella el armado no lo lee.
 */
export type Entorno = Readonly<Record<string, string | undefined>>;

export const sitioNuevoEnElArmado = (env: Entorno): boolean => env.VITE_SITIO_NUEVO === "1";

/** Cuántas cargas están en curso con el entorno puesto, y qué variables se pusieron para ellas. */
let enCurso = 0, puestas: string[] = [];
/**
 * Carga algo con el entorno del armado a mano. El diccionario arma sus textos con precios mirando el entorno, y al cargarlo desde la
 * configuración Vite solo le pasa las variables del proceso: las escritas en un archivo de entorno no llegaban, y la portada decía otro
 * precio que el resto. Se ponen mientras carga, sin pisar ninguna, y después se sacan.
 */
export async function conElEntorno<R>(env: Entorno, proceso: Record<string, string | undefined>, cargar: () => Promise<R>): Promise<R> {
  if (enCurso++ === 0) {
    puestas = Object.keys(env).filter((k) => k.startsWith("VITE_") && env[k] !== undefined && proceso[k] === undefined);
    for (const k of puestas) proceso[k] = env[k];
  }
  try {
    return await cargar();
  } finally {
    if (--enCurso === 0) for (const k of puestas.splice(0)) delete proceso[k];
  }
}

/** Lo que frena el armado: un valor que no es 1 ni 0, en el sitio o en la herramienta. */
export const problemasDelSitioNuevo = (env: Entorno): string[] =>
  ["VITE_SITIO_NUEVO", "VITE_MUNDO"].filter((k) => !["", "0", "1"].includes(env[k] ?? "")).map((k) => `${k} va en 1 o en 0.`);

/** Las tres que cambian de cara el sitio, la herramienta y el celular de quien participa. */
const LAS_TRES = ["VITE_SITIO_NUEVO", "VITE_MUNDO", "VITE_ANOTARSE_NUEVO"] as const;
/**
 * En una publicación de producción van las tres o ninguna, para que nadie vea dos caras según por dónde entró. En una vista previa, en
 * la revisión automática y en esta máquina cada una se puede mirar sola.
 */
export function problemasDeLasTres(env: Entorno): string[] {
  if (env.VERCEL_ENV !== "production") return [];
  const sin = LAS_TRES.filter((k) => env[k] !== "1");
  return sin.length === 0 || sin.length === LAS_TRES.length ? [] : [`${LAS_TRES.join(", ")} se prenden y se apagan juntas en producción. Falta poner en 1: ${sin.join(", ")}.`];
}
