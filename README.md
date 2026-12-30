# CATeFISCO

![Gato de óculos e crachá trabalhando em uma repartição, com pastas de CATMAT, CATSER e eFISCO na mesa](site/img/banner.jpg)

Busca gratuita que mostra, para um mesmo objeto, o código federal (CATMAT ou CATSER), a classe e-Fisco de Pernambuco mais compatível e os itens e-Fisco parecidos.

**Site: <https://filipegomes.github.io/CATeFISCO/>**

O nome junta CAT, de CATMAT e CATSER, com e-Fisco. O gato é consequência.

Criado por [Filipe Gomes](https://github.com/filipegomes) ([LinkedIn](https://www.linkedin.com/in/filipeavgomes/)).

O site é estático: não tem servidor, banco de dados, chave de API nem cadastro. As buscas rodam no navegador e as similaridades são calculadas antes da publicação.

## Rodar

```sh
python3 -m http.server 8000 -d site
```

Abra <http://localhost:8000>. A cada envio para a branch `main`, o GitHub Actions roda os testes e publica a pasta `site/` no GitHub Pages.

## Atualizar os dados

```sh
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
.venv/bin/python pipeline/1_extrair_efisco.py                  # lê o PDF da SEFAZ
.venv/bin/python pipeline/2_baixar_catalogos.py --atualizar    # API oficial do Compras.gov.br
.venv/bin/python pipeline/3_vincular.py                        # calcula os vínculos
.venv/bin/python pipeline/4_gerar_indice.py                    # gera site/dados
.venv/bin/python pipeline/5_coletar_pncp.py                    # compras da Saúde no PNCP
.venv/bin/python pipeline/6_itens_efisco.py --atualizar        # junta com os contratos do PE Integrado
```

Se o download cair, rode o passo 2 de novo sem `--atualizar`: ele continua de onde parou.

## Como o vínculo é calculado

Não existe tabela oficial entre os catálogos. Cada objeto recebe até três classes e-Fisco, combinando:

1. **Equivalência curada** entre classes (`pipeline/equivalencias_*.txt`). Muitos códigos coincidem, mas nem sempre com o mesmo sentido: 4410 é "Fornos" no e-Fisco e "Caldeiras industriais" no CATMAT.
2. **Similaridade semântica**, com um modelo multilíngue que roda localmente.
3. **Similaridade de texto**, que cobre siglas e termos técnicos.

O e-Fisco mantém, para vários assuntos, uma classe comum e outra do "Cadastro Padronizado" (7505 e 7501, 6531 e 6590). O site mostra a padronizada antes da comum equivalente e a marca com a etiqueta "Padronizada". Os pares estão em `pipeline/equivalencias_padronizadas.txt` e são aplicados no passo 4. A SEFAZ não publica essa correspondência: ela foi montada pelos nomes e descrições das classes.

Para corrigir um vínculo, edite as equivalências ou `pipeline/vocabulario_efisco.txt` e rode os passos 3 e 4.

## Itens e-Fisco

A busca de itens é o centro do projeto: o CATMAT vale na fase externa da licitação, mas a fase interna e os pagamentos do Estado usam o código de item do e-Fisco.

Os itens vêm de duas fontes abertas:

- **PNCP** (passo 5): compras do Fundo Estadual e da Secretaria de Saúde. A descrição de cada item traz o código do e-Fisco. A primeira coleta leva mais de uma hora, porque o portal limita o ritmo; se cair, rode de novo e ela continua.
- **Contratos do PE Integrado** (passo 6): dados abertos da SAD-PE, com todos os órgãos do Estado.

Na coleta de 29/12/2026 foram 6.113 compras no PNCP. Somadas aos contratos, dão 19.204 itens de 128 unidades, 450 deles em compras do Hospital Geral de Areias.

São guardados código, descrição, ano e órgãos compradores. O dígito verificador é conferido.

A busca iguala medidas ("10 ml" e "10,00ML"), aceita erro de digitação e conhece apelidos ("soro fisiológico" é "cloreto de sódio"). Também reconhece nomes comerciais de medicamentos ("Novalgina" é "dipirona"). Para acrescentar um apelido, edite `APELIDOS` em `site/busca.js`; para um nome comercial, `site/marcas.js`. Os testes conferem se cada nome comercial leva a um item. O endereço guarda a busca: `?tipo=E&unidade=Hospital+Geral+de+Areias` abre os itens que aparecem nas compras do hospital.

Um item só é ligado a um objeto federal quando o objeto principal ("cadeira") ou o tipo de serviço ("manutenção") é o mesmo e o complemento combina. Sem isso, o botão "Achar CATMAT" busca pelo nome. Em sais e ácidos, o complemento precisa coincidir, porque trocá-lo muda a substância. Composições de obra (SINAPI, ORSE) não são ligadas a objetos.

Avaliação manual da primeira sugestão, em 29/12/2026, com todos os itens: 53 de 60 materiais e 26 de 30 serviços corretos. Dois dos erros eram de sais e ácidos e levaram à regra acima; a amostra não foi refeita depois dela.

## Imagens

Os originais ficam em `arte/`. O site usa versões reduzidas, em `site/img/`.

## Testes

```sh
node --test testes/busca.test.mjs
.venv/bin/python testes/avaliar_vinculos.py                    # conjunto de calibração
.venv/bin/python testes/avaliar_vinculos.py gabarito_cego.txt  # conjunto cego: não use para ajustar
```

## Limites

- Os itens e-Fisco **não são o catálogo completo**: só há os que aparecem em compras publicadas, concluídas ou não. A fonte não informa a classe nem se o item continua ativo.
- A maioria dos objetos federais não tem item sugerido; para eles, o site mostra a classe.
- O vínculo é uma sugestão e precisa ser conferido antes de entrar no processo.

## Sugestões e correções

Use o botão "Enviar sugestão ou correção" no site ou [abra uma issue](https://github.com/filipegomes/CATeFISCO/issues/new). São úteis: itens que não aparecem, ligações erradas e nomes usados no dia a dia que a busca não reconhece.

O formulário do site envia a mensagem para o e-mail do autor pelo [Web3Forms](https://web3forms.com), com a chave pública `CHAVE`, em `site/contato.js`. Se você reaproveitar o projeto, troque a chave pela sua. Com `CHAVE` vazia, o formulário abre uma issue preenchida no GitHub.

## Contagem de visitas

O site conta as visitas no [GoatCounter](https://www.goatcounter.com), sem cookies. O envio é feito por `site/visitas.js`, e não pelo script padrão do serviço, porque aquele inclui o texto da busca, que fica no endereço da página. Se você reaproveitar o projeto, troque `PAINEL` e `SITE` nesse arquivo.

## Fontes

- CATMAT e CATSER: [dados abertos do Compras.gov.br](https://dadosabertos.compras.gov.br)
- e-Fisco: relatório "Lista de grupos de material/serviço e classe com descrição", SEFAZ-PE, emitido em 28/12/2026
- Itens e-Fisco: [PNCP](https://pncp.gov.br) e [Contratos do PE Integrado](https://dados.pe.gov.br/dataset/contratos-peintegrado), SAD-PE, licença Creative Commons Atribuição

Projeto independente, sem vínculo com o Governo Federal ou o Governo de Pernambuco.

## Autoria e licença

Copyright 2026 Filipe Gomes. Código aberto sob a [Licença Apache 2.0](LICENSE): você pode usar, modificar e redistribuir, mantendo os créditos do arquivo [NOTICE](NOTICE). Para citar o projeto, use o botão "Cite this repository" do GitHub ou o arquivo [CITATION.cff](CITATION.cff).

Os dados de origem continuam sob as condições de cada fonte.
