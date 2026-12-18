"""Erros dos motores -> códigos estáveis. Puro: a tela traduz o código (i18n) e escolhe a ação oferecida.

    err_unsupported  link inválido ou site não suportado      voltar e colar outro
    err_private      privado, removido ou indisponível         tentar com os cookies do navegador
    err_age          restrição de idade                        tentar com os cookies do navegador
    err_login        o site pede login                         escolher o navegador para os cookies
    err_extract      o site mudou algo                         atualizar o yt-dlp e tentar de novo
    err_drm          protegido por DRM                         voltar
    err_network      sem internet ou queda no meio             tentar de novo (retoma de onde parou)
    err_ffmpeg       ffmpeg ausente                            instalar na hora
    err_deno         Deno ausente (YouTube)                    instalar na hora
    err_disk         disco cheio                               outra pasta
    err_permission   pasta sem permissão                       outra pasta
    err_whisper      faster-whisper ausente                    instalar na hora
    err_unknown      qualquer outra coisa                      tentar de novo
"""
import re

_REGRAS = [
    ("err_drm", r"\bDRM\b|drm.protected|This video is DRM protected"),
    ("err_disk", r"No space left|Errno 28|ENOSPC|disk is full|não há espaço"),
    ("err_permission", r"Permission denied|Errno 13|Access is denied|WinError 5\b|Acesso negado"),
    ("err_ffmpeg", r"ffmpeg (is )?not (found|installed)|ffprobe (is )?not found|ffmpeg_location"),
    ("err_deno", r"JavaScript runtime|js.runtime|n challenge solving failed|No supported JavaScript"),
    ("err_age", r"confirm your age|age.restricted|inappropriate for some users|age-gated"),
    ("err_login", r"login required|log in|logged.in|requires authentication|use --cookies|cookies-from-browser|"
                  r"rate.limit reached|Restricted Video|empty media response|registered users"),
    ("err_private", r"Private video|is private|has been removed|no longer available|Video unavailable|"
                    r"This video is not available|account.+terminated|does not exist|HTTP Error 404|was deleted"),
    ("err_unsupported", r"Unsupported URL|is not a valid URL|No video formats found|no suitable formats|"
                        r"There's no video in this|Requested format is not available"),
    ("err_extract", r"Unable to extract|ExtractorError|Sign in to confirm|not a bot|"
                    r"Unable to download (webpage|API|JSON)|HTTP Error 403|nsig extraction failed|player response"),
    ("err_network", r"getaddrinfo|Name or service not known|timed out|Connection (reset|refused|aborted)|"
                    r"Temporary failure in name resolution|Network is unreachable|URLError|RemoteDisconnected|"
                    r"IncompleteRead|ConnectionError|SSL|EOF occurred|WinError 10054|WinError 10060|"
                    r"Failed to resolve|No address associated"),
]
_COMPILADAS = [(c, re.compile(p, re.I)) for c, p in _REGRAS]

# Códigos que oferecem tentar com os cookies do navegador
PEDEM_COOKIES = {"err_private", "err_age", "err_login"}
# Códigos que oferecem atualizar o yt-dlp
PEDEM_ATUALIZAR = {"err_extract"}


def classificar(texto):
    """Mensagem ou traceback -> código estável."""
    texto = str(texto or "")
    for codigo, padrao in _COMPILADAS:
        if padrao.search(texto):
            return codigo
    return "err_unknown"


def resumo(texto, limite=200):
    """A primeira linha útil de um erro do yt-dlp, sem o prefixo "ERROR:" e sem o id do extrator."""
    linhas = [l.strip() for l in str(texto or "").splitlines() if l.strip()]
    linha = next((l for l in linhas if l.startswith("ERROR")), linhas[-1] if linhas else "")
    linha = re.sub(r"^ERROR:\s*", "", linha)
    linha = re.sub(r"^\[[^\]]+\]\s*[\w-]*:\s*", "", linha)
    return linha[:limite]
