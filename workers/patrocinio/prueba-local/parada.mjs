/**
 * Cómo se apaga el portero de `correr.mjs --servir` sin depender de una señal. En Windows, cerrar un proceso desde otro
 * (`hijo.kill()`, `taskkill`) no le avisa nada: lo termina de golpe, sin que corra nada suyo, así que no mira las salidas
 * ni limpia. Wrangler se va con él (Node en Windows cierra con un proceso a los hijos que levantó sin separar) y el
 * `.dev.vars` ya no está (se borra apenas wrangler arranca), pero las salidas quedan sin mirar. Por eso el corredor se
 * apaga solo (mira las salidas, apaga wrangler y borra lo de la corrida) cuando:
 *  - se cierra su entrada estándar, si es un caño: quien lo levantó la cierra (`hijo.stdin.end()`), o termina sin cerrarla
 *    y el sistema la cierra por él (si quien lo levantó es Node y no lo separó, el corredor se va con él);
 *  - aparece el archivo de parada, que se borra al verlo (si no se puede borrar, porque quien lo creó lo tiene abierto o un
 *    antivirus lo está mirando, la parada se pide igual y el corredor lo vuelve a intentar al limpiar);
 *  - alguien llama a `pedir` (el corredor lo hace con Ctrl+C y SIGTERM, donde existen).
 * Una entrada que es la terminal, un archivo o el dispositivo nulo no se mira: se cerraría enseguida, o nunca.
 *
 * `crearCorte` es el manejo de Ctrl+C del corredor: el primer corte con una parada pendiente la pide, y el apagado sigue su
 * camino (mira las salidas); un segundo corte, o uno cuando ya no hay parada pendiente, apaga y sale ahí mismo.
 */
import { existsSync, fstatSync, rmSync } from "node:fs";

/** Si la entrada estándar es un caño (o un enchufe): la única que se cierra cuando quien la abrió la suelta o termina. */
export function entradaEsUnCano(entrada = process.stdin) {
  if (entrada?.isTTY) return false;
  try {
    const st = fstatSync(typeof entrada?.fd === "number" ? entrada.fd : 0);
    return !st.isCharacterDevice() && !st.isFile() && !st.isDirectory();
  } catch {
    return false;
  }
}

/**
 * Espera la orden de apagar. Devuelve `{ promesa, pedir }`: la promesa se cumple una sola vez, con el motivo, por lo primero
 * que pase de lo de arriba, y `pedir(motivo)` la cumple a mano (después de cumplida no hace nada).
 */
export function esperarParada({ archivo = null, entrada = process.stdin, vigilarEntrada = entradaEsUnCano(entrada), cadaMs = 300, borrar = (a) => rmSync(a, { force: true }) } = {}) {
  let pedir;
  const promesa = new Promise((listo) => {
    let hecho = false;
    const soltar = [];
    pedir = (motivo) => {
      if (hecho) return;
      hecho = true;
      for (const s of soltar) s();
      listo(motivo);
    };
    if (archivo) {
      const reloj = setInterval(() => {
        if (!existsSync(archivo)) return;
        // Un error al borrarlo (EBUSY, EPERM) no puede tumbar el proceso desde el reloj: la parada se pide igual.
        try {
          borrar(archivo);
        } catch {
          /* lo vuelve a intentar la limpieza del corredor */
        }
        pedir("apareció el archivo de parada");
      }, cadaMs);
      soltar.push(() => clearInterval(reloj));
    }
    if (vigilarEntrada) {
      // Los avisos quedan puestos después de cumplida (no hacen nada): un error tardío de la entrada no tumba el apagado.
      const fin = () => pedir("se cerró la entrada");
      for (const ev of ["end", "close", "error"]) entrada.on(ev, fin);
      // Lo que llegue por la entrada se descarta: solo importa que se cierre.
      entrada.resume();
      soltar.push(() => entrada.pause());
    }
  });
  return { promesa, pedir };
}

/**
 * El manejo de un corte (Ctrl+C o SIGTERM) del corredor. `apagarYSalir(senal)` apaga, limpia y sale. Con `conParada(parada)`,
 * mientras esa parada está pendiente el primer corte la pide (y el apagado sigue su camino, mirando las salidas); cualquier
 * corte después, o sin parada pendiente, llama a `apagarYSalir` una sola vez, y los que lleguen mientras tanto devuelven esa
 * misma salida. Así un segundo Ctrl+C siempre sale, aunque la revisión de las salidas se haya quedado esperando.
 */
export function crearCorte(apagarYSalir) {
  let pedir = null;
  let saliendo = null;
  return {
    conParada(parada) {
      pedir = parada.pedir;
      parada.promesa.then(() => {
        if (pedir === parada.pedir) pedir = null;
      });
    },
    alCortar(senal) {
      if (pedir) {
        const p = pedir;
        pedir = null;
        return Promise.resolve(p(senal));
      }
      // Un corte más mientras se sale espera esa misma salida.
      saliendo ??= Promise.resolve().then(() => apagarYSalir(senal));
      return saliendo;
    },
  };
}

/**
 * El apagado del portero de una corrida, uno a la vez. `registrar(proceso)` anota lo que hay que apagar, desde que nace (un
 * corte en pleno arranque también lo apaga). `apagar()` lo apaga con `apagarUno(proceso)` y devuelve la promesa; si ya hay un
 * apagado en curso devuelve esa misma, así un segundo Ctrl+C espera el mismo apagado (con su tope y su corte forzado) en lugar
 * de salir sin esperar. Lo anotado se suelta solo cuando el apagado salió bien: si falló, sigue anotado y el próximo
 * `apagar()` lo vuelve a intentar. Sin nada anotado, se cumple enseguida.
 */
export function crearApagado(apagarUno) {
  let anotado = null;
  let enCurso = null;
  return {
    registrar(proceso) {
      anotado = proceso;
    },
    apagar() {
      if (enCurso) return enCurso;
      const proceso = anotado;
      if (!proceso) return Promise.resolve();
      enCurso = Promise.resolve()
        .then(() => apagarUno(proceso))
        .then(() => {
          // Apagado de verdad: se suelta, salvo que mientras tanto se haya anotado otro.
          if (anotado === proceso) anotado = null;
        })
        .finally(() => {
          enCurso = null;
        });
      return enCurso;
    },
  };
}
