/**
 * Un nombre para tu evento: `tinkazo.app/devfest` en vez de un enlace con su clave (#535).
 *
 * El servicio nunca ve el nombre. El navegador saca de él, con una cuenta lenta, dos cosas distintas (`src/nombre/clave.ts`):
 * con qué pedirlo, que es lo que llega acá y lo que se guarda, y con qué abrirlo, que no sale del navegador. Lo guardado al lado
 * es adónde lleva, cifrado con la segunda. Por eso las reglas de qué nombre vale (páginas del sitio, marcas, malas palabras) las
 * mira el sitio, y las mira dos veces: al elegirlo y al abrirlo. Uno guardado a la fuerza no abre en ningún lado.
 *
 * Lo que sí cuida este servicio:
 *
 * - **De quién es.** De quien tiene el permiso del enlace al que lleva. Al tomarlo recibe un permiso propio, para llevarlo a otro o
 *   dejarlo. Si esa respuesta se pierde en el camino, con el permiso del enlace lo vuelve a pedir y recibe otro, o elige otro nombre.
 *   Un enlace lleva un solo nombre a la vez. El que se cambia por otro descansa, y su dueño lo puede volver a usar: lo que frena a quien
 *   quiera juntar nombres es cuántos puede tomar por día cada conexión.
 * - **Cuánto dura.** Treinta días desde la última vez que se usó, y usarse es que alguien entre y su enlace siga vivo.
 * - **No se hereda.** Uno que se dejó, que se cambió por otro o que venció descansa treinta días antes de ser de otra persona: quien lo
 *   tenía anotado no termina en el evento de un desconocido. Descansa siempre, también el que se dejó al minuto: ya se pudo dictar o
 *   proyectar. Quien lo tenía lo puede volver a usar en ese tiempo, con su permiso o desde el mismo enlace.
 * - **Lo que se borra, se borra.** Al dejarlo o al vencer se va lo cifrado, aunque nadie lo vuelva a pedir (`alarm`, en `index.ts`).
 *
 * No importa nada: las reglas se prueban solas, con una base de verdad en memoria.
 */

/** Lo mínimo de la base de un objeto. Los bytes entran y salen como `ArrayBuffer`. */
export interface BaseConDatos {
  exec(consulta: string, ...valores: (string | number | ArrayBuffer | null)[]): { toArray(): Record<string, unknown>[] };
}

/** Con qué se pide un nombre: 32 bytes en base64url. */
export const ES_NOMBRE = /^[A-Za-z0-9_-]{43}$/;
/** El permiso de un nombre o de un enlace: 16 bytes en base64url. */
export const ES_PERMISO = /^[A-Za-z0-9_-]{22}$/;
/** Lo más que pesa lo cifrado: el sitio lo rellena siempre al mismo largo. */
export const MAX_DATOS = 2_048;
/** El cuerpo de un pedido: lo cifrado en base64url y los permisos. */
export const MAX_CUERPO_NOMBRE = 4_096;

const HORA = 3_600_000;
const DIA = 24 * HORA;
/** Lo que dura un nombre desde la última vez que se usó, y lo que descansa después uno que se dejó o que venció. */
export const VIVE_MS = 30 * DIA;
/** Cada cuánto, como mucho, se anota que se sigue usando: una fila escrita por nombre y por día, entre quien entre. */
export const ANOTAR_CADA_MS = DIA;
/** Cuántos nombres recién abiertos se recuerdan, entre todas las conexiones. */
export const ABIERTOS_EN_MEMORIA = 5_000;
/** Lo que un enlace espera a que termine de tomarse un nombre antes de dejar probar con otro. */
export const TOMANDO_MS = 10_000;

