import { leerAparato, type MasDatos } from "./aparato";
import { montar, PARA_EL_OTRO } from "./pantalla";
import { nuevaPrueba } from "./prueba";
import { type Idioma, NOMBRE_DE_LA_HUELLA } from "./textos";

const raiz = document.getElementById("pagina");
if (raiz) {
  const idioma: { actual: Idioma } = { actual: navigator.language.toLowerCase().startsWith("es") ? "es" : "en" };

  let mas: MasDatos = {};
  const datos = (navigator as { userAgentData?: { getHighEntropyValues?(cuales: string[]): Promise<MasDatos> } }).userAgentData;
  datos?.getHighEntropyValues?.(["model", "platformVersion"]).then(
    (d) => (mas = d),
    () => undefined,
  );

  const hayHuella = typeof PublicKeyCredential === "function" && typeof navigator.credentials?.create === "function";
  const pagina = montar({
    raiz,
    prueba: nuevaPrueba({ credenciales: hayHuella ? navigator.credentials : null, cripto: crypto }, () => NOMBRE_DE_LA_HUELLA[idioma.actual]),
    aparato: () => leerAparato(navigator.userAgent, navigator.maxTouchPoints, mas),
    compartir: {
      mandar: typeof navigator.share === "function" ? (d) => navigator.share(d) : null,
      copiar: (texto) => navigator.clipboard.writeText(texto),
    },
    direccion: `${location.origin}/`,
    elOtro: location.hash === PARA_EL_OTRO,
    idioma,
  });
  // Con la página ya abierta, la dirección del otro celular solo cambia el final y el navegador no la abre de nuevo.
  addEventListener("hashchange", () => location.reload());
  addEventListener("pagehide", () => pagina.irse());
}
