/**
 * El portero de Tinkazo: cuenta y paga las comisiones de `seal` y `draw`.
 *
 * El navegador arma, simula y firma la transacción (sin patrocinio) y la manda acá.
 * Si entra en la lista blanca, la cuenta tiene cupo y queda presupuesto, el portero la
 * envuelve en un fee-bump que paga su cuenta patrocinadora y la manda a la red. Así el
 * tope por cuenta y el general los pone Tinkazo y no dependen de lo que ofrezca nadie.
 *
 *   POST /v1/patrocinio            {"xdr": "<transacción firmada en base64>"}
 *        200 {hash, status, quedan, quedanSorteos}     429 {motivo:"cupo-cuenta", liberaEn, max}
 *        503 {motivo:"fondo"|"apagado"}   400 {motivo:"no-permitida"|"fallaria"|"rechazada"}
 *        403 {motivo:"cuenta-ajena"|"origen"}   502 {motivo:"red"}
 *   GET  /v1/patrocinio/cupo?cuenta=G…   lo que queda, si está prendido y quién rige (portero o pollar). Con &hash=<64 hex> de un sello que falló, suma `devuelto`
 *
 * Solo con CONTRATO_V3=1 y un contrato v3 en esa red (`eventos-v3.ts`). Un evento entero cuenta como un sorteo oficial:
 *   POST /v1/patrocinio            también paga `open`, `seal`, `draw` y `close` de ese contrato. Al abrir puede llevar
 *                                  {"evento": {"premios", "pase"}}: los premios de toda la noche y la huella de un pase
 *   POST /v1/patrocinio/evento     {"evento", "premios", "pase"}   suma premios a un evento abierto, con su pase
 *   GET  /v1/patrocinio/cupo?…&v3=1[&evento=<64 hex>]   suma `v3`: el contrato, los topes y lo que lleva ese evento
 *
 * Solo en mainnet con ALTAS=1, con la sesión de Pollar (Authorization: Bearer <token>), ver `rutas-altas.ts`:
 *   POST /v1/alta/estado   POST /v1/alta/cupon   POST /v1/alta/abrir   POST /v1/alta/orden   POST /v1/alta/pago
 * y abierta: GET /v1/alta/precios. Los pagos en USDC se leen de Horizon (`cobros.ts`).
 * La compra con QR, también con la sesión: POST /v1/compra/empezar | cargar | anular (`compras.ts`).
 * Abierta como el cupo, sin sesión: GET /v1/carga/cupo {abierta}, si el sitio ofrece la carga con QR (`CARGAS=1`).
 *
 * Solo en mainnet con ALTAS=1 y SORTEO_SERVIDOR=1, abierta desde el sitio, ver `sorteadora.ts`:
 *   POST /v1/sorteo {"sorteo","firma"}   el `draw` de un sello del portero, mandado desde la cuenta sorteadora
 *
 * Solo en mainnet con ALTAS=1 y PAGOS_PREMIO=1, RETIROS=1 o PAGOS_COMPRA=1, abierta desde el sitio y sin sesión, ver `pagos-ruta.ts`:
 *   POST /v1/patrocinio/pago {"forma":"premio"|"retiro"|"compra","xdr"}   la comisión de un pago de premio o de un retiro, cada uno con su
 *        costo, o de la compra de una orden
 *        200 {hash, forma, vence, status, estado}   Sus errores traen `pudoSalir`. Lo que paga y lo que mira: `pagos-servicio.ts`.
 *   Con alguna prendida, `GET /v1/patrocinio/cupo` suma el bloque `pagos` y `/estado` el suyo.
 *
 * Solo en mainnet con ALTAS=1 y ALTAS_PREMIO=1, con la sesión de Google de quien organiza, ver `altas-premio.ts` y `rutas-altas.ts`:
 *   POST /v1/alta/premio {"sorteo","puesto","cuenta"}   quien organiza deja entrar a la cuenta de quien ganó un puesto de su sorteo
 *        200 {estado:"admitida"|"ya-tiene-acceso"|"no-hace-falta"}   Sin cupón ni sorteos: la cuenta solo puede activarse y recibir.
 *   Con esa prendida, aunque no lo esté ninguna de las otras dos, `/cupo` y `/estado` también traen el bloque `pagos`.
 *
 * Solo en mainnet con ALTAS=1 y el secreto SALA_SECRETO, lo llama la sala de las campañas (cabecera x-sala-secreto), ver `acceso-organizadora.ts`:
 *   POST /v1/alta/organizadora {"cuenta","evento"}   admite a quien organiza una campaña con su comisión pagada, con sus sorteos de la campaña
 *        200 {ok:true, ya}   Sin el secreto cargado contesta 503 apagada. Idempotente por evento. 409 evento-devuelto si Tinkazo devolvió su inscripción.
 *   POST /v1/alta/ganadora   quién ganó en un evento pagado, y si la red ya muestra su premio (`acceso-ganadora.ts`).
 *   POST /v1/alta/organizadora/devuelto {"evento"}   solo lectura: 200 {devuelto:boolean}. La sala lo pregunta al recuperar una campaña y al crear su sala.
 *
 * Con la clave de administración (Authorization: Bearer <ADMIN_TOKEN>):
 *   POST /v1/patrocinio/apagar | encender | pollar     PUT /v1/patrocinio/ajustes {"clave","valor"}
 *   GET  /v1/patrocinio/estado                         GET /v1/patrocinio/exportar
 * Con la clave de solo lectura (Authorization: Bearer <TOKEN_LECTURA>, issue #219): solo GET /v1/patrocinio/estado;
 * la de administración también abre el estado. Si las dos claves se cargan iguales, la bitácora lo anota
 * como `error-config` `claves-iguales`, igual que con las claves de cupones:
 *
 * Solo en mainnet con ALTAS=1, con dos claves, ver `admin.ts`: cupones y altas a mano con CUPONES_TOKEN,
 * y pausar o reanudar las altas con ADMIN_TOKEN:
 *   POST|GET /v1/admin/cupones   POST /v1/admin/cupones/anular   POST /v1/admin/altas   POST /v1/admin/altas/pausar | reanudar
 *   POST /v1/admin/derechos   POST /v1/admin/ordenes/pagada   GET /v1/admin/sueltos   POST /v1/admin/sueltos/asignar
 *   POST /v1/admin/ventas/pausar | reanudar   POST /v1/admin/compras/cerrar (con ADMIN_TOKEN)
 *   POST /v1/admin/pagos/pausar | reanudar {"forma"}   POST /v1/admin/pagos/tope   (con ADMIN_TOKEN, también con los pagos apagados)
 *
 * La llave de quien organiza (`llave/`), solo con `cfg.llave.activa` (apagada, 404 como cualquier ruta que no existe):
 *   POST /v1/llave/desafio | entrar | regalo | crear | perdida | cerrar-sesiones | sellar | unir   GET /v1/llave/estado | sello
 *   (contrato: `src/llave/contrato-portero.ts`). El sorteo de un sello con la llave sale siempre por `/v1/sorteo`, que en testnet
 *   existe solo con la llave prendida (la corrida local).
 * Con la clave de administración y solo en mainnet, aunque la llave esté apagada:
 *   POST /v1/admin/regalos/huellas {despues, cuantos}   la huella del correo de los regalos de antes (`llave/relleno-huellas.ts`)
 *   POST /v1/admin/libro/huellas {despues, cuantos, contar}   la huella del correo de las cuentas de antes (`llave/relleno-libro.ts`)
 * Con la clave de administración, solo en mainnet y solo con la llave prendida:
 *   POST /v1/admin/llave/devolver {hash, ref}   devuelve un sello tardío con la llave que no volvió solo (`llave/devolver-a-mano.ts`)
 *   POST /v1/admin/llave/unir {correo|huella, usuario, forzar?}   POST /v1/admin/llave/desunir {usuario}   las cuentas de antes a mano
 *   (`llave/uniones-a-mano.ts`)
 *   POST /v1/admin/llave/formas {correo}   POST /v1/admin/llave/soltar {correo, forma}   con qué se entra a la cuenta de un correo
 *   POST /v1/admin/llave/borrar-nombre {correo}   el nombre guardado de quien entra con la huella (`llave/formas-a-mano.ts`)
 *
 * Solo en mainnet con ALTAS=1 y CORREO_BIENVENIDA=1 (nace en 0): el correo de bienvenida, unos 20 minutos después del regalo,
 * desde la alarma y después de los sellos y los pagos (`correo-envios.ts`). La dirección se lee de la ficha y no se guarda.
 *
 * Solo en mainnet con la venta por unidad (`sorteo` en `PRECIOS`): la alarma lee sola los pagos mientras haya órdenes vivas
 * (`VigilanteDeCobros`), con su propio try/catch, y `/estado` suma el bloque `cobros`.
 *
 * Solo en mainnet con QR_BANCO=1 y sus tres secretos (`qr-banco/`, #775): el cobro de un evento con el QR de un banco.
 *   GET /v1/qr-banco/precios | estado   POST /v1/qr-banco/empezar | aviso   y /v1/admin/qr-banco (ver `qr-banco/puerta-qr.ts`)
 *
 * Solo en mainnet, con los packs de eventos (`PACKS`) y la venta con el QR del banco configurada (`qr-pack/`, #486):
 *   POST /v1/packs/qr/preparar | firmar | aviso   GET /v1/packs/qr/estado   lo que quedó en la cuenta de quien compra, /v1/packs/cuenta y
 *   /v1/packs/sacar, y /v1/admin/packs-qr (ver `qr-pack/puerta.ts`)
 *   Con `PACKS`, `GET /v1/alta/precios` trae los packs y dice si el QR está abierto, también para quien manda su sesión.
 *
 * Mostrar que uno es quien dice (`identidad/`), solo con IDENTIDAD=1 y sus secretos (apagado, 404 como cualquier ruta que no existe):
 *   POST /v1/identidad/abrir | vuelta | anular | mostrar | aviso   GET /v1/identidad | /v1/identidad/de?cuenta=…   DELETE /v1/identidad
 *   /v1/admin/identidad, con la clave de administración: GET, solo cantidades, y DELETE, sacar el nombre de quien no puede hacerlo sola
 *
 * No guarda listas ni direcciones IP. Los únicos nombres que guarda son los de `identidad/`: el confirmado, hasta que la persona lo
 * borra, y el escrito, mientras la revisión está abierta o espera la vuelta. Ver `cupos.ts`, `identidad/registro.ts` y README.md.
 * Comprobar un sorteo no depende de este servicio.
 */
import { DurableObject } from "cloudflare:workers";
import { conSeguridad, rastroDe } from "../../cabeceras";
import { type PedidoDeOrganizadora, atenderEventoDevuelto, atenderOrganizadora } from "./acceso-organizadora";
import { atenderGanadora } from "./acceso-ganadora";
import { type AccionAdmin, Administracion, atenderAdmin } from "./admin";
import { Altas } from "./altas";
import { AltasPagadas } from "./altas-pagadas";
import { AltasPorPremio } from "./altas-premio";
import { type Anotada, type AvisoDeGanadora, Ganadoras, type PremioDicho } from "./ganadoras";
import { registrador } from "./registrador";
import { Cobros, type Conversion, LectorDeCobros, VIGILAR_DESPUES_MS, VigilanteDeCobros } from "./cobros";
import { ComprasQr } from "./compras";
import { AJUSTE_CORREO_CERRADO, AJUSTE_CORREO_DIA, type Config, type Env, leerConfig, segunSusTablas, unidadDe } from "./config";
import { esCorreo, esEnlaceDeCorreo, mensajeroDeCloudflare } from "./correo-bienvenida";
import { EnviosDeBienvenida } from "./correo-envios";
import { Cupos, type Sql } from "./cupos";
import { type DeclaracionDeEvento, NUMERO_DE_EVENTO, leerAmpliacion, leerDeclaracion } from "./eventos-v3";
import { largoDeclarado, leerCuerpoConTope } from "./cuerpo";
import { cors, json, origenPermitido } from "./http";
import { llamaA } from "./lista-blanca";
import type { FormaDePago } from "./pagos-lista";
import { atenderPagoClasico } from "./pagos-ruta";
import { type OrdenesDeCompra, type PorteroDePagos, armarPorteroDePagos, pagosPrendidos, vueltaDeAlarma } from "./pagos-servicio";
import { UsoDePagos } from "./pagos-uso";
import { Planes } from "./plan";
import { ESPERA_CREDITOS_MS, Pollar, pollarDe } from "./pollar";
import { PorIp, cupoPorHora } from "./por-ip";
import { type Red, RpcRed } from "./red";
import { type AccionAlta, type AccionCompra, type AccionPago, type PedidoAlta, PuertaAltas, atenderAlta, atenderCarga, memoriaEnAjustes } from "./rutas-altas";
import { type Firmante, Portero, type Respuesta, envolverConPatrocinadora, firmanteDe } from "./servicio";
import { haciaHorizon } from "./servidores";
import { atenderLineaBase, RUTA_LINEA_BASE } from "./linea-base";
import { type EnvLlave, secretoDeCorreo } from "./llave/config-llave";
import type { EnvIdentidad } from "./identidad/config-identidad";
import { atenderIdentidad } from "./identidad/index-identidad";
import { ParteDeIdentidad, type PedidoIdentidad } from "./identidad/objeto-identidad";
import { type EstadoDeTablasLlave, type PedidoLlave, atenderLlave, atenderLlaveEnElObjeto, crearTablasDeLlave } from "./llave/index-llave";
import type { DependenciasDeComprado } from "./llave/comprado";
import { huellaDeCorreo } from "./llave/personas";
import { TABLAS_DEL_RELLENO, rellenarHuellas } from "./llave/relleno-huellas";
import { type DependenciasConciliador, PASO_CONCILIADOR_MS, esperaTrasFallas, ponerAlDia, vueltaDelConciliador } from "./llave/conciliacion";
import { cuentaPatrocinadoraDe } from "./cuentas-portero";
import { exportarTablasDeLlave, unionesListas } from "./llave/tablas-llave";
import { rellenarLibro } from "./llave/relleno-libro";
import type { DependenciasDeUnir } from "./llave/rutas-unir";
import { desunirAMano, unirAMano } from "./llave/uniones-a-mano";
import { desafiosPorHora } from "./llave/topes-llave";
import { type Aviso, avisoPorCorreo } from "./llave/aviso-correo";
import type { EnvCorreoPropio } from "./llave/codigo-por-correo";
import { type AccionDeFormas, formasAMano } from "./llave/formas-a-mano";
import { type PedidoDeHuellaAlObjeto, atenderHuella, atenderHuellaEnElObjeto } from "./llave/rutas-huella";
import { type PedidoDeCorreo, atenderCorreo, atenderCorreoEnElObjeto, contextoDeCorreo, estadoDelCorreoPropio, exportarLoDelCorreo } from "./llave/rutas-correo";
import { type DependenciasDeCrear, creacionEnElAire, hayCreaciones, terminarCreaciones } from "./llave/crear";
import { Cerrojo, Desplegador } from "./llave/desplegador";
import { RpcRedLlave } from "./llave/red-llave";
import { type DependenciasDeSellar, duenoDeLaCuenta, haySellosPendientes, sellosSinDecidir, terminarSellos } from "./llave/sellar";
import { FrenoDeSellar } from "./llave/freno-por-hora";
import { devolverSelloAMano } from "./llave/devolver-a-mano";
import { cuentasDelCorreo, marcarPerdidaAMano } from "./llave/perdida-a-mano";
import { GrupoDeSelladoras, asegurarSelladoras } from "./llave/selladoras";
import { EVENTO_EN_EL_AIRE_MS, crearTablaDeRenta, eventoEnCurso, proximaEnElAire, proximaRenta, rentaEnElAire, vueltaDeRenta } from "./llave/renta";
import { estadoDeLaLlave } from "./llave/estado-llave";
import { AJUSTES_LLAVE, huellaEnPausa, topesDeQuienCompra, unionEnPausa } from "./llave/topes-llave";
import { TurnoDeFichas } from "./fichas-proveedor";
import { type EnvQrBanco, leerConfigQr } from "./qr-banco/config-qr";
import { correoDeAviso } from "./qr-banco/correo-qr";
import { exportarQr, hayTablaQr } from "./qr-banco/libro-qr";
import { atenderQrBanco } from "./qr-banco/puerta-qr";
import { type PedidoQr, QrBanco } from "./qr-banco/qr-banco";
import { quienCompraConLaLlave } from "./qr-banco/quien-qr";
import { type EnvQrPack, leerConfigQrPack } from "./qr-pack/config-qr-pack";
import { exportarPacksConQr, hayTablaDePacks } from "./qr-pack/libro";
import { atenderPacksConQr } from "./qr-pack/puerta";
import { correoDeLaVenta } from "./qr-pack/correo-opera";
import { type OfertaDePacks, type PedidoDePack, VentaDePacks } from "./qr-pack/venta";
import { Sorteadora, atenderSorteo, leerSorteo } from "./sorteadora";

