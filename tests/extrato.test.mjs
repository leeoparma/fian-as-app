// Fixtures: itens de texto de PDFs FICTÍCIOS (nenhum dado real), no formato do pdf.js
import {test} from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {parseOFX,parseCSV,parsePDF,montarLinhas,limparEstabelecimento,lerValor,lerData,decodificar,conciliar,criarCategorizador,sugerirBanco,acharIgual} from "../src/extrato.mjs";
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
