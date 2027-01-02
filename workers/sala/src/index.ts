/**
 * La sala de Tinkazo: que la gente de un stand escanee un QR, escriba su nombre
 * en el celular y lo vea aparecer en la pantalla grande. Para sumarse así no
 * hace falta nada: los nombres alimentan rondas de ejemplo (modo stand) y nunca
 * van a un sorteo sellado ni a un comprobante. La misma sala también lleva el
 * registro de equipos de un evento con cupones: ahí cada equipo entra con su
 * cuenta de Stellar, que es la que recibe el cupón y entra a la lista sellada.
 *
 *   POST   /v1/campana                     JSON {"texto","firma","codigo"?} → 201 {"id", "token", "vence"}
 *                                           ("codigo" en true: el sitio sabe abrir cada premio con el código de quien ganó. Vale en una
 *                                           campaña de personas con dólares donde quien ganó puede volver a entrar con su Google, y con
 *                                           CODIGO_ABRE en "1". Se decide acá, y apagar la variable después la frena)
 *                                           (reemplazar la sala de ese evento que se cerró o venció pide su token en Authorization)
 *   POST   /v1/activar                     JSON {"texto","sesion"} → 200 {"texto","firma","evento","organizadora"}
 *                                           (firma la campaña con la llave automática si la comisión del evento se pagó desde la
 *                                           cuenta de Google de quien organiza; ver `activar.ts`)
 *   POST   /v1/lugar                       JSON {"texto","sesion"} → 200 {"evento","hasta"} (aparta por unos minutos el lugar del día,
 *                                           antes de cobrar el evento; "pagado":true si la sala ya vio su pago) o 409
 *                                           {"error":"sin-lugar","dias"} con los días que sí tienen. Con {"sesion","soltar":"<evento>"}
 *                                           suelta uno que se dejó sin pagar y borra lo guardado. Con {"sesion","usado":"<evento>"}
 *                                           dice si ya se selló o tuvo su sala: {"evento","usado"}, con "activado":<abre_ms> si ya
 *                                           se activó y no abrió, o 409 evento-devuelto.
 *                                           Apartar, solo con PRECIO_EMPRESA en "1"; ver `lugar.ts`
 *   POST   /v1/mis-campanas                JSON {"sesion"} → 200 {"campanas":[...]}   (Tus campañas: las de la cuenta de la sesión;
 *                                           solo con TUS_CAMPANAS en "1"; ver `tus-campanas.ts`)
 *   POST   /v1/campana/recuperar           JSON {"sesion","evento"} → 200 {"estado":"viva","id","token","vence","fase"} (toma la sala)
 *                                           o {"estado":"activada","texto","firma","anterior"?} (para crear la sala en esta compu)
 *                                           o, con PRECIO_EMPRESA en "1", {"estado":"por-abrir","texto"} (se empezó y no llegó a abrir)
 *   POST   /v1/sala                        → 201 {"id", "token", "vence"}   (solo desde los orígenes permitidos)
 *   POST   /v1/sala/<id>                   JSON {"d","h","llave"}: alta 201 {"n"}, corrección 200 {"n","r"}
 *                                          (una sala anterior a la forma 2 también acepta `d` solo en text/plain)
 *   GET    /v1/sala/<id>/nombres?desde=N   Authorization: Bearer <token>   → 200 [{"n","d","r"?}]
 *   DELETE /v1/sala/<id>/nombres/<n>       Authorization: Bearer <token>   → 204
 *   GET    /v1/sala/<id>/pantalla          WebSocket; el token va en el primer mensaje, no en la dirección
 *   DELETE /v1/sala/<id>                   Authorization: Bearer <token>   → 204 (cierra la sala y borra todo)
 *   GET    /<id>                           la página del celular (HTML, con su CSS y JS adentro)
 *
 * Los equipos de un evento (el registro con cuenta de `equipos.html` en el sitio):
 *   PUT    /v1/sala/<id>/config            Authorization: Bearer <token>   JSON {modo, evento, cuenta} → 204
 *   GET    /v1/sala/<id>/publico           sin token: cómo es el registro y cuántos equipos van → 200 {config, equipos}
 *                                           (en una sala de campaña contesta {config: null, equipos: 0}; con el registro
 *                                           armado suma sinCuenta: true, que dice que esta sala acepta equipos sin cuenta)
 *   POST   /v1/sala/<id>/equipos           JSON {cuenta, d, llave, correccion?}, con d cifrado con la clave del QR (solo desde el sitio) → 201 {n, estado}; con correccion (la cuenta anterior que la página lleva) mueve la fila del mismo celular a la cuenta nueva, y 409 «cupon» si el cupón ya está entregado
 *                                           (una cuenta ya anotada solo se reescribe con la misma llave: si no, 409 {"error":"ajena"})
 *                                           (sin cuenta todavía, cuenta es un nombre provisorio `pendiente-…`; para ponerle
 *                                           la cuenta va la cuenta con correccion = ese nombre y sin d, y si el equipo ya no
 *                                           está, 409 {"error":"quitado"}; si la cuenta ya tiene otro equipo de ese celular,
 *                                           409 {"error":"ocupada"}. Un nombre provisorio que ya tiene su cuenta lleva a
 *                                           ese equipo, y la respuesta suma {cuenta})
 *   GET    /v1/sala/<id>/equipos?desde=V   Authorization: Bearer <token>   → 200 [{n, cuenta, d, estado, v}]
 *   GET    /v1/sala/<id>/equipos/<cuenta>  sin token: en qué punto está ese equipo → 200 {n, estado}
 *                                           (en una sala de campaña contesta siempre 404, como si el equipo no estuviera)
 *   PUT    /v1/sala/<id>/equipos/<n>       Authorization: Bearer <token>   JSON {estado} → 204
 *   DELETE /v1/sala/<id>/equipos/<n>       Authorization: Bearer <token>   → 204
 *
 * Las salas de campaña, creadas solo con un archivo firmado por Tinkazo:
 *   GET    /v1/sala/<id>/campana           el texto firmado y su firma → 200 {"texto","firma"}
 *   GET    /v1/sala/<id>/campana/estado?p=P  sin token: fase, total, cierre, si el pase vale (siempre, con PASE en 0), si hay aviso por correo y, en una campaña de personas con PERFILES prendida, "perfil": true
 *                                           (y "vuelve": true si con la lista cerrada quien se anotó vuelve a entrar con su Google, y "premio" pasadas las
 *                                           24 horas, cuando vuelve solo quien tiene su premio pendiente);
 *                                           con la lista sellada o sorteada, también "sorteo" (el número) y "ronda" (la del sello, si se guardó);
 *                                           con el token de la sala: "tuya" (true si es el vigente, false si ya lo tomó otra compu).
 *                                           Sin pase y sin token se recuerda 2 segundos en el borde (cache.ts)
 *   GET    /v1/sala/<id>/campana/pase      Authorization: Bearer <token> → 200 {"p","hasta"}
 *   PUT    /v1/sala/<id>/campana/fase      Authorization: Bearer <token> JSON {"fase","cierraMs"?,"sorteo"?} → 204
 *   PUT    /v1/sala/<id>/campana/resultado Authorization: Bearer <token> JSON {"sorteo","comprobante"} → 204
 *                                           (con el correo prendido, además le avisa a quien ganó, sin que la respuesta lo espere)
 *   GET    /v1/sala/<id>/campana/resultado sin token → 200 {"sorteo","ganadoras","comprobante"} (se recuerda 2 segundos en el borde)
 *   GET    /v1/sala/<id>/campana/entrega   Authorization: Bearer <token>, contesta 200 {"codigos"}: el código de entrega de cuatro
 *                                           cifras de cada ganadora, en orden de puesto (solo en una campaña de personas ya sorteada: 409 no-es-de-personas
 *                                           en una de cuentas y 409 fase antes del sorteo). Se calcula en cada pedido, no se guarda y nunca
 *                                           se recuerda en el borde: Cache-Control: no-store. Donde el código abre el premio no se da
 *                                           nunca: 409 se-escribe
 *   GET    /v1/sala/<id>/campana/premios   Authorization: Bearer <token>, contesta 200 {"premios"}: por cada ganadora, en orden de
 *                                           puesto, la cuenta que dejó y cómo va su premio (premios.ts). Donde el código abre el premio
 *                                           suma "abierta", en true o false. "desde" es la hora en que empezó la campaña y, mientras
 *                                           falte mandar alguno que espera a su persona, "hasta" es cuándo se termina. Cache-Control: no-store
 *   POST   /v1/sala/<id>/campana/premios   Authorization: Bearer <token> JSON {"puesto","paso","tx"?,"destino"?,"quien"?,"cuenta"?,"sobre"?,"confirma"?}:
 *                                           un paso de un premio ("apartar", "soltar", "mandado", "fallo", "anotar" o "descartar",
 *                                           premios.ts), y contesta 204. Si no se puede, 409 en-camino, mandado, de-otro, cambio,
 *                                           ocupada, reloj, sobre, distinto o falta-codigo. Con "comprobar" la sala mira la red y
 *                                           contesta 200 {"como","en"?}
 *   POST   /v1/sala/<id>/campana/premios   Authorization: Bearer <token> JSON {"paso":"codigo","codigo"}: quien organiza escribió las cuatro
 *                                           cifras que le muestra quien ganó, sin decir de qué puesto son. Contesta 200 {"puesto"} y esa
 *                                           fila queda abierta. Si no es de nadie, 409 codigo-no-es, y a los cinco seguidos 429
 *                                           muchos-codigos con Retry-After. Donde el código no abre nada, 400 forma
 *   POST   /v1/sala/<id>/campana/cuenta    JSON {"llave","cuenta"?}, solo desde el sitio: quien ganó deja o cambia la cuenta donde
 *                                           recibe su premio, y sin "cuenta" solo mira. Contesta 200 con cómo va su premio y su nombre
 *                                           cifrado ("d"). Donde el código abre el premio y nadie lo escribió, suma "codigo" y "empresa": a quién
 *                                           mostrárselo. Si no se puede, 409 fase o en-camino, 400 no-gano, y con muchos cambios
 *                                           seguidos 429 muchos-cambios con Retry-After. Donde se sabe de quién es el premio la llave sola no
 *                                           deja una cuenta: 409 otro-correo si la dirección trae "?con=sesion", que es como lo pide una página que
 *                                           sabe entrar con ese correo, y 400 no-gano a una de antes, que ahí ofrece mandar la dirección.
 *                                           Solo con CUENTA_DEL_PREMIO en "1": si no, 503 apagada
 *   POST   /v1/sala/<id>/campana/cuenta    JSON {"sesion","cuenta"?,"celular"?}: lo mismo sin la llave del celular. La sala le pregunta al proveedor
 *                                           de cuentas qué correo tiene esa sesión y, si es el de quien se anotó y ganó, guarda la cuenta. Con otro
 *                                           correo no guarda nada: 409 otro-correo, que dice con cuál entrar ("con", tapado) solo si el
 *                                           pedido trae la llave del celular que ganó ("celular"). 409 sin-dueno donde el premio no tiene dueño anotado.
 *                                           "salio": true es que su premio salió y la sala ya borró a qué cuenta
 *   POST   /v1/mis-premios                 JSON {"google"}, {"pase"} o {"sesion"}: los premios que esperan a esa persona, y a nadie más. Contesta 200
 *                                           {"premios":[{"sala","empresa","hasta","falta"?}],"pase"?}: "falta" en "codigo" es que ya dejó su cuenta y nadie
 *                                           escribió su código. Con "google" suma "pase", que vale 30 días y sirve solo para volver a preguntar
 *                                           esto (`pase-de-la-persona.ts`). Con PREMIO_DE_LA_PERSONA apagada, y sin ningún premio esperando a nadie, 503 apagada
 *   POST   /v1/sala/<id>/campana/quitar    Authorization: Bearer <token> JSON {"n","motivo"} → 204
 *   GET    /v1/sala/<id>/campana/quitadas  Authorization: Bearer <token>, contesta 200 {"quitadas":[{"cuenta","motivo","n"?,"d"?}]}, la
 *                                           última arriba. "d" es su nombre cifrado. Cache-Control: no-store
 *   POST   /v1/sala/<id>/campana/volver    Authorization: Bearer <token> JSON {"cuenta"}: contesta 204 y esa persona se puede anotar de
 *                                           nuevo desde su celular. Con la lista cerrada 409 cerrada, sin lugar 429 llena (sigue
 *                                           quitada), y 404 no-esta si no se la quitó
 *   POST   /v1/sala/<id>/campana/avisar    Authorization: Bearer <token> JSON {"cuenta"} → 204
 *   POST   /v1/sala/<id>/campana/alta      JSON {"token","d","llave","p"?} → 201 {"cuenta"} o 200 {"cuenta","ya"}
 *   POST   /v1/sala/<id>/campana/alta      JSON {"google","d","llave","p"?,"perfil"?}: contesta 201 {"anotada":true} o 200 {"anotada":true,"ya":true}
 *                                           (solo en una campaña de personas, con "identidad": "persona" en su texto firmado: "google" es el
 *                                           token de identidad que entrega el botón de Google, que la sala verifica sola, sin preguntarle al
 *                                           proveedor de cuentas. La respuesta no lleva la línea de la persona ni nada que la identifique.
 *                                           "perfil" en true es el permiso del celular para guardar el perfil, y vale solo con PERFILES
 *                                           prendida: cualquier otro valor se ignora y la respuesta es la misma con él o sin él.
 *                                           Con la lista cerrada no se anota a nadie, pero quien ya estaba vuelve a entrar desde otro celular y ve lo suyo.
 *                                           En una campaña de cuentas, o en una sala que no existe, un pedido con "google" y sin "token" es un 400 forma, como siempre)
 *   POST   /v1/sala/<id>/personaje         JSON {"llave","p"?,"cuenta"?}, solo desde el sitio: el celular que se anotó a una campaña elige cómo se dibuja su
 *                                           personaje, con un código que la sala comprueba (personaje.ts), y contesta 204. Vacío, vuelve al de su
 *                                           nombre. Sin "p" solo mira, y contesta 200 {"p","d"} con su nombre cifrado. Si esa persona entró después en otro celular, acá no elige: con "?con=mira", que
 *                                           es como lo pide una página que lo entiende, suma "mira" en true, y sin eso es un 404 no-esta. "cuenta" es obligatoria en una campaña de cuentas y no va en las demás. Desde que se cierra la lista, 409 fase. En una sala que no es de una campaña, 404
 *   GET    /v1/sala/<id>/campana/personajes Authorization: Bearer <token>, contesta 200 {"personajes":[[linea,p]]}, solo los elegidos
 *   POST   /v1/sala/<id>/campana/yo        JSON {"cuenta","llave"} → 200 {"fase","total","cierraMs","anotada"} más "sorteo" y "ronda" con la lista sellada o sorteada
 *   POST   /v1/sala/<id>/campana/yo        JSON {"llave"}: lo mismo, para una campaña de personas. El celular no tiene cuenta que mandar y la
 *                                           sala busca su fila por la llave. A quien ganó le suma "codigo" y, donde el código abre el premio,
 *                                           "visto": si quien organiza ya lo escribió. En una campaña de cuentas, o en una sala que no existe, es un 400 forma, como siempre
 *                                           Las dos suman "volvio" si quien se anotó con esa llave se quitó, la dejaron volver y todavía no se anotó de nuevo (volver.ts).
 *                                           La de personas dice "tarde" en lugar de "volvio" si la lista ya cerró, y suma "mira" si esa persona entró después en otro
 *                                           celular: ahí "quitada" no dice el motivo. Con el sorteo hecho, ese celular sabe cómo le fue solo si pregunta con
 *                                           "?con=mira", que es como lo pide una página que lo entiende
 *
 *   GET    /v1/personas/estado             contesta 200 {"prendido","cliente"}: si las campañas de personas están prendidas y con qué identificador de
 *                                           Google (público). Sirve para comprobar antes de un evento que es el mismo que el del sitio.
 *                                           Con la activación configurada suma "evento": {"precio","personas"}, lo que cuesta un sorteo de
 *                                           empresa en stroops y hasta cuántas personas: el panel lo compara con su cuenta antes de cobrar.
 *
 * Las campañas de personas (anotarse sin billetera) nacen apagadas: hacen falta la variable DIFERIDA en "1" y un GOOGLE_CLIENT_ID.
 * Sin ellas, crear una campaña con "identidad": "persona" da 503 {"error":"personas-apagadas"} y el alta de una ya creada da lo
 * mismo. Todo lo demás de una campaña en curso sigue andando, para poder terminarla: la consulta propia del celular (solo lee),
 * quitar, cerrar, sellar, guardar el resultado y avisar. La lista que se sella lleva una línea de persona por fila donde una campaña
 * de cuentas lleva una cuenta, y quitar, cerrar, sellar y el resultado andan igual. El aviso por correo a quien gana no se manda en
 * esas campañas: la línea no dice a quién escribir y la sala de la campaña no guarda ningún dato que lo diga.
 *
 * El perfil de quien se anota con Google también nace apagado. Con la variable PERFILES en "1" y las campañas de personas
 * prendidas, y solo si el pedido del alta trae "perfil" en true, el objeto de cupos guarda de esa persona el identificador de su
 * cuenta de Google, el correo, el nombre y la dirección de la foto, con la primera y la última vez que se anotó (`perfiles.ts`).
 * Ese objeto no se borra con las salas, así que el perfil dura más que la sala. Ninguna ruta lista ni borra perfiles, y nada
 * de un perfil va a un registro. Se leen solo para saber de quién es un premio (el párrafo que sigue). Con PERFILES apagada no se guarda nada del token. Una campaña de cuentas
 * nunca guarda un perfil. El estado público de una campaña de personas dice `"perfil": true` solo con la sala prendida: así el
 * celular muestra que se guarda y manda el permiso únicamente cuando es verdad. Apagada, ese campo no existe. Una campaña de
 * personas cuyas bases firmadas dicen que Tinkazo no guarda el correo (las armadas antes de que existiera el perfil) se porta
 * como con PERFILES apagada: su estado no trae el campo y su alta no guarda, pida lo que pida el celular.
 *
 * El premio de la persona, con PREMIO_DE_LA_PERSONA en "1", en una campaña de personas que guarda perfil y donde el código abre el
 * premio (`premio-siete-dias.ts` y `premios-de-personas.ts`). Al guardar el resultado, el objeto de cupos busca de qué perfil es cada
 * línea ganadora y anota cuatro cosas: la sala, el puesto, el perfil y hasta cuándo espera, siete días desde el sorteo. De quien no ganó
 * no se anota nada. A las 24 horas la sala borra la lista, los nombres, las llaves y el comprobante, y se queda solo con lo que hace
 * falta para comprobar el código, abrir la fila y mandar cada premio que falta. Eso se borra apenas la red muestra el último pago, o a los
 * siete días. Lo único que sale de un perfil es su correo con el medio tapado, y solo hacia un celular donde quien ganó se anotó o volvió a entrar.
 *
 * Un Durable Object por sala, con SQLite: guarda los nombres CIFRADOS (la clave
 * viaja en el fragmento del QR y nunca llega acá), sus huellas HMAC para no
 * repetirlos, la huella SHA-256 de la llave de cada celular para permitir solo
 * una alta y hasta cinco correcciones, la huella SHA-256 del token y la hora de
 * creación. Una corrección borra la fila vieja y la nueva recuerda en `r` los
 * números que reemplaza, para que la pantalla los quite también al consultar.
 * Una alarma al vencer su vida borra todo (10 h, o 24 h en una campaña), menos lo justo de los premios que esperan a su persona, que se
 * va a los siete días o antes. No guarda nombres en claro, la
 * llave del celular, ni direcciones IP, ni navegador, ni hora por persona (para
 * contar las salas que arma cada dirección guarda, a lo sumo una hora, una huella
 * con sal que no se devuelve a la dirección; para el tope de altas de equipos
 * por conexión, cada sala guarda una huella con una sal suya, que queda hasta
 * que se borra la sala (las ventanas de 10 minutos que ya pasaron se limpian con
 * cada envío), y de la llave del celular que anotó cada equipo guarda solo su
 * huella SHA-256). Los topes viven en el objeto, que es donde son exactos. El perfil de más arriba es aparte: no vive en la
 * sala sino en el objeto de cupos, lleva en claro el correo, el nombre y la foto con dos horas por persona, y solo se guarda con
 * PERFILES prendida.
 *
 * El WebSocket hacia la pantalla usa la API de hibernación: un socket quieto
 * no cobra tiempo. Si se corta, la pantalla reconecta y consulta cada 3 s.
 */
import { DurableObject } from "cloudflare:workers";
import { conSeguridad, rastroDe } from "../../cabeceras";
import {
  ES_ID,
  ES_TOKEN,
  MAX_CUERPO_CONFIG,
  MAX_CUERPO_EQUIPO,
  MAX_CUERPO_RONDA,
  MAX_CUERPO_NOMBRE,
  MAX_EQUIPOS,
  MAX_NOMBRES,
  MAX_SOCKETS,
  EQUIPOS_POR_MINUTO,
  NOMBRES_POR_MINUTO,
  PRESENTARSE_MS,
  SALAS_POR_DIA,
  SALAS_POR_IP_POR_HORA,
  SITIO,
  VIDA_MS,
  VentanaPorMinuto,
  diaUtc,
  equipoCifradoValido,
  esCuentaPendiente,
  esCuentaValida,
  esEstadoEquipo,
  grupoDeIp,
  horaUtc,
  intentarAlta,
  iguales,
  origenPermitido,
  validarConfigEquipos,
  validarRondaDeSala,
} from "./logica";
import type { EstadoDeLista, RondaDeSala } from "./logica";
import type { AltasPorHora, ConfigEquipos, EstadoEquipo } from "./logica";
import { paginaCelular } from "./pagina";
import { ES_LLAVE, anotarEquipo as anotarEnRegistro, crearTablasDeEquipos, equipoDeCuenta, quitarEquipo as quitarDelRegistro, siguienteVersion } from "./registro";
import type { Ejecutar } from "./registro";
import { FORMA_NOMBRES, anotarNombre, crearTablasDeNombres, leerNombres, type NombreDeSala } from "./nombres";
import {
  CAMPANA_POR_MINUTO,
  ES_PASE,
  FichasVerificadas,
  MAX_CUERPO_ALTA,
  MAX_CUERPO_CAMPANA,
  anotarPersona as anotarEnCampana,
  avisarGanadora as avisarEnCampana,
  cambioValido,
  conPremioEnMano,
  huellaDeLaLista,
  cierreValido,
  campanasPorCuenta,
  campanasPorDia,
  confirmarEventoSql,
  conexionDePersonasApurada,
  contarRechazo,
  contarRechazoDePersona,
  crearTablaDeEventos,
  crearTablasDeCampana,
  devolverVerificacionTardia,
  esFase,
  esMotivoDeSalida,
  finDeVentanaDeRechazos,
  estadoDeCelular as leerEstadoDeCelular,
  ganadorasGuardadas,
  grupoDeConexion,
  guardarResultado as guardarResultadoEnCampana,
  hastaDelPase,
  huellaDeFicha,
  huellaDeLlave,
  huellaDePersona,
  esCampanaDePersonas,
  estadoDeCelularPorLlave,
  eventoYSorteoDelTexto,
  leerCampanaFirmada,
  leerDatosDeLista,
  marcarCorreoConfirmado,
  modoSoloGoogle,
  paseDe,
  paseValido,
  listaLlena,
  paraUnaPaginaDeAntes,
  pasoLaHora,
  prealtaDeCampana,
  quitarPersona as quitarDeCampana,
  quitadasPorMotivo,
  cerrarAvisoPorCorreo,
  reingresoDeCampana,
  reservarAvisosPorCorreo,
  reservarEventoSql,
  salDeCampana,
  salaDelIntentoSql,
  selloPublico,
  sellar as sellarEnCampana,
  soltarEventoSql,
  ventanaDelPase,
  viaPermitida,
  vidaDeCampana,
  volverConLaListaCerrada,
} from "./campana";
import type { CampanaFirmada, EstadoDeCelular, Fase, MotivoDeSalida, ReemplazoDeSala, ReservaDeEvento } from "./campana";
import { activacionesDeCampana, anotarAltaDeCampana } from "./vigilancia-campana";
import { RitmoDePersonajes, borrarPersonaje, filaDelCelular, filaQueMira, guardarPersonaje, miPersonaje, personajeValido, personajesDeLasLineas, type MiPersonaje, type PersonajeDeLinea } from "./personaje";
import { conVuelta, dejarVolver as dejarVolverACampana, personasQuitadas } from "./volver";
import type { PersonaQuitada } from "./volver";
import {
  ES_HUELLA_DE_PAGO,
  ES_VENTANA,
  CLAVE_CODIGO_ABRE,
  abrirConCodigo,
  anotarPremio,
  apartarPremio,
  aplicarLoQueDijo,
  dejarCuenta,
  descartarCuenta,
  elCodigoAbre,
  estaAbierto,
  hastaQueNoEntreNinguno,
  letrasNuevas,
  porComprobar,
  premioDe,
  premioMandado,
  premiosParaElPanel,
  premioQueFallo,
  sigueEnCamino,
  soltarPremio,
} from "./premios";
import type { Comprobado, PagoArmado, PremioGuardado } from "./premios";
import {
  cuantasSeAnotaron,
  dejarLoJusto,
  empezarAEsperar,
  faltaMandarAlguno,
  guardarPuestosConDueno,
  hastaCuando,
  nacerConLaRegla,
  pagoComprobado,
  pagosSinComprobar,
  pendientes,
  premioDeLaPersonaPrendido,
  proximaMirada,
  puestosConDueno,
  quedoLoJusto,
  tieneLaRegla,
} from "./premio-siete-dias";
import type { VariablesDelPremioDeLaPersona } from "./premio-siete-dias";
import {
  buscarDuenos,
  correoTapadoDelPuesto,
  crearTablaDePremiosDePersonas,
  hayPremiosDePersonas,
  perfilesConPremio,
  premiosDeLaPersona,
  puestoDelCorreo,
  soltarPremiosDePersonas,
  soltarVencidos,
} from "./premios-de-personas";
import type { PremioDePersona } from "./premios-de-personas";
import { paseNuevo, perfilDelPase, venceElPase } from "./pase-de-la-persona";
import { leerPagoArmado } from "./pago-armado";
import { mirarElPago } from "./pago-en-la-red";
import type { LoQueSeVio, PagoPorMirar } from "./pago-en-la-red";
import { type VariablesDelPrecioDeEmpresa, avisaAlPortero, decirleAlPortero, porDecir, quedoDicho } from "./aviso-al-portero";
import { leerSorteoEnLaRed } from "./cadena";
import { deQueSorteoEs } from "./comprobante";
import { CABECERA_DE_CACHE, esCacheable, esSinResultado, guardar as guardarEnLaCache, leerGuardada } from "./cache";
import {
  avisarPorCorreo,
  correoDeTomaPrendido,
  correoPrendido,
  datosDeLaCampana,
  enlaceDeRecibir,
  horaDeLaToma,
  llamarAlProveedor,
  marcaDeCorreoPrendida,
  mensajeroDeCloudflare,
  textoDelCorreoDeToma,
  versionDelCorreo,
} from "./correo";
import type { AvisoDeLaSala, EnlaceDeCorreo } from "./correo";
import type { SelloEnLaRed } from "./cadena";
import { crearSalaDeCampana } from "./creacion";
import { llaveDeCampanas, llavePublicaAuto, verificarFirma } from "./firma";
import type { VariablesDeLlaveAuto } from "./firma";
import { type ComoQuedoLaSala, type LoDelSello, MIENTRAS_SE_SELLA_MS, atenderAlPortero } from "./como-quedo";
import { type Propia, type VariablesDeEmpresa, esSesionPropia, propiaDe } from "./quien-organiza";
import { MAX_CUERPO_ACTIVAR, activarCampana, configDeActivar, configDelEvento, costoMaximoAlApartar, costosDeLaSala, formaDeSesionDeTresPartes, seDevolvio } from "./activar";
import type { DepsDeActivar, TopesDeActivar, VariablesDeActivar } from "./activar";
import { apartarLugarDeCampana, lugaresPrendidos } from "./lugar";
import { apartarLugar, fueDevuelto, marcarDevuelto, marcarLugarPagado, quedaPorBorrar, sinAbrirDeLaCuenta, soltarLugar, soltarSinPagar, sumaPagada } from "./lugares-sql";
import type { EventoParaElLugar, EventoSinAbrir, RespuestaDelLugar } from "./lugares-sql";
import {
  anotarActivacion,
  anotarBarrido,
  antesDeActivar,
  antesDeCuenta,
  barrerSalasViejas,
  campanaDeLaCuenta,
  campanasDeLaCuenta,
  confirmarToma,
  contarRechazoDeActivar,
  contarRechazoDeCuenta,
  crearTablasDeActivar,
  cupoDeCuenta,
  correoDeLaCampana,
  duenaDelEvento,
  personaQueActivo,
  salaDelEvento,
  empresaDelSello,
  eventoLibre,
  eventoUsado,
  firmaGuardada,
  formaDeLaNota,
  grupoDeActivar,
  guardarCampanaDeCuenta,
  guardarConSuHorario,
  horarioDelEvento,
  leerCorteDeCuentas,
  limpiarVencido,
  marcarEventoSellado,
  motivoDeCorteDescartado,
  pendientesDeBarrido,
  prepararToma,
  reescribirHuellaDeEvento,
  reservarCorreoDeToma,
  tomarNota,
  topeDeCuenta,
} from "./activar-cupos";
import type {
  AntesDeActivar,
  CampanaParaGuardar,
  FichaDeCampana,
  FilaDeLaLista,
  HorarioParaActivar,
  PreparacionDeToma,
  PuertoDeBarrido,
  TipoDeTope,
} from "./activar-cupos";
import {
  MAX_CUERPO_TUS_CAMPANAS,
  leerPedidoDeTus,
  listarCampanas,
  recuperarCampana,
  tusCampanasPrendido,
} from "./tus-campanas";
import type { AvisoDeToma, DepsDeTus, ResumenDeSala } from "./tus-campanas";
import { Pollar, correoQueReconoce, formaDeToken, pollarDe, sesionPruebaElCorreo } from "../../patrocinio/src/pollar";
import { verificarIdentidadDeGoogle } from "./identidad-google";
import type { AzpDelToken } from "./identidad-google";
import { codigosDeEntrega, esLineaDePersona, lineaDePersona } from "./linea-persona";
import { clavePorConexion, clienteDeGoogle, personasPrendido, venceDelToken } from "./personas";
import type { VariablesDePersonas } from "./personas";
import {
  basesDicenQueNoSeGuarda,
  crearTablaDePerfiles,
  guardarPerfil as guardarPerfilEnTabla,
  limpiarPerfil,
  perfilesPrendido,
} from "./perfiles";
import type { DatosDePerfil, PerfilLimpio, VariablesDePerfiles } from "./perfiles";
import deployments from "../../../src/stellar/deployments.json";