/**
 * El registro del portero: una línea de JSON por hecho clave. Los `error-…` salen como error. Nunca lleva IP, nombres,
 * llaves, el id de Pollar, tokens, correos, códigos ni cuentas: `registrador.ts` lo tapa por si algo se escapa.
 */
const registrar = registrador();

/** Lo más que se acepta de cuerpo: una transacción firmada de `seal` pesa unos 2 KB. */
const MAX_CUERPO = 8 * 1024;
/**
 * Lo mismo para una llamada al contrato v3, solo con sus eventos prendidos: un sello con los 1.022 retiros que admite el contrato pesa
 * unos 23 KB, porque su lista va dos veces, en la llamada y en el permiso de la cuenta.
 */
const MAX_CUERPO_V3 = 32 * 1024;
/** Lo más que se acepta de cuerpo en `PUT /v1/patrocinio/ajustes`: un `{clave, valor}`. */
const MAX_CUERPO_AJUSTES = 1024;
const ADMIN_MINIMO = 32;
const ALARMA_MS = 20_000;

/** La más temprana de dos horas (ms), cualquiera de las dos null si no hay. */
const masTemprana = (a: number | null, b: number | null): number | null => (a === null ? b : b === null ? a : Math.min(a, b));

interface EnvPortero extends Env, EnvLlave, EnvCorreoPropio, EnvQrBanco, EnvIdentidad, EnvQrPack {
  /** La cuenta patrocinadora (G…): la que paga y reparte el peso de sus llaves. Pública. */
  CUENTA_PATROCINADORA?: string;
  /** El enlace de envío de correo de Cloudflare (`[[env.mainnet.send_email]]`), para el correo de bienvenida. */
  CORREO?: unknown;
  /** La clave de solo lectura: abre apenas `GET /v1/patrocinio/estado`. Secreto, del mismo largo mínimo que la de administración. */
  TOKEN_LECTURA?: string;
}

export class Patrocinio extends DurableObject<EnvPortero> {
  private cupos: Cupos;
  private sql: Sql;
  private portero: Portero | null = null;
  private firmante: Firmante | null = null;
  /** Las rutas de altas: solo en mainnet. Sin la llave de Pollar o el secreto de los cupones, contestan `503 apagado`. */
  private puerta: PuertaAltas | null = null;
  /** La administración de las altas: solo en mainnet. */
  private administracion: Administracion | null = null;
  private exportaAltas = false;
  /** Lo que guardan los pagos de premios y los retiros: solo en mainnet. Sus tablas se crean aparte, con su propio try/catch. */
  private usoPagos: UsoDePagos | null = null;
  /** El portero de los pagos clásicos: solo en mainnet. Null si no se pudo armar: la ruta contesta `503 apagado` y los sellos siguen. */
  private pagos: PorteroDePagos | null = null;
  /** Las órdenes y los pagos que llegan a la cuenta de cobros: de acá sale cuántos costos de retiro se cobraron, para `/estado`. */
  private cobros: Cobros | null = null;
  /** Lo que guarda el alta de quien ganó: solo mainnet. Su tabla se crea aparte, con su propio try/catch. */
  private altasPremio: AltasPorPremio | null = null;
  /** El evento pagado detrás de cada cuenta de premio: solo con `ALTAS_PREMIO_SOLO_EMPRESA` prendida, si no null. */
  private altasPagadas: AltasPagadas | null = null;
  /** Quién ganó en un evento pagado, según la sala. */
  private ganadoras: Ganadoras | null = null;
  /** Si alguna forma de pago está prendida en la configuración: con todo apagado, el exporte no suma las tablas vacías de los pagos. */
  private pagosEnConfig = false;
  /**
   * El correo de bienvenida: solo en mainnet, con `CORREO_BIENVENIDA=1`, el remitente, el enlace de envío y la llave de Pollar.
   * Null con el correo apagado: entonces ni la alarma, ni `/gratis`, ni `/estado` hacen nada distinto.
   */
  private correo: EnviosDeBienvenida | null = null;
  /** Si la variable del correo está prendida (aunque falte algo): `/estado` muestra su bloque solo así. */
  private correoEnConfig = false;
  /** Lo que falta para el correo prendido por la variable, con nombres fijos. */
  private faltaCorreo: string[] = [];
  /** Quien lee los pagos de la cuenta de cobros (solo mainnet, con `CUENTA_COBROS`). */
  private lector: LectorDeCobros | null = null;
  /**
   * La alarma de cobros: solo con la venta por unidad en `PRECIOS`. Null sin ella: entonces ni la alarma, ni `/orden`, ni
   * `/estado` hacen nada distinto.
   */
  private vigilante: VigilanteDeCobros | null = null;
  /** Las tablas de la llave de quien organiza (`llave/tablas-llave.ts`): nacen aparte y, si fallan, solo la llave queda en 503. */
  private readonly tablasLlave: EstadoDeTablasLlave;
  /**
   * Si la tabla de la renta de la llave está (`llave/renta.ts`): nace aparte, con su try/catch, y si falla solo la renta queda
   * apagada. Las rutas y la alarma de los sellos siguen.
   */
  private readonly rentaLista: boolean;
  /** El proveedor de cuentas y las altas (solo mainnet): el relleno de las huellas de los regalos de antes los necesita. */
  private pollar: Pollar | null = null;
  private altas: Altas | null = null;
  /** El cobro con el QR de un banco (`qr-banco/`). Null apagado, sin haberse usado nunca, o si su tabla no se pudo crear. */
  private qrBanco: QrBanco | null = null;
  /** La venta de packs con el QR del banco (`qr-pack/`). Null sin configurar, apagada sin haberse usado, o si su tabla no se pudo crear. */
  private packsConQr: VentaDePacks | null = null;
  /**
   * El turno de las fichas del proveedor (`fichas-proveedor.ts`): lo comparten el regalo de las altas y el relleno de las huellas,
   * con la misma pausa y el mismo tope de fichas en vuelo, y un solo relleno a la vez.
   */
  private readonly turnoDeFichas = new TurnoDeFichas(() => Date.now());
  /**
   * El conciliador de fondo de los regalos del proveedor sin conciliar (`llave/conciliacion.ts`): solo con la llave prendida,
   * sus tablas y el proveedor. Null si no: entonces la alarma no hace nada distinto.
   */
  private conciliador: DependenciasConciliador | null = null;
  /** Cuántas veces seguidas no se pudo leer la cuenta de los pendientes: de acá sale la espera para volver a mirarla. */
  private fallasDelConciliador = 0;
  /**
   * La alarma del conciliador que no se pudo pedir (su espera, en ms), o null: el próximo pedido que pasa por el objeto la vuelve
   * a pedir (`reintentarAlarmaDelConciliador`).
   */
  private alarmaDelConciliadorPorPedir: number | null = null;
  /**
   * La próxima hora del conciliador (ms), o null si no pidió ninguna: la alarma despierta también por los sellos, los pagos, los
   * cobros o el correo, y antes de esta hora el conciliador no corre ni suma fallas (`vueltaDeConciliacion`).
   */
  private horaDelConciliador: number | null = null;
  /**
   * El cerrojo del desplegador de la llave (`llave/desplegador.ts`): uno por objeto, para que dos creaciones nunca usen la misma
   * secuencia. Se arma al primer pedido de crear con la llave prendida, como una promesa que se guarda sin esperas entre mirar y
   * guardar: dos primeros pedidos a la vez reciben el mismo cerrojo. Si armarlo falla, la promesa se borra y el pedido siguiente
   * lo vuelve a intentar.
   */
  private desplegadorDeLlave: { cuenta: string; listo: Promise<Desplegador> } | null = null;
  /** El cerrojo de la cuenta propia de la renta (`CUENTA_RENTA`), armado una vez: nunca el del desplegador. */
  private cerrojoDeRenta: { cuenta: string; listo: Promise<Cerrojo> } | null = null;
  /** Si la última vez que se quiso armar el cerrojo de la renta lanzó (su semilla no se pudo leer): el estado lo dice. */
  private rentaSinCerrojo = false;
  /**
   * Las selladoras de la llave (`llave/selladoras.ts`, paquete D): un grupo por objeto, con el cerrojo de cada una, para que dos
   * sellos nunca usen la misma secuencia. Se arma al primer pedido de sellar con la llave prendida, como el desplegador: una
   * promesa guardada sin esperas entre mirar y guardar, que se borra si armarla falla.
   */
  private selladorasDeLlave: { clave: string; listo: Promise<GrupoDeSelladoras> } | null = null;
  /** El freno de sellar con la llave, por persona y por conexión (`llave/freno-por-hora.ts`): vive en la memoria del objeto. */
  private readonly frenoDeSellar = new FrenoDeSellar();
  /** Los intentos de unir una cuenta de antes por persona y por conexión, en la memoria del objeto (`llave/rutas-unir.ts`). */
  private readonly frenoDeUnir = new FrenoDeSellar();
  /** Mostrar que uno es quien dice (`identidad/`): sus rutas y su parte de la alarma. */
  private readonly identidad: ParteDeIdentidad;

  constructor(ctx: DurableObjectState, env: EnvPortero) {
    super(ctx, env);
    const sql = ctx.storage.sql;
    // Lo que vale plata se escribe todo o nada: `transactionSync` del objeto.
    this.sql = { exec: (consulta, ...enlaces) => sql.exec(consulta, ...enlaces), transaccion: (fn) => ctx.storage.transactionSync(fn) };
    this.cupos = new Cupos(this.sql);
    // Lo apartado para quien pagó su evento, solo con su variable: apagado no crea ninguna tabla.
    if (!this.cupos.usarApartado(segunSusTablas(leerConfig(env), this.cupos.eventos.listos()).apartar)) console.error(JSON.stringify({ evento: "error-config", faltaAltas: ["tablas-apartado"] }));
    // Con el contrato del sorteo de la configuración: las filas vivas sin contrato (de antes de `sellos_llave.contrato`) lo toman.
    this.tablasLlave = crearTablasDeLlave(this.sql, { contrato: leerConfig(env).contractId, registrar });
    this.rentaLista = crearTablaDeRenta(this.sql, registrar);
    this.identidad = new ParteDeIdentidad({
      env,
      sql: this.sql,
      cupos: this.cupos,
      cfg: () => leerConfig(env),
      tablas: this.tablasLlave,
      proveedor: async () => {
        await this.obtener();
        return this.pollar;
      },
      // Nunca pisa una alarma vencida que todavía no sonó: puede ser la de un sello o un pago, y la hora de esto suele ser de días después.
      adelantarAlarma: async (ms) => {
        const actual = await this.ctx.storage.getAlarm();
        if (actual === null || actual > ms) await this.ctx.storage.setAlarm(ms);
      },
    });
  }

  /** Las rutas de mostrar que uno es quien dice (`identidad/objeto-identidad.ts`): apagadas, no llega ningún pedido acá. */
  async mostrarQuienEs(pedido: PedidoIdentidad): Promise<Respuesta> {
    return this.identidad.atender(pedido);
  }

  /**
   * Las rutas de la llave (`llave/index-llave.ts`): con la llave apagada no llega ningún pedido acá. Las claves de la identidad se
   * leen de las variables en cada pedido y no se guardan (la configuración ya miró que estén y sean distintas).
   */
  async llave(pedido: PedidoLlave): Promise<Respuesta> {
    await this.reintentarAlarmaDelConciliador();
    const claves ={ sesion: this.env.SESION_SECRETO ?? "", persona: this.env.PERSONA_SECRETO_V1 ?? "", correo: this.env.CORREO_SECRETO_V1 ?? "" };
    const cfg = segunSusTablas(leerConfig(this.env), this.cupos.eventos.listos());
    // Lo de la creación, el sello y el aviso por correo, solo con la llave prendida (apagada, el pedido no llega a ningún manejador).
    const crear = cfg.llave.activa && pedido.ruta === "crear" ? await this.dependenciasDeCrear(cfg) : null;
    const sellar = cfg.llave.activa && (pedido.ruta === "sellar" || pedido.ruta === "permiso") ? await this.dependenciasDeSellar(cfg) : null;
    const aviso = cfg.llave.activa ? this.avisoDeLlave(cfg) : null;
    // Lo que se atiende (`comprado`) también las lleva: su aviso de la bolsa sale solo si unir puede salir de verdad
    // (`porQueNoSeUne`). Armarlas no le pide nada al proveedor: son sus funciones, y `comprado` solo mira que estén.
    const conUnir = pedido.ruta === "unir" || pedido.ruta === "comprado";
    const unir = cfg.llave.activa && conUnir ? await this.dependenciasDeUnir() : null;
    // El cupón, la orden, el pago y lo que se atiende con la llave (#552) usan la puerta de las altas: solo en la red principal y
    // con las altas.
    const deLoComprado = pedido.ruta === "cupon" || pedido.ruta === "orden" || pedido.ruta === "pago" || pedido.ruta === "comprado";
    const comprado = cfg.llave.activa && deLoComprado ? await this.dependenciasDeLoComprado() : null;
    const compradoConFalla = comprado === "falla";
    return atenderLlaveEnElObjeto(pedido, {
      sql: this.sql,
      tablas: this.tablasLlave,
      cfg,
      reloj: () => Date.now(),
      cupos: this.cupos,
      claves,
      registrar,
      ...(crear ? { crear } : {}),
      ...(sellar ? { sellar } : {}),
      ...(aviso ? { aviso } : {}),
      ...(unir ? { unir } : {}),
      ...(comprado && comprado !== "falla" ? { comprado } : {}),
      ...(compradoConFalla ? { compradoConFalla } : {}),
    });
  }

  /** Entrar con el correo y un código (`llave/rutas-correo.ts`): con `CORREO_PROPIO` apagado no llega ningún pedido acá. */
  async correoPropio(pedido: PedidoDeCorreo): Promise<Respuesta> {
    const cfg = segunSusTablas(leerConfig(this.env), this.cupos.eventos.listos());
    const claves = { sesion: this.env.SESION_SECRETO ?? "", persona: this.env.PERSONA_SECRETO_V1 ?? "", correo: this.env.CORREO_SECRETO_V1 ?? "" };
    const aviso = cfg.llave.activa ? this.avisoDeLlave(cfg) : null;
    const contexto = contextoDeCorreo(this.env, cfg, () => ({ sql: this.sql, tablas: this.tablasLlave, cfg, reloj: () => Date.now(), cupos: this.cupos, claves, registrar, ...(aviso ? { aviso } : {}) }));
    const unir = contexto && pedido.ruta === "entrar" ? await this.dependenciasDeUnir() : null;
    return atenderCorreoEnElObjeto(pedido, contexto && unir ? { ...contexto, unir } : contexto);
  }

  /** Entrar con la huella (`llave/rutas-huella.ts`): con `HUELLA_ENTRA` apagada no llega ningún pedido acá. */
  async huella(pedido: PedidoDeHuellaAlObjeto): Promise<Respuesta> {
    const claves = { sesion: this.env.SESION_SECRETO ?? "", persona: this.env.PERSONA_SECRETO_V1 ?? "", correo: this.env.CORREO_SECRETO_V1 ?? "" };
    return atenderHuellaEnElObjeto(pedido, { sql: this.sql, tablas: this.tablasLlave, cfg: leerConfig(this.env), reloj: () => Date.now(), cupos: this.cupos, claves, registrar });
  }

  /** Si entrar con la huella está apagado en caliente: el Worker lo recuerda un minuto por nodo. Solo lee. */
  async huellaFrenada(): Promise<boolean> {
    return huellaEnPausa((clave) => this.cupos.ajuste(clave));
  }

  /**
   * Lo que unir una cuenta de antes necesita del objeto (`llave/rutas-unir.ts`): el proveedor de cuentas de la red principal (su
   * verificación de la sesión y la ficha de un usuario, por el turno de las fichas) y el freno de intentos. Null sin el proveedor:
   * unir contesta 503 `apagado` `pollar`. Las arma también lo que se atiende (`comprado`), que solo mira que estén: por eso
   * armarlas no llama al proveedor ni pide fichas. Nunca lanza.
   */
  private async dependenciasDeUnir(): Promise<DependenciasDeUnir | null> {
    try {
      await this.obtener();
    } catch {
      return null;
    }
    const pollar = this.pollar;
    if (!pollar) return null;
    return { verificar: (t) => pollar.verificar(t), ficha: (u) => pollar.fichaDelRegalo(u, "llave-unir"), turno: this.turnoDeFichas, freno: this.frenoDeUnir };
  }

