"""Formatos brutos do yt-dlp -> opções de qualidade.

Puro: entra o dicionário da análise (info), sai uma lista de opções. Sem rede, sem tela, sem estado; testado com
dicionários salvos em tests/fixtures/.

Regras:
  - descarta formatos sem URL, os de storyboard e os protegidos por DRM;
  - agrupa os de vídeo por altura; em cada altura vale o de maior fps e depois o de maior tbr; HDR é uma linha
    própria quando existe;
  - tamanho estimado = filesize (ou filesize_approx) do vídeo + o do melhor áudio; sem isso, tbr × duração ÷ 8;
    sem nada, None ("?" na tela);
  - sites que entregam um arquivo único já com áudio (X, Instagram) mostram as variantes dele, sem junção;
  - o seletor de MP4 prioriza H.264 + AAC, para juntar sem reconverter.
"""

FORMATOS_VIDEO = ("mp4", "mkv", "webm")
FORMATOS_AUDIO = ("mp3", "m4a", "opus", "flac", "wav")
ALTURAS_PADRAO = (2160, 1440, 1080, 720, 480, 360)  # playlists: as qualidades antes de analisar cada item
LIMITE_PREVIA = 480


# ---------------------------------------------------------------------------------------------
# Classificação de um formato
# ---------------------------------------------------------------------------------------------
def _codec(valor):
    return (valor or "").lower()


def e_storyboard(f):
    nota = (f.get("format_note") or "").lower()
    return ("storyboard" in nota or f.get("ext") == "mhtml"
            or (f.get("vcodec") == "none" and f.get("acodec") == "none"))


def valido(f):
    return bool(f.get("url") or f.get("fragments") or f.get("manifest_url")) and not f.get("has_drm") and not e_storyboard(f)


def tem_video(f):
    """vcodec "none" é áudio; sem vcodec (desconhecido), vale a altura ou a largura."""
    vc = f.get("vcodec")
    if vc == "none":
        return False
    return bool(vc) or bool(f.get("height") or f.get("width"))


def tem_audio(f):
    """acodec "none" é só vídeo; sem acodec (desconhecido) conta como tendo áudio, como o yt-dlp faz."""
    ac = f.get("acodec")
    if ac == "none":
        return False
    return bool(ac) or not tem_video(f) or f.get("vcodec") is None


def so_video(f):
    return tem_video(f) and f.get("acodec") == "none"


def so_audio(f):
    return not tem_video(f) and tem_audio(f)


def e_hdr(f):
    return (f.get("dynamic_range") or "SDR").upper() not in ("SDR", "")


def e_avc(f):
    return _codec(f.get("vcodec")).startswith(("avc1", "h264", "avc"))


def e_aac(f):
    return _codec(f.get("acodec")).startswith(("mp4a", "aac"))


def limpar(formats):
    return [f for f in (formats or []) if valido(f)]


def tudo_com_drm(info):
    fs = info.get("formats") or []
    return bool(fs) and all(f.get("has_drm") for f in fs if not e_storyboard(f))


# ---------------------------------------------------------------------------------------------
# Tamanho
# ---------------------------------------------------------------------------------------------
def tamanho_formato(f, duracao=None):
    """Bytes do formato: filesize, filesize_approx ou tbr × duração ÷ 8 (tbr em kbit/s). None se não dá."""
    if not f:
        return None
    t = f.get("filesize") or f.get("filesize_approx")
    if t:
        return int(t)
    taxa = f.get("tbr") or ((f.get("vbr") or 0) + (f.get("abr") or 0)) or None
    if taxa and duracao:
        return int(taxa * 1000 / 8 * duracao)
    return None


def _somar(*partes):
    if any(p is None for p in partes):
        return None
    return sum(partes)


def melhor_audio(formats, prefere_aac=False, prefere_opus=False):
    """O melhor formato só de áudio (maior abr/tbr); com preferência de codec quando pedida."""
    audios = [f for f in formats if so_audio(f)]
    if not audios:
        return None
    if prefere_aac and any(e_aac(f) for f in audios):
        audios = [f for f in audios if e_aac(f)]
    elif prefere_opus and any(_codec(f.get("acodec")).startswith("opus") for f in audios):
        audios = [f for f in audios if _codec(f.get("acodec")).startswith("opus")]
    return max(audios, key=lambda f: (f.get("abr") or f.get("tbr") or 0, f.get("asr") or 0, f.get("quality") or 0))


def _melhor_video(lista):
    return max(lista, key=lambda f: (f.get("fps") or 0, f.get("tbr") or f.get("vbr") or 0, f.get("quality") or 0))


