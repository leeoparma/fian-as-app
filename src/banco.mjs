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
export const MINIMO=5; // taxa igual sozinha (3) não basta: vários CDBs têm a mesma
export function compararRF(ativos,investimentos){
  // tipo ausente entra: melhor mostrar a mais do que sumir com um CDB em silêncio
  const banco=(investimentos||[]).filter(x=>(x.tipo==="FIXED_INCOME"||!x.tipo)&&(ehNum(x.bruto)||ehNum(x.liquido))&&!((x.bruto||0)===0&&(x.liquido||0)===0));
  const vBanco=x=>ehNum(x.bruto)?x.bruto:x.liquido,op=[];
  (ativos||[]).forEach((a,i)=>banco.forEach((b,j)=>{const s=semelhanca(a,b);if(s!==null&&s>=MINIMO)op.push({i,j,s,d:Math.abs(a.valor-vBanco(b))});}));
  op.sort((x,y)=>y.s-x.s||x.d-y.d);
  const ua=new Set(),ub=new Set(),pares=[];
  for(const o of op){if(ua.has(o.i)||ub.has(o.j))continue;ua.add(o.i);ub.add(o.j);const a=ativos[o.i],b=banco[o.j];pares.push({app:a,banco:b,dif:c2(vBanco(b)-a.valor),semBruto:!ehNum(b.bruto)});}
  pares.sort((x,y)=>Math.abs(y.dif)-Math.abs(x.dif));
  const soma=l=>c2(l.reduce((t,v)=>t+v,0));
  return{pares,soApp:(ativos||[]).filter((_,i)=>!ua.has(i)),soBanco:banco.filter((_,j)=>!ub.has(j)),difPares:soma(pares.map(p=>p.dif)),
    totalApp:soma((ativos||[]).map(a=>a.valor)),totalBanco:soma(banco.map(vBanco))};
}