  /**
   * Lo que el cupón, la orden y el pago con la llave necesitan de la puerta de las altas (`PuertaAltas.paraLaLlave`): null fuera
   * de la red principal o sin la puerta, y entonces esas rutas contestan 503 `apagado` `config`. `falla` si armarla lanzó: lo
   * mismo para esas tres, y lo que se atiende (14) contesta 503 en lugar de decir que no atiende nada. Nunca lanza.
   */
  private async dependenciasDeLoComprado(): Promise<DependenciasDeComprado | null | "falla"> {
    try {
      await this.obtener();
      return this.puerta?.paraLaLlave() ?? null;
    } catch (e) {
      registrar("error-interno", { donde: "comprado-dependencias", error: e instanceof Error ? e.name : "desconocido" });
      return "falla";
    }
  }

  /**
   * Lo que el sello con la llave necesita del objeto (paquete D): la red de la llave, las selladoras de la configuración con la
   * llave del Worker que firma en todas (`CLAVE_SELLADORAS`), y el sobre de la patrocinadora con la llave del Worker, como en los
   * sellos de hoy. Las filas de las selladoras se anotan en la base (sin pisar su pendiente). Null si falta algo: sellar contesta
   * 500 `interno` y lo anota. Nunca lanza.
   */
  private async dependenciasDeSellar(cfg: Config): Promise<DependenciasDeSellar | null> {
    try {
      const cuentas = cfg.llave.selladoras;
      const semilla = this.env.CLAVE_SELLADORAS;
      if (!cuentas.length || !semilla) return null;
      await this.obtener();
      const firmante = this.firmante;
      const patrocinadora = cuentaPatrocinadoraDe(this.env);
      if (!firmante || !patrocinadora) return null;
      const clave = cuentas.join(",");
      // Mirar y guardar, sin esperas en el medio: el firmante se espera después, sobre la promesa ya guardada.
      if (this.selladorasDeLlave?.clave !== clave) {
        const listo = firmanteDe(semilla).then((f) => {
          asegurarSelladoras(this.sql, cuentas, Date.now());
          return new GrupoDeSelladoras({ cuentas, firmante: f, sql: this.sql, reloj: () => Date.now() });
        });
        this.selladorasDeLlave = { clave, listo };
        listo.catch(() => {
          if (this.selladorasDeLlave?.listo === listo) this.selladorasDeLlave = null;
        });
      }
      const selladoras = await this.selladorasDeLlave.listo;
      return {
        red: new RpcRedLlave(cfg.rpcUrls),
        selladoras,
        freno: this.frenoDeSellar,
        envolver: (xdr) => envolverConPatrocinadora(xdr, { cuentaPatrocinadora: patrocinadora, firmante, inclusionBump: cfg.inclusionBump, passphrase: cfg.passphrase }),
        alQuedarEnElAire: () => void this.programar(),
      };
    } catch (e) {
      registrar("error-interno", { donde: "sellar-dependencias", error: e instanceof Error ? e.name : "desconocido" });
      return null;
    }
  }

  /**
   * Lo que la creación de cuentas necesita del objeto: la red de la llave, el cerrojo del desplegador (con su llave,
   * `CLAVE_DESPLEGADOR`, que tiene que ser la del desplegador de la red) y el sobre de la patrocinadora con la llave del Worker,
   * como en los sellos. Null si falta algo: crear contesta 500 `interno` y lo anota. Nunca lanza.
   */
  private async dependenciasDeCrear(cfg: Config): Promise<DependenciasDeCrear | null> {
    try {
      const d = await this.desplegadorYSobre(cfg);
      if (!d) return null;
      return { red: new RpcRedLlave(cfg.rpcUrls), desplegador: d.desplegador, envolver: d.envolver, alQuedarEnElAire: () => void this.programar() };
    } catch (e) {
      registrar("error-interno", { donde: "crear-dependencias", error: e instanceof Error ? e.name : "desconocido" });
      return null;
    }
  }

  /**
   * El cerrojo del desplegador (con su llave, `CLAVE_DESPLEGADOR`, que tiene que ser la del desplegador de la red) y el sobre de la
   * patrocinadora con la llave del Worker: solo para la creación de cuentas. El cerrojo mira en la base una creación que todavía
   * puede entrar. La renta tiene su propia cuenta y su propio cerrojo (`rentaYSobre`): una creación nunca espera por ella. Null si
   * falta algo. Lanza si armar el firmante falla (quien llama lo anota).
   */
  private async desplegadorYSobre(cfg: Config): Promise<{ desplegador: Desplegador; envolver: (xdr: string) => Promise<string> } | null> {
    const cuenta = cfg.llave.desplegador;
    const semilla = this.env.CLAVE_DESPLEGADOR;
    if (!cuenta || !semilla) return null;
    await this.obtener();
    const firmante = this.firmante;
    const patrocinadora = cuentaPatrocinadoraDe(this.env);
    if (!firmante || !patrocinadora) return null;
    // Mirar y guardar, sin esperas en el medio: el firmante se espera después, sobre la promesa ya guardada.
    if (this.desplegadorDeLlave?.cuenta !== cuenta) {
      const ocupadoEnLaBase = () => creacionEnElAire(this.sql, Date.now());
      const listo = firmanteDe(semilla).then((firmante) => new Desplegador({ cuenta, firmante, ocupadoEnLaBase }));
      this.desplegadorDeLlave = { cuenta, listo };
      listo.catch(() => {
        if (this.desplegadorDeLlave?.listo === listo) this.desplegadorDeLlave = null;
      });
    }
    const desplegador = await this.desplegadorDeLlave.listo;
    return { desplegador, envolver: (xdr) => envolverConPatrocinadora(xdr, { cuentaPatrocinadora: patrocinadora, firmante, inclusionBump: cfg.inclusionBump, passphrase: cfg.passphrase }) };
  }

  /**
   * El cerrojo de la cuenta propia de la renta (`CUENTA_RENTA`, con su semilla `CLAVE_RENTA`) y el sobre de la patrocinadora con la
   * llave del Worker. Es otra cuenta que la del desplegador, con su propia secuencia: una renta en el aire nunca le hace esperar a una
   * creación de cuenta. El cerrojo mira en la base una renta suya que todavía puede entrar, así después de un reinicio tampoco manda
   * otra con la misma secuencia. Null si falta algo. Lanza si armar el firmante falla (quien llama lo anota).
   */
  private async rentaYSobre(cfg: Config): Promise<{ cerrojo: Cerrojo; envolver: (xdr: string) => Promise<string> } | null> {
    const cuenta = cfg.llave.renta;
    const semilla = this.env.CLAVE_RENTA;
    if (!cuenta || !semilla) return null;
    await this.obtener();
    const firmante = this.firmante;
    const patrocinadora = cuentaPatrocinadoraDe(this.env);
    if (!firmante || !patrocinadora) return null;
    if (this.cerrojoDeRenta?.cuenta !== cuenta) {
      const ocupadoEnLaBase = () => rentaEnElAire(this.sql, Date.now());
      const listo = firmanteDe(semilla).then((f) => {
        if (f.clavePublica !== cuenta) throw new Error("renta-firmante");
        return new Cerrojo({ cuenta, firmante: f, ocupadoEnLaBase });
      });
      this.cerrojoDeRenta = { cuenta, listo };
      listo.catch(() => {
        if (this.cerrojoDeRenta?.listo === listo) this.cerrojoDeRenta = null;
      });
    }
    const cerrojo = await this.cerrojoDeRenta.listo;
    return { cerrojo, envolver: (xdr) => envolverConPatrocinadora(xdr, { cuentaPatrocinadora: patrocinadora, firmante, inclusionBump: cfg.inclusionBump, passphrase: cfg.passphrase }) };
  }

  /**
   * Si la renta puede correr con estas tablas: la suya, las de la llave que el cierre necesita y las columnas de la llave en `uso` y
   * `derechos` (la bolsa y los sorteos de la persona). Sin alguna, la renta no hace nada.
   */
  private rentaPuede(): boolean {
    return this.rentaLista && !this.tablasLlave.sinCierre && this.cupos.columnasDeLlaveQueFaltan().length === 0;
  }

  /**
   * Cuándo tiene trabajo la renta (ms), sin red, o null: con la llave prendida, la próxima cuenta que toca o lo que está en el aire.
   * Con la llave apagada, solo lo que quedó en el aire, a su ritmo (cada vez más espaciado: nunca hace girar la alarma). Nunca lanza.
   */
  private proximaDeRenta(cfg: Config): number | null {
    if (!this.rentaPuede()) return null;
    const ahora = Date.now();
    if (cfg.llave.activa) return proximaRenta(this.sql, ahora);
    try {
      return proximaEnElAire(this.sql, ahora);
    } catch {
      return ahora + 3_600_000;
    }
  }

  /** Si hay una renta de la llave en el aire. Nunca lanza. */
  private rentaEnCurso(): boolean {
    try {
      return this.sql.exec("SELECT 1 AS n FROM renta_llave WHERE nota IN ('extendiendo','restaurando') LIMIT 1").toArray().length > 0;
    } catch {
      return false;
    }
  }

  /**
   * La parte de la alarma que mantiene vivas las cuentas de la llave (`vueltaDeRenta`): con la llave prendida, la tanda del día; con
   * la llave apagada, solo termina lo que quedó en el aire. Devuelve cuándo vuelve a tener trabajo (ms), o null.
   */
  private async vueltaDeRentaDeLlave(): Promise<number | null> {
    if (!this.rentaPuede()) return null;
    const cfg = leerConfig(this.env);
    const prendida = cfg.llave.activa;
    if (!prendida && !this.rentaEnCurso()) return null;
    let d: { cerrojo: Cerrojo; envolver: (xdr: string) => Promise<string> } | null = null;
    if (prendida) {
      try {
        d = await this.rentaYSobre(cfg);
        this.rentaSinCerrojo = false;
      } catch (e) {
        this.rentaSinCerrojo = true;
        registrar("error-interno", { donde: "renta-dependencias", error: e instanceof Error ? e.name : "desconocido" });
      }
    }
    const r = await vueltaDeRenta({
      sql: this.sql,
      cupos: this.cupos,
      red: new RpcRedLlave(cfg.rpcUrls),
      reloj: () => Date.now(),
      cfg: { red: cfg.red, passphrase: cfg.passphrase, inclusionBump: cfg.inclusionBump },
      origen: d?.cerrojo ?? null,
      envolver: d?.envolver ?? null,
      prendida,
      // El evento manda: con sellos, sorteos o creaciones de cuenta recientes o en el aire, o con un pago de premio en el aire de las
      // últimas dos horas (uno más viejo está trabado, no en curso), la renta espera a la vuelta siguiente. Se mira al empezar, antes
      // de leer las cuentas, antes de cada control en vivo y antes de cada envío.
      evento: () => eventoEnCurso(this.sql, Date.now()) || this.pagosRecientesEnElAire(Date.now()) > 0,
      registrar,
    });
    if (r.miradas > 0) registrar("llave-renta", { resultado: "vuelta", miradas: r.miradas, extendidas: r.extendidas, restauradas: r.restauradas });
    return r.proxima;
  }

  /**
   * El aviso por correo de la llave (crear y perdida): con `LLAVE_AVISO_CORREO`, el remitente de `CORREO_DE` y el enlace de envío
   * (en la red principal, como el correo de bienvenida). Null si falta algo: no se avisa y la acción sigue.
   */
  private avisoDeLlave(cfg: Config): Aviso | null {
    if (!cfg.llave.avisoCorreo) return null;
    const enlace = this.env.CORREO;
    const de = (this.env.CORREO_DE ?? "").trim();
    if (!esEnlaceDeCorreo(enlace) || !esCorreo(de)) {
      registrar("llave-aviso", { resultado: "sin-correo-config" });
      return null;
    }
    return avisoPorCorreo(mensajeroDeCloudflare(enlace, de), registrar);
  }

  /**
   * La parte de la alarma que termina las creaciones de cuentas de la llave (`terminarCreaciones`): solo con la llave prendida,
   * sus tablas y las columnas que el cierre necesita (`sinCierre`: sin una opcional las rutas se apagan y esto sigue), y alguna
   * `creando`. Si no, no hace nada.
   */
  private async vueltaDeCreaciones(): Promise<boolean> {
    const cfg = leerConfig(this.env);
    if (!cfg.llave.activa || this.tablasLlave.sinCierre || this.cupos.columnasDeLlaveQueFaltan().length > 0 || !hayCreaciones(this.sql)) return false;
    return terminarCreaciones({ sql: this.sql, cupos: this.cupos, red: new RpcRedLlave(cfg.rpcUrls), reloj: () => Date.now(), passphrase: cfg.passphrase, registrar });
  }

  /**
   * La parte de la alarma que termina los sellos con la llave (`terminarSellos`): con sus tablas, las columnas que el cierre
   * necesita (`sinCierre`: sin una opcional, como `contrato`, las rutas se apagan pero lo ya reservado se cierra igual y la columna
   * se lee vacía) y algún sello en el aire o esperando su sorteo, aunque la llave se haya apagado después (lo ya mandado se termina
   * igual; sus filas de `uso` no las cierra la parte de los sellos de hoy). Sin la llave nunca hubo uno y no hace nada. Devuelve
   * cuándo volver (ms), o null.
   */
  private async vueltaDeSellos(): Promise<number | null> {
    if (this.tablasLlave.sinCierre || this.cupos.columnasDeLlaveQueFaltan().length > 0 || !haySellosPendientes(this.sql)) return null;
    const cfg = leerConfig(this.env);
    // Los turnos de los sobres del grupo de la ruta, si en este objeto ya se armó: sin grupo, ninguna ruta está decidiendo nada.
    const grupo = this.selladorasDeLlave ? await this.selladorasDeLlave.listo.catch(() => null) : null;
    return terminarSellos({ sql: this.sql, cupos: this.cupos, red: new RpcRedLlave(cfg.rpcUrls), reloj: () => Date.now(), registrar, ...(grupo ? { turnos: grupo.turnos } : {}) });
  }

  /**
   * El tope en caliente de los desafíos de la llave por hora y por grupo de dirección (`llave_desafio_hora`), para el freno del
   * Worker, que lo recuerda un minuto por nodo. Solo lee.
   */
  async topeDeDesafios(): Promise<number> {
    return desafiosPorHora((clave) => this.cupos.ajuste(clave));
  }

  /**
   * `POST /v1/admin/llave/devolver` (solo mainnet y con la llave prendida, la clave ya la miró el Worker): devuelve a su persona lo
   * que gastó un sello tardío con la llave que no volvió solo (`llave/devolver-a-mano.ts`).
   */
  private devolverDeLlave(datos: unknown): Respuesta {
    if (!leerConfig(this.env).llave.activa) return { estado: 404, cuerpo: { motivo: "no-existe" } };
    if (this.tablasLlave.sinCierre || this.cupos.columnasDeLlaveQueFaltan().length > 0) return { estado: 503, cuerpo: { motivo: "apagado", detalle: "tablas-llave" } };
    return devolverSelloAMano({ sql: this.sql, cupos: this.cupos, registrar }, datos);
  }

  /**
   * `POST /v1/admin/llave/cuentas` y `/perdida` (solo mainnet y con la llave prendida, la clave ya la miró el Worker): las cuentas de
   * sellar de quien escribe desde un correo, y marcar perdida una suya (`llave/perdida-a-mano.ts`).
   */
  private async aparatoPerdido(accion: "llave-cuentas" | "llave-perdida", datos: unknown): Promise<Respuesta> {
    const cfg = leerConfig(this.env);
    if (!cfg.llave.activa) return { estado: 404, cuerpo: { motivo: "no-existe" } };
    if (this.tablasLlave.sinLlaves) return { estado: 503, cuerpo: { motivo: "apagado", detalle: "tablas-llave" } };
    const aviso = accion === "llave-perdida" ? this.avisoDeLlave(cfg) : null;
    const d = { sql: this.sql, cupos: this.cupos, secretoDelCorreo: this.env.CORREO_SECRETO_V1 ?? "", registrar, ...(aviso ? { aviso } : {}) };
    return accion === "llave-cuentas" ? cuentasDelCorreo(d, datos) : marcarPerdidaAMano(d, datos);
  }

