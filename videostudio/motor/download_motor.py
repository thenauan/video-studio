"""yt-dlp: análise e download.

Regras (não mudam):
  - cada link passa por extract_info(url, download=False) uma única vez; o resultado bruto é reaproveitado no
    download com process_ie_result(raw, download=True), sem nova extração;
  - um único YoutubeDL de análise é reaproveitado entre links (com o cache do yt-dlp na pasta de cache do app);
    cada download tem o seu YoutubeDL, porque o objeto não é seguro entre threads;
  - playlists são listadas com extract_flat (só os títulos); cada item é analisado por completo na vez dele;
  - não imprime nada: emite {type, code, pct, ...} e levanta DownloadErro(código, resumo, detalhe).
"""
import glob
import logging
import os
import re
import subprocess
import sys
import threading
import time
import tempfile
from pathlib import Path
from urllib.parse import urlparse

from videostudio.motor import erros, formatos as fm

log = logging.getLogger("videostudio.ytdlp")


class DownloadErro(Exception):
    def __init__(self, codigo, resumo="", detalhe=""):
        super().__init__(resumo or codigo)
        self.codigo = codigo
        self.resumo = resumo
        self.detalhe = detalhe


class Cancelado(Exception):
    pass


def _nada(_):
    pass


class _Log:
    """Logger do yt-dlp: tudo vai para o arquivo de log, nada para a tela."""

    def debug(self, msg):
        if not msg.startswith("[debug] "):
            log.debug(msg)

    def info(self, msg):
        log.debug(msg)

    def warning(self, msg):
        log.info(msg)

    def error(self, msg):
        log.warning(msg)


# ---------------------------------------------------------------------------------------------
# Parâmetros comuns
# ---------------------------------------------------------------------------------------------
def parametros_base(ajustes):
    """ajustes: {"cache": pasta, "ffmpeg": caminho, "deno": caminho, "cookies": navegador ou None}."""
    p = {
        "quiet": True, "no_warnings": True, "noprogress": True, "logger": _Log(), "color": "no_color",
        "windowsfilenames": True, "retries": 3, "fragment_retries": 3, "extractor_retries": 3, "file_access_retries": 3,
        "socket_timeout": 20, "continuedl": True, "noplaylist": False, "ignoreerrors": False,
    }
    if ajustes.get("cache"):
        p["cachedir"] = str(Path(ajustes["cache"]) / "yt-dlp")
    if ajustes.get("ffmpeg"):
        p["ffmpeg_location"] = str(ajustes["ffmpeg"])
    if ajustes.get("deno"):
        p["js_runtimes"] = {"deno": {"path": str(ajustes["deno"])}}
    if ajustes.get("cookies"):
        p["cookiesfrombrowser"] = (ajustes["cookies"],)
    return p


def _yt_dlp():
    import yt_dlp
    _proteger_filhos()
    return yt_dlp


def _proteger_filhos():
    """O ffmpeg que o yt-dlp abre (juntar, extrair áudio) fica fora do grupo do terminal: o Ctrl+C é só do app,
    que pergunta antes de pausar ou cancelar, em vez de derrubar a junção no meio."""
    from yt_dlp.utils import _utils
    classe = _utils.Popen
    if getattr(classe, "_videostudio", False):
        return
    original = classe.__init__

    def iniciar(self, *args, **kwargs):
        if os.name == "nt":
            kwargs["creationflags"] = kwargs.get("creationflags", 0) | 0x00000200  # CREATE_NEW_PROCESS_GROUP
        else:
            kwargs.setdefault("start_new_session", True)
        original(self, *args, **kwargs)

    classe.__init__ = iniciar
    classe._videostudio = True
    # Avisos que o yt-dlp escreve direto no terminal (ex.: "Unknown codec") vão para o log
    escrever = _utils.write_string

    def write_string(texto, out=None, encoding=None):
        if out is None or out is sys.stderr:
            log.debug(str(texto).strip())
            return
        escrever(texto, out, encoding)

    _utils.write_string = write_string


def _erro_do_ytdlp(e):
    texto = str(e)
    codigo = erros.classificar(texto)
    return DownloadErro(codigo, erros.resumo(texto), texto)