/** Los topes por conexión (una dirección, o su bloque en IPv6). Se cuentan con una huella que cambia todos los días. */
export const TOPES_DE_NOMBRES = {
  /** Nombres tomados o cambiados por día. */
  tomar: { max: 20, cada: DIA },
  /**
   * Todos los que se toman en un día, entre todas las conexiones. Son tantos como los enlaces que se pueden crear por día: quien quiera
   * terminarlos termina antes los enlaces, y lo que se guarda en el peor de los casos (unos 120 MB en treinta días) entra cómodo.
   */
  todos: { max: 2_000, cada: DIA },
  /**
   * Confirmar o mover un nombre cuando a esa conexión no le quedan reescrituras, que se gastan también con pedidos sin permiso. Este se
   * cuenta por enlace, y solo con el permiso de ese enlace: nadie más en ese wifi lo puede gastar. La pantalla confirma cada diez minutos.
   */
  mover: { max: 20, cada: HORA },
  /** Preguntas de si está libre, por hora. */
  preguntar: { max: 60, cada: HORA },
  /**
   * Nombres que no existen, por hora: quien prueba uno tras otro se queda sin intentos. Un salón entero que lo escribe mal, no. Se gasta
   * antes de mirar y se devuelve si existe, así muchos pedidos a la vez no pasan todos.
   */
  fallar: { max: 1_000, cada: HORA },
} as const;
export type Tope = keyof typeof TOPES_DE_NOMBRES;

export interface Pedido {
  /** El enlace al que lleva, con su permiso. */
  enlace: string;
  permiso: string;
  datos: ArrayBuffer;
}

const deB64url = (s: string): ArrayBuffer => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0)).buffer;

/** Lo que trae un pedido para tomar o mover un nombre, o null si algo no tiene su forma. */
export function leerPedido(x: unknown): Pedido | null {
  if (!x || typeof x !== "object" || Array.isArray(x)) return null;
  const o = x as { e?: unknown; p?: unknown; d?: unknown };
  if (typeof o.e !== "string" || !/^[0-9A-Za-z]{8}$/.test(o.e)) return null;
  if (typeof o.p !== "string" || !ES_PERMISO.test(o.p)) return null;
  if (typeof o.d !== "string" || o.d.length > MAX_CUERPO_NOMBRE || !/^[A-Za-z0-9_-]+$/.test(o.d) || o.d.length % 4 === 1) return null;
  const datos = deB64url(o.d);
  // La versión, el vector de 12 bytes y la marca de 16: menos que eso no es nada que se pueda abrir.
  if (datos.byteLength < 30 || datos.byteLength > MAX_DATOS) return null;
  return { enlace: o.e, permiso: o.p, datos };
}

interface FilaDeNombre extends Record<string, unknown> {
  datos: ArrayBuffer | null;
  permiso: string;
  enlace: string;
  vence: number;
  /** Con 1, es de una marca y Tinkazo se lo dio a ese enlace: el sitio abre uno así solo con esto. */
  dado: number;
}

/** Qué pasa con un nombre que saca Tinkazo. */
export type ComoSacar = "descansa" | "reserva" | "libre";

/** Los nombres guardados en un objeto. */
export class LibroDeNombres {
  constructor(private readonly sql: BaseConDatos) {
    // `datos` vacío: se dejó o venció, y descansa hasta `vence`. Con su permiso y su enlace todavía anotados, quien lo tenía lo puede
    // volver a usar. Sin ellos lo sacó Tinkazo, y no es de nadie. Con enlace y sin permiso, Tinkazo lo guarda para ese enlace.
    sql.exec(
      "CREATE TABLE IF NOT EXISTS nombres (id TEXT PRIMARY KEY, datos BLOB, permiso TEXT NOT NULL, enlace TEXT NOT NULL, creado INTEGER NOT NULL, vence INTEGER NOT NULL, dado INTEGER NOT NULL DEFAULT 0)",
    );
  }

  /** Lo que ya pasó su plazo: lo cifrado se borra y el nombre descansa, y el que ya descansó queda libre. Devuelve estos, con su enlace. */
  limpiar(ahora: number): { id: string; enlace: string }[] {
    this.sql.exec("UPDATE nombres SET datos = NULL, vence = vence + ? WHERE vence <= ? AND datos IS NOT NULL", VIVE_MS, ahora);
    return this.sql.exec("DELETE FROM nombres WHERE vence <= ? RETURNING id, enlace", ahora).toArray() as { id: string; enlace: string }[];
  }
  /** Cuándo vence el primero, o null si no hay ninguno. */
  proximo(): number | null {
    return (this.sql.exec("SELECT MIN(vence) AS vence FROM nombres").toArray()[0]?.["vence"] as number | null | undefined) ?? null;
  }

