/**
 * Lo que se configura del portero: los valores por defecto y cómo se leen de las
 * variables del Worker. Sin red ni objetos: lo usan el Worker, el objeto y las pruebas.
 *
 * Los secretos (`CLAVE_PATROCINADOR`, `ADMIN_TOKEN`, `POLLAR_SECRETO`, `CUPONES_TOKEN`,
 * `CUPON_SECRETO`, `CLAVE_SORTEADORA`) no se leen acá: los usa quien los necesita, una sola vez.
 *
 * Lo de las altas (el libro de cuentas, los cupones, el pago y el sorteo del servidor) nace
 * apagado y vale solo en mainnet: en testnet sus variables se ignoran.
 */
import { StrKey } from "@stellar/stellar-sdk/base";
import deployments from "../../../src/stellar/deployments.json";
import { esCorreo } from "./correo-bienvenida";
import { type ConfigLlave, leerConfigLlave } from "./llave/config-llave";
import { leerCuentaUrl } from "./plan";

export interface Env {
  /** Un solo objeto por red: el tope de la cuenta y el general se tienen que decidir juntos y de a uno. */
  PATROCINIO: DurableObjectNamespace;
  /** `testnet` (por defecto) o `mainnet`. Mainnet sin contrato en `deployments.json` no patrocina nada. */
  RED?: string;
  /**
   * Los eventos del contrato v3 (`eventos-v3.ts`): solo `1` los prende, y solo si la red tiene su contrato oficial en `v3` de
   * `deployments.json`. `0` o vacía: el servicio no los conoce y contesta como si no existieran.
   */
  CONTRATO_V3?: string;
  /** Solo en testnet: el contrato v3 con el que se ensaya (C…), en lugar del oficial. En mainnet se ignora. */
  CONTRATO_V3_PRUEBA?: string;
  /** La llave de la cuenta patrocinadora que firma los fee-bump. Secreto. Pesa 1: solo puede quemar comisiones. */
  CLAVE_PATROCINADOR?: string;
  /** El permiso de Tinkazo para apagar, ajustar y exportar. Secreto, de 32 caracteres o más. */
  ADMIN_TOKEN?: string;
  /** Lista de G… con cupo ampliado (50 sellos por mes). */
  CUENTAS_VERIFICADAS?: string;
  /**
   * La dirección del Worker de la cuenta (`https://cuenta.tinkazo.app`), de donde se averigua si una cuenta tiene el plan del
   * equipo, que le sube el cupo. Vacía (por defecto): no se pregunta nada y todas tienen el cupo de siempre.
   */
  CUENTA_URL?: string;
  /** Solo para probar en testnet: cuentas de friendbot que se aceptan sin haberlas abierto nuestra app. En mainnet se ignora. */
  CUENTAS_PRUEBA?: string;
  /** Las billeteras de fondos de Pollar: quien patrocina las reservas de una cuenta abierta por nuestra app. */
  PATROCINADORES_APP?: string;
  /** RPC de la red, separados por coma; si el primero se corta se sigue con el siguiente. */
  RPC_URLS?: string;
  MAX_SELLOS_MES?: string;
  MAX_SELLOS_VERIFICADA?: string;
  TOPE_GENERAL_STROOPS?: string;
  TOPE_TX_STROOPS?: string;
  /** Lo que se guarda para el sorteo de cada sello, en stroops: el costo medido de un `draw` más la mitad. */
  RESERVA_SORTEO_STROOPS?: string;
  /** Por debajo de este saldo de la patrocinadora (stroops), `/estado` dice `alerta:true`. */
  SALDO_ALERTA_STROOPS?: string;
  /** La comisión de inclusión por operación que ofrece el fee-bump, y lo más que se acepta que declare la transacción. */
  INCLUSION_BUMP_STROOPS?: string;
  /** Lo fijo que se suma a 1,5 veces lo simulado para estimar lo que puede costar una transacción. */
  MARGEN_RECURSOS_STROOPS?: string;
  VENTANA_MAX_S?: string;
  /** Pedidos de pago por hora y por dirección, en memoria (una wifi de evento con varios organizadores comparte dirección). */
  POR_IP_POR_HORA?: string;
  /** Con `1` el portero nace apagado, aunque el objeto diga otra cosa. */
  APAGADO?: string;

  // ---------- las altas: solo en mainnet, y solo con un `1` ----------
  /** Con `1`, el libro de cuentas, las rutas `/v1/alta` y la puerta que mira solo el libro. En testnet se ignora. */
  ALTAS?: string;
  /** Con `1` (y con `ALTAS`), las órdenes de pago nuevas. */
  ALTAS_PAGO?: string;
  /** Con `1` (y con `ALTAS`), el sorteo que manda el servidor (`/v1/sorteo`). */
  SORTEO_SERVIDOR?: string;
  /**
   * Con `ALTAS`, el portero paga un `draw` solo de un sello que pagó él. Viene prendido; solo un `0` lo apaga, y es para
   * el plan B: si la lectura de `get_raffle` falla en la red principal, el `draw` de una cuenta del libro vuelve a pagarse
   * sea de quien sea el sorteo, dentro del tope general.
   */
  SOLO_SELLOS_PORTERO?: string;
  /** El id de la app de mainnet en Pollar (es público). */
  POLLAR_APP_ID?: string;
  /** `inmediato` o `diferido`: cómo abre Pollar las cuentas. Tiene que coincidir con lo que dice Pollar. */
  POLLAR_FONDEO?: string;
  /**
   * La cuenta (G…) que recibe los pagos. El Worker no tiene su llave. Tiene que ser propia: si repite la patrocinadora o
   * la sorteadora, no se toma (el pago queda apagado y nadie lee sus pagos).
   */
  CUENTA_COBROS?: string;
  /** La cuenta patrocinadora (G…), la que paga las comisiones. Pública. Acá solo para que no sea también la de cobros. */
  CUENTA_PATROCINADORA?: string;
  /** La cuenta (G…) desde la que el servidor manda el `draw`. */
  CUENTA_SORTEADORA?: string;
  /** Los productos: `producto:usdc:sorteos:dias`, separados por coma (ver `leerPrecios`). */
  PRECIOS?: string;
  /**
   * Los packs de eventos: `id:usdc:eventos:sorteos:dias`, separados por coma (ver `leerPacks`). Vacía: no hay packs. Pide
   * `EVENTO_CUENTA_UNO`, porque lo que trae un pack son eventos.
   */
  PACKS?: string;
  /** Lo que se guarda en créditos de Pollar por cada sorteo prometido, para el piso. */
  CREDITOS_POR_SORTEO?: string;
  /** Lo que se guarda en créditos de Pollar por cada alta autorizada sin activar, para el piso. */
  CREDITOS_POR_ALTA?: string;
  /** Con `1` (y con `ALTAS`), la carga con QR: `GET /v1/carga/cupo` puede decir `abierta`. */
  CARGAS?: string;
  /**
   * Los créditos de Pollar que tienen que quedar libres por encima del piso para que la carga siga abierta, empiece una
   * compra con QR o nazca una orden nueva (400 por defecto). Solo dígitos: mal escrita cierra la venta y se anota.
   */
  RESERVA_CARGA_CREDITOS?: string;
  /** Con `1` (y con `ALTAS`), la compra de un paquete pagando con QR: `POST /v1/compra/empezar` puede dar el permiso. */
  COMPRAS_QR?: string;
  /**
   * Cuántas compras con QR se pueden empezar por día (UTC), entre todas las personas. `0` por defecto: ninguna. Solo
   * dígitos: mal escrita cierra la venta y se anota.
   */
  COMPRAS_QR_DIA?: string;
  /**
   * La lista del piloto por variable: cuentas G… separadas por coma, además de las que se suman por administración. La
   * palabra `todos` la abre a cualquier cuenta (el freno es `COMPRAS_QR_DIA`), pero solo con `COMPRAS_QR_TODOS = "1"`:
   * sin eso, `todos` cierra la compra entera. Vacía: nadie más que la administración.
   */
  COMPRAS_QR_PILOTO?: string;
  /** Solo `1` deja que `todos` en `COMPRAS_QR_PILOTO` abra la compra con QR a cualquier cuenta. Es la confirmación explícita. */
  COMPRAS_QR_TODOS?: string;
  /**
   * La lista del piloto de la orden en dólares digitales, aparte de la de la compra con QR: cuentas G… separadas por
   * coma, con las mismas reglas de escritura que `COMPRAS_QR_PILOTO`. La palabra `todos` la abre a cualquier cuenta,
   * pero solo con `ORDEN_USDC_TODOS = "1"`; sin eso, o mal escrita, cierra. Vacía: la orden mira el piloto de la
   * compra con QR, como hasta ahora.
   */
  ORDEN_USDC_PILOTO?: string;
  /** Solo `1` deja que `todos` en `ORDEN_USDC_PILOTO` abra la orden a cualquier cuenta. Es la confirmación explícita. */
  ORDEN_USDC_TODOS?: string;
  /** Lo mínimo en bolivianos de una carga con QR, para que el sitio no cotice menos. `0` por defecto: no se sabe. */
  CARGA_MINIMO_BS?: string;
  /** Las banderas del patrocinio de Pollar que la vigilancia acepta prendidas, separadas por coma. Vacía: todo apagado. */
  PATROCINIO_PERMITIDO?: string;
  /** El recargo por pagar con QR, `primera:siguientes` en USDC (ver `leerRecargo`). Vacía, vale el de la oferta. */
  RECARGO_QR?: string;

