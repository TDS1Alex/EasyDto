import { useCallback, useEffect, useMemo, useState } from 'react';

import { DtoGenerator, EnumGenerator, Hints, RuleSets, Settings, TrainAi } from '../core/sections';
import { type GeneratedFile } from '../core/models';
import type { RuleSet } from '../core/rules/rule-set';
import { Icon, type IconName } from '../ui/icons';
import { ToastProvider } from '../ui/toast';
import { useApiHealth, usePersistentState } from '../ui/hooks';
import { defaultSettings, type UiSettings } from '../ui/preferences';
import { cx } from '../ui/utils';
import './app.css';

type SectionId = 'dto-generator' | 'enum-generator' | 'train-ai' | 'rule-sets' | 'hints' | 'settings';

interface SectionMeta {
    id: SectionId;
    label: string;
    title: string;
    subtitle: string;
    eyebrow: string;
    icon: IconName;
    shortcut: string;
}

const sections: SectionMeta[] = [
    {
        id: 'dto-generator',
        label: 'Генератор DTO',
        title: 'Генератор DTO',
        subtitle: 'Опишите структуру — получите готовый класс на C#, TypeScript или gRPC.',
        eyebrow: 'Рабочее пространство',
        icon: 'sparkles',
        shortcut: '1',
    },
    {
        id: 'enum-generator',
        label: 'Перечисления',
        title: 'Генератор перечислений',
        subtitle: 'Вставьте таблицы значений — получите готовые enum для C#, TypeScript или gRPC.',
        eyebrow: 'Рабочее пространство',
        icon: 'braces',
        shortcut: '2',
    },
    {
        id: 'train-ai',
        label: 'Обучение ИИ',
        title: 'Обучение ИИ',
        subtitle: 'Добавьте примеры переводов, чтобы переводчик лучше понимал предметную область.',
        eyebrow: 'ИИ-переводчик',
        icon: 'brain',
        shortcut: '3',
    },
    {
        id: 'rule-sets',
        label: 'Наборы правил',
        title: 'Наборы правил',
        subtitle: 'Коллекции соответствий «описание → имя». Одному имени можно назначить несколько синонимов. Создавайте свои наборы или обменивайтесь JSON-файлами.',
        eyebrow: 'Библиотека',
        icon: 'layers',
        shortcut: '4',
    },
    {
        id: 'hints',
        label: 'Подсказки',
        title: 'Подсказки и синтаксис',
        subtitle: 'Короткий справочник по описанию структуры и работе с переводчиком.',
        eyebrow: 'База знаний',
        icon: 'book',
        shortcut: '5',
    },
    {
        id: 'settings',
        label: 'Настройки',
        title: 'Настройки',
        subtitle: 'Оформление, редактор кода и состояние подключения к переводчику.',
        eyebrow: 'Персонализация',
        icon: 'sliders',
        shortcut: '6',
    },
];

function useSystemDark(): boolean {
    const [isDark, setIsDark] = useState(() =>
        window.matchMedia('(prefers-color-scheme: dark)').matches,
    );

    useEffect(() => {
        const query = window.matchMedia('(prefers-color-scheme: dark)');
        const listener = (event: MediaQueryListEvent) => setIsDark(event.matches);
        query.addEventListener('change', listener);
        return () => query.removeEventListener('change', listener);
    }, []);

    return isDark;
}

