/**
 * Corre una orden y devuelve lo que escribió, para los guiones del contrato. Sin efectos al importarse.
 */
import { spawn } from "node:child_process";

/** Lo único de la herramienta de Stellar que se conserva de la consola: dónde guarda sus identidades. */
const SE_CONSERVAN = new Set(["STELLAR_CONFIG_HOME", "STELLAR_DATA_HOME"]);

/**
 * El entorno sin las variables de la herramienta de Stellar. Una `STELLAR_SEND`, una `STELLAR_RPC_URL` o una comisión que
 * quedaron de otra cosa cambiarían en silencio lo que se manda: todo va escrito en la orden.
 */
export const entornoLimpio = (env) =>
  Object.fromEntries(Object.entries(env).filter(([k]) => SE_CONSERVAN.has(k.toUpperCase()) || !/^(STELLAR|SOROBAN)_/i.test(k)));

/**
 * `correr(orden, args, { aLaVista })`: devuelve `{ codigo, salida, error }`, con `codigo` null si el programa no está. Con
 * `aLaVista` lo que la orden cuenta y sus errores salen a la pantalla mientras corre.
 */
export const hacerCorrer =
  (env) =>
  (orden, args, { aLaVista = false } = {}) =>
    new Promise((listo) => {
      let salida = "";
      let error = "";
      const hijo = spawn(orden, args, { env: entornoLimpio(env), stdio: ["inherit", "pipe", aLaVista ? "inherit" : "pipe"] });
      hijo.stdout.on("data", (d) => (salida += d));
      hijo.stderr?.on("data", (d) => (error += d));
      hijo.on("error", (e) => listo({ codigo: null, salida: "", error: String(e) }));
      hijo.on("close", (codigo) => listo({ codigo: codigo ?? 1, salida, error }));
    });
