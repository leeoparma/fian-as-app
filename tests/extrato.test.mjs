// Fixtures: itens de texto de PDFs FICTÍCIOS (nenhum dado real), no formato do pdf.js
import {test} from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {parseOFX,parseCSV,parsePDF,montarLinhas,limparEstabelecimento,lerValor,lerData,decodificar,conciliar,criarCategorizador,regraCasa,acharRegra,salvarRegra,categorizarItens,textoDeRegra,criarApelidos,casarRecorrencias,sugerirBanco,acharIgual,aplicarImportacao} from "../src/extrato.mjs";
import {pendentesRecorrencia} from "../src/calc.mjs";
const FX=JSON.parse(fs.readFileSync(new URL("./fixtures/extratos.json",import.meta.url)));
const pdf=(n,ordem="dmy")=>parsePDF(FX[n].map(p=>montarLinhas(p.map(([s,x,y,w,h])=>({s,x,y,w,h})))),{ordem,hoje:new Date(2026,11,28)});
const curto=r=>r.txs.map(t=>[t.data,(t.tipo==="receita"?1:-1)*t.valor,t.descricao]);

test("PDF AU: descrição em várias linhas, sem ano, colunas débito/crédito, 2 páginas", ()=>{
  const r=pdf("au1");
  assert.deepEqual(curto(r),[["2026-12-01",-45.2,"Woolworths 1234 Campsie"],["2026-12-03",1850,"Salary Acme Pty Ltd"],["2026-12-03",-310.45,"Mazda Finance"],["2026-12-10",-200,"Carol CommBank App Rent"],["2026-12-26",-20,"Cafe Mero Sydney"]]);
  assert.deepEqual(r.conf,{ok:5,testado:5,total:5});
});
test("PDF AU: data só no 1º do dia e saldo só no último — confere pela soma", ()=>{
  const r=pdf("au2");assert.deepEqual(r.txs.map(t=>t.data),["2026-12-02","2026-12-02","2026-12-02","2026-12-05"]);
  assert.equal(r.txs[2].tipo,"receita");assert.equal(r.conf.ok,4);
});
test("PDF BR: duas datas, tipo e sinal; saldo do dia não vira lançamento", ()=>{
  assert.deepEqual(curto(pdf("br1")),[["2026-12-28",-150,"Joao da Silva"],["2026-12-27",1200,"Maria Souza"],["2026-12-20",-18.9,"Padaria do Ze"]]);
});
test("PDF BR: data como título do grupo; totais não viram lançamento", ()=>{
  assert.deepEqual(curto(pdf("br2")),[["2026-12-02",500,"Ana Lima"],["2026-12-02",-80.4,"Mercado Bom Preco"],["2026-12-02",-50,"Pedro Alves"],["2026-12-10",-99,"Enel Sao Paulo"]]);
});
test("PDF fatura: compra é saída, pagamento é entrada, ano atravessa a virada", ()=>{
  const r=pdf("fatura");assert.equal(r.fatura,true);
  assert.deepEqual(r.txs.map(t=>[t.data,t.tipo]),[["2026-09-10","despesa"],["2026-12-05","receita"],["2026-12-12","despesa"],["2027-01-02","despesa"]]);
});
test("PDF EUA: mm/dd, ordem decrescente, sem sinal — o saldo decide a direção", ()=>{
  const r=pdf("us","mdy");assert.deepEqual(r.txs.map(t=>[t.data,t.tipo]),[["2026-12-22","despesa"],["2026-12-15","receita"],["2026-12-02","despesa"]]);assert.equal(r.conf.ok,3);
});
test("valores: formatos BR, EN, parênteses, DR", ()=>{
  for(const [a,b] of [["1.234,56",1234.56],["-1,234.56",-1234.56],["(50.00)",-50],["12.50 DR",-12.5],["-R$ 10,00",-10],["1.234",1234],["abc",null],["",null]])assert.equal(lerValor(a),b,a);
});
test("datas: PT, EN, sem ano, inválida", ()=>{
  const f=(t,o)=>{const d=lerData(t,o);return d&&[d.a,d.m,d.d];};
  assert.deepEqual(f("01 Dec 2026 X"),[2026,12,1]);assert.deepEqual(f("1 de dez. de 2026"),[2026,12,1]);assert.deepEqual(f("05/12 PADARIA"),[null,12,5]);
  assert.deepEqual(f("12/05/26 X","mdy"),[2026,12,5]);assert.equal(f("31/02/2026"),null);assert.equal(f("PADARIA"),null);assert.equal(f("10 Marketplace"),null);assert.deepEqual(f("10 março 2026"),[2026,3,10]);
});
test("estabelecimento: tira ruído do banco, mantém o nome", ()=>{
  for(const [a,b] of [["COMPRA CARTAO DEBITO 12/12 PADARIA DO ZE SAO PAULO BR","Padaria do Ze Sao Paulo"],["PIX RECEBIDO - MARIA SILVA ***.123.456-**","Maria Silva"],["Transfer To Carol Rent","Carol Rent"],["Saída PIX Pix enviado para JOAO","Joao"],["MP *MERCADINHO","Mercadinho"],["Pagamento recebido","Pagamento recebido"],["DECATHLON","Decathlon"],["PIX","PIX"],["12345678","12345678"]])assert.equal(limparEstabelecimento(a),b);
});
test("OFX: FITID, entidade HTML e valor com vírgula", ()=>{
  const [t]=parseOFX("<OFX><STMTTRN><DTPOSTED>20261212120000<TRNAMT>-45,20<FITID>abc1<NAME>BAR &amp; CIA</STMTTRN>");
  assert.deepEqual([t.data,t.valor,t.tipo,t.fitid,t.descricao],["2026-12-12",45.2,"despesa","abc1","Bar & Cia"]);
});
test("CSV: preâmbulo, colunas débito/crédito, sem cabeçalho, EUA", ()=>{
  const a=parseCSV("Banco X\nConta 123\nDate,Description,Debit,Credit,Balance\n12/12/2026,ALDI,30.10,,100\n13/12/2026,SALARY,,500.00,600");
  assert.deepEqual(a.map(t=>[t.data,t.tipo,t.valor]),[["2026-12-12","despesa",30.1],["2026-12-13","receita",500]]);
  const b=parseCSV('12/12/2026,"-45.20","WOOLWORTHS CAMPSIE","+100.00"');assert.deepEqual([b[0].valor,b[0].tipo,b[0].descricao],[45.2,"despesa","Woolworths Campsie"]);
  assert.equal(parseCSV("Date,Description,Amount\n12/05/2026,X Y,-1.00",{ordem:"mdy"})[0].data,"2026-12-05");
  assert.equal(parseCSV("Data;Lançamento;Valor\n05/12/2026;PADARIA;-1.234,50")[0].valor,1234.5);
});
test("acentos: UTF-8 e latin1", ()=>{
  assert.equal(decodificar(new TextEncoder().encode("Açaí")),"Açaí");assert.equal(decodificar(Uint8Array.from([65,0xe7,97,0xed])),"Açaí");
});
const c=(data,valor,x={})=>({data,valor,tipo:"despesa",descricao:"X",...x}),e=(id,data,valor,x={})=>({id,data,valor,tipo:"despesa",descricao:"X",bancoId:"b1",...x});
test("duplicata provável: mesmo valor até 3 dias; 4 dias não", ()=>{
  assert.equal(conciliar([c("2026-12-12",9.9)],[e(1,"2026-12-10",9.9)],"b1")[0].nivel,"provavel");
  assert.equal(conciliar([c("2026-12-12",9.9)],[e(1,"2026-12-08",9.9)],"b1")[0].nivel,null);
});
test("duplicata: café igual em dias seguidos — só o já lançado é marcado", ()=>{
  const r=conciliar([c("2026-12-12",5.5),c("2026-12-11",5.5)],[e(1,"2026-12-11",5.5)],"b1");
  assert.deepEqual(r.map(x=>x.nivel),[null,"certa"]);
});
test("duplicata: reimportar o mesmo OFX reconhece pelo FITID mesmo com valor/data iguais a outro", ()=>{
  const r=conciliar([c("2026-12-12",5,{fitid:"a"}),c("2026-12-12",5,{fitid:"b"})],[e(1,"2026-12-12",5,{fitid:"b"})],"b1");
  assert.deepEqual(r.map(x=>x.nivel),[null,"certa"]);
});
test("duplicata: igual em outra conta é aviso, não bloqueio", ()=>{
  const [r]=conciliar([c("2026-12-12",5)],[e(1,"2026-12-12",5,{bancoId:"b2"})],"b1");assert.equal(r.nivel,"outra");assert.equal(r.dup,false);
});
test("acharIgual ignora o próprio registro e outra conta", ()=>{
  const l=[e(1,"2026-12-12",5)];assert.equal(acharIgual(e(1,"2026-12-12",5),l),null);assert.equal(acharIgual(e(2,"2026-12-12",5),l).id,1);assert.equal(acharIgual(e(2,"2026-12-12",5,{bancoId:"b2"}),l),null);
});
test("categoria: o seu histórico vence a regra; pagamento de despesa não vira Salário", ()=>{
  const f=criarCategorizador([{data:"2026-01-01",tipo:"despesa",descricao:"WOOLWORTHS 999 CAMPSIE NS AUS",categoria:"Casa"}]);
  assert.equal(f({tipo:"despesa",descricao:"Woolworths 1234 Campsie"}),"Casa");assert.equal(f({tipo:"despesa",descricao:"Aldi"}),"Alimentação");assert.equal(f({tipo:"despesa",descricao:"Pagamento salario"}),null);
});
test("banco: só sugere quando um único nome bate", ()=>{
  const b=[{id:1,nome:"C6 Bank"},{id:2,nome:"Nubank"}];
  assert.equal(sugerirBanco("Extrato C6 conta",b),1);assert.equal(sugerirBanco("nada",b),"");assert.equal(sugerirBanco("C6 e Nubank",b),"");assert.equal(sugerirBanco("nada",[b[0]]),1);
});

