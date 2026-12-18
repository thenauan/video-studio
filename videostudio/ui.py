"""
Visual do VideoStudio no terminal: cores, ícones, painéis, menus e barras de progresso (copiado do BookStudio).

Tudo o que aparece na tela passa por aqui, para manter um padrão só. Os painéis e menus usam o Rich e o
questionary (menus com as setas); a cor de destaque é o vermelho do YouTube (#FF0033). Sem terminal interativo
(scripts, --yes, testes), os menus viram listas numeradas e as perguntas, texto simples; NO_COLOR desliga as cores.

  Cores (papéis)                              Ícones
  destaque  vermelho    etapas, bordas, menus  ✨ etapa  👉 pergunta  • item
  texto     branco      valores                💡 info   ✅ sucesso   ⚠️ aviso  ❌ erro  (símbolos simples sem emoji)
  suave     cinza       rótulos, dados secundários
  sucesso   verde       aviso  amarelo         erro  vermelho
"""
import os
import re
import shutil
import sys
import threading
import time
import unicodedata

from videostudio.i18n import palavras, t

COR = "#FF0033"  # vermelho do YouTube (lê bem em fundo escuro e claro)

# ---------------------------------------------------------------------------------------------
# Terminal
# ---------------------------------------------------------------------------------------------
if os.name == "nt":
    os.system("")  # liga as cores ANSI no console do Windows
try:  # acentos e símbolos mesmo em terminais com locale antigo
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    sys.stdin.reconfigure(encoding="utf-8", errors="replace")
except Exception:
    pass

CORES = sys.stdout.isatty() and os.environ.get("NO_COLOR") is None and os.environ.get("TERM") != "dumb"

def _terminal_com_emoji():
    """Emojis só onde o terminal os desenha bem (Terminal do Windows, macOS, Linux gráfico); no console antigo do
    Windows e no console de texto do Linux (TERM=linux), símbolos simples. VIDEOSTUDIO_EMOJI=1 ou 0 força."""
    forcado = os.environ.get("VIDEOSTUDIO_EMOJI")
    if forcado in ("0", "1"):
        return forcado == "1"
    if os.name != "nt":
        return os.environ.get("TERM") != "linux"
    if os.environ.get("WT_SESSION") or os.environ.get("TERM_PROGRAM"):
        return True
    # Aberto com dois cliques no Windows 11: a janela é o Terminal do Windows, mas sem a variável WT_SESSION.
    # Só não é quando a pessoa escolheu o console antigo como terminal padrão.
    if sys.getwindowsversion().build < 22621:
        return False
    try:
        import winreg
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, r"Console\%%Startup") as chave:
            padrao = str(winreg.QueryValueEx(chave, "DelegationTerminal")[0]).upper()
    except OSError:
        return True
    return padrao != "{B23D10C0-E52E-411E-9D5B-C09FDF709C7D}"


EMOJI = _terminal_com_emoji()


def _c(codigo):
    return (lambda t: f"\033[{codigo}m{t}\033[0m") if CORES else (lambda t: str(t))


destaque = _c("38;2;255;0;51")         # vermelho do YouTube (COR)
destaque_forte = _c("1;38;2;255;0;51")
texto = _c("97")          # branco
suave = _c("90")          # cinza
sucesso = _c("92")        # verde
aviso = _c("93")          # amarelo
erro = _c("91")           # vermelho
negrito = _c("1")


def _ic(emoji, simples):
    return emoji if EMOJI else simples


ICONE = {
    "etapa": _ic("✨", "◆"), "pergunta": _ic("👉", "›"), "item": "•", "info": _ic("💡", "●"), "ok": _ic("✅", "✓"),
    "erro": _ic("❌", "✗"), "aviso": _ic("⚠️", "▲"), "play": _ic("🍿", "►"),
    "app": _ic("🎬", "►"), "links": _ic("🔗", "»"), "encontrado": _ic("🎬", "►"), "opcoes": _ic("⚙️", "≡"),
    "pasta": _ic("💾", "▣"), "previsao": _ic("📋", "≡"), "biblioteca": _ic("📚", "■"), "idioma": _ic("🗣️", "◎"),
    "baixando": _ic("⬇️", "↓"), "metadados": _ic("✏️", "✎"), "midia": _ic("🎞️", "◘"), "audio": _ic("🎧", "♫"),
    "imagem": _ic("🖼️", "▣"), "texto": _ic("📝", "≡"),
}


