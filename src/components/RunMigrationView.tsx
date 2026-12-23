import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  Download,
  Loader2,
  Play,
  Plus,
  RotateCcw,
  Terminal,
  XCircle,
} from 'lucide-react';
import type {
  ExecutionHistoryItem,
  ExecutionResult,
  MigrationConfig,
  RunnerStatus,
  UploadedDatabasesState,
  ValidationIssue,
} from '../types/migration';
import { DIALECT_MAP } from '../lib/presets';

interface RunMigrationViewProps {
  config: MigrationConfig;
  issues: ValidationIssue[];
  sessionId: string | null;
  uploadedDbs: UploadedDatabasesState;
  onSessionIdChange: (id: string | null) => void;
  onResetSession: () => void;
  onAfterExecution?: (sessionId: string) => void;
  onNotify: (msg: string) => void;
  autoTriggerToken: number;
}

export function RunMigrationView({
  config,
  issues,
  sessionId,
  uploadedDbs,
  onSessionIdChange,
  onResetSession,
  onAfterExecution,
  onNotify,
  autoTriggerToken,
}: RunMigrationViewProps) {
  const [runnerStatus, setRunnerStatus] = useState<RunnerStatus | null>(null);
  const [engineChoice, setEngineChoice] = useState<'sqlite-local' | 'sqlmigrator-cli'>(
    'sqlite-local'
  );
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<ExecutionResult | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [selectedPreviewTable, setSelectedPreviewTable] = useState<string>('');
  const [history, setHistory] = useState<ExecutionHistoryItem[]>([]);
  const [lastHandledToken, setLastHandledToken] = useState(0);

  const blockingErrors = useMemo(
    () => issues.filter((i) => i.severity === 'error'),
    [issues]
  );

  const fetchMeta = async () => {
    try {
      const [statusRes, histRes] = await Promise.all([
        fetch('/api/runner/status'),
        fetch('/api/migrations/history'),
      ]);
      if (statusRes.ok) {
        const s = (await statusRes.json()) as RunnerStatus;
        setRunnerStatus(s);
      }
      if (histRes.ok) {
        const h = (await histRes.json()) as { history: ExecutionHistoryItem[] };
        setHistory(h.history ?? []);
      }
    } catch {
      // Silenciar si el servidor aún está iniciando
    }
  };

  useEffect(() => {
    fetchMeta();
  }, []);

  const executeMigration = async (opts?: {
    appendNewRows?: boolean;
    resetSandbox?: boolean;
  }) => {
    if (blockingErrors.length > 0) {
      setErrorMsg(
        `Corrige los ${blockingErrors.length} errores de configuración antes de ejecutar.`
      );
      return;
    }
    if (config.options.mode === 'sync') {
      setErrorMsg(
        'El modo "sync" (CDC) está reservado para una versión futura y no está implementado.'
      );
      return;
    }

    if (opts?.resetSandbox) {
      onResetSession();
    }

    setRunning(true);
    setErrorMsg(null);
    try {
      const response = await fetch('/api/migrations/execute', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          config,
          engine: engineChoice,
          sessionId: opts?.resetSandbox ? null : sessionId,
          appendNewRows: Boolean(opts?.appendNewRows),
          resetSandbox: Boolean(opts?.resetSandbox),
        }),
      });
      const data = (await response.json()) as ExecutionResult;
      if (!response.ok || !data.ok) {
        setErrorMsg(data.error || 'No se pudo completar la ejecución.');
        await fetchMeta();
        return;
      }
      setResult(data);
      if (data.sessionId) {
        onSessionIdChange(data.sessionId);
        onAfterExecution?.(data.sessionId);
      }
      const previewKeys = Object.keys(data.tablePreviews ?? {});
      if (previewKeys.length > 0) {
        setSelectedPreviewTable((prev) =>
          previewKeys.includes(prev) ? prev : previewKeys[0]
        );
      }
      onNotify(
        engineChoice === 'sqlite-local'
          ? `Migración ejecutada en ${data.durationMs} ms`
          : 'Migración CLI finalizada correctamente'
      );
      await fetchMeta();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Error de red al comunicarse con el servidor.'
      );
    } finally {
      setRunning(false);
    }
  };

  useEffect(() => {
    if (autoTriggerToken > 0 && autoTriggerToken !== lastHandledToken) {
      setLastHandledToken(autoTriggerToken);
      void executeMigration();
    }
  }, [autoTriggerToken, lastHandledToken]);

  const previewTables = Object.keys(result?.tablePreviews ?? {});
  const activePreviewRows = selectedPreviewTable
    ? (result?.tablePreviews?.[selectedPreviewTable] ?? [])
    : [];
  const activePreviewColumns =
    activePreviewRows.length > 0 ? Object.keys(activePreviewRows[0]) : [];

  const totalLoadedRows = (result?.reports ?? []).reduce(
    (sum, r) => sum + r.rowsLoaded,
    0
  );

  const hasUploadedDbs = Boolean(uploadedDbs.source || uploadedDbs.destination);

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 dark:text-slate-100">
            Ejecución directa
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1 max-w-2xl">
            Ejecuta el pipeline completo directamente desde el navegador sin descargar ningún
            archivo YAML. El servidor construye la configuración en memoria y reporta conteos
            reales.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {sessionId && engineChoice === 'sqlite-local' && (
            <>
              <button
                type="button"
                disabled={running}
                onClick={() => executeMigration({ appendNewRows: true })}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                Agregar filas nuevas y reejecutar
              </button>
              <button
                type="button"
                disabled={running}
                onClick={() => executeMigration({ resetSandbox: true })}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reiniciar BD de sesión
              </button>
              {result && (
                <a
                  href={`/api/databases/download?sessionId=${encodeURIComponent(sessionId)}&role=destination`}
                  download
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-blue-700 dark:text-blue-400 border border-blue-200 dark:border-blue-800 hover:bg-blue-50 dark:hover:bg-blue-950/30 rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  <Download className="w-3.5 h-3.5" />
                  Descargar destino (.db)
                </a>
              )}
            </>
          )}
          <button
            type="button"
            disabled={running}
            onClick={() => executeMigration()}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors disabled:opacity-60 cursor-pointer whitespace-nowrap shrink-0"
          >
            {running ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Play className="w-4 h-4" />
            )}
            {running ? 'Ejecutando...' : 'Ejecutar migración ahora'}
          </button>
        </div>
      </div>

      {hasUploadedDbs && (
        <section className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/25 border border-emerald-200 dark:border-emerald-900/70 text-xs text-emerald-900 dark:text-emerald-200">
          <div className="flex items-start gap-2.5">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <p className="font-semibold">Bases de datos cargadas en esta sesión</p>
              <p className="text-emerald-800 dark:text-emerald-300">
                {uploadedDbs.source
                  ? `Origen: ${uploadedDbs.source.fileName} (${uploadedDbs.source.tables.length} tablas)`
                  : 'Origen: sin archivo subido (se usarán datos de muestra si la tabla no existe)'}
                {' · '}
                {uploadedDbs.destination
                  ? `Destino: ${uploadedDbs.destination.fileName} (${uploadedDbs.destination.tables.length} tablas)`
                  : 'Destino: se creará automáticamente al migrar'}
              </p>
            </div>
          </div>
        </section>
      )}

      {/* Selector de motor de ejecución */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <button
          type="button"
          onClick={() => setEngineChoice('sqlite-local')}
          className={`text-left p-5 rounded-xl border transition-colors cursor-pointer ${
            engineChoice === 'sqlite-local'
              ? 'border-blue-700 bg-blue-50/50 dark:bg-blue-950/25'
              : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800/40'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Database className="w-4 h-4 text-blue-700 dark:text-blue-400" />
              <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Motor SQLite integrado (en este servidor)
              </span>
            </div>
            <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
              {runnerStatus?.sqliteSandboxAvailable === false ? 'No disponible' : 'Listo'}
            </span>
          </div>
          <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
            Crea bases de datos SQLite reales en una sesión aislada, aplica todas tus
            transformaciones, split, JOIN, upserts, watermarks e <span className="font-mono">id_map_*</span>{' '}
            y verifica conteos reales con <span className="font-mono">SELECT COUNT(*)</span>.
          </p>
        </button>

        <button
          type="button"
          onClick={() => setEngineChoice('sqlmigrator-cli')}
          className={`text-left p-5 rounded-xl border transition-colors cursor-pointer ${
            engineChoice === 'sqlmigrator-cli'
              ? 'border-blue-700 bg-blue-50/50 dark:bg-blue-950/25'
              : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800/40'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Terminal className="w-4 h-4 text-slate-600 dark:text-slate-400" />
              <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                CLI Python directo (servidores externos)
              </span>
            </div>
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {runnerStatus?.sqlmigratorCliAvailable ? 'Instalado' : 'Requiere instalación'}
            </span>
          </div>
          <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
            Invoca <span className="font-mono">sqlmigrator run</span> desde el backend usando tu
            configuración actual sin descargar el archivo YAML. Ideal cuando alojas esta interfaz
            en tu propia red junto a {DIALECT_MAP[config.source.dialect].label} y{' '}
            {DIALECT_MAP[config.destination.dialect].label}.
          </p>
        </button>
      </section>

      {/* Avisos de error */}
      {blockingErrors.length > 0 && (
        <div className="flex items-start gap-3 p-4 rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 text-xs text-red-800 dark:text-red-300">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>
            Hay <strong>{blockingErrors.length}</strong> errores bloqueantes en tu configuración
            ({blockingErrors.map((e) => e.scope).join(', ')}). Corrígelos en Tablas o Validación
            antes de ejecutar.
          </span>
        </div>
      )}

      {errorMsg && (
        <div className="flex items-start gap-3 p-4 rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 text-sm text-red-800 dark:text-red-200">
          <XCircle className="w-5 h-5 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Resultados de ejecución */}
      {result && (
        <div className="space-y-6">
          {/* Resumen KPI */}
          <section className="grid grid-cols-2 lg:grid-cols-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl divide-y lg:divide-y-0 lg:divide-x divide-slate-200 dark:divide-slate-800">
            <div className="p-5">
              <p className="text-xs text-slate-500 dark:text-slate-400">Estado de ejecución</p>
              <div className="mt-1.5 flex items-center gap-2 text-emerald-700 dark:text-emerald-400">
                <CheckCircle2 className="w-4 h-4" />
                <span className="text-base font-semibold">Completada</span>
              </div>
            </div>
            <div className="p-5">
              <p className="text-xs text-slate-500 dark:text-slate-400">Filas cargadas</p>
              <p className="mt-1.5 text-xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                {totalLoadedRows.toLocaleString('es-ES')}
              </p>
            </div>
            <div className="p-5">
              <p className="text-xs text-slate-500 dark:text-slate-400">Duración total</p>
              <p className="mt-1.5 text-xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                {result.durationMs} ms
              </p>
            </div>
            <div className="p-5">
              <p className="text-xs text-slate-500 dark:text-slate-400">Validación de conteos</p>
              <p className="mt-1.5 text-base font-semibold text-slate-900 dark:text-slate-100">
                {result.validation.every((v) => v.status === 'OK')
                  ? 'Todas OK'
                  : 'Revisar MISMATCH'}
              </p>
            </div>
          </section>

          {/* Tablas cargadas + Validación */}
          {result.reports.length > 0 && (
            <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Resultado real por tabla destino
                </h2>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-left text-xs text-slate-500 dark:text-slate-400">
                      <th className="px-6 py-3 font-medium">Tabla destino</th>
                      <th className="px-6 py-3 font-medium">Modo · estrategia</th>
                      <th className="px-6 py-3 font-medium text-right">Filas cargadas</th>
                      <th className="px-6 py-3 font-medium text-right">Origen / Destino</th>
                      <th className="px-6 py-3 font-medium">Validación</th>
                      <th className="px-6 py-3 font-medium text-right">Tiempo</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                    {result.reports.map((rep) => {
                      const val = result.validation.find((v) => v.table === rep.table);
                      return (
                        <tr key={rep.table} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                          <td className="px-6 py-3 font-mono text-xs font-medium text-slate-900 dark:text-slate-100">
                            {rep.table}
                          </td>
                          <td className="px-6 py-3 text-xs text-slate-600 dark:text-slate-400">
                            {rep.mode} · {rep.strategy}
                            {rep.watermark ? ` · wm ${rep.watermark}` : ''}
                          </td>
                          <td className="px-6 py-3 text-right font-mono tabular-nums text-xs text-slate-900 dark:text-slate-100">
                            {rep.rowsLoaded}
                          </td>
                          <td className="px-6 py-3 text-right font-mono tabular-nums text-xs text-slate-600 dark:text-slate-400">
                            {val ? `${val.sourceCount} / ${val.destCount}` : '—'}
                          </td>
                          <td className="px-6 py-3 text-xs font-medium">
                            {val?.status === 'OK' ? (
                              <span className="inline-flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400">
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                OK
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1.5 text-red-700 dark:text-red-400">
                                <XCircle className="w-3.5 h-3.5" />
                                MISMATCH
                              </span>
                            )}
                          </td>
                          <td className="px-6 py-3 text-right font-mono tabular-nums text-xs text-slate-500 dark:text-slate-400">
                            {rep.durationMs} ms
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {/* Inspector de datos reales almacenados en destino */}
          {previewTables.length > 0 && (
            <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Datos reales en base de datos destino
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Incluye las tablas migradas y las tablas <span className="font-mono">id_map_*</span> generadas.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
                  {previewTables.map((tbl) => (
                    <button
                      key={tbl}
                      type="button"
                      onClick={() => setSelectedPreviewTable(tbl)}
                      className={`px-2.5 py-1 text-xs font-mono rounded-md cursor-pointer transition-colors ${
                        selectedPreviewTable === tbl
                          ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                      }`}
                    >
                      {tbl}
                    </button>
                  ))}
                </div>
              </div>

              {activePreviewRows.length === 0 ? (
                <p className="p-6 text-xs text-slate-500 dark:text-slate-400">
                  La tabla no contiene registros todavía.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 text-left text-slate-500 dark:text-slate-400">
                        {activePreviewColumns.map((col) => (
                          <th key={col} className="px-4 py-2.5 font-mono font-medium whitespace-nowrap">
                            {col}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                      {activePreviewRows.map((row, rIdx) => (
                        <tr key={rIdx} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                          {activePreviewColumns.map((col) => (
                            <td
                              key={col}
                              className="px-4 py-2 font-mono text-slate-800 dark:text-slate-200 max-w-[240px] truncate"
                              title={row[col] == null ? 'NULL' : String(row[col])}
                            >
                              {row[col] == null ? 'NULL' : String(row[col])}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}

          {/* Logs */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-6 py-3.5 border-b border-slate-200 dark:border-slate-800">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Registro de ejecución
              </h2>
            </div>
            <pre className="p-5 text-xs font-mono leading-relaxed bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300 overflow-x-auto max-h-60">
              {result.logs.join('\n')}
            </pre>
          </section>
        </div>
      )}

      {/* Historial */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Historial de ejecuciones de esta sesión
          </h2>
        </div>
        {history.length === 0 ? (
          <p className="p-6 text-xs text-slate-500 dark:text-slate-400">
            Todavía no se ha ejecutado ninguna migración. Pulsa «Ejecutar migración ahora» para
            correr la primera prueba real.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-left text-slate-500 dark:text-slate-400">
                  <th className="px-6 py-2.5 font-medium">Hora</th>
                  <th className="px-6 py-2.5 font-medium">Motor</th>
                  <th className="px-6 py-2.5 font-medium">Flujo</th>
                  <th className="px-6 py-2.5 font-medium text-right">Filas</th>
                  <th className="px-6 py-2.5 font-medium text-right">Duración</th>
                  <th className="px-6 py-2.5 font-medium">Estado</th>
                  <th className="px-6 py-2.5 font-medium">Detalle</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {history.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="px-6 py-2.5 font-mono tabular-nums text-slate-600 dark:text-slate-400 whitespace-nowrap">
                      {new Date(item.timestamp).toLocaleTimeString('es-ES')}
                    </td>
                    <td className="px-6 py-2.5 font-mono text-slate-700 dark:text-slate-300">
                      {item.engine}
                    </td>
                    <td className="px-6 py-2.5 text-slate-600 dark:text-slate-400 whitespace-nowrap">
                      {item.sourceDialect} → {item.destDialect} · {item.mode}
                    </td>
                    <td className="px-6 py-2.5 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100">
                      {item.rowsLoaded}
                    </td>
                    <td className="px-6 py-2.5 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400">
                      {item.durationMs} ms
                    </td>
                    <td className="px-6 py-2.5 font-medium">
                      {item.status === 'OK' ? (
                        <span className="text-emerald-700 dark:text-emerald-400">OK</span>
                      ) : item.status === 'MISMATCH' ? (
                        <span className="text-amber-700 dark:text-amber-400">MISMATCH</span>
                      ) : (
                        <span className="text-red-700 dark:text-red-400">ERROR</span>
                      )}
                    </td>
                    <td className="px-6 py-2.5 text-slate-600 dark:text-slate-400 max-w-xs truncate">
                      {item.summary}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
