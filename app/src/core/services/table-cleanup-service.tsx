import { MultiplicityDict } from "../models";
import { StringSearchService } from "./string-search-service";

/*
    Очистка текста, скопированного из таблицы СА.

    При копировании таблицы вместе с полями попадает «мусор»: пустые
    строки, комментарии-гиперссылки, пояснения, флажки («(отметить)»)
    и значения перечислений в кавычках.

    Поле в таблице СА занимает несколько строк (название, тип,
    множественность, имя), поэтому такие строки склеиваются в одну —
    «описание тип множественность [имя]». Уже склеенные строки
    (формат генератора) остаются без изменений.
*/
export class TableCleanupService {
    /*
        Приводит вставленный из СА текст к списку строк-полей.
        Пустые строки и мусор удаляются, разорванные поля склеиваются.
    */
    public static cleanup(text: string): string {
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