def icone_acao(acao):
    from videostudio.motor.acoes import ACOES
    a = ACOES[acao]
    return a["icone"] if EMOJI else a["simples"]

# Emoji de cada opção dos menus, pelo valor dela (as que já vêm com emoji no rótulo ficam como estão)
EMOJI_OPCAO = {
    "voltar": "🔙", "back": "🔙", "pasta": "📁", "modelo": "🧠", "depois": "⏰", "later": "⏰", "descartar": "🗑️",
    "discard": "🗑️", "pause": "⏸️", "cancel": "🛑", "type": "📝", "flac": "💎", "wav": "🌊", "opus": "📻",
    "m4b": "📚", "txt": "📄", "epub": "📗", "tiny": "🐇", "base": "🚲", "small": "🚗", "medium": "🚄", "abrir": "📂",
    "words": "🔠", "auto": "🪄", "continue": "🚀", "large-v3": "🧠", "simultaneos": "🚦", "fragmentos": "🧩",
    "miniatura": "🌄", "registro": "📒", "cookies": "🍪", "aria2c": "🚀", "deps": "🩺", "ferramentas": "🧰",
    "ytdlp": "🔄", "_aba": "🔎", "_ordem": "🔃", "_voltar": "🔙", "mostrar": "📁", "meta": "📝", "processar": "🪄",
    "excluir": "🗑️", "lista": "📋", "arquivo": "📄", "todos": "🌟", "escolher": "👆", "video": "🎬", "audio": "🎧",
    "imagem": "🌄", "texto": "📝", "recentes": "🆕", "nome": "🔤", "tamanho": "📦", "seguir": "🚀", "usar": "✅",
    "janela": "📂", "outra": "📝", "renomear": "🔢", "substituir": "🔁", "pular": "⏩", "comecar": "🚀", "mp4": "🎬",
    "mkv": "📼", "webm": "🌐", "mov": "🍎", "mp3": "🎵", "m4a": "🎶", "nenhuma": "🚫", "separadas": "📄",
    "embutidas": "🎬", "separado": "📄", "gravada": "🔥", "inteiro": "🎬", "capitulos": "📑", "patrocinios": "⏩",
    "letra": "🎤", "frases": "💬", "palavras": "🔠", "fotos": "📷", "jpg": "🌄", "png": "🎨", "original": "⭐",
    "srt": "💬", "vtt": "🌐", "rapido": "⚡", "preciso": "🎯", "outro": "📝", "generica": "🎨", "gif": "🎥",
    "webp": "🌐", "__traduzir__": "🌍", "__ia__": "🤖", "ia": "🤖", "google": "🌐", "firefox": "🦊", "chrome": "🔵",
    "edge": "🌊", "brave": "🦁", "opera": "🔴", "vivaldi": "🎻", "chromium": "🔷", "safari": "🧭",
}
NEUTRO = "🔸"  # as outras opções de um menu com emojis, para o texto ficar alinhado


def emoji_opcao(valor):
    if valor is True or valor is False:
        return "✅" if valor else "❌"
    return EMOJI_OPCAO.get(valor) if isinstance(valor, str) else None


def com_emojis(pares):
    """[(rótulo, valor)] -> os rótulos com um emoji na frente, quando o menu tem emojis."""
    rotulos = [re.sub(r"\033\[[0-9;]*m", "", str(r)) for r, _ in pares]
    if not EMOJI:
        return rotulos
    tem = [unicodedata.category(r[0]) == "So" if r else False for r in rotulos]
    achados = [emoji_opcao(v) for _, v in pares]
    if not any(tem) and not any(achados):
        return rotulos
    return [r if ja else f"{e or NEUTRO} {r}" for r, ja, e in zip(rotulos, tem, achados)]


