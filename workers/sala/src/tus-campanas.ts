/**
 * Tus campañas desde cualquier navegador: las dos rutas de la sala que le dicen a una cuenta cuáles son sus campañas
 * (`POST /v1/mis-campanas`) y le dan una para usar en esta compu (`POST /v1/campana/recuperar`). No depende de Cloudflare: lo
 * que habla con los objetos entra como un puerto, así se prueba en Node. `index.ts` lo arma con los objetos de verdad.
 *
 * Quién puede: solo una sesión que el proveedor verifica, que entró por Google y cuya cuenta es la dueña del evento. La cuenta
 * sale siempre del proveedor, nunca del pedido. Un evento ajeno, uno que no existe y uno que ya venció contestan lo mismo.
 * La clave que descifra los nombres nunca pasa por acá: no la tiene el servidor. Tampoco sale nunca el id de una sala que no
 * se entrega con una toma, ni el texto firmado de la lista.
 */
import { verificarCuentaDeCampanas } from "./activar";
import type { DepsDeCuenta, RespuestaDeActivar } from "./activar";
import { textoDePersonas } from "./activar-cupos";
import type { FichaDeCampana, FilaDeLaLista, PreparacionDeToma } from "./activar-cupos";
import type { EventoSinAbrir } from "./lugares-sql";
import { ESPERA_RESERVA_MS, ES_EVENTO_CAMPANA, VIDA_CAMPANA_MS } from "./campana";
import { esPersona } from "./quien-organiza";
import type { Fase } from "./campana";
import { VIDAS_DE_ESPERA } from "./premio-siete-dias";

/** El pedido de estas rutas pesa poco: la sesión mide hasta 4.096 caracteres. */
export const MAX_CUERPO_TUS_CAMPANAS = 6_000;
/** Cuántas campañas trae la lista como mucho. */
export const MAX_CAMPANAS_EN_LA_LISTA = 20;
/** Lo más que puede vivir una sala desde que se crea: sus 24 horas, y lo que un premio espera a su persona desde el sorteo. */
const LO_MAS_QUE_VIVE_UNA_SALA_MS = (VIDAS_DE_ESPERA + 1) * VIDA_CAMPANA_MS;

/** Las dos rutas atienden solo con la variable en "1". Cambiarla es publicar otra vez: no es un botón para un evento en curso. */
export function tusCampanasPrendido(env: { TUS_CAMPANAS?: string }): boolean {
  return env.TUS_CAMPANAS === "1";
}

const error = (estado: number, codigo: string, extra: Record<string, unknown> = {}): RespuestaDeActivar => ({
  estado,
  cuerpo: { error: codigo, ...extra },
});

const esObjeto = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);

/** Lo que dice la sala de sí misma cuando se le pregunta por la lista. Sin el texto, el id ni el token. */
export type ResumenDeSala =
  | { viva: false }
  /** `organizadora`: la cuenta que nombra su texto o, si no nombra ninguna, la persona que la activó. */
  | { viva: true; fase: Fase; total: number; organizadora: string | null };

/** Lo que la lista le pide a una sala. */
export interface SalaParaLaLista {
  resumenDeCampana(): Promise<ResumenDeSala>;
}

/** Lo que la toma le pide a una sala. */
export interface SalaParaLaToma {
  viva(): Promise<boolean>;
  cambiarToken(
    cuenta: string,
    huellaNueva: string,
    gen: number,
  ): Promise<{ ok: true; fase: Fase; vence: number } | { ok: false; motivo: string }>;
}

/** Lo que las rutas le piden al objeto de cupos. */
export interface CuposParaTus {
  campanasDeCuenta(cuenta: string): Promise<FilaDeLaLista[]>;
  campanaDeCuenta(cuenta: string, evento: string): Promise<FichaDeCampana | null>;
  prepararToma(cuenta: string, evento: string, huellaNueva: string): Promise<PreparacionDeToma>;
  confirmarToma(evento: string, gen: number): Promise<boolean>;
  reescribirHuella(evento: string, sala: string, huella: string): Promise<boolean>;
  /** Si toca mandar el aviso de esta toma (uno cada 10 minutos por campaña). Solo se pregunta si el aviso está prendido. */
  reservarCorreoDeToma(evento: string): Promise<boolean>;
  /**
   * Los eventos de la cuenta que se empezaron y no llegaron a abrir, con su texto sin firmar. Se guardan solo con los lugares prendidos
   * (`lugar.ts`), y los que ya están salen también si después se apagan.
   */
  sinAbrir?(cuenta: string): Promise<EventoSinAbrir[]>;
}

