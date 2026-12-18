"""Ponte entre a interface (VideoStudio com janela) e os motores, os mesmos da versão de terminal.

O servidor (server.ts) chama este módulo num processo Python à parte e lê a resposta em JSON:

    python -m videostudio.interface <comando> [dados em JSON]

Pedidos rápidos (uma linha JSON de resposta):
    analisar {url, idioma}           análise do link (uma vez só): resumo, qualidades, legendas; playlists viram itens
    arquivo {caminho}                sonda de um arquivo do computador (ffprobe) e a miniatura dele
    prever {item, acao, opcoes, pasta} previsões do arquivo resultante e do processamento (motor/previsoes.py)
    componentes                      componentes opcionais instalados (transcrição, gallery-dl) e os programas
    instalar_ferramenta {nome}       ffmpeg ou deno (winget no Windows; sem ele, o zip oficial em bin/)
    instalar_componente {nome}       transcricao (faster-whisper) ou imagens (gallery-dl)
    metadados {caminho}              campos de metadados de um arquivo (título, artista, álbum...)
    gravar_metadados {caminho, campos, capa, saida}  grava os campos numa cópia (ou no próprio arquivo)

Trabalho (uma linha JSON por evento, como os motores do VideoStudio):
    trabalho <arquivo do pedido>     {acao, item {origem, url, caminho, analise}, opcoes, pasta, idioma}

Eventos: {"type": "stage", "code"}, {"type": "progress", "code", "pct", "speed", "eta", "bytes", "total"},
{"type": "done", "paths", "principal", "avisos", "medidas"} e {"type": "error", "code", "error", "details"}.
Os códigos (dl_downloading, md_compressing, tr_transcribing, err_private...) são traduzidos pela interface.
"""
import base64
import hashlib
import io
import json
import os
import sys
import time
import traceback
from pathlib import Path

# Tudo que algum módulo imprimir vai para o stderr; o stdout fica só para as linhas JSON
_SAIDA = sys.stdout
try:
    _SAIDA.reconfigure(encoding="utf-8")
except Exception:  # noqa: BLE001
    pass
sys.stdout = sys.stderr

from videostudio import config as cfg  # noqa: E402
from videostudio import dependencias as dep  # noqa: E402
from videostudio import ferramentas, i18n, sistema  # noqa: E402

ANALISES = Path(cfg.pasta_cache()) / "analises"
MINIATURAS = Path(cfg.pasta_cache()) / "miniaturas"
VALIDADE_ANALISE = 4 * 3600  # os endereços de download dos sites expiram em algumas horas



# Palavras muito comuns de cada idioma: bastam para dizer em que língua está uma legenda (sem depender de outra biblioteca)
_PALAVRAS = {
    "pt": "que não de um uma para com os as é do da em você eu está isso mas por muito ele ela também então aqui",
    "en": "the and you to of is that it in this what are for was with have not but your just we they don know",
    "es": "que de el la los las es en y no un una por con para pero lo está muy yo tú usted también aquí entonces",
    "fr": "le la les de et est que un une pour pas je vous il elle ce dans qui avec mais sur tout c'est oui",
    "it": "il la di che e è non un una per con sono ma questo io lo gli anche cosa ci molto perché",
    "de": "der die das und ist nicht ich du sie es ein eine zu mit auf aber was wir ja auch noch",
    "nl": "de het een en is niet ik je dat van in op met maar wat we ook nog zijn",
    "pl": "nie się jest to że na w i z do co jak ale tak już mnie jestem",
    "tr": "bir ve bu da de ne için ben sen çok değil mi var ama gibi daha",
    "id": "yang dan di ini itu tidak aku kamu ada dengan untuk saya apa juga",
    "sv": "och att det är jag inte du som en på med har för men vad",
    "ro": "și să nu este un o în pe că de la cu ce mai sunt",
}


