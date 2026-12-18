"""Biblioteca: tudo o que o app criou, no mesmo arquivo da versão com interface (biblioteca.json na pasta de dados).

No terminal, "Biblioteca" lista os itens por aba (Mídias, Vídeos, Áudios, Imagens, Textos) e ordem, e cada item
tem abrir, mostrar na pasta, editar metadados, processar de novo e excluir.
"""
import json
import os
import threading
import time
import uuid
from pathlib import Path

from videostudio.config import pasta_dados
from videostudio.motor.acoes import ACOES, ORDEM, tipo_do_arquivo

_trava = threading.Lock()
ABAS = [("todos", "lib_tab_all"), ("video", "lib_tab_videos"), ("audio", "lib_tab_audios"), ("imagem", "lib_tab_images"),
        ("texto", "lib_tab_texts")]
ORDENS = [("recentes", "lib_order_recent"), ("nome", "lib_order_name"), ("tamanho", "lib_order_size")]


def _arquivo():
    return Path(pasta_dados()) / "biblioteca.json"


def ler():
    try:
        dados = json.loads(_arquivo().read_text(encoding="utf-8"))
        return dados if isinstance(dados, list) else []
    except (OSError, ValueError):
        return []


def _gravar(lista):
    try:
        _arquivo().parent.mkdir(parents=True, exist_ok=True)
        tmp = _arquivo().with_suffix(".tmp")
        tmp.write_text(json.dumps(lista, ensure_ascii=False, indent=1), encoding="utf-8")
        os.replace(tmp, _arquivo())
    except OSError:
        pass


def adicionar(caminhos, titulo=None, origem=None, acao=None, duracao=None):
    """Registra os arquivos criados (o mesmo arquivo substituído não vira item repetido)."""
    with _trava:
        lista = ler()
        for c in caminhos:
            c = os.path.abspath(c)
            if not os.path.isfile(c):
                continue
            lista = [i for i in lista if os.path.normcase(i.get("caminho", "")) != os.path.normcase(c)]
            lista.append({"id": uuid.uuid4().hex[:12], "caminho": c, "titulo": titulo or Path(c).stem,
                          "tipo": tipo_do_arquivo(c), "origem": origem, "acao": acao, "data": time.time(),
                          "tamanho": os.path.getsize(c), "duracao": duracao})
        _gravar(lista)


def remover(ident, apagar_arquivo=False):
    with _trava:
        lista = ler()
        item = next((i for i in lista if i["id"] == ident), None)
        if item and apagar_arquivo:
            try:
                os.remove(item["caminho"])
            except OSError:
                pass
        _gravar([i for i in lista if i["id"] != ident])


def atualizar(ident, **dados):
    with _trava:
        lista = ler()
        for i in lista:
            if i["id"] == ident:
                i.update(dados)
        _gravar(lista)


def listar(aba="todos", ordem="recentes"):
    """Itens que ainda existem no disco (os apagados por fora somem da lista)."""
    lista = [i for i in ler() if os.path.isfile(i.get("caminho", ""))]
    if aba != "todos":
        lista = [i for i in lista if i.get("tipo") == aba]
    if ordem == "nome":
        lista.sort(key=lambda i: (i.get("titulo") or "").lower())
    elif ordem == "tamanho":
        lista.sort(key=lambda i: i.get("tamanho") or 0, reverse=True)
    else:
        lista.sort(key=lambda i: i.get("data") or 0, reverse=True)
    return lista


def acoes_para(caminho):
    """Ações que aceitam este arquivo (processar de novo)."""
    tipo = tipo_do_arquivo(caminho)
    if tipo not in ("video", "audio"):
        return []
    acoes = [a for a in ORDEM if "arquivo" in ACOES[a]["entrada"]]
    if tipo == "audio":
        acoes = [a for a in acoes if a not in ("gif", "comprimir")]
    return acoes