def largura():
    # Uma coluna a menos que o terminal: linha que encosta na borda quebra e desalinha o painel de progresso
    return max(40, min(110, shutil.get_terminal_size((100, 30)).columns - 1))


def largura_painel():
    """Largura do painel de progresso: o terminal inteiro (uma coluna a menos, para a linha não quebrar)."""
    return max(40, shutil.get_terminal_size((100, 30)).columns - 1)


def visivel(t):
    """Largura do texto na tela (sem os códigos de cor; emojis e ideogramas ocupam 2 colunas)."""
    limpo = re.sub(r"\033\[[0-9;]*m", "", str(t))
    return sum(2 if unicodedata.east_asian_width(c) in ("W", "F") else 0 if unicodedata.combining(c) else 1 for c in limpo)


def cortar(t, n):
    t = str(t)
    if visivel(t) <= n:
        return t
    saida = ""
    for c in t:
        if visivel(saida + c + "…") > n:
            break
        saida += c
    return saida + "…"


# ---------------------------------------------------------------------------------------------
# Blocos de tela
# ---------------------------------------------------------------------------------------------
try:
    from rich.console import Console
    from rich.panel import Panel
    from rich.table import Table
    from rich.text import Text
    from rich.theme import Theme
    console = Console(theme=Theme({"destaque": f"bold {COR}", "azul": COR, "suave": "grey62", "ok": "bold green",
                                   "aviso": "bold yellow", "erro": "bold red"}),
                      no_color=not CORES, highlight=False, emoji=False)
except ImportError:  # pragma: no cover
    console = None
try:
    import questionary
    from questionary import Choice, Style
    ESTILO = Style([("qmark", f"fg:{COR} bold"), ("question", "bold"), ("answer", f"fg:{COR} bold"),
                    ("pointer", f"fg:{COR} bold"), ("highlighted", f"fg:{COR} bold"), ("selected", "fg:#FF8FA3 bold"),
                    ("instruction", "fg:#8E8E93 italic"), ("text", ""), ("disabled", "fg:#636366 italic")])
except ImportError:  # pragma: no cover
    questionary = None


def _pintar_apontada():
    """O questionary pinta a opção padrão sempre com a cor de "selected", mesmo com o cursor nela. Aqui a linha do
    cursor usa a cor de destaque, e a padrão, quando o cursor está em outra, um tom mais claro."""
    from questionary.prompts.common import InquirerControl
    original = InquirerControl._get_choice_tokens
    if getattr(original, "_pintada", False):
        return

    def tokens(self):
        saida, apontada, padrao = [], False, False
        for tok in original(self):
            classe, txt = tok[0], tok[1]
            if classe == "class:pointer":
                apontada = True
            elif classe == "class:selected":
                padrao = True
            if classe in ("class:selected", "class:text", "") and txt.strip():
                if apontada:
                    classe = "class:highlighted"
                elif padrao:
                    classe = "class:selected"
            saida.append((classe, txt) + tuple(tok[2:]))
            if txt == "\n":
                apontada = padrao = False
        return saida
    tokens._pintada = True
    InquirerControl._get_choice_tokens = tokens


if questionary is not None:
    try:
        _pintar_apontada()
    except (ImportError, AttributeError):  # outra versão do questionary: fica a cor dela
        pass


def interativo():
    """Menus com setas só num terminal de verdade (e com o questionary). VIDEOSTUDIO_SIMPLES=1 força o texto."""
    return (questionary is not None and sys.stdin.isatty() and sys.stdout.isatty()
            and not os.environ.get("VIDEOSTUDIO_SIMPLES"))


class Cancelado(Exception):
    """Esc ou Ctrl+C numa pergunta: volta ao menu principal."""


