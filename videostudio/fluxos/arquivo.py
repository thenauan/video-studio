"""O que as ações de arquivo (converter, extrair áudio, cortar, comprimir, GIF) têm em comum: aceitam arquivos do
computador e links (o link é baixado antes, numa pasta temporária), e cada uma só diz a extensão de saída e
qual operação do midia_motor chamar."""
import time
from pathlib import Path

from videostudio.fluxos import comum
from videostudio.motor import midia_motor as mm


def nome_base(item, op):
    return op.get("_nome") or item["resumo"].get("titulo") or (Path(item["caminho"]).stem if item.get("caminho") else "media")


def executar(item, op, ctx, emitir, parar, operacao, ext, tipo_download="bruto_video", medida=None):
    """Baixa (se for link), sonda e roda `operacao(entrada, saida, info)`. `medida`: chave do histórico de
    velocidade (segundos de processamento por segundo de mídia)."""
    midia, temporario = comum.midia_local(item, ctx, emitir, parar, tipo=tipo_download)
    try:
        info = item.get("sonda") if item["origem"] == "arquivo" and item.get("sonda") else comum.sonda(midia, ctx)
        if item["origem"] == "link":
            emitir({"type": "stage", "code": "md_converting", "reset": True})
        saida = Path(ctx.pasta) / f"{nome_base(item, op)}.{ext}"
        if Path(midia).resolve() == saida.resolve():  # mesmo arquivo: o resultado ganha outro nome
            saida = saida.with_name(f"{saida.stem} (2){saida.suffix}")
        inicio = time.time()
        final = operacao(midia, str(saida), info)
        r = {"arquivos": [final], "principal": final}
        dur = info.get("duracao")
        if medida and dur:
            r["medidas"] = {medida: (time.time() - inicio) / dur}
        return r
    finally:
        if temporario:
            comum.apagar(midia)


def limpar(acao, item, op, ctx):
    """Cancelado: o arquivo parcial (".nome.parte.ext") é apagado."""
    for p in Path(ctx.pasta).glob(f".{nome_base(item, op)}.parte.*"):
        comum.apagar(p)


def so_video(itens, mensagem_chave):
    """Tira os itens que não têm vídeo (para GIF e comprimir)."""
    from videostudio import ui
    from videostudio.i18n import t
    validos = []
    for i in itens:
        sem_video = (i["origem"] == "arquivo" and not (i.get("sonda") or {}).get("vcodec")) or \
                    (i["origem"] == "link" and (i.get("resumo") or {}).get("so_audio"))
        if sem_video:
            ui.falha(t(mensagem_chave, name=i["resumo"].get("titulo") or ""))
        else:
            validos.append(i)
    return validos


__all__ = ["executar", "limpar", "nome_base", "so_video", "mm"]
