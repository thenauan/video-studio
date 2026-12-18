"""ffmpeg: sondar, converter, extrair áudio, cortar, comprimir, GIF, metadados, capa e capítulos.

Não imprime nada: cada função recebe `emitir(evento)` e `cancelado` (threading.Event) e emite
{type: "stage"|"progress", code, pct, ...}. Os caminhos do ffmpeg e do ffprobe vêm de fora (bins), já achados
pelo app. Erros sobem como MidiaErro(código, detalhe).
"""
import collections
import json
import os
import subprocess
import sys
import tempfile
import threading
import time
from pathlib import Path

_SEM_JANELA = {"creationflags": 0x08000000} if os.name == "nt" else {}  # CREATE_NO_WINDOW

ENCODERS_HW = ("h264_nvenc", "h264_qsv", "h264_amf", "h264_videotoolbox")
AUDIO_CODEC = {"mp3": "libmp3lame", "m4a": "aac", "opus": "libopus", "flac": "flac", "wav": "pcm_s16le"}
AUDIO_PADRAO_KBPS = {"mp3": 0, "m4a": 256, "opus": 160}
CONTAINER = {"m4a": "ipod", "opus": "opus", "mp3": "mp3", "flac": "flac", "wav": "wav"}


class MidiaErro(Exception):
    def __init__(self, codigo, detalhe=""):
        super().__init__(detalhe or codigo)
        self.codigo = codigo
        self.detalhe = detalhe


class Cancelado(Exception):
    """O usuário pausou ou cancelou."""


def _nada(_):
    pass


# ---------------------------------------------------------------------------------------------
# Sondar
# ---------------------------------------------------------------------------------------------
def sondar(caminho, ffprobe):
    """Informações do arquivo: duração, tamanho, codecs, resolução, tags, capítulos e capa."""
    if not ffprobe:
        raise MidiaErro("err_ffmpeg", "ffprobe not found")
    r = subprocess.run([ffprobe, "-v", "error", "-print_format", "json", "-show_format", "-show_streams", "-show_chapters",
                        str(caminho)], capture_output=True, text=True, encoding="utf-8", errors="replace", **_SEM_JANELA)
    if r.returncode != 0:
        raise MidiaErro("err_unreadable", r.stderr.strip()[-500:])
    dados = json.loads(r.stdout or "{}")
    fmt = dados.get("format") or {}
    streams = dados.get("streams") or []
    video = next((s for s in streams if s.get("codec_type") == "video" and not (s.get("disposition") or {}).get("attached_pic")), None)
    audio = next((s for s in streams if s.get("codec_type") == "audio"), None)
    capa = next((s for s in streams if (s.get("disposition") or {}).get("attached_pic")), None)
    fps = None
    if video and video.get("avg_frame_rate") and video["avg_frame_rate"] != "0/0":
        n, _, d = video["avg_frame_rate"].partition("/")
        try:
            fps = float(n) / float(d or 1)
        except (ValueError, ZeroDivisionError):
            fps = None
    tags = {k.lower(): v for k, v in (fmt.get("tags") or {}).items()}
    if audio and not tags:
        tags = {k.lower(): v for k, v in (audio.get("tags") or {}).items()}
    capitulos = [{"start_time": float(c.get("start_time") or 0), "end_time": float(c.get("end_time") or 0),
                  "title": (c.get("tags") or {}).get("title", "")} for c in dados.get("chapters") or []]
    return {
        "duracao": float(fmt.get("duration") or 0) or None, "tamanho": int(fmt.get("size") or 0) or os.path.getsize(caminho),
        "container": fmt.get("format_name", ""), "vcodec": video.get("codec_name") if video else None,
        "acodec": audio.get("codec_name") if audio else None, "altura": video.get("height") if video else None,
        "largura": video.get("width") if video else None, "fps": fps, "tags": tags, "capitulos": capitulos,
        "capa_indice": capa.get("index") if capa else None, "n_video": sum(1 for s in streams if s.get("codec_type") == "video"),
        "tbr": int(fmt.get("bit_rate") or 0) // 1000 or None,
    }


