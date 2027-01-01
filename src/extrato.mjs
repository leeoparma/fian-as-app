// ============================================================================
// Leitura de extrato bancário: OFX, CSV e PDF — funções puras, testadas em
// tests/extrato.test.mjs. Tudo roda NO APARELHO: nenhuma linha do extrato vai
// para IA nem para servidor (regra de segurança 4), e nenhum número é "lido"
// por modelo — sai do texto do arquivo por regra determinística.
// ============================================================================
const semAcento=s=>String(s||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"");
const p2=n=>String(n).padStart(2,"0");
const cent=v=>Math.round((v||0)*100);

// ── Texto do arquivo ─────────────────────────────────────────────────────────
// UTF-8 quando for UTF-8 válido; senão latin1 (OFX de banco BR). Antes era
// sempre latin1, e CSV em UTF-8 virava "PadarÃ­a".
export function decodificar(buf){
  try{return new TextDecoder("utf-8",{fatal:true}).decode(buf).replace(/^\ufeff/,"");}
  catch{return new TextDecoder("windows-1252").decode(buf);}
}

// ── Dinheiro ─────────────────────────────────────────────────────────────────
// Devolve número com sinal, ou null. O ÚLTIMO separador é o decimal.
export function lerValor(txt){
  let s=String(txt??"").replace(/[\s\u00a0]/g,"").replace(/[−–—]/g,"-");
  if(!/\d/.test(s))return null;
  let neg=/^\(.*\)$/.test(s)||/-/.test(s)||/\d(DR|D)$/i.test(s);
  s=s.replace(/[^\d.,]/g,"");
  const c=s.lastIndexOf(","),d=s.lastIndexOf("."),u=Math.max(c,d);
  if(u>=0){
    const casas=s.length-u-1,unico=(s.match(/[.,]/g)||[]).length===1;
    // "1.234" / "1,234" sozinho com 3 casas é milhar, não centavo
    if(casas===3&&(unico||c<0||d<0))s=s.replace(/[.,]/g,"");
    else s=s.slice(0,u).replace(/[.,]/g,"")+"."+s.slice(u+1);
  }
  const n=parseFloat(s);if(!Number.isFinite(n))return null;
  return neg?-n:n;
}

// ── Datas ────────────────────────────────────────────────────────────────────
const MES_TXT={jan:1,feb:2,fev:2,mar:3,apr:4,abr:4,may:5,mai:5,jun:6,jul:7,aug:8,ago:8,sep:9,set:9,oct:10,out:10,nov:11,dec:12,dez:12};
const MES_RE="(jan(?:uary|eiro)?|feb(?:ruary)?|fev(?:ereiro)?|mar(?:ch|co)?|apr(?:il)?|abr(?:il)?|may|maio?|june?|junho|july?|julho|aug(?:ust)?|ago(?:sto)?|sept?(?:ember)?|set(?:embro)?|oct(?:ober)?|out(?:ubro)?|nov(?:ember|embro)?|dec(?:ember)?|dez(?:embro)?)(?![a-z])\\.?";
const RE_ISO=/^(\d{4})[-\/](\d{1,2})[-\/](\d{1,2})(?!\d)/;
const RE_NUM=/^(\d{1,2})[\/\-.](\d{1,2})(?:[\/\-.](\d{4}|\d{2}))?(?![\d.,\/])/;
const RE_DMT=new RegExp("^(\\d{1,2})(?:st|nd|rd|th)?[\\s\\-\\/]*(?:de\\s+)?"+MES_RE+"(?:[\\s\\-\\/,]*(?:de\\s+)?(\\d{4}|\\d{2}(?=\\s|$)))?(?![\\da-z])","i");
const RE_MDT=new RegExp("^"+MES_RE+"\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s+(\\d{4}))?(?![\\d.,])","i");
const ano4=a=>a==null?null:+a<100?2000+ +a:+a;
function valida(a,m,d){if(!(m>=1&&m<=12&&d>=1&&d<=31))return false;return a==null||d<=new Date(a,m,0).getDate();}
// {a|null,m,d,len} no INÍCIO do texto. ordem: "dmy" | "mdy" (EUA)
export function lerData(txt,ordem="dmy"){
  const s=semAcento(txt);let r,o=null;
  if((r=s.match(RE_ISO)))o={a:+r[1],m:+r[2],d:+r[3]};
  else if((r=s.match(RE_NUM))){const [x,y]=[+r[1],+r[2]];o=ordem==="mdy"?{a:ano4(r[3]),m:x,d:y}:{a:ano4(r[3]),m:y,d:x};}
  else if((r=s.match(RE_DMT)))o={a:ano4(r[3]),m:MES_TXT[r[2].slice(0,3).toLowerCase()],d:+r[1]};
  else if((r=s.match(RE_MDT)))o={a:ano4(r[3]),m:MES_TXT[r[1].slice(0,3).toLowerCase()],d:+r[2]};
  if(!o||!valida(o.a,o.m,o.d))return null;
  return {...o,len:r[0].length};
}
const ymd=o=>`${o.a}-${p2(o.m)}-${p2(o.d)}`;
// Alguma data com dia>12 na posição "errada" prova a outra ordem
function detectarOrdem(textos,padrao){
  let dmy=0,mdy=0;
  for(const t of textos){const r=String(t).match(RE_NUM);if(!r)continue;if(+r[1]>12)dmy++;if(+r[2]>12)mdy++;}
  return dmy&&!mdy?"dmy":mdy&&!dmy?"mdy":padrao;
}