def idioma_do_texto(texto):
    """Código do idioma de um texto ('pt', 'en'...), ou '' quando não dá para saber."""
    import re
    if re.search(r"[\u0600-\u06ff]", texto):
        return "ar"
    for faixa, cod in ((r"[\u0400-\u04ff]", "ru"), (r"[\u3040-\u30ff]", "ja"), (r"[\uac00-\ud7af]", "ko"), (r"[\u4e00-\u9fff]", "zh"),
                       (r"[\u0900-\u097f]", "hi"), (r"[\u0e00-\u0e7f]", "th"), (r"[\u0590-\u05ff]", "he"), (r"[\u0370-\u03ff]", "el")):
        if len(re.findall(faixa, texto)) > 20:
            return cod
    palavras = re.findall(r"[^\W\d_]+(?:'[^\W\d_]+)?", texto.lower())
    if len(palavras) < 15:
        return ""
    contagem = {c: sum(1 for w in palavras if w in set(l.split())) for c, l in _PALAVRAS.items()}
    melhor = max(contagem, key=contagem.get)
    return melhor if contagem[melhor] >= max(5, len(palavras) * 0.08) else ""


def _escrever(dados):
    _SAIDA.write(json.dumps(dados, ensure_ascii=False, default=str) + "\n")
    _SAIDA.flush()


# ---------------------------------------------------------------------------------------------
# Programas e configuração
# ---------------------------------------------------------------------------------------------
def _config():
    return cfg.ler_config()


def _carregar_programas(config):
    """Caminhos do ffmpeg, ffprobe e Deno: os guardados (rápido) ou a procura completa."""
    if ferramentas.carregar(config):
        return
    caminhos = dep.verificar(config)
    ferramentas.CAMINHOS.clear()
    ferramentas.CAMINHOS.update(caminhos)
    cfg.salvar_config(config)


def _idioma(codigo):
    """'pt-BR' -> 'pt' (o motor usa o idioma para preferir as legendas do site nesse idioma)."""
    i18n.configurar((codigo or "pt").split("-")[0])


# ---------------------------------------------------------------------------------------------
# Análise de links (guardada em disco para o download não extrair de novo)
# ---------------------------------------------------------------------------------------------
def _id_analise(url):
    return hashlib.sha1(url.encode("utf-8")).hexdigest()[:16]


def _guardar_analise(url, info):
    import yt_dlp
    ANALISES.mkdir(parents=True, exist_ok=True)
    ident = _id_analise(url)
    limpo = yt_dlp.YoutubeDL.sanitize_info(info)
    with open(ANALISES / f"{ident}.json", "w", encoding="utf-8") as f:
        json.dump(limpo, f, ensure_ascii=False)
    return ident


def _ler_analise(ident, url, config):
    """A análise guardada; mais velha que a validade (ou perdida), analisa de novo."""
    arq = ANALISES / f"{ident}.json" if ident else None
    if arq and arq.is_file() and time.time() - arq.stat().st_mtime < VALIDADE_ANALISE:
        with open(arq, encoding="utf-8") as f:
            return json.load(f)
    from videostudio.motor.download_motor import Analisador
    info = Analisador(ferramentas.ajustes(config)).analisar(url)
    _guardar_analise(url, info)
    return info


def _qualidades(info):
    from videostudio.motor import formatos as fm
    lista = []
    for o in fm.opcoes_video(info):
        lista.append({"altura": o["altura"], "hdr": o["hdr"], "fps": o.get("fps"), "rotulo": fm.descrever_video(o),
                      "tamanho": o.get("tamanho"), "tamanho_mp4": o.get("tamanho_mp4"), "reconverte_mp4": bool(o.get("reconverte_mp4"))})
    return lista


def _resumo_link(info, url):
    from videostudio.motor import download_motor as dm
    from videostudio.motor import formatos as fm
    r = dm.resumir(info)
    legendas = fm.legendas_disponiveis(info)
    return {
        "origem": "link", "url": r.get("url") or url, "titulo": r["titulo"], "canal": r["canal"], "site": r["site"],
        "duracao": r["duracao"], "data": r["data"], "miniatura": r["miniatura"], "ao_vivo": r["ao_vivo"],
        "so_audio": r["so_audio"], "qualidades": _qualidades(info) if not r["so_audio"] else [],
        "legendas": legendas, "youtube": dm.e_youtube(info), "capitulos": len(info.get("chapters") or []),
        "descricao": (info.get("description") or "")[:4000], "artista": info.get("artist") or info.get("creator") or "",
        "album": info.get("album") or "", "genero": (info.get("genres") or [info.get("genre")] or [None])[0] or "",
        "idioma": info.get("language") or "", "tamanho_audio": fm.tamanho_audio(info, "m4a"),
        "analise": _guardar_analise(url, info), "fotos": False,
    }


