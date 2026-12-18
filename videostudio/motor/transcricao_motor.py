"""Transcrição: áudio -> texto com o faster-whisper, no computador, sem internet depois de baixar o modelo.

Também converte legendas do site (VTT/SRT) em TXT/SRT/VTT, que é instantâneo e é usado antes de transcrever
quando o site tem legendas. Não imprime nada: emite eventos {type, code, pct, ...}.
"""
import html
import os
import re
import threading
from pathlib import Path


class TranscricaoErro(Exception):
    def __init__(self, codigo, detalhe=""):
        super().__init__(detalhe or codigo)
        self.codigo = codigo
        self.detalhe = detalhe


class Cancelado(Exception):
    pass


def _nada(_):
    pass


# ---------------------------------------------------------------------------------------------
# Formatos de texto
# ---------------------------------------------------------------------------------------------
def _tempo(seg, sep=","):
    ms = int(round(max(0.0, seg) * 1000))
    h, ms = divmod(ms, 3_600_000)
    m, ms = divmod(ms, 60_000)
    s, ms = divmod(ms, 1000)
    return f"{h:02d}:{m:02d}:{s:02d}{sep}{ms:03d}"


LEGENDAS = ("srt", "vtt", "lrc")  # formatos que usam o tempo de cada palavra


def gravar(trechos, saida_base, formatos, palavras=None, estilo="frases", titulo="", artista=""):
    """trechos: [(inicio, fim, texto)] como a IA (ou o site) entregou; palavras: [{start, end, text}] quando há.
    Grava <saida_base>.txt/.srt/.vtt/.lrc e devolve os caminhos. estilo: "frases" (até 2 linhas, cortadas em
    pausas e pontuação) ou "palavras" (blocos curtos no ritmo da fala, como nos Reels)."""
    from videostudio.motor import sincronia
    caminhos = []
    base = Path(saida_base)
    trechos = [(a, b, t.strip()) for a, b, t in trechos if t and t.strip()]
    segs = [{"start": a, "end": b, "text": t} for a, b, t in trechos]
    if palavras and estilo == "palavras":
        cues = sincronia.blocos_de_palavras(sincronia.refinar(segs, palavras)[1])
    elif palavras:
        cues = sincronia.frases(segs, palavras)
    else:
        cues = [(a, b, sincronia.quebrar_linhas(t)) for a, b, t in trechos]
    for fmt in formatos:
        destino = base.with_name(base.name + f".{fmt}")
        if fmt == "txt":
            texto = _paragrafos(trechos)
        elif fmt == "srt":
            texto = "\n".join(f"{i}\n{_tempo(a)} --> {_tempo(b)}\n{t}\n" for i, (a, b, t) in enumerate(cues, 1))
        elif fmt == "lrc":
            texto = sincronia.lrc(segs, palavras or [], titulo, artista)
        else:
            texto = "WEBVTT\n\n" + "\n".join(f"{_tempo(a, '.')} --> {_tempo(b, '.')}\n{t}\n" for a, b, t in cues)
        destino.write_text(texto, encoding="utf-8")
        caminhos.append(str(destino))
    return caminhos


def _paragrafos(trechos):
    """Texto corrido, com um parágrafo novo a cada pausa longa (mais de 2 s) ou a cada ~600 caracteres."""
    paragrafos, atual, fim_anterior = [], "", None
    for a, b, t in trechos:
        if atual and ((fim_anterior is not None and a - fim_anterior > 2) or (len(atual) > 600 and atual.endswith((".", "!", "?")))):
            paragrafos.append(atual)
            atual = ""
        atual = f"{atual} {t}".strip()
        fim_anterior = b
    if atual:
        paragrafos.append(atual)
    return "\n\n".join(paragrafos) + "\n"


_CUE = re.compile(r"(\d{1,2}:)?(\d{2}):(\d{2})[.,](\d{3})\s*-->\s*(\d{1,2}:)?(\d{2}):(\d{2})[.,](\d{3})")


_LRC = re.compile(r"^\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\](.*)$", re.M)


def _ler_lrc(texto):
    """LRC (também o estendido, com <tempo> em cada palavra) -> [(início, fim, texto)]; cada linha vai até a próxima."""
    linhas = []
    for m in _LRC.finditer(texto):
        frac = m.group(3) or "0"
        ini = int(m.group(1)) * 60 + int(m.group(2)) + int(frac) / (10 ** len(frac))
        conteudo = re.sub(r"<[^>]*>", "", m.group(4)).strip()
        if conteudo:
            linhas.append([ini, None, re.sub(r"\s+", " ", conteudo)])
    for i, l in enumerate(linhas):
        l[1] = min(linhas[i + 1][0], l[0] + 8) if i + 1 < len(linhas) else l[0] + 5
    return [tuple(l) for l in linhas]


