import test from "node:test";
import assert from "node:assert/strict";
import {contaCorrente,fecharSaldo,recorte,codigoConexao,ligarConexao,compararRF,naDataDoBanco,campos,dadosDoBanco,correcaoDoBanco,nomeDoBanco,planoBanco,analisarBanco,montarAjustes,aplicarAjustes,lancamentosDoBanco,conferirConta,semelhanca,taxaBanco,taxaApp} from "../src/banco.mjs";
import {responder,diaBR} from "../api/bancos.mjs";
import {categoriaInvestimento,categorizarItens,conciliar,aplicarImportacao} from "../src/extrato.mjs";
import {saldoBanco,CAT_INTERNAS} from "../src/calc.mjs";
const IT="item-aaaa-1111",ENV={BANCOS_USER_ID:"leo",PLUGGY_CLIENT_ID:"cid",PLUGGY_CLIENT_SECRET:"SEGREDO",PLUGGY_ITEMS:IT};
const R=(st,j)=>({ok:st<400,status:st,json:async()=>j});
function falso({user="leo",auth=200,inv=[],quebra=null}={}){
  const log=[],f=async(u,o={})=>{log.push(u);
    if(u.includes("/auth/v1/user"))return user?R(200,{id:user}):R(401,{});
    if(u.endsWith("/auth"))return R(auth,{apiKey:"CHAVE"});
    if(quebra&&u.includes(quebra))return R(500,{});
    if(u.includes("/items/"))return R(200,{status:"UPDATED",connector:{name:"C6"},lastUpdatedAt:"2026-12-31T00:00:00Z"});
    if(u.includes("/accounts"))return R(200,{results:[{name:"Conta",type:"BANK",balance:10.5,number:"123456",taxNumber:"CPFSECRETO",owner:"FULANO"}],totalPages:1});
    const p=+new URL(u).searchParams.get("page");return R(200,{results:inv.slice(p-1,p),totalPages:Math.max(1,inv.length)});};
  f.log=log;return f;
}
const chama=(o={},buscar=falso())=>responder({metodo:"GET",autorizacao:"Bearer t",env:ENV,buscar,...o});
test("api/bancos: quem não é o dono nunca chega na Pluggy", async()=>{
  for(const [o,b,st] of [[{autorizacao:undefined},falso(),401],[{autorizacao:"t"},falso(),401],[{},falso({user:null}),401],[{},falso({user:"estranho"}),403],
    [{env:{...ENV,BANCOS_USER_ID:""}},falso(),503],[{env:{...ENV,BANCOS_USER_ID:undefined}},falso({user:"estranho"}),503],[{metodo:"POST"},falso(),405]]){
    const[s]=await chama(o,b);assert.equal(s,st);assert.ok(!b.log.some(u=>u.includes("pluggy")),String(st));
  }
});
test("api/bancos: falta de configuração diz o nome da variável, nunca o valor", async()=>{
  const[s,c]=await chama({env:{BANCOS_USER_ID:"leo",PLUGGY_CLIENT_SECRET:"SEGREDO"}});
  assert.equal(s,503);assert.deepEqual(c.falta,["PLUGGY_CLIENT_ID","PLUGGY_ITEMS"]);assert.ok(!JSON.stringify(c).includes("SEGREDO"));
});
test("api/bancos: lê todas as páginas, tira resgatados e não devolve segredo, CPF, titular nem número", async()=>{
  const inv=[{id:"1",name:"CDB",type:"FIXED_INCOME",amount:110,balance:108,amountOriginal:100,rate:101.5,rateType:"CDI",issueDate:"2026-01-02T00:00:00Z",dueDate:"2028-01-02T00:00:00Z",owner:"FULANO",number:"999"},{id:"2",status:"TOTAL_WITHDRAWAL",amount:5},{id:"3",name:"X",amount:7}];
  const[s,c]=await chama({},falso({inv}));assert.equal(s,200);
  assert.deepEqual(c.bancos[0].investimentos.map(x=>x.id),["1","3"]);
  assert.deepEqual(c.bancos[0].investimentos[0],{id:"1",nome:"CDB",tipo:"FIXED_INCOME",subtipo:null,bruto:110,liquido:108,aplicado:100,inicio:"2026-01-02",vencimento:"2028-01-02",taxa:101.5,indice:"CDI",fixa:null});
  const t=JSON.stringify(c);for(const x of ["SEGREDO","CHAVE","CPFSECRETO","FULANO","123456","999"])assert.ok(!t.includes(x),x);
});
test("api/bancos: chave errada, Pluggy fora e um banco com erro", async()=>{
  assert.deepEqual(await chama({},falso({auth:401})),[502,{erro:"chave_recusada"}]);
  assert.deepEqual(await chama({},falso({auth:500})),[502,{erro:"pluggy_fora_do_ar"}]);
  const[s,c]=await chama({},falso({quebra:"/investments"}));assert.equal(s,200);assert.equal(c.bancos[0].ok,false);
  assert.deepEqual(await chama({},async()=>{throw new Error("rede")}),[502,{erro:"login_fora_do_ar"}]);
});
const A=(id,valor,k={})=>({id,descricao:id,valor,aplicado:1000,data:"2026-01-05",indice:"CDI",rfTipo:"pct",pctIndice:101.5,...k});
const B=(id,bruto,k={})=>({id,nome:id,tipo:"FIXED_INCOME",bruto,liquido:bruto-5,aplicado:1000,inicio:"2026-01-05",vencimento:null,taxa:101.5,indice:"CDI",fixa:null,...k});
test("taxa: %CDI, IPCA+, prefixado e índice desconhecido", ()=>{
  assert.deepEqual(taxaBanco({taxa:101.5,indice:"CDI",fixa:null}),{ind:"CDI",modo:"pct",v:101.5});
  assert.deepEqual(taxaBanco({taxa:100,indice:"IPCA",fixa:6}),{ind:"IPCA",modo:"soma",v:6});
  assert.deepEqual(taxaBanco({taxa:null,indice:null,fixa:14}),{ind:"Prefixado",modo:"soma",v:14});
  assert.equal(taxaBanco({taxa:1,indice:"DOLAR",fixa:null}),null);
  assert.deepEqual(taxaApp({indice:"IPCA",rfTipo:"spread",taxaRF:"6"}),{ind:"IPCA",modo:"soma",v:6});
});
test("compararRF: diferença = bruto do banco menos app, maior primeiro; sobras aparecem dos dois lados", ()=>{
  const r=compararRF([A("a",1100),A("b",2000,{aplicado:1900,data:"2026-03-01"}),A("outro",50,{indice:"IPCA",rfTipo:"soma",taxaRF:6,aplicado:48,data:"2026-08-01"})],[B("x",1101.25),B("y",1990,{aplicado:1900,inicio:"2026-03-02"}),B("z",300,{taxa:120})]);
  assert.deepEqual(r.pares.map(p=>[p.app.id,p.banco.id,p.dif]),[["b","y",-10],["a","x",1.25]]);
  assert.deepEqual([r.soApp.map(x=>x.id),r.soBanco.map(x=>x.id)],[["outro"],["z"]]);
  assert.equal(r.difPares,-8.75);assert.equal(r.totalApp,3150);assert.equal(r.totalBanco,3391.25);
});
test("compararRF: mesma taxa sozinha não casa; taxa ou vencimento diferente nunca casa", ()=>{
  assert.equal(compararRF([A("a",1100,{aplicado:null,data:null})],[B("x",1100)]).pares.length,0);
  assert.equal(semelhanca(A("a",1),B("x",1,{taxa:102})),null);
  assert.equal(semelhanca(A("a",1,{vencimento:"2028-01-05"}),B("x",1,{vencimento:"2028-02-05"})),null);
  assert.equal(semelhanca(A("a",1,{data:"2025-01-05",aplicado:5000}),B("x",1)),-1);
});
test("compararRF: dois iguais casam um para um, pelo valor mais próximo; zerado some; sem bruto avisa", ()=>{
  const r=compararRF([A("a",1100),A("b",1200)],[B("x",1201),B("y",1099),B("zero",0,{liquido:0})]);
  assert.deepEqual(r.pares.map(p=>p.app.id+p.banco.id).sort(),["ay","bx"]);assert.equal(r.soBanco.length,0);
  const s=compararRF([A("a",1100)],[B("x",null,{liquido:1090})]);assert.equal(s.pares[0].dif,-10);assert.equal(s.pares[0].semBruto,true);
  assert.deepEqual(compararRF([],[]).pares,[]);
});
test("api/bancos: login recusado não vale nem se a resposta trouxer o id do dono", async()=>{
  const log=[],b=async u=>{log.push(u);return R(401,{id:"leo"});};
  assert.equal((await chama({},b))[0],401);assert.equal(log.length,1);
});
test("compararRF: índice diferente nunca casa, e um ativo do app não casa com dois do banco", ()=>{
  assert.equal(semelhanca(A("a",1,{indice:"SELIC",pctIndice:100}),B("x",1,{taxa:100})),null);
  const r=compararRF([A("a",1100)],[B("x",1100),B("y",1101)]);
  assert.equal(r.pares.length,1);assert.deepEqual(r.soBanco.map(x=>x.id),["y"]);
});

