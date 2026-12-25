/**
 * Lo único que se le pide a Didit, la empresa que revisa el documento y la cara: abrir una revisión, leer cómo salió y borrarla.
 *
 * - El servidor va fijo en el código y una redirección no se sigue (`haciaServidorFijo`): ninguna variable puede mandar la clave a otro lado.
 * - Lo que se manda al abrir: el flujo, un identificador al azar de ese intento, a qué página volver, el idioma y el nombre escrito para
 *   comparar. Ni la cuenta, ni el correo, ni nada que ate la revisión a una persona de Tinkazo.
 * - De una respuesta se arma una `Decision` con el estado y los códigos, y el resto se suelta ahí mismo: las fotos, el número, la fecha de
 *   nacimiento, la dirección o el puntaje de la cara no salen de `leer`, aunque vengan. Las conexiones desde las que se abrió
 *   (`conexiones`) salen solo para compararlas en el momento con la de la persona: nadie las guarda ni las anota.
 * - Borrar son dos pedidos. El de la revisión (`privacy_erasure`) borra las fotos, los datos y las plantillas de la cara, pero su
 *   documentación dice que la ficha de la persona queda. Por eso después se borra también esa ficha, por el identificador del intento.
 * - Nunca lanza: una falla vuelve con un código corto y sin el cuerpo, que podría traer datos.
 */
import { type Fetch, ServidorAjeno, haciaServidorFijo } from "../servidores";
import type { Decision } from "./motivos";

export const DIDIT_SERVIDOR = "https://verification.didit.me";
/** La página adonde va la persona. Una dirección de otro lado no se le muestra a nadie. */
const DIDIT_PAGINA = "verify.didit.me";
export const ESPERA_DIDIT_MS = 8_000;
/** El enlace vale una hora, lo mínimo que acepta Didit: así dura poco en otras manos y nadie aparta un lugar del mes sin empezar. */
export const VIDA_DEL_ENLACE_S = 3600;
const MAX_RESPUESTA = 2 * 1024 * 1024;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const RIESGO = /^[A-Z][A-Z0-9_]{1,79}$/;

export interface PedidoDeAbrir {
  intento: string;
  nombre: string;
  apellido: string;
  idioma: "es" | "en";
  vuelta: string;
}

/** `seguro`: Didit dijo que no, así que del otro lado no quedó nada. Sin eso, pudo quedar abierta aunque no nos llegó la respuesta. */
export type Abierta = { ok: true; sesion: string; enlace: string; vence: number } | { ok: false; codigo: string; seguro: boolean };
export type Leida = { ok: true; decision: Decision } | { ok: false; noEsta: boolean; codigo: string };
export type Borrada = { ok: true } | { ok: false; codigo: string };

export interface Didit {
  abrir(p: PedidoDeAbrir): Promise<Abierta>;
  leer(sesion: string): Promise<Leida>;
  /** Borra la revisión entera y comprueba que ya no esté. */
  borrarRevision(sesion: string, referencia: string): Promise<Borrada>;
  /** Borra la ficha de persona que Didit creó con el identificador del intento, y lo que cuelgue de ella. */
  borrarFicha(intento: string): Promise<Borrada>;
}

type Objeto = Record<string, unknown>;
const objeto = (x: unknown): Objeto => (x && typeof x === "object" && !Array.isArray(x) ? (x as Objeto) : {});
const lista = (x: unknown): unknown[] => (Array.isArray(x) ? x : []);
const texto = (x: unknown): string => (typeof x === "string" ? x : "");

/** Lo que trajo cada paso. Uno que no se hizo no viene, o viene en null. */
const RESULTADOS = ["id_verifications", "liveness_checks", "face_matches"] as const;
/** Cómo se llama cada paso en la lista de pasos del flujo. */
const PASO_DE: Readonly<Record<(typeof RESULTADOS)[number], string>> = { id_verifications: "ID_VERIFICATION", liveness_checks: "LIVENESS", face_matches: "FACE_MATCH" };

/** Los avisos (`warnings`) de una respuesta, solo con su código y su nivel. */
function avisosDe(cuerpo: Objeto): Array<{ riesgo: string; nivel: string }> {
  const salida: Array<{ riesgo: string; nivel: string }> = [];
  for (const paso of RESULTADOS)
    for (const vez of lista(cuerpo[paso]))
      for (const aviso of lista(objeto(vez).warnings)) {
        const a = objeto(aviso);
        const riesgo = texto(a.risk);
        if (RIESGO.test(riesgo)) salida.push({ riesgo, nivel: texto(a.log_type) });
      }
  return salida;
}

