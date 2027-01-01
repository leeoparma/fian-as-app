import {conciliar,itensDoBanco} from "./extrato.mjs";
import {saldoBanco,CAT_INTERNAS} from "./calc.mjs";
// Compara a renda fixa do app com a do banco (Pluggy). Só leitura, nada é gravado.
const dias=(a,b)=>Math.abs(Date.UTC(+a.slice(0,4),a.slice(5,7)-1,+a.slice(8,10))-Date.UTC(+b.slice(0,4),b.slice(5,7)-1,+b.slice(8,10)))/864e5;
const c2=v=>Math.round(v*100)/100,ehNum=Number.isFinite,data=s=>/^\d{4}-\d{2}-\d{2}/.test(s||"");
// Taxa num formato só. Na Pluggy, "IPCA + 6" vem rate 100 + fixedAnnualRate 6.
export function taxaBanco(x){
  const i=String(x.indice||"").toUpperCase(),ind=/CDI|^DI$/.test(i)?"CDI":/IPCA/.test(i)?"IPCA":/SELIC/.test(i)?"SELIC":!i&&ehNum(x.fixa)?"Prefixado":null;
  if(!ind)return null;
  if(ind==="Prefixado")return{ind,modo:"soma",v:x.fixa};
  if(ehNum(x.fixa)&&x.fixa>0)return{ind,modo:"soma",v:x.fixa};
  return ehNum(x.taxa)&&x.taxa>0?{ind,modo:"pct",v:x.taxa}:{ind,modo:null,v:null};
}
export function taxaApp(inv){
  const ind=/selic/i.test(inv.indice||"")?"SELIC":inv.indice||"CDI",n=v=>{const x=parseFloat(v);return ehNum(x)?x:null;};
  return ind==="Prefixado"||inv.rfTipo!=="pct"?{ind,modo:"soma",v:n(inv.taxaRF)??0}:{ind,modo:"pct",v:n(inv.pctIndice)??100};
}
// Quanto os dois parecem o mesmo ativo. null = não podem ser.
export function semelhanca(app,b){
  const ta=taxaApp(app),tb=taxaBanco(b);let p=0;
  if(tb){
    if(ta.ind!==tb.ind)return null;
    p+=1;
    if(tb.modo){if(ta.modo!==tb.modo||Math.abs(ta.v-tb.v)>0.011)return null;p+=2;}
  }
  if(data(app.vencimento)&&data(b.vencimento)){if(dias(app.vencimento,b.vencimento)>3)return null;p+=3;}
  if(data(app.data)&&data(b.inicio)){const d=dias(app.data,b.inicio);if(d<=3)p+=3;else if(d>31)p-=2;}
  if(ehNum(app.aplicado)&&app.aplicado>0&&ehNum(b.aplicado)&&b.aplicado>0){const r=Math.abs(app.aplicado-b.aplicado)/b.aplicado;if(r<=0.005)p+=3;else if(r>0.2)p-=2;}
  return p;
}
// Campo a campo: o que bate e o que difere entre o cadastro e o banco.
const txTaxa=t=>!t?null:t.modo==="pct"?`${String(t.v).replace(".",",")}% ${t.ind}`:t.modo?(t.ind==="Prefixado"?`${String(t.v).replace(".",",")}% ao ano`:`${t.ind} + ${String(t.v).replace(".",",")}%`):t.ind;
export function campos(app,b){
  const ta=taxaApp(app),tb=taxaBanco(b),out=[],pr=(campo,a,x,ok)=>out.push({campo,app:a,banco:x,ok});
  if(ehNum(app.aplicado)&&ehNum(b.aplicado)&&b.aplicado>0)pr("valor aplicado",app.aplicado,b.aplicado,Math.abs(app.aplicado-b.aplicado)/b.aplicado<=0.005);
  if(data(app.data)&&data(b.inicio))pr("data da compra",app.data,b.inicio,dias(app.data,b.inicio)<=3);
  if(data(app.vencimento)&&data(b.vencimento))pr("vencimento",app.vencimento,b.vencimento,dias(app.vencimento,b.vencimento)<=3);
  if(tb?.modo)pr("taxa",txTaxa(ta),txTaxa(tb),ta.ind===tb.ind&&ta.modo===tb.modo&&Math.abs(ta.v-tb.v)<=0.011);
  return out;
}
// "CDB Banco BV" nunca é um CDB do C6, mesmo com valor e data iguais. Só vale se os dois nomes dizem o banco.
// Marca e razão social do MESMO banco: a XP manda "BANCO VOTORANTIM", o cadastro diz "Banco BV" (caso real, 01/01/2027).
const MARCAS={votorantim:"bv"};
const nomeBanco=n=>{const x=/\bbanco\s+([^\s/.,-]+)/i.exec(n||"")?.[1].toLowerCase();return MARCAS[x]||x;};
const outroBanco=(a,b)=>{const x=nomeBanco(a.descricao),y=nomeBanco(b.nome);return!!x&&!!y&&x!==y;};
// As duas contas são conhecidas e diferentes: C6 e XP podem ter CDBs parecidos.
const outraConta=(a,b)=>!!a.bancoId&&!!b.contaId&&a.bancoId!==b.contaId,mesmaConta=(a,b)=>!!b.contaId&&a.bancoId===b.contaId?1:0;
// Aí só casa se TUDO bater, com o valor aplicado junto (conta escolhida errada no cadastro).
const tudoIgual=(a,b)=>{const c=campos(a,b);return c.some(x=>x.campo==="valor aplicado")&&c.every(x=>x.ok);};
// Parece o mesmo, com algum campo diferente: precisa do valor aplicado mais um, ou data e taxa.
function pareceMesmo(a,b){
  const c=campos(a,b),ok=n=>c.some(x=>x.campo===n&&x.ok),n=c.filter(x=>x.ok).length;
  return n>=2&&(ok("valor aplicado")||(ok("data da compra")&&ok("taxa")))?n:0;
}
export const MINIMO=5; // taxa igual sozinha (3) não basta: vários CDBs têm a mesma
export function compararRF(ativos,investimentos){
  // tipo ausente entra: melhor mostrar a mais do que sumir com um CDB em silêncio
  const banco=(investimentos||[]).filter(x=>(x.tipo==="FIXED_INCOME"||!x.tipo)&&(ehNum(x.bruto)||ehNum(x.liquido))&&!((x.bruto||0)===0&&(x.liquido||0)===0));
  const vBanco=x=>ehNum(x.bruto)?x.bruto:x.liquido,op=[];
  (ativos||[]).forEach((a,i)=>banco.forEach((b,j)=>{const s=semelhanca(a,b);if(s!==null&&s>=MINIMO&&(!outraConta(a,b)||tudoIgual(a,b)))op.push({i,j,s,m:mesmaConta(a,b),d:Math.abs(a.valor-vBanco(b))});}));
  op.sort((x,y)=>y.s-x.s||y.m-x.m||x.d-y.d);
  const ua=new Set(),ub=new Set(),pares=[];
  for(const o of op){if(ua.has(o.i)||ub.has(o.j))continue;ua.add(o.i);ub.add(o.j);const a=ativos[o.i],b=banco[o.j];pares.push({app:a,banco:b,dif:c2(vBanco(b)-a.valor),semBruto:!ehNum(b.bruto)});}
  const op2=[];
  (ativos||[]).forEach((a,i)=>{if(!ua.has(i))banco.forEach((b,j)=>{if(ub.has(j)||outroBanco(a,b)||outraConta(a,b))return;const n=pareceMesmo(a,b);if(n)op2.push({i,j,n,m:mesmaConta(a,b),d:Math.abs(a.valor-vBanco(b))});});});
  op2.sort((x,y)=>y.n-x.n||y.m-x.m||x.d-y.d);
  for(const o of op2){if(ua.has(o.i)||ub.has(o.j))continue;ua.add(o.i);ub.add(o.j);const a=ativos[o.i],b=banco[o.j];pares.push({app:a,banco:b,dif:c2(vBanco(b)-a.valor),semBruto:!ehNum(b.bruto)});}
  // O dado do banco costuma ser da véspera (às vezes de sexta): até ~2 dias de juros não é erro.
  for(const p of pares){p.difere=campos(p.app,p.banco).filter(x=>!x.ok);p.normal=Math.abs(p.dif)<=Math.max(1,vBanco(p.banco)*0.0012);}
  pares.sort((x,y)=>Math.abs(y.dif)-Math.abs(x.dif));
  const soma=l=>c2(l.reduce((t,v)=>t+v,0));
  return{pares,soApp:(ativos||[]).filter((_,i)=>!ua.has(i)),soBanco:banco.filter((_,j)=>!ub.has(j)),difPares:soma(pares.map(p=>p.dif)),
    totalApp:soma((ativos||[]).map(a=>a.valor)),totalBanco:soma(banco.map(vBanco))};
}