// ── Nome do estabelecimento ──────────────────────────────────────────────────
// "COMPRA CARTAO DEBITO 12/12 PADARIA DO ZE SAO PAULO BR" → "Padaria do Ze Sao Paulo"
const PREFIXOS=[
  /^(sa[ií]da|entrada|outros gastos|outros)\s+(pix\s+(?=pix|transf)|ted\s+(?=ted|transf)|(?=pix|ted|pagamento|compra|transf|cart|boleto|d[eé]bito))/i,
  /^(compra|pagto|pagamento|pgto|d[eé]b(ito)?|cr[eé]d(ito)?)\s+(com\s+|no\s+|em\s+|de\s+)?(cart[aã]o|cart\b|d[eé]bito|cr[eé]dito|visa|master(card)?|elo|electron|maestro)(\s+(de\s+)?(cr[eé]dito|d[eé]bito|visa|master(card)?|elo|virtual))*\s*[-:]?\s*/i,
  /^(compra|estorno)\s*[-:]\s*/i,
  /^(transfer[eê]ncia|transf\.?|pix|ted|doc)(?![a-zà-ú])\s*[-:]?\s*(enviad[ao]|recebid[ao]|transf(er[eê]ncia)?|qr\s?code|qrs|des|rem|pag(amento)?)?\s*(pelo pix|via pix|pix)?\s*(-\s*)?((para|de|do|da)\s*[-:]?\s+)?/i,
  /^(pagamento|pagto|pgto|pag)\s+(de\s+)?(boleto|conta|t[ií]tulo|fatura)?\s*(efetuado|de)?\s*[-:]?\s*/i,
  /^d[eé]bito autom[aá]tico\s*[-:]?\s*/i,
  /^(visa|mastercard|eftpos|debit card|debit|credit card|pos|card)\s+(debit\s+)?(purchase|authorisation|authorization|transaction|refund|payment)\s*(-\s*)?/i,
  /^(purchase|recurring payment)\s+(authorized\s+on\s+\d{1,2}\/\d{1,2}\s+)?/i,
  /^(direct debit|direct credit|payment by authority to|bpay( payment)?( to)?|osko( payment)?( to| from)?|fast transfer (from|to)|transfer (to|from)|payid( payment)?( to| from)?|payment (to|from))\s*(\d{4,}\s*)?/i,
  /^(mp|mercadopago|mercado ?pago|pag|pagseguro|pg|paypal|sq|sp|ec|ifd|ebn|dl|tst|zlr|sumup|ls|dm|htm|asa|stone)\s?\*+\s*/i,
];
const RUIDOS=[
  /\b(value date|data valor|effective date)\s*:?\s*\d{1,2}[\/\s]\w{2,3}([\/\s]\d{2,4})?/ig,
  /\b(card|cart[aã]o|final|cc)\s*(no\.?|n[ºo]\.?|final|ending( in)?)?\s*[x*.•]*\s?\d{4}\b/ig,
  /\b[x*•]{2,}\s?\d{2,4}\b/ig,
  /[*•\d]{3}\.\d{3}\.\d{3}[-\/][*•\d]{2}/g,/\b\d{2}\.?\d{3}\.?\d{3}\/\d{4}-?\d{2}\b/g,
  /\b\d{1,2}\/\d{1,2}(\/\d{2,4})?\s+(?=\S)/g,/\b\d{1,2}:\d{2}(:\d{2})?h?\b/g,
  /\b(ref|doc|aut|nsu|receipt|txn|id|trace)\.?\s*[:#nº]*\s*[a-z]*\d{4,}\w*/ig,
  /\b(?=\w*\d{5})[a-z0-9]{9,}\b/ig,/\b\d{6,}\b/g,
  /\s+-?\s*(aud|usd|brl)\s*\d[\d.,]*$/i,
];
const FINAIS=/[\s,\-]+(aus?|australia|bra?|brasil|brazil|usa?|nsw?|vic?|qld|act|tas|wa|sa|nt)$/i;
const MINUSC=new Set(["de","da","do","das","dos","e","em","para","of","the","and","at","to"]);
export function limparEstabelecimento(orig){
  const bruto=String(orig||"").replace(/\s+/g," ").trim();
  if(/^(pagamento|pagto|cr[eé]dito|dep[oó]sito|transfer[eê]ncia|pix)\s+(recebid[oa]|efetuad[oa]|enviad[oa])$/i.test(bruto))return bruto[0].toUpperCase()+bruto.slice(1).toLowerCase();
  let s=bruto;
  for(let v=0;v<2;v++)for(const re of PREFIXOS){const t=s.replace(re,"").trim();if(/[a-zà-ú]{2}/i.test(t))s=t;}
  for(const re of RUIDOS){const t=s.replace(re," ").replace(/\s+/g," ").trim();if(/[a-zà-ú]{2}/i.test(t))s=t;}
  for(const re of PREFIXOS){const t=s.replace(re,"").trim();if(/[a-zà-ú]{2}/i.test(t))s=t;}
  // sigla de país/estado no fim: só se sobrar nome de verdade antes
  for(let v=0;v<2;v++){const t=s.replace(FINAIS,"");if(t.includes(" ")&&/[a-zà-ú]{3}/i.test(t))s=t;}
  s=s.replace(/^[\s\-–:*,.;|\/]+|[\s\-–:*,;|\/]+$/g,"").replace(/\s+/g," ").trim();
  if(!/[a-zà-ú]{2}/i.test(s))s=bruto;
  const letras=s.replace(/[^a-zà-ú]/gi,""),mai=letras.replace(/[^A-ZÀ-Ú]/g,"").length;
  if(!mai||(mai>letras.length*0.55&&letras.length>3))
    s=s.toLowerCase().split(" ").map((w,i)=>i&&MINUSC.has(w)?w:w.replace(/^([^a-zà-ú]*)([a-zà-ú])/,(m,a,b)=>a+b.toUpperCase())).join(" ");
  return s||"Sem descrição";
}
const item=(data,desc,valor,tipo,extra)=>({data,descricao:limparEstabelecimento(desc),descricaoOrig:String(desc||"").replace(/\s+/g," ").trim(),valor:Math.abs(valor),tipo,...extra});
// Lançamentos que vieram do banco conectado, no mesmo formato do arquivo de extrato.
export const itensDoBanco=l=>(l||[]).map(x=>item(x.data,x.desc,x.valor,x.tipo,{fitid:"pl_"+x.id,...(x.proprio?{proprio:true}:{})}));
// Comprar ou resgatar CDB não é gasto nem renda: vai para as categorias internas do app.
export function categoriaInvestimento(it){
  const d=semAcento(`${it.descricaoOrig||""} ${it.descricao||""}`);
  if(it.tipo==="despesa")return /\b(aplicacao|aplic|(compra|investimento) (de |em )?(cdb|rdb|lci|lca)|^\s*(cdb|rdb|lci|lca))\b/i.test(d)?"Aplicação":null;
  return /\b(resgate|resg|(venc\w*|liquidacao) (de |do )?(cdb|rdb|lci|lca))\b/i.test(d)?"Resgate":null;
}

// ── OFX ──────────────────────────────────────────────────────────────────────
const ENT={amp:"&",lt:"<",gt:">",quot:'"',apos:"'",nbsp:" "};
const semEnt=s=>s.replace(/&(amp|lt|gt|quot|apos|nbsp);/g,(m,e)=>ENT[e]);
export function parseOFX(text){
  const txs=[];
  for(const b of text.split(/<STMTTRN>/i).slice(1)){
    const get=tag=>{const m=b.match(new RegExp("<"+tag+">([^<\\r\\n]*)","i"));return m?semEnt(m[1].trim()):"";};
    const dt=get("DTPOSTED"),num=lerValor(get("TRNAMT"));
    if(!/^\d{8}/.test(dt)||!num)continue;
    const nm=get("NAME"),mm=get("MEMO");
    let desc=[nm,mm].filter(Boolean).join(" - ")||"Sem descrição";
    if(nm&&mm&&mm.toUpperCase().includes(nm.toUpperCase()))desc=mm;
    else if(nm&&mm&&nm.toUpperCase().includes(mm.toUpperCase()))desc=nm;
    const fitid=get("FITID");
    txs.push(item(`${dt.slice(0,4)}-${dt.slice(4,6)}-${dt.slice(6,8)}`,desc,num,num>0?"receita":"despesa",fitid?{fitid}:{}));
  }
  return txs;
}

// ── CSV ──────────────────────────────────────────────────────────────────────
function linhaCSV(line,sep){const out=[];let cur="",q=false;for(const c of line){if(c==='"'){q=!q;continue;}if(c===sep&&!q){out.push(cur.trim());cur="";continue;}cur+=c;}out.push(cur.trim());return out;}
export function parseCSV(text,{ordem="dmy"}={}){
  const lines=text.split(/\r?\n/).filter(l=>l.trim());
  if(!lines.length)return [];
  const conta=s=>lines.slice(0,15).reduce((a,l)=>a+(l.split(s).length-1),0);
  const sep=[";","\t",","].reduce((m,s)=>conta(s)>conta(m)?s:m,";");
  const L=lines.map(l=>linhaCSV(l,sep));
  // O cabeçalho pode não ser a 1ª linha (bancos põem agência/conta/período antes)
  const ehCab=c=>c.length>1&&c.some(x=>/^(data|date|dt|transaction date|posted)/i.test(x))&&c.some(x=>/valor|amount|montante|debit|d[eé]bito|credit|cr[eé]dito|sa[ií]da|entrada|withdraw|deposit/i.test(x))&&!c.some(x=>lerData(x));
  const h=L.slice(0,30).findIndex(ehCab);
  let iD,iN=[],iV=-1,iDeb=-1,iCre=-1,iTipo=-1;
  if(h>=0){
    const c=L[h].map(x=>semAcento(x).toLowerCase());
    const acha=re=>c.findIndex(x=>re.test(x));
    iD=acha(/^(data|date|dt|transaction date|posted)/);
    iV=acha(/^(valor|amount|montante)|\bvalor\b|\bamount\b/);
    iDeb=acha(/^(debit|debito|saida|withdraw|money out|valor.*(debito|saida))/);iCre=acha(/^(credit|credito|entrada|deposit|money in|valor.*(credito|entrada))/);
    iTipo=acha(/^(tipo|type|d\/c|c\/d|natureza)/);
    for(const re of [/estabelec|favorecid|benefici|merchant|payee/,/desc|hist|memo|narrat|detail|detalhe|title|titulo|identific/,/lancamento|transac|movimenta/]){
      const i=c.findIndex((x,k)=>re.test(x)&&k!==iD&&k!==iV&&k!==iDeb&&k!==iCre&&!/date|data|type|valor|balance|saldo/.test(x));if(i>=0&&!iN.includes(i))iN.push(i);}
    if(!iN.length)iN=[c.findIndex((x,k)=>k!==iD&&k!==iV&&k!==iDeb&&k!==iCre)];
  }else{
    const f=L[0];
    iD=f.findIndex(x=>lerData(x,ordem));if(iD<0)iD=0;
    iV=f.findIndex((x,k)=>k!==iD&&/^[-+(]?\s?(R\$|A\$|\$)?\s?[-+]?[\d.,]+\)?$/.test(x)&&/\d/.test(x));if(iV<0)iV=1;
    let m=-1,mx=0;f.forEach((x,k)=>{const n=(x.match(/[a-z]/ig)||[]).length;if(k!==iD&&k!==iV&&n>mx){mx=n;m=k;}});
    iN=[m>=0?m:2];
  }
  const corpo=L.slice(h+1),ord=detectarOrdem(corpo.map(c=>c[iD]||""),ordem),txs=[];
  for(const c of corpo){
    const o=lerData(c[iD]||"",ord);if(!o||o.a==null)continue;
    let v=null;
    if(iDeb>=0||iCre>=0){
      const d=iDeb>=0?lerValor(c[iDeb]):null,k=iCre>=0?lerValor(c[iCre]):null;
      if(d)v=-Math.abs(d);else if(k)v=Math.abs(k);
    }
    if(v==null&&iV>=0){v=lerValor(c[iV]);if(v>0&&iTipo>=0&&/^(d|deb|debit|debito|dr|saida)\b/i.test(semAcento(c[iTipo]||"")))v=-v;}
    if(!v)continue;
    const desc=iN.map(i=>c[i]).filter(Boolean).filter((x,i,a)=>a.findIndex(y=>y.includes(x))===i).join(" - ");
    txs.push(item(ymd(o),desc||"Sem descrição",v,v>0?"receita":"despesa"));
  }
  return txs;
}

// ── PDF ──────────────────────────────────────────────────────────────────────
// Itens do pdf.js ({s,x,y,w,h}, y cresce para CIMA) → linhas com posição por
// caractere, porque a COLUNA é o que diz se um valor é débito, crédito ou saldo.
export function montarLinhas(itens){
  const its=itens.filter(i=>i.s&&i.s.trim()).sort((a,b)=>b.y-a.y||a.x-b.x),grupos=[];
  for(const i of its){
    const g=grupos.length&&grupos[grupos.length-1];
    if(g&&Math.abs(g.y-i.y)<=Math.max(2,(i.h||8)*0.35))g.it.push(i);else grupos.push({y:i.y,it:[i]});
  }
  return grupos.map(g=>{
    let t="";const xs=[];let fim=null;
    for(const i of g.it.sort((a,b)=>a.x-b.x)){
      if(fim!=null){const gap=i.x-fim;if(gap>(i.h||8)*0.12){const n=gap>(i.h||8)*1.2?2:1;for(let k=0;k<n;k++){t+=" ";xs.push(fim);}}}
      for(let k=0;k<i.s.length;k++){t+=i.s[k];xs.push(i.x+(i.w||0)*(k+1)/i.s.length);}
      fim=i.x+(i.w||0);
    }
    return {t:t.replace(/[\u00a0\u2007\u202f]/g," "),xs,x0:g.it[0].x,y:g.y};
  });
}
// Sem lookbehind de propósito: Safari anterior ao iOS 16.4 não entende, e um
// regex inválido derruba o app INTEIRO, não só a importação.
const RE_VAL=/(^|[^\d.,\/A-Za-z])([-+−–]\s?)?\(?(?:(?:R|A|US|AU)?\$\s?)?([-+−–]\s?)?(\d{1,3}(?:[.,]\d{3})+|\d+)[.,]\d{2}(?![\d%\/]|[.,]\d)\)?(?:\s?(?:CR|DR|[CD]|-)(?![A-Za-z\d]))?/g;
function valoresDaLinha(l){
  const out=[];
  for(const m of l.t.matchAll(RE_VAL)){
    const ini=m.index+m[1].length,s=m[0].slice(m[1].length).replace(/[−–]/g,"-");
    out.push({v:Math.abs(lerValor(s.replace(/\s?(CR|DR|C|D)$/i,""))),ini,fim:m.index+m[0].length,
      x:l.xs[m.index+m[0].length-1],
      sinal:/\d\)?\s?(CR|C)$/.test(s)?1:/\d\)?\s?(DR|D)$/.test(s)||/-/.test(s)||/^\(/.test(s)?-1:/^\s*\+|\$\s?\+/.test(s)?1:0,
      letra:/(CR|DR|C|D)$/.test(s)});
  }
  return out;
}
const COLS=[["deb",/\b(debitos?|debits?|withdrawals?|saidas?|money out|paid out)\b/],["cre",/\b(creditos?|credits?|deposits?|entradas?|money in|paid in)\b/],["sal",/\b(saldo|balance)\b/],["val",/\b(valor|amount|montante)\b/]];
function cabecalho(l){
  const s=semAcento(l.t).toLowerCase();
  if(valoresDaLinha(l).length||s.length>170||!/\b(data|date|dia|descri|histor|particulars|transac|lancament|details)/.test(s))return null;
  const c={};let n=0;
  for(const [k,re] of COLS){const m=s.match(re);if(m){c[k]={x:l.xs[m.index+m[0].length-1],x0:l.xs[m.index]};n++;}}
  return n&&(c.val||c.deb||c.cre)?c:null;
}
const RE_SALDO=/\b(saldo|balance|bal\.|brought forward|carried forward)\b/i;
const RE_PULA=/\b(saldo|balance|sub ?-?total|total|limite|limit|minimum payment|pagamento minimo|vencimento|due date|brought forward|carried forward|cotacao|iof de|encargos|juros do|interest rate|resumo|summary|pagina|page \d)\b/i;
const RE_ENTRA=/\b(recebid[ao]s?|recebimento|deposito?s?|credit(o|ed)?|salario|salary|payroll|wages?|estorno|refund|reembolso|reversal|rendimento|resgate|entrada|transfer from|cashback|interest paid|dividend)\b/i;
const RE_SAI=/\b(enviad[ao]s?|pagamento|compra|debito|debit|purchase|withdrawal|saque|tarifa|fee|saida|transfer to|boleto|payment to|bpay)\b/i;
const RE_FATURA=/\b(fatura|credit card statement|limite de credito|limite total|credit limit|minimum payment|pagamento minimo)\b/i;