def banner(nome, versao):
    if console is None:
        print(f"\n  {ICONE['app']}  {nome}  v{versao}")
        return
    titulo = Text.assemble((f"{ICONE['app']}  {nome}", f"bold {COR}"), (f"  v{versao}", "grey62"))
    console.print()
    console.print(Panel(titulo, border_style=COR, padding=(1, 2), expand=False))


def etapa(numero, total, titulo, icone=None):
    marcador = f"{ICONE[icone]}  " if icone else ""
    rotulo = t("step", n=numero, total=total) if total else ""
    if console is None:
        print(f"\n  {ICONE['etapa']} {rotulo}  {marcador}{titulo}")
        return
    console.print()
    console.rule(Text.assemble((f"{rotulo}  " if rotulo else "", "grey62"), (f"{marcador}{titulo}", "bold")),
                 style=COR, align="left")


def secao(titulo, icone=None):
    """Título de uma parte do app (sem número de etapa)."""
    etapa(0, 0, titulo, icone)


def _imprimir(icone, msg, estilo=None):
    if console is None:
        print(f"  {icone} {msg}")
    else:
        console.print(Text.assemble("  ", (icone, estilo or COR), " ", Text.from_ansi(cortar(str(msg), largura() - 4) if "\n" not in str(msg) else str(msg),
                                                                                         style=estilo or "")))


def info(msg):
    _imprimir(ICONE["info"], msg, COR)


def ok(msg):
    _imprimir(ICONE["ok"], msg, "green")


def alerta(msg):
    _imprimir(ICONE["aviso"], msg, "yellow")


def falha(msg):
    _imprimir(ICONE["erro"], msg, "red")


def item(msg):
    _imprimir(ICONE["item"], msg, "grey62")


def cartao(titulo, linhas, cor=COR, imagem=None):
    """Quadro com um título e os dados em duas colunas (rótulo, valor); a miniatura ao lado, quando há."""
    if console is None:
        print(f"  {titulo}")
        for r, v in linhas:
            print(f"    {r}: {v or '—'}")
        return
    grade = Table.grid(padding=(0, 2))
    grade.add_column(style="grey62", no_wrap=True)
    grade.add_column(max_width=max(20, largura() - 24 - (imagem[1] + 3 if imagem else 0)))
    for r, v in linhas:
        grade.add_row(r, Text(str(v)) if v not in (None, "") else Text("—", style="grey62"))
    corpo = grade
    if imagem is not None:
        lado = Table.grid(padding=(0, 2))
        lado.add_column(width=imagem[1], no_wrap=True)
        lado.add_column()
        lado.add_row(imagem[0], grade)
        corpo = lado
    console.print(Panel(corpo, title=Text(cortar(titulo, largura() - 8), style="bold"), title_align="left",
                        border_style=cor, expand=False, padding=(0, 1)))


def aguarde(msg, fn, *args, **kwargs):
    """Roda fn mostrando um indicador animado com a mensagem (analisar um link, instalar, atualizar...)."""
    if console is None or not CORES:
        info(msg)
        return fn(*args, **kwargs)
    with console.status(Text(msg, style=COR), spinner="dots", spinner_style=COR):
        return fn(*args, **kwargs)


def painel(linhas, titulo="", cor=COR):
    """Quadro com linhas de texto (resultado de uma tarefa, resumo)."""
    if console is None:
        print("\n".join(f"  {l}" for l in ([titulo] if titulo else []) + list(linhas)))
        return
    corpo = Text("\n").join(Text.from_ansi(cortar(str(l), largura() - 6)) for l in linhas)
    console.print(Panel(corpo, title=Text(titulo, style="bold") if titulo else None, title_align="left",
                        border_style=cor, expand=False, padding=(0, 1)))


# ---------------------------------------------------------------------------------------------
# Miniatura (textual-image: imagem real no Windows Terminal recente e em terminais com Sixel; blocos coloridos
# de meia altura nos outros). Importado só quando a primeira miniatura aparece, na thread principal, porque ele
# consulta o terminal ao ser importado.
# ---------------------------------------------------------------------------------------------
_IMAGEM = {"classe": None, "falhou": False}
LARGURA_MINIATURA = 22  # colunas


