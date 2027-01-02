/**
 * Los topes de la llave de quien organiza: las bolsas de 24 horas, los frenos y el cupo del mes de una persona, cada uno con
 * su valor por defecto y su techo en el código (decisión 13 del diseño). Se mueven en caliente con `PUT
 * /v1/patrocinio/ajustes` (`servicio.ts`, `ajustar`), nunca por encima del techo: con la clave de administración filtrada no se
 * sube una bolsa a lo que sea.
 *
 * Nada de esto toca el tope general de las cuentas G ni sus ajustes: lo de la llave sale de sus bolsas y lo de las G del tope
 * general (`Cupos.gastoDeBolsa` y `Cupos.gastoDeLaVentana`).
 *
 * Solo funciones puras: lo que se ajustó entra por `ajuste` (la lectura de `Cupos.ajuste`).
 */
import { AJUSTE_BIENVENIDA_CERRADA, AJUSTE_GRATIS_MES_TOPE, AJUSTE_PAUSA, type Config, TECHO_GRATIS_MES_TOPE, sorteosDelMes } from "../config";
import type { Bolsa, Limites } from "../cupos";
import { AJUSTE_PARTE_DEL_REGALO, PARTE_DEL_REGALO, SELLOS_POR_DIA, SELLOS_POR_MES, TECHO_PARTE_DEL_REGALO } from "../eventos";
import { topeEnCaliente } from "../pagos-uso";

const XLM = 10_000_000;

/** Las claves de los ajustes en caliente de la llave (las del contrato de las rutas, "Interruptores"). */
export const AJUSTES_LLAVE = {
  pausa: "llave_pausa",
  bolsaCrear: "llave_bolsa_crear",
  bolsaSello: "llave_bolsa_sello",
  bolsaRenta: "llave_bolsa_renta",
  sellosMes: "llave_sellos_mes",
  regaloDia: "llave_regalo_dia",
  regaloHora: "llave_regalo_hora",
  crearHora: "llave_crear_hora",
  desafioHora: "llave_desafio_hora",
  sellarPersonaHora: "llave_sellar_persona_hora",
  sellarGrupoHora: "llave_sellar_grupo_hora",
  regaloGrupoDia: "llave_regalo_grupo_dia",
  crearGrupoDia: "llave_crear_grupo_dia",
  union: "llave_union",
  permiso: "llave_permiso",
  bolsaPermiso: "llave_bolsa_permiso",
  permisosPersonaDia: "llave_permisos_persona_dia",
  huella: "llave_huella",
} as const;

export type AjusteDeLlave = (typeof AJUSTES_LLAVE)[keyof typeof AJUSTES_LLAVE];

/**
 * El valor por defecto y el techo de cada ajuste. Las bolsas, en stroops (crear 3 XLM con techo 6, sellos 8 con techo 12,
 * renta 2 con techo 4). Los sellos del mes de una persona van por defecto con el cupo de siempre de una cuenta
 * (`MAX_SELLOS_MES`, ver `limitesDeTitular`). Los frenos del regalo de la persona (por día y por hora) y el de creaciones por
 * hora entre todas las personas (10, decisión 13) acotan lo que una sola persona con muchas cuentas de Google podría pedir. El
 * de desafíos por hora y por grupo de dirección (2.000, techo 20.000) es solo una defensa contra el abuso grueso: en un evento
 * entero sale por la misma red, y emitir un desafío no escribe nada. Los de sellar por hora cuentan pedidos con una firma buena,
 * no sellos: 300 por persona (techo 3.000), que deja lugar a muchos premios seguidos con sus reintentos, y 3.000 por conexión
 * (techo 30.000), para una sala entera con una sola salida a internet. Los que cuentan por grupo de dirección y por día (el /24 de
 * una IPv4 o el /64 de una IPv6, `frenos_ip`) son dos: las creaciones (2, techo 200) y los regalos (5, techo 1.000). Se suman a los
 * topes de todos, no los reemplazan: están para que una sola conexión no vacíe lo de las demás, y se suben antes de un evento
 * donde mucha gente prepara su aparato por la misma salida a internet (`docs/operacion.md`). `llave_pausa` vale 0 o 1.
 */