// ── Do banco para o cadastro, só quando o usuário toca (31/12/2026) ──────────
// Campos do ativo no formato que saveInv grava. null = o banco não mandou o
// suficiente (sem taxa, valor ou data): cadastrar à mão, nunca completar com chute.
export function dadosDoBanco(b){
  const t=taxaBanco(b);
  if(!t?.modo||!(b.aplicado>0)||!data(b.inicio))return null;
  const pct=t.modo==="pct";
  return{valorInvestido:b.aplicado,valor:b.aplicado,data:b.inicio,vencimento:data(b.vencimento)?b.vencimento:"",indice:t.ind==="SELIC"?"Selic":t.ind,rfTipo:pct?"pct":"mais",pctIndice:pct?t.v:100,taxaRF:pct?0:t.v};
}
const CAMPOS={"valor aplicado":["valorInvestido","valor"],"data da compra":["data"],"vencimento":["vencimento"],"taxa":["indice","rfTipo","pctIndice","taxaRF"]};
// Só os campos que diferem, para não regravar o que já estava certo.
export function correcaoDoBanco(b,difere){
  const d=dadosDoBanco(b);if(!d)return null;
  return Object.fromEntries(difere.flatMap(x=>CAMPOS[x.campo]||[]).map(k=>[k,d[k]]));
}
export function nomeDoBanco(b){
  const n=String(b.nome||"Renda fixa").replace(/\s*-\s*BANCO\s+/i," ").replace(/\s+S\.?\s?A\.?\s*$/i,"").trim(),t=txTaxa(taxaBanco(b));
  return t?`${n} ${t}`:n;
}