  private fila(id: string, ahora: number): FilaDeNombre | null {
    const buscar = (): FilaDeNombre | undefined => this.sql.exec("SELECT datos, permiso, enlace, vence, dado FROM nombres WHERE id = ?", id).toArray()[0] as FilaDeNombre | undefined;
    const f = buscar();
    if (!f || f.vence > ahora) return f ?? null;
    this.limpiar(ahora);
    return buscar() ?? null;
  }

  /** Lo cifrado de un nombre que se usa. `anotar`: hace más de un día que no se anota que sigue en uso. */
  leer(id: string, ahora: number): { datos: ArrayBuffer; enlace: string; anotar: boolean; dado: boolean } | null {
    const f = this.fila(id, ahora);
    return f?.datos ? { datos: f.datos, enlace: f.enlace, anotar: f.vence - ahora < VIVE_MS - ANOTAR_CADA_MS, dado: f.dado === 1 } : null;
  }

  /** Se usó hoy: treinta días más. */
  usar(id: string, ahora: number): void {
    if (this.fila(id, ahora)?.datos) this.sql.exec("UPDATE nombres SET vence = ? WHERE id = ?", ahora + VIVE_MS, id);
  }

  libre(id: string, ahora: number): boolean {
    return this.fila(id, ahora) === null;
  }
  /** Si Tinkazo se lo dio a ese enlace. */
  esDe(id: string, enlace: string, ahora: number): boolean {
    const f = this.fila(id, ahora);
    return f?.dado === 1 && f.enlace === enlace;
  }

  /** Lo toma, si está libre. `otra-vez`: ese mismo enlace lo lleva o lo dejó hace poco, y desde ahora vale este permiso y no el de antes. */
  tomar(id: string, datos: ArrayBuffer, huella: string, enlace: string, ahora: number): "nuevo" | "otra-vez" | "ocupado" {
    const f = this.fila(id, ahora);
    if (f && f.enlace !== enlace) return "ocupado";
    if (f) {
      this.sql.exec("UPDATE nombres SET datos = ?, permiso = ?, vence = ? WHERE id = ?", datos, huella, ahora + VIVE_MS, id);
      return "otra-vez";
    }
    this.sql.exec("INSERT INTO nombres (id, datos, permiso, enlace, creado, vence) VALUES (?, ?, ?, ?, ?, ?)", id, datos, huella, enlace, ahora, ahora + VIVE_MS);
    return "nuevo";
  }

  /** Lo lleva a otro enlace, o al mismo con otro contenido, también si descansaba. Devuelve el enlace de antes. */
  mover(id: string, datos: ArrayBuffer, huella: string, enlace: string, ahora: number): { antes: string } | "no-existe" | "prohibido" {
    const f = this.fila(id, ahora);
    if (!f) return "no-existe";
    if (f.permiso !== huella) return f.datos ? "prohibido" : "no-existe";
    this.sql.exec("UPDATE nombres SET datos = ?, enlace = ?, vence = ? WHERE id = ?", datos, enlace, ahora + VIVE_MS, id);
    return { antes: f.enlace };
  }

  /**
   * Lo deja. `quien`: quien trae el permiso del nombre, o el enlace al que lleva, que ya probó que es suyo. Devuelve el enlace que lo
   * llevaba.
   */
  dejar(id: string, quien: { huella: string } | { enlace: string }, ahora: number): { antes: string } | "no-existe" | "prohibido" {
    const f = this.fila(id, ahora);
    if (!f?.datos) return "no-existe";
    if ("huella" in quien ? f.permiso !== quien.huella : f.enlace !== quien.enlace) return "prohibido";
    // Lo cifrado se borra ya. Queda que descansa, y de quién era: solo esa persona lo puede volver a usar.
    this.sql.exec("UPDATE nombres SET datos = NULL, vence = ? WHERE id = ?", ahora + VIVE_MS, id);
    return { antes: f.enlace };
  }

