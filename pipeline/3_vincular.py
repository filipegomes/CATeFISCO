"""Calcula, para cada PDM do CATMAT e cada serviço do CATSER, as classes e-Fisco mais compatíveis.

Combina três sinais: similaridade semântica (modelo local), similaridade textual (n-gramas)
e a equivalência curada entre classes. Tudo roda offline; nenhuma API é usada.
"""
import hashlib, json, re, unicodedata
from pathlib import Path
import numpy as np
from sklearn.feature_extraction.text import TfidfVectorizer

AQUI = Path(__file__).parent
DADOS = AQUI.parent / "dados"
MODELO = "sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2"
BONUS = [0.40, 0.33, 0.28, 0.24, 0.21]
FORA = {"98", "99"}  # grupos de uso especial (distribuição gratuita, itens genéricos, sustentáveis)

def norm(s):
    s = unicodedata.normalize("NFD", s or "").encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]+", " ", s).strip()

def ler_equivalencias(nome):
    mapa = {}
    for linha in (AQUI / nome).read_text().splitlines():
        linha = linha.split("#")[0].strip()
        if linha:
            de, para = linha.split(":")
            for c in de.split():
                mapa[c] = para.split()
    return mapa

def ler_vocabulario():
    linhas = [l for l in (AQUI / "vocabulario_efisco.txt").read_text().splitlines() if ":" in l and l[0] != "#"]
    return {l.split(":")[0].strip(): [t.strip() for t in l.split(":", 1)[1].split(",")] for l in linhas}

def embutir(textos, rotulo):
    """Vetores com cache: só recalcula quando os textos mudam."""
    pasta = DADOS / "cache"; pasta.mkdir(exist_ok=True)
    chave = hashlib.sha1("\n".join([MODELO, *textos]).encode()).hexdigest()[:12]
    arq = pasta / f"{rotulo}-{chave}.npy"
    if arq.exists():
        return np.load(arq)
    from fastembed import TextEmbedding
    m = TextEmbedding(MODELO, cache_dir=str(pasta / "modelos"), threads=4)
    e = np.array(list(m.embed(textos, batch_size=128)), dtype="f4")
    e /= np.linalg.norm(e, axis=1, keepdims=True)
    np.save(arq, e)
    return e

# (padrão no nome do serviço, classes ou prefixos e-Fisco favorecidos, peso)
REGRAS = [(re.compile(p), c.split(), b) for p, c, b in [
    (r"\b(manutencao|reparo|reparacao|conserto|recuperacao)\b", "05", .22),
    (r"\b(locacao|aluguel|arrendamento)\b", "04", .30),
    (r"\b(instalacao|montagem|desmontagem)\b", "06", .16),
    (r"\b(odontolog\w*|dentari\w*|protese dent\w*)\b", "0815", .50),
    (r"\b(ar condicionado|refrigera\w*|climatiza\w*)\b", "0504 0513 0403", .30),
    (r"\b(elevador\w*|escada rolante|escadas rolantes)\b", "0501 0515", .35),
    (r"\b(veicul\w*|automo\w*|motocicleta\w*|viatura\w*|onibus)\b", "0510 0408", .28),
    (r"\b(computador\w*|informatica|impressora\w*|microcomputador\w*|servidores)\b", "0502 0401 0812", .22),
    (r"\b(medic\w*|hospital\w*|laborator\w*|cirurgic\w*)\b", "0505 0404", .16),
    (r"\b(mobiliari\w*|movel|moveis|cadeira\w*|estofad\w*)\b", "0511 0410", .28),
    (r"\b(limpeza|higienizacao)\b.*\bhospital", "0902", .30),
    (r"\blimpeza\b.*\b(caixa|reservatorio)", "0905", .40),
    (r"\b(dedetizacao|desinsetizacao|desratizacao|descupinizacao|pragas)\b", "0903", .50),
    (r"\b(vigilancia)\b", "0301", .20),
    (r"\b(portaria|porteiro)\b", "0304", .40),
    (r"\b(recepcao|recepcionista)\b", "0712", .40),
    (r"\b(monitoramento eletronico|alarme|cftv|circuito fechado)\b", "0302 0508", .35),
    (r"\b(lavanderia)\b", "0709", .35),
    (r"\b(poda|podacao)\b", "0906", .40),
    (r"\b(jardin\w*|gramado\w*|roco|capina)\b", "0913 0909", .30),
    (r"\b(treinamento|curso|capacitacao|seminario|palestra)\b", "0803", .35),
    (r"\b(seguro)\b", "0704", .35),
    (r"\b(imovel|imoveis)\b", "0409 0414", .12),
    (r"\b(topografi\w*|georreferenci\w*|geodesi\w*)\b", "0206", .45),
    (r"\b(uniforme\w*|costura|bandeira\w*)\b", "0711", .35),
    (r"\b(fotograf\w*|filmagem)\b", "0710", .30),
    (r"\b(grafic\w*|impressao|encadernacao)\b", "0708", .20),
    (r"\b(software|sistemas?)\b.*\b(manutencao|desenvolvimento)|\b(manutencao|desenvolvimento)\b.*\bsoftware", "0812", .40),
    (r"\b(buffet|refeicao|refeicoes|alimentacao|coffee)\b", "0705", .35),
    (r"\b(passagem|passagens|hospedagem)\b", "0103", .30),
    (r"\b(correio\w*|postagem|malote)\b", "0104", .40),
    (r"\b(publicidade|propaganda)\b", "0706 0810", .30),
    (r"\b(esporti\w*|desportiv\w*|atividade fisica)\b", "0818", .30),
]]

