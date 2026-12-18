"""Catálogo de ações e tags: o mesmo que a interface mostra.

A primeira tag de um item é a ação (baixar vídeo, transcrever, comprimir...); as seguintes são as perguntas dela.
Rótulos que começam com "@" são chaves de tradução (a tela traduz); os outros aparecem como estão (MP4, 320 kbps).
"""

# entrada: "link" (qualquer um dos mil sites do yt-dlp) e/ou "arquivo" (do computador)
ACOES = {
    "baixar_video": {"icone": "🎬", "simples": "►", "entrada": ("link",),
                     "tags": ["qualidade", "formato_video", "legendas", "trecho", "transcrever", "extras"]},
    "baixar_audio": {"icone": "🎧", "simples": "♫", "entrada": ("link",),
                     "tags": ["formato_audio", "qualidade_audio", "trecho", "transcrever", "extras_audio"]},
    "baixar_imagens": {"icone": "🖼️", "simples": "▣", "entrada": ("link",), "tags": ["tipo_imagem", "formato_imagem"]},
    "baixar_legendas": {"icone": "💬", "simples": "≡", "entrada": ("link",), "tags": ["idioma_legenda", "formato_legenda"]},
    # Legendas pela IA (faster-whisper com o tempo de cada palavra), no idioma da fala ou traduzidas
    "gerar_legendas": {"icone": "🔤", "simples": "¶", "entrada": ("arquivo", "link"),
                       "tags": ["idioma_fala", "idioma_legenda_destino", "estilo_legenda", "destino_legenda", "modelo"]},
    # Traduz arquivos de legenda (SRT, VTT, LRC), as legendas de um link ou a fala de um vídeo
    "traduzir_legendas": {"icone": "🌐", "simples": "⇆", "entrada": ("arquivo", "link"), "legendas": True,
                          "tags": ["idioma_traducao"]},
    "transcrever": {"icone": "📝", "simples": "≡", "entrada": ("link", "arquivo"),
                    "tags": ["idioma_fala", "idioma_legenda_destino", "modelo", "formato_texto"]},
    "converter": {"icone": "🔄", "simples": "⇄", "entrada": ("arquivo", "link"), "tags": ["formato_destino"]},
    # Áudio + capa parada = vídeo para o YouTube (música, podcast)
    "audio_para_video": {"icone": "📺", "simples": "▭", "entrada": ("arquivo", "link"), "tags": ["capa_video"]},
    "extrair_audio": {"icone": "🎵", "simples": "♪", "entrada": ("arquivo", "link"), "tags": ["formato_audio", "qualidade_audio"]},
    "cortar": {"icone": "✂️", "simples": "✁", "entrada": ("arquivo", "link"), "tags": ["intervalo", "precisao"]},
    "metadados": {"icone": "✏️", "simples": "✎", "entrada": ("arquivo",), "tags": []},
    "comprimir": {"icone": "📉", "simples": "▼", "entrada": ("arquivo", "link"), "tags": ["tamanho_alvo"]},
    "gif": {"icone": "🎞️", "simples": "◘", "entrada": ("arquivo", "link"), "tags": ["intervalo", "formato_gif", "largura_gif", "fps_gif"]},
}

ORDEM = list(ACOES)