// ── Comparar no MESMO DIA (31/12/2026) ───────────────────────────────────────
// O banco manda o valor de um dia anterior; o app calcula o de hoje. Aqui o dia do
// banco é descoberto: UM dia só para todos, o que faz mais CDBs baterem no centavo.
// Menos de 3 batendo pode ser coincidência → devolve cmp sem mexer (compara com hoje).
// O C6 corta os centavos em vez de arredondar (7.608,878 → 7.608,87).
const corta=v=>Math.floor(v*100+1e-6)/100,igual=(x,y)=>Math.abs(x-y)<0.005;
export function naDataDoBanco(cmp,valorEm,hoje,voltar=10){
  let dia=null,melhor=2;
  for(let n=0;n<=voltar;n++){
    const d=new Date(Date.UTC(+hoje.slice(0,4),hoje.slice(5,7)-1,+hoje.slice(8,10)-n)).toISOString().slice(0,10);
    const k=cmp.pares.filter(p=>!p.semBruto&&p.banco.bruto>p.banco.aplicado&&igual(corta(valorEm(p.app.id,d)),p.banco.bruto)).length;
    if(k>melhor){melhor=k;dia=d;}
  }
  if(!dia)return{...cmp,dia:null,iguais:0};
  const pares=cmp.pares.map(p=>{
    const v=corta(valorEm(p.app.id,dia)),b=p.semBruto?p.banco.liquido:p.banco.bruto,dif=c2(b-v);
    return{...p,app:{...p.app,valor:v},dif,normal:Math.abs(dif)<=Math.max(1,b*0.0012)};
  }).sort((x,y)=>Math.abs(y.dif)-Math.abs(x.dif));
  return{...cmp,pares,dia,iguais:pares.filter(p=>igual(p.dif,0)).length,difPares:c2(pares.reduce((t,p)=>t+p.dif,0))};
}

