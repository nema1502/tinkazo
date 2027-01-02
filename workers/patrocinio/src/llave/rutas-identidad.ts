/**
 * Las rutas de la identidad de la llave de quien organiza (contrato de las rutas, 1 a 4, 6 y 7), en el objeto:
 *
 *   1. POST /v1/llave/desafio          {proposito}   200 {desafio, vence}
 *   2. POST /v1/llave/entrar           {token}       200 {sesion, vence, sujeto?}   401 token {razon}   403 bloqueada   503 google
 *                                      409 falta-codigo   (ese correo ya tiene una cuenta que entra con un código)
 *   3. GET  /v1/llave/estado           (sesión)      200 {llaves, sorteos, cupoMes, regalo, topes, antes?}   401 sesion {razon}
 *   4. POST /v1/llave/regalo           (sesión) {}   200 {dado, …} (o {dado:false, motivo:"ya"|"otro-camino"|"cerrado"})   429 freno {que}   401 sesion
 *                                      Con GRATIS_MES=1, la misma ruta da los de cada mes a quien empezó con la llave
 *   6. POST /v1/llave/perdida          {token, cuenta}   200 {estado:"perdida", sesion, vence, sujeto?}   401 token   403 ajena | bloqueada   404 sin-llave
 *                                      409 creando (solo se marca una activa o una alterada)   409 falta-codigo (su cuenta entra con un código)
 *   7. POST /v1/llave/cerrar-sesiones  (sesión) {}   200 {}   401 sesion
 *
 * La capa común (ruta, método, origen, cuerpo, forma y forma de la sesión) ya pasó en el Worker. Acá: el token de Google con su
 * desafío, la sesión con su mac y su vigencia, y lo que cada ruta escribe. El orden es siempre el mismo: primero todo lo que
 * espera (las llaves de Google, los HMAC) y después, en un solo tramo sin esperas, mirar la fila de la persona, gastar el
 * desafío y escribir. La hora se vuelve a leer después de cada espera (`ContextoLlave.reloj`): el vencimiento del token, su
 * frescura, el desafío y la sesión se miran con la hora de después de esperar, nunca con la de cuando llegó el pedido. Un token
 * que no empiece como sesión propia nunca llega acá, y nada de esto llama al proveedor de cuentas.
 *
 * El desafío (ruta 1) lo contesta el Worker sin llegar al objeto (`desafio.ts`): no escribe nada. El manejador de acá hace lo
 * mismo, sin escribir, por si un pedido de desafío llegara al objeto.
 *
 * Al entrar, y en el mismo tramo, la unión sola de las cuentas de antes (`uniones.ts`): solo con un correo de Gmail y contra el
 * índice del libro. La sesión que sale lleva como emisión la del token de Google (su `iat`), nunca anterior al último corte de
 * sesiones: la ventana para crear con ella se cuenta desde el último Google.
 *
 * Nada de lo que se anota lleva la persona, el correo, el token, la sesión ni la cuenta: solo motivos fijos.
 */
import { ERRORES, type Motivo, type PedidoDesafio, type PedidoEntrar, type PedidoPerdida, type Proposito, type RespuestaEstado } from "../../../../src/llave/contrato-portero";
import { mesDelGratis } from "../config";
import type { Respuesta } from "../servicio";
import { emitirDesafio, leerDesafio } from "./desafio";
import { type Cuenta, Formas, personaDelCorreo } from "./formas-de-entrar";
import { grupoDeFreno } from "./freno-de-grupo";
import { frescura, verificarIdentidadDeGoogle } from "./identidad-google";
import type { ContextoLlave, ManejadorLlave } from "./index-llave";
import { type FilaPersona, Personas, huellaDeCorreo, normalizarCorreo, personaDe, topesDeCrear } from "./personas";
import { pedirGoogleEnCadaLlave, prepararQuienEntra } from "./quien-entra";
import { reglasDelRegalo } from "./regalo-del-mes";
import { type CargaDeSesion, SESION_PARA_CREAR_MS, emitirSesion, leerSesion, vigente } from "./sesion";
import { unionesListas } from "./tablas-llave";
import { limitesDeTitular, unionEnPausa } from "./topes-llave";
import { Uniones, esGmail } from "./uniones";

const error = (motivo: Motivo, extra: Record<string, unknown> = {}): Respuesta => ({ estado: ERRORES[motivo].estado, cuerpo: { motivo, ...extra } });