const direccion = (x: unknown): string => {
  const ip = texto(x).trim().toLowerCase();
  return /^[0-9a-f.:]{3,45}$/.test(ip) ? ip : "?";
};

/**
 * Desde dónde se hizo, por dos lados. `ip_analyses` trae una por cada aparato y conexión, pero la anota un programa de la página de Didit que
 * un bloqueador puede frenar: ahí la de quien hizo la revisión falta y no se nota. La del permiso para las fotos (`biometric_consent`) la anota
 * su servidor cuando la persona acepta, justo antes de la primera. Con el permiso viene además la última
 * conexión que miró ese servidor (`detected_ip_address`), que según su documentación puede ser otra. Por cada una de las tres que no diga nada
 * va `?`: la que falta pudo ser la de quien sacó las fotos.
 *
 * El permiso vale solo si se aceptó en el paso de la selfie, con el documento ya mostrado: uno de antes lo pudo aceptar quien manda el enlace, y
 * no dice nada de quien sacó las fotos.
 */
const PASOS_DEL_PERMISO: readonly unknown[] = ["LIVENESS", "FACE_MATCH"];
function conexionesDe(cuerpo: Objeto): string[] {
  const vistas = lista(cuerpo.ip_analyses).map((x) => direccion(objeto(x).ip_address));
  const permiso = objeto(cuerpo.biometric_consent);
  return [...new Set([...(vistas.length ? vistas : ["?"]), permiso.status === "given" && PASOS_DEL_PERMISO.includes(permiso.step) ? direccion(permiso.ip_address) : "?", direccion(permiso.detected_ip_address)])];
}

/** Los pasos que se hicieron y salieron bien, todas las veces que estén. */
const aprobadosDe = (cuerpo: Objeto): string[] =>
  RESULTADOS.filter((p) => {
    const veces = lista(cuerpo[p]);
    return veces.length > 0 && veces.every((v) => objeto(v).status === "Approved");
  }).map((p) => PASO_DE[p]);

/** Lo que decide, y nada más, de la respuesta entera de Didit. */
export function decisionDe(crudo: unknown): Decision | null {
  const c = objeto(crudo);
  const status = texto(c.status);
  if (!/^[A-Za-z ]{1,40}$/.test(status)) return null;
  const avisos = avisosDe(c);
  const deTraza = lista(objeto(c.decision_trace).status_warnings).map((a) => texto(objeto(a).risk)).filter((r) => RIESGO.test(r));
  return {
    status,
    ambiente: texto(c.environment),
    flujo: texto(c.workflow_id).toLowerCase(),
    intento: texto(c.vendor_data),
    pasos: lista(c.features).map((f) => texto(typeof f === "string" ? f : objeto(f).feature)),
    aprobados: aprobadosDe(c),
    algoHizo: RESULTADOS.some((p) => lista(c[p]).length > 0),
    rechazoElPermiso: objeto(c.biometric_consent).status === "declined",
    queDecidieron: deTraza,
    conexiones: conexionesDe(c),
    errores: avisos.filter((a) => a.nivel === "error").map((a) => a.riesgo),
    todos: [...deTraza, ...avisos.map((a) => a.riesgo)],
  };
}

