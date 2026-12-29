"""Coleta no PNCP os itens das compras da Saúde de Pernambuco, que trazem o código de item do e-Fisco.

Duas leituras em paralelo, porque os limites do PNCP são diferentes:
  - itens: as compras são numeradas em sequência por CNPJ e ano; basta percorrer a numeração;
  - unidades: a pesquisa do portal diz qual hospital comprou, mas só aceita cerca de um pedido a cada 30 s.
O ritmo é baixo de propósito. É retomável: o que já foi lido fica em dados/cache/pncp.
Uso: 5_coletar_pncp.py [--so-juntar]
"""
import json, re, sys, time, urllib.error, urllib.parse, urllib.request
from datetime import date
from pathlib import Path
from threading import Thread

DADOS = Path(__file__).parent.parent / "dados"
CACHE = DADOS / "cache" / "pncp"
LISTAS = CACHE / "listas"
# CNPJ -> (nome, identificador do órgão na pesquisa do PNCP)
ORGAOS = {"11430018000140": ("Fundo Estadual de Saúde", "8238"), "10572048000128": ("Secretaria de Saúde", "5006")}
API = "https://pncp.gov.br/api"
PRIMEIRO_ANO, LACUNA = 2021, 25   # LACUNA: números seguidos sem compra que encerram o ano
ITEM = re.compile(r"^\s*\((\d{4,8})\)\s*-\s*(.+)$", re.S)

def pedir(url, pausa, espera, tentativas=8):
    for _ in range(tentativas):
        time.sleep(pausa)
        try:
            with urllib.request.urlopen(url, timeout=30) as r:
                corpo = r.read()
                return json.loads(corpo) if corpo else None
        except urllib.error.HTTPError as e:
            if e.code in (400, 404, 422):
                return None
            time.sleep(int(e.headers.get("Retry-After") or espera))
        except (OSError, ValueError):
            time.sleep(espera)
    raise RuntimeError(f"O PNCP não respondeu: {url}. Rode de novo mais tarde: a coleta continua de onde parou.")

def ler_itens(cnpj, ano):
    vazias = seq = novas = 0
    while vazias < LACUNA:
        seq += 1
        arq = CACHE / f"{cnpj}-{ano}-{seq}.json"
        if arq.exists():
            vazias = 0
            continue
        itens, pagina = [], 1
        while True:
            lote = pedir(f"{API}/pncp/v1/orgaos/{cnpj}/compras/{ano}/{seq}/itens?pagina={pagina}&tamanhoPagina=500", .25, 8) or []
            itens += [[x["descricao"], (x.get("dataInclusao") or "")[:10]] for x in lote]
            if len(lote) < 500:
                break
            pagina += 1
        if itens:
            vazias, novas = 0, novas + 1
            arq.write_text(json.dumps(itens, ensure_ascii=False))
        else:
            vazias += 1
    print("itens:", ORGAOS[cnpj][0], ano, novas, "compras novas; numeração até", seq - LACUNA, flush=True)

def listar_unidades():
    for cnpj, (nome, orgao) in ORGAOS.items():
        pagina, total = 1, 1
        while (pagina - 1) * 100 < total:
            arq = LISTAS / f"{cnpj}-{pagina}.json"
            if arq.exists():
                d = json.loads(arq.read_text())
            else:
                r = pedir(f"{API}/search/?" + urllib.parse.urlencode({"tipos_documento": "edital", "ordenacao": "data", "pagina": pagina,
                          "tam_pagina": 100, "status": "todos", "orgaos": orgao}), 25, 30, 20)
                d = {"total": r["total"], "compras": [[x["item_url"], x["unidade_nome"], x["description"]] for x in r["items"]]}
                if len(d["compras"]) == 100:   # página incompleta ainda pode crescer
                    arq.write_text(json.dumps(d, ensure_ascii=False))
                else:
                    (LISTAS / f"{cnpj}-ultima.json").write_text(json.dumps(d, ensure_ascii=False))
            total, pagina = d["total"], pagina + 1
        print("unidades:", nome, total, "compras", flush=True)

def juntar():
    """código -> descrição e ano da compra mais recente, e o último ano em que cada unidade comprou."""
    quem = {u: (un, ob) for a in LISTAS.glob("*.json") for u, un, ob in json.loads(a.read_text())["compras"]}
    saida, linhas, sem, semun, compras = {}, 0, 0, 0, 0
    for a in CACHE.glob("*.json"):
        cnpj, ano, seq = a.stem.split("-")
        unidade, objeto = quem.get(f"/compras/{cnpj}/{ano}/{seq}", ("", ""))
        if re.search(r"GERAL DE AREIAS|\bHGA\b", (objeto or "").upper()):
            unidade = "HOSP GERAL DE AREIAS RECIFE"   # compras do hospital publicadas em nome da Secretaria
        compras += 1; semun += not unidade
        for desc, data in json.loads(a.read_text()):
            linhas += 1
            m = ITEM.match(desc or "")
            if not m:
                sem += 1
                continue
            x = saida.setdefault(m[1], {"data": "", "unidades": {}})
            if unidade:
                x["unidades"][unidade] = max(x["unidades"].get(unidade, 0), int(data[:4] or ano))
            if data >= x["data"]:
                x.update(desc=" ".join(m[2].split()), data=data, ano=int(data[:4] or ano))
    (DADOS / "itens_pncp.json").write_text(json.dumps(saida, ensure_ascii=False))
    print(f"{compras} compras ({semun} sem unidade), {linhas} linhas ({sem} sem código e-Fisco), {len(saida)} itens distintos,",
          sum(any("AREIAS" in u for u in x["unidades"]) for x in saida.values()), "do Hospital Geral de Areias")

if __name__ == "__main__":
    LISTAS.mkdir(parents=True, exist_ok=True)
    if "--so-juntar" not in sys.argv:
        t = Thread(target=listar_unidades); t.start()
        for cnpj in ORGAOS:
            for ano in range(date.today().year, PRIMEIRO_ANO - 1, -1):
                ler_itens(cnpj, ano)
        t.join()
    juntar()
