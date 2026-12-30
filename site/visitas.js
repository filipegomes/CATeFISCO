// Contagem de visitas no GoatCounter, sem cookies. O script padrão deles envia também o que vem depois do "?" no endereço,
// que aqui é a busca da pessoa. Por isso o envio é feito por este arquivo: só página, site de origem e largura da tela.
// Se você reaproveitar o projeto, troque PAINEL e SITE pelos seus.
const PAINEL = 'https://filipegomes.goatcounter.com/count';
const SITE = 'filipegomes.github.io';

export function urlVisita({ pathname, hostname }, referencia, largura) {
  let origem = '';
  try { const u = new URL(referencia); if (u.hostname !== hostname) origem = u.origin; } catch { /* acesso direto */ }
  return `${PAINEL}?${new URLSearchParams({ p: pathname, t: 'CATeFISCO', ...(origem ? { r: origem } : {}), s: largura, rnd: Math.random().toString(36).slice(2, 7) })}`;
}

// Abrir o site com #nao-contar liga ou desliga a contagem neste navegador, para o autor não contar as próprias visitas.
function ignorar(avisar) {
  try {
    if (location.hash === '#nao-contar') {
      const fora = localStorage.getItem('nao-contar') !== '1';
      fora ? localStorage.setItem('nao-contar', '1') : localStorage.removeItem('nao-contar');
      history.replaceState(null, '', location.pathname + location.search);
      avisar(fora ? 'As visitas deste navegador não serão mais contadas.' : 'As visitas deste navegador voltaram a ser contadas.');
    }
    return localStorage.getItem('nao-contar') === '1';
  } catch { return false; }   // armazenamento bloqueado
}

export function contarVisita(avisar) {
  if (ignorar(avisar) || location.hostname !== SITE || navigator.webdriver) return;
  const enviar = () => fetch(urlVisita(location, document.referrer, screen.width), { mode: 'no-cors', credentials: 'omit', referrerPolicy: 'origin', keepalive: true }).catch(() => { /* bloqueado ou sem rede: o site segue igual */ });
  if (document.visibilityState === 'visible') return enviar();
  document.addEventListener('visibilitychange', function espera() { if (document.visibilityState === 'visible') { document.removeEventListener('visibilitychange', espera); enviar(); } });
}
