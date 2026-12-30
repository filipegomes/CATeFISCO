import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { Busca, ItensEfisco, itemValido, medidas, normalizar, radical, quaseIgual, materialPorCodigo, filtrarItens } from '../site/busca.js';
import { linkIssue, corpoEmail, modeloMensagem } from '../site/contato.js';
import { MARCAS } from '../site/marcas.js';
import { filtrarUnidades } from '../site/unidades.js';
import { urlVisita } from '../site/visitas.js';

const D = new URL('../site/dados/', import.meta.url);
const ler = (n) => JSON.parse(readFileSync(new URL(n, D)));

test('normaliza acentos e plurais', () => {
  assert.equal(normalizar('Álcool Etílico, 70%'), 'alcool etilico 70');
  for (const [a, b] of [['cadeiras', 'cadeira'], ['aventais', 'avental'], ['refeicoes', 'refeicao'], ['papeis', 'papel'], ['extintores', 'extintor'], ['gas', 'gas'], ['a4', 'a4']]) assert.equal(radical(a), b);
});
test('contato: monta a issue e o e-mail', () => {
  const u = new URL(linkIssue('Item que não aparece', 'maca & cama\nlinha 2 #1'));
  assert.equal(u.searchParams.get('title'), 'Item que não aparece: maca & cama linha 2 #1'); assert.equal(u.searchParams.get('body'), 'maca & cama\nlinha 2 #1');
  assert.ok(!('email' in corpoEmail('k', 'a', 'm', ''))); assert.equal(corpoEmail('k', 'a', 'm', 'x@y.z').replyto, 'x@y.z');
});
test('visita: não envia a busca nem o endereço completo de origem', () => {
  const site = new URL('https://filipegomes.github.io/CATeFISCO/?q=segredo&unidade=Hospital'), par = (ref) => new URL(urlVisita(site, ref, 1440)).searchParams;
  assert.deepEqual([...par('https://www.google.com/search?q=segredo').keys()], ['p', 't', 'r', 's', 'rnd']); assert.equal(par('').get('p'), '/CATeFISCO/'); assert.equal(par('https://www.google.com/search?q=segredo').get('r'), 'https://www.google.com');
  for (const ref of ['', 'https://www.google.com/search?q=segredo', site.href]) assert.ok(!/segredo|Hospital/.test(urlVisita(site, ref, 1440)));
  assert.equal(par(site.href).get('r'), null);
});
test('contato: modelo da mensagem', () => {
  assert.match(modeloMensagem('Outro nome para um objeto', 'gelco'), /^Nome que usamos: gelco\nNome no e-Fisco/); assert.match(modeloMensagem('Item que não aparece', 'maca'), /“maca”/); assert.equal(modeloMensagem(''), '');
});
test('órgão: acha por parte do nome, sem acento, fora de ordem e pela sigla', () => {
  const n = ['Hospital Geral de Areias', 'Hospital da Restauração', 'Secretaria de Saúde']; const f = (q) => filtrarUnidades(n, q);
  assert.deepEqual(f(''), [0, 1, 2]); assert.deepEqual(f('restauracao'), [1]); assert.deepEqual(f('areias hosp'), [0]); assert.deepEqual(f('HGA'), [0]); assert.deepEqual(f('saude'), [2]); assert.deepEqual(f('xyz'), []);
});
test('tolera um erro de digitação', () => {
  assert.ok(quaseIgual('cadeira', 'cadera')); assert.ok(quaseIgual('cadeira', 'cadeiar')); assert.ok(quaseIgual('mesa', 'meta')); assert.ok(!quaseIgual('mesa', 'mosca'));
});
test('filtra itens pelas características', () => {
  const it = [[1, 'COR: AZUL'], [2, 'COR: AMARELA'], [3, 'COR: PRETA']];
  assert.equal(filtrarItens(it, 'cadeira preta', 'CADEIRA')[0][0], 3);
  assert.equal(filtrarItens(it, 'cadeira', 'CADEIRA').length, 3);
});

