"""Criar GIF: um trecho curto vira GIF (com paleta própria, boa cor) ou WEBP animado."""
from videostudio.fluxos import arquivo
from videostudio.motor import midia_motor as mm

limpar = arquivo.limpar


def preparar(acao, itens, config):
    return acao, arquivo.so_video(itens, "err_no_video_gif")


def saida(acao, item, op):
    return arquivo.nome_base(item, op), op.get("formato_gif", "gif")


def executar_item(acao, item, op, ctx, emitir, parar):
    formato = op.get("formato_gif", "gif")
    larg, fps = int(op.get("largura_gif") or 480), int(op.get("fps_gif") or 15)
    if item["origem"] == "link":  # baixa só o trecho (rápido) e faz o GIF dele
        op = {**op}
        ini, fim = op.get("inicio") or 0, op.get("fim")
        from videostudio.fluxos import comum
        from videostudio.motor import download_motor as dm
        from pathlib import Path
        pasta = Path(comum.pasta_cache()) / "temporarios"
        pasta.mkdir(parents=True, exist_ok=True)
        r = dm.baixar(item["info"], {"tipo": "bruto_video", "pasta": str(pasta), "nome": f"ms_{item['id']}", "inicio": ini,
                                     "fim": fim, "substituir": True, "fragmentos": ctx.fragmentos,
                                     "opcao_video": {"altura": 720, "hdr": False, "unico": None}},
                      ctx.ajustes, emitir, parar.evento)
        trecho = r["principal"]
        try:
            emitir({"type": "stage", "code": "md_gif", "reset": True})
            saida_arq = str(Path(ctx.pasta) / f"{arquivo.nome_base(item, op)}.{formato}")
            info = comum.sonda(trecho, ctx)
            final = mm.gif(trecho, saida_arq, 0, None, ctx.bins, larg, fps, formato, emitir, parar.evento, info)
            return {"arquivos": [final], "principal": final}
        finally:
            comum.apagar(trecho)
    return arquivo.executar(item, op, ctx, emitir, parar,
                            lambda e, s, info: mm.gif(e, s, op.get("inicio"), op.get("fim"), ctx.bins, larg, fps, formato,
                                                      emitir, parar.evento, info), formato, medida="gif_x")
