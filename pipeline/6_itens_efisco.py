"""Inclui no site os códigos de ITEM do e-Fisco, a partir de compras já feitas pelo Estado.

Fontes: compras da Saúde no PNCP (passo 5) e contratos do PE Integrado (dados.pe.gov.br, conjunto
"contratos-peintegrado", SAD-PE, licença CC-BY). Só trazem itens já comprados; não informam a classe nem
se o item continua ativo. Rode depois dos passos 4 e 5.
"""
import hashlib, importlib, json, re, sys, urllib.request
from pathlib import Path
import numpy as np
from sklearn.feature_extraction.text import TfidfVectorizer

sys.path.insert(0, str(Path(__file__).parent))
vinc = importlib.import_module("3_vincular")
norm, embutir, DADOS = vinc.norm, vinc.embutir, vinc.DADOS
SAIDA = DADOS.parent / "site" / "dados"
CONJUNTO = "https://dados.pe.gov.br/api/3/action/package_show?id=contratos-peintegrado"
ITEM = re.compile(r"^\s*\((\d{4,8})\)\s*-\s*(.+)$", re.S)
MAX_ITENS, CORTE, FOLGA = 24, 0.62, 0.30
PERFIL = 0.20  # item de nome genérico ("CADEIRA - ...") só entra se as características combinarem com o objeto

# composições de obra: não correspondem a um objeto do CATMAT/CATSER, só aparecem na busca por código
OBRA = re.compile(r"^TABELA (SINAPI|ORSE|SICRO|SEINFRA|DER)")
SERVICO = re.compile(r"^(SERVICOS?|LOCACAO|MANUTENCAO|INSTALACAO|ELABORACAO|LICENCA|ASSENTAMENTO|CONFECCAO|APRESENTACAO|IMPOSTO|TAXA|"
                     r"EXECUCAO|DEMOLICAO|REMOCAO|RETIRADA|CONSTRUCAO|REFORMA|PINTURA|CONTRATACAO|ASSINATURA|TREINAMENTO|CURSO|SEGURO|"
                     r"FORNECIMENTO DE (REFEICAO|ENERGIA|AGUA)|TRANSPORTE|CONSULTORIA|PRESTACAO|HOSPEDAGEM|PASSAGEM|PUBLICACAO|IMPLANTACAO|"
                     r"BOLSA ESTAGIO|RECUPERACAO|RECARGA|EXAME|PROCEDIMENTO|PROJETO|COBERTURA SECURITARIA)\b")

def embutir_aos_poucos(textos, rotulo):
    """Como embutir(), mas guarda cada texto: itens novos não obrigam a recalcular os antigos."""
    arq = DADOS / "cache" / f"textos-{rotulo}.npz"
    chave = lambda t: hashlib.sha1(f"{vinc.MODELO}\n{t}".encode()).hexdigest()[:16]
    guardado = {}
    if arq.exists():
        with np.load(arq) as z:
            guardado = dict(zip(z["chaves"].tolist(), z["vetores"]))
    novos = sorted({t for t in textos if chave(t) not in guardado}, key=len)
    if novos:
        from fastembed import TextEmbedding
        m = TextEmbedding(vinc.MODELO, cache_dir=str(DADOS / "cache" / "modelos"), threads=4)
        e = np.array(list(m.embed(novos, batch_size=128)), dtype="f4")
        guardado.update(zip(map(chave, novos), e / np.linalg.norm(e, axis=1, keepdims=True)))
        np.savez(arq, chaves=np.array(list(guardado)), vetores=np.stack(list(guardado.values())))
    return np.stack([guardado[chave(t)] for t in textos])

ABREVIADOS = {"HOSP": "HOSPITAL", "REG": "REGIONAL", "GER": "GERENCIA", "DR": "DOUTOR", "UNIV": "UNIVERSITARIO", "SEC": "SECRETARIA", "TEC": "TECNICA",
              "LAB": "LABORATORIO", "EST": "ESTADUAL", "ASSIST": "ASSISTENCIA", "FARM": "FARMACEUTICA", "SUP": "SUPERINTENDENCIA", "DIR": "DIRETORIA"}