test("compararRF: cadastro com um campo errado casa e diz qual é", ()=>{
  const r=compararRF([A("c6",2914.55,{aplicado:2409,data:"2025-08-06",vencimento:"2027-08-08"}),A("com",7612.92,{aplicado:7457,data:"2026-11-03",pctIndice:100})],
    [B("x",2913.04,{aplicado:2409,inicio:"2025-08-06",vencimento:"2027-07-27"}),B("y",7608.87,{aplicado:7457,inicio:"2026-11-03",taxa:104.5})]);
  assert.deepEqual(r.pares.map(p=>[p.app.id,p.banco.id,p.dif,p.normal,p.difere.map(d=>[d.campo,d.app,d.banco])]),
    [["com","y",-4.05,true,[["taxa","100% CDI","104,5% CDI"]]],["c6","x",-1.51,true,[["vencimento","2027-08-08","2027-07-27"]]]]);
});
test("compararRF: taxa e vencimento iguais com valor e data diferentes são dois CDBs, não um", ()=>{
  const r=compararRF([A("a",1100,{vencimento:"2028-01-05",data:"2025-01-05",aplicado:5000,pctIndice:101.5})],[B("x",1100,{vencimento:"2028-01-05",taxa:101.5,aplicado:900})]);
  assert.equal(r.pares.length,0);
  assert.equal(compararRF([A("a",1100,{data:"2024-01-05",pctIndice:90})],[B("x",1100)]).pares.length,0); // só o valor aplicado
});
test("compararRF: casamento exato tem prioridade sobre o parecido; diferença grande não é normal", ()=>{
  const r=compararRF([A("ruim",1000,{pctIndice:90}),A("bom",1000)],[B("x",1003)]);
  assert.deepEqual([r.pares[0].app.id,r.pares[0].normal,r.soApp.map(a=>a.id)],["bom",false,["ruim"]]);
  assert.deepEqual(campos(A("a",1,{data:null,aplicado:null}),B("x",1)).map(c=>c.campo),["taxa"]);
});

test("dadosDoBanco: grava no formato do app e casa com o próprio banco na volta", ()=>{
  const casos=[B("x",2707.41,{nome:"CDB - BANCO C6 S.A.",aplicado:2680,inicio:"2026-12-01",vencimento:"2028-11-30",taxa:105.5,fixa:0}),B("i",900,{taxa:100,indice:"IPCA",fixa:8.45}),B("p",900,{taxa:null,indice:null,fixa:14.2}),B("s",900,{taxa:100,indice:"SELIC"})];
  assert.deepEqual(dadosDoBanco(casos[0]),{valorInvestido:2680,valor:2680,data:"2026-12-01",vencimento:"2028-11-30",indice:"CDI",rfTipo:"pct",pctIndice:105.5,taxaRF:0});
  assert.deepEqual(casos.map(b=>{const d=dadosDoBanco(b);return[d.indice,d.rfTipo,d.pctIndice,d.taxaRF];}),[["CDI","pct",105.5,0],["IPCA","mais",100,8.45],["Prefixado","mais",100,14.2],["Selic","pct",100,0]]);
  for(const b of casos){const d=dadosDoBanco(b),r=compararRF([{id:"n",descricao:"n",...d,aplicado:d.valorInvestido,valor:b.bruto}],[b]);assert.equal(r.pares.length,1);assert.deepEqual(r.pares[0].difere,[]);}
  assert.equal(nomeDoBanco(casos[0]),"CDB C6 105,5% CDI");
});
test("dadosDoBanco: sem taxa, valor ou data não inventa", ()=>{
  for(const k of [{taxa:null,indice:"CDI"},{indice:"DOLAR"},{aplicado:null},{aplicado:0},{inicio:null}])assert.equal(dadosDoBanco(B("x",100,k)),null);
  assert.equal(correcaoDoBanco(B("x",100,{aplicado:null}),[{campo:"taxa"}]),null);
});
test("correcaoDoBanco: muda só o que difere", ()=>{
  const b=B("x",7608.87,{aplicado:7457,inicio:"2026-11-03",taxa:104.5,vencimento:"2028-11-07"});
  assert.deepEqual(correcaoDoBanco(b,[{campo:"vencimento"}]),{vencimento:"2028-11-07"});
  assert.deepEqual(correcaoDoBanco(b,[{campo:"taxa"},{campo:"data da compra"}]),{indice:"CDI",rfTipo:"pct",pctIndice:104.5,taxaRF:0,data:"2026-11-03"});
});

// Valores reais do C6 em 31/12/2026: batem no centavo com a série até 28/12 (fechamento de 28/12).
const REAIS=[["a",2409,"2025-08-06",101.5,2913.04,2908.5487],["b",192,"2025-08-04",101.5,232.43,232.0745],["c",2680,"2026-12-01",105.5,2707.41,2703.0678],["d",7457,"2026-11-03",104.5,7608.87,7596.7756]];
const DIAS=["2026-12-22","2026-12-23","2026-12-24","2026-12-28","2026-12-29"]; // dias úteis com CDI de 0,050788%
const valorReal=(id,d)=>{const r=REAIS.find(x=>x[0]===id);return r?r[5]*(1+0.00050788*r[3]/100)**DIAS.filter(x=>x>"2026-12-22"&&x<=d).length:NaN;};
const parReal=(l=REAIS)=>compararRF(l.map(r=>A(r[0],valorReal(r[0],"2026-12-31"),{aplicado:r[1],data:r[2],pctIndice:r[3],vencimento:"2028-08-08"})),l.map(r=>B(r[0],r[4],{aplicado:r[1],inicio:r[2],taxa:r[3],fixa:0,vencimento:"2028-08-08"})));
test("naDataDoBanco: no dia do banco, os 4 CDBs reais batem no centavo", ()=>{
  const hoje=parReal();assert.equal(hoje.pares.length,4);assert.ok(Math.abs(hoje.difPares)>6);
  const r=naDataDoBanco(hoje,valorReal,"2026-12-31");
  assert.deepEqual([r.dia,r.iguais,r.difPares],["2026-12-28",4,0]);assert.deepEqual(r.pares.map(p=>p.dif),[0,0,0,0]);
  assert.equal(r.totalApp,hoje.totalApp);
});
test("naDataDoBanco: menos de 3 batendo não prova o dia, e cadastro errado continua aparecendo", ()=>{
  const dois=parReal(REAIS.slice(0,2)),r=naDataDoBanco(dois,valorReal,"2026-12-31");
  assert.equal(r.dia,null);assert.deepEqual(r.pares,dois.pares);
  const errado=(id,d)=>valorReal(id,d)*(id==="d"?1.002:1),e=naDataDoBanco(parReal(),errado,"2026-12-31");
  assert.deepEqual([e.dia,e.iguais,e.pares[0].app.id,e.pares[0].normal],["2026-12-28",3,"d",false]);
  assert.equal(naDataDoBanco(parReal(),valorReal,"2027-01-20").dia,null); // longe demais: não procura para sempre
  assert.equal(naDataDoBanco(parReal(),()=>NaN,"2026-12-31").dia,null);
});
test("naDataDoBanco: mostra o valor do app naquele dia e ignora CDB que ainda não rendeu", ()=>{
  const r=naDataDoBanco(parReal(),valorReal,"2026-12-31");
  assert.deepEqual(r.pares.map(p=>p.app.valor-p.banco.bruto),[0,0,0,0]);
  const novos=[["x",100],["y",200],["z",300]],c=compararRF(novos.map(([id,v])=>A(id,v,{aplicado:v,data:"2026-12-31"})),novos.map(([id,v])=>B(id,v,{aplicado:v,inicio:"2026-12-31"})));
  assert.equal(c.pares.length,3);
  assert.equal(naDataDoBanco(c,id=>novos.find(n=>n[0]===id)[1],"2026-12-31").dia,null);
});

