#!/usr/bin/env node
/**
 * Comprueba contra Polygon que la cuenta para pagar (`src/cuenta-para-pagar/`) sigue siendo como la calcula el código. Solo lee: no manda nada, no
 * abre ninguna cuenta y no usa ninguna llave de Tinkazo. Las huellas se inventan y se olvidan al terminar.
 *
 *   node scripts/comprobar-cuenta-para-pagar.mjs
 *
 * En cada servidor mira cuatro cosas: que el código de la fábrica es el de siempre, que su cuenta para dos huellas es la que calculamos acá, que una
 * firma de cada una de esas huellas vale aunque la cuenta todavía no exista, y que la de una huella ajena no. Sale con 0 si dos servidores o más
 * contestaron y todo coincide, con 1 si algo no coincide, y con 2 si no contestaron dos. Se corre a mano antes de prender la venta con QR
 * (docs/operacion.md, El pack con el QR del banco). No va en la revisión automática: depende de servidores ajenos.
 */
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { crearAutenticador } from "./lib/autenticador-de-programa.mjs";

/** El resumen del código de la fábrica en la red, mirado el 1 de enero de 2027. Ese código no se puede cambiar. */
export const CODIGO_DE_LA_FABRICA = "0xb60a629aa7c6af9b550871fd21b67ab84638156683cec68491049cb5d235ed2f";
const SITIO = { rpId: "tinkazo.app", origen: "https://tinkazo.app" };

/** Los módulos del repositorio que se ponen a prueba. */
async function cargar() {
  const { runnerImport } = await import("vite");
  const root = join(dirname(fileURLToPath(import.meta.url)), "..");
  const uno = async (ruta) => (await runnerImport(join(root, ruta), { root, configFile: false, logLevel: "error" })).module;
  return Object.assign({}, ...(await Promise.all(["abi", "autorizacion", "direccion", "red"].map((n) => uno(`src/cuenta-para-pagar/${n}.ts`)))), await uno("workers/patrocinio/src/qr-pack/varias.ts"), await uno("workers/puente/src/redes.ts"));
}

/**
 * Mira todo en todos los servidores. `m`: los módulos. `pedir`: un `fetch`. Devuelve una fila por servidor, con `no-contesta` o con lo que salió mal.
 */
export async function comprobar(m, { pedir = fetch, codigo = CODIGO_DE_LA_FABRICA, servidores = m.ORIGENES.polygon.rpc } = {}) {
  const huellas = [0, 1, 2].map(() => {
    const a = crearAutenticador(SITIO);
    return { a, dueno: m.duenoDe(Buffer.from(a.registrar({ desafio: new Uint8Array(32) }).publicKey, "base64url")) };
  });
  const duenos = huellas.slice(0, 2).map((h) => h.dueno);
  const cuenta = m.cuentaDe(duenos);
  const pago = { cuenta, destino: m.CAJA, monto: 1_000_000, numero: m.aHex(m.resumen("comprobar")), hasta: Math.floor(Date.now() / 1_000) + 86_400 };
  const que = m.resumenDelPago(pago);
  const firma = (i, lugar) => {
    const f = huellas[i].a.firmar({ desafio: m.desafioPara(cuenta, que) });
    return m.sobre({ authenticatorData: Buffer.from(f.authenticatorData, "base64url"), clientDataJSON: Buffer.from(f.clientDataJSON, "base64url"), firma: Uint8Array.from(f.firma64) }, lugar);
  };
  const vale = (i, lugar) => ({ a: cuenta, datos: m.llamadaDeVale(que, firma(i, lugar)) });
  const llamadas = [{ a: m.FABRICA, datos: m.resumen("initCodeHash()").slice(0, 4) }, { a: m.FABRICA, datos: m.llamadaDeAbrir(duenos) }, vale(0, 0), vale(1, 1), vale(2, 0), vale(0, 1)];

  const preguntar = async (url, metodo, parametros) => {
    const r = await pedir(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: metodo, params: parametros }), signal: AbortSignal.timeout(20_000) });
    return (await r.json()).result;
  };
  const filas = await Promise.all(
    servidores.map(async (url) => {
      const fila = { servidor: new URL(url).host, mal: [] };
      try {
        const [red, suCodigo, junta] = await Promise.all([
          preguntar(url, "eth_chainId", []),
          preguntar(url, "eth_getCode", [m.FABRICA, "latest"]),
          preguntar(url, "eth_call", [{ to: m.VARIAS, data: m.aHex(m.juntas(llamadas)) }, "latest"]),
        ]);
        const r = m.leerJuntas(junta, llamadas.length);
        if (typeof red !== "string" || typeof suCodigo !== "string" || !r) return { ...fila, mal: ["no-contesta"] };
        const dijo = (i) => (r[i].bien ? m.aHex(r[i].datos) : "0x");
        const acepta = (i) => dijo(i).startsWith(`0x${m.LLAMADAS.vale}`);
        const mirar = (bien, palabra) => void (bien || fila.mal.push(palabra));
        mirar(Number(red) === m.RED, "red");
        mirar(m.aHex(m.resumen(m.deHex(suCodigo))) === codigo, "codigo-de-la-fabrica");
        mirar(dijo(0) === m.INICIO, "inicio-de-la-cuenta");
        mirar(r[1].bien && `0x${dijo(1).slice(-40)}` === cuenta, "direccion");
        mirar(acepta(2), "primera-huella");
        mirar(acepta(3), "segunda-huella");
        mirar(!acepta(4), "acepta-una-ajena");
        mirar(!acepta(5), "acepta-en-otro-lugar");
        return fila;
      } catch {
        return { ...fila, mal: ["no-contesta"] };
      }
    }),
  );
  const contestaron = filas.filter((f) => !f.mal.includes("no-contesta"));
  return { filas, salida: contestaron.some((f) => f.mal.length) ? 1 : contestaron.length >= 2 ? 0 : 2 };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { filas, salida } = await comprobar(await cargar());
  for (const f of filas) console.log(`${f.mal.length ? "MAL" : "ok "} ${f.servidor}${f.mal.length ? `: ${f.mal.join(", ")}` : ""}`);
  console.log(["La cuenta para pagar es como la calcula el código.", "Algo no coincide: la venta con QR no se prende.", "No contestaron dos servidores. Probá de nuevo."][salida]);
  process.exitCode = salida;
}
