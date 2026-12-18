"""Links e arquivos: separar o que foi colado, analisar cada um (uma vez só), escolher itens de playlist e
baixar as miniaturas em segundo plano.

Item (o que circula entre as etapas):
    {"id", "origem": "link"|"arquivo", "url", "caminho", "info" (análise bruta do yt-dlp ou None), "raso"
     (item de playlist ainda não analisado), "resumo" {titulo, canal, site, duracao, data, miniatura, url},
     "sonda" (arquivo local: ffprobe), "miniatura_arquivo", "_miniatura" (thread)}
"""
import hashlib
import os
import re
import shlex
import threading
import time
import urllib.request
import uuid
from pathlib import Path
from urllib.parse import urlparse

from videostudio import ferramentas, sistema, ui
from videostudio.config import pasta_cache
from videostudio.i18n import t
from videostudio.motor import acoes as cat

_LINK = re.compile(r"^(https?://|www\.)\S+$", re.I)
_ANALISADOR = {"obj": None}


def analisador(config):
    """O YoutubeDL de análise, criado uma vez e reaproveitado entre links."""
    from videostudio.motor.download_motor import Analisador
    if _ANALISADOR["obj"] is None:
        _ANALISADOR["obj"] = Analisador(ferramentas.ajustes(config))
    return _ANALISADOR["obj"]


def esquecer_analisador():
    _ANALISADOR["obj"] = None


def e_link(texto):
    return bool(_LINK.match(texto.strip()))


def separar(texto):
    """Vários de uma vez, por espaço ou quebra de linha. Caminhos como o terminal os cola ao arrastar arquivos:
    entre aspas ("C:\\Minhas mídias\\a.mp4"), com espaços escapados (/home/eu/a\\ b.mp4) ou inteiros."""
    partes = []
    for linha in str(texto).splitlines():
        linha = linha.strip().lstrip("&").strip()  # o PowerShell cola & 'C:\...' ao arrastar
        if not linha:
            continue
        inteiro = os.path.expanduser(linha.strip("\"'"))
        if os.path.exists(inteiro):
            partes.append(inteiro)
            continue
        try:
            pedacos = shlex.split(linha, posix=os.name != "nt")
        except ValueError:
            pedacos = linha.split()
        for p in pedacos:
            p = p.strip().strip("\"'")
            if p:
                partes.append(p if e_link(p) else os.path.expanduser(p))
    vistos, unicos = set(), []
    for p in partes:  # o mesmo link colado duas vezes vale uma
        if p not in vistos:
            vistos.add(p)
            unicos.append(p if not p.lower().startswith("www.") else "https://" + p)
    return unicos


def _novo(origem, **dados):
    return {"id": uuid.uuid4().hex[:8], "origem": origem, "info": None, "raso": False, "url": None, "caminho": None,
            "resumo": {}, "sonda": None, "miniatura_arquivo": None, "_miniatura": None, **dados}


# ---------------------------------------------------------------------------------------------
# Análise
# ---------------------------------------------------------------------------------------------
def analisar_link(url, config):
    """Devolve a lista de itens do link (um, ou os escolhidos de uma playlist). Levanta DownloadErro."""
    from videostudio.motor import download_motor as dm
    dominio = dm.site(url) or url
    inicio = time.perf_counter()
    info = ui.aguarde(t("analyzing", site=dominio), analisador(config).analisar, url)
    sistema.medir("analise", url=dominio, segundos=f"{time.perf_counter() - inicio:.2f}")
    if dm.e_playlist(info):
        return _itens_da_playlist(info, config)
    item = _novo("link", url=url, info=info, resumo=dm.resumir(info))
    baixar_miniatura(item, config)
    return [item]


def _itens_da_playlist(info, config):
    from videostudio.motor import download_motor as dm
    entradas = dm.entradas(info)
    if not entradas:
        raise dm.DownloadErro("err_empty_playlist")
    titulo = info.get("title") or dm.site(info)
    ui.info(t("playlist_found", title=ui.cortar(titulo, 60), n=len(entradas)))
    if len(entradas) == 1:
        escolha = "primeiro"
    else:
        escolha = ui.menu(t("playlist_q"), [(t("playlist_all", n=len(entradas)), "todos"), (t("playlist_pick"), "escolher"),
                                             (t("playlist_first"), "primeiro")], padrao="todos", legendas="playlist")
    if escolha == "primeiro":
        entradas = entradas[:1]
    elif escolha == "escolher":
        opcoes = [(f"{ui.cortar(e['titulo'], ui.largura() - 22)}" + (f"  {ui.duracao(e['duracao'])}" if e.get("duracao") else ""), k)
                  for k, e in enumerate(entradas)]
        marcados = ui.marcar(t("playlist_pick_q"), opcoes, marcados=[])
        entradas = [entradas[k] for k in marcados]
        if not entradas:
            return []
    itens = []
    for e in entradas:
        resumo = {"titulo": e["titulo"], "canal": e.get("canal") or "", "site": dm.site(e["url"]) or dm.site(info),
                  "duracao": e.get("duracao"), "data": "", "miniatura": None, "url": e["url"]}
        itens.append(_novo("link", url=e["url"], raso=True, resumo=resumo, playlist=titulo))
    if len(itens) == 1:  # um item só: analisa já, para mostrar qualidades e previsões de verdade
        return analisar_link(itens[0]["url"], config)
    return itens


def analisar_arquivo(caminho, config):
    from videostudio.motor import midia_motor as mm
    p = Path(caminho)
    sonda = mm.sondar(p, ferramentas.CAMINHOS.get("ffprobe"))
    resumo = {"titulo": sonda["tags"].get("title") or p.stem, "canal": sonda["tags"].get("artist") or "", "site": "",
              "duracao": sonda.get("duracao"), "data": "", "miniatura": None, "url": None}
    return _novo("arquivo", caminho=str(p.resolve()), sonda=sonda, resumo=resumo)


