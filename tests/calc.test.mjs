// ============================================================================
// Testes da matemática do Controle Financeiro — rode: node --test tests/
// Cada teste fixa um comportamento: se uma edição futura mudar uma conta,
// o GitHub Actions marca ❌ no commit antes de você confiar no número.
// ============================================================================
import {test} from "node:test";
import assert from "node:assert/strict";
import {
  CAT_INTERNAS,_ymdC,faturaDeCompra,vencimentoDe,faturaAbertaHoje,totalPagoFatura,calcFaturaPagamentos,faturasCartao,pagamentosSoltos,ligarAoCartao,urlSerieBCB,lerSerieBCB,
  calcRFAnual,calcValorAtualRF,calcImpostoBR,calcImpostoAU,
  aporteMedio,totalProventoAgendado,diasAte,
  totaisTransacoes,periodosSuper,resumoSuper,resumoIncolink,resumoDividendos,pctDividendo,saldoSuper,totalSuper,converterEmSuper,desfazerSuper,saldoBanco,parcelaValor,parcelaData,
  calcSaldos,calcDividas,totaisPorPessoa,
  salarioMensal,converteMoeda,taxaMensalSim,simularJuros,
  semFotos,mesclarFotos,extraiFotosBase64,contemBase64,projetarFluxo,preverSaldo,gastoMedio,ocorrenciasRecorrencia,addDias,pendentesRecorrencia,separarRecorrentes,montarAgendaPush,compraAcao,vendaAcao,
  ocorrenciasSWAte,pendentesRecorrenciaSW,relatorioMensal,compararMeses,serieGastoAcumulado,extratoComSaldo,
rentabilidadeRF,serieRentabilidadeRF,composicaoAcoes,
rentabilidadeAcoesDesdeInicio,ganhoAcoesEntreSnapshots,rentabilidadeAcoes,isRFAtivo,calcValorLiquidoRF,
estaEncerrado,soAtivos,soEncerrados,encerrarInvestimento,casaProvento,proventosDoAtivo,valorMercado,mesclarSnapshot,
validaInvestimento,corretagemDeCompra,TIPOS_RF,valorAplicado,
serieProventos,resumoProventos,yieldOnCost,yieldCarteira,validaProvento,mesesEmCarteira,backfillVinculoProvento,mesDe,mesKeyDe,
sanitizaFontes,marcaFonteLegado,temDadoDeMercado,FONTES_OK,limpaDyDeFonteDuvidosa,
INDICES_RATE,
compoeFatorDiario,compoeFatorMensal,calcValorAtualRFHistorico,mesclarIPCAcomPrevia,compoeFatorMensalProRata,
posicaoRV,
grahamDefensivo,numeroGraham,precoTetoBazin,cagrLucro,checklistBuyAndHold,CHECKLIST_PADRAO,
tipoFii,metricasImovel,dyFii12m,tendenciaFii,filtraFii,FII_PADRAO,
serieRendimentosFii,resumoRendimentosFii,serieRecortada,coberturaFfoFii,
} from "../src/calc.mjs";
import {conciliar} from "../src/extrato.mjs";
import {cicloDe,orcamentoNoCiclo,compararCenario,projetarPatrimonio,somarProjecoes,sobraMensal,totalBens,bensEm,bensNoFuturo} from "../src/calc.mjs";

const aprox=(a,b,tol=0.01)=>assert.ok(Math.abs(a-b)<=tol,`esperado ~${b}, veio ${a}`);

// ── Cartão: ciclo de fatura ──────────────────────────────────────────────────
test("fatura: compra antes do fechamento entra na fatura do mês", ()=>{
  assert.equal(_ymdC(faturaDeCompra(15,"2026-03-10")),"2026-03-15");
});
test("fatura: compra NO DIA do fechamento entra naquela fatura", ()=>{
  assert.equal(_ymdC(faturaDeCompra(15,"2026-03-15")),"2026-03-15");
});
test("fatura: compra após o fechamento vai para a próxima", ()=>{
  assert.equal(_ymdC(faturaDeCompra(15,"2026-03-16")),"2026-04-15");
});
test("fatura: dezembro rola para janeiro do ano seguinte", ()=>{
  assert.equal(_ymdC(faturaDeCompra(15,"2026-12-20")),"2027-01-15");
});
test("fatura: dia 31 em fevereiro faz clamp para o último dia", ()=>{
  assert.equal(_ymdC(faturaDeCompra(31,"2026-02-10")),"2026-02-28");
});
test("vencimento: no mesmo mês quando diaVence >= diaFecha", ()=>{
  const fecha=faturaDeCompra(15,"2026-03-10");
  assert.equal(_ymdC(vencimentoDe(fecha,15,25)),"2026-03-25");
});
test("vencimento: mês seguinte quando diaVence < diaFecha", ()=>{
  const fecha=faturaDeCompra(15,"2026-03-10");
  assert.equal(_ymdC(vencimentoDe(fecha,15,5)),"2026-04-05");
});
test("vencimento: clamp de fim de mês (vence 31 após fecha 31/jan)", ()=>{
  const fecha=faturaDeCompra(31,"2026-01-10");
  assert.equal(_ymdC(vencimentoDe(fecha,31,31)),"2026-01-31");
});
test("fatura aberta hoje: antes do fechamento é a do mês", ()=>{
  assert.equal(_ymdC(faturaAbertaHoje(15,new Date(2026,6,2))),"2026-07-15");
});
test("fatura aberta hoje: depois do fechamento é a do mês seguinte", ()=>{
  assert.equal(_ymdC(faturaAbertaHoje(15,new Date(2026,6,20))),"2026-08-15");
});

// ── Cartão: pagamento de fatura ───────────────────────────────────────────────
test("pagamento de fatura: categoria é interna (não conta como receita/despesa real)", ()=>{
  assert.ok(CAT_INTERNAS.includes("Pagamento de fatura"));
});
test("totalPagoFatura: toda entrada no cartão abate, só daquele cartão", ()=>{
  const txs=[
    {tipo:"receita",categoria:"Pagamento de fatura",bancoId:"cartaoA",valor:200},
    {tipo:"receita",categoria:"Pagamento de fatura",bancoId:"cartaoA",valor:50},
    {tipo:"receita",categoria:"Pagamento de fatura",bancoId:"cartaoB",valor:999}, // outro cartão
    {tipo:"despesa",categoria:"Pagamento de fatura",bancoId:"cartaoA",valor:250}, // a perna de origem, não conta aqui
    {tipo:"receita",categoria:"Transferência",bancoId:"cartaoA",valor:1000}, // aporte feito na aba Bancos: também paga (31/12/2026)
    {tipo:"receita",categoria:"Outros",bancoId:"cartaoA",valor:30}, // estorno
  ];
  assert.equal(totalPagoFatura(txs,"cartaoA"),1280);
});
test("cascata: pagamento quita só a fatura fechada mais antiga, resto fica intacto", ()=>{
  const faturas=[
    {k:"2026-05-15",total:300,status:"anterior"},
    {k:"2026-06-15",total:400,status:"anterior"},
    {k:"2026-07-15",total:500,status:"aberta"},
  ];
  const {porFatura,creditoDisponivel}=calcFaturaPagamentos(faturas,300);
  assert.equal(porFatura[0].pago,300); assert.equal(porFatura[0].restante,0);
  assert.equal(porFatura[1].pago,0); assert.equal(porFatura[1].restante,400);
  assert.equal(porFatura[2].pago,0); assert.equal(porFatura[2].restante,500);
  assert.equal(creditoDisponivel,0);
});
test("cascata: excedente da fatura anterior abate a aberta", ()=>{
  const faturas=[
    {k:"2026-06-15",total:300,status:"anterior"},
    {k:"2026-07-15",total:500,status:"aberta"},
  ];
  const {porFatura,creditoDisponivel}=calcFaturaPagamentos(faturas,450);
  assert.equal(porFatura[0].restante,0);
  assert.equal(porFatura[1].pago,150); assert.equal(porFatura[1].restante,350);
  assert.equal(creditoDisponivel,0);
});
test("cascata: pagamento maior que todas as faturas vira crédito para a próxima", ()=>{
  const faturas=[
    {k:"2026-06-15",total:300,status:"anterior"},
    {k:"2026-07-15",total:500,status:"aberta"},
  ];
  const {porFatura,creditoDisponivel}=calcFaturaPagamentos(faturas,1000);
  assert.equal(porFatura[0].restante,0);
  assert.equal(porFatura[1].restante,0);
  assert.equal(creditoDisponivel,200);
});
test("cascata: fatura futura nunca é abatida, mesmo sobrando saldo", ()=>{
  const faturas=[
    {k:"2026-07-15",total:500,status:"aberta"},
    {k:"2026-08-15",total:600,status:"futura"},
  ];
  const {porFatura,creditoDisponivel}=calcFaturaPagamentos(faturas,1000);
  assert.equal(porFatura[1].pago,0); assert.equal(porFatura[1].restante,600);
  assert.equal(creditoDisponivel,500); // 1000 - 500 da aberta, nada vai pra futura
});
test("cascata: sem nenhum pagamento, tudo fica em aberto e sem crédito", ()=>{
  const faturas=[{k:"2026-07-15",total:500,status:"aberta"}];
  const {porFatura,creditoDisponivel}=calcFaturaPagamentos(faturas,0);
  assert.equal(porFatura[0].pago,0); assert.equal(porFatura[0].restante,500);
  assert.equal(creditoDisponivel,0);
});
test("cascata: pagamento exato zera a fatura sem sobra", ()=>{
  const faturas=[{k:"2026-07-15",total:123.45,status:"aberta"}];
  const {porFatura,creditoDisponivel}=calcFaturaPagamentos(faturas,123.45);
  assert.equal(porFatura[0].restante,0);
  assert.equal(creditoDisponivel,0);
});

// ── Renda fixa e impostos ────────────────────────────────────────────────────
test("RF anual: prefixado devolve a própria taxa", ()=>{
  assert.equal(calcRFAnual({indice:"Prefixado",taxaRF:"12"}),12);
});
test("RF anual: 102% do CDI = 102% da taxa vigente (referencia INDICES_RATE, não hardcoded)", ()=>{
  aprox(calcRFAnual({indice:"CDI",rfTipo:"pct",pctIndice:"102"}),INDICES_RATE.CDI*1.02);
});
test("RF anual: IPCA + 9 = taxa vigente do IPCA + 9 (referencia INDICES_RATE)", ()=>{
  aprox(calcRFAnual({indice:"IPCA",rfTipo:"mais",taxaRF:"9"}),INDICES_RATE.IPCA+9);
});
test("RF valor atual: 1000 prefixado 10% após 1 ano ≈ 1100", ()=>{
  const agora=new Date(2027,0,1);
  const inv={indice:"Prefixado",taxaRF:"10",valorInvestido:1000,data:"2026-01-01"};
  aprox(calcValorAtualRF(inv,agora),1100,1.5); // tolerância: ano de 365d vs bissexto
});
test("RF valor atual: nunca rende para trás (data futura → valor investido)", ()=>{
  const inv={indice:"Prefixado",taxaRF:"10",valorInvestido:1000,data:"2030-01-01"};
  aprox(calcValorAtualRF(inv,new Date(2026,0,1)),1000);
});
test("imposto BR por prazo: 22.5/20/17.5/15% e zero sobre prejuízo", ()=>{
  aprox(calcImpostoBR(100,6),22.5);
  aprox(calcImpostoBR(100,12),20);
  aprox(calcImpostoBR(100,24),17.5);
  aprox(calcImpostoBR(100,36),15);
  assert.equal(calcImpostoBR(-50,12),0);
});
test("imposto AU: 32.5% cheio antes de 12m, metade tributável após", ()=>{
  aprox(calcImpostoAU(100,6),32.5);
  aprox(calcImpostoAU(100,12),16.25);
  assert.equal(calcImpostoAU(-50,12),0);
});

// ── Preço médio (aporte) ─────────────────────────────────────────────────────
test("preço médio: 10@10 + 10@20 = 20 unidades a 15", ()=>{
  const r=aporteMedio(10,10,10,20);
  assert.equal(r.qtdTotal,20);aprox(r.pmNovo,15);aprox(r.custoTotal,300);
});
test("preço médio: posição zerada assume o preço do aporte", ()=>{
  const r=aporteMedio(0,0,5,42.5);
  assert.equal(r.qtdTotal,5);aprox(r.pmNovo,42.5);aprox(r.custoTotal,212.5);
});
test("preço médio: frações (ex.: cripto/ETF)", ()=>{
  const r=aporteMedio(0.5,100,0.25,160);
  aprox(r.qtdTotal,0.75);aprox(r.pmNovo,120);
});

// ── Proventos ────────────────────────────────────────────────────────────────
test("provento agendado: quantidade × valor/ação", ()=>{
  aprox(totalProventoAgendado({valorAcao:"0.80",quantidade:"125"}),100);
  assert.equal(totalProventoAgendado({valorAcao:"",quantidade:"10"}),0);
});
test("diasAte: hoje=0, amanhã=1, +30=30, passado=negativo, inválida=null", ()=>{
  const hoje=new Date(2026,6,2);
  assert.equal(diasAte("2026-07-02",hoje),0);
  assert.equal(diasAte("2026-07-03",hoje),1);
  assert.equal(diasAte("2026-08-01",hoje),30);
  assert.equal(diasAte("2026-07-01",hoje),-1);
  assert.equal(diasAte("",hoje),null);
});

// ── Totais com categorias internas ───────────────────────────────────────────
test("totais: Transferência/Aplicação/Resgate/Pagamento de fatura não inflam receita nem despesa", ()=>{
  const txs=[
    {tipo:"receita",valor:1000,categoria:"Salário"},
    {tipo:"despesa",valor:200,categoria:"Mercado"},
    {tipo:"despesa",valor:500,categoria:"Transferência"},
    {tipo:"receita",valor:500,categoria:"Transferência"},
    {tipo:"despesa",valor:300,categoria:"Aplicação"},
    {tipo:"receita",valor:150,categoria:"Resgate"},
    {tipo:"despesa",valor:400,categoria:"Pagamento de fatura"},
    {tipo:"receita",valor:400,categoria:"Pagamento de fatura"},
  ];
  const {receitas,despesas}=totaisTransacoes(txs);
  aprox(receitas,1000);aprox(despesas,200);
  assert.deepEqual(CAT_INTERNAS,["Transferência","Aplicação","Resgate","Pagamento de fatura"]);
});

// ── Saldo de banco ───────────────────────────────────────────────────────────
test("saldo banco: inicial + receitas − despesas, só do próprio banco", ()=>{
  const txs=[
    {bancoId:"a",tipo:"receita",valor:100},
    {bancoId:"a",tipo:"despesa",valor:30},
    {bancoId:"b",tipo:"despesa",valor:999},
  ];
  aprox(saldoBanco({id:"a",saldoInicial:50},txs),120);
  aprox(saldoBanco({id:"c",saldoInicial:10},txs),10);
});

// ── Parcelamento ─────────────────────────────────────────────────────────────
test("parcelas: 100 em 3 = 33.33+33.33+33.34 (fecha exato)", ()=>{
  aprox(parcelaValor(100,3,0),33.33);
  aprox(parcelaValor(100,3,1),33.33);
  aprox(parcelaValor(100,3,2),33.34);
  const soma=[0,1,2].reduce((s,k)=>s+parcelaValor(100,3,k),0);
  aprox(soma,100);
});
test("parcelas: soma sempre fecha o total (10 em 3)", ()=>{
  const soma=[0,1,2].reduce((s,k)=>s+parcelaValor(10,3,k),0);
  aprox(soma,10);
});
test("parcela data: preserva o dia mês a mês", ()=>{
  assert.equal(parcelaData("2026-01-15",0),"2026-01-15");
  assert.equal(parcelaData("2026-01-15",2),"2026-03-15");
});
test("parcela data: dia 31 faz clamp em fevereiro e vira o ano", ()=>{
  assert.equal(parcelaData("2026-01-31",1),"2026-02-28");
  assert.equal(parcelaData("2026-11-15",2),"2027-01-15");
});

// ── Splitwise ────────────────────────────────────────────────────────────────
const grupo={
  membros:[{nome:"Leo"},{nome:"Carol"}],
  despesas:[
    {pagoPor:"Leo",valor:100,divisao:[{nome:"Leo",valor:50},{nome:"Carol",valor:50}]},
    {pagoPor:"Carol",valor:40,divisao:[{nome:"Leo",valor:20},{nome:"Carol",valor:20}]},
  ],
  pagamentos:[],
};
test("splitwise saldos: quem pagou mais fica positivo", ()=>{
  const s=calcSaldos(grupo);
  aprox(s.Leo,30);aprox(s.Carol,-30);
});
test("splitwise dívidas: liquidação mínima Carol→Leo 30", ()=>{
  const d=calcDividas(grupo);
  assert.equal(d.length,1);
  assert.equal(d[0].de,"Carol");assert.equal(d[0].para,"Leo");aprox(d[0].valor,30);
});
test("splitwise: pagamento de acerto zera as dívidas", ()=>{
  const quitado={...grupo,pagamentos:[{de:"Carol",para:"Leo",valor:30}]};
  assert.equal(calcDividas(quitado).length,0);
});
test("splitwise: divisão em formato string divide por igual", ()=>{
  const g={membros:[{nome:"A"},{nome:"B"}],despesas:[{pagoPor:"A",valor:90,divisao:["A","B"]}],pagamentos:[]};
  const s=calcSaldos(g);
  aprox(s.A,45);aprox(s.B,-45);
});
test("splitwise totais: pagou vs consumiu por pessoa", ()=>{
  const t=totaisPorPessoa(grupo);
  aprox(t.Leo.pagou,100);aprox(t.Leo.consumiu,70);
  aprox(t.Carol.pagou,40);aprox(t.Carol.consumiu,70);
});
test("splitwise: grupo vazio não explode", ()=>{
  assert.deepEqual(calcSaldos(null),{});
  assert.deepEqual(calcDividas({membros:[],despesas:[],pagamentos:[]}),[]);
});

// ── Salário mensal ───────────────────────────────────────────────────────────
test("salário: semanal 1875 = 8125/mês (×52÷12, não ×4)", ()=>{
  aprox(salarioMensal(1875,"semanal"),8125);
});
test("salário: quinzenal ×26÷12, anual ÷12, mensal direto, inválido=0", ()=>{
  aprox(salarioMensal(1000,"quinzenal"),2166.67);
  aprox(salarioMensal(120000,"anual"),10000);
  aprox(salarioMensal(5000,"mensal"),5000);
  assert.equal(salarioMensal(0,"semanal"),0);
  assert.equal(salarioMensal(null,"mensal"),0);
});

// ── Câmbio ───────────────────────────────────────────────────────────────────
const cambio={brl:1,aud:3.7,usd:5.4}; // 1 AUD = 3.7 BRL, 1 USD = 5.4 BRL
test("câmbio: perfil AU para BRL multiplica pela taxa", ()=>{
  aprox(converteMoeda(100,"au","BRL",cambio),370);
});
test("câmbio: BRL para AUD divide pela taxa", ()=>{
  aprox(converteMoeda(370,"br","AUD",cambio),100);
});
test("câmbio: au→USD passa por BRL (100×3.7÷5.4)", ()=>{
  aprox(converteMoeda(100,"au","USD",cambio),68.52,0.01);
});
test("câmbio: sem tabela devolve null (não inventa número)", ()=>{
  assert.equal(converteMoeda(100,"au","BRL",null),null);
});

// ── Simulador de juros compostos ─────────────────────────────────────────────
test("simulador: sem aportes, 1%/mês por 12m = ini×1.01^12", ()=>{
  const r=simularJuros(1000,0,12,0.01);
  aprox(r.saldo,1000*Math.pow(1.01,12),0.01);
});
test("simulador: taxa zero acumula só os aportes", ()=>{
  const r=simularJuros(0,100,10,0);
  aprox(r.saldo,1000);aprox(r.rendimento,0);aprox(r.aportado,1000);
});
test("simulador: último ponto do gráfico é o mês final", ()=>{
  const r=simularJuros(500,50,24,0.005);
  assert.equal(r.pts[r.pts.length-1].mes,24);
  assert.equal(r.pts[0].mes,0);
});
test("taxa mensal: fixa 1% → 0.01; 102% CDI vira taxa mensal equivalente", ()=>{
  aprox(taxaMensalSim("fixo","1"),0.01);
  aprox(taxaMensalSim("pct",null,"CDI","102"),Math.pow(1+(INDICES_RATE.CDI*1.02)/100,1/12)-1,0.0001);
});

// ── Backup: fotos fora do snapshot, de volta ao restaurar ────────────────────
const dadosComFoto={br:{transacoes:[{id:"t1",valor:50,nfImg:"data:image/jpeg;base64,AAAA"},{id:"t2",valor:30}],bancos:[{id:"b1"}]},au:{transacoes:[]}};
test("backup semFotos: remove nfImg mas preserva valores e estrutura", ()=>{
  const s=semFotos(dadosComFoto);
  assert.equal(s.br.transacoes[0].nfImg,null);
  assert.equal(s.br.transacoes[0].valor,50);
  assert.equal(s.br.bancos.length,1);
  // não muta o original
  assert.equal(dadosComFoto.br.transacoes[0].nfImg,"data:image/jpeg;base64,AAAA");
});
test("backup mesclarFotos: devolve a foto pela transação (id) ao restaurar", ()=>{
  const restaurado=mesclarFotos(semFotos(dadosComFoto),dadosComFoto);
  assert.equal(restaurado.br.transacoes[0].nfImg,"data:image/jpeg;base64,AAAA");
  assert.equal(restaurado.br.transacoes[1].nfImg,undefined);
});
test("backup: transação que só existe no backup fica sem foto (sem inventar)", ()=>{
  const backup={br:{transacoes:[{id:"tX",valor:10,nfImg:null}]}};
  const r=mesclarFotos(backup,dadosComFoto);
  assert.equal(r.br.transacoes[0].nfImg,null);
});
test("mesclarFotos: prefere nfPath (Storage) e não ressuscita base64 por cima", ()=>{
  const atual={br:{transacoes:[{id:"t1",valor:50,nfPath:"u/t1.jpg"}]}};
  const r=mesclarFotos({br:{transacoes:[{id:"t1",valor:50}]}},atual);
  assert.equal(r.br.transacoes[0].nfPath,"u/t1.jpg");
  assert.equal(r.br.transacoes[0].nfImg,undefined);   // referência, nunca imagem
});

// ── Trava anti-base64 (incidente de 2,82MB, 29/06-11/07/2026) ────────────────
test("extraiFotosBase64: tira o data-URL do payload e DEVOLVE a foto", ()=>{
  const {limpo,fotos}=extraiFotosBase64(dadosComFoto);
  // a foto sai do payload…
  assert.equal(limpo.br.transacoes[0].nfImg,null);
  assert.equal(contemBase64(limpo),false);
  // …mas NÃO é jogada fora: quem chama precisa dela para enfileirar antes de gravar.
  // Limpar sem devolver seria perder a nota fiscal do usuário em silêncio.
  assert.equal(fotos.length,1);
  assert.deepEqual({...fotos[0]},{perfil:"br",txId:"t1",dataUrl:"data:image/jpeg;base64,AAAA"});
  assert.equal(limpo.br.transacoes[0].nfPendente,true); // a tela mostra "aguardando envio"
  assert.equal(limpo.br.transacoes[0].valor,50);        // resto intacto
  assert.equal(dadosComFoto.br.transacoes[0].nfImg,"data:image/jpeg;base64,AAAA"); // não muta
});
test("extraiFotosBase64: nfPath e null passam intocados — só data: sai", ()=>{
  const all={br:{transacoes:[
    {id:"a",nfPath:"u/a.jpg"},          // já migrada
    {id:"b",nfImg:null},                // os 161 campos legados de hoje
    {id:"c"},                           // sem campo nenhum
    {id:"d",nfImg:"https://x/y.jpg"},   // URL, não base64
  ]}};
  const {limpo,fotos}=extraiFotosBase64(all);
  assert.equal(fotos.length,0);
  assert.equal(limpo.br,all.br);        // sem mudança = mesma referência, sem cópia inútil
  assert.equal(limpo.br.transacoes[0].nfPath,"u/a.jpg");
  assert.equal(limpo.br.transacoes[3].nfImg,"https://x/y.jpg");
});
test("extraiFotosBase64: pega foto em QUALQUER perfil, não só no primeiro", ()=>{
  const all={br:{transacoes:[{id:"x"}]},au:{transacoes:[{id:"y",nfImg:"data:image/png;base64,BBBB"}]}};
  const {limpo,fotos}=extraiFotosBase64(all);
  assert.equal(fotos.length,1);
  assert.equal(fotos[0].perfil,"au");
  assert.equal(contemBase64(limpo),false);
});
test("extraiFotosBase64: sobrevive a perfil corrompido sem derrubar o save", ()=>{
  // um save que joga exceção deixa o dado só no aparelho — a trava não pode ser
  // o motivo de a nuvem parar de receber.
  const {limpo,fotos}=extraiFotosBase64({br:null,au:"lixo",us:[1,2],ok:{transacoes:[{id:"z",nfImg:"data:image/jpeg;base64,CCCC"}]}});
  assert.equal(fotos.length,1);
  assert.equal(limpo.br,null);
  assert.equal(limpo.au,"lixo");
  assert.equal(contemBase64(limpo),false);
});
test("contemBase64: detecta o que a trava tem que barrar", ()=>{
  assert.equal(contemBase64(dadosComFoto),true);
  assert.equal(contemBase64({br:{transacoes:[{id:"a",nfPath:"u/a.jpg"}]}}),false);
  assert.equal(contemBase64({}),false);
  assert.equal(contemBase64(null),false);
});

// ── Projeção de fluxo de caixa ───────────────────────────────────────────────
test("projeção: sem eventos o saldo fica constante", ()=>{
  const p=projetarFluxo({saldoHoje:1000,hojeStr:"2026-07-04",dias:90});
  aprox(p.d90,1000);aprox(p.minimo.saldo,1000);
});
test("projeção: tx futura entra na data; passada e além do horizonte não", ()=>{
  const txs=[
    {tipo:"despesa",valor:100,data:"2026-07-14"},   // +10d
    {tipo:"despesa",valor:999,data:"2026-07-01"},   // passado
    {tipo:"despesa",valor:999,data:"2026-12-01"},   // além de 90d
  ];
  const p=projetarFluxo({saldoHoje:1000,hojeStr:"2026-07-04",dias:90,txs});
  aprox(p.d30,900);aprox(p.d90,900);
});
test("projeção: recorrência mensal ocorre ~3x em 90 dias", ()=>{
  const p=projetarFluxo({saldoHoje:0,hojeStr:"2026-07-04",dias:90,recorrencias:[{id:"r1",tipo:"despesa",valor:100,frequencia:"mensal",dia:10}]});
  aprox(p.d90,-300);
});
test("projeção: recorrência já lançada naquela data não conta 2x", ()=>{
  const txs=[{tipo:"despesa",valor:100,data:"2026-07-10",recorrenciaId:"r1"}];
  const p=projetarFluxo({saldoHoje:0,hojeStr:"2026-07-04",dias:90,txs,recorrencias:[{id:"r1",tipo:"despesa",valor:100,frequencia:"mensal",dia:10}]});
  aprox(p.d90,-300); // 1 lançada + 2 projetadas (ago, set) — não 4
});
test("projeção: salário distribui o mensal por dia (×12÷365)", ()=>{
  const p=projetarFluxo({saldoHoje:0,hojeStr:"2026-07-04",dias:30,salarioMes:3650});
  aprox(p.d30,3650*12/365*30,0.01);
});
test("projeção: detecta o vale (mínimo) mesmo com recuperação depois", ()=>{
  const txs=[{tipo:"despesa",valor:500,data:"2026-07-10"},{tipo:"receita",valor:800,data:"2026-07-20"}];
  const p=projetarFluxo({saldoHoje:100,hojeStr:"2026-07-04",dias:90,txs});
  aprox(p.minimo.saldo,-400);assert.equal(p.minimo.data,"2026-07-10");aprox(p.d90,400);
});
test("recorrência semanal: ~13 ocorrências em 90 dias", ()=>{
  const oc=ocorrenciasRecorrencia({frequencia:"semanal",diaSemana:5},"2026-07-04",90);
  assert.ok(oc.length===12||oc.length===13,`veio ${oc.length}`);
});
test("recorrência mensal dia 31: clampa fevereiro", ()=>{
  const oc=ocorrenciasRecorrencia({frequencia:"mensal",dia:31},"2026-01-15",60);
  assert.ok(oc.includes("2026-01-31")&&oc.includes("2026-02-28"),oc.join(","));
});

