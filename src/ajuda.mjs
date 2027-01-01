// Guia do app (31/12/2026). Texto puro; a tela é AjudaModal, no App.jsx.
// [[Assim]] = nome que aparece na tela. tests/ajuda.test.mjs falha se ele não
// existir mais no App.jsx: mudou um botão, corrija o passo aqui.
// aba = índice em TABS; null = vale para o app todo.
export const TEMAS=[
  {id:"rotina",aba:null,titulo:"Por onde começar: a rotina da semana",
    passos:["Baixe o extrato da conta e o do cartão no site do banco.","Em Lançamentos, toque em [[Importar extrato]] e revise a lista: um arquivo por conta.","Marque como transferência o dinheiro que só mudou de conta.","Na aba Bancos, compare cada saldo com o do banco."],
    dica:"Uma vez por semana basta. Quanto mais tempo passa, mais difícil lembrar o que foi cada gasto."},
  {id:"rapido",aba:2,titulo:"Lançar um gasto na hora",
    passos:["Em Lançamentos, abra [[Lançamento rápido]].","Digite o valor e o nome, escolha a conta e toque em [[Lançar agora]].","Para parcelar ou pôr mais detalhes, use [[Lançamento completo]]."],
    dica:"Compra no cartão: escolha o cartão como conta, não a conta corrente."},
  {id:"importar",aba:2,titulo:"Importar o extrato do banco",
    passos:["Baixe o arquivo no site do banco. OFX ou CSV leem melhor; PDF também serve.","Em Lançamentos, toque em [[Importar extrato]] e escolha o arquivo.","Confira a [[Conta deste extrato]] no topo.","Ajuste os nomes e as categorias. Borda amarela = o app não reconheceu a categoria.","Toque em Importar."],
    dica:"Pode baixar um período que repete dias já importados: o que já está no app aparece em [[JÁ LANÇADOS]] e fica desmarcado."},
  {id:"pendentes",aba:2,titulo:"Compras pendentes, que não saíram no extrato",
    passos:["Não lance as pendentes. O valor ainda pode mudar, ou a compra pode ser cancelada.","Espere o banco confirmar e importe o próximo extrato."],
    dica:"Se você já lançou à mão, o app só reconhece a repetida com o mesmo valor e até 3 dias de diferença. Fora disso ela entra em dobro."},
  {id:"regras",aba:2,titulo:"Fazer o app acertar a categoria sozinho",
    passos:["Na importação, corrija a categoria e toque em [[+ regra]] ao lado do lançamento.","Confira o texto que a regra procura e salve.","Para ver ou apagar, use [[Regras de categoria]] em Lançamentos."],
    dica:"A regra vale para as próximas importações. Ela não muda o que já está lançado."},
  {id:"recorrentes",aba:2,titulo:"Contas que se repetem (aluguel, carro, assinatura)",
    passos:["Em Lançamentos, toque em [[Nova recorrência]] e preencha valor, conta e frequência.","Para não confirmar toda vez, abra [[Recorrentes]] e ligue [[Lançar automaticamente no dia]]."],
    dica:"Cadastre também o seu pagamento, como recorrente de receita. Sem ele, a Previsão só vê dinheiro saindo."},
  {id:"orcamento",aba:2,titulo:"Limite de gasto por semana ou por mês",
    passos:["Em Lançamentos, toque em [[Orçamento]].","Escolha a categoria e o [[Período]]. Se recebe por semana, use o semanal e diga o [[Dia do pagamento]].","Digite o limite e toque em [[Adicionar]]."],
    dica:"O “por dia” já desconta as contas recorrentes da categoria que ainda vão vencer no ciclo."},
  {id:"transferir",aba:1,titulo:"Passar dinheiro entre as suas contas",
    passos:["Na aba Bancos, desça até [[Transferência entre bancos]].","Escolha De, Para, o valor e a data, e toque em [[Transferir]]."],
    dica:"Nunca lance transferência como despesa: ela contaria como gasto, e o dinheiro não chegaria na outra conta."},
  {id:"saldo",aba:1,titulo:"O saldo do app não bate com o do banco",
    passos:["Na aba Bancos, toque no 📄 da conta para ver os lançamentos com o saldo linha a linha.","Compare com o extrato, do mais recente para trás, até achar o dia em que os dois ainda eram iguais. O erro está logo depois.","Procure: compra que faltou, lançamento repetido, transferência lançada como despesa ou conta errada."],
    dica:"Compra pendente também causa diferença, e essa se resolve sozinha."},
  {id:"bens",aba:1,titulo:"Terreno, carro, barco e dívidas",
    passos:["Na aba Bancos, em [[Bens e dívidas]], toque em [[+ Bem]] ou [[+ Dívida]].","Digite quanto vale, ou quanto falta pagar, hoje.","Atualize o valor de vez em quando."],
    dica:"Entram no patrimônio, mas não no saldo dos bancos."},
  {id:"super",aba:1,titulo:"Super e redundancy (Austrália)",
    passos:["Na aba Bancos, crie ou edite a conta e escolha o tipo [[Super (aposentadoria)]] ou [[Redundancy (Incolink, ACIRT)]].","Quando olhar o site do fundo, toque em [[Atualizar saldo]] e digite o que ele mostra.","No super, informe também quanto entrou de contribuição, e o app calcula quanto rendeu. No redundancy, ele mostra quanto entrou."],
    dica:"Sem a contribuição, o super não mostra rendimento, porque não dá para separar o que rendeu do que foi depositado."},
  {id:"paises",aba:0,titulo:"Mandar dinheiro de um país para outro",
    passos:["No Dashboard, toque em [[💱 Transferir]].","Escolha os países e as contas.","Digite quanto saiu, quanto chegou e a taxa."],
    dica:"O app lança dos dois lados. Só a taxa conta como gasto."},
  {id:"cartao",aba:3,titulo:"Cartão: comprar e pagar",
    passos:["Lance ou importe cada compra no cartão, no dia em que ela aconteceu.","Pagou? Faça uma transferência da sua conta para o cartão, na aba Bancos. A fatura baixa na hora.","Pode pagar aos poucos e antes do vencimento. O app quita a fatura mais antiga primeiro."],
    dica:"[[Pagar fatura]], na aba Cartão, faz a mesma coisa. Use só um dos dois para cada pagamento."},
  {id:"fatura",aba:3,titulo:"Já paguei e a fatura continua aberta",
    passos:["Primeiro deixe as compras do cartão em dia.","Na aba Cartão, em [[Já paguei e a fatura continua aberta]], marque os pagamentos que reconhecer e toque em [[Ligar ao cartão]].","Se não quiser procurar um por um, digite quanto o banco diz que você deve hoje e toque em [[Acertar]]."],
    dica:"Depois de acertar, não lance nem ligue pagamentos antigos: eles abateriam duas vezes. E não conte as compras pendentes no valor que digitar."},
  {id:"investir",aba:4,titulo:"Registrar compra, venda e dividendo",
    passos:["Primeira compra: [[+ Novo ativo]].","Comprou mais do mesmo ativo: ➕ no quadro dele. O preço médio é recalculado.","Vendeu: ➖ no quadro dele.","Recebeu: [[Dividendo]]."],
    dica:"Não crie o mesmo ativo duas vezes. Use o ➕."},
  {id:"conferir",aba:4,titulo:"Banco conectado: CDBs e lançamentos (Brasil)",
    passos:["O app olha o banco sozinho quando você abre. Se há CDB novo ou diferente, aparece um aviso no topo.","CDB: leia a lista e toque em [[Deixar igual ao banco]]. Dá para desfazer.","Conta: toque em [[Revisar lançamentos]], confira as categorias e importe. A tela mostra se o saldo vai ficar igual ao do banco.","O que você desmarcar não volta a aparecer.","Saldo não bate? Em Lançamentos, toque em Conferir: o app mostra de qual lançamento vem a diferença.","Para ver tudo ou buscar na hora: perfil Brasil, Investimentos, [[Renda Fixa]], quadro [[Conferir com o banco]].","Resgatou um CDB? Toque no 💵 dele no app: isso não é automático.","Outro banco: conecte e autorize no Pluggy Passport, copie o Item ID dele e cole em [[Conectar outro banco]], escolhendo a conta do app. São até 5 bancos. Se a conta é nova no app, ele traz 60 dias e calcula o saldo inicial."],
    dica:"O banco manda dado novo uma vez por dia, com valor de um dia anterior. O quadro compara os dois no mesmo dia; o total do app continua sendo o de hoje."},
  {id:"dividir",aba:7,titulo:"Dividir despesas com outra pessoa",
    passos:["Na aba Splitwise, toque em [[Novo grupo]] e passe o código para a pessoa.","Ela usa [[Entrar com código]], e você aprova.","Lancem as despesas no grupo. O app mostra quem deve para quem."]},
  {id:"relatorio",aba:8,titulo:"Ver como foi o mês",
    passos:["Na aba Relatórios, escolha o mês e toque em [[Completo]].","Para levar para o Excel, use [[Baixar CSV (Excel)]] mais abaixo."],
    dica:"Leia só depois de importar todos os extratos do mês. Antes disso o gasto parece menor do que foi."},
  {id:"previsao",aba:9,titulo:"Saber se o dinheiro vai dar",
    passos:["Na aba Previsão, escolha 3, 6 ou 12 meses e veja o [[Menor saldo]].","Ligue [[Incluir gasto do dia a dia]]. Sem isso, a previsão fica otimista.","Em “escolher categorias”, desmarque o que foi gasto único, como um visto ou a compra de um bem."],
    dica:"A previsão só é boa se as recorrentes e o seu pagamento estiverem cadastrados."},
  {id:"ese",aba:9,titulo:"Testar uma decisão antes de tomar",
    passos:["Na aba Previsão, vá até [[E se…?]].","Escolha guardar dinheiro, um novo gasto ou renda, ou mudar uma recorrente.","Compare o saldo antes e depois."],
    dica:"É só simulação: nada é lançado, e ela some quando você sai da aba."},
  {id:"backup",aba:null,titulo:"Não perder os dados",
    passos:["O app salva sozinho. Espere aparecer [[salvo na nuvem]] no topo antes de fechar.","No 🕒 ficam as cópias automáticas: uma por dia em que você abre o app, até 14. [[Restaurar]] troca os dados de hoje pelos daquele dia.","O ⬇️ baixa um arquivo com tudo. Faça isso antes de uma mudança grande."],
    dica:"Restaurar apaga o que você lançou depois da cópia."},
];
const norm=s=>String(s||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
const textoDe=t=>norm([t.titulo,...t.passos,t.dica].join(" ").replace(/\[\[|\]\]/g,""));
// Busca por todas as palavras digitadas, sem acento; título vale mais que o passo.
export function buscarAjuda(busca,temas=TEMAS){
  const ps=norm(busca).split(/\s+/).filter(Boolean);
  if(!ps.length)return temas;
  const noTitulo=t=>ps.every(p=>norm(t.titulo).includes(p));
  const ok=temas.filter(t=>{const x=textoDe(t);return ps.every(p=>x.includes(p));});
  return [...ok.filter(noTitulo),...ok.filter(t=>!noTitulo(t))];
}