// ── Um botão só (01/01/2027) ─────────────────────────────────────────────────
// O mesmo dinheiro com cadastro diferente: valor a até 1%, compra a até 31 dias, mesmo índice.
const gemeo=(a,b)=>ehNum(a.aplicado)&&b.aplicado>0&&Math.abs(a.aplicado-b.aplicado)/b.aplicado<=0.01&&data(a.data)&&data(b.inicio)&&dias(a.data,b.inicio)<=31&&taxaApp(a).ind===taxaBanco(b)?.ind;
const mesmaCompra=(a,b)=>ehNum(a.aplicado)&&b.aplicado>0&&Math.abs(a.aplicado-b.aplicado)/b.aplicado<=0.01&&data(a.data)&&data(b.inicio)&&dias(a.data,b.inicio)<=5;
// O que falta para o app ficar igual ao banco. Banco respondeu pela metade → nada é sugerido.
// Ativo que só está no app e não é repetido (outro banco, resgatado) nunca entra na lista.
// Com mais de um banco: `contaDe(b)` = conta do app daquela conexão; `pula(b)` = conexão da qual nada se sugere.
export function planoBanco(cmp,{contaId=null,incompleto=false,fora=[],contaDe=()=>contaId,pula=()=>false}={}){
  if(incompleto)return[];
  const itens=[],usados=new Set(),livre=(a,b)=>!usados.has(a.id)&&(!a.bancoId||!contaDe(b)||a.bancoId===contaDe(b)),de=b=>({conexao:b.conexao,contaId:contaDe(b)});
  for(const p of cmp.pares)if(!pula(p.banco)&&p.difere.length&&dadosDoBanco(p.banco))itens.push({...de(p.banco),tipo:"corrigir",id:`c_${p.app.id}`,app:p.app,banco:p.banco,difere:p.difere});
  for(const b of cmp.soBanco){
    if(pula(b)||!dadosDoBanco(b))continue;
    const a=cmp.soApp.find(x=>livre(x,b)&&!outroBanco(x,b)&&gemeo(x,b));
    if(a){usados.add(a.id);itens.push({...de(b),tipo:"corrigir",id:`c_${a.id}`,app:a,banco:b,difere:campos(a,b).filter(c=>c.app!==c.banco)});}
    else if(!fora.includes(b.id)){
      // Mesmo valor e quase a mesma data de um que está só no app: pode ser o mesmo, com nome de banco ou conta diferente.
      // Não dá para conhecer toda marca de banco, então a tela avisa e deixa desmarcado: a dúvida nunca vira CDB em dobro.
      const parecido=cmp.soApp.find(x=>!usados.has(x.id)&&((!livre(x,b)&&!outroBanco(x,b)&&gemeo(x,b))||mesmaCompra(x,b)));
      itens.push({...de(b),tipo:"adicionar",id:`a_${b.id}`,banco:b,...(parecido?{parecido}:{})});
    }
  }
  for(const a of cmp.soApp){
    const p=cmp.pares.find(x=>!pula(x.banco)&&livre(a,x.banco)&&!outroBanco(a,x.banco)&&gemeo(a,x.banco));
    if(p)itens.push({...de(p.banco),tipo:"tirar",id:`t_${a.id}`,app:a,fica:p.app});
  }
  return itens;
}
// {tira,muda,novos,tx,tiraTx}: serve para aplicar e, invertido, para desfazer.
export function aplicarAjustes(d,m){
  const muda=new Map(m.muda.map(i=>[i.id,i])),tira=new Set(m.tira),tiraTx=new Set(m.tiraTx);
  return{...d,investimentos:[...d.investimentos.filter(i=>!tira.has(i.id)).map(i=>muda.get(i.id)||i),...m.novos],transacoes:[...d.transacoes.filter(t=>!tiraTx.has(t.id)),...m.tx]};
}
// Repetido que sai: fica UMA saída na conta. Se só o antigo tinha, ela passa para o que fica.
export function montarAjustes(itens,d,{contaId=null,debitar=false,novoId,valorDe}){
  const muda=new Map(),novos=[],tira=[],tx=[],tiraTx=[],acha=id=>muda.get(id)||d.investimentos.find(i=>i.id===id);
  const conta=(i,b)=>{const v=valorDe(i,b);return{...i,valorAtual:v,lucro:v-i.valorInvestido};};
  for(const x of itens){
    if(x.tipo==="corrigir"){const a=acha(x.app.id),c=correcaoDoBanco(x.banco,x.difere);if(a&&c)muda.set(a.id,conta({...a,...c},x.banco));}
    else if(x.tipo==="adicionar"){
      const cId=x.contaId!==undefined?x.contaId:contaId,i=conta({id:novoId(),tipo:"Renda Fixa",ticker:"",quantidade:1,precoMedio:0,...dadosDoBanco(x.banco),descricao:nomeDoBanco(x.banco),bancoId:cId},x.banco);
      if(debitar&&cId){i.aplicacaoTxId=novoId();tx.push({id:i.aplicacaoTxId,tipo:"despesa",descricao:`Aplicação: ${i.descricao}`,valor:i.valorInvestido,categoria:"Aplicação",data:i.data,bancoId:cId});}
      novos.push(i);
    }else{
      const a=acha(x.app.id),f=acha(x.fica.id);if(!a||!f)continue;
      tira.push(a.id);
      if(a.aplicacaoTxId){if(f.aplicacaoTxId)tiraTx.push(a.aplicacaoTxId);else muda.set(f.id,{...f,aplicacaoTxId:a.aplicacaoTxId});}
    }
  }
  const de=id=>d.investimentos.find(i=>i.id===id);
  return{faz:{tira,muda:[...muda.values()],novos,tx,tiraTx},
    volta:{tira:novos.map(i=>i.id),muda:[...muda.keys()].map(de),novos:tira.map(de),tx:d.transacoes.filter(t=>tiraTx.includes(t.id)),tiraTx:tx.map(t=>t.id)}};
}

