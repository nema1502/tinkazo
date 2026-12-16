import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { PassThrough } from "node:stream";
import { fileURLToPath, pathToFileURL } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { crearApagado, crearCorte, esperarParada } from "./parada.mjs";

const AQUI = dirname(fileURLToPath(import.meta.url));
const MODULO = pathToFileURL(join(AQUI, "parada.mjs")).href;
const carpetas = [];
const vivos = [];
const temporal = () => {
  const c = mkdtempSync(join(tmpdir(), "parada-"));
  carpetas.push(c);
  return c;
};
/** Un hijo directo: terminó si ya tiene su código de salida. */
const hijoDirecto = (h) => ({ pid: h.pid, termino: () => h.exitCode !== null || h.signalCode !== null });
afterEach(() => {
  // Un proceso de la prueba que quedó esperando se apaga por su número, solo si no terminó (un número de un proceso que ya
  // terminó puede ser de otro).
  while (vivos.length) {
    const v = vivos.pop();
    if (v.termino()) continue;
    try {
      process.kill(v.pid);
    } catch {
      /* ya había terminado */
    }
  }
  while (carpetas.length) rmSync(carpetas.pop(), { recursive: true, force: true });
});
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));
async function esperarArchivo(ruta, ms = 15_000) {
  const hasta = Date.now() + ms;
  while (!existsSync(ruta)) {
    if (Date.now() > hasta) throw new Error(`no apareció ${ruta}`);
    await dormir(50);
  }
}

/** Un proceso que espera la parada como el corredor y deja en su carpeta si su entrada es un caño y por qué paró. */
const QUE_ESPERA = `
import { renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
const [modulo, carpeta] = process.argv.slice(2);
const { entradaEsUnCano, esperarParada } = await import(modulo);
const cano = entradaEsUnCano();
const { promesa } = esperarParada({ archivo: join(carpeta, "parar"), cadaMs: 50 });
writeFileSync(join(carpeta, "listo.tmp"), String(process.pid));
renameSync(join(carpeta, "listo.tmp"), join(carpeta, "listo"));
const motivo = await promesa;
writeFileSync(join(carpeta, "resultado.json"), JSON.stringify({ cano, motivo }));
process.exit(0);
`;

/**
 * Quien lo levanta con la entrada en un caño y se queda arriba hasta que lo cierran de golpe. Lo levanta separado
 * (`detached`), como otro programa que no es Node: Node en Windows cierra con él a los hijos que levantó sin separar, y
 * entonces no queda nadie que mirar.
 */
const QUIEN_LO_LEVANTA = `
import { spawn } from "node:child_process";
const [guion, modulo, carpeta] = process.argv.slice(2);
spawn(process.execPath, [guion, modulo, carpeta], { stdio: ["pipe", "ignore", "ignore"], windowsHide: true, detached: true });
setInterval(() => {}, 1000);
`;

function preparar() {
  const c = temporal();
  const guion = join(c, "que-espera.mjs");
  writeFileSync(guion, QUE_ESPERA);
  return { c, guion };
}
const resultado = (c) => JSON.parse(readFileSync(join(c, "resultado.json"), "utf8"));