# ---------------------------------------------------------------------------------------------
# Rodar o ffmpeg com progresso
# ---------------------------------------------------------------------------------------------
def rodar(cmd, duracao=None, emitir=_nada, cancelado=None, codigo="md_converting", cwd=None):
    """Roda o ffmpeg lendo o progresso (-progress pipe:1). Devolve as últimas linhas de erro (para diagnóstico)."""
    cmd = [cmd[0], "-hide_banner", "-nostdin", "-y", "-progress", "pipe:1", "-nostats", "-loglevel", "error"] + cmd[1:]
    emitir({"type": "stage", "code": codigo})
    proc = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, encoding="utf-8",
                            errors="replace", cwd=cwd, **_SEM_JANELA)
    erros = collections.deque(maxlen=30)
    threading.Thread(target=lambda: erros.extend(proc.stderr), daemon=True).start()
    ultimo = -1.0
    inicio = time.time()
    try:
        for linha in proc.stdout:
            if cancelado is not None and cancelado.is_set():
                proc.kill()
                proc.wait()
                raise Cancelado
            chave, _, valor = linha.strip().partition("=")
            if chave in ("out_time_us", "out_time_ms") and duracao:
                try:
                    seg = int(valor) / 1_000_000
                except ValueError:
                    continue
                pct = max(0.0, min(99.9, seg / duracao * 100))
                if pct - ultimo >= 0.5:  # só repassa quando muda de verdade
                    ultimo = pct
                    emitir({"type": "progress", "code": codigo, "pct": pct, "done": seg, "total": duracao,
                            "speed_x": seg / max(0.01, time.time() - inicio)})
        proc.wait()
    finally:
        if proc.poll() is None:
            proc.kill()
    if cancelado is not None and cancelado.is_set():
        raise Cancelado
    if proc.returncode != 0:
        texto = "".join(erros)
        from videostudio.motor.erros import classificar
        codigo_erro = classificar(texto)
        raise MidiaErro("err_convert" if codigo_erro == "err_unknown" else codigo_erro, texto.strip()[-1500:])
    return "".join(erros)


def _trocar_no_fim(tmp, destino):
    os.replace(tmp, destino)
    return str(destino)


def _tmp_ao_lado(destino):
    d = Path(destino)
    return str(d.with_name(f".{d.stem}.parte{d.suffix}"))


# ---------------------------------------------------------------------------------------------
# Aceleração de hardware
# ---------------------------------------------------------------------------------------------
def detectar_acelerador(ffmpeg):
    """Tenta uma conversão de teste de 1 s com cada codificador de hardware; devolve o primeiro que funciona
    ou "libx264". Roda uma vez e o resultado fica na configuração."""
    candidatos = ("h264_videotoolbox",) if sys.platform == "darwin" else ENCODERS_HW[:3]
    for enc in candidatos:
        try:
            r = subprocess.run([ffmpeg, "-hide_banner", "-loglevel", "error", "-f", "lavfi", "-i",
                                "testsrc=size=640x360:rate=30:duration=1", "-c:v", enc, "-f", "null", "-"],
                               capture_output=True, timeout=20, **_SEM_JANELA)
            if r.returncode == 0:
                return enc
        except (OSError, subprocess.TimeoutExpired):
            continue
    return "libx264"


def args_video(acelerador, kbps=None):
    """Argumentos do codificador H.264: qualidade constante ou, com kbps, a taxa alvo (comprimir)."""
    enc = acelerador or "libx264"
    if kbps:
        taxa = [f"-b:v", f"{kbps}k", "-maxrate", f"{int(kbps * 1.25)}k", "-bufsize", f"{kbps * 2}k"]
        extra = {"libx264": ["-preset", "veryfast"], "h264_nvenc": ["-preset", "p5"], "h264_qsv": [], "h264_amf": [],
                 "h264_videotoolbox": []}.get(enc, [])
        return ["-c:v", enc] + extra + taxa + ["-pix_fmt", "yuv420p"]
    qualidade = {"libx264": ["-preset", "veryfast", "-crf", "21"], "h264_nvenc": ["-preset", "p5", "-cq", "23"],
                 "h264_qsv": ["-global_quality", "23"], "h264_amf": ["-rc", "cqp", "-qp_i", "22", "-qp_p", "24"],
                 "h264_videotoolbox": ["-q:v", "65"]}.get(enc, [])
    return ["-c:v", enc] + qualidade + ["-pix_fmt", "yuv420p"]


def _com_volta(fn, acelerador, *args):
    """Roda com o acelerador de hardware; se ele falhar, de novo com libx264 (sempre funciona)."""
    try:
        return fn(acelerador, *args)
    except MidiaErro:
        if acelerador and acelerador != "libx264":
            return fn("libx264", *args)
        raise


