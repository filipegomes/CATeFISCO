// Motor de busca: roda inteiro no navegador, sem servidor e sem API.
import { MARCAS } from './marcas.js';

const VAZIAS = new Set('de da do das dos e em para com sem por a o as os no na nos nas ao um uma'.split(' '));

// Termos do dia a dia -> termos usados nos catálogos.
const SINONIMOS = {
  geladeira: ['refrigerador'], freezer: ['congelador', 'refrigerador'], laptop: ['notebook'], computador: ['microcomputador'], pc: ['microcomputador'],
  desktop: ['microcomputador'], lousa: ['quadro'], tv: ['televisor'], televisao: ['televisor'], celular: ['telefone', 'smartphone'],
  xerox: ['reprografia', 'copia'], lixeira: ['lixo'], sofa: ['poltrona'], birô: ['mesa'], biro: ['mesa'], cola: ['adesivo'],
  remedio: ['medicamento'], onibus: ['microonibus'], carro: ['automovel', 'veiculo'], moto: ['motocicleta'], datashow: ['projetor'],
  faxina: ['limpeza'], dedetizacao: ['desinsetizacao', 'desinfestacao', 'praga'], coffee: ['buffet'], aluguel: ['locacao'], conserto: ['manutencao', 'reparo'],
  split: ['condicionado'], feijao: ['leguminosa'], lentilha: ['leguminosa'], impressao: ['grafico'], vigia: ['vigilancia'], curso: ['treinamento'], hidratante: ['creme'],
};

// Expressões populares cujo nome no catálogo é outro. O CATMAT descreve o A4 pelas medidas, não pela sigla.
const EXPRESSOES = [
  [/\b(papel )?(sulfite|oficio|resma)( de)?( papel)?( a4)?\b|\bpapel a4\b/, 'papel impressao formatado 297 210'],
  [/\bpapel a3\b/, 'papel impressao formatado 420 297'],
  [/\bnoradrenalina\b/, 'norepinefrina'], [/\badrenalina\b/, 'epinefrina'], [/\bvitamina k\b/, 'fitomenadiona'],
  ...MARCAS.map(([rx, , ativo]) => [rx, ativo]),
];
export function traduzir(consulta) {
  const n = normalizar(consulta);
  for (const [rx, novo] of EXPRESSOES) if (rx.test(n)) return n.replace(rx, novo);
  return consulta;
}

