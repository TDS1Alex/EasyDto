import { MultiplicityDict } from "../models";

/*
    Очистка текста, скопированного из таблицы СА.

    При простом копировании таблицы в буфер обмена вместе с полями
    попадает «мусор»: пустые строки, гиперссылки на связанные типы
    («Ссылка на ...»), пояснения («Исходя из схемы ожидаются значения:»)
    и значения перечислений в кавычках («Единовременный»).

    Полезной считается только строка-поле: она обязательно содержит
    множественность (1, 0..1, 0..*, 1..*) отдельным словом. Всё
    остальное отбрасывается.
*/
export class TableCleanupService {
    /*
        Приводит вставленный из СА текст к списку строк-полей.
        Пустые строки и строки без множественности удаляются,
        у оставшихся строк обрезаются краевые пробелы.
    */
    public static cleanup(text: string): string {
        const rows: string[] = [];

        for (const rawLine of text.split(/\r?\n/)) {
            const line = rawLine.replace(/[ \t]+$/, '').trim();
            if (line === '') {
                continue;
            }

            if (this.isFieldRow(line)) {
                rows.push(line);
            }
        }

        return rows.join('\n');
    }

    /*
        Строка является полем, если содержит множественность отдельным словом.
        Это отсекает заголовки таблиц, пояснения, ссылки и значения перечислений.
    */
    private static isFieldRow(line: string): boolean {
        const parts = line.split(/\s+/).filter(part => part !== '');
        return parts.some(part => MultiplicityDict[part]);
    }
}
