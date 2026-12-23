/**
 * La marca de una pestaña ocupada con la cuenta del proveedor (#655): desde el toque de Sellar o de Pagar hasta que el sorteo o el
 * pago terminan. Salir en otra pestaña borra la sesión del kit del navegador, y el kit de cada pestaña la suelta en el acto al oír ese
 * borrado, sin esperar a nadie. Por eso Salir mira antes estas marcas: si otra pestaña está ocupada, el borrado espera a que termine.
 *
 * Cada pestaña ocupada deja en el almacén compartido una marca con la hora (`tinkazo.pollar.ocupada.<pestaña>`) y la renueva cada
 * 30 segundos mientras dure. Una marca sin renovar por más de 90 segundos no vale: esa pestaña se cerró de golpe. Si el navegador la
 * congela, lo avisa antes, y la marca queda con más aire (`GRACIA_CONGELADA_MS`): sigue ahí y va a volver. Sin almacenamiento no hay
 * marcas, y Salir no espera a nadie. Cuando deja de estar ocupada, avisa a quien espera (`alQuedarLibre`).
 */

/** El comienzo de la clave de la marca de cada pestaña. */
export const MARCA_OCUPADA = "tinkazo.pollar.ocupada.";

/**
 * Lo que va antes de la hora en la marca de una pestaña que espera con la cuenta pero no la usa ahora (una lista sellada que todavía no
 * se sorteó). Sin esto, la marca es de una pestaña que la está usando: un sorteo, un pago o una firma en curso.
 */
export const EN_REPOSO = "reposo:";

/**
 * Lo que va antes de la hora en la marca de una pestaña que conserva la cuenta solo en su memoria, para terminar su sorteo después de un
 * Salir (`apartarElCliente`, `pollar-guardado.ts`), y después de la hora, qué sesión es. Borrar lo guardado no la corta: no frena a nadie.
 * Avisarle al proveedor que cierre esa sesión sí la cortaría.
 */
export const APARTE = "aparte:";

/** Lo que va antes de la hora en la marca de una pestaña donde alguien está entrando y todavía no tiene nada guardado. No frena a nadie. */
export const ENTRANDO = "entrando:";

/** Cada cuánto renueva su marca una pestaña ocupada. */
export const LATIDO_MS = 30_000;

/** Una marca más vieja que esto no vale. */
export const VENCE_MS = 90_000;

/**
 * Cuánto vale, desde que el navegador la congela, la marca de una pestaña dormida: no puede renovarla. Se cuenta desde que se congela y no
 * desde el Salir. Con más tiempo, una pestaña que el navegador descarta dormida, sin avisar, frenaría de más a quien viene después. Con
 * menos, una que duerme un rato perdería la cuenta con que espera sortear o pagar.
 */
export const GRACIA_CONGELADA_MS = 10 * 60_000;

/** Lo más que un Salir anotado espera a una pestaña que tiene la cuenta sin usarla: una lista sellada (`pollar-guardado.ts`). */
export const TOPE_DE_LA_ESPERA_MS = 15 * 60_000;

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
 * espera con la cuenta pero no la usa ahora, como una lista sellada que todavía no se sorteó. Cuenta igual para la marca, pero un Salir
 * anotado que ya pasó su tope se puede cumplir en esa misma pestaña (`pollar-guardado.ts`).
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

/** La sesión que esta pestaña conserva aparte de lo guardado, o `null`, y si alguien está entrando en ella. Lo dice la billetera. */
let sesionAparte: () => string | null = () => null;
let entrando: () => boolean = () => false;

export function mirarLaCuentaDeLaMarca(aparte: () => string | null, estaEntrando: () => boolean): void {
  sesionAparte = aparte;
  entrando = estaEntrando;
}

/** Las sesiones que esta pestaña ya soltó y que el proveedor todavía está cerrando. */
const avisando = new Set<string>();

/**
 * Esta pestaña soltó la sesión que conservaba y le está avisando al proveedor que la cierre: su marca sigue hasta que ese aviso termina,
 * también si el latido la vuelve a escribir en medio. Sin ella, otra pestaña podría borrar la llave con que se firma el aviso.
 */
export function marcarMientrasSeAvisa(sesion: string, aviso: Promise<unknown>): void {
  avisando.add(sesion);
  actualizarLaMarca();
  const termino = (): void => {
    avisando.delete(sesion);
    actualizarLaMarca();
  };
  void aviso.then(termino, termino);
}

/** Lo que dice la marca de esta pestaña ahora, o `null` si no va ninguna. */
function marcaDeAhora(ocupada: boolean, ahora: number): string | null {
  // Aparte hasta que la suelta, aunque ya no esté ocupada: mientras la tenga, avisarle al proveedor que la cierre la cortaría.
  const sesion = sesionAparte();
  if (sesion !== null) return `${APARTE}${ahora}:${sesion}`;
  if (!ocupada) {
    // Si quien entró después ya la está usando, va la marca de ocupada, que cuida también la llave.
    const [cerrandose] = avisando;
    if (cerrandose !== undefined) return `${APARTE}${ahora}:${cerrandose}`;
    return entrando() ? ENTRANDO + String(ahora) : null;
  }
  // Dice también si la está usando o solo espera con ella: un Salir anotado que pasó su tope no corta a la que la está usando.
  return estaOcupada(true) ? String(ahora) : EN_REPOSO + String(ahora);
}