# ---------------------------------------------------------------------------------------------
# Análise
# ---------------------------------------------------------------------------------------------
class Analisador:
    """Um YoutubeDL de análise, reaproveitado entre links (e recriado quando os cookies mudam)."""

    def __init__(self, ajustes):
        self.ajustes = dict(ajustes)
        self._ydl = None
        self._trava = threading.Lock()

    def _criar(self):
        yt = _yt_dlp()
        params = parametros_base(self.ajustes)
        params.update({"extract_flat": "in_playlist", "skip_download": True, "lazy_playlist": False})
        return yt.YoutubeDL(params)

    def usar_cookies(self, navegador):
        self.ajustes["cookies"] = navegador
        self._ydl = None

    def analisar(self, url):
        """extract_info(url, download=False): a análise bruta, guardada para o download."""
        with self._trava:
            if self._ydl is None:
                self._ydl = self._criar()
            yt = _yt_dlp()
            try:
                info = self._ydl.extract_info(url, download=False)
            except yt.utils.DownloadError as e:
                raise _erro_do_ytdlp(e) from None
            except Exception as e:  # noqa: BLE001 - extrator com defeito: vira um erro com código
                raise _erro_do_ytdlp(e) from None
        if not info:
            raise DownloadErro("err_unsupported")
        if info.get("_type") not in ("playlist", "multi_video") and fm.tudo_com_drm(info):
            raise DownloadErro("err_drm")
        return info


def e_playlist(info):
    return info.get("_type") in ("playlist", "multi_video")


def entradas(info):
    """Itens de uma playlist (rasos: título, url, duração quando o site informa)."""
    itens = []
    for e in info.get("entries") or []:
        if not e:
            continue
        url = e.get("url") or e.get("webpage_url") or e.get("original_url")
        if not url:
            continue
        itens.append({"url": url, "titulo": e.get("title") or url, "duracao": e.get("duration"),
                      "canal": e.get("channel") or e.get("uploader") or info.get("uploader"), "id": e.get("id"),
                      "raso": e.get("_type") == "url" or not e.get("formats")})
    return itens


def site(info_ou_url):
    if isinstance(info_ou_url, dict):
        dominio = info_ou_url.get("webpage_url_domain") or urlparse(info_ou_url.get("webpage_url") or "").netloc
    else:
        dominio = urlparse(str(info_ou_url)).netloc
    return re.sub(r"^(www|m|music|mobile)\.", "", dominio or "")


def melhor_miniatura(info):
    """URL da miniatura de maior resolução."""
    thumbs = [t for t in (info.get("thumbnails") or []) if t.get("url")]
    if not thumbs:
        return info.get("thumbnail")
    i, melhor = max(enumerate(thumbs), key=lambda p: ((p[1].get("width") or 0) * (p[1].get("height") or 0),
                                                      p[1].get("preference") or 0, p[0]))
    return melhor["url"]


def resumir(info):
    """O que a tela mostra de um item analisado."""
    data = info.get("upload_date") or info.get("release_date")
    if data and len(data) == 8:
        data = f"{data[6:]}/{data[4:6]}/{data[:4]}"
    return {"titulo": info.get("title") or info.get("id") or "", "canal": info.get("channel") or info.get("uploader")
            or info.get("artist") or info.get("creator") or "", "site": site(info), "duracao": info.get("duration"),
            "data": data or "", "miniatura": melhor_miniatura(info), "url": info.get("webpage_url") or info.get("original_url"),
            "ao_vivo": bool(info.get("is_live")), "so_audio": not any(fm.tem_video(f) for f in fm.limpar(info.get("formats")))
            and bool(info.get("formats"))}


def e_youtube(info_ou_url):
    s = site(info_ou_url)
    return s.endswith(("youtube.com", "youtu.be")) or (isinstance(info_ou_url, dict) and info_ou_url.get("extractor_key", "").startswith("Youtube"))


# ---------------------------------------------------------------------------------------------
# Download
# ---------------------------------------------------------------------------------------------
CAMPOS_META = {"titulo": "title", "artista": "artist", "album": "album", "faixa": "track", "data": "date",
               "genero": "genre", "idioma": "language", "descricao": "description"}
SPONSORBLOCK = ["sponsor", "selfpromo", "interaction"]