// Caso do Leo em 01/01/2027: tocou em adicionar e o Comodidade antigo ficou → mesmo dinheiro duas vezes.
const B7457=()=>B("b1",7608.87,{nome:"CDB - BANCO C6 S.A.",aplicado:7457,inicio:"2026-11-03",taxa:104.5,fixa:0,vencimento:"2028-11-07"});
const invA=(id,k)=>({id,tipo:"Renda Fixa",descricao:id,quantidade:1,precoMedio:0,valorInvestido:k.aplicado,valor:k.aplicado,valorAtual:k.aplicado,indice:"CDI",rfTipo:"pct",pctIndice:100,taxaRF:0,bancoId:"c6",...k});
const novo=()=>invA("novo",{aplicado:7457,data:"2026-11-03",vencimento:"2028-11-07",pctIndice:104.5});
const velho=k=>invA("velho",{aplicado:7453,data:"2026-10-30",vencimento:"2029-10-30",descricao:"CDB Comodidade",...k});
const bv=k=>invA("bv",{aplicado:7457,data:"2026-11-03",vencimento:"2027-10-12",descricao:"CDB Banco BV",bancoId:null,...k});
const cmpDe=(invs,bs)=>compararRF(invs.map(i=>({...i,valor:i.aplicado})),bs);
let nId=0;const op=(k={})=>({contaId:"c6",novoId:()=>`n${++nId}`,valorDe:i=>i.valorInvestido+10,...k});
const ordena=d=>({investimentos:[...d.investimentos].sort((a,b)=>a.id<b.id?-1:1),transacoes:[...d.transacoes].sort((a,b)=>a.id<b.id?-1:1)});
test("planoBanco: tira o repetido, e nunca o de outro banco", ()=>{
  const p=planoBanco(cmpDe([novo(),velho(),bv()],[B7457()]),{contaId:"c6"});
  assert.deepEqual(p.map(x=>[x.tipo,x.app.id,x.fica?.id]),[["tirar","velho","novo"]]);
  assert.deepEqual(planoBanco(cmpDe([novo(),velho({bancoId:"outro"})],[B7457()]),{contaId:"c6"}),[]);
  for(const k of [{aplicado:7300},{data:"2026-09-01"},{indice:"IPCA",rfTipo:"mais",taxaRF:6}])assert.deepEqual(planoBanco(cmpDe([novo(),velho(k)],[B7457()]),{contaId:"c6"}),[],JSON.stringify(k));
});
test("planoBanco: antigo com dado diferente é corrigido, não duplicado; sem parecido, adiciona", ()=>{
  const c=cmpDe([velho(),bv()],[B7457()]);assert.equal(c.pares.length,0);
  const p=planoBanco(c,{contaId:"c6"});
  assert.deepEqual(p.map(x=>[x.tipo,x.app?.id,x.difere?.map(d=>d.campo)]),[["corrigir","velho",["valor aplicado","data da compra","vencimento","taxa"]]]);
  assert.deepEqual(planoBanco(cmpDe([bv()],[B7457()]),{contaId:"c6"}).map(x=>x.tipo),["adicionar"]);
  assert.deepEqual(planoBanco(c,{contaId:"c6",incompleto:true}),[]);
  assert.deepEqual(planoBanco(cmpDe([],[{...B7457(),taxa:null}]),{}),[]);
});
test("montarAjustes: repetido sai com UMA saída na conta, e desfazer devolve tudo", ()=>{
  const t=(id,v)=>({id,tipo:"despesa",valor:v,bancoId:"c6"}),mercado=t("mercado",50);
  for(const [av,an,fica] of [["tv",null,["mercado","tv"]],["tv","tn",["mercado","tn"]],[null,"tn",["mercado","tn"]],[null,null,["mercado"]]]){
    const d={outro:1,investimentos:[{...velho(),...(av&&{aplicacaoTxId:av})},{...novo(),...(an&&{aplicacaoTxId:an})},bv()],transacoes:[mercado,...(av?[t(av,7453)]:[]),...(an?[t(an,7457)]:[])]};
    const m=montarAjustes(planoBanco(cmpDe(d.investimentos,[B7457()]),{contaId:"c6"}),d,op()),x=aplicarAjustes(d,m.faz);
    assert.deepEqual(x.investimentos.map(i=>i.id),["novo","bv"]);assert.deepEqual(x.transacoes.map(i=>i.id),fica);
    assert.equal(x.investimentos[0].aplicacaoTxId,fica[1]);assert.equal(x.outro,1);
    assert.deepEqual(ordena(aplicarAjustes(x,m.volta)),ordena(d));
  }
});
test("montarAjustes: corrigir e adicionar juntos, com e sem débito, e desfazer", ()=>{
  const b2=B("b2",2707.41,{nome:"CDB - BANCO C6 S.A.",aplicado:2680,inicio:"2026-12-01",taxa:105.5,fixa:0,vencimento:"2028-11-30"});
  const d={investimentos:[velho({marca:"fica"}),bv()],transacoes:[]},plano=planoBanco(cmpDe(d.investimentos,[B7457(),b2]),{contaId:"c6"});
  assert.deepEqual(plano.map(x=>x.tipo).sort(),["adicionar","corrigir"]);
  const m=montarAjustes(plano,d,op({debitar:true})),x=aplicarAjustes(d,m.faz),[a,,n]=x.investimentos;
  assert.deepEqual([a.id,a.marca,a.descricao,a.valorInvestido,a.data,a.vencimento,a.pctIndice,a.valorAtual,a.lucro],["velho","fica","CDB Comodidade",7457,"2026-11-03","2028-11-07",104.5,7467,10]);
  assert.deepEqual([n.descricao,n.bancoId,n.valorInvestido,n.aplicacaoTxId===x.transacoes[0].id,x.transacoes[0].valor,x.transacoes[0].data],["CDB C6 105,5% CDI","c6",2680,true,2680,"2026-12-01"]);
  assert.deepEqual(aplicarAjustes(x,m.volta),d);
  const s=aplicarAjustes(d,montarAjustes(plano,d,op()).faz);assert.deepEqual(s.transacoes,[]);assert.equal(s.investimentos[2].aplicacaoTxId,undefined);
});
test("planoBanco: um ativo do app só é usado uma vez", ()=>{
  const dois=[B7457(),{...B7457(),id:"b2",aplicado:7460,taxa:103}];
  assert.deepEqual(planoBanco(cmpDe([velho()],dois),{contaId:"c6"}).map(x=>x.tipo).sort(),["adicionar","corrigir"]);
});

const rfDe=l=>l.map(i=>({...i,valor:i.aplicado})),AGORA=Date.parse("2027-01-01T00:00:00Z");
const bancoOk=(inv,k={})=>({ok:true,nome:"MeuPluggy",atualizado:"2026-12-31T06:52:00Z",contas:[],investimentos:inv,...k});
const NOVO=()=>B("b9",5010,{nome:"CDB - BANCO C6 S.A.",aplicado:5000,inicio:"2026-12-28",taxa:103,fixa:0,vencimento:"2029-01-05"});
test("analisarBanco: CDB novo vira sugestão, na conta onde os outros estão", ()=>{
  const op={contas:[{id:"c6",nome:"C6 Bank"},{id:"xp",nome:"XP"}],agora:AGORA};
  const a=analisarBanco([bancoOk([B7457(),NOVO()])],rfDe([novo(),bv({bancoId:"xp"})]),op);
  assert.deepEqual([a.conexoes[0].conta.nome,a.plano.map(x=>x.id),a.escondidos.length,a.conexoes[0].paradoDesde],["C6 Bank",["a_b9"],0,null]);
  assert.deepEqual(analisarBanco([bancoOk([B7457()])],rfDe([novo()]),op).plano,[]);
});
test("analisarBanco: resgatado no app não volta como sugestão enquanto o banco ainda mostra", ()=>{
  const a=analisarBanco([bancoOk([B7457(),NOVO()])],rfDe([novo()]),{fora:["b9"],agora:AGORA});
  assert.deepEqual([a.plano,a.escondidos.map(b=>b.id)],[[],["b9"]]);
});
test("analisarBanco: um banco com erro, ou dado velho, não gera ajuste e avisa", ()=>{
  const e=analisarBanco([bancoOk([NOVO()]),{ok:false,nome:"Banco",atualizado:null,contas:[],investimentos:[]}],[],{agora:AGORA});
  assert.deepEqual([e.plano,e.comErro.length],[[],1]);
  const v=analisarBanco([bancoOk([B7457()],{atualizado:"2026-12-20T00:00:00Z"})],rfDe([novo()]),{agora:AGORA});
  assert.equal(v.conexoes[0].paradoDesde,"2026-12-20T00:00:00.000Z");
});
test("montarAjustes: quem calcula o valor recebe também o dado do banco", ()=>{
  const d={investimentos:[],transacoes:[]},m=montarAjustes([{tipo:"adicionar",banco:NOVO()}],d,op({valorDe:(i,b)=>b.bruto}));
  assert.deepEqual([m.faz.novos[0].valorAtual,m.faz.novos[0].lucro],[5010,10]);
});

