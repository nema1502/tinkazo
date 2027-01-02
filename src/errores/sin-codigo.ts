/**
 * Los textos que dicen que algo no salió y no llevan código ni avisan (issue 525), cada uno con su motivo. Una prueba frena
 * si aparece un texto de error que no está acá ni en el catálogo (`workers/enlaces/src/errores.ts`).
 *
 * Ninguna página carga este archivo.
 */
const PERSONA = "Lo que falta o hay que corregir es de la persona: no es una falla.";
const NEGOCIO = "Es una regla del servicio y funciona como tiene que funcionar.";
const RED = "El texto dice sin conexión, y con el aparato sin internet el aviso no podría salir.";
const ACOMPANA = "Acompaña a otro mensaje de la misma pantalla, que ya avisa.";
const ESPERA = "Es una espera o un reintento que sigue solo: si se agota, avisa el texto del final.";
const REGISTRO = "Vuelve a probar sola. A la tercera vuelta avisa con el código de su causa, RED-01, y el texto es el mismo.";
const APARATO = "Es un límite del navegador o del aparato: la persona sigue por otro camino a la vista.";
const VERIFICACION = "Es lo que encontró la comprobación, no una falla del sitio.";
const EXPLICA = "Es una explicación de una página de lectura, no un mensaje de error.";
const PRUEBA_INTERNA = "Es de la página de prueba interna, que no se publica.";
const OTRO_SERVICIO = "Todavía no avisa: la pantalla es de poco uso y su servicio tiene su propio registro.";
const NOCHE_SIN_LEER =
  "Comprobar no cambia de color por la noche (protocolo 7.4) y lo dice en una línea sin color. En la página del evento el veredicto de arriba ya no sale verde cuando no se pudo mirar la noche: ese aviso acompaña a ese amarillo. Quien recarga lo vuelve a intentar.";
const OTROS_SIN_LEER =
  "No se pudieron leer los otros sorteos del contrato: Comprobar y la página del evento lo dicen en una línea sin color, y el veredicto de lo que sí se comprobó no cambia. Quien recarga lo vuelve a intentar.";
const NOCHE_VEREDICTO =
  "Es el amarillo de la página del evento cuando no se pudo mirar la noche: dice qué falta, no acusa a nadie, y al recargar se vuelve a leer. Con la línea de Esa noche debajo, que lo explica.";
const EVENTO_SIN_LEER = "Comprobar un evento queda en amarillo y dice qué no se pudo mirar. Al comprobar de nuevo se vuelve a leer.";
const CON_SU_CAUSA = "Avisa con el código de su causa, que se pasa aparte: el mismo texto sale por causas distintas.";
const MISMO_BOTON = "Lo dice el mismo botón, y otro toque lo vuelve a intentar. Sin eso, la pantalla donde está sigue entera.";
const RELECTURA = "La tecla pasa a Probar de nuevo, que vuelve a leer: la lectura se repite al volver a la pestaña y avisar cada vez sería ruido.";
const PAGO_SIN_CONFIRMAR = "La orden se cerró o pasó un día sin respuesta. El texto dice qué mirar y a qué correo escribir.";
const DIRECCION_DEL_EVENTO = "Los sorteos se juntan igual y la dirección se vuelve a pedir sola unas veces. Al lado está Probar de nuevo.";

const OTRA_FORMA = "La huella es otra manera de entrar, y el texto dice con cuál seguir, a la vista. Cómo terminó se cuenta aparte (`entry_key`).";

const con = (motivo: string, claves: string): Record<string, string> => Object.fromEntries(claves.trim().split(/\s+/).map((k) => [k, motivo]));