def imagem(caminho, colunas=LARGURA_MINIATURA):
    """(renderizável, colunas) da miniatura, ou None quando o terminal não desenha imagens."""
    if not caminho or console is None or not CORES or not interativo() or _IMAGEM["falhou"]:
        return None
    try:
        if _IMAGEM["classe"] is None:
            from textual_image.renderable import Image, UnicodeImage
            if Image is UnicodeImage:
                _IMAGEM["falhou"] = True
                return None
            _IMAGEM["classe"] = Image
        return _IMAGEM["classe"](str(caminho), width=colunas, height="auto"), colunas
    except Exception:  # noqa: BLE001 - sem suporte: fica o ícone
        _IMAGEM["falhou"] = True
        return None


def espaco_miniatura(colunas=LARGURA_MINIATURA):
    """O ícone no lugar da miniatura, do mesmo tamanho (nada se mexe quando ela não vem)."""
    if console is None:
        return None
    linhas = max(3, round(colunas * 9 / 16 / 2))
    meio = linhas // 2
    txt = Text("\n".join((ICONE["encontrado"].center(colunas - (1 if EMOJI else 0)) if i == meio else " " * colunas)
                         for i in range(linhas)), style="grey62")
    return txt, colunas


# ---------------------------------------------------------------------------------------------
# Perguntas
# ---------------------------------------------------------------------------------------------
def _ask(pergunta):
    resposta = pergunta.ask()
    if resposta is None:  # Esc ou Ctrl+C
        raise Cancelado
    return resposta


def _legenda(grupo, valor, rotulo):
    """A legenda de uma opção (texto desc_<grupo>_<valor>), cortada para caber na linha; "" se não houver."""
    chave = f"desc_{grupo}_{valor}"
    texto_legenda = t(chave) if grupo and isinstance(valor, str) else chave
    livre = largura_painel() - visivel(rotulo) - 12  # ponteiro, caixa de marcação e espaços
    return "" if texto_legenda == chave or livre < 12 else cortar(texto_legenda, livre)


def _titulo(rotulo, legenda):
    return [("", rotulo), ("class:instruction", f"  {legenda}")] if legenda else [("", rotulo)]


def menu(rotulo, opcoes, padrao=None, legendas=None):
    """Menu com setas. `opcoes`: [(rótulo, valor)]. `legendas`: o grupo dos textos que explicam cada opção ao lado
    do nome (desc_<grupo>_<valor>). Devolve o valor escolhido. Sem terminal interativo: lista numerada."""
    itens = list(zip(com_emojis([(o[0], o[1]) for o in opcoes]), [o[1] for o in opcoes]))
    if not interativo():
        i = escolher(rotulo, [r for r, _ in itens], detalhes=[_legenda(legendas, v, r) for r, v in itens],
                     padrao=next((k for k, (_, v) in enumerate(itens) if v == padrao), 0))
        return itens[i][1]
    escolhas = [Choice(title=_titulo(r, _legenda(legendas, v, r)), value=v) for r, v in itens]
    padrao_choice = next((c for c in escolhas if c.value == padrao), None)
    return _ask(questionary.select(rotulo, choices=escolhas, default=padrao_choice, style=ESTILO, qmark=ICONE["pergunta"],
                                   instruction=" ", use_shortcuts=False))


