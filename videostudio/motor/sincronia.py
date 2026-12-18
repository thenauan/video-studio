"""Legendas e letras sincronizadas a partir do tempo de cada palavra (faster-whisper com word_timestamps).

Vem do texto sincronizado do BookStudio, ajustado para vídeo: as frases são cortadas em pausas e pontuação
para caber na tela (até 2 linhas de ~42 caracteres), cada palavra mantém a pontuação do texto, e há o estilo
"palavra a palavra" (blocos curtos, como nos Reels e no TikTok). Também grava a letra sincronizada (LRC) dentro
de MP3, M4A, FLAC e Opus, para os players de música mostrarem a letra acompanhando.
Funções puras, sem impressão; só embutir_letra toca em arquivo.
"""
import re
from pathlib import Path

# Legenda de vídeo: 2 linhas de até 42 caracteres, no máximo ~7 s na tela
LINHA_MAX = 42
LEGENDA_MAX_CARACTERES = 84
LEGENDA_MAX_PALAVRAS = 16
LEGENDA_MIN_PALAVRAS = 2
LEGENDA_MAX_SEGUNDOS = 7.0
# Palavra a palavra: blocos curtos que trocam no ritmo da fala
BLOCO_MAX_PALAVRAS = 3
BLOCO_MAX_CARACTERES = 18

PAUSA_FIM_DE_FRASE_S = 0.45  # pausa antes de uma maiúscula: a frase terminou mesmo sem ponto
_FIM = re.compile(r"[.!?…。！？]+[\"'”’»)\]]*$")
_PAUSA_FORTE = re.compile(r"[;:]+[\"'”’»)\]]*$")
_TRAVESSAO = ("—", "–", "―")
_ABRE = ("—", "–", "―", "«", "“", "‘", "\"", "'", "(", "[", "¿", "¡")
_ABREVIACOES = {"sr", "sra", "srta", "dr", "dra", "prof", "profa", "sto", "sta", "st", "mr", "mrs", "ms", "jr", "vs",
                "etc", "pág", "cap", "art", "fig", "vol", "nº", "n", "p", "d", "av", "gen", "cel", "ltda", "cia", "ex", "e.g", "i.e"}


def _norm(s):
    return re.sub(r"[^\w]", "", str(s or "")).casefold()


def _maiuscula(token):
    letra = re.search(r"[^\W\d_]", token)
    return bool(letra) and letra.group(0).isupper()


def _abreviacao(token):
    return token.endswith(".") and (_norm(token) in _ABREVIACOES or re.fullmatch(r"[^\W\d_]\.", token) is not None)


def _palavras_do_trecho(texto, palavras):
    """Liga as palavras (com tempo) aos pedaços do texto separados por espaços. Devolve (pedaços, palavras com o
    texto exato e a pontuação grudada, índice do pedaço de cada palavra); nenhum pedaço do texto fica de fora."""
    tokens = [(m.start(), m.end(), m.group(0)) for m in re.finditer(r"\S+", texto)]
    if not tokens:
        return tokens, [dict(w) for w in palavras], [-1] * len(palavras)
    # 1) Cada palavra no pedaço seguinte que a contém (ou no mesmo, se ele ainda tem o resto dela)
    achados, atual, consumido = [], -1, 0
    for w in palavras:
        alvo = _norm(w.get("text"))
        achado = None
        if alvo and atual >= 0 and _norm(tokens[atual][2])[consumido:].startswith(alvo):
            achado = atual
            consumido += len(alvo)
        elif alvo:
            for j in range(atual + 1, min(len(tokens), atual + 9)):
                nt = _norm(tokens[j][2])
                if nt.startswith(alvo) or (alvo in nt and len(alvo) > 2):
                    achado, consumido = j, nt.find(alvo) + len(alvo)
                    break
        achados.append(achado)
        if achado is not None:
            atual = achado
    # 2) Palavras sem pedaço ocupam os livres entre a anterior e a seguinte
    i = 0
    while i < len(achados):
        if achados[i] is not None:
            i += 1
            continue
        fim_run = i
        while fim_run < len(achados) and achados[fim_run] is None:
            fim_run += 1
        antes = next((achados[x] for x in range(i - 1, -1, -1) if achados[x] is not None), -1)
        depois = achados[fim_run] if fim_run < len(achados) else len(tokens)
        livres = list(range(antes + 1, depois))
        for n, x in enumerate(range(i, fim_run)):
            achados[x] = livres[min(n, len(livres) - 1)] if livres else max(antes, 0)
        i = fim_run
    # 3) Uma palavra por pedaço; várias no mesmo pedaço dividem o texto dele ou viram uma só
    novas, indices, x = [], [], 0
    while x < len(palavras):
        j = achados[x]
        grupo = [x]
        while x + len(grupo) < len(palavras) and achados[x + len(grupo)] == j:
            grupo.append(x + len(grupo))
        token = tokens[j][2]
        partes, corte, base = [], 0, token.casefold()
        for n, g in enumerate(grupo):
            bruto = str(palavras[g].get("text", "")).strip().casefold()
            pos = base.find(bruto, corte) if bruto else -1
            if pos < 0:
                partes = None
                break
            fim = len(token) if n == len(grupo) - 1 else pos + len(bruto)
            partes.append(token[corte:fim])
            corte = fim
        if partes and all(p.strip() for p in partes):
            for g, p in zip(grupo, partes):
                novas.append({**palavras[g], "text": p.strip()})
                indices.append(j)
        else:
            novas.append({**palavras[grupo[0]], "end": palavras[grupo[-1]]["end"], "text": token})
            indices.append(j)
        x += len(grupo)
    # 4) Pedaços sem palavra: os de abertura ("—", "«") vão com a seguinte; os demais, com a anterior
    usados = set(indices)
    for j, (_, _, token) in enumerate(tokens):
        if j in usados:
            continue
        anterior = max((n for n, t in enumerate(indices) if t < j), default=None)
        seguinte = min((n for n, t in enumerate(indices) if t > j), default=None)
        if seguinte is not None and (token.startswith(_ABRE) and not re.search(r"\w", token) or anterior is None):
            novas[seguinte]["text"] = f"{token} {novas[seguinte]['text']}"
        elif anterior is not None:
            novas[anterior]["text"] = f"{novas[anterior]['text']} {token}"
    return tokens, novas, indices