// paginas: array de arrays de linhas (montarLinhas). Devolve {txs, conf}
export function parsePDF(paginas,{ordem="dmy",hoje=new Date()}={}){
  const todas=paginas.flat(),texto=semAcento(todas.map(l=>l.t).join("\n"));
  const inicio=t=>{const s=t.replace(/^\s*(seg|ter|qua|qui|sex|sab|dom|mon|tue|wed|thu|fri|sat|sun)[a-z]*\.?,?\s+/i,"");return {s:s.trimStart(),corte:t.length-s.trimStart().length};};
  const ord=detectarOrdem(todas.map(l=>inicio(semAcento(l.t)).s),ordem);
  const fatura=RE_FATURA.test(texto);
  // Ano: maior data completa do documento que não seja absurda no futuro
  const teto=new Date(hoje.getFullYear(),hoje.getMonth(),hoje.getDate()+45);
  const tetoS=ymd({a:teto.getFullYear(),m:teto.getMonth()+1,d:teto.getDate()});
  let ref=null;
  for(const m of texto.matchAll(/(^|[^\w\/.,])(?=\d{1,4}[\s\/\-.]|[A-Za-z]{3,9}\s+\d)/g)){
    const o=lerData(texto.slice(m.index+m[1].length,m.index+m[1].length+24),ord);
    if(o&&o.a>=2000){const s=ymd(o);if(s<=tetoS&&(!ref||s>ref))ref=s;}
  }
  const hojeS=ymd({a:hoje.getFullYear(),m:hoje.getMonth()+1,d:hoje.getDate()});
  if(!ref)ref=hojeS;
  const comAno=o=>{if(o.a!=null)return ymd(o);let a=+ref.slice(0,4);const s=ymd({...o,a});
    // folga de 5 dias: lançamento futuro próximo do fim do período
    const lim=ymd((d=>({a:d.getFullYear(),m:d.getMonth()+1,d:d.getDate()}))(new Date(a,+ref.slice(5,7)-1,+ref.slice(8,10)+5)));
    return s>lim?ymd({...o,a:a-1}):s;};
  const brutos=[],ignoradas=[];let cols=null,data=null,cur=null,xDesc=[];
  const fecha=()=>{if(cur&&cur.vals)brutos.push(cur);cur=null;};
  for(const pag of paginas){
    let resto=0;
    for(const l of pag){
      const c=cabecalho(l);if(c){fecha();cols=c;continue;}
      const {s,corte}=inicio(l.t);
      let o=lerData(s,ord),pos=corte,temData=false;
      // "01/12/2026 a 31/12/2026" é período, não lançamento
      if(o&&/^\s*(a|ate|to|through|thru|-)\s+/i.test(semAcento(s.slice(o.len)))&&lerData(semAcento(s.slice(o.len)).replace(/^\s*(a|ate|to|through|thru|-)\s+/i,""),ord)){fecha();continue;}
      if(o){
        temData=true;pos+=o.len;
        const r=inicio(l.t.slice(pos)),o2=lerData(r.s,ord);   // 2ª data (contábil / value date)
        if(o2&&/^\s|^$/.test(r.s.slice(o2.len)))pos+=r.corte+o2.len;
      }
      let vals=valoresDaLinha(l).filter(v=>v.ini>=pos);
      const corpo=(vals.length?l.t.slice(pos,vals[0].ini):l.t.slice(pos)).replace(/\s+/g," ").trim();
      const plano=semAcento(l.t);
      const pula=RE_PULA.test(semAcento(corpo))||(!corpo&&!temData&&!cur);
      if(pula){
        fecha();if(temData){data=comAno(o);const k=l.t.slice(pos).search(/\S/);if(k>=0)xDesc.push(l.xs[pos+k]);}
        if(RE_SALDO.test(plano)&&vals.length&&!/limit|dispon|available/i.test(plano)){const u=vals[vals.length-1];brutos.push({saldo:u.sinal<0?-u.v:u.v});}
        continue;
      }
      const xCorpo=l.xs[Math.min(l.xs.length-1,pos+Math.max(0,l.t.slice(pos).search(/\S/)))]??l.x0;
      if(temData){
        fecha();data=comAno(o);resto=2;
        cur={data,desc:corpo?[corpo]:[],vals:vals.length?vals:null,cols};
        if(corpo)xDesc.push(xCorpo);
        if(vals.length)cur.pronto=true;
        continue;
      }
      if(!data){if(vals.length)ignoradas.push(l.t.trim());continue;}
      const alinhado=!xDesc.length||xDesc.some(x=>Math.abs(x-xCorpo)<14);
      if(vals.length){
        if(cur&&!cur.pronto){if(corpo)cur.desc.push(corpo);if(corpo&&!xDesc.length)xDesc.push(xCorpo);cur.vals=vals;cur.pronto=true;resto=2;}
        else if(corpo&&alinhado&&/[a-z]{2}/i.test(corpo)){fecha();cur={data,desc:[corpo],vals,cols,pronto:true};resto=2;}
        else ignoradas.push(l.t.trim());
        continue;
      }
      // continuação da descrição (até 2 linhas, alinhadas com a coluna)
      if(cur&&corpo&&alinhado&&(!cur.pronto||resto-->0)&&corpo.length<90)cur.desc.push(corpo);
    }
    fecha();
  }
  // Classifica cada valor pela coluna mais próxima
  // Extrato que marca saída com "-" e não usa "+": valor sem sinal é entrada
  const sin=brutos.flatMap(b=>b.vals||[]).map(v=>v.sinal);
  const semSinalEntra=!fatura&&sin.includes(-1)&&!sin.includes(1);
  for(const b of brutos){
    if(b.saldo!=null&&!b.vals)continue;
    let v=null,sal=null,sinal=0,certo=false;
    const c=b.cols||{},ks=Object.keys(c);
    const dist=(x,k)=>Math.min(Math.abs(c[k].x-x),Math.abs(c[k].x0-x));
    const vs=b.vals.map(q=>{let k=null,m=70;for(const n of ks){const d=dist(q.x,n);if(d<m){m=d;k=n;}}return {...q,k};});
    if(ks.length){
      const s=vs.filter(q=>q.k==="sal").pop();if(s)sal=s;
      const m=vs.filter(q=>q.k&&q.k!=="sal").pop();
      if(m){v=m;if(m.k==="deb"){sinal=-1;certo=true;}else if(m.k==="cre"){sinal=1;certo=true;}}
    }
    if(!v){const r=vs.filter(q=>q!==sal);if(!sal&&r.length>=2){sal=r.pop();}v=r[r.length-1]||null;}
    if(!v){b.descarta=true;continue;}
    if(!certo){
      const d=semAcento(b.desc.join(" "));
      if(v.sinal){sinal=v.sinal;if(fatura&&!v.letra)sinal=-sinal;certo=true;}
      else if(semSinalEntra){sinal=1;certo=true;}
      else if(fatura){certo=true;sinal=/\b(estorno|refund|payment received|pagamento recebido|pagamento de fatura|pagamento efetuado|payment - thank)/i.test(d)?1:-1;}
      else{sinal=RE_ENTRA.test(d)&&!(/^\W*(compra|pagamento)/i.test(d))?1:-1;b.palavra=RE_ENTRA.test(d)!==RE_SAI.test(d);}
    }
    b.v=v.v;b.s=sinal;b.certo=certo;
    if(sal)b.saldo=sal.sinal<0?-sal.v:sal.v;
  }
  const seq=brutos.filter(b=>!b.descarta&&(b.v||b.saldo!=null));
  const conf=fatura?null:conferir(seq);
  const txs=seq.filter(b=>b.v>0).map(b=>item(b.data,b.desc.join(" ")||"Sem descrição",b.v,b.s>0?"receita":"despesa",b.certo||b.ok||b.palavra?{}:{sinalIncerto:true}));
  return {txs,conf,fatura,ignoradas:ignoradas.map(x=>x.replace(/\s+/g," ")).slice(0,30)};
}
// Confere contra a coluna de SALDO: saldo anterior + movimentos = saldo impresso.
// Onde a direção era incerta, o saldo decide. Tenta as duas ordens de impressão.
function conferir(seq){
  function passada(lista,aplicar){
    let prev=null,grupo=[],ok=0,testado=0;
    for(const b of lista){
      if(b.v)grupo.push(b);
      if(b.saldo==null)continue;
      if(prev!=null&&grupo.length){
        testado+=grupo.length;const alvo=cent(b.saldo)-prev,soma=grupo.reduce((a,g)=>a+g.s*cent(g.v),0);
        if(soma===alvo){ok+=grupo.length;if(aplicar)grupo.forEach(g=>g.ok=true);}
        else{
          const inc=grupo.filter(g=>!g.certo);
          if(inc.length&&inc.length<=12){
            const fixo=grupo.filter(g=>g.certo).reduce((a,g)=>a+g.s*cent(g.v),0),sol=[];
            for(let m=0;m<(1<<inc.length)&&sol.length<2;m++){let t=fixo;for(let i=0;i<inc.length;i++)t+=(m>>i&1?1:-1)*cent(inc[i].v);if(t===alvo)sol.push(m);}
            if(sol.length===1){ok+=grupo.length;if(aplicar)inc.forEach((g,i)=>{g.s=sol[0]>>i&1?1:-1;}),grupo.forEach(g=>g.ok=true);}
          }
        }
      }
      prev=cent(b.saldo);grupo=[];
    }
    return {ok,testado};
  }
  if(!seq.some(b=>b.saldo!=null))return null;
  const inv=[...seq].reverse(),total=seq.filter(b=>b.v).length;
  // Na ordem inversa o saldo da linha ainda é o saldo DEPOIS dela
  const a=passada(seq,false),d=passada(inv,false);
  const m=d.ok>a.ok?d:a;
  if(!m.testado)return null;                       // saldo impresso não permite conferir nada
  passada(m===d?inv:seq,true);
  return {...m,total};
}