// ── Importação: duplicatas ───────────────────────────────────────────────────
test("import: duplicata exata (data+valor+tipo, mesmo banco) é marcada", ()=>{
  const r=conciliar([{data:"2026-07-01",tipo:"despesa",valor:45.27}],[{data:"2026-07-01",tipo:"despesa",valor:45.27,bancoId:"b1"}],"b1");
  assert.equal(r[0].dup,true);
});
test("import: mesmo dia/valor mas tipo diferente NÃO é duplicata", ()=>{
  const r=conciliar([{data:"2026-07-01",tipo:"receita",valor:45.27}],[{data:"2026-07-01",tipo:"despesa",valor:45.27,bancoId:"b1"}],"b1");
  assert.equal(r[0].dup,false);
});
test("import: consumo por contagem — 2 pedágios iguais, 1 já lançado → 1 dup + 1 novo", ()=>{
  const cands=[{data:"2026-07-01",tipo:"despesa",valor:8.9},{data:"2026-07-01",tipo:"despesa",valor:8.9}];
  const r=conciliar(cands,[{data:"2026-07-01",tipo:"despesa",valor:8.9,bancoId:"b1"}],"b1");
  assert.deepEqual(r.map(x=>x.dup).sort(),[false,true]);
});
test("import: lançamento igual em OUTRO banco não bloqueia", ()=>{
  const r=conciliar([{data:"2026-07-01",tipo:"despesa",valor:45.27}],[{data:"2026-07-01",tipo:"despesa",valor:45.27,bancoId:"mastercard"}],"commbank");
  assert.equal(r[0].dup,false);
});
test("import: lançamento manual SEM banco conta como duplicata (conservador)", ()=>{
  const r=conciliar([{data:"2026-07-01",tipo:"despesa",valor:45.27}],[{data:"2026-07-01",tipo:"despesa",valor:45.27,bancoId:null}],"commbank");
  assert.equal(r[0].dup,true);
});
test("import: centavos — 45.271 e 45.27 casam (arredonda a centavo)", ()=>{
  const r=conciliar([{data:"2026-07-01",tipo:"despesa",valor:45.271}],[{data:"2026-07-01",tipo:"despesa",valor:45.27,bancoId:"b1"}],"b1");
  assert.equal(r[0].dup,true);
});

// ── Push: agenda de avisos ───────────────────────────────────────────────────
test("agenda push: provento hoje e em 5 dias entram; em 20 dias não (janela 7)", ()=>{
  const ev=montarAgendaPush({hojeStr:"2026-07-04",proventosAgendados:[
    {ticker:"ITUB4",dataPagamento:"2026-07-04"},
    {ticker:"NAB",dataPagamento:"2026-07-09"},
    {ticker:"BBAS3",dataPagamento:"2026-07-24"},
  ]});
  assert.deepEqual(ev.map(e=>e.notify_on),["2026-07-04","2026-07-09"]);
  assert.ok(ev[0].titulo.includes("ITUB4"));
});
test("agenda push: recorrência de DESPESA na janela entra; RECEITA não notifica", ()=>{
  const ev=montarAgendaPush({hojeStr:"2026-07-04",recorrencias:[
    {id:"r1",tipo:"despesa",descricao:"Aluguel",frequencia:"mensal",dia:8},
    {id:"r2",tipo:"receita",descricao:"Salário",frequencia:"mensal",dia:8},
  ]});
  assert.equal(ev.length,1);
  assert.equal(ev[0].notify_on,"2026-07-08");
  assert.ok(ev[0].titulo.includes("Aluguel"));
});
test("agenda push: ordena por data (provento + recorrente misturados)", ()=>{
  const ev=montarAgendaPush({hojeStr:"2026-07-04",
    proventosAgendados:[{ticker:"X",dataPagamento:"2026-07-10"}],
    recorrencias:[{id:"r1",tipo:"despesa",descricao:"Luz",frequencia:"mensal",dia:6}]});
  assert.deepEqual(ev.map(e=>e.notify_on),["2026-07-06","2026-07-10"]);
});

// ── Compra/venda com corretagem (números REAIS das notas de 08/07/2026) ─────
// Convenção da corretora: PM = média de EXECUÇÃO; corretagem vira despesa à parte.
test("compra real (NAB): PM fica $39,585 (igual à corretora); $359,27 saem da conta", ()=>{
  const r=compraAcao(0,0,9,39.585,3);
  aprox(r.pmNovo,39.585,0.0001);   // corretagem NÃO entra no PM
  aprox(r.investido,356.27,0.01);  // vai para a posição (Aplicação)
  aprox(r.totalPago,359.27,0.01);  // débito real na conta
});
test("aporte real (NAB): 15@37,89 + 9@39,585 → PM $38,53 (média de execução)", ()=>{
  const r=compraAcao(15,37.890,9,39.585,3);
  aprox(r.qtdTotal,24);
  aprox(r.pmNovo,(15*37.890+9*39.585)/24,0.0001);
});
test("venda real (BRE): bruto $388,55 vira Resgate; líquido $385,55 entra na conta", ()=>{
  const r=vendaAcao(95,4.30,95,4.09,3);
  aprox(r.recebidoBruto,388.55);
  aprox(r.recebidoLiquido,385.55);
  assert.equal(r.vendeuTudo,true);
  // ANTES de 13/08/2026 este teste esperava -19,95 (lucro BRUTO, sem a
  // corretagem de $3). `resultado` agora desconta a corretagem, porque é ele
  // que é gravado em vendas[] e vira ganho realizado — o bruto superestimava.
  aprox(r.resultado,388.55-95*4.30-3);   // -22,95
  aprox(r.corretagem,3);
  // caixa e lucro continuam diferentes, e devem: a diferença é o custo de
  // aquisição, não mais a corretagem.
  aprox(r.recebidoLiquido-r.resultado,r.custoVendido);
});
test("venda parcial: PM inalterado, quantidade cai, resultado certo", ()=>{
  const r=vendaAcao(20,10,5,12,1);
  aprox(r.qtdRestante,15);aprox(r.recebidoBruto,60);aprox(r.recebidoLiquido,59);
  aprox(r.resultado,9);            // 60 − 50 − 1 (era 10, sem a corretagem)
  assert.equal(r.vendeuTudo,false);
});
test("vendaAcao: sem corretagem, resultado e o cálculo antigo coincidem", ()=>{
  // garante que a mudança de 13/08 só afeta quem paga corretagem
  const r=vendaAcao(20,10,5,12,0);
  aprox(r.resultado,10);
  aprox(r.recebidoLiquido,r.recebidoBruto);
});
test("vendaAcao: corretagem inválida não vira NaN no resultado", ()=>{
  for(const c of [undefined,null,NaN,"abc"]){
    const r=vendaAcao(20,10,5,12,c);
    aprox(r.resultado,10);aprox(r.corretagem,0);
  }
});
test("compra sem corretagem = preço médio clássico (compatível com aporteMedio)", ()=>{
  const a=compraAcao(10,10,10,20,0),b=aporteMedio(10,10,10,20);
  aprox(a.pmNovo,b.pmNovo);aprox(a.custoTotal,b.custoTotal);
});
test("venda maior que a posição: vende só o que existe", ()=>{
  const r=vendaAcao(5,10,99,10,0);
  aprox(r.qtdRestante,0);aprox(r.recebidoBruto,50);
});

// ── Posição de renda variável: uma fonte da verdade pro card ─────────────────
// Bug real, 23/07/2026 (CXSE3): o card mostrava +34,8% quando os próprios
// números do card davam 24,6%. O ganho em R$ usava qtd×PM (certo), mas a %
// dividia pelo campo GRAVADO valorInvestido — que ficava podre depois de uma
// edição manual (saveInv preservava o valorInvestido antigo ao editar ação).
// posicaoRV ignora valorInvestido de propósito: custo de RV é SEMPRE qtd×PM.
test("posicaoRV: reproduz o card do CXSE3 — % correta mesmo com valorInvestido podre", ()=>{
  const inv={quantidade:140,precoMedio:17.99,valorAtual:3138.80,valorInvestido:1782.18};
  // Sanidade do diagnóstico: o cálculo ANTIGO (lucro ÷ valorInvestido gravado)
  // dava exatamente os 34,8% da tela — confirma a engenharia reversa.
  const lucro=3138.80-140*17.99;
  aprox(lucro/inv.valorInvestido*100,34.8,0.05);
  // Comportamento correto: denominador é qtd×PM, sempre.
  const P=posicaoRV(inv);
  aprox(P.custo,2518.60);
  aprox(P.atual,3138.80);
  aprox(P.lucro,620.20);
  aprox(P.pct,24.6,0.05);
});
test("posicaoRV: os outros 4 ativos reais continuam com a % de hoje (regressão)", ()=>{
  aprox(posicaoRV({quantidade:385,precoMedio:20.00,valorAtual:385*21.09}).pct,5.45,0.05); // BBAS3
  aprox(posicaoRV({quantidade:15,precoMedio:6.88,valorAtual:15*5.38}).pct,-21.8,0.05);    // CSNA3
  aprox(posicaoRV({quantidade:57,precoMedio:40.39,valorAtual:57*42.90}).pct,6.2,0.05);    // ITUB4
  aprox(posicaoRV({quantidade:300,precoMedio:14.70,valorAtual:300*14.95}).pct,1.7,0.05);  // CPLE3
});
test("posicaoRV: sem valorAtual (preço nunca buscado), atual=custo e ganho zero", ()=>{
  const P=posicaoRV({quantidade:10,precoMedio:5});
  aprox(P.custo,50);aprox(P.atual,50);aprox(P.lucro,0);aprox(P.pct,0);
});
test("posicaoRV: ativo legado sem PM (tipo 'Outros' só com valor) usa o fallback antigo", ()=>{
  const P=posicaoRV({quantidade:1,precoMedio:0,valorInvestido:5000,valorAtual:5300});
  aprox(P.custo,5000);aprox(P.lucro,300);aprox(P.pct,6,0.01);
});
test("posicaoRV: quantidade/PM zerados e sem valorInvestido não dividem por zero", ()=>{
  const P=posicaoRV({quantidade:0,precoMedio:0,valorAtual:100});
  aprox(P.custo,0);aprox(P.pct,0);
});

// ── Splitwise recorrente ─────────────────────────────────────────────────────
test("recorrência SW semanal: do início até hoje, de 7 em 7", ()=>{
  const d=ocorrenciasSWAte("2026-07-01","semanal","2026-07-22");
  assert.deepEqual(d,["2026-07-01","2026-07-08","2026-07-15","2026-07-22"]);
});
test("recorrência SW quinzenal: de 14 em 14 dias", ()=>{
  const d=ocorrenciasSWAte("2026-07-01","quinzenal","2026-08-01");
  assert.deepEqual(d,["2026-07-01","2026-07-15","2026-07-29"]);
});
test("recorrência SW mensal: mesmo dia, vira o ano", ()=>{
  const d=ocorrenciasSWAte("2026-11-05","mensal","2027-01-10");
  assert.deepEqual(d,["2026-11-05","2026-12-05","2027-01-05"]);
});
test("recorrência SW mensal dia 31: clampa fevereiro (não pula o mês)", ()=>{
  const d=ocorrenciasSWAte("2026-01-31","mensal","2026-03-31");
  assert.deepEqual(d,["2026-01-31","2026-02-28","2026-03-31"]);
});
test("recorrência SW: início no futuro não gera nada", ()=>{
  assert.deepEqual(ocorrenciasSWAte("2026-08-01","mensal","2026-07-09"),[]);
});
test("pendentes: pula as já lançadas (anti-duplicata) e respeita pausada", ()=>{
  const rec={id:"r1",inicio:"2026-07-01",frequencia:"semanal"};
  const feitas=new Set(["r1|2026-07-01","r1|2026-07-08"]);
  assert.deepEqual(pendentesRecorrenciaSW(rec,"2026-07-15",feitas),["2026-07-15"]);
  assert.deepEqual(pendentesRecorrenciaSW({...rec,pausada:true},"2026-07-15",new Set()),[]);
});
test("pendentes: sem nada lançado devolve todas as vencidas", ()=>{
  const rec={id:"r2",inicio:"2026-06-10",frequencia:"mensal"};
  assert.deepEqual(pendentesRecorrenciaSW(rec,"2026-08-09",new Set()),["2026-06-10","2026-07-10"]);
});

// ── Recorrência dos Lançamentos: primeira parcela (inicio) ───────────────────
test("recorrência com início futuro: nada projetado antes da primeira parcela", ()=>{
  const oc=ocorrenciasRecorrencia({frequencia:"mensal",inicio:"2026-08-15"},"2026-07-09",90);
  assert.deepEqual(oc,["2026-08-15","2026-09-15"]);
});
test("recorrência quinzenal com âncora: exata de 14 em 14 a partir do início", ()=>{
  const oc=ocorrenciasRecorrencia({frequencia:"quinzenal",inicio:"2026-07-10"},"2026-07-09",30);
  assert.deepEqual(oc,["2026-07-10","2026-07-24","2026-08-07"]);
});
test("recorrência semanal com âncora: mantém o dia da semana do início", ()=>{
  const oc=ocorrenciasRecorrencia({frequencia:"semanal",inicio:"2026-07-06"},"2026-07-09",14);
  assert.deepEqual(oc,["2026-07-13","2026-07-20"]); // segundas
});
test("recorrência SEM início (legado): comportamento antigo preservado", ()=>{
  const oc=ocorrenciasRecorrencia({frequencia:"mensal",dia:10},"2026-07-04",90);
  assert.ok(oc.includes("2026-07-10")&&oc.includes("2026-08-10"));
});

// ── Relatório mensal ─────────────────────────────────────────────────────────
const txsJun=[
  {tipo:"receita",valor:8000,categoria:"Salário",data:"2026-06-05"},
  {tipo:"despesa",valor:1600,categoria:"Moradia",descricao:"Aluguel",data:"2026-06-01"},
  {tipo:"despesa",valor:400,categoria:"Mercado",descricao:"Woolworths",data:"2026-06-10"},
  {tipo:"despesa",valor:300,categoria:"Mercado",descricao:"Coles",data:"2026-06-20"},
  {tipo:"despesa",valor:500,categoria:"Transferência",descricao:"interna",data:"2026-06-15"},
  {tipo:"despesa",valor:999,categoria:"Mercado",descricao:"fora do mês",data:"2026-07-02"},
];
test("relatório: totais do mês certos (internas e outros meses fora)", ()=>{
  const R=relatorioMensal({mesKey:"2026-06",transacoes:txsJun});
  aprox(R.receitas,8000);aprox(R.despesas,2300);aprox(R.saldoMes,5700);
});
test("relatório: top categorias ordenado com percentual", ()=>{
  const R=relatorioMensal({mesKey:"2026-06",transacoes:txsJun});
  assert.equal(R.topCategorias[0].categoria,"Moradia");
  aprox(R.topCategorias[1].total,700); // Mercado somado
  aprox(R.topCategorias[0].pct,1600/2300*100,0.01);
  assert.equal(R.topLancamentos[0].descricao,"Aluguel");
});
test("relatório RF: rendimento do mês + acumulado (prefixado, determinístico)", ()=>{
  const inv={tipo:"Renda Fixa",indice:"Prefixado",taxaRF:"12",valorInvestido:10000,data:"2026-01-01",descricao:"CDB"};
  const R=relatorioMensal({mesKey:"2026-06",transacoes:[],investimentos:[inv]});
  const vIni=calcValorAtualRF(inv,new Date(2026,4,31)), vFim=calcValorAtualRF(inv,new Date(2026,5,30));
  aprox(R.rf[0].rendMes,vFim-vIni,0.01);
  aprox(R.rf[0].acumulado,vFim-10000,0.01);
  assert.ok(R.rf[0].rendMes>90&&R.rf[0].rendMes<105); // ~12%a.a. ≈ ~0,95%/mês
});
test("relatório ações: ganho do mês desconta aporte e soma venda", ()=>{
  const inv={id:"a1",ticker:"NAB",aportes:[{data:"2026-06-10",quantidade:5,preco:40}],vendas:[{data:"2026-06-20",quantidade:2,preco:42}]};
  const R=relatorioMensal({mesKey:"2026-06",investimentos:[inv],
    snapIni:[{id:"a1",ticker:"NAB",quantidade:20,valorAtual:800}],
    snapFim:[{id:"a1",ticker:"NAB",quantidade:23,valorAtual:966}]});
  // 966 − 800 − 200(aporte) + 84(venda) = 50 de valorização real
  aprox(R.acoes[0].ganho,50);
  assert.equal(R.temBaseAcoes,true);
});
test("relatório ações: ativo novo no mês fica sem base (ganho null)", ()=>{
  const R=relatorioMensal({mesKey:"2026-06",investimentos:[],snapIni:[],snapFim:[{id:"n1",ticker:"BHP",quantidade:10,valorAtual:400}]});
  assert.equal(R.acoes[0].ganho,null);
  assert.equal(R.acoes[0].novo,true);
});
test("relatório: sem snapshots, seção de ações fica vazia e sinalizada", ()=>{
  const R=relatorioMensal({mesKey:"2026-06",transacoes:txsJun});
  assert.equal(R.temBaseAcoes,false);
  assert.equal(R.acoes.length,0);
});
test("agenda push: dia 1 do próximo mês entra na janela com o relatório", ()=>{
  const ev=montarAgendaPush({hojeStr:"2026-07-28",dias:7});
  assert.ok(ev.some(e=>e.notify_on==="2026-08-01"&&e.titulo.includes("📊")));
});
test("agenda push: no próprio dia 1 o aviso do relatório sai hoje", ()=>{
  const ev=montarAgendaPush({hojeStr:"2026-08-01",dias:7});
  assert.ok(ev.some(e=>e.notify_on==="2026-08-01"&&e.titulo.includes("📊")));
});

// ── Relatório v2: fixos/variáveis, poupança e comparação mensal ─────────────
test("relatório v2: fixos (recorrentes) vs variáveis e taxa de poupança", ()=>{
  const txs=[
    {tipo:"receita",valor:8000,categoria:"Salário",data:"2026-06-05"},
    {tipo:"despesa",valor:1600,categoria:"Moradia",data:"2026-06-01",recorrenciaId:"r1"},
    {tipo:"despesa",valor:700,categoria:"Mercado",data:"2026-06-10"},
  ];
  const R=relatorioMensal({mesKey:"2026-06",transacoes:txs});
  aprox(R.fixos,1600);aprox(R.variaveis,700);
  aprox(R.poupancaPct,(8000-2300)/8000*100,0.01);
});
test("relatório v2: sem receita, poupança é null (não divide por zero)", ()=>{
  const R=relatorioMensal({mesKey:"2026-06",transacoes:[{tipo:"despesa",valor:100,categoria:"X",data:"2026-06-01"}]});
  assert.equal(R.poupancaPct,null);
});
test("comparação mensal: deltas e percentuais certos", ()=>{
  const jun=relatorioMensal({mesKey:"2026-06",transacoes:[
    {tipo:"receita",valor:8000,categoria:"Salário",data:"2026-06-05"},
    {tipo:"despesa",valor:2000,categoria:"Mercado",data:"2026-06-10"}]});
  const jul=relatorioMensal({mesKey:"2026-07",transacoes:[
    {tipo:"receita",valor:8800,categoria:"Salário",data:"2026-07-05"},
    {tipo:"despesa",valor:1500,categoria:"Mercado",data:"2026-07-10"}]});
  const c=compararMeses(jul,jun);
  assert.equal(c.temBase,true);
  aprox(c.receitas.delta,800);aprox(c.receitas.pct,10);
  aprox(c.despesas.delta,-500);aprox(c.despesas.pct,-25);
  aprox(c.categorias["Mercado"].pct,-25);
});
test("comparação mensal: categoria nova no mês fica sem percentual (pct null)", ()=>{
  const ant=relatorioMensal({mesKey:"2026-06",transacoes:[{tipo:"despesa",valor:100,categoria:"A",data:"2026-06-01"}]});
  const atu=relatorioMensal({mesKey:"2026-07",transacoes:[{tipo:"despesa",valor:50,categoria:"NOVA",data:"2026-07-01"}]});
  const c=compararMeses(atu,ant);
  assert.equal(c.categorias["NOVA"].pct,null);
  aprox(c.categorias["NOVA"].delta,50);
});
test("comparação mensal: sem mês anterior, temBase é false e deltas contra zero", ()=>{
  const atu=relatorioMensal({mesKey:"2026-07",transacoes:[{tipo:"receita",valor:100,categoria:"S",data:"2026-07-01"}]});
  const c=compararMeses(atu,null);
  assert.equal(c.temBase,false);
  aprox(c.receitas.delta,100);
  assert.equal(c.receitas.pct,null);
});

// ── Curva de gasto acumulado ─────────────────────────────────────────────────
test("gasto acumulado: soma dia a dia, ignora internas, fecha no total do mês", ()=>{
  const txs=[
    {tipo:"despesa",valor:100,categoria:"Mercado",data:"2026-06-05"},
    {tipo:"despesa",valor:50,categoria:"Lazer",data:"2026-06-05"},
    {tipo:"despesa",valor:200,categoria:"Moradia",data:"2026-06-20"},
    {tipo:"despesa",valor:999,categoria:"Aplicação",data:"2026-06-10"},
    {tipo:"receita",valor:5000,categoria:"Salário",data:"2026-06-01"},
  ];
  const s=serieGastoAcumulado(txs,"2026-06");
  assert.equal(s.length,30);              // junho tem 30 dias
  aprox(s[3].acumulado,0);                // dia 4: nada ainda
  aprox(s[4].acumulado,150);              // dia 5: 100+50
  aprox(s[18].acumulado,150);             // dia 19: inalterado
  aprox(s[29].acumulado,350);             // fim do mês = total (sem a interna)
});
test("gasto acumulado: fevereiro tem 28 pontos e mês vazio é linha zero", ()=>{
  const s=serieGastoAcumulado([],"2026-02");
  assert.equal(s.length,28);
  aprox(s[27].acumulado,0);
});

// ── Extrato com saldo corrente ───────────────────────────────────────────────
test("extrato: saldo linha a linha; a linha mais recente fecha com saldoBancoCalc", ()=>{
  const banco={id:"b1",nome:"NAB",saldoInicial:1000};
  const txs=[
    {id:"t1",tipo:"despesa",valor:200,bancoId:"b1",data:"2026-07-05",descricao:"Mercado"},
    {id:"t2",tipo:"receita",valor:3000,bancoId:"b1",data:"2026-07-01",descricao:"Salário"},
    {id:"t3",tipo:"despesa",valor:50,bancoId:"b1",data:"2026-07-05",descricao:"Uber"},
    {id:"t4",tipo:"despesa",valor:999,bancoId:"OUTRO",data:"2026-07-03"},
  ];
  const ex=extratoComSaldo(banco,txs);
  assert.equal(ex.length,3);                    // ignora o de outro banco
  assert.equal(ex[2].id,"t2");aprox(ex[2].saldoApos,4000);   // 01/07: 1000+3000
  assert.equal(ex[1].id,"t1");aprox(ex[1].saldoApos,3800);   // 05/07 (1º criado)
  assert.equal(ex[0].id,"t3");aprox(ex[0].saldoApos,3750);   // 05/07 (2º criado)
  aprox(ex[0].saldoApos,saldoBanco(banco,txs));              // invariante fecha
});
test("extrato: banco sem movimentações devolve lista vazia", ()=>{
  assert.deepEqual(extratoComSaldo({id:"bx",saldoInicial:10},[]),[]);
});

// ── Rentabilidade RF (dia/mês/ano/início) e curva de rentabilidade ───────────
test("rentabilidadeRF: prefixado simples cresce nos 4 recortes, todos coerentes", ()=>{
  const inv={indice:"Prefixado",taxaRF:"12",valorInvestido:10000,data:"2025-01-01"};
  const hoje=new Date(2026,6,14); // 14/07/2026
  const R=rentabilidadeRF([inv],hoje);
  assert.ok(R.valorTotal>10000);
  assert.ok(R.dia.pct>0&&R.dia.pct<1);           // rendimento de 1 dia é pequeno
  assert.ok(R.mes.pct>R.dia.pct);                 // mês acumula mais que 1 dia
  assert.ok(R.ano.pct>R.mes.pct);                 // ano acumula mais que o mês
  assert.ok(R.desdeInicio.pct>R.ano.pct);         // desde o início é o maior de todos
});
test("rentabilidadeRF: sem investimentos RF, tudo zerado e sem erro", ()=>{
  const R=rentabilidadeRF([],new Date(2026,6,14));
  aprox(R.valorTotal,0);assert.equal(R.desdeInicio.pct,null);
});
test("serieRentabilidadeRF: primeiro ponto é sempre 0% (é a própria baseline)", ()=>{
  const inv={indice:"Prefixado",taxaRF:"12",valorInvestido:10000,data:"2026-01-01"};
  const s=serieRentabilidadeRF([inv],new Date(2026,5,30),new Date(2026,6,10));
  assert.equal(s[0].pct,0);
  assert.equal(s.length,11); // 30/jun a 10/jul inclusive
  assert.ok(s[s.length-1].pct>s[0].pct); // cresce ao longo da série
});
test("composicaoAcoes: percentuais somam ~100% e ordena por valor desc", ()=>{
  const invs=[
    {ticker:"BBAS3",valorAtual:3000},
    {ticker:"ITUB4",valorAtual:2000},
    {tipo:"Renda Fixa",ticker:"CDB-teste",indice:"CDI",taxaRF:"0",valorInvestido:5000}, // RF: fora do donut
  ];
  const C=composicaoAcoes(invs);
  assert.equal(C.length,2); // RF excluída
  assert.equal(C[0].ticker,"BBAS3");
  aprox(C[0].pct,60);aprox(C[1].pct,40);
  aprox(C.reduce((a,x)=>a+x.pct,0),100);
});

// ── Ativo encerrado: venda total preserva o histórico (11/08/2026) ───────────
const VENDA={data:"2026-08-11",quantidade:100,preco:22.50,resultado:250};
const ATIVO_VENDIDO={id:"a1",tipo:"Ações",ticker:"XPTO3",quantidade:100,precoMedio:20,
  valorInvestido:2000,valor:2000,valorAtual:2250,lucro:250,
  aportes:[{data:"2026-03-01",quantidade:100,preco:20}],prox_dividendo:"2099-01-01",dy:8};