_ANALISADORES = []  # serviço: YoutubeDL de análise reaproveitados (cada um atende um link por vez)
_TRAVA_ANALISADORES = None


def _analisador(config):
    """Um analisador livre do conjunto (até 3), criado uma vez e reaproveitado entre links."""
    import threading
    from videostudio.motor.download_motor import Analisador
    global _TRAVA_ANALISADORES
    if _TRAVA_ANALISADORES is None:
        _TRAVA_ANALISADORES = threading.Lock()
    ajustes = ferramentas.ajustes(config)
    with _TRAVA_ANALISADORES:
        for a in _ANALISADORES:
            if a.ajustes.get("cookies") != ajustes.get("cookies") or a.ajustes.get("deno") != ajustes.get("deno"):
                a.ajustes = dict(ajustes)
                a._ydl = None
            if not a._trava.locked():
                return a
        if len(_ANALISADORES) < 3:
            a = Analisador(ajustes)
            _ANALISADORES.append(a)
            return a
        return _ANALISADORES[len(_ANALISADORES) and int(time.time() * 1000) % len(_ANALISADORES)]


def analisar(dados):
    from videostudio.motor import download_motor as dm
    config = _config()
    if dados.get("cookies") is not None:
        config["cookies"] = dados.get("cookies") or None
    _carregar_programas(config)
    url = dados["url"].strip()
    if url.lower().startswith("www."):
        url = "https://" + url
    try:
        info = _analisador(config).analisar(url)
    except dm.DownloadErro as e:
        # Posts só com fotos (Instagram, X): o yt-dlp não acha vídeo, mas o gallery-dl pode baixar as imagens
        if e.codigo in ("err_unsupported", "err_no_output") and any(s in url for s in ("instagram.", "x.com", "twitter.", "reddit.", "tumblr.", "pinterest.")):
            return {"ok": True, "itens": [{"origem": "link", "url": url, "titulo": dm.site(url), "canal": "", "site": dm.site(url),
                                           "duracao": None, "miniatura": None, "so_audio": False, "qualidades": [], "legendas": {},
                                           "fotos": True}]}
        return {"ok": False, "code": e.codigo, "error": e.resumo, "details": e.detalhe}
    if dm.e_playlist(info):
        entradas = dm.entradas(info)
        if not entradas:
            return {"ok": False, "code": "err_empty_playlist"}
        titulo = info.get("title") or dm.site(info)
        itens = []
        for e in entradas[:500]:
            mini = None
            if e.get("id") and dm.e_youtube(info):
                mini = f"https://i.ytimg.com/vi/{e['id']}/hqdefault.jpg"
            itens.append({"origem": "link", "url": e["url"], "titulo": e["titulo"], "canal": e.get("canal") or "",
                          "site": dm.site(e["url"]) or dm.site(info), "duracao": e.get("duracao"), "miniatura": mini,
                          "raso": True, "playlist": titulo, "so_audio": False, "qualidades": [], "legendas": {}})
        return {"ok": True, "playlist": titulo, "itens": itens}
    return {"ok": True, "itens": [_resumo_link(info, url)]}


# ---------------------------------------------------------------------------------------------
# Arquivos do computador
# ---------------------------------------------------------------------------------------------
def _data_url(caminho, largura=640):
    """Imagem reduzida em JPEG, como data URL (a interface mostra e tira a cor do card dela)."""
    from PIL import Image
    with Image.open(caminho) as img:
        img = img.convert("RGB")
        img.thumbnail((largura, largura))
        buf = io.BytesIO()
        img.save(buf, "JPEG", quality=82)
    return "data:image/jpeg;base64," + base64.b64encode(buf.getvalue()).decode("ascii")


