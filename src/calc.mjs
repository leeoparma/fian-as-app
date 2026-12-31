// ============================================================================
// calc.mjs — Matemática pura do Controle Financeiro
// Regra da casa: funções SEM tela, SEM rede, SEM estado. Entradas → saídas.
// Toda função aqui é coberta por tests/calc.test.mjs (rode: node --test tests/)
// A matemática foi COPIADA do App.jsx — comportamento idêntico ao app.
// ============================================================================

// ── Constantes de negócio ────────────────────────────────────────────────────
// Movimentos internos: não são receita nem despesa de verdade (não entram nos totais)
export const CAT_INTERNAS=["Transferência","Aplicação","Resgate","Pagamento de fatura"];
// Taxas anuais de referência usadas na renda fixa e no simulador (estáticas)
// Taxas anuais aproximadas (%). Atualizado manualmente — não há fonte ao vivo.
// Verificado em 15/07/2026: Selic 14,25% (Copom, reunião de 17/06/2026), CDI
// ~14,15% (acompanha a Selic de perto), IPCA 4,64% (acum. 12m, IBGE, jun/2026).
// LIMITE HONESTO: isto é uma taxa ÚNICA e FIXA aplicada a todo o período da
// aplicação — não reconstrói a trajetória real (o CDI variou ao longo do
// tempo, inclusive antes desta atualização). Quanto mais antiga a aplicação,
// maior o desvio possível entre o valor calculado aqui e o extrato real do
// banco. Reveja este valor periodicamente (o antigo, 10.5%, ficou defasado
// por meses e foi a causa raiz de uma divergência real relatada em 15/07/2026).
export const INDICES_RATE={CDI:14.15,Selic:14.25,IPCA:4.64,IGPM:5.1};

// ── Cartão de crédito — ciclo de fatura ──────────────────────────────────────
// Regra: compra NO DIA do fechamento (ou antes) entra naquela fatura; depois, na próxima.
export function _clampDia(year,month,dia){const last=new Date(year,month+1,0).getDate();return new Date(year,month,Math.min(dia,last));}
export function _ymdC(d){const p=n=>String(n).padStart(2,"0");return `${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())}`;}
export function _ddmm(d){return d?`${String(d.getDate()).padStart(2,"0")}/${String(d.getMonth()+1).padStart(2,"0")}`:"—";}
export function faturaDeCompra(diaFecha,dataStr){const d=new Date(dataStr+"T00:00:00");let c=_clampDia(d.getFullYear(),d.getMonth(),diaFecha);if(d>c)c=_clampDia(d.getFullYear(),d.getMonth()+1,diaFecha);return c;}
export function vencimentoDe(fechaDate,diaFecha,diaVence){if(diaVence>=diaFecha)return _clampDia(fechaDate.getFullYear(),fechaDate.getMonth(),diaVence);return _clampDia(fechaDate.getFullYear(),fechaDate.getMonth()+1,diaVence);}
export function faturaAbertaHoje(diaFecha,hojeD){const h=new Date(hojeD);h.setHours(0,0,0,0);let fecha=_clampDia(h.getFullYear(),h.getMonth(),diaFecha);if(h>fecha)fecha=_clampDia(h.getFullYear(),h.getMonth()+1,diaFecha);return fecha;}

// Soma paga de fatura de um cartão específico (perna "receita" do pagamento, ver App.jsx doPagarFatura)
export function totalPagoFatura(transacoes,cartaoId){
  // Qualquer entrada no cartão diminui a dívida: pagamento, transferência ou estorno.
  // Até 31/12/2026 só contava a categoria "Pagamento de fatura", e a transferência
  // feita na aba Bancos baixava o "Usado" mas deixava a fatura em aberto.
  return (transacoes||[]).filter(t=>t&&t.tipo==="receita"&&t.bancoId===cartaoId).reduce((a,t)=>a+(t.valor||0),0);
}
// Abatimento em cascata: quita a fatura fechada mais antiga não paga primeiro, excedente abate a
// aberta, sobra vira crédito para a próxima. `faturas` deve vir ordenada (mais antiga → mais nova,
// como já produz o agrupamento de CartaoTab); faturas "futura" não consomem o total pago aqui.
export function calcFaturaPagamentos(faturas,totalPago){
  let saldo=totalPago||0;
  const porFatura=(faturas||[]).map(f=>{
    if(f.status==="futura")return {...f,pago:0,restante:f.total};
    const pago=Math.min(saldo,f.total);
    saldo-=pago;
    return {...f,pago,restante:Math.round((f.total-pago)*100)/100};
  });
  return {porFatura,creditoDisponivel:Math.round(saldo*100)/100};
}

// ── Renda fixa e impostos ────────────────────────────────────────────────────
// Único critério correto de RF: o campo `tipo`. NUNCA usar indice/taxaRF para
// classificar — todo ativo (inclusive ações) nasce com indice:"CDI" e
// taxaRF:0 por padrão no formulário, então esses campos sempre existem e um
// filtro baseado neles classifica TUDO como RF por engano (bug real, corrigido
// em 14/07/2026 — atingia também o relatório mensal).
// UMA definição de "isto é renda fixa" — consumida aqui e no App.jsx, que
// tinha a mesma comparação literal inline no ramo de buscarDados().
export const TIPOS_RF=["Renda Fixa","Tesouro Direto"];
export function isRFAtivo(inv){return !!inv&&TIPOS_RF.includes(inv.tipo);}
export function calcRFAnual(inv){const indice=inv.indice||"CDI",taxa=parseFloat(inv.taxaRF)||0,pct=parseFloat(inv.pctIndice)||100;if(indice==="Prefixado")return taxa;const base=INDICES_RATE[indice]||10.5;return inv.rfTipo==="pct"?base*(pct/100):base+taxa;}
// `agora` é parâmetro (default = hoje) só para permitir teste determinístico.
export function calcValorAtualRF(inv,agora=new Date()){const anos=(agora-new Date(inv.data))/(1000*60*60*24*365);return valorAplicado(inv)*Math.pow(1+calcRFAnual(inv)/100,Math.max(0,anos));}
export function calcImpostoBR(r,m){if(r<=0)return 0;if(m<=6)return r*0.225;if(m<=12)return r*0.20;if(m<=24)return r*0.175;return r*0.15;}
export function calcImpostoAU(r,m){if(r<=0)return 0;return(m>=12?r*0.5:r)*0.325;}

// Valor líquido de uma RF em BR: desconta o IR regressivo sobre o rendimento
// bruto acumulado até `agora`. Reaproveita calcImpostoBR (mesma tabela oficial
// exibida no extrato do banco: 22,5% até 6m · 20% até 12m · 17,5% até 24m · 15% acima).
// `series` (opcional): quando informado, usa calcValorAtualRFHistorico (série
// real do BCB) para o bruto — MESMO caminho que o card usa. Sem `series`, cai
// na fórmula de taxa fixa (calcValorAtualRF), como antes (bug real, achado em
// 15/07/2026: header/IR/líquido da RF usavam a fórmula enquanto o card já
// usava a série real, e os dois divergiam na mesma tela).
export function calcValorLiquidoRF(inv,agora=new Date(),series=null){
  const valorBruto=series?calcValorAtualRFHistorico(inv,series,agora).valor:calcValorAtualRF(inv,agora);
  const investido=valorAplicado(inv);
  const rendimento=valorBruto-investido;
  const dias=Math.max(0,(agora-new Date(inv.data))/86400000);
  const meses=dias/30; // aproximação em meses da tabela regressiva (180/360/720 dias)
  const imposto=calcImpostoBR(rendimento,meses);
  return {
    valorBruto:Math.round(valorBruto*100)/100,
    rendimento:Math.round(rendimento*100)/100,
    imposto:Math.round(imposto*100)/100,
    valorLiquido:Math.round((valorBruto-imposto)*100)/100,
  };
}

// ── Investimentos ────────────────────────────────────────────────────────────
// Preço médio ponderado ao aportar mais unidades numa posição existente
export function aporteMedio(qtdAntiga,pmAntigo,qtdNova,precoNovo){
  const custoAntigo=(pmAntigo||0)*(qtdAntiga||0);
  const custoNovo=precoNovo*qtdNova;
  const qtdTotal=(qtdAntiga||0)+qtdNova;
  const pmNovo=qtdTotal>0?(custoAntigo+custoNovo)/qtdTotal:precoNovo;
  return {qtdTotal,pmNovo,custoTotal:custoAntigo+custoNovo};
}

// ── Proventos ────────────────────────────────────────────────────────────────
export function totalProventoAgendado(a){return (parseFloat(a.valorAcao)||0)*(parseFloat(a.quantidade)||0);}
// Dias (inteiros, calendário local) até uma data "YYYY-MM-DD". null se inválida.
export function diasAte(dataStr,hoje=new Date()){
  const [y,m,d]=(dataStr||"").split("-").map(Number);
  if(!y)return null;
  const h0=new Date(hoje.getFullYear(),hoje.getMonth(),hoje.getDate());
  return Math.round((new Date(y,m-1,d)-h0)/864e5);
}

// ── Transações / totais ──────────────────────────────────────────────────────
// Totais de receita e despesa EXCLUINDO categorias internas
export function totaisTransacoes(txs){
  let receitas=0,despesas=0;
  for(const t of (txs||[])){
    if(!t||CAT_INTERNAS.includes(t.categoria))continue;
    if(t.tipo==="receita")receitas+=(t.valor||0);
    else if(t.tipo==="despesa")despesas+=(t.valor||0);
  }
  return {receitas,despesas};
}
// Saldo de um banco: inicial + receitas − despesas (das transações vinculadas a ele)
// ── Cartão pago aos poucos, antes do vencimento (31/12/2026) ─────────────────
// Faturas de um cartão, com o que já foi pago. O saldo inicial segue a mesma regra
// de preverSaldo: positivo é crédito, negativo é dívida somada à fatura aberta.
// deveHoje = o que o banco mostraria hoje (parcela futura ainda não entrou).
export function faturasCartao(b,transacoes,hojeStr){
  const txs=(transacoes||[]).filter(t=>t&&t.data&&t.bancoId===b.id),c2=v=>Math.round((+v||0)*100)/100;
  const deveHoje=c2(-saldoBanco(b,txs.filter(t=>t.data<=hojeStr)));
  if(!b.diaFecha)return{faturas:null,credito:0,deveHoje};
  const grupos={},abertaK=_ymdC(faturaAbertaHoje(b.diaFecha,new Date(hojeStr+"T00:00:00")));grupos[abertaK]=[];
  for(const t of txs)if(t.tipo==="despesa"){const k=_ymdC(faturaDeCompra(b.diaFecha,t.data));(grupos[k]=grupos[k]||[]).push(t);}
  const ini=+b.saldoInicial||0;
  const brutas=Object.keys(grupos).sort().map(k=>{
    const fechaDate=new Date(k+"T00:00:00"),venceDate=b.diaVence?vencimentoDe(fechaDate,b.diaFecha,b.diaVence):null;
    return{k,fechaDate,venceDate,itens:grupos[k].slice().sort((x,y)=>x.data.localeCompare(y.data)),status:k<abertaK?"anterior":k===abertaK?"aberta":"futura",
      total:c2(grupos[k].reduce((a,x)=>a+(+x.valor||0),0)+(k===abertaK&&ini<0?-ini:0))};
  });
  const r=calcFaturaPagamentos(brutas,c2(totalPagoFatura(txs,b.id)+Math.max(0,ini)));
  return{faturas:r.porFatura.map(f=>({...f,pago:c2(f.pago)})),credito:r.creditoDisponivel,deveHoje};
}
// Saídas de uma conta que parecem pagamento do cartão, mas não chegaram nele.
// Sem `busca`: só as suspeitas (nome do cartão, "credit card", "fatura"…, ou uma
// entrada de mesmo valor no cartão em até 3 dias). Com `busca`: qualquer saída que
// tenha o texto ou o valor. `par` = entrada que já existe no cartão (não repetir).
export function pagamentosSoltos(bancos,transacoes,cartaoId,busca=""){
  const norm=s=>" "+String(s||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]+/g," ").trim()+" ";
  const cartoes=new Set((bancos||[]).filter(b=>b.tipo==="cartão").map(b=>b.id)),cent=v=>Math.round((+v||0)*100);
  const nome=norm((bancos||[]).find(b=>b.id===cartaoId)?.nome),q=norm(busca).trim(),num=String(busca).trim().match(/^(\d{1,3}(?:[.,]?\d{3})*|\d+)(?:[.,](\d{1,2}))?$/),qv=num?cent(num[1].replace(/[.,]/g,"")+"."+(num[2]||"0")):null;
  const txs=(transacoes||[]).filter(t=>t&&t.data),interna=t=>CAT_INTERNAS.includes(t.categoria);
  const entradas=txs.filter(t=>t.tipo==="receita"&&!t.transfId&&!t.pagamentoFaturaId),usadas=new Set(),out=[];
  const acha=(t,ok)=>entradas.filter(r=>!usadas.has(r.id)&&ok(r)&&cent(r.valor)===cent(t.valor)&&Math.abs(_diaN(r.data)-_diaN(t.data))<=3)
    .sort((x,y)=>Math.abs(_diaN(x.data)-_diaN(t.data))-Math.abs(_diaN(y.data)-_diaN(t.data)))[0];
  for(const t of txs.filter(t=>t.tipo==="despesa"&&!cartoes.has(t.bancoId)&&!t.transfId&&!t.pagamentoFaturaId).sort((x,y)=>x.data.localeCompare(y.data))){
    const noCartao=acha(t,r=>cartoes.has(r.bancoId));
    if(noCartao){usadas.add(noCartao.id);if(noCartao.bancoId!==cartaoId||(interna(t)&&interna(noCartao)))continue;} // já está certo, ou é de outro cartão
    else if(t.categoria==="Transferência"){const outra=acha(t,r=>!cartoes.has(r.bancoId)&&r.categoria==="Transferência");if(outra){usadas.add(outra.id);continue;}} // foi para outra conta sua
    const texto=norm(t.descricao)+norm(t.origem);
    const suspeita=!!noCartao||t.categoria==="Pagamento de fatura"||(nome.trim().length>2&&nome.trim()!=="visa"&&texto.includes(nome))||/ (mastercard|credit card|card payment|visa card|visa credit|cartao de credito|cartao|fatura) /.test(texto);
    if(q?texto.includes(q)||(qv!==null&&qv===cent(t.valor)):suspeita)out.push({t,par:noCartao||null});
  }
  return out.reverse();
}
// Liga as saídas escolhidas ao cartão: a saída vira "Pagamento de fatura" (deixa de
// contar como gasto) e a entrada no cartão é criada, ou aproveitada se já existe.
export function ligarAoCartao(transacoes,soltos,cartao,bancos,novoId){
  const muda=new Map(),novas=[];
  for(const {t,par} of soltos){
    const pag=novoId();muda.set(t.id,pag);
    if(par)muda.set(par.id,pag);
    else novas.push({id:novoId(),tipo:"receita",descricao:`Pagamento fatura ← ${(bancos||[]).find(b=>b.id===t.bancoId)?.nome||"conta"}`,valor:t.valor,categoria:"Pagamento de fatura",data:t.data,bancoId:cartao.id,pagamentoFaturaId:pag});
  }
  return[...(transacoes||[]).map(t=>muda.has(t.id)?{...t,categoria:"Pagamento de fatura",pagamentoFaturaId:muda.get(t.id)}:t),...novas];
}
export function saldoBanco(b,transacoes){
  const txs=(transacoes||[]).filter(t=>t.bancoId===b.id);
  return(b.saldoInicial||0)+txs.filter(t=>t.tipo==="receita").reduce((a,x)=>a+x.valor,0)-txs.filter(t=>t.tipo==="despesa").reduce((a,x)=>a+x.valor,0);
}

// ── Parcelamento ─────────────────────────────────────────────────────────────
// Valor da parcela k (0-based): últimas centavos vão na última parcela
export function parcelaValor(valorTotal,np,k){
  const base=Math.round(valorTotal/np*100)/100;
  return k===np-1?Math.round((valorTotal-base*(np-1))*100)/100:base;
}
// Data da parcela k a partir da data inicial, preservando o dia (com clamp de fim de mês)
export function parcelaData(inicioStr,k){
  const [iy,im,id]=inicioStr.split("-").map(Number);
  const tm=im-1+k, ty=iy+Math.floor(tm/12), tmo=((tm%12)+12)%12;
  const lastDay=new Date(ty,tmo+1,0).getDate(), dd=Math.min(id,lastDay);
  return `${ty}-${String(tmo+1).padStart(2,"0")}-${String(dd).padStart(2,"0")}`;
}

// ── Splitwise ────────────────────────────────────────────────────────────────
// Saldo líquido por pessoa: + o que pagou, − a parte que consumiu, ± pagamentos de acerto
export function calcSaldos(src){
  if(!src)return {};
  const saldos={};
  (src.membros||[]).forEach(m=>{if(m&&m.nome)saldos[m.nome]=0;});
  (src.despesas||[]).forEach(d=>{
    if(!d)return;
    if(d.pagoPor)saldos[d.pagoPor]=(saldos[d.pagoPor]||0)+(d.valor||0);
    (d.divisao||[]).forEach(div=>{
      const nome=typeof div==="string"?div:div?.nome;
      const qto=typeof div==="string"?((d.valor||0)/((d.divisao||[]).length||1)):(div?.valor||0);
      if(nome)saldos[nome]=(saldos[nome]||0)-qto;
    });
  });
  (src.pagamentos||[]).forEach(p=>{if(!p)return;if(p.de)saldos[p.de]=(saldos[p.de]||0)+(p.valor||0);if(p.para)saldos[p.para]=(saldos[p.para]||0)-(p.valor||0);});
  return saldos;
}
// Liquidação: menor conjunto de transferências que zera os saldos
export function calcDividas(src){
  const saldos=calcSaldos(src);
  const devedores=Object.entries(saldos).filter(([,v])=>v<-0.01).map(([n,v])=>({nome:n,valor:-v}));
  const credores=Object.entries(saldos).filter(([,v])=>v>0.01).map(([n,v])=>({nome:n,valor:v}));
  const transacoes=[];const dev=[...devedores],cred=[...credores];
  while(dev.length&&cred.length){
    const d=dev[0],c=cred[0],v=Math.min(d.valor,c.valor);
    if(v>0.01)transacoes.push({de:d.nome,para:c.nome,valor:v});
    d.valor-=v;c.valor-=v;
    if(d.valor<0.01)dev.shift();if(c.valor<0.01)cred.shift();
  }
  return transacoes;
}
export function totaisPorPessoa(src){
  const t={};
  (src?.membros||[]).forEach(m=>{if(m&&m.nome)t[m.nome]={pagou:0,consumiu:0};});
  (src?.despesas||[]).forEach(d=>{
    if(!d)return;
    if(d.pagoPor&&t[d.pagoPor])t[d.pagoPor].pagou+=(d.valor||0);
    (d.divisao||[]).forEach(div=>{const n=typeof div==="string"?div:div?.nome;const q=typeof div==="string"?((d.valor||0)/((d.divisao||[]).length||1)):(div?.valor||0);if(n&&t[n])t[n].consumiu+=q;});
  });
  return t;
}

// ── Orçamento / salário ──────────────────────────────────────────────────────
export function salarioMensal(valor,freq){
  if(!valor||valor<=0)return 0;
  return freq==="semanal"?valor*52/12:freq==="quinzenal"?valor*26/12:freq==="anual"?valor/12:valor;
}

