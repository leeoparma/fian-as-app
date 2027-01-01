import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {NOVIDADES,novidadesPara,marcarVistas} from "../src/novidades.mjs";
const app=readFileSync(new URL("../src/App.jsx",import.meta.url),"utf8");
test("novidades: todo botão destacado e todo nome citado existe no app", ()=>{
  const faltam=[];
  for(const n of NOVIDADES){
    for(const p of n.passos)if(!app.includes(`data-tour="${p.alvo}"`))faltam.push(`${n.id}: data-tour ${p.alvo}`);
    for(const m of [n.titulo,n.resumo,...n.passos.flatMap(p=>[p.texto,p.seFalta])].join(" ").matchAll(/\[\[(.+?)\]\]/g))if(!app.includes(m[1]))faltam.push(`${n.id}: ${m[1]}`);
  }
  assert.deepEqual(faltam,[]);
});
test("novidades: ids únicos, lugar válido, textos curtos e sempre um “se não achar”", ()=>{
  assert.equal(new Set(NOVIDADES.map(n=>n.id)).size,NOVIDADES.length);
  for(const n of NOVIDADES){
    assert.match(n.id,/^\d{4}-\d{2}-\d{2}-[a-z-]+$/);assert.ok(n.titulo&&n.resumo&&n.resumo.length<=140,n.id);
    for(const p of n.passos){
      assert.ok(p.texto&&p.seFalta&&p.texto.length<=220,n.id+" "+p.alvo);
      assert.ok([null,"br","au","us"].includes(p.pais),n.id);assert.ok(p.aba===null||(Number.isInteger(p.aba)&&p.aba>=0&&p.aba<=9),n.id);
      assert.ok(!p.sub||(p.aba===4&&["classe","rv","rf","proventos"].includes(p.sub)),n.id);
      const x=p.texto+p.seFalta;assert.equal(x.split("[[").length,x.split("]]").length,n.id);
    }
  }
  assert.ok(NOVIDADES.every((n,i,l)=>!i||n.id.slice(0,10)<=l[i-1].id.slice(0,10)),"mais nova primeiro");
});
const L=[{id:"d"},{id:"c",precisa:"banco"},{id:"b"},{id:"a"}];
test("novidades: mostra só o que falta ver, até 3, e o de banco só para quem tem banco", ()=>{
  const ids=(v,o)=>novidadesPara(v,o,L).map(n=>n.id);
  assert.deepEqual(ids(undefined,{banco:true}),["d","c","b"]);assert.deepEqual(ids([],{}),["d","b","a"]);
  assert.deepEqual(ids(["d","b"],{banco:true}),["c","a"]);assert.deepEqual(ids(["a","b","c","d"],{banco:true}),[]);
});
test("novidades: marcar não repete e esquece ids que já saíram da lista", ()=>{
  assert.deepEqual(marcarVistas(["velho","a"],["a","b"],L),["a","b"]);assert.deepEqual(marcarVistas(undefined,["d"],L),["d"]);
});
