import "./styles.css";
import "./iconos.css";
import "./herramienta-estilos";
import { setLang } from "./i18n";
import { guardarLogo, LOGO_DE_PRUEBA, logoActual } from "./logo-guardado";
import { app } from "./state";
import { mostrarEspera, nacioElNumero } from "./ui/espera";
import { cargarEsperaViva, llegarAlJuego } from "./ui/espera-viva/index";
import { abrirEspectador } from "./ui/espectador";
import { pintarQr } from "./ui/qr";
import { roundTime } from "./protocol/quicknet";

/** La muestra del viaje en micro (`muestras/micro.html`, #773): la espera de verdad con una lista inventada. Solo para desarrollo. */

const q = new URLSearchParams(location.search);
if (q.get("espera") === null) {
  q.set("espera", "micro");
  history.replaceState(null, "", `?${q}`);
}
const numero = (clave: string, si: number): number => Number(q.get(clave) ?? si);
if (q.get("lang") === "en") setLang("en");

const NOMBRES = "Ana Beto Carla Diego Elena Fito Gabriela Hugo Inés Joaquín Karen Luis Mariana Nora Olga Pablo Rosa Saúl Tania Ulises Vania Wilson Ximena Yola Zoe".split(" ");
const APELLIDOS = "Ríos Quispe Flores Vargas Mamani Suárez Rojas Choque Paz Villca Ortiz Condori Molina Limachi Salas Arce Céspedes Roca Banegas Justiniano".split(" ");
const nombres = Array.from({ length: numero("n", 25) }, (_, i) => `${NOMBRES[i % NOMBRES.length]} ${APELLIDOS[(i * 7 + Math.floor(i / NOMBRES.length)) % APELLIDOS.length]}`);

if (q.get("logo") === "1") guardarLogo({ logo: LOGO_DE_PRUEBA, w: 320, h: 120 });

const fin = Date.now() + numero("s", 40) * 1000;
const faltan = (): number => Math.max(0, Math.ceil((fin - Date.now()) / 1000));
/** El celular de quien mira, con lo que trae su enlace y sin leer nada de la red. */
function celular(): void {
  const nunca = (): Promise<never> => new Promise(() => undefined);
  const r = Math.ceil((fin / 1000 - roundTime(1)) / 3) + 1;
  abrirEspectador({ r, g: "race", p: "normal", w: 1, z: q.get("premio") ?? "Polera, termo y bici", n: nombres, net: "testnet", k: "CDNWNY26VWXM7ISXJD2OFWDUAPIOAJTR5TMAXFFHWWUHZWGCEWDKYV3A", i: "128", a: "micro" }, q.get("lang") === "en" ? "en" : "es", { desfase: async () => 0, leer: nunca as never });
}
void cargarEsperaViva().then(async () => {
  if (q.get("quien") === "celular") {
    celular();
    document.documentElement.dataset.lista = "1";
    return;
  }
  app.game = "race";
  app.frozen = { names: nombres, listHash: "ab", ts: 1, at: "", prize: q.get("premio") ?? "Polera, termo y bici", round: numero("ronda", 25_000_000), raffleId: BigInt(128), ...(logoActual() ? { logo: logoActual()?.huella } : {}) } as typeof app.frozen;
  mostrarEspera(() => Math.max(1, faltan()), {
    sortear: () => undefined,
    aMano: () => q.get("mano") === "1",
    graba: true,
    juegos: () => [
      { game: "race", nombre: "Carrera de llamas", rango: "2-50", recomendado: true, elegido: true },
      { game: "wheel", nombre: "Ruleta", rango: "2-200", recomendado: false, elegido: false },
    ],
    elegirJuego: () => undefined,
    premios: () => 1,
  });
  if (q.get("qr") === "1") {
    // Sin red el enlace corto falla: el QR se pone después.
    await new Promise((ok) => setTimeout(ok, 1_100));
    const figura = document.querySelector<HTMLElement>(".espera-qr"), img = figura?.querySelector("img");
    if (figura && img && (await pintarQr(img, "https://tinkazo.app/c/ejemplo", innerWidth <= 700 ? 180 : 190))) {
      figura.dataset.estado = "listo";
      img.hidden = false;
      (figura.querySelector("figcaption") as HTMLElement).hidden = false;
      for (const s of [".espera-qr-estado", ".espera-qr-otra"]) (figura.querySelector(s) as HTMLElement).hidden = true;
    }
  }
  const reloj = setInterval(() => {
    if (faltan() > (q.get("tarda") === "1" ? 0 : 2)) return;
    clearInterval(reloj);
    if (q.get("tarda") === "1" || q.get("mano") === "1" || q.get("falla") === "1") {
      nacioElNumero();
      if (q.get("falla") === "1") document.dispatchEvent(new CustomEvent("tinkazo:error", { detail: "No pudimos traer el número. Probá otra vez.", cancelable: true }));
      return;
    }
    const tarjeta = document.createElement("div");
    tarjeta.className = "game-card";
    tarjeta.innerHTML = `<div class="gc-caja"><p class="gc-kicker">Así se juega</p><h2 class="gc-nombre"><span>Carrera de llamas</span></h2></div>`;
    document.body.append(tarjeta);
    llegarAlJuego();
  }, 100);
  document.documentElement.dataset.lista = "1";
});
