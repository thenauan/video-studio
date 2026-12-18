"""Editor de metadados: os mesmos campos do editor da versão com interface.

Um menu com setas, com o valor atual ao lado de cada nome; escolher um campo pede o novo valor com o atual já
preenchido. A capa aceita a miniatura do site (no áudio, recortada em quadrado), a capa genérica, uma imagem do computador, a
imagem copiada ou um link da web; os capítulos aparecem como
lista de tempo e nome. "Pronto" volta ao cartão, já com os dados novos. Tudo é gravado sem reconverter.
"""
import os

from videostudio import sistema, ui
from videostudio.i18n import t

CAMPOS = ["titulo", "nome", "artista", "album", "faixa", "data", "genero", "idioma", "descricao"]


def _valor(v, n=40):
    return ui.cortar(str(v).replace("\n", " "), n) if v not in (None, "") else "—"


def _tempo_cap(seg):
    return ui.duracao(seg) if seg else "0:00"


def editar_capitulos(capitulos):
    """Lista de tempo e nome: editar, apagar ou adicionar."""
    from videostudio.fluxos.comum import ler_tempo
    caps = [dict(c) for c in (capitulos or [])]
    while True:
        caps.sort(key=lambda c: c.get("start_time") or 0)
        opcoes = [(f"{_tempo_cap(c.get('start_time')).rjust(8)}  {ui.cortar(c.get('title') or '', 50)}", k) for k, c in enumerate(caps)]
        opcoes += [(t("chapters_add"), "add"), (t("chapters_clear"), "clear"), (t("done_word"), "ok")]
        escolha = ui.menu(t("chapters_q", n=len(caps)), opcoes, padrao="ok")
        if escolha == "ok":
            return caps
        if escolha == "clear":
            caps = []
            continue
        atual = caps[escolha] if escolha != "add" else {"start_time": (caps[-1]["start_time"] + 60) if caps else 0, "title": ""}
        if escolha != "add":
            acao = ui.menu(ui.cortar(atual.get("title") or "", 60), [(t("chapters_edit"), "editar"), (t("chapters_remove"), "apagar"),
                                                                    (t("back"), "voltar")], padrao="editar")
            if acao == "apagar":
                caps.pop(escolha)
                continue
            if acao == "voltar":
                continue
        try:
            inicio = ler_tempo(ui.perguntar(t("chapters_time"), _tempo_cap(atual.get("start_time")))) or 0.0
        except ValueError:
            ui.falha(t("err_time_format"))
            continue
        titulo = ui.perguntar(t("chapters_name"), atual.get("title") or "")
        novo = {"start_time": inicio, "end_time": None, "title": titulo}
        if escolha == "add":
            caps.append(novo)
        else:
            caps[escolha] = novo


def _rotulo_capa(capa):
    return {"site": t("cover_site"), "site_inteira": t("cover_site_full"), "generica": t("cover_generic"),
            None: t("cover_keep")}.get(capa) or os.path.basename(capa)


def _pasta_capas():
    from videostudio.config import pasta_cache
    pasta = os.path.join(pasta_cache(), "capas_escolhidas")
    os.makedirs(pasta, exist_ok=True)
    return pasta


def escolher_capa(capa, tem_miniatura=False, audio=False, titulo="", artista="", midia=None):
    """Miniatura do vídeo (quadrada ou inteira), capa genérica, imagem do computador, imagem copiada ou link da
    web. Devolve "site", "site_inteira", "generica" ou o caminho de uma imagem."""
    import time
    from videostudio.motor import capas
    escolhas = []
    if tem_miniatura:
        if audio:
            escolhas += [(t("cover_site_square"), "site"), (t("cover_site_full"), "site_inteira")]
        else:
            escolhas.append((t("cover_site"), "site"))
    escolhas += [(t("cover_generic"), "generica"), (t("cover_path"), "caminho"), (t("cover_clipboard"), "colar"),
                 (t("cover_web"), "web"), (t("back"), "voltar")]
    while True:
        como = ui.menu(t("meta_capa"), escolhas, legendas="capa")
        destino = os.path.join(_pasta_capas(), f"capa_{int(time.time() * 1000)}.jpg")
        try:
            if como in ("site", "site_inteira", "voltar"):
                return capa if como == "voltar" else como
            if como == "generica":
                if titulo:  # mostra como vai ficar
                    from videostudio import ferramentas
                    caminho = ui.aguarde(t("cover_making"), capas.gerar_arquivo, destino, titulo, artista,
                                         "audio" if audio else "video", midia, ferramentas.CAMINHOS.get("ffmpeg"))
                    _mostrar(caminho)
                return "generica"
            if como == "caminho":
                from videostudio.entradas import separar
                p = (separar(ui.perguntar(t("cover_prompt"))) or [""])[0]
                if os.path.isfile(p) and p.lower().endswith(capas.EXT_IMAGEM):
                    return p
                ui.falha(t("err_cover_path"))
            elif como == "colar":
                caminho = capas.da_area_de_transferencia(destino)
                _mostrar(caminho)
                return caminho
            elif como == "web":
                url = ui.perguntar(t("cover_web_prompt")).strip()
                if url:
                    caminho = ui.aguarde(t("cover_downloading"), capas.da_web, url, destino)
                    _mostrar(caminho)
                    return caminho
        except capas.CapaErro as e:
            ui.falha(t(e.codigo))