def _seg(h, m, s, ms):
    return int((h or "0:").rstrip(":")) * 3600 + int(m) * 60 + int(s) + int(ms) / 1000


def ler_legenda(caminho):
    """VTT ou SRT -> [(inicio, fim, texto)], sem marcações e sem as repetições das legendas automáticas do
    YouTube (cada linha aparece duas vezes enquanto rola)."""
    texto = Path(caminho).read_text(encoding="utf-8", errors="replace").lstrip("\ufeff")
    if Path(caminho).suffix.lower() == ".lrc" or (not _CUE.search(texto) and _LRC.search(texto)):
        return _ler_lrc(texto)
    trechos = []
    blocos = re.split(r"\n\s*\n", texto.replace("\r\n", "\n"))
    for bloco in blocos:
        linhas = bloco.strip().split("\n")
        for i, linha in enumerate(linhas):
            m = _CUE.search(linha)
            if m:
                g = m.groups()
                conteudo = " ".join(linhas[i + 1:])
                conteudo = html.unescape(re.sub(r"<[^>]+>|\{\\[^}]*\}", "", conteudo)).strip()
                if conteudo:
                    trechos.append((_seg(*g[:4]), _seg(*g[4:]), conteudo))
                break
    limpos = []
    for a, b, t in trechos:
        if limpos and (t == limpos[-1][2] or limpos[-1][2].endswith(t)):
            limpos[-1] = (limpos[-1][0], b, limpos[-1][2])
            continue
        if limpos and t.startswith(limpos[-1][2]):  # linha que cresce: fica só a parte nova
            novo = t[len(limpos[-1][2]):].strip()
            if novo:
                limpos.append((a, b, novo))
            continue
        limpos.append((a, b, t))
    return limpos


def de_legenda(caminho_legenda, saida_base, formatos, emitir=_nada, titulo="", artista=""):
    emitir({"type": "stage", "code": "tr_site_subtitles"})
    trechos = ler_legenda(caminho_legenda)
    if not trechos:
        raise TranscricaoErro("err_empty_subtitles")
    return gravar(trechos, saida_base, formatos, titulo=titulo, artista=artista)


# ---------------------------------------------------------------------------------------------
# faster-whisper
# ---------------------------------------------------------------------------------------------
_MODELOS = {}  # o modelo fica carregado entre itens da mesma fila (carregar leva segundos)
_TRAVA = threading.Lock()  # itens em paralelo carregam o modelo uma vez só
# O modelo (CTranslate2) trava se for usado por uma thread diferente da que o carregou, depois que ela termina:
# cada tarefa da fila roda numa thread nova. Carregar e transcrever acontecem sempre nesta thread única (as
# transcrições ficam uma de cada vez, que de qualquer forma já usam todos os núcleos).
_TRABALHADOR = None
# Placa NVIDIA sem as bibliotecas CUDA: a 1ª transcrição falha e volta para a CPU; tentar a GPU de novo trava o
# CTranslate2 (em vez de dar erro). Depois da 1ª falha, só CPU até fechar o app.
_SEM_GPU = False


def _na_thread_do_modelo(funcao, *args):
    global _TRABALHADOR
    from concurrent.futures import ThreadPoolExecutor
    with _TRAVA:
        if _TRABALHADOR is None:
            _TRABALHADOR = ThreadPoolExecutor(max_workers=1, thread_name_prefix="whisper")
    return _TRABALHADOR.submit(funcao, *args).result()


def _modelo(nome, pasta_modelos, cpu=False):
    try:
        from faster_whisper import WhisperModel
    except ImportError as e:
        raise TranscricaoErro("err_whisper", str(e))
    chave = (nome, cpu)
    if chave not in _MODELOS:  # só a thread do modelo chega aqui: não precisa de trava
        if cpu:
            _MODELOS[chave] = WhisperModel(nome, device="cpu", compute_type="int8", download_root=pasta_modelos)
        else:
            try:
                _MODELOS[chave] = WhisperModel(nome, device="auto", compute_type="auto", download_root=pasta_modelos)
            except Exception:  # noqa: BLE001 - sem CUDA utilizável: CPU com int8, o mais rápido nela
                _MODELOS[chave] = WhisperModel(nome, device="cpu", compute_type="int8", download_root=pasta_modelos)
    return _MODELOS[chave]


def _falha_de_gpu(erro):
    texto = str(erro).lower()
    return any(p in texto for p in ("cublas", "cudnn", "cuda", "cudart", "gpu"))


