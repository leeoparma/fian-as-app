import {test} from "node:test";
import assert from "node:assert/strict";
import {mesclar3,criarSync,canon} from "../src/sync.mjs";

const chaves={dados:i=>"d:"+i,ts:i=>"t:"+i,base:i=>"b:"+i,pend:i=>"p:"+i};
const cl=o=>JSON.parse(JSON.stringify(o));
const tx=(id,valor=10)=>({id,valor,tipo:"despesa",data:"2026-12-01"});
const perfil=(...t)=>({br:{transacoes:t,bancos:[{id:"b1",nome:"C6"}]}});
function mundo(ini){
  const n={row:ini?{data:cl(ini),ts:1000}:null,rel:1000,fora:false,loads:0,saves:0};
  const chk=()=>{if(n.fora)throw new Error("offline");};
  n.api={ts:async()=>{chk();return n.row?n.row.ts:null;},load:async()=>{chk();n.loads++;return n.row?cl(n.row):null;},
    save:async(id,d)=>{chk();n.saves++;n.row={data:cl(d),ts:++n.rel};return n.row.ts;}};
  return n;
}
function disco(){const m=new Map();return {m,get:k=>m.has(k)?JSON.parse(m.get(k)):null,set:(k,v)=>{m.set(k,JSON.stringify(v));return true;},del:k=>m.delete(k)};}
const app=(ls,n,op={})=>criarSync({ls,nuvem:n.api,vazio:{},chaves,...op});
const ids=d=>d.br.transacoes.map(t=>t.id).sort();
const add=(s,t)=>{const a=s.abrir("u");s.registrar("u",{...a,br:{...a.br,transacoes:[...a.br.transacoes,t]}});};

