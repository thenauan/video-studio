"""Dependências do VideoStudio: bibliotecas do Python e programas externos (ffmpeg, ffprobe, ffplay, Deno).

Roda antes de tudo, só com a biblioteca padrão. Na primeira vez confere tudo e grava em config.json os caminhos
achados; nas aberturas seguintes só confere se os arquivos ainda existem (milissegundos). A verificação completa
volta a rodar se algum comando falhar ou pela opção "Verificar dependências" nas configurações.

  Bibliotecas: pip no mesmo Python do app; se a pasta do sistema não aceitar, na pasta do usuário.
  Programas:   procurados em bin/ (na pasta do app), no PATH e onde o winget instala; o que faltar vai por
               winget (Windows) ou, sem ele, pelo zip oficial, extraindo só os executáveis para bin/.
"""
import importlib.util
import io
import os
import shutil
import subprocess
import sys
import tarfile
import tempfile
import time
import urllib.request
import zipfile
from pathlib import Path

NECESSARIAS = {
    "yt_dlp": "yt-dlp[default]", "rich": "rich", "questionary": "questionary", "platformdirs": "platformdirs",
    "httpx": "httpx", "PIL": "pillow", "textual_image": "textual-image", "numpy": "numpy", "mutagen": "mutagen",
}
OPCIONAIS = {"faster_whisper": "faster-whisper", "gallery_dl": "gallery-dl", "litellm": ["litellm", "keyring"]}
FERRAMENTAS = ("ffmpeg", "ffprobe", "ffplay", "deno")
OBRIGATORIAS = ("ffmpeg", "ffprobe")  # sem elas nada funciona; ffplay só na prévia; Deno só no YouTube
RAIZ = Path(__file__).resolve().parent.parent
BIN = RAIZ / "bin"
EXE = ".exe" if os.name == "nt" else ""
_SEM_JANELA = {"creationflags": 0x08000000} if os.name == "nt" else {}
WINGET_ID = {"ffmpeg": "Gyan.FFmpeg", "deno": "DenoLand.Deno"}


# ---------------------------------------------------------------------------------------------
# Bibliotecas
# ---------------------------------------------------------------------------------------------
def faltando(modulos=NECESSARIAS):
    falta = []
    for modulo, pacote in modulos.items():
        try:
            if importlib.util.find_spec(modulo) is None:
                falta.append(pacote)
        except (ImportError, ValueError):
            falta.append(pacote)
    return falta


def instalar(pacotes, silencioso=False):
    """pip install no mesmo Python do app; se a pasta do sistema não aceitar, tenta na pasta do usuário."""
    base = [sys.executable, "-m", "pip", "install", "-U", "--disable-pip-version-check"]
    saida = {"stdout": subprocess.DEVNULL, "stderr": subprocess.DEVNULL} if silencioso else {}
    if subprocess.run(base + pacotes, **saida).returncode == 0:
        importlib.invalidate_caches()
        return True
    ok = subprocess.run(base + ["--user"] + pacotes, **saida).returncode == 0
    importlib.invalidate_caches()
    return ok


def opcional(modulo, perguntar):
    """Instala uma opcional (faster-whisper, gallery-dl) quando a função que precisa dela é escolhida.
    `perguntar`: função que devolve True para instalar."""
    if importlib.util.find_spec(modulo) is not None:
        return True
    if not perguntar():
        return False
    pacote = OPCIONAIS[modulo]
    ok = instalar(pacote if isinstance(pacote, list) else [pacote])
    importlib.invalidate_caches()
    return ok and importlib.util.find_spec(modulo) is not None


# ---------------------------------------------------------------------------------------------
# Programas externos
# ---------------------------------------------------------------------------------------------
def _lugares_winget(nome):
    if os.name != "nt":
        return []
    local = Path(os.environ.get("LOCALAPPDATA") or Path.home() / "AppData" / "Local")
    lugares = [local / "Microsoft" / "WinGet" / "Links" / f"{nome}.exe"]
    pacotes = local / "Microsoft" / "WinGet" / "Packages"
    if pacotes.is_dir():
        prefixo = "DenoLand.Deno" if nome == "deno" else "Gyan.FFmpeg"
        for pasta in pacotes.glob(prefixo + "*"):
            lugares += sorted(pasta.glob(f"**/{nome}.exe"), reverse=True)
    for pf in (os.environ.get("ProgramFiles"), os.environ.get("ProgramW6432")):
        if pf:
            lugares += [Path(pf) / "WinGet" / "Links" / f"{nome}.exe"]
    return lugares


