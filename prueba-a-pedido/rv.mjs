// Revision: recorrido entero, compu 1366x768 y celulares 412x785. PASADA=dia o noche.
import { arrancar, dormir } from "./base.mjs";
import { caso, di, huboMal, ver, vigilar } from "./comun.mjs";
const PASADA = process.argv[2] || "dia", noche = PASADA === "noche";
const tema = noche ? "dark" : "light", idioma = noche ? "en" : "es", P = `rv-${PASADA}-`;
const nav = await arrancar(), c = {};
const compu = await vigilar(await nav.persona("compu", { aparato: "compu", tema, idioma }));
const LISTA = noche
  ? ["Ana Paz", "Ana Paz", "Ana Paz", "Ana Paz", "Ana Paz", "Ana Paz", "Ana Paz", "Ana Paz", "Ana Paz", "Beto Rojas"]
  : ["María de los Ángeles Fernández Villarroel", "Yalile Choque", "Karen Paz", "Ana Quispe", "Beto Rojas", "Carla Paz", "Dani Flores", "Eva Luna"];
let enlace = "";
const nuevo = async (k) => { const x = c[k] = await vigilar(await nav.persona(k, { aparato: "suyo", tema, idioma })); const u = new URL(enlace); u.searchParams.set("lang", idioma); await x.ir(u.href, 3800); return x; };
const como = (x) => x.valor("JSON.stringify({ cara: vivo.dataset.cara, busca: vivo.hasAttribute('data-busca'), soy: document.querySelector('.jv-soy')?.dataset.estado, marca: !!document.querySelector('.vv-gane:not([hidden])'), fiesta: !!document.querySelector('.vv-premio[open]') })").catch((e) => e.message);
const mira = async (k, foto) => { const x = c[k] ?? compu; await ver(x, P + foto, 40); if (k !== "compu") di(k, await como(x)); di("botones", JSON.stringify(await x.botones())); const e = await x.encimado(); if (e.length) di("encimado", JSON.stringify(e)); };
const probar = async (nombre, f) => caso(nombre, f);
const buscarse = async (k, texto, foto) => { const x = c[k]; if (!(await x.tocar("[data-buscar]", { espera: 900 }))) di(k, "no hay [data-buscar] a la vista"); await ver(x, P + foto + "-a", 40); await x.toca("#jv-soy-q", { espera: 400 }).catch((e) => di(e.message)); await x.escribir(texto); await dormir(1200); await mira(k, foto + "-b"); await x.toca(".jv-soy-op", { espera: 2500 }); await mira(k, foto + "-c"); };
await probar("preparar", async () => { await compu.herramienta(); await compu.entrar(); await compu.cargar(LISTA); await compu.premios(noche ? ["Dinner for two in the square"] : ["Una cena para dos en la plaza", "Termo para el mate"]); enlace = await compu.enVivo(); await mira("compu", "00-compu-lista"); });
if (!enlace) { console.log(JSON.stringify(nav.roto())); await nav.cerrar(); process.exit(1); }
await probar("entra a tiempo", async () => { await nuevo("atiempo"); await mira("atiempo", "01-entra"); await nuevo("escribe"); await c.escribe.toca("#jv-soy-q", { espera: 400 }); await c.escribe.escribir(noche ? "an" : "kar"); await dormir(1200); await mira("escribe", "02-escribe"); await nuevo("mira"); await c.mira.toca("[data-mirar]", { espera: 1500 }); await mira("mira", "03-mira");
  await c.atiempo.toca("#jv-soy-q", { espera: 400 }); await c.atiempo.escribir(noche ? "an" : "yal"); await dormir(1200); await c.atiempo.toca(".jv-soy-op", { espera: 2000 }); await mira("atiempo", "04-hola"); });
await probar("sellar", async () => { di("sellado en", await compu.sortear(), "s"); await dormir(2500); await mira("compu", "05-compu-espera"); });
await probar("llega tarde", async () => { await nuevo("tarde"); await mira("tarde", "06-tarde-entra"); for (const k of ["atiempo", "escribe", "mira"]) await mira(k, "07-espera-" + k); });
await probar("tarde se busca en la espera", async () => { await c.tarde.toca("[data-buscar]", { espera: 900 }); await mira("tarde", "08-tarde-busca-espera"); await c.tarde.tocar("[data-mirar]", { espera: 900 }); await mira("tarde", "08b-tarde-vuelve"); });
let uno = [];
await probar("el primer premio", async () => {
  di("compu:", await compu.verElJuego()); await dormir(6000); for (const k in c) await mira(k, "09-juego-" + k);
  uno = await compu.quienGano(); di("GANO", uno.join()); await dormir(2500); await mira("compu", "10-compu-gano");
  for (const k in c) await mira(k, "11-gano-" + k);
});
const corto = () => String(uno[0] || "ana").split(" ")[0].toLowerCase();
await probar("tarde se busca despues de ganar", async () => { await buscarse("tarde", corto(), "12-tarde"); await c.tarde.toca(".vv-cerrar", { espera: 1800 }); await mira("tarde", "13-cerrada"); await c.tarde.toca(".vv-gane", { espera: 2500 }); await mira("tarde", "14-otra-vez"); await c.tarde.tocar("[data-no-soy]", { espera: 1500 }); await mira("tarde", "15-no-soy-yo"); });
if (!noche) await probar("el segundo premio", async () => { await compu.siguiente(); di("compu:", await compu.verElJuego()); await dormir(4000); await mira("mira", "16-juego2-mira"); const dos = await compu.quienGano(); di("GANO EL SEGUNDO", dos.join()); uno = dos; await dormir(5000); for (const k in c) await mira(k, "17-fin-" + k); });
await probar("llega despues de todo", async () => { await nuevo("despues"); await mira("despues", "18-despues-entra"); await buscarse("despues", corto(), "19-despues"); await c.despues.tocar(".vv-cerrar", { espera: 1500 }); await mira("despues", "20-despues-cerrada"); });
await probar("otro sorteo", async () => {
  await compu.tecla("Escape"); await dormir(1800); di("toco", (await compu.tocar(noche ? /Another draw|New draw|Run another/ : /Otro sorteo/))?.dice); await dormir(3000); await mira("compu", "21-compu-otro");
  await compu.cargar(["Nora Vargas", "Beto Rojas", "Carla Paz", "Dani Flores"]); await compu.premios([noche ? "Cap" : "Gorra"]); await dormir(18_000);
  for (const k in c) await mira(k, "22-prepara-" + k);
  await nuevo("entre"); await mira("entre", "23-entre-sorteos");
  di("sellado en", await compu.sortear(), "s"); await dormir(7000); for (const k in c) await mira(k, "24-espera2-" + k);
  await nuevo("tarde2"); await mira("tarde2", "25-tarde2-entra"); await buscarse("tarde2", corto(), "26-tarde2");
});
console.log("roto:", JSON.stringify(nav.roto(), null, 1)); await nav.cerrar(); process.exit(huboMal() ? 1 : 0);