# ---------------------------------------------------------------------------------------------
# Tabela de qualidade
# ---------------------------------------------------------------------------------------------
def unico_arquivo(formats):
    """True quando o site só entrega arquivos com vídeo e áudio juntos (sem formatos separados)."""
    videos = [f for f in formats if tem_video(f)]
    return bool(videos) and not any(so_video(f) for f in videos)


def seletor(altura, formato="mp4", hdr=False, unico=None):
    """Seletor do yt-dlp para uma altura e um formato de saída."""
    if unico:
        return f"{unico}/b[height<={altura}]/b"
    h = f"[height<={altura}]"
    if hdr:
        return f"bv*{h}[dynamic_range!=SDR]+ba/bv*{h}+ba/b{h}"
    if formato == "mp4":
        return f"bv*{h}[vcodec^=avc1]+ba[acodec^=mp4a]/bv*{h}+ba/b{h}"
    if formato == "webm":
        return f"bv*{h}[ext=webm]+ba[ext=webm]/bv*{h}+ba/b{h}"
    return f"bv*{h}+ba/b{h}"


def opcoes_video(info):
    """Lista de opções de qualidade, da maior para a menor. Cada opção:
    {altura, fps, hdr, vcodec, tamanho, tamanho_mp4, reconverte_mp4, unico (format_id ou None), formato_id}"""
    formats = limpar(info.get("formats"))
    duracao = info.get("duration")
    if not formats:  # extrator sem lista de formatos (um arquivo só, direto na info)
        if info.get("url") and (info.get("height") or info.get("vcodec") not in (None, "none")):
            return [{"altura": info.get("height") or 0, "fps": info.get("fps"), "hdr": False, "vcodec": info.get("vcodec"),
                     "tamanho": tamanho_formato(info, duracao), "tamanho_mp4": tamanho_formato(info, duracao),
                     "reconverte_mp4": False, "unico": info.get("format_id") or "b", "formato_id": info.get("format_id")}]
        return []
    videos = [f for f in formats if tem_video(f) and (f.get("height") or f.get("width"))]
    if not videos:
        return []
    unico = unico_arquivo(formats)
    audio = None if unico else melhor_audio(formats)
    audio_aac = None if unico else (melhor_audio(formats, prefere_aac=True) or audio)
    tam_audio = tamanho_formato(audio, duracao) if audio else 0
    tam_aac = tamanho_formato(audio_aac, duracao) if audio_aac else 0

    grupos = {}
    for f in videos:
        altura = f.get("height") or round((f.get("width") or 0) * 9 / 16)
        grupos.setdefault((altura, e_hdr(f)), []).append(f)

    opcoes = []
    for (altura, hdr), lista in grupos.items():
        melhor = _melhor_video(lista)
        avcs = [f for f in lista if e_avc(f)]
        melhor_avc = _melhor_video(avcs) if avcs else None
        if unico:
            tam = tamanho_formato(melhor, duracao)
            tam_mp4 = tam
            reconverte = not (melhor.get("ext") == "mp4" or e_avc(melhor))
        else:
            tam = _somar(tamanho_formato(melhor, duracao), tam_audio)
            base_mp4 = melhor_avc or melhor
            tam_mp4 = _somar(tamanho_formato(base_mp4, duracao), tam_aac if melhor_avc else tam_audio)
            reconverte = melhor_avc is None
        opcoes.append({"altura": altura, "fps": melhor.get("fps"), "hdr": hdr, "vcodec": melhor.get("vcodec"),
                       "tamanho": tam, "tamanho_mp4": tam_mp4, "reconverte_mp4": reconverte and not hdr,
                       "unico": melhor.get("format_id") if unico else None, "formato_id": melhor.get("format_id")})
    opcoes.sort(key=lambda o: (o["altura"], not o["hdr"], o["fps"] or 0), reverse=True)
    # HDR só vale uma linha própria quando existe a mesma altura em SDR; senão fica como a linha da altura
    return opcoes


def opcao_padrao(opcoes, preferida=None):
    """A opção que Enter escolhe: a altura preferida (ou a maior abaixo dela); sem preferência, a melhor SDR."""
    sdr = [o for o in opcoes if not o["hdr"]] or opcoes
    if not sdr:
        return None
    if preferida:
        abaixo = [o for o in sdr if o["altura"] <= int(preferida)]
        if abaixo:
            return abaixo[0]
    return sdr[0]


def opcoes_genericas():
    """Qualidades para itens ainda não analisados (playlists): o seletor escolhe a maior até a altura."""
    return [{"altura": a, "fps": None, "hdr": False, "vcodec": None, "tamanho": None, "tamanho_mp4": None,
             "reconverte_mp4": False, "unico": None, "formato_id": None} for a in ALTURAS_PADRAO]


