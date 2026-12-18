const { app, BrowserWindow, shell, ipcMain, dialog, nativeImage } = require('electron');
const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');

let mainWindow;
let serverProcess;
let serverUrl = null;
let quitting = false;
let restarts = 0;
let startTimer = null;
let serverLog = '';

const MAX_RESTARTS = 3;
const START_TIMEOUT_MS = 90000;

// Uma cópia do app por vez (duas abririam dois servidores e disputariam as conversões)
if (!app.requestSingleInstanceLock()) {
    app.quit();
} else {
    app.on('second-instance', () => {
        if (mainWindow && !mainWindow.isDestroyed()) {
            if (mainWindow.isMinimized()) mainWindow.restore();
            mainWindow.focus();
        }
    });
}

// Tela de abertura enquanto o servidor local inicia (no lugar de uma janela branca)
function splashHtml(message, isError = false) {
    // O título do app: símbolo e "Generator" colados e da mesma altura (como no menu lateral)
    const icon = '<svg viewBox="-3 -1.5 127 101.5" style="height:0.72em;width:auto" fill="currentColor" aria-hidden="true"><path fill-rule="evenodd" d="M-1.7 24.1A8 8 0 0 1 5.1 15.1L26.8 12.0A2 2 0 0 1 29.0 14.6L24.1 31.4A2 2 0 0 1 22.5 32.8L7.9 34.9A8 8 0 0 1 -1.1 28.1ZM41.4 11.2A2 2 0 0 1 43.1 9.8L68.4 6.2A2 2 0 0 1 70.6 8.7L65.7 25.6A2 2 0 0 1 64.1 27.0L38.7 30.6A2 2 0 0 1 36.5 28.0ZM83.0 5.3A2 2 0 0 1 84.7 3.9L112.1 0.1A8 8 0 0 1 121.1 6.9L121.7 10.8A8 8 0 0 1 114.9 19.9L80.3 24.7A2 2 0 0 1 78.1 22.2ZM16 42H108A16 16 0 0 1 124 58V84A16 16 0 0 1 108 100H16A16 16 0 0 1 0 84V58A16 16 0 0 1 16 42ZM59.9 48.1A2.1 2.1 0 0 1 64.1 48.1C64.1 62.0 71.0 68.9 84.9 68.9A2.1 2.1 0 0 1 84.9 73.1C71.0 73.1 64.1 80.0 64.1 93.9A2.1 2.1 0 0 1 59.9 93.9C59.9 80.0 53.0 73.1 39.1 73.1A2.1 2.1 0 0 1 39.1 68.9C53.0 68.9 59.9 62.0 59.9 48.1Z"/></svg>';
    const safe = String(message).replace(/[<>&]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;' }[c]));
    return `<!doctype html><html><head><meta charset="utf-8"><style>
        html,body{margin:0;height:100%;background:#000;color:#f5f5f7;font-family:"Segoe UI",-apple-system,system-ui,sans-serif;-webkit-user-select:none;user-select:none}
        body{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:22px}
        .icon{display:flex;align-items:baseline;gap:2px;font-size:56px;line-height:1;letter-spacing:-0.025em}
        .icon span{font-family:-apple-system,BlinkMacSystemFont,"SF Pro","Inter","Segoe UI",Roboto,sans-serif;font-weight:900;letter-spacing:-0.02em}
        p{margin:0;font-size:14px;color:${isError ? '#ff6b6b' : '#a1a1aa'};max-width:460px;text-align:center;line-height:1.5}
        .dots::after{content:'';animation:d 1.2s steps(4,end) infinite}
        @keyframes d{0%{content:''}25%{content:'.'}50%{content:'..'}75%{content:'...'}}
    </style></head><body>
        <div class="icon">${icon}<span>Studio</span></div>
        <p class="${isError ? '' : 'dots'}">${safe}</p>
    </body></html>`;
}

function showSplash(message, isError) {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    mainWindow.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(splashHtml(message, isError))).catch(() => {});
}