def _miniatura_do_arquivo(caminho, sonda, bins):
    """Capa embutida (áudio) ou um quadro do meio do vídeo."""
    import subprocess
    from videostudio.motor import midia_motor as mm
    MINIATURAS.mkdir(parents=True, exist_ok=True)
    chave = hashlib.sha1(f"{caminho}|{os.path.getmtime(caminho)}".encode("utf-8")).hexdigest()[:16]
    destino = MINIATURAS / f"arq_{chave}.jpg"
    if not destino.is_file():
        try:
            if not mm.capa_do_arquivo(caminho, str(destino), bins, sonda):
                if not sonda.get("vcodec"):
                    return None
                meio = max(0.0, (sonda.get("duracao") or 0) * 0.4)
                subprocess.run([bins["ffmpeg"], "-hide_banner", "-loglevel", "error", "-y", "-ss", f"{meio:.2f}", "-i", str(caminho),
                                "-frames:v", "1", "-vf", "scale=640:-2", str(destino)], capture_output=True, timeout=60,
                               **({"creationflags": 0x08000000} if os.name == "nt" else {}))
        except Exception:  # noqa: BLE001 - sem miniatura o card usa a capa genérica
            return None
    if not destino.is_file():
        return None
    try:
        return _data_url(destino)
    except Exception:  # noqa: BLE001
        return None


def arquivo(dados):
    from videostudio.motor import acoes as cat
    from videostudio.motor import midia_motor as mm
    from videostudio.motor import transcricao_motor as tm
    config = _config()
    _carregar_programas(config)
    caminho = str(Path(dados["caminho"]).resolve())
    if os.path.isdir(caminho):
        return {"ok": False, "code": "err_is_folder", "args": [os.path.basename(caminho)]}
    if not os.path.isfile(caminho):
        return {"ok": False, "code": "err_unreadable"}
    p = Path(caminho)
    tipo = cat.tipo_do_arquivo(caminho)
    if p.suffix.lower() in cat.EXT_LEGENDA:
        trechos = tm.ler_legenda(p)
        if not trechos:
            return {"ok": False, "code": "err_empty_subtitles"}
        return {"ok": True, "item": {"origem": "arquivo", "caminho": caminho, "titulo": p.stem, "canal": "", "tipo": "legenda",
                                     "duracao": trechos[-1][1], "tamanho": p.stat().st_size, "falas": len(trechos),
                                     "idioma": idioma_do_texto(" ".join(str(t[2]) for t in trechos[:400])),
                                     "extensao": p.suffix.lstrip(".").lower(), "miniatura": None}}
    try:
        sonda = mm.sondar(caminho, ferramentas.CAMINHOS.get("ffprobe"))
    except mm.MidiaErro as e:
        return {"ok": False, "code": e.codigo, "details": e.detalhe}
    if tipo == "outro":
        tipo = "video" if sonda.get("vcodec") else "audio" if sonda.get("acodec") else "outro"
    if tipo == "video" and not sonda.get("vcodec"):
        tipo = "audio"
    tags = sonda.get("tags") or {}
    return {"ok": True, "item": {
        "origem": "arquivo", "caminho": caminho, "titulo": tags.get("title") or p.stem, "canal": tags.get("artist") or "",
        "album": tags.get("album") or "", "genero": tags.get("genre") or "", "data": tags.get("date") or "",
        "descricao": tags.get("comment") or tags.get("description") or "", "tipo": tipo, "duracao": sonda.get("duracao"),
        "tamanho": sonda.get("tamanho"), "vcodec": sonda.get("vcodec"), "acodec": sonda.get("acodec"),
        "altura": sonda.get("altura"), "largura": sonda.get("largura"), "fps": sonda.get("fps"),
        "capitulos": len(sonda.get("capitulos") or []), "extensao": p.suffix.lstrip(".").lower(),
        "miniatura": _miniatura_do_arquivo(caminho, sonda, ferramentas.bins()),
    }}


# ---------------------------------------------------------------------------------------------
# Itens no formato dos fluxos do terminal
# ---------------------------------------------------------------------------------------------
def _item_do_pedido(item, config):
    """O item que os fluxos (fluxos/*.py) esperam, montado a partir do que a interface manda."""
    from videostudio import entradas
    from videostudio.motor import download_motor as dm
    if item.get("origem") == "link":
        if item.get("fotos"):
            novo = entradas._novo("link", url=item["url"], info={}, resumo={"titulo": item.get("titulo") or dm.site(item["url"]),
                                                                           "url": item["url"], "site": dm.site(item["url"])})
            return novo
        info = _ler_analise(item.get("analise") or _id_analise(item["url"]), item["url"], config)
        if dm.e_playlist(info):  # item raso de playlist cujo link é a própria lista: não acontece; por garantia
            raise dm.DownloadErro("err_unsupported")
        novo = entradas._novo("link", url=item["url"], info=info, resumo=dm.resumir(info))
        if item.get("playlist"):
            novo["playlist"] = item["playlist"]
        return novo
    caminho = item["caminho"]
    if Path(caminho).suffix.lower() in (".srt", ".vtt", ".lrc"):
        return entradas.analisar_legenda(caminho)
    return entradas.analisar_arquivo(caminho, config)


