/**
 * Los textos nuevos de la portada en portugués de Brasil. Se suman a los de `src/idiomas/pt.ts` solo con `VITE_SITIO_NUEVO`
 * (`vite.config.ts`, `caraNueva`) y bajan con ellos, cuando alguien lee en portugués. Las demás páginas nuevas van en español o en inglés.
 */
export const TEXTOS_SITIO_PT: Readonly<Record<string, string>> = {
  sComprobar: "Conferir",
  sH1: "Sorteios que qualquer pessoa pode conferir",
  sBajada: "Chame a sua turma, escolha os prêmios e que comece o jogo.",
  sQrT: "O seu público acompanha com um QR",
  sQrB: "É só escanear e ver no celular. E a sua lista entra do Luma ou do Excel.",
  sQrAlt: "Código QR que abre um sorteio de exemplo. Ampliar",
  sMundoT: "Escolha o mundo onde se joga",
  sMundoB: "Feitos na Bolívia. Toque em um e veja o sorteio com uma lista de exemplo, sem conta. Muda o show, não quem ganha.",
  sTodosT: "Todo mundo vê ao mesmo tempo",
  sTodosB: "Na TV, no projetor ou no celular de cada pessoa.",
  sJustoT: "Não precisa acreditar na gente",
  sJusto1T: "A lista fecha antes",
  sJusto1B: "Ninguém entra nem sai depois.",
  sJusto2T: "O acaso é público",
  sJusto2B: "Nem quem organiza nem o Tinkazo podem escolher.",
  sJusto3T: "Dá para refazer no seu celular",
  sJusto3B: "E o resultado tem que ser o mesmo.",
  sComoFunciona: "Como funciona, passo a passo",
  sSorteoReal: "Veja um sorteio real",
  sParaT: "Para quando é a sua vez de presentear",
  sSoyEmpresa: "Sou uma empresa",
  sEmpresaT: "Empresas",
  sEmpresaB: "A sua marca, o seu QR e prêmios em dólares digitais para o seu público.",
  sFinT: "Quem ganha hoje?",
  faq4q: "Como sei que você não trapaceou?",
  faq4a: "Não precisa acreditar em mim: o comprovante traz a lista e a prova, e o seu celular refaz o sorteio. Se alguém mudou alguma coisa, o resultado sai diferente.",
};
