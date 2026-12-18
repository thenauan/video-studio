"""Sistema: abrir arquivos e pastas (explorer, open, xdg-open), espaço livre, nomes de arquivo válidos e o log.

O log técnico vai para logs/videostudio.log (rotação em 1 MB, 3 arquivos); na tela só aparece a mensagem curta.
Com --debug, registra também os tempos de abertura, de análise e de download de cada item.
"""
import logging
import logging.handlers
import os
import re
import shutil
import subprocess
import sys
import time
from pathlib import Path

log = logging.getLogger("videostudio")
_INICIO = time.perf_counter()


def configurar_log(pasta_logs, debug=False):
    try:
        Path(pasta_logs).mkdir(parents=True, exist_ok=True)
        h = logging.handlers.RotatingFileHandler(Path(pasta_logs) / "videostudio.log", maxBytes=1024 * 1024, backupCount=3,
                                                 encoding="utf-8", delay=True)
        h.setFormatter(logging.Formatter("%(asctime)s %(levelname)s %(name)s: %(message)s"))
        raiz = logging.getLogger("videostudio")
        raiz.handlers[:] = [h]
        raiz.setLevel(logging.DEBUG if debug else logging.INFO)
        raiz.propagate = False
    except OSError:
        pass


def medir(evento, **dados):
    """Tempos para comparar versões (só com --debug, que liga o nível DEBUG)."""
    if log.isEnabledFor(logging.DEBUG):
        extra = " ".join(f"{k}={v}" for k, v in dados.items())
        log.debug("tempo %s %.3fs %s", evento, time.perf_counter() - _INICIO, extra)


def abrir(caminho):
    """Abre um arquivo ou pasta no programa padrão do sistema."""
    try:
        if os.name == "nt":
            os.startfile(str(caminho))
        elif sys.platform == "darwin":
            subprocess.Popen(["open", str(caminho)])
        else:
            subprocess.Popen(["xdg-open", str(caminho)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        return True
    except Exception as e:  # noqa: BLE001
        log.warning("não abriu %s: %s", caminho, e)
        return False


def mostrar_na_pasta(caminho):
    """Abre a pasta com o arquivo selecionado (quando o sistema deixa)."""
    caminho = Path(caminho)
    try:
        if os.name == "nt":
            subprocess.Popen(["explorer", "/select,", str(caminho)])
        elif sys.platform == "darwin":
            subprocess.Popen(["open", "-R", str(caminho)])
        else:
            return abrir(caminho.parent)
        return True
    except Exception:  # noqa: BLE001
        return abrir(caminho.parent)


def espaco_livre(pasta):
    p = Path(pasta)
    while not p.exists() and p.parent != p:
        p = p.parent
    try:
        return shutil.disk_usage(p).free
    except OSError:
        return None


def janela_de_pasta(inicial, titulo):
    """O seletor de pastas do sistema (tkinter, como no BookStudio). Devolve a pasta escolhida, "" se a janela
    foi fechada sem escolher, ou None se não há como abrir janela (sem tkinter, sem tela)."""
    try:
        import tkinter
        from tkinter import filedialog
        raiz = tkinter.Tk()
    except Exception:  # noqa: BLE001 - sem tkinter ou sem tela (SSH, servidor)
        return None
    try:
        raiz.withdraw()
        raiz.attributes("-topmost", True)
        Path(inicial).mkdir(parents=True, exist_ok=True)
        return filedialog.askdirectory(parent=raiz, title=titulo, initialdir=str(inicial), mustexist=False) or ""
    except Exception:  # noqa: BLE001
        return None
    finally:
        try:
            raiz.destroy()
        except Exception:  # noqa: BLE001
            pass


def pasta_gravavel(pasta):
    try:
        Path(pasta).mkdir(parents=True, exist_ok=True)
        teste = Path(pasta) / f".videostudio_{os.getpid()}"
        teste.write_bytes(b"")
        teste.unlink()
        return True
    except OSError:
        return False


_PROIBIDOS = re.compile(r'[<>:"/\\|?*\x00-\x1f]')
_RESERVADOS = {"CON", "PRN", "AUX", "NUL", *(f"COM{i}" for i in range(1, 10)), *(f"LPT{i}" for i in range(1, 10))}


def nome_seguro(nome, limite=150):
    """Nome de arquivo válido no Windows, macOS e Linux, corrigido sem perguntar."""
    nome = _PROIBIDOS.sub(lambda m: {"/": "-", "\\": "-", ":": " -", "|": "-", '"': "'", "?": "", "*": "",
                                     "<": "(", ">": ")"}.get(m.group(), ""), str(nome))
    nome = re.sub(r"\s+", " ", nome).strip().rstrip(". ")
    if nome.split(".")[0].upper() in _RESERVADOS:
        nome = "_" + nome
    if len(nome) > limite:
        nome = nome[:limite].rstrip(". ")
    return nome or "media"


def nome_livre(pasta, nome, extensao, reservados=()):
    """'nome (2)', 'nome (3)'... o primeiro que não existe na pasta nem está em `reservados` (nomes em minúsculas
    já dados a outros itens da mesma fila)."""
    n = 2
    candidato = nome
    while (Path(pasta) / f"{candidato}.{extensao}").exists() or f"{candidato}.{extensao}".lower() in reservados:
        candidato = f"{nome} ({n})"
        n += 1
    return candidato