// ── Orçamento pelo ciclo de pagamento (31/12/2026) ───────────────────────────
// `ancora` = uma data qualquer em que o pagamento caiu; dela saem o dia da semana
// e, na quinzena, qual das duas semanas abre o ciclo. Sem `periodo` = mensal
// (todo orçamento criado antes desta data).
export function cicloDe(periodo,ancora,hojeStr){
  if(periodo!=="semanal"&&periodo!=="quinzenal"){
    const [y,m]=hojeStr.split("-").map(Number);
    return {ini:`${mesDe(hojeStr)}-01`,fim:_ymdC(new Date(y,m,0))};
  }
  const n=periodo==="quinzenal"?14:7,a=ancora||"2026-01-05"; // sem âncora: segunda-feira
  const ini=addDias(a,Math.floor((_diaN(hojeStr)-_diaN(a))/n)*n);
  return {ini,fim:addDias(ini,n-1)};
}
// Gasto, resto e ritmo de um orçamento no ciclo atual. `aVencer` são as
// recorrentes da categoria que ainda vão sair até o fim do ciclo: sem descontar,
// o "por dia" mandaria gastar o dinheiro da conta que vence amanhã.
export function orcamentoNoCiclo(o,{transacoes=[],recorrencias=[],ancora=null,hojeStr}){
  const {ini,fim}=cicloDe(o.periodo,ancora,hojeStr),txs=transacoes.filter(t=>t&&t.data);
  const gasto=txs.filter(t=>t.tipo==="despesa"&&t.categoria===o.categoria&&t.data>=ini&&t.data<=fim).reduce((s,t)=>s+_centP(t.valor),0);
  const faltam=_diaN(fim)-_diaN(hojeStr);
  const aVencer=recorrencias.filter(r=>r&&r.tipo==="despesa"&&r.categoria===o.categoria&&!r.pausada&&r.valor>0)
    .reduce((s,r)=>s+_centP(r.valor)*datasAVencer(r,txs,hojeStr,faltam).datas.filter(([d])=>d>=ini&&d<=fim).length,0);
  const resta=_centP(o.valor)-gasto,livre=resta-aVencer,dias=faltam+1; // hoje conta
  return {ini,fim,dias,gasto:gasto/100,aVencer:aVencer/100,resta:resta/100,livre:livre/100,
    porDia:livre>0?Math.floor(livre/dias)/100:0,pct:o.valor>0?gasto/_centP(o.valor):0}; // 0,4 = 40%
}

// ── Câmbio (consolidado multi-país) ──────────────────────────────────────────
// cambio = {brl,aud,usd} = valor de 1 unidade de cada moeda EM BRL
export function converteMoeda(valor,de,para,cambio){
  if(!cambio)return null;
  const emBRL={br:cambio.brl,au:cambio.aud,us:cambio.usd};
  const moedaParaBRL={BRL:cambio.brl,AUD:cambio.aud,USD:cambio.usd};
  const valorBRL=valor*(emBRL[de]||1);
  return valorBRL/(moedaParaBRL[para]||1);
}

// ── Simulador de juros compostos ─────────────────────────────────────────────
export function taxaMensalSim(tipo,taxa,indice,pctInd){
  if(tipo==="fixo")return parseFloat(taxa)/100;
  const base=INDICES_RATE[indice]||10.5;
  const anual=tipo==="pct"?base*(parseFloat(pctInd)||100)/100:base+parseFloat(taxa||0);
  return Math.pow(1+anual/100,1/12)-1;
}
export function simularJuros(ini,ap,meses,tm){
  let saldo=ini;const pts=[{mes:0,saldo:Math.round(ini)}];
  for(let i=1;i<=meses;i++){saldo=saldo*(1+tm)+ap;if(i%(Math.max(1,Math.floor(meses/12)))===0||i===meses)pts.push({mes:i,saldo:Math.round(saldo)});}
  const rendimento=saldo-(ini+ap*meses);
  return {saldo,pts,rendimento,aportado:ini+ap*meses};
}

// ── Backup: snapshots sem fotos (e mescla de volta ao restaurar) ─────────────
// As fotos de NF (base64, 1–5MB cada) NÃO entram no snapshot — senão cada
// backup diário carregaria megabytes. Ao restaurar, as fotos que existem nos
// dados atuais são devolvidas às transações correspondentes (por id).
export function semFotos(all){
  const out={};
  for(const k of Object.keys(all||{})){
    const p=all[k];
    if(!p||typeof p!=="object"||Array.isArray(p)){out[k]=p;continue;}
    out[k]={...p,transacoes:(p.transacoes||[]).map(t=>t&&t.nfImg?{...t,nfImg:null}:t)};
  }
  return out;
}
// ── Marca de origem: número sem fonte apurada não se grava ──────────────────
// Regra nº 4 do CLAUDE.md: "números são SEMPRE calculados em JS, nunca pela IA".
// Ela foi violada em 3 pontos e ninguém percebeu por meses — o `dy` só apareceu
// porque a aritmética não fechava na tela; o `preco_atual` vindo do modelo era
// INDETECTÁVEL, porque R$ 18,60 e R$ 19,40 são igualmente plausíveis, e ele
// alimentava patrimônio, rentabilidade e o snapshot mensal congelado por 24
// meses.
//
// A defesa não é lembrar de não fazer: é tornar impossível. Todo dado de
// MERCADO carrega de onde veio, e a trava no sanitizarParaNuvem REMOVE o que não
// tiver fonte reconhecida — mesmo padrão da trava de base64, sanitiza em vez
// de abortar. Assim um caminho novo que esqueça de marcar é barrado na
// gravação, não na revisão.
export const FONTES_OK=["worker","bcb","manual","legado"];
// Só dado de MERCADO. `precoMedio`, `quantidade` e `valorInvestido` são
// digitados pelo usuário e não entram aqui.
export const CAMPOS_MERCADO=["preco_atual","variacao_dia","dy","dy_liquido","ir_jcp","valor_dividendo","prox_dividendo","ex_dividendo"];

export function temDadoDeMercado(inv){
  return !!inv&&CAMPOS_MERCADO.some(c=>inv[c]!=null);
}
// Devolve {limpo, removidos:[...]}. Preserva identidade quando não há nada a
// remover, para o chamador poder pular a gravação.
// ⚠️⚠️ DEPENDÊNCIA DE ORDEM — LEIA ANTES DE MEXER ⚠️⚠️
// `marcaFonteLegado` TEM que rodar ANTES desta função na vida do app.
// Esta aqui REMOVE todo dado de mercado sem `fonteCotacao` reconhecida; os
// ativos que já existiam quando a marca foi criada (25/08/2026) não têm
// nenhuma, e sem a migração perdem preço, DY e dividendos DE UMA VEZ.
// Medido no dry-run contra o export real: 22 de 22 ativos reprovariam sem a
// migração; 0 depois dela. No app isso é garantido pelo efeito `migDone`, que
// roda no boot com o guard `loadOk.current` — ou seja, só depois de a nuvem
// responder. Se alguém mover a trava para antes do load, ou remover o efeito
// de migração achando que é código morto, a carteira inteira perde cotação no
// primeiro save. Há teste fixando essa ordem: "ORDEM: sem migração antes da
// trava, TODO ativo perde o preço".
export function sanitizaFontes(all){
  const removidos=[];
  const out={};
  let mudou=false;
  for(const k of Object.keys(all||{})){
    const p=all[k];
    if(!p||typeof p!=="object"||Array.isArray(p)){out[k]=p;continue;}
    let mudouPerfil=false;
    const invs=(p.investimentos||[]).map(i=>{
      if(!i||!temDadoDeMercado(i))return i;
      if(FONTES_OK.includes(i.fonteCotacao))return i;
      const campos=CAMPOS_MERCADO.filter(c=>i[c]!=null);
      removidos.push({perfil:k,ativo:i.ticker||i.descricao||i.id,campos,fonte:i.fonteCotacao??null});
      mudouPerfil=true;
      const limpo={...i};
      for(const c of campos)delete limpo[c];
      return limpo;
    });
    if(mudouPerfil){mudou=true;out[k]={...p,investimentos:invs};}else out[k]=p;
  }
  return {limpo:mudou?out:all,removidos};
}
// Marca em massa — usada uma vez, na migração. "legado" é honesto: não sabemos
// se veio do Worker ou do modelo, e inventar "worker" seria pior que admitir.
export function marcaFonteLegado(all){
  const out={};let n=0;
  for(const k of Object.keys(all||{})){
    const p=all[k];
    if(!p||typeof p!=="object"||Array.isArray(p)){out[k]=p;continue;}
    let mudou=false;
    const invs=(p.investimentos||[]).map(i=>{
      if(!i||!temDadoDeMercado(i)||FONTES_OK.includes(i.fonteCotacao))return i;
      mudou=true;n++;return {...i,fonteCotacao:"legado"};
    });
    out[k]=mudou?{...p,investimentos:invs}:p;
  }
  return {marcado:n?out:all,n};
}

// Apaga `dy` que veio de fonte não confiável. NÃO converte ×100: o valor do
// BR vinha do modelo em FRAÇÃO (0,088 em vez de 8,8%), e multiplicar
// preservaria um número inventado só porque ele parece plausível. A distinção
// é a FONTE, não o valor — o NVDA a 0,5 é percentual legítimo e veio do
// Worker, então fica. Só `fonteCotacao:"worker"` protege.
export function limpaDyDeFonteDuvidosa(all){
  const out={};let n=0;
  for(const k of Object.keys(all||{})){
    const p=all[k];
    if(!p||typeof p!=="object"||Array.isArray(p)){out[k]=p;continue;}
    let mudou=false;
    const invs=(p.investimentos||[]).map(i=>{
      if(!i||i.dy==null||i.fonteCotacao==="worker")return i;
      mudou=true;n++;
      const {dy,...resto}=i;return resto;
    });
    out[k]=mudou?{...p,investimentos:invs}:p;
  }
  return {limpo:n?out:all,n};
}

// ── Trava anti-base64: nada de imagem entra em profiles.data ────────────────
// Incidente 29/06-11/07/2026: UMA foto de NF de 2,82MB morava dentro de
// `transacoes[].nfImg` como data-URL, ou seja, dentro da coluna `data` do
// Supabase — e `supa.load()` faz `select=data` sem filtro, então TODO boot
// baixava os 2,82MB. Custo real medido: 2,13MB por load com gzip (base64 de
// JPEG não comprime), 130× o payload de hoje.
//
// Esta função é o ponto único que impede a recaída. Ela NÃO joga a foto fora:
// devolve o payload limpo E as fotos separadas, para quem chamar enfileirar
// ANTES de gravar. A ordem importa — limpar antes de enfileirar perde a foto.
export function extraiFotosBase64(all){
  const fotos=[];
  const out={};
  for(const k of Object.keys(all||{})){
    const p=all[k];
    if(!p||typeof p!=="object"||Array.isArray(p)){out[k]=p;continue;}
    let mudou=false;
    const txs=(p.transacoes||[]).map(t=>{
      // só data-URL sai; `nfPath` (a referência do Storage) e null ficam
      if(!t||typeof t.nfImg!=="string"||!t.nfImg.startsWith("data:"))return t;
      mudou=true;
      fotos.push({perfil:k,txId:t.id??null,dataUrl:t.nfImg});
      // nfPendente marca a transação enquanto o upload não confirmou, para a
      // tela poder dizer "foto aguardando envio" em vez de fingir que não existe
      const {nfImg,...resto}=t;
      return {...resto,nfImg:null,nfPendente:true};
    });
    out[k]=mudou?{...p,transacoes:txs}:p;
  }
  return {limpo:out,fotos};
}
// Guarda de asserção — usada em teste e no log de diagnóstico. Não corrige nada.
export function contemBase64(all){
  for(const k of Object.keys(all||{})){
    const p=all[k];
    if(!p||typeof p!=="object"||Array.isArray(p))continue;
    for(const t of (p.transacoes||[]))if(t&&typeof t.nfImg==="string"&&t.nfImg.startsWith("data:"))return true;
  }
  return false;
}
export function mesclarFotos(backup,atual){
  const fotos={};
  for(const k of Object.keys(atual||{})){
    // nfPath é a referência do Storage; nfImg só sobrevive aqui como legado
    for(const t of (atual[k]?.transacoes||[]))if(t&&t.id&&(t.nfPath||t.nfImg))fotos[t.id]=t.nfPath?{nfPath:t.nfPath}:{nfImg:t.nfImg};
  }
  const out={};
  for(const k of Object.keys(backup||{})){
    const p=backup[k];
    if(!p||typeof p!=="object"||Array.isArray(p)){out[k]=p;continue;}
    out[k]={...p,transacoes:(p.transacoes||[]).map(t=>t&&t.id&&!t.nfImg&&!t.nfPath&&fotos[t.id]?{...t,...fotos[t.id]}:t)};
  }
  return out;
}

// ── Projeção de fluxo de caixa ───────────────────────────────────────────────
export function addDias(dataStr,n){const[y,m,d]=dataStr.split("-").map(Number);const dt=new Date(y,m-1,d+n);return _ymdC(dt);}
// Datas futuras (1..dias a partir de hoje) em que uma recorrência ocorre
export function ocorrenciasRecorrencia(rec,hojeStr,dias){
  const out=[];const[hy,hm,hd]=hojeStr.split("-").map(Number);const hojeD=new Date(hy,hm-1,hd);
  const freq=rec.frequencia||"mensal";
  // Com "primeira parcela" (inicio): a âncora é exata para qualquer frequência
  if(rec.inicio){
    const fim=addDias(hojeStr,dias);
    const passo=freq==="quinzenal"?14:freq==="semanal"?7:0;
    if(passo>0){
      let cur=rec.inicio;
      for(let k=0;k<600;k++){if(cur>fim)break;if(cur>hojeStr)out.push(cur);cur=addDias(cur,passo);}
    }else{
      const[iy,im,id]=rec.inicio.split("-").map(Number);
      // começa perto de hoje: contando desde o início, conta com mais de ~17 meses
      // (financiamento, aluguel) nunca chegava em hoje e sumia (31/12/2026)
      const k0=Math.max(0,(hy-iy)*12+(hm-im)-1);
      for(let k=k0;k<k0+Math.ceil(dias/28)+14;k++){
        const s=_ymdC(_clampDia(iy,im-1+k,id));
        if(s>fim)break;
        if(s>hojeStr)out.push(s);
      }
    }
    return out;
  }
  if(freq==="semanal"||freq==="quinzenal"){
    const alvo=rec.diaSemana!=null?+rec.diaSemana:1;
    const passoDias=freq==="quinzenal"?14:7;
    if(freq==="quinzenal"&&rec.ultimoLanc){
      const [uy,um,ud]=rec.ultimoLanc.split("-").map(Number),fim=addDias(hojeStr,dias);
      for(let cur=addDias(rec.ultimoLanc,alvo-new Date(uy,um-1,ud).getDay());cur<=fim;cur=addDias(cur,14))if(cur>hojeStr)out.push(cur);
      return out;
    }
    let ultimo=null;
    for(let n=1;n<=dias;n++){
      const dt=new Date(hy,hm-1,hd+n);
      if(dt.getDay()!==alvo)continue;
      const s=_ymdC(dt);
      if(ultimo&&diasAte(s,new Date(ultimo+"T00:00:00"))<passoDias)continue; // quinzenal sem âncora: fase aproximada
      out.push(s);ultimo=s;
    }
  }else{
    for(let k=0;k<=Math.ceil(dias/28)+1;k++){
      const s=_ymdC(_clampDia(hy,hm-1+k,rec.dia||1));
      const off=diasAte(s,hojeD);
      if(off>=1&&off<=dias)out.push(s);
    }
  }
  return out;
}
// Projeta o saldo em caixa dia a dia:
//  saldoHoje + transações FUTURAS já lançadas (parcelas etc.) + recorrências
//  (puladas se a transação daquela data já existe — evita contar 2x) +
//  salário declarado distribuído por dia (mensal×12÷365).
export function projetarFluxo({saldoHoje,hojeStr,dias=90,txs=[],recorrencias=[],salarioMes=0,gastoDia=0}){
  const[hy,hm,hd]=hojeStr.split("-").map(Number);const hojeD=new Date(hy,hm-1,hd);
  const deltas=new Array(dias+1).fill(0);
  const jaLancada=new Set();
  for(const t of txs){
    if(!t||!t.data)continue;
    if(t.recorrenciaId)jaLancada.add(`${t.recorrenciaId}|${t.data}`);
    const off=diasAte(t.data,hojeD);
    if(off==null||off<1||off>dias)continue;
    deltas[off]+=(t.tipo==="receita"?1:-1)*(t.valor||0);
  }
  for(const rec of(recorrencias||[])){
    for(const dstr of ocorrenciasRecorrencia(rec,hojeStr,dias)){
      if(jaLancada.has(`${rec.id}|${dstr}`))continue;
      const off=diasAte(dstr,hojeD);
      if(off>=1&&off<=dias)deltas[off]+=(rec.tipo==="receita"?1:-1)*(rec.valor||0);
    }
  }
  const salDia=salarioMes>0?salarioMes*12/365:0;
  let saldo=saldoHoje;const diario=[{off:0,saldo}];let minimo={off:0,saldo};
  for(let n=1;n<=dias;n++){
    saldo+=deltas[n]+salDia-gastoDia;
    diario.push({off:n,saldo});
    if(saldo<minimo.saldo)minimo={off:n,saldo};
  }
  const em=n=>diario[Math.min(n,dias)].saldo;
  return{diario,minimo:{...minimo,data:addDias(hojeStr,minimo.off)},d30:em(30),d60:em(60),d90:em(90)};
}