# ---------------------------------------------------------------------------------------------
# Tela
# ---------------------------------------------------------------------------------------------
def tela(config):
    """Devolve (ação, caminho) quando o usuário pede para processar um item de novo; senão None."""
    from videostudio import sistema, ui
    from videostudio.config import salvar_config
    from videostudio.i18n import t
    aba = config.get("biblioteca_aba", "todos")
    ordem = config.get("biblioteca_ordem", "recentes")
    while True:
        ui.secao(t("menu_library"), "biblioteca")
        itens = listar(aba, ordem)
        nome_aba = t(dict(ABAS)[aba])
        opcoes = [(f"{ui.emoji_opcao(i.get('tipo')) if ui.EMOJI and ui.emoji_opcao(i.get('tipo')) else ui.ICONE['item']} {ui.cortar(i['titulo'], ui.largura() - 26)}  " + ui.suave(ui.tamanho(i.get('tamanho'))),
                   i["id"]) for i in itens[:200]]
        if not itens:
            ui.info(t("lib_empty"))
        opcoes += [(t("lib_change_tab", tab=nome_aba), "_aba"), (t("lib_change_order", order=t(dict(ORDENS)[ordem])), "_ordem"),
                   (t("back"), "_voltar")]
        escolha = ui.menu(t("lib_q", tab=nome_aba, n=len(itens)), opcoes, padrao=opcoes[0][1])
        if escolha == "_voltar":
            return None
        if escolha == "_aba":
            aba = ui.menu(t("lib_tab_q"), [(t(r), v) for v, r in ABAS], padrao=aba)
            config["biblioteca_aba"] = aba
            salvar_config(config)
            continue
        if escolha == "_ordem":
            ordem = ui.menu(t("lib_order_q"), [(t(r), v) for v, r in ORDENS], padrao=ordem)
            config["biblioteca_ordem"] = ordem
            salvar_config(config)
            continue
        item = next(i for i in itens if i["id"] == escolha)
        resultado = _tela_item(item, config)
        if resultado:
            return resultado


def _tela_item(item, config):
    from videostudio import sistema, ui
    from videostudio.i18n import t
    linhas = [(t("card_file"), Path(item["caminho"]).name), (t("card_folder"), str(Path(item["caminho"]).parent)),
              (t("card_size"), ui.tamanho(item.get("tamanho"))),
              (t("card_date"), time.strftime("%d/%m/%Y %H:%M", time.localtime(item.get("data") or 0)))]
    if item.get("duracao"):
        linhas.insert(2, (t("card_duration"), ui.duracao(item["duracao"])))
    if item.get("origem"):
        linhas.append((t("card_source"), item["origem"]))
    ui.cartao(item["titulo"], linhas)
    acoes = acoes_para(item["caminho"])
    opcoes = [(t("lib_open"), "abrir"), (t("lib_show"), "mostrar")]
    if item.get("tipo") in ("video", "audio"):
        opcoes.append((t("lib_edit_meta"), "meta"))
    if acoes:
        opcoes.append((t("lib_process"), "processar"))
    opcoes += [(t("lib_delete"), "excluir"), (t("back"), "voltar")]
    escolha = ui.menu(t("lib_item_q"), opcoes, padrao="abrir", legendas="lib_item")
    if escolha == "abrir":
        sistema.abrir(item["caminho"])
    elif escolha == "mostrar":
        sistema.mostrar_na_pasta(item["caminho"])
    elif escolha == "meta":
        return ("metadados", item["caminho"])
    elif escolha == "processar":
        acao = ui.menu(t("lib_process_q"), [(f"{ui.icone_acao(a)} {t('action_' + a)}", a) for a in acoes], legendas="acao")
        return (acao, item["caminho"])
    elif escolha == "excluir":
        como = ui.menu(t("lib_delete_q"), [(t("lib_delete_list"), "lista"), (t("lib_delete_file"), "arquivo"), (t("back"), "voltar")],
                       padrao="lista", legendas="lib_excluir")
        if como != "voltar":
            remover(item["id"], apagar_arquivo=como == "arquivo")
            ui.ok(t("lib_deleted"))
    return None
