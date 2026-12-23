import { actualizarCorto, releerCorto } from "../enlace-corto";
import { anotarVersion, delSello, escriturasQueQuedan, esDeQuienLlegaTarde, type EnlaceMostrado } from "./espectadores-de-la-sala";
import type { ConClave } from "../sorteo-clave";
import { datosDelEnlace, enlaceEspectador, versionDelEnlace, type DatosEspectador } from "./espectador-enlace";

/**
 * La sala ya mostró quién gana y el sorteo todavía no quedó guardado: se lo dice a los celulares que miran (issue 573).
 *
 * El celular de quien mira retiene el final de su juego hasta ver el sorteo grabado (`espectador.ts`), porque lo grabado
 * quiere decir que la sala ya va delante o ya coronó (`puerta-de-la-grabacion.ts`). Con la billetera propia, desde el 18 de
 * diciembre de 2026, la grabación la pide el toque de Guardar el sorteo, después del anuncio (`draw.ts`): sin esto, los
 * celulares quedaban esperando sin tope a que quien organiza cerrara la pantalla grande y tocara.
 *
 * La salida más segura es seguir a la sala: ella misma marca su enlace (`f: 1` en `espectador-enlace.ts`) recién cuando ya
 * mostró quién gana, y el celular, que lo relee mientras retiene, suelta su final con eso. Nunca va delante de la sala,
 * porque la marca sale de ella después de su corona. Un plazo fijo, en cambio, no sabe si la sala lanzó tarde (el toque de
 * Lanzar el sorteo, un Reintentar, la pestaña dormida). Y el resultado es el de siempre: el celular lo suelta solo después
 * de ver en la cadena el sello de esta lista y esta ronda (`esperarElGrabado`), y con eso los ganadores que calculó con el
 * protocolo son los que se van a grabar.
 *
 * Se reescriben solo los enlaces que el servicio dejó cambiar (`cambia`), con su permiso y su versión: se lee lo que dicen
 * ahora (el juego pudo cambiar con el QR a la vista) y se les suma la marca. Si uno no se deja, sus celulares siguen como
 * antes, esperando lo grabado. Nunca lanza.
 *
 * Una sola tanda no alcanza: con la red lenta, un límite del servicio o otra pestaña que lo cambió en el medio, un enlace
 * queda sin marcar y sus celulares, esperando el toque. Por eso la sala vuelve a probar con pausas que crecen
 * (`seguirMarcando`), mientras el sorteo siga sin guardar y hasta `MARCAR_HASTA_MS`. Lo que no se pudo marcar lo sabe la
 * sala (`todos`): su línea de Guardar el sorteo dice que los celulares lo esperan (`draw.ts`), y queda anotado en la consola.
 */

/** Las veces que se prueba cada enlace: si otra pestaña lo cambió en el medio, se vuelve a leer y se prueba otra vez. */
const VECES = 2;

export interface OpcionesDeLaCorona {
  releer?: typeof releerCorto;
  actualizar?: typeof actualizarCorto;
  /** Los ids que ya quedaron marcados en una tanda anterior: no se vuelven a leer. Se suman los que se marquen ahora. */
  marcados?: Set<string>;
  /** Los ids que el servicio dijo que no se dejan cambiar: no se vuelven a probar. Se suman los que lo digan ahora. */
  noSeDejan?: Set<string>;
  /** Los ids que frenó el tope de pedidos por hora: se vuelven a probar en otra tanda. Se suman los que lo digan ahora. */
  conCupo?: Set<string>;
  /**
   * Con los premios de a uno, cuántos lugares ya mostró la sala (`l` en `espectador-enlace.ts`): se escribe junto con la
   * marca, y un enlace cuenta como marcado si ya dice esos lugares o más. Sin esto, solo la marca, como siempre.
   */
  lugares?: number;
  /** Si los últimos salieron juntos, cuántos lugares se habían visto hasta ahí (`y` en `espectador-enlace.ts`). Va con `lugares`. */
  juntosDesde?: number;
}

/**
 * Los enlaces de este sello que esperan algo de la sala: con lugares por mostrar, todos. Para la corona, sin los del QR de
 * quien llega tarde (issue #632), que nacen con la marca si el sorteo todavía no quedó guardado.
 */
