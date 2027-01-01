import { useState, useEffect, useMemo, useRef, useCallback, Component, Fragment } from "react";
// Matemática pura extraída para src/calc.mjs — testada por tests/calc.test.mjs (GitHub Actions)
import {
  CAT_INTERNAS, INDICES_RATE,
  _clampDia, _ymdC, _ddmm,
  calcRFAnual, calcValorAtualRF, calcValorAtualRFHistorico, mesclarIPCAcomPrevia, urlSerieBCB, lerSerieBCB, calcImpostoBR, calcImpostoAU,
  aporteMedio, totalProventoAgendado, diasAte,
  totaisTransacoes, totalSuper, resumoSuper, resumoIncolink, resumoDividendos, converterEmSuper, desfazerSuper, saldoBanco as saldoBancoCalc, parcelaValor, parcelaData,
  calcSaldos as calcSaldosPure, calcDividas as calcDividasPure, totaisPorPessoa as totaisPorPessoaPure,
  salarioMensal, converteMoeda, taxaMensalSim, simularJuros,
  semFotos, mesclarFotos, extraiFotosBase64, preverSaldo, gastoMedio, cicloDe, orcamentoNoCiclo, compararCenario, projetarPatrimonio, somarProjecoes, sobraMensal, FAIXA_TAXA, totalBens, bensEm, saldoSuper,
  soAtivos, soEncerrados, encerrarInvestimento, casaProvento, proventosDoAtivo, valorMercado, mesclarSnapshot, separarRecorrentes,
  validaInvestimento, corretagemDeCompra, valorAplicado, validaProvento, backfillVinculoProvento, mesDe, mesKeyDe,
  resumoProventos, yieldCarteira, sanitizaFontes, marcaFonteLegado, limpaDyDeFonteDuvidosa, addDias, montarAgendaPush, pendentesRecorrencia,
  compraAcao, vendaAcao, pendentesRecorrenciaSW, relatorioMensal, compararMeses, serieGastoAcumulado, extratoComSaldo,
  faturasCartao, pagamentosSoltos, ligarAoCartao, posicaoRV,
rentabilidadeRF, serieRentabilidadeRF, composicaoAcoes,
rentabilidadeAcoesDesdeInicio, rentabilidadeAcoes,
isRFAtivo,
calcValorLiquidoRF,
grahamDefensivo, numeroGraham, precoTetoBazin, checklistBuyAndHold, CHECKLIST_PADRAO, cagrLucro,
filtraFii, FII_PADRAO, serieRendimentosFii, resumoRendimentosFii, serieRecortada, coberturaFfoFii,
} from "./calc.mjs";
import {buscarAjuda} from "./ajuda.mjs";
import {NOVIDADES,novidadesPara,marcarVistas} from "./novidades.mjs";
import {SUPA_URL,SUPA_KEY} from "./supaPublico.mjs";
import {analisarBanco,recorte,codigoConexao,ligarConexao,lancamentosDoBanco,conferirConta,fecharSaldo,naDataDoBanco,dadosDoBanco,nomeDoBanco,montarAjustes,aplicarAjustes} from "./banco.mjs";
import {decodificar,parseOFX,parseCSV,parsePDF,montarLinhas,criarApelidos,casarRecorrencias,acharRegra,regraCasa,salvarRegra,categorizarItens,textoDeRegra,sugerirBanco,conciliar,acharIgual,aplicarImportacao,acharOutraPonta,lerValor} from "./extrato.mjs";
import {criarSync,mesclar3} from "./sync.mjs";
import pdfUrl from "pdfjs-dist/legacy/build/pdf.min.mjs?url";
import pdfWorkerUrl from "pdfjs-dist/legacy/build/pdf.worker.min.mjs?url";
import {configurarNf, enfileirar, drenar, urlAssinada} from "./nfstore.mjs";

// Chave pública VAPID (par gerado para este app; a privada é secret no Cloudflare)
const VAPID_PUBLIC="BPG9T3yvnIUJjBeIhAJz28UPwa8qSRuRFqlu-R4tnHcXqHQ20-4BwnZ4IFCSBB_k87dD5pxpgWS1E-eHjx8W6JI";
const _b64uToU8=s=>{const p="=".repeat((4-s.length%4)%4);const b=atob((s+p).replace(/-/g,"+").replace(/_/g,"/"));return Uint8Array.from(b,c=>c.charCodeAt(0));};

const WORKER="https://controlfinanceiro.leeo-parms.workers.dev";
const supa={
  h:{"Content-Type":"application/json","apikey":SUPA_KEY,"Authorization":`Bearer ${SUPA_KEY}`},
  ah:t=>({"Content-Type":"application/json","apikey":SUPA_KEY,"Authorization":`Bearer ${t}`}),
  async signUp(e,p){return(await fetch(`${SUPA_URL}/auth/v1/signup`,{method:"POST",headers:supa.h,body:JSON.stringify({email:e,password:p})})).json();},
  async signIn(e,p){return(await fetch(`${SUPA_URL}/auth/v1/token?grant_type=password`,{method:"POST",headers:supa.h,body:JSON.stringify({email:e,password:p})})).json();},
  async signOut(t){await fetch(`${SUPA_URL}/auth/v1/logout`,{method:"POST",headers:supa.ah(t)});},
  // Dispara o email de "esqueci minha senha" (GoTrue: sempre 200, mesmo se o
  // email não existir — não dá pra saber, por desenho, evita enumeração de
  // contas). redirectTo vira query param; o link do email volta com
  // #access_token=...&type=recovery anexado a essa URL.
  async recover(e,redirectTo){
    const resp=await fetch(`${SUPA_URL}/auth/v1/recover?redirect_to=${encodeURIComponent(redirectTo)}`,{method:"POST",headers:supa.h,body:JSON.stringify({email:e})});
    if(!resp.ok){const err=new Error("Supabase recover HTTP "+resp.status);err.status=resp.status;throw err;}
  },
  // Troca a senha usando o access_token temporário do link de recovery
  // (não o token de sessão normal — supa.ah funciona igual, é só um Bearer).
  async updatePassword(t,novaSenha){
    const resp=await fetch(`${SUPA_URL}/auth/v1/user`,{method:"PUT",headers:supa.ah(t),body:JSON.stringify({password:novaSenha})});
    if(!resp.ok){const err=new Error("Supabase updatePassword HTTP "+resp.status);err.status=resp.status;throw err;}
  },
  // Troca o refresh_token por um access_token novo (o access dura ~1h)
  async refresh(rt){const r=await fetch(`${SUPA_URL}/auth/v1/token?grant_type=refresh_token`,{method:"POST",headers:supa.h,body:JSON.stringify({refresh_token:rt})});if(!r.ok)return null;return r.json();},
  async load(t,id){
    const resp=await fetch(`${SUPA_URL}/rest/v1/profiles?id=eq.${id}&select=data,updated_at`,{headers:supa.ah(t)});
    if(!resp.ok){const e=new Error("Supabase load HTTP "+resp.status);e.status=resp.status;throw e;} // 4xx/5xx (ex: restoring) -> erro, NÃO conta vazia
    const r=await resp.json();
    if(!Array.isArray(r)) throw new Error("Resposta inesperada do servidor"); // formato errado -> erro
    const row=r?.[0];
    if(!row)return null; // array vazio = conta realmente nova
    const d=row.data||null;
    if(d)d.__updated_at=row.updated_at; // usado só para a proteção local×nuvem no boot; nunca é salvo de volta
    return d;
  },
  // Igual a load(), mas só pede updated_at — usado pelo polling (puxar) para
  // decidir SE precisa buscar o payload completo, sem baixar o JSON inteiro
  // a cada 25s só pra descobrir que nada mudou (custo real de egress: bug
  // achado em 17/07/2026, ~16KB por poll × 2-3 pessoas × dia inteiro de aba
  // aberta).
  async loadTs(t,id){
    const resp=await fetch(`${SUPA_URL}/rest/v1/profiles?id=eq.${id}&select=updated_at`,{headers:supa.ah(t)});
    if(!resp.ok){const e=new Error("Supabase loadTs HTTP "+resp.status);e.status=resp.status;throw e;}
    const r=await resp.json();
    if(!Array.isArray(r)) throw new Error("Resposta inesperada do servidor");
    const row=r?.[0];
    return row?row.updated_at:null; // null = conta sem dados na nuvem ainda
  },
  // Devolve o updated_at REALMENTE gravado (~60 bytes): é ele que o motor de
  // sincronização compara depois para saber se outro aparelho salvou.
  async save(t,id,d){
    const ts=new Date().toISOString();
    const resp=await fetch(`${SUPA_URL}/rest/v1/profiles?select=updated_at`,{method:"POST",headers:{...supa.ah(t),"Prefer":"resolution=merge-duplicates,return=representation"},body:JSON.stringify({id,data:d,updated_at:ts})});
    if(!resp.ok){const e=new Error("Supabase save HTTP "+resp.status);e.status=resp.status;throw e;}
    const r=await resp.json().catch(()=>null);
    return (Array.isArray(r)&&r[0]?.updated_at)||ts;
  },
  // Backups automáticos (tabela public.backups — ver backups.sql)
  async backupInsert(t,data){const resp=await fetch(`${SUPA_URL}/rest/v1/backups`,{method:"POST",headers:supa.ah(t),body:JSON.stringify({data})});if(!resp.ok){const e=new Error("backup insert HTTP "+resp.status);e.status=resp.status;throw e;}},
  async backupList(t){const resp=await fetch(`${SUPA_URL}/rest/v1/backups?select=id,created_at&order=created_at.desc`,{headers:supa.ah(t)});if(!resp.ok){const e=new Error("backup list HTTP "+resp.status);e.status=resp.status;throw e;}return resp.json();},
  async backupGet(t,id){const resp=await fetch(`${SUPA_URL}/rest/v1/backups?id=eq.${id}&select=data`,{headers:supa.ah(t)});if(!resp.ok){const e=new Error("backup get HTTP "+resp.status);e.status=resp.status;throw e;}const r=await resp.json();return r?.[0]?.data||null;},
  async backupDelete(t,ids){if(!ids.length)return;const resp=await fetch(`${SUPA_URL}/rest/v1/backups?id=in.(${ids.join(",")})`,{method:"DELETE",headers:supa.ah(t)});if(!resp.ok){const e=new Error("backup delete HTTP "+resp.status);e.status=resp.status;throw e;}},
  async loadShared(codigo){const r=await com401(t=>fetch(`${SUPA_URL}/rest/v1/rpc/load_shared`,{method:"POST",headers:supa.ah(t),body:JSON.stringify({p_codigo:codigo})}).then(x=>{if(x.status===401){const e=new Error("401");e.status=401;throw e;}return x;})).catch(()=>null);if(!r||!r.ok)return null;const d=await r.json();return d||null;},
  async rpcGrupo(fn,codigo){return com401(async t=>{const r=await fetch(`${SUPA_URL}/rest/v1/rpc/${fn}`,{method:"POST",headers:supa.ah(t),body:JSON.stringify({p_codigo:codigo})});if(!r.ok){const e=new Error(`${fn} HTTP ${r.status}`);e.status=r.status;throw e;}return r.json();});},
  async saveShared(codigo,d){await com401(async t=>{const r=await fetch(`${SUPA_URL}/rest/v1/rpc/save_shared`,{method:"POST",headers:supa.ah(t),body:JSON.stringify({p_codigo:codigo,p_data:d})});if(!r.ok){const e=new Error("save_shared HTTP "+r.status);e.status=r.status;throw e;}});},
};

// Token lido NA HORA (não preso em closure) — mesmo motivo do com401.
configurarNf({url:SUPA_URL,key:SUPA_KEY,getToken:async()=>lsGet("session")?.token||(await renovarSessao())?.token});

const D={bg:"#0a0e1a",bg2:"#0f1629",bg3:"#151d35",card:"#111827",card2:"#1a2235",border:"#1e2d4a",border2:"#253352",green:"#00d084",red:"#ff4757",blue:"#3b82f6",gold:"#f59e0b",purple:"#8b5cf6",text:"#f1f5f9",text2:"#94a3b8",text3:"#8a9bb5"};
const CORES=[D.green,D.blue,D.purple,D.gold,D.red,"#06b6d4","#ec4899"];
// ── Sessão: renovação automática do token ─────────────────────────────────────
// O access_token do Supabase dura ~1h. Sem renovar, o app "morre" em silêncio
// (banner de sem conexão, IA com 401). Aqui: renova usando o refresh_token,
// com trava para não renovar duas vezes ao mesmo tempo.
let _renovando=null;
async function renovarSessao(){
  if(_renovando)return _renovando;
  _renovando=(async()=>{
    try{
      const s=lsGet("session");
      if(!s?.refresh)return null;               // sessão antiga, sem refresh guardado → precisa relogar 1x
      const r=await supa.refresh(s.refresh);
      if(!r?.access_token)return null;          // refresh vencido/revogado → relogar
      const ns={...s,token:r.access_token,refresh:r.refresh_token||s.refresh,user:r.user||s.user,ts:Date.now()};
      lsSet("session",ns);                      // authHdr() e os saves passam a usar o token novo
      return ns;
    }catch{return null;}
  })();
  try{return await _renovando;}finally{_renovando=null;}
}
// Salva na nuvem lendo o token NA HORA (não um token velho preso na closure);
// se tomar 401, renova a sessão e tenta mais uma vez.
// Estado global de falha de save — lido pelo banner. Reseta a "" no próximo save OK.
function parseSupaTs(s){
  if(!s)return 0;
  const temFuso=/[Zz]|[+-]\d\d:\d\d$/.test(s);
  return new Date(temFuso?s:s+"Z").getTime();
}
let _saveErroGlobal="";const _saveErroOuvintes=new Set();
function setSaveErro(msg){_saveErroGlobal=msg;_saveErroOuvintes.forEach(fn=>fn(msg));}
let _pendenteDeSalvar=false; // true enquanto existir uma gravação que ainda não foi confirmada pela nuvem
// ⚠️ PONTO ÚNICO DE GRAVAÇÃO — a trava anti-base64 mora aqui de propósito.
// Incidente 29/06-11/07/2026: uma foto de NF de 2,82MB dentro de
// `transacoes[].nfImg` fazia TODO boot baixar 2,13MB (gzip). Enquanto a
// limpeza estiver neste choke point, nenhum caminho de entrada — setData,
// importar(), restauração de backup, aba antiga ainda aberta com build velho —
// consegue pôr imagem em `profiles.data`, mesmo um caminho que ainda não
// existe. A ordem é enfileirar → limpar → gravar: inverter perde a foto.
async function sanitizarParaNuvem(id,dados){
  // ⚠️ Segunda trava, mesmo choke point: número de MERCADO sem fonte apurada
  // não se grava. A regra nº 4 ("números nunca vêm da IA") foi violada em 3
  // pontos e ninguém percebeu por meses — o preço vindo do modelo era
  // INDETECTÁVEL, porque qualquer valor plausível passa. Aqui o dado sem
  // `fonteCotacao` reconhecida é REMOVIDO, não aceito: se um caminho novo
  // esquecer de marcar, ele é barrado na gravação, não na revisão.
  const f=sanitizaFontes(dados);
  if(f.removidos.length)console.warn("[fonte] dado de mercado sem origem apurada, removido:",f.removidos);
  dados=f.limpo;
  const {limpo,fotos}=extraiFotosBase64(dados);
  if(!fotos.length)return dados;                    // caminho normal, custo zero
  console.warn("[nf] base64 barrado no payload:",fotos.length,"foto(s) — indo para a fila local");
  await enfileirar(id,fotos);                       // se JOGAR, o save aborta e a foto fica no perfil
  return limpo;
}
// Motor de sincronização (src/sync.mjs). Toda edição passa por
// motor.registrar() — grava no aparelho e marca "pendente" NA HORA — e só depois
// sobe. Ver o cabeçalho do sync.mjs para o bug que isto corrige.
const motor=criarSync({
  chaves:{dados:id=>kAllProfiles(id),ts:id=>kAllProfilesTs(id),base:id=>`sync_base:${id}`,pend:id=>`sync_pend:${id}`},
  ls:{get:k=>lsGet(k),set:(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v));return true;}catch{return false;}},del:k=>localStorage.removeItem(k)},
  nuvem:{
    ts:async id=>{const v=await com401(t=>supa.loadTs(t,id));return v?parseSupaTs(v):null;},
    load:async id=>{const r=await com401(t=>supa.load(t,id));if(!r)return null;const ts=parseSupaTs(r.__updated_at);delete r.__updated_at;return {data:r,ts};},
    save:async(id,d)=>parseSupaTs(await com401(t=>supa.save(t,id,d))),
  },
  sanitizar:(id,d)=>sanitizarParaNuvem(id,d),
  vazio:()=>EMPTY_ALL,
  aoMesclar:(id,antes,junto)=>_aoMesclar(id,antes,junto),
  aoEstado:e=>{
    if(e==="disco")setSaveErro("A memória deste aparelho está cheia — não feche o app até aparecer \"salvo na nuvem\".");
    _estadoSync=e;_estadoOuvintes.forEach(fn=>fn(e));
  },
});
let _aoMesclar=()=>{};                             // o componente liga na montagem
let _estadoSync="";const _estadoOuvintes=new Set(); // "" | pendente | salvando | salvo | disco
async function salvarNuvem(id){
  try{
    await motor.sincronizar(id);
    _pendenteDeSalvar=false;setSaveErro("");
  }catch(e){
    _pendenteDeSalvar=true;
    setSaveErro(e?.status===401||/sem sess/.test(e?.message||"")
      ?"Sua sessão venceu — saia e entre de novo. O que você lançou está guardado neste aparelho e sobe depois."
      :"Ainda não subiu para a nuvem — verifique a internet. Está guardado neste aparelho e vou tentar de novo.");
    throw e;
  }
}
// Vigia de gravação: se um save falhar, ninguém mais o repete sozinho — sem
// isto, o banner de erro ficava aceso para sempre e a última edição podia
// nunca chegar à nuvem até você editar de novo por acaso. Este vigia tenta de
// novo com o all_profiles ATUAL (sempre a verdade, pois o local grava primeiro
// — ver setData) quando a rede volta, a aba volta ao foco, e por um relógio de
// fundo com backoff crescente.
function iniciarVigiaDeSalvamento(getSessionId){
  const ESPERAS=[4000,10000,25000,45000,60000];
  // ⚠️ Teto adicionado em 08/08/2026. O fix de 19/07 capou o `tentar()` do sync
  // principal (MAX_TENTATIVAS=20) mas NÃO este — e o CLAUDE.md deixava parecer
  // que os dois tinham sido capados. Aqui `tentativa` saturava só o INTERVALO
  // em 60s e a linha final reagendava para sempre. Baixo custo de egress (é
  // POST), mas `importar()` aceita arquivo arbitrário: um import grande que
  // falhe punha um POST de megabytes num loop sem fim.
  const MAX_FALHAS=20;
  let tentativa=0,falhas=0,timer=null,rodando=false,esgotado=false;
  async function tentar(){
    if(rodando||esgotado)return;
    if(!_pendenteDeSalvar){timer=setTimeout(tentar,ESPERAS[0]);return;}
    const id=getSessionId();
    if(!id){timer=setTimeout(tentar,ESPERAS[0]);return;}
    rodando=true;
    try{await salvarNuvem(id);tentativa=0;falhas=0;}
    catch(erro){
      console.error("[vigia] falha ao salvar:",erro?.status,erro?.message||erro);
      tentativa=Math.min(tentativa+1,ESPERAS.length-1);
      if(++falhas>=MAX_FALHAS){
        esgotado=true;rodando=false;
        setSaveErro("Não consegui salvar na nuvem depois de várias tentativas. Seus dados estão seguros neste aparelho — recarregue a página.");
        console.error("[vigia] esgotado após",MAX_FALHAS,"falhas — parando de tentar sozinho");
        return; // não reagenda: só reload ou nova sessão recomeça
      }
    }
    rodando=false;
    timer=setTimeout(tentar,ESPERAS[tentativa]);
  }
  // `esgotado` é variável de closure, não state — mesmo motivo documentado no
  // tentar() do sync: retomar() é definido uma vez e leria state obsoleto.
  const retomar=()=>{if(esgotado)return;clearTimeout(timer);tentar();};
  window.addEventListener("online",retomar);
  document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="visible")retomar();});
  timer=setTimeout(tentar,ESPERAS[0]);
}

// Executa uma chamada autenticada, renovando a sessão e repetindo 1x se tomar 401
async function com401(fn){
  const t=lsGet("session")?.token;
  if(!t)throw new Error("sem sessão");
  try{return await fn(t);}
  catch(e){
    if(e?.status===401){const ns=await renovarSessao();if(!ns)throw e;return await fn(ns.token);}
    throw e;
  }
}
// Backup automático: 1×/dia ao abrir o app, sem fotos de NF, guarda os últimos 14.
// NUNCA pode quebrar o app: qualquer falha é silenciosa (ex.: tabela ainda não criada).
async function backupAutomatico(all){
  try{
    const last=lsGet("last_backup_at");
    if(last&&(Date.now()-new Date(last).getTime())<24*60*60*1000)return;
    await com401(t=>supa.backupInsert(t,semFotos(all)));
    lsSet("last_backup_at",new Date().toISOString());
    const lista=await com401(t=>supa.backupList(t));
    const velhos=(lista||[]).slice(14).map(b=>b.id);
    if(velhos.length)await com401(t=>supa.backupDelete(t,velhos));
  }catch{}
}
// Push: recalcula e regrava a agenda de avisos (só se o usuário ativou o sino)
async function sincronizarAgendaPush(all){
  try{
    if(!lsGet("push_on"))return;
    const h=new Date();const hs=`${h.getFullYear()}-${String(h.getMonth()+1).padStart(2,"0")}-${String(h.getDate()).padStart(2,"0")}`;
    const eventos=[];
    for(const pid of Object.keys(all||{})){
      const p=all[pid];if(!p||typeof p!=="object")continue;
      eventos.push(...montarAgendaPush({proventosAgendados:p.proventosAgendados||[],recorrencias:p.recorrencias||[],hojeStr:hs,dias:7}));
    }
    await com401(t=>fetch(`${SUPA_URL}/rest/v1/push_agenda?enviado=eq.false`,{method:"DELETE",headers:supa.ah(t)}).then(r=>{if(!r.ok){const e=new Error("agenda del "+r.status);e.status=r.status;throw e;}}));
    if(eventos.length)await com401(t=>fetch(`${SUPA_URL}/rest/v1/push_agenda`,{method:"POST",headers:supa.ah(t),body:JSON.stringify(eventos)}).then(r=>{if(!r.ok){const e=new Error("agenda ins "+r.status);e.status=r.status;throw e;}}));
  }catch{}
}

const PROFILES=[{id:"br",label:"🇧🇷 Brasil",currency:"R$",market:"brazil",locale:"pt-BR"},{id:"au",label:"🇦🇺 Austrália",currency:"A$",market:"australia",locale:"en-AU"},{id:"us",label:"🇺🇸 EUA",currency:"US$",market:"usa",locale:"en-US"}];

// Calcula se a bolsa de um perfil está aberta AGORA (sem API, usa horário local de cada bolsa)
// B3: 10-17 Brasília | ASX: 10-16 Sydney | NYSE: 9:30-16 Nova York. Seg-sex.

// Nome do mercado por perfil (para textos e prompts de IA) — cobre os 3 países
function nomeMercado(profileId){
  return {br:"bolsa brasileira B3",us:"bolsa americana (NYSE/Nasdaq)",au:"bolsa australiana ASX"}[profileId]||"bolsa australiana ASX";
}
function nomeMercadoCurto(profileId){
  return {br:"brasileira B3",us:"americana NYSE/Nasdaq",au:"australiana ASX"}[profileId]||"australiana ASX";
}
function nomeIndice(profileId){
  return {br:"Ibovespa",us:"S&P 500",au:"ASX 200"}[profileId]||"ASX 200";
}
function nomePais(profileId){
  return {br:"brasileiro",us:"americano",au:"australiano"}[profileId]||"australiano";
}

function mercadoAberto(profileId){
  const tz={br:"America/Sao_Paulo",au:"Australia/Sydney",us:"America/New_York"}[profileId];
  if(!tz)return null;
  try{
    const agora=new Date();
    const fmt=new Intl.DateTimeFormat("en-US",{timeZone:tz,weekday:"short",hour:"2-digit",minute:"2-digit",hour12:false});
    const parts=fmt.formatToParts(agora);
    const wd=parts.find(p=>p.type==="weekday")?.value;
    let h=parseInt(parts.find(p=>p.type==="hour")?.value||"0");
    const m=parseInt(parts.find(p=>p.type==="minute")?.value||"0");
    if(h===24)h=0;
    const mins=h*60+m;
    if(["Sat","Sun"].includes(wd))return false;
    const janela={br:[600,1020],au:[600,960],us:[570,960]}[profileId]; // em minutos
    return mins>=janela[0]&&mins<janela[1];
  }catch{return null;}
}
const CAT_D_DEF=["Alimentação","Transporte","Saúde","Lazer","Moradia","Educação","Assinatura","Vestuário","Outros"];
const CAT_R_DEF=["Salário","Freelance","Investimentos","Aluguel","Dividendos","Bônus","Outros"];
const TIPOS_INV=["Ações","FII","ETF","Cripto","Renda Fixa","Tesouro Direto","Outros"];
const INDICES_RF=["CDI","IPCA","Selic","IGPM","Prefixado"];
const MESES=["Jan","Fev","Mar","Abr","Mai","Jun","Jul","Ago","Set","Out","Nov","Dez"];
const TABS=["Dashboard","Bancos","Lançamentos","Cartão","Investimentos","Metas","Análise","Splitwise","Relatórios","Previsão"];
const TAB_ICONES=["📊","🏦","🧾","💳","📈","🎯","🔍","👥","📄","🔮"];
// Polimento global: tipografia nativa, foco visível nos campos,
// microinterações nos botões e barra de rolagem discreta.
const GS2=`
  *{-webkit-tap-highlight-color:transparent}
  body{font-family:-apple-system,BlinkMacSystemFont,"SF Pro Text","Segoe UI",Roboto,Inter,Arial,sans-serif;-webkit-font-smoothing:antialiased;text-rendering:optimizeLegibility;
    background:
      radial-gradient(1100px 520px at 85% -10%, rgba(0,208,132,0.26), transparent 60%),
      radial-gradient(900px 520px at -15% 25%, rgba(59,130,246,0.22), transparent 60%),
      radial-gradient(800px 600px at 110% 85%, rgba(139,92,246,0.20), transparent 60%),
      #05080f !important;
    background-attachment:fixed}
  body::before{content:"";position:fixed;top:0;left:0;right:0;height:3px;z-index:999;pointer-events:none;
    background:linear-gradient(90deg,${D.green},#06b6d4,${D.purple},${D.green});background-size:300% 100%;
    animation:cfEnergia 8s linear infinite;opacity:0.9}
  @keyframes cfEnergia{0%{background-position:0% 0}100%{background-position:300% 0}}
  input,select,textarea{transition:border-color .15s ease, box-shadow .15s ease}
  input:focus,select:focus,textarea:focus{outline:none;border-color:${D.blue}99 !important;box-shadow:0 0 0 3px ${D.blue}26}
  button{transition:opacity .12s ease, transform .05s ease, box-shadow .15s ease}
  button:active{transform:scale(0.985)}
  ::-webkit-scrollbar{width:8px;height:6px}
  ::-webkit-scrollbar-track{background:transparent}
  ::-webkit-scrollbar-thumb{background:${D.border2};border-radius:4px}
  ::selection{background:${D.blue}55}
`;
const WL_CATS=["Todas","Banco","Infraestrutura","Fundo Imobiliário","Energia","Tecnologia","Varejo","Saúde","Agronegócio","Mineração","Petróleo","ETF","Exterior","Outros"];
const IND_COMP=[
  {key:"preco",label:"Preço",fmt:(v,cur)=>v!=null?`${cur} ${Number(v).toFixed(2)}`:"—",higher:false},
  {key:"pl",label:"P/L",fmt:v=>v!=null?Number(v).toFixed(1)+"x":"—",higher:false},
  {key:"pvp",label:"P/VP",fmt:v=>v!=null?Number(v).toFixed(2)+"x":"—",higher:false},
  {key:"dy",label:"DY",fmt:v=>v!=null?Number(v).toFixed(2)+"%":"—",higher:true},
  {key:"roe",label:"ROE",fmt:v=>v!=null?Number(v).toFixed(2)+"%":"—",higher:true},
  {key:"divida_ebitda",label:"Dív/EBITDA",fmt:v=>v!=null?Number(v).toFixed(2)+"x":"—",higher:false},
  {key:"cagr_lucro",label:"CAGR",fmt:v=>v!=null?Number(v).toFixed(2)+"%":"—",higher:true},
  {key:"margem_liquida",label:"Margem",fmt:v=>v!=null?Number(v).toFixed(2)+"%":"—",higher:true},
];

const hoje=new Date(),MES_ATUAL=hoje.getMonth(),ANO_ATUAL=hoje.getFullYear();
// Data de HOJE no fuso do aparelho, lida na hora. Era hoje.toISOString() — UTC:
// em Sydney, antes das 11h, todo lançamento "de hoje" saía com a data de ONTEM;
// e, com o app aberto há dias, com a data em que ele foi aberto.
const hojeLocal=()=>_ymdC(new Date());
// ⚠️ Mês de um lançamento se compara por STRING, NUNCA por new Date(data).
// `new Date("2026-08-01")` é meia-noite UTC: em São Paulo (−3) e Nova York (−4)
// vira 31/07 local e o lançamento do dia 1º cai no mês ANTERIOR. Medido em
// 21/08/2026 com dados reais: 5 lançamentos do AU sumiam de agosto — R$ 85,00
// de receita e R$ 331,52 de despesa, R$ 246,52 de saldo. Em Sydney (+10) o
// defeito não aparece, e foi por isso que sobreviveu tanto tempo.
// `mesKeyDe` é a única forma daqui pra frente; _ymdC (calc.mjs) faz o
// equivalente para data completa. A defesa já existia nos dois e mesmo assim
// não tinha sido aplicada aqui — ver a regra no CLAUDE.md.
const mesKeyAtual=mesKeyDe(ANO_ATUAL,MES_ATUAL);
// Seletor de mês: índice relativo a janeiro do ano corrente; negativo = ano
// anterior (-1 = dez passado). Sem isto, em 1º/jan todo o ano anterior sumia da tela.
const MESES_OPC=Array.from({length:24},(_,k)=>k-12);
const rotuloMes=(i,curto)=>{const m=MESES[((i%12)+12)%12];return `${curto?m.slice(0,3):m} ${ANO_ATUAL+Math.floor(i/12)}`;};
const EMPTY={transacoes:[],faturas:[],investimentos:[],metas:[],bancos:[],supers:[],bens:[],orcamentos:[],ancoraCiclo:null,regrasImportacao:[],gastoFora:[],recorrencias:[],dividendos:[],proventosAgendados:[],watchlist:[],alertas:[],historico:[],aporteMensal:0,salario:null,catD:[...CAT_D_DEF],catR:[...CAT_R_DEF]};
const EMPTY_ALL={br:{...EMPTY},au:{...EMPTY}};
const lsGet=k=>{try{const v=localStorage.getItem(k);return v?JSON.parse(v):null;}catch{return null;}};
const lsSet=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v));}catch{}};
// Chaves de cache de perfil ESCOPADAS por user_id — sem isso, trocar de conta no
// mesmo navegador podia ler/gravar o perfil da conta ANTERIOR por cima da nova
// (bug real, 16/07/2026: perfil da conta A foi salvo na nuvem da conta B). Toda
// leitura/escrita de all_profiles/all_profiles_ts/active_profile passa por aqui
// — nunca usar a chave "crua" (sem :uid) direto de novo.
const kAllProfiles=userId=>`all_profiles:${userId}`;
const kAllProfilesTs=userId=>`all_profiles_ts:${userId}`;
const kActiveProfile=userId=>`active_profile:${userId}`;
// Mesma classe de bug, achada em 19/07/2026: identidade do Splitwise (quais
// grupos você participa, seu nome nos grupos, convite pendente) também
// vazava entre contas no mesmo navegador, sem escopo por user_id.
const kSwGrupos=userId=>`sw_grupos:${userId}`;
const kSwAtivo=userId=>`sw_ativo:${userId}`;
const kSwNome=userId=>`sw_nome:${userId}`;
const kSwSolicitado=userId=>`sw_solicitado:${userId}`;
// Config do checklist Buy and Hold (quais critérios contam + corte de liquidez).
// Nasce ESCOPADA por user_id — é a terceira vez que este padrão aparece na base
// (all_profiles em 16/07, sw_* em 19/07), e as duas primeiras custaram dias de
// investigação por vazarem dado entre contas. NÃO é limpa no logout, mesma
// decisão do sw_*: a proteção vem do escopo, não de apagar; limpar só faria o
// usuário reconfigurar o método a cada sessão.
const kChecklistConfig=userId=>`checklist_config:${userId}`;
// Config da triagem de FIIs. QUARTA vez que este padrão aparece — nasce
// escopada. Não é limpa no logout, mesma decisão do sw_* e do
// kChecklistConfig: a proteção vem do escopo, não de apagar, e config de
// método deve sobreviver entre sessões da mesma conta.
const kFiiConfig=userId=>`fii_config:${userId}`;
const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,5);
const fmtM=(v,cur="R$")=>cur+" "+Number(v||0).toLocaleString("pt-BR",{minimumFractionDigits:2,maximumFractionDigits:2});
const fmtPct=v=>v!=null?Number(v).toFixed(2)+"%":"—";

// ===== IMPORTAÇÃO DE EXTRATO (OFX / CSV) =====
// OFX/CSV/PDF, nome do estabelecimento, categoria e duplicatas: src/extrato.mjs
// Aqui fica só o que depende do navegador. A biblioteca de PDF (~1,5MB) só é
// baixada quando você escolhe um PDF; a leitura acontece no aparelho.
async function lerPDF(buf){
  // Importado por URL, e não como parte do app: o nome do arquivo depende só do
  // conteúdo da biblioteca, então publicar uma versão nova NÃO o tira do ar para
  // quem está com a página aberta. Erro real do Leo no Safari em 28/12/2026:
  // "Importing a module script failed".
  let pdfjs;
  try{pdfjs=await import(/* @vite-ignore */ new URL(pdfUrl,location.href).href);}
  catch(e){console.error("[pdf] biblioteca:",e);throw new Error("não consegui baixar o leitor de PDF. Recarregue a página e tente de novo");}
  pdfjs.GlobalWorkerOptions.workerSrc=pdfWorkerUrl;
  const task=pdfjs.getDocument({data:new Uint8Array(buf),isEvalSupported:false});
  let desistir;const cancelou=new Promise((_,no)=>{desistir=()=>no(new Error("cancelado"));});
  task.onPassword=(cb,motivo)=>{
    const s=window.prompt(motivo===2?"Senha incorreta. Tente de novo:":"Este PDF tem senha (normalmente são dígitos do CPF). A senha é usada só aqui e não é guardada:");
    if(s==null)desistir();else cb(s);
  };
  try{
    const doc=await Promise.race([task.promise,cancelou]);
    const paginas=[];
    for(let i=1;i<=doc.numPages;i++){
      const c=await (await doc.getPage(i)).getTextContent();
      paginas.push(montarLinhas(c.items.filter(x=>x.str).map(x=>({s:x.str,x:x.transform[4],y:x.transform[5],w:x.width,h:x.height}))));
    }
    return paginas;
  }finally{task.destroy().catch(()=>{});}
}

// calcRFAnual / calcValorAtualRF / calcImpostoBR / calcImpostoAU → src/calc.mjs

const authHdr=()=>{const t=lsGet("session")?.token;return t?{"Authorization":`Bearer ${t}`}:{};};
async function askClaude(prompt,maxTokens=900,images=[]){
  try{
    const content=images.length>0?[...images.map(({base64,mediaType})=>({type:"image",source:{type:"base64",media_type:mediaType||"image/jpeg",data:base64}})),{type:"text",text:prompt}]:[{type:"text",text:prompt}];
    const res=await fetch(WORKER,{method:"POST",headers:{"Content-Type":"application/json",...authHdr()},body:JSON.stringify({model:"claude-sonnet-4-5",max_tokens:maxTokens,messages:[{role:"user",content}]})});
    // Lê o corpo ANTES de decidir o erro — o worker sempre devolve {error:{message}}
    // com o motivo real (ex.: "Gemini falhou (cota excedida) e o Claude também...").
    // Jogar isso fora e mostrar só "HTTP 502" escondia o diagnóstico de verdade.
    let d=null;
    try{d=await res.json();}catch{} // corpo pode vir vazio/não-JSON numa falha de infraestrutura crua
    if(!res.ok)throw new Error(d?.error?.message||`HTTP ${res.status}`);
    if(d.error)throw new Error(d.error.message);
    return d.content.filter(b=>b.type==="text").map(b=>b.text).join("").replace(/```json|```/g,"").trim();
  }catch(e){console.error("askClaude:",e);throw e;}
}

// Cache de preços em memória (evita buscar o mesmo ticker repetidamente)
const _precoCache = {};
const PRECO_TTL = 15000; // 15 segundos

async function fetchPrecoReal(ticker, profileId, full=false) {
  const market = profileId || "au";
  const cacheKey = `${ticker}_${market}_${full?"f":"s"}`;
  const cached = _precoCache[cacheKey];
  if (cached && (Date.now() - cached.ts) < PRECO_TTL) return cached.data;
  try {
    const r = await fetch(`${WORKER}/quote?ticker=${encodeURIComponent(ticker)}&market=${market}${full?"&full=1":""}`);
    if (!r.ok) return null;
    const d = await r.json();
    if (d?.preco_atual) {
      _precoCache[cacheKey] = { data: d, ts: Date.now() };
      return d;
    }
  } catch {}
  return null;
}

const GS=`*{box-sizing:border-box;margin:0;padding:0;}body{background:${D.bg};color:${D.text};font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;}input,select,textarea{background:${D.bg3};color:${D.text};border:1px solid ${D.border2};border-radius:8px;padding:8px 12px;font-size:13px;width:100%;outline:none;transition:border-color .2s;}input:focus,select:focus{border-color:${D.green};}input::placeholder{color:${D.text3};}select option{background:${D.bg3};}::-webkit-scrollbar{width:4px;height:4px;}::-webkit-scrollbar-thumb{background:${D.border2};border-radius:2px;}:root{color-scheme:dark;}select{-webkit-appearance:none;appearance:none;background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='6'%3E%3Cpath d='M1 1l4 4 4-4' fill='none' stroke='%2394a3b8' stroke-width='1.6'/%3E%3C/svg%3E")!important;background-repeat:no-repeat!important;background-position:right 10px center!important;padding-right:28px!important;}input[type=checkbox]{accent-color:${D.green};}.topo{position:sticky;top:8px;z-index:50;}.abas{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:2px;}.aba{flex-direction:row;justify-content:center;font-size:11px;padding:8px 6px;}@media (max-width:600px){.topo{position:static;}.abas{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));}.aba{flex-direction:column;justify-content:center;font-size:10px;padding:7px 1px;min-height:46px;}input:not([type=checkbox]),select,textarea{font-size:16px!important;}}`;

const GRAF_HELP={
  barras:"📊 Barras — receitas (verde) e despesas (vermelho) de cada um dos últimos 6 meses, lado a lado. Serve para comparar o que entrou e o que saiu, mês a mês.",
  patrimonio:"💰 Patrimônio — quanto você TEM ao longo do tempo: saldo dos bancos + investimentos, mês a mês. O último ponto é o valor de hoje. Toque nos pontos para ver o valor de cada mês.",
  pizza_d:"🥧 Despesas — suas despesas do mês atual divididas por categoria. Toque numa fatia para ver os lançamentos daquela categoria.",
  pizza_r:"🥧 Receitas — suas receitas do mês atual divididas por categoria. Toque numa fatia para ver os lançamentos daquela categoria.",
  linha:"📈 Linha — fluxo de caixa acumulado dos últimos 6 meses: soma de (receitas − despesas) mês a mês. Subindo = você guardou; descendo = gastou mais do que ganhou. Não é o patrimônio; usa só o que foi lançado. Toque nos pontos para ver cada mês.",
};
function Tip({text,children}){
  const [show,setShow]=useState(false);
  return <span style={{position:"relative",display:"inline-flex",alignItems:"center",gap:4}}>
    {children}
    <span onMouseEnter={()=>setShow(true)} onMouseLeave={()=>setShow(false)} onClick={()=>setShow(s=>!s)} style={{width:14,height:14,borderRadius:"50%",background:D.border2,color:D.text3,fontSize:9,display:"inline-flex",alignItems:"center",justifyContent:"center",cursor:"help",flexShrink:0,fontWeight:700}}>?</span>
    {show&&<span style={{position:"absolute",bottom:"calc(100% + 6px)",left:0,background:D.card2,border:`1px solid ${D.border2}`,borderRadius:8,padding:"8px 12px",fontSize:11,color:D.text2,whiteSpace:"normal",zIndex:999,lineHeight:1.6,boxShadow:"0 4px 20px rgba(0,0,0,0.5)",minWidth:200,maxWidth:260}}>{text}</span>}
  </span>;
}
function Card({children,style,glow}){return <div style={{background:"rgba(15,22,41,0.55)",backdropFilter:"blur(14px) saturate(1.3)",WebkitBackdropFilter:"blur(14px) saturate(1.3)",border:"1px solid rgba(148,163,184,0.13)",borderTop:"1px solid rgba(255,255,255,0.10)",borderRadius:18,padding:"1.1rem 1.25rem",boxShadow:glow?`0 0 28px ${D.green}33`:"0 12px 32px rgba(0,0,0,0.35)",...style}}>{children}</div>;}
function MetricCard({label,value,color,sub,tip}){
  return <div style={{background:"rgba(21,29,53,0.5)",backdropFilter:"blur(10px)",WebkitBackdropFilter:"blur(10px)",border:"1px solid rgba(148,163,184,0.12)",borderLeft:`3px solid ${color||D.border2}`,borderRadius:14,padding:"0.9rem"}}>
    <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start"}}>
      {tip?<Tip text={tip}><p style={{margin:0,fontSize:10,color:D.text3,textTransform:"uppercase",letterSpacing:"0.5px"}}>{label}</p></Tip>:<p style={{margin:0,fontSize:10,color:D.text3,textTransform:"uppercase",letterSpacing:"0.5px"}}>{label}</p>}
    </div>
    <p style={{margin:"5px 0 0",fontSize:20,fontWeight:700,color:color||D.text}}>{value}</p>
    {sub&&<p style={{margin:"2px 0 0",fontSize:10,color:D.text3}}>{sub}</p>}
  </div>;
}
function Btn({children,onClick,color,disabled,style,outline,sm}){
  const c=color||D.green;
  return <button onClick={onClick} disabled={disabled} style={{padding:sm?"6px 13px":"10px 18px",borderRadius:10,fontSize:sm?11:13,fontWeight:600,cursor:disabled?"not-allowed":"pointer",opacity:disabled?0.5:1,transition:"all .15s",...(outline?{background:"transparent",border:`1px solid ${c}`,color:c}:{background:c,border:"none",color:c===D.green||c===D.gold?"#000":"#fff"}),...style}}>{children}</button>;
}
function Modal({title,onClose,children,wide}){
  return <div onClick={onClose} style={{position:"fixed",inset:0,background:"rgba(0,0,0,0.7)",display:"flex",alignItems:"center",justifyContent:"center",zIndex:200,backdropFilter:"blur(4px)"}}>
    <div onClick={e=>e.stopPropagation()} style={{background:"rgba(13,19,36,0.78)",backdropFilter:"blur(22px) saturate(1.3)",WebkitBackdropFilter:"blur(22px) saturate(1.3)",border:"1px solid rgba(148,163,184,0.16)",borderTop:"1px solid rgba(255,255,255,0.12)",borderRadius:18,padding:"1.5rem",width:wide?"min(96vw,600px)":"min(96vw,400px)",display:"flex",flexDirection:"column",gap:12,maxHeight:"90vh",overflowY:"auto"}}>
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center"}}>
        <h3 style={{fontSize:16,fontWeight:700,color:D.text}}>{title}</h3>
        <button onClick={onClose} style={{border:"none",background:"none",cursor:"pointer",fontSize:20,color:D.text3}}>✕</button>
      </div>
      {children}
    </div>
  </div>;
}
// Guia do app: o texto mora em src/ajuda.mjs. Abre com os assuntos da aba atual.
const rico=s=>s.split(/\[\[(.+?)\]\]/).map((x,i)=>i%2?<b key={i} style={{color:D.text}}>{x}</b>:x);
const LinhaNovidade=({n,aoMostrar})=><div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:10,padding:"8px 0",borderTop:`1px solid ${D.border}`}}>
  <span style={{fontSize:13,color:D.text3,lineHeight:1.5,minWidth:0}}><b style={{color:D.text}}>{n.titulo}.</b> {n.resumo}</span>
  {n.passos.length>0&&<span style={{flexShrink:0}}><Btn sm onClick={()=>aoMostrar(n)}>Me mostra</Btn></span>}
</div>;
function NovidadesCard({lista,aoMostrar,aoFechar}){
  return <Card style={{border:`1px solid ${D.green}55`,marginBottom:"1rem"}}>
    <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:8,marginBottom:6}}><p style={{margin:0,fontSize:14,fontWeight:700,color:D.text}}>✨ O que mudou</p><Btn sm outline color={D.text3} onClick={aoFechar}>Entendi</Btn></div>
    {lista.map(n=><LinhaNovidade key={n.id} n={n} aoMostrar={aoMostrar}/>)}
  </Card>;
}
// Passo a passo em cima do app de verdade: leva até o lugar e destaca o elemento. Não toca em nada pelo usuário.
function Tour({nov,onde,onIr,onFim}){
  const [n,setN]=useState(0),[alvo,setAlvo]=useState(null),[tarde,setTarde]=useState(false),caixa=useRef(null);
  const p=nov.passos[n],ultimo=n===nov.passos.length-1;
  const acha=a=>{const el=document.querySelector(`[data-tour="${a}"]`);return el&&el.getClientRects().length?el:null;};
  useEffect(()=>{
    onIr(p);setAlvo(null);setTarde(false);
    const t0=Date.now();let visto=null,apareceu=false;
    const olhar=()=>{
      if(p.auto&&!ultimo&&acha(nov.passos[n+1].alvo)){setN(n+1);return;}
      const el=acha(p.alvo);
      if(!el&&p.some&&apareceu&&!ultimo&&acha(nov.passos[n+1].alvo)){setN(n+1);return;}
      if(!el){visto=null;setAlvo(null);if(Date.now()-t0>3500)setTarde(true);return;}
      if(el!==visto){visto=el;apareceu=true;setTarde(false);const q=el.getBoundingClientRect();if(q.height>innerHeight*0.5)window.scrollTo({top:scrollY+q.top-170,behavior:"smooth"});else el.scrollIntoView({block:"center",behavior:"smooth"});}
      const q=el.getBoundingClientRect(),v={x:Math.round(q.left),y:Math.round(q.top),w:Math.round(q.width),h:Math.round(q.height)};
      setAlvo(a=>a&&a.x===v.x&&a.y===v.y&&a.w===v.w&&a.h===v.h?a:v);
    };
    const iv=setInterval(olhar,200);window.addEventListener("scroll",olhar,true);window.addEventListener("resize",olhar);
    return()=>{clearInterval(iv);window.removeEventListener("scroll",olhar,true);window.removeEventListener("resize",olhar);};
  },[n,nov.id]);
  useEffect(()=>{const esc=e=>{if(e.key==="Escape")onFim();};window.addEventListener("keydown",esc);return()=>window.removeEventListener("keydown",esc);},[]);
  const fora=(p.pais&&p.pais!==onde.pais)||(p.aba!==null&&p.aba!==onde.aba);
  // o balão sai de cima do que está destacado
  const alto=(caixa.current?.offsetHeight||170)+24,emCima=!!alvo&&alvo.h<innerHeight*0.5&&alvo.y+alvo.h>innerHeight-alto&&alvo.y>alto;
  return <>
    {alvo&&<div aria-hidden="true" style={{position:"fixed",left:alvo.x-6,top:alvo.y-6,width:alvo.w+12,height:alvo.h+12,borderRadius:12,border:`3px solid ${D.gold}`,boxShadow:"0 0 0 9999px rgba(0,0,0,0.55)",pointerEvents:"none",zIndex:150}}/>}
    <div ref={caixa} role="dialog" aria-label={nov.titulo} style={{position:"fixed",left:"50%",transform:"translateX(-50%)",[emCima?"top":"bottom"]:12,width:"min(94vw,420px)",background:D.card2,border:`1px solid ${D.gold}88`,borderRadius:14,padding:"12px 14px",boxShadow:"0 10px 40px rgba(0,0,0,0.6)",zIndex:160}}>
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:8}}><span style={{fontSize:12,fontWeight:700,color:D.gold}}>{nov.titulo}{nov.passos.length>1?` · ${n+1} de ${nov.passos.length}`:""}</span><button onClick={onFim} aria-label="Fechar o passo a passo" style={{border:"none",background:"none",cursor:"pointer",fontSize:18,color:D.text3,padding:"0 4px"}}>✕</button></div>
      <p aria-live="polite" style={{fontSize:14,color:D.text2,lineHeight:1.5,margin:"6px 0 10px"}}>{alvo?rico(p.texto):fora&&tarde?"Você saiu do lugar deste passo. Toque em “Me leva lá” para continuar.":tarde?rico(p.seFalta):"Abrindo o lugar certo…"}</p>
      <div style={{display:"flex",gap:8,justifyContent:"flex-end",flexWrap:"wrap"}}>
        {tarde&&!alvo&&p.aba!==null&&<Btn sm outline onClick={()=>onIr(p)}>Me leva lá</Btn>}
        {n>0&&!nov.passos[n-1].auto&&<Btn sm outline color={D.text3} onClick={()=>setN(n-1)}>Voltar</Btn>}
        <Btn sm onClick={()=>ultimo?onFim():setN(n+1)}>{ultimo?"Pronto":"Próximo"}</Btn>
      </div>
    </div>
  </>;
}
function AjudaModal({tab,onIr,onClose,novidades,aoMostrar}){
  const [busca,setBusca]=useState(""),[aberto,setAberto]=useState(null);
  const achados=buscarAjuda(busca),q=busca.trim(),daqui=achados.filter(t=>t.aba===tab),resto=achados.filter(t=>t.aba!==tab);
  const grupos=q?[[`${achados.length} assunto${achados.length!==1?"s":""}`,achados]]:[[`Nesta aba: ${TABS[tab]}`,daqui],[daqui.length?"Todos os outros":"Todos os assuntos",resto]];
  return <Modal title="❓ Como usar o app" onClose={onClose} wide>
    <input value={busca} onChange={e=>setBusca(e.target.value)} placeholder="Buscar: cartão, extrato, saldo…" aria-label="Buscar na ajuda"/>
    {q&&!achados.length&&<p style={{fontSize:13,color:D.text3,margin:0}}>Nada com essas palavras. Tente uma só, como “fatura”.</p>}
    {!q&&novidades.length>0&&<details style={{background:D.bg3,border:`1px solid ${D.border}`,borderRadius:10,padding:"10px 12px"}}><summary style={{cursor:"pointer",fontSize:14,fontWeight:600,color:D.text}}>✨ O que mudou</summary><div style={{marginTop:8}}>{novidades.map(n=><LinhaNovidade key={n.id} n={n} aoMostrar={aoMostrar}/>)}</div></details>}
    {grupos.filter(g=>g[1].length).map(([nome,ts])=><div key={nome}>
      <p style={{fontSize:12,fontWeight:700,color:D.text3,margin:"0 0 6px"}}>{nome}</p>
      {ts.map(t=>{const ab=aberto===t.id;return <div key={t.id} style={{background:D.bg3,border:`1px solid ${ab?D.green+"66":D.border}`,borderRadius:10,marginBottom:6}}>
        <button onClick={()=>setAberto(ab?null:t.id)} aria-expanded={ab} style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:8,width:"100%",padding:"12px",border:"none",background:"none",cursor:"pointer",textAlign:"left",fontSize:14,fontWeight:600,color:D.text}}><span>{t.aba===null?"⭐":TAB_ICONES[t.aba]} {t.titulo}</span><span style={{color:D.text3,fontSize:11}}>{ab?"▲":"▼"}</span></button>
        {ab&&<div style={{padding:"0 12px 12px"}}>
          <ol style={{margin:0,paddingLeft:20,fontSize:13,lineHeight:1.6,color:D.text2}}>{t.passos.map((p,i)=><li key={i} style={{marginBottom:4}}>{rico(p)}</li>)}</ol>
          {t.dica&&<p style={{margin:"8px 0 0",fontSize:12,lineHeight:1.5,color:D.gold}}>{rico(t.dica)}</p>}
          {t.aba!==null&&t.aba!==tab&&<div style={{marginTop:10}}><Btn sm outline onClick={()=>onIr(t.aba)}>Ir para {TABS[t.aba]}</Btn></div>}
        </div>}
      </div>;})}
    </div>)}
  </Modal>;
}
function SeloIA(){return <p role="note" style={{margin:"6px 0",padding:"6px 10px",borderRadius:8,border:`1px solid ${D.gold}66`,background:D.gold+"14",fontSize:11,lineHeight:1.5,color:D.gold}}>⚠️ Estimativa de IA: números e opiniões não conferidos e podem estar errados. Não decida compra ou venda por eles.</p>;}
function Badge({children,color}){const c=color||D.green;return <span style={{fontSize:10,background:c+"22",color:c,borderRadius:20,padding:"2px 8px",fontWeight:600,border:`1px solid ${c}44`}}>{children}</span>;}
function MiniBar({valor,total,cor}){const p=total>0?Math.min(100,(valor/total)*100):0;return <div style={{background:D.bg3,borderRadius:4,height:5,marginTop:4,overflow:"hidden"}}><div style={{width:p+"%",background:cor,borderRadius:4,height:5,transition:"width .5s",boxShadow:`0 0 6px ${cor}88`}}/></div>;}

function TVWidget({type,config}){
  const ref=useRef(null);
  useEffect(()=>{const el=ref.current;if(!el)return;el.innerHTML="";const w=document.createElement("div");w.className="tradingview-widget-container__widget";el.appendChild(w);const s=document.createElement("script");s.type="text/javascript";s.async=true;s.src=`https://s3.tradingview.com/external-embedding/embed-widget-${type}.js`;s.innerHTML=JSON.stringify({...config,theme:"dark",colorTheme:"dark"});el.appendChild(s);return()=>{el.innerHTML="";};},[JSON.stringify(config)]);
  return <div ref={ref} style={{minHeight:config.height||400,borderRadius:10,overflow:"hidden",background:D.bg3,display:"flex",alignItems:"center",justifyContent:"center"}}><p style={{color:D.text3,fontSize:13}}>Carregando TradingView...</p></div>;
}
// ── Textos de ajuda da análise fundamentalista ──────────────────────────────
// ESCRITOS À MÃO, de propósito. Não gerar por IA: o texto precisa estar CERTO,
// não variado — e há precedente nesta base (a feature "Como uso meu dinheiro"
// foi removida em 26/07/2026 porque a IA produzia erro factual). Cada verbete
// responde: o que é · como ler · qual a armadilha.
// Liga cada critério do checklist ao seu verbete de ajuda acima.
const AJUDA_CRIT={anos_bolsa:"anos_bolsa",sem_prejuizo:"sem_prejuizo",provento_crescente:"cagr_provento",
  roe:"roe",divida:"div_liq_patrim",cresc_receita:"cres_rec",cresc_lucro:"cagr_lucro",liquidez:"liquidez_diaria"};
// Ajuda da triagem de FII. ESCRITOS À MÃO, como os de ações — não gerar por
// IA (a feature "Como uso meu dinheiro" saiu daqui por erro factual de IA).
// Formato: o que é · como ler · a armadilha.
// Ajuda da tela individual de FII — escritos à mão, como os demais.
const AJUDA_FII_DET={
  ffo:"FFO (Funds From Operations) é o \"lucro\" de um FII: o resultado operacional sem depreciação, que em fundo imobiliário distorce o número porque imóvel não se deprecia como máquina. É o que sustenta a distribuição. A tabela põe FFO e distribuição lado a lado, na mesma unidade, trimestre a trimestre. Cobertura é FFO ÷ distribuído: abaixo de 100% o fundo pagou com venda de ativo ou caixa acumulado — dura um tempo, não para sempre. A média é agregada (soma dos FFO ÷ soma do distribuído da janela), não média dos percentuais, para não dar o mesmo peso a trimestres de tamanhos diferentes. Armadilha: trimestre sem distribuição aparece como \"—\" e entra no agregado como zero — ele empurra a cobertura para CIMA, porque soma resultado sem somar pagamento. Trimestre com FFO negativo é subtraído do agregado e fica sem percentual próprio. (Não usamos \"FFO por cota\" porque exigiria o nº de cotas de cada trimestre, e FII faz emissão com frequência — dividir o FFO antigo pelas cotas de hoje viraria uma falsa curva de crescimento.)",
  serie_rend:"Quanto o fundo distribuiu por cota, mês a mês. É o gráfico mais importante da tela: mostra estabilidade, tendência e quedas. Armadilha: um fundo com DY alto e rendimento em queda é a armadilha clássica — o DY olha os 12 meses passados, e a curva mostra para onde vai. Mês sem barra é mês sem pagamento, não é erro do gráfico.",
  mes_multiplo:"Neste mês a fonte registrou mais de um pagamento, e os valores foram somados. Pode ser distribuição extra legítima ou linha duplicada na fonte — não há como distinguir pelos dados publicados, então preferimos somar e avisar em vez de escolher em silêncio.",
  dy_fonte:"Esta curva vem PRONTA do Fundamentus e não é o mesmo número que o app calcula no topo da tela. Para o MXRF11 há três respostas para a mesma pergunta: a fonte publica 13,30%, nosso cálculo dá 13,50% e a soma direta dos 12 rendimentos dá 12,19%. Use a curva pela FORMA (o DY subiu de 8% para 13%?), não pelo valor exato do ponto. O número confiável é o calculado, exibido no topo.",
  pvp_hist:"P/VP ao longo do tempo, calculado como Valor de Mercado ÷ Patrimônio Líquido. Serve para responder se o P/VP de hoje é desconto de verdade ou se é onde o fundo sempre negociou. Armadilha: os primeiros meses de vida de um fundo produzem valores absurdos (o patrimônio era minúsculo), então a janela exibida descarta o começo da série — a faixa mín/máx mostrada é a da janela, não a de toda a história.",
};

const AJUDA_FII={
  tipo:"Fundo de TIJOLO tem imóveis (galpões, lajes, shoppings) e ganha com aluguel. Fundo de PAPEL não tem imóvel: compra dívida imobiliária (CRI) e ganha com juros. São riscos diferentes — tijolo sofre com vacância e desvalorização, papel sofre com calote e queda de juros. Armadilha: o campo 'Segmento' da fonte erra feio (classifica fundo de papel como 'Logística') e joga metade do universo em rótulos vazios. Aqui o tipo é DEDUZIDO da quantidade de imóveis, não copiado. Limite honesto: sem imóveis não dá para separar fundo de papel de fundo de fundos (FoF).",
  pvp:"Quanto você paga por cada real de patrimônio do fundo. Abaixo de 1,00 significa comprar os ativos por menos que o valor contábil. Armadilha: P/VP baixo pode indicar problema — imóvel mal avaliado, inquilino saindo, ou fundo em dificuldade. Barato nem sempre é bom.",
  dy:"Rendimento distribuído nos últimos 12 meses dividido pelo preço da cota. Em FII a distribuição é obrigatória por lei (95% do lucro semestral), então o DY tende a ser mais alto e mais estável que em ação. Armadilha: este número é CALCULADO aqui a partir do histórico mês a mês. A fonte publica um DY próprio que não bate com os dados dela mesma — para o MXRF11 são três respostas diferentes. Um DY muito acima dos pares costuma ser preço caindo, não fundo generoso.",
  vacancia:"Percentual de área desocupada nos imóveis do fundo. Só faz sentido para fundo de tijolo. Armadilha: fundo de papel aparece com vacância 0% em muitas fontes — isso não é excelência, é ausência de imóvel. Este app OMITE o campo nesses casos em vez de mostrar zero.",
  cap_rate:"Retorno anual dos imóveis sobre o valor deles — o aluguel dividido pelo preço do patrimônio. Ajuda a ver se o fundo comprou bem. Armadilha: como a vacância, só existe para tijolo, e depende de reavaliações patrimoniais que nem sempre acompanham o mercado.",
  liquidez:"Volume financeiro negociado por dia. FII costuma ser bem menos líquido que ação — muitos quase não giram. Armadilha: cota ilíquida é fácil de comprar e difícil de vender pelo preço justo. O corte adequado depende do tamanho da sua posição, por isso é configurável aqui.",
  consistencia:"Em quantos dos últimos 12 meses o fundo efetivamente distribuiu rendimento. 12/12 é o esperado de um FII saudável. Armadilha: mês sem distribuição costuma ser o primeiro sinal de problema, e some numa média anual — por isso mostramos a contagem, não só o DY.",
  truncado:"A varredura lê os 560 FIIs de uma vez, mas buscar o histórico de rendimentos custa uma requisição por fundo, e a plataforma limita quantas cabem numa chamada. Os fundos já consultados ficam em cache por 12h, então chamar de novo avança a fila e fica mais rápido.",
};

const AJUDA={
  graham_defensivo:"Filtro de preço de Benjamin Graham: P/L abaixo de 15 e P/VP abaixo de 1,5. O teste que ele de fato aplicava é o PRODUTO dos dois abaixo de 22,5, que permite compensar — P/L alto com P/VP muito baixo ainda passa. Armadilha: múltiplo negativo não é múltiplo baixo. Empresa com prejuízo (P/L negativo) ou patrimônio negativo é marcada como inaplicável, não como barata.",
  numero_graham:"Estimativa de valor justo para empresas lucrativas e estáveis: √(22,5 × LPA × VPA). Se o preço está abaixo, existe margem de segurança. Armadilha: não se aplica a empresa com prejuízo (LPA negativo), nem a empresa de crescimento acelerado — Graham desenhou isso para companhias maduras, e uma empresa que cresce rápido quase sempre parece 'cara' por esta régua.",
  margem_seguranca:"Distância entre o preço atual e o Número de Graham, em %. Positiva significa que o papel está abaixo do valor estimado. Armadilha: margem alta pode ser oportunidade ou pode ser o mercado precificando um problema que a fórmula não enxerga — ela só olha lucro e patrimônio contábeis.",
  bazin:"Preço máximo que faz sentido pagar para receber o dividend yield desejado: provento médio anual ÷ DY alvo. Usa a MÉDIA dos últimos 5 anos fechados, não o último ano. Armadilha: um dividendo extraordinário num único ano inflaria o teto se fosse usado sozinho — é justamente por isso que Bazin usa média.",
  bazin_buraco:"A empresa deixou de pagar provento em pelo menos um dos 5 anos da janela. O teto continua sendo calculado (o ano sem pagamento entra como zero na média), mas o método de Bazin pressupõe pagamento consistente — com buraco no histórico, o número perde a premissa que o sustenta.",
  pl:"Preço dividido pelo lucro por ação: quantos anos de lucro atual pagariam o preço da ação. Menor costuma ser mais barato. Armadilha: P/L baixo pode ser empresa barata ou empresa com lucro inflado por evento não recorrente; e P/L negativo não é 'muito barato', é prejuízo.",
  pvp:"Preço dividido pelo valor patrimonial por ação. Abaixo de 1 significa pagar menos que o patrimônio contábil. Armadilha: patrimônio contábil não é valor de mercado dos ativos — banco e empresa de capital intensivo têm P/VP naturalmente baixo, e empresa de serviços tem alto sem estar cara.",
  psr:"Preço dividido pela receita por ação. Útil para comparar empresas do mesmo setor, principalmente quando o lucro está distorcido. Armadilha: ignora completamente a margem — receita alta com prejuízo produz PSR atraente.",
  ev_ebitda:"Valor da firma (mercado + dívida − caixa) dividido pelo EBITDA. Compara empresas com estruturas de dívida diferentes melhor que o P/L. Armadilha: EBITDA ignora depreciação e juros, então favorece empresa endividada e de capital intensivo.",
  lpa:"Lucro por ação: quanto de lucro cabe a cada ação no período. É o insumo do P/L e do Número de Graham. Armadilha: um único trimestre atípico move o LPA dos 12 meses inteiro.",
  vpa:"Valor patrimonial por ação: patrimônio líquido dividido pelo número de ações. É o insumo do P/VP e do Número de Graham. Armadilha: é valor contábil, não de liquidação.",
  roe:"Retorno sobre o patrimônio líquido: quanto de lucro a empresa gera para cada real dos sócios. Acima de 10% costuma ser o corte mínimo. Armadilha: ROE alto pode vir de patrimônio pequeno por excesso de dívida, e não de eficiência.",
  roic:"Retorno sobre o capital investido, incluindo o capital de terceiros. Mede eficiência sem o efeito da alavancagem, o que o ROE não faz. Armadilha: não é publicado para bancos e parte das seguradoras — aparece como sem dado.",
  margens:"Quanto sobra da receita em cada etapa: bruta (depois do custo do produto), EBIT (depois das despesas operacionais) e líquida (depois de tudo). Armadilha: bancos não têm estrutura de custo e receita tradicional — as margens aparecem como sem dado em vez de zero, de propósito.",
  div_liq_patrim:"Dívida líquida dividida pelo patrimônio líquido. Abaixo de 1 significa dever menos do que se tem de patrimônio. Negativo significa caixa líquido — mais dinheiro em caixa que dívida. Armadilha: dívida barata e bem usada não é defeito; o número sozinho não distingue alavancagem saudável de risco.",
  liquidez_corrente:"Ativo circulante dividido pelo passivo circulante: capacidade de honrar as contas dos próximos 12 meses. Acima de 1 é o mínimo confortável. Armadilha: estoque parado conta como ativo circulante e infla o indicador.",
  cres_rec:"Crescimento médio anual da receita nos últimos 5 anos, conforme o Fundamentus. Armadilha: crescer receita sem crescer lucro pode significar margem sendo destruída para ganhar mercado.",
  cagr_lucro:"Crescimento médio anual do lucro. A fonte entrega 4 anos, então são 3 períodos — por isso o rótulo diz 4 anos, e não 5. Armadilha: se o ano inicial foi atipicamente fraco, a taxa sai inflada; olhe a série ano a ano, não só a taxa.",
  cagr_provento:"Crescimento médio anual do provento por ação (dividendos + JCP) nos 5 anos fechados. Armadilha grave: a fonte OMITE o ano sem pagamento em vez de trazer zero, então uma empresa que deixou de pagar num ano ainda produz taxa positiva. Por isso este critério só passa se ela também tiver pago em TODOS os 5 anos.",
  anos_bolsa:"Há quanto tempo o papel é negociado, pela primeira cotação disponível. Armadilha: a fonte tem um piso em fevereiro/2000 — empresas listadas antes disso aparecem com essa data. Quando é o caso, mostramos 'mais de X anos', porque o número é um piso e não a idade real.",
  sem_prejuizo:"Quantos dos últimos anos fiscais tiveram lucro positivo. Armadilha: a fonte entrega apenas 4 anos, então isto NÃO é 'nunca deu prejuízo' — é uma janela curta, e uma empresa pode ter tido prejuízo no 5º ano anterior sem aparecer aqui.",
  liquidez_diaria:"Volume financeiro médio negociado por dia nos últimos 2 meses. Liquidez baixa significa dificuldade de comprar ou vender sem mover o preço. Armadilha: o corte adequado depende do seu tamanho de posição — por isso ele é configurável aqui.",
  placar:"Quantos critérios o papel cumpre, entre os que foram efetivamente avaliados. Critério sem dado na fonte NÃO conta no denominador: tratá-lo como reprovação faria um banco parecer pior do que é, já que vários indicadores simplesmente não existem para o setor financeiro.",
};

// ⚠️ Estes componentes ficam FORA do ChartModal de propósito. Definidos
// dentro dele, cada re-render criaria uma função nova, o React desmontaria
// e remontaria — e o estado interno (tooltip aberto, bloco expandido) seria
// perdido. Sintoma seria: ligar um critério fecha todos os blocos abertos.
// ── Componentes do painel de análise ──────────────────────────────────────
const Ajuda=({k,mapa})=>{const[ab,setAb]=useState(false);const txt=(mapa||AJUDA)[k];return <span style={{position:"relative",display:"inline-block"}}>
  <button onClick={()=>setAb(v=>!v)} title="Explicação" style={{marginLeft:6,width:16,height:16,lineHeight:"14px",borderRadius:"50%",border:`1px solid ${D.border}`,background:ab?D.text3:"transparent",color:ab?D.bg:D.text3,fontSize:10,fontWeight:700,cursor:"pointer",padding:0}}>?</button>
  {ab&&<span onClick={()=>setAb(false)} style={{position:"absolute",zIndex:40,left:0,top:22,width:262,background:D.bg3,border:`1px solid ${D.border}`,borderRadius:10,padding:"10px 12px",fontSize:11,lineHeight:1.55,color:D.text2,boxShadow:"0 10px 30px rgba(0,0,0,.5)",fontWeight:400,textAlign:"left",cursor:"pointer"}}>{txt}</span>}
</span>;};
// "sem dado" NUNCA vira 0 nem traço ambíguo — banco legitimamente não publica
// vários destes indicadores, e zero mentiria.
const SD=<span style={{color:D.text3,fontWeight:500,fontSize:11}}>sem dado</span>;
const val=(v,{suf="",pre="",dec=2}={})=>v==null?SD:<>{pre}{typeof v==="number"?v.toLocaleString("pt-BR",{minimumFractionDigits:dec,maximumFractionDigits:dec}):v}{suf}</>;
const LinA=({label,v,suf="",pre="",dec=2,ajuda,cor})=><div style={{display:"flex",justifyContent:"space-between",alignItems:"center",padding:"9px 0",borderBottom:`1px solid ${D.border}`}}>
  <span style={{fontSize:12,color:D.text2}}>{label}{ajuda&&<Ajuda k={ajuda}/>}</span>
  <span style={{fontSize:13,fontWeight:700,color:v==null?D.text3:(cor||D.text)}}>{val(v,{suf,pre,dec})}</span>
</div>;
const Bloco=({titulo,aberto,children})=>{const[ab,setAb]=useState(!!aberto);return <div style={{background:D.bg2,borderRadius:12,marginBottom:10,border:`1px solid ${D.border}`,overflow:"hidden"}}>
  <button onClick={()=>setAb(v=>!v)} style={{width:"100%",display:"flex",justifyContent:"space-between",alignItems:"center",padding:"11px 14px",background:"transparent",border:"none",cursor:"pointer",color:D.text,fontSize:12.5,fontWeight:700}}>
    <span>{titulo}</span><span style={{color:D.text3,fontSize:11}}>{ab?"▲":"▼"}</span></button>
  {ab&&<div style={{padding:"0 14px 10px"}}>{children}</div>}
</div>;};


// ── Modal de análise individual de FII ──────────────────────────────────────
// Modal PRÓPRIO, não o ChartModal. O ChartModal renderiza os selos Graham e o
// checklist Buy and Hold direto no corpo — reusá-lo para FII significaria ou
// exibir régua de ação em fundo imobiliário (regime errado) ou espalhar
// `if (ehFii)` por um componente já grande. E o ponto de entrada é outro: FII
// abre da triagem, não da lista de investimentos.
function FiiModal({fundo,onClose,currency="R$"}){
  const [det,setDet]=useState(null);
  const [carregando,setCarregando]=useState(true);
  const [erro,setErro]=useState(false);
  const [pvp,setPvp]=useState(null);            // sob demanda: são 349 KB na origem
  const [pvpCarregando,setPvpCarregando]=useState(false);
  useEffect(()=>{
    let vivo=true; setCarregando(true); setErro(false);
    fetch(`${WORKER}/fii-detalhe?papel=${encodeURIComponent(fundo.papel)}`)
      .then(r=>r.json()).then(d=>{if(vivo){d&&!d.error?setDet(d):setErro(true);setCarregando(false);}})
      .catch(()=>{if(vivo){setErro(true);setCarregando(false);}});
    return()=>{vivo=false;};
  },[fundo.papel]);
  function carregarPvp(){
    if(pvp||pvpCarregando)return;
    setPvpCarregando(true);
    fetch(`${WORKER}/fii-pvp?papel=${encodeURIComponent(fundo.papel)}`)
      .then(r=>r.json()).then(d=>{if(d&&!d.error)setPvp(d);setPvpCarregando(false);})
      .catch(()=>setPvpCarregando(false));
  }
  // ⚠️ Ancora a janela em HOJE, não no último pagamento. Sem isto, um fundo
  // que parou de distribuir há anos mostraria a janela ANTIGA (a dele), com
  // barras cheias, escondendo justamente que ele não paga mais — verificado
  // com GSFI11, que pagou uma vez em jun/2017 e exibia 2017-2020 como se
  // fosse o presente. Ancorado em hoje, ele aparece como 36 meses de buraco.
  const serie=det?serieRendimentosFii(det.rendimentos,{meses:36,ate:new Date().toISOString().slice(0,10)}):[];
  const resumo=resumoRendimentosFii(serie);
  const pvpRec=pvp?serieRecortada(pvp.pvp.map(x=>({mes:x.mes,valor:x.valor})),{descartarMeses:24}):null;
  const fmt=(v,d=2)=>v==null?"—":v.toLocaleString("pt-BR",{minimumFractionDigits:d,maximumFractionDigits:d});

  return <Modal title={`${fundo.papel} · ${fundo.tipo||"?"}`} onClose={onClose} wide>
    {/* topo: os números do app, calculados por nós */}
    <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(120px,1fr))",gap:8,marginBottom:14}}>
      <div style={{background:D.bg3,borderRadius:8,padding:"8px 10px"}}>
        <p style={{margin:0,fontSize:10,color:D.text3}}>P/VP</p>
        <p style={{margin:"2px 0 0",fontSize:16,fontWeight:700,color:D.text}}>{fmt(fundo.pvp)}</p></div>
      <div style={{background:D.bg3,borderRadius:8,padding:"8px 10px"}}>
        <p style={{margin:0,fontSize:10,color:D.text3}}>DY 12M (CALCULADO)</p>
        <p style={{margin:"2px 0 0",fontSize:16,fontWeight:700,color:D.gold}}>{fmt(fundo.dy_pct)}%</p></div>
      <div style={{background:D.bg3,borderRadius:8,padding:"8px 10px"}}>
        <p style={{margin:0,fontSize:10,color:D.text3}}>DISTRIBUIÇÕES</p>
        <p style={{margin:"2px 0 0",fontSize:16,fontWeight:700,color:fundo.meses_pagos===12?D.green:D.gold}}>{fundo.meses_pagos ?? "—"}/12</p></div>
      {/* vacância só tijolo — para papel o bloco nem existe */}
      {fundo.vacancia!=null&&<div style={{background:D.bg3,borderRadius:8,padding:"8px 10px"}}>
        <p style={{margin:0,fontSize:10,color:D.text3}}>VACÂNCIA</p>
        <p style={{margin:"2px 0 0",fontSize:16,fontWeight:700,color:fundo.vacancia<=10?D.text:D.red}}>{fmt(fundo.vacancia)}%</p></div>}
    </div>

    {carregando&&<p style={{fontSize:13,color:D.text3,padding:"24px 0",textAlign:"center"}}>⏳ Buscando o histórico de {fundo.papel}…</p>}
    {erro&&<p style={{fontSize:13,color:D.red,padding:"20px 0",textAlign:"center"}}>Não consegui buscar o histórico agora. Tente de novo em instantes.</p>}

    {det&&<>
      <p style={{fontSize:12,fontWeight:700,color:D.text,margin:"0 0 2px"}}>Rendimento por cota · 36 meses<Ajuda k="serie_rend" mapa={AJUDA_FII_DET}/></p>
      <p style={{fontSize:10.5,color:D.text3,margin:"0 0 6px"}}>
        média {currency} {fmt(resumo.media,4)} · faixa {fmt(resumo.min,4)}–{fmt(resumo.max,4)}
        {resumo.tendencia&&<> · tendência <b style={{color:resumo.tendencia==="queda"?D.red:resumo.tendencia==="alta"?D.green:D.text2}}>{resumo.tendencia}</b> ({resumo.variacao_pct>0?"+":""}{resumo.variacao_pct}%)</>}
      </p>
      <GraficoRendFii serie={serie} currency={currency}/>
      <p style={{fontSize:10,color:D.text3,margin:"2px 0 14px"}}>
        {resumo.meses_sem_pagamento>0
          ? <b style={{color:D.red}}>⚠️ {resumo.meses_sem_pagamento} {resumo.meses_sem_pagamento===1?"mês sem distribuição":"meses sem distribuição"} no meio da série</b>
          : "distribuiu em todos os meses até o último informado"}
        {/* 1-2 meses no fim é defasagem normal da fonte, não fundo parado */}
        {resumo.meses_desde_ultimo>2&&<> · <b style={{color:D.red}}>⚠️ sem distribuir há {resumo.meses_desde_ultimo} meses</b></>}
        {resumo.meses_desde_ultimo>0&&resumo.meses_desde_ultimo<=2&&<span style={{color:D.text3}}> · fonte ainda não publicou {resumo.meses_desde_ultimo===1?"o último mês":"os 2 últimos meses"}</span>}
        {serie.some(p=>p.multiplo)&&<> · <span style={{color:D.gold}}>◆ mês com mais de um lançamento, somados</span><Ajuda k="mes_multiplo" mapa={AJUDA_FII_DET}/></>}
      </p>

      {det.dy_fonte?.length>1&&<>
        {/* ⚠️ rótulo explícito: não é o mesmo número do topo */}
        <p style={{fontSize:12,fontWeight:700,color:D.text,margin:"0 0 2px"}}>DY histórico <span style={{fontWeight:400,fontSize:10,color:D.text3}}>(fonte: Fundamentus — não é o calculado acima)</span><Ajuda k="dy_fonte" mapa={AJUDA_FII_DET}/></p>
        <GraficoLinhaFii pontos={det.dy_fonte.slice(-60)} cor={D.gold} sufixo="%"/>
        <div style={{height:14}}/>
      </>}

      {det.ffo?.length>1&&(()=>{
        const cob=coberturaFfoFii(det.ffo,det.dividendo);
        const mi=v=>v==null?"—":`${(v/1e6).toLocaleString("pt-BR",{minimumFractionDigits:1,maximumFractionDigits:1})}M`;
        const td={padding:"5px 6px",borderBottom:`1px solid ${D.border}`,fontSize:11,whiteSpace:"nowrap"};
        return <>
          <p style={{fontSize:12,fontWeight:700,color:D.text,margin:"0 0 2px"}}>FFO × distribuição<Ajuda k="ffo" mapa={AJUDA_FII_DET}/></p>
          {/* o rótulo declara a janela REAL da tabela — a média agregada sai
              exatamente das linhas exibidas, uma fonte da verdade só */}
          <p style={{fontSize:10.5,color:D.text3,margin:"0 0 6px"}}>
            {cob.cobertura_agregada_pct!=null
              ? <>cobertura agregada ({cob.janela} trimestres): <b style={{color:cob.cobertura_agregada_pct>=100?D.green:D.red}}>{cob.cobertura_agregada_pct.toLocaleString("pt-BR",{maximumFractionDigits:1})}%</b>
                  {cob.alerta&&<b style={{color:D.red}}> · ⚠️ {cob.alerta}</b>}</>
              : `sem distribuição registrada nos ${cob.janela} trimestres`}
          </p>
          <div style={{overflowX:"auto",flexShrink:0}}>
            <table style={{width:"100%",borderCollapse:"collapse",minWidth:300}}>
              <thead><tr>
                {["Trimestre","FFO","Distribuído","Cobertura"].map((h,i)=>
                  <th key={h} style={{...td,color:D.text3,fontWeight:600,textAlign:i?"right":"left",borderBottom:`1px solid ${D.border}`}}>{h}</th>)}
              </tr></thead>
              <tbody>
                {cob.linhas.map(l=><tr key={l.mes}>
                  <td style={{...td,color:D.text2}}>{l.mes}</td>
                  {/* FFO negativo mantém o sinal e ganha cor — não vira módulo */}
                  <td style={{...td,textAlign:"right",color:l.ffo_negativo?D.red:D.text}}>{mi(l.ffo)}</td>
                  {/* sem distribuição confiável: "—", NUNCA 0,00 */}
                  <td style={{...td,textAlign:"right",color:l.distribuido==null?D.text3:D.gold}}>{mi(l.distribuido)}</td>
                  <td style={{...td,textAlign:"right",fontWeight:700,
                       color:l.cobertura_pct==null?D.text3:(l.cobertura_pct>=100?D.green:D.red)}}>
                    {l.cobertura_pct==null?(l.ffo_negativo?"n/a":"—"):`${l.cobertura_pct.toLocaleString("pt-BR",{maximumFractionDigits:1})}%`}
                  </td>
                </tr>)}
              </tbody>
            </table>
          </div>
          {cob.tem_ffo_negativo&&<p style={{fontSize:10,color:D.text3,margin:"4px 0 0"}}>trimestre com FFO negativo aparece em vermelho e sem cobertura — percentual sobre resultado negativo não tem sentido</p>}
          <div style={{height:14}}/>
        </>;
      })()}

      {/* P/VP sob demanda: 349 KB na origem, 65% do custo total do fundo */}
      <p style={{fontSize:12,fontWeight:700,color:D.text,margin:"0 0 4px"}}>P/VP histórico<Ajuda k="pvp_hist" mapa={AJUDA_FII_DET}/></p>
      {!pvp&&<Btn sm outline color={D.text2} onClick={carregarPvp} disabled={pvpCarregando}>
        {pvpCarregando?"Carregando…":"Carregar série de P/VP"}</Btn>}
      {!pvp&&!pvpCarregando&&<p style={{fontSize:10,color:D.text3,margin:"4px 0 0"}}>carregado só quando você pede — é a série mais pesada da fonte</p>}
      {pvpRec&&<>
        <GraficoLinhaFii pontos={pvpRec.pontos} cor={D.purple}/>
        <p style={{fontSize:10,color:D.text3,margin:"2px 0 0"}}>
          janela exibida: {pvpRec.pontos[0]?.mes} em diante · faixa <b style={{color:D.text2}}>{fmt(pvpRec.min)}–{fmt(pvpRec.max)}</b> · atual <b style={{color:D.text2}}>{fmt(pvpRec.atual)}</b>
          {pvpRec.descartados>0&&<> · {pvpRec.descartados} meses iniciais descartados (patrimônio pequeno distorce o múltiplo)</>}
        </p>
      </>}
      <p style={{fontSize:10,color:D.text3,marginTop:14,lineHeight:1.5}}>⚠️ Dados do Fundamentus, podem ter atraso. Não é recomendação. Vacância ao longo do tempo e concentração por inquilino não aparecem aqui porque a fonte não entrega esses dados de forma confiável.</p>
    </>}
  </Modal>;
}

// ── Gráfico de barras de rendimento ─────────────────────────────────────────
// ⚠️ NÃO usa polyline: mês sem pagamento tem que aparecer como BURACO. Uma
// linha ligaria fevereiro a abril por cima de março e esconderia exatamente o
// sinal que o investidor precisa ver.
function GraficoRendFii({serie,currency}){
  const vals=serie.filter(p=>!p.vazio).map(p=>p.valor);
  if(!vals.length)return <p style={{fontSize:12,color:D.text3}}>Sem histórico de rendimentos.</p>;
  const max=Math.max(...vals), W=Math.max(300,serie.length*9), H=90;
  const lw=W/serie.length;
  // ⚠️ flexShrink:0 + minHeight NÃO são decoração. O card do Modal é
  // display:flex/column com max-height:90vh, e pela spec do flexbox um item
  // com overflow != visible perde o min-height:auto (vira 0) — fica livremente
  // compressível. Medido: este wrapper era esmagado de 106px para 51px, e o
  // card sequer rolava (scrollHeight == clientHeight), porque a folga saía toda
  // daqui. Com shrink travado, o transbordo volta para o overflow-y do card,
  // que existe justamente para isso. A rolagem horizontal fica: 36 pontos
  // precisam dela.
  return <div style={{overflowX:"auto",flexShrink:0,minHeight:H+16}}>
    <svg viewBox={`0 0 ${W} ${H+16}`} style={{width:"100%",minWidth:300,height:106,display:"block"}}>
      {serie.map((p,i)=>{
        const x=i*lw;
        if(p.vazio) // buraco: marca discreta na base, para o vazio ser visível COMO vazio
          return <rect key={i} x={x+lw*0.15} y={H-2} width={Math.max(1.5,lw*0.7)} height={2} fill={D.red} opacity={0.55}/>;
        const h=max>0?Math.max(1.5,(p.valor/max)*(H-6)):1.5;
        return <g key={i}>
          <rect x={x+lw*0.15} y={H-h} width={Math.max(1.5,lw*0.7)} height={h}
                fill={p.multiplo?D.gold:D.green} opacity={p.multiplo?1:0.85}/>
          {p.multiplo&&<circle cx={x+lw*0.5} cy={H-h-3.5} r={1.8} fill={D.gold}/>}
        </g>;
      })}
      <line x1={0} y1={H} x2={W} y2={H} stroke={D.border} strokeWidth={1}/>
    </svg>
  </div>;
}

// Linha simples para séries contínuas (DY, P/VP, FFO) — aqui interpolar é ok,
// porque são medições contínuas, não eventos de pagamento.
function GraficoLinhaFii({pontos,cor,sufixo=""}){
  if(!pontos||pontos.length<2)return <p style={{fontSize:12,color:D.text3}}>Série insuficiente.</p>;
  const vals=pontos.map(p=>p.valor), min=Math.min(...vals), max=Math.max(...vals);
  const W=300,H=70,amp=(max-min)||1;
  const pts=pontos.map((p,i)=>`${(i/(pontos.length-1))*W},${H-((p.valor-min)/amp)*(H-8)-4}`).join(" ");
  const fmt=v=>v.toLocaleString("pt-BR",{minimumFractionDigits:2,maximumFractionDigits:2});
  return <div>
    <svg viewBox={`0 0 ${W} ${H}`} style={{width:"100%",height:80,display:"block"}}>
      <polyline points={pts} fill="none" stroke={cor} strokeWidth={1.8}/>
    </svg>
    <div style={{display:"flex",justifyContent:"space-between",fontSize:10,color:D.text3}}>
      <span>{pontos[0].mes} · mín {fmt(min)}{sufixo}</span>
      <span>máx {fmt(max)}{sufixo} · {pontos[pontos.length-1].mes}</span>
    </div>
  </div>;
}

function ChartModal({ticker,onClose,currency="A$",market="au",dyAlvo=6,userId}){
  // Monta o símbolo do TradingView com a bolsa CERTA (senão ele pega bolsa errada, ex: GETTEX alemã)
  const sym=(()=>{
    if(ticker.includes(":"))return ticker; // já tem bolsa
    const base=ticker.replace(/\.(AX|SA)$/i,""); // tira sufixo .AX/.SA
    if(market==="br")return "BMFBOVESPA:"+base;
    if(market==="us")return base; // EUA: TradingView acha NASDAQ/NYSE corretamente sozinho
    return "ASX:"+base; // mercado australiano
  })();
  const [dados,setDados]=useState(null);
  const [loading,setLoading]=useState(true);
  const [erro,setErro]=useState(false);
  const [aba,setAba]=useState("resumo");
  const [news,setNews]=useState(null);
  const [fatos,setFatos]=useState(null);
  const [newsLoading,setNewsLoading]=useState(false);
  const [descIA,setDescIA]=useState(null);
  const [descIALoading,setDescIALoading]=useState(false);
  const [chkAberto,setChkAberto]=useState(false);
  useEffect(()=>{
    let vivo=true;
    setLoading(true);setErro(false);
    fetch(`${WORKER}/raiox?ticker=${encodeURIComponent(ticker)}&market=${market}`)
      .then(r=>r.json()).then(d=>{if(vivo){if(d&&!d.error)setDados(d);else setErro(true);setLoading(false);}})
      .catch(()=>{if(vivo){setErro(true);setLoading(false);}});
    return()=>{vivo=false;};
  },[ticker,market]);
  // Gera descrição da empresa via IA quando o Yahoo não traz (BR e alguns ETFs) — cacheia no localStorage por ticker
  useEffect(()=>{
    if(aba!=="sobre"||!dados||dados.descricao||descIALoading||descIA)return;
    const cacheKey=`sobre_${market}_${ticker}`;
    const cached=lsGet(cacheKey);
    if(cached){setDescIA(cached);return;}
    setDescIALoading(true);
    const nome=dados?.nome&&dados.nome!==ticker?dados.nome:ticker;
    const setorTxt=dados?.setor?` (setor: ${dados.setor})`:"";
    askClaude(`Descreva em português, em no máximo 3 frases, o que a empresa ${nome}${setorTxt} faz — o negócio principal, como ela ganha dinheiro e em que mercado atua. NÃO inclua números, cotações, indicadores, preços, datas nem recomendações. Apenas o perfil qualitativo do negócio. Se você não conhece esta empresa com segurança, responda exatamente "SEM_DADOS".`,300)
      .then(txt=>{
        const limpo=(txt||"").trim();
        if(!limpo||/SEM_DADOS/i.test(limpo)){setDescIA("__none__");lsSet(cacheKey,"__none__");}
        else{setDescIA(limpo);lsSet(cacheKey,limpo);}
        setDescIALoading(false);
      })
      .catch(()=>{setDescIA("__none__");setDescIALoading(false);});
  },[aba,dados,ticker,market]);
  function carregarNews(){
    if(news||newsLoading)return;
    setNewsLoading(true);
    // Passa o nome da empresa quando houver — melhora muito a relevância das notícias
    const nome=dados?.nome&&dados.nome!==ticker?dados.nome:"";
    const qNome=nome?`&nome=${encodeURIComponent(nome)}`:"";
    fetch(`${WORKER}/news?ticker=${encodeURIComponent(ticker)}&market=${market}${qNome}`).then(r=>r.json()).then(d=>{const arr=Array.isArray(d)?d:(d.items||[]);setNews(arr.slice(0,10));setFatos(Array.isArray(d?.fatos)?d.fatos:[]);setNewsLoading(false);}).catch(()=>{setNews([]);setFatos([]);setNewsLoading(false);});
  }
  const preco=dados?.preco_atual??dados?.preco??null;
  // ⚠️ CORREÇÃO (27/07/2026): aqui o teto era `preco*(dy/dyAlvo)`, ou seja, o
  // provento dos ÚLTIMOS 12 MESES dividido pelo DY alvo. Isso projeta para
  // sempre um ano atípico: para WEGE3, o dividendo extraordinário de 2025
  // (2,451 contra ~0,6 nos quatro anos anteriores) devolvia teto de R$40,85
  // quando o correto é R$16,51 — a ação parecia "quase no teto" estando 178%
  // acima. Bazin usa MÉDIA de 5 anos justamente porque ano atípico distorce.
  // Não era outra janela do método: era o método aplicado errado.
  const bazin=precoTetoBazin(dados?.provento_por_ano,dados?.pagou_todo_ano_5a,(dyAlvo||6)/100);
  const teto=bazin.teto;
  const nomeEmp=dados?.nome&&dados.nome!==ticker?dados.nome:null;

  // ── Config do checklist (por usuário) ──────────────────────────────────────
  const [cfgChk,setCfgChk]=useState(()=>{
    const salvo=userId?lsGet(kChecklistConfig(userId)):null;
    return salvo&&salvo.criterios?salvo:CHECKLIST_PADRAO;
  });
  function salvarCfg(nova){
    setCfgChk(nova);
    if(userId)lsSet(kChecklistConfig(userId),nova);   // NUNCA chave crua
  }
  const graham=numeroGraham(dados?.lpa,dados?.vpa,preco);
  const grahamDef=grahamDefensivo(dados?.pl,dados?.pvp);
  const chk=checklistBuyAndHold(dados||{},cfgChk);
  // Denominador NÃO inclui "sem dado": tratar ausência de dado como reprovação
  // faria banco parecer pior do que é (o setor financeiro não publica vários
  // destes indicadores). Decisão registrada.
  const chkDenom=chk.avaliados-chk.sem_dado;
  const cagrLucroTela=cagrLucro(dados?.lucro_anual);   // 4 anos = 3 períodos (teto da fonte)
  // Linha de indicador estilo AGF: label à esquerda, valor à direita
  const Lin=({label,valor,suf="",cor,pre=""})=><div style={{display:"flex",justifyContent:"space-between",alignItems:"center",padding:"9px 0",borderBottom:`1px solid ${D.border}`}}>
    <span style={{fontSize:12,color:D.text2}}>{label}</span>
    <span style={{fontSize:13,fontWeight:700,color:valor==null?D.text3:(cor||D.text)}}>{valor!=null?`${pre}${typeof valor==="number"?valor.toFixed(2):valor}${suf}`:"—"}</span>
  </div>;
  // Seção nomeada estilo AGF: título em faixa + card
  const Sec=({titulo,children})=><div style={{background:D.bg2,borderRadius:12,overflow:"hidden",marginBottom:12,border:`1px solid ${D.border}`}}>
    <div style={{background:D.green+"18",padding:"9px 14px",borderBottom:`1px solid ${D.green}33`}}><span style={{fontSize:13,fontWeight:800,color:D.green}}>{titulo}</span></div>
    <div style={{padding:"4px 14px 10px"}}>{children}</div>
  </div>;
  const Var=({label,v})=><div style={{textAlign:"center",flex:1}}>
    <p style={{margin:0,fontSize:10,color:D.text3,textTransform:"uppercase"}}>{label}</p>
    <p style={{margin:"3px 0 0",fontSize:14,fontWeight:800,color:v==null?D.text3:v>=0?D.green:D.red}}>{v==null?"—":`${v>=0?"▲":"▼"} ${Math.abs(v).toFixed(1)}%`}</p>
  </div>;
  const Chip=({label,valor})=><div style={{background:D.bg3,borderRadius:10,padding:"8px 12px",flex:"1 1 120px",border:`1px solid ${D.border}`}}>
    <p style={{margin:0,fontSize:10,color:D.text3,textTransform:"uppercase"}}>{label}</p>
    <p style={{margin:"2px 0 0",fontSize:13,fontWeight:700,color:D.text}}>{valor}</p>
  </div>;
  return <div onClick={onClose} style={{position:"fixed",inset:0,background:"rgba(0,0,0,0.85)",display:"flex",alignItems:"center",justifyContent:"center",zIndex:300,backdropFilter:"blur(6px)",padding:12}}>
    <div onClick={e=>e.stopPropagation()} style={{background:D.card,border:`1px solid ${D.border2}`,borderRadius:18,width:"min(96vw,860px)",maxHeight:"94vh",overflowY:"auto"}}>
      {/* Cabeçalho rico estilo AGF */}
      <div style={{padding:"16px 18px 0",position:"sticky",top:0,background:D.card,zIndex:2}}>
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",marginBottom:12}}>
          <div style={{display:"flex",alignItems:"center",gap:12}}>
            <div style={{width:46,height:46,borderRadius:12,background:`linear-gradient(135deg,${D.green}33,${D.blue}33)`,display:"flex",alignItems:"center",justifyContent:"center",fontSize:18,fontWeight:800,color:D.green,flexShrink:0}}>{ticker.slice(0,2)}</div>
            <div>
              <p style={{margin:0,fontSize:22,fontWeight:800,color:D.text,lineHeight:1.1}}>{ticker}</p>
              <p style={{margin:"1px 0 0",fontSize:11,color:D.text3}}>{market==="br"?"BRASIL · B3":market==="us"?"EUA · NYSE/Nasdaq":"AUSTRÁLIA · ASX"}{nomeEmp?` · ${nomeEmp}`:""}</p>
            </div>
          </div>
          <button onClick={onClose} style={{border:"none",background:D.bg3,cursor:"pointer",fontSize:18,color:D.text3,width:32,height:32,borderRadius:8,flexShrink:0}}>✕</button>
        </div>
        {!loading&&!erro&&preco!=null&&<div style={{display:"flex",alignItems:"baseline",gap:10,marginBottom:14,flexWrap:"wrap"}}>
          <span style={{fontSize:30,fontWeight:800,color:D.text}}>{currency} {Number(preco).toFixed(2)}</span>
          {dados?.variacao_dia!=null&&<span style={{fontSize:15,fontWeight:700,color:dados.variacao_dia>=0?D.green:D.red}}>{dados.variacao_dia>=0?"▲":"▼"} {Math.abs(dados.variacao_dia).toFixed(2)}%</span>}
          {(()=>{
            const st=dados?.market_state;
            const aberto=st==="REGULAR";
            const pre=st==="PRE";const pos=st==="POST";
            const cor=aberto?D.green:(pre||pos)?D.gold:D.text3;
            const txt=aberto?"Aberto":pre?"Pré-mercado":pos?"After-market":"Fechado";
            return <span style={{display:"inline-flex",alignItems:"center",gap:5,fontSize:11,fontWeight:600,color:cor,alignSelf:"center"}}>
              <span style={{width:8,height:8,borderRadius:"50%",background:cor,boxShadow:aberto?`0 0 6px ${D.green}`:"none",display:"inline-block"}}/>{txt}
            </span>;
          })()}
        </div>}
        {/* Abas */}
        <div style={{display:"flex",gap:4,flexWrap:"wrap",borderBottom:`1px solid ${D.border}`,paddingBottom:0}}>
          {[["resumo","Indicadores"],["sobre","Sobre"],["dividendos","Proventos"],["grafico","Cotação"],["noticias","Notícias"]].map(([v,l])=><button key={v} onClick={()=>{setAba(v);if(v==="noticias")carregarNews();}} style={{padding:"8px 14px",border:"none",borderBottom:aba===v?`2px solid ${D.green}`:"2px solid transparent",cursor:"pointer",fontSize:13,fontWeight:aba===v?700:500,background:"transparent",color:aba===v?D.green:D.text3}}>{l}</button>)}
        </div>
      </div>
      <div style={{padding:"14px 18px 18px"}}>
      {loading&&<p style={{fontSize:13,color:D.text3,padding:"40px 0",textAlign:"center"}}>⏳ Buscando dados de {ticker}...</p>}
      {erro&&<p style={{fontSize:13,color:D.red,padding:"30px 0",textAlign:"center"}}>Não consegui buscar os dados agora. Tente novamente em instantes.</p>}
      {!loading&&!erro&&dados&&<>
        {aba==="resumo"&&<div>
          {/* ── Dois selos INDEPENDENTES: preço e qualidade ────────────────
              Sem hierarquia entre eles de propósito: um papel pode ser caro E
              excelente ao mesmo tempo, e a tela não deve resolver essa tensão
              pelo usuário. */}
          <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(210px,1fr))",gap:10,marginBottom:14}}>
            {/* PREÇO */}
            <div style={{background:D.bg2,border:`1px solid ${grahamDef.aprovado===null?D.border:(grahamDef.aprovado?D.green:D.red)}55`,borderRadius:12,padding:"12px 14px"}}>
              <p style={{margin:0,fontSize:10,color:D.text3,textTransform:"uppercase",letterSpacing:"0.5px"}}>Preço · Graham<Ajuda k="graham_defensivo"/></p>
              <p style={{margin:"5px 0 8px",fontSize:17,fontWeight:800,color:grahamDef.aprovado===null?D.text3:(grahamDef.aprovado?D.green:D.red)}}>
                {grahamDef.aprovado===null?"sem dado":(grahamDef.aprovado?"✓ Dentro do critério":"✗ Caro pelo critério")}</p>
              {grahamDef.produto!=null
                ? <p style={{margin:0,fontSize:11,color:D.text2}}>P/L × P/VP = <b>{grahamDef.produto.toLocaleString("pt-BR",{minimumFractionDigits:2,maximumFractionDigits:2})}</b> <span style={{color:D.text3}}>(limite 22,5)</span></p>
                : <p style={{margin:0,fontSize:11,color:D.text3}}>{grahamDef.motivo||"sem dado"}</p>}
              {graham.aplicavel
                ? <p style={{margin:"6px 0 0",fontSize:11,color:D.text2}}>Nº de Graham <b>{currency} {graham.numero.toLocaleString("pt-BR",{minimumFractionDigits:2,maximumFractionDigits:2})}</b>
                    {graham.margem_seguranca_pct!=null&&<> · margem <b style={{color:graham.margem_seguranca_pct>=0?D.green:D.red}}>{graham.margem_seguranca_pct>0?"+":""}{graham.margem_seguranca_pct.toLocaleString("pt-BR",{minimumFractionDigits:1,maximumFractionDigits:1})}%</b></>}
                    <Ajuda k="numero_graham"/></p>
                : <p style={{margin:"6px 0 0",fontSize:11,color:D.text3}}>Nº de Graham: {graham.motivo}<Ajuda k="numero_graham"/></p>}
            </div>
            {/* QUALIDADE */}
            <div style={{background:D.bg2,border:`1px solid ${chkDenom>0&&chk.aprovados===chkDenom?D.green:D.border}55`,borderRadius:12,padding:"12px 14px"}}>
              <p style={{margin:0,fontSize:10,color:D.text3,textTransform:"uppercase",letterSpacing:"0.5px"}}>Qualidade · Buy &amp; Hold<Ajuda k="placar"/></p>
              <p style={{margin:"5px 0 4px",fontSize:17,fontWeight:800,color:chkDenom===0?D.text3:(chk.aprovados===chkDenom?D.green:chk.aprovados>=chkDenom*0.6?D.gold:D.red)}}>
                {chkDenom===0?"sem dado":`${chk.aprovados} de ${chkDenom} avaliados`}</p>
              {/* ausência de dado é reportada À PARTE, nunca somada como reprovação */}
              {chk.sem_dado>0&&<p style={{margin:0,fontSize:11,color:D.text3}}>{chk.sem_dado} sem dado na fonte</p>}
              <button onClick={()=>setChkAberto(v=>!v)} style={{marginTop:8,padding:"5px 10px",fontSize:11,fontWeight:600,borderRadius:7,border:`1px solid ${D.border}`,background:"transparent",color:D.text2,cursor:"pointer"}}>
                {chkAberto?"Recolher":"Ver os 8 critérios"}</button>
            </div>
          </div>

          {/* ── Checklist detalhado ──────────────────────────────────────── */}
          {chkAberto&&<div style={{background:D.bg2,border:`1px solid ${D.border}`,borderRadius:12,padding:"12px 14px",marginBottom:14}}>
            {chk.criterios.map(c=>{
              const simbolo=!c.ligado?"○":c.passou===true?"✓":c.passou===false?"✗":"—";
              const cor=!c.ligado?D.text3:c.passou===true?D.green:c.passou===false?D.red:D.text3;
              return <div key={c.id} style={{display:"flex",alignItems:"flex-start",gap:9,padding:"8px 0",borderBottom:`1px solid ${D.border}`,opacity:c.ligado?1:0.45}}>
                <span style={{fontSize:14,fontWeight:800,color:cor,width:15,flexShrink:0,lineHeight:"18px"}}>{simbolo}</span>
                <div style={{flex:1,minWidth:0}}>
                  <p style={{margin:0,fontSize:12,color:D.text,fontWeight:600}}>{c.nome}<Ajuda k={AJUDA_CRIT[c.id]}/></p>
                  {/* o VALOR sempre visível: sem ele não dá para ver que a CXSE3
                      passa em "> 5 anos" por 3 meses (5,3) */}
                  <p style={{margin:"2px 0 0",fontSize:11,color:D.text3}}>{c.detalhe}</p>
                </div>
                <button onClick={()=>salvarCfg({...cfgChk,criterios:{...cfgChk.criterios,[c.id]:!c.ligado}})}
                  title={c.ligado?"Desligar (sai do placar)":"Ligar"}
                  style={{flexShrink:0,width:34,height:19,borderRadius:19,border:"none",cursor:"pointer",padding:0,background:c.ligado?D.green:D.bg3,position:"relative",transition:"background .2s"}}>
                  <span style={{position:"absolute",top:2,left:c.ligado?17:2,width:15,height:15,borderRadius:"50%",background:"#fff",transition:"left .2s"}}/>
                </button>
              </div>;
            })}
            <div style={{display:"flex",alignItems:"center",gap:8,paddingTop:10,flexWrap:"wrap"}}>
              <span style={{fontSize:11,color:D.text2}}>Corte de liquidez<Ajuda k="liquidez_diaria"/></span>
              <input type="number" value={cfgChk.corte_liquidez} min={0} step={100000}
                onChange={e=>salvarCfg({...cfgChk,corte_liquidez:Math.max(0,+e.target.value||0)})}
                style={{width:120,padding:"4px 8px",fontSize:11,background:D.bg3,border:`1px solid ${D.border}`,borderRadius:7,color:D.text}}/>
              <span style={{fontSize:11,color:D.text3}}>{currency}/dia</span>
            </div>
            {/* Deixa explícito que faltam 2 por LIMITE DE FONTE, não por descuido */}
            <p style={{margin:"10px 0 0",fontSize:10,color:D.text3,lineHeight:1.5,borderTop:`1px solid ${D.border}`,paddingTop:9}}>
              2 dos 10 critérios do checklist original não têm fonte confiável e ficaram de fora:
              <b> lucro nos últimos 20 trimestres</b> (a fonte entrega só 4 trimestres) e
              <b> payout sustentável</b> (exigiria o nº de ações histórico — com desdobramento na
              janela o número sai distorcido). Critério que parece dizer algo sem dizer é pior que critério ausente.
            </p>
          </div>}

          {/* Chips de contexto estilo AGF */}
          <div style={{display:"flex",gap:8,flexWrap:"wrap",marginBottom:14}}>
            {(dados.max_52!=null||dados.min_52!=null)&&<Chip label="Mín/Máx 52 sem" valor={`${dados.min_52?.toFixed(2)||"—"} / ${dados.max_52?.toFixed(2)||"—"}`}/>}
            {dados.margem_liquida!=null&&<Chip label="Margem líquida" valor={`${dados.margem_liquida.toFixed(1)}%`}/>}
            {dados.divida_ebitda!=null&&<Chip label="Dívida/EBITDA" valor={`${dados.divida_ebitda.toFixed(1)}x`}/>}
          </div>
          {/* Variações */}
          <div style={{display:"flex",gap:6,background:D.bg2,borderRadius:12,padding:"12px 6px",marginBottom:12,border:`1px solid ${D.border}`}}>
            <Var label="Semana" v={dados.var_semana}/><Var label="Mês" v={dados.var_mes}/><Var label="Ano" v={dados.var_ano}/>
          </div>
          {/* Preço teto de Bazin — agora vindo de precoTetoBazin (média de 5 anos) */}
          {teto!=null
            ? <div style={{background:preco<=teto?D.green+"18":D.red+"18",border:`1px solid ${preco<=teto?D.green:D.red}44`,borderRadius:12,padding:"12px 14px",marginBottom:12}}>
                <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:10}}>
                  <div style={{minWidth:0}}>
                    <p style={{margin:0,fontSize:11,color:D.text3}}>Preço teto · Bazin (DY alvo {dyAlvo}%)<Ajuda k="bazin"/></p>
                    <p style={{margin:"3px 0 0",fontSize:20,fontWeight:800,color:preco<=teto?D.green:D.red}}>{currency} {teto.toLocaleString("pt-BR",{minimumFractionDigits:2,maximumFractionDigits:2})}</p>
                    <p style={{margin:"3px 0 0",fontSize:10,color:D.text3}}>média de {bazin.janela} · {currency} {bazin.media_provento?.toLocaleString("pt-BR",{minimumFractionDigits:4,maximumFractionDigits:4})}/ação por ano</p>
                  </div>
                  <span style={{fontSize:13,fontWeight:700,color:preco<=teto?D.green:D.red,textAlign:"right",flexShrink:0}}>{preco<=teto?"✓ Abaixo\ndo teto":"✗ Acima\ndo teto"}</span>
                </div>
                {/* Bazin pressupõe pagamento consistente — sem isso o teto perde a premissa */}
                {bazin.historico_com_buraco&&<p style={{margin:"8px 0 0",fontSize:10.5,color:D.gold,lineHeight:1.5,borderTop:`1px solid ${D.border}`,paddingTop:7}}>
                  ⚠️ A empresa não pagou provento em todos os 5 anos da janela. O teto acima considera o ano sem pagamento como zero, mas o método de Bazin pressupõe pagamento consistente.<Ajuda k="bazin_buraco"/></p>}
              </div>
            : <div style={{background:D.bg2,border:`1px solid ${D.border}`,borderRadius:12,padding:"12px 14px",marginBottom:12}}>
                <p style={{margin:0,fontSize:11,color:D.text3}}>Preço teto · Bazin<Ajuda k="bazin"/></p>
                <p style={{margin:"3px 0 0",fontSize:13,color:D.text3}}>{bazin.motivo||"sem dado"}</p>
              </div>}

          {/* ── Quatro blocos. Substituem as antigas Sec de avaliação/rentabilidade/
              dividendos: mostrar P/L em dois lugares da mesma tela é o que
              "não espalhar a informação" existe para evitar. ─────────────── */}
          <Bloco titulo="Valuation" aberto>
            <LinA label="Nº de Graham" v={graham.numero} pre={currency+" "} ajuda="numero_graham" cor={graham.numero!=null&&preco!=null?(graham.numero>=preco?D.green:D.red):undefined}/>
            <LinA label="Margem de segurança" v={graham.margem_seguranca_pct} suf="%" dec={1} ajuda="margem_seguranca" cor={graham.margem_seguranca_pct!=null?(graham.margem_seguranca_pct>=0?D.green:D.red):undefined}/>
            <LinA label="Preço teto (Bazin)" v={bazin.teto} pre={currency+" "} ajuda="bazin" cor={bazin.teto!=null&&preco!=null?(preco<=bazin.teto?D.green:D.red):undefined}/>
            <LinA label="P/L" v={dados.pl} ajuda="pl" cor={dados.pl!=null?(dados.pl<15?D.green:dados.pl>25?D.red:D.text):undefined}/>
            <LinA label="P/VP" v={dados.pvp} ajuda="pvp" cor={dados.pvp!=null?(dados.pvp<1.5?D.green:dados.pvp>3?D.red:D.text):undefined}/>
            <LinA label="PSR (Preço/Receita)" v={dados.psr} ajuda="psr"/>
            <LinA label="EV/EBITDA" v={dados.ev_ebitda} ajuda="ev_ebitda"/>
            <LinA label="LPA (Lucro por ação)" v={dados.lpa} pre={currency+" "} ajuda="lpa"/>
            <LinA label="VPA (Valor patrim. por ação)" v={dados.vpa} pre={currency+" "} ajuda="vpa"/>
            <LinA label="Dividend Yield" v={dados.dy} suf="%" dec={1} cor={dados.dy!=null?(dados.dy>=dyAlvo?D.green:D.text):undefined}/>
          </Bloco>
          <Bloco titulo="Rentabilidade">
            <LinA label="ROE" v={dados.roe} suf="%" dec={1} ajuda="roe" cor={dados.roe!=null?(dados.roe>15?D.green:dados.roe<8?D.red:D.text):undefined}/>
            <LinA label="ROIC" v={dados.roic} suf="%" dec={1} ajuda="roic" cor={dados.roic!=null?(dados.roic>10?D.green:D.text):undefined}/>
            <LinA label="ROA" v={dados.roa} suf="%" dec={1}/>
            <LinA label="Margem bruta" v={dados.margem_bruta} suf="%" dec={1} ajuda="margens"/>
            <LinA label="Margem EBIT" v={dados.margem_ebit} suf="%" dec={1}/>
            <LinA label="Margem líquida" v={dados.margem_liquida} suf="%" dec={1} cor={dados.margem_liquida!=null?(dados.margem_liquida>15?D.green:D.text):undefined}/>
          </Bloco>
          <Bloco titulo="Endividamento">
            <LinA label="Dív. líquida / Patrimônio" v={dados.div_liq_patrim} ajuda="div_liq_patrim" cor={dados.div_liq_patrim!=null?(dados.div_liq_patrim<1?D.green:D.red):undefined}/>
            <LinA label="Dívida bruta" v={dados.divida_bruta} pre={currency+" "} dec={0}/>
            <LinA label="Dívida líquida" v={dados.divida_liquida} pre={currency+" "} dec={0}/>
            <LinA label="Liquidez corrente" v={dados.liquidez_corrente} ajuda="liquidez_corrente" cor={dados.liquidez_corrente!=null?(dados.liquidez_corrente>=1?D.green:D.red):undefined}/>
            <LinA label="Patrimônio líquido" v={dados.patrim_liq} pre={currency+" "} dec={0}/>
          </Bloco>
          <Bloco titulo="Crescimento">
            <LinA label="Receita (5 anos)" v={dados.cres_rec_5a} suf="%/ano" dec={1} ajuda="cres_rec" cor={dados.cres_rec_5a!=null?(dados.cres_rec_5a>0?D.green:D.red):undefined}/>
            <LinA label="Lucro (4 anos)" v={cagrLucroTela} suf="%/ano" dec={1} ajuda="cagr_lucro" cor={cagrLucroTela!=null?(cagrLucroTela>0?D.green:D.red):undefined}/>
            <LinA label="Provento (5 anos)" v={dados.cagr_provento_5a} suf="%/ano" dec={1} ajuda="cagr_provento" cor={dados.cagr_provento_5a!=null?(dados.cagr_provento_5a>0&&dados.pagou_todo_ano_5a?D.green:D.red):undefined}/>
            <LinA label="Receita (12 meses)" v={dados.receita_liquida_12m} pre={currency+" "} dec={0}/>
            <LinA label="Lucro líquido (12 meses)" v={dados.lucro_liquido_12m} pre={currency+" "} dec={0}/>
          </Bloco>
          <p style={{fontSize:10,color:D.text3,marginTop:6,lineHeight:1.5}}>⚠️ Dados do Fundamentus e Yahoo Finance, podem ter atraso. Graham e Bazin são réguas de referência, não recomendação de compra ou venda. Cores são referência geral, não conselho de investimento.</p>
        </div>}
        {aba==="dividendos"&&<div>
          {dados.prox_dividendo&&<div style={{background:D.green+"18",border:`1px solid ${D.green}44`,borderRadius:12,padding:"12px 14px",marginBottom:14}}>
            <p style={{margin:0,fontSize:11,color:D.text3}}>Próximo pagamento</p>
            <p style={{margin:"3px 0 0",fontSize:18,fontWeight:800,color:D.green}}>{dados.prox_dividendo.split("-").reverse().join("/")}</p>
            {dados.valor_dividendo&&<p style={{margin:"2px 0 0",fontSize:12,color:D.text2}}>{currency} {Number(dados.valor_dividendo).toFixed(2)}/ação ao ano</p>}
          </div>}
          {dados.hist_dividendos?.length>0?<Sec titulo="Histórico de proventos por ano">
            {dados.hist_dividendos.map(h=>{const max=Math.max(...dados.hist_dividendos.map(x=>x.valor));return <div key={h.ano} style={{display:"flex",alignItems:"center",gap:10,padding:"7px 0"}}>
              <span style={{fontSize:12,fontWeight:700,color:D.text2,width:42}}>{h.ano}</span>
              <div style={{flex:1,height:20,background:D.bg3,borderRadius:5,overflow:"hidden"}}><div style={{height:"100%",width:`${max>0?h.valor/max*100:0}%`,background:`linear-gradient(90deg,${D.gold}cc,${D.gold})`,borderRadius:5}}/></div>
              <span style={{fontSize:12,fontWeight:700,color:D.gold,width:78,textAlign:"right"}}>{currency} {h.valor.toFixed(2)}</span>
            </div>;})}
          </Sec>:<p style={{fontSize:12,color:D.text3,padding:"20px 0",textAlign:"center"}}>Sem histórico de dividendos disponível para este ativo no Yahoo.</p>}
        </div>}
        {aba==="sobre"&&<div>
          {(()=>{
            const desc=dados?.descricao;const ceo=dados?.ceo;const site=dados?.website;
            const setor=dados?.setor;const indu=dados?.industria;const func=dados?.funcionarios;const pais=dados?.pais;
            const temIA=descIA&&descIA!=="__none__";
            const temAlgo=desc||ceo||site||setor||func||temIA;
            if(!temAlgo&&!descIALoading)return <p style={{fontSize:12,color:D.text3,padding:"24px 0",textAlign:"center"}}>Informações da empresa não disponíveis para este ativo.<br/>(comum em ETFs, fundos e ações recém-listadas)</p>;
            return <div style={{display:"flex",flexDirection:"column",gap:14}}>
              {desc&&<div>
                <p style={{fontSize:12,fontWeight:700,color:D.text2,margin:"0 0 6px"}}>Sobre a empresa</p>
                <p style={{fontSize:12,color:D.text3,lineHeight:1.6,margin:0}}>{desc}</p>
              </div>}
              {!desc&&descIALoading&&<div>
                <p style={{fontSize:12,fontWeight:700,color:D.text2,margin:"0 0 6px"}}>Sobre a empresa</p>
                <p style={{fontSize:12,color:D.text3,padding:"6px 0"}}>🤖 Gerando descrição com IA...</p>
              </div>}
              {!desc&&temIA&&<div>
                <p style={{fontSize:12,fontWeight:700,color:D.text2,margin:"0 0 6px"}}>Sobre a empresa</p>
                <p style={{fontSize:12,color:D.text3,lineHeight:1.6,margin:0}}>{descIA}</p>
                <p style={{fontSize:10,color:D.text3,margin:"6px 0 0",fontStyle:"italic"}}>🤖 Gerado por IA — perfil qualitativo, pode conter imprecisões.</p>
              </div>}
              {(setor||indu)&&<div style={{display:"flex",gap:6,flexWrap:"wrap"}}>
                {setor&&<Badge color={D.blue}>{setor}</Badge>}
                {indu&&<Badge color={D.text3}>{indu}</Badge>}
              </div>}
              <div style={{display:"flex",flexDirection:"column",gap:1}}>
                {ceo&&<div style={{display:"flex",justifyContent:"space-between",padding:"9px 0",borderBottom:`1px solid ${D.border}`}}><span style={{fontSize:12,color:D.text3}}>👤 CEO</span><span style={{fontSize:12,color:D.text,fontWeight:600}}>{ceo}</span></div>}
                {func&&<div style={{display:"flex",justifyContent:"space-between",padding:"9px 0",borderBottom:`1px solid ${D.border}`}}><span style={{fontSize:12,color:D.text3}}>👥 Funcionários</span><span style={{fontSize:12,color:D.text,fontWeight:600}}>{Number(func).toLocaleString("pt-BR")}</span></div>}
                {pais&&<div style={{display:"flex",justifyContent:"space-between",padding:"9px 0",borderBottom:`1px solid ${D.border}`}}><span style={{fontSize:12,color:D.text3}}>🌍 País</span><span style={{fontSize:12,color:D.text,fontWeight:600}}>{pais}</span></div>}
                {site&&<div style={{display:"flex",justifyContent:"space-between",padding:"9px 0",borderBottom:`1px solid ${D.border}`}}><span style={{fontSize:12,color:D.text3}}>🔗 Website</span><a href={site.startsWith("http")?site:`https://${site}`} target="_blank" rel="noopener noreferrer" style={{fontSize:12,color:D.blue,fontWeight:600,textDecoration:"none"}}>{site.replace(/^https?:\/\//,"")}</a></div>}
              </div>
            </div>;
          })()}
        </div>}
        {aba==="grafico"&&<div style={{borderRadius:12,overflow:"hidden"}}><TVWidget type="advanced-chart" config={{symbol:sym,interval:"D",locale:"pt_BR",style:"1",width:"100%",height:440,allow_symbol_change:true}}/></div>}
        {aba==="noticias"&&<div>
          {newsLoading&&<p style={{fontSize:12,color:D.text3,padding:"20px 0",textAlign:"center"}}>⏳ Buscando notícias...</p>}
          {fatos&&fatos.length>0&&<div style={{marginBottom:14}}>
            <p style={{fontSize:12,fontWeight:700,color:D.gold,margin:"0 0 8px"}}>📢 Fatos Relevantes</p>
            {fatos.map((f,i)=>{
              // Sem link, não finge ser clicável — renderiza como texto puro (cosmético, pendência 15/07/2026)
              const Tag=f.link?"a":"div";
              const linkProps=f.link?{href:f.link,target:"_blank",rel:"noopener noreferrer"}:{};
              return <Tag key={i} {...linkProps} style={{display:"block",padding:"11px 13px",background:D.gold+"11",borderRadius:10,marginBottom:7,textDecoration:"none",border:`1px solid ${D.gold}33`,cursor:f.link?"pointer":"default"}}>
                <p style={{margin:0,fontSize:13,color:D.text,fontWeight:600,lineHeight:1.35}}>{f.titulo}</p>
                {f.data&&<p style={{margin:"4px 0 0",fontSize:10,color:D.text3}}>{f.data}</p>}
              </Tag>;
            })}
          </div>}
          {fatos&&fatos.length>0&&news&&news.length>0&&<p style={{fontSize:12,fontWeight:700,color:D.text2,margin:"0 0 8px"}}>📰 Notícias</p>}
          {news&&news.length===0&&(!fatos||fatos.length===0)&&<p style={{fontSize:12,color:D.text3,padding:"20px 0",textAlign:"center"}}>Nenhuma notícia recente encontrada.</p>}
          {news&&news.map((n,i)=><a key={i} href={n.link||n.url} target="_blank" rel="noopener noreferrer" style={{display:"block",padding:"11px 13px",background:D.bg2,borderRadius:10,marginBottom:7,textDecoration:"none",border:`1px solid ${D.border}`}}>
            <p style={{margin:0,fontSize:13,color:D.text,fontWeight:600,lineHeight:1.35}}>{n.title||n.titulo}</p>
            {(n.pubDate||n.data)&&<p style={{margin:"4px 0 0",fontSize:10,color:D.text3}}>{n.pubDate||n.data}</p>}
          </a>)}
        </div>}
      </>}
      </div>
    </div>
  </div>;
}

function BarChart({data,currency}){
  const max=Math.max(...data.map(d=>Math.max(d.r,d.d)),1);
  return <div><div style={{display:"flex",gap:6,alignItems:"flex-end",height:120,padding:"0 4px"}}>
    {data.map((d,i)=><div key={i} style={{flex:1,display:"flex",flexDirection:"column",alignItems:"center",gap:2}}>
      <div style={{width:"100%",display:"flex",gap:2,alignItems:"flex-end",height:90}}>
        <div style={{flex:1,background:D.green,borderRadius:"3px 3px 0 0",height:Math.max(2,(d.r/max)*90)+"px"}}/>
        <div style={{flex:1,background:D.red,borderRadius:"3px 3px 0 0",height:Math.max(2,(d.d/max)*90)+"px"}}/>
      </div>
      <span style={{fontSize:9,color:D.text3}}>{d.label}</span>
    </div>)}
  </div>
  <div style={{display:"flex",gap:16,justifyContent:"center",marginTop:8}}><span style={{fontSize:11,color:D.green}}>● Receitas</span><span style={{fontSize:11,color:D.red}}>● Despesas</span></div></div>;
}
function PieChart({slices,currency,onSlice}){
  const [sel,setSel]=useState(null);
  let cum=0;const total=slices.reduce((a,b)=>a+b.v,0);
  if(!total)return <p style={{fontSize:13,color:D.text3}}>Sem dados.</p>;
  const fmtV=v=>currency?fmtM(v,currency):String(Math.round(v));
  const paths=slices.filter(s=>s.v>0).map(s=>{const pct=s.v/total,start=cum,end=cum+pct;cum=end;const x1=Math.cos(2*Math.PI*start-Math.PI/2),y1=Math.sin(2*Math.PI*start-Math.PI/2),x2=Math.cos(2*Math.PI*end-Math.PI/2),y2=Math.sin(2*Math.PI*end-Math.PI/2);return{d:`M0,0 L${x1},${y1} A1,1,0,${pct>0.5?1:0},1,${x2},${y2}Z`,color:s.color,label:s.label,pct:Math.round(pct*100),v:s.v,cat:s.cat};});
  const ativo=sel!=null&&paths[sel]?paths[sel]:null;
  const clica=(i,p)=>{setSel(sel===i?null:i);if(onSlice)onSlice(p);};
  return <div style={{display:"flex",gap:16,alignItems:"center",flexWrap:"wrap"}}>
    <svg viewBox="-1.15 -1.15 2.3 2.3" style={{width:110,height:110,flexShrink:0}}>{paths.map((p,i)=><path key={i} d={p.d} fill={p.color} stroke={D.bg2} strokeWidth="0.04" style={{cursor:"pointer",opacity:sel==null||sel===i?1:0.4,transition:"opacity .15s"}} onClick={()=>clica(i,p)} onMouseEnter={()=>setSel(i)} onMouseLeave={()=>setSel(null)}><title>{p.label}: {fmtV(p.v)} ({p.pct}%)</title></path>)}</svg>
    <div style={{display:"flex",flexDirection:"column",gap:5,flex:1,minWidth:140}}>
      {paths.map((p,i)=><div key={i} onClick={()=>clica(i,p)} onMouseEnter={()=>setSel(i)} onMouseLeave={()=>setSel(null)} style={{display:"flex",alignItems:"center",gap:8,fontSize:11,cursor:"pointer",opacity:sel==null||sel===i?1:0.5}}><div style={{width:8,height:8,borderRadius:2,background:p.color,flexShrink:0}}/><span style={{color:D.text2,flex:1}}>{p.label}</span><span style={{color:p.color,fontWeight:600,fontVariantNumeric:"tabular-nums"}}>{sel===i?fmtV(p.v):`${p.pct}%`}</span></div>)}
      <div style={{borderTop:`1px solid ${D.border}`,marginTop:4,paddingTop:6,fontSize:11,display:"flex",justifyContent:"space-between",alignItems:"center"}}><span style={{color:D.text3}}>{ativo?ativo.label:"Total"}</span><span style={{fontWeight:700,color:ativo?ativo.color:D.text}}>{fmtV(ativo?ativo.v:total)}</span></div>
    </div>
  </div>;
}
function LineChart({data,currency}){
  const [sel,setSel]=useState(null);
  const vals=data.map(d=>d.v),max=Math.max(...vals,1),min=Math.min(...vals,0),range=max-min||1;
  const W=320,H=110,pad=14;
  const coord=(d,i)=>({x:pad+(i/(data.length-1||1))*(W-pad*2),y:H-pad-((d.v-min)/range)*(H-pad*2)});
  const pts=data.map((d,i)=>{const{x,y}=coord(d,i);return `${x},${y}`;}).join(" ");
  const s=sel!=null&&data[sel]?coord(data[sel],sel):null;
  const leftPct=s?(s.x/W)*100:0,topPct=s?(s.y/H)*100:0;
  const tx=leftPct>72?"-88%":leftPct<28?"-12%":"-50%";
  const ty=topPct<32?"48%":"-140%";
  return <div style={{position:"relative"}}>
    <svg viewBox={`0 0 ${W} ${H}`} style={{width:"100%",height:H,display:"block"}}>
      <polyline points={pts} fill="none" stroke={D.green} strokeWidth="2" style={{filter:`drop-shadow(0 0 4px ${D.green})`}}/>
      {data.map((d,i)=>{const{x,y}=coord(d,i);const active=sel===i;return <g key={i}>
        <circle cx={x} cy={y} r={active?5:3} fill={D.green} style={active?{filter:`drop-shadow(0 0 5px ${D.green})`}:undefined}/>
        <circle cx={x} cy={y} r="13" fill="transparent" style={{cursor:"pointer"}} onMouseEnter={()=>setSel(i)} onMouseLeave={()=>setSel(null)} onClick={()=>setSel(v=>v===i?null:i)}/>
      </g>;})}
    </svg>
    {s&&<div style={{position:"absolute",left:`${leftPct}%`,top:`${topPct}%`,transform:`translate(${tx},${ty})`,pointerEvents:"none",background:D.bg3,border:`1px solid ${D.green}55`,borderRadius:8,padding:"4px 9px",fontSize:11,color:D.text,whiteSpace:"nowrap",boxShadow:"0 4px 14px rgba(0,0,0,.45)",zIndex:5}}>
      <span style={{color:D.text3}}>{data[sel].label}</span> · <b style={{color:D.green}}>{fmtM(data[sel].v,currency)}</b>
    </div>}
  </div>;
}

// ── OCR Nota Fiscal ───────────────────────────────────────────────────────────
// ── Leitura da foto de NF ────────────────────────────────────────────────────
// `nfPath` (Storage) vira URL assinada SOB DEMANDA — é exatamente isto que
// troca "todo boot baixa todas as fotos" por "só a foto que você abriu".
// `nfImg` só aparece como legado (dado antigo) ou pendente de upload.
const temNF=t=>!!(t&&(t.nfImg||t.nfPath||t.nfPendente));
function useNfSrc(t){
  const [src,setSrc]=useState(t?.nfImg||null);
  useEffect(()=>{
    let vivo=true;
    if(t?.nfImg){setSrc(t.nfImg);return;}
    if(!t?.nfPath){setSrc(null);return;}
    urlAssinada(t.nfPath).then(u=>{if(vivo)setSrc(u);}).catch(()=>{});
    return()=>{vivo=false;};
  },[t?.nfImg,t?.nfPath]);
  return src;
}
const PreviaNF=({t})=>{
  const src=useNfSrc(t);
  if(!src)return <p style={{fontSize:10,color:D.text3,marginTop:4}}>⏳ Foto aguardando envio — já está guardada neste aparelho.</p>;
  return <img src={src} style={{width:"100%",borderRadius:8,marginTop:8,maxHeight:160,objectFit:"cover",border:`1px solid ${D.green}44`}}/>;
};
const NfMini=({t,size=22,onVer})=>{
  const src=useNfSrc(t);
  // pendente sem src = foto na fila local, ainda não subiu. Dizer isso é melhor
  // do que sumir com o ícone e o usuário achar que a foto se perdeu.
  if(!src)return t?.nfPendente?<span title="Foto aguardando envio" style={{fontSize:11,flexShrink:0}}>⏳</span>:null;
  return <img src={src} onClick={()=>onVer&&onVer(src)} title="Ver NF"
    style={{width:size,height:size,objectFit:"cover",borderRadius:size>24?4:3,cursor:"pointer",flexShrink:0,...(size>24?{border:`1px solid ${D.green}`}:{})}}/>;
};

function NFModal({onClose,onSave,currency}){
  const [mode,setMode]=useState("choice");
  const [img,setImg]=useState(null);const [b64,setB64]=useState(null);const [mt,setMt]=useState("image/jpeg");
  const [loading,setLoading]=useState(false);
  const [result,setResult]=useState({valor:0,data:hojeLocal(),descricao:"",categoria:"Outros"});
  const fileRef=useRef(null);

  async function processImg(file){
    setLoading(true);
    const reader=new FileReader();
    reader.onload=async e=>{
      const full=e.target.result,base64=full.split(",")[1],mediaType=file.type||"image/jpeg";
      setB64(base64);setMt(mediaType);
      try{
        const txt=await askClaude(`Analise esta nota fiscal/recibo. JSON APENAS: {"valor":number,"data":"YYYY-MM-DD","descricao":"nome do estabelecimento","categoria":"Alimentação|Transporte|Saúde|Lazer|Moradia|Educação|Assinatura|Vestuário|Outros"}`,400,[{base64,mediaType}]);
        setResult(JSON.parse(txt));
      }catch{/* mantém form vazio para preenchimento manual */}
      setLoading(false);setMode("form");
    };
    reader.readAsDataURL(file);
  }

  if(mode==="choice")return <Modal title="📷 Nota Fiscal" onClose={onClose}>
    <p style={{fontSize:12,color:D.text3}}>Como deseja lançar a nota fiscal?</p>
    <div style={{display:"flex",flexDirection:"column",gap:8}}>
      <button onClick={()=>fileRef.current.click()} style={{padding:"14px",borderRadius:10,background:D.bg3,border:`1px solid ${D.border2}`,color:D.text,cursor:"pointer",fontSize:13,textAlign:"left"}}>
        <p style={{margin:0,fontWeight:600}}>📷 Tirar foto com IA</p>
        <p style={{margin:"2px 0 0",fontSize:11,color:D.text3}}>A IA lê e preenche os dados automaticamente</p>
      </button>
      <button onClick={()=>setMode("form")} style={{padding:"14px",borderRadius:10,background:D.bg3,border:`1px solid ${D.border2}`,color:D.text,cursor:"pointer",fontSize:13,textAlign:"left"}}>
        <p style={{margin:0,fontWeight:600}}>✏️ Preencher manualmente</p>
        <p style={{margin:"2px 0 0",fontSize:11,color:D.text3}}>Digita os dados da NF — aparece no relatório de IR</p>
      </button>
    </div>
    <input ref={fileRef} type="file" accept="image/*" capture="environment" style={{display:"none"}} onChange={e=>{const f=e.target.files[0];if(f){setImg(URL.createObjectURL(f));processImg(f);}}}/>
  </Modal>;

  return <Modal title="📷 Nota Fiscal" onClose={onClose}>
    {loading&&<p style={{textAlign:"center",color:D.green,fontSize:13}}>🤖 Analisando com IA...</p>}
    {img&&<img src={img} style={{width:"100%",borderRadius:8,maxHeight:160,objectFit:"cover"}}/>}
    <label style={{fontSize:12,color:D.text3}}>Descrição / Estabelecimento<input value={result.descricao} onChange={e=>setResult(r=>({...r,descricao:e.target.value}))} style={{marginTop:4}}/></label>
    <label style={{fontSize:12,color:D.text3}}>Valor ({currency})<input type="number" value={result.valor||""} onChange={e=>setResult(r=>({...r,valor:parseFloat(e.target.value)||0}))} style={{marginTop:4}}/></label>
    <label style={{fontSize:12,color:D.text3}}>Data<input type="date" value={result.data} onChange={e=>setResult(r=>({...r,data:e.target.value}))} style={{marginTop:4}}/></label>
    <label style={{fontSize:12,color:D.text3}}>Categoria<select value={result.categoria} onChange={e=>setResult(r=>({...r,categoria:e.target.value}))} style={{marginTop:4}}>{CAT_D_DEF.map(c=><option key={c}>{c}</option>)}</select></label>
    {!img&&<p style={{fontSize:11,color:D.text3,padding:"6px 10px",background:D.bg3,borderRadius:6}}>📋 Lançamento manual — aparecerá no extrato de NFs para IR</p>}
    <div style={{display:"flex",gap:8,justifyContent:"flex-end"}}>
      <Btn outline color={D.text3} onClick={onClose}>Cancelar</Btn>
      <Btn color={D.green} onClick={()=>{const du=b64?`data:${mt};base64,${b64}`:null;onSave({...result,nfImg:du,nfManual:!du});}}>Salvar NF</Btn>
    </div>
  </Modal>;
}

// ── Score ─────────────────────────────────────────────────────────────────────
// ── Radar de proventos (Dashboard) ────────────────────────────────────────────
function ProventosRadar({data,currency}){
  const [sel,setSel]=useState(null);
  const h=new Date();
  const ags=(data.proventosAgendados||[]).map(a=>{const dias=diasAte(a.dataPagamento,h);if(dias==null||dias<0)return null;return {...a,dias,total:totalProventoAgendado(a)};}).filter(Boolean).sort((a,b)=>a.dias-b.dias); // testado em calc.mjs
  if(ags.length===0)return null;
  const JANELA=30;
  const dentro=ags.filter(a=>a.dias<=JANELA);
  const depois=ags.filter(a=>a.dias>JANELA);
  const totJanela=dentro.reduce((s,a)=>s+a.total,0);
  // agrupa por dia (para pontos no mesmo dia)
  const porDia={};dentro.forEach(a=>{(porDia[a.dias]=porDia[a.dias]||[]).push(a);});
  const dias=Object.keys(porDia).map(Number).sort((a,b)=>a-b);
  const prox=ags[0];
  const quando=d=>d===0?"hoje":d===1?"amanhã":`em ${d} dias`;
  return <Card style={{border:`1px solid ${D.gold}44`,background:`linear-gradient(135deg,${D.card},${D.gold}0a)`}}>
    <style>{`@keyframes pvPulse{0%,100%{box-shadow:0 0 0 0 ${D.gold}66}50%{box-shadow:0 0 0 7px ${D.gold}00}}`}</style>
    <div style={{display:"flex",justifyContent:"space-between",alignItems:"baseline",flexWrap:"wrap",gap:6}}>
      <p style={{margin:0,fontSize:13,fontWeight:700,color:D.text}}>📡 Radar de proventos <span style={{fontSize:10,color:D.text3,fontWeight:400}}>próximos {JANELA} dias</span></p>
      {totJanela>0&&<p style={{margin:0,fontSize:13,fontWeight:800,color:D.gold}}>{fmtM(totJanela,currency)}</p>}
    </div>
    {dentro.length>0?<>
      <div style={{position:"relative",height:34,margin:"14px 2px 2px"}}>
        <div style={{position:"absolute",top:16,left:0,right:0,height:2,background:`linear-gradient(90deg,${D.gold}88,${D.border2})`,borderRadius:2}}/>
        {[0,10,20,30].map(dd=><span key={dd} style={{position:"absolute",top:24,left:`calc(${(dd/JANELA)*100}% - 8px)`,fontSize:8,color:D.text3}}>{dd===0?"hoje":`+${dd}d`}</span>)}
        {dias.map(dd=>{const grupo=porDia[dd];const ativo=sel===dd;const primeiro=dd===dias[0];
          return <div key={dd} onClick={()=>setSel(s=>s===dd?null:dd)} style={{position:"absolute",top:10,left:`calc(${(dd/JANELA)*100}% - 7px)`,width:14,height:14,borderRadius:"50%",background:ativo?D.gold:D.card,border:`2.5px solid ${D.gold}`,cursor:"pointer",animation:primeiro?"pvPulse 1.6s infinite":"none",zIndex:2}}>
            {grupo.length>1&&<span style={{position:"absolute",top:-9,right:-6,fontSize:8,fontWeight:800,color:D.gold}}>×{grupo.length}</span>}
          </div>;})}
      </div>
      {sel!=null&&porDia[sel]?<div style={{marginTop:10,padding:"8px 10px",background:D.bg3,borderRadius:8,border:`1px solid ${D.gold}33`}}>
        {porDia[sel].map(a=><p key={a.id} style={{margin:"2px 0",fontSize:12,color:D.text2}}>{a.ticker} · <b style={{color:D.gold}}>{fmtM(a.total,currency)}</b> {quando(a.dias)} ({(a.dataPagamento||"").split("-").reverse().join("/")})</p>)}
      </div>
      :<p style={{margin:"8px 0 0",fontSize:12,color:D.text2}}>Próximo: <b style={{color:D.text}}>{prox.ticker}</b> · <b style={{color:D.gold}}>{fmtM(prox.total,currency)}</b> {quando(prox.dias)}<span style={{color:D.text3,fontSize:10}}> · toque nos pontos</span></p>}
    </>:<p style={{margin:"8px 0 0",fontSize:12,color:D.text2}}>Nada nos próximos {JANELA} dias. Próximo: <b style={{color:D.text}}>{prox.ticker}</b> · <b style={{color:D.gold}}>{fmtM(prox.total,currency)}</b> {quando(prox.dias)}.</p>}
    {depois.length>0&&dentro.length>0&&<p style={{margin:"6px 0 0",fontSize:10,color:D.text3}}>+{depois.length} agendado{depois.length>1?"s":""} depois de {JANELA} dias</p>}
  </Card>;
}

function ScoreCard({data}){
  const txMes=data.transacoes.filter(t=>mesDe(t.data)===mesKeyAtual);
  const r=txMes.filter(t=>t.tipo==="receita").reduce((a,b)=>a+b.valor,0);
  const d=txMes.filter(t=>t.tipo==="despesa").reduce((a,b)=>a+b.valor,0);
  const inv=soAtivos(data.investimentos).reduce((a,b)=>a+valorMercado(b),0);
  let score=0;
  if(r>0&&d/r<0.7)score+=25;else if(r>0&&d/r<0.9)score+=15;
  if(inv>0)score+=25;if(data.metas.length>0)score+=15;if(data.bancos.length>0)score+=20;if(data.orcamentos?.length>0)score+=15;
  const cor=score>=80?D.green:score>=50?D.gold:D.red;
  const label=score>=80?"Excelente":score>=60?"Bom":score>=40?"Regular":"Atenção";
  const circ=2*Math.PI*36,dash=(score/100)*circ;
  return <div style={{display:"flex",alignItems:"center",gap:14}}>
    <svg width={84} height={84} viewBox="0 0 84 84">
      <circle cx="42" cy="42" r="36" fill="none" stroke={D.bg3} strokeWidth="7"/>
      <circle cx="42" cy="42" r="36" fill="none" stroke={cor} strokeWidth="7" strokeDasharray={`${dash} ${circ}`} strokeDashoffset={circ/4} strokeLinecap="round" style={{filter:`drop-shadow(0 0 5px ${cor})`}}/>
      <text x="42" y="42" textAnchor="middle" dy="0.35em" fill={cor} fontSize="16" fontWeight="700">{score}</text>
    </svg>
    <div>
      <Tip text="Score 0-100: proporção receita/despesa, investimentos, metas, bancos e orçamentos.">
        <p style={{fontSize:17,fontWeight:700,color:cor}}>{label}</p>
      </Tip>
      <p style={{fontSize:11,color:D.text3,marginTop:2}}>Score de saúde financeira</p>
    </div>
  </div>;
}

// ── Login ─────────────────────────────────────────────────────────────────────
function LoginScreen({onLogin,initialMsg}){
  const [mode,setMode]=useState("login");const [email,setEmail]=useState(()=>lsGet("last_email")||"");const [pass,setPass]=useState("");
  const [loading,setLoading]=useState(false);const [erro,setErro]=useState("");const [msg,setMsg]=useState(()=>initialMsg||"");
  const [estrelas]=useState(()=>Array.from({length:34},()=>({top:Math.random()*100,left:Math.random()*100,size:Math.random()*1.6+0.8,delay:Math.random()*4,dur:2+Math.random()*3})));
  const lembrado=!!lsGet("last_email");
  // Checagem de erro robusta a formato: este projeto Supabase usa
  // {code,error_code,msg} (confirmado pelo 403 real do bug de logout,
  // 16/07/2026), não {error,error_description}. `if(r.error)` nunca disparava
  // — login errado devolvia access_token undefined e o app entrava mesmo
  // assim, com o dashboard todo zerado (bug real, achado em 18/07/2026).
  // Cobre os dois formatos + para login, confirma access_token de verdade.
  async function handle(){if(!email||!pass){setErro("Preencha email e senha.");return;}setLoading(true);setErro("");setMsg("");
    try{if(mode==="register"){const r=await supa.signUp(email,pass);if(r.error_code||r.error)setErro(r.msg||r.error?.message||"Não foi possível criar a conta.");else{setMsg("✅ Conta criada! Verifique seu email.");setMode("login");}}
    else{const r=await supa.signIn(email,pass);if(r.error_code||r.error||!r.access_token)setErro("Email ou senha incorretos.");else{lsSet("last_email",email);onLogin(r.access_token,r.user,r.refresh_token);}}}catch{setErro("Erro de conexão.");}setLoading(false);}
  // Mensagem SEMPRE genérica no sucesso, exista ou não o email na base — o
  // GoTrue já se comporta assim (200 silencioso), então isso só reforça a
  // mesma prática do lado do texto exibido (evita dar dica de que emails
  // estão cadastrados).
  async function handleRecover(){if(!email){setErro("Digite seu email.");return;}setLoading(true);setErro("");setMsg("");
    try{await supa.recover(email,window.location.origin);setMsg("Se esse email estiver cadastrado, você vai receber um link para redefinir a senha em instantes. Confira também o spam.");}
    // 429 = rate limit de envio de email do Supabase (bem restritivo no plano
    // Free) — achado em 18/07/2026 quando testes seguidos (inclusive
    // diagnóstico via curl) estouraram a cota e mascararam como "erro de
    // conexão" genérico. Distinguir aqui evita confundir rate limit com
    // problema de rede/config de verdade.
    catch(e){setErro(e?.status===429?"Muitas tentativas em pouco tempo. Aguarde alguns minutos e tente de novo.":"Erro de conexão. Tente novamente.");}setLoading(false);}
  return <div style={{position:"relative",minHeight:"100vh",overflow:"hidden",background:`radial-gradient(ellipse at top,${D.bg2} 0%,${D.bg} 70%)`,display:"flex",alignItems:"center",justifyContent:"center",padding:"1rem"}}>
    <style>{`
      @keyframes flLogoFloat{0%,100%{transform:translateY(0)}50%{transform:translateY(-6px)}}
      @keyframes flGlow{0%,100%{opacity:.28;transform:scale(1)}50%{opacity:.44;transform:scale(1.12)}}
      @keyframes flCardIn{from{opacity:0;transform:translateY(14px)}to{opacity:1;transform:translateY(0)}}
      @keyframes flTwinkle{0%,100%{opacity:.12}50%{opacity:.85}}
      @keyframes flShoot{0%{transform:translate(0,0) rotate(32deg);opacity:0}6%{opacity:1}26%{opacity:1}42%{transform:translate(340px,212px) rotate(32deg);opacity:0}100%{transform:translate(340px,212px) rotate(32deg);opacity:0}}
      @keyframes flDraw{0%{stroke-dashoffset:1300;opacity:0}12%{opacity:1}58%{stroke-dashoffset:0;opacity:1}84%{opacity:1}100%{stroke-dashoffset:0;opacity:0}}
      @keyframes flPulse{0%,100%{opacity:.04}50%{opacity:.13}}
      .fl-glow{position:absolute;border-radius:50%;filter:blur(64px);pointer-events:none}
      .fl-glass{background:rgba(255,255,255,.045);backdrop-filter:blur(18px);-webkit-backdrop-filter:blur(18px);border:1px solid rgba(255,255,255,.09);box-shadow:0 24px 64px rgba(0,0,0,.5);animation:flCardIn .6s ease both}
      .fl-star{position:absolute;border-radius:50%;background:#fff;pointer-events:none}
    `}</style>
    <div className="fl-glow" style={{width:340,height:340,top:-80,left:-60,background:`radial-gradient(circle,${D.green}4d,transparent 70%)`,animation:"flGlow 12s ease-in-out infinite"}}/>
    <div className="fl-glow" style={{width:360,height:360,bottom:-90,right:-70,background:`radial-gradient(circle,${D.blue}40,transparent 70%)`,animation:"flGlow 14s ease-in-out infinite 2s"}}/>
    {estrelas.map((s,i)=><div key={i} className="fl-star" style={{top:s.top+"%",left:s.left+"%",width:s.size,height:s.size,animation:`flTwinkle ${s.dur}s ease-in-out ${s.delay}s infinite`}}/>)}
    <div style={{position:"absolute",top:"10%",left:"-8%",width:90,height:2,borderRadius:2,background:`linear-gradient(90deg,transparent,${D.green})`,filter:`drop-shadow(0 0 6px ${D.green})`,opacity:0,pointerEvents:"none",animation:"flShoot 8s ease-in 1.5s infinite"}}/>
    <div style={{position:"absolute",top:"24%",left:"6%",width:70,height:2,borderRadius:2,background:"linear-gradient(90deg,transparent,#fff)",filter:"drop-shadow(0 0 6px #fff)",opacity:0,pointerEvents:"none",animation:"flShoot 11s ease-in 5s infinite"}}/>
    <svg viewBox="0 0 400 200" preserveAspectRatio="none" style={{position:"absolute",left:0,right:0,bottom:0,width:"100%",height:"44%",pointerEvents:"none"}}>
      <path d="M0,175 L33,158 L66,168 L100,140 L133,150 L166,118 L200,128 L233,95 L266,105 L300,70 L333,82 L366,48 L400,32 L400,200 L0,200 Z" fill={D.green} style={{opacity:.07,animation:"flPulse 6s ease-in-out infinite"}}/>
      <path d="M0,175 L33,158 L66,168 L100,140 L133,150 L166,118 L200,128 L233,95 L266,105 L300,70 L333,82 L366,48 L400,32" fill="none" stroke={D.green} strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" style={{filter:`drop-shadow(0 0 5px ${D.green})`,strokeDasharray:1300,animation:"flDraw 6s ease-in-out infinite"}}/>
    </svg>
    <div style={{position:"relative",width:"min(100%,400px)",zIndex:1}}>
      <div style={{textAlign:"center",marginBottom:"2rem"}}>
        <div style={{marginBottom:12}}><img src="/logo.svg" alt="logo" style={{width:84,height:84,borderRadius:20,filter:`drop-shadow(0 0 24px ${D.green}77)`,animation:"flLogoFloat 5s ease-in-out infinite"}}/></div>
        <h1 style={{fontSize:24,fontWeight:800,color:D.text,margin:0}}>Controle Financeiro</h1>
        <p style={{color:D.text3,fontSize:13,marginTop:4}}>Gerencie suas finanças em qualquer lugar</p>
        {lembrado&&mode==="login"&&<p style={{color:D.green,fontSize:13,marginTop:8,fontWeight:600}}>Que bom te ver de novo 👋</p>}
      </div>
      <div className="fl-glass" style={{borderRadius:20,padding:"2rem"}}>
        {erro&&<div style={{background:D.red+"22",border:`1px solid ${D.red}44`,borderRadius:8,padding:"10px 14px",marginBottom:12,fontSize:12,color:D.red}}>{erro}</div>}
        {msg&&<div style={{background:D.green+"22",border:`1px solid ${D.green}44`,borderRadius:8,padding:"10px 14px",marginBottom:12,fontSize:12,color:D.green}}>{msg}</div>}
        {mode==="reset-request"?<>
          <p style={{fontSize:14,fontWeight:700,color:D.text,margin:"0 0 4px"}}>Redefinir senha</p>
          <p style={{fontSize:12,color:D.text3,margin:"0 0 16px",lineHeight:1.5}}>Digite o email da sua conta — enviamos um link para você criar uma senha nova.</p>
          <label style={{fontSize:12,color:D.text3,display:"block",marginBottom:20}}>Email<input type="email" value={email} onChange={e=>setEmail(e.target.value)} onKeyDown={e=>e.key==="Enter"&&handleRecover()} placeholder="seu@email.com" style={{marginTop:6}}/></label>
          <Btn onClick={handleRecover} disabled={loading} style={{width:"100%",padding:"12px",fontSize:14,borderRadius:10}}>{loading?"Aguarde...":"Enviar link de redefinição"}</Btn>
          <p style={{textAlign:"center",marginTop:16}}><button onClick={()=>{setMode("login");setErro("");setMsg("");}} style={{border:"none",background:"none",cursor:"pointer",color:D.text3,fontSize:12,textDecoration:"underline"}}>← Voltar para login</button></p>
        </>:<>
          <div style={{display:"flex",gap:4,marginBottom:"1.5rem",background:D.bg3,borderRadius:10,padding:4}}>
            {[["login","Entrar"],["register","Criar conta"]].map(([v,l])=><button key={v} onClick={()=>{setMode(v);setErro("");setMsg("");}} style={{flex:1,padding:"9px",borderRadius:8,border:"none",cursor:"pointer",fontSize:13,fontWeight:mode===v?700:400,background:mode===v?D.green:"transparent",color:mode===v?"#000":D.text3,transition:"all .2s"}}>{l}</button>)}
          </div>
          <label style={{fontSize:12,color:D.text3,display:"block",marginBottom:12}}>Email<input type="email" value={email} onChange={e=>setEmail(e.target.value)} onKeyDown={e=>e.key==="Enter"&&handle()} placeholder="seu@email.com" style={{marginTop:6}}/></label>
          <label style={{fontSize:12,color:D.text3,display:"block",marginBottom:mode==="login"?8:20}}>Senha<input type="password" value={pass} onChange={e=>setPass(e.target.value)} onKeyDown={e=>e.key==="Enter"&&handle()} placeholder="••••••••" style={{marginTop:6}}/></label>
          {mode==="login"&&<p style={{textAlign:"right",margin:"0 0 16px"}}><button onClick={()=>{setMode("reset-request");setErro("");setMsg("");}} style={{border:"none",background:"none",cursor:"pointer",color:D.text3,fontSize:11,textDecoration:"underline"}}>Esqueceu a senha?</button></p>}
          <Btn onClick={handle} disabled={loading} style={{width:"100%",padding:"12px",fontSize:14,borderRadius:10}}>{loading?"Aguarde...":(mode==="login"?"Entrar →":"Criar conta →")}</Btn>
        </>}
        <p style={{fontSize:11,color:D.text3,textAlign:"center",marginTop:16}}>🔒 Dados sincronizados em todos os dispositivos</p>
      </div>
    </div>
  </div>;
}

// ── Tela de nova senha (link de "esqueci a senha") ────────────────────────────
// Renderizada em vez de LoginScreen/dashboard quando a URL chega com
// #access_token=...&type=recovery (link do email do Supabase). `token` é uma
// sessão temporária, válida só pra essa troca — não é a sessão normal do app.
function ResetPasswordScreen({token,onDone,onCancel}){
  const [senha,setSenha]=useState("");const [confirmar,setConfirmar]=useState("");
  const [loading,setLoading]=useState(false);const [erro,setErro]=useState("");
  async function handle(){
    if(senha.length<6){setErro("A senha precisa ter pelo menos 6 caracteres.");return;}
    if(senha!==confirmar){setErro("As senhas não coincidem.");return;}
    setLoading(true);setErro("");
    try{
      await supa.updatePassword(token,senha);
      onDone("✅ Senha atualizada! Faça login com a senha nova.");
    }catch(e){
      setErro(e?.status===401||e?.status===403?"Link inválido ou expirado. Solicite um novo.":"Não foi possível atualizar a senha. Tente novamente.");
    }
    setLoading(false);
  }
  return <div style={{position:"relative",minHeight:"100vh",overflow:"hidden",background:`radial-gradient(ellipse at top,${D.bg2} 0%,${D.bg} 70%)`,display:"flex",alignItems:"center",justifyContent:"center",padding:"1rem"}}>
    <div style={{position:"relative",width:"min(100%,400px)",zIndex:1}}>
      <div style={{textAlign:"center",marginBottom:"2rem"}}>
        <div style={{marginBottom:12}}><img src="/logo.svg" alt="logo" style={{width:84,height:84,borderRadius:20,filter:`drop-shadow(0 0 24px ${D.green}77)`}}/></div>
        <h1 style={{fontSize:24,fontWeight:800,color:D.text,margin:0}}>Controle Financeiro</h1>
        <p style={{color:D.text3,fontSize:13,marginTop:4}}>Escolha sua nova senha</p>
      </div>
      <div style={{background:"rgba(255,255,255,.045)",backdropFilter:"blur(18px)",WebkitBackdropFilter:"blur(18px)",border:"1px solid rgba(255,255,255,.09)",boxShadow:"0 24px 64px rgba(0,0,0,.5)",borderRadius:20,padding:"2rem"}}>
        {erro&&<div style={{background:D.red+"22",border:`1px solid ${D.red}44`,borderRadius:8,padding:"10px 14px",marginBottom:12,fontSize:12,color:D.red}}>{erro}</div>}
        <label style={{fontSize:12,color:D.text3,display:"block",marginBottom:12}}>Nova senha<input type="password" value={senha} onChange={e=>setSenha(e.target.value)} onKeyDown={e=>e.key==="Enter"&&handle()} placeholder="••••••••" style={{marginTop:6}}/></label>
        <label style={{fontSize:12,color:D.text3,display:"block",marginBottom:20}}>Confirmar nova senha<input type="password" value={confirmar} onChange={e=>setConfirmar(e.target.value)} onKeyDown={e=>e.key==="Enter"&&handle()} placeholder="••••••••" style={{marginTop:6}}/></label>
        <Btn onClick={handle} disabled={loading} style={{width:"100%",padding:"12px",fontSize:14,borderRadius:10}}>{loading?"Aguarde...":"Salvar nova senha"}</Btn>
        <p style={{textAlign:"center",marginTop:16}}><button onClick={onCancel} style={{border:"none",background:"none",cursor:"pointer",color:D.text3,fontSize:12,textDecoration:"underline"}}>Cancelar</button></p>
      </div>
    </div>
  </div>;
}

// ── BancoCard ─────────────────────────────────────────────────────────────────
function BancoCard({b,data,setData,currency,extratoBanco,setExtratoBanco,onEdit}){
  const [exp,setExp]=useState(false);
  function sc(){const txs=data.transacoes.filter(t=>t.bancoId===b.id);return(b.saldoInicial||0)+txs.filter(t=>t.tipo==="receita").reduce((a,x)=>a+x.valor,0)-txs.filter(t=>t.tipo==="despesa").reduce((a,x)=>a+x.valor,0);}
  function si(){return soAtivos(data.investimentos).filter(i=>i.bancoId===b.id).reduce((a,i)=>a+valorMercado(i),0);}
  const sC=sc(),sI=si();
  return <Card>
    <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start"}}>
      <div><p style={{margin:"0 0 2px",fontSize:14,fontWeight:700,color:D.blue}}>🏦 {b.nome}</p><p style={{margin:0,fontSize:11,color:D.text3,textTransform:"capitalize"}}>{b.tipo}</p></div>
      <div style={{display:"flex",gap:4}}>
        <button onClick={()=>setExtratoBanco(extratoBanco===b.id?null:b.id)} style={{border:"none",background:"none",cursor:"pointer",fontSize:14}}>📄</button>
        <button onClick={()=>onEdit(b)} style={{border:"none",background:"none",cursor:"pointer",fontSize:14}}>✏️</button>
        <button onClick={()=>setData(d=>({...d,bancos:d.bancos.filter(x=>x.id!==b.id)}))} style={{border:"none",background:"none",cursor:"pointer",fontSize:14}}>🗑</button>
      </div>
    </div>
    <p style={{margin:"10px 0 0",fontSize:11,color:D.text3}}>Saldo conta</p>
    <p style={{margin:"0 0 8px",fontSize:22,fontWeight:700,color:sC>=0?D.green:D.red}}>{fmtM(sC,currency)}</p>
    <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",cursor:"pointer",padding:"6px 10px",background:D.bg3,borderRadius:8}} onClick={()=>setExp(e=>!e)}>
      <p style={{margin:0,fontSize:11,color:D.text3}}>Investimentos: <strong style={{color:D.blue}}>{fmtM(sI,currency)}</strong></p>
      <span style={{fontSize:10,color:D.text3}}>{exp?"▲":"▼"}</span>
    </div>
    {exp&&<div style={{marginTop:8,borderTop:`1px solid ${D.border}`,paddingTop:8}}>
      {soAtivos(data.investimentos).filter(i=>i.bancoId===b.id).length===0?<p style={{fontSize:11,color:D.text3}}>Nenhum investimento.</p>:soAtivos(data.investimentos).filter(i=>i.bancoId===b.id).map(i=><div key={i.id} style={{display:"flex",justifyContent:"space-between",fontSize:11,marginBottom:3}}><span style={{color:D.text2}}>{i.ticker||i.descricao||i.tipo}</span><span style={{fontWeight:600,color:D.blue}}>{fmtM(valorMercado(i),currency)}</span></div>)}
    </div>}
    {b.limite>0&&<p style={{margin:"4px 0 0",fontSize:11,color:D.text3}}>Limite: {fmtM(b.limite,currency)}</p>}
  </Card>;
}

// ── Previsão de saldo ─────────────────────────────────────────────────────────
// Toda a conta está em calc.mjs (preverSaldo/gastoMedio), com testes. Aba e
// resumo do Dashboard passam por aqui, para nunca mostrarem números diferentes.
// ── Orçamento por ciclo de pagamento ──
const DIAS_SEM=["Domingo","Segunda","Terça","Quarta","Quinta","Sexta","Sábado"];
const PERIODOS={mensal:"mês",semanal:"semana",quinzenal:"quinzena"},dm=d=>d.slice(8)+"/"+d.slice(5,7);
const diaSemDe=d=>new Date(d+"T00:00:00").getDay();
// Dia do pagamento sugerido: o da maior receita recorrente por semana/quinzena
function ancoraSugerida(recs){
  const r=(recs||[]).filter(x=>x.tipo==="receita"&&!x.pausada&&(x.frequencia==="semanal"||x.frequencia==="quinzenal")).sort((a,b)=>b.valor-a.valor)[0];
  if(!r)return null;
  if(r.inicio||r.ultimoLanc)return r.inicio||r.ultimoLanc;
  const h=hojeLocal();return addDias(h,-((diaSemDe(h)-(+r.diaSemana||0)+7)%7));
}
function CamposCiclo({form,setForm,ancora}){
  const h=hojeLocal(),p=form.periodo||"mensal",a=form.ancora||ancora;
  const ini=a?cicloDe("semanal",a,h).ini:null; // última vez em que esse dia da semana passou
  return <>
    <label style={{fontSize:12,color:D.text3,marginTop:8,display:"block"}}>Período<select value={p} onChange={e=>setForm(f=>({...f,periodo:e.target.value}))} style={{marginTop:4}}><option value="mensal">Mensal (dia 1 ao fim do mês)</option><option value="semanal">Semanal, do pagamento ao próximo</option><option value="quinzenal">Quinzenal, do pagamento ao próximo</option></select></label>
    {p!=="mensal"&&<label style={{fontSize:12,color:D.text3,marginTop:8,display:"block"}}>Dia do pagamento<select value={ini?diaSemDe(ini):""} onChange={e=>setForm(f=>({...f,ancora:addDias(h,-((diaSemDe(h)-(+e.target.value)+7)%7))}))} style={{marginTop:4}}><option value="" disabled>Selecione...</option>{DIAS_SEM.map((d,i)=><option key={i} value={i}>{d}</option>)}</select></label>}
    {p==="quinzenal"&&ini&&<label style={{fontSize:12,color:D.text3,marginTop:8,display:"block"}}>Último pagamento<select value={cicloDe("quinzenal",a,h).ini} onChange={e=>setForm(f=>({...f,ancora:e.target.value}))} style={{marginTop:4}}>{[ini,addDias(ini,-7)].map(d=><option key={d} value={d}>{dBRcurta(d)}</option>)}</select></label>}
    {p!=="mensal"&&<p style={{fontSize:11,color:D.text3,margin:"4px 0 0"}}>{ini?`Ciclo atual: ${dm(cicloDe(p,a,h).ini)} a ${dm(cicloDe(p,a,h).fim)}. `:""}O dia do pagamento vale para todos os orçamentos por semana ou quinzena.</p>}
  </>;
}
function dadosPrevisao(data,{profileId,projSal,dias}){
  const hojeStr=hojeLocal(),recs=data.recorrencias||[],salM=data.salario?salarioMensal(data.salario.valor,data.salario.freq):0;
  const temRecReceita=recs.some(r=>r.tipo==="receita"),incluirSal=salM>0&&(projSal[profileId]!=null?projSal[profileId]:!temRecReceita);
  const comGasto=!!(lsGet("prev_gasto")||{})[profileId]; // mesma escolha na aba e no resumo
  const gm=gastoMedio(data.transacoes,recs,hojeStr,data.gastoFora||[]),piso=Number.isFinite(data.pisoPrevisao)?data.pisoPrevisao:0;
  const entrada={bancos:data.bancos,transacoes:data.transacoes,recorrencias:recs,proventos:data.proventosAgendados||[],hojeStr,dias,piso,salarioMes:incluirSal?salM:0,gastoDia:comGasto&&gm?gm.dia:0},p=preverSaldo(entrada);
  return {p,entrada,piso,gm,comGasto,salM,incluirSal,temRecReceita,hojeStr};
}
const dBRcurta=d=>d.split("-").reverse().join("/");
function AvisoPiso({p,piso,currency}){
  return <p style={{fontSize:12,color:D.gold,margin:"0 0 6px",lineHeight:1.5}}>⚠️ Fica abaixo de {fmtM(piso,currency)} em {dBRcurta(p.abaixo[0].data)}. Menor saldo: <b>{fmtM(p.minimo.saldo,currency)}</b> em {dBRcurta(p.minimo.data)}.</p>;
}
function PrevisaoChart({diario,piso,currency,alto=130,cenario}){ // cenario = segunda linha (roxa)
  const [sel,setSel]=useState(null);
  const W=340,H=alto,pad=8,vals=[...diario,...(cenario||[])].map(d=>d.saldo),max=Math.max(...vals,piso,0),min=Math.min(...vals,piso,0),r=(max-min)||1,n=diario.length-1||1;
  const X=i=>pad+i/n*(W-pad*2),Y=v=>H-pad-(v-min)/r*(H-pad*2);
  const traco=l=>l.map((p,i)=>i?`H${X(i).toFixed(1)}V${Y(p.saldo).toFixed(1)}`:`M${X(0)} ${Y(p.saldo).toFixed(1)}`).join("");
  const mover=e=>{const b=e.currentTarget.getBoundingClientRect();setSel(Math.max(0,Math.min(n,Math.round(((e.clientX-b.left)/b.width*W-pad)/(W-pad*2)*n))));};
  const s=diario[sel!=null&&sel<=n?sel:0];
  return <div>
    <p style={{margin:"0 0 2px",fontSize:12,color:D.text2}}>{sel?dBRcurta(s.data):"Hoje"}: <b style={{color:s.saldo>=piso?D.green:D.red}}>{fmtM(s.saldo,currency)}</b>{cenario&&sel>0&&<> · no cenário <b style={{color:D.purple}}>{fmtM(cenario[sel].saldo,currency)}</b></>}<span style={{color:D.text3}}>{sel?"":" · toque no gráfico para ver o dia"}</span></p>
    <div style={{position:"relative"}}><svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label="Saldo previsto dia a dia" onPointerDown={mover} onPointerMove={mover} style={{width:"100%",height:H,display:"block",touchAction:"pan-y",cursor:"crosshair"}}>
      <line x1={pad} x2={W-pad} y1={Y(piso)} y2={Y(piso)} stroke={D.gold} strokeWidth="1" strokeDasharray="4 4" vectorEffect="non-scaling-stroke"/>
      <path vectorEffect="non-scaling-stroke" d={traco(diario)} fill="none" stroke={D.green} strokeWidth="2" strokeLinejoin="round" opacity={cenario?.6:1}/>
      {cenario&&<path vectorEffect="non-scaling-stroke" d={traco(cenario)} fill="none" stroke={D.purple} strokeWidth="2.5" strokeLinejoin="round"/>}
      {sel!=null&&<line x1={X(sel)} x2={X(sel)} y1={pad} y2={H-pad} stroke={D.text3} strokeWidth="1" vectorEffect="non-scaling-stroke"/>}
    </svg>{sel!=null&&<span style={{position:"absolute",left:`${X(sel)/W*100}%`,top:Y(s.saldo),width:9,height:9,borderRadius:9,transform:"translate(-50%,-50%)",background:s.saldo>=piso?D.green:D.red,pointerEvents:"none"}}/>}</div>
    <div style={{display:"flex",justifyContent:"space-between",fontSize:11,color:D.text3}}><span>hoje</span><span style={{color:D.gold}}>- - {piso===0?"zero":`piso ${fmtM(piso,currency)}`}</span><span>{dBRcurta(diario[n].data)}</span></div>
  </div>;
}
// ── Cenários "e se": só na memória desta tela, nada vai para o perfil ──
const FREQ_CEN={unica:"uma vez",semanal:"por semana",quinzenal:"a cada 2 semanas",mensal:"por mês"};
function CenarioCard({entrada,gm,piso,meses,currency}){
  const [aj,setAj]=useState([]);const [f,setF]=useState(null);const poe=x=>setF(a=>({...a,...x}));
  const amanha=addDias(entrada.hojeStr,1),recs=(entrada.recorrencias||[]).filter(r=>!r.pausada&&r.valor>0),lb={fontSize:12,color:D.text3,display:"block"};
  const r=useMemo(()=>aj.length?compararCenario({...entrada,dias:365},aj,gm):null,[aj,JSON.stringify([entrada.gastoDia,entrada.salarioMes,entrada.hojeStr,piso]),entrada.transacoes,entrada.recorrencias,entrada.bancos,entrada.proventos.length]);
  const dias=HORIZONTES.find(h=>h[0]===meses)[1],m=v=>fmtM(v,currency),sinal=v=>(v>=0?"+":"−")+m(Math.abs(v));
  const abre=tipo=>setF({tipo,desde:amanha,frequencia:tipo==="novo"?"mensal":"semanal",natureza:"despesa",valor:"",corte:"20",nome:"",recorrenciaId:"",categoria:""});
  const texto=a=>{const d=a.desde>amanha?` a partir de ${dBRcurta(a.desde)}`:"";
    if(a.tipo==="guardar")return `Guardar ${m(a.valor)} ${FREQ_CEN[a.frequencia]}${d}`;
    if(a.tipo==="categoria")return `Gastar ${a.corte}% menos em ${a.categoria}`;
    if(a.tipo==="recorrente"){const x=recs.find(y=>y.id===a.recorrenciaId);return `${x?.descricao||"Recorrente"}: ${a.valor>0?`de ${m(x?.valor||0)} para ${m(a.valor)}`:"cancelar"}${d}`;}
    return `${a.natureza==="receita"?"Entrada":"Gasto"}${a.nome?` “${a.nome}”`:""}: ${m(a.valor)} ${a.frequencia==="unica"?`em ${dBRcurta(a.desde>amanha?a.desde:amanha)}`:FREQ_CEN[a.frequencia]+d}`;};
  const val=parseFloat(f?.valor),pode=f&&(f.tipo==="categoria"?f.categoria&&+f.corte>0&&+f.corte<=100:f.tipo==="recorrente"?f.recorrenciaId&&val>=0:val>0);
  const incluir=()=>{const a=f.tipo==="categoria"?{tipo:f.tipo,categoria:f.categoria,corte:+f.corte}:{...f,valor:val,desde:f.desde||amanha,nome:f.nome.trim()};
    // um ajuste por recorrente/categoria: o novo troca o anterior
    setAj(l=>[...l.filter(x=>!(x.tipo===a.tipo&&((a.tipo==="recorrente"&&x.recorrenciaId===a.recorrenciaId)||(a.tipo==="categoria"&&x.categoria===a.categoria)))),a]);setF(null);};
  const cai=r?.cen.abaixo[0],caiBase=r?.base.abaixo[0],op=(v,l)=><option key={v} value={v}>{l}</option>;
  return <Card>
    <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:8}}><p style={{margin:0,fontSize:14,fontWeight:700,color:D.text}}>🧪 E se…?</p>{aj.length>0&&<button onClick={()=>setAj([])} style={{border:"none",background:"none",color:D.text3,cursor:"pointer",fontSize:12,textDecoration:"underline"}}>Limpar</button>}</div>
    <p style={{fontSize:12,color:D.text3,margin:"4px 0 10px",lineHeight:1.5}}>Simulação. Não lança nada e some quando você sai desta aba.</p>
    {aj.map((a,i)=><div key={i} style={{display:"flex",alignItems:"center",gap:8,background:D.bg3,borderRadius:8,padding:"6px 6px 6px 10px",marginBottom:6}}><span style={{flex:1,minWidth:0,fontSize:13,color:D.text,overflowWrap:"anywhere"}}>{texto(a)}</span><button aria-label={"Tirar: "+texto(a)} onClick={()=>setAj(l=>l.filter((_,k)=>k!==i))} style={{border:"none",background:"none",color:D.text3,cursor:"pointer",fontSize:15,padding:6}}>✕</button></div>)}
    {!f&&<div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(130px,1fr))",gap:8}}>
      <Btn sm outline onClick={()=>abre("guardar")}>Guardar dinheiro</Btn>
      <Btn sm outline onClick={()=>abre("novo")}>Novo gasto ou renda</Btn>
      {recs.length>0&&<Btn sm outline onClick={()=>abre("recorrente")}>Mudar recorrente</Btn>}
      {gm&&gm.porCategoria.length>0&&<Btn sm outline onClick={()=>abre("categoria")}>Cortar categoria</Btn>}
    </div>}
    {f&&<div style={{display:"flex",flexDirection:"column",gap:8,background:D.bg3,border:`1px solid ${D.border2}`,borderRadius:8,padding:10}}>
      {f.tipo==="novo"&&<label style={lb}>O que é<select value={f.natureza} onChange={e=>poe({natureza:e.target.value})} style={{marginTop:4}}>{op("despesa","Gasto")}{op("receita","Renda")}</select></label>}
      {f.tipo==="novo"&&<label style={lb}>Nome (opcional)<input value={f.nome} onChange={e=>poe({nome:e.target.value})} placeholder="ex: viagem" style={{marginTop:4}}/></label>}
      {f.tipo==="recorrente"&&<label style={lb}>Qual recorrente<select value={f.recorrenciaId} onChange={e=>poe({recorrenciaId:e.target.value,valor:String(recs.find(x=>x.id===e.target.value)?.valor??"")})} style={{marginTop:4}}><option value="" disabled>Selecione...</option>{recs.map(x=>op(x.id,`${x.descricao} (${x.tipo==="receita"?"+":"−"}${m(x.valor)} ${FREQ_CEN[x.frequencia||"mensal"]})`))}</select></label>}
      {f.tipo==="categoria"&&<label style={lb}>Categoria<select value={f.categoria} onChange={e=>poe({categoria:e.target.value})} style={{marginTop:4}}><option value="" disabled>Selecione...</option>{gm.porCategoria.map(c=>op(c.categoria,`${c.categoria} (média ${m(c.mes)}/mês)`))}</select></label>}
      {f.tipo==="categoria"?<label style={lb}>Gastar quantos % a menos<input type="number" inputMode="decimal" min="1" max="100" value={f.corte} onChange={e=>poe({corte:e.target.value})} style={{marginTop:4}}/></label>
        :<label style={lb}>{f.tipo==="recorrente"?"Novo valor":"Valor"} ({currency})<input type="number" inputMode="decimal" value={f.valor} onChange={e=>poe({valor:e.target.value})} style={{marginTop:4}}/>{f.tipo==="recorrente"&&<span style={{fontSize:11}}>Use 0 para simular o cancelamento.</span>}</label>}
      {(f.tipo==="guardar"||f.tipo==="novo")&&<label style={lb}>Com que frequência<select value={f.frequencia} onChange={e=>poe({frequencia:e.target.value})} style={{marginTop:4}}>{Object.entries(FREQ_CEN).map(([k,v])=>op(k,v[0].toUpperCase()+v.slice(1)))}</select></label>}
      {f.tipo!=="categoria"&&<label style={lb}>{f.frequencia==="unica"&&f.tipo!=="recorrente"?"Em que dia":"A partir de"}<input type="date" min={amanha} value={f.desde} onChange={e=>poe({desde:e.target.value})} style={{marginTop:4}}/></label>}
      <div style={{display:"flex",gap:8,justifyContent:"flex-end"}}><Btn sm outline color={D.text3} onClick={()=>setF(null)}>Cancelar</Btn><Btn sm disabled={!pode} onClick={incluir}>Simular</Btn></div>
    </div>}
    {r&&<div style={{marginTop:14}}>
      <p style={{fontSize:13,lineHeight:1.5,margin:"0 0 10px",color:cai?D.gold:D.green}}>{cai?<>⚠️ Neste cenário o saldo fica abaixo de {m(piso)} em <b>{dBRcurta(cai.data)}</b>{caiBase?caiBase.data===cai.data?", no mesmo dia que sem ele":`; sem ele, em ${dBRcurta(caiBase.data)}`:". Sem ele, não ficaria em 12 meses"}.</>:<>✓ Neste cenário o saldo não fica abaixo de {m(piso)} em 12 meses{caiBase?`. Sem ele, ficaria em ${dBRcurta(caiBase.data)}`:""}.</>}</p>
      <PrevisaoChart key={meses} diario={r.base.diario.slice(0,dias+1)} cenario={r.cen.diario.slice(0,dias+1)} piso={piso} currency={currency} alto={160}/>
      <p style={{fontSize:11,margin:"6px 0 10px",color:D.text2}}><span style={{color:D.green}}>━</span> como está <span style={{color:D.purple,marginLeft:10}}>━</span> cenário</p>
      <table style={{width:"100%",borderCollapse:"collapse",fontSize:12}}><thead><tr>{["Em","Como está","Cenário","Diferença"].map((h,i)=><th key={h} style={{textAlign:i?"right":"left",fontWeight:400,color:D.text3,fontSize:11,padding:i?"4px 0 4px 4px":"4px 0"}}>{h}</th>)}</tr></thead>
        <tbody>{r.marcos.map((x,i)=><tr key={x.dias} style={{borderTop:`1px solid ${D.border}`}}><td style={{padding:"7px 0",color:D.text2,whiteSpace:"nowrap"}}>{HORIZONTES[i][0]} meses</td>{[[x.antes,x.antes>=piso?D.text:D.red,m(x.antes)],[x.depois,x.depois>=piso?D.text:D.red,m(x.depois)],[x.dif,x.dif>=0?D.green:D.red,sinal(x.dif)]].map(([,c,t],k)=><td key={k} style={{textAlign:"right",padding:"7px 0 7px 4px",color:c,fontWeight:k===2?700:400}}>{t}</td>)}</tr>)}</tbody></table>
      {r.guardado>0&&(()=>{const neg=r.cen.diario.find(d=>d.saldo<0);return <p style={{fontSize:12,color:neg?D.gold:D.text2,margin:"8px 0 0",lineHeight:1.5}}>{neg?<>Guardar isso não cabe por 12 meses: as contas ficam negativas em {dBRcurta(neg.data)}.</>:<>Em 12 meses você teria guardado <b>{m(r.guardado)}</b>. Esse dinheiro sai das contas, mas continua seu.</>}</p>;})()}
      {r.usaGasto&&!entrada.gastoDia&&<p style={{fontSize:12,color:D.gold,margin:"8px 0 0",lineHeight:1.5}}>Para cortar uma categoria, liguei aqui o gasto do dia a dia nas duas linhas. Por isso “como está” sai menor que a previsão de cima.</p>}
      <p style={{fontSize:11,color:D.text3,margin:"8px 0 0"}}>Depois de 3 meses é estimativa.</p>
    </div>}
  </Card>;
}
const HORIZONTES=[[3,90],[6,180],[12,365]]; // 3 meses = os 90 dias do resumo no Dashboard
const ORIGEM_PREV={recorrente:"🔄 recorrente",fatura:"💳 fatura",provento:"📈 provento",lancado:"📌 já lançado"};
// ── Patrimônio no futuro ──
const arred=v=>Math.round(v/100)*100; // centena: centavo daqui a 10 anos é falsa precisão
function PatrimonioChart({hist,pontos,moeda}){
  const [sel,setSel]=useState(null);
  const W=340,H=170,pad=8,x0=hist.length?hist[0].mes:0,n=pontos.length-1,vals=[...hist.map(h=>h.v),...pontos.flatMap(p=>[p.fraco,p.bom])],max=Math.max(...vals,0),min=Math.min(...vals,0),r=(max-min)||1;
  const X=m=>pad+(m-x0)/((n-x0)||1)*(W-pad*2),Y=v=>H-pad-(v-min)/r*(H-pad*2),pt=(m,v)=>`${X(m).toFixed(1)} ${Y(v).toFixed(1)}`;
  const mover=e=>{const b=e.currentTarget.getBoundingClientRect(),m=Math.round(((e.clientX-b.left)/b.width*W-pad)/(W-pad*2)*(n-x0)+x0);setSel(Math.max(0,Math.min(n,m)));};
  const s=sel!=null&&sel<=n?pontos[sel]:null,quando=m=>m===0?"Hoje":m<12?`Em ${m} ${m>1?"meses":"mês"}`:`Em ${Math.floor(m/12)} ano${m>=24?"s":""}${m%12?` e ${m%12} ${m%12>1?"meses":"mês"}`:""}`;
  return <div>
    <p style={{margin:"0 0 2px",fontSize:12,color:D.text2,minHeight:18}}>{s?<>{quando(s.mes)}: <b style={{color:D.green}}>{moeda(s.medio)}</b>{s.mes>0&&<span style={{color:D.text3}}> (de {moeda(s.fraco)} a {moeda(s.bom)})</span>}</>:<span style={{color:D.text3}}>Toque no gráfico para ver cada mês</span>}</p>
    <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label="Patrimônio projetado" onPointerDown={mover} onPointerMove={mover} style={{width:"100%",height:H,display:"block",touchAction:"pan-y",cursor:"crosshair"}}>
      <path d={"M"+pontos.map(p=>pt(p.mes,p.bom)).join("L")+"L"+[...pontos].reverse().map(p=>pt(p.mes,p.fraco)).join("L")+"Z"} fill={D.green} opacity=".16"/>
      {hist.length>0&&<path vectorEffect="non-scaling-stroke" d={"M"+[...hist.map(h=>pt(h.mes,h.v)),pt(0,pontos[0].medio)].join("L")} fill="none" stroke={D.green} strokeWidth="2" strokeLinejoin="round"/>}
      <path vectorEffect="non-scaling-stroke" d={"M"+pontos.map(p=>pt(p.mes,p.medio)).join("L")} fill="none" stroke={D.green} strokeWidth="2" strokeDasharray="6 4"/>
      {hist.length>0&&<line x1={X(0)} x2={X(0)} y1={pad} y2={H-pad} stroke={D.border2} strokeWidth="1" vectorEffect="non-scaling-stroke"/>}
      {s&&<line x1={X(s.mes)} x2={X(s.mes)} y1={pad} y2={H-pad} stroke={D.text3} strokeWidth="1" vectorEffect="non-scaling-stroke"/>}
    </svg>
    <div style={{display:"flex",justifyContent:"space-between",fontSize:11,color:D.text3}}><span>{hist.length?`${-x0} ${x0<-1?"meses":"mês"} atrás`:"hoje"}</span><span>- - médio · faixa: fraco a bom</span><span>{n/12} ano{n>12?"s":""}</span></div>
  </div>;
}
const baseProj=d=>({contas:(d.bancos||[]).reduce((a,b)=>a+saldoBancoCalc(b,d.transacoes||[]),0),investido:soAtivos(d.investimentos).reduce((a,b)=>a+valorMercado(b),0)});
const cfgProj=d=>({min:0,max:0,poupanca:0,taxa:3,...(d.projecao||{})});
function PatrimonioCard({data,setData,allData,cambio,currency,profileId,projSal}){
  const [anos,setAnos]=useState(5);const [juntos,setJuntos]=useState(false);
  const salvo=data.projecao,cfg=cfgProj(data),txt=v=>v?String(v):"";
  const [f,setF]=useState(()=>({min:txt(cfg.min||data.aporteMensal),max:txt(cfg.max||data.aporteMensal),poupanca:txt(cfg.poupanca),taxa:String(cfg.taxa)}));
  const salvar=()=>{const n=(v,z=0)=>{const x=parseFloat(String(v).replace(",","."));return Number.isFinite(x)?x:z;};
    const min=Math.max(0,n(f.min)),max=Math.max(0,n(f.max)),novo={min:min||max,max:max||min,poupanca:Math.max(0,n(f.poupanca)),taxa:Math.max(-10,Math.min(20,n(f.taxa,3)))};
    if(JSON.stringify(novo)!==JSON.stringify(salvo||null)&&(salvo||novo.min||novo.poupanca))setData(d=>({...d,projecao:novo}));};
  const m=v=>fmtM(arred(v),currency).replace(/,00$/,""),perfil=pid=>({...EMPTY,...(pid===profileId?data:allData[pid]||{})});
  const calc=useMemo(()=>{
    const pids=juntos?PROFILES.map(p=>p.id):[profileId],um=pid=>{const d=perfil(pid);return {pontos:projetarPatrimonio({...baseProj(d),...cfgProj(d),bens:d.bens||[]}),fator:pid===profileId?1:converteMoeda(1,pid,{br:"BRL",au:"AUD",us:"USD"}[profileId],cambio)};};
    if(juntos&&!cambio)return null;
    const lista=pids.map(um),pontos=somarProjecoes(lista);
    if(!juntos)return {pontos};
    let sobra=0,plano=0,semGasto=false;
    pids.forEach((pid,i)=>{const d=perfil(pid),c=cfgProj(d),pv=dadosPrevisao(d,{profileId:pid,projSal,dias:1});if(!pv.gm&&(d.recorrencias||[]).length)semGasto=true;sobra+=sobraMensal(pv.entrada,pv.gm)*lista[i].fator;plano+=((c.min+c.max)/2+c.poupanca)*lista[i].fator;});
    return {pontos,sobra,plano,semGasto,semCfg:PROFILES.filter(p=>!perfil(p.id).projecao).map(p=>p.label)};
  },[data,allData,cambio,juntos,profileId,projSal]);
  const pontos=calc?.pontos,fim=pontos?.[anos*12],pronto=salvo||juntos,mesHoje=hojeLocal().slice(0,7),idx=k=>{const [a,b]=k.split("-").map(Number);return a*12+b;};
  const hist=juntos?[]:(data.historico||[]).filter(h=>h.mes<mesHoje&&Number.isFinite(h.patrimonio)&&idx(h.mes)>=idx(mesHoje)-anos*12).map(h=>{const b=bensEm(data.bens,h.mes+"-31");return b==null?null:{mes:idx(h.mes)-idx(mesHoje),v:h.patrimonio-(Number.isFinite(h.super)?h.super:0)+b};}).filter(Boolean).sort((a,b)=>a.mes-b.mes);
  const campo=(k,l,ph)=><label style={{fontSize:12,color:D.text3,display:"block",minWidth:0}}>{l}<input type="number" inputMode="decimal" value={f[k]} placeholder={ph} onChange={e=>setF(x=>({...x,[k]:e.target.value}))} onBlur={salvar} style={{marginTop:4}}/></label>;
  const bt=(on,l,fn)=><button key={l} aria-pressed={on} onClick={fn} style={{padding:"6px 10px",borderRadius:16,fontSize:12,cursor:"pointer",border:`1px solid ${on?D.green:D.border2}`,background:on?D.green+"22":"transparent",color:on?D.green:D.text2,fontWeight:on?700:400}}>{l}</button>;
  const preso=totalSuper(data.supers);
  return <Card>
    <p style={{margin:0,fontSize:14,fontWeight:700,color:D.text}}>🌱 Patrimônio no futuro</p>
    <p style={{fontSize:12,color:D.text3,margin:"4px 0 10px",lineHeight:1.5}}>Simulação em dinheiro de hoje, já sem a inflação. Não é promessa de rendimento.</p>
    <div role="group" aria-label="Países" style={{display:"flex",gap:6,marginBottom:10}}>{bt(!juntos,PROFILES.find(p=>p.id===profileId).label,()=>setJuntos(false))}{bt(juntos,"3 países juntos",()=>setJuntos(true))}</div>
    {!juntos&&<><p style={{fontSize:12,color:D.text2,margin:"0 0 6px"}}>Quanto você investe por mês ({currency})</p>
      <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:8,alignItems:"end"}}>{campo("min","Mês fraco","0")}{campo("max","Mês bom","0")}{campo("poupanca","Mais na poupança","0")}{campo("taxa","Rende acima da inflação (% ao ano)","3")}</div></>}
    {!pronto&&<p style={{fontSize:13,color:D.text2,margin:"12px 0 0"}}>Preencha quanto você investe para ver a projeção.</p>}
    {juntos&&!calc&&<p style={{fontSize:13,color:D.gold,margin:0}}>Sem o câmbio de hoje não dá para somar os países. Tente de novo com internet.</p>}
    {pronto&&calc&&<div style={{marginTop:juntos?0:14}}>
      <div role="group" aria-label="Prazo" style={{display:"flex",gap:6,marginBottom:8}}>{[1,5,10].map(a=>bt(anos===a,`${a} ano${a>1?"s":""}`,()=>setAnos(a)))}</div>
      <PatrimonioChart key={anos+"|"+juntos} hist={hist} pontos={pontos.slice(0,anos*12+1)} moeda={m}/>
      <table style={{width:"100%",borderCollapse:"collapse",fontSize:12,marginTop:10}}><thead><tr>{["Em","Fraco","Médio","Bom"].map((h,i)=><th key={h} style={{textAlign:i?"right":"left",fontWeight:400,color:D.text3,fontSize:11,padding:"4px 0"}}>{h}</th>)}</tr></thead>
        <tbody>{[0,1,5,10].map(a=>{const p=pontos[a*12];return <tr key={a} style={{borderTop:`1px solid ${D.border}`}}><td style={{padding:"7px 0",color:D.text2,whiteSpace:"nowrap"}}>{a?`${a} ano${a>1?"s":""}`:"Hoje"}</td>{[p.fraco,p.medio,p.bom].map((v,k)=><td key={k} style={{textAlign:"right",padding:"7px 0 7px 4px",color:k===1?D.green:D.text,fontWeight:k===1?700:400}}>{m(v)}</td>)}</tr>;})}</tbody></table>
      <p style={{fontSize:12,color:D.text2,margin:"10px 0 0",lineHeight:1.6}}>No médio, em {anos} ano{anos>1?"s":""}: <b>{m(fim.contas)}</b> nas contas e <b>{m(fim.investido)}</b> investidos{fim.bens||pontos[0].bens?<>, mais <b>{m(fim.bens)}</b> em bens menos dívidas (hoje: {m(pontos[0].bens)})</>:""}. Do dinheiro que cresce, <b>{m(fim.aportado)}</b> sai do seu bolso e <b>{m(fim.rendeu)}</b> vem de rendimento.</p>
      {juntos&&calc.plano>0&&<p style={{fontSize:12,color:calc.sobra>=calc.plano?D.green:D.gold,margin:"8px 0 0",lineHeight:1.6}}>{calc.sobra>=calc.plano?"✓":"⚠️"} O plano pede <b>{m(calc.plano)}</b> por mês, e pela sua previsão {calc.sobra>=0?<>sobram <b>{m(calc.sobra)}</b></>:<>faltam <b>{m(-calc.sobra)}</b></>}.{calc.sobra<calc.plano?" Do jeito que está cadastrado, o plano não cabe.":""} Renda que não está em Recorrentes, como hora extra, não entra nesta conta.{calc.semGasto?" Falta descontar o gasto do dia a dia: ainda não há mês fechado para calcular a média.":""}</p>}
      {juntos&&calc.semCfg.length>0&&<p style={{fontSize:12,color:D.gold,margin:"8px 0 0"}}>{calc.semCfg.join(" e ")}: sem aporte preenchido, conta só o que já existe lá.</p>}
      <p style={{fontSize:11,color:D.text3,margin:"8px 0 0",lineHeight:1.5}}>Fraco usa o mês fraco e rende {FAIXA_TAXA} pontos a menos por ano; bom usa o mês bom e rende {FAIXA_TAXA} a mais. A poupança entra sem ganho acima da inflação{juntos?", e o câmbio fica no de hoje":""}.{!juntos&&preso>0?` Fora da conta: ${m(preso)} em super e redundancy.`:juntos?" Super e redundancy ficam de fora.":""}</p>
    </div>}
  </Card>;
}
function PrevisaoTab({data,setData,currency,profileId,projSal,setProjSal,allData,cambio}){
  const [meses,setMeses]=useState(3);const [mais,setMais]=useState(false);const [verCat,setVerCat]=useState(false);
  const [gastoOn,setGastoOn]=useState(()=>!!(lsGet("prev_gasto")||{})[profileId]);
  const dias=HORIZONTES.find(h=>h[0]===meses)[1];
  const {p,entrada,piso,gm,salM,incluirSal,temRecReceita,hojeStr}=dadosPrevisao(data,{profileId,projSal,dias});
  const [pisoTxt,setPisoTxt]=useState(piso?String(piso):"");
  const salvaPiso=()=>{const v=parseFloat(pisoTxt),novo=Number.isFinite(v)?v:0;if(novo!==piso)setData(d=>({...d,pisoPrevisao:novo}));};
  const lista=mais?p.eventos:p.eventos.slice(0,12),chk={margin:0,flexShrink:0,width:18,height:18,padding:0},lb={fontSize:12,color:D.text2,display:"flex",alignItems:"center",gap:8,cursor:"pointer",marginTop:10};
  return <div style={{display:"flex",flexDirection:"column",gap:"1rem"}}>
    <Card>
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:8,flexWrap:"wrap",marginBottom:10}}>
        <p style={{margin:0,fontSize:15,fontWeight:700,color:D.text}}>🔮 Previsão de saldo</p>
        <div role="group" aria-label="Período" style={{display:"flex",gap:6}}>{HORIZONTES.map(([m])=><button key={m} aria-pressed={meses===m} onClick={()=>{setMeses(m);setMais(false);}} style={{padding:"6px 10px",borderRadius:16,fontSize:12,cursor:"pointer",border:`1px solid ${meses===m?D.green:D.border2}`,background:meses===m?D.green+"22":"transparent",color:meses===m?D.green:D.text2,fontWeight:meses===m?700:400}}>{m} meses</button>)}</div>
      </div>
      <div style={{display:"grid",gridTemplateColumns:"repeat(3,minmax(0,1fr))",gap:8,marginBottom:10}}>
        {[["Hoje nas contas",p.saldoHoje],[`Em ${meses} meses`,p.fim],["Menor saldo",p.minimo.saldo]].map(([l,v],i)=><div key={l} style={{background:D.bg3,borderRadius:8,padding:"8px 10px",minWidth:0}}><p style={{margin:0,fontSize:11,color:D.text3}}>{l}</p><p style={{margin:0,fontSize:14,fontWeight:700,color:i===0?D.text:v>=piso?D.green:D.red,overflowWrap:"anywhere"}}>{fmtM(v,currency)}</p></div>)}
      </div>
      {p.abaixo.length>0&&<AvisoPiso p={p} piso={piso} currency={currency}/>}
      <PrevisaoChart key={meses} diario={p.diario} piso={piso} currency={currency} alto={170}/>
      {meses>3&&<p style={{fontSize:11,color:D.text3,margin:"8px 0 0"}}>Depois de 3 meses é estimativa: supõe que nada muda nas suas contas.</p>}
      <label style={{fontSize:12,color:D.text2,display:"block",marginTop:12}}>Avisar quando ficar abaixo de ({currency})<input type="number" inputMode="decimal" value={pisoTxt} placeholder="0" onChange={e=>setPisoTxt(e.target.value)} onBlur={salvaPiso} style={{marginTop:4}}/></label>
      {gm&&<label style={lb}><input type="checkbox" style={chk} checked={gastoOn} onChange={e=>{lsSet("prev_gasto",{...(lsGet("prev_gasto")||{}),[profileId]:e.target.checked});setGastoOn(e.target.checked);}}/><span>Incluir gasto do dia a dia: {fmtM(gm.mes,currency)}/mês</span></label>}
      {gm&&<div style={{margin:"4px 0 0 26px"}}>
        <p style={{fontSize:11,color:gastoOn?D.text3:D.gold,margin:0,lineHeight:1.5}}>{gastoOn?"":"Sem isso, a previsão fica otimista. "}Média de {gm.meses>1?`${gm.meses} meses fechados`:"1 mês fechado"}, sem recorrentes e parcelas.</p>
        <button aria-expanded={verCat} onClick={()=>setVerCat(v=>!v)} style={{border:"none",background:"none",cursor:"pointer",color:D.green,fontSize:12,padding:"6px 0"}}>{verCat?"▲ fechar categorias":`▼ escolher categorias (${gm.porCategoria.length} de ${gm.todas.length})`}</button>
        {verCat&&<div style={{background:D.bg3,borderRadius:8,padding:"8px 10px"}}>
          <p style={{fontSize:11,color:D.text3,margin:"0 0 4px",lineHeight:1.5}}>Desmarque o que não se repete todo mês, como a compra de um bem ou uma taxa única. Vale na previsão, no “E se” e no patrimônio.</p>
          {gm.todas.map(c=>{const pontual=gm.meses>1&&c.em.length===1;return <label key={c.categoria} style={{...lb,marginTop:0,padding:"6px 0",borderTop:`1px solid ${D.border}`}}><input type="checkbox" style={chk} checked={!c.fora} onChange={()=>setData(d=>{const f=d.gastoFora||[];return {...d,gastoFora:f.includes(c.categoria)?f.filter(x=>x!==c.categoria):[...f,c.categoria]};})}/><span style={{flex:1,minWidth:0,overflowWrap:"anywhere",color:c.fora?D.text3:D.text}}>{c.categoria}{pontual&&<span style={{display:"block",fontSize:11,color:D.gold}}>só em {MESES[+c.em[0].slice(5)-1].toLowerCase()}: pode ser gasto único</span>}</span><span style={{flexShrink:0,color:c.fora?D.text3:D.text,textDecoration:c.fora?"line-through":"none"}}>{fmtM(c.mes,currency)}/mês</span></label>;})}
        </div>}
      </div>}
      {salM>0&&<label style={lb}><input type="checkbox" style={chk} checked={incluirSal} onChange={e=>{const nv={...projSal,[profileId]:e.target.checked};setProjSal(nv);lsSet("proj_sal",nv);}}/><span>Incluir o salário configurado: {fmtM(salM,currency)}/mês, dividido por dia</span></label>}
      {incluirSal&&temRecReceita&&<p style={{fontSize:11,color:D.gold,margin:"4px 0 0 26px"}}>Você também tem receita recorrente. Confira se não é o mesmo salário contado duas vezes.</p>}
      {!incluirSal&&!temRecReceita&&<p style={{fontSize:12,color:D.gold,margin:"10px 0 0"}}>Nenhuma renda entra nesta previsão. Cadastre seu pagamento como recorrente de receita.</p>}
      {p.avisos.cartoesSemData.length>0&&<p style={{fontSize:12,color:D.gold,margin:"10px 0 0"}}>{p.avisos.cartoesSemData.join(", ")}: sem dia de fechamento ou vencimento, então a dívida toda sai amanhã. Preencha em Bancos.</p>}
      {p.avisos.quinzenalSemData.length>0&&<p style={{fontSize:12,color:D.gold,margin:"10px 0 0"}}>{p.avisos.quinzenalSemData.join(", ")}: quinzenal sem data de início, pode estar na semana errada. Preencha a primeira parcela em Recorrentes.</p>}
    </Card>
    <CenarioCard entrada={entrada} gm={gm} piso={piso} meses={meses} currency={currency}/>
    <PatrimonioCard data={data} setData={setData} allData={allData} cambio={cambio} currency={currency} profileId={profileId} projSal={projSal}/>
    <Card>
      <p style={{margin:"0 0 6px",fontSize:14,fontWeight:700,color:D.text}}>O que entra e sai</p>
      {p.eventos.length===0&&<p style={{fontSize:13,color:D.text3,margin:0}}>Nada previsto. Cadastre recorrentes em Lançamentos para a previsão funcionar.</p>}
      {lista.map((e,i)=>{const novo=i===0||lista[i-1].data!==e.data,ultimo=i===lista.length-1||lista[i+1].data!==e.data;return <div key={i}>
        {novo&&<p style={{margin:"10px 0 2px",fontSize:12,fontWeight:700,color:D.text2}}>{e.data===addDias(hojeStr,1)?"Amanhã":dBRcurta(e.data)}</p>}
        <div style={{display:"flex",justifyContent:"space-between",gap:10,padding:"5px 0"}}>
          <div style={{minWidth:0}}><p style={{margin:0,fontSize:13,color:D.text,overflowWrap:"anywhere"}}>{e.descricao}</p><p style={{margin:0,fontSize:11,color:e.vencida?D.gold:D.text3}}>{ORIGEM_PREV[e.origem]}{e.vencida?` · venceu em ${dBRcurta(e.vencida)}, ainda não lançada`:""}</p></div>
          <span style={{fontSize:13,fontWeight:700,flexShrink:0,color:e.tipo==="receita"?D.green:D.red}}>{e.tipo==="receita"?"+":"−"}{fmtM(e.valor,currency)}</span>
        </div>
        {ultimo&&<p style={{margin:0,paddingBottom:6,fontSize:11,textAlign:"right",borderBottom:`1px solid ${D.border}`,color:e.saldo>=piso?D.text3:D.red}}>saldo no fim do dia {fmtM(e.saldo,currency)}</p>}
      </div>;})}
      {p.eventos.length>12&&<button onClick={()=>setMais(v=>!v)} style={{border:"none",background:"none",cursor:"pointer",color:D.green,fontSize:13,padding:"10px 0 0"}}>{mais?"▲ mostrar menos":`▼ ver todos (${p.eventos.length})`}</button>}
    </Card>
  </div>;
}

// ── Super ─────────────────────────────────────────────────────────────────────
// Contas em calc.mjs (periodosSuper/resumoSuper), com testes.
const contaPresa=t=>t==="super"||t==="incolink"; // em `supers`, nunca em `bancos`
function SuperCard({s,data,setData,currency}){
  const inc=s.tipo==="incolink",ri=inc?resumoIncolink(s,data.transacoes):null,rd=resumoDividendos(s,data.transacoes);
  const [f,setF]=useState(null);const [dv,setDv]=useState(null);const [hist,setHist]=useState(false);
  const r=resumoSuper(s),dBR=x=>String(x||"").split("-").reverse().join("/"),cor=v=>v>=0?D.green:D.red;
  const sinal=v=>(v>=0?"+":"−")+fmtM(Math.abs(v),currency),pc=v=>(v>=0?"+":"−")+Math.abs(v).toFixed(2).replace(".",",")+"%";
  const lista=[...(s.atualizacoes||[])].sort((a,b)=>a.data.localeCompare(b.data)),ult=lista[lista.length-1];
  const troca=fn=>setData(d=>({...d,supers:(d.supers||[]).map(x=>x.id===s.id?fn(x):x)}));
  const n=v=>{const x=parseFloat(v);return v!==""&&v!=null&&Number.isFinite(x)?x:null;};
  const ant=f&&lista.filter(a=>a.data<f.data&&a.id!==f.id).pop();
  function salvar(){
    if(n(f.saldo)==null||!f.data){alert("Preencha a data e o saldo.");return;}
    if(f.data>hojeLocal()){alert("A data não pode ser no futuro.");return;}
    if(lista.some(a=>a.data===f.data&&a.id!==f.id)){alert("Já existe um saldo nesta data. Abra o histórico e edite aquele.");return;}
    const a={id:f.id||uid(),data:f.data,saldo:n(f.saldo),contrib:n(f.contrib),descontos:n(f.descontos),rendInformado:n(f.rendInformado)};
    troca(x=>({...x,atualizacoes:f.id?x.atualizacoes.map(y=>y.id===f.id?a:y):[...(x.atualizacoes||[]),a]}));setF(null);
  }
  const contas=data.bancos.filter(b=>b.tipo!=="cartão");
  const sobre=x=>x.sobre==="informado"?"sobre o saldo médio informado":x.sobre==="media"?`sobre a média de ${x.n} saldos do ano`:`sobre o saldo de ${dBR(x.em)}`;
  function salvarDiv(){
    const valor=n(dv.valor);
    if(!valor||(inc&&valor<0)||!dv.data){alert("Preencha o valor e a data.");return;}
    if(dv.data>hojeLocal()){alert("A data não pode ser no futuro.");return;}
    if(!inc){ // fica dentro do super: só registro, nenhum banco e nenhum saldo mudam
      const ja=(s.creditos||[]).find(c=>c.data===dv.data&&c.valor===valor),c={id:ja?ja.id:uid(),data:dv.data,valor,...(n(dv.base)>0?{baseDiv:n(dv.base)}:{})};
      if(ja&&!c.baseDiv){alert("Este dividendo já está registrado.");return;}
      troca(x=>({...x,creditos:ja?x.creditos.map(y=>y.id===ja.id?c:y):[...(x.creditos||[]),c]}));setDv(null);return;
    }
    if(!dv.bancoId){alert("Escolha o banco em que o dinheiro caiu.");return;}
    const t={id:uid(),tipo:"receita",descricao:`Dividendo ${s.nome}`,valor,categoria:"Dividendos",data:dv.data,bancoId:dv.bancoId,nfImg:null,nfManual:false,superId:s.id,...(n(dv.base)>0?{baseDiv:n(dv.base)}:{})};
    const ja=acharIgual(t,data.transacoes);
    if(ja&&ja.superId===s.id){
      if(!t.baseDiv){alert("Este dividendo já está lançado.");return;}
      setData(d=>({...d,transacoes:d.transacoes.map(x=>x.id===ja.id?{...x,baseDiv:t.baseDiv}:x)}));setDv(null);return; // só completa o saldo médio
    }
    // já lançado à mão ou pelo extrato: liga o existente, não repete
    if(ja&&window.confirm(`Já existe “${ja.descricao}” com este valor, data e banco. É este dividendo?\n\nOK: uso o que já existe. Cancelar: lanço outro.`))setData(d=>({...d,transacoes:d.transacoes.map(x=>x.id===ja.id?{...x,superId:s.id,categoria:"Dividendos",...(t.baseDiv?{baseDiv:t.baseDiv}:{})}:x)}));
    else setData(d=>({...d,transacoes:[...d.transacoes,t]}));
    setDv(null);
  }
  const abre=a=>setF(a?{...a,saldo:String(a.saldo),contrib:a.contrib??"",descontos:a.descontos??"",rendInformado:a.rendInformado??"",mais:a.contrib!=null||a.descontos!=null||a.rendInformado!=null}:{data:hojeLocal(),saldo:"",contrib:"",descontos:"",rendInformado:""});
  const lb={fontSize:12,color:D.text3},num=(k,ph)=><input type="number" inputMode="decimal" step="0.01" value={f[k]} placeholder={ph} onChange={e=>setF(x=>({...x,[k]:e.target.value}))} style={{marginTop:4}}/>;
  const bt={border:"none",background:"none",cursor:"pointer",fontSize:14};
  // Modal FORA do Card: backdrop-filter prende position:fixed dentro dele
  return <><Card style={{border:`1px solid ${D.purple}44`}}>
    <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",gap:8}}>
      <div><p style={{margin:0,fontSize:14,fontWeight:700,color:D.purple}}>🔒 {s.nome}</p><p style={{margin:"2px 0 0",fontSize:11,color:D.text3}}>{inc?"Redundancy":"Super"} · fora do saldo dos bancos</p></div>
      <Btn sm onClick={()=>abre(null)}>Atualizar saldo</Btn>
    </div>
    <p style={{margin:"10px 0 0",fontSize:22,fontWeight:700,color:D.text}}>{fmtM(r.saldo,currency)}</p>
    <p style={{margin:0,fontSize:11,color:D.text3}}>{ult?`saldo de ${dBR(ult.data)}`:"sem saldo informado"}</p>
    {inc?<div style={{marginTop:10,padding:"8px 10px",background:D.bg3,borderRadius:8}}>
      <p style={{margin:0,fontSize:12,color:D.text2}}>{ri.entrou==null?"O que entrou aparece a partir da próxima atualização.":ri.entrou>=0?<>Entrou desde {dBR(ri.desde)}: <b style={{color:D.green}}>{fmtM(ri.entrou,currency)}</b></>:<span style={{color:D.gold}}>O saldo caiu {fmtM(-ri.entrou,currency)} sem saque informado.</span>}{ri.saques>0&&` · saques ${fmtM(ri.saques,currency)}`}</p>
    </div>:r.rend!=null&&<div style={{marginTop:10,padding:"8px 10px",background:D.bg3,borderRadius:8}}>
      <p style={{margin:0,fontSize:12,color:D.text2}}>Rendeu desde {dBR(r.desde)}, já com dividendos</p>
      <p style={{margin:"2px 0 0",fontSize:17,fontWeight:700,color:cor(r.rend)}}>{sinal(r.rend)}{r.pct!=null&&<span style={{fontSize:12}}> · {pc(r.pct)}</span>}</p>
      {(r.contrib!=null||r.descontos!=null)&&<p style={{margin:"4px 0 0",fontSize:11,color:D.text3}}>{[r.contrib!=null&&`Contribuições ${fmtM(r.contrib,currency)}`,r.descontos!=null&&`imposto, taxas e seguro ${fmtM(r.descontos,currency)}`].filter(Boolean).join(" · ")}</p>}
      {r.semDescontos&&<p style={{margin:"4px 0 0",fontSize:11,color:D.gold}}>Falta informar descontos em alguma atualização, então o rendimento real é maior que este.</p>}
      {r.semRend>0&&<p style={{margin:"4px 0 0",fontSize:11,color:D.gold}}>{r.semRend} {r.semRend!==1?"atualizações":"atualização"} sem contribuição nem rendimento informado: fora desta conta.</p>}
    </div>}
    <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:8,marginTop:8,padding:"8px 10px",background:D.bg3,borderRadius:8}}>
      <div style={{minWidth:0}}><p style={{margin:0,fontSize:12,color:D.text2}}>Dividendos</p>
        {rd.porAno.length===0&&<p style={{margin:0,fontSize:11,color:D.text3}}>{inc?"Caem no seu banco.":"Ficam dentro da conta. Aqui é só registro."}</p>}
        {rd.porAno.map(x=><p key={x.ano} style={{margin:"3px 0 0",fontSize:14,fontWeight:700,color:D.text}}>{x.ano}: <span style={{color:cor(x.valor)}}>{sinal(x.valor)}{x.pct!=null&&` · ${pc(x.pct)}`}</span>{x.pct!=null&&<span style={{display:"block",fontSize:11,fontWeight:400,color:D.text3}}>{x.unico?sobre(x.unico):`${x.n} dividendos somados`}</span>}</p>)}</div>
      <Btn sm outline style={{flexShrink:0}} onClick={()=>setDv({valor:"",base:"",data:hojeLocal(),bancoId:contas.length===1?contas[0].id:""})}>{inc?"Recebi dividendo":"Registrar dividendo"}</Btn>
    </div>
    <button onClick={()=>setHist(v=>!v)} aria-expanded={hist} style={{...bt,fontSize:12,color:D.text3,padding:"8px 0 0"}}>{hist?"▲ fechar histórico":`▼ histórico (${lista.length})`}</button>
    {hist&&<div style={{marginTop:6}}>
      {[...lista].reverse().map(a=>{const p=r.periodos.find(x=>x.id===a.id);return <div key={a.id} style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:8,padding:"7px 0",borderBottom:`1px solid ${D.border}`,fontSize:12}}>
        <div style={{minWidth:0}}><p style={{margin:0,color:D.text}}>{dBR(a.data)} · {fmtM(a.saldo,currency)}</p>
          <p style={{margin:0,fontSize:11,color:!inc&&p?.rend!=null?cor(p.rend):D.text3}}>{!p?"ponto de partida":inc?`mudou ${sinal(p.delta)}${p.descontos>0?` · saque ${fmtM(p.descontos,currency)}`:""}`:p.rend!=null?`rendeu ${sinal(p.rend)}${p.pct!=null?` (${pc(p.pct)})`:""}`:`mudou ${sinal(p.delta)}, contribuições e ganhos juntos`}</p>
          {!inc&&p?.falta!=null&&<p style={{margin:0,fontSize:11,color:D.gold}}>{sinal(p.falta)} sem explicação nos valores informados</p>}</div>
        <div style={{flexShrink:0}}><button aria-label="Editar atualização" onClick={()=>abre(a)} style={bt}>✏️</button>{lista.length>1&&<button aria-label="Apagar atualização" onClick={()=>{if(window.confirm(`Apagar o saldo de ${dBR(a.data)}?`))troca(x=>({...x,atualizacoes:x.atualizacoes.filter(y=>y.id!==a.id)}));}} style={bt}>🗑</button>}</div>
      </div>;})}
      {rd.lista.length>0&&<p style={{margin:"10px 0 0",fontSize:11,fontWeight:700,color:D.text2}}>DIVIDENDOS</p>}
      {rd.lista.map(x=><div key={x.id} style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:8,padding:"7px 0",borderBottom:`1px solid ${D.border}`,fontSize:12}}>
        <div style={{minWidth:0}}><p style={{margin:0,color:D.text}}>{dBR(x.data)} · {sinal(x.valor)}</p>{x.pct!=null&&<p style={{margin:0,fontSize:11,color:D.text3}}>{pc(x.pct)} {sobre(x)}</p>}</div>
        {!inc&&<button aria-label="Apagar dividendo" onClick={()=>{if(window.confirm(`Apagar o dividendo de ${dBR(x.data)}?`))troca(y=>({...y,creditos:(y.creditos||[]).filter(c=>c.id!==x.id)}));}} style={{...bt,flexShrink:0}}>🗑</button>}
      </div>)}
      <div style={{display:"flex",gap:14,flexWrap:"wrap",marginTop:8}}>
        {s.antigos&&<button onClick={()=>{if(window.confirm(`Voltar ${s.nome} para conta de banco? Os ${s.antigos.transacoes.length} lançamentos antigos voltam, e o histórico de saldos deste card é apagado.`))setData(d=>desfazerSuper(d,s.id));}} style={{...bt,fontSize:12,color:D.text3,textDecoration:"underline"}}>Desfazer: voltar para banco</button>}
        <button onClick={()=>{if(window.confirm(`Apagar ${s.nome} e todo o histórico? Não dá para desfazer.`))setData(d=>({...d,supers:(d.supers||[]).filter(x=>x.id!==s.id)}));}} style={{...bt,fontSize:12,color:D.red,textDecoration:"underline"}}>Apagar</button>
      </div>
    </div>}
  </Card>
    {f&&<Modal title={f.id?"Editar atualização":`Atualizar ${s.nome}`} onClose={()=>setF(null)}>
      <label style={lb}>Data<input type="date" value={f.data} max={hojeLocal()} onChange={e=>setF(x=>({...x,data:e.target.value}))} style={{marginTop:4}}/></label>
      <label style={lb}>Saldo no site ({currency}){num("saldo","0,00")}</label>
      {inc?<label style={lb}>Saques desde a última atualização (se teve){num("descontos","0,00")}</label>:ant?<>
        <button onClick={()=>setF(x=>({...x,mais:!x.mais}))} aria-expanded={!!f.mais} style={{...bt,fontSize:12,color:D.text3,textAlign:"left",padding:0}}>{f.mais?"▲ fechar detalhes":"▼ detalhes (opcional): contribuições e descontos"}</button>
        {f.mais&&<><p style={{margin:0,fontSize:12,color:D.text2}}>De {dBR(ant.data)} até {dBR(f.data)}. Deixe em branco o que não souber; se não teve, ponha 0.</p>
        <label style={lb}>Contribuições, valor cheio{num("contrib")}</label>
        <label style={lb}>Imposto, taxas e seguro descontados{num("descontos")}</label>
        {n(f.contrib)>0&&n(f.descontos)==null&&<button onClick={()=>setF(x=>({...x,descontos:(n(x.contrib)*0.15).toFixed(2)}))} style={{...bt,fontSize:12,color:D.blue,textAlign:"left",padding:0}}>Usar só o imposto de 15%: {fmtM(n(f.contrib)*0.15,currency)}. Vale para o que o patrão paga; some taxas e seguro.</button>}
        {n(f.rendInformado)!=null&&<label style={lb}>Rendimento informado{num("rendInformado","em branco, eu calculo")}</label>}</>}
      </>:<p style={{margin:0,fontSize:12,color:D.text2}}>Este é o ponto de partida, então só preciso do saldo.</p>}
      <div style={{display:"flex",gap:8,justifyContent:"flex-end"}}><Btn outline color={D.text3} onClick={()=>setF(null)}>Cancelar</Btn><Btn onClick={salvar}>Salvar</Btn></div>
    </Modal>}
    {dv&&<Modal title={`Dividendo ${s.nome}`} onClose={()=>setDv(null)}>
      <label style={lb}>{inc?"Valor que caiu":"Valor do dividendo"} ({currency})<input type="number" inputMode="decimal" step="0.01" value={dv.valor} onChange={e=>setDv(x=>({...x,valor:e.target.value}))} style={{marginTop:4}}/></label>
      <label style={lb}>Data<input type="date" value={dv.data} max={hojeLocal()} onChange={e=>setDv(x=>({...x,data:e.target.value}))} style={{marginTop:4}}/></label>
      {inc&&<label style={lb}>Banco em que caiu<select value={dv.bancoId} onChange={e=>setDv(x=>({...x,bancoId:e.target.value}))} style={{marginTop:4}}><option value="">Selecione...</option>{contas.map(b=><option key={b.id} value={b.id}>{b.nome}</option>)}</select></label>}
      <label style={lb}>Saldo médio que o fundo usou (opcional)<input type="number" inputMode="decimal" step="0.01" value={dv.base} placeholder="em branco, uso os saldos daqui" onChange={e=>setDv(x=>({...x,base:e.target.value}))} style={{marginTop:4}}/></label>
      <p style={{margin:0,fontSize:12,color:D.text2}}>{inc?`Entra como receita nesse banco, na categoria Dividendos. O saldo do ${s.nome} não muda.`:`Só fica registrado aqui. Não entra em nenhum banco, nem em receitas, e não soma no saldo do ${s.nome}, que já vem com ele no site.`}</p>
      <div style={{display:"flex",gap:8,justifyContent:"flex-end"}}><Btn outline color={D.text3} onClick={()=>setDv(null)}>Cancelar</Btn><Btn onClick={salvarDiv}>{inc?"Lançar":"Registrar"}</Btn></div>
    </Modal>}</>;
}

// ── Bancos Tab ────────────────────────────────────────────────────────────────
// ── Bens e dívidas ──
const TIPOS_BEM={terra:["🌾 Terra ou imóvel",0],veiculo:["🚗 Carro ou moto",-10],barco:["⛵ Barco",-10],outro:["📦 Outro",0]}; // % ao ano sem inflação: hipótese inicial, editável
const TIPOS_DIV={financiamento:["🏦 Financiamento"],emprestimo:["🤝 Empréstimo"],outra:["📄 Outra"]};
function BensCard({data,setData,currency}){
  const [f,setF]=useState(null);const poe=x=>setF(a=>({...a,...x}));
  const lista=data.bens||[],t=totalBens(lista),hoje=hojeLocal(),n=v=>{const x=parseFloat(String(v??"").replace(",","."));return Number.isFinite(x)?x:null;};
  const novo=lado=>setF({lado,tipo:lado==="bem"?"terra":"financiamento",nome:"",valor:"",varAno:"0",parcela:""});
  const editar=x=>setF({id:x.id,lado:x.lado,tipo:x.tipo,nome:x.nome,valor:String(saldoSuper(x)),varAno:String(x.varAno??0),parcela:x.parcela?String(x.parcela):""});
  const div=f?.lado==="divida",ok=f&&f.nome.trim()&&n(f.valor)!=null&&n(f.valor)>=0;
  function salvar(){
    const campos={lado:f.lado,tipo:f.tipo,nome:f.nome.trim(),...(div?{parcela:Math.max(0,n(f.parcela)||0)}:{varAno:Math.max(-90,Math.min(50,n(f.varAno)||0))})},valor=n(f.valor);
    setData(d=>{const l=d.bens||[],x=l.find(y=>y.id===f.id);
      if(!x)return {...d,bens:[...l,{id:uid(),...campos,atualizacoes:[{id:uid(),data:hoje,saldo:valor}]}]};
      // valor novo vira mais uma linha do histórico; no mesmo dia, corrige a de hoje
      const at=x.atualizacoes||[],deHoje=at.find(a=>a.data===hoje),nova=saldoSuper(x)===valor?at:deHoje?at.map(a=>a===deHoje?{...a,saldo:valor}:a):[...at,{id:uid(),data:hoje,saldo:valor}];
      return {...d,bens:l.map(y=>y.id===x.id?{...y,...campos,atualizacoes:nova}:y)};});
    setF(null);
  }
  const lb={fontSize:12,color:D.text3,display:"block",minWidth:0},bt={border:"none",background:"none",cursor:"pointer",fontSize:14,padding:6},tipos=div?TIPOS_DIV:TIPOS_BEM;
  const form=f&&<div style={{display:"flex",flexDirection:"column",gap:8,background:D.bg3,border:`1px solid ${D.border2}`,borderRadius:8,padding:10,margin:"6px 0"}}>
    <label style={lb}>Tipo<select value={f.tipo} onChange={e=>poe({tipo:e.target.value,...(!div&&!f.id?{varAno:String(TIPOS_BEM[e.target.value][1])}:{})})} style={{marginTop:4}}>{Object.entries(tipos).map(([k,[l]])=><option key={k} value={k}>{l}</option>)}</select></label>
    <label style={lb}>Nome<input value={f.nome} onChange={e=>poe({nome:e.target.value})} placeholder={div?"ex: financiamento do carro":"ex: terra no Brasil"} style={{marginTop:4}}/></label>
    <label style={lb}>{div?"Quanto falta pagar hoje":"Quanto vale hoje a sua parte"} ({currency})<input type="number" inputMode="decimal" value={f.valor} onChange={e=>poe({valor:e.target.value})} style={{marginTop:4}}/><span style={{fontSize:11}}>{div?"O valor para quitar, não a soma das parcelas. Cartão de crédito não entra aqui: já está em Bancos.":"Por quanto venderia hoje, não quanto pagou. Se tem sócios, só a sua parte."}</span></label>
    {div?<label style={lb}>Parcela por mês (opcional)<input type="number" inputMode="decimal" value={f.parcela} onChange={e=>poe({parcela:e.target.value})} style={{marginTop:4}}/><span style={{fontSize:11}}>Só para a projeção, sem contar juros. Não lança nada.</span></label>
      :<label style={lb}>Muda de valor por ano, sem a inflação (%)<input type="number" value={f.varAno} onChange={e=>poe({varAno:e.target.value})} style={{marginTop:4}}/><span style={{fontSize:11}}>Só para a projeção. Negativo = perde valor.</span></label>}
    <div style={{display:"flex",gap:8,justifyContent:"flex-end"}}><Btn sm outline color={D.text3} onClick={()=>setF(null)}>Cancelar</Btn><Btn sm disabled={!ok} onClick={salvar}>Salvar</Btn></div>
  </div>;
  return <Card>
    <div style={{display:"flex",justifyContent:"space-between",alignItems:"baseline",gap:8,flexWrap:"wrap"}}><p style={{margin:0,fontSize:14,fontWeight:700,color:D.text}}>🏡 Bens e dívidas</p>{lista.length>0&&<b style={{fontSize:14,color:t.liquido>=0?D.green:D.red}}>{fmtM(t.liquido,currency)}</b>}</div>
    <p style={{fontSize:12,color:D.text3,margin:"4px 0 8px",lineHeight:1.5}}>Entram no patrimônio, mas não no saldo dos bancos.</p>
    {lista.map(x=>{const at=[...(x.atualizacoes||[])].sort((a,b)=>a.data.localeCompare(b.data)).pop(),velho=at&&addDias(at.data,365)<hoje;return f?.id===x.id?<div key={x.id}>{form}</div>:<div key={x.id} style={{display:"flex",alignItems:"center",gap:4,padding:"8px 0",borderTop:`1px solid ${D.border}`}}>
      <div style={{flex:1,minWidth:0}}><p style={{margin:0,fontSize:13,color:D.text,overflowWrap:"anywhere"}}>{((x.lado==="divida"?TIPOS_DIV:TIPOS_BEM)[x.tipo]?.[0]||"📦").split(" ")[0]} {x.nome}</p><p style={{margin:0,fontSize:11,color:velho?D.gold:D.text3}}>{x.lado==="divida"?"dívida":"bem"}, valor de {at?dBRcurta(at.data):"?"}{velho?". Confira se ainda é esse":""}</p></div>
      <b style={{fontSize:13,color:x.lado==="divida"?D.red:D.text,flexShrink:0}}>{x.lado==="divida"?"−":""}{fmtM(saldoSuper(x),currency)}</b>
      <button aria-label={"Editar "+x.nome} onClick={()=>editar(x)} style={bt}>✏️</button>
      <button aria-label={"Apagar "+x.nome} onClick={()=>{if(window.confirm(`Apagar “${x.nome}” do patrimônio? Não dá para desfazer.`))setData(d=>({...d,bens:(d.bens||[]).filter(y=>y.id!==x.id)}));}} style={bt}>🗑</button>
    </div>;})}
    {f&&!f.id&&form}
    {!f&&<div style={{display:"flex",gap:8,marginTop:8}}><Btn sm outline onClick={()=>novo("bem")}>+ Bem</Btn><Btn sm outline color={D.red} onClick={()=>novo("divida")}>+ Dívida</Btn></div>}
  </Card>;
}
function BancosTab({data,setData,currency}){
  const [modal,setModal]=useState(false);const [form,setForm]=useState({});
  const [transf,setTransf]=useState({de:"",para:"",valor:"",data:""});const [extratoBanco,setExtratoBanco]=useState(null);
  const [buscaExt,setBuscaExt]=useState("");
  const nVinc=form.editId?{t:data.transacoes.filter(t=>t.bancoId===form.editId).length,r:(data.recorrencias||[]).filter(r=>r.bancoId===form.editId).length}:{t:0,r:0};
  function saveBanco(){
    if(contaPresa(form.tipo)){
      const saldo=parseFloat(form.saldoSuper);if(!Number.isFinite(saldo)||saldo<0){alert("Digite o saldo que aparece no site do fundo.");return;}
      const id=uid(),nome=(form.nome||"").trim()||(form.tipo==="incolink"?"Redundancy":"Super"),tipo=form.tipo,atualizacao={id:uid(),data:hojeLocal(),saldo};
      setData(d=>form.editId?converterEmSuper(d,form.editId,{id,tipo,nome,atualizacao}):{...d,supers:[...(d.supers||[]),{id,tipo,nome,atualizacoes:[atualizacao]}]});
      setExtratoBanco(null);setModal(false);setForm({});return;
    }
    const clampDia=v=>{const n=parseInt(v,10);return n>=1&&n<=31?n:null;};const b={id:form.editId||uid(),nome:form.nome||"Banco",saldoInicial:parseFloat(form.saldoInicial)||0,limite:parseFloat(form.limite)||0,tipo:form.tipo||"corrente",diaFecha:clampDia(form.diaFecha),diaVence:clampDia(form.diaVence)};const mantem=x=>x.saldoAuto&&x.saldoInicial===b.saldoInicial?{...b,saldoAuto:x.saldoAuto}:b; // saldo inicial mudado à mão deixa de ser calculado
    setData(d=>({...d,bancos:form.editId?d.bancos.map(x=>x.id===form.editId?mantem(x):x):[...d.bancos,b]}));setModal(false);setForm({});}
  function doTransf(){const v=parseFloat(transf.valor);if(!(v>0)||!transf.de||!transf.para||transf.de===transf.para){alert("Escolha duas contas diferentes e um valor maior que zero.");return;}const dt=transf.data||hojeLocal();setData(d=>({...d,transacoes:[...d.transacoes,{id:uid(),tipo:"despesa",descricao:`Transf. → ${d.bancos.find(b=>b.id===transf.para)?.nome}`,valor:v,categoria:"Transferência",data:dt,bancoId:transf.de},{id:uid(),tipo:"receita",descricao:`Transf. ← ${d.bancos.find(b=>b.id===transf.de)?.nome}`,valor:v,categoria:"Transferência",data:dt,bancoId:transf.para}]}));setTransf({de:"",para:"",valor:"",data:""});}
  function sc(b){const txs=data.transacoes.filter(t=>t.bancoId===b.id);return(b.saldoInicial||0)+txs.filter(t=>t.tipo==="receita").reduce((a,x)=>a+x.valor,0)-txs.filter(t=>t.tipo==="despesa").reduce((a,x)=>a+x.valor,0);}
  const totalC=data.bancos.reduce((a,b)=>a+sc(b),0);
  const totalI=data.bancos.reduce((a,b)=>a+soAtivos(data.investimentos).filter(i=>i.bancoId===b.id).reduce((x,y)=>x+valorMercado(y),0),0);
  const bExtr=extratoBanco?data.bancos.find(b=>b.id===extratoBanco):null;
  const txExtr=bExtr?extratoComSaldo(bExtr,data.transacoes):[]; // testado em calc.mjs (invariante: 1ª linha = saldo do banco)
  const qE=buscaExt.trim().toLowerCase();
  const txVisE=!qE?txExtr:txExtr.filter(t=>{
    const dBR=(t.data||"").split("-").reverse().join("/");
    return (t.descricao||"").toLowerCase().includes(qE)||(t.categoria||"").toLowerCase().includes(qE)
      ||String(t.valor).includes(qE)||String(t.saldoApos).includes(qE)
      ||(t.data||"").includes(qE)||dBR.includes(qE);
  });
  return <div style={{display:"flex",flexDirection:"column",gap:"1rem"}}>
    <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",flexWrap:"wrap",gap:8}}>
      <Btn onClick={()=>{setModal(true);setForm({});}}>+ Novo banco</Btn>
      <div style={{display:"flex",gap:12,fontSize:13}}><span style={{color:D.text3}}>Conta: <strong style={{color:D.blue}}>{fmtM(totalC,currency)}</strong></span><span style={{color:D.text3}}>Invest: <strong style={{color:D.green}}>{fmtM(totalI,currency)}</strong></span></div>
    </div>
    {data.bancos.length===0&&<p style={{fontSize:13,color:D.text3}}>Nenhum banco cadastrado.</p>}
    <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(220px,1fr))",gap:10}}>
      {data.bancos.map(b=><BancoCard key={b.id} b={b} data={data} setData={setData} currency={currency} extratoBanco={extratoBanco} setExtratoBanco={setExtratoBanco} onEdit={b=>{setModal(true);setForm({...b,editId:b.id});}}/>)}
    </div>
    {data.supers.map(s=><SuperCard key={s.id} s={s} data={data} setData={setData} currency={currency}/>)}
    <BensCard data={data} setData={setData} currency={currency}/>
    {extratoBanco&&bExtr&&<Card>
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:10}}>
        <p style={{fontSize:14,fontWeight:700,color:D.text}}>📄 Extrato — {bExtr.nome}</p>
        <button onClick={()=>{setExtratoBanco(null);setBuscaExt("");}} style={{border:"none",background:"none",cursor:"pointer",fontSize:18,color:D.text3}}>✕</button>
      </div>
      {txExtr.length>1&&<input placeholder="🔎 Buscar por descrição, categoria, valor, saldo ou data…" value={buscaExt} onChange={e=>setBuscaExt(e.target.value)} style={{marginBottom:8,padding:"7px 10px",fontSize:12}}/>}
      {qE&&txVisE.length>0&&<p style={{fontSize:11,color:D.text3,margin:"0 0 6px"}}>{txVisE.length} de {txExtr.length} lançamentos</p>}
      {txExtr.length>0&&<div style={{display:"flex",justifyContent:"space-between",padding:"4px 0 8px",fontSize:10,color:D.text3,letterSpacing:0.5}}><span>LANÇAMENTO</span><span>VALOR · SALDO APÓS</span></div>}
      {txExtr.length===0?<p style={{fontSize:13,color:D.text3}}>Sem movimentações.</p>:txVisE.length===0?<p style={{fontSize:13,color:D.text3}}>Nada encontrado. <button onClick={()=>setBuscaExt("")} style={{border:"none",background:"none",cursor:"pointer",color:D.blue,fontSize:12}}>limpar busca</button></p>:txVisE.map(t=><div key={t.id} style={{display:"flex",justifyContent:"space-between",alignItems:"center",padding:"7px 0",borderBottom:`1px solid ${D.border}`,fontSize:13,gap:10}}>
        <div style={{minWidth:0}}><p style={{margin:0,fontWeight:500,color:D.text,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{t.descricao}</p><p style={{margin:0,fontSize:11,color:D.text3}}>{t.categoria} · {(t.data||"").split("-").reverse().join("/")}</p></div>
        <div style={{textAlign:"right",flexShrink:0}}>
          <p style={{margin:0,fontWeight:700,color:t.tipo==="receita"?D.green:D.red}}>{t.tipo==="receita"?"+":"-"}{fmtM(t.valor,currency)}</p>
          <p style={{margin:0,fontSize:11,color:t.saldoApos<0?D.red:D.text3}}>saldo {fmtM(t.saldoApos,currency)}</p>
        </div>
      </div>)}
      {txExtr.length>0&&<p style={{margin:"8px 0 0",fontSize:10,color:D.text3}}>Saldo inicial: {fmtM(bExtr.saldoInicial||0,currency)} · confira linha a linha com o extrato oficial do banco</p>}
    </Card>}
    {data.bancos.length>=2&&<Card>
      <p style={{fontSize:14,fontWeight:700,color:D.text,marginBottom:10}}>↔ Transferência entre bancos</p>
      <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:8,marginBottom:8}}>
        <label style={{fontSize:12,color:D.text3}}>De<select value={transf.de} onChange={e=>setTransf(f=>({...f,de:e.target.value}))} style={{marginTop:4}}><option value="">Selecione...</option>{data.bancos.map(b=><option key={b.id} value={b.id}>{b.nome}</option>)}</select></label>
        <label style={{fontSize:12,color:D.text3}}>Para<select value={transf.para} onChange={e=>setTransf(f=>({...f,para:e.target.value}))} style={{marginTop:4}}><option value="">Selecione...</option>{data.bancos.map(b=><option key={b.id} value={b.id}>{b.nome}</option>)}</select></label>
      </div>
      <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:8,marginBottom:8}}>
        <label style={{fontSize:12,color:D.text3}}>Valor<input type="number" value={transf.valor} onChange={e=>setTransf(f=>({...f,valor:e.target.value}))} style={{marginTop:4}}/></label>
        <label style={{fontSize:12,color:D.text3}}>Data<input type="date" value={transf.data||hojeLocal()} onChange={e=>setTransf(f=>({...f,data:e.target.value}))} style={{marginTop:4}}/></label>
      </div>
      <Btn onClick={doTransf} color={D.blue}>Transferir</Btn>
    </Card>}
    {modal&&<Modal title={form.editId?"Editar banco":"Novo banco"} onClose={()=>setModal(false)}>
      <label style={{fontSize:12,color:D.text3}}>Nome<input value={form.nome||""} onChange={e=>setForm(f=>({...f,nome:e.target.value}))} placeholder="Ex: Nubank, ANZ..." style={{marginTop:4}}/></label>
      <label style={{fontSize:12,color:D.text3}}>Tipo<select value={form.tipo||"corrente"} onChange={e=>setForm(f=>({...f,tipo:e.target.value}))} style={{marginTop:4}}><option value="corrente">Conta Corrente</option><option value="poupança">Poupança</option><option value="investimento">Conta Investimento</option><option value="digital">Conta Digital</option><option value="cartão">Cartão de crédito</option>{currency==="A$"&&<><option value="super">🔒 Super (aposentadoria)</option><option value="incolink">🔒 Redundancy (Incolink, ACIRT)</option></>}</select></label>
      {contaPresa(form.tipo)&&<p style={{margin:0,fontSize:12,lineHeight:1.5,color:D.text2}}>Conta no patrimônio, mas não no saldo dos bancos.{nVinc.t+nVinc.r>0?` ${nVinc.t} lançamento${nVinc.t!==1?"s":""} e ${nVinc.r} recorrência${nVinc.r!==1?"s":""} desta conta saem das receitas e despesas. Ficam guardados, e dá para desfazer.`:""}</p>}
      {contaPresa(form.tipo)&&<label style={{fontSize:12,color:D.text3}}>Saldo que o site mostra hoje ({currency})<input type="number" inputMode="decimal" step="0.01" value={form.saldoSuper||""} onChange={e=>setForm(f=>({...f,saldoSuper:e.target.value}))} style={{marginTop:4}}/></label>}
      {!contaPresa(form.tipo)&&<><label style={{fontSize:12,color:D.text3}}>Saldo inicial ({currency})<input type="number" value={form.saldoInicial||""} onChange={e=>setForm(f=>({...f,saldoInicial:e.target.value}))} style={{marginTop:4}}/></label>
      <label style={{fontSize:12,color:D.text3}}>Limite crédito ({currency})<input type="number" value={form.limite||""} onChange={e=>setForm(f=>({...f,limite:e.target.value}))} style={{marginTop:4}}/></label></>}
      {(form.tipo||"corrente")==="cartão"&&<div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:8}}>
        <label style={{fontSize:12,color:D.text3}}>Fecha dia<input type="number" min="1" max="31" value={form.diaFecha||""} onChange={e=>setForm(f=>({...f,diaFecha:e.target.value}))} placeholder="ex: 7" style={{marginTop:4}}/></label>
        <label style={{fontSize:12,color:D.text3}}>Vence dia<input type="number" min="1" max="31" value={form.diaVence||""} onChange={e=>setForm(f=>({...f,diaVence:e.target.value}))} placeholder="ex: 20" style={{marginTop:4}}/></label>
      </div>}
      <div style={{display:"flex",gap:8,justifyContent:"flex-end"}}><Btn outline color={D.text3} onClick={()=>setModal(false)}>Cancelar</Btn><Btn onClick={saveBanco}>Salvar</Btn></div>
    </Modal>}
  </div>;
}

// ── Regras de categoria da importação ──
function FormRegra({ini,transacoes,itens,banco,bancos,catD,catR,onSalvar,onCancelar,fixoTipo=true}){
  const [f,setF]=useState({bancoId:null,...ini});const poe=x=>setF(a=>({...a,...x}));
  const cats=ordCat(f.tipo==="receita"?catR:catD).filter(c=>!CAT_INTERNAS.includes(c)),cat=cats.includes(f.categoria)?f.categoria:"";
  const r={...f,texto:String(f.texto||"").trim()},lb={fontSize:12,color:D.text3,display:"block"};
  const aqui=itens?itens.filter(x=>regraCasa(r,x,banco)):null;
  const antigos=transacoes.filter(t=>!t.transfId&&regraCasa(r,{...t,descricaoOrig:t.origem},t.bancoId)),nomes=[...new Set([...(aqui||[]),...antigos].map(x=>x.descricao))];
  const total=(aqui?.length||0)+antigos.length;
  return <div style={{display:"flex",flexDirection:"column",gap:8,background:D.bg3,border:`1px solid ${D.border2}`,borderRadius:8,padding:10}}>
    {!fixoTipo&&<label style={lb}>Tipo<select value={f.tipo} onChange={e=>poe({tipo:e.target.value,categoria:""})} style={{marginTop:4}}><option value="despesa">Despesa</option><option value="receita">Receita</option></select></label>}
    <label style={lb}>Quando o extrato tiver<input value={f.texto} onChange={e=>poe({texto:e.target.value})} placeholder="ex: woolworths" autoCapitalize="none" autoCorrect="off" style={{marginTop:4}}/></label>
    <label style={lb}>Usar a categoria<select value={cat} onChange={e=>poe({categoria:e.target.value})} style={{marginTop:4}}><option value="" disabled>Selecione...</option>{cats.map(c=><option key={c}>{c}</option>)}</select></label>
    {bancos.length>1&&<label style={lb}>Em qual conta<select value={f.bancoId||""} onChange={e=>poe({bancoId:e.target.value||null})} style={{marginTop:4}}><option value="">Qualquer conta</option>{bancos.map(b=><option key={b.id} value={b.id}>Só em {b.nome}</option>)}</select></label>}
    {r.texto.length>=2&&<p style={{margin:0,fontSize:11,color:D.text2,lineHeight:1.5,overflowWrap:"anywhere"}}>{total?<>{aqui&&`Vale para ${aqui.length} linha${aqui.length!==1?"s":""} deste extrato. `}{antigos.length>0&&`${antigos.length} já lançado${antigos.length!==1?"s":""} também ${antigos.length!==1?"combinam":"combina"}, mas não ${antigos.length!==1?"mudam":"muda"}. `}Nomes: {nomes.slice(0,4).join(", ")}{nomes.length>4?` e mais ${nomes.length-4}`:""}.</>:"Nenhum lançamento combina com esse texto ainda."}</p>}
    <div style={{display:"flex",gap:8,justifyContent:"flex-end"}}><Btn sm outline color={D.text3} onClick={onCancelar}>Cancelar</Btn><Btn sm color={D.green} disabled={r.texto.replace(/[^\p{L}\p{N}]/gu,"").length<2||!cat} onClick={()=>onSalvar({id:ini.id||uid(),tipo:r.tipo,texto:r.texto,categoria:cat,bancoId:r.bancoId||null})}>Salvar regra</Btn></div>
  </div>;
}
function RegrasModal({regras,setData,transacoes,bancos,catD,catR,onClose}){
  const [ed,setEd]=useState(null); // null | "nova" | id
  const salvar=r=>{setData(d=>({...d,regrasImportacao:salvarRegra(d.regrasImportacao,r)}));setEd(null);};
  const form=ini=><FormRegra ini={ini} fixoTipo={false} transacoes={transacoes} bancos={bancos} catD={catD} catR={catR} onSalvar={salvar} onCancelar={()=>setEd(null)}/>;
  const bt={border:"none",background:"none",cursor:"pointer",fontSize:14,padding:6};
  return <Modal title="🏷 Regras de categoria" onClose={onClose}>
    <p style={{fontSize:12,color:D.text3,margin:0,lineHeight:1.5}}>Usadas ao importar extrato. Se duas combinarem, vale a de texto mais longo. O que já está lançado não muda.</p>
    {!regras.length&&ed!=="nova"&&<p style={{fontSize:13,color:D.text2,margin:0}}>Nenhuma regra ainda. Crie aqui ou toque em “+ regra” ao revisar um extrato.</p>}
    {regras.map(r=>ed===r.id?<div key={r.id}>{form(r)}</div>:<div key={r.id} style={{display:"flex",alignItems:"center",gap:6,background:D.bg3,border:`1px solid ${D.border}`,borderRadius:8,padding:"6px 10px"}}>
      <div style={{flex:1,minWidth:0}}><p style={{margin:0,fontSize:13,color:D.text,overflowWrap:"anywhere"}}>“{r.texto}” → <b>{r.categoria}</b></p><p style={{margin:0,fontSize:11,color:(r.tipo==="receita"?catR:catD).includes(r.categoria)?D.text3:D.gold}}>{r.tipo==="receita"?"Receita":"Despesa"}{r.bancoId?`, só em ${bancos.find(b=>b.id===r.bancoId)?.nome||"conta apagada"}`:""}{(r.tipo==="receita"?catR:catD).includes(r.categoria)?"":". Essa categoria não existe mais: edite"}</p></div>
      <button aria-label={"Editar regra "+r.texto} onClick={()=>setEd(r.id)} style={bt}>✏️</button>
      <button aria-label={"Apagar regra "+r.texto} onClick={()=>{if(window.confirm(`Apagar a regra “${r.texto}”?`))setData(d=>({...d,regrasImportacao:(d.regrasImportacao||[]).filter(x=>x.id!==r.id)}));}} style={bt}>🗑</button>
    </div>)}
    {ed==="nova"?form({tipo:"despesa",texto:"",categoria:""}):<Btn outline onClick={()=>setEd("nova")}>+ Nova regra</Btn>}
  </Modal>;
}

// ── Revisão da importação de extrato ──────────────────────────────────────────
function RevisarImport({allData,profileId,itens,setItens,info,banco,bancos,catD,catR,currency,onBanco,onInverter,onClose,onConfirmar,regras,onRegra,onConferir}){
  const [regraEm,setRegraEm]=useState(null); // índice da linha com o formulário aberto
  const dBR=s=>String(s||"").split("-").reverse().join("/");
  const muda=(i,x)=>setItens(arr=>arr.map((it,k)=>k===i?{...it,...x}:it));
  const lista=itens.map((it,i)=>({it,i}));
  const rep=lista.filter(x=>x.it.nivel==="certa"||x.it.nivel==="provavel"),novos=lista.filter(x=>!rep.includes(x));
  const inc=itens.filter(x=>x.incluir),soma=t=>inc.filter(x=>x.tipo===t).reduce((a,x)=>a+x.valor,0);
  const semCat=novos.filter(x=>x.it.incluir&&!x.it.autoCat&&!x.it.mov).length,duvida=novos.filter(x=>x.it.incluir&&x.it.sinalIncerto).length;
  const c=info.conf,cartao=bancos.find(b=>b.id===banco)?.tipo==="cartão";
  const trocado=cartao&&itens.filter(x=>x.tipo==="receita").length>itens.length/2;
  const outros=bancos.filter(b=>b.id!==banco),paises=PROFILES.filter(p=>p.id!==profileId);
  const txsPerfil=allData[profileId]?.transacoes||[];
  // Mesmo valor, sentido oposto, em outra conta sua: quase sempre é transferência
  const sugestao=it=>{if(it.mov||!banco)return null;for(const b of outros){const t=acharOutraPonta(txsPerfil,{...it,bancoId:b.id});if(t)return {b,t};}return null;};
  const escolher=(i,it,v)=>{
    if(!/^[bp]:/.test(v)){muda(i,{categoria:v,autoCat:true,mov:null,manual:true,regraId:null});return;}
    const bs=v.startsWith("p:")?(allData[v.slice(2)]?.bancos||[]):[];
    muda(i,{mov:{alvo:v,...(v.startsWith("p:")?{banco:bs.length===1?bs[0].id:"",valor:"",taxa:""}:{})}});
  };
  const mudaMov=(i,it,x)=>muda(i,{mov:{...it.mov,...x}});
  // Valor do outro lado informado sem dizer a conta: o saldo de lá não mudaria
  const faltaConta=itens.some(it=>it.incluir&&it.mov?.alvo.startsWith("p:")&&+it.mov.valor>0&&!it.mov.banco&&(allData[it.mov.alvo.slice(2)]?.bancos||[]).length>0);
  const Valor=({it,i})=><button title="Tocar troca entre entrada e saída" onClick={()=>onInverter(new Set([i]))} style={{border:it.sinalIncerto?`1px dashed ${D.gold}`:"1px solid transparent",background:"none",cursor:"pointer",borderRadius:6,padding:"4px 6px",fontSize:13,fontWeight:700,color:it.tipo==="receita"?D.green:D.red,flexShrink:0}}>{it.tipo==="receita"?"+":"−"}{fmtM(it.valor,currency)}</button>;
  const aviso=(cor,txt)=><p style={{fontSize:12,color:cor,margin:0,lineHeight:1.5}}>{txt}</p>;
  // Do banco: prova pelo saldo. Faz a importação de mentira e compara com o saldo que o banco informou.
  const contaApp=bancos.find(b=>b.id===banco),marcados=itens.filter(x=>x.incluir||x.ajustar),sim=info.doBanco&&info.doBanco===banco&&contaApp?fecharDoBanco(aplicarImportacao(allData,profileId,banco,marcados,{uid}).all[profileId]||allData[profileId],banco,marcados.length?info.lanc:null,itens.filter(x=>!x.incluir&&!x.ajustar).map(x=>x.fitid)):null;
  const contaSim=sim?.bancos.find(b=>b.id===banco),saldoDepois=contaSim?-(info.lanc?.depois||0)+saldoBancoCalc(contaSim,sim.transacoes||txsPerfil):null,novoInicial=contaSim&&contaSim.saldoInicial!==contaApp.saldoInicial?contaSim.saldoInicial:null;
  const certas=info.doBanco?rep.filter(x=>x.it.nivel==="certa"):[],repVer=rep.filter(x=>!certas.includes(x));
  return <Modal title={info.doBanco?`🏦 Lançamentos de ${contaApp?.nome||"sua conta"}`:"📥 Revisar importação"} onClose={onClose} wide>
    <label style={{fontSize:12,color:D.text2,display:"block"}}>Conta deste extrato
      <select value={banco} onChange={e=>onBanco(e.target.value)} style={{marginTop:4,border:`1px solid ${banco?D.border2:D.gold}`}}>
        {!banco&&<option value="">— escolha a conta —</option>}
        {bancos.map(b=><option key={b.id} value={b.id}>{b.nome}</option>)}
      </select>
    </label>
    <p style={{fontSize:13,color:D.text,margin:0}}><b>{novos.length}</b> novo{novos.length!==1?"s":""}{certas.length>0&&<span style={{color:D.text3}}> · {certas.length} já no app</span>}{repVer.length>0&&<span style={{color:D.gold}}> · <b>{repVer.length}</b> {info.doBanco?"talvez ":""}repetido{repVer.length!==1?"s":""} (não ser{repVer.length!==1?"ão":"á"} importado{repVer.length!==1?"s":""})</span>}</p>
    {info.lanc&&<AteOndeVeio lanc={info.lanc} currency={currency}/>}
    {certas.length>0&&<details style={{fontSize:12,color:D.text3}}><summary style={{cursor:"pointer"}}>{certas.length===1?"Ver o que já está no app":`Ver os ${certas.length} que já estão no app`}</summary><div style={{maxHeight:150,overflowY:"auto",marginTop:4}}>{certas.map(({it,i})=><p key={i} style={{margin:"3px 0"}}>{dBR(it.data)} · {it.descricao} · {it.tipo==="receita"?"+":"−"}{fmtM(it.valor,currency)} = “{it.match.descricao}”</p>)}</div></details>}
    {info.doBanco&&aviso(D.text3,"Desmarque o que não quiser: ele não volta a aparecer.")}
    {c&&c.ok===c.total&&aviso(D.green,`✓ Os ${c.total} valores batem com a coluna de saldo do extrato.`)}
    {c&&c.ok<c.total&&aviso(D.gold,`⚠️ ${c.ok} de ${c.total} valores batem com o saldo do extrato. Confira os demais com o PDF.`)}
    {info.pdf&&!c&&aviso(D.gold,"⚠️ Este PDF não traz saldo linha a linha, então não consegui conferir a soma. Compare os totais abaixo com o extrato.")}
    {info.ignoradas?.length>0&&<details style={{fontSize:12,color:D.gold}}><summary style={{cursor:"pointer"}}>⚠️ {info.ignoradas.length} linha{info.ignoradas.length!==1?"s":""} com valor que não reconheci como lançamento</summary><div style={{color:D.text3,marginTop:4}}>{info.ignoradas.map((l,k)=><p key={k} style={{margin:"2px 0"}}>{l}</p>)}</div></details>}
    {duvida>0&&aviso(D.gold,`⚠️ ${duvida} com sentido incerto (borda tracejada). Toque no valor para trocar entre entrada e saída.`)}
    {trocado&&aviso(D.gold,"⚠️ Quase tudo entrou como entrada num cartão. Provavelmente o arquivo usa sinal invertido.")}
    {semCat>0&&aviso(D.text3,`${semCat} sem categoria reconhecida (borda amarela).`)}
    <div style={{overflowY:"auto",maxHeight:"46vh",display:"flex",flexDirection:"column",gap:6}}>
      {repVer.length>0&&<p style={{fontSize:11,fontWeight:700,color:D.gold,margin:"2px 0"}}>JÁ LANÇADOS — marque só se for outro lançamento de verdade</p>}
      {repVer.map(({it,i})=><div key={i} style={{background:D.gold+"12",border:`1px solid ${D.gold}44`,borderRadius:8,padding:"8px 10px"}}>
        <div style={{display:"flex",alignItems:"center",gap:8}}>
          <input type="checkbox" aria-label={"Importar "+it.descricao} checked={it.incluir} onChange={e=>muda(i,{incluir:e.target.checked,ajustar:false})} style={{width:18,height:18,flexShrink:0}}/>
          <div style={{flex:1,minWidth:0}}><p style={{margin:0,fontSize:12,fontWeight:600,color:D.text}}>{it.descricao}</p><p style={{margin:0,fontSize:11,color:D.text3}}>{dBR(it.data)}</p></div>
          <Valor it={it} i={i}/>
        </div>
        <p style={{margin:"4px 0 0 26px",fontSize:11,color:D.gold}}>{it.nivel==="certa"?"Igual a":"Mesmo valor, data próxima:"} “{it.match.descricao}” de {dBR(it.match.data)}{it.match.recorrente?" (recorrente)":""}{it.match.valorDiferente?`, lançado com ${fmtM(it.match.valor,currency)}`:""}</p>
        {it.match.valorDiferente&&<label style={{display:"flex",alignItems:"center",gap:8,margin:"6px 0 0 26px",fontSize:12,color:D.text,cursor:"pointer"}}><input type="checkbox" checked={!!it.ajustar} onChange={e=>muda(i,{ajustar:e.target.checked,incluir:false})} style={{width:18,height:18,flexShrink:0}}/>Corrigir o lançado para {fmtM(it.valor,currency)}</label>}
      </div>)}
      {repVer.length>0&&novos.length>0&&<p style={{fontSize:11,fontWeight:700,color:D.text2,margin:"6px 0 2px"}}>NOVOS</p>}
      {novos.map(({it,i})=><div key={i} style={{background:D.bg3,borderRadius:8,padding:"8px 10px",border:`1px solid ${D.border}`,opacity:it.incluir?1:0.5}}>
        <div style={{display:"flex",alignItems:"center",gap:8}}>
          <input type="checkbox" aria-label={"Importar "+it.descricao} checked={it.incluir} onChange={e=>muda(i,{incluir:e.target.checked})} style={{width:18,height:18,flexShrink:0}}/>
          <input value={it.descricao} aria-label="Nome do estabelecimento" onChange={e=>muda(i,{descricao:e.target.value})} style={{flex:1,minWidth:0,fontSize:13,fontWeight:600,padding:"4px 6px"}}/>
          <Valor it={it} i={i}/>
        </div>
        <div style={{display:"flex",alignItems:"center",gap:8,margin:"5px 0 0 26px"}}>
          <span style={{fontSize:11,color:D.text3,flexShrink:0}}>{dBR(it.data)}</span>
          <select value={it.mov?it.mov.alvo:it.categoria} aria-label="Categoria ou transferência" onChange={e=>escolher(i,it,e.target.value)} style={{flex:1,minWidth:0,padding:"4px 6px",fontSize:12,border:`1px solid ${it.mov?D.blue:it.autoCat?D.border:D.gold}`}}>
            <optgroup label="Categoria">{[...(it.tipo==="receita"?catR:catD)].sort((a,b)=>a.localeCompare(b,"pt-BR")).map(k=><option key={k} value={k}>{k}</option>)}</optgroup>
            {(c=>!(it.tipo==="receita"?catR:catD).includes(c)&&<optgroup label="Investimento (não conta como gasto nem renda)"><option value={c}>{c==="Resgate"?"📈 Resgate":"📈 Aplicação"}</option></optgroup>)(it.tipo==="receita"?"Resgate":"Aplicação")}
            {(it.proprio||it.categoria==="Transferência")&&<optgroup label="Entre contas suas (não conta como gasto nem renda)"><option value="Transferência">↔ De você para você, conta fora do app</option></optgroup>}
            {outros.length>0&&<optgroup label="Transferência entre suas contas">{outros.map(b=><option key={b.id} value={"b:"+b.id}>{it.tipo==="despesa"?(b.tipo==="cartão"?"↔ Paguei a fatura: ":"↔ Foi para: "):"↔ Veio de: "}{b.nome}</option>)}</optgroup>}
            <optgroup label="Transferência entre países">{paises.map(p=><option key={p.id} value={"p:"+p.id}>{it.tipo==="despesa"?"💱 Enviei para: ":"💱 Recebi de: "}{p.label}</option>)}</optgroup>
          </select>
          {!it.mov&&!it.regraId&&regraEm!==i&&<button aria-label={"Criar regra para "+it.descricao} onClick={()=>setRegraEm(i)} style={{border:`1px solid ${D.border2}`,background:"none",color:D.text2,borderRadius:6,padding:"5px 8px",fontSize:11,cursor:"pointer",flexShrink:0}}>+ regra</button>}
        </div>
        {it.regraId&&!it.mov&&(()=>{const r=regras.find(x=>x.id===it.regraId);return r&&<p style={{margin:"4px 0 0 26px",fontSize:11,color:D.green}}>🏷 Pela regra “{r.texto}”</p>;})()}
        {regraEm===i&&!it.mov&&<div style={{margin:"8px 0 0"}}><FormRegra key={it.tipo+it.categoria} ini={{tipo:it.tipo,texto:textoDeRegra(it),categoria:it.categoria}} transacoes={txsPerfil} itens={novos.filter(x=>!x.it.mov&&(x.i===i||!x.it.manual)).map(x=>x.it)} banco={banco} bancos={bancos} catD={catD} catR={catR} onCancelar={()=>setRegraEm(null)} onSalvar={r=>{onRegra(r,i);setRegraEm(null);}}/></div>}
        {it.mov?.alvo.startsWith("p:")&&(()=>{const p=PROFILES.find(x=>x.id===it.mov.alvo.slice(2)),bs=allData[p.id]?.bancos||[],sai=it.tipo==="despesa",cp={fontSize:11,color:D.text3,minWidth:0};
          return <div style={{margin:"6px 0 0 26px"}}>
            <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:8}}>
              <label style={cp}>{sai?"Chegou":"Saiu"} ({p.currency})<input type="number" inputMode="decimal" step="0.01" value={it.mov.valor} onChange={e=>mudaMov(i,it,{valor:e.target.value})} style={{marginTop:2,padding:"5px 8px"}}/></label>
              <label style={cp}>Conta em {p.label}<select value={it.mov.banco} onChange={e=>mudaMov(i,it,{banco:e.target.value})} style={{marginTop:2,padding:"5px 8px",border:`1px solid ${+it.mov.valor>0&&!it.mov.banco&&bs.length?D.gold:D.border2}`}}><option value="">{bs.length?"— escolha —":"nenhuma cadastrada"}</option>{bs.map(b=><option key={b.id} value={b.id}>{b.nome}</option>)}</select></label>
              {sai&&<label style={cp}>Taxa incluída ({currency})<input type="number" inputMode="decimal" step="0.01" value={it.mov.taxa} placeholder="opcional" onChange={e=>mudaMov(i,it,{taxa:e.target.value})} style={{marginTop:2,padding:"5px 8px"}}/></label>}
            </div>
            {!(+it.mov.valor>0)&&<p style={{margin:"4px 0 0",fontSize:11,color:D.gold}}>Sem o valor em {p.currency}, só esta conta é lançada; {p.label} não muda.</p>}
            {+it.mov.taxa>=it.valor&&<p style={{margin:"4px 0 0",fontSize:11,color:D.gold}}>A taxa precisa ser menor que o valor; do jeito que está, será ignorada.</p>}
          </div>;})()}
        {it.mov?.alvo.startsWith("b:")&&(()=>{const b=bancos.find(x=>x.id===it.mov.alvo.slice(2)),t=acharOutraPonta(txsPerfil,{...it,bancoId:b?.id});return <p style={{margin:"4px 0 0 26px",fontSize:11,color:D.blue}}>{t?`Vou ligar com “${t.descricao}” de ${dBR(t.data)}, que já está em ${b?.nome}.`:`Lanço também a ${it.tipo==="despesa"?"entrada":"saída"} em ${b?.nome}.`}</p>;})()}
        {it.incluir&&(()=>{const s=sugestao(it);return s&&<button onClick={()=>escolher(i,it,"b:"+s.b.id)} style={{margin:"5px 0 0 26px",padding:"4px 8px",borderRadius:6,border:`1px solid ${D.blue}66`,background:"none",color:D.blue,cursor:"pointer",fontSize:11,textAlign:"left"}}>↔ Parece transferência: {s.b.nome} tem o mesmo valor em {dBR(s.t.data)}. Tocar para marcar</button>;})()}
        {it.descricaoOrig.toLowerCase()!==it.descricao.toLowerCase()&&<p style={{margin:"4px 0 0 26px",fontSize:10,color:D.text3,overflowWrap:"anywhere"}}>No extrato: {it.descricaoOrig}</p>}
        {it.proprio&&!it.mov&&<p style={{margin:"4px 0 0 26px",fontSize:11,color:D.blue}}>↔ É você mesmo. Se a outra conta está no app, escolha ela na lista acima.</p>}
        {it.recorrenciaId&&<p style={{margin:"4px 0 0 26px",fontSize:11,color:D.purple}}>🔄 Conta como a recorrente “{it.recNome}” deste mês.</p>}
        {it.nivel==="outra"&&<p style={{margin:"4px 0 0 26px",fontSize:11,color:D.gold}}>⚠️ Igual a “{it.match.descricao}” em {bancos.find(b=>b.id===it.match.bancoId)?.nome||"outra conta"}. A conta escolhida acima está certa?</p>}
      </div>)}
    </div>
    {saldoDepois!==null&&(()=>{const d=Math.round((info.saldo-saldoDepois)*100)/100,hoje=info.lanc.dif,pior=Math.abs(d)>Math.abs(hoje)&&!info.lanc.calcula,cor=pior?D.red:d===0?D.green:D.gold,dia=info.lanc.diaSaldo?`em ${dBRcurta(info.lanc.diaSaldo)} `:"";
      return <div style={{padding:"8px 10px",borderRadius:8,background:cor+"14",border:`1px solid ${cor}55`}}>
        {aviso(cor,pior?`✋ Não importe. Sem eles, a diferença para o banco é de ${fmtM(Math.abs(hoje),currency)}; com eles, vai para ${fmtM(Math.abs(d),currency)}. Esse dinheiro já está no app, lançado de outro jeito.`:d===0?`✓ ${inc.length?"Importando estes, o":"O"} saldo ${dia}fica ${fmtM(saldoDepois,currency)}, igual ao banco.`:`${inc.length?"Importando estes, o":"O"} app ${dia}fica com ${fmtM(saldoDepois,currency)} e o banco tem ${fmtM(info.saldo,currency)}. Diferença de ${fmtM(Math.abs(d),currency)}.`)}
        {novoInicial!==null&&aviso(D.text3,<>{info.lanc.nova?"Conta nova no app: o":"O"} saldo inicial {contaApp.saldoInicial?`passa de ${fmtM(contaApp.saldoInicial,currency)} para`:"será"} <b>{fmtM(novoInicial,currency)}</b>, calculado a partir do saldo do banco.</>)}
        {d!==0&&!info.lanc.nova&&onConferir&&<button onClick={onConferir} style={{border:"none",background:"none",color:D.blue,cursor:"pointer",fontSize:12,textDecoration:"underline",padding:0,marginTop:4}}>Achar de onde vem a diferença</button>}
      </div>;})()}
    <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:8,flexWrap:"wrap",fontSize:12}}>
      <span><span style={{color:D.green}}>+{fmtM(soma("receita"),currency)}</span> · <span style={{color:D.red}}>−{fmtM(soma("despesa"),currency)}</span></span>
      {!info.doBanco&&<button onClick={()=>onInverter(null)} style={{border:"none",background:"none",color:trocado?D.gold:D.text3,cursor:"pointer",fontSize:12,textDecoration:"underline"}}>Inverter entradas e saídas</button>}
    </div>
    <div style={{display:"flex",gap:8,justifyContent:"flex-end"}}>
      <Btn outline color={D.text3} onClick={onClose}>Cancelar</Btn>
      {(()=>{const na=itens.filter(x=>x.ajustar).length;return <Btn color={D.green} disabled={!banco||(!inc.length&&!na&&!info.doBanco)||faltaConta} onClick={onConfirmar}>{!banco?"Escolha a conta":info.doBanco&&!inc.length&&!na?"Não importar nenhum":faltaConta?"Escolha a conta do outro país":!inc.length&&na?`Corrigir ${na}`:`Importar ${inc.length}${na?` e corrigir ${na}`:""}`}</Btn>;})()}
    </div>
  </Modal>;
}

// ── Lançamentos Tab ───────────────────────────────────────────────────────────
const ordCat=a=>[...a].sort((x,y)=>x.localeCompare(y,"pt-BR"));
function LancamentosTab({banco,pedidoBanco,fimPedido,recAuto,ligarRecAuto,allData,editarTudo,data,setData,currency,mes,setMes,profileId}){
  const [modal,setModal]=useState(null);const [form,setForm]=useState({});
  const [showNF,setShowNF]=useState(false);const [showExtratoNF,setShowExtratoNF]=useState(false);
  const [newCatD,setNewCatD]=useState("");const [newCatR,setNewCatR]=useState("");
  const [modalRegras,setModalRegras]=useState(false);
  const [modalOrc,setModalOrc]=useState(false);const [orcForm,setOrcForm]=useState({});
  const [modalRec,setModalRec]=useState(false);const [recForm,setRecForm]=useState({});
  const [recAberto,setRecAberto]=useState(false);
  const [quickAberto,setQuickAberto]=useState(()=>lsGet("quick_aberto")==="1");
  const abrirQuick=()=>setQuickAberto(v=>{lsSet("quick_aberto",v?"0":"1");return !v;});
  const [quickValor,setQuickValor]=useState("");
  const [quickOrigem,setQuickOrigem]=useState("Conta Corrente");
  const [quickCat,setQuickCat]=useState("Outros");
  const [quickTipo,setQuickTipo]=useState("despesa");
  const [quickDesc,setQuickDesc]=useState("");const [quickBanco,setQuickBanco]=useState("");
  const [impItens,setImpItens]=useState(null);
  const [impBanco,setImpBanco]=useState("");
  const [impInfo,setImpInfo]=useState(null);const [impLendo,setImpLendo]=useState(false);
  const [nfView,setNfView]=useState(null);
  const [delParc,setDelParc]=useState(null);
  const [busca,setBusca]=useState("");const [fCat,setFCat]=useState("");const [fBanco,setFBanco]=useState("");const [fTipo,setFTipo]=useState("");
  const isAU=profileId==="au";  // AU: ano fiscal 1 jul–30 jun · BR/US: ano-calendário 1 jan–31 dez
  const FY_ATUAL=isAU?(MES_ATUAL>=6?ANO_ATUAL:ANO_ATUAL-1):ANO_ATUAL;
  const [fyPdf,setFyPdf]=useState(FY_ATUAL);
  const impRef=useRef(null);
  const ORIGENS=["Conta Corrente","Pix","TED","DOC","Cartão Débito","Dinheiro"];
  const catD=data.catD||CAT_D_DEF,catR=data.catR||CAT_R_DEF;

  function addCat(tipo,nome){if(!nome.trim())return;setData(d=>({...d,[tipo==="D"?"catD":"catR"]:[...(tipo==="D"?d.catD||CAT_D_DEF:d.catR||CAT_R_DEF),nome.trim()]}));}

  async function exportarNFsPDF(){
    // Fronteira do ano fiscal por STRING. Com new Date(t.data) a nota do
    // primeiro dia do período (1º jul no AU, 1º jan no BR) caía fora em fuso
    // negativo — justamente a borda que o relatório existe para respeitar.
    const ini=isAU?`${fyPdf}-07-01`:`${fyPdf}-01-01`;
    const fim=isAU?`${fyPdf+1}-06-30`:`${fyPdf}-12-31`;
    const itens=nfsComNF.filter(t=>{const d=String(t.data||"");return d>=ini&&d<=fim;}).sort((a,b)=>a.data.localeCompare(b.data));
    if(!itens.length){alert(isAU?`Nenhuma nota fiscal entre 1 jul ${fyPdf} e 30 jun ${fyPdf+1}.`:`Nenhuma nota fiscal no ano ${fyPdf}.`);return;}
    const total=itens.reduce((a,t)=>a+(t.valor||0),0);
    const fyLabel=isAU?`${fyPdf}–${String(fyPdf+1).slice(2)}`:`${fyPdf}`;
    const tituloPeriodo=isAU?`Ano fiscal ${fyLabel}`:`Ano-calendário ${fyLabel}`;
    const subPeriodo=isAU?`Período 1 jul ${fyPdf} – 30 jun ${fyPdf+1}`:`Período 1 jan ${fyPdf} – 31 dez ${fyPdf}`;
    const escH=s=>String(s==null?"":s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;");
    // As URLs assinadas precisam ser resolvidas ANTES de montar o HTML — o
    // documento é gerado de uma vez e não dá para esperar promessa dentro do
    // template. Expiram em 1h, de sobra para imprimir/salvar em PDF.
    const srcs=new Map();
    for(const t of itens){
      if(t.nfImg)srcs.set(t.id,t.nfImg);
      else if(t.nfPath){const u=await urlAssinada(t.nfPath,3600).catch(()=>null);if(u)srcs.set(t.id,u);}
    }
    const lista=itens.map(t=>`<tr><td>${escH(t.data)}</td><td>${escH(t.descricao)}</td><td>${escH(t.categoria)}</td><td style="text-align:right">${fmtM(t.valor,currency)}</td><td style="text-align:center">${srcs.has(t.id)?"✓":"—"}</td></tr>`).join("");
    const paginas=itens.map(t=>`<div class="nf">
      <h2>${escH(t.descricao||"Nota fiscal")}</h2>
      <table class="meta"><tr><td>Data</td><td>${escH(t.data)}</td></tr><tr><td>Categoria</td><td>${escH(t.categoria)}</td></tr><tr><td>Valor</td><td>${fmtM(t.valor,currency)}</td></tr></table>
      ${srcs.has(t.id)?`<img src="${escH(srcs.get(t.id))}"/>`:'<p class="sem">Sem foto — lançamento manual</p>'}
    </div>`).join("");
    const html=`<!doctype html><html><head><meta charset="utf-8"><title>NFs ${tituloPeriodo}</title>
<style>body{font-family:system-ui,Arial,sans-serif;color:#111;margin:0;padding:24px}h1{font-size:18px;margin:0 0 4px}h2{font-size:15px;margin:0 0 8px}.cover{margin-bottom:8px}.nf{page-break-before:always;padding-top:8px}.nf img{max-width:100%;max-height:760px;object-fit:contain;border:1px solid #ccc;border-radius:6px;margin-top:8px}table.meta{border-collapse:collapse;font-size:13px;margin-bottom:6px}table.meta td{border:1px solid #ddd;padding:4px 10px}table.meta td:first-child{color:#666;font-weight:600}.sem{color:#999;font-style:italic}table.lista{width:100%;border-collapse:collapse;font-size:12px;margin-top:10px}table.lista th,table.lista td{border-bottom:1px solid #eee;padding:5px 8px;text-align:left}table.lista th{background:#f4f4f4}</style>
</head><body>
<div class="cover">
<h1>🧾 Notas Fiscais — ${tituloPeriodo}</h1>
<p style="font-size:12px;color:#666">${subPeriodo} · Gerado em ${new Date().toLocaleString("pt-BR")} · ${itens.length} nota(s) · Total ${fmtM(total,currency)}</p>
<table class="lista"><thead><tr><th>Data</th><th>Estabelecimento</th><th>Categoria</th><th style="text-align:right">Valor</th><th style="text-align:center">Foto</th></tr></thead><tbody>${lista}</tbody></table>
</div>
${paginas}
<script>window.onload=function(){window.print();}</script>
</body></html>`;
    const w=window.open("","_blank");
    if(!w){alert("Permita pop-ups neste site para gerar o PDF.");return;}
    w.document.write(html);w.document.close();
  }
  const txMes=data.transacoes.filter(t=>mesDe(t.data)===mesKeyDe(ANO_ATUAL,mes));

  // Lançamento manual igual a um que já existe (mesmo dia, tipo, valor e conta)
  function confirmaRepetido(t){
    const x=acharIgual(t,data.transacoes);
    return !x||window.confirm(`⚠️ Já existe um lançamento igual neste dia:\n\n${x.descricao} — ${fmtM(x.valor,currency)}\n\nLançar mesmo assim?`);
  }
  function saveQuick(){
    const v=parseFloat(quickValor);if(!v)return;
    if(data.bancos.length===0){alert("Cadastre um banco primeiro!");return;}
    const banco=data.bancos.find(b=>b.id===quickBanco)||data.bancos[0];
    const t={id:uid(),tipo:quickTipo,descricao:(quickDesc.trim()||`${quickOrigem}`),valor:v,
      categoria:quickCat||(quickTipo==="receita"?catR[0]:catD[0]),
      data:hojeLocal(),bancoId:banco.id,
      nfImg:null,nfManual:false};
    if(!confirmaRepetido(t))return;
    setData(d=>({...d,transacoes:[...d.transacoes,t]}));
    setQuickValor("");setQuickDesc("");
  }

  function saveT(){
    if(!form.bancoId&&data.bancos.length>0){alert("Selecione um banco!");return;}
    const valorNum=parseFloat(form.valor)||0;
    if(valorNum<=0){alert("⚠️ O valor precisa ser maior que zero.\n\nDica: confira se você digitou o número no campo VALOR (e não no campo Descrição).");return;}
    const np=(profileId==="br"&&!form.editId&&(form.tipo||"despesa")!=="receita")?Math.max(1,parseInt(form.parcelas)||1):1;
    if(np>1){
      const grupo=uid();
      const desc=form.descricao||"Compra parcelada";
      const cat=form.categoria||catD[0];
      const inicio=form.data||hojeLocal();
      const novas=[];
      for(let k=0;k<np;k++){
        const dstr=parcelaData(inicio,k);           // testado em calc.mjs
        const val=parcelaValor(valorNum,np,k);      // testado em calc.mjs
        novas.push({id:uid(),tipo:"despesa",descricao:`${desc} (${k+1}/${np})`,valor:val,categoria:cat,data:dstr,bancoId:form.bancoId||null,nfImg:k===0?(form.nfImg||null):null,nfPath:k===0?(form.nfPath||null):null,nfManual:false,parceladoId:grupo});
      }
      setData(d=>({...d,transacoes:[...d.transacoes,...novas]}));
      setModal(null);setForm({});
      return;
    }
    const t={...(form.editId?data.transacoes.find(x=>x.id===form.editId):null),id:form.editId||uid(),tipo:form.tipo||"despesa",descricao:form.descricao||"Sem descrição",
      valor:valorNum,categoria:form.categoria||(form.tipo==="receita"?catR[0]:catD[0]),
      data:form.data||hojeLocal(),bancoId:form.bancoId||null,
      nfImg:form.nfImg||null,nfPath:form.nfPath||null,nfPendente:form.nfPendente||false,nfManual:form.nfManual||false};
    if(!form.editId&&!confirmaRepetido(t))return;
    setData(d=>({...d,transacoes:form.editId?d.transacoes.map(x=>x.id===form.editId?t:x):[...d.transacoes,t]}));
    setModal(null);setForm({});
  }

  // Do banco conectado: mesma tela de revisão do arquivo de extrato
  function abrirDoBanco(lanc,conta){
    const apelido=criarApelidos(data.transacoes);
    const itens=lanc.itens.map(t=>{const nome=apelido(t);return {...t,...(nome?{descricao:nome}:{})};});
    setImpInfo({doBanco:conta.id,saldo:lanc.saldoBanco,lanc});setImpBanco(conta.id);
    // Se importar afasta do saldo do banco, nada vem marcado
    setImpItens(marcarImport(itens,conta.id).map(x=>lanc.avisar?x:{...x,incluir:false}));
  }
  useEffect(()=>{if(pedidoBanco&&profileId==="br"){abrirDoBanco(pedidoBanco.lanc,pedidoBanco.conta);fimPedido();}},[pedidoBanco,profileId]);
  const doBanco=profileId==="br"&&banco?.r?.bancos?analise(banco.r,data,null).conexoes.map(c=>({c,lanc:lancDe(c,data)})).filter(x=>x.lanc):[];
  function abrirImport(){
    if(data.bancos.length===0){alert("Cadastre um banco primeiro na aba Bancos!");return;}
    impRef.current?.click();
  }
  async function lerArquivo(e){
    const file=e.target.files[0];e.target.value="";if(!file)return;
    setImpLendo(true);
    try{
      const buf=await file.arrayBuffer();
      const ordem=profileId==="us"?"mdy":"dmy";
      const ehPDF=/\.pdf$/i.test(file.name)||decodificar(buf.slice(0,5))==="%PDF-";
      let txs,info={},texto;
      if(ehPDF){
        const paginas=await lerPDF(buf);
        texto=paginas.flat().map(l=>l.t).join("\n");
        if(texto.replace(/\s/g,"").length<40){alert("Este PDF é uma imagem (escaneado ou foto), sem texto para ler.\n\nBaixe o extrato direto do app ou site do banco, em PDF, OFX ou CSV.");return;}
        const r=parsePDF(paginas,{ordem});txs=r.txs;info=r;
      }else{
        texto=decodificar(buf);
        txs=/\.ofx$/i.test(file.name)||/<STMTTRN>|<OFX>/i.test(texto)?parseOFX(texto):parseCSV(texto,{ordem});
      }
      if(!txs.length){alert("Não encontrei lançamentos nesse arquivo. Se o seu banco oferecer, tente exportar em OFX ou CSV — e me mande este arquivo para eu ensinar o formato ao app.");return;}
      const cabec=texto.slice(0,2500)+" "+file.name;
      const doTipo=data.bancos.filter(b=>(b.tipo==="cartão")===!!info.fatura);
      const banco=sugerirBanco(cabec,doTipo.length?doTipo:data.bancos);
      const apelido=criarApelidos(data.transacoes);
      const itens=txs.map(t=>{const nome=apelido(t);return {...t,...(nome?{descricao:nome}:{})};});
      setImpInfo({arquivo:file.name,pdf:ehPDF,conf:info.conf||null,fatura:!!info.fatura,ignoradas:info.ignoradas||[]});
      setImpBanco(banco);setImpItens(marcarImport(itens,banco));
    }catch(err){
      if(err?.message!=="cancelado"){console.error("[extrato]",err);alert("Não consegui ler este arquivo ("+(err?.message||err)+").");}
    }finally{setImpLendo(false);}
  }
  // Repetido (certo ou provável) entra DESMARCADO; igual em outra conta é só aviso.
  // `antes` = preserva a escolha manual de quem não mudou de situação.
  function marcarImport(lista,banco,antes){
    const itens=categorizarItens(lista,{transacoes:data.transacoes,regras:data.regrasImportacao,bancoId:banco,catD,catR,ignorar:CAT_INTERNAS});
    return casarRecorrencias(conciliar(itens,data.transacoes,banco),data.recorrencias,data.transacoes,banco).map((n,i)=>({...n,ajustar:false,
      incluir:antes&&antes[i].nivel===n.nivel?antes[i].incluir:!(n.nivel==="certa"||n.nivel==="provavel")}));
  }
  function inverterTipo(quais){ // Set de índices, ou null = todos
    setImpItens(arr=>marcarImport(arr.map((x,i)=>{
      if(quais&&!quais.has(i))return x;
      // a categoria escolhida era do outro tipo: volta a ser automática
      return {...x,tipo:x.tipo==="receita"?"despesa":"receita",manual:false,sinalIncerto:false};
    }),impBanco,arr));
  }
  // Regra criada na revisão: vale já para esta importação (menos o que foi escolhido à mão em outra linha)
  function regraNaRevisao(r,i){
    setData(d=>({...d,regrasImportacao:salvarRegra(d.regrasImportacao,r)}));
    const todas=salvarRegra(data.regrasImportacao,r);
    setImpItens(arr=>arr.map((x,k)=>{
      if(x.mov||(x.manual&&k!==i))return x;
      const g=acharRegra(todas,x,impBanco,x.tipo==="receita"?catR:catD);
      return g?{...x,categoria:g.categoria,autoCat:true,regraId:g.id,manual:false}:x;
    }));
  }
  function confirmarImport(){
    const itens=impItens.filter(i=>i.incluir||i.ajustar);
    if((!itens.length&&!impInfo?.doBanco)||!impBanco)return;
    // Do banco: o que ficou desmarcado não volta a ser sugerido
    if(impInfo?.doBanco){
      const nao=impItens.filter(i=>!i.incluir&&!i.ajustar&&i.nivel!=="certa").map(i=>i.fitid);
      setData(d=>({...d,bancoLancFora:[...new Set([...(d.bancoLancFora||[]),...nao])].slice(-500)}));
      if(!itens.length){setImpItens(null);setImpInfo(null);return;}
    }
    const op={uid,rotulos:Object.fromEntries(PROFILES.map(p=>[p.id,p.label]))};
    const r=aplicarImportacao(allData,profileId,impBanco,itens,op); // só para o resumo
    // Recalcula sobre o estado ATUAL: a nuvem pode ter trazido algo nesse meio-tempo
    const lanc=impInfo?.doBanco===impBanco?impInfo.lanc:null;
    editarTudo(all=>{const n=aplicarImportacao(all,profileId,impBanco,itens,op).all;return lanc?{...n,[profileId]:fecharDoBanco(n[profileId],impBanco,lanc)}:n;});
    setImpItens(null);setImpInfo(null);
    // Vai para o mês mais recente importado: sem isto, extrato de outro mês
    // entrava certo e parecia ter sumido.
    const chaves=Object.keys(r.meses).sort();
    if(chaves.length){const [a,m]=chaves[chaves.length-1].split("-").map(Number),idx=(a-ANO_ATUAL)*12+m-1;if(MESES_OPC.includes(idx))setMes(idx);}
    alert([`✅ ${r.novos} lançamento${r.novos!==1?"s":""} importado${r.novos!==1?"s":""}.`,
      chaves.map(k=>`${k.split("-").reverse().join("/")}: ${r.meses[k]}`).join("\n"),
      r.pontas?`↔ ${r.pontas} transferência${r.pontas!==1?"s":""} lançada${r.pontas!==1?"s":""} também na outra conta.`:"",
      r.ajustados?`✏️ ${r.ajustados} valor${r.ajustados!==1?"es corrigidos":" corrigido"} pelo do banco.`:"",
      r.ligadas?`↔ ${r.ligadas} ligada${r.ligadas!==1?"s":""} a lançamento que já existia na outra conta.`:""].filter(Boolean).join("\n\n"));
  }
  const ancoraOrc=data.ancoraCiclo||ancoraSugerida(data.recorrencias);
  function saveOrc(){
    const cat=orcForm.categoria||catD[0];
    const val=parseFloat(orcForm.valor)||0;
    if(val<=0){alert("Defina um limite maior que zero.");return;}
    const periodo=orcForm.periodo||"mensal",ancora=orcForm.ancora||ancoraOrc;
    if(periodo!=="mensal"&&!ancora){alert("Escolha o dia do pagamento.");return;}
    setData(d0=>{
      const d=periodo==="mensal"?d0:{...d0,ancoraCiclo:ancora},lista=d.orcamentos||[];
      // edição direta de um item existente (clicou no ✏️)
      if(orcForm.editId) return {...d,orcamentos:lista.map(x=>x.id===orcForm.editId?{...x,categoria:cat,valor:val,periodo}:x)};
      // sem editId: se já existe orçamento dessa categoria, ATUALIZA (não duplica)
      const existe=lista.find(x=>x.categoria===cat);
      if(existe) return {...d,orcamentos:lista.map(x=>x.categoria===cat?{...x,valor:val,periodo}:x)};
      return {...d,orcamentos:[...lista,{id:uid(),categoria:cat,valor:val,periodo}]};
    });
    setOrcForm({});
  }
  function saveRec(){
    const recAnt=recForm.editId?(data.recorrencias||[]).find(x=>x.id===recForm.editId):null;
    const ini=recForm.inicio||null;
    // Com "primeira parcela" escolhida, dia/dia-da-semana vêm DA DATA (fonte única)
    const diaDeIni=ini?parseInt(ini.slice(8,10)):null;
    const dsemDeIni=ini?new Date(ini+"T00:00:00").getDay():null;
    const r={id:recForm.editId||uid(),tipo:recForm.tipo||"despesa",descricao:recForm.descricao||"",valor:parseFloat(recForm.valor)||0,categoria:recForm.categoria||catD[0],frequencia:recForm.frequencia||"mensal",dia:ini?diaDeIni:(parseInt(recForm.dia)||1),diaSemana:ini?dsemDeIni:(recForm.diaSemana!=null?parseInt(recForm.diaSemana):1),inicio:ini,bancoId:recForm.bancoId||null,criadaEm:recAnt?(recAnt.criadaEm||null):hojeLocal(),ultimoLanc:recAnt&&(recAnt.inicio||null)===ini?(recAnt.ultimoLanc||null):null};if(!(r.valor>0)){alert("O valor precisa ser maior que zero.");return;}setData(d=>({...d,recorrencias:recForm.editId?(d.recorrencias||[]).map(x=>x.id===recForm.editId?r:x):[...(d.recorrencias||[]),r]}));setModalRec(false);setRecForm({});}
  const nfsComNF=data.transacoes.filter(t=>temNF(t)||t.nfManual);

  const nfFileRef=useRef(null);
  function handleNFFile(e){
    const file=e.target.files[0];if(!file)return;
    const reader=new FileReader();
    reader.onload=ev=>setForm(f=>({...f,nfImg:ev.target.result,nfManual:false}));
    reader.readAsDataURL(file);
  }

  return <div style={{display:"flex",flexDirection:"column",gap:"1rem"}}>
    {nfView&&<div onClick={()=>setNfView(null)} style={{position:"fixed",inset:0,background:"rgba(0,0,0,0.9)",display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",gap:14,zIndex:300,padding:16,cursor:"zoom-out"}}>
      <img src={nfView} onClick={e=>e.stopPropagation()} style={{maxWidth:"100%",maxHeight:"80vh",objectFit:"contain",borderRadius:8,cursor:"default"}}/>
      <button onClick={e=>{e.stopPropagation();fetch(nfView).then(r=>r.blob()).then(b=>{const u=URL.createObjectURL(b);const a=document.createElement("a");a.href=u;a.download="nota-fiscal-"+Date.now()+(b.type==="image/png"?".png":".jpg");a.click();setTimeout(()=>URL.revokeObjectURL(u),1000);}).catch(()=>{});}} style={{padding:"9px 18px",borderRadius:8,border:"none",background:D.green,color:"#000",fontSize:13,fontWeight:600,cursor:"pointer"}}>⬇️ Baixar imagem</button>
      <button onClick={()=>setNfView(null)} style={{position:"absolute",top:16,right:16,width:40,height:40,borderRadius:20,border:"none",background:"rgba(255,255,255,0.15)",color:"#fff",fontSize:20,cursor:"pointer"}}>✕</button>
    </div>}
    {showNF&&<NFModal currency={currency} onClose={()=>setShowNF(false)} onSave={dados=>{setForm(f=>({...f,...dados,tipo:"despesa"}));setShowNF(false);setModal("tx");}}/>}

    {impItens&&<RevisarImport itens={impItens} setItens={setImpItens} info={impInfo||{}} banco={impBanco} bancos={data.bancos} catD={catD} catR={catR} currency={currency}
      allData={allData} profileId={profileId} onBanco={v=>{setImpBanco(v);setImpItens(arr=>marcarImport(arr.map(x=>x.mov?.alvo==="b:"+v?{...x,mov:null}:x),v));}} onInverter={inverterTipo}
      onClose={()=>{setImpItens(null);setImpInfo(null);}} onConfirmar={confirmarImport} onConferir={()=>{const cx=doBanco.find(x=>x.c.conta.id===impInfo.doBanco)?.c.id;setImpItens(null);setImpInfo(null);banco.conferir(cx);}} regras={data.regrasImportacao||[]} onRegra={regraNaRevisao}/>}
    {modalRegras&&<RegrasModal regras={data.regrasImportacao||[]} setData={setData} transacoes={data.transacoes} bancos={data.bancos} catD={catD} catR={catR} onClose={()=>setModalRegras(false)}/>}

    <Card style={{border:`1px solid ${D.gold}44`}}>
      <button onClick={abrirQuick} aria-expanded={quickAberto} style={{display:"flex",justifyContent:"space-between",alignItems:"center",width:"100%",background:"none",border:"none",cursor:"pointer",padding:0,marginBottom:quickAberto?8:0,fontSize:13,fontWeight:700,color:D.gold,textAlign:"left"}}><span>⚡ Lançamento rápido — caiu no banco</span><span style={{fontSize:11}}>{quickAberto?"▲ fechar":"▼ abrir"}</span></button>
      {quickAberto&&<>
      <div style={{display:"flex",gap:4,marginBottom:8}}>
        {["despesa","receita"].map(t=><button key={t} onClick={()=>setQuickTipo(t)} style={{flex:1,padding:"6px",borderRadius:8,border:"none",cursor:"pointer",fontSize:12,fontWeight:quickTipo===t?700:400,background:quickTipo===t?(t==="despesa"?D.red:D.green):"transparent",color:quickTipo===t?"#fff":D.text3}}>{t==="despesa"?"↓ Saída":"↑ Entrada"}</button>)}
      </div>
      <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:8,marginBottom:8}}>
        <label style={{fontSize:12,color:D.text3}}>Valor ({currency})
          <input type="number" value={quickValor} onChange={e=>setQuickValor(e.target.value)}
            onKeyDown={e=>e.key==="Enter"&&saveQuick()}
            placeholder="0,00" style={{marginTop:4}}/>
        </label>
        <label style={{fontSize:12,color:D.text3}}>Origem
          <select value={quickOrigem} onChange={e=>setQuickOrigem(e.target.value)} style={{marginTop:4}}>
            {ORIGENS.map(o=><option key={o}>{o}</option>)}
          </select>
        </label>
      </div>
      <label style={{fontSize:12,color:D.text3,display:"block",marginBottom:8}}>Descrição (opcional)
        <input value={quickDesc} onChange={e=>setQuickDesc(e.target.value)} onKeyDown={e=>e.key==="Enter"&&saveQuick()} placeholder="Ex: Woolworths, Uber…" style={{marginTop:4}}/>
      </label>
      <div style={{display:"grid",gridTemplateColumns:data.bancos.length>0?"1fr 1fr":"1fr",gap:8,marginBottom:8}}>
      <label style={{fontSize:12,color:D.text3,display:"block",minWidth:0}}>Categoria
        <select value={quickCat} onChange={e=>setQuickCat(e.target.value)} style={{marginTop:4}}>
          {ordCat(quickTipo==="receita"?catR:catD).map(c=><option key={c}>{c}</option>)}
        </select>
      </label>
      {data.bancos.length>0&&<label style={{fontSize:12,color:D.text3,display:"block",minWidth:0}}>Banco
        <select value={quickBanco||data.bancos[0].id} onChange={e=>setQuickBanco(e.target.value)} style={{marginTop:4}}>{data.bancos.map(b=><option key={b.id} value={b.id}>{b.nome}</option>)}</select>
        <span style={{fontSize:10,color:D.text3}}>data de hoje: {hoje.toLocaleDateString("pt-BR")}</span>
      </label>}
      </div>
      <Btn onClick={saveQuick} color={D.gold} style={{width:"100%"}}>Lançar agora</Btn>
      </>}
    </Card>

    <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(150px,1fr))",gap:8}}>
      <Btn onClick={()=>{setModal("tx");setForm({});}}>+ Lançamento completo</Btn>
      <Btn onClick={abrirImport} disabled={impLendo} outline>{impLendo?"Lendo arquivo…":"📥 Importar extrato"}</Btn>
      {doBanco.map(({c,lanc})=><Fragment key={c.id}>
        <Btn outline onClick={()=>lanc.novos.length?abrirDoBanco(lanc,c.conta):alert(`Nada novo em ${c.conta.nome}.${lanc.ultima?` O banco mandou lançamentos até ${dBRcurta(lanc.ultima)}.`:""}${lanc.processando.length?` ${lanc.processando.length} ainda em processamento.`:""}\n\nO que é mais novo entra na próxima atualização, uma vez por dia.`)}>🏦 Trazer de {c.conta.nome}{lanc.avisar?` (${lanc.novos.length})`:""}</Btn>
        {lanc.dif!==0&&!lanc.nova&&<Btn outline onClick={()=>banco.conferir(c.id)}>🔎 Conferir {c.conta.nome}</Btn>}
      </Fragment>)}
      <Btn onClick={()=>setShowNF(true)} color={D.text2} outline sm>📷 Nota fiscal com IA</Btn>
      <Btn onClick={()=>{setModalOrc(true);setOrcForm({});}} color={D.text2} outline sm>🎯 Orçamento</Btn>
      <Btn onClick={()=>setModalRegras(true)} color={D.text2} outline sm>🏷 Regras de categoria</Btn>
      <Btn onClick={()=>{setModalRec(true);setRecForm({});}} color={D.text2} outline sm>🔄 Nova recorrência</Btn>
      {nfsComNF.length>0&&<Btn onClick={()=>setShowExtratoNF(true)} color={D.text2} outline sm>🧾 Notas para IR ({nfsComNF.length})</Btn>}
    </div>
    <input ref={impRef} type="file" accept=".pdf,.ofx,.csv,.txt,application/pdf,text/csv" onChange={lerArquivo} style={{display:"none"}}/>

    {showExtratoNF&&<Card>
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:10}}>
        <p style={{fontSize:14,fontWeight:700,color:D.text}}>🧾 Notas Fiscais para IR</p>
        <div style={{display:"flex",gap:8,alignItems:"center",flexWrap:"wrap"}}>
          <select value={fyPdf} onChange={e=>setFyPdf(+e.target.value)} style={{fontSize:11,padding:"4px 6px"}}>
            {[FY_ATUAL,FY_ATUAL-1,FY_ATUAL-2].map(y=><option key={y} value={y}>{isAU?`Ano fiscal ${y}–${String(y+1).slice(2)}`:`Ano ${y}`}</option>)}
          </select>
          <Btn sm color={D.blue} onClick={exportarNFsPDF}>{isAU?"📄 PDF ano fiscal":"📄 PDF do ano"}</Btn>
          <Btn sm color={D.green} onClick={()=>{const csv=["Data,Descrição,Categoria,Valor,Tipo",...nfsComNF.map(t=>`${t.data},"${t.descricao}",${t.categoria},${t.valor},${temNF(t)?"Foto":"Manual"}`)].join("\n");const b=new Blob([csv],{type:"text/csv"});const u=URL.createObjectURL(b);const a=document.createElement("a");a.href=u;a.download="NFs_IR.csv";a.click();}}>⬇️ CSV</Btn>
          <button onClick={()=>setShowExtratoNF(false)} style={{border:"none",background:"none",cursor:"pointer",color:D.text3,fontSize:18}}>✕</button>
        </div>
      </div>
      <div style={{overflowX:"auto"}}><table style={{width:"100%",borderCollapse:"collapse",fontSize:12}}>
        <thead><tr style={{background:D.bg3}}>
          <th style={{padding:"8px",textAlign:"left",color:D.text3}}>Data</th>
          <th style={{padding:"8px",textAlign:"left",color:D.text3}}>Descrição</th>
          <th style={{padding:"8px",textAlign:"left",color:D.text3}}>Cat.</th>
          <th style={{padding:"8px",textAlign:"right",color:D.text3}}>Valor</th>
          <th style={{padding:"8px",textAlign:"center",color:D.text3}}>NF</th>
        </tr></thead>
        <tbody>{nfsComNF.map(t=><tr key={t.id} style={{borderBottom:`1px solid ${D.border}`}}>
          <td style={{padding:"8px",color:D.text2}}>{t.data}</td>
          <td style={{padding:"8px",color:D.text}}>{t.descricao}</td>
          <td style={{padding:"8px"}}><Badge color={D.purple}>{t.categoria}</Badge></td>
          <td style={{padding:"8px",textAlign:"right",color:D.red,fontWeight:600}}>{fmtM(t.valor,currency)}</td>
          <td style={{padding:"8px",textAlign:"center"}}>
            {temNF(t)
              ?<NfMini t={t} size={32} onVer={setNfView}/>
              :<span style={{fontSize:10,color:D.text3}}>Manual</span>}
          </td>
        </tr>)}</tbody>
      </table>
      <p style={{fontSize:11,color:D.text3,marginTop:6}}>Total: <strong style={{color:D.red}}>{fmtM(nfsComNF.reduce((a,b)=>a+b.valor,0),currency)}</strong></p></div>
    </Card>}

    {data.recorrencias?.length>0&&<Card>
      <button onClick={()=>setRecAberto(v=>!v)} aria-expanded={recAberto} style={{display:"flex",justifyContent:"space-between",alignItems:"center",width:"100%",background:"none",border:"none",cursor:"pointer",padding:0,marginBottom:recAberto?8:0,fontSize:13,fontWeight:700,color:D.text,textAlign:"left"}}><span>🔄 Recorrentes ({data.recorrencias.length})</span><span style={{fontSize:11,color:D.text3}}>{recAuto?"automático ligado · ":""}{recAberto?"▲ fechar":"▼ abrir"}</span></button>
      {recAberto&&<>
      <label style={{display:"flex",alignItems:"center",gap:10,padding:"8px 10px",marginBottom:8,borderRadius:8,border:`1px solid ${recAuto?D.green+"66":D.border2}`,cursor:"pointer"}}>
        <input type="checkbox" checked={!!recAuto} onChange={e=>ligarRecAuto(e.target.checked)} style={{width:20,height:20,flexShrink:0}}/>
        <span style={{fontSize:12,color:D.text}}>Lançar automaticamente no dia<span style={{display:"block",fontSize:11,color:D.text3}}>{recAuto?`Ligado desde ${recAuto.split("-").reverse().join("/")}, nos três países.`:"Desligado: o app só mostra a lista para você confirmar."}</span></span>
      </label>
      {data.recorrencias.map(r=><div key={r.id} style={{display:"flex",justifyContent:"space-between",alignItems:"center",padding:"7px 10px",background:D.bg3,borderRadius:8,fontSize:12,marginBottom:4}}>
        <span style={{color:D.text2}}>{r.descricao} <span style={{color:D.text3,fontSize:10}}>{r.frequencia==="semanal"?`toda ${["dom","seg","ter","qua","qui","sex","sáb"][r.diaSemana!=null?r.diaSemana:1]}`:r.frequencia==="quinzenal"?`a cada 2 sem · ${["dom","seg","ter","qua","qui","sex","sáb"][r.diaSemana!=null?r.diaSemana:1]}`:`dia ${r.dia}`}</span></span>
        <div style={{display:"flex",gap:8,alignItems:"center"}}><span style={{fontWeight:700,color:r.tipo==="receita"?D.green:D.red}}>{r.tipo==="receita"?"+":"-"}{fmtM(r.valor,currency)}</span><button onClick={()=>{setRecForm({editId:r.id,tipo:r.tipo,descricao:r.descricao,valor:String(r.valor),categoria:r.categoria,frequencia:r.frequencia||"mensal",dia:r.dia,diaSemana:r.diaSemana,inicio:r.inicio||"",bancoId:r.bancoId});setModalRec(true);}} style={{border:"none",background:"none",cursor:"pointer",color:D.text3,fontSize:12}}>✏️</button><button onClick={()=>setData(d=>({...d,recorrencias:(d.recorrencias||[]).filter(x=>x.id!==r.id)}))} style={{border:"none",background:"none",cursor:"pointer",color:D.red,fontSize:12}}>🗑</button></div>
      </div>)}
      </>}
    </Card>}
    {data.bancos.length===0&&<div style={{background:D.red+"22",border:`1px solid ${D.red}44`,borderRadius:10,padding:"10px 14px",fontSize:12,color:D.red}}>⚠️ Cadastre um banco primeiro.</div>}
    <Card style={{padding:"0.7rem 1rem"}}>
      <div style={{display:"flex",gap:8,flexWrap:"wrap",alignItems:"center"}}>
        <input placeholder="🔎 Buscar descrição, categoria ou valor…" value={busca} onChange={e=>setBusca(e.target.value)} style={{flex:"2 1 190px",padding:"7px 10px",fontSize:12}}/>
        <select value={fTipo} onChange={e=>setFTipo(e.target.value)} style={{width:"auto",flex:"0 1 auto",padding:"6px 8px",fontSize:11}}><option value="">Tudo</option><option value="receita">Receitas</option><option value="despesa">Despesas</option></select>
        <select value={fCat} onChange={e=>setFCat(e.target.value)} style={{width:"auto",flex:"0 1 auto",padding:"6px 8px",fontSize:11}}><option value="">Categoria</option>{[...new Set(txMes.map(t=>t.categoria).filter(Boolean))].sort().map(c=><option key={c} value={c}>{c}</option>)}</select>
        {data.bancos.length>0&&<select value={fBanco} onChange={e=>setFBanco(e.target.value)} style={{width:"auto",flex:"0 1 auto",padding:"6px 8px",fontSize:11}}><option value="">Banco</option>{data.bancos.map(b=><option key={b.id} value={b.id}>{b.nome}</option>)}</select>}
        {(busca||fCat||fBanco||fTipo)&&<button onClick={()=>{setBusca("");setFCat("");setFBanco("");setFTipo("");}} style={{border:"none",background:"none",cursor:"pointer",color:D.text3,fontSize:11}}>✕ limpar</button>}
      </div>
    </Card>
    {(()=>{
      const q=busca.trim().toLowerCase();
      const txVis=txMes.filter(t=>
        (!q||(t.descricao||"").toLowerCase().includes(q)||(t.categoria||"").toLowerCase().includes(q)||String(t.valor).includes(q))
        &&(!fTipo||t.tipo===fTipo)
        &&(!fCat||t.categoria===fCat)
        &&(!fBanco||t.bancoId===fBanco)
      ).sort((a,b)=>b.data.localeCompare(a.data));
      const filtrando=!!(q||fTipo||fCat||fBanco);
      const totV=txVis.reduce((a,t)=>a+(t.tipo==="receita"?t.valor:-t.valor),0);
      return <>
      {filtrando&&txVis.length>0&&<p style={{fontSize:11,color:D.text3,margin:"-6px 0 0"}}>{txVis.length} lançamento{txVis.length===1?"":"s"} · saldo do filtro: <b style={{color:totV>=0?D.green:D.red}}>{totV>=0?"+":""}{fmtM(totV,currency)}</b></p>}
      {txMes.length===0&&<p style={{fontSize:13,color:D.text3}}>Nenhum lançamento neste mês.</p>}
      {txMes.length>0&&txVis.length===0&&<p style={{fontSize:13,color:D.text3}}>Nada encontrado com esses filtros. <button onClick={()=>{setBusca("");setFCat("");setFBanco("");setFTipo("");}} style={{border:"none",background:"none",cursor:"pointer",color:D.blue,fontSize:12}}>limpar</button></p>}
      {txVis.map(t=><Card key={t.id} style={{display:"flex",alignItems:"center",gap:10,padding:"0.75rem 1rem"}}>
      <div style={{width:36,height:36,borderRadius:9,display:"flex",alignItems:"center",justifyContent:"center",background:t.tipo==="receita"?D.green+"22":D.red+"22",fontSize:16,flexShrink:0}}>{t.tipo==="receita"?"↑":"↓"}</div>
      <div style={{flex:1,minWidth:0}}>
        <div style={{display:"flex",alignItems:"center",gap:6}}><p style={{margin:0,fontSize:13,fontWeight:600,color:D.text,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{t.descricao}</p>{temNF(t)&&<NfMini t={t} onVer={setNfView}/>}{!temNF(t)&&t.nfManual&&<span title="NF Manual" style={{fontSize:11}}>📋</span>}</div>
        <p style={{margin:0,fontSize:11,color:D.text3}}>{t.categoria} · {t.data}{t.bancoId?` · 🏦 ${data.bancos.find(b=>b.id===t.bancoId)?.nome||""}`:""}</p>
      </div>
      <span style={{fontWeight:700,color:t.tipo==="receita"?D.green:D.red,fontSize:14,flexShrink:0}}>{t.tipo==="receita"?"+":"-"}{fmtM(t.valor,currency)}</span>
      <div style={{display:"flex",gap:4}}>
        <button onClick={()=>{setModal("tx");setForm({...t,editId:t.id});}} style={{border:"none",background:"none",cursor:"pointer",fontSize:13,color:D.text3}}>✏️</button>
        <button onClick={()=>t.parceladoId?setDelParc(t):setData(d=>({...d,transacoes:d.transacoes.filter(x=>x.id!==t.id)}))} style={{border:"none",background:"none",cursor:"pointer",fontSize:13,color:D.red}}>🗑</button>
      </div>
    </Card>)}
    </>;})()}

    {delParc&&(()=>{
      const grupo=data.transacoes.filter(x=>x.parceladoId===delParc.parceladoId);
      const n=grupo.length;
      const base=(delParc.descricao||"").replace(/\s*\(\d+\/\d+\)\s*$/,"");
      const totalGrupo=grupo.reduce((a,x)=>a+x.valor,0);
      const del=ids=>{setData(d=>({...d,transacoes:d.transacoes.filter(x=>!ids.includes(x.id))}));setDelParc(null);};
      return <Modal title="Apagar compra parcelada" onClose={()=>setDelParc(null)}>
        <p style={{fontSize:13,color:D.text2,lineHeight:1.5,margin:"0 0 4px"}}><b>{base}</b></p>
        <p style={{fontSize:12,color:D.text3,lineHeight:1.5,margin:"0 0 12px"}}>Esta compra tem <b>{n} parcela{n>1?"s":""}</b> (total {fmtM(totalGrupo,currency)}). O que deseja apagar?</p>
        <div style={{display:"flex",flexDirection:"column",gap:8}}>
          <Btn color={D.red} onClick={()=>del(grupo.map(x=>x.id))}>🗑 Apagar todas as {n} parcelas</Btn>
          <Btn outline color={D.text3} onClick={()=>del([delParc.id])}>Apagar só esta parcela ({delParc.descricao.match(/\((\d+\/\d+)\)/)?.[1]||""})</Btn>
          <Btn outline color={D.text3} onClick={()=>setDelParc(null)}>Cancelar</Btn>
        </div>
      </Modal>;
    })()}

    {modal==="tx"&&<Modal title={form.editId?"Editar":"Novo lançamento completo"} onClose={()=>setModal(null)}>
      <label style={{fontSize:12,color:D.text3}}>Tipo<select value={form.tipo||"despesa"} onChange={e=>setForm(f=>({...f,tipo:e.target.value}))} style={{marginTop:4}}><option value="despesa">Despesa</option><option value="receita">Receita</option></select></label>
      <label style={{fontSize:12,color:D.text3}}>Descrição<input value={form.descricao||""} onChange={e=>setForm(f=>({...f,descricao:e.target.value}))} style={{marginTop:4}}/></label>
      <label style={{fontSize:12,color:D.text3}}>Valor ({currency})<input type="number" value={form.valor||""} onChange={e=>setForm(f=>({...f,valor:e.target.value}))} style={{marginTop:4}}/></label>
      <label style={{fontSize:12,color:D.text3}}>Categoria<select value={form.categoria||""} onChange={e=>setForm(f=>({...f,categoria:e.target.value}))} style={{marginTop:4}}>{ordCat(form.tipo==="receita"?catR:catD).map(c=><option key={c}>{c}</option>)}</select></label>
      <div style={{display:"flex",gap:6}}><input placeholder="Nova categoria..." value={form.tipo==="receita"?newCatR:newCatD} onChange={e=>form.tipo==="receita"?setNewCatR(e.target.value):setNewCatD(e.target.value)} style={{flex:1}}/><Btn sm onClick={()=>{addCat(form.tipo==="receita"?"R":"D",form.tipo==="receita"?newCatR:newCatD);form.tipo==="receita"?setNewCatR(""):setNewCatD("");}}>+ Add</Btn></div>
      <label style={{fontSize:12,color:D.text3}}>Data<input type="date" value={form.data||hojeLocal()} onChange={e=>setForm(f=>({...f,data:e.target.value}))} style={{marginTop:4}}/></label>
      {profileId==="br"&&(form.tipo||"despesa")!=="receita"&&!form.editId&&<label style={{fontSize:12,color:D.text3}}>Parcelas (cartão BR)
        <select value={form.parcelas||1} onChange={e=>setForm(f=>({...f,parcelas:+e.target.value}))} style={{marginTop:4}}>
          {Array.from({length:24},(_,i)=>i+1).map(n=><option key={n} value={n}>{n===1?"À vista (1×)":`${n}×`}</option>)}
        </select>
        {(+form.parcelas>1)&&(()=>{const v=parseFloat(form.valor)||0;return v>0?<span style={{display:"block",fontSize:11,color:D.purple,marginTop:4}}>{form.parcelas}× de ~{fmtM(Math.round(v/(+form.parcelas)*100)/100,currency)} · cria {form.parcelas} lançamentos, 1 por mês, marcados (1/{form.parcelas})…</span>:<span style={{display:"block",fontSize:11,color:D.text3,marginTop:4}}>Digite o valor total da compra acima.</span>;})()}
      </label>}
      <label style={{fontSize:12,color:D.text3}}>Banco <span style={{color:D.red}}>*</span><select value={form.bancoId||""} onChange={e=>setForm(f=>({...f,bancoId:e.target.value}))} style={{marginTop:4}}><option value="">Selecione...</option>{data.bancos.map(b=><option key={b.id} value={b.id}>{b.nome}</option>)}</select></label>
      <div style={{borderTop:`1px solid ${D.border}`,paddingTop:10}}>
        <p style={{fontSize:12,color:D.text3,marginBottom:6}}>📎 Nota Fiscal (opcional)</p>
        <input ref={nfFileRef} type="file" accept="image/*" capture="environment" style={{display:"none"}} onChange={handleNFFile}/>
        <div style={{display:"flex",gap:8}}>
          <button onClick={()=>nfFileRef.current.click()} style={{flex:1,padding:"8px",borderRadius:8,border:`1px dashed ${D.border2}`,background:D.bg3,cursor:"pointer",fontSize:12,color:D.text3,textAlign:"center"}}>
            {(form.nfImg||form.nfPath)?"🖼 Trocar foto":"📷 Anexar foto da NF"}
          </button>
          {(form.nfImg||form.nfPath)&&<button onClick={()=>setForm(f=>({...f,nfImg:null,nfPath:null,nfPendente:false}))} style={{padding:"8px 12px",borderRadius:8,border:`1px solid ${D.red}44`,background:"transparent",cursor:"pointer",fontSize:12,color:D.red}}>✕</button>}
        </div>
        {(form.nfImg||form.nfPath)&&<PreviaNF t={form}/>}
        {!(form.nfImg||form.nfPath)&&<p style={{fontSize:10,color:D.text3,marginTop:4}}>Sem foto — aparecerá como lançamento manual no extrato de NFs</p>}
      </div>
      <div style={{display:"flex",gap:8,justifyContent:"flex-end"}}><Btn outline color={D.text3} onClick={()=>setModal(null)}>Cancelar</Btn><Btn onClick={saveT}>Salvar</Btn></div>
    </Modal>}

    {modalOrc&&<Modal title="🎯 Orçamentos" onClose={()=>{setModalOrc(false);setOrcForm({});}}>
      {(data.orcamentos||[]).length>0&&<div style={{marginBottom:12}}>
        <p style={{fontSize:11,color:D.text3,marginBottom:6}}>Orçamentos atuais — ✏️ edita, 🗑 remove:</p>
        <div style={{display:"flex",flexDirection:"column",gap:6}}>
          {(data.orcamentos||[]).map(o=><div key={o.id} style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:8,background:D.bg3,borderRadius:8,padding:"7px 10px",border:orcForm.editId===o.id?`1px solid ${D.gold}`:`1px solid ${D.border}`}}>
            <span style={{fontSize:12,color:D.text2}}>{o.categoria}</span>
            <div style={{display:"flex",alignItems:"center",gap:10}}>
              <span style={{fontSize:12,fontWeight:600,color:D.gold}}>{fmtM(o.valor,currency)}<span style={{color:D.text3,fontWeight:400}}>/{PERIODOS[o.periodo]||"mês"}</span></span>
              <button aria-label={`Editar orçamento de ${o.categoria}`} onClick={()=>setOrcForm({editId:o.id,categoria:o.categoria,valor:String(o.valor),periodo:o.periodo})} style={{border:"none",background:"none",cursor:"pointer",fontSize:13,color:D.text3}}>✏️</button>
              <button onClick={()=>setData(d=>({...d,orcamentos:(d.orcamentos||[]).filter(x=>x.id!==o.id)}))} style={{border:"none",background:"none",cursor:"pointer",fontSize:13,color:D.red}}>🗑</button>
            </div>
          </div>)}
        </div>
        <div style={{borderTop:`1px solid ${D.border}`,margin:"12px 0 0"}}/>
      </div>}
      <p style={{fontSize:12,color:D.text2,fontWeight:600,margin:"0 0 6px"}}>{orcForm.editId?"Editar orçamento":"Novo orçamento"}</p>
      <label style={{fontSize:12,color:D.text3}}>Categoria<select value={orcForm.categoria||""} onChange={e=>setOrcForm(f=>({...f,categoria:e.target.value}))} style={{marginTop:4}}><option value="">Selecione...</option>{ordCat(catD).map(c=><option key={c}>{c}</option>)}</select></label>
      <CamposCiclo form={orcForm} setForm={setOrcForm} ancora={ancoraOrc}/>
      <label style={{fontSize:12,color:D.text3,marginTop:8,display:"block"}}>Limite por {PERIODOS[orcForm.periodo]||"mês"} ({currency})<input type="number" value={orcForm.valor||""} onChange={e=>setOrcForm(f=>({...f,valor:e.target.value}))} style={{marginTop:4}}/>{orcForm.periodo&&orcForm.periodo!=="mensal"&&parseFloat(orcForm.valor)>0&&<span style={{fontSize:11}}>Dá uns {fmtM(salarioMensal(parseFloat(orcForm.valor),orcForm.periodo),currency)} por mês</span>}</label>
      <div style={{display:"flex",gap:8,justifyContent:"flex-end",marginTop:10}}>
        {orcForm.editId&&<Btn outline color={D.text3} onClick={()=>setOrcForm({})}>Cancelar edição</Btn>}
        <Btn outline color={D.text3} onClick={()=>{setModalOrc(false);setOrcForm({});}}>Fechar</Btn>
        <Btn color={D.gold} onClick={saveOrc}>{orcForm.editId?"Atualizar":"Adicionar"}</Btn>
      </div>
    </Modal>}
    {modalRec&&<Modal title={recForm.editId?"Editar recorrência":"Nova recorrência"} onClose={()=>{setModalRec(false);setRecForm({});}}>
      <label style={{fontSize:12,color:D.text3}}>Tipo<select value={recForm.tipo||"despesa"} onChange={e=>setRecForm(f=>({...f,tipo:e.target.value}))} style={{marginTop:4}}><option value="despesa">Despesa</option><option value="receita">Receita</option></select></label>
      <label style={{fontSize:12,color:D.text3}}>Descrição<input value={recForm.descricao||""} onChange={e=>setRecForm(f=>({...f,descricao:e.target.value}))} style={{marginTop:4}}/></label>
      <label style={{fontSize:12,color:D.text3}}>Valor ({currency})<input type="number" value={recForm.valor||""} onChange={e=>setRecForm(f=>({...f,valor:e.target.value}))} style={{marginTop:4}}/></label>
      <label style={{fontSize:12,color:D.text3}}>Categoria<select value={recForm.categoria||""} onChange={e=>setRecForm(f=>({...f,categoria:e.target.value}))} style={{marginTop:4}}>{ordCat(recForm.tipo==="receita"?catR:catD).map(c=><option key={c}>{c}</option>)}</select></label>
      <label style={{fontSize:12,color:D.text3}}>Frequência<select value={recForm.frequencia||"mensal"} onChange={e=>setRecForm(f=>({...f,frequencia:e.target.value}))} style={{marginTop:4}}><option value="mensal">Mensal</option><option value="semanal">Semanal</option><option value="quinzenal">Quinzenal (a cada 2 semanas)</option></select></label>
      <label style={{fontSize:12,color:D.text3}}>Primeira parcela (opcional)<input type="date" value={recForm.inicio||""} onChange={e=>setRecForm(f=>({...f,inicio:e.target.value}))} style={{marginTop:4}}/><span style={{fontSize:10,color:D.text3}}>Escolhendo a data, o dia da cobrança vem dela — e nada é lançado antes.</span></label>
      {!recForm.inicio&&(recForm.frequencia||"mensal")==="mensal"&&<label style={{fontSize:12,color:D.text3}}>Dia do mês<input type="number" min="1" max="31" value={recForm.dia||""} onChange={e=>setRecForm(f=>({...f,dia:e.target.value}))} style={{marginTop:4}}/></label>}
      {!recForm.inicio&&(recForm.frequencia==="semanal"||recForm.frequencia==="quinzenal")&&<label style={{fontSize:12,color:D.text3}}>Dia da semana<select value={recForm.diaSemana!=null?recForm.diaSemana:1} onChange={e=>setRecForm(f=>({...f,diaSemana:e.target.value}))} style={{marginTop:4}}>{["Domingo","Segunda","Terça","Quarta","Quinta","Sexta","Sábado"].map((d,i)=><option key={i} value={i}>{d}</option>)}</select></label>}
      {recForm.frequencia==="quinzenal"&&<p style={{fontSize:11,color:D.text3,marginTop:4,marginBottom:0}}>📅 A cada 2 semanas (uma sim, outra não), no dia escolhido. A 1ª ocorrência define o ritmo.</p>}
      {data.bancos.length>0&&<label style={{fontSize:12,color:D.text3}}>Banco<select value={recForm.bancoId||""} onChange={e=>setRecForm(f=>({...f,bancoId:e.target.value}))} style={{marginTop:4}}><option value="">Nenhum</option>{data.bancos.map(b=><option key={b.id} value={b.id}>{b.nome}</option>)}</select></label>}
      <div style={{display:"flex",gap:8,justifyContent:"flex-end"}}><Btn outline color={D.text3} onClick={()=>setModalRec(false)}>Cancelar</Btn><Btn color={D.purple} onClick={saveRec}>Salvar</Btn></div>
    </Modal>}
  </div>;
}

// ── Investimentos Tab ─────────────────────────────────────────────────────────
// Renda fixa do app × banco, pelo Pluggy Passport (api/bancos.mjs). Só mostra; não grava nada.
// ── Banco conectado (Pluggy): busca sozinha ao abrir ──────────────────────────
// Guarda a resposta por 6h neste aparelho (o banco só manda dado novo 1x por dia).
// Quem não é o dono recebe 403 e fica 24h sem perguntar de novo.
const kBanco=u=>`banco_cache:${u}`,kBancoAdiado=u=>`banco_adiado:${u}`;
function useBanco(userId,pronto,conexoes){
  const [r,setR]=useState(null),[ocupado,setOcupado]=useState(false),dono=useRef(userId),indo=useRef(false),ultima=useRef(0);
  const ids=(conexoes||[]).map(c=>c.id),lista=useRef(ids);dono.current=userId;lista.current=ids;
  // Códigos colados no app vão no cabeçalho, não no endereço. A chave da Pluggy nunca passa por aqui.
  async function pedir(codigos){
    try{
      const x=await com401(async t=>{const y=await fetch("/api/bancos",{headers:{Authorization:`Bearer ${t}`,...(codigos.length?{"X-Conexoes":codigos.join(",")}:{})},cache:"no-store"});if(y.status===401){const e=new Error("login");e.status=401;throw e;}return{st:y.status,c:await y.json().catch(()=>({erro:"resposta"}))};});
      return x.st===200?x.c:{erro:x.c.erro||"resposta",falta:x.c.falta};
    }catch(e){return{erro:e?.status===401?"login":"rede"};}
  }
  async function buscar(quieto=false){
    if(!userId||indo.current)return;
    indo.current=true;ultima.current=Date.now();if(!quieto)setOcupado(true);
    const novo=await pedir(lista.current);
    indo.current=false;setOcupado(false);
    if(dono.current!==userId)return; // trocou de conta no meio
    if(novo.bancos)lsSet(kBanco(userId),{ts:Date.now(),r:novo});
    else if(quieto&&["sem_acesso","configurar"].includes(novo.erro))lsSet(kBanco(userId),{ts:Date.now(),nao:true});
    if(novo.bancos||!quieto)setR(novo); // erro da busca automática não incomoda
  }
  // Testa o código antes de guardar: só entra no perfil se o banco respondeu.
  async function testar(codigo){
    if(!userId||indo.current)return{erro:"ocupado"};
    indo.current=true;
    const novo=await pedir([...lista.current,codigo]);
    indo.current=false;
    if(dono.current!==userId)return{erro:"login"};
    if(!novo.bancos)return{erro:novo.erro};
    const b=novo.bancos.find(x=>x.id===codigo);
    if(!b?.ok)return{erro:b?.motivo||"nao_encontrado"};
    lsSet(kBanco(userId),{ts:Date.now(),r:novo});setR(novo);
    return{banco:b};
  }
  useEffect(()=>{setR(null);},[userId]);
  useEffect(()=>{
    if(!userId||!pronto)return;
    const olhar=()=>{
      if(document.visibilityState==="hidden")return;
      const c=lsGet(kBanco(userId)),antiga=c?.r?.bancos?.some(b=>!b.id||b.contas.some(x=>x.tipo==="BANK"&&x.desde===undefined))||(c?.r?.bancos?.length<5&&lista.current.some(k=>!c.r.bancos.some(b=>b.id===k))),idade=c&&!antiga?Date.now()-c.ts:Infinity; // antiga = guardada por uma versão anterior, ou sem um banco conectado depois
      if(c?.r?.bancos)setR(x=>x||c.r);
      if(idade>(c?.nao?24:6)*36e5&&Date.now()-ultima.current>10*6e4)buscar(true);
    };
    olhar();document.addEventListener("visibilitychange",olhar);
    return()=>document.removeEventListener("visibilitychange",olhar);
  },[userId,!!pronto,ids.join()]);
  // desconectado no app some na hora, mesmo que a resposta guardada ainda o traga
  const k=ids.join(),visto=useMemo(()=>r?.bancos?{...r,bancos:r.bancos.filter(b=>!b.id||b.fixa||k.split(",").includes(b.id))}:r,[r,k]);
  return{r:visto,ocupado,buscar,testar};
}
const ativosRF=(inv,series)=>soAtivos(inv).filter(isRFAtivo).map(i=>({id:i.id,bancoId:i.bancoId,aplicacaoTxId:i.aplicacaoTxId,descricao:i.descricao||i.tipo,valor:calcValorAtualRFHistorico(i,series,new Date()).valor,aplicado:valorAplicado(i),data:i.data,vencimento:i.vencimento,indice:i.indice,rfTipo:i.rfTipo,pctIndice:i.pctIndice,taxaRF:i.taxaRF}));
const analise=(r,perfil,series)=>analisarBanco(r.bancos,ativosRF(perfil.investimentos,series),{contas:(perfil.bancos||[]).filter(b=>b.tipo!=="cartão"),fora:perfil.bancoFora||[],vinculos:perfil.bancoConexoes||[]});
const lancDe=(c,perfil)=>{const l=c.banco.ok&&c.conta?lancamentosDoBanco([c.banco],c.conta,perfil,hojeLocal()):null;return l&&{...l,banco:c.banco};};
// Conta nova (ou que o app já calculava): depois de importar, acerta o saldo inicial.
const fecharDoBanco=(perfil,contaId,lanc,naoQuis=[])=>lanc?.calcula?fecharSaldo([lanc.banco],{...perfil,bancoLancFora:[...(perfil.bancoLancFora||[]),...naoQuis]},contaId,lanc.nova?lanc.inicio:null):perfil;
// Grava os ajustes de uma vez e devolve a função de desfazer.
const gravarBanco=(perfil,editar,series)=>(itens,{debitar})=>{
  // sem a série do CDI neste aparelho, vale o valor do próprio banco até a próxima atualização
  const m=montarAjustes(itens,perfil,{debitar,novoId:uid,valorDe:(i,b)=>{const v=calcValorAtualRFHistorico(i,series,new Date());return v.fonte==="historico"||!(b?.bruto>0)?v.valor:b.bruto;}});
  editar(d=>aplicarAjustes(d,m.faz));
  return()=>editar(d=>aplicarAjustes(d,m.volta));
};
const mostraBanco=(v,currency)=>typeof v==="number"?fmtM(v,currency):/^\d{4}-\d{2}-\d{2}/.test(v)?dBRcurta(v.slice(0,10)):v;
// Responde "está faltando o dia X": até que dia o banco mandou, e quando.
function AteOndeVeio({lanc,currency,style}){
  const pr=lanc.processando;
  return <div style={{fontSize:12,color:D.text3,lineHeight:1.5,...style}}>
    <p style={{margin:0}}>{lanc.ultima?<>O banco mandou lançamentos até <b style={{color:D.text2}}>{dBRcurta(lanc.ultima)}</b>{lanc.diaSaldo>lanc.ultima?<>, e o saldo já é de <b style={{color:D.text2}}>{dBRcurta(lanc.diaSaldo)}</b></>:""}</>:"O banco não mandou nenhum lançamento"}{lanc.atualizado?<> (recebido em {new Date(lanc.atualizado).toLocaleString("pt-BR",{day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit"})})</>:""}. O que é mais novo entra na próxima atualização, uma vez por dia.</p>
    {pr.length>0&&<details style={{marginTop:4,color:D.gold}}><summary style={{cursor:"pointer"}}>⏳ {pr.length===1?"1 lançamento ainda em processamento":`${pr.length} lançamentos ainda em processamento`} no banco</summary>{pr.map(l=><p key={l.id} style={{margin:"3px 0",color:D.text3}}>{dBRcurta(l.data)} · {l.desc||"Sem descrição"} · {l.tipo==="receita"?"+":"−"}{fmtM(l.valor,currency)}</p>)}</details>}
  </div>;
}
function ListaAjustes({plano,contas,currency,aoGravar,aoFeito,aoAdiar}){
  const nomeC=id=>contas.find(c=>c.id===id)?.nome,varias=new Set(plano.map(x=>x.conexao)).size>1;
  const [fora,setFora]=useState(()=>plano.filter(x=>x.parecido).map(x=>x.id)),[debitar,setDebitar]=useState(false),marcados=plano.filter(x=>!fora.includes(x.id)),f=v=>fmtM(v,currency);
  const debitaveis=[...new Set(marcados.filter(x=>x.tipo==="adicionar").map(x=>nomeC(x.contaId)).filter(Boolean))];
  const explica=x=>x.tipo==="tirar"?<>Tirar <b>{x.app.descricao}</b> ({f(x.app.valor)}): está repetido, é o mesmo dinheiro de “{x.fica.descricao}”. {x.app.aplicacaoTxId&&x.fica.aplicacaoTxId?"A saída da conta também estava repetida e sai junto.":"O saldo da conta não muda."}</>
    :x.tipo==="adicionar"?<>Colocar <b>{nomeDoBanco(x.banco)}</b>: {f(x.banco.aplicado)} desde {dBRcurta(x.banco.inicio)}{varias&&nomeC(x.contaId)?`, em ${nomeC(x.contaId)}`:""}.{x.parecido&&<span style={{color:D.gold}}> Parece com “{x.parecido.descricao}”, de {mostraBanco(x.parecido.data,currency)}{nomeC(x.parecido.bancoId)?`, que está em ${nomeC(x.parecido.bancoId)}`:""}. Se for o mesmo, não coloque: {x.parecido.bancoId&&x.parecido.bancoId!==x.contaId?"troque a conta dele":"deixe o nome dele igual ao do banco"} no ✏️.</span>}</>
    :<>Corrigir <b>{x.app.descricao}</b>: {x.difere.map(c=>`${c.campo} ${mostraBanco(c.app,currency)} → ${mostraBanco(c.banco,currency)}`).join("; ")}.</>;
  return <>
    {plano.map(x=><label key={x.id} style={{display:"flex",gap:8,alignItems:"flex-start",fontSize:13,color:D.text2,lineHeight:1.5,padding:"6px 0",cursor:"pointer"}}><input type="checkbox" checked={!fora.includes(x.id)} onChange={()=>setFora(l=>l.includes(x.id)?l.filter(y=>y!==x.id):[...l,x.id])} style={{width:16,height:16,flexShrink:0,marginTop:2}}/><span>{explica(x)}</span></label>)}
    {debitaveis.length>0&&<label style={{display:"flex",gap:8,alignItems:"flex-start",fontSize:12,color:D.text3,lineHeight:1.5,padding:"4px 0",cursor:"pointer"}}><input type="checkbox" checked={debitar} onChange={e=>setDebitar(e.target.checked)} style={{width:16,height:16,flexShrink:0,marginTop:1}}/>Tirar também o valor da conta {debitaveis.join(" e ")}. Só marque se o saldo dela no app está maior que no banco.</label>}
    <div style={{marginTop:6,display:"flex",gap:8,flexWrap:"wrap"}}><Btn disabled={!marcados.length} onClick={()=>{const volta=aoGravar(marcados,{debitar});aoFeito({texto:marcados.length>1?`${marcados.length} ajustes feitos.`:"Ajuste feito.",volta});}}>Deixar igual ao banco</Btn>{aoAdiar&&<Btn outline color={D.text3} onClick={aoAdiar}>Agora não</Btn>}</div>
  </>;
}
const Feito=({feito,fechar})=><p style={{fontSize:12,color:D.green,lineHeight:1.5,margin:"6px 0 0"}}>✓ {feito.texto} <button onClick={()=>{feito.volta();fechar();}} style={{border:"none",background:"none",color:D.blue,cursor:"pointer",fontSize:12,textDecoration:"underline",padding:0}}>Desfazer</button></p>;
// Aviso no topo do app, em qualquer aba: só aparece quando há algo a fazer.
function AvisoBanco({r,perfil,editar,userId,revisar}){
  const [feito,setFeito]=useState(null),[adiado,setAdiado]=useState(()=>lsGet(kBancoAdiado(userId))||"");
  const series=useMemo(()=>lsGet("bcb_series")?.series||null,[r]);
  const a=useMemo(()=>r?.bancos?analise(r,perfil,series):null,[r,perfil.investimentos,perfil.bancos,perfil.bancoFora,perfil.bancoConexoes,series]);
  if(feito)return <Card style={{border:`1px solid ${D.green}55`,marginBottom:"1rem"}}><div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:8}}><Feito feito={feito} fechar={()=>setFeito(null)}/><Btn sm outline onClick={()=>setFeito(null)}>Ok</Btn></div></Card>;
  if(!a)return null;
  // um banco parado não esconde a novidade do outro
  const parados=a.conexoes.filter(c=>!c.banco.ok||c.paradoDesde),vivos=a.conexoes.filter(c=>!parados.includes(c)),plano=a.plano.filter(x=>vivos.some(c=>c.id===x.conexao));
  const novos=vivos.map(c=>({c,lanc:lancDe(c,perfil)})).filter(x=>x.lanc?.avisar),nomeDe=c=>c.conta?.nome||(a.conexoes.length>1?"um dos bancos":"seu banco");
  const chave=[...parados.map(c=>`parado:${c.id}:${c.paradoDesde||"erro"}`),...plano.map(x=>x.id),...novos.flatMap(x=>x.lanc.novos.map(y=>y.fitid))].join();
  if(!chave||chave===adiado)return null;
  const adiar=()=>{lsSet(kBancoAdiado(userId),chave);setAdiado(chave);},agoraNao=<Btn outline color={D.text3} onClick={adiar}>Agora não</Btn>,temNovo=plano.length>0||novos.length>0;
  const nomes=[...new Set([...novos.map(x=>x.c),...vivos.filter(c=>plano.some(x=>x.conexao===c.id))].map(nomeDe))].join(" e ");
  return <Card style={{border:`1px solid ${D.gold}55`,marginBottom:"1rem"}}>
    {parados.map(c=><div key={c.id} style={{marginBottom:8}}><p style={{margin:"0 0 4px",fontSize:13,fontWeight:700,color:D.text}}>🏦 {a.conexoes.length>1?nomeDe(c).replace(/^um/,"Um"):"O banco"} parou de mandar dados{c.paradoDesde?` desde ${dBRcurta(c.paradoDesde.slice(0,10))}`:""}</p>
      <p style={{fontSize:12,color:D.text3,lineHeight:1.5,margin:0}}>Provavelmente a autorização venceu. Entre no Pluggy Passport e renove a conexão.</p></div>)}
    {temNovo&&<p style={{margin:"0 0 4px",fontSize:13,fontWeight:700,color:D.text}}>🏦 Novidade em {nomes}</p>}
    {novos.map(({c,lanc})=>{const nl=lanc.novos.length;return <div key={c.id} style={{marginBottom:10}}><p style={{fontSize:13,color:D.text2,lineHeight:1.5,margin:"0 0 8px"}}><b>{nl===1?"1 lançamento":`${nl} lançamentos`}</b> da conta{novos.length>1?` ${c.conta.nome}`:""} ainda não {nl===1?"está":"estão"} no app.</p><Btn onClick={()=>revisar(lanc,c.conta)}>Revisar lançamentos</Btn></div>;})}
    {plano.length>0?<ListaAjustes key={chave} plano={plano} contas={perfil.bancos} currency={PROFILES.find(p=>p.id==="br").currency} aoGravar={gravarBanco(perfil,editar,series)} aoFeito={setFeito} aoAdiar={adiar}/>:agoraNao}
  </Card>;
}
// Mostra de qual lançamento vem a diferença de saldo. Os grupos somam exatamente a diferença.
function ConferirContaModal({r,conexao,perfil,editar,onClose}){
  const currency=PROFILES.find(p=>p.id==="br").currency,f=v=>fmtM(v,currency),sg=v=>(v>0?"+":v<0?"−":"")+f(Math.abs(v));
  const [feito,setFeito]=useState(null);
  const cx=analise(r,perfil,null).conexoes.find(x=>x.id===conexao),conta=cx?.conta,c=cx?conferirConta([cx.banco],conta,perfil):null;
  const p={fontSize:12,color:D.text3,lineHeight:1.5,margin:0},val=t=>(t.tipo==="receita"?"+":"−")+f(t.valor);
  if(!c)return <Modal title="🔎 Conferir conta" onClose={onClose}><p style={p}>Ainda não dá para conferir: o banco não mandou os lançamentos desta conta. Toque em Buscar de novo no quadro Conferir com o banco.</p></Modal>;
  const mudar=(faz,desfaz,texto)=>{editar(faz);setFeito({texto,volta:()=>editar(desfaz)});};
  const corrigir=()=>{const novo=new Map(c.centavos.filter(x=>!x.varios).map(x=>[x.app.id,x.banco.valor])),velho=new Map(c.centavos.map(x=>[x.app.id,x.app.valor])),põe=m=>d=>({...d,transacoes:d.transacoes.map(t=>m.has(t.id)?{...t,valor:m.get(t.id)}:t)});mudar(põe(novo),põe(velho),`${novo.size===1?"1 valor corrigido":`${novo.size} valores corrigidos`}.`);};
  const acertar=()=>{const v=c.dif,soma=x=>d=>({...d,bancos:d.bancos.map(b=>b.id===conta.id?{...b,saldoInicial:Math.round(((+b.saldoInicial||0)+x)*100)/100}:b)});mudar(soma(v),soma(-v),`Saldo inicial ajustado em ${sg(v)}.`);};
  const corrigiveis=c.centavos.filter(x=>!x.varios),linha=(k,a,b)=><div key={k} style={{display:"flex",justifyContent:"space-between",gap:8,padding:"5px 0",borderTop:`1px solid ${D.border}`,fontSize:12}}><span style={{color:D.text2,minWidth:0,overflowWrap:"anywhere"}}>{a}</span><span style={{whiteSpace:"nowrap",textAlign:"right",color:D.text}}>{b}</span></div>;
  const nome=t=>t.descricao||"Sem descrição",bloco=(titulo,soma,dica,filhos)=><div style={{background:D.bg3,borderRadius:10,padding:"10px 12px"}}><div style={{display:"flex",justifyContent:"space-between",gap:8,fontSize:13,fontWeight:700,color:D.text}}><span>{titulo}</span>{soma!==null&&<span style={{whiteSpace:"nowrap"}}>{sg(soma)}</span>}</div>{dica&&<p style={{...p,margin:"2px 0 4px"}}>{dica}</p>}{filhos}</div>;
  const soInicio=!!conta.saldoAuto&&fecharSaldo([cx.banco],perfil,conta.id)!==perfil;
  const compensa=c.soBanco.length>0&&c.dif!==0&&Math.abs(c.somas.soBanco)>=1&&Math.abs(c.dif)<1;
  return <Modal title={`🔎 Conferir ${conta.nome}`} onClose={onClose} wide>
    {feito&&<Feito feito={feito} fechar={()=>setFeito(null)}/>}
    <div style={{padding:"10px 12px",borderRadius:10,background:(c.dif===0?D.green:D.gold)+"14",border:`1px solid ${c.dif===0?D.green:D.gold}55`,fontSize:13,color:D.text2,lineHeight:1.6}}>
      No fim de {dBRcurta(c.diaSaldo)}: banco <b style={{color:D.text}}>{f(c.saldoBanco)}</b> · app <b style={{color:D.text}}>{f(c.saldoApp)}</b><br/>
      <b style={{color:c.dif===0?D.green:D.gold}}>{c.dif===0?"✓ Iguais, centavo por centavo.":`Diferença de ${f(Math.abs(c.dif))}: o app está com ${c.dif>0?"menos":"mais"}.`}</b>
    </div>
    <p style={p}>{c.iguais} {c.iguais===1?"lançamento igual":"lançamentos iguais"} desde {dBRcurta(c.inicio)}.{c.dif!==0?" A diferença vem daqui (a soma dos blocos dá exatamente ela):":""}</p>
    <div style={{overflowY:"auto",maxHeight:"52vh",display:"flex",flexDirection:"column",gap:8}}>
      {compensa&&<p style={{...p,color:D.gold}}>Os blocos quase se anulam: o mesmo dinheiro foi lançado de outro jeito no app. Não importe os do banco sem antes apagar os equivalentes do app.</p>}
      {c.centavos.length>0&&bloco("Mesmo lançamento, valor diferente",c.somas.centavos,null,<>{c.centavos.map((x,i)=>linha(i,<>{nome(x.app)}<br/><span style={{color:D.text3,fontSize:11}}>{dBRcurta(x.banco.data)} · no banco: {nome(x.banco)}</span></>,<>app {f(x.app.valor)}<br/>banco {f(x.banco.valor)}</>))}{corrigiveis.length>0&&<div style={{marginTop:8}}><Btn sm onClick={corrigir}>Usar o valor do banco {corrigiveis.length===1?"neste":`nestes ${corrigiveis.length}`}</Btn></div>}</>)}
      {c.soBanco.length>0&&bloco(`Só no banco (${c.soBanco.length})`,c.somas.soBanco,"Não achei par no app.",c.soBanco.map((t,i)=>linha(i,<>{dBRcurta(t.data)} · {nome(t)}</>,val(t))))}
      {c.soApp.length>0&&bloco(`Só no app (${c.soApp.length})`,c.somas.soApp,"Não achei par no banco. Veja se foi digitado com outro valor ou duas vezes.",c.soApp.map((t,i)=>linha(i,<>{dBRcurta(t.data)} · {nome(t)}<br/><span style={{color:D.text3,fontSize:11}}>{t.categoria}</span></>,val(t))))}
      {c.somas.inicio!==0&&bloco(`Antes de ${dBRcurta(c.inicio)}`,c.somas.inicio,"Já vinha de antes: saldo inicial da conta ou lançamentos mais antigos que o banco não manda.",null)}
      {c.outraData.length>0&&<details style={{fontSize:12,color:D.text3}}><summary style={{cursor:"pointer"}}>{c.outraData.length===1?"1 com o mesmo valor em outra data":`${c.outraData.length} com o mesmo valor em outra data`} (não muda o saldo)</summary>{c.outraData.map((x,i)=>linha(i,<>{nome(x.app)}<br/><span style={{color:D.text3,fontSize:11}}>app {dBRcurta(x.app.data)} · banco {dBRcurta(x.banco.data)} · {nome(x.banco)}</span></>,val(x.app)))}</details>}
      {c.adiantados.length>0&&<details style={{fontSize:12,color:D.text3}}><summary style={{cursor:"pointer"}}>{c.adiantados.length===1?"1 que você lançou":`${c.adiantados.length} que você lançou`} entre {dBRcurta(c.ultima)} e {dBRcurta(c.diaSaldo)}: o saldo do banco já conta, a lista dele ainda não</summary>{c.adiantados.map((t,i)=>linha(i,<>{dBRcurta(t.data)} · {nome(t)}</>,val(t)))}</details>}
      {c.depois.length>0&&<details style={{fontSize:12,color:D.text3}}><summary style={{cursor:"pointer"}}>{c.depois.length===1?"1 lançado":`${c.depois.length} lançados`} no app depois de {dBRcurta(c.diaSaldo)} (o banco ainda não mandou; fora desta conta)</summary>{c.depois.map((t,i)=>linha(i,<>{dBRcurta(t.data)} · {nome(t)}</>,val(t)))}</details>}
    </div>
    {c.dif!==0&&soInicio&&<div><p style={{...p,marginBottom:6}}>Todos os lançamentos têm par. O saldo inicial desta conta foi calculado pelo app, e o saldo que o banco mandou pode já contar dias que ele ainda não listou. Se você não mexeu nessa conta nos últimos dias, pode recalcular.</p><Btn sm outline onClick={()=>{const antes=conta;mudar(d=>fecharSaldo([cx.banco],d,conta.id),d=>({...d,bancos:d.bancos.map(b=>b.id===antes.id?antes:b)}),"Saldo inicial recalculado.");}}>Recalcular o saldo inicial</Btn></div>}
    {c.dif!==0&&!soInicio&&Math.abs(c.dif)<1&&<div><p style={{...p,marginBottom:6}}>Não vale procurar por centavos? Somo {sg(c.dif)} no saldo inicial da conta e ela fica igual ao banco. Nenhum lançamento muda.</p><Btn sm outline onClick={acertar}>Acertar só os centavos</Btn></div>}
  </Modal>;
}
const MSG_BANCO={login:"Sua sessão venceu. Saia e entre de novo.",rede:"Sem conexão. Tente de novo.",ocupado:"Já estou buscando. Espere um pouco e tente de novo.",sem_acesso:"Este login não é o autorizado a ver os dados do banco.",chave_recusada:"A Pluggy recusou a chave. Confira o Client ID e o Client Secret no Vercel.",pluggy_fora_do_ar:"A Pluggy não respondeu. Tente mais tarde.",login_fora_do_ar:"Não consegui conferir seu login agora. Tente mais tarde.",
  nao_encontrado:"A Pluggy não achou esse código. Copie o Item ID da conexão do banco novo (não o Client ID nem o Client Secret).",autorizar:"Esse banco ainda precisa de autorização. Abra a conexão no Pluggy Passport, autorize e tente de novo.",falhou:"Achei a conexão, mas o banco não mandou os dados. Tente de novo daqui a alguns minutos."};
const pBanco={fontSize:12,color:D.text3,lineHeight:1.5,margin:"6px 0 0"},linkBanco={border:"none",background:"none",color:D.blue,cursor:"pointer",fontSize:12,textDecoration:"underline",padding:0};
// Colar o código de outro banco. Só guarda depois que a Pluggy respondeu.
function ConectarBanco({banco,livres,jaTem,aoLigar,fechar}){
  const [txt,setTxt]=useState(""),[conta,setConta]=useState(""),[indo,setIndo]=useState(false),[erro,setErro]=useState(""),codigo=codigoConexao(txt);
  const ligar=async()=>{
    if(jaTem.includes(codigo)){setErro("Esse banco já está conectado.");return;}
    setErro("");setIndo(true);const x=await banco.testar(codigo);setIndo(false);
    if(x.erro){setErro(MSG_BANCO[x.erro]||"Resposta inesperada. Tente de novo mais tarde.");return;}
    aoLigar(codigo,conta);
  };
  return <div style={{marginTop:10,padding:"10px 12px",background:D.bg3,borderRadius:10}}>
    <p style={{fontSize:13,fontWeight:700,color:D.text,margin:0}}>Conectar outro banco</p>
    <ol style={{...pBanco,paddingLeft:18}}>
      <li>No site do Pluggy Passport, conecte o banco e autorize.</li>
      <li>Em “Conexões na API”, ligue esse banco e copie o <b>Item ID</b> dele.</li>
      <li>Cole aqui e diga de qual conta do app ele é.</li>
    </ol>
    <label data-tour="item-id" style={{fontSize:12,color:D.text2,display:"block",marginTop:8}}>Item ID<input value={txt} onChange={e=>{setTxt(e.target.value);setErro("");}} placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx" autoComplete="off" spellCheck={false} style={{marginTop:4,width:"100%"}}/></label>
    {txt.trim()&&!codigo&&<p style={{...pBanco,color:D.gold}}>Isso não parece um Item ID. Ele tem 36 letras e números, separados por traços.</p>}
    <div data-tour="conta-do-banco"><label style={{fontSize:12,color:D.text2,display:"block",marginTop:8}}>Conta no app<select value={conta} onChange={e=>setConta(e.target.value)} style={{marginTop:4}}><option value="">— escolha —</option>{livres.map(b=><option key={b.id} value={b.id}>{b.nome}</option>)}</select></label>
    {!livres.length&&<p style={{...pBanco,color:D.gold}}>Crie primeiro a conta desse banco na aba Bancos.</p>}
    {erro&&<p style={{...pBanco,color:D.gold}}>{erro}</p>}
    <div style={{marginTop:8,display:"flex",gap:8,flexWrap:"wrap"}}><Btn sm disabled={!codigo||!conta||indo} onClick={ligar}>{indo?"Testando…":"Conectar"}</Btn><Btn sm outline color={D.text3} onClick={fechar}>Cancelar</Btn></div></div>
  </div>;
}
// Um quadro por banco conectado: CDBs, conta corrente e o que mais veio.
function ConexaoBanco({cx,cmp,varias,perfil,currency,banco,livres,aoLigar,aoDesligar,aoUsarSaldo}){
  const f=v=>fmtM(v,currency),p=pBanco,b=cx.banco,conta=cx.conta,caixa={marginTop:8,padding:"10px 12px",background:D.bg3,borderRadius:10},par={display:"flex",justifyContent:"space-between",gap:8,fontSize:13,color:D.text2};
  const [trocar,setTrocar]=useState(false),correntes=b.contas.filter(c=>c.tipo==="BANK"&&c.saldo!=null),lanc=lancDe(cx,perfil),noApp=lanc?lanc.saldoApp:conta?saldoBancoCalc(conta,perfil.transacoes):null,dif=lanc?lanc.dif:null;
  const n=cmp.pares.length,somaApp=cmp.pares.reduce((t,x)=>t+x.app.valor,0),somaBanco=cmp.pares.reduce((t,x)=>t+(x.banco.bruto??x.banco.liquido),0);
  const zero=Math.abs(cmp.difPares)<0.005,normal=cmp.pares.every(x=>x.normal),soIPCA=!!cmp.dia&&!zero&&cmp.pares.every(x=>Math.abs(x.dif)<0.005||x.app.indice==="IPCA");
  const outros=b.investimentos.filter(x=>x.tipo&&x.tipo!=="FIXED_INCOME"),nome=conta?.nome||"Banco sem conta escolhida",quando=b.atualizado?new Date(b.atualizado).toLocaleString("pt-BR",{day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit"}):null;
  const escolher=<label style={{fontSize:12,color:D.text2,display:"block",marginTop:8}}>De qual conta do app é este banco?<select value={conta?.id||""} onChange={e=>{if(e.target.value){aoLigar(cx.id,e.target.value);setTrocar(false);}}} style={{marginTop:4}}><option value="">— escolha —</option>{conta&&<option value={conta.id}>{conta.nome}</option>}{livres.map(c=><option key={c.id} value={c.id}>{c.nome}</option>)}</select></label>;
  return <div style={varias?{marginTop:12,paddingTop:10,borderTop:`1px solid ${D.border}`}:null}>
    {varias?<div style={{display:"flex",justifyContent:"space-between",alignItems:"baseline",gap:8,flexWrap:"wrap"}}><b style={{fontSize:13,color:conta?D.text:D.gold}}>{nome}</b><span style={{fontSize:11,color:D.text3}}>{quando?`dados de ${quando}`:""}</span></div>:quando&&<p style={p}>{b.nome}: dados de {quando}</p>}
    {!b.ok&&<p style={{...p,color:D.gold}}>{b.motivo==="nao_encontrado"?"A Pluggy não acha mais esta conexão. Se você a refez no Passport, desconecte aqui e cole o código novo.":"Este banco não respondeu ou precisa de nova autorização no Passport. Nada é sugerido dele até voltar."}</p>}
    {(!conta&&varias||trocar)&&escolher}
    {n>0?<div style={caixa}>
      <div style={par}><span>{n===1?"1 CDB no banco":`${n} CDBs no banco`}</span><b style={{color:D.text}}>{f(somaBanco)}</b></div>
      <div style={{...par,marginTop:4}}><span>{n===1?"O mesmo no app":"Os mesmos no app"}</span><b style={{color:D.text}}>{f(somaApp)}</b></div>
      <p style={{...p,color:normal?D.green:D.gold}}>{zero?"✓ Iguais, centavo por centavo.":`${normal?"✓ ":""}Diferença de ${f(Math.abs(cmp.difPares))}${soIPCA?", só nos de IPCA: cada banco estima a inflação do mês de um jeito":""}.`}{cmp.dia?` Valores de ${dBRcurta(cmp.dia)}, o dia que o banco mandou.`:""}</p>
    </div>:b.ok&&(!varias||cmp.soBanco.length>0)&&<p style={{...p,color:D.gold}}>Nenhum CDB casou com segurança. Veja CDB por CDB abaixo.</p>}
    {correntes.length>0&&<div style={caixa}>
      {correntes.map((c,i)=><div key={i} style={par}><span>Conta no banco{correntes.length>1?` · ${c.nome}`:""}</span><b style={{color:D.text}}>{f(c.saldo)}</b></div>)}
      {noApp!==null&&<div style={{...par,marginTop:4}}><span>{conta.nome} no app{lanc?.diaSaldo?`, em ${dBRcurta(lanc.diaSaldo)}`:""}</span><b style={{color:D.text}}>{f(noApp)}</b></div>}
      {correntes.length>1&&<p style={p}>Este banco mandou {correntes.length} contas. {lanc?"Aqui elas contam como uma só: o app soma os saldos e junta os lançamentos.":"O app soma os saldos."}</p>}
      {lanc?.nova&&<p style={p}>{lanc.novos.length?"Conta nova no app: trago os últimos 60 dias e calculo o saldo inicial para fechar com o banco.":"Conta nova no app, e o banco não tem lançamentos nos últimos 60 dias."}</p>}
      {lanc?.nova&&!lanc.novos.length&&dif!==0&&<div style={{marginTop:8}}><Btn sm onClick={()=>aoUsarSaldo(cx,lanc)}>Usar o saldo do banco</Btn></div>}
      {dif!==null&&!(lanc.nova&&dif!==0)&&<p style={{...p,color:Math.abs(dif)<0.005?D.green:D.gold}}>{Math.abs(dif)<0.005?"✓ Saldo igual.":`O banco tem ${f(Math.abs(dif))} a ${dif>0?"mais":"menos"}. `}</p>}
      {lanc&&<AteOndeVeio lanc={lanc} currency={currency} style={{marginTop:6}}/>}
      {dif!==null&&dif!==0&&!lanc.nova&&<div style={{marginTop:8}}><Btn sm outline onClick={()=>banco.conferir(cx.id)}>🔎 Achar a diferença</Btn></div>}
      {lanc?.avisar&&<div style={{marginTop:8}}><Btn sm onClick={()=>banco.revisar(lanc,conta)}>Revisar {lanc.novos.length===1?"1 lançamento novo":`${lanc.novos.length} lançamentos novos`}</Btn></div>}
    </div>}
    {outros.length>0&&<details style={{...p,marginTop:8}}><summary style={{cursor:"pointer"}}>{outros.length===1?"Veio mais 1 investimento":`Vieram mais ${outros.length} investimentos`} (ações, fundos). O app ainda só mostra, não compara.</summary>
      {outros.map(x=><div key={x.id} style={{display:"flex",justifyContent:"space-between",gap:8,padding:"5px 0",borderTop:`1px solid ${D.border}`}}><span style={{color:D.text2,minWidth:0,overflowWrap:"anywhere"}}>{x.codigo||x.nome}<br/><span style={{fontSize:11,color:D.text3}}>{[x.tipo,x.quantidade!=null&&`${String(x.quantidade).replace(".",",")} un`,x.unitario!=null&&`a ${f(x.unitario)}`,x.aplicado!=null&&`aplicado ${f(x.aplicado)}`].filter(Boolean).join(" · ")}</span></span><span style={{whiteSpace:"nowrap",color:D.text}}>{x.bruto!=null||x.liquido!=null?f(x.bruto??x.liquido):"sem valor"}</span></div>)}</details>}
    {varias&&<p style={{...p,display:"flex",gap:14,flexWrap:"wrap"}}>{conta&&!trocar&&livres.length>0&&<button onClick={()=>setTrocar(true)} style={linkBanco}>Trocar a conta</button>}{b.fixa===false&&<button onClick={()=>aoDesligar(cx)} style={linkBanco}>Desconectar do app</button>}</p>}
  </div>;
}
function CompararBanco({perfil,setData,currency,userId,seriesBCB,banco}){
  const {r,ocupado,buscar}=banco,[copiou,setCopiou]=useState(false),[feito,setFeito]=useState(null),[detalhe,setDetalhe]=useState(false),[conectar,setConectar]=useState(false);
  const valorEm=(id,dia)=>{const i=perfil.investimentos.find(x=>x.id===id);return i?calcValorAtualRFHistorico(i,seriesBCB,new Date(dia+"T12:00:00")).valor:NaN;};
  const p=pBanco,f=v=>fmtM(v,currency),sinal=v=>(v>0?"+":v<0?"−":"")+f(Math.abs(v));
  const a=r?.bancos?analise(r,perfil,seriesBCB):null,cxs=a?.conexoes||[],plano=a?.plano||[],varias=cxs.length>1;
  const cmps=new Map(cxs.map(c=>[c.id,naDataDoBanco(recorte(a.cmp,c.id),valorEm,hojeLocal())])),livres=(perfil.bancos||[]).filter(b=>b.tipo!=="cartão"&&!cxs.some(c=>c.conta?.id===b.id));
  const mostra=v=>mostraBanco(v,currency);
  const mudarLigacao=(nova,texto)=>{const antes=perfil.bancoConexoes||[];setData(d=>({...d,bancoConexoes:nova(d.bancoConexoes||[])}));setFeito({texto,volta:()=>setData(d=>({...d,bancoConexoes:antes}))});};
  const nomeConta=id=>(perfil.bancos||[]).find(b=>b.id===id)?.nome,aoLigar=(id,conta)=>mudarLigacao(l=>ligarConexao(l,id,conta),`Banco ligado à conta ${nomeConta(conta)}.`);
  const usarSaldo=(c,lanc)=>{const antes=c.conta;setData(d=>fecharSaldo([c.banco],d,antes.id,lanc.inicio));setFeito({texto:`${antes.nome} ficou com ${f(lanc.saldoBanco)}, igual ao banco.`,volta:()=>setData(d=>({...d,bancos:d.bancos.map(b=>b.id===antes.id?antes:b)}))});};
  const linha=(k,a,b)=><div key={k} style={{display:"flex",justifyContent:"space-between",gap:8,padding:"6px 0",borderTop:`1px solid ${D.border}`,fontSize:12}}><span style={{color:D.text2,minWidth:0,overflowWrap:"anywhere"}}>{a}</span><span style={{whiteSpace:"nowrap",textAlign:"right"}}>{b}</span></div>;
  const temDia=[...cmps.values()].some(c=>c.dia);
  return <div data-tour="quadro-banco"><Card style={{marginBottom:12}}>
    <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:8}}>
      <p style={{margin:0,fontSize:14,fontWeight:700,color:D.text}}>🏦 Conferir com o banco</p>
      <Btn sm onClick={()=>buscar()} disabled={ocupado}>{ocupado?"Buscando…":r?"Buscar de novo":"Buscar"}</Btn>
    </div>
    <p style={p}>O app olha sozinho ao abrir e avisa quando há novidade. No banco nada muda; no app, só se você confirmar.</p>
    {feito&&<Feito feito={feito} fechar={()=>setFeito(null)}/>}
    {r?.erro==="configurar"?<div style={{marginTop:8,padding:"8px 10px",background:D.bg3,borderRadius:8}}>
      <p style={{...p,margin:0,color:D.gold}}>Falta configurar no Vercel: {(r.falta||[]).join(", ")}.</p>
      {(r.falta||[]).includes("BANCOS_USER_ID")&&<><p style={p}>O valor de <b>BANCOS_USER_ID</b> é o código do seu login:</p>
        <p style={{...p,color:D.text,fontFamily:"monospace",overflowWrap:"anywhere"}}>{userId}</p>
        <div style={{marginTop:6}}><Btn sm outline onClick={()=>{navigator.clipboard?.writeText(userId).then(()=>setCopiou(true)).catch(()=>{});}}>{copiou?"Copiado":"Copiar código"}</Btn></div></>}
    </div>:r?.erro&&<p style={{...p,color:D.gold}}>{MSG_BANCO[r.erro]||"Resposta inesperada. Tente de novo mais tarde."}</p>}
    {a&&<>
      {!conectar&&cxs.length<5&&<div data-tour="conectar-banco" style={{marginTop:10}}><Btn outline onClick={()=>setConectar(true)} style={{width:"100%"}}>🔗 Conectar outro banco</Btn></div>}
      {conectar&&<ConectarBanco banco={banco} livres={livres} jaTem={cxs.map(c=>c.id)} fechar={()=>setConectar(false)} aoLigar={(id,c)=>{aoLigar(id,c);setConectar(false);}}/>}
      {cxs.map(c=><ConexaoBanco key={c.id} cx={c} cmp={cmps.get(c.id)} varias={varias} perfil={perfil} currency={currency} banco={banco} livres={livres} aoLigar={aoLigar} aoUsarSaldo={usarSaldo} aoDesligar={c=>mudarLigacao(l=>l.filter(x=>x.id!==c.id),`${c.conta?.nome||"Banco"} desconectado do app. Nada foi apagado.`)}/>)}
      {plano.length>0?<div style={{marginTop:10}}>
        <p style={{fontSize:13,fontWeight:700,color:D.gold,margin:"0 0 4px"}}>Para ficar igual ao banco:</p>
        <ListaAjustes key={plano.map(x=>x.id).join()} plano={plano} contas={perfil.bancos} currency={currency} aoGravar={gravarBanco(perfil,setData,seriesBCB)} aoFeito={setFeito}/>
      </div>:!a.comErro.length&&a.cmp.pares.length>0&&a.cmp.soBanco.length===a.escondidos.length&&<p style={{...p,color:D.green,fontSize:13}}>✓ Nada para ajustar.</p>}
      {a.escondidos.length>0&&<p style={p}>{a.escondidos.length===1?"1 CDB ainda aparece no banco, mas você já tirou do app":`${a.escondidos.length} CDBs ainda aparecem no banco, mas você já tirou do app`} (o banco demora uns dias). <button onClick={()=>setData(d=>({...d,bancoFora:[]}))} style={linkBanco}>Mostrar de novo</button></p>}
      {a.cmp.soBanco.filter(b=>!dadosDoBanco(b)).map((b,i)=><p key={i} style={{...p,color:D.gold}}>{b.nome} ({f(b.bruto??b.liquido)}): o banco não mandou taxa, valor ou data. Cadastre à mão.</p>)}
      <p style={{...p,marginTop:10,display:"flex",gap:14,flexWrap:"wrap"}}><button onClick={()=>setDetalhe(v=>!v)} style={linkBanco}>{detalhe?"Esconder CDB por CDB":"Ver CDB por CDB"}</button></p>
      {detalhe&&<div style={{marginTop:8}}>
        {cxs.map(c=>{const k=cmps.get(c.id);return <Fragment key={c.id}>{varias&&(k.pares.length>0||k.soBanco.length>0)&&<p style={{fontSize:13,fontWeight:700,color:D.text2,margin:"10px 0 4px"}}>{c.conta?.nome||"Banco sem conta escolhida"}</p>}
        {k.pares.map(x=>linha(x.app.id,<>{x.app.descricao}<br/><span style={{color:D.text3,fontSize:11}}>no banco: {x.banco.nome}{x.banco.vencimento?` · vence ${dBRcurta(x.banco.vencimento)}`:""}</span>{x.difere.map(c=><span key={c.campo} style={{display:"block",color:D.gold,fontSize:11}}>{c.campo}: app {mostra(c.app)}, banco {mostra(c.banco)}</span>)}</>,<>
          <b style={{color:x.normal?D.green:D.gold}}>{x.normal?"✓ ":""}{Math.abs(x.dif)<0.005?"igual":sinal(x.dif)}</b><br/><span style={{color:D.text3,fontSize:11}}>app {f(x.app.valor)}<br/>banco {f(x.banco.bruto??x.banco.liquido)}{x.semBruto?" (líquido)":""}</span></>))}
        {k.soBanco.map(b=>linha(b.id,<>{b.nome}<br/><span style={{color:D.gold,fontSize:11}}>só no banco</span></>,f(b.bruto??b.liquido)))}</Fragment>;})}
        <p style={p}>{temDia?"✓ = bate. IPCA pode ter uma diferença pequena: cada banco estima a inflação do mês de um jeito.":"✓ = bate. O dado do banco costuma ser da véspera, então até uns 2 dias de juros de diferença é normal."} + = o banco mostra mais que o app. Valores brutos, antes do imposto.</p>
        {a.cmp.soApp.length>0&&<div style={{marginTop:10}}><p style={{fontSize:13,fontWeight:700,color:D.text2,margin:"0 0 4px"}}>Só no app ({a.cmp.soApp.length})</p>{a.cmp.soApp.map(a=>linha(a.id,<>{a.descricao}<br/><span style={{color:D.text3,fontSize:11}}>{[a.data&&`desde ${dBRcurta(a.data)}`,`aplicado ${f(a.aplicado)}`,a.vencimento&&`vence ${dBRcurta(a.vencimento)}`].filter(Boolean).join(" · ")}</span></>,f(a.valor)))}<p style={p}>Pode ser de outro banco ou já resgatado.</p></div>}
      </div>}
    </>}
  </Card></div>;
}
function InvestimentosTab({data,setData,currency,profileId,userId,banco,sub}){
  const [view,setView]=useState("classe");
  useEffect(()=>{if(sub?.v)setView(sub.v);},[sub]);
  const [perRF,setPerRF]=useState("mes");
  // Série histórica REAL do BCB (CDI diário + IPCA mensal) — busca 1x, cacheada
  // 12h em localStorage. IMPORTANTE: o cache não vale só por TEMPO — também
  // precisa continuar COBRINDO a data mais antiga que a carteira precisa hoje.
  // Sem isso, um CDB novo (ou editado) com data mais antiga que a já buscada
  // ficava preso mostrando "fórmula" até o cache vencer sozinho, 12h depois
  // (bug real, achado em 15/07/2026 comparando com o extrato do C6).
  function _dataMinRF(investimentos){
    const rfAtivos=soAtivos(investimentos).filter(i=>isRFAtivo(i)&&i.indice!=="Prefixado"&&i.data);
    if(!rfAtivos.length)return null;
    return rfAtivos.reduce((min,i)=>i.data<min?i.data:min,rfAtivos[0].data);
  }
  function _cacheServeBCB(dataMinAtual){
    if(!dataMinAtual)return null;
    try{
      const c=JSON.parse(localStorage.getItem("bcb_series")||"null");
      if(c&&Date.now()-c.ts<12*60*60*1000&&c.dataMin&&c.dataMin<=dataMinAtual)return c.series;
    }catch{}
    return null;
  }
  const [seriesBCB,setSeriesBCB]=useState(()=>_cacheServeBCB(_dataMinRF(data.investimentos)));
  useEffect(()=>{
    const dataMin=_dataMinRF(data.investimentos);
    if(!dataMin)return;
    if(_cacheServeBCB(dataMin))return; // cache ainda cobre a data mais antiga necessária — não busca de novo
    const [ay,am,ad]=dataMin.split("-");
    const inicioParam=`${ad}/${am}/${ay}`;
    (async()=>{
      try{
        // IPCA oficial (433) + IPCA-15 (7478, prévia do IBGE) — a prévia só
        // preenche o mês corrente, que ainda não tem número oficial publicado
        // (o IPCA sai só ~dia 10 do mês seguinte). Oficial sempre vence.
        const pega=async c=>{
          try{const r=await fetch(urlSerieBCB(c,dataMin,hojeLocal()));const l=r.ok?lerSerieBCB(await r.json()):[];if(l.length)return l;}catch{}
          try{const r=await fetch(`${WORKER}/bcb-serie?codigo=${c}&inicio=${inicioParam}`);const l=r.ok?await r.json():[];return Array.isArray(l)?l:[];}catch{return[];}
        };
        const [CDI,IPCAOficial,IPCA15]=await Promise.all([pega(12),pega(433),pega(7478)]);
        const IPCA=mesclarIPCAcomPrevia(IPCAOficial,IPCA15); // testado em calc.mjs
        if(!CDI.length&&!IPCA.length)return;
        const series={CDI,Selic:CDI,IPCA}; // CDI e Selic andam colados; usar CDI como proxy é honesto (diferença é centavos)
        setSeriesBCB(series);
        if(CDI.length&&IPCA.length)try{localStorage.setItem("bcb_series",JSON.stringify({series,ts:Date.now(),dataMin}));}catch{}
      }catch{} // falha silenciosa de propósito: fórmula fixa assume automaticamente
    })();
  },[data.investimentos]);
  const [perRVSel,setPerRVSel]=useState("mes");
  const [modal,setModal]=useState(false);const [form,setForm]=useState({});
  const [chartTicker,setChartTicker]=useState(null);const [loadingId,setLoadingId]=useState(null);
  const [modalDiv,setModalDiv]=useState(false);const [divForm,setDivForm]=useState({});
  const [modalAg,setModalAg]=useState(false);const [agForm,setAgForm]=useState({});
  const [atualizandoTodos,setAtualizandoTodos]=useState(false);
  const [aporteInput,setAporteInput]=useState(()=>String(data.aporteMensal||""));
  const [modalAporte,setModalAporte]=useState(null);const [aporteForm,setAporteForm]=useState({});
  const [modalResgate,setModalResgate]=useState(null);const [resgateForm,setResgateForm]=useState({});
  const [modalVenda,setModalVenda]=useState(null);const [vendaForm,setVendaForm]=useState({});

  // Aporta mais unidades numa ação existente e RECALCULA o preço médio
  function aportar(){
    const inv=data.investimentos.find(x=>x.id===modalAporte);
    if(!inv)return;
    const qtdNova=parseFloat(aporteForm.quantidade);
    const precoNovo=parseFloat(aporteForm.preco);
    const corretagem=parseFloat(aporteForm.corretagem)||0;
    if(!qtdNova||qtdNova<=0||!precoNovo||precoNovo<=0)return;
    const {qtdTotal,pmNovo,custoTotal:viNovo,investido,totalPago}=compraAcao(inv.quantidade||0,inv.precoMedio||0,qtdNova,precoNovo,corretagem); // testado em calc.mjs (PM = média de execução, igual à corretora)
    const precoAtual=inv.preco_atual||pmNovo;
    const valorAtual=precoAtual*qtdTotal;
    const dt=aporteForm.data||hojeLocal();
    const histAporte={data:dt,quantidade:qtdNova,preco:precoNovo,...(corretagem>0?{corretagem}:{})};
    const atualizado={...inv,quantidade:qtdTotal,precoMedio:Math.round(pmNovo*100)/100,valorInvestido:Math.round(viNovo*100)/100,valor:Math.round(viNovo*100)/100,valorAtual:Math.round(valorAtual*100)/100,lucro:Math.round((valorAtual-viNovo)*100)/100,aportes:[...(inv.aportes||[]),histAporte]};
    // Débito na conta: usa o banco escolhido no modal (default = banco do ativo)
    const bid=aporteForm.bancoId!==undefined?aporteForm.bancoId:(inv.bancoId||"");
    setData(d=>({...d,
      investimentos:d.investimentos.map(x=>x.id===inv.id?atualizado:x),
      transacoes:bid?[...d.transacoes,
        {id:uid(),tipo:"despesa",descricao:`Aporte: ${qtdNova} ${inv.ticker||inv.descricao||""}`.trim(),valor:Math.round(investido*100)/100,categoria:"Aplicação",data:dt,bancoId:bid},
        ...(corretagem>0?[{id:uid(),tipo:"despesa",descricao:`Corretagem: aporte ${inv.ticker||inv.descricao||""}`.trim(),valor:Math.round(corretagem*100)/100,categoria:"Corretagem",data:dt,bancoId:bid}]:[])
      ]:d.transacoes
    }));
    setModalAporte(null);setAporteForm({});
  }

  function vender(){
    const inv=data.investimentos.find(x=>x.id===modalVenda);
    if(!inv)return;
    const q=parseFloat(vendaForm.quantidade),p=parseFloat(vendaForm.preco),c=parseFloat(vendaForm.corretagem)||0;
    if(!q||q<=0||!p||p<=0)return;
    if(q>(inv.quantidade||0)+1e-9){alert(`Você tem ${inv.quantidade||0} unidades — não dá para vender ${q}.`);return;}
    const r=vendaAcao(inv.quantidade||0,inv.precoMedio||0,q,p,c); // testado em calc.mjs
    const dt=hojeLocal();
    const bid=vendaForm.bancoId||"";
    const pmX=inv.precoMedio||0;
    const desc=`Venda: ${q} ${inv.ticker||inv.descricao||""} (${r.resultado>=0?"lucro":"prejuízo"} ${fmtM(Math.abs(r.resultado),currency)})`;
    setData(d=>({...d,
      // Venda total ENCERRA, não apaga: até 11/08/2026 o `filter` abaixo
      // destruía aportes[], vendas[], custo e o vínculo de proventos do ativo
      // — uma posição fechada não deixava rastro nenhum.
      investimentos:r.vendeuTudo
        ?d.investimentos.map(x=>x.id!==inv.id?x:encerrarInvestimento(x,{data:dt,venda:{data:dt,quantidade:q,preco:p,...(c>0?{corretagem:c}:{}),resultado:Math.round(r.resultado*100)/100}}))
        :d.investimentos.map(x=>x.id!==inv.id?x:{...x,quantidade:r.qtdRestante,valorInvestido:Math.round(pmX*r.qtdRestante*100)/100,valor:Math.round(pmX*r.qtdRestante*100)/100,valorAtual:Math.round((x.preco_atual||pmX)*r.qtdRestante*100)/100,lucro:Math.round(((x.preco_atual||pmX)-pmX)*r.qtdRestante*100)/100,vendas:[...(x.vendas||[]),{data:dt,quantidade:q,preco:p,...(c>0?{corretagem:c}:{}),resultado:Math.round(r.resultado*100)/100}]}),
      transacoes:(bid&&r.recebidoBruto>0)?[...d.transacoes,
        {id:uid(),tipo:"receita",descricao:desc,valor:Math.round(r.recebidoBruto*100)/100,categoria:"Resgate",data:dt,bancoId:bid},
        ...(c>0?[{id:uid(),tipo:"despesa",descricao:`Corretagem: venda ${inv.ticker||inv.descricao||""}`.trim(),valor:Math.round(c*100)/100,categoria:"Corretagem",data:dt,bancoId:bid}]:[])
      ]:d.transacoes
    }));
    setModalVenda(null);setVendaForm({});
  }

  const isBR=profileId==="br";
  // RF ao vivo com a série real do BCB (mesmo caminho do card/totalRF); RV usa
  // b.valorAtual normalmente (ali é preço de mercado buscado, não fórmula
  // congelada — problema achado em 15/07/2026 era só nos ativos de RF).
  const totalInvest=soAtivos(data.investimentos).reduce((a,b)=>a+(isRFAtivo(b)?calcValorAtualRFHistorico(b,seriesBCB,new Date()).valor:valorMercado(b)),0);
  // Custo de RV vem de qtd×PM (posicaoRV), NUNCA do campo gravado valorInvestido
  // — mesmo motivo do card (bug real, 23/07/2026: valorInvestido podre depois de
  // edição manual contaminava a % geral da carteira aqui também).
  const totalInvestido=soAtivos(data.investimentos).reduce((a,b)=>a+(isRFAtivo(b)?valorAplicado(b):posicaoRV(b).custo),0);
  const totalLucro=totalInvest-totalInvestido;
  const rentTotal=totalInvestido>0?((totalInvest-totalInvestido)/totalInvestido)*100:0;

  const rendaVariavel=soAtivos(data.investimentos).filter(i=>["Ações","FII","ETF","Cripto"].includes(i.tipo));
  const rendaFixa=soAtivos(data.investimentos).filter(isRFAtivo);
  const outros=soAtivos(data.investimentos).filter(i=>i.tipo==="Outros");
  // Encerrados ficam visíveis numa aba própria: dado que ninguém confere é
  // dado morto, e o ponto de preservar a posição fechada é justamente poder
  // auditar o realizado depois.
  const encerrados=soEncerrados(data.investimentos).sort((a,b)=>String(b.dataEncerramento||"").localeCompare(String(a.dataEncerramento||"")));
  const realizadoTotal=encerrados.reduce((a,i)=>a+(i.vendas||[]).reduce((s,v)=>s+(v.resultado||0),0),0);
  const totalRV=rendaVariavel.reduce((a,b)=>a+valorMercado(b),0);
  // Ao vivo com a série real do BCB (mesmo caminho do card) — NÃO usa b.valorAtual
  // (campo congelado, gravado com a fórmula de taxa fixa; bug real, achado em 15/07/2026).
  const totalRF=rendaFixa.reduce((a,b)=>a+calcValorAtualRFHistorico(b,seriesBCB,new Date()).valor,0);
  const totalOu=outros.reduce((a,b)=>a+valorMercado(b),0);

  // ⚠️ Comparação por STRING, não por new Date(). `new Date("2026-08-01")` é
  // meia-noite UTC; em fuso negativo (São Paulo −3, Nova York −4) isso vira
  // 31/07 local e o provento do dia 1º caía no mês ANTERIOR — some do "Recebido
  // este mês" e do total. Verificado em 21/08/2026 rodando o mesmo filtro em 4
  // fusos: SP e NY divergem, Sydney e UTC não. String ISO ordena e recorta sem
  // nunca tocar em fuso. É o mesmo motivo de _ymdC existir no calc.mjs.
  const divMes=(data.dividendos||[]).filter(d=>mesDe(d?.data)===mesKeyAtual);
  const totDiv=divMes.reduce((a,b)=>a+b.valor,0);
  const hojeStr=hojeLocal();
  // Próximos dividendos: só os com data futura (ou no máximo 7 dias atrás), evita datas velhas
  const proxDiv=soAtivos(data.investimentos).filter(i=>i.prox_dividendo&&i.prox_dividendo>=hojeStr).sort((a,b)=>a.prox_dividendo.localeCompare(b.prox_dividendo));
  // Dividendos com data já vencida (para avisar que precisam atualizar)
  const divVencidos=soAtivos(data.investimentos).filter(i=>i.prox_dividendo&&i.prox_dividendo<hojeStr);
  // Proventos agendados manualmente (a receber)
  const agendados=(data.proventosAgendados||[]).slice().sort((a,b)=>(a.dataPagamento||"").localeCompare(b.dataPagamento||""));
  const agFuturos=agendados.filter(a=>(a.dataPagamento||"")>=hojeStr);
  const agVencidos=agendados.filter(a=>(a.dataPagamento||"")<hojeStr);
  const totalAgTotal=totalProventoAgendado; // testado em calc.mjs
  const totalAReceber=agFuturos.reduce((s,a)=>s+totalAgTotal(a),0);
  const em7=addDias(hojeLocal(),7);
  const agProximos=agFuturos.filter(a=>(a.dataPagamento||"")<=em7);
  // Estimativa de renda passiva pelo DY histórico
  // Estimativa em R$ usa o DY LÍQUIDO quando o Worker o calculou; cai no bruto
  // só para ativo cujo dy veio do Yahoo (AU/US), onde não há retenção na fonte
  // equivalente. `liquido` diz qual base foi usada, para o rótulo não mentir.
  const estDY=soAtivos(data.investimentos).filter(i=>i.dy>0&&valorMercado(i)>0).map(i=>{
    const usaLiq=Number.isFinite(i.dy_liquido);
    return {ticker:i.ticker||i.descricao||i.tipo,dy:i.dy,liquido:usaLiq,ir:i.ir_jcp,
            anual:valorMercado(i)*(usaLiq?i.dy_liquido:i.dy)/100};
  }).sort((a,b)=>b.anual-a.anual);
  const totEstAnual=estDY.reduce((s,x)=>s+x.anual,0);

  async function buscarDados(inv){
    // isRFAtivo, não a comparação literal: a condição estava duplicada aqui e
    // em calc.mjs, e divergir significaria calcular o lucro por fórmulas
    // diferentes conforme o preço chegasse por um caminho ou pelo outro.
    if(isRFAtivo(inv)){
      // Série real do BCB quando disponível (mesmo caminho do card) — corrige na ORIGEM
      // o campo inv.valorAtual, em vez de cada tela que o lê ter que saber disso.
      const va=calcValorAtualRFHistorico(inv,seriesBCB,new Date()).valor;
      setData(d=>({...d,investimentos:d.investimentos.map(x=>x.id===inv.id?{...x,fonteCotacao:"bcb",valorAtual:va,lucro:posicaoRV({...x,valorAtual:va}).lucro,preco_atual:va/(inv.quantidade||1)}:x)}));
      return;
    }
    if(!inv.ticker) return;
    setLoadingId(inv.id);
    const real=await fetchPrecoReal(inv.ticker, profileId, true);
    if(real?.preco_atual){
      const va=real.preco_atual*(inv.quantidade||1);
      const lucro=posicaoRV({...inv,valorAtual:va}).lucro;
      // Usa dados de dividendo REAIS do Yahoo quando disponíveis
      const divUpdate={};
      if(real.dy!=null) divUpdate.dy=Math.round(real.dy*100)/100;
      // DY líquido de IR (15% só sobre JCP; dividendo é isento). Vem calculado
      // do Worker, pelos proventos reais — a estimativa em R$ usa ESTE, para
      // ficar na mesma base dos proventos recebidos (G2), que também são
      // líquidos. Bruto e líquido lado a lado em bases diferentes seria a
      // mesma armadilha das duas definições de custo.
      if(real.dy_liquido!=null) divUpdate.dy_liquido=Math.round(real.dy_liquido*100)/100;
      // A alíquota vem JUNTO do número, do Worker. O app NÃO tem cópia: quando
      // a lei mudar de novo (há menção a 20% em 2028, não confirmada), muda-se
      // a tabela no Worker e o rótulo aqui acompanha sozinho. Duas cópias da
      // mesma regra divergem — isRFAtivo teve 6, a cadeia || teve 24.
      if(real.ir_jcp!=null) divUpdate.ir_jcp=real.ir_jcp;
      if(real.prox_dividendo) divUpdate.prox_dividendo=real.prox_dividendo;
      if(real.ex_dividendo) divUpdate.ex_dividendo=real.ex_dividendo;
      if(real.valor_dividendo!=null) divUpdate.valor_dividendo=Math.round(real.valor_dividendo*100)/100;
      setData(d=>({...d,investimentos:d.investimentos.map(x=>x.id===inv.id?{...x,fonteCotacao:"worker",preco_atual:real.preco_atual,variacao_dia:real.variacao_dia,valorAtual:va,lucro,...divUpdate,ultimaAtualizacao:new Date().toLocaleTimeString("pt-BR")}:x)}));
      // Só pede ao Claude o que o Yahoo NÃO trouxe (resumo, ou dividendo faltante)
      // ⚠️ `dy`, `valor_dividendo` e `preco_atual` NÃO se pedem ao modelo.
      // Até 25/08/2026 o app pedia os três quando o Worker não trazia, e
      // gravava cru: o `dy` do BR vinha em FRAÇÃO (0,088 em vez de 8,8%) e
      // aparecia 100× menor na estimativa de renda; o preço entrava no
      // patrimônio e no snapshot congelado por 24 meses, sem como detectar.
      // Só `resumo` (texto) continua vindo daqui. Sem fonte, campo VAZIO —
      // vazio é informação, número alucinado não é.
      if(!inv.resumo){
        try{
          const mercado=nomeMercado(profileId);
          const txt=await askClaude(`Para o ativo ${inv.ticker} na ${mercado}, retorne APENAS JSON: {"resumo":"1 frase sobre perspectiva atual"}. Não invente números.`,200);
          const extra=JSON.parse(txt);
          const limpo={};
          if(extra.resumo) limpo.resumo=extra.resumo;   // só texto
          if(Object.keys(limpo).length) setData(d=>({...d,investimentos:d.investimentos.map(x=>x.id===inv.id?{...x,...limpo}:x)}));
        }catch{}
      }
    }else{
      // ⚠️ REMOVIDO em 25/08/2026: aqui o app pedia o PREÇO de fechamento ao
      // modelo e gravava em preco_atual, valorAtual e lucro. Um preço alucinado
      // é INDETECTÁVEL — R$ 18,60 e R$ 19,40 são igualmente plausíveis — e ia
      // parar no snapshot mensal, congelado por 24 meses, alimentando "No mês"
      // e "No ano". Sem cotação apurada, o ativo fica SEM preço e a tela avisa,
      // em vez de mostrar um número que ninguém pode conferir. Regra nº 4.
      console.warn(`[cotação] ${inv.ticker}: fonte não retornou preço — campo fica vazio (nunca preenchido por IA)`);
    }
    setLoadingId(null);
  }

  const invRefreshRef = useRef(null);
  useEffect(()=>{
    invRefreshRef.current=setInterval(async()=>{
      const ativos=soAtivos(data.investimentos).filter(i=>i.ticker||isRFAtivo(i));
      for(const inv of ativos) await buscarDados(inv);
    },60000);
    return()=>clearInterval(invRefreshRef.current);
  },[data.investimentos.length,profileId]);

  async function atualizarTodos(){
    setAtualizandoTodos(true);
    const ativos=soAtivos(data.investimentos).filter(i=>i.ticker||isRFAtivo(i));
    for(const inv of ativos){await buscarDados(inv);}
    setAtualizandoTodos(false);
  }

  function saveInv(){
    // Estado impossível é BARRADO na gravação: `tipo` vem de um select e nada
    // cruzava a escolha com os campos preenchidos, então uma ação cadastrada
    // como "Renda Fixa" tinha o valor projetado por CDI e nunca buscava
    // cotação — falha silenciosa. A regra é pura (calc.mjs) para não virar
    // condição inline duplicada, que é o defeito que o isRFAtivo já teve.
    const erro=validaInvestimento({tipo:form.tipo,ticker:form.ticker,precoMedio:form.precoMedio});
    if(erro){alert(erro.mensagem);return;}
    const isRF=isRFAtivo({tipo:form.tipo});
    // RF: o campo "Valor investido" do formulário é a verdade (é digitado).
    // RV (ações etc.): o custo é SEMPRE PM×quantidade — o form.valorInvestido
    // aqui é o valor VELHO herdado do {...inv} da edição (o campo nem aparece
    // no modal de ações), e usá-lo preservava dado podre pra sempre (bug real,
    // 23/07/2026: CXSE3 com % errada porque uma edição antiga congelou o custo).
    const vi=isRF
      ?(parseFloat(form.valorInvestido)||parseFloat(form.precoMedio||0)*parseFloat(form.quantidade||1)||0)
      :(parseFloat(form.precoMedio||0)*parseFloat(form.quantidade||1)||parseFloat(form.valorInvestido)||0);
    const i={id:form.editId||uid(),tipo:form.tipo||"Ações",descricao:form.descricao||"",ticker:(form.ticker||"").toUpperCase(),quantidade:parseFloat(form.quantidade)||1,precoMedio:parseFloat(form.precoMedio)||0,valorInvestido:vi,valor:vi,data:form.data||hojeLocal(),bancoId:form.bancoId||null,indice:form.indice||"CDI",taxaRF:parseFloat(form.taxaRF)||0,pctIndice:parseFloat(form.pctIndice)||100,rfTipo:form.rfTipo||"pct",vencimento:form.vencimento||""};
    if(isRF){i.valorAtual=calcValorAtualRFHistorico(i,seriesBCB,new Date()).valor;i.lucro=i.valorAtual-vi;}
    const corretagem=parseFloat(form.corretagem)||0;
    // corretagemCompra é a do CADASTRO. O acumulado vem de corretagemDeCompra(),
    // que soma esta com a de cada aporte — não existe um campo somado gravado,
    // de propósito: campo derivado que se grava é campo que envelhece podre
    // (foi assim que valorInvestido virou o bug do CXSE3). Na EDIÇÃO o valor
    // antigo é preservado quando o form não traz corretagem, senão editar
    // qualquer campo apagaria a corretagem original.
    const corretagemAnterior=form.editId?(data.investimentos.find(x=>x.id===form.editId)||{}).corretagemCompra:0;
    const corrCad=corretagem>0?corretagem:(corretagemAnterior||0);
    if(corrCad>0)i.corretagemCompra=corrCad;
    const debita=!form.editId&&form.bancoId&&form.debitarBanco!==false&&vi>0;
    const novasTx=[];
    if(debita){
      const aplicTx={id:uid(),tipo:"despesa",descricao:`Aplicação: ${i.ticker||i.descricao||i.tipo}`,valor:vi,categoria:"Aplicação",data:i.data,bancoId:i.bancoId};
      i.aplicacaoTxId=aplicTx.id;novasTx.push(aplicTx);
      // Corretagem NÃO entra no preço médio (PM = média de execução, igual à corretora):
      // vira despesa real e visível na categoria "Corretagem".
      if(corretagem>0)novasTx.push({id:uid(),tipo:"despesa",descricao:`Corretagem: compra ${i.ticker||i.descricao||i.tipo}`,valor:corretagem,categoria:"Corretagem",data:i.data,bancoId:i.bancoId});
    }
    setData(d=>({...d,investimentos:form.editId?d.investimentos.map(x=>x.id===form.editId?i:x):[...d.investimentos,i],transacoes:novasTx.length?[...d.transacoes,...novasTx]:d.transacoes}));setModal(false);setForm({});
  }
  // Resgatou ou apagou no app: o banco ainda mostra o CDB por uns dias; não sugerir de volta.
  function semSugerir(d,inv){
    if(!isRFAtivo(inv)||!banco?.r?.bancos)return d;
    const x=analise(banco.r,d,seriesBCB).cmp.pares.find(p=>p.app.id===inv.id);
    return x?{...d,bancoFora:[...new Set([...(d.bancoFora||[]),x.banco.id])]}:d;
  }
  // Provento guarda `investimentoId` além do ticker. O ticker continua gravado
  // (é o que você lê na lista, e é o fallback dos lançamentos antigos), mas o
  // id é quem resolve ticker reaproveitado e duas posições do mesmo papel.
  function saveDiv(){
    // Provento com data futura entra na série do mês errado e contamina média e
    // yield. Regra pura (calc.mjs) para não virar condição inline duplicada.
    const dt=divForm.data||hojeLocal();
    const erro=validaProvento({data:dt,valor:divForm.valor},{hoje});
    if(erro){alert(erro.mensagem);return;}
    const ir=parseFloat(divForm.irRetido);
    const d={id:divForm.editId||uid(),ticker:divForm.ticker||"",investimentoId:divForm.investimentoId||null,valor:parseFloat(divForm.valor)||0,data:dt,tipo:divForm.tipo||"Dividendo",...(Number.isFinite(ir)&&ir>0?{irRetido:ir}:{})};setData(dd=>({...dd,dividendos:divForm.editId?(dd.dividendos||[]).map(x=>x.id===divForm.editId?d:x):[...(dd.dividendos||[]),d]}));setModalDiv(false);setDivForm({});}
  function saveAg(){const q=parseFloat(agForm.quantidade)||0,va=parseFloat(agForm.valorAcao)||0;const a={id:agForm.editId||uid(),ticker:(agForm.ticker||"").toUpperCase(),valorAcao:va,quantidade:q,dataPagamento:agForm.dataPagamento||hojeStr,dataCom:agForm.dataCom||"",tipo:agForm.tipo||"Dividendo"};setData(dd=>({...dd,proventosAgendados:agForm.editId?(dd.proventosAgendados||[]).map(x=>x.id===agForm.editId?a:x):[...(dd.proventosAgendados||[]),a]}));setModalAg(false);setAgForm({});}
  function receberAg(a){const total=totalAgTotal(a);if(!window.confirm(`Marcar como recebido? Vai lançar ${fmtM(total,currency)} de ${a.ticker} nos proventos recebidos.`))return;setData(dd=>({...dd,dividendos:[...(dd.dividendos||[]),{id:uid(),ticker:a.ticker,investimentoId:(casaProvento({ticker:a.ticker,data:a.dataPagamento},dd.investimentos)||{}).id||null,valor:Math.round(total*100)/100,data:a.dataPagamento,tipo:a.tipo||"Dividendo"}],proventosAgendados:(dd.proventosAgendados||[]).filter(x=>x.id!==a.id)}));}
  function delAg(id){setData(dd=>({...dd,proventosAgendados:(dd.proventosAgendados||[]).filter(x=>x.id!==id)}));}

  const isRFForm=isRFAtivo({tipo:form.tipo});

  function InvList({invs,emptyMsg}){
    return invs.length===0?<p style={{fontSize:13,color:D.text3,padding:"12px 0"}}>{emptyMsg}</p>:<div style={{display:"flex",flexDirection:"column",gap:8}}>
      {invs.map(inv=>{
        // RF é função pura do tempo (sem preço de mercado a buscar) — recalcula
        // SEMPRE ao vivo. Usa a série histórica REAL do BCB quando ela cobre o
        // período do ativo; senão cai para a fórmula de taxa fixa, sem avisos
        // falsos de precisão (calcValorAtualRFHistorico já decide isso sozinho).
        const isRFItem=isRFAtivo(inv);
        const erroCad=validaInvestimento(inv);
        const rfCalc=isRFItem?calcValorAtualRFHistorico(inv,seriesBCB,new Date()):null;
        // RV: custo/ganho/% SEMPRE de qtd×PM (posicaoRV, testado em calc.mjs) —
        // nunca do campo gravado valorInvestido, que podia estar podre depois de
        // uma edição manual (bug real, 23/07/2026: CXSE3 com % errada no card).
        const rvCalc=isRFItem?null:posicaoRV(inv);
        const custo=isRFItem?valorAplicado(inv):rvCalc.custo;
        const atual=isRFItem?rfCalc.valor:rvCalc.atual;
        const lucro=isRFItem?(atual-custo):rvCalc.lucro;
        const lpct=isRFItem?(custo>0?(lucro/custo*100):0):rvCalc.pct;
        return <div key={inv.id} style={{background:D.bg3,borderRadius:10,padding:"12px 14px",border:`1px solid ${lucro>0?D.green+"33":lucro<0?D.red+"33":D.border}`}}>
          <div style={{display:"flex",alignItems:"flex-start",justifyContent:"space-between",gap:8}}>
            <div style={{flex:1}}>
              <div style={{display:"flex",alignItems:"center",gap:8,flexWrap:"wrap"}}>
                {inv.ticker&&<span onClick={()=>setChartTicker(inv.ticker)} style={{fontSize:14,fontWeight:700,color:D.blue,cursor:"pointer",textDecoration:"underline"}}>{inv.ticker}</span>}
                <span style={{fontSize:12,color:D.text2}}>{inv.descricao||inv.tipo}</span>
                {/* Legado inválido: o saveInv barra na gravação, mas importar,
                    restaurar backup e merge entre aparelhos NÃO passam por lá.
                    Ativo que entrou por essas vias nunca seria validado — daí o
                    selo. Avisa que o número não é confiável; não esconde nada. */}
                {erroCad&&<span title={erroCad.mensagem} style={{fontSize:9,fontWeight:700,color:D.gold,border:`1px solid ${D.gold}66`,borderRadius:5,padding:"1px 5px",cursor:"help",flexShrink:0}}>⚠ cadastro</span>}
                {inv.ultimaAtualizacao&&<span style={{fontSize:9,color:D.text3}}>🕐 {inv.ultimaAtualizacao}</span>}
              </div>
              {isRFItem?<p style={{margin:"2px 0 0",fontSize:11,color:D.text3}}>{inv.rfTipo==="pct"?`${inv.pctIndice||100}% ${inv.indice}`:`${inv.indice}+${inv.taxaRF||0}%`}{inv.vencimento&&` · Venc: ${inv.vencimento}`}</p>
              :<p style={{margin:"2px 0 0",fontSize:11,color:D.text3}}>{inv.quantidade}un · PM:{fmtM(inv.precoMedio||0,currency)}{inv.preco_atual?` · Atual:${fmtM(inv.preco_atual,currency)}`:""}</p>}
              {erroCad&&<p style={{margin:"3px 0 0",fontSize:10,color:D.gold,lineHeight:1.4}}>{erroCad.mensagem}</p>}
              {/* Primeira vez que custoComCustos ≠ custo aparece na tela. Só é
                  mostrado quando há corretagem — quem não paga não vê ruído. */}
              {!isRFItem&&rvCalc.corretagens>0&&<p style={{margin:"3px 0 0",fontSize:10,color:D.text3}}>
                custo {fmtM(rvCalc.custo,currency)} + corretagem {fmtM(rvCalc.corretagens,currency)} = <b style={{color:D.text2}}>{fmtM(rvCalc.custoComCustos,currency)}</b> na apuração
              </p>}
            </div>
            <div style={{display:"flex",gap:4,alignItems:"center",flexShrink:0}}>
              <div style={{textAlign:"right"}}>
                <p style={{margin:0,fontSize:15,fontWeight:700,color:D.text}}>{fmtM(atual,currency)}</p>
                <p style={{margin:0,fontSize:11,color:lucro>=0?D.green:D.red,fontWeight:600}}>{lucro>=0?"+":""}{fmtM(lucro,currency)} ({lpct>=0?"+":""}{lpct.toFixed(1)}%)</p>
                {isRFItem&&(()=>{const L=calcValorLiquidoRF(inv,new Date(),seriesBCB);return <p style={{margin:"2px 0 0",fontSize:10,color:D.text3}}>líquido: <span style={{color:D.text2,fontWeight:600}}>{fmtM(L.valorLiquido,currency)}</span> <span style={{color:D.text3}}>(IR {fmtM(L.imposto,currency)})</span></p>;})()}
              </div>
              <button onClick={()=>buscarDados(inv)} disabled={loadingId===inv.id} style={{border:"none",background:"none",cursor:"pointer",fontSize:15,opacity:loadingId===inv.id?0.4:1,color:D.green,flexShrink:0}}>{loadingId===inv.id?"⏳":"🔄"}</button>
              {!isRFItem&&<button onClick={()=>{setModalAporte(inv.id);setAporteForm({});}} title="Aportar mais (recalcula preço médio)" style={{border:"none",background:"none",cursor:"pointer",fontSize:14,color:D.blue}}>➕</button>}
              {!isRFItem&&<button onClick={()=>{setModalVenda(inv.id);setVendaForm({preco:inv.preco_atual?String(inv.preco_atual):"",bancoId:inv.bancoId||""});}} title="Vender (parcial ou total)" style={{border:"none",background:"none",cursor:"pointer",fontSize:14,color:D.gold}}>➖</button>}
              <button onClick={()=>{setModalResgate(inv.id);setResgateForm({valor:String(valorMercado(inv)),bancoId:inv.bancoId||""});}} title="Resgatar (devolver à conta)" style={{border:"none",background:"none",cursor:"pointer",fontSize:14,color:D.green}}>💵</button>
              <button onClick={()=>{setModal(true);setForm({...inv,editId:inv.id});}} style={{border:"none",background:"none",cursor:"pointer",fontSize:12,color:D.text3}}>✏️</button>
              <button onClick={()=>setData(d=>({...semSugerir(d,inv),investimentos:d.investimentos.filter(x=>x.id!==inv.id),transacoes:inv.aplicacaoTxId?d.transacoes.filter(t=>t.id!==inv.aplicacaoTxId):d.transacoes}))} style={{border:"none",background:"none",cursor:"pointer",fontSize:12,color:D.red}}>🗑</button>
            </div>
          </div>
          {isRFItem&&<div style={{marginTop:6,display:"flex",gap:6,flexWrap:"wrap"}}>
            <Badge color={D.gold}>Taxa: {calcRFAnual(inv).toFixed(2)}% a.a.</Badge>
            {rfCalc.fonte==="historico"
              ?<Badge color={D.blue}>📊 histórico real (BCB)</Badge>
              :<Badge color={D.text3}>≈ taxa fixa aproximada</Badge>}
          </div>}
          {!isRFItem&&inv.dy>0&&<div style={{marginTop:6,display:"flex",gap:6}}><Badge color={D.gold}>DY {inv.dy}%</Badge>{inv.prox_dividendo&&<Badge color={D.green}>Div: {inv.prox_dividendo}</Badge>}</div>}
          {inv.resumo&&<p style={{margin:"6px 0 0",fontSize:11,color:D.text3,borderTop:`1px solid ${D.border}`,paddingTop:6}}>{inv.resumo}</p>}
        </div>;
      })}
    </div>;
  }

  return <div style={{display:"flex",flexDirection:"column",gap:"1rem"}}>
    {chartTicker&&<ChartModal ticker={chartTicker} currency={currency} market={profileId} userId={userId} onClose={()=>setChartTicker(null)}/>}
    <Card glow style={{background:`linear-gradient(135deg,${D.bg3},${D.card2})`,border:`1px solid ${D.blue}33`}}>
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",flexWrap:"wrap",gap:8}}>
        <div>
          <p style={{fontSize:10,color:D.text3,textTransform:"uppercase",letterSpacing:"1px",marginBottom:4}}>Total investido · Atualizado em {hoje.toLocaleDateString("pt-BR")}</p>
          <p style={{fontSize:30,fontWeight:800,color:D.text}}>{fmtM(totalInvest,currency)}</p>
          <p style={{fontSize:13,color:totalLucro>=0?D.green:D.red,marginTop:2}}>{totalLucro>=0?"▲":"▼"} {fmtM(Math.abs(totalLucro),currency)} ({rentTotal>=0?"+":""}{rentTotal.toFixed(2)}%)</p>
        </div>
        <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
          <Btn sm onClick={()=>{setModal(true);setForm({});}} color={D.blue}>+ Novo ativo</Btn>
          <Btn sm onClick={atualizarTodos} disabled={atualizandoTodos} color={D.green} outline>{atualizandoTodos?"Atualizando...":"🔄 Atualizar todos"}</Btn>
          <Btn sm onClick={()=>{setModalDiv(true);setDivForm({});}} color={D.gold} outline>💰 Dividendo</Btn>
        </div>
      </div>
    </Card>

    {(()=>{ // 📈 Rentabilidade da Renda Fixa (dia/mês/ano/desde o início) — testado em calc.mjs
      const rf=soAtivos(data.investimentos).filter(isRFAtivo);
      if(!rf.length)return null;
      const hoje=new Date();
      const R=rentabilidadeRF(rf,hoje,seriesBCB);
      const PERIODOS={dia:{lbl:"1 dia",ini:new Date(hoje.getFullYear(),hoje.getMonth(),hoje.getDate()-1)},mes:{lbl:"No mês",ini:new Date(hoje.getFullYear(),hoje.getMonth(),1)},ano:{lbl:"No ano",ini:new Date(hoje.getFullYear(),0,1)},inicio:{lbl:"Desde o início",ini:new Date(Math.min(...rf.map(i=>new Date(i.data).getTime())))}};
      const p=PERIODOS[perRF];
      const serie=serieRentabilidadeRF(rf,p.ini,hoje,seriesBCB);
      const info=perRF==="inicio"?R.desdeInicio:R[perRF];
      const maxAbs=Math.max(...serie.map(s=>Math.abs(s.pct)),0.01);
      const pts=serie.map((s,i)=>`${8+(i/Math.max(1,serie.length-1))*284},${64-(s.pct/maxAbs)*50}`).join(" ");
      return <Card>
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",gap:8}}>
          <p style={{fontSize:11,color:D.text3,margin:"0 0 2px",letterSpacing:0.5}}>RENTABILIDADE · RENDA FIXA</p>
          {R.fonte==="historico"&&<Badge color={D.blue}>📊 histórico real</Badge>}
          {R.fonte==="misto"&&<Badge color={D.text3}>≈ parcialmente estimado</Badge>}
          {R.fonte==="formula"&&<Badge color={D.text3}>≈ taxa fixa aproximada</Badge>}
        </div>
        <p style={{fontSize:20,fontWeight:800,color:D.text,margin:"0 0 2px"}}>{fmtM(R.valorTotal,currency)}</p>
        {(()=>{const totalLiq=rf.reduce((a,i)=>a+calcValorLiquidoRF(i,hoje,seriesBCB).valorLiquido,0);const totalIR=rf.reduce((a,i)=>a+calcValorLiquidoRF(i,hoje,seriesBCB).imposto,0);return <p style={{fontSize:11,color:D.text3,margin:"0 0 10px"}}>líquido de IR: <span style={{color:D.text2,fontWeight:600}}>{fmtM(totalLiq,currency)}</span> {totalIR>0.005&&<span>(IR estimado: {fmtM(totalIR,currency)})</span>}</p>;})()}
        <div style={{display:"flex",gap:6,marginBottom:10,flexWrap:"wrap"}}>
          {Object.entries(PERIODOS).map(([k,v])=><button key={k} onClick={()=>setPerRF(k)} style={{padding:"5px 10px",borderRadius:8,border:"none",cursor:"pointer",fontSize:11,fontWeight:perRF===k?700:400,background:perRF===k?D.green:"transparent",color:perRF===k?"#04120a":D.text3}}>{v.lbl}</button>)}
        </div>
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"baseline",marginBottom:6}}>
          <span style={{fontSize:12,color:D.text3}}>Rendeu no período</span>
          <span style={{fontSize:16,fontWeight:700,color:(info.valor||0)>=0?D.green:D.red}}>{(info.valor||0)>=0?"+":""}{fmtM(info.valor||0,currency)} {info.pct!=null&&<span style={{fontSize:12}}>({info.pct>=0?"+":""}{info.pct.toFixed(2)}%)</span>}</span>
        </div>
        {serie.length>1&&<svg viewBox="0 0 300 70" style={{width:"100%",height:"auto",display:"block"}}>
          <line x1="8" y1="64" x2="292" y2="64" stroke={D.border} strokeWidth="1"/>
          <polyline points={pts} fill="none" stroke={(info.valor||0)>=0?D.green:D.red} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round"/>
        </svg>}
      </Card>;})()}

    {(()=>{ // 📊 Rentabilidade da Renda Variável (ações) — testado em calc.mjs
      const acoes=soAtivos(data.investimentos).filter(i=>!isRFAtivo(i)); // corrigido 15/07 (mesma classe do bug de ontem — cópia que escapou)
      if(!acoes.length)return null;
      const R=rentabilidadeAcoes(data.investimentos,data.historico,new Date());
      const valorAtual=R.desdeInicio.valorAtual;
      const [perRV,infoRV]=perRVSel==="mes"?["No mês",R.mes]:perRVSel==="ano"?["No ano",R.ano]:["Desde o início",R.desdeInicio];
      return <Card>
        <p style={{fontSize:11,color:D.text3,margin:"0 0 2px",letterSpacing:0.5}}>RENTABILIDADE · RENDA VARIÁVEL</p>
        <p style={{fontSize:20,fontWeight:800,color:D.text,margin:"0 0 10px"}}>{fmtM(valorAtual,currency)}</p>
        <div style={{display:"flex",gap:6,marginBottom:10,flexWrap:"wrap"}}>
          {[["mes","No mês"],["ano","No ano"],["inicio","Desde o início"]].map(([k,l])=><button key={k} onClick={()=>setPerRVSel(k)} style={{padding:"5px 10px",borderRadius:8,border:"none",cursor:"pointer",fontSize:11,fontWeight:perRVSel===k?700:400,background:perRVSel===k?D.blue:"transparent",color:perRVSel===k?"#fff":D.text3}}>{l}</button>)}
        </div>
        {(perRVSel!=="inicio"&&!infoRV.temBase)?
          // "Sem base" é estado declarado, não tela em branco: antes, uma foto
          // antiga sem o campo `ativos` (gravada antes de 10/07/2026) fazia o
          // período inteiro sumir sem explicação em AU e US.
          <p style={{fontSize:12,color:D.text3}}>Sem foto utilizável de {perRV==="No mês"?"o mês anterior":"início do ano"} para comparar — a comparação precisa de um snapshot com a carteira detalhada, e o mais antigo disponível não tem esse detalhe. Aparece no próximo fechamento de mês.</p>
        :<div style={{display:"flex",flexDirection:"column",gap:2}}>
          {/* Data ESTIMADA não pode ser exibida como conhecida. Com `em`, mostra
              o dia; sem ele, mostra só o mês e diz que o dia foi estimado. */}
          {perRVSel!=="inicio"&&infoRV.desde&&<p style={{fontSize:10,color:D.text3,margin:0}}>
            {infoRV.janelaExata
              ?`base: foto de ${String(infoRV.desde).split("-").reverse().join("/")}`
              :`base: foto de ${new Date(String(infoRV.desde)+"T12:00:00").toLocaleDateString("pt-BR",{month:"long",year:"numeric"})} · dia exato não registrado (snapshot anterior a 11/08/2026), estimado como fim do mês`}
          </p>}
          <div style={{display:"flex",justifyContent:"space-between",alignItems:"baseline"}}>
          <span style={{fontSize:12,color:D.text3}}>{perRV==="Desde o início"?"Ganho acumulado":"Variação no período"}</span>
          <span style={{fontSize:16,fontWeight:700,color:(infoRV.valor||0)>=0?D.green:D.red}}>{(infoRV.valor||0)>=0?"+":""}{fmtM(infoRV.valor||0,currency)} {infoRV.pct!=null&&<span style={{fontSize:12}}>({infoRV.pct>=0?"+":""}{infoRV.pct.toFixed(2)}%)</span>}</span>
          </div>
        </div>}
        <p style={{fontSize:10,color:D.text3,margin:"8px 0 0"}}>Sem granularidade diária: ações dependem do preço de mercado, não de fórmula — "1 dia" chega quando houver preço de fechamento guardado dia a dia.</p>
      </Card>;})()}

    {(()=>{ // 🥧 Composição da carteira de ações — testado em calc.mjs
      const C=composicaoAcoes(soAtivos(data.investimentos));
      if(C.length<2)return null;
      const CS=2*Math.PI*42;let off=0;
      return <Card>
        <p style={{fontSize:13,fontWeight:700,color:D.text,marginBottom:10}}>🥧 Composição da carteira (ações)</p>
        <div style={{display:"flex",gap:20,alignItems:"center",flexWrap:"wrap"}}>
          <svg viewBox="0 0 120 120" style={{width:130,height:130,flexShrink:0}}>
            {C.map((c,i)=>{const fr=c.pct/100;const el=<circle key={c.ticker} cx="60" cy="60" r="42" fill="none" stroke={CORES[i%CORES.length]} strokeWidth="16" strokeDasharray={`${Math.max(0,fr*CS-1.5)} ${CS}`} strokeDashoffset={-off*CS} transform="rotate(-90 60 60)"/>;off+=fr;return el;})}
          </svg>
          <div style={{flex:1,minWidth:180}}>
            {C.map((c,i)=><div key={c.ticker} style={{display:"flex",justifyContent:"space-between",fontSize:12,padding:"4px 0"}}>
              <span style={{color:D.text2}}><span style={{display:"inline-block",width:8,height:8,borderRadius:4,background:CORES[i%CORES.length],marginRight:6}}/>{c.ticker}</span>
              <span style={{color:D.text,fontWeight:600}}>{c.pct.toFixed(1)}% <span style={{color:D.text3,fontWeight:400}}>· {fmtM(c.valor,currency)}</span></span>
            </div>)}
          </div>
        </div>
      </Card>;})()}

    {/* Meta de aporte mensal */}
    <Card>
      <p style={{fontSize:13,fontWeight:700,color:D.text,marginBottom:6}}>🎯 Meta de aporte mensal</p>
      <div style={{display:"flex",gap:6,flexWrap:"wrap",alignItems:"center"}}>
        <input type="number" value={aporteInput} onChange={e=>setAporteInput(e.target.value)} placeholder={`Valor (${currency})`} style={{flex:1,minWidth:120}}/>
        <Btn sm color={D.green} onClick={()=>setData(d=>({...d,aporteMensal:parseFloat(aporteInput)||0}))}>Salvar meta</Btn>
      </div>
      {data.aporteMensal>0&&(()=>{
        // CONSUMIDOR 2 migrado (11/08/2026): RV usa posicaoRV(qtd×PM); RF segue
        // no valor digitado, que lá é a verdade. Δ zero nos dados de hoje —
        // os 2 ativos do mês são RF, cujo caminho não mudou.
        const invMes=soAtivos(data.investimentos).filter(i=>mesDe(i.data)===mesKeyAtual).reduce((a,b)=>a+(isRFAtivo(b)?valorAplicado(b):posicaoRV(b).custo),0);
        const pct=Math.min(100,Math.round(invMes/data.aporteMensal*100));
        const cor=pct>=100?D.green:pct>=50?D.gold:D.red;
        return <div style={{marginTop:8}}>
          <div style={{display:"flex",justifyContent:"space-between",fontSize:12,marginBottom:4}}>
            <span style={{color:D.text3}}>Aportado este mês</span>
            <span style={{color:cor,fontWeight:600}}>{fmtM(invMes,currency)} / {fmtM(data.aporteMensal,currency)}</span>
          </div>
          <div style={{height:8,background:D.bg3,borderRadius:4,overflow:"hidden"}}><div style={{height:"100%",width:`${pct}%`,background:cor,transition:"width .3s"}}/></div>
          <p style={{margin:"4px 0 0",fontSize:11,color:D.text3}}>{pct>=100?"✅ Meta atingida este mês!":`Faltam ${fmtM(Math.max(0,data.aporteMensal-invMes),currency)} para a meta`}</p>
        </div>;
      })()}
    </Card>

    <div style={{display:"flex",gap:4,background:D.card,borderRadius:10,padding:4,border:`1px solid ${D.border}`}}>
      {[["classe","Por Classe"],["rv","Renda Variável"],["rf","Renda Fixa"],["proventos","Proventos"],...(encerrados.length?[["encerrados",`Encerrados (${encerrados.length})`]]:[])].map(([v,l])=><button key={v} onClick={()=>setView(v)} style={{flex:1,padding:"7px 8px",borderRadius:8,border:"none",cursor:"pointer",fontSize:11,fontWeight:view===v?700:400,background:view===v?D.blue:"transparent",color:view===v?"#fff":D.text3,whiteSpace:"nowrap"}}>{l}</button>)}
    </div>

    {view==="classe"&&<div style={{display:"flex",flexDirection:"column",gap:10}}>
      {[{label:"Renda Variável",icon:"📈",color:D.blue,invs:rendaVariavel,total:totalRV},{label:"Renda Fixa",icon:"🏛️",color:D.gold,invs:rendaFixa,total:totalRF},{label:"Outros",icon:"💼",color:D.purple,invs:outros,total:totalOu}].filter(c=>c.invs.length>0).map(c=><Card key={c.label} style={{border:`1px solid ${c.color}33`}}>
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:8}}>
          <div style={{display:"flex",alignItems:"center",gap:8}}>
            <span style={{fontSize:18}}>{c.icon}</span>
            <div>
              <p style={{margin:0,fontSize:13,fontWeight:700,color:D.text}}>{c.label}</p>
              <p style={{margin:0,fontSize:10,color:D.text3}}>{c.invs.length} ativo{c.invs.length!==1?"s":""} · {totalInvest>0?Math.round(c.total/totalInvest*100):0}%</p>
            </div>
          </div>
          <p style={{fontSize:17,fontWeight:700,color:c.color}}>{fmtM(c.total,currency)}</p>
        </div>
        <MiniBar valor={c.total} total={totalInvest} cor={c.color}/>
      </Card>)}
      <PieChart slices={[{label:"Renda Variável",v:totalRV,color:D.blue},{label:"Renda Fixa",v:totalRF,color:D.gold},{label:"Outros",v:totalOu,color:D.purple}].filter(s=>s.v>0)} currency={currency}/>
    </div>}

    {view==="rv"&&<div>
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:12}}>
        <div><p style={{margin:0,fontSize:14,fontWeight:700,color:D.text}}>📈 Renda Variável</p><p style={{margin:0,fontSize:11,color:D.text3}}>Total: {fmtM(totalRV,currency)}</p></div>
        <Badge color={D.blue}>{rendaVariavel.length} ativos</Badge>
      </div>
      <InvList invs={rendaVariavel} emptyMsg="Nenhum ativo de renda variável cadastrado."/>
    </div>}

    {view==="encerrados"&&<div>
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:12}}>
        <div><p style={{margin:0,fontSize:14,fontWeight:700,color:D.text}}>🔒 Posições encerradas</p>
          <p style={{margin:0,fontSize:11,color:D.text3}}>Resultado realizado: <span style={{color:realizadoTotal>=0?D.green:D.red,fontWeight:700}}>{fmtM(realizadoTotal,currency)}</span></p></div>
        <Badge color={D.text3}>{encerrados.length}</Badge>
      </div>
      <p style={{fontSize:10,color:D.text3,margin:"0 0 10px",lineHeight:1.5}}>Vendidas por inteiro. Não entram no patrimônio nem em nenhum total — ficam aqui para o histórico de aportes, o resultado realizado e os proventos recebidos enquanto você as tinha.</p>
      {encerrados.map(i=>{const res=(i.vendas||[]).reduce((s,v)=>s+(v.resultado||0),0);return <Card key={i.id} style={{opacity:.75}}>
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",gap:8}}>
          <div style={{minWidth:0}}>
            <p style={{margin:0,fontSize:13,fontWeight:700,color:D.text}}>{i.ticker||i.descricao||i.tipo}</p>
            <p style={{margin:"2px 0 0",fontSize:11,color:D.text3}}>encerrada em {(i.dataEncerramento||"").split("-").reverse().join("/")||"—"} · {(i.aportes||[]).length} aporte(s) · {(i.vendas||[]).length} venda(s)</p>
          </div>
          <div style={{textAlign:"right",flexShrink:0}}>
            <p style={{margin:0,fontSize:10,color:D.text3}}>realizado</p>
            <p style={{margin:0,fontSize:13,fontWeight:700,color:res>=0?D.green:D.red}}>{fmtM(res,currency)}</p>
          </div>
        </div>
      </Card>;})}
    </div>}

    {view==="rf"&&<div>
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:12}}>
        <div><p style={{margin:0,fontSize:14,fontWeight:700,color:D.text}}>🏛️ Renda Fixa</p><p style={{margin:0,fontSize:11,color:D.text3}}>Total: {fmtM(totalRF,currency)}</p></div>
        <Badge color={D.gold}>{rendaFixa.length} ativos</Badge>
      </div>
      {profileId==="br"&&<CompararBanco perfil={data} setData={setData} currency={currency} userId={userId} seriesBCB={seriesBCB} banco={banco}/>}
      <InvList invs={rendaFixa} emptyMsg="Nenhum ativo de renda fixa cadastrado."/>
    </div>}

    {view==="proventos"&&<div style={{display:"flex",flexDirection:"column",gap:10}}>
      {agProximos.length>0&&<Card style={{border:`1px solid ${D.green}55`,background:D.green+"12"}}>
        <p style={{fontSize:12,fontWeight:700,color:D.green,margin:"0 0 4px"}}>🔔 A receber nos próximos dias</p>
        {agProximos.map(a=>{const dd=(a.dataPagamento||"").split("-").reverse().join("/");return <p key={a.id} style={{margin:"2px 0",fontSize:12,color:D.text2}}>{a.ticker} · <b style={{color:D.green}}>{fmtM(totalAgTotal(a),currency)}</b> em {dd}</p>;})}
      </Card>}

      <Card style={{border:`1px solid ${D.gold}33`}}>
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:8,flexWrap:"wrap",gap:8}}>
          <div><p style={{margin:0,fontSize:13,fontWeight:700,color:D.text}}>💰 A receber (agendados)</p><p style={{margin:"2px 0 0",fontSize:11,color:D.text3}}>Total futuro: <b style={{color:D.gold}}>{fmtM(totalAReceber,currency)}</b></p></div>
          <Btn sm color={D.gold} onClick={()=>{setModalAg(true);setAgForm({});}}>+ Agendar</Btn>
        </div>
        {agFuturos.length===0&&agVencidos.length===0&&<p style={{fontSize:12,color:D.text3,margin:0}}>Registre o que sua corretora anunciou (ex.: ITUB4, R$ 0,80/ação, paga em 15/08) e acompanhe aqui quanto vai receber e quando.</p>}
        {[...agFuturos,...agVencidos].map(a=>{const venceu=(a.dataPagamento||"")<hojeStr;return <div key={a.id} style={{display:"flex",justifyContent:"space-between",alignItems:"center",padding:"8px 0",borderTop:`1px solid ${D.border}`,gap:8}}>
          <div style={{flex:1,minWidth:0}}>
            <p style={{margin:0,fontSize:13,fontWeight:700,color:D.text}}>{a.ticker} <span style={{fontSize:10,color:D.text3,fontWeight:400}}>{a.tipo}</span></p>
            <p style={{margin:"2px 0 0",fontSize:11,color:venceu?D.gold:D.text3}}>{venceu?"⏰ pagou em ":"paga em "}{(a.dataPagamento||"").split("-").reverse().join("/")}{a.dataCom?` · data-com ${a.dataCom.split("-").reverse().join("/")}`:""}</p>
            <p style={{margin:"2px 0 0",fontSize:11,color:D.text3}}>{a.quantidade} × {fmtM(a.valorAcao,currency)}/ação</p>
          </div>
          <div style={{textAlign:"right"}}>
            <p style={{margin:0,fontSize:14,fontWeight:700,color:D.gold}}>{fmtM(totalAgTotal(a),currency)}</p>
            <div style={{display:"flex",gap:8,justifyContent:"flex-end",marginTop:3}}>
              {venceu&&<button onClick={()=>receberAg(a)} style={{border:"none",background:"none",cursor:"pointer",color:D.green,fontSize:12,fontWeight:700}}>✓ Recebi</button>}
              <button onClick={()=>{setModalAg(true);setAgForm({...a,editId:a.id});}} style={{border:"none",background:"none",cursor:"pointer",color:D.text3,fontSize:12}}>✏️</button>
              <button onClick={()=>delAg(a.id)} style={{border:"none",background:"none",cursor:"pointer",color:D.red,fontSize:12}}>🗑</button>
            </div>
          </div>
        </div>;})}
      </Card>

      {estDY.length>0&&<Card style={{border:`1px solid ${D.blue}33`}}>
        <p style={{margin:0,fontSize:13,fontWeight:700,color:D.text}}>📈 Estimativa de renda passiva</p>
        <p style={{margin:"2px 0 8px",fontSize:11,color:D.text3}}>Proventos dos últimos 12 meses × sua posição. {(()=>{const ir=estDY.find(x=>x.liquido&&Number.isFinite(x.ir))?.ir;return ir!=null?<b>Valores LÍQUIDOS de IR ({(ir*100).toLocaleString("pt-BR",{maximumFractionDigits:1})}% sobre JCP; dividendo é isento até R$ 50 mil/mês por empresa).</b>:null;})()} É estimativa, não valor garantido nem a data real.</p>
        {estDY.map(x=><div key={x.ticker} style={{display:"flex",justifyContent:"space-between",fontSize:12,padding:"4px 0",borderTop:`1px solid ${D.border}`}}>
          <span style={{color:D.text2}}>{x.ticker} <span style={{color:D.text3,fontSize:10}}>DY {x.dy}% bruto{x.liquido?" · líquido":""}</span></span>
          <span style={{color:D.text}}>{fmtM(x.anual,currency)}/ano · <span style={{color:D.text3}}>{fmtM(x.anual/12,currency)}/mês</span></span>
        </div>)}
        <div style={{display:"flex",justifyContent:"space-between",marginTop:8,paddingTop:8,borderTop:`1px solid ${D.border2}`,fontSize:12,fontWeight:700}}>
          <span style={{color:D.text2}}>Total estimado</span>
          <span style={{color:D.blue}}>{fmtM(totEstAnual,currency)}/ano · {fmtM(totEstAnual/12,currency)}/mês</span>
        </div>
      </Card>}

      {/* ── Painel de proventos (G3) ────────────────────────────────────────
          Substitui o "Recebido este mês" + cards soltos. Blocos sem dado
          APARECEM com explicação, nunca somem: o painel nasce vazio porque
          faltam lançar os proventos do extrato, não porque a carteira não
          rende — e se o bloco sumir, não há como descobrir isso olhando.
          (Mesmo precedente do B1, onde ausência silenciosa matou "No ano".) */}
      {(()=>{
        const R=resumoProventos(data.dividendos,data.investimentos,{hoje});
        const Y=yieldCarteira(data.investimentos,data.dividendos,{hoje});
        const maxSerie=Math.max(1,...R.serie.map(x=>x.total));
        const mesLabel=k=>{const[a,m]=String(k).split("-");return `${MESES[+m-1]}/${a.slice(2)}`;};
        return <>
        {/* 1 · mês corrente + quebra por ativo */}
        <Card style={{background:`linear-gradient(135deg,${D.bg3},${D.card2})`,border:`1px solid ${D.gold}33`}}>
          <p style={{fontSize:10,color:D.text3,textTransform:"uppercase",letterSpacing:"1px",marginBottom:4}}>Recebido em {mesLabel(R.mesCorrente.mes)} · mês em curso</p>
          <p style={{fontSize:28,fontWeight:800,color:D.gold}}>{fmtM(R.mesCorrente.total,currency)}</p>
          <p style={{fontSize:11,color:D.text3,marginTop:2}}>{R.mesCorrente.n} provento{R.mesCorrente.n!==1?"s":""} · o mês ainda não fechou</p>
          {R.mesCorrente.porAtivo.length>0&&<div style={{marginTop:8,paddingTop:8,borderTop:`1px solid ${D.border}`}}>
            {R.mesCorrente.porAtivo.map(a=><div key={a.ticker} style={{display:"flex",justifyContent:"space-between",fontSize:12,padding:"3px 0"}}>
              <span style={{color:D.text2}}>{a.ticker}{a.n>1?<span style={{color:D.text3,fontSize:10}}> · {a.n}×</span>:null}</span>
              <span style={{color:D.text,fontWeight:600}}>{fmtM(a.total,currency)}</span>
            </div>)}
          </div>}
          {R.mesCorrente.n===0&&<p style={{fontSize:11,color:D.text3,marginTop:8,lineHeight:1.5,paddingTop:8,borderTop:`1px solid ${D.border}`}}>Nada lançado ainda neste mês. Se sua corretora já pagou, registre em "💰 Dividendo" — o painel só conhece o que você lança.</p>}
        </Card>

        {/* 2 · série + média (só meses FECHADOS) */}
        <Card>
          <div style={{display:"flex",justifyContent:"space-between",alignItems:"baseline",flexWrap:"wrap",gap:6}}>
            <p style={{margin:0,fontSize:13,fontWeight:700,color:D.text}}>📊 Últimos meses fechados</p>
            {R.media!=null&&<p style={{margin:0,fontSize:12,color:D.text3}}>média <b style={{color:D.gold}}>{fmtM(R.media,currency)}</b>/mês</p>}
          </div>
          {R.serie.length===0
            ?<p style={{fontSize:12,color:D.text3,margin:"8px 0 0",lineHeight:1.5}}>Nenhum mês fechado com provento ainda. A série começa no primeiro mês inteiro depois do seu primeiro lançamento — o mês em curso fica de fora de propósito, porque ele ainda não terminou e puxaria a média para baixo.</p>
            :<>
              {/* barras em div, não SVG: altura explícita, sem depender de flex
                  (o colapso de 106px→51px do modal de FII foi exatamente isso) */}
              <div style={{display:"flex",alignItems:"flex-end",gap:6,height:90,marginTop:12,flexShrink:0}}>
                {R.serie.map(x=><div key={x.mes} style={{flex:1,display:"flex",flexDirection:"column",justifyContent:"flex-end",alignItems:"center",gap:4}}>
                  <span style={{fontSize:9,color:D.text3,whiteSpace:"nowrap"}}>{x.total>0?fmtM(x.total,currency).replace(/^[^\d-]+/,""):""}</span>
                  <div title={`${mesLabel(x.mes)}: ${fmtM(x.total,currency)}`} style={{width:"100%",height:Math.max(2,Math.round(x.total/maxSerie*56)),background:x.total>0?D.gold:D.border2,borderRadius:"3px 3px 0 0"}}/>
                  <span style={{fontSize:9,color:D.text3}}>{mesLabel(x.mes)}</span>
                </div>)}
              </div>
              <p style={{fontSize:10,color:D.text3,margin:"10px 0 0",lineHeight:1.5}}>
                média sobre <b>{R.mesesFechados}</b> {R.mesesFechados===1?"mês fechado":"meses fechados"} (soma {fmtM(R.totalJanela,currency)} ÷ {R.mesesFechados}).
                {!R.tendenciaConfiavel&&<span style={{color:D.gold}}> Com {R.mesesFechados===1?"um mês":"dois meses"} de dados isto não indica tendência — é só o que houve.</span>}
              </p>
            </>}
        </Card>

        {/* 3 · yield on cost */}
        <Card style={{border:`1px solid ${D.blue}22`}}>
          <div style={{display:"flex",justifyContent:"space-between",alignItems:"baseline",flexWrap:"wrap",gap:6}}>
            <p style={{margin:0,fontSize:13,fontWeight:700,color:D.text}}>🎯 Yield on cost</p>
            <p style={{margin:0,fontSize:14,fontWeight:700,color:D.blue}}>{Y.pct==null?"—":`${Y.pct.toLocaleString("pt-BR",{minimumFractionDigits:2,maximumFractionDigits:2})}%`}</p>
          </div>
          <p style={{margin:"2px 0 0",fontSize:11,color:D.text3}}>{fmtM(Y.acumulado,currency)} recebidos ÷ {fmtM(Y.custo,currency)} de custo{Y.primeiraEntrada?` · carteira montada entre ${Y.primeiraEntrada.split("-").reverse().join("/")} e ${(Y.ultimaEntrada||"").split("-").reverse().join("/")}`:""}</p>
          {/* ⚠️ o aviso é obrigatório, não rodapé: ativo comprado há 1 mês já
              está no denominador com o custo cheio e ainda não teve ciclo de
              pagamento. Sem isto, 0,1% se lê como "a carteira rende mal". */}
          {Y.subestimado&&<p style={{margin:"8px 0 0",fontSize:11,color:D.gold,lineHeight:1.5,background:D.gold+"10",border:`1px solid ${D.gold}33`,borderRadius:8,padding:"7px 9px"}}>
            ⚠️ Este número está <b>subestimado</b>. {Y.ativosNovos} de {Y.ativosTotal} ativo{Y.ativosTotal!==1?"s":""} {Y.ativosNovos===1?"tem":"têm"} menos de 12 meses de carteira: {Y.ativosNovos===1?"ele já entra":"eles já entram"} no custo com o valor cheio, mas ainda não {Y.ativosNovos===1?"teve":"tiveram"} um ciclo completo de pagamento. Não leia como "rende pouco" — leia como "ainda não deu tempo".
          </p>}
          {Y.linhas.length===0
            ?<p style={{fontSize:12,color:D.text3,margin:"8px 0 0"}}>Sem posições de renda variável na carteira.</p>
            :<div style={{marginTop:10}}>
              {Y.linhas.map(l=><div key={l.inv.id} style={{display:"flex",justifyContent:"space-between",alignItems:"baseline",fontSize:12,padding:"5px 0",borderTop:`1px solid ${D.border}`,gap:8}}>
                <span style={{color:D.text2,minWidth:0}}>{l.ticker}
                  <span style={{color:D.text3,fontSize:10}}> · {l.janela}{l.anualizado?"":" (acumulado)"}</span>
                </span>
                <span style={{textAlign:"right",flexShrink:0}}>
                  <b style={{color:l.semProvento?D.text3:D.blue}}>{l.pct==null?"—":`${l.pct.toLocaleString("pt-BR",{minimumFractionDigits:2,maximumFractionDigits:2})}%`}</b>
                  <span style={{color:D.text3,fontSize:10}}> · {fmtM(l.acumulado,currency)}</span>
                </span>
              </div>)}
            </div>}
          {R.deEncerrados>0&&<p style={{margin:"8px 0 0",fontSize:11,color:D.text3,paddingTop:8,borderTop:`1px solid ${D.border}`}}>
            + {fmtM(R.deEncerrados,currency)} recebidos de posições já encerradas — entram no total e na série, mas não no yield, que é propriedade de posição que você ainda tem.
          </p>}
        </Card>

        {/* 4 · lançamentos do mês */}
        <p style={{fontSize:13,fontWeight:700,color:D.text}}>Lançamentos de {mesLabel(R.mesCorrente.mes)}</p>
        {divMes.length===0&&<p style={{fontSize:13,color:D.text3}}>Nenhum provento registrado neste mês. Clique em "💰 Dividendo" para registrar.</p>}
        {divMes.map(d=>{const erroP=validaProvento(d,{hoje});return <Card key={d.id} style={{border:`1px solid ${erroP?D.gold:D.gold+"33"}`}}>
          <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",gap:8}}>
            <div style={{minWidth:0}}>
              <p style={{margin:0,fontSize:15,fontWeight:700,color:D.text}}>{d.ticker}
                {/* Selo do provento inválido: entrou por import/restauração/merge,
                    que não passam pelo saveDiv. Não é cosmético — está somando na
                    série, na média e no yield. */}
                {erroP&&<span title={erroP.mensagem} style={{fontSize:9,fontWeight:700,color:D.gold,border:`1px solid ${D.gold}66`,borderRadius:5,padding:"1px 5px",marginLeft:6,cursor:"help"}}>⚠ inválido</span>}
              </p>
              {erroP&&<p style={{margin:"3px 0 0",fontSize:10,color:D.gold,lineHeight:1.4}}>{erroP.mensagem}</p>}
              {/* rótulos corrigidos: até 21/08/2026 dizia "Posição" para o valor
                  e "Ativo" para o tipo — os dois trocados entre si. */}
              <p style={{margin:"4px 0 0",fontSize:12,color:D.text3}}>Valor recebido <span style={{color:D.gold,fontWeight:600}}>{fmtM(d.valor,currency)}</span>{Number.isFinite(d.irRetido)&&d.irRetido>0?<span style={{color:D.text3}}> · IR retido {fmtM(d.irRetido,currency)}</span>:null}</p>
              <p style={{margin:"2px 0 0",fontSize:12,color:D.text3}}>Tipo <span style={{color:D.text,fontWeight:600}}>{d.tipo}</span></p>
              <p style={{margin:"2px 0 0",fontSize:12,color:D.text3}}>Pago em <span style={{color:D.text}}>{String(d.data||"").split("-").reverse().join("/")}</span></p>
            </div>
            <button onClick={()=>setData(dd=>({...dd,dividendos:(dd.dividendos||[]).filter(x=>x.id!==d.id)}))} style={{border:"none",background:"none",cursor:"pointer",color:D.red,fontSize:13,flexShrink:0}}>🗑</button>
          </div>
        </Card>;})}
        </>;})()}

      {proxDiv.length>0&&<><p style={{fontSize:13,fontWeight:700,color:D.text,marginTop:8}}>📅 Próximos dividendos</p>{proxDiv.map(inv=><Card key={inv.id} style={{border:`1px solid ${D.green}33`}}>
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"center"}}>
          <div>
            <p style={{margin:0,fontSize:14,fontWeight:700,color:D.green}}>{inv.ticker}</p>
            <p style={{margin:"2px 0 0",fontSize:11,color:D.text3}}>Pagamento: {inv.prox_dividendo}{inv.ex_dividendo?` · Ex: ${inv.ex_dividendo}`:""}</p>
          </div>
          {inv.valor_dividendo>0&&<p style={{fontSize:15,fontWeight:700,color:D.gold}}>{fmtM(inv.valor_dividendo,currency)}/ação</p>}
        </div>
      </Card>)}</>}
      {divVencidos.length>0&&<Card style={{border:`1px solid ${D.gold}33`,background:D.gold+"08"}}>
        <p style={{fontSize:12,color:D.gold,margin:0}}>⏰ {divVencidos.length} ativo{divVencidos.length>1?"s":""} com data de dividendo vencida ({divVencidos.map(d=>d.ticker).join(", ")}). Clique em <strong>"🔄 Atualizar todos"</strong> no topo para buscar as datas mais recentes do mercado.</p>
      </Card>}
    </div>}

    {modal&&<Modal title={form.editId?"Editar ativo":"Novo ativo"} onClose={()=>setModal(false)}>
      <label style={{fontSize:12,color:D.text3}}>Tipo<select value={form.tipo||"Ações"} onChange={e=>setForm(f=>({...f,tipo:e.target.value}))} style={{marginTop:4}}>{TIPOS_INV.map(t=><option key={t}>{t}</option>)}</select></label>
      {!isRFForm&&<><label style={{fontSize:12,color:D.text3}}>Ticker<input value={form.ticker||""} onChange={e=>setForm(f=>({...f,ticker:e.target.value.toUpperCase()}))} placeholder={isBR?"Ex: PETR4":"Ex: BHP.AX"} style={{marginTop:4}}/></label><label style={{fontSize:12,color:D.text3}}>Descrição<input value={form.descricao||""} onChange={e=>setForm(f=>({...f,descricao:e.target.value}))} style={{marginTop:4}}/></label><label style={{fontSize:12,color:D.text3}}>Quantidade<input type="number" value={form.quantidade||""} onChange={e=>setForm(f=>({...f,quantidade:e.target.value}))} style={{marginTop:4}}/></label><label style={{fontSize:12,color:D.text3}}>Preço médio ({currency})<input type="number" step="0.001" value={form.precoMedio||""} onChange={e=>setForm(f=>({...f,precoMedio:e.target.value}))} placeholder="Ex: 39.585" style={{marginTop:4}}/></label>
      {!form.editId&&<label style={{fontSize:12,color:D.text3}}>Corretagem/taxas ({currency}, opcional)<input type="number" step="0.01" value={form.corretagem||""} onChange={e=>setForm(f=>({...f,corretagem:e.target.value}))} placeholder="Ex: 3.00" style={{marginTop:4}}/></label>}</>}
      {isRFForm&&<><label style={{fontSize:12,color:D.text3}}>Descrição<input value={form.descricao||""} onChange={e=>setForm(f=>({...f,descricao:e.target.value}))} style={{marginTop:4}}/></label><label style={{fontSize:12,color:D.text3}}>Valor investido ({currency})<input type="number" value={form.valorInvestido||""} onChange={e=>setForm(f=>({...f,valorInvestido:e.target.value}))} style={{marginTop:4}}/></label><label style={{fontSize:12,color:D.text3}}>Índice<select value={form.indice||"CDI"} onChange={e=>setForm(f=>({...f,indice:e.target.value}))} style={{marginTop:4}}>{INDICES_RF.map(i=><option key={i}>{i}</option>)}</select></label>{(form.indice||"CDI")!=="Prefixado"&&<><label style={{fontSize:12,color:D.text3}}>Tipo<select value={form.rfTipo||"pct"} onChange={e=>setForm(f=>({...f,rfTipo:e.target.value}))} style={{marginTop:4}}><option value="pct">% do índice</option><option value="mais">Índice + %</option></select></label>{(form.rfTipo||"pct")==="pct"?<label style={{fontSize:12,color:D.text3}}>% do índice<input type="number" value={form.pctIndice||""} onChange={e=>setForm(f=>({...f,pctIndice:e.target.value}))} placeholder="Ex: 102" style={{marginTop:4}}/></label>:<label style={{fontSize:12,color:D.text3}}>Taxa adicional %<input type="number" value={form.taxaRF||""} onChange={e=>setForm(f=>({...f,taxaRF:e.target.value}))} placeholder="Ex: 9" style={{marginTop:4}}/></label>}</>}{(form.indice||"CDI")==="Prefixado"&&<label style={{fontSize:12,color:D.text3}}>Taxa prefixada %<input type="number" value={form.taxaRF||""} onChange={e=>setForm(f=>({...f,taxaRF:e.target.value}))} style={{marginTop:4}}/></label>}<label style={{fontSize:12,color:D.text3}}>Vencimento<input type="date" value={form.vencimento||""} onChange={e=>setForm(f=>({...f,vencimento:e.target.value}))} style={{marginTop:4}}/></label></>}
      <label style={{fontSize:12,color:D.text3}}>Data de compra<input type="date" value={form.data||hojeLocal()} onChange={e=>setForm(f=>({...f,data:e.target.value}))} style={{marginTop:4}}/></label>
      {data.bancos.length>0&&<label style={{fontSize:12,color:D.text3}}>Vincular ao banco<select value={form.bancoId||""} onChange={e=>setForm(f=>({...f,bancoId:e.target.value}))} style={{marginTop:4}}><option value="">Nenhum</option>{data.bancos.map(b=><option key={b.id} value={b.id}>{b.nome}</option>)}</select></label>}
      {!form.editId&&form.bancoId&&<label style={{fontSize:12,color:D.text2,display:"flex",alignItems:"center",gap:8,marginTop:8,cursor:"pointer"}}><input type="checkbox" checked={form.debitarBanco!==false} onChange={e=>setForm(f=>({...f,debitarBanco:e.target.checked}))} style={{width:"auto"}}/>Debitar este valor da conta do banco (aplicação). Desmarque se o dinheiro já está na corretora.</label>}
      {!form.editId&&form.bancoId&&form.debitarBanco!==false&&(()=>{
        const vi=parseFloat(form.valorInvestido)||(parseFloat(form.precoMedio||0)*parseFloat(form.quantidade||1))||0;
        const c=parseFloat(form.corretagem)||0;
        if(vi<=0)return null;
        return <div style={{background:D.bg3,borderRadius:8,padding:"10px 12px",marginTop:10}}>
          <div style={{display:"flex",justifyContent:"space-between"}}><span style={{fontSize:12,color:D.text2}}>Aplicação</span><span style={{fontSize:12,color:D.text}}>{fmtM(vi,currency)}</span></div>
          {c>0&&<div style={{display:"flex",justifyContent:"space-between",marginTop:2}}><span style={{fontSize:12,color:D.text2}}>Corretagem (despesa)</span><span style={{fontSize:12,color:D.text}}>{fmtM(c,currency)}</span></div>}
          <div style={{display:"flex",justifyContent:"space-between",marginTop:2}}><span style={{fontSize:12,color:D.text2}}>Sai da conta agora</span><span style={{fontSize:13,fontWeight:700,color:D.red}}>{fmtM(vi+c,currency)}</span></div>
        </div>;})()}
      <div style={{display:"flex",gap:8,justifyContent:"flex-end",marginTop:10}}><Btn outline color={D.text3} onClick={()=>setModal(false)}>Cancelar</Btn><Btn color={D.blue} onClick={saveInv}>Salvar</Btn></div>
    </Modal>}
    {modalResgate&&(()=>{const inv=data.investimentos.find(x=>x.id===modalResgate);if(!inv)return null;
      return <Modal title="💵 Resgatar investimento" onClose={()=>setModalResgate(null)}>
        <p style={{fontSize:13,color:D.text2,margin:"0 0 4px"}}><b>{inv.ticker||inv.descricao||inv.tipo}</b></p>
        <p style={{fontSize:11,color:D.text3,margin:"0 0 12px",lineHeight:1.5}}>Valor de mercado: {fmtM(valorMercado(inv),currency)} · aplicado: {fmtM(valorAplicado(inv),currency)}. Ajuste abaixo para o que <b>realmente caiu na conta</b> (após IR/taxas, se houver).</p>
        <label style={{fontSize:12,color:D.text3}}>Valor que voltou ({currency})<input type="number" value={resgateForm.valor||""} onChange={e=>setResgateForm(f=>({...f,valor:e.target.value}))} style={{marginTop:4}}/></label>
        <label style={{fontSize:12,color:D.text3,display:"block",marginTop:8}}>Creditar no banco<select value={resgateForm.bancoId||""} onChange={e=>setResgateForm(f=>({...f,bancoId:e.target.value}))} style={{marginTop:4}}><option value="">Não creditar (só remover)</option>{data.bancos.map(b=><option key={b.id} value={b.id}>{b.nome}</option>)}</select></label>
        <div style={{display:"flex",gap:8,justifyContent:"flex-end",marginTop:14}}><Btn outline color={D.text3} onClick={()=>setModalResgate(null)}>Cancelar</Btn><Btn color={D.green} onClick={()=>{const v=parseFloat(resgateForm.valor)||0;const bid=resgateForm.bancoId;setData(d=>({...semSugerir(d,inv),investimentos:d.investimentos.filter(x=>x.id!==inv.id),transacoes:(bid&&v>0)?[...d.transacoes,{id:uid(),tipo:"receita",descricao:`Resgate: ${inv.ticker||inv.descricao||inv.tipo}`,valor:v,categoria:"Resgate",data:hojeLocal(),bancoId:bid}]:d.transacoes}));setModalResgate(null);setResgateForm({});}}>Resgatar</Btn></div>
      </Modal>;
    })()}
    {modalAporte&&(()=>{const inv=data.investimentos.find(x=>x.id===modalAporte);if(!inv)return null;
      const qN=parseFloat(aporteForm.quantidade)||0,pN=parseFloat(aporteForm.preco)||0,cN=parseFloat(aporteForm.corretagem)||0;
      const qA=inv.quantidade||0,pmA=inv.precoMedio||0;
      const prev=compraAcao(qA,pmA,qN,pN,cN); // testado em calc.mjs
      const qT=prev.qtdTotal,pmNovo=prev.pmNovo;
      return <Modal title={`Aportar em ${inv.ticker||inv.descricao}`} onClose={()=>{setModalAporte(null);setAporteForm({});}}>
        <div style={{background:D.bg3,borderRadius:8,padding:"10px 12px",marginBottom:10}}>
          <p style={{fontSize:11,color:D.text3,margin:0}}>Posição atual</p>
          <p style={{fontSize:13,color:D.text,margin:"2px 0 0"}}>{qA} un · PM {fmtM(pmA,currency)}</p>
        </div>
        {(inv.aportes&&inv.aportes.length>0)&&<div style={{marginBottom:10}}>
          <p style={{fontSize:11,fontWeight:700,color:D.text3,margin:"0 0 6px"}}>📋 Histórico de aportes</p>
          <div style={{maxHeight:120,overflowY:"auto"}}>
            {[...inv.aportes].reverse().map((ap,i)=><div key={i} style={{display:"flex",justifyContent:"space-between",fontSize:11,color:D.text3,padding:"4px 0",borderBottom:`1px solid ${D.border}`}}>
              <span>{ap.data}</span>
              <span style={{color:D.text2}}>{ap.quantidade} un × {fmtM(ap.preco,currency)}</span>
            </div>)}
          </div>
        </div>}
        <label style={{fontSize:12,color:D.text3}}>Quantidade comprada agora<input type="number" autoFocus value={aporteForm.quantidade||""} onChange={e=>setAporteForm(f=>({...f,quantidade:e.target.value}))} placeholder="Ex: 5" style={{marginTop:4}}/></label>
        <label style={{fontSize:12,color:D.text3}}>Preço pago por unidade ({currency})<input type="number" step="0.001" value={aporteForm.preco||""} onChange={e=>setAporteForm(f=>({...f,preco:e.target.value}))} placeholder="Ex: 39.585" style={{marginTop:4}}/></label>
        <label style={{fontSize:12,color:D.text3}}>Corretagem/taxas ({currency}, opcional)<input type="number" step="0.01" value={aporteForm.corretagem||""} onChange={e=>setAporteForm(f=>({...f,corretagem:e.target.value}))} placeholder="Ex: 3.00" style={{marginTop:4}}/></label>
        <label style={{fontSize:12,color:D.text3}}>Data<input type="date" value={aporteForm.data||hojeLocal()} onChange={e=>setAporteForm(f=>({...f,data:e.target.value}))} style={{marginTop:4}}/></label>
        {data.bancos.length>0&&<label style={{fontSize:12,color:D.text3}}>Debitar da conta<select value={aporteForm.bancoId!==undefined?aporteForm.bancoId:(inv.bancoId||"")} onChange={e=>setAporteForm(f=>({...f,bancoId:e.target.value}))} style={{marginTop:4}}><option value="">— não debitar —</option>{data.bancos.map(b=><option key={b.id} value={b.id}>{b.nome}</option>)}</select></label>}
        {qN>0&&pN>0&&<div style={{background:D.blue+"15",border:`1px solid ${D.blue}44`,borderRadius:8,padding:"10px 12px",marginTop:10}}>
          <p style={{fontSize:11,color:D.text3,margin:0}}>Depois do aporte</p>
          <div style={{display:"flex",justifyContent:"space-between",marginTop:4}}><span style={{fontSize:12,color:D.text2}}>Quantidade</span><span style={{fontSize:13,fontWeight:600,color:D.text}}>{qA} → {qT} un</span></div>
          <div style={{display:"flex",justifyContent:"space-between",marginTop:2}}><span style={{fontSize:12,color:D.text2}}>Preço médio</span><span style={{fontSize:13,fontWeight:700,color:D.blue}}>{fmtM(pmA,currency)} → {fmtM(pmNovo,currency)}</span></div>
          <div style={{display:"flex",justifyContent:"space-between",marginTop:2}}><span style={{fontSize:12,color:D.text2}}>Sai da conta agora</span><span style={{fontSize:13,fontWeight:700,color:D.red}}>{fmtM(prev.totalPago,currency)}</span></div>
          <div style={{display:"flex",justifyContent:"space-between",marginTop:2}}><span style={{fontSize:12,color:D.text2}}>Total investido</span><span style={{fontSize:13,fontWeight:600,color:D.text}}>{fmtM(prev.custoTotal,currency)}</span></div>
        </div>}
        <div style={{display:"flex",gap:8,justifyContent:"flex-end",marginTop:10}}><Btn outline color={D.text3} onClick={()=>{setModalAporte(null);setAporteForm({});}}>Cancelar</Btn><Btn color={D.blue} onClick={aportar}>Confirmar aporte</Btn></div>
      </Modal>;})()}
    {modalVenda&&(()=>{const inv=data.investimentos.find(x=>x.id===modalVenda);if(!inv)return null;
      const qV=parseFloat(vendaForm.quantidade)||0,pV=parseFloat(vendaForm.preco)||0,cV=parseFloat(vendaForm.corretagem)||0;
      const prev=vendaAcao(inv.quantidade||0,inv.precoMedio||0,qV,pV,cV); // testado em calc.mjs
      return <Modal title={`➖ Vender ${inv.ticker||inv.descricao}`} onClose={()=>{setModalVenda(null);setVendaForm({});}}>
        <div style={{background:D.bg3,borderRadius:8,padding:"10px 12px",marginBottom:10}}>
          <p style={{fontSize:11,color:D.text3,margin:0}}>Posição atual</p>
          <p style={{fontSize:13,color:D.text,margin:"2px 0 0"}}>{inv.quantidade||0} un · PM {fmtM(inv.precoMedio||0,currency)}</p>
        </div>
        <label style={{fontSize:12,color:D.text3}}>Quantidade vendida<input type="number" autoFocus value={vendaForm.quantidade||""} onChange={e=>setVendaForm(f=>({...f,quantidade:e.target.value}))} placeholder={`Máx: ${inv.quantidade||0}`} style={{marginTop:4}}/></label>
        <label style={{fontSize:12,color:D.text3}}>Preço de venda por unidade ({currency})<input type="number" step="0.001" value={vendaForm.preco||""} onChange={e=>setVendaForm(f=>({...f,preco:e.target.value}))} placeholder="Ex: 4.09" style={{marginTop:4}}/></label>
        <label style={{fontSize:12,color:D.text3}}>Corretagem/taxas ({currency}, opcional)<input type="number" step="0.01" value={vendaForm.corretagem||""} onChange={e=>setVendaForm(f=>({...f,corretagem:e.target.value}))} placeholder="Ex: 3.00" style={{marginTop:4}}/></label>
        {data.bancos.length>0&&<label style={{fontSize:12,color:D.text3}}>Creditar na conta<select value={vendaForm.bancoId||""} onChange={e=>setVendaForm(f=>({...f,bancoId:e.target.value}))} style={{marginTop:4}}><option value="">— não creditar —</option>{data.bancos.map(b=><option key={b.id} value={b.id}>{b.nome}</option>)}</select></label>}
        {qV>0&&pV>0&&<div style={{background:D.gold+"12",border:`1px solid ${D.gold}44`,borderRadius:8,padding:"10px 12px",marginTop:10}}>
          <div style={{display:"flex",justifyContent:"space-between"}}><span style={{fontSize:12,color:D.text2}}>Você recebe (líquido)</span><span style={{fontSize:13,fontWeight:700,color:D.gold}}>{fmtM(prev.recebidoLiquido,currency)}</span></div>
          <div style={{display:"flex",justifyContent:"space-between",marginTop:2}}><span style={{fontSize:12,color:D.text2}}>Resultado realizado</span><span style={{fontSize:13,fontWeight:700,color:prev.resultado>=0?D.green:D.red}}>{prev.resultado>=0?"+":""}{fmtM(prev.resultado,currency)}</span></div>
          <div style={{display:"flex",justifyContent:"space-between",marginTop:2}}><span style={{fontSize:12,color:D.text2}}>Posição depois</span><span style={{fontSize:13,color:D.text}}>{prev.vendeuTudo?"zerada — ativo sai da carteira":`${Math.round(prev.qtdRestante*10000)/10000} un · PM mantido`}</span></div>
        </div>}
        <div style={{display:"flex",gap:8,justifyContent:"flex-end",marginTop:10}}><Btn outline color={D.text3} onClick={()=>{setModalVenda(null);setVendaForm({});}}>Cancelar</Btn><Btn color={D.gold} onClick={vender}>Confirmar venda</Btn></div>
      </Modal>;})()}
    {modalDiv&&<Modal title="Registrar provento" onClose={()=>setModalDiv(false)}>
      {soAtivos(data.investimentos).filter(i=>i.ticker).length>0&&<label style={{fontSize:12,color:D.text3}}>Ativo da carteira<select value={divForm.investimentoId||""} onChange={e=>{const inv=data.investimentos.find(i=>i.id===e.target.value);setDivForm(f=>({...f,investimentoId:e.target.value||null,...(inv?{ticker:(inv.ticker||"").toUpperCase()}:{})}));}} style={{marginTop:4}}><option value="">— avulso (só ticker) —</option>{soAtivos(data.investimentos).filter(i=>i.ticker).map(i=><option key={i.id} value={i.id}>{i.ticker}</option>)}</select></label>}
      <label style={{fontSize:12,color:D.text3}}>Ticker<input value={divForm.ticker||""} onChange={e=>setDivForm(f=>({...f,ticker:e.target.value.toUpperCase(),investimentoId:null}))} style={{marginTop:4}}/></label>
      <label style={{fontSize:12,color:D.text3}}>Valor recebido, líquido de IR ({currency})<input type="number" value={divForm.valor||""} onChange={e=>setDivForm(f=>({...f,valor:e.target.value}))} style={{marginTop:4}}/></label>
      {/* Opcional: no JCP a retenção de 15% acontece na fonte, então guardar o IR
          é o único jeito de reconstruir o bruto depois — e serve para a declaração.
          Totais, série e yield usam SEMPRE o líquido. */}
      <label style={{fontSize:12,color:D.text3}}>IR retido na fonte ({currency}) <span style={{fontWeight:400}}>— opcional, típico em JCP</span><input type="number" value={divForm.irRetido||""} onChange={e=>setDivForm(f=>({...f,irRetido:e.target.value}))} placeholder="deixe vazio se isento" style={{marginTop:4}}/></label>
      <label style={{fontSize:12,color:D.text3}}>Tipo<select value={divForm.tipo||"Dividendo"} onChange={e=>setDivForm(f=>({...f,tipo:e.target.value}))} style={{marginTop:4}}><option>Dividendo</option><option>JCP</option><option>Rendimento FII</option><option>Rendimento ETF</option></select></label>
      <label style={{fontSize:12,color:D.text3}}>Data de pagamento<input type="date" value={divForm.data||hojeLocal()} onChange={e=>setDivForm(f=>({...f,data:e.target.value}))} style={{marginTop:4}}/></label>
      <div style={{display:"flex",gap:8,justifyContent:"flex-end"}}><Btn outline color={D.text3} onClick={()=>setModalDiv(false)}>Cancelar</Btn><Btn color={D.gold} onClick={saveDiv}>Salvar</Btn></div>
    </Modal>}
    {modalAg&&<Modal title={agForm.editId?"Editar agendamento":"Agendar provento"} onClose={()=>{setModalAg(false);setAgForm({});}}>
      <p style={{fontSize:11,color:D.text3,marginTop:0,lineHeight:1.5}}>Registre o que a corretora anunciou. Ex.: a XP diz que ITUB4 paga R$ 0,80/ação em 15/08 → preencha abaixo e o app calcula quanto você recebe.</p>
      {soAtivos(data.investimentos).filter(i=>i.ticker).length>0&&<label style={{fontSize:12,color:D.text3}}>Puxar da carteira (opcional)<select value="" onChange={e=>{const inv=data.investimentos.find(i=>i.id===e.target.value);if(inv)setAgForm(f=>({...f,ticker:(inv.ticker||"").toUpperCase(),quantidade:inv.quantidade||f.quantidade}));}} style={{marginTop:4}}><option value="">— escolher ativo —</option>{soAtivos(data.investimentos).filter(i=>i.ticker).map(i=><option key={i.id} value={i.id}>{i.ticker} ({i.quantidade||0} ações)</option>)}</select></label>}
      <label style={{fontSize:12,color:D.text3}}>Ticker<input value={agForm.ticker||""} onChange={e=>setAgForm(f=>({...f,ticker:e.target.value.toUpperCase()}))} placeholder="Ex: ITUB4" style={{marginTop:4}}/></label>
      <label style={{fontSize:12,color:D.text3}}>Quantidade de ações<input type="number" value={agForm.quantidade||""} onChange={e=>setAgForm(f=>({...f,quantidade:e.target.value}))} style={{marginTop:4}}/></label>
      <label style={{fontSize:12,color:D.text3}}>Valor por ação ({currency})<input type="number" step="0.0001" value={agForm.valorAcao||""} onChange={e=>setAgForm(f=>({...f,valorAcao:e.target.value}))} placeholder="Ex: 0.80" style={{marginTop:4}}/></label>
      <label style={{fontSize:12,color:D.text3}}>Tipo<select value={agForm.tipo||"Dividendo"} onChange={e=>setAgForm(f=>({...f,tipo:e.target.value}))} style={{marginTop:4}}><option>Dividendo</option><option>JCP</option><option>Rendimento FII</option><option>Rendimento ETF</option></select></label>
      <label style={{fontSize:12,color:D.text3}}>Data de pagamento<input type="date" value={agForm.dataPagamento||""} onChange={e=>setAgForm(f=>({...f,dataPagamento:e.target.value}))} style={{marginTop:4}}/></label>
      <label style={{fontSize:12,color:D.text3}}>Data-com (opcional — último dia p/ ter direito)<input type="date" value={agForm.dataCom||""} onChange={e=>setAgForm(f=>({...f,dataCom:e.target.value}))} style={{marginTop:4}}/></label>
      {parseFloat(agForm.valorAcao)>0&&parseFloat(agForm.quantidade)>0&&<p style={{fontSize:12,color:D.text2,marginTop:6}}>Total a receber: <b style={{color:D.gold}}>{fmtM((parseFloat(agForm.valorAcao)||0)*(parseFloat(agForm.quantidade)||0),currency)}</b></p>}
      <div style={{display:"flex",gap:8,justifyContent:"flex-end"}}><Btn outline color={D.text3} onClick={()=>{setModalAg(false);setAgForm({});}}>Cancelar</Btn><Btn color={D.gold} onClick={saveAg}>Salvar</Btn></div>
    </Modal>}
  </div>;
}

// ── Metas Tab ─────────────────────────────────────────────────────────────────
function MetasTab({data,setData,currency}){
  const [modal,setModal]=useState(false);const [form,setForm]=useState({});
  function saveMeta(){const m={id:form.editId||uid(),nome:form.nome||"Meta",objetivo:parseFloat(form.objetivo)||0,atual:parseFloat(form.atual)||0,prazo:form.prazo||""};setData(d=>({...d,metas:form.editId?d.metas.map(x=>x.id===form.editId?m:x):[...d.metas,m]}));setModal(false);setForm({});}
  return <div style={{display:"flex",flexDirection:"column",gap:"1rem"}}>
    <Btn onClick={()=>{setModal(true);setForm({});}} style={{alignSelf:"flex-start"}}>+ Nova meta</Btn>
    {data.metas.length===0&&<p style={{fontSize:13,color:D.text3}}>Nenhuma meta criada.</p>}
    {data.metas.map(m=>{
      const p=m.objetivo>0?Math.min(100,Math.round(m.atual/m.objetivo*100)):0;
      const cor=p>=100?D.green:p>=60?D.blue:p>=30?D.gold:D.red;
      const falta=Math.max(0,m.objetivo-m.atual);
      const meses=m.prazo&&falta>0?Math.max(1,Math.ceil((new Date(m.prazo)-new Date())/(1000*60*60*24*30))):null;
      return <Card key={m.id} style={{border:`1px solid ${cor}33`}}>
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",marginBottom:10}}>
          <div><p style={{margin:0,fontSize:15,fontWeight:700,color:D.text}}>🎯 {m.nome}</p>{m.prazo&&<p style={{fontSize:11,color:D.text3,marginTop:2}}>Prazo: {m.prazo}</p>}</div>
          <div style={{display:"flex",gap:4,alignItems:"center"}}>
            <span style={{fontSize:22,fontWeight:800,color:cor}}>{p}%</span>
            <button onClick={()=>{setModal(true);setForm({...m,editId:m.id});}} style={{border:"none",background:"none",cursor:"pointer",fontSize:13,color:D.text3}}>✏️</button>
            <button onClick={()=>setData(d=>({...d,metas:d.metas.filter(x=>x.id!==m.id)}))} style={{border:"none",background:"none",cursor:"pointer",fontSize:13,color:D.red}}>🗑</button>
          </div>
        </div>
        <div style={{display:"flex",justifyContent:"space-between",fontSize:13,marginBottom:6,color:D.text2}}><span>{fmtM(m.atual,currency)}</span><span style={{color:D.text3}}>{fmtM(m.objetivo,currency)}</span></div>
        <div style={{background:D.bg3,borderRadius:8,height:10,overflow:"hidden"}}><div style={{width:p+"%",background:`linear-gradient(90deg,${cor},${cor}cc)`,height:10,borderRadius:8,boxShadow:`0 0 10px ${cor}88`}}/></div>
        {meses&&falta>0&&<p style={{fontSize:11,color:D.text3,marginTop:6}}>Faltam {fmtM(falta,currency)} · Sugerido: {fmtM(falta/meses,currency)}/mês</p>}
        {p>=100&&<p style={{fontSize:12,color:D.green,marginTop:6}}>🎉 Meta atingida!</p>}
        <div style={{marginTop:10,display:"flex",gap:8,alignItems:"center"}}><span style={{fontSize:11,color:D.text3}}>Atualizar:</span><input type="number" defaultValue={m.atual} onBlur={e=>setData(d=>({...d,metas:d.metas.map(x=>x.id===m.id?{...x,atual:parseFloat(e.target.value)||0}:x)}))} style={{width:120}}/></div>
      </Card>;
    })}
    {modal&&<Modal title={form.editId?"Editar meta":"Nova meta"} onClose={()=>setModal(false)}>
      <label style={{fontSize:12,color:D.text3}}>Nome<input value={form.nome||""} onChange={e=>setForm(f=>({...f,nome:e.target.value}))} style={{marginTop:4}}/></label>
      <label style={{fontSize:12,color:D.text3}}>Objetivo ({currency})<input type="number" value={form.objetivo||""} onChange={e=>setForm(f=>({...f,objetivo:e.target.value}))} style={{marginTop:4}}/></label>
      <label style={{fontSize:12,color:D.text3}}>Valor atual ({currency})<input type="number" value={form.atual||""} onChange={e=>setForm(f=>({...f,atual:e.target.value}))} style={{marginTop:4}}/></label>
      <label style={{fontSize:12,color:D.text3}}>Prazo<input type="date" value={form.prazo||""} onChange={e=>setForm(f=>({...f,prazo:e.target.value}))} style={{marginTop:4}}/></label>
      <div style={{display:"flex",gap:8,justifyContent:"flex-end"}}><Btn outline color={D.text3} onClick={()=>setModal(false)}>Cancelar</Btn><Btn color={D.gold} onClick={saveMeta}>Salvar</Btn></div>
    </Modal>}
  </div>;
}

// ── Splitwise Tab ─────────────────────────────────────────────────────────────
function SplitwiseTab({currency,userEmail,userId}){
  // Multi-grupo: lista de códigos que participo + qual está ativo
  const [grupos,setGrupos]=useState(()=>{try{return JSON.parse(lsGet(kSwGrupos(userId))||"[]");}catch{return [];}});
  const [ativo,setAtivo]=useState(()=>lsGet(kSwAtivo(userId))||"");
  const [nomeUser,setNomeUser]=useState(()=>lsGet(kSwNome(userId))||"");
  const [swData,setSwData]=useState(null);
  const [loading,setLoading]=useState(false);
  const [modal,setModal]=useState(null);
  const [form,setForm]=useState({});
  const [inputCod,setInputCod]=useState("");
  const [solicitado,setSolicitado]=useState(()=>lsGet(kSwSolicitado(userId))||null);
  // Se existe solicitação pendente, verifica em silêncio a cada abertura:
  // quando o admin aprovar, o grupo entra sozinho.
  useEffect(()=>{if(solicitado&&!ativo)entrarGrupo(solicitado,true);},[]);
  const [setupNome,setSetupNome]=useState("");
  const [saldosGrupos,setSaldosGrupos]=useState({});
  const [mesSel,setMesSel]=useState(()=>{const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}`;}); // "AAAA-MM" recorte do mês (data local)
  const [catView,setCatView]=useState("grupo"); // "grupo" ou nome do membro: pizza por pessoa
  const [catDet,setCatDet]=useState(null); // categoria aberta para ver os lançamentos
  const [swBusca,setSwBusca]=useState("");   // mesmo padrão da busca da aba Lançamentos

  // Ícones por categoria (estilo app oficial)
  const CATS=[
    {nome:"Casa",icone:"🏠",cor:D.gold},
    {nome:"Mercado",icone:"🛒",cor:D.green},
    {nome:"Comida",icone:"🍽️",cor:"#f59e0b"},
    {nome:"Transporte",icone:"🚗",cor:D.blue},
    {nome:"Internet",icone:"📶",cor:"#06b6d4"},
    {nome:"Viagem",icone:"✈️",cor:"#8b5cf6"},
    {nome:"Lazer",icone:"🎉",cor:"#ec4899"},
    {nome:"Saúde",icone:"⚕️",cor:"#ef4444"},
    {nome:"Outros",icone:"🧾",cor:D.text3},
  ];
  const iconeCat=(c)=>{const f=CATS.find(x=>x.nome===c);return f?f.icone:"🧾";};
  const corCat=(c)=>{const f=CATS.find(x=>x.nome===c);return f?f.cor:D.text3;};

  useEffect(()=>{if(ativo)loadSW(ativo);},[ativo]);
  // Calcula o saldo de cada grupo pra mostrar na lista
  useEffect(()=>{if(!ativo&&grupos.length&&nomeUser)calcularSaldosLista();},[grupos,ativo,nomeUser]);

  function normalizaSW(d){
    if(!d||typeof d!=="object")return null;
    return {codigo:d.codigo||ativo,nome:d.nome||d.codigo||ativo,membros:Array.isArray(d.membros)?d.membros.filter(m=>m&&m.nome):[],pendentes:Array.isArray(d.pendentes)?d.pendentes.filter(p=>p&&p.email):[],recorrencias:Array.isArray(d.recorrencias)?d.recorrencias:[],admin:d.admin||(Array.isArray(d.membros)&&d.membros[0]?.email)||null,despesas:Array.isArray(d.despesas)?d.despesas:[],pagamentos:Array.isArray(d.pagamentos)?d.pagamentos:[]};
  }

  // Materializa as recorrências vencidas. A trava anti-duplicata é a chave
  // recorrenciaId|data: se outra pessoa já lançou, esta abertura não repete.
  function materializarRecorrencias(g,hojeStr){
    const recs=g.recorrencias||[];
    if(!recs.length)return {mudou:false,novo:g};
    const feitas=new Set((g.despesas||[]).filter(d=>d&&d.recorrenciaId&&d.data).map(d=>`${d.recorrenciaId}|${d.data}`));
    const novas=[];
    for(const r of recs){
      for(const dt of pendentesRecorrenciaSW(r,hojeStr,feitas)){ // testado em calc.mjs
        novas.push({id:uid(),descricao:r.descricao,valor:r.valor,pagoPor:r.pagoPor,divisao:r.divisao,categoria:r.categoria||"Outros",data:dt,recorrenciaId:r.id});
        feitas.add(`${r.id}|${dt}`);
      }
    }
    if(!novas.length)return {mudou:false,novo:g};
    return {mudou:true,novo:{...g,despesas:[...(g.despesas||[]),...novas]},qtd:novas.length};
  }

  async function loadSW(cod){
    setLoading(true);
    try{const local=lsGet(`sw_${cod}`);if(local)setSwData(normalizaSW(local));}catch{}
    try{const remoto=await supa.loadShared(cod);if(remoto){
      const n=normalizaSW(remoto);
      // Auto-cura: membros adicionados à mão nascem SEM e-mail (e sem e-mail não
      // recebem push). Quando o dono do membro abre o grupo logado, completa.
      if(userEmail&&nomeUser){
        const eu=n.membros?.find(m=>m.nome===nomeUser);
        if(eu&&(!eu.email||eu.email===eu.nome)){eu.email=userEmail;lsSet(`sw_${cod}`,n);supa.saveShared(cod,n).catch(()=>{});}
      }
      const hs=`${hoje.getFullYear()}-${String(hoje.getMonth()+1).padStart(2,"0")}-${String(hoje.getDate()).padStart(2,"0")}`;
      const mat=materializarRecorrencias(n,hs);
      if(mat.mudou){setSwData(mat.novo);lsSet(`sw_${cod}`,mat.novo);supa.saveShared(cod,mat.novo).catch(()=>{});}
      else{setSwData(n);lsSet(`sw_${cod}`,n);}
    }}catch{}
    setLoading(false);
  }

  function saveSW(d){
    const n=normalizaSW(d);
    setSwData(n);
    lsSet(`sw_${ativo}`,n);
    supa.saveShared(ativo,n).catch(()=>{});
  }

  // Saldo de um membro num conjunto de dados
  function saldoDe(data,nome){
    if(!data)return 0;
    let s=0;
    (data.despesas||[]).forEach(d=>{
      if(!d)return;
      if(d.pagoPor===nome)s+=(d.valor||0);
      (d.divisao||[]).forEach(div=>{
        const n=typeof div==="string"?div:div?.nome;
        const q=typeof div==="string"?((d.valor||0)/((d.divisao||[]).length||1)):(div?.valor||0);
        if(n===nome)s-=q;
      });
    });
    (data.pagamentos||[]).forEach(p=>{if(!p)return;if(p.de===nome)s+=(p.valor||0);if(p.para===nome)s-=(p.valor||0);});
    return s;
  }

  async function calcularSaldosLista(){
    const res={};
    for(const cod of grupos){
      try{
        let d=lsGet(`sw_${cod}`);
        const remoto=await supa.loadShared(cod);
        if(remoto){d=remoto;lsSet(`sw_${cod}`,remoto);}
        if(d)res[cod]={saldo:saldoDe(d,nomeUser),nome:d.nome||cod,membros:(d.membros||[]).length};
      }catch{}
    }
    setSaldosGrupos(res);
  }

  async function criarGrupo(){
    // Usa o nome já salvo (o campo "seu nome" só aparece na primeira vez).
    const nome=(nomeUser||setupNome.trim()).trim();
    if(!nome){alert("Informe seu nome.");return;}
    if(!form.nomeGrupo?.trim()){alert("Dê um nome ao grupo.");return;}
    const cod=(form.nomeGrupo.trim().toUpperCase().replace(/[^A-Z0-9]/g,"").slice(0,12)||"GRUPO")+"-"+Math.random().toString(36).slice(2,6).toUpperCase();
    if(!nomeUser){lsSet(kSwNome(userId),nome);setNomeUser(nome);}
    const d={codigo:cod,nome:form.nomeGrupo.trim(),membros:[{nome,email:userEmail||nome}],pendentes:[],admin:userEmail||null,despesas:[],pagamentos:[]};
    const dn=normalizaSW(d);
    try{await supa.saveShared(cod,dn);}                      // erro deixa de ser silencioso
    catch(e){alert("Não consegui criar o grupo na nuvem: "+(e?.message||e));return;}
    lsSet(`sw_${cod}`,dn);
    const ng=[...new Set([...grupos,cod])];setGrupos(ng);lsSet(kSwGrupos(userId),JSON.stringify(ng));
    lsSet(kSwAtivo(userId),cod);setAtivo(cod);
    setForm({});setSetupNome("");setModal(null);
  }

  // Apagar de vez (só admin) ou sair do grupo — decidido pelo banco, não pela tela
  async function excluirGrupo(cod){
    if(!window.confirm(`Excluir o grupo ${cod} para TODOS os membros?\n\nEssa ação apaga despesas e pagamentos e não pode ser desfeita.`))return;
    try{
      const r=await supa.rpcGrupo("excluir_grupo",cod);
      if(r==="nao_autorizado"){alert("Só o administrador (quem criou o grupo) pode excluir. Use \"Sair do grupo\".");return;}
      sairDaLista(cod);
      alert(r==="excluido"?"Grupo excluído.":"Grupo não encontrado — removido da sua lista.");
    }catch(e){alert("Erro ao excluir: "+(e?.message||e));}
  }
  async function sairGrupo(cod){
    if(!window.confirm(`Sair do grupo ${cod}?\n\nVocê deixa de ver e receber avisos desse grupo. O histórico continua para os outros membros.`))return;
    try{
      await supa.rpcGrupo("sair_grupo",cod);
      lsSet(kSwSolicitado(userId),"");setSolicitado(null);
      sairDaLista(cod);
      alert("Você saiu do grupo.");
    }catch(e){alert("Erro ao sair: "+(e?.message||e));}
  }

  async function entrarGrupo(codArg,silencioso){
    const bruto=(typeof codArg==="string"?codArg:inputCod).trim();
    if(!bruto||!(nomeUser||setupNome.trim()))return;
    const cod=bruto.toUpperCase(),nome=(nomeUser||setupNome.trim());
    if(!nomeUser){lsSet(kSwNome(userId),nome);setNomeUser(nome);}
    let st=null;
    try{
      st=await com401(async t=>{
        const r=await fetch(`${SUPA_URL}/rest/v1/rpc/solicitar_entrada`,{method:"POST",headers:supa.ah(t),body:JSON.stringify({p_codigo:cod,p_nome:nome})});
        if(!r.ok){const e=new Error("HTTP "+r.status);e.status=r.status;throw e;}
        return await r.json();
      });
    }catch{if(!silencioso)alert("Não consegui falar com o servidor — tente de novo.");return;}
    if(st==="nao_existe"){
      lsSet(kSwSolicitado(userId),"");setSolicitado(null);
      if(!silencioso)alert("Grupo não encontrado — confira o código (ou crie um novo grupo).");
      return;
    }
    if(st==="pendente"){
      lsSet(kSwSolicitado(userId),cod);setSolicitado(cod);
      if(!silencioso)alert("📨 Solicitação enviada! O administrador do grupo precisa aprovar sua entrada. Ao abrir o app, eu verifico sozinho — quando aprovar, o grupo aparece.");
      setInputCod("");setSetupNome("");setModal(null);
      return;
    }
    // 'membro' — entrada liberada
    lsSet(kSwSolicitado(userId),"");setSolicitado(null);
    const ng=[...new Set([...grupos,cod])];setGrupos(ng);lsSet(kSwGrupos(userId),JSON.stringify(ng));
    lsSet(kSwAtivo(userId),cod);setAtivo(cod);
    setInputCod("");setSetupNome("");setModal(null);
  }

  function sairDaLista(cod){
    const ng=grupos.filter(g=>g!==cod);setGrupos(ng);lsSet(kSwGrupos(userId),JSON.stringify(ng));
    if(ativo===cod){setAtivo("");lsSet(kSwAtivo(userId),"");setSwData(null);}
  }

  function voltarLista(){setAtivo("");lsSet(kSwAtivo(userId),"");setSwData(null);}

  function addMembro(){
    if(!form.novoMembro?.trim())return;
    const nome=form.novoMembro.trim();
    if(swData.membros.find(m=>m.nome===nome)){setForm(f=>({...f,novoMembro:""}));return;}
    saveSW({...swData,membros:[...swData.membros,{nome}]});setForm(f=>({...f,novoMembro:""}));
  }

  function removerMembro(nome){
    if(nome===nomeUser)return;
    saveSW({...swData,membros:swData.membros.filter(m=>m.nome!==nome)});
  }

  // Push com conteúdo para os OUTROS membros do grupo (fire-and-forget, nunca quebra o app)
  function notificarGrupo(msgs){
    try{
      if(!msgs||!msgs.length)return;
      fetch(`${WORKER}/push-send`,{method:"POST",headers:{"Content-Type":"application/json",...authHdr()},body:JSON.stringify({msgs})}).catch(()=>{});
    }catch{}
  }
  const outrosMembros=()=>(swData?.membros||[]).filter(m=>m.email&&m.email.toLowerCase()!==(userEmail||"").toLowerCase());

  function addDespesa(){
    if(!form.descricao||!form.valor||!form.pagoPor)return;
    const membros=swData.membros.map(m=>m.nome);
    const selecionados=(form.divisao&&form.divisao.length)?form.divisao:membros;
    const porPessoa=parseFloat(form.valor)/selecionados.length;
    const d={id:uid(),descricao:form.descricao,valor:parseFloat(form.valor),pagoPor:form.pagoPor,data:form.data||hojeLocal(),categoria:form.categoria||"Outros",divisao:selecionados.map(nome=>({nome,valor:porPessoa})),criadoPor:nomeUser,historico:[]};
    saveSW({...swData,despesas:[...swData.despesas,d]});setModal(null);setForm({});
    notificarGrupo(outrosMembros().map(m=>{
      const parte=(d.divisao.find(x=>x.nome===m.nome)?.valor)||0;
      return {email:m.email,title:"💸 Novo lançamento no Splitwise",body:`${nomeUser||d.pagoPor} lançou ${d.descricao} ${fmtM(d.valor,currency)}${parte>0?` — sua parte: ${fmtM(parte,currency)}`:""}`,tag:`sw-${d.id}`};
    }));
  }

  function editarDespesa(){
    if(!form.descricao||!form.valor||!form.pagoPor||!form.id)return;
    const original=swData.despesas.find(x=>x.id===form.id);
    if(!original)return;
    const membros=swData.membros.map(m=>m.nome);
    const selecionados=(form.divisao&&form.divisao.length)?form.divisao:membros;
    const porPessoa=parseFloat(form.valor)/selecionados.length;
    // Monta o registro do que mudou (antes → depois)
    const mudancas=[];
    if(original.descricao!==form.descricao)mudancas.push(`descrição: "${original.descricao}" → "${form.descricao}"`);
    if((original.valor||0)!==parseFloat(form.valor))mudancas.push(`valor: ${fmtM(original.valor,currency)} → ${fmtM(parseFloat(form.valor),currency)}`);
    if(original.pagoPor!==form.pagoPor)mudancas.push(`pago por: ${original.pagoPor} → ${form.pagoPor}`);
    if(original.categoria!==(form.categoria||"Outros"))mudancas.push(`categoria: ${original.categoria||"Outros"} → ${form.categoria||"Outros"}`);
    const logEntry={quem:nomeUser,quando:new Date().toISOString(),mudancas:mudancas.length?mudancas:["ajustes na divisão"]};
    const atualizada={...original,descricao:form.descricao,valor:parseFloat(form.valor),pagoPor:form.pagoPor,data:form.data||original.data,categoria:form.categoria||"Outros",divisao:selecionados.map(nome=>({nome,valor:porPessoa})),historico:[...(original.historico||[]),logEntry]};
    saveSW({...swData,despesas:swData.despesas.map(x=>x.id===form.id?atualizada:x)});
    setModal(null);setForm({});
  }

  function registrarPagamento(){
    if(!form.de||!form.para||!form.valor)return;
    const p={id:uid(),de:form.de,para:form.para,valor:parseFloat(form.valor),data:form.data||hojeLocal(),mesRef:form.mesRef||mesSel,quem:nomeUser};
    saveSW({...swData,pagamentos:[...swData.pagamentos,p]});setModal(null);setForm({});
    notificarGrupo(outrosMembros().map(m=>({email:m.email,title:"✅ Pagamento no Splitwise",body:`${nomeUser||p.de} registrou pagamento de ${fmtM(p.valor,currency)} (${p.de} → ${p.para})`,tag:`sw-${p.id}`})));
  }

  // Quita uma dívida do acerto de contas com 1 clique (registra o pagamento exato)
  function quitarDivida(de,para,valor){
    const p={id:uid(),de,para,valor:Math.round(valor*100)/100,data:hojeLocal(),mesRef:mesSel,quem:nomeUser,settle:true};
    saveSW({...swData,pagamentos:[...swData.pagamentos,p]});
    notificarGrupo(outrosMembros().map(m=>({email:m.email,title:"✅ Pagamento no Splitwise",body:`${nomeUser||p.de} quitou ${fmtM(p.valor,currency)} (${p.de} → ${p.para})`,tag:`sw-${p.id}`})));
  }

  function desfazerPagamento(id){
    saveSW({...swData,pagamentos:swData.pagamentos.filter(p=>p.id!==id)});
  }

  const calcSaldos=(src=swData)=>calcSaldosPure(src); // testado em calc.mjs

  const calcDividas=(src=swData)=>calcDividasPure(src); // testado em calc.mjs

  // Gastos do grupo por categoria (para o gráfico)
  function gastosPorCategoria(src=swData){
    const por={};
    (src?.despesas||[]).forEach(d=>{if(!d)return;const c=d.categoria||"Outros";por[c]=(por[c]||0)+(d.valor||0);});
    return Object.entries(por).map(([nome,v])=>({label:`${iconeCat(nome)} ${nome}`,cat:nome,v,color:corCat(nome)})).filter(s=>s.v>0).sort((a,b)=>b.v-a.v);
  }

  // Gastos por categoria de UMA pessoa = a parte que ela consumiu (divisão)
  function gastosPorCategoriaPessoa(src,pessoa){
    if(pessoa==="grupo")return gastosPorCategoria(src);
    const por={};
    (src?.despesas||[]).forEach(d=>{if(!d)return;const c=d.categoria||"Outros";(d.divisao||[]).forEach(div=>{const n=typeof div==="string"?div:div?.nome;const q=typeof div==="string"?((d.valor||0)/((d.divisao||[]).length||1)):(div?.valor||0);if(n===pessoa)por[c]=(por[c]||0)+q;});});
    return Object.entries(por).map(([nome,v])=>({label:`${iconeCat(nome)} ${nome}`,cat:nome,v,color:corCat(nome)})).filter(s=>s.v>0).sort((a,b)=>b.v-a.v);
  }

  // Totais: quanto cada pessoa pagou e quanto consumiu
  const totaisPorPessoa=(src=swData)=>totaisPorPessoaPure(src); // testado em calc.mjs

  // ───── TELA: LISTA DE GRUPOS (nenhum grupo aberto) ─────
  if(!ativo){
    return <div style={{display:"flex",flexDirection:"column",gap:"1rem"}}>
      <Card style={{border:`1px solid ${D.green}33`}}>
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"center"}}>
          <div>
            <p style={{fontSize:16,fontWeight:700,color:D.text,margin:0}}>💸 Splitwise</p>
            <p style={{fontSize:12,color:D.text3,margin:"4px 0 0"}}>Seus grupos de despesas compartilhadas</p>
          </div>
          <div style={{display:"flex",gap:8}}>
            <Btn onClick={()=>{setForm({});setModal("novoGrupo");}} color={D.green} sm>+ Novo grupo</Btn>
            <Btn onClick={()=>{setForm({});setModal("entrarGrupo");}} color={D.blue} outline sm>Entrar com código</Btn>
          </div>
        </div>
      </Card>
      {grupos.length===0&&<Card><p style={{fontSize:13,color:D.text3,textAlign:"center",padding:"20px 0"}}>Nenhum grupo ainda.<br/>Crie um grupo ou entre com um código.</p></Card>}
      {grupos.map(cod=>{
        const info=saldosGrupos[cod]||{saldo:0,nome:cod,membros:0};
        const s=info.saldo;
        return <Card key={cod} style={{cursor:"pointer",transition:"border .15s"}} >
          <div onClick={()=>{lsSet(kSwAtivo(userId),cod);setAtivo(cod);}} style={{display:"flex",justifyContent:"space-between",alignItems:"center"}}>
            <div style={{display:"flex",alignItems:"center",gap:12}}>
              <div style={{width:44,height:44,borderRadius:12,background:D.bg3,display:"flex",alignItems:"center",justifyContent:"center",fontSize:22}}>👥</div>
              <div>
                <p style={{fontSize:15,fontWeight:700,color:D.text,margin:0}}>{info.nome}</p>
                <p style={{fontSize:11,color:D.text3,margin:"2px 0 0"}}>{info.membros} {info.membros===1?"membro":"membros"} · {cod}</p>
              </div>
            </div>
            <div style={{textAlign:"right"}}>
              {Math.abs(s)<0.01
                ?<p style={{fontSize:13,color:D.text3,margin:0,fontWeight:600}}>quitado ✓</p>
                :<><p style={{fontSize:10,color:D.text3,margin:0}}>{s>0?"te devem":"você deve"}</p>
                   <p style={{fontSize:17,fontWeight:700,color:s>0?D.green:"#f59e0b",margin:0}}>{fmtM(Math.abs(s),currency)}</p></>}
            </div>
          </div>
          <div style={{display:"flex",justifyContent:"flex-end",marginTop:8}}>
            <div style={{display:"flex",gap:10,flexWrap:"wrap"}}>
              <button onClick={()=>sairDaLista(cod)} style={{border:"none",background:"none",cursor:"pointer",color:D.text3,fontSize:11}}>remover da lista</button>
              <button onClick={()=>sairGrupo(cod)} style={{border:"none",background:"none",cursor:"pointer",color:D.text3,fontSize:11}}>sair do grupo</button>
              {(()=>{const g=lsGet(`sw_${cod}`);const adm=String(g?.admin||g?.membros?.[0]?.email||"").toLowerCase();
                return adm&&adm===(userEmail||"").toLowerCase()
                  ?<button onClick={()=>excluirGrupo(cod)} style={{border:"none",background:"none",cursor:"pointer",color:D.red,fontSize:11}}>🗑 excluir grupo</button>
                  :null;})()}
            </div>
          </div>
        </Card>;
      })}
      {modal==="novoGrupo"&&<Modal title="Criar novo grupo" onClose={()=>setModal(null)}>
        {!nomeUser&&<label style={{fontSize:12,color:D.text3}}>Seu nome<input value={setupNome} onChange={e=>setSetupNome(e.target.value)} placeholder="Ex: Leonardo" style={{marginTop:4}}/></label>}
        <label style={{fontSize:12,color:D.text3}}>Nome do grupo<input value={form.nomeGrupo||""} onChange={e=>setForm(f=>({...f,nomeGrupo:e.target.value}))} placeholder="Ex: Crazy Family" style={{marginTop:4}}/></label>
        <p style={{fontSize:11,color:D.text3,marginTop:6}}>Um código único será gerado para compartilhar com o grupo.</p>
        <div style={{display:"flex",gap:8,justifyContent:"flex-end"}}><Btn outline color={D.text3} onClick={()=>setModal(null)}>Cancelar</Btn><Btn color={D.green} onClick={criarGrupo}>Criar</Btn></div>
      </Modal>}
      {modal==="entrarGrupo"&&<Modal title="Entrar em grupo" onClose={()=>setModal(null)}>
        {!nomeUser&&<label style={{fontSize:12,color:D.text3}}>Seu nome<input value={setupNome} onChange={e=>setSetupNome(e.target.value)} placeholder="Ex: Leonardo" style={{marginTop:4}}/></label>}
        <label style={{fontSize:12,color:D.text3}}>Código do grupo<input value={inputCod} onChange={e=>setInputCod(e.target.value.toUpperCase())} placeholder="Ex: CRAZYFAMILY-X7K2" style={{marginTop:4}}/></label>
        <div style={{display:"flex",gap:8,justifyContent:"flex-end"}}><Btn outline color={D.text3} onClick={()=>setModal(null)}>Cancelar</Btn><Btn color={D.blue} onClick={entrarGrupo}>Entrar</Btn></div>
      </Modal>}
    </div>;
  }

  // ───── TELA: DENTRO DE UM GRUPO ─────
  if(loading&&!swData)return <div><button onClick={voltarLista} style={{border:"none",background:"none",cursor:"pointer",color:D.green,fontSize:13,marginBottom:8}}>← Meus grupos</button><p style={{color:D.text3,fontSize:13}}>Carregando...</p></div>;
  if(!swData)return <div style={{display:"flex",flexDirection:"column",gap:"1rem"}}><Card><p style={{fontSize:13,color:D.text3}}>Não foi possível carregar. <button onClick={()=>loadSW(ativo)} style={{color:D.green,background:"none",border:"none",cursor:"pointer",textDecoration:"underline"}}>Tentar de novo</button> ou <button onClick={voltarLista} style={{color:D.blue,background:"none",border:"none",cursor:"pointer",textDecoration:"underline"}}>voltar</button>.</p></Card></div>;

  const ehPagDoMes=x=>((x?.mesRef||(x?.data||"").slice(0,7))===mesSel);
  const dadosMes={...swData,despesas:(swData.despesas||[]).filter(d=>(d?.data||"").slice(0,7)===mesSel),pagamentos:(swData.pagamentos||[]).filter(ehPagDoMes)};
  const saldos=calcSaldos(dadosMes);const dividas=calcDividas(dadosMes);const meuSaldo=saldos[nomeUser]||0;
  const meuSaldoGeral=calcSaldos()[nomeUser]||0;
  const [ay,am]=mesSel.split("-");const labelMes=`${MESES[(+am)-1]} ${ay}`;
  const passoMes=delta=>{let y=+ay,m=(+am)-1+delta;y+=Math.floor(m/12);m=((m%12)+12)%12;setMesSel(`${y}-${String(m+1).padStart(2,"0")}`);};
  const temDespesasMes=dadosMes.despesas.length>0;

  return <div style={{display:"flex",flexDirection:"column",gap:"1rem"}}>
    <button onClick={voltarLista} style={{border:"none",background:"none",cursor:"pointer",color:D.green,fontSize:13,textAlign:"left",padding:0}}>← Meus grupos</button>
      {(()=>{ // 🔑 Aprovação de entrada (só o admin vê)
        const adminEmail=String(swData.admin||swData.membros?.[0]?.email||"").toLowerCase();
        const souAdmin=!!adminEmail&&adminEmail===(userEmail||"").toLowerCase();
        const pend=swData.pendentes||[];
        if(!souAdmin||!pend.length)return null;
        return <Card style={{border:`1px solid ${D.gold}66`,background:D.gold+"10",marginBottom:10}}>
          <p style={{margin:"0 0 4px",fontSize:13,fontWeight:700,color:D.gold}}>🔑 Solicitações de entrada ({pend.length})</p>
          {pend.map((p,i)=><div key={p.email||i} style={{display:"flex",justifyContent:"space-between",alignItems:"center",padding:"7px 0",borderTop:`1px solid ${D.border}`,gap:8}}>
            <div style={{minWidth:0}}>
              <p style={{margin:0,fontSize:13,color:D.text}}>{p.nome||p.email}</p>
              <p style={{margin:0,fontSize:10,color:D.text3}}>{p.email}{p.data?` · pediu em ${p.data.split("-").reverse().join("/")}`:""}</p>
            </div>
            <div style={{display:"flex",gap:6,flexShrink:0}}>
              <Btn sm color={D.green} onClick={()=>saveSW({...swData,membros:[...swData.membros,{nome:p.nome||p.email,email:p.email}],pendentes:(swData.pendentes||[]).filter(x=>x.email!==p.email),admin:swData.admin||adminEmail})}>Aprovar</Btn>
              <Btn sm outline color={D.red} onClick={()=>{if(window.confirm(`Recusar a entrada de ${p.nome||p.email}?`))saveSW({...swData,pendentes:(swData.pendentes||[]).filter(x=>x.email!==p.email)});}}>Recusar</Btn>
            </div>
          </div>)}
        </Card>;})()}
    <div style={{display:"flex",alignItems:"center",justifyContent:"center",gap:16}}>
      <button onClick={()=>passoMes(-1)} style={{border:`1px solid ${D.border}`,background:D.bg3,color:D.text,cursor:"pointer",borderRadius:8,padding:"4px 12px",fontSize:14}}>◀</button>
      <span style={{fontSize:15,fontWeight:700,color:D.text,minWidth:120,textAlign:"center"}}>{labelMes}</span>
      <button onClick={()=>passoMes(1)} style={{border:`1px solid ${D.border}`,background:D.bg3,color:D.text,cursor:"pointer",borderRadius:8,padding:"4px 12px",fontSize:14}}>▶</button>
    </div>
    <Card style={{border:`1px solid ${D.green}33`}}>
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",flexWrap:"wrap",gap:8}}>
        <div>
          <p style={{fontSize:16,fontWeight:700,color:D.text,margin:0}}>👥 {swData.nome}</p>
          <p style={{fontSize:11,color:D.text3,margin:"2px 0 0"}}>{swData.membros.length} membro{swData.membros.length!==1?"s":""} · código {swData.codigo}</p>
          <div style={{display:"flex",gap:4,flexWrap:"wrap",marginTop:8,alignItems:"center"}}>
            {swData.membros.map(m=><Badge key={m.nome} color={m.nome===nomeUser?D.green:D.text3}>{m.nome}</Badge>)}
            <button onClick={()=>{setForm({});setModal("membros");}} style={{border:`1px dashed ${D.text3}66`,background:"none",cursor:"pointer",color:D.text3,fontSize:10,borderRadius:20,padding:"2px 8px"}}>+ membro</button>
          </div>
        </div>
        <div style={{textAlign:"right"}}>
          <p style={{fontSize:11,color:D.text3,margin:0}}>Seu saldo em {MESES[(+am)-1]}</p>
          {Math.abs(meuSaldo)<0.01
            ?<p style={{fontSize:20,fontWeight:700,color:D.text3,margin:0}}>quitado ✓</p>
            :<><p style={{fontSize:22,fontWeight:700,color:meuSaldo>0?D.green:"#f59e0b",margin:0}}>{fmtM(Math.abs(meuSaldo),currency)}</p>
               <p style={{fontSize:10,color:meuSaldo>0?D.green:"#f59e0b",margin:0}}>{meuSaldo>0?"te devem neste mês":"você deve neste mês"}</p></>}
          {Math.abs(meuSaldoGeral)>=0.01&&<p style={{fontSize:10,color:D.text3,margin:"4px 0 0"}}>geral (todos os meses): {fmtM(Math.abs(meuSaldoGeral),currency)} {meuSaldoGeral>0?"a receber":"a pagar"}</p>}
        </div>
      </div>
    </Card>

    {dividas.length>0?<Card>
      <p style={{fontSize:13,fontWeight:700,color:D.text,marginBottom:10}}>Acerto de {labelMes}</p>
      {dividas.map((d,i)=><div key={i} style={{display:"flex",justifyContent:"space-between",alignItems:"center",padding:"10px 12px",background:D.bg3,borderRadius:10,marginBottom:6,gap:8,flexWrap:"wrap"}}>
        <span style={{fontSize:13,color:D.text,flex:1,minWidth:140}}><span style={{color:"#f59e0b",fontWeight:600}}>{d.de===nomeUser?"Você":d.de}</span> deve a <span style={{color:D.green,fontWeight:600}}>{d.para===nomeUser?"você":d.para}</span></span>
        <span style={{fontSize:14,fontWeight:700,color:D.text}}>{fmtM(d.valor,currency)}</span>
        <Btn onClick={()=>quitarDivida(d.de,d.para,d.valor)} color={D.green} sm>Quitar</Btn>
      </div>)}
    </Card>:temDespesasMes?<Card><p style={{fontSize:13,fontWeight:700,color:D.green,margin:0}}>✓ Tudo quitado em {labelMes}</p></Card>:null}

    <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
      <Btn onClick={()=>{setModal("despesa");setForm({pagoPor:nomeUser,divisao:swData.membros.map(m=>m.nome),categoria:"Outros"});}} color={D.green}>+ Nova despesa</Btn>
      <Btn onClick={()=>{setModal("recorrentes");setForm({});}} color={D.purple} outline sm>🔁 Recorrentes{(swData.recorrencias||[]).length>0?` (${swData.recorrencias.length})`:""}</Btn>
      <Btn onClick={()=>{setModal("pagamento");setForm({de:nomeUser});}} color={D.blue} outline>✓ Pagamento</Btn>
      <Btn onClick={()=>loadSW(ativo)} color={D.purple} outline sm>🔄 Atualizar</Btn>
    </div>

    {dadosMes.despesas.length>0&&(()=>{const cats=gastosPorCategoriaPessoa(dadosMes,catView);const totalGrupo=cats.reduce((a,b)=>a+b.v,0);const opcoes=["grupo",...dadosMes.membros.map(m=>m.nome)];return <Card>
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:10,flexWrap:"wrap",gap:6}}>
        <p style={{fontSize:13,fontWeight:700,color:D.text,margin:0}}>Gastos de {labelMes} por categoria</p>
        <span style={{fontSize:12,color:D.text3}}>{catView==="grupo"?"total":catView===nomeUser?"sua parte":"parte"} {fmtM(totalGrupo,currency)}</span>
      </div>
      <div style={{display:"flex",gap:4,flexWrap:"wrap",marginBottom:10}}>{opcoes.map(o=><button key={o} onClick={()=>setCatView(o)} style={{padding:"3px 10px",borderRadius:16,fontSize:11,cursor:"pointer",border:catView===o?`1px solid ${D.green}`:`1px solid ${D.border}`,background:catView===o?D.green+"22":"transparent",color:catView===o?D.green:D.text3}}>{o==="grupo"?"Grupo":o===nomeUser?"Você":o}</button>)}</div>
      {cats.length===0?<p style={{fontSize:12,color:D.text3}}>Sem consumo nesta visão neste mês.</p>:<PieChart slices={cats} currency={currency} onSlice={p=>setCatDet(prev=>prev===p.cat?null:p.cat)}/>}
      {catDet&&(()=>{const itens=dadosMes.despesas.filter(d=>(d.categoria||"Outros")===catDet).sort((a,b)=>(b.data||"").localeCompare(a.data||""));const totCat=itens.reduce((a,d)=>a+(d.valor||0),0);return <div style={{marginTop:10,paddingTop:10,borderTop:`1px solid ${D.border}`}}>
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:6}}>
          <span style={{fontSize:12,fontWeight:700,color:D.text}}>{iconeCat(catDet)} {catDet} · {itens.length} lançamento{itens.length!==1?"s":""}</span>
          <button onClick={()=>setCatDet(null)} style={{border:"none",background:"none",cursor:"pointer",color:D.text3,fontSize:14}}>✕</button>
        </div>
        {itens.length===0?<p style={{fontSize:12,color:D.text3}}>Nenhum lançamento nesta categoria neste mês.</p>:itens.map(d=><div key={d.id} style={{display:"flex",justifyContent:"space-between",alignItems:"center",padding:"6px 0",borderBottom:`1px solid ${D.border}`,gap:8}}>
          <div style={{flex:1,minWidth:0}}>
            <p style={{margin:0,fontSize:12,color:D.text}}>{d.descricao||"(sem descrição)"}</p>
            <p style={{margin:"1px 0 0",fontSize:10,color:D.text3}}>{(d.data||"").split("-").reverse().join("/")}{d.pagoPor?` · ${d.pagoPor===nomeUser?"você":d.pagoPor} pagou`:""}</p>
          </div>
          <span style={{fontSize:13,fontWeight:700,color:D.text}}>{fmtM(d.valor||0,currency)}</span>
        </div>)}
        <div style={{display:"flex",justifyContent:"space-between",marginTop:6,fontSize:11,color:D.text3}}><span>Total {catDet} no grupo</span><span style={{fontWeight:700,color:D.text2}}>{fmtM(totCat,currency)}</span></div>
      </div>;})()}
    </Card>;})()}

    {dadosMes.despesas.length>0&&(()=>{const tot=totaisPorPessoa(dadosMes);const ent=Object.entries(tot);return <Card>
      <p style={{fontSize:13,fontWeight:700,color:D.text,marginBottom:10}}>Totais por pessoa · {labelMes}</p>
      <div style={{display:"flex",fontSize:10,color:D.text3,padding:"0 0 6px",borderBottom:`1px solid ${D.border}`}}>
        <span style={{flex:1}}>Pessoa</span><span style={{width:90,textAlign:"right"}}>Pagou</span><span style={{width:90,textAlign:"right"}}>Consumiu</span>
      </div>
      {ent.map(([nome,v])=><div key={nome} style={{display:"flex",fontSize:13,padding:"8px 0",borderBottom:`1px solid ${D.border}`,alignItems:"center"}}>
        <span style={{flex:1,color:nome===nomeUser?D.green:D.text,fontWeight:nome===nomeUser?600:400}}>{nome}{nome===nomeUser?" (você)":""}</span>
        <span style={{width:90,textAlign:"right",color:D.text2}}>{fmtM(v.pagou,currency)}</span>
        <span style={{width:90,textAlign:"right",color:D.text3}}>{fmtM(v.consumiu,currency)}</span>
      </div>)}
    </Card>;})()}

    {dadosMes.pagamentos.length>0&&<Card>
      <p style={{fontSize:13,fontWeight:700,color:D.text,marginBottom:10}}>Pagamentos de {labelMes}</p>
      {[...dadosMes.pagamentos].reverse().map(p=><div key={p.id} style={{display:"flex",justifyContent:"space-between",alignItems:"center",padding:"8px 0",borderBottom:`1px solid ${D.border}`,gap:8}}>
        <div style={{flex:1,minWidth:0}}>
          <p style={{margin:0,fontSize:13,color:D.text}}><span style={{color:"#f59e0b",fontWeight:600}}>{p.de===nomeUser?"Você":p.de}</span> pagou <span style={{color:D.green,fontWeight:600}}>{p.para===nomeUser?"você":p.para}</span>{p.settle?<span style={{fontSize:10,color:D.green,marginLeft:6}}>✓ quitação</span>:null}</p>
          <p style={{margin:"2px 0 0",fontSize:10,color:D.text3}}>{p.data}{p.quem?` · registrado por ${p.quem}`:""}</p>
        </div>
        <span style={{fontSize:14,fontWeight:700,color:D.text}}>{fmtM(p.valor,currency)}</span>
        <button onClick={()=>desfazerPagamento(p.id)} style={{border:"none",background:"none",cursor:"pointer",color:D.text3,fontSize:12}}>🗑</button>
      </div>)}
    </Card>}

    <Card>
      <p style={{fontSize:13,fontWeight:700,color:D.text,marginBottom:10}}>Despesas de {labelMes}</p>
      {/* Mesmo campo, placeholder e critérios da busca da aba Lançamentos —
          descrição, categoria ou valor. Reusa o padrão em vez de inventar outro. */}
      {dadosMes.despesas.length>0&&<input placeholder="🔎 Buscar descrição, categoria ou valor…" value={swBusca} onChange={e=>setSwBusca(e.target.value)} style={{width:"100%",padding:"7px 10px",fontSize:12,marginBottom:10}}/>}
      {dadosMes.despesas.length===0&&<p style={{fontSize:13,color:D.text3}}>Nenhuma despesa em {labelMes}. Use ◀ ▶ para trocar de mês ou adicione uma nova.</p>}
      {/* Sem teto: o .slice(0,30) que existia aqui escondia lançamento sem
          avisar — o gráfico de categorias somava tudo e a lista omitia o
          excedente, então o mesmo dado aparecia num lugar e sumia no outro.
          E ordena por DATA, não por ordem de digitação: o .reverse() invertia
          a ordem de inserção, então despesa lançada retroativamente subia para
          o topo. Mesmo sort do drill-down por categoria, para os dois
          concordarem. */}
      {(()=>{
        const q=swBusca.trim().toLowerCase();
        const lista=[...dadosMes.despesas]
          .filter(d=>!q||(d.descricao||"").toLowerCase().includes(q)||(d.categoria||"").toLowerCase().includes(q)||String(d.valor).includes(q))
          .sort((a,b)=>(b.data||"").localeCompare(a.data||""));
        if(q&&lista.length===0)return <p style={{fontSize:13,color:D.text3}}>Nenhuma despesa de {labelMes} casa com "{swBusca.trim()}".</p>;
        return lista.map(d=>{
        const minhaParte=(d.divisao||[]).find(x=>(typeof x==="string"?x:x?.nome)===nomeUser);
        const meuValor=minhaParte?(typeof minhaParte==="string"?(d.valor/d.divisao.length):minhaParte.valor):0;
        const euPaguei=d.pagoPor===nomeUser;
        const lent=euPaguei?(d.valor-meuValor):0;
        const borrowed=!euPaguei?meuValor:0;
        return <div key={d.id} style={{display:"flex",alignItems:"center",gap:12,padding:"10px 0",borderBottom:`1px solid ${D.border}`}}>
          <div style={{width:40,height:40,borderRadius:10,background:corCat(d.categoria)+"22",display:"flex",alignItems:"center",justifyContent:"center",fontSize:20,flexShrink:0}}>{iconeCat(d.categoria)}</div>
          <div style={{flex:1,minWidth:0}}>
            <p style={{margin:0,fontSize:14,fontWeight:600,color:D.text}}>{d.descricao}{(d.historico&&d.historico.length>0)&&<span title="editada" style={{fontSize:10,color:D.text3,marginLeft:6,fontWeight:400}}>✎ editada</span>}</p>
            <p style={{margin:"2px 0 0",fontSize:11,color:D.text3}}>{(d.data||"").split("-").reverse().join("/")} · {d.pagoPor===nomeUser?"Você":d.pagoPor} pagou {fmtM(d.valor,currency)}</p>
          </div>
          <div style={{textAlign:"right",flexShrink:0}}>
            {lent>0.01&&<><p style={{margin:0,fontSize:10,color:D.green}}>você emprestou</p><p style={{margin:0,fontSize:14,fontWeight:700,color:D.green}}>{fmtM(lent,currency)}</p></>}
            {borrowed>0.01&&<><p style={{margin:0,fontSize:10,color:"#f59e0b"}}>você pegou</p><p style={{margin:0,fontSize:14,fontWeight:700,color:"#f59e0b"}}>{fmtM(borrowed,currency)}</p></>}
            {lent<=0.01&&borrowed<=0.01&&<p style={{margin:0,fontSize:12,color:D.text3}}>—</p>}
          </div>
          <div style={{display:"flex",gap:6,flexShrink:0}}>
            <button onClick={()=>{setForm({id:d.id,descricao:d.descricao,valor:String(d.valor),pagoPor:d.pagoPor,data:d.data,categoria:d.categoria||"Outros",divisao:(d.divisao||[]).map(x=>typeof x==="string"?x:x.nome)});setModal("editar");}} style={{border:"none",background:"none",cursor:"pointer",color:D.text3,fontSize:13}}>✏️</button>
            <button onClick={()=>saveSW({...swData,despesas:swData.despesas.filter(x=>x.id!==d.id)})} style={{border:"none",background:"none",cursor:"pointer",color:D.text3,fontSize:13}}>🗑</button>
          </div>
        </div>;
        });
      })()}
    </Card>

    {modal==="membros"&&<Modal title="Membros do grupo" onClose={()=>setModal(null)}>
      <p style={{fontSize:11,color:D.text3,marginBottom:8}}>Adicione as pessoas que dividem as despesas (mesmo que não usem o app).</p>
      {swData.membros.map(m=><div key={m.nome} style={{display:"flex",justifyContent:"space-between",alignItems:"center",padding:"6px 0",borderBottom:`1px solid ${D.border}`}}>
        <span style={{fontSize:13,color:m.nome===nomeUser?D.green:D.text}}>{m.nome}{m.nome===nomeUser?" (você)":""}</span>
        {m.nome!==nomeUser&&<button onClick={()=>removerMembro(m.nome)} style={{border:"none",background:"none",cursor:"pointer",color:D.red,fontSize:11}}>remover</button>}
      </div>)}
      <label style={{fontSize:12,color:D.text3,marginTop:10,display:"block"}}>Adicionar pessoa<input value={form.novoMembro||""} onChange={e=>setForm(f=>({...f,novoMembro:e.target.value}))} placeholder="Ex: Tamysa" style={{marginTop:4}} onKeyDown={e=>{if(e.key==="Enter")addMembro();}}/></label>
      <div style={{display:"flex",gap:8,justifyContent:"flex-end"}}><Btn color={D.green} onClick={addMembro}>+ Adicionar</Btn><Btn outline color={D.text3} onClick={()=>setModal(null)}>Fechar</Btn></div>
    </Modal>}

    {modal==="recorrentes"&&(()=>{
      const hs=`${hoje.getFullYear()}-${String(hoje.getMonth()+1).padStart(2,"0")}-${String(hoje.getDate()).padStart(2,"0")}`;
      const recs=swData.recorrencias||[];
      const salvar=()=>{
        const v=parseFloat(form.valor)||0;
        const desc=(form.descricao||"").trim();
        const quem=form.divisao||swData.membros.map(m=>m.nome);
        if(!desc||v<=0){alert("Preencha descrição e valor.");return;}
        if(!quem.length){alert("Escolha ao menos uma pessoa na divisão.");return;}
        const rec={id:uid(),descricao:desc,valor:v,pagoPor:form.pagoPor||nomeUser,frequencia:form.frequencia||"mensal",inicio:form.inicio||hs,categoria:form.categoria||"Outros",
          divisao:quem.map(n=>({nome:n,valor:Math.round((v/quem.length)*100)/100}))};
        const g={...swData,recorrencias:[...recs,rec]};
        const mat=materializarRecorrencias(g,hs); // já lança as vencidas desde a data escolhida
        saveSW(mat.mudou?mat.novo:g);
        setForm({});
        alert(mat.mudou?`Recorrência criada — ${mat.qtd} lançamento(s) já gerado(s) desde ${rec.inicio.split("-").reverse().join("/")}.`:"Recorrência criada. O primeiro lançamento entra na data escolhida.");
      };
      const excluir=(id)=>{
        if(!window.confirm("Excluir esta recorrência?\n\nAs despesas já lançadas continuam no grupo (apague-as à mão se quiser)."))return;
        saveSW({...swData,recorrencias:recs.filter(r=>r.id!==id)});
      };
      const pausar=(id)=>saveSW({...swData,recorrencias:recs.map(r=>r.id===id?{...r,pausada:!r.pausada}:r)});
      return <Modal title="🔁 Despesas recorrentes" onClose={()=>{setModal(null);setForm({});}}>
        <p style={{fontSize:11,color:D.text3,marginTop:0,lineHeight:1.6}}>Contas que se repetem com o mesmo valor. O lançamento é criado sozinho quando alguém abre o grupo — sem duplicar, mesmo que os dois abram juntos.</p>
        {recs.length>0&&<div style={{marginBottom:12}}>
          {recs.map(r=><div key={r.id} style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:8,padding:"8px 0",borderTop:`1px solid ${D.border}`}}>
            <div style={{minWidth:0}}>
              <p style={{margin:0,fontSize:13,color:r.pausada?D.text3:D.text}}>{r.pausada?"⏸ ":""}{r.descricao} · {fmtM(r.valor,currency)}</p>
              <p style={{margin:0,fontSize:10,color:D.text3}}>{({mensal:"mensal",semanal:"semanal",quinzenal:"quinzenal"})[r.frequencia||"mensal"]} · desde {(r.inicio||"").split("-").reverse().join("/")} · pago por {r.pagoPor}</p>
            </div>
            <div style={{display:"flex",gap:6,flexShrink:0}}>
              <Btn sm outline color={D.text3} onClick={()=>pausar(r.id)}>{r.pausada?"Retomar":"Pausar"}</Btn>
              <Btn sm outline color={D.red} onClick={()=>excluir(r.id)}>Excluir</Btn>
            </div>
          </div>)}
        </div>}
        <p style={{fontSize:12,fontWeight:700,color:D.text,margin:"0 0 6px"}}>Nova recorrência</p>
        <label style={{fontSize:12,color:D.text3}}>Descrição<input value={form.descricao||""} onChange={e=>setForm(f=>({...f,descricao:e.target.value}))} placeholder="Ex: Netflix, academia" style={{marginTop:4}}/></label>
        <label style={{fontSize:12,color:D.text3}}>Valor ({currency})<input type="number" step="0.01" value={form.valor||""} onChange={e=>setForm(f=>({...f,valor:e.target.value}))} style={{marginTop:4}}/></label>
        <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:8}}>
          <label style={{fontSize:12,color:D.text3}}>Frequência<select value={form.frequencia||"mensal"} onChange={e=>setForm(f=>({...f,frequencia:e.target.value}))} style={{marginTop:4}}><option value="mensal">Mensal</option><option value="quinzenal">Quinzenal (14 dias)</option><option value="semanal">Semanal</option></select></label>
          <label style={{fontSize:12,color:D.text3}}>Primeira parcela<input type="date" value={form.inicio||hs} onChange={e=>setForm(f=>({...f,inicio:e.target.value}))} style={{marginTop:4}}/></label>
          <label style={{fontSize:12,color:D.text3}}>Pago por<select value={form.pagoPor||nomeUser} onChange={e=>setForm(f=>({...f,pagoPor:e.target.value}))} style={{marginTop:4}}>{swData.membros.map(m=><option key={m.nome} value={m.nome}>{m.nome}</option>)}</select></label>
          <label style={{fontSize:12,color:D.text3}}>Categoria<input value={form.categoria||""} onChange={e=>setForm(f=>({...f,categoria:e.target.value}))} placeholder="Outros" style={{marginTop:4}}/></label>
        </div>
        <p style={{fontSize:12,color:D.text3,margin:"10px 0 4px"}}>Dividir entre</p>
        <div style={{display:"flex",flexWrap:"wrap",gap:10}}>
          {swData.membros.map(m=>{const sel=(form.divisao||swData.membros.map(x=>x.nome)).includes(m.nome);
            return <label key={m.nome} style={{fontSize:12,color:D.text2,display:"flex",alignItems:"center",gap:5,cursor:"pointer"}}>
              <input type="checkbox" style={{width:16,height:16,margin:0,padding:0,flexShrink:0}} checked={sel} onChange={()=>{const base=form.divisao||swData.membros.map(x=>x.nome);setForm(f=>({...f,divisao:sel?base.filter(n=>n!==m.nome):[...base,m.nome]}));}}/>{m.nome}
            </label>;})}
        </div>
        {(parseFloat(form.valor)>0)&&<p style={{fontSize:11,color:D.text3,marginTop:8}}>Cada pessoa fica com {fmtM((parseFloat(form.valor)||0)/Math.max(1,(form.divisao||swData.membros.map(x=>x.nome)).length),currency)} por lançamento.</p>}
        {form.inicio&&form.inicio<hs&&<p style={{fontSize:11,color:D.gold,marginTop:6}}>⚠️ A data escolhida já passou — as parcelas vencidas serão lançadas de uma vez ao salvar.</p>}
        <div style={{display:"flex",gap:8,justifyContent:"flex-end",marginTop:12}}><Btn outline color={D.text3} onClick={()=>{setModal(null);setForm({});}}>Fechar</Btn><Btn color={D.purple} onClick={salvar}>Criar recorrência</Btn></div>
      </Modal>;})()}
    {modal==="despesa"&&<Modal title="Nova despesa" onClose={()=>setModal(null)}>
      <label style={{fontSize:12,color:D.text3}}>Descrição<input value={form.descricao||""} onChange={e=>setForm(f=>({...f,descricao:e.target.value}))} style={{marginTop:4}}/></label>
      <label style={{fontSize:12,color:D.text3}}>Valor ({currency})<input type="number" value={form.valor||""} onChange={e=>setForm(f=>({...f,valor:e.target.value}))} style={{marginTop:4}}/></label>
      <div style={{marginTop:4}}>
        <p style={{fontSize:12,color:D.text3,marginBottom:6}}>Categoria</p>
        <div style={{display:"flex",gap:6,flexWrap:"wrap"}}>{CATS.map(c=><button key={c.nome} onClick={()=>setForm(f=>({...f,categoria:c.nome}))} style={{border:`1px solid ${(form.categoria||"Outros")===c.nome?c.cor:D.border}`,background:(form.categoria||"Outros")===c.nome?c.cor+"22":"none",borderRadius:8,padding:"4px 8px",cursor:"pointer",fontSize:12,color:D.text2}}>{c.icone} {c.nome}</button>)}</div>
      </div>
      <label style={{fontSize:12,color:D.text3,marginTop:4,display:"block"}}>Pago por<select value={form.pagoPor||nomeUser} onChange={e=>setForm(f=>({...f,pagoPor:e.target.value}))} style={{marginTop:4}}>{swData.membros.map(m=><option key={m.nome}>{m.nome}</option>)}</select></label>
      <label style={{fontSize:12,color:D.text3}}>Data<input type="date" value={form.data||hojeLocal()} onChange={e=>setForm(f=>({...f,data:e.target.value}))} style={{marginTop:4}}/></label>
      <div style={{marginTop:4}}>
        <p style={{fontSize:12,color:D.text3,marginBottom:6}}>Dividir entre:</p>
        {swData.membros.map(m=><label key={m.nome} style={{display:"flex",alignItems:"center",gap:8,fontSize:12,color:D.text2,marginBottom:6,cursor:"pointer"}}>
          <input type="checkbox" checked={(form.divisao||swData.membros.map(x=>x.nome)).includes(m.nome)} onChange={e=>{const curr=form.divisao||swData.membros.map(x=>x.nome);setForm(f=>({...f,divisao:e.target.checked?[...curr,m.nome]:curr.filter(n=>n!==m.nome)}));}} style={{width:"auto",marginTop:0}}/>
          {m.nome}{m.nome===nomeUser?" (você)":""}
        </label>)}
        {form.valor&&(form.divisao||swData.membros.map(m=>m.nome)).length>0&&<p style={{fontSize:11,color:D.gold}}>= {fmtM(parseFloat(form.valor)/((form.divisao||swData.membros.map(m=>m.nome)).length),currency)}/pessoa</p>}
      </div>
      <div style={{display:"flex",gap:8,justifyContent:"flex-end"}}><Btn outline color={D.text3} onClick={()=>setModal(null)}>Cancelar</Btn><Btn color={D.green} onClick={addDespesa}>Adicionar</Btn></div>
    </Modal>}

    {modal==="editar"&&(()=>{const orig=swData.despesas.find(x=>x.id===form.id);const hist=orig?.historico||[];return <Modal title="Editar despesa" onClose={()=>setModal(null)}>
      <label style={{fontSize:12,color:D.text3}}>Descrição<input value={form.descricao||""} onChange={e=>setForm(f=>({...f,descricao:e.target.value}))} style={{marginTop:4}}/></label>
      <label style={{fontSize:12,color:D.text3}}>Valor ({currency})<input type="number" value={form.valor||""} onChange={e=>setForm(f=>({...f,valor:e.target.value}))} style={{marginTop:4}}/></label>
      <div style={{marginTop:4}}>
        <p style={{fontSize:12,color:D.text3,marginBottom:6}}>Categoria</p>
        <div style={{display:"flex",gap:6,flexWrap:"wrap"}}>{CATS.map(c=><button key={c.nome} onClick={()=>setForm(f=>({...f,categoria:c.nome}))} style={{border:`1px solid ${(form.categoria||"Outros")===c.nome?c.cor:D.border}`,background:(form.categoria||"Outros")===c.nome?c.cor+"22":"none",borderRadius:8,padding:"4px 8px",cursor:"pointer",fontSize:12,color:D.text2}}>{c.icone} {c.nome}</button>)}</div>
      </div>
      <label style={{fontSize:12,color:D.text3,marginTop:4,display:"block"}}>Pago por<select value={form.pagoPor||nomeUser} onChange={e=>setForm(f=>({...f,pagoPor:e.target.value}))} style={{marginTop:4}}>{swData.membros.map(m=><option key={m.nome}>{m.nome}</option>)}</select></label>
      <label style={{fontSize:12,color:D.text3}}>Data<input type="date" value={form.data||hojeLocal()} onChange={e=>setForm(f=>({...f,data:e.target.value}))} style={{marginTop:4}}/></label>
      <div style={{marginTop:4}}>
        <p style={{fontSize:12,color:D.text3,marginBottom:6}}>Dividir entre:</p>
        {swData.membros.map(m=><label key={m.nome} style={{display:"flex",alignItems:"center",gap:8,fontSize:12,color:D.text2,marginBottom:6,cursor:"pointer"}}>
          <input type="checkbox" checked={(form.divisao||[]).includes(m.nome)} onChange={e=>{const curr=form.divisao||[];setForm(f=>({...f,divisao:e.target.checked?[...curr,m.nome]:curr.filter(n=>n!==m.nome)}));}} style={{width:"auto",marginTop:0}}/>
          {m.nome}{m.nome===nomeUser?" (você)":""}
        </label>)}
      </div>
      {hist.length>0&&<div style={{marginTop:8,padding:"8px 10px",background:D.bg3,borderRadius:8}}>
        <p style={{fontSize:11,fontWeight:700,color:D.text3,margin:"0 0 6px"}}>📝 Histórico de edições</p>
        {[...hist].reverse().map((h,i)=><div key={i} style={{fontSize:10,color:D.text3,marginBottom:6,borderLeft:`2px solid ${D.border}`,paddingLeft:8}}>
          <span style={{color:D.text2,fontWeight:600}}>{h.quem}</span> · {new Date(h.quando).toLocaleString("pt-BR",{day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit"})}
          {(h.mudancas||[]).map((m,j)=><div key={j} style={{marginTop:2}}>• {m}</div>)}
        </div>)}
      </div>}
      <div style={{display:"flex",gap:8,justifyContent:"flex-end",marginTop:8}}><Btn outline color={D.text3} onClick={()=>setModal(null)}>Cancelar</Btn><Btn color={D.green} onClick={editarDespesa}>Salvar alterações</Btn></div>
    </Modal>;})()}

    {modal==="pagamento"&&<Modal title="Registrar pagamento" onClose={()=>setModal(null)}>
      <label style={{fontSize:12,color:D.text3}}>Quem pagou<select value={form.de||nomeUser} onChange={e=>setForm(f=>({...f,de:e.target.value}))} style={{marginTop:4}}>{swData.membros.map(m=><option key={m.nome}>{m.nome}</option>)}</select></label>
      <label style={{fontSize:12,color:D.text3}}>Para quem<select value={form.para||""} onChange={e=>setForm(f=>({...f,para:e.target.value}))} style={{marginTop:4}}><option value="">Selecione...</option>{swData.membros.filter(m=>m.nome!==form.de).map(m=><option key={m.nome}>{m.nome}</option>)}</select></label>
      <label style={{fontSize:12,color:D.text3}}>Valor ({currency})<input type="number" value={form.valor||""} onChange={e=>setForm(f=>({...f,valor:e.target.value}))} style={{marginTop:4}}/></label>
      <label style={{fontSize:12,color:D.text3}}>Data<input type="date" value={form.data||hojeLocal()} onChange={e=>setForm(f=>({...f,data:e.target.value}))} style={{marginTop:4}}/></label>
      <label style={{fontSize:12,color:D.text3}}>Referente ao mês<input type="month" value={form.mesRef||mesSel} onChange={e=>setForm(f=>({...f,mesRef:e.target.value}))} style={{marginTop:4}}/></label>
      <p style={{fontSize:10,color:D.text3,margin:"4px 0 0",lineHeight:1.4}}>O mês que este pagamento quita — ex: a Carol pagou em julho o fechamento de junho → escolha junho.</p>
      <div style={{display:"flex",gap:8,justifyContent:"flex-end"}}><Btn outline color={D.text3} onClick={()=>setModal(null)}>Cancelar</Btn><Btn color={D.blue} onClick={registrarPagamento}>Registrar</Btn></div>
    </Modal>}
  </div>;
}


// ── Análise Tab ───────────────────────────────────────────────────────────────
function AnaliseTab({data,setData,investimentos:investimentosTodos,profileId,market,currency,userId}){
  // Ativo encerrado fica FORA de toda a aba: dos totais, do contexto mandado
  // à IA (recomendação sobre posição que não existe mais) e da busca de
  // preços — cotação de ativo vendido é requisição recorrente à toa.
  const investimentos=soAtivos(investimentosTodos);
  // Watchlist agora vem do Supabase (data.watchlist), sincroniza entre dispositivos
  const watchlist=data.watchlist||[];
  const setWatchlist=(updater)=>{
    setData(d=>{
      const atual=d.watchlist||[];
      const nova=typeof updater==="function"?updater(atual):updater;
      return{...d,watchlist:nova};
    });
  };
  const [wInput,setWInput]=useState("");const [wCat,setWCat]=useState("");const [wFiltro,setWFiltro]=useState("Todas");const [wLoading,setWLoading]=useState(false);
  const [wlUpd,setWlUpd]=useState(null);
  const [chartTicker,setChartTicker]=useState(null);
  const [news,setNews]=useState({});const [newsLoading,setNewsLoading]=useState(false);
  const [compInput,setCompInput]=useState("");const [compList,setCompList]=useState([]);const [compLoading,setCompLoading]=useState(false);const [compData,setCompData]=useState([]);
  const [fundTicker,setFundTicker]=useState("");const [fundInput,setFundInput]=useState("");const [fundSymbol,setFundSymbol]=useState("BMFBOVESPA:PETR4");
  const [screenerSearch,setScreenerSearch]=useState("");
  // ── Triagem de FIIs ────────────────────────────────────────────────────────
  const [fiiCfg,setFiiCfg]=useState(()=>{
    const salvo=userId?lsGet(kFiiConfig(userId)):null;
    return salvo&&salvo.criterios?salvo:FII_PADRAO;
  });
  const [fiiRes,setFiiRes]=useState(null);
  const [fiiLoading,setFiiLoading]=useState(false);
  const [fiiErro,setFiiErro]=useState("");
  const [fiiAberto,setFiiAberto]=useState(false);
  const [fiiSel,setFiiSel]=useState(null);   // fundo aberto no modal individual
  function salvarFiiCfg(nova){ setFiiCfg(nova); if(userId)lsSet(kFiiConfig(userId),nova); }  // NUNCA chave crua
  async function buscarFii(){
    if(fiiLoading)return;
    setFiiLoading(true);setFiiErro("");
    try{
      const q=new URLSearchParams({pvp_max:fiiCfg.pvp_max,liq_min:fiiCfg.liquidez_min,
        dy_tijolo:fiiCfg.dy_min_tijolo,dy_papel:fiiCfg.dy_min_papel,max:"200"});
      const r=await fetch(`${WORKER}/fii-triagem?${q}`);
      const j=await r.json();
      if(j.error)throw new Error(j.error);
      setFiiRes(j);
    }catch(e){setFiiErro("Não consegui varrer os FIIs agora. Tente de novo em instantes.");}
    setFiiLoading(false);
  }
  const [dyAlvo,setDyAlvo]=useState(()=>parseFloat(lsGet("dy_alvo"))||6);
  const [indiceData,setIndiceData]=useState(null);
  const [indiceLoading,setIndiceLoading]=useState(false);
  const [alertaEdit,setAlertaEdit]=useState(null);
  const [alertaPreco,setAlertaPreco]=useState("");
  const [alertaTipo,setAlertaTipo]=useState("acima");
  const [calcForm,setCalcForm]=useState({pc:"",pa:"",qt:"",tipo:"acao",indice:"CDI",taxa:"",meses:""});const [calcRes,setCalcRes]=useState(null);
  const [simForm,setSimForm]=useState({ini:"",ap:"",tipo:"fixo",taxa:"",indice:"CDI",pctInd:"100",meses:""});const [simRes,setSimRes]=useState(null);
  const [alocRes,setAlocRes]=useState(null);const [alocLoading,setAlocLoading]=useState(false);
  const [notaRisco,setNotaRisco]=useState(null);const [riscoLoading,setRiscoLoading]=useState(false);
  const [sugestoes,setSugestoes]=useState(null);const [sugestLoading,setSugestLoading]=useState(false);
  const [erro,setErro]=useState("");
  const isBR=profileId==="br";

  // ── NOVOS ESTADOS ──────────────────────────────────────────────────────────
  // Chat com analista IA
  const [chatMsgs,setChatMsgs]=useState([{role:"assistant",content:`Olá! Sou seu analista financeiro IA. Posso responder perguntas sobre ações, FIIs, ETFs, análise fundamentalista, comparativos e estratégias de investimento no mercado ${nomePais(profileId)}. Como posso ajudar?`}]);
  const [chatInput,setChatInput]=useState("");const [chatLoading,setChatLoading]=useState(false);
  const chatRef=useRef(null);

  // Extended Thinking para sugestões
  const [thinkingMode,setThinkingMode]=useState(false);
  const [thinkingLog,setThinkingLog]=useState("");const [showThinking,setShowThinking]=useState(false);

  // Análise de notícias + impacto no preço
  const [newsImpact,setNewsImpact]=useState({});const [newsImpactLoading,setNewsImpactLoading]=useState(false);

  // Análise de carteira pessoal vs sugestões
  const [carteirAnalise,setCarteiraAnalise]=useState(null);const [carteiraLoading,setCarteiraLoading]=useState(false);

  // Relatório detalhado por ação
  const [relatorio,setRelatorio]=useState(null);const [relatorioTicker,setRelatorioTicker]=useState("");const [relatorioLoading,setRelatorioLoading]=useState(false);

  // Migração: se havia watchlist no localStorage antigo, move pro Supabase uma vez
  useEffect(()=>{
    const old=lsGet(`watchlist_${profileId}`);
    if(old&&old.length&&(!data.watchlist||data.watchlist.length===0)){
      setWatchlist(old);
      lsSet(`watchlist_${profileId}`,[]); // limpa o antigo após migrar
    }
  },[profileId]);

  // Watchlist persiste automaticamente via Supabase (data.watchlist).
  // Atualiza preços periodicamente, lendo o estado mais recente via ref.
  const wlRef=useRef(watchlist);
  useEffect(()=>{wlRef.current=watchlist;},[watchlist]);
  const wlRefreshRef=useRef(null);
  useEffect(()=>{
    async function refreshAll(){
      const atual=wlRef.current||[];
      if(!atual.length) return;
      const updated=await Promise.all(atual.map(async w=>{
        const real=await fetchPrecoReal(w.ticker,profileId,true);
        if(!real) return w;
        return{...w,preco:real.preco_atual,variacao_dia:real.variacao_dia,variacao_dia_abs:real.variacao_dia_abs,pl:real.pl??w.pl,dy:real.dy??w.dy,roe:real.roe??w.roe};
      }));
      setWatchlist(updated);
      setWlUpd(new Date());
    }
    refreshAll();
    wlRefreshRef.current=setInterval(refreshAll,30000);
    return()=>clearInterval(wlRefreshRef.current);
  },[profileId,watchlist.length]);

  // Scroll automático do chat
  useEffect(()=>{if(chatRef.current)chatRef.current.scrollTop=chatRef.current.scrollHeight;},[chatMsgs]);

  async function comparaIndice(){
    setIndiceLoading(true);
    try{
      const symbol=isBR?"^BVSP":"^AXJO";
      const r=await fetch(`${WORKER}/indice?symbol=${encodeURIComponent(symbol)}`);
      const d=await r.json();
      const varIndice=d?.variacao_12m;
      const totInvestido=investimentos.reduce((a,b)=>a+(isRFAtivo(b)?valorAplicado(b):posicaoRV(b).custo),0);
      const totAtual=investimentos.reduce((a,b)=>a+valorMercado(b),0);
      const rentCarteira=totInvestido>0?((totAtual-totInvestido)/totInvestido)*100:0;
      setIndiceData({rentCarteira,varIndice:varIndice!=null?varIndice:null,nomeIndice:nomeIndice(profileId)});
    }catch(e){
      setIndiceData({erro:true,nomeIndice:nomeIndice(profileId)});
    }
    setIndiceLoading(false);
  }

  const alertas=data.alertas||[];
  function alertaDoTicker(ticker){return alertas.find(a=>a.ticker===ticker);}
  function alertaAtingido(ticker,precoAtual){const a=alertaDoTicker(ticker);if(!a||precoAtual==null)return false;return a.tipo==="acima"?precoAtual>=a.preco:precoAtual<=a.preco;}
  function salvarAlerta(ticker){const p=parseFloat(alertaPreco);if(!p){return;}setData(d=>({...d,alertas:[...(d.alertas||[]).filter(a=>a.ticker!==ticker),{ticker,preco:p,tipo:alertaTipo}]}));setAlertaEdit(null);setAlertaPreco("");}
  function removerAlerta(ticker){setData(d=>({...d,alertas:(d.alertas||[]).filter(a=>a.ticker!==ticker)}));}

  async function addWatch(){
    const t=wInput.trim().toUpperCase();
    if(!t) return;   // Enter no campo vazio criava item com ticker ""
    // Duplicata: o botão "+ Watchlist" das oportunidades já deduplicava, mas
    // este caminho não — e WEGE3 acabou entrando 2x na watchlist BR, com dy/roe
    // diferentes em cada entrada. A checagem vem ANTES do fetch e do askClaude,
    // então duplicata nem gasta requisição.
    // `watchlist` já é do perfil ativo (data.watchlist, e data = allData[profileId]),
    // então PETR4 em br e um mesmo código em us continuam sendo itens distintos.
    if(watchlist.some(w=>(w.ticker||"").toUpperCase()===t)){
      setErro(`${t} já está na sua watchlist.`);
      setWInput("");
      return;
    }
    setErro("");
    setWLoading(true);
    // Busca preço + indicadores fundamentalistas reais do Yahoo (full=true)
    const real=await fetchPrecoReal(t,profileId,true);
    let obj={ticker:t,nome:real?.nome||t,categoria:wCat||"Outros",preco:real?.preco_atual||null,variacao_dia:real?.variacao_dia||null,pl:real?.pl??null,dy:real?.dy??null,roe:real?.roe??null,pvp:real?.pvp??null,currency};
    // Claude só para nome curto e categoria (e indicadores que o Yahoo não tiver)
    try{
      const mercado=nomeMercadoCurto(profileId);
      // ⚠️ A IA responde APENAS nome e categoria — dado qualitativo. NUNCA pedir
      // indicador numérico aqui: o /quote devolve dy e roe nulos para papel BR e
      // para ETF australiano, e o fallback que existia pedia esses números ao
      // askClaude e os gravava no Supabase. Ver CLAUDE.md, regra de segurança 4.
      const txt=await askClaude(`Para o ativo ${t} na bolsa ${mercado}, retorne APENAS JSON: {"nome":"nome curto","categoria":"Banco|Infraestrutura|Fundo Imobiliário|Energia|Tecnologia|Varejo|Saúde|Agronegócio|Mineração|Petróleo|ETF|Exterior|Outros"}`,300);
      const parsed=JSON.parse(txt);
      obj={...obj,
        nome:(obj.nome&&obj.nome!==t)?obj.nome:(parsed.nome||t),
        categoria:wCat||parsed.categoria||"Outros"};
        // pl/dy/roe ficam SÓ com o que veio de fonte real (obj.*). Sem fallback
        // de IA: campo vazio é honesto, número inventado não.
    }catch{}
    setWatchlist(p=>[...p,obj]);
    setWInput("");setWLoading(false);
  }

  function addToComp(ticker){if(!compList.includes(ticker))setCompList(p=>[...p,ticker]);}


  // ── fetchNews com Google News RSS real ─────────────────────────────────────
  async function fetchNews(){
    if(!watchlist.length){setErro("Adicione ativos à watchlist.");return;}
    setNewsLoading(true);setErro("");
    const tickers=[...new Set([...watchlist.map(w=>w.ticker),...investimentos.map(i=>i.ticker).filter(Boolean)])];
    try{
      const map={};
      for(const ticker of tickers){
        const r=await fetch(`${WORKER}/news?ticker=${encodeURIComponent(ticker)}&market=${profileId}`);
        const d=await r.json();
        if(!d.items||d.items.length===0){map[ticker]=[];continue;}
        const lista=d.items.map((it,i)=>`${i+1}. "${it.title}" (${new Date(it.pubDate).toLocaleDateString("pt-BR")})`).join("\n");
        try{
          const txt=await askClaude(`Para cada notícia abaixo sobre ${ticker}, classifique tipo e impacto e escreva um resumo curto em português (1-2 frases). Notícias:\n${lista}\nRetorne APENAS JSON array: [{"tipo":"resultado|dividendo|fato_relevante|noticia|macro","impacto":"positivo|negativo|neutro","resumo":"..."}]`,600);
          const s=txt.indexOf("["),e=txt.lastIndexOf("]");
          const class_=JSON.parse(txt.slice(s,e+1));
          map[ticker]=d.items.map((it,i)=>({titulo:it.title,data:it.pubDate?new Date(it.pubDate).toISOString().slice(0,10):"",link:it.link,fonte:it.source,tipo:class_[i]?.tipo||"noticia",impacto:class_[i]?.impacto||"neutro",resumo:class_[i]?.resumo||""}));
        }catch{
          map[ticker]=d.items.map(it=>({titulo:it.title,data:it.pubDate?new Date(it.pubDate).toISOString().slice(0,10):"",link:it.link,fonte:it.source,tipo:"noticia",impacto:"neutro",resumo:""}));
        }
      }
      setNews(map);
    }catch(e){setErro("Erro ao buscar notícias: "+e.message);}
    setNewsLoading(false);
  }

  // ── NOVO: Análise de impacto das notícias no preço ─────────────────────────
  async function analisarImpactoNoticias(ticker, noticias){
    if(!noticias||noticias.length===0) return;
    setNewsImpactLoading(true);
    try{
      const precoReal=await fetchPrecoReal(ticker,profileId);
      const preco=precoReal?.preco_atual||"desconhecido";
      const resumoNoticias=noticias.map((n,i)=>`${i+1}. [${n.tipo}] ${n.titulo} — ${n.data}`).join("\n");
      const txt=await askClaude(
        `Analista sênior de mercado. Ativo: ${ticker}. Preço atual: ${currency} ${preco}.\n\nNotícias recentes:\n${resumoNoticias}\n\nRetorne APENAS JSON: {"tendencia":"alta|baixa|lateral","confianca":"alta|media|baixa","preco_alvo_curto":number_or_null,"preco_alvo_medio":number_or_null,"resumo_impacto":"3 frases sobre impacto consolidado das notícias no preço","acao_recomendada":"Comprar|Manter|Vender|Aguardar","principais_riscos":["r1","r2"],"principais_catalisadores":["c1","c2"]}`,
        800
      );
      const s=txt.indexOf("{"),e=txt.lastIndexOf("}");
      const impact=JSON.parse(txt.slice(s,e+1));
      setNewsImpact(prev=>({...prev,[ticker]:impact}));
    }catch(err){console.error(err);}
    setNewsImpactLoading(false);
  }

  // ── NOVO: Chat com analista IA ─────────────────────────────────────────────
  async function enviarChat(){
    if(!chatInput.trim()||chatLoading) return;
    const userMsg={role:"user",content:chatInput.trim()};
    const novaMsgs=[...chatMsgs,userMsg];
    setChatMsgs(novaMsgs);setChatInput("");setChatLoading(true);
    try{
      const mercado=nomeMercadoCurto(profileId);
      const carteira=investimentos.length>0?`\nCarteira do usuário: ${investimentos.map(i=>`${i.ticker||i.tipo}:${currency}${valorMercado(i)}`).join(", ")}`:"";
      const watchStr=watchlist.length>0?`\nWatchlist: ${watchlist.map(w=>`${w.ticker}@${currency}${w.preco||"?"}`).join(", ")}`:"";
      const systemPrompt=`Você é um analista financeiro especialista na bolsa ${mercado}. Responda em português de forma clara, objetiva e com dados quando possível.${carteira}${watchStr}`;
      const msgs=novaMsgs.slice(-10).map(m=>({role:m.role,content:m.content}));
      const res=await fetch(WORKER,{method:"POST",headers:{"Content-Type":"application/json",...authHdr()},body:JSON.stringify({model:"claude-sonnet-4-6",max_tokens:1500,system:systemPrompt,messages:msgs})});
      const d=await res.json();
      const resposta=d.content?.filter(b=>b.type==="text").map(b=>b.text).join("")||"Erro ao obter resposta.";
      setChatMsgs(prev=>[...prev,{role:"assistant",content:resposta}]);
    }catch{setChatMsgs(prev=>[...prev,{role:"assistant",content:"Erro ao conectar com o analista. Tente novamente."}]);}
    setChatLoading(false);
  }

  // ── NOVO: Sugestões com Extended Thinking (Adaptive) ──────────────────────
  async function buscarSugestoesThinking(){
    setSugestLoading(true);setErro("");setThinkingLog("");setShowThinking(false);
    const mercado=nomeMercadoCurto(profileId);
    try{
      // Busca preços reais da watchlist para contexto
      // DY fora daqui de propósito: para BR e ETF AU ele vinha da própria IA, e
      // reinjetá-lo num prompt é alucinação virando entrada de outra alucinação.
      // P/L fica porque vem da brapi/Yahoo, é dado real.
      const precoCtx=watchlist.length>0?`\nAtivos em acompanhamento: ${watchlist.map(w=>`${w.ticker}@${currency}${w.preco||"?"} (P/L:${w.pl||"?"})`).join(", ")}`:"";
      const carteiraCtx=investimentos.length>0?`\nCarteira atual: ${investimentos.map(i=>`${i.ticker||i.tipo}:${currency}${valorMercado(i)}`).join(", ")}`:"";

      const res=await fetch(WORKER,{method:"POST",headers:{"Content-Type":"application/json",...authHdr()},body:JSON.stringify({
        model:"claude-sonnet-4-6",
        max_tokens:5000,
        thinking:{type:"adaptive"},
        messages:[{role:"user",content:`Você é um analista fundamentalista sênior. Analise profundamente o mercado ${mercado} e identifique as 5 melhores oportunidades de compra considerando: P/L justo, DY atrativo, ROE elevado, crescimento de lucros, saúde financeira e momento de mercado.${precoCtx}${carteiraCtx}\n\nRetorne APENAS JSON sem markdown: {"mercado":"${({br:"Brasil",us:"EUA",au:"Austrália"}[profileId]||"Austrália")}","metodologia":"breve descrição da análise","acoes":[{"ticker":"str","nome":"str","setor":"str","preco":number,"pl":number,"pvp":number,"dy":number,"roe":number,"cagr_lucro":number,"score":0-10,"recomendacao":"Compra Forte|Compra|Neutro","justificativa":"3-4 frases detalhadas sobre tese de investimento","riscos":"2 riscos principais","potencial_upside":"XX%","horizonte":"Curto|Médio|Longo prazo"}]}`}]
      })});
      const d=await res.json();
      if(d.error) throw new Error(d.error.message||"Erro na API");

      // Extrai thinking se disponível
      const thinkingBlock=d.content?.find(b=>b.type==="thinking");
      if(thinkingBlock?.thinking){setThinkingLog(thinkingBlock.thinking);}

      const textBlock=d.content?.find(b=>b.type==="text");
      if(!textBlock||!textBlock.text) throw new Error("A IA não retornou resposta. Tente novamente ou desligue o Thinking.");
      const txt=textBlock.text.replace(/```json|```/g,"").trim();
      const s=txt.indexOf("{"),e=txt.lastIndexOf("}");
      if(s===-1||e===-1) throw new Error("Resposta em formato inesperado. Tente novamente.");
      let result;
      try{result=JSON.parse(txt.slice(s,e+1));}
      catch{throw new Error("A análise veio incompleta. Tente novamente ou desligue o Thinking.");}

      // Enriquece com preços reais
      if(result.acoes){
        for(const acao of result.acoes){
          const real=await fetchPrecoReal(acao.ticker,profileId);
          if(real?.preco_atual){acao.preco=real.preco_atual;acao.variacao_dia=real.variacao_dia||null;}
        }
      }
      setSugestoes(result);
    }catch(e){setErro("Erro ao analisar mercado: "+(e.message||"erro desconhecido")+(/524|timeout/i.test(e.message||"")?" (a análise demorou demais — tente desligar o Thinking)":""));}
    setSugestLoading(false);
  }

  // Sugestões sem thinking (modo rápido)
  async function buscarSugestoes(){
    if(thinkingMode){buscarSugestoesThinking();return;}
    setSugestLoading(true);setErro("");
    const mercado=nomeMercadoCurto(profileId);
    try{
      const txt=await askClaude(`Analista fundamentalista. Melhores 5 oportunidades de compra na bolsa ${mercado} hoje. Critérios: P/L baixo, DY alto, ROE alto, crescimento, saúde financeira. JSON: {"mercado":"${({br:"Brasil",us:"EUA",au:"Austrália"}[profileId]||"Austrália")}","acoes":[{"ticker":"str","nome":"str","setor":"str","preco":number,"pl":number,"pvp":number,"dy":number,"roe":number,"cagr_lucro":number,"score":0-10,"recomendacao":"Compra Forte|Compra|Neutro","justificativa":"3-4 frases","riscos":"2 riscos principais","potencial_upside":"XX%","horizonte":"Curto|Médio|Longo prazo"}]}`,1500);
      const s=txt.indexOf("{"),e=txt.lastIndexOf("}");
      if(s===-1) throw new Error();
      const result=JSON.parse(txt.slice(s,e+1));
      // Enriquece com preços reais
      if(result.acoes){
        for(const acao of result.acoes){
          const real=await fetchPrecoReal(acao.ticker,profileId);
          if(real?.preco_atual){acao.preco=real.preco_atual;acao.variacao_dia=real.variacao_dia||null;}
        }
      }
      setSugestoes(result);
    }catch{setErro("Erro ao buscar sugestões.");}
    setSugestLoading(false);
  }

  // ── NOVO: Relatório detalhado por ação ─────────────────────────────────────
  async function gerarRelatorio(ticker){
    setRelatorioTicker(ticker);setRelatorioLoading(true);setRelatorio(null);
    const mercado=nomeMercadoCurto(profileId);
    try{
      const real=await fetchPrecoReal(ticker,profileId);
      const preco=real?.preco_atual?`${currency} ${real.preco_atual}`:"preço não disponível";
      const variacao=real?.variacao_dia!=null?`(${real.variacao_dia>=0?"+":""}${real.variacao_dia.toFixed(2)}% hoje)`:"";

      // Busca notícias reais
      let noticiasCtx="";
      try{
        const rn=await fetch(`${WORKER}/news?ticker=${encodeURIComponent(ticker)}&market=${profileId}`);
        const dn=await rn.json();
        if(dn.items?.length>0) noticiasCtx=`\nNotícias recentes: ${dn.items.slice(0,3).map(n=>n.title).join(" | ")}`;
      }catch{}

      const res=await fetch(WORKER,{method:"POST",headers:{"Content-Type":"application/json",...authHdr()},body:JSON.stringify({
        model:"claude-sonnet-4-6",
        max_tokens:4000,
        messages:[{role:"user",content:`Gere um relatório completo de análise fundamentalista para ${ticker} na bolsa ${mercado}. Preço atual: ${preco} ${variacao}.${noticiasCtx}\n\nRetorne APENAS JSON válido e completo, sem markdown e sem texto antes ou depois: {"ticker":"${ticker}","nome":"nome completo","setor":"setor","subsetor":"subsetor","preco_atual":"${preco}","variacao_dia":"${variacao}","resumo_empresa":"3 frases sobre o negócio","tese_investimento":"4-5 frases detalhadas","indicadores":{"pl":number_or_null,"pvp":number_or_null,"dy":number_or_null,"roe":number_or_null,"roic":number_or_null,"margem_liquida":number_or_null,"divida_ebitda":number_or_null,"cagr_lucro_5a":number_or_null},"pontos_fortes":["p1","p2","p3"],"pontos_fracos":["f1","f2","f3"],"riscos":["r1","r2","r3"],"catalisadores":["c1","c2","c3"],"valuation":"justo|descontado|sobrevalorizado","score_geral":0-10,"recomendacao":"Compra Forte|Compra|Neutro|Vender","preco_alvo_12m":number_or_null,"upside_potencial":"XX%","horizonte_recomendado":"Curto|Médio|Longo prazo","conclusao":"3 frases de conclusão"}`}]
      })});
      const d=await res.json();
      if(d.error) throw new Error(d.error.message||"Erro na API");
      const textBlock=d.content?.find(b=>b.type==="text");
      if(!textBlock||!textBlock.text) throw new Error("A IA não retornou o relatório. Tente novamente.");
      const txt=textBlock.text.replace(/```json|```/g,"").trim();
      const s=txt.indexOf("{"),e=txt.lastIndexOf("}");
      if(s===-1||e===-1) throw new Error("Resposta em formato inesperado. Tente novamente.");
      let parsed;
      try{parsed=JSON.parse(txt.slice(s,e+1));}
      catch{throw new Error("O relatório veio incompleto. Tente novamente.");}
      setRelatorio(parsed);
    }catch(e){setErro("Erro ao gerar relatório: "+(e.message||"erro desconhecido"));}
    setRelatorioLoading(false);
  }

  // ── NOVO: Análise de carteira pessoal vs sugestões ────────────────────────
  async function analisarCarteira(){
    if(!investimentos.length){setErro("Adicione investimentos primeiro.");return;}
    setCarteiraLoading(true);setErro("");
    const mercado=nomeMercadoCurto(profileId);
    try{
      // Busca preços atuais de todos os investimentos
      const invComPrecos=await Promise.all(investimentos.map(async inv=>{
        if(!inv.ticker) return inv;
        const real=await fetchPrecoReal(inv.ticker,profileId);
        return{...inv,preco_atual:real?.preco_atual||inv.preco_atual||null,variacao_dia:real?.variacao_dia||null};
      }));

      const carteiraDetalhada=invComPrecos.map(i=>`${i.ticker||i.tipo}: investido ${currency}${valorAplicado(i)}, atual ${currency}${valorMercado(i)}, preço ${i.preco_atual||"?"}`).join("\n");

      const res=await fetch(WORKER,{method:"POST",headers:{"Content-Type":"application/json",...authHdr()},body:JSON.stringify({
        model:"claude-sonnet-4-6",
        max_tokens:4000,
        messages:[{role:"user",content:`Você é um gestor de portfólio sênior. Analise a carteira de investimentos abaixo na bolsa ${mercado} e forneça recomendações precisas.\n\nCarteira atual:\n${carteiraDetalhada}\n\nRetorne APENAS JSON válido e completo, sem markdown e sem texto antes ou depois: {"resumo_carteira":"3 frases sobre estado atual","score_carteira":0-10,"diversificacao":"boa|regular|fraca","concentracao_risco":"baixo|medio|alto","retorno_estimado_12m":"XX%","recomendacoes":[{"ativo":"ticker ou tipo","acao":"Manter|Aumentar|Reduzir|Vender|Diversificar","prioridade":"alta|media|baixa","justificativa":"2 frases","percentual_sugerido":"XX% da carteira"}],"ativos_adicionar":[{"ticker":"str","justificativa":"por que faz sentido com sua carteira atual","complementaridade":"como complementa o portfólio"}],"ativos_remover":[{"ticker":"str","motivo":"str"}],"alocacao_ideal":[{"classe":"Ações|FII|ETF|Renda Fixa|Cripto|Outros","pct_atual":0,"pct_ideal":0}],"conclusao":"3 frases finais com plano de ação"}`}]
      })});
      const d=await res.json();
      if(d.error) throw new Error(d.error.message||"Erro na API");
      const textBlock=d.content?.find(b=>b.type==="text");
      if(!textBlock||!textBlock.text) throw new Error("A IA não retornou análise (resposta vazia). Tente novamente.");
      const txt=textBlock.text.replace(/```json|```/g,"").trim();
      const s=txt.indexOf("{"),e=txt.lastIndexOf("}");
      if(s===-1||e===-1) throw new Error("Resposta em formato inesperado. Tente novamente.");
      let parsed;
      try{parsed=JSON.parse(txt.slice(s,e+1));}
      catch{throw new Error("A análise veio incompleta. Tente novamente (o resultado pode ter sido cortado).");}
      setCarteiraAnalise(parsed);
    }catch(e){setErro("Erro ao analisar carteira: "+(e.message||"erro desconhecido. Tente novamente."));}
    setCarteiraLoading(false);
  }

  async function compararAtivos(){
    if(compList.length<2){setErro("Adicione pelo menos 2 ativos.");return;}
    setCompLoading(true);setErro("");
    const mercado=nomeMercadoCurto(profileId);
    const moeda=isBR?"BRL":"AUD";
    try{
      const precos={};
      await Promise.all(compList.map(async t=>{
        const real=await fetchPrecoReal(t,profileId);
        if(real?.preco_atual) precos[t]=real;
      }));
      const txt=await askClaude(`Analista financeiro. Bolsa ${mercado} em ${moeda}. Retorne APENAS JSON array com indicadores fundamentais (NÃO preço) para [${compList.join(",")}]: [{"ticker":"","nome":"","pl":number_or_null,"pvp":number_or_null,"dy":number_or_null,"roe":number_or_null,"divida_ebitda":number_or_null,"cagr_lucro":number_or_null,"margem_liquida":number_or_null}]`,1200);
      const s=txt.indexOf("["),e=txt.lastIndexOf("]");if(s===-1)throw new Error();
      const arr=JSON.parse(txt.slice(s,e+1));
      const final=arr.map(a=>({...a,preco:precos[a.ticker]?.preco_atual||precos[a.ticker?.replace(".AX","")]?.preco_atual||a.preco||null,variacao_dia:precos[a.ticker]?.variacao_dia||null}));
      setCompData(final);
    }catch{setErro("Erro ao comparar.");}
    setCompLoading(false);
  }

  async function sugerirAloc(){
    if(!investimentos.length){setErro("Adicione investimentos.");return;}
    setAlocLoading(true);setErro("");
    try{const txt=await askClaude(`Consultor financeiro. Carteira: ${investimentos.map(i=>`${i.tipo}:${valorAplicado(i)}`).join(",")}. JSON: {"analise":"2 frases","sugestao":[{"tipo":"str","pct_atual":0,"pct_ideal":0,"acao":"str"}]}`,800);const s=txt.indexOf("{"),e=txt.lastIndexOf("}");if(s===-1)throw new Error();setAlocRes(JSON.parse(txt.slice(s,e+1)));}
    catch(e){setErro("Erro: "+e.message);}setAlocLoading(false);
  }

  async function avaliarRisco(){
    if(!investimentos.length){setErro("Adicione investimentos.");return;}
    setRiscoLoading(true);setErro("");
    try{const txt=await askClaude(`Analista de risco. Carteira: ${investimentos.map(i=>`${i.tipo}:${valorAplicado(i)}`).join(",")}. JSON: {"perfil":"Conservador|Moderado|Arrojado","nota":0,"descricao":"2 frases","riscos":["r1","r2","r3"]}`,600);const s=txt.indexOf("{"),e=txt.lastIndexOf("}");if(s===-1)throw new Error();setNotaRisco(JSON.parse(txt.slice(s,e+1)));}
    catch{setErro("Erro ao avaliar risco.");}setRiscoLoading(false);
  }

  function calcRent(){
    if(calcForm.tipo==="acao"){const pc=parseFloat(calcForm.pc),pa=parseFloat(calcForm.pa),qt=parseFloat(calcForm.qt);if(!pc||!pa||!qt)return;const lucro=(pa-pc)*qt;const imposto=isBR?calcImpostoBR(lucro,parseInt(calcForm.meses)||12):calcImpostoAU(lucro,parseInt(calcForm.meses)||12);setCalcRes({investido:pc*qt,atual:pa*qt,lucro,lucroLiq:lucro-imposto,imposto,pct:((pa-pc)/pc)*100});}
    else{const vi=parseFloat(calcForm.pc),m=parseInt(calcForm.meses)||12;if(!vi)return;const fakeInv={indice:calcForm.indice,taxaRF:calcForm.taxa,pctIndice:"100",rfTipo:"mais",valorInvestido:vi,valor:vi,data:new Date(Date.now()-m*30*24*60*60*1000).toISOString().slice(0,10)};const va=calcValorAtualRF(fakeInv);const lucro=va-vi;const imposto=isBR?calcImpostoBR(lucro,m):calcImpostoAU(lucro,m);setCalcRes({investido:vi,atual:va,lucro,lucroLiq:lucro-imposto,imposto,pct:((va-vi)/vi)*100,taxa:calcRFAnual(fakeInv).toFixed(2)});}
  }

  function simJuros(){
    const ini=parseFloat(simForm.ini)||0,ap=parseFloat(simForm.ap)||0,meses=parseInt(simForm.meses)||0;if(!meses)return;
    const tm=taxaMensalSim(simForm.tipo,simForm.taxa,simForm.indice,simForm.pctInd); // testado em calc.mjs
    const {saldo,pts,rendimento}=simularJuros(ini,ap,meses,tm);                       // testado em calc.mjs
    const imposto=isBR?calcImpostoBR(rendimento,meses):calcImpostoAU(rendimento,meses);
    const aliquota=isBR?(meses<=6?"22.5%":meses<=12?"20%":meses<=24?"17.5%":"15%"):(meses>=12?"50% desc.×32.5%":"32.5%");
    setSimRes({saldo:Math.round(saldo),saldoLiq:Math.round(saldo-imposto),aportado:Math.round(ini+ap*meses),juros:Math.round(rendimento),imposto:Math.round(imposto),pts,aliquota});
  }

  const wlFilt=wFiltro==="Todas"?watchlist:watchlist.filter(w=>(w.categoria||"Outros")===wFiltro);
  const cats=["Todas",...new Set(watchlist.map(w=>w.categoria||"Outros"))];
  function isBest(key,val,arr){if(val==null)return false;const vals=arr.map(a=>a[key]).filter(v=>v!=null);if(vals.length<2)return false;const ind=IND_COMP.find(i=>i.key===key);return ind?.higher?val===Math.max(...vals):val===Math.min(...vals);}
  const tipoIcons={resultado:"📊",dividendo:"💰",fato_relevante:"📢",noticia:"📰"};
  const tipoLine={resultado:D.blue,dividendo:D.green,fato_relevante:D.gold,noticia:D.text3};
  const screenerSymbol=screenerSearch.trim().toUpperCase()||null;

  const recScore=carteirAnalise?.score_carteira||0;
  const recCor=recScore>=7?D.green:recScore>=5?D.gold:D.red;

  return <div style={{display:"flex",flexDirection:"column",gap:"1.25rem"}}>
    {chartTicker&&<ChartModal ticker={chartTicker} currency={currency} market={market} dyAlvo={dyAlvo} userId={userId} onClose={()=>setChartTicker(null)}/>}
    {erro&&<div style={{background:D.red+"22",border:`1px solid ${D.red}44`,borderRadius:10,padding:"10px 14px",fontSize:12,color:D.red,display:"flex",justifyContent:"space-between"}}>{erro}<button onClick={()=>setErro("")} style={{border:"none",background:"none",cursor:"pointer",color:D.red}}>✕</button></div>}

    {/* ── NOVO: Chat com Analista IA ───────────────────────────────────────── */}
    <Card style={{border:`1px solid ${D.blue}33`}}>
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:10}}>
        <div>
          <p style={{fontSize:14,fontWeight:700,color:D.text}}>🤖 Analista IA</p>
          <p style={{fontSize:11,color:D.text3}}>Pergunte sobre ações, estratégias e mercado</p>
        </div>
        <Badge color={D.blue}>claude-sonnet-4-6</Badge>
      </div>
      <div ref={chatRef} style={{height:220,overflowY:"auto",display:"flex",flexDirection:"column",gap:8,marginBottom:10,padding:"8px",background:D.bg3,borderRadius:10}}>
        {chatMsgs.map((m,i)=><div key={i} style={{display:"flex",justifyContent:m.role==="user"?"flex-end":"flex-start"}}>
          <div style={{maxWidth:"85%",padding:"8px 12px",borderRadius:m.role==="user"?"12px 12px 4px 12px":"12px 12px 12px 4px",background:m.role==="user"?D.blue:D.card2,fontSize:12,color:D.text,lineHeight:1.6,whiteSpace:"pre-wrap"}}>
            {m.role==="assistant"&&<span style={{fontSize:10,color:D.blue,display:"block",marginBottom:4}}>🤖 Analista IA</span>}
            {m.content}
          </div>
        </div>)}
        {chatLoading&&<div style={{display:"flex",justifyContent:"flex-start"}}>
          <div style={{padding:"8px 12px",borderRadius:"12px 12px 12px 4px",background:D.card2,fontSize:12,color:D.text3}}>⏳ Analisando...</div>
        </div>}
      </div>
      <div style={{display:"flex",gap:8}}>
        <input value={chatInput} onChange={e=>setChatInput(e.target.value)} onKeyDown={e=>e.key==="Enter"&&!e.shiftKey&&enviarChat()} placeholder={`Pergunte sobre ${isBR?"PETR4, VALE3, dividendos...":"BHP, CBA, dividends..."}`} style={{flex:1,fontSize:12}}/>
        <Btn onClick={enviarChat} disabled={chatLoading||!chatInput.trim()} color={D.blue} sm>Enviar</Btn>
        <Btn onClick={()=>setChatMsgs([{role:"assistant",content:`Olá! Sou seu analista financeiro IA. Como posso ajudar?`}])} color={D.text3} outline sm>Limpar</Btn>
      </div>
      <div style={{display:"flex",gap:6,flexWrap:"wrap",marginTop:8}}>
        {[`Quais ${isBR?"ações":"stocks"} pagam mais dividendos?`,"Compare FIIs de logística","Qual o melhor setor agora?","Explique P/L e P/VP"].map((q,i)=><button key={i} onClick={()=>{setChatInput(q);}} style={{fontSize:10,padding:"3px 8px",borderRadius:12,border:`1px solid ${D.border2}`,background:"transparent",color:D.text3,cursor:"pointer"}}>{q}</button>)}
      </div>
    </Card>

    {/* ── Sugestões com Extended Thinking ─────────────────────────────────── */}
    <Card style={{border:`1px solid ${D.gold}33`}}>
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",marginBottom:8,flexWrap:"wrap",gap:8}}>
        <div>
          <p style={{fontSize:14,fontWeight:700,color:D.text}}>🔍 Melhores ações para comprar agora</p>
          <p style={{fontSize:11,color:D.text3}}>Análise fundamentalista com preços reais</p>
        </div>
        <div style={{display:"flex",gap:6,alignItems:"center",flexWrap:"wrap"}}>
          <button onClick={()=>setThinkingMode(t=>!t)} style={{fontSize:11,padding:"4px 10px",borderRadius:16,border:`1px solid ${thinkingMode?D.purple:D.border2}`,background:thinkingMode?D.purple+"22":"transparent",color:thinkingMode?D.purple:D.text3,cursor:"pointer"}}>
            {thinkingMode?"🧠 Thinking ON":"🧠 Thinking OFF"}
          </button>
          <Btn sm color={D.gold} onClick={buscarSugestoes} disabled={sugestLoading}>{sugestLoading?"Analisando...":"Analisar mercado"}</Btn>
        </div>
      </div>

      {thinkingMode&&<div style={{background:D.purple+"11",border:`1px solid ${D.purple}33`,borderRadius:8,padding:"8px 12px",marginBottom:10,fontSize:11,color:D.purple}}>
        🧠 <strong>Extended Thinking ativo</strong> — Claude vai raciocinar profundamente antes de responder. Mais lento, mas mais preciso.
      </div>}

      {!sugestoes&&!sugestLoading&&<p style={{fontSize:12,color:D.text3}}>Análise fundamentalista do mercado {nomePais(profileId)} com preços em tempo real.</p>}

      {sugestoes&&<>
        {sugestoes.metodologia&&<p style={{fontSize:11,color:D.text3,marginBottom:10,padding:"6px 10px",background:D.bg3,borderRadius:6}}>📋 Metodologia: {sugestoes.metodologia}</p>}

        {thinkingLog&&<div style={{marginBottom:10}}>
          <button onClick={()=>setShowThinking(t=>!t)} style={{fontSize:11,padding:"4px 10px",borderRadius:16,border:`1px solid ${D.purple}44`,background:"transparent",color:D.purple,cursor:"pointer"}}>
            {showThinking?"▲ Ocultar":"▼ Ver"} raciocínio do Claude ({Math.round(thinkingLog.length/4)} tokens)
          </button>
          {showThinking&&<div style={{marginTop:8,padding:"10px 14px",background:D.purple+"11",borderRadius:8,fontSize:11,color:D.text3,lineHeight:1.7,maxHeight:200,overflowY:"auto",whiteSpace:"pre-wrap"}}>{thinkingLog}</div>}
        </div>}

        <div style={{display:"flex",flexDirection:"column",gap:12}}>
          {sugestoes.acoes?.length>0&&<SeloIA/>}
          {sugestoes.acoes?.map((a,i)=><div key={i} style={{background:D.bg3,borderRadius:12,padding:"14px 16px",border:`1px solid ${a.recomendacao==="Compra Forte"?D.green+"55":a.recomendacao==="Compra"?D.blue+"44":D.border}`}}>
            <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",marginBottom:8,flexWrap:"wrap",gap:8}}>
              <div style={{display:"flex",gap:8,alignItems:"center",flexWrap:"wrap"}}>
                <span onClick={()=>setChartTicker(a.ticker)} style={{fontSize:16,fontWeight:800,color:D.green,cursor:"pointer"}}>{a.ticker}</span>
                <span style={{fontSize:12,color:D.text2}}>{a.nome}</span>
                <Badge color={D.purple}>{a.setor}</Badge>
                <Badge color={a.recomendacao==="Compra Forte"?D.green:a.recomendacao==="Compra"?D.blue:D.text3}>{a.recomendacao}</Badge>
                {a.horizonte&&<Badge color={D.gold}>{a.horizonte}</Badge>}
              </div>
              <div style={{textAlign:"right",flexShrink:0}}>
                <p style={{margin:0,fontSize:16,fontWeight:700,color:D.text}}>{a.preco?`${currency} ${Number(a.preco).toFixed(2)}`:"—"}</p>
                {a.variacao_dia!=null&&<p style={{margin:0,fontSize:11,fontWeight:600,color:a.variacao_dia>=0?D.green:D.red}}>{a.variacao_dia>=0?"▲":"▼"} {Math.abs(a.variacao_dia).toFixed(2)}% hoje</p>}
                <p style={{margin:0,fontSize:12,color:D.green,fontWeight:600}}>↑ {a.potencial_upside}</p>
              </div>
            </div>

            <div style={{display:"flex",gap:5,flexWrap:"wrap",marginBottom:8}}>
              {a.pl!=null&&<Badge color={D.blue}>P/L {Number(a.pl).toFixed(1)}x</Badge>}
              {a.pvp!=null&&<Badge color={D.blue}>P/VP {Number(a.pvp).toFixed(2)}x</Badge>}
              {a.dy!=null&&<Badge color={D.gold}>DY {Number(a.dy).toFixed(1)}%</Badge>}
              {a.roe!=null&&<Badge color={D.purple}>ROE {Number(a.roe).toFixed(1)}%</Badge>}
              {a.cagr_lucro!=null&&<Badge color={D.green}>CAGR {Number(a.cagr_lucro).toFixed(1)}%</Badge>}
              <div style={{display:"flex",alignItems:"center",gap:3,padding:"2px 8px",borderRadius:20,background:D.gold+"22",border:`1px solid ${D.gold}44`}}>
                {Array.from({length:10},(_,j)=><div key={j} style={{width:6,height:6,borderRadius:1,background:j<a.score?D.gold:D.bg2}}/>)}
                <span style={{fontSize:10,color:D.gold,fontWeight:700,marginLeft:2}}>{a.score}/10</span>
              </div>
            </div>

            <p style={{margin:"0 0 6px",fontSize:12,color:D.text2,lineHeight:1.6}}>{a.justificativa}</p>
            {a.riscos&&<p style={{margin:0,fontSize:11,color:D.red,opacity:0.8}}>⚠️ {a.riscos}</p>}

            <div style={{display:"flex",gap:6,marginTop:10,flexWrap:"wrap"}}>
              <button onClick={()=>addToComp(a.ticker)} style={{border:`1px solid ${D.blue}`,background:"transparent",color:D.blue,borderRadius:6,padding:"3px 10px",fontSize:10,cursor:"pointer"}}>+ Comparar</button>
              <button onClick={()=>setWatchlist(w=>w.find(x=>x.ticker===a.ticker)?w:[...w,{ticker:a.ticker,nome:a.nome,categoria:a.setor,preco:a.preco,variacao_dia:a.variacao_dia,currency}])} style={{border:`1px solid ${D.green}`,background:"transparent",color:D.green,borderRadius:6,padding:"3px 10px",fontSize:10,cursor:"pointer"}}>+ Watchlist</button>
              <button onClick={()=>gerarRelatorio(a.ticker)} style={{border:`1px solid ${D.gold}`,background:"transparent",color:D.gold,borderRadius:6,padding:"3px 10px",fontSize:10,cursor:"pointer"}}>📄 Relatório</button>
            </div>
          </div>)}
        </div>
      </>}
    </Card>

    {/* ── NOVO: Relatório Detalhado ─────────────────────────────────────────── */}
    {(relatorio||relatorioLoading)&&<Card style={{border:`1px solid ${D.gold}44`}}>
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:12}}>
        <div>
          <p style={{fontSize:14,fontWeight:700,color:D.text}}>📄 Relatório: {relatorioTicker}</p>
          <p style={{fontSize:11,color:D.text3}}>Análise fundamentalista completa</p>
        </div>
        {relatorio&&<button onClick={()=>setRelatorio(null)} style={{border:"none",background:"none",cursor:"pointer",color:D.text3,fontSize:18}}>✕</button>}
      </div>
      {relatorioLoading&&<div style={{textAlign:"center",padding:"30px 0"}}>
        <p style={{color:D.purple,fontSize:13}}>📄 Gerando relatório de {relatorioTicker}...</p>
        <p style={{color:D.text3,fontSize:11,marginTop:4}}>Buscando preço real e notícias recentes</p>
      </div>}
      {relatorio&&<div style={{display:"flex",flexDirection:"column",gap:12}}>
        <SeloIA/>
        {/* Header */}
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",flexWrap:"wrap",gap:8}}>
          <div>
            <p style={{margin:0,fontSize:18,fontWeight:800,color:D.text}}>{relatorio.ticker} <span style={{fontSize:13,color:D.text3,fontWeight:400}}>— {relatorio.nome}</span></p>
            <p style={{margin:"2px 0",fontSize:12,color:D.text3}}>{relatorio.setor} › {relatorio.subsetor}</p>
            <p style={{margin:0,fontSize:11,color:D.text3,lineHeight:1.6}}>{relatorio.resumo_empresa}</p>
          </div>
          <div style={{textAlign:"right"}}>
            <p style={{margin:0,fontSize:22,fontWeight:800,color:D.text}}>{relatorio.preco_atual}</p>
            <p style={{margin:0,fontSize:12,color:D.text3}}>{relatorio.variacao_dia}</p>
            <Badge color={relatorio.recomendacao==="Compra Forte"?D.green:relatorio.recomendacao==="Compra"?D.blue:relatorio.recomendacao==="Vender"?D.red:D.text3}>{relatorio.recomendacao}</Badge>
          </div>
        </div>

        {/* Indicadores */}
        <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(90px,1fr))",gap:6}}>
          {[["P/L",relatorio.indicadores?.pl,"x"],["P/VP",relatorio.indicadores?.pvp,"x"],["DY",relatorio.indicadores?.dy,"%"],["ROE",relatorio.indicadores?.roe,"%"],["ROIC",relatorio.indicadores?.roic,"%"],["Margem",relatorio.indicadores?.margem_liquida,"%"],["Dív/EBITDA",relatorio.indicadores?.divida_ebitda,"x"],["CAGR 5a",relatorio.indicadores?.cagr_lucro_5a,"%"]].map(([l,v,u])=>v!=null&&<div key={l} style={{background:D.bg3,borderRadius:8,padding:"8px 10px",textAlign:"center"}}>
            <p style={{margin:0,fontSize:9,color:D.text3,textTransform:"uppercase"}}>{l}</p>
            <p style={{margin:"2px 0 0",fontSize:14,fontWeight:700,color:D.blue}}>{Number(v).toFixed(2)}{u}</p>
          </div>)}
        </div>

        {/* Score + Alvo */}
        <div style={{display:"flex",gap:10,flexWrap:"wrap"}}>
          <div style={{flex:1,minWidth:120,background:D.bg3,borderRadius:10,padding:"10px 14px"}}>
            <p style={{margin:0,fontSize:11,color:D.text3}}>Score Geral</p>
            <div style={{display:"flex",alignItems:"center",gap:8,marginTop:4}}>
              {Array.from({length:10},(_,j)=><div key={j} style={{width:10,height:10,borderRadius:2,background:j<relatorio.score_geral?D.gold:D.bg2}}/>)}
              <span style={{fontSize:16,fontWeight:700,color:D.gold}}>{relatorio.score_geral}/10</span>
            </div>
          </div>
          {relatorio.preco_alvo_12m&&<div style={{flex:1,minWidth:120,background:D.bg3,borderRadius:10,padding:"10px 14px"}}>
            <p style={{margin:0,fontSize:11,color:D.text3}}>Preço alvo 12m</p>
            <p style={{margin:"4px 0 0",fontSize:18,fontWeight:700,color:D.green}}>{currency} {Number(relatorio.preco_alvo_12m).toFixed(2)}</p>
            <p style={{margin:0,fontSize:11,color:D.green}}>↑ {relatorio.upside_potencial} · {relatorio.horizonte_recomendado}</p>
          </div>}
          <div style={{flex:1,minWidth:120,background:D.bg3,borderRadius:10,padding:"10px 14px"}}>
            <p style={{margin:0,fontSize:11,color:D.text3}}>Valuation</p>
            <p style={{margin:"4px 0 0",fontSize:14,fontWeight:700,color:relatorio.valuation==="descontado"?D.green:relatorio.valuation==="sobrevalorizado"?D.red:D.gold,textTransform:"capitalize"}}>{relatorio.valuation}</p>
          </div>
        </div>

        {/* Tese */}
        <div style={{background:D.bg3,borderRadius:10,padding:"12px 14px"}}>
          <p style={{margin:"0 0 6px",fontSize:12,fontWeight:700,color:D.text}}>📈 Tese de Investimento</p>
          <p style={{margin:0,fontSize:12,color:D.text2,lineHeight:1.7}}>{relatorio.tese_investimento}</p>
        </div>

        {/* Pontos fortes/fracos/riscos/catalisadores */}
        <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:10}}>
          <div style={{background:D.green+"11",borderRadius:10,padding:"10px 12px",border:`1px solid ${D.green}33`}}>
            <p style={{margin:"0 0 6px",fontSize:11,fontWeight:700,color:D.green}}>✅ Pontos Fortes</p>
            {relatorio.pontos_fortes?.map((p,i)=><p key={i} style={{margin:"0 0 3px",fontSize:11,color:D.text2}}>• {p}</p>)}
          </div>
          <div style={{background:D.red+"11",borderRadius:10,padding:"10px 12px",border:`1px solid ${D.red}33`}}>
            <p style={{margin:"0 0 6px",fontSize:11,fontWeight:700,color:D.red}}>❌ Pontos Fracos</p>
            {relatorio.pontos_fracos?.map((p,i)=><p key={i} style={{margin:"0 0 3px",fontSize:11,color:D.text2}}>• {p}</p>)}
          </div>
          <div style={{background:D.gold+"11",borderRadius:10,padding:"10px 12px",border:`1px solid ${D.gold}33`}}>
            <p style={{margin:"0 0 6px",fontSize:11,fontWeight:700,color:D.gold}}>⚠️ Riscos</p>
            {relatorio.riscos?.map((p,i)=><p key={i} style={{margin:"0 0 3px",fontSize:11,color:D.text2}}>• {p}</p>)}
          </div>
          <div style={{background:D.blue+"11",borderRadius:10,padding:"10px 12px",border:`1px solid ${D.blue}33`}}>
            <p style={{margin:"0 0 6px",fontSize:11,fontWeight:700,color:D.blue}}>🚀 Catalisadores</p>
            {relatorio.catalisadores?.map((p,i)=><p key={i} style={{margin:"0 0 3px",fontSize:11,color:D.text2}}>• {p}</p>)}
          </div>
        </div>

        {/* Conclusão */}
        <div style={{background:`linear-gradient(135deg,${D.bg3},${D.card2})`,borderRadius:10,padding:"12px 14px",border:`1px solid ${D.border2}`}}>
          <p style={{margin:"0 0 6px",fontSize:12,fontWeight:700,color:D.text}}>🎯 Conclusão</p>
          <p style={{margin:0,fontSize:12,color:D.text2,lineHeight:1.7}}>{relatorio.conclusao}</p>
        </div>
      </div>}
    </Card>}

    {/* ── NOVO: Análise de Carteira Pessoal ────────────────────────────────── */}
    <Card style={{border:`1px solid ${D.purple}33`}}>
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",marginBottom:8,flexWrap:"wrap",gap:8}}>
        <div>
          <p style={{fontSize:14,fontWeight:700,color:D.text}}>💼 Análise da Minha Carteira</p>
          <p style={{fontSize:11,color:D.text3}}>IA analisa seu portfólio e sugere melhorias</p>
        </div>
        <Btn sm color={D.purple} onClick={analisarCarteira} disabled={carteiraLoading}>{carteiraLoading?"Analisando...":"Analisar carteira"}</Btn>
      </div>

      {carteiraLoading&&<div style={{textAlign:"center",padding:"20px 0"}}>
        <p style={{color:D.purple,fontSize:13}}>💼 Analisando seu portfólio...</p>
        <p style={{color:D.text3,fontSize:11,marginTop:4}}>Buscando preços reais e calculando performance</p>
      </div>}

      {!carteirAnalise&&!carteiraLoading&&<p style={{fontSize:12,color:D.text3}}>Análise profunda da sua carteira com recomendações personalizadas, ativos para adicionar/remover e alocação ideal.</p>}

      {carteirAnalise&&<div style={{display:"flex",flexDirection:"column",gap:10}}>
        <SeloIA/>
        {/* Score carteira */}
        <div style={{display:"flex",gap:10,flexWrap:"wrap"}}>
          <div style={{flex:1,minWidth:150,background:D.bg3,borderRadius:10,padding:"12px 14px"}}>
            <p style={{margin:"0 0 4px",fontSize:11,color:D.text3}}>Score da Carteira</p>
            <div style={{display:"flex",alignItems:"center",gap:8}}>
              <p style={{margin:0,fontSize:28,fontWeight:800,color:recCor}}>{carteirAnalise.score_carteira}/10</p>
              <div><p style={{margin:0,fontSize:11,color:recCor,fontWeight:600}}>Diversificação: {carteirAnalise.diversificacao}</p><p style={{margin:0,fontSize:11,color:D.text3}}>Risco: {carteirAnalise.concentracao_risco}</p></div>
            </div>
          </div>
          <div style={{flex:1,minWidth:150,background:D.bg3,borderRadius:10,padding:"12px 14px"}}>
            <p style={{margin:"0 0 4px",fontSize:11,color:D.text3}}>Retorno estimado 12m</p>
            <p style={{margin:0,fontSize:22,fontWeight:700,color:D.green}}>{carteirAnalise.retorno_estimado_12m}</p>
          </div>
        </div>

        <p style={{fontSize:12,color:D.text2,lineHeight:1.6,padding:"8px 12px",background:D.bg3,borderRadius:8}}>{carteirAnalise.resumo_carteira}</p>

        {/* Recomendações por ativo */}
        {carteirAnalise.recomendacoes?.length>0&&<div>
          <p style={{fontSize:12,fontWeight:700,color:D.text,marginBottom:8}}>Recomendações por ativo</p>
          {carteirAnalise.recomendacoes.map((r,i)=>{
            const ac=r.acao;
            const cor=ac==="Aumentar"?D.green:ac==="Vender"||ac==="Reduzir"?D.red:ac==="Diversificar"?D.gold:D.blue;
            return <div key={i} style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",padding:"8px 12px",background:D.bg3,borderRadius:8,marginBottom:6,border:`1px solid ${cor}33`}}>
              <div style={{flex:1}}>
                <div style={{display:"flex",gap:6,alignItems:"center",marginBottom:3}}><span style={{fontSize:13,fontWeight:700,color:D.text}}>{r.ativo}</span><Badge color={cor}>{r.acao}</Badge><Badge color={r.prioridade==="alta"?D.red:r.prioridade==="media"?D.gold:D.text3}>{r.prioridade}</Badge></div>
                <p style={{margin:0,fontSize:11,color:D.text3}}>{r.justificativa}</p>
                {r.percentual_sugerido&&<p style={{margin:"2px 0 0",fontSize:10,color:cor}}>Sugestão: {r.percentual_sugerido}</p>}
              </div>
            </div>;
          })}
        </div>}

        {/* Ativos para adicionar */}
        {carteirAnalise.ativos_adicionar?.length>0&&<div>
          <p style={{fontSize:12,fontWeight:700,color:D.green,marginBottom:6}}>➕ Adicionar à carteira</p>
          {carteirAnalise.ativos_adicionar.map((a,i)=><div key={i} style={{padding:"8px 12px",background:D.green+"11",borderRadius:8,marginBottom:6,border:`1px solid ${D.green}33`}}>
            <p style={{margin:"0 0 2px",fontSize:13,fontWeight:700,color:D.green}}>{a.ticker}</p>
            <p style={{margin:0,fontSize:11,color:D.text3}}>{a.justificativa}</p>
            <p style={{margin:"2px 0 0",fontSize:10,color:D.text3,fontStyle:"italic"}}>{a.complementaridade}</p>
          </div>)}
        </div>}

        {/* Ativos para remover */}
        {carteirAnalise.ativos_remover?.length>0&&<div>
          <p style={{fontSize:12,fontWeight:700,color:D.red,marginBottom:6}}>➖ Considerar remover</p>
          {carteirAnalise.ativos_remover.map((a,i)=><div key={i} style={{padding:"8px 12px",background:D.red+"11",borderRadius:8,marginBottom:6,border:`1px solid ${D.red}33`}}>
            <div style={{display:"flex",justifyContent:"space-between"}}><span style={{fontSize:13,fontWeight:700,color:D.red}}>{a.ticker}</span></div>
            <p style={{margin:"2px 0 0",fontSize:11,color:D.text3}}>{a.motivo}</p>
          </div>)}
        </div>}

        {/* Alocação ideal */}
        {carteirAnalise.alocacao_ideal?.length>0&&<div>
          <p style={{fontSize:12,fontWeight:700,color:D.text,marginBottom:8}}>📊 Alocação ideal</p>
          {carteirAnalise.alocacao_ideal.map((a,i)=><div key={i} style={{marginBottom:8}}>
            <div style={{display:"flex",justifyContent:"space-between",fontSize:12,marginBottom:3}}>
              <span style={{color:D.text2}}>{a.classe}</span>
              <span style={{color:D.text3}}>{a.pct_atual}% → <strong style={{color:D.green}}>{a.pct_ideal}%</strong></span>
            </div>
            <div style={{background:D.bg3,borderRadius:4,height:6,overflow:"hidden",display:"flex"}}>
              <div style={{width:a.pct_atual+"%",background:D.text3,height:6}}/>
              <div style={{width:Math.max(0,a.pct_ideal-a.pct_atual)+"%",background:D.green+"66",height:6}}/>
            </div>
          </div>)}
        </div>}

        <div style={{background:`linear-gradient(135deg,${D.bg3},${D.card2})`,borderRadius:10,padding:"12px 14px",border:`1px solid ${D.border2}`}}>
          <p style={{margin:"0 0 4px",fontSize:12,fontWeight:700,color:D.text}}>🎯 Plano de Ação</p>
          <p style={{margin:0,fontSize:12,color:D.text2,lineHeight:1.7}}>{carteirAnalise.conclusao}</p>
        </div>
      </div>}
    </Card>

    {/* Comparação com índice */}
    <Card>
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",flexWrap:"wrap",gap:8,marginBottom:indiceData?10:0}}>
        <p style={{fontSize:14,fontWeight:700,color:D.text,margin:0}}>📊 Carteira vs {nomeIndice(profileId)}</p>
        <Btn sm color={D.blue} outline onClick={comparaIndice} disabled={indiceLoading}>{indiceLoading?"Buscando...":"Comparar"}</Btn>
      </div>
      {indiceData&&!indiceData.erro&&<div>
        <div style={{display:"flex",gap:10,flexWrap:"wrap"}}>
          <div style={{flex:1,minWidth:130,background:D.bg3,borderRadius:8,padding:"10px 12px"}}>
            <p style={{margin:0,fontSize:10,color:D.text3,textTransform:"uppercase"}}>Minha carteira</p>
            <p style={{margin:"2px 0 0",fontSize:20,fontWeight:800,color:indiceData.rentCarteira>=0?D.green:D.red}}>{indiceData.rentCarteira>=0?"+":""}{indiceData.rentCarteira.toFixed(2)}%</p>
          </div>
          <div style={{flex:1,minWidth:130,background:D.bg3,borderRadius:8,padding:"10px 12px"}}>
            <p style={{margin:0,fontSize:10,color:D.text3,textTransform:"uppercase"}}>{indiceData.nomeIndice} (12m)</p>
            <p style={{margin:"2px 0 0",fontSize:20,fontWeight:800,color:indiceData.varIndice==null?D.text3:indiceData.varIndice>=0?D.green:D.red}}>{indiceData.varIndice==null?"—":`${indiceData.varIndice>=0?"+":""}${indiceData.varIndice.toFixed(2)}%`}</p>
          </div>
        </div>
        {indiceData.varIndice!=null&&<p style={{margin:"8px 0 0",fontSize:12,fontWeight:600,color:indiceData.rentCarteira>=indiceData.varIndice?D.green:D.gold}}>
          {indiceData.rentCarteira>=indiceData.varIndice?`✓ Sua carteira está ${(indiceData.rentCarteira-indiceData.varIndice).toFixed(1)} pontos acima do índice`:`Sua carteira está ${(indiceData.varIndice-indiceData.rentCarteira).toFixed(1)} pontos abaixo do índice`}
        </p>}
        <p style={{margin:"8px 0 0",fontSize:10,color:D.text3,lineHeight:1.5}}>⚠️ Comparação aproximada: rentabilidade total da sua carteira (desde a compra de cada ativo) vs variação do índice nos últimos 12 meses. As janelas de tempo diferem, então use como referência geral, não medida exata.</p>
      </div>}
      {indiceData?.erro&&<p style={{fontSize:12,color:D.red,marginTop:8}}>Não consegui buscar o índice agora. Tente novamente em instantes.</p>}
      {!indiceData&&<p style={{fontSize:12,color:D.text3,marginTop:8}}>Clique em "Comparar" para ver se sua carteira está rendendo mais que o {nomeIndice(profileId)}.</p>}
    </Card>

    {/* ── Triagem de FIIs — só BR, e só descoberta (o usuário não tem posição) ──
        Fica aqui, junto de oportunidades e comparador, porque é ferramenta de
        DESCOBERTA. Não reusa nenhum selo de ação: FII tem regime próprio. */}
    {isBR&&<Card>
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:8,flexWrap:"wrap"}}>
        <p style={{fontSize:14,fontWeight:700,color:D.text,margin:0}}>🏢 Triagem de FIIs</p>
        <Btn sm color={D.blue} onClick={()=>{setFiiAberto(true);buscarFii();}} disabled={fiiLoading}>
          {fiiLoading?"Varrendo…":(fiiRes?"Atualizar":"Varrer a B3")}</Btn>
      </div>
      <p style={{fontSize:11,color:D.text3,margin:"4px 0 0",lineHeight:1.5}}>
        Lê os ~560 FIIs listados e mostra os que passam nos seus critérios. O rendimento é <b>calculado</b> do histórico mês a mês<Ajuda k="dy" mapa={AJUDA_FII}/>, não copiado da fonte.
      </p>
      {fiiErro&&<p style={{fontSize:12,color:D.red,marginTop:8}}>{fiiErro}</p>}

      {fiiAberto&&<div style={{marginTop:12,paddingTop:12,borderTop:`1px solid ${D.border}`}}>
        {/* réguas — mudar aqui exige varrer de novo, porque afeta quem é analisado */}
        <div style={{display:"flex",gap:10,flexWrap:"wrap",alignItems:"center",marginBottom:10}}>
          {[["P/VP até","pvp_max",0.05,"pvp"],["DY tijolo ≥","dy_min_tijolo",0.5,"dy"],["DY papel ≥","dy_min_papel",0.5,"dy"],["Liquidez ≥","liquidez_min",100000,"liquidez"]].map(([rot,k,step,aj])=>
            <label key={k} style={{fontSize:11,color:D.text2,display:"flex",alignItems:"center",gap:5}}>
              {rot}<Ajuda k={aj} mapa={AJUDA_FII}/>
              <input type="number" value={fiiCfg[k]} step={step} min={0}
                onChange={e=>salvarFiiCfg({...fiiCfg,[k]:Math.max(0,+e.target.value||0)})}
                style={{width:k==="liquidez_min"?104:64,padding:"3px 6px",fontSize:11}}/>
            </label>)}
        </div>
        {/* marcadores — aplicados no cliente, então não refazem a varredura */}
        <div style={{display:"flex",gap:6,flexWrap:"wrap",marginBottom:10}}>
          {[["pvp","P/VP"],["dy","Rendimento"],["liquidez","Liquidez"],["consistencia","Consistência"],["vacancia","Vacância"]].map(([id,rot])=>{
            const on=fiiCfg.criterios[id]!==false;
            return <button key={id} onClick={()=>salvarFiiCfg({...fiiCfg,criterios:{...fiiCfg.criterios,[id]:!on}})}
              style={{padding:"3px 10px",borderRadius:16,fontSize:11,cursor:"pointer",fontWeight:600,
                border:`1px solid ${on?D.green:D.border}`,background:on?D.green+"22":"transparent",color:on?D.green:D.text3}}>
              {on?"✓":"○"} {rot}</button>;
          })}
        </div>

        {fiiLoading&&!fiiRes&&<p style={{fontSize:12,color:D.text3}}>⏳ Lendo a lista e buscando o histórico de rendimentos…</p>}
        {fiiRes&&(()=>{
          // reaplica o filtro no cliente com os marcadores do usuário — a rota
          // já trouxe os números, então ligar/desligar não custa requisição
          const todos=[...(fiiRes.aprovados||[]),...(fiiRes.reprovados||[])].map(f=>filtraFii(f,fiiCfg));
          const ok=todos.filter(f=>f.aprovado).sort((a,b)=>(b.dy_pct||0)-(a.dy_pct||0));
          return <>
            <div style={{display:"flex",justifyContent:"space-between",fontSize:11,color:D.text3,marginBottom:8,flexWrap:"wrap",gap:6}}>
              <span><b style={{color:D.text2}}>{ok.length}</b> aprovados de {todos.length} analisados · universo {fiiRes.universo}</span>
              {/* ⚠️ truncamento VISÍVEL: mostrar parte do dado sem avisar é a
                  doença dos .slice que corrigimos em três telas */}
              {fiiRes.truncado&&<button onClick={buscarFii} disabled={fiiLoading} style={{border:"none",background:"none",cursor:"pointer",fontSize:11,color:D.gold,padding:0,textAlign:"right"}}>
                ⚠️ {fiiRes.enriquecidos} de {fiiRes.apos_filtro_tabela} analisados — toque para carregar mais<Ajuda k="truncado" mapa={AJUDA_FII}/></button>}
            </div>
            {ok.length===0&&<p style={{fontSize:12,color:D.text3}}>Nenhum FII passou nos critérios atuais. Afrouxe uma régua ou desligue um marcador.</p>}
            <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(230px,1fr))",gap:8}}>
              {ok.map(f=><div key={f.papel} style={{background:D.bg3,borderRadius:10,padding:"10px 12px",border:`1px solid ${D.border}`}}>
                <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:6}}>
                  <span onClick={()=>setFiiSel(f)} title="Ver análise do fundo" style={{fontSize:13,fontWeight:700,color:D.green,cursor:"pointer",textDecoration:"underline",textDecorationStyle:"dotted",textUnderlineOffset:3}}>{f.papel}</span>
                  {/* tipo DERIVADO, nunca o "Segmento" da fonte */}
                  <Badge color={f.tipo==="tijolo"?D.gold:D.blue}>{f.tipo||"?"}<Ajuda k="tipo" mapa={AJUDA_FII}/></Badge>
                </div>
                <p style={{margin:"6px 0 0",fontSize:11,color:D.text2,lineHeight:1.7}}>
                  P/VP <b style={{color:D.text}}>{f.pvp?.toLocaleString("pt-BR",{minimumFractionDigits:2,maximumFractionDigits:2})}</b>
                  {" · "}DY <b style={{color:D.gold}}>{f.dy_pct!=null?`${f.dy_pct.toLocaleString("pt-BR",{minimumFractionDigits:2,maximumFractionDigits:2})}%`:"sem dado"}</b>
                  {/* vacância SÓ tijolo — para papel o campo some, não vira 0% */}
                  {f.vacancia!=null&&<>{" · "}vacância <b style={{color:f.vacancia<=10?D.text:D.red}}>{f.vacancia.toLocaleString("pt-BR",{minimumFractionDigits:2,maximumFractionDigits:2})}%</b><Ajuda k="vacancia" mapa={AJUDA_FII}/></>}
                </p>
                <p style={{margin:"2px 0 0",fontSize:10.5,color:f.meses_pagos===12?D.text3:D.gold}}>
                  {f.meses_pagos!=null?`${f.meses_pagos}/12 meses distribuídos`:"histórico insuficiente"}<Ajuda k="consistencia" mapa={AJUDA_FII}/>
                  {f.cap_rate!=null&&<> · cap rate {f.cap_rate.toLocaleString("pt-BR",{minimumFractionDigits:1,maximumFractionDigits:1})}%<Ajuda k="cap_rate" mapa={AJUDA_FII}/></>}
                </p>
              </div>)}
            </div>
            <p style={{fontSize:10,color:D.text3,marginTop:10,lineHeight:1.5}}>⚠️ Triagem por dados do Fundamentus, não é recomendação de compra. FII tem réguas próprias — Graham, Bazin e o checklist de ações não se aplicam aqui.</p>
          </>;
        })()}
      </div>}
    </Card>}

    {fiiSel&&<FiiModal fundo={fiiSel} currency={currency} onClose={()=>setFiiSel(null)}/>}

    {/* Watchlist */}
    <Card>
      <p style={{fontSize:14,fontWeight:700,color:D.text,marginBottom:4}}>Carteira de acompanhamento</p>
      {watchlist.length>0&&(()=>{
        const vs=watchlist.map(w=>w.variacao_dia).filter(v=>typeof v==="number");
        const media=vs.length?vs.reduce((a,b)=>a+b,0)/vs.length:null;
        return <p style={{margin:"0 0 8px",fontSize:11,color:D.text3}}>
          {wlUpd?`Atualizado ${wlUpd.toLocaleTimeString("pt-BR")} · auto a cada 30s`:"Atualizando…"}
          {media!=null&&<> · média do dia <b style={{color:media>=0?D.green:D.red}}>{media>=0?"▲":"▼"} {Math.abs(media).toFixed(2)}%</b> <span style={{color:D.text3}}>(peso igual)</span></>}
        </p>;
      })()}
      <div style={{display:"flex",alignItems:"center",gap:6,marginBottom:8,fontSize:11,color:D.text3}}>
        <span>Preço teto: DY alvo de</span>
        <input type="number" value={dyAlvo} onChange={e=>{const v=parseFloat(e.target.value)||6;setDyAlvo(v);lsSet("dy_alvo",v);}} style={{width:54,padding:"3px 6px",fontSize:11}} min="1" max="20" step="0.5"/>
        <span>% (método Bazin — ajuste à sua estratégia)</span>
      </div>
      <div style={{display:"flex",gap:8,marginBottom:8,flexWrap:"wrap"}}>
        <input value={wInput} onChange={e=>setWInput(e.target.value.toUpperCase())} onKeyDown={e=>e.key==="Enter"&&addWatch()} placeholder={isBR?"Ticker (ex: PETR4)...":"Ticker (ex: BHP.AX)..."} style={{flex:1,minWidth:100}}/>
        <select value={wCat} onChange={e=>setWCat(e.target.value)} style={{minWidth:130,flex:1}}><option value="">Categoria (auto)</option>{WL_CATS.filter(c=>c!=="Todas").map(c=><option key={c}>{c}</option>)}</select>
        <Btn onClick={addWatch} disabled={wLoading}>{wLoading?"Buscando...":"+ Add"}</Btn>
      </div>
      {watchlist.length>0&&<div style={{display:"flex",gap:4,flexWrap:"wrap",marginBottom:10}}>{cats.map(c=><button key={c} onClick={()=>setWFiltro(c)} style={{padding:"3px 10px",borderRadius:16,fontSize:11,cursor:"pointer",border:wFiltro===c?`1px solid ${D.green}`:`1px solid ${D.border}`,background:wFiltro===c?D.green+"22":"transparent",color:wFiltro===c?D.green:D.text3}}>{c}{c!=="Todas"?` (${watchlist.filter(w=>(w.categoria||"Outros")===c).length})`:""}</button>)}</div>}
      {wlFilt.length===0&&<p style={{fontSize:13,color:D.text3}}>Nenhum ativo.</p>}
      <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(145px,1fr))",gap:8}}>
        {wlFilt.map(w=><div key={w.ticker} style={{background:D.bg3,borderRadius:10,padding:"10px 12px",border:`1px solid ${D.border}`,position:"relative"}} onMouseEnter={e=>e.currentTarget.style.borderColor=D.green} onMouseLeave={e=>e.currentTarget.style.borderColor=D.border}>
          <button onClick={()=>setWatchlist(p=>p.filter(x=>x.ticker!==w.ticker))} style={{position:"absolute",top:5,right:6,border:"none",background:"none",cursor:"pointer",fontSize:11,color:D.text3}}>✕</button>
          <p onClick={()=>setChartTicker(w.ticker)} style={{margin:"0 0 2px",fontSize:13,fontWeight:700,color:D.green,cursor:"pointer"}}>{w.ticker}</p>
          <p style={{margin:"0 0 3px",fontSize:11,color:D.text3,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{w.nome||"—"}</p>
          {w.categoria&&<div style={{marginBottom:4}}><Badge color={D.blue}>{w.categoria}</Badge></div>}
          <p style={{margin:"2px 0 2px",fontSize:15,fontWeight:700,color:D.text}}>{w.preco!=null?`${currency} ${Number(w.preco).toFixed(2)}`:"—"}</p>
          {w.variacao_dia!=null&&<p style={{margin:"0 0 4px",fontSize:11,fontWeight:600,color:w.variacao_dia>=0?D.green:D.red}}>{w.variacao_dia>=0?"▲":"▼"} {Math.abs(w.variacao_dia).toFixed(2)}%{typeof w.variacao_dia_abs==="number"?` (${w.variacao_dia_abs>=0?"+":"−"}${currency} ${Math.abs(w.variacao_dia_abs).toFixed(2)})`:""} hoje</p>}
          <div style={{display:"flex",gap:3,flexWrap:"wrap"}}>
            {w.pl!=null&&<Badge color={D.blue}>P/L {Number(w.pl).toFixed(1)}</Badge>}
          </div>
          {/* ⚠️ REMOVIDO em 27/07/2026 — não restaurar. Havia aqui um "Preço teto"
              calculado como preco*(dy/dyAlvo): fórmula ERRADA (Bazin usa a média
              de 5 anos, não o provento dos últimos 12 meses) alimentada por um dy
              que, para papel BR, vinha do askClaude — o /quote devolve dy null
              para BR, e o fallback pedia o número à IA. Dava veredito OPOSTO ao
              do raio-X: BBAS3 "✗ acima" (R$19,72) aqui contra "✓ abaixo" (R$51,10)
              lá. O preço-teto correto vive só no raio-X, via precoTetoBazin, que
              tem provento_por_ano de verdade. O card não tem esse dado. */}
          {(()=>{
            const alerta=alertaDoTicker(w.ticker);
            const atingido=alertaAtingido(w.ticker,w.preco);
            if(alertaEdit===w.ticker)return <div style={{marginTop:6,padding:6,background:D.bg2,borderRadius:6}}>
              <div style={{display:"flex",gap:3,marginBottom:4}}>
                <button onClick={()=>setAlertaTipo("acima")} style={{flex:1,fontSize:9,padding:3,borderRadius:4,border:"none",cursor:"pointer",background:alertaTipo==="acima"?D.green:D.bg3,color:alertaTipo==="acima"?"#000":D.text3}}>≥ Acima</button>
                <button onClick={()=>setAlertaTipo("abaixo")} style={{flex:1,fontSize:9,padding:3,borderRadius:4,border:"none",cursor:"pointer",background:alertaTipo==="abaixo"?D.red:D.bg3,color:alertaTipo==="abaixo"?"#fff":D.text3}}>≤ Abaixo</button>
              </div>
              <input type="number" value={alertaPreco} onChange={e=>setAlertaPreco(e.target.value)} onKeyDown={e=>e.key==="Enter"&&salvarAlerta(w.ticker)} placeholder={`Preço (${currency})`} style={{fontSize:11,padding:"4px 6px",marginBottom:4,width:"100%"}} autoFocus/>
              <div style={{display:"flex",gap:3}}>
                <button onClick={()=>salvarAlerta(w.ticker)} style={{flex:1,fontSize:9,padding:3,borderRadius:4,border:"none",cursor:"pointer",background:D.green,color:"#000"}}>Salvar</button>
                <button onClick={()=>{setAlertaEdit(null);setAlertaPreco("");}} style={{flex:1,fontSize:9,padding:3,borderRadius:4,border:`1px solid ${D.border2}`,cursor:"pointer",background:"transparent",color:D.text3}}>Cancelar</button>
              </div>
            </div>;
            if(alerta)return <div style={{marginTop:6,display:"flex",alignItems:"center",gap:4,padding:"3px 6px",background:atingido?D.gold+"22":D.bg2,borderRadius:6,fontSize:10}}>
              <span style={{color:atingido?D.gold:D.text3}}>{atingido?"🔔":"🎯"} {alerta.tipo==="acima"?"≥":"≤"} {currency} {Number(alerta.preco).toFixed(2)}{atingido?" atingido!":""}</span>
              <button onClick={()=>removerAlerta(w.ticker)} style={{marginLeft:"auto",border:"none",background:"none",cursor:"pointer",color:D.red,fontSize:10}}>✕</button>
            </div>;
            return null;
          })()}
          <div style={{display:"flex",gap:4,marginTop:6,flexWrap:"wrap"}}>
            <button onClick={()=>addToComp(w.ticker)} style={{flex:1,border:`1px solid ${D.blue}44`,background:"transparent",color:D.blue,borderRadius:5,padding:"2px 4px",fontSize:9,cursor:"pointer"}}>+ Comp</button>
            <button onClick={()=>gerarRelatorio(w.ticker)} style={{flex:1,border:`1px solid ${D.gold}44`,background:"transparent",color:D.gold,borderRadius:5,padding:"2px 4px",fontSize:9,cursor:"pointer"}}>📄 Rep.</button>
            {!alertaDoTicker(w.ticker)&&alertaEdit!==w.ticker&&<button onClick={()=>{setAlertaEdit(w.ticker);setAlertaPreco(w.preco?String(w.preco):"");setAlertaTipo("acima");}} style={{flex:1,border:`1px solid ${D.purple}44`,background:"transparent",color:D.purple,borderRadius:5,padding:"2px 4px",fontSize:9,cursor:"pointer"}}>🔔 Alerta</button>}
          </div>
        </div>)}
      </div>
    </Card>

    {/* Nota de risco */}
    <Card>
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:8}}>
        <p style={{fontSize:14,fontWeight:700,color:D.text}}>⚖️ Nota de risco</p>
        <Btn sm color={D.purple} onClick={avaliarRisco} disabled={riscoLoading}>{riscoLoading?"Avaliando...":"Avaliar"}</Btn>
      </div>
      {notaRisco?<div>
        <SeloIA/>
        <div style={{display:"flex",alignItems:"center",gap:12,marginBottom:10}}>
          <div style={{width:56,height:56,borderRadius:"50%",display:"flex",alignItems:"center",justifyContent:"center",background:notaRisco.nota>=7?D.green+"22":notaRisco.nota>=4?D.gold+"22":D.red+"22",border:`2px solid ${notaRisco.nota>=7?D.green:notaRisco.nota>=4?D.gold:D.red}`,fontSize:18,fontWeight:700,color:notaRisco.nota>=7?D.green:notaRisco.nota>=4?D.gold:D.red}}>{notaRisco.nota}</div>
          <div><p style={{margin:0,fontSize:15,fontWeight:700,color:D.text}}>{notaRisco.perfil}</p><p style={{margin:"2px 0 0",fontSize:12,color:D.text3}}>{notaRisco.descricao}</p></div>
        </div>
        {notaRisco.riscos?.map((r,i)=><div key={i} style={{fontSize:12,color:D.text3,padding:"4px 10px",background:D.bg3,borderRadius:6,borderLeft:`2px solid ${D.gold}`,marginBottom:4}}>⚠️ {r}</div>)}
      </div>:<p style={{fontSize:12,color:D.text3}}>Clique "Avaliar" para análise de risco da carteira.</p>}
    </Card>

    {/* Comparador */}
    <Card>
      <p style={{fontSize:14,fontWeight:700,color:D.text,marginBottom:8}}>Comparador de ativos</p>
      <div style={{display:"flex",gap:8,marginBottom:8,flexWrap:"wrap"}}>
        <input value={compInput} onChange={e=>setCompInput(e.target.value.toUpperCase())} onKeyDown={e=>{if(e.key==="Enter"){const t=compInput.trim().toUpperCase();if(t&&!compList.includes(t))setCompList(p=>[...p,t]);setCompInput("");}}} placeholder={isBR?"Ticker (ex: ITUB4)...":"Ticker (ex: CBA.AX)..."} style={{flex:1}}/>
        <Btn sm color={D.purple} onClick={()=>{const t=compInput.trim().toUpperCase();if(t&&!compList.includes(t))setCompList(p=>[...p,t]);setCompInput("");}}>+ Add</Btn>
        <Btn sm onClick={compararAtivos} disabled={compLoading||compList.length<2}>{compLoading?"Comparando...":"Comparar"}</Btn>
        {compData.length>0&&<Btn sm color={D.red} outline onClick={()=>{setCompList([]);setCompData([]);}}>Limpar</Btn>}
      </div>
      {compList.length>0&&<div style={{display:"flex",gap:6,flexWrap:"wrap",marginBottom:8}}>{compList.map(t=><span key={t} style={{display:"flex",alignItems:"center",gap:4,background:D.blue+"22",color:D.blue,borderRadius:16,padding:"3px 10px",fontSize:12,fontWeight:600,border:`1px solid ${D.blue}44`}}>{t}<button onClick={()=>{setCompList(p=>p.filter(x=>x!==t));setCompData(p=>p.filter(x=>x.ticker!==t));}} style={{border:"none",background:"none",cursor:"pointer",color:D.blue,padding:0}}>✕</button></span>)}</div>}
      {compData.length>=2&&<SeloIA/>}
      {compData.length>=2&&<div style={{overflowX:"auto"}}>
        <table style={{width:"100%",borderCollapse:"collapse",fontSize:12,minWidth:360}}>
          <thead><tr style={{background:D.bg3}}>
            <th style={{textAlign:"left",padding:"8px",borderBottom:`1px solid ${D.border}`,color:D.text3}}>Indicador</th>
            {compData.map(a=><th key={a.ticker} style={{textAlign:"right",padding:"8px",borderBottom:`1px solid ${D.border}`,color:D.green,fontWeight:700}}><div>{a.ticker}</div><div style={{fontSize:10,color:D.text3,fontWeight:400}}>{a.nome}</div></th>)}
          </tr></thead>
          <tbody>{IND_COMP.map((ind,ri)=><tr key={ind.key} style={{background:ri%2?D.bg3+"88":"transparent"}}>
            <td style={{padding:"7px 8px",color:D.text3}}>{ind.label}</td>
            {compData.map(a=>{const best=isBest(ind.key,a[ind.key],compData);return <td key={a.ticker} style={{padding:"7px 8px",textAlign:"right",fontWeight:best?700:400,color:best?D.green:D.text,background:best?D.green+"11":"transparent"}}>
              {ind.key==="preco"?ind.fmt(a[ind.key],currency):ind.fmt(a[ind.key])}{best?" ✓":""}
            </td>;})}
          </tr>)}</tbody>
        </table>
        <p style={{fontSize:10,color:D.text3,marginTop:4}}>✓ Verde = melhor valor · Moeda: {currency}</p>
      </div>}
    </Card>

    {/* Alertas — notícias reais */}
    <Card>
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:8}}>
        <p style={{fontSize:14,fontWeight:700,color:D.text}}>🔔 Alertas e anúncios</p>
        <Btn sm onClick={fetchNews} disabled={newsLoading}>{newsLoading?"Buscando...":"Atualizar"}</Btn>
      </div>
      {Object.keys(news).length===0&&!newsLoading&&<p style={{fontSize:12,color:D.text3}}>Clique "Atualizar" para buscar notícias reais via Google News.</p>}
      {Object.entries(news).map(([ticker,noticias])=><div key={ticker} style={{marginBottom:14}}>
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:6}}>
          <p style={{fontSize:13,fontWeight:700,color:D.green,margin:0}}>{ticker}</p>
          <Btn sm color={D.blue} outline onClick={()=>analisarImpactoNoticias(ticker,noticias)} disabled={newsImpactLoading}>
            {newsImpactLoading?"Analisando...":"📊 Impacto no preço"}
          </Btn>
        </div>

        {/* Análise de impacto */}
        {newsImpact[ticker]&&<div style={{marginBottom:8,padding:"10px 14px",background:D.bg3,borderRadius:10,border:`1px solid ${newsImpact[ticker].tendencia==="alta"?D.green+"44":newsImpact[ticker].tendencia==="baixa"?D.red+"44":D.border}`}}>
        <SeloIA/>
          <div style={{display:"flex",gap:8,flexWrap:"wrap",marginBottom:6}}>
            <Badge color={newsImpact[ticker].tendencia==="alta"?D.green:newsImpact[ticker].tendencia==="baixa"?D.red:D.text3}>
              {newsImpact[ticker].tendencia==="alta"?"▲ Tendência Alta":newsImpact[ticker].tendencia==="baixa"?"▼ Tendência Baixa":"→ Lateral"}
            </Badge>
            <Badge color={newsImpact[ticker].confianca==="alta"?D.green:newsImpact[ticker].confianca==="media"?D.gold:D.text3}>Confiança {newsImpact[ticker].confianca}</Badge>
            <Badge color={newsImpact[ticker].acao_recomendada==="Comprar"?D.green:newsImpact[ticker].acao_recomendada==="Vender"?D.red:D.gold}>{newsImpact[ticker].acao_recomendada}</Badge>
            {newsImpact[ticker].preco_alvo_curto&&<Badge color={D.blue}>Alvo curto: {currency} {newsImpact[ticker].preco_alvo_curto}</Badge>}
          </div>
          <p style={{margin:"0 0 6px",fontSize:12,color:D.text2,lineHeight:1.6}}>{newsImpact[ticker].resumo_impacto}</p>
          {newsImpact[ticker].principais_catalisadores?.length>0&&<p style={{margin:"0 0 3px",fontSize:11,color:D.green}}>🚀 {newsImpact[ticker].principais_catalisadores.join(" · ")}</p>}
          {newsImpact[ticker].principais_riscos?.length>0&&<p style={{margin:0,fontSize:11,color:D.red}}>⚠️ {newsImpact[ticker].principais_riscos.join(" · ")}</p>}
        </div>}

        {noticias.length===0&&<p style={{fontSize:12,color:D.text3}}>Nenhuma notícia recente encontrada.</p>}
        {noticias.map((n,i)=>{
          const impactoCor=n.impacto==="positivo"?D.green:n.impacto==="negativo"?D.red:D.text3;
          return <div key={i} style={{background:D.bg3,borderRadius:8,padding:"8px 12px",marginBottom:6,borderLeft:`3px solid ${tipoLine[n.tipo]||D.text3}`}}>
            <div style={{display:"flex",gap:6,marginBottom:3,alignItems:"center",flexWrap:"wrap"}}>
              <span>{tipoIcons[n.tipo]||"📰"}</span>
              <a href={n.link} target="_blank" rel="noopener noreferrer" style={{fontSize:12,fontWeight:600,color:D.text,flex:1,textDecoration:"none",minWidth:0}}>{n.titulo}</a>
              <span style={{fontSize:10,background:impactoCor+"22",color:impactoCor,borderRadius:4,padding:"2px 6px",fontWeight:600,border:`1px solid ${impactoCor}44`,flexShrink:0}}>
                {n.impacto==="positivo"?"▲ Positivo":n.impacto==="negativo"?"▼ Negativo":"● Neutro"}
              </span>
              <span style={{fontSize:10,color:D.text3,flexShrink:0}}>{n.data}</span>
            </div>
            {n.resumo&&<p style={{margin:0,fontSize:12,color:D.text2}}>{n.resumo}</p>}
            {n.fonte&&<p style={{margin:"2px 0 0",fontSize:10,color:D.text3}}>Fonte: {n.fonte}</p>}
          </div>;
        })}
      </div>)}
    </Card>

    {/* Indicadores TradingView */}
    <Card>
      <p style={{fontSize:14,fontWeight:700,color:D.text,marginBottom:8}}>Indicadores fundamentalistas</p>
      <div style={{display:"flex",gap:8,marginBottom:8,flexWrap:"wrap"}}>
        <input value={fundInput} onChange={e=>setFundInput(e.target.value.toUpperCase())} onKeyDown={e=>{if(e.key==="Enter"){const t=fundInput.trim().toUpperCase();if(t){setFundSymbol(isBR&&!/\./.test(t)?"BMFBOVESPA:"+t:t);setFundTicker(t);setFundInput("");}}}} placeholder={isBR?"Ticker (ex: PETR4)...":"Ticker (ex: BHP.AX)..."} style={{flex:1}}/>
        <Btn onClick={()=>{const t=fundInput.trim().toUpperCase();if(t){setFundSymbol(isBR&&!/\./.test(t)?"BMFBOVESPA:"+t:t);setFundTicker(t);setFundInput("");}}}>Ver</Btn>
      </div>
      {watchlist.length>0&&<div style={{display:"flex",gap:4,flexWrap:"wrap",marginBottom:8}}>{watchlist.map(w=><button key={w.ticker} onClick={()=>{setFundSymbol(isBR&&!/\./.test(w.ticker)?"BMFBOVESPA:"+w.ticker:w.ticker);setFundTicker(w.ticker);}} style={{padding:"3px 10px",borderRadius:16,fontSize:11,cursor:"pointer",border:fundTicker===w.ticker?`1px solid ${D.green}`:`1px solid ${D.border}`,background:fundTicker===w.ticker?D.green+"22":"transparent",color:fundTicker===w.ticker?D.green:D.text3}}>{w.ticker}</button>)}</div>}
      <TVWidget type="financials" config={{symbol:fundSymbol,displayMode:"regular",width:"100%",height:490,locale:"pt_BR"}}/>
    </Card>

    {/* Screener */}
    <Card>
      <p style={{fontSize:14,fontWeight:700,color:D.text,marginBottom:6}}>Screener de ações</p>
      <div style={{display:"flex",gap:8,marginBottom:10}}>
        <input value={screenerSearch} onChange={e=>setScreenerSearch(e.target.value.toUpperCase())} placeholder={`Buscar ticker (ex: ${isBR?"VALE3":"RIO.AX"})...`} style={{flex:1}}/>
        {screenerSearch&&<Btn sm color={D.text3} outline onClick={()=>setScreenerSearch("")}>Limpar</Btn>}
      </div>
      {screenerSearch?<TVWidget type="financials" config={{symbol:isBR&&!/\./.test(screenerSearch)?"BMFBOVESPA:"+screenerSearch:screenerSearch,displayMode:"regular",width:"100%",height:490,locale:"pt_BR"}}/>:<TVWidget type="screener" config={{width:"100%",height:490,defaultColumn:"overview",defaultScreen:"most_capitalized",market,showToolbar:true,locale:"pt_BR"}}/>}
    </Card>

    {/* Simulador */}
    <Card>
      <p style={{fontSize:14,fontWeight:700,color:D.text,marginBottom:10}}>Simular juros compostos</p>
      <label style={{fontSize:12,color:D.text3,display:"block",marginBottom:8}}>Tipo<select value={simForm.tipo} onChange={e=>setSimForm(f=>({...f,tipo:e.target.value}))} style={{marginTop:4}}><option value="fixo">Taxa fixa mensal</option><option value="pct">% de índice (ex: 102% CDI)</option><option value="mais">Índice + % (ex: IPCA+9%)</option></select></label>
      <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(110px,1fr))",gap:8,marginBottom:10}}>
        <label style={{fontSize:12,color:D.text3}}>Valor inicial<input type="number" value={simForm.ini} onChange={e=>setSimForm(f=>({...f,ini:e.target.value}))} style={{marginTop:4}}/></label>
        <label style={{fontSize:12,color:D.text3}}>Aporte mensal<input type="number" value={simForm.ap} onChange={e=>setSimForm(f=>({...f,ap:e.target.value}))} style={{marginTop:4}}/></label>
        {simForm.tipo!=="fixo"&&<label style={{fontSize:12,color:D.text3}}>Índice<select value={simForm.indice} onChange={e=>setSimForm(f=>({...f,indice:e.target.value}))} style={{marginTop:4}}>{INDICES_RF.filter(i=>i!=="Prefixado").map(i=><option key={i}>{i}</option>)}</select></label>}
        {simForm.tipo==="fixo"&&<label style={{fontSize:12,color:D.text3}}>Taxa mensal %<input type="number" value={simForm.taxa} onChange={e=>setSimForm(f=>({...f,taxa:e.target.value}))} style={{marginTop:4}}/></label>}
        {simForm.tipo==="pct"&&<label style={{fontSize:12,color:D.text3}}>% do índice<input type="number" value={simForm.pctInd} onChange={e=>setSimForm(f=>({...f,pctInd:e.target.value}))} placeholder="Ex: 102" style={{marginTop:4}}/></label>}
        {simForm.tipo==="mais"&&<label style={{fontSize:12,color:D.text3}}>Taxa adicional %<input type="number" value={simForm.taxa} onChange={e=>setSimForm(f=>({...f,taxa:e.target.value}))} placeholder="Ex: 9" style={{marginTop:4}}/></label>}
        <label style={{fontSize:12,color:D.text3}}>Período (meses)<input type="number" value={simForm.meses} onChange={e=>setSimForm(f=>({...f,meses:e.target.value}))} style={{marginTop:4}}/></label>
      </div>
      <Btn onClick={simJuros} color={D.gold}>Simular</Btn>
      {simRes&&<div style={{marginTop:12}}>
        <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(110px,1fr))",gap:8,marginBottom:12}}>
          <MetricCard label="Patrimônio bruto" value={fmtM(simRes.saldo,currency)} color={D.blue}/>
          <MetricCard label="Total aportado" value={fmtM(simRes.aportado,currency)}/>
          <MetricCard label="Juros ganhos" value={fmtM(simRes.juros,currency)} color={D.green}/>
          <MetricCard label="Imposto estimado" value={fmtM(simRes.imposto,currency)} color={D.red} sub={simRes.aliquota}/>
          <MetricCard label="Patrimônio líquido" value={fmtM(simRes.saldoLiq,currency)} color={D.green}/>
        </div>
        {simRes.pts.map((p,i)=><div key={i} style={{display:"flex",alignItems:"center",gap:8,fontSize:12,marginBottom:4}}>
          <span style={{minWidth:55,color:D.text3}}>Mês {p.mes}</span>
          <div style={{flex:1,background:D.bg3,borderRadius:4,height:7,overflow:"hidden"}}><div style={{width:Math.round(p.saldo/simRes.saldo*100)+"%",background:D.green,height:7,borderRadius:4}}/></div>
          <span style={{minWidth:90,textAlign:"right",fontWeight:600,color:D.text}}>{fmtM(p.saldo,currency)}</span>
        </div>)}
      </div>}
    </Card>

  </div>;
}


// ── Cartão Tab ────────────────────────────────────────────────────────────────
// ── Ciclo de fatura de cartão (datas testadas isolado, 14/14) ────────────────
// helpers de ciclo de fatura → src/calc.mjs

// Fatura em aberto que já foi paga: 1) liga ao cartão os pagamentos que saíram da
// conta e não chegaram nele; 2) o que ainda sobrar, acerta pelo saldo do banco.
function ConferirCartao({data,setData,currency,cartoes}){
  const [cid,setCid]=useState(""),[busca,setBusca]=useState(""),[sel,setSel]=useState([]),[real,setReal]=useState(""),[antes,setAntes]=useState(null),[aviso,setAviso]=useState("");
  const b=cartoes.find(c=>c.id===cid)||cartoes[0],hojeStr=hojeLocal();
  if(!b)return null;
  const soltos=pagamentosSoltos(data.bancos,data.transacoes,b.id,busca),marc=sel.filter(x=>data.transacoes.some(t=>t.id===x.t.id)),ehMarc=id=>marc.some(x=>x.t.id===id),lista=[...marc.filter(x=>!soltos.some(y=>y.t.id===x.t.id)),...soltos.slice(0,60)]; // marcado fica visível mesmo se a busca mudar
  const deve=faturasCartao(b,data.transacoes,hojeStr).deveHoje,r=real.trim()===""?null:lerValor(real),dif=Number.isFinite(r)?Math.round((deve-r)*100)/100:null;
  const nomeB=id=>data.bancos.find(x=>x.id===id)?.nome||"sem conta",zera=()=>{setSel([]);setBusca("");setReal("");};
  function ligar(){
    const ids=new Set(marc.flatMap(x=>[x.t.id,x.par?.id]).filter(Boolean)),novos=[],prox=()=>{const i=uid();novos.push(i);return i;};
    const orig=data.transacoes.filter(t=>ids.has(t.id));
    const dep=ligarAoCartao(data.transacoes,marc,b,data.bancos,prox),mud=new Map(dep.filter(t=>ids.has(t.id)).map(t=>[t.id,t])),cria=dep.slice(data.transacoes.length);
    setData(d=>({...d,transacoes:[...d.transacoes.map(t=>mud.get(t.id)||t),...cria]}));
    setAntes({orig,cria:cria.map(t=>t.id)});setAviso(`${marc.length} pagamento${marc.length>1?"s ligados":" ligado"} ao ${b.nome}.`);zera();
  }
  function acertar(){
    const t={id:uid(),tipo:"receita",descricao:`Acerto de saldo ${b.nome}`,valor:dif,categoria:"Pagamento de fatura",data:hojeStr,bancoId:b.id};
    setData(d=>({...d,transacoes:[...d.transacoes,t]}));setAntes({orig:[],cria:[t.id]});setAviso(`Acerto de ${fmtM(dif,currency)} lançado no ${b.nome}.`);zera();
  }
  function desfazer(){
    const o=new Map(antes.orig.map(t=>[t.id,t])),c=new Set(antes.cria);
    setData(d=>({...d,transacoes:d.transacoes.filter(t=>!c.has(t.id)).map(t=>o.get(t.id)||t)}));setAntes(null);setAviso("Desfeito.");
  }
  const p={fontSize:12,color:D.text3,lineHeight:1.5,margin:"0 0 8px"};
  return <Card>
    <p style={{fontSize:14,fontWeight:700,color:D.text,marginBottom:4}}>🔎 Já paguei e a fatura continua aberta</p>
    {cartoes.length>1&&<label style={{fontSize:12,color:D.text3,display:"block",marginBottom:8}}>Cartão<select value={b.id} onChange={e=>{setCid(e.target.value);zera();setAviso("");}} style={{marginTop:4}}>{cartoes.map(c=><option key={c.id} value={c.id}>{c.nome}</option>)}</select></label>}
    {aviso&&<p style={{...p,color:D.green}}>✓ {aviso} {antes&&<button onClick={desfazer} style={{border:"none",background:"none",color:D.blue,cursor:"pointer",fontSize:12,textDecoration:"underline",padding:0}}>Desfazer</button>}</p>}
    <p style={{fontSize:13,fontWeight:700,color:D.text2,margin:"8px 0 4px"}}>1. Pagamentos que não chegaram no cartão</p>
    <p style={p}>Saídas de uma conta que parecem pagamento do {b.nome}, mas não abateram a fatura. Marque só as que são. Elas deixam de contar como gasto, e o saldo da conta não muda.</p>
    <input value={busca} onChange={e=>setBusca(e.target.value)} placeholder="Não apareceu? Busque por nome ou valor" aria-label="Buscar pagamento" style={{marginBottom:6}}/>
    {lista.length===0?<p style={p}>{busca?"Nada encontrado.":"Nenhum pagamento suspeito encontrado."}</p>:<div style={{maxHeight:260,overflowY:"auto",marginBottom:8}}>
      {lista.map(x=>{const{t,par}=x;return<label key={t.id} style={{display:"flex",alignItems:"center",gap:8,padding:"6px 0",borderBottom:`1px solid ${D.border}`,fontSize:12,cursor:"pointer"}}>
        <input type="checkbox" checked={ehMarc(t.id)} onChange={()=>setSel(s=>s.some(y=>y.t.id===t.id)?s.filter(y=>y.t.id!==t.id):[...s,x])} style={{width:18,height:18,flexShrink:0}}/>
        <span style={{flex:1,minWidth:0,color:D.text2,overflowWrap:"anywhere"}}>{t.descricao||"(sem descrição)"}<br/><span style={{color:D.text3,fontSize:11}}>{dBRcurta(t.data)} · {nomeB(t.bancoId)} · {t.categoria}{par?" · já tem a entrada no cartão":""}</span></span>
        <b style={{color:D.text,whiteSpace:"nowrap"}}>{fmtM(t.valor,currency)}</b></label>;})}
      {soltos.length>60&&<p style={p}>Mostrando 60 de {soltos.length}. Use a busca.</p>}</div>}
    {marc.length>0&&<Btn onClick={ligar} color={D.purple}>Ligar ao cartão ({marc.length}) · {fmtM(marc.reduce((a,x)=>a+x.t.valor,0),currency)}</Btn>}
    <p style={{fontSize:13,fontWeight:700,color:D.text2,margin:"14px 0 4px"}}>2. Conferir com o app do banco</p>
    <p style={p}>Pelo app, hoje {deve>=0?<>você deve <b style={{color:D.text}}>{fmtM(deve,currency)}</b> no {b.nome}</>:<>você tem <b style={{color:D.green}}>{fmtM(-deve,currency)}</b> de crédito no {b.nome}</>}. Quanto o site do banco mostra?</p>
    <input inputMode="decimal" value={real} onChange={e=>setReal(e.target.value)} placeholder="Quanto você deve no cartão hoje" aria-label="Dívida real do cartão"/>
    {dif!==null&&<div style={{marginTop:8}}>{dif===0?<p style={{...p,color:D.green}}>✓ Bateu com o banco.</p>:dif<0?<p style={p}>O banco mostra <b style={{color:D.red}}>{fmtM(-dif,currency)} a mais</b>. Faltam compras lançadas no cartão, então não há o que acertar aqui: importe o extrato dele ou lance o que falta.</p>:<>
      <p style={p}>O app cobra <b style={{color:D.gold}}>{fmtM(dif,currency)} a mais</b>. O mais provável são pagamentos antigos que nunca foram lançados (confira também se não há compra repetida). O acerto abate esse valor da fatura mais antiga, sem mexer em nenhuma conta.</p>
      {soltos.length>0&&!busca&&<p style={{...p,color:D.gold}}>Antes, veja a lista do passo 1: se um deles for pagamento do cartão, ligue primeiro. Senão ele continua contando como gasto.</p>}
      <Btn onClick={acertar} color={D.purple}>Acertar {fmtM(dif,currency)}</Btn></>}</div>}
  </Card>;
}
function CartaoTab({data,setData,currency,mes}){
  const hojeStr=hojeLocal();
  const [histAberto,setHistAberto]=useState({});
  const [pagForm,setPagForm]=useState({cartaoId:"",bancoOrigemId:"",valor:"",data:hojeStr});
  const sBanco=b=>{const txs=data.transacoes.filter(t=>t.bancoId===b.id);return(b.saldoInicial||0)+txs.filter(t=>t.tipo==="receita").reduce((a,x)=>a+x.valor,0)-txs.filter(t=>t.tipo==="despesa").reduce((a,x)=>a+x.valor,0);};
  const cartoes=data.bancos.filter(b=>b.tipo==="cartão").map(b=>{
    const saldo=sBanco(b), limite=b.limite||0, usado=Math.max(0,-saldo);
    const disp=limite>0?limite-usado:null, pct=limite>0?Math.min(100,usado/limite*100):0;
    const txs=data.transacoes.filter(t=>t.bancoId===b.id);
    const gastoMes=txs.filter(t=>t.tipo==="despesa"&&mesDe(t.data)===mesKeyDe(ANO_ATUAL,mes)).reduce((a,x)=>a+x.valor,0);
    const futuras=txs.filter(t=>t.tipo==="despesa"&&t.parceladoId&&t.data>hojeStr).reduce((a,x)=>a+x.valor,0);
    // Toda entrada no cartão abate, da fatura mais antiga para a aberta (calc.mjs, testado)
    const diaFecha=b.diaFecha||null, diaVence=b.diaVence||null, {faturas,credito:creditoDisponivel}=faturasCartao(b,data.transacoes,hojeStr);
    const pagos=txs.filter(t=>t.tipo==="receita").sort((x,y)=>y.data.localeCompare(x.data));
    return {b,saldo,limite,usado,disp,pct,gastoMes,futuras,diaFecha,diaVence,faturas,creditoDisponivel,pagos};
  });
  const totLimite=cartoes.reduce((a,c)=>a+c.limite,0);
  const totUsado=cartoes.reduce((a,c)=>a+c.usado,0);
  const totFuturas=cartoes.reduce((a,c)=>a+c.futuras,0);
  const faturasAntigas=data.faturas||[];
  const bancosOrigem=data.bancos.filter(b=>b.tipo!=="cartão");
  function doPagarFatura(){
    const v=parseFloat(pagForm.valor);
    if(!v||v<=0||!pagForm.cartaoId||!pagForm.bancoOrigemId){alert("Selecione o cartão, o banco de origem e um valor maior que zero.");return;}
    const dt=pagForm.data||hojeStr;
    const pagId=uid();
    const cartaoNome=data.bancos.find(x=>x.id===pagForm.cartaoId)?.nome||"Cartão";
    const origemNome=data.bancos.find(x=>x.id===pagForm.bancoOrigemId)?.nome||"Banco";
    setData(d=>({...d,transacoes:[...d.transacoes,
      {id:uid(),tipo:"despesa",descricao:`Pagamento fatura ${cartaoNome}`,valor:v,categoria:"Pagamento de fatura",data:dt,bancoId:pagForm.bancoOrigemId,pagamentoFaturaId:pagId},
      {id:uid(),tipo:"receita",descricao:`Pagamento fatura ← ${origemNome}`,valor:v,categoria:"Pagamento de fatura",data:dt,bancoId:pagForm.cartaoId,pagamentoFaturaId:pagId},
    ]}));
    setPagForm({cartaoId:"",bancoOrigemId:"",valor:"",data:hojeStr});
  }

  return <div style={{display:"flex",flexDirection:"column",gap:"1rem"}}>
    <Card>
      <p style={{fontSize:14,fontWeight:700,color:D.text,marginBottom:4}}>💳 Cartões</p>
      <p style={{fontSize:11,color:D.text3,lineHeight:1.5}}>Calculado dos seus lançamentos. Um banco aparece aqui quando você o marca como <b>Cartão de crédito</b> (na aba Bancos → editar → Tipo). Você lança compra por compra — sem fatura fechada. Pode pagar <b>aos poucos e antes do vencimento</b>: toda entrada no cartão (pagamento, transferência, estorno) abate a fatura mais antiga primeiro, depois a aberta; o que sobrar vira crédito para a próxima.</p>
    </Card>

    {cartoes.length===0
      ? <Card><p style={{fontSize:13,color:D.text3}}>Nenhum cartão marcado ainda. Na aba <b>Bancos</b>, edite o banco que é cartão de crédito e mude o <b>Tipo</b> para <b>Cartão de crédito</b>. Contas com cheque especial não são cartão — deixe como Conta Corrente.</p></Card>
      : <>
        <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(140px,1fr))",gap:10}}>
          <MetricCard label="Limite total" value={fmtM(totLimite,currency)} color={D.blue}/>
          <MetricCard label="Usado" value={fmtM(totUsado,currency)} color={D.red}/>
          <MetricCard label="Disponível" value={fmtM(totLimite-totUsado,currency)} color={totLimite-totUsado>=0?D.green:D.red}/>
          {totFuturas>0&&<MetricCard label="Parcelas futuras" value={fmtM(totFuturas,currency)} color={D.gold}/>}
        </div>
        <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(240px,1fr))",gap:10}}>
          {cartoes.map(c=><Card key={c.b.id} style={{border:`1px solid ${D.purple}33`}}>
            <p style={{margin:"0 0 8px",fontSize:14,fontWeight:700,color:D.purple}}>💳 {c.b.nome}</p>
            {c.limite>0?<>
              <div style={{display:"flex",justifyContent:"space-between",fontSize:12,marginBottom:4}}><span style={{color:D.text3}}>Usado</span><span style={{color:D.text,fontWeight:600}}>{fmtM(c.usado,currency)} / {fmtM(c.limite,currency)}</span></div>
              <div style={{background:D.bg3,borderRadius:5,height:8,overflow:"hidden",marginBottom:6}}><div style={{width:c.pct+"%",height:8,borderRadius:5,background:c.pct>90?D.red:c.pct>70?D.gold:D.green}}/></div>
              <p style={{margin:0,fontSize:13}}><span style={{color:D.text3}}>Disponível: </span><span style={{fontWeight:700,color:c.disp>=0?D.green:D.red}}>{fmtM(c.disp,currency)}</span></p>
            </>:<p style={{margin:0,fontSize:12,color:D.text3}}>Sem limite definido — saldo {fmtM(c.saldo,currency)}</p>}
            {c.creditoDisponivel>0&&<p style={{margin:"4px 0 0",fontSize:12}}><span style={{color:D.text3}}>Crédito disponível: </span><span style={{fontWeight:700,color:D.green}}>{fmtM(c.creditoDisponivel,currency)}</span></p>}
            {c.faturas&&(()=>{
              const aberta=c.faturas.find(f=>f.status==="aberta");
              const futuras=c.faturas.filter(f=>f.status==="futura");
              const anteriores=c.faturas.filter(f=>f.status==="anterior").reverse();
              const exp=histAberto[c.b.id];
              const devendo=anteriores.filter(f=>f.restante>0).reverse(),venceu=f=>!!f.venceDate&&_ymdC(f.venceDate)<hojeStr;
              return <div style={{marginTop:10,paddingTop:8,borderTop:`1px solid ${D.border}`}}>
                {devendo.length>0&&<div style={{background:D.bg3,border:`1px solid ${venceu(devendo[0])?D.red:D.gold}66`,borderRadius:8,padding:"8px 10px",marginBottom:8}}>
                  {devendo.map(f=><div key={f.k} style={{display:"flex",justifyContent:"space-between",gap:8,fontSize:12,padding:"2px 0"}}>
                    <span style={{color:D.text2}}>Fechada em {_ddmm(f.fechaDate)}{f.venceDate?` · ${venceu(f)?"venceu":"vence"} ${_ddmm(f.venceDate)}`:""}{f.pago>0?` · pago ${fmtM(f.pago,currency)}`:""}</span>
                    <b style={{color:venceu(f)?D.red:D.gold,whiteSpace:"nowrap"}}>falta {fmtM(f.restante,currency)}</b></div>)}
                </div>}
                {aberta&&<div style={{background:D.bg3,borderRadius:8,padding:"8px 10px",marginBottom:8}}>
                  <div style={{display:"flex",justifyContent:"space-between",alignItems:"baseline"}}>
                    <span style={{fontSize:11,color:D.text3,fontWeight:600}}>FATURA ABERTA</span>
                    <span style={{fontSize:18,fontWeight:800,color:aberta.restante>0?D.gold:D.green}}>{fmtM(aberta.restante,currency)}</span>
                  </div>
                  <p style={{margin:"2px 0 0",fontSize:11,color:D.text3}}>fecha {_ddmm(aberta.fechaDate)}{aberta.venceDate?` · vence ${_ddmm(aberta.venceDate)}`:""}</p>
                  {aberta.pago>0&&<p style={{margin:"4px 0 0",fontSize:11}}><span style={{color:D.text3}}>compras {fmtM(aberta.total,currency)} · já pago {fmtM(aberta.pago,currency)}</span>{aberta.restante<=0&&<span style={{color:D.green,fontWeight:700}}> ✓ Paga</span>}</p>}
                </div>}
                {futuras.length>0&&<div style={{marginBottom:6}}>
                  <p style={{margin:"0 0 4px",fontSize:11,color:D.text3,fontWeight:600}}>Próximas faturas</p>
                  {futuras.map(f=><div key={f.k} style={{display:"flex",justifyContent:"space-between",fontSize:12,padding:"2px 0"}}>
                    <span style={{color:D.text3}}>{MESES[f.fechaDate.getMonth()]}/{f.fechaDate.getFullYear()}{f.venceDate?` · vence ${_ddmm(f.venceDate)}`:""}</span>
                    <span style={{color:D.text2,fontWeight:600}}>{fmtM(f.total,currency)}</span>
                  </div>)}
                </div>}
                {anteriores.length>0&&<>
                  <button onClick={()=>setHistAberto(h=>({...h,[c.b.id]:!h[c.b.id]}))} style={{border:"none",background:"none",cursor:"pointer",fontSize:11,color:D.blue,padding:0}}>{exp?"▼":"▶"} Faturas anteriores ({anteriores.length})</button>
                  {exp&&<div style={{marginTop:4}}>
                    {anteriores.map(f=><div key={f.k} style={{fontSize:12,padding:"3px 0",borderBottom:`1px solid ${D.border}`}}>
                      <div style={{display:"flex",justifyContent:"space-between"}}>
                        <span style={{color:D.text3}}>{MESES[f.fechaDate.getMonth()]}/{f.fechaDate.getFullYear()}{f.venceDate?` · venceu ${_ddmm(f.venceDate)}`:""}</span>
                        <span style={{color:D.text2,fontWeight:600}}>{fmtM(f.total,currency)}</span>
                      </div>
                      <div style={{textAlign:"right"}}>{f.restante<=0?<span style={{color:D.green,fontSize:11,fontWeight:700}}>✓ Paga</span>:<span style={{color:D.red,fontSize:11}}>falta {fmtM(f.restante,currency)}</span>}</div>
                    </div>)}
                    <p style={{margin:"6px 0 0",fontSize:10,color:D.text3,lineHeight:1.4}}>Agrupamento das mesmas compras que já contam no "Usado" — não é dívida extra.</p>
                  </div>}
                </>}
              </div>;
            })()}
            {c.pagos.length>0&&<details style={{marginTop:6}}><summary style={{cursor:"pointer",fontSize:11,color:D.blue}}>Entradas no cartão ({c.pagos.length}) · {fmtM(c.pagos.reduce((a,t)=>a+t.valor,0),currency)}</summary>
              <div style={{maxHeight:180,overflowY:"auto"}}>{c.pagos.map(t=><div key={t.id} style={{display:"flex",justifyContent:"space-between",gap:8,fontSize:11,padding:"3px 0",borderBottom:`1px solid ${D.border}`}}><span style={{color:D.text3}}>{dBRcurta(t.data)} · {t.descricao}</span><span style={{color:D.green,whiteSpace:"nowrap"}}>{fmtM(t.valor,currency)}</span></div>)}</div></details>}
            {!c.diaFecha&&<p style={{margin:"8px 0 0",fontSize:11,color:D.text3,lineHeight:1.4}}>💡 Configure <b>fecha dia</b> e <b>vence dia</b> na aba Bancos (editar este cartão) para ver as faturas por ciclo.</p>}
            <div style={{display:"flex",justifyContent:"space-between",flexWrap:"wrap",gap:8,fontSize:11,color:D.text3,marginTop:10,paddingTop:8,borderTop:`1px solid ${D.border}`}}>
              <span>Gasto no mês: <b style={{color:D.text2}}>{fmtM(c.gastoMes,currency)}</b></span>
              {c.futuras>0&&<span>Parcelas a vir: <b style={{color:D.gold}}>{fmtM(c.futuras,currency)}</b></span>}
            </div>
          </Card>)}
        </div>
        {bancosOrigem.length>0&&<Card>
          <p style={{fontSize:14,fontWeight:700,color:D.text,marginBottom:10}}>💳 Pagar fatura</p>
          <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:8,marginBottom:8}}>
            <label style={{fontSize:12,color:D.text3}}>Cartão<select value={pagForm.cartaoId} onChange={e=>setPagForm(f=>({...f,cartaoId:e.target.value}))} style={{marginTop:4}}><option value="">Selecione...</option>{cartoes.map(c=><option key={c.b.id} value={c.b.id}>{c.b.nome}</option>)}</select></label>
            <label style={{fontSize:12,color:D.text3}}>De (origem)<select value={pagForm.bancoOrigemId} onChange={e=>setPagForm(f=>({...f,bancoOrigemId:e.target.value}))} style={{marginTop:4}}><option value="">Selecione...</option>{bancosOrigem.map(b=><option key={b.id} value={b.id}>{b.nome}</option>)}</select></label>
          </div>
          <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:8,marginBottom:8}}>
            <label style={{fontSize:12,color:D.text3}}>Valor ({currency})<input type="number" value={pagForm.valor} onChange={e=>setPagForm(f=>({...f,valor:e.target.value}))} style={{marginTop:4}}/></label>
            <label style={{fontSize:12,color:D.text3}}>Data<input type="date" value={pagForm.data} onChange={e=>setPagForm(f=>({...f,data:e.target.value}))} style={{marginTop:4}}/></label>
          </div>
          <Btn onClick={doPagarFatura} color={D.purple}>Pagar</Btn>
        </Card>}
        <ConferirCartao data={data} setData={setData} currency={currency} cartoes={cartoes.map(c=>c.b)}/>
      </>}

    {faturasAntigas.length>0&&<Card>
      <p style={{fontSize:12,fontWeight:600,color:D.text3,marginBottom:4}}>📁 Faturas antigas (recurso aposentado)</p>
      <p style={{fontSize:11,color:D.text3,marginBottom:8,lineHeight:1.5}}>Agora você lança item por item. Estes são registros do modelo antigo de fatura fechada — pode apagar se não precisar mais.</p>
      {faturasAntigas.map(f=><div key={f.id} style={{display:"flex",justifyContent:"space-between",alignItems:"center",fontSize:12,padding:"5px 0",borderBottom:`1px solid ${D.border}`}}>
        <span style={{color:D.text2}}>{f.cartao||"Cartão"} · {fmtM(f.valor,currency)}{f.vencimento?` · ${f.vencimento}`:""}</span>
        <button onClick={()=>setData(d=>({...d,faturas:d.faturas.filter(x=>x.id!==f.id)}))} style={{border:"none",background:"none",cursor:"pointer",fontSize:12,color:D.red}}>🗑</button>
      </div>)}
    </Card>}
  </div>;
}

// ── Motor de recorrência: decide se/quando lançar (testado em isolado) ────────
// Retorna a data "YYYY-MM-DD" a lançar, ou null. Lança no máx. 1 ocorrência por
// carga do app (não preenche retroativamente vários períodos perdidos).
// ── Relatórios Tab ────────────────────────────────────────────────────────────
function RelatoriosTab({data,currency}){
  const [periodo,setPeriodo]=useState("mes:"+MES_ATUAL);  // "mes:<0-11>" | "ano" | "tudo"
  const [bancoFiltro,setBancoFiltro]=useState("");         // "" = todos
  const [tipoFiltro,setTipoFiltro]=useState("");           // "" = ambos
  const [catFiltro,setCatFiltro]=useState("");             // "" = todas
  const [dDe,setDDe]=useState("");const [dAte,setDAte]=useState("");  // intervalo de datas
  const [relMes,setRelMes]=useState("");
  const [relAi,setRelAi]=useState(null);const [relAiBusy,setRelAiBusy]=useState(false);
  const [relFull,setRelFull]=useState(false);

  const nomeBanco=id=>data.bancos.find(b=>b.id===id)?.nome||"—";

  const txs=(data.transacoes||[]).filter(t=>{
    // string em todos os ramos: o de "intervalo" já era assim, e os outros dois
    // passavam por new Date — mesma comparação, formas diferentes, no mesmo if.
    if(periodo.startsWith("mes:")){if(mesDe(t.data)!==mesKeyDe(ANO_ATUAL,+periodo.split(":")[1]))return false;}
    else if(periodo==="ano"){if(String(t.data||"").slice(0,4)!==String(ANO_ATUAL))return false;}
    else if(periodo==="intervalo"){if(dDe&&t.data<dDe)return false;if(dAte&&t.data>dAte)return false;}
    if(bancoFiltro&&t.bancoId!==bancoFiltro)return false;
    if(tipoFiltro&&t.tipo!==tipoFiltro)return false;
    if(catFiltro&&t.categoria!==catFiltro)return false;
    return true;
  }).sort((a,b)=>b.data.localeCompare(a.data));

  const {receitas:totR,despesas:totD}=totaisTransacoes(txs); // testado em calc.mjs (exclui categorias internas)

  const porCat={};
  txs.filter(t=>t.tipo==="despesa").forEach(t=>{porCat[t.categoria]=(porCat[t.categoria]||0)+(t.valor||0);});
  const catList=Object.entries(porCat).map(([cat,v])=>({cat,v})).sort((a,b)=>b.v-a.v);

  const porBanco={};
  txs.forEach(t=>{const k=t.bancoId||"sem";if(!porBanco[k])porBanco[k]={r:0,d:0};porBanco[k][t.tipo==="receita"?"r":"d"]+=(t.valor||0);});
  const bancoList=Object.entries(porBanco).map(([id,o])=>({nome:id==="sem"?"Sem banco":nomeBanco(id),...o}));

  const labelPeriodo=periodo.startsWith("mes:")?rotuloMes(+periodo.split(":")[1]):periodo==="ano"?`Ano ${ANO_ATUAL}`:periodo==="intervalo"?`${dDe||"início"} a ${dAte||"hoje"}`:"Todo o histórico";
  const catsDisponiveis=[...new Set((data.transacoes||[]).map(t=>t.categoria).filter(Boolean))].sort((a,b)=>a.localeCompare(b));

  function baixarCSV(){
    const sep=";";
    const esc=s=>`"${String(s==null?"":s).replace(/"/g,'""')}"`;
    const numBR=n=>(n||0).toFixed(2).replace(".",",");
    const linhas=[["Data","Tipo","Descrição","Categoria","Banco","Valor"].join(sep)];
    txs.forEach(t=>{linhas.push([t.data,t.tipo==="receita"?"Receita":"Despesa",esc(t.descricao),esc(t.categoria),esc(nomeBanco(t.bancoId)),numBR(t.valor)].join(sep));});
    linhas.push("");
    linhas.push([esc("TOTAL RECEITAS"),"","","","",numBR(totR)].join(sep));
    linhas.push([esc("TOTAL DESPESAS"),"","","","",numBR(totD)].join(sep));
    linhas.push([esc("SALDO"),"","","","",numBR(totR-totD)].join(sep));
    const conteudo="\ufeff"+linhas.join("\r\n"); // BOM p/ Excel ler acentos
    const blob=new Blob([conteudo],{type:"text/csv;charset=utf-8;"});
    const u=URL.createObjectURL(blob);const a=document.createElement("a");a.href=u;a.download=`relatorio_${labelPeriodo.replace(/\s/g,"_")}.csv`;a.click();URL.revokeObjectURL(u);
  }

  function imprimir(){
    const escH=s=>String(s==null?"":s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;");
    const linhasTx=txs.map(t=>`<tr><td>${t.data}</td><td>${t.tipo==="receita"?"Receita":"Despesa"}</td><td>${escH(t.descricao)}</td><td>${escH(t.categoria)}</td><td>${escH(nomeBanco(t.bancoId))}</td><td style="text-align:right;color:${t.tipo==="receita"?"#0a7d3b":"#b91c1c"};font-variant-numeric:tabular-nums">${t.tipo==="receita"?"+":"−"}${fmtM(t.valor,currency)}</td></tr>`).join("");
    const linhasCat=catList.map(c=>`<tr><td>${escH(c.cat)}</td><td style="text-align:right">${fmtM(c.v,currency)}</td></tr>`).join("");
    const logoURL=`${location.origin}/logo.svg`;
    const metaLinha=`Gerado em ${new Date().toLocaleString("pt-BR")}${bancoFiltro?` · Banco: ${escH(nomeBanco(bancoFiltro))}`:""}${tipoFiltro?` · ${tipoFiltro==="receita"?"Só receitas":"Só despesas"}`:""}${catFiltro?` · Categoria: ${escH(catFiltro)}`:""}`;
    const html=`<!doctype html><html><head><meta charset="utf-8"><title>Relatório ${labelPeriodo}</title>
<style>
*{box-sizing:border-box}
body{font-family:system-ui,-apple-system,'Segoe UI',Arial,sans-serif;color:#1f2937;margin:0;background:#fff;-webkit-print-color-adjust:exact;print-color-adjust:exact;font-size:12px;line-height:1.5}
.wrap{max-width:840px;margin:0 auto;padding:40px 40px 48px}
.lh{display:flex;justify-content:space-between;align-items:flex-end;padding-bottom:14px;border-bottom:2px solid #0a7d3b}
.lh .brand{display:flex;align-items:center;gap:12px}
.lh img{width:42px;height:42px;border-radius:9px}
.lh .nm{font-size:16px;font-weight:800;letter-spacing:.3px;color:#111}
.lh .tg{font-size:10px;color:#6b7280;letter-spacing:.5px;text-transform:uppercase;margin-top:1px}
.lh .doc{text-align:right}
.lh .doc .l1{font-size:10px;letter-spacing:1px;text-transform:uppercase;color:#0a7d3b;font-weight:700}
.lh .doc .l2{font-size:18px;font-weight:800;color:#111;margin-top:2px}
.meta{font-size:10px;color:#9ca3af;margin:8px 0 0}
.summary{display:flex;margin:24px 0;border:1px solid #e5e7eb;border-radius:10px;overflow:hidden}
.summary .c{flex:1;padding:12px 16px;border-right:1px solid #e5e7eb}
.summary .c:last-child{border-right:none}
.summary .lbl{font-size:10px;color:#6b7280;text-transform:uppercase;letter-spacing:.5px}
.summary .val{font-size:17px;font-weight:800;margin-top:3px;font-variant-numeric:tabular-nums}
h2{font-size:11px;margin:28px 0 8px;color:#111;text-transform:uppercase;letter-spacing:.8px;font-weight:700;display:flex;align-items:center;gap:7px}
h2:before{content:"";width:9px;height:9px;background:#0a7d3b;border-radius:2px;display:inline-block}
table{width:100%;border-collapse:collapse;font-size:11.5px}
th{text-align:left;padding:7px 10px;font-size:9.5px;text-transform:uppercase;letter-spacing:.5px;color:#6b7280;border-bottom:1.5px solid #111}
td{padding:6px 10px;border-bottom:1px solid #f0f1f3}
tbody tr:nth-child(even){background:#fafbfc}
.ft{margin-top:34px;padding-top:12px;border-top:1px solid #e5e7eb;font-size:9.5px;color:#9ca3af;display:flex;justify-content:space-between}
@page{margin:14mm}
</style></head><body>
<div class="wrap">
<div class="lh">
  <div class="brand"><img id="lg" src="${logoURL}" alt=""><div><div class="nm">Controle Financeiro</div><div class="tg">Gestão de finanças pessoais</div></div></div>
  <div class="doc"><div class="l1">Relatório financeiro</div><div class="l2">${labelPeriodo}</div></div>
</div>
<div class="meta">${metaLinha}</div>
<div class="summary">
  <div class="c"><div class="lbl">Receitas</div><div class="val" style="color:#0a7d3b">${fmtM(totR,currency)}</div></div>
  <div class="c"><div class="lbl">Despesas</div><div class="val" style="color:#b91c1c">${fmtM(totD,currency)}</div></div>
  <div class="c"><div class="lbl">Saldo do período</div><div class="val" style="color:${totR-totD>=0?'#0a7d3b':'#b91c1c'}">${fmtM(totR-totD,currency)}</div></div>
</div>
<h2>Despesas por categoria</h2><table><thead><tr><th>Categoria</th><th style="text-align:right">Total</th></tr></thead><tbody>${linhasCat||'<tr><td colspan="2">Sem despesas no período</td></tr>'}</tbody></table>
<h2>Lançamentos (${txs.length})</h2><table><thead><tr><th>Data</th><th>Tipo</th><th>Descrição</th><th>Categoria</th><th>Banco</th><th style="text-align:right">Valor</th></tr></thead><tbody>${linhasTx||'<tr><td colspan="6">Nenhum lançamento</td></tr>'}</tbody></table>
<div class="ft"><span>Controle Financeiro</span><span>Documento gerado em ${new Date().toLocaleDateString("pt-BR")}</span></div>
</div>
<script>window.addEventListener('load',function(){var img=document.getElementById('lg');function go(){window.print();}if(img&&!img.complete){img.addEventListener('load',go);img.addEventListener('error',go);setTimeout(go,800);}else{setTimeout(go,250);}});</script>
</body></html>`;
    const w=window.open("","_blank");
    if(!w){alert("Permita pop-ups neste site para gerar o relatório em PDF.");return;}
    w.document.write(html);w.document.close();
  }

  return <div style={{display:"flex",flexDirection:"column",gap:"1rem"}}>
    {(()=>{ // 📊 Relatório mensal — matemática em calc.mjs, testada
      const hist=data.historico||[];
      const hj=new Date();const atualKey=`${hj.getFullYear()}-${String(hj.getMonth()+1).padStart(2,"0")}`;
      const opcoes=[...new Set([...hist.map(h=>h.mes),...((data.transacoes||[]).map(t=>(t.data||"").slice(0,7)))])].filter(mk=>mk&&mk<atualKey).sort().reverse().slice(0,12);
      if(!opcoes.length)return null;
      const mk=opcoes.includes(relMes)?relMes:opcoes[0];
      const [ry,rm]=mk.split("-").map(Number);
      const prevKey=`${rm===1?ry-1:ry}-${String(rm===1?12:rm-1).padStart(2,"0")}`;
      const snapFim=hist.find(h=>h.mes===mk)?.ativos||null;
      const snapIni=hist.find(h=>h.mes===prevKey)?.ativos||null;
      const R=relatorioMensal({mesKey:mk,transacoes:data.transacoes,investimentos:data.investimentos,snapIni,snapFim});
      const Rprev=relatorioMensal({mesKey:prevKey,transacoes:data.transacoes,investimentos:data.investimentos});
      const cmp=compararMeses(R,Rprev); // testado em calc.mjs
      const patFim=hist.find(h=>h.mes===mk)?.patrimonio;
      const patIni=hist.find(h=>h.mes===prevKey)?.patrimonio;
      const temAlgo=R.receitas>0||R.despesas>0||R.rf.length>0||R.acoes.length>0;
      const seta=(v,invertido)=>{ // invertido: p/ gasto, subir é ruim (vermelho)
        if(v==null)return null;
        const bom=invertido?v<0:v>0;
        return <span style={{fontSize:10,fontWeight:700,color:v===0?D.text3:(bom?D.green:D.red)}}>{v>0?"▲":v<0?"▼":"•"} {Math.abs(v).toFixed(0)}%</span>;
      };
      const analisarMesIA=async()=>{
        setRelAiBusy(true);setRelAi(null);
        try{
          const linhas=[
            `Mês: ${MESES[rm-1]} ${ry} (moeda ${currency})`,
            `Recebido: ${R.receitas.toFixed(2)}${cmp.temBase?` (${cmp.receitas.pct==null?"sem base":cmp.receitas.pct.toFixed(0)+"% vs mês anterior"})`:""}`,
            `Gasto: ${R.despesas.toFixed(2)}${cmp.temBase&&cmp.despesas.pct!=null?` (${cmp.despesas.pct.toFixed(0)}% vs mês anterior)`:""}`,
            `Saldo do mês: ${R.saldoMes.toFixed(2)} · Taxa de poupança: ${R.poupancaPct==null?"n/d":R.poupancaPct.toFixed(0)+"%"}`,
            `Gastos fixos (recorrentes): ${R.fixos.toFixed(2)} · Variáveis: ${R.variaveis.toFixed(2)}`,
            `Top categorias: ${R.topCategorias.map(c=>`${c.categoria} ${c.total.toFixed(0)} (${c.pct.toFixed(0)}%)`).join("; ")}`,
            R.rf.length?`Renda fixa no mês: ${R.rfTotalMes.toFixed(2)}`:"",
            R.temBaseAcoes&&R.acoes.some(a=>a.ganho!=null)?`Ações no mês: ${R.acoesTotalGanho.toFixed(2)}`:"",
            (patFim!=null&&patIni!=null)?`Patrimônio: ${patIni.toFixed(0)} → ${patFim.toFixed(0)}`:"",
          ].filter(Boolean).join("\n");
          const prompt=`Você é um analista financeiro pessoal direto e honesto. Com base APENAS nos números abaixo (sem inventar nada), escreva 3 a 5 frases em português analisando o mês: o que foi bem, o que merece atenção e uma sugestão prática. Sem saudações, sem repetir os números todos, sem markdown.\n\n${linhas}`;
          const txt=await askClaude(prompt,400);
          setRelAi(txt||"Não veio resposta — tente de novo.");
        }catch(e){setRelAi("Erro na análise: "+(e?.message||e));}
        finally{setRelAiBusy(false);}
      };
      return <><Card>
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",flexWrap:"wrap",gap:8,marginBottom:8}}>
          <Tip text="📊 O fechamento do mês: quanto entrou e saiu, seus maiores gastos, o rendimento da renda fixa (do mês e desde o início de cada aplicação) e a variação real das ações — já descontando aportes e somando vendas do período. A comparação de ações usa a foto de fim de mês da carteira; o primeiro mês cria a base."><p style={{fontSize:14,fontWeight:700,color:D.text,margin:0}}>📊 Relatório mensal</p></Tip>
          <div style={{display:"flex",gap:6,alignItems:"center"}}><select value={mk} onChange={e=>setRelMes(e.target.value)} style={{width:"auto",padding:"5px 8px",fontSize:12}}>{opcoes.map(o=>{const[oy,om]=o.split("-").map(Number);return <option key={o} value={o}>{MESES[om-1]} {oy}</option>;})}</select><Btn sm color={D.purple} onClick={()=>setRelFull(true)}>📖 Completo</Btn></div>
        </div>
        {!temAlgo&&<p style={{fontSize:12,color:D.text3}}>Sem movimentações registradas neste mês.</p>}
        {temAlgo&&<>
        <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(110px,1fr))",gap:8,marginBottom:8}}>
          <div style={{background:D.bg3,borderRadius:8,padding:"8px 10px"}}><p style={{fontSize:10,color:D.text3,margin:0}}>RECEBIDO</p><p style={{fontSize:15,fontWeight:700,color:D.green,margin:"2px 0 0"}}>{fmtM(R.receitas,currency)}</p>{cmp.temBase&&seta(cmp.receitas.pct,false)}</div>
          <div style={{background:D.bg3,borderRadius:8,padding:"8px 10px"}}><p style={{fontSize:10,color:D.text3,margin:0}}>GASTO</p><p style={{fontSize:15,fontWeight:700,color:D.red,margin:"2px 0 0"}}>{fmtM(R.despesas,currency)}</p>{cmp.temBase&&seta(cmp.despesas.pct,true)}</div>
          <div style={{background:D.bg3,borderRadius:8,padding:"8px 10px"}}><p style={{fontSize:10,color:D.text3,margin:0}}>SALDO DO MÊS</p><p style={{fontSize:15,fontWeight:700,color:R.saldoMes>=0?D.green:D.red,margin:"2px 0 0"}}>{R.saldoMes>=0?"+":""}{fmtM(R.saldoMes,currency)}</p>{R.poupancaPct!=null&&<span style={{fontSize:10,color:D.text3}}>guardou {R.poupancaPct.toFixed(0)}%</span>}</div>
          {(patFim!=null&&patIni!=null)&&<div style={{background:D.bg3,borderRadius:8,padding:"8px 10px"}}><p style={{fontSize:10,color:D.text3,margin:0}}>PATRIMÔNIO</p><p style={{fontSize:15,fontWeight:700,color:(patFim-patIni)>=0?D.green:D.red,margin:"2px 0 0"}}>{(patFim-patIni)>=0?"+":""}{fmtM(patFim-patIni,currency)}</p><span style={{fontSize:10,color:D.text3}}>total {fmtM(patFim,currency)}</span></div>}
        </div>
        {(R.fixos>0||R.variaveis>0)&&<div style={{display:"flex",gap:0,borderRadius:8,overflow:"hidden",marginBottom:10,border:`1px solid ${D.border}`}}>
          <div style={{flex:Math.max(R.fixos,0.001),background:D.purple+"33",padding:"6px 10px",minWidth:90}}><p style={{fontSize:9,color:D.text3,margin:0}}>FIXOS (recorrentes)</p><p style={{fontSize:12,fontWeight:700,color:D.text,margin:0}}>{fmtM(R.fixos,currency)}</p></div>
          <div style={{flex:Math.max(R.variaveis,0.001),background:D.blue+"22",padding:"6px 10px",minWidth:90}}><p style={{fontSize:9,color:D.text3,margin:0}}>VARIÁVEIS</p><p style={{fontSize:12,fontWeight:700,color:D.text,margin:0}}>{fmtM(R.variaveis,currency)}</p></div>
        </div>}
        {R.topCategorias.length>0&&<div style={{marginBottom:10}}>
          <p style={{fontSize:11,fontWeight:700,color:D.text2,margin:"0 0 4px"}}>MAIORES GASTOS POR CATEGORIA</p>
          {R.topCategorias.map(c=><div key={c.categoria} style={{display:"flex",justifyContent:"space-between",fontSize:12,padding:"3px 0"}}><span style={{color:D.text2}}>{c.categoria} <span style={{color:D.text3,fontSize:10}}>{c.pct.toFixed(0)}%</span></span><span style={{color:D.text,fontWeight:600}}>{fmtM(c.total,currency)} {cmp.temBase&&seta(cmp.categorias[c.categoria]?.pct,true)}</span></div>)}
        </div>}
        {R.topLancamentos.length>0&&<div style={{marginBottom:10}}>
          <p style={{fontSize:11,fontWeight:700,color:D.text2,margin:"0 0 4px"}}>MAIORES LANÇAMENTOS</p>
          {R.topLancamentos.map((t,i)=><div key={i} style={{display:"flex",justifyContent:"space-between",fontSize:12,padding:"3px 0"}}><span style={{color:D.text2,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap",maxWidth:"65%"}}>{t.descricao} <span style={{color:D.text3,fontSize:10}}>{(t.data||"").slice(8,10)}/{(t.data||"").slice(5,7)}</span></span><span style={{color:D.text,fontWeight:600}}>{fmtM(t.valor,currency)}</span></div>)}
        </div>}
        {R.rf.length>0&&<div style={{marginBottom:10}}>
          <p style={{fontSize:11,fontWeight:700,color:D.text2,margin:"0 0 4px"}}>RENDA FIXA <span style={{color:R.rfTotalMes>=0?D.green:D.red}}>{R.rfTotalMes>=0?"+":""}{fmtM(R.rfTotalMes,currency)} no mês</span></p>
          {R.rf.map((x,i)=><div key={i} style={{display:"flex",justifyContent:"space-between",fontSize:12,padding:"3px 0"}}><span style={{color:D.text2}}>{x.descricao}</span><span style={{color:D.text}}><b style={{color:D.green}}>+{fmtM(x.rendMes,currency)}</b> <span style={{color:D.text3,fontSize:10}}>· acum. {fmtM(x.acumulado,currency)}</span></span></div>)}
        </div>}
        {(R.acoes.length>0||!R.temBaseAcoes)&&<div>
          <p style={{fontSize:11,fontWeight:700,color:D.text2,margin:"0 0 4px"}}>AÇÕES E FUNDOS {R.temBaseAcoes&&R.acoes.some(a=>a.ganho!=null)&&<span style={{color:R.acoesTotalGanho>=0?D.green:D.red}}>{R.acoesTotalGanho>=0?"+":""}{fmtM(R.acoesTotalGanho,currency)} no mês</span>}</p>
          {!R.temBaseAcoes&&<p style={{fontSize:11,color:D.text3,margin:0}}>Primeira base sendo criada — a variação mensal das ações aparece a partir do próximo mês fechado.</p>}
          {/* sem teto: o cabeçalho acima soma acoesTotalGanho de TODAS as posições,
              então listar só 8 fazia o total não fechar com a lista, sem avisar.
              A ordem já vem do calc.mjs (por |ganho| desc), a mesma do total. */}
          {R.acoes.map((a,i)=><div key={i} style={{display:"flex",justifyContent:"space-between",fontSize:12,padding:"3px 0"}}><span style={{color:D.text2}}>{a.nome}{a.novo?<span style={{color:D.text3,fontSize:10}}> · novo no mês</span>:null}</span>{a.ganho==null?<span style={{color:D.text3,fontSize:11}}>{fmtM(a.valorFim,currency)}</span>:<span style={{fontWeight:600,color:a.ganho>=0?D.green:D.red}}>{a.ganho>=0?"+":""}{fmtM(a.ganho,currency)}</span>}</div>)}
        </div>}
        <div style={{marginTop:10}}>
          <Btn color={D.purple} outline sm onClick={analisarMesIA} disabled={relAiBusy}>{relAiBusy?"Analisando…":"🤖 Analisar meu mês"}</Btn>
          {relAi&&<div style={{marginTop:8,padding:"10px 12px",background:D.bg3,borderRadius:8,border:`1px solid ${D.purple}44`}}><p style={{fontSize:12,color:D.text2,margin:0,lineHeight:1.6,whiteSpace:"pre-wrap"}}>{relAi}</p></div>}
        </div>
        </>}
      </Card>
      {relFull&&(()=>{ // 📖 Relatório completo — v3 visual
        const nomeMes=`${MESES[rm-1]} ${ry}`;
        const pmIdx=Number(prevKey.split("-")[1]);
        const nomeMesPrev=MESES[pmIdx-1];
        const serie=serieGastoAcumulado(data.transacoes,mk);       // testado em calc.mjs
        const seriePrev=serieGastoAcumulado(data.transacoes,prevKey);
        const maxA=Math.max(serie[serie.length-1]?.acumulado||0,seriePrev[seriePrev.length-1]?.acumulado||0,1);
        const pts=s=>s.map((p,i)=>`${10+(i/Math.max(1,s.length-1))*300},${112-(p.acumulado/maxA)*92}`).join(" ");
        const maxRG=Math.max(R.receitas,R.despesas,Rprev.receitas,Rprev.despesas,1);
        const Sec=({t,children})=><div style={{marginBottom:28}}><p style={{fontSize:11,fontWeight:700,letterSpacing:1.5,color:D.text3,margin:"0 0 10px"}}>{t}</p>{children}</div>;
        const BarraRG=({rotulo,cor,atual,anterior,delta,inv})=>(<div style={{marginBottom:14}}>
          <div style={{display:"flex",justifyContent:"space-between",alignItems:"baseline",marginBottom:4}}>
            <span style={{fontSize:12,color:D.text2}}>{rotulo}</span>
            <span style={{fontSize:15,fontWeight:700,color:cor}}>{fmtM(atual,currency)} {cmp.temBase&&seta(delta,inv)}</span>
          </div>
          <div style={{height:16,background:D.bg3,borderRadius:8,overflow:"hidden"}}><div style={{width:`${Math.min(100,atual/maxRG*100)}%`,height:"100%",background:cor,borderRadius:8}}/></div>
          {cmp.temBase&&<div style={{height:8,background:D.bg3,borderRadius:4,overflow:"hidden",marginTop:3,opacity:0.45}}><div style={{width:`${Math.min(100,(anterior||0)/maxRG*100)}%`,height:"100%",background:cor,borderRadius:4}}/></div>}
          {cmp.temBase&&<p style={{fontSize:10,color:D.text3,margin:"2px 0 0"}}>{nomeMesPrev}: {fmtM(anterior||0,currency)}</p>}
        </div>);
        return <div style={{position:"fixed",inset:0,zIndex:2000,background:`linear-gradient(180deg,#0e1730 0%,${D.bg} 260px)`,overflowY:"auto",WebkitOverflowScrolling:"touch"}}>
          <button onClick={()=>setRelFull(false)} style={{position:"fixed",top:14,right:14,zIndex:2001,width:38,height:38,borderRadius:19,border:`1px solid ${D.border}`,background:D.card,color:D.text2,fontSize:16,cursor:"pointer"}}>✕</button>
          <div style={{maxWidth:760,margin:"0 auto",padding:"30px 20px 44px"}}>
            <p style={{fontSize:11,letterSpacing:2.5,color:D.text3,margin:0,textTransform:"uppercase"}}>Relatório mensal</p>
            <h1 style={{fontSize:27,fontWeight:800,color:D.text,margin:"2px 0 22px"}}>{nomeMes}</h1>

            <div style={{marginBottom:30}}>
              <p style={{fontSize:11,letterSpacing:1,color:D.text3,margin:0}}>SALDO DO MÊS</p>
              <p style={{fontSize:"clamp(34px,9vw,56px)",fontWeight:800,lineHeight:1.05,margin:"2px 0 10px",color:R.saldoMes>=0?D.green:D.red}}>{R.saldoMes>=0?"+":"−"}{fmtM(Math.abs(R.saldoMes),currency)}</p>
              <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
                {R.poupancaPct!=null&&<span style={{fontSize:12,fontWeight:700,color:"#08130c",background:R.poupancaPct>=0?D.green:D.red,borderRadius:14,padding:"5px 12px"}}>guardou {R.poupancaPct.toFixed(0)}% do que recebeu</span>}
                {(patFim!=null&&patIni!=null)&&<span style={{fontSize:12,color:D.text2,border:`1px solid ${D.border}`,borderRadius:14,padding:"5px 12px"}}>patrimônio {patFim-patIni>=0?"▲":"▼"} {fmtM(Math.abs(patFim-patIni),currency)} · total <b style={{color:D.text}}>{fmtM(patFim,currency)}</b></span>}
              </div>
            </div>

            {temAlgo?<>
            <Sec t="ENTRADAS E SAÍDAS — COMPARADO COM O MÊS ANTERIOR">
              <BarraRG rotulo="Recebido" cor={D.green} atual={R.receitas} anterior={Rprev.receitas} delta={cmp.receitas.pct} inv={false}/>
              <BarraRG rotulo="Gasto" cor={D.red} atual={R.despesas} anterior={Rprev.despesas} delta={cmp.despesas.pct} inv={true}/>
              {(R.fixos>0||R.variaveis>0)&&<div style={{display:"flex",height:30,borderRadius:9,overflow:"hidden",marginTop:4,border:`1px solid ${D.border}`}}>
                <div style={{flex:Math.max(R.fixos,0.001),background:D.purple+"cc",display:"flex",alignItems:"center",padding:"0 10px",minWidth:74}}><span style={{fontSize:10,fontWeight:700,color:"#fff",whiteSpace:"nowrap"}}>FIXOS {R.despesas>0?Math.round(R.fixos/R.despesas*100):0}%</span></div>
                <div style={{flex:Math.max(R.variaveis,0.001),background:D.blue+"aa",display:"flex",alignItems:"center",justifyContent:"flex-end",padding:"0 10px",minWidth:96}}><span style={{fontSize:10,fontWeight:700,color:"#fff",whiteSpace:"nowrap"}}>VARIÁVEIS {R.despesas>0?Math.round(R.variaveis/R.despesas*100):0}%</span></div>
              </div>}
            </Sec>

            <Sec t="RITMO DO GASTO — DIA A DIA">
              <svg viewBox="0 0 320 122" style={{width:"100%",height:"auto",display:"block"}}>
                <line x1="10" y1="112" x2="310" y2="112" stroke={D.border} strokeWidth="1"/>
                <polyline points={pts(seriePrev)} fill="none" stroke={D.text3} strokeWidth="1.5" strokeDasharray="4 3" opacity="0.8"/>
                <polyline points={pts(serie)} fill="none" stroke={D.gold} strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round"/>
              </svg>
              <div style={{display:"flex",gap:16,marginTop:6,flexWrap:"wrap"}}>
                <span style={{fontSize:10,color:D.text2}}><span style={{display:"inline-block",width:16,height:3,background:D.gold,borderRadius:2,verticalAlign:"middle",marginRight:5}}/>{nomeMes}</span>
                <span style={{fontSize:10,color:D.text3}}><span style={{display:"inline-block",width:16,height:3,background:D.text3,borderRadius:2,verticalAlign:"middle",marginRight:5,opacity:0.8}}/>{nomeMesPrev} (tracejado)</span>
              </div>
            </Sec>

            {R.topCategorias.length>0&&<Sec t="PARA ONDE FOI O DINHEIRO">
              <div style={{display:"flex",gap:20,alignItems:"center",flexWrap:"wrap"}}>
                {(()=>{
                  const resto=Math.max(0,R.despesas-R.topCategorias.reduce((a,c)=>a+c.total,0));
                  const fatias=[...R.topCategorias.map((c,i)=>({v:c.total,cor:CORES[i%CORES.length]})),...(resto>0.01?[{v:resto,cor:D.text3}]:[])];
                  const tot=fatias.reduce((a,f)=>a+f.v,0)||1;
                  const C=2*Math.PI*42;let off=0;
                  return <svg viewBox="0 0 120 120" style={{width:136,height:136,flexShrink:0}}>
                    {fatias.map((f,i)=>{const fr=f.v/tot;const el=<circle key={i} cx="60" cy="60" r="42" fill="none" stroke={f.cor} strokeWidth="15" strokeDasharray={`${Math.max(0,fr*C-1.5)} ${C}`} strokeDashoffset={-off*C} transform="rotate(-90 60 60)"/>;off+=fr;return el;})}
                    <text x="60" y="56" textAnchor="middle" fill={D.text3} fontSize="8" letterSpacing="1">GASTO</text>
                    <text x="60" y="70" textAnchor="middle" fill={D.text} fontSize="11" fontWeight="700">{currency} {Math.round(R.despesas).toLocaleString("pt-BR")}</text>
                  </svg>;})()}
                <div style={{flex:1,minWidth:230}}>
                  {R.topCategorias.map((c,i)=>(<div key={c.categoria} style={{marginBottom:9}}>
                    <div style={{display:"flex",justifyContent:"space-between",marginBottom:3}}>
                      <span style={{fontSize:12,color:D.text2}}><span style={{display:"inline-block",width:8,height:8,borderRadius:4,background:CORES[i%CORES.length],marginRight:6}}/>{c.categoria}</span>
                      <span style={{fontSize:12,color:D.text,fontWeight:600}}>{fmtM(c.total,currency)} {cmp.temBase&&seta(cmp.categorias[c.categoria]?.pct,true)}</span>
                    </div>
                    <div style={{height:6,background:D.bg3,borderRadius:3}}><div style={{width:`${Math.min(100,c.pct)}%`,height:"100%",background:CORES[i%CORES.length],borderRadius:3,opacity:0.85}}/></div>
                  </div>))}
                </div>
              </div>
            </Sec>}

            {R.topLancamentos.length>0&&<Sec t="MAIORES LANÇAMENTOS DO MÊS">
              {R.topLancamentos.map((t,i)=>(<div key={i} style={{display:"flex",justifyContent:"space-between",alignItems:"center",padding:"9px 0",borderBottom:i<R.topLancamentos.length-1?`1px solid ${D.border}`:"none"}}>
                <div style={{minWidth:0}}>
                  <p style={{fontSize:13,color:D.text,margin:0,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{t.descricao}</p>
                  <p style={{fontSize:10,color:D.text3,margin:0}}>{(t.data||"").slice(8,10)}/{(t.data||"").slice(5,7)} · {t.categoria}</p>
                </div>
                <span style={{fontSize:14,fontWeight:700,color:D.text,flexShrink:0,marginLeft:10}}>{fmtM(t.valor,currency)}</span>
              </div>))}
            </Sec>}

            {(R.rf.length>0||R.acoes.length>0||!R.temBaseAcoes)&&<Sec t="INVESTIMENTOS NO MÊS">
              {R.rf.length>0&&<div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(150px,1fr))",gap:8,marginBottom:12}}>
                {R.rf.map((x,i)=>(<div key={i} style={{background:D.bg3,borderRadius:10,padding:"10px 12px"}}>
                  <p style={{fontSize:10,color:D.text3,margin:0,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{x.descricao}</p>
                  <p style={{fontSize:16,fontWeight:700,color:D.green,margin:"2px 0 0"}}>+{fmtM(x.rendMes,currency)}</p>
                  <p style={{fontSize:10,color:D.text3,margin:0}}>no mês · acum. {fmtM(x.acumulado,currency)}</p>
                </div>))}
              </div>}
              {!R.temBaseAcoes&&<p style={{fontSize:11,color:D.text3,margin:"0 0 6px"}}>A variação mensal das ações estreia no próximo mês fechado (a base por ativo começou a ser registrada agora).</p>}
              {/* idem: sem teto, ordem do calc.mjs */}
              {R.acoes.length>0&&R.acoes.map((a,i)=>(<div key={i} style={{display:"flex",justifyContent:"space-between",alignItems:"center",padding:"7px 0",borderBottom:`1px solid ${D.border}`}}>
                <span style={{fontSize:13,color:D.text2}}>{a.nome}{a.novo?<span style={{fontSize:10,color:D.text3}}> · novo no mês</span>:null}</span>
                {a.ganho==null?<span style={{fontSize:12,color:D.text3}}>{fmtM(a.valorFim,currency)}</span>:<span style={{fontSize:14,fontWeight:700,color:a.ganho>=0?D.green:D.red}}>{a.ganho>=0?"+":""}{fmtM(a.ganho,currency)}</span>}
              </div>))}
              {R.temBaseAcoes&&R.acoes.some(a=>a.ganho!=null)&&<p style={{fontSize:12,color:D.text2,margin:"8px 0 0",textAlign:"right"}}>Total ações no mês: <b style={{color:R.acoesTotalGanho>=0?D.green:D.red}}>{R.acoesTotalGanho>=0?"+":""}{fmtM(R.acoesTotalGanho,currency)}</b></p>}
            </Sec>}

            <Sec t="PARECER DO MÊS">
              {!relAi&&<Btn color={D.purple} onClick={analisarMesIA} disabled={relAiBusy}>{relAiBusy?"Analisando seu mês…":"🤖 Gerar análise do mês"}</Btn>}
              {relAi&&<div style={{borderLeft:`3px solid ${D.purple}`,background:D.bg3,borderRadius:"0 10px 10px 0",padding:"12px 14px"}}>
                <p style={{fontSize:13,color:D.text2,margin:0,lineHeight:1.7,whiteSpace:"pre-wrap"}}>{relAi}</p>
              </div>}
            </Sec>
            </>:<p style={{fontSize:13,color:D.text3}}>Sem movimentações registradas neste mês.</p>}

            <p style={{fontSize:10,color:D.text3,textAlign:"center",margin:"34px 0 0",letterSpacing:0.5}}>Controle Financeiro · relatório gerado em {new Date().toLocaleDateString("pt-BR")}</p>
          </div>
        </div>;})()}
      </>;})()}
    <Card>
      <p style={{fontSize:14,fontWeight:700,color:D.text,marginBottom:10}}>📄 Relatórios</p>
      <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(150px,1fr))",gap:8}}>
        <label style={{fontSize:11,color:D.text3}}>Período
          <select value={periodo} onChange={e=>setPeriodo(e.target.value)} style={{marginTop:4}}>
            {MESES_OPC.map(i=><option key={i} value={"mes:"+i}>{rotuloMes(i)}</option>)}
            <option value="ano">Ano {ANO_ATUAL} (todos os meses)</option>
            <option value="intervalo">Intervalo de datas…</option>
            <option value="tudo">Todo o histórico</option>
          </select>
        </label>
        {periodo==="intervalo"&&<>
          <label style={{fontSize:11,color:D.text3}}>De<input type="date" value={dDe} onChange={e=>setDDe(e.target.value)} style={{marginTop:4}}/></label>
          <label style={{fontSize:11,color:D.text3}}>Até<input type="date" value={dAte} onChange={e=>setDAte(e.target.value)} style={{marginTop:4}}/></label>
        </>}
        <label style={{fontSize:11,color:D.text3}}>Banco
          <select value={bancoFiltro} onChange={e=>setBancoFiltro(e.target.value)} style={{marginTop:4}}>
            <option value="">Todos</option>
            {data.bancos.map(b=><option key={b.id} value={b.id}>{b.nome}</option>)}
          </select>
        </label>
        <label style={{fontSize:11,color:D.text3}}>Tipo
          <select value={tipoFiltro} onChange={e=>setTipoFiltro(e.target.value)} style={{marginTop:4}}>
            <option value="">Receitas + Despesas</option>
            <option value="receita">Só receitas</option>
            <option value="despesa">Só despesas</option>
          </select>
        </label>
        <label style={{fontSize:11,color:D.text3}}>Categoria
          <select value={catFiltro} onChange={e=>setCatFiltro(e.target.value)} style={{marginTop:4}}>
            <option value="">Todas</option>
            {catsDisponiveis.map(c=><option key={c} value={c}>{c}</option>)}
          </select>
        </label>
      </div>
      <div style={{display:"flex",gap:8,marginTop:12,flexWrap:"wrap"}}>
        <Btn color={D.green} onClick={baixarCSV} sm>⬇️ Baixar CSV (Excel)</Btn>
        <Btn color={D.blue} outline sm onClick={imprimir}>🖨 Imprimir / PDF</Btn>
      </div>
    </Card>

    <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(130px,1fr))",gap:10}}>
      <MetricCard label="Receitas" value={fmtM(totR,currency)} color={D.green}/>
      <MetricCard label="Despesas" value={fmtM(totD,currency)} color={D.red}/>
      <MetricCard label="Saldo" value={fmtM(totR-totD,currency)} color={totR-totD>=0?D.green:D.red}/>
    </div>

    {catList.length>0&&<Card>
      <p style={{fontSize:13,fontWeight:700,color:D.text,marginBottom:8}}>Despesas por categoria</p>
      {catList.map(c=>{const pct=totD>0?(c.v/totD*100):0;return <div key={c.cat} style={{marginBottom:8}}>
        <div style={{display:"flex",justifyContent:"space-between",fontSize:12,marginBottom:3}}><span style={{color:D.text2}}>{c.cat}</span><span style={{fontWeight:600,color:D.text}}>{fmtM(c.v,currency)} <span style={{color:D.text3,fontWeight:400}}>({pct.toFixed(0)}%)</span></span></div>
        <div style={{background:D.bg3,borderRadius:4,height:5,overflow:"hidden"}}><div style={{width:pct+"%",background:D.red,height:5,borderRadius:4}}/></div>
      </div>;})}
    </Card>}

    {bancoList.length>0&&<Card>
      <p style={{fontSize:13,fontWeight:700,color:D.text,marginBottom:8}}>Movimentação por banco</p>
      {bancoList.map((b,i)=><div key={i} style={{display:"flex",justifyContent:"space-between",alignItems:"center",padding:"7px 0",borderBottom:i<bancoList.length-1?`1px solid ${D.border}`:"none",fontSize:12}}>
        <span style={{color:D.text2}}>🏦 {b.nome}</span>
        <div style={{display:"flex",gap:12}}><span style={{color:D.green}}>+{fmtM(b.r,currency)}</span><span style={{color:D.red}}>-{fmtM(b.d,currency)}</span></div>
      </div>)}
    </Card>}

    <Card>
      <p style={{fontSize:13,fontWeight:700,color:D.text,marginBottom:8}}>Lançamentos do período ({txs.length})</p>
      {txs.length===0&&<p style={{fontSize:12,color:D.text3}}>Nenhum lançamento com esses filtros.</p>}
      {txs.map(t=><div key={t.id} style={{display:"flex",justifyContent:"space-between",alignItems:"center",padding:"6px 0",borderBottom:`1px solid ${D.border}`,fontSize:12}}>
        <div style={{minWidth:0,flex:1}}><p style={{margin:0,color:D.text,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{t.descricao}</p><p style={{margin:0,fontSize:10,color:D.text3}}>{t.categoria} · {t.data} · {nomeBanco(t.bancoId)}</p></div>
        <span style={{fontWeight:700,color:t.tipo==="receita"?D.green:D.red,flexShrink:0,marginLeft:8}}>{t.tipo==="receita"?"+":"-"}{fmtM(t.valor,currency)}</span>
      </div>)}
    </Card>
  </div>;
}

// ── Error Boundary: mostra o erro na tela em vez de tela branca ───────────────
class ErrorBoundary extends Component{
  constructor(props){super(props);this.state={erro:null,info:null};}
  static getDerivedStateFromError(erro){return{erro};}
  componentDidCatch(erro,info){this.setState({info});try{console.error("App crash:",erro,info);}catch{}}
  render(){
    if(this.state.erro){
      const msg=this.state.erro?.message||String(this.state.erro);
      const stack=this.state.info?.componentStack||this.state.erro?.stack||"";
      return <div style={{minHeight:"100vh",background:"#0a0e1a",color:"#f1f5f9",padding:"24px",fontFamily:"system-ui,sans-serif"}}>
        <div style={{maxWidth:680,margin:"0 auto"}}>
          <h2 style={{color:"#ff4757",fontSize:18}}>⚠️ Ocorreu um erro no app</h2>
          <p style={{color:"#94a3b8",fontSize:13,marginTop:8}}>Os seus dados estão seguros. Tente o "Modo seguro" abaixo — ele recarrega o app numa tela simples. Se não resolver, tire um print desta tela e envie.</p>
          <div style={{display:"flex",gap:8,flexWrap:"wrap",margin:"12px 0"}}>
            <button onClick={()=>{try{location.reload();}catch{}}} style={{padding:"10px 16px",background:"#00d084",color:"#000",border:"none",borderRadius:8,fontWeight:700,cursor:"pointer"}}>🔄 Recarregar</button>
            <button onClick={()=>{try{const uid2=lsGet("session")?.user?.id;if(uid2)lsSet(kActiveProfile(uid2),"br");localStorage.setItem("force_tab","0");location.reload();}catch{}}} style={{padding:"10px 16px",background:"#3b82f6",color:"#fff",border:"none",borderRadius:8,fontWeight:700,cursor:"pointer"}}>🛡️ Modo seguro</button>
          </div>
          <pre style={{whiteSpace:"pre-wrap",wordBreak:"break-word",background:"#111827",border:"1px solid #1e2d4a",borderRadius:8,padding:"12px",fontSize:11,color:"#f59e0b",marginTop:8}}>{msg}</pre>
          <pre style={{whiteSpace:"pre-wrap",wordBreak:"break-word",background:"#111827",border:"1px solid #1e2d4a",borderRadius:8,padding:"12px",fontSize:10,color:"#64748b",marginTop:8,maxHeight:300,overflow:"auto"}}>{stack}</pre>
        </div>
      </div>;
    }
    return this.props.children;
  }
}

// ── App Principal ─────────────────────────────────────────────────────────────
function AppInner(){
  const [session,setSession]=useState(()=>lsGet("session"));
  // Link de "esqueci a senha": o GoTrue devolve #access_token=...&type=recovery
  // anexado na URL de redirect. Lido uma vez no boot; a hash é removida da
  // barra de endereço na hora (não fica exposta nem sobrevive a um reload).
  const [recoveryToken,setRecoveryToken]=useState(()=>{
    if(typeof window==="undefined"||!window.location.hash)return null;
    const params=new URLSearchParams(window.location.hash.slice(1));
    const t=params.get("access_token");
    if(params.get("type")!=="recovery"||!t)return null;
    try{history.replaceState(null,"",window.location.pathname+window.location.search);}catch{}
    return t;
  });
  const [postResetMsg,setPostResetMsg]=useState("");
  // Mantém o token vivo enquanto o app está aberto (o access dura ~1h; renova a cada 45 min)
  useEffect(()=>{
    if(!session?.refresh)return;
    const iv=setInterval(async()=>{const ns=await renovarSessao();if(ns)setSession(ns);},45*60*1000);
    return ()=>clearInterval(iv);
  },[session?.refresh]);
  // Push: registra e BUSCA ATUALIZAÇÃO do service worker a cada abertura
  // (sem isto, uma versão nova do sw.js pode demorar dias para chegar ao aparelho)
  useEffect(()=>{
    if(!("serviceWorker" in navigator))return;
    navigator.serviceWorker.register("/sw.js").then(r=>{try{r.update();}catch{}}).catch(()=>{});
  },[]);
  // Escopado por user_id (session já foi lida acima) — nunca lê o cache de OUTRA conta.
  const [allData,setAllData]=useState(()=>{const u=session?.user?.id;return u?motor.abrir(u):EMPTY_ALL;});
  const [syncing,setSyncing]=useState(false);
  const [profileId,setProfileId]=useState(()=>{const u=session?.user?.id;return(u&&lsGet(kActiveProfile(u)))||"br";});
  const [tab,setTab]=useState(0);
  const [mes,setMes]=useState(MES_ATUAL);
  const [grafico,setGrafico]=useState("barras");
  const [modalSal,setModalSal]=useState(false);const [salForm,setSalForm]=useState({});
  const [modalTransf,setModalTransf]=useState(false);const [transfForm,setTransfForm]=useState({});
  const [modalBk,setModalBk]=useState(null); // null | {loading} | {lista} | {erro}
  const [modalPush,setModalPush]=useState(false);const [ajuda,setAjuda]=useState(false);const [pushBusy,setPushBusy]=useState(false);
  const [projSal,setProjSal]=useState(()=>lsGet("proj_sal")||{}); // por perfil: incluir salário na projeção?
  const [catDet,setCatDet]=useState(null); // {cat,tipo} aberto no gráfico de pizza
  const saveTimer=useRef(null);
  const importRef=useRef(null);
  // Trava de segurança: só permite salvar no Supabase DEPOIS de carregar com sucesso.
  // Evita que uma leitura falha (ex: Supabase acordando da pausa) sobrescreva dados bons com vazio.
  const loadOk=useRef(false);
  // Quantas vezes a nuvem já respondeu nesta sessão. As rotinas automáticas
  // (recorrência, foto mensal) esperam por isto: rodando antes, elas editavam
  // o cache velho e ele era empurrado por cima do que outro aparelho salvou.
  const [carregado,setCarregado]=useState(0);
  const [conferindo,setConferindo]=useState(false),irPara=useRef(null),[pedidoBanco,setPedidoBanco]=useState(null);
  // Abre a revisão dos lançamentos do banco na aba Lançamentos do Brasil
  const revisarBanco=(lanc,conta)=>{setPedidoBanco({lanc,conta});if(profileId==="br")setTab(2);else{irPara.current=2;setProfileId("br");}window.scrollTo(0,0);};
  const [tour,setTour]=useState(null),[subInv,setSubInv]=useState(null);
  // leva ao país, à aba e à visão do passo; não mexe em dado nenhum
  const irAoPasso=p=>{if(p.sub)setSubInv({v:p.sub});if(p.pais&&p.pais!==profileId){irPara.current=p.aba;setProfileId(p.pais);}else if(p.aba!==null)setTab(p.aba);};
  // o que já foi visto fica no perfil: visto no computador, não reaparece no celular
  const verNovidades=ids=>editarTudo(all=>{const v=marcarVistas(all.br?.novidadesVistas,ids);return JSON.stringify(v)===JSON.stringify(all.br?.novidadesVistas||[])?all:{...all,br:{...all.br,novidadesVistas:v}};});
  const banco={...useBanco(session?.user?.id,carregado>0,allData.br?.bancoConexoes),revisar:revisarBanco,conferir:id=>setConferindo(id)};
  const [recDepois,setRecDepois]=useState(false);const [recFora,setRecFora]=useState(()=>new Set()); // recorrentes a confirmar: adiado / desmarcados
  const [diaHoje,setDiaHoje]=useState(hojeLocal);
  const [estadoSync,setEstadoSync]=useState("");
  const agendarSave=(ms=1200)=>{
    const id=session?.user?.id;if(!id||!loadOk.current)return; // sem nuvem: fica pendente no aparelho
    clearTimeout(saveTimer.current);
    saveTimer.current=setTimeout(()=>salvarNuvem(id).catch(()=>{}),ms);
  };
  // ÚNICO caminho de edição de allData: guarda no aparelho na hora e agenda a nuvem
  const editarTudo=fn=>setAllData(all=>{
    const novo=fn(all);
    if(novo===all)return all;
    if(session?.user?.id){motor.registrar(session.user.id,novo);agendarSave();}
    return novo;
  });
  useEffect(()=>{
    const fn=e=>setEstadoSync(e);_estadoOuvintes.add(fn);
    // A nuvem trouxe novidade de outro aparelho: aplica SEM perder o que foi
    // digitado aqui enquanto ela respondia
    _aoMesclar=(id,antes,junto)=>{
      if(lsGet("session")?.user?.id!==id)return;
      setAllData(cur=>{const novo=cur===antes?junto:mesclar3(antes,cur,junto);motor.ajustar(id,novo);return novo;});
    };
    try{navigator.storage?.persist?.();}catch{}    // pede ao navegador para não descartar os dados
    // Saindo do app: manda já, sem esperar o atraso. Se não der tempo, a marca
    // de pendente garante o envio na próxima abertura.
    const saindo=()=>{const id=lsGet("session")?.user?.id;if(id&&loadOk.current&&motor.temPendente(id)){clearTimeout(saveTimer.current);salvarNuvem(id).catch(()=>{});}};
    const vis=()=>{
      if(document.visibilityState==="hidden"){saindo();return;}
      const n=new Date();
      if(n.getMonth()!==MES_ATUAL||n.getFullYear()!==ANO_ATUAL){location.reload();return;} // virou o mês com o app aberto
      setDiaHoje(hojeLocal());
    };
    document.addEventListener("visibilitychange",vis);window.addEventListener("pagehide",saindo);
    return()=>{_estadoOuvintes.delete(fn);_aoMesclar=()=>{};document.removeEventListener("visibilitychange",vis);window.removeEventListener("pagehide",saindo);};
  },[]);
  const vigiaLigado=useRef(false);
  useEffect(()=>{
    if(vigiaLigado.current)return;vigiaLigado.current=true;
    iniciarVigiaDeSalvamento(()=>lsGet("session")?.user?.id||null);
  },[]);
  const [saveErro,setSaveErroUI]=useState("");
  useEffect(()=>{const fn=m=>setSaveErroUI(m);_saveErroOuvintes.add(fn);setSaveErroUI(_saveErroGlobal);return()=>_saveErroOuvintes.delete(fn);},[]);
  const [syncErro,setSyncErro]=useState(false);
  const [syncEsgotado,setSyncEsgotado]=useState(false); // true depois de MAX_TENTATIVAS falhas seguidas — para de tentar sozinho
  const [cambio,setCambio]=useState(null);          // {brl,usd,aud} valor de cada moeda em BRL
  const [moedaCons,setMoedaCons]=useState(()=>lsGet("moeda_cons")||"BRL"); // moeda de exibição do consolidado
  const [cambioErro,setCambioErro]=useState(false);

  // Busca câmbio uma vez ao entrar (e quando pedir)
  async function carregarCambio(){
    setCambioErro(false);
    try{
      const r=await fetch(`${WORKER}/cambio`);
      const d=await r.json();
      if(d&&d.usd&&d.aud){setCambio(d);}else{setCambioErro(true);}
    }catch{setCambioErro(true);}
  }
  useEffect(()=>{if(session)carregarCambio();},[session]);

  // Patrimônio de UM perfil na sua própria moeda
  function patrimonioPerfil(pid){
    const d=allData[pid]||{};
    const bancos=Array.isArray(d.bancos)?d.bancos:[];
    const txs=Array.isArray(d.transacoes)?d.transacoes:[];
    const invs=Array.isArray(d.investimentos)?d.investimentos:[];
    const totB=bancos.reduce((a,b)=>{const t=txs.filter(x=>x.bancoId===b.id);return a+(b.saldoInicial||0)+t.filter(x=>x.tipo==="receita").reduce((s,x)=>s+x.valor,0)-t.filter(x=>x.tipo==="despesa").reduce((s,x)=>s+x.valor,0);},0);
    const totI=invs.reduce((a,b)=>a+valorMercado(b),0);
    return totB+totI+totalSuper(d.supers)+totalBens(d.bens).liquido;
  }

  // Converte um valor da moeda de origem para a moeda de destino usando o câmbio (base BRL)
  const converte=(valor,de,para)=>converteMoeda(valor,de,para,cambio); // testado em calc.mjs

  // Patrimônio consolidado dos 3 perfis na moeda escolhida
  function patrimonioConsolidado(){
    if(!cambio)return null;
    let total=0;
    for(const p of PROFILES){total+=converte(patrimonioPerfil(p.id),p.id,moedaCons)||0;}
    return total;
  }

  // Puxa a nuvem periodicamente enquanto o app fica aberto — sem isto, um
  // lançamento feito noutro aparelho só apareceria aqui se você recarregasse a
  // página manualmente. Nunca pisa em cima de edição local recente ou não
  // confirmada (a proteção "local vence" continua valendo).
  useEffect(()=>{
    if(!session)return;
    let cancelado=false;
    async function puxar(){
      if(cancelado||!loadOk.current||document.visibilityState==="hidden")return;
      const id=lsGet("session")?.user?.id;if(!id)return;
      // Consulta só o carimbo (~200 bytes); o payload completo só vem se outro
      // aparelho salvou, e aí é JUNTADO ao local, nunca trocado por ele.
      try{await motor.sincronizar(id);}catch(e){console.log("[puxar] ERRO:",e?.message||e);}
    }
    const iv=setInterval(puxar,25000);
    const aoFoco=()=>{if(document.visibilityState==="visible")puxar();};
    document.addEventListener("visibilitychange",aoFoco);
    window.addEventListener("focus",puxar);
    return()=>{cancelado=true;clearInterval(iv);document.removeEventListener("visibilitychange",aoFoco);window.removeEventListener("focus",puxar);};
  },[session?.token]);

  // Auditoria de cadastro, uma vez por boot. O selo na lista só aparece se
  // você abrir a aba certa; este log faz um caso futuro (vindo de import,
  // restauração de backup ou merge entre aparelhos) aparecer sozinho, sem
  // depender de eu estar olhando o lugar exato.
  const audDone=useRef(false);
  useEffect(()=>{
    if(!session||audDone.current||!allData)return;
    audDone.current=true;
    let total=0;const porPerfil={};
    for(const pid of Object.keys(allData)){
      const p=allData[pid];if(!p||typeof p!=="object")continue;
      const ruins=(p.investimentos||[]).map(i=>({i,e:validaInvestimento(i)})).filter(x=>x.e);
      if(ruins.length){porPerfil[pid]=ruins.map(x=>`${x.i.ticker||x.i.descricao||x.i.id} (${x.i.tipo}): ${x.e.campo}`);total+=ruins.length;}
    }
    if(total)console.warn(`[cadastro] ${total} investimento(s) em estado impossível:`,porPerfil);
    else console.log("[cadastro] auditoria ok — nenhum investimento em estado impossível");

    // Proventos: mesma lógica do B3. Provento inválido NÃO é cosmético — ele
    // soma na série, na média e no yield. E o saveDiv só protege quem digita:
    // import, restauração de backup e merge entre aparelhos não passam por lá.
    let ruins=0;const porPerfilP={};
    for(const pid of Object.keys(allData)){
      const p=allData[pid];if(!p||typeof p!=="object")continue;
      const maus=(p.dividendos||[]).map(d=>({d,e:validaProvento(d,{hoje:new Date()})})).filter(x=>x.e);
      if(maus.length){porPerfilP[pid]=maus.map(x=>`${x.d.ticker||x.d.id}: ${x.e.campo}`);ruins+=maus.length;}
    }
    if(ruins)console.warn(`[proventos] ${ruins} provento(s) inválido(s):`,porPerfilP);
    else console.log("[proventos] auditoria ok — nenhum provento inválido");
  },[session,allData]);

  // Migração de fonte + limpeza do dy em fração. Roda ANTES de qualquer
  // gravação: a trava do sanitizarParaNuvem remove dado de mercado sem
  // `fonteCotacao`, e sem esta passada os 22 ativos existentes perderiam preço
  // (medido no dry-run de 25/08/2026: 22 reprovariam, 0 depois da migração).
  // "legado" é honesto — não sabemos se veio do Worker ou do modelo.
  //
  // Os `dy` em fração NÃO são convertidos ×100: o valor veio de fonte não
  // confiável, e multiplicar preservaria um número inventado só porque ele
  // parece plausível. São APAGADOS e voltam da fonte nova quando houver.
  const migDone=useRef(false);
  useEffect(()=>{
    if(!session||migDone.current||!allData||!loadOk.current)return;
    migDone.current=true;
    editarTudo(all=>{
      const {marcado,n}=marcaFonteLegado(all);
      const {limpo,n:limpos}=limpaDyDeFonteDuvidosa(marcado);
      if(!n&&!limpos)return all;
      console.log(`[fonte] migração: ${n} ativo(s) marcados como "legado", ${limpos} dy de fonte duvidosa apagado(s)`);
      return limpo;
    });
  },[session,allData,carregado]);

  // Backfill do vínculo provento→ativo (uma vez, idempotente). Registros
  // anteriores ao Bloco 4 não têm `investimentoId` e casam só por ticker, o que
  // quebra com ticker reaproveitado ou duas posições do mesmo papel.
  const bfDone=useRef(false);
  useEffect(()=>{
    if(!session||bfDone.current||!allData||!loadOk.current)return;
    const pid=profileId,p=allData[pid];
    if(!p||!(p.dividendos||[]).some(d=>d&&!d.investimentoId))return;
    bfDone.current=true;
    setData(d=>{
      const {dividendos,n}=backfillVinculoProvento(d.dividendos,d.investimentos);
      if(!n)return d;
      console.log(`[proventos] backfill: ${n} vínculo(s) preenchido(s) em ${pid}`);
      return {...d,dividendos};
    });
  },[session,allData,profileId,carregado]);

  // Fila de fotos de NF → Storage. Sobe o que estiver pendente e grava o
  // `nfPath` de volta na transação. Duas origens alimentam esta fila:
  //  1. anexo novo cujo upload falhou (offline) — a foto nunca entra no perfil;
  //  2. base64 que a trava do sanitizarParaNuvem barrou, ou que já estava na nuvem
  //     gravado por uma versão anterior do app: aba antiga deixada aberta,
  //     outro aparelho que ainda não recarregou, ou import de um export legado.
  //     Este efeito carrega, sobe e limpa — é a auto-cura, e o mesmo caminho
  //     que migra qualquer `nfImg` legado que apareça.
  //     ⚠️ NÃO é o service worker: public/sw.js é só push, sem handler de
  //     fetch e sem cache, então ele nunca serve bundle velho. Uma versão
  //     anterior desta linha afirmava o contrário — errado, e escrito sem ler
  //     o arquivo.
  useEffect(()=>{
    if(!session)return;
    let cancelado=false,rodando=false;
    async function escoar(){
      if(cancelado||rodando||!loadOk.current)return;
      rodando=true;
      try{
        const {ok,falhou}=await drenar(session.user.id);
        if(falhou.length)console.warn("[nf] upload pendente falhou:",falhou);
        if(cancelado||!ok.length)return;
        editarTudo(all=>{
          const novo={...all};
          for(const {perfil,txId,nfPath} of ok){
            const p=novo[perfil];if(!p||typeof p!=="object")continue;
            novo[perfil]={...p,transacoes:(p.transacoes||[]).map(t=>
              t&&String(t.id)===String(txId)?{...t,nfPath,nfPendente:false,nfImg:null}:t)};
          }
          return novo;
        });
      }catch(e){console.warn("[nf] fila:",e?.message||e);}
      finally{rodando=false;}
    }
    escoar();
    const iv=setInterval(escoar,60000);
    window.addEventListener("online",escoar);
    return()=>{cancelado=true;clearInterval(iv);window.removeEventListener("online",escoar);};
  },[session?.token]);

  useEffect(()=>{
    if(!session) return;
    loadOk.current=false;
    setSyncErro(false);
    setSyncEsgotado(false); // sessão/token novo — recomeça do zero
    let cancelado=false;
    let timer=null;
    // Espelha syncEsgotado, mas lido/escrito por variável de closure comum
    // (igual cancelado/timer/tentativa) — NÃO por state. `retomar` e `tentar`
    // são definidos uma única vez por efeito; se dependessem do state
    // syncEsgotado aqui dentro, leriam pra sempre o valor de quando o efeito
    // montou (closure obsoleto) e o teto de tentativas não bloquearia nada
    // vindo de foco/online (bug real, achado em 19/07/2026).
    let esgotado=false;
    const ESPERAS=[3000,8000,20000,30000]; // reconexão automática: 3s→8s→20s→30s (repete)
    const MAX_TENTATIVAS=20; // depois disso, para de tentar sozinho — pede reload em vez de martelar a nuvem pra sempre
    let tentativa=0;
    async function tentar(){
      if(cancelado)return;
      setSyncing(true);
      try{
        let sess=lsGet("session")||session;
        // Renova o token SÓ quando está velho (>45 min) — na maioria das
        // aberturas isso poupa uma viagem de rede inteira (sincroniza mais rápido)
        if(sess.refresh&&(Date.now()-(sess.ts||0))>45*60*1000){
          const ns=await renovarSessao();
          if(ns){sess=ns;setSession(ns);}
        }
        // Junta aparelho e nuvem (e envia o que estava pendente daqui)
        const tudo=await motor.sincronizar(sess.user.id);
        if(cancelado)return;
        loadOk.current=true;_pendenteDeSalvar=false;setSaveErro("");
        setCarregado(n=>n+1);
        if(tudo&&Object.values(tudo).some(p=>p&&(p.transacoes?.length||p.investimentos?.length||p.bancos?.length))){
          backupAutomatico(tudo);      // 1×/dia, silencioso
          sincronizarAgendaPush(tudo); // push: agenda dos próximos 7 dias
        }
        setSyncErro(false);
        setSyncing(false);
      }catch(erro){
        if(cancelado)return;
        // Falhou (rede/Supabase instável). Nada é sobrescrito, os dados ficam
        // no aparelho, e a reconexão é AUTOMÁTICA — sem precisar recarregar.
        // Log real do erro (achado em 19/07/2026: o catch mudo escondia até
        // o status HTTP, impossível diagnosticar qualquer vazamento/loop depois).
        console.error("[tentar] falha ao sincronizar:",erro?.status,erro?.message||erro);
        setSyncErro(true);
        loadOk.current=false;
        setSyncing(false);
        const espera=ESPERAS[Math.min(tentativa,ESPERAS.length-1)];
        tentativa++;
        if(tentativa>=MAX_TENTATIVAS){
          esgotado=true; // bloqueia retomar() de verdade — ver comentário acima
          setSyncEsgotado(true); // só pra UI
          return; // desiste de tentar sozinho — só reload ou nova sessão recomeça (backoff intocado até aqui)
        }
        timer=setTimeout(tentar,espera);
      }
    }
    const retomar=()=>{if(!cancelado&&!loadOk.current&&!esgotado){if(timer)clearTimeout(timer);tentar();}};
    const aoVisivel=()=>{if(document.visibilityState==="visible")retomar();};
    window.addEventListener("online",retomar);
    document.addEventListener("visibilitychange",aoVisivel);
    tentar();
    return ()=>{cancelado=true;if(timer)clearTimeout(timer);window.removeEventListener("online",retomar);document.removeEventListener("visibilitychange",aoVisivel);};
  },[session?.token]);

  async function ativarPush(){
    setPushBusy(true);
    try{
      if(!("serviceWorker" in navigator)||!("PushManager" in window)){alert("Este navegador não suporta push. No iPhone: instale o app na Tela de Início (Compartilhar → Adicionar à Tela de Início) e abra por lá (iOS 16.4+)." );return;}
      const reg=await navigator.serviceWorker.register("/sw.js");
      const perm=await Notification.requestPermission();
      if(perm!=="granted"){alert("Permissão negada. Ative nas Ajustes/Configurações do navegador.");return;}
      const sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:_b64uToU8(VAPID_PUBLIC)});
      const j=sub.toJSON();
      await com401(t=>fetch(`${SUPA_URL}/rest/v1/push_subscriptions`,{method:"POST",headers:{...supa.ah(t),"Prefer":"resolution=merge-duplicates"},body:JSON.stringify({endpoint:j.endpoint,p256dh:j.keys?.p256dh||null,auth:j.keys?.auth||null})}).then(r=>{if(!r.ok){const e=new Error("sub "+r.status);e.status=r.status;throw e;}}));
      lsSet("push_on",true);
      sincronizarAgendaPush(allData);
      alert("🔔 Notificações ativadas neste aparelho!");
    }catch(e){alert("Não consegui ativar: "+(e?.message||e));}
    finally{setPushBusy(false);}
  }
  async function testarPush(){
    setPushBusy(true);
    try{
      const t=lsGet("session")?.token;
      const r=await fetch(`${WORKER}/push-test`,{method:"POST",headers:{"Authorization":`Bearer ${t}`}});
      const d=await r.json().catch(()=>({}));
      if(!r.ok)throw new Error(d?.error?.message||("HTTP "+r.status));
      alert(`Enviado para ${d.enviados??"?"} aparelho(s). A notificação deve chegar em segundos — se o app estiver aberto em primeiro plano, alguns sistemas não a exibem: bloqueie a tela e aguarde.`);
    }catch(e){alert("Teste falhou: "+(e?.message||e));}
    finally{setPushBusy(false);}
  }

  async function abrirBackups(){
    setModalBk({loading:true});
    try{const lista=await com401(t=>supa.backupList(t));setModalBk({lista:lista||[]});}
    catch{setModalBk({erro:true});}
  }
  async function restaurarBackup(b){
    const quando=new Date(b.created_at).toLocaleString("pt-BR");
    if(!window.confirm(`Restaurar o backup de ${quando}?\n\nOs dados atuais serão substituídos (um backup de segurança do estado atual é criado antes). As fotos de NF atuais são preservadas.`))return;
    try{
      const bkp=await com401(t=>supa.backupGet(t,b.id));
      if(!bkp){alert("Este backup está vazio ou não pôde ser lido.");return;}
      try{await com401(t=>supa.backupInsert(t,semFotos(allData)));}catch{}
      const restaurado=mesclarFotos(bkp,allData);
      editarTudo(()=>restaurado);
      setModalBk(null);
      alert("✅ Backup restaurado.");
    }catch{alert("Erro ao restaurar. Tente novamente.");}
  }

  // Transferência entre países: cria as duas pernas (e a taxa) de uma vez,
  // nos DOIS perfis, pelo mesmo caminho do setData (editarTudo).
  function fazerTransferencia(){
    const de=transfForm.de,para=transfForm.para;
    const vEnv=parseFloat(transfForm.valorEnviado)||0;
    const vRec=parseFloat(transfForm.valorRecebido)||0;
    const taxa=parseFloat(transfForm.taxa)||0;
    if(!de||!para||de===para){alert("Escolha países de origem e destino diferentes.");return;}
    if(vEnv<=0||vRec<=0){alert("Preencha o valor enviado e o valor recebido.");return;}
    const dt=transfForm.data||hojeLocal();
    const labelDe=PROFILES.find(p=>p.id===de)?.label||de;
    const labelPara=PROFILES.find(p=>p.id===para)?.label||para;
    const obs=transfForm.descricao?` — ${transfForm.descricao}`:"";
    const transfId=uid();
    editarTudo(all=>{
      const pDe={...(all[de]||{...EMPTY})},pPara={...(all[para]||{...EMPTY})};
      const txsDe=[...(pDe.transacoes||[]),
        {id:uid(),tipo:"despesa",descricao:`Transf. → ${labelPara}${obs}`,valor:vEnv,categoria:"Transferência",data:dt,bancoId:transfForm.bancoDe||null,transfId},
        ...(taxa>0?[{id:uid(),tipo:"despesa",descricao:`Taxa de remessa → ${labelPara}`,valor:taxa,categoria:"Câmbio",data:dt,bancoId:transfForm.bancoDe||null,transfId}]:[])];
      const txsPara=[...(pPara.transacoes||[]),
        {id:uid(),tipo:"receita",descricao:`Transf. ← ${labelDe}${obs}`,valor:vRec,categoria:"Transferência",data:dt,bancoId:transfForm.bancoPara||null,transfId}];
      return {...all,[de]:{...pDe,transacoes:txsDe},[para]:{...pPara,transacoes:txsPara}};
    });
    setModalTransf(false);setTransfForm({});
  }

  function setData(upd){editarTudo(all=>{
    const prev=all[profileId]||{...EMPTY};
    const next=typeof upd==="function"?upd(prev):{...prev,...upd};
    return next===prev?all:{...all,[profileId]:next};
  });}
  function handleLogin(t,u,rt){
    const s={token:t,user:u,refresh:rt||null,ts:Date.now()};
    setSession(s);lsSet("session",s);
    // React não remonta o componente só porque a sessão mudou — sem isto, a
    // tela continuava mostrando allData da conta ANTERIOR até a sincronização
    // com a nuvem terminar (bug real, 16/07/2026). Troca já para o cache
    // DESTE usuário (ou vazio, se for a 1ª vez).
    const uid2=u?.id;
    setAllData(uid2?motor.abrir(uid2):EMPTY_ALL);
    setProfileId((uid2&&lsGet(kActiveProfile(uid2)))||"br");
  }
  async function handleLogout(){
    // O que ainda não subiu: tenta agora (até 6s). Se não der, NÃO apaga o cache
    // — ele é escopado por conta e sobe no próximo login. Antes, sair com
    // lançamento pendente o apagava sem aviso.
    const uidSai=session?.user?.id;
    clearTimeout(saveTimer.current);
    if(uidSai&&motor.temPendente(uidSai)&&loadOk.current)await Promise.race([salvarNuvem(uidSai).catch(()=>{}),new Promise(r=>setTimeout(r,6000))]);
    const ficaPendente=!!uidSai&&motor.temPendente(uidSai);
    if(ficaPendente&&!window.confirm("Há lançamentos que ainda não subiram para a nuvem.\n\nEles ficam guardados neste aparelho e sobem quando você entrar de novo com esta mesma conta. Sair mesmo assim?"))return;
    motor.fechar();
    // Logout local imediato — não trava se o Supabase estiver fora
    try{ if(session) supa.signOut(session.token).catch(()=>{}); }catch{}
    // Limpa o cache DESTA conta e a sessão, sempre — independente da resposta
    // do servidor (bug real, 16/07/2026: 403 no signOut deixava a tela antiga
    // no ar). Reload garante estado limpo (nada de allData velho em memória).
    try{
      const uid2=session?.user?.id;
      if(uid2){
        if(!ficaPendente){
          localStorage.removeItem(kAllProfiles(uid2));
          localStorage.removeItem(kAllProfilesTs(uid2));
          localStorage.removeItem(`sync_base:${uid2}`);
          localStorage.removeItem(`sync_pend:${uid2}`);
        }
        localStorage.removeItem(kBanco(uid2));
        localStorage.removeItem(kActiveProfile(uid2));
        // Chaves do Splitwise (kSwGrupos etc.) NÃO são limpas aqui de propósito
        // (decisão do Leo, 19/07/2026): o escopo por user_id já impede vazamento
        // entre contas — cada conta só lê a própria chave. Limpar no logout só
        // forçava reingressar pelo código toda vez, sem ganho de segurança.
      }
      // Chaves órfãs de antes dos fixes de 16-19/07/2026 (nunca escopadas por
      // user_id) — não são mais lidas por nenhum código atual, mas ainda
      // apareciam no DevTools de quem usou o app antes dessas datas.
      // sw_codigo é órfã ainda mais antiga (nome usado antes de virar sw_ativo).
      localStorage.removeItem("all_profiles");
      localStorage.removeItem("all_profiles_ts");
      localStorage.removeItem("active_profile");
      localStorage.removeItem("financas_data");
      localStorage.removeItem("sw_grupos");
      localStorage.removeItem("sw_ativo");
      localStorage.removeItem("sw_nome");
      localStorage.removeItem("sw_solicitado");
      localStorage.removeItem("sw_codigo");
      localStorage.removeItem("session");
      localStorage.removeItem("last_email");
    }catch{}
    window.location.reload();
  }
  useEffect(()=>{if(session?.user?.id)lsSet(kActiveProfile(session.user.id),profileId);setTab(irPara.current??0);irPara.current=null;},[profileId,session?.user?.id]);

  // Recorrentes vencidos: só PROPÕE. Nada entra nos dados sem o toque do Leo
  // (pedido dele, 28/12/2026: lançamento automático atropela correção manual).
  // Recalcula a cada mudança: o que ele lançar à mão some da lista sozinho.
  const recPend=useMemo(()=>{
    if(!session||!carregado)return [];
    const out=[];
    for(const {id:pid} of PROFILES){
      const p=allData[pid];if(!Array.isArray(p?.recorrencias))continue;
      let txs=Array.isArray(p.transacoes)?p.transacoes:[];
      for(const rec of p.recorrencias){
        if(!rec?.id)continue;
        for(const data of pendentesRecorrencia(rec,txs,diaHoje)){
          // id previsível: se dois aparelhos lançarem a mesma, a junção vê uma só
          const t={id:`rec_${rec.id}_${data}`,tipo:rec.tipo,descricao:rec.descricao,valor:rec.valor,categoria:rec.categoria,data,bancoId:rec.bancoId||null,recorrenciaId:rec.id};
          out.push({pid,t});txs=[...txs,t];
        }
      }
    }
    return out;
  },[session,carregado,diaHoje,...PROFILES.flatMap(p=>[allData[p.id]?.recorrencias,allData[p.id]?.transacoes])]);
  // Automático: `recAuto` = dia em que foi LIGADO (null = desligado), igual nos 3
  // perfis e sincronizado. Só entra sozinho o que vence desse dia em diante; o
  // que já estava atrasado continua pedindo confirmação. Enquanto uma
  // recorrência tiver atrasado sem resposta, as novas dela esperam: lançar a
  // nova moveria `ultimoLanc` e a atrasada sumiria da lista sem ninguém decidir.
  // Versão nova publicada com a página aberta: avisa (não recarrega sozinho,
  // para não apagar um formulário pela metade). index.html tem ~1KB.
  const [versaoNova,setVersaoNova]=useState(false);
  useEffect(()=>{
    const minha=document.querySelector('script[type="module"][src*="/assets/index-"]')?.getAttribute("src");
    if(!minha)return;                              // ambiente de desenvolvimento
    const ver=async()=>{
      if(document.visibilityState==="hidden")return;
      try{const r=await fetch("/?v="+Date.now(),{cache:"no-store"});if(!r.ok)return;
        const m=(await r.text()).match(/\/assets\/index-[\w-]+\.js/);if(m&&!minha.endsWith(m[0]))setVersaoNova(true);}catch{}
    };
    const iv=setInterval(ver,10*60*1000);document.addEventListener("visibilitychange",ver);
    return()=>{clearInterval(iv);document.removeEventListener("visibilitychange",ver);};
  },[]);
  const recAuto=PROFILES.map(p=>allData[p.id]?.recAuto).find(Boolean)||null;
  const {recAutos,recLista}=separarRecorrentes(recPend,recAuto);
  const [recFeitos,setRecFeitos]=useState([]);
  useEffect(()=>{
    if(!recAutos.length||!loadOk.current)return;
    gravarRecorrentes(recAutos,recAutos);
    setRecFeitos(f=>[...f,...recAutos.filter(x=>!f.some(y=>y.t.id===x.t.id))]);
  },[recPend,recAuto]);
  function ligarRecAuto(liga){
    editarTudo(all=>{const out={...all};for(const {id} of PROFILES)if(out[id])out[id]={...out[id],recAuto:liga?hojeLocal():null};return out;});
  }
  // Lança os marcados e dá os desmarcados por resolvidos (não voltam a aparecer)
  function resolverRecorrentes(lancar){
    gravarRecorrentes(recLista.filter(x=>lancar&&!recFora.has(x.t.id)),recLista);
    setRecFora(new Set());
  }
  // `resolvidos` inclui os recusados: avança ultimoLanc para não voltarem
  function gravarRecorrentes(meus,resolvidos){
    editarTudo(all=>{
      const out={...all};
      for(const pid of new Set(resolvidos.map(x=>x.pid))){
        const p=out[pid];if(!p)continue;
        const tem=new Set((p.transacoes||[]).map(t=>t.id)),ult={};
        for(const x of resolvidos)if(x.pid===pid&&(!ult[x.t.recorrenciaId]||x.t.data>ult[x.t.recorrenciaId]))ult[x.t.recorrenciaId]=x.t.data;
        out[pid]={...p,transacoes:[...(p.transacoes||[]),...meus.filter(x=>x.pid===pid&&!tem.has(x.t.id)).map(x=>x.t)],
          recorrencias:(p.recorrencias||[]).map(r=>ult[r.id]?{...r,ultimoLanc:ult[r.id]}:r)};
      }
      return out;
    });
  }

  const snapDone=useRef(false);
  useEffect(()=>{
    snapDone.current=false;
  },[profileId]);
  useEffect(()=>{
    if(!session||!carregado||snapDone.current)return;
    const prof=allData[profileId];
    if(!prof)return;
    const t=setTimeout(()=>{
      if(snapDone.current)return;
      const p=allData[profileId];if(!p)return;
      const hojeD=new Date();
      const mesKey=`${hojeD.getFullYear()}-${String(hojeD.getMonth()+1).padStart(2,"0")}`;
      const tB=(p.bancos||[]).reduce((acc,b)=>{const txs=(p.transacoes||[]).filter(t=>t.bancoId===b.id);return acc+(b.saldoInicial||0)+txs.filter(t=>t.tipo==="receita").reduce((a,x)=>a+x.valor,0)-txs.filter(t=>t.tipo==="despesa").reduce((a,x)=>a+x.valor,0);},0);
      const tI=soAtivos(p.investimentos).reduce((a,b)=>a+valorMercado(b),0);
      const pat=Math.round((tB+tI+totalSuper(p.supers))*100)/100;
      const hist=p.historico||[];
      const existente=hist.find(h=>h.mes===mesKey);
      if(existente&&existente.ativos&&Math.abs((existente.patrimonio||0)-pat)<0.01){snapDone.current=true;return;}
      // `em` = dia em que a foto foi TIRADA (11/08/2026). O mês não basta: o
      // snapshot é gravado ao abrir o app, tipicamente no meio ou fim do mês, e
      // sem essa data ganhoAcoesEntreSnapshots desconta aportes desde o dia 1 e
      // subtrai duas vezes o que já está dentro da base. Quem ler DEVE tratar a
      // ausência do campo como caso explícito — nunca assumir dia 1.
      const emStr=`${hojeD.getFullYear()}-${String(hojeD.getMonth()+1).padStart(2,"0")}-${String(hojeD.getDate()).padStart(2,"0")}`;
      // ⚠️ TUDO recalculado DE DENTRO do updater, a partir de `d` (o estado
      // ATUAL do perfil), não do `p` que veio do closure. Era essa a origem da
      // perda: o array era montado com o histórico capturado 3s antes e
      // gravado por cima do atual, apagando fotos que a nuvem tinha trazido
      // nesse intervalo. O `p` do closure ainda entra na união como segunda
      // lista — se ele tiver um mês que o atual não tem, o mês sobrevive.
      setData(d=>{
        const bancos=d.bancos||[],txs0=d.transacoes||[];
        const tBd=bancos.reduce((acc,b)=>{const txs=txs0.filter(t=>t.bancoId===b.id);return acc+(b.saldoInicial||0)+txs.filter(t=>t.tipo==="receita").reduce((a,x)=>a+x.valor,0)-txs.filter(t=>t.tipo==="despesa").reduce((a,x)=>a+x.valor,0);},0);
        const vivos=soAtivos(d.investimentos);
        const tId=vivos.reduce((a,b)=>a+valorMercado(b),0);
        const foto={mes:mesKey,em:emStr,patrimonio:Math.round((tBd+tId+totalSuper(d.supers))*100)/100,super:totalSuper(d.supers),
          bancos:Math.round(tBd*100)/100,investimentos:Math.round(tId*100)/100,
          ativos:vivos.map(i=>({id:i.id,ticker:i.ticker||null,descricao:i.descricao||null,quantidade:i.quantidade||null,valorAtual:Math.round(valorMercado(i)*100)/100}))};
        return {...d,historico:mesclarSnapshot([d.historico,hist],foto)};
      });
      snapDone.current=true;
    },3000);
    return()=>clearTimeout(t);
  },[profileId,session,carregado]);

  // Decisão (08/08/2026): o export leva só `nfPath`, NUNCA base64. Ele é backup
  // dos dados financeiros; foto de NF é anexo e fica no Storage. O guard abaixo
  // é redundante enquanto a trava do sanitizarParaNuvem funcionar — e é exatamente
  // por isso que fica: se alguém furar a trava, o arquivo exportado não vira o
  // veículo de volta (foi um export de 28/06 que documentou o incidente).
  function exportar(){const p={version:5,exportedAt:new Date().toISOString(),all_profiles:extraiFotosBase64(allData).limpo,watchlist_br:lsGet("watchlist_br")||[],watchlist_au:lsGet("watchlist_au")||[]};const b=new Blob([JSON.stringify(p,null,2)],{type:"application/json"});const u=URL.createObjectURL(b);const a=document.createElement("a");a.href=u;a.download=`financas_${new Date().toISOString().slice(0,10)}.json`;a.click();URL.revokeObjectURL(u);}
  // ⚠️ Import é a porta de entrada mais perigosa que existe: aceita um arquivo
  // ARBITRÁRIO. Os exports de 28-29/06/2026 no disco do Leo têm 2,82MB de
  // base64 dentro — importar um deles hoje recolocaria a foto em
  // `profiles.data` e recriaria o incidente de egress inteiro. Aqui o payload
  // passa pela MESMA trava antes de tocar localStorage, state ou nuvem.
  function importar(e){const file=e.target.files[0];if(!file)return;const r=new FileReader();r.onload=async ev=>{try{const p=JSON.parse(ev.target.result);if(!p.all_profiles){alert("Arquivo inválido.");return;}if(!window.confirm("Substituir todos os dados?"))return;
    const uid=session?.user?.id;
    const {limpo,fotos}=extraiFotosBase64(p.all_profiles);
    // enfileirar ANTES de descartar: um import antigo com foto não pode perdê-la
    if(fotos.length&&uid){try{await enfileirar(uid,fotos);}catch(err){alert(`Não consegui guardar ${fotos.length} foto(s) do arquivo (${err?.message||err}). Import cancelado para não perder as imagens.`);return;}}
    if(p.watchlist_br)lsSet("watchlist_br",p.watchlist_br);if(p.watchlist_au)lsSet("watchlist_au",p.watchlist_au);editarTudo(()=>limpo);
    alert(fotos.length?`✅ Dados restaurados! ${fotos.length} foto(s) de NF na fila de envio.`:"✅ Dados restaurados!");}catch{alert("Arquivo inválido.");}};r.readAsText(file);e.target.value="";}

  // Link de recovery tem prioridade sobre uma sessão já existente — o usuário
  // clicou no link com a intenção explícita de trocar a senha.
  if(recoveryToken)return <><style>{GS}</style><style>{GS2}</style><ResetPasswordScreen token={recoveryToken} onDone={m=>{setPostResetMsg(m);setRecoveryToken(null);}} onCancel={()=>setRecoveryToken(null)}/></>;
  if(!session)return <><style>{GS}</style><style>{GS2}</style><LoginScreen onLogin={handleLogin} initialMsg={postResetMsg}/></>;

  const temBanco=!!banco.r?.bancos,temUso=PROFILES.some(p=>allData[p.id]?.transacoes?.length>0); // conta vazia não tem "o que mudou"
  const novas=temUso?novidadesPara(allData.br?.novidadesVistas,{banco:temBanco}):[];
  const profile=PROFILES.find(p=>p.id===profileId);
  const currency=profile.currency;
  // Mescla com EMPTY e SANITIZA: garante que campos que devem ser array sejam array,
  // mesmo se vierem corrompidos do localStorage/nuvem. Evita crash de renderização.
  const data=(()=>{
    const raw={...EMPTY,...(allData[profileId]||{})};
    const arrayFields=["transacoes","faturas","investimentos","metas","bancos","supers","bens","orcamentos","regrasImportacao","gastoFora","recorrencias","dividendos","proventosAgendados","watchlist","alertas","historico","catD","catR"];
    for(const f of arrayFields){ if(!Array.isArray(raw[f])) raw[f]=Array.isArray(EMPTY[f])?[...EMPTY[f]]:[]; }
    if(typeof raw.aporteMensal!=="number") raw.aporteMensal=0;
    return raw;
  })();
  const catD=data.catD.length?data.catD:CAT_D_DEF,catR=data.catR.length?data.catR:CAT_R_DEF;

  const txMes=data.transacoes.filter(t=>mesDe(t.data)===mesKeyDe(ANO_ATUAL,mes));
  const {receitas:totR,despesas:totD}=totaisTransacoes(txMes); // testado em calc.mjs (exclui categorias internas)
  const totInv=soAtivos(data.investimentos).reduce((a,b)=>a+valorMercado(b),0);
  function saldoBanco(b){return saldoBancoCalc(b,data.transacoes);} // testado em calc.mjs
  const totBancos=data.bancos.reduce((a,b)=>a+saldoBanco(b),0);
  const totSuper=totalSuper(data.supers); // preso até a aposentadoria: patrimônio sim, saldo disponível não
  const rotPreso=[data.supers.some(s=>s.tipo!=="incolink")&&"Super",data.supers.some(s=>s.tipo==="incolink")&&"Redundancy"].filter(Boolean).join(" e ");
  // `patrimonioLiq` é só DINHEIRO e é o que vai para a foto mensal e o gráfico de evolução.
  // Bens entram apenas no total do topo: cadastrar um terreno não é ganho do mês.
  const patrimonioLiq=totBancos+totInv+totSuper,totBens=totalBens(data.bens),temBens=data.bens.length>0;
  const tiposI=TIPOS_INV.map(t=>({t,v:soAtivos(data.investimentos).filter(i=>i.tipo===t).reduce((a,b)=>a+valorMercado(b),0)})).filter(x=>x.v>0);
  const ultimos6=Array.from({length:6},(_,i)=>{const d=new Date(ANO_ATUAL,MES_ATUAL-5+i,1),m=d.getMonth(),a=d.getFullYear();const txs=data.transacoes.filter(t=>mesDe(t.data)===mesKeyDe(a,m)&&!CAT_INTERNAS.includes(t.categoria));const tt=totaisTransacoes(txs);return{label:MESES[m],r:tt.receitas,d:tt.despesas};});
  let acc=0;const lineData=ultimos6.map(d=>{acc+=d.r-d.d;return{label:d.label,v:acc};});
  const catPieD=catD.map((c,i)=>({label:c,cat:c,v:txMes.filter(t=>t.tipo==="despesa"&&t.categoria===c).reduce((a,b)=>a+b.valor,0),color:CORES[i%CORES.length]})).filter(x=>x.v>0).sort((a,b)=>b.v-a.v);
  const catPieR=catR.map((c,i)=>({label:c,cat:c,v:txMes.filter(t=>t.tipo==="receita"&&t.categoria===c).reduce((a,b)=>a+b.valor,0),color:CORES[i%CORES.length]})).filter(x=>x.v>0).sort((a,b)=>b.v-a.v);

  return <>
    <style>{GS}</style><style>{GS2}</style>
    <div style={{maxWidth:780,margin:"0 auto",padding:"0.75rem 1rem 4rem",minHeight:"100vh"}}>
      <div className="topo" style={{display:"flex",flexDirection:"column",gap:8,marginBottom:"0.75rem",padding:"0.65rem 0.8rem",background:"rgba(13,19,36,0.72)",backdropFilter:"blur(18px) saturate(1.3)",WebkitBackdropFilter:"blur(18px) saturate(1.3)",borderRadius:16,border:"1px solid rgba(148,163,184,0.14)",borderTop:"1px solid rgba(255,255,255,0.10)"}}>
        <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",width:"100%"}}>
          <div style={{display:"flex",alignItems:"center",gap:10}}>
          <img src="/logo.svg" alt="logo" style={{width:34,height:34,borderRadius:9,filter:`drop-shadow(0 0 8px ${D.green}66)`}}/>
          <div><p style={{margin:0,fontSize:15,fontWeight:800,color:D.text}}>Controle Financeiro</p>{syncing&&<p style={{margin:0,fontSize:10,color:D.green}}>● sincronizando...</p>}{!syncing&&syncEsgotado&&<p style={{margin:0,fontSize:10,color:D.red}}>⚠ Não foi possível sincronizar. Recarregue a página.</p>}{!syncing&&syncErro&&!syncEsgotado&&<p style={{margin:0,fontSize:10,color:D.gold}}>⚠ sem nuvem — suas alterações estão salvas no aparelho · reconectando…</p>}{!syncing&&!syncErro&&!saveErro&&estadoSync&&<p style={{margin:0,fontSize:10,color:estadoSync==="salvo"?D.text3:D.gold}}>{estadoSync==="salvo"?"✓ salvo na nuvem":"● salvando…"}</p>}{!syncing&&!syncErro&&saveErro&&<p style={{margin:0,fontSize:10,color:D.red}}>⚠ {saveErro}</p>}</div>
          </div>
          <button onClick={handleLogout} style={{padding:"5px 12px",borderRadius:16,fontSize:11,cursor:"pointer",background:D.red+"22",border:`1px solid ${D.red}44`,color:D.red,flexShrink:0}}>Sair</button>
        </div>
        <div style={{display:"flex",gap:6,alignItems:"center",flexWrap:"wrap",width:"100%",justifyContent:"space-between"}}>
          <div style={{display:"flex",gap:4,alignItems:"center"}}>
          {PROFILES.map(p=>{const aberto=mercadoAberto(p.id);const corBola=aberto===true?D.green:aberto===false?D.text3:"transparent";return <button key={p.id} onClick={()=>setProfileId(p.id)} title={aberto===true?"Mercado aberto":aberto===false?"Mercado fechado":""} style={{padding:"5px 9px",borderRadius:20,fontSize:12,cursor:"pointer",fontWeight:profileId===p.id?700:400,background:profileId===p.id?D.green:"transparent",color:profileId===p.id?"#000":D.text3,border:`1px solid ${profileId===p.id?D.green:D.border}`,display:"inline-flex",alignItems:"center",gap:6}}><span style={{width:7,height:7,borderRadius:"50%",background:corBola,boxShadow:aberto===true?`0 0 5px ${D.green}`:"none",flexShrink:0}}/>{p.label}</button>;})}
          </div>
          <div style={{display:"flex",gap:6,alignItems:"center"}}>
          <button title="Exportar dados (.json)" onClick={exportar} style={{padding:"5px 10px",borderRadius:16,fontSize:11,cursor:"pointer",background:"transparent",border:`1px solid ${D.border}`,color:D.text3}}>⬇️</button>
          <button title="Importar dados" onClick={()=>importRef.current.click()} style={{padding:"5px 10px",borderRadius:16,fontSize:11,cursor:"pointer",background:"transparent",border:`1px solid ${D.border}`,color:D.text3}}>⬆️</button>
          <button onClick={abrirBackups} title="Backups automáticos" style={{padding:"5px 10px",borderRadius:16,fontSize:11,cursor:"pointer",background:"transparent",border:`1px solid ${D.border}`,color:D.text3}}>🕒</button>
          <button onClick={()=>setModalPush(true)} title="Notificações" style={{padding:"5px 10px",borderRadius:16,fontSize:11,cursor:"pointer",background:"transparent",border:`1px solid ${D.border}`,color:D.text3}}>🔔</button>
          <button data-tour="botao-ajuda" onClick={()=>setAjuda(true)} title="Como usar o app" aria-label="Como usar o app" style={{padding:"5px 10px",borderRadius:16,fontSize:11,cursor:"pointer",background:"transparent",border:`1px solid ${D.border}`,color:D.text3}}>❓</button>
          <input ref={importRef} type="file" accept=".json" onChange={importar} style={{display:"none"}}/>
          </div>
        </div>
      </div>

      <nav className="abas" style={{marginBottom:"1rem",background:D.card,borderRadius:12,padding:4,border:`1px solid ${D.border}`}}>
        {TABS.map((t,i)=><button key={t} className="aba" onClick={()=>setTab(i)} style={{display:"flex",alignItems:"center",gap:3,borderRadius:9,cursor:"pointer",border:"none",background:tab===i?`linear-gradient(135deg,${D.green},#06b6d4)`:"transparent",color:tab===i?"#04120a":D.text3,fontWeight:tab===i?800:500,whiteSpace:"nowrap",flexShrink:0,boxShadow:tab===i?`0 2px 14px ${D.green}55`:"none"}}><span style={{fontSize:14}}>{TAB_ICONES[i]}</span><span>{t}</span></button>)}
      </nav>

      {(tab===2||tab===3)&&<div style={{display:"flex",alignItems:"center",gap:8,marginBottom:"1rem"}}>
        <span style={{fontSize:12,color:D.text3}}>Mês:</span>
        <select value={mes} onChange={e=>setMes(+e.target.value)} style={{width:"auto",padding:"5px 10px"}}>{MESES_OPC.map(i=><option key={i} value={i}>{rotuloMes(i)}</option>)}</select>
      </div>}

      {versaoNova&&<div style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:8,padding:"10px 14px",marginBottom:"1rem",borderRadius:12,border:`1px solid ${D.blue}66`,background:D.blue+"18"}}>
        <span style={{fontSize:12,color:D.text}}>Há uma versão nova do app.</span><Btn sm color={D.blue} onClick={()=>location.reload()}>Atualizar</Btn></div>}
      {!!carregado&&!tour&&novas.length>0&&<NovidadesCard lista={novas} aoMostrar={setTour} aoFechar={()=>verNovidades(novidadesPara(allData.br?.novidadesVistas,{banco:temBanco,max:99}).map(n=>n.id))}/>}
      {!!carregado&&session&&banco.r?.bancos&&Array.isArray(allData.br?.investimentos)&&!(tab===4&&profileId==="br")&&<AvisoBanco key={session.user?.id} r={banco.r} perfil={allData.br} editar={fn=>editarTudo(all=>({...all,br:fn(all.br)}))} userId={session.user?.id} revisar={revisarBanco}/>}
      {recFeitos.length>0&&<Card style={{border:`1px solid ${D.purple}55`,marginBottom:"1rem"}}>
        <p style={{margin:0,fontSize:13,fontWeight:700,color:D.text}}>🔄 Recorrentes lançados automaticamente</p>
        <div style={{maxHeight:140,overflowY:"auto",margin:"6px 0 8px"}}>{recFeitos.map(({pid,t})=><p key={pid+t.id} style={{margin:"2px 0",fontSize:12,color:D.text2}}>{t.data.split("-").reverse().join("/")} · {t.descricao||"Sem descrição"} · {fmtM(t.valor,PROFILES.find(p=>p.id===pid)?.currency)}</p>)}</div>
        <div style={{display:"flex",gap:8}}><Btn sm color={D.green} onClick={()=>setRecFeitos([])}>Ok</Btn>
          <Btn sm outline color={D.red} onClick={()=>{const ids=new Set(recFeitos.map(x=>x.t.id));editarTudo(all=>{const o={...all};for(const pid of new Set(recFeitos.map(x=>x.pid)))o[pid]={...o[pid],transacoes:(o[pid].transacoes||[]).filter(t=>!ids.has(t.id))};return o;});setRecFeitos([]);}}>Desfazer</Btn></div>
      </Card>}
      {recLista.length>0&&!recDepois&&(()=>{const n=recLista.filter(x=>!recFora.has(x.t.id)).length;return <Card style={{border:`1px solid ${D.purple}55`,marginBottom:"1rem"}}>
        <p style={{margin:0,fontSize:13,fontWeight:700,color:D.text}}>🔄 {recLista.length===1?"1 recorrente venceu":`${recLista.length} recorrentes venceram`} e não {recLista.length===1?"foi lançado":"foram lançados"}</p>
        <p style={{margin:"2px 0 6px",fontSize:11,color:D.text3}}>{recAuto?"Venceram antes de você ligar o automático, por isso peço confirmação.":"Nada é lançado sem você confirmar."}</p>
        <div style={{maxHeight:180,overflowY:"auto",marginBottom:8}}>{recLista.map(({pid,t})=>{const pf=PROFILES.find(p=>p.id===pid);return <label key={pid+t.id} style={{display:"flex",alignItems:"center",gap:8,padding:"4px 0",fontSize:12,color:D.text2,cursor:"pointer"}}>
          <input type="checkbox" checked={!recFora.has(t.id)} onChange={()=>setRecFora(f=>{const x=new Set(f);x.has(t.id)?x.delete(t.id):x.add(t.id);return x;})} style={{width:18,height:18,flexShrink:0}}/>
          <span style={{flex:1,minWidth:0}}>{t.data.split("-").reverse().join("/")} · {t.descricao||"Sem descrição"}</span><span style={{color:t.tipo==="receita"?D.green:D.red,fontWeight:600}}>{fmtM(t.valor,pf?.currency)}</span></label>;})}</div>
        <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
          <Btn sm disabled={!n} color={D.green} onClick={()=>resolverRecorrentes(true)}>Lançar {n}</Btn>
          <Btn sm outline color={D.text2} onClick={()=>setRecDepois(true)}>Agora não</Btn>
          <Btn sm outline color={D.red} onClick={()=>{if(window.confirm("Nenhum destes será lançado, e eles não aparecem mais aqui. Confirmar?"))resolverRecorrentes(false);}}>Não lançar nenhum</Btn>
        </div>
      </Card>;})()}
      {tab===0&&<div style={{display:"flex",flexDirection:"column",gap:"1rem"}}>
        <Card glow style={{border:`1px solid ${D.green}44`}}>
          <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:8,flexWrap:"wrap"}}><p style={{fontSize:10,color:D.text3,textTransform:"uppercase",letterSpacing:"1px",marginBottom:6}}>Patrimônio Líquido Total</p><select value={mes} onChange={e=>setMes(+e.target.value)} style={{width:"auto",padding:"4px 8px",fontSize:11,background:"rgba(255,255,255,0.05)"}}>{MESES_OPC.map(i=><option key={i} value={i}>{rotuloMes(i,true)}</option>)}</select></div>
          <p style={{textShadow:`0 0 26px ${D.green}55`,fontSize:"clamp(34px,7vw,44px)",fontWeight:800,color:D.green,textShadow:`0 0 20px ${D.green}66`}}>{fmtM(patrimonioLiq+totBens.liquido,currency)}</p>
          {temBens&&<p style={{fontSize:12,color:D.text2,margin:"4px 0 0",lineHeight:1.5}}>Dinheiro {fmtM(patrimonioLiq,currency)}{totBens.bens>0?` · bens ${fmtM(totBens.bens,currency)}`:""}{totBens.dividas>0?` · dívidas −${fmtM(totBens.dividas,currency)}`:""}</p>}
          <p style={{fontSize:11,color:D.text3,marginTop:4}}>{temBens?"Dinheiro = ":""}Bancos + Investimentos{totSuper>0?` + ${rotPreso}. Sem ${rotPreso}: ${fmtM(totBancos+totInv,currency)}`:""}</p>
        </Card>

        {(()=>{const cons=patrimonioConsolidado();const simbolo={BRL:"R$",AUD:"A$",USD:"US$"}[moedaCons];return <Card style={{border:`1px solid ${D.blue}33`}}>
          <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",flexWrap:"wrap",gap:8,marginBottom:6}}>
            <p style={{fontSize:10,color:D.text3,textTransform:"uppercase",letterSpacing:"1px",margin:0}}>🌍 Patrimônio Consolidado (3 países)</p>
            <div style={{display:"flex",gap:4,alignItems:"center"}}>
              {["BRL","AUD","USD"].map(m=><button key={m} onClick={()=>{setMoedaCons(m);lsSet("moeda_cons",m);}} style={{padding:"3px 9px",borderRadius:14,fontSize:10,cursor:"pointer",border:`1px solid ${moedaCons===m?D.blue:D.border}`,background:moedaCons===m?D.blue+"22":"transparent",color:moedaCons===m?D.blue:D.text3,fontWeight:moedaCons===m?700:400}}>{({BRL:"R$",AUD:"A$",USD:"US$"})[m]}</button>)}
              <button onClick={()=>{setTransfForm({de:profileId,para:PROFILES.find(p=>p.id!==profileId)?.id,data:hojeLocal()});setModalTransf(true);}} style={{padding:"3px 10px",borderRadius:14,fontSize:10,cursor:"pointer",border:`1px solid ${D.green}55`,background:D.green+"15",color:D.green,fontWeight:700}}>💱 Transferir</button>
            </div>
          </div>
          {cambioErro&&!cambio&&<p style={{fontSize:13,color:D.gold}}>⚠ Câmbio indisponível agora. <button onClick={carregarCambio} style={{color:D.blue,background:"none",border:"none",cursor:"pointer",textDecoration:"underline"}}>Tentar de novo</button></p>}
          {!cambioErro&&!cambio&&<p style={{fontSize:13,color:D.text3}}>Carregando câmbio...</p>}
          {cons!=null&&<>
            <p style={{fontSize:30,fontWeight:800,color:D.blue,textShadow:`0 0 18px ${D.blue}55`}}>{fmtM(cons,simbolo)}</p>
            <div style={{display:"flex",flexDirection:"column",gap:3,marginTop:8}}>
              {PROFILES.map(p=>{const v=patrimonioPerfil(p.id);const conv=converte(v,p.id,moedaCons);return <div key={p.id} style={{display:"flex",justifyContent:"space-between",fontSize:11,color:D.text3}}>
                <span>{p.label} <span style={{color:D.text3}}>({fmtM(v,p.currency)})</span></span>
                <span style={{color:D.text2}}>{conv!=null?fmtM(conv,simbolo):"—"}</span>
              </div>;})}
            </div>
            <p style={{fontSize:9,color:D.text3,marginTop:8,fontStyle:"italic"}}>Estimativa — converte pelo câmbio atual, que varia ao longo do dia. {cambio?.atualizado?`Câmbio de ${new Date(cambio.atualizado).toLocaleString("pt-BR",{day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit"})}`:""} · <button onClick={carregarCambio} style={{color:D.blue,background:"none",border:"none",cursor:"pointer",textDecoration:"underline",fontSize:9}}>atualizar</button></p>
          </>}
        </Card>;})()}
        <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(130px,1fr))",gap:10}}>
          <MetricCard label="Receitas" value={fmtM(totR,currency)} color={D.green}/>
          <MetricCard label="Despesas" value={fmtM(totD,currency)} color={D.red}/>
          <MetricCard label="Saldo Bancos" value={fmtM(totBancos,currency)} color={totBancos>=0?D.green:D.red}/>
          <MetricCard label="Investimentos" value={fmtM(totInv,currency)} color={D.blue}/>
          {data.supers.length>0&&<MetricCard label={`🔒 ${rotPreso}`} value={fmtM(totSuper,currency)} color={D.purple}/>}
        </div>
        <Card><ScoreCard data={data}/></Card>
        <ProventosRadar data={data} currency={currency}/>
        <Card>
          <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:10,flexWrap:"wrap",gap:8}}>
            <Tip text={GRAF_HELP[grafico]}><p style={{fontSize:14,fontWeight:700,color:D.text}}>Evolução financeira</p></Tip>
            <div style={{display:"flex",gap:3}}>
              {[["barras","📊"],["patrimonio","💰"],["pizza_d","🥧D"],["pizza_r","🥧R"],["linha","📈"]].map(([v,l])=><button key={v} onClick={()=>setGrafico(v)} style={{padding:"4px 10px",borderRadius:16,fontSize:11,cursor:"pointer",border:grafico===v?`1px solid ${D.green}`:`1px solid ${D.border}`,background:grafico===v?D.green+"22":"transparent",color:grafico===v?D.green:D.text3}}>{l}</button>)}
            </div>
          </div>
          {grafico==="barras"&&<BarChart data={ultimos6} currency={currency}/>}
          {grafico==="patrimonio"&&(()=>{
            const mesKeyAtual=`${ANO_ATUAL}-${String(MES_ATUAL+1).padStart(2,"0")}`;
            const h=[...(data.historico||[]).filter(x=>x.mes!==mesKeyAtual),{mes:mesKeyAtual,patrimonio:patrimonioLiq}].sort((a,b)=>a.mes.localeCompare(b.mes)).slice(-12);
            if(h.length<2)return <p style={{fontSize:12,color:D.text3,padding:"20px 0",textAlign:"center"}}>📊 O histórico de patrimônio aparece aqui conforme você usa o app ao longo dos meses. Precisa de pelo menos 2 meses de dados (o app registra automaticamente 1x por mês).</p>;
            const pts=h.map(x=>{const[a,m]=x.mes.split("-");return{label:MESES[parseInt(m)-1],v:x.patrimonio};});
            const prim=h[0].patrimonio,ult=h[h.length-1].patrimonio;
            const variacao=prim>0?((ult-prim)/prim*100):0;
            return <div>
              <div style={{display:"flex",gap:12,marginBottom:10,flexWrap:"wrap"}}>
                <div><p style={{margin:0,fontSize:10,color:D.text3,textTransform:"uppercase"}}>Atual</p><p style={{margin:0,fontSize:18,fontWeight:700,color:D.green}}>{fmtM(ult,currency)}</p></div>
                <div><p style={{margin:0,fontSize:10,color:D.text3,textTransform:"uppercase"}}>Variação período</p><p style={{margin:0,fontSize:18,fontWeight:700,color:variacao>=0?D.green:D.red}}>{variacao>=0?"▲":"▼"} {Math.abs(variacao).toFixed(1)}%</p></div>
              </div>
              <LineChart data={pts} currency={currency}/>
              {temBens&&<p style={{fontSize:11,color:D.text3,margin:"6px 0 0"}}>Só dinheiro: bens e dívidas ficam fora, para o cadastro de um bem não parecer ganho.</p>}
            </div>;
          })()}
          {grafico==="pizza_d"&&<PieChart slices={catPieD} currency={currency} onSlice={p=>setCatDet(prev=>prev&&prev.cat===p.cat&&prev.tipo==="despesa"?null:{cat:p.cat,tipo:"despesa"})}/>}
          {grafico==="pizza_r"&&<PieChart slices={catPieR} currency={currency} onSlice={p=>setCatDet(prev=>prev&&prev.cat===p.cat&&prev.tipo==="receita"?null:{cat:p.cat,tipo:"receita"})}/>}
          {(grafico==="pizza_d"||grafico==="pizza_r")&&catDet&&catDet.tipo===(grafico==="pizza_d"?"despesa":"receita")&&(()=>{
            const itens=txMes.filter(t=>t.tipo===catDet.tipo&&(t.categoria||"")===catDet.cat).sort((a,b)=>(b.data||"").localeCompare(a.data||""));
            const tot=itens.reduce((a,t)=>a+(t.valor||0),0);
            return <div style={{marginTop:10,paddingTop:10,borderTop:`1px solid ${D.border}`}}>
              <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:6}}>
                <span style={{fontSize:12,fontWeight:700,color:D.text}}>{catDet.cat} · {itens.length} lançamento{itens.length!==1?"s":""}</span>
                <button onClick={()=>setCatDet(null)} style={{border:"none",background:"none",cursor:"pointer",color:D.text3,fontSize:14}}>✕</button>
              </div>
              {itens.length===0?<p style={{fontSize:12,color:D.text3}}>Nada neste mês.</p>:itens.map(t=><div key={t.id} style={{display:"flex",justifyContent:"space-between",alignItems:"center",padding:"6px 0",borderBottom:`1px solid ${D.border}`,gap:8}}>
                <div style={{flex:1,minWidth:0}}>
                  <p style={{margin:0,fontSize:12,color:D.text}}>{t.descricao||"(sem descrição)"}</p>
                  <p style={{margin:"1px 0 0",fontSize:10,color:D.text3}}>{t.data}{t.bancoId?` · ${(data.bancos.find(b=>b.id===t.bancoId)||{}).nome||""}`:""}</p>
                </div>
                <span style={{fontSize:13,fontWeight:700,color:catDet.tipo==="despesa"?D.red:D.green}}>{fmtM(t.valor||0,currency)}</span>
              </div>)}
              <div style={{display:"flex",justifyContent:"space-between",marginTop:6,fontSize:11,color:D.text3}}><span>Total {catDet.cat} no mês</span><span style={{fontWeight:700,color:D.text2}}>{fmtM(tot,currency)}</span></div>
            </div>;
          })()}
          {grafico==="linha"&&<LineChart data={lineData} currency={currency}/>}
        </Card>
        {(()=>{ // 🔮 resumo da aba Previsão: mesma conta (dadosPrevisao), 90 dias
          const {p,piso,gm,comGasto}=dadosPrevisao(data,{profileId,projSal,dias:90}),em=n=>p.diario[n].saldo;
          return <Card>
            <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:6,marginBottom:6}}>
              <p style={{margin:0,fontSize:14,fontWeight:700,color:D.text}}>🔮 Previsão de saldo <span style={{fontSize:11,color:D.text3,fontWeight:400}}>90 dias{gm&&!comGasto?", sem gasto do dia a dia":""}</span></p>
              <Btn sm outline style={{flexShrink:0}} onClick={()=>setTab(9)}>Ver dia a dia</Btn>
            </div>
            <div style={{display:"flex",gap:14,flexWrap:"wrap",fontSize:12,color:D.text3,marginBottom:4}}>
              {[["hoje",0],["30d",30],["60d",60],["90d",90]].map(([l,n])=><span key={l}>{l} <b style={{color:n===0?D.text:em(n)>=piso?D.green:D.red}}>{fmtM(em(n),currency)}</b></span>)}
            </div>
            {p.abaixo.length>0&&<AvisoPiso p={p} piso={piso} currency={currency}/>}
            <PrevisaoChart diario={p.diario} piso={piso} currency={currency}/>
          </Card>;
        })()}
        {data.orcamentos?.length>0&&(()=>{
          const sal=data.salario;
          const salMensal=sal?salarioMensal(sal.valor,sal.freq):0; // testado em calc.mjs
          const noMes=mes===MES_ATUAL,porCiclo=o=>o.periodo==="semanal"||o.periodo==="quinzenal",limMes=o=>salarioMensal(o.valor,o.periodo);
          const temCiclo=data.orcamentos.some(porCiclo),orcTotal=data.orcamentos.reduce((a,o)=>a+limMes(o),0);
          // recebido e gasto do ciclo: a semana inteira, então o extra de sexta entra junto com o pagamento
          const cic=temCiclo&&noMes?cicloDe(data.orcamentos.some(o=>o.periodo==="semanal")?"semanal":"quinzenal",data.ancoraCiclo,hojeLocal()):null;
          const totCic=cic&&totaisTransacoes(data.transacoes.filter(t=>t.data>=cic.ini&&t.data<=cic.fim));
          const gastoOrcadas=data.orcamentos.reduce((a,o)=>a+txMes.filter(t=>t.tipo==="despesa"&&t.categoria===o.categoria).reduce((s,t)=>s+t.valor,0),0);
          const linhas=data.orcamentos.map(o=>{
            // mês atual: ciclo de verdade, com ritmo por dia. Outro mês: gasto do mês contra o limite convertido.
            if(noMes){const c=orcamentoNoCiclo(o,{transacoes:data.transacoes,recorrencias:data.recorrencias||[],ancora:data.ancoraCiclo,hojeStr:hojeLocal()});return {o,c,lim:o.valor,gasto:c.gasto,pctReal:c.pct*100,resta:c.resta};}
            const lim=limMes(o),gasto=txMes.filter(t=>t.tipo==="despesa"&&t.categoria===o.categoria).reduce((a,t)=>a+t.valor,0);const pctReal=lim>0?gasto/lim*100:0;return {o,lim,gasto,pctReal,resta:lim-gasto};}).sort((a,b)=>b.pctReal-a.pctReal);
          // ── Recebido REAL do mês vs base configurada ────────────────────
          // O card usava só o salário configurado, o que quebra para quem é pago
          // por semana (mês com 5 pagamentos) ou recebe overtime: julho/2026 AU
          // mostrava SOBRA de −1.528,98 com a receita real acima do gasto.
          // `totR` já é a receita do mês pela MESMA totaisTransacoes testada que
          // alimenta o card "Receitas" — nenhum segundo caminho de cálculo.
          // Mês recém-começado, sem nada lançado: cai para a base, senão o card
          // mostraria −100% no dia 1º.
          const usandoBase=!(totR>0);
          const refRenda=usandoBase?salMensal:totR;
          const sobra=refRenda-totD;
          const pctDe=v=>refRenda>0?Math.round(v/refRenda*100):null;
          const rotuloRef=usandoBase?"da base":"do recebido";
          return <Card>
            <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:10}}>
              <p style={{fontSize:13,fontWeight:700,color:D.text,margin:0}}>🎯 Orçamento</p>
              <button onClick={()=>{setSalForm(sal?{valor:sal.valor,freq:sal.freq}:{freq:"semanal"});setModalSal(true);}} style={{border:"none",background:"none",cursor:"pointer",fontSize:11,color:D.blue}}>{salMensal>0?"✏️ salário":"+ definir salário"}</button>
            </div>
            {refRenda>0&&<div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(110px,1fr))",gap:8,marginBottom:12}}>
              <div style={{background:D.bg3,borderRadius:8,padding:"8px 10px"}}>
                <p style={{margin:0,fontSize:10,color:D.text3}}>RECEBIDO NO MÊS</p>
                <p style={{margin:"2px 0 0",fontSize:15,fontWeight:700,color:D.text}}>{fmtM(totR,currency)}</p>
                {/* a base continua visível: responde "estou no meu padrão?", enquanto
                    o recebido responde "quanto sobrou?". Editável pelo mesmo ✏️ salário. */}
                <p style={{margin:0,fontSize:10,color:D.text3}}>{salMensal>0?`base: ${fmtM(salMensal,currency)}`:"sem base definida"}</p>
              </div>
              <div style={{background:D.bg3,borderRadius:8,padding:"8px 10px"}}>
                <p style={{margin:0,fontSize:10,color:D.text3}}>GASTO REAL (MÊS)</p>
                <p style={{margin:"2px 0 0",fontSize:15,fontWeight:700,color:totD/refRenda>0.9?D.red:totD/refRenda>0.7?D.gold:D.text}}>{fmtM(totD,currency)}</p>
                <p style={{margin:0,fontSize:10,color:D.text3}}>{pctDe(totD)}% {rotuloRef}</p>
              </div>
              <div style={{background:D.bg3,borderRadius:8,padding:"8px 10px"}}>
                <p style={{margin:0,fontSize:10,color:D.text3}}>SOBRA / POUPANÇA</p>
                <p style={{margin:"2px 0 0",fontSize:15,fontWeight:700,color:sobra>=0?D.green:D.red}}>{fmtM(sobra,currency)}</p>
                <p style={{margin:0,fontSize:10,color:D.text3}}>{pctDe(sobra)}% {rotuloRef}</p>
              </div>
            </div>}
            <div style={{display:"flex",justifyContent:"space-between",fontSize:11,color:D.text3,marginBottom:4}}>
              <span>Orçado{temCiclo?" (por mês)":""}: <b style={{color:D.text2}}>{fmtM(orcTotal,currency)}</b>{salMensal>0?` · ${Math.round(orcTotal/salMensal*100)}% do salário`:""}</span>
              <span>gasto{temCiclo?" no mês":""} nas orçadas: <b style={{color:D.text2}}>{fmtM(gastoOrcadas,currency)}</b></span>
            </div>
            <div style={{background:D.bg3,borderRadius:4,height:6,overflow:"hidden",marginBottom:12}}><div style={{width:Math.min(100,orcTotal>0?gastoOrcadas/orcTotal*100:0)+"%",height:6,background:gastoOrcadas>orcTotal?D.red:D.green}}/></div>
            {cic&&<p style={{margin:"0 0 12px",fontSize:12,color:D.text2,background:D.bg3,borderRadius:8,padding:"8px 10px",lineHeight:1.6}}>📅 Do pagamento ao próximo, {dm(cic.ini)} a {dm(cic.fim)}: recebido <b style={{color:D.green}}>{fmtM(totCic.receitas,currency)}</b>, gasto <b style={{color:D.red}}>{fmtM(totCic.despesas,currency)}</b></p>}
            {linhas.map(({o,c,lim,gasto,pctReal,resta})=>{const pct=Math.min(100,pctReal);const cor=pctReal>90?D.red:pctReal>70?D.gold:D.green;return <div key={o.id} style={{marginBottom:10}}><div style={{display:"flex",justifyContent:"space-between",fontSize:12,marginBottom:3}}><span style={{color:D.text2}}>{o.categoria}{porCiclo(o)&&<span style={{fontSize:10,color:D.text3}}> {c?`${PERIODOS[o.periodo]} ${dm(c.ini)} a ${dm(c.fim)}`:"convertido para o mês"}</span>}</span><span style={{color:cor,fontWeight:600}}>{fmtM(gasto,currency)} / {fmtM(lim,currency)}</span></div><div style={{background:D.bg3,borderRadius:4,height:5,overflow:"hidden"}}><div style={{width:pct+"%",background:cor,height:5,borderRadius:4}}/></div><div style={{display:"flex",justifyContent:"space-between",marginTop:2}}><span style={{fontSize:10,color:resta<0?D.red:D.text3}}>{resta<0?`⚠️ estourou ${fmtM(-resta,currency)}`:`resta ${fmtM(resta,currency)}`}</span><span style={{fontSize:10,color:D.text3}}>{Math.round(pctReal)}%</span></div>{c&&resta>0&&<p style={{margin:"2px 0 0",fontSize:11,color:D.text2}}>{c.livre>0?c.dias===1?<><b>{fmtM(c.porDia,currency)}</b> para hoje, último dia</>:<><b>{fmtM(c.porDia,currency)} por dia</b> até {dm(c.fim)}</>:"Nada livre"}{c.aVencer>0?`, já separando ${fmtM(c.aVencer,currency)} de recorrente`:""}</p>}</div>;})}
          </Card>;
        })()}
        {data.bancos.length>0&&<Card><p style={{fontSize:13,fontWeight:700,color:D.text,marginBottom:8}}>Bancos</p><div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(150px,1fr))",gap:8}}>{data.bancos.map(b=>{const s=saldoBanco(b);return <div key={b.id} style={{background:D.bg3,borderRadius:10,padding:"10px 14px"}}><p style={{margin:0,fontSize:11,color:D.blue,fontWeight:600}}>🏦 {b.nome}</p><p style={{margin:"4px 0 0",fontSize:17,fontWeight:700,color:s>=0?D.green:D.red}}>{fmtM(s,currency)}</p></div>;})}</div></Card>}
        {tiposI.length>0&&<Card><p style={{fontSize:13,fontWeight:700,color:D.text,marginBottom:8}}>Carteira</p>{tiposI.map((x,i)=><div key={x.t} style={{marginBottom:8}}><div style={{display:"flex",justifyContent:"space-between",fontSize:13}}><span style={{color:D.text2}}>{x.t}</span><span style={{fontWeight:600,color:CORES[i%CORES.length]}}>{fmtM(x.v,currency)} <span style={{color:D.text3,fontWeight:400}}>({totInv>0?Math.round(x.v/totInv*100):0}%)</span></span></div><MiniBar valor={x.v} total={totInv} cor={CORES[i%CORES.length]}/></div>)}</Card>}
      </div>}

      {tab===1&&<BancosTab data={data} setData={setData} currency={currency}/>}
      {tab===2&&<LancamentosTab banco={banco} pedidoBanco={pedidoBanco} fimPedido={()=>setPedidoBanco(null)} recAuto={recAuto} ligarRecAuto={ligarRecAuto} allData={allData} editarTudo={editarTudo} setMes={setMes} data={data} setData={setData} currency={currency} mes={mes} profileId={profileId}/>}
      {tab===3&&<CartaoTab data={data} setData={setData} currency={currency} mes={mes}/>}
      {tab===4&&<InvestimentosTab data={data} setData={setData} currency={currency} profileId={profileId} userId={session?.user?.id} banco={banco} sub={subInv}/>}
      {tab===5&&<MetasTab data={data} setData={setData} currency={currency}/>}
      {tab===6&&<AnaliseTab data={data} setData={setData} investimentos={data.investimentos} profileId={profileId} market={profileId} currency={currency} userId={session?.user?.id}/>}
      {tab===7&&<SplitwiseTab currency={currency} userEmail={session?.user?.email} userId={session?.user?.id}/>}
      {tab===8&&<RelatoriosTab data={data} currency={currency}/>}
      {tab===9&&<PrevisaoTab key={profileId} data={data} setData={setData} currency={currency} profileId={profileId} projSal={projSal} setProjSal={setProjSal} allData={allData} cambio={cambio}/>}
      {conferindo&&banco.r?.bancos&&<ConferirContaModal r={banco.r} conexao={conferindo} perfil={allData.br} editar={fn=>editarTudo(all=>({...all,br:fn(all.br)}))} onClose={()=>setConferindo(false)}/>}
      {tour&&<Tour key={tour.id} nov={tour} onde={{pais:profileId,aba:tab}} onIr={irAoPasso} onFim={()=>{verNovidades([tour.id]);setTour(null);setSubInv(null);}}/>}
      {ajuda&&<AjudaModal tab={tab} novidades={NOVIDADES.filter(n=>n.precisa!=="banco"||temBanco)} aoMostrar={n=>{setAjuda(false);setTour(n);}} onClose={()=>setAjuda(false)} onIr={i=>{setAjuda(false);setTab(i);window.scrollTo(0,0);}}/>}
      {modalPush&&<Modal title="🔔 Notificações" onClose={()=>setModalPush(false)}>
        <p style={{fontSize:12,color:D.text2,marginTop:0,lineHeight:1.6}}>Receba um aviso na manhã do dia em que houver <b>provento a receber</b> ou <b>conta recorrente</b>. Ative em cada aparelho que quiser avisar.</p>
        <p style={{fontSize:11,color:D.text3,lineHeight:1.6}}>📱 iPhone: só funciona com o app instalado na <b>Tela de Início</b> e aberto por lá (iOS 16.4+). A notificação é enviada ~7h (Sydney).</p>
        <p style={{fontSize:11,color:lsGet("push_on")?D.green:D.text3}}>{lsGet("push_on")?"✅ Ativado neste aparelho":"○ Ainda não ativado neste aparelho"}</p>
        <div style={{display:"flex",gap:8,justifyContent:"flex-end",marginTop:8}}>
          {lsGet("push_on")&&<Btn outline color={D.blue} onClick={testarPush} disabled={pushBusy}>Testar</Btn>}
          <Btn color={D.green} onClick={ativarPush} disabled={pushBusy}>{lsGet("push_on")?"Reativar":"Ativar notificações"}</Btn>
        </div>
      </Modal>}
      {modalBk&&<Modal title="🕒 Backups automáticos" onClose={()=>setModalBk(null)}>
        <p style={{fontSize:11,color:D.text3,marginTop:0,lineHeight:1.6}}>O app guarda 1 cópia por dia (ao abrir), até 14 cópias, na nuvem. As fotos de NF ficam fora do backup — ao restaurar, as fotos atuais são preservadas.</p>
        {modalBk.loading&&<p style={{fontSize:12,color:D.text2}}>Carregando…</p>}
        {modalBk.erro&&<p style={{fontSize:12,color:D.red}}>Não consegui listar os backups. Verifique se a tabela foi criada (backups.sql) e tente de novo.</p>}
        {modalBk.lista&&modalBk.lista.length===0&&<p style={{fontSize:12,color:D.text2}}>Nenhum backup ainda. O primeiro é criado automaticamente ao abrir o app (1×/dia).</p>}
        {modalBk.lista&&modalBk.lista.map(b=><div key={b.id} style={{display:"flex",justifyContent:"space-between",alignItems:"center",padding:"8px 0",borderTop:`1px solid ${D.border}`}}>
          <span style={{fontSize:12,color:D.text2}}>{new Date(b.created_at).toLocaleString("pt-BR")}</span>
          <Btn sm outline color={D.gold} onClick={()=>restaurarBackup(b)}>Restaurar</Btn>
        </div>)}
      </Modal>}
      {modalTransf&&(()=>{
        const de=transfForm.de,para=transfForm.para;
        const curDe=PROFILES.find(p=>p.id===de)?.currency||"";
        const curPara=PROFILES.find(p=>p.id===para)?.currency||"";
        const bancosDe=(allData[de]?.bancos)||[],bancosPara=(allData[para]?.bancos)||[];
        return <Modal title="💱 Transferência entre países" onClose={()=>{setModalTransf(false);setTransfForm({});}}>
        <p style={{fontSize:11,color:D.text3,marginTop:0,lineHeight:1.5}}>Cria as duas pernas de uma vez, na categoria <b>Transferência</b> (não conta como gasto nem como renda — só move os saldos). A taxa, se houver, entra como despesa real em "Câmbio".</p>
        <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:8}}>
          <label style={{fontSize:12,color:D.text3}}>Sai de<select value={de||""} onChange={e=>setTransfForm(f=>({...f,de:e.target.value,bancoDe:""}))} style={{marginTop:4}}>{PROFILES.map(p=><option key={p.id} value={p.id}>{p.label}</option>)}</select></label>
          <label style={{fontSize:12,color:D.text3}}>Vai para<select value={para||""} onChange={e=>setTransfForm(f=>({...f,para:e.target.value,bancoPara:""}))} style={{marginTop:4}}>{PROFILES.map(p=><option key={p.id} value={p.id}>{p.label}</option>)}</select></label>
          <label style={{fontSize:12,color:D.text3}}>Banco de origem{bancosDe.length===0&&" (nenhum)"}<select value={transfForm.bancoDe||""} onChange={e=>setTransfForm(f=>({...f,bancoDe:e.target.value}))} style={{marginTop:4}}><option value="">—</option>{bancosDe.map(b=><option key={b.id} value={b.id}>{b.nome}</option>)}</select></label>
          <label style={{fontSize:12,color:D.text3}}>Banco de destino{bancosPara.length===0&&" (nenhum)"}<select value={transfForm.bancoPara||""} onChange={e=>setTransfForm(f=>({...f,bancoPara:e.target.value}))} style={{marginTop:4}}><option value="">—</option>{bancosPara.map(b=><option key={b.id} value={b.id}>{b.nome}</option>)}</select></label>
          <label style={{fontSize:12,color:D.text3}}>Valor enviado ({curDe})<input type="number" step="0.01" value={transfForm.valorEnviado||""} onChange={e=>setTransfForm(f=>({...f,valorEnviado:e.target.value}))} style={{marginTop:4}}/></label>
          <label style={{fontSize:12,color:D.text3}}>Valor recebido ({curPara})<input type="number" step="0.01" value={transfForm.valorRecebido||""} onChange={e=>setTransfForm(f=>({...f,valorRecebido:e.target.value}))} placeholder="o que chegou de fato" style={{marginTop:4}}/></label>
          <label style={{fontSize:12,color:D.text3}}>Taxa da remessa ({curDe}, opcional)<input type="number" step="0.01" value={transfForm.taxa||""} onChange={e=>setTransfForm(f=>({...f,taxa:e.target.value}))} style={{marginTop:4}}/></label>
          <label style={{fontSize:12,color:D.text3}}>Data<input type="date" value={transfForm.data||""} onChange={e=>setTransfForm(f=>({...f,data:e.target.value}))} style={{marginTop:4}}/></label>
        </div>
        <label style={{fontSize:12,color:D.text3,display:"block",marginTop:8}}>Observação (opcional)<input value={transfForm.descricao||""} onChange={e=>setTransfForm(f=>({...f,descricao:e.target.value}))} placeholder="Ex: Wise, envio p/ investir" style={{marginTop:4}}/></label>
        {parseFloat(transfForm.valorEnviado)>0&&parseFloat(transfForm.valorRecebido)>0&&de&&para&&de!==para&&<p style={{fontSize:12,color:D.text2,marginTop:8,lineHeight:1.6}}>Vai criar: <b style={{color:D.red}}>−{fmtM(parseFloat(transfForm.valorEnviado),curDe)}</b> em {PROFILES.find(p=>p.id===de)?.label}{parseFloat(transfForm.taxa)>0&&<> + taxa <b style={{color:D.red}}>−{fmtM(parseFloat(transfForm.taxa),curDe)}</b></>} e <b style={{color:D.green}}>+{fmtM(parseFloat(transfForm.valorRecebido),curPara)}</b> em {PROFILES.find(p=>p.id===para)?.label}.</p>}
        <div style={{display:"flex",gap:8,justifyContent:"flex-end",marginTop:10}}><Btn outline color={D.text3} onClick={()=>{setModalTransf(false);setTransfForm({});}}>Cancelar</Btn><Btn color={D.green} onClick={fazerTransferencia}>Transferir</Btn></div>
      </Modal>;})()}
      {modalSal&&<Modal title="💰 Salário esperado" onClose={()=>setModalSal(false)}>
        <p style={{fontSize:11,color:D.text3,marginBottom:10,lineHeight:1.5}}>Usado para projetar seus gastos como % do salário <b>garantido</b>. Extra (bônus, freela) fica de fora — é folga. Fica salvo por perfil ({currency}).</p>
        <label style={{fontSize:12,color:D.text3,display:"block",marginBottom:8}}>Valor ({currency})<input type="number" value={salForm.valor||""} onChange={e=>setSalForm(f=>({...f,valor:e.target.value}))} placeholder="ex: 1875" style={{marginTop:4}}/></label>
        <label style={{fontSize:12,color:D.text3,display:"block"}}>Frequência<select value={salForm.freq||"semanal"} onChange={e=>setSalForm(f=>({...f,freq:e.target.value}))} style={{marginTop:4}}>
          <option value="semanal">Semanal</option>
          <option value="quinzenal">Quinzenal (a cada 2 semanas)</option>
          <option value="mensal">Mensal</option>
          <option value="anual">Anual</option>
        </select></label>
        {parseFloat(salForm.valor)>0&&(()=>{const m=salarioMensal(parseFloat(salForm.valor),salForm.freq||"semanal");return <p style={{fontSize:13,color:D.green,marginTop:10,fontWeight:600}}>≈ {fmtM(m,currency)}/mês</p>;})()}
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginTop:14}}>
          <Btn outline color={D.red} sm onClick={()=>{setData(d=>({...d,salario:null}));setModalSal(false);}}>Remover</Btn>
          <div style={{display:"flex",gap:8}}>
            <Btn outline color={D.text3} onClick={()=>setModalSal(false)}>Cancelar</Btn>
            <Btn onClick={()=>{const v=parseFloat(salForm.valor)||0;setData(d=>({...d,salario:v>0?{valor:v,freq:salForm.freq||"semanal"}:null}));setModalSal(false);}}>Salvar</Btn>
          </div>
        </div>
      </Modal>}
    </div>
  </>;
}

export default function App(){
  return <ErrorBoundary><AppInner/></ErrorBoundary>;
}
