// "✨ O que mudou" (01/01/2027). Texto puro; as telas são NovidadesCard e Tour, no App.jsx.
// Entra aqui só o que muda algo que o usuário FAZ ou VÊ. Correção pequena não entra: aviso demais ninguém lê.
// Mais nova primeiro. Nunca reutilizar um id: é ele que marca o que já foi visto.
//   alvo   = data-tour="…" do elemento no App.jsx (tests/novidades.test.mjs falha se sumir)
//   pais/aba/sub = onde fica; null = qualquer lugar. sub = visão dentro de Investimentos
//   seFalta = o que dizer se o elemento não estiver na tela: nunca apontar para o nada
//   auto   = segue sozinho quando o alvo do próximo passo aparecer
//   some   = segue sozinho quando o alvo some da tela (terminou ou cancelou)
//   precisa:"banco" = só para quem tem o banco conectado
const RF={pais:"br",aba:4,sub:"rf"};
export const NOVIDADES=[
  {id:"2027-01-01-outro-banco",precisa:"banco",titulo:"Conectar outro banco",resumo:"XP, Bradesco, Santander: você cola o código e escolhe a conta, sem sair do app.",
    passos:[
      {...RF,alvo:"conectar-banco",auto:true,texto:"Toque em [[Conectar outro banco]]. Ele fica neste quadro: Brasil, Investimentos, [[Renda Fixa]].",seFalta:"O botão só aparece depois que os dados do banco carregam. Toque em [[Buscar de novo]] no quadro [[Conferir com o banco]] e espere. Com 5 bancos conectados ele também some: é o limite."},
      {...RF,alvo:"item-id",texto:"Cole aqui o [[Item ID]] do banco novo. Ele fica no site do Pluggy Passport, em “Conexões na API”. Não é o Client ID nem o Client Secret.",seFalta:"Toque em [[Conectar outro banco]] para abrir esta parte."},
      {...RF,alvo:"conta-do-banco",some:true,texto:"Escolha de qual conta do app é esse banco e toque em Conectar. Se ela não está na lista, crie antes na aba Bancos.",seFalta:"Toque em [[Conectar outro banco]] para abrir esta parte."},
      {...RF,alvo:"quadro-banco",texto:"Depois de conectar, o banco novo aparece neste quadro, com saldo, CDBs e lançamentos. Nada entra no app sem você confirmar.",seFalta:"O quadro fica em Brasil, Investimentos, [[Renda Fixa]]."},
    ]},
  {id:"2027-01-01-conta-nova",precisa:"banco",titulo:"Conta nova já vem preenchida",resumo:"Conta criada agora e ligada a um banco: o app traz os últimos 60 dias e calcula o saldo inicial. Você revisa antes.",passos:[]},
  {id:"2027-01-01-guia",titulo:"O app mostra o que mudou",resumo:"Quando houver novidade, ela aparece aqui uma vez.",
    passos:[{pais:null,aba:null,alvo:"botao-ajuda",texto:"Para rever as novidades ou procurar como se faz algo, toque aqui no ❓.",seFalta:"O ❓ fica no topo do app."}]},
];
// O que ainda não foi visto, no máximo `max` na tela.
export function novidadesPara(vistas,{banco=false,max=3}={},lista=NOVIDADES){
  return lista.filter(n=>!(vistas||[]).includes(n.id)&&(n.precisa!=="banco"||banco)).slice(0,max);
}
// Guarda só ids que ainda existem, para a lista não crescer para sempre.
export function marcarVistas(vistas,ids,lista=NOVIDADES){
  return[...new Set([...(vistas||[]),...ids])].filter(id=>lista.some(n=>n.id===id));
}