// ── Previsão de saldo (31/12/2026) ───────────────────────────────────────────
// Monta a lista de eventos com data e entrega a projetarFluxo, que é quem soma.
//  · Saldo = só contas de dinheiro. A dívida do cartão sai UMA vez, no vencimento
//    da fatura; por isso o saldo do cartão não entra no ponto de partida.
//  · Tudo o que está no cartão (compra, parcela, recorrente) vai para o
//    vencimento da fatura em que cai. O que já foi pago abate da mais antiga.
//  · Recorrente vencida e não lançada entra amanhã: a conta ainda vai sair.
// `avisos` diz à tela o que a previsão não consegue saber.
const _centP=v=>Math.round((+v||0)*100);
// Datas de uma recorrente que ainda vão sair: vencidas e não lançadas (true) e as
// dos próximos `dias` que não têm lançamento. Usada pela previsão e pelo orçamento.
function datasAVencer(r,txs,hojeStr,dias){
  const minhas=txs.filter(t=>t.recorrenciaId===r.id).map(t=>t.data).sort(),ult=[r.ultimoLanc,minhas[minhas.length-1]].filter(Boolean).sort().pop();
  const freq=r.frequencia||"mensal",folga=freq==="semanal"?3:6;
  const jaTem=d=>freq==="mensal"?minhas.some(x=>mesDe(x)===mesDe(d)):minhas.some(x=>Math.abs(_diaN(x)-_diaN(d))<=folga);
  return {semFase:freq==="quinzenal"&&!r.inicio&&!ult,
    datas:[...pendentesRecorrencia(r,txs,hojeStr).map(d=>[d,true]),...ocorrenciasRecorrencia({...r,ultimoLanc:ult},hojeStr,dias).filter(d=>!jaTem(d)).map(d=>[d,false])]};
}
export function preverSaldo({bancos=[],transacoes=[],recorrencias=[],proventos=[],hojeStr,dias=91,salarioMes=0,gastoDia=0,piso=0}){
  const amanha=addDias(hojeStr,1),fim=addDias(hojeStr,dias);
  const cartoes=new Map(bancos.filter(b=>b.tipo==="cartão").map(b=>[b.id,b])),contas=new Set(bancos.filter(b=>b.tipo!=="cartão").map(b=>b.id));
  const txs=transacoes.filter(t=>t&&t.data),ev=[],avisos={cartoesSemData:[],quinzenalSemData:[]};
  const saldoHoje=(bancos.filter(b=>contas.has(b.id)).reduce((a,b)=>a+_centP(b.saldoInicial),0)
    +txs.filter(t=>contas.has(t.bancoId)&&t.data<=hojeStr).reduce((a,t)=>a+(t.tipo==="receita"?1:-1)*_centP(t.valor),0))/100;
  const add=(data,tipo,valor,descricao,origem,extra)=>{if(_centP(valor)&&data<=fim)ev.push({data:data<=hojeStr?amanha:data,tipo,valor:_centP(valor)/100,descricao:descricao||"(sem descrição)",origem,...extra});};
  // já lançado para o futuro. Transferência entre duas contas suas não muda o total: fora da lista
  const pernas=new Map();for(const t of txs)if(t.transfId&&contas.has(t.bancoId))pernas.set(t.transfId,(pernas.get(t.transfId)||0)+1);
  for(const t of txs)if(t.data>hojeStr&&!cartoes.has(t.bancoId)&&!(pernas.get(t.transfId)>1))add(t.data,t.tipo,t.valor,t.descricao,"lancado");
  // recorrentes
  const noCartao=[];
  for(const r of recorrencias){
    if(!r||r.pausada||!(r.valor>0))continue;
    const {datas,semFase}=datasAVencer(r,txs,hojeStr,dias);
    if(semFase)avisos.quinzenalSemData.push(r.descricao);
    for(const [d,vencida] of datas){
      const v=r.muda&&d>=r.muda.desde?r.muda.valor:r.valor; // `muda` só existe em cenário simulado
      if(cartoes.has(r.bancoId))noCartao.push({bancoId:r.bancoId,data:d,tipo:r.tipo,valor:v});
      else add(d,r.tipo,v,r.descricao,"recorrente",vencida?{vencida:d}:null);
    }
  }
  // cartões
  for(const [id,b] of cartoes){
    const dele=[...txs,...noCartao].filter(t=>t.bancoId===id);
    if(!b.diaFecha||!b.diaVence){ // sem as datas não há como saber o dia: conta como dívida já amanhã
      const div=-dele.reduce((a,t)=>a+(t.tipo==="receita"?1:-1)*_centP(t.valor),_centP(b.saldoInicial))/100;
      if(div>0){avisos.cartoesSemData.push(b.nome);add(amanha,"despesa",div,`Cartão ${b.nome}`,"fatura");}
      continue;
    }
    const grupos={};
    for(const t of dele)if(t.tipo!=="receita"){const k=_ymdC(faturaDeCompra(b.diaFecha,t.data));grupos[k]=(grupos[k]||0)+_centP(t.valor);}
    // pagamentos, estornos e saldo inicial abatem a fatura mais antiga primeiro
    let credito=_centP(b.saldoInicial)+dele.filter(t=>t.tipo==="receita").reduce((a,t)=>a+_centP(t.valor),0);
    if(credito<0){const k=_ymdC(faturaAbertaHoje(b.diaFecha,new Date(hojeStr+"T00:00:00")));grupos[k]=(grupos[k]||0)-credito;credito=0;}
    for(const k of Object.keys(grupos).sort()){
      const abate=Math.min(credito,grupos[k]),resta=grupos[k]-abate;credito-=abate;
      if(resta>0){const v=_ymdC(vencimentoDe(new Date(k+"T00:00:00"),b.diaFecha,b.diaVence));add(v,"despesa",resta/100,`Fatura ${b.nome}`,"fatura",v<=hojeStr?{vencida:v}:null);}
    }
  }
  for(const a of proventos||[])if(a&&a.dataPagamento>=hojeStr)add(a.dataPagamento,"receita",totalProventoAgendado(a),`Provento ${a.ticker||""}`.trim(),"provento");
  ev.sort((a,b)=>a.data.localeCompare(b.data)||(a.tipo===b.tipo?b.valor-a.valor:a.tipo==="receita"?-1:1));
  const p=projetarFluxo({saldoHoje,hojeStr,dias,txs:ev,salarioMes,gastoDia});
  const diario=p.diario.map(d=>({...d,saldo:Math.round(d.saldo*100)/100,data:addDias(hojeStr,d.off)}));
  const saldoEm=new Map(diario.map(d=>[d.data,d.saldo]));
  return {saldoHoje,diario,fim:diario[diario.length-1].saldo,minimo:diario.reduce((m,d)=>d.saldo<m.saldo?d:m),
    abaixo:diario.filter(d=>d.saldo<piso),eventos:ev.map(e=>({...e,saldo:saldoEm.get(e.data)})),avisos};
}
// Gasto do dia a dia: média dos últimos 3 meses FECHADOS, por categoria. Fica
// fora o que a previsão já conta de outro jeito: recorrentes, parcelas e
// movimentos internos. Recorrente antiga pode não ter `recorrenciaId`, então
// também sai o que tem o mesmo nome ou o mesmo valor de uma recorrente.
// `fora` = categorias que o usuário desmarcou por não se repetirem (compra de um
// bem, taxa única). `todas` traz a lista inteira, com os meses em que apareceram.
export function gastoMedio(transacoes,recorrencias,hojeStr,fora=[]){
  const norm=s=>String(s||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]+/g," ").trim();
  const [y,m]=hojeStr.split("-").map(Number),desp=(transacoes||[]).filter(t=>t&&t.data&&t.tipo==="despesa"&&!CAT_INTERNAS.includes(t.categoria));
  const comeco=desp.map(t=>mesDe(t.data)).sort()[0],meses=[1,2,3].map(n=>mesKeyDe(y,m-1-n)).filter(k=>comeco&&k>=comeco);
  if(!meses.length)return null;
  const recs=(recorrencias||[]).filter(r=>r&&r.tipo==="despesa"),fixa=t=>t.recorrenciaId||t.parceladoId||recs.some(r=>_centP(r.valor)===_centP(t.valor)||(norm(r.descricao)&&norm(r.descricao)===norm(t.descricao)));
  const cat={},em={};let tot=0;
  for(const t of desp)if(meses.includes(mesDe(t.data))&&!fixa(t)){const c=t.categoria||"Outros";cat[c]=(cat[c]||0)+_centP(t.valor);(em[c]=em[c]||new Set()).add(mesDe(t.data));if(!fora.includes(c))tot+=_centP(t.valor);}
  const n=meses.length,diasTot=meses.reduce((a,k)=>{const [ay,am]=k.split("-").map(Number);return a+new Date(ay,am,0).getDate();},0);
  const todas=Object.entries(cat).map(([categoria,v])=>({categoria,mes:Math.round(v/n)/100,em:[...em[categoria]].sort(),fora:fora.includes(categoria)})).sort((a,b)=>b.mes-a.mes);
  return {mes:Math.round(tot/n)/100,dia:tot/100/diasTot,meses:n,porCategoria:todas.filter(c=>!c.fora).map(({categoria,mes})=>({categoria,mes})),todas};
}

// ── Cenários "e se" (31/12/2026) ─────────────────────────────────────────────
// Roda a MESMA previsão duas vezes: como está e com os ajustes. Nada é gravado.
// ajustes: {tipo:"guardar",valor,frequencia,desde}
//          {tipo:"novo",natureza:"despesa"|"receita",nome,valor,frequencia,desde}
//          {tipo:"recorrente",recorrenciaId,valor,desde}      valor 0 = cancelar
//          {tipo:"categoria",categoria,corte}                 corte em %, 0 a 100
// frequencia: "unica" | "semanal" | "quinzenal" | "mensal"
export function compararCenario(entrada,ajustes,gm){
  const {hojeStr,dias=365,transacoes=[],recorrencias=[],gastoDia=0}=entrada,amanha=addDias(hojeStr,1),fim=addDias(hojeStr,dias);
  const de=a=>a.desde&&a.desde>amanha?a.desde:amanha; // cenário não reescreve o passado
  const cortes=new Map();let recs=recorrencias,txs=transacoes,guardado=0;
  (ajustes||[]).forEach((a,i)=>{
    if(a.tipo==="categoria"){cortes.set(a.categoria,Math.min(100,Math.max(0,+a.corte||0)));return;}
    if(a.tipo==="recorrente"){recs=recs.map(r=>r.id===a.recorrenciaId?{...r,muda:{desde:de(a),valor:Math.max(0,+a.valor||0)}}:r);return;}
    if(!(+a.valor>0))return;
    const x={id:"cenario_"+i,tipo:a.tipo==="novo"&&a.natureza==="receita"?"receita":"despesa",descricao:a.nome||"Cenário",valor:+a.valor,bancoId:null};
    const unica=a.frequencia==="unica",rec={...x,frequencia:a.frequencia,inicio:de(a)};
    if(unica)txs=[...txs,{...x,data:de(a)}];else recs=[...recs,rec];
    if(a.tipo==="guardar")guardado+=_centP(a.valor)*(unica?(de(a)<=fim?1:0):ocorrenciasRecorrencia(rec,hojeStr,dias).length);
  });
  // Cortar uma categoria só faz sentido com o gasto do dia a dia ligado nos DOIS lados
  const usaGasto=cortes.size>0&&!!gm,dia=usaGasto?gm.dia:gastoDia;
  const cortado=usaGasto&&gm.mes>0?gm.porCategoria.reduce((s,c)=>s+c.mes*(cortes.get(c.categoria)||0)/100,0)/gm.mes:0;
  const base=preverSaldo({...entrada,dias,gastoDia:dia}),cen=preverSaldo({...entrada,dias,transacoes:txs,recorrencias:recs,gastoDia:dia*(1-cortado)});
  return {base,cen,guardado:guardado/100,usaGasto,
    marcos:[90,180,365].filter(d=>d<=dias).map(d=>({dias:d,antes:base.diario[d].saldo,depois:cen.diario[d].saldo,dif:Math.round((cen.diario[d].saldo-base.diario[d].saldo)*100)/100}))};
}

// ── Bens e dívidas (31/12/2026) ───────────────────────────────────────────────
// item = {id, lado:"bem"|"divida", tipo, nome, atualizacoes:[{id,data,saldo}],
//         varAno (bem: % ao ano sem inflação), parcela (dívida: por mês)}
// Mesmo formato de `atualizacoes` do super, então o valor de hoje é saldoSuper.
export function totalBens(lista){
  let b=0,d=0;for(const x of lista||[]){const v=_centP(saldoSuper(x));if(x.lado==="divida")d+=v;else b+=v;}
  return {bens:b/100,dividas:d/100,liquido:(b-d)/100};
}
// Líquido numa data passada. null = algum item ainda não tinha valor: não inventa.
export function bensEm(lista,data){
  let t=0;for(const x of lista||[]){const l=(x.atualizacoes||[]).filter(a=>a&&a.data<=data);if(!l.length)return null;const v=_centP(saldoSuper({atualizacoes:l}));t+=x.lado==="divida"?-v:v;}
  return t/100;
}
// Líquido daqui a `mes` meses: bem muda `varAno`; dívida cai a parcela, sem juros, até zerar.
export function bensNoFuturo(lista,mes){
  return (lista||[]).reduce((t,x)=>{const v=saldoSuper(x);return x.lado==="divida"?t-Math.max(0,v-(+x.parcela||0)*mes):t+v*Math.pow(1+(+x.varAno||0)/100,mes/12);},0);
}

// ── Patrimônio projetado (31/12/2026) ────────────────────────────────────────
// Tudo em dinheiro de HOJE: `taxa` é o rendimento ao ano ACIMA da inflação.
//  · investido cresce com a taxa e recebe o aporte; contas só somam a poupança
//    (a sobra de um mês não é esticada por anos).
//  · fraco = aporte do mês fraco e taxa −3 · bom = aporte do mês bom e taxa +3.
// Super e redundancy ficam FORA: não dá para contar com eles antes da hora.
export const FAIXA_TAXA=3;
export function projetarPatrimonio({contas=0,investido=0,min=0,max=0,poupanca=0,taxa=3,anos=10,bens=[]}){
  const lo=Math.min(min,max),hi=Math.max(min,max),med=(lo+hi)/2,n=anos*12,mensal=t=>Math.pow(1+t/100,1/12)-1;
  const linha=(ap,t)=>{const i=mensal(t),l=[investido];for(let m=1;m<=n;m++)l.push(l[m-1]*(1+i)+ap);return l;}; // aporte no fim do mês, como simularJuros
  const f=linha(lo,taxa-FAIXA_TAXA),d=linha(med,taxa),b=linha(hi,taxa+FAIXA_TAXA);
  return d.map((v,mes)=>{const c=contas+poupanca*mes,g=bensNoFuturo(bens,mes),x=c+g;return {mes,fraco:x+f[mes],medio:x+v,bom:x+b[mes],contas:c,investido:v,bens:g,aportado:(med+poupanca)*mes,rendeu:v-investido-med*mes};});
}
// Soma países: [{pontos,fator}], fator = câmbio de hoje para a moeda da tela.
export function somarProjecoes(lista){
  return (lista[0]?.pontos||[]).map((p,i)=>Object.fromEntries(Object.keys(p).map(k=>[k,k==="mes"?p.mes:lista.reduce((a,x)=>a+x.pontos[i][k]*x.fator,0)])));
}
// Quanto sobra por mês segundo a previsão, com o gasto do dia a dia e sem
// aplicações e transferências recorrentes (senão o aporte seria descontado 2x).
export function sobraMensal(entrada,gm){
  const p=preverSaldo({...entrada,dias:365,gastoDia:gm?gm.dia:0,recorrencias:(entrada.recorrencias||[]).filter(r=>r&&!CAT_INTERNAS.includes(r.categoria))});
  return Math.round((p.fim-p.saldoHoje)/12*100)/100;
}

// Duplicatas de importação: ver conciliar() em src/extrato.mjs

// ── Push: agenda de avisos (próximos N dias) ─────────────────────────────────
// Gera as linhas que o app grava em push_agenda: proventos agendados e contas
// recorrentes (despesas) que ocorrem na janela. O cron do worker envia o push
// na manhã do dia (notify_on <= hoje e ainda não enviado).
export function montarAgendaPush({proventosAgendados=[],recorrencias=[],hojeStr,dias=7}){
  const[y,m,d]=hojeStr.split("-").map(Number);const hojeD=new Date(y,m-1,d);
  const ev=[];
  for(const a of (proventosAgendados||[])){
    if(!a||!a.dataPagamento)continue;
    const off=diasAte(a.dataPagamento,hojeD);
    if(off!=null&&off>=0&&off<=dias)ev.push({notify_on:a.dataPagamento,titulo:`💰 Provento: ${a.ticker||"ativo"}`});
  }
  for(const rec of (recorrencias||[])){
    if(!rec||rec.tipo!=="despesa")continue;
    for(const dstr of ocorrenciasRecorrencia(rec,hojeStr,dias)){
      ev.push({notify_on:dstr,titulo:`📅 ${rec.descricao||"Conta recorrente"}`});
    }
  }
  // 📊 Relatório mensal: aviso na manhã do dia 1 (o do mês que fechou)
  const[ay,am]=hojeStr.split("-").map(Number);
  const cand=[];
  if(hojeStr.endsWith("-01"))cand.push(hojeStr);
  cand.push(_ymdC(new Date(ay,am,1))); // dia 1 do mês seguinte
  for(const d1 of cand){
    const off=diasAte(d1,new Date(ay,am-1,Number(hojeStr.slice(8,10))));
    if(off!=null&&off>=0&&off<=dias&&!ev.some(e=>e.notify_on===d1&&e.titulo.startsWith("📊")))
      ev.push({notify_on:d1,titulo:"📊 Relatório mensal pronto"});
  }
  return ev.sort((a,b)=>a.notify_on.localeCompare(b.notify_on));
}