MINUSCULAS = {"DE", "DA", "DO", "DAS", "DOS", "E", "A", "O", "EM", "AO", "NA", "NO", "PARA"}
SIGLAS = {"SDS", "CPRH", "EPTI", "SECTI", "UPE", "UCP", "PE", "PROCON", "GERES", "UPA", "HGA"}
ACENTOS = [(re.compile(a), b) for a, b in [(r"cao$", "ção"), (r"coes$", "ções"), (r"encia$", "ência"), (r"ancia$", "ância"), (r"oes$", "ões")]] + [
    (re.compile(f"^{a}$"), b) for a, b in (p.split(":") for p in """saude:saúde universitario:universitário tecnica:técnica laboratorio:laboratório farmaceutica:farmacêutica getulio:getúlio
    otavio:otávio barao:barão magalhaes:magalhães publica:pública justica:justiça servico:serviço servicos:serviços aguas:águas agropecuaria:agropecuária conservatorio:conservatório musica:música
    ciencias:ciências medicas:médicas gracas:graças patrimonio:patrimônio historico:histórico artistico:artístico seguranca:segurança biologicas:biológicas agraria:agrária irmaos:irmãos policia:polícia
    cardiologico:cardiológico penitenciaria:penitenciária politicas:políticas economico:econômico gestao:gestão estrategicos:estratégicos hidricos:hídricos transito:trânsito politecnica:politécnica
    pro:pró asses:assessoria coord:coordenação serv:serviços pub:públicos integ:integrado""".split())]

def nome_unidade(bruto):
    """As duas fontes escrevem o mesmo órgão de formas diferentes; devolve um nome único e legível."""
    s = re.sub(r"^\[P\]\s*-?", "", bruto.strip().upper())
    p = [ABREVIADOS.get(t, t) for t in norm(s).upper().split()]
    if len(p) > 3 and p[0] in ("HOSPITAL", "GERENCIA") and p[-1] == "RECIFE":
        p.pop()
    saida = []
    for t in p:
        if t in SIGLAS or re.fullmatch(r"[IVX]+", t):
            saida.append(t); continue
        w = t.lower()
        for rx, novo in ACENTOS:
            w = rx.sub(novo, w)
        saida.append(w if t in MINUSCULAS else w[:1].upper() + w[1:])
    return " ".join(saida)

def com_pncp(itens):
    """Junta as compras da Saúde no PNCP; a descrição e o ano da compra mais recente prevalecem."""
    todos = {r[0]: r for r in itens}
    for c, x in json.loads((DADOS / "itens_pncp.json").read_text()).items():
        if dv(c[:-1]) != c[-1]:
            continue
        ant = todos.get(c, [c, x["desc"], 0, {}])
        for u, a in x["unidades"].items():
            ant[3][u] = max(a, ant[3].get(u, 0))
        todos[c] = [c, x["desc"] if x["ano"] >= ant[2] else ant[1], max(x["ano"], ant[2]), ant[3]]
    print(len(todos), "itens somando o PNCP;", len(todos) - len(itens), "só existem lá")
    return sorted(todos.values(), key=lambda r: int(r[0]))

def dv(corpo):
    r = sum(int(d) * (2 + i) for i, d in enumerate(reversed(corpo))) % 11
    return str(0 if r < 2 else 11 - r)

def baixar():
    arq = DADOS / "cache" / "contratos_peintegrado.json"
    if not arq.exists() or "--atualizar" in sys.argv:
        with urllib.request.urlopen(CONJUNTO, timeout=60) as r:
            recursos = json.load(r)["result"]["resources"]
        url = next(x["url"] for x in recursos if x["format"].upper() == "JSON" and x["url"] and not x["name"].lower().startswith("metadado"))
        arq.parent.mkdir(parents=True, exist_ok=True)
        with urllib.request.urlopen(url, timeout=600) as r:
            arq.write_bytes(r.read())
    return arq.read_text(encoding="utf8")

