"""Editar metadados de um arquivo do computador (título, artista, álbum, faixa, data, gênero, idioma, descrição,
capa e capítulos), gravados sem reconverter."""
import os
from pathlib import Path

from videostudio import biblioteca, entradas, ferramentas, ui
from videostudio.fluxos import editor
from videostudio.i18n import t
from videostudio.motor import midia_motor as mm


def rodar(config, iniciais=None, sem_perguntas=False, **_):
    if not ferramentas.CAMINHOS.get("ffmpeg") and not ferramentas.exigir("ffmpeg", config):
        return None
    ui.etapa(1, 2, t("step_links"), "links")
    itens = entradas.coletar("metadados", config, iniciais, sem_perguntas)
    for item in itens:
        caminho = Path(item["caminho"])
        info = item["sonda"]
        ui.etapa(2, 2, ui.cortar(caminho.name, ui.largura() - 20), "metadados")
        atuais = {**mm.campos_do_arquivo(info), "nome": caminho.stem}
        audio = not info.get("vcodec")
        campos, capa, capitulos = editor.editar(atuais, None, info.get("capitulos"), audio=audio, midia=str(caminho))
        novo_nome = campos.pop("nome", caminho.stem) or caminho.stem
        if capa == "generica":
            from videostudio.motor import capas
            from videostudio.config import pasta_cache
            capa = ui.aguarde(t("cover_making"), capas.gerar_arquivo, os.path.join(pasta_cache(), "capa_generica.jpg"),
                              campos.get("titulo") or caminho.stem, campos.get("artista") or "",
                              "audio" if audio else "video", str(caminho), ferramentas.CAMINHOS.get("ffmpeg"))
        try:
            avisos = ui.aguarde(t("md_metadata"), mm.escrever_metadados, caminho, ferramentas.bins(), campos,
                                capa if capa not in (None, "site", "site_inteira") else None, capitulos, info=info)
        except mm.MidiaErro as e:
            ui.falha(t(e.codigo) if e.codigo.startswith("err_") else t("err_convert"))
            continue
        if novo_nome != caminho.stem:
            destino = caminho.with_name(novo_nome + caminho.suffix)
            if not destino.exists():
                os.replace(caminho, destino)
                caminho = destino
        for a in avisos:
            ui.alerta(t(a))
        biblioteca.adicionar([str(caminho)], titulo=campos.get("titulo") or caminho.stem, acao="metadados",
                             duracao=info.get("duracao"))
        ui.ok(t("meta_saved", name=caminho.name))
    return None