  // ---------- los pagos de premios, los retiros y el alta de quien ganó: solo en mainnet, y solo con un `1` ----------
  /**
   * Con `1` (y con `ALTAS`, el contrato, la cuenta de cobros y su costo), el portero paga la comisión del pago de un premio
   * con su costo. Apagada por defecto.
   */
  PAGOS_PREMIO?: string;
  /** Con `1` (y con `ALTAS`, la cuenta de cobros y `COSTO_RETIRO`), el portero paga la comisión de un retiro con su costo. Apagada por defecto. */
  RETIROS?: string;
  /**
   * Con `1` (y con `ALTAS` y la cuenta de cobros), el portero paga la comisión de la compra de una orden de la venta desde la cuenta
   * de quien la paga. Apagada por defecto.
   */
  PAGOS_COMPRA?: string;
  /** Con `1` (y con `ALTAS` y el contrato), quien organiza puede dar de alta la cuenta de quien ganó. Apagada por defecto. */
  ALTAS_PREMIO?: string;
  /**
   * El costo exacto de un retiro, en USDC con punto (`0.50`), de 0,01 a 5, y también el del pago de un premio mientras
   * `COSTO_PREMIO` esté vacía. Es la segunda operación del pago, a la cuenta de cobros, y manda sobre la del sitio. Vacía: no hay
   * costo y ni el retiro ni el premio se prenden. Mal escrita: se anota y no se prenden.
   */
  COSTO_RETIRO?: string;
  /** El costo exacto del pago de un premio, escrito igual. Vacía: el mismo del retiro. Mal escrita: se anota y el premio no se prende. */
  COSTO_PREMIO?: string;
  /**
   * El costo que había antes de cambiarlo, escrito igual. Con valor, se acepta también en las dos formas, para las páginas que
   * siguen abiertas con él. Vacía, vale uno solo por forma. Mal escrita: se anota y no se acepta, sin apagar nada.
   */
  COSTO_RETIRO_ANTES?: string;
  /** El presupuesto de las comisiones de los pagos en 24 horas, en stroops, aparte del de los sellos. Solo dígitos, hasta 10 XLM. */
  TOPE_PAGOS_STROOPS?: string;
  /**
   * Cuántos pagos por forma que la red rechazó al aplicarlos se aceptan en 24 horas, entre todas las cuentas (del libro o no),
   * y cada cuenta suma como mucho 3. Solo dígitos, hasta 100.
   */
  PAGOS_RECHAZADOS_DIA?: string;
  /** Cuántas altas de quien ganó se aceptan en 24 horas, entre todas las cuentas. Solo dígitos, hasta 300. */
  ALTAS_PREMIO_DIA?: string;
  /**
   * Con `1` exacto, el alta de quien ganó pide además un evento pagado de quien organiza detrás de ese sorteo (`altas-pagadas.ts`).
   * Apagada por defecto.
   */
  ALTAS_PREMIO_SOLO_EMPRESA?: string;
  /**
   * Cuántas cuentas nuevas se abren en 24 horas por la puerta general (`/v1/alta/gratis`), entre todos. Vacía o `0`: sin tope. Solo
   * dígitos. Quien ganó en un evento pagado no lo gasta ni lo espera, si la sala avisa quién ganó (`ganadoras.ts`).
   */
  ALTAS_GENERAL_DIA?: string;

  // ---------- la bienvenida: los sorteos oficiales gratis de quien entra con su cuenta (solo en mainnet, con `ALTAS`) ----------
  /** Solo `0` cierra el regalo de bienvenida. Vacía o `1`: abierto. La cuenta se puede activar igual. */
  BIENVENIDA?: string;
  /** Cuántos sorteos oficiales trae el regalo, de 1 a 10. Vacía: 3. Mal escrita: el regalo queda cerrado y se anota. */
  BIENVENIDA_SORTEOS?: string;
  /** Cuántos días valen esos sorteos, de 1 a 365. Vacía: 60. Mal escrita: el regalo queda cerrado y se anota. */
  BIENVENIDA_DIAS?: string;
  /** Freno de emergencia: cuántos regalos en 24 horas, entre todos. Vacía o `0`: sin tope. Solo dígitos. */
  BIENVENIDA_DIA?: string;
  /** Freno de emergencia: cuántos regalos en una hora, entre todos. Vacía o `0`: sin tope. Solo dígitos. */
  BIENVENIDA_HORA?: string;
  /** Freno de emergencia: cuántos regalos por conexión en 24 horas. Vacía o `0`: sin tope (en un evento todos salen por la misma). */
  BIENVENIDA_POR_IP?: string;
  /**
   * El margen del regalo, en créditos de Pollar: el regalo pasa solo si después de darlo quedan estos créditos por encima del
   * piso. Vacía: 3.000. Hasta 50.000. Mal escrita: vale la de por defecto y se anota. No es un tope de personas.
   */
  RESERVA_REGALO_CREDITOS?: string;
  /**
   * El gratis por mes: solo `1` lo prende (y solo en mainnet con `ALTAS`). Prendido, cada persona puede recibir
   * `BIENVENIDA_SORTEOS` sorteos oficiales gratis una vez por mes de Bolivia. Los de la primera vez valen `BIENVENIDA_DIAS`
   * días, como siempre; los de cada renovación, hasta el último instante de su mes (pedida en las últimas 24 horas del mes,
   * es la del mes siguiente). `0` o vacía: el regalo de siempre, una sola vez por persona.
   */
  GRATIS_MES?: string;
  /**
   * Cuántas personas renuevan el gratis por mes en un mes, entre todas: solo dígitos, de 0 a 100.000. Vacía: 100. El primer
   * regalo no cuenta ni se frena por este tope (tiene sus frenos de siempre). Mal escrita: no se renueva a nadie y se anota.
   * Solo se lee con `GRATIS_MES=1`.
   */
  GRATIS_MES_TOPE?: string;
  /**
   * El evento entero cuenta como un solo sorteo oficial (`eventos.ts`): solo `1` lo prende (y solo en mainnet con `ALTAS`), con los
   * topes de 12 sellos por día y 60 por mes de cada persona. `0` o vacía: cada sello gasta lo suyo, como siempre. Un evento que ya
   * estaba abierto al apagarla sigue hasta su hora 12, porque ya se pagó.
   */
  EVENTO_CUENTA_UNO?: string;
  /** Los sorteos oficiales que recibe quien organiza una campaña al pagar su comisión (de 1 a 10). Vacía: 3. */
  ORGANIZADORA_SORTEOS?: string;
  /** Cuántos días valen esos sorteos (de 1 a 30). Vacía: 7. */
  ORGANIZADORA_DIAS?: string;
  /** Cuántas cuentas de quien organiza se admiten en 24 horas, entre todas (de 1 a 300). Vacía: 30. */
  ORGANIZADORAS_DIA?: string;
  /**
   * Apartar lo de quien pagó su evento (`apartado.ts`): solo `1` lo prende, y solo en mainnet con `ALTAS` y `EVENTO_CUENTA_UNO`. Pide
   * las seis de abajo bien escritas, solo con dígitos: si falta una, queda apagado y se anota como `apartar-pagado`.
   */
  APARTAR_PAGADO?: string;
  /** Los créditos del proveedor que aparta cada evento de empresa, cada premio en dólares anunciado y cada evento que alguien compró para su gente. */
  CREDITOS_POR_EVENTO_PAGADO?: string;
  CREDITOS_POR_PREMIO_PAGADO?: string;
  CREDITOS_POR_EVENTO_DE_GENTE?: string;
  /** Los créditos que gasta una firma del proveedor: con ellos se descuenta lo firmado después de leer el saldo. */
  CREDITOS_POR_FIRMA?: string;
  /** Cuántas veces se puede cerrar la lista por el proveedor en un evento de empresa, de 1 a 8. */
  CIERRES_POR_EVENTO?: string;
  /** La bolsa de red de los eventos de empresa en 24 horas, en stroops, aparte de `TOPE_GENERAL_STROOPS`. */
  TOPE_EMPRESA_STROOPS?: string;
  /** Secreto de 32 caracteres o más: el que manda la sala de las campañas para pedir el acceso de quien organiza. Sin él, la ruta no atiende. */
  SALA_SECRETO?: string;
  /**
   * El correo de bienvenida: solo `1` lo prende (y solo en mainnet con `ALTAS`). Nace en `0`. Sale una vez por persona, unos
   * 20 minutos después de recibir el regalo, desde la alarma del objeto (ver `correo-envios.ts`).
   */
  CORREO_BIENVENIDA?: string;
  /** El remitente del correo: una dirección del dominio habilitado para el envío. Sin forma de correo, el correo no sale. */
  CORREO_DE?: string;
  /** Secreto: la llave secreta de la app de mainnet en Pollar. */
  POLLAR_SECRETO?: string;
  /** Secreto: la clave de los cupones, las altas, los derechos, las órdenes pagadas a mano y los pagos sueltos. */
  CUPONES_TOKEN?: string;
  /** Secreto: con qué se calcula la huella de un cupón (32 bytes al azar). Rotarlo anula los cupones vivos. */
  CUPON_SECRETO?: string;
  /** Secreto: la llave de la cuenta sorteadora. */
  CLAVE_SORTEADORA?: string;
}

export type NombreRed = "testnet" | "mainnet";

export interface Config {
  red: NombreRed;
  passphrase: string;
  /** El contrato oficial de la red, o null si no hay (mainnet todavía). */
  contractId: string | null;
  /** Si se pidió pagar los eventos del contrato v3 (`CONTRATO_V3=1`). */
  pideV3: boolean;
  /** El contrato v3 cuyos eventos se pagan, o null: apagados, o prendidos en una red que no tiene uno oficial. */
  contratoV3: string | null;
  rpcUrls: string[];
  maxSellos: number;
  maxSellosVerificada: number;
  /** Los sorteos de un mes por cuenta: en testnet, el doble de sus sellos; en mainnet, tantos como sus sellos (`sorteosDelMes`). */
  maxSorteos: number;
  maxSorteosVerificada: number;
  verificadas: Set<string>;
  /** La dirección base del Worker de la cuenta, o null: sin ella no se consulta el plan del equipo. */
  cuentaUrl: string | null;
  prueba: Set<string>;
  /**
   * Las billeteras de fondos que abren las cuentas de nuestra app. En testnet nace con la de Pollar; en mainnet
   * nace vacía y vacía no deja pasar a nadie: hay que cargar la billetera exclusiva de Tinkazo.
   */
  patrocinadoresApp: Set<string>;
  topeGeneral: number;
  topeTx: number;
  /** Por debajo de este saldo de la patrocinadora, `/estado` avisa con `alerta:true` (el paso diario de la CI lo mira). */
  saldoAlerta: number;
  /** Lo que se guarda para el `draw` de cada `seal`. Fijo: no depende de lo que declare el cliente. */
  reservaSorteo: number;
  /** La oferta de inclusión del fee-bump por operación; también el techo de lo que puede declarar la transacción interna. */
  inclusionBump: number;
  /** Margen fijo sobre 1,5 veces la simulación para los recursos declarados. */
  margenRecursos: number;
  ventanaMaxS: number;
  porIpPorHora: number;
  apagadoPorVariable: boolean;

