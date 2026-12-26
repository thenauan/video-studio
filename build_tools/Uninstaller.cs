using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Reflection;
using System.Windows.Forms;
using Microsoft.Win32;

[assembly: AssemblyTitle("VideoStudio Uninstaller")]
[assembly: AssemblyDescription("Uninstaller for VideoStudio")]
[assembly: AssemblyCompany("VideoStudio")]
[assembly: AssemblyProduct("VideoStudio")]
[assembly: AssemblyCopyright("Copyright © 2026")]
[assembly: AssemblyVersion("1.0.5.0")]
[assembly: AssemblyFileVersion("1.0.5.0")]

namespace VideoStudioUninstaller
{
    /// <summary>
    /// Remove o VideoStudio: só os arquivos do app (uma lista fechada, nunca a pasta inteira), os atalhos e o registro em
    /// "Aplicativos instalados". Os vídeos, áudios e legendas feitos no app ficam. Node.js, Python e FFmpeg também, porque
    /// outros programas podem usá-los.
    /// </summary>
    public class UninstallerForm : Form
    {
        static readonly string[] AppFolders = { "node_modules", "dist", "src", "public", "scripts", "videostudio", "build_tools", "ferramentas", "tests", "uploads", "__pycache__" };
        static readonly string[] AppFiles = {
            "updater.py", "requirements.txt", "pyproject.toml", "electron-main.cjs", "preload.cjs",
            "index.html", "package.json", "package-lock.json", "server.ts", "server.mjs", "tsconfig.json", "vite.config.ts",
            "README.md", "CHANGELOG.md", "LICENSE", ".gitignore", ".gitattributes", ".reiniciar", "abrir_no_navegador.bat", "run_browser.bat",
            "installer_linux.sh", "installer_mac.sh", "uninstaller_linux.sh", "uninstaller_mac.sh",
            "VideoStudio.exe", "Installer.exe" };

        readonly string dir = AppDomain.CurrentDomain.BaseDirectory;
        readonly CheckBox chkSettings;
        readonly Button btn;
        readonly Label lblStatus;

        public UninstallerForm()
        {
            Text = "VideoStudio - Uninstaller";
            Size = new Size(470, 260);
            StartPosition = FormStartPosition.CenterScreen;
            FormBorderStyle = FormBorderStyle.FixedDialog;
            MaximizeBox = false;
            BackColor = Color.White;
            Controls.Add(new Label { Text = "Uninstall VideoStudio", Font = new Font("Segoe UI", 12, FontStyle.Bold), AutoSize = true, Location = new Point(20, 15) });
            Controls.Add(new Label { Text = "Your videos, audio and subtitles are kept.\nNode.js, Python and FFmpeg are kept too: other programs may use them.", ForeColor = Color.DimGray, Font = new Font("Segoe UI", 9), AutoSize = true, Location = new Point(20, 50) });
            chkSettings = new CheckBox { Text = "Also delete settings and the Library list", AutoSize = true, Location = new Point(20, 105) };
            Controls.Add(chkSettings);
            lblStatus = new Label { Text = "", Font = new Font("Segoe UI", 9), AutoSize = true, Location = new Point(20, 140) };
            Controls.Add(lblStatus);
            btn = new Button { Text = "Uninstall", Font = new Font("Segoe UI", 9, FontStyle.Bold), Location = new Point(330, 170), Size = new Size(100, 35) };
            btn.Click += async (s, e) => {
                btn.Enabled = chkSettings.Enabled = false;
                lblStatus.Text = "Removing...";
                bool settings = chkSettings.Checked;
                string erro = await System.Threading.Tasks.Task.Run(() => Uninstall(settings));
                if (erro != null) {
                    lblStatus.Text = "";
                    MessageBox.Show(erro, "VideoStudio", MessageBoxButtons.OK, MessageBoxIcon.Warning);
                    btn.Enabled = chkSettings.Enabled = true;
                    return;
                }
                MessageBox.Show("VideoStudio was uninstalled.", "VideoStudio", MessageBoxButtons.OK, MessageBoxIcon.Information);
                Program.DeleteSelf(dir);
                Close();
            };
            Controls.Add(btn);
        }