export const TOPES_LLAVE: Readonly<Record<AjusteDeLlave, { porDefecto: number; techo: number }>> = Object.freeze({
  llave_pausa: { porDefecto: 0, techo: 1 },
  llave_bolsa_crear: { porDefecto: 3 * XLM, techo: 6 * XLM },
  llave_bolsa_sello: { porDefecto: 8 * XLM, techo: 12 * XLM },
  llave_bolsa_renta: { porDefecto: 2 * XLM, techo: 4 * XLM },
  llave_sellos_mes: { porDefecto: 20, techo: 100 },
  llave_regalo_dia: { porDefecto: 30, techo: 1_000 },
  llave_regalo_hora: { porDefecto: 10, techo: 200 },
  llave_crear_hora: { porDefecto: 10, techo: 100 },
  llave_desafio_hora: { porDefecto: 2_000, techo: 20_000 },
  llave_sellar_persona_hora: { porDefecto: 300, techo: 3_000 },
  llave_sellar_grupo_hora: { porDefecto: 3_000, techo: 30_000 },
  llave_regalo_grupo_dia: { porDefecto: 5, techo: 1_000 },
  llave_crear_grupo_dia: { porDefecto: 2, techo: 200 },
  // 18-dic: 1 apaga la unión sola de las cuentas de antes y `/v1/llave/unir`, sin apagar la entrada. Vale 0 o 1, como la pausa.
  llave_union: { porDefecto: 0, techo: 1 },
  // El permiso por horas (issue 850): 1 lo apaga sin desplegar, su bolsa de 24 horas y cuántos abre o renueva una persona por día.
  llave_permiso: { porDefecto: 0, techo: 1 },
  llave_bolsa_permiso: { porDefecto: 3 * XLM, techo: 6 * XLM },
  llave_permisos_persona_dia: { porDefecto: 6, techo: 50 },
  // Entrar con la huella (#557): 1 lo apaga sin desplegar. Quien está adentro sigue, y se entra con Google.
  llave_huella: { porDefecto: 0, techo: 1 },
});

/** Si la clave es de un ajuste de la llave. */
export const esAjusteDeLlave = (clave: string): clave is AjusteDeLlave => Object.hasOwn(TOPES_LLAVE, clave);

/**
 * Si `valor` se puede guardar en el ajuste de la llave `clave`: un entero de 0 a su techo. Un 0 en un tope (no en la pausa)
 * lo saca y vuelve a valer el de por defecto, como en los demás ajustes en caliente. Salvo en los dos frenos del regalo
 * (`llave_regalo_dia` y `llave_regalo_hora`): ahí un 0 cierra el regalo de la llave (`frenosDelRegaloDeLlave`).
 */
export function ajusteDeLlaveValido(clave: AjusteDeLlave, valor: number): boolean {
  return Number.isInteger(valor) && valor >= 0 && valor <= TOPES_LLAVE[clave].techo;
}

type Leer = (clave: string) => string | undefined;

/** Lo que vale ahora un tope de la llave: el ajuste si es un número de 1 a su techo y, si no (sin poner, 0 o mal escrito), `porDefecto`. */
function enCaliente(clave: AjusteDeLlave, ajuste: Leer, porDefecto: number = TOPES_LLAVE[clave].porDefecto): number {
  const leido = ajuste(clave);
  if (leido === undefined || !/^\d{1,15}$/.test(leido)) return porDefecto;
  const n = Number(leido);
  return n >= 1 && n <= TOPES_LLAVE[clave].techo ? n : porDefecto;
}

/** Si la llave está en pausa: frena crear y sellar, nunca el sorteo de lo ya sellado ni la identidad. */
export const llaveEnPausa = (ajuste: Leer): boolean => ajuste(AJUSTES_LLAVE.pausa) === "1";

/** Si la unión de las cuentas de antes está en pausa (`llave_union` en 1): la sola y la de las dos sesiones. La entrada sigue. */
export const unionEnPausa = (ajuste: Leer): boolean => ajuste(AJUSTES_LLAVE.union) === "1";