export const SIN_CODIGO: Readonly<Record<string, string>> = {
  ...con(
    PERSONA,
    `alreadyDrawn noFunds userRejected walletOtra walletVentana recoveryRequired deviceNotEnrolled porteroAjenaPropia premioGuardado premioGuardadoSorteo porteroSinAlta porteroSinSorteos
     jiPErrRepetido altaErrForma altaErrNoExiste altaErrVencido altaErrAnulado altaErrUsado altaErrLote altaErrLoteLlave
     cpErrVentana cpErrCerrada cpErrPase cpErrSesion cpErrSoloGoogle eqErrCuenta eqErrCuentaCopiada eqErrEntrarConLaCuenta eqErrConGoogle eqErrCuentaEvento eqErrSinSaldo eqErrSinDestino eqErrOtraRed eqErrCancelada eqErrFirmoOtra
     eqpErrVentana eqpErrCerroVentana eqpErrNombre eqpErrPocos eqpErrLargo eqpErrEnlace eqpErrAjena eqpErrCupon eqpErrOcupada
     clErrSesion ccLogoNo compraRechazoAviso compraRechazoTitulo cdOcupadaT cdOcupadaL llErrOtraVez llErrOtraPersona`,
  ),
  ...con(NEGOCIO, `deUnEvento porteroCupoSellos porteroCupoSorteos porteroSinLugar cupoPronto jiErrNoDisponible jiPErrLlena altaErrIntentos altaErrIntentos1 altaRegaloEspera altaRegaloEspera1 cpErrLlena cpErrTopePersona eqpErrLlena eqpErrRapido llErrBloqueada llErrEspera llRegaloLleno llRegaloYa llRegaloYaUno llRegaloOtro llRegaloOtroMes`),
  ...con(RED, `redSinInternet recargarSinInternet recargarInternetMudo selloSeCorto selloEnDuda logoNoAbrio ccMarcaNoAbre jiPErrRed standSalaErrRed clErrRed clSinRedEspera cpErrRed cpSinRed saldoVigilaSinRed compraSinRed eqErrRedCrear eqErrRed eqpRed cRedT inSinRedLinea cpoPremioSinLeer jvSinRed jvComprobarFallo nRedT cdSinRedT cdSinRedL`),
  ...con(ACOMPANA, `grabNoSePudo inCerradaNoSePudo selloTardeSinSorteos cargaEtapaNoSalio compraFalloTitulo evKickerSinRed evDetalleSinRed evSinQuienRed evTituloFalta pgDetSinConsulta pgDudaSinRed pgGoogleDudaSinRed cpoAcRedT cpErrOtro cpErrWifi cpErrCuentas cpErrGoogle cpMal cpErrEspera standSalaErrSalir`),
  ...con(ESPERA, `txRetrying drawTryRed cpErrMucha cpErrCreando cpoNoAvisamos cpoNoComprobo cpoDepSinLectura cpoCmSinMirarL`),
  ...con(REGISTRO, `redSinRpc`),
  ...con(MISMO_BOTON, `noAbrio escuchaNoArmo`),
  // La compra de un pack con el QR del banco: no se cobró nada o la persona no puso su huella, y el servicio anota lo suyo. Lo que alguien se
  // mandó y no salió lo cuenta el servicio, y le avisa a quien opera.
  ...con(OTRO_SERVICIO, "sinQrT noSalieron sinVerT"),
  ...con(PERSONA, "noSalioLaHuella noConfirmaL"),
  ...con(APARATO, `noSeGuardo noGuarda registroNoSalio histRebuildFileBad llEnlaceNoCopiado espCompartirFallo maError crNoCopio eqNoSeCopio canjeCamara cmpSinFoto maCopiado cpNoSeCopio noCopio pagoSinQrAviso noSeMando llPmNoSeQuito llUsarNoSalio`),
  ...con(VERIFICACION, `vTechSelloFallo nocheSinSaber histRebuildNoSe grabAnteriorVer sP1Mal sP2Mal sP3Mal cpoPremioFallo cpoPremioNoSalio`),
  ...con(EXPLICA, `tmMore2 tmErrores tmCortoB tmCompraDevolver sgLimit4 cosSinClasificar1`),
  ...con(PRUEBA_INTERNA, `noApareceLinea noSeComproboTitulo sinFondosLinea noSeArmoTitulo noSeSelloTitulo enviadoLineaNotaSinDato noRecibeTitulo saldoSinLeerTitulo`),
  ...con(OTRO_SERVICIO, `modeSwitchFail espQrFallo jvFallo vvNoAbre jiErrRonda jiPNoSePudo jiPErrOtro standLlevarError monNoLeer canjeError eqSorteosNoLeidos eqPagosNoLeidos eqpErrGoogle cpoCmNoSalio nomRed`),
  // La noche completa a la vista (#667), en la página del evento y en Comprobar.
  ...con(NOCHE_SIN_LEER, `nocheSinMirar nocheTandaSinVerUna nocheTandaSinVer`),
  ...con(OTROS_SIN_LEER, `otroSinMirar otroSinMirarVarios`),
  ...con(NOCHE_VEREDICTO, `evTituloNocheSinMirar evDetalleNocheSinMirar`),
  // La página que comprueba un evento con varios sorteos (#763).
  ...con(EVENTO_SIN_LEER, `sinMirarT sinBuscarD faltaLista otraSinSaber otrosMal salaMal`),
  ...con(CON_SU_CAUSA, `tFallo noSalio inNoBajo inNoAbrio inRegaloNoSalio histRebuildFail`),
  ...con(PAGO_SIN_CONFIRMAR, `cdSinSaberT`),
  ...con(OTRA_FORMA, `huellaNoSalio huellaNoSalioOtra`),
  ...con(RELECTURA, `inNoLeimos inNoVimos llPanelFaltan`),
  // La dirección del evento con su nombre (#854).
  ...con(DIRECCION_DEL_EVENTO, `dirNoSePudo`),
};
