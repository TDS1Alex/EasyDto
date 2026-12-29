import { Class, Parameter, Enum, EnumValue, Multiplicity, MultiplicityDict } from "../models";
import { normalizeRuleSource, type RuleMap } from "../rules/rule-set";
import { AiService } from "./ai-service";
import { EnumService } from "./enum-service";
import { StringSearchService } from "./string-search-service";

/*
    Фрагмент описания: либо уже разрешённый перевод из набора правил
    (resolved = true), либо часть, которую нужно перевести ИИ.
*/
interface NameSegment {
    resolved: boolean;
    text: string;
}

export class CreateClassOrParameterService {

    public static async createDefaultClass(comment: string, rules?: RuleMap, isNameExist: boolean = false): Promise<Class> {
        if (comment) {
            // Режим «Готовые названия» — имя используется как есть, без перевода.
            if (isNameExist) {
                return new Class(comment, false, Multiplicity.Singular, comment, 0);
            }

            const translatedName = await this.resolveName(comment, rules);
            return new Class(translatedName, false, Multiplicity.Singular, comment, 0);
        }
        return new Class("DefaultName", false, Multiplicity.Singular, "DefaultName", 0);
    }

    /*
        Применяет постфикс к имени DTO. Постфикс не переводится — он просто
        приписывается в конец. Если имя уже заканчивается на этот постфикс,
        дублирования не происходит.
    */
    public static applySuffix(name: string, suffix: string): string {
        const trimmedName = name.trim();
        const trimmedSuffix = suffix.trim();

        if (!trimmedName || !trimmedSuffix) {
            return trimmedName;
        }

        return trimmedName.endsWith(trimmedSuffix) ? trimmedName : trimmedName + trimmedSuffix;
    }

    /*
        Применяет префикс к имени DTO. Префикс не переводится — он просто
        приписывается в начало. Если имя уже начинается с этого префикса,
        дублирования не происходит.
    */
    public static applyPrefix(name: string, prefix: string): string {
        const trimmedName = name.trim();
        const trimmedPrefix = prefix.trim();

        if (!trimmedName || !trimmedPrefix) {
            return trimmedName;
        }

        return trimmedName.startsWith(trimmedPrefix) ? trimmedName : trimmedPrefix + trimmedName;
    }

    /*
        Настраивает имя корневого DTO.
        В режиме «Готовые названия» имя берётся как есть (без перевода).
        Иначе к уже полученному имени (переведённому или из набора правил)
        приписываются префикс и постфикс.
    */
    public static applyRootDtoName(
        root: Class,
        options: { name?: string; isNameExist?: boolean; prefix?: string; suffix?: string },
    ): void {
        const name = options.name?.trim() ?? '';
        const isNameExist = options.isNameExist ?? false;
        const prefix = options.prefix ?? '';
        const suffix = options.suffix ?? '';

        if (isNameExist && name) {
            root.name = this.applySuffix(this.applyPrefix(name, prefix), suffix);
            return;
        }

        root.name = this.applySuffix(this.applyPrefix(root.name, prefix), suffix);
    }

    public static async createClass(parts: string[], level: number, isNameExist: boolean, rules?: RuleMap): Promise<Class> {
        const multiplicityKeyIndex = parts.findIndex(e => MultiplicityDict[e]);

        const comment = StringSearchService.getComment(parts, 'объект');
        const name = await this.GetName(isNameExist, parts, multiplicityKeyIndex, comment, rules);
        const required = parts.some(p => RegExp("^1").test(p));
        const multiplicity = StringSearchService.getMultiplicity(parts);

        return new Class(name, required, multiplicity, comment, level);
    }

    public static async createEnum(parts: string[], isNameExist: boolean, rules?: RuleMap, values: EnumValue[] = []): Promise<Enum> {
        const multiplicityKeyIndex = parts.findIndex(e => MultiplicityDict[e]);

        const comment = StringSearchService.getComment(parts, 'перечисление');
        const name = await this.GetName(isNameExist, parts, multiplicityKeyIndex, comment, rules);
        const required = parts.some(p => RegExp("^1").test(p));
        const multiplicity = StringSearchService.getMultiplicity(parts);

        return new Enum(name, required, multiplicity, comment, values);
    }

    /*
        Создаёт отдельное перечисление по таблице СА, когда в описании
        нет строки-объявления DTO. Имя берётся из поля «Имя DTO»,
        затем из набора правил, затем переводится ИИ.
    */
    public static async createEnumFromTable(
        title: string,
        values: EnumValue[],
        explicitName: string,
        rules?: RuleMap,
    ): Promise<Enum> {
        const comment = EnumService.getEnumComment(title);
        let name = explicitName.trim();

        if (!name) {
            if (comment) {
                name = await this.resolveName(comment, rules);
            } else {
                name = 'Enum';
            }
        }

        return new Enum(name, false, Multiplicity.Singular, comment, values);
    }