/** De quién es la cuenta, para sumar a una sesión que sale de un Google unido a la de un correo: el sitio no lo puede saber por el token. */
export const sujetoDeLaUnida = (id: Extract<Identidad, { ok: true }>): { sujeto?: string } => (id.google?.unida ? { sujeto: id.google.unida.sujeto } : {});

const anotar = (c: ContextoLlave, evento: string, datos: Record<string, string | number>): void => c.registrar?.(evento, datos);

/** El desafío que trae un token, con su firma ya mirada: lo que hace falta para gastarlo en el tramo que escribe. */
type DesafioLeido = { desafio: string; proposito: Proposito; vence: number };

/**
 * Quién es, según un token de Google bueno, fresco y con un desafío del portero por nonce. El desafío se gasta después. `correo`
 * es el del token, en memoria y solo para el aviso por correo (crear y perdida) y para saber si es de Gmail (la unión sola):
 * nunca se guarda, se anota ni se devuelve. `emitido` es la hora de emisión del token (ms), la de la sesión que salga de él.
 *
 * Crear acepta también la sesión recién hecha (`identidadDeSesion`): entonces no hay correo, `sesion` trae su carga (se vuelve a
 * mirar en el tramo que escribe) y el desafío es el de la sesión, que se gasta igual: una sesión sirve para una sola creación.
 *
 * `google`, solo con un token: el usuario de Google y su persona calculada (`forma`). Es `persona`, salvo que ese Google se haya unido
 * a la cuenta de un correo (`formas-de-entrar.ts`): entonces `persona` es esa (`unida`), y va sin huella para no cambiarle la suya.
 * `delCorreo` es la persona que tendría su correo con un código, o null si es de Gmail: quien va a crear una cuenta mira antes que ese
 * correo no tenga la suya (`Formas.faltaParaGoogle`), con el correo propio prendido o apagado.
 */
export type Identidad =
  | { ok: true; persona: string; huella: string | null; correo: string | null; emitido: number; desafio: DesafioLeido; sesion?: CargaDeSesion; google?: { usuario: string; forma: string; delCorreo: string | null; unida: Cuenta | null } }
  | { ok: false; respuesta: Respuesta };

/**
 * El token de Google de quien pide: la firma y lo demás (`identidad-google.ts`), que sea de hace menos de 300 s (`viejo`) y que
 * traiga por nonce un desafío emitido por el portero para este propósito, con su firma buena (`nonce`). Sin las llaves de
 * Google, 503 `google`. Después, la persona y la huella de su correo, con sus dos secretos. El correo no sale de acá. Si el
 * desafío venció o ya se usó lo mira `Personas.gastarDesafio`, en el tramo que escribe.
 */
export async function identidadDe(token: string, proposito: Proposito, c: ContextoLlave): Promise<Identidad> {
  // El reloj, no una hora fija: el vencimiento del token se mira con la hora de después de traer las llaves de Google.
  const v = await verificarIdentidadDeGoogle(token, { clienteId: c.cfg.llave.googleClientId ?? "", ahora: c.reloj, ...(c.google ?? {}) });
  if (!v.ok) {
    anotar(c, "llave-token", { razon: v.motivo });
    return { ok: false, respuesta: v.motivo === "llaves-no-disponibles" ? error("google") : error("token", { razon: v.motivo }) };
  }
  const fresco = frescura(v.iat, c.reloj());
  if (fresco) {
    anotar(c, "llave-token", { razon: fresco });
    return { ok: false, respuesta: error("token", { razon: fresco }) };
  }
  const d = v.nonce === null ? null : await leerDesafio(v.nonce, proposito, c.claves.sesion);
  if (v.nonce === null || d === null) {
    anotar(c, "llave-token", { razon: "nonce" });
    return { ok: false, respuesta: error("token", { razon: "nonce" }) };
  }
  const [forma, huella, delCorreo] = await Promise.all([
    personaDe(v.usuario, c.claves.persona),
    huellaDeCorreo(v.correo, c.claves.correo),
    esGmail(v.correo) || normalizarCorreo(v.correo) === null ? null : personaDelCorreo(v.correo, c.claves.persona),
  ]);
  // `frescura` ya miró que `iat` esté: nunca después de ahora.
  const emitido = Math.min(Math.floor((v.iat ?? 0) * 1000), c.reloj());
  const unida = new Formas(c.sql).unidaA(forma);
  return { ok: true, persona: unida?.persona ?? forma, huella: unida ? null : huella, correo: v.correo, emitido, desafio: { desafio: v.nonce, proposito, vence: d.vence }, google: { usuario: v.usuario, forma, delCorreo, unida } };
}

