/**
 * Un Didit de mentira para las pruebas: abre, lee y borra revisiones en la memoria, con la forma de las respuestas de su documentación, y firma
 * avisos como los suyos. Lo que contesta al leer trae todo lo que Tinkazo no quiere (fotos, número, fecha de nacimiento, dirección, puntaje
 * de la cara), para comprobar que nada de eso queda en ningún lado. No entra en el servicio.
 */
export const SERVIDOR = "https://verification.didit.me";
export const CLAVE = "clave-de-mentira-000000000000";
export const SECRETO_DEL_AVISO = "secreto-del-aviso-de-mentira-0000";
export const FLUJO = "11111111-2222-4333-8444-555555555555";

/** Los datos que una respuesta trae y que no pueden aparecer en ninguna tabla, registro ni respuesta nuestra. */
export const DATOS_AJENOS = ["9876543LP", "1991-07-19", "Calle Sagarnaga 123", "foto-del-carnet.jpg", "foto-de-la-cara.jpg", "video-de-la-cara.mp4", "NOMBREDELCARNET", "APELLIDODELCARNET", "200.87.1.2", "huella-del-aparato", "97.31"];

export interface Revision {
  id: string;
  vendor: string;
  flujo: string;
  estado: string;
  nombre: string;
  apellido: string;
  vuelta: string;
  idioma: string;
  duraS: number;
  avisos: Array<{ risk: string; log_type: string; paso?: "id_verifications" | "liveness_checks" | "face_matches" }>;
  traza: string[];
  pasos: string[];
  ambiente: string;
  /** Si hizo algún paso. Sin decirlo: sí, salvo que nunca haya empezado. */
  pasosHechos?: boolean;
  /** Las conexiones desde las que se abrió. Vacía: el paso no anotó ninguna. */
  conexiones?: string[];
  /** Desde dónde se aceptó el permiso para las fotos. Sin decirlo, desde la última. Null: no se anotó. */
  permiso?: string | null;
  /** En qué paso estaba la revisión al aceptarlo. Sin decirlo, en el de la selfie, que va después del documento. */
  pasoDelPermiso?: string | null;
  /** Dijo que no al permiso. */
  rechazo?: boolean;
  /** La última conexión que miró su servidor. Sin decirlo, la del permiso o la última. Null: no la dice. */
  detectada?: string | null;
  /** Cómo salió un paso, si no es como toda la revisión. Null: no se hizo. */
  porPaso?: Partial<Record<Paso, string | null>>;
}
type Paso = "id_verifications" | "liveness_checks" | "face_matches";
type Que = "abrir" | "leer" | "borrar" | "ficha";

const json = (cuerpo: unknown, estado = 200) => new Response(JSON.stringify(cuerpo), { status: estado, headers: { "Content-Type": "application/json" } });
const hex = (b: ArrayBuffer) => Array.from(new Uint8Array(b), (n) => n.toString(16).padStart(2, "0")).join("");

