/**
 * La marca de una pestaña ocupada con la cuenta del proveedor (#655): desde el toque de Sellar o de Pagar hasta que el sorteo o el
 * pago terminan. Salir en otra pestaña borra la sesión del kit del navegador, y el kit de cada pestaña la suelta en el acto al oír ese
 * borrado, sin esperar a nadie. Por eso Salir mira antes estas marcas: si otra pestaña está ocupada, el borrado espera a que termine.
 *
 * Cada pestaña ocupada deja en el almacén compartido una marca con la hora (`tinkazo.pollar.ocupada.<pestaña>`) y la renueva cada
 * 30 segundos mientras dure. Una marca sin renovar por más de 90 segundos no vale: esa pestaña se cerró o se congeló. Sin
 * almacenamiento no hay marcas, y Salir no espera a nadie. Cuando deja de estar ocupada, avisa a quien espera (`alQuedarLibre`).
 */

/** El comienzo de la clave de la marca de cada pestaña. */
export const MARCA_OCUPADA = "tinkazo.pollar.ocupada.";

/**
 * Lo que va antes de la hora en la marca de una pestaña que espera con la cuenta pero no la usa ahora (una lista sellada que todavía no
 * se sorteó). Sin esto, la marca es de una pestaña que la está usando: un sorteo, un pago o una firma en curso.
 */
export const EN_REPOSO = "reposo:";

/** Cada cuánto renueva su marca una pestaña ocupada. */
export const LATIDO_MS = 30_000;

/** Una marca más vieja que esto no vale. */
export const VENCE_MS = 90_000;

/** Lo más que un Salir anotado espera a otra pestaña ocupada: después la pestaña de Salir lo cumple igual (`pollar-guardado.ts`). */
export const TOPE_DE_LA_ESPERA_MS = 15 * 60_000;

/** Lo más que una lista sellada que nadie sortea conserva la cuenta con un Salir anotado que ya pasó su tope (`enReposoHaceMucho`). */
export const TOPE_DEL_REPOSO_MS = TOPE_DE_LA_ESPERA_MS;

/** El nombre de esta pestaña, al azar: solo para no mirarse a sí misma. */
const pestana = Math.random().toString(36).slice(2) + Date.now().toString(36);
const claveDeEstaPestana = MARCA_OCUPADA + pestana;

/** Lo que dice si esta pestaña está ocupada, de cada parte que lo sabe (la página, el sorteo; la billetera, un pago). */
const partes = new Set<() => boolean>();
/** Las partes que dicen que espera con la cuenta pero no la está usando ahora (una lista sellada que todavía no se sorteó). */
const enReposo = new Set<() => boolean>();
let reloj: ReturnType<typeof setTimeout> | undefined;

/**
 * Una parte de la página dice cómo saber si está ocupada. Avisa con `latirLaMarca` cuando empieza o termina. `reposo`: la pestaña
 * espera con la cuenta pero no la usa ahora, como una lista sellada que todavía no se sorteó. Cuenta igual para la marca, pero con un
 * Salir anotado que ya pasó su tope, esa pestaña suelta la cuenta si lleva 15 minutos así (`enReposoHaceMucho`, `pollar-guardado.ts`).
 */
export function mirarSiEstaOcupada(parte: () => boolean, reposo = false): void {
  partes.add(parte);
  if (reposo) enReposo.add(parte);
}

/** Lo que esperaba a que esta pestaña deje de estar ocupada (un Salir anotado que espera, `pollar-guardado.ts`). */
const alLibre = new Set<() => void>();
/** Esta pestaña estaba ocupada en el último latido. */
let estaba = false;

/** Avisa cada vez que esta pestaña deja de estar ocupada. Devuelve cómo dejar de oír. */
export function alQuedarLibre(f: () => void): () => void {
  alLibre.add(f);
  return () => void alLibre.delete(f);
}