def marcar(rotulo, opcoes, marcados=(), legendas=None):
    """Caixas de marcação. `opcoes` e `legendas`: como no menu(). Devolve a lista de valores marcados."""
    opcoes = list(zip(com_emojis(opcoes), [v for _, v in opcoes]))
    if not interativo():
        for k, (r, v) in enumerate(opcoes):
            marca = destaque_forte("■") if v in marcados else suave("□")
            print(f"  {marca}{destaque(str(k + 1).rjust(3))}  {r}" + suave(f"  {_legenda(legendas, v, r)}".rstrip()))
        padrao = ",".join(str(k + 1) for k, (_, v) in enumerate(opcoes) if v in marcados)
        while True:
            r = perguntar(rotulo, padrao or "0")
            numeros = [p for p in re.split(r"[,\s]+", r) if p]
            if numeros == ["0"]:
                return []
            if all(n.isdigit() and 1 <= int(n) <= len(opcoes) for n in numeros):
                return [opcoes[int(n) - 1][1] for n in numeros]
            alerta(t("enter_numbers", max=len(opcoes)))
    escolhas = [Choice(title=_titulo(r, _legenda(legendas, v, r)), value=v, checked=v in marcados) for r, v in opcoes]
    return _ask(questionary.checkbox(rotulo, choices=escolhas, style=ESTILO, qmark=ICONE["pergunta"], instruction=" "))


def perguntar(rotulo, padrao=""):
    """Texto livre; Enter mantém o padrão (que já aparece preenchido)."""
    if interativo():
        return (_ask(questionary.text(rotulo, default=str(padrao or ""), style=ESTILO, qmark=ICONE["pergunta"])) or "").strip() or padrao
    extra = suave(f" [{padrao}]") if padrao else ""
    try:
        r = input("  " + destaque(ICONE["pergunta"]) + " " + rotulo + extra + " ").strip()
    except EOFError:  # a entrada acabou (script): vale como Esc
        print()
        raise Cancelado from None
    return r or padrao


def senha(rotulo):
    """Texto escondido (chave de API)."""
    if interativo():
        return (_ask(questionary.password(rotulo, style=ESTILO, qmark=ICONE["pergunta"])) or "").strip()
    return perguntar(rotulo)


def sim_nao(rotulo, padrao=True):
    if interativo():
        return _ask(questionary.confirm(rotulo, default=padrao, style=ESTILO, qmark=ICONE["pergunta"]))
    op = t("yn_default_yes") if padrao else t("yn_default_no")
    sim = set(palavras("yes_words")) | {"y", "yes"}
    nao = set(palavras("no_words")) | {"n", "no"}
    while True:
        try:
            r = input("  " + destaque(ICONE["pergunta"]) + " " + rotulo + " " + suave(f"({op})") + " ").strip().lower()
        except EOFError:
            print()
            raise Cancelado from None
        if not r:
            return padrao
        if r in sim:
            return True
        if r in nao:
            return False
        alerta(t("answer_yes_no"))


def escolher(rotulo, opcoes, padrao=0, detalhes=()):
    """Lista numerada (sem terminal interativo). `opcoes`: [rótulo]. Devolve o índice escolhido."""
    for k, r in enumerate(opcoes):
        marca = destaque_forte("›") if k == padrao else " "
        print(f"  {marca}{destaque(str(k + 1).rjust(3))}  {cortar(r, largura() - 8)}" + suave(f"  {detalhes[k]}" if detalhes and detalhes[k] else ""))
    while True:
        r = perguntar(rotulo, str(padrao + 1))
        if r.isdigit() and 1 <= int(r) <= len(opcoes):
            return int(r) - 1
        alerta(t("enter_number", max=len(opcoes)))


# ---------------------------------------------------------------------------------------------
# Números
# ---------------------------------------------------------------------------------------------
def tamanho(n_bytes):
    """1536 -> "1.5 KB"; 3_200_000 -> "3.1 MB"; None -> "?"."""
    if n_bytes is None:
        return "?"
    n = float(n_bytes or 0)
    for unidade in ("B", "KB", "MB", "GB", "TB"):
        if n < 1024 or unidade == "TB":
            break
        n /= 1024
    # 512 B, 12 KB, 1.5 MB, 142 MB, 1.2 GB
    return f"{n:.0f} {unidade}" if unidade in ("B", "KB") or n >= 100 else f"{n:.1f} {unidade}"


def tempo(segundos):
    s = max(1, int(round(segundos)))
    return f"{s // 3600}h {(s % 3600) // 60:02d}m" if s >= 3600 else f"{s // 60}m {s % 60:02d}s" if s >= 60 else f"{s}s"


