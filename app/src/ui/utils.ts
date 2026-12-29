export function cx(...values: Array<string | false | null | undefined>): string {
    return values.filter(Boolean).join(' ');
}

export function pluralize(count: number, one: string, few: string, many: string): string {
    const value = Math.abs(count) % 100;
    const last = value % 10;
    if (value > 10 && value < 20) return many;
    if (last === 1) return one;
    if (last >= 2 && last <= 4) return few;
    return many;
}

export function formatBytes(bytes: number): string {
    if (bytes < 1024) return `${bytes} Б`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} КБ`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} МБ`;
}

export function downloadFile(filename: string, content: string, mime = 'text/plain;charset=utf-8'): void {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
}

export function downloadText(filename: string, content: string): void {
    downloadFile(filename, content);
}

export function downloadJson(filename: string, content: string): void {
    downloadFile(filename, content, 'application/json;charset=utf-8');
}

export function countLines(value: string): number {
    return value === '' ? 0 : value.split('\n').filter(line => line.trim() !== '').length;
}

/*
    Читает текст из буфера обмена. Возвращает null, если доступ к буферу
    запрещён (например, в WebView2/браузере без разрешения).
*/
export async function readText(): Promise<string | null> {
    try {
        if (navigator.clipboard?.readText) {
            return await navigator.clipboard.readText();
        }
    } catch {
        // Чтение буфера требует разрешения и защищённого контекста.
    }

    return null;
}

export async function copyText(text: string): Promise<boolean> {
    try {
        if (navigator.clipboard?.writeText) {
            await navigator.clipboard.writeText(text);
            return true;
        }
    } catch {
        // WebView2 может запретить Clipboard API без фокуса — используем fallback.
    }

    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.top = '-1000px';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.focus();
    area.select();

    try {
        return document.execCommand('copy');
    } catch {
        return false;
    } finally {
        area.remove();
    }
}

/*
    Файл для копирования в буфер обмена (как файл, а не как текст).
*/
export interface ClipboardFile {
    name: string;
    content: string;
}

interface WebViewBridge {
    postMessage: (message: unknown) => void;
    addEventListener: (type: 'message', listener: (event: MessageEvent) => void) => void;
    removeEventListener: (type: 'message', listener: (event: MessageEvent) => void) => void;
}

/*
    Мост WebView2. В desktop-оболочке EasyDTO интерфейс загружается в
    WebView2, поэтому window.chrome.webview доступен. Через него можно
    попросить нативную оболочку положить файлы в буфер обмена в виде
    списка файлов (чтобы их можно было вставить в проводник).
*/
export function getWebViewBridge(): WebViewBridge | null {
    const bridge = (window as unknown as { chrome?: { webview?: WebViewBridge } }).chrome?.webview;
    return bridge && typeof bridge.postMessage === 'function' ? bridge : null;
}

/*
    Просит desktop-оболочку скопировать файлы в буфер обмена как файлы.
    Возвращает false, если мост недоступен (например, в обычном браузере).
*/
export function requestCopyFilesToClipboard(files: ClipboardFile[]): boolean {
    const bridge = getWebViewBridge();
    if (!bridge) {
        return false;
    }
    bridge.postMessage({ type: 'easydto:copy-files', files });
    return true;
}
