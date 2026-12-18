"""Previsões do arquivo resultante e do processamento (tamanho, tempo, etapas, reconversão, espaço).

Puro: recebe o item (com a análise ou a sondagem do arquivo), as opções e o histórico de velocidades deste
computador; devolve um dicionário que a tela formata. O histórico melhora com o uso: cada download, conversão e
transcrição registra a velocidade real (registrar), e as próximas previsões usam a média.
"""
from videostudio.motor import formatos as fm

# Velocidades iniciais, antes de o computador ter histórico
PADRAO = {
    "download_bps": 4 * 1024 * 1024,   # bytes por segundo
    "conversao_x": 0.6,                # segundos de conversão (libx264 veryfast, 1080p) por segundo de mídia
    "conversao_hw_x": 0.15,            # o mesmo com aceleração de hardware
    "audio_x": 0.03,                   # reconverter áudio
    "transcricao_x": 0.35,             # faster-whisper small em CPU
    "gif_x": 0.5,
    "copia_bps": 150 * 1024 * 1024,    # juntar/cortar sem reconverter (cópia)
}
PESO_NOVO = 0.3  # média móvel: cada medida nova pesa 30%


def registrar(historico, chave, valor):
    """Atualiza a média de uma velocidade (o dicionário é alterado e devolvido)."""
    if not valor or valor <= 0:
        return historico
    atual = historico.get(chave)
    historico[chave] = valor if not atual else atual * (1 - PESO_NOVO) + valor * PESO_NOVO
    return historico


def _vel(hist, chave):
    return (hist or {}).get(chave) or PADRAO[chave]


def _fracao(opcoes, duracao):
    """Fração da mídia que vai ser processada (trecho escolhido)."""
    ini, fim = opcoes.get("inicio"), opcoes.get("fim")
    if not duracao or (ini is None and fim is None):
        return 1.0
    ini = ini or 0
    fim = fim if fim is not None else duracao
    return max(0.0, min(1.0, (fim - ini) / duracao))


def _formato_video(opcao, formato):
    """('MP4', 'H.264 + AAC', '1080p 60 fps')."""
    if formato == "mp4" and not opcao.get("reconverte_mp4"):
        codecs = "H.264 + AAC"
    elif formato == "mp4":
        codecs = "H.264 + AAC"
    elif formato == "webm":
        codecs = "VP9 + Opus"
    else:
        codecs = fm.codec_legivel(opcao.get("vcodec")) or ""
    return [formato.upper(), codecs, fm.descrever_video(opcao)]


