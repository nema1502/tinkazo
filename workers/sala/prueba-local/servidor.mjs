/**
 * Levanta el Worker de la sala en esta máquina con `wrangler dev` (modo local: nada de la nube, ningún secreto real) y lo
 * apaga por su PID. Lo usan `correr.mjs` y `almacen-viejo.mjs`.
 *
 * Cómo se levanta (qué wrangler, el entorno en lista blanca, nunca en remoto, ningún `.env`) vive en
 * `scripts/lib/wrangler-local.mjs`, que comparte con la corrida local del portero. Acá queda lo propio de la sala: su
 * configuración de prueba, hecha de la de verdad.
 */
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { buscarWrangler, derecha, levantarWrangler, puertoLibre } from "../../../scripts/lib/wrangler-local.mjs";

export const AQUI = dirname(fileURLToPath(import.meta.url));
export const RAIZ = resolve(AQUI, "..", "..", "..");
export const SALA = resolve(AQUI, "..");
export const RPC_FALSO = "https://rpc.prueba.invalid";

export { buscarWrangler, puertoLibre };

/**
 * La configuración de la prueba, hecha de la de verdad: sin la cuenta ni el dominio (nada se publica) ni el registro que guarda
 * Cloudflare, con otro programa principal, el RPC apuntando a uno que no existe (lo imita `entrada.mjs`) y las variables de prueba.
 */
export function configuracionDePrueba({ main, extra = {} }) {
  let toml = readFileSync(join(SALA, "wrangler.toml"), "utf8").replace(/\r\n/g, "\n");
  toml = toml
    .replace(/^account_id = .*\n/m, "")
    .replace(/^routes = .*\n/m, "")
    .replace(/^\[observability(?:\.logs)?\]\n(?:\w+ = .*\n)*/gm, "")
    .replace(/^main = .*\n/m, `main = "${derecha(main)}"\n`)
    .replace(/^RPC_MAINNET = .*\n/m, `RPC_MAINNET = "${RPC_FALSO}"\n`);
  // Una variable que ya está se cambia en su renglón (repetirla no es un toml válido) y una nueva va al final.
  const lineas = toml.split("\n");
  for (const [k, v] of Object.entries(extra)) {
    const suya = lineas.findIndex((l) => l.startsWith(`${k} = `));
    if (suya === -1) lineas.push(`${k} = "${v}"`);
    else lineas[suya] = `${k} = "${v}"`;
  }
  return `${lineas.join("\n")}\n`;
}

/**
 * Levanta el Worker. `main` es el programa (por defecto la entrada de prueba), `persistir` la carpeta del almacén (la misma en
 * dos arranques seguidos deja el almacén del primero), `extra` las variables de prueba. Devuelve la dirección y cómo apagarlo.
 */
export async function levantar({ main, persistir, carpeta, extra = {}, etiqueta = "sala" }) {
  return levantarWrangler({ toml: configuracionDePrueba({ main, extra }), carpeta, persistir, etiqueta, salud: "/AbCd1234" });
}
