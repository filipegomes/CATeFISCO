"""Baixa CATMAT e CATSER da API oficial de dados abertos do Compras.gov.br (pública, sem chave).

Os itens são divididos por grupo, porque as páginas finais da consulta geral são lentas.
Cada página fica em dados/cache/paginas: se a execução cair, basta rodar de novo para retomar.
Use --atualizar para descartar as páginas guardadas e baixar tudo outra vez.
"""
import json, shutil, sys, threading, time, urllib.error, urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

RAIZ = Path(__file__).parent.parent
DADOS, PAGINAS = RAIZ / "dados", RAIZ / "dados/cache/paginas"
API = "https://dadosabertos.compras.gov.br/"
CONEXOES, INTERVALO = 2, 0.8  # a API responde 429 quando o ritmo é maior
MATERIAL = "modulo-material/4_consultarItemMaterial?tamanhoPagina=500&statusItem=true"

_trava, _proxima = threading.Lock(), [0.0]

def esperar_vez(pausa=0):
    """Espaça as chamadas de todas as conexões; pausa adia as próximas quando a API pede."""
    with _trava:
        agora = time.monotonic()
        _proxima[0] = max(_proxima[0], agora + pausa)
        vez = _proxima[0]; _proxima[0] = vez + INTERVALO
    time.sleep(max(0, vez - agora))

def pagina(rotulo, consulta, n):
    arq = PAGINAS / f"{rotulo}-{n}.json"
    if arq.exists():
        return json.loads(arq.read_text())
    for tentativa in range(8):
        esperar_vez()
        try:
            with urllib.request.urlopen(f"{API}{consulta}&pagina={n}", timeout=45) as r:
                d = json.load(r)
            tmp = arq.with_suffix(".tmp"); tmp.write_text(json.dumps(d, ensure_ascii=False)); tmp.rename(arq)
            return d
        except urllib.error.HTTPError as e:
            erro = e
            if e.code == 429:
                espera = e.headers.get("Retry-After", "")
                esperar_vez(int(espera) if espera.isdigit() else 30)
            else:
                time.sleep(2 * (tentativa + 1))
        except Exception as e:
            erro = e; time.sleep(2 * (tentativa + 1))
    raise RuntimeError(f"{rotulo} página {n}: {erro}")

def baixar(ex, consultas):
    """consultas: {rótulo: consulta}. Devolve todos os registros e confere os totais."""
    primeiras = dict(zip(consultas, ex.map(lambda k: pagina(k, consultas[k], 1), consultas)))
    faltam = [(k, n) for k, d in primeiras.items() for n in range(2, d["totalPaginas"] + 1)]
    regs = [r for d in primeiras.values() for r in d["resultado"]]
    for i, d in enumerate(ex.map(lambda t: pagina(t[0], consultas[t[0]], t[1]), faltam), 1):
        regs += d["resultado"]
        if i % 50 == 0: print(f"  {i}/{len(faltam)} páginas", flush=True)
    esperado = sum(d["totalRegistros"] for d in primeiras.values())
    if len(regs) != esperado:
        print(f"  AVISO: esperados {esperado}, recebidos {len(regs)}")
    return regs

def main():
    if "--atualizar" in sys.argv: shutil.rmtree(PAGINAS, ignore_errors=True)
    PAGINAS.mkdir(parents=True, exist_ok=True)
    with ThreadPoolExecutor(CONEXOES) as ex:
        pdm = baixar(ex, {"pdm": "modulo-material/3_consultarPdmMaterial?tamanhoPagina=500&statusPdm=true"})
        serv = baixar(ex, {"serv": "modulo-servico/6_consultarItemServico?tamanhoPagina=500&statusServico=true"})
        grupos = sorted({p["codigoGrupo"] for p in pdm})
        itens = baixar(ex, {f"item-g{g}": f"{MATERIAL}&codigoGrupo={g}" for g in grupos})
        # a paginação da API pode repetir linhas e omitir outras: refaz por classe os grupos afetados
        vistos, repetidos = set(), set()
        for i in itens:
            (repetidos.add(i["codigoGrupo"]) if i["codigoItem"] in vistos else vistos.add(i["codigoItem"]))
        total = len(itens)
        if repetidos:
            print(f"  {total - len(vistos)} linhas repetidas; refazendo os grupos {sorted(repetidos)} por classe", flush=True)
            classes = sorted({i["codigoClasse"] for i in itens if i["codigoGrupo"] in repetidos})
            itens += baixar(ex, {f"item-c{c}": f"{MATERIAL}&codigoClasse={c}" for c in classes})
    itens = list({i["codigoItem"]: {k: i[k] for k in ("codigoItem", "codigoPdm", "nomePdm", "descricaoItem")} for i in itens}.values())
    print(f"itens únicos: {len(itens)} de {total} informados pela API")
    for nome, dados in (("catmat_pdm", pdm), ("catser", serv), ("catmat_itens", itens)):
        (DADOS / f"{nome}.json").write_text(json.dumps(dados, ensure_ascii=False))
        print(nome, len(dados))

if __name__ == "__main__":
    main()
