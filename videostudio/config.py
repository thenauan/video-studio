"""Pastas do usuário (platformdirs) e config.json: últimas escolhas, sugeridas como padrão na próxima vez.

    configuração   config.json, trabalhos.json, logs/        (Windows: %APPDATA%\\VideoStudio)
    dados          biblioteca.json, registro de downloads      (Windows: %LOCALAPPDATA%\\VideoStudio)
    cache          miniaturas, cache do yt-dlp, modelos de transcrição

Só biblioteca padrão quando o platformdirs ainda não está instalado (o app confere as dependências usando
este arquivo, antes de instalá-las).
"""
import json
import os
import sys
import threading
from pathlib import Path

APP = "VideoStudio"
_trava = threading.Lock()


def _pastas():
    try:
        import platformdirs
        return (Path(platformdirs.user_config_dir(APP, appauthor=False, roaming=True)),
                Path(platformdirs.user_data_dir(APP, appauthor=False)),
                Path(platformdirs.user_cache_dir(APP, appauthor=False)),
                Path(platformdirs.user_downloads_dir()))
    except ImportError:
        casa = Path.home()
        if os.name == "nt":
            roaming = Path(os.environ.get("APPDATA") or casa)
            local = Path(os.environ.get("LOCALAPPDATA") or casa)
            return roaming / APP, local / APP, local / APP / "Cache", casa / "Downloads"
        if sys.platform == "darwin":
            sup = casa / "Library" / "Application Support" / APP
            return sup, sup, casa / "Library" / "Caches" / APP, casa / "Downloads"
        cfg = Path(os.environ.get("XDG_CONFIG_HOME") or casa / ".config") / "videostudio"
        dados = Path(os.environ.get("XDG_DATA_HOME") or casa / ".local" / "share") / "videostudio"
        cache = Path(os.environ.get("XDG_CACHE_HOME") or casa / ".cache") / "videostudio"
        return cfg, dados, cache, casa / "Downloads"


_CONFIG, _DADOS, _CACHE, _DOWNLOADS = _pastas()
if os.environ.get("VIDEOSTUDIO_HOME"):  # testes e instalações portáteis: tudo numa pasta só
    _CONFIG = _DADOS = Path(os.environ["VIDEOSTUDIO_HOME"])
    _CACHE = _CONFIG / "cache"


def pasta_config():
    return _CONFIG


def pasta_dados():
    return _DADOS


def pasta_cache():
    return _CACHE


def pasta_logs():
    return _CONFIG / "logs"


def caminho_config():
    return str(_CONFIG / "config.json")


def pasta_padrao():
    """Downloads\\VideoStudio."""
    return str(_DOWNLOADS / APP)


def ler_config():
    try:
        with open(caminho_config(), encoding="utf-8") as f:
            dados = json.load(f)
        return dados if isinstance(dados, dict) else {}
    except (OSError, ValueError):
        return {}


def salvar_config(config):
    """Grava num arquivo temporário e troca (nunca fica um config.json pela metade)."""
    with _trava:
        try:
            _CONFIG.mkdir(parents=True, exist_ok=True)
            tmp = caminho_config() + ".tmp"
            with open(tmp, "w", encoding="utf-8") as f:
                json.dump(config, f, ensure_ascii=False, indent=1)
            os.replace(tmp, caminho_config())
        except OSError:
            pass  # sem onde guardar: só não sugere as escolhas na próxima vez
