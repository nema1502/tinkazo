/**
 * La revisión del portero de mainnet, en su parte pura: recibe el estado que devuelve `GET /v1/patrocinio/estado` y lo
 * ya avisado, y devuelve los problemas, cuáles son nuevos o empeoraron, cuáles se arreglaron y qué recordar.
 *
 * No importa nada de Node ni toca archivos, el reloj ni la consola: la usan dos lugares con la misma lógica, sin copias.
 *
 * - El guion de GitHub (`scripts/lib/vigilar-portero.mjs`), que lee el estado de un archivo y recuerda lo avisado en
 *   la caché de Actions. Es el respaldo.
 * - El Worker del vigilante (`workers/vigilante`), que lo hace cada diez minutos y recuerda lo avisado en un KV.
 *
 * Qué revisa:
 *
 * - que el portero pague los sellos y los sorteos (`modo` en portero): apagado o devuelto a Pollar no paga nada, y un
 *   modo que falta o que no se entiende es no saber si paga;
 * - que el portero tenga su llave (`llave` en null es que no la tiene, y entonces tampoco paga). Un estado que no trae
 *   el campo no se toma como que falta;
 * - los créditos de Pollar cerca del piso (menos de 1.000 de margen) o por debajo del piso, que es cuando el portero
 *   deja de aceptar canjes de cupones; o sin leer. Con compras con QR en curso, lo que reservan (`reservasCompras`) va
 *   encima del piso, y no cubrirlo es un problema propio: avisa antes de que un 402 frene a quien tiene su dinero en
 *   camino;
 * - la cuenta patrocinadora baja o sin leer (`alerta`), y un tramo más grave cuando queda menos de la mitad del nivel
 *   de alerta;
 * - las altas pausadas a mano (`altasPausadas`);
 * - firmas sin explicar en las últimas 24 horas por encima del tope, por tramos gruesos (más de 10, de 50 y de 200), o
 *   sin la vigilancia;
 * - el patrocinio de la app en Pollar con algo prendido que no se espera (o sin leer). Lo que se acepta prendido es
 *   `PATROCINIO_PERMITIDO` del portero: las banderas de la lista valen con la venta, los pagos de premios, los retiros
 *   o las altas de premio prendidos, y sin nada de eso se espera todo apagado. `sponsor_trustlines` queda prendida
 *   porque paga la línea del USDC de las cuentas de Google,
 * - las variables mal escritas y los secretos que faltan (`faltaAltas`, por su nombre fijo): lo que dependía de ellos
 *   quedó cerrado sin que nadie lo note;
 * - las devoluciones de sellos a mano (`devolucionesAMano`): la tabla del tope de cada sorteo no se pudo crear al arrancar
 *   y los sellos que entran tarde quedan anotados para devolverlos a mano. No es una variable mal escrita ni cierra nada;
 * - la bolsa del permiso por horas de la llave por encima del 80 % de su tope del día, con el permiso prendido;
 * - la bolsa de red de los eventos pagados por encima del 80 % de su tope del día, o lo vendido (sin usar, y lo que les queda a los que
 *   ya empezaron) que no entraría en ella una noche cara, con lo apartado prendido;
 * - las dos bolsas del día de los sellos, la de la llave y la general, por encima del 80 % de su tope, contando lo que apartaron los
 *   eventos abiertos: eso es lo que deja afuera a quien todavía no abrió el suyo. Avisada, sigue siendo un problema hasta que baja del
 *   60 %: sube y baja con cada evento, y sin eso saldría un correo cada vez que cruza el tope;
 * - quien solo tiene sorteos de regalo, llegó a sus 8 del día con su evento a medias y espera porque no queda lugar para los demás
 *   (`eventos.esperanLlave` y `eventos.esperanCuentas`): le pasa antes de que una bolsa llegue al 80 %, y sin esto nadie se enteraría;
 * - y que no sea el portero de mainnet: no se da por bueno el portero equivocado.
 *
 * Cada problema tiene una clave estable (sin las cifras, que se mueven). Se avisa cuando aparece un problema que no se
 * había avisado, y de nuevo, como recordatorio, cuando el mismo sigue pasadas 23 horas del último aviso. Un problema que
 * empeora cambia de clave (de créditos bajos a créditos bajo el piso, de un tramo de firmas al siguiente), así que
 * también avisa. Un problema que se arregla se olvida: si vuelve, es nuevo. Si el portero no contesta, lo ya avisado se
 * conserva: cuando vuelva con lo mismo de antes, no se avisa otra vez.
 *
 * Los textos de los problemas no llevan cifras: el registro del guion de GitHub es público. Lo que mide cada cifra está
 * en `workers/patrocinio/README.md`, «Altas y cupones».
 */