export function diditDeMentira(o: { ambiente?: string; reloj?: () => number } = {}) {
  const reloj = o.reloj ?? (() => Date.now());
  const revisiones = new Map<string, Revision>();
  /** Las fichas de persona que Didit crea solo, una por identificador, y que borrar la revisión no se lleva. */
  const fichas = new Set<string>();
  const pedidos: Array<{ que: Que; cuerpo: Record<string, unknown>; ruta: string; claveBien: boolean }> = [];
  /** Lo que falla y cómo: un estado HTTP, `corte` (no llega a contestar) o `perdida` (lo hace y la respuesta se pierde). */
  const fallas = new Map<Que, number | "corte" | "perdida">();
  const puertas = new Map<Que, Promise<void>>();
  let siguiente = 0;

  function decision(r: Revision): Record<string, unknown> {
    // Como dice su documentación: un paso que no se hizo viene en null.
    const hizo = r.pasosHechos ?? !["Not Started", "Expired"].includes(r.estado);
    const de = (paso: string) => r.avisos.filter((a) => (a.paso ?? "id_verifications") === paso).map(({ risk, log_type }) => ({ risk, log_type, short_description: "x", additional_data: { user_age: 97.31 } }));
    const conexiones = r.conexiones ?? ["200.87.1.2"];
    const salio = (paso: Paso): string | null => (!hizo ? null : r.porPaso?.[paso] === undefined ? r.estado : r.porPaso[paso]);
    return {
      session_id: r.id,
      session_kind: "user",
      status: r.estado,
      environment: r.ambiente,
      workflow_id: r.flujo,
      vendor_data: r.vendor,
      features: r.pasos,
      decision_trace: { status: r.estado, status_warnings: r.traza.map((risk) => ({ risk, feature: "ID_VERIFICATION" })) },
      expected_details: { first_name: r.nombre, last_name: r.apellido },
      id_verifications: salio("id_verifications") ? [
        {
          status: salio("id_verifications"),
          first_name: "NOMBREDELCARNET",
          last_name: "APELLIDODELCARNET",
          document_number: "9876543LP",
          date_of_birth: "1991-07-19",
          address: "Calle Sagarnaga 123",
          front_image: "https://fotos.example/foto-del-carnet.jpg",
          warnings: de("id_verifications"),
        },
      ] : null,
      liveness_checks: salio("liveness_checks") ? [{ status: salio("liveness_checks"), score: 97.31, reference_image: "https://fotos.example/foto-de-la-cara.jpg", video_url: "https://fotos.example/video-de-la-cara.mp4", warnings: de("liveness_checks") }] : null,
      face_matches: salio("face_matches") ? [{ status: salio("face_matches"), score: 97.31, warnings: de("face_matches") }] : null,
      ip_analyses: conexiones.map((ip_address) => ({ ip_address, ip_city: "La Paz", device_fingerprint: "huella-del-aparato" })),
      biometric_consent: { required: true, trigger: "forced", status: r.rechazo ? "declined" : hizo ? "given" : "pending", detected_ip_address: r.detectada === undefined ? (r.permiso ?? conexiones.at(-1) ?? null) : r.detectada, step: hizo ? (r.pasoDelPermiso === undefined ? "LIVENESS" : r.pasoDelPermiso) : null, ip_address: hizo ? (r.permiso === undefined ? (conexiones.at(-1) ?? null) : r.permiso) : null, ip_city: "La Paz", user_agent: "huella-del-aparato" },
    };
  }

  function nacer(cuerpo: Record<string, unknown>): { id: string; duraS: number } {
    const detalles = cuerpo.expected_details as { first_name: string; last_name: string };
    const id = `aaaaaaaa-0000-4000-8000-${String(++siguiente).padStart(12, "0")}`;
    const duraS = Number(cuerpo.session_expiration_time);
    revisiones.set(id, { id, vendor: String(cuerpo.vendor_data), flujo: String(cuerpo.workflow_id), estado: "Not Started", nombre: detalles.first_name, apellido: detalles.last_name, vuelta: String(cuerpo.callback), idioma: String(cuerpo.language), duraS, avisos: [], traza: [], pasos: ["ID_VERIFICATION", "LIVENESS", "FACE_MATCH", "IP_ANALYSIS"], ambiente: o.ambiente ?? "sandbox" });
    fichas.add(String(cuerpo.vendor_data));
    return { id, duraS };
  }

  async function atender(url: URL, init?: RequestInit): Promise<Response> {
    const metodo = init?.method ?? "GET";
    const cuerpo = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {};
    const ruta = url.pathname;
    const una = /^\/v3\/session\/([0-9a-f-]{36})\/(decision|delete)\/$/.exec(ruta);
    const que: Que | null = metodo === "POST" && ruta === "/v3/session/" ? "abrir" : metodo === "GET" && una?.[2] === "decision" ? "leer" : metodo === "DELETE" && una?.[2] === "delete" ? "borrar" : metodo === "POST" && ruta === "/v3/users/delete/" ? "ficha" : null;
    if (!que) return json({ detail: "Not found." }, 404);
    pedidos.push({ que, cuerpo, ruta, claveBien: new Headers(init?.headers).get("x-api-key") === CLAVE });
    await puertas.get(que);
    const falla = fallas.get(que);
    if (falla === "corte") throw new TypeError("fetch failed");
    if (typeof falla === "number") return json({ detail: "con un dato: 9876543LP" }, falla);
    const r = una ? revisiones.get(una[1] as string) : undefined;
    let respuesta: Response;
    if (que === "abrir") {
      const { id, duraS } = nacer(cuerpo);
      respuesta = json({ session_id: id, session_token: "no-se-guarda", url: `https://verify.didit.me/es/session/${id.slice(-6)}`, expires_at: new Date(reloj() + duraS * 1000).toISOString(), status: "Not Started" }, 201);
    } else if (que === "ficha") {
      const borradas = (cuerpo.vendor_data_list as string[]).filter((v) => fichas.delete(v));
      for (const [id, x] of revisiones) if (borradas.includes(x.vendor)) revisiones.delete(id);
      respuesta = json({ deleted: borradas.length, deleted_verifications: 0, deleted_transactions: 0, retained_face_templates: [] });
    } else if (!r) respuesta = json({ detail: "Not found." }, 404);
    else if (que === "leer") respuesta = json(decision(r));
    else {
      revisiones.delete(r.id);
      respuesta = json({ session_id: r.id, session_number: 1, face_retention_outcome: "deleted", biometric_template_uuid: null, deleted_child_verifications: 0 });
    }
    if (falla === "perdida") throw new TypeError("fetch failed");
    return respuesta;
  }

  return {
    atender,
    /** Un alta que se dio por perdida y Didit termina después. */
    nacer,
    revisiones,
    fichas,
    pedidos,
    fallas,
    /** Esos pedidos esperan hasta que se llame a lo que devuelve. */
    frenar(que: Que): () => void {
      let abrir = (): void => undefined;
      puertas.set(que, new Promise<void>((listo) => (abrir = listo)));
      return () => {
        puertas.delete(que);
        abrir();
      };
    },
    /** La última abierta que sigue ahí. */
    ultima(): Revision {
      const r = [...revisiones.values()].at(-1);
      if (!r) throw new Error("no hay ninguna revisión");
      return r;
    },
    terminar(r: Revision, estado: string, ...riesgos: string[]): void {
      r.estado = estado;
      r.avisos = riesgos.map((risk) => ({ risk, log_type: "error" }));
    },
    /** Un aviso firmado: los bytes ordenados y las cabeceras que manda Didit. */
    async aviso(r: Pick<Revision, "id">, a: { estado?: string; tipo?: string; secreto?: string; cabecera?: string; horaS?: number; horaDeAdentroS?: number } = {}): Promise<{ cuerpo: string; cabeceras: Record<string, string> }> {
      const horaS = a.horaS ?? Math.floor(reloj() / 1000);
      const rev = revisiones.get(r.id);
      const cuerpo = JSON.stringify({ created_at: horaS, ...(rev ? { decision: decision(rev) } : {}), event_id: "e", session_id: r.id, status: a.estado ?? "Approved", timestamp: a.horaDeAdentroS ?? horaS, webhook_type: a.tipo ?? "status.updated" });
      return { cuerpo, cabeceras: { "X-Timestamp": String(horaS), [a.cabecera ?? "X-Signature"]: await firmar(cuerpo, a.secreto ?? SECRETO_DEL_AVISO) } };
    },
  };
}
export type DiditDeMentira = ReturnType<typeof diditDeMentira>;

export async function firmar(cuerpo: string, secreto: string): Promise<string> {
  const t = new TextEncoder();
  const k = await crypto.subtle.importKey("raw", t.encode(secreto), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return hex(await crypto.subtle.sign("HMAC", k, t.encode(cuerpo)));
}
