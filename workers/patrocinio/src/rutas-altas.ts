/**
 * Las rutas de las altas del portero de mainnet: con la sesión de Pollar, qué acceso tiene la persona
 * (`POST /v1/alta/estado`) y el canje de un cupón (`POST /v1/alta/cupon`).
 *
 *   POST /v1/alta/estado   {}         200 {acceso, cuenta, abierta, pedido, sorteos:{quedan, proximoVence}, orden, fondeo, bienvenida}
 *        bienvenida: {estado:"lista"|"llena", sorteos} | null (null solo si ya lo recibió: con el regalo cerrado, llena).
 *        acceso es siempre el motivo guardado: el alta nacida por la bienvenida dice "admin", nunca "gratis".
 *        Solo con GRATIS_MES="1", también gratisMes: {mes:"AAAA-MM", faltaMs}, el mes del regalo con el reloj del portero
 *        y lo que falta hasta que el portero cambie de mes.
 *   POST /v1/alta/cupon    {cupon}    200 {ok, repetido, sorteosSumados, sorteos, sigue}
 *        400 forma   404 cupon-no-existe   410 cupon-vencido {vence} | cupon-anulado   409 cupon-usado | lote-usado
 *   POST /v1/alta/gratis   {}         200 {ok, repetido, sorteosSumados, sorteos, regalo:"dado"|"lleno"|"ya", sigue}
 *        activa la cuenta (si no tiene alta) y suma el regalo de bienvenida una vez por persona; si el regalo no entra, activa
 *        igual y contesta regalo "lleno"   409 cuenta-de-otro   503 altas-pausadas | bienvenida-llena (ni se pudo activar)
 *        Con un tope de cuentas nuevas por día (`ALTAS_GENERAL_DIA`, sin tope por defecto), pasado: 503 bienvenida-llena
 *        {detalle:"tope-dia", liberaEn}. Quien ya tenía su cuenta no lo gasta ni lo mira, y quien ganó en un evento pagado tampoco.
 *        El regalo deja su margen (`RESERVA_REGALO_CREDITOS`) por encima del piso. Activar deja solo el lugar de unas pocas
 *        altas de premio (`ALTAS_PREMIO_GUARDADAS` por `CREDITOS_POR_ALTA`: con `CREDITOS_POR_ALTA` en "0" no guarda ninguno),
 *        nunca más que ese margen: cuando el regalo frena, la cuenta se activa igual.
 *        Con `GRATIS_MES=1`, el regalo es una vez por persona y por mes de Bolivia (la primera vez `gratis:<persona>`, después
 *        `mes:<AAAA-MM>:<persona>`). Hay que pedirlo: no se renueva solo. El tope del mes (`GRATIS_MES_TOPE`, causa "mes")
 *        cuenta y frena solo las renovaciones: la primera vez sigue con sus frenos de siempre. La primera vez vale
 *        `BIENVENIDA_DIAS` días, como siempre; cada renovación, hasta el último instante de su mes. Pedida en las últimas
 *        24 horas del mes, la renovación es la del mes siguiente y vence al final de ese.
 *   POST /v1/alta/abrir    {}         200 {estado:"pedido"|"abierta"|"no-hace-falta"}   (fase 2, fondeo diferido)
 *        403 sin-acceso   409 sin-billetera   503 sin-creditos   429 espera {reintentarEn} (una vez por minuto)
 *   POST /v1/alta/orden    {producto} 200 {orden:{id, producto, usdc, sorteos, destino, nota, memoId, enlace, vence}}
 *        503 pago-apagado | venta-pausada | altas-pausadas | fuera-del-piloto   400 producto   409 ya-tiene-acceso
 *        Por unidad (con `sorteo` en `PRECIOS`): {producto:"sorteo", cantidad} con la cantidad de 1 a 50 de a 1, si no 400 forma.
 *        `/pago` de una orden por unidad sin completar suma `sorteosDados`, y `/precios` suma `unidad`.
 *   POST /v1/alta/pago     {orden}    200 {pagada:true, sorteos, sigue} | {pagada:false, recibido, total, minimo}
 *        400 forma   404 orden   410 orden-cerrada (cerrada para devolver o reemplazada; contesta después de leer)   502 red
 *   GET  /v1/alta/precios             200 {red, pago, alta:{usdc, sorteos, dias}, paquetes, recargoQr, bienvenida}, abierta y con
 *        caché de 5 minutos. bienvenida: los sorteos del regalo si está abierto, 0 si no
 *   GET  /v1/carga/cupo               200 {abierta}, abierta como /v1/patrocinio/cupo: si el sitio ofrece la carga con QR
 *   POST /v1/compra/cargar {producto, reemplazar?} 200 {permiso}: el aviso de carga, antes de crear la orden de carga
 *        409 orden-abierta {orden} (una orden viva sin el recargo: se reemplaza solo con reemplazar:true)
 *        409 cargando {permiso, reintentarEn} (otro aviso dio el sí hace menos de 3 minutos)
 *        409 tope-de-avisos {permiso} (ya dio el sí 3 veces en 7 días para esta compra); el resto, en cargar
 *   POST /v1/compra/anular {producto} 200 {anulada:true, repetido}: la persona suelta la reserva de su compra cargada
 *        (no el recargo), hasta 30 minutos desde el último aviso de carga y como mucho dos veces en 7 días
 *        404 sin-compra   409 plazo-vencido | compra-en-curso {permiso} | orden-con-pago | tope-de-anulaciones
 *        502 red   400 producto
 *   POST /v1/alta/premio   {sorteo, puesto, cuenta}   (solo con ALTAS_PREMIO=1: si no, 404 no-existe)
 *        200 {estado:"admitida", repetido} | {estado:"ya-tiene-acceso"} | {estado:"no-hace-falta"}: quien organiza deja entrar, sin
 *        cupón ni sorteos, a la cuenta que salió en un puesto de su sorteo, para que se active y reciba su premio
 *        400 forma {detalle} | puesto   403 sin-acceso | sorteo-ajeno | no-es-nuestro   409 sin-sortear | puesto-usado | cuenta-de-otro
 *        429 cupo {que, liberaEn}   502 red   503 apagado {detalle} | altas-pausadas
 *        Con ALTAS_PREMIO_SOLO_EMPRESA=1, también 429 cupo {que:"evento"} (ya se dieron todas las cuentas de sus eventos pagados), con
 *        {detalle:"sin-evento"} si no hay un evento pagado detrás del sorteo
 *        Comunes: 401 sesion   403 otra-app   502 pollar   503 apagado   429 intentos {reintentarEn}
 *
 * El orden es siempre el mismo: primero todo lo que espera (la sesión con Pollar, la huella del código, la billetera,
 * la red) y después se escribe todo de una vez, sin ningún `await` en el medio: el objeto atiende de a uno mientras no
 * haya un `await`, así que dos pedidos a la vez no se pisan. La persona es el `userId` que dio Pollar, nunca lo que
 * diga el navegador.
 *
 * El piso de créditos: un canje nuevo y una orden nueva pasan solo si los créditos de Pollar, menos lo que suman, no
 * quedan por debajo del piso (`piso`: lo prometido a `CREDITOS_POR_SORTEO` y `CREDITOS_POR_ALTA` más la base de 300, y
 * con las dos en "0", como en mainnet, solo la base) más lo reservado por las compras con QR cargadas (y, para la orden,
 * `RESERVA_CARGA_CREDITOS`). Si no, `503 altas-pausadas` sin gastar el cupón. Lo ya canjeado nunca se frena: el canje
 * repetido, el estado y el sello no miran el piso.
 *
 * Solo en mainnet con `ALTAS=1`: en testnet las rutas no existen (`atenderAlta` devuelve null) y con `ALTAS=0` dan
 * `503 apagado`. La bitácora nunca lleva el token, el id de la persona, el código ni la cuenta.
 */
import { StrKey } from "@stellar/stellar-sdk/base";
import type { PedidoDeOrganizadora } from "./acceso-organizadora";
import { PISO_BASE } from "./apartado";
import { type Altas, type CausaRegalo, type CorreoDelRegalo, huella, normalizar, SECRETO_MINIMO } from "./altas";
import type { AltasPagadas } from "./altas-pagadas";
import { type AltasPorPremio, type PedidoDeAltaPorPremio, cercaDelTope } from "./altas-premio";
import {
  AJUSTE_VENTA_PAUSADA,
  type Cobros,
  type FilaOrden,
  type LectorDeCobros,
  VIDA_PARA_PAGAR_MS,
  enlaceDePago,
  estaCerrada,
  memoIdDe,
  normalizarOrden,
  notaDe,
  productoPorUnidad,
  puedeHonrarse,
  usdcTexto,
} from "./cobros";
import { AVISOS_POR_COMPRA, COMPRAS_POR_PERSONA_DIA, type ComprasQr, FIRMAS_POR_COMPRA, type FilaCompra } from "./compras";
import {
  AJUSTE_ALTAS_GENERAL_DIA,
  AJUSTE_BIENVENIDA_CERRADA,
  AJUSTE_GRATIS_MES_TOPE,
  AJUSTE_PAUSA,
  AJUSTE_RESERVA_REGALO,
  AJUSTES_BIENVENIDA_TOPE,
  type Config,
  DIA_MS,
  type Producto,
  TECHO_ALTAS_PREMIO_DIA,
  TECHO_BIENVENIDA_TOPE,
  TECHO_GRATIS_MES_TOPE,
  TECHO_RESERVA_REGALO,
  UNIDAD_MAXIMO,
  UNIDAD_MINIMO,
  UNIDAD_PASO,
  grupoDeIp,
  mesDelGratis,
  segunSusTablas,
  loQueSeVende,
  unidadDe,
} from "./config";
import { type Cupos, type FilaAlta, GANADORES_POR_SORTEO, type Quedan } from "./cupos";
import { largoDeclarado, leerCuerpoConTope } from "./cuerpo";
import { EVENTO_MS, TANDAS_CON_LLAVE, TANDAS_SIN_LLAVE } from "./eventos";
import type { Ganadoras } from "./ganadoras";
import { cors, json, origenPermitido } from "./http";
import { PUESTO_MAXIMO } from "./pagos-lista";
import { pagosPrendidos } from "./pagos-servicio";
import { AJUSTE_ALTAS_PREMIO_DIA, AJUSTES_DE_PAUSA, type UsoDePagos, topeEnCaliente } from "./pagos-uso";
import { type Creditos, ESPERA_CREDITOS_MS, type MemoriaCreditos, type Pollar, type Sesion, correoQueReconoce, formaDeToken, sesionPruebaElCorreo } from "./pollar";
import { type ClaseDeFicha, TurnoDeFichas } from "./fichas-proveedor";
import { type PorIp, cupoPorHora } from "./por-ip";
import { ErrorDeRed, type Red } from "./red";
import type { Respuesta } from "./servicio";
import { type SorteoEnRed, leerNumeroDeSorteo } from "./sorteadora";
import { FIRMAS_SIN_EXPLICAR_MAX, contarFirmas, patrocinioEsperado } from "./vigilancia";
import { VENTANA_CUENTAS_MINUTOS } from "./lectura-cuentas";
import type { DependenciasDeComprado } from "./llave/comprado";
import { ES_PERSONA_DE_LA_LLAVE } from "./llave/mismo-correo";
import { limitesDeTitular, llaveEnPausa } from "./llave/topes-llave";
import type { QuienCompra } from "./qr-banco/qr-banco";
import { desdeDonde, formasDePagar } from "./qr-pack/formas";
import type { OfertaDePacks } from "./qr-pack/venta";

/** Códigos fallidos por persona y por hora. Pasado esto, 429 hasta que pase la hora. */
export const FALLIDOS_POR_USUARIO_HORA = 5;
/**
 * Con la llave de quien organiza prendida: cuánto se recuerda lo que se supo del correo de una persona para su primer regalo
 * (su huella, o que no tiene correo; nunca el correo), así quien vuelve a pedir el regalo no hace pedir otra ficha.
 */
export const MEMORIA_CORREO_REGALO_MS = 5 * 60_000;
/**
 * Cuánto se recuerda que el correo de una persona ya tuvo su regalo por otro camino (la llave, u otra persona del proveedor): es
 * para siempre, así que ni se vuelve a pedir su ficha ni `/v1/alta/estado` se lo vuelve a ofrecer mientras se recuerde.
 */
export const MEMORIA_OTRO_CAMINO_MS = 24 * 3_600_000;
/** Cuántas personas recuerda esa memoria como mucho: pasado esto, olvida la más vieja. */
export const MAX_CORREOS_REGALO = 2_000;

/** Guarda `valor` al final de `mapa` (lo más nuevo); si ya tiene `max`, antes saca lo más viejo (lo primero que entró). */
export function recordarConTope<K, V>(mapa: Map<K, V>, clave: K, valor: V, max: number): void {
  mapa.delete(clave);
  while (mapa.size >= max) {
    const masVieja = mapa.keys().next();
    if (masVieja.done) break;
    mapa.delete(masVieja.value);
  }
  mapa.set(clave, valor);
}
/**
 * Códigos fallidos por dirección y por hora (en un evento casi todos salen por la misma). Los suma solo un código que no
 * vale en `/v1/alta/cupon`, y frena solo el canje: `/v1/alta/estado` no adivina nada y nunca se traba por dirección.
 */
export const FALLIDOS_POR_IP_HORA = 200;
/**
 * Tokens con forma de token que Pollar rechazó (inventados, vencidos o de la app de Prueba), por dirección y por hora.
 * Pasado esto, a un token nuevo de esa dirección ya no se le pregunta a Pollar. Nunca frena a una sesión que Pollar ya
 * dio por buena (`Pollar.conocida`). Lo que no tiene forma de token, o falta, no cuenta: ni llega a Pollar.
 */
export const TOKENS_NUEVOS_POR_IP_HORA = 200;
/** Cuántos usuarios recuerda la puerta con su correo ya marcado como probado (solo en memoria: se escribe una vez por base). */
export const CORREOS_PROBADOS_MAX = 10_000;
/**
 * Cuántos valores distintos de la vía de la sesión cuenta la puerta (`viasDeLaSesion`). Los que llegan después suman juntos en
 * `VIA_DE_MAS`: el valor lo escribe el proveedor y la cuenta tiene que quedar chica.
 */
export const VIAS_DE_LA_SESION_MAX = 16;
/** Donde suman los valores de la vía que pasan de `VIAS_DE_LA_SESION_MAX`. `sanearVia` nunca da un valor que empiece con `~`. */
export const VIA_DE_MAS = "~otras";
/**
 * Pedidos a `/v1/alta/*` por dirección y por hora, en la puerta del Worker (en memoria de cada nodo). Es para una sala
 * entera junta, que sale por la misma wifi: con el regalo, cada persona que entra pregunta el estado varias veces, activa y
 * sella. El freno de lo que se adivina son los topes de intentos, no este.
 */
export const ALTAS_POR_IP_HORA = 20_000;
export { PISO_BASE };
/**
 * Las altas de premio que activar sin cupón deja libres encima del piso: el piso no cuenta las que quien organiza todavía
 * no nombró. Es un lugar chico y fijo, nunca el margen entero del regalo, así una sala que activa sin regalo no se queda
 * afuera a las pocas personas. Se cuenta a `CREDITOS_POR_ALTA` cada una: con `CREDITOS_POR_ALTA` en "0" no guarda nada.
 */
export const ALTAS_PREMIO_GUARDADAS = 10;
/** Los premios en dólares que lleva un evento de empresa, como mucho: con ellos se mira si cabe otro antes de cobrarlo. */
export const PREMIOS_POR_EVENTO = 8;
/** El ajuste con el que se pausan las altas a mano (`"1"`): vive en `config.ts`, con los del regalo. */
export { AJUSTE_PAUSA };
/** El ajuste donde vive el último saldo de créditos leído, para que sobreviva a un reinicio del objeto. */
export const AJUSTE_CREDITOS = "creditos_ultimo";
/** Cada cuánto se le puede pedir a Pollar que abra la cuenta de una misma persona (`/v1/alta/abrir`). */
export const ESPERA_ABRIR_MS = 60_000;
/**
 * Las altas por la bolsa (#570, `altaPorLaBolsa`) que nacen en 24 horas, como mucho: cada una puede pedir abrir una cuenta. Las
 * que no entran esperan al día siguiente, y mientras tanto la persona sella con la llave.
 */
export const TECHO_ALTAS_BOLSA_DIA = 50;
/** La ventana de la vigilancia de firmas: las últimas 24 horas. */
const VENTANA_FIRMAS_MS = 86_400_000;
/**
 * Las respuestas del alta de quien ganó que dicen algo de una cuenta sin dar ningún alta (`ya-tiene-acceso` y `no-hace-falta`),
 * por sorteo y en 24 horas, además de una por cada ganador del sorteo: quien organiza nombra a cada ganador una vez y le sobran
 * estas para corregir un error. Sin este tope, con un solo sorteo suyo sorteado por el portero, una cuenta del libro preguntaría
 * por cualquier cuenta G, sin fin, si usa Tinkazo o si existe en la red, y cada pregunta gastaría lecturas de la red.
 */
export const CONSULTAS_PREMIO_DE_MAS = 10;
/** Desde cuántos sorteos anotados en memoria se limpian los que ya pasaron su ventana. */
const LIMPIAR_CONSULTAS_DESDE = 5000;

/** Por qué se pausó algo nuevo: el piso, Pollar sin responder (sin un saldo reciente) o a mano. */
export type MotivoPausa = "piso" | "creditos" | "a-mano";

/** El último saldo leído, guardado en los ajustes del objeto (`creditos_ultimo`). Lo que no se entiende no es un saldo. */
export function memoriaEnAjustes(cupos: Pick<Cupos, "ajuste" | "fijarAjuste">): MemoriaCreditos {
  return {
    leer() {
      try {
        const o = JSON.parse(cupos.ajuste(AJUSTE_CREDITOS) ?? "null") as { valor?: unknown; ms?: unknown } | null;
        return o && typeof o.valor === "number" && Number.isFinite(o.valor) && typeof o.ms === "number" && Number.isFinite(o.ms) ? { valor: o.valor, ms: o.ms } : null;
      } catch {
        return null;
      }
    },
    guardar(valor, ms) {
      cupos.fijarAjuste(AJUSTE_CREDITOS, JSON.stringify({ valor, ms }), ms);
    },
  };
}

/** Lo más que se acepta de cuerpo: `{"cupon":"…"}` pesa menos de 100 bytes. */
const MAX_CUERPO = 2 * 1024;
const HORA_MS = 3_600_000;

type Registrar = (evento: string, datos?: Record<string, string | number>) => void;
const r = (estado: number, cuerpo: Record<string, unknown>): Respuesta => ({ estado, cuerpo });

/** Fallidos por clave en una ventana de una hora desde el primero, en memoria del objeto. */
export class Intentos {
  private readonly cuentas = new Map<string, { n: number; vence: number }>();
  constructor(
    private readonly tope: number,
    private readonly reloj: () => number,
  ) {}

  /** Hasta cuándo está trabada la clave (ms), o null si puede seguir. */
  trabado(clave: string): number | null {
    const f = this.cuentas.get(clave);
    return f && f.vence > this.reloj() && f.n >= this.tope ? f.vence : null;
  }

  fallo(clave: string): void {
    const ahora = this.reloj();
    const f = this.cuentas.get(clave);
    if (f && f.vence > ahora) {
      f.n += 1;
      return;
    }
    if (this.cuentas.size > 5000) for (const [k, v] of this.cuentas) if (v.vence <= ahora) this.cuentas.delete(k);
    this.cuentas.set(clave, { n: 1, vence: ahora + HORA_MS });
  }
}

/** Lo que llega del Worker al objeto: el token (de la cabecera), la dirección y el cuerpo ya leído. */
export interface PedidoAlta {
  token: string | null;
  ip: string;
  cuerpo: unknown;
}

export type AccionAlta = "estado" | "cupon" | "abrir" | "premio" | "gratis";

/**
 * Lo que dice `/v1/alta/estado` del regalo de bienvenida cuando todavía no lo recibió y está abierto. `renovacion`, solo con el
 * gratis por mes y en `true`: la persona ya recibió su primer regalo y estos son los de un mes siguiente. Así el sitio no le
 * dice que nunca tuvo sorteos. Sin el campo, la primera vez (como el servicio de antes).
 */
export interface VistaBienvenida {
  estado: "lista" | "llena";
  sorteos: number;
  renovacion?: true;
}

/**
 * Un freno del regalo que se mueve en caliente: el ajuste si es un número de 1 hasta el techo y, si no (sin poner, `0` o mal
 * escrito), el de la variable. null es sin tope.
 */
export function frenoEnCaliente(ajuste: string | undefined, deLaVariable: number | null): number | null {
  if (ajuste === undefined || !/^\d{1,12}$/.test(ajuste)) return deLaVariable;
  const n = Number(ajuste);
  return n >= 1 && n <= TECHO_BIENVENIDA_TOPE ? n : deLaVariable;
}
/** Las rutas del pago (`/v1/alta/orden` y `/v1/alta/pago`): van aparte para que lo de los cupones no cambie. */
export type AccionPago = "orden" | "pago";

/** Lo que el canje no deja pasar porque alguien probó un código: cuenta como fallido. */
const FALLIDOS = new Set(["cupon-no-existe", "cupon-vencido", "cupon-anulado", "cupon-usado", "lote-usado"]);
const ESTADO_DEL_ERROR: Record<string, number> = {
  "cupon-no-existe": 404,
  "cupon-vencido": 410,
  "cupon-anulado": 410,
  "cupon-usado": 409,
  "lote-usado": 409,
  "cuenta-de-otro": 409,
  "altas-pausadas": 503,
  "bienvenida-llena": 503,
};

