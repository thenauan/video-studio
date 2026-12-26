using System;
using System.Diagnostics;
using System.IO;
using System.Reflection;

[assembly: AssemblyTitle("VideoStudio")]
[assembly: AssemblyDescription("VideoStudio launcher")]
[assembly: AssemblyCompany("VideoStudio")]
[assembly: AssemblyProduct("VideoStudio")]
[assembly: AssemblyCopyright("Copyright © 2026")]
[assembly: AssemblyVersion("1.0.5.0")]
[assembly: AssemblyFileVersion("1.0.5.0")]

namespace VideoStudioLauncher
{
    static class Program
    {
        /// <summary>
        /// Abre o app. Usa o Electron já instalado na pasta do app (abre mais rápido e sem janela de terminal);
        /// sem ele, cai no "npx electron" de antes.
        /// </summary>
        [STAThread]
        static void Main()
        {
            string targetDir = AppDomain.CurrentDomain.BaseDirectory;
            string electron = Path.Combine(targetDir, "node_modules", "electron", "dist", "electron.exe");

            Process process = new Process();
            if (File.Exists(electron))
            {
                process.StartInfo.FileName = electron;
                process.StartInfo.Arguments = "electron-main.cjs";
            }
            else
            {
                // Electron faltando (instalação incompleta): instala o que falta, com a janela visível, e abre
                process.StartInfo.FileName = "cmd.exe";
                process.StartInfo.Arguments = "/c title VideoStudio & node scripts\\instalar.mjs && start \"\" node_modules\\electron\\dist\\electron.exe electron-main.cjs || pause";
            }
            process.StartInfo.WorkingDirectory = targetDir;
            process.StartInfo.CreateNoWindow = File.Exists(electron);
            process.StartInfo.UseShellExecute = false;
            // Uma variável deixada por outro programa faria o Electron rodar como Node, sem abrir a janela
            process.StartInfo.EnvironmentVariables.Remove("ELECTRON_RUN_AS_NODE");
            process.Start();
        }
    }
}