test("analisarBanco: a conta é a da maioria dos CDBs; corrigir também recebe o dado do banco", ()=>{
  const outros=["x1","x2"].map((id,k)=>invA(id,{aplicado:900+k*300,data:"2026-0"+(3+k)+"-10",vencimento:"2028-0"+(3+k)+"-10"}));
  const nos=outros.map((i,k)=>B("p"+k,i.aplicado+5,{nome:"CDB - BANCO C6 S.A.",aplicado:i.aplicado,inicio:i.data,taxa:100,fixa:0,vencimento:i.vencimento}));
  const a=analisarBanco([bancoOk([B7457(),...nos])],rfDe([novo(),...outros].map((i,k)=>k===0?{...i,bancoId:"a_xp"}:i)),{contas:[{id:"a_xp",nome:"XP"},{id:"c6",nome:"C6 Bank"}],agora:AGORA});
  assert.equal(a.cmp.pares.length,3);assert.equal(a.conexoes[0].conta.nome,"C6 Bank");
  const d={investimentos:[velho()],transacoes:[]},m=montarAjustes(planoBanco(cmpDe(d.investimentos,[B7457()]),{contaId:"c6"}),d,op({valorDe:(i,b)=>b.bruto}));
  assert.equal(m.faz.muda[0].valorAtual,7608.87);
});

// ── Lançamentos da conta (01/01/2027) ──
test("diaBR: 22h de São Paulo é do mesmo dia; meia-noite exata é só data", ()=>{
  for(const [v,q] of [["2026-12-30T01:15:00.000Z","2026-12-29"],["2026-12-29T15:00:00Z","2026-12-29"],["2026-12-29T03:00:00.000Z","2026-12-29"],["2026-12-29T00:00:00.000Z","2026-12-29"],["2026-12-29","2026-12-29"],[null,null],["x",null]])assert.equal(diaBR(v),q,String(v));
});
function falsoTx({paginas,quebra}){
  const base=falso(),log=[],f=async(u,o)=>{log.push(u);
    if(u.includes("/accounts"))return R(200,{results:[{id:"acc-1",name:"Conta",type:"BANK",subtype:"CHECKING_ACCOUNT",balance:100},{id:"cartao",name:"Cartão",type:"CREDIT",balance:5}],totalPages:1});
    if(u.includes("/v2/transactions")){if(quebra)return R(500,{});const k=+(new URL(u).searchParams.get("after")||0);return R(200,{results:paginas[k],next:k+1<paginas.length?`?accountId=acc-1&after=${k+1}`:null});}
    return base(u,o);};f.log=log;return f;
}
test("api/bancos: lançamentos pelas páginas da v2, pendente marcado, sem cartão e sem CPF", async()=>{
  const t=(id,k)=>({id,date:"2026-12-29T15:00:00Z",amount:-50,type:"DEBIT",status:"POSTED",description:"Pix enviado",...k});
  const b=falsoTx({paginas:[[t("1",{paymentData:{receiver:{name:"Vinicius",documentNumber:{value:"999.888.777-66"}}}}),t("2",{status:"PENDING"}),t("3",{amount:0})],
    [t("4",{type:"CREDIT",amount:80,descriptionRaw:"PIX RECEBIDO 111.222.333-44 ***.222.333-** Ana",paymentData:{payer:{name:"Ana"}}}),t("5",{type:"OUTRO"}),t("6",{date:null})]]});
  const[s,c]=await responder({metodo:"GET",autorizacao:"Bearer t",env:ENV,buscar:b,agora:Date.parse("2027-01-01T00:00:00Z")});assert.equal(s,200);
  assert.deepEqual(c.bancos[0].contas[0].lancamentos,[{id:"1",data:"2026-12-29",desc:"Pix enviado - Vinicius",valor:50,tipo:"despesa"},{id:"2",data:"2026-12-29",desc:"Pix enviado",valor:50,tipo:"despesa",pendente:true},{id:"4",data:"2026-12-29",desc:"PIX RECEBIDO Ana",valor:80,tipo:"receita"}]);
  assert.equal(c.bancos[0].contas[1].lancamentos,null);
  const us=b.log.filter(u=>u.includes("transactions"));assert.equal(us.length,2);assert.ok(us[0].includes("dateFrom=2026-01-01")&&!us.some(u=>u.includes("cartao")));
  assert.ok(!/999\.888|111\.222|222\.333/.test(JSON.stringify(c)));
});
test("api/bancos: se só os lançamentos falham, o resto continua e vem null (não lista vazia)", async()=>{
  const[s,c]=await chama({},falsoTx({paginas:[[]],quebra:true}));assert.equal(s,200);
  assert.equal(c.bancos[0].ok,true);assert.equal(c.bancos[0].contas[0].lancamentos,null);assert.equal(c.bancos[0].contas[0].saldo,100);
});
test("categoriaInvestimento: compra e resgate de CDB não viram gasto nem renda", ()=>{
  const c=(tipo,descricaoOrig)=>categoriaInvestimento({tipo,descricaoOrig,descricao:descricaoOrig});
  for(const d of ["APLICACAO CDB","Aplicação em CDB C6","CDB C6 104,5%","COMPRA DE CDB"])assert.equal(c("despesa",d),"Aplicação",d);
  for(const d of ["RESGATE CDB","Resg. automatico","VENCIMENTO DE CDB"])assert.equal(c("receita",d),"Resgate",d);
  for(const [t,d] of [["despesa","PIX ENVIADO - Vinicius"],["despesa","APLICATIVO 99"],["receita","PIX RECEBIDO"],["despesa","Aplicar Cursos"]])assert.equal(c(t,d),null,d);
  const it=[{tipo:"despesa",descricao:"Aplicacao Cdb",descricaoOrig:"APLICACAO CDB",valor:1,data:"2026-12-01"}],op={transacoes:[],catD:["Outros"],catR:["Outros"]};
  assert.deepEqual(categorizarItens(it,op).map(x=>[x.categoria,x.autoCat]),[["Aplicação",true]]);
  assert.equal(categorizarItens(it,{...op,regras:[{id:"r",tipo:"despesa",texto:"aplicacao",categoria:"Outros"}]})[0].categoria,"Outros");
});
const L=(id,data,valor,tipo="despesa",desc="Mercado "+id)=>({id,data,desc,valor,tipo});
const contaPl=(saldo,lancamentos,k)=>({nome:"Conta",tipo:"BANK",subtipo:"CHECKING_ACCOUNT",saldo,lancamentos,...k});
const c6={id:"c6",nome:"C6",saldoInicial:1000},tApp=(id,data,valor,k={})=>({id,data,valor,tipo:"despesa",descricao:id,bancoId:"c6",...k});
test("lancamentosDoBanco: só o que falta, a partir do 1º lançamento da conta, provado pelo saldo", ()=>{
  const lanc=[L("0","2026-11-05",999),L("1","2026-12-01",100),L("2","2026-12-10",30),L("3","2026-12-20",50),L("4","2026-12-22",7)];
  const p={transacoes:[tApp("a","2026-12-01",100),tApp("b","2026-12-11",30),tApp("x","2026-01-01",5,{bancoId:"outra"})]};
  const r=lancamentosDoBanco([bancoOk([],{contas:[contaPl(813,lanc)]})],c6,p);
  assert.deepEqual([r.novos.map(i=>i.fitid),r.itens.length,r.saldoApp,r.dif,r.avisar],[["pl_4","pl_3"],4,870,-57,true]);
  assert.equal(lancamentosDoBanco([bancoOk([],{contas:[contaPl(870,lanc)]})],c6,p).avisar,false); // saldo já bate: não incomoda
  assert.deepEqual(lancamentosDoBanco([bancoOk([],{contas:[contaPl(813,lanc)]})],c6,{...p,bancoLancFora:["pl_4"]}).novos.map(i=>i.fitid),["pl_3"]);
  // importado: o mesmo id é reconhecido mesmo com data e nome mudados à mão
  const dep=lancamentosDoBanco([bancoOk([],{contas:[contaPl(813,lanc)]})],c6,{transacoes:[...p.transacoes,tApp("c","2026-12-29",50,{fitid:"pl_3"})]});
  assert.deepEqual(dep.novos.map(i=>i.fitid),["pl_4"]);
});
test("lancamentosDoBanco: na dúvida devolve null", ()=>{
  const p={transacoes:[tApp("a","2026-12-01",100)]},l=[L("1","2026-12-02",9)],b=(contas,k)=>[bancoOk([],{contas,...k})];
  assert.equal(lancamentosDoBanco(b([contaPl(1,l)]),null,p),null);
  assert.equal(lancamentosDoBanco(b([contaPl(1,null)]),c6,p),null);
  assert.equal(lancamentosDoBanco(b([contaPl(1,l),contaPl(2,null)]),c6,p),null); // uma das duas contas falhou
  assert.equal(lancamentosDoBanco([...b([contaPl(1,l)]),...b([contaPl(2,l)])],c6,p),null); // dois bancos juntos nunca somam
  assert.equal(lancamentosDoBanco(b([contaPl(1,l)],{ok:false}),c6,p),null);
  assert.ok(lancamentosDoBanco(b([contaPl(1,l),contaPl(2,l,{subtipo:"SAVINGS_ACCOUNT"}),contaPl(3,l,{tipo:"CREDIT"})]),c6,p));
});