# ---------------------------------------------------------------------------------------------
# Operações
# ---------------------------------------------------------------------------------------------
def args_audio(formato, kbps=None):
    codec = AUDIO_CODEC[formato]
    if formato in ("flac", "wav"):
        return ["-c:a", codec]
    kbps = int(kbps or 0) or AUDIO_PADRAO_KBPS.get(formato)
    if formato == "mp3" and not kbps:
        return ["-c:a", codec, "-q:a", "0"]
    return ["-c:a", codec, "-b:a", f"{kbps}k"]


def _copia_audio_possivel(acodec, formato):
    acodec = (acodec or "").lower()
    return (formato == "m4a" and acodec == "aac") or (formato == "opus" and acodec == "opus") \
        or (formato == "mp3" and acodec == "mp3") or (formato == "flac" and acodec == "flac")


def extrair_audio(entrada, saida, formato, bins, kbps=None, emitir=_nada, cancelado=None, info=None):
    """Áudio do arquivo. Copia o fluxo quando o codec já bate (M4A de AAC, OPUS de Opus), sem reconverter."""
    info = info or sondar(entrada, bins.get("ffprobe"))
    if not info.get("acodec"):
        raise MidiaErro("err_no_audio")
    copia = _copia_audio_possivel(info.get("acodec"), formato) and not kbps
    tmp = _tmp_ao_lado(saida)
    cmd = [bins["ffmpeg"], "-i", str(entrada), "-map", "0:a:0", "-vn", "-map_metadata", "0"]
    cmd += ["-c:a", "copy"] if copia else args_audio(formato, kbps)
    cmd += ["-f", CONTAINER[formato], tmp]
    rodar(cmd, info.get("duracao"), emitir, cancelado, "md_extracting_audio")
    return _trocar_no_fim(tmp, saida)


def capa_do_arquivo(entrada, destino, bins, info=None):
    """A capa embutida no arquivo (MP3, M4A, FLAC, OGG/Opus, WAV) gravada em `destino` (JPG). True se havia."""
    dados = _capa_atual(entrada) if Path(entrada).suffix.lower() in _CAPA_MUTAGEN else None
    if dados:
        Path(destino).write_bytes(dados)
        return True
    info = info or sondar(entrada, bins.get("ffprobe"))
    if info.get("capa_indice") is None:
        return False
    r = subprocess.run([bins["ffmpeg"], "-hide_banner", "-loglevel", "error", "-y", "-i", str(entrada),
                        "-map", f"0:{info['capa_indice']}", "-frames:v", "1", str(destino)], capture_output=True, **_SEM_JANELA)
    return r.returncode == 0 and Path(destino).exists()


def audio_para_video(entrada, saida, imagem, bins, emitir=_nada, cancelado=None, info=None):
    """Áudio + imagem parada = vídeo MP4 1920x1080 para o YouTube: a capa no centro sobre ela mesma desfocada.
    A imagem não muda, então o vídeo sai a 2 quadros por segundo com -tune stillimage: rápido e pequeno; o áudio
    é copiado quando já é AAC."""
    info = info or sondar(entrada, bins.get("ffprobe"))
    if not info.get("acodec"):
        raise MidiaErro("err_no_audio")
    filtro = ("[0:v]scale=1920:1080:force_original_aspect_ratio=increase,crop=1920:1080,gblur=sigma=70,"
              "eq=brightness=-0.12[fundo];[0:v]scale=-2:880:force_original_aspect_ratio=decrease[capa];"
              "[fundo][capa]overlay=(W-w)/2:(H-h)/2,format=yuv420p[v]")
    tmp = _tmp_ao_lado(saida)
    cmd = [bins["ffmpeg"], "-loop", "1", "-framerate", "2", "-i", str(imagem), "-i", str(entrada),
           "-filter_complex", filtro, "-map", "[v]", "-map", "1:a:0", "-map_metadata", "1",
           "-c:v", "libx264", "-preset", "veryfast", "-tune", "stillimage", "-r", "2", "-g", "60",
           "-c:a"] + (["copy"] if info.get("acodec") == "aac" else ["aac", "-b:a", "192k"]) + \
          (["-t", f"{info['duracao']:.3f}"] if info.get("duracao") else ["-shortest"]) + \
          ["-map_chapters", "-1", "-movflags", "+faststart", "-f", "mp4", tmp]
    rodar(cmd, info.get("duracao"), emitir, cancelado, "md_converting")
    return _trocar_no_fim(tmp, saida)