// ── Transferências na importação ─────────────────────────────────────────────
const mundo=(tx=[],br=[])=>({au:{bancos:[{id:"b1",nome:"CBA"},{id:"b2",nome:"NAB"},{id:"cc",nome:"Visa",tipo:"cartão"}],transacoes:tx},br:{bancos:[{id:"c6",nome:"C6"}],transacoes:br,investimentos:[1]}});
const imp=(all,itens,b="b1")=>{let n=0;return aplicarImportacao(all,"au",b,itens,{uid:()=>"n"+(++n),rotulos:{au:"Austrália",br:"Brasil"}});};
const saldo=(all,p,b)=>Math.round(all[p].transacoes.filter(t=>t.bancoId===b).reduce((a,t)=>a+(t.tipo==="receita"?1:-1)*t.valor,0)*100)/100;
test("transferência entre bancos: cria as duas pontas, fora de gasto e receita", ()=>{
  const r=imp(mundo(),[c("2026-12-10",200,{mov:{alvo:"b:b2"}})]);
  assert.equal(saldo(r.all,"au","b1"),-200);assert.equal(saldo(r.all,"au","b2"),200);
  assert.ok(r.all.au.transacoes.every(t=>t.categoria==="Transferência"&&t.transfId));
});
test("transferência: extrato da outra conta importado DEPOIS é reconhecido como repetido", ()=>{
  const r=imp(mundo(),[c("2026-12-10",200,{mov:{alvo:"b:b2"}})]);
  assert.equal(conciliar([{data:"2026-12-11",valor:200,tipo:"receita",descricao:"X"}],r.all.au.transacoes,"b2")[0].nivel,"provavel");
});
test("transferência: outra ponta importada ANTES é ligada, não duplicada", ()=>{
  const r=imp(mundo([e("z","2026-12-11",200,{tipo:"receita",bancoId:"b2",categoria:"Outros"})]),[c("2026-12-10",200,{mov:{alvo:"b:b2"}})]);
  assert.equal(r.ligadas,1);assert.equal(saldo(r.all,"au","b2"),200);assert.equal(r.all.au.transacoes.find(t=>t.id==="z").categoria,"Transferência");
});
test("transferência: dois envios iguais ligam em duas pontas diferentes", ()=>{
  const r=imp(mundo([e("z","2026-12-10",50,{tipo:"receita",bancoId:"b2"})]),[c("2026-12-10",50,{mov:{alvo:"b:b2"}}),c("2026-12-10",50,{mov:{alvo:"b:b2"}})]);
  assert.deepEqual([r.ligadas,r.pontas],[1,1]);assert.equal(saldo(r.all,"au","b2"),100);
});
test("para conta do tipo cartão vira Pagamento de fatura nas duas pontas", ()=>{
  const r=imp(mundo(),[c("2026-12-10",300,{mov:{alvo:"b:cc"}})]);assert.ok(r.all.au.transacoes.every(t=>t.categoria==="Pagamento de fatura"));
});
test("outro país: moedas diferentes, taxa sai de dentro do total debitado", ()=>{
  const r=imp(mundo(),[c("2026-12-10",1005.5,{mov:{alvo:"p:br",banco:"c6",valor:"3580,00".replace(",","."),taxa:"5.50"}})]);
  assert.equal(saldo(r.all,"au","b1"),-1005.5);assert.equal(saldo(r.all,"br","c6"),3580);
  assert.deepEqual(r.all.au.transacoes.map(t=>[t.valor,t.categoria]),[[1000,"Transferência"],[5.5,"Câmbio"]]);assert.deepEqual(r.all.br.investimentos,[1]);
  // reimportar: a linha única de 1005,50 casa com envio + taxa
  assert.equal(conciliar([c("2026-12-10",1005.5)],r.all.au.transacoes,"b1")[0].nivel,"certa");
});
test("outro país sem o valor recebido: lança só esta ponta, não inventa", ()=>{
  const m=mundo(),r=imp(m,[c("2026-12-10",1000,{mov:{alvo:"p:br",banco:"c6"}})]);
  assert.equal(r.all.au.transacoes.length,1);assert.equal(r.all.br,m.br);
});
test("recebido de outro país: a ponta de lá é saída", ()=>{
  const r=imp(mundo(),[c("2026-12-10",500,{tipo:"receita",mov:{alvo:"p:br",banco:"c6",valor:"1800"}})]);assert.equal(saldo(r.all,"br","c6"),-1800);
});

