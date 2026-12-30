// La fila de lo que se abre al verificar la cuenta, como la ve quien no se verificó: la tarjeta, Probarla y Abrirla. Y los ocho, elegibles sin nada.
import { arrancar, dormir, s, conTope } from "./mundo.mjs";
const nav = await arrancar(), hecho = []; let mal = 0;
const GENTE = ["Mariel Rojas", "Yalile Paz", "Karen Vaca", "Ana Flores", "Beto Lima", "Nora Quispe", "Luz Choque", "Leo Suarez"];
const OCHO = "[...document.querySelectorAll('dialog[open] .mu-carta[data-juego]')].map((e) => [e.dataset.juego, e.getAttribute('aria-disabled')])";
const abrirJuegos = async (x) => { await x.toca("#mundo-juego", { espera: 1500 }); await x.esperar("la fila", "document.querySelector('.jp-fila')?.checkVisibility()", 25); };
const verFila = (x) => x.valor("document.querySelector('.jp-fila').scrollIntoView({ block: 'center' })").then(() => dormir(900));
for (const [aparato, o] of [["iphone", {}], ["compu", {}], ["iphone", { idioma: "en", tema: "dark" }], ["iphone", { letra: 200 }]]) for (const conSesion of o.idioma || o.letra ? [true] : [true, false]) {
  const id = `fila-${aparato}${o.idioma ? "-en-oscuro" : ""}${o.letra ? "-200" : ""}${conSesion ? "" : "-sin-entrar"}`;
  try {
    hecho.push(`BIEN ${id}: ` + await conTope(id, async () => {
      const x = await nav.persona(`ella-${id}`, { aparato, ...o, sesion: conSesion ? "a" : null });
      await x.ir("/#sortear", 7000);
      await x.cargar(GENTE);
      await abrirJuegos(x);
      const ocho = await x.valor(OCHO);
      await x.foto(`${id}-1-los-ocho`);
      await verFila(x); await x.foto(`${id}-2-la-tarjeta`);
      const tarjeta = await x.lee(".jp-fila"), enc = (await x.encimado()).filter((t) => /jp-/.test(t));
      if (enc.length) throw new Error("encimado " + enc.join(" | "));
      const cerrados = ocho.filter(([, d]) => d === "true");
      if (ocho.filter(([j]) => j !== "salar").length !== 8 || cerrados.length) throw new Error("los ocho: " + JSON.stringify(ocho));
      const pedidos = nav.estado.pedidos.length;
      await x.toca(/Probarla|Try it/, { espera: 5000 });
      const dir = await x.valor("location.pathname + location.search");
      await x.esperar("la carrera de noche andando", "/demo=salar/.test(location.search) && [...document.querySelectorAll('canvas')].some((c) => c.checkVisibility() && c.getBoundingClientRect().width > 200)", 60);
      await dormir(6000); await x.foto(`${id}-3-probandola`);
      const nuevos = nav.estado.pedidos.slice(pedidos).filter((p) => !p.startsWith("GET"));
      await x.atras(7000);
      const lista = await x.valor("(document.querySelector('#ta')?.value ?? '').split('\\n').filter(Boolean).length");
      await x.foto(`${id}-4-de-vuelta`);
      if (lista !== GENTE.length) throw new Error(`la lista volvió con ${lista}`);
      if (await x.valor("!document.querySelector('dialog[open]')")) await abrirJuegos(x);
      await verFila(x);
      let abrir = "sin tecla";
      if (await x.tocar(/Abrirla|Open it/, { espera: 3000 })) { await x.foto(`${id}-5-abrirla`); abrir = await x.valor("document.querySelector('.cf')?.dataset.pantalla ?? document.querySelector('dialog[open], [role=dialog]')?.innerText.slice(0, 80) ?? 'nada'"); }
      await x.cerrar();
      return `${tarjeta} // ${dir} // la lista volvió con ${lista} // escrituras al servicio: ${nuevos.length} // Abrirla: ${abrir}`;
    }, 170_000));
  } catch (e) { mal = 1; hecho.push(`MAL ${id}: ${e.message}`); for (const x of nav.personas.slice(-1)) await x.foto(`MAL-${id}`).catch(() => undefined); }
  for (const x of nav.personas.splice(0)) await x.cerrar();
  console.log(s(), hecho.at(-1));
}
console.log("\n" + hecho.join("\n"));
await nav.cerrar(); process.exit(mal);