describe("la parada del portero de --servir", () => {
  it("se cumple cuando se cierra la entrada", async () => {
    const entrada = new PassThrough();
    const { promesa } = esperarParada({ entrada, vigilarEntrada: true });
    entrada.end();
    expect(await promesa).toBe("se cerró la entrada");
  });

  it("se cumple cuando aparece el archivo de parada, y lo borra", async () => {
    const archivo = join(temporal(), "parar");
    const { promesa } = esperarParada({ archivo, vigilarEntrada: false, cadaMs: 20 });
    writeFileSync(archivo, "");
    expect(await promesa).toBe("apareció el archivo de parada");
    expect(existsSync(archivo)).toBe(false);
  });

  it("se cumple una sola vez, con lo primero que pasó", async () => {
    const entrada = new PassThrough();
    const p = esperarParada({ entrada, vigilarEntrada: true });
    p.pedir("SIGINT");
    entrada.end();
    p.pedir("SIGTERM");
    expect(await p.promesa).toBe("SIGINT");
  });

  it("un proceso de verdad con la entrada en un caño para cuando quien lo levantó la cierra", async () => {
    const { c, guion } = preparar();
    const hijo = spawn(process.execPath, [guion, MODULO, c], { stdio: ["pipe", "ignore", "ignore"], windowsHide: true });
    vivos.push(hijoDirecto(hijo));
    await esperarArchivo(join(c, "listo"));
    hijo.stdin.end();
    await esperarArchivo(join(c, "resultado.json"));
    expect(resultado(c)).toEqual({ cano: true, motivo: "se cerró la entrada" });
  });

  it("y también cuando quien lo levantó se cierra de golpe, sin avisarle nada", async () => {
    const { c, guion } = preparar();
    const levanta = join(c, "quien-lo-levanta.mjs");
    writeFileSync(levanta, QUIEN_LO_LEVANTA);
    const padre = spawn(process.execPath, [levanta, guion, MODULO, c], { stdio: "ignore", windowsHide: true });
    vivos.push(hijoDirecto(padre));
    await esperarArchivo(join(c, "listo"));
    // El que espera escribe su resultado justo antes de salir: con el resultado escrito, terminó.
    const nieto = Number(readFileSync(join(c, "listo"), "utf8"));
    expect(Number.isInteger(nieto) && nieto > 0).toBe(true);
    vivos.push({ pid: nieto, termino: () => existsSync(join(c, "resultado.json")) });
    // En Windows esto termina el proceso sin que corra nada suyo: no hay señal que atender.
    padre.kill();
    await esperarArchivo(join(c, "resultado.json"));
    expect(resultado(c)).toEqual({ cano: true, motivo: "se cerró la entrada" });
  });

  it("con la entrada en el dispositivo nulo no la mira (se cerraría enseguida) y para con el archivo", async () => {
    const { c, guion } = preparar();
    const hijo = spawn(process.execPath, [guion, MODULO, c], { stdio: ["ignore", "ignore", "ignore"], windowsHide: true });
    vivos.push(hijoDirecto(hijo));
    await esperarArchivo(join(c, "listo"));
    await dormir(800);
    expect(existsSync(join(c, "resultado.json"))).toBe(false);
    writeFileSync(join(c, "parar"), "");
    await esperarArchivo(join(c, "resultado.json"));
    expect(resultado(c)).toEqual({ cano: false, motivo: "apareció el archivo de parada" });
    expect(existsSync(join(c, "parar"))).toBe(false);
  });
});

describe("la parada no tumba al corredor y un segundo corte siempre sale", () => {
  it("si el archivo de parada no se puede borrar (EBUSY), la parada se pide igual y el reloj no lanza", async () => {
    const c = temporal();
    const archivo = join(c, "parar");
    writeFileSync(archivo, "");
    const intentos = [];
    const { promesa } = esperarParada({
      archivo,
      vigilarEntrada: false,
      cadaMs: 20,
      borrar: (a) => {
        intentos.push(a);
        throw Object.assign(new Error("EBUSY: resource busy or locked"), { code: "EBUSY" });
      },
    });
    await expect(promesa).resolves.toBe("apareció el archivo de parada");
    expect(intentos).toEqual([archivo]);
    // El reloj se soltó: no vuelve a intentar borrarlo ni a lanzar.
    await dormir(100);
    expect(intentos).toHaveLength(1);
  });

  it("el primer corte pide la parada pendiente; el segundo apaga y sale, una sola vez", async () => {
    const salidas = [];
    const corte = crearCorte(async (senal) => salidas.push(senal));
    const parada = esperarParada({ vigilarEntrada: false });
    corte.conParada(parada);
    await corte.alCortar("SIGINT");
    await expect(parada.promesa).resolves.toBe("SIGINT");
    expect(salidas).toEqual([]);
    await corte.alCortar("SIGINT");
    await corte.alCortar("SIGTERM");
    expect(salidas).toEqual(["SIGINT"]);
  });

  it("con la parada ya cumplida por otro motivo (mientras se miran las salidas), un corte apaga y sale", async () => {
    const salidas = [];
    const corte = crearCorte(async (senal) => salidas.push(senal));
    const parada = esperarParada({ vigilarEntrada: false });
    corte.conParada(parada);
    parada.pedir("apareció el archivo de parada");
    await parada.promesa;
    await corte.alCortar("SIGINT");
    expect(salidas).toEqual(["SIGINT"]);
  });

  it("sin parada, el primer corte apaga y sale", async () => {
    const salidas = [];
    const corte = crearCorte(async (senal) => salidas.push(senal));
    await corte.alCortar("SIGTERM");
    expect(salidas).toEqual(["SIGTERM"]);
  });
});