class _Progresso:
    """Ganchos do yt-dlp -> eventos. Soma os fluxos (vídeo + áudio) pelo tamanho de cada um e só repassa quando
    o valor muda; levanta DownloadCancelled quando o usuário pausa ou cancela."""

    def __init__(self, emitir, cancelado):
        self.emitir = emitir
        self.cancelado = cancelado
        self.pesos = {}
        self.feitos = set()
        self.ultimo_pct = -1.0
        self.ultimo_t = 0.0
        self.fase_pp = None
        self.bytes_por_fmt = {}
        self.t_inicio = None   # primeiro byte
        self.t_fim = None      # último fluxo terminado (o resto é pós-processamento)

    def preparar(self, info):
        req = info.get("requested_formats") or [info]
        dur = info.get("duration")
        tams = [fm.tamanho_formato(f, dur) for f in req]
        if all(tams) and sum(tams):
            total = sum(tams)
            self.pesos = {f.get("format_id"): t / total for f, t in zip(req, tams)}
        else:
            self.pesos = {f.get("format_id"): 1 / len(req) for f in req}

    def _verificar(self):
        if self.cancelado is not None and self.cancelado.is_set():
            raise _yt_dlp().utils.DownloadCancelled()

    def gancho(self, d):
        self._verificar()
        fmt = d.get("info_dict") or {}
        fid = fmt.get("format_id")
        if d.get("status") == "finished":
            self.feitos.add(fid)
            self.bytes_por_fmt[fid] = d.get("total_bytes") or d.get("downloaded_bytes") or self.bytes_por_fmt.get(fid, 0)
            self.t_fim = time.monotonic()
            return
        if d.get("status") != "downloading":
            return
        feito = d.get("downloaded_bytes") or 0
        total = d.get("total_bytes") or d.get("total_bytes_estimate")
        if self.t_inicio is None:
            self.t_inicio = time.monotonic()
        if total:
            frac = min(1.0, feito / total)
        elif d.get("fragment_count"):
            frac = min(1.0, (d.get("fragment_index") or 0) / d["fragment_count"])
        else:
            frac = 0.0
        self.bytes_por_fmt[fid] = feito
        peso = self.pesos.get(fid, 1.0 if len(self.pesos) <= 1 else 1 / max(1, len(self.pesos)))
        base = sum(p for f, p in self.pesos.items() if f in self.feitos and f != fid)
        pct = min(99.5, (base + peso * frac) * 100)
        agora = time.monotonic()
        if pct - self.ultimo_pct < 0.2 and agora - self.ultimo_t < 0.5:
            return
        self.ultimo_pct, self.ultimo_t = pct, agora
        so_audio = fmt.get("vcodec") == "none"
        codigo = "dl_downloading" if len(self.pesos) <= 1 else ("dl_audio" if so_audio else "dl_video")
        self.emitir({"type": "progress", "code": codigo, "pct": pct, "bytes": sum(self.bytes_por_fmt.values()),
                     "total": total, "speed": d.get("speed"), "eta": d.get("eta")})

    # Nomes que o yt-dlp informa (pp_key: o nome da classe sem "FFmpeg" e sem "PP")
    NOMES_PP = {"Merger": "dl_merging", "ExtractAudio": "dl_extracting_audio", "EmbedThumbnail": "dl_embedding",
                "Metadata": "dl_metadata", "SplitChapters": "dl_splitting", "SponsorBlock": "dl_sponsors",
                "ModifyChapters": "dl_sponsors", "SubtitlesConvertor": "dl_subtitles", "EmbedSubtitle": "dl_subtitles",
                "ThumbnailsConvertor": "dl_images", "VideoConvertor": "dl_converting", "VideoRemuxer": "dl_merging"}

    def gancho_pp(self, d):
        self._verificar()
        if d.get("status") == "started":
            nome = d.get("postprocessor") or ""
            codigo = self.NOMES_PP.get(nome) or ("dl_fixing" if nome.startswith("Fixup") else None)
            if codigo and codigo != self.fase_pp:
                self.fase_pp = codigo
                self.emitir({"type": "stage", "code": codigo})


def _meta(info, campos):
    """Metadados editados viram meta_<campo>, que o FFmpegMetadata do yt-dlp grava no lugar dos do site."""
    for chave, valor in (campos or {}).items():
        if chave in CAMPOS_META and valor not in (None, ""):
            info["meta_" + CAMPOS_META[chave]] = str(valor)
            if chave == "descricao":
                info["meta_comment"] = str(valor)


def _preparar_info(info, pedido):
    """Metadados e capítulos editados entram na info antes do download (gravados no mesmo processamento)."""
    _meta(info, pedido.get("metadados"))
    if pedido.get("capitulos_editados") is not None:
        info["chapters"] = pedido["capitulos_editados"] or None
    if (pedido.get("metadados") or {}).get("titulo"):
        info["title"] = pedido["metadados"]["titulo"]