// Servidor local (Express + Vite). Se cair com o app aberto, é reiniciado sozinho.
// Já existe um VideoStudio rodando na porta padrão (aberto pelo navegador, por exemplo)?
// Usar o mesmo servidor mantém o mesmo endereço e, com ele, os mesmos ajustes e histórico.
function findRunningServer(port = 3100) {
    return new Promise((resolve) => {
        const req = require('http').get({ host: '127.0.0.1', port, path: '/api/health', timeout: 1500 }, (res) => {
            let body = '';
            res.on('data', (c) => { body += c; });
            res.on('end', () => {
                try { resolve(res.statusCode === 200 && JSON.parse(body).app === 'videostudio' ? `http://localhost:${port}` : null); }
                catch (e) { resolve(null); }
            });
        });
        req.on('timeout', () => { req.destroy(); resolve(null); });
        req.on('error', () => resolve(null));
    });
}

async function startServer() {
    const running = await findRunningServer();
    if (running) {
        serverUrl = running;
        if (mainWindow && !mainWindow.isDestroyed()) mainWindow.loadURL(serverUrl).catch(() => {});
        return;
    }
    serverUrl = null;
    serverLog = '';
    clearTimeout(startTimer);
    serverProcess = spawn('npm', ['start'], {
        cwd: __dirname,
        shell: true,
        env: { ...process.env, ELECTRON_MODE: 'true' }
    });

    const onOutput = (data) => {
        const output = data.toString();
        serverLog = (serverLog + output).slice(-3000);
        if (!serverUrl && /Instalando as bibliotecas/.test(output)) {
            // Faltavam arquivos: o app se conserta sozinho, o que pode levar alguns minutos
            clearTimeout(startTimer);
            showSplash('Instalando o que falta para abrir. Isso pode levar alguns minutos');
        }
        const match = output.match(/http:\/\/(?:localhost|127\.0\.0\.1):(\d+)/);
        if (match && !serverUrl) {
            serverUrl = `http://localhost:${match[1]}`;
            clearTimeout(startTimer);
            if (mainWindow && !mainWindow.isDestroyed()) mainWindow.loadURL(serverUrl).catch(() => {});
        }
    };
    serverProcess.stdout.on('data', onOutput);
    serverProcess.stderr.on('data', (d) => { serverLog = (serverLog + d.toString()).slice(-3000); });

    startTimer = setTimeout(() => {
        if (!serverUrl) showSplash('O serviço local está demorando para iniciar. Se continuar assim, feche o app e rode o instalador de novo.', true);
    }, START_TIMEOUT_MS);

    serverProcess.on('exit', (code) => {
        clearTimeout(startTimer);
        if (quitting) return;
        // Reinício pedido por uma atualização: sobe o servidor de novo (com a versão nova), sem contar como queda
        const marca = path.join(__dirname, '.reiniciar');
        if (fs.existsSync(marca)) {
            try { fs.unlinkSync(marca); } catch (e) {}
            showSplash('Aplicando a atualização');
            setTimeout(startServer, 1000);
            return;
        }
        const wasReady = Boolean(serverUrl);
        if (wasReady && restarts < MAX_RESTARTS) {
            restarts += 1;
            showSplash('O serviço local parou. Reiniciando');
            setTimeout(startServer, 1500);
            return;
        }
        const detalhe = /not recognized|não é reconhecido|ENOENT|command not found/i.test(serverLog)
            ? 'O Node.js não foi encontrado. Rode o instalador de novo.'
            : /Cannot find module|ERR_MODULE_NOT_FOUND/i.test(serverLog)
                ? 'Faltam arquivos do app e não foi possível instalá-los. Confira a internet e rode o instalador de novo.'
                : `Não foi possível iniciar o servidor local (código ${code}).`;
        showSplash(detalhe, true);
    });
}

function stopServer() {
    if (!serverProcess || serverProcess.exitCode !== null) return;
    if (process.platform === 'win32') {
        spawn('taskkill', ['/pid', String(serverProcess.pid), '/f', '/t']);
    } else {
        try { serverProcess.kill('SIGTERM'); } catch (e) {}
    }
}

// Ícone da janela, da barra de tarefas e do Alt+Tab. Carregado como imagem (no Windows o .ico, que tem uma
// versão desenhada para cada tamanho; o PNG grande reduzido pelo Windows fica borrado): passando só o caminho, o Windows às vezes ficava sem ícone nenhum
function iconeDaJanela() {
    const pasta = path.join(__dirname, 'public');
    for (const nome of (process.platform === 'win32' ? ['icon.ico', 'icon.png'] : ['icon.png'])) {
        try {
            const img = nativeImage.createFromPath(path.join(pasta, nome));
            if (!img.isEmpty()) return img;
        } catch (e) {}
    }
    return undefined;
}