        /// <summary>Devolve null se deu certo, ou o que dizer à pessoa.</summary>
        string Uninstall(bool settings)
        {
            return Program.Remove(dir, settings, AppFolders, AppFiles);
        }
    }

    static class Program
    {
        [STAThread]
        static void Main()
        {
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            Application.Run(new UninstallerForm());
        }

        static void Cmd(string file, string args)
        {
            try {
                var p = Process.Start(new ProcessStartInfo(file, args) { CreateNoWindow = true, UseShellExecute = false });
                p.WaitForExit();
            } catch { }
        }

        static void DeleteFolder(string p)
        {
            if (!Directory.Exists(p)) return;
            Cmd("attrib.exe", "-R \"" + p + "\" /S /D"); // o OneDrive marca pastas como somente leitura
            Cmd("cmd.exe", "/c rd /s /q \"" + p + "\"");
        }

        public static string Remove(string dir, bool settings, string[] folders, string[] files)
        {
            // Só mexe numa pasta que é mesmo a do app
            string pkg = Path.Combine(dir, "package.json");
            if (!File.Exists(pkg) || !File.ReadAllText(pkg).Contains("\"video-studio\""))
                return "This folder does not look like VideoStudio. Nothing was removed.";

            // App aberto: os arquivos estariam em uso
            foreach (var p in Process.GetProcessesByName("electron")) {
                try { if (p.MainModule.FileName.StartsWith(dir, StringComparison.OrdinalIgnoreCase)) return "VideoStudio is open. Close it and try again."; } catch { }
            }

            // Cópia de desenvolvimento (com .git): o código-fonte fica; saem as bibliotecas e a interface compilada
            bool dev = Directory.Exists(Path.Combine(dir, ".git"));
            foreach (var f in folders) if (!dev || f == "node_modules" || f == "dist") DeleteFolder(Path.Combine(dir, f));
            if (Directory.Exists(Path.Combine(dir, "node_modules"))) return "Some files are in use. Close VideoStudio and other programs using this folder and try again.";
            if (!dev) foreach (var f in files) {
                try { string p = Path.Combine(dir, f); if (File.Exists(p)) { File.SetAttributes(p, FileAttributes.Normal); File.Delete(p); } } catch { }
            }

            string desktop = Environment.GetFolderPath(Environment.SpecialFolder.Desktop);
            // Atalho do Menu Iniciar (instalador de arquivo único)
            try { File.Delete(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Programs), "VideoStudio.lnk")); } catch { }
            foreach (var n in new[] { "VideoStudio.lnk", "VideoStudio with AI.lnk" }) {
                try { File.Delete(Path.Combine(desktop, n)); } catch { }
            }
            try { Registry.CurrentUser.DeleteSubKeyTree(@"Software\Microsoft\Windows\CurrentVersion\Uninstall\VideoStudio", false); } catch { }

            if (settings) {
                DeleteFolder(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), ".video-studio"));
                DeleteFolder(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "video-studio"));
            }
            return null;
        }

        /// <summary>Depois de fechar: apaga este programa e a pasta do app, se ela ficou vazia (rd sem /s só apaga pasta vazia).</summary>
        public static void DeleteSelf(string dir)
        {
            if (Directory.Exists(Path.Combine(dir, ".git"))) return;
            string exe = Application.ExecutablePath;
            string d = dir.TrimEnd('\\');
            Process.Start(new ProcessStartInfo("cmd.exe", "/c ping 127.0.0.1 -n 3 >nul & del /f /q \"" + exe + "\" & rd \"" + d + "\"") { CreateNoWindow = true, UseShellExecute = false, WorkingDirectory = Path.GetTempPath() });
        }
    }
}