export function normalizar(s) {
  return (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

// Reduz plurais do português: "cadeiras" -> "cadeira", "aventais" -> "avental", "refeições" -> "refeicao".
export function radical(t) {
  if (t.length < 4 || /\d/.test(t)) return t;
  if (t.endsWith('oes') || t.endsWith('aes')) return t.slice(0, -3) + 'ao';
  if (t.endsWith('ais')) return t.slice(0, -2) + 'l';
  if (t.endsWith('eis')) return t.slice(0, -3) + 'el';
  if (t.endsWith('ns')) return t.slice(0, -2) + 'm';
  if (/(r|z|s)es$/.test(t)) return t.slice(0, -2);
  if (t.endsWith('s') && !t.endsWith('ss')) return t.slice(0, -1);
  return t;
}

export function tokens(s) {
  return normalizar(s).split(' ').filter((t) => t && !VAZIAS.has(t)).map(radical);
}

// true se a distância de edição (com transposição) for no máximo 1.
export function quaseIgual(a, b) {
  if (a === b) return true;
  const d = a.length - b.length;
  if (Math.abs(d) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  if (d === 0) return a.slice(i + 1) === b.slice(i + 1) || (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2));
  return d > 0 ? a.slice(i + 1) === b.slice(i) : a.slice(i) === b.slice(i + 1);
}

const PESO = { nome: 1, termo: 0.45, efisco: 0.2 };

export class Busca {
  constructor(indice) {
    this.efisco = indice.efisco;
    this.docs = [
      ...indice.materiais.map((m, i) => ({ tipo: 'M', pos: i, codigo: m[0], nome: m[1], grupo: indice.classes[m[2]], classe: m[2], itens: m[3], nivel: m[4], efisco: m[5] })),
      ...indice.servicos.map((s, i) => ({ tipo: 'S', pos: i, codigo: s[0], nome: s[1], grupo: s[2], itens: s[3], nivel: s[4], efisco: s[5] })),
    ];
    this.nMateriais = indice.materiais.length;
    this.postings = new Map();
    const porClasse = new Map(Object.entries(this.efisco).map(([c, [n]]) => [c, new Set(tokens(n))]));
    this.docs.forEach((d, i) => {
      const t = tokens(d.nome);
      d.tamanho = Math.max(1, t.length);
      d.primeiro = t[0];
      t.forEach((x) => this.#anotar(x, i, PESO.nome));
      if (d.efisco[0]) porClasse.get(d.efisco[0])?.forEach((x) => this.#anotar(x, i, PESO.efisco));
    });
    this.#fechar();
  }

  #anotar(t, i, peso) {
    let m = this.postings.get(t);
    if (!m) this.postings.set(t, (m = new Map()));
    if ((m.get(i) || 0) < peso) m.set(i, peso);
  }

  #fechar() { this.vocabulario = [...this.postings.keys()].sort(); }

  // Características dos itens (ex.: "a4", "75g"), carregadas depois da primeira tela.
  adicionarTermos(termos) {
    termos.forEach((s, i) => s.split(' ').forEach((t) => t && this.#anotar(radical(t), i, PESO.termo)));
    this.#fechar();
  }

  #expandir(t) {
    const saida = new Map([[t, 1]]);
    for (const s of SINONIMOS[t] || []) saida.set(radical(s), 0.85);
    if (t.length >= 3) {
      let a = 0, b = this.vocabulario.length;
      while (a < b) { const m = (a + b) >> 1; if (this.vocabulario[m] < t) a = m + 1; else b = m; }
      for (let n = 0; a < this.vocabulario.length && n < 80 && this.vocabulario[a].startsWith(t); a++, n++) {
        const v = this.vocabulario[a];
        if (v !== t) saida.set(v, Math.max(saida.get(v) || 0, 0.55 + 0.3 * (t.length / v.length)));
      }
    }
    if (!this.postings.has(t) && t.length >= 5 && !/\d/.test(t)) {
      for (const v of this.vocabulario) if (!saida.has(v) && quaseIgual(t, v)) saida.set(v, 0.7);
    }
    return saida;
  }

  buscar(consulta, { tipo = null, limite = 30 } = {}) {
    const q = [...new Set(tokens(traduzir(consulta)))];
    if (!q.length) return { total: 0, resultados: [] };
    const N = this.docs.length, acum = new Map();
    let somaIdf = 0;
    q.forEach((t) => {
      const melhor = new Map();
      for (const [v, f] of this.#expandir(t)) {
        const p = this.postings.get(v);
        if (p) for (const [i, w] of p) { const x = w * f; if (x > (melhor.get(i) || 0)) melhor.set(i, x); }
      }
      const idf = Math.log(1 + N / (1 + melhor.size));
      somaIdf += idf;
      for (const [i, x] of melhor) {
        const a = acum.get(i) || { s: 0, n: 0, nome: 0 };
        a.s += x * idf; a.n++; if (x > 0.5) a.nome++;
        acum.set(i, a);
      }
    });
    const saida = [];
    for (const [i, a] of acum) {
      const d = this.docs[i];
      if (tipo && d.tipo !== tipo) continue;
      const cobertura = a.n / q.length;
      if (cobertura < 0.5) continue;
      let s = (a.s / somaIdf) * cobertura ** 2;
      s += 0.35 * (a.nome / Math.max(d.tamanho, q.length));   // nome inteiro coincide com a busca
      if (d.primeiro === q[0]) s += 0.12;                      // o objeto principal vem primeiro no catálogo
      s += 0.03 * Math.log10(1 + d.itens);                     // objetos com mais itens são os mais usados
      saida.push({ doc: d, score: s });
    }
    saida.sort((a, b) => b.score - a.score || a.doc.nome.length - b.doc.nome.length);
    return { total: saida.length, resultados: saida.slice(0, limite).map((r) => r.doc) };
  }

  // Busca reversa: objetos que têm a classe e-Fisco informada entre as sugestões; os que a têm em primeiro vêm antes.
  porClasseEfisco(codigo, limite = 60) {
    const l = this.docs.filter((d) => d.efisco.includes(codigo)).sort((a, b) => a.efisco.indexOf(codigo) - b.efisco.indexOf(codigo) || b.nivel - a.nivel || b.itens - a.itens);
    return { total: l.length, resultados: l.slice(0, limite) };
  }

  servicoPorCodigo(n) { return this.docs.find((d) => d.tipo === 'S' && d.codigo === n); }
}

// Medidas escritas de formas diferentes viram a mesma palavra: "10,00 ML" e "10ml"; "0,50KG" e "0,5 kg"; "1.000" e "1000".
const UNIDADES = 'ml|mg|mcg|g|kg|cm|mm|m|m2|m3|l|lt|litros?|w|v|kv|kva|a|ah|ui|gb|tb|mb|hp|cv|btus?|polegadas?|folhas?|fls|horas?|h|graus|mhz|ghz|hz|bar|psi|mpa';
export function medidas(s) {
  return normalizar((s || '').toLowerCase()
    .replace(/(\d)\.(?=\d{3}(\D|$))/g, '$1')
    .replace(/(^|[^a-z0-9])(\d+)[.,](\d+)/g, (_, antes, a, b) => { const d = b.replace(/0+$/, ''); return antes + (d ? `${Number(a)}virg${d}` : String(Number(a))); })   // "A4,75G" não é decimal
    .replace(new RegExp(`(\\d)[\\s)]*(${UNIDADES})(?=[^a-z0-9]|$)`, 'g'), (_, n, u) => `${n}${u.replace(/^(litros?|lt)$/, 'l').replace(/^(fls|folhas?)$/, 'fl').replace(/^(horas?)$/, 'h').replace(/^btus$/, 'btu')}`)
    .replace(/(\d)\s*x\s*(?=\d)/g, '$1 '));
}

// Apelidos de uso corrente -> nome que o e-Fisco adota. Todos conferidos na lista de itens.
const APELIDOS = [
  [/\b(papel a4|resma( de papel)?( a4)?)\b/, 'papel sulfite a4'], [/\bsoro fisiologico\b/, 'cloreto de sodio'], [/\bsoro glicosado\b/, 'glicose'], [/\b(jelco|gelco|abocath)\b/, 'cateter intravenoso'], [/\bbutterfly\b/, 'scalp'],
  [/\b(descarpack|descartex|caixa (de |para )?perfuro ?cortantes?)\b/, 'coletor perfuro cortante'], [/\b(torneirinha|three way)\b/, 'torneira de 3 vias'],
  [/\b(aparelho de pressao|tensiometro)\b/, 'esfigmomanometro'], [/\bband ?aid\b/, 'curativo adesivo'], [/\bmicroporosa\b/, 'micropore'],
  [/\bnoradrenalina\b/, 'norepinefrina'], [/\badrenalina\b/, 'epinefrina'], [/\bvitamina k\b/, 'fitomenadiona'],
];
export function apelido(consulta) {
  const n = normalizar(consulta), acha = ([rx]) => rx.test(n), marca = MARCAS.find(acha), a = marca || APELIDOS.find(acha);
  return a ? { termo: n.match(a[0])[0], nome: a[1], marca: Boolean(marca), consulta: medidas(consulta).replace(a[0], a[1]) } : null;
}
const palavrasItem = (s) => medidas(s).split(' ').filter((t) => t && !VAZIAS.has(t)).map(radical);
const casa = (x, t) => x === t || (t.length > 2 && !/^\d/.test(t) && x.startsWith(t));

// Itens do e-Fisco já comprados (PNCP e PE Integrado) e os objetos federais parecidos com eles.
export class ItensEfisco {
  constructor(dados) {
    this.unidades = dados.unidades;
    this.itens = dados.itens.map(([codigo, desc, ano, tipo, unidades]) => ({ codigo, texto: formatarItem(codigo), desc, ano, tipo, unidades }));
    this.ligados = { M: dados.M, S: dados.S };
    this.porNumero = new Map(this.itens.map((x, i) => [x.codigo, i]));
  }

  // Índice palavra -> itens, montado na primeira busca. O nome (antes de " - ") pesa mais que as características.
  #indexar() {
    this.indice = new Map();
    this.itens.forEach((x, i) => {
      const nome = palavrasItem(x.desc.split(' - ')[0]);
      x.nomeTam = nome.length || 1; x.primeiro = nome[0];
      const pesos = new Map(palavrasItem(x.desc).map((t) => [t, 0.5]));
      nome.forEach((t) => pesos.set(t, 1));
      for (const [t, p] of pesos) { let l = this.indice.get(t); if (!l) this.indice.set(t, (l = [])); l.push([i, p]); }
    });
    this.vocabulario = [...this.indice.keys()];
  }

  // Palavras do índice que atendem ao termo digitado, com o quanto cada uma vale.
  #expandir(t) {
    const saida = new Map(), alvos = [[t, 1], ...(SINONIMOS[t] || []).map((s) => [radical(s), 0.85])];
    for (const v of this.vocabulario) for (const [a, f] of alvos) if (casa(v, a)) saida.set(v, Math.max(saida.get(v) || 0, v === a ? f : f * (0.6 + 0.3 * (a.length / v.length))));
    if (!saida.size && t.length >= 5 && !/\d/.test(t)) for (const v of this.vocabulario) if (quaseIgual(t, v)) saida.set(v, 0.7);
    return saida;
  }

  // Itens parecidos com o objeto; os que têm as características digitadas vêm primeiro.
  doObjeto(d, consulta = '') {
    const l = (this.ligados[d.tipo][d.pos] || []).map((i) => this.itens[i]), doNome = new Set(tokens(d.nome)), q = palavrasItem(apelido(consulta)?.consulta || consulta).filter((t) => !doNome.has(t));
    if (!q.length || !l.length) return l;
    const pontos = new Map(l.map((x) => { const p = palavrasItem(x.desc); return [x, q.filter((t) => p.some((v) => casa(v, t))).length]; }));
    return [...l].sort((a, b) => pontos.get(b) - pontos.get(a));
  }

  objetosDoItem(codigo) {
    const i = this.porNumero.get(codigo), saida = [];
    for (const tipo of ['M', 'S']) for (const [pos, l] of Object.entries(this.ligados[tipo])) { const k = l.indexOf(i); if (k >= 0) saida.push([k, tipo, Number(pos)]); }
    return saida.sort((a, b) => a[0] - b[0]).map(([, tipo, pos]) => ({ tipo, pos }));
  }

  porCodigo(codigo) { return this.itens[this.porNumero.get(codigo)]; }

  // Busca na descrição. Primeiro os itens com todas as palavras ("exatos"); se forem poucos, completa com os mais próximos.
  buscar(consulta, { tipo = null, unidade = null, limite = 50 } = {}) {
    if (!this.indice) this.#indexar();
    const outro = apelido(consulta), q = [...new Set(palavrasItem(outro ? outro.consulta : consulta))], serve = (x) => (!tipo || (tipo === 'M') === (x.tipo === 'M')) && (unidade == null || x.unidades.includes(unidade));
    const recente = (a, b) => b[1].ano - a[1].ano || a[1].desc.localeCompare(b[1].desc);
    if (!q.length) {
      const l = unidade == null ? [] : this.itens.filter(serve).map((x) => [0, x]).sort((a, b) => a[1].desc.localeCompare(b[1].desc));
      return { total: l.length, resultados: l.slice(0, limite).map(([, x]) => x), exatos: l.length };
    }
    const N = this.itens.length, acum = new Map(); let soma = 0;
    for (const t of q) {
      const melhor = new Map();
      for (const [v, f] of this.#expandir(t)) for (const [i, p] of this.indice.get(v)) if (p * f > (melhor.get(i) || 0)) melhor.set(i, p * f);
      const idf = Math.log(1 + N / (1 + melhor.size)); soma += idf;
      for (const [i, p] of melhor) { const a = acum.get(i) || { s: 0, n: 0, nome: 0 }; a.s += p * idf; a.n++; if (p > 0.5) a.nome++; acum.set(i, a); }
    }
    let l = [...acum].filter(([i]) => serve(this.itens[i])), max = 0;
    for (const [, a] of l) if (a.n > max) max = a.n;
    if (max < q.length / 2) l = [];
    const completos = l.filter(([, a]) => a.n === q.length).length, minimo = completos >= 5 ? q.length : Math.max(q.length / 2, Math.min(max, q.length - 1));
    l = l.filter(([, a]) => a.n >= minimo).map(([i, a]) => {
      const x = this.itens[i];
      return [(a.n === q.length ? 10 : 0) + a.s / soma + 0.4 * (a.nome / Math.max(x.nomeTam, q.length)) + (casa(x.primeiro || '', q[0]) ? 0.3 : 0) + 0.06 * Math.log2(1 + x.unidades.length) - (x.tipo === 'O' ? 0.5 : 0), x]; // comprado por mais unidades = mais usado
    }).sort((a, b) => b[0] - a[0] || recente(a, b));
    return { total: l.length, resultados: l.slice(0, limite).map(([, x]) => x), exatos: completos, apelido: outro };
  }
}

export const formatarItem = (codigo) => String(codigo).replace(/(\d)$/, '-$1');

// Dígito verificador do e-Fisco: módulo 11 com pesos 2, 3, 4... da direita para a esquerda.
export function itemValido(codigo) {
  const s = String(codigo), r = [...s.slice(0, -1)].reverse().reduce((a, d, i) => a + d * (i + 2), 0) % 11;
  return s.length > 1 && Number(s.at(-1)) === (r < 2 ? 0 : 11 - r);
}

// codigos.bin: n códigos uint32 em ordem crescente, seguidos de n posições uint16.
export function materialPorCodigo(buffer, codigo) {
  const n = buffer.byteLength / 6, cod = new Uint32Array(buffer, 0, n), pos = new Uint16Array(buffer, n * 4, n);
  let a = 0, b = n - 1;
  while (a <= b) { const m = (a + b) >> 1; if (cod[m] === codigo) return pos[m]; if (cod[m] < codigo) a = m + 1; else b = m - 1; }
  return -1;
}

export function filtrarItens(itens, consulta, nome) {
  const doNome = new Set(tokens(nome)), q = tokens(traduzir(consulta)).filter((t) => !doNome.has(t));
  if (!q.length) return itens;
  const pontos = itens.map((it) => { const n = normalizar(it[1]).split(' ').map(radical); return q.filter((t) => n.some((x) => x === t || (t.length > 2 && x.startsWith(t)))).length; });
  return itens.map((it, i) => [it, pontos[i]]).sort((a, b) => b[1] - a[1]).map(([it]) => it);
}
