using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Security.Cryptography;
using System.Text;

namespace EasyDTO.Services;

/// <summary>
/// Обеспечивает наличие Python с зависимостями переводчика.
///
/// В режиме разработки (рядом найден репозиторий) используется системный Python.
/// В портативном режиме распаковывается встроенный embeddable-Python и
/// автоматически устанавливаются зависимости (torch и др.) — интернет нужен
/// только при первом запуске. Модель переводчик скачивает сам.
/// </summary>
public sealed class PythonProvisioner
{
    public async Task<string> EnsureAsync(IProgress<string>? progress, CancellationToken cancellationToken)
    {
        var explicitPython = Environment.GetEnvironmentVariable("EASYDTO_PYTHON");
        if (!string.IsNullOrWhiteSpace(explicitPython) && File.Exists(explicitPython))
        {
            return explicitPython;
        }

        // Режим разработки: есть репозиторий — используем системный Python.
        if (AppPaths.FindRepositoryRoot() is not null)
        {
            return "python";
        }

        var pythonExe = AppPaths.ProvisionedPythonExe;

        if (!File.Exists(pythonExe))
        {
            progress?.Report("Первый запуск: распаковка встроенного Python…");
            ExtractEmbeddedPython();
        }

        if (!IsPipInstalled())
        {
            progress?.Report("Первый запуск: установка pip…");
            await RunAsync(
                pythonExe,
                new[] { AppPaths.GetPipScript },
                AppPaths.ProvisionedPythonDirectory,
                progress,
                cancellationToken).ConfigureAwait(false);
        }

        // Хэш requirements.txt: если он изменился — переустанавливаем зависимости.
        var requirementsHash = ComputeRequirementsHash();
        var installedHash = File.Exists(AppPaths.DependenciesMarker)
            ? File.ReadAllText(AppPaths.DependenciesMarker).Trim()
            : null;

        if (!string.Equals(installedHash, requirementsHash, StringComparison.OrdinalIgnoreCase))
        {
            progress?.Report(
                "Установка зависимостей (torch, transformers и др.). " +
                "Скачивание может занять несколько минут…");
            await RunAsync(
                pythonExe,
                new[]
                {
                    "-m", "pip", "install",
                    "--no-warn-script-location",
                    "--disable-pip-version-check",
                    "-r", AppPaths.RequirementsFile,
                },
                AppPaths.ProvisionedPythonDirectory,
                progress,
                cancellationToken).ConfigureAwait(false);

            Directory.CreateDirectory(AppPaths.RuntimeRoot);
            File.WriteAllText(AppPaths.DependenciesMarker, requirementsHash);
            progress?.Report("Зависимости установлены.");
        }

        return pythonExe;
    }

    private static void ExtractEmbeddedPython()
    {
        var target = AppPaths.ProvisionedPythonDirectory;
        Directory.CreateDirectory(target);

        var zip = AppPaths.EmbeddedPythonZip;
        if (!File.Exists(zip))
        {
            throw new FileNotFoundException(
                "Не найден встроенный дистрибутив Python (Assets\\python-embed.zip).", zip);
        }

        ZipFile.ExtractToDirectory(zip, target, overwriteFiles: true);
        EnableSite(target);
    }

    // В embeddable-Python нужно включить site и путь site-packages,
    // иначе не работают pip и импорт установленных пакетов.
    private static void EnableSite(string pythonDir)
    {
        var pth = Directory.EnumerateFiles(pythonDir, "python*._pth").FirstOrDefault();
        if (pth is null)
        {
            return;
        }

        var lines = File.ReadAllLines(pth).ToList();

        for (var i = 0; i < lines.Count; i++)
        {
            if (lines[i].Trim().Equals("#import site", StringComparison.OrdinalIgnoreCase))
            {
                lines[i] = "import site";
            }
        }

        if (!lines.Any(line => line.Trim().Equals("import site", StringComparison.OrdinalIgnoreCase)))
        {
            lines.Add("import site");
        }

        var hasSitePackages = lines.Any(line =>
            line.Trim().Equals("Lib\\site-packages", StringComparison.OrdinalIgnoreCase) ||
            line.Trim().Equals("Lib/site-packages", StringComparison.OrdinalIgnoreCase));
        if (!hasSitePackages)
        {
            lines.Add("Lib\\site-packages");
        }

        File.WriteAllLines(pth, lines);
    }

    private static bool IsPipInstalled()
    {
        var pip = Path.Combine(AppPaths.ProvisionedPythonDirectory, "Lib", "site-packages", "pip");
        return Directory.Exists(pip);
    }

    private static string ComputeRequirementsHash()
    {
        if (!File.Exists(AppPaths.RequirementsFile))
        {
            return "no-requirements";
        }

        using var stream = File.OpenRead(AppPaths.RequirementsFile);
        var hash = SHA256.HashData(stream);
        return Convert.ToHexString(hash);
    }

    private static async Task RunAsync(
        string executable,
        IReadOnlyList<string> arguments,
        string workingDirectory,
        IProgress<string>? progress,
        CancellationToken cancellationToken)
    {
        var startInfo = new ProcessStartInfo
        {
            FileName = executable,
            WorkingDirectory = workingDirectory,
            UseShellExecute = false,
            CreateNoWindow = true,
            RedirectStandardOutput = true,
            RedirectStandardError = true,
            StandardOutputEncoding = Encoding.UTF8,
            StandardErrorEncoding = Encoding.UTF8,
        };

        foreach (var argument in arguments)
        {
            startInfo.ArgumentList.Add(argument);
        }

        startInfo.Environment["PYTHONUNBUFFERED"] = "1";
        startInfo.Environment["PYTHONIOENCODING"] = "utf-8";

        using var process = new Process { StartInfo = startInfo, EnableRaisingEvents = true };
        var tail = new Queue<string>();

        void OnLine(string? line)
        {
            if (string.IsNullOrWhiteSpace(line))
            {
                return;
            }

            tail.Enqueue(line.Trim());
            while (tail.Count > 8)
            {
                tail.Dequeue();
            }
        }

        process.OutputDataReceived += (_, args) => OnLine(args.Data);
        process.ErrorDataReceived += (_, args) => OnLine(args.Data);

        try
        {
            if (!process.Start())
            {
                throw new InvalidOperationException($"Не удалось запустить {executable}.");
            }
        }
        catch (System.ComponentModel.Win32Exception exception)
        {
            throw new InvalidOperationException(
                $"Не удалось запустить {executable}.", exception);
        }

        process.BeginOutputReadLine();
        process.BeginErrorReadLine();

        await process.WaitForExitAsync(cancellationToken).ConfigureAwait(false);

        if (process.ExitCode != 0)
        {
            var details = tail.Count > 0
                ? Environment.NewLine + "Последние строки вывода:" + Environment.NewLine +
                  string.Join(Environment.NewLine, tail)
                : string.Empty;
            throw new InvalidOperationException(
                $"Команда завершилась с кодом {process.ExitCode}: {executable} {string.Join(' ', arguments)}.{details}");
        }
    }
}
