import { CAMINO_DEL_COMPROBANTE } from "./camino-comprobante";
import type { Fase } from "./celular";
import type { Bilingue } from "./modelo";

/**
 * Lo que el celular guarda en lugar de la cuenta en una campaña de personas: quien se anota sin billetera no tiene cuenta que
 * recordar. Es solo una marca, no dice nada de nadie. La sala reconoce a la persona por la llave de este celular.
 */
export const SIN_CUENTA = "persona";

/**
 * Los datos del premio que recuerda el celular de una campaña de personas, para volver a armarlo en el idioma de quien mira
 * cuando la sala ya no esté. Van aparte del texto ya escrito (`premio`), que es lo único que lee una página anterior.
 */
export interface PremioRecordado {
  /** Quién lo da. */
  empresa: string;
  /** El premio entregado en mano, en los dos idiomas. Falta si el premio es un monto. */
  premioEnMano?: Bilingue;
  /** El monto del primer premio, en unidades, si no se entrega en mano. */
  monto?: string;
}

/** Lo que el celular recuerda de una campaña. Nunca el correo, el token ni el nombre. */
export interface MemoriaDeCampana {
  /** La cuenta de Stellar de quien se anotó, o `SIN_CUENTA` en una campaña de personas. */
  cuenta: string;
  fase: Fase;
  resultado: "gano" | "otra" | null;
  comprobante: string | null;
  guardado: number;
  /**
   * Solo en una campaña de personas: el premio y quién lo da, ya escrito (Auriculares de Casa Andina). Cuando la sala se borra, la
   * página no tiene la campaña de dónde leerlo, y quien ganó lo sigue viendo con su Ganaste. Las demás campañas no lo guardan.
   */
  premio?: string;
  /** Los datos para armar el premio en el idioma de quien mira. Si faltan o están mal formados, vale el texto de `premio`. */
  premioDatos?: PremioRecordado;
}

/** El almacenamiento de esta pestaña o el del navegador, o null si lo bloquea. */
export function leerAlmacen(cual: "localStorage" | "sessionStorage"): Storage | null {
  try {
    return window[cual];
  } catch {
    return null;
  }
}

/** Un solo pedido a la vez entre las pestañas de este celular, si el navegador tiene cómo. */
export const conCandado = (): { bloquear?: <T>(nombre: string, trabajo: () => Promise<T>) => Promise<T> } =>
  typeof navigator.locks?.request === "function" ? { bloquear: (nombre, trabajo) => navigator.locks.request(nombre, trabajo) } : {};

/** Si en este celular alguien volvió a entrar alguna vez a esa sala con su Google (`celular-prestado.ts`, que una prueba ata con esto). */
export function alguienVolvio(sala: string): boolean {
  try {
    return localStorage.getItem(`tinkazo.volvio.${sala}`) !== null;
  } catch {
    return false;
  }
}

export const VIDA_MEMORIA_MS = 7 * 24 * 3_600_000;
/**
 * En una campaña de personas el celular recuerda lo que vive la sala, que se borra a las 24 horas, y no más. Quien ganó un premio en dólares
 * lo recuerda los 7 días que ese premio la espera (issue 848): con él, el enlace para comprobar el sorteo, que la sala ya no tiene.
 */
export const VIDA_MEMORIA_PERSONA_MS = 24 * 3_600_000;
export const claveDeMemoria = (sala: string): string => `tinkazo.campana.${sala}`;

const FASES: readonly Fase[] = ["lista", "abierta", "cerrada", "sellada", "sorteada"];

/** Un monto como lo escribe la sala: dígitos, como los premios del archivo de la campaña. */
const ES_MONTO = /^\d{1,16}$/u;