def extrair(texto):
    """O arquivo é uma sequência de objetos JSON. Guarda só código, descrição, ano e órgão comprador; nada de pessoas ou empresas."""
    dec, i, itens, invalidos = json.JSONDecoder(), 0, {}, set()
    while True:
        while i < len(texto) and texto[i] in " \r\n\t,":
            i += 1
        if i >= len(texto):
            break
        bloco, i = dec.raw_decode(texto, i)
        for r in bloco.get("data", [bloco]):
            m = ITEM.match(r.get("sDsProduto") or "")
            if not m:
                continue
            cod, desc = m[1], " ".join(m[2].split())
            if dv(cod[:-1]) != cod[-1]:
                invalidos.add(cod); continue
            ano = int((r.get("Data_Inicio") or "0")[:4] or 0)
            ant = itens.get(cod, [cod, desc, 0, {}])
            u = r.get("Secretaria_contratante") or ""
            ant[3][u] = max(ano, ant[3].get(u, 0))
            itens[cod] = [cod, desc, max(ano, ant[2]), ant[3]]
    print(len(itens), "itens e-Fisco;", len(invalidos), "com dígito verificador inválido, descartados")
    return sorted(itens.values(), key=lambda r: int(r[0]))

def partes(desc):
    nome, _, resto = desc.partition(" - ")
    return re.sub(r"^SERVICOS? DE (?=\w)", "", nome) if SERVICO.match(nome) else nome, resto

GENERICAS = set("""de da do das dos e em para com sem por a o as os no na nos nas ao aos ou tipo uso geral outros outras outro diversos area servico
prestacao equipamento material aparelho sistema produto especializado especial empresa contratacao correlato similar pessoa atividade necessidade interno interna externo externa demais""".split())
# ações de serviço: palavras diferentes para o mesmo trabalho
ACOES = {k: v for v, ks in {
    "manutencao": "manutencao reparo reparacao conserto recuperacao revisao retifica", "locacao": "locacao aluguel arrendamento",
    "instalacao": "instalacao montagem desmontagem desinstalacao assentamento", "limpeza": "limpeza higienizacao conservacao asseio lavagem",
    "pragas": "dedetizacao desinsetizacao desratizacao descupinizacao desinfestacao praga", "exame": "exame dosagem",
    "curso": "curso treinamento capacitacao aperfeicoamento formacao seminario palestra", "consultoria": "consultoria assessoria",
    "projeto": "projeto estudo elaboracao", "transporte": "transporte frete remocao mudanca translado", "seguro": "seguro",
    "vigilancia": "vigilancia seguranca", "software": "software licenca", "impressao": "impressao grafico reprografia fotocopia encadernacao",
    "alimentacao": "alimentacao refeicao buffet lanche coffee", "publicidade": "publicidade propaganda publicacao", "obra": "construcao reforma demolicao pintura",
}.items() for k in ks.split()}

# o mesmo objeto com outro nome (texto já normalizado)
IGUAIS = [(re.compile(r"\b" + a + r"\b"), b) for a, b in [
    ("(aparelho |equipamento )?(de )?ar condicionado|condicionador (de )?ar|central (de )?ar", "arcondicionado"), ("microcomputador|computador|desktop", "computador"),
    ("televisor|televisao|tv", "televisor"), ("geladeira", "refrigerador"), ("freezer", "congelador"), ("cartucho (de )?toner|toner", "toner"),
    ("ultra sonografi\\w*|ultra sonografic\\w*|ultrassonografi\\w*|ultrassom", "ultrassom"), ("raios? x", "raiox"), ("no ?break", "nobreak"), ("sulfite|xerografico|reprografico", "sulfite impressao"),
]]

# ações que já dizem qual é o serviço, mesmo sem complemento
ESPECIFICAS = {"pragas", "seguro", "vigilancia", "alimentacao", "publicidade", "impressao", "limpeza"}

