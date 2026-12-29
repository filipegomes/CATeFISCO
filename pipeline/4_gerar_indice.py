"""Gera os arquivos estáticos consumidos pelo site (site/dados)."""
import collections, datetime, json, re, struct, unicodedata
from pathlib import Path

RAIZ = Path(__file__).parent.parent
DADOS, SAIDA = RAIZ / "dados", RAIZ / "site" / "dados"
BALDES, MAX_TERMOS = 256, 60
VAZIAS = set("de da do das dos e em para com sem por a o as os no na nos nas ao tipo material caracteristicas adicionais aplicacao cor uso".split())

def norm(s):
    s = unicodedata.normalize("NFD", s or "").encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]+", " ", s).strip()

limpo = lambda s: " ".join((s or "").split())
ler = lambda n: json.loads((DADOS / n).read_text())
def gravar(nome, obj):
    p = SAIDA / nome; p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(json.dumps(obj, ensure_ascii=False, separators=(",", ":")))

def ler_padronizadas():
    regras = []
    for linha in (Path(__file__).parent / "equivalencias_padronizadas.txt").read_text().splitlines():
        if linha.strip() and linha[0] != "#":
            comuns, padrao, quando = (x.strip() for x in linha.split(":"))
            regras.append((comuns.split(), padrao, quando == "sempre", [] if quando == "sempre" else [q.strip() for q in quando.split(",") if q.strip()]))
    return regras

def padronizar(nome, classes, regras):
    """Põe a classe "Cadastro Padronizado" antes da classe comum equivalente. Devolve as três primeiras."""
    n, saida = norm(nome) + " ", list(classes)
    for comuns, padrao, sempre, inicios in regras:
        if inicios and not any(n.startswith(i + " ") for i in inicios):
            continue
        onde = min((saida.index(c) for c in comuns if c in saida), default=None)
        if onde is None or (padrao in saida and saida.index(padrao) < onde) or (padrao not in saida and not sempre and not inicios):
            continue
        if padrao in saida:
            saida.remove(padrao)
        saida.insert(onde, padrao)
    return saida[:3]

def main():
    regras = ler_padronizadas()
    efisco, pdm, serv, itens, vinc = (ler(n) for n in ("efisco.json", "catmat_pdm.json", "catser.json", "catmat_itens.json", "vinculos.json"))
    por_pdm = collections.defaultdict(list)
    for i in itens:
        por_pdm[i["codigoPdm"]].append(i)
    materiais, termos, posicao = [], [], {}
    classes = {}
    for p in sorted(pdm, key=lambda p: p["codigoPdm"]):
        lista = por_pdm.get(p["codigoPdm"], [])
        if not lista:
            continue  # sem item ativo não há código CATMAT utilizável
        v = vinc["pdm"][str(p["codigoPdm"])]
        classes[p["codigoClasse"]] = limpo(p["nomeClasse"])
        posicao[p["codigoPdm"]] = len(materiais)
        materiais.append([p["codigoPdm"], limpo(p["nomePdm"]), p["codigoClasse"], len(lista), v["nivel"], padronizar(p["nomePdm"], [c for c, _ in v["classes"]], regras)])
        nome, freq = set(norm(p["nomePdm"]).split()), collections.Counter()
        for i in lista:
            freq.update(set(norm(i["descricaoItem"]).split()) - nome - VAZIAS)
        termos.append(" ".join(t for t, _ in freq.most_common(MAX_TERMOS) if len(t) > 1))
    servicos = []
    for s in sorted(serv, key=lambda s: s["codigoServico"]):
        v = vinc["servico"][str(s["codigoServico"])]
        servicos.append([s["codigoServico"], limpo(s["nomeServico"]), limpo(s["nomeGrupo"]), 1, v["nivel"], padronizar(s["nomeServico"], [c for c, _ in v["classes"]], regras)])
    gravar("indice.json", {
        "gerado": datetime.date.fromtimestamp((DADOS / "catmat_itens.json").stat().st_mtime).isoformat(),  # dia em que o catálogo federal foi baixado
        "totais": {"itens": sum(m[3] for m in materiais), "servicos": len(servicos), "efisco": sum(r["tipo"] == "classe" for r in efisco)},
        "efisco": {r["codigo"]: [limpo(r["nome"]), limpo(r["descricao"])] for r in efisco},
        "classes": classes, "materiais": materiais, "servicos": servicos})
    gravar("termos.json", termos)
    baldes = collections.defaultdict(dict)
    for cod in posicao:
        prefixo = next(limpo(p[1]) for p in [materiais[posicao[cod]]])
        linhas = []
        for i in sorted(por_pdm[cod], key=lambda i: i["descricaoItem"]):
            d = limpo(i["descricaoItem"]).replace(" ,", ",")
            if d.upper().startswith(prefixo.upper()):
                d = d[len(prefixo):].lstrip(" ,-")
            linhas.append([i["codigoItem"], d])
        baldes[cod % BALDES][cod] = linhas
    for b, v in baldes.items():
        gravar(f"itens/{b}.json", v)
    pares = sorted((i["codigoItem"], posicao[i["codigoPdm"]]) for i in itens if i["codigoPdm"] in posicao)
    # colunas separadas: n códigos uint32, depois n posições uint16 (little-endian)
    (SAIDA / "codigos.bin").write_bytes(struct.pack(f"<{len(pares)}I", *(a for a, _ in pares)) + struct.pack(f"<{len(pares)}H", *(b for _, b in pares)))
    # itens ainda marcados como ativos cujo objeto-pai (PDM) foi desativado: servem só para avisar o usuário
    inativos = collections.defaultdict(list)
    for i in itens:
        if i["codigoPdm"] not in posicao:
            inativos[limpo(i["nomePdm"]).strip('"')].append(i["codigoItem"])
    gravar("inativos.json", inativos)
    print(sum(map(len, inativos.values())), "itens de objetos desativados")
    print(len(materiais), "materiais,", len(pares), "itens,", len(servicos), "serviços")

if __name__ == "__main__":
    main()
