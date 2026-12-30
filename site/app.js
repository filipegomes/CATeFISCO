import { Busca, ItensEfisco, materialPorCodigo, filtrarItens, itemValido, formatarItem } from './busca.js';
import { iniciarContato } from './contato.js';
import { iniciarUnidades } from './unidades.js';
import { contarVisita } from './visitas.js';

const $ = (id) => document.getElementById(id);
const NIVEIS = ['Baixa', 'Média', 'Alta'];
const EXEMPLOS = ['cadeira de escritório', 'papel a4', 'dipirona', 'notebook', 'manutenção de elevador', 'locação de veículo'];
const LIMITE_ITENS = 100;
const num = (n) => n.toLocaleString('pt-BR');
let carregando = true;   // as características dos objetos chegam depois da primeira tela
const unidade = iniciarUnidades(() => pesquisar());
let busca, codigos, inativos, aguardando, itensEfisco;
const escolhidos = new Map(); // objeto -> item e-Fisco escolhido para a cópia
const CONSULTA_ITEM = 'https://efisco.sefaz.pe.gov.br/sfi_fin_gbp/PRConsultarCatalogoMaterial';

function el(tag, attrs = {}, ...filhos) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) k.startsWith('on') ? e.addEventListener(k.slice(2), v) : k === 'class' ? (e.className = v) : e.setAttribute(k, v);
  e.append(...filhos.filter((f) => f != null));
  return e;
}

async function baixar(caminho, tipo = 'json') {
  const r = await fetch(`dados/${caminho}`);
  if (!r.ok) throw new Error(`${caminho}: ${r.status}`);
  return r[tipo]();
}

let relogio;
async function copiar(texto, msg) {
  try { await navigator.clipboard.writeText(texto); } catch { msg = 'O navegador bloqueou a cópia. Selecione o código e copie manualmente.'; }
  $('aviso').textContent = msg;
  mostrarAviso();
}
function mostrarAviso() { $('aviso').classList.add('ver'); clearTimeout(relogio); relogio = setTimeout(() => $('aviso').classList.remove('ver'), 2200); }

const botaoCodigo = (codigo, rotulo, ef) => el('button', { type: 'button', class: ef ? 'codigo ef' : 'codigo', title: `Copiar ${rotulo} ${codigo}`, 'aria-label': `Copiar ${rotulo} ${codigo}`, onclick: () => copiar(String(codigo), `${rotulo} ${codigo} copiado`) }, String(codigo));
const PADRONIZADA = /CADASTRO PADRONIZADO/;
function linhaClasse(c) {
  const nome = busca.efisco[c][0], tag = PADRONIZADA.test(nome) ? el('span', { class: 'tag', title: 'Classe do “Cadastro Padronizado” da SEFAZ' }, 'Padronizada') : null;
  return el('div', { class: 'classe' }, botaoCodigo(c, 'e-Fisco', true), el('span', {}, nome.replace(/ - CADASTRO PADRONIZADO$/, ''), tag ? ' ' : null, tag));
}

function textoProcesso(d, codigo, descricao) {
  const c = d.efisco[0], item = escolhidos.get(d);
  return `${descricao}\n${d.tipo === 'M' ? 'CATMAT' : 'CATSER'}: ${codigo}\ne-Fisco (classe): ${c} - ${busca.efisco[c][0]}${item ? `\ne-Fisco (item): ${item.texto} - ${item.desc}` : ''}`;
}

// Quem já comprou, da compra mais recente para a mais antiga. A unidade filtrada vem primeiro.
function origem(x) {
  const nomes = x.unidades.map((u) => itensEfisco.unidades[u]), f = unidadeEscolhida();
  if (f != null && x.unidades.includes(f)) nomes.unshift(...nomes.splice(x.unidades.indexOf(f), 1));
  const resto = nomes.length - 1;
  return `${nomes.length ? nomes[0] + (resto ? ` e mais ${resto}` : '') + '. ' : ''}Última compra publicada em ${x.ano}.`;
}
const unidadeEscolhida = () => unidade.valor();

