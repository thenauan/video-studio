"""Comprimir para enviar: reconverte para caber num tamanho alvo (16 MB para WhatsApp, 10 MB para Discord...),
calculando a taxa de bits pela duração; reduz a resolução quando a taxa fica baixa demais."""
from videostudio.fluxos import arquivo
from videostudio.motor import midia_motor as mm

limpar = arquivo.limpar


def preparar(acao, itens, config):
    return acao, arquivo.so_video(itens, "err_no_video_compress")


def saida(acao, item, op):
    if op.get("_nome"):
        return op["_nome"], "mp4"
    alvo = op.get("tamanho_alvo_mb") or float(op.get("tamanho_alvo") or 16)
    return f"{item['resumo'].get('titulo') or 'video'} ({alvo:g} MB)", "mp4"


def executar_item(acao, item, op, ctx, emitir, parar):
    alvo = float(op.get("tamanho_alvo_mb") or 16)
    acel = ctx.config.get("acelerador")
    nome, _ = saida(acao, item, op)
    return arquivo.executar(item, {**op, "_nome": nome}, ctx, emitir, parar,
                            lambda e, s, info: mm.comprimir(e, s, alvo, ctx.bins, acel, emitir, parar.evento, info),
                            "mp4", "bruto_video", "conversao_hw_x" if acel and acel != "libx264" else "conversao_x")