function AppShell() {
    const [activeSection, setActiveSection] = usePersistentState<SectionId>(
        'easydto.section',
        'dto-generator',
    );
    const [settings, setSettings] = usePersistentState<UiSettings>(
        'easydto.ui.settings',
        defaultSettings,
    );

    // Наборы правил
    const [ruleSets, setRuleSets] = usePersistentState<RuleSet[]>('easydto.ruleSets.v2', []);
    const [defaultRuleSetId, setDefaultRuleSetId] = usePersistentState(
        'easydto.rules.defaultId.v1',
        '',
    );
    const [selectedRuleSetId, setSelectedRuleSetId] = useState(defaultRuleSetId);

    // Черновики рабочего пространства
    const [nameDtoValue, setNameDtoValue] = usePersistentState('easydto.dto.name', '');
    const [dtoPrefix, setDtoPrefix] = usePersistentState('easydto.dto.prefix.v1', '');
    const [dtoSuffix, setDtoSuffix] = usePersistentState('easydto.dto.suffix.v1', '');
    const [dtoNamespace, setDtoNamespace] = usePersistentState('easydto.dto.namespace.v1', '');
    const [selectedTechnology, setSelectedTechnology] = usePersistentState('easydto.dto.technology', 'CSharp');
    const [commentsEnabled, setCommentsEnabled] = usePersistentState('easydto.dto.comments', false);
    const [isNameExist, setIsNameExist] = usePersistentState('easydto.dto.readyNames.v2', false);
    const [textAreaDtoGeneratorValue, setTextAreaDtoGeneratorValue] = usePersistentState('easydto.dto.input', '');
    const [outputFiles, setOutputFiles] = usePersistentState<GeneratedFile[]>('easydto.dto.output.v2', []);
    const [textAreaTrainAiValue, setTextAreaTrainAiValue] = usePersistentState('easydto.train.input', '');

    // Черновики генератора перечислений
    const [enumNameValue, setEnumNameValue] = usePersistentState('easydto.enum.name', '');
    const [enumTechnology, setEnumTechnology] = usePersistentState('easydto.enum.technology', 'CSharp');
    const [enumCommentsEnabled, setEnumCommentsEnabled] = usePersistentState('easydto.enum.comments', false);
    const [textAreaEnumGeneratorValue, setTextAreaEnumGeneratorValue] = usePersistentState('easydto.enum.input', '');
    const [enumOutputValue, setEnumOutputValue] = usePersistentState('easydto.enum.output', '');

    const systemDark = useSystemDark();
    const resolvedTheme = settings.theme === 'system'
        ? (systemDark ? 'dark' : 'light')
        : settings.theme;

    const apiHealth = useApiHealth();
    const activeMeta = useMemo(
        () => sections.find(section => section.id === activeSection) ?? sections[0],
        [activeSection],
    );

    useEffect(() => {
        const root = document.documentElement;
        root.dataset.theme = resolvedTheme;
        root.style.colorScheme = resolvedTheme;
    }, [resolvedTheme]);

    useEffect(() => {
        const root = document.documentElement;
        root.dataset.accent = settings.accent;
        root.dataset.density = settings.density;
        root.style.setProperty('--code-font-size', `${settings.fontSize}px`);
    }, [settings.accent, settings.density, settings.fontSize]);

    useEffect(() => {
        document.title = `${activeMeta.title} — EasyDTO`;
    }, [activeMeta.title]);

    useEffect(() => {
        const handler = (event: KeyboardEvent) => {
            if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
            const section = sections.find(item => item.shortcut === event.key);
            if (section) {
                event.preventDefault();
                setActiveSection(section.id);
            }
        };

        window.addEventListener('keydown', handler);
        return () => window.removeEventListener('keydown', handler);
    }, [setActiveSection]);

    const updateSettings = useCallback((patch: Partial<UiSettings>) => {
        setSettings(current => ({ ...current, ...patch }));
    }, [setSettings]);

    const resetSettings = useCallback(() => {
        setSettings(defaultSettings);
    }, [setSettings]);

    const selectedRuleSet = useMemo(
        () => ruleSets.find(ruleSet => ruleSet.id === selectedRuleSetId) ?? null,
        [ruleSets, selectedRuleSetId],
    );

    useEffect(() => {
        const ids = new Set(ruleSets.map(ruleSet => ruleSet.id));
        const fallback = defaultRuleSetId && ids.has(defaultRuleSetId) ? defaultRuleSetId : '';

        if (defaultRuleSetId && !ids.has(defaultRuleSetId)) {
            setDefaultRuleSetId('');
        }

        if (selectedRuleSetId && !ids.has(selectedRuleSetId)) {
            setSelectedRuleSetId(fallback);
        }
    }, [ruleSets, defaultRuleSetId, selectedRuleSetId, setDefaultRuleSetId]);

    const handleCreateRuleSet = useCallback((ruleSet: RuleSet) => {
        setRuleSets(current => [ruleSet, ...current]);
        setSelectedRuleSetId(ruleSet.id);
    }, [setRuleSets]);

    const handleUpdateRuleSet = useCallback((ruleSet: RuleSet) => {
        setRuleSets(current => current.map(item => item.id === ruleSet.id ? ruleSet : item));
    }, [setRuleSets]);

    const handleDeleteRuleSet = useCallback((id: string) => {
        setRuleSets(current => current.filter(item => item.id !== id));

        if (defaultRuleSetId === id) {
            setDefaultRuleSetId('');
        }

        if (selectedRuleSetId === id) {
            const fallback = defaultRuleSetId && defaultRuleSetId !== id ? defaultRuleSetId : '';
            setSelectedRuleSetId(fallback);
        }
    }, [defaultRuleSetId, selectedRuleSetId, setDefaultRuleSetId, setRuleSets]);

    const handleSetDefaultRuleSet = useCallback((id: string | null) => {
        const value = id && ruleSets.some(ruleSet => ruleSet.id === id) ? id : '';
        setDefaultRuleSetId(value);
        setSelectedRuleSetId(value);
    }, [ruleSets, setDefaultRuleSetId]);

    const handleImportRuleSet = useCallback((ruleSet: RuleSet) => {
        setRuleSets(current => [ruleSet, ...current]);
        setSelectedRuleSetId(ruleSet.id);
    }, [setRuleSets]);

    const toggleTheme = () => {
        updateSettings({ theme: resolvedTheme === 'dark' ? 'light' : 'dark' });
    };

    const themeLabel = resolvedTheme === 'dark' ? 'Включить светлую тему' : 'Включить тёмную тему';

    return (
        <div className="ed-app">
            <aside className="ed-sidebar">
                <div className="ed-brand">
                    <span className="ed-logo" aria-hidden="true">
                        <Icon name="braces" size={21} />
                    </span>
                    <span className="ed-brand-copy">
                        <span className="ed-brand-name">
                            EasyDTO
                            <span className="ed-brand-tag">Studio</span>
                        </span>
                        <span className="ed-brand-subtitle">DTO toolkit for developers</span>
                    </span>
                </div>

                <nav className="ed-nav" aria-label="Разделы приложения">
                    <span className="ed-nav-title">Инструменты</span>
                    {sections.map(section => (
                        <button
                            key={section.id}
                            type="button"
                            className={cx('ed-nav-item', activeSection === section.id && 'is-active')}
                            aria-current={activeSection === section.id ? 'page' : undefined}
                            onClick={() => setActiveSection(section.id)}
                            title={`${section.label} (Ctrl+${section.shortcut})`}
                        >
                            <span className="ed-nav-icon">
                                <Icon name={section.icon} size={18} />
                            </span>
                            <span className="ed-nav-label">{section.label}</span>
                            <span className="ed-nav-shortcut">Ctrl {section.shortcut}</span>
                        </button>
                    ))}
                </nav>

                <div className="ed-sidebar-bottom">
                    <button
                        type="button"
                        className={cx('ed-service', `is-${apiHealth.status}`)}
                        onClick={() => void apiHealth.check(true)}
                        title="Проверить подключение к Python API"
                    >
                        <span className="ed-service-dot" />
                        <span className="ed-service-copy">
                            <strong>Python API</strong>
                            <span>
                                {apiHealth.status === 'online' && 'Подключён'}
                                {apiHealth.status === 'offline' && 'Недоступен'}
                                {apiHealth.status === 'checking' && 'Проверка…'}
                            </span>
                        </span>
                        <Icon
                            name="refresh"
                            size={14}
                            className={apiHealth.status === 'checking' ? 'ed-spin' : undefined}
                        />
                    </button>
                    <span className="ed-sidebar-version">EasyDTO Desktop · v1.0</span>
                </div>
            </aside>

            <main className="ed-main">
                <header className="ed-topbar">
                    <div className="ed-heading">
                        <span className="ed-eyebrow">{activeMeta.eyebrow}</span>
                        <h1 className="ed-title">{activeMeta.title}</h1>
                        <p className="ed-subtitle">{activeMeta.subtitle}</p>
                    </div>

                    <div className="ed-topbar-actions">
                        <button
                            type="button"
                            className={cx('ed-status-pill', `is-${apiHealth.status}`)}
                            onClick={() => void apiHealth.check(true)}
                            title={
                                apiHealth.lastChecked
                                    ? `Последняя проверка: ${apiHealth.lastChecked.toLocaleTimeString('ru-RU')}`
                                    : 'Проверить подключение'
                            }
                        >
                            <span className="ed-status-dot" />
                            <span className="ed-status-text">
                                {apiHealth.status === 'online' && 'Переводчик онлайн'}
                                {apiHealth.status === 'offline' && 'Переводчик офлайн'}
                                {apiHealth.status === 'checking' && 'Проверка связи'}
                            </span>
                        </button>
                        <button
                            type="button"
                            className="ed-theme-toggle"
                            onClick={toggleTheme}
                            aria-label={themeLabel}
                            title={themeLabel}
                        >
                            <Icon name={resolvedTheme === 'dark' ? 'sun' : 'moon'} size={18} />
                        </button>
                    </div>
                </header>

                <div className="ed-content">
                    <div className="ed-page" key={activeSection}>
                        {activeSection === 'dto-generator' && (
                            <DtoGenerator
                                nameDtoValue={nameDtoValue}
                                setNameDtoValue={setNameDtoValue}
                                dtoPrefix={dtoPrefix}
                                setDtoPrefix={setDtoPrefix}
                                dtoSuffix={dtoSuffix}
                                setDtoSuffix={setDtoSuffix}
                                dtoNamespace={dtoNamespace}
                                setDtoNamespace={setDtoNamespace}
                                selectedTechnology={selectedTechnology}
                                setSelectedTechnology={setSelectedTechnology}
                                commentsEnabled={commentsEnabled}
                                setCommentsEnabled={setCommentsEnabled}
                                isNameExist={isNameExist}
                                setIsNameExist={setIsNameExist}
                                textAreaValue={textAreaDtoGeneratorValue}
                                setTextAreaValue={setTextAreaDtoGeneratorValue}
                                outputFiles={outputFiles}
                                setOutputFiles={setOutputFiles}
                                settings={settings}
                                onUpdateSettings={updateSettings}
                                apiStatus={apiHealth.status}
                                onOpenHints={() => setActiveSection('hints')}
                                onOpenEnums={() => setActiveSection('enum-generator')}
                                ruleSet={selectedRuleSet}
                                ruleSets={ruleSets}
                                selectedRuleSetId={selectedRuleSetId}
                                defaultRuleSetId={defaultRuleSetId}
                                onSelectRuleSet={setSelectedRuleSetId}
                                onSetDefaultRuleSet={handleSetDefaultRuleSet}
                                onOpenRuleSets={() => setActiveSection('rule-sets')}
                            />
                        )}
                        {activeSection === 'enum-generator' && (
                            <EnumGenerator
                                nameValue={enumNameValue}
                                setNameValue={setEnumNameValue}
                                selectedTechnology={enumTechnology}
                                setSelectedTechnology={setEnumTechnology}
                                commentsEnabled={enumCommentsEnabled}
                                setCommentsEnabled={setEnumCommentsEnabled}
                                textAreaValue={textAreaEnumGeneratorValue}
                                setTextAreaValue={setTextAreaEnumGeneratorValue}
                                outputValue={enumOutputValue}
                                setOutputValue={setEnumOutputValue}
                                settings={settings}
                                onUpdateSettings={updateSettings}
                                apiStatus={apiHealth.status}
                                onOpenHints={() => setActiveSection('hints')}
                                ruleSet={selectedRuleSet}
                            />
                        )}
                        {activeSection === 'train-ai' && (
                            <TrainAi
                                textAreaValue={textAreaTrainAiValue}
                                setTextAreaValue={setTextAreaTrainAiValue}
                                apiStatus={apiHealth.status}
                                onCheckApi={() => apiHealth.check(true)}
                            />
                        )}
                        {activeSection === 'rule-sets' && (
                            <RuleSets
                                ruleSets={ruleSets}
                                defaultRuleSetId={defaultRuleSetId}
                                onCreate={handleCreateRuleSet}
                                onUpdate={handleUpdateRuleSet}
                                onDelete={handleDeleteRuleSet}
                                onSetDefault={handleSetDefaultRuleSet}
                                onImport={handleImportRuleSet}
                            />
                        )}
                        {activeSection === 'hints' && (
                            <Hints
                                onOpenGenerator={() => setActiveSection('dto-generator')}
                                onOpenEnums={() => setActiveSection('enum-generator')}
                            />
                        )}
                        {activeSection === 'settings' && (
                            <Settings
                                settings={settings}
                                onUpdate={updateSettings}
                                onReset={resetSettings}
                                apiHealth={apiHealth}
                            />
                        )}
                    </div>
                </div>
            </main>
        </div>
    );
}

function App() {
    return (
        <ToastProvider>
            <AppShell />
        </ToastProvider>
    );
}

export default App;