def carregar_audio(audio, ffmpeg):
    """Áudio em 16 kHz mono (o que o Whisper usa), decodificado pelo ffmpeg do app: funciona com qualquer
    formato e não depende da versão do PyAV que o faster-whisper usaria."""
    import subprocess
    import numpy as np
    r = subprocess.run([ffmpeg, "-nostdin", "-hide_banner", "-loglevel", "error", "-i", str(audio), "-vn", "-ac", "1",
                        "-ar", "16000", "-f", "f32le", "-"], capture_output=True,
                       **({"creationflags": 0x08000000} if os.name == "nt" else {}))
    if r.returncode != 0 or not r.stdout:
        raise TranscricaoErro("err_no_audio", r.stderr.decode("utf-8", "replace")[-500:])
    return np.frombuffer(r.stdout, dtype=np.float32)


def reconhecer(audio, modelo="small", idioma=None, emitir=_nada, cancelado=None, pasta_modelos=None, duracao=None,
               ffmpeg=None, palavras=True):
    """A fala vira texto, sem gravar nada. Devolve {"trechos": [(início, fim, texto)], "palavras": [{start, end,
    text}] ou None, "idioma"}. Com palavras=True a IA marca o tempo de cada palavra (para as legendas)."""
    amostras = carregar_audio(audio, ffmpeg) if ffmpeg else str(audio)
    if ffmpeg:
        duracao = duracao or len(amostras) / 16000
    global _SEM_GPU
    cpu = _SEM_GPU
    while True:
        emitir({"type": "stage", "code": "tr_loading_model"})
        if cancelado is not None and cancelado.is_set():
            raise Cancelado
        try:
            return _na_thread_do_modelo(_carregar_e_rodar, modelo, pasta_modelos, cpu, amostras, idioma, emitir,
                                        cancelado, duracao, palavras)
        except (Cancelado, TranscricaoErro):
            raise
        except Exception as e:  # noqa: BLE001
            # Placa NVIDIA sem as bibliotecas CUDA (cuBLAS, cuDNN): o modelo carrega, mas falha ao transcrever.
            # Volta para a CPU, que sempre funciona.
            if cpu or not _falha_de_gpu(e):
                raise
            cpu = _SEM_GPU = True
            _MODELOS.pop((modelo, False), None)


def transcrever(audio, saida_base, modelo="small", idioma=None, formatos=("txt", "srt"), emitir=_nada, cancelado=None,
                pasta_modelos=None, duracao=None, ffmpeg=None, estilo="frases", titulo="", artista=""):
    """Reconhece e grava os formatos pedidos. Devolve (caminhos, dados de reconhecer)."""
    dados = reconhecer(audio, modelo, idioma, emitir, cancelado, pasta_modelos, duracao, ffmpeg,
                       palavras=any(f in LEGENDAS for f in formatos))
    return gravar(dados["trechos"], saida_base, formatos, dados["palavras"], estilo, titulo, artista), dados


def _carregar_e_rodar(modelo, pasta_modelos, cpu, *resto):
    return _rodar(_modelo(modelo, pasta_modelos, cpu), *resto)


def _rodar(m, amostras, idioma, emitir, cancelado, duracao, com_palavras):
    segmentos, info = m.transcribe(amostras, language=None if idioma in (None, "", "auto") else idioma,
                                   vad_filter=True, beam_size=5, condition_on_previous_text=False,
                                   word_timestamps=com_palavras)
    total = duracao or getattr(info, "duration", None) or 0
    emitir({"type": "stage", "code": "tr_transcribing", "reset": True})
    trechos, palavras, ultimo = [], [], -1.0
    for s in segmentos:  # o gerador transcreve aos poucos: o progresso vem do fim de cada trecho
        if cancelado is not None and cancelado.is_set():
            raise Cancelado
        if s.text.strip():
            trechos.append((s.start, s.end, s.text.strip()))
        for w in getattr(s, "words", None) or []:
            if w.word.strip():
                palavras.append({"start": float(w.start), "end": float(w.end), "text": w.word.strip()})
        if total:
            pct = min(99.9, s.end / total * 100)
            if pct - ultimo >= 0.5:
                ultimo = pct
                emitir({"type": "progress", "code": "tr_transcribing", "pct": pct, "done": s.end, "total": total})
    if not trechos:
        raise TranscricaoErro("err_no_speech")
    return {"trechos": trechos, "palavras": palavras or None, "idioma": getattr(info, "language", None)}


def tem_whisper():
    import importlib.util
    return importlib.util.find_spec("faster_whisper") is not None


def descarregar():
    if _TRABALHADOR is not None:
        _TRABALHADOR.submit(_MODELOS.clear).result()
    else:
        _MODELOS.clear()


def existe(caminho):
    return os.path.isfile(caminho)