// ── Compra e venda de ações com corretagem ───────────────────────────────────
// Convenção da corretora: o preço médio é a média de EXECUÇÃO (a corretagem
// NÃO entra no PM). A corretagem é lançada à parte como despesa real
// ("Corretagem") — assim o PM do app bate com o da corretora, o caixa fecha
// e o custo com taxas fica visível. O valor da taxa fica no histórico
// (base de custo fiscal reconstruível).
export function compraAcao(qtdAntiga,pmAntigo,qtdNova,preco,corretagem){
  const investido=qtdNova*preco;                       // vai para a posição
  const totalPago=investido+(corretagem||0);           // sai da conta
  const custoAntigo=(pmAntigo||0)*(qtdAntiga||0);
  const qtdTotal=(qtdAntiga||0)+qtdNova;
  const pmNovo=qtdTotal>0?(custoAntigo+investido)/qtdTotal:0;
  return {qtdTotal,pmNovo,custoTotal:custoAntigo+investido,investido,totalPago};
}
export function vendaAcao(qtdAtual,pm,qtdVendida,preco,corretagem){
  const q=Math.min(qtdVendida||0,qtdAtual||0);
  const c=Number.isFinite(corretagem)?corretagem:0;
  const recebidoBruto=q*preco;                         // vira o "Resgate" no banco
  const recebidoLiquido=recebidoBruto-c;               // o dinheiro que entra de fato
  const custoVendido=(pm||0)*q;
  // ⚠️ `resultado` DESCONTA a corretagem desde 13/08/2026. Antes, os dois
  // valores existiam lado a lado e só `recebidoLiquido` descontava — e
  // `recebidoLiquido` é usado apenas na prévia do modal, nunca é gravado.
  // O que ia para `vendas[].resultado` (e daí para o ganho realizado em
  // rentabilidadeAcoesDesdeInicio) era o lucro BRUTO, superestimado pelo total
  // de corretagens de venda.
  //
  // Os dois continuam diferentes, e devem: `recebidoLiquido` é CAIXA (quanto
  // entrou), `resultado` é LUCRO (quanto sobrou depois do custo de aquisição).
  // A diferença entre eles é exatamente `custoVendido` — não mais a corretagem.
  const resultado=recebidoBruto-custoVendido-c;
  return {qtdRestante:(qtdAtual||0)-q,recebidoBruto,recebidoLiquido,custoVendido,corretagem:c,resultado,vendeuTudo:((qtdAtual||0)-q)<=1e-9};
}
// Posição de renda variável — a fonte da verdade do card. O custo é SEMPRE
// quantidade × PM ponderado; o campo gravado valorInvestido é IGNORADO
// quando existe PM: ele podia ficar podre depois de uma edição manual
// (saveInv preservava o valor antigo ao editar ação — bug real, 23/07/2026,
// CXSE3 mostrando +34,8% quando os próprios números do card davam 24,6%).
// Fallback: ativo legado SEM PM/quantidade (ex: tipo "Outros" só com valor)
// continua usando valorAplicado(), como sempre foi.
// ── Ativo encerrado ─────────────────────────────────────────────────────────
// Venda total NÃO apaga mais o investimento: ele fica com quantidade 0,
// `encerrado:true` e `dataEncerramento`, para não destruir aportes[], vendas[]
// e o vínculo de proventos. Sai das telas de carteira e dos totais.
//
// ⚠️ Por que filtro EXPLÍCITO e não confiar na zeragem: os totais usam a
// cadeia `valorAtual||valorInvestido||valor||0`, e 0 é falsy — basta um dos
// campos ficar com valor velho para o `||` pular nele e o encerrado voltar a
// somar. É a mecânica exata do bug do CXSE3 (23/07/2026), onde um
// valorInvestido podre sobreviveu a uma edição e contaminou a %.
export const estaEncerrado=i=>!!(i&&i.encerrado);
export const soAtivos=lista=>(lista||[]).filter(i=>i&&!i.encerrado);
export const soEncerrados=lista=>(lista||[]).filter(i=>i&&i.encerrado);
export function encerrarInvestimento(inv,{data,venda}={}){
  return {...inv,
    // Custo da posição NO MOMENTO do encerramento, capturado ANTES de zerar.
    // Sem ele o custo histórico da posição fechada só seria reconstituível por
    // engenharia reversa de vendas[].resultado (bruto − corretagem − resultado),
    // que é frágil. Com ele, o yield de posição encerrada fica calculável — hoje
    // não é usado, porque yield on cost é propriedade de posição que você TEM
    // (ver yieldCarteira), mas apuração e retorno total vão precisar.
    custoEncerramento:posicaoRV(inv).custo,
    quantidade:0,valorInvestido:0,valor:0,valorAtual:0,lucro:0,
    encerrado:true,dataEncerramento:data,
    vendas:[...(inv?.vendas||[]),...(venda?[venda]:[])]};
}
// ── Valor de mercado de um ativo, SEM a cadeia `||` ─────────────────────────
// Substitui `valorAtual||valorInvestido||valor||0`. A diferença não é estilo:
// `0` é falsy, então a cadeia PULA um valorAtual legitimamente zerado e pousa
// no primeiro campo não-zerado — em geral o resto podre de uma edição antiga.
// Aqui a escolha é por `Number.isFinite`, então zero é respeitado como zero.
//
// Usada primeiro no snapshot de `historico[]` (ocorrência nº 8), que é a mais
// grave das oito: as outras erram na LEITURA e se curam quando o dado é
// corrigido; esta CONGELA o número errado por 24 meses, e a foto congelada
// vira base de `ganhoAcoesEntreSnapshots` e `relatorioMensal` depois.
//
// Ordem deliberada: cotação conhecida → qtd×PM (melhor conhecido sem cotação)
// → valor aplicado (caminho da RF e do ativo legado sem PM).
export function valorMercado(inv){
  if(!inv||typeof inv!=="object")return 0;
  if(estaEncerrado(inv))return 0;                       // encerrado vale 0, sempre
  if(Number.isFinite(inv.valorAtual))return inv.valorAtual;
  const qtd=inv.quantidade,pm=inv.precoMedio;
  if(Number.isFinite(qtd)&&Number.isFinite(pm)&&qtd>0&&pm>0)return qtd*pm;
  if(Number.isFinite(inv.valorInvestido))return inv.valorInvestido;
  if(Number.isFinite(inv.valor))return inv.valor;
  return 0;
}

// Valor APLICADO (o que entrou), irmão de valorMercado. Para renda fixa o
// campo digitado é a verdade — não existe PM nem cotação. Mesma disciplina:
// `Number.isFinite`, não `||`, para que um aporte legitimamente zerado não
// caia num `valor` velho.
export function valorAplicado(inv){
  if(!inv||typeof inv!=="object")return 0;
  if(estaEncerrado(inv))return 0;
  if(Number.isFinite(inv.valorInvestido))return inv.valorInvestido;
  if(Number.isFinite(inv.valor))return inv.valor;
  return 0;
}

// ── Snapshot mensal: mesclar, nunca substituir ──────────────────────────────
// PERDA DE DADO REAL (achada em 15/08/2026): o BR perdeu o snapshot de 2026-06
// entre 16 e 20/07, e o de 2026-07 entre 10 e 14/08. AU e US nunca perderam.
// Causa: o efeito de snapshot montava o array novo a partir do `allData`
// capturado no closure (deps `[profileId,session]`, sem `allData`) e gravava
// 3s depois POR CIMA do estado atual. Se a nuvem respondesse nesse intervalo
// trazendo um histórico mais completo, ele era sobrescrito pela versão velha.
// Só o BR porque é o perfil ativo no boot — o efeito dele corre junto com o
// `supa.load()`; AU e US só disparam quando você troca de perfil, com o dado
// já carregado.
//
// Esta função faz UNIÃO por mês: recebe várias listas e a foto nova, e nenhuma
// foto existente em qualquer uma delas pode desaparecer. Entre candidatas do
// mesmo mês, ganha a mais informativa — a que tem `ativos`, depois a que tem
// `em`. A foto nova sempre vence no mês dela.
export function mesclarSnapshot(listas,foto,{max=24}={}){
  const porMes=new Map();
  const melhor=(a,b)=>{
    if(!a)return b;
    if(!b)return a;
    const na=(a.ativos||[]).length,nb=(b.ativos||[]).length;
    if(na!==nb)return na>nb?a:b;              // mais detalhe ganha
    if(!!a.em!==!!b.em)return a.em?a:b;       // com data da foto ganha
    return a;
  };
  for(const lista of (listas||[])){
    for(const h of (lista||[])){
      if(!h||!h.mes)continue;
      porMes.set(h.mes,melhor(porMes.get(h.mes),h));
    }
  }
  if(foto&&foto.mes)porMes.set(foto.mes,foto); // a foto nova manda no mês dela
  return [...porMes.values()].sort((a,b)=>a.mes.localeCompare(b.mes)).slice(-max);
}

// ── Vínculo provento ↔ ativo ────────────────────────────────────────────────
// `dividendos[]` sempre casou por `ticker` string. Isso quebra em dois casos
// reais: ticker reaproveitado (mudança de nome/incorporação) e duas posições
// do mesmo papel. Agora o registro carrega `investimentoId`; o ticker fica
// como FALLBACK para os lançamentos antigos, que não têm o id.
//
// Só casa com ativo ENCERRADO quando o provento é anterior ao encerramento —
// dividendo com data posterior à venda é lançamento errado, não histórico.
export function casaProvento(div,investimentos){
  const lista=(investimentos||[]).filter(Boolean);
  if(!div)return null;
  if(div.investimentoId){
    const porId=lista.find(i=>i.id===div.investimentoId);
    if(porId)return porId;                      // id vence sempre
  }
  const tk=String(div.ticker||"").trim().toUpperCase();
  if(!tk)return null;
  const mesmoTicker=lista.filter(i=>String(i.ticker||"").trim().toUpperCase()===tk);
  if(!mesmoTicker.length)return null;
  const vivos=mesmoTicker.filter(i=>!i.encerrado);
  if(vivos.length)return vivos[0];
  // só encerrados: aceita se o provento é de quando você ainda tinha o ativo
  const cabe=mesmoTicker.filter(i=>!div.data||!i.dataEncerramento||div.data<=i.dataEncerramento);
  return cabe.length?cabe[0]:null;
}
// Proventos de um ativo, já resolvido o vínculo. Base do retorno total (fase 2).
export function proventosDoAtivo(inv,dividendos,investimentos){
  if(!inv)return {itens:[],total:0};
  const itens=(dividendos||[]).filter(d=>{const m=casaProvento(d,investimentos);return m&&m.id===inv.id;});
  return {itens,total:Math.round(itens.reduce((a,d)=>a+(d.valor||0),0)*100)/100};
}
// ── Proventos: série mensal, média e yield on cost ──────────────────────────
// DECISÃO DE DESENHO (21/08/2026): provento NÃO vira lançamento de receita em
// transacoes[]. O dinheiro fica na corretora e não sai do patrimônio de
// investimentos — lançar como receita contaria o mesmo dinheiro duas vezes e
// inflaria a Sobra/Poupança do mês. Proventos vivem só em dividendos[].
//
// `valor` é SEMPRE o LÍQUIDO recebido (após IR). `irRetido` é opcional e serve
// para reconstruir o bruto — no JCP é o único jeito, porque a retenção de 15%
// acontece na fonte. Totais e yield usam o líquido, nunca o bruto.
// ⚠️ Mês de uma data se extrai por STRING, NUNCA por new Date(dataStr).
// `new Date("2026-08-01")` é meia-noite UTC: em São Paulo (−3) e Nova York (−4)
// vira 31/07 local, e o lançamento do dia 1º cai no mês ANTERIOR. Em Sydney
// (+10) não aparece — por isso sobreviveu tanto tempo nesta base.
// Estas duas são a ÚNICA forma; `_ymdC` faz o equivalente para data completa.
export const mesDe=d=>String(d||"").slice(0,7);                       // "2026-08-01" → "2026-08"
// (2026,7) → "2026-08" · índice fora de 0–11 atravessa o ano: (2027,-1) → "2026-12"
export const mesKeyDe=(ano,mesIdx)=>`${ano+Math.floor(mesIdx/12)}-${String(((mesIdx%12)+12)%12+1).padStart(2,"0")}`;
export const _mesKey=dt=>mesKeyDe(dt.getFullYear(),dt.getMonth());
const _mesDe=mesDe;
const _mesAnterior=m=>{const[y,mm]=m.split("-").map(Number);return mm===1?`${y-1}-12`:`${y}-${String(mm-1).padStart(2,"0")}`;};

// Provento com data futura é AGENDAMENTO, não recebimento. Sem esta guarda ele
// entra na série do mês errado e contamina a média.
export function validaProvento(div,{hoje=new Date()}={}){
  const d=String(div?.data||"");
  if(!/^\d{4}-\d{2}-\d{2}$/.test(d))return {campo:"data",mensagem:"Data de pagamento inválida. Use o seletor de data."};
  if(d>_ymdC(hoje))return {campo:"data",
    mensagem:`Provento com data futura (${d.split("-").reverse().join("/")}) é agendamento, não recebimento. Use "+ Agendar" em "A receber" — quando cair na conta, marque "✓ Recebi".`};
  if(!Number.isFinite(Number.parseFloat(div?.valor))||Number.parseFloat(div.valor)<=0)
    return {campo:"valor",mensagem:"Informe o valor recebido, líquido de IR."};
  return null;
}

// Série mensal de proventos, SOMENTE meses FECHADOS.
// O mês corrente fica de fora de propósito: em 21/08 ele tem 2/3 do mês, e
// incluí-lo no divisor da média puxaria a média para baixo por um motivo que
// não é o comportamento dos proventos, é o calendário. Ele é reportado à parte.
export function serieProventos(dividendos,{hoje=new Date(),meses=12}={}){
  const validos=(dividendos||[]).filter(d=>d&&/^\d{4}-\d{2}-\d{2}$/.test(String(d.data)));
  if(!validos.length)return [];
  const ultimoFechado=_mesAnterior(_mesKey(hoje));
  const primeiro=validos.map(d=>_mesDe(d.data)).sort()[0];
  const out=[];
  let m=ultimoFechado;
  while(out.length<meses&&m>=primeiro){out.push(m);m=_mesAnterior(m);}
  return out.reverse().map(mes=>{
    const doMes=validos.filter(d=>_mesDe(d.data)===mes);
    const porTipo={};
    for(const d of doMes)porTipo[d.tipo||"Dividendo"]=Math.round(((porTipo[d.tipo||"Dividendo"]||0)+(d.valor||0))*100)/100;
    return {mes,total:Math.round(doMes.reduce((a,d)=>a+(d.valor||0),0)*100)/100,n:doMes.length,porTipo};
  });
}

export function resumoProventos(dividendos,investimentos,{hoje=new Date(),meses=12}={}){
  const validos=(dividendos||[]).filter(d=>d&&/^\d{4}-\d{2}-\d{2}$/.test(String(d.data)));
  const serie=serieProventos(validos,{hoje,meses});
  const mesAtual=_mesKey(hoje);
  const doMes=validos.filter(d=>_mesDe(d.data)===mesAtual);
  const porAtivo={};
  for(const d of doMes){
    const k=String(d.ticker||"—").toUpperCase();
    porAtivo[k]=porAtivo[k]||{ticker:k,total:0,n:0};
    porAtivo[k].total=Math.round((porAtivo[k].total+(d.valor||0))*100)/100;
    porAtivo[k].n++;
  }
  const somaSerie=serie.reduce((a,x)=>a+x.total,0);
  // ⚠️ divisor = meses FECHADOS na janela, nunca 12 fixo. Com 1 provento em
  // agosto e 1 mês fechado, a média é 0,85 — não 0,07.
  const media=serie.length?Math.round(somaSerie/serie.length*100)/100:null;
  // Ativo encerrado ENTRA aqui: você recebeu o dinheiro, e a série é registro
  // de caixa histórico. Ele só fica de fora do yield (ver yieldCarteira).
  const idsEncerrados=new Set((investimentos||[]).filter(i=>i&&i.encerrado).map(i=>i.id));
  const deEncerrados=Math.round(validos.filter(d=>{const m=casaProvento(d,investimentos);return m&&idsEncerrados.has(m.id);})
    .reduce((a,d)=>a+(d.valor||0),0)*100)/100;
  return {
    serie,
    mesCorrente:{mes:mesAtual,total:Math.round(doMes.reduce((a,d)=>a+(d.valor||0),0)*100)/100,
                 n:doMes.length,porAtivo:Object.values(porAtivo).sort((a,b)=>b.total-a.total),incompleto:true},
    media,mesesFechados:serie.length,
    // com 1-2 meses fechados a média não indica tendência — a tela DEVE dizer
    tendenciaConfiavel:serie.length>=3,
    totalJanela:Math.round(somaSerie*100)/100,
    totalGeral:Math.round(validos.reduce((a,d)=>a+(d.valor||0),0)*100)/100,
    deEncerrados,
    irRetidoTotal:Math.round(validos.reduce((a,d)=>a+(Number.isFinite(d.irRetido)?d.irRetido:0),0)*100)/100,
  };
}

// Backfill do vínculo provento→ativo. Registros anteriores ao Bloco 4 não têm
// `investimentoId` e casam só por ticker, o que quebra com ticker reaproveitado
// ou duas posições do mesmo papel. Puro e idempotente: rodar duas vezes não
// muda nada, e se nada mudar devolve o MESMO array (identidade preservada),
// para o chamador poder pular a gravação.
export function backfillVinculoProvento(dividendos,investimentos){
  const orig=dividendos||[];
  let n=0;
  const out=orig.map(d=>{
    if(!d||d.investimentoId)return d;
    const m=casaProvento(d,investimentos);
    if(!m)return d;
    n++;return {...d,investimentoId:m.id};
  });
  return {dividendos:n?out:orig,n};
}

// Meses inteiros entre a entrada do ativo e hoje. Usa aritmética de calendário,
// não divisão por 30,44 — "2 meses e meio" não é o que interessa, e sim se já
// houve 12 ciclos.
export function mesesEmCarteira(inv,hoje=new Date()){
  const d=String(inv?.data||"");
  if(!/^\d{4}-\d{2}-\d{2}$/.test(d))return null;
  const [y,m,dd]=d.split("-").map(Number);
  let n=(hoje.getFullYear()-y)*12+(hoje.getMonth()+1-m);
  if(hoje.getDate()<dd)n--;
  return Math.max(0,n);
}

// Yield on cost de UM ativo. NUNCA anualiza abaixo de 12 meses: multiplicar 2
// meses por 6 multiplica o ruído junto, e um único pagamento trimestral dentro
// da janela projetaria como se fosse mensal. Abaixo de 12 meses mostra o
// acumulado REAL com a janela declarada no próprio rótulo.
export function yieldOnCost(inv,dividendos,investimentos,{hoje=new Date()}={}){
  const custo=posicaoRV(inv).custo;
  const meses=mesesEmCarteira(inv,hoje);
  const doze=meses!=null&&meses>=12;
  const todos=proventosDoAtivo(inv,dividendos,investimentos).itens;
  const itens=doze
    ?todos.filter(d=>{const lim=new Date(hoje);lim.setFullYear(lim.getFullYear()-1);return String(d.data)>=_ymdC(lim);})
    :todos;
  const acumulado=Math.round(itens.reduce((a,d)=>a+(d.valor||0),0)*100)/100;
  return {
    acumulado,custo,meses,
    pct:custo>0?Math.round(acumulado/custo*100*100)/100:null,
    janela:doze?"12 meses":(meses==null?"janela desconhecida":`${meses} ${meses===1?"mês":"meses"}`),
    desde:doze?null:(inv?.data||null),
    anualizado:doze,          // false = o número é acumulado, não taxa anual
    semProvento:acumulado===0,
  };
}

// Yield da carteira. Denominador = só posições VIVAS de renda variável: yield
// on cost é propriedade de algo que você TEM. O que veio de posição encerrada
// aparece à parte, para o dinheiro não sumir do relatório.
export function yieldCarteira(investimentos,dividendos,{hoje=new Date()}={}){
  const vivos=soAtivos(investimentos).filter(i=>!isRFAtivo(i));
  const custo=Math.round(vivos.reduce((a,i)=>a+posicaoRV(i).custo,0)*100)/100;
  const linhas=vivos.map(i=>({inv:i,ticker:i.ticker||i.descricao||i.tipo,...yieldOnCost(i,dividendos,investimentos,{hoje})}))
    .sort((a,b)=>b.acumulado-a.acumulado);
  const acumulado=Math.round(linhas.reduce((a,l)=>a+l.acumulado,0)*100)/100;
  const datas=vivos.map(i=>i.data).filter(d=>/^\d{4}-\d{2}-\d{2}$/.test(String(d))).sort();
  const novos=linhas.filter(l=>l.meses!=null&&l.meses<12);
  return {
    custo,acumulado,linhas,
    pct:custo>0?Math.round(acumulado/custo*100*100)/100:null,
    primeiraEntrada:datas[0]||null,ultimaEntrada:datas[datas.length-1]||null,
    // ⚠️ SUBESTIMADO enquanto houver ativo com menos de 12 meses: ele já está
    // no denominador com o custo cheio, mas ainda não teve ciclo de pagamento
    // completo no numerador. Ler "0,1%" como "rende mal" seria erro de leitura,
    // e a tela precisa dizer isso — não é rodapé opcional.
    subestimado:novos.length>0,
    ativosNovos:novos.length,ativosTotal:linhas.length,
    ativosSemProvento:linhas.filter(l=>l.semProvento).length,
  };
}