/** Si el permiso por horas está apagado en caliente (`llave_permiso` en 1): no se abre ni se renueva, y se sella con la huella. */
export const permisoEnPausa = (ajuste: Leer): boolean => ajuste(AJUSTES_LLAVE.permiso) === "1";

/** Si entrar con la huella está apagado en caliente (`llave_huella` en 1). */
export const huellaEnPausa = (ajuste: Leer): boolean => ajuste(AJUSTES_LLAVE.huella) === "1";

/** Cuántos permisos abre o renueva una persona en 24 horas. */
export const permisosPorPersonaDia = (ajuste: Leer): number => enCaliente(AJUSTES_LLAVE.permisosPersonaDia, ajuste);

const AJUSTE_DE_BOLSA: Readonly<Record<Bolsa, AjusteDeLlave>> = { crear: AJUSTES_LLAVE.bolsaCrear, sello: AJUSTES_LLAVE.bolsaSello, renta: AJUSTES_LLAVE.bolsaRenta, permiso: AJUSTES_LLAVE.bolsaPermiso };

/** El tope de 24 horas de una bolsa de la llave, en stroops. */
export function topeDeBolsa(bolsa: Bolsa, ajuste: Leer): number {
  return enCaliente(AJUSTE_DE_BOLSA[bolsa], ajuste);
}

/**
 * Los frenos del regalo de la persona de la llave: cuántos se dan como mucho en 24 horas y en una hora, entre todas. Un 0 puesto
 * en caliente vale 0 (el regalo queda cerrado, `regaloDeLlaveCerrado`), no el de por defecto.
 */
export function frenosDelRegaloDeLlave(ajuste: Leer): { dia: number; hora: number } {
  const leer = (clave: AjusteDeLlave): number => (ajuste(clave) === "0" ? 0 : enCaliente(clave, ajuste));
  return { dia: leer(AJUSTES_LLAVE.regaloDia), hora: leer(AJUSTES_LLAVE.regaloHora) };
}

/**
 * Si el regalo de la llave está cerrado ahora, con la misma regla que el del proveedor: la bienvenida cerrada por la
 * configuración (en la red principal, `cfg.bienvenida`: `BIENVENIDA` en `0`, sin `ALTAS` o con sus sorteos o sus días mal
 * escritos o en 0), el interruptor en caliente `bienvenida_cerrada`, la pausa de las altas, los sorteos o los días del regalo
 * por debajo de 1, o un 0 en `llave_regalo_dia` o `llave_regalo_hora`. En la red de prueba `cfg.bienvenida` es siempre falso
 * (las altas son solo de la red principal) y no se mira: ahí lo cierran los ajustes, como lo pide la corrida local.
 */
export function regaloDeLlaveCerrado(cfg: Pick<Config, "red" | "bienvenida" | "bienvenidaSorteos" | "bienvenidaDias">, ajuste: Leer): boolean {
  if (cfg.red === "mainnet" && !cfg.bienvenida) return true;
  if (cfg.bienvenidaSorteos < 1 || cfg.bienvenidaDias < 1) return true;
  if (ajuste(AJUSTE_BIENVENIDA_CERRADA) === "1" || ajuste(AJUSTE_PAUSA) === "1") return true;
  const frenos = frenosDelRegaloDeLlave(ajuste);
  return frenos.dia < 1 || frenos.hora < 1;
}

/**
 * Cuántas personas renuevan los gratis en un mes, entre los dos caminos juntos, o null con el gratis por mes apagado
 * (`GRATIS_MES`): el mismo tope, el mismo ajuste en caliente y la misma cuenta que el del proveedor (`PuertaAltas.topeGratisMes`).
 */
export function topeDelGratisMes(cfg: Pick<Config, "gratisMes" | "gratisMesTope">, ajuste: Leer): number | null {
  return cfg.gratisMes ? topeEnCaliente(ajuste(AJUSTE_GRATIS_MES_TOPE), cfg.gratisMesTope, TECHO_GRATIS_MES_TOPE) : null;
}