/**
 * Lo que frena a un Google en el tramo que escribe, antes de gastar nada: que su correo ya tenga una cuenta que entra con un código
 * (`Formas.faltaParaGoogle`), o que mientras se esperaba se haya unido a otra cuenta, o soltado (`nonce`: se pide otro Google, que ya abre
 * la que corresponde). Si no, nacería una segunda cuenta a la que ese Google no vuelve a llegar.
 */
export function frenaAlGoogle(c: ContextoLlave, id: Extract<Identidad, { ok: true }>): "falta-codigo" | "bloqueada" | "nonce" | null {
  if (!id.google) return null;
  const formas = new Formas(c.sql);
  if (formas.unidaA(id.google.forma)?.persona !== id.google.unida?.persona) return "nonce";
  return formas.faltaParaGoogle(id.google.forma, id.google.delCorreo);
}

/** El prefijo del desafío de una sesión usada para crear: el mac de la sesión, que no choca con ningún desafío de verdad. */
const DESAFIO_DE_SESION = "sesion:";
/** El desafío de crear que es una sesión emitida en `emitida`: gastado, esa sesión ya no prepara ningún aparato. */
export const desafioDeSesion = (sesion: string, emitida: number): DesafioLeido => ({ desafio: `${DESAFIO_DE_SESION}${sesion.slice(sesion.lastIndexOf(".") + 1)}`, proposito: "crear", vence: emitida + SESION_PARA_CREAR_MS });

/**
 * Quién es, según la sesión propia de la cabecera, para crear en lugar del token de Google: su mac bueno, que no haya vencido, que
 * se haya emitido hace menos de 180 s (`vieja`) y, con la fila de la persona de ahora, que siga vigente. El desafío es la sesión
 * misma (su mac, con su vencimiento a los 180 s): se gasta en el tramo que escribe, así una sesión sirve para una sola creación.
 * Sin correo: el aviso por correo no sale, y la unión sola ya la hizo la entrada que dio la sesión.
 */
export async function identidadDeSesion(sesion: string | null, c: ContextoLlave): Promise<Identidad> {
  const s = await sesionDe(sesion, c);
  if (!s.ok) return s;
  const ahora = c.reloj();
  if (s.carga.e > ahora && ahora - s.carga.i >= SESION_PARA_CREAR_MS) return { ok: false, respuesta: error("sesion", { razon: "vieja" }) };
  const v = personaVigente(s.carga, new Personas(c.sql, c.cupos), ahora);
  if (!v.ok) return v;
  return { ok: true, persona: s.carga.p, huella: null, correo: null, emitido: s.carga.i, desafio: desafioDeSesion(sesion ?? "", s.carga.i), sesion: s.carga };
}

/**
 * La unión sola de las cuentas de antes al entrar o al crear con un token de Google (`Uniones.unirSola`): solo con un correo de
 * Gmail, con las tablas de las uniones y sin la pausa `llave_union`. Síncrono, dentro del tramo que gasta el desafío y anota a la
 * persona. Devuelve lo que se anota en el registro, o null si no hay nada que anotar (sin cuentas de antes con su correo).
 */
export function unirAlEntrar(c: ContextoLlave, p: { persona: string; huella: string | null; correo: string | null }, ahora: number): Record<string, string | number> | null {
  if (p.huella === null || p.correo === null || !unionesListas(c.tablas)) return null;
  const uniones = new Uniones(c.sql);
  if (uniones.usuariosDeLaHuella(p.huella).length === 0) return null;
  if (unionEnPausa(ajustesDe(c))) return { via: "correo", resultado: "pausa" };
  if (!esGmail(p.correo)) return { via: "correo", resultado: "no-gmail" };
  const r = uniones.unirSola(p.persona, p.huella, ahora);
  return r.resultado === "unida" ? { via: "correo", resultado: "unida", cuantos: r.cuantos } : { via: "correo", resultado: r.resultado };
}