  /**
   * `POST /v1/admin/regalos/huellas` (solo mainnet, la clave ya la miró el Worker): la huella del correo de los regalos de antes
   * (`llave/relleno-huellas.ts`). Pide el proveedor y `CORREO_SECRETO_V1`, no la llave prendida: se corre antes de prenderla.
   */
  private async rellenarHuellas(datos: unknown): Promise<Respuesta> {
    const secreto = secretoDeCorreo(this.env);
    const pollar = this.pollar;
    const altas = this.altas;
    if (!pollar || !altas) return { estado: 503, cuerpo: { motivo: "apagado", detalle: "pollar" } };
    if (!secreto) return { estado: 503, cuerpo: { motivo: "apagado", detalle: "correo-secreto" } };
    // Solo sus tablas: una de la llave que el relleno no usa y no se pudo crear no lo frena.
    if (this.tablasLlave.faltan.some((t) => TABLAS_DEL_RELLENO.includes(t))) return { estado: 503, cuerpo: { motivo: "apagado", detalle: "tablas-llave" } };
    return rellenarHuellas(
      {
        sql: this.sql,
        altas,
        ficha: (usuario) => pollar.fichaDelRegalo(usuario, "relleno-huellas"),
        huellaDe: (correo) => huellaDeCorreo(correo, secreto),
        turno: this.turnoDeFichas,
        registrar,
      },
      datos,
    );
  }

  /**
   * `POST /v1/admin/libro/huellas` (solo mainnet, la clave ya la miró el Worker): la huella del correo de cada usuario del libro,
   * para reconocer las cuentas de antes (`llave/relleno-libro.ts`). Como el de los regalos, pide el proveedor y `CORREO_SECRETO_V1`,
   * no la llave prendida, y comparte con él el turno y el cerrojo.
   */
  private async rellenarLibro(datos: unknown): Promise<Respuesta> {
    const secreto = secretoDeCorreo(this.env);
    const pollar = this.pollar;
    if (!pollar) return { estado: 503, cuerpo: { motivo: "apagado", detalle: "pollar" } };
    if (!secreto) return { estado: 503, cuerpo: { motivo: "apagado", detalle: "correo-secreto" } };
    if (!unionesListas(this.tablasLlave) || this.tablasLlave.faltan.some((t) => TABLAS_DEL_RELLENO.includes(t))) return { estado: 503, cuerpo: { motivo: "apagado", detalle: "tablas-llave" } };
    return rellenarLibro(
      {
        sql: this.sql,
        ficha: (usuario) => pollar.fichaDelRegalo(usuario, "relleno-libro"),
        fichaDeCuenta: (cuenta) => pollar.fichaDeLaCuenta(cuenta, "relleno-libro"),
        huellaDe: (correo) => huellaDeCorreo(correo, secreto),
        turno: this.turnoDeFichas,
        unionPausada: () => unionEnPausa((clave) => this.cupos.ajuste(clave)),
        registrar,
      },
      datos,
    );
  }

  /**
   * `POST /v1/admin/llave/unir` y `/desunir` (solo mainnet y con la llave prendida, la clave ya la miró el Worker): unir y deshacer
   * a mano una cuenta de antes (`llave/uniones-a-mano.ts`).
   */
  private async unionesAMano(accion: "llave-unir" | "llave-desunir", datos: unknown): Promise<Respuesta> {
    if (!leerConfig(this.env).llave.activa) return { estado: 404, cuerpo: { motivo: "no-existe" } };
    if (this.tablasLlave.sinLlaves || !unionesListas(this.tablasLlave)) return { estado: 503, cuerpo: { motivo: "apagado", detalle: "tablas-llave" } };
    const d = { sql: this.sql, secretoDelCorreo: this.env.CORREO_SECRETO_V1 ?? "", registrar };
    return accion === "llave-unir" ? unirAMano(d, datos) : desunirAMano(d, datos);
  }

  /**
   * `POST /v1/admin/llave/formas`, `/soltar` y `/borrar-nombre` (solo mainnet y con la llave prendida, la clave ya la miró el Worker): con qué se entra a la
   * cuenta de un correo, y deshacer una unión equivocada (`llave/formas-a-mano.ts`).
   */
  private async formasDeEntrarAMano(accion: AccionDeFormas, datos: unknown): Promise<Respuesta> {
    const { llave } = leerConfig(this.env);
    if (!llave.activa) return { estado: 404, cuerpo: { motivo: "no-existe" } };
    if (this.tablasLlave.sinLlaves) return { estado: 503, cuerpo: { motivo: "apagado", detalle: "tablas-llave" } };
    const claves = { persona: this.env.PERSONA_SECRETO_V1 ?? "", correo: this.env.CORREO_SECRETO_V1 ?? "" };
    return formasAMano(accion, { sql: this.sql, cupos: this.cupos, claves, registrar }, datos);
  }

  private async obtener(): Promise<Portero> {
    if (this.portero) {
      await this.reintentarAlarmaDelConciliador();
      return this.portero;
    }
    if (this.env.CLAVE_PATROCINADOR && !this.firmante) {
      try {
        this.firmante = await firmanteDe(this.env.CLAVE_PATROCINADOR);
      } catch {
        // Una llave mal pegada: se avisa en la bitácora (sin la llave) y el portero queda sin firmante, con /cupo diciendo "config".
        console.error("[patrocinio] la llave del Worker (CLAVE_PATROCINADOR) no se pudo leer: revisar el secreto");
        this.firmante = null;
      }
    }
    const cfg = segunSusTablas(leerConfig(this.env), this.cupos.eventos.listos());
    // El plan del equipo sube el cupo: sin `CUENTA_URL` no se pregunta nada. Una dirección mal escrita se avisa y se ignora (no apaga al portero).
    if ((this.env.CUENTA_URL ?? "").trim() && !cfg.cuentaUrl) console.error(JSON.stringify({ evento: "error-config", falta: ["cuenta-url"] }));
    const planes = cfg.cuentaUrl ? new Planes(cfg.cuentaUrl, (...a: Parameters<typeof fetch>) => fetch(...a), () => Date.now(), registrar) : null;
    const red = new RpcRed(cfg.rpcUrls);
    // La sorteadora, solo con el sorteo del servidor prendido y su llave cargada. Sin ella, `/v1/sorteo` da 503 apagado.
    let sorteadora: Sorteadora | null = null;
    if (cfg.sorteoServidor && cfg.cuentaSorteadora && cfg.contractId) {
      try {
        if (this.env.CLAVE_SORTEADORA) {
          const firmante = await firmanteDe(this.env.CLAVE_SORTEADORA);
          sorteadora = new Sorteadora({ passphrase: cfg.passphrase, contractId: cfg.contractId, cuenta: cfg.cuentaSorteadora, red, firmante });
        }
      } catch {
        sorteadora = null;
      }
      if (!sorteadora) console.error(JSON.stringify({ evento: "error-config", faltaAltas: ["clave-sorteadora"] }));
    }
    // La persona dueña de una cuenta de la llave (paquete D), para el sorteo por el servicio. Sin sus tablas, ninguna. Sin una
    // columna opcional (rutas apagadas), lo ya sellado se sigue sorteando.
    const duenoDeLlave = (cuenta: string): string | null => (this.tablasLlave.sinCierre ? null : duenoDeLaCuenta(this.sql, cuenta));
    // Un lector por RPC, para volver a probar un sello con la llave que entró tarde con otro RPC de la lista (paquete D).
    const redesSueltas = cfg.rpcUrls.map((url) => new RpcRed([url]));
    this.portero = new Portero(cfg, this.cupos, red, this.firmante, cuentaPatrocinadoraDe(this.env), () => Date.now(), () => void this.programar(), registrar, planes, sorteadora, duenoDeLlave, redesSueltas, async () => this.pollar?.creditosPronto(ESPERA_CREDITOS_MS) ?? { ok: false }, (ahora) => this.puerta?.prometidoAparte(ahora) ?? 0);
    if (cfg.red === "mainnet") {
      // El último saldo de créditos vive en los ajustes: si el objeto arranca de nuevo con Pollar caído, sigue valiendo sus 10 minutos.
      const pollar = pollarDe({ secreto: this.env.POLLAR_SECRETO, appId: cfg.pollarAppId, fetch: (u, i) => fetch(u, i), registrar, memoriaCreditos: memoriaEnAjustes(this.cupos) });
      const altas = new Altas(this.sql, this.cupos);
      this.pollar = pollar;
      this.altas = altas;
      // Con la llave prendida y sus tablas, el regalo del proveedor mira la huella del correo: uno por correo entre los dos caminos.
      const secretoCorreo = cfg.llave.activa && !this.tablasLlave.sinLlaves ? secretoDeCorreo(this.env) : null;
      // Y los regalos que esa bienvenida da sin poder leer la ficha (y los de antes) los concilia la alarma, de a uno.
      this.conciliador =
        secretoCorreo && pollar
          ? { sql: this.sql, ficha: (u) => pollar.fichaDelRegalo(u, "conciliar-huella"), huellaDe: (c) => huellaDeCorreo(c, secretoCorreo), turno: this.turnoDeFichas, reloj: () => Date.now(), registrar }
          : null;
      this.ganadoras = new Ganadoras(this.sql);
      // Los pagos de premios y los retiros: sus tablas y su portero, cada uno con su try/catch (lo nuevo no tumba a los sellos).
      this.armarPagos(cfg, red, this.portero);
      // La tabla del alta de quien ganó, igual: apagada o no, se crea sin poder tumbar nada.
      this.armarAltaPremio();
      // Los pagos: las órdenes nuevas solo con ALTAS_PAGO=1, pero los pagos de las que ya existen se leen igual. Con las tablas de
      // los retiros, el costo que paga quien retira se reconoce por su transacción y no cae a los pagos sueltos.
      // Con la venta por unidad en `PRECIOS`, lo que llega de más o dos veces a una de sus órdenes se convierte en sorteos con los
      // frenos de la puerta, y cada lectura refresca antes el saldo que miran. Sin el producto, la lectura de siempre.
      const unidad = unidadDe(cfg);
      const conversion: Conversion | null = unidad
        ? { precio: () => unidad, permite: (c, ahora) => this.puerta?.permiteConvertir(c, ahora) ?? false }
        : null;
      // Con la venta por unidad, además, la lectura nueva: los pagos chicos sin orden no escriben fila, se pone al día con muchas
      // páginas y la alarma lee sola mientras haya órdenes vivas (`VigilanteDeCobros`).
      const vigilante = unidad !== null;
      const opcionesCobros = {
        ...(this.usoPagos ? { costos: this.usoPagos } : {}),
        ...(conversion ? { conversion } : {}),
        ...(vigilante ? { vigilante } : {}),
      };
      const cobros = new Cobros(this.sql, this.cupos, opcionesCobros);
      this.cobros = cobros;
      const antes = unidad && pollar ? { antes: () => pollar.creditos() } : {};
      const alDia = vigilante ? { alDia: true } : {};
      const cuentaCobros = cfg.cuentaCobros;
      const lector = cuentaCobros
        ? new LectorDeCobros({ cobros, cuenta: cuentaCobros, fetch: (u, i) => fetch(u, i), registrar, ...antes, ...alDia })
        : null;
      this.lector = lector;
      this.vigilante = vigilante && lector ? new VigilanteDeCobros({ cobros, lector }) : null;
      // La compra con QR: las compras en curso y sus reservas se leen siempre (también con COMPRAS_QR en "0"), para
      // terminar lo que ya empezó y para el piso.
      const compras = new ComprasQr(this.sql, cfg);
      // Sin la hora del último aviso (no se pudo sumar al arrancar), la vigilancia de firmas cuenta sin ella.
      if (this.cupos.faltaColumna("compras_qr", "avisada")) compras.sinHoraDeAviso();
      // Cómo lee la puerta un sorteo de la red, para el alta de quien ganó: solo existe con el contrato oficial de la red.
      const contrato = cfg.contractId;
      const leerElSorteo = contrato
        ? (origen: string, id: bigint) => leerSorteo(red, { passphrase: cfg.passphrase, contractId: contrato, origen }, id)
        : null;
      // El correo de bienvenida, con su try/catch: apagado (o sin lo que necesita) es null y la puerta no recibe el aviso.
      this.correo = this.armarCorreo(cfg, pollar, altas);
      this.puerta = new PuertaAltas({
        cfg,
        cupos: this.cupos,
        altas,
        pollar,
        cuponSecreto: this.env.CUPON_SECRETO ?? null,
        red,
        registrar,
        cobros,
        lector,
        compras,
        pagos: this.usoPagos,
        altasPremio: this.altasPremio,
        ganadoras: this.ganadoras,
        altasPagadas: this.altasPagadas,
        cuentaPatrocinadora: cuentaPatrocinadoraDe(this.env),
        ...(leerElSorteo ? { leerSorteo: leerElSorteo } : {}),
        ...(this.correo ? { alRegalar: () => void this.programarCorreo("regalo") } : {}),
        // Con la alarma de cobros, crear una orden la pide: el pago se acredita aunque la persona cierre la pantalla.
        ...(this.vigilante ? { alCrearOrden: () => void this.programar() } : {}),
        ...(secretoCorreo ? { huellaDeCorreo: (correo: string) => huellaDeCorreo(correo, secretoCorreo) } : {}),
        turnoDeFichas: this.turnoDeFichas,
        ...(this.conciliador ? { alPendiente: () => void this.programarConciliador() } : {}),
      });
      this.administracion = new Administracion({ cfg, cupos: this.cupos, altas, cuponSecreto: this.env.CUPON_SECRETO ?? null, red, registrar, cobros, lector, compras, compraConQr: (orden) => this.packsConQr?.compraDe(orden) ?? null });
      this.exportaAltas = true;
      this.qrBanco = this.armarQrBanco(cfg, cobros);
      this.packsConQr = this.armarPacksConQr(cfg, cobros, red);
      if (cfg.altas && (this.env.CUPONES_TOKEN ?? "").length >= 32 && this.env.CUPONES_TOKEN === this.env.ADMIN_TOKEN) console.error(JSON.stringify({ evento: "error-config", faltaAltas: ["claves-iguales"] }));
      // Los secretos que faltan para las altas (nombres fijos, sin valores): las rutas dan 503 apagado hasta cargarlos.
      const faltaSecretos = [...(cfg.altas && !pollar ? ["pollar-llave"] : []), ...(cfg.altas && (this.env.CUPON_SECRETO ?? "").length < 32 ? ["cupon-secreto"] : [])];
      if (faltaSecretos.length) console.error(JSON.stringify({ evento: "error-config", faltaAltas: faltaSecretos }));
    }
    // La clave de lectura pegada igual a la de administración: quien solo miraría podría apagar. Se anota como error de
    // configuración, como con el par cupones/administración (nombres fijos, sin valores).
    if ((this.env.TOKEN_LECTURA ?? "").length >= ADMIN_MINIMO && this.env.TOKEN_LECTURA === this.env.ADMIN_TOKEN)
      console.error(JSON.stringify({ evento: "error-config", faltaAltas: ["claves-iguales"] }));
    const falta = this.portero.faltaDeConfig();
    if (falta.length) console.error(JSON.stringify({ evento: "error-config", falta }));
    // Lo que se prendió de las altas y no se puede usar (nombres fijos, sin valores): no apaga al portero, solo eso.
    if (cfg.faltaAltas.length) console.error(JSON.stringify({ evento: "error-config", faltaAltas: cfg.faltaAltas }));
    // Una columna nueva que no se pudo sumar al arrancar: el objeto sigue (sellos, sorteos y cupones) y la venta queda cerrada.
    const columnas = this.cupos.columnasQueFaltan();
    if (columnas.length) console.error(JSON.stringify({ evento: "error-config", faltaAltas: ["columnas-nuevas"], columnas, error: this.cupos.errorDeColumnas() }));
    // La llave de quien organiza pedida (`LLAVE = "1"`) sin algo de lo que necesita, o sin sus tablas o sus columnas: queda apagada
    // o en 503, y se anota con nombres fijos. Sin `LLAVE`, nada.
    const faltaLlave = [...cfg.llave.falta, ...(cfg.llave.activa ? this.cupos.columnasDeLlaveQueFaltan() : []), ...(cfg.llave.activa ? this.tablasLlave.faltan : [])];
    if (faltaLlave.length) console.error(JSON.stringify({ evento: "error-config", faltaLlave }));
    // Con la llave prendida y sin la cuenta de la renta: la llave sigue, pero nadie mantiene vivas las cuentas. Se anota, y el estado
    // lo dice (`passkey.renta.apagada`).
    if (cfg.llave.activa && cfg.llave.faltaRenta.length) console.error(JSON.stringify({ evento: "error-config", faltaRenta: cfg.llave.faltaRenta }));
    // La tabla del tope de cada sorteo que no se pudo crear al arrancar: el objeto sigue y ningún sello tardío vuelve solo.
    if (this.cupos.faltaSorteosDevueltos()) {
      const error = this.cupos.errorDeSorteosDevueltos();
      console.error(JSON.stringify({ evento: "error-config", faltaAltas: ["tablas-sorteos-devueltos"], error }));
    }
    // La tabla de los sorteos que pagó el servicio: no cierra nada ni va a `faltaAltas`. Sin ella, el ocupado temprano de
    // `/v1/sorteo` deja de valer y cada pedido sigue el camino completo.
    if (this.cupos.faltaSorteosConocidos()) {
      const error = this.cupos.errorDeSorteosConocidos();
      console.error(JSON.stringify({ evento: "error-config", tabla: "sorteos_conocidos", error }));
    }
    // Un objeto que arranca con cosas en el aire (se reinició o se desplegó entre reservar y mandar) vuelve a armar su alarma.
    // Con la llave prendida, también una creación de cuenta sin terminar. Sin una columna opcional de la llave las rutas quedan
    // apagadas, pero lo que ya está en el aire se cierra igual (`sinCierre`).
    const creaciones = cfg.llave.activa && !this.tablasLlave.sinCierre && hayCreaciones(this.sql);
    // Y un sello con la llave en el aire o esperando su sorteo (sin la llave nunca hubo uno).
    const sellos = !this.tablasLlave.sinCierre && haySellosPendientes(this.sql);
    if (this.cupos.enElAire() > 0 || this.pagosEnElAire() > 0 || this.cobrosVivos() || creaciones || sellos) await this.programar();
    // La renta de las cuentas de la llave: con la llave prendida y alguna cuenta que mantener, su próxima vuelta (una por día),
    // y lo que quedó en el aire. Así la tarea diaria no depende de que algo más pida la alarma.
    const renta = this.proximaDeRenta(cfg);
    if (renta !== null) await this.adelantarAlarma(Math.max(renta, Date.now() + ALARMA_MS));
    // Los QR de un banco que quedaron abiertos se siguen mirando.
    await this.programarQrBanco();
    await this.programarPacksConQr();
    // Con la llave prendida, la cuenta de los regalos sin conciliar al día (lo que se dio con la llave apagada) y, si queda
    // alguno, la alarma del conciliador. Si la cuenta no se pudo leer, puede haber pendientes: se vuelve a mirar más tarde.
    if (this.conciliador) {
      const quedan = this.quedanSinConciliar();
      if (quedan === null) await this.programarConciliador(this.esperaTrasFalla());
      else if (quedan > 0) await this.programarConciliador();
    }
    await this.identidad.arrancar();
    await this.limpiarGanadoras();
    return this.portero;
  }