const queEsperan = (sello: ConClave, lugares: number | undefined): EnlaceMostrado[] =>
  (delSello(sello)?.enlaces ?? []).filter((e) => lugares !== undefined || !esDeQuienLlegaTarde(e));

/** Marca los enlaces de espectador de este sello: la sala ya coronó. Devuelve cuántos quedaron marcados. */
export async function marcarLaCorona(sello: ConClave, op: OpcionesDeLaCorona = {}): Promise<number> {
  const releer = op.releer ?? releerCorto;
  const actualizar = op.actualizar ?? actualizarCorto;
  const marcados = op.marcados ?? new Set<string>();
  const noSeDejan = op.noSeDejan ?? new Set<string>();
  const lugares = op.lugares;
  for (const e of queEsperan(sello, lugares)) {
    if (!e.cambia || marcados.has(e.id) || noSeDejan.has(e.id)) continue;
    for (let vez = 0; vez < VECES; vez++) {
      const leido = await releer(e.id, e.clave).catch(() => null);
      if (!leido) continue;
      const datos: DatosEspectador | null = datosDelEnlace(leido.ruta.slice(1));
      if (!datos) {
        noSeDejan.add(e.id);
        break;
      }
      if (datos.f === 1 && (lugares === undefined || (datos.l ?? 1) >= lugares)) {
        marcados.add(e.id);
        break;
      }
      // El servicio deja reescribir cada enlace un número limitado de veces (`ESCRITURAS_POR_ENLACE`). Con muchos premios
      // de a uno no alcanzan para todos: la última queda guardada para el último lugar, y con ella el celular muestra todos.
      // Los lugares del medio que no entran no se escriben, y el celular, sin novedades, dice que se ven en la sala.
      if (lugares !== undefined && lugares < datos.w && escriturasQueQuedan({ n: Math.max(e.n, leido.n) }) <= 1) {
        noSeDejan.add(e.id);
        break;
      }
      // Los lugares nunca bajan: si el enlace ya dice más (otra pestaña), queda lo que dice.
      const conLugares = lugares === undefined ? {} : { l: Math.min(datos.w, Math.max(lugares, datos.l ?? 1)), ...(op.juntosDesde !== undefined ? { y: op.juntosDesde } : {}) };
      // Con la versión con la que nació: un celular con la página de antes que ya abrió un enlace de la versión 1 la sigue
      // leyendo, con los lugares y la marca (`enlaceEspectador`, issue #641).
      const r = await actualizar(
        { id: e.id, borrar: e.permiso, clave: e.clave, version: leido.version, largo: e.largo, n: Math.max(e.n, leido.n) },
        enlaceEspectador({ ...datos, f: 1, ...conLugares }, location.origin, versionDelEnlace(leido.ruta.slice(1))),
      ).catch(() => null);
      if (r?.ok) {
        anotarVersion(sello, e.id, r.version, r.n);
        marcados.add(e.id);
        break;
      }
      // Vencido o sin más cambios por ahora: volver a probar solo gasta pedidos.
      if (r && (r.motivo === "no-cambia" || r.motivo === "tope")) {
        noSeDejan.add(e.id);
        break;
      }
      // El tope de pedidos por hora de la conexión pasa solo: se prueba en otra tanda (`seguirMarcando`).
      if (r && r.motivo === "cupo") {
        op.conCupo?.add(e.id);
        break;
      }
    }
  }
  return marcados.size;
}

/** Las pausas entre una tanda y la siguiente: crecen, y la última se repite. */
export const PAUSAS_DE_LA_CORONA_MS = [5_000, 10_000, 20_000, 40_000, 60_000];
/** Hasta cuándo, desde la primera tanda, se vuelve a probar. Menos que lo que el celular relee su enlace (`espectador.ts`). */
export const MARCAR_HASTA_MS = 10 * 60_000;

/**
 * Hasta cuándo si a la sala la frenó el tope de pedidos por hora del servicio (issue #632): esa hora y un poco más. Los
 * celulares siguen leyendo sus lugares ese rato (`MIRAR_LOS_LUGARES_HASTA_MS` en `espectador.ts`).
 */