/** Escribe la marca de esta pestaña, o la borra si no va ninguna. Mientras haya marca, vuelve a mirar en 30 segundos. */
function escribirLaMarca(ocupada: boolean, ahora: number): void {
  clearTimeout(reloj);
  reloj = undefined;
  const marca = marcaDeAhora(ocupada, ahora);
  try {
    if (marca === null) localStorage.removeItem(claveDeEstaPestana);
    else localStorage.setItem(claveDeEstaPestana, marca);
  } catch {
    /* sin almacenamiento no hay marca */
  }
  if (marca !== null) reloj = setTimeout(() => latirLaMarca(), LATIDO_MS);
}

/** La cuenta de esta pestaña cambió (soltó la que conservaba aparte): su marca dice lo de ahora, sin avisarle a quien espera. */
export const actualizarLaMarca = (): void => escribirLaMarca(estaOcupada(), Date.now());

/**
 * Mira si esta pestaña está ocupada: si lo está, escribe su marca con la hora y vuelve a mirar en 30 segundos. Si no, la borra. Lo
 * llama quien sabe que algo empezó o terminó (el toque de Sellar, un pago, la lista siguiente). Nunca falla.
 */
export function latirLaMarca(ahora = Date.now()): void {
  const ocupada = estaOcupada();
  const quedoLibre = estaba && !ocupada;
  estaba = ocupada;
  escribirLaMarca(ocupada, ahora);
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

/** Las marcas de otras pestañas que todavía valen: cómo empiezan (`""`, la que está usando la cuenta) y, aparte, de qué sesión es. */
function marcasDeOtras(ahora: number): Array<{ tipo: string; sesion: string }> {
  const vivas: Array<{ tipo: string; sesion: string }> = [];
  try {
    const vencidas: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const clave = localStorage.key(i);
      if (!clave?.startsWith(MARCA_OCUPADA) || clave === claveDeEstaPestana) continue;
      const valor = localStorage.getItem(clave) ?? "";
      const tipo = [EN_REPOSO, APARTE, ENTRANDO].find((t) => valor.startsWith(t)) ?? "";
      const [hora = "", ...sesion] = valor.slice(tipo.length).split(":");
      const en = Number(hora);
      // Ninguna pestaña escribe una hora más adelante que la gracia: si la hay, el reloj de la compu se atrasó, y no vale sin tope.
      if (!Number.isFinite(en) || ahora - en > VENCE_MS || en - ahora > GRACIA_CONGELADA_MS) vencidas.push(clave);
      else vivas.push({ tipo, sesion: sesion.join(":") });
    }
    for (const clave of vencidas) localStorage.removeItem(clave);
  } catch {
    return [];
  }
  return vivas;
}

/**
 * ¿Hay otra pestaña ocupada con una marca que todavía vale? Las vencidas se borran al pasar. `soloUsandola`: sin las que solo esperan
 * con la cuenta (`EN_REPOSO`). La que la conserva aparte de lo guardado no cuenta: borrarlo no la corta.
 */
export const otraPestanaOcupada = (ahora = Date.now(), soloUsandola = false): boolean =>
  marcasDeOtras(ahora).some((m) => m.tipo === "" || (!soloUsandola && m.tipo === EN_REPOSO));

/** ¿Otra pestaña conserva esta sesión aparte de lo guardado, para terminar su sorteo? */
export const otraLaConservaAparte = (sesion: string, ahora = Date.now()): boolean => marcasDeOtras(ahora).some((m) => m.tipo === APARTE && m.sesion === sesion);

/** ¿Hay otra pestaña con la cuenta del proveedor, ocupada con ella, aparte o entrando? */
export const otraPestanaConLaCuenta = (ahora = Date.now()): boolean => marcasDeOtras(ahora).length > 0;

/** ¿Alguien está entrando, en esta pestaña o en otra, y todavía no tiene nada guardado? */
export const alguienEstaEntrando = (ahora = Date.now()): boolean => entrando() || marcasDeOtras(ahora).some((m) => m.tipo === ENTRANDO);

if (typeof addEventListener === "function") {
  /** La página se fue: lo que el navegador avise después (se escondió, se congeló) no vuelve a dejar su marca. */
  let seFue = false;
  addEventListener("pagehide", () => {
    seFue = true;
    soltarLaMarca();
  });
  // Vuelve de la memoria del navegador (Atrás): si sigue ocupada, vuelve a marcarlo.
  addEventListener("pageshow", () => {
    seFue = false;
    latirLaMarca();
  });
  // Al volver a la pestaña o al despertar, la marca se renueva en el acto, sin esperar al latido: con la pestaña dormida el reloj no
  // corrió. El aviso de la pestaña que vuelve sube del documento a la ventana.
  const alVolver = (): void => {
    if (!seFue && document.visibilityState === "visible") latirLaMarca();
  };
  addEventListener("visibilitychange", alVolver);
  if (typeof document !== "undefined") {
    document.addEventListener("resume", () => {
      if (!seFue) latirLaMarca();
    });
    document.addEventListener("freeze", () => {
      if (!seFue) escribirLaMarca(estaOcupada(), Date.now() + GRACIA_CONGELADA_MS - VENCE_MS);
    });
  }
}