export interface DependenciasAltas {
  cfg: Config;
  cupos: Cupos;
  altas: Altas;
  /** Null si falta la llave de Pollar o la app: entonces las rutas dan `503 apagado`. */
  pollar: Pollar | null;
  /** `CUPON_SECRETO`. Sin él (o con menos de 32 caracteres) no hay huella y las rutas dan `503 apagado`. */
  cuponSecreto: string | null;
  /** Para saber si la cuenta ya existe en la red (se activó). */
  red: Pick<Red, "leerCuenta">;
  reloj?: () => number;
  registrar?: Registrar;
  /** Las órdenes y los pagos. Sin esto (o sin `CUENTA_COBROS`), `/orden` y `/pago` dan `503 pago-apagado`. */
  cobros?: Cobros | null;
  /** Quien lee los pagos en Horizon. */
  lector?: LectorDeCobros | null;
  /** La compra con QR: los permisos, la reserva y la lista del piloto. Sin esto, `/v1/compra/*` da `503 compras-cerradas`. */
  compras?: ComprasQr | null;
  /**
   * Lo que guardan los pagos de premios y retiros: las firmas que explican (`firmasPagos` de la vigilancia) y si sus tablas están
   * (`tablas-pagos` en `faltaAltas`). Sin esto, la vigilancia es la de siempre.
   */
  pagos?: Pick<UsoDePagos, "disponible" | "firmas"> | null;
  /**
   * Lo que guarda el alta de quien ganó (`POST /v1/alta/premio`) y si su tabla está (`tablas-alta-premio` en `faltaAltas`). Sin esto,
   * la ruta da `503 apagado`.
   */
  altasPremio?: AltasPorPremio | null;
  /** El evento pagado detrás de cada cuenta de premio. Con `ALTAS_PREMIO_SOLO_EMPRESA` prendida y sin esto (o sin su tabla), 503. */
  altasPagadas?: AltasPagadas | null;
  /** Quién ganó en un evento pagado, según la sala (`ganadoras.ts`). Sin esto, la puerta general es la de siempre para todos. */
  ganadoras?: Pick<Ganadoras, "gano"> | null;
  /** Lee un sorteo de la red con la cuenta de quien organiza como origen. Sin esto, el alta de quien ganó da `503 apagado`. */
  leerSorteo?: (origen: string, id: bigint) => Promise<SorteoEnRed | null>;
  /** La cuenta que paga las comisiones: no puede ser la de quien ganó. Las otras dos del portero salen de `cfg`. */
  cuentaPatrocinadora?: string | null;
  /**
   * Se llama cuando `/v1/alta/gratis` acaba de dar el regalo (`dado`), para que el objeto pida su alarma para el correo de
   * bienvenida. Solo existe con el correo prendido. No cambia la respuesta y lo que lance se ataja: nunca frena la activación.
   */
  alRegalar?: () => void;
  /**
   * Se llama cada vez que `/v1/alta/orden` devuelve una orden, para que el objeto pida la alarma que lee los pagos sola. Solo
   * existe con la venta por unidad. No cambia la respuesta y lo que lance se ataja.
   */
  alCrearOrden?: () => void;
  /**
   * La huella del correo de una persona (`llave/personas.ts`, con `CORREO_SECRETO_V1`), para que el regalo sea uno por correo
   * entre este camino y el de la llave. Solo existe con la llave prendida y sus tablas: sin esto, `/v1/alta/gratis` es la de
   * siempre y ni pide la ficha.
   */
  huellaDeCorreo?: (correo: string) => Promise<string | null>;
  /** El turno de las fichas del proveedor, compartido con el relleno y el conciliador de las huellas. Sin esto, uno propio. */
  turnoDeFichas?: TurnoDeFichas;
  /**
   * Se llama cada vez que `/v1/alta/gratis` da un regalo pendiente de conciliar (con la llave prendida, sin la ficha leída), para
   * que el objeto pida la alarma del conciliador de fondo. No cambia la respuesta y lo que lance se ataja.
   */
  alPendiente?: () => void;
}

/** Las rutas de la compra con QR (`/v1/compra/empezar`, `/v1/compra/cargar` y `/v1/compra/anular`). */
export type AccionCompra = "empezar" | "cargar" | "anular";

/** El cuerpo de `POST /v1/alta/premio` ya leído, o qué campo no tiene la forma. */
type PedidoDePremio =
  | { ok: true; id: bigint; sorteo: string; puesto: number; cuenta: string }
  | { ok: false; detalle: "sorteo" | "puesto" | "cuenta" };

/**
 * Lee `{sorteo, puesto, cuenta}`: el número del sorteo como lo manda el sitio (entero positivo de 64 bits, en decimal), el puesto
 * (un entero de 0 a `PUESTO_MAXIMO`) y la cuenta de quien ganó (una G válida, nunca una M). Lo que no tiene la forma dice cuál es.
 */
function leerPedidoDePremio(cuerpo: unknown): PedidoDePremio {
  const o = cuerpo && typeof cuerpo === "object" ? (cuerpo as Record<string, unknown>) : {};
  const id = leerNumeroDeSorteo(o.sorteo);
  if (id === null) return { ok: false, detalle: "sorteo" };
  const puesto = o.puesto;
  if (typeof puesto !== "number" || !Number.isInteger(puesto) || puesto < 0 || puesto > PUESTO_MAXIMO) return { ok: false, detalle: "puesto" };
  const cuenta = o.cuenta;
  if (typeof cuenta !== "string" || !StrKey.isValidEd25519PublicKey(cuenta)) return { ok: false, detalle: "cuenta" };
  return { ok: true, id, sorteo: String(id), puesto, cuenta };
}

/**
 * Cuánto tiene la persona para anular su compra desde que avisó la carga: lo que tarda en fallar la orden de carga
 * después del aviso, con margen. Pasado esto, la anula solo administración.
 */
export const ANULAR_COMPRA_MS = 30 * 60_000;
/**
 * Entre dos avisos de carga de la misma compra: a menos de esto del último que dio el sí, otro aviso da `409 cargando`.
 * Así dos equipos de la misma persona (o dos pestañas sin un candado en común) no crean dos órdenes de carga con dos QR.
 */
export const AVISO_ESPERA_MS = 3 * 60_000;
/** Los productos que puede nombrar `/v1/compra/anular`, se vendan hoy o no. */
const PRODUCTOS_DE_COMPRA: ReadonlySet<string> = new Set(["alta", "p10", "p50"]);
/** Lo que se compra con QR: los paquetes fijos. El producto por unidad se paga solo en USDC, con su cantidad. */
const deCompraQr = (p: Producto): boolean => p.id !== "sorteo";

/** Por qué no se da (o no sigue) una compra con QR. */
export type MotivoCompra = "compras-cerradas" | "fondeo-diferido" | "fuera-del-piloto" | "tope-del-dia" | "sin-lugar" | "ya-tiene-acceso" | "compra-en-curso" | "producto";

const ESTADO_DE_COMPRA: Record<MotivoCompra, number> = {
  "compras-cerradas": 503,
  "fondeo-diferido": 503,
  "fuera-del-piloto": 503,
  "tope-del-dia": 503,
  "sin-lugar": 503,
  "ya-tiene-acceso": 409,
  "compra-en-curso": 409,
  producto: 400,
};

/** Qué haría el permiso de empezar, sin escribir nada: devolver el abierto, renovar uno cargado o dar uno nuevo. */
type EvaluacionCompra =
  | { ok: true; accion: "devolver"; compra: FilaCompra }
  | { ok: true; accion: "renovar"; compra: FilaCompra; reserva: number }
  | { ok: true; accion: "dar"; reserva: number; recargo: number; primera: boolean; nueva: boolean; cerrar: FilaCompra | null }
  | { ok: false; motivo: MotivoCompra; compra?: FilaCompra };

export class PuertaAltas {
  private readonly reloj: () => number;
  private readonly registrar: Registrar;
  private readonly porUsuario: Intentos;
  /** Códigos fallidos por dirección: frenan solo el canje. */
  private readonly codigosPorIp: Intentos;
  /** Tokens nuevos que Pollar rechazó, por dirección: deciden solo si se le pregunta a Pollar por otro token nuevo. */
  private readonly tokensPorIp: Intentos;
  /** Cuándo se le pidió a Pollar abrir la cuenta de cada alta, para hacerlo como mucho una vez por minuto. */
  private readonly aperturas = new Map<string, number>();
  /**
   * Por sorteo (`contrato:número`), cuántas respuestas del alta de quien ganó dijeron algo de una cuenta sin darle un alta, y desde
   * cuándo cuenta la ventana de 24 horas. Vive en la memoria del objeto: un reinicio la vacía, y el tope vuelve a empezar.
   */
  private readonly consultasPorSorteo = new Map<string, { desde: number; n: number; negadas: Set<string> }>();
  /**
   * Los regalos de bienvenida dados por conexión (grupo de la dirección) en 24 horas desde el primero, para su freno de
   * emergencia. En la memoria del objeto: un reinicio la vacía. Solo cuenta si ese freno está puesto.
   */
  private readonly regalosPorConexion = new Map<string, { desde: number; n: number }>();
  /** Las causas por las que el regalo ya no pasó hoy (UTC), para anotarlo una sola vez por día y por causa. */
  private readonly regaloLlenoAnotado = new Set<string>();
  /**
   * Con la llave prendida, lo que se supo hace poco del correo de cada persona para su primer regalo (`MEMORIA_CORREO_REGALO_MS`):
   * su huella o que no tiene correo, nunca el correo. En el orden en que se supo: lo más viejo sale primero.
   */
  private readonly correosDelRegalo = new Map<string, { hasta: number; correo: CorreoDelRegalo }>();
  /** Lo del correo de cada persona que se está leyendo ahora (ficha y huella): se comparte hasta que queda en la memoria. */
  private readonly correosEnVuelo = new Map<string, Promise<CorreoDelRegalo>>();
  /**
   * Los usuarios a los que esta instancia ya les marcó el correo probado: se escribe una sola vez en la base y los pedidos
   * siguientes no vuelven a tocar SQLite. Con tope, se olvida lo más viejo primero.
   */
  private readonly correosProbados = new Set<string>();
  /**
   * Por vía saneada (`sanearVia`), cuántas sesiones del proveedor vio esta instancia en `/v1/alta/*`. Solo las de `google` y `email`
   * marcan el correo comprobado: si el proveedor escribe otra cosa con Google, esto es lo que lo muestra en `/estado`
   * (`viasDeLaSesion`). Sin datos de personas. En memoria: un reinicio la vacía.
   */
  private readonly viasDeLaSesion = new Map<string, number>();
  /**
   * El turno de las fichas del proveedor (`fichas-proveedor.ts`): la ficha en vuelo de cada persona, el tope de fichas en vuelo
   * y la pausa tras una que el proveedor no pudo dar. El objeto lo comparte con el relleno de las huellas.
   */
  private readonly turnoDeFichas: TurnoDeFichas;

  constructor(private readonly d: DependenciasAltas) {
    this.reloj = d.reloj ?? (() => Date.now());
    this.turnoDeFichas = d.turnoDeFichas ?? new TurnoDeFichas(this.reloj);
    this.registrar = d.registrar ?? (() => {});
    this.porUsuario = new Intentos(FALLIDOS_POR_USUARIO_HORA, this.reloj);
    this.codigosPorIp = new Intentos(FALLIDOS_POR_IP_HORA, this.reloj);
    this.tokensPorIp = new Intentos(TOKENS_NUEVOS_POR_IP_HORA, this.reloj);
  }

  /** null si se puede atender; si no, el 503 que corresponde. */
  private apagado(): Respuesta | null {
    const { cfg, pollar, cuponSecreto } = this.d;
    if (cfg.red !== "mainnet" || !cfg.altas) return r(503, { motivo: "apagado" });
    if (!pollar || !cfg.pollarAppId || !cfg.pollarFondeo || !cuponSecreto || cuponSecreto.length < SECRETO_MINIMO) return r(503, { motivo: "apagado", detalle: "config" });
    return null;
  }

  /**
   * La sesión de la persona, preguntada a Pollar.
   *
   * - Sin token, o con algo que no tiene forma de token: `401 sesion` sin preguntar ni contar nada. No le cuesta nada a
   *   nadie y no adivina nada, así que no puede trabar una dirección.
   * - Una sesión que Pollar ya dio por buena (`conocida`) nunca se traba por dirección: en un evento todos salen por la misma.
   * - Un token nuevo que Pollar rechaza suma en `tokensPorIp`; pasado su tope, a otro token nuevo de esa dirección ya no
   *   se le pregunta (`429 intentos`) hasta que pase la hora.
   */
  private async sesion(token: string | null, ip: string): Promise<{ ok: true; s: Extract<Sesion, { ok: true }> } | { ok: false; r: Respuesta }> {
    if (!formaDeToken(token, this.reloj())) return { ok: false, r: r(401, { motivo: "sesion" }) };
    const pollar = this.d.pollar as Pollar;
    const grupo = grupoDeIp(ip);
    const conocida = await pollar.conocida(token);
    if (!conocida) {
      const trabada = this.tokensPorIp.trabado(grupo);
      if (trabada !== null) return { ok: false, r: r(429, { motivo: "intentos", reintentarEn: trabada }) };
    }
    const s = await pollar.verificar(token);
    // Ni `cuenta:` (las altas a mano) ni `v1:` (las personas de la llave): un usuario del proveedor nunca es uno de esos.
    if (s.ok && !s.usuario.startsWith("cuenta:") && !s.usuario.startsWith("v1:")) {
      // Si entró por una vía que comprueba el correo, su cuenta se une sola al entrar la persona con el Google de Tinkazo.
      const prueba = sesionPruebaElCorreo(s);
      if (prueba) this.recordarCorreoProbado(s.usuario);
      this.contarVia(s.via === "google" ? "google" : (s.viaCruda ?? "sin-campo"), prueba);
      return { ok: true, s };
    }
    if (s.ok || s.motivo === "pollar") return { ok: false, r: r(502, { motivo: "pollar" }) };
    if (!conocida) this.tokensPorIp.fallo(grupo);
    return { ok: false, r: s.motivo === "otra-app" ? r(403, { motivo: "otra-app" }) : r(401, { motivo: "sesion" }) };
  }

  /**
   * Cuenta la vía de una sesión del proveedor en `viasDeLaSesion`. Si no comprueba el correo, la primera vez de cada valor queda una
   * línea `via-sin-marca` con el valor saneado: esa cuenta no se une sola por su sesión (le quedan el relleno y las dos sesiones).
   */
  private contarVia(valor: string, prueba: boolean): void {
    const clave = this.viasDeLaSesion.has(valor) || this.viasDeLaSesion.size < VIAS_DE_LA_SESION_MAX ? valor : VIA_DE_MAS;
    const antes = this.viasDeLaSesion.get(clave) ?? 0;
    this.viasDeLaSesion.set(clave, antes + 1);
    if (antes === 0 && !prueba) this.registrar("via-sin-marca", { valor: clave });
  }

  /**
   * Marca el correo probado una sola vez por usuario en esta instancia y avisa a las altas. Solo lo recuerda si la marca quedó
   * escrita: si falló, el próximo pedido de esa cuenta lo vuelve a intentar.
   */
  private recordarCorreoProbado(usuario: string): void {
    if (this.correosProbados.has(usuario)) return;
    if (!this.d.altas.marcarCorreoProbado(usuario, this.reloj())) return;
    this.correosProbados.add(usuario);
    if (this.correosProbados.size <= CORREOS_PROBADOS_MAX) return;
    const masViejo = this.correosProbados.values().next();
    if (!masViejo.done) this.correosProbados.delete(masViejo.value);
  }

  /**
   * La cuenta de Stellar de la persona: la que ya tiene atada su alta, la que trae el verify o, si no, la de su fila en
   * `users`. `ok: false` si Pollar no contesta o no se puede saber sin dudas (no se ata nada a ciegas).
   */
  private async cuentaDe(s: Extract<Sesion, { ok: true }>, alta: FilaAlta | null): Promise<{ ok: true; cuenta: string | null } | { ok: false }> {
    if (alta?.cuenta) return { ok: true, cuenta: alta.cuenta };
    if (s.cuenta) return { ok: true, cuenta: s.cuenta };
    return (this.d.pollar as Pollar).billeteraDe(s.usuario);
  }

  /**
   * El alta ya tiene su cuenta atada y Pollar dice, en esta sesión, que la billetera de la persona es otra: el acceso no
   * le sirve a esta cuenta (el sitio sella, activa y pregunta el cupo con la de la sesión). `409 cuenta-de-otro`, sin
   * escribir nada; se revisa a mano. Sin la billetera en el verify, vale la atada, como siempre. La usan `/estado` y
   * `/cupon`: un canje que contestara por la atada le diría al sitio que active una cuenta que no está en el libro.
   */
  private cuentaDeOtro(s: Extract<Sesion, { ok: true }>): Respuesta | null {
    const atada = this.d.cupos.altaDe(s.usuario)?.cuenta ?? null;
    if (!atada || !s.cuenta || s.cuenta === atada) return null;
    this.registrar("error-alta", { motivo: "cuenta-de-otro" });
    return r(409, { motivo: "cuenta-de-otro" });
  }

  /** Si la cuenta ya existe en la red. Si la red no contesta, se toma como que no: lo peor es pedir una activación de más. */
  private async abierta(cuenta: string | null, alta: FilaAlta | null): Promise<boolean> {
    if (!cuenta) return false;
    if (alta?.estado === "abierta") return true;
    try {
      return (await this.d.red.leerCuenta(cuenta)) !== null;
    } catch {
      return false;
    }
  }

  /** El alta que le da acceso: la suya o, si administración admitió su cuenta a mano, esa. */
  private altaQueVale(usuario: string, cuenta: string | null): FilaAlta | null {
    const suya = this.d.cupos.altaDe(usuario);
    if (suya) return suya;
    return cuenta ? this.d.cupos.altaDe(`cuenta:${cuenta}`) : null;
  }

  private sorteos(usuario: string, cuenta: string | null, ahora: number): { quedan: number; proximoVence: Quedan["proximoVence"] } {
    const enElLibro = cuenta && this.d.cupos.estaEnElLibro(cuenta) ? cuenta : null;
    // Una cuenta de antes unida a una persona de la llave ve la bolsa de su persona: el mismo número que ve con la llave (#570).
    const persona = this.personaDe(usuario, cuenta);
    const q = persona !== null ? this.d.cupos.quedanDeLaBolsa(persona, ahora, enElLibro, true) : this.d.cupos.quedan(enElLibro ? { cuenta: enElLibro } : { usuario }, ahora, undefined, true);
    return { quedan: q.quedan, proximoVence: q.proximoVence };
  }

  /**
   * La persona de la llave a la que está unida esta cuenta de antes (#570), por su usuario o por su cuenta G, o null. Con ella, los
   * sorteos, el acceso y el gratis del mes son los de la bolsa de la persona.
   */
  private personaDe(usuario: string, cuenta: string | null): string | null {
    return this.d.cupos.personaUnida({ usuario }) ?? (cuenta ? this.d.cupos.personaUnida({ cuenta }) : null);
  }

  /**
   * El alta que le da acceso a una cuenta de antes unida que todavía no tenía ninguna, si la bolsa de su persona tiene sorteos
   * (#570): así un aparato sin la llave puede activar su cuenta del proveedor y sellar con lo de la persona. Nace como un alta a
   * mano (`admin`, que el sitio de antes ya conoce) con la referencia `bolsa:<usuario>`. Quien ya tiene la suya o la de su cuenta,
   * o no está unido, o su persona no tiene sorteos, no cambia. Síncrono: se llama en la jugada que escribe.
   */
  private altaPorLaBolsa(usuario: string, cuenta: string | null, ahora: number, creditos: Creditos): FilaAlta | null {
    const ya = this.altaQueVale(usuario, cuenta);
    if (ya) return ya;
    if (!this.accesoPorLaBolsa(usuario, cuenta, ahora)) return null;
    // Un alta nueva promete abrir una cuenta: los frenos de la bienvenida (la pausa a mano y el piso de créditos, `pausa`) y un
    // techo por día.
    if (this.pausa(creditos, this.d.cfg.creditosPorAlta, ahora) !== null) return null;
    if (this.d.cupos.altasPorLaBolsaDesde(ahora - DIA_MS) >= TECHO_ALTAS_BOLSA_DIA) return null;
    this.d.cupos.darAltaPorLaBolsa(usuario, ahora);
    return this.d.cupos.altaDe(usuario);
  }

  /** Si una cuenta de antes unida tiene acceso por la bolsa de su persona: unida y con algún sorteo sin usar ni vencer. Solo lee. */
  private accesoPorLaBolsa(usuario: string, cuenta: string | null, ahora: number): boolean {
    const persona = this.personaDe(usuario, cuenta);
    return persona !== null && this.d.cupos.quedanDeLaBolsa(persona, ahora, cuenta, true).quedan > 0;
  }

  /**
   * El piso de créditos ahora: `CREDITOS_POR_SORTEO` por cada sorteo prometido sin usar ni vencer, más
   * `CREDITOS_POR_ALTA` por cada alta sin activar, más `PISO_BASE`. Con `APARTAR_PAGADO`, también lo apartado para quien pagó (`apartado.ts`).
   * Síncrono: se puede llamar adentro de una transacción.
   */
  piso(ahora: number): number {
    return this.prometido(ahora) + PISO_BASE + (this.d.cupos.apartado?.creditos(ahora).total ?? 0);
  }

  private prometido(ahora: number): number {
    const p = this.d.cupos.prometido(ahora);
    return this.d.cfg.creditosPorSorteo * p.sorteos + this.d.cfg.creditosPorAlta * p.altas;
  }

  /** Lo que mira `pausa` además de lo apartado para quien pagó y de la base: lo prometido y las compras con QR cargadas. */
  prometidoAparte(ahora: number): number {
    return this.prometido(ahora) + (this.d.compras?.reservas(ahora, true) ?? 0);
  }

  /** Los créditos que promete cada evento que alguien compra para su gente: los de siempre y, prendido, lo que se le aparta. */
  private creditosPorComprado(): number {
    return this.d.cfg.creditosPorSorteo + (this.d.cupos.apartado?.regla.gente ?? 0);
  }

