"""Testes rápidos e offline do motor (pytest). Os que precisam de internet têm a marca "rede": pytest -m rede."""
import os

import pytest

from videostudio import entradas
from videostudio.motor import capas, erros, sincronia, traducao
from videostudio.motor import transcricao_motor as tm


# --- entradas --------------------------------------------------------------------------------------------
def test_separar_links_e_repetidos():
    texto = "https://youtu.be/abc https://youtu.be/abc\nwww.exemplo.com/v"
    assert entradas.separar(texto) == ["https://youtu.be/abc", "https://www.exemplo.com/v"]


def test_separar_caminho_com_aspas(tmp_path):
    arq = tmp_path / "meu vídeo.mp4"
    arq.write_bytes(b"x")
    assert entradas.separar(f'"{arq}"') == [str(arq)]


def test_e_link():
    assert entradas.e_link("https://vimeo.com/1")
    assert not entradas.e_link("C:/videos/a.mp4")


# --- erros -----------------------------------------------------------------------------------------------
def test_classificar_desconhecido():
    assert erros.classificar("algo totalmente novo") == "err_unknown"


def test_resumo_tira_prefixo():
    assert not erros.resumo("ERROR: [youtube] abc: Video unavailable").startswith("ERROR")


# --- sincronia -------------------------------------------------------------------------------------------
def test_quebrar_linhas_em_duas():
    texto = "uma frase bem comprida que precisa ser quebrada em duas linhas na tela"
    linhas = sincronia.quebrar_linhas(texto, 42).split("\n")
    assert len(linhas) == 2 and " ".join(linhas) == texto


def test_blocos_de_palavras_curtos_e_sem_buracos():
    palavras = [{"start": i * 0.4, "end": i * 0.4 + 0.3, "text": w} for i, w in enumerate("eu gosto muito de legendas animadas assim.".split())]
    blocos = sincronia.blocos_de_palavras(palavras)
    assert all(len(t.split()) <= sincronia.BLOCO_MAX_PALAVRAS for _, _, t in blocos)
    assert " ".join(t for _, _, t in blocos) == "eu gosto muito de legendas animadas assim."
    for (a1, b1, _), (a2, _, _) in zip(blocos, blocos[1:]):
        assert b1 <= a2


# --- tradução (sem rede) ---------------------------------------------------------------------------------
def test_frases_agrupa_e_repartir_divide():
    trechos = [(0, 1, "this is a sentence"), (1.05, 2, "that continues here."), (4, 5, "New one.")]
    grupos = traducao._frases(trechos)
    assert grupos[0] == [0, 1] and grupos[-1] == [2]
    partes = traducao._repartir("isto é uma frase que continua aqui.", [18, 20])
    assert len(partes) == 2 and " ".join(partes) == "isto é uma frase que continua aqui."


# --- legendas: gravar e ler ------------------------------------------------------------------------------
@pytest.mark.parametrize("fmt", ["srt", "vtt", "lrc"])
def test_gravar_e_ler_legenda(tmp_path, fmt):
    trechos = [(0.0, 1.5, "Olá, mundo."), (2.0, 3.2, "Segunda fala.")]
    arq = tm.gravar(trechos, str(tmp_path / "x"), [fmt], titulo="T", artista="A")[0]
    lidos = tm.ler_legenda(arq)
    assert [t for _, _, t in lidos] == ["Olá, mundo.", "Segunda fala."]
    assert abs(lidos[1][0] - 2.0) < 0.02


# --- capas -----------------------------------------------------------------------------------------------
def test_cor_automatica_estavel_e_variada():
    assert capas.cor_automatica("Título", "Autor") == capas.cor_automatica("Título", "Autor")
    combinacoes = {capas.cor_automatica(f"Faixa {i}", "X") for i in range(200)}
    assert len(combinacoes) > 60
    assert {e for _, e in combinacoes} == set(capas.ESTILOS)


@pytest.mark.parametrize("tipo,proporcao", [("audio", 1.0), ("video", 1.0), ("audiobook", 1.6), ("ebook", 1.6)])
def test_gerar_capa(tmp_path, tipo, proporcao):
    img = capas.gerar("Um título (Official Video)", "Artista", tipo, lado=300)
    assert abs(img.height / img.width - proporcao) < 0.02
    destino = capas.salvar(img, tmp_path / "c.jpg")
    assert os.path.getsize(destino) > 1000


def test_limpar_titulo():
    assert "Official" not in capas._limpar_titulo("Canção (Official Video) [4K]")