/** La carga de la sesión, con su mac bueno. Que siga vigente se mira después, con la fila de la persona, en el tramo que escribe. */
export async function sesionDe(sesion: string | null, c: ContextoLlave): Promise<{ ok: true; carga: CargaDeSesion } | { ok: false; respuesta: Respuesta }> {
  if (sesion === null) return { ok: false, respuesta: error("sesion", { razon: "forma" }) };
  const s = await leerSesion(sesion, c.claves.sesion);
  return s.ok ? s : { ok: false, respuesta: error("sesion", { razon: s.razon }) };
}

/** La fila de la persona de una sesión que sigue vigente, o el 401 que corresponde. Síncrono. */
export function personaVigente(carga: CargaDeSesion, personas: Personas, ahora: number): { ok: true; fila: FilaPersona } | { ok: false; respuesta: Respuesta } {
  const fila = personas.leer(carga.p);
  const v = vigente(carga, fila, ahora);
  if (!v.ok || !fila) return { ok: false, respuesta: error("sesion", { razon: v.ok ? "cortada" : v.razon }) };
  return { ok: true, fila };
}

/** Lo que se ajustó en caliente, leído de los ajustes del objeto. */
const ajustesDe = (c: ContextoLlave) => (clave: string) => c.cupos.ajuste(clave);

/** 1. Un desafío nuevo de un solo uso, para pasarlo como nonce a Google. No escribe nada: lo firma el portero. */
const desafio: ManejadorLlave = async (p, c) => {
  const { proposito } = p.pedido as PedidoDesafio;
  return { estado: 200, cuerpo: { ...(await emitirDesafio(proposito, c.reloj(), c.claves.sesion)) } };
};

/** 2. Entrar con un token de Google y su desafío de `entrar`: la persona se anota y recibe su sesión. */
const entrar: ManejadorLlave = async (p, c) => {
  const { token } = p.pedido as PedidoEntrar;
  const id = await identidadDe(token, "entrar", c);
  if (!id.ok) return id.respuesta;
  const anotarQuien = await prepararQuienEntra(c, id, token);
  const personas = new Personas(c.sql, c.cupos);
  // La hora de después de todas las esperas: para gastar el desafío, anotar la entrada y emitir la sesión.
  const ahora = c.reloj();
  // Un solo tramo sin esperas: el desafío se gasta en el mismo momento en que se acepta el token, y ahí mismo la unión sola.
  // Se escriben dentro del tramo: con la aserción, el tipo no se angosta a null.
  let union = null as Record<string, string | number> | null;
  let corte = 0;
  const r = c.sql.transaccion(() => {
    // Sin gastar el desafío: el mismo Google sirve en `correo/entrar`, con el código.
    const falta = frenaAlGoogle(c, id);
    if (falta) return falta;
    if (!personas.gastarDesafio(id.desafio, ahora)) return "nonce" as const;
    const e = personas.entrar({ persona: id.persona, huella: id.huella }, ahora);
    if (e === "ok") {
      union = unirAlEntrar(c, id, ahora);
      corte = personas.leer(id.persona)?.sesion_desde ?? 0;
      anotarQuien(Math.max(ahora, corte));
    }
    return e;
  });
  anotar(c, "llave-entrar", { resultado: r });
  if (union) anotar(c, "llave-union", union);
  if (r === "nonce") return error("token", { razon: "nonce" });
  if (r === "bloqueada" || r === "falta-codigo") return error(r);
  // La emisión es la del token, nunca anterior al último corte de sesiones (la sesión saldría cortada).
  return { estado: 200, cuerpo: { ...(await emitirSesion(id.persona, Math.max(id.emitido, corte), c.claves.sesion)), ...sujetoDeLaUnida(id) } };
};

/**
 * 3. El estado de la persona: sus cuentas, sus sorteos del portero, su cupo del mes, su regalo y sus topes de crear. No cambia
 * derechos ni sesiones. Para el regalo puede poner al día la lista interna de pendientes (`ponerAlDia`), como la bienvenida y el
 * conciliador: si esa escritura falla, contesta igual, con el regalo cerrado (`Personas.hayRegalosSinConciliar`).
 *
 * Con el gratis por mes suma `gratisMes` (el mes del portero y lo que falta para que cambie, como `/v1/alta/estado`) y, en el
 * regalo, `renovacion` si lo que le toca a la persona es el de un mes siguiente al primero. Con el evento que cuenta como uno, y solo
 * a quien pide `?evento=1`, suma `evento`.
 */