describe("el apagado del portero, uno a la vez y desde que nace", () => {
  it("un segundo pedido mientras se apaga espera el mismo apagado, y lo apaga una sola vez", async () => {
    let soltar;
    const llamadas = [];
    const apagado = crearApagado((p) => {
      llamadas.push(p.pid);
      return new Promise((r) => (soltar = r));
    });
    apagado.registrar({ pid: 7 });
    const primero = apagado.apagar();
    const segundo = apagado.apagar();
    expect(segundo).toBe(primero);
    let listo = false;
    segundo.then(() => (listo = true));
    await dormir(50);
    // El segundo no se cumple antes de que el apagado termine.
    expect(listo).toBe(false);
    soltar();
    await primero;
    expect(listo).toBe(true);
    expect(llamadas).toEqual([7]);
  });

  it("sin nada anotado se cumple enseguida, y lo anotado después se apaga en otro pedido", async () => {
    const llamadas = [];
    const apagado = crearApagado(async (p) => llamadas.push(p.pid));
    await apagado.apagar();
    apagado.registrar({ pid: 1 });
    await apagado.apagar();
    await apagado.apagar();
    apagado.registrar({ pid: 2 });
    await apagado.apagar();
    expect(llamadas).toEqual([1, 2]);
  });

  it("si el apagado falla, los dos pedidos ven el error", async () => {
    const apagado = crearApagado(async () => {
      throw new Error("no terminó");
    });
    apagado.registrar({ pid: 3 });
    const a = apagado.apagar();
    const b = apagado.apagar();
    await expect(a).rejects.toThrow(/no terminó/);
    await expect(b).rejects.toThrow(/no terminó/);
  });
});

describe("un apagado que falla se puede reintentar, y los cortes de más esperan la misma salida", () => {
  it("si apagarUno falla, lo anotado sigue anotado y el próximo apagar lo vuelve a intentar", async () => {
    const intentos = [];
    let fallar = true;
    const apagado = crearApagado(async (p) => {
      intentos.push(p.pid);
      if (fallar) throw new Error("el almacén sigue tomado");
    });
    apagado.registrar({ pid: 9 });
    await expect(apagado.apagar()).rejects.toThrow(/sigue tomado/);
    fallar = false;
    await apagado.apagar();
    // Ya apagado de verdad: no se intenta otra vez.
    await apagado.apagar();
    expect(intentos).toEqual([9, 9]);
  });

  it("lo anotado mientras se apagaba otro queda anotado", async () => {
    let soltar;
    const intentos = [];
    const apagado = crearApagado((p) => {
      intentos.push(p.pid);
      return p.pid === 1 ? new Promise((r) => (soltar = r)) : Promise.resolve();
    });
    apagado.registrar({ pid: 1 });
    const primero = apagado.apagar();
    await dormir(10);
    apagado.registrar({ pid: 2 });
    soltar();
    await primero;
    await apagado.apagar();
    expect(intentos).toEqual([1, 2]);
  });

  it("un corte más mientras se sale devuelve la misma salida, y no sale dos veces", async () => {
    let soltar;
    let salidas = 0;
    const corte = crearCorte(() => {
      salidas++;
      return new Promise((r) => (soltar = r));
    });
    const a = corte.alCortar("SIGINT");
    const b = corte.alCortar("SIGINT");
    expect(b).toBe(a);
    await dormir(10);
    soltar();
    await a;
    expect(salidas).toBe(1);
  });
});