def duracao(segundos):
    """12:40 ou 1:02:03."""
    if not segundos:
        return ""
    s = int(round(segundos))
    return f"{s // 3600}:{(s % 3600) // 60:02d}:{s % 60:02d}" if s >= 3600 else f"{s // 60}:{s % 60:02d}"


def aproximado(segundos):
    """~40 s, ~4 min, ~1 h 20 min."""
    s = max(1, int(round(segundos or 0)))
    if s < 60:
        return f"~{s} s"
    if s < 3600:
        return f"~{round(s / 60)} min"
    return f"~{s // 3600} h {round((s % 3600) / 60):02d} min"


def velocidade(bps):
    if not bps:
        return ""
    return f"{bps / 1048576:.1f} MB/s" if bps >= 1048576 else f"{bps / 1024:.0f} KB/s"


# ---------------------------------------------------------------------------------------------
# Progresso (duas linhas por item, redesenhadas no lugar)
# ---------------------------------------------------------------------------------------------
class EstimativaTempo:
    """Tempo restante de uma tarefa a partir da porcentagem ao longo do tempo (do BookStudio).

    Reta ajustada aos últimos 90 s e média desde o começo (60/40); a estimativa nova entra aos poucos e, entre
    um dado e outro, o tempo desce de segundo em segundo. O yt-dlp informa o tempo restante do download:
    quando há, ele vale (dica)."""
    JANELA_S = 90.0

    def __init__(self):
        self.amostras = []
        self.restante = None
        self.base = None
        self.dica = None

    def registrar(self, pct, agora=None):
        import math
        agora = agora or time.time()
        if self.amostras and pct <= self.amostras[-1][1]:
            return
        self.amostras.append((agora, pct))
        inicio = self.amostras[0]
        self.amostras = [inicio] + [a for a in self.amostras[1:] if agora - a[0] <= self.JANELA_S]
        janela = [a for a in self.amostras if agora - a[0] <= self.JANELA_S]
        ritmos = []
        if len(janela) >= 3 and janela[-1][0] - janela[0][0] >= 3:
            n = len(janela)
            mt = sum(x for x, _ in janela) / n
            mp = sum(y for _, y in janela) / n
            var = sum((x - mt) ** 2 for x, _ in janela)
            if var > 0:
                ritmos.append((sum((x - mt) * (y - mp) for x, y in janela) / var, 0.6))
        if agora - inicio[0] >= 3 and pct > inicio[1]:
            ritmos.append(((pct - inicio[1]) / (agora - inicio[0]), 0.4))
        ritmos = [(r, p) for r, p in ritmos if r > 0]
        if not ritmos:
            return
        ritmo = sum(r * p for r, p in ritmos) / sum(p for _, p in ritmos)
        calculado = (100 - pct) / ritmo
        atual = self.agora_restante(agora)
        if atual is None:
            self.restante = calculado
        else:
            peso = 1 - math.exp(-(agora - (self.base or agora)) / 15) if self.base else 1
            self.restante = atual + (calculado - atual) * max(0.15, peso)
        self.base = agora

    def agora_restante(self, agora=None):
        if self.restante is None:
            return None
        return max(0.0, self.restante - ((agora or time.time()) - self.base))

    def texto(self):
        if self.dica is not None:
            return tempo(self.dica)
        r = self.agora_restante()
        return t("calculating") if r is None else tempo(r)


