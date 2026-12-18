"""Grava os textos de ferramentas/textos.py em videostudio/dados/i18n: português e inglês como estão, os outros
idiomas traduzidos automaticamente do inglês pelo Google (as {variáveis} ficam protegidas).
Só traduz o que falta (ou tudo, com --todos; ou só algumas chaves, com --chaves a,b,c).
Com --argos, traduz offline com o Argos Translate (pip install argostranslate; modelos en->xx instalados), sem
depender do Google: use quando o Google limitar os pedidos."""
import json
import pathlib
import re
import sys
import time
import urllib.parse
import urllib.request

AQUI = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(AQUI))
from textos import TEXTOS  # noqa: E402

PASTA = AQUI.parent / "videostudio" / "dados" / "i18n"
IDIOMAS = ["en", "es", "pt", "ru", "ar", "fr", "it", "tr", "hi", "zh", "ur"]
GOOGLE = {"zh": "zh-CN"}
NAO_TRADUZIR = {"yes_words": {"es": "s,si,sí", "ru": "д,да", "fr": "o,oui", "it": "s,si,sì", "tr": "e,evet"},
                "no_words": {"es": "n,no", "ru": "н,нет", "fr": "n,non", "it": "n,no", "tr": "h,hayır"}}
todos = "--todos" in sys.argv
refazer = set(sys.argv[sys.argv.index("--chaves") + 1].split(",")) if "--chaves" in sys.argv else set()


ARGOS = "--argos" in sys.argv


def _variaveis_ok(original, traduzido):
    v = re.findall(r"\{[^}]*\}", original)
    return sorted(re.findall(r"\{[^}]*\}", traduzido)) == sorted(v) and not re.search(r"\[\[|\]\]|\[\{|\}\]", traduzido)


def traduzir_argos(ingles, alvo):
    """Um texto, offline. Primeiro com as {variáveis} como estão (o Argos costuma mantê-las); se alguma se perder,
    com marcadores [[n]]; se ainda falhar, None (fica de fora e o app mostra o inglês)."""
    import argostranslate.translate as at
    alvo = alvo.split("-")[0]
    texto = at.translate(ingles, "en", alvo).strip()
    if _variaveis_ok(ingles, texto):
        return texto
    prot, marcas = proteger(ingles)
    texto = restaurar(at.translate(prot, "en", alvo).strip(), marcas)
    return texto if _variaveis_ok(ingles, texto) else None


def traduzir(texto, alvo):
    corpo = urllib.parse.urlencode({"q": texto}).encode("utf-8")
    url = "https://translate.googleapis.com/translate_a/single?" + urllib.parse.urlencode(
        {"client": "gtx", "sl": "en", "tl": alvo, "dt": "t", "ie": "UTF-8", "oe": "UTF-8"})
    pedido = urllib.request.Request(url, data=corpo, headers={"Content-Type": "application/x-www-form-urlencoded;charset=UTF-8",
                                                               "User-Agent": "Mozilla/5.0"})
    with urllib.request.urlopen(pedido, timeout=30) as r:
        dados = json.loads(r.read().decode("utf-8"))
    return "".join(seg[0] for seg in (dados[0] or []) if seg and seg[0])


def proteger(s):
    marcas = re.findall(r"\{[^}]*\}", s)
    for i, m in enumerate(marcas):
        s = s.replace(m, f"[[{i}]]", 1)
    return s, marcas


def restaurar(s, marcas):
    for i, m in enumerate(marcas):
        s = re.sub(rf"\[\[\s*{i}\s*\]\]", lambda _: m, s)
    return s


PASTA.mkdir(parents=True, exist_ok=True)
for lang in IDIOMAS:
    arq = PASTA / f"{lang}.json"
    dados = json.loads(arq.read_text(encoding="utf-8")) if arq.exists() else {}
    dados = {k: v for k, v in dados.items() if k in TEXTOS}  # chaves que saíram do código
    pendentes = [k for k in TEXTOS if todos or k not in dados or k in refazer]
    if lang in ("pt", "en"):
        for k in pendentes:
            dados[k] = TEXTOS[k][0 if lang == "pt" else 1]
    else:
        for k in [k for k in pendentes if k in NAO_TRADUZIR]:
            dados[k] = NAO_TRADUZIR[k].get(lang, TEXTOS[k][1])
        chaves = [k for k in pendentes if k not in NAO_TRADUZIR]
        if ARGOS:
            for k in chaves:
                texto = traduzir_argos(TEXTOS[k][1], lang)
                if texto:
                    dados[k] = texto
            chaves = []
        for i in range(0, len(chaves), 40):  # lotes de 40 textos, em linhas numeradas
            lote = chaves[i:i + 40]
            prot = [proteger(TEXTOS[k][1]) for k in lote]
            entrada = "\n".join(f"<{n}> {p}" for n, (p, _) in enumerate(prot))
            saida = ""
            for tentativa in range(5):
                try:
                    saida = traduzir(entrada, GOOGLE.get(lang, lang))
                    break
                except Exception as e:  # noqa: BLE001
                    print(lang, "nova tentativa", e)
                    time.sleep(3 * (tentativa + 1))
            partes = dict(re.findall(r"<\s*(\d+)\s*>\s*(.*)", saida))
            for n, k in enumerate(lote):
                trad = partes.get(str(n))
                if not trad:
                    continue  # falhou (Google limitou): fica de fora e a próxima execução tenta de novo
                texto = restaurar(trad.strip(), prot[n][1])
                if len(re.findall(r"\{[^}]*\}", texto)) != len(prot[n][1]) or set(re.findall(r"\{[^}]*\}", texto)) != set(prot[n][1]):
                    texto = TEXTOS[k][1]  # variável perdida na tradução: fica o inglês
                dados[k] = texto
            time.sleep(0.5)
    ordenado = {k: dados[k] for k in TEXTOS if k in dados}
    arq.write_text(json.dumps(ordenado, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"{lang}: {len(pendentes)} textos")
