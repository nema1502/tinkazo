/**
 * El mundo de las pruebas de la activación al pagar: el Worker de la sala entero (`mundo-sala.ts`) más un Horizon y un portero
 * de mentira. Nada sale a la red: el `fetch` global contesta según lo que cada prueba deje escrito acá.
 */
import { ed25519 } from "@noble/curves/ed25519.js";
import { Keypair } from "@stellar/stellar-sdk/base";
import { vi } from "vitest";
import { DOLAR, notaDeLaComision, umbralPagado } from "../campana/comision";
import { HASTA_MS } from "../campana/precio-de-antes";
import { montarMundo, personaDePrueba, type MundoDeSala, type PersonaDePrueba } from "./mundo-sala";

export const EMISOR = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
export const PORTERO = "https://pm.tinkazo.app";
export const SECRETO_DE_SALA = "secreto-de-sala-de-prueba-0123456789";
/** La cuenta de Tinkazo que recibe la comisión: una cuenta inventada con forma válida. */
export const CUENTA_DE_COMISION = Keypair.random().publicKey();
export const LLAVE_AUTO_PRIVADA = ed25519.utils.randomSecretKey();
export const LLAVE_AUTO_HEX = Buffer.from(LLAVE_AUTO_PRIVADA).toString("hex");
export const LLAVE_AUTO_PUBLICA = Buffer.from(ed25519.getPublicKey(LLAVE_AUTO_PRIVADA)).toString("hex");
export const HORA_DE_LA_PRUEBA = Date.UTC(2026, 10, 21, 15, 0, 0);
/**
 * Una hora para los pagos anteriores al momento de la prueba. No es un corte: la activación no consulta ninguno para decidir.
 */
export const HORA_DE_UN_PAGO_ANTERIOR = HORA_DE_LA_PRUEBA - 2 * 3_600_000;
const DIA_S = 86_400;
/** Una hora en que ya no vale ningún pago con el precio de antes: lo que llega paga el de ahora. */
export const HORA_SIN_EL_PRECIO_DE_ANTES = HASTA_MS + 40 * DIA_S * 1000;

/** Lo que cuesta una campaña de dos premios de 50 dólares digitales con la configuración de la prueba. */
export const PREMIO = 500_000_000n;
export const COMISION_DE_DOS = 20_000_000n;
export const UMBRAL_DE_DOS = umbralPagado(COMISION_DE_DOS, 5_000_000n);

export interface Registro {
  from: string;
  to?: string;
  monto: string;
  nota: string;
  tipoDeNota?: string;
  cuandoS: number;
  codigo?: string;
  emisor?: string;
  exitoso?: boolean;
  tipo?: string;
  /** El hash de su transacción; si la mandó envuelta otra cuenta, `interna` es el de adentro. Sin decirlo, uno que sale de su lugar. */
  hash?: string;
  interna?: string;
}

/** Un hash de prueba que sale de un número. */
export const hashDePrueba = (n: number): string => n.toString(16).padStart(64, "0");

/** Un registro de `payments?join=transactions` tal como lo devuelve Horizon. */
function registroDe(r: Registro, n: number): Record<string, unknown> {
  return {
    id: String(n),
    paging_token: String(n),
    type: r.tipo ?? "payment",
    created_at: new Date(r.cuandoS * 1000).toISOString(),
    transaction_successful: r.exitoso ?? true,
    transaction_hash: r.hash ?? hashDePrueba(n),
    from: r.from,
    to: r.to ?? CUENTA_DE_COMISION,
    asset_type: "credit_alphanum4",
    asset_code: r.codigo ?? "USDC",
    asset_issuer: r.emisor ?? EMISOR,
    amount: r.monto,
    transaction: { successful: r.exitoso ?? true, memo_type: r.tipoDeNota ?? "id", memo: r.nota },
  };
}

export interface HorizonFalso {
  /** De lo más nuevo a lo más viejo, como los entrega Horizon. */
  pagos: Registro[];
  /** El saldo de dólares digitales de la cuenta de quien organiza; null si la cuenta no existe. */
  saldo: string | null;
  caido: boolean;
  /** Cuántos pedidos de pagos recibió. */
  paginasPedidas: number;
  /** Los hash de las transacciones que se pidieron por su nombre, en orden. */
  transaccionesPedidas: string[];
  /** La lectura de una transacción por su hash no contesta. */
  transaccionesCaidas: boolean;
  /** De qué cuentas se pidieron los pagos, en orden. */
  cuentasMiradas: string[];
  /** Si los pagos de cualquier cuenta contestan 404 (la cuenta no existe en la red). */
  pagosSinCuenta: boolean;
}

