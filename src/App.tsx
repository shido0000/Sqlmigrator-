import { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Compass,
  Database,
  Download,
  FileCode2,
  LayoutDashboard,
  Link2,
  Menu,
  Moon,
  Play,
  RotateCcw,
  ShieldCheck,
  Sun,
  Table2,
  X,
} from 'lucide-react';
import type {
  AppSection,
  MigrationConfig,
  SimulatedTableReport,
  UploadedDatabasesState,
  UploadedDbInfo,
} from './types/migration';
import { DEFAULT_CONFIG, PRESETS } from './lib/presets';
import { buildAutoMappedTables } from './lib/discovery';
import { exportToYaml, simulateMigration, validateConfig } from './lib/yaml';
import { OverviewView } from './components/OverviewView';
import { ConnectionsView } from './components/ConnectionsView';
import { TablesMapperView } from './components/TablesMapperView';
import { IdMapsView } from './components/IdMapsView';
import { WizardView } from './components/WizardView';
import { SimulationView } from './components/SimulationView';
import { RunMigrationView } from './components/RunMigrationView';
import { YamlCliView } from './components/YamlCliView';

const STORAGE_CONFIG_KEY = 'sqlmigrator_studio_config_v1';
const STORAGE_THEME_KEY = 'sqlmigrator_studio_theme_v1';

interface NavItem {
  id: AppSection;
  label: string;
  breadcrumb: string;
  icon: React.ComponentType<{ className?: string }>;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'overview', label: 'Resumen', breadcrumb: 'Resumen del proyecto', icon: LayoutDashboard },
  { id: 'connections', label: 'Conexiones', breadcrumb: 'Conexiones y opciones', icon: Database },
  { id: 'tables', label: 'Tablas y mapeo', breadcrumb: 'Tablas y transformaciones', icon: Table2 },
  { id: 'idmaps', label: 'Mapas de ID', breadcrumb: 'Mapas de ID (FKs)', icon: Link2 },
  { id: 'wizard', label: 'Asistente', breadcrumb: 'Asistente guiado', icon: Compass },
  { id: 'run', label: 'Ejecutar', breadcrumb: 'Ejecución directa', icon: Play },
  {
    id: 'validation',
    label: 'Validación',
    breadcrumb: 'Validación y simulación',
    icon: ShieldCheck,
  },
  { id: 'yaml', label: 'YAML y CLI', breadcrumb: 'YAML y comandos CLI', icon: FileCode2 },
];

function loadInitialConfig(): MigrationConfig {
  try {
    const saved = localStorage.getItem(STORAGE_CONFIG_KEY);
    if (saved) {
      const parsed = JSON.parse(saved) as MigrationConfig;
      if (parsed && Array.isArray(parsed.tables) && parsed.source && parsed.destination) {
        return parsed;
      }
    }
  } catch {
    // Fallback al preset por defecto
  }
  return structuredClone(DEFAULT_CONFIG);
}

function loadInitialDark(): boolean {
  try {
    return localStorage.getItem(STORAGE_THEME_KEY) === 'dark';
  } catch {
    return false;
  }
}