const estado: ManejadorLlave = async (p, c) => {
  const s = await sesionDe(p.sesion, c);
  if (!s.ok) return s.respuesta;
  const grupo = await grupoDeFreno(p.ip, c.claves.sesion);
  const personas = new Personas(c.sql, c.cupos);
  const ahora = c.reloj();
  const v = personaVigente(s.carga, personas, ahora);
  if (!v.ok) return v.respuesta;
  const persona = v.fila.persona;
  const ajuste = ajustesDe(c);
  const lim = limitesDeTitular(c.cfg, ajuste);
  const cupo = c.cupos.consultar(persona, ahora, lim);
  const q = c.cupos.quedanDeLaBolsa(persona, ahora);
  const t = topesDeCrear(personas.filasParaTopes(persona), ahora);
  const regalo = personas.estadoDelRegalo({ persona, huella: v.fila.huella_correo, ...reglasDelRegalo(c, grupo) }, ahora);
  const renovacion = c.cfg.gratisMes && regalo !== "dado" && personas.tieneRegalo(persona);
  // El evento de hoy, solo si el sitio lo entiende (`?evento=1`) y hay algo que decir.
  const evento = p.evento === true ? c.cupos.eventoDe({ cuenta: "", titular: persona }, ahora, lim) : null;
  // Las cuentas de antes, solo si hay algo que decir y sus tablas están.
  const antes = unionesListas(c.tablas) ? new Uniones(c.sql).antesDe(persona, v.fila.huella_correo) : null;
  const cuerpo: RespuestaEstado = {
    llaves: personas.llavesDe(persona),
    sorteos: { quedan: q.quedan, venceProximo: q.proximoVence?.fecha ?? null },
    cupoMes: { sellos: cupo.sellos, max: cupo.maxSellos, liberaEn: cupo.liberaEn },
    regalo: { estado: regalo, ...(renovacion ? { renovacion: true as const } : {}) },
    topes: { activas: t.activas, maxActivas: t.maxActivas, puedeCrear: t.puedeCrear, proximaEn: t.proximaEn },
    ...(c.cfg.gratisMes ? { gratisMes: mesDelGratis(ahora) } : {}),
    ...(antes ? { antes } : {}),
    ...(evento ? { evento } : {}),
  };
  return { estado: 200, cuerpo: { ...cuerpo } };
};

/**
 * 4. El regalo de la persona: los sorteos de la bienvenida de la red, uno por persona y por correo entre los dos caminos, con sus
 * frenos: los de todas las personas (por día y por hora) y el de su conexión (por día, con el mismo grupo que usa crear). Con el
 * regalo cerrado por la misma regla que el del proveedor (`regaloDeLlaveCerrado`), `{dado: false, motivo: "cerrado"}`. Con el
 * gratis por mes, da también los de cada mes siguiente a quien empezó con la llave (`Personas.darRegalo`).
 */
const regalo: ManejadorLlave = async (p, c) => {
  const s = await sesionDe(p.sesion, c);
  if (!s.ok) return s.respuesta;
  const grupo = await grupoDeFreno(p.ip, c.claves.sesion);
  const personas = new Personas(c.sql, c.cupos);
  // Desde acá, sin esperas: la sesión se mira con la fila de la persona en el mismo tramo en que se da el regalo.
  const ahora = c.reloj();
  const v = personaVigente(s.carga, personas, ahora);
  if (!v.ok) return v.respuesta;
  const reglas = reglasDelRegalo(c, grupo);
  const r = personas.darRegalo({ persona: v.fila.persona, huella: v.fila.huella_correo, sorteos: c.cfg.bienvenidaSorteos, dias: c.cfg.bienvenidaDias, ...reglas }, ahora);
  // Cerrado, la bitácora dice si es porque quedan regalos del proveedor sin conciliar (falta una vuelta del relleno).
  const datos: Record<string, string | number> = { resultado: "freno" in r ? `freno-${r.freno}` : r.dado ? (r.renovado ? "renovado" : "dado") : r.motivo };
  if (!("freno" in r) && !r.dado && r.motivo === "cerrado" && !reglas.cerrado) datos.sinConciliar = 1;
  anotar(c, "llave-regalo", datos);
  // El de la conexión se dice aparte (`ip`, como en los topes de crear): mañana, o desde otra conexión, anda.
  if ("freno" in r) return error("freno", { que: r.freno === "conexion" ? "ip" : r.freno });
  // Que sea una renovación queda en la bitácora: la respuesta es la de siempre.
  return { estado: 200, cuerpo: r.dado ? { dado: true, sorteos: r.sorteos, vence: r.vence } : { ...r } };
};