# sais e ácidos: trocar o complemento muda a substância, então ele precisa aparecer logo no começo da descrição do item
QUIMICOS = "sulfato cloreto nitrato fosfato carbonato bicarbonato acetato citrato hidroxido oxido iodeto brometo fluoreto gluconato acido".split()
ROMANOS = {"i", "ii", "iii", "iv", "v", "vi"}

def raiz(t):
    """Reduz plural, gênero e sufixos: "elétricas" e "elétrico" viram "eletric"."""
    if any(c.isdigit() for c in t) or len(t) < 4:
        return t
    for fim, troca in (("oes", "ao"), ("aes", "ao"), ("ais", "al"), ("eis", "el"), ("ns", "m")):
        if t.endswith(fim):
            t = t[:-len(fim)] + troca; break
    else:
        t = t[:-2] if t[-3:] in ("res", "zes", "ses") else t[:-1] if t.endswith("s") and not t.endswith("ss") else t
    return (t.rstrip("aoe") if len(t) > 5 else t)[:8]   # palavra curta mantém a vogal: "barro" não é "barra"

GEN = {raiz(g) for g in GENERICAS}
AC = {raiz(k): v for k, v in ACOES.items()}
def raizes(s):
    s = norm(s)
    for rx, b in IGUAIS:
        s = rx.sub(b, s)
    return [r for r in (raiz(t) for t in s.split() if t not in GENERICAS) if r not in GEN and len(r) > 1]