  /**
   * Lo saca Tinkazo, y quien lo tenía no lo puede volver a tomar. `descansa`: treinta días sin ser de nadie. `reserva`: lo mismo, también
   * si nadie lo tenía. `libre`: desde ahora lo toma quien lo pida, también si descansaba. `para`: queda guardado para ese enlace, que es de
   * una marca que ya probó que lo es, y nadie más lo puede tomar. Cuando la marca lo deja o vence, descansa y se borra como cualquiera: el
   * que lo tome después ya no lo tiene dado. Devuelve el enlace que lo llevaba, si había uno.
   */
  sacar(id: string, como: ComoSacar, ahora: number, para = ""): { antes: string | null } | "no-existe" {
    const f = this.fila(id, ahora);
    if (como === "descansa" && !f?.enlace) return "no-existe";
    this.sql.exec("DELETE FROM nombres WHERE id = ?", id);
    if (como !== "libre") this.sql.exec("INSERT INTO nombres (id, datos, permiso, enlace, creado, vence, dado) VALUES (?, NULL, '', ?, ?, ?, ?)", id, para, ahora, ahora + VIVE_MS, para ? 1 : 0);
    return { antes: f?.enlace || null };
  }
}

/** Qué nombre lleva cada enlace, en el mismo objeto que guarda el enlace. */
export class NombreDeEnlace {
  constructor(private readonly sql: BaseConDatos) {
    // `tomando`: hasta cuándo (ms) se espera a que termine de tomarse. Cero, si ya quedó.
    sql.exec("CREATE TABLE IF NOT EXISTS nombre_de (enlace TEXT PRIMARY KEY, nombre TEXT NOT NULL, tomando INTEGER NOT NULL)");
  }

  private fila(enlace: string): { nombre: string; tomando: number } | undefined {
    return this.sql.exec("SELECT nombre, tomando FROM nombre_de WHERE enlace = ?", enlace).toArray()[0] as { nombre: string; tomando: number } | undefined;
  }

  /**
   * Aparta el lugar mientras se toma, y dice el que llevaba: lo recuerda quien llama, por si no sale. También uno que se quedó a medias,
   * porque pudo quedar guardado. Es solo un aviso: si ese nombre sigue llevando a este enlace lo dice el que lo guarda. `ocupado`: justo
   * se está tomando otro para este enlace.
   */
  apartar(enlace: string, nombre: string, ahora: number): { lleva: string | null } | "ocupado" {
    const f = this.fila(enlace);
    if (f && f.tomando > ahora && f.nombre !== nombre) return "ocupado";
    this.poner(enlace, nombre, ahora + TOMANDO_MS);
    return { lleva: f?.nombre ?? null };
  }
  /** No salió: vuelve a llevar el de antes. Si mientras tanto otro pedido ya lo dejó puesto, no se toca. */
  volver(enlace: string, nombre: string, antes: string | null): void {
    const f = this.fila(enlace);
    if (!f || f.nombre !== nombre || f.tomando === 0) return;
    if (antes === null) this.olvidar(enlace);
    else this.poner(enlace, antes, 0);
  }
  quedo(enlace: string, nombre: string): void {
    this.poner(enlace, nombre, 0);
  }
  private poner(enlace: string, nombre: string, tomando: number): void {
    this.sql.exec("INSERT INTO nombre_de (enlace, nombre, tomando) VALUES (?, ?, ?) ON CONFLICT(enlace) DO UPDATE SET nombre = excluded.nombre, tomando = excluded.tomando", enlace, nombre, tomando);
  }
  /** Ese enlace ya no lleva ese nombre. Con otro en su lugar no toca nada. */
  soltar(enlace: string, nombre: string): void {
    this.sql.exec("DELETE FROM nombre_de WHERE enlace = ? AND nombre = ?", enlace, nombre);
  }
  /** Ese enlace se borró: dice qué nombre llevaba y no queda anotado. */
  seFue(enlace: string): string | null {
    const f = this.fila(enlace);
    if (f) this.olvidar(enlace);
    return f?.nombre ?? null;
  }
  olvidar(enlace: string): void {
    this.sql.exec("DELETE FROM nombre_de WHERE enlace = ?", enlace);
  }
}

/**
 * Los topes, en el objeto de los cupos. Quedan anotados: contados en memoria volvían a cero cada vez que el objeto se dormía, y
 * con un pedido cada dos minutos se juntaban los nombres que se quisiera. La dirección no se escribe: se anota una huella hecha con una
 * clave al azar que cambia todos los días. La clave está en esta misma base, así que quien la tenga puede probar direcciones hasta dar con
 * la de cada huella, las de ese día. Con el primer pedido del día siguiente se va la clave, y las de ayer ya no se pueden rehacer.
 */