// ── Estado impossível no cadastro de investimento ───────────────────────────
// `tipo` é escolhido num select e NADA cruza essa escolha com os campos
// preenchidos. Uma ação cadastrada como "Renda Fixa" tem o valor projetado por
// CDI e nunca busca cotação; um CDB cadastrado como "Ações" tenta cotar um
// ticker que não existe. Falha silenciosa nos dois sentidos.
//
// A regra é função pura de propósito: validação é exatamente o tipo de coisa
// que vira condição inline duplicada — o problema que o isRFAtivo já teve.
// Devolve null quando está tudo bem, ou {campo, mensagem} dizendo O QUE está
// errado E O QUE fazer. "Inválido" sozinho não ajuda ninguém.
export function validaInvestimento(inv){
  if(!inv||typeof inv!=="object")return null;
  const tipo=inv.tipo||"";
  const ehRF=TIPOS_RF.includes(tipo);
  const temTicker=!!String(inv.ticker||"").trim();
  const pm=Number.parseFloat(inv.precoMedio);
  const temPM=Number.isFinite(pm)&&pm>0;
  if(ehRF&&(temTicker||temPM)){
    const o=[temTicker&&"ticker",temPM&&"preço médio"].filter(Boolean).join(" e ");
    return {campo:"tipo",
      mensagem:`${tipo} não tem ${o}. Se isto é uma ação, FII ou ETF, mude o tipo para Ações, FII ou ETF. Se é renda fixa mesmo, apague o ${o}.`};
  }
  // O inverso: RV precisa de ticker OU de PM para ser cotável/calculável.
  // "Outros" e "Cripto" ficam de fora — são justamente o cesto de ativo sem
  // ticker negociável (ouro guardado, participação em negócio, carteira fria).
  if(!ehRF&&tipo&&!["Outros","Cripto"].includes(tipo)&&!temTicker&&!temPM){
    return {campo:"ticker",
      mensagem:`${tipo} precisa de ticker ou de preço médio para o app conseguir acompanhar o valor. Preencha um dos dois, ou mude o tipo para "Outros" se for um ativo que você controla só pelo valor total.`};
  }
  return null;
}

// Corretagem paga para MONTAR a posição: o campo do cadastro inicial mais a de
// cada aporte. A corretagem de VENDA fica de fora de propósito — ela não é
// custo da posição que você ainda tem, é custo da venda, e entra no resultado
// realizado (Bloco C). Somar as duas aqui inflaria a base de quem só comprou.
export function corretagemDeCompra(inv){
  const inicial=Number.isFinite(inv?.corretagemCompra)?inv.corretagemCompra:0;
  const aportes=(inv?.aportes||[]).reduce((a,x)=>a+(Number.isFinite(x?.corretagem)?x.corretagem:0),0);
  return Math.round((inicial+aportes)*100)/100;
}
export function posicaoRV(inv){
  const qtd=inv?.quantidade||0,pm=inv?.precoMedio||0;
  const custo=qtd*pm>0?qtd*pm:valorAplicado(inv);   // último || do padrão, fechado
  const atual=inv?.valorAtual!=null?inv.valorAtual:custo;
  const lucro=atual-custo;
  // ⚠️ DUAS bases, de propósito — e nunca somar uma na outra:
  //  · `custo`          = quantidade × PM. É a base de EXIBIÇÃO, a mesma que a
  //                       corretora mostra, porque o PM é média de execução e
  //                       não embute corretagem.
  //  · `custoComCustos` = custo + corretagem de compra. É a base de CÁLCULO DE
  //                       GANHO (apuração), onde a corretagem faz parte do que
  //                       você desembolsou para ter o ativo.
  // O card continua usando `custo`; quem for apurar ganho usa `custoComCustos`.
  const corretagens=corretagemDeCompra(inv);
  const custoComCustos=custo+corretagens;
  const lucroLiquido=atual-custoComCustos;
  return {
    custo:Math.round(custo*100)/100,
    custoComCustos:Math.round(custoComCustos*100)/100,
    corretagens,
    atual:Math.round(atual*100)/100,
    lucro:Math.round(lucro*100)/100,
    lucroLiquido:Math.round(lucroLiquido*100)/100,
    pct:custo>0?lucro/custo*100:0,
    pctLiquido:custoComCustos>0?lucroLiquido/custoComCustos*100:0,
  };
}

// ── Splitwise: despesas recorrentes ──────────────────────────────────────────
// Datas de ocorrência de uma recorrência, do início até hoje (inclusive).
// semanal = a cada 7 dias · quinzenal = a cada 14 · mensal = mesmo dia (com
// clamp de fim de mês: dia 31 vira 28/29/30 quando o mês não tem 31).
export function ocorrenciasSWAte(inicio,freq,hojeStr,maxIter=600){
  const out=[];
  if(!inicio||!hojeStr||inicio>hojeStr)return out;
  const [iy,im,id]=inicio.split("-").map(Number);
  if(freq==="mensal"){
    for(let k=0;k<maxIter;k++){
      const d=_clampDia(iy,im-1+k,id);
      const s=_ymdC(d);
      if(s>hojeStr)break;
      out.push(s);
    }
  }else{
    const passo=freq==="quinzenal"?14:7;
    let cur=inicio;
    for(let k=0;k<maxIter;k++){
      if(cur>hojeStr)break;
      out.push(cur);
      cur=addDias(cur,passo);
    }
  }
  return out;
}
// Quais ocorrências ainda NÃO viraram despesa (chave: recorrenciaId|data).
// É o que impede lançamento duplicado quando duas pessoas abrem o app.
export function pendentesRecorrenciaSW(rec,hojeStr,jaLancadas){
  if(!rec||!rec.id||rec.pausada)return [];
  const feitas=jaLancadas instanceof Set?jaLancadas:new Set(jaLancadas||[]);
  return ocorrenciasSWAte(rec.inicio,rec.frequencia||"mensal",hojeStr)
    .filter(d=>!feitas.has(`${rec.id}|${d}`));
}

// ── Recorrências pessoais: o que falta lançar até hoje ───────────────────────
// Substitui proximoLancamentoRec (28/12/2026), que só olhava o período ATUAL e
// lançava no máximo UMA ocorrência por abertura. Consequências reais: ficar um
// mês sem abrir o app perdia o lançamento para sempre; dia 31 nunca lançava em
// mês de 30 dias; semanal não aberta naquela semana sumia.
//
// Só olha para FRENTE do último lançado (`rec.ultimoLanc`, ou a data mais
// recente existente): buraco antigo pode ser algo que o usuário apagou.
// `transacoes` serve também para não repetir o que ele já lançou à mão.
export function pendentesRecorrencia(rec,transacoes,hojeStr){
  if(!rec||!rec.id||rec.pausada||!(rec.valor>0))return [];
  const freq=rec.frequencia||"mensal",txs=(transacoes||[]).filter(t=>t&&t.data);
  const minhas=txs.filter(t=>t.recorrenciaId===rec.id).map(t=>t.data).sort();
  const ultimo=[rec.ultimoLanc,minhas[minhas.length-1]].filter(Boolean).sort().pop()||null;
  const [hy,hm,hd]=hojeStr.split("-").map(Number);
  let datas;
  if(rec.inicio)datas=ocorrenciasSWAte(rec.inicio,freq,hojeStr);
  else if(freq==="mensal"){
    const [y,m]=(ultimo||hojeStr).split("-").map(Number);
    datas=ocorrenciasSWAte(_ymdC(_clampDia(y,m-1,rec.dia||1)),"mensal",hojeStr);
    // _clampDia no 1º mês encurtaria o dia 31 para sempre: refaz mês a mês
    datas=datas.map(d=>{const [a,b]=d.split("-").map(Number);return _ymdC(_clampDia(a,b-1,rec.dia||1));}).filter(d=>d<=hojeStr);
  }else{
    const alvo=rec.diaSemana!=null?+rec.diaSemana:1,dow=new Date(hy,hm-1,hd).getDay();
    const desta=addDias(hojeStr,alvo-dow);          // o dia-alvo na semana de hoje (dom–sáb)
    if(!ultimo)datas=desta<=hojeStr?[desta]:[];
    else{
      const [y,m,d]=ultimo.split("-").map(Number);
      // reancora no dia da semana escolhido, na semana do último lançamento
      datas=ocorrenciasSWAte(addDias(ultimo,alvo-new Date(y,m-1,d).getDay()),freq,hojeStr);
    }
  }
  // Nunca lançada: não inventa passado. Um financiamento com 1ª parcela em 2023
  // cadastrado hoje começa no mês em que foi CADASTRADO, não gera 36 lançamentos.
  if(!ultimo){const piso=(rec.criadaEm||hojeStr).slice(0,7)+"-01";datas=datas.filter(d=>d>=piso);}
  const perto=(a,b,n)=>Math.abs(_diaN(a)-_diaN(b))<=n;
  const folga=freq==="semanal"?3:6;                 // data editada à mão ainda conta como a mesma ocorrência
  const usadas=new Set();
  return datas.filter(d=>{
    if(ultimo&&d<=ultimo)return false;
    if(freq==="mensal"?minhas.some(x=>mesDe(x)===mesDe(d)):minhas.some(x=>perto(x,d,folga)))return false;
    const manual=txs.find(t=>!t.recorrenciaId&&!usadas.has(t)&&t.tipo===rec.tipo&&Math.round(t.valor*100)===Math.round(rec.valor*100)
      &&(!t.bancoId||!rec.bancoId||t.bancoId===rec.bancoId)&&perto(t.data,d,3));
    if(manual){usadas.add(manual);return false;}
    return true;
  });
}
// Divide os vencidos entre "entra sozinho" e "pede confirmação".
// `desde` = dia em que o automático foi ligado (null = desligado).
export function separarRecorrentes(pend,desde){
  if(!desde)return {recAutos:[],recLista:pend};
  const k=x=>x.pid+"|"+x.t.recorrenciaId,presas=new Set(pend.filter(x=>x.t.data<desde).map(k));
  return {recAutos:pend.filter(x=>!presas.has(k(x))),recLista:pend.filter(x=>presas.has(k(x)))};
}
const _diaN=s=>{const [a,m,d]=s.split("-").map(Number);return Date.UTC(a,m-1,d)/864e5;};

// ── Relatório mensal ─────────────────────────────────────────────────────────
// Fecha o mês: recebido/gasto, maiores gastos, renda fixa (rendimento do mês
// por CÁLCULO — determinístico, sem snapshot) e ações (variação do mês via
// snapshots de fim de mês, descontando aportes e somando vendas do período).
export function relatorioMensal({mesKey,transacoes=[],investimentos=[],snapIni=null,snapFim=null}){
  const txs=(transacoes||[]).filter(t=>t&&t.data&&t.data.startsWith(mesKey));
  const {receitas,despesas}=totaisTransacoes(txs);
  const gastos=txs.filter(t=>t.tipo==="despesa"&&!CAT_INTERNAS.includes(t.categoria));
  const porCat={};
  for(const t of gastos){const c=t.categoria||"Outros";porCat[c]=(porCat[c]||0)+(t.valor||0);}
  const todasCategorias=Object.entries(porCat).map(([categoria,total])=>({categoria,total,pct:despesas>0?total/despesas*100:0})).sort((a,b)=>b.total-a.total);
  const topCategorias=todasCategorias.slice(0,5);
  // Fixos (lançados por recorrência) vs variáveis — a parte do gasto que você controla
  const fixos=gastos.filter(t=>t.recorrenciaId).reduce((a,t)=>a+(t.valor||0),0);
  const variaveis=despesas-fixos;
  const poupancaPct=receitas>0?(receitas-despesas)/receitas*100:null;
  const topLancamentos=[...gastos].sort((a,b)=>(b.valor||0)-(a.valor||0)).slice(0,5).map(t=>({descricao:t.descricao,valor:t.valor,data:t.data,categoria:t.categoria}));
  const [y,m]=mesKey.split("-").map(Number);
  const fimD=new Date(y,m,0), iniD=new Date(y,m-1,0);   // último dia do mês / do anterior
  const fimStr=_ymdC(fimD);
  const rf=soAtivos(investimentos).filter(i=>isRFAtivo(i)&&i.data&&i.data<=fimStr).map(i=>{
    const vFim=calcValorAtualRF(i,fimD), vIni=calcValorAtualRF(i,iniD);
    const investido=valorAplicado(i);
    return {descricao:i.descricao||i.ticker||"Renda fixa",rendMes:vFim-vIni,acumulado:vFim-investido,valorFim:vFim};
  });
  const rfTotalMes=rf.reduce((a,x)=>a+x.rendMes,0);
  const temBaseAcoes=Array.isArray(snapIni)&&Array.isArray(snapFim);
  const acoes=[];
  if(temBaseAcoes){
    for(const f of snapFim){
      if(!f||!f.id||!(f.quantidade>0))continue;
      const ini=snapIni.find(x=>x&&x.id===f.id);
      const inv=(investimentos||[]).find(x=>x&&x.id===f.id);
      const aportesMes=(inv?.aportes||[]).filter(a=>a&&a.data&&a.data.startsWith(mesKey)).reduce((s,a)=>s+(a.quantidade||0)*(a.preco||0),0);
      // ⚠️ BRUTO de propósito (quantidade × preço), NÃO `v.resultado`.
      // Este termo fecha a identidade do VALOR DE MERCADO da posição:
      //     valorFim − base − aportes + vendas
      // Ele mede o CAIXA que saiu da posição, não o lucro. Quando você vende,
      // o valor de mercado some da carteira e reaparece como dinheiro — é o
      // valor cheio que sai, independentemente de ter dado lucro ou prejuízo.
      // `v.resultado` é lucro (já descontou custo de aquisição e, desde
      // 13/08/2026, a corretagem) e NÃO fecha esta conta.
      // Trocar por líquido aqui quebra a identidade em silêncio: o total do
      // período passa a não bater com a variação real da carteira, e o erro é
      // exatamente o custo de aquisição do que foi vendido.
      const vendasMes=(inv?.vendas||[]).filter(v=>v&&v.data&&v.data.startsWith(mesKey)).reduce((s,v)=>s+(v.quantidade||0)*(v.preco||0),0);
      const nome=f.ticker||f.descricao||"ativo";
      const vFimSnap=Number.isFinite(f.valorAtual)?f.valorAtual:0;
      if(!ini){acoes.push({nome,valorFim:vFimSnap,ganho:null,novo:true});continue;}
      const vIniSnap=Number.isFinite(ini.valorAtual)?ini.valorAtual:0;
      acoes.push({nome,valorFim:vFimSnap,ganho:vFimSnap-vIniSnap-aportesMes+vendasMes});
    }
    acoes.sort((a,b)=>Math.abs(b.ganho||0)-Math.abs(a.ganho||0));
  }
  const acoesTotalGanho=acoes.reduce((a,x)=>a+(x.ganho||0),0);
  return {receitas,despesas,saldoMes:receitas-despesas,topCategorias,todasCategorias,topLancamentos,fixos,variaveis,poupancaPct,rf,rfTotalMes,acoes,acoesTotalGanho,temBaseAcoes};
}

// Compara dois relatórios mensais (atual vs anterior) — deltas e percentuais.
// pct é null quando não há base de comparação (anterior zero/ausente).
export function compararMeses(atual,anterior){
  const d=(a,b)=>({delta:a-(b||0),pct:(b>0)?((a-b)/b*100):null});
  const antCat={};
  for(const c of (anterior?.todasCategorias||[]))antCat[c.categoria]=c.total;
  return {
    temBase:!!anterior&&((anterior.receitas||0)>0||(anterior.despesas||0)>0),
    receitas:d(atual.receitas,anterior?.receitas),
    despesas:d(atual.despesas,anterior?.despesas),
    saldo:{delta:atual.saldoMes-(anterior?.saldoMes||0),pct:null},
    categorias:Object.fromEntries((atual.todasCategorias||[]).map(c=>[c.categoria,d(c.total,antCat[c.categoria])])),
  };
}

// ── Relatório: curva do gasto acumulado dia a dia ────────────────────────────
// Uma linha por dia do mês com o total gasto até ali (exclui categorias
// internas). Comparada com a do mês anterior, mostra o RITMO do gasto.
export function serieGastoAcumulado(transacoes,mesKey){
  const [y,m]=mesKey.split("-").map(Number);
  const ultimo=new Date(y,m,0).getDate();
  const porDia=new Array(ultimo+1).fill(0);
  for(const t of (transacoes||[])){
    if(!t||t.tipo!=="despesa"||!t.data||!t.data.startsWith(mesKey))continue;
    if(CAT_INTERNAS.includes(t.categoria))continue;
    const d=Math.min(ultimo,Math.max(1,parseInt(t.data.slice(8,10))||1));
    porDia[d]+=(t.valor||0);
  }
  let acc=0;const serie=[];
  for(let d=1;d<=ultimo;d++){acc+=porDia[d];serie.push({dia:d,acumulado:Math.round(acc*100)/100});}
  return serie;
}

// ── Extrato com saldo corrente ───────────────────────────────────────────────
// Igual ao extrato do banco: cada linha mostra o saldo APÓS o lançamento.
// Ordena por data (empate: ordem de criação) e devolve do mais recente para
// o mais antigo. INVARIANTE: o saldo da primeira linha = saldoBancoCalc.
export function extratoComSaldo(banco,transacoes){
  const doBanco=(transacoes||[]).map((t,i)=>({t,i})).filter(x=>x.t&&x.t.bancoId===banco.id);
  doBanco.sort((a,b)=>((a.t.data||"").localeCompare(b.t.data||""))||(a.i-b.i));
  let s=banco.saldoInicial||0;
  const out=doBanco.map(({t})=>{
    s+=t.tipo==="receita"?(t.valor||0):-(t.valor||0);
    return {...t,saldoApos:Math.round(s*100)/100};
  });
  return out.reverse();
}

// ── Rentabilidade da Renda Fixa (dia · mês · ano · desde o início) ───────────
// Usa calcValorAtualRF (determinístico, sem depender de snapshot) para achar
// o valor total da carteira RF em qualquer instante do passado.
// Valor total da carteira RF numa data, e a "fonte" agregada honesta:
// "historico" só se TODOS os ativos tiverem série real cobrindo o período,
// "formula" se NENHUM tiver, "misto" nos demais casos — nunca finge um
// consenso que não existe.
function _valorTotalRF(rf,data,series){
  let valor=0,nHist=0;
  for(const i of (rf||[])){
    if(series){const r=calcValorAtualRFHistorico(i,series,data);valor+=r.valor;if(r.fonte==="historico")nHist++;}
    else valor+=calcValorAtualRF(i,data);
  }
  const fonte=!series?"formula":nHist===0?"formula":nHist===(rf||[]).length?"historico":"misto";
  return {valor,fonte};
}
export function rentabilidadeRF(investimentosRF,hoje=new Date(),series=null){
  const rf=(investimentosRF||[]).filter(Boolean);
  const hj=new Date(hoje.getFullYear(),hoje.getMonth(),hoje.getDate());
  const ontem=new Date(hj);ontem.setDate(ontem.getDate()-1);
  const inicioMes=new Date(hj.getFullYear(),hj.getMonth(),1);
  const inicioAno=new Date(hj.getFullYear(),0,1);
  const {valor:vHoje,fonte}=_valorTotalRF(rf,hj,series);
  const investidoTotal=rf.reduce((a,i)=>a+valorAplicado(i),0);
  const calc=(base)=>{const {valor:v}=_valorTotalRF(rf,base,series);return {valor:vHoje-v,pct:v>0?(vHoje-v)/v*100:null};};
  return {
    valorTotal:Math.round(vHoje*100)/100,
    fonte, // "historico" | "formula" | "misto"
    dia:calc(ontem),
    mes:calc(inicioMes),
    ano:calc(inicioAno),
    desdeInicio:{valor:vHoje-investidoTotal,pct:investidoTotal>0?(vHoje-investidoTotal)/investidoTotal*100:null},
  };
}
// Curva diária de rentabilidade (%) entre duas datas — para o gráfico "no mês/no ano".
// pct de cada dia é relativo ao valor do PRIMEIRO dia da série (a "baseline").
export function serieRentabilidadeRF(investimentosRF,inicio,fim,series=null){
  const rf=(investimentosRF||[]).filter(Boolean);
  const ini=new Date(inicio.getFullYear(),inicio.getMonth(),inicio.getDate());
  const fimD=new Date(fim.getFullYear(),fim.getMonth(),fim.getDate());
  const base=_valorTotalRF(rf,ini,series).valor;
  const out=[];
  for(let d=new Date(ini);d<=fimD;d.setDate(d.getDate()+1)){
    const {valor:v}=_valorTotalRF(rf,d,series);
    out.push({data:_ymdC(d),valor:Math.round(v*100)/100,pct:base>0?Math.round((v-base)/base*100*10000)/10000:0});
  }
  return out;
}