  /**
   * Cuántos regalos del proveedor quedan sin conciliar, con la cuenta al día, o null si no se pudo leer (puede haber). Nunca
   * lanza: si falla, se anota.
   */
  private quedanSinConciliar(): number | null {
    try {
      const quedan = ponerAlDia(this.sql);
      this.fallasDelConciliador = 0;
      return quedan;
    } catch (e) {
      registrar("error-interno", { donde: "cuenta-sin-conciliar", error: e instanceof Error ? e.name : "desconocido" });
      return null;
    }
  }

  /** Una falla más seguida de la cuenta: la espera para volver a mirarla, cada vez el doble, hasta el tope (`esperaTrasFallas`). */
  private esperaTrasFalla(): number {
    this.fallasDelConciliador++;
    return esperaTrasFallas(this.fallasDelConciliador);
  }

  /**
   * La alarma del conciliador, para dentro de `espera` (al quedar un regalo pendiente, `PASO_CONCILIADOR_MS`). Nunca atrasa una
   * alarma que ya está antes. Nunca lanza: si falla, se anota y queda por pedir, y el próximo pedido que pasa por el objeto la
   * vuelve a pedir (`reintentarAlarmaDelConciliador`).
   */
  private async programarConciliador(espera: number = PASO_CONCILIADOR_MS): Promise<void> {
    const cuando = Date.now() + espera;
    // Su hora: nunca más tarde que una que ya tenía.
    this.horaDelConciliador = masTemprana(this.horaDelConciliador, cuando);
    try {
      const actual = await this.ctx.storage.getAlarm();
      if (actual === null || actual > cuando) await this.ctx.storage.setAlarm(cuando);
      this.alarmaDelConciliadorPorPedir = null;
    } catch (e) {
      this.alarmaDelConciliadorPorPedir = espera;
      registrar("error-interno", { donde: "programar-conciliador", error: e instanceof Error ? e.name : "desconocido" });
    }
  }

  /** La alarma del conciliador que quedó por pedir, si hay una: se vuelve a pedir. Sin ninguna, no hace nada. Nunca lanza. */
  private async reintentarAlarmaDelConciliador(): Promise<void> {
    const espera = this.alarmaDelConciliadorPorPedir;
    if (espera !== null && this.conciliador) await this.programarConciliador(espera);
  }

  /**
   * La parte del conciliador de la alarma, con su propio try/catch: cuándo vuelve a hacer falta (ms), o null sin pendientes o
   * con la llave apagada. Si la alarma despertó por otra cosa antes de la hora del conciliador (`horaDelConciliador`), no corre
   * ni suma fallas: devuelve esa hora, para que la alarma la tenga en cuenta. Si falla, se anota y se vuelve a mirar más tarde,
   * cada vez más espaciado y hasta el tope (`esperaTrasFalla`): nunca pide la alarma a cada rato y nunca deja de mirar.
   */
  private async vueltaDeConciliacion(): Promise<number | null> {
    const conciliador = this.conciliador;
    if (!conciliador) return null;
    const hora = this.horaDelConciliador;
    if (hora !== null && Date.now() < hora) return hora;
    // Lo que se pida mientras corre (un regalo que queda pendiente) se suma a la hora que deja esta vuelta.
    this.horaDelConciliador = null;
    let vuelta: number | null;
    try {
      vuelta = await vueltaDelConciliador(conciliador);
      this.fallasDelConciliador = 0;
    } catch (e) {
      registrar("error-interno", { donde: "alarma-conciliar", error: e instanceof Error ? e.name : "desconocido" });
      vuelta = Date.now() + this.esperaTrasFalla();
    }
    this.horaDelConciliador = masTemprana(this.horaDelConciliador, vuelta);
    return this.horaDelConciliador;
  }

  /** Si la alarma de cobros tiene órdenes vivas que mirar. Sin la venta por unidad, nunca. Nunca lanza. */
  private cobrosVivos(): boolean {
    try {
      return this.vigilante?.hayQueVigilar() ?? false;
    } catch {
      return false;
    }
  }

  /**
   * La parte de cobros de la alarma, con su propio try/catch: cuándo vuelve a hacer falta (ms), o null sin órdenes vivas o con
   * la venta por unidad apagada. Si falla, se anota y se vuelve a mirar en 5 minutos: nunca pide la alarma a cada rato.
   */
  private async vueltaDeCobros(): Promise<number | null> {
    const vigilante = this.vigilante;
    if (!vigilante) return null;
    try {
      return await vigilante.vuelta();
    } catch (e) {
      registrar("error-interno", { donde: "alarma-cobros", error: e instanceof Error ? e.name : "desconocido" });
      return Date.now() + VIGILAR_DESPUES_MS;
    }
  }

  /**
   * El bloque `cobros` de `/estado`, con la venta por unidad: órdenes vivas, los sorteos que prometen las órdenes (reservan a
   * `CREDITOS_POR_SORTEO` encima del piso: con la variable en "0", solo informan), pagos chicos de hoy, los sueltos nuevos de hoy y el atraso. Solo cifras.
   */
  private estadoDeCobros(): Record<string, unknown> | null {
    try {
      const ahora = Date.now();
      const cobros = this.cobros;
      if (!this.vigilante || !cobros) return null;
      return {
        ordenesVivas: cobros.ordenesVivas(ahora),
        sorteosEnOrdenes: cobros.sorteosEnOrdenesVivas(ahora),
        pagosChicosHoy: cobros.pagosChicosHoy(ahora),
        sueltosHoy: cobros.sueltosHoy(ahora),
        ...(this.lector?.atraso() ?? {}),
      };
    } catch (e) {
      registrar("error-interno", { donde: "estado-cobros", error: e instanceof Error ? e.name : "desconocido" });
      return null;
    }
  }

  /**
   * Las tablas y el portero de los pagos de premios y de los retiros (solo mainnet). Cada cosa se arma adentro de su try/catch: un
   * `CREATE` o una dependencia que lanzaran acá tumbarían el objeto entero, y con él todos los sellos. Si algo falla, lo de los pagos
   * queda apagado (la ruta contesta `503 apagado`), se anota y el portero de los sellos sigue como siempre.
   */
  private armarPagos(cfg: Config, red: RpcRed, portero: Portero): void {
    this.usoPagos = null;
    this.pagos = null;
    this.pagosEnConfig = pagosPrendidos(cfg);
    try {
      this.usoPagos = new UsoDePagos(this.sql, registrar);
    } catch {
      console.error(JSON.stringify({ evento: "error-config", faltaAltas: ["pagos"] }));
      return;
    }
    const uso = this.usoPagos;
    this.pagos = armarPorteroDePagos(
      () => ({
        cfg,
        uso,
        cupos: this.cupos,
        ganadoras: this.ganadoras,
        red,
        redesSueltas: cfg.rpcUrls.map((url) => new RpcRed([url])),
        pedirHorizon: haciaHorizon((u, i) => fetch(u, i)),
        firmante: this.firmante,
        cuentaPatrocinadora: cuentaPatrocinadoraDe(this.env),
        modo: () => portero.modo(),
        ordenes: () => this.ordenesDeCompra(),
        alQuedarEnElAire: () => void this.programar(),
        registrar,
      }),
      registrar,
    );
  }

  /** Lo que mira la compra de las órdenes: el mismo lector y las mismas tablas que la venta. null sin la cuenta de cobros. */
  private ordenesDeCompra(): OrdenesDeCompra | null {
    const { cobros, lector } = this;
    return cobros && lector ? { leer: (desde) => lector.leerDesde(desde), ver: (id, ahora) => cobros.ordenDeCompra(id, ahora) } : null;
  }

  /**
   * La tabla del alta de quien ganó (solo mainnet), con su propio try/catch: como las de los pagos, un `CREATE` que lanzara acá
   * tumbaría el objeto entero y con él todos los sellos. Si algo falla, esa ruta queda apagada (`503 apagado`) y se anota.
   */
  private armarAltaPremio(): void {
    this.altasPremio = null;
    this.altasPagadas = null;
    try {
      this.altasPremio = new AltasPorPremio(this.sql, this.cupos);
      this.altasPagadas = leerConfig(this.env).altasPremioSoloEmpresa ? new AltasPagadas(this.sql) : null;
    } catch {
      console.error(JSON.stringify({ evento: "error-config", faltaAltas: ["alta-premio"] }));
    }
  }

  /**
   * El cobro con el QR de un banco, con su propio try/catch: si algo lanza queda apagado y todo lo demás sigue. Con el interruptor en
   * "0" y algo ya guardado se arma igual, para mirar lo que quedó abierto: sus rutas no existen, pero el pago de un QR que alguien
   * tenía a la vista no se pierde.
   */
  private armarQrBanco(cfg: Config, cobros: Cobros): QrBanco | null {
    const qr = leerConfigQr(this.env, cfg.altas);
    if (qr.falta.length) console.error(JSON.stringify({ evento: "error-config", faltaQrBanco: qr.falta }));
    try {
      if (!qr.activa && !(qr.mira && hayTablaQr(this.sql))) return null;
      const enlace = this.env.CORREO;
      const de = cfg.correoDe;
      const mensajero = esEnlaceDeCorreo(enlace) && de ? { mandar: mensajeroDeCloudflare(enlace, de).mandar, para: de } : null;
      const banco = new QrBanco({
        cfg: qr,
        venta: cfg,
        sql: this.sql,
        cupos: this.cupos,
        cobros,
        quien: async (token, ip) => {
          const puerta = this.puerta;
          if (!puerta) return { ok: false, r: { estado: 503, cuerpo: { motivo: "apagado" } } };
          if (!token?.startsWith("tk1.")) return puerta.paraElQr(token, ip, qr.piloto);
          const claves = { sesion: this.env.SESION_SECRETO ?? "", persona: this.env.PERSONA_SECRETO_V1 ?? "", correo: this.env.CORREO_SECRETO_V1 ?? "" };
          return quienCompraConLaLlave(token, { sql: this.sql, tablas: this.tablasLlave, cfg, reloj: () => Date.now(), cupos: this.cupos, claves, registrar }, (persona) => (qr.piloto ? !qr.piloto.has(persona) : puerta.paraLaLlave().fueraDelPiloto()));
        },
        fetch: (u, i) => fetch(u, i),
        reloj: () => Date.now(),
        registrar,
        escribir: mensajero ? async (a) => (await mensajero.mandar(mensajero.para, correoDeAviso(a))).ok : null,
        hayTrabajo: () => void this.programarQrBanco(),
      });
      if (qr.activa) banco.libro.crearTablas();
      return banco;
    } catch (e) {
      registrar("error-interno", { donde: "armar-qr-banco", error: e instanceof Error ? e.name : "desconocido" });
      return null;
    }
  }

  /** Pide la alarma para cuando el cobro con QR tenga algo que hacer. Nunca atrasa una que ya está antes. Nunca lanza. */
  private async programarQrBanco(): Promise<void> {
    try {
      const cuando = this.qrBanco?.proxima() ?? null;
      if (cuando !== null) await this.adelantarAlarma(Math.max(cuando, Date.now() + 1_000));
    } catch (e) {
      registrar("error-interno", { donde: "programar-qr-banco", error: e instanceof Error ? e.name : "desconocido" });
    }
  }

  /** La parte de la alarma del cobro con QR, al final y con su try/catch: si falla, se vuelve a mirar en 5 minutos. */
  private async vueltaDeQrBanco(): Promise<void> {
    if (!this.qrBanco) return;
    let vuelve: number | null;
    try {
      vuelve = await this.qrBanco.vuelta();
    } catch (e) {
      registrar("error-interno", { donde: "alarma-qr-banco", error: e instanceof Error ? e.name : "desconocido" });
      vuelve = Date.now() + VIGILAR_DESPUES_MS;
    }
    if (vuelve !== null) await this.adelantarAlarma(Math.max(vuelve, Date.now() + 1_000));
  }

  /** Lo de `/v1/qr-banco/*` y su administración (`qr-banco/puerta-qr.ts`): el Worker ya miró la firma del aviso y las claves. */
  async cobroConQr(p: PedidoQr): Promise<Respuesta> {
    try {
      await this.obtener();
      return this.qrBanco ? await this.qrBanco.atender(p) : { estado: 503, cuerpo: { motivo: "apagado" } };
    } catch (e) {
      registrar("error-interno", { donde: "qr-banco", error: e instanceof Error ? e.name : "desconocido" });
      return { estado: 500, cuerpo: { motivo: "interno" } };
    }
  }

  /** El bloque del QR en `/estado`, solo si está armado. Nunca hace fallar al estado. */
  private estadoDeQrBanco(): Record<string, unknown> {
    try {
      return this.qrBanco ? { qrBanco: this.qrBanco.resumen() } : {};
    } catch (e) {
      registrar("error-interno", { donde: "estado-qr-banco", error: e instanceof Error ? e.name : "desconocido" });
      return {};
    }
  }

  /**
   * La venta de packs con el QR del banco, con su propio try/catch: si algo lanza queda apagada y todo lo demás sigue. Con la llave de paso
   * en "0" y algo ya vendido se arma igual, para terminar lo que alguien empezó.
   */
  private armarPacksConQr(cfg: Config, cobros: Cobros, red: Red): VentaDePacks | null {
    const qr = leerConfigQrPack(this.env, cfg);
    if (qr.falta.length) console.error(JSON.stringify({ evento: "error-config", faltaPacksQr: qr.falta }));
    try {
      if (!qr.activa && !(qr.mira && hayTablaDePacks(this.sql))) return null;
      const enlace = this.env.CORREO;
      const de = cfg.correoDe;
      const mensajero = esEnlaceDeCorreo(enlace) && de ? { mandar: mensajeroDeCloudflare(enlace, de).mandar, para: de } : null;
      const entra = (quien: string): boolean => qr.piloto === "todos" || qr.piloto.has(quien);
      const compras = new Pollar({ secreto: qr.secreto, appId: "compras", fetch: (u, i) => fetch(u, i), registrar, reloj: () => Date.now() });
      const venta = new VentaDePacks({
        cfg: qr,
        venta: cfg,
        sql: this.sql,
        cupos: this.cupos,
        cobros,
        quien: async (token, ip) => {
          const puerta = this.puerta;
          if (!puerta) return { ok: false, r: { estado: 503, cuerpo: { motivo: "apagado" } } };
          if (!token?.startsWith("tk1.")) return puerta.paraElQr(token, ip, { has: entra });
          const claves = { sesion: this.env.SESION_SECRETO ?? "", persona: this.env.PERSONA_SECRETO_V1 ?? "", correo: this.env.CORREO_SECRETO_V1 ?? "" };
          return quienCompraConLaLlave(token, { sql: this.sql, tablas: this.tablasLlave, cfg, reloj: () => Date.now(), cupos: this.cupos, claves, registrar }, (persona) => !entra(persona));
        },
        huella: { rpId: cfg.llave.rpId ?? "", origenes: cfg.llave.origenes },
        // Con la llave de la app de compras, que lleva sus propios créditos.
        creditos: async () => {
          const c = await compras.creditos();
          return c.ok ? c.disponibles : null;
        },
        xlm: async () => {
          const de = cuentaPatrocinadoraDe(this.env);
          const c = de ? await red.leerCuenta(de) : null;
          return c ? { saldo: Number(c.balance), gratisPorDia: cfg.topeGeneral } : null;
        },
        huellaDeCorreo: this.env.CORREO_SECRETO_V1 ? (correo) => huellaDeCorreo(correo, this.env.CORREO_SECRETO_V1 as string) : null,
        fetch: (u, i) => fetch(u, i),
        reloj: () => Date.now(),
        registrar,
        escribir: mensajero ? async (a) => (await mensajero.mandar(mensajero.para, correoDeLaVenta(a))).ok : null,
        escribirle: mensajero ? async (correo, c) => (await mensajero.mandar(correo, c)).ok : null,
        hayTrabajo: () => void this.programarPacksConQr(),
      });
      venta.crearTablas();
      return venta;
    } catch (e) {
      registrar("error-interno", { donde: "armar-qr-pack", error: e instanceof Error ? e.name : "desconocido" });
      return null;
    }
  }