export interface Env extends VariablesDeActivar, VariablesDeLlaveAuto, VariablesDePersonas, VariablesDePerfiles, VariablesDelPremioDeLaPersona, VariablesDelPrecioDeEmpresa, VariablesDeEmpresa {
  SALA: DurableObjectNamespace<Sala>;
  /**
   * Un solo objeto, "cupos": cuenta las salas nuevas por dirección y por día. Como no se borra con las salas, también lleva la
   * tabla de perfiles (`perfiles.ts`) y la de los premios que esperan a su dueña (`premios-de-personas.ts`).
   */
  CUPOS: DurableObjectNamespace<Cupos>;
  /** Solo para probar la alarma en local: `wrangler dev --var VIDA_PRUEBA_MS:3000`. En producción no existe. */
  VIDA_PRUEBA_MS?: string;
  /**
   * Solo en un Worker local, con VIDA_PRUEBA_MS puesta: otra llave pública de campañas, para probar sin la de verdad.
   * Vale únicamente para pedidos que llegan a localhost o a 127.0.0.1: en un Worker desplegado se ignora (ver `llaveDeCampanas`).
   */
  LLAVE_CAMPANAS_PRUEBA?: string;
  /** La misma llave secreta del portero de la red principal. Se carga con `wrangler secret put`, nunca en el archivo. */
  POLLAR_SECRETO?: string;
  /** El id público de la app del proveedor de cuentas en la red principal. */
  POLLAR_APP_ID?: string;
  /** En "0" se apaga la exigencia del pase, solo como salida de emergencia el día del evento. */
  PASE?: string;
  /**
   * Solo entra quien el proveedor dice que es de Google, sin importar mayúsculas ni espacios alrededor. El valor "suave" es
   * un interruptor de emergencia: también deja entrar (y cuenta aparte) a quien el proveedor no dice por dónde entró.
   * Cualquier otro valor es estricto.
   */
  SOLO_GOOGLE?: string;
  /** Los RPC de la red principal, separados por comas. Se prueban en ese orden. */
  RPC_MAINNET?: string;
  /** El enlace de envío de correo de Cloudflare (`[[send_email]]`). Sin él, no se manda nada y nada falla. */
  CORREO?: EnlaceDeCorreo;
  /** La dirección del dominio habilitado desde la que se manda. Sin ella, no se manda nada. */
  CORREO_DE?: string;
  /** El interruptor: solo con "1" la sala le avisa por correo a quien gana. Por defecto "0". */
  CORREO_GANADORAS?: string;
  /** Las rutas de Tus campañas (listar y usar en esta compu): solo con "1" atienden. Cambiarla es publicar otra vez. */
  TUS_CAMPANAS?: string;
  /** El aviso por correo de cada toma de una campaña: solo con "1" (y con el correo prendido). Nace apagado. */
  CORREO_TOMA?: string;
  /** La versión del correo a quien gana que se manda a todas: solo "2" elige la B. Cualquier otro valor es la A. */
  CORREO_VERSION?: string;
  /** La marca de correo confirmado que manda el celular: solo con "1" la sala la acepta. Nace apagada. */
  CORREO_MARCA?: string;
  /**
   * Quien ganó un premio en dólares deja su cuenta en la sala (`premios.ts`): solo con "1" atiende esa ruta. Nace apagada. Leer y mover
   * los premios no depende de esto: los de una campaña en curso se terminan igual.
   */
  CUENTA_DEL_PREMIO?: string;
  /** Cuántos eventos nuevos abren su sala por día entre todos, en cifras. Sin ella, o mal escrita, 20 (`campanasPorDia`). */
  CAMPANAS_POR_DIA?: string;
  /** De esos, cuántos puede abrir una misma cuenta, en cifras. Sin ella, o mal escrita, 10 (`campanasPorCuenta`). */
  CAMPANAS_POR_CUENTA_DIA?: string;
  /**
   * En una campaña de personas con premios en dólares, el código que muestra quien ganó abre su premio (`premios.ts`): solo con "1", y si
   * el sitio que crea la sala lo pide, y donde quien ganó puede volver a entrar con su Google (`PREMIO_DE_LA_PERSONA` y `PERFILES`). Se
   * decide al crearla. Es también el freno: apagarla, o apagar la otra, deja terminar como siempre a las que ya nacieron así.
   */
  CODIGO_ABRE?: string;
}

/**
 * Solo códigos fijos del proveedor: nunca una sesión, un id, un nombre, un correo ni una cuenta. Lo que se escribe acá queda guardado
 * hasta 7 días (`[observability]` en `wrangler.toml`). Los `error-` salen como error, como en el portero y el vigilante.
 */
function registrar(evento: string, datos: Record<string, string | number | boolean> = {}): void {
  (evento.startsWith("error-") ? console.error : console.log)(JSON.stringify({ evento, datos }));
}

let pollar: Pollar | null | undefined;
/** Uno por aislamiento: su memoria de 60 segundos sirve para los reintentos del mismo celular. */
function pollarDeLaSala(env: Env): Pollar | null {
  if (pollar === undefined) {
    pollar = pollarDe({
      secreto: env.POLLAR_SECRETO,
      appId: env.POLLAR_APP_ID ?? null,
      fetch: (u, i) => fetch(u, i),
      registrar,
    });
  }
  return pollar;
}

const ALFABETO = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";

/** Un id de 8 caracteres de base 62, sin sesgo: se descartan los bytes de 248 en adelante. */
function nuevoId(): string {
  let id = "";
  while (id.length < 8) {
    for (const b of crypto.getRandomValues(new Uint8Array(16))) {
      if (b < 248 && id.length < 8) id += ALFABETO[b % 62];
    }
  }
  return id;
}

function base64url(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function sha256Hex(texto: string): Promise<string> {
  const h = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(texto)));
  return Array.from(h, (b) => b.toString(16).padStart(2, "0")).join("");
}

function cors(origen: string | null, metodos: string): Record<string, string> {
  return {
    "Access-Control-Allow-Origin": origenPermitido(origen) && origen ? origen : SITIO,
    "Access-Control-Allow-Methods": metodos,
    "Access-Control-Allow-Headers": "Authorization, Content-Type",
    // Sin esto el navegador, desde otro origen, no deja leer cuánto esperar (el celular esperaría siempre lo fijo) ni la hora
    // de la sala (`Date`), que el sitio usa como respaldo de su reloj.
    "Access-Control-Expose-Headers": "Retry-After, Date",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
}

function json(cuerpo: unknown, estado: number, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(cuerpo), {
    status: estado,
    headers: { "Content-Type": "application/json; charset=utf-8", "X-Content-Type-Options": "nosniff", "Cache-Control": "no-store", ...extra },
  });
}

/* ------------------------------------------------------------------ los cupos */

type Permiso = { ok: true } | { ok: false; motivo: "cupo-ip" | "cupo-dia" };

/**
 * Cuántas salas se crean: 30 por dirección y por hora y 400 por día en total,
 * las dos cuentas en el SQLite de este objeto, para que dormirse o reiniciarse
 * no las ponga en cero (una cuenta en memoria dejaba a un script pedir otras 30
 * salas cada vez que el objeto se dormía, hasta agotar el día).
 *
 * La dirección no se guarda: el grupo es una huella SHA-256 de la dirección más
 * una sal al azar de esa hora, cortada a 16 caracteres. La sal y las altas de
 * las horas que pasaron se borran en cada alta nueva, así que a lo sumo una
 * hora queda una huella que no se puede devolver a una dirección. Es un objeto
 * aparte para que el tope del día sea uno solo.
 *
 * Sobre el binding de límite de pedidos de Cloudflare (`[[ratelimits]]`): solo
 * admite ventanas de 10 o 60 segundos y sus conteos son aproximados, por
 * ubicación. No puede decir 30 por hora ni 400 por día, así que no se usa
 * para esto; los topes exactos viven acá y en cada sala.
 */