def pontuar(objetos, vetores, itens, vn, vc, classes_obj, classes_item, termos, servico):
    """Devolve a matriz objetos x itens; -9 onde o par não é aceitável."""
    from scipy.sparse import csr_matrix
    ro = [raizes(o) for o in objetos]
    rn = [raizes(partes(d)[0]) for _, d, *_ in itens]
    rc = [set(a) | set(raizes(partes(d)[1])) for a, (_, d, *_) in zip(rn, itens)]
    acoes = lambda r: {AC[t] for t in r if t in AC}
    if servico:  # a ação vale como palavra principal; o restante descreve o alvo
        ao, ai = [acoes(r) for r in ro], [acoes(r) for r in rn]
        qo, qn = [[t for t in r if t not in AC] for r in ro], [[t for t in r if t not in AC] for r in rn]
    else:
        ao, ai = [set(r[:1]) for r in ro], [set(r[:1]) for r in rn]
        qo, qn = [r[1:] for r in ro], [r[1:] for r in rn]
    voc = {t: i for i, t in enumerate(sorted({t for l in (*ro, *rn, *rc) for t in l} | {a for l in (*ao, *ai) for a in l}))}
    df = np.zeros(len(voc)); 
    for l in rc:
        for t in l: df[voc[t]] += 1
    idf = np.log(1 + len(rc) / (1 + df))
    def mat(listas, peso=None, dividir=False):
        lin, col, val = [], [], []
        for i, l in enumerate(listas):
            l = set(l); soma = sum(idf[voc[t]] for t in l) if dividir else 1
            for t in l:
                lin.append(i); col.append(voc[t]); val.append(idf[voc[t]] / soma if peso else 1.0)
        return csr_matrix((np.array(val, "f4"), (lin, col)), shape=(len(listas), len(voc)))
    den = lambda m: np.asarray(m.todense(), dtype="f4")
    Q, C, N, O = mat(qo, True, True), mat(rc), mat(qn, True, True), mat(ro)
    AO, AI = mat(ao), mat(ai)
    cls = {c: i for i, c in enumerate(sorted({c for l in classes_obj for c in l} | {c for l in classes_item for c in l}))}
    K = np.zeros((len(objetos), len(cls)), "f4")
    for i, l in enumerate(classes_obj):
        for k, c in enumerate(l): K[i, cls[c]] = 1 if k == 0 else .6
    KI = np.zeros((len(cls), len(itens)), "f4")
    for j, l in enumerate(classes_item):
        for c, peso in zip(l, (1, .8, .6)): KI[cls[c], j] = peso
    tf = TfidfVectorizer(sublinear_tf=True, token_pattern=r"\S+", lowercase=False)
    TI = tf.fit_transform([" ".join(sorted(c)) for c in rc])
    TO = tf.transform([" ".join(raizes(t)) for t in termos])
    so, sn = np.array([bool(q) for q in qo]), np.array([bool(q) for q in qn])
    tem_acao_o, tem_acao_i = np.array([bool(a) for a in ao]), np.array([bool(a) for a in ai])
    quimicos = {raiz(q) for q in QUIMICOS}
    inicio = [set(raizes(" ".join(partes(d)))[:5]) for _, d, *_ in itens]
    outra_substancia = [(i, [j for j, n in enumerate(rn) if n[:1] == r[:1] and set(r[1:]) - ROMANOS - inicio[j]])
                        for i, r in enumerate(ro) if not servico and r[:1] and r[0] in quimicos]
    blocos = []
    for i in range(0, len(objetos), 2000):
        f = slice(i, i + 2000)
        sem_nome = vetores[f] @ vn.T
        sem = np.maximum(sem_nome, vetores[f] @ vc.T)
        cob = den(Q[f] @ C.T); cob[~so[f]] = 1            # o complemento do objeto aparece no item?
        inv = den(O[f] @ N.T); inv[:, ~sn] = 1            # o nome do item traz algo que o objeto não tem?
        principal = den(AO[f] @ AI.T) > 0
        classe = np.minimum(1, K[f] @ KI)
        perfil = np.minimum(1, 2 * den(TO[f] @ TI.T))     # características típicas do objeto que o item também tem
        if servico:
            # sem ação reconhecida dos dois lados, o alvo precisa coincidir por inteiro
            claro = np.array([bool(a & ESPECIFICAS) for a in ao[f]])[:, None] & ~so[f][:, None]
            livre = ~tem_acao_o[f][:, None] & ~tem_acao_i[None, :]
            ok = (principal & (cob >= .6) & (so[f][:, None] | ~sn[None, :] | claro | (sem_nome >= .8))) | (livre & (cob >= .7) & (inv >= .5))
        else:
            ok = principal & ((cob >= .5) & ((inv >= .34) | (cob >= .99) & so[f][:, None] | ~so[f][:, None] & (classe > 0)) | ~sn[None, :] & (classe > 0) & (perfil >= PERFIL))
        s = .35 * sem + .25 * cob + .15 * inv + .10 * classe + .15 * perfil
        s[~ok] = -9
        blocos.append(s)
    s = np.vstack(blocos)
    for i, js in outra_substancia:
        s[i, js] = -9
    return s

def classes_dos_itens(itens, servico):
    """Classe e-Fisco provável de cada item (cálculo interno, usado só como sinal; a fonte não informa a classe)."""
    efisco = [r for r in json.loads((DADOS / "efisco.json").read_text()) if r["tipo"] == "classe"]
    ok = np.array([(r["codigo"] < "1000") == servico and r["codigo"][:2] not in vinc.FORA for r in efisco])
    baixa = lambda s: " ".join((s or "").split()).lower()
    vocab = vinc.ler_vocabulario()
    termos = sorted({t for ts in vocab.values() for t in ts})
    vt = embutir(termos, "vocab"); dono = {}
    for k, r in enumerate(efisco):
        for t in vocab.get(r["codigo"], []): dono.setdefault(t, []).append(k)
    vi = embutir_aos_poucos([" ".join(partes(d))[:200].lower() for _, d, *_ in itens], "itens_s" if servico else "itens_m")
    vn = embutir_aos_poucos([partes(d)[0].lower() for _, d, *_ in itens], "itnome_s" if servico else "itnome_m")
    sem = np.maximum(vi @ embutir([baixa(r["nome"]) for r in efisco], "ef_nome").T,
                     vi @ embutir([baixa(f"{r['nome']}. {r['descricao']}")[:400] for r in efisco], "ef_desc").T)
    st = np.maximum(vi @ vt.T, vn @ vt.T)
    for i, t in enumerate(termos):
        for k in dono[t]: sem[:, k] = np.maximum(sem[:, k], st[:, i])
    tf = TfidfVectorizer(analyzer="char_wb", ngram_range=(3, 5), sublinear_tf=True)
    D = tf.fit_transform([norm(f"{r['nome']} {r['nome']} {r['descricao']} {' '.join(vocab.get(r['codigo'], []))}") for r in efisco])
    s = .6 * sem + .4 * np.asarray((tf.transform([norm(" ".join(partes(d)))[:200] for _, d, *_ in itens]) @ D.T).todense())
    s[:, ~ok] = -9
    return [[efisco[j]["codigo"] for j in l] for l in np.argsort(-s, axis=1)[:, :3]], vi