function linhaItem(x, d, aoEscolher) {
  const escolhido = escolhidos.get(d) === x;
  const acoes = d ? [el('button', { type: 'button', class: 'copiar', 'aria-pressed': String(escolhido), 'aria-label': `Usar o item e-Fisco ${x.texto} na cópia`, onclick: () => {
    escolhido ? escolhidos.delete(d) : escolhidos.set(d, x); aoEscolher();
    $('aviso').textContent = escolhido ? 'Item retirado da cópia' : `Item ${x.texto} entra em “Copiar os dois”`; mostrarAviso();
  } }, escolhido ? 'Escolhido' : 'Usar este')] : [
    el('button', { type: 'button', class: 'copiar', 'aria-label': `Copiar item e-Fisco ${x.texto} com a descrição`, onclick: () => copiar(`${x.desc}\ne-Fisco (item): ${x.texto}`, `Item ${x.texto} copiado`) }, 'Copiar'),
    el('button', { type: 'button', class: 'copiar', 'aria-label': `Procurar o CATMAT ou CATSER do item ${x.texto}`, onclick: () => acharFederal(x) }, x.tipo === 'M' ? 'Achar CATMAT' : 'Achar CATSER')];
  return el('li', {}, el('span', {}, botaoCodigo(x.texto, 'item e-Fisco', true)), el('span', {}, x.desc, x.ano ? el('span', { class: 'ano' }, origem(x)) : null), el('span', { class: 'acoes' }, ...acoes));
}

// Com objeto parecido já calculado, abre o item; sem ele, busca o nome do item no catálogo federal.
function acharFederal(x) {
  const tem = itensEfisco.objetosDoItem(x.codigo).length;
  $('q').value = tem ? x.texto : x.desc.split(' - ')[0].replace(/^SERVICOS? DE /, '').toLowerCase();
  document.querySelector(`[name=tipo][value="${tem ? '' : x.tipo === 'M' ? 'M' : 'S'}"]`).checked = true;
  pesquisar(); window.scrollTo({ top: 0 });
}

const avisarFalta = (q) => el('button', { type: 'button', class: 'mais', 'data-contato': 'Item que não aparece', 'data-busca': q }, 'Avisar que falta este item');
const sugerirNome = (q) => el('button', { type: 'button', class: 'mais', 'data-contato': 'Outro nome para um objeto', 'data-busca': q }, 'Tem outro nome? Sugerir');
const avisoItens = () => el('p', { class: 'menor' }, 'Itens que aparecem em compras publicadas pelo Estado, concluídas ou não. Confirme se o item está ativo no ', el('a', { href: CONSULTA_ITEM, target: '_blank', rel: 'noopener' }, 'catálogo do e-Fisco'), '.');

// Reserva o lugar no cartão e preenche quando os itens terminam de carregar.
function painelEfisco(d, consulta) {
  const lugar = el('div');
  itensProntos.then(() => {
    const itens = itensEfisco?.doObjeto(d, consulta) || [];
    if (!itens.length) return;
    const lista = el('ul'), corpo = el('div', { class: 'itens' }, avisoItens(), lista);
    const desenhar = () => lista.replaceChildren(...itens.map((x) => linhaItem(x, d, desenhar)));
    const det = el('details', { class: 'ef' }, el('summary', {}, itens.length === 1 ? 'Ver 1 item e-Fisco parecido' : `Ver ${itens.length} itens e-Fisco parecidos`), corpo);
    det.addEventListener('toggle', () => { if (det.open && !lista.childElementCount) desenhar(); });
    lugar.replaceWith(det);
  });
  return lugar;
}

