"""
Atualizações. O yt-dlp é a peça que mais precisa ficar em dia (os sites mudam com frequência); o app também.

yt-dlp: na abertura, uma thread compara a versão instalada com a do PyPI (no máximo uma vez a cada 24 horas) e,
se houver nova, roda pip install -U "yt-dlp[default]" num subprocesso. Recarregar o yt-dlp com o processo aberto
não é confiável: a versão nova passa a valer quando o app volta à tela inicial, reiniciando-se com os.execv.
Num erro de extração, a tela de erro oferece atualizar na hora (sem esperar as 24 horas).

O próprio app: ao abrir, consulta a última release no GitHub (em segundo plano, sem atrasar o app;
sem internet, não mostra nada), mostra o que há de novo e atualiza pelo próprio terminal, do jeito certo
para cada instalação:
    pipx            pipx upgrade videostudio-terminal
    pip             python -m pip install -U git+https://github.com/...
    clone do git    git pull --ff-only
    .zip / .tar.gz  baixa o pacote da release e copia os arquivos por cima desta pasta
Depois de atualizar, o app reinicia sozinho (os.execv) e mostra a tela de novidades.
Desligar: --no-update-check ou VIDEOSTUDIO_NO_UPDATE_CHECK=1. Toda chamada de rede tem tempo limite de 5 s e,
se falhar, é ignorada em silêncio e tentada na próxima abertura.
"""
import io
import json
import os
import re
import shutil
import subprocess
import sys
import tarfile
import tempfile
import threading
import time
import urllib.request
import zipfile

REPO = "thenauan/VideoStudio-Terminal-Version"
PAGINA = f"https://github.com/{REPO}/releases/latest"
API = f"https://api.github.com/repos/{REPO}/releases/latest"
PACOTE = "videostudio-terminal"
GIT_URL = f"git+https://github.com/{REPO}.git"
# A raiz do app (a pasta com o .git ou o VideoStudio Terminal Version.bat), um nível acima do pacote
BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def _versao(texto):
    """'v1.4.0' -> (1, 4, 0)."""
    return tuple(int(n) for n in re.findall(r"\d+", str(texto))[:3]) or (0,)


def _baixar(url, tempo=5):
    pedido = urllib.request.Request(url, headers={"User-Agent": PACOTE, "Accept": "application/vnd.github+json"})
    with urllib.request.urlopen(pedido, timeout=tempo) as r:
        return r.read()


class Verificacao:
    """Consulta a última release numa thread; `resultado(espera)` devolve a release se for mais nova."""

    def __init__(self, versao_atual):
        self.versao_atual = versao_atual
        self._release = None
        self._thread = threading.Thread(target=self._consultar, daemon=True)
        self._thread.start()

    def _consultar(self):
        try:
            self._release = json.loads(_baixar(API))
        except Exception:
            self._release = None

    def resultado(self, espera=2.5):
        self._thread.join(espera)
        r = self._release
        if not r or r.get("draft") or r.get("prerelease"):
            return None
        return r if _versao(r.get("tag_name")) > _versao(self.versao_atual) else None


def desligada(args_desligado):
    return bool(args_desligado) or os.environ.get("VIDEOSTUDIO_NO_UPDATE_CHECK") not in (None, "", "0")


# ---------------------------------------------------------------------------------------------
# O que há de novo
# ---------------------------------------------------------------------------------------------
def novidades(release, limite=8):
    """Itens da seção de novidades das notas da release ("What's new"; senão, a primeira lista), sem Markdown."""
    secoes = [("", [])]  # (título, itens)
    for linha in (release.get("body") or "").splitlines():
        if linha.startswith("#"):
            secoes.append((linha, []))
            continue
        m = re.match(r"\s*[-*]\s+(.*)", linha)
        if m:
            texto = re.sub(r"\*\*|`|\[([^\]]+)\]\([^)]+\)", lambda x: x.group(1) or "", m.group(1)).strip()
            if texto:
                secoes[-1][1].append(texto)
    com_itens = [s for s in secoes if s[1]]
    escolhida = next((s for s in com_itens if re.search(r"new|novo|novidade", s[0], re.I)), com_itens[0] if com_itens else ("", []))
    return escolhida[1][:limite]