test("lancamentosDoBanco: pendente nunca é importado, mas aparece; diz até que dia o banco mandou", ()=>{
  const l=[L("1","2026-12-28",9),{...L("2","2026-12-30",15),pendente:true},{...L("3","2027-01-10",99),pendente:true}],b=[bancoOk([],{contas:[contaPl(5,l)]})];
  const r=lancamentosDoBanco(b,c6,{transacoes:[tApp("a","2026-12-01",100)]},"2027-01-01");
  assert.deepEqual([r.novos.map(i=>i.fitid),r.itens.length,r.ultima,r.processando.map(x=>x.id),r.atualizado],[["pl_1"],1,"2026-12-28",["2"],"2026-12-31T06:52:00Z"]);
  assert.equal(lancamentosDoBanco([bancoOk([],{contas:[contaPl(5,[])]})],c6,{transacoes:[tApp("a","2026-12-01",1)]}).ultima,null);
});

test("api/bancos: marca transferência para você mesmo sem mandar o nome do titular", async()=>{
  const b0=falsoTx({paginas:[[{id:"1",date:"2026-12-29T15:00:00Z",amount:400,type:"CREDIT",description:"Pix recebido",paymentData:{payer:{name:"LEONARDO JOSÉ PARMA"}}},{id:"2",date:"2026-12-29T15:00:00Z",amount:4,type:"CREDIT",description:"Pix",paymentData:{payer:{name:"Outra Pessoa"}}}]]});
  const b=async(u,o)=>u.includes("/accounts")?R(200,{results:[{id:"acc-1",type:"BANK",balance:1,owner:"Leonardo Jose Parma"}],totalPages:1}):b0(u,o);
  const[,c]=await chama({},b),k=c.bancos[0].contas[0];
  assert.deepEqual(k.lancamentos.map(l=>!!l.proprio),[true,false]);assert.ok(!("owner" in k));assert.ok(/^\d{4}-/.test(k.desde));
  const it=categorizarItens([{tipo:"receita",descricao:"Leonardo",descricaoOrig:"x",valor:1,data:"2026-12-01",proprio:true}],{transacoes:[],catD:["Outros"],catR:["Outros"]});
  assert.deepEqual([it[0].categoria,it[0].autoCat],["Transferência",true]);
});
test("lancamentosDoBanco: conta já a centavos do banco → não sugere importar (caso real 01/01/2027)", ()=>{
  const l=[L("1","2026-12-20",2500),L("2","2026-12-28",14.77)],b=s=>[bancoOk([],{contas:[contaPl(s,l)]})];
  // app: 1000 - 939.90 = 60,10 em 28/12; no dia 30 você já lançou -56,26
  const p={transacoes:[tApp("a","2026-12-01",939.9),tApp("b","2026-12-30",56.26)]},r=lancamentosDoBanco(b(60.07),c6,p,"2027-01-01");
  assert.deepEqual([r.saldoApp,r.dif,r.depois,r.novos.length,r.avisar],[60.1,-0.03,-56.26,2,false]);
  const q=lancamentosDoBanco(b(60.10-2514.77),c6,p,"2027-01-01");assert.deepEqual([q.dif,q.avisar],[-2514.77,true]);
  // só 60 dias na importação
  assert.deepEqual(lancamentosDoBanco([bancoOk([],{contas:[contaPl(1,[L("v","2026-06-10",5),...l])]})],c6,{transacoes:[tApp("a","2026-01-01",1)]},"2027-01-01").novos.map(i=>i.fitid),["pl_2","pl_1"]);
});
test("conferirConta: cada lançamento cai em um grupo e os grupos somam a diferença", ()=>{
  const lanc=[L("velho","2025-12-20",77),L("1","2026-02-01",100),L("2","2026-03-10",89.91),L("3","2026-05-05",300),L("4","2026-07-01",42),L("5","2026-08-01",207),L("6","2026-08-02",15,"receita")];
  const txs=[tApp("i","2026-01-10",10),tApp("a","2026-02-01",100),tApp("b","2026-03-11",89.9),tApp("c","2026-05-20",300),tApp("d","2026-06-06",33),
    tApp("e1","2026-08-01",200,{transfId:"x"}),tApp("e2","2026-08-01",7,{transfId:"x"}),tApp("f","2026-08-02",14.5,{tipo:"receita"}),tApp("g","2026-09-01",500)];
  const saldo=500,c=conferirConta([bancoOk([],{contas:[contaPl(saldo,lanc,{desde:"2026-01-15"})]})],c6,{transacoes:txs});
  assert.deepEqual([c.inicio,c.ultima,c.iguais,c.centavos.map(x=>[x.banco.fitid,x.app.id,x.delta]),c.outraData.map(x=>x.app.id),c.soBanco.map(x=>x.fitid),c.soApp.map(x=>x.id),c.depois.map(x=>x.id),c.antes],
    ["2026-01-15","2026-08-02",2,[["pl_2","b",-0.01],["pl_6","f",0.5]],["c"],["pl_4"],["d"],["g"],1]);
  assert.equal(c.saldoApp,1000-10-100-89.9-300-33-207+14.5);
  const so=c.somas;assert.equal(Math.round((so.centavos+so.soBanco+so.soApp+so.inicio)*100),Math.round(c.dif*100));
  assert.deepEqual([so.centavos,so.soBanco,so.soApp],[0.49,-42,33]);
  // conta independente do começo: saldo do banco antes do período menos o do app
  const bancoAntes=saldo+100+89.91+300+42+207-15,appAntes=1000-10;assert.equal(so.inicio,Math.round((bancoAntes-appAntes)*100)/100);
  assert.equal(conferirConta([bancoOk([],{contas:[contaPl(1,null)]})],c6,{transacoes:txs}),null);
});
test("conferirConta: diferença grande de valor ou de data não é tratada como o mesmo lançamento", ()=>{
  const f=(b,a)=>{const c=conferirConta([bancoOk([],{contas:[contaPl(0,[b,L("z","2026-12-31",1)],{desde:"2026-01-01"})]})],c6,{transacoes:[tApp("ini","2026-01-02",1),a]});return[c.centavos.length,c.outraData.length,c.soApp.filter(t=>t.id==="a").length];};
  assert.deepEqual(f(L("1","2026-05-01",100),tApp("a","2026-05-02",100.99)),[1,0,0]);
  assert.deepEqual(f(L("1","2026-05-01",100),tApp("a","2026-05-02",101.01)),[0,0,1]);
  assert.deepEqual(f(L("1","2026-05-01",2),tApp("a","2026-05-02",2.5)),[0,0,1]);
  assert.deepEqual(f(L("1","2026-05-01",100),tApp("a","2026-05-08",100.5)),[0,0,1]);
  assert.deepEqual(f(L("1","2026-05-01",100),tApp("a","2026-06-01",100)),[0,1,0]);
  assert.deepEqual(f(L("1","2026-05-01",100),tApp("a","2026-06-02",100)),[0,0,1]);
});

