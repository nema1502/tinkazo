// Sin sellar nada: el navegador que dice sin internet por error, la parte que falta al tocar Sortear, y el aviso de Recargar cuando internet vuelve.
import { GENTE, alguien, arrancar, di, dormir, fin, mirar as mirarSin, paso } from "./util.mjs";
const mirar = (x, n, o) => mirarSin(x, `v6-${n}`, o);
const nav = await arrancar();
const aparatos = [["minimo", "light", "es"], ["compu", "dark", "en"]];
const tecla = "document.getElementById('btn-freeze').textContent";
for (const [aparato, tema, idioma] of aparatos) await paso(`falta una parte al tocar Sortear, ${aparato}`, async () => {
  const x = await alguien(nav, `parte ${aparato}`, { aparato, tema, idioma });
  const faltaron = [], pasaron = [];
  x.p.ws.addEventListener("message", (ev) => {
    const m = JSON.parse(ev.data);
    if (m.method !== "Fetch.requestPaused") return;
    const cual = new URL(m.params.request.url).pathname, falla = /(sello|anchor|envio|contract|seals|sorteo-seguro|corona|grabar|compartir)[\w-]*\.js$/.test(cual);
    (falla ? faltaron : pasaron).push(cual.slice(8));
    void x.p.send(falla ? "Fetch.failRequest" : "Fetch.continueRequest", { requestId: m.params.requestId, ...(falla ? { errorReason: "ConnectionReset" } : {}) }).catch(() => undefined);
  });
  await x.herramienta();
  await x.p.send("Fetch.enable", { patterns: [{ urlPattern: "*/assets/*.js" }] });
  await x.entrar();
  await x.cargar(GENTE.slice(0, 8));
  di("lo ofrece antes:", await x.llega("document.querySelector('.wallet-notice.falta-una-parte')", 60), JSON.stringify(faltaron), "PASARON", JSON.stringify(pasaron)); await dormir(500);
  if (await x.valor("!!document.querySelector('.falta-una-parte')")) { await x.red("corta"); await x.toca(/Recargar y seguir|Reload and continue/, { espera: 2500 }); await mirar(x, `aviso-${aparato}-sin-red`);
  await x.red("bien"); di("deja de decirlo:", await x.llega("document.querySelector('.falta-una-parte p') && !/{b}|otra vez|again/.test(document.querySelector('.falta-una-parte p').textContent)", 20)); await mirar(x, `aviso-${aparato}-volvio`); }
  await x.esperar("la tecla de siempre", "/^(Sortear|Draw)/.test(document.getElementById('btn-freeze').textContent.trim()) && document.getElementById('red-estado').style.display === 'none'", 40); await dormir(500);
  await x.toca("#btn-freeze", { espera: 500 });
  di("lo dice en la tecla:", await x.llega("document.querySelector('#seal-status-detalle button')", 30), await x.valor("document.getElementById('seal-status').textContent"), "avisos arriba:", await x.valor("document.querySelectorAll('.falta-una-parte, #version-nueva').length"), "tecla:", await x.valor(tecla)); await dormir(700);
  await mirar(x, `parte-${aparato}`); di("encimado:", JSON.stringify(await x.encimado()));
  await x.p.send("Fetch.disable"); await x.valor("document.querySelector('#seal-status-detalle button').click()"); await dormir(7000);
  di("recargó con su lista:", await x.valor("document.querySelectorAll('#names > *').length"), "avisos:", await x.valor("document.querySelectorAll('.falta-una-parte, #seal-status-detalle').length")); await x.cerrar();
});
await fin(nav);