// Itens e-Fisco que atendem à busca: poucos no resultado geral, todos na aba própria.
function painelDireto(q, tipo, limite) {
  if (!itensEfisco || /^[\d-]+$/.test(q)) return [];
  const so = tipo === 'E', un = unidadeEscolhida(), r = itensEfisco.buscar(q, { tipo: so ? null : tipo || null, unidade: un, limite: limite || (so ? 50 : 5) });
  const onde = un == null ? '' : ` nas compras de ${itensEfisco.unidades[un]}`;
  if (!r.total) return so || un != null ? [el('p', { class: 'objeto' }, `Nenhum item e-Fisco encontrado${q ? ` para “${q}”` : ''}${onde}. Tente menos palavras${un == null ? '' : ' ou escolha “Qualquer unidade”'}. O item ainda pode existir no e-Fisco.`, q ? el('span', { class: 'falta' }, avisarFalta(q), ' ', sugerirNome(q)) : null)] : [];
  const resta = r.total - r.resultados.length;
  return [el('section', { class: 'objeto itens' }, el('h2', {}, `${num(r.total)} ${r.total === 1 ? 'item' : 'itens'} e-Fisco${q ? ` para “${q}”` : ''}${onde}`),
    r.apelido ? el('p', { class: 'menor' }, r.apelido.marca ? `“${r.apelido.termo}” é nome comercial. A busca usou o princípio ativo: “${r.apelido.nome}”.` : `No e-Fisco, “${r.apelido.termo}” aparece como “${r.apelido.nome}”.`) : null,
    r.exatos < r.total ? el('p', { class: 'menor' }, r.exatos ? `${r.exatos === 1 ? 'Só o primeiro tem' : `Os ${r.exatos} primeiros têm`} todas as palavras; os demais são os mais próximos.` : 'Nenhum item tem todas as palavras; estes são os mais próximos.') : null, avisoItens(),
    el('ul', {}, ...r.resultados.map((x) => linhaItem(x))),
    resta ? el('button', { type: 'button', class: 'mais', onclick: () => {
      if (so) return $('diretos').replaceChildren(...painelDireto(q, tipo, r.resultados.length + 100));
      document.querySelector('[name=tipo][value=E]').checked = true; pesquisar();
    } }, so ? `Mostrar mais (${num(resta)} restantes)` : `Ver todos os ${num(r.total)} itens`) : null,
    r.exatos ? null : el('p', { class: 'menor' }, 'Não era isso? O item ainda pode existir no e-Fisco. ', avisarFalta(q), ' ', sugerirNome(q)))];
}

function painelItens(d, consulta, codigoAlvo) {
  const corpo = el('div', { class: 'itens' });
  const det = el('details', {}, el('summary', {}, d.itens === 1 ? 'Ver o código CATMAT' : `Ver os ${num(d.itens)} códigos CATMAT`), corpo);
  det.addEventListener('toggle', async () => {
    if (!det.open || corpo.childElementCount) return;
    corpo.append(el('p', { class: 'menor' }, 'Carregando…'));
    let itens;
    try { itens = (await baixar(`itens/${d.codigo % 256}.json`))[d.codigo]; }
    catch { corpo.replaceChildren(); det.open = false; copiarErro(); return; }
    const lista = el('ul'), info = el('p', { class: 'menor' });
    const filtro = el('input', { type: 'search', placeholder: 'Filtrar por característica: material, medida, cor…', 'aria-label': `Filtrar códigos de ${d.nome}` });
    const desenhar = (texto) => {
      let vis = codigoAlvo && !filtro.value ? [...itens].sort((a, b) => (b[0] === codigoAlvo) - (a[0] === codigoAlvo)) : filtrarItens(itens, texto, d.nome);
      info.textContent = vis.length > LIMITE_ITENS ? `Mostrando os ${LIMITE_ITENS} mais próximos de ${num(vis.length)}. Use o filtro para achar os demais.` : '';
      lista.replaceChildren(...vis.slice(0, LIMITE_ITENS).map(([cod, desc]) => el('li', {}, el('span', {}, botaoCodigo(cod, 'CATMAT')), el('span', {}, desc || d.nome),
        el('button', { type: 'button', class: 'copiar', 'aria-label': `Copiar CATMAT ${cod} e e-Fisco`, onclick: () => copiar(textoProcesso(d, cod, `${d.nome}${desc ? ', ' + desc : ''}`), 'CATMAT e e-Fisco copiados') }, 'Copiar os dois'))));
    };
    filtro.addEventListener('input', () => desenhar(filtro.value || consulta));
    corpo.replaceChildren(...(itens.length > 8 ? [filtro] : []), info, lista);
    desenhar(consulta);
  });
  if (codigoAlvo) det.open = true;
  return det;
}
const copiarErro = () => { $('aviso').textContent = 'Não foi possível carregar os códigos. Verifique a conexão e tente de novo.'; $('aviso').classList.add('ver'); setTimeout(() => $('aviso').classList.remove('ver'), 3500); };

function cartao(d, consulta, codigoAlvo) {
  const mat = d.tipo === 'M', [principal, ...outras] = d.efisco;
  return el('li', { class: 'objeto' },
    el('div', { class: 'par' },
      el('div', { class: 'lado' },
        el('p', { class: 'rotulo' }, mat ? 'CATMAT' : 'CATSER'),
        el('h3', {}, d.nome),
        el('p', { class: 'menor' }, mat ? `Classe ${d.classe}: ${d.grupo}` : d.grupo),
        mat ? null : el('p', { class: 'menor' }, botaoCodigo(d.codigo, 'CATSER'), ' ', el('button', { type: 'button', class: 'copiar', onclick: () => copiar(textoProcesso(d, d.codigo, d.nome), 'CATSER e e-Fisco copiados') }, 'Copiar os dois'))),
      el('div', { class: 'lado ef' },
        el('p', { class: 'rotulo' }, 'Classe e-Fisco', el('span', { class: `nivel n${d.nivel}` }, NIVEIS[d.nivel])),
        linhaClasse(principal),
        outras.length ? el('div', { class: 'alternativas' }, ...outras.map(linhaClasse)) : null)),
    mat ? painelItens(d, consulta, codigoAlvo) : null,
    painelEfisco(d, consulta));
}

