"""Mede o acerto dos vínculos contra o gabarito manual. Uso: python testes/avaliar_vinculos.py [arquivo]"""
import json, sys
from pathlib import Path
R = Path(__file__).parent.parent
v = json.loads((R / "dados/vinculos.json").read_text())
pdm = json.loads((R / "dados/catmat_pdm.json").read_text()); serv = json.loads((R / "dados/catser.json").read_text())
ok1 = ok3 = n = 0; nivel = {0: [0, 0], 1: [0, 0], 2: [0, 0]}; ausentes = []
for l in (R / "testes" / (sys.argv[1] if len(sys.argv) > 1 else "gabarito.txt")).read_text().splitlines():
    if l.startswith("#") or not l.strip(): continue
    tipo, nome, aceitas = l.split("|"); aceitas = set(aceitas.split())
    base, cn, cc, mapa = (pdm, "nomePdm", "codigoPdm", v["pdm"]) if tipo == "M" else (serv, "nomeServico", "codigoServico", v["servico"])
    nome, _, classe = nome.partition("@")
    if classe: base = [x for x in base if str(x["codigoClasse"]) == classe]
    achados = [x for x in base if x[cn].strip().upper() == nome] or [x for x in base if x[cn].upper().startswith(nome)] or [x for x in base if nome in x[cn].upper()]
    if not achados: ausentes.append(nome); continue
    x = min(achados, key=lambda a: len(a[cn])); r = mapa[str(x[cc])]; cods = [c for c, _ in r["classes"]]
    a1, a3 = cods[0] in aceitas, bool(aceitas & set(cods[:3])); n += 1; ok1 += a1; ok3 += a3
    nivel[r["nivel"]][0] += a1; nivel[r["nivel"]][1] += 1
    if not a1: print("ERRO1" if a3 else "ERRO3", tipo, nome, "->", x[cn].strip()[:40], r["nivel"], cods, "esperado", sorted(aceitas))
print(f"\n{n} casos | 1ª sugestão certa {ok1/n:.0%} | certa entre as 3 primeiras {ok3/n:.0%}")
for k, nm in ((2, "alta"), (1, "média"), (0, "baixa")):
    a, b = nivel[k]; print(f"  confiança {nm}: {a}/{b}" + (f" = {a/b:.0%}" if b else ""))
print("não encontrados no catálogo:", ausentes)
sys.exit(0 if ok3 / n >= .9 else 1)