test("encerrarInvestimento: zera os valores, marca a flag e PRESERVA o histórico", ()=>{
  const e=encerrarInvestimento(ATIVO_VENDIDO,{data:"2026-08-11",venda:VENDA});
  assert.equal(e.encerrado,true);
  assert.equal(e.dataEncerramento,"2026-08-11");
  assert.equal(e.quantidade,0);
  for(const k of ["valorInvestido","valor","valorAtual","lucro"]) assert.equal(e[k],0,`${k} devia zerar`);
  // o ponto do fix: nada do histórico pode sumir
  assert.equal(e.aportes.length,1);
  assert.equal(e.vendas.length,1);
  assert.equal(e.vendas[0].resultado,250);
});
test("encerrarInvestimento: venda ANTERIOR sobrevive ao encerramento", ()=>{
  // caso real: vender metade hoje e o resto depois. Se o encerramento
  // sobrescrevesse vendas[] em vez de concatenar, a venda parcial sumiria e
  // com ela o ganho realizado dela. A mutação que trocou o spread por
  // `vendas:(venda?[venda]:[])` passava no teste acima, porque o fixture não
  // tinha venda prévia — este fecha o buraco.
  const parcial={...ATIVO_VENDIDO,quantidade:50,
    vendas:[{data:"2026-06-01",quantidade:50,preco:21,resultado:50}]};
  const e=encerrarInvestimento(parcial,{data:"2026-08-11",venda:VENDA});
  assert.equal(e.vendas.length,2);
  assert.equal(e.vendas[0].resultado,50);            // a antiga continua lá
  assert.equal(e.vendas[1].resultado,250);           // e a nova entra no fim
  assert.equal(rentabilidadeAcoesDesdeInicio([e]).valor,300);  // 50+250 realizados
  assert.equal(e.ticker,"XPTO3");                    // vínculo p/ proventos órfãos
  assert.equal(e.precoMedio,20);                     // base de cálculo futura
  assert.equal(ATIVO_VENDIDO.quantidade,100);        // não muta o original
});
test("encerrarInvestimento: grava custoEncerramento ANTES de zerar (G4)", ()=>{
  // 100 un × PM 20 = 2.000. Depois do encerramento tudo vira 0, então este é o
  // único registro do que a posição custou — e ele tem de ser capturado antes.
  const e=encerrarInvestimento(ATIVO_VENDIDO,{data:"2026-08-11",venda:VENDA});
  assert.equal(e.custoEncerramento,2000);
  assert.equal(e.valorInvestido,0);                  // o resto zerado, como antes
  assert.equal(posicaoRV(e).custo,0);                // e posicaoRV segue devolvendo 0
  // continua fora do yield: a captura é para apuração futura, não muda o cálculo
  assert.equal(yieldCarteira([e],[],{hoje:HJ}).custo,0);
  assert.equal(yieldCarteira([e],[],{hoje:HJ}).ativosTotal,0);
});
test("encerrarInvestimento: custoEncerramento usa qtd×PM, não campo gravado", ()=>{
  // mesma disciplina do resto da base: o valorInvestido pode estar podre
  const podre={...ATIVO_VENDIDO,valorInvestido:9999,valor:9999};
  assert.equal(encerrarInvestimento(podre,{data:"2026-08-11"}).custoEncerramento,2000);
  // sem PM (ativo legado tipo "Outros"), cai no valor aplicado
  const semPM={id:"o",tipo:"Outros",valor:450};
  assert.equal(encerrarInvestimento(semPM,{data:"2026-08-11"}).custoEncerramento,450);
});

test("soAtivos: exclui encerrado MESMO com valor velho não-zerado (armadilha do ||)", ()=>{
  // Regra do CXSE3: `valorAtual||valorInvestido||valor||0` pula campo zerado,
  // porque 0 é falsy. Se o filtro dependesse da zeragem, um único campo podre
  // faria o encerrado voltar a somar no patrimônio. Este teste fixa que o
  // filtro é pela FLAG, não pelos números.
  const podre={id:"z",encerrado:true,quantidade:0,valorAtual:0,valorInvestido:0,valor:9999};
  assert.equal(soAtivos([podre]).length,0);
  assert.equal(estaEncerrado(podre),true);
  const total=soAtivos([podre]).reduce((a,b)=>a+(b.valorAtual||b.valorInvestido||b.valor||0),0);
  assert.equal(total,0);                             // sem o filtro daria 9999
  // e a cadeia || realmente cai no 9999 se ninguém filtrar — a armadilha é real
  assert.equal([podre].reduce((a,b)=>a+(b.valorAtual||b.valorInvestido||b.valor||0),0),9999);
});
test("soAtivos/soEncerrados: partição completa, tolerante a lixo", ()=>{
  const l=[{id:"a"},{id:"b",encerrado:true},null,{id:"c",encerrado:false}];
  assert.deepEqual(soAtivos(l).map(x=>x.id),["a","c"]);
  assert.deepEqual(soEncerrados(l).map(x=>x.id),["b"]);
  assert.deepEqual(soAtivos(null),[]);
});

test("rentabilidadeAcoesDesdeInicio: encerrado SOMA o realizado (antes ele sumia)", ()=>{
  const vivo={id:"v",tipo:"Ações",quantidade:10,precoMedio:10,valorInvestido:100,valor:100,valorAtual:130};
  const enc=encerrarInvestimento(ATIVO_VENDIDO,{data:"2026-08-11",venda:VENDA});
  const antes=rentabilidadeAcoesDesdeInicio([vivo]);              // como era: apagado
  const depois=rentabilidadeAcoesDesdeInicio([vivo,enc]);         // como é: encerrado
  assert.equal(antes.valor,30);                                   // 130-100
  assert.equal(depois.valor,280);                                 // 130-100 + 250 realizado
  assert.equal(depois.valor-antes.valor,250);                     // exatamente o resultado da venda
  // o encerrado NÃO mexe em valorAtual nem no % da posição viva
  assert.equal(depois.valorAtual,antes.valorAtual);
  assert.equal(depois.pct,antes.pct);
});
test("rentabilidadeAcoesDesdeInicio: encerrado com campo PODRE não vira patrimônio", ()=>{
  // Achado na tela em 11/08/2026: a encerrada tinha valorAtual:0 e valorInvestido:0
  // (corretos) mas um `valor:9999` esquecido. A cadeia || pulou os dois zeros e
  // pousou no 9999 → a tela mostrou "rentabilidade R$ 11.299,00". Encerrado tem
  // de contribuir SÓ com o realizado.
  const viva={id:"v",tipo:"Ações",quantidade:100,precoMedio:10,valorInvestido:1000,valor:1000,valorAtual:1300};
  const podre={id:"m",tipo:"Ações",encerrado:true,quantidade:0,valorInvestido:0,valorAtual:0,valor:9999,
    vendas:[{data:"2026-08-11",quantidade:100,preco:22.5,resultado:250}]};
  const r=rentabilidadeAcoesDesdeInicio([viva,podre]);
  assert.equal(r.valorAtual,1300);     // era 11299
  assert.equal(r.valor,550);           // 300 não realizado + 250 realizado
  assert.equal(r.pct,30);              // 300/1000 — era 2,7275 com o custo contaminado
});
test("ganhoAcoesEntreSnapshots: encerrado podre não infla o valor final", ()=>{
  const podre={id:"a1",tipo:"Ações",encerrado:true,valorAtual:0,valorInvestido:0,valor:9999,
    aportes:[],vendas:[{data:"2026-08-05",quantidade:100,preco:12,resultado:200}]};
  const r=ganhoAcoesEntreSnapshots([podre],[{id:"a1",valorAtual:1000}],"2026-08-01","2026-08-31");
  assert.equal(r.valor,200);           // 0 − 1000 + 1200, e não 9999 − 1000 + 1200
});
test("rentabilidadeAcoesDesdeInicio: NÃO filtrar encerrado é intencional", ()=>{
  // guarda contra um refactor futuro "limpar" a função com soAtivos: se alguém
  // filtrar aqui, o ganho realizado da posição fechada some de novo.
  const enc=encerrarInvestimento(ATIVO_VENDIDO,{data:"2026-08-11",venda:VENDA});
  assert.equal(rentabilidadeAcoesDesdeInicio([enc]).valor,250);
  assert.notEqual(rentabilidadeAcoesDesdeInicio([enc]).valor,0);
});

test("ganhoAcoesEntreSnapshots: encerrado fecha a conta (base sai, venda entra)", ()=>{
  // ativo valia 1000 na foto inicial, sem aporte no período, vendido por 1200.
  const enc={...ATIVO_VENDIDO,quantidade:0,valorInvestido:0,valor:0,valorAtual:0,encerrado:true,
    aportes:[],vendas:[{data:"2026-08-05",quantidade:100,preco:12,resultado:200}]};
  const snap=[{id:"a1",valorAtual:1000}];
  const r=ganhoAcoesEntreSnapshots([enc],snap,"2026-08-01","2026-08-31");
  assert.equal(r.temBase,true);
  assert.equal(r.valor,200);            // 0 − 1000 + 1200
  // sem o encerrado o ativo some da lista e o mês IGNORA a venda inteira
  const semEle=ganhoAcoesEntreSnapshots([],snap,"2026-08-01","2026-08-31");
  assert.equal(semEle.valor,0);
});

test("composicaoAcoes: encerrado fora da alocação, mesmo com valor podre", ()=>{
  const c=composicaoAcoes([
    {id:"a",tipo:"Ações",ticker:"AAA",valorAtual:600},
    {id:"b",tipo:"Ações",ticker:"BBB",valorAtual:400},
    {id:"z",tipo:"Ações",ticker:"ZZZ",encerrado:true,valorAtual:0,valor:5000},
  ]);
  assert.equal(c.length,2);
  assert.equal(c.find(x=>x.ticker==="ZZZ"),undefined);
  assert.equal(Math.round(c.reduce((a,x)=>a+x.pct,0)),100);
});
test("relatorioMensal: RF encerrada não vira linha de zeros no relatório", ()=>{
  const rfEnc={id:"r",tipo:"Renda Fixa",descricao:"CDB velho",data:"2026-01-01",
    indice:"CDI",pctIndice:100,rfTipo:"pct",taxaRF:0,encerrado:true,
    quantidade:0,valorInvestido:0,valor:0,valorAtual:0};
  const R=relatorioMensal({mesKey:"2026-08",transacoes:[],investimentos:[rfEnc]});
  assert.equal(R.rf.length,0);
});


// ── Vínculo provento ↔ ativo (item 4) ───────────────────────────────────────
const CARTEIRA=[
  {id:"i1",ticker:"BBAS3",quantidade:100},
  {id:"i2",ticker:"CPLE3",quantidade:50},
  {id:"i0",ticker:"BBAS3",encerrado:true,dataEncerramento:"2026-05-31"},
];
test("casaProvento: o id vence o ticker", ()=>{
  // ticker aponta para o vivo, id aponta para o encerrado: manda o id.
  const m=casaProvento({ticker:"BBAS3",investimentoId:"i0",data:"2026-04-01"},CARTEIRA);
  assert.equal(m.id,"i0");
});
test("casaProvento: sem id, cai no ticker e prefere a posição VIVA", ()=>{
  const m=casaProvento({ticker:"BBAS3",data:"2026-07-01"},CARTEIRA);
  assert.equal(m.id,"i1");   // nunca a encerrada quando existe viva
  // ⚠️ com a encerrada PRIMEIRO no array: sem esta ordem invertida o teste
  // passa por acaso (o find pega o vivo porque ele vem antes), e a mutação
  // que remove a preferência por vivos sobrevive. Aconteceu em 11/08/2026.
  const invertida=[CARTEIRA[2],CARTEIRA[0]];
  assert.equal(casaProvento({ticker:"BBAS3",data:"2026-04-01"},invertida).id,"i1");
});
test("casaProvento: ticker normaliza caixa e espaço (registro antigo digitado à mão)", ()=>{
  assert.equal(casaProvento({ticker:" bbas3 "},CARTEIRA).id,"i1");
});
test("casaProvento: só encerrada — aceita provento ANTERIOR ao encerramento", ()=>{
  const so=[CARTEIRA[2]];
  assert.equal(casaProvento({ticker:"BBAS3",data:"2026-04-10"},so).id,"i0");
  // e recusa o posterior: dividendo depois da venda é lançamento errado,
  // não histórico — casar seria inventar renda de posição que não existia.
  assert.equal(casaProvento({ticker:"BBAS3",data:"2026-09-10"},so),null);
});
test("casaProvento: id que não existe mais cai no fallback por ticker", ()=>{
  const m=casaProvento({ticker:"CPLE3",investimentoId:"apagado"},CARTEIRA);
  assert.equal(m.id,"i2");
});
test("casaProvento: sem ticker e sem id não inventa vínculo", ()=>{
  assert.equal(casaProvento({valor:10},CARTEIRA),null);
  assert.equal(casaProvento({ticker:"XXXX9"},CARTEIRA),null);
  assert.equal(casaProvento(null,CARTEIRA),null);
  assert.equal(casaProvento({ticker:"BBAS3"},null),null);
});
test("proventosDoAtivo: soma só o que casa, e não vaza entre posições", ()=>{
  const divs=[
    {id:"d1",ticker:"BBAS3",valor:120.50,data:"2026-07-01"},
    {id:"d2",ticker:"CPLE3",valor:80,data:"2026-07-02"},
    {id:"d3",ticker:"BBAS3",valor:60,data:"2026-08-01"},
    {id:"d4",ticker:"BBAS3",investimentoId:"i0",valor:40,data:"2026-04-01"},
  ];
  const vivo=proventosDoAtivo(CARTEIRA[0],divs,CARTEIRA);
  assert.equal(vivo.itens.length,2);
  assert.equal(vivo.total,180.50);          // 120,50 + 60 — o de i0 fica fora
  const enc=proventosDoAtivo(CARTEIRA[2],divs,CARTEIRA);
  assert.equal(enc.total,40);               // encerrada mantém o que recebeu
  assert.equal(proventosDoAtivo(null,divs,CARTEIRA).total,0);
});

// ── valorMercado: fim da cadeia || no snapshot (ocorrência nº 8) ─────────────
test("valorMercado: valorAtual ZERO é respeitado, não pulado", ()=>{
  // O coração do antipadrão: `valorAtual||valorInvestido||valor||0` devolveria
  // 7777 aqui, porque 0 é falsy. Um ativo que de fato vale zero (delistado,
  // mico) teria o custo velho congelado no historico[] por 24 meses.
  const i={valorAtual:0,valorInvestido:5000,valor:7777,quantidade:100,precoMedio:50};
  assert.equal(valorMercado(i),0);
  assert.equal(i.valorAtual||i.valorInvestido||i.valor||0,5000); // a cadeia erra
});
test("valorMercado: sem cotação cai em qtd×PM, não no campo gravado", ()=>{
  // valorInvestido podre de uma edição antiga (bug do CXSE3) não pode ganhar
  // de qtd×PM, que é a base recalculável.
  assert.equal(valorMercado({quantidade:10,precoMedio:12,valorInvestido:9999}),120);
});
test("valorMercado: RF e legado sem PM usam o valor aplicado", ()=>{
  assert.equal(valorMercado({tipo:"Renda Fixa",valorInvestido:3000}),3000);
  assert.equal(valorMercado({tipo:"Outros",valor:450}),450);
  assert.equal(valorMercado({tipo:"Outros",valor:0}),0);      // zero legítimo
});
test("valorMercado: encerrado vale ZERO mesmo com todos os campos podres", ()=>{
  assert.equal(valorMercado({encerrado:true,valorAtual:800,valorInvestido:900,valor:9999,quantidade:10,precoMedio:50}),0);
});
test("valorMercado: lixo não derruba o snapshot", ()=>{
  for(const x of [null,undefined,"texto",42,[],{}]) assert.equal(valorMercado(x),0);
  // NaN/Infinity nunca passam adiante — congelariam no histórico para sempre
  assert.equal(valorMercado({valorAtual:NaN,valorInvestido:100}),100);
  assert.equal(valorMercado({valorAtual:Infinity,valorInvestido:100}),100);
});

// ── B1: foto vazia/legada não serve de base (11/08/2026) ────────────────────
const HOJE=new Date("2026-08-11T12:00:00Z");
const CART=[{id:"a1",tipo:"Ações",ticker:"AAA",quantidade:10,precoMedio:10,valorInvestido:100,valor:100,valorAtual:150}];
test("rentabilidadeAcoes: foto SEM o campo ativos não vira base do ano", ()=>{
  // Caso real de AU/US: o snapshot de 2026-06 foi gravado antes de 10/07/2026,
  // quando `ativos` passou a existir. Ele traz investimentos=995,85 e NENHUMA
  // linha por ativo — não é carteira vazia, é recorte incompleto. Antes, ser a
  // foto mais antiga do ano bastava para virar base, e "No ano" morria calado.
  const hist=[
    {mes:"2026-06",patrimonio:22218,investimentos:995.85},        // sem `ativos`
    {mes:"2026-07",patrimonio:26000,investimentos:1000,ativos:[{id:"a1",valorAtual:120}]},
  ];
  const r=rentabilidadeAcoes(CART,hist,HOJE);
  assert.equal(r.ano.temBase,true);                 // usou julho, não junho
  assert.equal(r.ano.valor,30);                     // 150 − 120
  assert.equal(r.mes.temBase,true);
});
test("rentabilidadeAcoes: ativos:[] também não serve de base", ()=>{
  const hist=[
    {mes:"2026-06",ativos:[]},
    {mes:"2026-07",ativos:[{id:"a1",valorAtual:120}]},
  ];
  assert.equal(rentabilidadeAcoes(CART,hist,HOJE).ano.valor,30);
});
test("rentabilidadeAcoes: sem NENHUMA foto útil declara ausência, não zero", ()=>{
  const r=rentabilidadeAcoes(CART,[{mes:"2026-06",ativos:[]}],HOJE);
  assert.equal(r.ano.temBase,false);   // a tela mostra o texto de "sem base"
  assert.equal(r.mes.temBase,false);
  assert.equal(r.desdeInicio.valor,50); // "desde o início" não depende de foto
});
test("rentabilidadeAcoes: base do ano fica DENTRO do ano corrente", ()=>{
  // foto de dezembro do ano passado não pode virar "no ano" de 2026
  const hist=[
    {mes:"2025-12",ativos:[{id:"a1",valorAtual:50}]},
    {mes:"2026-07",ativos:[{id:"a1",valorAtual:120}]},
  ];
  assert.equal(rentabilidadeAcoes(CART,hist,HOJE).ano.valor,30);  // usa julho/26
});
test("rentabilidadeAcoes: `em` define a janela; sem ele, declara imprecisão", ()=>{
  const comEm=[{mes:"2026-07",em:"2026-07-28",ativos:[{id:"a1",valorAtual:120}]}];
  const r1=rentabilidadeAcoes(CART,comEm,HOJE);
  assert.equal(r1.mes.desde,"2026-07-28");
  assert.equal(r1.mes.janelaExata,true);
  const semEm=[{mes:"2026-07",ativos:[{id:"a1",valorAtual:120}]}];
  const r2=rentabilidadeAcoes(CART,semEm,HOJE);
  // ATUALIZADO no Bloco E (15/08/2026): sem `em`, o fallback deixou de ser o
  // dia 1 e passou a ser o FIM DO MÊS da foto. O dia 1 subtraía todos os
  // aportes da janela de uma base que já os continha — era o que produzia o
  // −111,31% do US. Continua marcado como estimativa.
  assert.equal(r2.mes.desde,"2026-07-31");
  assert.equal(r2.mes.janelaExata,false);
});
test("rentabilidadeAcoes: `em` encurta a janela e evita a dupla subtração", ()=>{
  // aporte de 14/07 já está DENTRO da foto de 28/07 — com `em` ele não é
  // descontado de novo. É a prova do mecanismo que o Bloco E vai completar.
  const comAporte=[{...CART[0],aportes:[{data:"2026-07-14",quantidade:2,preco:10}]}];
  const base=[{id:"a1",valorAtual:120}];
  const comEm=rentabilidadeAcoes(comAporte,[{mes:"2026-07",em:"2026-07-28",ativos:base}],HOJE);
  const semEm=rentabilidadeAcoes(comAporte,[{mes:"2026-07",ativos:base}],HOJE);
  assert.equal(comEm.mes.valor,30);    // 150 − 120, com a data real da foto
  // ATUALIZADO no Bloco E: era 10 (o aporte de 14/07 sendo subtraído duas
  // vezes pelo fallback de dia 1). Com o fallback de fim de mês, 14/07 < 31/07
  // e o aporte fica fora da janela — mesmo resultado da data real, por
  // estimativa. É o ganho do E: o caso comum passa a acertar mesmo sem `em`.
  assert.equal(semEm.mes.valor,30);
  assert.equal(semEm.mes.janelaExata,false);   // acerta, mas não promete exatidão
});

// ── B2: posicaoRV com as DUAS bases ─────────────────────────────────────────
test("corretagemDeCompra: soma cadastro inicial + aportes, ignora a de VENDA", ()=>{
  const inv={corretagemCompra:6.36,
    aportes:[{quantidade:35,preco:19.48},{quantidade:100,preco:21.04,corretagem:4.90}],
    vendas:[{quantidade:10,preco:22,corretagem:99}]};   // venda NÃO entra na base
  assert.equal(corretagemDeCompra(inv),11.26);
  assert.equal(corretagemDeCompra({}),0);
  assert.equal(corretagemDeCompra(null),0);
  assert.equal(corretagemDeCompra({corretagemCompra:"abc",aportes:[{corretagem:NaN}]}),0);
});
test("posicaoRV: custo (exibição) e custoComCustos (apuração) são coisas diferentes", ()=>{
  const inv={quantidade:100,precoMedio:20,valorAtual:2250,corretagemCompra:10,
    aportes:[{quantidade:20,preco:21,corretagem:5}]};
  const p=posicaoRV(inv);
  assert.equal(p.custo,2000);            // qtd×PM — igual ao que a corretora mostra
  assert.equal(p.corretagens,15);
  assert.equal(p.custoComCustos,2015);   // base de cálculo de ganho
  assert.equal(p.lucro,250);             // sobre o custo de exibição
  assert.equal(p.lucroLiquido,235);      // descontando o que você pagou para ter
  // as duas bases NUNCA se somam: custoComCustos já contém custo
  assert.equal(p.custoComCustos-p.custo,p.corretagens);
});
test("posicaoRV: sem corretagem as duas bases coincidem (não quebra o card atual)", ()=>{
  const p=posicaoRV({quantidade:10,precoMedio:10,valorAtual:130});
  assert.equal(p.custo,100);
  assert.equal(p.custoComCustos,100);
  assert.equal(p.lucro,p.lucroLiquido);
  assert.equal(p.pct,p.pctLiquido);
});

// ── B3: estado impossível no cadastro ───────────────────────────────────────
test("validaInvestimento: RF com ticker ou PM é barrada, e a mensagem diz o que fazer", ()=>{
  const r=validaInvestimento({tipo:"Renda Fixa",ticker:"PETR4",precoMedio:30});
  assert.equal(r.campo,"tipo");
  assert.match(r.mensagem,/ticker e preço médio/);
  assert.match(r.mensagem,/mude o tipo para Ações/);   // diz O QUE FAZER
  // só ticker, ou só PM, também barram
  assert.ok(validaInvestimento({tipo:"Tesouro Direto",ticker:"XPTO3"}));
  assert.ok(validaInvestimento({tipo:"Renda Fixa",precoMedio:12}));
});
test("validaInvestimento: os 18 CDBs reais do Leo passam (PM 0 e sem ticker)", ()=>{
  // dry-run de 11/08/2026: 0 de 22 ativos reais reprovaram. `precoMedio:0` é o
  // que o form grava para RF, e não pode ser confundido com "tem PM".
  assert.equal(validaInvestimento({tipo:"Renda Fixa",descricao:"CDB C6",precoMedio:0,ticker:""}),null);
  assert.equal(validaInvestimento({tipo:"Renda Fixa",descricao:"CDB",precoMedio:null}),null);
});
test("validaInvestimento: RV sem ticker E sem PM é barrada, com saída sugerida", ()=>{
  const r=validaInvestimento({tipo:"Ações",descricao:"algo"});
  assert.equal(r.campo,"ticker");
  assert.match(r.mensagem,/mude o tipo para "Outros"/);
  // com um dos dois já passa
  assert.equal(validaInvestimento({tipo:"Ações",ticker:"PETR4"}),null);
  assert.equal(validaInvestimento({tipo:"FII",precoMedio:100}),null);
});
test("validaInvestimento: Outros e Cripto são o cesto legítimo sem ticker", ()=>{
  assert.equal(validaInvestimento({tipo:"Outros",descricao:"Ouro no cofre",valor:5000}),null);
  assert.equal(validaInvestimento({tipo:"Cripto",descricao:"BTC carteira fria",valor:1000}),null);
});
test("validaInvestimento: lixo e ativo sem tipo não travam o formulário", ()=>{
  for(const x of [null,undefined,{},{tipo:""}]) assert.equal(validaInvestimento(x),null);
});
test("isRFAtivo e a validação usam A MESMA lista TIPOS_RF", ()=>{
  // a duplicação da condição era o defeito: App.jsx tinha a comparação literal
  // inline e calc.mjs tinha isRFAtivo. Uma lista só, consumida pelos dois.
  assert.deepEqual(TIPOS_RF,["Renda Fixa","Tesouro Direto"]);
  for(const t of TIPOS_RF){
    assert.equal(isRFAtivo({tipo:t}),true);
    assert.ok(validaInvestimento({tipo:t,ticker:"X"}));   // a regra segue a mesma lista
  }
  assert.equal(isRFAtivo({tipo:"Ações"}),false);
});

// ── B3: migração do consumidor 1 (custo por posicaoRV) ──────────────────────
test("rentabilidadeAcoesDesdeInicio: custo vem de qtd×PM, não do campo gravado", ()=>{
  // Caso REAL do CXSE3 (dados de 05/08/2026): valorInvestido 1.780,92 ficou
  // podre depois de uma edição, enquanto qtd×PM dá 2.518,60. O card foi
  // corrigido em 23/07; este consumidor continuava lendo o campo podre e
  // inflando o ganho em R$ 737,68.
  const cxse={id:"c",tipo:"Ações",ticker:"CXSE3",quantidade:140,precoMedio:17.99,
    valorInvestido:1780.92,valor:1780.92,valorAtual:2600};
  const r=rentabilidadeAcoesDesdeInicio([cxse]);
  assert.equal(r.valor,81.4);            // 2600 − 2518,60
  assert.notEqual(r.valor,819.08);       // o que a leitura podre dava
});