  // ---------- las altas (siempre apagadas fuera de mainnet) ----------
  /** El libro de cuentas, las rutas `/v1/alta` y la puerta del libro: solo en mainnet con `ALTAS=1`. */
  altas: boolean;
  /**
   * Órdenes de pago nuevas: con `altas`, `ALTAS_PAGO=1`, precios bien escritos, la cuenta de cobros y la reserva del evento
   * y las compras del día bien escritas (`RESERVA_CARGA_CREDITOS` y `COMPRAS_QR_DIA`, solo dígitos).
   */
  altasPago: boolean;
  /**
   * El sorteo del servidor: con `altas`, `SORTEO_SERVIDOR=1` y la cuenta sorteadora. En testnet, con la llave prendida (la
   * corrida local), `SORTEO_SERVIDOR=1` y la cuenta sorteadora (paquete D); sin la llave, nunca.
   */
  sorteoServidor: boolean;
  /**
   * El portero paga un `draw` (lo mande la persona o la sorteadora) solo si su sello lo pagó él: con `altas`, con o sin
   * el sorteo del servidor (así nadie de afuera sella con Freighter y le pasa el sorteo de 300 ganadores). Solo
   * `SOLO_SELLOS_PORTERO=0` lo apaga, para el plan B.
   */
  soloSellosDelPortero: boolean;
  pollarAppId: string | null;
  /** null si `POLLAR_FONDEO` está mal escrito: no se adivina. */
  pollarFondeo: Fondeo | null;
  cuentaCobros: string | null;
  cuentaSorteadora: string | null;
  /** null si `PRECIOS` está mal escrito: entonces no se vende nada. */
  precios: Producto[] | null;
  /** Los packs de eventos que se venden. Vacía sin `PACKS`, con algo mal escrito o sin la regla del evento. */
  packs: Pack[];
  creditosPorSorteo: number;
  creditosPorAlta: number;
  /**
   * La carga con QR: solo en mainnet con `ALTAS=1`, `CARGAS=1` y la reserva del evento y las compras del día bien
   * escritas. Abierta, además, solo con créditos de sobra.
   */
  cargas: boolean;
  /**
   * Lo libre por encima del piso que tiene que haber para que la carga esté abierta, empiece una compra con QR o nazca una
   * orden nueva, en créditos: la reserva del evento. Mal escrita vale 400 y la venta queda cerrada (`faltaAltas`).
   */
  reservaCargaCreditos: number;
  /** La compra con QR: solo en mainnet con `ALTAS=1` y `COMPRAS_QR=1`. El permiso pide además lo que mira `compras.ts`. */
  comprasQr: boolean;
  /** Las compras con QR que se pueden empezar por día (UTC), entre todas las personas. Mal escrita, 0 y la venta cerrada. */
  comprasQrDia: number;
  /** Las cuentas del piloto que vienen de la variable (vacía fuera de mainnet o si está mal escrita). */
  comprasQrPiloto: Set<string>;
  /**
   * Si `COMPRAS_QR_PILOTO` trae `todos`: la compra con QR, abierta a cualquier cuenta. Falso fuera de mainnet o con la
   * variable mal escrita (una cuenta mal escrita junto a `todos` la deja cerrada).
   */
  comprasQrTodos: boolean;
  /**
   * Qué dice `COMPRAS_QR_PILOTO` para la orden en dólares digitales mientras la orden no tenga su propia lista puesta
   * (`ORDEN_USDC_PILOTO`): `lista` (cuentas bien escritas: la orden nueva pide estar en la lista), `mal` (algo mal
   * escrito, o `todos` sin confirmar: la orden nueva no nace para nadie) o `ninguna` (vacía, `todos` confirmado o
   * fuera de mainnet). Con `ninguna` y la variable vacía, la orden mira igual las cuentas sumadas por administración:
   * si hay alguna, esa es la lista puesta (`rutas-altas.ts`, `fueraDelPiloto`).
   */
  pilotoEnVariable: "ninguna" | "lista" | "mal";
  /** Las cuentas del piloto de la orden en dólares digitales que vienen de `ORDEN_USDC_PILOTO` (vacía fuera de mainnet o si está mal escrita). */
  ordenUsdcPiloto: Set<string>;
  /**
   * Si `ORDEN_USDC_PILOTO` trae `todos`: la orden en dólares digitales, abierta a cualquier cuenta. Falso fuera de
   * mainnet, sin la variable o con ella mal escrita.
   */
  ordenUsdcTodos: boolean;
  /**
   * Qué dice `ORDEN_USDC_PILOTO` para la orden en dólares digitales: `lista` (cuentas bien escritas: la orden nueva
   * pide estar en la lista, sin mirar al piloto de la compra con QR), `mal` (algo mal escrito, o `todos` sin
   * confirmar: la orden nueva no nace para nadie) o `ninguna` (vacía, `todos` confirmado o fuera de mainnet: la orden
   * mira el piloto de la compra con QR, como hasta ahora (`rutas-altas.ts`, `fueraDelPiloto`).
   */
  ordenUsdcEnVariable: "ninguna" | "lista" | "mal";
  /** Lo mínimo en bolivianos de una carga, para el sitio. */
  cargaMinimoBs: number;
  /** Las banderas del patrocinio de Pollar que se aceptan prendidas, en orden. */
  patrocinioPermitido: string[];
  /** El recargo por pagar con QR, o null si `RECARGO_QR` está mal escrito: entonces la compra con QR no se abre. */
  recargoQr: Recargo | null;

  // ---------- los pagos de premios, los retiros y el alta de quien ganó (siempre apagados fuera de mainnet) ----------
  /**
   * El portero paga la comisión del pago de un premio con su costo: solo en mainnet con `ALTAS=1`, el contrato oficial, la cuenta
   * de cobros propia, el costo bien escrito y los topes de los pagos bien escritos. Nace apagada: solo `PAGOS_PREMIO=1` la prende.
   */
  pagosPremio: boolean;
  /**
   * El portero paga la comisión de un retiro con su costo: solo en mainnet con `ALTAS=1`, la cuenta de cobros propia, el costo
   * bien escrito y los topes de los pagos bien escritos. Nace apagada: solo `RETIROS=1` la prende.
   */
  retiros: boolean;
  /**
   * El portero paga la comisión de una compra: solo en mainnet con `ALTAS=1`, la cuenta de cobros propia y los topes de los pagos
   * bien escritos. Nace apagada: solo `PAGOS_COMPRA=1` la prende.
   */
  pagosCompra: boolean;
  /** Quien organiza da de alta la cuenta de quien ganó: solo en mainnet con `ALTAS=1`, el contrato y el tope del día bien escrito. */
  altasPremio: boolean;
  /**
   * El costo del retiro, o null si `COSTO_RETIRO` está vacío o mal escrito: sin costo no se prende.
   */
  costoRetiro: CostoRetiro | null;
  /** El costo del pago de un premio: el de `COSTO_PREMIO` o, si está vacía, el del retiro. Null si no hay o está mal escrito. */
  costoPremio: CostoRetiro | null;
  /** El costo de antes de un cambio, que se acepta también en las dos formas, o null si no se está cambiando (`COSTO_RETIRO_ANTES`). */
  costoAntes: CostoRetiro | null;
  /** El presupuesto de las comisiones de los pagos en 24 horas, en stroops. Mal escrito, vale el de por defecto y los pagos no se prenden. */
  topePagos: number;
  /** Los pagos por forma que la red rechazó al aplicarlos y se aceptan en 24 horas. Mal escrito: vale el de por defecto y no se prenden. */
  pagosRechazadosDia: number;
  /** Las altas de quien ganó que se aceptan en 24 horas, entre todas las cuentas. Mal escrito, vale el de por defecto y el alta no se prende. */
  altasPremioDia: number;
  /** El alta de quien ganó pide un evento pagado detrás del sorteo. Nace apagada: solo `ALTAS_PREMIO_SOLO_EMPRESA=1` la prende. */
  altasPremioSoloEmpresa: boolean;
  /** Las cuentas nuevas por la puerta general en 24 horas, entre todos, o null sin tope. Mal escrito es sin tope, y se anota. */
  altasGeneralDia: number | null;

  // ---------- la bienvenida ----------
  /**
   * El regalo de bienvenida abierto por la configuración: en mainnet con `ALTAS=1`, sin `BIENVENIDA=0` y con sus números bien
   * escritos. Además se cierra en caliente (`AJUSTE_BIENVENIDA_CERRADA`) y con la pausa de las altas.
   */
  bienvenida: boolean;
  /** Los sorteos oficiales del regalo (3 por defecto). */
  bienvenidaSorteos: number;
  /** Los días que valen (60 por defecto). */
  bienvenidaDias: number;
  /** Los frenos de emergencia de la variable: null es sin tope, que es lo de siempre. Un ajuste en caliente los reemplaza. */
  bienvenidaDia: number | null;
  bienvenidaHora: number | null;
  bienvenidaPorIp: number | null;
  /** El margen del regalo por encima del piso, en créditos (3.000 por defecto). Un ajuste en caliente lo reemplaza. */
  reservaRegalo: number;
  /** El gratis por mes prendido (`GRATIS_MES=1`, en mainnet con `ALTAS`). Apagado, el regalo es el de siempre. */
  gratisMes: boolean;
  /**
   * Cuántas personas renuevan el gratis por mes en un mes, entre todas (100 por defecto, y 0 si la variable está mal escrita). El
   * primer regalo no cuenta. Un ajuste en caliente lo reemplaza.
   */
  gratisMesTope: number;
  /** El evento entero cuenta como un solo sorteo oficial (`EVENTO_CUENTA_UNO=1`, en mainnet con `ALTAS`). */
  eventoCuentaUno: boolean;
  /** La variable está prendida pero las tablas de los eventos no se pudieron crear: vale la regla de antes (`segunSusTablas`). */
  eventoSinTablas?: true;
  /**
   * Lo que da el acceso automático de quien organiza una campaña (`POST /v1/alta/organizadora`): cuántos sorteos, por cuántos días,
   * y cuántas cuentas se admiten en 24 horas. Null fuera de mainnet, sin ALTAS o con una variable mal escrita: la ruta no atiende.
   */
  organizadoras: OrganizadorasConfig | null;
  /** Lo que se aparta para quien pagó su evento (`apartado.ts`), o null: apagado, y todo sale de la misma bolsa. */
  apartar: ReglaDeApartar | null;

