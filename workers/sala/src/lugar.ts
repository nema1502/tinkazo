/**
 * Apartar el lugar de un evento de empresa antes de cobrarlo (`POST /v1/lugar`). El panel lo pide antes de mostrar el botón de pagar:
 * si ese día ya no entra otro evento se dice ahí, con los días que sí tienen, y nadie paga por algo que no va a abrir. Lo que se mira
 * acá es también lo demás que después haría fallar la activación y ya se puede saber: la sesión, el texto, que el evento no sea de
 * otra cuenta, que no se haya usado ya ni activado con otra hora de abrir, que a esta le quepa otro hoy y que no se le haya devuelto el pago. Si la sala ya vio el pago de este evento lo dice, y el
 * panel no lo ofrece otra vez.
 *
 * Aparta solo con `PRECIO_EMPRESA` en "1" (y la activación configurada). Apagado no guarda nada nuevo, pero lo que ya se guardó se sigue
 * leyendo: a quien pagó sin llegar a abrir no se le cobra otra vez, y puede seguir su evento o dejarlo. No mira la red, no firma y no le da acceso a nadie. No depende
 * de Cloudflare: lo usan `index.ts` y las pruebas en Node.
 */
import {
  SALA_SECRETO_MINIMO,
  alcanzaLoAnotado,
  configDeActivar,
  configDelEvento,
  horarioDeLaCampana,
  leerParaActivar,
  loYaPagado,
  seDevolvio,
  verificarQuienOrganiza,
  yaSeDevolvio,
} from "./activar";
import type { CampanaParaActivar, DepsDeActivar, RespuestaDeActivar, VariablesDeActivar } from "./activar";
import { esDeCuentasConDolares } from "../../../src/campana/reglas-de-activar";
import { ES_EVENTO_CAMPANA } from "./campana";
import type { EventoParaElLugar, RespuestaDelLugar } from "./lugares-sql";
import { personasPrendido } from "./personas";
import { esSesionPropia } from "./quien-organiza";

/** Solo con el "1" exacto. Apagado, la sala no aparta nada y el tope del día se mira como siempre, al crear la sala. */
export const lugaresPrendidos = (env: Pick<VariablesDeActivar, "PRECIO_EMPRESA">): boolean => env.PRECIO_EMPRESA === "1";

export interface DepsDeLugar extends DepsDeActivar {
  apartar(evento: EventoParaElLugar): Promise<RespuestaDelLugar>;
  /** Borra lo guardado de un evento sin pagar de esta cuenta. */
  soltarSinPagar(cuenta: string, evento: string): Promise<void>;
  /** A qué hora abre este evento de la cuenta, si ya se activó: con otra no se activa de nuevo. */
  activado(cuenta: string, evento: string): Promise<number | null>;
}

const error = (estado: number, codigo: string, extra: Record<string, unknown> = {}): RespuestaDeActivar => ({ estado, cuerpo: { error: codigo, ...extra } });

/** Lo que se guarda con el lugar, o null si al texto le falta algo de lo que Tus campañas necesita para mostrarlo. */
export function paraElLugar(c: CampanaParaActivar, cuenta: string): EventoParaElLugar | null {
  if (!c.lista.ok) return null;
  return {
    cuenta,
    evento: c.evento,
    texto: c.compacto,
    empresa: c.lista.empresa,
    zona: c.lista.zona,
    abreMs: c.lista.abreMs,
    cierraMs: c.cierraMs,
    sorteoMs: c.sorteoMs,
  };
}