/** Lo que tiene que sobrar de créditos encima del piso. */
export const MARGEN_MINIMO = 1000;
/** Más que esto sin explicar en 24 horas es para mirar (el mismo número que `FIRMAS_SIN_EXPLICAR_MAX` del portero). */
export const MAX_SIN_EXPLICAR = 10;
/**
 * Los tramos gruesos de las firmas sin explicar: pasar de uno al siguiente es empeorar y avisa; moverse dentro de un
 * tramo no. Así la clave no guarda la cifra exacta.
 */
export const TRAMOS_SIN_EXPLICAR = [MAX_SIN_EXPLICAR, 50, 200];
/**
 * Cada cuánto se repite el aviso de un problema que sigue igual. Son 23 horas y no 24: GitHub corre el cron con minutos
 * de atraso, y con 24 la hora del recordatorio se iría corriendo una hora cada vez que una corrida llegue un poco antes.
 */
export const RECORDATORIO_HORAS = 23;
/** Desde qué parte del tope avisa la bolsa del permiso por horas. */
export const PARTE_DE_LA_BOLSA_DEL_PERMISO = 0.8;
/** Desde qué parte del tope avisa la bolsa de red de los eventos pagados. */
export const PARTE_DE_LA_BOLSA_DE_PAGADOS = 0.8;
/** Desde qué parte del tope avisan las bolsas del día de los sellos, y por debajo de cuál se da por arreglado lo que ya se avisó. */
export const PARTE_DE_LAS_BOLSAS_DE_SELLOS = 0.8;
export const PARTE_DE_LAS_BOLSAS_ARREGLADAS = 0.6;
/** La clave de que el portero no contestó: la única que no borra lo ya avisado. */
export const SIN_LECTURA = "sin-lectura";

/** Una hora en milisegundos. */
export const HORA_MS = 3_600_000;
const esNumero = (x) => typeof x === "number" && Number.isFinite(x);

/**
 * Lo ocupado y el tope de las dos bolsas del día de los sellos, en stroops, con la clave de su problema: lo gastado, lo guardado para los
 * sorteos y lo que apartaron los eventos abiertos. La de la llave viene solo con la llave prendida. Una que no se entiende no está.
 */
export function bolsasDeSellos(e) {
  const suma = (...xs) => xs.reduce((n, x) => n + (esNumero(x) ? x : 0), 0);
  return [
    { clave: "bolsa-de-la-llave", gastado: e?.passkey?.gasto24h?.sello, ocupado: suma(e?.passkey?.gasto24h?.sello, e?.eventos?.apartadoLlave), tope: e?.passkey?.bolsas?.sello },
    { clave: "bolsa-general", gastado: e?.gasto24h, ocupado: suma(e?.gasto24h, e?.reservadoParaSorteos, e?.eventos?.apartadoCuentas), tope: e?.topeGeneralStroops },
  ].filter((b) => esNumero(b.gastado) && esNumero(b.tope) && b.tope > 0);
}
/** Cómo se dice cada bolsa llena, sin cifras. */
const TEXTO_DE_LA_BOLSA = new Map([
  ["bolsa-de-la-llave", "la bolsa del día de los sellos con la llave está cerca de su tope o ya llegó: quien todavía no abrió su evento se queda sin lugar, subir llave_bolsa_sello en caliente"],
  ["bolsa-general", "la bolsa general del día está cerca de su tope o ya llegó: quien todavía no abrió su evento se queda sin lugar, subir tope_general_stroops en caliente"],
]);
/** Un entero sin signo que viene como texto o como número, o null. Los saldos en stroops pasan de lo que cabe en un `number` exacto. */
const comoEntero = (x) => (typeof x === "string" && /^\d+$/.test(x) ? BigInt(x) : Number.isSafeInteger(x) && x >= 0 ? BigInt(x) : null);

