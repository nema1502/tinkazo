/**
 * Lo que falta del celular de quien sigue el sorteo baja después de la entrada, y puede no llegar (#775). Sin señal se vuelve a pedir
 * hasta que llegue. Con señal, si lo que falla es esta página (se publicó otra versión y sus archivos ya no están, o algo se rompió
 * al abrir), pedir lo mismo no lo arregla: se carga de nuevo una vez, y si tampoco, sigue el sorteo en la vista de siempre. Siempre hay
 * por dónde seguir.
 */
export interface Bajada<T> {
  traer: () => Promise<T>;
  /** Con lo demás ya acá. Lo que falle adentro no es falta de señal. */
  empezar: (m: T) => void;
  /** Se dice que no hay señal, o que volvió. */
  sinRed: (si: boolean) => void;
  recargar: () => void;
  /** Lleva a la vista de siempre. */
  aLaDeSiempre: () => void;
}

/** Cuántas veces no llega antes de mirar si la que falla es la página. */
export const VECES = 3;
const PASOS = "tinkazo.vivo.pasos";

/**
 * Si a esta pestaña todavía le toca cargar la página de nuevo, y lo anota. Sin dónde anotarlo va derecho a la vista de siempre, que
 * no vuelve: por eso ahí la cuenta queda en cero, y la próxima noche de esta pestaña empieza limpia.
 */
function tocaRecargar(): boolean {
  try {
    const si = sessionStorage.getItem(PASOS) === null;
    if (si) sessionStorage.setItem(PASOS, "1");
    else sessionStorage.removeItem(PASOS);
    return si;
  } catch {
    return false;
  }
}

/**
 * Lo que no bajó es una hoja de estilos. El navegador no la vuelve a pedir: al segundo intento lo demás llegaría sin ella, todo
 * desarmado. Eso lo arregla cargar la página de nuevo, apenas haya señal.
 */
const esUnaHoja = (e: unknown): boolean => e instanceof Error && e.message.startsWith("Unable to preload CSS");

/**
 * Si el sitio contesta por esta página, si contesta que no la tiene (volvió a una publicación de antes de que existiera: cargarla de
 * nuevo daría lo mismo), o nada. Con cualquier otra falla, se toma como que no hay señal.
 */
async function contesta(): Promise<"si" | "no-esta" | null> {
  try {
    const r = await fetch(location.pathname, { method: "HEAD", cache: "no-store" });
    return r.ok ? "si" : r.status === 404 || r.status === 410 ? "no-esta" : null;
  } catch {
    return null;
  }
}

export async function bajarLoDemas<T>(b: Bajada<T>): Promise<void> {
  const salir = (): void => (tocaRecargar() ? b.recargar() : b.aLaDeSiempre());
  const olvidar = (): void => {
    try {
      sessionStorage.removeItem(PASOS);
    } catch {
      /* sin almacenamiento */
    }
  };
  let sinHoja = false;
  for (let vez = 1; ; vez++) {
    let m: T;
    try {
      m = await b.traer();
      if (sinHoja) throw new Error("Llegó sin sus estilos");
    } catch (e) {
      console.warn("[vivo] lo demás no bajó", e);
      b.sinRed(vez > 1);
      sinHoja ||= esUnaHoja(e);
      const dice = sinHoja || vez >= VECES ? await contesta() : null;
      if (dice === "si") return salir();
      if (dice === "no-esta") {
        olvidar();
        return b.aLaDeSiempre();
      }
      await new Promise((r) => setTimeout(r, Math.min(1_000 * 2 ** (vez - 1), 10_000)));
      continue;
    }
    b.sinRed(false);
    try {
      b.empezar(m);
    } catch (e) {
      console.error("[vivo] no abrió", e);
      return salir();
    }
    return olvidar();
  }
}