  // ---------- el correo de bienvenida ----------
  /**
   * El correo de bienvenida prendido por la configuración: en mainnet con `ALTAS=1`, `CORREO_BIENVENIDA=1` y un remitente con
   * forma de correo. Además hace falta el enlace de envío y la llave de Pollar, y se cierra en caliente (`AJUSTE_CORREO_CERRADO`).
   */
  correoBienvenida: boolean;
  /** El remitente del correo, o null si no tiene forma de correo. */
  correoDe: string | null;
  /** Lo que falta para lo que se prendió, con nombres fijos y sin valores (para la bitácora). Vacío fuera de mainnet. */
  faltaAltas: string[];
  /** La llave de quien organiza (`llave/config-llave.ts`), ajena a las altas y al proveedor: apagada salvo `LLAVE = "1"`. */
  llave: ConfigLlave;
}

/** Lo que se da a quien organiza una campaña cuando su comisión ya está pagada. */
export interface OrganizadorasConfig {
  /** Sorteos oficiales por campaña. */
  sorteos: number;
  /** Días que valen esos sorteos. */
  dias: number;
  /** Cuentas de quien organiza que se admiten en 24 horas, entre todas. */
  porDia: number;
}

/** Lo que se aparta para quien pagó: los créditos de cada cosa, los cierres de lista de un evento de empresa y su bolsa de red. */
export interface ReglaDeApartar {
  evento: number;
  premio: number;
  gente: number;
  firma: number;
  cierres: number;
  topeRed: number;
}

/** El costo de un retiro o del pago de un premio: la segunda operación del pago, a la cuenta de cobros. */
export interface CostoRetiro {
  /** El monto como se escribió (`"0.50"`), para mostrarlo. */
  usdc: string;
  /** El monto en diezmillonésimas de USDC (7 decimales, como la red). */
  monto: number;
}

export type Fondeo = "inmediato" | "diferido";
/** `sorteo` es el producto por unidad: un precio por sorteo y la cantidad la elige la persona (`UNIDAD_MINIMO` a `UNIDAD_MAXIMO`). */
export type IdProducto = "alta" | "p10" | "p50" | "sorteo" | IdPack;
/** Un pack se llama como lo que trae: `eventos10` son diez eventos. */
export type IdPack = `eventos${number}`;

export interface Producto {
  id: IdProducto;
  /** El monto como se escribió (`"2"`, `"1.5"`), para mostrarlo. */
  usdc: string;
  /** El monto en diezmillonésimas de USDC (7 decimales, como la red). */
  monto: number;
  sorteos: number;
  dias: number;
}

/** Un pack de eventos. `sorteos` son sus eventos, como en los demás productos: un evento gasta uno. */
export interface Pack extends Producto {
  id: IdPack;
  /** Cuántos sorteos se hacen como mucho entre todos sus eventos. Lo cuida `packs.ts`. */
  tope: number;
}

/**
 * Los precios de la venta, mientras la persona firma su sorteo (sin el sorteo del servidor): el primer paquete trae el
 * alta y 3 sorteos por 4 USDC, que vencen a los 90 días; después, 10 sorteos por 10 USDC por un año. Sin el de 50, que
 * así perdería. Son también los que valen si `PRECIOS` queda vacía: un precio que pierde nunca entra por defecto.
 */
export const PRECIOS_POR_DEFECTO = "alta:4:3:90,p10:10:10:365";
const PRODUCTOS: readonly IdProducto[] = ["alta", "p10", "p50", "sorteo"];
/** Lo más que se acepta en un producto: un número más grande es un error de tipeo, no un precio. */
const MAX_SORTEOS_PRODUCTO = 1000;
const MAX_DIAS_PRODUCTO = 3650;
/**
 * El producto por unidad (`sorteo:0.49:1:365`): cuántos sorteos se pueden pedir en un pago, de `UNIDAD_MINIMO` a
 * `UNIDAD_MAXIMO` y de a `UNIDAD_PASO`: de 1 a 50, de a uno (la lista de precios del 30 de noviembre de 2026). Fijos en el
 * código: el sitio los lee de `GET /v1/alta/precios` y nunca los inventa.
 */
export const UNIDAD_MINIMO = 1;
export const UNIDAD_MAXIMO = 50;
export const UNIDAD_PASO = 1;

/** El producto por unidad de la configuración, o null si `PRECIOS` no lo trae: entonces la venta es la de los paquetes. */
export const unidadDe = (cfg: Pick<Config, "precios">): Producto | null => cfg.precios?.find((p) => p.id === "sorteo") ?? null;

/**
 * Lee `PRECIOS`: `producto:usdc:sorteos:dias` separados por coma, por ejemplo `alta:2:3:365,p10:5:10:365`.
 * El producto es `alta`, `p10`, `p50` o `sorteo`, sin repetir, y `alta` o `sorteo` tiene que estar. `sorteo` es el precio
 * de un sorteo y por eso lleva 1 en sorteos (`sorteo:0.49:1:365`). El monto es positivo, con punto y hasta 7 decimales.
 * Sorteos de 1 a 1.000 y días de 1 a 3.650, enteros. **Cualquier cosa mal escrita rechaza todo** (devuelve null): un
 * precio a medias no se vende.
 */
export function leerPrecios(s: string): Producto[] | null {
  const productos: Producto[] = [];
  for (const parte of s.split(",")) {
    const campos = parte.trim().split(":");
    if (campos.length !== 4) return null;
    const [id, usdc, sorteos, dias] = campos as [string, string, string, string];
    if (!(PRODUCTOS as readonly string[]).includes(id) || productos.some((p) => p.id === id)) return null;
    const m = /^(\d{1,6})(?:\.(\d{1,7}))?$/.exec(usdc);
    if (!m?.[1]) return null;
    const monto = Number(m[1]) * 10_000_000 + Number((m[2] ?? "").padEnd(7, "0"));
    if (!/^\d{1,4}$/.test(sorteos) || !/^\d{1,4}$/.test(dias)) return null;
    const ns = Number(sorteos);
    const nd = Number(dias);
    if (monto <= 0 || ns < 1 || ns > MAX_SORTEOS_PRODUCTO || nd < 1 || nd > MAX_DIAS_PRODUCTO) return null;
    // El precio por unidad es de un sorteo: otro número ahí es un error de tipeo, no un paquete.
    if (id === "sorteo" && ns !== 1) return null;
    productos.push({ id: id as IdProducto, usdc, monto, sorteos: ns, dias: nd });
  }
  return productos.some((p) => p.id === "alta" || p.id === "sorteo") ? productos : null;
}

/** Lo más que trae un pack, y cuántos sorteos por evento se aceptan en su tope: los que entran en un evento. */
const MAX_EVENTOS_PACK = 100;
const MAX_SORTEOS_POR_EVENTO = 8;
const ID_PACK = /^eventos([1-9]\d{0,2})$/;

/** Si ese producto es un pack de eventos. */
export const esPack = (id: string): id is IdPack => ID_PACK.test(id);

/**
 * Lee `PACKS`: `id:usdc:eventos:sorteos:dias` separados por coma, por ejemplo `eventos10:4.49:10:40:0`. El id dice cuántos eventos
 * trae y tiene que coincidir. Los sorteos son el tope entre todos: de uno a ocho por evento. Con 0 días no vence. Como en `PRECIOS`,
 * **cualquier cosa mal escrita rechaza todo** (null).
 */
export function leerPacks(s: string): Pack[] | null {
  const packs: Pack[] = [];
  for (const parte of s.split(",")) {
    const campos = parte.trim().split(":");
    if (campos.length !== 5) return null;
    const [id, usdc, eventos, sorteos, dias] = campos as [string, string, string, string, string];
    const monto = montoUsdc(usdc);
    if (!esPack(id) || packs.some((p) => p.id === id) || monto === null || monto <= 0) return null;
    if (![eventos, sorteos].every((x) => /^\d{1,4}$/.test(x)) || !/^(?:0|[1-9]\d{0,3})$/.test(dias)) return null;
    const [ne, ns, nd] = [Number(eventos), Number(sorteos), Number(dias)];
    if (id !== `eventos${ne}` || ne > MAX_EVENTOS_PACK || ns < ne || ns > ne * MAX_SORTEOS_POR_EVENTO || nd > MAX_DIAS_PRODUCTO) return null;
    packs.push({ id, usdc, monto, sorteos: ne, tope: ns, dias: nd });
  }
  return packs;
}

/** Todo lo que se vende con una orden en dólares digitales: lo de `PRECIOS` y los packs. */
export const loQueSeVende = (cfg: Pick<Config, "precios" | "packs">): Producto[] => [...(cfg.precios ?? []), ...cfg.packs];

/** El recargo por pagar con QR: la primera vez de cada persona (con su verificación) y las siguientes. */
export interface Recargo {
  /** En diezmillonésimas de USDC. */
  primera: number;
  siguientes: number;
  /** Como se escribieron, para mostrarlos. */
  primeraUsdc: string;
  siguientesUsdc: string;
}

/**
 * El recargo de la oferta: 4,25 USDC la primera vez que una persona paga con QR (paga su verificación y su primera
 * carga) y 0,50 las siguientes. Vale también si `RECARGO_QR` queda vacía.
 */
export const RECARGO_QR_POR_DEFECTO = "4.25:0.5";
/** Lo más que se acepta de recargo: un número más grande es un error de tipeo, no un precio. */
export const MAX_RECARGO_USDC = 50;

/** Un monto de USDC como se escribe en las variables (`4.25`, `0`), en diezmillonésimas, o null. */
function montoUsdc(s: string): number | null {
  const m = /^(\d{1,6})(?:\.(\d{1,7}))?$/.exec(s);
  if (!m?.[1]) return null;
  return Number(m[1]) * 10_000_000 + Number((m[2] ?? "").padEnd(7, "0"));
}

/**
 * Lee `RECARGO_QR`: `primera:siguientes`, cada uno un monto de USDC con punto y hasta 7 decimales, de 0 a 50. Como
 * `PRECIOS`, **cualquier cosa mal escrita rechaza todo** (devuelve null): un recargo a medias no se cobra, y sin recargo
 * la compra con QR no se abre.
 */