export interface DepsDeTus {
  verificar: DepsDeCuenta;
  cupos: CuposParaTus;
  sala(id: string): SalaParaLaLista & SalaParaLaToma;
  /** Mira las salas anteriores a la dueña, antes de leer (ver `barrerSalasViejas`). */
  barrer(): Promise<unknown>;
  /** Un token de sala nuevo: 22 caracteres al azar. */
  nuevoToken(): string;
  huellaDe(token: string): Promise<string>;
  /** Si el aviso por correo de cada toma está prendido. */
  avisoDeTomaPrendido: boolean;
  /** Si los lugares están prendidos (`lugaresPrendidos`): uno activado al que se le pasó el cierre sigue saliendo como pagado. */
  conLugares?: boolean;
  /**
   * Si Tinkazo devolvió la inscripción de este evento, según lo que la sala anotó o el portero (`seDevolvio`). Se mira antes de entregar el texto y la
   * firma de una campaña activada, y lleva ese texto: solo una campaña con inscripción (de cuentas, o de personas con tamaño)
   * pregunta. Cualquier falla del portero es `false`: un corte nunca frena un evento en vivo. Sin esta dependencia (las pruebas
   * viejas, una sala sin portero), nada se pregunta.
   */
  devuelto?: (evento: string, texto: string) => Promise<boolean>;
}

/** El pedido de quien organiza: la sesión y, para usar una campaña, el evento. */
export type PedidoDeTus =
  | { ok: true; sesion: string; evento: string | null }
  | { ok: false; respuesta: RespuestaDeActivar };

/**
 * Lee el cuerpo. Sin JSON o sin `sesion` de texto es 400; un evento con otra forma, 400 con el campo `evento`. La forma de
 * la sesión como token no se mira acá: sin forma de sesión de tres partes es 401 y no cuenta contra nadie (`verificarCuentaDeCampanas`).
 */
export function leerPedidoDeTus(cuerpo: unknown, conEvento: boolean): PedidoDeTus {
  if (!esObjeto(cuerpo)) return { ok: false, respuesta: error(400, "forma", { campo: "cuerpo" }) };
  if (typeof cuerpo.sesion !== "string") return { ok: false, respuesta: error(400, "forma", { campo: "sesion" }) };
  if (!conEvento) return { ok: true, sesion: cuerpo.sesion, evento: null };
  if (typeof cuerpo.evento !== "string" || !ES_EVENTO_CAMPANA.test(cuerpo.evento)) {
    return { ok: false, respuesta: error(400, "forma", { campo: "evento" }) };
  }
  return { ok: true, sesion: cuerpo.sesion, evento: cuerpo.evento };
}

/* ------------------------------------------------------------------------ la lista */

/** `por-abrir`: se empezó y no llegó a abrir, esté pagado o no. Lo pagado no se paga otra vez. */
export type EstadoDeLaCampana = "viva" | "activada" | "por-abrir" | "terminada";

export interface CampanaDeLaLista {
  evento: string;
  empresa: string;
  zona: string;
  abreMs: number;
  cierraMs: number;
  sorteoMs: number;
  /** Solo de quien entró con su cuenta de Tinkazo: es de una cuenta suya de antes, y se sigue entrando con esa. */
  deAntes?: true;
  estado: EstadoDeLaCampana;
  fase?: Fase;
  total?: number;
  /** Solo con `por-abrir`: si la sala vio su pago. En `false` puede estar pagado igual, y eso lo dice la red al retomarlo. */
  pagado?: boolean;
}

/** Los que se empezaron y no se vieron pagados van después de todo lo que sirve: mirar un precio no tapa ninguna campaña. */
const ORDEN: Record<EstadoDeLaCampana, number> = { viva: 0, activada: 2, "por-abrir": 4, terminada: 5 };
const PAGADO_SIN_ABRIR = 1;
/** Una ya sorteada sigue viva unos días si falta un premio: va después de las que están por empezar, así no las saca de la vista. */
const YA_SORTEADA = 3;
const lugarDe = (c: CampanaDeLaLista): number =>
  c.estado === "viva" && c.fase === "sorteada" ? YA_SORTEADA : c.estado === "por-abrir" && c.pagado === true ? PAGADO_SIN_ABRIR : ORDEN[c.estado];