def _cortes(tokens, indices, palavras, max_palavras, max_caracteres, min_palavras, max_segundos):
    """Onde cortar a frase (depois do pedaço k): ponto no meio, pausa antes de maiúscula, e pedaços longos demais
    (em palavras, caracteres ou segundos) divididos no melhor ponto perto do meio."""
    n = len(tokens)
    inicio_p, fim_p = {}, {}
    for i, j in enumerate(indices):
        if j >= 0:
            inicio_p.setdefault(j, float(palavras[i]["start"]))
            fim_p[j] = float(palavras[i]["end"])

    def pausa(k):
        return inicio_p[k + 1] - fim_p[k] if k in fim_p and (k + 1) in inicio_p else 0.0

    def prioridade(k):
        atual, seguinte = tokens[k][2], tokens[k + 1][2]
        if _FIM.search(atual) and not _abreviacao(atual):
            return 0
        if _PAUSA_FORTE.search(atual) or seguinte.startswith(_TRAVESSAO) or atual.endswith(_TRAVESSAO):
            return 1
        if atual.endswith(","):
            return 2
        return 3

    obrig = []
    for k in range(n - 1):
        atual, seguinte = tokens[k][2], tokens[k + 1][2]
        if not _maiuscula(seguinte) or _abreviacao(atual):
            continue
        if _FIM.search(atual):
            obrig.append(k)
        elif not re.search(r"[,;:(\-—–]$", atual) and pausa(k) >= PAUSA_FIM_DE_FRASE_S and k >= 1 and n - (k + 1) >= 2:
            obrig.append(k)

    def segundos(a, b):
        return (fim_p.get(b, 0) - inicio_p.get(a, 0)) if a in inicio_p and b in fim_p else 0.0

    def dividir(a, b):
        if b - a + 1 <= max_palavras and tokens[b][1] - tokens[a][0] <= max_caracteres and segundos(a, b) <= max_segundos:
            return []
        candidatos = list(range(a + min_palavras - 1, b - min_palavras + 1))
        if not candidatos:
            return []
        meio = (a + b) / 2
        melhor = min(candidatos, key=lambda k: (prioridade(k), -pausa(k) if prioridade(k) == 3 else 0, abs(k - meio)))
        return dividir(a, melhor) + [melhor] + dividir(melhor + 1, b)

    cortes, a = [], 0
    for k in sorted(set(obrig)) + [n - 1]:
        cortes += dividir(a, k)
        if k != n - 1:
            cortes.append(k)
        a = k + 1
    return sorted(set(cortes))


