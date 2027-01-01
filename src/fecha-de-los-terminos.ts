export const MESES_ES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
export const MESES_EN = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** La fecha de los términos, como se lee: «18 de noviembre de 2026», «November 18, 2026». `null` si no es AAAA-MM-DD. */
export function fechaDeLosTerminos(fecha: string | null): { es: string; en: string } | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(fecha ?? "");
  if (!m) return null;
  const [a, mes, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const f = new Date(Date.UTC(a, mes - 1, d));
  if (f.getUTCFullYear() !== a || f.getUTCMonth() !== mes - 1 || f.getUTCDate() !== d) return null;
  return { es: `${d} de ${MESES_ES[mes - 1]} de ${a}`, en: `${MESES_EN[mes - 1]} ${d}, ${a}` };
}

/** Para los días fijos del sitio: al abrir no hace falta iniciar Intl ni armar dos formateadores por fecha. */
export function diaEnPalabras(dia: string): { es: string; en: string } {
  const texto = fechaDeLosTerminos(dia);
  if (!texto) throw new RangeError("Fecha inválida: " + dia);
  return texto;
}