/**
 * `POST /v1/mis-campanas`. El estado se calcula en este orden y la sala viva siempre gana: `viva` si el evento tiene una sala
 * viva cuya organizadora es esta cuenta (con su fase y cuántas personas hay), `terminada` si el evento se selló, se devolvió o no hay sala
 * viva y el cierre ya pasó, y `activada` si no hay sala viva y el cierre está por delante. Una sala viva que nombra a otra
 * cuenta, o a ninguna, no sale. Primero las vivas, después las activadas por hora de apertura, las vivas ya sorteadas y al final las
 * terminadas, las más nuevas primero. Hasta 20, más las ya sorteadas y las que no llegaron a abrir que quedaron después. Nunca devuelve el texto firmado, la firma, el id de la sala ni su token.
 */
export async function listarCampanas(sesion: string, d: DepsDeTus): Promise<RespuestaDeActivar> {
  const quien = await verificarCuentaDeCampanas(sesion, "listado", d.verificar);
  if (!quien.ok) return quien.respuesta;
  await d.barrer();
  const filas = (
    await Promise.all([quien.cuenta, ...(quien.antes ?? [])].map(async (duena) => (await d.cupos.campanasDeCuenta(duena)).map((f) => ({ ...f, duena }))))
  ).flat();
  // Una sala vive 24 horas, y una ya sorteada puede esperar un premio 7 días más (`premio-siete-dias.ts`): se miran, en paralelo, las 20 más
  // nuevas y todas las que todavía pueden estar esperando. Una cuenta tiene hasta 50 campañas.
  const conSala = filas
    .filter((f): f is FilaDeLaLista & { sala: string; duena: string } => f.sala !== null)
    .sort((a, b) => (b.salaEnMs ?? 0) - (a.salaEnMs ?? 0))
    .filter((f, i) => i < MAX_CAMPANAS_EN_LA_LISTA || (f.salaEnMs ?? 0) > d.verificar.ahora - LO_MAS_QUE_VIVE_UNA_SALA_MS);
  const resumenes = new Map<string, ResumenDeSala>();
  await Promise.all(
    conSala.map(async (f) => {
      resumenes.set(f.evento, await d.sala(f.sala).resumenDeCampana());
    }),
  );
  const lista: CampanaDeLaLista[] = [];
  for (const f of filas) {
    const base = { evento: f.evento, empresa: f.empresa, zona: f.zona, abreMs: f.abreMs, cierraMs: f.cierraMs, sorteoMs: f.sorteoMs, ...(f.duena === quien.cuenta ? {} : { deAntes: true as const }) };
    const resumen = resumenes.get(f.evento);
    if (resumen?.viva) {
      // Una sala viva de otra organizadora, o de ninguna, no es de esta cuenta: ni se nombra.
      if (resumen.organizadora === f.duena) lista.push({ ...base, estado: "viva", fase: resumen.fase, total: resumen.total });
      continue;
    }
    // Activado es pagado: para firmarlo la sala vio su pago.
    if (sinUsar(d, f)) lista.push({ ...base, estado: "por-abrir", pagado: true });
    else lista.push({ ...base, estado: f.sellado || f.devuelto || f.cierraMs <= d.verificar.ahora ? "terminada" : "activada" });
  }
  for (const { texto: _texto, ...e } of (await d.cupos.sinAbrir?.(quien.cuenta)) ?? []) lista.push({ ...e, estado: "por-abrir" });
  lista.sort((a, b) => {
    if (lugarDe(a) !== lugarDe(b)) return lugarDe(a) - lugarDe(b);
    return a.estado === "terminada" ? b.sorteoMs - a.sorteoMs : a.abreMs - b.abreMs;
  });
  // La que espera un premio va siempre, también después de las 20: sin su fila, esa persona se queda sin recibirlo. La que no llegó a
  // abrir también, aunque no se haya visto pagada (hay hasta `MAX_SIN_ABRIR`): puede estarlo, y sin su fila se pagaría otra vez.
  return { estado: 200, cuerpo: { campanas: lista.filter((c, i) => i < MAX_CAMPANAS_EN_LA_LISTA || lugarDe(c) === YA_SORTEADA || c.estado === "por-abrir") } };
}