def candidatos(nome):
    """Onde procurar, em ordem: bin/ do app, PATH, lugares do winget, ~/.deno/bin."""
    lista = [BIN / f"{nome}{EXE}"]
    achado = shutil.which(nome)
    if achado:
        lista.append(Path(achado))
    lista += _lugares_winget(nome)
    if nome == "deno":
        lista.append(Path.home() / ".deno" / "bin" / f"deno{EXE}")
    if sys.platform == "darwin":
        lista += [Path("/opt/homebrew/bin") / nome, Path("/usr/local/bin") / nome]
    return lista


def responde(caminho, nome):
    """O executável responde a -version (ffmpeg) ou --version (Deno)?"""
    try:
        r = subprocess.run([str(caminho), "--version" if nome == "deno" else "-version"], capture_output=True,
                           timeout=15, **_SEM_JANELA)
        return r.returncode == 0
    except (OSError, subprocess.TimeoutExpired):
        return False


def procurar(nome, confirmar=True):
    for c in candidatos(nome):
        if c.is_file() and (not confirmar or responde(c, nome)):
            return str(c)
    return None


def rapido(config):
    """Nas aberturas seguintes: só confere se os caminhos guardados ainda existem. Devolve os caminhos ou None
    (aí a verificação completa precisa rodar)."""
    salvos = (config.get("ferramentas") or {}).get("caminhos") or {}
    if not salvos:
        return None
    for nome in FERRAMENTAS:
        if nome not in salvos:
            return None
        caminho = salvos[nome]
        if caminho is None and (nome in OBRIGATORIAS or not (config.get("ferramentas") or {}).get("recusadas")):
            return None
        if caminho and not os.path.isfile(caminho):
            return None
    return salvos


def verificar(config):
    """Verificação completa: procura e confirma cada programa. Grava no config (o chamador salva)."""
    caminhos = {nome: procurar(nome) for nome in FERRAMENTAS}
    caminhos["aria2c"] = procurar_aria2c()
    info = dict(config.get("ferramentas") or {})
    info.update({"caminhos": caminhos, "verificado": time.strftime("%Y-%m-%d %H:%M")})
    config["ferramentas"] = info
    return caminhos


def procurar_aria2c():
    achado = shutil.which("aria2c") or (str(BIN / f"aria2c{EXE}") if (BIN / f"aria2c{EXE}").is_file() else None)
    return achado


# ---------------------------------------------------------------------------------------------
# Instalar programas
# ---------------------------------------------------------------------------------------------
def _alvo_deno():
    maquina = (os.environ.get("PROCESSOR_ARCHITECTURE") or (os.uname().machine if hasattr(os, "uname") else "")).lower()
    arm = maquina in ("arm64", "aarch64")
    if os.name == "nt":
        return "x86_64-pc-windows-msvc"
    if sys.platform == "darwin":
        return "aarch64-apple-darwin" if arm else "x86_64-apple-darwin"
    return "aarch64-unknown-linux-gnu" if arm else "x86_64-unknown-linux-gnu"


def urls_oficiais(nome):
    """Pacotes oficiais de cada programa: [(url, [executáveis de dentro dele])]."""
    if nome == "deno":
        return [(f"https://github.com/denoland/deno/releases/latest/download/deno-{_alvo_deno()}.zip", ["deno"])]
    if os.name == "nt":
        return [("https://www.gyan.dev/ffmpeg/builds/ffmpeg-release-essentials.zip", ["ffmpeg", "ffprobe", "ffplay"])]
    if sys.platform == "darwin":
        return [(f"https://evermeet.cx/ffmpeg/getrelease/{p}/zip", [p]) for p in ("ffmpeg", "ffprobe", "ffplay")]
    return [("https://johnvansickle.com/ffmpeg/releases/ffmpeg-release-amd64-static.tar.xz", ["ffmpeg", "ffprobe"])]


def _baixar_conferido(url, tempo=300):
    """Baixa e confere a integridade: o arquivo precisa ter o tamanho informado pelo servidor."""
    pedido = urllib.request.Request(url, headers={"User-Agent": "videostudio"})
    with urllib.request.urlopen(pedido, timeout=30) as r:
        esperado = int(r.headers.get("Content-Length") or 0)
        dados = r.read()
    if esperado and len(dados) != esperado:
        raise OSError(f"download incompleto ({len(dados)} de {esperado} bytes)")
    return dados