def converter(entrada, saida, destino, bins, acelerador=None, emitir=_nada, cancelado=None, info=None):
    """Converte para outro formato. Vídeo: copia os fluxos quando o contêiner aceita (MKV/MOV, ou MP4 com H.264);
    senão reconverte com aceleração de hardware quando há. Áudio: como extrair_audio."""
    info = info or sondar(entrada, bins.get("ffprobe"))
    if destino in AUDIO_CODEC:
        return extrair_audio(entrada, saida, destino, bins, emitir=emitir, cancelado=cancelado, info=info)
    vcodec, acodec = (info.get("vcodec") or ""), (info.get("acodec") or "")
    tmp = _tmp_ao_lado(saida)

    def com(enc):
        cmd = [bins["ffmpeg"], "-i", str(entrada), "-map", "0:v:0?", "-map", "0:a?", "-map_metadata", "0", "-map_chapters", "0"]
        if destino == "webm":
            cmd += ["-c:v", "libvpx-vp9", "-crf", "32", "-b:v", "0", "-row-mt", "1", "-deadline", "realtime", "-cpu-used", "8",
                    "-c:a", "libopus", "-b:a", "128k"]
        elif enc == "copy":
            cmd += ["-c", "copy"]
        else:
            cmd += args_video(enc) + (["-c:a", "copy"] if acodec == "aac" else ["-c:a", "aac", "-b:a", "192k"])
        if destino in ("mp4", "mov"):
            cmd += ["-movflags", "+faststart"]
        cmd.append(tmp)
        return rodar(cmd, info.get("duracao"), emitir, cancelado, "md_converting")

    copia = (destino in ("mkv",)) or (destino in ("mp4", "mov") and vcodec == "h264" and acodec in ("aac", "mp3", "")) \
        or (destino == "webm" and vcodec in ("vp9", "vp8", "av1") and acodec in ("opus", "vorbis", ""))
    if copia:
        try:
            com("copy")
            return _trocar_no_fim(tmp, saida)
        except MidiaErro:
            pass  # o contêiner recusou algum fluxo: reconverte
    _com_volta(lambda enc: com(enc), acelerador)
    return _trocar_no_fim(tmp, saida)


def recodificar_mp4(entrada, bins, acelerador=None, emitir=_nada, cancelado=None):
    """Vídeo baixado em VP9/AV1 (acima de 1080p no YouTube) -> H.264 + AAC, para abrir em qualquer lugar."""
    entrada = Path(entrada)
    saida = entrada.with_suffix(".mp4")
    tmp = str(entrada.with_name(f".{entrada.stem}.h264.mp4"))
    info = sondar(entrada, bins.get("ffprobe"))
    if info.get("vcodec") == "h264" and info.get("acodec") in ("aac", None):
        return str(entrada)

    def com(enc):
        cmd = [bins["ffmpeg"], "-i", str(entrada), "-map", "0", "-map", "-0:d?", "-map", "-0:s?", "-map_metadata", "0"]
        cmd += args_video(enc) + (["-c:a", "copy"] if info.get("acodec") == "aac" else ["-c:a", "aac", "-b:a", "192k"])
        cmd += ["-movflags", "+faststart", tmp]
        return rodar(cmd, info.get("duracao"), emitir, cancelado, "dl_converting")

    _com_volta(com, acelerador)
    os.replace(tmp, saida)
    if entrada != saida:
        try:
            entrada.unlink()
        except OSError:
            pass
    return str(saida)


def cortar(entrada, saida, inicio, fim, bins, preciso=False, acelerador=None, emitir=_nada, cancelado=None, info=None):
    """Recorta o trecho. Rápido: cópia (começa no quadro-chave mais próximo, segundos). Preciso: reconverte."""
    info = info or sondar(entrada, bins.get("ffprobe"))
    inicio = float(inicio or 0)
    fim = float(fim) if fim is not None else info.get("duracao")
    dur = (fim - inicio) if fim else None
    tmp = _tmp_ao_lado(saida)

    def com(enc):
        cmd = [bins["ffmpeg"], "-ss", f"{inicio:.3f}", "-i", str(entrada)]
        if dur:
            cmd += ["-t", f"{dur:.3f}"]
        cmd += ["-map", "0:v:0?", "-map", "0:a?", "-map_metadata", "0"]
        if enc == "copy":
            cmd += ["-c", "copy", "-avoid_negative_ts", "make_zero"]
        elif info.get("vcodec"):
            cmd += args_video(enc) + ["-c:a", "aac", "-b:a", "192k"]
        cmd.append(tmp)
        return rodar(cmd, dur or info.get("duracao"), emitir, cancelado, "md_cutting")

    if preciso and info.get("vcodec"):
        _com_volta(com, acelerador)
    else:
        com("copy")
    return _trocar_no_fim(tmp, saida)


