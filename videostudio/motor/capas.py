"""Capas: genérica (quando o arquivo não tem), da área de transferência e de um link da web.

A capa genérica é da mesma família da do BookStudio: as mesmas 24 cores automáticas, escolhidas pelo mesmo cálculo
a partir do título e do autor (o mesmo livro tem a mesma cor nos dois apps), com um visual mais atual: gradiente
de três paradas e marca d'água dos cards dos apps com interface, a cápsula de vidro com o ícone, título e artista embaixo à esquerda e, no áudio,
a forma de onda de verdade do arquivo. Quadrada para áudio e vídeo (o que os players esperam), 2:3 para livros.
"""
import hashlib
import io
import os
import re
import subprocess
import urllib.request
from pathlib import Path

# As 42 cores das capas genéricas dos apps com interface (GENERIC_COVER_COLORS do covers.ts) + as cores de
# destaque das interfaces que não estão lá. Cada uma em 4 estilos (escura, clara, viva, pastel): 192 combinações.
CORES_APPS = ["#F97316", "#F59E0B", "#FACC15", "#84CC16", "#10B981", "#0D9488", "#06B6D4", "#38BDF8",
              "#2563EB", "#4F46E5", "#7C3AED", "#9333EA", "#EC4899", "#F43F5E", "#DC2626", "#991B1B",
              "#1E3A8A", "#14532D", "#1E293B", "#475569", "#FDE68A", "#A7F3D0", "#DDD6FE", "#FED7AA",
              "#C2410C", "#78350F", "#CA8A04", "#D6C7A1", "#4D7C0F", "#D9F99D", "#84A98C", "#2DD4BF",
              "#0E7490", "#BAE6FD", "#818CF8", "#701A75", "#C026D3", "#FBCFE8", "#BE123C", "#4C0519",
              "#CBD5E1", "#27272A"]
CORES_DESTAQUE = ["#0086F0", "#8B5CF6", "#10B981", "#EF4444", "#F97316", "#EC4899",
                  "#14B8A6", "#F59E0B", "#6366F1", "#FB7185"]
CORES = CORES_APPS + [c for c in CORES_DESTAQUE if c not in CORES_APPS]
CORES_AUTO = CORES_APPS[:24]  # as automáticas do BookStudio
TIPOS = ("audio", "video", "audiobook", "ebook", "sincronizado")
EXT_IMAGEM = (".jpg", ".jpeg", ".png", ".webp", ".bmp", ".gif")
_SEM_JANELA = {"creationflags": 0x08000000} if os.name == "nt" else {}


class CapaErro(Exception):
    def __init__(self, codigo, detalhe=""):
        super().__init__(detalhe or codigo)
        self.codigo = codigo
        self.detalhe = detalhe


# ---------------------------------------------------------------------------------------------
# Cor
# ---------------------------------------------------------------------------------------------
ESTILOS = ("escura", "clara", "viva", "pastel")


def _hash_js(texto):
    """O hash do BookStudio (JS: hash = charCode + ((hash << 5) - hash), em unidades UTF-16)."""
    def i32(x):
        x &= 0xFFFFFFFF
        return x - 0x100000000 if x >= 0x80000000 else x
    dados = (texto or "").encode("utf-16-le")
    h = 0
    for i in range(0, len(dados), 2):
        h = (dados[i] | (dados[i + 1] << 8)) + (i32(i32(h) << 5) - h)
    return abs(h)


