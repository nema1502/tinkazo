/**
 * Si este navegador tiene una sesión del ingreso propio (#557) que la herramienta tomaría, sin bajar nada: la cabecera de las páginas
 * de lectura (`src/pagina.ts`) dice Mi cuenta en vez de Entrar, como con la sesión guardada del proveedor. Solo mira: lo que vale lo
 * dice la herramienta al abrirse, que la retoma o la olvida. Nunca lanza.
 *
 * Mira lo mismo que la herramienta, para no decir adentro de más: la forma de la sesión campo por campo (`esSesionPropia` de
 * `sesion-propia.ts`), el mismo margen antes de vencer y, con la bandera en piloto, la marca del piloto vigente en este navegador.
 *
 * Vive fuera de `src/ingreso/` a propósito: las páginas de lectura no pueden alcanzar ese módulo (`vite.config.ts`). Las claves,
 * la forma, el margen y la vida del piloto son los de `sesion-propia.ts` y `bandera.ts`, y su prueba las ata.
 */
export function hayIngresoPropioGuardado(red: string, ahora = Date.now()): boolean {
  try {
    if (!pilotoVigente(ahora)) return false;
    const o: unknown = JSON.parse(localStorage.getItem(`tinkazo.ingreso.sesion.${red}`) ?? "null");
    return tieneLaForma(o) && o.vence - 60_000 > ahora;
  } catch {
    return false;
  }
}

/** Si la sesión guardada la abrió la huella (#557): es propia y no trae el correo, que solo da Google. Nunca lanza. */
export function laAbrioLaHuella(red: string): boolean {
  try {
    return hayIngresoPropioGuardado(red) && (JSON.parse(localStorage.getItem(`tinkazo.ingreso.sesion.${red}`) ?? "null") as { correo: string }).correo === "";
  } catch {
    return false;
  }
}

/**
 * Si en esta página el ingreso propio está a la vista en `red`: la red de la llave, con la bandera en 1 o en piloto con su marca.
 * Ahí la herramienta no entra con la sesión de Google del proveedor que haya quedado en el navegador, y la cabecera tampoco la cuenta.
 */
export function ingresoPropioEnLaPagina(red: string, ahora = Date.now()): boolean {
  try {
    return redDeLaLlaveAca() === red && pilotoVigente(ahora);
  } catch {
    return false;
  }
}

/**
 * La red de la llave de este armado, como `redDeLaLlave` de `src/llave/bandera.ts`: copiada porque las páginas de lectura no alcanzan
 * `src/llave/` (`aislamiento.test.ts`). Su prueba las ata.
 */
function redDeLaLlaveAca(): "mainnet" | "testnet" | null {
  const v = import.meta.env.VITE_LLAVE;
  return v === "1" ? "mainnet" : v === "prueba" ? "testnet" : null;
}

/** Con la bandera en piloto, la marca del piloto vigente en este navegador. Si no, sí: quien llama ya miró la bandera. */
function pilotoVigente(ahora: number): boolean {
  if (import.meta.env.VITE_INGRESO_PROPIO !== "piloto") return true;
  const marca = localStorage.getItem("tinkazo.ingreso.piloto");
  const desde = marca !== null && /^\d{1,15}$/.test(marca) ? Number(marca) : Number.NaN;
  return desde <= ahora && ahora - desde < 30 * 24 * 60 * 60 * 1000;
}

/** La forma de una sesión propia, la misma que pide la herramienta (`esSesionPropia` de `sesion-propia.ts`). */
function tieneLaForma(x: unknown): x is { vence: number } {
  if (typeof x !== "object" || x === null || Array.isArray(x)) return false;
  const o = x as Record<string, unknown>;
  const instante = (v: unknown): boolean => typeof v === "number" && Number.isSafeInteger(v) && v > 0;
  const texto = (v: unknown, tope: number): boolean => typeof v === "string" && v.length <= tope;
  return (
    typeof o.sesion === "string" &&
    /^tk1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(o.sesion) &&
    o.sesion.length <= 2048 &&
    instante(o.vence) &&
    typeof o.sujeto === "string" &&
    /^[0-9a-f]{64}$/.test(o.sujeto) &&
    instante(o.google) &&
    (instante(o.acepto) || ((import.meta.env.VITE_HUELLA_ENTRA === "1" || import.meta.env.VITE_HUELLA_ENTRA === "piloto") && o.acepto === 0)) &&
    texto(o.nombre, 200) &&
    texto(o.foto, 2048) &&
    texto(o.correo, 320) &&
    (o.foto === "" || /^https:\/\//.test(o.foto as string))
  );
}
