// Campo para escolher o órgão: abre a lista completa e filtra enquanto a pessoa digita.
// Aceita partes do nome em qualquer ordem, sem acento, ou a sigla ("hga" acha o Hospital Geral de Areias).
import { normalizar } from './busca.js';

const LIGACOES = new Set(['de', 'da', 'do', 'das', 'dos', 'e', 'em']);
export function filtrarUnidades(nomes, texto) {
  const q = normalizar(texto).split(' ').filter(Boolean);
  const achadas = nomes.map((nome, i) => {
    const palavras = normalizar(nome).split(' '), sigla = palavras.filter((p) => !LIGACOES.has(p)).map((p) => p[0]).join('');
    if (q.length === 1 && q[0].length > 1 && sigla === q[0]) return [0, i];
    if (q.every((t) => palavras.some((p) => p.startsWith(t)))) return [1, i];
    return q.every((t) => normalizar(nome).includes(t)) ? [2, i] : null;
  });
  return achadas.filter(Boolean).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map(([, i]) => i);
}

export function iniciarUnidades(aoMudar) {
  const $ = (id) => document.getElementById(id), campo = $('unidade'), painel = $('unidade-painel'), lista = $('unidades'), limpar = $('unidade-limpar');
  let nomes = [], valor = null, ativa = -1;
  const opcoes = () => [...lista.children];
  const mostrarValor = () => { campo.value = valor == null ? '' : nomes[valor]; limpar.hidden = valor == null; };
  const fechar = () => { painel.hidden = true; campo.setAttribute('aria-expanded', 'false'); campo.removeAttribute('aria-activedescendant'); };
  function marcar(n) {
    const l = opcoes(); ativa = l.length ? (n + l.length) % l.length : -1;
    l.forEach((o, i) => o.classList.toggle('ativa', i === ativa));
    if (ativa >= 0) { campo.setAttribute('aria-activedescendant', l[ativa].id); l[ativa].scrollIntoView({ block: 'nearest' }); }
  }
  function abrir(texto = '') {
    const achadas = filtrarUnidades(nomes, texto), filtrando = Boolean(texto.trim());
    $('unidade-dica').textContent = !filtrando ? `Digite para procurar entre ${nomes.length} órgãos e unidades, pelo nome ou pela sigla.`
      : achadas.length ? `${achadas.length} de ${nomes.length} órgãos e unidades` : 'Nenhum órgão com esse nome nas compras coletadas.';
    lista.replaceChildren(...[...(filtrando ? [] : [null]), ...achadas].map((v) => {
      const o = document.createElement('li');
      o.id = `unidade-${v ?? 'todas'}`; o.setAttribute('role', 'option'); o.setAttribute('aria-selected', String(v === valor)); o.textContent = v == null ? 'Qualquer unidade' : nomes[v];
      o.addEventListener('click', () => escolher(v));
      return o;
    }));
    painel.hidden = false; campo.setAttribute('aria-expanded', 'true'); campo.removeAttribute('aria-activedescendant'); ativa = -1; lista.scrollTop = 0;
    if (filtrando && achadas.length) marcar(0);
  }
  function escolher(v) { const mudou = v !== valor; valor = v; mostrarValor(); fechar(); if (mudou) aoMudar(); }

  painel.addEventListener('mousedown', (e) => e.preventDefault());   // mantém o foco no campo ao clicar na lista
  campo.addEventListener('focus', () => { campo.select(); abrir(); });
  campo.addEventListener('click', () => { if (painel.hidden) abrir(); });
  campo.addEventListener('input', () => abrir(campo.value));
  campo.addEventListener('blur', () => { fechar(); if (!campo.value.trim()) escolher(null); else mostrarValor(); });
  campo.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (painel.hidden) abrir(); marcar(e.key === 'ArrowDown' ? ativa + 1 : ativa < 0 ? -1 : ativa - 1); }
    else if (e.key === 'Enter' && !painel.hidden && ativa >= 0) { e.preventDefault(); opcoes()[ativa].click(); }
    else if (e.key === 'Escape' && !painel.hidden) { mostrarValor(); fechar(); }
  });
  limpar.addEventListener('click', () => escolher(null));
  return { valor: () => valor, definir: (v) => { valor = v; mostrarValor(); }, carregar: (l) => { nomes = l; campo.disabled = false; } };
}