// ── Composição da carteira de ações (para o donut) ───────────────────────────
// % de cada ativo sobre o total investido em renda variável (não-RF).
export function composicaoAcoes(investimentos){
  // alocação é da carteira ATUAL: encerrado fora (o filtro de valor>0.005 abaixo
  // já excluiria, mas depender disso é depender de zeragem — ver estaEncerrado)
  const acoes=soAtivos(investimentos).filter(i=>!isRFAtivo(i));
  const itens=acoes.map(i=>({ticker:i.ticker||i.descricao||"Ativo",valor:valorMercado(i)}))
    .filter(x=>x.valor>0.005);
  const total=itens.reduce((a,x)=>a+x.valor,0);
  return itens.map(x=>({...x,pct:total>0?x.valor/total*100:0})).sort((a,b)=>b.valor-a.valor);
}

// ── Rentabilidade da Renda Variável (ações) ──────────────────────────────────
// Diferente da RF, ações não têm fórmula — o valor depende do preço de
// mercado. "Desde o início" é sempre calculável (não depende de snapshot):
// ganho não realizado das posições atuais + ganho realizado das vendas
// registradas nelas. "No mês"/"No ano" comparam a foto mensal mais próxima
// do início do período contra os valores ATUAIS (ao vivo), descontando
// aportes e somando vendas do período — igual ao relatório mensal.
// LIMITE HONESTO: não existe granularidade diária (sem "1 dia"/"1 ano" tick-a-tick).
//
// ⚠️ AQUI NÃO SE FILTRA `encerrado` — de propósito. Até 11/08/2026 a venda
// total APAGAVA o ativo e o ganho realizado dele sumia desta conta (o limite
// que este comentário admitia). Agora o encerrado fica, com valores zerados:
// entra com 0 em valorAtual e custo, e contribui com o `resultado` das vendas.
// Filtrar aqui reintroduziria a perda. Coberto por teste.
export function rentabilidadeAcoesDesdeInicio(investimentos){
  const acoes=(investimentos||[]).filter(i=>!isRFAtivo(i));   // encerrados INCLUSOS
  // ⚠️ Encerrado contribui SÓ com o realizado — nunca com valor nem com custo.
  // Não basta ele estar zerado: a cadeia `valorAtual||valorInvestido||valor`
  // pula todo campo 0 (falsy) e pousa em qualquer resto podre. Achado na
  // verificação em tela de 11/08/2026: um `valor:9999` esquecido virou
  // "rentabilidade R$ 11.299,00". Mesma mecânica do CXSE3, terceira aparição.
  // CONSUMIDOR 1 migrado (11/08/2026): o custo vem de posicaoRV (qtd×PM), não
  // mais do campo gravado. Era a MESMA leitura podre do bug do CXSE3 de
  // 23/07 — o card foi corrigido lá, este consumidor não. Medido nos dados
  // reais: valorInvestido 1.780,92 contra qtd×PM 2.518,60, R$ 737,68 de custo
  // fantasma inflando o ganho.
  const vAtual=i=>estaEncerrado(i)?0:valorMercado(i);
  const vCusto=i=>estaEncerrado(i)?0:posicaoRV(i).custo;
  const valorAtual=acoes.reduce((a,i)=>a+vAtual(i),0);
  const custo=acoes.reduce((a,i)=>a+vCusto(i),0);
  const realizado=acoes.reduce((a,i)=>a+(i.vendas||[]).reduce((s,v)=>s+(v.resultado||0),0),0);
  const valor=Math.round((valorAtual-custo+realizado)*100)/100;
  return {valor,pct:custo>0?Math.round((valorAtual-custo)/custo*100*10000)/10000:null,valorAtual:Math.round(valorAtual*100)/100};
}
// Ganho entre uma foto (snapIni) e os valores atuais ao vivo — testável isolado.
export function ganhoAcoesEntreSnapshots(investimentos,snapIni,iniStr,fimStr){
  if(!Array.isArray(snapIni)||!snapIni.length)return {temBase:false,valor:0,pct:null};
  let ganho=0,baseTotal=0;
  // ⚠️ encerrados INCLUSOS de propósito: o ativo estava no snapshot inicial e
  // foi vendido no período. Incluindo-o a conta fecha (0 − base − aportes +
  // vendas); excluindo-o, some a base E o resultado, e o mês ignora a venda.
  const vivos=(investimentos||[]).filter(i=>!isRFAtivo(i));
  for(const f of vivos){
    const ini=snapIni.find(x=>x&&x.id===f.id);
    if(!ini)continue; // ativo novo no período — sem base, não entra na conta
    const valorFim=valorMercado(f);   // já devolve 0 para encerrado
    // ⚠️ DEFEITO CONHECIDO E ABERTO (diagnóstico completo em 13/08/2026).
    // Esta linha assume que a foto-base foi tirada em `iniStr`. Ela NÃO foi:
    // a base é o snapshot de um MÊS, gravado num dia arbitrário desse mês, e
    // em "No ano" pode ser meses DEPOIS de iniStr. Todo aporte entre iniStr e
    // a data real da foto é subtraído de uma base que já o contém.
    // Caso real (US, export 10/08): aporte de SPCX em 20/06 de 1.377,48
    // descontado de uma base de julho que valia 1.011,26 — subtrair mais do
    // que a base inteira é o que produz o impossível −111,31% no ano.
    // O conserto é usar a data REAL da foto (`h.em`, gravado desde 11/08) como
    // início da janela — Bloco E.
    const aportesPeriodo=(f.aportes||[]).filter(a=>a&&a.data&&a.data>=iniStr&&a.data<=fimStr).reduce((s,a)=>s+(a.quantidade||0)*(a.preco||0),0);
    // ⚠️ BRUTO de propósito — mesma razão do relatorioMensal: este termo
    // fecha `valorFim − base − aportes + vendas` do VALOR DE MERCADO, medindo
    // caixa que saiu da posição, não lucro. `v.resultado` (líquido, com custo
    // de aquisição e corretagem descontados) não fecha esta identidade.
    // Se um dia isto for para líquido, tem de ser junto com uma mudança na
    // definição do que a função devolve — não como "correção" isolada.
    const vendasPeriodo=(f.vendas||[]).filter(v=>v&&v.data&&v.data>=iniStr&&v.data<=fimStr).reduce((s,v)=>s+(v.quantidade||0)*(v.preco||0),0);
    const base=Number.isFinite(ini.valorAtual)?ini.valorAtual:0;
    ganho+=valorFim-base-aportesPeriodo+vendasPeriodo;
    baseTotal+=base;
  }
  return {temBase:true,valor:Math.round(ganho*100)/100,pct:baseTotal>0?Math.round(ganho/baseTotal*100*10000)/10000:null};
}
// Monta o pacote completo (mês corrente + ano corrente), escolhendo a foto
// mais próxima do início de cada período dentro do historico salvo.
// Uma foto só serve de base se REALMENTE tiver ativos. Snapshots gravados
// antes de 10/07/2026 não têm o campo `ativos` (ele foi acrescentado naquele
// dia), então trazem `investimentos: 995.85` e nenhuma linha por ativo — não
// são "carteira vazia", são recorte incompleto. Pegar a foto mais antiga do
// ano sem checar isso fazia "No ano" morrer em silêncio em AU e US, mesmo
// havendo julho e agosto perfeitamente utilizáveis logo depois.
const _fotoUtil=h=>!!(h&&Array.isArray(h.ativos)&&h.ativos.length>0);
export function rentabilidadeAcoes(investimentos,historico,hoje=new Date()){
  const hist=(historico||[]).filter(_fotoUtil);
  const mesKeyAtual=`${hoje.getFullYear()}-${String(hoje.getMonth()+1).padStart(2,"0")}`;
  const [ay,am]=mesKeyAtual.split("-").map(Number);
  const mesAnteriorKey=`${am===1?ay-1:ay}-${String(am===1?12:am-1).padStart(2,"0")}`;
  const doMes=hist.find(h=>h.mes===mesAnteriorKey);
  // base do ano = foto mais antiga DO ANO CORRENTE com ativos (antes, qualquer
  // foto anterior ao mês atual servia — inclusive de outro ano)
  const doAno=[...hist].filter(h=>h.mes>=`${ay}-01`&&h.mes<mesKeyAtual).sort((a,b)=>a.mes.localeCompare(b.mes))[0];
  const fimStr=_ymdC(hoje);
  // Janela de aportes — Bloco E (15/08/2026).
  //
  // Com `em` (foto gravada a partir de 11/08/2026): usa a data REAL da foto.
  // Sem `em`: estima o FIM DO MÊS da foto, não o dia 1. Motivo: o snapshot de
  // um mês é regravado a cada abertura do app durante aquele mês, então o que
  // ficou guardado é a última abertura — tipicamente perto do fim. O dia 1 era
  // a pior escolha possível: subtraía TODOS os aportes da janela de uma base
  // que já os continha, e em "No ano" isso podia ser meio ano de aportes. Foi
  // o que produziu o impossível −111,31% do US (aporte de 20/06 descontado de
  // uma base de julho que valia menos que ele).
  //
  // O erro residual troca de sinal e de tamanho: o dia 1 SUBESTIMA o ganho sem
  // limite; o fim do mês pode SUPERESTIMAR, só pelos aportes feitos entre a
  // última abertura e o fim do mês — normalmente nenhum. `janelaExata` continua
  // false para a tela avisar que é estimativa, e a data estimada NÃO é exibida
  // como se fosse conhecida.
  const fimDoMes=mes=>{const [y,m]=String(mes).split("-").map(Number);return _ymdC(new Date(y,m,0));};
  const janela=(h,fallback)=>h?.em||(h?.mes?fimDoMes(h.mes):fallback);
  return {
    desdeInicio:rentabilidadeAcoesDesdeInicio(investimentos),
    mes:{...ganhoAcoesEntreSnapshots(investimentos,doMes?.ativos,janela(doMes,`${mesAnteriorKey}-01`),fimStr),
         desde:janela(doMes,`${mesAnteriorKey}-01`),janelaExata:!!doMes?.em},
    ano:{...ganhoAcoesEntreSnapshots(investimentos,doAno?.ativos,janela(doAno,`${ay}-01-01`),fimStr),
         desde:janela(doAno,`${ay}-01-01`),janelaExata:!!doAno?.em},
  };
}

// ── Renda fixa com série histórica REAL (BCB) ────────────────────────────────
// Em vez de uma taxa única fixa aplicada a todo o período (calcValorAtualRF),
// usa a taxa REAL de cada dia/mês publicada pelo Banco Central. Sempre que a
// série não cobrir o período (sem internet, ativo mais antigo que os dados
// buscados, etc.), cai de volta para calcValorAtualRF — nunca finge precisão
// que não tem.

// Composição diária (CDI/Selic): "X% do índice" multiplica a TAXA de cada dia por
// pct/100. Até 31/12/2026 elevava o fator à potência pct/100, e o CDB de 2.409 a
// 101,5% dava 2.913,0515 onde o C6 mostra 2.913,04; multiplicando dá 2.913,049. Dias sem registro na série (feriados/fins de
// semana) são pulados — o índice diário só existe em dia útil.
export function compoeFatorDiario(serieDiaria,dataIniStr,dataFimStr,pct=100){
  let fator=1;
  for(const p of (serieDiaria||[])){
    if(!p||!p.data||p.data<dataIniStr||p.data>dataFimStr)continue;
    fator*=1+(p.valor||0)/100*(pct/100);
  }
  return fator;
}

// Composição mensal (IPCA): só meses CHEIOS dentro do período contam — é a
// convenção usual de correção de CDBs/NTN-B IPCA+ (aplica no aniversário mensal).
export function compoeFatorMensal(serieMensal,dataIniStr,dataFimStr){
  let fator=1;
  for(const p of (serieMensal||[])){
    if(!p||!p.data||p.data<dataIniStr||p.data>=dataFimStr)continue;
    fator*=(1+(p.valor||0)/100);
  }
  return fator;
}

// Valor atual usando série histórica real. `series` = {CDI:[{data,valor}],
// IPCA:[{data,valor}]} (datas em "YYYY-MM-DD", valor em % — cru do BCB).
// Devolve {valor, fonte:"historico"|"formula"} — o app SEMPRE sabe e mostra
// qual dos dois está usando, nunca mistura em silêncio.
export function calcValorAtualRFHistorico(inv,series,agora=new Date()){
  const investido=valorAplicado(inv);
  const indice=inv.indice||"CDI";
  if(indice==="Prefixado")return {valor:calcValorAtualRF(inv,agora),fonte:"formula"};
  const dataIni=inv.data,dataFim=_ymdC(agora);
  const serie=series&&series[indice];
  if(!dataIni||!serie||!serie.length||serie[0].data>dataIni){
    return {valor:calcValorAtualRF(inv,agora),fonte:"formula"};
  }
  const anos=Math.max(0,(agora-new Date(dataIni))/(1000*60*60*24*365));
  const pct=parseFloat(inv.pctIndice)||100,taxaAd=parseFloat(inv.taxaRF)||0;
  let fator;
  if(indice==="IPCA"){
    fator=compoeFatorMensalProRata(serie,dataIni,dataFim); // pro-rata do mês de compra — testado com dados reais
    if(inv.rfTipo==="mais")fator*=Math.pow(1+taxaAd/100,anos);
    else fator*=Math.pow(pct/100,1); // "% do IPCA" é raro, mas mantém consistência
  }else{ // CDI / Selic — diário
    fator=inv.rfTipo==="pct"
      ?compoeFatorDiario(serie,dataIni,dataFim,pct)
      :compoeFatorDiario(serie,dataIni,dataFim,100)*Math.pow(1+taxaAd/100,anos);
  }
  return {valor:investido*fator,fonte:"historico"};
}

// ── IPCA-15 como prévia do mês corrente ──────────────────────────────────────
// O IPCA oficial (série 433) só é publicado por volta do dia 10 do mês
// seguinte — enquanto isso, calcValorAtualRFHistorico simplesmente NÃO conta
// o mês corrente (correto, mas subestima o rendimento real, já que o banco
// costuma projetar a correção antes da publicação oficial). O IPCA-15 (série
// 7478, prévia da inflação, publicada no MEIO do próprio mês) preenche essa
// lacuna com dado real do IBGE — nunca inventado.
// Regra: o oficial SEMPRE tem prioridade. A prévia só entra nos meses em que
// o oficial ainda não foi publicado.
// ── Séries do Banco Central buscadas direto pelo navegador (31/12/2026) ──────
// Desde dez/2026 o BCB responde 403 a pedidos vindos da rede da Cloudflare, onde
// roda o Worker. A API é pública e aceita navegador; o Worker ficou só de reserva.
export function urlSerieBCB(codigo,dataMin,hojeStr){
  const br=s=>s.split("-").reverse().join("/");
  // folga no começo: compra em fim de semana ou no meio do mês precisa do ponto anterior
  const ini=codigo===12?addDias(dataMin,-10):dataMin.slice(0,8)+"01";
  return`https://api.bcb.gov.br/dados/serie/bcdata.sgs.${codigo}/dados?formato=json&dataInicial=${br(ini)}&dataFinal=${br(hojeStr)}`;
}
// [{data:"dd/mm/aaaa",valor:"0.05"}] → [{data:"aaaa-mm-dd",valor:0.05}], em ordem. Ponto ruim é descartado.
export function lerSerieBCB(json){
  if(!Array.isArray(json))return[];
  return json.map(p=>{const m=/^(\d{2})\/(\d{2})\/(\d{4})$/.exec(p?.data||""),v=p?.valor===""||p?.valor==null?NaN:Number(p.valor);return m&&Number.isFinite(v)?{data:`${m[3]}-${m[2]}-${m[1]}`,valor:v}:null;})
    .filter(Boolean).sort((a,b)=>a.data.localeCompare(b.data));
}
export function mesclarIPCAcomPrevia(serieOficial,serieIPCA15){
  const oficial=(serieOficial||[]).filter(Boolean);
  const chavesOficiais=new Set(oficial.map(p=>p.data));
  const previaExtra=(serieIPCA15||[]).filter(p=>p&&p.data&&!chavesOficiais.has(p.data));
  return [...oficial,...previaExtra].sort((a,b)=>a.data.localeCompare(b.data));
}

// ── Correção pro-rata do mês de compra (IPCA) ────────────────────────────────
// compoeFatorMensal só conta meses CHEIOS — quem compra no meio do mês fica
// sem NENHUM crédito daquele mês, tratando igual quem comprou no dia 2 e no
// dia 30. Isso é um viés sistemático (subestima sempre). O pro-rata credita a
// fração de dias efetivamente aplicados no mês de compra — mais justo em
// princípio, mesmo sem reproduzir a interpolação exata e proprietária de cada
// banco (que usa projeção geométrica dia a dia, não documentada publicamente).
export function compoeFatorMensalProRata(serieMensal,dataIniStr,dataFimStr){
  const [iy,im,id]=dataIniStr.split("-").map(Number);
  const diasNoMes=new Date(iy,im,0).getDate();
  const diasRestantes=diasNoMes-id+1;
  const chaveMesIni=`${iy}-${String(im).padStart(2,"0")}-01`;
  const entradaMesIni=(serieMensal||[]).find(p=>p&&p.data===chaveMesIni);
  let fator=1;
  if(entradaMesIni){ // aplica sempre — quando diasRestantes=diasNoMes (compra no dia 1), o expoente vira 1 = mês cheio, naturalmente
    fator*=Math.pow(1+entradaMesIni.valor/100,diasRestantes/diasNoMes);
  }
  const proxMesStr=_ymdC(new Date(iy,im,1)); // 1º dia do mês seguinte — meses cheios a partir daqui
  fator*=compoeFatorMensal(serieMensal,proxMesStr,dataFimStr);
  return fator;
}

// ═══════════════════════════════════════════════════════════════════════════
// Análise fundamentalista — eixo PREÇO (Graham) e eixo QUALIDADE (Buy & Hold)
// ═══════════════════════════════════════════════════════════════════════════
// ⚠️ Diferente do resto deste arquivo, errar aqui não produz número feio na
// tela: produz decisão de compra ou venda errada, com dinheiro real. Todo
// teste destas funções confere contra conta feita à mão, nunca contra o que
// o código produziu.

