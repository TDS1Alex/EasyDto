import { MultiplicityDict, TypeDict } from "../models";
import { StringSearchService } from "./string-search-service";

/*
    Очистка текста, скопированного из таблицы СА.

    Поддерживаются два вида входных данных:
      1) Готовая структура (строки «описание тип множественность [имя]») —
         строки нормализуются и при необходимости склеиваются.
      2) HTML-разметка таблицы СА (копирование страницы целиком) — поля
         извлекаются по ячейкам строк <tr>: описание, тип, множественность
         и, при наличии, готовое имя.

    Разбор по ячейкам таблицы надёжнее разбора «по строкам»: тип и
    множественность берутся из отдельных колонок, а не угадываются.
*/
export class TableCleanupService {
    /*
        Приводит вставленные данные к списку строк-полей.
        HTML-таблица разбирается по ячейкам, обычный текст — по строкам.
    */
    public static cleanup(text: string): string {
        if (this.isHtmlTable(text)) {
            return this.cleanupHtmlTable(text);
        }
        return this.cleanupPlainText(text);
    }

    /*
        Признак HTML-таблицы: наличие тегов строки/ячейки/таблицы.
    */
    public static isHtmlTable(text: string): boolean {
        return /<\s*(?:table|tbody|thead|tr|td|th)\b/i.test(text);
    }

    /* ----------------------- Разбор HTML-таблицы ----------------------- */

    /*
        Разбирает таблицу и возвращает строки-поля формата
        «описание тип множественность [имя]».
    */
    private static cleanupHtmlTable(html: string): string {
        return this.extractRows(html)
            .map(cells => this.buildField(cells))
            .filter((field): field is string => field !== null)
            .join('\n');
    }

    /*
        Возвращает строки таблицы, где каждая строка — список
        текстов ячеек без HTML-разметки.
    */
    private static extractRows(html: string): string[][] {
        const rows: string[][] = [];
        const rowRegex = /<tr\b[^>]*>([\s\S]*?)<\/tr>/gi;
        let rowMatch: RegExpExecArray | null;

        while ((rowMatch = rowRegex.exec(html)) !== null) {
            const cells = this.extractCells(rowMatch[1]);
            if (cells.length > 0) {
                rows.push(cells);
            }
        }

        return rows;
    }

    private static extractCells(rowHtml: string): string[] {
        const cells: string[] = [];
        const cellRegex = /<(?:td|th)\b[^>]*>([\s\S]*?)<\/(?:td|th)>/gi;
        let cellMatch: RegExpExecArray | null;

        while ((cellMatch = cellRegex.exec(rowHtml)) !== null) {
            cells.push(this.htmlToText(cellMatch[1]));
        }

        return cells;
    }

    /*
        Собирает строку-поле из ячеек строки таблицы.

        Описание — непустые ячейки до колонки с типом (включая отступы
        вида «-» для вложенных объектов). Тип и множественность берутся
        из своих колонок. Имя добавляется, только если ячейка после
        множественности целиком является латинским идентификатором —
        иначе это примечание, а не готовое имя.
    */
    private static buildField(cells: string[]): string | null {
        const typeIndex = cells.findIndex(cell => this.isTypeCell(cell));
        if (typeIndex < 0) {
            return null;
        }

        const multiplicityIndex = cells.findIndex(
            (cell, index) => index > typeIndex && this.isMultiplicityCell(cell),
        );
        if (multiplicityIndex < 0) {
            return null;
        }

        const descriptionParts = cells.slice(0, typeIndex).filter(cell => cell !== '');
        if (descriptionParts.length === 0) {
            return null;
        }

        const parts = [...descriptionParts, cells[typeIndex], cells[multiplicityIndex]];

        // Готовое имя присутствует только в режиме «Готовые названия».
        const nameCandidate = cells[multiplicityIndex + 1];
        if (nameCandidate && this.isNameToken(nameCandidate)) {
            parts.push(nameCandidate);
        }

        return parts.join(' ');
    }

    /*
        Ячейка содержит тип, если её текст (без суффикса длины «(32)»)
        совпадает с известным типом.
    */
    private static isTypeCell(cell: string): boolean {
        const word = cell.replace(/\(\d+\)$/, '').trim();
        return word !== '' && TypeDict[word] !== undefined;
    }

    private static isMultiplicityCell(cell: string): boolean {
        return MultiplicityDict[cell] !== undefined;
    }

    /*
        Имя поля — латинский идентификатор целиком, без пояснений.
    */
    private static isNameToken(cell: string): boolean {
        return /^[A-Za-z_][A-Za-z0-9_]*$/.test(cell);
    }