/** Con `hasta`, ningún pedido pasa de esa hora: el que está en camino se corta y el que sigue no sale. */
export function clienteDeDidit(o: { clave: string; flujo: string; fetch: Fetch; reloj: () => number; esperaMs?: number; hasta?: number }): Didit {
  const pedir = haciaServidorFijo(DIDIT_SERVIDOR, o.fetch);

  async function llamar(metodo: string, ruta: string, cuerpo?: unknown): Promise<{ estado: number; cuerpo: unknown } | { estado: 0; codigo: string }> {
    const plazo = Math.min(o.esperaMs ?? ESPERA_DIDIT_MS, o.hasta === undefined ? Number.POSITIVE_INFINITY : o.hasta - o.reloj());
    if (plazo <= 0) return { estado: 0, codigo: "tiempo" };
    const control = new AbortController();
    let reloj: ReturnType<typeof setTimeout> | undefined;
    const tarde = new Promise<{ estado: 0; codigo: string }>((listo) => {
      reloj = setTimeout(() => {
        control.abort();
        listo({ estado: 0, codigo: "tiempo" });
      }, plazo);
    });
    const pedido = (async () => {
      try {
        const res = await pedir(ruta, {
          method: metodo,
          headers: { "x-api-key": o.clave, Accept: "application/json", ...(cuerpo === undefined ? {} : { "Content-Type": "application/json" }) },
          ...(cuerpo === undefined ? {} : { body: JSON.stringify(cuerpo) }),
          signal: control.signal,
        });
        const t = await res.text();
        if (t.length > MAX_RESPUESTA) return { estado: 0 as const, codigo: "largo" };
        let j: unknown = null;
        try {
          j = JSON.parse(t);
        } catch {
          j = null;
        }
        return { estado: res.status, cuerpo: j };
      } catch (e) {
        return { estado: 0 as const, codigo: e instanceof ServidorAjeno ? "ajeno" : "red" };
      }
    })();
    try {
      return await Promise.race([pedido, tarde]);
    } finally {
      clearTimeout(reloj);
    }
  }

  const codigoDe = (r: { estado: number; codigo?: string }): string => ("codigo" in r && r.codigo ? r.codigo : String(r.estado));

  async function leer(sesion: string): Promise<Leida> {
    if (!UUID.test(sesion)) return { ok: false, noEsta: false, codigo: "sesion" };
    const r = await llamar("GET", `/v3/session/${sesion}/decision/`);
    if (!("cuerpo" in r) || r.estado !== 200) return { ok: false, noEsta: r.estado === 404, codigo: codigoDe(r) };
    const decision = decisionDe(r.cuerpo);
    return decision ? { ok: true, decision } : { ok: false, noEsta: false, codigo: "forma" };
  }

  return {
    async abrir(p) {
      const r = await llamar("POST", "/v3/session/", {
        workflow_id: o.flujo,
        vendor_data: p.intento,
        callback: p.vuelta,
        // Vuelven los dos aparatos, el que empezó y el que terminó: si el documento lo mostró otra persona, ella también llega acá y puede anularla.
        callback_method: "both",
        language: p.idioma,
        session_expiration_time: VIDA_DEL_ENLACE_S,
        expected_details: { first_name: p.nombre, last_name: p.apellido },
      });
      if (!("cuerpo" in r)) return { ok: false, codigo: r.codigo, seguro: false };
      if (r.estado !== 201 && r.estado !== 200) return { ok: false, codigo: String(r.estado), seguro: r.estado >= 400 && r.estado < 500 };
      const c = objeto(r.cuerpo);
      const sesion = texto(c.session_id);
      let enlace: URL | null;
      try {
        enlace = new URL(texto(c.url));
      } catch {
        enlace = null;
      }
      if (!UUID.test(sesion) || enlace === null || enlace.protocol !== "https:" || enlace.host !== DIDIT_PAGINA) return { ok: false, codigo: "forma", seguro: false };
      const dice = Date.parse(texto(c.expires_at));
      const nuestra = o.reloj() + VIDA_DEL_ENLACE_S * 1000;
      return { ok: true, sesion, enlace: enlace.href, vence: Number.isFinite(dice) ? Math.min(dice, nuestra) : nuestra };
    },
    leer,
    async borrarRevision(sesion, referencia) {
      if (!UUID.test(sesion)) return { ok: false, codigo: "sesion" };
      const r = await llamar("DELETE", `/v3/session/${sesion}/delete/`, { deletion_instruction: "privacy_erasure", instruction_id: referencia });
      if (r.estado === 404) return { ok: true };
      if (r.estado !== 200 && r.estado !== 204) return { ok: false, codigo: codigoDe(r) };
      // Que diga que la borró no alcanza: se vuelve a preguntar por ella.
      const queda = await leer(sesion);
      return !queda.ok && queda.noEsta ? { ok: true } : { ok: false, codigo: "sigue" };
    },
    async borrarFicha(intento) {
      const r = await llamar("POST", "/v3/users/delete/", { vendor_data_list: [intento] });
      if (!("cuerpo" in r) || r.estado !== 200) return { ok: false, codigo: codigoDe(r) };
      // Cuántas borró, que puede ser ninguna si ya no estaba. Un 200 que no lo dice no es su respuesta, y se insiste.
      return typeof objeto(r.cuerpo).deleted === "number" ? { ok: true } : { ok: false, codigo: "forma" };
    },
  };
}