def comprimir(entrada, saida, alvo_mb, bins, acelerador=None, emitir=_nada, cancelado=None, info=None):
    """Reconverte para caber em alvo_mb: taxa de bits = tamanho ÷ duração (menos o áudio e 4% de folga).
    Reduz a resolução quando a taxa fica baixa demais para a altura original."""
    info = info or sondar(entrada, bins.get("ffprobe"))
    dur = info.get("duracao")
    if not dur:
        raise MidiaErro("err_no_duration")
    total_kbps = alvo_mb * 8 * 1024 * 0.96 / dur
    audio_kbps = 64 if total_kbps < 400 else 96 if total_kbps < 1200 else 128
    video_kbps = int(total_kbps - audio_kbps)
    if video_kbps < 50:
        raise MidiaErro("err_target_too_small")
    altura = info.get("altura") or 720
    # taxa mínima razoável por altura (H.264): abaixo disso a imagem fica borrada; melhor reduzir a resolução
    for limite, h in ((2500, 1080), (1200, 720), (600, 480), (300, 360), (0, 240)):
        if video_kbps >= limite:
            alvo_h = min(altura, h)
            break
    filtro = ["-vf", f"scale=-2:{alvo_h}"] if alvo_h < altura else []
    tmp = _tmp_ao_lado(saida)

    def com(enc):
        cmd = [bins["ffmpeg"], "-i", str(entrada), "-map", "0:v:0", "-map", "0:a:0?", "-map_metadata", "0"] + filtro
        cmd += args_video(enc, video_kbps) + ["-c:a", "aac", "-b:a", f"{audio_kbps}k", "-movflags", "+faststart", tmp]
        return rodar(cmd, dur, emitir, cancelado, "md_compressing")

    _com_volta(com, acelerador)
    return _trocar_no_fim(tmp, saida)


def gif(entrada, saida, inicio, fim, bins, largura=480, fps=15, formato="gif", emitir=_nada, cancelado=None, info=None):
    """GIF (paleta própria, boa cor) ou WEBP animado de um trecho curto."""
    info = info or sondar(entrada, bins.get("ffprobe"))
    inicio = float(inicio or 0)
    fim = float(fim) if fim is not None else min(info.get("duracao") or 10, inicio + 10)
    dur = max(0.1, fim - inicio)
    base = f"fps={fps},scale={largura}:-2:flags=lanczos"
    tmp = _tmp_ao_lado(saida)
    cmd = [bins["ffmpeg"], "-ss", f"{inicio:.3f}", "-t", f"{dur:.3f}", "-i", str(entrada)]
    if formato == "gif":
        cmd += ["-filter_complex", f"[0:v]{base},split[a][b];[a]palettegen=stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4",
                "-loop", "0", "-f", "gif", tmp]
    else:
        cmd += ["-vf", base, "-c:v", "libwebp", "-lossless", "0", "-q:v", "70", "-loop", "0", "-an", "-f", "webp", tmp]
    rodar(cmd, dur, emitir, cancelado, "md_gif")
    return _trocar_no_fim(tmp, saida)


# ---------------------------------------------------------------------------------------------
# Metadados, capa e capítulos (sem reconverter)
# ---------------------------------------------------------------------------------------------
CAMPOS_FFMPEG = {"titulo": "title", "artista": "artist", "album": "album", "faixa": "track", "data": "date",
                 "genero": "genre", "idioma": "language", "descricao": "description"}


# ---------------------------------------------------------------------------------------------
# Legendas no vídeo
# ---------------------------------------------------------------------------------------------
ISO3 = {"pt": "por", "en": "eng", "es": "spa", "fr": "fra", "it": "ita", "de": "deu", "nl": "nld", "pl": "pol", "ru": "rus",
        "uk": "ukr", "tr": "tur", "ar": "ara", "hi": "hin", "ur": "urd", "ja": "jpn", "ko": "kor", "zh": "zho", "id": "ind",
        "vi": "vie", "th": "tha", "he": "heb", "el": "ell", "sv": "swe", "ro": "ron"}