export function leerRecargo(s: string): Recargo | null {
  const partes = s.trim().split(":");
  if (partes.length !== 2) return null;
  const [p, q] = partes as [string, string];
  const primera = montoUsdc(p);
  const siguientes = montoUsdc(q);
  const tope = MAX_RECARGO_USDC * 10_000_000;
  if (primera === null || siguientes === null || primera > tope || siguientes > tope) return null;
  return { primera, siguientes, primeraUsdc: p, siguientesUsdc: q };
}

/**
 * El costo más bajo y el más alto que se acepta en `COSTO_RETIRO` y en las otras dos (0,01 y 5 USDC), en diezmillonésimas de USDC: fuera de
 * eso es un error de tipeo, no un precio.
 */
export const MIN_COSTO_RETIRO = 100_000;
export const MAX_COSTO_RETIRO = 50_000_000;

/**
 * Lee `COSTO_RETIRO`, `COSTO_PREMIO` o `COSTO_RETIRO_ANTES`: un monto de USDC con punto y hasta 7 decimales, de 0,01 a 5. Todo lo demás (vacío, 0, 6, la coma
 * decimal, letras) da null: un costo a medias no se cobra, y sin costo el retiro no se prende.
 */
export function leerCostoRetiro(s: string): CostoRetiro | null {
  const usdc = s.trim();
  const monto = montoUsdc(usdc);
  if (monto === null || monto < MIN_COSTO_RETIRO || monto > MAX_COSTO_RETIRO) {
    return null;
  }
  return { usdc, monto };
}

/** Lo que valen los topes de los pagos si su variable queda vacía: 2 XLM de comisiones, 20 rechazados por forma y 100 altas por día. */
export const TOPE_PAGOS_STROOPS_POR_DEFECTO = 20_000_000;
export const PAGOS_RECHAZADOS_DIA_POR_DEFECTO = 20;
export const ALTAS_PREMIO_DIA_POR_DEFECTO = 100;
/**
 * Lo más que puede valer cada tope de los pagos, en la variable y en el ajuste en caliente: 10 XLM de comisiones, 100
 * rechazados por forma y 300 altas por día. Un número más grande es un error de tipeo (un cero de más), no un tope: se
 * toma como mal escrito, así el presupuesto nunca crece sin aviso.
 */
export const TECHO_TOPE_PAGOS_STROOPS = 100_000_000;
export const TECHO_PAGOS_RECHAZADOS_DIA = 100;
export const TECHO_ALTAS_PREMIO_DIA = 300;

/** Lo que trae el regalo de bienvenida si sus variables quedan vacías: 3 sorteos oficiales que valen 60 días. */
export const BIENVENIDA_SORTEOS_POR_DEFECTO = 3;
export const BIENVENIDA_DIAS_POR_DEFECTO = 60;
/** Lo más que pueden valer los sorteos y los días del regalo: más es un error de tipeo y cierra el regalo. */
export const TECHO_BIENVENIDA_SORTEOS = 10;
export const TECHO_BIENVENIDA_DIAS = 365;
/**
 * Lo más que puede valer un freno de emergencia del regalo (por día, por hora o por conexión), en la variable y en caliente.
 * Un freno nunca es obligatorio: sin poner no hay tope. El techo solo separa un número de un error de tipeo.
 */
export const TECHO_BIENVENIDA_TOPE = 100_000;
/** En caliente, con `1`: nadie empieza una compra de un pack con el QR del banco (`qr-pack/`). Las que ya empezaron siguen. */
export const AJUSTE_PACKS_QR_CERRADO = "packs_qr_cerrado";
/** En caliente, con `1`: nadie empieza a pagar un pack mandando dólares digitales. Lo que ya espera se cobra igual. */
export const AJUSTE_PACKS_DEPOSITO_CERRADO = "packs_deposito_cerrado";
/** Los ajustes en caliente del regalo (`PUT /v1/patrocinio/ajustes`). Con `1`, `bienvenida_cerrada` cierra el regalo sin desplegar. */
export const AJUSTE_BIENVENIDA_CERRADA = "bienvenida_cerrada";
/**
 * El ajuste con el que se pausan las altas a mano (`"1"`). Vive acá, con los del regalo, porque lo leen también el regalo de
 * la llave de quien organiza (`llave/topes-llave.ts`) y las altas (`rutas-altas.ts`, que lo vuelve a exportar).
 */
export const AJUSTE_PAUSA = "altas_pausadas";
/** Los frenos en caliente: un número desde 1 es el tope; `0` lo saca y vuelve a valer el de la variable. */
export const AJUSTES_BIENVENIDA_TOPE = { dia: "bienvenida_dia", hora: "bienvenida_hora", ip: "bienvenida_ip" } as const;
/** El tope de cuentas nuevas por la puerta general, en caliente: desde 1 manda, y `0` lo saca y vuelve a valer el de la variable. */
export const AJUSTE_ALTAS_GENERAL_DIA = "altas_general_dia";
/**
 * El margen del regalo: lo que tiene que quedar por encima del piso y de lo reservado por las compras con QR cargadas
 * después de darlo, para que los regalos nuevos no se coman los últimos créditos. Cuida los créditos que hay, no los
 * sorteos ya dados (sus cupones, sus premios y sus órdenes miran el piso solo). 3.000 créditos por defecto.
 */
export const RESERVA_REGALO_POR_DEFECTO = 3_000;
/** Lo más que puede valer el margen, en la variable y en caliente: más es un error de tipeo. */
export const TECHO_RESERVA_REGALO = 50_000;
/** El margen en caliente: un número de 1 al techo manda; `0` lo saca y vuelve a valer el de la variable. */
export const AJUSTE_RESERVA_REGALO = "reserva_regalo";
/** Cuántas personas renuevan el gratis por mes si `GRATIS_MES_TOPE` queda vacía, y lo más que puede valer (más es un error de tipeo). */
export const GRATIS_MES_TOPE_POR_DEFECTO = 100;
export const TECHO_GRATIS_MES_TOPE = 100_000;
/** El tope del gratis por mes en caliente: un número de 1 al techo manda; `0` lo saca y vuelve a valer el de la variable. */
export const AJUSTE_GRATIS_MES_TOPE = "gratis_mes_tope";
/** Lo que vale cada variable del acceso de quien organiza si queda vacía, y lo más que puede valer. */
export const ORGANIZADORA_SORTEOS_POR_DEFECTO = 3;
export const ORGANIZADORA_DIAS_POR_DEFECTO = 7;
export const ORGANIZADORAS_DIA_POR_DEFECTO = 30;
export const TECHO_ORGANIZADORA_SORTEOS = 10;
export const TECHO_ORGANIZADORA_DIAS = 30;
export const TECHO_ORGANIZADORAS_DIA = 300;
/** Lo más que se acepta en cada variable de lo que se aparta: un cero de más se toma como mal escrito. */
const TECHOS_DE_APARTAR = { evento: 1_000, premio: 1_000, gente: 1_000, firma: 100, cierres: 8, topeRed: 100 * 10_000_000 } as const;
/** Lo más corto que se acepta de `SALA_SECRETO`. */
export const SALA_SECRETO_MINIMO = 32;

/** El correo de bienvenida en caliente (`PUT /v1/patrocinio/ajustes`): con `1`, `correo_bienvenida_cerrado` lo apaga sin desplegar. */
export const AJUSTE_CORREO_CERRADO = "correo_bienvenida_cerrado";
/** Cuántos correos se intentan por día (UTC), entre todos: de 1 a su techo manda; `0` vuelve al de por defecto. */
export const AJUSTE_CORREO_DIA = "correo_bienvenida_dia";
/**
 * Hasta qué regalo ya se miró el correo (el id del último derecho `gratis:` intentado). Lo escribe la alarma, nadie a mano. Es
 * un ajuste y no una columna: el código de antes lo ignora y la vuelta atrás no cambia ninguna tabla.
 */
export const AJUSTE_CORREO_HASTA = "correo_bienvenida_hasta";
/** Los correos intentados hoy (UTC) y si Cloudflare dijo que se acabó la cuota del día. Solo cifras. */
export const AJUSTE_CORREO_HOY = "correo_bienvenida_hoy";
/**
 * Los correos por día al empezar: pocos, porque la cuota diaria de Cloudflare es una sola para la cuenta y la comparte el aviso
 * a quien gana una campaña, que va primero. Se sube con datos, nunca a más de un tercio de lo que Cloudflare deje por día.
 */
export const CORREO_DIA_POR_DEFECTO = 25;
/** Lo más que puede valer el tope por día, en caliente: más es un error de tipeo. */
export const TECHO_CORREO_DIA = 1_000;

/** La palabra de `COMPRAS_QR_PILOTO` y `ORDEN_USDC_PILOTO` que abre a cualquier cuenta. */
export const PILOTO_TODOS = "todos";

/**
 * La lista del piloto: cuentas G… separadas por coma y, si está, la palabra `todos`. null si algo está mal escrito (una
 * cuenta, `Todos` en mayúscula, otra palabra): no se toma a medias, y así una mal escrita junto a `todos` la cierra.
 */
function listaDelPiloto(s: string | undefined, todosConfirmado: boolean): { todos: boolean; cuentas: string[] } | null {
  const partes = lista(s);
  const cuentas = partes.filter((c) => c !== PILOTO_TODOS);
  const todos = cuentas.length < partes.length;
  // `todos` sin la confirmación explícita (`COMPRAS_QR_TODOS = "1"`, u `ORDEN_USDC_TODOS = "1"` en su piloto) es como una
  // palabra mal escrita: cierra.
  if (todos && !todosConfirmado) return null;
  return cuentas.every((c) => StrKey.isValidEd25519PublicKey(c)) ? { todos, cuentas } : null;
}

/** Una bandera del patrocinio de Pollar, como la lee `pollar.ts`. */
const BANDERA_PATROCINIO = /^sponsor_[a-z0-9_]{1,60}$/;

/** Una cuenta G… con su suma de control, o null. */
function cuentaG(s: string | undefined): string | null {
  const g = (s ?? "").trim();
  return g && StrKey.isValidEd25519PublicKey(g) ? g : null;
}

/** Los sorteos de un mes: en mainnet, tantos como los sellos; en testnet, el doble (sortear no se frena por el cupo de sellos). */
export function sorteosDelMes(red: NombreRed, sellos: number): number {
  return red === "mainnet" ? sellos : sellos * 2;
}