test("saldo do banco mais novo que a lista: acha o dia em que fecha no centavo (caso real 01/01/2027)", ()=>{
  const l=[L("1","2026-12-01",500),L("2","2026-12-28",285.93)],b=(s,at="2026-12-31T06:52:00Z")=>[bancoOk([],{atualizado:at,contas:[contaPl(s,l,{desde:"2026-01-01"})]})];
  const p=k=>({transacoes:[tApp("a","2026-12-01",500),tApp("b","2026-12-28",285.93),tApp("c","2026-12-29",100),tApp("d","2026-12-30",54),tApp("e","2026-12-31",10),...(k||[])]});
  const r=lancamentosDoBanco(b(60.07),c6,p(),"2027-01-01"),c=conferirConta(b(60.07),c6,p());
  assert.deepEqual([r.ultima,r.diaSaldo,r.saldoApp,r.dif,r.depois,r.avisar],["2026-12-28","2026-12-30",60.07,0,-10,false]);
  assert.deepEqual([c.diaSaldo,c.dif,c.adiantados.map(t=>t.id).sort(),c.depois.map(t=>t.id),c.soApp.length,c.somas.inicio],["2026-12-30",0,["c","d"],["e"],0,0]);
  // não fecha em nenhum dia → não escolhe o mais perto
  const q=lancamentosDoBanco(b(60.08),c6,p(),"2027-01-01");assert.deepEqual([q.diaSaldo,q.dif],["2026-12-28",-153.99]);
  // não passa do dia em que o banco mandou (03:00Z ainda é véspera no Brasil)
  assert.equal(lancamentosDoBanco(b(60.07,"2026-12-30T02:00:00Z"),c6,p(),"2027-01-01").diaSaldo,"2026-12-28");
  // já fecha no último dia da lista → fica nele
  assert.equal(lancamentosDoBanco(b(214.07),c6,p(),"2027-01-01").diaSaldo,"2026-12-28");
});

// ── Mais de um banco: C6 + XP (01/01/2027) ──
const CT=[{id:"c6",nome:"C6 Bank"},{id:"xp",nome:"XP"}],cx=(id,inv,k)=>bancoOk(inv,{id,...k}),ana=(bs,invs,k)=>analisarBanco(bs,rfDe(invs),{contas:CT,agora:AGORA,...k});
const BV=k=>B("bvb",7600,{nome:"CDB BANCO BV S/A",aplicado:7457,inicio:"2026-11-03",taxa:100,fixa:0,vencimento:"2027-10-12",...k});
test("dois bancos: cada conexão acha a sua conta, e o BV da XP não se mistura com o C6", ()=>{
  const a=ana([cx("i6",[B7457()]),cx("ix",[BV()])],[novo(),bv({bancoId:"xp"})]);
  assert.deepEqual(a.conexoes.map(c=>[c.id,c.conta?.id,c.ligada]),[["i6","c6",false],["ix","xp",false]]);
  assert.deepEqual([a.plano,a.cmp.soApp,a.cmp.soBanco],[[],[],[]]);
  assert.deepEqual([recorte(a.cmp,"i6").pares.map(p=>p.app.id),recorte(a.cmp,"ix").pares.map(p=>p.app.id),recorte(a.cmp,"ix").difPares],[["novo"],["bv"],143]);
});
test("dois bancos: conexão sem conta não sugere nada; ligada, coloca na conta dela", ()=>{
  const bs=[cx("i6",[B7457()]),cx("ix",[BV()])],s=ana(bs,[novo()]);
  assert.deepEqual([s.conexoes[1].conta,s.plano],[null,[]]);
  const a=ana(bs,[novo()],{vinculos:[{id:"ix",bancoId:"xp"}]});
  assert.deepEqual(a.plano.map(x=>[x.id,x.contaId,x.conexao]),[["a_bvb","xp","ix"]]);assert.equal(a.conexoes[1].ligada,true);
  const d={investimentos:[novo()],transacoes:[]},m=montarAjustes(a.plano,d,op({contaId:"c6",debitar:true}));
  assert.deepEqual([m.faz.novos[0].bancoId,m.faz.tx[0].bancoId],["xp","xp"]);
});
test("dois bancos: um fora do ar não bloqueia o outro nem sugere nada dele", ()=>{
  const ruim={id:"ix",ok:false,nome:"Banco",atualizado:"2026-12-01T00:00:00Z",contas:[],investimentos:[BV()]};
  const a=ana([cx("i6",[B7457(),NOVO()]),ruim],[novo()],{vinculos:[{id:"ix",bancoId:"xp"}]});
  assert.deepEqual([a.plano.map(x=>x.id),a.comErro.length,a.conexoes.map(c=>!!c.paradoDesde)],[["a_b9"],1,[false,true]]);
});
test("dois bancos: CDBs idênticos casam pela conta; conta errada só casa se tudo bater", ()=>{
  const g=(id,conta)=>invA(id,{aplicado:1000,data:"2026-05-05",vencimento:"2028-05-05",bancoId:conta}),b=(id,k)=>B(id,1000,{aplicado:1000,inicio:"2026-05-05",taxa:100,fixa:0,vencimento:"2028-05-05",...k});
  const v={vinculos:[{id:"i6",bancoId:"c6"},{id:"ix",bancoId:"xp"}]};
  const a=ana([cx("i6",[b("p6")]),cx("ix",[b("px")])],[g("gx","xp"),g("g6","c6")],v);
  assert.deepEqual(a.cmp.pares.map(p=>p.app.id+p.banco.id).sort(),["g6p6","gxpx"]);
  // só na XP, cadastrado por engano no C6: é o mesmo, não sugere outro
  assert.deepEqual(ana([cx("i6",[]),cx("ix",[b("px")])],[g("g6","c6")],v).plano,[]);
  // com valor diferente e em outra conta: são dois, mas avisa a semelhança
  const p=ana([cx("i6",[]),cx("ix",[b("px",{aplicado:1008})])],[g("g6","c6")],v);
  assert.deepEqual(p.cmp.pares,[]);assert.deepEqual(p.plano.map(x=>[x.tipo,x.parecido?.id]),[["adicionar","g6"]]);
  assert.equal(ana([cx("i6",[]),cx("ix",[b("px",{aplicado:1500})])],[g("g6","c6")],v).plano[0].parecido,undefined);
});
test("dois bancos: sem vínculo, a conta descoberta também desempata CDBs idênticos", ()=>{
  const g=(id,conta)=>invA(id,{aplicado:1000,data:"2026-05-05",vencimento:"2028-05-05",bancoId:conta}),b=id=>B(id,1000,{aplicado:1000,inicio:"2026-05-05",taxa:100,fixa:0,vencimento:"2028-05-05"});
  const n2=invA("n2",{aplicado:5000,data:"2026-12-28",vencimento:"2029-01-05",pctIndice:103});
  const a=ana([cx("i6",[B7457(),NOVO(),b("p6")]),cx("ix",[BV(),b("px")])],[novo(),n2,bv({bancoId:"xp"}),g("gx","xp"),g("g6","c6")]);
  assert.deepEqual([a.conexoes.map(c=>c.conta.id),a.cmp.pares.map(p=>p.app.id+p.banco.id).filter(x=>x[0]==="g").sort()],[["c6","xp"],["g6p6","gxpx"]]);
});
test("dois bancos: a mesma conta do app nunca fica com duas conexões; vínculo de conta apagada cai", ()=>{
  const bs=[cx("i6",[B7457()]),cx("ix",[NOVO()])],l=[novo(),invA("n2",{aplicado:5000,data:"2026-12-28",vencimento:"2029-01-05",pctIndice:103})];
  assert.deepEqual(ana(bs,l).conexoes.map(c=>c.conta?.id),["c6",undefined]);
  assert.deepEqual(ana(bs,l,{vinculos:[{id:"ix",bancoId:"c6"}]}).conexoes.map(c=>c.conta?.id),[undefined,"c6"]);
  assert.deepEqual(ana([bs[0]],l,{vinculos:[{id:"i6",bancoId:"sumiu"}]}).conexoes.map(c=>[c.conta?.id,c.ligada]),[["c6",false]]);
  assert.deepEqual(ligarConexao([{id:"a",bancoId:"c6"}],"b","c6"),[{id:"a",bancoId:null},{id:"b",bancoId:"c6"}]);
  assert.deepEqual(ligarConexao([{id:"a",bancoId:"c6"}],"a","xp"),[{id:"a",bancoId:"xp"}]);assert.deepEqual(ligarConexao(undefined,"a","xp"),[{id:"a",bancoId:"xp"}]);
});
test("dois bancos: lançamentos lidos por conexão, cada um na sua conta", ()=>{
  const a=[bancoOk([],{contas:[contaPl(900,[L("1","2026-12-01",100)])]})],b=[bancoOk([],{contas:[contaPl(50,[L("2","2026-12-02",9)])]})];
  const p={transacoes:[tApp("a","2026-12-01",100),tApp("z","2026-12-01",1,{bancoId:"xp"})]},xp={id:"xp",nome:"XP",saldoInicial:60};
  assert.equal(lancamentosDoBanco(a,c6,p).dif,0);assert.deepEqual(lancamentosDoBanco(b,xp,p).novos.map(i=>i.fitid),["pl_2"]);
});
test("codigoConexao: acha o código no texto colado", ()=>{
  const u="5d6b9f9a-06aa-491f-926a-15ba46c6366d";
  for(const t of [u,` "${u}" `,`Item ID: ${u.toUpperCase()}\n`])assert.equal(codigoConexao(t),u);
  for(const t of ["","5d6b9f9a-06aa",null,"leo@x.com"])assert.equal(codigoConexao(t),null);
});
test("api/bancos: conexão colada no app soma às do Vercel, sem repetir, até 5", async()=>{
  const ids=c=>c.bancos.map(b=>[b.id,b.fixa]);
  const[s,c]=await chama({conexoes:`item-bbbb-2222, ${IT}`});assert.equal(s,200);assert.deepEqual(ids(c),[[IT,true],["item-bbbb-2222",false]]);
  assert.equal((await chama({conexoes:"item-0001,item-0002,item-0003,item-0004,item-0005,item-0006"}))[1].bancos.length,5);
  const[z,d]=await chama({env:{...ENV,PLUGGY_ITEMS:""},conexoes:"item-bbbb-2222"});assert.deepEqual([z,ids(d)],[200,[["item-bbbb-2222",false]]]);
  const b=falso({user:"estranho"});assert.equal((await chama({conexoes:"item-bbbb-2222"},b))[0],403);assert.ok(!b.log.some(u=>u.includes("pluggy")));
});
test("api/bancos: chave colada no lugar do código não é consultada nem devolvida; código errado diz por quê", async()=>{
  const env={...ENV,PLUGGY_CLIENT_ID:"client-id-1",PLUGGY_CLIENT_SECRET:"segredo-longo-1"},b=falso();
  const[,c]=await chama({env,conexoes:"segredo-longo-1,client-id-1,../../etc/pas"},b);
  assert.deepEqual(c.bancos.map(x=>x.id),[IT]);assert.ok(!b.log.some(u=>/segredo|client-id|\.\./.test(u)));
  const com=st=>async(u,o)=>u.includes("item-bbbb")?R(st,{}):falso()(u,o);
  for(const [st,m] of [[404,"nao_encontrado"],[400,"nao_encontrado"],[500,"falhou"]]){const[,r]=await chama({conexoes:"item-bbbb-2222"},com(st));assert.deepEqual(r.bancos.map(x=>[x.ok,x.motivo]),[[true,undefined],[false,m]]);}
});
test("api/bancos: ação vem com código, quantidade e preço; CDB continua igual", async()=>{
  const[,c]=await chama({},falso({inv:[{id:"1",name:"BBAS3",type:"EQUITY",code:"BBAS3",quantity:385,value:18.38,amount:7076.3,balance:7076.3}]}));
  const x=c.bancos[0].investimentos[0];assert.deepEqual([x.codigo,x.quantidade,x.unitario,x.bruto],["BBAS3",385,18.38,7076.3]);
});