// ── Bloco D: o padrão do || fechado ─────────────────────────────────────────
test("valorAplicado: valorInvestido ZERO é respeitado, não pulado", ()=>{
  // irmão de valorMercado, para o caminho da RF. Um aporte legitimamente
  // zerado não pode cair num `valor` velho.
  assert.equal(valorAplicado({valorInvestido:0,valor:8888}),0);
  assert.equal({valorInvestido:0,valor:8888}.valorInvestido||8888,8888); // a cadeia erra
  assert.equal(valorAplicado({valor:450}),450);
  assert.equal(valorAplicado({encerrado:true,valorInvestido:900}),0);
  for(const x of [null,undefined,"x",{}]) assert.equal(valorAplicado(x),0);
  assert.equal(valorAplicado({valorInvestido:NaN,valor:120}),120);
});
test("composicaoAcoes: alocação usa valorMercado, não a cadeia (ocorrência 4)", ()=>{
  // ativo que vale zero com `valor` podre: antes entrava na pizza com 5000
  const c=composicaoAcoes([
    {id:"a",tipo:"Ações",ticker:"AAA",valorAtual:600},
    {id:"z",tipo:"Ações",ticker:"ZZZ",valorAtual:0,valorInvestido:0,valor:5000},
  ]);
  assert.equal(c.length,1);
  assert.equal(c[0].pct,100);
});
test("ganhoAcoesEntreSnapshots: base do snapshot com valorAtual 0 é ZERO (ocorrência 5)", ()=>{
  // `ini.valorAtual||0` já dava 0 aqui, mas a leitura agora é explícita:
  // uma foto que registrou zero é zero, não "sem dado".
  const inv=[{id:"a1",tipo:"Ações",quantidade:10,precoMedio:10,valorAtual:150}];
  const r=ganhoAcoesEntreSnapshots(inv,[{id:"a1",valorAtual:0}],"2026-08-01","2026-08-31");
  assert.equal(r.valor,150);
  assert.equal(r.pct,null);   // base zero não vira divisão por zero
});
test("Bloco D: Δ ZERO — nenhum dos 22 ativos reais muda de valor", ()=>{
  // A higiene só pode ser aplicada porque cadeia e função coincidem em TODA a
  // base real (dry-run de 11/08/2026). Este teste fixa a equivalência nos
  // formatos que os 22 ativos usam: RV com cotação, RV sem cotação, RF.
  const amostras=[
    {tipo:"Ações",quantidade:385,precoMedio:20,valorInvestido:7698.55,valor:7698.55,valorAtual:8085},
    {tipo:"Ações",quantidade:140,precoMedio:17.99,valorInvestido:1780.92,valor:1780.92,valorAtual:2600},
    {tipo:"Renda Fixa",precoMedio:0,valorInvestido:5000,valor:5000,valorAtual:5123.45},
    {tipo:"Outros",valor:450},
  ];
  for(const i of amostras){
    assert.equal(valorMercado(i),i.valorAtual||i.valorInvestido||i.valor||0);
    assert.equal(valorAplicado(i),i.valorInvestido||i.valor||0);
  }
});

// ── Defeito ABERTO, fixado de propósito (diagnóstico 13/08/2026) ────────────
test("Bloco E: o −111,31% do US vira +127,70 — o valor PREVISTO antes do fix", ()=>{
  // Previsão registrada no CLAUDE.md em 13/08/2026, ANTES de escrever o fix:
  //   −1.249,78 + 1.377,48 (o aporte indevidamente descontado) = +127,70
  // Se este teste passasse com qualquer outro número, o fix teria mascarado o
  // sintoma em vez de corrigir a causa.
  const inv=[
    {id:"spcx",tipo:"Ações",ticker:"SPCX",quantidade:8.985,precoMedio:172.02,valorAtual:1126.09,
     aportes:[{data:"2026-06-20",quantidade:7.99,preco:172.40}]},
    {id:"nvda",tipo:"Ações",ticker:"NVDA",quantidade:0.587,precoMedio:209.48,valorAtual:124.41},
  ];
  const hist=[{mes:"2026-06",ativos:[]},
              {mes:"2026-07",ativos:[{id:"spcx",valorAtual:1011.26},{id:"nvda",valorAtual:111.54}]}];
  const r=rentabilidadeAcoes(inv,hist,new Date("2026-08-13T12:00:00Z"));
  assert.equal(Math.round(r.ano.valor*100)/100,127.70);
  assert.equal(r.ano.desde,"2026-07-31");     // fim do mês da foto, não dia 1
  assert.equal(r.ano.janelaExata,false);      // e a tela avisa que é estimativa
  assert.ok(r.ano.pct>0&&r.ano.pct<100,"percentual volta ao domínio do possível");
  // com `em` de verdade o resultado é o mesmo, sem estimativa
  const comEm=[{mes:"2026-07",em:"2026-07-28",ativos:[{id:"spcx",valorAtual:1011.26},{id:"nvda",valorAtual:111.54}]}];
  const r2=rentabilidadeAcoes(inv,comEm,new Date("2026-08-13T12:00:00Z"));
  assert.equal(Math.round(r2.ano.valor*100)/100,127.70);
  assert.equal(r2.ano.janelaExata,true);
});
test("ganhoAcoesEntreSnapshots: com janela EXPLÍCITA de dia 1, o defeito histórico se reproduz", ()=>{
  // Este teste fixa o comportamento ERRADO de hoje, com os números reais do
  // US, para que o Bloco E não possa mudá-lo em silêncio. A função assume que
  // a foto-base foi tirada em iniStr; ela foi tirada em JULHO, e o aporte é de
  // 20/06 — já dentro da base. Descontá-lo tira 1.377,48 de uma base de
  // 1.011,26, e é isso que produz o impossível −111,31%.
  //
  // A função CRUA continua devolvendo −1.249,78 para esta entrada, e está
  // certa: quem passou "2026-01-01" pediu essa janela. O defeito nunca esteve
  // aqui — estava em rentabilidadeAcoes, que escolhia a janela errada. Mantido
  // como documentação do mecanismo; o teste acima é o que fixa o resultado.
  const inv=[
    {id:"spcx",tipo:"Ações",ticker:"SPCX",quantidade:8.985,precoMedio:172.02,valorAtual:1126.09,
     aportes:[{data:"2026-06-20",quantidade:7.99,preco:172.40}]},
    {id:"nvda",tipo:"Ações",ticker:"NVDA",quantidade:0.587,precoMedio:209.48,valorAtual:124.41},
  ];
  const fotoJulho=[{id:"spcx",valorAtual:1011.26},{id:"nvda",valorAtual:111.54}];
  const r=ganhoAcoesEntreSnapshots(inv,fotoJulho,"2026-01-01","2026-08-13");
  assert.equal(Math.round(r.valor*100)/100,-1249.78);
  assert.ok(r.pct<-100,"o percentual impossível é o sintoma, não a causa");
  // a mesma carteira com a janela começando na data REAL da foto dá o certo:
  const certo=ganhoAcoesEntreSnapshots(inv,fotoJulho,"2026-07-28","2026-08-13");
  assert.equal(Math.round(certo.valor*100)/100,127.70);
  assert.equal(Math.round((r.valor+1377.48)*100)/100,127.70);  // a conta fecha
});

// ── F1: a corrida que apagava snapshot (perda real, 15/08/2026) ─────────────
const FOTO_AGO={mes:"2026-08",em:"2026-08-14",patrimonio:50000,ativos:[{id:"a",valorAtual:100}]};
test("mesclarSnapshot: reproduz a corrida — dado VELHO no closure não apaga o novo", ()=>{
  // Cenário exato da perda: o efeito capturou o histórico ANTES da nuvem
  // responder (só tinha agosto) e ia gravar 3s depois por cima do estado atual,
  // que já tinha julho. O comportamento antigo era
  //   [...histVelho.filter(h=>h.mes!==mes), foto]
  // e julho sumia. A união preserva.
  const atual=[{mes:"2026-07",patrimonio:48000,ativos:[{id:"a",valorAtual:90}]},
               {mes:"2026-08",patrimonio:49000,ativos:[{id:"a",valorAtual:95}]}];
  const velhoDoClosure=[{mes:"2026-08",patrimonio:49000,ativos:[{id:"a",valorAtual:95}]}];
  const r=mesclarSnapshot([atual,velhoDoClosure],FOTO_AGO);
  assert.deepEqual(r.map(h=>h.mes),["2026-07","2026-08"]);   // julho SOBREVIVE
  assert.equal(r.find(h=>h.mes==="2026-07").patrimonio,48000);
  assert.equal(r.find(h=>h.mes==="2026-08").em,"2026-08-14"); // a foto nova venceu
  // e o comportamento ANTIGO, para deixar o defeito explícito no teste:
  const antigo=[...velhoDoClosure.filter(h=>h.mes!=="2026-08"),FOTO_AGO];
  assert.equal(antigo.length,1);
  assert.equal(antigo.find(h=>h.mes==="2026-07"),undefined);  // era assim que julho morria
});
test("mesclarSnapshot: mês só existente na lista VELHA também sobrevive", ()=>{
  // o inverso: se a nuvem trouxe um histórico PODADO e o closure tem o mês,
  // a união recupera em vez de aceitar a poda
  const r=mesclarSnapshot([[{mes:"2026-08",ativos:[]}],[{mes:"2026-06",patrimonio:1,ativos:[{id:"x"}]}]],FOTO_AGO);
  assert.deepEqual(r.map(h=>h.mes),["2026-06","2026-08"]);
});
test("mesclarSnapshot: entre duplicatas do mesmo mês, ganha a mais informativa", ()=>{
  const semAtivos={mes:"2026-07",patrimonio:1,ativos:[]};
  const comAtivos={mes:"2026-07",patrimonio:2,ativos:[{id:"a"},{id:"b"}]};
  assert.equal(mesclarSnapshot([[semAtivos],[comAtivos]],null)[0].patrimonio,2);
  assert.equal(mesclarSnapshot([[comAtivos],[semAtivos]],null)[0].patrimonio,2); // ordem não importa
  // empate em ativos: ganha quem tem `em`
  const semEm={mes:"2026-07",patrimonio:1,ativos:[{id:"a"}]};
  const comEm={mes:"2026-07",patrimonio:2,em:"2026-07-28",ativos:[{id:"a"}]};
  assert.equal(mesclarSnapshot([[semEm],[comEm]],null)[0].em,"2026-07-28");
});
test("mesclarSnapshot: teto de 24 corta o MAIS ANTIGO, e a foto nova nunca cai", ()=>{
  const muitos=[];for(let i=0;i<30;i++){const m=`${2024+Math.floor(i/12)}-${String(i%12+1).padStart(2,"0")}`;muitos.push({mes:m,ativos:[{id:"a"}]});}
  const r=mesclarSnapshot([muitos],FOTO_AGO);
  assert.equal(r.length,24);
  assert.equal(r[r.length-1].mes,"2026-08");
  assert.ok(r[0].mes>muitos[0].mes);
});
test("mesclarSnapshot: lixo não derruba nem inventa mês", ()=>{
  assert.deepEqual(mesclarSnapshot(null,null),[]);
  assert.deepEqual(mesclarSnapshot([null,[null,{semMes:1}]],null),[]);
  assert.equal(mesclarSnapshot([[{mes:"2026-07",ativos:[]}]],{semMes:1}).length,1);
});

// ── G1: painel de proventos (21/08/2026) ────────────────────────────────────
const HJ=new Date("2026-08-21T12:00:00");
const DIVS=[
  {id:"d1",ticker:"ITUB4",investimentoId:"itub",valor:0.85,data:"2026-08-03",tipo:"Dividendo"},
  {id:"d2",ticker:"BBAS3",investimentoId:"bbas",valor:120,data:"2026-07-10",tipo:"Dividendo"},
  {id:"d3",ticker:"BBAS3",investimentoId:"bbas",valor:80,data:"2026-07-25",tipo:"JCP",irRetido:14.12},
  {id:"d4",ticker:"BBAS3",investimentoId:"bbas",valor:100,data:"2026-06-10",tipo:"Dividendo"},
];
const CART_P=[
  {id:"bbas",tipo:"Ações",ticker:"BBAS3",quantidade:385,precoMedio:20,data:"2026-03-01",valorAtual:8000},
  {id:"itub",tipo:"Ações",ticker:"ITUB4",quantidade:57,precoMedio:40,data:"2026-05-27",valorAtual:2300},
  {id:"cdb", tipo:"Renda Fixa",descricao:"CDB",valorInvestido:5000,data:"2026-01-01"},
];

test("serieProventos: só meses FECHADOS — agosto (corrente) fica de fora", ()=>{
  // Em 21/08 o mês tem 2/3. Incluí-lo no divisor puxaria a média por motivo de
  // calendário, não de comportamento dos proventos.
  const s=serieProventos(DIVS,{hoje:HJ});
  assert.deepEqual(s.map(x=>x.mes),["2026-06","2026-07"]);
  assert.equal(s.find(x=>x.mes==="2026-07").total,200);
  assert.equal(s.find(x=>x.mes==="2026-07").n,2);
  assert.deepEqual(s.find(x=>x.mes==="2026-07").porTipo,{Dividendo:120,JCP:80});
});
test("serieProventos: janela para no primeiro provento, não inventa meses vazios antes", ()=>{
  const s=serieProventos(DIVS,{hoje:HJ});
  assert.equal(s.length,2);                       // não 12
  assert.equal(s[0].mes,"2026-06");               // o primeiro provento é de junho
  assert.deepEqual(serieProventos([],{hoje:HJ}),[]);
  assert.deepEqual(serieProventos(null,{hoje:HJ}),[]);
});
test("serieProventos: mês SEM provento dentro da janela entra com zero", ()=>{
  const comBuraco=[{id:"a",ticker:"X",valor:10,data:"2026-05-10"},{id:"b",ticker:"X",valor:10,data:"2026-07-10"}];
  const s=serieProventos(comBuraco,{hoje:HJ});
  assert.deepEqual(s.map(x=>x.mes),["2026-05","2026-06","2026-07"]);
  assert.equal(s.find(x=>x.mes==="2026-06").total,0);   // buraco é buraco, não some
});
test("resumoProventos: média divide por meses FECHADOS, não por 12", ()=>{
  const r=resumoProventos(DIVS,CART_P,{hoje:HJ});
  assert.equal(r.mesesFechados,2);
  assert.equal(r.totalJanela,300);                // 100 (jun) + 200 (jul)
  assert.equal(r.media,150);                      // 300 ÷ 2, NÃO 300 ÷ 12 = 25
  assert.equal(r.tendenciaConfiavel,false);       // 2 meses não é tendência
  assert.equal(resumoProventos([...DIVS,{id:"z",ticker:"X",valor:1,data:"2026-05-01"}],CART_P,{hoje:HJ}).tendenciaConfiavel,true);
});
test("resumoProventos: mês corrente à parte e marcado como incompleto", ()=>{
  const r=resumoProventos(DIVS,CART_P,{hoje:HJ});
  assert.equal(r.mesCorrente.mes,"2026-08");
  assert.equal(r.mesCorrente.total,0.85);
  assert.equal(r.mesCorrente.incompleto,true);
  assert.deepEqual(r.mesCorrente.porAtivo,[{ticker:"ITUB4",total:0.85,n:1}]);
  assert.ok(!r.serie.some(x=>x.mes==="2026-08"),"agosto não pode estar na série");
  assert.equal(r.totalGeral,300.85);              // total inclui o mês corrente
  assert.equal(r.irRetidoTotal,14.12);            // só o JCP retém
});

test("mesesEmCarteira: conta ciclos inteiros, não frações", ()=>{
  assert.equal(mesesEmCarteira({data:"2026-03-01"},HJ),5);   // 01/03 → 21/08
  assert.equal(mesesEmCarteira({data:"2026-08-22"},HJ),0);   // dia ainda não fechou
  assert.equal(mesesEmCarteira({data:"2025-08-21"},HJ),12);  // exatamente 12
  assert.equal(mesesEmCarteira({data:"2025-08-22"},HJ),11);  // um dia a menos
  assert.equal(mesesEmCarteira({},HJ),null);
});
test("yieldOnCost: abaixo de 12 meses NÃO anualiza e declara a janela", ()=>{
  const y=yieldOnCost(CART_P[0],DIVS,CART_P,{hoje:HJ});
  assert.equal(y.acumulado,300);                  // 100+120+80
  assert.equal(y.custo,7700);                     // qtd×PM, não campo bruto
  assert.equal(y.pct,3.9);                        // 300/7700 — acumulado, não taxa anual
  assert.equal(y.anualizado,false);
  assert.equal(y.janela,"5 meses");
  assert.equal(y.desde,"2026-03-01");
  // anualizar daria 3,9 × 12/5 = 9,36% — número inventado, que este teste barra
  assert.notEqual(y.pct,9.36);
});
test("yieldOnCost: com 12+ meses usa a janela móvel de 12 meses", ()=>{
  const velho={id:"v",tipo:"Ações",ticker:"V",quantidade:100,precoMedio:10,data:"2024-01-01",valorAtual:1200};
  const divs=[{id:"a",ticker:"V",investimentoId:"v",valor:50,data:"2026-03-01"},
              {id:"b",ticker:"V",investimentoId:"v",valor:70,data:"2025-01-01"}];  // fora dos 12m
  const y=yieldOnCost(velho,divs,[velho],{hoje:HJ});
  assert.equal(y.anualizado,true);
  assert.equal(y.janela,"12 meses");
  assert.equal(y.acumulado,50);                   // o de 2025 fica fora
  assert.equal(y.pct,5);
});
test("yieldOnCost: ativo sem provento é marcado, não escondido", ()=>{
  const y=yieldOnCost(CART_P[1],[],CART_P,{hoje:HJ});
  assert.equal(y.acumulado,0);
  assert.equal(y.pct,0);
  assert.equal(y.semProvento,true);
});

test("yieldCarteira: denominador só de posições VIVAS de renda variável", ()=>{
  const y=yieldCarteira(CART_P,DIVS,{hoje:HJ});
  assert.equal(y.custo,9980);                     // 7700 + 2280 — o CDB fica fora
  assert.equal(y.ativosTotal,2);
  assert.equal(y.acumulado,300.85);
  assert.equal(y.linhas[0].ticker,"BBAS3");       // ordenado por acumulado desc
});
test("yieldCarteira: SUBESTIMADO enquanto houver ativo novo — e diz quantos", ()=>{
  // O ponto que a tela precisa declarar: ativo comprado em julho já está no
  // denominador com o custo cheio, mas ainda não teve ciclo de pagamento. Ler
  // "0,1%" como "a carteira rende mal" seria erro de leitura induzido pelo app.
  const y=yieldCarteira(CART_P,DIVS,{hoje:HJ});
  assert.equal(y.subestimado,true);
  assert.equal(y.ativosNovos,2);                  // ambos com <12 meses
  assert.equal(y.primeiraEntrada,"2026-03-01");
  assert.equal(y.ultimaEntrada,"2026-05-27");
  // com todos maduros, deixa de avisar
  const maduros=CART_P.map(i=>({...i,data:"2020-01-01"}));
  assert.equal(yieldCarteira(maduros,DIVS,{hoje:HJ}).subestimado,false);
});
test("yieldCarteira: encerrado ENTRA na série e FICA FORA do yield", ()=>{
  const comEnc=[...CART_P,{id:"morta",tipo:"Ações",ticker:"MORTA3",encerrado:true,dataEncerramento:"2026-07-31",
    quantidade:0,valorInvestido:0,valor:0,valorAtual:0,precoMedio:20}];
  const divs=[...DIVS,{id:"dm",ticker:"MORTA3",investimentoId:"morta",valor:45,data:"2026-06-15",tipo:"Dividendo"}];
  const y=yieldCarteira(comEnc,divs,{hoje:HJ});
  assert.equal(y.ativosTotal,2);                  // a encerrada não vira linha
  assert.equal(y.acumulado,300.85);               // nem entra no numerador
  assert.equal(y.custo,9980);                     // nem no denominador
  const r=resumoProventos(divs,comEnc,{hoje:HJ});
  assert.equal(r.serie.find(x=>x.mes==="2026-06").total,145);  // 100 + 45 — ENTRA na série
  assert.equal(r.deEncerrados,45);                // e aparece à parte, não some
  assert.equal(r.totalGeral,345.85);
});

test("validaProvento: data futura é agendamento, e a mensagem diz onde lançar", ()=>{
  const r=validaProvento({data:"2026-09-01",valor:10},{hoje:HJ});
  assert.equal(r.campo,"data");
  assert.match(r.mensagem,/agendamento/);
  assert.match(r.mensagem,/\+ Agendar/);
  assert.equal(validaProvento({data:"2026-08-21",valor:10},{hoje:HJ}),null);  // hoje passa
  assert.equal(validaProvento({data:"2026-08-20",valor:10},{hoje:HJ}),null);
});
test("validaProvento: data inválida e valor não-positivo são barrados", ()=>{
  assert.equal(validaProvento({data:"",valor:10},{hoje:HJ}).campo,"data");
  assert.equal(validaProvento({data:"03/08/2026",valor:10},{hoje:HJ}).campo,"data");
  assert.equal(validaProvento({data:"2026-08-01",valor:0},{hoje:HJ}).campo,"valor");
  assert.equal(validaProvento({data:"2026-08-01",valor:-5},{hoje:HJ}).campo,"valor");
  assert.match(validaProvento({data:"2026-08-01",valor:0},{hoje:HJ}).mensagem,/líquido de IR/);
});

test("backfillVinculoProvento: preenche o que casa e é idempotente", ()=>{
  const inv=[{id:"itub",ticker:"ITUB4",quantidade:57},{id:"bbas",ticker:"BBAS3",quantidade:10}];
  const divs=[
    {id:"a",ticker:"ITUB4",valor:1,data:"2026-08-03"},                    // sem vínculo → casa
    {id:"b",ticker:"BBAS3",investimentoId:"bbas",valor:2,data:"2026-07-01"}, // já tem
    {id:"c",ticker:"XXXX9",valor:3,data:"2026-07-01"},                    // não casa
  ];
  const r=backfillVinculoProvento(divs,inv);
  assert.equal(r.n,1);
  assert.equal(r.dividendos[0].investimentoId,"itub");
  assert.equal(r.dividendos[1].investimentoId,"bbas");
  assert.equal(r.dividendos[2].investimentoId,undefined);   // não inventa vínculo
  assert.equal(divs[0].investimentoId,undefined);           // não muta o original
  // idempotente: a 2ª passada não muda nada E devolve o MESMO array, para o
  // chamador poder pular a gravação na nuvem
  const r2=backfillVinculoProvento(r.dividendos,inv);
  assert.equal(r2.n,0);
  assert.equal(r2.dividendos,r.dividendos);
});
test("backfillVinculoProvento: lixo não derruba nem grava", ()=>{
  assert.equal(backfillVinculoProvento(null,null).n,0);
  assert.deepEqual(backfillVinculoProvento(null,null).dividendos,[]);
  assert.equal(backfillVinculoProvento([null,{semTicker:1}],[{id:"x",ticker:"A"}]).n,0);
});

// ── H: mês por string, imune a fuso (21/08/2026) ────────────────────────────
test("mesDe: extrai o mês SEM passar por new Date — imune ao fuso do navegador", ()=>{
  // O defeito real: new Date("2026-08-01") é meia-noite UTC; em São Paulo (−3)
  // e Nova York (−4) vira 31/07 local e getMonth() devolve JULHO. Medido com os
  // dados do Leo: 5 lançamentos do AU sumiam de agosto (R$ 85,00 de receita e
  // R$ 331,52 de despesa). Em Sydney (+10) não reproduz — por isso durou tanto.
  assert.equal(mesDe("2026-08-01"),"2026-08");   // o caso que quebrava
  assert.equal(mesDe("2026-08-31"),"2026-08");
  assert.equal(mesDe("2026-01-01"),"2026-01");   // virada de ano
  assert.equal(mesDe("2026-12-31"),"2026-12");
  // este teste roda em QUALQUER fuso e dá o mesmo resultado — é o ponto
  const viaDate=new Date("2026-08-01");
  const mesLocal=`2026-${String(viaDate.getMonth()+1).padStart(2,"0")}`;
  if(new Date().getTimezoneOffset()>0)          // fuso negativo (SP, NY)
    assert.notEqual(mesLocal,"2026-08","em fuso negativo new Date DEVE divergir — é o bug");
});
test("mesDe: lixo não vira mês inventado", ()=>{
  for(const x of [null,undefined,"",123,{}]) assert.equal(mesDe(x).length<=7,true);
  assert.equal(mesDe(null),"");
  assert.notEqual(mesDe("03/08/2026"),"2026-08");  // formato BR não é aceito por acidente
});
test("mesKeyDe: índice de mês base-0 vira chave base-1", ()=>{
  assert.equal(mesKeyDe(2026,0),"2026-01");
  assert.equal(mesKeyDe(2026,7),"2026-08");
  assert.equal(mesKeyDe(2026,11),"2026-12");
  // casa com mesDe, que é o par que faz a comparação funcionar
  assert.equal(mesDe("2026-08-01"),mesKeyDe(2026,7));
});

// ── Marca de origem: número sem fonte apurada não se grava (25/08/2026) ─────
const COM_FONTE={id:"a",tipo:"Ações",ticker:"AAA",preco_atual:18.6,variacao_dia:1.2,dy:8.8,fonteCotacao:"worker"};
const SEM_FONTE={id:"b",tipo:"Ações",ticker:"BBB",preco_atual:19.4,dy:0.088};   // veio da IA
test("sanitizaFontes: remove dado de mercado sem fonte reconhecida", ()=>{
  const {limpo,removidos}=sanitizaFontes({br:{investimentos:[COM_FONTE,SEM_FONTE]}});
  const [a,b]=limpo.br.investimentos;
  assert.equal(a.preco_atual,18.6);              // com fonte, intacto
  assert.equal(b.preco_atual,undefined);         // sem fonte, REMOVIDO
  assert.equal(b.dy,undefined);
  assert.equal(b.ticker,"BBB");                  // o ativo continua existindo
  assert.equal(removidos.length,1);
  assert.deepEqual(removidos[0].campos,["preco_atual","dy"]);
  assert.equal(removidos[0].fonte,null);
});
test("sanitizaFontes: fonte INVENTADA não passa — só a lista fechada", ()=>{
  const falso={id:"c",ticker:"CCC",preco_atual:10,fonteCotacao:"ia"};
  assert.equal(sanitizaFontes({br:{investimentos:[falso]}}).removidos.length,1);
  for(const f of FONTES_OK)
    assert.equal(sanitizaFontes({br:{investimentos:[{...falso,fonteCotacao:f}]}}).removidos.length,0);
});
test("sanitizaFontes: campo do USUÁRIO não é dado de mercado e não é tocado", ()=>{
  // precoMedio, quantidade e valorInvestido são digitados — a trava é para
  // número apurado de fonte externa, não para o que o Leo escreveu.
  const digitado={id:"d",ticker:"DDD",quantidade:100,precoMedio:20,valorInvestido:2000};
  const {limpo,removidos}=sanitizaFontes({br:{investimentos:[digitado]}});
  assert.equal(removidos.length,0);
  assert.equal(limpo.br.investimentos[0].precoMedio,20);
  assert.equal(temDadoDeMercado(digitado),false);
});
test("sanitizaFontes: preserva identidade quando não há o que remover", ()=>{
  const all={br:{investimentos:[COM_FONTE]}};
  assert.equal(sanitizaFontes(all).limpo,all);   // chamador pula a gravação
  assert.equal(sanitizaFontes(null).limpo,null);
  assert.deepEqual(sanitizaFontes({br:null,au:"lixo"}).removidos,[]);
});
test("marcaFonteLegado: marca o que não tem, respeita o que já tem", ()=>{
  const {marcado,n}=marcaFonteLegado({br:{investimentos:[COM_FONTE,SEM_FONTE]}});
  assert.equal(n,1);
  assert.equal(marcado.br.investimentos[0].fonteCotacao,"worker");  // não sobrescreve
  assert.equal(marcado.br.investimentos[1].fonteCotacao,"legado");
  // idempotente, e depois dela nada reprova — é a ordem obrigatória
  assert.equal(marcaFonteLegado(marcado).n,0);
  assert.equal(sanitizaFontes(marcado).removidos.length,0);
});
test("ORDEM: sem migração antes da trava, TODO ativo perde o preço", ()=>{
  // Dry-run real de 25/08/2026: 22 de 22 reprovariam sem a migração. Este
  // teste fixa a dependência de ordem, que é a parte perigosa do desenho.
  const carteira={br:{investimentos:[{id:"x",ticker:"X",preco_atual:10},{id:"y",ticker:"Y",preco_atual:20}]}};
  assert.equal(sanitizaFontes(carteira).removidos.length,2);
  assert.equal(sanitizaFontes(marcaFonteLegado(carteira).marcado).removidos.length,0);
});