def seletor_da_opcao(opcao, formato):
    return seletor(opcao["altura"], formato, hdr=opcao.get("hdr"), unico=opcao.get("unico"))


def seletor_audio(formato):
    """Áudio: pega o fluxo que já está no codec pedido quando existe (assim a extração só copia)."""
    if formato == "m4a":
        return "ba[acodec^=mp4a]/ba/b"
    if formato == "opus":
        return "ba[acodec^=opus]/ba/b"
    return "ba/b"


def copia_audio(info, formato):
    """True se a extração de áudio para este formato só copia o fluxo (codec já bate)."""
    a = melhor_audio(limpar(info.get("formats")), prefere_aac=formato == "m4a", prefere_opus=formato == "opus")
    if not a:
        return False
    return (formato == "m4a" and e_aac(a)) or (formato == "opus" and _codec(a.get("acodec")).startswith("opus"))


def tamanho_audio(info, formato="mp3", kbps=None):
    """Tamanho estimado do áudio extraído: cópia mantém o original; reconversão usa a taxa pedida."""
    duracao = info.get("duration")
    a = melhor_audio(limpar(info.get("formats")), prefere_aac=formato == "m4a", prefere_opus=formato == "opus")
    if formato in ("m4a", "opus") and copia_audio(info, formato):
        return tamanho_formato(a, duracao)
    if not duracao:
        return tamanho_formato(a, duracao)
    if formato == "wav":
        return int(duracao * 44100 * 2 * 2)
    if formato == "flac":
        return int(duracao * 44100 * 2 * 2 * 0.6)
    taxa = kbps or {"mp3": 192, "m4a": 160, "opus": 128}.get(formato, 192)
    return int(duracao * taxa * 1000 / 8)


# ---------------------------------------------------------------------------------------------
# Prévia
# ---------------------------------------------------------------------------------------------
def formato_previa(info, limite=LIMITE_PREVIA):
    """Formatos leves para a prévia: (video, audio). Com um formato que já tem os dois, (ele, None);
    só áudio, (None, audio). Cada um é o dicionário do formato (url e http_headers)."""
    formats = limpar(info.get("formats"))
    if not formats and info.get("url"):
        return info, None
    juntos = [f for f in formats if tem_video(f) and tem_audio(f) and (f.get("height") or 0) <= limite
              and f.get("protocol", "https").startswith("http")]
    if juntos:
        return max(juntos, key=lambda f: (f.get("height") or 0, f.get("tbr") or 0)), None
    videos = [f for f in formats if so_video(f) and (f.get("height") or 0) <= limite]
    audio = melhor_audio(formats)
    if videos:
        return max(videos, key=lambda f: (f.get("height") or 0, e_avc(f), f.get("tbr") or 0)), audio
    if audio:
        return None, audio
    qualquer = [f for f in formats if tem_video(f)]
    if qualquer:
        return min(qualquer, key=lambda f: f.get("height") or 0), None
    return None, None


def legendas_disponiveis(info):
    """{idioma: "manual"|"auto"} das legendas que o site oferece (manuais têm prioridade)."""
    langs = {}
    auto = [l for l in (info.get("automatic_captions") or {}) if l != "live_chat"]
    # O YouTube traduz as automáticas para dezenas de idiomas; vale só a original ("xx-orig") quando ela existe
    originais = [l for l in auto if l.endswith("-orig")]
    for lang in originais or auto:
        langs[lang.removesuffix("-orig")] = "auto"
    for lang in (info.get("subtitles") or {}):
        if lang != "live_chat":
            langs[lang] = "manual"
    return langs


def descrever_video(opcao):
    """'1080p 60 fps HDR' (sem o tamanho)."""
    partes = [f"{opcao['altura']}p" if opcao.get("altura") else "?"]
    if opcao.get("fps") and opcao["fps"] > 30:
        partes.append(f"{int(round(opcao['fps']))} fps")
    if opcao.get("hdr"):
        partes.append("HDR")
    return " ".join(partes)


def codec_legivel(vcodec):
    c = _codec(vcodec)
    for prefixo, nome in (("avc", "H.264"), ("h264", "H.264"), ("hev", "H.265"), ("hvc", "H.265"), ("h265", "H.265"),
                          ("vp09", "VP9"), ("vp9", "VP9"), ("av01", "AV1"), ("vp8", "VP8")):
        if c.startswith(prefixo):
            return nome
    return c.split(".")[0].upper() if c and c != "none" else ""