// ── Critério defensivo de Graham ────────────────────────────────────────────
// Graham pedia P/L < 15 E P/VP < 1,5, mas o teste que ele de fato aplicava é o
// PRODUTO: P/L × P/VP < 22,5 (= 15 × 1,5). O produto permite compensação — P/L
// alto com P/VP bem baixo ainda passa. Devolvemos os três para a tela mostrar
// a conta, não só o veredito.
export function grahamDefensivo(pl,pvp){
  const n=v=>(typeof v==="number"&&Number.isFinite(v))?v:null;
  const _pl=n(pl),_pvp=n(pvp);
  const vazio={pl:_pl,pvp:_pvp,pl_ok:null,pvp_ok:null,produto:null,produto_ok:null,aprovado:null};
  if(_pl==null||_pvp==null) return {...vazio,motivo:"P/L ou P/VP ausente"};
  // ⚠️ ARMADILHA: com P/L ou P/VP negativo o PRODUTO fica negativo e passaria
  // no teste "< 22,5" — uma empresa com prejuízo ou patrimônio negativo seria
  // classificada como barata. Múltiplo negativo não é múltiplo baixo.
  if(_pl<=0) return {...vazio,pl_ok:false,pvp_ok:_pvp<1.5,aprovado:false,motivo:"P/L não positivo (prejuízo) — múltiplo inaplicável"};
  if(_pvp<=0) return {...vazio,pl_ok:_pl<15,pvp_ok:false,aprovado:false,motivo:"P/VP não positivo (patrimônio negativo) — múltiplo inaplicável"};
  const produto=_pl*_pvp;
  return {
    pl:_pl,pvp:_pvp,
    pl_ok:_pl<15,pvp_ok:_pvp<1.5,
    produto:Math.round(produto*100)/100,
    produto_ok:produto<22.5,
    aprovado:produto<22.5,   // o veredito é o PRODUTO, como Graham usava
    motivo:null,
  };
}

// ── Número de Graham ────────────────────────────────────────────────────────
//   número = √(22,5 × LPA × VPA)   ·   margem = (número − preço) / preço
// A margem é positiva quando o papel está ABAIXO do valor intrínseco estimado.
export function numeroGraham(lpa,vpa,preco){
  const n=v=>(typeof v==="number"&&Number.isFinite(v))?v:null;
  const _lpa=n(lpa),_vpa=n(vpa),_preco=n(preco);
  const na=m=>({numero:null,margem_seguranca_pct:null,aplicavel:false,motivo:m});
  if(_lpa==null||_vpa==null) return na("LPA ou VPA ausente");
  // ⚠️ Graham foi desenhado para empresa LUCRATIVA. Com LPA ou VPA negativo o
  // radicando fica negativo, a raiz não existe nos reais e Math.sqrt devolve
  // NaN — que vazaria para a tela como "NaN". A fórmula é INAPLICÁVEL nesse
  // caso, o que é diferente de dizer que a ação está "cara".
  if(_lpa<=0) return na("empresa sem lucro (LPA ≤ 0) — fórmula inaplicável");
  if(_vpa<=0) return na("patrimônio líquido negativo (VPA ≤ 0) — fórmula inaplicável");
  const numero=Math.sqrt(22.5*_lpa*_vpa);
  // margem calculada com o número SEM arredondar, senão o erro de 2 casas
  // se propaga para o percentual
  const margem=(_preco!=null&&_preco>0)?((numero-_preco)/_preco*100):null;
  return {
    numero:Math.round(numero*100)/100,
    margem_seguranca_pct:margem==null?null:Math.round(margem*10)/10,
    aplicavel:true,motivo:null,
  };
}

// ── Preço-teto de Bazin ─────────────────────────────────────────────────────
//   teto = provento médio anual / DY desejado   (padrão do método: 6%)
// A média é sobre os 5 anos FECHADOS — o ano corrente está pela metade e
// derrubaria a média.
// ⚠️ Ano SEM provento entra na média como ZERO, não é descartado. A tabela do
// Fundamentus omite o ano sem pagamento, e dividir só pelos anos presentes
// inflaria o teto de uma empresa que deixou de pagar — exatamente o erro que
// o método de Bazin não perdoa. Dividir por 5 é a leitura correta e a
// conservadora.
export function precoTetoBazin(proventoPorAno,pagouTodoAno,dyAlvo=0.06,anoAtual=new Date().getFullYear()){
  const mapa=new Map();
  for(const p of (proventoPorAno||[])) if(p&&Number.isFinite(p.valor)) mapa.set(Number(p.ano),p.valor);
  const janela=Array.from({length:5},(_,i)=>anoAtual-5+i);   // 5 anos fechados
  const presentes=janela.map(a=>mapa.get(a)).filter(v=>Number.isFinite(v)&&v>0);
  const rotulo=`${janela[0]}-${janela[4]}`;
  if(!presentes.length||!(dyAlvo>0)) {
    return {teto:null,media_provento:null,anos_com_provento:0,janela:rotulo,historico_com_buraco:true,
            motivo:presentes.length?"DY alvo inválido":"sem provento nos 5 anos fechados"};
  }
  const media=presentes.reduce((s,v)=>s+v,0)/janela.length;   // divide por 5, não por presentes.length
  const buraco=(pagouTodoAno===false)||presentes.length<janela.length;
  return {
    teto:Math.round((media/dyAlvo)*100)/100,
    media_provento:Math.round(media*10000)/10000,
    anos_com_provento:presentes.length,
    janela:rotulo,
    // Bazin pressupõe pagamento consistente: com buraco, o teto sai mas a tela
    // precisa avisar que a série não sustenta a premissa do método.
    historico_com_buraco:buraco,
    motivo:null,
  };
}

// ── CAGR do lucro ───────────────────────────────────────────────────────────
// A fonte (Yahoo incomeStatementHistory) entrega 4 anos, então são 3 períodos.
// Rotular como "4 anos", nunca como 5 — mesma honestidade do "sem prejuízo".
export function cagrLucro(lucroAnual){
  const s=(lucroAnual||[]).filter(x=>x&&Number.isFinite(x.ano)&&Number.isFinite(x.valor)).sort((a,b)=>a.ano-b.ano);
  if(s.length<2) return null;
  const ini=s[0].valor,fim=s[s.length-1].valor;
  // Partir de prejuízo (ou chegar nele) torna a taxa percentual indefinida —
  // null, nunca Infinity nem NaN.
  if(ini<=0||fim<=0) return null;
  return Math.round((Math.pow(fim/ini,1/(s.length-1))-1)*1000)/10;
}

// ── Checklist Buy and Hold — 8 critérios ────────────────────────────────────
// São 8, não 10. Dois ficaram de fora por FALTA DE DADO CONFIÁVEL, decisão
// tomada e registrada no CLAUDE.md:
//   · "lucro nos últimos 20 trimestres" — a fonte entrega 4 trimestres
//   · "payout sustentável" — exigiria nº de ações histórico; com desdobramento
//     na janela o número sai distorcido, e número aproximado que informa
//     decisão de compra é pior que critério ausente
export const CHECKLIST_PADRAO={
  criterios:{
    anos_bolsa:true, sem_prejuizo:true, provento_crescente:true, roe:true,
    divida:true, cresc_receita:true, cresc_lucro:true, liquidez:true,
  },
  corte_liquidez:1000000,   // R$/dia. Investidor10 usa ~R$11M; 1M é mais
                            // realista para posição pessoal. Configurável.
};

// Formata número para pt-BR nos textos de detalhe. O app inteiro usa vírgula
// decimal; sem isto o checklist mostraria "5.3 anos" ao lado de "430.210.000".
const _n=(v,dec=1)=>v==null?"":Number(v).toLocaleString("pt-BR",{minimumFractionDigits:dec,maximumFractionDigits:dec});

export function checklistBuyAndHold(dados,config){
  const d=dados||{};
  const cfg={...CHECKLIST_PADRAO,...(config||{})};
  const lig={...CHECKLIST_PADRAO.criterios,...((config||{}).criterios||{})};
  const num=v=>(typeof v==="number"&&Number.isFinite(v))?v:null;

  const cagrL=cagrLucro(d.lucro_anual);
  const anosBolsa=num(d.anos_bolsa);
  const roe=num(d.roe);
  const divPat=num(d.div_liq_patrim);
  const cresRec=num(d.cres_rec_5a);
  const vol=num(d.vol_med_2m);
  const cagrProv=num(d.cagr_provento_5a);
  const anosOk=num(d.anos_sem_prejuizo), anosAval=num(d.lucro_anos_avaliados);

  // passou: true | false | null (null = sem dado, não dá para afirmar)
  const defs=[
    {id:"anos_bolsa",nome:"Mais de 5 anos de Bolsa",
     passou:anosBolsa==null?null:anosBolsa>5,
     valor:anosBolsa,
     // ⚠️ quando anos_bolsa_minimo é true o número é um PISO, não a idade real
     // (o Yahoo tem piso em 2000-02-01). A tela deve dizer "mais de X anos".
     detalhe:anosBolsa==null?"sem dado":(d.anos_bolsa_minimo?`mais de ${_n(anosBolsa)} anos (piso da fonte)`:`${_n(anosBolsa)} anos`),
     e_minimo:!!d.anos_bolsa_minimo},

    {id:"sem_prejuizo",nome:"Sem prejuízo (4 anos)",   // NÃO é "nunca deu prejuízo"
     passou:(anosOk==null||anosAval==null||anosAval===0)?null:anosOk===anosAval,
     valor:anosOk,
     detalhe:(anosOk==null||anosAval==null)?"sem dado":`${anosOk} de ${anosAval} anos com lucro`},

    // ⚠️ ARMADILHA DO PROVENTO: a tabela anual do Fundamentus OMITE o ano sem
    // pagamento em vez de trazer zero, então uma empresa que pulou um ano ainda
    // produz CAGR positivo. Exigir os DOIS é o que impede exibir "dividendos
    // crescentes" para quem falhou em pagar.
    {id:"provento_crescente",nome:"Provento crescente (5 anos)",
     passou:(cagrProv==null||d.pagou_todo_ano_5a==null)?null:(cagrProv>0&&d.pagou_todo_ano_5a===true),
     valor:cagrProv,
     detalhe:cagrProv==null?"sem dado":`${_n(cagrProv)}%/ano${d.pagou_todo_ano_5a===false?" — mas deixou de pagar em algum ano":""}`},

    {id:"roe",nome:"ROE acima de 10%",
     passou:roe==null?null:roe>10, valor:roe,
     detalhe:roe==null?"sem dado":`${_n(roe)}%`},

    {id:"divida",nome:"Dívida menor que patrimônio",
     passou:divPat==null?null:divPat<1, valor:divPat,
     detalhe:divPat==null?"sem dado":`dív. líq./patrim. = ${_n(divPat,2)}`},

    {id:"cresc_receita",nome:"Receita crescente (5 anos)",
     passou:cresRec==null?null:cresRec>0, valor:cresRec,
     detalhe:cresRec==null?"sem dado":`${_n(cresRec)}%/ano`},

    {id:"cresc_lucro",nome:"Lucro crescente (4 anos)",   // 4, limite da fonte
     passou:cagrL==null?null:cagrL>0, valor:cagrL,
     detalhe:cagrL==null?"sem dado":`${_n(cagrL)}%/ano`},

    {id:"liquidez",nome:"Liquidez diária",
     passou:vol==null?null:vol>=cfg.corte_liquidez, valor:vol,
     detalhe:vol==null?"sem dado":`${Math.round(vol).toLocaleString("pt-BR")}/dia (corte ${Math.round(cfg.corte_liquidez).toLocaleString("pt-BR")})`},
  ];

  const criterios=defs.map(c=>({...c,ligado:lig[c.id]!==false}));
  const ativos=criterios.filter(c=>c.ligado);
  return {
    criterios,
    aprovados:ativos.filter(c=>c.passou===true).length,
    avaliados:ativos.length,                              // desligar tira do denominador
    sem_dado:ativos.filter(c=>c.passou===null).length,    // ligado mas sem dado
    corte_liquidez:cfg.corte_liquidez,
  };
}

// ═══════════════════════════════════════════════════════════════════════════
// FII — triagem (fundos imobiliários)
// ═══════════════════════════════════════════════════════════════════════════
// ⚠️ NÃO reaproveitar Graham, Bazin nem o checklist Buy and Hold aqui. FII é
// outro regime: FFO no lugar de lucro, VP/Cota no lugar de VPA, distribuição
// obrigatória por lei (95% do lucro semestral) no lugar de política de
// dividendos, e "ROE > 10%" não tem equivalente. Aplicar as réguas de ação a
// FII produz número plausível e ERRADO — a mesma falha que tirou o DY de IA
// da watchlist.

// ── Tipo do fundo ───────────────────────────────────────────────────────────
// O campo "Segmento" do Fundamentus é inservível: classifica MXRF11 (fundo de
// papel/CRI) como "Logística", e joga 56% do universo em "Multicategoria"/
// "Outros". Derivar de Qtd de imóveis é confiável e verificável.
// ⚠️ Limite honesto: sem imóveis NÃO distingue fundo de papel de FoF — os dois
// caem em "papel". A tabela não tem como separar, então o rótulo é o que dá
// para sustentar, não o que seria ideal.
export function tipoFii(qtdImoveis){
  if(qtdImoveis==null||!Number.isFinite(qtdImoveis))return null;
  return qtdImoveis>0?"tijolo":"papel";
}

// ── Guarda do zero-filler (4ª vez nesta base) ───────────────────────────────
// Vacância e Cap Rate só existem como conceito para quem TEM imóvel. Na tabela
// geral, 412 dos 560 fundos trazem vacância 0,00% — a maioria por não ter
// imóvel nenhum. Um filtro "vacância < 5%" aprovaria esses 412 como se fossem
// exemplares. Zero de fundo de papel não é excelência, é ausência de conceito.
// Fundo de tijolo COM 0% é real (totalmente locado, ex.: TRXF11 com 97 imóveis)
// e por isso o corte é pela contagem de imóveis, nunca pelo valor lido.
export function metricasImovel(qtdImoveis,vacancia,capRate){
  const temImovel=Number.isFinite(qtdImoveis)&&qtdImoveis>0;
  return {
    vacancia: temImovel?(Number.isFinite(vacancia)?vacancia:null):null,
    cap_rate: temImovel?(Number.isFinite(capRate)?capRate:null):null,
    aplicavel: temImovel,
  };
}

// ── DY de 12 meses, calculado do histórico ──────────────────────────────────
// ⚠️ NUNCA usar o campo "Div. Yield" pronto do Fundamentus: ele não é
// reproduzível. Para MXRF11 os próprios dados deles dão três respostas —
// soma dos 12 rendimentos ÷ preço = 12,40%, Dividendo/cota ÷ preço = 12,19%,
// e o campo exibido diz 13,30%. Ferramenta de decisão não pode exibir número
// que não se consegue refazer.
//
// Janela de 12 meses ENCERRADA no último pagamento (trailing 12m), não "os 12
// pagamentos mais recentes": fundo que pulou meses somaria menos, que é o
// correto — pegar os 12 últimos alcançaria 14 meses atrás e inflaria o DY,
// o mesmo erro que a média de Bazin evita ao dividir sempre por 5.
// historico: [{data:"YYYY-MM-DD", valor:number}]
export function dyFii12m(historico,preco){
  const h=(historico||[]).filter(p=>p&&typeof p.data==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(p.data)&&Number.isFinite(p.valor))
    .sort((a,b)=>a.data.localeCompare(b.data));
  const vazio={dy_pct:null,soma_12m:null,meses_pagos:0,pagou_todos_12m:false,janela:null,motivo:"sem histórico"};
  if(!h.length)return vazio;
  // Aritmética de MÊS, não de data: 12 pagamentos mensais vão do mês M-11 ao M,
  // então comparar datas exatas rejeitaria um histórico completo por um dia.
  const mnum=d=>{const[y,m]=d.split("-").map(Number);return y*12+(m-1);};
  const fimM=mnum(h[h.length-1].data), iniM=fimM-11;
  // Histórico que não alcança 12 meses: null, NUNCA um DY parcial anualizado —
  // fundo com 6 meses de vida somaria meio ano e pareceria render metade.
  if(fimM-mnum(h[0].data)+1<12)return {...vazio,motivo:"histórico menor que 12 meses"};
  const janela=h.filter(p=>{const m=mnum(p.data);return m>=iniM&&m<=fimM;});
  const soma=janela.reduce((s,p)=>s+p.valor,0);
  const meses=new Set(janela.map(p=>p.data.slice(0,7))).size;
  const rot=m=>`${Math.floor(m/12)}-${String(m%12+1).padStart(2,"0")}`;
  return {
    dy_pct:(Number.isFinite(preco)&&preco>0)?Math.round((soma/preco*100)*100)/100:null,
    soma_12m:Math.round(soma*10000)/10000,
    meses_pagos:meses,
    pagou_todos_12m:meses===12,   // o critério que mais separa FII bom de armadilha
    janela:`${rot(iniM)} → ${rot(fimM)}`,
    motivo:null,
  };
}

// ── Tendência da distribuição ───────────────────────────────────────────────
// Compara a soma dos últimos 12 meses com os 12 anteriores. Com 10 anos de
// histórico dá para ver se o rendimento cresce, estagna ou encolhe.
export function tendenciaFii(historico){
  const h=(historico||[]).filter(p=>p&&/^\d{4}-\d{2}-\d{2}$/.test(p.data||"")&&Number.isFinite(p.valor))
    .sort((a,b)=>a.data.localeCompare(b.data));
  if(h.length<4)return null;
  const mnum=d=>{const[y,m]=d.split("-").map(Number);return y*12+(m-1);};
  const fimM=mnum(h[h.length-1].data);
  if(fimM-mnum(h[0].data)+1<24)return null;   // sem 24 meses não há o que comparar
  const soma=(de,ate)=>h.filter(p=>{const m=mnum(p.data);return m>=de&&m<=ate;}).reduce((s,p)=>s+p.valor,0);
  const a1=soma(fimM-11,fimM), a2=soma(fimM-23,fimM-12);
  if(!(a2>0)||!(a1>0))return null;            // sem base de comparação: null, não 0
  return Math.round(((a1/a2-1)*100)*10)/10;
}

// ── Configuração da triagem ─────────────────────────────────────────────────
export const FII_PADRAO={
  criterios:{pvp:true,dy:true,liquidez:true,consistencia:true,vacancia:true},
  pvp_max:1.05,          // abaixo de 1,00 é o clássico, mas corta bons com ágio pequeno
  dy_min_tijolo:8,       // %
  dy_min_papel:10,       // papel exige mais porque carrega risco de crédito —
                         // régua única faria tijolo parecer sempre pior
  liquidez_min:500000,   // R$/dia. FII é menos líquido que ação (o padrão de
                         // ações é 1M); configurável.
  vacancia_max:10,       // % — só se aplica a tijolo
};

