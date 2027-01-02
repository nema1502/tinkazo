/** Los tipos de Cloudflare Workers que usan los servicios de `workers/` (Durable Objects y runtime). Lo incluye el
 * `tsconfig.json` de cada servicio, que lo revisa como cualquier otro archivo (`skipLibCheck: false`). Sin el paquete
 * `@cloudflare/workers-types` instalado, este es el mínimo que el typecheck necesita; si algún día entra el paquete, este
 * archivo se reemplaza por `"types": ["@cloudflare/workers-types"]` en cada tsconfig.
 *
 * Los stubs de los Durable Objects sí tienen tipos: `env.SALA.get(id).anotarEquipo(...)` se comprueba contra el método
 * de verdad de `Sala`, con lo que devuelve envuelto en una promesa, porque por RPC todo llega así. */

/** `crypto.subtle.timingSafeEqual`: una extensión de Cloudflare para comparar secretos en tiempo constante. */
interface SubtleCrypto {
  timingSafeEqual(a: ArrayBuffer | ArrayBufferView, b: ArrayBuffer | ArrayBufferView): boolean;
}

declare module "cloudflare:workers" {
  export class DurableObject<Env = unknown> {
    protected ctx: DurableObjectState;
    protected env: Env;
    constructor(state: DurableObjectState, env: Env);
    fetch(request: Request): Promise<Response>;
    alarm(): Promise<void>;
    webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): void;
    webSocketClose(ws: WebSocket, code: number, reason: string, wasClean: boolean): void;
    webSocketError(ws: WebSocket, error: unknown): void;
  }
}

/** El contexto del evento que Cloudflare pasa al export default del servicio (`fetch(req, env, ctx)`). */
interface ExecutionContext {
  waitUntil(promise: Promise<unknown>): void;
  passThroughOnException(): void;
  props<T>(): T;
}
interface ExportedHandler<Env = unknown> {
  fetch?(request: Request, env: Env, ctx: { waitUntil(p: Promise<unknown>): void; passThroughOnException(): void }): Response | Promise<Response>;
}

/** El identificador de un Durable Object: sale de `idFromName` o `idFromString` y se pasa a `get`. */
interface DurableObjectId {
  toString(): string;
  equals(other: DurableObjectId): boolean;
  readonly name?: string;
}

/** Los métodos que llama solo el runtime: existen en la clase pero no se pueden llamar por RPC. */
type ManejadoresDelRuntime = "alarm" | "webSocketMessage" | "webSocketClose" | "webSocketError";

/** Lo que se ve de un objeto por RPC: sus métodos públicos, menos los del runtime, cada uno devolviendo una promesa. */
type Rpc<T> = {
  [K in keyof T as K extends ManejadoresDelRuntime ? never : T[K] extends (...args: never[]) => unknown ? K : never]: T[K] extends (...args: infer A) => infer R ? (...args: A) => Promise<Awaited<R>> : never;
};

/** El stub de un Durable Object de la clase `T`: sus métodos por RPC, más `fetch` y su identificador. */
type DurableObjectStub<T = unknown> = Rpc<T> & {
  fetch(request: Request): Promise<Response>;
  readonly id: DurableObjectId;
};

interface DurableObjectNamespace<T = unknown> {
  newUniqueId(): DurableObjectId;
  idFromName(name: string): DurableObjectId;
  idFromString(id: string): DurableObjectId;
  get(id: DurableObjectId): DurableObjectStub<T>;
}

interface DurableObjectState {
  readonly id: DurableObjectId;
  storage: DurableObjectStorage;
  setWebSocketAutoResponse(pair?: WebSocketRequestResponsePair): void;
  getWebSocketAutoResponse(): WebSocketRequestResponsePair | null;
  acceptWebSocket(ws: WebSocket, tags?: string[]): void;
  getWebSockets(tag?: string): WebSocket[];
}

interface DurableObjectStorage {
  get<T>(key: string): Promise<T | undefined>;
  put<T>(key: string, value: T): Promise<void>;
  delete(key: string): Promise<boolean>;
  delete(keys: string[]): Promise<number>;
  deleteAll(): Promise<void>;
  list<T>(options?: { start?: string; end?: string; prefix?: string; limit?: number }): Promise<Map<string, T>>;
  setAlarm(time: number | Date): Promise<void>;
  getAlarm(): Promise<number | null>;
  deleteAlarm(): Promise<void>;
  /** Todo o nada: si la función lanza, no queda nada escrito. No puede devolver una promesa. */
  transactionSync<T>(fn: () => T): T;
  sql: {
    exec<T = Record<string, unknown>>(
      query: string,
      ...params: unknown[]
    ): {
      rowsWritten: number;
      toArray(): T[];
      one(): T;
      raw(): unknown[][];
    };
  };
}

/** El par de pedido y respuesta que el objeto contesta solo, sin despertarse (el `ping` y el `pong` de la pantalla). */
declare class WebSocketRequestResponsePair {
  constructor(request: string, response: string);
  readonly request: string;
  readonly response: string;
}

declare const WebSocketPair: { new (): { 0: WebSocket; 1: WebSocket } };
interface WebSocket {
  accept(): void;
  send(data: string): void;
  close(code?: number, reason?: string): void;
  serializeAttachment(value: unknown): void;
  deserializeAttachment<T = unknown>(): T;
}

// El 101 de un socket de Durable Object lleva `webSocket` en el init de la respuesta.
interface ResponseInit {
  webSocket?: WebSocket;
}

/** Lo que la red de Cloudflare sabe de la conexión de un pedido. Solo el país, que es lo único que se mira. */
interface Request {
  readonly cf?: { readonly country?: unknown };
}