  /**
   * Lo que un evento de empresa ya pagado puede usar del piso: todo menos lo apartado para los demás. El colchón está para lo gratis, y a
   * quien ya pagó no se le dice que no por él. Apagado, nada: mira el mismo piso que todos.
   */
  private colchonDeQuienPago(): number {
    return this.d.cupos.apartado ? -PISO_BASE : 0;
  }

  /**
   * Si hoy se le puede cobrar otro evento a una empresa: los créditos alcanzan para él con sus premios (`premios`, los en dólares que
   * anuncia, o los más que lleva si no se sabe) sin tocar lo de nadie, y la red también (`Cupos.cabeOtroEventoEnLaRed`). Lo pregunta la sala antes de mostrar el botón de pagar, y espera la
   * respuesta: con el proveedor sin contestar vale el último saldo que se supo, con más margen si es viejo. Sin haberlo sabido nunca, sí: un
   * corte de esa lectura no cierra la venta. Apagado, siempre sí, y no se lee nada.
   */
  async cabeOtroEvento(premios = PREMIOS_POR_EVENTO): Promise<boolean> {
    const regla = this.d.cupos.apartado?.regla;
    if (!regla || !this.d.pollar) return true;
    const creditos = await this.d.pollar.creditosPronto(ESPERA_CREDITOS_MS);
    const ahora = this.reloj();
    const enCaliente = Number(this.d.cupos.ajuste("tope_general_stroops") ?? Number.NaN);
    if (!this.d.cupos.cabeOtroEventoEnLaRed(ahora, { topeGeneral: Number.isFinite(enCaliente) ? enCaliente : this.d.cfg.topeGeneral })) return false;
    if (!creditos.ok) return this.d.cupos.ajuste(AJUSTE_PAUSA) !== "1";
    const saldo = { ok: true, disponibles: creditos.disponibles, leido: creditos.leido, deMemoria: true } as const;
    return this.pausa(saldo, regla.evento + premios * regla.premio, ahora, this.colchonDeQuienPago() + (creditos.viejo ? PISO_BASE : 0)) === null;
  }

  /**
   * Los créditos reservados por las compras con QR en curso, cargadas o no (`ComprasQr.reservas`): lo que su carga puede
   * gastar y lo que su paquete promete (con las dos variables en "0", solo lo de la carga: 380 o 150 por compra). Van
   * encima del piso para la carga y para empezar otra compra. Los canjes, las órdenes, el regalo y el alta de quien ganó
   * cuentan solo las de las compras cargadas (`pausa`), así no se comen lo que necesita alguien con su dinero en camino.
   */
  reservasCompras(ahora: number): number {
    return this.d.compras?.reservas(ahora) ?? 0;
  }

  /**
   * Si algo nuevo que promete `costo` créditos tiene que esperar: pausado a mano, sin un saldo reciente de Pollar o con
   * el saldo, menos el costo, por debajo del piso más las reservas de las compras con QR cargadas (las de quien tiene su
   * dinero en camino; una compra sin cargar no frena un canje del evento) más `extra`. Lo nuevo de la venta (una orden)
   * pasa en `extra` la reserva del evento (`RESERVA_CARGA_CREDITOS`); el canje de un cupón no, porque esa reserva es para
   * él. null si puede seguir. Síncrono, para llamarlo en la misma jugada que escribe (así dos canjes a la vez no se
   * apoyan en el mismo margen).
   */
  pausa(creditos: Creditos, costo: number, ahora: number, extra = 0): MotivoPausa | null {
    if (this.d.cupos.ajuste(AJUSTE_PAUSA) === "1") return "a-mano";
    if (!creditos.ok) return "creditos";
    return creditos.disponibles - costo < this.piso(ahora) + (this.d.compras?.reservas(ahora, true) ?? 0) + extra ? "piso" : null;
  }

  /**
   * Si una orden nueva queda fuera del piloto. La orden en dólares digitales mira su propia variable
   * (`ORDEN_USDC_PILOTO`): con `todos` confirmado, cualquiera; con una lista puesta, solo esas cuentas, sin mirar al
   * piloto de la compra con QR; mal escrita, nadie. Sin la variable nueva (o fuera de mainnet) vale lo de siempre:
   * mientras haya una lista del piloto puesta en `COMPRAS_QR_PILOTO`, la cuenta tiene que estar en ella. La lista
   * está puesta con cuentas en la variable y también, con la variable vacía, con al menos una cuenta sumada por
   * administración. Con esa variable mal escrita, o `todos` sin confirmar, no entra nadie. Con `todos` confirmado, o
   * sin ninguna lista, la orden no mira el piloto. Síncrono.
   */
  private fueraDelPiloto(cuenta: string | null): boolean {
    const { cfg, compras } = this.d;
    if (cfg.ordenUsdcTodos) return false;
    if (cfg.ordenUsdcEnVariable === "lista") return !cfg.ordenUsdcPiloto.has(cuenta ?? "");
    if (cfg.ordenUsdcEnVariable === "mal") return true;
    if (cfg.pilotoEnVariable === "ninguna") return !cfg.comprasQrTodos && !!compras && compras.hayPilotoAMano() && !compras.enPiloto(cuenta);
    if (cfg.pilotoEnVariable === "mal" || !compras) return true;
    return !compras.enPiloto(cuenta);
  }

  /**
   * Si hoy se puede convertir en sorteos lo que llegó de más o dos veces a una orden por unidad: los frenos de una orden nueva.
   * La venta por unidad prendida (`ALTAS_PAGO` y el producto en `PRECIOS`) y sin pausar, la persona dentro del piloto (con la
   * cuenta de su alta), sin una compra con QR cargada y sin pagar (su recargo va en la orden de esa compra: lo que llegue por otra
   * queda suelto, para verlo a mano) y el último saldo guardado de créditos, menos lo que cuestan esos sorteos, por encima del piso
   * con la reserva de la venta. Síncrono y sin escribir nada: lo llama la lectura de los pagos adentro de su transacción.
   */
  permiteConvertir(c: { usuario: string; sorteos: number; altaNueva: boolean }, ahora: number): boolean {
    const { cfg, cupos, pollar } = this.d;
    if (ES_PERSONA_DE_LA_LLAVE.test(c.usuario)) return this.permiteConvertirConLaLlave(c.usuario, ahora);
    if (cfg.red !== "mainnet" || !cfg.altas || !cfg.altasPago || !unidadDe(cfg) || !pollar || this.sinColumnas()) return false;
    if (cupos.ajuste(AJUSTE_VENTA_PAUSADA) === "1") return false;
    if (this.fueraDelPiloto(cupos.altaDe(c.usuario)?.cuenta ?? null)) return false;
    if (this.d.compras?.pendiente(c.usuario)) return false;
    const costo = this.creditosPorComprado() * c.sorteos + (c.altaNueva ? cfg.creditosPorAlta : 0);
    const pausa = this.pausa(pollar.creditosGuardados(), costo, ahora, this.reservaDeVenta(ahora, null));
    if (pausa) this.registrar("alta-pausa", { motivo: pausa, donde: "conversion" });
    return pausa === null;
  }

  /**
   * Si se convierte lo que llegó de más a una orden de una persona de la llave (#552): los frenos de una orden nueva con la llave
   * (`llave/comprado.ts`), sin los créditos del proveedor. La venta por unidad prendida y sin pausar, la llave dentro del piloto,
   * ni la llave ni las altas en pausa y la bolsa de sellos de 24 horas con lugar. Síncrono y sin escribir nada.
   */
  private permiteConvertirConLaLlave(persona: string, ahora: number): boolean {
    const { cfg, cupos } = this.d;
    if (cfg.red !== "mainnet" || !cfg.altas || !cfg.altasPago || !unidadDe(cfg) || this.sinColumnas()) return false;
    const ajuste = (clave: string) => cupos.ajuste(clave);
    if (ajuste(AJUSTE_VENTA_PAUSADA) === "1" || ajuste(AJUSTE_PAUSA) === "1" || llaveEnPausa(ajuste) || this.fueraDelPiloto(null)) return false;
    return !cupos.sinLugarParaVender(persona, ahora, limitesDeTitular(cfg, ajuste));
  }

  /**
   * Lo que la venta guarda encima del piso: la reserva del evento (`RESERVA_CARGA_CREDITOS`) y, con la venta por unidad, lo que
   * prometen las órdenes vivas de la última media hora (`Cobros.sorteosEnOrdenesVivas`) sin las de `excluirUsuario`, a
   * `CREDITOS_POR_SORTEO` cada sorteo. Así muchas órdenes abiertas a la vez no venden más sorteos de los que Pollar puede
   * patrocinar: lo pagado en dólares se acredita sin volver a mirar el piso. Con `CREDITOS_POR_SORTEO` en "0" las órdenes no
   * reservan nada y queda solo la reserva del evento. Sin la venta por unidad, solo la reserva del evento, como siempre. Síncrono.
   */
  private reservaDeVenta(ahora: number, excluirUsuario: string | null): number {
    const { cfg, cobros } = this.d;
    const enOrdenes = unidadDe(cfg) && cobros ? cobros.sorteosEnOrdenesVivas(ahora, excluirUsuario) : 0;
    return cfg.reservaCargaCreditos + this.creditosPorComprado() * enOrdenes;
  }

  /**
   * Para `/v1/patrocinio/estado`: el saldo de créditos, el piso y la diferencia. Sin saldo reciente, null. Con la compra
   * con QR prendida (o con alguna en curso), también lo reservado por esas compras (`reservasCompras`), que va encima
   * del piso: la vigilancia avisa si los créditos no lo cubren.
   */
  async resumen(): Promise<Record<string, unknown>> {
    if (this.d.cfg.red !== "mainnet" || !this.d.cfg.altas) return {};
    const creditos = this.d.pollar ? await this.d.pollar.creditos() : ({ ok: false } as const);
    const ahora = this.reloj();
    const piso = this.piso(ahora);
    const reservas = this.reservasCompras(ahora);
    const falta = this.faltaAltas();
    const pendientes = this.d.compras?.pendientes() ?? 0;
    return {
      creditos: creditos.ok ? creditos.disponibles : null,
      creditosLeidos: creditos.ok ? creditos.leido : null,
      piso,
      margen: creditos.ok ? creditos.disponibles - piso : null,
      altasPausadas: this.d.cupos.ajuste(AJUSTE_PAUSA) === "1",
      ...(this.d.cfg.comprasQr || reservas > 0 ? { reservasCompras: reservas } : {}),
      // El margen menos lo reservado por todas las compras en curso: para los canjes queda al menos eso (los canjes
      // solo cuentan las cargadas).
      ...(this.d.cfg.comprasQr || reservas > 0 ? { margenLibre: creditos.ok ? creditos.disponibles - piso - reservas : null } : {}),
      ...(falta.length ? { faltaAltas: falta } : {}),
      // Las compras cargadas sin pagar: cada una lleva su recargo en las órdenes de esa persona hasta que se pague o se anule.
      ...(this.d.cfg.comprasQr || pendientes > 0 ? { recargosPendientes: pendientes } : {}),
      // El gratis por mes, solo prendido: cuántas personas lo recibieron este mes de Bolivia, el tope y cuántos se usaron.
      ...(this.d.cfg.gratisMes ? { gratisMes: this.gratisMesResumen(ahora) } : {}),
      // Lo apartado para quien pagó, solo prendido: los créditos de cada cosa y la bolsa de red de los eventos de empresa.
      ...(this.d.cupos.apartado ? { apartado: { ...this.d.cupos.apartado.creditos(ahora), red: this.d.cupos.redDeEmpresa(ahora) } } : {}),
      // Las cuentas nuevas por la puerta general, solo con su tope puesto.
      ...this.altasGeneralDelEstado(ahora),
      // Por vía, las sesiones del proveedor que vio esta instancia: `google` y `email` marcan el correo. Sin ninguna, no está.
      ...(this.viasDeLaSesion.size > 0 ? { viasDeLaSesion: Object.fromEntries(this.viasDeLaSesion) } : {}),
    };
  }

  /**
   * Lo que dice `/v1/patrocinio/estado` del gratis por mes: el mes, cuántas personas lo renovaron (`dados`, lo que cuenta el
   * tope: los primeros regalos no están), el tope y cuántos de esos sorteos se usaron.
   */
  private gratisMesResumen(ahora: number): { mes: string; dados: number; tope: number; usados: number } {
    const g = this.d.altas.gratisDelMes(ahora);
    return { mes: g.mes, dados: g.dados, tope: this.topeGratisMes(), usados: g.usados };
  }

  /**
   * Lo que se prendió de las altas y no se puede usar, por su nombre fijo y sin valores: las variables mal escritas
   * (`Config.faltaAltas`) y los secretos que faltan. Vacío si todo está en orden. La vigilancia lo avisa.
   */
  private faltaAltas(): string[] {
    const { cfg, pollar, cuponSecreto } = this.d;
    return [
      ...cfg.faltaAltas,
      ...(pollar ? [] : ["pollar-llave"]),
      ...(cuponSecreto && cuponSecreto.length >= SECRETO_MINIMO ? [] : ["cupon-secreto"]),
      ...(this.sinColumnas() ? ["columnas-nuevas"] : []),
      // Las tablas de los pagos de premios y retiros que no se pudieron crear: esas formas quedan apagadas y el resto sigue.
      ...(this.d.pagos && !this.d.pagos.disponible() ? ["tablas-pagos"] : []),
      // La tabla del alta de quien ganó, igual: esa ruta queda apagada y el resto sigue.
      ...(this.d.altasPremio && !this.d.altasPremio.disponible() ? ["tablas-alta-premio"] : []),
      ...(cfg.altasPremioSoloEmpresa && !this.d.altasPagadas?.disponible() ? ["tablas-alta-pagada"] : []),
    ];
  }

  /**
   * Si al arrancar no se pudo sumar una columna nueva (`Cupos.columnasQueFaltan`): la venta queda cerrada (ni compra con
   * QR, ni orden nueva, ni carga) y el estado lo dice con `columnas-nuevas`. Lo del evento sigue como siempre.
   */
  private sinColumnas(): boolean {
    return this.d.cupos.columnasQueFaltan().length > 0;
  }

  /**
   * `GET /v1/carga/cupo`: si la carga con QR está abierta. Solo con `CARGAS=1`, la configuración de las altas completa,
   * las altas sin pausar y una lectura de créditos de Pollar que valga (la misma del piso: de menos de 60 segundos, o la
   * última de 10 minutos con Pollar caído) por encima del piso, las reservas de las compras con QR en curso y
   * `RESERVA_CARGA_CREDITOS`. Ante cualquier duda, no.
   */
  async cargaAbierta(): Promise<boolean> {
    const { cfg, cupos, pollar } = this.d;
    if (!cfg.cargas || this.apagado() || !pollar || this.sinColumnas()) return false;
    if (cupos.ajuste(AJUSTE_PAUSA) === "1") return false;
    const creditos = await pollar.creditos();
    if (!creditos.ok || !Number.isFinite(creditos.disponibles)) return false;
    const ahora = this.reloj();
    return creditos.disponibles > this.piso(ahora) + this.reservasCompras(ahora) + cfg.reservaCargaCreditos;
  }

  private sigue(cuenta: string | null, abierta: boolean): "crear-billetera" | "abrir" | "activar" | "lista" {
    if (!cuenta) return "crear-billetera";
    if (abierta) return "lista";
    return this.d.cfg.pollarFondeo === "diferido" ? "abrir" : "activar";
  }

  async atender(accion: AccionAlta, p: PedidoAlta): Promise<Respuesta> {
    if (accion === "premio") return this.premio(p);
    if (accion === "gratis") return this.gratis(p);
    return accion === "cupon" ? this.cupon(p) : accion === "abrir" ? this.abrir(p) : this.estado(p);
  }

  /**
   * Para `/v1/patrocinio/estado`: la vigilancia de firmas de las últimas 24 horas. `firmasSinExplicar` son las firmas que
   * cobró Pollar (`cosign.signature` en los movimientos de los créditos) menos las que explican nuestros números
   * (`Cupos.firmasExplicadas`, y de la compra con QR, `ComprasQr.firmas`), nunca menos de cero; null si Pollar no
   * contestó (nunca cero por no saber). `completo: false` si vino la página llena de movimientos: lo cobrado es lo menos.
   * `patrocinioPollar` dice si el patrocinio de la app está todo apagado salvo `PATROCINIO_PERMITIDO`, como se espera, y
   * qué está prendido sin permiso. Con alguna permitida prendida, `aceptados` la nombra y `motivo` dice por qué vale la lista permitida (no por qué está prendida cada bandera).
   * Pasado el tope, o con algo prendido sin permiso, queda en la bitácora (solo cifras).
   * Va aparte de `resumen`, que es lo del piso.
   */
  async vigilancia(): Promise<Record<string, unknown>> {
    const { cfg, cupos, pollar } = this.d;
    if (cfg.red !== "mainnet" || !cfg.altas) return {};
    const desde = this.reloj() - VENTANA_FIRMAS_MS;
    // Las cuentas nuevas de la última hora salen de su propia consulta de uso por ventana (exacta, una por minuto como
    // mucho): la página de movimientos de los créditos no sirve para contar, la llenan las firmas.
    const [mov, pat, cue] = pollar ? await Promise.all([pollar.movimientos(desde), pollar.patrocinio(), pollar.cuentasDeLaUltimaHora()]) : ([{ ok: false }, { ok: false }, { ok: false }] as const);
    const e = cupos.firmasExplicadas(desde, { sorteos: !cfg.sorteoServidor });
    // La compra con QR: hasta 9 firmas por compra con movimiento en el día y una por cada pago con el saldo propio.
    const q = this.d.compras?.firmas(desde) ?? { compras: 0, pagosConSaldo: 0 };
    // Los premios y los retiros que pagó el portero a cuentas del libro, y las compras: cada uno es una firma de Pollar que se explica.
    const pg = this.firmasDePagos(desde);
    const comprasDelPortero = pg.compras ?? 0;
    const explicadas = e.sellos + e.sorteos + e.activaciones + (e.eventos ?? 0) + FIRMAS_POR_COMPRA * q.compras + q.pagosConSaldo + pg.premios + pg.retiros + comprasDelPortero;
    const cobradas = mov.ok ? contarFirmas(mov.movimientos, desde) : null;
    const sinExplicar = cobradas ? Math.max(0, cobradas.firmas - explicadas) : null;
    let patrocinio: (ReturnType<typeof patrocinioEsperado> & { aceptados?: string[]; motivo?: string | null }) | null = null;
    if (pat.ok) {
      const aceptados = cfg.patrocinioPermitido.filter((b) => pat.banderas[b] === true);
      const conVenta = cfg.cargas || cfg.comprasQr;
      const conPagos = pagosPrendidos(cfg);
      const motivo = conVenta && conPagos ? "venta-y-pagos" : conVenta ? "venta" : conPagos ? "pagos" : null;
      patrocinio = {
        ...patrocinioEsperado(pat.banderas, cfg.patrocinioPermitido),
        // El resumen nombra lo permitido que está prendido; `motivo` es de toda la lista, no de cada bandera. Sin ninguna bandera aceptada, la respuesta queda como antes.
        ...(aceptados.length > 0 ? { aceptados, motivo } : {}),
      };
    }
    if (sinExplicar !== null && sinExplicar > FIRMAS_SIN_EXPLICAR_MAX) this.registrar("error-firmas", { sinExplicar, completo: cobradas?.completo ? 1 : 0 });
    if (patrocinio && !patrocinio.esperado) this.registrar("error-patrocinio", { prendidos: patrocinio.prendidos.length });
    return {
      firmasSinExplicar: sinExplicar,
      firmas: { cobradas: cobradas?.firmas ?? null, explicadas, ...e, ...q, completo: cobradas?.completo ?? null, desde },
      // Las cuentas nuevas y las activaciones de los últimos 60 minutos corridos (issue 177): con ellas el vigilante avisa
      // las rondas de cuentas que pasan el umbral. Si no se pudo contar, null: nunca un cero.
      cuentas: cue.ok ? { minutos: VENTANA_CUENTAS_MINUTOS, nuevas: cue.nuevas, activaciones: cue.activaciones } : null,
      // Aparte de `firmas`, y solo con los pagos prendidos o con alguno en el día: sin ellos, la vigilancia es la de siempre.
      ...(pagosPrendidos(cfg) || pg.premios + pg.retiros + comprasDelPortero > 0 ? { firmasPagos: pg } : {}),
      patrocinioPollar: patrocinio,
    };
  }

  /** Las firmas de premios, retiros y compras de las últimas 24 horas. Sin las tablas, o si no se pueden leer, cero: nunca hace fallar la vigilancia. */
  private firmasDePagos(desde: number): { premios: number; retiros: number; compras?: number } {
    const sin = { premios: 0, retiros: 0 };
    try {
      return this.d.pagos?.disponible() ? this.d.pagos.firmas(desde) : sin;
    } catch {
      return sin;
    }
  }

