/**
 * Los premios que esperan a quien entró (issue 848), como los recuerda este navegador: de qué cuenta son, de qué evento y hasta cuándo.
 * Con el Google de Tinkazo la sala los dice solo en el momento de entrar, cuando hay con qué probar quién es: acá quedan para la próxima
 * vez que abra la página. Se guardan a nombre de la cuenta que entró, y a otra no se le muestran. No lleva el correo ni el nombre de nadie.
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
}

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
    return x && typeof x.de === "string" ? { de: x.de, premios: premiosDe(x.premios) } : null;
  } catch {
    return null; // sin almacenamiento, o roto
  }
}

/** Lo que la sala acaba de decir de quien entró con esa cuenta. Sin ninguno, se borra lo que hubiera. */
export function guardarLosQueEsperan(de: string, premios: readonly PremioQueEspera[]): void {
  try {
    if (premios.length === 0) localStorage.removeItem(CLAVE_DE_LOS_QUE_ESPERAN);
    else localStorage.setItem(CLAVE_DE_LOS_QUE_ESPERAN, JSON.stringify({ de, premios }));
  } catch {
    /* sin almacenamiento, se ve en esta página */
  }
}

/** Los que esperan a esa cuenta y todavía no vencieron. */
export function losQueEsperanA(cuenta: string, ahora: number): PremioQueEspera[] {
  const g = leer();
  return g?.de === cuenta ? g.premios.filter((p) => p.hasta > ahora) : [];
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