// Tudo que a tela e o aviso precisam, numa conta só. `fora` = ids do banco que o
// usuário resgatou ou apagou no app: o banco ainda os mostra por alguns dias.
// `vinculos` (perfil.bancoConexoes) = [{id da conexão, bancoId da conta do app}]. Sem vínculo, a conta é
// descoberta pelos CDBs que casaram; cada conta do app fica com UMA conexão só.
export function analisarBanco(bancos,ativos,{contas=[],fora=[],vinculos=[],agora=Date.now()}={}){
  const ids=bancos.map((b,i)=>b.id||`c${i}`),existe=id=>(contas||[]).some(c=>c.id===id),contaDe=new Map(),pega=(cx,c)=>{if(!contaDe.has(cx)&&existe(c)&&![...contaDe.values()].includes(c))contaDe.set(cx,c);};
  for(const v of vinculos||[])if(ids.includes(v.id))pega(v.id,v.bancoId);
  const ligadas=new Set(contaDe.keys()),compara=()=>compararRF(ativos,bancos.flatMap((b,i)=>b.investimentos.map(x=>({...x,conexao:ids[i],contaId:contaDe.get(ids[i])}))));
  let cmp=compara();const votos=new Map();
  for(const x of cmp.pares)if(x.app.bancoId){const k=JSON.stringify([x.banco.conexao,x.app.bancoId]);votos.set(k,(votos.get(k)||0)+1);}
  for(const[k]of[...votos].sort((a,b)=>b[1]-a[1]))pega(...JSON.parse(k));
  if(bancos.length>1)cmp=compara();
  const conexoes=bancos.map((b,i)=>{const t=Date.parse(b.atualizado||"");return{id:ids[i],banco:b,conta:(contas||[]).find(c=>c.id===contaDe.get(ids[i]))||null,ligada:ligadas.has(ids[i]),paradoDesde:ehNum(t)&&agora-t>5*864e5?new Date(t).toISOString():null};});
  const de=b=>conexoes.find(c=>c.id===b.conexao);
  // conexão com erro, ou sem conta quando há outras: nada é sugerido dela
  return{cmp,conexoes,comErro:bancos.filter(b=>!b.ok),
    plano:planoBanco(cmp,{fora,contaDe:b=>de(b).conta?.id||null,pula:b=>!de(b).banco.ok||(bancos.length>1&&!de(b).conta)}),
    escondidos:cmp.soBanco.filter(b=>fora.includes(b.id))};
}
// A parte da comparação que é de uma conexão só.
export function recorte(cmp,id){
  const pares=cmp.pares.filter(p=>p.banco.conexao===id);
  return{...cmp,pares,soBanco:cmp.soBanco.filter(b=>b.conexao===id),difPares:c2(pares.reduce((t,p)=>t+p.dif,0))};
}
// Código colado de qualquer jeito (com aspas, espaço ou texto em volta). null = não há código ali.
export const codigoConexao=t=>/[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}/i.exec(t||"")?.[0].toLowerCase()||null;
// Liga a conexão a uma conta do app. A conta sai da conexão que a tinha.
export function ligarConexao(lista,id,bancoId){
  const l=(lista||[]).map(c=>c.id!==id&&c.bancoId===bancoId?{...c,bancoId:null}:c);
  return l.some(c=>c.id===id)?l.map(c=>c.id===id?{...c,bancoId}:c):[...l,{id,bancoId}];
}