  /** Pide la alarma para cuando la venta con QR tenga algo que hacer. Nunca atrasa una que ya está antes. Nunca lanza. */
  private async programarPacksConQr(): Promise<void> {
    try {
      const cuando = this.packsConQr?.proxima() ?? null;
      if (cuando !== null) await this.adelantarAlarma(Math.max(cuando, Date.now() + 1_000));
    } catch (e) {
      registrar("error-interno", { donde: "programar-qr-pack", error: e instanceof Error ? e.name : "desconocido" });
    }
  }

  /** Su parte de la alarma, al final y con su try/catch: si falla, se vuelve a mirar en 5 minutos. */
  private async vueltaDePacksConQr(): Promise<void> {
    if (!this.packsConQr) return;
    let vuelve: number | null;
    try {
      vuelve = await this.packsConQr.vuelta();
    } catch (e) {
      registrar("error-interno", { donde: "alarma-qr-pack", error: e instanceof Error ? e.name : "desconocido" });
      vuelve = Date.now() + VIGILAR_DESPUES_MS;
    }
    if (vuelve !== null) await this.adelantarAlarma(Math.max(vuelve, Date.now() + 1_000));
  }

  /** Lo de `/v1/packs/qr/*` y su administración (`qr-pack/puerta.ts`): el Worker ya miró la firma del aviso y las claves. */
  async packConQr(p: PedidoDePack): Promise<Respuesta> {
    try {
      await this.obtener();
      return this.packsConQr ? await this.packsConQr.atender(p) : { estado: 503, cuerpo: { motivo: "apagado" } };
    } catch (e) {
      registrar("error-interno", { donde: "qr-pack", error: e instanceof Error ? e.name : "desconocido" });
      return { estado: 500, cuerpo: { motivo: "interno" } };
    }
  }

  /** Lo que la lista de precios dice de los packs: si el QR está abierto, para todos o para quien manda su sesión. */
  async ofertaDePacks(token: string | null, ip: string): Promise<OfertaDePacks> {
    let conTopes: Pick<OfertaDePacks, "topes"> = {};
    try {
      await this.obtener();
      const cfg = leerConfig(this.env);
      const topes = topesDeQuienCompra(cfg, (clave) => this.cupos.ajuste(clave));
      if (topes) conTopes = { topes };
      if (this.packsConQr) return { ...(await this.packsConQr.oferta(token, ip)), ...conTopes };
    } catch (e) {
      registrar("error-interno", { donde: "oferta-qr-pack", error: e instanceof Error ? e.name : "desconocido" });
    }
    return { qr: { abierto: false, motivo: "apagado" }, bs: {}, tuyos: null, ...conTopes };
  }

  /** Su bloque en `/estado`, solo si está armada. Nunca hace fallar al estado. */
  private async estadoDePacksConQr(): Promise<Record<string, unknown>> {
    try {
      return this.packsConQr ? { packsConQr: await this.packsConQr.resumenAlDia() } : {};
    } catch (e) {
      registrar("error-interno", { donde: "estado-qr-pack", error: e instanceof Error ? e.name : "desconocido" });
      return {};
    }
  }

  /** Cuántos pagos de premios y retiros siguen en el aire. Nunca lanza: unas tablas rotas no pueden tumbar el arranque. */
  private pagosEnElAire(): number {
    try {
      return this.usoPagos?.disponible() ? this.usoPagos.enElAire() : 0;
    } catch {
      return 0;
    }
  }

  /** Los pagos de premios en el aire creados en las últimas dos horas (`EVENTO_EN_EL_AIRE_MS`), como un sello en el aire. Nunca lanza. */
  private pagosRecientesEnElAire(ahora: number): number {
    try {
      return this.usoPagos?.disponible() ? this.usoPagos.enElAireDesde(ahora - EVENTO_EN_EL_AIRE_MS) : 0;
    } catch {
      return 0;
    }
  }

  /**
   * El correo de bienvenida (solo mainnet): null con la variable apagada, sin remitente, sin el enlace de envío o sin la llave de
   * Pollar. Lo que falta se anota con nombres fijos. Armarlo nunca tumba al objeto: si algo lanza, el correo queda apagado.
   */
  private armarCorreo(cfg: Config, pollar: Pollar | null, altas: Altas): EnviosDeBienvenida | null {
    this.correoEnConfig = cfg.correoBienvenida;
    this.faltaCorreo = [];
    if (!cfg.correoBienvenida || !cfg.correoDe) return null;
    const enlace = this.env.CORREO;
    this.faltaCorreo = [...(esEnlaceDeCorreo(enlace) ? [] : ["correo-enlace"]), ...(pollar ? [] : ["pollar-llave"])];
    if (!esEnlaceDeCorreo(enlace) || !pollar) {
      console.error(JSON.stringify({ evento: "error-config", faltaCorreo: this.faltaCorreo }));
      return null;
    }
    try {
      const envios = new EnviosDeBienvenida({
        cupos: this.cupos,
        altas,
        ficha: (usuario) => pollar.fichaParaCorreo(usuario),
        mensajero: mensajeroDeCloudflare(enlace, cfg.correoDe),
        reloj: () => Date.now(),
        registrar,
      });
      envios.arrancar();
      return envios;
    } catch (e) {
      this.faltaCorreo = ["correo"];
      registrar("error-interno", { donde: "armar-correo", error: e instanceof Error ? e.name : "desconocido" });
      return null;
    }
  }

  /**
   * La alarma de lo que quedó en el aire, a 20 segundos. Si ya hay una antes, queda esa. Si la que hay es la del correo de
   * bienvenida (más lejos), se adelanta: el correo nunca demora a los sellos ni a los pagos. Sin el correo, toda alarma puesta
   * está a 20 segundos o menos, así que esto es lo de siempre.
   */
  private async programar(): Promise<void> {
    const actual = await this.ctx.storage.getAlarm();
    const pronto = Date.now() + ALARMA_MS;
    if (actual === null || actual > pronto) await this.ctx.storage.setAlarm(pronto);
  }

  /**
   * La alarma del correo de bienvenida: al darse un regalo, para cuando toca su correo (20 minutos), y al reabrir el correo o
   * subir su tope, enseguida. Nunca atrasa una alarma que ya está antes. Nunca lanza: lo que falla queda anotado.
   */
  private async programarCorreo(motivo: "regalo" | "ajuste"): Promise<void> {
    try {
      const correo = this.correo;
      if (!correo || correo.cerrado()) return;
      const ahora = Date.now();
      const cuando = motivo === "regalo" ? correo.cuandoToca(ahora) : ahora + ALARMA_MS;
      const actual = await this.ctx.storage.getAlarm();
      if (actual === null || actual > cuando) await this.ctx.storage.setAlarm(cuando);
    } catch (e) {
      registrar("error-interno", { donde: "programar-correo", error: e instanceof Error ? e.name : "desconocido" });
    }
  }

  /**
   * La parte del correo de bienvenida, después de las otras dos y con su propio try/catch: cuándo vuelve a hacer falta (ms), o
   * null. Con el correo apagado no hace nada. Una falla nunca vuelve a pedir la alarma a cada rato.
   */
  private async vueltaDelCorreo(conAlgoEnElAire: boolean): Promise<number | null> {
    const correo = this.correo;
    if (!correo) return null;
    try {
      return await correo.vuelta({ conAlgoEnElAire });
    } catch (e) {
      registrar("error-interno", { donde: "alarma-correo", error: e instanceof Error ? e.name : "desconocido" });
      return Date.now() + 10 * 60_000;
    }
  }

  /**
   * La alarma cierra lo que quedó en el aire, en dos partes, cada una en su try/catch: los sellos y los sorteos, y los pagos de
   * premios y retiros. Si una lanza, la otra corre igual, queda anotado y se vuelve a pedir la alarma: lo que sigue en el aire
   * no se queda sin nadie que lo mire. Con la venta por unidad, la parte de cobros, que lee los pagos mientras haya órdenes
   * vivas. Con el correo de bienvenida prendido, una parte más al final, cuando las otras ya cerraron lo suyo. Cada una con su
   * try/catch: ninguna frena a las otras. La alarma vuelve cuando haga falta la primera de las cosas.
   */
  override async alarm(): Promise<void> {
    const p = await this.obtener();
    const pagos = this.pagos;
    const hayQueVolver = await vueltaDeAlarma(
      [
        { donde: "alarma-sellos", correr: () => p.reconciliar() },
        { donde: "alarma-pagos", correr: () => (pagos ? pagos.reconciliar() : Promise.resolve(false)) },
      ],
      registrar,
    );
    const cobros = await this.vueltaDeCobros();
    await this.pedirLaVuelta(hayQueVolver, cobros);
    // Con la llave prendida, un regalo pendiente por vuelta, aparte y al final: la alarma de lo que quedó en el aire ya está
    // pedida, así que esperar la ficha del proveedor no la demora. Su vuelta solo adelanta la alarma si llega antes.
    const conciliar = await this.vueltaDeConciliacion();
    if (conciliar !== null) await this.adelantarAlarma(Math.max(conciliar, Date.now() + 1_000));
    // Las creaciones de cuentas de la llave sin terminar, al final y con su presupuesto de tiempo (`terminarCreaciones`): nunca
    // demoran a los sellos, los pagos, los cobros, el correo ni el conciliador. Con la llave apagada no hace nada.
    const creaciones = await vueltaDeAlarma([{ donde: "alarma-creaciones", correr: () => this.vueltaDeCreaciones() }], registrar);
    if (creaciones) await this.adelantarAlarma(Date.now() + ALARMA_MS);
    // Los sellos con la llave, después de todo lo demás y con su propio presupuesto de tiempo (`terminarSellos`), en su try/catch:
    // si falla, se anota y se vuelve a mirar en la vuelta siguiente. Sin la llave, no hace nada.
    let sellos: number | null;
    try {
      sellos = await this.vueltaDeSellos();
    } catch (e) {
      registrar("error-interno", { donde: "alarma-sellos-llave", error: e instanceof Error ? e.name : "desconocido" });
      sellos = Date.now();
    }
    if (sellos !== null) await this.adelantarAlarma(Math.max(sellos, Date.now() + ALARMA_MS));
    // La renta de las cuentas de la llave, al final y con su propio presupuesto de tiempo (`vueltaDeRenta`), en su try/catch: nunca
    // demora a lo demás. Si falla, se anota y se vuelve a mirar en una hora. Sin la llave y sin nada en el aire, no hace nada.
    let renta: number | null;
    try {
      renta = await this.vueltaDeRentaDeLlave();
    } catch (e) {
      registrar("error-interno", { donde: "alarma-renta", error: e instanceof Error ? e.name : "desconocido" });
      renta = Date.now() + 3_600_000;
    }
    if (renta !== null) await this.adelantarAlarma(Math.max(renta, Date.now() + ALARMA_MS));
    await this.vueltaDeQrBanco();
    await this.vueltaDePacksConQr();
    // Las revisiones abiertas y los borrados pendientes de `identidad/`, al final de todo. Nunca lanza. Sin nada pendiente, no hace nada.
    await this.identidad.vuelta();
    await this.limpiarGanadoras();
  }

  /**
   * Borra a quienes ganaron y ya pasaron su plazo, también de sus pagos, y pide la alarma para la próxima vez. Sin ninguna fila no pide nada.
   * Nunca lanza.
   */
  private async limpiarGanadoras(): Promise<void> {
    try {
      const cuando = this.ganadoras?.purgar(Date.now()) ?? null;
      if (cuando !== null) await this.adelantarAlarma(Math.max(cuando, Date.now() + 1_000));
      if (this.ganadoras?.disponible() && this.usoPagos?.disponible()) this.usoPagos.olvidarCampanas();
    } catch (e) {
      registrar("error-interno", { donde: "limpiar-ganadoras", error: e instanceof Error ? e.name : "desconocido" });
    }
  }

  /** Lo de siempre de la alarma: con el correo y los cobros, cuándo volver por lo que quedó en el aire, y lo pide. */
  private async pedirLaVuelta(hayQueVolver: boolean, cobros: number | null): Promise<void> {
    if (!this.correo && cobros === null) {
      // Sin el correo y sin órdenes que mirar, lo de siempre.
      if (hayQueVolver) await this.ctx.storage.setAlarm(Date.now() + ALARMA_MS);
      return;
    }
    const correo = this.correo ? await this.vueltaDelCorreo(hayQueVolver) : null;
    const ahora = Date.now();
    const vueltas = [
      ...(hayQueVolver ? [ahora + ALARMA_MS] : []),
      ...(correo === null ? [] : [Math.max(correo, ahora + 1_000)]),
      ...(cobros === null ? [] : [Math.max(cobros, ahora + 1_000)]),
    ];
    if (vueltas.length) await this.adelantarAlarma(Math.min(...vueltas));
  }

  /** Pide la alarma para `objetivo`, salvo que ya haya una antes. Una que ya pasó es la que está corriendo. */
  private async adelantarAlarma(objetivo: number): Promise<void> {
    // Mientras se esperaba, un sello o un pago pudo pedir la alarma: si quedó antes, se respeta.
    const ahora = Date.now();
    const actual = await this.ctx.storage.getAlarm();
    if (actual === null || actual <= ahora || actual > objetivo) await this.ctx.storage.setAlarm(objetivo);
  }

  async pagar(xdr: string, declara?: DeclaracionDeEvento): Promise<Respuesta> {
    return (await this.obtener()).procesar(xdr, declara);
  }

  /** Suma premios a un evento del contrato v3. */
  async sumarPremios(evento: string, premios: number, pase: string): Promise<Respuesta> {
    return (await this.obtener()).sumarPremios(evento, premios, pase);
  }

  /**
   * `GET /v1/patrocinio/cupo`: lo de siempre y, con alguna forma de pago prendida, el bloque `pagos`. Ese bloque nunca hace fallar
   * al cupo: si no se puede armar, el cupo sale como antes (y el sitio lo toma como un portero sin pagos).
   */
  async cupo(cuenta: string, hash?: string, eventos?: { evento: string | null }): Promise<Respuesta> {
    const r = await (await this.obtener()).cupoDe(cuenta, hash, eventos);
    if (r.estado !== 200 || !this.pagos) return r;
    try {
      const pagos = this.pagos.cupoDe(cuenta);
      // El alta de quien ganó la conoce la puerta de las altas: dice si la atendería ahora (variable, pausa, configuración y tabla).
      const altaPremio = this.puerta?.altaPremioAtiende() ?? false;
      return pagos ? { ...r, cuerpo: { ...r.cuerpo, pagos: { ...pagos, altaPremio } } } : r;
    } catch (e) {
      registrar("error-interno", { donde: "cupo-pagos", error: e instanceof Error ? e.name : "desconocido" });
      return r;
    }
  }

  /**
   * `POST /v1/patrocinio/pago` (solo mainnet): la comisión de la red de un pago de premio, de un retiro o de una compra. Cualquier
   * error que se escape sale como 500 `interno`, con `pudoSalir` según el hash del sobre: verdadero solo si ese pago sigue reservado o enviado.
   */
  async pagoClasico(forma: FormaDePago, xdr: string, campana: PremioDicho | null = null): Promise<Respuesta> {
    try {
      await this.obtener();
      if (!this.pagos) return { estado: 503, cuerpo: { motivo: "apagado", forma, detalle: "config", pudoSalir: false } };
      return await this.pagos.procesar(forma, xdr, campana);
    } catch (e) {
      registrar("error-interno", { donde: "pago-clasico", error: e instanceof Error ? e.name : "desconocido" });
      return { estado: 500, cuerpo: { motivo: "interno", pudoSalir: this.pagos?.pudoSalir(xdr) ?? false } };
    }
  }

