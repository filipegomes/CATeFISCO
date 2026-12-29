"""Extrai grupos e classes do relatório em PDF do e-Fisco para dados/efisco.json."""
import collections, json, re, sys
from pathlib import Path
import pymupdf

RAIZ = Path(__file__).parent.parent
PDF = Path(sys.argv[1]) if len(sys.argv) > 1 else RAIZ / "RelatorioListaMaterialServicoGrupoEClasse.pdf"
IGNORAR = re.compile(r"^(LISTA DE GRUPOS DE MATERIAL|Emitido em|Página \d+|\d\d/\d\d/\d{4} )|Emitido em:")
REGISTRO = re.compile(r"^(?:Grupo: |Classe: )?(\d{2}|\d{4}) - (.*)")

def linhas(pagina):
    por_y = collections.defaultdict(list)
    for x, y, _, _, palavra, *_ in pagina.get_text("words"):
        por_y[round(y)].append((x, palavra))
    juntas = []
    for y in sorted(por_y):
        if juntas and y - juntas[-1][0] <= 2:
            juntas[-1][1].extend(por_y[y])
        else:
            juntas.append((y, por_y[y]))
    for _, palavras in juntas:
        palavras.sort()
        yield palavras[0][0], " ".join(p for _, p in palavras)

def main():
    doc = pymupdf.open(PDF)
    registros, atual, soltas = [], None, []
    for pagina in doc:
        for x, texto in linhas(pagina):
            if IGNORAR.search(texto):
                continue
            if texto in ("Classe:", "Grupo:"):
                atual = None
            elif (m := REGISTRO.match(texto)) and x < 80:
                atual = {"tipo": "grupo" if len(m[1]) == 2 else "classe", "codigo": m[1], "nome": m[2], "descricao": ""}
                registros.append(atual)
            elif atual:
                atual["descricao"] = f"{atual['descricao']} {texto}".strip()
            else:
                soltas.append(texto)
    # conferência: o total extraído tem de bater com os rótulos do PDF
    bruto = "".join(p.get_text() for p in doc)
    for tipo, rotulo in (("grupo", "Grupo:"), ("classe", "Classe:")):
        n = sum(r["tipo"] == tipo for r in registros)
        assert n == bruto.count(rotulo), f"{tipo}: extraídos {n}, no PDF {bruto.count(rotulo)}"
        print(n, tipo + "s")
    assert not soltas, soltas[:5]
    corrigidos = json.loads((Path(__file__).parent / "nomes_truncados.json").read_text())
    for r in registros:
        if r["codigo"] in corrigidos and len(r["nome"]) <= 3:
            r.update(nome_original=r["nome"], nome=corrigidos[r["codigo"]], descricao=corrigidos[r["codigo"]])
    (RAIZ / "dados").mkdir(exist_ok=True)
    (RAIZ / "dados/efisco.json").write_text(json.dumps(registros, ensure_ascii=False, indent=1))

if __name__ == "__main__":
    main()
