import { useState } from 'react';
import { AlertTriangle, CheckCircle2, Play, XCircle } from 'lucide-react';
import type { MigrationConfig, SimulatedTableReport, ValidationIssue } from '../types/migration';
import { simulateMigration } from '../lib/yaml';

interface SimulationViewProps {
  config: MigrationConfig;
  issues: ValidationIssue[];
  reports: SimulatedTableReport[] | null;
  onRunSimulation: () => void;
}

export function SimulationView({
  config,
  issues,
  reports,
  onRunSimulation,
}: SimulationViewProps) {
  const [selectedReportIdx, setSelectedReportIdx] = useState(0);
  const errors = issues.filter((i) => i.severity === 'error');
  const warnings = issues.filter((i) => i.severity === 'warning');

  const activeReport =
    reports && reports[selectedReportIdx] ? reports[selectedReportIdx] : reports?.[0] ?? null;

  const displayReports = reports ?? simulateMigration(config);

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 dark:text-slate-100">
            Validación y simulación local
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1 max-w-2xl">
            Verifica la integridad de tu archivo YAML y ejecuta una vista previa en navegador con
            filas de ejemplo antes de conectarte a las bases de datos reales.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            onRunSimulation();
            setSelectedReportIdx(0);
          }}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <Play className="w-4 h-4" />
          Ejecutar simulación
        </button>
      </div>

      {/* Validación de reglas YAML */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Diagnóstico del esquema YAML
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            {errors.length} errores · {warnings.length} advertencias
          </p>
        </div>

        {issues.length === 0 ? (
          <div className="flex items-center gap-3 p-4 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 text-sm text-emerald-800 dark:text-emerald-200">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span>
              Todas las reglas de validación (equivalentes a Pydantic v2) pasan correctamente.
            </span>
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
            {issues.map((issue, idx) => (
              <div
                key={idx}
                className="flex items-start gap-3 px-4 py-3 text-xs bg-white dark:bg-slate-900"
              >
                {issue.severity === 'error' ? (
                  <XCircle className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
                ) : (
                  <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                )}
                <div className="flex-1 min-w-0">
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    {issue.severity === 'error' ? 'Error' : 'Advertencia'}
                  </span>
                  <span className="text-slate-400 mx-1.5">·</span>
                  <span className="font-mono text-slate-600 dark:text-slate-400">
                    {issue.scope}
                  </span>
                  <p className="text-slate-700 dark:text-slate-300 mt-0.5">{issue.message}</p>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Tabla de resultados simulados */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Reporte simulado (conteos de ejemplo)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Simulación en memoria; usa <span className="font-mono">sqlmigrator validate</span> para
              conteos reales contra tus servidores.
            </p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-left text-xs text-slate-500 dark:text-slate-400">
                <th className="px-6 py-3 font-medium">Tabla destino</th>
                <th className="px-6 py-3 font-medium">Modo</th>
                <th className="px-6 py-3 font-medium text-right">Origen (sim.)</th>
                <th className="px-6 py-3 font-medium text-right">Destino (sim.)</th>
                <th className="px-6 py-3 font-medium">Estado</th>
                <th className="px-6 py-3 font-medium text-right">Muestra</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {displayReports.map((rep, idx) => (
                <tr
                  key={`${rep.table}-${idx}`}
                  className={
                    idx === selectedReportIdx
                      ? 'bg-blue-50/50 dark:bg-blue-950/20'
                      : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                  }
                >
                  <td className="px-6 py-3 font-mono text-xs font-medium text-slate-900 dark:text-slate-100">
                    {rep.table}
                  </td>
                  <td className="px-6 py-3 text-xs text-slate-600 dark:text-slate-400">
                    {rep.mode} · {rep.strategy}
                  </td>
                  <td className="px-6 py-3 text-right font-mono tabular-nums text-xs text-slate-700 dark:text-slate-300">
                    {rep.sourceCount.toLocaleString('es-ES')}
                  </td>
                  <td className="px-6 py-3 text-right font-mono tabular-nums text-xs text-slate-700 dark:text-slate-300">
                    {rep.destCount.toLocaleString('es-ES')}
                  </td>
                  <td className="px-6 py-3 text-xs font-medium">
                    {rep.status === 'OK' ? (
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
                  <td className="px-6 py-3 text-right">
                    <button
                      type="button"
                      onClick={() => setSelectedReportIdx(idx)}
                      className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline cursor-pointer"
                    >
                      Inspeccionar
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Inspector de filas Antes vs Después */}
      {activeReport && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Inspección de filas transformadas ·{' '}
              <span className="font-mono text-blue-700 dark:text-blue-400">
                {activeReport.table}
              </span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Resultado real de aplicar tus transformaciones y mapeos de ID sobre 3 registros de
              ejemplo.
            </p>
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="space-y-2">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Entrada (origen)
              </p>
              <pre className="p-4 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg overflow-x-auto text-slate-800 dark:text-slate-200 max-h-72">
                {JSON.stringify(
                  activeReport.sampleRows.map((r) => r.before),
                  null,
                  2
                )}
              </pre>
            </div>
            <div className="space-y-2">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Salida (destino)
              </p>
              <pre className="p-4 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg overflow-x-auto text-blue-800 dark:text-blue-300 max-h-72">
                {JSON.stringify(
                  activeReport.sampleRows.map((r) => r.after),
                  null,
                  2
                )}
              </pre>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