class PainelProgresso:
    """Um item por vez em duas linhas: título, barra, % e tempo restante; embaixo, a etapa (baixando vídeo,
    baixando áudio, juntando, convertendo), o tamanho baixado e a velocidade. Redesenhado no lugar, no máximo
    10 vezes por segundo; sem terminal, uma linha por mudança de etapa."""

    def __init__(self, itens):
        self.itens = itens  # lista de dicts com id e titulo
        self.estado = {i["id"]: {"pct": 0.0, "etapa": t("queued"), "partes": "", "vel": "", "tamanho": "", "fim": None,
                                 "estimativa": EstimativaTempo()} for i in itens}
        self.desenhado = 0
        self.pausado = False
        self.ultimo = 0.0
        self.impresso = {}
        self.trava = threading.RLock()

    def desenhar_se_preciso(self, intervalo=0.1):
        if time.time() - self.ultimo >= intervalo:
            self.desenhar()

    def pausar(self):
        with self.trava:
            self.pausado = True

    def retomar(self):
        with self.trava:
            if self.pausado:
                self.desenhado = 0
            self.pausado = False
        self.desenhar()

    def atualizar(self, fid, reiniciar=False, eta=None, **dados):
        with self.trava:
            if fid not in self.estado:
                return
            e = self.estado[fid]
            if reiniciar:  # outra fase (convertendo depois de baixar): a barra e o tempo recomeçam
                e["pct"] = 0.0
                e["estimativa"] = EstimativaTempo()
            e.update({k: v for k, v in dados.items() if v is not None})
            if dados.get("pct") is not None:
                e["estimativa"].registrar(float(dados["pct"]))
            e["estimativa"].dica = eta

    def _linhas(self, item):
        e = self.estado[item["id"]]
        w = largura_painel()
        larg_titulo = min(48, max(14, w // 3))
        titulo = cortar(item["titulo"], larg_titulo)
        titulo += " " * max(0, larg_titulo - visivel(titulo))
        recuo = " " * 5
        if e["fim"] == "ok":
            return ["  " + sucesso(ICONE["ok"]) + " " + texto(titulo) + "  " + sucesso(cortar(e.get("final") or t("done"), w - larg_titulo - 7))]
        if e["fim"] == "erro":
            return ["  " + erro(ICONE["erro"]) + " " + texto(titulo) + "  " + erro(cortar(e["etapa"], w - larg_titulo - 7))]
        if e["fim"] == "pulado":
            return ["  " + aviso(ICONE["aviso"]) + " " + texto(titulo) + "  " + aviso(cortar(e["etapa"], w - larg_titulo - 7))]
        fim_linha = f"  {e['pct']:5.1f}%  " + e["estimativa"].texto()
        n = max(8, min(40, w - larg_titulo - visivel(fim_linha) - 6))
        cheio = int(round(e["pct"] / 100 * n))
        barra = destaque("━" * cheio) + suave("━" * (n - cheio))
        linha1 = "  " + destaque("●") + " " + texto(titulo) + "  " + barra + negrito(fim_linha)
        detalhes = [e["etapa"]] + [x for x in (e["partes"], e["tamanho"], e["vel"]) if x]
        linha2 = recuo + suave(cortar(" · ".join(detalhes), w - len(recuo) - 1))
        return [linha1, linha2]

    def _desenhar_simples(self):
        """Sem terminal interativo: uma linha quando a etapa muda ou o item termina (nada de redesenho)."""
        for item in self.itens:
            e = self.estado[item["id"]]
            marca = (e["fim"], e["etapa"], int(e["pct"] // 25))
            if self.impresso.get(item["id"]) != marca:
                self.impresso[item["id"]] = marca
                if e["fim"]:
                    print(self._linhas(item)[0])
                else:
                    print(f"  {ICONE['info']} {cortar(item['titulo'], 40)}  {e['pct']:5.1f}%  {e['etapa']}")
        sys.stdout.flush()

    def desenhar(self):
        with self.trava:
            self.ultimo = time.time()
            if self.pausado:
                return
            if not CORES:
                self._desenhar_simples()
                return
            saida = []
            if self.desenhado:
                saida.append(f"\r\033[{self.desenhado}A")  # volta ao início do painel
            total = 0
            for item in self.itens:
                for linha in self._linhas(item):
                    saida.append("\033[2K" + linha + "\n")
                    total += 1
            if total < self.desenhado:
                saida.append("\033[2K\n" * (self.desenhado - total) + f"\033[{self.desenhado - total}A")
            sys.stdout.write("".join(saida))  # uma escrita só: sem piscar
            sys.stdout.flush()
            self.desenhado = total