CODEC_LEGENDA = {"mp4": "mov_text", "mov": "mov_text", "m4v": "mov_text", "mkv": "srt", "webm": "webvtt"}
# Estilo da legenda gravada na imagem (libass): frases embaixo; palavra a palavra maior e mais alto, como nos Reels
ESTILO_GRAVADA = {
    "frases": "FontName=Arial,FontSize=16,PrimaryColour=&H00FFFFFF,OutlineColour=&H90000000,BorderStyle=1,Outline=1.6,"
              "Shadow=0,MarginV=22",
    "palavras": "FontName=Arial,FontSize=26,Bold=1,PrimaryColour=&H00FFFFFF,OutlineColour=&H00000000,BorderStyle=1,"
                "Outline=2.6,Shadow=0,Alignment=2,MarginV=60",
}


def legendas_no_video(entrada, saida, legendas, bins, embutir=True, gravar=None, estilo="frases", acelerador=None,
                      emitir=_nada, cancelado=None, info=None):
    """legendas: [(caminho .srt, idioma)]. embutir: faixas que o player liga e desliga (sem reconverter);
    gravar: caminho .srt desenhado na imagem (aparece em qualquer lugar; reconverte o vídeo). Devolve o caminho
    final (MKV quando o contêiner de origem não aceita legenda)."""
    info = info or sondar(entrada, bins.get("ffprobe"))
    ext = Path(saida).suffix.lower().lstrip(".")
    if ext not in CODEC_LEGENDA or (gravar and ext == "webm"):
        saida = str(Path(saida).with_suffix(".mkv" if not gravar else ".mp4"))
        ext = Path(saida).suffix.lstrip(".")
    tmp = _tmp_ao_lado(saida)
    pasta_trab = tempfile.mkdtemp(prefix="videostudio_leg_")
    try:
        if gravar:  # o filtro do libass lê o arquivo pela pasta de trabalho: sem problema com "C:\" e aspas
            import shutil
            shutil.copyfile(gravar, os.path.join(pasta_trab, "leg.srt"))
        faixas = legendas if embutir else []

        def com(enc):
            cmd = [bins["ffmpeg"], "-i", str(Path(entrada).resolve())]
            for caminho, _ in faixas:
                cmd += ["-i", str(Path(caminho).resolve())]
            cmd += ["-map", "0:v:0", "-map", "0:a?"]
            for n in range(len(faixas)):
                cmd += ["-map", f"{n + 1}:0"]
            cmd += ["-map_metadata", "0", "-map_chapters", "0"]
            if gravar:
                cmd += ["-vf", f"subtitles=leg.srt:charenc=UTF-8:force_style='{ESTILO_GRAVADA.get(estilo, ESTILO_GRAVADA['frases'])}'"]
                cmd += args_video(enc) + (["-c:a", "copy"] if (info.get("acodec") in ("aac", "mp3") or ext == "mkv")
                                          else ["-c:a", "aac", "-b:a", "192k"])
            else:
                cmd += ["-c:v", "copy", "-c:a", "copy"]
            if faixas:
                cmd += ["-c:s", CODEC_LEGENDA[ext]]
                for n, (_, idioma) in enumerate(faixas):
                    cmd += [f"-metadata:s:s:{n}", f"language={ISO3.get(idioma or '', idioma or 'und')}"]
                cmd += ["-disposition:s:0", "default"]
            if ext in ("mp4", "mov", "m4v"):
                cmd += ["-movflags", "+faststart"]
            cmd.append(str(Path(tmp).resolve()))
            return rodar(cmd, info.get("duracao"), emitir, cancelado, "sb_burning" if gravar else "sb_embedding", cwd=pasta_trab)

        if gravar:
            _com_volta(com, acelerador)
        else:
            com(None)
        return _trocar_no_fim(tmp, saida)
    except BaseException:
        try:
            os.remove(tmp)
        except OSError:
            pass
        raise
    finally:
        import shutil
        shutil.rmtree(pasta_trab, ignore_errors=True)


def _escapar_ffmeta(v):
    return "".join("\\" + c if c in "=;#\\\n" else c for c in str(v))