def refinar(segmentos, palavras, max_palavras=LEGENDA_MAX_PALAVRAS, max_caracteres=LEGENDA_MAX_CARACTERES,
            min_palavras=LEGENDA_MIN_PALAVRAS, max_segundos=LEGENDA_MAX_SEGUNDOS):
    """segmentos [{start, end, text}] e palavras [{start, end, text}] da IA -> (frases do tamanho certo, palavras
    com pontuação). Os tempos da fala não mudam; as listas recebidas ficam intactas."""
    segmentos = [dict(s) for s in segmentos or []]
    palavras = sorted((dict(w) for w in palavras or []), key=lambda w: float(w["start"]))
    if not segmentos:
        return segmentos, palavras
    novos, novas_palavras, p = [], [], 0
    for i, seg in enumerate(segmentos):
        texto = re.sub(r"\s+", " ", str(seg.get("text", ""))).strip()
        ini, fim = float(seg["start"]), float(seg.get("end", seg["start"]))
        limite = float(segmentos[i + 1]["start"]) if i + 1 < len(segmentos) else float("inf")
        da_frase = []
        while p < len(palavras) and float(palavras[p]["start"]) < limite - 0.02:
            da_frase.append(palavras[p])
            p += 1
        if not texto:
            novas_palavras += da_frase
            continue
        if da_frase:
            tokens, da_frase, indices = _palavras_do_trecho(texto, da_frase)
        else:
            tokens, indices = [(m.start(), m.end(), m.group(0)) for m in re.finditer(r"\S+", texto)], []
        novas_palavras += da_frase
        cortes = _cortes(tokens, indices, da_frase, max_palavras, max_caracteres, min_palavras, max_segundos)
        if not cortes:
            novos.append({**seg, "text": texto})
            continue
        limites = [0] + [k + 1 for k in cortes] + [len(tokens)]
        for a, b in zip(limites, limites[1:]):
            if a >= b:
                continue
            trecho = texto[tokens[a][0]:tokens[b - 1][1]].strip()
            dela = [da_frase[x] for x, j in enumerate(indices) if a <= j < b]
            if dela:
                t0, t1 = float(dela[0]["start"]), float(dela[-1]["end"])
            else:  # sem o tempo das palavras: proporcional ao tamanho do texto
                total = max(1, len(texto))
                t0 = ini + (fim - ini) * tokens[a][0] / total
                t1 = ini + (fim - ini) * tokens[b - 1][1] / total
            if a == 0:
                t0 = ini
            if b == len(tokens):
                t1 = max(t1, fim)
            novos.append({**seg, "start": round(t0, 3), "end": round(max(t1, t0), 3), "text": trecho})
    return novos, novas_palavras + palavras[p:]


def quebrar_linhas(texto, largura=LINHA_MAX):
    """Até duas linhas equilibradas (a de cima um pouco menor ou igual), cortando em espaço."""
    if len(texto) <= largura:
        return texto
    espacos = [m.start() for m in re.finditer(" ", texto)]
    if not espacos:
        return texto
    meio = len(texto) / 2
    corte = min(espacos, key=lambda i: (abs(i - meio) + (0 if texto[i - 1] in ",;:" else 3)))
    return texto[:corte].rstrip() + "\n" + texto[corte + 1:].lstrip()


def blocos_de_palavras(palavras, max_palavras=BLOCO_MAX_PALAVRAS, max_caracteres=BLOCO_MAX_CARACTERES):
    """Palavra a palavra: blocos curtos que trocam no ritmo da fala; um bloco termina na pontuação final,
    em pausas e quando enche. Devolve [(início, fim, texto)]."""
    blocos, atual = [], []

    def fechar():
        if atual:
            blocos.append([float(atual[0]["start"]), float(atual[-1]["end"]), " ".join(w["text"] for w in atual)])

    for w in palavras:
        texto = str(w.get("text", "")).strip()
        if not texto:
            continue
        if atual:
            tamanho = len(" ".join(x["text"] for x in atual)) + 1 + len(texto)
            pausa = float(w["start"]) - float(atual[-1]["end"])
            if len(atual) >= max_palavras or tamanho > max_caracteres or pausa > 0.6 or re.search(r"[.!?…,;:]$", atual[-1]["text"]):
                fechar()
                atual = []
        atual.append({**w, "text": texto})
    fechar()
    # em pausas curtas o bloco fica na tela até o próximo começar (sem piscar)
    for i in range(len(blocos) - 1):
        proximo = blocos[i + 1][0]
        if proximo - blocos[i][1] < 1.5:
            blocos[i][1] = max(blocos[i][1], proximo - 0.02)
    return [tuple(b) for b in blocos]


