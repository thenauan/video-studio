"""Extrair áudio: MP3, M4A, OPUS, FLAC ou WAV. Copia o fluxo original quando o codec já bate (M4A de AAC, OPUS de
Opus), em vez de reconverter."""
from videostudio.fluxos import arquivo
from videostudio.motor import midia_motor as mm

limpar = arquivo.limpar


def saida(acao, item, op):
    return arquivo.nome_base(item, op), op.get("formato_audio", "mp3")


def executar_item(acao, item, op, ctx, emitir, parar):
    formato = op.get("formato_audio", "mp3")
    kbps = int(op.get("qualidade_audio") or 0) or None
    return arquivo.executar(item, op, ctx, emitir, parar,
                            lambda e, s, info: mm.extrair_audio(e, s, formato, ctx.bins, kbps, emitir, parar.evento, info),
                            formato, "bruto_audio", "audio_x")
