// Ponte só de LEITURA com o Pluggy Passport (31/12/2026). Roda no Vercel.
// Trava: só responde para UM usuário do app (BANCOS_USER_ID). Qualquer conta nova
// criada no app também tem um login válido, então "estar logado" não basta.
// Segredos ficam nas variáveis do Vercel; nunca vão para o navegador nem para o log.
import {SUPA_URL,SUPA_KEY} from "../src/supaPublico.mjs";
const API="https://api.pluggy.ai";
const num=v=>typeof v==="number"&&Number.isFinite(v)?v:null,dia=v=>/^\d{4}-\d{2}-\d{2}/.test(v||"")?v.slice(0,10):null;
// A Pluggy manda a hora em UTC: 22h de São Paulo já é o dia seguinte lá. Meia-noite exata = só a data.
export const diaBR=v=>{const t=Date.parse(v||"");return Number.isNaN(t)?null:/^\d{4}-\d{2}-\d{2}$|T00:00:00(\.0+)?Z$/.test(v)?v.slice(0,10):new Date(t-3*36e5).toISOString().slice(0,10);};
const DIAS_LANC=365,chaveNome=s=>String(s||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z]+/g," ").trim();
function lancamento(x,dono){
  const data=diaBR(x.date),valor=num(x.amount),tipo=x.type==="CREDIT"?"receita":x.type==="DEBIT"?"despesa":null;
  if(!data||!valor||!tipo||!x.id)return null;
  const pessoa=(tipo==="despesa"?x.paymentData?.receiver?.name:x.paymentData?.payer?.name)||"";
  // CPF/CNPJ de quem recebeu às vezes vem no texto: fica de fora
  let desc=String(x.descriptionRaw||x.description||"").replace(/[\d*]{2,3}\.[\d*]{3}\.[\d*]{3}(\/\d{4})?-[\d*]{2}/g," ").replace(/\s+/g," ").trim();
  if(pessoa&&!desc.toLowerCase().includes(pessoa.toLowerCase()))desc=`${desc} - ${pessoa}`;
  // pendente = o banco ainda processa, ou é agendado: a tela mostra, mas não importa
  return{id:x.id,data,desc,valor:Math.abs(valor),tipo,...(x.status==="PENDING"?{pendente:true}:{}),...(pessoa&&dono&&chaveNome(pessoa)===chaveNome(dono)?{proprio:true}:{})};
}
// O código de uma conexão não abre nada sozinho: a Pluggy só responde com a chave, que fica aqui no servidor.
const codigos=t=>String(t||"").split(/[\s,;]+/).filter(x=>/^[\w-]{8,64}$/.test(x));
export async function responder({metodo,autorizacao,env,conexoes="",buscar=fetch,agora=Date.now()}){
  if(metodo!=="GET")return[405,{erro:"metodo"}];
  if(!/^Bearer \S+$/.test(autorizacao||""))return[401,{erro:"login"}];
  let u;
  try{u=await buscar(`${SUPA_URL}/auth/v1/user`,{headers:{apikey:SUPA_KEY,Authorization:autorizacao}});}catch{return[502,{erro:"login_fora_do_ar"}];}
  if(!u.ok)return[u.status>=500?502:401,{erro:"login"}];
  const id=(await u.json().catch(()=>null))?.id;
  if(!id)return[401,{erro:"login"}];
  const dono=(env.BANCOS_USER_ID||"").trim();
  if(!dono)return[503,{erro:"configurar",falta:["BANCOS_USER_ID"]}];   // sem dono definido, ninguém entra
  if(id!==dono)return[403,{erro:"sem_acesso"}];
  // as do Vercel primeiro, depois as coladas no app. Chave colada no lugar do código é ignorada, nunca consultada.
  const fixas=codigos(env.PLUGGY_ITEMS),chaves=[env.PLUGGY_CLIENT_ID,env.PLUGGY_CLIENT_SECRET].map(x=>(x||"").trim());
  const itens=[...new Set([...fixas,...codigos(conexoes)])].filter(x=>!chaves.includes(x)).slice(0,5);
  const falta=[!env.PLUGGY_CLIENT_ID&&"PLUGGY_CLIENT_ID",!env.PLUGGY_CLIENT_SECRET&&"PLUGGY_CLIENT_SECRET",!itens.length&&"PLUGGY_ITEMS"].filter(Boolean);
  if(falta.length)return[503,{erro:"configurar",falta}];
  try{
    const a=await buscar(`${API}/auth`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({clientId:env.PLUGGY_CLIENT_ID.trim(),clientSecret:env.PLUGGY_CLIENT_SECRET.trim()})});
    if(!a.ok)return[502,{erro:a.status>=500?"pluggy_fora_do_ar":"chave_recusada"}];
    const chave=(await a.json()).apiKey;
    const pega=async cam=>{const r=await buscar(API+cam,{headers:{"X-API-KEY":chave}});if(!r.ok)throw Object.assign(new Error("pluggy"),{status:r.status});return r.json();};
    const todas=async cam=>{const out=[];for(let p=1;p<=20;p++){const r=await pega(`${cam}&page=${p}&pageSize=100`);out.push(...(r.results||[]));if(p>=(r.totalPages||1))break;}return out;};
    // /transactions saiu do ar em 31/12/2026; a v2 pagina por cursor. Falhou → null: "não sei", diferente de "nada".
    const desde=new Date(agora-DIAS_LANC*864e5).toISOString().slice(0,10);
    const lancs=async(conta,dono)=>{
      try{
        const out=[];let q=`?accountId=${encodeURIComponent(conta)}&dateFrom=${desde}`;
        for(let p=0;q&&p<10;p++){const r=await pega("/v2/transactions"+q);out.push(...(r.results||[]));q=typeof r.next==="string"&&r.next.startsWith("?")?r.next:null;}
        return out.map(x=>lancamento(x,dono)).filter(Boolean);
      }catch{return null;}
    };
    const bancos=await Promise.all(itens.map(async it=>{
      try{
        const q=encodeURIComponent(it),[i,contas,inv]=await Promise.all([pega(`/items/${q}`),todas(`/accounts?itemId=${q}`),todas(`/investments?itemId=${q}`)]);
        return{id:it,fixa:fixas.includes(it),ok:i.status!=="LOGIN_ERROR",...(i.status==="LOGIN_ERROR"?{motivo:"autorizar"}:{}),nome:i.connector?.name||"Banco",atualizado:i.lastUpdatedAt||null,
          contas:await Promise.all(contas.map(async c=>({nome:c.name||"Conta",tipo:c.type||null,subtipo:c.subtype||null,saldo:num(c.balance),lancamentos:c.type==="BANK"?await lancs(c.id,c.owner):null,desde}))),
          // só o necessário: CPF, titular e número de conta ficam de fora de propósito
          investimentos:inv.filter(x=>x.status!=="TOTAL_WITHDRAWAL").map(x=>({id:x.id,nome:x.name||"Investimento",tipo:x.type||null,subtipo:x.subtype||null,bruto:num(x.amount),liquido:num(x.balance),aplicado:num(x.amountOriginal),
            inicio:dia(x.issueDate),vencimento:dia(x.dueDate),taxa:num(x.rate),indice:x.rateType||null,fixa:num(x.fixedAnnualRate),
            ...(x.type&&x.type!=="FIXED_INCOME"?{codigo:x.code||null,quantidade:num(x.quantity),unitario:num(x.value)}:{})}))};
      }catch(e){return{id:it,fixa:fixas.includes(it),ok:false,motivo:[400,403,404].includes(e?.status)?"nao_encontrado":"falhou",nome:"Banco",atualizado:null,contas:[],investimentos:[]};}
    }));
    return[200,{bancos}];
  }catch{return[502,{erro:"pluggy_fora_do_ar"}];}
}
export default async function handler(req,res){
  const[st,corpo]=await responder({metodo:req.method,autorizacao:req.headers.authorization,conexoes:req.headers["x-conexoes"],env:process.env});
  res.setHeader("Cache-Control","no-store");
  res.status(st).json(corpo);
}
