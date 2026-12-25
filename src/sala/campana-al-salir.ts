/**
 * Qué hace Salir con lo que este navegador guarda de las campañas de quien sale (#845). El token de la sala sigue acá después de salir, y
 * con él quien use el aparato después puede manejarla.
 *
 * - Una campaña viva que después se retoma desde la cuenta (Tus campañas) se ofrece borrar: de Oficial, activada con su pago y con la
 *   lista sin sellar. Quien pregunta mira antes que la sala la devuelva (`salaDevuelveCampanas`).
 * - La que no se puede retomar queda, y se dice: sin su token nadie podría terminarla. No frena la pregunta por las otras.
 * - Sin preguntar se va solo lo que ya no hace falta: las salas vencidas, lo anotado de los sorteos terminados, y los tokens e intentos
 *   que la cuenta recupera desde Tus campañas. Un token o un intento suelto que no se sabe si se recupera queda: puede ser lo único que
 *   vuelve a abrir la sala de un archivo firmado.
 */
import { CLAVE_SORTEOS, type SorteoDeCampana, VIDA_CAMPANA_MS, conSorteoSinResolver, entradaDelEvento, leerSorteosDeCampana } from "../campana/en-curso";
import { type MemoriaDeOrg, anotarBorradas, dejarLosAccesos, sacarSalas, todasLasSalas } from "./campana-org";

type Almacen = Pick<Storage, "getItem" | "setItem" | "removeItem">;

/** Las campañas vivas de esas cuentas. También las que no dicen de quién son: las ve cualquiera, también quien sale. */
const lasVivas = (a: Almacen | null, cuentas: readonly string[], ahora: number): MemoriaDeOrg[] =>
  todasLasSalas(a, ahora).filter((m) => typeof m.cuenta !== "string" || cuentas.includes(m.cuenta));

/**
 * Si la cuenta la puede retomar después. Una sorteada que sigue viva no: puede faltar entregar un premio, y este navegador no siempre
 * sabe si ya se entregaron todos. Una con su sorteo mandado y sin respuesta tampoco, aunque la sala todavía figure cerrada. Ni la que tiene
 * a alguien por sacar de la lista: esa quita vive solo acá, y sin ella esa persona volvería a la lista y podría ganar.
 */
function seRetoma(a: Almacen | null, m: MemoriaDeOrg): boolean {
  if (m.sala.red !== "mainnet" || typeof m.cuenta !== "string" || !(m.activada || m.recuperada)) return false;
  if (m.fase === "sellada" || m.fase === "sorteada" || (m.pendientes?.length ?? 0) > 0) return false;
  const e = entradaDelEvento(m.sala.red, m.sala.evento, a, m.cuenta);
  return e === null || !conSorteoSinResolver(e);
}

/** Las campañas vivas de quien sale: las que se retoman con la cuenta, que se ofrecen borrar, y las que quedan sí o sí. */
export function lasCampanasAlSalir(a: Almacen | null, cuentas: readonly string[], ahora: number): { seRetoman: MemoriaDeOrg[]; quedan: MemoriaDeOrg[] } {
  const seRetoman: MemoriaDeOrg[] = [], quedan: MemoriaDeOrg[] = [];
  for (const m of lasVivas(a, cuentas, ahora)) (seRetoma(a, m) ? seRetoman : quedan).push(m);
  return { seRetoman, quedan };
}

const eventosVivos = (a: Almacen | null, cuentas: readonly string[], ahora: number): Set<string> => new Set(lasVivas(a, cuentas, ahora).map((m) => m.sala.evento));

/** Borra las salas vencidas de esas cuentas y lo anotado de sus sorteos terminados. Lo de una campaña viva queda, y también los tokens. */
export function borrarLosViejos(a: Almacen | null, cuentas: readonly string[], ahora: number): void {
  const deUnaViva = eventosVivos(a, cuentas, ahora);
  sacarSalas(a, ahora, (cuenta, viva) => viva === null && cuenta !== null && cuentas.includes(cuenta));
  olvidarLoAnotado(a, (e) => typeof e.organizadora === "string" && cuentas.includes(e.organizadora) && !deUnaViva.has(e.evento) && termino(e, ahora));
}

/**
 * Los tokens y los intentos sueltos que esas cuentas recuperan desde Tus campañas: si hay alguno, y con `borrar` se van. Sin saber que la
 * sala los devuelve no se borran: son lo único que vuelve a abrir su campaña.
 */
export function accesosQueVuelven(a: Almacen | null, cuentas: readonly string[], ahora: number, borrar = false): boolean {
  const deUnaViva = eventosVivos(a, cuentas, ahora);
  let hay = false;
  dejarLosAccesos(a, (e) => {
    const vuelve = e.enTusCampanas === true && e.cuenta !== undefined && cuentas.includes(e.cuenta) && !deUnaViva.has(e.evento);
    hay ||= vuelve;
    return !(vuelve && borrar);
  });
  return hay;
}

/** Nada queda por mandarle a la sala: ya se guardó su resultado, o la lista se pasó y venció sin sellarse. */
const termino = (e: SorteoDeCampana, ahora: number): boolean => e.resultado === "hecho" || (!conSorteoSinResolver(e) && e.pasadaEn + VIDA_CAMPANA_MS <= ahora);

/**
 * Borra las campañas de esas cuentas que después se retoman, con sus tokens, sus intentos y lo anotado de sus sorteos. Lo de otras
 * cuentas y las que quedan siguen como estaban. `alSoltar`: la página las suelta mientras lo anotado todavía dice qué lista habían pasado
 * al cuadro, y recibe esas huellas.
 */
export function borrarLasCampanas(a: Almacen | null, cuentas: readonly string[], ahora: number, alSoltar: (huellas: string[]) => void = () => undefined): void {
  const { seRetoman, quedan } = lasCampanasAlSalir(a, cuentas, ahora);
  const salas = new Set(seRetoman.map((m) => m.sala.id));
  const eventos = new Set(seRetoman.map((m) => m.sala.evento));
  for (const m of quedan) eventos.delete(m.sala.evento);
  sacarSalas(a, ahora, (_cuenta, viva) => viva !== null && salas.has(viva.id));
  // Un token de antes no dice de quién es: sale si es de una de estas campañas.
  dejarLosAccesos(a, (e) => !eventos.has(e.evento) || (e.cuenta !== undefined && !cuentas.includes(e.cuenta)));
  anotarBorradas(a, seRetoman.map((m) => m.sala), ahora);
  const suyo = (e: SorteoDeCampana): boolean => eventos.has(e.evento) && (typeof e.organizadora !== "string" || cuentas.includes(e.organizadora));
  alSoltar(leerSorteosDeCampana(a, null).filter((e) => suyo(e) && e.huella !== "").map((e) => e.huella));
  olvidarLoAnotado(a, suyo);
}

/** Saca de lo anotado de los sorteos lo que `sale` diga. */
function olvidarLoAnotado(a: Almacen | null, sale: (e: SorteoDeCampana) => boolean): void {
  try {
    const x: unknown = JSON.parse(a?.getItem(CLAVE_SORTEOS) ?? "[]");
    if (!Array.isArray(x)) return;
    const quedan = x.filter((e: unknown) => typeof e !== "object" || e === null || !sale(e as SorteoDeCampana));
    if (quedan.length === 0) a?.removeItem(CLAVE_SORTEOS);
    else if (quedan.length !== x.length) a?.setItem(CLAVE_SORTEOS, JSON.stringify(quedan));
  } catch {
    /* no se entiende o no se puede escribir: queda como estaba, y no lleva ningún token */
  }
}