def cor_automatica(titulo, autor):
    """(cor, estilo): 48 cores x 4 estilos (escura, clara, viva, pastel), sempre os mesmos para o mesmo título e
    autor."""
    n = _hash_js((titulo or "") + (autor or "")) % (len(CORES) * len(ESTILOS))
    return CORES[n % len(CORES)], ESTILOS[n // len(CORES)]


def _hex_hsl(hexcor):
    """HSL em graus e porcentagem, como o hexToHsl dos apps."""
    import colorsys
    c = hexcor.lstrip("#")
    r, g, b = (int(c[i:i + 2], 16) / 255 for i in (0, 2, 4))
    h, l, s = colorsys.rgb_to_hls(r, g, b)
    return h * 360, s * 100, l * 100


def _hsl_base(h, s, l):
    import colorsys
    r, g, b = colorsys.hls_to_rgb((h % 360) / 360, max(0, min(100, l)) / 100, max(0, min(100, s)) / 100)
    return int(round(r * 255)), int(round(g * 255)), int(round(b * 255))


_hsl = _hsl_base


def _clara(hexcor):
    c = hexcor.lstrip("#")
    r, g, b = (int(c[i:i + 2], 16) for i in (0, 2, 4))
    return (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.6


def tons(hexcor, estilo="viva"):
    """Gradiente de três paradas (como o getCoverTones dos apps), passando por tons vizinhos, e as cores do texto
    e do ícone. estilo: escura, clara, viva ou pastel. clara e pastel usam texto escuro."""
    h, sat, _ = _hex_hsl(hexcor)
    neutra = min(1.0, sat / 45)  # cinzas e terrosos não viram cores berrantes

    def _hsl(hh, ss, ll):  # noqa: F811 - a saturação acompanha a da cor
        return _hsl_base(hh, ss * (0.25 + 0.75 * neutra), ll)

    if estilo == "escura":
        ini, meio, fim = _hsl(h - 18, 46, 34), _hsl(h, 44, 24), _hsl(h + 20, 48, 13)
        texto, icone, clara = _hsl(h, 30, 95), _hsl(h, 40, 62), False
    elif estilo == "clara":
        ini, meio, fim = _hsl(h - 18, 62, 84), _hsl(h, 56, 72), _hsl(h + 20, 52, 60)
        texto, icone, clara = _hsl(h, 55, 15), _hsl(h, 45, 38), True
    elif estilo == "pastel":
        ini, meio, fim = _hsl(h - 18, 70, 93), _hsl(h, 62, 86), _hsl(h + 20, 52, 78)
        texto, icone, clara = _hsl(h, 45, 20), _hsl(h, 40, 55), True
    else:  # viva
        ini, meio, fim = _hsl(h - 18, 82, 58), _hsl(h, 76, 46), _hsl(h + 20, 78, 32)
        texto, icone, clara = _hsl(h, 30, 97), _hsl(h, 70, 78), False
        if 38 <= h % 360 <= 80 and neutra > 0.6:  # amarelos vivos: claros demais para texto branco
            texto, icone, clara = _hsl(h, 60, 14), _hsl(h, 60, 34), True
    return {"clara": clara, "ini": ini, "meio": meio, "fim": fim, "texto": texto, "icone": icone}


# ---------------------------------------------------------------------------------------------
# Fontes e texto
# ---------------------------------------------------------------------------------------------
_FONTES = {
    "titulo": ["C:/Windows/Fonts/segoeuib.ttf", "/System/Library/Fonts/SFNS.ttf", "/System/Library/Fonts/Supplemental/Arial Bold.ttf",
               "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", "/usr/share/fonts/TTF/DejaVuSans-Bold.ttf",
               "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf", "DejaVuSans-Bold.ttf"],
    "texto": ["C:/Windows/Fonts/segoeui.ttf", "/System/Library/Fonts/SFNS.ttf", "/System/Library/Fonts/Supplemental/Arial.ttf",
              "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", "/usr/share/fonts/TTF/DejaVuSans.ttf",
              "/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf", "DejaVuSans.ttf"],
    "rotulo": ["C:/Windows/Fonts/seguisb.ttf", "C:/Windows/Fonts/segoeuib.ttf", "/System/Library/Fonts/SFNS.ttf",
               "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", "DejaVuSans-Bold.ttf"],
}


def _fonte(tipo, tamanho):
    from PIL import ImageFont
    for c in _FONTES[tipo]:
        try:
            return ImageFont.truetype(c, tamanho)
        except OSError:
            continue
    return ImageFont.load_default()


def _quebrar(d, texto, fonte, largura, max_linhas):
    palavras, linhas, atual = texto.split(), [], ""
    for p in palavras:
        teste = f"{atual} {p}".strip()
        if d.textlength(teste, font=fonte) <= largura or not atual:
            atual = teste
        else:
            linhas.append(atual)
            atual = p
    if atual:
        linhas.append(atual)
    if len(linhas) > max_linhas:
        linhas = linhas[:max_linhas]
        while linhas[-1] and d.textlength(linhas[-1] + "…", font=fonte) > largura:
            linhas[-1] = linhas[-1][:-1]
        linhas[-1] = linhas[-1].rstrip(" ,.;:-") + "…"
    return linhas


def _limpar_titulo(titulo):
    """Títulos de vídeo costumam vir com sujeira: "(Official Video)", "[4K]", "| Canal"."""
    t = re.sub(r"\s*[\(\[][^)\]]*(official|oficial|video|vídeo|audio|áudio|lyric|letra|4k|hd|hq|remaster)[^)\]]*[\)\]]", "", titulo or "", flags=re.I)
    return re.sub(r"\s{2,}", " ", t).strip(" -|·") or (titulo or "")


# ---------------------------------------------------------------------------------------------
# Pictogramas: traço grosso, pontas e cantos arredondados, sempre retos
# ---------------------------------------------------------------------------------------------
def _desenhar_pictograma(d, tipo, k, w):
    """Formas brancas numa grade de 24 (k = pixels por unidade, w = traço)."""
    def P(x, y):
        return (x * k, y * k)

    def linha(*pts, largura=None):
        lw = largura or w
        d.line([P(*p) for p in pts], fill=255, width=lw, joint="curve")
        for x, y in pts:  # pontas e juntas redondas
            cx, cy = P(x, y)
            d.ellipse([cx - lw / 2, cy - lw / 2, cx + lw / 2, cy + lw / 2], fill=255)

    if tipo == "audio":  # nota musical dupla, cabeças cheias
        for cx, cy in ((6.5, 17.5), (17.5, 15.5)):
            d.ellipse([P(cx - 3.3, cy - 3.3), P(cx + 3.3, cy + 3.3)], fill=255)
        linha((9.4, 17.5), (9.4, 5.6), (20.4, 3.6), (20.4, 15.5))
        linha((9.4, 9.6), (20.4, 7.6))
    elif tipo == "video":  # tela com play
        d.rounded_rectangle([P(2, 4.5), P(22, 19.5)], radius=4.2 * k, outline=255, width=w)
        d.polygon([P(9.6, 8.6), P(9.6, 15.4), P(15.6, 12)], fill=255)
    elif tipo == "audiobook":  # fones de ouvido
        d.arc([P(3.2, 3.5), P(20.8, 21.1)], 180, 360, fill=255, width=w)
        for x1, x2 in ((2, 7.6), (16.4, 22)):
            d.rounded_rectangle([P(x1, 12.3), P(x2, 21)], radius=2.6 * k, fill=255)
    elif tipo == "ebook":  # livro fechado: capa cheia, a borda das páginas embaixo e o marcador
        d.rounded_rectangle([P(4, 2), P(20, 22)], radius=3 * k, fill=255)
        d.rounded_rectangle([P(7.6, 16.3), P(24, 18.7)], radius=1.2 * k, fill=0)  # páginas
        d.polygon([P(12.6, 1), P(17, 1), P(17, 10), P(14.8, 8.2), P(12.6, 10)], fill=0)  # marcador
        d.rectangle([P(4, 2), P(5.6, 22)], fill=255)  # lombada reta à esquerda
    else:  # texto sincronizado: linhas grossas com a atual destacada
        linha((4, 5), (20, 5))
        linha((4, 9.2), (15, 9.2))
        d.rounded_rectangle([P(2.6, 11.6), P(20.4, 16.2)], radius=2.3 * k, fill=255)
        linha((4, 19.6), (13, 19.6))


def _pictograma(tipo, tam, cor, alfa=255):
    """Ícone RGBA de lado `tam`: desenhado 4x maior e arredondado (desfoque + corte, como um pincel redondo)."""
    from PIL import Image, ImageDraw, ImageFilter
    grande = tam * 4
    k = grande / 24
    mascara = Image.new("L", (grande, grande), 0)
    _desenhar_pictograma(ImageDraw.Draw(mascara), tipo, k, int(2.5 * k))
    mascara = mascara.filter(ImageFilter.GaussianBlur(k * 0.4)).point(lambda v: 255 if v > 118 else 0)
    mascara = mascara.resize((tam, tam), Image.LANCZOS)
    icone = Image.new("RGBA", (tam, tam), tuple(cor[:3]) + (0,))
    icone.putalpha(mascara.point(lambda v: v * alfa // 255))
    return icone


def _ondas_falsas(semente, n):
    """Sem o áudio: uma onda inventada, mas sempre a mesma para o mesmo título (parece música, não ruído)."""
    import math
    h = hashlib.sha1(semente.encode("utf-8")).digest()
    vals = []
    for i in range(n):
        base = 0.35 + 0.25 * math.sin(i / n * math.pi * (2 + h[0] % 3)) + 0.2 * math.sin(i * 0.9 + h[1])
        vals.append(max(0.08, min(1.0, base + (h[i % 20] / 255 - 0.5) * 0.5)))
    return vals


def ondas_do_audio(audio, ffmpeg, n=72):
    """Volume do arquivo em n faixas (0..1), lido pelo ffmpeg em baixa taxa: rápido mesmo em arquivos longos."""
    try:
        import numpy as np
        r = subprocess.run([ffmpeg, "-nostdin", "-v", "error", "-i", str(audio), "-vn", "-ac", "1", "-ar", "2000", "-f", "s16le", "-"],
                           capture_output=True, timeout=120, **_SEM_JANELA)
        a = np.abs(np.frombuffer(r.stdout, dtype=np.int16).astype(np.float32))
        if a.size < n:
            return None
        blocos = np.array_split(a, n)
        v = np.array([float(np.sqrt(np.mean(b ** 2))) for b in blocos])
        v = v / (np.percentile(v, 97) or 1)
        return [float(max(0.06, min(1.0, x))) for x in v]
    except Exception:  # noqa: BLE001 - sem numpy ou arquivo sem áudio: a onda inventada serve
        return None


def _onda(camada, valores, x0, x1, base, altura, cor, n=22):
    """Forma de onda em barras grossas de pontas redondas (pílulas), suavizada para não ficar pontuda,
    desenhada em 4x e reduzida: bordas lisas. base = y de baixo da faixa; altura = altura máxima."""
    from PIL import Image, ImageDraw
    if len(valores) != n:  # agrupa (ou estica) para n barras pela média
        k = len(valores) / n
        valores = [sum(valores[int(i * k):max(int(i * k) + 1, int((i + 1) * k))]) /
                   max(1, len(valores[int(i * k):max(int(i * k) + 1, int((i + 1) * k))])) for i in range(n)]
    v = [(valores[max(0, i - 1)] + 3 * valores[i] + valores[min(n - 1, i + 1)]) / 5 for i in range(n)]
    pico, piso = max(v), min(v)
    v = [0.2 + 0.8 * ((x - piso) / ((pico - piso) or 1)) ** 1.15 for x in v]
    q = 4
    w, h = int((x1 - x0) * q), int(altura * q)
    mascara_forte = Image.new("L", (w, h), 0)
    mascara_fraca = Image.new("L", (w, h), 0)
    passo = w / n
    barra = passo * 0.6
    for i, x in enumerate(v):
        cx = i * passo + passo / 2
        hh = max(barra, x * h)
        alvo = ImageDraw.Draw(mascara_forte if i < n * 0.38 else mascara_fraca)
        alvo.rounded_rectangle([cx - barra / 2, (h - hh) / 2, cx + barra / 2, (h + hh) / 2], radius=barra / 2, fill=255)
    tam = (int(x1 - x0), int(altura))
    for mascara, alfa in ((mascara_forte, 235), (mascara_fraca, 105)):
        mascara = mascara.resize(tam, Image.LANCZOS).point(lambda p, a=alfa: p * a // 255)
        tinta = Image.new("RGBA", tam, tuple(cor) + (0,))
        tinta.putalpha(mascara)
        camada.alpha_composite(tinta, (int(x0), int(base - altura)))


# ---------------------------------------------------------------------------------------------
# A capa
# ---------------------------------------------------------------------------------------------
def gerar(titulo, artista="", tipo="audio", cor=None, ondas=None, rotulo=None, lado=1400, estilo=None):
    """Imagem PIL (RGB) no visual dos cards dos apps com interface: gradiente de três paradas (getCoverTones),
    o pictograma gigante girado no canto (marca d'água do card de app), a cápsula de vidro com o ícone, o selo
    de vidro escuro e o título com a cor do texto tirada da própria cor. tipo: audio, video, audiobook, ebook,
    sincronizado. ondas: volumes [0..1] do áudio (a forma de onda de verdade) ou None."""
    from PIL import Image, ImageDraw, ImageFilter
    titulo = _limpar_titulo(titulo or "Sem título")
    auto_cor, auto_estilo = cor_automatica(titulo, artista)
    tn = tons(cor or auto_cor, estilo or auto_estilo)
    larg = lado
    alt = lado if tipo in ("audio", "video") else int(lado * 1.6)  # livros: a proporção 1:1.6 dos cards
    # gradiente diagonal de três paradas (0%, 50%, 100%), em baixa resolução e ampliado: rápido e suave
    import numpy as np
    pe = 256
    yy, xx = np.mgrid[0:pe, 0:pe] / (pe - 1)
    tpos = (xx * larg + yy * alt) / (larg + alt)
    cores = np.array([tn["ini"], tn["meio"], tn["fim"]], dtype=np.float32)
    t1 = np.clip(tpos * 2, 0, 1)[..., None]
    t2 = np.clip(tpos * 2 - 1, 0, 1)[..., None]
    grad = np.where(tpos[..., None] < 0.5, cores[0] + (cores[1] - cores[0]) * t1, cores[1] + (cores[2] - cores[1]) * t2)
    img = Image.fromarray(grad.astype(np.uint8), "RGB").resize((larg, alt), Image.BICUBIC).convert("RGBA")
    claro = tn["clara"]
    texto = tn["texto"]
    m = int(larg * 0.075)
    # marca d'água: o pictograma gigante e reto, entrando pelo canto inferior direito
    tam_marca = int(larg * (0.92 if alt == larg else 1.0))
    pos = (larg - int(tam_marca * 0.74), alt - int(tam_marca * 0.78))
    marca = _pictograma(tipo, tam_marca, tn["icone"], int(255 * (0.30 if claro else 0.26)))
    img.alpha_composite(marca, pos)
    frente = Image.new("RGBA", (larg, alt), (0, 0, 0, 0))
    d = ImageDraw.Draw(frente)
    # selo de vidro escuro opcional no canto superior esquerdo (como o de status dos cards)
    texto_rotulo = rotulo  # sem selo por padrão: a capa fica limpa
    if texto_rotulo:
        f = _fonte("rotulo", int(larg * 0.03))
        w = d.textlength(texto_rotulo, font=f)
        ph = int(larg * 0.06)
        d.rounded_rectangle([m, m, m + w + ph, m + ph], radius=ph // 2, fill=(0, 0, 0, 150), outline=(255, 255, 255, 76),
                            width=max(1, larg // 700))
        d.text((m + ph / 2, m + ph / 2), texto_rotulo, font=f, fill=(255, 255, 255, 245), anchor="lm")
    # artista e título, de baixo para cima
    y = alt - m
    if artista:
        fa = _fonte("titulo", int(larg * 0.04))
        d.text((m, y), _quebrar(d, artista, fa, larg - 2 * m, 1)[0], font=fa, fill=texto + (190,), anchor="ls")
        y -= int(larg * 0.04 * 1.7)
    for tam in (0.092, 0.08, 0.068, 0.058):
        ft = _fonte("titulo", int(larg * tam))
        linhas = _quebrar(d, titulo, ft, larg - 2 * m, 3)
        if len(linhas) <= 2 or tam == 0.058:
            break
    entre = int(larg * tam * 1.1)
    for i, linha in enumerate(reversed(linhas)):
        d.text((m, y - i * entre), linha, font=ft, fill=texto + (255,), anchor="ls")
    topo_titulo = y - (len(linhas) - 1) * entre - int(larg * tam)
    # forma de onda (áudio e audiobook): acima do título, no tom do texto; a parte "já tocada" mais forte
    if tipo in ("audio", "audiobook"):
        _onda(frente, ondas or _ondas_falsas(titulo + artista, 64), m, larg - m,
              topo_titulo - larg * 0.055, larg * 0.11, texto)
    return Image.alpha_composite(img, frente).convert("RGB")


def salvar(img, caminho, qualidade=90):
    caminho = Path(caminho)
    caminho.parent.mkdir(parents=True, exist_ok=True)
    img.save(caminho, "JPEG", quality=qualidade, optimize=True, progressive=True)
    return str(caminho)


def gerar_arquivo(destino, titulo, artista="", tipo="audio", audio=None, ffmpeg=None, cor=None):
    """Capa genérica gravada em JPG (o formato que todos os players aceitam dentro do arquivo)."""
    ondas = ondas_do_audio(audio, ffmpeg) if audio and ffmpeg and tipo in ("audio", "audiobook") else None
    return salvar(gerar(titulo, artista, tipo, cor, ondas), destino)


# ---------------------------------------------------------------------------------------------
# Capa colada ou da web
# ---------------------------------------------------------------------------------------------
def _quadrada_ou_original(img, destino):
    img = img.convert("RGB")
    if max(img.size) > 3000:
        img.thumbnail((3000, 3000))
    return salvar(img, destino)


def recortar_quadrada(img):
    """Miniatura 16:9 -> quadrado do meio. Capa de música com faixas pretas ou borradas dos lados (comum nos
    canais "- Topic" e nos clipes) sai só com a arte."""
    w, h = img.size
    lado = min(w, h)
    x, y = (w - lado) // 2, (h - lado) // 2
    return img.crop((x, y, x + lado, y + lado))


def quadrada_da_web(url, destino):
    from PIL import Image
    try:
        with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"}), timeout=20) as r:
            img = Image.open(io.BytesIO(r.read(25 * 1024 * 1024)))
            img.load()
    except Exception as e:  # noqa: BLE001
        raise CapaErro("err_cover_web", str(e)) from None
    return salvar(recortar_quadrada(img.convert("RGB")), destino)


def da_area_de_transferencia(destino):
    """Imagem copiada (Ctrl+C numa imagem, print da tela) ou arquivo de imagem copiado no Explorer/Finder."""
    try:
        from PIL import ImageGrab
        conteudo = ImageGrab.grabclipboard()
    except Exception as e:  # noqa: BLE001 - Linux sem xclip/wl-paste
        raise CapaErro("err_clipboard", str(e)) from None
    if isinstance(conteudo, list):  # arquivos copiados
        imagens = [c for c in conteudo if str(c).lower().endswith(EXT_IMAGEM)]
        if not imagens:
            raise CapaErro("err_clipboard_empty")
        from PIL import Image
        return _quadrada_ou_original(Image.open(imagens[0]), destino)
    if conteudo is None:
        raise CapaErro("err_clipboard_empty")
    return _quadrada_ou_original(conteudo, destino)


def da_web(url, destino):
    """Link de uma imagem ou de uma página (usa a imagem de compartilhamento dela, og:image)."""
    from PIL import Image
    pedido = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
    try:
        with urllib.request.urlopen(pedido, timeout=20) as r:
            tipo = r.headers.get("Content-Type", "")
            dados = r.read(25 * 1024 * 1024)
        if "html" in tipo or dados[:200].lstrip().lower().startswith((b"<!doctype", b"<html")):
            m = re.search(rb'<meta[^>]+(?:property|name)=["\'](?:og:image|twitter:image)["\'][^>]+content=["\']([^"\']+)', dados, re.I) \
                or re.search(rb'<meta[^>]+content=["\']([^"\']+)["\'][^>]+(?:property|name)=["\'](?:og:image|twitter:image)', dados, re.I)
            if not m:
                raise CapaErro("err_cover_web")
            from urllib.parse import urljoin
            import html as _html
            return da_web(urljoin(url, _html.unescape(m.group(1).decode("utf-8", "replace"))), destino)
        return _quadrada_ou_original(Image.open(io.BytesIO(dados)), destino)
    except CapaErro:
        raise
    except Exception as e:  # noqa: BLE001
        raise CapaErro("err_cover_web", str(e)) from None
