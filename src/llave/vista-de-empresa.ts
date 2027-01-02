/**
 * Las pantallas de la llave con la lista de una empresa que organiza con su cuenta de Tinkazo (#557). Otra cuenta no puede cerrar esa lista:
 * ni un botón ni una línea hablan de sellar de otra forma. Donde probar de nuevo sirve, es eso. Donde es de este aparato, seguir en otro, a un
 * toque. Donde no lo arregla la persona, escribirnos. Ninguna se queda sin una acción.
 */
import type { TipoDeAparato } from "./dispositivo";
import type { Fallo } from "./fallos";
import { textoDeLaLlave } from "./textos";
import { tiempoQueFalta, type Accion, type Boton, type Pantalla, type Vista } from "./vista";

/** Los botones de seguir en otro dicen lo mismo que los del panel (`src/campana/textos-con-su-cuenta.ts`; `vista.test.ts` los compara). */
export const TEXTOS = {
  es: {
    enOtro: "Podés cerrarla desde otro aparato con tu cuenta.",
    sinPrivada: "Probá sin la ventana privada, o cerrala desde otro aparato.",
    conEsaCuenta: "Entrá con esa cuenta para terminar, o cerrala desde otro aparato.",
    prepararOtraVez: "Podés prepararlo otra vez, o cerrarla desde otro aparato.",
    faltaTiempo: "Vas a poder probar de nuevo en {tiempo}.",
    noEsTuCuenta: "No es por tu cuenta. Escribinos y lo vemos con vos.",
    escribinos: "Escribinos y lo vemos con vos.",
    ahoraNo: "Ahora no podemos cerrar tu lista",
    deNuevo: "Probá de nuevo.",
    seguirCelular: "Seguir en mi celular",
    seguirOtroCelular: "Seguir en otro celular",
    escribir: "Escribir a Tinkazo",
  },
  en: {
    enOtro: "You can close it from another device with your account.",
    sinPrivada: "Try outside private browsing, or close it from another device.",
    conEsaCuenta: "Sign in with that account to finish, or close it from another device.",
    prepararOtraVez: "You can set it up again, or close it from another device.",
    faltaTiempo: "You can try again in {tiempo}.",
    noEsTuCuenta: "It is not your account. Write to us and we will look into it with you.",
    escribinos: "Write to us and we will look into it with you.",
    ahoraNo: "We cannot close your list right now",
    deNuevo: "Try again.",
    seguirCelular: "Continue on my phone",
    seguirOtroCelular: "Continue on another phone",
    escribir: "Email Tinkazo",
  },
} as const;
type Texto = keyof (typeof TEXTOS)["es"];

interface DeEmpresa {
  /** Sin decirlo queda el título o la línea de siempre, que no nombran otra forma (`vista.test.ts` lo mira en todos). */
  titulo?: Texto;
  linea?: Texto;
  principal?: Accion;
  secundario?: Accion;
}

const DE_EMPRESA: Readonly<Partial<Record<Fallo, DeEmpresa>>> = {
  F2b: { principal: "probar-de-nuevo", secundario: "seguir-en-otro" },
  F2c: { linea: "enOtro", principal: "seguir-en-otro", secundario: "probar-de-nuevo" },
  F4a: { linea: "enOtro", principal: "seguir-en-otro" },
  F4b: { titulo: "ahoraNo", linea: "noEsTuCuenta", principal: "escribir", secundario: "probar-de-nuevo" },
  "F4b-mes": { linea: "escribinos", principal: "escribir" },
  F4c: { linea: "enOtro", principal: "seguir-en-otro", secundario: "ver-aparatos" },
  F5: { linea: "enOtro", principal: "seguir-en-otro" },
  F5b: { linea: "enOtro", principal: "seguir-en-otro" },
  "F5b-perdida": { linea: "prepararOtraVez", principal: "preparar-aparato", secundario: "seguir-en-otro" },
  F8: { titulo: "ahoraNo", linea: "escribinos", principal: "escribir" },
  apagada: { titulo: "ahoraNo", linea: "noEsTuCuenta", principal: "escribir", secundario: "probar-de-nuevo" },
  ayuda: { titulo: "ahoraNo", linea: "escribinos", principal: "escribir" },
  "sin-almacen": { linea: "sinPrivada", principal: "seguir-en-otro" },
  "otra-cuenta": { linea: "conEsaCuenta", principal: "seguir-en-otro" },
  // La red ya dijo que aquel sello no entró: con otro toque sale.
  "F3-no-entro": { linea: "deNuevo", principal: "probar-de-nuevo" },
};

/** La vista de siempre (`v`) de esa pantalla, para la lista de una empresa. */
export function vistaDeEmpresa(v: Vista, pantalla: Pantalla, idioma: "es" | "en", aparato: TipoDeAparato): Vista {
  const textos = TEXTOS[idioma];
  const deAca = (b: Boton | null): Boton | null => (b === null || b.accion === "otra-forma" || b.accion === "cupon" ? null : b);
  const suya: Vista = { ...v, principal: deAca(v.principal), medio: deAca(v.medio), secundario: deAca(v.secundario) };
  if (pantalla.p !== "fallo") return suya;
  const boton = (accion: Accion): Boton => {
    const ya = [v.principal, v.medio, v.secundario].find((b) => b?.accion === accion);
    if (ya) return ya;
    if (accion === "seguir-en-otro") return { accion, texto: aparato === "compu" ? textos.seguirCelular : textos.seguirOtroCelular };
    if (accion === "escribir") return { accion, texto: textos.escribir };
    return { accion, texto: textoDeLaLlave(accion === "volver-a-la-lista" ? "llVolverALaLista" : "llProbarDeNuevo", idioma) };
  };
  const decir = (linea: string): string[] => [v.lista === "no-sellada" ? `${textoDeLaLlave("llNoSeSello", idioma)} ${linea}` : linea];
  // Los intentos seguidos se cuentan por persona: en otro aparato es lo mismo. Se dice cuánto falta y se vuelve a la lista.
  const espera = pantalla.fallo === "F3" ? tiempoQueFalta(pantalla.faltaMs, idioma) : null;
  if (espera !== null) return { ...suya, lineas: decir(textos.faltaTiempo.replace("{tiempo}", espera)), principal: boton("volver-a-la-lista"), medio: null, secundario: null };
  const de = DE_EMPRESA[pantalla.fallo] ?? {};
  // Una llave que pudo llegar sola a este aparato se prueba primero, como siempre (`conLaQueYaTiene`).
  const laSuya = v.principal?.accion === "usar-llave" ? v.principal : null;
  const principal = laSuya ?? (de.principal ? boton(de.principal) : suya.principal);
  const repetido = pantalla.repetido && (pantalla.fallo === "F1" || pantalla.fallo === "no-se-pudo") ? "seguir-en-otro" : undefined;
  const segunda = laSuya ? "seguir-en-otro" : (de.secundario ?? repetido);
  const secundario = segunda ? boton(segunda) : suya.secundario;
  const otra = (b: Boton | null): Boton | null => (b && b.accion !== principal?.accion && b.accion !== secundario?.accion ? b : null);
  return {
    ...suya,
    ...(de.titulo ? { titulo: textos[de.titulo] } : {}),
    ...(de.linea ? { lineas: decir(textos[de.linea]) } : {}),
    principal,
    medio: otra(suya.medio),
    secundario: secundario?.accion === principal?.accion ? null : secundario,
  };
}
