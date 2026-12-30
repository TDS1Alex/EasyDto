using System.IO;

namespace EasyDTO.Services;

/// <summary>
/// Определяет расположение ресурсов EasyDTO: как встроенных рядом с
/// приложением (портативный режим), так и в репозитории (режим разработки).
/// </summary>
public static class AppPaths
{
    public static string BaseDirectory => AppContext.BaseDirectory;

    public static string? FindRepositoryRoot()
    {
        var configuredRoot = Environment.GetEnvironmentVariable("EASYDTO_REPO_ROOT");
        if (!string.IsNullOrWhiteSpace(configuredRoot) && IsRepositoryRoot(configuredRoot))
        {
            return Path.GetFullPath(configuredRoot);
        }

        var starts = new[] { AppContext.BaseDirectory, Directory.GetCurrentDirectory() };
        foreach (var start in starts)
        {
            var directory = new DirectoryInfo(start);
            for (var depth = 0; depth < 10 && directory is not null; depth++)
            {
                if (IsRepositoryRoot(directory.FullName))
                {
                    return directory.FullName;
                }

                directory = directory.Parent;
            }
        }

        return null;
    }

    public static bool IsRepositoryRoot(string directory) =>
        File.Exists(Path.Combine(directory, "ai-translator", "app.py")) &&
        Directory.Exists(Path.Combine(directory, "app"));

    /// <summary>
    /// Каталог веб-сборки: сначала встроенный рядом с exe (web), затем из репозитория.
    /// </summary>
    public static string ResolveWebDirectory()
    {
        var bundled = Path.Combine(BaseDirectory, "web");
        if (File.Exists(Path.Combine(bundled, "index.html")))
        {
            return bundled;
        }

        var repo = FindRepositoryRoot();
        if (repo is not null)
        {
            var dist = Path.Combine(repo, "app", "dist");
            if (File.Exists(Path.Combine(dist, "index.html")))
            {
                return dist;
            }
        }

        return bundled;
    }

    /// <summary>
    /// Каталог скриптов переводчика: сначала встроенный (python), затем из репозитория.
    /// </summary>
    public static string ResolveTranslatorDirectory()
    {
        var bundled = Path.Combine(BaseDirectory, "python");
        if (File.Exists(Path.Combine(bundled, "app.py")))
        {
            return bundled;
        }

        var repo = FindRepositoryRoot();
        if (repo is not null)
        {
            return Path.Combine(repo, "ai-translator");
        }

        return bundled;
    }

    public static string EmbeddedPythonZip => Path.Combine(BaseDirectory, "Assets", "python-embed.zip");

    public static string GetPipScript => Path.Combine(BaseDirectory, "Assets", "get-pip.py");

    public static string RequirementsFile => Path.Combine(ResolveTranslatorDirectory(), "requirements.txt");

    /// <summary>Каталог для провижининга (Python, зависимости, модель) в профиле пользователя.</summary>
    public static string RuntimeRoot =>
        Path.Combine(
            Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
            "EasyDTO",
            "runtime");

    public static string ProvisionedPythonDirectory => Path.Combine(RuntimeRoot, "python");

    public static string ProvisionedPythonExe => Path.Combine(ProvisionedPythonDirectory, "python.exe");

    public static string DependenciesMarker => Path.Combine(RuntimeRoot, ".deps-ok");

    /// <summary>
    /// Каталог модели: из репозитория (режим разработки) либо в профиле пользователя.
    /// </summary>
    public static string ResolveModelDirectory()
    {
        var repo = FindRepositoryRoot();
        if (repo is not null)
        {
            var repoModels = Path.Combine(repo, "ai-translator", "models");
            if (Directory.Exists(repoModels))
            {
                return repoModels;
            }
        }

        return Path.Combine(RuntimeRoot, "models");
    }

    public static string WebViewUserDataFolder =>
        Path.Combine(
            Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
            "EasyDTO",
            "WebView2");
}