/**
 * Un evento que se activó (pagado), nunca tuvo sala y se le pasó la hora de cierre: no se usó, y sigue saliendo como pagado hasta que se
 * borra. Abre a una sola hora: mientras se le pueda correr el sorteo (`horarioDelEvento`) el panel sigue ese mismo rato, y después lleva a
 * escribir con el código del pago. Solo con los lugares apartados. No una campaña de cuentas con dólares, ni una que se devolvió.
 */
const sinUsar = (d: DepsDeTus, f: { sellado: boolean; devuelto?: boolean; sala: string | null; cierraMs: number; dePersonas: boolean }): boolean =>
  d.conLugares === true && f.dePersonas && !f.sellado && f.devuelto !== true && f.sala === null && f.cierraMs <= d.verificar.ahora;

/* -------------------------------------------------------------------- usar en esta compu */

/** Lo que hace falta para avisarle por correo a quien organiza que su campaña se abrió en otra compu. Sin la dirección. */
export interface AvisoDeToma {
  evento: string;
  empresa: string;
  zona: string;
  ahora: number;
  /** La persona dueña, si entró con su cuenta de Tinkazo: su correo lo tiene la sala (`correoDeLaCampana`) y no el proveedor. */
  persona?: string;
}

export interface ResultadoDeRecuperar {
  respuesta: RespuestaDeActivar;
  /** Solo después de una toma buena, con el aviso prendido y sin otro aviso de esta campaña en los últimos 10 minutos. */
  aviso?: AvisoDeToma;
}

const sinAviso = (respuesta: RespuestaDeActivar): ResultadoDeRecuperar => ({ respuesta });

/**
 * `POST /v1/campana/recuperar`. Con la sesión verificada y los topes por cuenta, busca la campaña de la cuenta y mira su
 * evento (`FichaDeCampana`):
 *
 * - Sin sala y sin reserva, o con una reserva vieja que nunca se confirmó: `terminada` si el evento se selló o el cierre pasó, y
 *   si no, `activada` con el texto y la firma. El sitio crea la sala por el camino de siempre. Si el portero dice que Tinkazo
 *   devolvió la inscripción de ese evento, `409 evento-devuelto` y no se entrega nada (lo mismo en la rama de la sala muerta).
 *   Con los lugares apartados, uno que nunca tuvo sala y se le pasó la hora de cierre es `por-abrir`, con el texto sin la firma
 *   (`sinUsar`). Lo mismo, y con otro día, el que se empezó y no llegó a activarse.
 * - Con una reserva reciente: `ocupado`, se está creando la sala.
 * - Con una sala viva: la toma. Cambia el token y deja sin efecto el anterior (ver `tomar`).
 * - Con una sala muerta: `terminada` si el evento se selló o el cierre pasó. Si la dueña que guardó la sala no es esta
 *   cuenta (también si no hay dueña), `no-existe`. Si no, `activada` con el texto, la firma y `anterior`, el token con el que se
 *   reemplaza esa sala sin pedir el viejo.
 */
export async function recuperarCampana(sesion: string, evento: string, d: DepsDeTus): Promise<ResultadoDeRecuperar> {
  const quien = await verificarCuentaDeCampanas(sesion, "toma", d.verificar);
  if (!quien.ok) return sinAviso(quien.respuesta);
  await d.barrer();
  const cuenta = quien.cuenta;
  const ficha = await d.cupos.campanaDeCuenta(cuenta, evento);
  if (ficha === null) {
    // Una de su cuenta de antes se cierra con esa cuenta: se sigue entrando con ella.
    for (const otra of quien.antes ?? []) if ((await d.cupos.campanaDeCuenta(otra, evento)) !== null) return sinAviso(error(409, "de-antes"));
    const suyo = (await d.cupos.sinAbrir?.(cuenta))?.find((e) => e.evento === evento);
    if (suyo !== undefined && (await d.devuelto?.(evento, suyo.texto))) return sinAviso(error(409, "evento-devuelto"));
    return sinAviso(suyo === undefined ? error(404, "no-existe") : { estado: 200, cuerpo: { estado: "por-abrir", texto: suyo.texto } });
  }
  const ahora = d.verificar.ahora;
  const terminada = ficha.sellado || ficha.cierraMs <= ahora;

  if (!ficha.hayFila || (ficha.sala === null && ahora - (ficha.enMs ?? 0) >= ESPERA_RESERVA_MS)) {
    if (terminada && !sinUsar(d, { ...ficha, dePersonas: textoDePersonas(ficha.texto) })) return sinAviso(error(409, "terminada"));
    if (await d.devuelto?.(evento, ficha.texto)) return sinAviso(error(409, "evento-devuelto"));
    if (terminada) return sinAviso({ estado: 200, cuerpo: { estado: "por-abrir", texto: ficha.texto } });
    return sinAviso({ estado: 200, cuerpo: { estado: "activada", texto: ficha.texto, firma: ficha.firma } });
  }
  if (ficha.sala === null) return sinAviso(error(409, "ocupado"));

  if (await d.sala(ficha.sala).viva()) return tomar(cuenta, evento, ficha, ficha.sala, d);
  return sinAviso(await ofrecerSalaMuerta(cuenta, evento, ficha, ficha.sala, terminada, d));
}