# Cada tag: tipo ("menu", "marcar" para caixas de marcação, "sim_nao", "dinamica" para as montadas a partir da
# análise), as opções [(valor, rótulo)] e o padrão (Enter)
TAGS = {
    "qualidade": {"tipo": "dinamica"},
    "formato_video": {"tipo": "menu", "padrao": "mp4", "opcoes": [("mp4", "MP4"), ("mkv", "MKV"), ("webm", "WEBM")]},
    "formato_audio": {"tipo": "menu", "padrao": "mp3",
                      "opcoes": [("mp3", "MP3"), ("m4a", "M4A"), ("opus", "OPUS"), ("flac", "FLAC"), ("wav", "WAV")]},
    "qualidade_audio": {"tipo": "menu", "padrao": "0",
                        "opcoes": [("0", "@q_audio_best"), ("320", "320 kbps"), ("192", "192 kbps"), ("128", "128 kbps")]},
    "legendas": {"tipo": "menu", "padrao": "nenhuma",
                 "opcoes": [("nenhuma", "@subs_none"), ("separadas", "@subs_separate"), ("embutidas", "@subs_embedded")]},
    "trecho": {"tipo": "menu", "padrao": "inteiro", "opcoes": [("inteiro", "@range_whole"), ("escolher", "@range_choose")]},
    "intervalo": {"tipo": "intervalo"},
    "transcrever": {"tipo": "sim_nao", "padrao": False},
    "extras": {"tipo": "marcar", "padrao": [],
               "opcoes": [("capitulos", "@extra_chapters"), ("patrocinios", "@extra_sponsors")]},
    "extras_audio": {"tipo": "marcar", "padrao": [],
                     "opcoes": [("letra", "@extra_lyrics"), ("capitulos", "@extra_chapters"), ("patrocinios", "@extra_sponsors")]},
    "estilo_legenda": {"tipo": "menu", "padrao": "frases",
                       "opcoes": [("frases", "@sub_style_phrases"), ("palavras", "@sub_style_words")]},
    "destino_legenda": {"tipo": "dinamica"},
    "idioma_legenda_destino": {"tipo": "dinamica"},
    "idioma_traducao": {"tipo": "dinamica"},
    "tipo_imagem": {"tipo": "menu", "padrao": "miniatura",
                    "opcoes": [("miniatura", "@img_thumbnail"), ("fotos", "@img_post_photos")]},
    "formato_imagem": {"tipo": "menu", "padrao": "jpg", "opcoes": [("jpg", "JPG"), ("png", "PNG"), ("original", "@img_original")]},
    "idioma_legenda": {"tipo": "dinamica"},
    "formato_legenda": {"tipo": "menu", "padrao": "srt", "opcoes": [("srt", "SRT"), ("vtt", "VTT"), ("txt", "TXT")]},
    "idioma_fala": {"tipo": "menu", "padrao": "auto",
                    "opcoes": [("auto", "@lang_auto"), ("pt", "Português"), ("en", "English"), ("es", "Español"),
                               ("fr", "Français"), ("it", "Italiano"), ("de", "Deutsch"), ("ru", "Русский"),
                               ("ja", "日本語"), ("zh", "中文"), ("ar", "العربية"), ("hi", "हिन्दी"), ("tr", "Türkçe")]},
    "modelo": {"tipo": "menu", "padrao": "small",
               "opcoes": [("tiny", "@model_tiny"), ("base", "@model_base"), ("small", "@model_small"),
                          ("medium", "@model_medium"), ("large-v3", "@model_large")]},
    "formato_texto": {"tipo": "marcar", "padrao": ["txt", "srt"], "opcoes": [("txt", "TXT"), ("srt", "SRT"), ("vtt", "VTT")]},
    "formato_destino": {"tipo": "menu", "padrao": "mp4",
                        "opcoes": [("mp4", "MP4"), ("mkv", "MKV"), ("webm", "WEBM"), ("mov", "MOV"), ("mp3", "MP3"),
                                   ("m4a", "M4A"), ("opus", "OPUS"), ("flac", "FLAC"), ("wav", "WAV")]},
    "precisao": {"tipo": "menu", "padrao": "rapido", "opcoes": [("rapido", "@cut_fast"), ("preciso", "@cut_precise")]},
    "tamanho_alvo": {"tipo": "menu", "padrao": "16",
                     "opcoes": [("8", "8 MB"), ("10", "@size_discord"), ("16", "@size_whatsapp"), ("25", "25 MB"),
                                ("50", "50 MB"), ("outro", "@size_other")]},
    "capa_video": {"tipo": "menu", "padrao": "arquivo", "opcoes": [("arquivo", "@av_cover_file"), ("generica", "@av_cover_generic")]},
    "formato_gif": {"tipo": "menu", "padrao": "gif", "opcoes": [("gif", "GIF"), ("webp", "WEBP")]},
    "largura_gif": {"tipo": "menu", "padrao": "480", "opcoes": [("320", "320 px"), ("480", "480 px"), ("640", "640 px"), ("800", "800 px")]},
    "fps_gif": {"tipo": "menu", "padrao": "15", "opcoes": [("10", "10 fps"), ("15", "15 fps"), ("20", "20 fps"), ("25", "25 fps")]},
}

FORMATOS_SO_AUDIO = ("mp3", "m4a", "opus", "flac", "wav")
EXT_VIDEO = (".mp4", ".mkv", ".webm", ".mov", ".avi", ".m4v", ".flv", ".wmv", ".ts", ".3gp", ".mpg", ".mpeg")
EXT_AUDIO = (".mp3", ".m4a", ".opus", ".ogg", ".flac", ".wav", ".aac", ".wma", ".m4b", ".mka", ".aiff", ".alac")
EXT_IMAGEM = (".jpg", ".jpeg", ".png", ".webp", ".gif", ".bmp")
EXT_TEXTO = (".txt", ".srt", ".vtt", ".lrc")
EXT_LEGENDA = (".srt", ".vtt", ".lrc")


def padroes(acao):
    """{tag: valor padrão} da ação (as tags dinâmicas ficam de fora)."""
    return {tag: TAGS[tag]["padrao"] for tag in ACOES[acao]["tags"] if "padrao" in TAGS[tag]}


def aceita(acao, tipo_entrada):
    return tipo_entrada in ACOES[acao]["entrada"]


def tipo_do_arquivo(caminho):
    """"video", "audio", "imagem", "texto" ou "outro" pela extensão (a aba da biblioteca)."""
    ext = "." + str(caminho).rsplit(".", 1)[-1].lower() if "." in str(caminho) else ""
    if ext in EXT_VIDEO:
        return "video"
    if ext in EXT_AUDIO:
        return "audio"
    if ext in EXT_IMAGEM:
        return "imagem"
    if ext in EXT_TEXTO:
        return "texto"
    return "outro"
