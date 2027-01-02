/**
 * `VITE_HUELLA_ENTRA`: quien ya preparó un aparato entra con su huella (#557). Nace apagada.
 *
 * Sin definir, vacía, `0` o `false` la apaga: el armado no lleva nada de esta carpeta. Con `piloto` lo ve solo el navegador que abrió el
 * sitio con `?piloto=huella`, por 30 días, y con `1`, todos. Pide la llave y el ingreso propio (`../ingreso/en-el-build.ts`). Quien la
 * pregunta lo hace detrás del literal de `import.meta.env.VITE_HUELLA_ENTRA`, que es lo que deja al armado borrar todo.
 *
 * La marca del piloto se pone con `?piloto=huella`, que después sale de la dirección, y se saca con `?piloto=no`. Sin importar nada: la leen
 * las páginas sin bajar la pieza que pide la huella (`pedir.ts`).
 *
 * `VITE_HUELLA_CALLADA`, solo con `1` y también apagada: pedirla donde no hay ninguna llave anotada, preguntándole al navegador sin una lista. Ahí el
 * sistema muestra cualquier llave de este dominio, también las que se guardaron para otra cosa y no abren Tinkazo.
 */
export const CLAVE_DEL_PILOTO_DE_LA_HUELLA = "tinkazo.huella.piloto";
export const VIDA_DEL_PILOTO_DE_LA_HUELLA_MS = 30 * 24 * 60 * 60 * 1000;

/** Lo que este navegador recuerda para entrar con la huella (`recuerdo.ts`). Acá, para que lo miren las páginas sin bajar nada. */
export const claveDeLaHuella = (red: "mainnet" | "testnet"): string => `tinkazo.ingreso.huella.${red}`;
/** En la pestaña: se dijo que no acá. */
export const CLAVE_DEL_NO = "tinkazo.ingreso.huella-no";

interface LoGuardado {
  llaves?: Array<{ id?: unknown; no?: unknown; desde?: unknown; pide?: unknown }>;
  fuera?: unknown;
}
const loGuardado = (red: string): LoGuardado | null => JSON.parse(localStorage.getItem(claveDeLaHuella(red as "mainnet")) ?? "null") as LoGuardado | null;

/** Si hay alguna llave anotada en este navegador para esa red, de las que abren solas. De un vistazo: si sirve lo mira la pieza. Nunca lanza. */
export function hayLlaveAnotada(red: string): boolean {
  try {
    return (loGuardado(red)?.llaves ?? []).some((l) => typeof l.id === "string" && l.pide !== true);
  } catch {
    return false;
  }
}

/** Si se puede pedir sin ninguna llave anotada (`VITE_HUELLA_CALLADA`). */
export const seDejaPedirCallada = (): boolean => import.meta.env.VITE_HUELLA_CALLADA === "1";
/** Si al tocar Entrar hay algo para pedir acá. En un aparato nuevo no: se entra con Google la primera vez, y desde ahí con la huella. */
export const hayQuePedir = (red: string): boolean => seDejaPedirCallada() || hayLlaveAnotada(red);

/** Dos visitas seguidas que no, y una llave no se ofrece por 30 días (`recuerdo.ts`). */
export const NOES_SEGUIDOS = 2;
export const SILENCIO_MS = 30 * 24 * 60 * 60 * 1000;

/** Si al tocar Entrar acá se va a pedir la huella: hay una llave anotada que no está callada, y el servicio atiende. Nunca lanza. */
export function seVaAPedir(red: string, ahora = Date.now()): boolean {
  try {
    const r = loGuardado(red);
    return r?.fuera !== true && (r?.llaves ?? []).some((l) => typeof l.id === "string" && l.pide !== true && !(Number(l.no) >= NOES_SEGUIDOS && ahora - Number(l.desde) < SILENCIO_MS));
  } catch {
    return false;
  }
}

/** Si esta llave ya no abre sola: se copia a otros aparatos, y su persona cerró todas las sesiones (`siempre-google` del contrato). Nunca lanza. */
export function siempreConGoogle(red: string, id: string): boolean {
  try {
    return (loGuardado(red)?.llaves ?? []).some((l) => l.id === id && l.pide === true);
  } catch {
    return false;
  }
}

/** La red de la llave de este armado (`redDeLaLlave` de `src/llave/bandera.ts`, copiada: las páginas de lectura no alcanzan esa carpeta). */
export function redDeLaHuella(): "mainnet" | "testnet" | null {
  const v = import.meta.env.VITE_LLAVE;
  return v === "1" ? "mainnet" : v === "prueba" ? "testnet" : null;
}

/** Si entrar con la huella está a la vista en este navegador. Anota o saca la marca del piloto si la dirección lo pide. Nunca lanza. */
export function huellaALaVista(valor: unknown = import.meta.env.VITE_HUELLA_ENTRA, ahora = Date.now()): boolean {
  if (valor === "1") return true;
  if (valor !== "piloto") return false;
  const k = CLAVE_DEL_PILOTO_DE_LA_HUELLA;
  try {
    const u = new URL(location.href);
    const pide = u.searchParams.get("piloto");
    if (pide === "no") localStorage.removeItem(k);
    if (pide === "huella") {
      localStorage.setItem(k, String(ahora));
      u.searchParams.delete("piloto");
      history.replaceState(history.state, "", u.pathname + u.search + u.hash);
    }
    const marca = localStorage.getItem(k);
    const desde = marca !== null && /^\d{1,15}$/.test(marca) ? Number(marca) : Number.NaN;
    return desde <= ahora && ahora - desde < VIDA_DEL_PILOTO_DE_LA_HUELLA_MS;
  } catch {
    return false;
  }
}

/** Los que dicen que este aparato ya reconoce a la persona para entrar. */
const DICEN_QUE_YA_ENTRA: readonly string[] = ["llPanelCelular", "llPanelCompu", "inEsteCelularListo", "inEstaCompuLista"];
/** Si un texto se dice como cuando la huella abre la puerta. Que ya la abre en este aparato, solo si acá se la va a pedir. */
export const seDiceConHuella = (clave: string): boolean => huellaALaVista() && (!DICEN_QUE_YA_ENTRA.includes(clave) || seVaAPedir(redDeLaHuella() ?? ""));