def _arquivo_ffmeta(campos, capitulos, duracao):
    linhas = [";FFMETADATA1"]
    for chave, valor in campos.items():
        if valor not in (None, "") and chave in CAMPOS_FFMPEG:
            linhas.append(f"{CAMPOS_FFMPEG[chave]}={_escapar_ffmeta(valor)}")
            if chave == "descricao":
                linhas.append(f"comment={_escapar_ffmeta(valor)}")
    caps = sorted(capitulos or [], key=lambda c: c["start_time"])
    for i, c in enumerate(caps):
        # cada capítulo vai até o começo do seguinte; o último, até o fim do arquivo
        fim = caps[i + 1]["start_time"] if i + 1 < len(caps) else (c.get("end_time") or duracao or c["start_time"] + 1)
        linhas += ["[CHAPTER]", "TIMEBASE=1/1000", f"START={int(c['start_time'] * 1000)}", f"END={int(fim * 1000)}",
                   f"title={_escapar_ffmeta(c.get('title') or f'{i + 1}')}"]
    fd, caminho = tempfile.mkstemp(suffix=".txt", prefix="videostudio_meta_")
    with os.fdopen(fd, "w", encoding="utf-8") as f:
        f.write("\n".join(linhas) + "\n")
    return caminho


def _capa_jpg(capa, ffmpeg):
    """Capa em JPG ou PNG (o que MP4, MP3 e FLAC aceitam); WEBP e outras viram JPG."""
    if str(capa).lower().endswith((".jpg", ".jpeg", ".png")):
        return str(capa), None
    fd, tmp = tempfile.mkstemp(suffix=".jpg", prefix="videostudio_capa_")
    os.close(fd)
    r = subprocess.run([ffmpeg, "-hide_banner", "-loglevel", "error", "-y", "-i", str(capa), "-frames:v", "1", tmp],
                       capture_output=True, **_SEM_JANELA)
    if r.returncode != 0:
        raise MidiaErro("err_cover", r.stderr.decode("utf-8", "replace")[-500:])
    return tmp, tmp


def escrever_metadados(entrada, bins, campos=None, capa=None, capitulos=None, emitir=_nada, cancelado=None, info=None):
    """Grava título, artista, álbum, faixa, data, gênero, idioma, descrição, capa e capítulos sem reconverter
    (cópia dos fluxos). `capitulos` None mantém os do arquivo; [] apaga. Devolve avisos (capa não suportada)."""
    info = info or sondar(entrada, bins.get("ffprobe"))
    entrada = Path(entrada)
    ext = entrada.suffix.lower()
    avisos = []
    caps = info.get("capitulos") if capitulos is None else capitulos
    meta = _arquivo_ffmeta({**_tags_para_campos(info.get("tags")), **(campos or {})}, caps, info.get("duracao"))
    temporarios = [meta]
    tmp = str(entrada.with_name(f".{entrada.stem}.meta{entrada.suffix}"))
    cmd = [bins["ffmpeg"], "-i", str(entrada), "-i", meta]
    mapas = ["-map", "0"]
    extra = []
    capa_mutagen = None  # OGG, Opus e WAV: o ffmpeg não grava capa nesses; o mutagen grava depois
    if ext in _CAPA_MUTAGEN:
        mapas = ["-map", "0:a"]  # a capa antiga (se houver) não passa pelo ffmpeg: volta pelo mutagen
        capa_mutagen = capa or _capa_atual(entrada)
        capa = None
    if capa and ext == ".webm":
        avisos.append("md_cover_unsupported")
        capa = None
    if capa:
        img, tmp_img = _capa_jpg(capa, bins["ffmpeg"])
        if tmp_img:
            temporarios.append(tmp_img)
        if ext == ".mkv":
            mime = "image/png" if img.lower().endswith(".png") else "image/jpeg"
            extra += ["-attach", img, "-metadata:s:t", f"mimetype={mime}", "-metadata:s:t", "filename=cover" + Path(img).suffix]
        else:
            cmd += ["-i", img]
            if info.get("capa_indice") is not None:
                mapas += ["-map", f"-0:{info['capa_indice']}"]
            mapas += ["-map", "2:v"]
            n_video = (info.get("n_video") or 0) - (1 if info.get("capa_indice") is not None else 0)
            extra += [f"-disposition:v:{n_video}", "attached_pic"]
            if ext == ".mp3":
                extra += ["-id3v2_version", "3", f"-metadata:s:v:{n_video}", "title=Album cover",
                          f"-metadata:s:v:{n_video}", "comment=Cover (front)"]
    cmd += mapas + ["-map_metadata", "1", "-map_chapters", "1", "-c", "copy"] + extra
    if ext in (".ogg", ".opus", ".oga"):  # no Ogg as tags ficam na faixa de áudio: as antigas venceriam as novas
        cmd += ["-map_metadata:s:a", "1:g"]
    if ext in (".mp4", ".m4a", ".m4b", ".mov"):
        cmd += ["-movflags", "+faststart"]
    cmd.append(tmp)
    try:
        rodar(cmd, info.get("duracao"), emitir, cancelado, "md_metadata")
        os.replace(tmp, entrada)
        if ext in _CAPA_MUTAGEN:
            _tags_mutagen(entrada, {**_tags_para_campos(info.get("tags")), **(campos or {})}, capa_mutagen, bins["ffmpeg"])
    finally:
        for t in temporarios + [tmp]:
            try:
                os.remove(t)
            except OSError:
                pass
    return avisos