def _opcoes(acao, item, opcoes):
    """Respostas das tags -> opções dos fluxos (o mesmo dicionário que o terminal monta com as perguntas)."""
    op = {k: v for k, v in (opcoes or {}).items() if v is not None}
    if op.get("tamanho_alvo") not in (None, "outro"):
        op["tamanho_alvo_mb"] = float(op["tamanho_alvo"])
    if op.get("tamanho_alvo") == "outro" and op.get("tamanho_alvo_mb"):
        op["tamanho_alvo_mb"] = float(op["tamanho_alvo_mb"])
    if acao in ("transcrever", "gerar_legendas", "traduzir_legendas", "baixar_legendas"):
        op.setdefault("motor_traducao", "google")
    if acao == "baixar_legendas" and op.get("idioma_legenda") == "__ia__":
        op.pop("idioma_legenda", None)
        op["gerar_ia"] = True
    return op


# ---------------------------------------------------------------------------------------------
# Previsões
# ---------------------------------------------------------------------------------------------
def prever(dados):
    from videostudio import fluxos
    from videostudio.motor import previsoes as pv
    config = _config()
    _carregar_programas(config)
    acao = dados["acao"]
    item = _item_do_pedido(dados["item"], config)
    op = _opcoes(acao, item, dados.get("opcoes"))
    modulo = fluxos.modulo(acao)
    sonda = item.get("sonda") or {}
    item_prev = {"info": item.get("info"), "duracao": (item.get("resumo") or {}).get("duracao"), "origem": item["origem"],
                 "tamanho": sonda.get("tamanho"), "vcodec": sonda.get("vcodec"), "legenda": sonda.get("legenda"),
                 "extensao": Path(item["caminho"]).suffix.lstrip(".").lower() if item.get("caminho") else None,
                 "tem_video": bool(sonda.get("vcodec")) if item["origem"] == "arquivo" else not (item.get("resumo") or {}).get("so_audio")}
    op_prev = modulo.opcoes_para_previsao(acao, item, op) if hasattr(modulo, "opcoes_para_previsao") else dict(op)
    p = pv.prever(acao, item_prev, op_prev, config.get("historico"), config.get("acelerador"))
    nome, ext = modulo.saida(acao, item, op)
    pasta = dados.get("pasta") or cfg.pasta_padrao()
    livre = sistema.espaco_livre(pasta) if os.path.isdir(pasta) else sistema.espaco_livre(str(Path(pasta).anchor or "."))
    return {"ok": True, "previsao": p, "nome": f"{sistema.nome_seguro(nome)}.{ext}" if ext else sistema.nome_seguro(nome),
            "pasta": pasta, "livre": livre, "simultaneos": int(config.get("simultaneos") or 3)}


# ---------------------------------------------------------------------------------------------
# Trabalho
# ---------------------------------------------------------------------------------------------
class _Parar:
    """O mesmo objeto que a fila do terminal passa aos fluxos. Aqui, parar é encerrar o processo (o servidor
    faz isso), então o evento nunca é marcado: os .part ficam e o download continua de onde parou."""

    def __init__(self):
        import threading
        self.evento = threading.Event()
        self.modo = None


def _registrar_medidas(config, resultado):
    from videostudio.motor import previsoes as pv
    hist = config.setdefault("historico", {})
    if resultado.get("bytes_baixados") and (resultado.get("segundos_download") or 0) >= 2 and resultado["bytes_baixados"] >= 1048576:
        pv.registrar(hist, "download_bps", resultado["bytes_baixados"] / resultado["segundos_download"])
    for chave, valor in (resultado.get("medidas") or {}).items():
        pv.registrar(hist, chave, valor)
    cfg.salvar_config(config)


def _codigo_do_erro(e):
    return getattr(e, "codigo", None) or "err_unknown"


# Cada pedido (mesma origem, ação, opções e pasta) tem uma ficha com o nome do arquivo que ele gera. Sem ela, continuar um
# trabalho interrompido depois de o arquivo ser gravado baixava tudo de novo como "nome (2)".
FICHAS = Path(cfg.pasta_cache()) / "pedidos"