test("limpaDyDeFonteDuvidosa: APAGA, não converte ×100", ()=>{
  // O dy do BR vinha do modelo em fração (0,088 = 8,8%). Converter preservaria
  // um número de origem não confiável só porque ele parece plausível.
  const all={br:{investimentos:[
    {id:"a",ticker:"BBAS3",dy:0.088},                          // IA, fração
    {id:"b",ticker:"QBE",dy:4.72,fonteCotacao:"worker"},       // Worker, %
    {id:"c",ticker:"NVDA",dy:0.5,fonteCotacao:"worker"},       // Worker, 0,5% legítimo
    {id:"d",ticker:"XXX"},                                     // sem dy
  ]}};
  const {limpo,n}=limpaDyDeFonteDuvidosa(all);
  const [a,b,c,d]=limpo.br.investimentos;
  assert.equal(n,1);
  assert.equal(a.dy,undefined);                 // apagado
  assert.equal(a.ticker,"BBAS3");               // o resto do ativo fica
  assert.equal(b.dy,4.72);
  assert.equal(c.dy,0.5);                       // 0,5 do Worker SOBREVIVE — a
  assert.equal(d.dy,undefined);                 // distinção é a fonte, não o valor
  // e NUNCA multiplica: se convertesse, a seria 8.8
  assert.notEqual(a.dy,8.8);
});
test("limpaDyDeFonteDuvidosa: idempotente e preserva identidade", ()=>{
  const ok={br:{investimentos:[{id:"b",dy:4.72,fonteCotacao:"worker"}]}};
  assert.equal(limpaDyDeFonteDuvidosa(ok).limpo,ok);
  assert.equal(limpaDyDeFonteDuvidosa(ok).n,0);
  assert.equal(limpaDyDeFonteDuvidosa(null).n,0);
});
test("composicaoAcoes: carteira vazia devolve lista vazia sem dividir por zero", ()=>{
  assert.deepEqual(composicaoAcoes([]),[]);
});

// ── Rentabilidade de Renda Variável (ações) ──────────────────────────────────
test("desde o início: ganho não realizado + realizado das vendas registradas", ()=>{
  const invs=[
    {ticker:"BBAS3",valorAtual:1200,valorInvestido:1000,vendas:[{resultado:50}]},
    {ticker:"ITUB4",valorAtual:800,valorInvestido:900,vendas:[]},
  ];
  const R=rentabilidadeAcoesDesdeInicio(invs);
  // não realizado: (1200-1000)+(800-900)=100 · realizado: 50 · total 150
  aprox(R.valor,150);
  aprox(R.pct,(100)/1900*100,0.01); // pct é só sobre o não realizado vs custo
});
test("desde o início: sem posições, tudo zerado sem dividir por zero", ()=>{
  const R=rentabilidadeAcoesDesdeInicio([]);
  aprox(R.valor,0);assert.equal(R.pct,null);
});
test("ganhoAcoesEntreSnapshots: desconta aporte do período e soma venda do período", ()=>{
  const snapIni=[{id:"a1",valorAtual:800}];
  const invs=[{id:"a1",valorAtual:966,aportes:[{data:"2026-06-10",quantidade:5,preco:40}],vendas:[{data:"2026-06-20",quantidade:2,preco:42}]}];
  const R=ganhoAcoesEntreSnapshots(invs,snapIni,"2026-06-01","2026-06-30");
  // 966 - 800 - 200(aporte) + 84(venda) = 50
  assert.equal(R.temBase,true);aprox(R.valor,50);aprox(R.pct,50/800*100,0.01);
});
test("ganhoAcoesEntreSnapshots: sem foto disponível, temBase é false", ()=>{
  const R=ganhoAcoesEntreSnapshots([{id:"a1",valorAtual:100}],null,"2026-01-01","2026-01-31");
  assert.equal(R.temBase,false);aprox(R.valor,0);
});
test("ganhoAcoesEntreSnapshots: ativo novo no período (sem base) não entra na conta", ()=>{
  const snapIni=[{id:"a1",valorAtual:500}];
  const invs=[{id:"a1",valorAtual:520},{id:"novo",valorAtual:300}]; // "novo" não tem foto anterior
  const R=ganhoAcoesEntreSnapshots(invs,snapIni,"2026-06-01","2026-06-30");
  aprox(R.valor,20); // só o a1 conta
});
test("rentabilidadeAcoes: monta mês e ano a partir do historico salvo", ()=>{
  const hist=[
    {mes:"2026-05",ativos:[{id:"a1",valorAtual:700}]},
    {mes:"2026-06",ativos:[{id:"a1",valorAtual:800}]},
  ];
  const invs=[{id:"a1",valorAtual:850,valorInvestido:600,vendas:[]}];
  const R=rentabilidadeAcoes(invs,hist,new Date(2026,6,10)); // 10/jul/2026
  assert.equal(R.mes.temBase,true);aprox(R.mes.valor,50);   // vs foto de junho (800)
  assert.equal(R.ano.temBase,true);aprox(R.ano.valor,150);  // vs foto mais antiga do ano (maio, 700)
  aprox(R.desdeInicio.valor,250); // 850-600, sem vendas
});
test("rentabilidadeAcoes: sem historico nenhum, mês/ano ficam sem base (honesto)", ()=>{
  const R=rentabilidadeAcoes([{id:"a1",valorAtual:100,valorInvestido:80}],[],new Date());
  assert.equal(R.mes.temBase,false);
  assert.equal(R.ano.temBase,false);
  assert.equal(R.desdeInicio.valor,20);
});

// ── Regressão: ação com indice/taxaRF default NÃO pode virar RF (bug real 14/07) ──
// Todo ativo nasce com indice:"CDI" e taxaRF:0 no formulário — inclusive ações.
// A classificação tem que usar SÓ o campo `tipo`, nunca indice/taxaRF.
test("isRFAtivo: ação com indice/taxaRF padrão (mas tipo='Ações') não é RF", ()=>{
  const acao={tipo:"Ações",ticker:"BBAS3",indice:"CDI",taxaRF:0,valorAtual:1000};
  assert.equal(isRFAtivo(acao),false);
});
test("isRFAtivo: só tipo Renda Fixa / Tesouro Direto conta como RF", ()=>{
  assert.equal(isRFAtivo({tipo:"Renda Fixa"}),true);
  assert.equal(isRFAtivo({tipo:"Tesouro Direto"}),true);
  assert.equal(isRFAtivo({tipo:"Ações"}),false);
  assert.equal(isRFAtivo({}),false); // sem tipo (legado) não vira RF por acidente
});
test("composicaoAcoes: ação com indice/taxaRF default entra no donut normalmente", ()=>{
  const invs=[
    {tipo:"Ações",ticker:"BBAS3",indice:"CDI",taxaRF:0,valorAtual:600},
    {tipo:"Ações",ticker:"ITUB4",indice:"CDI",taxaRF:0,valorAtual:400},
  ];
  const C=composicaoAcoes(invs);
  assert.equal(C.length,2);
  aprox(C[0].pct,60);aprox(C[1].pct,40);
});

// ── Valor líquido de RF (IR regressivo) ──────────────────────────────────────
test("calcValorLiquidoRF: replica o print real do C6 (20% de IR entre 181-360 dias)", ()=>{
  // Aplicado R$2.409,00, ~10 meses atrás, rende até R$2.743,88 bruto (como no print);
  // simulamos a taxa via ajuste fino, o que importa é a FAIXA e o cálculo do imposto.
  const inv={tipo:"Renda Fixa",indice:"CDI",taxaRF:"1.5",rfTipo:"pct",pctIndice:101.5,valorInvestido:2409,data:"2025-09-15"};
  const agora=new Date(2026,6,15); // 10 meses depois
  const R=calcValorLiquidoRF(inv,agora);
  aprox(R.imposto,R.rendimento*0.20,0.5); // faixa de 181-360 dias = 20%, dentro da tolerância do arredondamento de meses
  aprox(R.valorLiquido,R.valorBruto-R.imposto,0.02); // tolerância de 1 centavo por arredondamento independente
});
test("calcValorLiquidoRF: rendimento negativo não gera imposto negativo", ()=>{
  const inv={tipo:"Renda Fixa",indice:"Prefixado",taxaRF:"-5",valorInvestido:1000,data:"2026-01-01"};
  const R=calcValorLiquidoRF(inv,new Date(2026,3,1));
  assert.ok(R.rendimento<0);
  aprox(R.imposto,0);
  aprox(R.valorLiquido,R.valorBruto);
});
test("calcValorLiquidoRF: aplicação de longo prazo (>720 dias) cai na faixa de 15%", ()=>{
  const inv={tipo:"Renda Fixa",indice:"Prefixado",taxaRF:"12",valorInvestido:10000,data:"2023-01-01"};
  const R=calcValorLiquidoRF(inv,new Date(2026,6,15));
  aprox(R.imposto,R.rendimento*0.15,0.5);
});
test("calcValorLiquidoRF: aplicação recentíssima (faixa de 22,5%)", ()=>{
  const inv={tipo:"Renda Fixa",indice:"Prefixado",taxaRF:"12",valorInvestido:5000,data:"2026-06-01"};
  const R=calcValorLiquidoRF(inv,new Date(2026,6,15));
  aprox(R.imposto,R.rendimento*0.225,0.5);
});

// ── RF com série histórica real (BCB) ────────────────────────────────────────
test("compoeFatorDiario: 3 dias de CDI a 0,05%/dia, 100% do índice", ()=>{
  const serie=[{data:"2026-01-01",valor:0.05},{data:"2026-01-02",valor:0.05},{data:"2026-01-03",valor:0.05}];
  const f=compoeFatorDiario(serie,"2026-01-01","2026-01-03",100);
  aprox(f,Math.pow(1.0005,3),0.000001);
});
test("compoeFatorDiario: 101,5% do CDI multiplica a taxa do dia, não eleva à potência (C6, 31/12/2026)", ()=>{
  const f=compoeFatorDiario([{data:"2026-01-01",valor:0.05}],"2026-01-01","2026-01-01",101.5);
  assert.ok(Math.abs(f-1.0005075)<1e-12);
  // CDB real de 2.680 a 105,5%: 19 dias úteis de 01/12 a 28/12 → o C6 mostra 2.707,41
  const s=Array.from({length:19},(_,i)=>({data:`2026-12-${String(i+1).padStart(2,"0")}`,valor:0.050788}));
  assert.ok(Math.abs(2680*compoeFatorDiario(s,"2026-12-01","2026-12-31",105.5)-2707.4156)<1e-3);
});
test("compoeFatorDiario: dias fora do período ou sem registro (fim de semana) são ignorados", ()=>{
  const serie=[{data:"2025-12-31",valor:0.05},{data:"2026-01-01",valor:0.05},{data:"2026-01-05",valor:0.05}];
  const f=compoeFatorDiario(serie,"2026-01-01","2026-01-03",100); // só o dia 1 está no intervalo
  aprox(f,1.0005,0.000001);
});
test("compoeFatorMensal: 2 meses cheios de IPCA compõem; mês parcial (fim) não entra", ()=>{
  const serie=[{data:"2026-01-01",valor:0.5},{data:"2026-02-01",valor:0.3},{data:"2026-03-01",valor:0.4}];
  const f=compoeFatorMensal(serie,"2026-01-01","2026-03-01"); // até 01/03 exclusive
  aprox(f,1.005*1.003,0.000001);
});
test("calcValorAtualRFHistorico: usa série real quando cobre o período (CDI % do índice)", ()=>{
  const serie={CDI:[{data:"2026-01-01",valor:0.04},{data:"2026-01-02",valor:0.04}]};
  const inv={indice:"CDI",rfTipo:"pct",pctIndice:100,valorInvestido:1000,data:"2026-01-01"};
  const R=calcValorAtualRFHistorico(inv,serie,new Date(2026,0,3));
  assert.equal(R.fonte,"historico");
  aprox(R.valor,1000*Math.pow(1.0004,2),0.01);
});
test("calcValorAtualRFHistorico: sem série disponível (offline), cai para a fórmula fixa", ()=>{
  const inv={indice:"CDI",rfTipo:"pct",pctIndice:100,valorInvestido:1000,data:"2026-01-01"};
  const R=calcValorAtualRFHistorico(inv,null,new Date(2026,1,1));
  assert.equal(R.fonte,"formula");
  aprox(R.valor,calcValorAtualRF(inv,new Date(2026,1,1)));
});
test("calcValorAtualRFHistorico: série existe mas NÃO cobre a data de início do ativo, cai para fórmula", ()=>{
  const serie={CDI:[{data:"2026-06-01",valor:0.04}]}; // começa depois do ativo
  const inv={indice:"CDI",rfTipo:"pct",pctIndice:100,valorInvestido:1000,data:"2026-01-01"};
  const R=calcValorAtualRFHistorico(inv,serie,new Date(2026,6,1));
  assert.equal(R.fonte,"formula");
});
test("calcValorAtualRFHistorico: Prefixado nunca usa série (não depende de índice)", ()=>{
  const inv={indice:"Prefixado",taxaRF:"10",valorInvestido:1000,data:"2026-01-01"};
  const R=calcValorAtualRFHistorico(inv,{CDI:[{data:"2020-01-01",valor:0.04}]},new Date(2026,5,1));
  assert.equal(R.fonte,"formula");
});
test("calcValorAtualRFHistorico: IPCA+spread compõe correção real + spread anual composto", ()=>{
  const serie={IPCA:[{data:"2026-01-01",valor:0.5}]};
  const inv={indice:"IPCA",rfTipo:"mais",taxaRF:"9",valorInvestido:1000,data:"2026-01-01"};
  const R=calcValorAtualRFHistorico(inv,serie,new Date(2026,1,1)); // 1 mês depois
  assert.equal(R.fonte,"historico");
  const anos=(new Date(2026,1,1)-new Date("2026-01-01"))/(1000*60*60*24*365);
  aprox(R.valor,1000*1.005*Math.pow(1.09,anos),0.5);
});

// ── Bug real 15/07/2026: header/IR/líquido da RF divergiam do card ──────────
// Diagnosticado por engenharia reversa na UI: o header "Total" da aba Renda
// Fixa e o IR/líquido de cada card não batiam com o valor bruto mostrado no
// próprio card. Causa: calcValorLiquidoRF (usado no header e no IR/líquido)
// só conhecia calcValorAtualRF (taxa fixa de HOJE aplicada retroativamente),
// enquanto o card usa calcValorAtualRFHistorico (série real do BCB). Como a
// taxa de hoje é mais baixa que a média do índice ao longo do período, o
// caminho errado SUBESTIMA o rendimento — invisível em Prefixado (não hoje
// index), visível só em CDI/IPCA.
// A série abaixo é sintética (regra da casa: SEM rede nos testes), mas
// calibrada para reproduzir a magnitude real reportada pelo Leo no app
// (ativo IPCA+9,25%, aplicado R$6.680,00 em 30/10/2025, card mostrando
// ganho de R$709,17 em 15/07/2026 vs. R$644,55 implícito no IR/líquido).
test("BUG: calcValorLiquidoRF deveria usar a série histórica (como o card), mas ainda ignora o parâmetro", ()=>{
  const meses=["2025-10-01","2025-11-01","2025-12-01","2026-01-01","2026-02-01","2026-03-01","2026-04-01","2026-05-01","2026-06-01"];
  const serie={IPCA:meses.map(d=>({data:d,valor:0.478}))}; // ~5,87% a.a., realista p/ o período (mais alto que os 4,64% badge de hoje)
  const inv={tipo:"Renda Fixa",indice:"IPCA",rfTipo:"mais",taxaRF:"9.25",valorInvestido:6680,data:"2025-10-30"};
  const agora=new Date(2026,6,15);

  // Sanity check: o caminho do card (correto) dá ~709 de ganho com essa série.
  const card=calcValorAtualRFHistorico(inv,serie,agora);
  assert.equal(card.fonte,"historico");
  aprox(card.valor-6680,709.17,1);

  // calcValorLiquidoRF recebe a mesma série e usa o mesmo caminho do card
  // (fix: 3º parâmetro `series`, opcional). Antes do fix, o parâmetro extra
  // era ignorado (função só aceitava inv,agora), caía na fórmula de taxa
  // fixa, e este teste falhava mostrando ~644,55 em vez de ~709,17.
  const L=calcValorLiquidoRF(inv,agora,serie);
  aprox(L.rendimento,709.17,1);
});

// ── Rentabilidade RF agregada com série histórica (fonte: historico/formula/misto) ──
test("rentabilidadeRF: sem série (comportamento antigo intacto) → fonte 'formula'", ()=>{
  const inv={tipo:"Renda Fixa",indice:"Prefixado",taxaRF:"12",valorInvestido:10000,data:"2025-01-01"};
  const R=rentabilidadeRF([inv],new Date(2026,6,14));
  assert.equal(R.fonte,"formula");
});
test("rentabilidadeRF: série cobre TODOS os ativos → fonte 'historico'", ()=>{
  const serie={CDI:[{data:"2026-01-01",valor:0.04},{data:"2026-01-02",valor:0.04}]};
  const inv={tipo:"Renda Fixa",indice:"CDI",rfTipo:"pct",pctIndice:100,valorInvestido:1000,data:"2026-01-01"};
  const R=rentabilidadeRF([inv],new Date(2026,0,3),serie);
  assert.equal(R.fonte,"historico");
  aprox(R.valorTotal,1000*Math.pow(1.0004,2),0.01);
});
test("rentabilidadeRF: carteira mista (1 com cobertura, 1 sem) → fonte 'misto'", ()=>{
  const serie={CDI:[{data:"2026-01-01",valor:0.04}]}; // não cobre o Prefixado nem importaria (índice diferente)
  const comCobertura={tipo:"Renda Fixa",indice:"CDI",rfTipo:"pct",pctIndice:100,valorInvestido:1000,data:"2026-01-01"};
  const semCobertura={tipo:"Renda Fixa",indice:"Prefixado",taxaRF:"10",valorInvestido:500,data:"2025-01-01"};
  const R=rentabilidadeRF([comCobertura,semCobertura],new Date(2026,0,1),serie);
  assert.equal(R.fonte,"misto");
});
test("serieRentabilidadeRF: com série real, a curva reflete o índice de verdade (não a flat)", ()=>{
  const serie={CDI:[{data:"2026-01-01",valor:0.10},{data:"2026-01-02",valor:0.10},{data:"2026-01-03",valor:0.10}]};
  const inv={tipo:"Renda Fixa",indice:"CDI",rfTipo:"pct",pctIndice:100,valorInvestido:1000,data:"2026-01-01"};
  const s=serieRentabilidadeRF([inv],new Date(2026,0,1),new Date(2026,0,3),serie);
  assert.equal(s[0].pct,0);
  aprox(s[2].valor,1000*Math.pow(1.001,3),0.01); // 3 dias a 0,10%/dia compostos de verdade
});
test("serieRentabilidadeRF: sem série, comportamento antigo (flat) intacto", ()=>{
  const inv={tipo:"Renda Fixa",indice:"Prefixado",taxaRF:"12",valorInvestido:10000,data:"2026-01-01"};
  const s=serieRentabilidadeRF([inv],new Date(2026,5,30),new Date(2026,6,10));
  assert.equal(s[0].pct,0);
  assert.equal(s.length,11);
});

// ── Mesclagem IPCA oficial + prévia (IPCA-15) ────────────────────────────────
test("mesclarIPCAcomPrevia: oficial tem prioridade — prévia do mesmo mês é ignorada", ()=>{
  const oficial=[{data:"2026-05-01",valor:0.30}];
  const previa=[{data:"2026-05-01",valor:0.99}]; // valor diferente, mas o mês já é oficial
  const m=mesclarIPCAcomPrevia(oficial,previa);
  assert.equal(m.length,1);
  aprox(m[0].valor,0.30); // oficial venceu
});
test("mesclarIPCAcomPrevia: mês sem oficial ainda usa a prévia (preenche o buraco)", ()=>{
  const oficial=[{data:"2026-05-01",valor:0.30}];
  const previa=[{data:"2026-05-01",valor:0.99},{data:"2026-06-01",valor:0.45}]; // junho ainda não saiu oficial
  const m=mesclarIPCAcomPrevia(oficial,previa);
  assert.equal(m.length,2);
  const junho=m.find(p=>p.data==="2026-06-01");
  aprox(junho.valor,0.45);
});
test("mesclarIPCAcomPrevia: resultado sempre ordenado por data", ()=>{
  const oficial=[{data:"2026-03-01",valor:0.1}];
  const previa=[{data:"2026-05-01",valor:0.2},{data:"2026-04-01",valor:0.15}];
  const m=mesclarIPCAcomPrevia(oficial,previa);
  assert.deepEqual(m.map(p=>p.data),["2026-03-01","2026-04-01","2026-05-01"]);
});
test("mesclarIPCAcomPrevia: entra direto na composição mensal (compoeFatorMensal) sem mudar nada nela", ()=>{
  const oficial=[{data:"2026-01-01",valor:0.5}]; // fevereiro ainda não saiu oficial
  const previa=[{data:"2026-02-01",valor:0.3}];  // mas a prévia já tem
  const serieMesclada=mesclarIPCAcomPrevia(oficial,previa);
  const fSemPrevia=compoeFatorMensal(oficial,"2026-01-01","2026-03-01");
  const fComPrevia=compoeFatorMensal(serieMesclada,"2026-01-01","2026-03-01");
  aprox(fSemPrevia,1.005); // só janeiro conta
  aprox(fComPrevia,1.005*1.003); // janeiro + fevereiro (via prévia)
});
test("mesclarIPCAcomPrevia: entradas vazias não quebram", ()=>{
  assert.deepEqual(mesclarIPCAcomPrevia([],[]),[]);
  assert.deepEqual(mesclarIPCAcomPrevia(null,null),[]);
  assert.deepEqual(mesclarIPCAcomPrevia([{data:"2026-01-01",valor:0.1}],null),[{data:"2026-01-01",valor:0.1}]);
});

// ── Pro-rata do mês de compra (dados reais do CDB do Leo, 06/08/2025) ───────
test("compoeFatorMensalProRata: compra no meio do mês credita só a fração de dias", ()=>{
  const serie=[{data:"2025-08-01",valor:-0.11},{data:"2025-09-01",valor:0.48}];
  const f=compoeFatorMensalProRata(serie,"2025-08-06","2025-10-01");
  // agosto: 26 de 31 dias (06 a 31) → (1-0.0011)^(26/31); setembro inteiro
  const esperado=Math.pow(1-0.0011,26/31)*1.0048;
  aprox(f,esperado,0.000001);
});
test("compoeFatorMensalProRata: compra no dia 1 é equivalente ao mês cheio (sem pro-rata)", ()=>{
  const serie=[{data:"2025-08-01",valor:0.5}];
  const fPro=compoeFatorMensalProRata(serie,"2025-08-01","2025-09-01");
  const fCheio=1.005; // mês inteiro, sem desconto
  aprox(fPro,fCheio,0.0001);
});
test("compoeFatorMensalProRata: mês de compra sem dado na série não credita nada (honesto, não inventa)", ()=>{
  const serie=[{data:"2025-09-01",valor:0.48}]; // agosto ausente
  const f=compoeFatorMensalProRata(serie,"2025-08-06","2025-10-01");
  aprox(f,1.0048); // só setembro conta; agosto fica de fora sem fabricar número
});
test("compoeFatorMensalProRata: reduz (não elimina) o gap do CDB real — mais justo que excluir o mês inteiro", ()=>{
  const serie=[{data:"2025-08-01",valor:-0.11},{data:"2025-09-01",valor:0.48},{data:"2025-10-01",valor:0.09},
    {data:"2025-11-01",valor:0.18},{data:"2025-12-01",valor:0.33},{data:"2026-01-01",valor:0.33},
    {data:"2026-02-01",valor:0.7},{data:"2026-03-01",valor:0.88},{data:"2026-04-01",valor:0.67},
    {data:"2026-05-01",valor:0.58},{data:"2026-06-01",valor:0.16}];
  const inv={indice:"IPCA",rfTipo:"mais",taxaRF:"9.75",valorInvestido:7500,data:"2025-08-06"};
  const fator=compoeFatorMensalProRata(serie,"2025-08-06","2026-07-15");
  const anos=(new Date(2026,6,15)-new Date("2025-08-06"))/(1000*60*60*24*365);
  const valor=7500*fator*Math.pow(1+9.75/100,anos);
  // Tolerância medida (não arbitrária): o pro-rata mensal reduz o gap de ~11
  // meses de "excluir o mês inteiro", mas nunca elimina — a interpolação
  // diária proprietária de cada banco não é pública (ver doc de
  // compoeFatorMensalProRata acima). O resíduo real medido aqui é ~R$0,91
  // (0,087% do valor) sobre um CDB de 11 meses; investigado em 16/07/2026,
  // não é regressão de código (função não muda desde que este teste foi
  // escrito) — é o próprio limite documentado da aproximação.
  aprox(valor,8544.43,1); // reproduz o número real verificado à mão, dentro do resíduo esperado
});

// ============================================================================
// Análise fundamentalista — Graham, Bazin e checklist Buy and Hold
// ----------------------------------------------------------------------------
// ⚠️ Estas contas informam decisão de COMPRA e VENDA de ação. Todo valor
// esperado abaixo foi calculado por CAMINHO INDEPENDENTE (à mão / calculadora),
// nunca copiado do que o código produziu. Se um teste falhar, a suspeita
// começa no código, não no número esperado.
// ============================================================================

// ── Número de Graham ────────────────────────────────────────────────────────
// WEGE3 real (produção, 27/07/2026): LPA 1,49 · VPA 4,49 · preço 45,99
//   22,5 × 1,49 × 4,49 = 150,52725
//   √150,52725         = 12,26895…  → 12,27
//   (12,26895−45,99)/45,99 × 100 = −73,3226…% → −73,3%
test("Graham: número da WEGE3 com dados reais bate com a conta à mão", ()=>{
  const r=numeroGraham(1.49,4.49,45.99);
  assert.equal(r.numero,12.27);
  assert.equal(r.margem_seguranca_pct,-73.3);
  assert.equal(r.aplicavel,true);
});

test("Graham: margem é positiva quando o preço está abaixo do número", ()=>{
  // LPA 2 · VPA 8 → 22,5×2×8 = 360 → √360 = 18,97366…  → 18,97
  // preço 10 → (18,97366−10)/10 = +89,7366% → +89,7
  const r=numeroGraham(2,8,10);
  assert.equal(r.numero,18.97);
  assert.equal(r.margem_seguranca_pct,89.7);
});