def _mostrar(caminho):
    """A capa escolhida aparece no terminal (quando ele desenha imagens)."""
    imagem = ui.imagem(caminho, 24)
    if imagem is not None:
        ui.cartao(t("meta_capa"), [(t("card_file"), os.path.basename(caminho))], imagem=imagem)
    else:
        ui.ok(t("cover_ready", name=os.path.basename(caminho)))


def editar(campos, capa=None, capitulos=None, tem_miniatura=False, com_nome=True, audio=False, midia=None):
    """Devolve (campos, capa, capitulos) editados. capa: None (manter), "site", "site_inteira", "generica" ou um caminho."""
    campos = dict(campos)
    capitulos_editados = None
    while True:
        lista = [c for c in CAMPOS if com_nome or c != "nome"]
        opcoes = [(f"{t('meta_' + c).ljust(16)} {_valor(campos.get(c))}", c) for c in lista]
        rotulo_capa = t("cover_site_square") if capa == "site" and audio else _rotulo_capa(capa)
        opcoes.append((f"{t('meta_capa').ljust(16)} {rotulo_capa}", "capa"))
        n_caps = len(capitulos_editados if capitulos_editados is not None else capitulos or [])
        opcoes.append((f"{t('meta_capitulos').ljust(16)} {n_caps}", "capitulos"))
        opcoes.append((t("done_word"), "pronto"))
        escolha = ui.menu(t("meta_q"), opcoes, padrao="pronto")
        if escolha == "pronto":
            return campos, capa, capitulos_editados
        if escolha == "capa":
            capa = escolher_capa(capa, tem_miniatura, audio, campos.get("titulo") or "", campos.get("artista") or "", midia)
        elif escolha == "capitulos":
            capitulos_editados = editar_capitulos(capitulos_editados if capitulos_editados is not None else capitulos)
        else:
            novo = ui.perguntar(t("meta_" + escolha), campos.get(escolha) or "")
            campos[escolha] = sistema.nome_seguro(novo) if escolha == "nome" else novo


def campos_da_info(info, nome):
    data = info.get("release_date") or info.get("upload_date") or ""
    if len(data) == 8:
        data = f"{data[:4]}-{data[4:6]}-{data[6:]}"
    return {"titulo": info.get("track") or info.get("title") or "", "nome": nome,
            "artista": info.get("artist") or info.get("creator") or info.get("channel") or info.get("uploader") or "",
            "album": info.get("album") or "", "faixa": str(info.get("track_number") or ""), "data": data,
            "genero": info.get("genre") or "", "idioma": info.get("language") or "", "descricao": (info.get("description") or "")[:2000]}


def editar_item(item, op, config, acao=None):
    """Metadados de um item que ainda vai ser baixado: vão junto no mesmo processamento."""
    info = item.get("info") or {}
    atuais = {**campos_da_info(info, op.get("_nome") or ""), **(op.get("metadados") or {})}
    if op.get("_nome"):
        atuais["nome"] = op["_nome"]
    caps = op.get("capitulos_editados") if op.get("capitulos_editados") is not None else info.get("chapters") or []
    audio = acao == "baixar_audio" or (op.get("formato_audio") and not op.get("formato_video"))
    campos, capa, capitulos = editar(atuais, op.get("capa", "site"), caps, tem_miniatura=bool(info.get("thumbnails")),
                                     audio=bool(audio))
    if campos.get("nome"):
        op["_nome"] = campos["nome"]
    op["metadados"] = {k: v for k, v in campos.items() if k != "nome" and v != (campos_da_info(info, "").get(k))}
    op["capa"] = capa
    if capitulos is not None:
        op["capitulos_editados"] = capitulos
    op["metadados_editados"] = bool(op["metadados"] or capitulos is not None or capa not in ("site", None))
