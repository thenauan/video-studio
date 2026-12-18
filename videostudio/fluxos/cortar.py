"""Cortar trecho: rápido (cópia, segundos; começa no quadro-chave mais próximo) ou preciso (reconverte).
Para links, o download já vem só com o trecho (download_ranges), sem baixar o vídeo inteiro."""
from pathlib import Path

from videostudio.fluxos import arquivo
from videostudio.motor import midia_motor as mm

limpar = arquivo.limpar


def _ext(item):
    if item["origem"] == "arquivo":
        return Path(item["caminho"]).suffix.lstrip(".").lower() or "mp4"
    return "m4a" if (item.get("resumo") or {}).get("so_audio") else "mp4"


def _marca(seg):
    s = int(seg or 0)
    return f"{s // 3600}h{(s % 3600) // 60:02d}m{s % 60:02d}s" if s >= 3600 else f"{s // 60}m{s % 60:02d}s"


def saida(acao, item, op):
    """'Título (1m20s-2m05s)'. Depois da etapa da pasta, o nome (já com o trecho) fica em op["_nome"]."""
    if op.get("_nome"):
        return op["_nome"], _ext(item)
    ini, fim = op.get("inicio"), op.get("fim")
    base = item["resumo"].get("titulo") or "media"
    return f"{base} ({_marca(ini)}-{_marca(fim) if fim else 'fim'})", _ext(item)


def executar_item(acao, item, op, ctx, emitir, parar):
    preciso = op.get("precisao") == "preciso"
    acel = ctx.config.get("acelerador")
    if item["origem"] == "link":  # baixa só o trecho, direto na pasta de destino
        from videostudio.motor import download_motor as dm
        so_audio = (item.get("resumo") or {}).get("so_audio")
        nome, _ = saida(acao, item, op)
        r = dm.baixar(item["info"], {"tipo": "bruto_audio" if so_audio else "bruto_video", "pasta": ctx.pasta, "nome": nome,
                                     "inicio": op.get("inicio"), "fim": op.get("fim"), "substituir": bool(op.get("_substituir")),
                                     "fragmentos": ctx.fragmentos}, ctx.ajustes, emitir, parar.evento)
        return {"arquivos": r["arquivos"], "principal": r["principal"]}
    nome, ext = saida(acao, item, op)
    return arquivo.executar(item, op, ctx, emitir, parar,
                            lambda e, s, info: mm.cortar(e, s, op.get("inicio"), op.get("fim"), ctx.bins, preciso, acel,
                                                         emitir, parar.evento, info), ext)