def _recusado(erro):
    return bool(re.search(r"HTTP Error 40[13]|Forbidden|fragment \d+ not found|Got error: 403", str(erro), re.I))


def _falha_de_legenda(erro):
    return "subtitles" in str(erro).lower()


def _restos(pasta, nome, desde):
    """Download que falhou: a miniatura e as legendas que ele já tinha gravado não ficam soltas na pasta."""
    for ext in ("webp", "jpg", "jpeg", "png"):
        arq = os.path.join(pasta, f"{nome}.{ext}")
        try:
            if os.path.getmtime(arq) >= desde - 1:
                os.remove(arq)
        except OSError:
            pass


def limpar_parciais(pasta, nome):
    """Apaga os .part, .ytdl e fragmentos de um download cancelado."""
    base = os.path.join(glob.escape(str(pasta)), glob.escape(nome))
    for padrao in (".*.part", ".part", ".*.ytdl", ".ytdl", ".*.part-Frag*", ".*.temp.*", ".temp.*", ".f*.*"):
        for arq in glob.glob(base + padrao):
            if re.search(r"\.(part|ytdl|temp)(\.|$)|part-Frag|\.f\d+\.\w+$", arq):
                try:
                    os.remove(arq)
                except OSError:
                    pass


def baixar(info, pedido, ajustes, emitir=_nada, cancelado=None):
    """Baixa um item já analisado (info) conforme o pedido. Devolve {"arquivos", "principal", "legendas",
    "info", "pulado"}.

    pedido: {tipo: "video"|"audio"|"imagens"|"legendas"|"bruto_video"|"bruto_audio", pasta, nome,
             formato_video, opcao_video, formato_audio, kbps, legendas, idiomas_legenda, formato_legenda,
             inicio, fim, capitulos, patrocinios, metadados, capa ("site"|caminho|None), capitulos_editados,
             substituir, arquivo_registro, fragmentos, aria2c, formato_imagem}"""
    yt = _yt_dlp()
    tipo = pedido.get("tipo", "video")
    pasta = str(pedido["pasta"])
    nome = pedido["nome"]
    os.makedirs(pasta, exist_ok=True)
    prog = _Progresso(emitir, cancelado)
    params = parametros_base(ajustes)
    params.update({
        "paths": {"home": pasta, "temp": pasta},
        "outtmpl": {"default": f"{nome}.%(ext)s", "chapter": f"{nome}/%(section_number)02d %(section_title)s.%(ext)s"},
        "progress_hooks": [prog.gancho], "postprocessor_hooks": [prog.gancho_pp],
        "concurrent_fragment_downloads": int(pedido.get("fragmentos") or 8),
        "overwrites": bool(pedido.get("substituir")),
    })
    if e_youtube(info):
        params["http_chunk_size"] = 10 * 1024 * 1024  # evita a limitação de velocidade em downloads contínuos
    if pedido.get("arquivo_registro"):
        params["download_archive"] = str(pedido["arquivo_registro"])
    if pedido.get("aria2c"):  # só para arquivos de URL única, onde o ganho é real
        params["external_downloader"] = {"http": str(pedido["aria2c"])}
        params["external_downloader_args"] = {"aria2c": ["-x", "8", "-s", "8", "-k", "1M", "--summary-interval=1"]}
    if pedido.get("inicio") is not None or pedido.get("fim") is not None:
        ini = float(pedido.get("inicio") or 0)
        fim = float(pedido["fim"]) if pedido.get("fim") is not None else float("inf")
        params["download_ranges"] = yt.utils.download_range_func(None, [(ini, fim)])
        params["force_keyframes_at_cuts"] = False

    pps = []
    if pedido.get("patrocinios") and e_youtube(info):
        pps.append({"key": "SponsorBlock", "categories": SPONSORBLOCK, "when": "after_filter"})
    capa = pedido.get("capa", "site")
    formato_final = None

    if tipo in ("video", "bruto_video"):
        formato = pedido.get("formato_video") or "mp4"
        opcao = pedido.get("opcao_video") or fm.opcao_padrao(fm.opcoes_video(info), 1080 if tipo == "bruto_video" else None) \
            or {"altura": 1080 if tipo == "bruto_video" else 4320, "hdr": False, "unico": None}
        params["format"] = fm.seletor_da_opcao(opcao, formato)
        params["merge_output_format"] = "webm/mkv" if formato == "webm" else formato
        formato_final = formato
        if pedido.get("legendas") in ("separadas", "embutidas"):
            params.update({"writesubtitles": True, "writeautomaticsub": True,
                           "subtitleslangs": pedido.get("idiomas_legenda") or ["pt.*", "en.*"], "subtitlesformat": "srt/vtt/best"})
            pps.append({"key": "FFmpegSubtitlesConvertor", "format": "srt", "when": "before_dl"})
        if tipo == "video" and pedido.get("legendas") == "embutidas":
            pps.append({"key": "FFmpegEmbedSubtitle", "already_have_subtitle": False})
    elif tipo in ("audio", "bruto_audio"):
        formato = pedido.get("formato_audio") or ("m4a" if tipo == "bruto_audio" else "mp3")
        params["format"] = fm.seletor_audio(formato)
        formato_final = formato
        if tipo == "audio":
            kbps = pedido.get("kbps")
            pps.append({"key": "FFmpegExtractAudio", "preferredcodec": formato,
                        "preferredquality": str(kbps) if kbps and int(kbps) else ("0" if formato == "mp3" else None)})
    elif tipo == "imagens":
        params.update({"skip_download": True, "writethumbnail": True})
        if pedido.get("formato_imagem") in ("jpg", "png"):
            pps.append({"key": "FFmpegThumbnailsConvertor", "format": pedido["formato_imagem"], "when": "before_dl"})
    elif tipo == "legendas":
        fmt_leg = pedido.get("formato_legenda") or "srt"
        params.update({"skip_download": True, "writesubtitles": True, "writeautomaticsub": True,
                       "subtitleslangs": pedido.get("idiomas_legenda") or ["pt.*", "en.*"], "subtitlesformat": "vtt/srt/best"})
        pps.append({"key": "FFmpegSubtitlesConvertor", "format": "vtt" if fmt_leg == "vtt" else "srt", "when": "before_dl"})

    if tipo in ("video", "audio"):
        if pedido.get("patrocinios") and e_youtube(info):
            pps.append({"key": "ModifyChapters", "remove_sponsor_segments": SPONSORBLOCK, "force_keyframes": False})
        pps.append({"key": "FFmpegMetadata", "add_metadata": True, "add_chapters": True, "add_infojson": False})
        pode_capa = formato_final in ("mp4", "mkv", "mp3", "m4a", "flac", "opus")
        # áudio: a miniatura do vídeo vira capa quadrada depois (no _pos_processar); "site_inteira" mantém 16:9
        inteira = capa == "site_inteira" or (capa == "site" and tipo == "video")
        if inteira and pode_capa and info.get("thumbnails"):
            params["writethumbnail"] = True
            pps.append({"key": "EmbedThumbnail", "already_have_thumbnail": False})
        if pedido.get("capitulos"):
            pps.append({"key": "FFmpegSplitChapters", "force_keyframes": False})
    params["postprocessors"] = pps

    info = dict(info)  # a análise guardada fica intacta (pode ser baixada de novo)
    _preparar_info(info, pedido)

    inicio = time.time()
    avisos = []
    with yt.YoutubeDL(params) as ydl:
        if pedido.get("arquivo_registro") and ydl.in_download_archive(info):
            return {"arquivos": [], "principal": None, "pulado": True, "info": info}
        if tipo in ("video", "audio", "bruto_video", "bruto_audio"):
            try:
                # Formatos escolhidos para as previsões e para o peso de cada fluxo no progresso
                escolhidos = list(ydl.build_format_selector(params["format"])({"formats": fm.limpar(info.get("formats")) or [info],
                                                                               "has_merged_format": True, **{k: info.get(k) for k in ("duration",)}}))
                if escolhidos:
                    prog.preparar({**info, "requested_formats": escolhidos[0].get("requested_formats") or [escolhidos[0]]})
            except Exception:  # noqa: BLE001 - só serve para o peso do progresso
                prog.preparar(info)
        try:
            atual, reextraido = info, False
            while True:
                try:
                    final = ydl.process_ie_result(dict(atual), download=True)
                    break
                except yt.utils.DownloadError as e:
                    if cancelado is not None and cancelado.is_set():
                        raise
                    # Legenda é extra: se o site recusar (o YouTube limita com 429), o vídeo sai sem ela, com aviso
                    if tipo != "legendas" and ydl.params.get("writesubtitles") and _falha_de_legenda(e):
                        log.info("legendas falharam; baixando sem elas: %s", e)
                        ydl.params.update({"writesubtitles": False, "writeautomaticsub": False})
                        avisos.append("warn_subs_failed")
                        emitir({"type": "stage", "code": "dl_retrying", "reset": True})
                        continue
                    # Alguns sites (e formatos do YouTube) amarram a URL à sessão que a extraiu: o servidor recusa (403)
                    # quando ela é usada por outro YoutubeDL. Só nesse caso, uma extração nova nesta sessão.
                    url = info.get("webpage_url") or info.get("original_url")
                    if reextraido or not url or not _recusado(e):
                        raise
                    reextraido = True
                    log.info("servidor recusou a URL reaproveitada; extraindo de novo: %s", url)
                    emitir({"type": "stage", "code": "dl_retrying", "reset": True})
                    atual = ydl.extract_info(url, download=False, process=False)
                    _preparar_info(atual, pedido)
        except yt.utils.DownloadCancelled:
            raise Cancelado from None
        except yt.utils.DownloadError as e:
            _restos(pasta, nome, inicio)
            if cancelado is not None and cancelado.is_set():
                raise Cancelado from None
            raise _erro_do_ytdlp(e) from None
        except Cancelado:
            raise
        except Exception as e:  # noqa: BLE001
            if cancelado is not None and cancelado.is_set():
                raise Cancelado from None
            raise _erro_do_ytdlp(e) from None

    arquivos, legendas = [], []
    principal = None
    for req in final.get("requested_downloads") or []:
        caminho = req.get("filepath") or req.get("_filename")
        if caminho and os.path.exists(caminho):
            principal = principal or caminho
            arquivos.append(caminho)
    for sub in (final.get("requested_subtitles") or {}).values():
        if sub.get("filepath") and os.path.exists(sub["filepath"]):
            legendas.append(sub["filepath"])
    if tipo == "imagens":
        for th in final.get("thumbnails") or []:
            if th.get("filepath") and os.path.exists(th["filepath"]):
                arquivos.append(th["filepath"])
        principal = arquivos[0] if arquivos else None
    if pedido.get("capitulos") and tipo in ("video", "audio"):
        # Os capítulos ficam numa pasta com o nome do vídeo, para não espalhar arquivos soltos
        for arq in sorted(glob.glob(os.path.join(glob.escape(os.path.join(pasta, nome)), "*"))):
            if os.path.getmtime(arq) >= inicio - 1 and arq not in arquivos:
                arquivos.append(arq)
    if tipo == "legendas":
        arquivos = legendas
        principal = legendas[0] if legendas else None
        if not legendas:
            raise DownloadErro("err_no_subtitles")
    if principal is None and tipo not in ("legendas",):
        raise DownloadErro("err_no_output", "", "yt-dlp não informou o arquivo final")
    principal, arquivos = _pos_processar(principal, arquivos, tipo, formato_final, pedido, ajustes, emitir, cancelado, final)
    baixado = sum(prog.bytes_por_fmt.values())
    seg_dl = (prog.t_fim - prog.t_inicio) if prog.t_inicio and prog.t_fim else None
    return {"arquivos": arquivos, "principal": principal, "legendas": legendas, "info": final, "pulado": False,
            "segundos": time.time() - inicio, "bytes_baixados": baixado or None, "segundos_download": seg_dl,
            "avisos": avisos}


