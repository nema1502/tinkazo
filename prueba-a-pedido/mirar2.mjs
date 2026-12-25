import { arrancar, dormir, s, SITIO } from "./base.mjs";
const nav = await arrancar();
let mal = 0;
const bien = (que, si, extra = "") => { if (!si) mal++; console.log(s(), si ? "BIEN" : "MAL ", que, extra); };
const marcados = `document.querySelectorAll('[data-entrar-ensayo][aria-busy="true"]').length`;
for (const [nombre, op, tecla] of [["teclado", { aparato: "compu" }, true], ["letra-200", { aparato: "suyo", letra: 200 }, false], ["zoom-200", { aparato: "minimo", idioma: "en", tema: "dark" }, false]]) try {
  const x = await nav.persona(nombre, op);
  x.frenaJs = 4500;
  await x.p.send("Page.navigate", { url: SITIO + (op.idioma === "en" ? "/?lang=en" : "/") }, 30_000);
  await x.llega(`document.body && !document.documentElement.dataset.carga && document.querySelector("[data-entrar-ensayo]")`, 20);
  await dormir(500);
  if (tecla) {
    await x.valor(`[...document.querySelectorAll("[data-entrar-ensayo]")].find((e) => e.checkVisibility()).focus()`);
    await x.tecla("Enter");
    await dormir(100);
    console.log("lector:", (await x.oido()).filter((t) => /ejemplo/i.test(t)).join(" | "));
  } else await x.toca("[data-entrar-ensayo]", { espera: 100 });
  bien(`${nombre}: marcado`, (await x.valor(marcados)) === 1);
  await x.foto(`dos-${nombre}-tocado`);
  bien(`${nombre}: no se corre de costado`, await x.valor("document.documentElement.scrollWidth <= innerWidth + 1"));
  bien(`${nombre}: se abre solo`, await x.llega(`document.body.dataset.ensayo === "1"`, 30));
  await x.cerrar();
} catch (e) { mal++; console.log(s(), "MAL ", nombre, e.message); }
// Quien vuelve con la cuenta de prueba guardada: el toque espera a que la cuenta vuelva y abre.
try {
  const x = await nav.persona("con-cuenta", { aparato: "compu" });
  await x.herramienta();
  await x.entrar();
  x.frenaJs = 3000;
  await x.p.send("Page.navigate", { url: `${SITIO}/?red=prueba` }, 30_000);
  await dormir(1500);
  await x.llega(`!document.documentElement.dataset.carga && document.querySelector("[data-entrar-ensayo]")`, 20);
  await x.toca("[data-entrar-ensayo]", { espera: 100 });
  bien("con cuenta: marcado", (await x.valor(marcados)) === 1);
  const t = Date.now();
  bien("con cuenta: se abre solo", await x.llega(`document.body.dataset.ensayo === "1"`, 30), `${Date.now() - t} ms, sesión: ${await x.valor("document.body.dataset.sesion")}`);
  await dormir(6000);
  bien("con cuenta: sigue en el ejemplo", await x.valor(`document.body.dataset.ensayo === "1" && document.body.dataset.vista === "app"`), await x.valor("document.body.dataset.sesion"));
  await x.foto("dos-con-cuenta");
} catch (e) { mal++; console.log(s(), "MAL  con cuenta", e.message); }
console.log("roto:", JSON.stringify(nav.roto()));
await nav.cerrar();
process.exit(mal ? 1 : 0);
