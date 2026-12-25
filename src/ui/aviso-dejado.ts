/** Los sorteos sin terminar que quien organiza dejó para después con Ahora no (#744): el aviso de la herramienta no los vuelve a ofrecer. Siguen en Mis sorteos. */
const CLAVE = "tinkazo.sin-terminar-dejados";
/** Cuántos se recuerdan: el aviso ofrece solo los del último día. */
const RECORDAR = 40;

type Sorteo = { listHash: string; round: number };
const claveDe = (s: Sorteo): string => `${s.listHash}:${s.round}`;

function leer(): string[] {
  try {
    const l = JSON.parse(localStorage.getItem(CLAVE) ?? "[]") as unknown;
    return Array.isArray(l) ? l.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}
function escribir(l: readonly string[]): void {
  try {
    localStorage.setItem(CLAVE, JSON.stringify(l.slice(-RECORDAR)));
  } catch {
    /* sin almacenamiento, el aviso vuelve al abrir otra vez */
  }
}

export const seDejo = (s: Sorteo): boolean => leer().includes(claveDe(s));
export const dejarlos = (cuales: readonly Sorteo[]): void => escribir([...new Set([...leer(), ...cuales.map(claveDe)])]);
/** Se volvió a seguir: si se corta otra vez, se ofrece como siempre. */
export function yaNoSeDeja(s: Sorteo): void {
  const l = leer();
  if (l.includes(claveDe(s))) escribir(l.filter((x) => x !== claveDe(s)));
}