def _ficha(pedido, acao, pasta):
    item = pedido["item"]
    origem = item.get("url") or item.get("caminho") or ""
    marca = []
    if not item.get("url") and os.path.isfile(origem):  # arquivo do computador: se ele mudou, é outro pedido
        st = os.stat(origem)
        marca = [st.st_size, int(st.st_mtime)]
    chave = json.dumps([acao, origem, marca, pedido.get("opcoes"), os.path.normcase(os.path.abspath(pasta)), pedido.get("nome")],
                       sort_keys=True, ensure_ascii=False, default=str)
    return FICHAS / (hashlib.sha1(chave.encode("utf-8")).hexdigest()[:20] + ".json")


def _ler_ficha(ficha):
    try:
        return json.loads(ficha.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}


def _gravar_ficha(ficha, **dados):
    try:
        ficha.parent.mkdir(parents=True, exist_ok=True)
        ficha.write_text(json.dumps(dados, ensure_ascii=False), encoding="utf-8")
        limite = time.time() - 60 * 86400
        for velha in ficha.parent.glob("*.json"):
            if velha.stat().st_mtime < limite:
                velha.unlink()
    except OSError:
        pass


def _ja_pronto(feito):
    """Os arquivos de um pedido concluído, se todos continuam lá e inteiros (mesmo tamanho)."""
    tamanhos = feito.get("tamanhos") or {}
    try:
        return bool(tamanhos) and all(os.path.getsize(a) == n for a, n in tamanhos.items())
    except OSError:
        return False


def trabalho(caminho_pedido):
    from videostudio import biblioteca, fluxos
    from videostudio.fluxos import comum
    with open(caminho_pedido, encoding="utf-8") as f:
        pedido = json.load(f)
    _idioma(pedido.get("idioma"))
    config = _config()
    if pedido.get("simultaneos"):
        config["simultaneos"] = pedido["simultaneos"]
    if pedido.get("cookies") is not None:
        config["cookies"] = pedido.get("cookies") or None
    _carregar_programas(config)
    if not ferramentas.CAMINHOS.get("ffmpeg"):
        _escrever({"type": "error", "code": "err_ffmpeg"})
        return 1
    acao = pedido["acao"]
    pasta = pedido.get("pasta") or cfg.pasta_padrao()
    os.makedirs(pasta, exist_ok=True)
    if not sistema.pasta_gravavel(pasta):
        _escrever({"type": "error", "code": "err_folder_not_writable", "args": [pasta]})
        return 1
    emitir = _escrever
    inicio = time.time()
    ficha = _ficha(pedido, acao, pasta)
    feito = _ler_ficha(ficha)
    if not pedido.get("substituir") and _ja_pronto(feito):
        emitir({"type": "done", "paths": list(feito["tamanhos"]), "principal": feito.get("principal"), "avisos": [], "pulado": True,
                "motivo": "dl_already", "segundos": 0, "tamanhos": feito["tamanhos"], "acao": acao})
        return 0
    try:
        emitir({"type": "stage", "code": "analyzing_item"})
        item = _item_do_pedido(pedido["item"], config)
        op = _opcoes(acao, item, pedido.get("opcoes"))
        if any(op.get(k) for k in ("formato_video", "formato_destino")) or acao in ("comprimir", "cortar", "gif", "gerar_legendas"):
            if not config.get("acelerador"):
                from videostudio.motor.midia_motor import detectar_acelerador
                config["acelerador"] = detectar_acelerador(ferramentas.CAMINHOS["ffmpeg"])
                cfg.salvar_config(config)
        ctx = comum.Contexto(config, pasta, sem_perguntas=True)
        modulo = fluxos.modulo(acao)
        if acao == "baixar_video" and (item.get("resumo") or {}).get("so_audio"):
            acao, modulo = "baixar_audio", fluxos.modulo("baixar_audio")
        # Nome do arquivo: o título (ou o editado), sem repetir um arquivo que já está na pasta
        nome, ext = modulo.saida(acao, item, op)
        nome = sistema.nome_seguro(pedido.get("nome") or nome)
        retomando = bool(feito.get("nome")) and not feito.get("tamanhos") and feito.get("ext") == ext
        if retomando:
            nome = feito["nome"]  # o mesmo pedido parou no meio: continua no mesmo arquivo
        elif ext and not pedido.get("substituir"):
            nome = sistema.nome_livre(pasta, nome, ext)
        op["_nome"] = nome
        op["_substituir"] = bool(pedido.get("substituir")) or bool(retomando and ext and (Path(pasta) / f"{nome}.{ext}").exists())
        _gravar_ficha(ficha, nome=nome, ext=ext)
        resultado = modulo.executar_item(acao, item, op, ctx, emitir, _Parar()) or {}
    except Exception as e:  # noqa: BLE001 - qualquer falha vira um evento de erro com código
        codigo = _codigo_do_erro(e)
        detalhe = getattr(e, "detalhe", "") or ""
        if codigo == "err_unknown":
            detalhe = traceback.format_exc()[-3000:]
        emitir({"type": "error", "code": codigo, "error": getattr(e, "resumo", "") or str(e)[:300], "details": detalhe[-3000:]})
        return 1
    arquivos = [a for a in (resultado.get("arquivos") or []) if a and os.path.exists(a)]
    principal = resultado.get("principal") if resultado.get("principal") in arquivos else (arquivos[0] if arquivos else None)
    try:
        _registrar_medidas(config, resultado)
    except Exception:  # noqa: BLE001
        pass
    if arquivos:
        try:  # a biblioteca do terminal também fica sabendo (as duas versões leem o mesmo arquivo)
            biblioteca.adicionar(arquivos, titulo=(item.get("resumo") or {}).get("titulo"), origem=item.get("url") or item.get("caminho"),
                                 acao=acao, duracao=(item.get("resumo") or {}).get("duracao"))
        except Exception:  # noqa: BLE001
            pass
    tamanhos = {a: os.path.getsize(a) for a in arquivos if os.path.isfile(a)}
    _gravar_ficha(ficha, nome=nome, ext=ext, principal=principal, tamanhos=tamanhos)
    emitir({"type": "done", "paths": arquivos, "principal": principal, "avisos": resultado.get("avisos") or [],
            "pulado": bool(resultado.get("pulado")), "motivo": resultado.get("motivo"), "segundos": time.time() - inicio,
            "tamanhos": tamanhos, "acao": acao})
    return 0


