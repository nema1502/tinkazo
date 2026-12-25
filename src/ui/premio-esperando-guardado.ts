/**
 * Los premios que esperan a quien entró (issue 848), como los recuerda este navegador: de qué cuenta son, de qué evento y hasta cuándo.
 * Quedan acá para la próxima vez que abra la página, y con el Google de Tinkazo queda también el pase con que se vuelve a preguntar: sin él,
 * quien ganó después de entrar no lo sabría hasta salir y entrar de nuevo. Se guardan a nombre de la cuenta que entró, y a otra no se le
 * muestran. No lleva el correo ni el nombre de nadie. Al salir se va todo, y un premio vencido, al leerlo.
 */
export interface PremioQueEspera {
  sala: string;
  /** Quién lo da. */
  empresa: string;
  /** Hasta cuándo espera (Unix, milisegundos). */
  hasta: number;
  /** Ya dejó dónde recibirlo, y falta que quien lo da vea su código. */
  falta?: "codigo";
}

export const CLAVE_DE_LOS_QUE_ESPERAN = "tinkazo.premio-esperando";

interface Guardado {
  de: string;
  premios: PremioQueEspera[];
  /** Cuándo contestó la sala que no hay ninguno (Unix, milisegundos). */
  nada?: number;
}

/** Cuánto vale que no haya ninguno, para no volver a preguntar en cada página que abre. */
export const VALE_QUE_NO_HAY_MS = 15 * 60_000;

/** Lo que se entiende de una lista de premios: lo demás no cuenta. */
export function premiosDe(x: unknown): PremioQueEspera[] {
  if (!Array.isArray(x)) return [];
  return x.flatMap((e: unknown) => {
    const { sala, empresa, hasta, falta } = (e ?? {}) as Record<string, unknown>;
    if (typeof sala !== "string" || !/^[0-9A-Za-z]{8}$/.test(sala) || typeof empresa !== "string" || !Number.isSafeInteger(hasta)) return [];
    return [{ sala, empresa, hasta: hasta as number, ...(falta === "codigo" ? { falta } : {}) }];
  });
}

function leer(): Guardado | null {
  try {
    const x = JSON.parse(localStorage.getItem(CLAVE_DE_LOS_QUE_ESPERAN) ?? "null") as Record<string, unknown> | null;
    return x && typeof x.de === "string" ? { de: x.de, premios: premiosDe(x.premios), ...(typeof x.nada === "number" ? { nada: x.nada } : {}) } : null;
  } catch {
    return null; // sin almacenamiento, o roto
  }
}

/** Lo que la sala acaba de decir de quien entró con esa cuenta. Sin ninguno, se borra lo que hubiera. `nada`: cuándo lo dijo, si hay que recordarlo. */
export function guardarLosQueEsperan(de: string, premios: readonly PremioQueEspera[], nada?: number): void {
  try {
    if (premios.length === 0 && nada === undefined) localStorage.removeItem(CLAVE_DE_LOS_QUE_ESPERAN);
    else localStorage.setItem(CLAVE_DE_LOS_QUE_ESPERAN, JSON.stringify(premios.length > 0 ? { de, premios } : { de, premios, nada }));
  } catch {
    /* sin almacenamiento, se ve en esta página */
  }
}

/** Los que esperan a esa cuenta y todavía no vencieron. Los vencidos dejan de estar guardados, sean de quien sean. */
export function losQueEsperanA(cuenta: string, ahora: number): PremioQueEspera[] {
  const g = leer();
  if (g === null) return [];
  const quedan = g.premios.filter((p) => p.hasta > ahora);
  if (quedan.length < g.premios.length) guardarLosQueEsperan(g.de, quedan);
  return g.de === cuenta ? quedan : [];
}

/** Si la sala dijo hace un rato que esa cuenta no tiene ninguno. */
export function recienDijoQueNo(cuenta: string, ahora: number): boolean {
  const g = leer();
  return g?.de === cuenta && g.nada !== undefined && Math.abs(ahora - g.nada) < VALE_QUE_NO_HAY_MS;
}

/** Donde queda el pase de quien entró con el Google de Tinkazo (`workers/sala/src/pase-de-la-persona.ts`). */
export const CLAVE_DEL_PASE = "tinkazo.premio-pase";

/** El pase con que esa cuenta vuelve a preguntar por sus premios. Reemplaza al de quien haya entrado antes. */
export function guardarElPase(de: string, pase: string): void {
  try {
    localStorage.setItem(CLAVE_DEL_PASE, JSON.stringify({ de, pase }));
  } catch {
    /* sin almacenamiento, tampoco queda su sesión */
  }
}

/** El pase de esa cuenta, o `null`. */
export function elPaseDe(cuenta: string): string | null {
  try {
    const x = JSON.parse(localStorage.getItem(CLAVE_DEL_PASE) ?? "null") as { de?: unknown; pase?: unknown } | null;
    return x?.de === cuenta && typeof x.pase === "string" ? x.pase : null;
  } catch {
    return null;
  }
}

export function olvidarElPase(): void {
  try {
    localStorage.removeItem(CLAVE_DEL_PASE);
  } catch {
    /* no había nada guardado */
  }
}

/**
 * Sin ninguna sesión del Google de Tinkazo en este navegador, su pase se va con ella, y sin ninguna de ningún tipo se van también los premios
 * que recordaba. Al abrir la página la sesión tarda en ponerse: se mira lo guardado.
 */
export function olvidarElPaseSiSalio(): void {
  try {
    const sin = (clave: string): boolean => ["mainnet", "testnet"].every((red) => localStorage.getItem(`${clave}.${red}`) === null);
    if (!sin("tinkazo.ingreso.sesion")) return;
    olvidarElPase();
    if (sin("tinkazo.session.kind")) localStorage.removeItem(CLAVE_DE_LOS_QUE_ESPERAN);
  } catch {
    /* lo mismo */
  }
}

/** Ya dejó dónde recibirlo y falta mostrar su código: sigue esperando, y lo que falta es otra cosa. */
export function faltaMostrarElCodigo(sala: string): void {
  const g = leer();
  if (g) guardarLosQueEsperan(g.de, g.premios.map((p) => (p.sala === sala ? { ...p, falta: "codigo" as const } : p)));
}

/** Ya dejó dónde recibirlo, o ya se lo están mandando: ese no espera más. */
export function olvidarElPremioQueEspera(sala: string): void {
  const g = leer();
  if (g) guardarLosQueEsperan(g.de, g.premios.filter((p) => p.sala !== sala));
}