  /**
   * `POST /v1/alta/abrir` (fase 2, con `POLLAR_FONDEO=diferido`): le pide a Pollar que abra la cuenta de Stellar de quien
   * ya tiene acceso (`wallets/fund`), que queda como un pedido que la persona aprueba en su sesión. La cuenta es la que
   * dice Pollar para esta persona, nunca la del navegador. Sin acceso no se llama a nadie (`403 sin-acceso`); sin
   * billetera todavía, `409 sin-billetera`; con la cuenta ya en la red, `abierta`; con fondeo inmediato, Pollar la abre al
   * entrar y no hace falta. A Pollar se le pide como mucho una vez por minuto por alta (`429 espera`). No mira el piso:
   * es de quien ya canjeó o pagó, y eso nunca se frena.
   */
  async abrir(p: PedidoAlta): Promise<Respuesta> {
    const no = this.apagado();
    if (no) return no;
    const ses = await this.sesion(p.token, p.ip);
    if (!ses.ok) return ses.r;
    const { usuario } = ses.s;
    const suya = this.d.cupos.altaDe(usuario);
    const c = await this.cuentaDe(ses.s, suya);
    if (!c.ok) return r(502, { motivo: "pollar" });
    const cuenta = c.cuenta;
    // Una cuenta de antes unida sin alta propia tiene acceso por la bolsa de su persona (#570).
    if (!this.altaQueVale(usuario, cuenta) && !this.accesoPorLaBolsa(usuario, cuenta, this.reloj())) return r(403, { motivo: "sin-acceso" });
    if (!cuenta) return r(409, { motivo: "sin-billetera" });
    const abierta = await this.abierta(cuenta, suya ?? this.d.cupos.altaDe(`cuenta:${cuenta}`));
    // Los créditos, solo si el alta tendría que nacer por la bolsa (con su memoria de 60 s).
    const creditosBolsa = !this.altaQueVale(usuario, cuenta) && this.d.pollar ? await this.d.pollar.creditos() : ({ ok: false } as const);

    // Desde acá hasta llamar a Pollar, sin await: atar, mirar la espera y anotarla es una sola jugada.
    const ahora = this.reloj();
    const alta = this.altaPorLaBolsa(usuario, cuenta, ahora, creditosBolsa);
    if (!alta) return r(403, { motivo: "sin-acceso" });
    const atado = this.d.cupos.transaccion(() => {
      const a = alta.usuario === usuario && (alta.cuenta === null || !this.d.cupos.estaEnElLibro(cuenta)) ? this.d.cupos.atar(usuario, cuenta, ahora) : "ok";
      if (a === "ok" && abierta) this.d.cupos.marcarAbierta(alta.usuario, ahora);
      return a;
    });
    if (atado === "cuenta-de-otro") {
      this.registrar("error-alta", { motivo: "cuenta-de-otro" });
      return r(409, { motivo: "cuenta-de-otro" });
    }
    if (abierta) return r(200, { estado: "abierta" });
    if (this.d.cfg.pollarFondeo !== "diferido") return r(200, { estado: "no-hace-falta" });
    const antes = this.aperturas.get(alta.usuario);
    if (antes !== undefined && ahora - antes < ESPERA_ABRIR_MS) return r(429, { motivo: "espera", reintentarEn: antes + ESPERA_ABRIR_MS });
    if (this.aperturas.size > 5000) for (const [k, v] of this.aperturas) if (ahora - v >= ESPERA_ABRIR_MS) this.aperturas.delete(k);
    this.aperturas.set(alta.usuario, ahora);

    const res = await (this.d.pollar as Pollar).abrir(cuenta);
    this.registrar("alta-abrir", { resultado: res.ok ? res.estado : res.motivo });
    if (!res.ok) return res.motivo === "sin-creditos" ? r(503, { motivo: "sin-creditos" }) : res.motivo === "sin-billetera" ? r(409, { motivo: "sin-billetera" }) : r(502, { motivo: "pollar" });
    // Pollar dice que ya está abierta: el próximo `/estado` la marca al verla en la red.
    if (res.estado === "abierta") return r(200, { estado: "abierta" });
    this.d.cupos.marcarPedida(alta.usuario, res.pedido, this.reloj());
    return r(200, { estado: "pedido" });
  }

  /**
   * `POST /v1/alta/estado`: qué acceso tiene la persona y cuántos sorteos oficiales le quedan. Si tiene alta y la cuenta
   * todavía no estaba atada, la ata y la mete en el libro. Si ya estaba atada y Pollar dice otra en esta sesión,
   * `409 cuenta-de-otro`, sin escribir nada.
   */
  async estado(p: PedidoAlta): Promise<Respuesta> {
    const no = this.apagado();
    if (no) return no;
    const ses = await this.sesion(p.token, p.ip);
    if (!ses.ok) return ses.r;
    const { usuario } = ses.s;
    const otra = this.cuentaDeOtro(ses.s);
    if (otra) return otra;
    await this.leerPagosDe(usuario);
    const suya = this.d.cupos.altaDe(usuario);
    const c = await this.cuentaDe(ses.s, suya);
    if (!c.ok) return r(502, { motivo: "pollar" });
    const cuenta = c.cuenta;
    const abierta = await this.abierta(cuenta, suya ?? (cuenta ? this.d.cupos.altaDe(`cuenta:${cuenta}`) : null));
    // La compra con QR: los créditos se leen solo si la persona podría empezar una (prendida y en el piloto).
    const conCompra = this.d.compras && (this.d.cfg.comprasQr || this.d.compras.tuvo(usuario));
    const creditos = conCompra && this.compraCerrada() === null && this.d.compras?.enPiloto(cuenta) && this.d.pollar ? await this.d.pollar.creditos() : ({ ok: false } as const);
    // Una sola hora para todo lo que decide el mes, tomada antes de la primera decisión: si el mes del regalo cambia mientras
    // se leen los créditos, lo que se le dice al sitio (si ya lo recibió, el regalo y su mes) sigue siendo de un solo mes.
    const ahora = this.reloj();
    // El regalo de bienvenida: los créditos se leen solo si todavía podría recibirlo (con su memoria de 60 s).
    const podriaRecibir = this.regaloAbierto() && !this.yaLoRecibio(usuario, ahora);
    const creditosRegalo = podriaRecibir && this.d.pollar ? await this.d.pollar.creditos() : ({ ok: false } as const);
    // Los de un alta por la bolsa, solo si tendría que nacer ahora (#570).
    const creditosBolsa = !this.altaQueVale(usuario, cuenta) && this.accesoPorLaBolsa(usuario, cuenta, ahora) && this.d.pollar ? await this.d.pollar.creditos() : ({ ok: false } as const);

    // Desde acá, sin await y con la misma hora de arriba: leer y escribir es una sola jugada. Una cuenta de antes unida sin alta
    // propia la recibe si la bolsa de su persona tiene sorteos (#570).
    const alta = this.altaPorLaBolsa(usuario, cuenta, ahora, creditosBolsa);
    if (alta && cuenta) {
      const atado = this.d.cupos.transaccion(() => {
        const a = alta.usuario === usuario && (alta.cuenta === null || !this.d.cupos.estaEnElLibro(cuenta)) ? this.d.cupos.atar(usuario, cuenta, ahora) : "ok";
        if (a === "ok" && abierta) this.d.cupos.marcarAbierta(alta.usuario, ahora);
        return a;
      });
      if (atado === "cuenta-de-otro") {
        this.registrar("error-alta", { motivo: "cuenta-de-otro" });
        return r(409, { motivo: "cuenta-de-otro" });
      }
    }
    const final = alta ? this.d.cupos.altaDe(alta.usuario) : null;
    return r(200, {
      // El motivo con que quedó guardada el alta. La que nació por la bienvenida dice `admin`, que el sitio de antes y una
      // pestaña vieja ya conocen: un acceso que no conocen les hace leer mal todo el estado.
      acceso: final ? final.motivo : "ninguno",
      cuenta,
      abierta,
      pedido: final?.pedido ?? null,
      sorteos: this.sorteos(usuario, cuenta, ahora),
      orden: this.ordenAbierta(usuario, ahora),
      fondeo: this.d.cfg.pollarFondeo,
      ...(conCompra ? { compraQr: this.compraQrDe(usuario, cuenta, creditos, ahora) } : {}),
      bienvenida: this.bienvenidaDe(usuario, cuenta, grupoDeIp(p.ip), creditosRegalo, ahora, abierta),
      // El mes del gratis por mes con el reloj del portero, solo prendido: el sitio no depende del reloj del aparato.
      ...(this.d.cfg.gratisMes ? { gratisMes: mesDelGratis(ahora) } : {}),
    });
  }

  // ---------- la bienvenida ----------

  /** El regalo abierto: por la variable (`BIENVENIDA`) y sin el interruptor en caliente (`bienvenida_cerrada` en `1`). */
  private regaloAbierto(): boolean {
    return this.d.cfg.bienvenida && this.d.cupos.ajuste(AJUSTE_BIENVENIDA_CERRADA) !== "1";
  }

  /**
   * Si la persona ya recibió lo que le toca: con el gratis por mes (`GRATIS_MES=1`), el de este mes de Bolivia; si no, el regalo
   * de siempre, una vez por persona. Solo lee.
   */
  private yaLoRecibio(usuario: string, ahora: number, persona: string | null = null): boolean {
    // De una cuenta de antes unida, lo de su persona, por cualquiera de los dos caminos (#570).
    if (persona !== null) return this.d.altas.laPersonaYaRecibio(persona, this.d.cfg.gratisMes, ahora, usuario);
    return this.d.cfg.gratisMes ? this.d.altas.recibioEsteMes(usuario, ahora) : this.d.altas.recibioBienvenida(usuario);
  }

  /** Si darle el gratis ahora sería renovarlo: con el gratis por mes, a quien ya lo recibió alguna vez (de una unida, su persona). */
  private esRenovacion(usuario: string, persona: string | null = null): boolean {
    if (!this.d.cfg.gratisMes) return false;
    return persona !== null ? this.d.altas.laPersonaRecibioAlguna(persona, usuario) : this.d.altas.recibioBienvenida(usuario);
  }

  /**
   * Cuántas personas renuevan el gratis por mes en un mes, entre todas: el ajuste en caliente (`gratis_mes_tope`, de 1 al
   * techo) o, sin poner o en `0`, el de la variable (`GRATIS_MES_TOPE`, 100 por defecto). El primer regalo no cuenta.
   */
  topeGratisMes(): number {
    return topeEnCaliente(this.d.cupos.ajuste(AJUSTE_GRATIS_MES_TOPE), this.d.cfg.gratisMesTope, TECHO_GRATIS_MES_TOPE);
  }

  /** Lo que dice `GET /v1/alta/precios` en `bienvenida`: los sorteos del regalo si está abierto y sin la pausa a mano, y 0 si no. */
  bienvenidaPublica(): number {
    return this.apagado() === null && this.regaloAbierto() && this.d.cupos.ajuste(AJUSTE_PAUSA) !== "1" ? this.d.cfg.bienvenidaSorteos : 0;
  }

  /** Los frenos de emergencia que valen ahora: el ajuste en caliente o la variable. null es sin tope. */
  private frenosDelRegalo(): { dia: number | null; hora: number | null; ip: number | null } {
    const { cfg, cupos } = this.d;
    return {
      dia: frenoEnCaliente(cupos.ajuste(AJUSTES_BIENVENIDA_TOPE.dia), cfg.bienvenidaDia),
      hora: frenoEnCaliente(cupos.ajuste(AJUSTES_BIENVENIDA_TOPE.hora), cfg.bienvenidaHora),
      ip: frenoEnCaliente(cupos.ajuste(AJUSTES_BIENVENIDA_TOPE.ip), cfg.bienvenidaPorIp),
    };
  }

  /** Los regalos dados desde esta conexión en sus últimas 24 horas (en memoria). */
  private regalosDeConexion(grupo: string, ahora: number): number {
    const f = this.regalosPorConexion.get(grupo);
    return f && ahora - f.desde < DIA_MS ? f.n : 0;
  }

  private contarRegaloDeConexion(grupo: string, ahora: number): void {
    if (this.regalosPorConexion.size > 5000) {
      for (const [k, v] of this.regalosPorConexion) if (ahora - v.desde >= DIA_MS) this.regalosPorConexion.delete(k);
    }
    const f = this.regalosPorConexion.get(grupo);
    this.regalosPorConexion.set(grupo, f && ahora - f.desde < DIA_MS ? { desde: f.desde, n: f.n + 1 } : { desde: ahora, n: 1 });
  }

  /**
   * El margen del regalo que vale ahora, en créditos: el ajuste en caliente (`reserva_regalo`, de 1 al techo) o, sin poner o
   * en `0`, el de la variable (`RESERVA_REGALO_CREDITOS`, 3.000 por defecto).
   */
  reservaRegalo(): number {
    return topeEnCaliente(this.d.cupos.ajuste(AJUSTE_RESERVA_REGALO), this.d.cfg.reservaRegalo, TECHO_RESERVA_REGALO);
  }

  /**
   * Por qué el regalo no entraría ahora, o null si entra. En orden: el interruptor, los frenos de emergencia (solo si están
   * puestos, y nunca para una renovación del gratis por mes), el tope del gratis por mes (solo para una renovación: el primer
   * regalo no lo cuenta ni lo frena), el piso general de créditos (el mismo del canje de un cupón, que con las variables por encima de 0 guarda lo de
   * quienes ya tienen sorteos: con las dos variables en "0" el piso no guarda los sorteos ya dados) y, encima del piso, el
   * margen del regalo (`reservaRegalo`): después de darlo tiene que quedar ese margen, así el regalo no se come lo
   * que necesitan los cupones, los premios y las órdenes, que miran el piso solo. `costoExtra` suma lo que el piso todavía no
   * cuenta (el alta que nacería con el regalo, cuando `/estado` pregunta). Síncrono: se llama en la misma jugada que escribe,
   * así dos pedidos a la vez no se apoyan en el mismo margen.
   */
  private frenoDelRegalo(creditos: Creditos, grupo: string, ahora: number, costoExtra = 0, renovado = false): CausaRegalo | null {
    if (!this.regaloAbierto()) return "cerrado";
    // Los frenos por día, hora y conexión cuentan personas nuevas: no frenan a quien renueva el gratis del mes.
    if (!renovado) {
      const f = this.frenosDelRegalo();
      if (f.dia !== null && this.d.altas.regalosDesde(ahora - DIA_MS) >= f.dia) return "dia";
      if (f.hora !== null && this.d.altas.regalosDesde(ahora - HORA_MS) >= f.hora) return "hora";
      if (f.ip !== null && this.regalosDeConexion(grupo, ahora) >= f.ip) return "conexion";
    }
    // El tope del gratis por mes acota solo lo que se repite cada mes: las renovaciones de este mes de Bolivia. El primer
    // regalo no lo cuenta ni lo frena, como sin el gratis por mes: así nadie nuevo se queda sin lo que el sitio le promete.
    if (renovado && this.d.cfg.gratisMes && this.d.altas.gratisDelMes(ahora).dados >= this.topeGratisMes()) return "mes";
    const costo = this.d.cfg.creditosPorSorteo * this.d.cfg.bienvenidaSorteos + costoExtra;
    const m = this.pausa(creditos, costo, ahora);
    if (m !== null) return m === "creditos" ? "creditos" : "piso";
    return this.pausa(creditos, costo, ahora, this.reservaRegalo()) === null ? null : "margen";
  }

  /**
   * Lo que `/v1/alta/estado` dice del regalo, sin escribir nada: null solo si ya lo recibió; `lista` si lo puede recibir ahora
   * (también activar, si no tiene alta); `llena` si no lo recibió y ahora no pasa (el regalo cerrado a propósito, un freno, el
   * piso o la pausa a mano). Cerrado no es null: así el sitio le sigue ofreciendo activar la cuenta sin cupón, y `/gratis` la
   * activa con `regalo: "lleno"`.
   */
  private bienvenidaDe(usuario: string, cuenta: string | null, grupo: string, creditos: Creditos, ahora: number, abierta: boolean): VistaBienvenida | null {
    const persona = this.personaDe(usuario, cuenta);
    if (this.yaLoRecibio(usuario, ahora, persona)) return null;
    const sorteos = this.d.cfg.bienvenidaSorteos;
    const renovado = this.esRenovacion(usuario, persona);
    const vista = (estado: "lista" | "llena"): VistaBienvenida => ({ estado, sorteos, ...(renovado ? { renovacion: true as const } : {}) });
    if (!this.regaloAbierto() || this.d.cupos.ajuste(AJUSTE_PAUSA) === "1") return vista("llena");
    // La renovación de una cuenta de antes unida va a su persona (#570): no necesita un alta ni mira por qué camino empezó.
    if (renovado && persona !== null) return vista(this.frenoDelRegalo(creditos, grupo, ahora, 0, true) === null ? "lista" : "llena");
    // Una renovación sin un alta donde ir (`/gratis` daría `lleno` con `sin-alta`): no se ofrece.
    if (renovado && this.d.altas.renovacionSinAlta(usuario, cuenta)) return vista("llena");
    // Con la llave prendida, los de cada mes de quien empezó con la llave salen solo por la llave: acá no se ofrecen.
    if (renovado && this.d.huellaDeCorreo !== undefined && this.d.altas.renuevaConLaLlave(usuario)) return vista("llena");
    // Con la llave prendida, un primer regalo cuyo correo ya se sabe que lo tuvo por otro camino nunca va a salir: no se ofrece.
    if (!renovado && this.otroCaminoSabido(usuario, ahora)) return vista("llena");
    // Una renovación nunca crea un alta (`Altas.darBienvenida`): no suma su costo.
    const sinAltaNueva = renovado || this.altaQueVale(usuario, cuenta) !== null;
    // Con el tope de cuentas nuevas lleno, `/gratis` no la activaría.
    if (!sinAltaNueva && !abierta && !this.gano(cuenta, ahora) && this.generalLleno(ahora)) return vista("llena");
    const costoAlta = sinAltaNueva ? 0 : this.d.cfg.creditosPorAlta;
    const freno = this.frenoDelRegalo(creditos, grupo, ahora, costoAlta, renovado);
    return vista(freno === null ? "lista" : "llena");
  }

  /**
   * Si el primer regalo saldría ahora, por lo que se mira sin esperas (`frenoDelRegalo`: cerrado, la pausa a mano, los frenos
   * por día, hora y conexión, el piso y el margen), con el mismo costo que mira la jugada que escribe (`regalar`, sin sumar el
   * alta que nacería). Nunca más estricto que esa jugada: si dice que no, la jugada frena por lo mismo y con su causa; si dice
   * que sí y después la jugada frena (el alta que nace la cuenta el piso), también con su causa real. Síncrono.
   */
  private regaloSaldria(grupo: string, creditos: Creditos): boolean {
    return this.frenoDelRegalo(creditos, grupo, this.reloj(), 0) === null;
  }

  /**
   * Lo que se sabe del correo de la persona para su primer regalo, con la llave prendida (`huellaDeCorreo` en las dependencias):
   * su huella; `sin-correo` si su ficha no tiene un correo que leer (sin su fila, con dos o sin correo con forma de correo); o
   * `pendiente` si ahora no se pudo leer sin esperar (429, lenta, 5xx, otra respuesta o algo que falló acá). Lo que se supo se
   * recuerda unos minutos por persona (`correosDelRegalo`). La ficha la da el turno compartido (`TurnoDeFichas`): la de una
   * persona en vuelo se comparte; si ahora el turno no tiene lugar para una alta (la pausa tras una que el proveedor no pudo
   * dar, el tope de fichas en vuelo o el del minuto), `pendiente` enseguida, sin pedir nada ni esperar un lugar. El correo no
   * sale de acá: se recuerda la huella. Nunca lanza.
   */
  private correoDelRegalo(usuario: string, clase: ClaseDeFicha = "alta"): Promise<CorreoDelRegalo> {
    const sabido = this.correosDelRegalo.get(usuario);
    if (sabido && sabido.hasta > this.reloj()) return Promise.resolve(sabido.correo);
    // Lo de una persona que ya se está leyendo se comparte, hasta que queda en la memoria: dos pedidos a la vez, una ficha.
    const enCurso = this.correosEnVuelo.get(usuario);
    if (enCurso) return enCurso;
    const lectura = this.leerCorreoDelRegalo(usuario, clase).finally(() => this.correosEnVuelo.delete(usuario));
    this.correosEnVuelo.set(usuario, lectura);
    return lectura;
  }

  /**
   * Lee la ficha por el turno, con la clase de quien la pide (`fondo` para el correo de un canje ya hecho), calcula la huella y la
   * deja en la memoria antes de terminar. Nunca lanza.
   */
  private async leerCorreoDelRegalo(usuario: string, clase: ClaseDeFicha): Promise<CorreoDelRegalo> {
    const huellaDe = this.d.huellaDeCorreo;
    const pollar = this.d.pollar;
    if (!huellaDe || !pollar) return "pendiente";
    const enVuelo = this.turnoDeFichas.ficha(usuario, () => pollar.fichaDelRegalo(usuario, "regalo-huella"), clase);
    if (!enVuelo) return "pendiente";
    let correo: CorreoDelRegalo;
    try {
      const f = await enVuelo;
      if (!f.ok) correo = f.falla === "definitiva" ? "sin-correo" : "pendiente";
      else {
        const suyo = correoQueReconoce(f);
        const h = suyo === null ? null : await huellaDe(suyo);
        correo = h === null ? "sin-correo" : { huella: h };
      }
    } catch (e) {
      this.registrar("error-interno", { donde: "regalo-huella", error: e instanceof Error ? e.name : "desconocido" });
      return "pendiente";
    }
    if (correo !== "pendiente") this.recordarCorreoDelRegalo(usuario, correo, this.reloj());
    return correo;
  }

  /** Lo que la memoria ya sabe del correo de la persona (su huella o `sin-correo`), sin pedir nada. undefined si no sabe. */
  private correoEnLaMemoria(usuario: string): CorreoDelRegalo | undefined {
    const sabido = this.correosDelRegalo.get(usuario);
    return sabido && sabido.hasta > this.reloj() && sabido.correo !== "pendiente" ? sabido.correo : undefined;
  }

  /**
   * Después de un canje bueno con la llave prendida y sin el correo sabido: lee la ficha de fondo (clase `fondo` del turno, que
   * nunca le quita el lugar a unir ni al regalo, y sin que el canje la espere) y anota su huella con el lote. Si no hay lugar o
   * no da un correo, queda anotado como `canje-sin-huella` y el lote se ata por lo demás que sabe el portero. Nunca lanza.
   */
  private anotarCorreoDeFondo(usuario: string, lote: string): void {
    void this.correoDelRegalo(usuario, "fondo").then((correo) => {
      try {
        if (typeof correo === "object") this.d.altas.anotarCorreoDeUnCanje({ lote, usuario, huella: correo.huella }, this.reloj());
        else this.registrar("canje-sin-huella", { motivo: correo });
      } catch (e) {
        this.registrar("error-interno", { donde: "canje-huella", error: e instanceof Error ? e.name : "desconocido" });
      }
    });
  }

