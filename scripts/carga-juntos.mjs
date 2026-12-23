#!/usr/bin/env node
/**
 * La carga de la noche en vivo (`src/juntos/`): cientos de celulares leyendo la misma pizarra desde el mismo wifi, sin
 * navegador y contra un servicio local de mentira. No le pide nada a ningún servicio de verdad.
 *
 * Dice dos cosas:
 *
 *  1. cuántos pedidos hace un celular en una hora de evento, con el ritmo de verdad (`src/juntos/ritmo.ts`), que es lo que se
 *     compara con los topes y los precios del servicio;
 *  2. con todos leyendo a la vez, cuánto tarda cada lectura y cuánto tardan en enterarse de que empieza un premio. Se
 *     anuncia 6,5 segundos antes: tienen que llegar todos.
 *
 *   node scripts/carga-juntos.mjs [--celulares 300] [--segundos 60]
 *
 * Mide lo que hace falta de este lado (el ritmo, las conexiones, el reparto en el tiempo), no lo que aguanta el servicio de
 * verdad: eso se mide aparte, con quien lo opera. Sale con 1 si alguno se entera tarde.
 */
import { pausaDeLectura } from "../src/juntos/ritmo.ts";
import { servicioLocal } from "./lib/servicio-enlaces-local.mjs";

const args = process.argv.slice(2);
const opt = (n, d) => {
  const i = args.indexOf(n);
  return i >= 0 && args[i + 1] ? Number(args[i + 1]) : d;
};
const celulares = opt("--celulares", 300);
const segundos = opt("--segundos", 60);
const ANUNCIO_MS = 6_500;

/* ------------------------------------------------------------- una hora de evento, con el ritmo de verdad */

/**
 * En qué va la noche en el minuto a minuto de una hora: 15 minutos esperando, tres sorteos (el primero de tres premios) y las
 * pausas de palabras en el medio. Cada tramo: hasta qué segundo, la fase, si faltan premios y cuándo nace el número.
 */
const HORA = [
  { hasta: 900, fase: "e" },
  { hasta: 945, fase: "s", numero: 945 },
  { hasta: 990, fase: "j" },
  { hasta: 1170, fase: "m", faltan: true },
  { hasta: 1215, fase: "j" },
  { hasta: 1395, fase: "m", faltan: true },
  { hasta: 1440, fase: "j" },
  { hasta: 2100, fase: "e" },
  { hasta: 2145, fase: "s", numero: 2145 },
  { hasta: 2190, fase: "j" },
  { hasta: 2900, fase: "e" },
  { hasta: 2945, fase: "s", numero: 2945 },
  { hasta: 2990, fase: "j" },
  { hasta: 3600, fase: "m" },
];
function enUnaHora() {
  let t = Math.random() * 6_000;
  let n = 1;
  while (t < 3_600_000) {
    const s = t / 1000;
    const i = HORA.findIndex((x) => s < x.hasta);
    const tramo = HORA[i];
    const desde = i > 0 ? HORA[i - 1].hasta : 0;
    t += pausaDeLectura({ fase: tramo.fase, faltan: tramo.faltan === true, sinCambios: (s - desde) * 1000, trasElNumero: tramo.numero ? s - tramo.numero : null, fallas: 0 });
    n++;
  }
  return n;
}
const horas = Array.from({ length: 400 }, enUnaHora).sort((a, b) => a - b);
const media = Math.round(horas.reduce((a, b) => a + b, 0) / horas.length);
console.log(`Una hora de evento con la página a la vista (tres sorteos, cinco premios): ${media} lecturas por celular (entre ${horas[0]} y ${horas.at(-1)}).`);
console.log(`Con ${celulares} celulares: ${(media * celulares).toLocaleString("es")} lecturas en la hora, ${((media * celulares) / 3600).toFixed(0)} por segundo en promedio.`);

/* ------------------------------------------------------------- todos a la vez, de verdad */

const s = await servicioLocal(8797);
const base = { v: 1, u: "/#juntos" };
const alta = await (await fetch(`${s.url}/v1?cambia=1`, { method: "POST", body: JSON.stringify({ ...base, n: 1, relleno: "x".repeat(740) }) })).json();
const url = `${s.url}/v1/${alta.id}`;

let version = alta.version;
let n = 1;
let termino = false;
const anuncios = new Map();
const tardanzas = [];
const enterados = [];
let fallas = 0;
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));

async function celular() {
  let visto = 1;
  // Van entrando de a poco, como cuando alguien muestra el QR.
  await dormir(Math.random() * 6_000);
  while (!termino) {
    const antes = performance.now();
    try {
      const r = await fetch(url, { cache: "no-store" });
      const j = await r.json();
      tardanzas.push(performance.now() - antes);
      if (j.n > visto) {
        visto = j.n;
        const cuando = anuncios.get(j.n);
        if (cuando) enterados.push(performance.now() - cuando);
      }
    } catch {
      fallas++;
    }
    await dormir(pausaDeLectura({ fase: "m", faltan: true, sinCambios: 0, trasElNumero: null, fallas: 0 }));
  }
}
/** La sala: un premio cada diez segundos, para juntar muchas medidas. */
async function sala() {
  await dormir(8_000);
  while (!termino) {
    n++;
    anuncios.set(n, performance.now());
    const r = await fetch(url, { method: "PUT", body: JSON.stringify({ ...base, n, relleno: "x".repeat(740) }), headers: { Authorization: `Bearer ${alta.borrar}`, "If-Match": version } });
    version = r.headers.get("etag");
    await dormir(10_000);
  }
}
setTimeout(() => (termino = true), segundos * 1000);
await Promise.all([sala(), ...Array.from({ length: celulares }, celular)]);
const en = (lista, p) => {
  const x = [...lista].sort((a, b) => a - b);
  return x[Math.min(x.length - 1, Math.floor(x.length * p))] ?? Number.NaN;
};
const porSegundo = s.cuenta.GET / segundos;
await s.cerrar();
const peor = en(enterados, 1);
console.log(`\n${celulares} celulares a la vez durante ${segundos} s, con un premio por salir: ${s.cuenta.GET} lecturas, ${porSegundo.toFixed(0)} por segundo, ${fallas} fallas.`);
console.log(`Cada lectura: mitad en ${en(tardanzas, 0.5).toFixed(0)} ms, 95 de cada 100 en ${en(tardanzas, 0.95).toFixed(0)} ms, la peor ${en(tardanzas, 1).toFixed(0)} ms.`);
console.log(`Se enteran de que empieza un premio: mitad en ${(en(enterados, 0.5) / 1000).toFixed(1)} s, 95 de cada 100 en ${(en(enterados, 0.95) / 1000).toFixed(1)} s, el último en ${(peor / 1000).toFixed(1)} s (se anuncia ${ANUNCIO_MS / 1000} s antes).`);
if (!(peor < ANUNCIO_MS) || fallas > 0) {
  console.error("Alguno se entera tarde o hubo lecturas que fallaron.");
  process.exit(1);
}