def _capa_do_audio(principal, pedido, info, ajustes):
    """Caminho da capa a gravar no áudio: a miniatura do vídeo recortada em quadrado (padrão), a capa genérica
    (sem miniatura, ou se pedida) ou a imagem escolhida. None quando não há o que gravar."""
    from videostudio.motor import capas
    capa = pedido.get("capa", "site")
    if capa and capa not in ("site", "site_inteira", "generica"):
        return capa if os.path.isfile(capa) else None
    if capa == "site_inteira":
        return None  # o yt-dlp já gravou
    pasta = os.path.join(ajustes.get("cache") or tempfile.gettempdir(), "capas")
    destino = os.path.join(pasta, f"capa_{os.getpid()}_{threading.get_ident()}.jpg")
    if capa == "site" and melhor_miniatura(info):
        try:
            return capas.quadrada_da_web(melhor_miniatura(info), destino)
        except capas.CapaErro as e:
            log.info("miniatura indisponível (%s); capa genérica", e)
    meta = pedido.get("metadados") or {}
    titulo = meta.get("titulo") or info.get("track") or info.get("title") or Path(principal).stem
    artista = meta.get("artista") or info.get("artist") or info.get("creator") or info.get("channel") or info.get("uploader") or ""
    return capas.gerar_arquivo(destino, titulo, artista, "audio", principal, ajustes.get("ffmpeg"))