  private recordarCorreoDelRegalo(usuario: string, correo: CorreoDelRegalo, ahora: number, vida = MEMORIA_CORREO_REGALO_MS): void {
    recordarConTope(this.correosDelRegalo, usuario, { hasta: ahora + vida, correo }, MAX_CORREOS_REGALO);
  }

  /**
   * Si ya se sabe que el correo de esta persona tuvo su regalo por otro camino: su huella está en la memoria (de una ficha leída
   * para ella) y `regalos_unicos` dice que ese correo ya lo tuvo, por la llave o con otra persona. Sin su huella en la memoria
   * no se sabe, y nunca se pide una ficha solo para esto. Solo lee.
   */
  private otroCaminoSabido(usuario: string, ahora: number): boolean {
    const sabido = this.correosDelRegalo.get(usuario);
    return !!sabido && sabido.hasta > ahora && typeof sabido.correo === "object" && this.d.altas.huellaDeOtro(sabido.correo.huella, usuario);
  }

  /** Le avisa al objeto que se dio un regalo, para el correo de bienvenida. Lo que lance queda anotado y la respuesta sigue igual. */
  private avisarRegalo(): void {
    try {
      this.d.alRegalar?.();
    } catch (e) {
      this.registrar("error-interno", { donde: "al-regalar", error: e instanceof Error ? e.name : "desconocido" });
    }
  }

  /** Le avisa al objeto que quedó un regalo pendiente de conciliar. Lo que lance queda anotado y la respuesta sigue igual. */
  private avisarPendiente(): void {
    try {
      this.d.alPendiente?.();
    } catch (e) {
      this.registrar("error-interno", { donde: "al-pendiente", error: e instanceof Error ? e.name : "desconocido" });
    }
  }

  /** Anota la primera vez en el día (UTC) que el regalo no pasa por esta causa, solo con la causa. */
  private anotarRegaloLleno(causa: CausaRegalo | "activar" | "tope-dia", ahora: number): void {
    const clave = `${new Date(ahora).toISOString().slice(0, 10)}:${causa}`;
    if (this.regaloLlenoAnotado.has(clave)) return;
    if (this.regaloLlenoAnotado.size > 100) this.regaloLlenoAnotado.clear();
    this.regaloLlenoAnotado.add(clave);
    this.registrar("alta-bienvenida-llena", { causa });
  }

  // ---------- el tope de cuentas nuevas por la puerta general (`ALTAS_GENERAL_DIA`) ----------

  /** Cuántas cuentas nuevas se abren en 24 horas por `/v1/alta/gratis`: el ajuste en caliente o la variable. null es sin tope. */
  private topeGeneral(): number | null {
    return frenoEnCaliente(this.d.cupos.ajuste(AJUSTE_ALTAS_GENERAL_DIA), this.d.cfg.altasGeneralDia);
  }

  /** Si esa cuenta ganó en un evento pagado: se abre siempre, sin mirar ese tope ni gastarlo. */
  private gano(cuenta: string | null, ahora: number): boolean {
    return cuenta !== null && this.d.ganadoras?.gano(cuenta, ahora) === true;
  }

  /** Si las cuentas nuevas de las últimas 24 horas llegaron al tope. Síncrono: se mira en la misma jugada que abre la cuenta. */
  private generalLleno(ahora: number): boolean {
    const tope = this.topeGeneral();
    return tope !== null && this.d.cupos.altasGeneralesDesde(ahora - DIA_MS) >= tope;
  }

  /** Lo que `/estado` dice de ese tope, solo cifras. Sin tope puesto, nada: el estado es el de siempre. */
  private altasGeneralDelEstado(ahora: number): { altasGeneral?: { hoy: number; tope: number; cercaDelTope: boolean; lleno: boolean } } {
    const tope = this.topeGeneral();
    if (tope === null) return {};
    const hoy = this.d.cupos.altasGeneralesDesde(ahora - DIA_MS);
    return { altasGeneral: { hoy, tope, cercaDelTope: cercaDelTope(hoy, tope), lleno: hoy >= tope } };
  }

  /** Lo anota la cuenta que hizo llegar las del día al 80 por ciento del tope, y la que lo llenó. */
  private avisarSiCruzaElGeneral(ahora: number): void {
    const { altasGeneral } = this.altasGeneralDelEstado(ahora);
    if (!altasGeneral) return;
    const { hoy, tope, lleno } = altasGeneral;
    if (hoy === tope || (cercaDelTope(hoy, tope) && !cercaDelTope(hoy - 1, tope))) this.registrar("alerta-altas-general", { hoy, tope, lleno: lleno ? 1 : 0 });
  }

  /**
   * `POST /v1/alta/gratis`: la bienvenida de quien entra con su cuenta (Google o correo, cualquier sesión de Pollar). En el
   * orden del canje de un cupón: la sesión, la cuenta de otro, la cuenta y si ya existe en la red, los créditos y, sin ningún
   * `await`, `Altas.darBienvenida` en una transacción. Activa siempre que pueda (sin alta, nace una) y suma el regalo una vez
   * por persona si entra; si no entra, activa igual y contesta `regalo: "lleno"`. Ni la pausa a mano ni el piso tocan lo que ya
   * se dio: quien ya lo recibió recibe `regalo: "ya"`. La forma es la del canje más `regalo`, y `sigue` es el mismo.
   */
  async gratis(p: PedidoAlta): Promise<Respuesta> {
    const no = this.apagado();
    if (no) return no;
    const ses = await this.sesion(p.token, p.ip);
    if (!ses.ok) return ses.r;
    const { usuario } = ses.s;
    const otra = this.cuentaDeOtro(ses.s);
    if (otra) return otra;
    const suya = this.d.cupos.altaDe(usuario);
    const c = await this.cuentaDe(ses.s, suya);
    if (!c.ok) return r(502, { motivo: "pollar" });
    const cuenta = c.cuenta;
    const abierta = await this.abierta(cuenta, suya ?? (cuenta ? this.d.cupos.altaDe(`cuenta:${cuenta}`) : null));
    // El saldo se lee antes (con su memoria de 60 s); si ya recibió el regalo, ni se mira.
    // Una sola hora para todo lo que decide el mes, tomada antes de la primera decisión (como en `/v1/alta/estado`).
    const ahora = this.reloj();
    // Una cuenta de antes unida: el gratis es de su persona, uno por mes entre los dos caminos (#570).
    const persona = this.personaDe(usuario, cuenta);
    const yaLoTiene = this.yaLoRecibio(usuario, ahora, persona);
    const creditos = yaLoTiene ? ({ ok: false } as const) : await (this.d.pollar as Pollar).creditos();
    const grupo = grupoDeIp(p.ip);
    // Con la llave prendida, lo que se sabe del correo de un primer regalo, también antes: así el regalo es uno por correo entre
    // los dos caminos. La ficha se pide solo si el regalo saldría ahora (los frenos baratos primero); si no, no hay ninguna
    // espera entre esta mirada y la jugada que escribe, que frena por lo mismo. Sin la ficha leída (sin lugar en el turno o una
    // ficha que no se pudo leer), el regalo sale igual, como sin la llave, y queda pendiente de conciliar.
    const primero = !yaLoTiene && !this.esRenovacion(usuario, persona) && this.d.huellaDeCorreo !== undefined;
    const correo: CorreoDelRegalo | undefined = !primero ? undefined : this.regaloSaldria(grupo, creditos) ? await this.correoDelRegalo(usuario) : "pendiente";

    // Desde acá, sin await, con la misma hora de arriba: mirar los frenos y el piso, activar y regalar es una sola jugada.
    const { cfg } = this.d;
    // Activar sin cupón pide su alta por encima del piso (que cuenta los sorteos sin usar y las altas sin abrir de quienes
    // ya están a `CREDITOS_POR_SORTEO` y `CREDITOS_POR_ALTA`), más el lugar de unas pocas altas de premio que todavía no se
    // nombraron, que el piso no cuenta: con `CREDITOS_POR_ALTA` en "0" ese lugar es 0. Nunca el margen entero del regalo:
    // cuando el regalo frena por el margen o está cerrado, la sala se sigue activando. Ese lugar tampoco pasa del margen del
    // regalo, así activar nunca pide más que regalar.
    // Lo apartado para los premios no frena esta puerta: por acá abre su cuenta quien ganó, y sin el aviso de la sala no se sabe quién es.
    const paraPremios = this.d.cupos.apartado?.creditos(ahora).premios ?? 0;
    const reserva = Math.min(this.reservaRegalo(), ALTAS_PREMIO_GUARDADAS * cfg.creditosPorAlta) - paraPremios;
    // El tope de cuentas nuevas por día, si está puesto. Se mira solo cuando nacería un alta (`activar`): quien ya tenía la suya, o su
    // cuenta abierta en la red, ni lo gasta ni espera.
    let topeLleno = false;
    // Quien ganó en un evento pagado entra siempre: no espera ese tope ni el margen de créditos. La pausa a mano, que frena a todos, sí la frena.
    const gano = this.gano(cuenta, ahora);
    const conLugar = (): boolean => {
      topeLleno = !abierta && this.generalLleno(ahora);
      return !topeLleno;
    };
    const res = this.d.altas.darBienvenida(
      {
        usuario,
        cuenta,
        sorteos: cfg.bienvenidaSorteos,
        dias: cfg.bienvenidaDias,
        pausada: this.d.cupos.ajuste(AJUSTE_PAUSA) === "1",
        mensual: cfg.gratisMes,
        activar: () => gano || (this.pausa(creditos, cfg.creditosPorAlta, ahora, reserva) === null && conLugar()),
        gano,
        regalar: ({ renovado }) => this.frenoDelRegalo(creditos, grupo, ahora, 0, renovado),
        ...(correo === undefined ? {} : { correo }),
        conLlave: this.d.huellaDeCorreo !== undefined,
        persona,
      },
      ahora,
    );
    if (!res.ok) {
      if (res.motivo === "cuenta-de-otro") this.registrar("error-alta", { motivo: "cuenta-de-otro" });
      if (res.motivo === "altas-pausadas") this.registrar("alta-pausa", { motivo: "a-mano", donde: "bienvenida" });
      if (res.motivo === "bienvenida-llena") this.anotarRegaloLleno(topeLleno ? "tope-dia" : "activar", ahora);
      // El mismo motivo de siempre: el sitio, también el que ya está abierto, dice que ahora no se activan cuentas y que pruebe después.
      if (topeLleno) return r(503, { motivo: res.motivo, detalle: "tope-dia", liberaEn: this.d.cupos.cuandoHayLugarGeneral(this.topeGeneral() ?? 1, ahora) });
      return r(ESTADO_DEL_ERROR[res.motivo] ?? 503, { motivo: res.motivo });
    }
    // El freno por conexión y el correo de bienvenida cuentan solo personas nuevas: una renovación del mes no los toca.
    if (res.regalo === "dado" && !res.renovado) this.contarRegaloDeConexion(grupo, ahora);
    if (res.regalo === "dado" && !res.renovado) this.avisarRegalo();
    // Un regalo que salió sin huella porque su ficha no tiene correo: es el límite del diseño, y queda anotado.
    if (res.regalo === "dado" && correo === "sin-correo") this.registrar("regalo-sin-huella", { motivo: "sin-correo" });
    // Uno que salió sin la ficha leída: queda pendiente y lo concilia el conciliador de fondo, que el objeto pone en marcha.
    if (res.regalo === "dado" && correo === "pendiente") {
      this.registrar("regalo-pendiente", { motivo: "sin-ficha" });
      this.avisarPendiente();
    }
    if (res.causa) this.anotarRegaloLleno(res.causa, ahora);
    // Su correo ya tuvo el regalo por otro camino: se recuerda más tiempo (es para siempre), así no se pide otra ficha para ella y
    // el estado ya no se lo ofrece.
    if (res.causa === "otro-camino" && typeof correo === "object") this.recordarCorreoDelRegalo(usuario, correo, ahora, MEMORIA_OTRO_CAMINO_MS);
    const alta = this.altaQueVale(usuario, cuenta);
    if (abierta && alta) this.d.cupos.marcarAbierta(alta.usuario, ahora);
    if (res.altaNueva && !abierta && !gano) this.avisarSiCruzaElGeneral(ahora);
    // Cuando se activó o se regaló algo, solo cifras: ni la persona ni la cuenta.
    if (res.altaNueva || res.regalo === "dado") {
      const renovado = cfg.gratisMes ? { renovado: res.renovado ? 1 : 0 } : {};
      this.registrar("alta-bienvenida", { altaNueva: res.altaNueva ? 1 : 0, sorteos: res.sorteosSumados, ...renovado });
    }
    return r(200, {
      ok: true,
      repetido: res.regalo === "ya",
      sorteosSumados: res.sorteosSumados,
      sorteos: this.sorteos(usuario, cuenta, ahora),
      regalo: res.regalo,
      sigue: this.sigue(cuenta, abierta),
    });
  }

  // ---------- la compra con QR ----------

  /** Si la compra con QR no se puede abrir por algo que no cambia hoy: apagada, a medio configurar o con fondeo diferido. */
  private compraCerrada(): "compras-cerradas" | "fondeo-diferido" | null {
    const { cfg, compras, cobros, lector } = this.d;
    if (!compras || !cobros || !lector || this.sinColumnas()) return "compras-cerradas";
    return compraCerradaDe(cfg);
  }

  /**
   * Lo que haría el permiso de empezar para esta persona y este producto, sin escribir nada. Síncrono: se llama en la
   * misma jugada que escribe, así dos pedidos a la vez no reservan dos veces. En este orden: la compra con QR abierta, el
   * producto, el acceso (el primer paquete es para quien no lo tiene), el piloto, la compra en curso (la misma se
   * devuelve; una cargada que dejó de reservar se renueva; otra cargada frena; otra sin cargar se cierra), el tope de
   * compras del día (`COMPRAS_QR_DIA` entre todos y 3 por persona) y, al final, los créditos: tienen que superar
   * el piso, las reservas abiertas, `RESERVA_CARGA_CREDITOS` y la reserva de esta compra.
   */
  private evaluarCompra(usuario: string, cuenta: string | null, producto: Producto | undefined, creditos: Creditos, ahora: number): EvaluacionCompra {
    const cerrada = this.compraCerrada();
    if (cerrada) return { ok: false, motivo: cerrada };
    const { cfg, cupos } = this.d;
    const compras = this.d.compras as ComprasQr;
    const recargo = cfg.recargoQr as NonNullable<Config["recargoQr"]>;
    if (!producto) return { ok: false, motivo: "producto" };
    if (producto.id === "alta" && this.altaQueVale(usuario, cuenta)) return { ok: false, motivo: "ya-tiene-acceso" };
    if (!compras.enPiloto(cuenta)) return { ok: false, motivo: "fuera-del-piloto" };
    const activa = compras.activa(usuario, ahora);
    const reservaDe = (primera: boolean) => compras.reservaDe({ producto, primera, altaNueva: cupos.altaDe(usuario) === null, creditosPorSorteo: this.creditosPorComprado(), creditosPorAlta: cfg.creditosPorAlta });
    // Una compra sin cargar de otro producto se cierra al dar la nueva: su reserva no cuenta contra la nueva.
    const seLibera = activa && activa.producto !== producto.id && activa.cargada === null && compras.reservando(activa, ahora) ? activa.reserva : 0;
    const hayLugar = (reserva: number) =>
      cupos.ajuste(AJUSTE_PAUSA) !== "1" &&
      cupos.ajuste(AJUSTE_VENTA_PAUSADA) !== "1" &&
      creditos.ok &&
      Number.isFinite(creditos.disponibles) &&
      creditos.disponibles > this.piso(ahora) + this.reservasCompras(ahora) - seLibera + cfg.reservaCargaCreditos + reserva;
    if (activa && activa.producto === producto.id) {
      // Mientras reserva (sin cargar, una hora desde el permiso, y cargada, 7 días desde el permiso o desde el primer
      // aviso de carga) se devuelve la misma: renovarla la contaría dos veces.
      if (compras.reservando(activa, ahora)) return { ok: true, accion: "devolver", compra: activa };
      const reserva = reservaDe(activa.primera);
      return hayLugar(reserva) ? { ok: true, accion: "renovar", compra: activa, reserva } : { ok: false, motivo: "sin-lugar" };
    }
    if (activa && activa.cargada !== null) return { ok: false, motivo: "compra-en-curso", compra: activa };
    const nueva = !compras.tuvo(usuario);
    // Cada compra que se da cuenta, también un cambio de producto: el tope de todos y el de la persona.
    if (compras.empezadasHoy(ahora) >= cfg.comprasQrDia || compras.empezadasHoyPor(usuario, ahora) >= COMPRAS_POR_PERSONA_DIA) return { ok: false, motivo: "tope-del-dia" };
    const primera = !compras.pagoLaPrimera(usuario);
    const reserva = reservaDe(primera);
    if (!hayLugar(reserva)) return { ok: false, motivo: "sin-lugar" };
    return { ok: true, accion: "dar", reserva, recargo: primera ? recargo.primera : recargo.siguientes, primera, nueva, cerrar: activa };
  }

  /**
   * Lo que `/v1/alta/estado` dice de la compra con QR: si podría empezar una ahora (`puede`, la lectura en vivo del
   * permiso de empezar, sin reservar nada, para el producto de su compra en curso o el que le toca: el primer paquete sin
   * acceso, el de diez con acceso), por qué no (`motivo`), la compra en curso (`abierta`), si alguna vez tuvo una
   * (`terminar`, la marca del permiso de terminar, que no vence: la orden que se salta la pausa y el piso sale solo
   * mientras la compra cargada reserva) y lo mínimo en bolivianos de una carga (`minimoBs`).
   */
  private compraQrDe(usuario: string, cuenta: string | null, creditos: Creditos, ahora: number): Record<string, unknown> {
    const compras = this.d.compras as ComprasQr;
    const activa = compras.activa(usuario, ahora);
    const precios = this.d.cfg.precios ?? [];
    const id = activa?.producto ?? (this.altaQueVale(usuario, cuenta) ? precios.find((p) => p.id !== "alta" && deCompraQr(p))?.id : "alta");
    const e = this.evaluarCompra(usuario, cuenta, precios.find((p) => p.id === id), creditos, ahora);
    const pendiente = compras.pendiente(usuario);
    return {
      puede: e.ok,
      motivo: e.ok ? null : e.motivo === "producto" ? "compras-cerradas" : e.motivo,
      abierta: activa ? compras.vista(activa) : null,
      terminar: compras.tuvo(usuario),
      minimoBs: this.d.cfg.cargaMinimoBs,
      // El recargo que va en toda orden suya mientras tenga una compra cargada sin pagar, o null.
      recargoPendiente: pendiente ? usdcTexto(pendiente.recargo) : null,
    };
  }

  async atenderCompra(accion: AccionCompra, p: PedidoAlta): Promise<Respuesta> {
    return accion === "cargar" ? this.cargar(p) : accion === "anular" ? this.anular(p) : this.empezar(p);
  }

  /**
   * `POST /v1/compra/empezar` `{producto}`: el permiso de empezar una compra con QR (ver `evaluarCompra`). Lo da, lo anota
   * con su hora y reserva sus créditos; si la persona ya tiene uno abierto de ese producto, devuelve el mismo sin
   * reservar de nuevo. `200 {permiso:{producto, desde, recargo, total, primera, cargada}}`. Lo que no: `503` con
   * `compras-cerradas`, `fondeo-diferido`, `fuera-del-piloto`, `tope-del-dia` o `sin-lugar`, `409 ya-tiene-acceso`,
   * `409 compra-en-curso {permiso}` (otra compra ya cargada) y `400 producto`.
   */
  async empezar(p: PedidoAlta): Promise<Respuesta> {
    const no = this.apagado();
    if (no) return no;
    // Cerrada, se contesta sin preguntarle la sesión a Pollar.
    const cerrada = this.compraCerrada();
    if (cerrada) return r(503, { motivo: cerrada });
    const ses = await this.sesion(p.token, p.ip);
    if (!ses.ok) return ses.r;
    const { usuario } = ses.s;
    const otra = this.cuentaDeOtro(ses.s);
    if (otra) return otra;
    const pedido = p.cuerpo && typeof p.cuerpo === "object" ? (p.cuerpo as { producto?: unknown }).producto : undefined;
    const producto = typeof pedido === "string" ? this.d.cfg.precios?.find((x) => x.id === pedido && deCompraQr(x)) : undefined;
    if (!producto) return r(400, { motivo: "producto" });
    const c = await this.cuentaDe(ses.s, this.d.cupos.altaDe(usuario));
    if (!c.ok) return r(502, { motivo: "pollar" });
    const creditos = await (this.d.pollar as Pollar).creditos();

    // Desde acá, sin await: mirar todo, reservar y anotar es una sola jugada.
    const ahora = this.reloj();
    const compras = this.d.compras as ComprasQr;
    const res = this.d.cupos.transaccion((): { ok: true; compra: FilaCompra; evento: string | null } | { ok: false; motivo: MotivoCompra; compra?: FilaCompra } => {
      const e = this.evaluarCompra(usuario, c.cuenta, producto, creditos, ahora);
      if (!e.ok) return e;
      if (e.accion === "devolver") return { ok: true, compra: e.compra, evento: null };
      if (e.accion === "renovar") {
        compras.renovar(e.compra.id, e.reserva, ahora);
        return { ok: true, compra: compras.porId(e.compra.id) as FilaCompra, evento: "compra-renovada" };
      }
      if (e.cerrar) compras.cerrar(e.cerrar.id, "cambio", ahora);
      return { ok: true, compra: compras.dar({ usuario, producto: producto.id, reserva: e.reserva, recargo: e.recargo, primera: e.primera, nueva: e.nueva }, ahora), evento: "compra-permiso" };
    });
    if (!res.ok) {
      if (res.motivo === "sin-lugar" || res.motivo === "tope-del-dia") this.registrar("compra-pausa", { motivo: res.motivo });
      return r(ESTADO_DE_COMPRA[res.motivo], res.compra ? { motivo: res.motivo, permiso: compras.vista(res.compra) } : { motivo: res.motivo });
    }
    if (res.evento) this.registrar(res.evento, { producto: producto.id, primera: res.compra.primera ? 1 : 0, nueva: res.compra.nueva ? 1 : 0 });
    return r(200, { permiso: compras.vista(res.compra) });
  }