/**
 * Los modos en que el portero no paga, con cómo se dice cada uno. Solo estos dos y `sin-leer` llegan a la clave: lo que
 * mande el portero en `modo` no entra ni a la clave ni a lo guardado.
 */
const MODOS_QUE_NO_PAGAN = new Map([
  ["apagado", "el portero está apagado: no paga ningún sello ni sorteo"],
  ["pollar", "el portero le devolvió las comisiones a Pollar: no paga ningún sello ni sorteo"],
]);

/** Los dos motivos con los que el portero marca la alerta de la cuenta patrocinadora (`motivoAlerta` en `/estado`). */
const MOTIVOS_DE_ALERTA = new Set(["saldo-bajo", "saldo-no-leido"]);

/**
 * Un texto que llega del portero, en una sola línea corta: los caracteres de control y los espacios seguidos pasan a un
 * espacio, y se corta en `max`. Con 70 entra entera cualquier bandera de verdad de Pollar (`sponsor_` y hasta 60 más),
 * así que las claves de siempre no cambian. La usan esta revisión y los correos del vigilante: no hay otra copia.
 */
export const textoLimpio = (x, max = 70) =>
  String(x)
    .replace(/[\u0000-\u001f\u007f-\u009f\s]+/g, " ")
    .trim()
    .slice(0, max);
/** Cuántas banderas prendidas entran a la clave y al correo como mucho. */
const PRENDIDOS_MAX = 10;
/**
 * Las banderas prendidas del patrocinio de la app, como entran a la clave y al correo: limpias, ordenadas y después
 * cortadas, así la misma lista da siempre lo mismo. Lo que no es una lista queda en una lista vacía.
 */
export const prendidosLimpios = (prendidos) => (Array.isArray(prendidos) ? prendidos.map((p) => textoLimpio(p)).sort().slice(0, PRENDIDOS_MAX) : []);

/** Por qué la renta de las cuentas de la llave puede estar apagada, como lo dice su bloque (`passkey.renta.apagada`). */
const MOTIVOS_RENTA_APAGADA = new Map([
  ["tabla", "sin su tabla"],
  ["tablas", "sin las tablas o las columnas de la llave"],
  ["error", "su resumen no se pudo leer"],
  ["sin-cuenta", "sin la cuenta de la renta en la configuración"],
  ["cuenta-inexistente", "la cuenta de la renta no está en la red: hay que crearla con su reserva"],
  ["sin-patrocinadora", "sin la cuenta patrocinadora"],
  ["sin-firmante", "sin la llave del Worker"],
  ["firmante-renta", "la semilla de la cuenta de la renta no se pudo leer"],
]);

/** Cómo se dice cada tramo de firmas, con palabras: el registro es público y no lleva cifras. */
const TEXTO_FIRMAS = new Map([
  [TRAMOS_SIN_EXPLICAR[0], "hay firmas de cuentas de Google sin explicar en el último día, por encima del tope: alguien firma por fuera del sitio"],
  [TRAMOS_SIN_EXPLICAR[1], "hay muchas firmas de cuentas de Google sin explicar en el último día, varias veces el tope: alguien firma por fuera del sitio"],
  [TRAMOS_SIN_EXPLICAR[2], "hay una cantidad enorme de firmas de cuentas de Google sin explicar en el último día: alguien firma por fuera del sitio"],
]);

