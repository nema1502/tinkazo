/**
 * La llave del navegador para el permiso por horas (issue 850): dónde nace, dónde vive y cómo firma. Viaja solo con `VITE_PERMISO`.
 *
 * Es una llave Ed25519 de WebCrypto, creada con `extractable: false`: el navegador la usa cuando se le pide, y ni este código ni
 * ningún otro de la página puede leer sus bytes. Vive en IndexedDB, que es el único lugar del navegador que guarda una llave así.
 * Sola no autoriza nada: la cuenta la acepta recién cuando la persona le dio el permiso con su huella, y hasta que ese permiso vence.
 *
 * Nada de acá lanza. Donde el navegador no puede (sin Ed25519, sin IndexedDB, una ventana privada, un almacén que no contesta), la
 * respuesta es null, y se sigue sellando con la huella.
 */
import type { NombreDeRed } from "./red-base";

/** La base de datos. La misma escribe `src/ui/salir-de-la-llave.ts`, que la borra si al cerrar la sesión no pudo anotar que se cerró. */
export const BASE_DEL_PERMISO = "tinkazo-permiso";
const CAJON = "llaves";
/** Lo más que se espera al navegador en cada paso: algunos dejan IndexedDB sin contestar nunca. */
const TOPE_MS = 3_000;
/** Lo que corta un paso. No sale de este archivo: quien llama recibe null y sigue con la huella, sea cual sea la causa. */
const noSePudo = (): Error => new Error();
const ALGORITMO = "Ed25519";

/** Lo que se guarda: la llave que firma, que no se puede leer, y su mitad pública. */
interface LlaveGuardada {
  privada: CryptoKey;
  publica: Uint8Array;
}

/** La llave del navegador lista para firmar. */
export interface LlaveDelNavegador {
  /** Los 32 bytes públicos: los que quedan en el permiso de la cuenta. */
  publica: Uint8Array;
  /** Firma con ella: 64 bytes. Rechaza si el navegador no pudo. */
  firmar(mensaje: Uint8Array): Promise<Uint8Array>;
}

/** El cajón donde viven, de a una por cuenta. Aparte para probarlo sin un navegador. */
export interface CajonDeLlaves {
  leer(clave: string): Promise<unknown>;
  guardar(clave: string, valor: LlaveGuardada): Promise<void>;
  borrar(clave: string): Promise<void>;
}

export interface GuardaDelPermiso {
  /** La llave de esta cuenta en este navegador, probada con una firma. null si no hay, o si la que hay no sirve (y se borra). */
  leer(red: NombreDeRed, cuenta: string): Promise<LlaveDelNavegador | null>;
  /** Una llave nueva para esta cuenta, ya guardada. null si este navegador no puede. */
  crear(red: NombreDeRed, cuenta: string): Promise<LlaveDelNavegador | null>;
  /** Borra la de esta cuenta y dice si se pudo. Sin ella, el permiso que quede en la cuenta no lo puede usar nadie. */
  borrar(red: NombreDeRed, cuenta: string): Promise<boolean>;
}

const claveDe = (red: NombreDeRed, cuenta: string): string => `${red}:${cuenta}`;
const copia = (b: Uint8Array): Uint8Array<ArrayBuffer> => Uint8Array.from(b);

function conTope<T>(p: Promise<T>): Promise<T> {
  let reloj: ReturnType<typeof setTimeout> | undefined;
  const tope = new Promise<never>((_, mal) => {
    reloj = setTimeout(() => mal(noSePudo()), TOPE_MS);
  });
  return Promise.race([p, tope]).finally(() => clearTimeout(reloj));
}

/** El cajón de verdad. Abre y cierra la base en cada uso: así cerrar la sesión en otra pestaña la puede borrar siempre. */
export function cajonDelNavegador(base: IDBFactory | undefined = globalThis.indexedDB): CajonDeLlaves {
  const usar = <T>(modo: IDBTransactionMode, que: (c: IDBObjectStore) => IDBRequest<T>): Promise<T> =>
    new Promise((listo, mal) => {
      if (!base) return mal(noSePudo());
      const pedido = base.open(BASE_DEL_PERMISO, 1);
      pedido.onupgradeneeded = () => void pedido.result.createObjectStore(CAJON);
      pedido.onerror = () => mal(noSePudo());
      pedido.onsuccess = () => {
        const db = pedido.result;
        db.onversionchange = () => db.close();
        try {
          const t = db.transaction(CAJON, modo);
          const r = que(t.objectStore(CAJON));
          t.oncomplete = () => {
            db.close();
            listo(r.result);
          };
          t.onabort = t.onerror = () => {
            db.close();
            mal(noSePudo());
          };
        } catch (e) {
          db.close();
          mal(e as Error);
        }
      };
    });
  return {
    leer: (clave) => usar("readonly", (c) => c.get(clave)),
    guardar: (clave, valor) => usar("readwrite", (c) => c.put(valor, clave)).then(() => undefined),
    borrar: (clave) => usar("readwrite", (c) => c.delete(clave)).then(() => undefined),
  };
}

export function guardaDelPermiso(o: { cajon?: CajonDeLlaves; subtle?: SubtleCrypto } = {}): GuardaDelPermiso {
  const cajon = o.cajon ?? cajonDelNavegador();
  const subtle = (): SubtleCrypto => o.subtle ?? globalThis.crypto.subtle;

  /** La llave guardada, si firma de verdad y su mitad pública es la suya. Lanza si no. */
  async function probada(x: unknown): Promise<LlaveDelNavegador> {
    const { privada, publica } = (x ?? {}) as Partial<LlaveGuardada>;
    if (!privada || !(publica instanceof Uint8Array) || publica.length !== 32 || privada.extractable) throw noSePudo();
    const firmar = async (mensaje: Uint8Array): Promise<Uint8Array> => {
      const firma = new Uint8Array(await conTope(subtle().sign(ALGORITMO, privada, copia(mensaje))));
      if (firma.length !== 64) throw noSePudo();
      return firma;
    };
    const prueba = crypto.getRandomValues(new Uint8Array(32));
    const verificadora = await conTope(subtle().importKey("raw", copia(publica), ALGORITMO, true, ["verify"]));
    if (!(await conTope(subtle().verify(ALGORITMO, verificadora, copia(await firmar(prueba)), prueba)))) throw noSePudo();
    return { publica: Uint8Array.from(publica), firmar };
  }

  const borrar = (red: NombreDeRed, cuenta: string): Promise<boolean> =>
    conTope(cajon.borrar(claveDe(red, cuenta))).then(
      () => true,
      () => false,
    );

  return {
    borrar,
    async leer(red, cuenta) {
      let guardada: unknown;
      try {
        guardada = await conTope(cajon.leer(claveDe(red, cuenta)));
      } catch {
        return null;
      }
      if (guardada === undefined || guardada === null) return null;
      try {
        return await probada(guardada);
      } catch {
        await borrar(red, cuenta);
        return null;
      }
    },
    async crear(red, cuenta) {
      try {
        const par = (await conTope(subtle().generateKey(ALGORITMO, false, ["sign", "verify"]))) as CryptoKeyPair;
        const publica = new Uint8Array(await conTope(subtle().exportKey("raw", par.publicKey)));
        await conTope(cajon.guardar(claveDe(red, cuenta), { privada: par.privateKey, publica }));
        // Leída de vuelta: un navegador que no la guarda de verdad lo dice acá, antes de pedirle nada a la persona.
        return await probada(await conTope(cajon.leer(claveDe(red, cuenta))));
      } catch {
        await borrar(red, cuenta);
        return null;
      }
    },
  };
}
