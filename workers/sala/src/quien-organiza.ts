/**
 * Quién organiza, cuando entra con su cuenta de Tinkazo en lugar de la del proveedor. Una sesión que empieza con `tk1.` la reconoce el
 * portero, que le dice a la sala qué persona es (`v1:…`, nunca su nombre ni su correo), con qué cuentas puede cerrar su lista y qué
 * cuentas de antes tiene unidas. Las demás sesiones van al proveedor, como siempre (`verificarQuienOrganiza`).
 *
 * Solo con `EMPRESA_PROPIA` en "1" exacto. Apagado, una sesión así se rechaza como cualquiera que el proveedor no conoce.
 * No depende de Cloudflare: lo usan `index.ts` y las pruebas en Node.
 */
import { SALA_SECRETO_MINIMO } from "../../patrocinio/src/secreto-de-la-sala";

export interface VariablesDeEmpresa {
  EMPRESA_PROPIA?: string;
  PORTERO_URL?: string;
  SALA_SECRETO?: string;
}

export const esSesionPropia = (sesion: unknown): sesion is string => typeof sesion === "string" && sesion.startsWith("tk1.");

/** Una persona, como la guarda la sala en lugar de una cuenta. */
export const esPersona = (x: unknown): x is string => typeof x === "string" && /^v1:[0-9a-f]{64}$/.test(x);

export interface QuienEs {
  persona: string;
  /** Las cuentas de contrato con que puede cerrar su lista. */
  cuentas: string[];
  /** Sus cuentas del proveedor de antes, unidas a ella. */
  antes: string[];
  /** Si el correo que dijo la página es el suyo. Null si no se preguntó o no se puede saber. */
  correo: boolean | null;
}
/** `red`: el portero no contestó, o es uno de antes. No se firma nada y se prueba de nuevo. */
export type RespuestaDeQuien = ({ ok: true } & QuienEs) | { ok: false; motivo: "sesion" | "bloqueada" | "apagada" | "red" };
export type RespuestaDePermiso = "ok" | "sin-derecho" | "evento-usado" | "apagada" | "red";

export interface Propia {
  /** `empezar`: el evento que quiere abrir. `paraListar`: vale lo que se supo hace menos de un minuto. */
  quien(p: { sesion: string; correo?: string; empezar?: string; paraListar?: boolean }): Promise<RespuestaDeQuien>;
  permiso(p: { persona: string; evento: string; sorteo: number; premios: number }): Promise<RespuestaDePermiso>;
  /** Si ahora mismo se pagaría cerrar la lista de ese evento, o null si el portero no contestó. Solo pregunta. */
  puede(p: { persona: string; evento: string }): Promise<{ puede: true } | { puede: false; razon: string } | null>;
  /** Las cuentas de una persona ahora, o null si el portero no contestó. */
  cuentas(persona: string): Promise<string[] | null>;
}

const ESPERA_MS = 8_000;
/** Cuánto se recuerda quién es una sesión, solo para listar. Activar, tomar y cerrar preguntan siempre. */
export const MEMORIA_DE_QUIEN_MS = 60_000;
const MAX_RECORDADAS = 300;
const recordadas = new Map<string, { hasta: number; quien: QuienEs }>();

const esObjeto = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);
const textos = (x: unknown, forma: RegExp): string[] => (Array.isArray(x) ? x.filter((c): c is string => typeof c === "string" && forma.test(c)) : []);
const CONTRATO = /^C[A-Z2-7]{55}$/;
const CUENTA = /^G[A-Z2-7]{55}$/;

/** Lo que la sala le pide al portero, o null si está apagado o le falta su dirección o el secreto. */
export function propiaDe(env: VariablesDeEmpresa, f: typeof fetch, reloj: () => number = Date.now): Propia | null {
  const portero = (env.PORTERO_URL ?? "").trim().replace(/\/+$/, "");
  const secreto = env.SALA_SECRETO ?? "";
  if (env.EMPRESA_PROPIA !== "1" || !/^https:\/\/[A-Za-z0-9.-]+(:\d{1,5})?$/.test(portero) || secreto.length < SALA_SECRETO_MINIMO) return null;

  const pedir = async (ruta: string, cuerpo: Record<string, unknown>): Promise<{ estado: number; cuerpo: Record<string, unknown> } | null> => {
    try {
      const r = await f(`${portero}/v1/empresa/${ruta}`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-sala-secreto": secreto },
        body: JSON.stringify(cuerpo),
        signal: AbortSignal.timeout(ESPERA_MS),
      });
      const x = (await r.json().catch(() => null)) as unknown;
      return esObjeto(x) ? { estado: r.status, cuerpo: x } : null;
    } catch {
      return null;
    }
  };

  return {
    async quien({ sesion, correo, empezar, paraListar }) {
      const sabida = paraListar ? recordadas.get(sesion) : undefined;
      if (sabida !== undefined && sabida.hasta > reloj()) return { ok: true, ...sabida.quien };
      const r = await pedir("quien", { sesion, ...(correo === undefined ? {} : { correo }), ...(empezar === undefined ? {} : { empezar }) });
      const motivo = r?.cuerpo.motivo;
      if (r?.estado === 401 && motivo === "sesion") return { ok: false, motivo: "sesion" };
      if (r?.estado === 403 && motivo === "bloqueada") return { ok: false, motivo: "bloqueada" };
      if (r?.estado === 503 && motivo === "apagada") return { ok: false, motivo: "apagada" };
      if (r?.estado !== 200 || !esPersona(r.cuerpo.persona)) return { ok: false, motivo: "red" };
      const quien: QuienEs = {
        persona: r.cuerpo.persona,
        cuentas: textos(r.cuerpo.cuentas, CONTRATO),
        antes: textos(r.cuerpo.antes, CUENTA),
        correo: typeof r.cuerpo.correo === "boolean" ? r.cuerpo.correo : null,
      };
      recordadas.delete(sesion);
      const masVieja = recordadas.size >= MAX_RECORDADAS ? recordadas.keys().next().value : undefined;
      if (masVieja !== undefined) recordadas.delete(masVieja);
      recordadas.set(sesion, { hasta: reloj() + MEMORIA_DE_QUIEN_MS, quien });
      return { ok: true, ...quien };
    },
    async permiso(p) {
      const r = await pedir("permiso", p);
      if (r?.estado === 200 && r.cuerpo.ok === true) return "ok";
      if (r?.estado === 402 && r.cuerpo.motivo === "sin-derecho") return "sin-derecho";
      if (r?.estado === 409 && r.cuerpo.motivo === "evento-usado") return "evento-usado";
      return r?.estado === 503 && r.cuerpo.motivo === "apagada" ? "apagada" : "red";
    },
    async puede(p) {
      const r = await pedir("puede", p);
      if (r?.estado !== 200 || typeof r.cuerpo.puede !== "boolean") return null;
      return r.cuerpo.puede ? { puede: true } : { puede: false, razon: String(r.cuerpo.razon).slice(0, 20) };
    },
    async cuentas(persona) {
      const r = await pedir("cuentas", { persona });
      // Una persona que el portero ya no tiene no puede cerrar nada.
      if (r?.estado === 404 && r.cuerpo.motivo === "persona") return [];
      return r?.estado === 200 && Array.isArray(r.cuerpo.cuentas) ? textos(r.cuerpo.cuentas, CONTRATO) : null;
    },
  };
}
