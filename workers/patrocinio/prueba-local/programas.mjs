/**
 * Los programas que levanta el corredor (`probar.mjs` de hoy y `probar-llave.mjs`), cada uno:
 *  - con el entorno en lista blanca (más lo que se le pase): nunca los secretos de quien corre la prueba;
 *  - con la política de salidas cargada antes que él (`precarga-red.mjs`, por `--import`): la red de prueba, el portero de esta
 *    corrida (su origen va en `PRUEBA_PORTERO_LOCAL`) y drand, sin seguir redirecciones;
 *  - con lo que escribe pasado línea por línea por el redactor de la corrida, que conoce sus secretos sin pasárselos;
 *  - con un tope de tiempo: pasado el tope se lo corta y cuenta como fallado (124);
 *  - sin esperar para siempre lo que dejó en los caños: si al salir algo que él abrió sigue con su salida abierta, se le da
 *    una gracia corta (`GRACIA_MS`), después se cierran los caños de este lado (sin perder la última línea) y se avisa: ese
 *    algo quedó vivo, el programa queda anotado en `colgados` y el corredor no da la corrida por limpia;
 *  - anotado mientras vive, para que el corredor lo corte si a él lo cortan (`cortarTodos`).
 * Se corta siempre por su manejador (`hijo.kill`), nunca por un número que pudo quedar libre. Se prueba en `programas.test.mjs`.
 */
import { spawn } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { DEL_SISTEMA } from "../../../scripts/lib/wrangler-local.mjs";

const AQUI = dirname(fileURLToPath(import.meta.url));

/** El tope de un programa: la prueba de la llave tarda unos minutos, y una que se cuelga no deja la corrida esperando. */
export const TOPE_PROGRAMA_MS = 15 * 60_000;
/** El código con que termina un programa cortado por el tope. */
export const CODIGO_TOPE = 124;
/** Cuánto se espera, después de que el programa salió, que se cierren sus caños. */
export const GRACIA_MS = 2_000;

/**
 * Lee un flujo de texto línea por línea y pasa cada una a `linea`. `vaciar()` pasa lo que quedó sin salto de línea: se llama al
 * terminar el flujo y antes de cerrarlo a la fuerza, así la última línea nunca se pierde.
 */
function porLineas(flujo, linea) {
  let resto = "";
  flujo.setEncoding("utf8");
  flujo.on("data", (t) => {
    resto += t;
    let i;
    while ((i = resto.indexOf("\n")) >= 0) {
      linea(resto.slice(0, i).replace(/\r$/, ""));
      resto = resto.slice(i + 1);
    }
  });
  const vaciar = () => {
    if (resto) linea(resto.replace(/\r$/, ""));
    resto = "";
  };
  const cerrado = new Promise((r) => {
    flujo.once("end", () => {
      vaciar();
      r();
    });
    flujo.once("close", r);
  });
  return { cerrado, vaciar };
}

export function crearProgramas({ redactor, entorno = process.env, salida = process.stdout, errores = process.stderr }) {
  const vivos = new Set();
  const colgados = [];
  return {
    /** Cuántos programas siguen vivos. */
    get vivos() {
      return vivos.size;
    },
    /** Los programas que al salir dejaron algo vivo con su salida abierta (que no se pudo cortar desde acá). */
    get colgados() {
      return [...colgados];
    },
    /** Corta a todos los que siguen vivos, por su manejador. */
    cortarTodos() {
      for (const hijo of vivos) {
        try {
          hijo.kill("SIGKILL");
        } catch {
          /* ya había terminado */
        }
      }
    },
    /**
     * Corre `guion` con `argumentos` y devuelve su código de salida. `portero` es la dirección del portero local de la corrida
     * (la única de la máquina que puede alcanzar) y `extra`, variables de más para su entorno.
     */
    correr(guion, argumentos = [], { extra = {}, portero = null, topeMs = TOPE_PROGRAMA_MS, graciaMs = GRACIA_MS } = {}) {
      const env = {};
      for (const k of DEL_SISTEMA) if (typeof entorno[k] === "string") env[k] = entorno[k];
      if (portero) env.PRUEBA_PORTERO_LOCAL = portero;
      Object.assign(env, extra);
      const precarga = `--import=${pathToFileURL(join(AQUI, "precarga-red.mjs")).href}`;
      return new Promise((listo) => {
        const hijo = spawn(process.execPath, [precarga, guion, ...argumentos], { stdio: ["ignore", "pipe", "pipe"], env, windowsHide: true });
        vivos.add(hijo);
        let vencido = false;
        const reloj = setTimeout(() => {
          vencido = true;
          errores.write(`${redactor.texto(`se cortó ${guion}: pasó su tope de ${Math.round(topeMs / 1000)} s`)}\n`);
          try {
            hijo.kill("SIGKILL");
          } catch {
            /* ya había terminado */
          }
        }, topeMs);
        const flujos = [hijo.stdout, hijo.stderr].map((flujo, i) => {
          const destino = i === 0 ? salida : errores;
          return porLineas(flujo, (l) => destino.write(`${redactor.texto(l)}\n`));
        });
        let listoYa = false;
        const fin = (codigo) => {
          if (listoYa) return;
          listoYa = true;
          clearTimeout(reloj);
          vivos.delete(hijo);
          listo(vencido ? CODIGO_TOPE : codigo);
        };
        hijo.once("error", () => fin(1));
        hijo.once("exit", (c) => {
          const codigo = c ?? 1;
          // Lo que queda en los caños llega enseguida; si algo que él abrió los mantiene abiertos, no se espera más que la gracia.
          const gracia = setTimeout(() => {
            for (const f of flujos) f.vaciar();
            for (const flujo of [hijo.stdout, hijo.stderr]) flujo?.destroy();
            colgados.push(guion);
            errores.write(`${redactor.texto(`${guion} salió, pero algo que abrió siguió vivo con su salida abierta: quedó vivo, sin cortar desde acá`)}\n`);
            fin(codigo);
          }, graciaMs);
          Promise.all(flujos.map((f) => f.cerrado)).then(() => {
            clearTimeout(gracia);
            fin(codigo);
          });
        });
      });
    },
  };
}