// ── Conta nova no app (01/01/2027) ──
const bra=k=>({id:"bra",nome:"Bradesco",saldoInicial:0,...k}),HJ="2027-01-01",ligBra=(saldo,l,k)=>[bancoOk([],{contas:[contaPl(saldo,l,{desde:"2026-01-01"})],...k})];
const importa=(perfil,conta,itens)=>{let n=0;return aplicarImportacao({br:perfil},"br",conta,itens.map(i=>({categoria:"Outros",...i})),{uid:()=>"n"+Math.random().toString(36).slice(2)+(++n)}).all.br;};
const salB=(p,id="bra")=>Math.round(saldoBanco(p.bancos.find(b=>b.id===id),p.transacoes)*100)/100;
test("conta nova: traz 60 dias e o saldo inicial calculado fecha com o banco", ()=>{
  const b=ligBra(500.1,[L("v","2026-09-01",77),L("1","2026-12-01",100.07),L("2","2026-12-28",30,"receita")]),p={bancos:[bra({saldoInicial:999})],transacoes:[]};
  const r=lancamentosDoBanco(b,p.bancos[0],p,HJ);
  assert.deepEqual([r.nova,r.calcula,r.avisar,r.inicio,r.novos.map(i=>i.fitid)],[true,true,true,"2026-11-02",["pl_2","pl_1"]]);
  const q=fecharSaldo(b,importa(p,"bra",r.novos),"bra",r.inicio);
  assert.deepEqual([q.bancos[0].saldoInicial,q.bancos[0].saldoAuto,salB(q)],[570.17,"2026-11-02",500.1]);
  const d=lancamentosDoBanco(b,q.bancos[0],q,HJ);assert.deepEqual([d.nova,d.novos.length,d.dif,d.avisar],[false,0,0,false]);
  const c=conferirConta(b,q.bancos[0],q);assert.deepEqual([c.dif,c.iguais,c.soBanco.length,c.soApp.length],[0,2,0,0]);
});
test("conta nova sem movimento no banco: usa o saldo do banco", ()=>{
  const p={bancos:[bra()],transacoes:[]};
  for(const l of [[],[L("v","2026-03-01",5)]]){const b=ligBra(42.5,l),r=lancamentosDoBanco(b,p.bancos[0],p,HJ);assert.deepEqual([r.nova,r.novos.length,r.avisar,r.dif],[true,0,false,42.5]);assert.equal(fecharSaldo(b,p,"bra",r.inicio).bancos[0].saldoInicial,42.5);}
  // depois de usar o saldo ela deixa de ser nova, e o que chega entra a partir do dia em que começou
  const q=fecharSaldo(ligBra(42.5,[]),p,"bra","2026-11-02"),r=lancamentosDoBanco(ligBra(30,[L("x","2026-10-20",1),L("y","2026-12-30",12.5)]),q.bancos[0],q,"2026-12-31");
  assert.deepEqual([r.nova,r.novos.map(i=>i.fitid),r.avisar],[false,["pl_y"],true]);
  assert.equal(fecharSaldo(ligBra(42.5,null),p,"bra",HJ),p);assert.equal(fecharSaldo(ligBra(1,[]),p,"bra"),p);
});
test("conta nova só com pontas de transferência que o app criou também vale; com lançamento seu, não", ()=>{
  const ponta={id:"t",data:"2026-07-10",valor:300,tipo:"receita",bancoId:"bra",transfId:"x"},l=[L("0","2026-07-10",300,"receita"),L("a","2026-08-01",50),L("1","2026-12-20",20)],b=ligBra(1230,l);
  const p={bancos:[bra()],transacoes:[ponta]},r=lancamentosDoBanco(b,bra(),p,HJ);assert.deepEqual([r.nova,r.novos.map(i=>i.fitid)],[true,["pl_1"]]);
  const q=fecharSaldo(b,importa(p,"bra",r.novos),"bra",r.inicio);assert.deepEqual([salB(q),q.bancos[0].saldoInicial],[1230,950]);
  assert.equal(lancamentosDoBanco(b,q.bancos[0],q,HJ).novos.length,0);const c=conferirConta(b,q.bancos[0],q);assert.deepEqual([c.dif,c.inicio,c.soBanco.length],[0,"2026-11-02",0]); // agosto é de antes da conta começar
  assert.equal(lancamentosDoBanco(b,bra(),{transacoes:[{...ponta,transfId:undefined}]},HJ).nova,false);
  assert.equal(lancamentosDoBanco(b,bra(),{transacoes:[{...ponta,transfId:undefined,categoria:"Transferência"}]},HJ).nova,true); // feita na aba Bancos
  assert.equal(lancamentosDoBanco(b,bra(),{transacoes:[{...ponta,transfId:undefined,tipo:"despesa",categoria:"Aplicação"}]},HJ).nova,true);
  assert.equal(lancamentosDoBanco(b,bra({saldoInicial:10}),p,HJ).nova,false);
});
test("conta nova: saldo mais novo que a lista se acerta quando os dias que faltavam chegam", ()=>{
  const l=[L("1","2026-12-20",10)],p={bancos:[bra()],transacoes:[]},b1=ligBra(60.07,l); // 60,07 já conta os 154 de 30/12
  const q=fecharSaldo(b1,importa(p,"bra",lancamentosDoBanco(b1,bra(),p,HJ).novos),"bra","2026-11-02");assert.equal(q.bancos[0].saldoInicial,70.07);
  const b2=ligBra(60.07,[...l,L("2","2026-12-30",154)]),r=lancamentosDoBanco(b2,q.bancos[0],q,"2027-01-02");
  assert.deepEqual([r.calcula,r.avisar,r.novos.length],[true,true,1]); // pela regra antiga diria "não importe"
  const z=fecharSaldo(b2,importa(q,"bra",r.novos),"bra");assert.deepEqual([z.bancos[0].saldoInicial,salB(z)],[224.07,60.07]);
});
test("conta nova: recalcular nunca esconde lançamento errado", ()=>{
  const l=[L("1","2026-12-10",10),L("2","2026-12-20",25)],b=ligBra(100,l),conta=bra({saldoInicial:135,saldoAuto:"2026-11-02"}),t=(id,d,v)=>({id,data:d,valor:v,tipo:"despesa",descricao:id,bancoId:"bra"}),ok=[t("a","2026-12-10",10),t("b","2026-12-20",25)];
  const f=(txs,k)=>fecharSaldo(ligBra(90,l),{bancos:[conta],transacoes:txs,...k},"bra").bancos[0].saldoInicial;
  assert.equal(f(ok),125);                                  // tudo tem par: pode
  assert.equal(f([...ok,t("dup","2026-12-15",7)]),135);     // sobra no app
  assert.equal(f([ok[0]]),135);assert.equal(f([ok[0]],{bancoLancFora:["pl_2"]}),100); // sobra no banco; recusado por você, não conta
  assert.equal(f([ok[0],t("b","2026-12-20",25.5)]),135);    // valor diferente
  const r=lancamentosDoBanco(ligBra(100,[...l,L("3","2026-12-28",50)]),conta,{transacoes:[...ok,t("dup","2026-12-15",50)]},HJ);assert.deepEqual([r.calcula,r.avisar],[false,false]);
  const sem=bra({saldoInicial:135}),p={bancos:[sem],transacoes:ok};assert.equal(fecharSaldo(b,p,"bra"),p); // conta comum nunca é mexida
});
test("transferência entre dois bancos conectados: não repete e não vira renda nem gasto", ()=>{
  const ca=ligBra(900,[L("s","2026-12-10",100,"despesa","Pix Leo")]),cb=ligBra(100,[L("e","2026-12-10",100,"receita","Pix Leo")]),base=()=>({bancos:[{id:"c6",nome:"C6",saldoInicial:0},bra()],transacoes:[]});
  const lan=(b,id,p)=>lancamentosDoBanco(b,p.bancos.find(x=>x.id===id),p,HJ);
  // 1) marcou "foi para Bradesco" no C6: cria as duas pontas; o Bradesco reconhece a dele
  let p=base(),r=lan(ca,"c6",p);p=fecharSaldo(ca,importa(p,"c6",r.novos.map(i=>({...i,mov:{alvo:"b:bra"}}))),"c6",r.inicio);
  assert.equal(p.transacoes.length,2);r=lan(cb,"bra",p);assert.deepEqual([r.nova,r.novos.length],[true,0]);
  p=fecharSaldo(cb,p,"bra",r.inicio);assert.deepEqual([salB(p,"c6"),salB(p),p.transacoes.length],[900,100,2]);
  // 2) importou os dois lados sem ligar: cada conta certa, categoria interna nos dois
  p=base();for(const [b,id] of [[ca,"c6"],[cb,"bra"]]){r=lan(b,id,p);p=fecharSaldo(b,importa(p,id,categorizarItens(r.novos.map(i=>({...i,proprio:true})),{transacoes:[],catD:["Outros"],catR:["Outros"]})),id,r.inicio);}
  assert.deepEqual([salB(p,"c6"),salB(p),p.transacoes.length,p.transacoes.every(t=>CAT_INTERNAS.includes(t.categoria))],[900,100,2,true]);
});