EXT_LEGENDA = (".srt", ".vtt", ".lrc")


def analisar_legenda(caminho):
    """Arquivo de legenda (SRT, VTT, LRC): sem ffprobe; a duração é o fim da última fala."""
    from videostudio.motor import transcricao_motor as tm
    p = Path(caminho)
    trechos = tm.ler_legenda(p)
    if not trechos:
        raise ValueError("legenda vazia")
    sonda = {"legenda": True, "falas": len(trechos), "tamanho": p.stat().st_size, "duracao": trechos[-1][1]}
    resumo = {"titulo": re.sub(r"\.[a-z]{2,3}(-[A-Za-z]+)?$", "", p.stem) or p.stem, "canal": "", "site": "",
              "duracao": trechos[-1][1], "data": "", "miniatura": None, "url": None}
    return _novo("arquivo", caminho=str(p.resolve()), sonda=sonda, resumo=resumo)


def completar(item, config, analise=None):
    """Item raso de playlist: análise completa quando chega a vez dele (na fila, sem tela)."""
    if not item.get("raso"):
        return item
    from videostudio.motor import download_motor as dm
    a = analise or dm.Analisador(ferramentas.ajustes(config))
    item["info"] = a.analisar(item["url"])
    item["resumo"] = dm.resumir(item["info"])
    item["raso"] = False
    return item


# ---------------------------------------------------------------------------------------------
# Miniatura: baixada numa thread enquanto a tela já aparece
# ---------------------------------------------------------------------------------------------
def _caminho_cache(url):
    pasta = Path(pasta_cache()) / "miniaturas"
    pasta.mkdir(parents=True, exist_ok=True)
    return pasta / (hashlib.sha1(url.encode("utf-8")).hexdigest()[:16] + ".png")


def _baixar_miniatura(item, url, largura_px):
    destino = _caminho_cache(url)
    try:
        if not destino.is_file():
            pedido = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
            with urllib.request.urlopen(pedido, timeout=8) as r:
                dados = r.read()
            import io
            from PIL import Image
            img = Image.open(io.BytesIO(dados)).convert("RGB")
            img.thumbnail((largura_px, largura_px))  # reduz para a largura do painel
            tmp = destino.with_suffix(".tmp.png")
            img.save(tmp, "PNG")
            os.replace(tmp, destino)
        item["miniatura_arquivo"] = str(destino)
    except Exception:  # noqa: BLE001 - sem miniatura: fica o ícone
        item["miniatura_arquivo"] = None


def baixar_miniatura(item, config):
    url = (item.get("resumo") or {}).get("miniatura")
    if not url or config.get("miniatura") is False or not ui.interativo() or not ui.CORES:
        return
    th = threading.Thread(target=_baixar_miniatura, args=(item, url, 360), daemon=True)
    item["_miniatura"] = th
    th.start()


def miniatura(item, espera=1.2):
    """A miniatura para o cartão (espera um pouco por ela; se não chegar, o espaço reservado com o ícone)."""
    th = item.get("_miniatura")
    if th is None:
        return None
    th.join(espera)
    if item.get("miniatura_arquivo"):
        img = ui.imagem(item["miniatura_arquivo"])
        if img:
            return img
    return ui.espaco_miniatura()


# ---------------------------------------------------------------------------------------------
# Etapa 1: perguntar e analisar
# ---------------------------------------------------------------------------------------------
def coletar(acao, config, iniciais=None, sem_perguntas=False):
    """Pergunta os links/arquivos (ou usa os da linha de comando) e analisa cada um. Devolve a lista de itens."""
    from videostudio.motor.download_motor import DownloadErro
    from videostudio.motor.midia_motor import MidiaErro
    aceita = cat.ACOES[acao]["entrada"]
    rotulo = t("prompt_links") if "link" in aceita and "arquivo" in aceita else \
        t("prompt_links_only") if "link" in aceita else t("prompt_files_only")
    pendentes = list(iniciais or [])
    while True:
        if not pendentes:
            if sem_perguntas:
                return []
            pendentes = separar(ui.perguntar(rotulo))
            if not pendentes:
                continue
        itens = []
        for p in pendentes:
            if e_link(p):
                if "link" not in aceita:
                    ui.falha(t("err_link_not_accepted"))
                    continue
                try:
                    itens += analisar_link(p, config)
                except DownloadErro as e:
                    from videostudio.fluxos.erros import mostrar_erro_analise
                    novo = mostrar_erro_analise(e, p, config, sem_perguntas)
                    if novo:
                        itens += novo
            elif os.path.isfile(p):
                if "arquivo" not in aceita:
                    ui.falha(t("err_file_not_accepted"))
                    continue
                if Path(p).suffix.lower() in EXT_LEGENDA:
                    if not cat.ACOES[acao].get("legendas"):
                        ui.falha(t("err_subtitle_file_here", name=Path(p).name))
                        continue
                    try:
                        itens.append(analisar_legenda(p))
                    except (OSError, ValueError):
                        ui.falha(t("err_unreadable_file", name=Path(p).name))
                    continue
                if not ferramentas.CAMINHOS.get("ffprobe") and not ferramentas.exigir("ffprobe", config):
                    continue
                try:
                    itens.append(analisar_arquivo(p, config))
                except MidiaErro:
                    ui.falha(t("err_unreadable_file", name=Path(p).name))
            elif os.path.isdir(p):
                ui.falha(t("err_is_folder", name=p))
            else:
                ui.falha(t("err_not_link_or_file", text=ui.cortar(p, 60)))
        if itens or sem_perguntas:
            return itens
        pendentes = []