  /** `POST /v1/sorteo` (solo mainnet): el `draw` mandado desde la cuenta sorteadora. */
  async sortear(sorteo: string, firma: string): Promise<Respuesta> {
    try {
      return await (await this.obtener()).sortear(sorteo, firma);
    } catch (e) {
      registrar("error-interno", { donde: "sorteo", error: e instanceof Error ? e.name : "desconocido" });
      return { estado: 500, cuerpo: { motivo: "interno" } };
    }
  }

  /** Las rutas `/v1/alta/*` (solo mainnet). */
  async alta(accion: AccionAlta, pedido: PedidoAlta): Promise<Respuesta> {
    await this.obtener();
    if (!this.puerta) return { estado: 503, cuerpo: { motivo: "apagado" } };
    try {
      return await this.puerta.atender(accion, pedido);
    } catch (e) {
      // Solo el nombre del error: el mensaje podría llevar algo del pedido.
      registrar("error-interno", { donde: "alta", error: e instanceof Error ? e.name : "desconocido" });
      return { estado: 500, cuerpo: { motivo: "interno" } };
    }
  }

  /** `POST /v1/alta/organizadora` (solo mainnet): el acceso de quien organiza con su comisión pagada. El secreto ya lo miró el Worker. */
  async organizadora(pedido: PedidoDeOrganizadora): Promise<Respuesta> {
    await this.obtener();
    if (!this.puerta) return { estado: 503, cuerpo: { motivo: "apagada" } };
    try {
      return await this.puerta.organizadora(pedido);
    } catch (e) {
      registrar("error-interno", { donde: "organizadora", error: e instanceof Error ? e.name : "desconocido" });
      return { estado: 500, cuerpo: { motivo: "interno" } };
    }
  }

  /** `POST /v1/alta/ganadora` (solo mainnet): lo que dice la sala de quien ganó, o null si no hay dónde anotarlo. El secreto ya lo miró el Worker. */
  async ganadora(aviso: AvisoDeGanadora): Promise<Anotada | null> {
    await this.obtener();
    if (!this.ganadoras?.disponible()) return null;
    if (!aviso.mandado) {
      const como = this.ganadoras.anotar(aviso, Date.now());
      await this.limpiarGanadoras();
      return como;
    }
    this.ganadoras.mandada(aviso, Date.now());
    return "ok";
  }

  /** Si hoy se le puede cobrar otro evento a una empresa (`APARTAR_PAGADO`). Lo mira la sala antes de cobrar. */
  async cabeOtroEvento(premios?: number): Promise<boolean> {
    await this.obtener();
    return this.puerta ? this.puerta.cabeOtroEvento(premios) : true;
  }

  /** `POST /v1/alta/organizadora/devuelto` (solo mainnet): si la inscripción de un evento se devolvió. Solo lee. El secreto ya lo miró el Worker. */
  async eventoDevuelto(evento: string): Promise<Respuesta> {
    await this.obtener();
    if (!this.puerta) return { estado: 503, cuerpo: { motivo: "apagada" } };
    try {
      return this.puerta.eventoDevuelto(evento);
    } catch (e) {
      registrar("error-interno", { donde: "evento-devuelto", error: e instanceof Error ? e.name : "desconocido" });
      return { estado: 500, cuerpo: { motivo: "interno" } };
    }
  }

  /** Las rutas de la compra con QR, `/v1/compra/empezar` y `/v1/compra/cargar` (solo mainnet). */
  async compra(accion: AccionCompra, pedido: PedidoAlta): Promise<Respuesta> {
    await this.obtener();
    if (!this.puerta) return { estado: 503, cuerpo: { motivo: "apagado" } };
    try {
      return await this.puerta.atenderCompra(accion, pedido);
    } catch (e) {
      registrar("error-interno", { donde: "compra", error: e instanceof Error ? e.name : "desconocido" });
      return { estado: 500, cuerpo: { motivo: "interno" } };
    }
  }

  /** `GET /v1/carga/cupo` (solo mainnet): si la carga con QR está abierta. Ante cualquier error, cerrada. */
  async carga(): Promise<boolean> {
    try {
      await this.obtener();
      return this.puerta ? await this.puerta.cargaAbierta() : false;
    } catch (e) {
      registrar("error-interno", { donde: "carga", error: e instanceof Error ? e.name : "desconocido" });
      return false;
    }
  }

  /** Lo que dice `GET /v1/alta/precios` del regalo de bienvenida: sus sorteos si está abierto, 0 si no o si algo falla. */
  async bienvenida(): Promise<number> {
    try {
      await this.obtener();
      return this.puerta ? this.puerta.bienvenidaPublica() : 0;
    } catch (e) {
      registrar("error-interno", { donde: "bienvenida", error: e instanceof Error ? e.name : "desconocido" });
      return 0;
    }
  }

  /** Si las tablas del evento que cuenta como uno están: sin ellas, `GET /v1/alta/precios` no lo anuncia. */
  async eventosListos(): Promise<boolean> {
    return this.cupos.eventos.listos();
  }

  /** Las rutas del pago, `/v1/alta/orden` y `/v1/alta/pago` (solo mainnet). */
  async pagoAlta(accion: AccionPago, pedido: PedidoAlta): Promise<Respuesta> {
    await this.obtener();
    if (!this.puerta) return { estado: 503, cuerpo: { motivo: "apagado" } };
    try {
      return await this.puerta.atenderPago(accion, pedido);
    } catch (e) {
      registrar("error-interno", { donde: "pago", error: e instanceof Error ? e.name : "desconocido" });
      return { estado: 500, cuerpo: { motivo: "interno" } };
    }
  }

  /** Las rutas `/v1/admin/*` (solo mainnet): cupones, altas a mano, pagos y las pausas. La clave ya la miró el Worker. */
  async adminAltas(accion: AccionAdmin, datos: unknown): Promise<Respuesta> {
    await this.obtener();
    if (!this.administracion) return { estado: 503, cuerpo: { motivo: "apagado" } };
    try {
      if (accion === "regalos-huellas") return await this.rellenarHuellas(datos);
      if (accion === "libro-huellas") return await this.rellenarLibro(datos);
      if (accion === "llave-unir" || accion === "llave-desunir") return await this.unionesAMano(accion, datos);
      if (accion === "llave-formas" || accion === "llave-soltar" || accion === "llave-borrar-nombre") return await this.formasDeEntrarAMano(accion, datos);
      if (accion === "llave-devolver") return this.devolverDeLlave(datos);
      if (accion === "llave-cuentas" || accion === "llave-perdida") return await this.aparatoPerdido(accion, datos);
      return await this.administracion.atender(accion, datos);
    } catch (e) {
      registrar("error-interno", { donde: "admin", error: e instanceof Error ? e.name : "desconocido" });
      return { estado: 500, cuerpo: { motivo: "interno" } };
    }
  }

  /** El bloque `pagos` de `/estado`, o null si no hay nada que mostrar. Nunca hace fallar al estado. */
  private estadoDePagos(): Record<string, unknown> | null {
    try {
      const sinCostos = { cuantos: 0, monto: 0 };
      const bloque = this.pagos?.resumenDeEstado(Date.now(), (desde) => this.cobros?.costosDeRetiro(desde) ?? sinCostos) ?? null;
      if (!bloque) return null;
      // El alta de quien ganó la conoce la puerta de las altas: si está prendida y cuántas se dieron en el día. La pausa ya viene.
      const altaPremio = { ...(bloque.altaPremio as Record<string, unknown>), ...(this.puerta?.altaPremioDelEstado() ?? {}) };
      return { ...bloque, altaPremio };
    } catch (e) {
      registrar("error-interno", { donde: "estado-pagos", error: e instanceof Error ? e.name : "desconocido" });
      return null;
    }
  }

  /**
   * Las tablas de los pagos de premios y retiros, para el exporte: con alguna forma prendida o con algo guardado. Con todo apagado
   * y sin nada guardado el exporte es el de siempre. Vacío si las tablas no están: unas tablas rotas no tumban el exporte.
   */
  private tablasDePagos(): Record<string, Array<Record<string, unknown>>> {
    try {
      const uso = this.usoPagos;
      if (!this.exportaAltas || !uso?.disponible()) return {};
      const tablas = uso.exportar();
      const hayDatos = tablas.pagos_portero.length > 0 || tablas.retiros_cobrados.length > 0;
      return this.pagosEnConfig || hayDatos ? tablas : {};
    } catch (e) {
      registrar("error-interno", { donde: "exportar-pagos", error: e instanceof Error ? e.name : "desconocido" });
      return {};
    }
  }

  /**
   * La tabla del alta de quien ganó, para el exporte: con la forma prendida o con algo guardado. Con todo apagado y sin nada
   * guardado el exporte es el de siempre. Vacío si la tabla no está: una tabla rota no tumba el exporte.
   */
  private tablaDeAltaPremio(): Record<string, Array<Record<string, unknown>>> {
    try {
      const altas = this.altasPremio;
      if (!this.exportaAltas || !altas?.disponible()) return {};
      const tabla = altas.exportar();
      const prendida = this.puerta?.altaPremioDelEstado().prendido ?? false;
      return prendida || tabla.altas_premio.length > 0 ? { ...tabla, ...this.tablaDeAltaPagada() } : {};
    } catch (e) {
      registrar("error-interno", { donde: "exportar-alta-premio", error: e instanceof Error ? e.name : "desconocido" });
      return {};
    }
  }

  /** Qué evento pagó cada cuenta de premio, para el exporte: con la llave prendida, o apagada si quedó algo guardado. */
  private tablaDeAltaPagada(): Record<string, Array<Record<string, unknown>>> {
    try {
      const guardadas = AltasPagadas.guardadas(this.sql);
      return this.altasPagadas?.disponible() || guardadas.length > 0 ? { altas_premio_evento: guardadas } : {};
    } catch (e) {
      registrar("error-interno", { donde: "exportar-alta-pagada", error: e instanceof Error ? e.name : "desconocido" });
      return {};
    }
  }

  /**
   * El bloque `passkey` de `/estado`: solo con la llave prendida, sus tablas para el cierre y sus columnas. Null si no (el estado es
   * el de siempre). Cada parte con su try/catch adentro: nunca tumba el estado.
   */
  private estadoPasskey(): Record<string, unknown> | null {
    const cfg = leerConfig(this.env);
    if (!cfg.llave.activa) return null;
    // Con la llave prendida pero sin sus tablas o sus columnas, ni la renta ni el resto de la llave pueden correr: el bloque lo dice,
    // y la revisión del portero lo avisa.
    if (this.tablasLlave.sinCierre || this.cupos.columnasDeLlaveQueFaltan().length > 0) return { renta: { apagada: "tablas" } };
    return estadoDeLaLlave({
      sql: this.sql,
      cupos: this.cupos,
      cfg,
      ahora: Date.now(),
      rentaLista: this.rentaLista,
      rentaApagada: this.motivoRentaApagada(cfg),
      selladorasConfiguradas: cfg.llave.selladoras.length,
      registrar,
    });
  }

  /**
   * Por qué la renta no puede mandar nada con esta configuración, o null si puede: lo mismo que mira `rentaYSobre`. Sin la cuenta de
   * la renta (`sin-cuenta`), sin la patrocinadora (`sin-patrocinadora`), sin el firmante del Worker (`sin-firmante`), o con la
   * semilla de la renta que no se pudo leer la última vez (`firmante-renta`).
   */
  private motivoRentaApagada(cfg: Config): string | null {
    if (!cfg.llave.renta || !this.env.CLAVE_RENTA) return "sin-cuenta";
    if (!cuentaPatrocinadoraDe(this.env)) return "sin-patrocinadora";
    if (!this.firmante) return "sin-firmante";
    if (this.rentaSinCerrojo) return "firmante-renta";
    return null;
  }

  /** El bloque del correo de bienvenida en `/estado`: lo de `EnviosDeBienvenida.resumen` o, si no se pudo armar, qué falta. Solo cifras. */
  private estadoDelCorreo(): Record<string, unknown> {
    try {
      return this.correo ? this.correo.resumen() : { prendido: false, falta: this.faltaCorreo };
    } catch (e) {
      registrar("error-interno", { donde: "estado-correo", error: e instanceof Error ? e.name : "desconocido" });
      return { prendido: false, falta: ["correo"] };
    }
  }

  async administrar(accion: string, datos?: { clave?: string; valor?: number }): Promise<Respuesta> {
    const p = await this.obtener();
    switch (accion) {
      case "apagar":
        p.poner("apagado");
        return { estado: 200, cuerpo: { modo: p.modo() } };
      case "encender":
        p.poner("portero");
        return { estado: 200, cuerpo: { modo: p.modo() } };
      case "pollar":
        p.poner("pollar");
        return { estado: 200, cuerpo: { modo: p.modo() } };
      case "ajustes": {
        const clave = String(datos?.clave);
        if (!p.ajustar(clave, Number(datos?.valor))) return { estado: 400, cuerpo: { motivo: "ajuste" } };
        // Reabrir el correo o moverle el tope: lo que esperaba sale en la vuelta siguiente, sin esperar otro regalo.
        if (clave === AJUSTE_CORREO_CERRADO || clave === AJUSTE_CORREO_DIA) await this.programarCorreo("ajuste");
        // Sacar la pausa de la llave o moverle la bolsa a la renta: lo que esperaba se mira en la vuelta siguiente.
        if (clave === AJUSTES_LLAVE.pausa || clave === AJUSTES_LLAVE.bolsaRenta) {
          const renta = this.proximaDeRenta(leerConfig(this.env));
          if (renta !== null) await this.adelantarAlarma(Math.max(renta, Date.now() + ALARMA_MS));
        }
        return { estado: 200, cuerpo: { ok: true } };
      }
      case "estado": {
        // En mainnet con las altas, también el saldo de créditos de Pollar y el piso.
        // Y las altas de 24 horas y los cupones de hoy, y la vigilancia de firmas: firmasSinExplicar y patrocinioPollar.
        // Y, con los pagos de premios y retiros prendidos, con algún pago en el día o con alguna pausa puesta, el bloque `pagos`.
        // Con alguna fila de la llave en el aire de más de tres días sin poder decidirse, cuántas (`sellosSinDecidir`): sin ninguna,
        // el estado es el de siempre. Con la llave prendida, el bloque `passkey` (`llave/estado-llave.ts`), con lo gastado de sus
        // bolsas y la renta: apagada, el estado es el de siempre.
        const base = await p.estado();
        const sinDecidir = this.tablasLlave.sinCierre ? 0 : sellosSinDecidir(this.sql, Date.now());
        const passkey = this.estadoPasskey();
        const extra = { ...(sinDecidir > 0 ? { sellosSinDecidir: sinDecidir } : {}), ...(passkey ? { passkey } : {}), ...estadoDelCorreoPropio(this.env, leerConfig(this.env), this.sql, this.cupos, Date.now()) };
        const e = Object.keys(extra).length > 0 ? { ...base, cuerpo: { ...base.cuerpo, ...extra } } : base;
        if (!this.puerta) return e;
        const pagos = this.estadoDePagos();
        const cobros = this.estadoDeCobros();
        return {
          ...e,
          cuerpo: {
            ...e.cuerpo,
            ...(await this.puerta.resumen()),
            ...(this.administracion?.resumen() ?? {}),
            ...(await this.puerta.vigilancia()),
            ...(pagos ? { pagos } : {}),
            // El correo de bienvenida, solo con su variable prendida: apagado, el estado es el de siempre.
            ...(this.correoEnConfig ? { correoBienvenida: this.estadoDelCorreo() } : {}),
            // La lectura de los pagos, solo con la venta por unidad: apagada, el estado es el de siempre.
            ...(cobros ? { cobros } : {}),
            ...this.estadoDeQrBanco(),
            ...(await this.estadoDePacksConQr()),
          },
        };
      }
      case "exportar": {
        // En mainnet, también las tablas de las altas, las de los pagos de premios y retiros y la del alta de quien ganó. Las de la
        // llave, con la llave prendida o con algo guardado.
        // Las tablas de la llave, cada una con su try/catch: las que no se pudieron leer van por nombre en `incompleto`, y el
        // exporte incompleto queda en la bitácora. `uso` y `derechos` suman `titular` y `pagador` solo con la llave.
        const llavePrendida = leerConfig(this.env).llave.activa;
        const llave = exportarTablasDeLlave(this.sql, llavePrendida, registrar);
        const correo = exportarLoDelCorreo(this.sql, registrar);
        const incompleto = [...llave.incompleto, ...correo.incompleto];
        if (incompleto.length) registrar("exporte-incompleto", { tablas: incompleto.join(",") });
        const tablas = { ...this.cupos.exportar(this.exportaAltas, llavePrendida), ...this.tablasDePagos(), ...this.tablaDeAltaPremio(), ...exportarQr(this.sql), ...exportarPacksConQr(this.sql), ...llave.tablas, ...correo.tablas };
        return { estado: 200, cuerpo: { exportado: Date.now(), tablas, ...(incompleto.length ? { incompleto } : {}) } };
      }
      default:
        return { estado: 404, cuerpo: { motivo: "accion" } };
    }
  }
}