def _traduzir_texto(texto, alvo):
    """Pelo endpoint público do Google Tradutor (o mesmo que o motor usa); se ele recusar, as notas ficam em inglês."""
    try:
        import urllib.parse
        corpo = urllib.parse.urlencode({"q": texto}).encode("utf-8")
        url = "https://translate.googleapis.com/translate_a/single?" + urllib.parse.urlencode(
            {"client": "gtx", "sl": "en", "tl": alvo, "dt": "t", "ie": "UTF-8", "oe": "UTF-8"})
        pedido = urllib.request.Request(url, data=corpo, headers={
            "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8", "User-Agent": "Mozilla/5.0"})
        with urllib.request.urlopen(pedido, timeout=6) as r:
            dados = json.loads(r.read().decode("utf-8"))
        traduzido = "".join(seg[0] for seg in (dados[0] or []) if seg and seg[0])
        if traduzido.strip():
            return traduzido
    except Exception:
        pass
    return None


def traduzir(itens, idioma):
    """As notas são escritas em inglês: traduz para o idioma da interface quando dá (sem internet, ficam em inglês)."""
    if idioma == "en" or not itens:
        return itens
    try:
        traduzido = _traduzir_texto("\n".join(itens), {"zh": "zh-CN"}.get(idioma, idioma))
        linhas = [l.strip() for l in (traduzido or "").split("\n") if l.strip()]
        return linhas if len(linhas) == len(itens) else itens
    except Exception:
        return itens


# ---------------------------------------------------------------------------------------------
# Como atualizar
# ---------------------------------------------------------------------------------------------
def tipo_de_instalacao():
    if os.path.isdir(os.path.join(BASE, ".git")) and shutil.which("git"):
        return "git"
    if "site-packages" in BASE or "dist-packages" in BASE:
        prefixo = os.path.normcase(sys.prefix)
        return "pipx" if "pipx" in prefixo and shutil.which("pipx") else "pip"
    return "pacote"


def comando(tipo):
    """O comando que atualiza (para mostrar e para rodar); no tipo "pacote", None (é feito aqui mesmo)."""
    if tipo == "pipx":
        return ["pipx", "upgrade", PACOTE]
    if tipo == "pip":
        return [sys.executable, "-m", "pip", "install", "-U", GIT_URL]
    if tipo == "git":
        return ["git", "-C", BASE, "pull", "--ff-only"]
    return None


def comando_texto(tipo):
    cmd = comando(tipo)
    if not cmd:
        return PAGINA
    if tipo == "pip":
        cmd = ["python" if os.name == "nt" else "python3"] + cmd[1:]
    if tipo == "git":
        cmd = ["git", "pull"]
    return " ".join(cmd)


def atualizar(release, tipo):
    """Atualiza. Devolve "ok", "janela" (Windows: continua numa janela nova depois que o app fechar) ou "erro"."""
    cmd = comando(tipo)
    if tipo in ("pip", "pipx") and os.name == "nt":
        # No Windows, o executável do app está em uso enquanto ele roda: o pip/pipx não conseguiria trocá-lo.
        # A atualização roda numa janela nova, depois de 3 s (tempo de este app fechar).
        linha = "timeout /t 3 /nobreak >nul & " + subprocess.list2cmdline(cmd) + " & pause"
        subprocess.Popen(["cmd", "/c", linha], creationflags=subprocess.CREATE_NEW_CONSOLE)
        return "janela"
    if cmd:
        try:
            return "ok" if subprocess.run(cmd).returncode == 0 else "erro"
        except OSError:
            return "erro"
    return _atualizar_pacote(release)