/** El premio con datos es válido con la empresa y una sola forma de premio: en mano o un monto. */
function esPremioRecordado(valor: unknown): valor is PremioRecordado {
  if (typeof valor !== "object" || valor === null) return false;
  const p = valor as Record<string, unknown>;
  if (typeof p.empresa !== "string") return false;
  const enMano = p.premioEnMano;
  const monto = p.monto;
  const enManoBien = enMano === undefined
    || (typeof enMano === "object" && enMano !== null
      && typeof (enMano as Record<string, unknown>).es === "string"
      && typeof (enMano as Record<string, unknown>).en === "string");
  const montoBien = monto === undefined || (typeof monto === "string" && ES_MONTO.test(monto));
  return enManoBien && montoBien && (enMano !== undefined) !== (monto !== undefined);
}

function esMemoria(valor: unknown): valor is MemoriaDeCampana {
  if (typeof valor !== "object" || valor === null) return false;
  const m = valor as Record<string, unknown>;
  return typeof m.cuenta === "string"
    && (/^G[A-Z2-7]{55}$/u.test(m.cuenta) || m.cuenta === SIN_CUENTA)
    && typeof m.fase === "string"
    && FASES.includes(m.fase as Fase)
    && (m.resultado === "gano" || m.resultado === "otra" || m.resultado === null)
    && (typeof m.comprobante === "string" || m.comprobante === null)
    && typeof m.guardado === "number"
    && Number.isFinite(m.guardado)
    && (m.premio === undefined || (m.cuenta === SIN_CUENTA && typeof m.premio === "string"));
}

/** Lee solo recuerdos íntegros y vigentes. Un recuerdo vencido se borra para no revivir una sala vieja. */
export function leerMemoria(almacen: Storage | null, sala: string, ahora: number): MemoriaDeCampana | null {
  if (!almacen) return null;
  try {
    const crudo = almacen.getItem(claveDeMemoria(sala));
    if (crudo === null) return null;
    let valor: unknown;
    try {
      valor = JSON.parse(crudo);
    } catch {
      return null;
    }
    if (!esMemoria(valor)) return null;
    if (ahora - valor.guardado > (valor.cuenta === SIN_CUENTA && !(valor.resultado === "gano" && valor.premioDatos?.monto) ? VIDA_MEMORIA_PERSONA_MS : VIDA_MEMORIA_MS)) {
      almacen.removeItem(claveDeMemoria(sala));
      return null;
    }
    return {
      cuenta: valor.cuenta,
      fase: valor.fase,
      resultado: valor.resultado,
      // Lo escribió este navegador, quizás con una página de antes: solo se usa si lleva a la de comprobar. Lo demás del recuerdo vale igual.
      comprobante: CAMINO_DEL_COMPROBANTE.test(valor.comprobante ?? "") ? valor.comprobante : null,
      guardado: valor.guardado,
      ...(valor.premio !== undefined
        ? { premio: valor.premio, ...(esPremioRecordado(valor.premioDatos) ? { premioDatos: valor.premioDatos } : {}) }
        : {}),
    };
  } catch {
    return null;
  }
}

/**
 * Guarda una copia con los cinco campos permitidos, aunque quien llama tenga un objeto más amplio, y el premio solo en una
 * campaña de personas.
 */
export function guardarMemoria(almacen: Storage | null, sala: string, m: MemoriaDeCampana): void {
  if (!almacen) return;
  const recuerdo: MemoriaDeCampana = {
    cuenta: m.cuenta,
    fase: m.fase,
    resultado: m.resultado,
    comprobante: m.comprobante,
    guardado: m.guardado,
    ...(m.cuenta === SIN_CUENTA && m.premio !== undefined ? { premio: m.premio, premioDatos: m.premioDatos } : {}),
  };
  try {
    almacen.setItem(claveDeMemoria(sala), JSON.stringify(recuerdo));
  } catch {
    /* La pantalla sigue funcionando aunque el navegador bloquee el almacenamiento. */
  }
}

/** Olvida la campaña al cambiar de cuenta o al salir de Google. */
export function borrarMemoria(almacen: Storage | null, sala: string): void {
  if (!almacen) return;
  try {
    almacen.removeItem(claveDeMemoria(sala));
  } catch {
    /* No hay nada más que hacer si el navegador bloquea el almacenamiento. */
  }
}