    /*
        Преобразует содержимое ячейки в чистый текст: убирает макросы
        Jira и теги, раскрывает HTML-сущности и схлопывает пробелы.
    */
    private static htmlToText(html: string): string {
        return this.stripJiraMacros(html)
            .replace(/<[^>]*>/g, ' ')
            .replace(/&nbsp;/gi, ' ')
            .replace(/&/gi, '&')
            .replace(/</gi, '<')
            .replace(/>/gi, '>')
            .replace(/"/gi, '"')
            .replace(/'/gi, "'")
            .replace(/&#x([0-9a-f]+);/gi, (_, code: string) => this.decodeEntity(code, 16))
            .replace(/&#(\d+);/g, (_, code: string) => this.decodeEntity(code, 10))
            .replace(/\s+/g, ' ')
            .trim();
    }

    private static decodeEntity(code: string, radix: number): string {
        const value = parseInt(code, radix);
        return Number.isFinite(value) && value >= 0 && value <= 0x10FFFF
            ? String.fromCodePoint(value)
            : '';
    }

    /*
        Удаляет из разметки ячейки макросы Jira (ссылки на задачи вида
        «PFDO-8295 - Доработки по ЕФТТ июнь 2026 To Do»). Confluence
        добавляет их к описанию поля как аннотацию, поэтому в описании
        они являются мусором. Макрос содержит вложенные <span>, поэтому
        вырезаем его вместе с содержимым по парным тегам.
    */
    private static stripJiraMacros(html: string): string {
        const openTagRegex = /<span\b[^>]*class="[^"]*\bjira-issue\b[^"]*"[^>]*>/gi;
        let result = '';
        let index = 0;
        let match: RegExpExecArray | null;

        while ((match = openTagRegex.exec(html)) !== null) {
            if (match.index < index) {
                continue;
            }

            const closeEnd = this.findSpanEnd(html, openTagRegex.lastIndex);
            if (closeEnd < 0) {
                break;
            }

            result += html.slice(index, match.index) + ' ';
            index = closeEnd;
            openTagRegex.lastIndex = closeEnd;
        }

        return result + html.slice(index);
    }

    /*
        Возвращает позицию сразу после закрывающего </span>, парного
        открывающему тегу на позиции fromIndex. Учитывает вложенность.
    */
    private static findSpanEnd(html: string, fromIndex: number): number {
        const spanTagRegex = /<\/?span\b[^>]*>/gi;
        spanTagRegex.lastIndex = fromIndex;
        let depth = 1;
        let match: RegExpExecArray | null;

        while ((match = spanTagRegex.exec(html)) !== null) {
            depth += match[0].charAt(1) === '/' ? -1 : 1;
            if (depth === 0) {
                return match.index + match[0].length;
            }
        }

        return -1;
    }

    /* -------------------- Разбор готовой структуры -------------------- */

    /*
        Приводит вставленный из СА текст к списку строк-полей.
        Пустые строки и мусор удаляются, разорванные поля склеиваются.
    */
    private static cleanupPlainText(text: string): string {
        const lines = text
            .split(/\r?\n/)
            .map(line => line.trim())
            .filter(line => line !== '' && !this.isGarbage(line));

        return this.groupFields(lines).join('\n');
    }

    /*
        Склеивает строки таблицы СА в строки-поля.

        Поле начинается с описания — первой «простой» строки блока.
        Строки между описанием и типом (комментарии, ссылки) считаются
        мусором. Поле завершается именем, которое идёт сразу после
        множественности. Строки без множественности отбрасываются, как и
        раньше, поэтому уже очищенный ввод остаётся без изменений.
    */
    private static groupFields(lines: string[]): string[] {
        const fields: string[] = [];
        let current: string[] = [];
        let state: 'description' | 'skip' | 'body' | 'name' = 'description';

        const closeField = () => {
            if (this.hasMultiplicity(current)) {
                fields.push(current.join(' '));
            }
            current = [];
            state = 'description';
        };

        for (const line of lines) {
            const parts = line.split(/\s+/).filter(part => part !== '');
            const hasType = this.hasType(parts);
            const hasMultiplicity = this.hasMultiplicity(parts);

            if (state === 'name') {
                if (this.isName(parts[0])) {
                    // Имя поля — первый токен строки после множественности.
                    current.push(parts[0]);
                    closeField();
                    continue;
                }
                // Имени нет: поле всё равно закрываем, а строку разбираем
                // заново как начало следующего поля.
                closeField();
            }

            if (state === 'description') {
                if (hasType || hasMultiplicity) {
                    state = 'body';
                } else {
                    // Первая простая строка блока — описание поля.
                    current.push(...parts);
                    state = 'skip';
                    continue;
                }
            } else if (state === 'skip') {
                if (hasType || hasMultiplicity) {
                    state = 'body';
                } else {
                    // Простые строки между описанием и типом — мусор.
                    continue;
                }
            }

            // state === 'body'
            let closed = false;
            for (let i = 0; i < parts.length; i++) {
                current.push(parts[i]);
                if (MultiplicityDict[parts[i]]) {
                    if (i + 1 < parts.length) {
                        // Имя идёт на той же строке, что и множественность.
                        current.push(parts[i + 1]);
                        closed = true;
                    } else {
                        // Имя ожидается на следующей строке.
                        state = 'name';
                    }
                    break;
                }
            }
            if (closed) {
                closeField();
            }
        }

        closeField();
        return fields;
    }

    /*
        Простая строка не содержит типа: используется для отличия
        описания поля от строки с типом.
    */
    private static hasType(parts: string[]): boolean {
        return StringSearchService.findType(parts) !== null;
    }

    private static hasMultiplicity(parts: string[]): boolean {
        return parts.some(part => MultiplicityDict[part]);
    }

    /*
        Имя поля — латинский идентификатор, а не русское описание.
    */
    private static isName(token: string): boolean {
        return /^[A-Za-z_]/.test(token);
    }

    /*
        Мусорные строки: флажки, ссылки, пояснения и значения в кавычках.
    */
    private static isGarbage(line: string): boolean {
        return /^\(?\s*отметить\s*\)?$/i.test(line)
            || /^https?:\/\//i.test(line)
            || /^["«»].*["«»]$/.test(line)
            || /ссылка\s+на/i.test(line)
            || /исходя из схемы/i.test(line)
            || /сортировка|навигация/i.test(line);
    }
}