  /**
   * `POST /v1/compra/cargar` `{producto, reemplazar?}`: el sitio avisa que va a crear la orden de carga. Si no contesta
   * 200, el sitio no la crea. Desde este aviso el recargo queda atado a la persona hasta que se pague: toda orden suya lo
   * lleva, y sus órdenes sin pagar que no lo llevan se reemplazan (un pago que llegue con su nota va a los sueltos, salvo
   * uno que ya estaba en camino: ver `Cobros.atribuir`). Antes se leen los pagos nuevos. Si una de esas órdenes sigue
   * viva (sin vencer), no se reemplaza sin preguntar: la persona pudo haberla pagado desde otra app y el pago todavía no
   * llegó. Sin `reemplazar: true` en el cuerpo, `409 orden-abierta {orden}` (la más nueva, como la muestra `/estado`), y
   * no se carga. Pide la compra con QR abierta, la persona en el piloto y su permiso abierto de ese producto, que todavía
   * reserve (sin cargar, una hora desde el permiso o su renovación, y cargada, 7 días desde el permiso o desde el primer
   * aviso). Avisar otra vez es lo mismo, pasados `AVISO_ESPERA_MS`
   * desde el último aviso que dio el sí: antes, `409 cargando {permiso, reintentarEn}` (otro equipo o pestaña ya está
   * creando la orden de carga). Como mucho `AVISOS_POR_COMPRA` avisos que dan el sí por compra en 7 días: después,
   * `409 tope-de-avisos {permiso}` (la persona puede pagar su orden con el recargo por otro medio, o la anula quien
   * opera). `200 {permiso}`. Lo que no: `404 sin-permiso`, `409 permiso-vencido {permiso}`
   * (con `/v1/compra/empezar` se renueva), `409 compra-en-curso {permiso}`, `409 cargando {permiso, reintentarEn}`,
   * `409 ya-tiene-acceso`, `409 orden-con-pago` (una orden suya ya recibió algo), `409 orden-abierta {orden}`, `503` con
   * `compras-cerradas`, `fondeo-diferido` o `fuera-del-piloto`, `502 red` (Horizon no contestó y tiene órdenes sin pagar)
   * y `400 producto`.
   */
  async cargar(p: PedidoAlta): Promise<Respuesta> {
    const no = this.apagado();
    if (no) return no;
    // Cerrada, se contesta sin preguntarle la sesión a Pollar.
    const cerrada = this.compraCerrada();
    if (cerrada) return r(503, { motivo: cerrada });
    const ses = await this.sesion(p.token, p.ip);
    if (!ses.ok) return ses.r;
    const { usuario } = ses.s;
    const otra = this.cuentaDeOtro(ses.s);
    if (otra) return otra;
    const pedido = p.cuerpo && typeof p.cuerpo === "object" ? (p.cuerpo as { producto?: unknown }).producto : undefined;
    const producto = typeof pedido === "string" ? this.d.cfg.precios?.find((x) => x.id === pedido && deCompraQr(x)) : undefined;
    if (!producto) return r(400, { motivo: "producto" });
    // Solo un `true` de verdad: la persona dijo que no pagó su orden de antes.
    const conReemplazo = p.cuerpo && typeof p.cuerpo === "object" ? (p.cuerpo as { reemplazar?: unknown }).reemplazar === true : false;
    const c = await this.cuentaDe(ses.s, this.d.cupos.altaDe(usuario));
    if (!c.ok) return r(502, { motivo: "pollar" });
    const cobros = this.d.cobros as Cobros;
    // Un pago que todavía no se leyó no tiene que quedar en una orden que se reemplaza: sin Horizon, no se carga.
    if (cobros.ordenesSinPagar(usuario).length && !(await (this.d.lector as LectorDeCobros).leer()).ok) return r(502, { motivo: "red" });

    // Desde acá, sin await: mirar, reemplazar y marcar la carga es una sola jugada.
    const ahora = this.reloj();
    const compras = this.d.compras as ComprasQr;
    if (!compras.enPiloto(c.cuenta)) return r(503, { motivo: "fuera-del-piloto" });
    if (producto.id === "alta" && this.altaQueVale(usuario, c.cuenta)) return r(409, { motivo: "ya-tiene-acceso" });
    const res = this.d.cupos.transaccion((): { estado: number; cuerpo: Record<string, unknown>; nueva?: boolean } => {
      const a = compras.activa(usuario, ahora);
      if (!a) return { estado: 404, cuerpo: { motivo: "sin-permiso" } };
      if (a.producto !== producto.id) return { estado: 409, cuerpo: { motivo: "compra-en-curso", permiso: compras.vista(a) } };
      if (!compras.reservando(a, ahora)) return { estado: 409, cuerpo: { motivo: "permiso-vencido", permiso: compras.vista(a) } };
      // Un aviso por vez: un 409 no corre la ventana, solo un sí.
      const ultimo = compras.ultimoAviso(a);
      if (ultimo !== null && ahora - ultimo < AVISO_ESPERA_MS) return { estado: 409, cuerpo: { motivo: "cargando", permiso: compras.vista(a), reintentarEn: ultimo + AVISO_ESPERA_MS } };
      // Cada sí deja crear otra orden de carga y la reserva cuenta una sola: como mucho AVISOS_POR_COMPRA en 7 días.
      if (compras.avisosDe(a.id, ahora) >= AVISOS_POR_COMPRA) return { estado: 409, cuerpo: { motivo: "tope-de-avisos", permiso: compras.vista(a) } };
      const viejas = cobros.ordenesSinPagar(usuario).filter((o) => cobros.recargoDe(o.id)?.compra !== a.id);
      if (viejas.some((o) => cobros.recibido(o.id) > 0)) return { estado: 409, cuerpo: { motivo: "orden-con-pago" } };
      // La más nueva que sigue viva: se pregunta antes de reemplazarla (`viejas` va de la más vieja a la más nueva).
      const viva = viejas.filter((o) => o.vence > ahora).at(-1);
      if (viva && !conReemplazo) return { estado: 409, cuerpo: { motivo: "orden-abierta", orden: this.resumenDeOrden(viva) } };
      for (const o of viejas) cobros.reemplazar(o.id, `compra:${a.id}`, ahora);
      const nueva = a.cargada === null;
      compras.marcarCargada(a.id, ahora);
      return { estado: 200, cuerpo: { permiso: compras.vista(compras.porId(a.id) as FilaCompra) }, nueva };
    });
    if (res.nueva) this.registrar("compra-cargada", { producto: producto.id });
    return r(res.estado, res.cuerpo);
  }

  /**
   * `POST /v1/compra/anular` `{producto}`: la persona suelta la RESERVA de su compra cargada, NO el recargo. El sitio lo
   * pide cuando la orden de carga falló después del aviso y no hubo QR (o el aviso terminó sin respuesta y la relectura
   * no encontró ninguna carga): así sus créditos dejan de estar apartados. La compra sigue abierta con su recargo
   * (`ComprasQr.soltarReserva`): toda orden suya lo lleva, del producto que sea, hasta que una se pague o la anule
   * administración (`cupones.mjs compra anular`), y reintentar es `empezar` (renueva esta misma compra) y `cargar`.
   * Después de anular, `/v1/alta/estado` trae `compraQr.abierta` con `cargada: true`, `compraQr.recargoPendiente` con el
   * recargo y `compraQr.puede` en true (ver `compras-anular-forma.test.ts`). Solo hasta `ANULAR_COMPRA_MS` desde el
   * último aviso que dio el sí, con ninguna orden suya con algo recibido y como mucho `ANULACIONES_POR_SEMANA` veces en
   * 7 días; pasado eso, la anula administración. Si tiene órdenes con el recargo sin pagar, primero se leen los pagos
   * nuevos. No mira la compra con QR prendida, el piloto ni el piso. `200 {anulada:true, repetido:false}`; pedirlo otra
   * vez, `repetido:true`. Lo que no: `404 sin-compra` (no tiene una compra cargada sin pagar), `409 plazo-vencido`,
   * `409 compra-en-curso {permiso}` (su compra es de otro producto), `409 orden-con-pago`, `409 tope-de-anulaciones`,
   * `502 red` (Horizon no contestó y tiene órdenes sin pagar) y `400 producto`.
   */
  async anular(p: PedidoAlta): Promise<Respuesta> {
    const no = this.apagado();
    if (no) return no;
    const ses = await this.sesion(p.token, p.ip);
    if (!ses.ok) return ses.r;
    const { usuario } = ses.s;
    const otra = this.cuentaDeOtro(ses.s);
    if (otra) return otra;
    const compras = this.d.compras;
    if (!compras) return r(503, { motivo: "compras-cerradas" });
    const producto = p.cuerpo && typeof p.cuerpo === "object" ? (p.cuerpo as { producto?: unknown }).producto : undefined;
    if (typeof producto !== "string" || !PRODUCTOS_DE_COMPRA.has(producto)) return r(400, { motivo: "producto" });
    // Un pago que todavía no se leyó no tiene que quedar en una orden que se cierra: sin Horizon, no se anula.
    const sinPagar = () => {
      const c = compras.pendiente(usuario);
      return c !== null && compras.ordenesSinPagarDe(c.id).length > 0;
    };
    const leido = sinPagar();
    if (leido && !(this.d.lector && (await this.d.lector.leer()).ok)) return r(502, { motivo: "red" });

    // Desde acá, sin await: mirar y anular es una sola jugada.
    const ahora = this.reloj();
    const res = this.d.cupos.transaccion((): { estado: number; cuerpo: Record<string, unknown>; soltada?: boolean } => {
      const c = compras.pendiente(usuario);
      if (!c) {
        const u = compras.ultima(usuario);
        return u && u.producto === producto && u.motivo === "anulada" ? { estado: 200, cuerpo: { anulada: true, repetido: true } } : { estado: 404, cuerpo: { motivo: "sin-compra" } };
      }
      if (c.producto !== producto) return { estado: 409, cuerpo: { motivo: "compra-en-curso", permiso: compras.vista(c) } };
      // Ya soltada: lo mismo, sin mirar el plazo ni contar otra anulación.
      if (c.reserva <= 0) return { estado: 200, cuerpo: { anulada: true, repetido: true } };
      if (ahora - (compras.ultimoAviso(c) as number) > ANULAR_COMPRA_MS) return { estado: 409, cuerpo: { motivo: "plazo-vencido" } };
      if (!leido && sinPagar()) return { estado: 502, cuerpo: { motivo: "red" } };
      // Se suelta la reserva y no el recargo: el recargo lo suelta solo administración.
      const a = compras.soltarReserva(c.id, usuario, ahora);
      if (!a.ok) return a.motivo === "compra" || a.motivo === "compra-pagada" ? { estado: 404, cuerpo: { motivo: "sin-compra" } } : { estado: 409, cuerpo: { motivo: a.motivo } };
      return { estado: 200, cuerpo: { anulada: true, repetido: a.repetido }, soltada: !a.repetido };
    });
    if (res.soltada) this.registrar("compra-soltada", { producto });
    return r(res.estado, res.cuerpo);
  }

  /**
   * `POST /v1/alta/cupon`: canjea un cupón para la persona de la sesión. El mismo cupón otra vez es lo mismo (sin gastar
   * otro uso). Un código que no vale le suma un fallido a la persona y a la dirección; pasado el tope de cualquiera de
   * los dos, el canje da `429 intentos` (la dirección frena solo el canje, nunca `/estado`). Con el alta atada a otra
   * cuenta que la de esta sesión, `409 cuenta-de-otro` sin canjear ni escribir nada.
   */
  async cupon(p: PedidoAlta): Promise<Respuesta> {
    const no = this.apagado();
    if (no) return no;
    const ses = await this.sesion(p.token, p.ip);
    if (!ses.ok) return ses.r;
    const { usuario } = ses.s;
    const otra = this.cuentaDeOtro(ses.s);
    if (otra) return otra;
    const trabado = this.porUsuario.trabado(usuario) ?? this.codigosPorIp.trabado(grupoDeIp(p.ip));
    if (trabado !== null) return r(429, { motivo: "intentos", reintentarEn: trabado });
    const codigo = normalizar(p.cuerpo && typeof p.cuerpo === "object" ? (p.cuerpo as { cupon?: unknown }).cupon : undefined);
    if (!codigo) {
      this.fallido(usuario, p.ip);
      return r(400, { motivo: "forma" });
    }
    const h = await huella(codigo, this.d.cuponSecreto as string);
    const suya = this.d.cupos.altaDe(usuario);
    const c = await this.cuentaDe(ses.s, suya);
    if (!c.ok) return r(502, { motivo: "pollar" });
    const cuenta = c.cuenta;
    // El saldo se lee antes (con su memoria de 60 s); si el canje resulta repetido, ni se mira. Con la llave prendida, el correo
    // de la persona ata el lote a ella también con la llave: el que la memoria ya sabe, o, solo si una persona de la llave ya
    // canjeó ese lote y nada de lo que se sabe la ata, su ficha, a la vez que el saldo. Un código que no sirve o uno repetido
    // nunca pide la ficha. Si no se pudo leer ahora, el canje sale como antes y queda anotado.
    const conLaLlave = !!this.d.huellaDeCorreo;
    const enLaMemoria = conLaLlave ? this.correoEnLaMemoria(usuario) : undefined;
    const leer = conLaLlave && enLaMemoria === undefined && this.d.altas.pideElCorreoParaCanjear(h, usuario, this.reloj());
    const [abierta, creditos, leido] = await Promise.all([
      this.abierta(cuenta, suya),
      (this.d.pollar as Pollar).creditos(),
      leer ? this.correoDelRegalo(usuario) : Promise.resolve(undefined),
    ]);
    const correo = enLaMemoria ?? leido;
    // Hacía falta su correo para saber si el lote ya se usó con la llave y la ficha no se pudo leer ahora: no se canjea a ciegas
    // (#570). El cupón no se gasta ni cuenta como intento fallido, y la persona prueba de nuevo en un momento.
    if (leer && leido === "pendiente") {
      this.registrar("canje-sin-huella", { motivo: "reintentar" });
      return r(502, { motivo: "pollar" });
    }

    // Desde acá, sin await: el canje comprueba, mira el piso y gasta en una transacción.
    const ahora = this.reloj();
    // Lo de arriba se decidió antes de esperar el saldo: si mientras tanto alguien de la llave canjeó ese lote, ahora sí haría falta
    // su correo, y no se leyó. Se decide otra vez, ya sin esperas hasta el canje, y no se canjea a ciegas (#570).
    if (conLaLlave && correo === undefined && this.d.altas.pideElCorreoParaCanjear(h, usuario, ahora)) {
      this.registrar("canje-sin-huella", { motivo: "reintentar" });
      return r(502, { motivo: "pollar" });
    }
    const pausa: { motivo: MotivoPausa | null } = { motivo: null };
    const freno = (x: { sorteos: number; altaNueva: boolean }) => {
      pausa.motivo = this.pausa(creditos, this.d.cfg.creditosPorSorteo * x.sorteos + (x.altaNueva ? this.d.cfg.creditosPorAlta : 0), ahora);
      return pausa.motivo ? ("altas-pausadas" as const) : null;
    };
    // Con la llave prendida y sus tablas (la huella del correo), un lote tampoco se canjea otra vez con la llave.
    const huellaDelCorreo = typeof correo === "object" ? correo.huella : null;
    const res = this.d.altas.canjear({ huella: h, usuario, cuenta, freno, conLaLlave, correo: huellaDelCorreo }, ahora);
    if (pausa.motivo) this.registrar("alta-pausa", { motivo: pausa.motivo });
    // Un canje bueno sin el correo sabido: si ya se leyó y no dio uno, queda anotado; si no se leyó, se lee de fondo.
    if (res.ok && !res.repetido && conLaLlave && huellaDelCorreo === null) {
      if (typeof correo === "string") this.registrar("canje-sin-huella", { motivo: correo });
      else this.anotarCorreoDeFondo(usuario, res.lote);
    }
    if (!res.ok) {
      if (FALLIDOS.has(res.motivo)) this.fallido(usuario, p.ip);
      if (res.motivo === "cuenta-de-otro") this.registrar("error-alta", { motivo: "cuenta-de-otro" });
      return r(ESTADO_DEL_ERROR[res.motivo] ?? 400, res.motivo === "cupon-vencido" ? { motivo: res.motivo, vence: res.vence } : { motivo: res.motivo });
    }
    if (abierta) this.d.cupos.marcarAbierta(usuario, ahora);
    if (!res.repetido) this.registrar("alta-canje", { lote: res.lote, sorteos: res.sorteosSumados, altaNueva: res.altaNueva ? 1 : 0 });
    return r(200, { ok: true, repetido: res.repetido, sorteosSumados: res.sorteosSumados, sorteos: this.sorteos(usuario, cuenta, ahora), sigue: this.sigue(cuenta, abierta) });
  }

  /**
   * `POST /v1/alta/organizadora` (lo llama la sala con su secreto, que ya miró el Worker): con la comisión de una campaña pagada,
   * admite la cuenta de quien organiza en el libro con sus sorteos de `ORGANIZADORA_SORTEOS` por `ORGANIZADORA_DIAS` días. El mismo
   * evento con la misma cuenta es lo mismo (`ya`), sin sumar. Mira el mismo piso de créditos y la misma pausa que el canje de un
   * cupón: `503 apagada` si frenan, sin escribir nada. Con `APARTAR_PAGADO`, los créditos no frenan: la sala llama con el pago ya visto en
   * la red, y a quien pagó no se le niega su sorteo porque falte cargar. Queda en el registro, y el margen de `estado` lo dice. `429 cupo` pasado el tope de cuentas del día, `409 evento-usado` si ese
   * evento ya dio su acceso a otra cuenta, y `409 evento-devuelto` si Tinkazo devolvió su inscripción.
   */
  async organizadora(p: PedidoDeOrganizadora): Promise<Respuesta> {
    const { cfg } = this.d;
    const lim = cfg.organizadoras;
    if (this.apagado() || !lim) return r(503, { motivo: "apagada" });
    const abierta = await this.abierta(p.cuenta, this.d.cupos.altaDeCuenta(p.cuenta));
    // El saldo se lee antes (con su memoria de 60 s); si el acceso resulta repetido, ni se mira.
    const creditos = await (this.d.pollar as Pollar).creditos();

    // Desde acá, sin await: mirar los topes, el piso y escribir es una sola jugada.
    const ahora = this.reloj();
    const regla = this.d.cupos.apartado?.regla ?? null;
    const pausa: { motivo: MotivoPausa | null } = { motivo: null };
    const freno = (x: { sorteos: number; altaNueva: boolean }) => {
      const suyo = regla ? regla.evento * x.sorteos + regla.premio * (p.premios ?? 0) : 0;
      pausa.motivo = this.pausa(creditos, cfg.creditosPorSorteo * x.sorteos + (x.altaNueva ? cfg.creditosPorAlta : 0) + suyo, ahora, this.colchonDeQuienPago());
      return pausa.motivo && (!regla || pausa.motivo === "a-mano") ? ("altas-pausadas" as const) : null;
    };
    const res = this.d.altas.admitirOrganizadora(
      { cuenta: p.cuenta, evento: p.evento, sorteos: lim.sorteos, dias: lim.dias, topeDia: lim.porDia, abierta, freno },
      ahora,
    );
    if (!res.ok) {
      if (res.motivo === "altas-pausadas") {
        this.registrar("alta-pausa", { motivo: pausa.motivo ?? "piso", donde: "organizadora" });
        return r(503, { motivo: "apagada", detalle: "pausa" });
      }
      if (res.motivo === "evento-usado") return r(409, { motivo: "evento-usado" });
      // La inscripción de ese evento se devolvió: la sala no recibe acceso y no firma.
      if (res.motivo === "evento-devuelto") return r(409, { motivo: "evento-devuelto" });
      return r(429, { motivo: "cupo", liberaEn: res.liberaEn });
    }
    if (pausa.motivo) this.registrar("alta-pausa", { motivo: pausa.motivo, donde: "organizadora-pagada" });
    // Lo suyo queda apartado en la misma jugada. Con el acceso de antes, solo se completan los premios que faltaban saber.
    this.d.cupos.apartado?.anotar(p.evento, p.premios ?? null, !res.ya, ahora, p.sorteo);
    // Sin la cuenta ni el evento: nada de esto vuelve al registro.
    if (!res.ya) this.registrar("alta-organizadora", { altaNueva: res.altaNueva ? 1 : 0 });
    return r(200, { ok: true, ya: res.ya });
  }

  /**
   * `POST /v1/alta/organizadora/devuelto` (lo llama la sala con su secreto, que ya miró el Worker): dice si Tinkazo devolvió la
   * inscripción de ese evento. Solo lee: no da acceso, no cuenta contra ningún tope, no mira el piso de créditos ni la pausa, y no
   * escribe nada. Que esté prendida lo decide la puerta del Worker, con la misma regla de la ruta del acceso.
   */
  eventoDevuelto(evento: string): Respuesta {
    return r(200, { devuelto: this.d.altas.eventoDevuelto(evento) });
  }

  private fallido(usuario: string, ip: string): void {
    this.porUsuario.fallo(usuario);
    this.codigosPorIp.fallo(grupoDeIp(ip));
  }