export interface PorteroFalso {
  /**
   * Dice que sí, rechaza el secreto, no contesta, está apagado, tiene lleno el tope del día o dice que Tinkazo devolvió la
   * inscripción del evento (`409 evento-devuelto` al pedir el acceso).
   */
  modo: "ok" | "rechaza" | "corte" | "apagado" | "cupo" | "devuelto";
  /** Con lo apartado para quien pagó: si hoy cabe otro evento. Sin decirlo, el portero no lo mira. */
  lugar?: boolean;
  /** Los pedidos de acceso (`POST /v1/alta/organizadora`), con la pregunta del panel. No incluye la pregunta de solo lectura. */
  llamadas: { cabeceras: Record<string, string>; cuerpo: unknown }[];
  /** Los eventos que la pregunta de solo lectura (`POST /v1/alta/organizadora/devuelto`) dice que se devolvieron. */
  devueltos: Set<string>;
  /** Cómo contesta esa pregunta: bien, con una respuesta que no se entiende, o como el portero de antes, sin la ruta. */
  consulta: "ok" | "basura" | "sin-ruta";
  /** Las preguntas de solo lectura que llegaron, con sus cabeceras. */
  consultas: { cabeceras: Record<string, string>; cuerpo: unknown }[];
  /** Las empresas con su cuenta de Tinkazo (`/v1/empresa/*`). */
  empresa: EmpresaEnElPortero;
}

/** Lo que sabe el portero de mentira de las personas, y cómo contesta: bien, callado, como uno de antes, o en pausa. */
export interface EmpresaEnElPortero {
  modo: "ok" | "calla" | "viejo" | "pausa";
  sesiones: Map<string, string>;
  personas: Map<string, { cuentas: string[]; antes: string[]; correo: string }>;
  piloto: Set<string>;
  permisos: Map<string, { persona: string; sorteo: number; premios: number }>;
  /** Por qué ahora no pagaría cerrar ninguna lista. Sin esto, la paga. */
  noPaga?: string;
  llamadas: { ruta: string; secreto: string | null; cuerpo: Record<string, unknown> }[];
}

function contestarDeEmpresa(e: EmpresaEnElPortero, ruta: string, secreto: string | null, c: Record<string, unknown>): Response {
  const responder = (estado: number, x: unknown): Response => new Response(JSON.stringify(x), { status: estado });
  e.llamadas.push({ ruta, secreto, cuerpo: c });
  if (e.modo === "viejo") return responder(404, { motivo: "no-existe" });
  if (secreto !== SECRETO_DE_SALA) return responder(401, { motivo: "secreto" });
  if (ruta === "quien") {
    const persona = e.sesiones.get(String(c.sesion));
    const p = persona === undefined ? undefined : e.personas.get(persona);
    if (persona === undefined || p === undefined) return responder(401, { motivo: "sesion" });
    if (e.modo === "pausa" && c.empezar !== undefined && e.permisos.get(String(c.empezar))?.persona !== persona) return responder(503, { motivo: "apagada" });
    return responder(200, { persona, cuentas: p.cuentas, antes: p.antes, correo: c.correo === undefined ? null : c.correo === p.correo });
  }
  if (ruta === "cuentas") {
    const p = e.personas.get(String(c.persona));
    return p ? responder(200, { cuentas: p.cuentas }) : responder(404, { motivo: "persona" });
  }
  const evento = String(c.evento), persona = String(c.persona);
  const hay = e.permisos.get(evento);
  if (ruta === "puede") return responder(200, hay?.persona !== persona ? { puede: false, razon: "sin-permiso" } : e.noPaga === undefined ? { puede: true } : { puede: false, razon: e.noPaga });
  if (hay && hay.persona !== persona) return responder(409, { motivo: "evento-usado" });
  if (!hay && e.modo === "pausa") return responder(503, { motivo: "apagada" });
  if (!hay && !e.piloto.has(persona)) return responder(402, { motivo: "sin-derecho" });
  e.permisos.set(evento, { persona, sorteo: Number(c.sorteo), premios: Number(c.premios) });
  return responder(200, { ok: true, ya: hay !== undefined });
}

export interface MundoDeActivar {
  mundo: MundoDeSala;
  horizon: HorizonFalso;
  portero: PorteroFalso;
  /** Una persona con sesión de Google y su cuenta. */
  organizadora: PersonaDePrueba;
  /**
   * El texto de una campaña de empresa de esa cuenta: de cuentas, o de personas con premios en dólares si el mundo se armó con
   * `{ campana: "personas" }`. Desde el 30 de noviembre de 2026 la sala ya no activa sola una de cuentas.
   */
  campana(cambios?: Record<string, unknown>): Record<string, unknown>;
  /** El pago que deja pagada una campaña con la configuración de la prueba. */
  pagoCompleto(evento: string, cambios?: Partial<Registro>): Registro;
  activar(cuerpo: unknown, extra?: { ip?: string; base?: string }): Promise<Response>;
}