# ---------------------------------------------------------------------------------------------
# Componentes, programas e metadados
# ---------------------------------------------------------------------------------------------
COMPONENTES = {"transcricao": ("faster_whisper", ["faster-whisper"]), "imagens": ("gallery_dl", ["gallery-dl"])}


def componentes(_dados):
    import importlib.util
    config = _config()
    _carregar_programas(config)
    r = {nome: {"installed": importlib.util.find_spec(mod) is not None} for nome, (mod, _) in COMPONENTES.items()}
    r["ffmpeg"] = {"installed": bool(ferramentas.CAMINHOS.get("ffmpeg") and ferramentas.CAMINHOS.get("ffprobe"))}
    r["deno"] = {"installed": bool(ferramentas.CAMINHOS.get("deno"))}
    r["ytdlp"] = {"installed": importlib.util.find_spec("yt_dlp") is not None}
    try:
        from videostudio.motor.download_motor import versao
        r["ytdlp"]["version"] = versao()
    except Exception:  # noqa: BLE001
        pass
    return {"ok": True, **r}


def instalar_componente(dados):
    mod, pacotes = COMPONENTES[dados["nome"]]
    ok = dep.instalar(pacotes, silencioso=True)
    import importlib.util
    return {"ok": bool(ok and importlib.util.find_spec(mod) is not None)}


def instalar_ferramenta(dados):
    nome = "deno" if dados.get("nome") == "deno" else "ffmpeg"
    ok = dep.instalar_ferramenta(nome)
    config = _config()
    caminhos = dep.verificar(config)
    cfg.salvar_config(config)
    return {"ok": bool(ok and caminhos.get(nome))}


def metadados(dados):
    from videostudio.motor import midia_motor as mm
    config = _config()
    _carregar_programas(config)
    sonda = mm.sondar(dados["caminho"], ferramentas.CAMINHOS.get("ffprobe"))
    return {"ok": True, "campos": mm.campos_do_arquivo(sonda), "capitulos": sonda.get("capitulos") or [],
            "duracao": sonda.get("duracao")}