def unidades(trechos, palavras=None):
    """Frases curtas e completas para traduzir (cada uma vira uma legenda): [(início, fim, texto)]."""
    segs = [{"start": a, "end": b, "text": t} for a, b, t in trechos]
    if palavras:
        segs, _ = refinar(segs, palavras)
    return [(float(s["start"]), float(s["end"]), s["text"]) for s in segs if s["text"].strip()]


def palavras_estimadas(trechos):
    """Tempo de cada palavra de um texto sem marcação (tradução, legenda do site): a duração da frase dividida
    pelo tamanho das palavras. Serve para o palavra a palavra e para o LRC."""
    palavras = []
    for a, b, t in trechos:
        tokens = t.split()
        if not tokens:
            continue
        total = sum(len(x) + 1 for x in tokens)
        pos = float(a)
        for x in tokens:
            dur = (float(b) - float(a)) * (len(x) + 1) / total
            palavras.append({"start": round(pos, 3), "end": round(pos + dur, 3), "text": x})
            pos += dur
    return palavras


def frases(segmentos, palavras):
    """Legenda em frases: [(início, fim, texto em até 2 linhas)]."""
    refinados, _ = refinar(segmentos, palavras)
    return [(float(s["start"]), float(s["end"]), quebrar_linhas(s["text"])) for s in refinados if s["text"].strip()]


# ---------------------------------------------------------------------------------------------
# LRC (letra sincronizada)
# ---------------------------------------------------------------------------------------------
def _tempo_lrc(segundos):
    c = int(round(float(segundos) * 100))
    return f"{c // 6000:02d}:{(c // 100) % 60:02d}.{c % 100:02d}"


def lrc(segmentos, palavras, titulo="", artista=""):
    """LRC estendido: uma linha por frase e o tempo de cada palavra (<mm:ss.cc>palavra). Players que não entendem
    as marcas de palavra mostram as frases normalmente."""
    refinados, pals = refinar(segmentos, palavras, max_palavras=12, max_caracteres=70)
    linhas = [f"[ti:{titulo}]" if titulo else "", f"[ar:{artista}]" if artista else "", "[re:VideoStudio]"]
    p = 0
    for i, seg in enumerate(refinados):
        limite = float(refinados[i + 1]["start"]) if i + 1 < len(refinados) else float("inf")
        da_frase = []
        while p < len(pals) and float(pals[p]["start"]) < limite - 0.02:
            da_frase.append(pals[p])
            p += 1
        corpo = " ".join(f"<{_tempo_lrc(w['start'])}>{w['text']}" for w in da_frase) or seg["text"]
        linhas.append(f"[{_tempo_lrc(seg['start'])}]{corpo}")
    return "\n".join(l for l in linhas if l) + "\n"


def embutir_letra(audio, segmentos, palavras, texto_lrc):
    """Grava a letra sincronizada dentro do áudio: MP3 (SYLT + USLT), M4A/MP4 (©lyr), FLAC/Opus/OGG (LYRICS).
    Devolve False quando o formato não tem lugar para ela (WAV)."""
    ext = Path(audio).suffix.lower()
    if ext == ".mp3":
        from mutagen.id3 import ID3, SYLT, USLT, Encoding, ID3NoHeaderError
        try:
            tags = ID3(audio)
        except ID3NoHeaderError:
            tags = ID3()
        refinados, _ = refinar(segmentos, palavras, max_palavras=12, max_caracteres=70)
        tags.delall("SYLT")
        tags.delall("USLT")
        tags.add(SYLT(encoding=Encoding.UTF8, lang="und", format=2, type=1, desc="",
                      text=[(s["text"], int(round(float(s["start"]) * 1000))) for s in refinados if s["text"].strip()]))
        tags.add(USLT(encoding=Encoding.UTF8, lang="und", desc="", text=texto_lrc))
        tags.save(audio, v2_version=3)
        return True
    if ext in (".m4a", ".m4b", ".mp4", ".aac"):
        from mutagen.mp4 import MP4
        arq = MP4(audio)
        if arq.tags is None:
            arq.add_tags()
        arq.tags["\xa9lyr"] = [texto_lrc]
        arq.save()
        return True
    if ext in (".flac", ".opus", ".ogg"):
        if ext == ".flac":
            from mutagen.flac import FLAC as Tipo
        elif ext == ".opus":
            from mutagen.oggopus import OggOpus as Tipo
        else:
            from mutagen.oggvorbis import OggVorbis as Tipo
        arq = Tipo(audio)
        if arq.tags is None:
            arq.add_tags()
        arq["LYRICS"] = texto_lrc
        arq.save()
        return True
    return False