const atualizadoDe=bancos=>bancos.find(b=>b.ok&&b.contas.some(c=>c.tipo==="BANK"))?.atualizado;
// Uma conexão pode mandar mais de uma conta corrente (XP real, 01/01/2027: R$ 0,00 e R$ 6,42). No app é uma conta só: soma os
// saldos e junta os lançamentos. Dinheiro que só passou de uma para a outra sai da lista: não mudou o total.
export function contaCorrente(bancos){
  const cs=bancos.flatMap(b=>b.ok?b.contas:[]).filter(c=>c.tipo==="BANK"&&c.subtipo!=="SAVINGS_ACCOUNT"&&ehNum(c.saldo));
  if(!cs.length||bancos.filter(b=>b.ok).length>1&&cs.length>1||!cs.every(c=>Array.isArray(c.lancamentos)))return null;
  if(cs.length===1)return cs[0];
  const l=cs.flatMap((c,k)=>c.lancamentos.map(x=>({...x,k}))),fora=new Set();
  for(const a of l)if(a.tipo==="despesa"&&!a.pendente){const b=l.find(x=>!fora.has(x)&&x.k!==a.k&&!x.pendente&&x.tipo==="receita"&&cts(x.valor)===cts(a.valor)&&dias(x.data,a.data)<=1);if(b){fora.add(a);fora.add(b);}}
  return{...cs[0],saldo:cs.reduce((t,c)=>t+cts(c.saldo),0)/100,lancamentos:l.filter(x=>!fora.has(x)).map(({k,...x})=>x),desde:cs.map(c=>c.desde||"").sort().pop()||undefined,somadas:cs.length};
}
const cts=v=>Math.round(v*100),sinal=t=>(t.tipo==="receita"?1:-1)*cts(t.valor),somaS=l=>l.reduce((a,t)=>a+sinal(t),0);
const ultimaDe=l=>l.reduce((m,x)=>x.data>m?x.data:m,"")||null,doApp=(perfil,conta)=>(perfil.transacoes||[]).filter(t=>t.bancoId===conta.id&&data(t.data));
const menosDias=(d,n)=>new Date(Date.UTC(+d.slice(0,4),d.slice(5,7)-1,+d.slice(8,10)-n)).toISOString().slice(0,10);
// O SALDO do banco pode ser mais novo que a LISTA dele (01/01/2027: lista até 28/12, saldo recebido em 31/12).
// Procura o dia, entre o último da lista e o do recebimento, em que o app fecha no CENTAVO com esse saldo.
// Nenhum fecha → fica o último dia da lista, como antes: nunca escolhe o "mais perto".
function diaDoSaldo(saldo,totalApp,soltos,ultima,atualizado){
  const t=Date.parse(atualizado||""),max=Number.isNaN(t)?ultima:new Date(t-3*36e5).toISOString().slice(0,10);
  const em=d=>totalApp-somaS(soltos.filter(x=>x.data>d));
  return[ultima,...[...new Set(soltos.map(x=>x.data))].filter(d=>d>ultima&&d<=max).sort()].find(d=>em(d)===saldo)||ultima;
}
// Lançamentos do app que UM match de conciliar() consome: envio + taxa valem uma linha do banco.
function txsDoPar(m,livres){
  const t=livres.get(m.id);if(!t)return[];
  const g=t.transfId?[...livres.values()].filter(x=>x.transfId===t.transfId&&x.tipo===t.tipo&&x.data===t.data):[t];
  return g.length>1&&cts(m.valor)===g.reduce((a,x)=>a+cts(x.valor),0)?g:[t];
}
// Conta recém-criada no app: sem lançamentos, ou só com movimentos internos
// que o próprio app cria (ponta de transferência, compra de CDB ou ação), e sem saldo inicial.
const contaNova=(conta,txs)=>!conta.saldoAuto&&(!txs.length||(!conta.saldoInicial&&txs.every(t=>t.transfId||CAT_INTERNAS.includes(t.categoria))));
// Lançamentos da conta corrente que faltam no app. null = não dá para saber.
// Saldo comparado no MESMO DIA: o que você lançou depois do último dia que o banco mandou fica de fora.
// `avisar` só se importar APROXIMA do saldo do banco. Caso real (01/01/2027): 11 linhas sem par, mas a
// conta já estava a centavos do banco; importar levaria de 3,84 para -2.510,93.
// Nada antes do 1º lançamento da conta no app: o saldo inicial já contém esse passado.
// Exceção: conta nova traz 60 dias, e fecharSaldo() calcula o saldo inicial.
export function lancamentosDoBanco(bancos,conta,perfil,hoje=null){
  const c=contaCorrente(bancos);if(!conta||!c)return null;
  const txs=doApp(perfil,conta),fora=new Set(perfil.bancoLancFora||[]),nova=contaNova(conta,txs),corte=hoje?menosDias(hoje,60):"";
  const ini=nova?corte||c.desde||"":[conta.saldoAuto||txs.map(t=>t.data).sort()[0],corte].sort()[1];
  const todos=c.lancamentos,prontos=todos.filter(l=>!l.pendente),ultima=ultimaDe(prontos);
  const itens=itensDoBanco(prontos).filter(i=>i.data>=ini&&!fora.has(i.fitid)).sort((a,b)=>a.data<b.data?1:a.data>b.data?-1:0);
  const r=conciliar(itens,perfil.transacoes||[],conta.id),tem=i=>i.nivel==="certa"||i.nivel==="provavel",novos=r.filter(i=>!tem(i));
  const livres=new Map(txs.map(t=>[t.id,t]));for(const i of r)if(tem(i))txsDoPar(i.match,livres).forEach(t=>livres.delete(t.id));
  const atualizado=atualizadoDe(bancos)||null,diaSaldo=ultima&&diaDoSaldo(cts(c.saldo),cts(saldoBanco(conta,txs)),[...livres.values()],ultima,atualizado);
  const depois=ultima?somaS([...livres.values()].filter(t=>t.data>diaSaldo)):0;
  const saldoApp=(cts(saldoBanco(conta,txs))-depois)/100,dif=cts(c.saldo)-cts(saldoApp);
  // o saldo inicial é calculado pelo app (conta nova), e nada do app ficou sem par: não há "lançado de outro jeito"
  const calcula=nova||(!!conta.saldoAuto&&![...livres.values()].some(t=>t.data>=ini&&t.data<=ultima));
  return{itens,novos,saldoBanco:c.saldo,saldoApp,depois:depois/100,dif:dif/100,nova,calcula,inicio:ini,avisar:novos.length>0&&(calcula||Math.abs(dif-somaS(novos))<Math.abs(dif)),
    // para a tela explicar "está faltando o dia X": até onde o banco mandou e o que ele ainda processa
    ultima,diaSaldo,atualizado,
    processando:todos.filter(l=>l.pendente&&(!hoje||l.data<=hoje)).sort((a,b)=>a.data<b.data?1:-1)};
}
// De onde vem a diferença de saldo? Cada lançamento cai em UM grupo, e os grupos somam exatamente `dif`:
//   dif = centavos + soBanco - soApp + inicio      (tudo no dia `diaSaldo`; `depois` fica à parte)
export function conferirConta(bancos,conta,perfil){
  const c=contaCorrente(bancos);if(!conta||!c)return null;
  const txs=doApp(perfil,conta),prontos=c.lancamentos.filter(l=>!l.pendente),ultima=ultimaDe(prontos);if(!txs.length||!ultima)return null;
  const ini=[conta.saldoAuto||txs.map(t=>t.data).sort()[0],c.desde||prontos.map(l=>l.data).sort()[0]].sort()[1];
  const livres=new Map(txs.map(t=>[t.id,t])),centavos=[],outraData=[];let iguais=0;
  const par=(b,l)=>{l.forEach(t=>livres.delete(t.id));const d=sinal(b)-somaS(l);if(d)centavos.push({banco:b,app:l[0],varios:l.length>1,delta:d/100});else iguais++;};
  const resto=[];
  for(const i of conciliar(itensDoBanco(prontos).filter(i=>i.data>=ini),txs,conta.id)){const l=i.match?txsDoPar(i.match,livres):[];if(l.length)par(i,l);else resto.push(i);}
  const passo=(ok,peso,usa)=>{for(const b of [...resto]){const op=[...livres.values()].filter(t=>t.tipo===b.tipo&&ok(b,t));if(!op.length)continue;
    const t=op.reduce((m,x)=>peso(b,x)<peso(b,m)?x:m);resto.splice(resto.indexOf(b),1);usa(b,t);}};
  const dv=(b,t)=>Math.abs(cts(b.valor)-cts(t.valor));
  // valor digitado com centavos diferentes, depois mesmo valor em outra data
  passo((b,t)=>dias(b.data,t.data)<=3&&dv(b,t)<=100&&dv(b,t)<=cts(b.valor)*0.1,(b,t)=>dv(b,t)*10+dias(b.data,t.data),(b,t)=>par(b,[t]));
  passo((b,t)=>dv(b,t)===0&&dias(b.data,t.data)<=31,(b,t)=>dias(b.data,t.data),(b,t)=>{livres.delete(t.id);outraData.push({banco:b,app:t});});
  const L=[...livres.values()].sort((a,b)=>a.data<b.data?1:-1),antes=L.filter(t=>t.data<ini),diaSaldo=diaDoSaldo(cts(c.saldo),cts(saldoBanco(conta,txs)),L,ultima,atualizadoDe(bancos)),depois=L.filter(t=>t.data>diaSaldo),adiantados=L.filter(t=>t.data>ultima&&t.data<=diaSaldo),soApp=L.filter(t=>t.data>=ini&&t.data<=ultima);
  const soBanco=resto.sort((a,b)=>a.data<b.data?1:-1),saldoApp=cts(saldoBanco(conta,txs))-somaS(depois),dif=cts(c.saldo)-saldoApp;
  const delta=centavos.reduce((a,x)=>a+cts(x.delta),0);
  return{inicio:ini,ultima,diaSaldo,adiantados,saldoBanco:c.saldo,saldoApp:saldoApp/100,dif:dif/100,iguais,centavos,outraData,soBanco,soApp,depois,antes:antes.length,
    somas:{centavos:delta/100,soBanco:somaS(soBanco)/100,soApp:-somaS(soApp)/100,inicio:(dif-delta-somaS(soBanco)+somaS(soApp))/100}};
}
// Conta nova: saldo inicial = saldo do banco menos os lançamentos. `saldoAuto` (dia em que a conta começa) marca
// que foi o app quem calculou. Depois disso só recalcula se CADA lançamento tiver par dos dois lados; do contrário a
// diferença fica à vista, porque um saldo inicial que sempre fecha esconderia lançamento errado.
// Recalcular é preciso: o saldo que o banco manda pode já contar dias que a lista dele ainda não trouxe.
export function fecharSaldo(bancos,perfil,contaId,inicio=null){
  const conta=(perfil.bancos||[]).find(b=>b.id===contaId),c=contaCorrente(bancos);
  if(!conta||!c||!(conta.saldoAuto||inicio))return perfil;
  const primeira=!conta.saldoAuto,marcada={...conta,saldoAuto:conta.saldoAuto||inicio},x=conferirConta(bancos,marcada,perfil),fora=perfil.bancoLancFora||[];
  if(!primeira&&(!x||x.soApp.length||x.centavos.length||x.soBanco.some(l=>!fora.includes(l.fitid))))return perfil;
  const saldoInicial=(cts(+conta.saldoInicial||0)+(x?cts(x.dif):cts(c.saldo)-cts(saldoBanco(conta,perfil.transacoes))))/100;
  return{...perfil,bancos:perfil.bancos.map(b=>b.id===contaId?{...marcada,saldoInicial}:b)};
}
