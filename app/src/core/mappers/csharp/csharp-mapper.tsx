import { Class, Parameter, Enum, Type, Multiplicity, Attribute } from "../../models";
import { CSharpTypeDict } from "./csharp-type-dict";

export class CSharpMapper {
    /*
        Классы-запросы (имя заканчивается на Query) наследуются от QueryBase
        из инфраструктурного пространства имён. Для них в using-и добавляется
        соответствующее пространство имён.
    */
    private static readonly QUERY_BASE_NAMESPACE = 'IRTech.AdditionalEducation.Infra.Query';
    private static readonly QUERY_CLASS_SUFFIX = 'Query';

    public static generateCSharpDto(currentClass: Class, dtoText: string, needComments: boolean,
        includeEnumDeclarations: boolean = true) {

        const className = this.capitalizeFirstLetter(currentClass.name);
        const classDeclaration = this.getClassDeclaration(className);

        if (needComments) {
            let classHeader: string = `/// <summary>\n`;
            classHeader += `/// ${this.capitalizeFirstLetter(currentClass.comment)}\n`;
            classHeader += `/// </summary>\n`;
            classHeader += classDeclaration;
            dtoText = classHeader;
        } else {
            dtoText = classDeclaration;
        }
        
        dtoText = this.generateParameters(currentClass.parameters, dtoText, needComments);

        if (currentClass.enums && currentClass.enums.length != 0) {
            dtoText = this.generateEnums(currentClass.enums, dtoText, needComments);
        }

        if (currentClass.objects && currentClass.objects.length != 0) {
            dtoText = this.generateObjects(currentClass.objects, dtoText, needComments);
        }

        dtoText += `}\n\n`;

        if (includeEnumDeclarations && currentClass.enums && currentClass.enums.length != 0) {
            dtoText = this.generateEnumDeclarations(currentClass.enums, dtoText, needComments);
        }

        return dtoText;
    }

    /*
        Генерация только перечислений — используется, когда на вход
        подана одна таблица перечисления без описания DTO.
    */
    public static generateCSharpEnums(enums: Enum[], needComments: boolean): string {
        return this.generateEnumDeclarations(enums, '', needComments);
    }

    /*
        Системные пространства имён, которые должны быть задействованы
        в сгенерированном DTO. Определяются по фактически используемым
        типам (DateOnly, DateTimeOffset, Guid) и атрибутам.
        Например: using System;
    */
    public static generateCSharpUsings(classes: Class[]): string {
        const namespaces = new Set<string>();

        classes.forEach(currentClass => this.collectNamespaces(currentClass, namespaces));

        if (namespaces.size === 0) {
            return '';
        }

        const preferredOrder = [
            'System',
            'System.Collections.Generic',
            'System.ComponentModel.DataAnnotations',
            this.QUERY_BASE_NAMESPACE,
        ];
        const ordered = [
            ...preferredOrder.filter(ns => namespaces.has(ns)),
            ...[...namespaces].filter(ns => !preferredOrder.includes(ns)).sort(),
        ];

        return ordered.map(ns => `using ${ns};`).join('\n') + '\n\n';
    }

    /*
        Помещает сгенерированный DTO в указанное пользователем пространство
        имён. Используется стиль file-scoped namespace (C# 10+), который не
        требует переотступать тело класса. Если пространство имён не задано,
        текст возвращается без изменений.
    */
    public static applyNamespace(dtoText: string, namespace: string): string {
        const trimmed = (namespace ?? '').trim();
        if (trimmed === '') {
            return dtoText;
        }
        return `namespace ${trimmed};\n\n${dtoText}`;
    }

    /*
        Рекурсивно собирает системные пространства имён, необходимые для
        класса и всех вложенных в него объектов.
    */
    private static collectNamespaces(currentClass: Class, namespaces: Set<string>): void {
        if (this.isQueryClassName(this.capitalizeFirstLetter(currentClass.name))) {
            namespaces.add(this.QUERY_BASE_NAMESPACE);
        }

        currentClass.parameters?.forEach(param => {
            const isCollection = param.multiplicity === Multiplicity.Collection;
            const isIgnore = param.type !== Type.String;
            const attribute = new Attribute(param.required, isCollection, false, isIgnore, param.maxLenght);

            if (isCollection) {
                namespaces.add('System.Collections.Generic');
            }
            if (!isIgnore && (attribute.required || attribute.minLength || attribute.maxLenght)) {
                namespaces.add('System.ComponentModel.DataAnnotations');
            }
            if (param.type === Type.Date || param.type === Type.DateTime || param.type === Type.Guid) {
                namespaces.add('System');
            }
        });

        currentClass.enums?.forEach(currentEnum => {
            const isCollection = currentEnum.multiplicity === Multiplicity.Collection;
            const attribute = new Attribute(currentEnum.required, isCollection, true, false);

            if (isCollection) {
                namespaces.add('System.Collections.Generic');
            }
            if (attribute.required || attribute.minLength || attribute.maxLenght) {
                namespaces.add('System.ComponentModel.DataAnnotations');
            }
        });

        currentClass.objects?.forEach(object => {
            const isCollection = object.multiplicity === Multiplicity.Collection;
            const attribute = new Attribute(object.required, isCollection, true, false);

            if (isCollection) {
                namespaces.add('System.Collections.Generic');
            }
            if (attribute.required || attribute.minLength || attribute.maxLenght) {
                namespaces.add('System.ComponentModel.DataAnnotations');
            }

            this.collectNamespaces(object, namespaces);
        });
    }