// ── Categoria e banco ────────────────────────────────────────────────────────
const REGRAS=[
  [/\b(uber(?! ?eats)|99 ?(app|pop|taxi)?|cabify|didi|taxi|posto|shell|ipiranga|bp|ampol|caltex|7-?eleven|combustivel|fuel|petrol|metro|onibus|transportfornsw|transport for nsw|opal|linkt|estacionamento|parking|toll)\b/i,"Transporte"],
  [/\b(ifood|rappi|uber ?eats|doordash|menulog|mercado|supermerc\w*|restaurant\w*|padaria|lanchonete|food\w*|cafe|bar|pizz\w*|grocer\w*|woolworths|coles|aldi|iga|mcdonald\w*|kfc|subway|bakery|sushi|kebab|butcher\w*|acougue)\b/i,"Alimentação"],
  [/\b(farmacia|drogaria|droga\w*|hospital|clinica|medic\w*|saude|health|pharmacy|chemist|dentist\w*|dental)\b/i,"Saúde"],
  [/\b(netflix|spotify|prime|disney|hbo|max|youtube|assinatura|subscription|apple\.com\w*|google|icloud|openai|anthropic|claude)\b/i,"Assinatura"],
  [/\b(cinema|teatro|show|ingresso|game\w*|steam|lazer|entertain\w*|playstation|hoyts|event cinemas)\b/i,"Lazer"],
  [/\b(aluguel|condominio|luz|energia|agua|gas|internet|vivo|claro|tim|telstra|optus|vodafone|rent|electricity|water|agl|origin|stone property|bunnings|ikea)\b/i,"Moradia"],
  [/\b(escola|faculdade|curso|udemy|alura|livro|livraria|education|tuition|university|tafe)\b/i,"Educação"],
  [/\b(zara|renner|c&a|riachuelo|nike|adidas|roupa|vestuario|clothing|myer|kmart|uniqlo|h&m)\b/i,"Vestuário"],
  [/\b(salario|salary|payroll|provento|wages?)\b/i,"Salário"],
  [/\b(dividend\w*|jcp|rendiment\w*)\b/i,"Dividendos"],
  [/\b(mazda|car loan|financ\w*|emprestimo|loan)\b/i,"Transporte"],
];
const nomeKey=s=>semAcento(s).toLowerCase().replace(/[^a-z ]+/g," ").replace(/\s+/g," ").trim();
// 1º o SEU histórico (como você categorizou esse lugar antes), depois as regras
export function criarCategorizador(transacoes,{ignorar=[]}={}){
  const mapa=new Map();
  for(const t of [...(transacoes||[])].sort((a,b)=>String(a?.data).localeCompare(String(b?.data)))){
    if(!t||!t.categoria||t.categoria==="Outros"||ignorar.includes(t.categoria))continue;
    for(const n of [t.descricao,t.origem]){if(!n)continue;const k=nomeKey(limparEstabelecimento(n));if(k.length>=3&&!(n===t.origem&&generico(nomeKey(n))))mapa.set(t.tipo+"|"+k,t.categoria);}
  }
  return (it,validas)=>{
    const vale=c=>c&&(!validas||validas.includes(c))?c:null;
    const h=vale(mapa.get(it.tipo+"|"+nomeKey(it.descricao))||(it.descricaoOrig&&mapa.get(it.tipo+"|"+nomeKey(limparEstabelecimento(it.descricaoOrig)))));if(h)return h;
    const d=semAcento(it.descricao+" "+(it.descricaoOrig||""));
    for(const [re,cat] of REGRAS)if(re.test(d)&&(["Salário","Dividendos"].includes(cat)===(it.tipo==="receita"))){const c=vale(cat);if(c)return c;}
    return null;
  };
}
// ── Regras do usuário: "contém X → categoria Y" (31/12/2026) ─────────────────
// regra = {id,tipo,texto,categoria,bancoId|null}. `bancoId` é CONDIÇÃO (só vale
// nos extratos dessa conta), nunca destino. Regra vence o histórico aprendido.
const txtRegra=s=>semAcento(s).toLowerCase().replace(/['’`]/g,"").replace(/[^a-z0-9]+/g," ").trim();
export function regraCasa(r,it,bancoId){
  const n=txtRegra(r?.texto);
  if(n.length<2||r.tipo!==it.tipo||(r.bancoId&&r.bancoId!==bancoId))return false;
  // começo de palavra: "coles" não casa com "chocolesson". Até 3 letras, palavra inteira: "bp" não casa com "bpay"
  const acha=" "+n+(n.length<=3?" ":"");
  return [it.descricaoOrig,it.descricaoOrig&&limparEstabelecimento(it.descricaoOrig),it.descricao].some(x=>x&&(" "+txtRegra(x)+" ").includes(acha));
}
// A mais específica vence: texto mais longo, depois a que tem conta, depois a mais nova.
export function acharRegra(regras,it,bancoId,validas){
  let m=null;const peso=r=>txtRegra(r.texto).length*2+(r.bancoId?1:0);
  for(const r of regras||[])if(regraCasa(r,it,bancoId)&&(!validas||validas.includes(r.categoria))&&(!m||peso(r)>=peso(m)))m=r;
  return m;
}
// Mesmo texto, tipo e conta = a mesma regra: atualiza em vez de criar outra.
export function salvarRegra(lista,nova){
  const igual=r=>r.id===nova.id||(txtRegra(r.texto)===txtRegra(nova.texto)&&r.tipo===nova.tipo&&(r.bancoId||null)===(nova.bancoId||null));
  const alvo=(lista||[]).find(r=>r.id===nova.id)||(lista||[]).find(igual);
  return alvo?lista.filter(r=>r===alvo||!igual(r)).map(r=>r===alvo?{...nova,id:alvo.id}:r):[...(lista||[]),nova];
}
// Categoria de cada linha: regra → histórico → palavras conhecidas → padrão.
// Não mexe no que você escolheu à mão (`manual`) nem em transferência (`mov`).
export function categorizarItens(itens,{transacoes,regras,bancoId,catD=[],catR=[],ignorar=[]}){
  const cat=criarCategorizador(transacoes,{ignorar}),padrao=l=>l.includes("Outros")?"Outros":l[0];
  return itens.map(it=>{
    if(it.manual||it.mov)return it;
    const l=it.tipo==="receita"?catR:catD,r=acharRegra(regras,it,bancoId,l),c=r?r.categoria:categoriaInvestimento(it)||(it.proprio?"Transferência":cat(it,l)); // de você para você não é renda nem gasto
    return {...it,categoria:c||padrao(l),autoCat:!!c,regraId:r?r.id:null};
  });
}
// Sugestão de texto a partir da linha: o começo do nome, sem números.
export function textoDeRegra(it){
  const w=txtRegra(limparEstabelecimento(it.descricaoOrig||it.descricao)).split(" ").filter(x=>!/\d/.test(x));
  return w.length>1&&w[0].length<5?w.slice(0,2).join(" "):w[0]||"";
}
// Linha genérica ("Transfer to ...", "PIX enviado") serve a várias pessoas e
// contas: aprender um nome por ela renomearia tudo, então não ensina nada.
const generico=k=>/\b(transfer|transferencia|pix|ted|doc|payment|pagamento|bpay|direct|osko|deposit|deposito|withdrawal|saque)\b/.test(k);
// Nome que VOCÊ deu a um lugar: compara o texto original do extrato guardado no
// lançamento (`origem`) com o nome que ele tem hoje. Vale o mais recente.
export function criarApelidos(transacoes){
  const mapa=new Map();
  for(const t of [...(transacoes||[])].sort((a,b)=>String(a?.data).localeCompare(String(b?.data)))){
    if(!t?.origem||!t.descricao||t.transfId)continue;
    const limpo=limparEstabelecimento(t.origem),k=nomeKey(limpo);
    if(k.length<3||generico(nomeKey(t.origem)))continue;
    if(t.descricao===limpo)mapa.delete(t.tipo+"|"+k);else mapa.set(t.tipo+"|"+k,t.descricao);
  }
  return it=>mapa.get(it.tipo+"|"+nomeKey(limparEstabelecimento(it.descricaoOrig||it.descricao)))||null;
}
// Recorrente de valor variável (luz, telefone): mesmo nome, valor até 35% diferente
const valorPerto=(a,b)=>a>0&&b>0&&Math.abs(a-b)<=0.35*Math.max(a,b);
// Liga a linha do extrato a uma recorrência MENSAL ainda não lançada no mês, para
// o app não lançar de novo depois.
export function casarRecorrencias(itens,recorrencias,transacoes,bancoId){
  const usadas=new Set();
  return itens.map(it=>{
    const {recorrenciaId,recNome,...c}=it;
    if(c.nivel)return c;
    const r=(recorrencias||[]).find(r=>{
      if((r.frequencia||"mensal")!=="mensal"||r.pausada||r.tipo!==c.tipo||(r.bancoId&&bancoId&&r.bancoId!==bancoId))return false;
      if(!valorPerto(+r.valor,c.valor)||!parecido(c.descricao+" "+(c.descricaoOrig||""),r.descricao))return false;
      const dia=+String(r.inicio||"").slice(8,10)||r.dia||1,[a,m]=c.data.split("-").map(Number);
      const prev=Date.UTC(a,m-1,Math.min(dia,new Date(Date.UTC(a,m,0)).getUTCDate()))/864e5;
      if(Math.abs(diaN(c.data)-prev)>5)return false;
      const mes=c.data.slice(0,7);
      return !usadas.has(r.id+mes)&&!(transacoes||[]).some(t=>t.recorrenciaId===r.id&&String(t.data).slice(0,7)===mes);
    });
    if(!r)return c;
    usadas.add(r.id+c.data.slice(0,7));
    return {...c,recorrenciaId:r.id,recNome:r.descricao,...(!c.autoCat&&r.categoria?{categoria:r.categoria,autoCat:true}:{})};
  });
}
// Só sugere banco quando UM único nome cadastrado aparece no arquivo; senão ""
// (o usuário escolhe). Importar no banco errado duplica tudo, então não chutar.
export function sugerirBanco(texto,bancos){
  if((bancos||[]).length===1)return bancos[0].id;
  const t=" "+semAcento(texto).toLowerCase().replace(/[^a-z0-9]+/g," ")+" ";
  const gen=/^(banco|bank|conta|account|cartao|card|credito|debito|corrente|poupanca|savings|smart|access|visa|master\w*|de|do|da|the|of|au|br|us|everyday|leo|carol)$/;
  const hits=(bancos||[]).filter(b=>semAcento(b.nome).toLowerCase().split(/[^a-z0-9]+/).some(w=>w.length>=2&&!gen.test(w)&&t.includes(" "+w+" ")));
  return hits.length===1?hits[0].id:"";
}

// ── Duplicatas ───────────────────────────────────────────────────────────────
// nivel "certa"    = mesmo id do banco, ou mesma data+tipo+valor na mesma conta
// nivel "provavel" = mesmo tipo+valor na mesma conta, até 3 dias de distância
//                    (a data que você digita e a que o banco processa diferem)
// nivel "outra"    = igual em OUTRA conta: só aviso, continua marcado
// Cada lançamento existente é "gasto" uma vez: 2 cafés iguais no extrato com 1
// já lançado → 1 duplicata e 1 novo.
const diaN=s=>{const [a,m,d]=String(s||"").split("-").map(Number);return Date.UTC(a,m-1,d)/864e5;};
const parecido=(a,b)=>{const A=new Set(nomeKey(a).split(" ").filter(w=>w.length>2)),B=nomeKey(b).split(" ");return B.some(w=>A.has(w));};
export function conciliar(candidatas,existentes,bancoId,{janela=3}={}){
  const ex=(existentes||[]).filter(t=>t&&t.data);
  // Remessa com taxa vira 2 lançamentos aqui (envio + taxa), mas é UMA linha no
  // extrato: a soma do grupo também conta como lançamento existente.
  const grupos=new Map();
  for(const t of ex)if(t.transfId){const k=[t.transfId,t.tipo,t.bancoId,t.data].join("|");grupos.set(k,[...(grupos.get(k)||[]),t]);}
  for(const g of grupos.values())if(g.length>1)ex.push({...g[0],valor:g.reduce((a,t)=>a+t.valor,0),partes:g});
  const usado=new Set(),res=(candidatas||[]).map(c=>{const {nivel,match,dup,...r}=c;return {...r,nivel:null,match:null,dup:false};});
  const conta=t=>!bancoId||!t.bancoId||t.bancoId===bancoId;
  const mesmo=(c,t)=>t.tipo===c.tipo&&cent(t.valor)===cent(c.valor);
  const marca=(c,t,nivel)=>{usado.add(t);(t.partes||[]).forEach(x=>usado.add(x));c.nivel=nivel;c.dup=nivel==="certa";c.match={id:t.id,descricao:t.descricao,data:t.data,valor:t.valor,bancoId:t.bancoId||null,recorrente:!!t.recorrenciaId};};
  const passo=(nivel,ok)=>{for(const c of res){if(c.nivel)continue;
    const op=ex.filter(t=>!usado.has(t)&&!(t.partes||[]).some(x=>usado.has(x))&&mesmo(c,t)&&ok(c,t));if(!op.length)continue;
    const dist=t=>Math.abs(diaN(t.data)-diaN(c.data))-(parecido(c.descricao,t.descricao)?0.5:0);
    marca(c,op.reduce((m,t)=>dist(t)<dist(m)?t:m),nivel);}};
  passo("certa",(c,t)=>c.fitid&&t.fitid===c.fitid&&t.bancoId===bancoId);
  passo("certa",(c,t)=>conta(t)&&t.data===c.data);
  passo("provavel",(c,t)=>conta(t)&&Math.abs(diaN(t.data)-diaN(c.data))<=janela);
  passo("outra",(c,t)=>!conta(t)&&t.data===c.data);
  // recorrente já lançada com outro valor (conta de luz): é a mesma despesa
  for(const c of res){if(c.nivel)continue;
    const t=ex.find(t=>!usado.has(t)&&t.recorrenciaId&&t.tipo===c.tipo&&conta(t)&&valorPerto(t.valor,c.valor)
      &&Math.abs(diaN(t.data)-diaN(c.data))<=5&&parecido(c.descricao+" "+(c.descricaoOrig||""),t.descricao));
    if(t){marca(c,t,"provavel");c.match.valorDiferente=true;}}
  return res;
}
// Para o lançamento manual: já existe um igual?
export const acharIgual=(t,existentes)=>(existentes||[]).find(x=>x&&x.id!==t.id&&x.data===t.data&&x.tipo===t.tipo&&cent(x.valor)===cent(t.valor)&&(!x.bancoId||!t.bancoId||x.bancoId===t.bancoId))||null;

// ── Transferências na importação ─────────────────────────────────────────────
// item.mov = null (gasto/receita comum)
//          | {alvo:"b:<bancoId>"}                          outra conta, mesmo país
//          | {alvo:"p:<perfil>",banco,valor,taxa}          outro país
// A outra ponta pode JÁ existir (extrato da outra conta importado antes, ou
// lançada à mão). Nesse caso ela é LIGADA e recategorizada, nunca repetida.
export function acharOutraPonta(transacoes,{tipo,valor,data,bancoId},{janela=3,usados}={}){
  const op=(transacoes||[]).filter(t=>t&&t.data&&!t.transfId&&t.bancoId===bancoId&&t.tipo!==tipo&&cent(t.valor)===cent(valor)
    &&!(usados&&usados.has(t.id))&&Math.abs(diaN(t.data)-diaN(data))<=janela);
  return op.length?op.reduce((m,t)=>Math.abs(diaN(t.data)-diaN(data))<Math.abs(diaN(m.data)-diaN(data))?t:m):null;
}
// Pura: devolve {all, novos, pontas, ligadas, meses}. `rotulos` = {perfil:nome}
export function aplicarImportacao(all,pid,bancoId,itens,{uid,rotulos={}}){
  const txs={},de=p=>txs[p]||(txs[p]=[...((all[p]||{}).transacoes||[])]);
  const banco=(p,id)=>((all[p]||{}).bancos||[]).find(b=>b.id===id);
  const cartao=(p,id)=>banco(p,id)?.tipo==="cartão",usados=new Set();
  let pontas=0,ligadas=0,ajustados=0;const meses={};
  const nova=(p,t)=>{de(p).push({nfImg:null,nfManual:false,...t,id:uid()});};
  for(const i of itens){
    // "usar o valor do banco": corrige o lançamento que já existe, não cria outro
    if(i.ajustar&&i.match){
      if(de(pid).some(t=>t.id===i.match.id)){ajustados++;txs[pid]=de(pid).map(t=>t.id===i.match.id?{...t,valor:i.valor,...(i.fitid?{fitid:i.fitid}:{}),...(i.descricaoOrig?{origem:i.descricaoOrig}:{})}:t);}
      continue;
    }
    meses[i.data.slice(0,7)]=(meses[i.data.slice(0,7)]||0)+1;
    const sai=i.tipo==="despesa",seta=sai?"→":"←",volta=sai?"←":"→",fit=i.fitid?{fitid:i.fitid}:{};
    if(!i.mov){nova(pid,{tipo:i.tipo,descricao:String(i.descricao||"").trim()||"Sem descrição",valor:i.valor,categoria:i.categoria,data:i.data,bancoId,...fit,...(i.descricaoOrig?{origem:i.descricaoOrig}:{}),...(i.recorrenciaId?{recorrenciaId:i.recorrenciaId}:{})});continue;}
    const transfId=uid(),mesmo=i.mov.alvo.startsWith("b:"),alvo=i.mov.alvo.slice(2);
    const p2=mesmo?pid:alvo,b2=mesmo?alvo:(i.mov.banco||null);
    const v2=mesmo?i.valor:(+i.mov.valor||0);
    // fatura: mesmo par de lançamentos que o "Pagar fatura" do app cria
    const cat=mesmo&&(cartao(pid,bancoId)||cartao(pid,b2))?"Pagamento de fatura":"Transferência";
    const taxa=!mesmo&&sai&&+i.mov.taxa>0&&+i.mov.taxa<i.valor?+i.mov.taxa:0;
    const nome2=mesmo?banco(pid,b2)?.nome||"outra conta":rotulos[p2]||p2,nome1=mesmo?banco(pid,bancoId)?.nome||"outra conta":rotulos[pid]||pid;
    // o extrato traz o total debitado: envio + taxa somam exatamente ele
    nova(pid,{tipo:i.tipo,descricao:`Transf. ${seta} ${nome2}`,valor:(cent(i.valor)-cent(taxa))/100,categoria:cat,data:i.data,bancoId,transfId,...fit});
    if(taxa)nova(pid,{tipo:"despesa",descricao:`Taxa de remessa → ${nome2}`,valor:taxa,categoria:"Câmbio",data:i.data,bancoId,transfId});
    if(!(v2>0))continue;                           // valor do outro lado não informado: não inventa
    const ja=b2&&acharOutraPonta(de(p2),{tipo:i.tipo,valor:v2,data:i.data,bancoId:b2},{janela:mesmo?3:7,usados});
    if(ja){usados.add(ja.id);ligadas++;txs[p2]=de(p2).map(t=>t.id===ja.id?{...t,categoria:cat,transfId}:t);}
    else{pontas++;nova(p2,{tipo:sai?"receita":"despesa",descricao:`Transf. ${volta} ${nome1}`,valor:v2,categoria:cat,data:i.data,bancoId:b2,transfId});}
  }
  const out={...all};
  for(const p of Object.keys(txs))out[p]={...(all[p]||{}),transacoes:txs[p]};
  return {all:out,novos:itens.filter(i=>!(i.ajustar&&i.match)).length,pontas,ligadas,ajustados,meses};
}
