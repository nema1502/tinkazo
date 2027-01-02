/**
 * Quien vuelve a lo suyo entrando con su Google (`volver-con-google.ts`) puede estar en el celular de otra persona. Por eso entra con una
 * llave nueva, y la que ese celular ya tenía queda guardada aparte: al tocar No soy yo se saca la de quien volvió y el celular vuelve a ser
 * de quien era. La sala no hace falta para eso, así que también anda sin conexión. Si además entró a recibir su premio, se cierra su cuenta.
 *
 * Vive aparte y no en `equipos/celular.ts`: ese archivo lo carga la entrada de la página, que tiene un tope de peso.
 */
import { llaveDelCelular } from "../equipos/celular";

/** La misma clave que `equipos/celular.ts`: una prueba las ata. */
const CLAVE_DE_LAS_LLAVES = "tinkazo.equipo.llaves";
type Almacen = Pick<Storage, "getItem" | "setItem">;
/** Lo que queda guardado cuando quien volvió ya se fue de este celular. */
const NADIE = "nadie";
const claveDelQueVolvio = (sala: string): string => `tinkazo.volvio.${sala}`;
/** Quien volvió abrió además su cuenta de Tinkazo en este navegador, para recibir su premio. La anota `ui/cobro-prestado.ts`. */
const claveDeSuCuenta = (sala: string): string => `tinkazo.volvio.${sala}.cuenta`;

/** Una llave recién hecha, sin guardarla en ningún lado. */
export const llaveSinGuardar = (sala: string): string => llaveDelCelular(sala, { getItem: () => null, setItem: () => undefined });

/** Si lo que muestra este celular es de alguien que volvió a entrar acá con su Google. */
export function hayAlguienQueVolvio(almacen: Almacen, sala: string): boolean {
  try {
    return (almacen.getItem(claveDelQueVolvio(sala)) ?? NADIE) !== NADIE;
  } catch {
    return false;
  }
}

/** Las llaves de las demás salas, y la de esta si va. */
function ponerLaLlave(almacen: Almacen, sala: string, llave: string | null): string | null {
  const x = JSON.parse(almacen.getItem(CLAVE_DE_LAS_LLAVES) ?? "[]") as unknown;
  const pares = Array.isArray(x) ? x.filter((e): e is [string, string] => Array.isArray(e) && typeof e[0] === "string" && typeof e[1] === "string") : [];
  almacen.setItem(CLAVE_DE_LAS_LLAVES, JSON.stringify([...pares.filter(([s]) => s !== sala), ...(llave === null ? [] : [[sala, llave]])]));
  return pares.find(([s]) => s === sala)?.[1] ?? null;
}

/** La sala reconoció a quien volvió con esa llave: pasa a ser la de este celular, y la de antes se guarda aparte. */
export function dejarLaDeQuienVolvio(almacen: Almacen, sala: string, llave: string): void {
  try {
    const deAntes = ponerLaLlave(almacen, sala, llave);
    // Si ya había vuelto alguien, la que vale es la primera: la del dueño del celular.
    if (!hayAlguienQueVolvio(almacen, sala)) almacen.setItem(claveDelQueVolvio(sala), deAntes ?? "");
  } catch {
    /* sin almacenamiento no hay nada que recordar */
  }
}

/** Quien volvió se va de este celular: queda la llave que tenía, o ninguna. */
export function sacarLaDeQuienVolvio(almacen: Almacen, sala: string): void {
  try {
    if (!hayAlguienQueVolvio(almacen, sala)) return;
    ponerLaLlave(almacen, sala, almacen.getItem(claveDelQueVolvio(sala)) || null);
    almacen.setItem(claveDelQueVolvio(sala), NADIE);
  } catch {
    /* sin almacenamiento no había nada guardado */
  }
}

const claveDeLasSueltas = (sala: string): string => `tinkazo.sueltas.${sala}`;

/** Alguien dijo No soy yo en este celular: su llave ya no se usa, y la sala se tiene que enterar apenas haya conexión (`avisarLasSueltas`). */
export function soltarLaLlave(almacen: Almacen, sala: string, llave: string): void {
  try {
    almacen.setItem(claveDeLasSueltas(sala), `${almacen.getItem(claveDeLasSueltas(sala)) ?? ""}${llave} `);
  } catch {
    /* sin almacenamiento no había nada guardado */
  }
}

/** Le dice a la sala qué llaves se soltaron. Si una no llega, esa y las que siguen quedan para la próxima: hay quien espera esta respuesta. */
export async function avisarLasSueltas(almacen: Almacen, sala: string, avisar: (llave: string) => Promise<boolean>): Promise<void> {
  try {
    const clave = claveDeLasSueltas(sala);
    for (const llave of (almacen.getItem(clave) ?? "").split(" ")) {
      if (!llave) continue;
      if (!(await avisar(llave))) return;
      almacen.setItem(clave, (almacen.getItem(clave) ?? "").replace(`${llave} `, ""));
    }
  } catch {
    /* la próxima vez */
  }
}

/** Si la cuenta de quien volvió quedó abierta en este navegador. */
export function quedaSuCuenta(almacen: Almacen, sala: string): boolean {
  try {
    return almacen.getItem(claveDeSuCuenta(sala)) === "1";
  } catch {
    return false;
  }
}

/** Cierra la cuenta que dejó abierta quien volvió. Sin conexión puede no haber bajado cómo: queda anotado, y lo hace la página la próxima vez. */
export async function cerrarSuCuenta(almacen: Almacen, sala: string): Promise<void> {
  if (!quedaSuCuenta(almacen, sala)) return;
  try {
    (await import("./cerrar-cuenta-prestada")).cerrarLaCuentaDeEsteNavegador();
    almacen.setItem(claveDeSuCuenta(sala), "");
  } catch {
    /* la próxima vez */
  }
}
