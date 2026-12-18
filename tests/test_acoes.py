"""O catálogo de ações e as chaves de texto: tudo que o menu mostra existe em todos os idiomas."""
import json
from pathlib import Path

from videostudio.motor import acoes

I18N = Path(__file__).resolve().parent.parent / "videostudio" / "dados" / "i18n"


def test_todas_as_acoes_tem_texto():
    pt = json.loads((I18N / "pt.json").read_text(encoding="utf-8"))
    for nome in acoes.ACOES:
        assert f"action_{nome}" in pt, nome


def test_idiomas_tem_as_mesmas_chaves():
    en = set(json.loads((I18N / "en.json").read_text(encoding="utf-8")))
    for arq in I18N.glob("*.json"):
        faltam = en - set(json.loads(arq.read_text(encoding="utf-8")))
        assert not faltam, f"{arq.name}: {sorted(faltam)[:5]}"