/** ¿Está ocupada esta pestaña? Lo dice cada parte que lo sabe. `soloUsandola`: sin las partes en reposo. */
export const estaOcupada = (soloUsandola = false): boolean => {
  for (const parte of partes) {
    if (soloUsandola && enReposo.has(parte)) continue;
    try {
      if (parte()) return true;
    } catch {
      /* una parte que no contesta no ocupa la pestaña */
    }
  }
  return false;
};

/** Desde cuándo esta pestaña solo espera con la cuenta, sin usarla, o `null`. Cada toque de Sellar o de Sortear lo empieza de nuevo. */
let reposoDesde: number | null = null;

function mirarElReposo(ahora: number): void {
  reposoDesde = estaOcupada() && !estaOcupada(true) ? (reposoDesde ?? ahora) : null;
}

/** ¿Hace 15 minutos o más que esta pestaña solo espera con la cuenta, sin que nadie la use? Mientras sortea, paga o firma, nunca. */
export function enReposoHaceMucho(ahora = Date.now()): boolean {
  mirarElReposo(ahora);
  return reposoDesde !== null && ahora - reposoDesde >= TOPE_DEL_REPOSO_MS;
}

/**
 * Mira si esta pestaña está ocupada: si lo está, escribe su marca con la hora y vuelve a mirar en 30 segundos. Si no, la borra. Lo
 * llama quien sabe que algo empezó o terminó (el toque de Sellar, un pago, la lista siguiente). Nunca falla.
 */
export function latirLaMarca(ahora = Date.now()): void {
  clearTimeout(reloj);
  reloj = undefined;
  const ocupada = estaOcupada();
  const quedoLibre = estaba && !ocupada;
  estaba = ocupada;
  mirarElReposo(ahora);
  try {
    if (!ocupada) localStorage.removeItem(claveDeEstaPestana);
    // Dice también si la está usando o solo espera con ella: un Salir anotado que pasó su tope no corta a la que la está usando.
    else localStorage.setItem(claveDeEstaPestana, estaOcupada(true) ? String(ahora) : EN_REPOSO + String(ahora));
  } catch {
    /* sin almacenamiento no hay marca */
  }
  if (ocupada) reloj = setTimeout(() => latirLaMarca(), LATIDO_MS);
  if (quedoLibre) {
    for (const f of [...alLibre]) {
      try {
        f();
      } catch {
        /* lo que esperaba no frena a lo demás */
      }
    }
  }
}

/** La pestaña se va: su marca también. */
export function soltarLaMarca(): void {
  clearTimeout(reloj);
  reloj = undefined;
  try {
    localStorage.removeItem(claveDeEstaPestana);
  } catch {
    /* sin almacenamiento no había marca */
  }
}

/**
 * ¿Hay otra pestaña ocupada con una marca que todavía vale? Las vencidas se borran al pasar. `soloUsandola`: sin las que solo esperan
 * con la cuenta (`EN_REPOSO`).
 */
export function otraPestanaOcupada(ahora = Date.now(), soloUsandola = false): boolean {
  let viva = false;
  try {
    const vencidas: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const clave = localStorage.key(i);
      if (!clave?.startsWith(MARCA_OCUPADA) || clave === claveDeEstaPestana) continue;
      const valor = localStorage.getItem(clave) ?? "";
      const reposo = valor.startsWith(EN_REPOSO);
      const en = Number(reposo ? valor.slice(EN_REPOSO.length) : valor);
      if (!Number.isFinite(en) || ahora - en > VENCE_MS) vencidas.push(clave);
      else if (!soloUsandola || !reposo) viva = true;
    }
    for (const clave of vencidas) localStorage.removeItem(clave);
  } catch {
    return false;
  }
  return viva;
}

if (typeof addEventListener === "function") {
  addEventListener("pagehide", soltarLaMarca);
  // Vuelve de la memoria del navegador (Atrás): si sigue ocupada, vuelve a marcarlo.
  addEventListener("pageshow", () => latirLaMarca());
}