test("Graham: LPA negativo devolve null e motivo, NUNCA NaN", ()=>{
  const r=numeroGraham(-1.5,4.49,45.99);
  assert.equal(r.numero,null);
  assert.equal(r.margem_seguranca_pct,null);
  assert.equal(r.aplicavel,false);
  assert.ok(/LPA/.test(r.motivo));
  // a prova de que o NaN não vazou: NaN !== null e é "number"
  assert.ok(!Number.isNaN(r.numero));
});

test("Graham: VPA negativo (patrimônio negativo) também é inaplicável", ()=>{
  const r=numeroGraham(1.49,-4.49,45.99);
  assert.equal(r.numero,null);
  assert.equal(r.aplicavel,false);
  assert.ok(/patrim/i.test(r.motivo));
});

test("Graham: LPA ou VPA ausente devolve null, não zero", ()=>{
  for(const r of [numeroGraham(null,4.49,45.99),numeroGraham(1.49,null,45.99),numeroGraham(undefined,undefined,45.99)]){
    assert.equal(r.numero,null);
    assert.equal(r.aplicavel,false);
  }
});

// ── Critério defensivo de Graham ────────────────────────────────────────────
test("Graham defensivo: WEGE3 reprova — 30,87 × 10,23 = 315,80", ()=>{
  const r=grahamDefensivo(30.87,10.23);
  assert.equal(r.produto,315.8);
  assert.equal(r.aprovado,false);
  assert.equal(r.pl_ok,false);
  assert.equal(r.pvp_ok,false);
});

test("Graham defensivo: BBAS3 aprova — 9,18 × 0,63 = 5,78", ()=>{
  const r=grahamDefensivo(9.18,0.63);
  assert.equal(r.produto,5.78);
  assert.equal(r.aprovado,true);
  assert.equal(r.pl_ok,true);
  assert.equal(r.pvp_ok,true);
});

test("Graham defensivo: o veredito é o PRODUTO, não os dois testes isolados", ()=>{
  // P/L 20 (falha o <15) mas P/VP 0,5 → produto 10 < 22,5 → aprova mesmo assim.
  // É assim que Graham aplicava: o produto permite compensação.
  const r=grahamDefensivo(20,0.5);
  assert.equal(r.pl_ok,false);
  assert.equal(r.pvp_ok,true);
  assert.equal(r.produto,10);
  assert.equal(r.aprovado,true);
});

test("Graham defensivo: P/L negativo NÃO vira 'barato' pelo produto negativo", ()=>{
  // ARMADILHA: −10 × 1 = −10, que é < 22,5. Sem a guarda, empresa com prejuízo
  // apareceria como aprovada no critério de preço.
  const r=grahamDefensivo(-10,1);
  assert.equal(r.aprovado,false);
  assert.equal(r.produto,null);
  assert.ok(/prejuízo/i.test(r.motivo));
});

test("Graham defensivo: P/VP negativo também é barrado", ()=>{
  const r=grahamDefensivo(10,-2);
  assert.equal(r.aprovado,false);
  assert.equal(r.produto,null);
});

// ── Preço-teto de Bazin ─────────────────────────────────────────────────────
test("Bazin: série cheia de 5 anos — média 1,00 ÷ 0,06 = 16,67", ()=>{
  // 1,00+1,20+0,80+1,10+0,90 = 5,00 → ÷5 = 1,00 → ÷0,06 = 16,6666… → 16,67
  const serie=[{ano:2021,valor:1.00},{ano:2022,valor:1.20},{ano:2023,valor:0.80},
               {ano:2024,valor:1.10},{ano:2025,valor:0.90}];
  const r=precoTetoBazin(serie,true,0.06,2026);
  assert.equal(r.media_provento,1);
  assert.equal(r.teto,16.67);
  assert.equal(r.anos_com_provento,5);
  assert.equal(r.historico_com_buraco,false);
});

test("Bazin: ano sem provento entra como ZERO na média (divide por 5, não por 4)", ()=>{
  // Sem 2023: 1,00+1,20+1,10+0,90 = 4,20 → ÷5 = 0,84 → ÷0,06 = 14,00
  // Se dividisse pelos PRESENTES daria 4,20/4/0,06 = 17,50 — teto 25% inflado
  // para uma empresa que deixou de pagar. É o erro que esta asserção trava.
  const serie=[{ano:2021,valor:1.00},{ano:2022,valor:1.20},
               {ano:2024,valor:1.10},{ano:2025,valor:0.90}];
  const r=precoTetoBazin(serie,false,0.06,2026);
  assert.equal(r.media_provento,0.84);
  assert.equal(r.teto,14);
  assert.notEqual(r.teto,17.5);          // o teto inflado NÃO pode aparecer
  assert.equal(r.anos_com_provento,4);
  assert.equal(r.historico_com_buraco,true);   // o teto vem, mas sinalizado
});

test("Bazin: ano corrente (incompleto) fica fora da janela", ()=>{
  // 2026 tem só 0,10 pago até agora; se entrasse, derrubaria a média
  const serie=[{ano:2021,valor:1.00},{ano:2022,valor:1.20},{ano:2023,valor:0.80},
               {ano:2024,valor:1.10},{ano:2025,valor:0.90},{ano:2026,valor:0.10}];
  const r=precoTetoBazin(serie,true,0.06,2026);
  assert.equal(r.media_provento,1);       // idêntico ao teste da série cheia
  assert.equal(r.teto,16.67);
  assert.equal(r.janela,"2021-2025");
});

test("Bazin: sem nenhum provento na janela devolve null, não zero", ()=>{
  const r=precoTetoBazin([{ano:2026,valor:0.5}],false,0.06,2026);
  assert.equal(r.teto,null);
  assert.equal(r.media_provento,null);
  assert.equal(r.historico_com_buraco,true);
});

test("Bazin: DY alvo configurável muda o teto proporcionalmente", ()=>{
  const serie=[{ano:2021,valor:1},{ano:2022,valor:1},{ano:2023,valor:1},
               {ano:2024,valor:1},{ano:2025,valor:1}];
  assert.equal(precoTetoBazin(serie,true,0.06,2026).teto,16.67);   // 1/0,06
  assert.equal(precoTetoBazin(serie,true,0.08,2026).teto,12.5);    // 1/0,08
});

// ── CAGR do lucro (4 anos = 3 períodos) ─────────────────────────────────────
test("CAGR lucro: WEGE3 real 4,208→6,376 bi em 3 períodos = +14,9%/ano", ()=>{
  // (6376219000/4208084000)^(1/3) − 1 = 0,1485757… → 14,9
  const r=cagrLucro([{ano:2022,valor:4208084000},{ano:2023,valor:5731670000},
                     {ano:2024,valor:6042593000},{ano:2025,valor:6376219000}]);
  assert.equal(r,14.9);
});

test("CAGR lucro: BBAS3 real 31,011→17,808 bi = −16,9%/ano", ()=>{
  const r=cagrLucro([{ano:2022,valor:31011000000},{ano:2023,valor:33818951000},
                     {ano:2024,valor:35439890000},{ano:2025,valor:17808000000}]);
  assert.equal(r,-16.9);
});

test("CAGR lucro: partir de prejuízo devolve null, nunca Infinity", ()=>{
  assert.equal(cagrLucro([{ano:2022,valor:-100},{ano:2025,valor:500}]),null);
  assert.equal(cagrLucro([{ano:2022,valor:500},{ano:2025,valor:-100}]),null);
  assert.equal(cagrLucro([{ano:2022,valor:0},{ano:2025,valor:500}]),null);
});

test("CAGR lucro: menos de 2 anos não dá taxa", ()=>{
  assert.equal(cagrLucro([{ano:2025,valor:100}]),null);
  assert.equal(cagrLucro([]),null);
  assert.equal(cagrLucro(null),null);
});

// ── Checklist Buy and Hold ──────────────────────────────────────────────────
const BASE_OK={
  anos_bolsa:26.5, anos_bolsa_minimo:true,
  anos_sem_prejuizo:4, lucro_anos_avaliados:4,
  cagr_provento_5a:41.3, pagou_todo_ano_5a:true,
  roe:33.2, div_liq_patrim:-0.2, cres_rec_5a:11.2,
  lucro_anual:[{ano:2022,valor:4208084000},{ano:2025,valor:6376219000}],
  vol_med_2m:362006000,
};
const cri=(r,id)=>r.criterios.find(c=>c.id===id);

test("checklist: são 8 critérios (payout e 20 trimestres ficaram fora)", ()=>{
  const r=checklistBuyAndHold(BASE_OK,null);
  assert.equal(r.criterios.length,8);
  assert.equal(r.avaliados,8);
  assert.ok(!r.criterios.some(c=>/payout/i.test(c.id)));
});

test("checklist: empresa boa aprova nos 8", ()=>{
  const r=checklistBuyAndHold(BASE_OK,null);
  assert.equal(r.aprovados,8);
  assert.equal(r.sem_dado,0);
});

// ⚠️ A ARMADILHA DO PROVENTO — o teste mais importante deste bloco
test("checklist: CAGR positivo COM ano pulado REPROVA no provento", ()=>{
  // A tabela do Fundamentus omite o ano sem pagamento, então uma empresa que
  // falhou em pagar ainda produz CAGR positivo (+8,8% no caso medido). Se o
  // critério olhasse só o CAGR, ela apareceria como "dividendos crescentes".
  const r=checklistBuyAndHold({...BASE_OK,cagr_provento_5a:8.8,pagou_todo_ano_5a:false},null);
  assert.equal(cri(r,"provento_crescente").passou,false);
  assert.equal(r.aprovados,7);
  assert.ok(/deixou de pagar/.test(cri(r,"provento_crescente").detalhe));
});

test("checklist: CAGR positivo E pagou todo ano aprova", ()=>{
  const r=checklistBuyAndHold({...BASE_OK,cagr_provento_5a:0.1,pagou_todo_ano_5a:true},null);
  assert.equal(cri(r,"provento_crescente").passou,true);
});

test("checklist: CAGR negativo reprova mesmo pagando todo ano (BBAS3 −15,2%)", ()=>{
  const r=checklistBuyAndHold({...BASE_OK,cagr_provento_5a:-15.2,pagou_todo_ano_5a:true},null);
  assert.equal(cri(r,"provento_crescente").passou,false);
});

test("checklist: anos_bolsa_minimo chega à tela para ela não mentir a idade", ()=>{
  // 26,5 é PISO do Yahoo, não a idade da WEG. A tela precisa do booleano para
  // escrever "mais de 26 anos" em vez de "26,5 anos".
  const r=checklistBuyAndHold(BASE_OK,null);
  const c=cri(r,"anos_bolsa");
  assert.equal(c.e_minimo,true);
  assert.equal(c.passou,true);
  assert.ok(/mais de/.test(c.detalhe));
});

test("checklist: CXSE3 com 5,3 anos passa, mas está na fronteira", ()=>{
  const r=checklistBuyAndHold({...BASE_OK,anos_bolsa:5.3,anos_bolsa_minimo:false},null);
  assert.equal(cri(r,"anos_bolsa").passou,true);
  assert.equal(cri(r,"anos_bolsa").e_minimo,false);
  // e 4,9 anos reprova — a régua é 5
  assert.equal(cri(checklistBuyAndHold({...BASE_OK,anos_bolsa:4.9},null),"anos_bolsa").passou,false);
});

test("checklist: 'sem prejuízo' é sobre 4 anos, não 'nunca'", ()=>{
  const r=checklistBuyAndHold(BASE_OK,null);
  assert.ok(/4 anos/.test(cri(r,"sem_prejuizo").nome));
  assert.ok(!/nunca/i.test(cri(r,"sem_prejuizo").nome));
  // 3 de 4 anos com lucro reprova
  const r2=checklistBuyAndHold({...BASE_OK,anos_sem_prejuizo:3},null);
  assert.equal(cri(r2,"sem_prejuizo").passou,false);
});

test("checklist: 'lucro crescente' é rotulado 4 anos (limite da fonte)", ()=>{
  const r=checklistBuyAndHold(BASE_OK,null);
  assert.ok(/4 anos/.test(cri(r,"cresc_lucro").nome));
});

test("checklist: critério desligado sai do denominador do placar", ()=>{
  const cfg={criterios:{...CHECKLIST_PADRAO.criterios,roe:false,liquidez:false}};
  const r=checklistBuyAndHold(BASE_OK,cfg);
  assert.equal(r.avaliados,6);          // 8 − 2 desligados
  assert.equal(r.aprovados,6);
  assert.equal(r.criterios.length,8);   // continuam na lista, só não contam
  assert.equal(cri(r,"roe").ligado,false);
});

test("checklist: corte de liquidez é configurável e respeitado", ()=>{
  const dados={...BASE_OK,vol_med_2m:2000000};
  assert.equal(cri(checklistBuyAndHold(dados,null),"liquidez").passou,true);          // padrão 1M
  assert.equal(cri(checklistBuyAndHold(dados,{corte_liquidez:11000000}),"liquidez").passou,false); // corte Investidor10
  assert.equal(checklistBuyAndHold(dados,{corte_liquidez:11000000}).corte_liquidez,11000000);
});

test("checklist: campo ausente vira 'sem dado' (null), não reprovação silenciosa", ()=>{
  // Banco não tem div_liq_patrim no Fundamentus — não pode virar "reprovado"
  const r=checklistBuyAndHold({...BASE_OK,div_liq_patrim:null,roe:null},null);
  assert.equal(cri(r,"divida").passou,null);
  assert.equal(cri(r,"roe").passou,null);
  assert.equal(r.sem_dado,2);
  assert.equal(r.aprovados,6);   // null não conta como aprovado
  assert.equal(r.avaliados,8);   // mas continua ligado, então segue no denominador
});

test("checklist: dados vazios não explodem", ()=>{
  const r=checklistBuyAndHold({},null);
  assert.equal(r.aprovados,0);
  assert.equal(r.sem_dado,8);
  assert.ok(r.criterios.every(c=>c.passou===null));
});

// ============================================================================
// FII — triagem
// ----------------------------------------------------------------------------
// ⚠️ Informa decisão de COMPRA. Valores esperados calculados por caminho
// independente, nunca copiados do que o código produziu.
// ============================================================================

// série mensal auxiliar: n pagamentos de `v`, terminando em fim (YYYY-MM)
const serieFii=(n,v,fimAno,fimMes,pular=[])=>{
  const out=[];
  for(let i=n-1;i>=0;i--){
    const t=fimAno*12+(fimMes-1)-i, y=Math.floor(t/12), m=t%12+1;
    const mk=`${y}-${String(m).padStart(2,"0")}`;
    if(pular.includes(mk))continue;
    out.push({data:`${mk}-28`,valor:v});
  }
  return out;
};

// ── Tipo derivado ───────────────────────────────────────────────────────────
test("FII: tipo vem de Qtd de imóveis, não do campo Segmento", ()=>{
  // O Segmento do Fundamentus chama MXRF11 (papel) de "Logística" — inservível.
  assert.equal(tipoFii(60),"tijolo");   // HGLG11
  assert.equal(tipoFii(0),"papel");     // MXRF11 / KNCR11
  assert.equal(tipoFii(null),null);     // sem dado ≠ papel
});

// ── ⚠️ Zero-filler: o teste mais importante deste bloco ─────────────────────
test("FII de papel: vacância e cap rate vêm NULL, nunca 0", ()=>{
  // 412 dos 560 fundos trazem vacância 0,00% na tabela; a maioria por não ter
  // imóvel. Se virasse 0, um filtro "vacância < 5%" os aprovaria como exemplares.
  const r=metricasImovel(0,0,0);
  assert.equal(r.vacancia,null);
  assert.equal(r.cap_rate,null);
  assert.equal(r.aplicavel,false);
  assert.notEqual(r.vacancia,0);   // trava explícita contra a regressão
});

test("FII de tijolo com 0% de vacância é dado REAL, não filler", ()=>{
  // TRXF11 tem 97 imóveis e 0,00% — totalmente locado. Zerar isso seria perder
  // informação boa.
  const r=metricasImovel(97,0,7.7);
  assert.equal(r.vacancia,0);
  assert.equal(r.cap_rate,7.7);
  assert.equal(r.aplicavel,true);
});

// ── DY calculado ────────────────────────────────────────────────────────────
test("FII: DY do MXRF11 = 12,40% (soma 1,20 ÷ 9,68)", ()=>{
  // 12 × 0,10 = 1,20 · 1,20/9,68 = 12,3966…% → 12,40
  const r=dyFii12m(serieFii(12,0.10,2026,6),9.68);
  assert.equal(r.soma_12m,1.2);
  assert.equal(r.dy_pct,12.4);
  assert.equal(r.meses_pagos,12);
  assert.equal(r.pagou_todos_12m,true);
});

test("FII: NUNCA usar o DY publicado — o calculado é outro número", ()=>{
  // O Fundamentus exibe 13,30% para o MXRF11; o histórico dele dá 12,40%.
  // Esta asserção existe para travar a tentação de ler o campo pronto.
  const r=dyFii12m(serieFii(12,0.10,2026,6),9.68);
  assert.notEqual(r.dy_pct,13.3);
});

test("FII com menos de 12 meses de histórico: DY null, não parcial", ()=>{
  // Fundo com 6 meses somaria meio ano e pareceria render metade.
  const r=dyFii12m(serieFii(6,0.10,2026,6),9.68);
  assert.equal(r.dy_pct,null);
  assert.equal(r.soma_12m,null);
  assert.ok(/menor que 12 meses/.test(r.motivo));
});

test("FII: mês sem pagamento no meio da série reprova a consistência", ()=>{
  // 11 pagamentos numa janela de 12 → soma 1,10 → DY 11,36%, mas pagou_todos false
  const r=dyFii12m(serieFii(24,0.10,2026,6,["2026-02"]),9.68);
  assert.equal(r.meses_pagos,11);
  assert.equal(r.pagou_todos_12m,false);
  assert.equal(r.soma_12m,1.1);
  assert.equal(r.dy_pct,11.36);
});

test("FII: janela é trailing 12m, não 'os 12 últimos pagamentos'", ()=>{
  // Com 24 meses e um buraco, pegar os 12 pagamentos mais recentes alcançaria
  // 13 meses atrás e inflaria o DY. A janela por mês evita isso.
  const r=dyFii12m(serieFii(24,0.10,2026,6,["2026-02"]),9.68);
  assert.equal(r.soma_12m,1.1);      // 11 pagamentos, não 12
  assert.notEqual(r.soma_12m,1.2);
});

test("FII: DY sem preço válido devolve null, não Infinity", ()=>{
  assert.equal(dyFii12m(serieFii(12,0.10,2026,6),0).dy_pct,null);
  assert.equal(dyFii12m(serieFii(12,0.10,2026,6),null).dy_pct,null);
});

// ── Tendência ───────────────────────────────────────────────────────────────
test("FII: tendência compara 12m recentes com os 12 anteriores", ()=>{
  // 12 × 0,10 = 1,20 contra 12 × 0,08 = 0,96 → (1,20/0,96−1) = +25,0%
  const h=[...serieFii(12,0.08,2025,6),...serieFii(12,0.10,2026,6)];
  assert.equal(tendenciaFii(h),25);
});

test("FII: sem 24 meses não há tendência — null, não zero", ()=>{
  assert.equal(tendenciaFii(serieFii(12,0.10,2026,6)),null);
});

// ── Filtro composto ─────────────────────────────────────────────────────────
const TIJOLO_BOM={papel:"HGLG11",cotacao:105,pvp:0.89,liquidez:3000000,qtd_imoveis:60,
  vacancia:3.2,cap_rate:7.7,dy_pct:8.57,pagou_todos_12m:true,meses_pagos:12};
const criF=(r,id)=>r.criterios.find(c=>c.id===id);

test("FII: tijolo bom passa nos 5 critérios", ()=>{
  const r=filtraFii(TIJOLO_BOM,null);
  assert.equal(r.tipo,"tijolo");
  assert.equal(r.aprovado,true);
  assert.equal(r.aprovados,5);
  assert.equal(r.sem_dado,0);
});

test("FII: régua de DY é diferente para papel e tijolo", ()=>{
  // 9% aprova tijolo (≥8) e reprova papel (≥10) — régua única faria tijolo
  // parecer sempre pior, já que papel carrega risco de crédito.
  const tij=filtraFii({...TIJOLO_BOM,dy_pct:9},null);
  const pap=filtraFii({...TIJOLO_BOM,qtd_imoveis:0,dy_pct:9},null);
  assert.equal(criF(tij,"dy").passou,true);
  assert.equal(criF(pap,"dy").passou,false);
  assert.ok(/tijolo/.test(criF(tij,"dy").nome));
  assert.ok(/papel/.test(criF(pap,"dy").nome));
});

test("FII de papel: vacância fica 'sem dado', não aprovada por ter 0%", ()=>{
  const r=filtraFii({...TIJOLO_BOM,qtd_imoveis:0,vacancia:0,cap_rate:0,dy_pct:12},null);
  assert.equal(r.tipo,"papel");
  assert.equal(criF(r,"vacancia").passou,null);   // null, NÃO true
  assert.equal(r.vacancia,null);
  assert.equal(r.sem_dado,1);
  assert.equal(r.aprovado,true);                 // sem dado não reprova
});

test("FII: P/VP acima do teto reprova", ()=>{
  assert.equal(criF(filtraFii({...TIJOLO_BOM,pvp:1.30},null),"pvp").passou,false);
  assert.equal(criF(filtraFii({...TIJOLO_BOM,pvp:1.05},null),"pvp").passou,true); // limite inclusivo
});

test("FII: critério desligado sai do denominador", ()=>{
  const r=filtraFii(TIJOLO_BOM,{criterios:{...FII_PADRAO.criterios,vacancia:false,liquidez:false}});
  assert.equal(r.avaliados,3);
  assert.equal(r.criterios.length,5);
  assert.equal(criF(r,"vacancia").ligado,false);
});

test("FII: corte de liquidez é configurável", ()=>{
  const f={...TIJOLO_BOM,liquidez:600000};
  assert.equal(criF(filtraFii(f,null),"liquidez").passou,true);              // padrão 500k
  assert.equal(criF(filtraFii(f,{liquidez_min:1000000}),"liquidez").passou,false);
});

test("FII: fundo sem dado nenhum não explode e não aprova por omissão", ()=>{
  const r=filtraFii({papel:"XXXX11"},null);
  assert.equal(r.tipo,null);
  assert.equal(r.sem_dado,5);
  assert.equal(r.aprovados,0);
});

// ── Série mensal de rendimentos (o gráfico mais importante da tela de FII) ──
test("FII série: mês sem pagamento vira BURACO explícito, não some nem vira 0", ()=>{
  // A fonte omite o mês sem pagamento. Se a série só trouxesse os pontos
  // existentes, o gráfico ligaria fev a abr e esconderia que março falhou —
  // que é exatamente o sinal que o investidor precisa ver.
  const h=[{data:"2026-02-27",valor:0.10},{data:"2026-04-30",valor:0.10},{data:"2026-05-29",valor:0.10}];
  const s=serieRendimentosFii(h,{meses:4});
  assert.equal(s.length,4);
  assert.deepEqual(s.map(p=>p.mes),["2026-02","2026-03","2026-04","2026-05"]);
  const mar=s.find(p=>p.mes==="2026-03");
  assert.equal(mar.valor,null);      // null, NÃO zero
  assert.equal(mar.vazio,true);
  assert.notEqual(mar.valor,0);      // trava contra a regressão
});

test("FII série: mês com DOIS pagamentos soma e sinaliza", ()=>{
  // MXRF11 teve isso em jun/2019 e out/2025. Não dá para distinguir
  // distribuição extra de linha duplicada, então soma e avisa.
  const h=[{data:"2025-10-31",valor:0.10},{data:"2025-10-31",valor:0.10},{data:"2025-11-28",valor:0.10}];
  const s=serieRendimentosFii(h,{meses:2});
  const out=s.find(p=>p.mes==="2025-10");
  assert.equal(out.valor,0.2);
  assert.equal(out.lancamentos,2);
  assert.equal(out.multiplo,true);
  assert.equal(s.find(p=>p.mes==="2025-11").multiplo,false);
});

test("FII série: eixo é contínuo mesmo com buraco longo", ()=>{
  const h=[{data:"2024-01-31",valor:0.5},{data:"2024-06-28",valor:0.5}];
  const s=serieRendimentosFii(h,{meses:6});
  assert.equal(s.length,6);
  assert.equal(s.filter(p=>p.vazio).length,4);   // fev,mar,abr,mai
});

test("FII série: sem histórico devolve lista vazia, não explode", ()=>{
  assert.deepEqual(serieRendimentosFii([],{meses:12}),[]);
  assert.deepEqual(serieRendimentosFii(null),[]);
});

test("FII resumo: conta meses sem pagamento e detecta queda", ()=>{
  // 1ª metade média 1,00 · 2ª metade média 0,50 → −50% → "queda"
  const s=serieRendimentosFii([
    {data:"2026-01-31",valor:1},{data:"2026-02-27",valor:1},
    {data:"2026-03-31",valor:0.5},{data:"2026-04-30",valor:0.5},
  ],{meses:4});
  const r=resumoRendimentosFii(s);
  assert.equal(r.media,0.75);
  assert.equal(r.min,0.5); assert.equal(r.max,1);
  assert.equal(r.variacao_pct,-50);
  assert.equal(r.tendencia,"queda");
  assert.equal(r.meses_sem_pagamento,0);
});

test("FII resumo: rendimento estável não é rotulado como tendência", ()=>{
  const s=serieRendimentosFii([1,2,3,4].map((_,i)=>({data:`2026-0${i+1}-28`,valor:0.10})),{meses:4});
  assert.equal(resumoRendimentosFii(s).tendencia,"estável");
});

// ── Recorte do ruído inicial (P/VP) ─────────────────────────────────────────
test("FII P/VP: descarta os primeiros meses e reporta a faixa da janela", ()=>{
  // 40 meses: os 24 primeiros com ruído (até 9,0), os 16 últimos entre 0,8 e 1,0.
  // (é o caso real: MXRF11 tem ~115 meses, então cortar 24 sobra muito.)
  const serie=[];
  for(let i=0;i<40;i++){
    const y=2020+Math.floor(i/12), m=String(i%12+1).padStart(2,"0");
    serie.push({mes:`${y}-${m}`,valor:i<24?9-i*0.3:0.8+(i-24)*0.01});
  }
  const r=serieRecortada(serie,{descartarMeses:24});
  assert.equal(r.pontos.length,16);
  assert.equal(r.descartados,24);
  assert.ok(r.max<1.1);            // o pico de 9,0 saiu da janela
  assert.ok(r.min>=0.8);
});

test("FII P/VP: série curta não é recortada até sobrar nada", ()=>{
  // com 8 pontos, descartar 24 deixaria zero — devolve os que existem, sem
  // ressuscitar ruído (aqui não há ruído: a série toda cabe)
  const serie=Array.from({length:8},(_,i)=>({mes:`2026-0${i+1}`,valor:1+i*0.01}));
  const r=serieRecortada(serie,{descartarMeses:24});
  assert.equal(r.pontos.length,8);
  assert.equal(r.descartados,0);
});

