import { Class, Enum, GeneratedFile, Technology } from "../models";
import { CSharpMapper, GrpcMapper, JavaScriptMapper } from "../mappers";

export class GenerateDtoService {
    /*
        namespace — пользовательское пространство имён, в которое
        помещается сгенерированный DTO. Для C# это file-scoped namespace,
        для gRPC — объявление package. Если значение пустое, оно не влияет
        на результат.
    */
    public static generateAllDto(classes: Class[], technology: Technology, needComments: boolean,
        includeEnumDeclarations: boolean = true, namespace: string = '') {
        let dtoText = '';

        switch(technology) {
            case Technology.CSharp:
                classes.forEach(currentClass => {
                    dtoText += CSharpMapper.generateCSharpDto(
                        currentClass,
                        dtoText,
                        needComments,
                        includeEnumDeclarations,
                    );
                });
                // Системные using-и идут первыми, затем — пространство имён.
                dtoText = CSharpMapper.generateCSharpUsings(classes)
                    + CSharpMapper.applyNamespace(dtoText, namespace);
                break;

            case Technology.JavaScript:
                classes.forEach(currentClass => {
                    dtoText += JavaScriptMapper.generateJavaScriptDto(
                        currentClass,
                        dtoText,
                        includeEnumDeclarations,
                    );
                });
                break;
                
            case Technology.Grpc:
                classes.forEach(currentClass => {
                    dtoText += GrpcMapper.generateGrpcDto(
                        currentClass,
                        dtoText,
                        includeEnumDeclarations,
                    );
                });
                // Пространство имён proto добавляется в начало результата.
                dtoText = GrpcMapper.applyNamespace(dtoText, namespace);
                break;

            default:
                classes.forEach(currentClass => {
                    dtoText += CSharpMapper.generateCSharpDto(
                        currentClass,
                        dtoText,
                        needComments,
                        includeEnumDeclarations,
                    );
                });
                // Системные using-и идут первыми, затем — пространство имён.
                dtoText = CSharpMapper.generateCSharpUsings(classes)
                    + CSharpMapper.applyNamespace(dtoText, namespace);
                break;
        }

        // Файл не должен заканчиваться пустыми строками.
        return this.trimTrailingBlankLines(dtoText);
    }

    /*
        Генерация результата как набора отдельных файлов: на одну DTO —
        один файл (по код-стайлу команды). Имя файла равно имени объекта.

        Разделение на файлы применяется только к C# и TypeScript.
        Для C# каждый файл получает собственные using-и (рассчитанные
        по этому классу) и пространство имён. Для gRPC результат остаётся
        единым proto-файлом.
    */
    public static generateDtoFiles(
        classes: Class[],
        technology: Technology,
        needComments: boolean,
        includeEnumDeclarations: boolean = true,
        namespace: string = '',
    ): GeneratedFile[] {
        switch (technology) {
            case Technology.CSharp:
                return classes.map(currentClass =>
                    this.createCSharpFile(currentClass, needComments, includeEnumDeclarations, namespace));

            case Technology.JavaScript:
                return classes.map(currentClass => {
                    const name = currentClass.name;
                    const content = JavaScriptMapper.generateJavaScriptDto(
                        currentClass,
                        '',
                        includeEnumDeclarations,
                    );
                    return new GeneratedFile(
                        name,
                        `${this.sanitizeFileName(name)}.ts`,
                        this.trimTrailingBlankLines(content),
                    );
                });

            case Technology.Grpc: {
                // gRPC сохраняет прежнее поведение — единый proto-файл.
                const content = this.generateAllDto(
                    classes,
                    technology,
                    needComments,
                    includeEnumDeclarations,
                    namespace,
                );
                const name = classes[0]?.name ?? 'dto';
                return [new GeneratedFile(name, `${this.sanitizeFileName(name)}.proto`, content)];
            }

            default:
                return classes.map(currentClass =>
                    this.createCSharpFile(currentClass, needComments, includeEnumDeclarations, namespace));
        }
    }

    private static createCSharpFile(
        currentClass: Class,
        needComments: boolean,
        includeEnumDeclarations: boolean,
        namespace: string,
    ): GeneratedFile {
        const name = CSharpMapper.capitalizeFirstLetter(currentClass.name);
        const body = CSharpMapper.generateCSharpDto(
            currentClass,
            '',
            needComments,
            includeEnumDeclarations,
        );
        // Для каждого файла — только те using-и, что нужны этому классу.
        // Порядок: using-и, затем namespace, затем тело класса.
        const content = CSharpMapper.generateCSharpUsings([currentClass])
            + CSharpMapper.applyNamespace(body, namespace);
        return new GeneratedFile(name, `${this.sanitizeFileName(name)}.cs`, this.trimTrailingBlankLines(content));
    }

    /*
        Убирает символы, недопустимые в имени файла Windows.
        Пробелы сохраняются — имя файла должно совпадать с именем объекта.
    */
    private static sanitizeFileName(name: string): string {
        return name.replace(/[\\/:*?"<>|]/g, '').trim();
    }

    /*
        Убирает пустые строки в конце сгенерированного файла: содержимое
        должно заканчиваться единственным переводом строки после последней
        закрывающей скобки.
    */
    private static trimTrailingBlankLines(text: string): string {
        const trimmed = text.replace(/\s+$/, '');
        return trimmed === '' ? '' : `${trimmed}\n`;
    }

    /*
        Генерация только перечислений — для случая, когда на вход
        подана одна таблица перечисления без описания DTO.
    */
    public static generateAllEnums(enums: Enum[], technology: Technology, needComments: boolean) {
        switch (technology) {
            case Technology.CSharp:
                return CSharpMapper.generateCSharpEnums(enums, needComments);

            case Technology.JavaScript:
                return JavaScriptMapper.generateJavaScriptEnums(enums);

            case Technology.Grpc:
                return GrpcMapper.generateGrpcEnums(enums);

            default:
                return CSharpMapper.generateCSharpEnums(enums, needComments);
        }
    }
}