/** El patrocinador que Pollar usa en testnet (medido el 20 de octubre de 2026: `num_sponsored = 2`). */
export const POLLAR_TESTNET = "GAYWGZ4P5NHJU2UL7TGWSP6ZF5BYEBZ4WP7TZDBDZ3FXUN5DHGAMDGKU";

const XLM = 10_000_000;
/** 24 horas, la ventana móvil del tope general. */
export const DIA_MS = 86_400_000;
/**
 * La fecha con que se guarda lo que no vence (un pack con 0 días): el 1 de enero del año 9999. Así el orden de siempre, primero lo que vence
 * antes, sigue dando bien sin una regla más. Nunca sale del servicio: quien mira lo ve como que no vence (`null`).
 */
export const NO_VENCE_MS = Date.UTC(9999, 0, 1);
/**
 * Cuánto vive la parte guardada para el sorteo de un sello. Pasado ese tiempo el sorteo compite
 * con lo demás por el presupuesto del día (o lo paga el navegador con la cuenta de la persona).
 */
export const RESERVA_SORTEO_MS = 6 * 3_600_000;
/**
 * Lo guardado por sello para su sorteo, en stroops: un `draw` costó 54.251 en testnet el 2 de
 * noviembre de 2026 (hash 3d0d4f9f…), más la mitad, redondeado. En mainnet se mide y se carga
 * por `RESERVA_SORTEO_STROOPS`: el alquiler de la red mueve este número.
 */
export const RESERVA_SORTEO_STROOPS = 82_000;
/** Saldo por debajo del cual se avisa: 20 XLM, más que el tope general de un día (15) para llegar a cargar antes de quedarse sin fondo. */
export const SALDO_ALERTA_STROOPS = 20 * 10_000_000;
/** La oferta de inclusión del fee-bump por operación (100 veces la base de la red). */
export const INCLUSION_BUMP_STROOPS = 10_000;
/** Lo que se estima que puede costar en recursos: 1,5 veces la simulación más esto. Lo que se acepta que declare es menos (`recursos.ts`). */
export const MARGEN_RECURSOS_STROOPS = 50_000;
/** Los créditos de Pollar libres por encima del piso que la carga con QR deja siempre sin tocar. */
export const RESERVA_CARGA_CREDITOS = 400;

const RPC_POR_DEFECTO: Record<NombreRed, string[]> = {
  testnet: ["https://soroban-testnet.stellar.org", "https://rpc.ankr.com/stellar_testnet_soroban"],
  mainnet: ["https://mainnet.sorobanrpc.com", "https://rpc.lightsail.network"],
};

function lista(s: string | undefined): string[] {
  return (s ?? "")
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean);
}

function entero(s: string | undefined, porDefecto: number): number {
  if (s === undefined || s.trim() === "") return porDefecto;
  const n = Number(s);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : porDefecto;
}

/**
 * Un entero escrito SOLO con dígitos (con espacios alrededor, que no cambian nada). Vacía o sin poner, `porDefecto`. Lo
 * demás (`8.400` y `8,400` con el separador de los miles, `8 400`, un signo, `1e4`, letras) es `mal`: no se adivina qué
 * se quiso decir. Para las variables de la venta donde un número leído a medias deja una reserva chica sin aviso.
 */
function soloDigitos(s: string | undefined, porDefecto: number): { valor: number; mal: boolean } {
  const t = (s ?? "").trim();
  if (t === "") return { valor: porDefecto, mal: false };
  return /^\d{1,15}$/.test(t) ? { valor: Number(t), mal: false } : { valor: porDefecto, mal: true };
}

/**
 * La configuración con el evento que cuenta como uno según sus tablas: si no se pudieron crear, la regla no existe para nadie. Es el
 * único lugar que lo decide, para lo que se cuenta, los topes, el estado de cada cuenta y Precios: nunca dice eventos quien cuenta sorteos.
 */
export function segunSusTablas(cfg: Config, listos: boolean): Config {
  return cfg.eventoCuentaUno && !listos ? { ...cfg, eventoCuentaUno: false, eventoSinTablas: true, apartar: null, packs: [] } : cfg;
}

/** Lo que se aparta para quien pagó, o null si falta algo o está mal escrito: no se adivina ningún número. */
function leerApartar(env: Partial<Env>): ReglaDeApartar | null {
  const textos: Record<keyof ReglaDeApartar, string | undefined> = {
    evento: env.CREDITOS_POR_EVENTO_PAGADO,
    premio: env.CREDITOS_POR_PREMIO_PAGADO,
    gente: env.CREDITOS_POR_EVENTO_DE_GENTE,
    firma: env.CREDITOS_POR_FIRMA,
    cierres: env.CIERRES_POR_EVENTO,
    topeRed: env.TOPE_EMPRESA_STROOPS,
  };
  const regla: ReglaDeApartar = { evento: 0, premio: 0, gente: 0, firma: 0, cierres: 0, topeRed: 0 };
  for (const clave of Object.keys(textos) as Array<keyof ReglaDeApartar>) {
    const { valor, mal } = soloDigitos(textos[clave], 0);
    if (mal || valor < 1 || valor > TECHOS_DE_APARTAR[clave]) return null;
    regla[clave] = valor;
  }
  return regla;
}