/**
 * Los problemas de este `/estado` (vacío si está todo en orden) y una clave estable para cada uno (en el mismo orden;
 * dice cuál es el problema, no cuánto: el mismo problema con otras cifras es el mismo, pero uno más grave tiene otra
 * clave). Los textos no llevan cifras: el registro de la corrida es público. `avisadas`: las claves que ya se avisaron, para lo que sigue
 * siendo un problema hasta bajar bastante (las bolsas de los sellos).
 */
export function revisarPortero(e, avisadas = []) {
  const problemas = [];
  const claves = [];
  const hay = (clave, texto) => {
    claves.push(clave);
    problemas.push(texto);
  };
  if (!e || typeof e !== "object") return { problemas: ["la respuesta de /estado no es un objeto"], claves: ["respuesta-invalida"] };
  if (e.red !== "mainnet") hay("no-es-mainnet", `no es el portero de mainnet (red: ${textoLimpio(e.red)})`);
  if (e.modo !== "portero") {
    const modo = MODOS_QUE_NO_PAGAN.has(e.modo) ? e.modo : "sin-leer";
    hay(`modo:${modo}`, MODOS_QUE_NO_PAGAN.get(modo) ?? "no se pudo leer si el portero paga");
  }
  // Solo null es que falta: un estado sin el campo no dice nada de la llave, y no se inventa.
  if (e.llave === null) hay("portero-sin-llave", "el portero no tiene cargada su llave: no paga ningún sello ni sorteo");
  if (e.alerta !== false) {
    // Menos de la mitad del nivel de alerta: ya casi no queda. Sin el saldo o sin el nivel en la respuesta, no se inventa.
    const saldo = comoEntero(e.balanceStroops);
    const nivel = comoEntero(e.saldoAlertaStroops);
    if (saldo !== null && nivel !== null && saldo * 2n < nivel) hay("patrocinadora-casi-sin-saldo", "a la cuenta patrocinadora casi no le queda saldo: cargarla ya");
    else {
      // Solo los dos motivos que manda el portero entran a la clave y al texto: cualquier otra cosa es sin-motivo.
      const motivo = MOTIVOS_DE_ALERTA.has(e.motivoAlerta) ? e.motivoAlerta : "sin-motivo";
      hay(`patrocinadora-baja:${motivo}`, `la cuenta patrocinadora está baja o no se pudo leer (${motivo === "sin-motivo" ? "sin motivo conocido" : motivo})`);
    }
  }
  // Lo reservado por las compras con QR en curso va encima del piso: sin el campo (la compra con QR apagada), nada.
  const reservas = esNumero(e.reservasCompras) && e.reservasCompras > 0 ? e.reservasCompras : 0;
  if (!esNumero(e.creditos) || !esNumero(e.piso)) hay("creditos-sin-leer", "no se pudo leer el saldo de créditos de Pollar o el piso");
  else if (e.creditos < e.piso) hay("creditos-bajo-el-piso", "los créditos de Pollar están por debajo del piso: el portero ya no acepta canjes de cupones nuevos, cargar créditos");
  else if (e.creditos < e.piso + reservas)
    hay("creditos-bajo-las-reservas", "los créditos de Pollar no cubren las compras con QR en curso: las compras nuevas ya se frenaron, los canjes de cupones se frenan si los créditos tampoco cubren el piso más lo reservado por las compras ya cargadas, y a quien tiene su dinero en camino le puede faltar un paso, cargar créditos ya");
  else if (e.creditos < e.piso + reservas + MARGEN_MINIMO) hay("creditos-bajos", "los créditos de Pollar están bajos, cerca del piso: cargar créditos");
  if (e.altasPausadas === true) hay("altas-pausadas", "las altas de cuentas nuevas están pausadas a mano");
  if (!esNumero(e.firmasSinExplicar)) hay("firmas-sin-comparar", "no se pudo comparar las firmas que cobró Pollar con las nuestras");
  else {
    const tramo = TRAMOS_SIN_EXPLICAR.filter((t) => e.firmasSinExplicar > t).at(-1);
    if (tramo !== undefined) hay(`firmas-sin-explicar:mas-de-${tramo}`, TEXTO_FIRMAS.get(tramo));
  }
  const pat = e.patrocinioPollar;
  if (!pat || typeof pat !== "object") hay("patrocinio-sin-leer", "no se pudo leer el patrocinio de la app en Pollar");
  else if (pat.esperado !== true) {
    const prendidos = prendidosLimpios(pat.prendidos);
    hay(`patrocinio-prendido:${prendidos.join(",")}`, `el patrocinio de la app en Pollar tiene algo prendido que no se esperaba: ${prendidos.length ? prendidos.join(", ") : "sin detalle"}`);
  }
  // Una variable mal escrita o un secreto que falta: lo que depende de eso quedó cerrado. Sin el campo, nada.
  if (Array.isArray(e.faltaAltas) && e.faltaAltas.length > 0) {
    const nombres = prendidosLimpios(e.faltaAltas);
    hay(`variables-mal-escritas:${nombres.join(",")}`, `hay variables del portero mal escritas o secretos que faltan, y lo que depende de ellos quedó cerrado: ${nombres.join(", ")}`);
  }
  // La tabla del tope de cada sorteo que no se pudo crear al arrancar: solo con true, sin el campo nada.
  if (e.devolucionesAMano === true) {
    hay("devoluciones-a-mano", "la tabla del tope de cada sorteo no se pudo crear: los sellos que entran tarde ya no se devuelven solos y quedan anotados para devolverlos a mano");
  }
  // El permiso por horas, solo prendido (cuando el bloque `passkey` trae su bolsa): cerca del tope avisa, porque lleno no se abre ninguno
  // más, el sitio deja de ofrecerlo sin decir nada y quien organiza vuelve a confirmar en cada sorteo.
  const gastado = e.passkey?.gasto24h?.permiso;
  const tope = e.passkey?.bolsas?.permiso;
  if (esNumero(gastado) && esNumero(tope) && gastado > tope * PARTE_DE_LA_BOLSA_DEL_PERMISO)
    hay("permiso-cerca-del-tope", "la bolsa del permiso por horas está cerca de su tope del día o ya llegó: al llegar no se abre ninguno más y quien organiza vuelve a confirmar en cada sorteo, subir el tope en caliente");
  // La bolsa de red de los eventos pagados, solo con lo apartado prendido (cuando el estado trae `apartado`): llena, lo que
  // sigue de quien pagó sale de la general, que es la última. Y antes de la noche, si lo vendido no entraría con la red en lo más caro.
  const deEmpresa = e.apartado?.red;
  if (esNumero(deEmpresa?.gasto24h) && esNumero(deEmpresa.tope)) {
    if (deEmpresa.gasto24h > deEmpresa.tope * PARTE_DE_LA_BOLSA_DE_PAGADOS)
      hay("red-de-pagados:llena", "la bolsa de red de los eventos pagados está cerca de su tope del día o ya llegó: lo que sigue sale de la general, y con las dos llenas quien pagó no puede cerrar su lista, subir tope_empresa_stroops ya");
    else if (esNumero(deEmpresa.vendido) && deEmpresa.gasto24h + deEmpresa.vendido > deEmpresa.tope)
      hay("red-de-pagados:vendida", "los eventos pagados sin usar y los cierres que les quedan a los que ya empezaron no entrarían en su bolsa de red una noche cara: subir tope_empresa_stroops antes de que haga falta y mirar que la cuenta patrocinadora alcance");
  }
  // Las bolsas del día de los sellos: antes de que alguien se quede sin lugar para abrir su evento.
  for (const { clave, ocupado, tope: hasta } of bolsasDeSellos(e)) {
    if (ocupado > hasta * (avisadas.includes(clave) ? PARTE_DE_LAS_BOLSAS_ARREGLADAS : PARTE_DE_LAS_BOLSAS_DE_SELLOS)) hay(clave, TEXTO_DE_LA_BOLSA.get(clave));
  }
  // Con sorteos de regalo se pasa de 8 solo si queda lugar para los demás, y eso se cierra antes del 80 %: se avisa cuando le pasa a alguien.
  const esperan = [e.eventos?.esperanLlave, e.eventos?.esperanCuentas];
  if (esperan.some((n) => esNumero(n) && n > 0))
    hay("regalo-en-espera", "hay quien llegó a sus 8 sorteos de regalo del día con su evento a medias y no puede seguir, porque en la bolsa del día no queda lugar para los demás: subir llave_bolsa_sello o tope_general_stroops en caliente");
  // La renta de las cuentas de la llave, solo con la llave prendida (cuando el estado trae el bloque `passkey`): apagada (con su
  // motivo), cuentas que no pudo pagar por falta de bolsa o de su cuenta en la red, o un día entero sin mirar bien ninguna de las
  // cuentas que mantiene (salvo con la llave en pausa, que la frena a propósito). Así nunca queda apagada en silencio. Sin el
  // bloque, nada.
  const pk = e.passkey;
  if (pk && typeof pk === "object") {
    const r = pk.renta;
    if (!r || typeof r !== "object") hay("renta-sin-leer", "no se pudo leer la renta de las cuentas de la llave: nadie confirma que se mantengan vivas");
    else if (typeof r.apagada === "string") {
      const motivo = MOTIVOS_RENTA_APAGADA.has(r.apagada) ? r.apagada : "otro";
      hay(`renta-apagada:${motivo}`, `la renta de las cuentas de la llave está apagada (${MOTIVOS_RENTA_APAGADA.get(motivo) ?? "por un motivo desconocido"}): nadie mantiene vivas las cuentas`);
    } else {
      if ((esNumero(r.sinBolsa) && r.sinBolsa > 0) || (esNumero(r.sinCuentaEnLaRed) && r.sinCuentaEnLaRed > 0))
        hay("renta-sin-pagar", "la renta tiene cuentas de la llave que no pudo pagar, sin lugar en su bolsa o sin su cuenta en la red: esperan para extenderse o restaurarse");
      if (pk.pausa !== true && esNumero(r.mantenidas) && r.mantenidas > 0 && esNumero(r.miradas24h) && r.miradas24h === 0)
        hay("renta-sin-mirar", "la renta no miró bien ninguna de las cuentas de la llave que mantiene en el último día: puede estar trabada");
    }
  }
  return { problemas, claves };
}