/**
 * 6. Marcar perdida una cuenta propia, con un token de Google y su desafío de `perdida`: la cuenta deja de sellar, todas las
 * sesiones de la persona se cortan y quien llama recibe una nueva. Idempotente: el mismo pedido otra vez (con el token entero
 * válido, su desafío ya usado por ese mismo pedido, la cuenta ya perdida y ningún corte de sesiones después,
 * `Personas.perdidaRepetida`) recibe el mismo 200 con una sesión nueva, sin gastar nada ni volver a cortar sesiones. Cualquier
 * otra repetición del desafío, 401 nonce: también después de cerrar todas las sesiones o de marcar otra cuenta perdida.
 */
const perdida: ManejadorLlave = async (p, c) => {
  const { token, cuenta } = p.pedido as PedidoPerdida;
  const id = await identidadDe(token, "perdida", c);
  if (!id.ok) return id.respuesta;
  const anotarQuien = await prepararQuienEntra(c, id, token);
  const personas = new Personas(c.sql, c.cupos);
  // La hora de después de todas las esperas. Las sesiones emitidas hasta este instante quedan cortadas; la nueva se emite un
  // milisegundo después y vale.
  const ahora = c.reloj();
  const desde = ahora + 1;
  const r = c.sql.transaccion(() => {
    // Sin gastar el desafío: la cuenta de ese correo entra con un código, y se marca por `correo/perdida`.
    const falta = frenaAlGoogle(c, id);
    if (falta) return falta;
    if (!personas.gastarDesafio(id.desafio, ahora)) {
      // El mismo pedido otra vez (se perdió la respuesta), sin ningún corte de sesiones después: la mirada idempotente, que solo
      // lee. La sesión nueva vale: el corte de aquel pedido fue antes de `desde`.
      return personas.perdidaRepetida({ persona: id.persona, cuenta, desafio: id.desafio }, ahora) ? ("repetida" as const) : ("nonce" as const);
    }
    const m = personas.marcarPerdida({ persona: id.persona, huella: id.huella, cuenta }, ahora);
    if (m === "ok") {
      personas.cortarSesiones(id.persona, desde);
      personas.anotarPerdidaHecha(id.desafio, cuenta, id.persona);
      // Con la hora de este corte: los demás aparatos de la persona siguen entrando con la huella.
      anotarQuien(desde);
    }
    return m;
  });
  anotar(c, "llave-perdida", { resultado: r });
  if (r === "nonce") return error("token", { razon: "nonce" });
  // Una persona bloqueada no marca nada, no corta nada y no recibe sesión.
  if (r === "bloqueada" || r === "falta-codigo") return error(r);
  if (r === "sin-llave") return error("sin-llave");
  if (r === "ajena") return error("ajena");
  // Todavía se está creando: su fila queda como está y no se corta ninguna sesión.
  if (r === "creando") return error("creando");
  // El aviso por correo, solo la primera vez (el mismo pedido repetido no vuelve a avisar). Nunca hace esperar ni fallar.
  if (r === "ok" && id.correo !== null) c.aviso?.(id.correo, "perdida");
  return { estado: 200, cuerpo: { estado: "perdida", ...(await emitirSesion(id.persona, desde, c.claves.sesion)), ...sujetoDeLaUnida(id) } };
};

/** 7. Cerrar todas las sesiones de la persona, también la de este pedido. Idempotente. */
const cerrarSesiones: ManejadorLlave = async (p, c) => {
  const s = await sesionDe(p.sesion, c);
  if (!s.ok) return s.respuesta;
  const personas = new Personas(c.sql, c.cupos);
  const ahora = c.reloj();
  const v = personaVigente(s.carga, personas, ahora);
  if (!v.ok) return v.respuesta;
  personas.cortarSesiones(v.fila.persona, ahora + 1);
  // En ningún aparato alcanza con la huella hasta confirmar ahí con Google (#557).
  pedirGoogleEnCadaLlave(c.sql, v.fila.persona, c.cfg.llave.huella, c.registrar);
  anotar(c, "llave-cerrar-sesiones", { resultado: "ok" });
  return { estado: 200, cuerpo: {} };
};

/** Los manejadores de este paquete, por ruta. */
export const MANEJADORES_DE_IDENTIDAD = { desafio, entrar, estado, regalo, perdida, "cerrar-sesiones": cerrarSesiones } as const;