// ── apelidos e recorrentes de valor variável ─────────────────────────────────
test("nome e categoria que você deu voltam na próxima importação",()=>{
  const orig="WOOLWORTHS 1234 CAMPSIE AU";
  const tx=[{id:"1",data:"2026-11-02",tipo:"despesa",valor:10,descricao:"Mercado da semana",categoria:"Alimentação",origem:orig}];
  const it={tipo:"despesa",descricao:limparEstabelecimento("WOOLWORTHS 9999 CAMPSIE AU"),descricaoOrig:"WOOLWORTHS 9999 CAMPSIE AU"};
  assert.equal(criarApelidos(tx)(it),"Mercado da semana");
  assert.equal(criarCategorizador(tx)(it),"Alimentação");
  assert.equal(criarApelidos([{...tx[0],descricao:limparEstabelecimento(orig)}])(it),null);
});
test("linha genérica de transferência não ensina nome",()=>{
  const t={id:"1",data:"2026-11-02",tipo:"despesa",valor:10,descricao:"Aluguel",categoria:"Moradia",origem:"Transfer to xx1234 CommBank app"};
  assert.equal(criarApelidos([t])({tipo:"despesa",descricao:"x",descricaoOrig:"Transfer to xx9999 CommBank app"}),null);
});
const luz={id:"R1",tipo:"despesa",descricao:"Energia Origin",valor:100,frequencia:"mensal",dia:15,bancoId:"b1"};
const linha=(data,valor,descricao="Origin Energy")=>({data,valor,tipo:"despesa",descricao,descricaoOrig:descricao,categoria:"Moradia"});
test("recorrente já lançada com outro valor: repetida, e dá para corrigir o valor",()=>{
  const ex=[{id:"x",data:"2026-12-15",tipo:"despesa",valor:100,descricao:"Energia Origin",bancoId:"b1",recorrenciaId:"R1"}];
  const [r]=conciliar([linha("2026-12-17",118.4)],ex,"b1");
  assert.equal(r.nivel,"provavel");assert.equal(r.match.valorDiferente,true);
  const out=aplicarImportacao({au:{transacoes:ex,bancos:[{id:"b1"}]}},"au","b1",[{...r,ajustar:true}],{uid:()=>"n"});
  assert.equal(out.all.au.transacoes.length,1);assert.equal(out.all.au.transacoes[0].valor,118.4);
  assert.equal(out.ajustados,1);assert.equal(out.novos,0);
});
test("valor muito diferente ou outro nome não é tratado como a recorrente",()=>{
  const ex=[{id:"x",data:"2026-12-15",tipo:"despesa",valor:100,descricao:"Energia Origin",bancoId:"b1",recorrenciaId:"R1"}];
  assert.equal(conciliar([linha("2026-12-16",300)],ex,"b1")[0].nivel,null);
  assert.equal(conciliar([linha("2026-12-16",110,"Coles")],ex,"b1")[0].nivel,null);
});
test("extrato antes do lançamento: a linha vira a recorrente do mês, uma só vez",()=>{
  const r=casarRecorrencias([linha("2026-12-14",92),linha("2026-12-16",95)],[luz],[],"b1");
  assert.deepEqual(r.map(x=>x.recorrenciaId),["R1",undefined]);
  const out=aplicarImportacao({au:{transacoes:[],bancos:[{id:"b1"}]}},"au","b1",[r[0]],{uid:()=>"n"});
  assert.equal(out.all.au.transacoes[0].recorrenciaId,"R1");
  assert.deepEqual(pendentesRecorrencia(luz,out.all.au.transacoes,"2026-12-28"),[]);
});