  /**
   * Lo que usan el cupón, la orden y el pago con la llave de quien organiza (`llave/comprado.ts`, #552): el mismo secreto de los
   * cupones, el mismo freno de intentos por persona y por conexión (un intento que falla por un camino cuenta también en el otro),
   * las órdenes, la lectura de los pagos y la lista del piloto. Fuera de la red principal o sin las altas, nada: esas rutas
   * contestan 503. Ni la sesión ni los créditos del proveedor: lo de la llave no los usa.
   */
  paraLaLlave(): DependenciasDeComprado {
    const { cfg, cobros, lector, cuponSecreto } = this.d;
    const prendida = cfg.red === "mainnet" && cfg.altas;
    return {
      cuponSecreto: prendida && cuponSecreto && cuponSecreto.length >= SECRETO_MINIMO ? cuponSecreto : null,
      cobros: prendida && cobros && cfg.cuentaCobros ? cobros : null,
      lector: prendida && lector ? lector : null,
      destino: cfg.cuentaCobros,
      intentos: {
        trabado: (usuario, ip) => this.porUsuario.trabado(usuario) ?? this.codigosPorIp.trabado(grupoDeIp(ip)),
        fallido: (usuario, ip) => this.fallido(usuario, ip),
      },
      ventaAbierta: () => cfg.altasPago && !this.sinColumnas(),
      // La persona de la llave no tiene una cuenta G en la lista: con una lista puesta queda afuera, con `todos` o sin lista no.
      fueraDelPiloto: () => this.fueraDelPiloto(null),
      ...(this.d.alCrearOrden ? { alCrearOrden: this.d.alCrearOrden } : {}),
    };
  }

  /**
   * Quién compra con el QR de un banco (`qr-banco/`) con su sesión del proveedor, y los frenos de una venta nueva para esa persona:
   * los de una orden en dólares (la venta pausada, el piloto, la pausa y el piso de créditos). Los créditos se leen recién al pedir
   * el freno: preguntar cómo va una compra no los necesita. `piloto` es la lista propia del QR: con ella, la de los dólares no se mira.
   */
  async paraElQr(token: string | null, ip: string, piloto: Pick<ReadonlySet<string>, "has"> | null = null): Promise<QuienCompra> {
    const no = this.apagado();
    if (no) return { ok: false, r: no };
    const ses = await this.sesion(token, ip);
    if (!ses.ok) return ses;
    const { usuario } = ses.s;
    return {
      ok: true,
      usuario,
      freno: async () => {
        const otra = this.cuentaDeOtro(ses.s);
        if (otra) return { ok: false, r: otra };
        const c = await this.cuentaDe(ses.s, this.d.cupos.altaDe(usuario));
        if (!c.ok) return { ok: false, r: r(502, { motivo: "pollar" }) };
        const creditos = await (this.d.pollar as Pollar).creditos();
        return {
          ok: true,
          mirar: (sorteos, ahora) => {
            const { cfg, cupos } = this.d;
            if (this.sinColumnas() || cupos.ajuste(AJUSTE_VENTA_PAUSADA) === "1") return "venta-pausada";
            if (piloto ? !piloto.has(c.cuenta ?? "") : this.fueraDelPiloto(c.cuenta)) return "fuera-del-piloto";
            const costo = cfg.creditosPorSorteo * sorteos + (cupos.altaDe(usuario) === null ? cfg.creditosPorAlta : 0);
            return this.pausa(creditos, costo, ahora, this.reservaDeVenta(ahora, null)) ? "altas-pausadas" : null;
          },
        };
      },
    };
  }

  // ---------- el alta de quien ganó ----------

  /**
   * Por qué el alta de quien ganó no se atendería: `config` (apagada en la configuración, sin el contrato, sin la tabla o sin
   * cómo leer un sorteo) o `pausado` (la pausa de administración, `pagos/pausar`). null si se atiende.
   */
  private porQueNoElPremio(): "config" | "pausado" | null {
    const { cfg, cupos, altasPremio, leerSorteo } = this.d;
    if (!cfg.altasPremio || cfg.contractId === null || !altasPremio || !leerSorteo || !altasPremio.disponible()) return "config";
    if (cfg.altasPremioSoloEmpresa && !this.d.altasPagadas?.disponible()) return "config";
    return cupos.ajuste(AJUSTES_DE_PAUSA["alta-premio"]) === "1" ? "pausado" : null;
  }

  /**
   * Si el portero atendería ahora el alta de quien ganó, con su pausa y con la de las altas a mano (con esa, la ruta contesta
   * `503 altas-pausadas`). Es lo que le dice `/cupo` al sitio. El piso de créditos no se mira acá: pide leer los créditos.
   */
  altaPremioAtiende(): boolean {
    return this.apagado() === null && this.porQueNoElPremio() === null && this.d.cupos.ajuste(AJUSTE_PAUSA) !== "1";
  }

  /**
   * Lo que `/estado` dice del alta de quien ganó: si la configuración la prende, cuántas se dieron en las últimas 24 horas y si
   * llegaron al 80 por ciento del tope del día (`cercaDelTope`), para subirlo en caliente o mirar quién las pide antes de que los
   * ganadores de verdad se queden afuera. Sin la tabla, o si no se puede leer, cero: nunca hace fallar al estado.
   */
  altaPremioDelEstado(): { prendido: boolean; hoy: number; cercaDelTope: boolean } {
    const prendido = this.d.cfg.altasPremio;
    try {
      const hoy = this.d.altasPremio?.disponible() ? this.d.altasPremio.hoy(this.reloj()) : 0;
      return { prendido, hoy, cercaDelTope: cercaDelTope(hoy, this.topeDeAltasPremio()) };
    } catch {
      return { prendido, hoy: 0, cercaDelTope: false };
    }
  }

  /**
   * Si el alta que se acaba de dar hizo que las del día llegaran al 80 por ciento del tope, lo anota una vez (solo cifras): la
   * vigilancia y quien opera lo ven sin esperar a mirar `/estado`. Nunca hace fallar al alta.
   */
  private avisarSiCruzaElTope(ahora: number, tope: number): void {
    try {
      const hoy = this.d.altasPremio?.hoy(ahora) ?? 0;
      if (cercaDelTope(hoy, tope) && !cercaDelTope(hoy - 1, tope)) {
        this.registrar("alerta-altas-premio", { hoy, tope });
      }
    } catch {
      // Contar las del día no es razón para que el alta dé error: ya se escribió.
    }
  }

  /** El tope de las altas de quien ganó en 24 horas que vale ahora: el ajuste en caliente o la variable, siempre con su techo. */
  private topeDeAltasPremio(): number {
    const { cfg, cupos } = this.d;
    return topeEnCaliente(cupos.ajuste(AJUSTE_ALTAS_PREMIO_DIA), cfg.altasPremioDia, TECHO_ALTAS_PREMIO_DIA);
  }

  /** Las cuentas del portero, que nunca pueden ser la de quien ganó: la que paga, la sorteadora y la de cobros. */
  private cuentasDelPortero(): string[] {
    const { cfg, cuentaPatrocinadora } = this.d;
    return [cuentaPatrocinadora ?? null, cfg.cuentaSorteadora, cfg.cuentaCobros].filter((c): c is string => c !== null);
  }

  /**
   * `POST /v1/alta/premio` `{sorteo, puesto, cuenta}`: quien organiza un sorteo, con su sesión de Google, nombra la cuenta que
   * salió en un puesto, y esa cuenta entra al libro con un alta propia (motivo `premio`, sin sorteos): puede activarse y recibir
   * su premio, pero no sellar ni sortear. Solo con `ALTAS_PREMIO=1`. El portero no puede saber quién ganó (el contrato guarda la
   * huella de la lista, no las cuentas): lo único que comprueba es que quien lo pide organizó ese sorteo, que ya se sorteó, que
   * el puesto existe y que el sello lo pagó el portero. Una vez por contrato, sorteo y puesto.
   *
   * El orden: la forma del cuerpo, la sesión, lo que ya se hizo (una llamada repetida no llega a la red), el sorteo (que sea de
   * quien pregunta, sorteado, con ese puesto y respaldado por un sello del portero), recién entonces si la cuenta ya tiene acceso
   * o ya existe en la red (así nadie se entera de eso por un sorteo ajeno, y con su tope por sorteo, `CONSULTAS_PREMIO_DE_MAS`,
   * así tampoco se pregunta sin fin con uno propio), y los créditos. Después, sin ningún `await`, una sola
   * transacción mira los topes y el piso de créditos y escribe (`AltasPorPremio.admitir`).
   */
  async premio(p: PedidoAlta): Promise<Respuesta> {
    const no = this.apagado();
    if (no) return no;
    const porQue = this.porQueNoElPremio();
    const { cfg, cupos, altasPremio, leerSorteo } = this.d;
    const contrato = cfg.contractId;
    if (porQue || !altasPremio || !leerSorteo || contrato === null) return r(503, { motivo: "apagado", detalle: porQue ?? "config" });
    const pedido = leerPedidoDePremio(p.cuerpo);
    if (!pedido.ok) return r(400, { motivo: "forma", detalle: pedido.detalle });

    const ses = await this.sesion(p.token, p.ip);
    if (!ses.ok) return ses.r;
    const { usuario } = ses.s;
    const otra = this.cuentaDeOtro(ses.s);
    if (otra) return otra;
    const c = await this.cuentaDe(ses.s, cupos.altaDe(usuario));
    if (!c.ok) return r(502, { motivo: "pollar" });
    const organizador = c.cuenta;
    if (!organizador || !cupos.estaEnElLibro(organizador)) return r(403, { motivo: "sin-acceso" });
    if (pedido.cuenta === organizador) return r(400, { motivo: "forma", detalle: "propia" });
    if (this.cuentasDelPortero().includes(pedido.cuenta)) return r(400, { motivo: "forma", detalle: "del-portero" });

    // Lo que ya se hizo se contesta sin ir a la red. Solo vale para quien lo hizo: el sorteo de otro organizador sigue el camino
    // de abajo y da `sorteo-ajeno`, sin contar si ese puesto ya se dio.
    const previa = altasPremio.buscar(contrato, pedido.sorteo, pedido.puesto);
    if (previa && previa.organizador === organizador) {
      return previa.cuenta === pedido.cuenta ? r(200, { estado: "admitida", repetido: true }) : r(409, { motivo: "puesto-usado" });
    }

    // Primero el sorteo: que exista, sea de quien pregunta, esté sorteado, tenga ese puesto y lo respalde un sello del portero.
    // Recién después se dice si la cuenta ya tiene acceso o ya existe en la red: si no, cualquier cuenta del libro sabría, de
    // cualquier cuenta G, si usa Tinkazo o si existe, y cada pregunta gastaría una lectura de la red.
    let sorteo: SorteoEnRed | null;
    try {
      sorteo = await leerSorteo(organizador, pedido.id);
    } catch (e) {
      if (e instanceof ErrorDeRed) return r(502, { motivo: "red" });
      throw e;
    }
    if (sorteo === null) return r(403, { motivo: "sorteo-ajeno", detalle: "no-existe" });
    if (sorteo.organizador !== organizador) return r(403, { motivo: "sorteo-ajeno", detalle: "otro-organizador" });
    if (!sorteo.sorteado) return r(409, { motivo: "sin-sortear" });
    if (pedido.puesto >= sorteo.ganadores) return r(400, { motivo: "puesto" });
    // El sello tiene que respaldar ESTE sorteo (el portero pagó su `draw` con él): otro sorteo igual sellado por fuera no tiene
    // sello y da no-es-nuestro. Un sello de antes de que se guardara a qué sorteo respalda tampoco vale. El sello va a la fila.
    const sello = cupos.selloDelSorteo(contrato, pedido.sorteo, sorteo);
    if (sello === null) return r(403, { motivo: "no-es-nuestro" });

    // Lo que se dice de una cuenta sin darle un alta tiene su tope por sorteo (`CONSULTAS_PREMIO_DE_MAS`). El lugar se toma antes
    // de mirar la cuenta, así pedidos a la vez no lo pasan, y vuelve si al final no se dijo nada de ella sin darle un alta. Un no
    // por un tope o por la pausa llega después de mirarla, así que también dice algo: gasta un lugar la primera vez que se pregunta
    // por esa cuenta, y no al repetirla (quien organiza vuelve a probar con la misma ganadora cuando la pausa termina).
    const clave = `${contrato}:${pedido.sorteo}`;
    if (!this.tomarConsulta(clave, sorteo.ganadores)) return r(429, { motivo: "cupo", que: "sorteo" });
    const alta = { contrato, sorteo: pedido.sorteo, puesto: pedido.puesto, cuenta: pedido.cuenta, organizador, ganadores: sorteo.ganadores, sello };
    let revela = false;
    try {
      const fin = await this.nombrarGanador(alta, altasPremio);
      revela = this.gastaConsulta(clave, pedido.cuenta, fin);
      return fin.respuesta;
    } finally {
      if (!revela) this.devolverConsulta(clave);
    }
  }

  /**
   * El final del alta de quien ganó, con el sorteo ya comprobado: si la cuenta ya tiene acceso o ya existe en la red, y si no, los
   * créditos y el alta. `revela` dice si la respuesta contó algo de la cuenta sin darle un alta: eso es lo que gasta el tope por
   * sorteo de `CONSULTAS_PREMIO_DE_MAS`. `negada`: no hubo alta por un tope o por la pausa, después de mirar la cuenta.
   */
  private async nombrarGanador(alta: PedidoDeAltaPorPremio, altasPremio: AltasPorPremio): Promise<{ respuesta: Respuesta; revela: boolean; negada?: true }> {
    const { cfg, cupos } = this.d;
    const yaTiene = { respuesta: r(200, { estado: "ya-tiene-acceso" }), revela: true };
    const fin = (respuesta: Respuesta) => ({ respuesta, revela: false });
    if (cupos.estaEnElLibro(alta.cuenta) || cupos.altaDeCuenta(alta.cuenta) !== null || cupos.altaDe(`cuenta:${alta.cuenta}`) !== null) {
      return yaTiene;
    }
    // Una cuenta que ya existe en la red no necesita activarse: la línea del dólar digital la pide el proveedor solo. Si la red no
    // contesta, se toma como que no existe: lo peor es apartar créditos de más.
    if (await this.abierta(alta.cuenta, null)) return { respuesta: r(200, { estado: "no-hace-falta" }), revela: true };
    // El saldo se lee antes (con su memoria de 60 s); si el alta resulta repetida, ni se mira.
    const creditos = await (this.d.pollar as Pollar).creditos();

    // Desde acá, sin await: mirar los topes, el piso y escribir es una sola jugada.
    const ahora = this.reloj();
    const pausa: { motivo: MotivoPausa | null } = { motivo: null };
    const freno = () => {
      // Quien ganó en un evento pagado puede usar lo que se apartó para sus premios, y tampoco espera por el colchón de lo gratis.
      const suyo = cupos.apartado?.premiosDe(alta.organizador, ahora) ?? 0;
      pausa.motivo = this.pausa(creditos, cfg.creditosPorAlta, ahora, suyo > 0 ? this.colchonDeQuienPago() - suyo : 0);
      return pausa.motivo ? ("altas-pausadas" as const) : null;
    };
    const altasPremioDia = this.topeDeAltasPremio();
    const res = altasPremio.admitir(alta, ahora, { altasPremioDia }, freno, cfg.altasPremioSoloEmpresa ? this.d.altasPagadas : null);
    if (!res.ok) {
      if (res.motivo === "altas-pausadas") {
        this.registrar("alta-pausa", { motivo: pausa.motivo ?? "piso", donde: "premio" });
        return { ...fin(r(503, { motivo: "altas-pausadas" })), negada: true };
      }
      if (res.motivo === "puesto-usado") return fin(r(409, { motivo: "puesto-usado" }));
      // Sin un evento pagado detrás. No va con un motivo que el sitio guarda para siempre (`sin-acceso`): si se apaga la llave o quien
      // opera da el acceso a mano, al recargar el sitio vuelve a preguntar y quien ganó recibe su cuenta.
      if (res.motivo === "sin-evento") return { ...fin(r(429, { motivo: "cupo", que: "evento", detalle: "sin-evento" })), negada: true };
      const cuerpo = res.que === "sorteo" || res.que === "evento" ? { motivo: "cupo", que: res.que } : { motivo: "cupo", que: res.que, liberaEn: res.liberaEn };
      return { ...fin(r(429, cuerpo)), negada: true };
    }
    if (res.estado === "ya-tiene-acceso") return yaTiene;
    // Sin la cuenta, el sorteo ni el puesto: nada de esto vuelve a la bitácora.
    if (!res.repetido) {
      this.registrar("alta-premio");
      this.avisarSiCruzaElTope(ahora, altasPremioDia);
    }
    return fin(r(200, { estado: "admitida", repetido: res.repetido }));
  }

  /**
   * Toma un lugar del tope de lo que se dice de una cuenta sin darle un alta, en ese sorteo: los ganadores más
   * `CONSULTAS_PREMIO_DE_MAS` en 24 horas desde la primera. false si ya no queda.
   */
  private tomarConsulta(clave: string, ganadores: number): boolean {
    const ahora = this.reloj();
    if (this.consultasPorSorteo.size > LIMPIAR_CONSULTAS_DESDE) {
      for (const [k, c] of this.consultasPorSorteo) {
        if (ahora - c.desde >= DIA_MS) this.consultasPorSorteo.delete(k);
      }
    }
    const previa = this.consultasPorSorteo.get(clave);
    const actual = previa && ahora - previa.desde < DIA_MS ? previa : { desde: ahora, n: 0, negadas: new Set<string>() };
    if (actual.n >= ganadores + CONSULTAS_PREMIO_DE_MAS) {
      this.consultasPorSorteo.set(clave, actual);
      return false;
    }
    this.consultasPorSorteo.set(clave, { ...actual, n: actual.n + 1 });
    return true;
  }

  /**
   * Si esta respuesta gasta su lugar: las que dicen algo de la cuenta sin darle un alta (`revela`) y las que le dicen que no por un
   * tope o por la pausa (`negada`). Una cuenta a la que ya se le dijo que no en la ventana de ese sorteo ya gastó el suyo: ni
   * repetirla ni que después reciba otra respuesta gasta otro.
   */
  private gastaConsulta(clave: string, cuenta: string, fin: { revela: boolean; negada?: true }): boolean {
    const negadas = this.consultasPorSorteo.get(clave)?.negadas;
    if (negadas?.has(cuenta)) return false;
    if (fin.negada) negadas?.add(cuenta);
    return fin.revela || fin.negada === true;
  }

  /** Devuelve el lugar que tomó `tomarConsulta` cuando la respuesta no dijo nada de la cuenta sin darle un alta. */
  private devolverConsulta(clave: string): void {
    const c = this.consultasPorSorteo.get(clave);
    if (c && c.n > 0) this.consultasPorSorteo.set(clave, { ...c, n: c.n - 1 });
  }

  // ---------- el pago de quien llega de afuera ----------

  async atenderPago(accion: AccionPago, p: PedidoAlta): Promise<Respuesta> {
    return accion === "orden" ? this.orden(p) : this.pago(p);
  }

  /**
   * La orden abierta de la persona, como la muestra `/estado` para que el sitio pregunte por ella al volver, con lo que ya
   * llegó (`recibido`): una pagada a medias se sigue mostrando aunque haya vencido.
   */
  private ordenAbierta(usuario: string, ahora: number): Record<string, unknown> | null {
    const o = this.d.cobros?.ordenAbierta(usuario, ahora) ?? null;
    return o ? this.resumenDeOrden(o) : null;
  }

  /**
   * Una orden como la muestra `/v1/alta/estado` en `orden` (y `409 orden-abierta` del aviso de carga): el id, el producto,
   * el total, la nota, cuándo vence, lo que ya llegó y, si lleva el recargo del QR, el precio y el recargo.
   */
  private resumenDeOrden(o: FilaOrden): Record<string, unknown> {
    const recibido = this.d.cobros?.recibido(o.id) ?? 0;
    return { id: o.id, producto: o.producto, usdc: usdcTexto(o.monto), nota: notaDe(o.id), vence: o.vence, recibido: usdcTexto(recibido), ...this.recargoDeVista(o) };
  }

  /** Lo que se suma a la vista de una orden con el recargo del QR: el precio del paquete y el recargo (`usdc` es el total). */
  private recargoDeVista(o: FilaOrden): Record<string, string> {
    const l = this.d.cobros?.recargoDe(o.id) ?? null;
    return l ? { precio: usdcTexto(o.monto - l.recargo), recargo: usdcTexto(l.recargo) } : {};
  }

  /**
   * Si la persona tiene una orden sin pagar (de los últimos 30 días, vencida o no), lee antes los pagos nuevos: pudo
   * pagar y cerrar la pantalla sin tocar «Ya pagué». Como mucho una lectura cada 5 segundos para todo el objeto; si
   * Horizon no contesta, se sigue con lo que ya se sabía. A quien no tiene órdenes no se le lee nada.
   */
  private async leerPagosDe(usuario: string): Promise<void> {
    const { cobros, lector } = this.d;
    if (!cobros || !lector || !cobros.tieneOrdenSinPagar(usuario, this.reloj())) return;
    await lector.leer();
  }

  private vistaDeOrden(o: FilaOrden, destino: string): Record<string, unknown> {
    const usdc = usdcTexto(o.monto);
    const nota = notaDe(o.id);
    return { id: o.id, producto: o.producto, usdc, sorteos: o.sorteos, destino, nota, memoId: memoIdDe(o.id), enlace: enlaceDePago({ destino, usdc, nota }), vence: o.vence, ...this.recargoDeVista(o) };
  }

