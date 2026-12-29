import { useEffect, useMemo, useState } from 'react';

import { CodeEditor, CodeView, getCodeStats, getLanguageMeta } from '../../../ui/code';
import { Badge, Button, CopyButton, IconButton, Kbd, Segmented, Switch } from '../../../ui/components';
import { Icon, type IconName } from '../../../ui/icons';
import { useToast } from '../../../ui/toast';
import { type HealthStatus } from '../../../ui/hooks';
import {
    countLines,
    copyText,
    cx,
    downloadText,
    formatBytes,
    getWebViewBridge,
    pluralize,
    readText,
    requestCopyFilesToClipboard,
} from '../../../ui/utils';
import { type UiSettings } from '../../../ui/preferences';
import { CreateClassOrParameterService, EnumService, GenerateDtoService, StringSearchService, TableCleanupService } from '../../services';
import { Class, GeneratedFile, TechnologyDict } from '../../models';
import { buildRuleMap, type RuleSet } from '../../rules/rule-set';

interface DtoGeneratorProps {
    nameDtoValue: string;
    setNameDtoValue: (value: string) => void;

    dtoPrefix: string;
    setDtoPrefix: (value: string) => void;

    dtoSuffix: string;
    setDtoSuffix: (value: string) => void;

    dtoNamespace: string;
    setDtoNamespace: (value: string) => void;

    selectedTechnology: string;
    setSelectedTechnology: (value: string) => void;

    commentsEnabled: boolean;
    setCommentsEnabled: (value: boolean) => void;

    textAreaValue: string;
    setTextAreaValue: (value: string) => void;

    outputFiles: GeneratedFile[];
    setOutputFiles: (value: GeneratedFile[]) => void;

    isNameExist: boolean;
    setIsNameExist: (value: boolean) => void;

    settings: UiSettings;
    onUpdateSettings: (patch: Partial<UiSettings>) => void;
    apiStatus: HealthStatus;
    onOpenHints: () => void;
    onOpenEnums: () => void;

    ruleSet: RuleSet | null;
    ruleSets: RuleSet[];
    selectedRuleSetId: string;
    defaultRuleSetId: string;
    onSelectRuleSet: (id: string) => void;
    onSetDefaultRuleSet: (id: string | null) => void;
    onOpenRuleSets: () => void;
}

const EXAMPLE = `заявка объект 1 Application
- ид заявки строка 1..* applicationId
- дата создания дата и время 1 createdAt
- сумма число 0..1 amount
- организация объект 0..1 Organization
- - наименование строка 1 name`;

const technologyOptions: { value: string; label: string; icon: IconName }[] = [
    { value: 'CSharp', label: 'C#', icon: 'hash' },
    { value: 'JavaScript', label: 'TypeScript', icon: 'braces' },
    { value: 'Grpc', label: 'gRPC', icon: 'layers' },
];

/*
    Префиксы имён DTO — глагол операции CRUD.
    Префикс не переводится, а просто приписывается в начало имени.
*/
const prefixOptions: { value: string; label: string; title: string }[] = [
    { value: '', label: 'Нет', title: 'Имя без префикса' },
    { value: 'Create', label: 'Create', title: 'Создание' },
    { value: 'Update', label: 'Update', title: 'Изменение' },
    { value: 'Delete', label: 'Delete', title: 'Удаление' },
    { value: 'Get', label: 'Get', title: 'Получение' },
];

/*
    Постфиксы имён DTO, принятые в команде.
    ВХ (входные параметры API): Request — POST/DELETE/UPDATE, Query — GET.
    ВЫХ (выходные параметры API): Info — список, Detailed — одна сущность по id.
    Постфикс не переводится, а просто приписывается в конец имени.
*/
const suffixOptions: { value: string; label: string; title: string }[] = [
    { value: '', label: 'Нет', title: 'Имя без постфикса' },
    { value: 'Request', label: 'Request', title: 'ВХ: POST / DELETE / UPDATE' },
    { value: 'Query', label: 'Query', title: 'ВХ: GET — список или фильтры' },
    { value: 'Info', label: 'Info', title: 'ВЫХ: список' },
    { value: 'Detailed', label: 'Detailed', title: 'ВЫХ: одна сущность по идентификатору' },
];