// ── regras do usuário na importação (31/12/2026) ─────────────────────────────
const rg=(texto,categoria,o)=>({id:texto+categoria,tipo:"despesa",texto,categoria,bancoId:null,...o});
const ln=(descricaoOrig,o)=>({tipo:"despesa",descricao:limparEstabelecimento(descricaoOrig),descricaoOrig,valor:10,data:"2026-12-10",...o});
test("regra ignora maiúsculas, acentos e pontuação, e casa no começo de palavra",()=>{
  assert.ok(regraCasa(rg("padária são joão","X"),ln("PADARIA SAO JOAO 0042")));
  assert.ok(regraCasa(rg("mcdonalds","X"),ln("McDonald's Campsie")));
  assert.ok(regraCasa(rg("Woolworths Campsie","X"),ln("WOOLWORTHS 1234567 CAMPSIE AU")),"casa no nome limpo, sem o número do meio");
  assert.ok(regraCasa(rg("xx1234","X"),ln("Transfer to xx1234 CommBank app")),"casa no texto original");
  assert.ok(!regraCasa(rg("coles","X"),ln("CHOCOLESSON SYDNEY")));
  assert.ok(!regraCasa(rg("bp","X"),ln("BPAY TELSTRA")));assert.ok(regraCasa(rg("bp","X"),ln("BP CAMPSIE")));
  assert.ok(!regraCasa(rg("","X"),ln("BP CAMPSIE")));assert.ok(!regraCasa(rg(" - ","X"),ln("BP - CAMPSIE")));
  assert.ok(!regraCasa(rg("e","X"),ln("CAFE E PAO")),"uma letra só é ampla demais");
});
test("regra vale só para o mesmo tipo e, se tiver conta, só nela",()=>{
  assert.ok(!regraCasa(rg("coles","X"),ln("COLES 12",{tipo:"receita"})));
  assert.ok(!regraCasa(rg("coles","X",{bancoId:"b1"}),ln("COLES 12"),"b2"));
  assert.ok(regraCasa(rg("coles","X",{bancoId:"b1"}),ln("COLES 12"),"b1"));
});
test("a regra mais específica vence, em qualquer ordem; categoria apagada não vale",()=>{
  const a=rg("uber","Transporte"),b=rg("uber eats","Alimentação"),it=ln("UBER EATS SYDNEY");
  assert.equal(acharRegra([a,b],it).categoria,"Alimentação");assert.equal(acharRegra([b,a],it).categoria,"Alimentação");
  const c=rg("uber eats","Lazer",{bancoId:"b1"});
  assert.equal(acharRegra([c,b],it,"b1").categoria,"Lazer");assert.equal(acharRegra([c,b],it,"b2").categoria,"Alimentação");
  assert.equal(acharRegra([a,b],it,null,["Transporte"]).categoria,"Transporte");
  assert.equal(acharRegra([],it),null);assert.equal(acharRegra(undefined,it),null);
});
test("ordem: regra, depois histórico, depois padrão; escolha manual e transferência não mudam",()=>{
  const op={transacoes:[{data:"2026-11-01",tipo:"despesa",descricao:"Bunnings Ashfield",categoria:"Lazer"}],catD:["Lazer","Moradia","Outros"],catR:["Salário"]};
  const f=(it,regras)=>categorizarItens([it],{...op,regras})[0],b=ln("BUNNINGS ASHFIELD");
  let r=f(b,[]);assert.equal(r.categoria,"Lazer");assert.equal(r.regraId,null);
  r=f(b,[rg("bunnings","Moradia")]);assert.equal(r.categoria,"Moradia");assert.equal(r.regraId,"bunningsMoradia");assert.equal(r.autoCat,true);
  r=f(ln("QWERTY PTY"),[]);assert.equal(r.categoria,"Outros");assert.equal(r.autoCat,false);
  r=f({...b,manual:true,categoria:"Outros"},[rg("bunnings","Moradia")]);assert.equal(r.categoria,"Outros");
  r=f({...b,mov:{alvo:"b:x"},categoria:"Outros"},[rg("bunnings","Moradia")]);assert.equal(r.categoria,"Outros");
});
test("salvar regra repetida atualiza; editar para um texto que já existe não duplica",()=>{
  const a=rg("coles","Alimentação"),b=rg("aldi","Alimentação");
  let l=salvarRegra([a,b],{...rg("COLES","Moradia"),id:"novo"});
  assert.deepEqual(l.map(x=>[x.id,x.categoria]),[[a.id,"Moradia"],[b.id,"Alimentação"]]);
  assert.equal(salvarRegra([a],{...a,id:"n",bancoId:"b1"}).length,2);
  l=salvarRegra([a,b],{...b,texto:"Coles"});assert.equal(l.length,1);assert.equal(l[0].id,b.id);
  assert.equal(salvarRegra(undefined,a).length,1);
});
test("texto sugerido é o começo do nome, sem número",()=>{
  assert.equal(textoDeRegra(ln("WOOLWORTHS 1234 CAMPSIE AU")),"woolworths");
  assert.equal(textoDeRegra(ln("BP Connect Ashfield")),"bp connect");
});
test("regra só categoriza: repetido continua desmarcado como repetido",()=>{
  const ja=[{id:"1",data:"2026-12-10",tipo:"despesa",valor:10,descricao:"Coles",categoria:"Outros",bancoId:"b1"}];
  const [r]=conciliar(categorizarItens([ln("COLES 0912")],{transacoes:ja,regras:[rg("coles","Alimentação")],bancoId:"b1",catD:["Alimentação","Outros"]}),ja,"b1");
  assert.equal(r.nivel,"certa");
});