export function leerConfig(env: Partial<Env>): Config {
  const red: NombreRed = env.RED === "mainnet" ? "mainnet" : "testnet";
  const d = deployments[red] as { contractId?: string; networkPassphrase?: string; v3?: { contractId?: string; ensayo?: boolean } } | null;
  const maxSellos = entero(env.MAX_SELLOS_MES, 20);
  const maxSellosVerificada = entero(env.MAX_SELLOS_VERIFICADA, 50);
  const rpcUrls = lista(env.RPC_URLS);
  const enMainnet = red === "mainnet";
  // Solo un "1" prende, y solo en mainnet. En testnet todo esto se ignora.
  const prende = (v: string | undefined) => enMainnet && v === "1";
  const altas = prende(env.ALTAS);
  const pideCobros = altas && prende(env.ALTAS_PAGO);
  const pideSorteo = altas && prende(env.SORTEO_SERVIDOR);
  const appId = (env.POLLAR_APP_ID ?? "").trim();
  const pollarAppId = enMainnet && /^[A-Za-z0-9_-]{1,128}$/.test(appId) ? appId : null;
  const fondeo = (env.POLLAR_FONDEO ?? "").trim();
  const pollarFondeo: Fondeo | null = !enMainnet || fondeo === "" || fondeo === "inmediato" ? "inmediato" : fondeo === "diferido" ? "diferido" : null;
  const precios = leerPrecios((env.PRECIOS ?? "").trim() || PRECIOS_POR_DEFECTO);
  // La llave de quien organiza. En testnet, con la llave prendida (solo la corrida local) y `SORTEO_SERVIDOR` en 1, el sorteo
  // por el servicio existe también, con la sorteadora de la corrida (paquete D: el sorteo de un sello con la llave sale
  // siempre por el servicio). Sin la llave, en testnet no hay sorteadora, como siempre.
  const llave = leerConfigLlave(env);
  const sorteoDeLlave = !enMainnet && llave.activa && env.SORTEO_SERVIDOR === "1";
  const cuentaSorteadora = enMainnet || sorteoDeLlave ? cuentaG(env.CUENTA_SORTEADORA) : null;
  // La cuenta de cobros es propia: si repite la que paga las comisiones o la sorteadora, sus pagos se mezclarían con las
  // cargas de esas cuentas y una devolución saldría de la cuenta equivocada. No se toma, y se anota.
  const cobrosLeida = enMainnet ? cuentaG(env.CUENTA_COBROS) : null;
  const cobrosRepetida = cobrosLeida !== null && (cobrosLeida === cuentaG(env.CUENTA_PATROCINADORA) || cobrosLeida === cuentaSorteadora);
  const cuentaCobros = cobrosRepetida ? null : cobrosLeida;
  const faltaAltas: string[] = [];
  if (altas && !pollarAppId) faltaAltas.push("pollar-app");
  if (altas && !pollarFondeo) faltaAltas.push("pollar-fondeo");
  if (pideCobros && !precios) faltaAltas.push("precios");
  if (altas && cobrosRepetida) faltaAltas.push("cuenta-cobros-repetida");
  else if (pideCobros && !cuentaCobros) faltaAltas.push("cuenta-cobros");
  if (pideSorteo && !cuentaSorteadora) faltaAltas.push("cuenta-sorteadora");
  // La compra con QR: cerrada salvo un "1" con el libro. El recargo y la lista mal escritos no se toman a medias.
  const comprasQr = altas && prende(env.COMPRAS_QR);
  const recargoQr = leerRecargo((env.RECARGO_QR ?? "").trim() || RECARGO_QR_POR_DEFECTO);
  if (comprasQr && !recargoQr) faltaAltas.push("recargo-qr");
  const piloto = enMainnet ? listaDelPiloto(env.COMPRAS_QR_PILOTO, env.COMPRAS_QR_TODOS === "1") : { todos: false, cuentas: [] };
  if (comprasQr && piloto === null) faltaAltas.push("compras-qr-piloto");
  // La orden en dólares digitales tiene su propia lista, con las mismas reglas de escritura. Sin ponerla, la orden
  // mira igual el piloto de la compra con QR: desplegar con la variable nueva sin poner no cambia nada.
  const pilotoOrden = enMainnet ? listaDelPiloto(env.ORDEN_USDC_PILOTO, env.ORDEN_USDC_TODOS === "1") : { todos: false, cuentas: [] };
  const permitido = lista(env.PATROCINIO_PERMITIDO);
  const permitidoBien = permitido.every((b) => BANDERA_PATROCINIO.test(b));
  if (altas && !permitidoBien) faltaAltas.push("patrocinio-permitido");
  // La reserva del evento y las compras del día, solo con dígitos. Mal escritas, la venta entera queda cerrada (ni orden
  // nueva, ni carga, ni compra con QR) y se anota, también con la venta cerrada: así se corrige antes de abrirla.
  const reservaCarga = soloDigitos(env.RESERVA_CARGA_CREDITOS, RESERVA_CARGA_CREDITOS);
  const comprasDia = soloDigitos(env.COMPRAS_QR_DIA, 0);
  if (altas && reservaCarga.mal) faltaAltas.push("reserva-carga-creditos");
  if (altas && comprasDia.mal) faltaAltas.push("compras-qr-dia");
  const ventaBienEscrita = !reservaCarga.mal && !comprasDia.mal;
  const altasPago = pideCobros && precios !== null && cuentaCobros !== null && ventaBienEscrita;
  if (altasPago && pilotoOrden === null) faltaAltas.push("orden-usdc-piloto");
  const cargas = altas && prende(env.CARGAS) && ventaBienEscrita;
  // El patrocinio permitido es el de la venta o el de los pagos: con la carga, la compra con QR y los pagos apagados, se
  // espera todo apagado. Los pagos lo necesitan porque `sponsor_trustlines` paga la línea del USDC de las cuentas de Google.
  const conVenta = comprasQr || cargas;
  // Los pagos de premios, los retiros y el alta de quien ganó: cerrados salvo un "1" con el libro. Los topes se leen solo con
  // dígitos y el costo con su regla (`leerCostoRetiro`). Lo mal escrito apaga lo suyo y se anota aunque la forma esté
  // apagada, así se corrige antes de prenderla. Con las tres apagadas, nada de esto cambia lo que corre.
  const contractId = d?.contractId ?? null;
  // Los eventos del contrato v3. Uno de ensayo no es oficial: se paga solo si la corrida lo escribe, y solo en testnet.
  const pideV3 = env.CONTRATO_V3 === "1";
  const deEnsayo = enMainnet ? "" : (env.CONTRATO_V3_PRUEBA ?? "").trim();
  const v3 = deEnsayo || (d?.v3?.ensayo ? null : d?.v3?.contractId) || null;
  const contratoV3 = pideV3 && v3 !== null && v3 !== contractId && StrKey.isValidContract(v3) ? v3 : null;
  const pidePremio = prende(env.PAGOS_PREMIO);
  const pideRetiros = prende(env.RETIROS);
  const pideCompra = prende(env.PAGOS_COMPRA);
  const pideAltaPremio = prende(env.ALTAS_PREMIO);
  const costoTexto = (env.COSTO_RETIRO ?? "").trim();
  const costoRetiro = enMainnet ? leerCostoRetiro(costoTexto) : null;
  const costoMal = costoTexto !== "" && costoRetiro === null;
  // El premio tiene su propio costo. Sin escribirlo, es el del retiro. Y el de antes, mientras dura un cambio (`pagos-lista.ts`).
  const premioTexto = (env.COSTO_PREMIO ?? "").trim();
  const costoPremio = premioTexto === "" ? costoRetiro : enMainnet ? leerCostoRetiro(premioTexto) : null;
  const antesTexto = (env.COSTO_RETIRO_ANTES ?? "").trim();
  const costoAntes = enMainnet ? leerCostoRetiro(antesTexto) : null;
  // Por encima de su techo, un tope se toma como mal escrito y vale el de por defecto.
  const digitosEnMainnet = (s: string | undefined, porDefecto: number, techo: number) => {
    if (!enMainnet) {
      return { valor: porDefecto, mal: false };
    }
    const leido = soloDigitos(s, porDefecto);
    return leido.valor > techo ? { valor: porDefecto, mal: true } : leido;
  };
  const topePagos = digitosEnMainnet(env.TOPE_PAGOS_STROOPS, TOPE_PAGOS_STROOPS_POR_DEFECTO, TECHO_TOPE_PAGOS_STROOPS);
  const rechazosDia = digitosEnMainnet(env.PAGOS_RECHAZADOS_DIA, PAGOS_RECHAZADOS_DIA_POR_DEFECTO, TECHO_PAGOS_RECHAZADOS_DIA);
  const altasDia = digitosEnMainnet(env.ALTAS_PREMIO_DIA, ALTAS_PREMIO_DIA_POR_DEFECTO, TECHO_ALTAS_PREMIO_DIA);
  const pagosBienEscritos = !topePagos.mal && !rechazosDia.mal;
  // El acceso de quien organiza una campaña: vacías valen los de por defecto y fuera del rango (un cero de más) se toman como mal escritas.
  const enRango = (s: string | undefined, porDefecto: number, min: number, techo: number) => {
    const leido = soloDigitos(s, porDefecto);
    return leido.mal || leido.valor < min || leido.valor > techo ? { valor: porDefecto, mal: true } : leido;
  };
  const orgSorteos = enRango(env.ORGANIZADORA_SORTEOS, ORGANIZADORA_SORTEOS_POR_DEFECTO, 1, TECHO_ORGANIZADORA_SORTEOS);
  const orgDias = enRango(env.ORGANIZADORA_DIAS, ORGANIZADORA_DIAS_POR_DEFECTO, 1, TECHO_ORGANIZADORA_DIAS);
  const orgPorDia = enRango(env.ORGANIZADORAS_DIA, ORGANIZADORAS_DIA_POR_DEFECTO, 1, TECHO_ORGANIZADORAS_DIA);
  const organizadorasMal = orgSorteos.mal || orgDias.mal || orgPorDia.mal;
  // El premio y el retiro cobran cada uno su costo, a la misma cuenta de cobros: sin la cuenta o sin el suyo, no se prenden.
  const pagosPremio = altas && pidePremio && contractId !== null && cuentaCobros !== null && costoPremio !== null && pagosBienEscritos;
  const retiros = altas && pideRetiros && cuentaCobros !== null && costoRetiro !== null && pagosBienEscritos;
  const pagosCompra = altas && pideCompra && cuentaCobros !== null && pagosBienEscritos;
  const altasPremio = altas && pideAltaPremio && contractId !== null && !altasDia.mal;
  const anotar = (cuando: boolean, nombre: string): void => {
    if (cuando) {
      faltaAltas.push(nombre);
    }
  };
  anotar(pidePremio && (!altas || contractId === null || cuentaCobros === null), "pagos-premio");
  anotar(pideRetiros && (!altas || cuentaCobros === null), "retiros");
  anotar(pideCompra && (!altas || cuentaCobros === null), "pagos-compra");
  anotar(altas && (costoMal || ((pideRetiros || (pidePremio && premioTexto === "")) && costoRetiro === null)), "costo-retiro");
  anotar(altas && premioTexto !== "" && costoPremio === null, "costo-premio");
  anotar(altas && antesTexto !== "" && costoAntes === null, "costo-retiro-antes");
  anotar(pideAltaPremio && (!altas || contractId === null), "alta-premio");
  anotar(altas && topePagos.mal, "tope-pagos");
  anotar(altas && rechazosDia.mal, "pagos-rechazos");
  anotar(altas && altasDia.mal, "altas-premio-dia");
  // El tope de la puerta general: mal escrito queda suelto y se anota, como los frenos del regalo. Un error de tipeo no cierra la
  // entrada de todos.
  const generalDia = digitosEnMainnet(env.ALTAS_GENERAL_DIA, 0, TECHO_BIENVENIDA_TOPE);
  anotar(altas && generalDia.mal, "altas-general-dia");
  // La bienvenida: abierta salvo un "0", con los sorteos y los días entre 1 y su techo. Los frenos sin poner (o en 0) son sin
  // tope. Los sorteos o los días mal escritos cierran el regalo y se anotan: no se adivina cuánto dar. Un freno mal escrito
  // solo se suelta y se anota: es de emergencia, y un error de tipeo en él no puede cerrar la entrada de todos.
  const bienvenidaSorteos = digitosEnMainnet(env.BIENVENIDA_SORTEOS, BIENVENIDA_SORTEOS_POR_DEFECTO, TECHO_BIENVENIDA_SORTEOS);
  const bienvenidaDias = digitosEnMainnet(env.BIENVENIDA_DIAS, BIENVENIDA_DIAS_POR_DEFECTO, TECHO_BIENVENIDA_DIAS);
  const frenos = [env.BIENVENIDA_DIA, env.BIENVENIDA_HORA, env.BIENVENIDA_POR_IP].map((v) => digitosEnMainnet(v, 0, TECHO_BIENVENIDA_TOPE));
  const [frenoDia, frenoHora, frenoIp] = frenos.map((f) => (f.mal || f.valor === 0 ? null : f.valor));
  const bienvenidaMal = bienvenidaSorteos.mal || bienvenidaDias.mal || bienvenidaSorteos.valor < 1 || bienvenidaDias.valor < 1;
  anotar(altas && (bienvenidaMal || frenos.some((f) => f.mal)), "bienvenida");
  // El margen del regalo mal escrito vale el de por defecto y se anota: ni cierra el regalo ni lo deja sin margen.
  const reservaRegalo = digitosEnMainnet(env.RESERVA_REGALO_CREDITOS, RESERVA_REGALO_POR_DEFECTO, TECHO_RESERVA_REGALO);
  anotar(altas && reservaRegalo.mal, "reserva-regalo");
  // El gratis por mes: solo un "1" lo prende. Su tope acota solo las renovaciones del mes. Mal escrito, y solo con el gratis
  // por mes prendido, se anota y vale 0: no se renueva a nadie (no se adivina a cuántas personas dar), y el primer regalo
  // sigue con sus frenos de siempre. Apagado, la variable no se lee: todo queda como sin el gratis por mes.
  const gratisMes = altas && prende(env.GRATIS_MES);
  const gratisMesTope = digitosEnMainnet(env.GRATIS_MES_TOPE, GRATIS_MES_TOPE_POR_DEFECTO, TECHO_GRATIS_MES_TOPE);
  anotar(gratisMes && gratisMesTope.mal, "gratis-mes");
  anotar(altas && organizadorasMal, "organizadoras");
  // Apartar lo de quien pagó cuenta por evento: sin esa regla no hay cierres que contar, y no se prende.
  const eventoCuentaUno = altas && prende(env.EVENTO_CUENTA_UNO);
  const pideApartar = altas && prende(env.APARTAR_PAGADO);
  const apartar = pideApartar && eventoCuentaUno ? leerApartar(env) : null;
  anotar(pideApartar && apartar === null, "apartar-pagado");
  // Los packs traen eventos: sin la regla del evento, cada sorteo gastaría uno, y no se venden.
  const packsTexto = (env.PACKS ?? "").trim();
  const packs = altas && eventoCuentaUno && packsTexto !== "" ? leerPacks(packsTexto) : null;
  anotar(altas && packsTexto !== "" && packs === null, "packs");
  // El correo de bienvenida: solo un "1" con el libro, y con un remitente que tenga forma de correo. Sin remitente bueno no
  // sale y se anota. Apagado, nada de esto cambia lo que corre.
  const pideCorreo = altas && prende(env.CORREO_BIENVENIDA);
  const remitente = (env.CORREO_DE ?? "").trim();
  const correoDe = enMainnet && esCorreo(remitente) ? remitente : null;
  anotar(pideCorreo && correoDe === null, "correo-de");
  return {
    red,
    passphrase: d?.networkPassphrase ?? (red === "mainnet" ? "Public Global Stellar Network ; September 2015" : "Test SDF Network ; September 2015"),
    contractId,
    pideV3,
    contratoV3,
    rpcUrls: rpcUrls.length ? rpcUrls : RPC_POR_DEFECTO[red],
    maxSellos,
    maxSellosVerificada,
    maxSorteos: sorteosDelMes(red, maxSellos),
    maxSorteosVerificada: sorteosDelMes(red, maxSellosVerificada),
    verificadas: new Set(lista(env.CUENTAS_VERIFICADAS)),
    cuentaUrl: leerCuentaUrl(env.CUENTA_URL),
    // Una cuenta de prueba salta el control de "la abrió nuestra app": en mainnet no existe esa puerta, aunque la variable esté puesta.
    prueba: new Set(red === "testnet" ? lista(env.CUENTAS_PRUEBA) : []),
    patrocinadoresApp: new Set(env.PATROCINADORES_APP !== undefined ? lista(env.PATROCINADORES_APP) : red === "testnet" ? [POLLAR_TESTNET] : []),
    topeGeneral: entero(env.TOPE_GENERAL_STROOPS, 15 * XLM),
    topeTx: entero(env.TOPE_TX_STROOPS, 1 * XLM),
    saldoAlerta: entero(env.SALDO_ALERTA_STROOPS, SALDO_ALERTA_STROOPS),
    reservaSorteo: entero(env.RESERVA_SORTEO_STROOPS, RESERVA_SORTEO_STROOPS),
    inclusionBump: Math.max(1000, entero(env.INCLUSION_BUMP_STROOPS, INCLUSION_BUMP_STROOPS)),
    margenRecursos: entero(env.MARGEN_RECURSOS_STROOPS, MARGEN_RECURSOS_STROOPS),
    ventanaMaxS: entero(env.VENTANA_MAX_S, 300),
    porIpPorHora: entero(env.POR_IP_POR_HORA, 240),
    apagadoPorVariable: env.APAGADO === "1",
    altas,
    altasPago,
    sorteoServidor: (pideSorteo || sorteoDeLlave) && cuentaSorteadora !== null,
    soloSellosDelPortero: altas && (env.SOLO_SELLOS_PORTERO ?? "").trim() !== "0",
    pollarAppId,
    pollarFondeo,
    cuentaCobros,
    cuentaSorteadora,
    precios,
    packs: packs ?? [],
    creditosPorSorteo: entero(env.CREDITOS_POR_SORTEO, 40),
    creditosPorAlta: entero(env.CREDITOS_POR_ALTA, 30),
    cargas,
    reservaCargaCreditos: reservaCarga.valor,
    comprasQr,
    comprasQrDia: comprasDia.valor,
    comprasQrPiloto: new Set(piloto?.cuentas ?? []),
    comprasQrTodos: piloto?.todos ?? false,
    pilotoEnVariable: !enMainnet || lista(env.COMPRAS_QR_PILOTO).length === 0 || piloto?.todos ? "ninguna" : piloto === null ? "mal" : "lista",
    ordenUsdcPiloto: new Set(pilotoOrden?.cuentas ?? []),
    ordenUsdcTodos: pilotoOrden?.todos ?? false,
    ordenUsdcEnVariable: !enMainnet || lista(env.ORDEN_USDC_PILOTO).length === 0 || pilotoOrden?.todos ? "ninguna" : pilotoOrden === null ? "mal" : "lista",
    cargaMinimoBs: entero(env.CARGA_MINIMO_BS, 0),
    patrocinioPermitido: enMainnet && permitidoBien && (conVenta || pagosPremio || retiros || pagosCompra || altasPremio) ? [...new Set(permitido)].sort() : [],
    recargoQr,
    pagosPremio,
    retiros,
    pagosCompra,
    altasPremio,
    costoRetiro,
    costoPremio,
    costoAntes,
    topePagos: topePagos.valor,
    pagosRechazadosDia: rechazosDia.valor,
    altasPremioDia: altasDia.valor,
    altasPremioSoloEmpresa: altasPremio && prende(env.ALTAS_PREMIO_SOLO_EMPRESA),
    altasGeneralDia: altas && !generalDia.mal && generalDia.valor > 0 ? generalDia.valor : null,
    bienvenida: altas && (env.BIENVENIDA ?? "").trim() !== "0" && !bienvenidaMal,
    bienvenidaSorteos: bienvenidaSorteos.valor,
    bienvenidaDias: bienvenidaDias.valor,
    bienvenidaDia: frenoDia ?? null,
    bienvenidaHora: frenoHora ?? null,
    bienvenidaPorIp: frenoIp ?? null,
    reservaRegalo: reservaRegalo.valor,
    gratisMes,
    gratisMesTope: gratisMes && gratisMesTope.mal ? 0 : gratisMesTope.valor,
    eventoCuentaUno,
    apartar,
    organizadoras: altas && !organizadorasMal ? { sorteos: orgSorteos.valor, dias: orgDias.valor, porDia: orgPorDia.valor } : null,
    correoBienvenida: pideCorreo && correoDe !== null,
    correoDe,
    faltaAltas,
    llave,
  };
}