if (existsSync(new URL('indice.json', D))) {
  const indice = ler('indice.json'), b = new Busca(indice);
  b.adicionarTermos(ler('termos.json'));
  const bin = readFileSync(new URL('codigos.bin', D)), buf = bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength);

  // consulta do usuário -> algum dos 3 primeiros objetos deve trazer uma destas classes e-Fisco
  const CASOS = { 'cadeira de escritório': '7101 7105', 'papel a4': '7501 7505 9310', 'papel sulfite': '7501 7505 9310', 'feijão': '8920 8907', 'envelope': '7501 7505', 'cadeira de rodas': '6501 6556', 'monitor de computador': '8690 8610', 'dipirona': '6590 6531', 'notebook': '8610', 'geladeira': '4110 7310', 'manutenção de elevador': '0501 0515',
    'locação de veículo': '0408', 'locacao de veiculos': '0408', 'cadera de escritorio': '7101 7105', 'caneta esferográfica azul': '7501 7505', 'ar condicionado split': '4101 4120', 'toner': '8601 8695 8691', 'água mineral': '8904 8970',
    'álcool 70': '6541 6810 7902 6530', 'luva de procedimento': '6526', 'pneu': '2610', 'gasolina': '9115 9120 9160', 'limpeza predial': '0901 0305 0907 0914 0911', 'passagem aérea': '0103', 'dedetização': '0903', 'buffet': '0705',
    'curso de capacitação': '0803', 'cimento': '5601 5610', 'lâmpada led': '6201 6240', 'extintor de incêndio': '4210', 'mesa de reunião': '7102 7104 7105', 'arroz': '8920', 'café': '8902 8965', 'televisão': '6750 5890', 'vigilância armada': '0301' };
  for (const [q, aceitas] of Object.entries(CASOS)) test(`busca: ${q}`, () => {
    const r = b.buscar(q).resultados.slice(0, 3);
    assert.ok(r.some((d) => d.efisco.slice(0, 2).some((c) => aceitas.split(' ').includes(c))), JSON.stringify(r.map((d) => [d.nome, d.efisco])));
  });
  test('todo código CATMAT leva ao seu objeto', () => {
    for (const balde of [0, 77, 255]) for (const [pdm, itens] of Object.entries(ler(`itens/${balde}.json`))) for (const [cod] of itens) assert.equal(indice.materiais[materialPorCodigo(buf, cod)][0], Number(pdm));
    assert.equal(materialPorCodigo(buf, 999999999), -1);
  });
  test('classe padronizada vem antes da comum equivalente', () => {
    const regras = readFileSync(new URL('../pipeline/equivalencias_padronizadas.txt', import.meta.url), 'utf8').split('\n').filter((l) => l.trim() && l[0] !== '#').map((l) => l.split(':').map((x) => x.trim()));
    let vistos = 0;
    for (const [comuns, padrao, quando] of regras) {
      assert.match(indice.efisco[padrao][0], /CADASTRO PADRONIZADO/);
      for (const c of comuns.split(/\s+/)) { assert.ok(indice.efisco[c], c); assert.doesNotMatch(indice.efisco[c][0], /CADASTRO PADRONIZADO/); }
      if (quando && quando !== 'sempre') continue;
      for (const d of b.docs) for (const c of comuns.split(/\s+/)) if (d.efisco.includes(c) && (quando === 'sempre' || d.efisco.includes(padrao))) { vistos++; assert.ok(d.efisco.includes(padrao) && d.efisco.indexOf(padrao) < d.efisco.indexOf(c), `${d.nome}: ${d.efisco}`); }
    }
    assert.ok(vistos > 1000);
  });
  for (const [q, classe] of [['dipirona', '6590'], ['papel a4', '7501'], ['mesa de escritório', '7102'], ['armário de escritório', '7103'], ['cadeira de escritório', '7101']]) test(`primeira classe: ${q}`, () => assert.equal(b.buscar(q).resultados[0].efisco[0], classe));
  test('busca por classe comum continua trazendo objetos', () => assert.ok(b.porClasseEfisco('6531').total > 100));
  test('todas as classes sugeridas existem no e-Fisco', () => { for (const d of b.docs) { assert.ok(d.efisco.length); for (const c of d.efisco) assert.ok(indice.efisco[c]); } });
  test('material só recebe classe de material e serviço só de serviço', () => { for (const d of b.docs) for (const c of d.efisco) assert.equal(c < '1000', d.tipo === 'S', d.nome); });
  test('papel a4 leva ao papel de impressão vigente', () => assert.equal(b.buscar('papel a4').resultados[0].nome, 'PAPEL PARA IMPRESSÃO FORMATADO'));
  const ief = new ItensEfisco(ler('itens_efisco.json')), acha = (q) => b.buscar(q).resultados[0];
  test('itens: todos os códigos têm dígito verificador válido', () => { for (const x of ief.itens) assert.ok(itemValido(x.codigo), x.texto); assert.ok(!itemValido(4298145)); });
  test('itens: ligações apontam para objetos e itens existentes, no tipo certo', () => {
    for (const [t, n] of [['M', indice.materiais.length], ['S', indice.servicos.length]]) for (const [pos, l] of Object.entries(ief.ligados[t])) { assert.ok(pos < n); for (const i of l) assert.equal(ief.itens[i].tipo, t); }
  });
  for (const [q, rx] of [['papel a4', /^PAPEL - SULFITE/], ['notebook', /^NOTEBOOK/], ['caneta esferográfica preta', /^CANETA - ESFEROGRAFICA.*PRETA/], ['dipirona', /^DIPIRONA/]])
    test(`itens: ${q}`, () => assert.match(ief.doObjeto(acha(q), q)[0].desc, rx));
  test('itens: código leva ao objeto e volta', () => {
    const x = ief.doObjeto(acha('notebook'))[0]; assert.equal(ief.porCodigo(x.codigo), x);
    assert.ok(ief.objetosDoItem(x.codigo).some((o) => o.tipo === 'M' && indice.materiais[o.pos][1] === 'NOTEBOOK'));
  });
  // consulta -> o primeiro item precisa casar com a expressão
  const ITENS = { 'seringa 10 ml': /^SERINGA.*10ML/, 'seringa 10ml': /^SERINGA.*10ML/, 'halter 1kg': /^HALTERES.*1,0KG/, 'luva de procedimento m': /^LUVA PARA PROCEDIMENTO/, 'papel a4': /^PAPEL - SULFITE,FORMATO A4/, 'álcool 70': /^ALCOOL ETILICO A 70%/, 'caderia giratoria': /^CADEIRA.*GIRATORIA/,
    'soro fisiológico': /^CLORETO DE SODIO/, 'soro fisiológico 500 ml': /CLORETO DE SODIO/, 'jelco': /^CATETER INTRAVENOSO/, 'descarpack': /^COLETOR PARA MATERIAL PERFURO/, 'aparelho de pressão': /^ESFIGMOMANOMETRO/, 'máscara cirúrgica': /^MASCARA CIRURGICA/, 'esparadrapo': /^ESPARADRAPO/, 'atadura de crepe': /^ATADURA DE CREPE/, 'lençol de papel': /^LENCOL DE PAPEL/,
    'toner': /^TONER/, 'dipirona 500mg': /^DIPIRONA.*500 ?MG/, 'fralda geriátrica': /^FRALDA.*GERIATRICA/, 'manutenção de elevador': /^SERVICO DE MANUTENCAO DE ELEVADOR/, 'vigilância armada': /^SERVICO DE VIGILANCIA ARMADA/ };
  for (const [q, rx] of Object.entries(ITENS)) test(`item e-Fisco: ${q}`, () => assert.match(ief.buscar(q).resultados[0]?.desc || 'nenhum', rx));
  test('nomes comerciais levam ao princípio ativo nos dois catálogos', () => {
    const maiusculas = (s) => normalizar(s).toUpperCase(), inicio = (s) => maiusculas(s.split(' ').find((p) => p !== 'acido' && p !== 'hidroxido')).slice(0, 6), semPar = ['bacillus clausii', 'saccharomyces boulardii', 'sacubitril valsartana'];   // o CATMAT não os cita pelo nome
    assert.ok(MARCAS.length > 150);
    for (const [rx, item, federal] of MARCAS) for (const marca of rx.source.replace(/\\b|[()?]/g, '').split('|')) {
      if (/ t4/.test(marca)) continue;
      const r = ief.buscar(marca); assert.ok(r.apelido?.marca && r.exatos && maiusculas(r.resultados[0].desc).includes(inicio(item)), `${marca} → ${r.resultados[0]?.desc}`);
      if (!semPar.includes(federal)) assert.ok(b.buscar(marca, { tipo: 'M' }).resultados.slice(0, 3).some((d) => maiusculas(d.nome).includes(inicio(federal))), `CATMAT: ${marca}`);
    }
    assert.match(ief.buscar('novalgina 500mg').resultados[0].desc, /^DIPIRONA.*500 ?MG/); assert.match(ief.buscar('buscopan composto').resultados[0].desc, /ESCOPOLAMINA.*DIPIRONA|DIPIRONA.*ESCOPOLAMINA/); assert.match(ief.buscar('noradrenalina').resultados[0].desc, /^NOREPINEFRINA/);
  });
  test('medidas equivalentes viram a mesma palavra', () => {
    for (const [a, b] of [['10,00 ML', '10ml'], ['0,50KG', '0,5 kg'], ['1.000 ml', '1000ML'], ['(23 X 27)CM', '23x27 cm'], ['2 litros', '2L']]) assert.equal(medidas(a), medidas(b));
    assert.notEqual(medidas('1,5 ml'), medidas('15 ml')); assert.equal(medidas('FORMATO A4,75G/M2'), 'formato a4 75g m2');
  });
  test('itens: filtro por unidade e por tipo', () => {
    const areias = ief.unidades.indexOf('Hospital Geral de Areias'); assert.ok(areias >= 0);
    const r = ief.buscar('', { unidade: areias, limite: 9999 }); assert.ok(r.total > 50); assert.ok(r.resultados.every((x) => x.unidades.includes(areias)));
    assert.ok(ief.buscar('elevador', { tipo: 'S' }).resultados.every((x) => x.tipo !== 'M')); assert.equal(ief.buscar('zzzzz').total, 0); assert.ok(ief.buscar('dedetização').total > 0);
    const p = ief.buscar('seringa xyzabc'); assert.equal(p.exatos, 0); assert.ok(p.total > 0);
  });
  test('itens: sal ou ácido não é ligado a outra substância', () => {
    let vistos = 0;
    for (const [pos, l] of Object.entries(ler('itens_efisco.json').M)) {
      const m = /^(?:SULFATO|CLORETO|NITRATO|ACIDO) (?:DE )?([A-Z]{5})/.exec(normalizar(indice.materiais[pos][1]).toUpperCase());
      if (m) for (const i of l) { vistos++; assert.ok(ief.itens[i].desc.slice(0, 80).includes(m[1]), `${indice.materiais[pos][1]} → ${ief.itens[i].desc.slice(0, 60)}`); }
    }
    assert.ok(vistos > 20);
  });
  test('itens: busca responde rápido', () => { ief.buscar('mesa'); const t = performance.now(); for (const q of Object.keys(ITENS)) ief.buscar(q); assert.ok((performance.now() - t) / Object.keys(ITENS).length < 60); });
  test('busca responde rápido', () => { const t = performance.now(); for (const q of Object.keys(CASOS)) b.buscar(q); assert.ok((performance.now() - t) / Object.keys(CASOS).length < 60); });
}