export class CuposDeNombres {
  constructor(
    private readonly sql: BaseConDatos,
    private readonly azar: () => string,
    private readonly huella: (texto: string) => Promise<string>,
  ) {
    sql.exec("CREATE TABLE IF NOT EXISTS cupos_nombres (clave TEXT PRIMARY KEY, n INTEGER NOT NULL, vence INTEGER NOT NULL)");
    sql.exec("CREATE TABLE IF NOT EXISTS sal_nombres (dia INTEGER PRIMARY KEY, sal TEXT NOT NULL)");
  }

  private sal(ahora: number): string {
    const dia = Math.floor(ahora / DIA);
    const hay = this.sql.exec("SELECT sal FROM sal_nombres WHERE dia = ?", dia).toArray()[0] as { sal: string } | undefined;
    if (hay) return hay.sal;
    const sal = this.azar();
    this.sql.exec("DELETE FROM sal_nombres");
    this.sql.exec("INSERT INTO sal_nombres (dia, sal) VALUES (?, ?)", dia, sal);
    this.sql.exec("DELETE FROM cupos_nombres WHERE vence <= ?", ahora);
    return sal;
  }

  private async clave(tope: Tope, conexion: string, ahora: number): Promise<string> {
    const { cada } = TOPES_DE_NOMBRES[tope];
    const quien = tope === "todos" ? "" : (await this.huella(`${this.sal(ahora)} ${conexion}`)).slice(0, 24);
    return `${tope} ${Math.floor(ahora / cada)} ${quien}`;
  }

  private cuantos(clave: string): number {
    return Number(this.sql.exec("SELECT n FROM cupos_nombres WHERE clave = ?", clave).toArray()[0]?.["n"] ?? 0);
  }

  /** Gasta uno, o dice que no queda. Pasado el tope no se escribe más nada: insistir no cuesta. */
  async gastar(tope: Tope, conexion: string, ahora: number): Promise<boolean> {
    const clave = await this.clave(tope, conexion, ahora);
    if (this.cuantos(clave) >= TOPES_DE_NOMBRES[tope].max) return false;
    const { cada } = TOPES_DE_NOMBRES[tope];
    this.sql.exec("INSERT INTO cupos_nombres (clave, n, vence) VALUES (?, 1, ?) ON CONFLICT(clave) DO UPDATE SET n = n + 1", clave, (Math.floor(ahora / cada) + 1) * cada);
    return true;
  }

  /**
   * Lo que cada conexión ya abrió en la última hora, en memoria: no se escribe. Con el wifi de un salón, quien prueba nombres gasta los
   * intentos de todos, y el del evento que ya se abrió ahí tiene que seguir abriendo.
   */
  private readonly abiertos = new Map<string, number>();

  /** Antes de mirar si un nombre existe. `gastado`: salió uno de los intentos, que `acerto` devuelve si existe. `no`: no quedan. */
  async intentar(conexion: string, nombre: string, ahora: number): Promise<"conocido" | "gastado" | "no"> {
    if ((this.abiertos.get(`${conexion} ${nombre}`) ?? 0) > ahora) return "conocido";
    return (await this.gastar("fallar", conexion, ahora)) ? "gastado" : "no";
  }
  /** Existe: vuelve el intento, y desde ahora esa conexión lo abre aunque no le quede ninguno. */
  async acerto(conexion: string, nombre: string, gastado: boolean, ahora: number): Promise<void> {
    const clave = `${conexion} ${nombre}`;
    this.abiertos.delete(clave);
    if (this.abiertos.size >= ABIERTOS_EN_MEMORIA) this.abiertos.delete(this.abiertos.keys().next().value as string);
    this.abiertos.set(clave, ahora + HORA);
    if (gastado) await this.devolver("fallar", conexion, ahora);
  }

  /** Devuelve uno que se gastó y al final no hizo falta. */
  async devolver(tope: Tope, conexion: string, ahora: number): Promise<void> {
    this.sql.exec("UPDATE cupos_nombres SET n = n - 1 WHERE clave = ? AND n > 0", await this.clave(tope, conexion, ahora));
  }
}
