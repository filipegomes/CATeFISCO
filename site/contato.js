// Formulário de contato. O site não tem servidor, então a mensagem sai por um destes caminhos:
//  - sem CHAVE: abre uma issue já preenchida no GitHub (quem envia precisa de conta, e o texto fica público);
//  - com CHAVE: vai para o e-mail do autor pelo Web3Forms. A chave é gratuita, criada em https://web3forms.com,
//    e pode ficar pública: ela só permite enviar mensagens para o e-mail cadastrado.
const CHAVE = '1e3cf7f9-c903-44a3-9d8c-1a276db19533';
const REPOSITORIO = 'https://github.com/filipegomes/CATeFISCO';

export const linkIssue = (assunto, mensagem) => `${REPOSITORIO}/issues/new?${new URLSearchParams({ title: `${assunto}: ${mensagem.replace(/\s+/g, ' ').slice(0, 60)}`, body: mensagem })}`;
export const corpoEmail = (chave, assunto, mensagem, email) => ({ access_key: chave, subject: `CATeFISCO: ${assunto}`, from_name: 'Site CATeFISCO', message: mensagem, ...(email ? { email, replyto: email } : {}) });

export function iniciarContato(chave = CHAVE) {
  const $ = (id) => document.getElementById(id), janela = $('contato'), form = $('form-contato'), situacao = $('contato-situacao');
  $('contato-email-campo').hidden = !chave;
  $('contato-enviar').textContent = chave ? 'Enviar' : 'Continuar no GitHub';
  $('contato-nota').textContent = chave ? 'A mensagem vai para o autor pelo serviço Web3Forms. Não inclua dados sigilosos do processo.'
    : 'O GitHub abre com a mensagem pronta para você confirmar. É preciso ter uma conta gratuita, e o texto fica público: não inclua dados pessoais nem sigilosos.';
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-contato]');
    if (!b) return;
    situacao.textContent = '';
    if (b.dataset.contato) $('contato-assunto').value = b.dataset.contato;
    if (b.dataset.busca && !$('contato-mensagem').value.trim()) $('contato-mensagem').value = `Procurei por “${b.dataset.busca}” e não encontrei.\n`;
    janela.showModal(); $('contato-mensagem').focus();
  });
  $('contato-fechar').addEventListener('click', () => janela.close());
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const assunto = $('contato-assunto').value, mensagem = $('contato-mensagem').value.trim();
    if (!mensagem) { situacao.textContent = 'Escreva a mensagem antes de enviar.'; $('contato-mensagem').focus(); return; }
    if (!chave) { window.open(linkIssue(assunto, mensagem), '_blank', 'noopener'); janela.close(); return; }
    $('contato-enviar').disabled = true; situacao.textContent = 'Enviando…';
    const dados = new FormData();   // dispensa a consulta prévia (CORS) que o navegador faz ao enviar JSON
    for (const [k, v] of Object.entries(corpoEmail(chave, assunto, mensagem, $('contato-email').value.trim()))) dados.append(k, v);
    try {
      const r = await fetch('https://api.web3forms.com/submit', { method: 'POST', body: dados });
      if (!r.ok || !(await r.json()).success) throw new Error(r.status);
      form.reset(); situacao.textContent = 'Mensagem enviada. Obrigado!';
    } catch {   // sem rede, ou barrado pela proteção contra robôs do Web3Forms
      const link = Object.assign(document.createElement('a'), { href: linkIssue(assunto, mensagem), target: '_blank', rel: 'noopener', textContent: 'envie pelo GitHub' });
      situacao.replaceChildren('Não foi possível enviar. O texto continua aqui: tente de novo ou ', link, ' (o texto fica público).');
    }
    $('contato-enviar').disabled = false;
  });
}