def _pos_processar(principal, arquivos, tipo, formato, pedido, ajustes, emitir, cancelado, info=None):
    """Depois do yt-dlp: MP4 que não saiu em H.264 + AAC (acima de 1080p o YouTube só tem VP9/AV1) é reconvertido,
    para abrir no Fotos do Windows, no celular e no WhatsApp; capa escolhida pelo usuário é gravada sem reconverter."""
    from videostudio.motor import midia_motor as mm
    bins = {"ffmpeg": ajustes.get("ffmpeg"), "ffprobe": ajustes.get("ffprobe")}
    if not (bins["ffmpeg"] and bins["ffprobe"]) or tipo not in ("video", "audio"):
        return principal, arquivos
    try:
        if tipo == "video" and formato == "mp4" and not pedido.get("capitulos"):
            info = mm.sondar(principal, bins["ffprobe"])
            if info.get("vcodec") not in ("h264", None) or info.get("acodec") not in ("aac", None):
                emitir({"type": "stage", "code": "dl_converting", "reset": True})
                novo = mm.recodificar_mp4(principal, bins, ajustes.get("acelerador"), emitir, cancelado)
                arquivos = [novo if a == principal else a for a in arquivos]
                principal = novo
        if tipo == "audio" and formato in ("mp3", "m4a", "flac", "opus"):
            capa = _capa_do_audio(principal, pedido, info or {}, ajustes)
        else:
            capa = pedido.get("capa")
            capa = capa if capa and capa not in ("site", "site_inteira", "generica") and os.path.isfile(capa) else None
        if capa:
            emitir({"type": "stage", "code": "dl_embedding"})
            mm.escrever_metadados(principal, bins, capa=capa, emitir=_nada, cancelado=cancelado)
            if os.path.dirname(capa).endswith("capas"):
                try:
                    os.remove(capa)
                except OSError:
                    pass
    except mm.Cancelado:
        raise Cancelado from None
    except mm.MidiaErro as e:
        raise DownloadErro(e.codigo, "", e.detalhe) from None
    return principal, arquivos