/** El tope de sellos y de sorteos por mes que le toca a una cuenta. */
export function topesDeCuenta(cfg: Config, cuenta: string): { sellos: number; sorteos: number } {
  return cfg.verificadas.has(cuenta) ? { sellos: cfg.maxSellosVerificada, sorteos: cfg.maxSorteosVerificada } : { sellos: cfg.maxSellos, sorteos: cfg.maxSorteos };
}

/**
 * Una dirección IP, agrupada igual que el contador de enlaces: una IPv4 es ella
 * misma y una IPv6 es su bloque /64, porque una sola conexión reparte millones
 * de direcciones. Copia de `workers/enlaces/src/conteo.ts`: son dos scripts y no
 * comparten código.
 */
export function grupoDeIp(ip: string): string {
  if (!ip.includes(":")) return ip;
  const v4 = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i.exec(ip);
  if (v4?.[1]) return v4[1];
  const doble = ip.includes("::");
  const [cabeza = "", cola = ""] = ip.toLowerCase().split("::");
  const a = cabeza ? cabeza.split(":") : [];
  const b = doble && cola ? cola.split(":") : [];
  const bloques = doble ? [...a, ...Array<string>(Math.max(0, 8 - a.length - b.length)).fill("0"), ...b] : a;
  return `${bloques
    .slice(0, 4)
    .map((x) => x.replace(/^0+(?=.)/, ""))
    .join(":")}::/64`;
}

/** El mes UTC de un instante, `AAAA-MM`: lo único del momento que se guarda junto a la cuenta. */
export function mesUtc(ms: number): string {
  return new Date(ms).toISOString().slice(0, 7);
}

/** El primer instante del mes siguiente, en ms: cuándo se libera un cupo mensual. */
export function inicioDelMesQueViene(ms: number): number {
  const d = new Date(ms);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1);
}

/** Bolivia está en UTC-4 todo el año, sin horario de verano. */
export const DESFASE_BOLIVIA_MS = 4 * 3_600_000;

/** El mes de Bolivia de un instante, `AAAA-MM`: el del gratis por mes. */
export function mesBolivia(ms: number): string {
  return new Date(ms - DESFASE_BOLIVIA_MS).toISOString().slice(0, 7);
}

/** El primer instante (ms UTC) del mes de Bolivia en curso: el 1 a las 00:00 de La Paz, o sea las 04:00 UTC. */
export function inicioDelMesBolivia(ms: number): number {
  const d = new Date(ms - DESFASE_BOLIVIA_MS);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1) + DESFASE_BOLIVIA_MS;
}

/** El primer instante (ms UTC) del mes de Bolivia que sigue. El gratis del mes vale hasta un milisegundo antes. */
export function inicioDelMesQueVieneBolivia(ms: number): number {
  const d = new Date(ms - DESFASE_BOLIVIA_MS);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1) + DESFASE_BOLIVIA_MS;
}

/**
 * Desde cuánto antes del fin del mes de Bolivia el gratis por mes ya es el del mes siguiente: con menos de esto por delante, una
 * renovación del mes que termina valdría horas o minutos.
 */
export const ANTICIPO_GRATIS_MES_MS = 24 * 3_600_000;

/**
 * El instante con que se cuenta el mes del gratis por mes: el mismo, salvo en las últimas 24 horas del mes de Bolivia (le
 * queda menos que `ANTICIPO_GRATIS_MES_MS`), que ya cuentan como el mes que empieza. Ahí una renovación del mes que termina
 * vencería enseguida: se da la del mes siguiente, que vence al final de ese mes, y la de ese mes ya no se pierde. Es un solo
 * reloj para todo el gratis por mes: el mes de la renovación, si ya lo recibió, el tope y lo que se le dice al sitio.
 */
export function instanteDelGratisMes(ms: number): number {
  return inicioDelMesQueVieneBolivia(ms) - ms < ANTICIPO_GRATIS_MES_MS ? ms + ANTICIPO_GRATIS_MES_MS : ms;
}

/**
 * El mes del gratis por mes para el portero (`AAAA-MM`, de Bolivia, con el mismo reloj que el regalo) y cuántos ms faltan hasta
 * que el portero cambie de mes. Es lo que dice el estado de los dos caminos (`/v1/alta/estado` y `/v1/llave/estado`): el sitio
 * guarda lo que sabe del regalo con este mes y vuelve a preguntar cuando se cumple ese plazo, sin depender del reloj del aparato.
 */
export function mesDelGratis(ahora: number): { mes: string; faltaMs: number } {
  const delMes = instanteDelGratisMes(ahora);
  return { mes: mesBolivia(delMes), faltaMs: Math.max(0, inicioDelMesQueVieneBolivia(delMes) - ANTICIPO_GRATIS_MES_MS - ahora) };
}