function DtoGenerator({
    nameDtoValue,
    setNameDtoValue,
    dtoPrefix,
    setDtoPrefix,
    dtoSuffix,
    setDtoSuffix,
    dtoNamespace,
    setDtoNamespace,
    selectedTechnology,
    setSelectedTechnology,
    commentsEnabled,
    setCommentsEnabled,
    isNameExist,
    setIsNameExist,
    textAreaValue,
    setTextAreaValue,
    outputFiles,
    setOutputFiles,
    settings,
    onUpdateSettings,
    apiStatus,
    onOpenHints,
    onOpenEnums,
    ruleSet,
    ruleSets,
    selectedRuleSetId,
    defaultRuleSetId,
    onSelectRuleSet,
    onSetDefaultRuleSet,
    onOpenRuleSets,
}: DtoGeneratorProps) {
    const [loading, setLoading] = useState(false);
    const [activeFileName, setActiveFileName] = useState('');
    const [configCollapsed, setConfigCollapsed] = useState(false);
    const toast = useToast();

    const ruleMap = useMemo(() => buildRuleMap(ruleSet), [ruleSet]);
    const language = getLanguageMeta(selectedTechnology);
    const hasOutput = outputFiles.length > 0;
    const stats = useMemo(() => {
        let lines = 0;
        let classes = 0;
        let bytes = 0;
        outputFiles.forEach(file => {
            const fileStats = getCodeStats(file.content);
            lines += fileStats.lines;
            classes += fileStats.classes;
            bytes += fileStats.bytes;
        });
        return { lines, classes, bytes, sizeLabel: formatBytes(bytes) };
    }, [outputFiles]);
    // Активный файл: выбранный пользователем или первый в списке.
    const activeFile = outputFiles.find(file => file.fileName === activeFileName) ?? outputFiles[0] ?? null;
    const technologyLabel = selectedTechnology === 'CSharp'
        ? 'C#'
        : selectedTechnology === 'JavaScript'
            ? 'TypeScript'
            : 'gRPC';
    const inputLineCount = countLines(textAreaValue);
    const canGenerate = textAreaValue.trim() !== '' && !loading;
    const aiUnavailable = !isNameExist && apiStatus !== 'online';
    const hasReadyName = isNameExist && nameDtoValue.trim() !== '';
    const previewName = hasReadyName
        ? CreateClassOrParameterService.applySuffix(
            CreateClassOrParameterService.applyPrefix(nameDtoValue, dtoPrefix),
            dtoSuffix,
        )
        : '';
    const affixHint = dtoPrefix && dtoSuffix
        ? `${dtoPrefix}…${dtoSuffix}`
        : dtoPrefix
            ? `${dtoPrefix}…`
            : dtoSuffix
                ? `…${dtoSuffix}`
                : '';
    const nameHint = previewName || affixHint || (isNameExist ? 'готовое имя' : 'для корневого класса');

    // Пространство имён применимо к C# (namespace) и gRPC (package).
    const namespaceSupported = selectedTechnology !== 'JavaScript';
    const namespaceHint = selectedTechnology === 'Grpc' ? 'package' : 'namespace';
    const namespacePlaceholder = selectedTechnology === 'Grpc'
        ? 'Например, myapp.contracts'
        : selectedTechnology === 'JavaScript'
            ? 'Только для C# и gRPC'
            : 'Например, MyApp.Contracts';

    const handleSelectChange = (value: string) => {
        setSelectedTechnology(value);
        if (value !== 'CSharp') {
            setCommentsEnabled(false);
        }
    };

    const handleLoadExample = () => {
        setTextAreaValue(EXAMPLE);
        setOutputFiles([]);
        toast.push({
            kind: 'info',
            title: 'Пример загружен',
            message: 'Нажмите «Сгенерировать», чтобы получить DTO.',
        });
    };

    const handleClear = () => {
        setTextAreaValue('');
        setOutputFiles([]);
    };

    // Убирает мусор, который попадает при копировании таблицы из СА:
    // пустые строки, ссылки, пояснения и значения перечислений.
    // HTML-таблица разбирается по ячейкам, обычный текст — по строкам.
    const handleCleanup = () => {
        const isHtml = TableCleanupService.isHtmlTable(textAreaValue);
        const cleaned = TableCleanupService.cleanup(textAreaValue);
        if (cleaned.trim() === '') {
            toast.push({
                kind: 'info',
                title: 'Нечего очищать',
                message: 'Вставьте таблицу из СА, чтобы убрать лишние строки.',
            });
            return;
        }

        setTextAreaValue(cleaned);

        if (isHtml) {
            const fields = countLines(cleaned);
            toast.push({
                kind: 'success',
                title: 'Таблица разобрана',
                message: `Распознано ${fields} ${pluralize(fields, 'поле', 'поля', 'полей')}.`,
            });
            return;
        }

        const removed = countLines(textAreaValue) - countLines(cleaned);
        toast.push({
            kind: 'success',
            title: 'Мусор убран',
            message: removed > 0
                ? `Удалено ${removed} ${pluralize(removed, 'строка', 'строки', 'строк')}.`
                : 'Лишних строк не найдено.',
        });
    };

    // Одной кнопкой: берём таблицу из буфера обмена, вставляем её в
    // структуру, убираем мусор и сразу запускаем генерацию DTO.
    const handlePasteAndGenerate = async () => {
        if (loading) return;

        const clipboard = await readText();
        if (clipboard === null || clipboard.trim() === '') {
            toast.push({
                kind: 'error',
                title: 'Буфер обмена пуст',
                message: 'Скопируйте таблицу из СА и повторите.',
            });
            return;
        }

        const cleaned = TableCleanupService.cleanup(clipboard);
        setTextAreaValue(cleaned);

        if (cleaned.trim() === '') {
            toast.push({
                kind: 'error',
                title: 'Не удалось распознать поля',
                message: 'Проверьте данные в буфере обмена.',
            });
            return;
        }

        await handleProcessClick(cleaned);
    };

    const handleDownloadFile = (file: GeneratedFile) => {
        downloadText(file.fileName, file.content);
        toast.push({ kind: 'success', title: 'Файл сохранён', message: file.fileName });
    };

    const handleDownloadAll = () => {
        if (!hasOutput) return;
        outputFiles.forEach((file, index) => {
            window.setTimeout(() => downloadText(file.fileName, file.content), index * 160);
        });
        toast.push({
            kind: 'success',
            title: 'Сохранение файлов',
            message: `${outputFiles.length} ${pluralize(outputFiles.length, 'файл', 'файла', 'файлов')} — в папке «Загрузки».`,
        });
    };

    const handleCopyFiles = async () => {
        if (!hasOutput) return;
        const files = outputFiles.map(file => ({ name: file.fileName, content: file.content }));
        if (requestCopyFilesToClipboard(files)) {
            toast.push({
                kind: 'success',
                title: 'Файлы скопированы',
                message: 'Откройте рабочую папку и вставьте (Ctrl+V).',
            });
            return;
        }
        // Вне desktop-оболочки положить файлы в буфер нельзя — копируем текст.
        const bundle = outputFiles.map(file => file.content).join('\n');
        const ok = await copyText(bundle);
        toast.push(ok
            ? {
                kind: 'info',
                title: 'Скопирован текст',
                message: 'Копирование файлов доступно в desktop-приложении EasyDTO.',
            }
            : { kind: 'error', title: 'Не удалось скопировать', message: 'Буфер обмена недоступен.' });
    };

    // Результат копирования файлов из desktop-оболочки (WebView2).
    useEffect(() => {
        const bridge = getWebViewBridge();
        if (!bridge) return;
        const handler = (event: MessageEvent) => {
            let data: unknown = event.data;
            if (typeof data === 'string') {
                try {
                    data = JSON.parse(data);
                } catch {
                    return;
                }
            }
            const payload = data as { type?: string; ok?: boolean; count?: number };
            if (payload?.type !== 'easydto:copy-files-result') return;
            if (payload.ok) {
                const count = payload.count ?? 0;
                toast.push({
                    kind: 'success',
                    title: 'Файлы в буфере обмена',
                    message: `${count} ${pluralize(count, 'файл', 'файла', 'файлов')} — вставьте в рабочую папку.`,
                });
            } else {
                toast.push({ kind: 'error', title: 'Не удалось скопировать файлы' });
            }
        };
        bridge.addEventListener('message', handler);
        return () => bridge.removeEventListener('message', handler);
    }, [toast]);

    const handleProcessClick = async (override?: string) => {
        const input = override ?? textAreaValue;
        if (input.trim() === '' || loading) return;
        setLoading(true);

        try {
            // HTML-таблица из СА разбирается по ячейкам до разбора структуры.
            const sourceText = TableCleanupService.isHtmlTable(input)
                ? TableCleanupService.cleanup(input)
                : input;

            if (sourceText.split('\n').some(line => EnumService.isEnumValueRow(line))) {
                toast.push({
                    kind: 'info',
                    title: 'Таблицы перечислений пропущены',
                    message: 'Сгенерируйте их на странице «Перечисления».',
                });
            }

            let lines = sourceText
                .split('\n')
                .filter(line => line !== '' && !/сортировка|навигация/i.test(line));

            for (let i = 0; i < lines.length; i++) {
                let parts = lines[i].split(/\s+/).filter(part => part !== '');
                let validResult = StringSearchService.validParts(parts);
                if (!validResult.isLineValid) {
                    if (validResult.isNameValid && !validResult.isTypeValid && !validResult.isMultiplicityValid) {
                        for (let searchIndex = i + 1; searchIndex < lines.length; searchIndex++) {
                            const searchLine = lines[searchIndex];
                            const searchParts = searchLine.split(/\s+/).filter(part => part !== '');
                            const searchValidResult = StringSearchService.validParts(searchParts);
                            if (!searchValidResult.isNameValid && searchValidResult.isTypeValid && searchValidResult.isMultiplicityValid) {
                                lines[i] = lines[i].concat(' ', searchLine);
                                lines.splice(searchIndex, 1);
                                parts = lines[i].split(/\s+/).filter(part => part !== '');
                                validResult = StringSearchService.validParts(parts);
                            }
                        }
                    } else if (validResult.isNameValid && validResult.isTypeValid && !validResult.isMultiplicityValid) {
                        for (let searchIndex = i + 1; searchIndex < lines.length; searchIndex++) {
                            const searchLine = lines[searchIndex];
                            const searchParts = searchLine.split(/\s+/).filter(part => part !== '');
                            const searchValidResult = StringSearchService.validParts(searchParts);
                            if (!searchValidResult.isNameValid && !searchValidResult.isTypeValid && searchValidResult.isMultiplicityValid) {
                                lines[i] = lines[i].concat(' ', searchLine);
                                lines.splice(searchIndex, 1);
                                parts = lines[i].split(/\s+/).filter(part => part !== '');
                                validResult = StringSearchService.validParts(parts);
                            }
                        }
                    }

                    if (!validResult.isLineValid) {
                        lines.splice(i, 1);
                    }
                }
            }

            // Строки таблиц перечислений не участвуют в разборе DTO.
            lines = lines.filter(line => !EnumService.isEnumValueRow(line));

            let parentClass: Class | null = null;
            let currentClass: Class | null = null;
            const stack: Class[] = [];
            let rootClassCreated = false;

            for (const line of lines) {
                const parts = line.trim().split(/\s+/);
                const isObject = RegExp('объект').test(line);
                const isEnum = RegExp('перечисление').test(line);
                const level = parts.filter(part => part === '-').length;
                currentClass = getCurrentClass(stack, level);

                if (isObject && currentClass && currentClass.level < level) {
                    parentClass = currentClass;
                }

                if (!isObject && !rootClassCreated) {
                    // В режиме «Готовые названия» имя корневого класса не переводится.
                    currentClass = await CreateClassOrParameterService.createDefaultClass(
                        nameDtoValue,
                        ruleMap,
                        isNameExist,
                    );
                    stack.push(currentClass);
                    rootClassCreated = true;
                }

                if (isObject) {
                    currentClass = await CreateClassOrParameterService.createClass(parts, level, isNameExist, ruleMap);
                    stack.push(currentClass);
                    if (parentClass) {
                        parentClass.addObject(currentClass);
                    }
                    rootClassCreated = true;
                } else if (isEnum) {
                    await currentClass.addEnum(parts, isNameExist, ruleMap);
                } else {
                    await currentClass.addParameter(parts, isNameExist, ruleMap);
                }

                parentClass = null;
            }

            if (stack.length === 0) {
                setOutputFiles([]);
                toast.push({
                    kind: 'info',
                    title: 'Код не сформирован',
                    message: 'Добавьте хотя бы один объект или поле.',
                });
                return;
            }

            // Корневой DTO — первый созданный класс. Приписываем префикс и
            // постфикс; в режиме «Готовые названия» имя берётся как есть.
            CreateClassOrParameterService.applyRootDtoName(stack[0], {
                name: nameDtoValue,
                isNameExist,
                prefix: dtoPrefix,
                suffix: dtoSuffix,
            });

            // На одну DTO — один файл (только для C# и TypeScript).
            const files = await GenerateDtoService.generateDtoFiles(
                stack,
                TechnologyDict[selectedTechnology],
                commentsEnabled,
                false,
                dtoNamespace,
            );
            setOutputFiles(files);
            setActiveFileName(files[0]?.fileName ?? '');

            if (files.length === 0 || files.every(file => file.content.trim() === '')) {
                toast.push({
                    kind: 'info',
                    title: 'Код не сформирован',
                    message: 'Проверьте описание структуры — возможно, ни одна строка не распознана.',
                });
            }
        } catch (error) {
            console.error('Ошибка при генерации DTO:', error);
            toast.push({
                kind: 'error',
                title: 'Не удалось сгенерировать DTO',
                message: error instanceof Error
                    ? error.message
                    : 'Проверьте подключение к переводчику и корректность структуры.',
            });
        } finally {
            setLoading(false);
        }
    };

    function getCurrentClass(classStack: Class[], level: number): Class {
        const i = level !== 0
            ? findLastIndex(classStack, c => c.level === level - 1)
            : 0;
        return classStack[i] || null;
    }

    function findLastIndex<T>(
        array: T[],
        predicate: (value: T, index: number, obj: T[]) => boolean,
    ): number {
        const reversedIndex = [...array].reverse().findIndex(predicate);
        if (reversedIndex === -1) {
            return -1;
        }
        return array.length - 1 - reversedIndex;
    }

    return (
        <div className="ed-generator">
            <button
                type="button"
                className={cx('ed-config-toggle', !configCollapsed && 'is-open')}
                onClick={() => setConfigCollapsed(current => !current)}
                aria-expanded={!configCollapsed}
            >
                <span className="ed-config-toggle-icon">
                    <Icon name="sliders" size={15} />
                </span>
                <span className="ed-config-toggle-title">Настройки</span>
                <span className="ed-config-summary">
                    <span className="ed-config-chip">{technologyLabel}</span>
                    {previewName && <span className="ed-config-chip ed-config-chip--accent">{previewName}</span>}
                    {dtoNamespace.trim() && <span className="ed-config-chip">{dtoNamespace.trim()}</span>}
                    <span className="ed-config-chip">
                        {ruleSet ? ruleSet.name : ruleSets.length > 0 ? 'ИИ-перевод' : 'без правил'}
                    </span>
                </span>
                <span className={cx('ed-config-chevron', !configCollapsed && 'is-open')}>
                    <Icon name="chevronDown" size={15} />
                </span>
            </button>

            {!configCollapsed && (
                <>
                    <section className="ed-config" aria-label="Параметры генерации">
                <div className="ed-config-group ed-config-name">
                    <div className="ed-field-head">
                        <span className="ed-label">Имя DTO</span>
                        <span className="ed-field-hint">{nameHint}</span>
                    </div>
                    <div className="ed-input-group">
                        <div className="ed-select-wrap ed-input-group-prefix">
                            <select
                                className="ed-select"
                                value={dtoPrefix}
                                onChange={event => setDtoPrefix(event.target.value)}
                                aria-label="Префикс имени DTO"
                                title={prefixOptions.find(option => option.value === dtoPrefix)?.title}
                            >
                                {prefixOptions.map(option => (
                                    <option key={option.value} value={option.value} title={option.title}>
                                        {option.label}
                                    </option>
                                ))}
                            </select>
                            <Icon name="chevronDown" size={14} className="ed-select-chevron" />
                        </div>
                        <div className="ed-input-wrap">
                            <span className="ed-input-icon">
                                <Icon name="box" size={16} />
                            </span>
                            <input
                                className="ed-input ed-input--with-icon"
                                type="text"
                                value={nameDtoValue}
                                onChange={event => setNameDtoValue(event.target.value)}
                                placeholder={isNameExist ? 'Например, CreateProgram' : 'Например, программа'}
                                autoComplete="off"
                                spellCheck={false}
                            />
                        </div>
                        <div className="ed-select-wrap ed-input-group-suffix">
                            <select
                                className="ed-select"
                                value={dtoSuffix}
                                onChange={event => setDtoSuffix(event.target.value)}
                                aria-label="Постфикс имени DTO"
                                title={suffixOptions.find(option => option.value === dtoSuffix)?.title}
                            >
                                {suffixOptions.map(option => (
                                    <option key={option.value} value={option.value} title={option.title}>
                                        {option.label}
                                    </option>
                                ))}
                            </select>
                            <Icon name="chevronDown" size={14} className="ed-select-chevron" />
                        </div>
                    </div>
                </div>

                <div className="ed-config-group ed-config-namespace">
                    <div className="ed-field-head">
                        <span className="ed-label">Пространство имён</span>
                        <span className="ed-field-hint">{namespaceSupported ? namespaceHint : 'не применяется'}</span>
                    </div>
                    <div className="ed-input-wrap">
                        <span className="ed-input-icon">
                            <Icon name="layers" size={16} />
                        </span>
                        <input
                            className="ed-input ed-input--with-icon"
                            type="text"
                            value={dtoNamespace}
                            onChange={event => setDtoNamespace(event.target.value)}
                            placeholder={namespacePlaceholder}
                            autoComplete="off"
                            spellCheck={false}
                            disabled={!namespaceSupported}
                        />
                    </div>
                </div>

                <div className="ed-config-group ed-config-tech">
                    <div className="ed-field-head">
                        <span className="ed-label">Технология</span>
                    </div>
                    <Segmented
                        value={selectedTechnology}
                        onChange={handleSelectChange}
                        options={technologyOptions}
                        label="Технология генерации"
                    />
                </div>

                <div className="ed-config-switches">
                    <Switch
                        checked={commentsEnabled}
                        onChange={setCommentsEnabled}
                        label="Комментарии"
                        description="XML-доки в C#"
                        disabled={selectedTechnology !== 'CSharp'}
                    />
                    <Switch
                        checked={isNameExist}
                        onChange={setIsNameExist}
                        label="Готовые названия"
                        description="Имена не переводятся"
                    />
                </div>
            </section>

            <section className="ed-rules-bar" aria-label="Набор правил">
                <div className="ed-rules-bar-info">
                    <span className="ed-rules-bar-icon">
                        <Icon name="layers" size={16} />
                    </span>
                    <div className="ed-rules-bar-copy">
                        <span className="ed-rules-bar-title">Правила из набора</span>
                        <span className="ed-rules-bar-subtitle">
                            {ruleSet
                                ? `${ruleSet.name} · ${ruleSet.rules.length} ${pluralize(ruleSet.rules.length, 'правило', 'правила', 'правил')}`
                                : ruleSets.length > 0
                                    ? 'Не выбран — имена будут переводиться ИИ'
                                    : 'Наборов пока нет — можно создать во вкладке «Наборы правил»'}
                        </span>
                    </div>
                </div>
                <div className="ed-rules-bar-actions">
                    <div className="ed-select-wrap">
                        <select
                            className="ed-select"
                            value={selectedRuleSetId}
                            aria-label="Выбрать набор правил"
                            onChange={event => onSelectRuleSet(event.target.value)}
                        >
                            <option value="">Не выбрано</option>
                            {ruleSets.map(item => (
                                <option key={item.id} value={item.id}>{item.name}</option>
                            ))}
                        </select>
                        <Icon name="chevronDown" size={14} className="ed-select-chevron" />
                    </div>
                    <IconButton
                        icon="star"
                        label={selectedRuleSetId !== '' && selectedRuleSetId === defaultRuleSetId
                            ? 'Набор по умолчанию'
                            : 'Сделать набором по умолчанию'}
                        active={selectedRuleSetId !== '' && selectedRuleSetId === defaultRuleSetId}
                        disabled={selectedRuleSetId === ''}
                        onClick={() => onSetDefaultRuleSet(selectedRuleSetId)}
                    />
                    {ruleSet && (
                        <Badge tone="accent">{ruleSet.rules.length}</Badge>
                    )}
                    <Button
                        size="sm"
                        variant="ghost"
                        icon={ruleSets.length > 0 ? 'arrowRight' : 'plus'}
                        onClick={onOpenRuleSets}
                    >
                        {ruleSets.length > 0 ? 'Управлять' : 'Создать набор'}
                    </Button>
                </div>
            </section>
                </>
            )}

            <div className="ed-workbench">
                <section className="ed-panel" aria-label="Описание структуры">
                    <header className="ed-panel-head">
                        <div className="ed-panel-heading">
                            <span className="ed-panel-icon">
                                <Icon name="terminal" size={15} />
                            </span>
                            <div className="ed-panel-title-wrap">
                                <span className="ed-panel-title">Структура</span>
                                <span className="ed-panel-subtitle">
                                    {inputLineCount > 0
                                        ? `${inputLineCount} ${pluralize(inputLineCount, 'строка', 'строки', 'строк')} описания`
                                        : 'Поля, объекты и перечисления'}
                                </span>
                            </div>
                        </div>
                        <div className="ed-panel-actions">
                            <IconButton
                                icon="wand"
                                label="Загрузить пример"
                                onClick={handleLoadExample}
                                disabled={loading}
                            />
                            <IconButton
                                icon="filter"
                                label="Убрать мусор из вставленной таблицы"
                                onClick={handleCleanup}
                                disabled={!textAreaValue || loading}
                            />
                            <IconButton
                                icon="trash"
                                label="Очистить структуру"
                                onClick={handleClear}
                                disabled={!textAreaValue || loading}
                            />
                        </div>
                    </header>

                    <div className="ed-panel-body" aria-busy={loading}>
                        <CodeEditor
                            value={textAreaValue}
                            onChange={setTextAreaValue}
                            placeholder={`Например:\nзаявка объект 1 Application\n- ид заявки строка 1..* applicationId\n- дата создания дата и время 1 createdAt\n- сумма число 0..1 amount\n- организация объект 0..1 Organization\n- - наименование строка 1 name`}
                            onRun={() => void handleProcessClick()}
                            showLineNumbers={settings.lineNumbers}
                            ariaLabel="Описание структуры DTO"
                        />
                        {loading && (
                            <div className="ed-panel-overlay">
                                <span className="ed-spinner" />
                                <span>Генерируем код…</span>
                            </div>
                        )}
                    </div>

                    <footer className="ed-panel-foot">
                        <span>Формат:</span>
                        <code>описание тип 0..1 [имя]</code>
                        <span className="ed-foot-spacer" />
                        <button type="button" className="ed-link-btn" onClick={onOpenEnums}>
                            Перечисления
                        </button>
                        <button type="button" className="ed-link-btn" onClick={onOpenHints}>
                            Синтаксис
                        </button>
                    </footer>
                </section>

                <section className="ed-panel" aria-label="Результат генерации">
                    <header className="ed-panel-head">
                        <div className="ed-panel-heading">
                            <span className="ed-panel-icon">
                                <Icon name="fileCode" size={15} />
                            </span>
                            <div className="ed-panel-title-wrap">
                                <span className="ed-panel-title">Результат</span>
                                <span className="ed-panel-subtitle">
                                    {hasOutput
                                        ? `${language.label} · ${outputFiles.length} ${pluralize(outputFiles.length, 'файл', 'файла', 'файлов')} · ${stats.sizeLabel}`
                                        : 'Готовый код появится здесь'}
                                </span>
                            </div>
                        </div>
                        <div className="ed-panel-actions">
                            <IconButton
                                icon="wrapText"
                                label={settings.wordWrap ? 'Отключить перенос строк' : 'Включить перенос строк'}
                                active={settings.wordWrap}
                                onClick={() => onUpdateSettings({ wordWrap: !settings.wordWrap })}
                            />
                        </div>
                    </header>

                    <div className="ed-panel-body" aria-busy={loading}>
                        {hasOutput && activeFile ? (
                            <div className="ed-result">
                                <div className="ed-result-tabs">
                                    <div className="ed-result-tablist" role="tablist" aria-label="Сгенерированные файлы">
                                        {outputFiles.map(file => {
                                            const isActive = file.fileName === activeFile.fileName;
                                            return (
                                                <button
                                                    key={file.fileName}
                                                    type="button"
                                                    role="tab"
                                                    aria-selected={isActive}
                                                    className={cx('ed-result-tab', isActive && 'is-active')}
                                                    onClick={() => setActiveFileName(file.fileName)}
                                                    title={file.fileName}
                                                >
                                                    <Icon name="fileCode" size={13} />
                                                    <span>{file.fileName}</span>
                                                </button>
                                            );
                                        })}
                                    </div>
                                    <div className="ed-result-tabactions">
                                        <CopyButton
                                            value={activeFile.content}
                                            title={`Копировать ${activeFile.fileName}`}
                                            iconOnly
                                        />
                                        <IconButton
                                            icon="download"
                                            label={`Скачать ${activeFile.fileName}`}
                                            onClick={() => handleDownloadFile(activeFile)}
                                        />
                                    </div>
                                </div>
                                <div className="ed-result-code">
                                    <CodeView
                                        code={activeFile.content}
                                        showLineNumbers={settings.lineNumbers}
                                        wrap={settings.wordWrap}
                                        emptyState={null}
                                    />
                                </div>
                            </div>
                        ) : (
                            <div className="ed-empty">
                                <span className="ed-empty-icon">
                                    <Icon name="fileCode" size={24} />
                                </span>
                                <h3>Здесь появится код</h3>
                                <p>
                                    Опишите структуру слева, выберите технологию
                                    и нажмите «Сгенерировать».
                                </p>
                                <Kbd>Ctrl + Enter</Kbd>
                            </div>
                        )}
                        {loading && (
                            <div className="ed-panel-overlay">
                                <span className="ed-spinner" />
                                <span>Генерируем код…</span>
                            </div>
                        )}
                    </div>

                    <footer className="ed-panel-foot">
                        <span>UTF-8</span>
                        <span className="ed-stat-dot" />
                        <span>LF</span>
                        {hasOutput && (
                            <>
                                <span className="ed-stat-dot" />
                                <span>
                                    {outputFiles.length} {pluralize(outputFiles.length, 'файл', 'файла', 'файлов')}
                                </span>
                            </>
                        )}
                        <span className="ed-foot-spacer" />
                        <span>{stats.lines > 0 ? `${stats.lines} ${pluralize(stats.lines, 'строка', 'строки', 'строк')}` : 'Пусто'}</span>
                    </footer>
                </section>
            </div>

            <div className="ed-actionbar">
                <div className="ed-action-stats">
                    <span>
                        <strong>{inputLineCount}</strong>{' '}
                        {pluralize(inputLineCount, 'строка', 'строки', 'строк')} на входе
                    </span>
                    <span className="ed-stat-dot" />
                    <span>{selectedTechnology === 'CSharp' ? 'C# · .NET' : selectedTechnology === 'JavaScript' ? 'TypeScript' : 'Protocol Buffers'}</span>
                    {aiUnavailable && (
                        <Badge tone="warning" icon="alert">
                            ИИ офлайн — имена не перевести
                        </Badge>
                    )}
                </div>

                <div className="ed-action-right">
                    {hasOutput && (
                        <>
                            <Button variant="ghost" icon="copy" onClick={() => void handleCopyFiles()}>
                                Копировать файлы
                            </Button>
                            <Button variant="ghost" icon="download" onClick={handleDownloadAll}>
                                Скачать всё
                            </Button>
                        </>
                    )}
                    <Button
                        variant="ghost"
                        icon="clipboard"
                        onClick={() => void handlePasteAndGenerate()}
                        disabled={loading}
                        title="Взять таблицу из буфера обмена, убрать мусор и сгенерировать DTO"
                    >
                        Из буфера
                    </Button>
                    <Button
                        variant="primary"
                        size="lg"
                        icon="sparkles"
                        loading={loading}
                        disabled={!canGenerate}
                        onClick={() => void handleProcessClick()}
                        className="ed-generate"
                    >
                        {loading ? 'Генерация…' : (
                            <>
                                Сгенерировать DTO
                                <Kbd>Ctrl ↵</Kbd>
                            </>
                        )}
                    </Button>
                </div>
            </div>
        </div>
    );
}

export default DtoGenerator;