test("BUG DO LEO: lança e fecha antes do save → ao reabrir o lançamento está lá e sobe", async()=>{
  const n=mundo(perfil(tx("a"))),ls=disco();
  const s1=app(ls,n);await s1.sincronizar("u");
  add(s1,tx("novo"));                      // fechou o app aqui: nenhum save saiu
  const s2=app(ls,n);
  assert.deepEqual(ids(s2.abrir("u")),["a","novo"]);
  await s2.sincronizar("u");
  assert.deepEqual(ids(s2.abrir("u")),["a","novo"]);
  assert.deepEqual(ids(n.row.data),["a","novo"]);
});
test("nuvem fora do ar: edição sobrevive a várias reaberturas", async()=>{
  const n=mundo(perfil(tx("a"))),ls=disco();
  const s=app(ls,n);await s.sincronizar("u");n.fora=true;add(s,tx("x"));
  await assert.rejects(s.sincronizar("u"));
  for(let i=0;i<3;i++){const r=app(ls,n);r.abrir("u");await assert.rejects(r.sincronizar("u"));assert.ok(r.temPendente("u"));}
  n.fora=false;const f=app(ls,n);await f.sincronizar("u");
  assert.deepEqual(ids(n.row.data),["a","x"]);assert.equal(f.temPendente("u"),false);
});
test("dois aparelhos lançam ao mesmo tempo: os dois sobrevivem, nos dois", async()=>{
  const n=mundo(perfil(tx("a"))),A=app(disco(),n),B=app(disco(),n);
  await A.sincronizar("u");await B.sincronizar("u");
  add(A,tx("leo"));add(B,tx("carol"));
  await A.sincronizar("u");await B.sincronizar("u");await A.sincronizar("u");
  for(const d of [n.row.data,A.abrir("u"),B.abrir("u")])assert.deepEqual(ids(d),["a","carol","leo"]);
});
test("aparelho parado há meses não atropela a nuvem ao editar antes de carregar", async()=>{
  const n=mundo(perfil(tx("a"))),lsV=disco(),V=app(lsV,n);await V.sincronizar("u");
  const A=app(disco(),n);await A.sincronizar("u");add(A,tx("recente"));await A.sincronizar("u");
  const V2=app(lsV,n);V2.abrir("u");add(V2,tx("rec"));await V2.sincronizar("u");
  assert.deepEqual(ids(n.row.data),["a","rec","recente"]);
});
test("aparelho novo (cache vazio) que edita antes de carregar NÃO zera a nuvem", async()=>{
  const n=mundo(perfil(tx("a"),tx("b"))),s=app(disco(),n);
  s.abrir("u");s.registrar("u",{br:{historico:[{mes:"2026-12",patrimonio:0}]}});
  await s.sincronizar("u");
  assert.deepEqual(ids(n.row.data),["a","b"]);
});
test("apagar em um aparelho apaga no outro e não ressuscita", async()=>{
  const n=mundo(perfil(tx("a"),tx("b"))),A=app(disco(),n),B=app(disco(),n);
  await A.sincronizar("u");await B.sincronizar("u");
  A.registrar("u",perfil(tx("a")));await A.sincronizar("u");
  add(B,tx("c"));await B.sincronizar("u");await A.sincronizar("u");
  assert.deepEqual(ids(A.abrir("u")),["a","c"]);assert.deepEqual(ids(B.abrir("u")),["a","c"]);
});
test("editar durante o envio: a segunda edição também sobe", async()=>{
  const n=mundo(perfil(tx("a"))),s=app(disco(),n);await s.sincronizar("u");
  add(s,tx("1"));const orig=n.api.save;let uma=true;
  n.api.save=async(i,d)=>{const r=await orig(i,d);if(uma){uma=false;add(s,tx("2"));}return r;};
  await s.sincronizar("u");
  assert.deepEqual(ids(n.row.data),["1","2","a"]);assert.equal(s.temPendente("u"),false);
});
test("primeira abertura na versão nova: cache antigo com edição não enviada é preservado", async()=>{
  const n=mundo(perfil(tx("a"))),ls=disco();
  ls.set("d:u",perfil(tx("a"),tx("preso")));ls.set("t:u","1000");
  await app(ls,n).sincronizar("u");
  assert.deepEqual(ids(n.row.data),["a","preso"]);
});
test("primeira abertura na versão nova: cache antigo ATRASADO recebe a nuvem", async()=>{
  const n=mundo(perfil(tx("a"),tx("z"))),ls=disco();
  ls.set("d:u",perfil(tx("a")));ls.set("t:u","500");
  const s=app(ls,n);await s.sincronizar("u");
  assert.deepEqual(ids(s.abrir("u")),["a","z"]);assert.equal(n.saves,0);
});
test("egress: sem mudança, consulta só o carimbo (nenhum load, nenhum save)", async()=>{
  const n=mundo(perfil(tx("a"))),s=app(disco(),n);await s.sincronizar("u");
  n.loads=0;n.saves=0;for(let i=0;i<5;i++)await s.sincronizar("u");
  assert.equal(n.loads,0);assert.equal(n.saves,0);
  add(s,tx("b"));await s.sincronizar("u");await s.sincronizar("u");
  assert.equal(n.loads,0);assert.equal(n.saves,1);
});
test("disco cheio: avisa e mantém em memória para subir", async()=>{
  const n=mundo(perfil(tx("a"))),ls=disco(),est=[];const s=app(ls,n,{aoEstado:e=>est.push(e)});
  await s.sincronizar("u");ls.set=()=>false;add(s,tx("b"));
  assert.ok(est.includes("disco"));await s.sincronizar("u");assert.deepEqual(ids(n.row.data),["a","b"]);
});
test("troca de conta: dado de uma nunca vai para a outra", async()=>{
  const n=mundo(perfil(tx("a"))),s=app(disco(),n);await s.sincronizar("u");add(s,tx("x"));
  let id=null;const o=n.api.save;n.api.save=async(i,d)=>{id=i;return o(i,d);};
  const p=s.sincronizar("u");s.abrir("outro");await p.catch(()=>{});
  assert.ok(id===null||id==="u");
});
test("mesclar3: campos diferentes do mesmo registro somam; ordem de chave não é mudança", ()=>{
  const b={id:1,preco:10,qtd:5};
  assert.deepEqual(mesclar3([b],[{...b,preco:11}],[{...b,qtd:8}]),[{id:1,preco:11,qtd:8}]);
  const nuv=[{qtd:5,preco:10,id:1}];assert.equal(canon(mesclar3([b],[b],nuv)),canon([b]));
});
test("mesclar3: ativo apagado não volta só porque o outro aparelho atualizou o preço", ()=>{
  assert.deepEqual(mesclar3([{id:1,p:1}],[],[{id:1,p:2}]),[]);
});
test("mesclar3: aportes sem id dos dois lados são somados", ()=>{
  const a={data:"2026-01-01",quantidade:1},b={data:"2026-02-01",quantidade:2},c={data:"2026-03-01",quantidade:3};
  assert.equal(mesclar3([a],[a,b],[a,c]).length,3);
});