async function resolver(q, tipo) {
  const comDigito = q.match(/^(\d{3,7})\s*-\s*(\d)$/);
  if (comDigito || /^\d{5,8}$/.test(q)) {
    await itensProntos;
    const codigo = Number(comDigito ? comDigito[1] + comDigito[2] : q), item = itensEfisco?.porCodigo(codigo);
    if (item) {
      const docs = itensEfisco.objetosDoItem(codigo).map((o) => busca.docs[o.tipo === 'M' ? o.pos : busca.nMateriais + o.pos]).filter((d) => !tipo || d.tipo === tipo);
      const federal = comDigito ? [] : (await resolverFederal(q, tipo)).saida;
      return { msg: `Item e-Fisco ${item.texto} encontrado. ${docs.length ? 'Abaixo, os objetos federais parecidos.' : 'Nenhum objeto federal parecido foi identificado; busque pelo nome.'}${federal.length ? ` O mesmo número também é um código federal.` : ''}`, item, saida: [...federal, ...docs.map((d) => [d])] };
    }
    if (comDigito) return { msg: !itensEfisco ? 'Não foi possível carregar os itens e-Fisco. Recarregue a página para tentar de novo.' : itemValido(codigo) ? `O item ${formatarItem(codigo)} não aparece nas compras publicadas. Consulte-o no catálogo do e-Fisco.` : `O dígito verificador de ${formatarItem(codigo)} não confere. Revise o código.`, saida: [] };
  }
  return resolverFederal(q, tipo);
}

async function resolverFederal(q, tipo) {
  if (/^\d{1,7}$/.test(q)) {
    const saida = [], n = Number(q);
    if (tipo !== 'S') {
      codigos ||= await baixar('codigos.bin', 'arrayBuffer');
      const p = materialPorCodigo(codigos, n);
      if (p >= 0) saida.push([busca.docs[p], n]);
    }
    if (tipo !== 'M') { const s = busca.servicoPorCodigo(n); if (s) saida.push([s]); }
    let msg = saida.length ? `Código ${q} encontrado.` : `Nenhum CATMAT ou CATSER ativo com o código ${q}.`;
    if (!saida.length && !busca.efisco[q] && tipo !== 'S') {
      inativos ||= await baixar('inativos.json');
      const nome = Object.keys(inativos).find((k) => inativos[k].includes(n));
      if (nome) return { msg: `O CATMAT ${q} pertence a “${nome}”, objeto desativado no catálogo federal. Veja os objetos vigentes mais próximos.`, saida: busca.buscar(nome, { tipo: 'M', limite: 10 }).resultados.map((d) => [d]) };
    }
    if (busca.efisco[q]) {
      const r = busca.porClasseEfisco(q);
      saida.push(...r.resultados.filter((d) => !tipo || d.tipo === tipo).map((d) => [d]));
      msg = `Classe e-Fisco ${q}: ${busca.efisco[q][0]}. ${num(r.total)} objetos têm essa classe entre as sugestões.`;
    }
    return { msg, saida };
  }
  const r = busca.buscar(q, { tipo: tipo || null });
  const msg = !r.total ? `Nada encontrado para “${q}”. Tente o nome genérico do objeto, sem marca ou medidas.`
    : r.total > r.resultados.length ? `Os ${r.resultados.length} objetos mais próximos de “${q}”.` : `${r.total} ${r.total === 1 ? 'objeto' : 'objetos'} para “${q}”.`;
  return { msg, saida: r.resultados.map((d) => [d]) };
}