// ---------- el Worker de la puerta ----------

/** Dos contadores aparte: consultar el cupo no le gasta pedidos al POST. Ver `por-ip.ts`. */
const cupoPorIp = new PorIp();
const pagoPorIp = new PorIp();
/** Los pedidos a `/v1/alta/*`, con su propio contador. */
const altaPorIp = new PorIp();
/** Los pedidos a `/v1/sorteo`, con el suyo. */
const sorteoPorIp = new PorIp();
/** Los pedidos a `/v1/patrocinio/pago`, con el suyo: agotar los de los sellos no frena los pagos, ni al revés. */
const pagoClasicoPorIp = new PorIp();
/** Las consultas de `/v1/carga/cupo`, con el suyo: consultar la carga no le gasta consultas al cupo. */
const cargaPorIp = new PorIp();
/** Los pedidos del cobro con el QR de un banco, con el suyo. */
const qrPorIp = new PorIp();
/** Los de la venta de packs con QR, con el suyo. */
const packsPorIp = new PorIp();

/**
 * Si `dado` es `valor`, en tiempo constante: se comparan las huellas SHA-256 de los dos (siempre de 32 bytes) juntando todas las
 * diferencias en lugar de cortar en la primera. Sin secreto cargado (o de menos de 32 caracteres) o sin dato, siempre false.
 * No usa `timingSafeEqual` de Cloudflare, para que se pueda probar en Node (como `esLaSala`).
 */
async function esSecreto(dado: string, valor: string | undefined): Promise<boolean> {
  const secreto = valor ?? "";
  if (secreto.length < ADMIN_MINIMO || !dado) return false;
  const huella = (s: string) => crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  const [a, b] = await Promise.all([huella(dado), huella(secreto)]);
  const x = new Uint8Array(a);
  const y = new Uint8Array(b);
  let diferencia = x.length ^ y.length;
  for (let i = 0; i < x.length; i++) diferencia |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diferencia === 0;
}

/** Si `dado` es la clave de administración, en tiempo constante. Sin clave cargada (o de menos de 32 caracteres) siempre da false. */
async function esAdmin(dado: string, env: Env): Promise<boolean> {
  return esSecreto(dado, env.ADMIN_TOKEN);
}

/** Si `dado` es la clave de solo lectura (abre apenas el estado), en tiempo constante como `esAdmin`. */
async function esLectura(dado: string, env: EnvPortero): Promise<boolean> {
  return esSecreto(dado, env.TOKEN_LECTURA);
}

const rutas = {
  async fetch(request: Request, env: EnvPortero, ctx?: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    const origen = request.headers.get("Origin");
    const objeto = env.PATROCINIO.get(env.PATROCINIO.idFromName(env.RED === "mainnet" ? "mainnet" : "testnet")) as unknown as DurableObjectStub<Patrocinio>;

    // Entrar con el correo y un código: apagado, el pedido sigue de largo.
    const correo = await atenderCorreo(request, env, (pedido) => objeto.correoPropio(pedido));
    if (correo) return correo;

    // Entrar con la huella: apagado, también sigue de largo.
    const huella = await atenderHuella(request, env, { huella: (pedido) => objeto.huella(pedido), freno: () => objeto.huellaFrenada() }, (p) => ctx?.waitUntil(p));
    if (huella) return huella;

    // La llave de quien organiza (`/v1/llave/*`): apagada, no atiende nada y el pedido sigue hasta el 404 de siempre.
    const llave = await atenderLlave(request, env, () => (pedido) => objeto.llave(pedido), undefined, () => objeto.topeDeDesafios(), (p) => ctx?.waitUntil(p));
    if (llave) return llave;

    // Mostrar que uno es quien dice (`/v1/identidad*`): apagado, tampoco atiende nada.
    const identidad = await atenderIdentidad(request, env, (pedido) => objeto.mostrarQuienEs(pedido), ctx ? (p) => ctx.waitUntil(p) : undefined);
    if (identidad) return identidad;

    // El acceso de quien organiza una campaña, también solo en mainnet y con el secreto de la sala: va antes del resto de `/v1/alta/`
    // porque no es una ruta del navegador (sin origen, sin sesión de Pollar), y si no atiende, sigue de largo al 404 de siempre.
    if (url.pathname === "/v1/alta/organizadora" && env.RED === "mainnet") {
      const cfg = leerConfig(env);
      const r = await atenderOrganizadora(request, cfg, env.SALA_SECRETO, (pedido) => objeto.organizadora(pedido), cfg.apartar ? (premios) => objeto.cabeOtroEvento(premios) : undefined);
      if (r) return r;
    }
    // Quién ganó en un evento pagado: también lo dice la sala, con el mismo secreto.
    if (url.pathname === "/v1/alta/ganadora") {
      const r = await atenderGanadora(request, leerConfig(env), env.SALA_SECRETO, (aviso) => objeto.ganadora(aviso));
      if (r) return r;
    }
    // La pregunta de solo lectura de la sala, con el mismo secreto: si la inscripción de un evento se devolvió.
    if (url.pathname === "/v1/alta/organizadora/devuelto" && env.RED === "mainnet") {
      const r = await atenderEventoDevuelto(request, leerConfig(env), env.SALA_SECRETO, (evento) => objeto.eventoDevuelto(evento));
      if (r) return r;
    }

    // Las rutas de altas y de la compra con QR existen solo en mainnet; en testnet siguen sin existir, como siempre.
    if ((url.pathname.startsWith("/v1/alta/") || url.pathname.startsWith("/v1/compra/")) && env.RED === "mainnet") {
      const r = await atenderAlta(
        request,
        leerConfig(env),
        (accion, pedido) => objeto.alta(accion, pedido),
        altaPorIp,
        (accion, pedido) => objeto.pagoAlta(accion, pedido),
        (accion, pedido) => objeto.compra(accion, pedido),
        () => objeto.bienvenida(),
        () => objeto.eventosListos(),
        (token, ip) => objeto.ofertaDePacks(token, ip),
      );
      if (r) return r;
    }

    // El cobro con el QR de un banco: apagado no atiende nada y el pedido sigue hasta el 404 de siempre.
    const qr = await atenderQrBanco(request, env, () => leerConfig(env), qrPorIp, (p) => objeto.cobroConQr(p));
    if (qr) return qr;

    // La venta de packs con el QR del banco: sin configurar no atiende nada y el pedido sigue hasta el 404 de siempre.
    const packs = await atenderPacksConQr(request, env, () => leerConfig(env), packsPorIp, (p) => objeto.packConQr(p));
    if (packs) return packs;

    // La administración de las altas, también solo en mainnet: en testnet `/v1/admin/` sigue sin existir.
    if (url.pathname.startsWith("/v1/admin/") && env.RED === "mainnet") {
      const r = await atenderAdmin(request, env, leerConfig(env), (accion, datos) => objeto.adminAltas(accion, datos));
      if (r) return r;
    }

    // El sorteo del servidor: en mainnet, y en testnet solo con la llave prendida (`atenderSorteo` decide). Si no, `/v1/sorteo`
    // sigue sin existir.
    if (url.pathname === "/v1/sorteo") {
      const r = await atenderSorteo(request, leerConfig(env), sorteoPorIp, (sorteo, firma) => objeto.sortear(sorteo, firma));
      if (r) return r;
    }

    // El tope de la carga con QR, también solo en mainnet: abierta y de solo lectura, como el cupo.
    if (url.pathname === "/v1/carga/cupo" && env.RED === "mainnet") {
      const r = await atenderCarga(request, leerConfig(env), cargaPorIp, () => objeto.carga());
      if (r) return r;
    }

    // Los pagos de premios y retiros, también solo en mainnet y con alguna forma prendida: si no, la ruta no existe y el pedido
    // sigue de largo hasta el 404 del final, como siempre.
    if (url.pathname === "/v1/patrocinio/pago" && env.RED === "mainnet") {
      const r = await atenderPagoClasico(request, leerConfig(env), pagoClasicoPorIp, (forma, xdr, campana) => objeto.pagoClasico(forma, xdr, campana));
      if (r) return r;
    }

    // La línea base de la red (issue #220): lectura sin llaves, la misma base que el detector de GitHub.
    if (url.pathname === RUTA_LINEA_BASE && request.method === "GET") return atenderLineaBase(request);

    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors(origen, url.pathname.endsWith("/cupo")) });

    // La consulta del cupo: abierta, solo lectura.
    if (url.pathname === "/v1/patrocinio/cupo" && request.method === "GET") {
      const ip = request.headers.get("CF-Connecting-IP") ?? "0.0.0.0";
      if (!cupoPorIp.toca(ip, cupoPorHora(env.RED ?? ""))) return json({ motivo: "cupo-ip" }, 429, cors(origen, true));
      const evento = url.searchParams.get("evento") ?? "";
      const eventos = url.searchParams.get("v3") === "1" && leerConfig(env).contratoV3 !== null ? { evento: NUMERO_DE_EVENTO.test(evento) ? evento : null } : undefined;
      const r = await objeto.cupo(url.searchParams.get("cuenta") ?? "", url.searchParams.get("hash") ?? undefined, eventos);
      return json(r.cuerpo, r.estado, cors(origen, true));
    }

    // Administración: con la clave, y si no hay clave cargada, el camino no existe. La de solo lectura abre apenas el estado.
    const admin = /^\/v1\/patrocinio\/(apagar|encender|pollar|ajustes|estado|exportar)$/.exec(url.pathname);
    if (admin?.[1]) {
      const esEstado = admin[1] === "estado";
      const deAdmin = (env.ADMIN_TOKEN ?? "").length >= ADMIN_MINIMO;
      const deLectura = (env.TOKEN_LECTURA ?? "").length >= ADMIN_MINIMO;
      if ((esEstado ? !deAdmin && !deLectura : !deAdmin)) return json({ motivo: "no-existe" }, 404);
      const m = /^Bearer (.+)$/.exec(request.headers.get("Authorization") ?? "");
      const clave = m?.[1] ?? "";
      if (!((await esAdmin(clave, env)) || (esEstado && (await esLectura(clave, env))))) return json({ motivo: "clave" }, 401);
      const lee = esEstado || admin[1] === "exportar";
      if (lee ? request.method !== "GET" : admin[1] === "ajustes" ? request.method !== "PUT" : request.method !== "POST") return json({ motivo: "metodo" }, 405);
      let datos: { clave?: string; valor?: number } | undefined;
      if (admin[1] === "ajustes") {
        // Con tope, como las demás rutas: `{clave, valor}` entra holgado en `MAX_CUERPO_AJUSTES`.
        if ((largoDeclarado(request) ?? 0) > MAX_CUERPO_AJUSTES) return json({ motivo: "cuerpo" }, 400);
        const texto = await leerCuerpoConTope(request, MAX_CUERPO_AJUSTES);
        if (texto === null) return json({ motivo: "cuerpo" }, 400);
        try {
          datos = JSON.parse(texto) as typeof datos;
        } catch {
          return json({ motivo: "cuerpo" }, 400);
        }
      }
      const r = await objeto.administrar(admin[1], datos);
      return json(r.cuerpo, r.estado);
    }

    // Sumar premios a un evento del contrato v3. Con los eventos apagados la ruta no existe, y el pedido sigue hasta el 404.
    if (url.pathname === "/v1/patrocinio/evento" && request.method === "POST" && leerConfig(env).contratoV3 !== null) {
      const cabeceras = cors(origen, false);
      if (!origenPermitido(origen)) return json({ motivo: "origen" }, 403, cabeceras);
      const ip = request.headers.get("CF-Connecting-IP") ?? "0.0.0.0";
      if (!pagoPorIp.toca(ip, leerConfig(env).porIpPorHora)) return json({ motivo: "cupo-ip" }, 429, cabeceras);
      const pedido = leerAmpliacion(await leerCuerpoConTope(request, MAX_CUERPO_AJUSTES));
      if (pedido === null) return json({ motivo: "cuerpo" }, 400, cabeceras);
      try {
        const r = await objeto.sumarPremios(pedido.evento, pedido.premios, pedido.pase);
        return json(r.cuerpo, r.estado, cabeceras);
      } catch (e) {
        registrar("error-interno", { donde: "evento", error: String(e).slice(0, 120) });
        return json({ motivo: "interno" }, 500, cabeceras);
      }
    }

    if (url.pathname === "/v1/patrocinio" && request.method === "POST") {
      const cabeceras = cors(origen, false);
      // Un navegador manda su origen; si es de otro sitio, no se paga. (Un script puede mentirlo: la defensa de verdad es la lista blanca y el cupo.)
      if (!origenPermitido(origen)) return json({ motivo: "origen" }, 403, cabeceras);
      const cfg = leerConfig(env);
      const tope = cfg.contratoV3 === null ? MAX_CUERPO : MAX_CUERPO_V3;
      const declarado = largoDeclarado(request) ?? 0;
      if (declarado > tope) return json({ motivo: "no-permitida", razon: "tamano" }, 400, cabeceras);
      const ip = request.headers.get("CF-Connecting-IP") ?? "0.0.0.0";
      if (!pagoPorIp.toca(ip, cfg.porIpPorHora)) return json({ motivo: "cupo-ip" }, 429, cabeceras);
      // De a pedazos y con tope: sin `Content-Length`, o con uno que no es un número, tampoco se lee de más.
      const texto = await leerCuerpoConTope(request, tope);
      if (texto === null) return json({ motivo: "no-permitida", razon: "tamano" }, 400, cabeceras);
      // Más largo que lo de siempre: solo puede pasar con los eventos prendidos, y solo se le deja a una llamada a su contrato.
      const largo = cfg.contratoV3 !== null && new TextEncoder().encode(texto).length > MAX_CUERPO;
      let xdr = texto.trim();
      let declara: DeclaracionDeEvento | null | undefined;
      if ((request.headers.get("Content-Type") ?? "").includes("json")) {
        try {
          const j = JSON.parse(texto) as { xdr?: unknown; evento?: unknown };
          xdr = typeof j.xdr === "string" ? j.xdr : "";
          if (cfg.contratoV3 !== null && j.evento !== undefined) declara = leerDeclaracion(j.evento);
        } catch {
          return json({ motivo: "no-permitida", ...(largo ? { razon: "tamano" } : { razon: "xdr", detalle: "cuerpo" }) }, 400, cabeceras);
        }
      }
      if (largo && !llamaA(xdr, cfg.contratoV3 ?? "")) return json({ motivo: "no-permitida", razon: "tamano" }, 400, cabeceras);
      if (!xdr) return json({ motivo: "no-permitida", razon: "xdr", detalle: "vacio" }, 400, cabeceras);
      if (declara === null) return json({ motivo: "no-permitida", razon: "evento", detalle: "forma" }, 400, cabeceras);
      // Cualquier excepción que se nos escape sale como 500 con cuerpo y CORS, no como el error pelado de Cloudflare.
      try {
        const r = await objeto.pagar(xdr, declara);
        return json(r.cuerpo, r.estado, cabeceras);
      } catch (e) {
        registrar("error-interno", { donde: "fetch", error: String(e).slice(0, 120) });
        return json({ motivo: "interno" }, 500, cabeceras);
      }
    }

    if (url.pathname === "/") return json({ servicio: "tinkazo-patrocinio" }, 200);
    return json({ motivo: "no-existe" }, 404);
  },
};

/**
 * Toda respuesta sale con las cabeceras de seguridad de los servicios (`workers/cabeceras.ts`). Si algo falla sin que una ruta lo
 * espere, queda anotado y contesta un 500 con ellas, sin las de CORS.
 */
export default {
  async fetch(request: Request, env: EnvPortero, ctx?: ExecutionContext): Promise<Response> {
    try {
      return conSeguridad(await rutas.fetch(request, env, ctx));
    } catch (e) {
      registrar("error-interno", { donde: "fetch", error: rastroDe(e) });
      return conSeguridad(json({ motivo: "interno" }, 500));
    }
  },
};