/** La rama de la sala muerta: se la libera con un token nuevo si es de esta cuenta y el evento sigue en pie. */
async function ofrecerSalaMuerta(
  cuenta: string,
  evento: string,
  ficha: FichaDeCampana,
  sala: string,
  terminada: boolean,
  d: DepsDeTus,
): Promise<RespuestaDeActivar> {
  if (terminada) return error(409, "terminada");
  if (ficha.duena !== cuenta) return error(404, "no-existe");
  // Antes de reescribir la huella: una inscripción devuelta no entrega el texto ni deja la sala lista para reemplazar.
  if (await d.devuelto?.(evento, ficha.texto)) return error(409, "evento-devuelto");
  const anterior = d.nuevoToken();
  if (!(await d.cupos.reescribirHuella(evento, sala, await d.huellaDe(anterior)))) return error(409, "ocupado");
  return { estado: 200, cuerpo: { estado: "activada", texto: ficha.texto, firma: ficha.firma, anterior } };
}

/**
 * La toma de una sala viva, sin carreras: `prepararToma` (dueña, pausa de 60 segundos, generación), `cambiarToken` en la sala y
 * `confirmarToma`. Si la sala dice que no existe porque murió en el medio, se sigue por la rama de la sala muerta. Si dice que
 * no existe y sigue viva, es que nombra a otra cuenta: `no-existe`, y el token no cambió.
 */
async function tomar(cuenta: string, evento: string, ficha: FichaDeCampana, id: string, d: DepsDeTus): Promise<ResultadoDeRecuperar> {
  const token = d.nuevoToken();
  const huella = await d.huellaDe(token);
  const preparada = await d.cupos.prepararToma(cuenta, evento, huella);
  if (!preparada.ok) {
    if (preparada.motivo === "pausa") return sinAviso({ ...error(429, "pausa"), esperaS: preparada.esperaS });
    return sinAviso(error(404, "no-existe"));
  }
  const sala = d.sala(id);
  const r = await sala.cambiarToken(cuenta, huella, preparada.gen);
  if (!r.ok) {
    if (r.motivo === "sellada") return sinAviso(error(409, "sellada"));
    if (r.motivo === "no-existe") {
      if (!(await sala.viva())) {
        const terminada = ficha.sellado || ficha.cierraMs <= d.verificar.ahora;
        return sinAviso(await ofrecerSalaMuerta(cuenta, evento, ficha, id, terminada, d));
      }
      return sinAviso(error(404, "no-existe"));
    }
    // `vieja`: otra toma ganó. `forma`: no pasa con lo que se manda. En los dos casos, esta toma no se hizo.
    return sinAviso(error(409, "ocupado"));
  }
  if (!(await d.cupos.confirmarToma(evento, preparada.gen))) return sinAviso(error(409, "ocupado"));
  const respuesta: RespuestaDeActivar = { estado: 200, cuerpo: { estado: "viva", id, token, vence: r.vence, fase: r.fase } };
  if (d.avisoDeTomaPrendido && (await d.cupos.reservarCorreoDeToma(evento))) {
    return { respuesta, aviso: { evento, empresa: ficha.empresa, zona: ficha.zona, ahora: d.verificar.ahora, ...(esPersona(cuenta) ? { persona: cuenta } : {}) } };
  }
  return { respuesta };
}