let vez = 0;
async function pesquisar(gravar = true) {
  const q = $('q').value.trim(), tipo = document.querySelector('[name=tipo]:checked').value, minha = ++vez, un = unidade.valor(), temUn = un != null;
  if (!busca) return;
  $('inicio').hidden = Boolean(q || temUn);
  if (gravar) { const p = new URLSearchParams(); if (q) p.set('q', q); if (tipo) p.set('tipo', tipo); if (temUn) p.set('unidade', itensEfisco.unidades[un]); history.replaceState(null, '', p.size ? `?${p}` : location.pathname); }
  const codigo = /^\d{1,8}(\s*-\s*\d)?$/.test(q);
  if (!q || (tipo === 'E' && !codigo)) {   // só itens e-Fisco: aba própria, ou uma unidade escolhida sem texto
    $('lista').replaceChildren();
    if (q) $('estado').textContent = 'Buscando nos itens e-Fisco…';
    await itensProntos;
    if (minha !== vez) return;
    $('estado').textContent = !q && !temUn ? (tipo === 'E' ? 'Digite um objeto ou escolha uma unidade para ver os itens das compras dela.' : resumo) : !itensEfisco ? 'Não foi possível carregar os itens e-Fisco. Recarregue a página para tentar de novo.' : '';
    $('diretos').replaceChildren(...(q || temUn ? painelDireto(q, 'E') : []));
    return;
  }
  try {
    const { msg, saida, item } = await resolver(q, tipo === 'E' ? '' : tipo);
    if (minha !== vez) return;
    const cedo = carregando && !saida.length && !item;   // ainda não dá para dizer que nada foi encontrado
    $('estado').textContent = cedo ? 'Buscando…' : msg;
    $('lista').replaceChildren(...saida.map(([d, alvo]) => cartao(d, item ? item.desc : q, alvo)));
    if (!cedo && !saida.length && !item && !msg.includes('não confere')) $('estado').append(' ', avisarFalta(q), ' ', sugerirNome(q));
    $('diretos').replaceChildren(...(item ? [el('div', { class: 'objeto itens' }, el('ul', {}, linhaItem(item)), avisoItens())] : []));
    if (!item) itensProntos.then(() => { if (minha === vez) $('diretos').replaceChildren(...painelDireto(q, tipo)); });
  } catch { if (minha === vez) $('estado').textContent = 'Não foi possível carregar os dados desta busca. Verifique a conexão e tente de novo.'; }
}

let resumo = '', liberarItens;
const itensProntos = new Promise((r) => { liberarItens = r; });
async function iniciar() {
  const p = new URLSearchParams(location.search);
  if (p.get('q')) $('q').value = p.get('q');
  const r = document.querySelector(`[name=tipo][value="${['M', 'S', 'E'].includes(p.get('tipo')) ? p.get('tipo') : ''}"]`); r.checked = true;
  $('form').addEventListener('submit', (e) => { e.preventDefault(); clearTimeout(aguardando); pesquisar(); });
  $('q').addEventListener('input', () => { clearTimeout(aguardando); aguardando = setTimeout(pesquisar, 180); });
  document.querySelectorAll('[name=tipo]').forEach((x) => x.addEventListener('change', () => pesquisar()));
  $('exemplos').append(...EXEMPLOS.map((t) => el('button', { type: 'button', onclick: () => { $('q').value = t; pesquisar(); } }, t)));
  try {
    const indice = await baixar('indice.json');
    busca = new Busca(indice);
    resumo = `${num(indice.totais.itens)} materiais e ${num(indice.totais.servicos)} serviços federais ligados a ${num(indice.totais.efisco)} classes e-Fisco, com busca nos itens do e-Fisco.`;
    $('data').textContent = `Dados de ${indice.gerado.split('-').reverse().join('/')}.`;
  } catch { $('estado').textContent = 'Não foi possível carregar os catálogos. Recarregue a página para tentar de novo.'; return; }
  baixar('itens_efisco.json').then((d) => {
    itensEfisco = new ItensEfisco(d);
    $('n-itens').textContent = num(itensEfisco.itens.length);
    unidade.carregar(itensEfisco.unidades);
    const pedida = itensEfisco.unidades.indexOf(p.get('unidade'));
    if (pedida >= 0) { unidade.definir(pedida); liberarItens(); pesquisar(false); }
  }).catch(() => { /* sem os itens, a busca por classe continua funcionando */ }).finally(() => liberarItens());
  await pesquisar(false);
  try { busca.adicionarTermos(await baixar('termos.json')); }
  catch { /* sem as características, a busca por nome continua funcionando */ }
  carregando = false;
  if ($('q').value.trim() && !document.querySelector('details[open]')) await pesquisar(false);
}
iniciarContato();
contarVisita((msg) => { $('aviso').textContent = msg; mostrarAviso(); });
iniciar();