_CAPA_MUTAGEN = (".ogg", ".opus", ".oga", ".wav")


def _capa_atual(caminho):
    """Os bytes da capa que o arquivo já tem (OGG/Opus: METADATA_BLOCK_PICTURE; WAV: APIC do ID3) ou None."""
    try:
        import base64
        import mutagen
        from mutagen.flac import Picture
        f = mutagen.File(str(caminho))
        if f is None or not f.tags:
            return None
        if str(caminho).lower().endswith(".wav"):
            apic = next((v for k, v in f.tags.items() if k.startswith("APIC")), None)
            return apic.data if apic else None
        blocos = f.tags.get("metadata_block_picture") or f.tags.get("METADATA_BLOCK_PICTURE")
        return Picture(base64.b64decode(blocos[0])).data if blocos else None
    except Exception:  # noqa: BLE001 - capa ilegível: segue sem ela
        return None


def _tags_mutagen(caminho, campos, capa, ffmpeg):
    """Capa (e, no WAV, as tags também em ID3, que os players leem melhor que o LIST/INFO) pelo mutagen.
    `capa`: caminho de imagem, bytes (a capa que já estava) ou None."""
    import base64
    import mutagen
    if isinstance(capa, (str, Path)):
        img, tmp_img = _capa_jpg(capa, ffmpeg)
        try:
            dados = Path(img).read_bytes()
        finally:
            if tmp_img:
                os.remove(tmp_img)
    else:
        dados = capa
    mime = "image/png" if dados and dados[:4] == b"\x89PNG" else "image/jpeg"
    if str(caminho).lower().endswith(".wav"):
        from mutagen import id3
        from mutagen.wave import WAVE
        f = WAVE(str(caminho))
        if f.tags is None:
            f.add_tags()
        quadros = {"titulo": id3.TIT2, "artista": id3.TPE1, "album": id3.TALB, "faixa": id3.TRCK, "data": id3.TDRC,
                   "genero": id3.TCON, "idioma": id3.TLAN}
        for chave, quadro in quadros.items():
            if campos.get(chave) not in (None, ""):
                f.tags.setall(quadro.__name__, [quadro(encoding=3, text=str(campos[chave]))])
        if campos.get("descricao"):
            f.tags.setall("COMM", [id3.COMM(encoding=3, lang="eng", desc="", text=str(campos["descricao"]))])
        if dados:
            f.tags.setall("APIC", [id3.APIC(encoding=3, mime=mime, type=3, desc="Cover", data=dados)])
        f.save()
        return
    if not dados:
        return
    from mutagen.flac import Picture
    f = mutagen.File(str(caminho))
    if f is None:
        return
    pic = Picture()
    pic.type, pic.mime, pic.desc, pic.data = 3, mime, "Cover", dados
    try:
        from PIL import Image
        import io
        with Image.open(io.BytesIO(dados)) as im:
            pic.width, pic.height, pic.depth = im.width, im.height, 24
    except Exception:  # noqa: BLE001
        pass
    f["METADATA_BLOCK_PICTURE"] = [base64.b64encode(pic.write()).decode("ascii")]
    f.save()


def _tags_para_campos(tags):
    inverso = {v: k for k, v in CAMPOS_FFMPEG.items()}
    campos = {}
    for k, v in (tags or {}).items():
        if k in inverso:
            campos[inverso[k]] = v
        elif k == "comment" and "descricao" not in campos:
            campos["descricao"] = v
    return campos


def campos_do_arquivo(info):
    """Campos do editor a partir da sondagem do arquivo."""
    return _tags_para_campos(info.get("tags"))