// ── Filtro composto ─────────────────────────────────────────────────────────
// `f` é o fundo já normalizado: {papel,cotacao,pvp,liquidez,qtd_imoveis,
//  vacancia,cap_rate,dy_pct,pagou_todos_12m}
// passou: true | false | null (null = sem dado, NÃO conta como reprovado)
export function filtraFii(f,config){
  const cfg={...FII_PADRAO,...(config||{})};
  const lig={...FII_PADRAO.criterios,...((config||{}).criterios||{})};
  const n=v=>Number.isFinite(v)?v:null;
  const tipo=tipoFii(n(f?.qtd_imoveis));
  const im=metricasImovel(n(f?.qtd_imoveis),n(f?.vacancia),n(f?.cap_rate));
  const pvp=n(f?.pvp), liq=n(f?.liquidez), dy=n(f?.dy_pct);
  const dyMin=tipo==="papel"?cfg.dy_min_papel:cfg.dy_min_tijolo;

  const defs=[
    {id:"pvp",nome:`P/VP até ${cfg.pvp_max}`,passou:pvp==null?null:pvp<=cfg.pvp_max,valor:pvp},
    {id:"dy",nome:`DY 12m ≥ ${dyMin}% (${tipo||"?"})`,passou:dy==null?null:dy>=dyMin,valor:dy},
    {id:"liquidez",nome:"Liquidez diária",passou:liq==null?null:liq>=cfg.liquidez_min,valor:liq},
    {id:"consistencia",nome:"Pagou nos 12 meses",passou:f?.pagou_todos_12m==null?null:!!f.pagou_todos_12m,valor:f?.meses_pagos??null},
    // vacância só entra para quem tem imóvel; para papel é null (não avaliado),
    // nunca "aprovado por ter 0%"
    {id:"vacancia",nome:"Vacância",passou:!im.aplicavel?null:(im.vacancia==null?null:im.vacancia<=cfg.vacancia_max),valor:im.vacancia},
  ];
  const criterios=defs.map(c=>({...c,ligado:lig[c.id]!==false}));
  const ativos=criterios.filter(c=>c.ligado);
  return {
    ...f, tipo, vacancia:im.vacancia, cap_rate:im.cap_rate,
    criterios,
    aprovados:ativos.filter(c=>c.passou===true).length,
    avaliados:ativos.length,
    sem_dado:ativos.filter(c=>c.passou===null).length,
    // aprovado = nenhum critério ligado REPROVOU (sem dado não reprova)
    aprovado:ativos.every(c=>c.passou!==false),
  };
}

// ── Série mensal de rendimentos de FII ──────────────────────────────────────
// Monta um eixo de meses CONTÍNUO. Isso é o ponto: a fonte OMITE o mês sem
// pagamento (mesma armadilha do provento de ação, onde o ano sem pagamento
// some da tabela). Se o gráfico plotasse só os pontos existentes, um fundo que
// parou de pagar em março apareceria com a linha ligando fevereiro a abril —
// interpolando por cima do buraco, que é justamente o sinal que importa.
// Aqui o mês vazio vira uma entrada explícita com valor null.
//
// ⚠️ Mês com DOIS pagamentos existe (MXRF11 em jun/2019 e out/2025: 113
// lançamentos para 111 meses). Somamos os do mesmo mês e devolvemos
// `lancamentos` para a tela sinalizar — não dá para distinguir distribuição
// extra de linha duplicada na fonte, então o honesto é somar e avisar.
export function serieRendimentosFii(historico,{meses=36,ate=null}={}){
  const h=(historico||[]).filter(p=>p&&/^\d{4}-\d{2}/.test(p.data||"")&&Number.isFinite(p.valor));
  if(!h.length)return [];
  const mnum=mk=>{const[y,m]=mk.split("-").map(Number);return y*12+(m-1);};
  const rot=n=>`${Math.floor(n/12)}-${String(n%12+1).padStart(2,"0")}`;
  const porMes=new Map();
  for(const p of h){
    const mk=p.data.slice(0,7), a=porMes.get(mk)||{soma:0,n:0};
    a.soma+=p.valor; a.n++; porMes.set(mk,a);
  }
  const fimM=ate?mnum(ate.slice(0,7)):Math.max(...[...porMes.keys()].map(mnum));
  const iniM=fimM-(meses-1);
  const out=[];
  for(let m=iniM;m<=fimM;m++){
    const mk=rot(m), a=porMes.get(mk);
    out.push({
      mes:mk,
      valor:a?Math.round(a.soma*100000)/100000:null,   // null = não pagou, NÃO zero
      lancamentos:a?a.n:0,
      vazio:!a,
      multiplo:!!a&&a.n>1,                              // sinaliza mês com 2+ lançamentos
    });
  }
  return out;
}

// Resumo da série, para a tela dizer o que a curva mostra sem o usuário
// precisar interpretar sozinho.
export function resumoRendimentosFii(serie){
  const arr=(serie||[]).filter(Boolean);
  const s=arr.filter(p=>!p.vazio&&Number.isFinite(p.valor));
  // ⚠️ Buraco no MEIO da série é pagamento falhado. Buraco no FIM é quase
  // sempre atraso da fonte (o Fundamentus publica o mês com semanas de
  // defasagem). Contar os dois juntos faria TODO fundo aparecer com "2 meses
  // sem distribuição" — alarme falso em cima de dado que informa compra.
  const ultimoPago=arr.map(p=>!p.vazio).lastIndexOf(true);
  const mesesDesdeUltimo=ultimoPago<0?arr.length:(arr.length-1-ultimoPago);
  const vazios=ultimoPago<0?0:arr.slice(0,ultimoPago).filter(p=>p.vazio).length;
  if(s.length<2)return {media:null,min:null,max:null,meses_sem_pagamento:vazios,meses_desde_ultimo:mesesDesdeUltimo,variacao_pct:null,tendencia:null};
  const vals=s.map(p=>p.valor);
  const media=vals.reduce((a,b)=>a+b,0)/vals.length;
  // compara a média da 1ª metade com a da 2ª — mostra tendência sem prometer
  // precisão de regressão
  const meio=Math.floor(s.length/2);
  const m1=s.slice(0,meio).reduce((a,p)=>a+p.valor,0)/meio;
  const m2=s.slice(meio).reduce((a,p)=>a+p.valor,0)/(s.length-meio);
  const varPct=m1>0?Math.round(((m2/m1-1)*100)*10)/10:null;
  return {
    media:Math.round(media*100000)/100000,
    min:Math.min(...vals), max:Math.max(...vals),
    meses_sem_pagamento:vazios,        // só os do MEIO da série
    meses_desde_ultimo:mesesDesdeUltimo, // atraso da fonte OU fundo parado
    variacao_pct:varPct,
    tendencia:varPct==null?null:(varPct>5?"alta":varPct<-5?"queda":"estável"),
  };
}

// ── Corte do ruído inicial de séries longas (P/VP) ──────────────────────────
// A série de P/VP do MXRF11 vai de 0,807 a 9,269 — o topo é dos primeiros
// meses, quando o patrimônio era minúsculo e qualquer oscilação virava
// múltiplo absurdo. Plotar com essa escala produz uma reta rente ao zero com
// um pico ilegível: o gráfico existe e não comunica nada.
// Corta os primeiros `descartarMeses` e devolve a faixa da janela EXIBIDA,
// para a tela poder dizer se 0,88 é desconto ou é onde o fundo sempre andou.
export function serieRecortada(serie,{descartarMeses=24,maxPontos=180}={}){
  const s=(serie||[]).filter(p=>p&&Number.isFinite(p.valor)&&/^\d{4}-\d{2}/.test(p.mes||p.data||""));
  if(!s.length)return {pontos:[],min:null,max:null,atual:null,descartados:0};
  const key=p=>(p.mes||p.data).slice(0,7);
  const mnum=mk=>{const[y,m]=mk.split("-").map(Number);return y*12+(m-1);};
  const iniM=mnum(key(s[0]))+descartarMeses;
  let pontos=s.filter(p=>mnum(key(p))>=iniM);
  // Se o corte deixaria pouco ponto, NÃO volta para a série inteira — isso
  // traria o ruído de volta, que é o que o corte existe para tirar. Fica com
  // os 12 mais recentes: gráfico curto e legível vence gráfico longo ilegível.
  if(pontos.length<12)pontos=s.slice(-Math.min(12,s.length));
  if(pontos.length>maxPontos){               // afina para não pesar na tela
    const passo=Math.ceil(pontos.length/maxPontos);
    pontos=pontos.filter((_,i)=>i%passo===0||i===pontos.length-1);
  }
  const vals=pontos.map(p=>p.valor);
  return {
    pontos,
    min:Math.round(Math.min(...vals)*1000)/1000,
    max:Math.round(Math.max(...vals)*1000)/1000,
    atual:pontos[pontos.length-1].valor,
    descartados:s.length-pontos.length,
  };
}

// ── Cobertura da distribuição pelo FFO ──────────────────────────────────────
// A pergunta que importa em FII: a distribuição cabe no resultado operacional?
// FFO abaixo do distribuído significa pagar com venda de ativo ou caixa
// acumulado — sustentável por um tempo, não para sempre.
//
// ⚠️ Por que NÃO "FFO por cota": exigiria o nº de cotas de CADA trimestre. Só
// temos o de hoje, e FII faz emissão com frequência — o MXRF11 saiu de R$ 253
// milhões para R$ 4,3 bilhões de patrimônio. Dividir o FFO de 2017 pelas cotas
// de 2026 produziria uma curva de "crescimento" que é só diluição. Como a fonte
// dá FFO e distribuição na MESMA unidade (R$ absolutos, mesmos períodos), a
// comparação sai exata sem cotas nenhuma.
//
// ⚠️ FFO NEGATIVO existe (MXRF11 em 2017-03: −323.638). Não vira zero nem
// valor absoluto: fica negativo, e a cobertura fica negativa.
// janela padrão de 12 trimestres (3 anos): 38 linhas é ilegível, 4 é curto
// demais para ver padrão. A média agregada é SEMPRE calculada sobre a MESMA
// janela exibida — nunca sobre um recorte diferente do que está na tela.
export function coberturaFfoFii(ffo,dividendo,{janela=12}={}){
  const dm=new Map((dividendo||[]).filter(p=>p&&p.mes).map(p=>[p.mes,p.valor]));
  const base=(ffo||[]).filter(p=>p&&p.mes&&Number.isFinite(p.valor)).slice(-janela);
  const linhas=base.map(p=>{
    const d=dm.get(p.mes);
    // ⚠️ Zero-filler, 5ª vez neste projeto: trimestre sem distribuição confiável
    // vira null (a tela mostra "—"), NUNCA 0,00 — mas conta como zero no
    // agregado, porque não distribuir É informação, não ausência dela.
    const temD=Number.isFinite(d)&&d>0;
    const neg=p.valor<0;
    return {
      mes:p.mes, ffo:p.valor, distribuido:temD?d:null,
      // Cobertura = FFO ÷ distribuído. NÃO o inverso: <100% precisa significar
      // "pagou mais do que ganhou" para casar com vermelho. Com dist/FFO, um
      // fundo que distribui além do resultado daria >100% e sairia verde.
      // FFO negativo: percentual não tem sentido — "n/a", não um número torto.
      cobertura_pct:(neg||!temD)?null:Math.round((p.valor/d*100)*10)/10,
      sem_distribuicao:!temD,
      ffo_negativo:neg,
    };
  });
  const somaFfo=linhas.reduce((a,l)=>a+l.ffo,0);
  const somaDist=linhas.reduce((a,l)=>a+(l.distribuido||0),0);   // ausente = 0
  // Agregado em vez de média de percentuais: média daria peso igual a
  // trimestres de tamanhos diferentes, e a regra antiga descartava em silêncio
  // justamente os trimestres sem distribuição, que são os mais informativos.
  const agregada=somaDist>0?Math.round((somaFfo/somaDist*100)*10)/10:null;
  return {
    linhas:[...linhas].reverse(),          // mais recente primeiro, para a tabela
    janela:linhas.length,                  // quantidade REAL, para o rótulo não mentir
    soma_ffo:somaFfo, soma_distribuido:somaDist,
    cobertura_agregada_pct:agregada,
    trimestres_descobertos:linhas.filter(l=>l.cobertura_pct!=null&&l.cobertura_pct<100).length,
    trimestres_sem_distribuicao:linhas.filter(l=>l.sem_distribuicao).length,
    tem_ffo_negativo:linhas.some(l=>l.ffo_negativo),
    alerta:agregada==null?null:(agregada<100?"distribuindo acima do resultado":null),
  };
}

// ── Super (aposentadoria australiana) ────────────────────────────────────────
// O saldo muda sem lançamento (rendimento, imposto de 15%, taxas, seguro), então
// não dá para tratar como banco. O usuário digita o SALDO que o site mostra e,
// se quiser, o que entrou e saiu; o app calcula o rendimento.
// Fica em `perfil.supers`, FORA de `bancos`, para nunca entrar em "Saldo Bancos",
// extrato ou seletor de conta.
// Campo ausente é `null`, nunca zero: sem contribuição informada não há como
// separar rendimento de depósito, e o app diz isso em vez de chutar.
const _ct=v=>Math.round(v*100),_num=v=>v!=null&&Number.isFinite(v);
const _atualizacoes=s=>[...((s&&s.atualizacoes)||[])].filter(a=>a&&a.data&&_num(a.saldo)).sort((a,b)=>a.data.localeCompare(b.data));
export function saldoSuper(s){const l=_atualizacoes(s);return l.length?l[l.length-1].saldo:0;}
export function totalSuper(lista){return (lista||[]).reduce((a,s)=>a+_ct(saldoSuper(s)),0)/100;}
// Um período por atualização, a partir da 2ª.
//  contrib = valor cheio que entrou · descontos = imposto + taxas + seguro
//  rendInformado = o que o site mostra (opcional; vence o cálculo)
export function periodosSuper(s){
  const l=_atualizacoes(s);
  return l.slice(1).map((a,i)=>{
    const ant=l[i],delta=_ct(a.saldo)-_ct(ant.saldo),c=_num(a.contrib)?_ct(a.contrib):null,d=_num(a.descontos)?_ct(a.descontos):null;
    const informado=_num(a.rendInformado);
    const rend=informado?_ct(a.rendInformado):c!=null?delta-c+(d!=null?d:0):null;
    const falta=informado&&c!=null?delta-(c+rend-(d!=null?d:0)):null;
    // % sobre o saldo médio: o depósito do meio do período rendeu só parte dele
    const base=rend!=null?_ct(ant.saldo)+(delta-rend)/2:0;
    return {id:a.id,de:ant.data,ate:a.data,saldo:a.saldo,delta:delta/100,contrib:c!=null?c/100:null,descontos:d!=null?d/100:null,
      rend:rend!=null?rend/100:null,fonte:informado?"informado":rend!=null?"calculado":null,
      falta:falta!=null&&falta!==0?falta/100:null,pct:rend!=null&&base>0?rend/base*100:null};
  });
}
export function resumoSuper(s){
  const p=periodosSuper(s),com=p.filter(x=>x.rend!=null),soma=k=>p.reduce((a,x)=>a+(x[k]!=null?_ct(x[k]):0),0)/100;
  return {saldo:saldoSuper(s),periodos:p,semRend:p.length-com.length,desde:com.length?com[0].de:null,
    rend:com.length?soma("rend"):null,contrib:p.some(x=>x.contrib!=null)?soma("contrib"):null,descontos:p.some(x=>x.descontos!=null)?soma("descontos"):null,
    semDescontos:com.some(x=>x.fonte==="calculado"&&x.descontos==null),
    pct:com.length&&com.every(x=>x.pct!=null)?(com.reduce((a,x)=>a*(1+x.pct/100),1)-1)*100:null};
}
// Banco → Super. Os lançamentos e recorrências da conta saem das somas (a
// contribuição do empregador não é receita sua), mas ficam em `antigos` para
// dar para desfazer. Nada é jogado fora.
// Incolink (fundo de redundancy): o saldo não rende dentro da conta, então o que
// mudou e não foi saque é contribuição. O dividendo anual cai no BANCO: é uma
// receita comum marcada com `superId`, e os totais saem dela (nada em dobro,
// e apagar o lançamento corrige o total sozinho).
// % do dividendo. O fundo calcula sobre o saldo MÉDIO do ano dele. Ordem: o valor
// informado (`baseDiv`); a média dos saldos registrados nos 12 meses até o
// pagamento (precisa de 2+); o saldo mais perto. `sobre` diz à tela qual foi.
// Sem saldo nenhum: null, não zero.
export function pctDividendo(s,t){
  const r=(base,sobre)=>({pct:t.valor/base*100,base,...sobre});
  if(_num(t.baseDiv)&&t.baseDiv>0)return r(t.baseDiv,{sobre:"informado"});
  const l=_atualizacoes(s).filter(a=>a.saldo>0),umAno=`${+t.data.slice(0,4)-1}${t.data.slice(4)}`;
  const ano=l.filter(a=>a.data>umAno&&a.data<=t.data);
  if(ano.length>1)return r(ano.reduce((x,a)=>x+_ct(a.saldo),0)/ano.length/100,{sobre:"media",n:ano.length});
  const a=l.filter(x=>x.data<=t.data).pop()||l[0];
  return a?r(a.saldo,{sobre:"saldo",em:a.data}):null;
}
// Super: o dividendo fica DENTRO da conta (o saldo do site já vem com ele), então
// é só registro, em `s.creditos`, sem transação. Redundancy: cai no banco, e sai
// das receitas marcadas com `superId`.
export function resumoDividendos(s,transacoes){
  const itens=s.tipo==="incolink"?(transacoes||[]).filter(t=>t&&t.superId===s.id&&t.tipo==="receita"&&t.data):(s.creditos||[]).filter(c=>c&&c.data&&_num(c.valor));
  const lista=itens.map(t=>({id:t.id,data:t.data,valor:t.valor,...(pctDividendo(s,t)||{pct:null})})).sort((a,b)=>b.data.localeCompare(a.data));
  const anos=[...new Set(lista.map(x=>x.data.slice(0,4)))],soma=l=>l.reduce((a,x)=>a+_ct(x.valor),0)/100;
  return {total:soma(lista),lista,porAno:anos.map(ano=>{const l=lista.filter(x=>x.data.startsWith(ano));
    return {ano,valor:soma(l),n:l.length,pct:l.every(x=>x.pct!=null)?l.reduce((a,x)=>a+x.pct,0):null,unico:l.length===1?l[0]:null};})};
}
export function resumoIncolink(s,transacoes){
  const p=periodosSuper(s),soma=f=>p.reduce((a,x)=>a+f(x),0)/100,d=resumoDividendos(s,transacoes);
  const saques=soma(x=>x.descontos!=null?_ct(x.descontos):0),entrou=soma(x=>_ct(x.delta)+(x.descontos!=null?_ct(x.descontos):0));
  return {saldo:saldoSuper(s),desde:p.length?p[0].de:null,entrou:p.length?entrou:null,saques,dividendos:d.total,porAno:d.porAno};
}
export function converterEmSuper(perfil,bancoId,{id,nome,atualizacao,tipo="super"}){
  const p=perfil||{},banco=(p.bancos||[]).find(b=>b.id===bancoId);
  if(!banco)return p;
  const dele=t=>t&&t.bancoId===bancoId;
  return {...p,bancos:p.bancos.filter(b=>b.id!==bancoId),transacoes:(p.transacoes||[]).filter(t=>!dele(t)),recorrencias:(p.recorrencias||[]).filter(r=>!dele(r)),
    supers:[...(p.supers||[]),{id,tipo,nome:nome||banco.nome,atualizacoes:[atualizacao],
      antigos:{banco,transacoes:(p.transacoes||[]).filter(dele),recorrencias:(p.recorrencias||[]).filter(dele)}}]};
}
export function desfazerSuper(perfil,superId){
  const p=perfil||{},s=(p.supers||[]).find(x=>x.id===superId);
  if(!s||!s.antigos)return p;
  const volta=(lista,itens)=>{const ids=new Set((lista||[]).map(x=>x.id));return [...(lista||[]),...(itens||[]).filter(x=>!ids.has(x.id))];};
  return {...p,supers:p.supers.filter(x=>x.id!==superId),bancos:volta(p.bancos,[s.antigos.banco]),transacoes:volta(p.transacoes,s.antigos.transacoes),recorrencias:volta(p.recorrencias,s.antigos.recorrencias)};
}