/** Cuántas creaciones de cuentas se aceptan por hora entre todas las personas. */
export const creacionesPorHora = (ajuste: Leer): number => enCaliente(AJUSTES_LLAVE.crearHora, ajuste);

/** Cuántas creaciones se aceptan por día UTC a un mismo grupo de dirección (`frenos_ip.creaciones`). */
export const creacionesPorGrupoDia = (ajuste: Leer): number => enCaliente(AJUSTES_LLAVE.crearGrupoDia, ajuste);

/** Cuántos regalos de la llave se dan por día UTC a un mismo grupo de dirección (`frenos_ip.regalos`), dentro de los topes de todos. */
export const regalosPorGrupoDia = (ajuste: Leer): number => enCaliente(AJUSTES_LLAVE.regaloGrupoDia, ajuste);

/** Cuántos desafíos se emiten por hora a un mismo grupo de dirección (el freno del Worker, `index-llave.ts`). */
export const desafiosPorHora = (ajuste: Leer): number => enCaliente(AJUSTES_LLAVE.desafioHora, ajuste);

/** Cuántos pedidos de sellar con una firma buena se atienden por hora a una persona y a una conexión (el freno de `sellar.ts`). */
export const sellarPorHora = (ajuste: Leer): { persona: number; grupo: number } => ({
  persona: enCaliente(AJUSTES_LLAVE.sellarPersonaHora, ajuste),
  grupo: enCaliente(AJUSTES_LLAVE.sellarGrupoHora, ajuste),
});

/** Hasta qué parte de la bolsa se puede pasar hoy de lo que siempre tiene quien solo tiene sorteos de regalo (`Cupos.topeDe`). La misma por los dos caminos. */
export const parteDelRegalo = (ajuste: Leer): number => topeEnCaliente(ajuste(AJUSTE_PARTE_DEL_REGALO), PARTE_DEL_REGALO, TECHO_PARTE_DEL_REGALO);

/**
 * Los topes de una persona de la llave (`Cupos.reservar` con titular): sus sellos del mes (el ajuste `llave_sellos_mes` o, sin
 * él, el cupo de siempre de una cuenta, nunca por encima del techo), sus sorteos del mes como los de una cuenta, la bolsa de
 * sellos como tope del gasto y los sorteos oficiales siempre, también en la red de prueba. No pregunta por el plan del equipo
 * ni mira las cuentas verificadas: esas son cosas de una cuenta G, y una persona no se le manda a nadie de afuera.
 *
 * Con el evento que cuenta como uno (`EVENTO_CUENTA_UNO`), sus sellos bajan a los topes de la regla, por mes y por día. Los sorteos
 * del mes no bajan: lo que ya se selló siempre se puede sortear.
 */
export function limitesDeTitular(cfg: Pick<Config, "red" | "maxSellos" | "reservaSorteo" | "eventoCuentaUno">, ajuste: Leer): Limites {
  const porDefecto = Math.min(Math.max(1, cfg.maxSellos), TOPES_LLAVE.llave_sellos_mes.techo);
  const maxSellos = enCaliente(AJUSTES_LLAVE.sellosMes, ajuste, porDefecto);
  const deSiempre: Limites = { maxSellos, maxSorteos: sorteosDelMes(cfg.red, maxSellos), topeGeneral: topeDeBolsa("sello", ajuste), reservaSorteo: cfg.reservaSorteo, porSorteos: true };
  return cfg.eventoCuentaUno ? { ...deSiempre, maxSellos: Math.min(maxSellos, SELLOS_POR_MES), evento: { porDia: SELLOS_POR_DIA, parteDelRegalo: parteDelRegalo(ajuste) } } : deSiempre;
}

/** Cuántos sorteos entran por día y por mes a quien cierra con su huella, para decirlo antes de que pague un pack. Null sin la regla del evento. */
export function topesDeQuienCompra(cfg: Parameters<typeof limitesDeTitular>[0], ajuste: Leer): { dia: number; mes: number } | null {
  const l = limitesDeTitular(cfg, ajuste);
  return l.evento?.porDia ? { dia: l.evento.porDia, mes: l.maxSellos } : null;
}
