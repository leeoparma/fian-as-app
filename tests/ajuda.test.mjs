import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {TEMAS,buscarAjuda} from "../src/ajuda.mjs";
const app=readFileSync(new URL("../src/App.jsx",import.meta.url),"utf8");
test("ajuda: todo nome de botão citado existe no app", ()=>{
  const faltam=[];
  for(const t of TEMAS)for(const m of [...t.passos,t.dica||""].join(" ").matchAll(/\[\[(.+?)\]\]/g))if(!app.includes(m[1]))faltam.push(t.id+": "+m[1]);
  assert.deepEqual(faltam,[]);
});
test("ajuda: ids únicos, abas válidas, passos preenchidos e marcação fechada", ()=>{
  assert.equal(new Set(TEMAS.map(t=>t.id)).size,TEMAS.length);
  for(const t of TEMAS){
    assert.ok(t.titulo&&t.passos.length>0,t.id);assert.ok(t.aba===null||(Number.isInteger(t.aba)&&t.aba>=0&&t.aba<=9),t.id);
    const x=[...t.passos,t.dica||""].join(" ");assert.equal(x.split("[[").length,x.split("]]").length,t.id);
  }
});
test("ajuda: busca sem acento, por todas as palavras, com o título na frente", ()=>{
  assert.deepEqual(buscarAjuda("  "),TEMAS);
  assert.equal(buscarAjuda("CARTAO")[0].id,"cartao");
  assert.equal(buscarAjuda("pendentes extrato")[0].id,"pendentes");
  assert.ok(buscarAjuda("fatura").some(t=>t.id==="cartao"));
  assert.deepEqual(buscarAjuda("xyzxyz"),[]);
});