export class Cupos extends DurableObject<Env> {
  private readonly sql: Ejecutar = (consulta, ...parametros) => this.ctx.storage.sql.exec(consulta, ...parametros).toArray() as never;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.storage.sql.exec("CREATE TABLE IF NOT EXISTS cuotas (dia TEXT PRIMARY KEY, n INTEGER NOT NULL)");
    ctx.storage.sql.exec("CREATE TABLE IF NOT EXISTS altas (grupo TEXT NOT NULL, hora INTEGER NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (grupo, hora))");
    ctx.storage.sql.exec("CREATE TABLE IF NOT EXISTS sal (hora INTEGER PRIMARY KEY, v TEXT NOT NULL)");
    // La sal del día para las huellas de las cuentas que activan campañas, y los topes de la activación (`activar-cupos.ts`).
    ctx.storage.sql.exec("CREATE TABLE IF NOT EXISTS sal_dia (dia TEXT PRIMARY KEY, v TEXT NOT NULL)");
    // La tabla de eventos (con sus columnas nuevas) y las de Tus campañas nacen con el objeto, no la primera vez que alguien las usa.
    crearTablaDeEventos(this.sql);
    // El corte queda solo como dato histórico del cambio: la hora del despliegue si se pasó, y si no, este primer despertar.
    // La activación no lo lee para decidir qué campañas abre.
    const ahora = Date.now();
    const descartado = motivoDeCorteDescartado(env.CORTE_CUENTAS_MS, ahora);
    // Un valor mal escrito se descarta y el dato histórico pasa a ser el primer despertar. El aviso es solo informativo.
    if (descartado !== null) registrar("corte-cuentas-descartado", { motivo: descartado });
    crearTablasDeActivar(this.sql, ahora, leerCorteDeCuentas(env.CORTE_CUENTAS_MS, ahora));
    // Los perfiles de quienes se anotan con Google en una campaña de personas (`perfiles.ts`). La tabla nace vacía y así queda
    // mientras el interruptor PERFILES esté apagado.
    crearTablaDePerfiles(this.sql);
    // De quién es cada premio en dólares que todavía no llegó (`premios-de-personas.ts`): unas pocas filas, que duran 7 días como mucho.
    crearTablaDePremiosDePersonas(this.sql);
  }

  /**
   * Busca entre los perfiles de quiénes son esas líneas y anota sus premios. Los perfiles no salen de este objeto: vuelve solo qué puestos
   * tienen dueña y cuántos perfiles se miraron.
   */
  async buscarDuenos(b: { sala: string; sal: string; ganadoras: string[]; desdeMs: number; hastaMs: number }): Promise<{ puestos: number[]; mirados: number }> {
    soltarVencidos(this.sql, Date.now());
    return buscarDuenos(this.sql, b);
  }

  /** Si hay algún premio esperando a alguien. */
  async hayPremios(): Promise<boolean> {
    return hayPremiosDePersonas(this.sql, Date.now());
  }

  /** Los premios de una persona ya verificada, por su perfil, por su correo comprobado o por el pase que se le dio al entrar. */
  async premiosDe(quien: { perfil: string } | { correo: string } | { pase: string }): Promise<PremioDePersona[]> {
    if (!("pase" in quien)) return premiosDeLaPersona(this.sql, quien, Date.now());
    const perfil = await perfilDelPase(this.sql, quien.pase, perfilesConPremio(this.sql, Date.now()), Date.now());
    return perfil === null ? [] : premiosDeLaPersona(this.sql, { perfil }, Date.now());
  }

  /** El pase con que esa persona, ya verificada, vuelve a preguntar por sus premios (`pase-de-la-persona.ts`). */
  async paseNuevo(perfil: string): Promise<string> {
    return paseNuevo(this.sql, perfil, Date.now());
  }

  /** Qué puesto de esa sala es de quien tiene ese correo comprobado, o `null`. */
  async puestoDelCorreo(sala: string, correo: string): Promise<number | null> {
    return puestoDelCorreo(this.sql, sala, correo);
  }

  /** El correo tapado de quien ganó ese puesto. Lo pide solo la sala, y solo para un celular donde esa persona se anotó o volvió a entrar. */
  async correoTapado(sala: string, puesto: number): Promise<string | null> {
    return correoTapadoDelPuesto(this.sql, sala, puesto);
  }

  /** Esos premios ya no esperan a nadie, o ninguno de la sala. */
  async soltarPremios(sala: string): Promise<void> {
    soltarPremiosDePersonas(this.sql, sala);
  }

  /** La sal de esta hora: se inventa la primera vez que se pide. */
  private salDeLaHora(hora: number): string {
    const sql = this.ctx.storage.sql;
    let sal = sql.exec<{ v: string }>("SELECT v FROM sal WHERE hora = ?", hora).toArray()[0]?.v;
    if (!sal) {
      sal = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
      sql.exec("INSERT INTO sal (hora, v) VALUES (?, ?)", hora, sal);
    }
    return sal;
  }

  /** La huella de la dirección en esta hora: la sal se inventa la primera vez que se pide. */
  private async huella(ip: string, hora: number): Promise<string> {
    const sal = this.salDeLaHora(hora);
    const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${grupoDeIp(ip)}|${sal}`));
    return Array.from(new Uint8Array(h).subarray(0, 8), (b) => b.toString(16).padStart(2, "0")).join("");
  }

  /** La huella de una sesión (su token) con la sal de esta hora: sirve para contar repeticiones y no deja el token guardado. */
  private async huellaDeSesion(token: string, hora: number): Promise<string> {
    const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`ficha|${this.salDeLaHora(hora)}|${token}`));
    return Array.from(new Uint8Array(h).subarray(0, 8), (b) => b.toString(16).padStart(2, "0")).join("");
  }

  /** La huella de una cuenta con la sal del día: los topes diarios no guardan la cuenta y se borran al día siguiente. */
  private async huellaDeCuenta(cuenta: string, dia: string): Promise<string> {
    const sql = this.ctx.storage.sql;
    let sal = sql.exec<{ v: string }>("SELECT v FROM sal_dia WHERE dia = ?", dia).toArray()[0]?.v;
    if (!sal) {
      sal = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
      sql.exec("INSERT INTO sal_dia (dia, v) VALUES (?, ?)", dia, sal);
      sql.exec("DELETE FROM sal_dia WHERE dia < ?", dia);
    }
    const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`cuenta|${sal}|${cuenta}`));
    return Array.from(new Uint8Array(h).subarray(0, 12), (b) => b.toString(16).padStart(2, "0")).join("");
  }

  /**
   * Lo que se mira antes de llamar al proveedor de cuentas en una activación: ver `antesDeActivar`. Con `deLugar` la conexión se cuenta
   * aparte, con los mismos topes: apartar un lugar no le gasta los pedidos a quien ya pagó y está activando.
   */
  async activarAntes(ip: string, token: string, deLugar = false): Promise<AntesDeActivar> {
    const ahora = Date.now();
    const hora = horaUtc(ahora);
    return antesDeActivar(this.sql, { grupo: grupoDeActivar(await this.huella(ip, hora), deLugar), ficha: await this.huellaDeSesion(token, hora), ahora });
  }

  /** Una sesión que el proveedor rechazó en una activación. */
  async activarRechazo(ip: string, token: string, deLugar = false): Promise<void> {
    const ahora = Date.now();
    const hora = horaUtc(ahora);
    contarRechazoDeActivar(this.sql, { grupo: grupoDeActivar(await this.huella(ip, hora), deLugar), ficha: await this.huellaDeSesion(token, hora), ahora });
  }

  /**
   * Lo que se mira antes de llamar al proveedor en las rutas de Tus campañas: los rechazos y el ritmo propio de la conexión.
   * Una sesión conocida no suma al ritmo (ver `antesDeCuenta`).
   */
  async cuentaAntes(ip: string, token: string, conocida: boolean): Promise<AntesDeActivar> {
    const ahora = Date.now();
    const hora = horaUtc(ahora);
    return antesDeCuenta(this.sql, { grupo: await this.huella(ip, hora), ficha: await this.huellaDeSesion(token, hora), conocida, ahora });
  }

  /** Una sesión que el proveedor rechazó en las rutas de Tus campañas: la conexión suma aparte de activar (`contarRechazoDeCuenta`). */
  async cuentaRechazo(ip: string, token: string): Promise<void> {
    const ahora = Date.now();
    const hora = horaUtc(ahora);
    contarRechazoDeCuenta(this.sql, { grupo: await this.huella(ip, hora), ficha: await this.huellaDeSesion(token, hora), ahora });
  }

  /** Cuenta un listado o una toma de esta cuenta, ya verificada: 30 listados y 10 tomas cada 10 minutos. */
  async cuentaTope(cuenta: string, tipo: TipoDeTope): Promise<{ ok: true } | { ok: false; esperaS: number }> {
    return topeDeCuenta(this.sql, { tipo, cuenta, ahora: Date.now() });
  }

  /** Si a esta cuenta le cabe activar este evento hoy (5 campañas distintas por día). */
  async activarCuenta(cuenta: string, evento: string): Promise<{ ok: true } | { ok: false; esperaS: number }> {
    const ahora = Date.now();
    const dia = diaUtc(ahora);
    return cupoDeCuenta(this.sql, { cuenta: await this.huellaDeCuenta(cuenta, dia), evento, dia, ahora });
  }

  /** Anota que esta cuenta activó este evento hoy. */
  async activarAnotar(cuenta: string, evento: string): Promise<void> {
    const dia = diaUtc(Date.now());
    anotarActivacion(this.sql, { cuenta: await this.huellaDeCuenta(cuenta, dia), evento, dia });
  }

  /** Si el evento no tiene otra dueña que esta cuenta (ver `eventoLibre`). */
  async eventoLibre(cuenta: string, evento: string): Promise<boolean> {
    return eventoLibre(this.sql, { cuenta, evento, ahora: Date.now() });
  }

  /** Si ese evento de la cuenta ya se selló o tuvo su sala (ver `eventoUsado`). */
  async eventoUsado(cuenta: string, evento: string, horario: HorarioParaActivar | null): Promise<boolean> {
    return eventoUsado(this.sql, { cuenta, evento, horario, ahora: Date.now() });
  }

  /** La dueña del evento, o null si nadie lo tiene. */
  async duenaDelEvento(evento: string): Promise<string | null> {
    return duenaDelEvento(this.sql, evento);
  }

  /** Guarda la campaña de una cuenta para Tus campañas y deja fijas sus horas (ver `guardarConSuHorario`). */
  async guardarCampana(h: HorarioParaActivar, c: Omit<CampanaParaGuardar, "ahora"> | null, otroDia = false): ReturnType<TopesDeActivar["guardarCampana"]> {
    return guardarConSuHorario(this.sql, h, c, Date.now(), otroDia);
  }

  /** La persona que activó ese texto con su cuenta de Tinkazo (`personaQueActivo`). */
  async personaQueActivo(evento: string, texto: string, firma: string): Promise<string | null> {
    return personaQueActivo(this.sql, { evento, texto, firma });
  }

  /** El correo comprobado de esa persona para ese evento y en qué idioma usa el sitio, para avisarle de una toma (`correoDeLaCampana`). */
  async correoDeLaCampana(cuenta: string, evento: string): Promise<{ correo: string; idioma: "es" | "en" } | null> {
    return correoDeLaCampana(this.sql, { cuenta, evento });
  }

  /** La última sala de un evento y si quedó sellado (`como-quedo.ts`). */
  async salaDelEvento(evento: string): Promise<{ sala: string | null; sellado: boolean }> {
    return salaDelEvento(this.sql, { evento, ahora: Date.now() });
  }

  /** Si el evento se puede activar con estas horas (ver `horarioDelEvento`). */
  async activarHorario(h: HorarioParaActivar): Promise<boolean> {
    return horarioDelEvento(this.sql, { ...h, ahora: Date.now() });
  }

  /** La firma que ya tiene esta cuenta para este mismo texto del evento, o null (ver `firmaGuardada`). */
  async activarGuardada(cuenta: string, evento: string, texto: string): Promise<string | null> {
    return firmaGuardada(this.sql, { cuenta, evento, texto });
  }

  /** El primer paso de pasar una campaña a otra compu: dueña, pausa de 60 segundos y generación nueva (ver `prepararToma`). */
  async prepararToma(cuenta: string, evento: string, huellaNueva: string): Promise<PreparacionDeToma> {
    return prepararToma(this.sql, { cuenta, evento, huellaNueva, ahora: Date.now() });
  }

  /** El último paso: el evento guarda la huella del token nuevo si esta generación sigue siendo la última. */
  async confirmarToma(evento: string, gen: number): Promise<boolean> {
    return confirmarToma(this.sql, { evento, gen });
  }

  /** Las campañas de la cuenta para Tus campañas, sin lo que no sale del servidor (ver `campanasDeLaCuenta`). */
  async campanasDeCuenta(cuenta: string): Promise<FilaDeLaLista[]> {
    return campanasDeLaCuenta(this.sql, { cuenta, ahora: Date.now() });
  }

  /** La campaña de la cuenta con este evento, o null si no la tiene o la dueña del evento es otra (ver `campanaDeLaCuenta`). */
  async campanaDeCuenta(cuenta: string, evento: string): Promise<FichaDeCampana | null> {
    return campanaDeLaCuenta(this.sql, { cuenta, evento, ahora: Date.now() });
  }

  /** Cambia la huella del token de la sala muerta de un evento, para que su dueña la reemplace con el mismo archivo. */
  async reescribirHuella(evento: string, sala: string, huella: string): Promise<boolean> {
    return reescribirHuellaDeEvento(this.sql, { evento, sala, huella });
  }

  /** Si toca mandar el aviso por correo de esta toma: uno por campaña cada 10 minutos. */
  async reservarCorreoDeToma(evento: string): Promise<boolean> {
    return reservarCorreoDeToma(this.sql, { evento, ahora: Date.now() });
  }

  /** Anota que el evento se selló: no se reabre ni se reemplaza (ver `marcarEventoSellado`). */
  async marcarSellado(evento: string, sorteoMs: number, sello?: { red: string; sorteo: string }): Promise<void> {
    marcarEventoSellado(this.sql, { evento, sorteoMs, ahora: Date.now(), ...(sello ? { sello } : {}) });
  }

  /** La empresa que cerró ese sorteo con su cuenta de Tinkazo (ver `empresaDelSello`). */
  async empresaDelSello(red: string, sorteo: string): Promise<string | null> {
    return empresaDelSello(this.sql, { red, sorteo, ahora: Date.now() });
  }

  /** Las salas anteriores a la dueña que todavía no se miraron: hasta 10 por pedido. */
  async pendientesDeBarrido(): Promise<{ evento: string; sala: string }[]> {
    return pendientesDeBarrido(this.sql);
  }

  /** Lo que se vio al mirar una sala vieja (ver `anotarBarrido`). */
  async anotarBarrido(evento: string, sala: string, campana: { texto: string; firma: string; sellada?: boolean } | null): Promise<void> {
    anotarBarrido(this.sql, { evento, sala, campana, ahora: Date.now() });
  }

  /** Toma la nota de la comisión para este evento: un pago sirve a un solo evento (ver `tomarNota`). */
  async activarNota(nota: string, evento: string, cuentas?: boolean): Promise<boolean> {
    return tomarNota(this.sql, { nota, evento, ahora: Date.now(), cuentas });
  }

  /** Con qué forma ya se activó este evento con su pago, sin tomar la nota (ver `formaDeLaNota`). */
  async activarFormaDeLaNota(nota: string, evento: string): Promise<"cuentas" | "otra" | null> {
    return formaDeLaNota(this.sql, { nota, evento, ahora: Date.now() });
  }

  async permitir(ip: string): Promise<Permiso> {
    const ahora = Date.now();
    const dia = diaUtc(ahora);
    const sql = this.ctx.storage.sql;
    const hoy = sql.exec<{ n: number }>("SELECT n FROM cuotas WHERE dia = ?", dia).toArray()[0]?.n ?? 0;
    if (hoy >= SALAS_POR_DIA) return { ok: false, motivo: "cupo-dia" };
    const grupo = await this.huella(ip, horaUtc(ahora));
    const altas: AltasPorHora = {
      leer: (g, h) => sql.exec<{ n: number }>("SELECT n FROM altas WHERE grupo = ? AND hora = ?", g, h).toArray()[0]?.n ?? 0,
      sumar: (g, h) => void sql.exec("INSERT INTO altas (grupo, hora, n) VALUES (?, ?, 1) ON CONFLICT(grupo, hora) DO UPDATE SET n = n + 1", g, h),
      olvidarAntes: (h) => {
        sql.exec("DELETE FROM altas WHERE hora < ?", h);
        sql.exec("DELETE FROM sal WHERE hora < ?", h);
      },
    };
    if (!intentarAlta(altas, grupo, ahora, SALAS_POR_IP_POR_HORA)) return { ok: false, motivo: "cupo-ip" };
    sql.exec("INSERT INTO cuotas (dia, n) VALUES (?, 1) ON CONFLICT(dia) DO UPDATE SET n = n + 1", dia);
    if (hoy === 0) sql.exec("DELETE FROM cuotas WHERE dia < ?", diaUtc(ahora - 3 * 86_400_000));
    return { ok: true };
  }

  /**
   * Reserva el evento de una campaña firmada, con su propio cupo fuera de las salas de todos los días. `reemplazo` es la
   * sala que tenía el evento, que quien llama comprobó que ya no existe, con la huella del token de esa sala que presentó:
   * así el evento se vuelve a usar con el mismo archivo, pero solo en manos de quien lo organizaba. `cuenta` es la que nombra
   * el archivo firmado: un evento nuevo gasta también de su tope.
   */
  async reservarCampana(evento: string, reemplazo: ReemplazoDeSala | null, cuenta: string | null = null): Promise<ReservaDeEvento> {
    const { env } = this;
    const topes = { cuenta, porDia: campanasPorDia(env.CAMPANAS_POR_DIA), porCuenta: campanasPorCuenta(env.CAMPANAS_POR_CUENTA_DIA), lugares: lugaresPrendidos(env) };
    return reservarEventoSql(this.sql, evento, Date.now(), reemplazo, topes);
  }

  /** Aparta el lugar de un evento antes de cobrarlo, o dice qué otros días tienen (`apartarLugar`). */
  async apartarLugar(evento: EventoParaElLugar): Promise<RespuestaDelLugar> {
    const lugar = apartarLugar(this.sql, { ...evento, ahora: Date.now(), porDia: campanasPorDia(this.env.CAMPANAS_POR_DIA) });
    await this.programarLimpieza();
    return lugar;
  }

  /** Lo que se guarda de un evento sin abrir se borra a su hora aunque nadie más use la sala: una vuelta por día mientras quede algo. */
  private async programarLimpieza(): Promise<void> {
    if (quedaPorBorrar(this.sql) && (await this.ctx.storage.getAlarm()) === null) await this.ctx.storage.setAlarm(Date.now() + 86_400_000);
  }

  override async alarm(): Promise<void> {
    limpiarVencido(this.sql, Date.now());
    await this.programarLimpieza();
  }

  /** El pago de ese evento ya se vio: su lugar y su texto quedan (`marcarLugarPagado`). */
  async lugarPagado(evento: EventoParaElLugar, suma: string): Promise<void> {
    marcarLugarPagado(this.sql, { ...evento, suma: BigInt(suma), ahora: Date.now() });
    await this.programarLimpieza();
  }

  /** Lo que ya se vio pagado de ese evento desde esa cuenta (`sumaPagada`). */
  async sumaPagada(cuenta: string, evento: string): Promise<string | null> {
    return sumaPagada(this.sql, { cuenta, evento })?.toString() ?? null;
  }

  /** Tinkazo devolvió ese evento: queda anotado y suelta su día (`marcarDevuelto`). */
  async marcarDevuelto(evento: string): Promise<void> {
    marcarDevuelto(this.sql, { evento, ahora: Date.now() });
    await this.programarLimpieza();
  }

  async fueDevuelto(evento: string): Promise<boolean> {
    return fueDevuelto(this.sql, evento);
  }

  /** Quien organiza dejó ese evento sin pagar (`soltarSinPagar`). */
  async soltarSinPagar(cuenta: string, evento: string): Promise<void> {
    soltarSinPagar(this.sql, { cuenta, evento });
  }

  /** Los eventos de la cuenta que se empezaron y no llegaron a abrir (`sinAbrirDeLaCuenta`). */
  async sinAbrir(cuenta: string): Promise<EventoSinAbrir[]> {
    return sinAbrirDeLaCuenta(this.sql, { cuenta, ahora: Date.now() });
  }

  /**
   * Confirma la reserva con el id de la sala ya creada y la huella de su token. Recién entonces cuenta para el cupo del día.
   * La cuenta que nombra el archivo firmado pasa a ser la dueña del evento y su campaña entra a Tus campañas: así también
   * quedan las campañas firmadas a mano y las activadas antes de que existiera la lista.
   */
  async confirmarCampana(evento: string, reserva: string, sala: string, huella: string, c: CampanaFirmada): Promise<boolean> {
    const ahora = Date.now();
    const duena = c.organizadora ?? c.duena ?? null;
    const confirmada = confirmarEventoSql(this.sql, evento, { reserva, sala, huella, ahora, organizadora: duena });
    if (confirmada) soltarLugar(this.sql, evento);
    if (confirmada && duena !== null) {
      const datos = leerDatosDeLista(c.texto);
      if (datos.ok) {
        try {
          guardarCampanaDeCuenta(this.sql, {
            cuenta: duena,
            evento,
            texto: c.texto,
            firma: c.firma,
            empresa: datos.empresa,
            zona: datos.zona,
            abreMs: datos.abreMs,
            cierraMs: datos.cierraMs,
            sorteoMs: datos.sorteoMs,
            ahora,
          });
        } catch {
          // La sala ya existe y su permiso está confirmado: que la lista no la pueda anotar no la tumba. Pasa, por ejemplo, si
          // otra cuenta ya tenía una fila de este evento escrita a mano.
          registrar("lista-sin-fila", { codigo: "conflicto" });
        }
      }
    }
    return confirmada;
  }

  /** La sala confirmada del evento si su token tiene esa huella: el pedido repetido de quien no recibió la respuesta. */
  async salaDelIntento(evento: string, huella: string): Promise<{ sala: string; enMs: number } | null> {
    return salaDelIntentoSql(this.sql, evento, huella);
  }

  /** Deshace la reserva si la sala no llegó a crearse. */
  async soltarCampana(evento: string, reserva: string): Promise<void> {
    soltarEventoSql(this.sql, evento, reserva);
  }

  /**
   * Guarda el perfil, ya limpio, de quien se anotó con Google en una campaña de personas (ver `perfiles.ts`). Vive en este
   * objeto, que es uno solo y no se borra con las salas: por eso el perfil dura más que la sala donde la persona se anotó. Dice
   * si la persona es nueva. `sumar` va en falso cuando la persona ya estaba anotada en esa campaña: se pone al día sin contar
   * otra vez. Ningún método devuelve un perfil: lo único que sale de esa tabla es a quién le toca un premio (`buscarDuenos` y los que
   * siguen), sin decir su correo, y tapado para quien tiene la llave de un celular donde esa persona se anotó o volvió a entrar.
   */
  async guardarPerfil(perfil: PerfilLimpio, sumar = true): Promise<{ nueva: boolean }> {
    soltarVencidos(this.sql, Date.now());
    return guardarPerfilEnTabla(this.sql, perfil, Date.now(), sumar);
  }
}

/* ------------------------------------------------------------------- la sala */

interface Presentacion {
  /** El socket ya mostró el token. */
  ok: boolean;
  /** Cuándo se conectó, para soltar a los que no se presentan. */
  desde: number;
}

/** Lo que el Worker le pide a la sala, por RPC. */
export type Resultado<T = object> =
  | ({ ok: true } & T)
  | {
      ok: false;
      motivo:
        | "no-existe"
        | "token"
        | "sellada"
        | "vieja"
        | "llena"
        | "rapido"
        | "sin-registro"
        | "ajena"
        | "forma"
        | "repetido"
        | "correcciones"
        | "campana"
        | "transicion"
        | "cerrada"
        | "pase"
        | "quitada"
        | "fase"
        | "lista-distinta"
        | "ganadores-distintos"
        | "organizador-distinto"
        | "ronda-pasada"
        | "distinto"
        | "sin-resultado"
        | "no-esta"
        | "no-gano"
        | "no-es-de-personas"
        | "sin-codigos"
        | "personas-apagadas"
        | "cupon"
        | "quitado"
        | "ocupada"
        | "en-camino"
        | "mandado"
        | "de-otro"
        | "cambio"
        | "reloj"
        | "sobre"
        | "falta-codigo"
        | "codigo-no-es"
        | "se-escribe"
        | "sin-dueno"
        | "sellandose";
    }
  | { ok: false; motivo: "otro-correo"; /** El correo con que se anotó quien ganó, tapado, si quien pregunta tiene un celular donde esa persona se anotó o volvió a entrar. */ con?: string }
  | { ok: false; motivo: "cupo-conexion" | "rechazos" | "muchos-cambios" | "muchos-codigos"; esperaS: number; por?: "persona" | "conexion" };

/** Un paso de un premio (`premios.ts`). */
export type PasoDelPremio =
  | ({ que: "apartar"; /** El pago armado, entero. Un panel de antes manda solo su huella. */ sobre?: string } & Omit<PagoArmado, "limite">)
  | { que: "soltar"; tx: string; quien: string }
  | { que: "mandado" | "fallo"; tx: string }
  | { que: "anotar"; pago: { destino: string; tx: string } | null }
  | { que: "descartar"; cuenta: string };

/** Lo más que ocupa un paso de un premio, con el pago armado adentro: uno de verdad no llega a 1.000. */
const MAX_CUERPO_PREMIO = 3_000;
/** Cada cuánto se le pregunta a la red por un mismo premio, como mucho. */
const MIRAR_CADA_MS = 5_000;
/** Con qué se nombra un pago en el registro: alcanza para reconocerlo entre los de una cuenta, y suelto no lleva a ninguna. */
const enElRegistro = (tx: string | undefined): string => tx?.slice(0, 8) ?? "ninguno";

/** Lo que ve de su premio quien ganó: cómo va y su nombre cifrado, sin la huella del pago. */
type PremioDeQuienGano = Omit<PremioGuardado, "tx"> & {
  d?: string;
  /** Donde el código abre el premio y todavía nadie lo escribió: cuál es, y a quién mostrárselo. */
  codigo?: string;
  empresa?: string;
  /** Su premio salió, la red lo mostró y la sala ya borró a qué cuenta fue. */
  salio?: true;
};

/** Un código de entrega bien escrito: cuatro cifras. */
const ES_CODIGO = /^[0-9]{4}$/;

/** Lo que puede traer el pedido de un paso, sin mirar todavía. */
type CuerpoDelPremio = { puesto?: unknown; paso?: unknown; codigo?: unknown; tx?: unknown; destino?: unknown; quien?: unknown; cuenta?: unknown; sobre?: unknown; confirma?: unknown };

/** El paso que trae un pedido, o `null` si no tiene su forma. `comprobar` no es de los que mueven un premio directo: antes mira la red. */
function pasoDelPedido(c: CuerpoDelPremio): PasoDelPremio | { que: "comprobar"; tx: string; confirma: boolean } | null {
  if (c.paso === "descartar") return esCuentaValida(c.cuenta) ? { que: "descartar", cuenta: c.cuenta } : null;
  // Sin la huella, quien organiza no sabe cuál fue el pago: va con el `null` escrito, nunca porque faltó.
  if (c.paso === "anotar" && c.tx === null && c.destino === null) return { que: "anotar", pago: null };
  if (typeof c.tx !== "string" || !ES_HUELLA_DE_PAGO.test(c.tx)) return null;
  if (c.paso === "anotar") return esCuentaValida(c.destino) ? { que: "anotar", pago: { destino: c.destino, tx: c.tx } } : null;
  if (c.paso === "comprobar") return { que: "comprobar", tx: c.tx, confirma: c.confirma === true };
  if (c.paso === "mandado" || c.paso === "fallo") return { que: c.paso, tx: c.tx };
  if (typeof c.quien !== "string" || !ES_VENTANA.test(c.quien)) return null;
  if (c.paso === "soltar") return { que: "soltar", tx: c.tx, quien: c.quien };
  // La cuenta que la ventana tenía a la vista va siempre, también si no vio ninguna.
  if (c.paso !== "apartar" || !esCuentaValida(c.destino) || !(c.cuenta === null || esCuentaValida(c.cuenta))) return null;
  if (c.sobre !== undefined && typeof c.sobre !== "string") return null;
  return { que: "apartar", tx: c.tx, destino: c.destino, quien: c.quien, cuenta: c.cuenta, ...(c.sobre === undefined ? {} : { sobre: c.sobre }) };
}

export class Sala extends DurableObject<Env> {
  private porMinuto = new VentanaPorMinuto(NOMBRES_POR_MINUTO);
  /** Las altas de equipos, aparte de los nombres: unos no pueden dejar afuera a los otros (`EQUIPOS_POR_MINUTO`). */
  private equiposPorMinuto = new VentanaPorMinuto(EQUIPOS_POR_MINUTO);
  /** Las personas verificadas de una campaña tienen su propio ritmo, independiente de los otros registros. */
  private campanaPorMinuto = new VentanaPorMinuto(CAMPANA_POR_MINUTO);
  /** Los cambios de personaje, celular por celular (personaje.ts). */
  private ritmoDePersonajes = new RitmoDePersonajes();
  /** Las fichas que el proveedor dio por buenas hace menos de un minuto: evita llamarlo de nuevo por la misma. Solo en memoria. */
  private fichasVerificadas = new FichasVerificadas();
  /**
   * La última pregunta a la red por cada premio en camino: por qué pago, cuándo (`MIRAR_CADA_MS`) y qué se vio, o `null` si no volvió.
   * Solo en memoria: dormirse tarda más que eso.
   */
  private premiosMirados = new Map<string, { tx: string; cuando: number; vio: LoQueSeVio | null }>();
  private readonly sql: Ejecutar = (consulta, ...parametros) => this.ctx.storage.sql.exec(consulta, ...parametros).toArray() as never;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    // Un ping de la pantalla se contesta solo, sin despertar al objeto: un socket quieto no cobra.
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
  }

  /**
   * Las tablas nacen al crear la sala, nunca al despertar: cualquiera puede pedir un id al azar, y crearlas
   * ahí dejaría un objeto vacío por cada pedido, sin alarma que lo borre. `deleteAll()` se las lleva también.
   */
  private crearTablas(): void {
    this.ctx.storage.sql.exec("CREATE TABLE IF NOT EXISTS sala (k TEXT PRIMARY KEY, v TEXT NOT NULL)");
    crearTablasDeNombres(this.sql);
    this.crearTablaDeEquipos();
  }

  /**
   * Los equipos: la cuenta va en claro (es pública y es lo que identifica al equipo); el nombre y los integrantes, cifrados.
   * `v` sube con cada cambio, para que la pantalla que consulta pida solo lo que cambió. Las salas que ya existían antes
   * de esto la crean la primera vez que se las configura. Las tablas y las reglas del alta viven en `registro.ts`.
   */
  private crearTablaDeEquipos(): void {
    crearTablasDeEquipos(this.sql);
  }

  /** Sin tablas no hay sala: nunca se creó, o ya se cerró. */
  private dato(k: string): string | null {
    try {
      return this.ctx.storage.sql.exec<{ v: string }>("SELECT v FROM sala WHERE k = ?", k).toArray()[0]?.v ?? null;
    } catch {
      return null;
    }
  }

  /**
   * Si el token es el de la sala. La huella se lee DESPUÉS de esperar el SHA-256 y se compara en el mismo tramo sin esperas:
   * un pedido que esperaba con el token viejo mientras otra compu tomaba la campaña ya no pasa, porque mira la huella de
   * después de la toma.
   */
  private async tokenValido(token: string): Promise<boolean> {
    if (!ES_TOKEN.test(token)) return false;
    const calculada = await sha256Hex(token);
    const huella = this.dato("huella");
    return !!huella && iguales(huella, calculada);
  }

  private esCampana(): boolean {
    return this.dato("campana") !== null;
  }

  /** Si es una campaña de personas (anotarse sin billetera). Una sala sin la clave es de cuentas. */
  private esDePersonas(): boolean {
    // Nunca cambia en la vida de la sala: se lee una vez (la creación y el borrado la sueltan) y no en cada lectura del estado.
    if (this.personasRecordado === null) this.personasRecordado = esCampanaDePersonas(this.sql);
    return this.personasRecordado;
  }
  private personasRecordado: boolean | null = null;

  /**
   * Si esta campaña guarda el perfil de quien se anota con Google. Hacen falta las tres cosas: que sea de personas, que la sala
   * tenga los perfiles prendidos y que sus bases firmadas no digan que Tinkazo no guarda el correo, como dicen las de una campaña
   * armada antes de que existiera el perfil (`basesDicenQueNoSeGuarda`). Es el único lugar donde se decide por campaña: el
   * estado público y el alta preguntan acá, así la pantalla y el guardado no pueden decir cosas distintas.
   */
  private guardaPerfil(): boolean {
    if (!this.esDePersonas() || !perfilesPrendido(this.env)) return false;
    // El texto firmado nunca cambia en la vida de la sala: se lee una vez (la creación y el borrado lo sueltan).
    if (this.basesSinPerfilRecordado === null) this.basesSinPerfilRecordado = basesDicenQueNoSeGuarda(this.dato("campana") ?? "");
    return !this.basesSinPerfilRecordado;
  }
  private basesSinPerfilRecordado: boolean | null = null;

  /**
   * Si en esta sala el premio es de la persona (`premio-siete-dias.ts`): nació con la regla y la variable sigue prendida. Apagarla deja
   * todo como antes, también en las que ya nacieron, salvo en la que ya se quedó solo con sus premios: esa los guarda hasta su plazo.
   */
  private esperaASuDuena(): boolean {
    return tieneLaRegla(this.sql) && (premioDeLaPersonaPrendido(this.env) || quedoLoJusto(this.sql));
  }

  /**
   * Si en esta sala el código de quien ganó abre su premio, ahora: nació con la regla y las dos variables siguen prendidas. Donde quien ganó
   * no puede volver a entrar con su Google el código no abre nada: perder el celular sería perder el premio.
   */
  private codigoAbre(): boolean {
    return this.env.CODIGO_ABRE === "1" && premioDeLaPersonaPrendido(this.env) && this.esperaASuDuena() && elCodigoAbre(this.sql);
  }
  private cupos() {
    return this.env.CUPOS.get(this.env.CUPOS.idFromName("cupos"));
  }

  /** La red queda dentro del texto firmado: no la puede cambiar un pedido posterior. */
  private red(): "mainnet" | "testnet" | null {
    const texto = this.dato("campana");
    if (texto === null) return null;
    try {
      const datos: unknown = JSON.parse(texto);
      if (!datos || typeof datos !== "object") return null;
      const red = (datos as Record<string, unknown>).red;
      return red === "mainnet" || red === "testnet" ? red : null;
    } catch {
      return null;
    }
  }

  /** Crea la sala. Una sola vez: un id ya usado devuelve false. */
  async crear(huella: string, vida: number = VIDA_MS): Promise<boolean> {
    if (this.dato("huella")) return false;
    const ahora = Date.now();
    this.crearTablas();
    this.ctx.storage.sql.exec("INSERT INTO sala (k, v) VALUES ('huella', ?), ('creada', ?), ('forma', ?)", huella, String(ahora), FORMA_NOMBRES);
    await this.ctx.storage.setAlarm(ahora + vida);
    return true;
  }

  /**
   * Crea una sala de campaña con el texto que ya pasó la firma, una sola vez por id. `pideCodigo`: el sitio que la crea sabe abrir cada
   * premio con el código de quien ganó.
   */
  async crearCampana(huella: string, c: CampanaFirmada, vida: number, pideCodigo = false): Promise<boolean> {
    if (this.dato("huella")) return false;
    const ahora = Date.now();
    this.crearTablas();
    crearTablasDeCampana(this.sql);
    const secreto = Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) => b.toString(16).padStart(2, "0")).join("");
    this.ctx.storage.sql.exec(
      "INSERT INTO sala (k, v) VALUES ('huella', ?), ('creada', ?), ('forma', 'campana'), " +
        "('campana', ?), ('firma', ?), ('evento', ?), ('fase', 'lista'), ('pase', ?), ('cierra', ?), ('sorteo', ?)",
      huella,
      String(ahora),
      c.texto,
      c.firma,
      c.evento,
      secreto,
      String(c.cierraMs),
      String(c.sorteoMs),
    );
    // Lo firmado que el sello de la red tiene que cumplir: cuántos premios y, si la campaña la nombra, quién sella.
    this.ctx.storage.sql.exec("INSERT INTO sala (k, v) VALUES ('premios', ?)", String(c.premios));
    if (c.organizadora !== null) {
      this.ctx.storage.sql.exec("INSERT INTO sala (k, v) VALUES ('organizadora', ?)", c.organizadora);
    }
    // De una empresa con su cuenta de Tinkazo: el texto no nombra a nadie y la dueña la sabe solo la sala. Nunca sale de acá.
    if (c.organizadora === null && c.duena !== undefined) this.ctx.storage.sql.exec("INSERT INTO sala (k, v) VALUES ('duena', ?)", c.duena);
    // Solo una campaña de personas deja esta clave: las demás quedan exactamente como siempre.
    if (c.identidad === "persona") {
      this.ctx.storage.sql.exec("INSERT INTO sala (k, v) VALUES ('identidad', 'persona')");
    }
    // Hasta cuántas personas se anotan, solo si el texto firmado lo dice: el alta lo hace cumplir (`aforoDeLaSala`).
    if (c.aforo !== undefined) {
      this.ctx.storage.sql.exec("INSERT INTO sala (k, v) VALUES ('aforo', ?)", String(c.aforo));
    }
    this.personasRecordado = null;
    this.basesSinPerfilRecordado = null;
    // El código abre el premio y el premio es de la persona, las dos cosas o ninguna: sin poder volver a entrar, quien pierde el celular
    // pierde el código. Solo con dólares por mandar (un premio en mano lleva todos los montos en "0") y solo si esta campaña guarda con qué
    // cuenta de Google se anotó cada una. Unas bases que dicen que el correo no se guarda dejan el camino de antes.
    const conDolares = c.identidad === "persona" && datosDeLaCampana(c.texto).premios.some((monto) => monto !== "0");
    if (pideCodigo && this.env.CODIGO_ABRE === "1" && conDolares && premioDeLaPersonaPrendido(this.env) && this.guardaPerfil()) {
      this.ctx.storage.sql.exec("INSERT INTO sala (k, v) VALUES (?, '1')", CLAVE_CODIGO_ABRE);
      nacerConLaRegla(this.sql, vida);
    }
    await this.ctx.storage.setAlarm(ahora + vida);
    return true;
  }

  /** Si la sala existe. Una sala cerrada, vencida o que nunca se creó no tiene nada guardado. */
  async viva(): Promise<boolean> {
    return this.dato("huella") !== null;
  }

  /**
   * Lo que Tus campañas necesita de la sala: si vive y, de ser así, su fase, cuántas personas hay y la cuenta que nombra su
   * texto firmado. Barato (dos lecturas y un conteo) y de solo lectura. Lo pide el Worker, que decide qué le muestra a cada
   * cuenta: nunca devuelve el texto, la firma, el id ni el token.
   */
  async resumenDeCampana(): Promise<ResumenDeSala> {
    if (!this.dato("huella") || !this.esCampana()) return { viva: false };
    const fase = this.dato("fase");
    if (!esFase(fase)) return { viva: false };
    const total = cuantasSeAnotaron(this.sql);
    return { viva: true, fase, total, organizadora: this.dato("organizadora") ?? this.dato("duena") };
  }

  /** La persona dueña, si se activó con su cuenta de Tinkazo. La pide solo el Worker. */
  async personaDuena(): Promise<string | null> {
    return this.dato("duena");
  }

  /** La persona dueña y su evento, para quien trae el token de la sala: con eso se le pregunta al portero si puede cerrar. */
  async paraPreguntarSiCierra(token: string): Promise<Resultado<{ persona: string; evento: string }>> {
    const persona = this.dato("duena");
    const evento = eventoYSorteoDelTexto(this.dato("campana"))?.evento;
    if (!this.esCampana() || persona === null || !evento) return { ok: false, motivo: "no-existe" };
    return (await this.tokenValido(token)) ? { ok: true, persona, evento } : { ok: false, motivo: "token" };
  }

  /** Las cuentas con que la persona dueña puede cerrar la lista, como las dice el portero. */
  async ponerCuentasDeLaDuena(cuentas: string[]): Promise<void> {
    if (this.dato("duena") === null) return;
    this.sql("INSERT INTO sala (k, v) VALUES ('duena_cuentas', ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v", JSON.stringify(cuentas));
  }

  /** Cómo quedó, para el portero (`como-quedo.ts`). Con la lista cerrada anota que está por sellarse: por un rato no se vuelve a abrir. */
  async comoQuedo(): Promise<ComoQuedoLaSala> {
    const fase = this.dato("huella") && this.esCampana() ? this.dato("fase") : null;
    if (!esFase(fase)) return { quedo: "no-sellado" };
    if (fase === "sellada" || fase === "sorteada") return { quedo: "sellado" };
    if (fase !== "cerrada") return { quedo: "abierto" };
    this.sql("INSERT INTO sala (k, v) VALUES ('por_sellarse', ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v", String(Date.now()));
    return { quedo: "abierto", lista: huellaDeLaLista(this.sql), premios: Number(this.dato("premios")) };
  }

  /** El sello que trae el portero, leído de la red (`como-quedo.ts`). El que ya está dice `ya`, lo haya traído quien lo haya traído. */
  async selloDelPortero(sorteo: string, sello: SelloEnLaRed): Promise<LoDelSello> {
    const fase = this.dato("fase");
    if (fase === "sellada" || fase === "sorteada") return { que: this.dato("sorteo") === sorteo ? "ya" : "no-coincide" };
    const r = sellarEnCampana(this.sql, sorteo, sello, Date.now(), { rondaPasada: true });
    if (!r.ok && r.motivo === "fase") return { que: "abierta" };
    if (!r.ok) return { que: r.motivo === "organizador-distinto" && this.dato("duena") !== null ? "otra-cuenta" : "no-coincide" };
    this.avisar({ t: "fase", fase: "sellada" });
    return { que: "sellada", sorteoMs: eventoYSorteoDelTexto(this.dato("campana"))?.sorteoMs ?? null };
  }

  /** El archivo público de la campaña, exactamente como fue firmado. */
  async campana(): Promise<Resultado<{ texto: string; firma: string }>> {
    const texto = this.dato("campana");
    const firma = this.dato("firma");
    if (texto === null || firma === null) return { ok: false, motivo: "no-existe" };
    return { ok: true, texto, firma };
  }

  /** Lo público de la fase, con el pase presentado por quien consulta. Los contadores por vía piden el token. */
  async estadoDeCampana(
    p: string | null,
    exigirPase: boolean,
    token: string | null = null,
  ): Promise<
    Resultado<{
      fase: Fase;
      total: number;
      cierraMs: number;
      pase: "vale" | "vencido";
      quitadas: Record<MotivoDeSalida, number>;
      vias?: { google: number; sinDato: number };
      tuya?: boolean;
      sorteo?: string;
      ronda?: number;
      identidad?: "persona";
      perfil?: true;
      vuelve?: true | "premio";
    }>
  > {
    if (!this.esCampana()) return { ok: false, motivo: "no-existe" };
    const fase = this.dato("fase");
    if (!esFase(fase)) return { ok: false, motivo: "no-existe" };
    const total = cuantasSeAnotaron(this.sql);
    const cierraMs = Number(this.dato("cierra"));
    // Con el pase apagado (PASE en 0) el alta lo acepta siempre: el estado también dice que vale, para no frenar al celular.
    const vale = !exigirPase || (p !== null && (await paseValido(this.dato("pase") ?? "", p, Date.now())));
    const conToken = token !== null && token !== "" && (await this.tokenValido(token));
    const vias = conToken
      ? { google: Number(this.dato("via-google") ?? 0), sinDato: Number(this.dato("via-sin-dato") ?? 0) }
      : undefined;
    return {
      ok: true,
      fase,
      total,
      cierraMs,
      pase: vale ? "vale" : "vencido",
      quitadas: quitadasPorMotivo(this.sql),
      ...(vias ? { vias } : {}),
      // Solo si llegó un token: así la compu que perdió la campaña lo sabe ya en su primer retomar. Sin token no se dice nada.
      ...(token !== null && token !== "" ? { tuya: conToken } : {}),
      // El número del sorteo y la ronda, solo con la lista sellada o sorteada.
      ...selloPublico(this.sql, fase),
      // Solo una campaña de personas lo dice: el Worker lo usa para no prometer el aviso por correo.
      ...(this.esDePersonas() ? { identidad: "persona" as const } : {}),
      // Solo una campaña de personas que guarda el perfil lo dice (`guardaPerfil`). En las demás el campo no existe.
      ...(this.guardaPerfil() ? { perfil: true as const } : {}),
      // Con la lista cerrada, quien se anotó puede volver a lo suyo con su Google (`volverAEntrar`).
      // Pasadas las 24 horas, cuando la lista ya se borró, vuelve solo quien tiene su premio pendiente: a los demás no se les puede decir nada.
      ...(this.esperaASuDuena() ? { vuelve: quedoLoJusto(this.sql) ? ("premio" as const) : (true as const) } : {}),
    };
  }

  /**
   * Las comprobaciones anteriores a la llamada externa, con todas las esperas resueltas primero: fase, pase y los topes de
   * rechazos. Si la ficha es de una sesión que ya se verificó hace menos de un minuto y su persona ya está anotada, es un
   * reingreso: se resuelve acá, sin llamar al proveedor (`cuenta` trae su cuenta). Si no, `cuenta` es null y sigue la
   * verificación. Las reglas viven en `prealtaDeCampana`, que se prueba en Node. `cuentaDicha` es la cuenta que dice tener el
   * celular (o null): pasada la hora de cierre solo sigue a la verificación la de alguien de la lista, y `tarde` lo avisa.
   * `reserva` es la ventana de la verificación tardía que se reservó para esa cuenta, si se reservó una.
   */
  async prealta(
    ip: string,
    p: string | null,
    exigirPase: boolean,
    token: string,
    llave: string,
    d?: string,
    cuentaDicha: string | null = null,
  ): Promise<Resultado<{ cuenta: string | null; tarde?: true; reserva?: number }>> {
    if (!this.dato("huella") || !this.esCampana()) return { ok: false, motivo: "no-existe" };
    // Una campaña de personas no entra por el proveedor de cuentas: ni se le pregunta ni se espera una billetera.
    if (this.esDePersonas()) return { ok: false, motivo: "forma" };
    const ahora = Date.now();
    const grupo = await grupoDeConexion(this.sql, ip);
    const ficha = await huellaDeFicha(this.sql, token);
    const huella = await huellaDeLlave(llave);
    const paseVale = !exigirPase || (await paseValido(this.dato("pase") ?? "", p, ahora));
    const r = prealtaDeCampana(this.sql, this.fichasVerificadas, {
      grupo,
      ficha,
      llave: huella,
      paseVale,
      ahora,
      cuenta: cuentaDicha,
      ...(d !== undefined ? { d } : {}),
    });
    if (r.ok && r.nombre) this.avisarNombre(r.cuenta, r.nombre);
    if (!r.ok) return r;
    if (!r.tarde) return { ok: true, cuenta: r.cuenta };
    return r.reserva !== undefined ? { ok: true, cuenta: r.cuenta, tarde: true, reserva: r.reserva } : { ok: true, cuenta: r.cuenta, tarde: true };
  }

  /** Le dice a la pantalla que el nombre de una persona ya anotada cambió (volvió a escanear con la clave nueva). */
  private avisarNombre(cuenta: string | null, nombre: { n: number; v: number; d: string; estado: string }): void {
    if (cuenta === null) return;
    this.avisar({ t: "equipo", v: nombre.v, n: nombre.n, cuenta, d: nombre.d, estado: nombre.estado });
  }

  /**
   * Una sesión que el proveedor rechazó. La ficha siempre cuenta; la conexión, solo la primera vez que se ve esa ficha
   * (repetirla no cuesta otra llamada), así una persona no deja afuera a las demás. Con `contarConexion` en falso (la
   * sesión buena que todavía espera su cuenta) cuenta solo la ficha. Los rechazos de antes de llamar (forma, pase, fase)
   * no pasan por acá.
   */
  async rechazo(ip: string, token: string, contarConexion = true): Promise<Resultado> {
    if (!this.dato("huella") || !this.esCampana()) return { ok: false, motivo: "no-existe" };
    const grupo = await grupoDeConexion(this.sql, ip);
    const ficha = await huellaDeFicha(this.sql, token);
    contarRechazo(this.sql, grupo, ficha, Date.now(), contarConexion);
    return { ok: true };
  }

  /**
   * Pasada la hora de cierre, devuelve la verificación tardía que `prealta` reservó para esta cuenta en `ventana` cuando el
   * proveedor no dio una respuesta (caído, lento o sin configurar), y la cuenta como una falla del proveedor de esa cuenta.
   */
  async devolverVerificacionTardia(cuenta: string, ventana: number): Promise<Resultado> {
    if (!this.dato("huella") || !this.esCampana()) return { ok: false, motivo: "no-existe" };
    devolverVerificacionTardia(this.sql, cuenta, ventana, Date.now());
    return { ok: true };
  }

  /**
   * El reingreso de una persona ya verificada, antes de buscar una cuenta que no hace falta consultar. Cada persona tiene su
   * propio tope por hora: pasado, da `cupo-conexion` (con `por: persona` en una campaña de personas) y no toca nada. Pasada la
   * hora de cierre, con la fase `abierta`, quien no está en la lista recibe `cerrada` (o `quitada`, si salió con su motivo) y
   * el alta termina acá (`reingresoDeCampana`).
   */
  async yaEsta(
    usuario: string,
    llave: string,
    ip: string,
    token: string,
    vence: number,
    d?: string,
  ): Promise<Resultado<{ cuenta: string | null }>> {
    if (!this.dato("huella") || !this.esCampana()) return { ok: false, motivo: "no-existe" };
    const persona = await huellaDePersona(this.sql, usuario);
    const huella = await huellaDeLlave(llave);
    const grupo = await grupoDeConexion(this.sql, ip);
    const ficha = await huellaDeFicha(this.sql, token);
    const ahora = Date.now();
    const r = reingresoDeCampana(this.sql, this.fichasVerificadas, {
      persona,
      llave: huella,
      grupo,
      ahora,
      ficha,
      vence,
      ...(d !== undefined ? { d } : {}),
    });
    if (r === null) return { ok: true, cuenta: null };
    if (!r.ok) return r;
    if (r.nombre) this.avisarNombre(r.cuenta, r.nombre);
    return { ok: true, cuenta: r.cuenta };
  }

  /** El alta verificada: primero todas las esperas y después un único bloque de lecturas y escrituras SQL. */
  async anotarPersona(alta: {
    usuario: string;
    cuenta: string;
    d: string;
    llave: string;
    ip: string;
    p: string | null;
    exigirPase: boolean;
    via: "google" | "sin-dato";
    token: string;
    vence: number;
  }): Promise<Resultado<{ cuenta: string; ya: boolean; v: number; n: number }>> {
    if (!this.dato("huella") || !this.esCampana()) return { ok: false, motivo: "no-existe" };
    const ahora = Date.now();
    const persona = await huellaDePersona(this.sql, alta.usuario);
    const llave = await huellaDeLlave(alta.llave);
    const grupo = await grupoDeConexion(this.sql, alta.ip);
    const ficha = await huellaDeFicha(this.sql, alta.token);
    if (alta.exigirPase && !(await paseValido(this.dato("pase") ?? "", alta.p, ahora))) {
      return { ok: false, motivo: "pase" };
    }
    const r = anotarEnCampana(
      this.sql,
      { persona, cuenta: alta.cuenta, d: alta.d, llave, grupo, ahora, via: alta.via },
      () => this.campanaPorMinuto.intentar(ahora),
    );
    // Quien salió con su motivo también queda recordada: si repite el alta con la misma sesión, la sala le contesta sin
    // volver a llamar al proveedor (`prealtaDeCampana`).
    if (!r.ok && r.motivo === "quitada") this.fichasVerificadas.recordar(ficha, persona, ahora, alta.vence);
    if (!r.ok) return r;
    this.fichasVerificadas.recordar(ficha, persona, ahora, alta.vence);
    if (!r.ya) {
      // La vigilancia de firmas: cada alta nueva es una activación explicada del día. Lo que se guarda es la cantidad,
      // nunca el token, el id de la persona, la cuenta ni el nombre. Quien se dejó volver ya se había contado.
      if (!r.vuelve) anotarAltaDeCampana(this.sql, diaUtc(ahora));
      this.avisar({ t: "equipo", v: r.v, n: r.n, cuenta: r.cuenta, d: alta.d, estado: "aceptado" });
    } else if (r.nombre) this.avisarNombre(r.cuenta, { n: r.n, v: r.v, ...r.nombre });
    return { ok: true, cuenta: r.cuenta, ya: r.ya, v: r.v, n: r.n };
  }

  /**
   * Las dos primeras comprobaciones de toda ruta que anota a las campañas de personas, antes de gastar nada: tiene que ser una
   * sala de campaña de personas y la sala tiene que tenerlas prendidas.
   */
  private sinPersonas(): { ok: false; motivo: "forma" | "personas-apagadas" } | null {
    const no = this.sinSalaDePersonas();
    if (no) return no;
    if (!personasPrendido(this.env)) return { ok: false, motivo: "personas-apagadas" };
    return null;
  }

  /**
   * Lo que piden las rutas de personas aunque el modo se haya apagado después: que la sala exista y sea de personas. Quien no lo
   * es contesta `forma`, que es lo que estos pedidos contestaban en toda sala de hoy antes de que existiera el modo: sin la llave
   * o el token de Google, una sala de cuentas, una que se cerró o venció y una que nunca existió no se distinguen desde afuera.
   */
  private sinSalaDePersonas(): { ok: false; motivo: "forma" } | null {
    if (!this.dato("huella") || !this.esCampana() || !this.esDePersonas()) return { ok: false, motivo: "forma" };
    return null;
  }

  /**
   * Lo mismo que `prealta` para una campaña de personas: fase, pase y topes de rechazos, y si la ficha ya se verificó hace poco y
   * su persona sigue anotada, es un reingreso y `ya` viene en verdadero. No devuelve la línea de la persona. `perfil` viene en
   * verdadero solo si esta campaña guarda el perfil (`guardaPerfil`): sin él, el Worker no guarda aunque el celular lo pida.
   * Pasada la hora de cierre el token sigue a la verificación igual, que es local y no le cuesta nada al proveedor de cuentas: lo
   * que decide si la persona vuelve a su lugar o recibe `cerrada` es `yaEsta`.
   */
  async prealtaDePersona(
    ip: string,
    p: string | null,
    exigirPase: boolean,
    token: string,
    llave: string,
    d?: string,
  ): Promise<Resultado<{ ya: boolean; apurada: boolean; perfil?: true; cerrada?: true }>> {
    const no = this.sinPersonas();
    if (no) return no;
    // Con la lista cerrada no se anota nadie, pero quien estaba vuelve a lo suyo en cualquier celular (`volverAEntrar`). El pase es de la
    // pantalla del evento y no hace falta: acá no entra nadie nuevo.
    if (this.dato("fase") !== "abierta" && this.dato("fase") !== "lista" && this.esperaASuDuena()) {
      return { ok: true, ya: false, apurada: conexionDePersonasApurada(this.sql, await grupoDeConexion(this.sql, ip), Date.now()), cerrada: true };
    }
    // Sin pase la respuesta es la misma que en una campaña de cuentas: no depende de la fase.
    if (exigirPase && p === null) return { ok: false, motivo: "pase" };
    const ahora = Date.now();
    const grupo = await grupoDeConexion(this.sql, ip);
    const ficha = await huellaDeFicha(this.sql, token);
    const huella = await huellaDeLlave(llave);
    const paseVale = !exigirPase || (await paseValido(this.dato("pase") ?? "", p, ahora));
    const r = prealtaDeCampana(this.sql, this.fichasVerificadas, {
      grupo,
      ficha,
      llave: huella,
      paseVale,
      ahora,
      ...(d !== undefined ? { d } : {}),
    });
    if (r.ok && r.nombre) this.avisarNombre(r.cuenta, r.nombre);
    // Si la conexión ya mandó demasiados tokens falsos: el Worker verifica primero y deja de gastar llamadas con los que no valen.
    if (!r.ok) return r;
    return {
      ok: true,
      ya: r.cuenta !== null,
      apurada: conexionDePersonasApurada(this.sql, grupo, ahora),
      ...(this.guardaPerfil() ? { perfil: true as const } : {}),
    };
  }

  /**
   * Un token de Google que el Worker verificó y no sirvió (firma, emisor, caducidad, correo). Cuenta para su ficha y para el tope
   * propio de personas de la conexión, que no frena a nadie con un token bueno.
   */
  async rechazoDePersona(ip: string, token: string): Promise<Resultado> {
    const no = this.sinSalaDePersonas();
    if (no) return no;
    const grupo = await grupoDeConexion(this.sql, ip);
    const ficha = await huellaDeFicha(this.sql, token);
    contarRechazoDePersona(this.sql, grupo, ficha, Date.now());
    return { ok: true };
  }

  /** Quien ya estaba en la lista entró con su Google con la lista cerrada: este celular pasa a decir lo suyo (`volverConLaListaCerrada`). */
  async volverAEntrar(usuario: string, llave: string): Promise<Resultado> {
    const no = this.sinPersonas();
    if (no) return no;
    const persona = await huellaDePersona(this.sql, usuario);
    const huella = await huellaDeLlave(llave);
    return volverConLaListaCerrada(this.sql, { persona, llave: huella, ahora: Date.now() });
  }

  /**
   * El alta de una persona que entró con Google. Igual que `anotarPersona`, con una diferencia: no hay cuenta. Lo que se anota en
   * la fila es la línea de la persona, que la sala arma con la sal de la campaña y el usuario ya verificado. Primero todas las
   * esperas y después un único bloque de lecturas y escrituras SQL.
   */
  async anotarPersonaDeGoogle(alta: {
    usuario: string;
    d: string;
    llave: string;
    ip: string;
    p: string | null;
    exigirPase: boolean;
    token: string;
    vence: number;
  }): Promise<Resultado<{ ya: boolean; vuelve?: true }>> {
    const no = this.sinPersonas();
    if (no) return no;
    const ahora = Date.now();
    const persona = await huellaDePersona(this.sql, alta.usuario);
    const linea = await lineaDePersona(salDeCampana(this.sql), alta.usuario);
    const llave = await huellaDeLlave(alta.llave);
    const grupo = await grupoDeConexion(this.sql, alta.ip);
    const ficha = await huellaDeFicha(this.sql, alta.token);
    if (alta.exigirPase && !(await paseValido(this.dato("pase") ?? "", alta.p, ahora))) {
      return { ok: false, motivo: "pase" };
    }
    const r = anotarEnCampana(
      this.sql,
      { persona, cuenta: linea, d: alta.d, llave, grupo, ahora, via: "google" },
      () => this.campanaPorMinuto.intentar(ahora),
    );
    if (!r.ok && r.motivo === "quitada") this.fichasVerificadas.recordar(ficha, persona, ahora, alta.vence);
    if (!r.ok) return r;
    this.fichasVerificadas.recordar(ficha, persona, ahora, alta.vence);
    if (!r.ya) {
      if (!r.vuelve) anotarAltaDeCampana(this.sql, diaUtc(ahora));
      this.avisar({ t: "equipo", v: r.v, n: r.n, cuenta: r.cuenta, d: alta.d, estado: "aceptado" });
    } else if (r.nombre) this.avisarNombre(r.cuenta, { n: r.n, v: r.v, ...r.nombre });
    return { ok: true, ya: r.ya, ...(r.vuelve ? { vuelve: true as const } : {}) };
  }

  /** El portero está por pagar el sello de la lista cerrada, o lo acaba de mandar (`como-quedo.ts`): mientras tanto esa lista no cambia. */
  private seEstaSellando(): boolean {
    return this.dato("fase") === "cerrada" && Date.now() - Number(this.dato("por_sellarse") ?? 0) < MIENTRAS_SE_SELLA_MS;
  }

  /** Saca a una persona antes del sello y avisa a la pantalla con el mensaje que ya entiende. */
  async quitarPersona(token: string, n: number, motivo: MotivoDeSalida): Promise<Resultado> {
    if (!this.dato("huella") || !this.esCampana()) return { ok: false, motivo: "no-existe" };
    if (!(await this.tokenValido(token))) return { ok: false, motivo: "token" };
    if (this.seEstaSellando()) return { ok: false, motivo: "sellandose" };
    const r = quitarDeCampana(this.sql, n, motivo);
    if (!r.ok) return r;
    borrarPersonaje(this.sql, n);
    this.avisar({ t: "equipo-quitado", n });
    return { ok: true };
  }

  /** A quiénes se quitó, para quien organiza. */
  async personasQuitadas(token: string): Promise<Resultado<{ quitadas: PersonaQuitada[] }>> {
    if (!this.dato("huella") || !this.esCampana()) return { ok: false, motivo: "no-existe" };
    if (!(await this.tokenValido(token))) return { ok: false, motivo: "token" };
    return { ok: true, quitadas: personasQuitadas(this.sql) };
  }

  /** Deja que una persona quitada se anote de nuevo, con la lista abierta. A la pantalla no le avisa nada: le llega su alta. */
  async dejarVolver(token: string, cuenta: string): Promise<Resultado> {
    if (!this.dato("huella") || !this.esCampana()) return { ok: false, motivo: "no-existe" };
    if (!(await this.tokenValido(token))) return { ok: false, motivo: "token" };
    return dejarVolverACampana(this.sql, cuenta, {
      abierta: this.dato("fase") === "abierta" && !pasoLaHora(this.sql, Date.now()),
      llena: listaLlena(this.sql),
      dePersonas: this.esDePersonas(),
    });
  }

  /** Marca el aviso para una ganadora. El celular lo consulta con su propia llave. */
  async avisarGanadora(token: string, cuenta: string): Promise<Resultado> {
    if (!this.dato("huella") || !this.esCampana()) return { ok: false, motivo: "no-existe" };
    if (!(await this.tokenValido(token))) return { ok: false, motivo: "token" };
    return avisarEnCampana(this.sql, cuenta);
  }

  /** El celular pregunta por sí mismo con su llave; la respuesta nunca incluye su número de anotación. */
  async estadoDeCelular(cuenta: string, llave: string, confirmo = false): Promise<Resultado<EstadoDeCelular>> {
    if (!this.dato("huella") || !this.esCampana()) return { ok: false, motivo: "no-existe" };
    const huella = await huellaDeLlave(llave);
    // La marca de correo confirmado: solo si el Worker la acepta, con la llave del propio celular y si hay algo nuevo que escribir.
    if (confirmo && marcaDeCorreoPrendida(this.env)) marcarCorreoConfirmado(this.sql, cuenta, huella);
    return { ok: true, ...conVuelta(this.sql, leerEstadoDeCelular(this.sql, cuenta, huella), { llave: huella, cuenta }, Date.now()) };
  }

  /** Marca el aviso para una ganadora de una campaña de personas, por su línea. */
  async avisarGanadoraDePersona(token: string, linea: string): Promise<Resultado> {
    // Antes que el token, como la forma de una cuenta en una campaña de cuentas: la línea solo vale donde hay líneas.
    const no = this.sinSalaDePersonas();
    if (no) return no;
    if (!(await this.tokenValido(token))) return { ok: false, motivo: "token" };
    return avisarEnCampana(this.sql, linea);
  }

  /**
   * El celular de una campaña de personas pregunta por sí mismo con su llave sola. La respuesta es la de `estadoDeCelular` más,
   * para quien ganó, su código de entrega y, si en esta campaña el código abre el premio, si quien organiza ya lo escribió (`visto`).
   * Quien no tiene la llave de una fila no ve nada de esa fila. `entiendeMira`: la página sabe que un celular puede ser el que alguien dejó
   * por otro (`paraUnaPaginaDeAntes`).
   */
  async estadoDePersona(llave: string, entiendeMira = false): Promise<Resultado<EstadoDeCelular>> {
    // Es de solo lectura: con el modo apagado después de crear la campaña, quien ya se anotó sigue viendo su estado.
    const no = this.sinSalaDePersonas();
    if (no) return no;
    const huella = await huellaDeLlave(llave);
    const estado = conVuelta(this.sql, estadoDeCelularPorLlave(this.sql, huella), { llave: huella }, Date.now());
    // Quien ganó ve su código de entrega, el de su puesto, y nadie más ve ninguno. Sin poder calcularlo, el resto de la respuesta sigue igual.
    if (estado.anotada && estado.gano === true && estado.puesto !== undefined) {
      const ganadoras = ganadorasGuardadas(this.sql);
      const codigo = (await this.codigosDe(ganadoras))?.[estado.puesto];
      if (codigo !== undefined) estado.codigo = codigo;
      if (this.codigoAbre()) estado.visto = estaAbierto(this.sql, ganadoras[estado.puesto] ?? "");
    }
    return { ok: true, ...(entiendeMira ? estado : paraUnaPaginaDeAntes(estado)) };
  }

  /**
   * Los códigos de entrega de las ganadoras de una campaña de personas, en orden de puesto: solo quien tiene el token de la sala.
   * No escribe nada y no mira los interruptores de las personas: una campaña en curso se termina igual. Se calculan con la sal de
   * la sala cada vez que se piden y nunca se guardan ni se registran. Donde el código abre el premio no se dan nunca (`se-escribe`): el
   * código prueba que quien ganó está adelante, y quien ya lo sabe no prueba nada.
   */
  async codigosDeEntrega(token: string): Promise<Resultado<{ codigos: string[] }>> {
    const g = await this.ganadorasParaQuienOrganiza(token);
    if (!g.ok) return g;
    if (this.codigoAbre()) return { ok: false, motivo: "se-escribe" };
    const codigos = await this.codigosDe(g.ganadoras);
    return codigos === null ? { ok: false, motivo: "sin-codigos" } : { ok: true, codigos };
  }

  /**
   * Quien organiza escribe el código que le muestra quien ganó, y la sala contesta de qué puesto es (`premios.ts`). Los códigos se calculan
   * antes: desde que se mira la cuenta de fallos hasta que se escribe no hay ninguna espera, así dos pestañas a la vez no la saltean.
   */
  async abrirPremio(token: string, codigo: string): Promise<Resultado<{ puesto: number }>> {
    const g = await this.ganadorasParaQuienOrganiza(token);
    if (!g.ok) return g;
    if (!this.codigoAbre()) return { ok: false, motivo: "forma" };
    const codigos = await this.codigosDe(g.ganadoras);
    if (codigos === null) return { ok: false, motivo: "sin-codigos" };
    const r = abrirConCodigo(this.sql, g.ganadoras, codigos, codigo, Date.now());
    if (r === "codigo-no-es") return { ok: false, motivo: r };
    if ("esperaS" in r) return { ok: false, motivo: "muchos-codigos", esperaS: r.esperaS };
    return { ok: true, puesto: r.puesto };
  }

  /**
   * Las ganadoras de una campaña de personas ya sorteada, para quien tiene el token de la sala, o el rechazo. No mira los
   * interruptores de las personas: una campaña en curso se termina igual.
   */
  private async ganadorasParaQuienOrganiza(token: string): Promise<{ ok: true; ganadoras: string[] } | Extract<Resultado, { ok: false }>> {
    if (!this.dato("huella") || !this.esCampana()) return { ok: false, motivo: "no-existe" };
    if (!(await this.tokenValido(token))) return { ok: false, motivo: "token" };
    if (!this.esDePersonas()) return { ok: false, motivo: "no-es-de-personas" };
    const ganadoras = ganadorasGuardadas(this.sql);
    if (this.dato("fase") !== "sorteada" || ganadoras.length === 0) return { ok: false, motivo: "fase" };
    return { ok: true, ganadoras };
  }

  /**
   * Cómo va el premio de cada ganadora, en orden de puesto, para quien organiza (`premios.ts`). `desde`: cuándo nació la sala, para no
   * confundir un pago de antes con uno de estos. `hasta`: hasta cuándo esperan los premios, donde esperan más que la sala y mientras falte
   * mandar alguno.
   */
  async premiosDeLaCampana(token: string): Promise<Resultado<{ premios: PremioGuardado[]; desde: number; hasta?: number }>> {
    const g = await this.ganadorasParaQuienOrganiza(token);
    if (!g.ok) return g;
    const hasta = this.hastaQueSeManden();
    return { ok: true, premios: premiosParaElPanel(this.sql, g.ganadoras, Date.now(), this.codigoAbre()), desde: Number(this.dato("creada")), ...(hasta === null ? {} : { hasta }) };
  }

  /** Hasta cuándo espera quien organiza los premios que le falta mandar, o `null` si no falta ninguno o acá no esperan. */
  private hastaQueSeManden(): number | null {
    return this.dato("fase") === "sorteada" && this.esperaASuDuena() && faltaMandarAlguno(this.sql, ganadorasGuardadas(this.sql)) ? hastaCuando(this.sql) : null;
  }

  /**
   * Busca de quién es cada premio y lo anota en el objeto de cupos, una sola vez (`premios-de-personas.ts`). La lanza el resultado, en
   * segundo plano, y si no terminó la vuelve a pedir lo primero que la necesite. Nunca lanza.
   */
  async anotarDuenas(): Promise<void> {
    if (!this.esperaASuDuena() || puestosConDueno(this.sql) !== null) return;
    this.buscando ??= this.buscarDuenas().finally(() => {
      this.buscando = null;
    });
    await this.buscando;
  }
  private buscando: Promise<void> | null = null;
  private async buscarDuenas(): Promise<void> {
    const hastaMs = hastaCuando(this.sql);
    const [sala, sal, creada] = [this.dato("id"), this.dato("sal-campana"), Number(this.dato("creada"))];
    if (hastaMs === null || sala === null || sal === null) return;
    const ganadoras = ganadorasGuardadas(this.sql);
    try {
      const r = await this.cupos().buscarDuenos({ sala, sal, ganadoras, desdeMs: creada, hastaMs });
      // La sala pudo borrarse mientras se buscaba.
      if (this.dato("huella") === null) return this.cupos().soltarPremios(sala);
      guardarPuestosConDueno(this.sql, r.puestos);
      // Solo cantidades: de cuántos premios se supo de quién son, y cuántos perfiles hubo que mirar.
      registrar("premios-con-duena", { premios: ganadoras.length, con: r.puestos.length, mirados: r.mirados });
    } catch {
      registrar("premios-con-duena", { codigo: "inesperado" });
    }
  }

  /**
   * Un premio cambió: los pagos mandados se buscan en la red. Si la sala ya se había quedado solo con lo justo, suelta también lo de los
   * que ya se ven, y con el último se borra entera. De quién era cada uno se borra recién ahí. Nunca lanza.
   */
  async ponerAlDiaLosPremios(): Promise<void> {
    if (!this.esperaASuDuena() || this.dato("fase") !== "sorteada") return;
    const red = this.red();
    if (red === null) return;
    const [ganadoras, montos] = [ganadorasGuardadas(this.sql), datosDeLaCampana(this.dato("campana")).premios];
    for (const { linea, tx, a, leido } of pagosSinComprobar(this.sql)) {
      try {
        // De uno que quien organiza anotó, o que se apartó solo con su huella, no se sabe qué era: tiene que ser este premio.
        const premio = leido ? undefined : { red, destino: a, monto: montos[ganadoras.indexOf(linea)] ?? null };
        const vio = await mirarElPago({ tx, limite: null, ...(premio === undefined ? {} : { premio }) }, rpcsDe(this.env, red), red === "testnet" ? 1 : 2, (u, i) => fetch(u, i));
        if (this.dato("huella") !== null && vio.dijo === "entro") pagoComprobado(this.sql, linea, tx);
      } catch {
        registrar("premio-sin-saber", { codigo: "inesperado" });
      }
    }
    // Antes de borrar nada: después no queda a qué cuenta fue cada uno.
    await this.decirQuienGano();
    if (this.dato("huella") === null) return;
    const faltan = pendientes(this.sql, ganadorasGuardadas(this.sql));
    if (!quedoLoJusto(this.sql)) return;
    if (faltan.length === 0) await this.borrarTodo("terminada");
    else dejarLoJusto(this.sql, faltan);
  }

  /**
   * Le dice al portero quién ganó y qué premio ya llegó, si le falta saber algo (`aviso-al-portero.ts`). Lo que cambia mientras se espera
   * también se dice, y lo que no contesta queda para la próxima. Lo corren en segundo plano las lecturas del premio. Nunca lanza.
   *
   * En una campaña sin los 7 días de espera (`CODIGO_ABRE` apagada, una página de antes, unas bases que dicen que el correo no se guarda) el
   * premio espera lo que vive la sala: ese es su plazo.
   */
  async decirQuienGano(): Promise<void> {
    if (!avisaAlPortero(this.env) || this.dato("huella") === null || this.red() !== "mainnet") return;
    const hasta = hastaCuando(this.sql) ?? (await this.ctx.storage.getAlarm());
    const [evento, organizadora] = [this.dato("evento"), this.dato("organizadora")];
    if (evento === null || organizadora === null || hasta === null) return;
    const [ganadoras, montos] = [ganadorasGuardadas(this.sql), datosDeLaCampana(this.dato("campana")).premios];
    const probados = new Set<string>();
    for (;;) {
      const faltan = this.dato("huella") === null ? [] : porDecir(this.sql).filter((f) => !probados.has(JSON.stringify(f)));
      if (faltan.length === 0) return;
      await Promise.all(
        faltan.map(async (f) => {
          probados.add(JSON.stringify(f));
          const puesto = ganadoras.indexOf(f.linea);
          const aviso = { evento, puesto, organizadora, cuenta: f.cuenta, monto: BigInt(montos[puesto] ?? 0).toString(), hasta, mandado: f.mandado === 1 };
          const dicho = await decirleAlPortero((u, i) => fetch(u, i), this.env, aviso);
          if (dicho && this.dato("huella") !== null) quedoDicho(this.sql, f);
        }),
      );
    }
  }

  /**
   * Lo que ve de su premio quien ganó, si todavía la espera: quién lo da y hasta cuándo. `falta` en `codigo`: ya dejó su cuenta, y nadie vio
   * su código. `null` si ya no hay nada que hacer.
   */
  async premioQueEspera(puesto: number): Promise<{ empresa: string; hasta: number; falta?: "codigo" } | null> {
    if (this.dato("huella") === null || !this.esperaASuDuena()) return null;
    const hasta = hastaCuando(this.sql);
    const linea = ganadorasGuardadas(this.sql)[puesto];
    if (hasta === null || hasta <= Date.now() || linea === undefined) return null;
    const premio = premioDe(this.sql, linea);
    // Con el premio en camino, o con su cuenta guardada y su código ya visto, lo que sigue es de quien organiza.
    const falta = premio.cuenta === undefined ? null : this.codigoAbre() && !estaAbierto(this.sql, linea) ? ("codigo" as const) : "nada";
    if (premio.estado !== undefined || falta === "nada") return null;
    return { empresa: datosDeLaCampana(this.dato("campana")).empresa, hasta, ...(falta === null ? {} : { falta }) };
  }

  /**
   * Quien entró con ese correo comprobado mira su premio y deja la cuenta donde lo recibe, sin la llave de ningún celular: el correo es el
   * de quien se anotó. Con otro correo no se guarda nada. Si además trae la llave del celular que se anotó, se le dice con qué correo
   * entrar, tapado, salvo que su premio ya esté en camino o mandado: ahí no hay cuenta que dejar y se dice cómo va. `sin-dueno`: de ese
   * premio no se sabe de quién es, o esa persona pidió borrar su perfil, y queda el camino de la llave.
   */
  async cuentaConCorreo(correo: string, llave: string | null, cuenta: string | null): Promise<Resultado<{ premio: PremioDeQuienGano }>> {
    const sala = await this.salaConDuenas();
    if (typeof sala !== "string") return sala;
    const huella = llave === null ? null : await huellaDeLlave(llave);
    const suyo = await this.cupos().puestoDelCorreo(sala, correo);
    if (this.dato("fase") !== "sorteada") return { ok: false, motivo: "fase" };
    if (suyo !== null) return this.dejarSuCuenta(ganadorasGuardadas(this.sql)[suyo] as string, cuenta);
    const puesto = huella === null ? null : this.puestoDeLaLlave(huella);
    if (puesto === null) return { ok: false, motivo: "otro-correo" };
    const linea = ganadorasGuardadas(this.sql)[puesto] as string;
    if (premioDe(this.sql, linea).estado !== undefined) return this.dejarSuCuenta(linea, cuenta);
    return (await this.conOtroCorreo(sala, puesto)) ?? { ok: false, motivo: "sin-dueno" };
  }

  /** Si en esta sala hay algún premio con dueña: con ninguno no hace falta preguntarle a nadie de quién es una sesión. */
  async tieneDuenas(): Promise<Resultado> {
    const sala = await this.salaConDuenas();
    return typeof sala === "string" ? { ok: true } : sala;
  }

  /** El id de esta sala si alguno de sus premios tiene dueña, o por qué no. */
  private async salaConDuenas(): Promise<string | Extract<Resultado, { ok: false }>> {
    const no = this.sinSalaDePersonas();
    if (no) return no;
    if (this.dato("fase") !== "sorteada") return { ok: false, motivo: "fase" };
    await this.anotarDuenas();
    const sala = this.dato("id");
    if (sala === null || !this.esperaASuDuena() || (puestosConDueno(this.sql) ?? []).length === 0) return { ok: false, motivo: "sin-dueno" };
    return sala;
  }

  /**
   * Con qué correo hay que entrar por ese premio, o `null` si no tiene dueña anotada. Con su perfil borrado a pedido tampoco: ningún correo
   * podría coincidir, y pedirle que entre con el suyo la dejaría sin ningún camino.
   */
  private async conOtroCorreo(sala: string, puesto: number): Promise<Extract<Resultado, { ok: false }> | null> {
    const con = (puestosConDueno(this.sql) ?? []).includes(puesto) ? await this.cupos().correoTapado(sala, puesto) : null;
    return con === null ? null : { ok: false, motivo: "otro-correo", con };
  }

  /** El puesto que ganó el celular de esa llave, o `null`. */
  private puestoDeLaLlave(huella: string): number | null {
    const estado = estadoDeCelularPorLlave(this.sql, huella);
    return estado.anotada && estado.gano === true && estado.puesto !== undefined ? estado.puesto : null;
  }

  /** Mira el premio de esa línea y, con `cuenta`, la deja o la cambia. Si nadie escribió su código, también lo dice: sin eso no se lo mandan. */
  private async dejarSuCuenta(linea: string, cuenta: string | null): Promise<Resultado<{ premio: PremioDeQuienGano }>> {
    // Antes de la escritura: entre dejar la cuenta y leer cómo quedó no hay ninguna espera.
    const ganadoras = ganadorasGuardadas(this.sql);
    const codigo = this.codigoAbre() ? (await this.codigosDe(ganadoras))?.[ganadoras.indexOf(linea)] : undefined;
    const dejo = cuenta === null ? "ok" : dejarCuenta(this.sql, linea, cuenta, Date.now(), this.codigoAbre() ? "" : letrasNuevas());
    if (typeof dejo === "object") return { ok: false, motivo: "muchos-cambios", esperaS: dejo.esperaS };
    if (dejo !== "ok") return { ok: false, motivo: dejo };
    const { tx: _tx, ...premio } = premioDe(this.sql, linea);
    const d = this.sql<{ d: string }>("SELECT d FROM equipos WHERE cuenta = ?", linea)[0]?.d;
    const falta = codigo !== undefined && premio.estado === undefined && !estaAbierto(this.sql, linea);
    // La red ya lo mostró y la sala borró a dónde fue: se dice que salió, y no que quien organiza dice haberlo mandado.
    const salio = premio.estado === "mandado" && premio.destino === undefined && pendientes(this.sql, [linea]).length === 0;
    return {
      ok: true,
      premio: { ...premio, ...(salio ? { salio: true as const } : {}), ...(d === undefined ? {} : { d }), ...(falta ? { codigo, empresa: datosDeLaCampana(this.dato("campana")).empresa } : {}) },
    };
  }

  /** Un paso del premio de un puesto, para quien organiza. Decide `premios.ts`, sin ninguna espera entre mirar y escribir. */
  async moverPremio(token: string, puesto: number, paso: PasoDelPremio): Promise<Resultado> {
    const g = await this.ganadorasParaQuienOrganiza(token);
    if (!g.ok) return g;
    const linea = g.ganadoras[puesto];
    if (linea === undefined) return { ok: false, motivo: "forma" };
    // Anotar borra el pago que estaba apartado: en el registro queda cuál era.
    const antes = paso.que === "anotar" ? premioDe(this.sql, linea).tx : undefined;
    if (paso.que === "apartar" || paso.que === "anotar" || paso.que === "descartar") {
      const r =
        paso.que === "apartar"
          ? this.apartar(linea, puesto, paso)
          : paso.que === "anotar"
            ? anotarPremio(this.sql, linea, paso.pago, Date.now(), this.codigoAbre())
            : descartarCuenta(this.sql, linea, paso.cuenta);
      if (r === "ok" && paso.que === "anotar") registrar("premio-anotado", { puesto, pago: enElRegistro(paso.pago?.tx), antes: enElRegistro(antes) });
      return r === "ok" ? { ok: true } : { ok: false, motivo: r };
    }
    const movio =
      paso.que === "soltar"
        ? soltarPremio(this.sql, linea, paso.tx, paso.quien)
        : paso.que === "mandado"
          ? premioMandado(this.sql, linea, paso.tx)
          : premioQueFallo(this.sql, linea, paso.tx);
    if (movio && paso.que !== "mandado") registrar("premio-suelto", { como: paso.que, puesto, pago: enElRegistro(paso.tx) });
    return movio ? { ok: true } : { ok: false, motivo: "distinto" };
  }

  /** Aparta un premio. Con el pago entero comprueba que sea el de ese puesto, según lo firmado, y guarda hasta cuándo puede entrar. */
  private apartar(linea: string, puesto: number, paso: Extract<PasoDelPremio, { que: "apartar" }>): ReturnType<typeof apartarPremio> | "sobre" | "no-existe" {
    // Con los días cumplidos la sala se está yendo, y espera solo a que lo apartado ya no pueda entrar: no sale ninguno más.
    const hasta = this.esperaASuDuena() ? hastaCuando(this.sql) : null;
    if (hasta !== null && Date.now() >= hasta && premioDe(this.sql, linea).estado === undefined) return "no-existe";
    if (paso.sobre === undefined) return apartarPremio(this.sql, linea, { ...paso, limite: null }, Date.now(), this.codigoAbre());
    const red = this.red();
    const monto = datosDeLaCampana(this.dato("campana")).premios[puesto];
    const limite = red === null || monto === undefined ? null : leerPagoArmado(paso.sobre, red, paso.destino, monto, costoMaximoAlApartar(this.env), costosDeLaSala(this.env).premio);
    return limite === null || limite.tx !== paso.tx ? "sobre" : apartarPremio(this.sql, linea, { ...paso, limite }, Date.now(), this.codigoAbre());
  }

  /**
   * Antes de mirar la red por un premio en camino (`pago-en-la-red.ts`): por qué pago preguntar, y en qué red, o cómo está si no hace
   * falta. Con una pregunta de hace un momento por ese mismo premio contesta con lo que se vio ahí, sin volver a preguntar. Si esa todavía no
   * volvió lo dice (`mirando`): la respuesta de verdad está por llegar.
   */
  async premioPorComprobar(token: string, puesto: number, tx: string, confirma: boolean): Promise<Resultado<{ comprobado: Comprobado } | { mirar: PagoPorMirar; red: "mainnet" | "testnet" }>> {
    const g = await this.ganadorasParaQuienOrganiza(token);
    if (!g.ok) return g;
    const linea = g.ganadoras[puesto];
    if (linea === undefined) return { ok: false, motivo: "forma" };
    const red = this.red();
    if (red === null) return { ok: false, motivo: "no-existe" };
    const p = porComprobar(this.sql, linea, tx);
    if ("como" in p) return { ok: true, comprobado: p };
    const ahora = Date.now();
    const ultima = this.premiosMirados.get(linea);
    if (ultima && ahora - ultima.cuando < MIRAR_CADA_MS) {
      if (ultima.tx !== tx || ultima.vio === null) return { ok: true, comprobado: { ...sigueEnCamino(p.limite, ahora), mirando: true } };
      const comprobado = aplicarLoQueDijo(this.sql, linea, tx, ultima.vio.dijo, ahora, confirma);
      if (comprobado.como !== "en-camino") registrarComprobado(comprobado.como, puesto, tx, ultima.vio, confirma);
      return { ok: true, comprobado };
    }
    this.premiosMirados.set(linea, { tx, cuando: ahora, vio: null });
    return { ok: true, mirar: p, red };
  }

  /** Lo que la red dijo de ese pago pasa al premio, si sigue apartado para él (`premios.ts`). `confirma`: lo que dijo quien organiza. */
  async anotarLoQueDijoLaRed(token: string, puesto: number, tx: string, vio: LoQueSeVio, confirma: boolean): Promise<Resultado<{ comprobado: Comprobado }>> {
    const g = await this.ganadorasParaQuienOrganiza(token);
    if (!g.ok) return g;
    const linea = g.ganadoras[puesto];
    if (linea === undefined) return { ok: false, motivo: "forma" };
    const ultima = this.premiosMirados.get(linea);
    if (ultima?.tx === tx) ultima.vio = vio;
    const comprobado = aplicarLoQueDijo(this.sql, linea, tx, vio.dijo, Date.now(), confirma);
    registrarComprobado(comprobado.como, puesto, tx, vio, confirma);
    return { ok: true, comprobado };
  }

  /**
   * El premio de quien ganó, con la llave de su celular: la de alguien que no ganó no ve ni deja nada. Con `cuenta` la deja o la cambia,
   * y con `null` solo mira. Devuelve además su nombre cifrado: su celular lo lee con la clave del enlace, y así dice de quién es el
   * premio antes de guardar nada. Donde el código abre el premio la cuenta no lleva las cuatro letras: queda un solo código. Si se sabe de
   * quién es el premio, la llave sola ya no deja una cuenta: hace falta entrar con el correo de quien se anotó (`cuentaConCorreo`). Una
   * página de antes no entiende esa respuesta (`sabeConCorreo`): se le dice que por ahí no se puede, y ofrece mandar la dirección.
   */
  async cuentaDelPremio(llave: string, cuenta: string | null, sabeConCorreo: boolean): Promise<Resultado<{ premio: PremioDeQuienGano }>> {
    const no = this.sinSalaDePersonas();
    if (no) return no;
    const huella = await huellaDeLlave(llave);
    if (this.dato("fase") !== "sorteada") return { ok: false, motivo: "fase" };
    if (cuenta !== null) await this.anotarDuenas();
    const puesto = this.puestoDeLaLlave(huella);
    if (puesto === null) return { ok: false, motivo: "no-gano" };
    const sala = this.dato("id");
    const linea = ganadorasGuardadas(this.sql)[puesto] as string;
    const libre = premioDe(this.sql, linea).estado === undefined;
    const otro = cuenta !== null && libre && sala !== null && this.esperaASuDuena() ? await this.conOtroCorreo(sala, puesto) : null;
    if (otro !== null) return sabeConCorreo ? otro : { ok: false, motivo: "no-gano" };
    return this.dejarSuCuenta(linea, cuenta);
  }

  /** Los códigos de esas ganadoras con la sal de la sala, o nada si no se pueden calcular. La sal se lee: acá nunca se inventa. */
  private async codigosDe(ganadoras: string[]): Promise<string[] | null> {
    const sal = this.dato("sal-campana");
    if (sal === null) return null;
    try {
      return await codigosDeEntrega(sal, ganadoras);
    } catch {
      // Una sal o una línea que no sirven no pueden pasar en una sala sana. Sin códigos, la pantalla sigue con la entrega en mano.
      return null;
    }
  }

  /** Cuántas altas de campaña explican firmas, por día: solo cifras, sin ningún dato de persona. Lo lee la vigilancia. */
  async activacionesDeCampana(): Promise<Resultado<{ [dia: string]: number | true }>> {
    if (!this.dato("huella") || !this.esCampana()) return { ok: false, motivo: "no-existe" };
    return { ok: true, ...activacionesDeCampana(this.sql) };
  }

  /** El pase que la pantalla presenta al entrar con Google; solo lo renueva quien tiene el token. */
  async paseDeLaPantalla(token: string): Promise<Resultado<{ p: string; hasta: number }>> {
    if (!this.esCampana()) return { ok: false, motivo: "no-existe" };
    if (!(await this.tokenValido(token))) return { ok: false, motivo: "token" };
    const ahora = Date.now();
    const p = await paseDe(this.dato("pase") ?? "", ventanaDelPase(ahora));
    return { ok: true, p, hasta: hastaDelPase(ahora) };
  }

  /**
   * Pasa la campaña a otra compu: cambia el token por el de la huella nueva y cierra la pantalla que estaba presentada. SIN
   * ninguna espera entre leer y escribir. Solo la cuenta que nombra el texto firmado de la sala puede (una sala firmada a mano
   * sin cuenta queda en manos de quien tiene el token, como siempre), y la generación tiene que ser mayor que la de la última toma: con dos
   * a la vez gana la mayor, lleguen en el orden que lleguen. Una sala sellada no se toma, salvo la de una empresa con su cuenta de Tinkazo:
   * el sello lo trae el portero, así que el aparato que lo pidió puede no volver, y el show se hace desde el otro con el mismo sorteo.
   */
  async cambiarToken(
    cuenta: string,
    huellaNueva: string,
    gen: number,
  ): Promise<Resultado<{ fase: Fase; vence: number }>> {
    if (!this.dato("huella") || !this.esCampana()) return { ok: false, motivo: "no-existe" };
    if (!/^[0-9a-f]{64}$/.test(huellaNueva) || !Number.isSafeInteger(gen) || gen < 1) return { ok: false, motivo: "forma" };
    const organizadora = this.dato("organizadora") ?? this.dato("duena");
    if (organizadora === null || !iguales(organizadora, cuenta)) return { ok: false, motivo: "no-existe" };
    const fase = this.dato("fase");
    if (!esFase(fase)) return { ok: false, motivo: "no-existe" };
    if (fase === "sellada" && this.dato("duena") === null) return { ok: false, motivo: "sellada" };
    if (!(gen > Number(this.dato("gen") ?? 0))) return { ok: false, motivo: "vieja" };
    this.ctx.storage.sql.exec(
      "INSERT INTO sala (k, v) VALUES ('huella', ?), ('gen', ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v",
      huellaNueva,
      String(gen),
    );
    // La pantalla que estaba presentada deja de valer: su token ya no es el de la sala.
    for (const ws of this.ctx.getWebSockets()) {
      if ((ws.deserializeAttachment() as Presentacion | null)?.ok) {
        try {
          ws.close(4001, "tomada");
        } catch {
          /* ya cerrado */
        }
      }
    }
    // Con el sorteo hecho, donde los premios esperan más que la sala, el panel abre hasta el último día si falta mandar alguno.
    const hasta = this.hastaQueSeManden();
    return { ok: true, fase, vence: hasta ?? (await this.ctx.storage.getAlarm()) ?? Date.now() };
  }

  /** Cambia la fase dentro de las transiciones permitidas y conserva el cierre si no se manda uno nuevo. */
  async ponerFase(token: string, fase: Fase, cierraMs: number | null): Promise<Resultado> {
    if (!this.esCampana()) return { ok: false, motivo: "no-existe" };
    if (!(await this.tokenValido(token))) return { ok: false, motivo: "token" };
    const actual = this.dato("fase");
    if (!esFase(actual)) return { ok: false, motivo: "no-existe" };
    if (fase === "sellada" || !cambioValido(actual, fase)) return { ok: false, motivo: "transicion" };
    if (this.seEstaSellando()) return { ok: false, motivo: "sellandose" };
    let cierre = Number(this.dato("cierra"));
    if (cierraMs !== null && fase === "abierta") {
      if (!cierreValido(cierraMs, Date.now())) return { ok: false, motivo: "forma" };
      cierre = cierraMs;
      this.ctx.storage.sql.exec(
        "INSERT INTO sala (k, v) VALUES ('cierra', ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v",
        String(cierre),
      );
    } else if (fase === "abierta" && Number.isSafeInteger(cierre) && cierre > 0 && cierre <= Date.now()) {
      // Sin hora nueva y con la que había ya vencida, el alta contesta «cerrada» a todos: la sala no puede quedar abierta
      // para quien organiza y cerrada para los demás. Se rechaza y quien organiza tiene que poner una hora que valga.
      return { ok: false, motivo: "forma" };
    }
    this.ctx.storage.sql.exec(
      "INSERT INTO sala (k, v) VALUES ('fase', ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v",
      fase,
    );
    this.avisar({ t: "fase", fase, cierraMs: cierre });
    return { ok: true };
  }

  /**
   * Sella solo con los datos que el Worker ya leyó del contrato; la decisión y la escritura no tienen esperas. La hora se
   * toma acá, después de la última espera: la ronda del sello tiene que estar todavía por salir en el momento de sellar.
   */
  async sellarCampana(
    token: string,
    sorteo: string,
    sello: SelloEnLaRed,
  ): Promise<Resultado<{ evento: string | null; sorteoMs: number | null }>> {
    if (!this.dato("huella") || !this.esCampana()) return { ok: false, motivo: "no-existe" };
    if (!(await this.tokenValido(token))) return { ok: false, motivo: "token" };
    // El portero pudo traerlo antes que la página: es el mismo sello y ya está.
    const yaEsta = this.dato("duena") !== null && (this.dato("fase") === "sellada" || this.dato("fase") === "sorteada") && this.dato("sorteo") === sorteo;
    const r = yaEsta ? ({ ok: true } as const) : sellarEnCampana(this.sql, sorteo, sello, Date.now());
    if (!r.ok) return r;
    if (!yaEsta) this.avisar({ t: "fase", fase: "sellada" });
    // El evento y la hora del sorteo salen del texto firmado, nunca de la clave `sorteo`, que ahora guarda el número del sorteo.
    const delTexto = eventoYSorteoDelTexto(this.dato("campana"));
    return { ok: true, evento: delTexto?.evento ?? null, sorteoMs: delTexto?.sorteoMs ?? null };
  }

  /** Guarda las cuentas que la propia sala traduce desde los índices leídos en la red. */
  async guardarResultadoDeCampana(
    token: string,
    datos: { sorteo: string; ganadores: readonly number[]; numWinners: number; comprobante: string; /** El id de esta sala, que ella no conoce. */ sala?: string },
  ): Promise<Resultado<{ primera: boolean; correo: AvisoDeLaSala; duenas: boolean }>> {
    if (!this.dato("huella") || !this.esCampana()) return { ok: false, motivo: "no-existe" };
    if (!(await this.tokenValido(token))) return { ok: false, motivo: "token" };
    // Ya quedó solo lo de los premios: la lista no está, y el resultado de ese sorteo se guardó antes de borrarla. No hay nada que escribir.
    if (quedoLoJusto(this.sql) && this.dato("sorteo") === datos.sorteo) {
      return { ok: true, primera: false, correo: { cuentas: [], empresa: "", premios: [] }, duenas: false };
    }
    const r = guardarResultadoEnCampana(this.sql, datos);
    if (!r.ok) return r;
    const duenas = this.esperaASuDuena() && datos.sala !== undefined;
    if (duenas) empezarAEsperar(this.sql, datos.sala as string, Date.now());
    this.avisar({ t: "fase", fase: "sorteada" });
    // Las cuentas a las que se les escribe las reserva la propia sala, de lo que guardó, en este mismo bloque sin esperas.
    // Con el correo apagado no reserva nada, así que un interruptor que se prende después todavía puede avisar.
    // Cada una sale con la versión del correo que le toca: la B para todas con CORREO_VERSION en "2", o para quien mandó su marca
    // de correo confirmado si la marca está prendida. Sin nada de eso, la A, que es cierta siempre.
    const paraTodas = versionDelCorreo(this.env) === "2";
    // En una campaña de personas no hay a quién escribir: la línea no dice quién es y la sala no guarda su correo.
    const cuentas = correoPrendido(this.env) && !this.esDePersonas()
      ? reservarAvisosPorCorreo(this.sql, Date.now(), { marca: marcaDeCorreoPrendida(this.env) }).map((c) =>
          paraTodas ? { ...c, confirmo: true as const } : c,
        )
      : [];
    const campana = cuentas.length > 0 ? datosDeLaCampana(this.dato("campana")) : { empresa: "", premios: [] };
    return { ...r, correo: { cuentas, ...campana }, duenas };
  }

  /**
   * Deja la marca de una cuenta en "hecha" cuando su aviso por correo ya se intentó. Solo la llama el Worker, nunca un
   * pedido de afuera, y solo cambia una reserva que ya existe: no crea marcas ni guarda nada de la persona.
   */
  async cerrarAvisoDeCorreo(cuenta: string): Promise<void> {
    const vale = esCuentaValida(cuenta) || (esLineaDePersona(cuenta) && this.esDePersonas());
    if (!vale) return;
    cerrarAvisoPorCorreo(this.sql, cuenta);
  }

  /** El resultado público del evento. Antes del sorteo se distingue de una sala que no existe. */
  async resultadoDeCampana(): Promise<
    Resultado<{ sorteo: string; ganadoras: string[]; comprobante: string }>
  > {
    if (!this.dato("huella") || !this.esCampana()) return { ok: false, motivo: "no-existe" };
    const ganadoras = ganadorasGuardadas(this.sql);
    const sorteo = this.dato("sorteo");
    const comprobante = this.dato("comprobante");
    if (ganadoras.length === 0 || sorteo === null || comprobante === null) {
      return { ok: false, motivo: "sin-resultado" };
    }
    return { ok: true, sorteo, ganadoras, comprobante };
  }

  /** El Worker necesita la red antes de consultar el contrato; este dato no modifica la sala. */
  async redDeCampana(): Promise<Resultado<{ red: "mainnet" | "testnet" }>> {
    if (!this.dato("huella") || !this.esCampana()) return { ok: false, motivo: "no-existe" };
    const red = this.red();
    if (red === null) return { ok: false, motivo: "no-existe" };
    return { ok: true, red };
  }

  /** Un alta o una corrección. Las reglas y el SQL viven en `nombres.ts`, que se prueba en Node. */
  async sumar(cuerpo: string): Promise<Resultado<{ n: number; creada: boolean; r?: number[] }>> {
    if (!this.dato("huella")) return { ok: false, motivo: "no-existe" };
    // En campaña solo se anota por el alta con sesión verificada: el token no abre otra puerta ni saca a nadie sin motivo.
    if (this.esCampana()) return { ok: false, motivo: "campana" };
    // Cerrada la lista no entra nadie más (juegos interactivos): la respuesta sería «cerrada» de todos modos.
    if (this.estadoDeLista() === "cerrada") return { ok: false, motivo: "cerrada" };
    const r = await anotarNombre(this.sql, cuerpo, this.dato("forma") === FORMA_NOMBRES, () => this.porMinuto.intentar(Date.now()));
    if (!r.ok) return r;
    for (const aviso of r.avisos) this.avisar(aviso);
    return r;
  }

  /** Los nombres de `desde` en adelante, para quien tiene el token: la pantalla que se recargó, o que consulta cada 3 s. */
  async leer(token: string, desde: number): Promise<Resultado<{ nombres: NombreDeSala[] }>> {
    if (!this.dato("huella")) return { ok: false, motivo: "no-existe" };
    if (!(await this.tokenValido(token))) return { ok: false, motivo: "token" };
    return { ok: true, nombres: leerNombres(this.sql, desde, this.dato("forma") === FORMA_NOMBRES) };
  }

  /** Saca un nombre, también del objeto. */
  async quitar(token: string, n: number): Promise<Resultado> {
    if (!this.dato("huella")) return { ok: false, motivo: "no-existe" };
    if (!(await this.tokenValido(token))) return { ok: false, motivo: "token" };
    this.ctx.storage.sql.exec("DELETE FROM nombres WHERE n = ?", n);
    this.avisar({ t: "quitado", n });
    return { ok: true };
  }

  /**
   * El celular que se anotó elige su personaje. Reconocerlo es lo único que espera: de ahí en más todo va en un tramo, así que la fila que se
   * lee es la que se cambia. Sin nada elegido, solo mira lo suyo. Se elige con la lista abierta: así, con una lectura después de cerrarla, la
   * pantalla tiene los mismos que los celulares. Es solo de las campañas: en una sala de juegos la pantalla grande no dibuja a nadie.
   * `entiendeMira`: la página sabe que el celular que alguien dejó por otro la dibuja y no elige. Una publicada antes ofrecería elegir, y lo
   * elegido no llegaría.
   */
  async elegirPersonaje(llave: string, cuenta: string | null, p: string | null, entiendeMira = false): Promise<Resultado<{ mio?: MiPersonaje }>> {
    if (!this.dato("huella") || !this.esCampana()) return { ok: false, motivo: "no-existe" };
    const huella = await huellaDeLlave(llave);
    if ((cuenta === null) !== this.esDePersonas()) return { ok: false, motivo: "forma" };
    const suya = filaDelCelular(this.sql, huella, cuenta);
    const fila = suya ?? (entiendeMira && cuenta === null && p === null ? filaQueMira(this.sql, huella) : null);
    if (fila === null) return { ok: false, motivo: "no-esta" };
    if (!this.ritmoDePersonajes.intentar(fila.n, Date.now())) return { ok: false, motivo: "rapido" };
    if (p === null) return { ok: true, mio: { ...miPersonaje(this.sql, fila), ...(suya === null ? { mira: true as const } : {}) } };
    if (this.dato("fase") !== "abierta") return { ok: false, motivo: "fase" };
    guardarPersonaje(this.sql, fila.n, p);
    return { ok: true };
  }

  /** Los personajes elegidos, para la pantalla de quien organiza. */
  async personajesDeCampana(token: string): Promise<Resultado<{ personajes: PersonajeDeLinea[] }>> {
    if (!this.dato("huella") || !this.esCampana()) return { ok: false, motivo: "no-existe" };
    if (!(await this.tokenValido(token))) return { ok: false, motivo: "token" };
    return { ok: true, personajes: personajesDeLasLineas(this.sql) };
  }

  /** El estado de la lista: «abierta» si nunca se cerró. */
  private estadoDeLista(): EstadoDeLista {
    return this.dato("estado") === "cerrada" ? "cerrada" : "abierta";
  }

  /** La ronda compartida que decide, o `null` si la pantalla todavía no la mandó. */
  private ronda(): RondaDeSala | null {
    const crudo = this.dato("ronda");
    if (!crudo) return null;
    try {
      return validarRondaDeSala(JSON.parse(crudo));
    } catch {
      return null;
    }
  }

  /** La configuración del registro de equipos, o null si todavía no se armó. */
  private config(): ConfigEquipos | null {
    const crudo = this.dato("config");
    if (!crudo) return null;
    try {
      return validarConfigEquipos(JSON.parse(crudo));
    } catch {
      return null;
    }
  }

  /** Quien organiza arma (o rearma) el registro: con qué modo y con qué cuenta del evento. */
  async configurar(token: string, config: ConfigEquipos): Promise<Resultado> {
    if (!this.dato("huella")) return { ok: false, motivo: "no-existe" };
    // En campaña solo se anota por el alta con sesión verificada: el token no abre otra puerta ni saca a nadie sin motivo.
    if (this.esCampana()) return { ok: false, motivo: "campana" };
    if (!(await this.tokenValido(token))) return { ok: false, motivo: "token" };
    this.crearTablaDeEquipos();
    this.ctx.storage.sql.exec("INSERT INTO sala (k, v) VALUES ('config', ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v", JSON.stringify(config));
    return { ok: true };
  }

  /** Lo que ve cualquiera con el enlace: cómo es el registro y cuántos equipos van. Nada de nombres. */
  async publico(): Promise<Resultado<{ config: ConfigEquipos | null; equipos: number }>> {
    if (!this.dato("huella")) return { ok: false, motivo: "no-existe" };
    // Una campaña contesta como una sala sin registro de equipos: lo suyo se lee por `campana/estado`, que es público a propósito.
    if (this.esCampana()) return { ok: true, config: null, equipos: 0 };
    let equipos = 0;
    try {
      equipos = this.ctx.storage.sql.exec<{ c: number }>("SELECT COUNT(*) AS c FROM equipos").one().c;
    } catch {
      /* sala anterior a los equipos */
    }
    return { ok: true, config: this.config(), equipos };
  }

  private siguienteVersion(): number {
    return siguienteVersion(this.sql);
  }

  /**
   * Un equipo de un celular. La misma cuenta otra vez, con la misma llave, cambia los datos del equipo, no lo duplica:
   * conserva su número y su estado. Con la cuenta anterior (la página avisa que corrige) la fila se mueve a la cuenta
   * nueva si la llave es la misma: aceptada, en el modo con sorteo propio vuelve a solicitud, porque la aceptación era
   * de la cuenta anterior; con el cupón ya entregado se rechaza con cupon. Si la cuenta nueva ya tenía fila del mismo
   * celular, se queda esa y la de la cuenta anterior se quita y se avisa como equipo quitado. Con otra llave (o sin ella) se rechaza y
   * lo que estaba queda igual.
   */
  async anotarEquipo(cuenta: string, d: string | undefined, llave: string, ip: string, correccion?: string): Promise<Resultado<{ n: number; estado: EstadoEquipo; cuenta: string }>> {
    if (!this.dato("huella")) return { ok: false, motivo: "no-existe" };
    // En campaña solo se anota por el alta con sesión verificada: el token no abre otra puerta ni saca a nadie sin motivo.
    if (this.esCampana()) return { ok: false, motivo: "campana" };
    const config = this.config();
    if (!config) return { ok: false, motivo: "sin-registro" };
    const r = await anotarEnRegistro(
      this.sql,
      { cuenta, ...(d !== undefined ? { d } : {}), llave, ip, ahora: Date.now(), modo: config.modo, ...(correccion ? { correccion } : {}) },
      () => this.equiposPorMinuto.intentar(Date.now()),
    );
    if (!r.ok) return r;
    // Si la corrección cayó en una cuenta que ya tenía fila, la de la cuenta anterior se quitó: la pantalla la saca
    // igual que cuando quien organiza quita un equipo.
    if (r.quitado !== undefined) this.avisar({ t: "equipo-quitado", n: r.quitado });
    // La cuenta con que quedó: la que vino, o la que ya había puesto el equipo si vino su nombre provisorio.
    this.avisar({ t: "equipo", v: r.v, n: r.n, cuenta: r.cuenta, d: r.d, estado: r.estado });
    return { ok: true, n: r.n, estado: r.estado, cuenta: r.cuenta };
  }

  /** Los equipos que cambiaron desde la versión `desde`, para quien tiene el token. */
  async leerEquipos(token: string, desde: number): Promise<Resultado<{ equipos: { n: number; cuenta: string; d: string; estado: string; v: number }[] }>> {
    if (!this.dato("huella")) return { ok: false, motivo: "no-existe" };
    if (!(await this.tokenValido(token))) return { ok: false, motivo: "token" };
    let equipos: { n: number; cuenta: string; d: string; estado: string; v: number }[] = [];
    try {
      equipos = this.ctx.storage.sql
        .exec<{ n: number; cuenta: string; d: string; estado: string; v: number }>("SELECT n, cuenta, d, estado, v FROM equipos WHERE v > ? ORDER BY v LIMIT ?", desde, MAX_EQUIPOS)
        .toArray();
    } catch {
      /* sala anterior a los equipos */
    }
    return { ok: true, equipos };
  }

  /** En qué punto está el equipo de esta cuenta. Lo pregunta el celular de su encargado. */
  async equipoDe(cuenta: string): Promise<Resultado<{ n: number; estado: string; cuenta: string }>> {
    if (!this.dato("huella")) return { ok: false, motivo: "no-existe" };
    // En una campaña las anotadas son personas: con solo el id de la sala no se dice nada de nadie, ni que está ni su número.
    // Contesta igual que una sala sin ese equipo. Cada celular consulta lo suyo por `campana/yo`, con su llave.
    if (this.esCampana()) return { ok: false, motivo: "no-existe" };
    let fila: { n: number; estado: string; cuenta: string } | null = null;
    try {
      // Por un nombre provisorio que ya tiene su cuenta contesta el equipo, con la cuenta que puso (issue 575).
      fila = equipoDeCuenta(this.sql, cuenta);
    } catch {
      /* sala anterior a los equipos */
    }
    return fila ? { ok: true, n: fila.n, estado: fila.estado, cuenta: fila.cuenta } : { ok: false, motivo: "no-existe" };
  }

  /** Quien organiza cambia el punto en que está un equipo: lo ve el celular de su encargado. */
  async cambiarEstado(token: string, n: number, estado: EstadoEquipo): Promise<Resultado> {
    if (!this.dato("huella")) return { ok: false, motivo: "no-existe" };
    // En campaña solo se anota por el alta con sesión verificada: el token no abre otra puerta ni saca a nadie sin motivo.
    if (this.esCampana()) return { ok: false, motivo: "campana" };
    if (!(await this.tokenValido(token))) return { ok: false, motivo: "token" };
    const sql = this.ctx.storage.sql;
    let fila: { cuenta: string; d: string } | undefined;
    try {
      fila = sql.exec<{ cuenta: string; d: string }>("SELECT cuenta, d FROM equipos WHERE n = ?", n).toArray()[0];
    } catch {
      /* sala anterior a los equipos */
    }
    if (!fila) return { ok: false, motivo: "no-existe" };
    const v = this.siguienteVersion();
    sql.exec("UPDATE equipos SET estado = ?, v = ? WHERE n = ?", estado, v, n);
    this.avisar({ t: "equipo", v, n, cuenta: fila.cuenta, d: fila.d, estado });
    return { ok: true };
  }

  /** Saca un equipo, también del objeto. */
  async quitarEquipo(token: string, n: number): Promise<Resultado> {
    if (!this.dato("huella")) return { ok: false, motivo: "no-existe" };
    // En campaña solo se anota por el alta con sesión verificada: el token no abre otra puerta ni saca a nadie sin motivo.
    if (this.esCampana()) return { ok: false, motivo: "campana" };
    if (!(await this.tokenValido(token))) return { ok: false, motivo: "token" };
    try {
      quitarDelRegistro(this.sql, n);
    } catch {
      /* sala anterior a los equipos */
    }
    this.avisar({ t: "equipo-quitado", n });
    return { ok: true };
  }

  /**
   * La pantalla comparte la ronda que decide (la del sello, o la de ejemplo del stand): los celulares
   * la leen por `GET /vivo` y calculan su resultado personal. Se puede volver a mandar (la pantalla
   * re-sella): la última es la que vale.
   */
  async fijarRonda(token: string, ronda: RondaDeSala): Promise<Resultado> {
    if (!this.dato("huella")) return { ok: false, motivo: "no-existe" };
    if (!(await this.tokenValido(token))) return { ok: false, motivo: "token" };
    this.ctx.storage.sql.exec("INSERT INTO sala (k, v) VALUES ('ronda', ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v", JSON.stringify(ronda));
    this.avisar({ t: "ronda", ...ronda });
    return { ok: true };
  }

  /** Quien organiza cierra la lista desde la pantalla: no entra nadie más, y los celulares lo ven. */
  async cerrarLista(token: string): Promise<Resultado> {
    if (!this.dato("huella")) return { ok: false, motivo: "no-existe" };
    if (!(await this.tokenValido(token))) return { ok: false, motivo: "token" };
    if (this.estadoDeLista() === "cerrada") return { ok: true };
    this.ctx.storage.sql.exec("INSERT INTO sala (k, v) VALUES ('estado', 'cerrada') ON CONFLICT(k) DO UPDATE SET v = excluded.v");
    this.avisar({ t: "lista-cerrada" });
    return { ok: true };
  }

  /**
   * Lo que mira el celular del participante, sin token: la lista cifrada, el estado y la ronda compartida. `ns` son los
   * números que siguen en la sala: el celular que ya vio uno que falta sabe que lo quitaron, y su lista queda igual a
   * la que se sella.
   */
  async vivo(
    desde: number,
  ): Promise<Resultado<{ hay: number; estado: EstadoDeLista; ronda: RondaDeSala | null; ns: number[]; nombres: { n: number; d: string }[] }>> {
    if (!this.dato("huella")) return { ok: false, motivo: "no-existe" };
    const nombres = this.ctx.storage.sql
      .exec<{ n: number; d: string }>("SELECT n, d FROM nombres WHERE n > ? ORDER BY n LIMIT ?", desde, MAX_NOMBRES)
      .toArray();
    const ns = this.ctx.storage.sql.exec<{ n: number }>("SELECT n FROM nombres ORDER BY n").toArray().map((f) => f.n);
    return { ok: true, hay: ns.length, estado: this.estadoDeLista(), ronda: this.ronda(), ns, nombres };
  }

  /** Cierra la sala: avisa a la pantalla, suelta los sockets y borra todo, la alarma también. */
  async cerrar(token: string): Promise<Resultado> {
    if (!this.dato("huella")) return { ok: false, motivo: "no-existe" };
    if (!(await this.tokenValido(token))) return { ok: false, motivo: "token" };
    await this.borrarTodo("cerrada");
    return { ok: true };
  }

  private soltarPantallas(motivo: string): void {
    for (const ws of this.ctx.getWebSockets()) {
      try {
        ws.close(1000, motivo);
      } catch {
        /* ya cerrado */
      }
    }
  }

  private async borrarTodo(motivo: string): Promise<void> {
    this.soltarPantallas(motivo);
    // De quién eran sus premios se borra con ella. Si justo no se puede, esas filas vencen a los 7 días del sorteo (`soltarVencidos`).
    const sala = this.dato("id");
    if (sala !== null) await this.cupos().soltarPremios(sala).catch(() => registrar("premios-con-duena", { codigo: "soltar" }));
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
    this.personasRecordado = null;
    this.basesSinPerfilRecordado = null;
  }

  /**
   * Al vencer la vida de la sala no queda nada: 10 h en una sala común y 24 h en una campaña. La excepción es una campaña donde el premio
   * es de la persona y falta mandar alguno: se borra todo menos lo justo de esos, hasta 7 días después del sorteo (`premio-siete-dias.ts`).
   */
  override async alarm(): Promise<void> {
    if (!(await this.seguirEsperando())) await this.borrarTodo("vencida");
  }

  private async seguirEsperando(): Promise<boolean> {
    if (this.dato("fase") !== "sorteada" || !this.esperaASuDuena()) return false;
    const hasta = hastaCuando(this.sql);
    if (hasta === null) return false;
    if (Date.now() >= hasta) {
      // Un pago apartado sobre la hora todavía puede entrar: borrarla ahora dejaría sin saber si salió. Ya no se aparta ninguno más.
      const libre = hastaQueNoEntreNinguno(this.sql);
      if (Date.now() >= libre) return false;
      await this.ctx.storage.setAlarm(libre);
      return true;
    }
    await this.anotarDuenas();
    await this.ponerAlDiaLosPremios();
    if (this.dato("huella") === null) return true;
    const faltan = pendientes(this.sql, ganadorasGuardadas(this.sql));
    if (faltan.length === 0) return false;
    this.soltarPantallas("vencida");
    dejarLoJusto(this.sql, faltan);
    await this.ctx.storage.setAlarm(proximaMirada(this.sql, Date.now(), hasta));
    return true;
  }

  /** Manda un mensaje a la pantalla presentada. */
  private avisar(m: object): void {
    const texto = JSON.stringify(m);
    for (const ws of this.ctx.getWebSockets()) {
      if ((ws.deserializeAttachment() as Presentacion | null)?.ok) {
        try {
          ws.send(texto);
        } catch {
          /* el socket se cae solo */
        }
      }
    }
  }

  /** La pantalla abre un WebSocket. El token no va en la dirección: va en el primer mensaje. */
  override async fetch(req: Request): Promise<Response> {
    if (req.headers.get("Upgrade")?.toLowerCase() !== "websocket") return new Response("Se esperaba un WebSocket.", { status: 426 });
    if (!this.dato("huella")) return new Response("No existe.", { status: 404 });
    const ahora = Date.now();
    const abiertos = this.ctx.getWebSockets();
    if (abiertos.length >= MAX_SOCKETS) {
      // Hay lugar si alguno lleva callado más de lo que se permite sin presentarse.
      let libre = false;
      for (const ws of abiertos) {
        const p = ws.deserializeAttachment() as Presentacion | null;
        if (!p?.ok && ahora - (p?.desde ?? 0) > PRESENTARSE_MS) {
          ws.close(4408, "sin presentarse");
          libre = true;
        }
      }
      if (!libre) return new Response("Demasiadas conexiones.", { status: 429 });
    }
    const [cliente, servidor] = Object.values(new WebSocketPair()) as [WebSocket, WebSocket];
    this.ctx.acceptWebSocket(servidor);
    servidor.serializeAttachment({ ok: false, desde: ahora } satisfies Presentacion);
    return new Response(null, { status: 101, webSocket: cliente });
  }

  override async webSocketMessage(ws: WebSocket, mensaje: ArrayBuffer | string): Promise<void> {
    let m: { t?: unknown; token?: unknown } = {};
    try {
      m = JSON.parse(typeof mensaje === "string" ? mensaje : new TextDecoder().decode(mensaje)) as typeof m;
    } catch {
      /* no es JSON */
    }
    const estado = ws.deserializeAttachment() as Presentacion | null;
    if (m.t === "hola" && typeof m.token === "string" && (await this.tokenValido(m.token))) {
      // Una sola pantalla a la vez: la que se presenta desplaza a la anterior.
      for (const otro of this.ctx.getWebSockets()) {
        if (otro !== ws && (otro.deserializeAttachment() as Presentacion | null)?.ok) otro.close(4000, "reemplazada");
      }
      ws.serializeAttachment({ ok: true, desde: estado?.desde ?? Date.now() } satisfies Presentacion);
      const hay = this.ctx.storage.sql.exec<{ c: number }>("SELECT COUNT(*) AS c FROM nombres").one().c;
      // La pantalla que se recarga se pone al día: cuántos van, el estado de la lista y la ronda compartida (si ya se mandó).
      ws.send(JSON.stringify({ t: "listo", hay, estado: this.estadoDeLista(), ronda: this.ronda() }));
      return;
    }
    // Cualquier otra cosa antes de presentarse es un error; después, no se espera nada.
    if (!estado?.ok) ws.close(4401, "token");
  }

  override async webSocketClose(ws: WebSocket, codigo: number, razon: string): Promise<void> {
    try {
      ws.close(codigo >= 1000 && codigo < 5000 && codigo !== 1005 && codigo !== 1006 ? codigo : 1000, razon);
    } catch {
      /* ya cerrado */
    }
  }

  override async webSocketError(ws: WebSocket): Promise<void> {
    try {
      ws.close(1011, "error");
    } catch {
      /* ya cerrado */
    }
  }
}

/* --------------------------------------------------------------- el Worker */

const CABECERAS_PAGINA = {
  "Content-Type": "text/html; charset=utf-8",
  "Cache-Control": "public, max-age=60",
  "X-Content-Type-Options": "nosniff",
  "X-Robots-Tag": "noindex, nofollow",
  "Referrer-Policy": "no-referrer",
  // Solo lo suyo: ningún otro origen, ni de imágenes, ni de scripts, ni de conexiones.
  "Content-Security-Policy":
    "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; img-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
};

function bearer(req: Request): string {
  return (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
}

const ES_SORTEO = /^[0-9]{1,20}$/;

/** Los puntos de entrada de la red de la campaña, en el orden en que se prueban. */
/**
 * Busca el correo de las cuentas que la sala reservó y les manda el aviso. Todo se traga: lo que falla deja solo un código
 * fijo en el registro, nunca un correo, un nombre ni una cuenta.
 */
async function avisarGanadorasPorCorreo(
  env: Env,
  red: "mainnet" | "testnet",
  aviso: AvisoDeLaSala,
  terminada: (cuenta: string) => Promise<void>,
): Promise<void> {
  try {
    if (!correoPrendido(env) || !env.CORREO || !env.CORREO_DE || !env.POLLAR_SECRETO) return;
    await avisarPorCorreo({
      aviso,
      enlace: enlaceDeRecibir(red),
      llamar: llamarAlProveedor(env.POLLAR_SECRETO, (u, i) => fetch(u, i)),
      mensajero: mensajeroDeCloudflare(env.CORREO, env.CORREO_DE, registrar),
      registrar,
      terminada,
    });
  } catch {
    registrar("correo-envio", { codigo: "inesperado" });
  }
}

/**
 * Le avisa por correo a quien organiza que su campaña se abrió en otra compu. Todo se traga: lo que falla deja solo un código
 * fijo en el registro, nunca la dirección, el nombre ni la cuenta. Sale aparte de la respuesta y solo con el aviso prendido.
 */
async function avisarTomaPorCorreo(env: Env, sesion: string, aviso: AvisoDeToma): Promise<void> {
  try {
    if (!correoDeTomaPrendido(env) || !env.CORREO || !env.CORREO_DE) return;
    if (aviso.persona !== undefined) {
      const suyo = await env.CUPOS.get(env.CUPOS.idFromName("cupos")).correoDeLaCampana(aviso.persona, aviso.evento);
      if (suyo === null) {
        registrar("correo-toma", { codigo: "sin-correo" });
        return;
      }
      const { correo, idioma } = suyo;
      const contenido = textoDelCorreoDeToma(idioma, { nombre: "", empresa: aviso.empresa, hora: horaDeLaToma(aviso.ahora, aviso.zona, idioma) });
      const salio = await mensajeroDeCloudflare(env.CORREO, env.CORREO_DE, registrar).mandar(correo, contenido);
      registrar("correo-toma", { codigo: salio ? "enviado" : "no-salio" });
      return;
    }
    const proveedor = pollarDeLaSala(env);
    if (!proveedor) return;
    // La sesión que acaba de pasar la verificación sigue en la memoria del proveedor: no vuelve a llamar a nadie.
    const quien = await proveedor.verificar(sesion);
    if (!quien.ok) {
      registrar("correo-toma", { codigo: "sesion" });
      return;
    }
    const persona = await proveedor.datosParaCorreo(quien.usuario);
    if (!persona) {
      registrar("correo-toma", { codigo: "sin-ficha" });
      return;
    }
    const idioma = persona.idioma ?? "es";
    const contenido = textoDelCorreoDeToma(idioma, {
      nombre: persona.nombre,
      empresa: aviso.empresa,
      hora: horaDeLaToma(aviso.ahora, aviso.zona, idioma),
    });
    const salio = await mensajeroDeCloudflare(env.CORREO, env.CORREO_DE, registrar).mandar(persona.correo, contenido);
    registrar("correo-toma", { codigo: salio ? "enviado" : "no-salio" });
  } catch {
    registrar("correo-toma", { codigo: "inesperado" });
  }
}

/** Lo que la sala le pregunta al portero por una empresa con su cuenta de Tinkazo, o null si está apagado. */
const propiaDeLaSala = (env: Env): Propia | null => propiaDe(env, (u, i) => fetch(u, i));

/** Le pregunta al portero con qué cuentas puede cerrar la dueña de esa sala y las guarda en ella. Falso si no contestó. */
async function ponerCuentasAlDia(env: Env, id: string): Promise<boolean> {
  const sala = env.SALA.get(env.SALA.idFromName(id));
  const persona = await sala.personaDuena();
  if (persona === null) return true;
  const cuentas = await propiaDeLaSala(env)?.cuentas(persona);
  if (!cuentas) return false;
  await sala.ponerCuentasDeLaDuena(cuentas);
  return true;
}

/** Cuántas veces se le pregunta al portero por esas cuentas antes de decir que no se pudo comprobar un sello, y cuánto se espera. */
const PREGUNTAS_POR_UN_SELLO = 3;
const ENTRE_PREGUNTAS_MS = 700;

/**
 * Sella con lo que dijo la red. Si quien selló no está entre las cuentas que la sala conoce de la dueña, se le pregunta al portero antes de
 * rechazar: pudo preparar un aparato recién. Sin respuesta es `red`, que se prueba de nuevo: nunca se rechaza un sello bueno por eso.
 */
async function sellarConLaDuena(env: Env, id: string, token: string, sorteo: string, sello: SelloEnLaRed) {
  const sala = env.SALA.get(env.SALA.idFromName(id));
  const r = await sala.sellarCampana(token, sorteo, sello);
  if (r.ok || r.motivo !== "organizador-distinto" || (await sala.personaDuena()) === null) return r;
  for (let i = 0; i < PREGUNTAS_POR_UN_SELLO; i++) {
    if (i > 0) await new Promise((listo) => setTimeout(listo, ENTRE_PREGUNTAS_MS));
    if (await ponerCuentasAlDia(env, id)) return sala.sellarCampana(token, sorteo, sello);
  }
  return "red" as const;
}

/**
 * De quién es una campaña que no nombra a nadie: la persona que la activó con su cuenta de Tinkazo o, en una firmada a mano con premio en
 * mano, la de la sesión que la trae, si el portero la deja cerrar ese evento. Null si no es de nadie, como siempre.
 */
async function personaDeLaCampana(env: Env, c: CampanaFirmada, sesion: unknown): Promise<string | null> {
  const propia = propiaDeLaSala(env);
  if (propia === null || c.organizadora !== null || !conPremioEnMano(c.texto)) return null;
  const activo = await env.CUPOS.get(env.CUPOS.idFromName("cupos")).personaQueActivo(c.evento, c.texto, c.firma);
  if (activo !== null || !esSesionPropia(sesion)) return activo;
  const quien = await propia.quien({ sesion, empezar: c.evento });
  if (!quien.ok) return null;
  return (await propia.permiso({ persona: quien.persona, evento: c.evento, sorteo: c.sorteoMs, premios: c.premios })) === "ok" ? quien.persona : null;
}

/** Lo que las rutas de Tus campañas le piden al resto del Worker, armado con los objetos de verdad. */
function depsDeTus(env: Env, ip: string, ahora: number): DepsDeTus {
  const cupos = env.CUPOS.get(env.CUPOS.idFromName("cupos"));
  return {
    verificar: {
      ip,
      ahora,
      proveedor: pollarDeLaSala(env),
      propia: propiaDeLaSala(env),
      registrar,
      topes: {
        antes: (conexion, ficha, conocida) => cupos.cuentaAntes(conexion, ficha, conocida),
        rechazo: (conexion, ficha) => cupos.cuentaRechazo(conexion, ficha),
        tope: (cuenta, tipo) => cupos.cuentaTope(cuenta, tipo),
      },
    },
    cupos: {
      campanasDeCuenta: (cuenta) => cupos.campanasDeCuenta(cuenta),
      campanaDeCuenta: (cuenta, evento) => cupos.campanaDeCuenta(cuenta, evento),
      prepararToma: (cuenta, evento, huella) => cupos.prepararToma(cuenta, evento, huella),
      confirmarToma: (evento, gen) => cupos.confirmarToma(evento, gen),
      reescribirHuella: (evento, sala, huella) => cupos.reescribirHuella(evento, sala, huella),
      reservarCorreoDeToma: (evento) => cupos.reservarCorreoDeToma(evento),
      sinAbrir: (cuenta) => cupos.sinAbrir(cuenta),
    },
    conLugares: lugaresPrendidos(env),
    sala: (id) => env.SALA.get(env.SALA.idFromName(id)),
    // Antes de leer, se mira de quién son las salas anteriores a la dueña (hasta 10 por pedido).
    barrer: () => barrerSalasViejas(puertoDeBarrido(env, cupos)),
    nuevoToken: () => base64url(crypto.getRandomValues(new Uint8Array(16))),
    huellaDe: sha256Hex,
    avisoDeTomaPrendido: correoDeTomaPrendido(env),
    // Una inscripción que Tinkazo devolvió no entrega su archivo: se le pregunta al portero (solo lectura, falla abierta).
    devuelto: (evento, texto) => seDevolvio(depsDeDevueltos(env), evento, texto),
  };
}

/** Con qué se sabe si un evento se devolvió. Lo anotado se lee y se escribe con los lugares prendidos, y en su propia ruta (`lugar.ts`). */
function depsDeDevueltos(env: Env, deLugar = false): Pick<DepsDeActivar, "env" | "f" | "registrar"> & { topes: Pick<DepsDeActivar["topes"], "fueDevuelto" | "marcarDevuelto"> } {
  const cupos = env.CUPOS.get(env.CUPOS.idFromName("cupos"));
  const topes = lugaresPrendidos(env) || deLugar
    ? { fueDevuelto: (evento: string) => cupos.fueDevuelto(evento), marcarDevuelto: (evento: string) => cupos.marcarDevuelto(evento) }
    : {};
  return { env, f: (u, i) => fetch(u, i), registrar, topes };
}

/** Lo que activar (y con `deLugar`, apartar el lugar antes de cobrar) le pide a este Worker: los topes, el proveedor de cuentas y la red. */
function depsDeActivar(env: Env, req: Request, deLugar = false): DepsDeActivar {
  const cupos = env.CUPOS.get(env.CUPOS.idFromName("cupos"));
  return {
    env,
    ahora: Date.now(),
    ip: req.headers.get("CF-Connecting-IP") ?? "sin-ip",
    f: (u, i) => fetch(u, i),
    proveedor: pollarDeLaSala(env),
    propia: propiaDeLaSala(env),
    topes: {
      ...depsDeDevueltos(env, deLugar).topes,
      antes: (ip, ficha) => cupos.activarAntes(ip, ficha, deLugar),
      rechazo: (ip, ficha) => cupos.activarRechazo(ip, ficha, deLugar),
      cuenta: (cuenta, evento) => cupos.activarCuenta(cuenta, evento),
      anotar: (cuenta, evento) => cupos.activarAnotar(cuenta, evento),
      nota: (nota, evento, cuentas) => cupos.activarNota(nota, evento, cuentas),
      formaDeLaNota: (nota, evento) => cupos.activarFormaDeLaNota(nota, evento),
      // Antes de decir de quién es un evento, se mira de quién son las salas anteriores a la dueña (hasta 10 por pedido).
      eventoLibre: async (cuenta, evento) => {
        await barrerSalasViejas(puertoDeBarrido(env, cupos));
        return cupos.eventoLibre(cuenta, evento);
      },
      horario: (h) => cupos.activarHorario(h),
      guardada: (cuenta, evento, texto) => cupos.activarGuardada(cuenta, evento, texto),
      guardarCampana: (h, campana, otroDia) => cupos.guardarCampana(h, campana, otroDia),
      eventoUsadoPropio: (persona, evento, horario) => cupos.eventoUsado(persona, evento, horario),
      sumaPagada: (cuenta, evento) => cupos.sumaPagada(cuenta, evento),
      ...(lugaresPrendidos(env) || deLugar
        ? {
            lugarPagado: (evento: EventoParaElLugar, suma: string) => cupos.lugarPagado(evento, suma),
            eventoUsado: (cuenta: string, evento: string, horario: HorarioParaActivar | null) => cupos.eventoUsado(cuenta, evento, horario),
          }
        : {}),
    },
    registrar,
  };
}

function rpcsDe(env: Env, red: "mainnet" | "testnet"): string[] {
  if (red === "testnet") return [deployments.testnet.rpcUrl];
  return (env.RPC_MAINNET ?? "")
    .split(",")
    .map((rpc) => rpc.trim())
    .filter((rpc) => rpc.length > 0);
}

/** El barrido de las salas anteriores a la dueña: pregunta el archivo público de cada una (`Sala.campana`) y anota lo que vio. */
function puertoDeBarrido(env: Env, cupos: Pick<Cupos, "pendientesDeBarrido" | "anotarBarrido">): PuertoDeBarrido {
  return {
    pendientes: () => cupos.pendientesDeBarrido(),
    campana: async (sala) => {
      const objeto = env.SALA.get(env.SALA.idFromName(sala));
      const r = await objeto.campana();
      if (!r.ok) return null;
      const resumen = await objeto.resumenDeCampana();
      return { texto: r.texto, firma: r.firma, sellada: resumen.viva && (resumen.fase === "sellada" || resumen.fase === "sorteada") };
    },
    anotar: (evento, sala, campana) => cupos.anotarBarrido(evento, sala, campana),
  };
}

/** El cuerpo de un pedido como JSON, o `null` si no es JSON o pasa del tope. */
async function leerJson(req: Request, tope: number): Promise<unknown> {
  const largo = Number(req.headers.get("Content-Length") ?? "NaN");
  if (!Number.isFinite(largo) || largo <= 0 || largo > tope) return null;
  try {
    return JSON.parse(await req.text());
  } catch {
    return null;
  }
}

const MOTIVOS: Record<string, number> = {
  "no-existe": 404,
  token: 403,
  llena: 429,
  rapido: 429,
  "sin-registro": 409,
  ajena: 409,
  cupon: 409,
  quitado: 409,
  ocupada: 409,
  repetido: 409,
  correcciones: 429,
  "cupo-conexion": 429,
  campana: 409,
  transicion: 409,
  cerrada: 409,
  pase: 409,
  quitada: 409,
  fase: 409,
  "lista-distinta": 409,
  "ganadores-distintos": 409,
  "organizador-distinto": 409,
  "ronda-pasada": 409,
  "sin-sorteo": 409,
  distinto: 409,
  "no-esta": 404,
  "no-gano": 400,
  "en-camino": 409,
  mandado: 409,
  "de-otro": 409,
  cambio: 409,
  reloj: 409,
  sobre: 409,
  "falta-codigo": 409,
  "codigo-no-es": 409,
  "se-escribe": 409,
  "muchos-codigos": 429,
  "muchos-cambios": 429,
  "sin-dueno": 409,
  sellandose: 409,
  "otro-correo": 409,
  "sin-correo": 409,
  "no-es-de-personas": 409,
  "sin-codigos": 500,
  "sin-billetera": 409,
  "personas-apagadas": 503,
  "personas-configuracion": 503,
  google: 502,
  rechazos: 429,
  sesion: 401,
  "otra-app": 403,
  "solo-google": 403,
  pollar: 502,
  "sin-pollar": 503,
};

function falla(r: { motivo: string; esperaS?: number; por?: string; con?: string }, h: Record<string, string>): Response {
  const espera = r.motivo === "cupo-conexion" || r.motivo === "rechazos" || r.motivo === "muchos-cambios" || r.motivo === "muchos-codigos";
  const extra =
    r.motivo === "rapido"
      ? { ...h, "Retry-After": "30" }
      : espera
        ? { ...h, "Retry-After": String(r.esperaS ?? 600) }
        : h;
  // `por` solo viene en una campaña de personas, con el tope `cupo-conexion`: dice si fue el de la persona o el de la conexión.
  return json({ error: r.motivo, ...(r.por !== undefined ? { por: r.por } : {}), ...(r.con !== undefined ? { con: r.con } : {}) }, MOTIVOS[r.motivo] ?? 400, extra);
}

/**
 * Lo que queda en el registro de una comprobación: qué dijo cada nodo, en el orden de las direcciones. Con el premio mandado o suelto, para
 * poder mirarlo después, y `confirmado` si lo soltó quien organiza con la prueba de un solo nodo. Si no se supo, solo cuando fue por un nodo:
 * que el pago todavía pueda entrar es lo normal.
 */
function registrarComprobado(como: Comprobado["como"], puesto: number, tx: string, { dijo, nodos }: LoQueSeVio, confirma: boolean): void {
  if (como === "en-camino" && nodos.every((n) => n === "todavia-puede" || n === "sin-hora")) return;
  const evento = como === "en-camino" ? "premio-sin-saber" : como === "no-salio" || como === "fallo" ? "premio-suelto" : "premio-comprobado";
  const confirmado = como === "no-salio" && dijo === "uno-dice-nunca" && confirma;
  registrar(evento, { como, puesto, pago: enElRegistro(tx), nodos: nodos.join(","), ...(confirmado ? { confirmado } : {}) });
}

/**
 * Comprueba un premio en camino: la sala dice por qué pago preguntar, la red contesta y la sala decide con la fila como esté al volver.
 * La red se mira acá y no en el objeto de la sala, que mientras tanto sigue atendiendo. En la red de prueba hay una sola dirección.
 */
async function comprobarPremio(env: Env, sala: ReturnType<Env["SALA"]["get"]>, token: string, puesto: number, tx: string, confirma: boolean, h: Record<string, string>): Promise<Response> {
  const p = await sala.premioPorComprobar(token, puesto, tx, confirma);
  if (!p.ok) return falla(p, h);
  if ("comprobado" in p) return json(p.comprobado, 200, h);
  const vio = await mirarElPago(p.mirar, rpcsDe(env, p.red), p.red === "testnet" ? 1 : 2, fetch);
  const r = await sala.anotarLoQueDijoLaRed(token, puesto, tx, vio, confirma);
  return r.ok ? json(r.comprobado, 200, h) : falla(r, h);
}

/** Lo que el celular ve de sí mismo: lo mismo en las campañas de cuentas y en las de personas. */
function cuerpoDeEstadoDeCelular(r: EstadoDeCelular): Record<string, unknown> {
  return {
    fase: r.fase,
    total: r.total,
    cierraMs: r.cierraMs,
    anotada: r.anotada,
    ...(r.sorteo !== undefined ? { sorteo: r.sorteo } : {}),
    ...(r.ronda !== undefined ? { ronda: r.ronda } : {}),
    ...(r.quitada ? { quitada: r.quitada } : {}),
    ...(r.volvio ? { volvio: true } : {}),
    ...(r.tarde ? { tarde: true } : {}),
    ...(r.mira ? { mira: true } : {}),
    ...(r.gano !== undefined ? { gano: r.gano } : {}),
    ...(r.puesto !== undefined ? { puesto: r.puesto } : {}),
    ...(r.avisado ? { avisado: true } : {}),
    ...(r.codigo !== undefined ? { codigo: r.codigo } : {}),
    ...(r.visto !== undefined ? { visto: r.visto } : {}),
  };
}

/**
 * El alta de una campaña de personas: el celular manda el token de identidad de Google, la sala lo verifica sola (firma, emisor,
 * audiencia, caducidad y correo verificado) y anota la línea de esa persona donde una campaña de cuentas anota su cuenta. No le
 * pregunta nada al proveedor de cuentas y no depende de que alguien tenga billetera. La respuesta no lleva la línea ni nada que
 * identifique a la persona: solo que quedó anotada. Valen los mismos topes, el mismo pase, el mismo cupo, la misma fase y el mismo
 * cierre por hora que en una campaña de cuentas, y una misma cuenta de Google entra una sola vez, desde cualquier celular. Pasada
 * la hora de cierre, con la fase todavía abierta, quien ya estaba vuelve a su lugar desde otro celular y nadie nuevo entra: el
 * token se verifica igual, y si no es de nadie de la lista la sala contesta `cerrada` (`yaEsta`).
 *
 * Qué se guarda del token. La sala de la campaña no guarda nada de él: ni el correo, ni el identificador de la cuenta de Google,
 * ni el token mismo. Con el interruptor `PERFILES` apagado, que es como nace, eso es todo. Con el interruptor prendido, y solo si
 * el pedido trae `perfil` en verdadero (el celular lo manda cuando su página dijo que se guarda), el alta que terminó bien después
 * de verificar el token deja en segundo plano (`enSegundoPlano`, el `waitUntil` del pedido) el guardado del perfil en el objeto de
 * cupos: el identificador de la cuenta de Google, el correo, el nombre y la dirección de la foto (`perfiles.ts`). La respuesta no
 * lo espera ni cambia por él. El reingreso con una ficha reciente no verifica el token y no guarda. Tampoco guarda una campaña
 * cuyas bases firmadas dicen que Tinkazo no guarda el correo: lo dice la sala en su comprobación previa (`antes.perfil`).
 *
 * Quién no entra. El token de una cuenta de servicio de Google se rechaza en la verificación, con los interruptores como estén:
 * la persona lee lo de siempre, entrar de nuevo (`identidad-google.ts`). El campo `azp` del token no rechaza a nadie: el alta
 * que termina bien deja en el registro cómo vino (`google-azp`), sin ningún dato de la persona.
 */
async function altaDePersona(
  env: Env,
  id: string,
  sala: ReturnType<Env["SALA"]["get"]>,
  cuerpo: { google?: unknown; d?: unknown; llave?: unknown; p?: unknown; perfil?: unknown },
  ip: string,
  h: Record<string, string>,
  enSegundoPlano: (trabajo: () => Promise<unknown>) => void,
): Promise<Response> {
  const google = cuerpo.google;
  const d = cuerpo.d;
  const llave = cuerpo.llave;
  if (!formaDeToken(google, Date.now()) || !equipoCifradoValido(d) || typeof llave !== "string" || !ES_LLAVE.test(llave)) {
    return json({ error: "forma" }, 400, h);
  }
  let p: string | null = null;
  if (cuerpo.p !== undefined && cuerpo.p !== null) {
    if (typeof cuerpo.p !== "string" || !ES_PASE.test(cuerpo.p)) return json({ error: "forma" }, 400, h);
    p = cuerpo.p;
  }
  const exigirPase = env.PASE !== "0";
  const clave = await clavePorConexion(salDelWorker(), id, ip);
  const opciones = { clienteId: clienteDeGoogle(env) };
  // Una conexión que ya mandó mil tokens falsos: se verifica primero, que es local y no cuesta ninguna llamada a la sala. Un token
  // falso, o hecho para otra aplicación, se contesta acá, sin llamar a nadie ni escribir nada. Uno bueno sigue por el camino de
  // siempre, así que nadie de su misma red queda afuera.
  let quien: Awaited<ReturnType<typeof verificarIdentidadDeGoogle>> | null = null;
  if (conexionApurada(clave, Date.now())) {
    quien = await verificarIdentidadDeGoogle(google, opciones);
    if (!quien.ok && quien.motivo === "audiencia") return falla({ motivo: "personas-configuracion" }, h);
    if (!quien.ok && quien.motivo !== "llaves-no-disponibles") return falla({ motivo: "sesion" }, h);
  }
  // Antes de verificar nada: que sea una campaña de personas prendida, la fase, el pase, los topes y el reingreso con una ficha reciente.
  const antes = await sala.prealtaDePersona(ip, p, exigirPase, google, llave, d);
  if (!antes.ok) return falla(antes, h);
  if (antes.apurada) apurarConexion(clave, finDeVentanaDeRechazos(Date.now()));
  if (antes.ya) return json({ anotada: true, ya: true }, 200, h);
  quien ??= await verificarIdentidadDeGoogle(google, opciones);
  if (!quien.ok) {
    // Google no contestó: no es un rechazo de la sesión, y repetir sirve.
    if (quien.motivo === "llaves-no-disponibles") return falla({ motivo: "google" }, h);
    // Solo el motivo, de una lista fija: nunca el token ni nada de la persona.
    registrar("google-rechazado", { motivo: quien.motivo });
    // La verificación es local y no cuesta una llamada: el rechazo frena a quien repite esa ficha y suma al tope propio de
    // personas de la conexión (mil por ventana), nunca al de cuentas, que es de todo el salón detrás de la misma red.
    await sala.rechazoDePersona(ip, google);
    // Un token de Google bien firmado pero hecho para otra aplicación: el identificador de la sala y el del sitio no son el mismo.
    // El celular lo lee como que no abre desde acá. Una persona de verdad nunca manda uno, así que cuenta como cualquier otro
    // token que no sirve: quien los fabrica con una aplicación propia se frena solo y nadie con un token bueno queda afuera.
    return falla({ motivo: quien.motivo === "audiencia" ? "personas-configuracion" : "sesion" }, h);
  }
  // La lista ya cerró: quien estaba vuelve a lo suyo en este celular, y nadie más entra.
  if (antes.cerrada) {
    const vuelta = await sala.volverAEntrar(quien.usuario, llave);
    return vuelta.ok ? json({ anotada: true, ya: true }, 200, h) : falla(vuelta, h);
  }
  const vence = venceDelToken(google, Date.now());
  const anterior = await sala.yaEsta(quien.usuario, llave, ip, google, vence, d);
  if (!anterior.ok) return falla(anterior, h);
  if (anterior.cuenta !== null) {
    medirAzp(quien.azp);
    // Ya estaba anotada y su token se acaba de verificar: el perfil se pone al día, sin contar otra vez esta campaña.
    dejarPerfil(env, cuerpo.perfil, antes.perfil === true, quien, false, enSegundoPlano);
    return json({ anotada: true, ya: true }, 200, h);
  }
  const r = await sala.anotarPersonaDeGoogle({ usuario: quien.usuario, d, llave, ip, p, exigirPase, token: google, vence });
  if (!r.ok) return falla(r, h);
  medirAzp(quien.azp);
  // Solo el alta nueva cuenta una vez más: el reintento del celular y la vuelta desde otro celular contestan `ya`, y a quien se
  // quitó y se dejó volver ya se le contó esta campaña.
  dejarPerfil(env, cuerpo.perfil, antes.perfil === true, quien, !r.ya && r.vuelve !== true, enSegundoPlano);
  return r.ya ? json({ anotada: true, ya: true }, 200, h) : json({ anotada: true }, 201, h);
}

/** El correo comprobado de quien entró con esa sesión del proveedor de cuentas, o por qué no se sabe. Nunca va a un registro. */
async function correoDeLaSesion(env: Env, sesion: string, ip: string): Promise<{ ok: true; correo: string } | { ok: false; motivo: string; esperaS?: number }> {
  const proveedor = pollarDeLaSala(env);
  if (proveedor === null) return { ok: false, motivo: "sin-pollar" };
  const cupos = env.CUPOS.get(env.CUPOS.idFromName("cupos"));
  const antes = await cupos.cuentaAntes(ip, sesion, await proveedor.conocida(sesion));
  if (!antes.ok) return antes;
  const quien = await proveedor.verificar(sesion);
  if (!quien.ok) {
    if (quien.motivo === "pollar") return { ok: false, motivo: "pollar" };
    await cupos.cuentaRechazo(ip, sesion);
    return { ok: false, motivo: "sesion" };
  }
  // Una sesión que no comprueba el correo (una billetera, otra red social) no dice de quién es.
  if (!sesionPruebaElCorreo(quien)) return { ok: false, motivo: "sin-correo" };
  const ficha = await proveedor.fichaDelRegalo(quien.usuario, "premio-de-la-persona");
  if (!ficha.ok) return { ok: false, motivo: ficha.falla === "definitiva" ? "sin-correo" : "pollar" };
  const correo = correoQueReconoce(ficha);
  return correo === null ? { ok: false, motivo: "sin-correo" } : { ok: true, correo };
}

/**
 * Los premios que esperan a la persona que entró, sin saber de qué evento son: con el token de Google recién entregado, que se verifica
 * acá, con el pase que se le dio esa vez, para cuando vuelve con su sesión abierta, o con su sesión del proveedor de cuentas. Contesta solo
 * los suyos. No recibe nunca un correo escrito: así nadie puede averiguar si otra persona ganó.
 */
async function misPremios(req: Request, env: Env, h: Record<string, string>, ctx: Pick<ExecutionContext, "waitUntil">): Promise<Response> {
  const cuerpo = (await leerJson(req, MAX_CUERPO_TUS_CAMPANAS)) as { google?: unknown; sesion?: unknown; pase?: unknown } | null;
  const cupos = env.CUPOS.get(env.CUPOS.idFromName("cupos"));
  let quien: { perfil: string } | { correo: string } | { pase: string };
  let pase: string | undefined;
  if (["google", "sesion", "pase"].filter((k) => cuerpo?.[k as "pase"] !== undefined).length !== 1) return json({ error: "forma" }, 400, h);
  if (cuerpo?.google !== undefined && formaDeToken(cuerpo.google, Date.now())) {
    if (!personasPrendido(env)) return falla({ motivo: "personas-apagadas" }, h);
    const r = await verificarIdentidadDeGoogle(cuerpo.google, { clienteId: clienteDeGoogle(env) });
    if (!r.ok) return falla({ motivo: r.motivo === "llaves-no-disponibles" ? "google" : "sesion" }, h);
    quien = { perfil: r.usuario };
    pase = await cupos.paseNuevo(r.usuario);
  } else if (typeof cuerpo?.pase === "string") {
    // Uno vencido, o que no es un pase: el navegador lo olvida y pide otro la próxima vez que la persona entre.
    if (venceElPase(cuerpo.pase, Date.now()) === null) return falla({ motivo: "sesion" }, h);
    quien = { pase: cuerpo.pase };
  } else if (formaDeSesionDeTresPartes(cuerpo?.sesion, Date.now())) {
    // Sin ningún premio esperando a nadie no se le pregunta nada al proveedor.
    if (!(await cupos.hayPremios())) return json({ premios: [] }, 200, h);
    const r = await correoDeLaSesion(env, cuerpo?.sesion as string, req.headers.get("CF-Connecting-IP") ?? "sin-ip");
    if (!r.ok) return falla(r, h);
    quien = { correo: r.correo };
  } else return json({ error: "forma" }, 400, h);
  const premios: { sala: string; empresa: string; hasta: number; falta?: "codigo" }[] = [];
  for (const { sala, puesto } of await cupos.premiosDe(quien)) {
    const suya = env.SALA.get(env.SALA.idFromName(sala));
    const premio = await suya.premioQueEspera(puesto);
    if (avisaAlPortero(env)) trabajoEnSegundoPlano(ctx, () => suya.decirQuienGano());
    if (premio !== null) premios.push({ sala, ...premio });
  }
  return json({ premios, ...(pase === undefined ? {} : { pase }) }, 200, h);
}

/**
 * Deja medido cómo vino el campo `azp` del token de un alta que terminó bien: igual al identificador de cliente, distinto o sin
 * el campo. Es una línea por pedido con el token verificado, con uno de esos tres textos fijos y nada más: ni el valor que
 * traía el campo, ni el correo, ni el usuario, ni el token. El campo no decide quién entra. Con estas líneas se cuenta después
 * cuántas personas de verdad lo traen de cada forma.
 */
function medirAzp(azp: AzpDelToken): void {
  registrar("google-azp", { azp });
}

/** Los códigos de `perfil-error`: lo verificado no deja un perfil que guardar, el guardado falló, o algo que no se esperaba. */
type CodigoDePerfil = "forma" | "guardar" | "inesperado";

/**
 * Deja en segundo plano el guardado del perfil de quien se acaba de anotar, si corresponde. Hacen falta las tres cosas: que el
 * pedido traiga `perfil` en verdadero (el booleano exacto: cualquier otro valor se ignora y nunca es un error de forma), que la
 * sala de esa campaña diga que guarda el perfil (`campanaGuarda`: no lo dice si sus bases firmadas niegan que se guarde el
 * correo) y que la sala tenga los perfiles prendidos. Así una página vieja, que mostró el texto de antes, nunca hace guardar
 * nada. `sumar` dice si es un alta nueva en la campaña, la única que cuenta una vez más. El alta no espera el guardado y nunca
 * falla por él: lo que salga mal deja solo un código de una lista fija. Ni el correo, ni el nombre, ni la foto, ni el usuario
 * van a un registro. El guardado se le da a `enSegundoPlano` sin arrancar: si el segundo plano no se puede pedir, no arranca, y
 * el código `inesperado` dice la verdad.
 */
function dejarPerfil(
  env: Env,
  pedido: unknown,
  campanaGuarda: boolean,
  quien: DatosDePerfil,
  sumar: boolean,
  enSegundoPlano: (trabajo: () => Promise<unknown>) => void,
): void {
  try {
    if (pedido !== true || !campanaGuarda || !perfilesPrendido(env)) return;
    const perfil = limpiarPerfil(quien);
    if (perfil === null) {
      perfilSinGuardar("forma");
      return;
    }
    enSegundoPlano(() => guardarPerfilDePersona(env, perfil, sumar));
  } catch {
    perfilSinGuardar("inesperado");
  }
}

/** Guarda el perfil en el objeto de cupos y deja dicho cómo salió, sin nada de la persona. Nunca lanza. */
async function guardarPerfilDePersona(env: Env, perfil: PerfilLimpio, sumar: boolean): Promise<void> {
  try {
    const r = await env.CUPOS.get(env.CUPOS.idFromName("cupos")).guardarPerfil(perfil, sumar);
    registrar("perfil-guardado", { nueva: r.nueva, nombre: perfil.nombre !== "", foto: perfil.foto !== "" });
  } catch {
    perfilSinGuardar("guardar");
  }
}

/** Deja dicho que un perfil no se guardó, solo con su código: nunca el motivo que dio el error, que podría nombrar a la persona. */
function perfilSinGuardar(codigo: CodigoDePerfil): void {
  registrar("perfil-error", { codigo });
}

/**
 * Pide el segundo plano del pedido y recién después arranca el trabajo, que lo suelta al terminar. Si pedirlo lanza, el trabajo
 * no arranca y el error sube a quien llama: nada queda corriendo sin quien lo espere, y lo que se registra dice lo que pasó.
 */
function trabajoEnSegundoPlano(ctx: Pick<ExecutionContext, "waitUntil">, trabajo: () => Promise<unknown>): void {
  let soltar: () => void = () => undefined;
  ctx.waitUntil(
    new Promise<void>((listo) => {
      soltar = listo;
    }),
  );
  void trabajo().then(soltar, soltar);
}

/**
 * Las conexiones (una sala y el bloque de red de quien llama) que ya pasaron el tope de tokens falsos de la ventana, hasta cuándo.
 * Solo vive en la memoria de este Worker, que nunca se escribe en ningún lado, y la clave es una huella con una sal que el Worker
 * inventa al arrancar (`clavePorConexion`): no queda ninguna dirección. Sirve para no llamar a la sala por cada token falso. Si el
 * Worker se recicla se vuelve a enterar con la próxima respuesta de la sala.
 */
const conexionesApuradas = new Map<string, number>();
let salDeConexiones: string | null = null;

/** La sal de las claves de `conexionesApuradas`: se inventa la primera vez que hace falta y desaparece con el Worker. */
function salDelWorker(): string {
  salDeConexiones ??= Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
  return salDeConexiones;
}
const MAX_CONEXIONES_APURADAS = 200;

function conexionApurada(clave: string, ahora: number): boolean {
  const hasta = conexionesApuradas.get(clave);
  if (hasta === undefined) return false;
  if (hasta > ahora) return true;
  conexionesApuradas.delete(clave);
  return false;
}

function apurarConexion(clave: string, hasta: number): void {
  if (conexionesApuradas.size >= MAX_CONEXIONES_APURADAS && !conexionesApuradas.has(clave)) {
    const ahora = Date.now();
    for (const [otra, vence] of conexionesApuradas) if (vence <= ahora) conexionesApuradas.delete(otra);
    // Si quedan todas vigentes, se suelta la más vieja: quien siga mandando falsos la vuelve a marcar con la próxima respuesta.
    const masVieja = conexionesApuradas.keys().next();
    if (conexionesApuradas.size >= MAX_CONEXIONES_APURADAS && !masVieja.done) conexionesApuradas.delete(masVieja.value);
  }
  conexionesApuradas.set(clave, hasta);
}

/** Las rutas del servicio, sin las cabeceras de seguridad: las pone el `fetch` que exporta el Worker. */
const rutas = {
  async fetch(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(req.url);
    const origen = req.headers.get("Origin");
    const partes = url.pathname.split("/").filter(Boolean);
    const salaDe = (id: string) => env.SALA.get(env.SALA.idFromName(id));

    // Tus campañas: la lista de una cuenta y usar una en esta compu. Toda respuesta lleva los permisos de origen, también los
    // rechazos: sin ellos el navegador los ve como una falla de red y no puede leer el motivo.
    const listar = partes[0] === "v1" && partes[1] === "mis-campanas" && partes.length === 2;
    const recuperar = partes[0] === "v1" && partes[1] === "campana" && partes[2] === "recuperar" && partes.length === 3;
    if (listar || recuperar) {
      const h = cors(origen, "POST, OPTIONS");
      if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: h });
      if (req.method !== "POST") return json({ error: "no-existe" }, 404, h);
      if (!tusCampanasPrendido(env)) return json({ error: "apagada" }, 503, h);
      if (!origenPermitido(origen)) return json({ error: "origen" }, 403, h);
      // Usar en esta compu va atado al aviso por correo de la toma, que es la defensa de quien perdió su sesión: si el aviso no
      // puede salir (su interruptor, el correo a quien gana, el remitente, el enlace de correo o la llave del proveedor), contesta
      // apagada y lo deja dicho con un código fijo. La lista de la cuenta sigue.
      if (recuperar && !correoDeTomaPrendido(env)) {
        registrar("tus-campanas", { codigo: "sin-correo-de-toma" });
        return json({ error: "apagada" }, 503, h);
      }
      const pedido = leerPedidoDeTus(await leerJson(req, MAX_CUERPO_TUS_CAMPANAS), recuperar);
      const responder = (r: { estado: number; cuerpo: Record<string, unknown>; esperaS?: number }): Response =>
        json(r.cuerpo, r.estado, r.esperaS === undefined ? h : { ...h, "Retry-After": String(r.esperaS) });
      if (!pedido.ok) return responder(pedido.respuesta);
      try {
        const deps = depsDeTus(env, req.headers.get("CF-Connecting-IP") ?? "sin-ip", Date.now());
        if (listar) return responder(await listarCampanas(pedido.sesion, deps));
        const r = await recuperarCampana(pedido.sesion, pedido.evento ?? "", deps);
        if (r.aviso) ctx.waitUntil(avisarTomaPorCorreo(env, pedido.sesion, r.aviso));
        return responder(r.respuesta);
      } catch {
        registrar("tus-campanas", { codigo: "inesperado" });
        return json({ error: "ocupado" }, 503, h);
      }
    }

    // Los premios que esperan a quien entró: se piden al entrar, sin el enlace de ningún evento.
    if (partes[0] === "v1" && partes[1] === "mis-premios" && partes.length === 2) {
      const h = { ...cors(origen, "POST, OPTIONS"), "Cache-Control": "no-store" };
      if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: h });
      if (req.method !== "POST") return json({ error: "no-existe" }, 404, h);
      if (!origenPermitido(origen)) return json({ error: "origen" }, 403, h);
      // Apagada, sigue contestando mientras algún premio espere a su persona: las salas que ya pasaron sus 24 horas los guardan igual.
      if (!premioDeLaPersonaPrendido(env) && !(await env.CUPOS.get(env.CUPOS.idFromName("cupos")).hayPremios())) return json({ error: "apagada" }, 503, h);
      return misPremios(req, env, h, ctx);
    }

    // Lo que el portero pregunta y trae de un evento de empresa. Apagado, estos caminos no existen.
    if (partes[0] === "v1" && partes[1] === "campana" && partes.length === 3 && propiaDeLaSala(env) !== null) {
      const cupos = env.CUPOS.get(env.CUPOS.idFromName("cupos"));
      // Lo que dice el comprobante: el nombre de la empresa que cerró ese sorteo, que ya es público en su campaña. Nada más.
      if (partes[2] === "de-quien") {
        const h = { ...cors(origen, "GET, OPTIONS"), "Cache-Control": "public, max-age=300" };
        if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: h });
        const { red, sorteo } = Object.fromEntries(new URL(req.url).searchParams);
        if (req.method !== "GET" || (red !== "mainnet" && red !== "testnet") || !/^[0-9]{1,20}$/.test(sorteo ?? "")) return json({ error: "forma" }, 400, h);
        const empresa = await cupos.empresaDelSello(red, sorteo ?? "");
        return empresa === null ? json({ error: "no-existe" }, 404, cors(origen, "GET, OPTIONS")) : json({ empresa }, 200, h);
      }
      const r = await atenderAlPortero(req, {
        secreto: env.SALA_SECRETO,
        evento: (evento) => cupos.salaDelEvento(evento),
        sala: salaDe,
        leer: (red, sorteo) => leerSorteoEnLaRed(red, sorteo, rpcsDe(env, red), fetch),
        ponerCuentasAlDia: (sala) => ponerCuentasAlDia(env, sala),
        marcarSellado: (evento, sorteoMs, sello) => cupos.marcarSellado(evento, sorteoMs, sello),
      });
      if (r) return r;
    }

    // Una campaña nace solo con el texto firmado por Tinkazo. Su cupo no gasta el de las salas comunes.
    if (partes[0] === "v1" && partes[1] === "campana" && partes.length === 2) {
      const h = cors(origen, "POST, OPTIONS");
      if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: h });
      if (req.method !== "POST") return json({ error: "no-existe" }, 404, h);
      if (!origenPermitido(origen)) return json({ error: "origen" }, 403, h);
      // Vale la llave de siempre y, si el Worker tiene el secreto de la activación automática, la que sale de él.
      const llaves = [llaveDeCampanas(env, req.url), llavePublicaAuto(env)].filter((llave): llave is string => llave !== null);
      if (llaves.length === 0) return json({ error: "sin-llave" }, 503, h);
      const cuerpo = await leerJson(req, MAX_CUERPO_CAMPANA);
      const c = leerCampanaFirmada(cuerpo, llaves, Date.now());
      if (!c.ok) {
        const estado = c.motivo === "forma" ? 400 : c.motivo === "firma" ? 403 : 409;
        return json({ error: c.motivo }, estado, h);
      }
      // Una campaña de personas solo se crea con el interruptor y el identificador de Google puestos. Las de cuentas no pasan por acá.
      if (c.identidad === "persona" && !personasPrendido(env)) return json({ error: "personas-apagadas" }, 503, h);
      // Una campaña que firmó la activación automática pasó por el portero al pagarse. Si Tinkazo devolvió después la inscripción de su
      // evento, no se crea su sala (409 evento-devuelto). Solo se pregunta por una de cuentas o de personas con tamaño (la que paga la
      // inscripción): una de personas sin tamaño no pregunta nada, y una de cuentas hace la consulta, que
      // falla abierta. La que firma Tinkazo a mano no se mira: es la salida cuando se vuelve al mismo día y hora a propósito. Si el portero
      // no contesta, contesta mal o no tiene la ruta, se crea como siempre.
      const firmaAuto = llavePublicaAuto(env);
      if (verificarFirma(c.texto, c.firma, firmaAuto) && (await seDevolvio(depsDeDevueltos(env), c.evento, c.texto))) {
        return json({ error: "evento-devuelto" }, 409, h);
      }
      const duena = await personaDeLaCampana(env, c, (cuerpo as { sesion?: unknown } | null)?.sesion);
      if (duena !== null) c.duena = duena;
      const vida = vidaDeCampana(env, req.url);
      // El token lo puede traer quien organiza (`intento`): así, si la respuesta se pierde, repetir el pedido devuelve la misma sala.
      const propuesto = (cuerpo as { intento?: unknown } | null)?.intento;
      const propio = typeof propuesto === "string" && ES_TOKEN.test(propuesto);
      const token = propio ? propuesto : base64url(crypto.getRandomValues(new Uint8Array(16)));
      // El sitio que la crea sabe abrir cada premio con el código de quien ganó. Uno de antes no lo dice, y su campaña termina como siempre.
      const pideCodigo = (cuerpo as { codigo?: unknown } | null)?.codigo === true;
      // Para reemplazar la sala de este evento que se cerró o venció, quien organizaba presenta el token de esa sala.
      const previo = bearer(req);
      const anterior = ES_TOKEN.test(previo) ? previo : null;
      // El permiso del evento se confirma recién con la sala creada, y se deshace si la creación falla (`creacion.ts`).
      const creada = await crearSalaDeCampana({
        cupos: env.CUPOS.get(env.CUPOS.idFromName("cupos")),
        salas: {
          viva: (sala) => salaDe(sala).viva(),
          crearCampana: (sala, huella, campana, duracion) => salaDe(sala).crearCampana(huella, campana, duracion, pideCodigo),
          cerrar: (sala, clave) => salaDe(sala).cerrar(clave),
        },
        c,
        vida,
        token,
        propio,
        anterior,
        huellaDe: sha256Hex,
        nuevoId,
      });
      if (!creada.ok) {
        // Con la sala viva solo se dice que ya existe: el token de quien organiza es de quien la creó.
        const estado = creada.motivo === "ya-existe" ? 409 : creada.motivo === "ocupado" ? 503 : 429;
        // Los topes son del día UTC. El de todos dice un día entero, como siempre, y los propios, lo que falta para la medianoche.
        const propio = creada.motivo === "cupo-evento" || creada.motivo === "cupo-cuenta";
        const espera = propio ? Math.max(1, Math.ceil((86_400_000 - (Date.now() % 86_400_000)) / 1000)) : 86_400;
        const extra = estado === 429 ? { ...h, "Retry-After": String(espera) } : h;
        return json({ error: creada.motivo }, estado, extra);
      }
      return json({ id: creada.id, token, vence: (creada.creadaEn ?? Date.now()) + vida, ...(duena === null ? {} : { propia: true }) }, 201, h);
    }

    // Apartar el lugar del día antes de cobrar un evento. Con el interruptor apagado contesta 503 apagada y el panel sigue como siempre:
    // solo atiende lo de un evento que ya se guardó (`lugar.ts`).
    if (partes[0] === "v1" && partes[1] === "lugar" && partes.length === 2) {
      const h = cors(origen, "POST, OPTIONS");
      if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: h });
      if (req.method !== "POST") return json({ error: "no-existe" }, 404, h);
      if (!origenPermitido(origen)) return json({ error: "origen" }, 403, h);
      const cuerpo = await leerJson(req, MAX_CUERPO_ACTIVAR);
      const cupos = env.CUPOS.get(env.CUPOS.idFromName("cupos"));
      const r = await apartarLugarDeCampana(cuerpo, {
        ...depsDeActivar(env, req, true),
        apartar: (evento) => cupos.apartarLugar(evento),
        soltarSinPagar: (cuenta, evento) => cupos.soltarSinPagar(cuenta, evento),
        activado: async (cuenta, evento) => (await cupos.campanaDeCuenta(cuenta, evento))?.abreMs ?? null,
      });
      return json(r.cuerpo, r.estado, r.esperaS === undefined ? h : { ...h, "Retry-After": String(r.esperaS) });
    }

    // Activar una campaña al pagar: la sala firma sola si la comisión del evento se pagó desde la cuenta de quien organiza.
    if (partes[0] === "v1" && partes[1] === "activar" && partes.length === 2) {
      const h = cors(origen, "POST, OPTIONS");
      if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: h });
      if (req.method !== "POST") return json({ error: "no-existe" }, 404, h);
      if (!origenPermitido(origen)) return json({ error: "origen" }, 403, h);
      if (configDeActivar(env) === null) return json({ error: "apagada" }, 503, h);
      const cuerpo = await leerJson(req, MAX_CUERPO_ACTIVAR);
      const r = await activarCampana(cuerpo, depsDeActivar(env, req));
      return json(r.cuerpo, r.estado, r.esperaS === undefined ? h : { ...h, "Retry-After": String(r.esperaS) });
    }

    // Para comprobar antes de un evento que las campañas de personas están prendidas y que la sala y el sitio hablan del mismo
    // identificador de Google: si no coinciden, nadie entra. El identificador es público, el mismo que lleva la página del sitio.
    if (partes[0] === "v1" && partes[1] === "personas" && partes[2] === "estado" && partes.length === 3) {
      const h = cors(origen, "GET, OPTIONS");
      if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: h });
      if (req.method !== "GET") return json({ error: "no-existe" }, 404, h);
      // Con el cobro prendido suma `evento`, para que el panel compare con su cuenta antes de cobrar. Una página de antes del precio fijo no
      // entiende estos dos campos y entonces no ofrece pagar: nadie paga un precio que ya no es.
      const cobro = configDelEvento(env);
      const estado: Record<string, unknown> = { prendido: personasPrendido(env), cliente: clienteDeGoogle(env) };
      if (cobro !== null) {
        estado.evento = {
          precio: cobro.precio.toString(),
          personas: cobro.personas,
        };
      }
      return json(estado, 200, h);
    }

    if (partes[0] === "v1" && partes[1] === "sala") {
      const id = partes[2];
      const metodos = "GET, POST, PUT, DELETE, OPTIONS";
      if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors(origen, metodos) });
      const h = cors(origen, metodos);

      // Crear una sala: solo desde el sitio.
      if (partes.length === 2 && req.method === "POST") {
        if (!origenPermitido(origen)) return json({ error: "origen" }, 403, h);
        const ip = req.headers.get("CF-Connecting-IP") ?? "sin-ip";
        const permiso = await env.CUPOS.get(env.CUPOS.idFromName("cupos")).permitir(ip);
        if (!permiso.ok) return json({ error: permiso.motivo }, 429, { ...h, "Retry-After": permiso.motivo === "cupo-ip" ? "3600" : "86400" });
        const token = base64url(crypto.getRandomValues(new Uint8Array(16)));
        const prueba = Number(env.VIDA_PRUEBA_MS);
        const vida = Number.isFinite(prueba) && prueba >= 1000 && prueba < VIDA_MS ? prueba : VIDA_MS;
        for (let intento = 0; intento < 5; intento++) {
          const nuevo = nuevoId();
          if (await salaDe(nuevo).crear(await sha256Hex(token), vida)) return json({ id: nuevo, token, vence: Date.now() + vida }, 201, h);
        }
        return json({ error: "ocupado" }, 503, h);
      }

      if (!id || !ES_ID.test(id)) return json({ error: "no-existe" }, 404, h);

      // Un nombre cifrado, desde el celular (la página de abajo, del mismo origen).
      if (partes.length === 3 && req.method === "POST") {
        const largo = Number(req.headers.get("Content-Length") ?? "NaN");
        if (!Number.isFinite(largo)) return json({ error: "largo" }, 411, h);
        if (largo <= 0 || largo > MAX_CUERPO_NOMBRE) return json({ error: "tamaño" }, 413, h);
        const r = await salaDe(id).sumar(await req.text());
        return r.ok ? json({ n: r.n, ...(r.r ? { r: r.r } : {}) }, r.creada ? 201 : 200, h) : falla(r, h);
      }

      // Cerrar la sala.
      if (partes.length === 3 && req.method === "DELETE") {
        const r = await salaDe(id).cerrar(bearer(req));
        return r.ok ? new Response(null, { status: 204, headers: h }) : falla(r, h);
      }

      // Los nombres, para la pantalla que se recargó o que consulta cada 3 s.
      if (partes.length === 4 && partes[3] === "nombres" && req.method === "GET") {
        const desde = Math.max(0, Math.floor(Number(url.searchParams.get("desde") ?? "0")) || 0);
        const r = await salaDe(id).leer(bearer(req), desde);
        return r.ok ? json(r.nombres, 200, h) : falla(r, h);
      }

      // Quitar un nombre.
      if (partes.length === 5 && partes[3] === "nombres" && req.method === "DELETE") {
        const n = Number(partes[4]);
        if (!Number.isInteger(n) || n < 1) return json({ error: "forma" }, 400, h);
        const r = await salaDe(id).quitar(bearer(req), n);
        return r.ok ? new Response(null, { status: 204, headers: h }) : falla(r, h);
      }

      // Los equipos: el registro con cuenta. Quien organiza lo configura; el celular de cada encargado anota su equipo.
      if (partes[3] === "config" && partes.length === 4 && req.method === "PUT") {
        const cuerpo = await leerJson(req, MAX_CUERPO_CONFIG);
        const config = cuerpo === null ? null : validarConfigEquipos(cuerpo);
        if (!config) return json({ error: "forma" }, 400, h);
        const r = await salaDe(id).configurar(bearer(req), config);
        return r.ok ? new Response(null, { status: 204, headers: h }) : falla(r, h);
      }
      if (partes[3] === "publico" && partes.length === 4 && req.method === "GET") {
        const r = await salaDe(id).publico();
        // sinCuenta: esta sala acepta equipos sin cuenta (issue 575). La página lo mira antes de anotar sin cuenta, así el
        // sitio y la sala se pueden desplegar en cualquier orden.
        return r.ok ? json({ config: r.config, equipos: r.equipos, ...(r.config ? { sinCuenta: true } : {}) }, 200, h) : falla(r, h);
      }

      // El archivo firmado es público. El pase nuevo y los cambios de fase piden el token de quien organiza.
      if (partes[3] === "campana" && partes.length === 4 && req.method === "GET") {
        const r = await salaDe(id).campana();
        return r.ok ? json({ texto: r.texto, firma: r.firma }, 200, h) : falla(r, h);
      }
      if (partes[3] === "campana" && partes[4] === "estado" && partes.length === 5 && req.method === "GET") {
        const presentado = url.searchParams.get("p");
        const p = presentado === null || ES_PASE.test(presentado) ? presentado : "";
        const token = bearer(req);
        // Sin pase y sin token es lo mismo para todos: se recuerda unos segundos en el borde (ver cache.ts).
        const deLaCache = esCacheable(url, token);
        if (deLaCache) {
          const guardada = await leerGuardada(url);
          if (guardada) return json(guardada.cuerpo, guardada.estado, { ...h, "Cache-Control": CABECERA_DE_CACHE });
        }
        const r = await salaDe(id).estadoDeCampana(p, env.PASE !== "0", token || null);
        if (!r.ok) {
          const sinSala = falla(r, h);
          if (deLaCache) ctx.waitUntil(guardarEnLaCache(url, sinSala.status, { error: r.motivo }));
          return sinSala;
        }
        const cuerpoDeEstado = {
          fase: r.fase,
          total: r.total,
          cierraMs: r.cierraMs,
          pase: r.pase,
          quitadas: r.quitadas,
          // Si la sala le avisa por correo a quien gana: la pantalla de quien se anota lo dice solo si es verdad.
          // En una campaña de personas no se promete: la sala no sabe a quién escribir.
          correo: correoPrendido(env) && r.identidad !== "persona",
          // Si la sala guarda el perfil de quien se anota con Google: la pantalla de quien se anota dice que se guarda solo si es
          // verdad. Solo una campaña de personas con la sala prendida lo trae, y nunca una cuyas bases firmadas dicen que no se
          // guarda el correo (`r.perfil`, que decide la sala de esa campaña). Con todo apagado el cuerpo es el de siempre.
          ...(r.identidad === "persona" && r.perfil === true && perfilesPrendido(env) ? { perfil: true } : {}),
          // Si con la lista cerrada quien se anotó vuelve a lo suyo entrando con su Google desde otro celular.
          ...(r.vuelve !== undefined && personasPrendido(env) ? { vuelve: r.vuelve } : {}),
          ...(r.vias ? { vias: r.vias } : {}),
          // `tuya` solo llega si el pedido trajo un token, y entonces la respuesta nunca se guarda en la caché.
          ...(r.tuya !== undefined ? { tuya: r.tuya } : {}),
          // El número del sorteo y la ronda, solo con la lista sellada o sorteada.
          ...(r.sorteo !== undefined ? { sorteo: r.sorteo } : {}),
          ...(r.ronda !== undefined ? { ronda: r.ronda } : {}),
        };
        if (!deLaCache) return json(cuerpoDeEstado, 200, h);
        ctx.waitUntil(guardarEnLaCache(url, 200, cuerpoDeEstado));
        return json(cuerpoDeEstado, 200, { ...h, "Cache-Control": CABECERA_DE_CACHE });
      }
      if (partes[3] === "campana" && partes[4] === "pase" && partes.length === 5 && req.method === "GET") {
        const r = await salaDe(id).paseDeLaPantalla(bearer(req));
        return r.ok ? json({ p: r.p, hasta: r.hasta }, 200, h) : falla(r, h);
      }
      // Si ahora mismo se pagaría cerrar esta lista, para que el panel de una empresa con su cuenta de Tinkazo lo diga con tiempo.
      if (partes[3] === "campana" && partes[4] === "puede-cerrar" && partes.length === 5 && req.method === "GET") {
        const propia = propiaDeLaSala(env);
        const r = propia === null ? ({ ok: false, motivo: "no-existe" } as const) : await salaDe(id).paraPreguntarSiCierra(bearer(req));
        if (!r.ok) return falla(r, h);
        const puede = await propia?.puede({ persona: r.persona, evento: r.evento });
        return puede ? json(puede, 200, h) : json({ error: "red" }, 502, h);
      }
      if (partes[3] === "campana" && partes[4] === "fase" && partes.length === 5 && req.method === "PUT") {
        const cuerpo = (await leerJson(req, 200)) as {
          fase?: unknown;
          cierraMs?: unknown;
          sorteo?: unknown;
        } | null;
        const cierra = cuerpo?.cierraMs;
        if (!cuerpo || !esFase(cuerpo.fase) || (cierra !== undefined && typeof cierra !== "number")) {
          return json({ error: "forma" }, 400, h);
        }
        if (cuerpo.fase === "sellada") {
          if (typeof cuerpo.sorteo !== "string" || !ES_SORTEO.test(cuerpo.sorteo)) {
            return json({ error: "forma" }, 400, h);
          }
          const sala = salaDe(id);
          const deRed = await sala.redDeCampana();
          if (!deRed.ok) return json({ error: deRed.motivo }, 404, h);
          const leido = await leerSorteoEnLaRed(deRed.red, cuerpo.sorteo, rpcsDe(env, deRed.red), fetch);
          if (leido === "red") return json({ error: "red" }, 502, h);
          if (leido.sello === null) return json({ error: "sin-sorteo" }, 409, h);
          const r = await sellarConLaDuena(env, id, bearer(req), cuerpo.sorteo, leido.sello);
          if (r === "red") return json({ error: "red" }, 502, h);
          if (!r.ok) {
            const estado = r.motivo === "no-existe" ? 404 : r.motivo === "token" ? 403 : 409;
            return json({ error: r.motivo }, estado, h);
          }
          // Un evento sellado no se reabre: queda anotado. Si la anotación falla, el sello ya es válido y no se le quita.
          if (r.evento !== null && r.sorteoMs !== null) {
            try {
              await env.CUPOS.get(env.CUPOS.idFromName("cupos")).marcarSellado(r.evento, r.sorteoMs, { red: deRed.red, sorteo: cuerpo.sorteo });
            } catch {
              registrar("sellado-sin-marca", { codigo: "cupos" });
            }
          }
          return new Response(null, { status: 204, headers: h });
        }
        const r = await salaDe(id).ponerFase(bearer(req), cuerpo.fase, typeof cierra === "number" ? cierra : null);
        // Con la lista cerrada, las cuentas con que la dueña puede sellarla. Si el portero no contesta se le pregunta al recibir el sello.
        if (r.ok && cuerpo.fase === "cerrada" && propiaDeLaSala(env) !== null) ctx.waitUntil(ponerCuentasAlDia(env, id).catch(() => false));
        return r.ok ? new Response(null, { status: 204, headers: h }) : falla(r, h);
      }

      // El resultado nunca se toma del pedido: el Worker lee los índices del contrato y la sala pone las cuentas.
      if (partes[3] === "campana" && partes[4] === "resultado" && partes.length === 5 && req.method === "PUT") {
        const cuerpo = (await leerJson(req, 24_000)) as {
          sorteo?: unknown;
          comprobante?: unknown;
        } | null;
        if (
          !cuerpo ||
          typeof cuerpo.sorteo !== "string" ||
          !ES_SORTEO.test(cuerpo.sorteo) ||
          typeof cuerpo.comprobante !== "string" ||
          cuerpo.comprobante.length > 24_000
        ) {
          return json({ error: "forma" }, 400, h);
        }
        const dice = await deQueSorteoEs(cuerpo.comprobante);
        if (dice === null) return json({ error: "forma" }, 400, h);
        const sala = salaDe(id);
        const deRed = await sala.redDeCampana();
        if (!deRed.ok) return json({ error: deRed.motivo }, 404, h);
        const leido = await leerSorteoEnLaRed(deRed.red, cuerpo.sorteo, rpcsDe(env, deRed.red), fetch);
        if (leido === "red") return json({ error: "red" }, 502, h);
        if (leido.sello === null || leido.ganadores === null) {
          return json({ error: "sin-resultado" }, 409, h);
        }
        // El enlace de Cómo se eligió es el del sorteo que se acaba de leer: la misma red, el mismo contrato y el mismo número.
        if (dice.red !== deRed.red || dice.contrato !== deployments[deRed.red].contractId || dice.sorteo !== cuerpo.sorteo) {
          return json({ error: "distinto" }, 409, h);
        }
        const r = await sala.guardarResultadoDeCampana(bearer(req), {
          sorteo: cuerpo.sorteo,
          ganadores: leido.ganadores,
          numWinners: leido.sello.numWinners,
          comprobante: cuerpo.comprobante,
          sala: id,
        });
        if (!r.ok) {
          const estado = r.motivo === "no-existe" ? 404 : r.motivo === "token" ? 403 : 409;
          return json({ error: r.motivo }, estado, h);
        }
        // De quién es cada premio se busca aparte: el resultado no lo espera.
        if (r.duenas) trabajoEnSegundoPlano(ctx, () => sala.anotarDuenas());
        // El aviso por correo sale aparte: la respuesta no lo espera, y si falla el resultado ya quedó guardado.
        if (r.correo.cuentas.length > 0) {
          const terminada = (cuenta: string): Promise<void> => sala.cerrarAvisoDeCorreo(cuenta);
          ctx.waitUntil(avisarGanadorasPorCorreo(env, deRed.red, r.correo, terminada));
        }
        return new Response(null, { status: 204, headers: h });
      }
      if (partes[3] === "campana" && partes[4] === "resultado" && partes.length === 5 && req.method === "GET") {
        // Es público y es igual para todos: con cientos de celulares preguntando a la vez, el borde lo recuerda unos segundos.
        // Lo que todavía no existe (`sin-resultado`) nunca se recuerda ni en el borde ni en el navegador: es lo único que cambia
        // en el momento del resultado, y quien organiza lo lee apenas la sala lo guarda. Un 404 de ese tipo guardado le taparía
        // las ganadoras y el aviso de premio justo después de que la sala dijo que sí.
        const guardada = await leerGuardada(url);
        if (guardada && !esSinResultado(guardada)) {
          return json(guardada.cuerpo, guardada.estado, { ...h, "Cache-Control": CABECERA_DE_CACHE });
        }
        const r = await salaDe(id).resultadoDeCampana();
        if (!r.ok) {
          const cuerpoSinResultado = { error: r.motivo };
          if (r.motivo === "sin-resultado") return json(cuerpoSinResultado, 404, { ...h, "Cache-Control": "no-store" });
          ctx.waitUntil(guardarEnLaCache(url, 404, cuerpoSinResultado));
          return json(cuerpoSinResultado, 404, { ...h, "Cache-Control": CABECERA_DE_CACHE });
        }
        const cuerpoDelResultado = { sorteo: r.sorteo, ganadoras: r.ganadoras, comprobante: r.comprobante };
        ctx.waitUntil(guardarEnLaCache(url, 200, cuerpoDelResultado));
        return json(cuerpoDelResultado, 200, { ...h, "Cache-Control": CABECERA_DE_CACHE });
      }

      // Los códigos de entrega: solo quien organiza, siempre al día y nunca en la caché del borde ni del navegador.
      if (partes[3] === "campana" && partes[4] === "entrega" && partes.length === 5 && req.method === "GET") {
        const r = await salaDe(id).codigosDeEntrega(bearer(req));
        return r.ok ? json({ codigos: r.codigos }, 200, { ...h, "Cache-Control": "no-store" }) : falla(r, { ...h, "Cache-Control": "no-store" });
      }

      // Después de contestar, para que nadie espere: lo que el portero todavía no sabe de quién ganó (aviso-al-portero.ts).
      const decirQuienGano = (): void => {
        if (avisaAlPortero(env)) trabajoEnSegundoPlano(ctx, () => salaDe(id).decirQuienGano());
      };
      // Los premios en dólares (premios.ts): leer cómo van y moverlos es de quien organiza, con el token.
      if (partes[3] === "campana" && partes[4] === "premios" && partes.length === 5 && req.method === "GET") {
        const sinGuardar = { ...h, "Cache-Control": "no-store" };
        const r = await salaDe(id).premiosDeLaCampana(bearer(req));
        if (r.ok) decirQuienGano();
        return r.ok ? json({ premios: r.premios, desde: r.desde, ...(r.hasta === undefined ? {} : { hasta: r.hasta }) }, 200, sinGuardar) : falla(r, sinGuardar);
      }
      if (partes[3] === "campana" && partes[4] === "premios" && partes.length === 5 && req.method === "POST") {
        const cuerpo = (await leerJson(req, MAX_CUERPO_PREMIO)) as CuerpoDelPremio | null;
        // Escribir un código no dice de qué puesto es: lo contesta la sala. Una donde el código no abre nada no conoce el paso, como una de antes.
        if (cuerpo?.paso === "codigo") {
          const sinGuardar = { ...h, "Cache-Control": "no-store" };
          if (typeof cuerpo.codigo !== "string" || !ES_CODIGO.test(cuerpo.codigo)) return json({ error: "forma" }, 400, sinGuardar);
          const r = await salaDe(id).abrirPremio(bearer(req), cuerpo.codigo);
          return r.ok ? json({ puesto: r.puesto }, 200, sinGuardar) : falla(r, sinGuardar);
        }
        const puesto = cuerpo?.puesto;
        const paso = cuerpo ? pasoDelPedido(cuerpo) : null;
        if (paso === null || typeof puesto !== "number" || !Number.isSafeInteger(puesto) || puesto < 0) return json({ error: "forma" }, 400, h);
        const alDia = (): void => trabajoEnSegundoPlano(ctx, () => salaDe(id).ponerAlDiaLosPremios());
        if (paso.que === "comprobar") {
          const r = await comprobarPremio(env, salaDe(id), bearer(req), puesto, paso.tx, paso.confirma, { ...h, "Cache-Control": "no-store" });
          if (r.ok) alDia();
          return r;
        }
        const r = await salaDe(id).moverPremio(bearer(req), puesto, paso);
        if (r.ok && (paso.que === "mandado" || paso.que === "anotar")) alDia();
        return r.ok ? new Response(null, { status: 204, headers: h }) : falla(r, h);
      }
      // Quien ganó mira su premio, y deja o cambia su cuenta, solo desde el sitio: con la sesión con que entró, si se sabe de quién es ese
      // premio, o con la llave de su celular.
      if (partes[3] === "campana" && partes[4] === "cuenta" && partes.length === 5 && req.method === "POST") {
        if (!origenPermitido(origen)) return json({ error: "origen" }, 403, h);
        if (env.CUENTA_DEL_PREMIO !== "1") return json({ error: "apagada" }, 503, h);
        const cuerpo = (await leerJson(req, MAX_CUERPO_TUS_CAMPANAS)) as { llave?: unknown; cuenta?: unknown; sesion?: unknown; celular?: unknown } | null;
        if (!cuerpo) return json({ error: "forma" }, 400, h);
        if (cuerpo.cuenta !== undefined && !esCuentaValida(cuerpo.cuenta)) return json({ error: "forma" }, 400, h);
        const sinGuardar = { ...h, "Cache-Control": "no-store" };
        if (cuerpo.sesion !== undefined) {
          // La llave va con otro nombre que en el pedido de abajo: una sala de antes no entiende este pedido, y no guarda nada con la llave sola.
          const suLlave = cuerpo.celular ?? null;
          if (suLlave !== null && (typeof suLlave !== "string" || !ES_LLAVE.test(suLlave))) return json({ error: "forma" }, 400, h);
          // Primero si la sala sabe de quién es: donde no, el camino es la llave del celular y la sesión no importa.
          const hay = await salaDe(id).tieneDuenas();
          if (!hay.ok) return falla(hay, sinGuardar);
          if (!formaDeSesionDeTresPartes(cuerpo.sesion, Date.now())) return falla({ motivo: "sesion" }, sinGuardar);
          const quien = await correoDeLaSesion(env, cuerpo.sesion, req.headers.get("CF-Connecting-IP") ?? "sin-ip");
          if (!quien.ok) return falla(quien, sinGuardar);
          const r = await salaDe(id).cuentaConCorreo(quien.correo, suLlave, cuerpo.cuenta ?? null);
          if (r.ok) decirQuienGano();
          return r.ok ? json(r.premio, 200, sinGuardar) : falla(r, sinGuardar);
        }
        if (typeof cuerpo.llave !== "string" || !ES_LLAVE.test(cuerpo.llave)) return json({ error: "forma" }, 400, h);
        const r = await salaDe(id).cuentaDelPremio(cuerpo.llave, cuerpo.cuenta ?? null, url.searchParams.get("con") === "sesion");
        if (r.ok) decirQuienGano();
        return r.ok ? json(r.premio, 200, sinGuardar) : falla(r, sinGuardar);
      }

      // Quitar deja constancia del motivo y avisar marca a una ganadora. Las dos escrituras piden el token.
      if (partes[3] === "campana" && partes[4] === "quitar" && partes.length === 5 && req.method === "POST") {
        const cuerpo = (await leerJson(req, 200)) as { n?: unknown; motivo?: unknown } | null;
        if (
          !cuerpo ||
          typeof cuerpo.n !== "number" ||
          !Number.isSafeInteger(cuerpo.n) ||
          cuerpo.n < 1 ||
          !esMotivoDeSalida(cuerpo.motivo)
        ) {
          return json({ error: "forma" }, 400, h);
        }
        const r = await salaDe(id).quitarPersona(bearer(req), cuerpo.n, cuerpo.motivo);
        return r.ok ? new Response(null, { status: 204, headers: h }) : falla(r, h);
      }
      // La vuelta de quitar: a quiénes se quitó, y dejar que una se anote de nuevo. Las dos piden el mismo token.
      if (partes[3] === "campana" && partes[4] === "quitadas" && partes.length === 5 && req.method === "GET") {
        const sinGuardar = { ...h, "Cache-Control": "no-store" };
        const r = await salaDe(id).personasQuitadas(bearer(req));
        return r.ok ? json({ quitadas: r.quitadas }, 200, sinGuardar) : falla(r, sinGuardar);
      }
      if (partes[3] === "campana" && partes[4] === "volver" && partes.length === 5 && req.method === "POST") {
        const cuerpo = (await leerJson(req, 200)) as { cuenta?: unknown } | null;
        const cuenta = cuerpo?.cuenta;
        if (!esCuentaValida(cuenta) && !esLineaDePersona(cuenta)) return json({ error: "forma" }, 400, h);
        const r = await salaDe(id).dejarVolver(bearer(req), cuenta);
        return r.ok ? new Response(null, { status: 204, headers: h }) : falla(r, h);
      }
      if (partes[3] === "campana" && partes[4] === "avisar" && partes.length === 5 && req.method === "POST") {
        const cuerpo = (await leerJson(req, 200)) as { cuenta?: unknown } | null;
        if (!cuerpo) return json({ error: "forma" }, 400, h);
        // Una cuenta de la red, como siempre. O la línea de una persona, que solo vale en una campaña de personas (lo decide la sala).
        const r = esCuentaValida(cuerpo.cuenta)
          ? await salaDe(id).avisarGanadora(bearer(req), cuerpo.cuenta)
          : esLineaDePersona(cuerpo.cuenta)
            ? await salaDe(id).avisarGanadoraDePersona(bearer(req), cuerpo.cuenta)
            : null;
        if (r === null) return json({ error: "forma" }, 400, h);
        return r.ok ? new Response(null, { status: 204, headers: h }) : falla(r, h);
      }

      // La sesión se verifica acá, fuera del objeto: una espera de red dentro dejaría entrar otros pedidos en el medio.
      if (partes[3] === "campana" && partes[4] === "alta" && partes.length === 5 && req.method === "POST") {
        if (!origenPermitido(origen)) return json({ error: "origen" }, 403, h);
        const cuerpo = (await leerJson(req, MAX_CUERPO_ALTA)) as {
          token?: unknown;
          google?: unknown;
          d?: unknown;
          llave?: unknown;
          p?: unknown;
          perfil?: unknown;
          cuenta?: unknown;
        } | null;
        if (!cuerpo) return json({ error: "forma" }, 400, h);
        // Con el token de Google y sin el del proveedor es el alta de una campaña de personas. Todo lo que trae el pedido de una
        // campaña de cuentas sigue por el camino de siempre, que no mira el campo del perfil y nunca guarda uno.
        if (typeof cuerpo.google === "string" && cuerpo.token === undefined) {
          const enSegundoPlano = (trabajo: () => Promise<unknown>): void => trabajoEnSegundoPlano(ctx, trabajo);
          return altaDePersona(env, id, salaDe(id), cuerpo, req.headers.get("CF-Connecting-IP") ?? "sin-ip", h, enSegundoPlano);
        }
        const token = cuerpo.token;
        const d = cuerpo.d;
        const llave = cuerpo.llave;
        if (
          !formaDeToken(token, Date.now()) ||
          !equipoCifradoValido(d) ||
          typeof llave !== "string" ||
          !ES_LLAVE.test(llave)
        ) {
          return json({ error: "forma" }, 400, h);
        }
        let p: string | null = null;
        if (cuerpo.p !== undefined && cuerpo.p !== null) {
          if (typeof cuerpo.p !== "string" || !ES_PASE.test(cuerpo.p)) return json({ error: "forma" }, 400, h);
          p = cuerpo.p;
        }
        const exigirPase = env.PASE !== "0";
        if (exigirPase && p === null) return falla({ motivo: "pase" }, h);
        // La cuenta que dice tener el celular nunca es la que se anota (esa la da el proveedor): pasada la hora de cierre decide
        // si vale la pena verificar la sesión. Lo que no tiene forma de cuenta es como si no viniera.
        const cuentaDicha = esCuentaValida(cuerpo.cuenta) ? cuerpo.cuenta : null;
        const ip = req.headers.get("CF-Connecting-IP") ?? "sin-ip";
        const sala = salaDe(id);
        // Antes de llamar al proveedor: fase, pase, topes de rechazos y, si la ficha ya se verificó hace poco, el reingreso.
        const antes = await sala.prealta(ip, p, exigirPase, token, llave, d, cuentaDicha);
        if (!antes.ok) return falla(antes, h);
        if (antes.cuenta !== null) return json({ cuenta: antes.cuenta, ya: true }, 200, h);
        // Pasada la hora, una sesión que no sirve contesta lo mismo que una cuenta que no está en la lista: con otra respuesta se
        // sabría que la cuenta que dijo el celular está anotada. El proveedor caído sigue siendo `pollar`: así se reintenta.
        const tarde = antes.tarde === true;
        // Pasada la hora, la comprobación previa reservó una de las verificaciones tardías de la cuenta nombrada, en la ventana
        // `reserva`. Si el proveedor no da una respuesta, se devuelve en esa ventana y cuenta como una falla del proveedor de esa
        // cuenta, que tiene su propio tope: los reintentos de quien vuelve no gastan sus seis. Si la devolución no llega a la sala,
        // la reserva queda gastada y el celular recibe igual la respuesta que se reintenta.
        const reserva = antes.reserva;
        const sinRespuesta = async (motivo: "pollar" | "sin-pollar"): Promise<Response> => {
          if (reserva !== undefined && cuentaDicha !== null) {
            try {
              await sala.devolverVerificacionTardia(cuentaDicha, reserva);
            } catch {
              // Sin devolución la reserva queda cobrada, que es lo seguro.
            }
          }
          return falla({ motivo }, h);
        };
        const proveedor = pollarDeLaSala(env);
        if (!proveedor) return sinRespuesta("sin-pollar");
        const sesion = await proveedor.verificar(token);
        if (!sesion.ok) {
          if (sesion.motivo === "pollar") return sinRespuesta("pollar");
          await sala.rechazo(ip, token);
          return falla({ motivo: tarde ? "cerrada" : sesion.motivo }, h);
        }
        // Solo entra quien el proveedor dice que es de Google. El modo suave es solo un interruptor de emergencia.
        const via = viaPermitida(sesion.via, modoSoloGoogle(env.SOLO_GOOGLE));
        if (!via.ok) {
          // Una línea con lo que mandó el proveedor (ya saneado, sin nada de la persona): si todos quedaran afuera, se ve por qué.
          registrar("via-rechazada", { valor: sesion.viaCruda ?? "sin-campo", modo: modoSoloGoogle(env.SOLO_GOOGLE) });
          await sala.rechazo(ip, token);
          return falla({ motivo: tarde ? "cerrada" : "solo-google" }, h);
        }
        const anterior = await sala.yaEsta(sesion.usuario, llave, ip, token, sesion.vence, d);
        if (!anterior.ok) return falla(anterior, h);
        if (anterior.cuenta !== null) return json({ cuenta: anterior.cuenta, ya: true }, 200, h);
        let cuenta = sesion.cuenta;
        if (cuenta === null) {
          const billetera = await proveedor.billeteraDe(sesion.usuario);
          // El proveedor no dio la billetera: como con la sesión, una reserva tardía se devuelve (antes de la hora no hay ninguna).
          if (!billetera.ok) return sinRespuesta("pollar");
          if (billetera.cuenta === null) {
            // Costó dos llamadas al proveedor: cuenta como un rechazo de esa ficha, así repetirla no lo llama sin límite.
            // La sesión es buena y solo espera su cuenta: no suma al tope de la conexión, que llenarían solas las
            // personas con cuenta nueva detrás de la misma wifi.
            await sala.rechazo(ip, token, false);
            return falla({ motivo: "sin-billetera" }, h);
          }
          cuenta = billetera.cuenta;
        }
        const r = await sala.anotarPersona({
          usuario: sesion.usuario,
          cuenta,
          d,
          llave,
          ip,
          p,
          exigirPase,
          via: via.via,
          token,
          vence: sesion.vence,
        });
        if (!r.ok) return falla(r, h);
        return r.ya ? json({ cuenta: r.cuenta, ya: true }, 200, h) : json({ cuenta: r.cuenta }, 201, h);
      }

      // Consulta de solo lectura: no exige origen, pero sin la llave del celular no dice si la cuenta está anotada.
      if (partes[3] === "campana" && partes[4] === "yo" && partes.length === 5 && req.method === "POST") {
        const cuerpo = (await leerJson(req, 300)) as { cuenta?: unknown; llave?: unknown; c?: unknown } | null;
        // Sin cuenta, con la llave del celular sola: es la consulta de una campaña de personas. En una de cuentas, la sala contesta forma.
        if (cuerpo && cuerpo.cuenta === undefined && typeof cuerpo.llave === "string" && ES_LLAVE.test(cuerpo.llave)) {
          const propio = await salaDe(id).estadoDePersona(cuerpo.llave, url.searchParams.get("con") === "mira");
          return propio.ok ? json(cuerpoDeEstadoDeCelular(propio), 200, h) : falla(propio, h);
        }
        if (!cuerpo || !esCuentaValida(cuerpo.cuenta) || typeof cuerpo.llave !== "string" || !ES_LLAVE.test(cuerpo.llave)) {
          return json({ error: "forma" }, 400, h);
        }
        // La marca de correo confirmado deja de ser una lectura: con la marca prendida pide un origen del sitio. Apagada, se ignora.
        let confirmo = false;
        if (cuerpo.c !== undefined && marcaDeCorreoPrendida(env)) {
          if (cuerpo.c !== true) return json({ error: "forma" }, 400, h);
          if (!origenPermitido(origen)) return json({ error: "origen" }, 403, h);
          confirmo = true;
        }
        const r = await salaDe(id).estadoDeCelular(cuerpo.cuenta, cuerpo.llave, confirmo);
        return r.ok ? json(cuerpoDeEstadoDeCelular(r), 200, h) : falla(r, h);
      }

      if (partes[3] === "equipos") {
        if (partes.length === 4 && req.method === "POST") {
          if (!origenPermitido(origen)) return json({ error: "origen" }, 403, h);
          const cuerpo = (await leerJson(req, MAX_CUERPO_EQUIPO)) as { cuenta?: unknown; d?: unknown; llave?: unknown; correccion?: unknown } | null;
          // Una cuenta, o el nombre provisorio de un equipo que se anota sin cuenta (issue 575).
          const esQuien = (x: unknown): x is string => esCuentaValida(x) || esCuentaPendiente(x);
          if (!cuerpo || !esQuien(cuerpo.cuenta)) return json({ error: "forma" }, 400, h);
          // La llave del celular: sin ella no hay forma de probar después que es el mismo celular.
          if (typeof cuerpo.llave !== "string" || !ES_LLAVE.test(cuerpo.llave)) return json({ error: "forma" }, 400, h);
          // La corrección (la cuenta anterior que la página lleva): si viene, tiene que ser una cuenta o un nombre
          // provisorio; mal formada, el pedido no entra. Un nombre provisorio no reemplaza a otro equipo: solo se corrige a sí mismo.
          const correccion = typeof cuerpo.correccion === "string" && cuerpo.correccion !== "" ? cuerpo.correccion : undefined;
          if (correccion !== undefined && !esQuien(correccion)) return json({ error: "forma" }, 400, h);
          if (correccion !== undefined && esCuentaPendiente(cuerpo.cuenta) && correccion !== cuerpo.cuenta) return json({ error: "forma" }, 400, h);
          // Sin los datos, el pedido solo pone la cuenta a un equipo que ya está y todavía no la tenía: lleva su nombre
          // provisorio como corrección y una cuenta de verdad. Mover a un equipo de una cuenta a otra lleva sus datos.
          const soloCuenta = cuerpo.d === undefined && esCuentaPendiente(correccion) && esCuentaValida(cuerpo.cuenta);
          if (!soloCuenta && !equipoCifradoValido(cuerpo.d)) return json({ error: "forma" }, 400, h);
          const d = soloCuenta ? undefined : (cuerpo.d as string);
          const r = await salaDe(id).anotarEquipo(cuerpo.cuenta, d, cuerpo.llave, req.headers.get("CF-Connecting-IP") ?? "sin-ip", correccion);
          // Si vino el nombre provisorio de un equipo que ya puso su cuenta, se dice cuál es: el celular la adopta.
          return r.ok ? json({ n: r.n, estado: r.estado, ...(r.cuenta !== cuerpo.cuenta ? { cuenta: r.cuenta } : {}) }, 201, h) : falla(r, h);
        }
        if (partes.length === 4 && req.method === "GET") {
          const desde = Math.max(0, Math.floor(Number(url.searchParams.get("desde") ?? "0")) || 0);
          const r = await salaDe(id).leerEquipos(bearer(req), desde);
          return r.ok ? json(r.equipos, 200, h) : falla(r, h);
        }
        const quien = partes[4] ?? "";
        if (partes.length === 5 && req.method === "GET" && (esCuentaValida(quien) || esCuentaPendiente(quien))) {
          const r = await salaDe(id).equipoDe(quien);
          // Por el nombre provisorio de un equipo que ya puso su cuenta, también la cuenta: el celular donde se anotó la adopta.
          return r.ok ? json({ n: r.n, estado: r.estado, ...(r.cuenta !== quien ? { cuenta: r.cuenta } : {}) }, 200, h) : falla(r, h);
        }
        if (partes.length === 5 && (req.method === "PUT" || req.method === "DELETE")) {
          const n = Number(quien);
          if (!Number.isInteger(n) || n < 1) return json({ error: "forma" }, 400, h);
          if (req.method === "DELETE") {
            const r = await salaDe(id).quitarEquipo(bearer(req), n);
            return r.ok ? new Response(null, { status: 204, headers: h }) : falla(r, h);
          }
          const cuerpo = (await leerJson(req, 200)) as { estado?: unknown } | null;
          if (!cuerpo || !esEstadoEquipo(cuerpo.estado)) return json({ error: "forma" }, 400, h);
          const r = await salaDe(id).cambiarEstado(bearer(req), n, cuerpo.estado);
          return r.ok ? new Response(null, { status: 204, headers: h }) : falla(r, h);
        }
      }

      // La ronda compartida: la pantalla (con el token) fija qué ronda decide y con qué lista.
      if (partes.length === 4 && partes[3] === "ronda" && req.method === "PUT") {
        const cuerpo = await leerJson(req, MAX_CUERPO_RONDA);
        const ronda = cuerpo === null ? null : validarRondaDeSala(cuerpo);
        if (!ronda) return json({ error: "forma" }, 400, h);
        const r = await salaDe(id).fijarRonda(bearer(req), ronda);
        return r.ok ? new Response(null, { status: 204, headers: h }) : falla(r, h);
      }

      // Cerrar la lista: con el token, desde la pantalla. Después ya no entra nadie.
      if (partes.length === 4 && partes[3] === "cierre" && req.method === "POST") {
        const r = await salaDe(id).cerrarLista(bearer(req));
        return r.ok ? new Response(null, { status: 204, headers: h }) : falla(r, h);
      }

      // Lo que mira el celular del participante cada 3 s: la lista cifrada (la clave viaja en el QR), el estado y la ronda.
      if (partes.length === 4 && partes[3] === "vivo" && req.method === "GET") {
        const desde = Math.max(0, Math.floor(Number(url.searchParams.get("desde") ?? "0")) || 0);
        const r = await salaDe(id).vivo(desde);
        return r.ok ? json({ hay: r.hay, estado: r.estado, ronda: r.ronda, ns: r.ns, nombres: r.nombres }, 200, h) : falla(r, h);
      }

      // El personaje que elige el celular que se anotó: solo desde el sitio, con la llave de ese celular.
      if (partes.length === 4 && partes[3] === "personaje" && req.method === "POST") {
        if (!origenPermitido(origen)) return json({ error: "origen" }, 403, h);
        const cuerpo = (await leerJson(req, 250)) as { llave?: unknown; p?: unknown; cuenta?: unknown } | null;
        const { llave, p = null, cuenta = null } = cuerpo ?? {};
        if (typeof llave !== "string" || !ES_LLAVE.test(llave) || !(p === null || p === "" || personajeValido(p))) return json({ error: "forma" }, 400, h);
        if (cuenta !== null && !esCuentaValida(cuenta)) return json({ error: "forma" }, 400, h);
        const sinGuardar = { ...h, "Cache-Control": "no-store" };
        const r = await salaDe(id).elegirPersonaje(llave, cuenta, p, url.searchParams.get("con") === "mira");
        if (!r.ok) return falla(r, sinGuardar);
        return r.mio ? json(r.mio, 200, sinGuardar) : new Response(null, { status: 204, headers: sinGuardar });
      }
      if (partes[3] === "campana" && partes[4] === "personajes" && partes.length === 5 && req.method === "GET") {
        const sinGuardar = { ...h, "Cache-Control": "no-store" };
        const r = await salaDe(id).personajesDeCampana(bearer(req));
        return r.ok ? json({ personajes: r.personajes }, 200, sinGuardar) : falla(r, sinGuardar);
      }

      // La pantalla abre su WebSocket. Los navegadores mandan el origen: solo el sitio.
      if (partes.length === 4 && partes[3] === "pantalla" && req.method === "GET") {
        if (origen && !origenPermitido(origen)) return json({ error: "origen" }, 403, h);
        return salaDe(id).fetch(req);
      }
      return json({ error: "no-existe" }, 404, h);
    }

    // La página del celular: s.tinkazo.app/<id>. No toca la sala: la pregunta la hace la página al sumar.
    if (req.method === "GET" && partes.length === 1 && partes[0] && ES_ID.test(partes[0])) {
      return new Response(paginaCelular(), { headers: CABECERAS_PAGINA });
    }
    if (req.method === "GET" && partes.length === 0) return Response.redirect(SITIO, 302);
    return new Response("No existe.", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  },
};

/**
 * Toda respuesta sale con las cabeceras de seguridad de los servicios (`workers/cabeceras.ts`). La página del celular
 * conserva su propia política, y el 101 de un WebSocket pasa tal cual. Si algo falla sin que una ruta lo espere, queda
 * anotado y contesta un 500 con ellas, sin las de CORS.
 */
export default {
  async fetch(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    try {
      return conSeguridad(await rutas.fetch(req, env, ctx));
    } catch (e) {
      registrar("error-interno", { donde: "fetch", error: rastroDe(e) });
      return conSeguridad(json({ error: "interno" }, 500));
    }
  },
} satisfies ExportedHandler<Env>;