/** Lo que se recuerda entre corridas: las claves de los problemas que ya se avisaron y cuándo fue el último aviso. */
export const sinRecordar = () => ({ claves: [], avisadoEn: null });

/** Lo recordado a partir del texto del archivo; con cualquier cosa rara es como si nada se hubiera avisado. */
export function leerRecordado(texto) {
  try {
    const j = JSON.parse(texto);
    const claves = Array.isArray(j?.claves) && j.claves.every((c) => typeof c === "string") ? [...new Set(j.claves)].sort() : null;
    const cuando = typeof j?.avisadoEn === "string" ? Date.parse(j.avisadoEn) : Number.NaN;
    if (!claves || Number.isNaN(cuando)) return sinRecordar();
    return { claves, avisadoEn: new Date(cuando).toISOString() };
  } catch {
    return sinRecordar();
  }
}

/** Lo recordado como se escribe en el archivo. */
export const escribirRecordado = (recordado) => `${JSON.stringify(recordado)}\n`;

/**
 * ¿Hay que avisar (salir con 1)? Recibe las claves de los problemas de ahora, lo recordado de la corrida anterior y la
 * fecha, y devuelve si avisar, por qué y lo que hay que recordar para la próxima. Es una función pura.
 *
 * - Sin problemas: no avisa y se olvida todo, así un problema que vuelve es nuevo.
 * - Hay un problema que no estaba entre los avisados: avisa (`nuevo`). Uno que empeora tiene otra clave, así que entra acá.
 * - Son los mismos (o menos, porque se arregló alguno): avisa solo si pasaron `RECORDATORIO_HORAS` desde el último
 *   aviso (`recordatorio`); si no, no (`ya-avisado`). Un problema que se arregló sale de lo recordado, sin avisar.
 * - Con `usarMemoria: false` (una corrida a mano o repetida) lo recordado no cuenta para decidir: con un problema avisa
 *   siempre (`sin-memoria`). Se guarda igual.
 * - Si lo único que hay es que el portero no contestó, no se sabe si lo avisado se arregló: se conserva, para que al
 *   volver con lo mismo de antes no se avise otra vez.
 */