/** Las variables que prenden la activación en el Worker de la prueba. */
export const VARIABLES_DE_ACTIVAR = {
  ACTIVAR_AL_PAGAR: "1",
  // Lo mismo que costaba con el precio de antes, que a esta hora de la prueba también vale: así cada prueba mira una sola cosa.
  EVENTO_EMPRESA_PRECIO: "2",
  EVENTO_EMPRESA_PERSONAS: "300",
  COSTO_RETIRO: "0.50",
  COMISION_CUENTA: CUENTA_DE_COMISION,
  PORTERO_URL: PORTERO,
  SALA_SECRETO: SECRETO_DE_SALA,
  CAMPANAS_LLAVE_AUTO: LLAVE_AUTO_HEX,
};

/** El identificador de Google de la prueba: con él y `DIFERIDA` en "1" la sala tiene las campañas de personas prendidas. */
export const CLIENTE_DE_GOOGLE = "cliente-de-prueba.apps.example.org";
/** Las campañas de personas prendidas en la sala, como en producción. */
export const PERSONAS_PRENDIDAS = { DIFERIDA: "1", GOOGLE_CLIENT_ID: CLIENTE_DE_GOOGLE };

/**
 * Arma el Worker con la activación prendida, un Horizon vacío y un portero que dice que sí. `extra` pisa variables. Con
 * `{ campana: "personas" }` la campaña de la prueba es de personas con premios en dólares (la que se activa sola) y la sala tiene
 * las personas prendidas, salvo que `extra` diga otra cosa. Sin eso, la de cuentas de siempre, que la sala ya no activa sola.
 */