def baixar_fotos(url, pasta, ajustes, emitir=_nada, cancelado=None):
    """Fotos e carrosséis (Instagram, X, Reddit) com o gallery-dl, num processo à parte."""
    cmd = [sys.executable, "-m", "gallery_dl", "--directory", str(pasta), "--filename", "{category}_{id}_{num:>02}.{extension}"]
    if ajustes.get("cookies"):
        cmd += ["--cookies-from-browser", ajustes["cookies"]]
    cmd.append(url)
    emitir({"type": "stage", "code": "dl_images"})
    proc = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, encoding="utf-8", errors="replace",
                            **({"creationflags": 0x08000000} if os.name == "nt" else {}))
    arquivos = []
    erro = []
    threading.Thread(target=lambda: erro.extend(proc.stderr), daemon=True).start()
    for linha in proc.stdout:
        if cancelado is not None and cancelado.is_set():
            proc.kill()
            raise Cancelado
        caminho = linha.strip().lstrip("# ").strip()
        if caminho and os.path.exists(caminho):
            arquivos.append(caminho)
            emitir({"type": "progress", "code": "dl_images", "pct": None, "count": len(arquivos)})
    proc.wait()
    if proc.returncode not in (0, 4) and not arquivos:  # 4: nada novo
        texto = "".join(erro)
        raise DownloadErro(erros.classificar(texto) if erros.classificar(texto) != "err_unknown" else "err_no_photos",
                           erros.resumo(texto), texto)
    if not arquivos:
        raise DownloadErro("err_no_photos")
    return {"arquivos": arquivos, "principal": arquivos[0], "legendas": [], "pulado": False}


def versao():
    try:
        from importlib.metadata import version
        return version("yt-dlp")
    except Exception:  # noqa: BLE001
        return ""