export function decidirAviso({ claves, recordado = sinRecordar(), ahora, usarMemoria = true }) {
  const actuales = [...new Set(claves)].sort();
  if (actuales.length === 0) return { avisar: false, motivo: "sin-problemas", nuevos: [], siguiente: sinRecordar() };
  const soloSinLectura = actuales.length === 1 && actuales[0] === SIN_LECTURA;
  const guardadas = soloSinLectura ? [...new Set([...recordado.claves, ...actuales])].sort() : actuales;
  const avisaAhora = { claves: guardadas, avisadoEn: ahora.toISOString() };
  if (!usarMemoria) return { avisar: true, motivo: "sin-memoria", nuevos: actuales, siguiente: avisaAhora };
  const nuevos = actuales.filter((c) => !recordado.claves.includes(c));
  if (nuevos.length > 0) return { avisar: true, motivo: "nuevo", nuevos, siguiente: avisaAhora };
  // Sin fecha legible o con una del futuro (el reloj se atrasó) no se sabe cuánto pasó: se recuerda, que es lo seguro.
  const pasaron = recordado.avisadoEn ? ahora.getTime() - Date.parse(recordado.avisadoEn) : Number.NaN;
  if (Number.isNaN(pasaron) || pasaron < 0 || pasaron >= RECORDATORIO_HORAS * HORA_MS) {
    return { avisar: true, motivo: "recordatorio", nuevos: [], siguiente: avisaAhora };
  }
  return { avisar: false, motivo: "ya-avisado", nuevos: [], siguiente: { claves: guardadas, avisadoEn: recordado.avisadoEn } };
}