// Caso real do Leo (01/01/2027): XP mandou "BANCO VOTORANTIM", o app tinha "CDB Banco BV". Ia entrar em dobro.
test("BV e Votorantim são o mesmo banco: corrige o que já existe, não coloca outro", ()=>{
  const v=()=>B("vt",1028.5,{nome:"CDB - BANCO VOTORANTIM S.A.",aplicado:1000,inicio:"2026-10-13",taxa:100.5,fixa:0,vencimento:"2027-10-13"});
  for(const conta of [null,"xp"]){
    const meu=invA("bv",{aplicado:1000,data:"2026-10-14",vencimento:"2027-10-12",descricao:"CDB Banco BV",bancoId:conta,pctIndice:110});
    const a=ana([cx("i6",[B7457()]),cx("ix",[v()])],[novo(),meu],{vinculos:[{id:"ix",bancoId:"xp"}]});
    assert.deepEqual(a.plano.map(x=>[x.tipo,x.app?.id,x.difere?.map(d=>d.campo)]),[["corrigir","bv",["taxa"]]],String(conta));
  }
  // cadastrado na conta errada: não corrige sozinho, mas avisa
  const c=ana([cx("i6",[B7457()]),cx("ix",[v()])],[novo(),invA("bv",{aplicado:1000,data:"2026-10-14",descricao:"CDB Banco BV",bancoId:"c6",pctIndice:110})],{vinculos:[{id:"ix",bancoId:"xp"}]});
  assert.deepEqual(c.plano.map(x=>[x.tipo,x.parecido?.id]),[["adicionar","bv"]]);
});
test("nome de banco desconhecido com o mesmo valor e data: avisa em vez de colocar direto", ()=>{
  const b=B("q",1010,{nome:"CDB - BANCO RAZAO SOCIAL S.A.",aplicado:1000,inicio:"2026-10-13",taxa:120,fixa:0}),meu=k=>invA("m",{aplicado:1000,data:"2026-10-14",descricao:"CDB Banco Marca",...k}),f=i=>planoBanco(cmpDe([i],[b]),{contaId:"c6"}).map(x=>[x.tipo,x.parecido?.id]);
  assert.deepEqual(f(meu()),[["adicionar","m"]]);assert.deepEqual(f(meu({data:"2026-10-25"})),[["adicionar",undefined]]);assert.deepEqual(f(meu({aplicado:1100})),[["adicionar",undefined]]);
});
test("duas contas na mesma conexão (XP): soma os saldos e tira o que só passou de uma para a outra", ()=>{
  const dig=contaPl(0,[L("d1","2026-12-05",300,"receita","Pix"),L("d2","2026-12-05",300,"despesa","Para investimento"),L("d3","2026-12-28",4)]),inv=contaPl(6.42,[L("i1","2026-12-06",300,"receita","Da digital"),L("i2","2026-12-10",290,"despesa","Compra"),{...L("i3","2026-12-30",4,"receita"),pendente:true}]);
  const c=contaCorrente([bancoOk([],{contas:[dig,inv]})]);
  assert.deepEqual([c.saldo,c.somadas,c.lancamentos.map(x=>x.id).sort()],[6.42,2,["d3","i2","i3",...["d1"]].sort()]);
  // duas saídas iguais e uma entrada só: a segunda saiu de verdade
  const k=contaCorrente([bancoOk([],{contas:[contaPl(0,[L("s1","2026-12-05",50),L("s2","2026-12-05",50)]),contaPl(1,[L("e1","2026-12-05",50,"receita")])]})]);assert.deepEqual(k.lancamentos.map(x=>x.id),["s2"]);
  const r=lancamentosDoBanco([bancoOk([],{contas:[dig,inv]})],bra(),{transacoes:[]},HJ);assert.deepEqual([r.nova,r.saldoBanco,r.novos.length,r.atualizado],[true,6.42,3,"2026-12-31T06:52:00Z"]);
});