def _atualizar_pacote(release):
    """Instalação pelo .zip/.tar.gz: baixa o pacote da release e copia os arquivos por cima desta pasta.
    Arquivos que só existem aqui ficam (bin/, .venv); escolhas e biblioteca não ficam nesta pasta."""
    sufixo = "-windows.zip" if os.name == "nt" else "-macos-linux.tar.gz"
    asset = next((a for a in release.get("assets") or [] if a.get("name", "").endswith(sufixo)), None)
    if not asset:
        return "erro"
    try:
        dados = _baixar(asset["browser_download_url"], tempo=60)
        with tempfile.TemporaryDirectory() as tmp:
            if sufixo.endswith(".zip"):
                with zipfile.ZipFile(io.BytesIO(dados)) as z:
                    z.extractall(tmp)
            else:
                with tarfile.open(fileobj=io.BytesIO(dados), mode="r:gz") as t:
                    t.extractall(tmp, filter="data") if hasattr(tarfile, "data_filter") else t.extractall(tmp)
            # A pasta de dentro do pacote é a que tem o app (videostudio/app.py)
            raiz = next((os.path.join(tmp, n) for n in os.listdir(tmp)
                         if os.path.isfile(os.path.join(tmp, n, "videostudio", "app.py"))), None)
            if raiz is None:
                return "erro"
            for pasta, subpastas, arquivos in os.walk(raiz):
                subpastas[:] = [d for d in subpastas if d not in (".venv", "bin", "__pycache__")]
                destino = os.path.join(BASE, os.path.relpath(pasta, raiz))
                os.makedirs(destino, exist_ok=True)
                for nome in arquivos:
                    shutil.copy2(os.path.join(pasta, nome), os.path.join(destino, nome))
        return "ok"
    except Exception:
        return "erro"


# ---------------------------------------------------------------------------------------------
# yt-dlp
# ---------------------------------------------------------------------------------------------
PYPI_YTDLP = "https://pypi.org/pypi/yt-dlp/json"
INTERVALO_YTDLP = 24 * 3600


def versao_ytdlp():
    try:
        from importlib.metadata import version
        return version("yt-dlp")
    except Exception:  # noqa: BLE001
        return ""


def _ytdlp_mais_novo():
    """Versão do yt-dlp no PyPI, se for mais nova que a instalada (None se não for, ou sem internet)."""
    try:
        nova = json.loads(_baixar(PYPI_YTDLP))["info"]["version"]
    except Exception:  # noqa: BLE001
        return None
    return nova if _versao(nova) > _versao(versao_ytdlp()) else None


def instalar_ytdlp():
    """pip install -U "yt-dlp[default]" num subprocesso. Devolve True se deu certo."""
    cmd = [sys.executable, "-m", "pip", "install", "-U", "--disable-pip-version-check", "yt-dlp[default]"]
    try:
        r = subprocess.run(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=300)
        if r.returncode != 0:
            r = subprocess.run(cmd + ["--user"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=300)
        return r.returncode == 0
    except (OSError, subprocess.TimeoutExpired):
        return False


class AtualizacaoYtdlp:
    """Em segundo plano: confere o PyPI (uma vez a cada 24 h) e instala a versão nova. `nova` fica com a versão
    instalada quando deu certo; `verificado` diz se a consulta chegou ao PyPI (para gravar a hora)."""

    def __init__(self, ultima_verificacao, forcar=False):
        self.nova = None
        self.verificado = False
        precisa = forcar or time.time() - float(ultima_verificacao or 0) >= INTERVALO_YTDLP
        self._thread = threading.Thread(target=self._rodar, daemon=True) if precisa else None
        if self._thread:
            self._thread.start()

    def _rodar(self):
        try:
            nova = _ytdlp_mais_novo()
            self.verificado = True
            if nova and instalar_ytdlp():
                self.nova = nova
        except Exception:  # noqa: BLE001 - em silêncio: tenta de novo na próxima abertura
            pass

    def terminou(self):
        return self._thread is None or not self._thread.is_alive()


def atualizar_ytdlp_agora():
    """Erro de extração: atualiza já, ignorando o intervalo. Devolve a versão nova, "" se já era a mais
    recente, ou None se não deu (sem internet)."""
    nova = _ytdlp_mais_novo()
    if nova is None:
        try:
            json.loads(_baixar(PYPI_YTDLP))
            return ""
        except Exception:  # noqa: BLE001
            return None
    return nova if instalar_ytdlp() else None


def reiniciar(argumentos):
    """Abre o app de novo no mesmo processo (a versão nova do yt-dlp ou do app passa a valer)."""
    sys.stdout.flush()
    cmd = [sys.executable, "-m", "videostudio", *argumentos]
    if os.name == "nt":
        # No Windows o execv abre outro processo e encerra este: o .bat (ou o shell) voltaria a ler o teclado
        # junto com o app novo. Aqui o app novo roda como filho e este só espera e devolve o código de saída.
        import signal
        signal.signal(signal.SIGINT, signal.SIG_IGN)  # o Ctrl+C é do app novo
        sys.exit(subprocess.call(cmd))
    os.execv(sys.executable, cmd)
