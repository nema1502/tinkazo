/**
 * La configuración de mostrar que uno es quien dice (`identidad/`), aparte de `leerConfig`: sin red ni objetos.
 *
 * `activa` es la única puerta de las rutas `/v1/identidad*`, y nace cerrada: solo `IDENTIDAD = "1"` exacto la abre, y solo con sus
 * secretos y el flujo bien escritos. Lo que falte se dice en `falta`, con nombres fijos y nunca un valor.
 *
 * `puedeBorrar` va aparte a propósito: apagar no olvida lo que Didit todavía tiene. Con la clave puesta, lo abierto se termina de cerrar
 * y los borrados pendientes se siguen pidiendo aunque las rutas ya no existan.
 *
 * Cada red usa lo suyo: la principal solo acepta revisiones de verdad (`live`) y la de prueba, solo de la parte de prueba de Didit
 * (`sandbox`). Una clave de prueba puesta por error en la red principal no confirma a nadie.
 */
export interface EnvIdentidad {
  /** Solo `1` prende las rutas. */
  IDENTIDAD?: string;
  /** La clave de la API de Didit. Secreto. */
  DIDIT_CLAVE?: string;
  /** El secreto con que Didit firma sus avisos (el del destino creado en su consola). Secreto. */
  DIDIT_AVISO_SECRETO?: string;
  /** El flujo publicado en Didit (un UUID): documento, persona viva y cara. */
  DIDIT_FLUJO?: string;
  /** El secreto con que el sitio firma el vale de la conexión IPv4 (`vale-ipv4.ts`). El mismo en los dos lados. Secreto. */
  IDENTIDAD_VALE_SECRETO?: string;
  /** Cuántas revisiones por mes, entre todas las personas. Vacía o mal escrita: 30. En `0` no se abre ninguna. */
  IDENTIDAD_TOPE_MES?: string;
  /** Para probarla con unas pocas personas antes de abrirla: sus cuentas (`G…`, `C…`) o cómo las llama el servicio, con comas. Vacía, para todas. */
  IDENTIDAD_SOLO?: string;
}

export interface ConfigIdentidad {
  activa: boolean;
  /** Si hay con qué pedirle a Didit que borre: vale también con las rutas apagadas. */
  puedeBorrar: boolean;
  /** Lo que falta para prender, con nombres fijos. Vacío si no se pidió prender. */
  falta: string[];
  clave: string;
  secretoAviso: string;
  /** Vacío si falta o es corto: ningún vale vale. */
  secretoVale: string;
  flujo: string;
  topeMes: number;
  /** Las únicas personas que la ven, o null si es para todas. Con algo escrito que no es de nadie, no la ve nadie. */
  solo: readonly string[] | null;
  /** De qué parte de Didit tiene que venir una revisión para valer en esta red. */
  ambiente: "live" | "sandbox";
}

export const TOPE_MES_POR_DEFECTO = 30;
/** Un cero de más no abre la canilla: por encima de esto, la variable se toma como mal escrita. */
export const TECHO_TOPE_MES = 1000;
const SECRETO_MINIMO = 16;
const FLUJO = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** Los frenos fijos, además del tope del mes. */
export const TOPES = Object.freeze({
  /** Revisiones que abre una persona en un día de Bolivia. */
  personaDia: 3,
  /** Los lugares del mes que gasta una persona. Borrar todo no los devuelve. */
  personaMes: 3,
  /** Las veces que le sale bien en un mes: la primera, y una más si borró su nombre y volvió. */
  bienMes: 2,
  /** Las que deja vencer en un día sin hacer nada: aparta un lugar que otra persona podía usar. */
  sinEmpezarDia: 2,
  /** Las que le salieron bien en un mes y no se pudieron terminar de confirmar, que no le cuentan entre sus lugares. */
  perdonadasMes: 2,
  /** Las conexiones distintas que se le anotan a una persona por revisión. Con un tope, probar muchas a ver si alguna es la de otro no sirve. */
  conexiones: 12,
  /** Las que salen de una misma conexión en un día: una sala entera comparte la suya. */
  conexionDia: 12,
  /** Las de todos en una hora. */
  totalHora: 15,
});

/** Las de todos en un día, según el tope del mes: así nadie lo gasta entero en una tarde, y quien opera llega a verlo. */
export const topeDelDia = (topeMes: number): number => Math.max(5, Math.ceil(topeMes / 4));

/**
 * Las que puede tener en curso una sola dirección a la vez: la mitad de las de un día, así una sola no deja sin lugar a los demás. La IPv4 y la
 * IPv6 de una casa son dos direcciones, y se cuentan juntas solo si el pedido trae el vale.
 */
export const enCursoPorConexion = (topeMes: number): number => Math.floor(topeDelDia(topeMes) / 2);

/** Las páginas a las que se vuelve en la red principal, y las únicas desde donde se pide. Las mismas van en los dominios permitidos de la consola de Didit. */
const SITIO_PUBLICADO: readonly string[] = Object.freeze(["https://tinkazo.app", "https://www.tinkazo.app"]);
/** Si a esa página se puede volver desde Didit. Las vistas previas y la corrida local, solo con la parte de prueba. */
export const vuelveA = (origen: string, ambiente: ConfigIdentidad["ambiente"]): boolean => ambiente === "sandbox" || SITIO_PUBLICADO.includes(origen);

export function leerIdentidad(env: EnvIdentidad & { RED?: string }): ConfigIdentidad {
  // Una variable escrita sin comillas llega como número: con `String` vale igual, y apagada no rompe nada.
  const de = (v: unknown): string => String(v ?? "").trim();
  const clave = de(env.DIDIT_CLAVE);
  const secretoAviso = de(env.DIDIT_AVISO_SECRETO);
  const vale = de(env.IDENTIDAD_VALE_SECRETO);
  const secretoVale = vale.length >= SECRETO_MINIMO ? vale : "";
  const flujo = de(env.DIDIT_FLUJO).toLowerCase();
  const tope = de(env.IDENTIDAD_TOPE_MES);
  const topeBien = /^\d{1,6}$/.test(tope) && Number(tope) <= TECHO_TOPE_MES;
  const pide = env.IDENTIDAD === "1";
  const claveBien = clave.length >= SECRETO_MINIMO;
  const falta: string[] = [];
  if (pide) {
    if (!claveBien) falta.push("didit-clave");
    if (secretoAviso.length < SECRETO_MINIMO) falta.push("didit-aviso-secreto");
    if (!FLUJO.test(flujo)) falta.push("didit-flujo");
    // Sin el vale, quien sale por IPv6 podría hacer todo bien y no confirmarse nunca. En la de prueba se puede correr sin él.
    if (env.RED === "mainnet" && !secretoVale) falta.push("identidad-vale-secreto");
  }
  return {
    activa: pide && falta.length === 0,
    puedeBorrar: claveBien,
    falta: pide && tope !== "" && !topeBien ? [...falta, "identidad-tope-mes"] : falta,
    clave,
    secretoAviso,
    secretoVale,
    flujo,
    topeMes: topeBien ? Number(tope) : TOPE_MES_POR_DEFECTO,
    solo: de(env.IDENTIDAD_SOLO) === "" ? null : de(env.IDENTIDAD_SOLO).split(",").map((x) => x.trim()).filter(Boolean),
    ambiente: env.RED === "mainnet" ? "live" : "sandbox",
  };
}
