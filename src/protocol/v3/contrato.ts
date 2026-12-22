import { FLAG_DURABLE_KEY, assertU64, reject, type Rejection } from "./constantes";
import { eventId } from "./direccion";
import { EventV3, type CloseArgs, type DrawArgs, type DrawOk, type Done, type OpenArgs, type OpenOk, type SealArgs, type SealOk } from "./evento";

/**
 * Lo que el contrato lleva entre eventos (docs/protocolo-v3.md §5.1 y §5.4): el número de sala que toma la próxima apertura y
 * las marcas de las claves durables, que no se borran nunca. Con esto se rehacen varias aperturas seguidas, y cuándo una
 * clave ya no se puede usar.
 *
 * Quien verifica un evento solo no lo necesita: le alcanza con `EventV3`.
 */
export class ContractV3 {
  private room: bigint;
  private readonly live = new Map<string, EventV3>();
  private readonly durable = new Set<string>();

  /** `firstRoom`: el número de sala de la primera apertura, el argumento con que se despliega el contrato. */
  constructor(firstRoom: bigint) {
    assertU64(firstRoom, "first_room");
    this.room = firstRoom;
  }

  /** La lectura `next_room`. */
  get nextRoom(): bigint {
    return this.room;
  }

  /** La lectura `durable_key_used`: si esa cuenta ya usó esa clave con `DURABLE_KEY`. `id` es el número durable. */
  durableKeyUsed(id: string): boolean {
    return this.durable.has(id);
  }

  /** El evento, si todavía vive en el estado. */
  event(id: string): EventV3 | null {
    return this.live.get(id) ?? null;
  }

  /** La red borra un evento cuya vida terminó. La marca de su clave durable queda. */
  expire(id: string): void {
    this.live.delete(id);
  }

  open(a: Omit<OpenArgs, "room">): OpenOk | Rejection {
    const event = new EventV3();
    // Primero los tipos, y todas las comprobaciones: una apertura que falla no cambia nada.
    const got = event.open({ ...a, room: this.room });
    const id = eventId(a.organizer, a.key, (a.flags & FLAG_DURABLE_KEY) !== 0);
    // El paso 1 va antes que los demás: la clave ya tiene un evento vivo, o quedó marcada como durable.
    if (this.live.has(id) || this.durable.has(id)) return reject("EventExists");
    if (!got.ok) return got;
    this.live.set(id, event);
    if ((a.flags & FLAG_DURABLE_KEY) !== 0) this.durable.add(id);
    this.room += 1n;
    return got;
  }

  seal(id: string, a: SealArgs): SealOk | Rejection {
    return this.find(id).seal(a);
  }

  draw(id: string, a: DrawArgs): DrawOk | Rejection {
    return this.find(id).draw(a);
  }

  close(id: string, a: CloseArgs): Done | Rejection {
    return this.find(id).close(a);
  }

  /** Un evento que no existe contesta `NotFound` a todo, después de mirar los tipos de la llamada. */
  private find(id: string): EventV3 {
    return this.live.get(id) ?? new EventV3();
  }
}