/**
 * A qué problema pertenece una clave: las que son el mismo problema en otro tramo (créditos bajos y créditos bajo el
 * piso, un tramo de firmas y el siguiente) comparten grupo. Sirve para no dar por arreglado un problema que solo
 * cambió de gravedad.
 */
export function grupoDeClave(clave) {
  if (clave.startsWith("creditos-")) return "creditos";
  if (clave.startsWith("patrocinadora-")) return "patrocinadora";
  if (clave.startsWith("firmas-")) return "firmas";
  if (clave.startsWith("patrocinio-")) return "patrocinio";
  if (clave.startsWith("renta-")) return "renta";
  return clave.split(":")[0];
}

/**
 * Los problemas ya avisados que dejaron de estar: lo que se arregló. Recibe las claves recordadas y las de ahora.
 *
 * - Un problema que sigue, aunque más grave o menos grave (misma familia de claves), no se arregló.
 * - Si lo único que hay es que el portero no contestó (`sin-lectura`), no se sabe qué se arregló: nada.
 * - Con el portero de vuelta, `sin-lectura` sí se arregló.
 */
export function arreglados(recordadas, actuales) {
  const ahora = [...new Set(actuales)];
  if (ahora.length === 1 && ahora[0] === SIN_LECTURA) return [];
  const grupos = new Set(ahora.map(grupoDeClave));
  return [...new Set(recordadas)].filter((c) => !grupos.has(grupoDeClave(c)));
}