    public static async createParameter(parts: string[], isNameExist: boolean, rules?: RuleMap): Promise<Parameter> {
        const multiplicityKeyIndex = parts.findIndex(e => MultiplicityDict[e]);
        const typeMatch = StringSearchService.findType(parts);

        if (multiplicityKeyIndex < 0 || !typeMatch) {
            throw new Error(`Не удалось определить тип или множественность: ${parts.join(' ')}`);
        }

        const afterKeyCount = isNameExist ? 2 : 1;
        const filteredParts = parts.slice(0, multiplicityKeyIndex + afterKeyCount);

        const multiplicity = StringSearchService.getMultiplicity(parts);
        const maxLenght = StringSearchService.getMaxLenght(filteredParts);
        const type = typeMatch.type;
        const comment = StringSearchService.getComment(parts, typeMatch.index);
        const name = await this.GetName(isNameExist, parts, multiplicityKeyIndex, comment, rules);

        const required = filteredParts.some(p => RegExp("^1").test(p));

        return new Parameter(name, required, multiplicity, type, maxLenght, comment);
    }

    /*
        Приоритет: явное имя → правило из набора → перевод ИИ.
    */
    private static async GetName(
        isNameExist: boolean,
        parts: string[],
        multiplicityKeyIndex: number,
        comment: string,
        rules?: RuleMap,
    ): Promise<string> {
        const explicitName = parts[multiplicityKeyIndex + 1];
        if (isNameExist && explicitName) {
            return explicitName;
        }

        return this.resolveName(comment, rules);
    }

    /*
        Определяет имя по описанию с учётом набора правил.
        Если всё описание целиком есть в наборе — берётся его перевод.
        Иначе описание разбивается на слова, самые длинные фрагменты,
        найденные в наборе, берутся из набора, а остальные части
        переводятся ИИ. Найденное и переведённое склеиваются в одно имя.
    */
    private static async resolveName(comment: string, rules?: RuleMap): Promise<string> {
        const wholeRule = rules?.get(normalizeRuleSource(comment));
        if (wholeRule) {
            return wholeRule;
        }

        const words = comment.split(/\s+/).filter(word => word !== '');
        const segments = rules ? this.splitByRules(words, rules) : [];

        // Нет правил или ни один фрагмент не найден — переводим описание
        // целиком, как раньше.
        if (segments.every(segment => !segment.resolved)) {
            return this.mergeWords(await AiService.translateName(comment));
        }

        const parts: string[] = [];
        for (const segment of segments) {
            if (segment.resolved) {
                parts.push(segment.text);
            } else {
                parts.push(this.mergeWords(await AiService.translateName(segment.text)));
            }
        }
        const joined = this.removePunctuationMarks(parts.join(''));
        return this.sanitizeIdentifier(joined) || joined;
    }

    /*
        Разбивает слова описания на фрагменты. Для каждой позиции ищется
        самое длинное совпадение в наборе правил (фразы из нескольких слов
        тоже поддерживаются). Подряд идущие слова без совпадений
        объединяются в один фрагмент для перевода.
    */
    private static splitByRules(words: string[], rules: RuleMap): NameSegment[] {
        const segments: NameSegment[] = [];
        let index = 0;

        while (index < words.length) {
            let matchEnd = -1;
            let matchTarget: string | undefined;

            for (let end = words.length - 1; end >= index; end--) {
                const candidate = normalizeRuleSource(words.slice(index, end + 1).join(' '));
                const target = rules.get(candidate);
                if (target) {
                    matchEnd = end;
                    matchTarget = target;
                    break;
                }
            }

            if (matchEnd >= 0) {
                segments.push({ resolved: true, text: matchTarget! });
                index = matchEnd + 1;
                continue;
            }

            const lastSegment = segments[segments.length - 1];
            if (lastSegment && !lastSegment.resolved) {
                lastSegment.text = `${lastSegment.text} ${words[index]}`;
            } else {
                segments.push({ resolved: false, text: words[index] });
            }
            index++;
        }

        return segments;
    }

    private static mergeWords(translatedName: string): string {
        let words = translatedName.split(' ');
        words = this.removeArticles(words);
        words = this.setCapitalLetter(words);
        const merged = this.removePunctuationMarks(words.join(''));
        return this.sanitizeIdentifier(merged) || merged;
    }

    /*
        Приводит имя к виду корректного идентификатора: убирает посторонние
        символы и ведущие цифры. Перевод от ИИ иногда содержит лишние
        артефакты (например, «2001-2003 Foundation»), из-за которых имя
        перестаёт быть валидным («2001-2003Foundation»).
    */
    private static sanitizeIdentifier(name: string): string {
        return name.replace(/[^A-Za-z0-9_]/g, '').replace(/^\d+/, '');
    }

    private static removeArticles(words: string[]): string[] {
        const articles: string[] = ["a", "an", "the", "is", "to", "of"];
        return words.filter(word => !articles.includes(word.toLowerCase()));
    }

    private static setCapitalLetter(words: string[]): string[] {
        return words.map(word => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase());
    }

    private static removePunctuationMarks(word: string): string {
        return word.replace(/[.,?!]/g, '');
    }
}