test("FII P/VP: série longa é afinada para não pesar na tela", ()=>{
  const serie=Array.from({length:2379},(_,i)=>({mes:`20${17+Math.floor(i/250)}-01`,valor:1}));
  const r=serieRecortada(serie,{descartarMeses:0,maxPontos:180});
  assert.ok(r.pontos.length<=180);
  assert.ok(r.pontos.length>100);
});

test("FII série: janela ancorada em `ate` revela fundo que parou de pagar", ()=>{
  // GSFI11 pagou uma vez em jun/2017 e nunca mais. Ancorando na série (padrão),
  // a janela seria 2017 e mostraria barra cheia — escondendo que o fundo morreu.
  const h=[{data:"2017-06-30",valor:0.5}];
  const naSerie=serieRendimentosFii(h,{meses:12});
  assert.equal(naSerie.filter(p=>p.vazio).length,11);   // 11 buracos + 1 barra
  assert.equal(naSerie.at(-1).mes,"2017-06");
  // ancorada em hoje: 12 meses de buraco, que é a verdade
  const hoje=serieRendimentosFii(h,{meses:12,ate:"2026-08-01"});
  assert.equal(hoje.filter(p=>p.vazio).length,12);
  assert.equal(hoje.at(-1).mes,"2026-08");
  assert.ok(hoje.every(p=>p.valor===null));
});

test("FII resumo: buraco no FIM é defasagem da fonte, não pagamento falhado", ()=>{
  // Todo fundo tem 1-2 meses vazios no fim porque a fonte publica com atraso.
  // Contar isso como "mês sem distribuição" daria alarme falso em todos.
  const s=serieRendimentosFii([
    {data:"2026-04-30",valor:1},{data:"2026-05-29",valor:1},{data:"2026-06-30",valor:1},
  ],{meses:5,ate:"2026-08-15"});
  const r=resumoRendimentosFii(s);
  assert.equal(r.meses_sem_pagamento,0);      // nenhum buraco no MEIO
  assert.equal(r.meses_desde_ultimo,2);       // jul e ago: fonte não publicou
});

test("FII resumo: buraco no MEIO continua sendo contado", ()=>{
  const s=serieRendimentosFii([
    {data:"2026-03-31",valor:1},{data:"2026-05-29",valor:1},{data:"2026-06-30",valor:1},
  ],{meses:4,ate:"2026-06-30"});
  const r=resumoRendimentosFii(s);
  assert.equal(r.meses_sem_pagamento,1);      // abril
  assert.equal(r.meses_desde_ultimo,0);
});

test("FII resumo: fundo que parou de pagar acusa o tempo parado", ()=>{
  const s=serieRendimentosFii([{data:"2017-06-30",valor:0.5}],{meses:36,ate:"2026-08-01"});
  const r=resumoRendimentosFii(s);
  assert.equal(r.meses_desde_ultimo,36);      // nada na janela inteira
});

// ── Cobertura da distribuição pelo FFO (agregada) ───────────────────────────
test("FII FFO: cobertura AGREGADA, não média de percentuais", ()=>{
  // soma FFO 300 / soma dist 400 = 75,0%
  // (a média dos percentuais daria (100+50)/2 = 75 por coincidência aqui, então
  //  o caso seguinte usa tamanhos diferentes para separar os métodos)
  const r=coberturaFfoFii(
    [{mes:"2025-09",valor:100},{mes:"2025-12",valor:200}],
    [{mes:"2025-09",valor:100},{mes:"2025-12",valor:300}]);
  assert.equal(r.soma_ffo,300); assert.equal(r.soma_distribuido,400);
  assert.equal(r.cobertura_agregada_pct,75);
});

test("FII FFO: agregada dá peso por tamanho, média de percentuais não", ()=>{
  // trimestre pequeno com 200% e trimestre grande com 50%:
  //   média de percentuais = 125% (parece saudável)
  //   agregada = (20+500)/(10+1000) = 51,5% (a verdade)
  const r=coberturaFfoFii(
    [{mes:"2025-09",valor:20},{mes:"2025-12",valor:500}],
    [{mes:"2025-09",valor:10},{mes:"2025-12",valor:1000}]);
  assert.equal(r.cobertura_agregada_pct,51.5);
  assert.notEqual(r.cobertura_agregada_pct,125);
});

test("FII FFO: cobertura é FFO÷distribuído — <100% significa pagar além do que ganha", ()=>{
  // A régua de cor (<100 vermelho) só fecha nesta direção. Com dist÷FFO, um
  // fundo distribuindo acima do resultado daria >100% e sairia verde.
  const r=coberturaFfoFii([{mes:"2026-03",valor:115164429}],[{mes:"2026-03",valor:135779512}]);
  assert.equal(r.linhas[0].cobertura_pct,84.8);
  assert.ok(r.cobertura_agregada_pct<100);
  assert.equal(r.alerta,"distribuindo acima do resultado");
});

test("FII FFO: trimestre sem distribuição NÃO some — vira null e conta zero", ()=>{
  // Zero-filler, 5ª vez: "—" na tela, nunca 0,00. E entra no agregado como
  // zero, porque não distribuir é informação.
  const r=coberturaFfoFii(
    [{mes:"2025-09",valor:100},{mes:"2025-12",valor:100}],
    [{mes:"2025-09",valor:0}, {mes:"2025-12",valor:100}]);
  assert.equal(r.linhas.length,2);                    // as duas aparecem
  const semDist=r.linhas.find(l=>l.mes==="2025-09");
  assert.equal(semDist.distribuido,null);             // null, NÃO 0
  assert.notEqual(semDist.distribuido,0);
  assert.equal(semDist.cobertura_pct,null);           // "—", não Infinity
  assert.equal(r.soma_distribuido,100);               // contou como zero
  assert.equal(r.cobertura_agregada_pct,200);         // 200/100
  assert.equal(r.trimestres_sem_distribuicao,1);
});

test("FII FFO: negativo mostra o valor e marca cobertura n/a", ()=>{
  const r=coberturaFfoFii([{mes:"2024-03",valor:-155513142}],[{mes:"2024-03",valor:100000000}]);
  assert.equal(r.linhas[0].ffo,-155513142);           // valor negativo preservado
  assert.equal(r.linhas[0].cobertura_pct,null);       // n/a, não percentual torto
  assert.equal(r.linhas[0].ffo_negativo,true);
  assert.equal(r.tem_ffo_negativo,true);
});

test("FII FFO: negativo SUBTRAI do agregado — não é descartado nem vira n/a global", ()=>{
  // 3 trimestres: +100, -40, +100 · distribuído 50 em cada um.
  // Agregado correto = (100-40+100)/150 = 106,7%.
  // Se o negativo fosse DESCARTADO daria 200/100 = 200% — um fundo que teve
  // prejuízo operacional pareceria o dobro de coberto. É o erro que este teste barra.
  const r=coberturaFfoFii(
    [{mes:"2025-06",valor:100},{mes:"2025-09",valor:-40},{mes:"2025-12",valor:100}],
    [{mes:"2025-06",valor:50},{mes:"2025-09",valor:50},{mes:"2025-12",valor:50}]);
  assert.equal(r.soma_ffo,160);                       // 100-40+100, com o sinal
  assert.equal(r.soma_distribuido,150);               // o trimestre negativo pagou: conta
  assert.equal(r.cobertura_agregada_pct,106.7);
  assert.notEqual(r.cobertura_agregada_pct,200);      // descarte silencioso
  assert.notEqual(r.cobertura_agregada_pct,null);     // "n/a" contaminando o agregado
  assert.equal(r.linhas.find(l=>l.mes==="2025-09").cobertura_pct,null);  // só a LINHA é n/a
  assert.equal(r.janela,3);                           // continua na janela, não sumiu
});

test("FII FFO: tem_ffo_negativo olha só a janela, não a série inteira", ()=>{
  // MXRF11 real: único FFO negativo é 2016-12, fora dos 12 trimestres exibidos.
  // O aviso não pode disparar apontando para algo que não está na tela — foi
  // exatamente esse o defeito da legenda do gráfico antigo.
  const ffo=[{mes:"2016-12",valor:-155513142}],div=[{mes:"2016-12",valor:1}];
  for(let i=0;i<12;i++){const y=2023+Math.floor(i/4),m=String((i%4)*3+3).padStart(2,"0");
    ffo.push({mes:`${y}-${m}`,valor:100}); div.push({mes:`${y}-${m}`,valor:100});}
  const r=coberturaFfoFii(ffo,div);
  assert.equal(r.janela,12);
  assert.equal(r.tem_ffo_negativo,false);             // o negativo ficou fora
  assert.equal(r.soma_ffo,1200);                      // e não contaminou o agregado
});

test("FII FFO: janela padrão 12 e o rótulo reflete a quantidade REAL", ()=>{
  const ffo=[],div=[];
  for(let i=0;i<38;i++){const y=2017+Math.floor(i/4),m=String((i%4)*3+3).padStart(2,"0");
    ffo.push({mes:`${y}-${m}`,valor:100}); div.push({mes:`${y}-${m}`,valor:100});}
  const r=coberturaFfoFii(ffo,div);
  assert.equal(r.linhas.length,12);
  assert.equal(r.janela,12);                          // rótulo usa isto
  // série curta: janela reporta o que existe, não o pedido
  const curta=coberturaFfoFii(ffo.slice(-5),div.slice(-5));
  assert.equal(curta.janela,5);
});

test("FII FFO: linhas vêm mais recente primeiro", ()=>{
  const r=coberturaFfoFii(
    [{mes:"2025-09",valor:1},{mes:"2025-12",valor:2},{mes:"2026-03",valor:3}],
    [{mes:"2025-09",valor:1},{mes:"2025-12",valor:2},{mes:"2026-03",valor:3}]);
  assert.deepEqual(r.linhas.map(l=>l.mes),["2026-03","2025-12","2025-09"]);
});

test("FII FFO: sem distribuição alguma na janela devolve null, não zero", ()=>{
  const r=coberturaFfoFii([{mes:"2025-12",valor:100}],[{mes:"2025-12",valor:0}]);
  assert.equal(r.cobertura_agregada_pct,null);
  assert.equal(r.alerta,null);
});

// ── Recorrências pessoais (28/12/2026) ───────────────────────────────────────
const recM=(x={})=>({id:"r",tipo:"despesa",valor:100,frequencia:"mensal",dia:5,...x});
const lanc=(data,x={})=>({id:data,recorrenciaId:"r",data,valor:100,tipo:"despesa",...x});
test("recorrência: 3 meses sem abrir → lança os 3 que faltam", ()=>{
  assert.deepEqual(pendentesRecorrencia(recM(),[lanc("2026-09-05")],"2026-12-28"),["2026-10-05","2026-11-05","2026-12-05"]);
});
test("recorrência: dia 31 lança no último dia do mês curto e volta ao 31", ()=>{
  assert.deepEqual(pendentesRecorrencia(recM({dia:31}),[lanc("2027-01-31")],"2027-04-30"),["2027-02-28","2027-03-31","2027-04-30"]);
  assert.deepEqual(pendentesRecorrencia(recM({dia:31}),[lanc("2026-09-30")],"2026-10-31"),["2026-10-31"]);
});
test("recorrência: sem histórico, só a do mês atual e só depois do dia", ()=>{
  assert.deepEqual(pendentesRecorrencia(recM(),[],"2026-12-04"),[]);
  assert.deepEqual(pendentesRecorrencia(recM(),[],"2026-12-05"),["2026-12-05"]);
});
test("recorrência: já lançado no mês (mesmo com data editada) não repete", ()=>{
  assert.deepEqual(pendentesRecorrencia(recM(),[lanc("2026-12-02")],"2026-12-28"),[]);
});
test("recorrência: ocorrência apagada não volta (ultimoLanc)", ()=>{
  assert.deepEqual(pendentesRecorrencia(recM({ultimoLanc:"2026-12-05"}),[],"2026-12-28"),[]);
});
test("recorrência: o que você lançou à mão (±3 dias, mesmo valor) não duplica", ()=>{
  const manual={id:"m",data:"2026-11-07",valor:100,tipo:"despesa"};
  assert.deepEqual(pendentesRecorrencia(recM(),[lanc("2026-10-05"),manual],"2026-12-28"),["2026-12-05"]);
});
test("recorrência: semanal e quinzenal recuperam as perdidas na fase certa", ()=>{
  assert.deepEqual(pendentesRecorrencia(recM({frequencia:"semanal",diaSemana:1}),[lanc("2026-12-07")],"2026-12-28"),["2026-12-14","2026-12-21","2026-12-28"]);
  assert.deepEqual(pendentesRecorrencia(recM({frequencia:"quinzenal",diaSemana:1}),[lanc("2026-11-30")],"2026-12-28"),["2026-12-14","2026-12-28"]);
});
test("recorrência: com primeira parcela, começa nela e não antes", ()=>{
  assert.deepEqual(pendentesRecorrencia(recM({inicio:"2026-11-15",criadaEm:"2026-11-01"}),[],"2026-12-28"),["2026-11-15","2026-12-15"]);
  assert.deepEqual(pendentesRecorrencia(recM({inicio:"2023-01-15"}),[],"2026-12-28"),["2026-12-15"]);
  assert.deepEqual(pendentesRecorrencia(recM({inicio:"2027-01-15"}),[],"2026-12-28"),[]);
});
test("mesKeyDe atravessa a virada de ano nos dois sentidos", ()=>{
  assert.equal(mesKeyDe(2027,-1),"2026-12");assert.equal(mesKeyDe(2027,-12),"2026-01");assert.equal(mesKeyDe(2026,12),"2027-01");assert.equal(mesKeyDe(2026,7),"2026-08");
});

test("recorrência automática: só do dia em que ligou em diante; atrasada segura as novas dela", ()=>{
  const x=(rec,data)=>({pid:"au",t:{recorrenciaId:rec,data}}),p=[x("a","2026-12-05"),x("a","2027-01-05"),x("b","2027-01-02")];
  assert.deepEqual(separarRecorrentes(p,null),{recAutos:[],recLista:p});
  assert.deepEqual(separarRecorrentes(p,"2026-12-30"),{recAutos:[p[2]],recLista:[p[0],p[1]]});
});

// ── Super ────────────────────────────────────────────────────────────────────
const sup=(...a)=>({id:"s",nome:"Cbus",atualizacoes:a.map((x,i)=>({id:"a"+i,...x}))});
test("super: rendimento = variação − contribuição + descontos", ()=>{
  // 10.700 − 10.000 − 600 + 100 = 200 · base 10.000 + (600−100)/2 = 10.250 → 1,951%
  const [p]=periodosSuper(sup({data:"2026-12-01",saldo:10000},{data:"2026-12-28",saldo:10700,contrib:600,descontos:100}));
  assert.equal(p.rend,200);assert.equal(p.fonte,"calculado");assert.equal(p.pct.toFixed(3),"1.951");
});
test("super: sem contribuição informada NÃO inventa rendimento; zero informado vale zero", ()=>{
  const b={data:"2026-12-01",saldo:10000};
  const r=resumoSuper(sup(b,{data:"2026-12-28",saldo:10700}));
  assert.equal(r.rend,null);assert.equal(r.semRend,1);assert.equal(r.periodos[0].delta,700);
  assert.equal(resumoSuper(sup(b,{data:"2026-12-28",saldo:9900,contrib:0,descontos:0})).rend,-100);
  assert.equal(resumoSuper(sup(b,{data:"2026-12-28",saldo:10700,contrib:600})).semDescontos,true);
});
test("super: rendimento do site vence o cálculo, e a diferença aparece", ()=>{
  const [p]=periodosSuper(sup({data:"2026-12-01",saldo:10000},{data:"2026-12-28",saldo:10700,contrib:600,descontos:100,rendInformado:180}));
  assert.equal(p.rend,180);assert.equal(p.fonte,"informado");assert.equal(p.falta,20);
});
test("super: saldo é o da data mais nova, mesmo digitado fora de ordem", ()=>{
  const s=sup({data:"2026-12-28",saldo:300.1},{data:"2026-06-30",saldo:100});
  assert.equal(saldoSuper(s),300.1);assert.equal(totalSuper([s,sup({data:"2026-01-01",saldo:0.2})]),300.3);assert.equal(totalSuper(undefined),0);assert.equal(saldoSuper({}),0);
});
test("super: converter tira das receitas e desfazer devolve tudo", ()=>{
  const p={bancos:[{id:"b1",nome:"CommBank"},{id:"cb",nome:"Cbus",saldoInicial:9999}],
    transacoes:[{id:"1",tipo:"receita",valor:300,bancoId:"cb",categoria:"Salário"},{id:"2",tipo:"receita",valor:50,bancoId:"b1",categoria:"Salário"}],recorrencias:[{id:"r",bancoId:"cb"},{id:"q",bancoId:"b1"}]};
  const c=converterEmSuper(p,"cb",{id:"s",atualizacao:{id:"a",data:"2026-12-28",saldo:5871.33}});
  assert.equal(totaisTransacoes(c.transacoes).receitas,50);assert.deepEqual(c.bancos.map(b=>b.id),["b1"]);assert.deepEqual(c.recorrencias.map(r=>r.id),["q"]);
  assert.equal(totalSuper(c.supers),5871.33);assert.equal(c.supers[0].nome,"Cbus");
  const d=desfazerSuper(c,"s"),ord=l=>[...l].sort((a,b)=>a.id<b.id?-1:1);
  for(const k of ["bancos","transacoes","recorrencias"])assert.deepEqual(ord(d[k]),ord(p[k]));
  assert.deepEqual(d.supers,[]);assert.equal(converterEmSuper(p,"nao-existe",{}),p);
});

test("incolink: o que entrou = variação + saques; dividendo soma por ano só do próprio fundo", ()=>{
  const s={...sup({data:"2026-06-30",saldo:3000},{data:"2026-10-01",saldo:3400},{data:"2026-12-28",saldo:1000,descontos:2800}),tipo:"incolink"};
  const r=resumoIncolink(s,[{superId:"s",tipo:"receita",data:"2025-12-10",valor:110.1},{superId:"s",tipo:"receita",data:"2026-12-10",valor:102.2},{superId:"outro",tipo:"receita",data:"2026-12-10",valor:9999},{tipo:"receita",data:"2026-12-10",valor:9999}]);
  assert.equal(r.entrou,800);assert.equal(r.saques,2800);assert.equal(r.saldo,1000);   // 400 + (−2400+2800)
  assert.equal(r.dividendos,212.3);assert.deepEqual(r.porAno.map(x=>[x.ano,x.valor]),[["2026",102.2],["2025",110.1]]);
  assert.equal(resumoIncolink(sup({data:"2026-12-28",saldo:5}),undefined).entrou,null);
  assert.equal(converterEmSuper({bancos:[{id:"b",nome:"INCOLINK"}]},"b",{id:"s",tipo:"incolink",atualizacao:{}}).supers[0].tipo,"incolink");
});

test("dividendo: % usa saldo informado, senão média do ano, senão o saldo mais perto", ()=>{
  const s=sup({data:"2026-06-30",saldo:2000},{data:"2026-12-28",saldo:2500});
  const p=(s,x)=>{const r=pctDividendo(s,x);return r&&[+r.pct.toFixed(4),r.base,r.sobre,r.em??r.n??null];};
  assert.deepEqual(p(s,{valor:98,data:"2026-11-26",baseDiv:1960}),[5,1960,"informado",null]);
  assert.deepEqual(p(s,{valor:100,data:"2026-11-26"}),[5,2000,"saldo","2026-06-30"]);
  assert.deepEqual(p(s,{valor:90,data:"2026-12-28"}),[4,2250,"media",2]);          // (2000+2500)/2
  assert.deepEqual(p(s,{valor:90,data:"2027-06-30"}),[3.6,2500,"saldo","2026-12-28"]); // 30/06/2026 já tem 1 ano: fora
  assert.deepEqual(p(s,{valor:100,data:"2025-11-26"}),[5,2000,"saldo","2026-06-30"]); // só há saldo depois: usa e diz a data
  assert.equal(p(sup({data:"2026-06-30",saldo:0}),{valor:100,data:"2026-11-26"}),null);
});
test("super: dividendo é só registro, soma por ano e não mexe no saldo", ()=>{
  const s={...sup({data:"2025-06-30",saldo:4000},{data:"2026-06-30",saldo:5000}),creditos:[{id:"a",data:"2025-06-30",valor:200},{id:"b",data:"2026-06-30",valor:300,baseDiv:5000},{id:"c",data:"2026-12-01",valor:50,baseDiv:5000}]};
  const r=resumoDividendos(s,[{superId:"s",tipo:"receita",data:"2026-01-01",valor:9999}]);
  assert.equal(r.total,550);assert.deepEqual(r.porAno.map(x=>[x.ano,x.valor,+x.pct.toFixed(4),x.n]),[["2026",350,7,2],["2025",200,5,1]]);
  assert.equal(saldoSuper(s),5000);assert.equal(resumoSuper(s).rend,null);
});
test("super: só com o rendimento do site já sai a %, e contribuição não informada fica null", ()=>{
  const r=resumoSuper(sup({data:"2026-06-30",saldo:10000},{data:"2026-12-28",saldo:10300,rendInformado:300}));
  assert.equal(r.rend,300);assert.equal(r.pct.toFixed(4),"3.0000");assert.equal(r.contrib,null);assert.equal(r.descontos,null);
});

// ── Previsão de saldo ────────────────────────────────────────────────────────
const HPV="2026-12-31",cc={id:"c",nome:"CommBank",tipo:"corrente",saldoInicial:5000},cartao={id:"k",nome:"Visa",tipo:"cartão",diaFecha:5,diaVence:15};
const pv=o=>preverSaldo({bancos:[cc],hojeStr:HPV,dias:91,...o}),em=(p,d)=>p.diario.find(x=>x.data===d).saldo;
test("previsão: a dívida do cartão sai uma vez só, no vencimento", ()=>{
  const p=pv({bancos:[cc,cartao],transacoes:[{id:"1",data:"2026-12-20",tipo:"despesa",valor:1200,bancoId:"k"}]});
  assert.equal(p.saldoHoje,5000);assert.equal(em(p,"2027-01-14"),5000);assert.equal(em(p,"2027-01-15"),3800);assert.equal(p.fim,3800); // 5000−1200
});
test("previsão: fatura já paga não volta; paga em parte cobra só o resto", ()=>{
  const g={id:"1",data:"2026-12-20",tipo:"despesa",valor:1200,bancoId:"k"},paga=v=>[{id:"p1",data:"2026-12-30",tipo:"despesa",valor:v,bancoId:"c",categoria:"Pagamento de fatura"},{id:"p2",data:"2026-12-30",tipo:"receita",valor:v,bancoId:"k",categoria:"Pagamento de fatura"}];
  assert.equal(pv({bancos:[cc,cartao],transacoes:[g,...paga(1200)]}).fim,3800);
  const p=pv({bancos:[cc,cartao],transacoes:[g,...paga(500)]});assert.equal(p.saldoHoje,4500);assert.equal(p.fim,3800);assert.equal(p.eventos[0].valor,700);
});
test("previsão: parcelas e recorrente no cartão caem cada uma na sua fatura", ()=>{
  const p=pv({bancos:[cc,cartao],transacoes:[{id:"1",data:"2027-01-03",tipo:"despesa",valor:100,bancoId:"k"},{id:"2",data:"2027-02-03",tipo:"despesa",valor:100,bancoId:"k"}],recorrencias:[{id:"r",tipo:"despesa",valor:20,frequencia:"mensal",dia:10,bancoId:"k",ultimoLanc:"2026-12-10",criadaEm:"2026-12-01"}]});
  // jan: 100 · fev: 100+20 (10/jan) · mar: 20 (10/fev) · 10/mar vence em abril: fora
  assert.deepEqual(p.eventos.map(e=>[e.data,e.valor]),[["2027-01-15",100],["2027-02-15",120],["2027-03-15",20]]);
});
test("previsão: cartão sem dia de fechamento conta já e avisa", ()=>{
  const p=pv({bancos:[cc,{id:"k",nome:"Visa",tipo:"cartão"}],transacoes:[{id:"1",data:"2026-12-20",tipo:"despesa",valor:300,bancoId:"k"}]});
  assert.equal(em(p,"2027-01-01"),4700);assert.deepEqual(p.avisos.cartoesSemData,["Visa"]);
});
test("previsão: recorrente vencida e não lançada entra; lançada em outro dia do mês não repete", ()=>{
  const r={id:"r",tipo:"despesa",descricao:"Aluguel",valor:900,frequencia:"mensal",dia:28,bancoId:"c",ultimoLanc:"2026-11-28",criadaEm:"2026-10-01"};
  const p=pv({dias:30,recorrencias:[r]});assert.equal(em(p,"2027-01-01"),4100);assert.equal(p.eventos[0].vencida,"2026-12-28");assert.equal(p.fim,3200); // 5000−900−900
  const q=pv({dias:30,recorrencias:[{...r,ultimoLanc:"2026-12-28"}],transacoes:[{id:"t",data:"2027-01-26",tipo:"despesa",valor:900,bancoId:"c",recorrenciaId:"r"}]});
  assert.equal(q.fim,4100);
});
test("previsão: quinzenal segue o último lançamento; sem nenhuma data, avisa", ()=>{
  const r={id:"q",tipo:"receita",descricao:"Pay",valor:2000,frequencia:"quinzenal",diaSemana:4,bancoId:"c",criadaEm:"2026-12-01"};
  assert.deepEqual(ocorrenciasRecorrencia({...r,ultimoLanc:"2026-12-17"},"2026-12-30",40),["2026-12-31","2027-01-14","2027-01-28"]);
  assert.deepEqual(pv({recorrencias:[r]}).avisos.quinzenalSemData,["Pay"]);
});
test("recorrência mensal com início antigo continua aparecendo", ()=>{
  for(const inicio of ["2026-06-10","2025-06-10","2019-01-10"])assert.deepEqual(ocorrenciasRecorrencia({frequencia:"mensal",inicio},HPV,90),["2027-01-10","2027-02-10","2027-03-10"]);
  assert.deepEqual(ocorrenciasRecorrencia({frequencia:"mensal",inicio:"2023-01-31"},HPV,60),["2027-01-31","2027-02-28"]);
});
test("previsão: transferência entre contas não muda o total nem aparece; proventos e piso entram", ()=>{
  const b2={id:"d",nome:"ING",tipo:"poupança",saldoInicial:0},tr=[{id:"1",data:"2027-01-05",tipo:"despesa",valor:800,bancoId:"c",transfId:"x"},{id:"2",data:"2027-01-05",tipo:"receita",valor:800,bancoId:"d",transfId:"x"}];
  const p=pv({bancos:[cc,b2],transacoes:[...tr,{id:"3",data:"2027-01-10",tipo:"despesa",valor:4500,bancoId:"c"}],proventos:[{ticker:"NAB",valorAcao:0.85,quantidade:100,dataPagamento:"2027-01-20"},{ticker:"OLD",valorAcao:9,quantidade:999,dataPagamento:"2026-12-01"}],piso:1000});
  assert.deepEqual(p.eventos.map(e=>[e.descricao,e.valor,e.saldo]),[["(sem descrição)",4500,500],["Provento NAB",85,585]]);
  assert.equal(p.abaixo[0].data,"2027-01-10");assert.deepEqual([p.minimo.data,p.minimo.saldo],["2027-01-10",500]);
});
test("gasto médio: 3 meses fechados, sem recorrente, parcela ou movimento interno", ()=>{
  const g=(data,valor,x)=>({id:data+valor,data,tipo:"despesa",valor,categoria:"Alimentação",descricao:"Mercado",...x});
  const t=[g("2026-09-10",300),g("2026-10-10",300),g("2026-11-10",310),g("2026-12-10",9999),g("2026-10-01",900,{descricao:"Aluguel"}),g("2026-10-02",901,{descricao:"ALUGUEL"}),g("2026-10-03",50,{parceladoId:"p"}),g("2026-10-04",60,{recorrenciaId:"z"}),g("2026-10-05",5000,{categoria:"Transferência"}),g("2026-08-01",7777)];
  const r=gastoMedio(t,[{id:"r",tipo:"despesa",descricao:"Aluguel",valor:900}],HPV);
  assert.equal(r.mes,303.33);assert.equal(r.meses,3);assert.equal(r.dia.toFixed(4),"10.0000");assert.equal(r.porCategoria.length,1); // 910÷3 · 910÷91 dias
  assert.equal(gastoMedio([g("2026-12-10",50)],[],HPV),null);   // só mês em aberto: sem média, não zero
});