def gravar_metadados(dados):
    """Os campos novos numa cópia do arquivo (ou no próprio), sem reconverter o vídeo ou o áudio."""
    import shutil
    from videostudio.motor import midia_motor as mm
    config = _config()
    _carregar_programas(config)
    origem = dados["caminho"]
    destino = dados.get("saida") or origem
    if destino != origem:
        shutil.copy2(origem, destino)
    capa = dados.get("capa")
    if capa and capa.startswith("data:image"):
        MINIATURAS.mkdir(parents=True, exist_ok=True)
        arq = MINIATURAS / f"capa_{int(time.time() * 1000)}.jpg"
        arq.write_bytes(base64.b64decode(capa.split(",", 1)[1]))
        capa = str(arq)
    mm.escrever_metadados(destino, ferramentas.bins(), campos=dados.get("campos") or {}, capa=capa or None,
                          capitulos=dados.get("capitulos"))
    return {"ok": True, "path": destino}


def pasta_padrao(_dados):
    pasta = cfg.pasta_padrao()
    os.makedirs(pasta, exist_ok=True)
    return {"ok": True, "path": pasta}


COMANDOS = {"pasta_padrao": pasta_padrao, "analisar": analisar, "arquivo": arquivo, "prever": prever, "componentes": componentes,
            "instalar_componente": instalar_componente, "instalar_ferramenta": instalar_ferramenta,
            "metadados": metadados, "gravar_metadados": gravar_metadados}


def _executar(funcao, dados):
    try:
        return funcao(dados)
    except Exception as e:  # noqa: BLE001
        return {"ok": False, "code": getattr(e, "codigo", None) or "err_unknown", "error": str(e)[:300],
                "details": getattr(e, "detalhe", "") or traceback.format_exc()[-2000:]}


def servico():
    """Fica aberto junto com o servidor: lê pedidos {id, comando, dados} (um por linha) e responde {id, resposta}.
    Cada pedido roda numa thread, então vários links são analisados ao mesmo tempo, e o yt-dlp, já carregado,
    não é importado de novo a cada pedido (os pedidos rápidos respondem em décimos de segundo)."""
    import threading
    from concurrent.futures import ThreadPoolExecutor
    trava = threading.Lock()
    pool = ThreadPoolExecutor(max_workers=6)

    def responder(ident, resposta):
        with trava:
            _escrever({"id": ident, "resposta": resposta})

    def atender(pedido):
        funcao = COMANDOS.get(pedido.get("comando"))
        resposta = _executar(funcao, pedido.get("dados") or {}) if funcao else {"ok": False, "error": "comando desconhecido"}
        responder(pedido.get("id"), resposta)

    # Carrega o que é lento uma vez, já na abertura
    try:
        _carregar_programas(_config())
        import yt_dlp  # noqa: F401
    except Exception:  # noqa: BLE001
        pass
    _escrever({"pronto": True})
    entrada = io.TextIOWrapper(sys.stdin.buffer, encoding="utf-8")
    for linha in entrada:
        linha = linha.strip()
        if not linha:
            continue
        try:
            pedido = json.loads(linha)
        except ValueError:
            continue
        pool.submit(atender, pedido)
    return 0


def main(argv=None):
    argv = list(sys.argv[1:] if argv is None else argv)
    if not argv:
        _escrever({"ok": False, "error": "comando ausente"})
        return 2
    comando = argv[0]
    if comando == "servico":
        return servico()
    if comando == "trabalho":
        try:
            return trabalho(argv[1])
        except Exception as e:  # noqa: BLE001
            _escrever({"type": "error", "code": "err_unknown", "error": str(e)[:300], "details": traceback.format_exc()[-3000:]})
            return 1
    funcao = COMANDOS.get(comando)
    if not funcao:
        _escrever({"ok": False, "error": f"comando desconhecido: {comando}"})
        return 2
    try:
        dados = json.loads(argv[1]) if len(argv) > 1 and argv[1].strip().startswith("{") else (
            json.loads(Path(argv[1]).read_text(encoding="utf-8")) if len(argv) > 1 else {})
        _escrever(funcao(dados))
        return 0
    except Exception as e:  # noqa: BLE001
        _escrever({"ok": False, "code": getattr(e, "codigo", None) or "err_unknown", "error": str(e)[:300],
                   "details": getattr(e, "detalhe", "") or traceback.format_exc()[-2000:]})
        return 1


if __name__ == "__main__":
    sys.exit(main())
