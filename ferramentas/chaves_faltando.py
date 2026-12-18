"""Lista as chaves de tradução usadas no código que faltam em ferramentas/textos.py (e as que sobram)."""
import pathlib
import re
import sys

RAIZ = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(RAIZ / "ferramentas"))
sys.path.insert(0, str(RAIZ))
from textos import TEXTOS  # noqa: E402
from videostudio.motor.acoes import ACOES, TAGS  # noqa: E402

usadas = {"yes_words", "no_words"} | {f"action_{a}" for a in ACOES} | {f"tag_{t}" for t in TAGS if t not in ("intervalo",)}
usadas |= {f"meta_{c}" for c in ("titulo", "nome", "artista", "album", "faixa", "data", "genero", "idioma", "descricao", "capa", "capitulos")}
for p in (RAIZ / "videostudio").rglob("*.py"):
    s = p.read_text(encoding="utf-8")
    usadas |= set(re.findall(r"""\bt\(\s*["']([a-z][a-z0-9_]+)["']""", s))
    usadas |= set(re.findall(r'"@([a-z_]+)"', s))
    usadas |= set(re.findall(r'"((?:err|dl|md|tr|extra)_[a-z_]+)"', s))
faltam = sorted(usadas - set(TEXTOS) - {"tag_", "meta_", "action_"})
print("faltam:", len(faltam), " ".join(faltam))
print("sobram:", " ".join(sorted(set(TEXTOS) - usadas)))
sys.exit(1 if faltam else 0)