// ── Orçamento pelo ciclo de pagamento (31/12/2026) ──────────────────────────
// 31/12/2026 é quinta; pagamento às quartas → ciclo de 30/12 a 05/01.
const QUA="2026-12-02",dsp=(data,valor,o)=>({id:data+valor,tipo:"despesa",categoria:"Alimentação",data,valor,...o});
const oc=(o,x)=>orcamentoNoCiclo({categoria:"Alimentação",valor:200,periodo:"semanal",...o},{ancora:QUA,hojeStr:"2026-12-31",...x});
test("ciclo semanal começa no dia do pagamento, inclusive nele e na véspera",()=>{
  assert.deepEqual(cicloDe("semanal",QUA,"2026-12-31"),{ini:"2026-12-30",fim:"2027-01-05"});
  assert.deepEqual(cicloDe("semanal",QUA,"2026-12-30"),{ini:"2026-12-30",fim:"2027-01-05"});
  assert.deepEqual(cicloDe("semanal",QUA,"2026-12-29"),{ini:"2026-12-23",fim:"2026-12-29"});
  assert.deepEqual(cicloDe("semanal","2027-06-02","2026-12-31"),{ini:"2026-12-30",fim:"2027-01-05"},"âncora no futuro");
});
test("ciclo quinzenal respeita a semana da âncora; mudança de horário não desloca",()=>{
  assert.deepEqual(cicloDe("quinzenal","2026-12-30","2027-01-12"),{ini:"2026-12-30",fim:"2027-01-12"});
  assert.deepEqual(cicloDe("quinzenal","2026-12-23","2027-01-05"),{ini:"2026-12-23",fim:"2027-01-05"});
  assert.deepEqual(cicloDe("quinzenal","2026-03-25","2026-04-10"),{ini:"2026-04-08",fim:"2026-04-21"});
});
test("sem período é mês cheio, como sempre foi",()=>{
  assert.deepEqual(cicloDe(undefined,QUA,"2026-12-31"),{ini:"2026-12-01",fim:"2026-12-31"});
  assert.deepEqual(cicloDe("mensal",null,"2028-02-10"),{ini:"2028-02-01",fim:"2028-02-29"});
  const r=orcamentoNoCiclo({categoria:"Alimentação",valor:400},{transacoes:[dsp("2026-12-01",50),dsp("2026-11-30",70)],hojeStr:"2026-12-31"});
  assert.equal(r.gasto,50);assert.equal(r.dias,1);
});
test("orçamento semanal: só o ciclo e a categoria contam; por dia inclui hoje",()=>{
  const r=oc({},{transacoes:[dsp("2026-12-29",90),dsp("2026-12-30",30),dsp("2026-12-31",50),dsp("2027-01-06",40),dsp("2026-12-31",99,{categoria:"Lazer"}),dsp("2026-12-31",15,{tipo:"receita"})]});
  assert.equal(r.gasto,80);assert.equal(r.resta,120);assert.equal(r.dias,6);assert.equal(r.porDia,20); // 120÷6
  assert.equal(r.pct,0.4); // 80 de 200: a tela mostrou 4000% (31/12/2026)
});
test("recorrente que ainda vence no ciclo sai do valor por dia, sem contar duas vezes",()=>{
  const rec={id:"R",tipo:"despesa",categoria:"Alimentação",valor:60,frequencia:"semanal",diaSemana:"6",ultimoLanc:"2026-12-26"}; // sáb 02/01
  let r=oc({},{transacoes:[dsp("2026-12-30",80)],recorrencias:[rec]});
  assert.equal(r.aVencer,60);assert.equal(r.resta,120);assert.equal(r.porDia,10); // (120−60)÷6
  r=oc({},{transacoes:[dsp("2026-12-30",80),dsp("2027-01-02",60,{recorrenciaId:"R"})],recorrencias:[rec]});
  assert.equal(r.aVencer,0);assert.equal(r.gasto,140);assert.equal(r.porDia,10);
  assert.equal(oc({},{recorrencias:[{...rec,pausada:true}]}).aVencer,0);
  assert.equal(oc({},{recorrencias:[{...rec,tipo:"receita"}]}).aVencer,0);
});
test("estourou: por dia é zero, nunca negativo",()=>{
  const r=oc({},{transacoes:[dsp("2026-12-31",250.1)]});
  assert.equal(r.resta,-50.1);assert.equal(r.porDia,0);
});

// ── Cenários "e se" (31/12/2026) ────────────────────────────────────────────
const alug={id:"A",tipo:"despesa",descricao:"Aluguel",valor:700,frequencia:"semanal",diaSemana:6,ultimoLanc:"2026-12-26"}; // sáb: 13 até 31/03
const cz=(ajustes,o,gm)=>compararCenario({bancos:[cc],hojeStr:HPV,dias:90,recorrencias:[alug],...o},ajustes,gm);
test("cenário vazio é igual à previsão, e o original não é alterado",()=>{
  const orig=JSON.stringify(alug),r=cz([]);
  assert.equal(r.cen.fim,r.base.fim);assert.equal(r.base.fim,5000-13*700);assert.equal(r.guardado,0);
  cz([{tipo:"recorrente",recorrenciaId:"A",valor:1}]);assert.equal(JSON.stringify(alug),orig);
});
test("guardar por semana: sai das contas e aparece como guardado",()=>{
  const r=cz([{tipo:"guardar",valor:100,frequencia:"semanal",desde:"2027-01-06"}]); // quartas até 31/03: 13
  assert.equal(r.guardado,1300);assert.equal(r.marcos[0].dif,-1300);
  assert.equal(cz([{tipo:"guardar",valor:100,frequencia:"mensal",desde:"2027-01-06"}]).guardado,300);
  assert.equal(cz([{tipo:"guardar",valor:100,frequencia:"unica",desde:"2027-06-01"}]).guardado,0,"fora do período");
});
test("mudar recorrente vale da data em diante; a vencida mantém o valor antigo",()=>{
  let r=cz([{tipo:"recorrente",recorrenciaId:"A",valor:750,desde:"2027-02-01"}]); // sáb 06/02 a 27/03: 8
  assert.equal(r.marcos[0].dif,-400);
  assert.equal(cz([{tipo:"recorrente",recorrenciaId:"A",valor:750,desde:"2027-02-06"}]).marcos[0].dif,-400,"no próprio dia da cobrança já vale");
  const v={...alug,ultimoLanc:"2026-12-19"}; // a de 26/12 está vencida
  r=cz([{tipo:"recorrente",recorrenciaId:"A",valor:0}],{recorrencias:[v]});
  assert.equal(r.base.fim,5000-14*700);assert.equal(r.cen.fim,4300);
});
test("mudar recorrente que está no cartão muda a fatura",()=>{
  const r=cz([{tipo:"recorrente",recorrenciaId:"A",valor:600}],{bancos:[cc,cartao],recorrencias:[{...alug,bancoId:"k"}]});
  assert.ok(r.marcos[0].dif>0&&r.marcos[0].dif%100===0);
});
test("gasto único e renda nova; data no passado vira amanhã",()=>{
  assert.equal(cz([{tipo:"novo",natureza:"despesa",valor:3000,frequencia:"unica",desde:"2027-03-10"}]).marcos[0].dif,-3000);
  assert.equal(cz([{tipo:"novo",natureza:"receita",valor:200,frequencia:"quinzenal",desde:"2027-01-08"}]).marcos[0].dif,1200); // 08/01 a 19/03: 6
  const r=cz([{tipo:"novo",natureza:"despesa",valor:50,frequencia:"unica",desde:"2026-01-01"}]);
  assert.equal(r.cen.saldoHoje,5000);assert.equal(r.cen.diario[1].saldo,4950);
  assert.equal(r.guardado,0,"gasto não é dinheiro guardado");
});
test("cortar categoria liga o gasto do dia a dia nos dois lados",()=>{
  const gm={mes:900,dia:30,meses:3,porCategoria:[{categoria:"Alimentação",mes:600},{categoria:"Lazer",mes:300}]};
  let r=cz([{tipo:"categoria",categoria:"Alimentação",corte:50}],{recorrencias:[]},gm); // corta 1/3 de 30 = 10/dia
  assert.equal(r.usaGasto,true);assert.equal(r.base.fim,5000-90*30);assert.equal(r.marcos[0].dif,900);
  r=cz([{tipo:"categoria",categoria:"Alimentação",corte:50},{tipo:"categoria",categoria:"Alimentação",corte:250}],{recorrencias:[]},gm);
  assert.equal(r.marcos[0].dif,1800,"o último corte vale, no máximo 100%");
  assert.equal(cz([],{recorrencias:[],gastoDia:30},gm).base.fim,5000-90*30);
  assert.equal(cz([{tipo:"categoria",categoria:"Lazer",corte:50}],{},null).marcos[0].dif,0);
});
test("12 meses: três marcos, e dois ajustes somam",()=>{
  const r=cz([{tipo:"guardar",valor:100,frequencia:"mensal",desde:"2027-01-15"},{tipo:"novo",natureza:"receita",valor:300,frequencia:"mensal",desde:"2027-01-15"}],{dias:365});
  assert.deepEqual(r.marcos.map(m=>[m.dias,m.dif]),[[90,600],[180,1200],[365,2400]]);
});

// ── Patrimônio projetado (31/12/2026) ───────────────────────────────────────
const perto2=(a,b,m)=>assert.ok(Math.abs(a-b)<0.01,`${m||""} ${a} ≠ ${b}`);
test("patrimônio: sem aporte e taxa 0, o médio não sai do lugar; faixa é ±3 pontos",()=>{
  const p=projetarPatrimonio({contas:1000,investido:10000,taxa:0});
  assert.equal(p.length,121);perto2(p[0].fraco,11000);perto2(p[0].bom,11000);perto2(p[120].medio,11000);
  perto2(p[12].bom,1000+10300,"1 ano a +3%");perto2(p[12].fraco,1000+9700,"1 ano a −3%");
});
test("patrimônio: taxa é ANUAL e o fraco, com taxa 3, só soma os aportes",()=>{
  const p=projetarPatrimonio({investido:10000,min:500,max:1000,taxa:3});
  perto2(p[120].fraco,10000+500*120);
  perto2(projetarPatrimonio({investido:10000,taxa:3})[120].medio,10000*Math.pow(1.03,10));
  // mesma conta do simulador que já existe no app
  perto2(p[120].medio,simularJuros(10000,750,120,Math.pow(1.03,1/12)-1).saldo);perto2(p[120].bom,simularJuros(10000,1000,120,Math.pow(1.06,1/12)-1).saldo);
});
test("patrimônio: poupança vai para as contas, sem rendimento, e conta como aportado",()=>{
  const p=projetarPatrimonio({contas:200,min:500,max:1000,poupanca:1000,taxa:3});
  perto2(p[12].contas,12200);perto2(p[12].aportado,1750*12);perto2(p[12].medio,p[12].contas+p[12].investido);
  assert.deepEqual(projetarPatrimonio({min:1000,max:500}),projetarPatrimonio({min:500,max:1000}),"ordem dos campos não importa");
});
test("somar países usa o câmbio de cada um",()=>{
  const a=projetarPatrimonio({contas:100}),b=projetarPatrimonio({contas:360,poupanca:36});
  const s=somarProjecoes([{pontos:a,fator:1},{pontos:b,fator:1/3.6}]);
  perto2(s[0].medio,200);perto2(s[10].contas,300);assert.equal(s[10].mes,10);assert.deepEqual(somarProjecoes([]),[]);
});
test("sobra mensal: desconta o dia a dia e ignora aplicação recorrente",()=>{
  const rec=(id,tipo,valor,categoria)=>({id,tipo,valor,categoria,descricao:id,frequencia:"mensal",inicio:"2027-01-10"});
  const e={bancos:[cc],hojeStr:HPV,recorrencias:[rec("sal","receita",4000,"Salário"),rec("alu","despesa",2500,"Moradia"),rec("apl","despesa",700,"Aplicação")]};
  assert.equal(sobraMensal(e,null),1500);
  assert.equal(sobraMensal(e,{dia:12}),1500-365);
});

// ── Bens e dívidas (31/12/2026) ─────────────────────────────────────────────
const vl=(...p)=>p.map(([data,saldo],i)=>({id:"v"+i,data,saldo}));
const terra={id:"t",lado:"bem",tipo:"terra",nome:"Terra",varAno:0,atualizacoes:vl(["2026-06-10",200000],["2026-12-31",210000])};
const carro={id:"c",lado:"bem",tipo:"veiculo",nome:"Carro",varAno:-10,atualizacoes:vl(["2026-12-31",20000])};
const emp={id:"e",lado:"divida",tipo:"emprestimo",nome:"Empréstimo",parcela:500,atualizacoes:vl(["2026-12-31",6000])};
test("bens: vale o valor mais novo, e dívida diminui",()=>{
  assert.deepEqual(totalBens([terra,carro,emp]),{bens:230000,dividas:6000,liquido:224000});
  assert.deepEqual(totalBens(undefined),{bens:0,dividas:0,liquido:0});
});
test("bens no passado: usa o valor da época, e sem valor na época devolve null",()=>{
  assert.equal(bensEm([terra],"2026-12-30"),200000);assert.equal(bensEm([terra],"2026-06-09"),null);
  assert.equal(bensEm([terra,carro],"2026-08-31"),null,"o carro ainda não tinha valor");
  assert.equal(bensEm([terra,emp],"2026-12-31"),204000);assert.equal(bensEm([],"2020-01-01"),0);
});
test("bens no futuro: veículo perde valor, terra mantém, dívida cai até zero e para",()=>{
  assert.equal(bensNoFuturo([terra],120),210000);
  perto2(bensNoFuturo([carro],12),18000);perto2(bensNoFuturo([carro],24),16200);
  assert.equal(bensNoFuturo([emp],6),-3000);assert.equal(bensNoFuturo([emp],12)+0,0);assert.equal(bensNoFuturo([emp],60)+0,0);
  assert.equal(bensNoFuturo([{...emp,parcela:null}],60),-6000,"sem parcela informada, a dívida fica");
});
test("patrimônio projetado inclui bens nas três linhas, separado do rendimento",()=>{
  const o={contas:1000,investido:10000,min:500,max:1000,poupanca:100,taxa:3},s=projetarPatrimonio(o),c=projetarPatrimonio({...o,bens:[carro,emp]});
  for(const k of ["fraco","medio","bom"])perto2(c[12][k]-s[12][k],18000,k);
  perto2(c[12].bens,18000);perto2(c[60].rendeu,s[60].rendeu);perto2(c[60].investido,10000+c[60].rendeu+750*60);
  perto2(s[12].medio-s[0].medio,s[12].aportado+s[12].rendeu);
});

test("gasto médio: categoria desmarcada sai da conta mas continua na lista, com os meses em que apareceu",()=>{
  const g=(data,valor,categoria)=>({data,valor,categoria,tipo:"despesa",descricao:categoria+data});
  const txs=[g("2026-09-05",300,"Mercado"),g("2026-10-05",300,"Mercado"),g("2026-11-05",300,"Mercado"),g("2026-09-20",6000,"Bens")];
  let r=gastoMedio(txs,[],HPV);assert.equal(r.mes,2300);assert.equal(r.porCategoria.length,2);
  r=gastoMedio(txs,[],HPV,["Bens"]);
  assert.equal(r.mes,300);perto2(r.dia,900/91);assert.deepEqual(r.porCategoria,[{categoria:"Mercado",mes:300}]);
  assert.deepEqual(r.todas,[{categoria:"Bens",mes:2000,em:["2026-09"],fora:true},{categoria:"Mercado",mes:300,em:["2026-09","2026-10","2026-11"],fora:false}]);
  assert.equal(gastoMedio(txs,[],HPV,["Bens","Mercado"]).mes,0);
});

// ── Cartão pago aos poucos, antes do vencimento (31/12/2026) ─────────────────
const MC={id:"mc",nome:"Mastercard",tipo:"cartão",saldoInicial:0,diaFecha:28,diaVence:22},CC={id:"cc",nome:"CommBank",tipo:"corrente",saldoInicial:0},NB={id:"nb",nome:"NAB",tipo:"corrente",saldoInicial:0};
const T_=(id,data,valor,tipo,bancoId,categoria,descricao="x",k={})=>({id,data,valor,tipo,bancoId,categoria,descricao,...k});
test("faturasCartao: aportes antes do vencimento pagam a mais antiga e sobram para a aberta", ()=>{
  const txs=[T_("c1","2026-11-10",2000,"despesa","mc","Mercado"),T_("c2","2026-12-10",500,"despesa","mc","Mercado"),
    T_("p1","2026-11-15",900,"receita","mc","Transferência"),T_("p2","2026-12-01",800,"receita","mc","Pagamento de fatura"),T_("p3","2026-12-18",700,"receita","mc","Outros")];
  const r=faturasCartao(MC,txs,"2026-12-20");
  assert.deepEqual(r.faturas.map(f=>[f.k,f.status,f.total,f.pago,f.restante]),[["2026-11-28","anterior",2000,2000,0],["2026-12-28","aberta",500,400,100]]);
  assert.equal(r.deveHoje,100);assert.equal(r.credito,0);
});
test("faturasCartao: pagou mais do que devia vira crédito; parcela futura não entra no que deve hoje", ()=>{
  const txs=[T_("c1","2026-12-10",500,"despesa","mc","Mercado"),T_("c2","2027-01-10",300,"despesa","mc","Mercado"),T_("p","2026-12-12",650,"receita","mc","Transferência")];
  const r=faturasCartao(MC,txs,"2026-12-20");
  assert.equal(r.credito,150);assert.equal(r.deveHoje,-150);
  assert.deepEqual(r.faturas.map(f=>[f.status,f.restante]),[["aberta",0],["futura",300]]);
});
test("faturasCartao: saldo inicial negativo é dívida da aberta; positivo abate; sem dia de fechamento não há fatura", ()=>{
  const c=[T_("c1","2026-12-10",500,"despesa","mc","Mercado")];
  assert.equal(faturasCartao({...MC,saldoInicial:-200},c,"2026-12-20").faturas[0].restante,700);
  assert.equal(faturasCartao({...MC,saldoInicial:200},c,"2026-12-20").faturas[0].restante,300);
  assert.deepEqual(faturasCartao({...MC,diaFecha:null},c,"2026-12-20"),{faturas:null,credito:0,deveHoje:500});
});
test("faturasCartao e previsão dizem o mesmo valor em aberto", ()=>{
  const txs=[T_("c1","2026-11-10",2000.35,"despesa","mc","Mercado"),T_("c2","2026-12-10",500.1,"despesa","mc","Mercado"),T_("p1","2026-12-01",1200.07,"receita","mc","Transferência")];
  for(const ini of [0,-150.5,90]){
    const b={...MC,saldoInicial:ini},f=faturasCartao(b,txs,"2026-12-31").faturas.reduce((a,x)=>a+x.restante,0);
    const p=preverSaldo({bancos:[CC,b],transacoes:txs,hojeStr:"2026-12-31"}).eventos.filter(e=>e.origem==="fatura").reduce((a,e)=>a+e.valor,0);
    assert.equal(Math.round(f*100),Math.round(p*100));
  }
});
test("pagamentosSoltos: acha o pagamento que saiu da conta e não chegou no cartão", ()=>{
  const txs=[T_("a","2026-12-01",800,"despesa","cc","Outros","Transfer to MASTERCARD xx12"),
    T_("b","2026-12-02",50,"despesa","cc","Visa","Taxa do visto"),                    // "Visa" = visto, não é cartão
    T_("c","2026-12-03",300,"despesa","cc","Transferência","Transf. → Mastercard"),T_("c2","2026-12-03",300,"receita","mc","Transferência"), // certo
    T_("d","2026-12-04",400,"despesa","cc","Transferência","Transfer credit card saver"),T_("d2","2026-12-04",400,"receita","nb","Transferência"), // foi p/ NAB
    T_("e","2026-12-05",900,"despesa","mc","Outros","Mastercard fee"),                 // compra no próprio cartão
    T_("g","2026-12-06",70,"despesa","cc","Outros","Fatura",{transfId:"x"}),T_("h","2026-12-06",71,"despesa","cc","Pagamento de fatura","y",{pagamentoFaturaId:"z"})];
  assert.deepEqual(pagamentosSoltos([CC,NB,MC],txs,"mc").map(x=>[x.t.id,x.par]),[["a",null]]);
});
test("pagamentosSoltos: entrada já importada no cartão é aproveitada, não repetida; cada uma serve uma vez", ()=>{
  const txs=[T_("a","2026-12-01",250,"despesa","cc","Outros","PayID 88"),T_("r","2026-12-03",250,"receita","mc","Outros","Payment received"),
    T_("b","2026-12-03",250,"despesa","cc","Outros","outra coisa"),T_("z","2026-12-20",250,"despesa","cc","Outros","longe")];
  const s=pagamentosSoltos([CC,MC],txs,"mc");assert.deepEqual(s.map(x=>[x.t.id,x.par?.id]),[["a","r"]]);
  let n=0;const dep=ligarAoCartao(txs,s,MC,[CC,MC],()=>"n"+(++n));
  assert.equal(dep.length,4);assert.deepEqual(["a","r"].map(i=>dep.find(t=>t.id===i).categoria),["Pagamento de fatura","Pagamento de fatura"]);
  assert.equal(dep.find(t=>t.id==="b"),txs[2]);
});
test("pagamentosSoltos: cartão chamado Visa não puxa o visto; pagamento de OUTRO cartão fica fora; 3 dias é o limite", ()=>{
  const VS={...MC,id:"vs",nome:"Visa"},t=[T_("a","2026-12-01",50,"despesa","cc","Visa","Taxa visa imigração")];
  assert.deepEqual(pagamentosSoltos([CC,VS],t,"vs"),[]);
  const o=[T_("a","2026-12-01",90,"despesa","cc","Outros","PayID"),T_("r","2026-12-01",90,"receita","vs","Outros")];
  assert.deepEqual(pagamentosSoltos([CC,MC,VS],o,"mc"),[]);assert.equal(pagamentosSoltos([CC,MC,VS],o,"vs").length,1);
  const l=d=>pagamentosSoltos([CC,MC],[T_("a","2026-12-01",90,"despesa","cc","Outros","PayID"),T_("r",d,90,"receita","mc","Outros")],"mc").length;
  assert.equal(l("2026-12-04"),1);assert.equal(l("2026-12-05"),0);
});
test("pagamentosSoltos: busca por nome (sem acento) ou por valor", ()=>{
  const txs=[T_("a","2026-12-01",800,"despesa","cc","Outros","Cartão João"),T_("b","2026-12-02",123.45,"despesa","cc","Outros","PayID")];
  const ids=q=>pagamentosSoltos([CC,MC],txs,"mc",q).map(x=>x.t.id);
  assert.deepEqual(ids("joao"),["a"]);assert.deepEqual(ids("123,45"),["b"]);assert.deepEqual(ids("123.45"),["b"]);assert.deepEqual(ids("800"),["a"]);
  txs.push(T_("m","2026-12-03",2098.79,"despesa","cc","Outros","PayID"));for(const v of ["2.098,79","2,098.79","2098.79"])assert.deepEqual(ids(v),["m"]);assert.deepEqual(ids("nada"),[]);
});
test("ligarAoCartao: cria a entrada no cartão na mesma data, quita a fatura e não mexe no saldo da conta", ()=>{
  const txs=[T_("c1","2026-11-10",2098.79,"despesa","mc","Mercado"),T_("a","2026-12-01",1000,"despesa","cc","Outros","Mastercard"),T_("b","2026-12-15",1098.79,"despesa","cc","Transferência","Mastercard")];
  let n=0;const dep=ligarAoCartao(txs,pagamentosSoltos([CC,MC],txs,"mc"),MC,[CC,MC],()=>"n"+(++n));
  assert.equal(faturasCartao(MC,txs,"2026-12-31").faturas[0].restante,2098.79);
  assert.equal(faturasCartao(MC,dep,"2026-12-31").faturas[0].restante,0);
  assert.equal(saldoBanco(CC,dep),saldoBanco(CC,txs));
  assert.deepEqual(dep.filter(t=>t.bancoId==="mc"&&t.tipo==="receita").map(t=>[t.data,t.valor,t.descricao]).sort(),[["2026-12-01",1000,"Pagamento fatura ← CommBank"],["2026-12-15",1098.79,"Pagamento fatura ← CommBank"]]);
  assert.equal(new Set(dep.map(t=>t.id)).size,dep.length);
  assert.deepEqual(pagamentosSoltos([CC,MC],dep,"mc"),[]);
});

// ── Séries do BCB direto do navegador (31/12/2026) ───────────────────────────
test("urlSerieBCB: CDI começa 10 dias antes; IPCA no dia 1 do mês; datas dd/mm/aaaa", ()=>{
  assert.ok(urlSerieBCB(12,"2025-08-04","2026-12-31").endsWith("bcdata.sgs.12/dados?formato=json&dataInicial=25/07/2025&dataFinal=31/12/2026"));
  assert.ok(urlSerieBCB(433,"2026-02-26","2026-12-31").includes("sgs.433/dados?formato=json&dataInicial=01/02/2026&"));
});
test("lerSerieBCB: converte, ordena, mantém zero e descarta ponto ruim e resposta de erro", ()=>{
  assert.deepEqual(lerSerieBCB([{data:"02/01/2026",valor:"0.05"},{data:"01/01/2026",valor:"0"},{data:"x",valor:"1"},{data:"03/01/2026",valor:""},{data:"04/01/2026",valor:"abc"},null]),[{data:"2026-01-01",valor:0},{data:"2026-01-02",valor:0.05}]);
  assert.deepEqual(lerSerieBCB({error:"403"}),[]);assert.deepEqual(lerSerieBCB(null),[]);
});
test("série com folga: CDB comprado no sábado usa a série real, sem render os dias anteriores", ()=>{
  const CDI=lerSerieBCB([{data:"08/01/2026",valor:"5"},{data:"09/01/2026",valor:"5"},{data:"12/01/2026",valor:"0.1"},{data:"13/01/2026",valor:"0.1"}]);
  const r=calcValorAtualRFHistorico({tipo:"Renda Fixa",valorInvestido:1000,data:"2026-01-10",indice:"CDI",rfTipo:"pct",pctIndice:100},{CDI},new Date("2026-01-13T12:00:00"));
  assert.equal(r.fonte,"historico");assert.equal(Math.round(r.valor*100),100200);
});