export async function apartarLugarDeCampana(cuerpo: unknown, d: DepsDeLugar): Promise<RespuestaDeActivar> {
  const secreto = d.env.SALA_SECRETO;
  const config = configDeActivar(d.env);
  if (config === null || typeof secreto !== "string" || secreto.length < SALA_SECRETO_MINIMO) return error(503, "apagada");
  if (typeof cuerpo !== "object" || cuerpo === null || Array.isArray(cuerpo)) return error(400, "forma", { campo: "cuerpo" });
  const { texto, sesion, soltar, usado } = cuerpo as Record<string, unknown>;
  if (soltar !== undefined || usado !== undefined) return delEvento(soltar === undefined ? "usado" : "soltar", soltar === undefined ? usado : soltar, sesion, d);
  if (typeof texto !== "string") return error(400, "forma", { campo: "texto" });
  if (typeof sesion !== "string") return error(400, "forma", { campo: "sesion" });
  const propia = !!d.propia && esSesionPropia(sesion);
  const campana = leerParaActivar(texto, d.ahora, configDelEvento(d.env), propia);
  if (!campana.ok) return error(campana.error === "en-mano" ? 409 : 400, campana.error, { campo: campana.campo });
  if (campana.identidad === "persona" && !personasPrendido(d.env)) return error(503, "personas-apagadas");
  if (esDeCuentasConDolares(campana)) return error(409, "cuentas-con-dolares");
  const quien = await verificarQuienOrganiza(sesion, d, propia ? { empezar: campana.evento } : {});
  if (!quien.ok) return quien.respuesta;
  const cuenta = quien.cuenta;
  if (cuenta === null || (!propia && cuenta !== campana.organizadora)) return error(403, "organizadora");
  const evento = paraElLugar(campana, cuenta);
  if (evento === null) return error(400, "forma", { campo: campana.lista.ok ? "texto" : campana.lista.campo });
  if (!(await d.topes.eventoLibre(cuenta, campana.evento))) return error(409, "evento-ajeno");
  const yaPagado = await loYaPagado(d.topes, cuenta, campana.evento);
  const pagado = yaPagado !== null && alcanzaLoAnotado(yaPagado, campana, config);
  // Un texto de antes del precio fijo vale solo si ya se pagó: el panel le pone su tamaño antes de preguntar.
  if (campana.soloDeAntes && !pagado) return error(400, "forma", { campo: "aforo" });
  // Apagado no se aparta nada, y del que no se vio pagado no se dice nada: se cobra como siempre.
  const aparta = lugaresPrendidos(d.env);
  if (!aparta && !pagado) return error(503, "apagada");
  const horario = horarioDeLaCampana(campana);
  if (await d.topes.eventoUsado?.(cuenta, campana.evento, horario)) return error(409, "evento-usado");
  const cupo = await d.topes.cuenta(cuenta, campana.evento);
  if (!cupo.ok) return { ...error(429, "cupo-cuenta"), esperaS: cupo.esperaS };
  if (await seDevolvio(d, campana.evento, campana.compacto)) return error(409, "evento-devuelto");
  // Lo mismo que diría al activarlo, dicho antes de cobrar.
  if (!propia && !(await d.topes.horario(horario))) return error(409, "evento-otra-hora");
  if (!aparta) return { estado: 200, cuerpo: { evento: campana.evento, hasta: campana.cierraMs, pagado: true } };
  const lugar = await d.apartar(evento);
  if (!lugar.ok) return error(409, "sin-lugar", { dias: lugar.dias });
  return { estado: 200, cuerpo: { evento: campana.evento, hasta: lugar.hastaMs, ...(pagado ? { pagado: true } : {}) } };
}

/**
 * Lo que se pide con el evento solo, siempre sobre los de la cuenta de la sesión. `soltar`: quien organiza lo dejó sin pagar, y si ya
 * se vio pagado no se borra nada. `usado`: si ya se selló o tuvo su sala, antes de ofrecerle otro día a un borrador viejo, y con uno
 * devuelto el mismo 409 que al apartar. Si se activó y no abrió, `activado` con su hora de abrir: ese no cambia de día. De uno ajeno, o que no existe, las dos contestan como si no hubiera nada.
 */
async function delEvento(pide: "soltar" | "usado", evento: unknown, sesion: unknown, d: DepsDeLugar): Promise<RespuestaDeActivar> {
  if (typeof evento !== "string" || !ES_EVENTO_CAMPANA.test(evento)) return error(400, "forma", { campo: pide });
  if (typeof sesion !== "string") return error(400, "forma", { campo: "sesion" });
  const quien = await verificarQuienOrganiza(sesion, d);
  if (!quien.ok) return quien.respuesta;
  if (quien.cuenta === null) return error(403, "organizadora");
  if (pide === "usado" && (await d.topes.eventoLibre(quien.cuenta, evento)) && (await yaSeDevolvio(d, evento))) return error(409, "evento-devuelto");
  if (pide === "usado") {
    const usado = (await d.topes.eventoUsado?.(quien.cuenta, evento, null)) === true;
    const activado = usado ? null : await d.activado(quien.cuenta, evento);
    return { estado: 200, cuerpo: { evento, usado, ...(activado === null ? {} : { activado }) } };
  }
  await d.soltarSinPagar(quien.cuenta, evento);
  return { estado: 200, cuerpo: { evento } };
}