export const CUPO_HASTA_MS = 65 * 60_000;

export interface Seguimiento {
  /** Todos los enlaces que la sala mostró quedaron marcados: ningún celular espera el toque de Guardar el sorteo. */
  todos: () => boolean;
  /** Termina cuando ya no hay nada que probar (todos marcados, los que quedan no se dejan, o se pasó el tope). */
  listo: Promise<void>;
}

export interface OpcionesDelSeguimiento extends OpcionesDeLaCorona {
  /** Si se sigue probando: el sorteo sigue sin guardar. Con lo guardado, los celulares lo ven en la cadena. */
  seguir: () => boolean;
  dormir?: (ms: number) => Promise<void>;
  ahora?: () => number;
}

/**
 * Marca los enlaces de este sello y vuelve a probar los que no salieron, con pausas que crecen (`PAUSAS_DE_LA_CORONA_MS`),
 * mientras `seguir` lo deje y hasta `MARCAR_HASTA_MS` (o `CUPO_HASTA_MS`, si la frenó el tope de pedidos por hora). Lo que
 * quedó sin marcar lo anota en la consola. Nunca lanza.
 */
export function seguirMarcando(sello: ConClave, op: OpcionesDelSeguimiento): Seguimiento {
  const dormir = op.dormir ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const ahora = op.ahora ?? (() => Date.now());
  const marcados = op.marcados ?? new Set<string>();
  const noSeDejan = op.noSeDejan ?? new Set<string>();
  const conCupo = new Set<string>();
  const enlaces = (): EnlaceMostrado[] => queEsperan(sello, op.lugares);
  // Un enlace que nació con la marca de la sala ya coronó: no hace falta releerlo para contar la corona. Con lugares por
  // mostrar sí se relee, porque la marca no dice los lugares nuevos (issue 621).
  if (op.lugares === undefined) for (const e of enlaces()) if (e.f === 1) marcados.add(e.id);
  const faltan = (): boolean => enlaces().some((e) => e.cambia && !marcados.has(e.id) && !noSeDejan.has(e.id));
  const todos = (): boolean => enlaces().length > 0 && enlaces().every((e) => marcados.has(e.id));
  const listo = (async () => {
    const desde = ahora();
    for (let vuelta = 0; ; vuelta++) {
      await marcarLaCorona(sello, { ...op, marcados, noSeDejan, conCupo }).catch(() => undefined);
      if (!faltan() || !op.seguir()) break;
      const pausa = PAUSAS_DE_LA_CORONA_MS[Math.min(vuelta, PAUSAS_DE_LA_CORONA_MS.length - 1)] ?? 60_000;
      if (ahora() - desde + pausa > (conCupo.size ? CUPO_HASTA_MS : MARCAR_HASTA_MS)) break;
      await dormir(pausa);
      if (!op.seguir()) break;
    }
    if (op.seguir() && !todos()) console.warn(`[tinkazo] la sala marcó ${marcados.size} de ${enlaces().length} enlaces de espectador`);
  })();
  return { todos, listo };
}

/** El último lugar que la sala mandó a escribir, por sello: el seguimiento de uno anterior deja de probar. */
const ultimoLugar = new WeakMap<object, number>();

/**
 * Los premios de a uno (issue 627): la sala terminó el show del lugar `lugares` (Siguiente premio) y ya lo puso en su
 * resultado. Lo escribe en sus enlaces de espectador, con la marca de que ya coronó (`l` y `f` en `espectador-enlace.ts`),
 * y los celulares que miran lo muestran recién ahí. Como la corona, vuelve a probar con pausas que crecen; deja de
 * probar cuando la sala ya mandó escribir un lugar más nuevo, que lo incluye. Nunca lanza.
 */
export function seguirLosLugares(sello: ConClave, lugares: number, op: Omit<OpcionesDelSeguimiento, "seguir" | "lugares"> = {}): Seguimiento {
  ultimoLugar.set(sello, lugares);
  return seguirMarcando(sello, { ...op, lugares, seguir: () => ultimoLugar.get(sello) === lugares });
}