  /**
   * `POST /v1/alta/orden` `{producto}`: la orden abierta de la persona para ese producto o una nueva, con a qué cuenta
   * pagar, cuánto, la nota y el enlace de pago. Quien ya tiene acceso no compra el primer paquete (le toca uno de 10 o de
   * 50). Una orden nueva no nace con el pago apagado, con la venta pausada ni bajo el piso de créditos más lo reservado
   * por las compras con QR cargadas y la reserva del evento (`RESERVA_CARGA_CREDITOS`: la respetan todos los caminos de
   * la venta). Con una lista del piloto puesta para
   * la orden (en `ORDEN_USDC_PILOTO`, o con esa variable vacía en el piloto de la compra con QR, sus cuentas de
   * `COMPRAS_QR_PILOTO` y las sumadas por administración), una orden nueva pide además la cuenta en
   * la lista: si no, `503 fuera-del-piloto` (una que ya existe se sigue devolviendo).
   *
   * Con una compra con QR cargada y sin pagar, la orden lleva su recargo, del producto que sea, y `precio` y `recargo`
   * además de `usdc` (el total): el medio no lo dice el sitio, sale del aviso de carga. Para el producto de esa compra
   * vale el permiso de terminar mientras la compra reserva (7 días desde el permiso o desde el primer aviso de
   * carga): la orden sale aunque la venta esté pausada y sin mirar el piso, y pasado eso pasa por la pausa y el piso.
   * La compra ya pasó el piso al dar el permiso (con las dos variables en "0" su reserva es solo la de la carga, y los
   * sorteos del paquete se pagan cuando se usan). El pago apagado o el producto fuera de venta la frenan igual. Con una
   * compra cargada sin pagar la lista del piloto no se mira: es el permiso de terminar. `409 compra-en-curso` si para
   * llevar el recargo hay que reemplazar una orden que ya recibió algo.
   */
  async orden(p: PedidoAlta): Promise<Respuesta> {
    const no = this.apagado();
    if (no) return no;
    const { cfg, cobros } = this.d;
    if (!cfg.altasPago || !cobros || !cfg.cuentaCobros || this.sinColumnas()) return r(503, { motivo: "pago-apagado" });
    const destino = cfg.cuentaCobros;
    const ses = await this.sesion(p.token, p.ip);
    if (!ses.ok) return ses.r;
    const { usuario } = ses.s;
    const cuerpo = p.cuerpo && typeof p.cuerpo === "object" ? (p.cuerpo as { producto?: unknown; cantidad?: unknown }) : {};
    const pedido = cuerpo.producto;
    const elegido = typeof pedido === "string" ? loQueSeVende(cfg).find((x) => x.id === pedido) : undefined;
    if (!elegido) return r(400, { motivo: "producto" });
    // Por unidad, el monto lo arma el servidor con la cantidad: de `UNIDAD_MINIMO` a `UNIDAD_MAXIMO`, de a `UNIDAD_PASO` (hoy de 1 a 50, de a uno). Lo demás es `400 forma`.
    const producto = elegido.id === "sorteo" ? productoPorUnidad(elegido, cuerpo.cantidad) : elegido;
    if (!producto) return r(400, { motivo: "forma" });
    // Un pago que todavía no se leyó no tiene que terminar en una orden nueva.
    await this.leerPagosDe(usuario);
    const c = await this.cuentaDe(ses.s, this.d.cupos.altaDe(usuario));
    if (!c.ok) return r(502, { motivo: "pollar" });
    const creditos = await (this.d.pollar as Pollar).creditos();

    // Desde acá, sin await: mirar el acceso, el piso y crear la orden es una sola jugada.
    const ahora = this.reloj();
    if (producto.id === "alta" && this.altaQueVale(usuario, c.cuenta)) return r(409, { motivo: "ya-tiene-acceso" });
    const pausa: { motivo: MotivoPausa | null } = { motivo: null };
    const pendiente = this.d.compras?.pendiente(usuario) ?? null;
    // Quien tiene una compra cargada sin pagar ya entró por la lista: lo suyo no la mira.
    const fuera = pendiente === null && this.fueraDelPiloto(c.cuenta);
    const res = cobros.crearOrden(
      {
        usuario,
        producto,
        conVidaMs: cfg.pagosCompra ? VIDA_PARA_PAGAR_MS : 0,
        freno: (x) => {
          if (fuera) return "fuera-del-piloto";
          const costo = this.creditosPorComprado() * x.sorteos + (x.altaNueva ? cfg.creditosPorAlta : 0);
          pausa.motivo = this.pausa(creditos, costo, ahora, this.reservaDeVenta(ahora, usuario));
          return pausa.motivo ? "altas-pausadas" : null;
        },
        recargo: pendiente ? { compra: pendiente.id, recargo: pendiente.recargo } : null,
        // El permiso de terminar vale mientras la compra reserva: pasado eso, la orden pasa por la pausa y el piso.
        sinFrenos: pendiente !== null && pendiente.producto === producto.id && (this.d.compras as ComprasQr).reservando(pendiente, ahora),
      },
      ahora,
    );
    if (pausa.motivo) this.registrar("alta-pausa", { motivo: pausa.motivo, donde: "orden" });
    if (!res.ok) return r(res.motivo === "compra-en-curso" ? 409 : 503, { motivo: res.motivo });
    if (res.nueva) this.registrar("alta-orden", { producto: producto.id });
    try {
      this.d.alCrearOrden?.();
    } catch {
      // Sin la alarma, el pago se acredita igual cuando la persona vuelve a preguntar: lo de siempre.
    }
    return r(200, { orden: this.vistaDeOrden(res.orden, destino) });
  }

  /**
   * `POST /v1/alta/pago` `{orden}`: lee los pagos nuevos en Horizon (como mucho una vez cada 5 segundos para todo el
   * objeto) y dice si la orden de la persona ya está pagada. Si lo está y el servidor sabe la cuenta de la persona, la
   * ata y la mete en el libro. Con el pago apagado sigue andando para las órdenes que ya existen. Una orden cerrada da
   * `410 orden-cerrada` recién después de leer: a una reemplazada la puede dejar pagada un pago que ya estaba en camino.
   * Si Horizon no contesta y la reemplazada todavía puede quedar pagada, `502 red` (no se sabe todavía).
   */
  async pago(p: PedidoAlta): Promise<Respuesta> {
    const no = this.apagado();
    if (no) return no;
    const { cfg, cobros, lector } = this.d;
    if (!cobros || !lector || !cfg.cuentaCobros) return r(503, { motivo: "pago-apagado" });
    const ses = await this.sesion(p.token, p.ip);
    if (!ses.ok) return ses.r;
    const { usuario } = ses.s;
    const id = normalizarOrden(p.cuerpo && typeof p.cuerpo === "object" ? (p.cuerpo as { orden?: unknown }).orden : undefined);
    if (!id) return r(400, { motivo: "forma" });
    const antes = cobros.orden(id);
    // Una orden de otra persona es lo mismo que una que no existe: no se dice de quién es.
    if (!antes || antes.usuario !== usuario) return r(404, { motivo: "orden" });
    // Se lee siempre (como mucho una vez cada 5 segundos), también con la orden cerrada: así un pago repetido queda
    // anotado en los sueltos enseguida, y uno que ya estaba en camino deja pagada la orden reemplazada.
    const lectura = await lector.leer();
    const o = cobros.orden(id) as FilaOrden;
    // Cerrada (para devolver lo que llegó, o reemplazada): ya no se completa y lo que llegue va a los sueltos. Puede pedir
    // otra orden. Sin poder leer, una reemplazada que todavía puede quedar pagada no se da por cerrada.
    if (estaCerrada(o)) return !lectura.ok && puedeHonrarse(o) ? r(502, { motivo: "red" }) : r(410, { motivo: "orden-cerrada" });
    if (o.pagada === null) {
      if (!lectura.ok) return r(502, { motivo: "red" });
      // Por unidad, además cuántos sorteos ya dio con lo que llegó: lo que falta se completa con la misma nota.
      const dados = o.producto === "sorteo" ? { sorteosDados: cobros.dadosDeOrden(id) } : {};
      const minimo = usdcTexto(cobros.minimoDeOrden(o));
      return r(200, { pagada: false, recibido: usdcTexto(cobros.recibido(id)), total: usdcTexto(o.monto), minimo, ...dados });
    }
    // Pagada: si se sabe la cuenta, se ata. Si Pollar no contesta ahora, se ata en el próximo `/estado`.
    const suya = this.d.cupos.altaDe(usuario);
    const c = await this.cuentaDe(ses.s, suya);
    const cuenta = c.ok ? c.cuenta : null;
    const abierta = await this.abierta(cuenta, suya);
    const ahora = this.reloj();
    if (cuenta && this.d.cupos.altaDe(usuario)) {
      const atado = this.d.cupos.transaccion(() => {
        const a = this.d.cupos.atar(usuario, cuenta, ahora);
        if (a === "ok" && abierta) this.d.cupos.marcarAbierta(usuario, ahora);
        return a;
      });
      if (atado === "cuenta-de-otro") {
        this.registrar("error-alta", { motivo: "cuenta-de-otro" });
        return r(409, { motivo: "cuenta-de-otro" });
      }
    }
    return r(200, { pagada: true, sorteos: this.sorteos(usuario, cuenta, ahora), sigue: this.sigue(cuenta, abierta) });
  }
}

/**
 * Si la compra con QR está cerrada por las variables, sin mirar nada guardado: apagada (`COMPRAS_QR`), sin el pago, sin la
 * carga, sin la cuenta de cobros o con el recargo mal escrito (`compras-cerradas`), o con fondeo diferido. null si las
 * variables la dejan abrir. La usan la puerta del Worker (para contestar sin entrar al objeto) y el objeto.
 */
export function compraCerradaDe(cfg: Config): "compras-cerradas" | "fondeo-diferido" | null {
  if (!cfg.comprasQr || !cfg.altasPago || !cfg.cargas || !cfg.recargoQr || !cfg.cuentaCobros) return "compras-cerradas";
  // La lista del piloto mal escrita (o `todos` sin confirmar) cierra la compra entera, no solo la variable.
  if (cfg.faltaAltas.includes("compras-qr-piloto")) return "compras-cerradas";
  if (cfg.pollarFondeo !== "inmediato") return "fondeo-diferido";
  return null;
}

/**
 * Lo que dice `GET /v1/alta/precios`: los productos que se venden, si el pago está prendido y, con la compra con QR
 * prendida y su recargo bien escrito, lo que suma pagar con QR (`recargoQr`, la primera vez y las siguientes). Sin
 * precios, nada. Sin la compra con QR, `recargoQr: null`: no se anuncia lo que no se vende. `bienvenida` son los sorteos del
 * regalo cuando está abierto y 0 cuando no (la puerta cierra `cfg.bienvenida` si el objeto dice que en caliente está cerrado).
 */
export function preciosPublicos(cfg: Config): Record<string, unknown> {
  const alta = cfg.precios?.find((p) => p.id === "alta");
  const unidad = unidadDe(cfg);
  const fijos = (cfg.precios ?? []).filter((p) => p.id !== "alta" && p.id !== "sorteo");
  // El producto por unidad, solo si `PRECIOS` lo trae: el precio de un sorteo y la cantidad que se puede pedir en un pago.
  const porUnidad = unidad
    ? { producto: unidad.id, usdc: unidad.usdc, minimo: UNIDAD_MINIMO, maximo: UNIDAD_MAXIMO, paso: UNIDAD_PASO, dias: unidad.dias }
    : null;
  return {
    red: cfg.red,
    pago: cfg.altasPago,
    alta: alta ? { usdc: alta.usdc, sorteos: alta.sorteos, dias: alta.dias } : null,
    paquetes: fijos.map((p) => ({ id: p.id, usdc: p.usdc, sorteos: p.sorteos, dias: p.dias })),
    recargoQr: cfg.comprasQr && cfg.recargoQr ? { primera: cfg.recargoQr.primeraUsdc, siguientes: cfg.recargoQr.siguientesUsdc } : null,
    bienvenida: cfg.bienvenida ? cfg.bienvenidaSorteos : 0,
    ...(porUnidad ? { unidad: porUnidad } : {}),
    // Los packs de eventos. Sin la variable no viene el campo, y la respuesta es la de siempre.
    ...(cfg.packs.length ? { packs: cfg.packs.map((p) => ({ id: p.id, eventos: p.sorteos, sorteos: p.tope, dias: p.dias, usdc: p.usdc })) } : {}),
    // El evento entero cuenta como uno: la regla, para que las páginas la digan. Sin la regla no viene y dicen lo de siempre.
    ...(cfg.eventoCuentaUno ? { evento: { horas: EVENTO_MS / 3_600_000, tandas: TANDAS_CON_LLAVE, tandasSinLlave: TANDAS_SIN_LLAVE, premios: GANADORES_POR_SORTEO } } : {}),
  };
}

/**
 * La lista de precios cuando hay packs: dice además si el QR del banco está abierto (`qr`) y, si lo está, los bolivianos de cada pack
 * (`bs`). Con la sesión de la persona, es lo que vale para ella, con los packs que ya tiene (`tuyos`), y no se guarda en ninguna memoria
 * del camino. Si el objeto falla, el QR se dice cerrado: la lista sale igual.
 *
 * Con `?pagar=1` dice además qué formas de pagar hay y desde qué país se conecta quien pregunta. Esa respuesta es de una sola persona y nunca se
 * guarda en el camino. Sin eso es la de siempre, que leen otras páginas. Una que salió cerrada porque todavía no se pudo leer algo tampoco se guarda.
 */
async function preciosConPacks(request: Request, cfg: Config, cabeceras: Record<string, string>, consultar: (token: string | null, ip: string) => Promise<OfertaDePacks>): Promise<Response> {
  const token = /^Bearer (\S{1,8192})$/.exec(request.headers.get("Authorization") ?? "")?.[1] ?? null;
  const o = await consultar(token, request.headers.get("CF-Connecting-IP") ?? "0.0.0.0").catch((): OfertaDePacks => ({ qr: { abierto: false, motivo: "apagado" }, bs: {}, tuyos: null }));
  const lista = preciosPublicos(cfg);
  const packs = (lista.packs as Array<Record<string, unknown>>).map((p) => {
    const bs = o.bs[String(p.id)];
    return bs === undefined ? p : { ...p, bs };
  });
  const paraPagar = new URL(request.url).searchParams.get("pagar") === "1";
  const guardar = token === null && !paraPagar && !o.sinLeer ? "public, max-age=60" : "private, no-store";
  return json({ ...lista, packs, qr: o.qr, ...(o.tuyos ? { tuyos: o.tuyos } : {}), ...(paraPagar ? { formas: formasDePagar(o.qr), desde: desdeDonde(request), ...(o.topes ? { topes: o.topes } : {}) } : {}) }, 200, { ...cabeceras, Vary: "Origin, Authorization", "Cache-Control": guardar });
}

/**
 * La puerta del Worker para `GET /v1/carga/cupo`: solo en mainnet (en testnet, o en otra ruta, devuelve null y la ruta no
 * existe). Como `/v1/patrocinio/cupo`: abierta a cualquier origen, de solo lectura, sin sesión y con un contador por
 * dirección y por hora (`cupoPorHora`, en memoria de cada nodo). Contesta solo `{abierta}`, sin cifras: lo que no sea un
 * sí del objeto (un error, otra cosa) es cerrada.
 */
export async function atenderCarga(request: Request, cfg: Config, porIp: PorIp, consultar: () => Promise<boolean>): Promise<Response | null> {
  if (cfg.red !== "mainnet") return null;
  if (new URL(request.url).pathname !== "/v1/carga/cupo") return null;
  const cabeceras = cors(request.headers.get("Origin"), true);
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cabeceras });
  if (request.method !== "GET") return json({ motivo: "metodo" }, 405, cabeceras);
  // Con la carga apagada se contesta acá: sin entrar al objeto que paga los sellos y sin gastar el contador.
  if (!cfg.cargas) return json({ abierta: false }, 200, cabeceras);
  if (!porIp.toca(request.headers.get("CF-Connecting-IP") ?? "0.0.0.0", cupoPorHora(cfg.red))) return json({ motivo: "cupo-ip" }, 429, cabeceras);
  let abierta = false;
  try {
    abierta = (await consultar()) === true;
  } catch {
    abierta = false;
  }
  return json({ abierta }, 200, cabeceras);
}

/**
 * La puerta del Worker para `/v1/alta/*`: solo en mainnet (en testnet devuelve null y la ruta sigue sin existir, como
 * siempre). Controla el método, el origen, el tamaño y el cuerpo, saca el token de `Authorization: Bearer` y le pasa
 * el pedido al objeto con `llamar` (o con `llamarPago`, las rutas del pago; sin él, no existen). Nunca pone el token en
 * una dirección ni en la bitácora. `GET /v1/alta/precios` la contesta la puerta sola: es abierta y no toca el objeto.
 * Lo único que le pregunta, con `consultarBienvenida`, es si el regalo de bienvenida sigue abierto (con el regalo cerrado por la
 * variable, ni eso). Si el objeto falla, el regalo se dice cerrado. Y con el evento que cuenta como uno prendido, con
 * `consultarEventos`, si sus tablas están: sin ellas, o si el objeto falla, no se anuncia.
 */
export async function atenderAlta(
  request: Request,
  cfg: Config,
  llamar: (accion: AccionAlta, p: PedidoAlta) => Promise<Respuesta>,
  porIp: PorIp,
  llamarPago?: (accion: AccionPago, p: PedidoAlta) => Promise<Respuesta>,
  llamarCompra?: (accion: AccionCompra, p: PedidoAlta) => Promise<Respuesta>,
  consultarBienvenida?: () => Promise<number>,
  consultarEventos?: () => Promise<boolean>,
  consultarPacks?: (token: string | null, ip: string) => Promise<OfertaDePacks>,
): Promise<Response | null> {
  if (cfg.red !== "mainnet") return null;
  const url = new URL(request.url);
  const origen = request.headers.get("Origin");
  const cabeceras = cors(origen, false, true);
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cabeceras });
  const compra = /^\/v1\/compra\/(empezar|cargar|anular)$/.exec(url.pathname)?.[1] as AccionCompra | undefined;
  // La ruta del alta de quien ganó existe solo con `ALTAS_PREMIO` prendida: apagada, sigue dando 404 como siempre.
  const sinPremio = /^\/v1\/alta\/(estado|cupon|gratis|abrir|orden|pago|precios)$/;
  const conPremio = /^\/v1\/alta\/(estado|cupon|gratis|abrir|orden|pago|precios|premio)$/;
  const m = compra ? null : (cfg.altasPremio ? conPremio : sinPremio).exec(url.pathname);
  if (compra ? !llamarCompra : !m?.[1] || ((m[1] === "orden" || m[1] === "pago") && !llamarPago)) return json({ motivo: "no-existe" }, 404, cabeceras);
  if (m?.[1] === "precios") {
    const abiertas = cors(origen, true);
    if (request.method !== "GET") return json({ motivo: "metodo" }, 405, abiertas);
    if (!cfg.altas) return json({ motivo: "apagado" }, 503, abiertas);
    if (!porIp.toca(request.headers.get("CF-Connecting-IP") ?? "0.0.0.0", ALTAS_POR_IP_HORA)) return json({ motivo: "cupo-ip" }, 429, abiertas);
    if (cfg.bienvenida && consultarBienvenida) {
      let abierto = false;
      try {
        const n = await consultarBienvenida();
        abierto = Number.isInteger(n) && n > 0;
      } catch {
        abierto = false;
      }
      // Lo que dice el objeto (el interruptor en caliente y la pausa a mano) manda sobre la variable.
      if (!abierto) cfg = { ...cfg, bienvenida: false };
    }
    if (cfg.eventoCuentaUno && consultarEventos) cfg = segunSusTablas(cfg, await consultarEventos().catch(() => false));
    if (cfg.packs.length && consultarPacks) return preciosConPacks(request, cfg, abiertas, consultarPacks);
    return json(preciosPublicos(cfg), 200, { ...abiertas, "Cache-Control": "public, max-age=300" });
  }
  if (request.method !== "POST") return json({ motivo: "metodo" }, 405, cabeceras);
  if (!cfg.altas) return json({ motivo: "apagado" }, 503, cabeceras);
  // Con la venta cerrada, empezar y cargar contestan acá: sin entrar al objeto, sin preguntar la sesión y sin gastar el
  // contador por dirección que comparte el stand. Anular pasa siempre: es la salida de lo que ya empezó.
  const cerrada = compra && compra !== "anular" ? compraCerradaDe(cfg) : null;
  if (cerrada) return json({ motivo: cerrada }, 503, cabeceras);
  // Un navegador manda su origen; un programa puede mentirlo: la defensa de verdad es la sesión de Pollar y los topes.
  if (!origenPermitido(origen)) return json({ motivo: "origen" }, 403, cabeceras);
  const ip = request.headers.get("CF-Connecting-IP") ?? "0.0.0.0";
  if (!porIp.toca(ip, ALTAS_POR_IP_HORA)) return json({ motivo: "cupo-ip" }, 429, cabeceras);
  if ((largoDeclarado(request) ?? 0) > MAX_CUERPO) return json({ motivo: "cuerpo" }, 400, cabeceras);
  // De a pedazos y con tope: sin `Content-Length`, o con uno que no es un número, tampoco se lee de más.
  const texto = await leerCuerpoConTope(request, MAX_CUERPO);
  if (texto === null) return json({ motivo: "cuerpo" }, 400, cabeceras);
  let cuerpo: unknown = {};
  if (texto.trim()) {
    try {
      cuerpo = JSON.parse(texto);
    } catch {
      return json({ motivo: "cuerpo" }, 400, cabeceras);
    }
  }
  if (!cuerpo || typeof cuerpo !== "object" || Array.isArray(cuerpo)) return json({ motivo: "cuerpo" }, 400, cabeceras);
  const token = /^Bearer (\S{1,8192})$/.exec(request.headers.get("Authorization") ?? "")?.[1] ?? null;
  try {
    const accion = m?.[1];
    const res =
      compra && llamarCompra
        ? await llamarCompra(compra, { token, ip, cuerpo })
        : (accion === "orden" || accion === "pago") && llamarPago
          ? await llamarPago(accion, { token, ip, cuerpo })
          : await llamar(accion as AccionAlta, { token, ip, cuerpo });
    return json(res.cuerpo, res.estado, cabeceras);
  } catch {
    // Sin el error en la bitácora: podría llevar algo del pedido. El objeto anota lo suyo.
    return json({ motivo: "interno" }, 500, cabeceras);
  }
}