export async function montarMundoDeActivar(
  extra: Record<string, string> = {},
  opciones: { campana?: "cuentas" | "personas"; hora?: number } = {},
): Promise<MundoDeActivar> {
  const dePersonas = opciones.campana === "personas", hora = opciones.hora ?? HORA_DE_LA_PRUEBA;
  const mundo = await montarMundo({ ...VARIABLES_DE_ACTIVAR, ...(dePersonas ? PERSONAS_PRENDIDAS : {}), ...extra });
  const horizon: HorizonFalso = { pagos: [], saldo: "1000.0000000", caido: false, paginasPedidas: 0, transaccionesPedidas: [], transaccionesCaidas: false, cuentasMiradas: [], pagosSinCuenta: false };
  const portero: PorteroFalso = { modo: "ok", llamadas: [], devueltos: new Set(), consulta: "ok", consultas: [], empresa: { modo: "ok", sesiones: new Map(), personas: new Map(), piloto: new Set(), permisos: new Map(), llamadas: [] } };
  const organizadora = personaDePrueba(mundo, 1);
  const delProveedor = globalThis.fetch;

  vi.stubGlobal("fetch", async (url: string, init?: RequestInit): Promise<Response> => {
    const u = new URL(String(url));
    if (u.host === "horizon.stellar.org") {
      if (horizon.caido) return new Response("{}", { status: 503 });
      const ruta = decodeURIComponent(u.pathname);
      const dePagos = /^\/accounts\/(G[A-Z0-9]{55})\/payments$/.exec(ruta)?.[1];
      if (dePagos !== undefined) {
        horizon.paginasPedidas++;
        horizon.cuentasMiradas.push(dePagos);
        if (horizon.pagosSinCuenta) return new Response("{}", { status: 404 });
        // Como Horizon: los pagos en que la cuenta manda o recibe, con su número de página de siempre.
        const desde = Number(u.searchParams.get("cursor") ?? "0");
        const limite = Number(u.searchParams.get("limit") ?? "10");
        const filas = horizon.pagos
          .map((p, i) => registroDe(p, i + 1))
          .filter((r) => r.from === dePagos || r.to === dePagos)
          .filter((r) => Number(r.paging_token) > desde)
          .slice(0, limite);
        return new Response(JSON.stringify({ _embedded: { records: filas } }), { status: 200 });
      }
      const deTransaccion = /^\/transactions\/([0-9a-f]{64})\/payments$/.exec(ruta)?.[1];
      if (deTransaccion !== undefined) {
        horizon.transaccionesPedidas.push(deTransaccion);
        if (horizon.transaccionesCaidas) return new Response("{}", { status: 503 });
        const filas = horizon.pagos
          .map((p, i) => ({ p, fila: registroDe(p, i + 1) }))
          .filter(({ p, fila }) => fila.transaction_hash === deTransaccion || p.interna === deTransaccion)
          .map(({ fila }) => fila);
        if (filas.length === 0) return new Response("{}", { status: 404 });
        return new Response(JSON.stringify({ _embedded: { records: filas } }), { status: 200 });
      }
      const cuenta = /^\/accounts\/(G[A-Z0-9]{55})$/.exec(ruta)?.[1];
      if (cuenta !== undefined) {
        if (horizon.saldo === null) return new Response("{}", { status: 404 });
        const balances = [
          { asset_type: "native", balance: "10.0000000" },
          { asset_type: "credit_alphanum4", asset_code: "USDC", asset_issuer: EMISOR, balance: horizon.saldo },
        ];
        return new Response(JSON.stringify({ id: cuenta, balances }), { status: 200 });
      }
      return new Response("{}", { status: 404 });
    }
    if (u.host === new URL(PORTERO).host) {
      if (portero.modo === "corte") throw new TypeError("Failed to fetch");
      const cabeceras: Record<string, string> = {};
      new Headers(init?.headers).forEach((valor, nombre) => {
        cabeceras[nombre] = valor;
      });
      const cuerpo = JSON.parse(String(init?.body)) as unknown;
      const responder = (estado: number, x: unknown): Response => new Response(JSON.stringify(x), { status: estado });
      if (u.pathname.startsWith("/v1/empresa/")) {
        if (portero.empresa.modo === "calla") throw new TypeError("Failed to fetch");
        return contestarDeEmpresa(portero.empresa, u.pathname.slice("/v1/empresa/".length), cabeceras["x-sala-secreto"] ?? null, cuerpo as Record<string, unknown>);
      }
      // La pregunta de solo lectura: no da acceso ni se cuenta entre los pedidos de acceso.
      if (u.pathname === "/v1/alta/organizadora/devuelto") {
        portero.consultas.push({ cabeceras, cuerpo });
        if (portero.consulta === "sin-ruta") return responder(404, { motivo: "no-existe" });
        if (portero.modo === "rechaza") return responder(401, { motivo: "secreto" });
        if (portero.modo === "apagado") return responder(503, { motivo: "apagada" });
        if (portero.consulta === "basura") return new Response("no es json", { status: 200 });
        const evento = typeof cuerpo === "object" && cuerpo !== null && "evento" in cuerpo ? String((cuerpo as { evento: unknown }).evento) : "";
        return responder(200, { devuelto: portero.devueltos.has(evento) });
      }
      portero.llamadas.push({ cabeceras, cuerpo });
      if (portero.modo === "rechaza") return responder(401, { motivo: "secreto" });
      if (portero.modo === "apagado") return responder(503, { motivo: "apagada" });
      // Como el portero de verdad: con el secreto bien, un cuerpo sin cuenta es 400 forma y no escribe nada.
      if (typeof cuerpo !== "object" || cuerpo === null || !("cuenta" in cuerpo)) {
        if (portero.lugar === false) return responder(503, { motivo: "apagada", detalle: "sin-lugar" });
        return responder(400, { motivo: "forma", ...(portero.lugar ? { lugar: true } : {}) });
      }
      if (portero.modo === "devuelto") return responder(409, { motivo: "evento-devuelto" });
      if (portero.modo === "cupo") return responder(429, { motivo: "cupo", liberaEn: Date.now() + 2 * 3_600_000 });
      return responder(200, { ok: true, ya: false });
    }
    return delProveedor(url, init);
  });

  return {
    mundo,
    horizon,
    portero,
    organizadora,
    campana(cambios = {}) {
      return {
        v: 1,
        evento: "casa-andina-k7p2",
        red: "mainnet",
        ...(dePersonas ? { identidad: "persona", aforo: 150 } : {}),
        estado: "abierta",
        empresa: { nombre: "Casa Andina", logo: null, color: "verde" },
        lugar: { es: "Feria del libro", en: "Book fair" },
        zona: "America/La_Paz",
        premios: [PREMIO.toString(), PREMIO.toString()],
        abre_ms: hora,
        cierra_ms: hora + 3_600_000,
        sorteo_ms: hora + 7_200_000,
        recibir_hasta_ms: hora + 30 * DIA_S * 1000,
        entrada: "google",
        pasos: [],
        bases: { es: "Participar es gratis.", en: "Taking part is free." },
        anotadas: 0,
        contrato: null,
        promo: null,
        comprobante: null,
        organizadora: organizadora.cuenta,
        ...cambios,
      };
    },
    pagoCompleto(evento, cambios = {}) {
      return {
        from: organizadora.cuenta,
        monto: `${UMBRAL_DE_DOS / DOLAR}.${(UMBRAL_DE_DOS % DOLAR).toString().padStart(7, "0")}`,
        nota: notaDeLaComision(evento),
        cuandoS: Math.floor(hora / 1000) - 3_600,
        ...cambios,
      };
    },
    activar(cuerpo, opciones = {}) {
      return mundo.pedir("/v1/activar", {
        cuerpo,
        ...(opciones.base ? { base: opciones.base } : {}),
        cabeceras: { "CF-Connecting-IP": opciones.ip ?? "190.129.10.20" },
      });
    },
  };
}