def candidatos(consultas, vetores, efisco, vefs, vet, D, permitidas, priores, regras):
    sem = np.maximum.reduce([vetores @ v.T for v in vefs])
    lex = np.asarray((vet.transform([norm(c) for c in consultas]) @ D.T).todense())
    texto = 0.6 * sem + 0.4 * lex
    pos = {r["codigo"]: i for i, r in enumerate(efisco)}
    saida = []
    for i, consulta in enumerate(consultas):
        s = texto[i].copy()
        for k, cod in enumerate(priores[i]):
            s[pos[cod]] += BONUS[min(k, 4)]
        if regras:
            n = norm(consulta)
            for rx, alvos, bonus in REGRAS:
                if rx.search(n):
                    for j, r in enumerate(efisco):
                        if any(r["codigo"].startswith(a) for a in alvos):
                            s[j] += bonus
        s[~permitidas] = -9
        ordem = np.argsort(-s)[:4]
        topo, folga = s[ordem[0]], s[ordem[0]] - s[ordem[1]]
        apoiado = bool(priores[i]) and efisco[ordem[0]]["codigo"] in priores[i]
        unico = apoiado and len(priores[i]) == 1
        nivel = 2 if (unico and topo >= .60) or (apoiado and topo >= .75 and folga >= .08) else \
                1 if apoiado and topo >= .50 or topo >= .72 else 0
        saida.append({"nivel": nivel,
                      "classes": [[efisco[j]["codigo"], round(float(s[j]), 3)] for j in ordem if s[j] >= topo - .30]})
    return saida

def main():
    efisco = [r for r in json.loads((DADOS / "efisco.json").read_text()) if r["tipo"] == "classe"]
    pdm = json.loads((DADOS / "catmat_pdm.json").read_text())
    serv = json.loads((DADOS / "catser.json").read_text())
    baixa = lambda s: " ".join((s or "").split()).lower()
    vn = embutir([baixa(r["nome"]) for r in efisco], "ef_nome")
    vd = embutir([baixa(f"{r['nome']}. {r['descricao']}")[:400] for r in efisco], "ef_desc")
    # vocabulário: cada classe recebe o melhor valor entre seus objetos típicos
    vocab = ler_vocabulario()
    termos = sorted({t for ts in vocab.values() for t in ts})
    vt = embutir(termos, "vocab"); it = {t: i for i, t in enumerate(termos)}
    maximo = max(len(t) for t in vocab.values())
    camadas = [np.stack([vt[it[vocab[r["codigo"]][k]]] if k < len(vocab.get(r["codigo"], [])) else np.zeros(vt.shape[1], "f4")
                         for r in efisco]) for k in range(maximo)]
    vefs = [vn, vd, *camadas]
    vp = embutir([baixa(p["nomePdm"]) for p in pdm], "pdm")
    vs = embutir([baixa(s["nomeServico"])[:300] for s in serv], "serv")
    vet = TfidfVectorizer(analyzer="char_wb", ngram_range=(3, 5), sublinear_tf=True)
    D = vet.fit_transform([norm(f"{r['nome']} {r['nome']} {r['descricao']} {' '.join(vocab.get(r['codigo'], []))}") for r in efisco])
    material = np.array([r["codigo"] >= "1000" and r["codigo"][:2] not in FORA for r in efisco])
    servico = np.array([r["codigo"] < "1000" for r in efisco])
    eqm, eqs = ler_equivalencias("equivalencias_materiais.txt"), ler_equivalencias("equivalencias_servicos.txt")
    m = candidatos([p["nomePdm"] for p in pdm], vp, efisco, vefs, vet, D, material,
                   [eqm.get(str(p["codigoClasse"]).zfill(4), []) for p in pdm], False)
    s = candidatos([x["nomeServico"] for x in serv], vs, efisco, vefs, vet, D, servico,
                   [eqs.get(str(x["codigoGrupo"]), []) for x in serv], True)
    v = {"pdm": {str(p["codigoPdm"]): r for p, r in zip(pdm, m)},
         "servico": {str(x["codigoServico"]): r for x, r in zip(serv, s)}}
    (DADOS / "vinculos.json").write_text(json.dumps(v, ensure_ascii=False))
    for k in v:
        n = [r["nivel"] for r in v[k].values()]
        print(k, len(n), "alta", n.count(2), "média", n.count(1), "baixa", n.count(0))

if __name__ == "__main__":
    main()
