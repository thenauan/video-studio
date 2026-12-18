"""Converter formato: MP4, MKV, WEBM, MOV, MP3, M4A, OPUS, FLAC ou WAV, de arquivos do computador ou de links.
Copia os fluxos quando o contêiner aceita (segundos); reconverte só quando precisa, com aceleração de hardware."""
from videostudio.fluxos import arquivo
from videostudio.motor import midia_motor as mm

limpar = arquivo.limpar


def saida(acao, item, op):
    return arquivo.nome_base(item, op), op.get("formato_destino", "mp4")


def executar_item(acao, item, op, ctx, emitir, parar):
    destino = op.get("formato_destino", "mp4")
    so_audio = destino in mm.AUDIO_CODEC
    acel = ctx.config.get("acelerador")
    return arquivo.executar(item, op, ctx, emitir, parar,
                            lambda e, s, info: mm.converter(e, s, destino, ctx.bins, acel, emitir, parar.evento, info),
                            destino, "bruto_audio" if so_audio else "bruto_video",
                            "audio_x" if so_audio else ("conversao_hw_x" if acel and acel != "libx264" else "conversao_x"))
