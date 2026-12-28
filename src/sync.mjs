// ============================================================================
// Sincronização aparelho ⇄ nuvem — sem React, sem fetch, sem localStorage direto
// (tudo injetado), para poder ser testada em Node com aparelhos simulados.
//
// POR QUE EXISTE (28/12/2026, "fiz os lançamentos e perdi ao reabrir"):
// o modelo antigo decidia quem vencia por DATA do último save CONFIRMADO. Uma
// edição local não mudava essa data; se o app fechasse antes do save, ou se o
// save falhasse, a abertura seguinte via "nuvem = local" e a nuvem velha
// apagava a edição. O caminho inverso também existia: qualquer edição feita
// antes de a nuvem carregar (recorrência e foto mensal rodavam sozinhas no
// boot) empurrava o cache velho INTEIRO por cima do que outro aparelho salvou.
//
// Agora: (1) toda edição marca `pendente` no aparelho, na hora; (2) guardamos a
// BASE = última versão que aparelho e nuvem tinham em comum; (3) se a nuvem
// andou, juntamos as três versões registro a registro, em vez de escolher uma.
// ============================================================================

const ehObj=v=>!!v&&typeof v==="object"&&!Array.isArray(v);
// Compara DADO, não texto: chaves ordenadas (regra "Diff de JSON" do CLAUDE.md)
export const canon=o=>JSON.stringify(o,(k,v)=>ehObj(v)?Object.fromEntries(Object.keys(v).sort().map(x=>[x,v[x]])):v);
const igual=(a,b)=>a===b||canon(a)===canon(b);

function indexar(lista){
  const m=new Map();
  for(const x of lista){
    const k=ehObj(x)?(x.id!=null?"id:"+x.id:x.mes!=null?"mes:"+x.mes:x.ticker!=null&&x.quantidade==null?"tk:"+x.ticker:"v:"+canon(x)):"v:"+canon(x);
    let kk=k,n=1;while(m.has(kk))kk=k+"#"+(++n);   // repetidos legítimos continuam repetidos
    m.set(kk,x);
  }
  return m;
}
// Junção de 3 pontas. Regras: quem mudou vence quem não mudou; apagado em um
// lado fica apagado; os dois mudaram o MESMO campo → vence este aparelho.
export function mesclar3(base,local,nuvem){
  if(igual(local,nuvem))return local;
  if(igual(base,local))return nuvem;
  if(igual(base,nuvem))return local;
  if(Array.isArray(local)&&Array.isArray(nuvem)){
    const B=indexar(Array.isArray(base)?base:[]),L=indexar(local),N=indexar(nuvem);
    const out=[];
    for(const [k,l] of L){
      if(N.has(k))out.push(mesclar3(B.get(k),l,N.get(k)));
      else if(!B.has(k))out.push(l);               // criado aqui
    }                                              // (estava na base e sumiu da nuvem = apagado lá)
    for(const [k,n] of N)if(!L.has(k)&&!B.has(k))out.push(n); // criado no outro aparelho
    return out;
  }
  if(ehObj(local)&&ehObj(nuvem)){
    const b=ehObj(base)?base:{},out={};
    for(const k of new Set([...Object.keys(local),...Object.keys(nuvem)])){
      const v=mesclar3(b[k],local[k],nuvem[k]);
      if(v!==undefined)out[k]=v;
    }
    return out;
  }
  return local;
}

// ls: {get(k),set(k,v)->bool,del(k)} · nuvem: {ts(id)->ms|null, load(id)->{data,ts}|null, save(id,data)->ms}
export function criarSync({ls,nuvem,sanitizar=async(id,d)=>d,vazio={},aoMesclar=()=>{},aoEstado=()=>{},chaves}){
  const K=chaves,V=()=>typeof vazio==="function"?vazio():vazio;
  let S=null; // {id,local,base,baseTs,pend,seq,legado}
  let voo=null;

  function abrir(id){
    if(S&&S.id===id)return S.local;
    const local=ls.get(K.dados(id));
    if(!ehObj(local)){S={id,local:V(),base:V(),baseTs:0,pend:false,seq:0,legado:null};return S.local;}
    const b=ls.get(K.base(id));
    if(b&&ehObj(b.data))S={id,local,base:b.data,baseTs:b.ts||0,pend:!!ls.get(K.pend(id)),seq:0,legado:null};
    // Primeira abertura depois da atualização: não existe base gravada ainda
    else S={id,local,base:null,baseTs:0,pend:false,seq:0,legado:{inicial:local,ts:parseInt(ls.get(K.ts(id))||"0",10)||0}};
    return S.local;
  }
  function gravar(){
    // pendente e base ANTES dos dados: se o processo morrer no meio, o pior caso
    // é uma junção a mais, nunca uma edição esquecida
    let ok=ls.set(K.pend(S.id),S.pend?1:0);
    if(S.base)ok=ls.set(K.base(S.id),{ts:S.baseTs,data:S.base})&&ok;
    ok=ls.set(K.dados(S.id),S.local)&&ok;
    if(!ok)aoEstado("disco");
    return ok;
  }
  // Chamada a CADA edição, de forma síncrona
  function registrar(id,dados){
    abrir(id);
    S.local=dados;S.pend=true;S.seq++;
    if(gravar())aoEstado("pendente");
  }
  async function rodar(id){
    abrir(id);
    const s=S;
    const saiu=()=>S!==s;                          // trocou de conta no meio: aborta sem gravar
    for(let volta=0;volta<5;volta++){
      const ts=await nuvem.ts(id);
      if(saiu())return null;
      if(ts!=null&&(!s.base||ts!==s.baseTs)){
        const r=await nuvem.load(id);
        if(saiu())return null;
        if(r){
          if(s.legado){
            // sem base: se a nuvem não andou desde o último save deste aparelho,
            // o que está aqui é (nuvem + edições não enviadas) → base = nuvem
            s.base=s.legado.ts>=r.ts?r.data:s.legado.inicial;s.legado=null;
          }
          const antes=s.local,junto=mesclar3(s.base,antes,r.data);
          s.base=r.data;s.baseTs=r.ts;s.local=junto;
          s.pend=!igual(junto,r.data);
          gravar();
          if(junto!==antes)aoMesclar(id,antes,junto);
        }
      }else if(ts==null&&!s.base){s.base=V();s.legado=null;s.pend=true;}
      if(!s.pend)break;
      if(ts==null&&igual(s.local,V())){s.pend=false;break;} // conta nova sem nada: não cria linha vazia
      const seq=s.seq;
      aoEstado("salvando");
      const enviado=await sanitizar(id,s.local);
      const novoTs=await nuvem.save(id,enviado);
      if(saiu())return null;
      s.base=enviado;s.baseTs=novoTs;
      if(s.seq===seq)s.pend=false;                 // editou durante o envio → outra volta
      gravar();
      if(!s.pend)break;
    }
    aoEstado(s.pend?"pendente":"salvo");
    return s.local;
  }
  return {
    abrir,registrar,
    // Troca o estado sem ser edição do usuário (resultado de junção aplicado na tela)
    ajustar(id,dados){abrir(id);if(S.local===dados)return;S.local=dados;S.pend=true;S.seq++;gravar();},
    // Uma por vez: quem chega durante um envio espera e roda de novo
    sincronizar(id){
      const p=(voo||Promise.resolve()).catch(()=>{}).then(()=>rodar(id));
      voo=p;p.catch(()=>{}).then(()=>{if(voo===p)voo=null;});
      return p;
    },
    temPendente:id=>!!(S&&S.id===id?S.pend:ls.get(K.pend(id))),
    fechar(){S=null;},
  };
}