// Identidade própria no Windows: a barra de tarefas agrupa e mostra o ícone do app, não o do Electron
if (process.platform === 'win32') app.setAppUserModelId('com.thenauan.videostudio');

app.whenReady().then(() => {
    // Abre sempre a interface atual: depois de uma atualização, o cache podia mostrar a versão anterior
    try { require('electron').session.defaultSession.clearCache(); } catch (e) {}
    // macOS: o app roda pelo Electron, então o Dock mostraria o ícone do Electron
    if (process.platform === 'darwin' && app.dock) {
        try { const img = nativeImage.createFromPath(path.join(__dirname, 'public', 'icon.png')); if (!img.isEmpty()) app.dock.setIcon(img); } catch (e) {}
    }
    mainWindow = new BrowserWindow({
        width: 1280,
        height: 800,
        // App só para computador: abaixo de 1024 px a interface passaria ao layout de celular
        minWidth: 1024,
        minHeight: 640,
        autoHideMenuBar: true,
        backgroundColor: '#000000',
        icon: iconeDaJanela(),
        webPreferences: {
            nodeIntegration: false,
            contextIsolation: true,
            // Em segundo plano a página continua recebendo o progresso das conversões normalmente
            backgroundThrottling: false,
            preload: path.join(__dirname, 'preload.cjs')
        }
    });
    // Barra de tarefas: o Windows lê o .ico e escolhe o desenho do tamanho exato da escala da tela (sem isso, reduz o
    // ícone da janela e ele fica borrado)
    if (process.platform === 'win32') {
        try { mainWindow.setAppDetails({ appId: 'com.thenauan.videostudio', appIconPath: path.join(__dirname, 'public', 'icon.ico'), appIconIndex: 0 }); } catch (e) {}
    }
    // Links externos (ex.: GitHub em Outros Apps) abrem no navegador padrão, não numa janela do app
    mainWindow.webContents.setWindowOpenHandler(({ url }) => {
        if (/^https:\/\//i.test(url)) shell.openExternal(url);
        return { action: 'deny' };
    });
    // A página só navega dentro do app; links externos vão para o navegador
    mainWindow.webContents.on('will-navigate', (event, url) => {
        if (serverUrl && url.startsWith(serverUrl)) return;
        if (url.startsWith('data:')) return;
        event.preventDefault();
        if (/^https:\/\//i.test(url)) shell.openExternal(url);
    });
    // Se a interface travar ou fechar sozinha, recarrega (as conversões continuam no servidor)
    mainWindow.webContents.on('render-process-gone', (_e, details) => {
        if (details.reason !== 'clean-exit' && serverUrl && !mainWindow.isDestroyed()) {
            setTimeout(() => mainWindow.loadURL(serverUrl).catch(() => {}), 500);
        }
    });
    mainWindow.webContents.on('did-fail-load', (_e, code, _desc, url) => {
        // Falha ao carregar a interface (ex.: servidor reiniciando): tenta de novo em instantes
        if (serverUrl && url && url.startsWith(serverUrl) && code !== -3) {
            setTimeout(() => { if (!mainWindow.isDestroyed()) mainWindow.loadURL(serverUrl).catch(() => {}); }, 1500);
        }
    });

    showSplash('Iniciando o VideoStudio');
    startServer();
});

// Funções expostas à interface pelo preload.cjs
ipcMain.handle('select-folder', async () => {
    const result = await dialog.showOpenDialog(mainWindow, {
        title: 'Selecione a pasta onde os arquivos serão salvos',
        properties: ['openDirectory', 'createDirectory']
    });
    return result.canceled || !result.filePaths.length ? null : result.filePaths[0];
});
ipcMain.handle('close-app', () => {
    app.quit();
});

app.on('window-all-closed', () => {
    quitting = true;
    stopServer();
    if (process.platform !== 'darwin') app.quit();
});

app.on('before-quit', () => {
    quitting = true;
    stopServer();
});
