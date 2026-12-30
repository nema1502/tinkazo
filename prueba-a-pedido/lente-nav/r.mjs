// Recorrido corto: compu 1366x768 y pocos celulares 412x785 a la vez, para que la maquina sin placa no se trabe.
import { arrancar, dormir } from "../base.mjs";
import { caso, di, huboMal, ver, vigilar, apagar, prender, escribirHitos } from "../comun.mjs";
const noche = process.argv[2] === "noche";
const tema = noche ? "dark" : "light", idioma = noche ? "en" : "es", P = `ln-${noche ? "noche" : "dia"}-`;
const extra = noche ? "&motor=clasico" : "";
const nav = await arrancar({ dist: ".tmp-agente/lente-nav/dist" }), c = {};
const compu = await vigilar(await nav.persona("compu", { aparato: "compu", tema, idioma }));
const LISTA = noche
  ? ["Ana Paz", "Ana Paz", "Ana Paz", "Ana Paz", "Ana Paz", "Ana Paz", "Ana Paz", "Ana Paz", "Ana Paz", "Beto Rojas"]
  : ["Maria de los Angeles Fernandez Villarroel", "Yalile Choque", "Karen Paz", "Ana Quispe", "Beto Rojas", "Carla Paz", "Dani Flores", "Eva Luna"];
let enlace = "";
const nuevo = async (k) => { const x = c[k] = await vigilar(await nav.persona(k, { aparato: "suyo", tema, idioma })); const u = new URL(enlace); u.searchParams.set("lang", idioma); if (noche) u.searchParams.set("motor", "clasico"); await x.ir(u.href, 4500); return x; };
const como = (x) => x.valor("JSON.stringify({ cara: document.getElementById('vivo')?.dataset.cara, busca: document.getElementById('vivo')?.hasAttribute('data-busca'), soy: document.querySelector('.jv-soy')?.dataset.estado, marca: !!document.querySelector('.vv-gane:not([hidden])'), fiesta: !!document.querySelector('.vv-premio[open]'), scroll: [document.scrollingElement.scrollHeight, innerHeight] })").catch((e) => e.message);
const mira = async (k, foto) => { const x = k === "compu" ? compu : c[k]; await ver(x, P + foto, 45); if (k !== "compu") di(k, await como(x)); di("botones", JSON.stringify(await x.botones().catch((e) => e.message))); };
const cierra = async (k) => { await c[k]?.cerrar(); delete c[k]; };
const buscarse = async (k, texto, foto) => { const x = c[k]; if (!(await x.tocar("[data-buscar]", { espera: 1200 }))) di(k, "no hay [data-buscar]"); await mira(k, foto + "-a"); if (!(await x.tocar("#jv-soy-q", { espera: 500 }))) return di(k, "no hay campo"); await x.escribir(texto); await dormir(1500); await mira(k, foto + "-b"); await x.tocar(".jv-soy-op", { espera: 3500 }); await mira(k, foto + "-c"); };
await caso("preparar", async () => { await compu.herramienta({ extra }); await compu.entrar(); await compu.cargar(LISTA); await compu.premios(noche ? ["Dinner for two in the square", "Thermos"] : ["Una cena para dos en la plaza", "Termo para el mate"]); enlace = await compu.enVivo(); await mira("compu", "00-compu-lista"); });
if (!enlace) { console.log(JSON.stringify(nav.roto())); await nav.cerrar(); process.exit(1); }
await caso("a tiempo", async () => { await nuevo("atiempo"); await mira("atiempo", "01-entra"); await c.atiempo.toca("#jv-soy-q", { espera: 500 }); await c.atiempo.escribir(noche ? "beto" : "yal"); await dormir(1500); await mira("atiempo", "02-escribe"); await c.atiempo.toca(".jv-soy-op", { espera: 2500 }); await mira("atiempo", "03-hola"); });
await caso("sellar", async () => { di("sellado en", await compu.sortear(), "s"); await dormir(1500); await mira("compu", "04-compu-sellada"); });
await caso("llega tarde", async () => { await nuevo("tarde"); await mira("tarde", "05-tarde-entra"); await mira("atiempo", "06-atiempo-espera"); if (await c.tarde.tocar("[data-buscar]", { espera: 1200 })) await mira("tarde", "07-tarde-campo"); });
let uno = [];
await caso("primer premio", async () => {
  di("compu:", await compu.verElJuego()); await dormir(5000); for (const k of ["atiempo", "tarde"]) await mira(k, "08-juego-" + k); await mira("compu", "08-juego-compu");
  uno = await compu.quienGano(); di("GANO", uno.join()); await dormir(4000); await mira("compu", "09-compu-gano"); for (const k in c) await mira(k, "10-gano-" + k);
});
const corto = () => String(uno[0] || "ana").split(" ")[0].toLowerCase();
await caso("tarde se busca despues", async () => { if (await c.tarde.tocar(".vv-cerrar", { espera: 1500 })) di("cerro una fiesta"); await buscarse("tarde", corto(), "11-tarde"); if (await c.tarde.tocar(".vv-cerrar", { espera: 2000 })) await mira("tarde", "12-cerrada"); if (await c.tarde.tocar(".vv-gane", { espera: 2500 })) await mira("tarde", "13-otra-vez"); if (await c.tarde.tocar("[data-no-soy]", { espera: 2000 })) await mira("tarde", "14-no-soy"); });
await caso("llega despues", async () => { await cierra("tarde"); await nuevo("despues"); await mira("despues", "15-despues-entra"); await buscarse("despues", corto(), "16-despues"); });
await caso("segundo premio con un telefono apagado", async () => {
  await apagar(c.despues);
  await compu.siguiente(); di("compu:", await compu.verElJuego()); await dormir(3000); await mira("atiempo", "17-juego2-atiempo"); const dos = await compu.quienGano(); di("GANO EL SEGUNDO", dos.join()); uno = dos; await dormir(5000); await mira("compu", "18-compu-gano2"); await mira("atiempo", "19-fin-atiempo");
  await prender(c.despues); await dormir(6000); await mira("despues", "20-despues-prendido");
});
await caso("llega con todo terminado", async () => { await cierra("despues"); await nuevo("final"); await mira("final", "21-final-entra"); await buscarse("final", corto(), "22-final"); if (await c.final.tocar(".vv-cerrar", { espera: 1500 })) await mira("final", "23-final-cerrada"); });
await caso("otro sorteo", async () => {
  await compu.tecla("Escape"); await dormir(2000); await mira("compu", "24-compu-fin");
});
escribirHitos();
console.log("roto:", JSON.stringify(nav.roto(), null, 1)); await nav.cerrar(); process.exit(huboMal() ? 1 : 0);
