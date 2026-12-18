"""Áudio para vídeo: um MP4 com a capa parada e o áudio, pronto para subir música ou podcast no YouTube.
A imagem é a capa do próprio arquivo; sem capa, a capa genérica com a forma de onda do áudio."""
import os
import tempfile

from videostudio.fluxos import arquivo
from videostudio.motor import capas
from videostudio.motor import midia_motor as mm

limpar = arquivo.limpar


def saida(acao, item, op):
    return arquivo.nome_base(item, op), "mp4"


def executar_item(acao, item, op, ctx, emitir, parar):
    titulo = (item.get("resumo") or {}).get("titulo") or arquivo.nome_base(item, op)
    artista = (item.get("resumo") or {}).get("canal") or ((item.get("sonda") or {}).get("tags") or {}).get("artist") or ""
    pasta = tempfile.mkdtemp(prefix="videostudio_av_")
    imagem = os.path.join(pasta, "capa.jpg")

    def operacao(entrada, saida_arq, info):
        emitir({"type": "stage", "code": "cover_making", "reset": True})
        if op.get("capa_video") not in ("generica",) and mm.capa_do_arquivo(entrada, imagem, ctx.bins, info):
            pass
        else:
            capas.gerar_arquivo(imagem, titulo, artista, "audio", entrada, ctx.bins["ffmpeg"])
        return mm.audio_para_video(entrada, saida_arq, imagem, ctx.bins, emitir, parar.evento, info)

    try:
        return arquivo.executar(item, op, ctx, emitir, parar, operacao, "mp4", "bruto_audio", "conversao_x")
    finally:
        for nome in os.listdir(pasta):
            os.remove(os.path.join(pasta, nome))
        os.rmdir(pasta)
