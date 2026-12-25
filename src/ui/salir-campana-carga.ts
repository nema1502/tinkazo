import { t } from "../i18n";

/**
 * Lo que Salir pregunta por la campaña guardada en este navegador (#845) baja aparte, y antes de que haga falta: al abrir Tu cuenta, así
 * al tocar Salir ya está. A quien no organizó ninguna campaña no le baja nada. Va aparte y sin dependencias porque lo usa `wallet-ui.ts`.
 */

/** Cómo está la página después de salir, y cómo se dice algo en ella. */
export interface ComoSeSale {
  /** Hace algo apenas la página está quieta y sin otra ventana encima. Si antes entra alguien, no se hace. */
  cuandoSePueda: (f: () => void) => void;
  /** Otra pestaña está sorteando con la cuenta que sale. */
  ocupada: () => boolean;
  /** Dice algo en la página, y queda hasta que la persona lo cierra. `bien`: es una buena noticia, y no algo que cuidar. */
  decir: (texto: string, va?: AdondeSeSigue, bien?: boolean) => void;
  /** Las cuentas que dejaron esta pestaña para entrar con otra: pueden ser de otra persona, y lo suyo no se dice como de quien sale. */
  deAntes?: readonly string[];
}

/** El botón con que se sigue después de lo que se dijo. */
export interface AdondeSeSigue {
  rotulo: string;
  direccion: string;
  /** Lo que hay que dejar listo antes de ir. Si dice que no, no se va. */
  antes?: () => boolean;
}

let parte: Promise<typeof import("./salir-campana") | null> | null = null;

function loGuardado(cual: string): string | null {
  try {
    return localStorage.getItem(`tinkazo.campana.${cual}`);
  } catch {
    return null;
  }
}

/** Baja la pregunta si este navegador guarda algo de una campaña. */
function bajarLaPregunta(): void {
  if (["org", "eventos", "intentos"].every((cual) => loGuardado(cual) === null)) return;
  parte ??= import("./salir-campana").catch(() => (parte = null));
}

/** Al abrir Tu cuenta: baja la pregunta y le va preguntando a la sala, así al tocar Salir ya se sabe. `cuentas`: las que saldrían. */
export function prepararLaPreguntaDeLaCampana(cuentas: readonly string[]): void {
  bajarLaPregunta();
  void parte?.then((m) => m?.adelantarLaRespuesta([...cuentas, ...leerLasQueCambiaron()]));
}

/** Si alguna campaña de esas cuentas, o que no dice de quién es, sigue viva: vencida ya no la maneja nadie. */
function quedaUnaViva(cuentas: readonly string[]): boolean {
  let hay = false;
  try {
    JSON.parse(loGuardado("org") ?? "{}", (_clave, x: { cuenta?: unknown; sala?: { vence?: unknown } } | null) => {
      if (Number(x?.sala?.vence) > Date.now() && (typeof x?.cuenta !== "string" || cuentas.includes(x.cuenta))) hay = true;
      return x;
    });
  } catch {
    return false;
  }
  return hay;
}

/** Al terminar de salir. `cuentas`: las de quien sale. */
export async function preguntarPorLaCampana(cuentas: readonly string[], como: ComoSeSale): Promise<void> {
  bajarLaPregunta();
  if (parte === null) return;
  const m = await parte;
  // La ventana desde la que se tocó Salir se cierra justo después de que termina.
  await new Promise((r) => setTimeout(r, 0));
  if (m) return m.mirarLaCampanaAlSalir(cuentas, como);
  // Sin conexión no se puede preguntar: lo guardado sigue acá, y se dice.
  if (quedaUnaViva([...cuentas, ...(como.deAntes ?? [])])) como.cuandoSePueda(() => como.decir(t("salirCampanaQueda")));
}

/**
 * Las cuentas que dejaron esta pestaña para entrar con otra: ahí no se pregunta nada, y sus campañas siguen acá. El próximo Salir pregunta
 * también por ellas, como de otra cuenta. Viven en la pestaña, así una recarga en el medio no las pierde.
 */
const LAS_DE_CAMBIAR = "tinkazo.campana.cambiadas";

export function anotarLasQueCambian(cuentas: readonly string[]): void {
  try {
    const todas = new Set([...leerLasQueCambiaron(), ...cuentas.filter((c) => c.startsWith("G"))]);
    if (todas.size > 0) sessionStorage.setItem(LAS_DE_CAMBIAR, JSON.stringify([...todas].slice(-8)));
  } catch {
    /* sin almacenamiento, el próximo Salir pregunta solo por la cuenta de ese momento */
  }
}

function leerLasQueCambiaron(): string[] {
  try {
    const x: unknown = JSON.parse(sessionStorage.getItem(LAS_DE_CAMBIAR) ?? "[]");
    return Array.isArray(x) ? x.filter((c): c is string => typeof c === "string") : [];
  } catch {
    return [];
  }
}

/** Las que cambiaron desde el último Salir, y se olvidan: ese Salir ya pregunta por ellas. */
export function tomarLasQueCambiaron(): string[] {
  const todas = leerLasQueCambiaron();
  try {
    sessionStorage.removeItem(LAS_DE_CAMBIAR);
  } catch {
    /* sin almacenamiento no había nada */
  }
  return todas;
}