export default function App() {
  const [section, setSection] = useState<AppSection>('overview');
  const [config, setConfig] = useState<MigrationConfig>(loadInitialConfig);
  const [selectedTableIndex, setSelectedTableIndex] = useState(0);
  const [simulationReports, setSimulationReports] = useState<SimulatedTableReport[] | null>(null);
  const [autoRunToken, setAutoRunToken] = useState(0);
  const [isDark, setIsDark] = useState<boolean>(loadInitialDark);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [uploadedDbs, setUploadedDbs] = useState<UploadedDatabasesState>({
    sessionId: null,
    source: null,
    destination: null,
  });
  const [uploadingRole, setUploadingRole] = useState<'source' | 'destination' | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const issues = useMemo(() => validateConfig(config), [config]);
  const errorCount = issues.filter((i) => i.severity === 'error').length;

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_CONFIG_KEY, JSON.stringify(config));
    } catch {
      // Ignorar si el almacenamiento está restringido
    }
  }, [config]);

  useEffect(() => {
    const root = document.documentElement;
    if (isDark) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem(STORAGE_THEME_KEY, isDark ? 'dark' : 'light');
    } catch {
      // Ignorar
    }
  }, [isDark]);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 2400);
  };

  const handleCopy = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      showToast(`Copiado: ${label}`);
    } catch {
      showToast('No se pudo copiar automáticamente al portapapeles.');
    }
  };

  const handleDownloadYaml = () => {
    const yamlText = exportToYaml(config);
    const blob = new Blob([yamlText], { type: 'text/yaml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'migration.yaml';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast('Descargado migration.yaml');
  };

  const handleSelectPreset = (presetId: string) => {
    const preset = PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setConfig(structuredClone(preset.config));
    setSelectedTableIndex(0);
    setSimulationReports(null);
    showToast(`Plantilla cargada: ${preset.title}`);
  };

  const handleRunSimulation = () => {
    const reports = simulateMigration(config);
    setSimulationReports(reports);
    setSection('validation');
    showToast(`Simulación completada (${reports.length} destinos)`);
  };

  const handleRunDirectly = () => {
    setSection('run');
    setAutoRunToken((n) => n + 1);
  };

  const readFileAsBase64 = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const res = typeof reader.result === 'string' ? reader.result : '';
        const commaIdx = res.indexOf(',');
        resolve(commaIdx >= 0 ? res.slice(commaIdx + 1) : res);
      };
      reader.onerror = () => reject(new Error('No se pudo leer el archivo seleccionado.'));
      reader.readAsDataURL(file);
    });

  const handleUploadDatabase = async (role: 'source' | 'destination', file: File) => {
    setUploadError(null);
    const ext = file.name.toLowerCase().split('.').pop() ?? '';
    const isSql = ext === 'sql';
    const isSqlite = ext === 'db' || ext === 'sqlite' || ext === 'sqlite3';
    if (!isSql && !isSqlite) {
      setUploadError(
        'Formato no soportado. Selecciona una base SQLite (.db, .sqlite, .sqlite3) o un script DDL/DML (.sql).'
      );
      return;
    }
    const maxBytes = isSql ? 8 * 1024 * 1024 : 24 * 1024 * 1024;
    if (file.size === 0 || file.size > maxBytes) {
      setUploadError(
        isSql
          ? 'El archivo .sql está vacío o supera el límite de 8 MB.'
          : 'La base SQLite está vacía o supera el límite de 24 MB.'
      );
      return;
    }

    setUploadingRole(role);
    try {
      const contentBase64 = await readFileAsBase64(file);
      const response = await fetch('/api/databases/upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          role,
          fileName: file.name,
          contentBase64,
          sessionId: uploadedDbs.sessionId,
        }),
      });
      const data = await response.json();
      if (!response.ok || !data.ok) {
        setUploadError(data.error || 'No se pudo procesar la base de datos.');
        return;
      }

      const info: UploadedDbInfo = {
        fileName: data.fileName,
        fileType: data.fileType,
        sizeBytes: data.sizeBytes,
        tables: data.schema?.tables ?? [],
      };

      setUploadedDbs((prev) => ({
        ...prev,
        sessionId: data.sessionId ?? prev.sessionId,
        [role]: info,
      }));

      setConfig((prev) => ({
        ...prev,
        [role]: {
          ...prev[role],
          dialect: data.fileType === 'sqlite' ? 'sqlite' : prev[role].dialect,
          url: `sqlite:///sandbox/${role}.db`,
        },
      }));
      setSimulationReports(null);

      const label = role === 'source' ? 'origen' : 'destino';
      showToast(`Base ${label} cargada: ${info.tables.length} tablas detectadas`);
    } catch (err) {
      setUploadError(
        err instanceof Error ? err.message : 'Error de red al subir la base de datos.'
      );
    } finally {
      setUploadingRole(null);
    }
  };

  const handleRemoveUploadedDatabase = async (role: 'source' | 'destination') => {
    setUploadError(null);
    if (uploadedDbs.sessionId) {
      try {
        await fetch(
          `/api/databases/upload?sessionId=${encodeURIComponent(uploadedDbs.sessionId)}&role=${role}`,
          { method: 'DELETE' }
        );
      } catch {
        // Limpieza silenciosa en UI si falla la red
      }
    }
    setUploadedDbs((prev) => ({
      ...prev,
      [role]: null,
    }));
    showToast(
      role === 'source'
        ? 'Base de datos origen quitada de la sesión'
        : 'Base de datos destino quitada de la sesión'
    );
  };

  const handleAutoMapFromUploaded = () => {
    const srcTables = uploadedDbs.source?.tables ?? [];
    const dstTables = uploadedDbs.destination?.tables ?? [];
    if (srcTables.length === 0) {
      setUploadError('Sube primero la base de datos origen para generar el mapeo.');
      return;
    }
    const { tables: generated, matchedCount } = buildAutoMappedTables(srcTables, dstTables);
    if (generated.length === 0) {
      setUploadError('La base origen no contiene tablas de usuario para mapear.');
      return;
    }
    setConfig((prev) => ({
      ...prev,
      tables: generated,
    }));
    setSelectedTableIndex(0);
    setSimulationReports(null);
    setSection('tables');
    showToast(
      dstTables.length > 0
        ? `Mapeo generado: ${generated.length} tablas (${matchedCount} emparejadas con destino)`
        : `Mapeo generado automáticamente para ${generated.length} tablas`
    );
  };

  const handleRefreshAfterExecution = async (activeSessionId: string) => {
    try {
      const res = await fetch(
        `/api/databases/schema?sessionId=${encodeURIComponent(activeSessionId)}`
      );
      if (!res.ok) return;
      const data = await res.json();
      if (!data.ok) return;
      setUploadedDbs((prev) => ({
        sessionId: activeSessionId,
        source: prev.source
          ? { ...prev.source, tables: data.source?.tables ?? prev.source.tables }
          : null,
        destination: prev.destination
          ? {
              ...prev.destination,
              tables: data.destination?.tables ?? prev.destination.tables,
            }
          : data.destination?.exists && (data.destination?.tables?.length ?? 0) > 0
            ? {
                fileName: 'destination.db (migrada)',
                fileType: 'sqlite',
                sizeBytes: 0,
                tables: data.destination.tables,
              }
            : null,
      }));
    } catch {
      // Silenciar
    }
  };

  const handleResetSandboxSession = () => {
    setUploadedDbs({
      sessionId: null,
      source: null,
      destination: null,
    });
    setUploadError(null);
  };

  const handleReset = () => {
    setConfig(structuredClone(DEFAULT_CONFIG));
    setSelectedTableIndex(0);
    setSimulationReports(null);
    handleResetSandboxSession();
    showToast('Proyecto restablecido al ejemplo SQL Server → PostgreSQL');
  };

  const navigate = (next: AppSection) => {
    setSection(next);
    setMobileMenuOpen(false);
  };

  const activeNav = NAV_ITEMS.find((item) => item.id === section) ?? NAV_ITEMS[0];

  const sidebarContent = (
    <div className="flex flex-col h-full">
      <div className="px-5 h-16 flex items-center justify-between border-b border-slate-200 dark:border-slate-800 shrink-0">
        <button
          type="button"
          onClick={() => navigate('overview')}
          className="text-base font-semibold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0 cursor-pointer"
          style={{ fontFamily: 'var(--font-display)' }}
        >
          sqlmigrator
        </button>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          className="lg:hidden p-1.5 text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer"
          aria-label="Cerrar menú"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav className="flex-1 px-3 py-5 space-y-1 overflow-y-auto" aria-label="Navegación principal">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = section === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => navigate(item.id)}
              className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                active
                  ? 'bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-400'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </span>
              {item.id === 'validation' && errorCount > 0 && (
                <span className="text-xs font-mono tabular-nums text-red-600 dark:text-red-400">
                  {errorCount}
                </span>
              )}
              {item.id === 'tables' && (
                <span className="text-xs font-mono tabular-nums text-slate-400">
                  {config.tables.length}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="p-3 border-t border-slate-200 dark:border-slate-800 space-y-1 shrink-0">
        <button
          type="button"
          onClick={() => setIsDark((prev) => !prev)}
          className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-slate-100 rounded-lg transition-colors cursor-pointer"
        >
          {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          {isDark ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
        </button>
        <button
          type="button"
          onClick={handleReset}
          className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-slate-100 rounded-lg transition-colors cursor-pointer"
        >
          <RotateCcw className="w-4 h-4" />
          Restablecer ejemplo
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 lg:sticky lg:top-0 lg:h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/40"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-72 max-w-[85vw] bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 h-full">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Contextual Top Bar */}
        <header className="sticky top-0 z-30 h-16 px-4 sm:px-8 bg-white/95 dark:bg-slate-900/95 backdrop-blur-sm border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg cursor-pointer"
              aria-label="Abrir navegación"
            >
              <Menu className="w-5 h-5" />
            </button>
            <nav className="flex items-center gap-2 text-sm min-w-0 truncate" aria-label="Breadcrumb">
              <span className="text-slate-500 dark:text-slate-400 hidden sm:inline whitespace-nowrap">
                Proyecto
              </span>
              <span className="text-slate-300 dark:text-slate-600 hidden sm:inline" aria-hidden="true">
                /
              </span>
              <span className="font-medium text-slate-900 dark:text-slate-100 truncate">
                {activeNav.breadcrumb}
              </span>
            </nav>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={handleDownloadYaml}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Exportar YAML</span>
            </button>
            <button
              type="button"
              onClick={handleRunDirectly}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Play className="w-3.5 h-3.5" />
              Ejecutar migración
            </button>
          </div>
        </header>

        {/* Main Viewport */}
        <main className="flex-1 w-full max-w-[1320px] mx-auto px-4 sm:px-8 py-8">
          {section === 'overview' && (
            <OverviewView
              config={config}
              issues={issues}
              onSelectPreset={handleSelectPreset}
              onNavigate={navigate}
              onOpenTable={(idx) => {
                setSelectedTableIndex(idx);
                navigate('tables');
              }}
              onRunSimulation={handleRunDirectly}
            />
          )}
          {section === 'connections' && (
            <ConnectionsView
              config={config}
              uploadedDbs={uploadedDbs}
              uploadingRole={uploadingRole}
              uploadError={uploadError}
              onChange={setConfig}
              onUploadDatabase={handleUploadDatabase}
              onRemoveUploadedDatabase={handleRemoveUploadedDatabase}
              onAutoMapFromUploaded={handleAutoMapFromUploaded}
            />
          )}
          {section === 'tables' && (
            <TablesMapperView
              config={config}
              uploadedDbs={uploadedDbs}
              selectedIndex={selectedTableIndex}
              onSelectIndex={setSelectedTableIndex}
              onChange={setConfig}
              onOpenConnections={() => navigate('connections')}
            />
          )}
          {section === 'idmaps' && (
            <IdMapsView config={config} onChange={setConfig} />
          )}
          {section === 'wizard' && (
            <WizardView
              config={config}
              issues={issues}
              onChange={setConfig}
              onNavigate={navigate}
              onCopy={handleCopy}
            />
          )}
          {section === 'run' && (
            <RunMigrationView
              config={config}
              issues={issues}
              sessionId={uploadedDbs.sessionId}
              uploadedDbs={uploadedDbs}
              onSessionIdChange={(id) =>
                setUploadedDbs((prev) => ({ ...prev, sessionId: id }))
              }
              onResetSession={handleResetSandboxSession}
              onAfterExecution={handleRefreshAfterExecution}
              onNotify={showToast}
              autoTriggerToken={autoRunToken}
            />
          )}
          {section === 'validation' && (
            <SimulationView
              config={config}
              issues={issues}
              reports={simulationReports}
              onRunSimulation={handleRunSimulation}
            />
          )}
          {section === 'yaml' && (
            <YamlCliView
              config={config}
              onApplyConfig={(next) => {
                setConfig(next);
                setSelectedTableIndex(0);
              }}
              onCopy={handleCopy}
            />
          )}
        </main>
      </div>

      {/* Toast Notification */}
      {toast && (
        <div
          role="status"
          className="fixed bottom-5 right-5 z-50 flex items-center gap-2 px-4 py-2.5 text-xs font-medium text-white bg-slate-900 dark:bg-slate-100 dark:text-slate-900 rounded-lg shadow-lg"
        >
          <CheckCircle2 className="w-4 h-4 text-emerald-400 dark:text-emerald-600 shrink-0" />
          {toast}
        </div>
      )}
    </div>
  );
}