def _extrair(dados, url, executaveis):
    """Extrai só os executáveis pedidos para bin/."""
    BIN.mkdir(parents=True, exist_ok=True)
    feitos = []
    if url.endswith(".zip") or "/zip" in url:
        with zipfile.ZipFile(io.BytesIO(dados)) as z:
            for membro in z.namelist():
                base = os.path.basename(membro)
                nome = base[:-4] if base.lower().endswith(".exe") else base
                if nome in executaveis and not membro.endswith("/"):
                    destino = BIN / base
                    with z.open(membro) as src, open(destino, "wb") as dst:
                        shutil.copyfileobj(src, dst)
                    feitos.append(destino)
    else:
        with tarfile.open(fileobj=io.BytesIO(dados), mode="r:*") as tar:
            for membro in tar.getmembers():
                base = os.path.basename(membro.name)
                if base in executaveis and membro.isfile():
                    destino = BIN / base
                    with tar.extractfile(membro) as src, open(destino, "wb") as dst:
                        shutil.copyfileobj(src, dst)
                    feitos.append(destino)
    for f in feitos:
        if os.name != "nt":
            f.chmod(0o755)
    return feitos


def _por_zip(nome):
    """Baixa o pacote oficial e extrai para bin/; se a conferência falhar, apaga e tenta de novo uma vez."""
    for url, executaveis in urls_oficiais(nome):
        for tentativa in range(2):
            feitos = []
            try:
                feitos = _extrair(_baixar_conferido(url), url, executaveis)
                if feitos and all(responde(f, nome if nome == "deno" else "ffmpeg") for f in feitos):
                    break
                raise OSError("executável não responde")
            except Exception:  # noqa: BLE001
                for f in feitos:
                    try:
                        f.unlink()
                    except OSError:
                        pass
                if tentativa == 1:
                    return False
    return True


def _por_winget(nome):
    if os.name != "nt" or not shutil.which("winget"):
        return False
    cmd = ["winget", "install", "-e", "--id", WINGET_ID[nome], "--scope", "user", "--silent",
           "--accept-source-agreements", "--accept-package-agreements", "--disable-interactivity"]
    try:
        r = subprocess.run(cmd, timeout=900)
    except (OSError, subprocess.TimeoutExpired):
        return False
    # 0: instalado; -1978335189 (0x8A15002B): já estava instalado
    return r.returncode in (0, -1978335189, 2316632107)


def instalar_ferramenta(nome, preferir_zip=False):
    """ffmpeg (com ffprobe e ffplay) ou deno. winget primeiro no Windows; sem ele, o zip oficial em bin/."""
    pacote = "deno" if nome == "deno" else "ffmpeg"
    if not preferir_zip and _por_winget(pacote) and procurar(nome):
        return True
    return _por_zip(pacote) and procurar(nome) is not None


def comando_sistema(nome):
    """Comando do gerenciador de pacotes do sistema (para mostrar quando a instalação automática não dá)."""
    pacote = "deno" if nome == "deno" else "ffmpeg"
    if os.name == "nt":
        return f"winget install -e --id {WINGET_ID[pacote]}"
    if sys.platform == "darwin":
        return f"brew install {pacote}"
    for gerente, cmd in (("apt", "sudo apt install"), ("dnf", "sudo dnf install"), ("pacman", "sudo pacman -S")):
        if shutil.which(gerente):
            return f"{cmd} {pacote}" if pacote == "ffmpeg" else "curl -fsSL https://deno.land/install.sh | sh"
    return f"{pacote}"


# ---------------------------------------------------------------------------------------------
# Ao abrir o app
# ---------------------------------------------------------------------------------------------
def _perguntar_sim(texto):
    if not sys.stdin.isatty():
        return True
    try:
        r = input(f"  › {texto} [S/n] ").strip().lower()
    except EOFError:
        r = ""
    return not r or r[0] not in ("n",)


def garantir_bibliotecas(perguntar=True):
    """Confere as bibliotecas antes de importar qualquer outra coisa. Devolve (ok, instalou_algo)."""
    pacotes = faltando()
    if not pacotes:
        return True, False
    from videostudio.i18n import t
    print("\n  " + t("deps_missing_libs"))
    for p in pacotes:
        print(f"    • {p}")
    if perguntar and not _perguntar_sim(t("deps_install_q")):
        print("  " + t("deps_manual", command=f"{os.path.basename(sys.executable)} -m pip install -r requirements.txt"))
        return False, False
    print("  " + t("deps_installing"))
    ok = instalar(pacotes)
    if ok and not faltando():
        print("  ✓ " + t("deps_installed"))
        return True, True
    print("  ✗ " + t("deps_manual", command=f"{sys.executable} -m pip install " + " ".join(pacotes)))
    return False, ok
