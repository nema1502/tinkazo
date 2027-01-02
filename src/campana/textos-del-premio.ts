/**
 * Los textos con que se escriben el premio y los pasos de una campaña, en español y en inglés. Van aparte de `textos.ts`, que
 * los suma a los demás: `formato.ts` y `modelo.ts` los leen del código en los dos idiomas, y con todo junto la página del
 * celular bajaba dos veces cada texto suyo, una acá y otra en su HTML.
 */
export const TEXTOS_DEL_PREMIO: { es: Record<string, string>; en: Record<string, string> } = {
  es: {
    cpPremio1: "{monto} dólares digitales",
    cpPremio1Uno: "{monto} dólar digital",
    cpPremioIguales: "{n} premios de {monto} dólares digitales",
    cpPremioIgualesUno: "{n} premios de {monto} dólar digital",
    cpPremioDistintos: "Premios para {n} personas: {montos} dólares digitales.",
    cpPremioMano1: "{premio}",
    cpPremioManoVarios: "{premio}, para {n} personas",
    cpPasoInstagram: "Seguir en Instagram",
    cpPasoTiktok: "Seguir en TikTok",
    cpPasoX: "Seguir en X",
    cpPasoYoutube: "Suscribirte en YouTube",
    cpPasoFacebook: "Seguir en Facebook",
    cpPasoWhatsapp: "Unirte al canal de WhatsApp",
    cpPasoEnlace: "Ver lo que comparte",
  },
  en: {
    cpPremio1: "{monto} digital dollars",
    cpPremio1Uno: "{monto} digital dollar",
    cpPremioIguales: "{n} prizes of {monto} digital dollars",
    cpPremioIgualesUno: "{n} prizes of {monto} digital dollar",
    cpPremioDistintos: "Prizes for {n} people: {montos} digital dollars.",
    cpPremioMano1: "{premio}",
    cpPremioManoVarios: "{premio}, for {n} people",
    cpPasoInstagram: "Follow on Instagram",
    cpPasoTiktok: "Follow on TikTok",
    cpPasoX: "Follow on X",
    cpPasoYoutube: "Subscribe on YouTube",
    cpPasoFacebook: "Follow on Facebook",
    cpPasoWhatsapp: "Join the WhatsApp channel",
    cpPasoEnlace: "See what they share",
  },
};