    private static generateParameters(parameters: Parameter[], dtoText: string, needComments: boolean): string {
        parameters.forEach(param => {
            const isCollection = param.multiplicity === Multiplicity.Collection;
            const isIgnore = param.type !== Type.String;
            const attribute = new Attribute(param.required, isCollection, false, isIgnore, param.maxLenght);

            if (needComments) {
                dtoText = this.getComment(param.comment, dtoText);
            }
            
            dtoText += attribute.getAttribute();
            dtoText += this.getProperty(param.name, param.required, isCollection, false, false, param.type);
            dtoText = this.lineBreak(parameters, param, dtoText);
        });

        return dtoText;
    }

    private static generateObjects(objects: Class[], dtoText: string, needComments: boolean): string {
        dtoText += '\n';
        objects.forEach(object => {
            const isCollection = object.multiplicity === Multiplicity.Collection;
            const attribute = new Attribute(object.required, isCollection, true, false);

            if (needComments) {
                dtoText = this.getComment(object.comment, dtoText);
            }
          
            dtoText += attribute.getAttribute();
            dtoText += this.getProperty(object.name, true, isCollection, true);
            dtoText = this.lineBreak(objects, object, dtoText);
        });

        return dtoText;
    }

    private static generateEnums(enums: Enum[], dtoText: string, needComments: boolean): string {
        dtoText += '\n';
        enums.forEach(currentEnum => {
            const isCollection = currentEnum.multiplicity === Multiplicity.Collection;
            const attribute = new Attribute(currentEnum.required, isCollection, true, false);

            if (needComments) {
                dtoText = this.getComment(currentEnum.comment, dtoText);
            }

            dtoText += attribute.getAttribute();
            dtoText += this.getProperty(currentEnum.name, currentEnum.required, isCollection, false, true);
            dtoText = this.lineBreak(enums, currentEnum, dtoText);
        });

        return dtoText;
    }

    private static generateEnumDeclarations(enums: Enum[], dtoText: string, needComments: boolean): string {
        enums.forEach(currentEnum => {
            if (needComments) {
                dtoText += `/// <summary>\n`;
                dtoText += `/// ${this.capitalizeFirstLetter(currentEnum.comment ?? currentEnum.name)}\n`;
                dtoText += `/// </summary>\n`;
            }

            dtoText += `public enum ${this.capitalizeFirstLetter(currentEnum.name)}\n{\n`;

            currentEnum.values.forEach((value, index) => {
                if (needComments) {
                    dtoText += `    /// <summary>\n`;
                    dtoText += `    /// ${this.capitalizeFirstLetter(value.comment ?? value.name)}\n`;
                    dtoText += `    /// </summary>\n`;
                }

                dtoText += `    ${this.capitalizeFirstLetter(value.name)} = ${value.value}`;
                dtoText += index !== currentEnum.values.length - 1 ? ',\n\n' : '\n';
            });

            dtoText += `}\n\n`;
        });

        return dtoText;
    }

    private static getComment(name: string | null, dtoText: string): string {
        const indent = '    ';
        dtoText += `${indent}/// <summary>\n`;
        dtoText += `${indent}/// ${this.capitalizeFirstLetter(name)}\n`;
        dtoText += `${indent}/// </summary>\n`;
        return dtoText;
    }

    private static getProperty(name: string, isRequired: boolean, isCollection: boolean, isObject: boolean,
        isEnum: boolean = false, type: Type | null = null) {
        const indent = '    ';
        const propertyName = this.capitalizeFirstLetter(name);
        const objectCollection = (isObject || isEnum) && isCollection ? `ICollection<${propertyName}>` : null;
        const propertyMassive = !isObject && !isEnum && isCollection ? `[]` : "";
        const objectSingular = (isObject || isEnum) && !isCollection ? `${propertyName}` : null;
        const parameterType = !isObject && !isEnum && type ? `${CSharpTypeDict[type!]}` : null;
        const isOptionalField = !isRequired && !isCollection && type !== Type.String ? "?" : "";
        const types = [objectCollection, objectSingular, parameterType].filter(Boolean);

        return `${indent}public ${types}${propertyMassive}${isOptionalField} ${propertyName} { get; set; }\n`;
    }

    /*
        Признак класса-запроса: имя заканчивается на Query. Такие классы
        наследуются от QueryBase.
    */
    private static isQueryClassName(className: string): boolean {
        return className.endsWith(this.QUERY_CLASS_SUFFIX);
    }

    /*
        Объявление класса: для классов-запросов добавляется базовый класс
        QueryBase, остальные объявляются без наследования.
    */
    private static getClassDeclaration(className: string): string {
        const base = this.isQueryClassName(className) ? ' : QueryBase' : '';
        return `public class ${className}${base}\n{\n`;
    }

    /*
        Имена и комментарии всегда начинаются с заглавной буквы,
        даже если во входном описании они записаны со строчной.
    */
    public static capitalizeFirstLetter(value: string | null | undefined): string {
        const text = (value ?? '').trim();
        if (text === '') {
            return text;
        }
        return text.charAt(0).toUpperCase() + text.slice(1);
    }

    private static lineBreak<T>(entities: T[], currentEntity: T, text: string): string {
        const currentEntityIndex = entities.findIndex(p => p === currentEntity);
        if (currentEntityIndex !== entities?.length - 1) {
            text += '\n';
        }
        return text;
    }
}