def prever(acao, item, opcoes, historico=None, acelerador=None):
    """item: {"info": análise do yt-dlp ou None, "duracao", "tamanho" (arquivo local), "vcodec", "acodec",
    "nome", "altura"}. opcoes: as respostas das tags (com "opcao_video" na de baixar vídeo).
    Devolve {formato:[...], duracao, tamanho, extras:[códigos], etapas:[códigos], tempo, tempo_download,
    reconversao: "merge"|"copy"|"yes"|"no", espaco}."""
    hist = historico or {}
    info = item.get("info") or {}
    duracao = item.get("duracao") or info.get("duration")
    fracao = _fracao(opcoes, duracao)
    dur_proc = (duracao or 0) * fracao
    bps = _vel(hist, "download_bps")
    conv_x = _vel(hist, "conversao_hw_x" if acelerador and acelerador != "libx264" else "conversao_x")
    r = {"formato": [], "duracao": dur_proc or duracao, "tamanho": None, "extras": [], "etapas": [], "tempo": 0.0,
         "tempo_download": None, "reconversao": "no", "espaco": None}
    baixar = item.get("origem") == "link"

    def baixou(tam):
        if tam:
            r["tempo_download"] = tam / bps
            r["tempo"] += r["tempo_download"]

    if acao == "baixar_video":
        opcao = opcoes.get("opcao_video") or {}
        formato = opcoes.get("formato_video", "mp4")
        tam = (opcao.get("tamanho_mp4") if formato == "mp4" else opcao.get("tamanho"))
        tam = int(tam * fracao) if tam else None
        r["formato"] = _formato_video(opcao, formato)
        r["tamanho"] = tam
        juntar = not opcao.get("unico")
        r["etapas"] = ["dl_video", "dl_audio", "dl_merging"] if juntar else ["dl_downloading"]
        baixou(tam)
        r["reconversao"] = "merge" if juntar else "no"
        if formato == "mp4" and opcao.get("reconverte_mp4"):
            r["etapas"].append("dl_converting")
            r["reconversao"] = "yes"
            r["tempo"] += dur_proc * conv_x
        elif tam:
            r["tempo"] += tam / _vel(hist, "copia_bps")
        if opcoes.get("legendas") not in (None, "nenhuma"):
            r["extras"].append("extra_subs")
            r["etapas"].append("dl_subtitles")
        if "capitulos" in ((opcoes.get("extras") or []) + (opcoes.get("extras_audio") or [])):
            r["extras"].append("extra_chapters")
            r["etapas"].append("dl_splitting")
        if "patrocinios" in ((opcoes.get("extras") or []) + (opcoes.get("extras_audio") or [])):
            r["extras"].append("extra_sponsors")
            r["etapas"].append("dl_sponsors")
        r["espaco"] = int(tam * (3 if r["reconversao"] == "yes" else 2)) if tam else None
    elif acao in ("baixar_audio", "extrair_audio"):
        formato = opcoes.get("formato_audio", "mp3")
        kbps = int(opcoes.get("qualidade_audio") or 0) or None
        copia = bool(info) and fm.copia_audio(info, formato)
        if info:
            tam = fm.tamanho_audio(info, formato, kbps)
        else:
            tam = int(dur_proc * ({"wav": 1411, "flac": 850}.get(formato) or kbps or {"m4a": 160, "opus": 128}.get(formato, 192)) * 125) if dur_proc else None
        tam = int(tam * fracao) if tam and info else tam
        codec = {"mp3": "", "m4a": "AAC", "opus": "", "flac": "", "wav": "PCM"}[formato]  # sem repetir "MP3 · MP3"
        r["formato"] = [formato.upper(), codec, f"{kbps} kbps" if kbps and not copia and formato not in ("flac", "wav") else ""]
        r["tamanho"] = tam
        if baixar:
            r["etapas"].append("dl_audio")
            orig = fm.tamanho_formato(fm.melhor_audio(fm.limpar(info.get("formats"))), duracao) if info else None
            baixou(int(orig * fracao) if orig else tam)
        r["etapas"].append("dl_extracting_audio")
        r["reconversao"] = "copy" if copia else "yes"
        r["tempo"] += 1 if copia else dur_proc * _vel(hist, "audio_x")
        r["extras"].append("extra_cover")
        r["espaco"] = int(tam * 2.5) if tam else None
    elif acao == "audio_para_video":
        if baixar:
            r["etapas"].append("dl_audio")
            orig = fm.tamanho_formato(fm.melhor_audio(fm.limpar(info.get("formats"))), duracao) if info else None
            baixou(int(orig * fracao) if orig else None)
        r["formato"] = ["MP4", "H.264", "1920×1080"]
        r["tamanho"] = int(dur_proc * (192 + 60) * 125) if dur_proc else None  # áudio AAC + imagem parada
        r["etapas"] += ["cover_making", "md_converting"]
        r["reconversao"] = "yes"
        r["tempo"] += 2 + dur_proc * 0.02
        r["espaco"] = int(r["tamanho"] * 2) if r["tamanho"] else None
    elif acao == "baixar_imagens":
        r["formato"] = [str(opcoes.get("formato_imagem", "jpg")).upper()]
        r["etapas"] = ["dl_images"]
        r["tempo"] = 2
    elif acao == "baixar_legendas":
        r["formato"] = [str(opcoes.get("formato_legenda", "srt")).upper(), opcoes.get("idioma_legenda") or ""]
        r["etapas"] = ["dl_subtitles"]
        r["tempo"] = 2
    elif acao in ("gerar_legendas", "traduzir_legendas"):
        legenda = bool(item.get("legenda"))
        destinos = set(opcoes.get("destino_legenda") or ["separado"])
        if not item.get("tem_video"):
            destinos -= {"video", "gravada"}
        traduz = acao == "traduzir_legendas" or (opcoes.get("idioma_legenda_destino") or "original") != "original"
        site = acao == "traduzir_legendas" and baixar and bool(info) and bool(fm.legendas_disponiveis(info))
        if acao == "gerar_legendas" or not (legenda or site):
            if baixar:
                r["etapas"].append("dl_video" if destinos & {"video", "gravada"} else "dl_audio")
                baixou(fm.tamanho_audio(info, "m4a") if info else None)
            r["etapas"] += ["tr_loading_model", "tr_transcribing"]
            fator = {"tiny": 0.3, "base": 0.5, "small": 1.0, "medium": 2.2, "large-v3": 4.0}.get(opcoes.get("modelo"), 1.0)
            r["tempo"] += dur_proc * _vel(hist, "transcricao_x") * fator * 1.15  # + tempo das palavras
        elif site:
            r["etapas"].append("tr_site_subtitles")
            r["tempo"] += 3
        if traduz:
            r["etapas"].append("tl_translating_ai" if opcoes.get("motor_traducao") == "ia" else "tl_translating")
            r["tempo"] += max(2.0, (dur_proc or 60) / 60 * 1.5)
        if "video" in destinos:
            r["etapas"].append("sb_embedding")
            r["tempo"] += (item.get("tamanho") or 0) / _vel(hist, "copia_bps")
        if "gravada" in destinos:
            r["etapas"].append("sb_burning")
            r["reconversao"] = "yes"
            r["tempo"] += dur_proc * conv_x
        if "audio" in destinos:
            r["extras"].append("extra_lyrics")
        alvo = opcoes.get("idioma_traducao") or opcoes.get("idioma_legenda_destino")
        fmts = opcoes.get("formatos_legenda") or ["srt"] if "separado" in destinos or acao == "traduzir_legendas" else []
        if acao == "traduzir_legendas" and legenda:
            fmts = [str(item.get("extensao") or "srt")]
        r["formato"] = [" + ".join(f.upper() for f in fmts), alvo if alvo and alvo != "original" else ""]
        r["tamanho"] = int(dur_proc * 60) if dur_proc else None
    elif acao == "transcrever":
        r["formato"] = [" + ".join(f.upper() for f in (opcoes.get("formato_texto") or ["txt"]))]
        tem_legenda = bool(info) and bool(fm.legendas_disponiveis(info))
        if baixar and tem_legenda:
            r["etapas"] = ["tr_site_subtitles"]
            r["tempo"] = 3
        else:
            if baixar:
                r["etapas"].append("dl_audio")
                baixou(fm.tamanho_audio(info, "m4a") if info else None)
            r["etapas"] += ["tr_loading_model", "tr_transcribing"]
            fator = {"tiny": 0.3, "base": 0.5, "small": 1.0, "medium": 2.2, "large-v3": 4.0}.get(opcoes.get("modelo"), 1.0)
            r["tempo"] += dur_proc * _vel(hist, "transcricao_x") * fator
        r["tamanho"] = int(dur_proc * 40) if dur_proc else None  # ~40 bytes de texto por segundo de fala
        alvo = opcoes.get("idioma_legenda_destino")
        if alvo and alvo != "original":
            r["formato"].append(alvo)
            r["etapas"].append("tl_translating_ai" if opcoes.get("motor_traducao") == "ia" else "tl_translating")
            r["tempo"] += 3 + (dur_proc or 0) * 0.02
    elif acao in ("converter", "comprimir", "cortar", "gif", "metadados"):
        tam_origem = item.get("tamanho")
        if baixar:
            opcao = fm.opcao_padrao(fm.opcoes_video(info), 1080) if info else None
            tam_origem = (opcao or {}).get("tamanho_mp4")
            r["etapas"] += ["dl_video", "dl_audio", "dl_merging"]
            baixou(tam_origem)
        if acao == "converter":
            destino = opcoes.get("formato_destino", "mp4")
            if destino in ("mp3", "m4a", "opus", "flac", "wav"):
                kb = {"wav": 1411, "flac": 850, "mp3": 192, "m4a": 160, "opus": 128}[destino]
                r["tamanho"] = int(dur_proc * kb * 125) if dur_proc else None
                r["tempo"] += dur_proc * _vel(hist, "audio_x")
                r["reconversao"] = "yes"
            else:
                copia = destino in ("mkv", "mov") or (destino == "mp4" and fm.e_avc({"vcodec": item.get("vcodec")}))
                r["tamanho"] = tam_origem
                r["reconversao"] = "copy" if copia else "yes"
                r["tempo"] += (tam_origem or 0) / _vel(hist, "copia_bps") if copia else dur_proc * conv_x
            r["formato"] = [destino.upper()]
            r["etapas"].append("md_converting")
        elif acao == "comprimir":
            alvo = float(opcoes.get("tamanho_alvo_mb") or opcoes.get("tamanho_alvo") or 16)
            r["tamanho"] = int(alvo * 1024 * 1024 * 0.97)
            r["formato"] = ["MP4", "H.264 + AAC"]
            r["etapas"].append("md_compressing")
            r["reconversao"] = "yes"
            r["tempo"] += dur_proc * conv_x
        elif acao == "cortar":
            r["tamanho"] = int(tam_origem * fracao) if tam_origem else None
            r["etapas"].append("md_cutting")
            preciso = opcoes.get("precisao") == "preciso"
            r["reconversao"] = "yes" if preciso else "copy"
            r["tempo"] += dur_proc * conv_x if preciso else 1
        elif acao == "gif":
            larg = int(opcoes.get("largura_gif") or 480)
            fps = int(opcoes.get("fps_gif") or 15)
            r["tamanho"] = int(larg * larg * 0.5625 * fps * dur_proc * (0.12 if opcoes.get("formato_gif") == "gif" else 0.04))
            r["formato"] = [str(opcoes.get("formato_gif", "gif")).upper(), f"{larg} px", f"{fps} fps"]
            r["etapas"].append("md_gif")
            r["reconversao"] = "yes"
            r["tempo"] += dur_proc * _vel(hist, "gif_x")
        else:
            r["tamanho"] = tam_origem
            r["etapas"].append("md_metadata")
            r["reconversao"] = "copy"
            r["tempo"] += (tam_origem or 0) / _vel(hist, "copia_bps")
        r["espaco"] = int((r["tamanho"] or 0) + (tam_origem or 0) * (1 if baixar else 0)) or None
    if opcoes.get("transcrever") and acao in ("baixar_video", "baixar_audio"):
        r["extras"].append("extra_transcript")
        r["etapas"].append("tr_transcribing")
        if not (info and fm.legendas_disponiveis(info)):
            r["tempo"] += dur_proc * _vel(hist, "transcricao_x")
    if opcoes.get("metadados_editados"):
        r["extras"].append("extra_metadata")
    r["tempo"] = max(1.0, r["tempo"])
    return r


def somar(previsoes):
    """Cartão de total: quantidade, tamanho, tempo e espaço."""
    tam = [p["tamanho"] for p in previsoes]
    esp = [p["espaco"] for p in previsoes]
    return {"quantidade": len(previsoes), "tamanho": sum(t for t in tam if t) or None, "tamanho_incerto": any(t is None for t in tam),
            "tempo": sum(p["tempo"] for p in previsoes), "espaco": sum(e for e in esp if e) or None}