def vincular(indice, itens):
    termos = json.loads((SAIDA / "termos.json").read_text())
    # classes na ordem calculada: no índice, a padronizada vem primeiro só para exibição
    calculadas = json.loads((DADOS / "vinculos.json").read_text())
    ligacoes = {}
    for chave, servico in (("materiais", False), ("servicos", True)):
        sel = [i for i, r in enumerate(itens) if not OBRA.match(r[1]) and bool(SERVICO.match(r[1])) == servico]
        sub, objs = [itens[i] for i in sel], indice[chave]
        classes_obj = [[c for c, _ in calculadas["servico" if servico else "pdm"][str(o[0])]["classes"][:3]] for o in objs]
        nomes = [" ".join(o[1].split()).lower()[:300] for o in objs]
        ci, vc = classes_dos_itens(sub, servico)
        vn = embutir_aos_poucos([partes(d)[0].lower() for _, d, *_ in sub], "itnome_s" if servico else "itnome_m")
        s = pontuar(nomes, embutir(nomes, "obj_" + chave), sub, vn, vc, classes_obj, ci,
                    termos if not servico else nomes, servico)
        lista = []
        for linha in s:
            ordem = np.argsort(-linha)[:MAX_ITENS]
            topo = linha[ordem[0]]
            lista.append([[sel[j], round(float(linha[j]), 3)] for j in ordem if linha[j] >= max(CORTE, topo - FOLGA)])
        ligacoes[chave] = lista
        print(chave, len(sub), "itens candidatos;", sum(map(bool, lista)), "de", len(objs), "objetos com item;",
              len({i for l in lista for i, _ in l}), "itens usados")
    return ligacoes

def main():
    itens = com_pncp(extrair(baixar()))
    indice = json.loads((SAIDA / "indice.json").read_text())
    lig = vincular(indice, itens)
    (DADOS / "vinculos_itens.json").write_text(json.dumps(lig))
    tipo = lambda d: "O" if OBRA.match(d) else "S" if SERVICO.match(d) else "M"
    ligados = lambda k: {pos: [i for i, _ in l] for pos, l in enumerate(lig[k]) if l}
    for r in itens:   # unidades com nome único, da compra mais recente para a mais antiga
        un = {}
        for u, a in r[3].items():
            if u: un[nome_unidade(u)] = max(a, un.get(nome_unidade(u), 0))
        r[3] = sorted(un, key=lambda u: (-un[u], u))
    unidades = sorted({u for r in itens for u in r[3]}); pos_un = {u: i for i, u in enumerate(unidades)}
    print(len(unidades), "unidades compradoras")
    saida = {"unidades": unidades, "itens": [[int(c), d, a, tipo(d), [pos_un[u] for u in us]] for c, d, a, us in itens], "M": ligados("materiais"), "S": ligados("servicos")}
    (SAIDA / "itens_efisco.json").write_text(json.dumps(saida, ensure_ascii=False, separators=(",", ":")))

if __name__ == "__main__":
    main()
