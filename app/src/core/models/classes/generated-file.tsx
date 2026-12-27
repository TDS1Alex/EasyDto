/*
    Один сгенерированный файл. По код-стайлу команды на одну DTO
    приходится один файл, поэтому результат генерации — это набор
    таких файлов, а не единый текст.

    name     — имя объекта (DTO), например «Application»;
    fileName — имя файла с расширением, например «Application.cs»;
    content  — полное содержимое файла.
*/
export class GeneratedFile {
    name: string;
    fileName: string;
    content: string;

    constructor(name: string, fileName: string, content: string) {
        this.name = name;
        this.fileName = fileName;
        this.content = content;
    }
}
